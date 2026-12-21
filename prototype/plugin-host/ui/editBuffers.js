/**
 * Attempt-scoped edit buffers (FIX03) + teacher draft buffers (FIX06)
 * + 师生沟通草稿持久化／成果清单选择／操作幂等键（FIX07）。
 * Attempt keys isolate course / lesson / session / plugin / owner / attempt.
 * Draft keys isolate course / lesson / plugin / template（教师配置表单）。
 * 沟通草稿键 isolate course / lesson / session / plugin / student／目标。
 * Only touched fields may write back; observe/configure never flush into student work.
 * 不修改共享 store.js：沟通草稿落在 sessionStorage。
 */

const COMM_STORAGE_KEY = 'miframe.lab.commDrafts.v1';
/** 紧凑清除标记：按字段 draftRev 对齐，仅抑制已发送那一版。 */
const COMM_CLEARS_KEY = 'miframe.lab.commClears.v1';
const buckets = new Map();
const draftBuckets = new Map();
const commBuckets = new Map();
const selectedManifestByAttempt = new Map();
/** 进行中操作：同一操作重试用同一 requestId；显式新操作换新键。 */
const pendingOperations = new Map();
let activeKey = null;
let activeDraftKey = null;
let activeCommKey = null;
/** 测试可注入的存储驱动（真实抛错）；生产为 null，走 sessionStorage。 */
let commStorageDriver = null;
/** 全局草稿版本：同毫秒新输入也单调递增，不被旧清除标记消耗。 */
let commDraftSeq = 0;

function raiseCommDraftSeq(n) {
  const v = Number(n) || 0;
  if (v > commDraftSeq) commDraftSeq = v;
}

/** 从原始存储字段版本抬高水位（含将被抑制／已清空的字段）。 */
function raiseSeqFromStoredEntry(saved) {
  if (!saved || typeof saved !== 'object') return;
  raiseCommDraftSeq(saved.questionDraftRev);
  for (const map of [
    saved.revisionDraftRev,
    saved.teacherReplyDraftRev,
    saved.teacherGuidanceDraftRev,
  ]) {
    if (!map || typeof map !== 'object') continue;
    for (const v of Object.values(map)) raiseCommDraftSeq(v);
  }
}

/** 从清除标记版本抬高水位（发送后主键无 rev 时仍能延续）。 */
function raiseSeqFromClearsEntry(clears) {
  if (!clears || typeof clears !== 'object') return;
  raiseCommDraftSeq(clears.questionClearedRev);
  for (const map of [
    clears.revisionClearedRev,
    clears.teacherReplyClearedRev,
    clears.teacherGuidanceClearedRev,
  ]) {
    if (!map || typeof map !== 'object') continue;
    for (const v of Object.values(map)) raiseCommDraftSeq(v);
  }
}

function raiseSeqFromAllClears() {
  const all = readClearsStore();
  for (const entry of Object.values(all || {})) raiseSeqFromClearsEntry(entry);
}

/**
 * 分配新版本：先并入 clears（及可读时的 store）高水位，再严格 +1。
 * 不依赖 Date.now；同毫秒多次调用仍递增。
 */
function nextCommDraftRev() {
  raiseSeqFromAllClears();
  commDraftSeq += 1;
  return commDraftSeq;
}

/**
 * 通信草稿浏览器存储状态（明确、可观测；不偷偷删改损坏载荷）。
 * state: ok | unavailable | read_error | corrupt | write_error | quota | blocked_corrupt
 */
let commStorageStatus = {
  state: 'ok',
  message: '',
  rawBackup: null,
  lastError: null,
  persisted: true,
};

function setCommStatus(patch) {
  commStorageStatus = { ...commStorageStatus, ...patch };
}

export function getCommStorageStatus() {
  return { ...commStorageStatus };
}

/** 注入／清除存储驱动（仅测试）；传 null 恢复默认 sessionStorage。 */
export function setCommStorageDriverForTests(driver) {
  commStorageDriver = driver;
}

function storageAvailable() {
  if (commStorageDriver) return commStorageDriver;
  try {
    if (typeof sessionStorage === 'undefined' || !sessionStorage) {
      setCommStatus({
        state: 'unavailable',
        message: '浏览器 sessionStorage 不可用；沟通草稿仅留在本页内存，刷新可能丢失',
        persisted: false,
      });
      return null;
    }
    return sessionStorage;
  } catch (err) {
    setCommStatus({
      state: 'unavailable',
      message: '无法访问浏览器存储；沟通草稿仅留在本页内存，刷新可能丢失',
      lastError: String(err?.message || err),
      persisted: false,
    });
    return null;
  }
}

/**
 * @returns {{ ok: boolean, store: object|null, raw: string|null, error?: string, corrupt?: boolean }}
 */
function readCommStoreDetailed() {
  const ss = storageAvailable();
  if (!ss) return { ok: false, store: null, raw: null, error: 'unavailable' };
  let raw = null;
  try {
    raw = ss.getItem(COMM_STORAGE_KEY);
  } catch (err) {
    setCommStatus({
      state: 'read_error',
      message: '读取沟通草稿存储失败；未改动原载荷。当前输入仅在内存',
      lastError: String(err?.message || err),
      persisted: false,
      rawBackup: commStorageStatus.rawBackup,
    });
    return { ok: false, store: null, raw: null, error: 'getItem' };
  }
  if (raw == null || raw === '') {
    if (commStorageStatus.state === 'ok' || commStorageStatus.state === 'unavailable') {
      /* keep */
    }
    return { ok: true, store: {}, raw: null };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setCommStatus({
        state: 'corrupt',
        message: '沟通草稿存储结构损坏；已保留原始载荷，禁止无备份覆盖',
        rawBackup: raw,
        persisted: false,
        lastError: 'bad_structure',
      });
      return { ok: false, store: null, raw, corrupt: true, error: 'bad_structure' };
    }
    return { ok: true, store: parsed, raw };
  } catch (err) {
    setCommStatus({
      state: 'corrupt',
      message: '沟通草稿 JSON 损坏；已保留原始载荷，禁止无备份覆盖',
      rawBackup: raw,
      persisted: false,
      lastError: String(err?.message || err),
    });
    return { ok: false, store: null, raw, corrupt: true, error: 'bad_json' };
  }
}

function readClearsStore() {
  const ss = storageAvailable();
  if (!ss) return {};
  try {
    const raw = ss.getItem(COMM_CLEARS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeClearsStore(store) {
  const ss = storageAvailable();
  if (!ss) return false;
  try {
    ss.setItem(COMM_CLEARS_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/**
 * 记录已发送字段版本。仅抑制 clearedRev 对应那一版；更新稿（更大 rev）不受影响。
 * @param {number} clearedRev 被发送／清除的那一版 draftRev
 */
function markCommFieldCleared(commKey, field, subId = null, clearedRev = 0) {
  if (!commKey) return;
  const clears = readClearsStore();
  const entry = clears[commKey] && typeof clears[commKey] === 'object'
    ? { ...clears[commKey] }
    : {};
  const rev = Number(clearedRev) || 0;
  const at = Date.now();
  if (field === 'question') {
    entry.questionClearedRev = rev;
    entry.questionClearedAt = at;
  } else if (field === 'revision' && subId) {
    entry.revisions = { ...(entry.revisions || {}), [subId]: at };
    entry.revisionClearedRev = { ...(entry.revisionClearedRev || {}), [subId]: rev };
  } else if (field === 'teacherReply' && subId) {
    entry.teacherReplies = { ...(entry.teacherReplies || {}), [subId]: at };
    entry.teacherReplyClearedRev = { ...(entry.teacherReplyClearedRev || {}), [subId]: rev };
  } else if (field === 'teacherGuidance' && subId) {
    entry.teacherGuidance = { ...(entry.teacherGuidance || {}), [subId]: at };
    entry.teacherGuidanceClearedRev = { ...(entry.teacherGuidanceClearedRev || {}), [subId]: rev };
  }
  clears[commKey] = entry;
  writeClearsStore(clears);
}

/** 字段是否应被清除标记抑制（仅匹配已发送版本；同毫秒新稿有更大 rev）。 */
function shouldSuppressByClear(savedRev, clearedRev, legacyClearedAt) {
  const rev = Number(savedRev) || 0;
  if (clearedRev != null && clearedRev !== undefined && clearedRev !== '') {
    return rev <= (Number(clearedRev) || 0);
  }
  // 旧格式仅有 ClearedAt、无 ClearedRev：只抑制无版本号的遗留稿，不吃新稿
  if (legacyClearedAt) return rev <= 0;
  return false;
}

/**
 * @param {object} store
 * @param {{ allowCorruptOverwrite?: boolean }} [opts]
 * @returns {{ ok: boolean, blocked?: boolean, error?: string }}
 */
function writeCommStore(store, opts = {}) {
  const ss = storageAvailable();
  if (!ss) {
    setCommStatus({
      state: 'unavailable',
      message: '浏览器存储不可用；未保存到浏览器，刷新可能丢失',
      persisted: false,
    });
    return { ok: false, error: 'unavailable' };
  }
  if (commStorageStatus.state === 'corrupt' && commStorageStatus.rawBackup && !opts.allowCorruptOverwrite) {
    setCommStatus({
      state: 'blocked_corrupt',
      message: '检测到损坏原始载荷：已阻止覆盖。可导出原值与当前草稿后，确认再写入',
      persisted: false,
      rawBackup: commStorageStatus.rawBackup,
    });
    return { ok: false, blocked: true, error: 'blocked_corrupt' };
  }
  try {
    ss.setItem(COMM_STORAGE_KEY, JSON.stringify(store));
    setCommStatus({
      state: 'ok',
      message: '',
      lastError: null,
      persisted: true,
      // 成功写入后仍保留 rawBackup 供导出，直到显式清理
    });
    return { ok: true };
  } catch (err) {
    const msg = String(err?.message || err);
    const quota = /quota|exceeded|FULL/i.test(msg) || err?.name === 'QuotaExceededError';
    setCommStatus({
      state: quota ? 'quota' : 'write_error',
      message: quota
        ? '浏览器存储配额不足：未保存到浏览器，刷新可能丢失（内存输入仍保留）'
        : `写入沟通草稿失败：未保存到浏览器，刷新可能丢失（${msg}）`,
      lastError: msg,
      persisted: false,
    });
    return { ok: false, error: quota ? 'quota' : 'write_error' };
  }
}

function serializeCommBucket(bucket) {
  return {
    questionDraft: bucket.questionDraft || '',
    questionTouched: Boolean(bucket.questionTouched),
    questionDraftRev: Number(bucket.questionDraftRev) || 0,
    revisionDraft: { ...(bucket.revisionDraft || {}) },
    revisionDraftRev: { ...(bucket.revisionDraftRev || {}) },
    teacherReplyDraft: { ...(bucket.teacherReplyDraft || {}) },
    teacherReplyDraftRev: { ...(bucket.teacherReplyDraftRev || {}) },
    teacherGuidanceDraft: { ...(bucket.teacherGuidanceDraft || {}) },
    teacherGuidanceDraftRev: { ...(bucket.teacherGuidanceDraftRev || {}) },
  };
}

function cloneStoredCommEntry(saved) {
  if (!saved || typeof saved !== 'object') {
    return {
      questionDraft: '',
      questionTouched: false,
      questionDraftRev: 0,
      revisionDraft: {},
      revisionDraftRev: {},
      teacherReplyDraft: {},
      teacherReplyDraftRev: {},
      teacherGuidanceDraft: {},
      teacherGuidanceDraftRev: {},
    };
  }
  return {
    questionDraft: String(saved.questionDraft || ''),
    questionTouched: Boolean(saved.questionTouched),
    questionDraftRev: Number(saved.questionDraftRev) || 0,
    revisionDraft: { ...(saved.revisionDraft || {}) },
    revisionDraftRev: { ...(saved.revisionDraftRev || {}) },
    teacherReplyDraft: { ...(saved.teacherReplyDraft || {}) },
    teacherReplyDraftRev: { ...(saved.teacherReplyDraftRev || {}) },
    teacherGuidanceDraft: { ...(saved.teacherGuidanceDraft || {}) },
    teacherGuidanceDraftRev: { ...(saved.teacherGuidanceDraftRev || {}) },
  };
}

function hasCommFieldChanges(bucket) {
  if (!bucket) return false;
  if (bucket.questionChanged || bucket.questionClearedPending) return true;
  for (const map of [
    bucket.revisionChanged,
    bucket.revisionClearedPending,
    bucket.teacherReplyChanged,
    bucket.teacherReplyClearedPending,
    bucket.teacherGuidanceChanged,
    bucket.teacherGuidanceClearedPending,
  ]) {
    if (map && Object.keys(map).length) return true;
  }
  return false;
}

/**
 * 读取恢复成功后：对本页真正 changed 的新稿，若读失败期间拿到了低版本，
 * 重分配为严格高于「当前存储字段 ∪ clears」上界，并写回内存桶。
 * 未编辑字段不升版；pending clear 不当作新稿复活。
 */
function rebaseChangedDraftRevs(bucket, saved, clears) {
  if (!bucket) return;
  raiseSeqFromStoredEntry(saved);
  raiseSeqFromClearsEntry(clears);

  if (bucket.questionChanged && !bucket.questionClearedPending) {
    const hw = Math.max(
      Number(saved?.questionDraftRev) || 0,
      Number(clears?.questionClearedRev) || 0,
    );
    if ((Number(bucket.questionDraftRev) || 0) <= hw) {
      bucket.questionDraftRev = nextCommDraftRev();
    }
  }

  const rebaseMap = (changed, clearedPending, draft, revMap, savedRevMap, clearedRevMap) => {
    for (const id of Object.keys(changed || {})) {
      if (clearedPending?.[id]) continue;
      if (!Object.prototype.hasOwnProperty.call(draft || {}, id)) continue;
      const hw = Math.max(
        Number(savedRevMap?.[id]) || 0,
        Number(clearedRevMap?.[id]) || 0,
      );
      if ((Number(revMap?.[id]) || 0) <= hw) {
        revMap[id] = nextCommDraftRev();
      }
    }
  };
  rebaseMap(
    bucket.revisionChanged, bucket.revisionClearedPending,
    bucket.revisionDraft, bucket.revisionDraftRev,
    saved?.revisionDraftRev, clears?.revisionClearedRev,
  );
  rebaseMap(
    bucket.teacherReplyChanged, bucket.teacherReplyClearedPending,
    bucket.teacherReplyDraft, bucket.teacherReplyDraftRev,
    saved?.teacherReplyDraftRev, clears?.teacherReplyClearedRev,
  );
  rebaseMap(
    bucket.teacherGuidanceChanged, bucket.teacherGuidanceClearedPending,
    bucket.teacherGuidanceDraft, bucket.teacherGuidanceDraftRev,
    saved?.teacherGuidanceDraftRev, clears?.teacherGuidanceClearedRev,
  );
}

/**
 * 字段级合并：仅把真正触碰／清除的字段写入目标存储条目；
 * 未水合空桶不得整键覆盖；同上下文其它字段与其它学生上下文保留。
 * @param {object|null} saved
 * @param {object} bucket
 * @param {object} [clears] 该 commKey 的清除标记（用于低 rev 重分配）
 */
function mergeCommBucketIntoStored(saved, bucket, clears = null) {
  if (bucket && hasCommFieldChanges(bucket)) {
    rebaseChangedDraftRevs(bucket, saved, clears || {});
  }
  const next = cloneStoredCommEntry(saved);
  if (!bucket) return next;
  if (bucket.questionChanged || bucket.questionClearedPending) {
    next.questionDraft = bucket.questionDraft || '';
    next.questionTouched = Boolean(bucket.questionTouched);
    next.questionDraftRev = Number(bucket.questionDraftRev) || 0;
  }
  const mergeMap = (changed, cleared, draft, rev, outDraft, outRev) => {
    const ids = new Set([
      ...Object.keys(changed || {}),
      ...Object.keys(cleared || {}),
    ]);
    for (const id of ids) {
      if (cleared?.[id] || (changed?.[id] && !Object.prototype.hasOwnProperty.call(draft || {}, id))) {
        // 清除正文，但保留 outRev 上界（clears 为权威；勿删以免水位断裂）
        delete outDraft[id];
      } else if (changed?.[id]) {
        outDraft[id] = draft[id];
        outRev[id] = Number(rev?.[id]) || 0;
      }
    }
  };
  mergeMap(
    bucket.revisionChanged, bucket.revisionClearedPending,
    bucket.revisionDraft, bucket.revisionDraftRev,
    next.revisionDraft, next.revisionDraftRev,
  );
  mergeMap(
    bucket.teacherReplyChanged, bucket.teacherReplyClearedPending,
    bucket.teacherReplyDraft, bucket.teacherReplyDraftRev,
    next.teacherReplyDraft, next.teacherReplyDraftRev,
  );
  mergeMap(
    bucket.teacherGuidanceChanged, bucket.teacherGuidanceClearedPending,
    bucket.teacherGuidanceDraft, bucket.teacherGuidanceDraftRev,
    next.teacherGuidanceDraft, next.teacherGuidanceDraftRev,
  );
  return next;
}

function clearCommChangeFlags(bucket) {
  if (!bucket) return;
  bucket.questionChanged = false;
  bucket.questionClearedPending = false;
  bucket.revisionChanged = Object.create(null);
  bucket.revisionClearedPending = Object.create(null);
  bucket.teacherReplyChanged = Object.create(null);
  bucket.teacherReplyClearedPending = Object.create(null);
  bucket.teacherGuidanceChanged = Object.create(null);
  bucket.teacherGuidanceClearedPending = Object.create(null);
}

function persistCommBucket(key, bucket) {
  if (!key) return { ok: false, error: 'no_key' };
  const detailed = readCommStoreDetailed();
  if (detailed.corrupt) {
    // 不把坏 JSON 读成 {} 再覆盖
    setCommStatus({
      state: 'blocked_corrupt',
      message: '存储损坏：已阻止用当前草稿覆盖原载荷。请导出后确认恢复通道',
      rawBackup: detailed.raw ?? commStorageStatus.rawBackup,
      persisted: false,
    });
    return { ok: false, blocked: true, error: 'corrupt' };
  }
  if (!detailed.ok) {
    // 读失败：保持原载荷，不报成功、不写入
    setCommStatus({
      state: detailed.error === 'unavailable' ? 'unavailable' : 'read_error',
      message: detailed.error === 'unavailable'
        ? '浏览器存储不可用；未保存到浏览器，刷新可能丢失'
        : '读取沟通草稿存储失败；未改动原载荷。当前输入仅在内存',
      persisted: false,
      lastError: detailed.error || commStorageStatus.lastError,
      rawBackup: commStorageStatus.rawBackup,
    });
    return { ok: false, error: detailed.error || 'read_error' };
  }
  const store = { ...(detailed.store || {}) };
  // 未水合且无触碰：绝不写入空桶覆盖
  if (!bucket.hydrated && !hasCommFieldChanges(bucket)) {
    return { ok: true, skipped: true };
  }
  const clears = readClearsStore()[key] || {};
  // 可读时并入全库水位，避免跨刷新／跨上下文低 rev
  for (const entry of Object.values(store)) raiseSeqFromStoredEntry(entry);
  raiseSeqFromAllClears();
  store[key] = mergeCommBucketIntoStored(store[key], bucket, clears);
  const written = writeCommStore(store);
  if (written.ok) clearCommChangeFlags(bucket);
  return written;
}

function hydrateCommBucket(key) {
  const empty = emptyCommBucket();
  if (!key) return empty;
  const detailed = readCommStoreDetailed();
  const clearsAll = readClearsStore();
  const clears = clearsAll[key] || {};
  // 无论主键是否可读：clears 高水位必须延续（含失败水合）
  raiseSeqFromAllClears();
  if (!detailed.ok || !detailed.store) {
    // 损坏／读失败：不水合旧稿；标记未加载，禁止后续空桶覆盖
    empty.hydrated = false;
    empty.hydrateFailed = true;
    return empty;
  }
  for (const entry of Object.values(detailed.store)) raiseSeqFromStoredEntry(entry);
  const saved = detailed.store[key];
  if (!saved || typeof saved !== 'object') {
    empty.hydrated = true;
    empty.hydrateFailed = false;
    return empty;
  }
  const out = emptyCommBucket();
  out.hydrated = true;
  out.hydrateFailed = false;
  out.questionDraft = String(saved.questionDraft || '');
  out.questionTouched = Boolean(saved.questionTouched);
  out.questionDraftRev = Number(saved.questionDraftRev) || 0;
  out.revisionDraft = { ...(saved.revisionDraft || {}) };
  out.revisionDraftRev = { ...(saved.revisionDraftRev || {}) };
  out.teacherReplyDraft = { ...(saved.teacherReplyDraft || {}) };
  out.teacherReplyDraftRev = { ...(saved.teacherReplyDraftRev || {}) };
  out.teacherGuidanceDraft = { ...(saved.teacherGuidanceDraft || {}) };
  out.teacherGuidanceDraftRev = { ...(saved.teacherGuidanceDraftRev || {}) };

  // 原始字段版本已并入水位；再应用抑制（可清正文，保留 rev 上界在内存供后续）
  if (shouldSuppressByClear(
    out.questionDraftRev,
    clears.questionClearedRev,
    clears.questionClearedAt,
  )) {
    out.questionDraft = '';
    out.questionTouched = false;
  }
  const suppressMap = (draft, revMap, clearedRevMap, legacyMap) => {
    const ids = new Set([
      ...Object.keys(clearedRevMap || {}),
      ...Object.keys(legacyMap || {}),
    ]);
    for (const id of ids) {
      if (shouldSuppressByClear(revMap?.[id], clearedRevMap?.[id], legacyMap?.[id])) {
        delete draft[id];
        // 保留 revMap[id] 作为内存水位；clears 已 raise
      }
    }
  };
  suppressMap(
    out.revisionDraft, out.revisionDraftRev,
    clears.revisionClearedRev, clears.revisions,
  );
  suppressMap(
    out.teacherReplyDraft, out.teacherReplyDraftRev,
    clears.teacherReplyClearedRev, clears.teacherReplies,
  );
  suppressMap(
    out.teacherGuidanceDraft, out.teacherGuidanceDraftRev,
    clears.teacherGuidanceClearedRev, clears.teacherGuidance,
  );

  raiseSeqFromStoredEntry({
    questionDraftRev: out.questionDraftRev,
    revisionDraftRev: out.revisionDraftRev,
    teacherReplyDraftRev: out.teacherReplyDraftRev,
    teacherGuidanceDraftRev: out.teacherGuidanceDraftRev,
  });
  raiseSeqFromClearsEntry(clears);
  return out;
}

/** 导出损坏原值 + 当前内存草稿，供复制／手工恢复。 */
export function exportCommDraftRecovery() {
  const memory = {};
  for (const [k, b] of commBuckets.entries()) {
    memory[k] = serializeCommBucket(b);
  }
  return {
    exportedAt: new Date().toISOString(),
    storageStatus: getCommStorageStatus(),
    rawBackup: commStorageStatus.rawBackup,
    memoryDrafts: memory,
    clears: readClearsStore(),
  };
}

/** 重试把当前内存未发送草稿写入存储（若仍因损坏被阻，返回 blocked）。 */
export function retryPersistCommDrafts() {
  const detailed = readCommStoreDetailed();
  if (detailed.corrupt) {
    return {
      ok: false,
      blocked: true,
      message: '仍有损坏原载荷，已阻止覆盖。请先导出，再确认恢复写入',
    };
  }
  if (!detailed.ok) {
    setCommStatus({
      state: detailed.error === 'unavailable' ? 'unavailable' : 'read_error',
      message: detailed.error === 'unavailable'
        ? '浏览器存储不可用；未保存到浏览器，刷新可能丢失'
        : '读取沟通草稿仍失败；未改动原载荷，不能重试覆盖',
      persisted: false,
      lastError: detailed.error || commStorageStatus.lastError,
      rawBackup: commStorageStatus.rawBackup,
    });
    return {
      ok: false,
      error: detailed.error || 'read_error',
      message: '读取沟通草稿仍失败；未改动原载荷',
    };
  }
  if (!commBuckets.size && !activeCommKey) {
    setCommStatus({ state: 'ok', message: '', persisted: true, lastError: null });
    return { ok: true };
  }
  const store = { ...(detailed.store || {}) };
  for (const entry of Object.values(store)) raiseSeqFromStoredEntry(entry);
  raiseSeqFromAllClears();
  const clearsAll = readClearsStore();
  let mergedAny = false;
  for (const [k, b] of commBuckets.entries()) {
    // 未水合空桶不是用户删除，不得用 {} 覆盖可读原稿
    if (!b.hydrated && !hasCommFieldChanges(b)) continue;
    if (!hasCommFieldChanges(b) && b.hydrated) continue;
    store[k] = mergeCommBucketIntoStored(store[k], b, clearsAll[k] || {});
    mergedAny = true;
  }
  if (!mergedAny) {
    setCommStatus({ state: 'ok', message: '', persisted: true, lastError: null });
    return { ok: true };
  }
  const written = writeCommStore(store);
  if (written.ok) {
    for (const b of commBuckets.values()) {
      if (hasCommFieldChanges(b) || b.hydrateFailed) {
        clearCommChangeFlags(b);
        b.hydrated = true;
        b.hydrateFailed = false;
      }
    }
  }
  return written;
}

/**
 * 用户确认：保留损坏原载荷备份在状态中，允许写入当前草稿到主键。
 * 不删除备份；不自动发送任何草稿。读仍失败时不得静默覆盖。
 */
export function acknowledgeCorruptCommAndRetry() {
  const backup = commStorageStatus.rawBackup;
  if (!backup) {
    return { ok: false, message: '没有可确认的损坏原载荷备份' };
  }
  // 确认通道仍须能真正写入；先探测驱动是否可读（损坏时 ok=false+corrupt）
  const probe = readCommStoreDetailed();
  if (!probe.ok && !probe.corrupt && probe.error === 'getItem') {
    return {
      ok: false,
      error: 'read_error',
      message: '读取仍失败；确认恢复不能在读故障时覆盖原载荷',
    };
  }
  // 允许覆盖主键，但 rawBackup 继续留在 status 供导出
  setCommStatus({
    state: 'ok',
    message: '',
    rawBackup: backup,
    persisted: false,
  });
  // 从损坏备份无法解析时以空对象为底，仅合并真正触碰字段
  raiseSeqFromAllClears();
  const clearsAll = readClearsStore();
  const store = {};
  for (const [k, b] of commBuckets.entries()) {
    if (!hasCommFieldChanges(b) && !b.hydrated) continue;
    store[k] = mergeCommBucketIntoStored(null, b, clearsAll[k] || {});
  }
  // 若内存无触碰字段，仍写空对象也会抹掉损坏键——仅当有草稿触碰才覆盖
  if (!Object.keys(store).length) {
    for (const [k, b] of commBuckets.entries()) {
      store[k] = serializeCommBucket(b);
    }
  }
  const written = writeCommStore(store, { allowCorruptOverwrite: true });
  if (written.ok) {
    for (const b of commBuckets.values()) {
      clearCommChangeFlags(b);
      b.hydrated = true;
      b.hydrateFailed = false;
    }
    setCommStatus({
      state: 'ok',
      message: '当前草稿已写入；损坏原载荷备份仍可导出',
      rawBackup: backup,
      persisted: true,
    });
  }
  return written.ok
    ? { ok: true }
    : { ok: false, message: written.error || '写入失败', ...written };
}

export function makeBufferKey({
  courseId = '',
  lessonId = '',
  sessionId = '',
  pluginId = '',
  ownerType = 'user',
  ownerId = '',
  attemptId = 'none',
} = {}) {
  return [
    courseId,
    lessonId,
    sessionId,
    pluginId,
    ownerType || 'user',
    ownerId || '',
    attemptId || 'none',
  ].join('::');
}

/** 教师草稿表单缓冲键：课程／课次／插件／模板，禁止跨对象串稿。 */
export function makeDraftBufferKey({
  courseId = '',
  lessonId = '',
  pluginId = '',
  templateId = '',
} = {}) {
  return ['draft', courseId, lessonId, pluginId, templateId || 'none'].join('::');
}

function emptyBucket() {
  return {
    prompts: Object.create(null),
    chemVars: Object.create(null),
    chemReport: null,
  };
}

function emptyCommBucket() {
  return {
    hydrated: false,
    hydrateFailed: false,
    questionDraft: '',
    questionTouched: false,
    questionDraftRev: 0,
    questionChanged: false,
    questionClearedPending: false,
    revisionDraft: Object.create(null),
    revisionDraftRev: Object.create(null),
    revisionChanged: Object.create(null),
    revisionClearedPending: Object.create(null),
    teacherReplyDraft: Object.create(null),
    teacherReplyDraftRev: Object.create(null),
    teacherReplyChanged: Object.create(null),
    teacherReplyClearedPending: Object.create(null),
    teacherGuidanceDraft: Object.create(null),
    teacherGuidanceDraftRev: Object.create(null),
    teacherGuidanceChanged: Object.create(null),
    teacherGuidanceClearedPending: Object.create(null),
  };
}

function emptyDraftBucket() {
  return {
    title: null,
    brief: null,
    script: null,
    candidatePrompts: Object.create(null),
    candidateSources: Object.create(null),
  };
}

export function resetEditBuffersForTests() {
  buckets.clear();
  draftBuckets.clear();
  commBuckets.clear();
  selectedManifestByAttempt.clear();
  pendingOperations.clear();
  activeKey = null;
  activeDraftKey = null;
  activeCommKey = null;
  commStorageDriver = null;
  commDraftSeq = 0;
  commStorageStatus = {
    state: 'ok',
    message: '',
    rawBackup: null,
    lastError: null,
    persisted: true,
  };
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage) {
      sessionStorage.removeItem(COMM_STORAGE_KEY);
      sessionStorage.removeItem(COMM_CLEARS_KEY);
    }
  } catch { /* ignore */ }
}

/** 师生沟通草稿键：课程／课次／课堂／插件／学生／可选目标。 */
export function makeCommBufferKey({
  courseId = '',
  lessonId = '',
  sessionId = '',
  pluginId = '',
  studentId = '',
  targetType = 'general',
  targetId = '',
} = {}) {
  return [
    'comm',
    courseId,
    lessonId,
    sessionId,
    pluginId,
    studentId || '',
    targetType || 'general',
    targetId || '',
  ].join('::');
}

export function getActiveBufferKey() {
  return activeKey;
}

export function ensureBucket(key) {
  if (!key) return emptyBucket();
  if (!buckets.has(key)) buckets.set(key, emptyBucket());
  return buckets.get(key);
}

/** Switch active bucket without copying values across contexts. */
export function activateBufferContext(key) {
  activeKey = key || null;
  return ensureBucket(activeKey);
}

export function ensureDraftBucket(key) {
  if (!key) return emptyDraftBucket();
  if (!draftBuckets.has(key)) draftBuckets.set(key, emptyDraftBucket());
  return draftBuckets.get(key);
}

/** Activate teacher-draft buffer context (does not touch attempt buckets). */
export function activateDraftBufferContext(key) {
  activeDraftKey = key || null;
  return ensureDraftBucket(activeDraftKey);
}

export function getActiveDraftBufferKey() {
  return activeDraftKey;
}

export function ensureCommBucket(key) {
  if (!key) return emptyCommBucket();
  if (!commBuckets.has(key)) {
    commBuckets.set(key, hydrateCommBucket(key));
  }
  return commBuckets.get(key);
}

/** Activate communication draft context (student ask / teacher reply / guidance). */
export function activateCommBufferContext(key) {
  activeCommKey = key || null;
  return ensureCommBucket(activeCommKey);
}

export function getActiveCommBufferKey() {
  return activeCommKey;
}

function current() {
  return ensureBucket(activeKey);
}

function currentDraft() {
  return ensureDraftBucket(activeDraftKey);
}

function currentComm() {
  return ensureCommBucket(activeCommKey);
}

function draftFieldGet(slot, fallback = '') {
  const entry = currentDraft()[slot];
  if (entry?.touched) return entry.value;
  return fallback ?? '';
}

function draftFieldSet(slot, value) {
  currentDraft()[slot] = { value: String(value ?? ''), touched: true };
}

export function setDraftTitle(value) { draftFieldSet('title', value); }
export function getDisplayDraftTitle(fallback = '') { return draftFieldGet('title', fallback); }
export function setDraftBrief(value) { draftFieldSet('brief', value); }
export function getDisplayDraftBrief(fallback = '') { return draftFieldGet('brief', fallback); }
export function setDraftScript(value) { draftFieldSet('script', value); }
export function getDisplayDraftScript(fallback = '') { return draftFieldGet('script', fallback); }

export function setCandidatePrompt(shotId, value) {
  currentDraft().candidatePrompts[shotId] = { value: String(value ?? ''), touched: true };
}

export function getDisplayCandidatePrompt(shotId, fallback = '') {
  const entry = currentDraft().candidatePrompts[shotId];
  if (entry?.touched) return entry.value;
  return fallback ?? '';
}

export function setCandidateSource(shotId, value) {
  currentDraft().candidateSources[shotId] = { value: String(value ?? ''), touched: true };
}

export function getDisplayCandidateSource(shotId, fallback = '') {
  const entry = currentDraft().candidateSources[shotId];
  if (entry?.touched) return entry.value;
  return fallback ?? '';
}

export function hasTouchedDraftFields() {
  const b = currentDraft();
  if (b.title?.touched || b.brief?.touched || b.script?.touched) return true;
  if (Object.values(b.candidatePrompts).some((e) => e?.touched)) return true;
  if (Object.values(b.candidateSources).some((e) => e?.touched)) return true;
  return false;
}

/**
 * Apply touched teacher-draft fields onto draft (+ preparation candidate).
 * Same-value writes do not count as changed.
 * @returns {boolean}
 */
export function applyTouchedToDraft(draft, adapters = {}) {
  if (!draft || !activeDraftKey) return false;
  const b = currentDraft();
  let changed = false;

  if (b.title?.touched && !sameText(b.title.value, draft.title)) {
    draft.title = b.title.value;
    changed = true;
  }
  if (b.brief?.touched && !sameText(b.brief.value, draft.brief)) {
    draft.brief = b.brief.value;
    changed = true;
  }
  if (b.script?.touched) {
    const scriptBinding = (draft.inputBindings || []).find((x) => x.slotId === 'script');
    const assetId = scriptBinding?.assetRef?.assetId;
    const asset = assetId ? draft.assets?.[assetId] : null;
    if (asset && !sameText(b.script.value, asset.text)) {
      // 写时复制，避免污染样例模块里的共享 DEMO 素材引用
      const next = {
        ...asset,
        text: b.script.value,
        version: Number(asset.version || 1) + 1,
      };
      draft.assets = { ...(draft.assets || {}), [assetId]: next };
      if (scriptBinding.assetRef) scriptBinding.assetRef.version = next.version;
      changed = true;
    }
  }

  const prep = draft._preparationCandidate;
  if (prep?.objects) {
    for (const [shotId, entry] of Object.entries(b.candidatePrompts)) {
      if (!entry?.touched) continue;
      const shot = prep.objects.find((s) => s.shotId === shotId);
      if (!shot || sameText(entry.value, shot.prompt)) continue;
      if (adapters.updatePreparationShot) {
        adapters.updatePreparationShot(prep, shotId, { prompt: entry.value });
      } else {
        shot.prompt = entry.value;
        shot.edited = true;
        shot.teacherEdited = true;
      }
      changed = true;
    }
    for (const [shotId, entry] of Object.entries(b.candidateSources)) {
      if (!entry?.touched) continue;
      const shot = prep.objects.find((s) => s.shotId === shotId);
      if (!shot || sameText(entry.value, shot.sourceText)) continue;
      if (adapters.updatePreparationShot) {
        adapters.updatePreparationShot(prep, shotId, { sourceText: entry.value });
      } else {
        shot.sourceText = entry.value;
        shot.edited = true;
        shot.teacherEdited = true;
      }
      changed = true;
    }
  }

  return changed;
}

/** After successful draft save, drop touched mirrors that match persisted values. */
export function consumeSyncedDraftFields(draft) {
  if (!draft || !activeDraftKey) return;
  const b = currentDraft();
  if (b.title?.touched && sameText(b.title.value, draft.title)) b.title = null;
  if (b.brief?.touched && sameText(b.brief.value, draft.brief)) b.brief = null;
  const scriptBinding = (draft.inputBindings || []).find((x) => x.slotId === 'script');
  const asset = scriptBinding?.assetRef?.assetId
    ? draft.assets?.[scriptBinding.assetRef.assetId]
    : null;
  if (b.script?.touched && asset && sameText(b.script.value, asset.text)) b.script = null;
  const prep = draft._preparationCandidate;
  for (const [shotId, entry] of Object.entries(b.candidatePrompts)) {
    if (!entry?.touched) continue;
    const shot = prep?.objects?.find((s) => s.shotId === shotId);
    if (shot && sameText(entry.value, shot.prompt)) delete b.candidatePrompts[shotId];
  }
  for (const [shotId, entry] of Object.entries(b.candidateSources)) {
    if (!entry?.touched) continue;
    const shot = prep?.objects?.find((s) => s.shotId === shotId);
    if (shot && sameText(entry.value, shot.sourceText)) delete b.candidateSources[shotId];
  }
}

export function discardDraftFieldBuffers() {
  const b = currentDraft();
  b.title = null;
  b.brief = null;
  b.script = null;
  b.candidatePrompts = Object.create(null);
  b.candidateSources = Object.create(null);
}

/**
 * Teacher configure / observe must not flush or live-write student workspaces.
 * Preview may write its own preview attempt; student workspace may write.
 */
export function isWritableLabUi(ui) {
  if (!ui) return false;
  if (ui.role === 'teacher') {
    return ui.view === 'preview';
  }
  return ui.role === 'student';
}

export function setPrompt(shotId, value) {
  current().prompts[shotId] = { value: String(value ?? ''), touched: true };
}

export function getDisplayPrompt(shotId, fallback = '') {
  const entry = current().prompts[shotId];
  if (entry?.touched) return entry.value;
  return fallback ?? '';
}

export function setChemVar(id, value) {
  current().chemVars[id] = { value: String(value ?? ''), touched: true };
}

export function getDisplayChemVar(id, fallback = '') {
  const entry = current().chemVars[id];
  if (entry?.touched) return entry.value;
  return fallback ?? '';
}

export function setChemReport(value) {
  current().chemReport = { value: String(value ?? ''), touched: true };
}

export function getDisplayChemReport(fallback = '') {
  const entry = current().chemReport;
  if (entry?.touched) return entry.value;
  return fallback ?? '';
}

export function setQuestionDraft(value) {
  const b = currentComm();
  b.questionDraftRev = nextCommDraftRev();
  b.questionDraft = String(value ?? '');
  b.questionTouched = true;
  b.questionChanged = true;
  b.questionClearedPending = false;
  persistCommBucket(activeCommKey, b);
}

export function getQuestionDraft() {
  return currentComm().questionDraft || '';
}

export function clearQuestionDraft() {
  const b = currentComm();
  const clearedRev = Number(b.questionDraftRev) || 0;
  b.questionDraft = '';
  b.questionTouched = false;
  b.questionChanged = true;
  b.questionClearedPending = true;
  markCommFieldCleared(activeCommKey, 'question', null, clearedRev);
  persistCommBucket(activeCommKey, b);
}

export function setRevisionDraft(guidanceId, value) {
  const b = currentComm();
  const rev = nextCommDraftRev();
  b.revisionDraft[guidanceId] = String(value ?? '');
  b.revisionDraftRev[guidanceId] = rev;
  b.revisionChanged[guidanceId] = true;
  delete b.revisionClearedPending[guidanceId];
  persistCommBucket(activeCommKey, b);
}

export function getRevisionDraft(guidanceId, fallback = '') {
  const b = currentComm().revisionDraft;
  if (Object.prototype.hasOwnProperty.call(b, guidanceId)) return b[guidanceId];
  return fallback ?? '';
}

export function clearRevisionDraft(guidanceId) {
  const b = currentComm();
  const clearedRev = Number(b.revisionDraftRev?.[guidanceId]) || 0;
  delete b.revisionDraft[guidanceId];
  delete b.revisionDraftRev[guidanceId];
  delete b.revisionChanged[guidanceId];
  b.revisionClearedPending[guidanceId] = true;
  markCommFieldCleared(activeCommKey, 'revision', guidanceId, clearedRev);
  persistCommBucket(activeCommKey, b);
}

export function setTeacherReplyDraft(threadId, value) {
  const b = currentComm();
  const rev = nextCommDraftRev();
  b.teacherReplyDraft[threadId] = String(value ?? '');
  b.teacherReplyDraftRev[threadId] = rev;
  b.teacherReplyChanged[threadId] = true;
  delete b.teacherReplyClearedPending[threadId];
  persistCommBucket(activeCommKey, b);
}

export function getTeacherReplyDraft(threadId, fallback = '') {
  const b = currentComm().teacherReplyDraft;
  if (Object.prototype.hasOwnProperty.call(b, threadId)) return b[threadId];
  return fallback ?? '';
}

export function clearTeacherReplyDraft(threadId) {
  const b = currentComm();
  const clearedRev = Number(b.teacherReplyDraftRev?.[threadId]) || 0;
  delete b.teacherReplyDraft[threadId];
  delete b.teacherReplyDraftRev[threadId];
  delete b.teacherReplyChanged[threadId];
  b.teacherReplyClearedPending[threadId] = true;
  markCommFieldCleared(activeCommKey, 'teacherReply', threadId, clearedRev);
  persistCommBucket(activeCommKey, b);
}

export function setTeacherGuidanceDraft(slot, value) {
  const b = currentComm();
  const rev = nextCommDraftRev();
  b.teacherGuidanceDraft[slot] = String(value ?? '');
  b.teacherGuidanceDraftRev[slot] = rev;
  b.teacherGuidanceChanged[slot] = true;
  delete b.teacherGuidanceClearedPending[slot];
  persistCommBucket(activeCommKey, b);
}

export function getTeacherGuidanceDraft(slot, fallback = '') {
  const b = currentComm().teacherGuidanceDraft;
  if (Object.prototype.hasOwnProperty.call(b, slot)) return b[slot];
  return fallback ?? '';
}

export function clearTeacherGuidanceDraft(slot) {
  const b = currentComm();
  const clearedRev = Number(b.teacherGuidanceDraftRev?.[slot]) || 0;
  delete b.teacherGuidanceDraft[slot];
  delete b.teacherGuidanceDraftRev[slot];
  delete b.teacherGuidanceChanged[slot];
  b.teacherGuidanceClearedPending[slot] = true;
  markCommFieldCleared(activeCommKey, 'teacherGuidance', slot, clearedRev);
  persistCommBucket(activeCommKey, b);
}

/** 成果清单选择按 attempt 隔离，避免两学生全局串清单。 */
export function setSelectedManifestForAttempt(attemptId, manifestId) {
  if (!attemptId) return;
  if (manifestId) selectedManifestByAttempt.set(attemptId, manifestId);
  else selectedManifestByAttempt.delete(attemptId);
}

export function getSelectedManifestForAttempt(attemptId) {
  if (!attemptId) return null;
  return selectedManifestByAttempt.get(attemptId) || null;
}

export function clearSelectedManifestForAttempt(attemptId) {
  if (!attemptId) return;
  selectedManifestByAttempt.delete(attemptId);
}

/**
 * 操作幂等键：显式新操作 → 新 requestId；同一操作重试 → 复用。
 * fingerprint 变化（如回复正文改写）视为新操作。
 * @param {string} opKey 稳定业务键（不含时间戳）
 * @param {{ fresh?: boolean, fingerprint?: string }} [opts]
 */
export function beginOperationRequest(opKey, opts = {}) {
  const fresh = Boolean(opts.fresh);
  const fingerprint = opts.fingerprint != null ? String(opts.fingerprint) : '';
  if (!fresh && pendingOperations.has(opKey)) {
    const entry = pendingOperations.get(opKey);
    const prevFp = entry && typeof entry === 'object' ? entry.fingerprint : '';
    const prevId = entry && typeof entry === 'object' ? entry.requestId : entry;
    if (!fingerprint || prevFp === fingerprint) return prevId;
  }
  const requestId = `${opKey}::${Date.now()}::${Math.random().toString(36).slice(2, 9)}`;
  pendingOperations.set(opKey, { requestId, fingerprint });
  return requestId;
}

/** 成功后丢弃进行中键，下一次同业务视为新操作。 */
export function completeOperationRequest(opKey) {
  pendingOperations.delete(opKey);
}

/** 失败保留键，便于同内容重试；若需放弃可 clear。 */
export function clearOperationRequest(opKey) {
  pendingOperations.delete(opKey);
}

export function peekOperationRequest(opKey) {
  const entry = pendingOperations.get(opKey);
  if (!entry) return null;
  return typeof entry === 'object' ? entry.requestId : entry;
}

/** Drop field mirrors so UI falls back to project (after launch / prepare). */
export function discardWorkspaceFieldBuffers() {
  const b = current();
  b.prompts = Object.create(null);
  b.chemVars = Object.create(null);
  b.chemReport = null;
}

function sameText(a, b) {
  return String(a ?? '') === String(b ?? '');
}

function sameNumberish(a, b) {
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  return sameText(a, b);
}

/**
 * After a successful online save, consume touched workspace fields that are now
 * reflected in the project. Do not call on conflict / offline / failed saves.
 */
export function consumeSyncedWorkspaceFields(project, pluginId) {
  if (!project || !activeKey) return;
  const b = current();

  if (pluginId === 'miframe.ai-studio' || !pluginId) {
    for (const [shotId, entry] of Object.entries(b.prompts)) {
      if (!entry?.touched) continue;
      const shot = (project.shots || []).find((s) => s.shotId === shotId);
      if (shot && sameText(entry.value, shot.prompt)) delete b.prompts[shotId];
    }
  }

  if (pluginId === 'miframe.chem-demo' || !pluginId) {
    for (const [id, entry] of Object.entries(b.chemVars)) {
      if (!entry?.touched) continue;
      if (sameNumberish(entry.value, project.conditions?.[id])) delete b.chemVars[id];
    }
    if (b.chemReport?.touched && sameText(b.chemReport.value, project.report)) {
      b.chemReport = null;
    }
  }
}

/**
 * Apply only touched workspace fields onto project.
 * Untouched empty slots never clear existing project data.
 * Same-value writes do not count as changed (no dirty mark).
 * @returns {boolean} whether any actual value differed and was written
 */
export function applyTouchedToProject(project, pluginId, adapters = {}) {
  if (!project || !activeKey) return false;
  const b = current();
  let changed = false;

  if (pluginId === 'miframe.ai-studio') {
    for (const [shotId, entry] of Object.entries(b.prompts)) {
      if (!entry?.touched) continue;
      const shot = (project.shots || []).find((s) => s.shotId === shotId);
      if (!shot) continue;
      if (sameText(entry.value, shot.prompt)) continue;
      if (adapters.updateShot) adapters.updateShot(project, shotId, { prompt: entry.value });
      else shot.prompt = entry.value;
      changed = true;
    }
    if (changed && adapters.ensurePromptResult) adapters.ensurePromptResult(project);
  }

  if (pluginId === 'miframe.chem-demo') {
    for (const [id, entry] of Object.entries(b.chemVars)) {
      if (!entry?.touched) continue;
      const num = Number(entry.value);
      if (sameNumberish(entry.value, project.conditions?.[id])) continue;
      if (adapters.setCondition) adapters.setCondition(project, id, num);
      else {
        if (!project.conditions) project.conditions = {};
        project.conditions[id] = num;
      }
      changed = true;
    }
    if (b.chemReport?.touched) {
      if (!sameText(b.chemReport.value, project.report)) {
        if (adapters.setReport) adapters.setReport(project, b.chemReport.value);
        else project.report = b.chemReport.value;
        changed = true;
      }
    }
  }

  return changed;
}

export function hasTouchedWorkspaceFields(pluginId) {
  const b = current();
  if (pluginId === 'miframe.ai-studio') {
    return Object.values(b.prompts).some((e) => e?.touched);
  }
  if (pluginId === 'miframe.chem-demo') {
    return Object.values(b.chemVars).some((e) => e?.touched) || Boolean(b.chemReport?.touched);
  }
  return Object.values(b.prompts).some((e) => e?.touched)
    || Object.values(b.chemVars).some((e) => e?.touched)
    || Boolean(b.chemReport?.touched);
}
