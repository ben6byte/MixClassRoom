/**
 * FIX08 画布保存读回桥（第二轮）：
 * 完整语义签名；严格 STORAGE_KEY 读回；无 Storage／读失败不得报成功。
 */

import { STORAGE_KEY } from '../../js/data/ids.js';

const VIEWPORT_NS = 'miframe.lab.canvasViewport.v1';

function clone(v) {
  return v == null ? v : structuredClone(v);
}

function stableStringify(value) {
  if (value == null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/** 完整内容摘要（FNV-1a），避免前缀+长度碰撞。 */
export function contentHash(value) {
  const s = typeof value === 'string' ? value : stableStringify(value);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${(h >>> 0).toString(16)}:${s.length}`;
}

function mediaContentHash(dataUrl) {
  if (dataUrl == null || dataUrl === '') return null;
  return contentHash(String(dataUrl));
}

/** 完整语义签名：正文／完整素材内容／关系／分组／布局。 */
export function projectSignature(project) {
  if (!project) return 'null';
  const spatial = project.spatial || {};
  const full = {
    schema: project.schema,
    contentRevision: project.contentRevision,
    layoutRevision: project.layoutRevision,
    meta: {
      scriptText: project.meta?.scriptText || '',
      canvasNotes: project.meta?.canvasNotes || [],
      preparationMode: project.meta?.preparationMode || null,
    },
    shots: (project.shots || []).map((s) => ({
      shotId: s.shotId,
      prompt: s.prompt || '',
      sourceText: s.sourceText || '',
      characterIds: s.characterIds || [],
      edited: Boolean(s.edited),
    })),
    refs: (project.canvas?.references || []).map((r) => ({
      objectId: r.objectId || null,
      assetId: r.assetId,
      version: r.version,
      characterId: r.characterId || null,
      label: r.label || '',
      mediaHash: mediaContentHash(r.dataUrl),
      x: r.x, y: r.y,
    })),
    results: (project.results || []).map((r) => ({
      slotId: r.slotId,
      kind: r.kind,
      ingestionStatus: r.ingestionStatus || null,
      sourceRevision: r.sourceRevision ?? null,
      fixedRevision: r.fixedRevision ?? null,
      assets: (r.assets || []).map((a) => ({
        id: a.id,
        label: a.label || '',
        sourceShotId: a.sourceShotId || null,
        sourceRevision: a.sourceRevision ?? null,
        mediaHash: mediaContentHash(a.dataUrl),
        demo: Boolean(a.demo),
      })),
      data: r.data ?? null,
    })),
    generationHistory: (project.generationHistory || []).map((h) => ({
      id: h.id, shotId: h.shotId, status: h.status,
    })),
    spatial: {
      schema: spatial.schema,
      objects: (spatial.objects || []).map((o) => ({
        objectId: o.objectId,
        kind: o.kind,
        label: o.label || '',
        text: o.text || '',
        x: o.x, y: o.y, w: o.w, h: o.h, z: o.z,
        locked: Boolean(o.locked),
        groupId: o.groupId || null,
        shotId: o.shotId || null,
        source: o.source || null,
      })),
      edges: (spatial.edges || []).map((e) => ({
        edgeId: e.edgeId,
        from: e.from,
        to: e.to,
        relation: e.relation,
        label: e.label || '',
      })),
      groups: (spatial.groups || []).map((g) => ({
        groupId: g.groupId,
        label: g.label || '',
      })),
      suppressedEdges: spatial.suppressedEdges || [],
      hiddenObjectIds: spatial.hiddenObjectIds || [],
    },
  };
  return stableStringify(full);
}

export function manifestSignature(manifest) {
  if (!manifest) return 'null';
  return stableStringify({
    manifestId: manifest.manifestId,
    attemptId: manifest.attemptId,
    revision: manifest.revision,
    templateId: manifest.templateId,
    templateVersion: manifest.templateVersion,
    items: (manifest.items || []).map((it) => ({
      slotId: it.slotId,
      kind: it.kind,
      ingestionStatus: it.ingestionStatus || null,
      sourceRevision: it.sourceRevision ?? null,
      fixedRevision: it.fixedRevision ?? null,
      data: it.data ?? null,
      assets: (it.assets || []).map((a) => ({
        id: a.id,
        label: a.label || '',
        sourceShotId: a.sourceShotId || null,
        sourceRevision: a.sourceRevision ?? null,
        mediaHash: mediaContentHash(a.dataUrl),
      })),
    })),
  });
}

export function submissionSignature(submission) {
  if (!submission) return 'null';
  return stableStringify({
    submissionId: submission.submissionId,
    version: submission.version,
    attemptId: submission.attemptId,
    manifestId: submission.manifestId,
    templateId: submission.templateId,
    templateVersion: submission.templateVersion,
    courseId: submission.courseId,
    lessonId: submission.lessonId,
    actorId: submission.actorId,
    status: submission.status,
    accepted: submission.accepted,
    immutable: submission.immutable,
    isLatest: submission.isLatest,
    receipt: submission.receipt ?? null,
  });
}

export function makeViewportKey({
  courseId,
  lessonId,
  sessionId,
  pluginId,
  ownerType,
  ownerId,
  attemptId,
  role,
  view,
  actorId = '',
  observerId = '',
  mode = '',
}) {
  return [
    courseId || '',
    lessonId || '',
    sessionId || '',
    pluginId || '',
    ownerType || 'user',
    ownerId || '',
    attemptId || '',
    role || '',
    view || '',
    mode || '',
    actorId || '',
    observerId || '',
  ].join('::');
}

function viewportStore(storage) {
  return storage || (typeof sessionStorage !== 'undefined' ? sessionStorage : null);
}

export function loadViewport(key, storage) {
  const ss = viewportStore(storage);
  if (!ss) return null;
  try {
    const raw = ss.getItem(VIEWPORT_NS);
    if (!raw) return null;
    const all = JSON.parse(raw);
    return all?.[key] ? clone(all[key]) : null;
  } catch {
    return null;
  }
}

export function saveViewport(key, viewport, storage) {
  const ss = viewportStore(storage);
  if (!ss || !key) return { ok: false, reason: 'no-storage' };
  try {
    let all = {};
    try {
      all = JSON.parse(ss.getItem(VIEWPORT_NS) || '{}') || {};
    } catch {
      all = {};
    }
    all[key] = {
      x: viewport.x,
      y: viewport.y,
      zoom: viewport.zoom,
      selectedIds: [...(viewport.selectedIds || [])],
      tool: viewport.tool || 'select',
      showMinimap: viewport.showMinimap !== false,
      savedAt: new Date().toISOString(),
    };
    ss.setItem(VIEWPORT_NS, JSON.stringify(all));
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: String(e?.message || e) };
  }
}

export function capturePersistTarget({
  courseId,
  lessonId,
  sessionId,
  pluginId,
  pluginVersion = null,
  attemptId,
  workspaceId,
  revision,
  owner,
  project,
  syncStatus,
  entityKind = 'workspace',
  entityId = null,
  entitySnapshot = null,
  actorId = null,
  mode = null,
  manifestSnapshot = null,
  linkedManifestSignature = null,
}) {
  if (!courseId || !lessonId || !sessionId || !pluginId || !attemptId || !workspaceId) {
    // 仍返回对象供调用方读到缺失，但验证会失败
  }
  if (!owner?.type || !owner?.id) {
    // 归属不完整 → 读回拒绝
  }
  const manSnap = manifestSnapshot ? clone(manifestSnapshot) : null;
  return Object.freeze({
    capturedAt: new Date().toISOString(),
    courseId: courseId ?? null,
    lessonId: lessonId ?? null,
    sessionId: sessionId ?? null,
    pluginId: pluginId ?? null,
    pluginVersion,
    attemptId: attemptId ?? null,
    workspaceId: workspaceId ?? null,
    baseRevision: revision,
    owner: clone(owner) || null,
    syncStatus,
    entityKind,
    entityId,
    entitySnapshot: entitySnapshot ? clone(entitySnapshot) : null,
    actorId,
    mode,
    projectSignature: projectSignature(project),
    projectClone: clone(project),
    manifestSnapshot: manSnap,
    manifestSignature: entityKind === 'manifest' && entitySnapshot
      ? manifestSignature(entitySnapshot)
      : (linkedManifestSignature
        || (manSnap ? manifestSignature(manSnap) : null)),
    submissionSignature: entityKind === 'submission' && entitySnapshot
      ? submissionSignature(entitySnapshot)
      : null,
  });
}

function fieldMismatch(label, expected, actual) {
  if (expected == null || expected === '') return null;
  if (actual == null || actual === '') {
    return `${label}_missing`;
  }
  if (String(expected) !== String(actual)) return `${label}_mismatch`;
  return null;
}

function requirePresent(label, value) {
  if (value == null || value === '') return `${label}_missing`;
  return null;
}

/**
 * 严格归属：attempt 与 workspace 都必须存在且字段齐全匹配。
 * 先检查真实 schema 要求字段存在，再逐一比对；不得因字段缺失跳过。
 */
function ownershipMatches(target, attempt, workspace, { workspaceMapKey = null, attemptMapKey = null } = {}) {
  if (!target) return { ok: false, reason: 'missing_target' };
  if (!target.courseId || !target.lessonId || !target.sessionId || !target.pluginId
    || !target.attemptId || !target.workspaceId || !target.owner?.type || !target.owner?.id) {
    return { ok: false, reason: 'incomplete_capture' };
  }
  if (!attempt) return { ok: false, reason: 'attempt_missing' };
  if (!workspace) return { ok: false, reason: 'workspace_missing' };

  // schema 已有关键字段必须存在（删除字段不得反而通过）
  const required = [
    requirePresent('attempt_id', attempt.attemptId),
    requirePresent('attempt_workspace', attempt.workspaceId),
    requirePresent('attempt_owner', attempt.owner),
    requirePresent('attempt_owner_type', attempt.owner?.type),
    requirePresent('attempt_owner_id', attempt.owner?.id),
    requirePresent('workspace_id', workspace.workspaceId),
    requirePresent('workspace_attempt', workspace.attemptId),
    requirePresent('workspace_owner', workspace.owner),
    requirePresent('workspace_owner_type', workspace.owner?.type),
    requirePresent('workspace_owner_id', workspace.owner?.id),
  ];
  for (const r of required) {
    if (r) return { ok: false, reason: r };
  }

  if (attemptMapKey != null && String(attemptMapKey) !== String(attempt.attemptId)) {
    return { ok: false, reason: 'attempt_key_mismatch' };
  }
  if (workspaceMapKey != null && String(workspaceMapKey) !== String(workspace.workspaceId)) {
    return { ok: false, reason: 'workspace_key_mismatch' };
  }
  if (String(attempt.attemptId) !== String(target.attemptId)) {
    return { ok: false, reason: 'attempt_mismatch' };
  }
  if (String(workspace.workspaceId) !== String(target.workspaceId)) {
    return { ok: false, reason: 'workspace_id_mismatch' };
  }
  if (String(attempt.workspaceId) !== String(target.workspaceId)) {
    return { ok: false, reason: 'attempt_workspace_mismatch' };
  }
  if (String(workspace.attemptId) !== String(target.attemptId)) {
    return { ok: false, reason: 'workspace_attempt_mismatch' };
  }

  // attempt 侧课程／课次／课堂
  const attemptCourse = fieldMismatch('course', target.courseId, attempt.courseId);
  if (attemptCourse) return { ok: false, reason: attemptCourse };
  const attemptLesson = fieldMismatch('lesson', target.lessonId, attempt.lessonId);
  if (attemptLesson) return { ok: false, reason: attemptLesson };
  const attemptSession = fieldMismatch('session', target.sessionId, attempt.sessionId);
  if (attemptSession) return { ok: false, reason: attemptSession };

  // workspace 若也声明这些字段则必须一致
  if (Object.prototype.hasOwnProperty.call(workspace, 'courseId')) {
    const c = fieldMismatch('workspace_course', target.courseId, workspace.courseId);
    if (c) return { ok: false, reason: c };
  }
  if (Object.prototype.hasOwnProperty.call(workspace, 'lessonId')) {
    const c = fieldMismatch('workspace_lesson', target.lessonId, workspace.lessonId);
    if (c) return { ok: false, reason: c };
  }
  if (Object.prototype.hasOwnProperty.call(workspace, 'sessionId')) {
    const c = fieldMismatch('workspace_session', target.sessionId, workspace.sessionId);
    if (c) return { ok: false, reason: c };
  }

  const pluginActual = attempt.plugin?.pluginId || attempt.plugin?.id || attempt.pluginId;
  const pluginMiss = fieldMismatch('plugin', target.pluginId, pluginActual);
  if (pluginMiss) return { ok: false, reason: pluginMiss };
  if (Object.prototype.hasOwnProperty.call(workspace, 'pluginId')) {
    const c = fieldMismatch('workspace_plugin', target.pluginId, workspace.pluginId);
    if (c) return { ok: false, reason: c };
  }

  if (String(attempt.owner.id) !== String(target.owner.id)) {
    return { ok: false, reason: 'owner_mismatch' };
  }
  if (String(attempt.owner.type) !== String(target.owner.type)) {
    return { ok: false, reason: 'owner_type_mismatch' };
  }
  if (String(workspace.owner.id) !== String(target.owner.id)) {
    return { ok: false, reason: 'workspace_owner_mismatch' };
  }
  if (String(workspace.owner.type) !== String(target.owner.type)) {
    return { ok: false, reason: 'workspace_owner_type_mismatch' };
  }
  return { ok: true };
}

function readStoragePayload(getRaw) {
  let raw;
  try {
    const reader = getRaw || (() => {
      if (typeof localStorage === 'undefined') {
        const err = new Error('NO_STORAGE');
        err.code = 'NO_STORAGE';
        throw err;
      }
      return localStorage.getItem(STORAGE_KEY);
    });
    raw = reader();
  } catch (e) {
    return {
      ok: false,
      reason: e?.code === 'NO_STORAGE' || /NO_STORAGE/i.test(String(e?.message || e))
        ? 'no_storage'
        : 'read_throw',
      error: String(e?.message || e),
      raw: null,
    };
  }
  if (raw == null) return { ok: false, reason: 'empty', raw: null };
  try {
    const parsed = JSON.parse(raw);
    return { ok: true, payload: parsed, state: parsed.state || parsed };
  } catch (e) {
    return { ok: false, reason: 'corrupt', error: String(e?.message || e), raw };
  }
}

function verifyWorkspaceContent(target, ws, attempt, {
  expectedRevision = null,
  requireClean = true,
  requireSignature = true,
} = {}) {
  // ownership 由调用方先检；此处再防一层
  if (!attempt || !ws) {
    return { ok: false, code: 'missing_entities', message: '缺少 attempt 或 workspace' };
  }
  if (requireClean && ws.syncStatus && ws.syncStatus !== 'clean') {
    return {
      ok: false,
      code: 'not_clean',
      message: `读回同步状态为 ${ws.syncStatus}，不能显示成功`,
      workspace: { revision: ws.revision, syncStatus: ws.syncStatus },
    };
  }
  if (expectedRevision != null && Number(ws.revision) !== Number(expectedRevision)) {
    return {
      ok: false,
      code: 'revision_mismatch',
      message: `读回 revision ${ws.revision} 与期望 ${expectedRevision} 不符`,
      workspace: { revision: ws.revision, syncStatus: ws.syncStatus },
    };
  }
  if (requireSignature) {
    const sig = projectSignature(ws.project);
    if (sig !== target.projectSignature) {
      return {
        ok: false,
        code: 'content_mismatch',
        message: '读回工程语义内容与捕获目标不一致',
        workspace: { revision: ws.revision, syncStatus: ws.syncStatus },
      };
    }
  }
  return {
    ok: true,
    message: '本机已保存',
    workspaceId: target.workspaceId,
    revision: ws.revision,
    syncStatus: ws.syncStatus,
    readSignature: projectSignature(ws.project),
  };
}

/**
 * 严格读回：必须有可用 getRawStorage；失败不得退内存。
 */
export function verifyPersistReadback(target, {
  getRawStorage,
  expectedRevision = null,
  requireClean = true,
  requireSignature = true,
} = {}) {
  if (!target?.workspaceId) {
    return { ok: false, code: 'missing_target', message: '缺少保存目标' };
  }
  if (typeof getRawStorage !== 'function') {
    return {
      ok: false,
      code: 'no_storage_reader',
      message: '未提供存储读回；不能确认本机已保存',
    };
  }
  const read = readStoragePayload(getRawStorage);
  if (!read.ok) {
    const map = {
      corrupt: 'corrupt_readback',
      empty: 'empty_readback',
      no_storage: 'no_storage',
      read_throw: 'read_throw',
    };
    return {
      ok: false,
      code: map[read.reason] || 'read_failed',
      message: ({
        corrupt: '读回损坏，未确认落盘',
        empty: '读回为空，未确认落盘',
        no_storage: '无可用本机存储，未确认落盘',
        read_throw: '读回异常，未确认落盘',
      })[read.reason] || '读回失败，未确认落盘',
      detail: read,
    };
  }
  const lab = read.state?.labHost;
  if (!lab?.attempts?.[target.attemptId]) {
    return {
      ok: false,
      code: 'attempt_missing',
      message: '读回中找不到目标 attempt',
      target,
    };
  }
  const ws = lab?.workspaces?.[target.workspaceId];
  if (!ws) {
    return {
      ok: false,
      code: 'workspace_missing',
      message: '读回中找不到目标工作区',
      target,
    };
  }
  const attempt = lab.attempts[target.attemptId];
  const own = ownershipMatches(target, attempt, ws, {
    workspaceMapKey: target.workspaceId,
    attemptMapKey: target.attemptId,
  });
  if (!own.ok) {
    return { ok: false, code: own.reason, message: `归属不符：${own.reason}` };
  }
  return verifyWorkspaceContent(target, ws, attempt, {
    expectedRevision,
    requireClean,
    requireSignature,
  });
}

/**
 * 仅供显式注入 storage 替身的测试：从替身 getRaw 读回。
 * 禁止作为生产“无 Storage 成功”后备。
 */
export function verifyPersistAgainstInjectedStorage(target, storageDriver, opts = {}) {
  if (!storageDriver || typeof storageDriver.getItem !== 'function') {
    return { ok: false, code: 'no_storage', message: '无注入存储替身，未确认落盘' };
  }
  return verifyPersistReadback(target, {
    ...opts,
    getRawStorage: () => storageDriver.getItem(STORAGE_KEY),
  });
}

/** @deprecated 名称保留但改为严格失败：无显式 storage 不得成功。 */
export function verifyPersistAgainstLab(target, lab, opts = {}) {
  void lab;
  void opts;
  return {
    ok: false,
    code: 'no_storage_reader',
    message: '禁止用内存 lab 冒充本机落盘成功；请注入可用 storage 替身',
  };
}

export function verifyManifestReadback(target, {
  getRawStorage,
  manifestId,
  expectedRevision = null,
  expectedSignature = null,
} = {}) {
  if (typeof getRawStorage !== 'function') {
    return { ok: false, code: 'no_storage_reader', message: '未提供存储读回' };
  }
  const read = readStoragePayload(getRawStorage);
  if (!read.ok) {
    return { ok: false, code: read.reason || 'read_failed', message: '读回失败，清单未确认' };
  }
  const lab = read.state?.labHost;
  if (!lab?.attempts?.[target?.attemptId]) {
    return { ok: false, code: 'attempt_missing', message: '读回中无目标 attempt' };
  }
  const manifest = lab?.manifests?.[manifestId];
  if (!manifest) {
    return { ok: false, code: 'manifest_missing', message: '读回中无目标成果清单' };
  }
  if (String(manifest.manifestId || manifestId) !== String(manifestId)) {
    return { ok: false, code: 'manifest_id_mismatch', message: '清单 ID 不符' };
  }
  if (target?.attemptId && manifest.attemptId !== target.attemptId) {
    return { ok: false, code: 'attempt_mismatch', message: '清单归属 attempt 不符' };
  }
  if (expectedRevision != null && Number(manifest.revision) !== Number(expectedRevision)) {
    return { ok: false, code: 'revision_mismatch', message: '清单 revision 不符' };
  }
  const ws = lab?.workspaces?.[target.workspaceId];
  if (!ws) {
    return { ok: false, code: 'workspace_missing', message: '读回中无工作区' };
  }
  const own = ownershipMatches(target, lab.attempts[target.attemptId], ws, {
    workspaceMapKey: target.workspaceId,
    attemptMapKey: target.attemptId,
  });
  if (!own.ok) return { ok: false, code: own.reason, message: `归属不符：${own.reason}` };

  const snap = target.entitySnapshot || null;
  if (snap) {
    if (snap.templateId != null && manifest.templateId != null
      && String(snap.templateId) !== String(manifest.templateId)) {
      return { ok: false, code: 'template_mismatch', message: '清单模板不符' };
    }
    if (snap.templateVersion != null && manifest.templateVersion != null
      && String(snap.templateVersion) !== String(manifest.templateVersion)) {
      return { ok: false, code: 'template_version_mismatch', message: '清单模板版本不符' };
    }
  }
  const wantSig = expectedSignature || target.manifestSignature || (snap ? manifestSignature(snap) : null);
  if (wantSig) {
    const got = manifestSignature(manifest);
    if (got !== wantSig) {
      return { ok: false, code: 'manifest_content_mismatch', message: '清单完整内容与捕获不符' };
    }
  } else if (!(manifest.items || []).length) {
    return { ok: false, code: 'manifest_empty', message: '清单 items 为空，未确认' };
  }
  return {
    ok: true,
    message: '本机已核对成果清单',
    manifestId,
    revision: manifest.revision,
  };
}

export function verifySubmissionReadback(target, {
  getRawStorage,
  submissionId,
  expectedSignature = null,
} = {}) {
  if (typeof getRawStorage !== 'function') {
    return { ok: false, code: 'no_storage_reader', message: '未提供存储读回' };
  }
  const read = readStoragePayload(getRawStorage);
  if (!read.ok) {
    return { ok: false, code: read.reason || 'read_failed', message: '读回失败，提交未确认' };
  }
  const lab = read.state?.labHost;
  if (!lab?.attempts?.[target?.attemptId]) {
    return { ok: false, code: 'attempt_missing', message: '读回中无目标 attempt' };
  }
  const sub = lab?.submissions?.[submissionId];
  if (!sub) {
    return { ok: false, code: 'submission_missing', message: '读回中无目标提交' };
  }
  if (target?.attemptId && sub.attemptId !== target.attemptId) {
    return { ok: false, code: 'attempt_mismatch', message: '提交归属 attempt 不符' };
  }
  const ws = lab?.workspaces?.[target.workspaceId];
  if (!ws) {
    return { ok: false, code: 'workspace_missing', message: '读回中无工作区' };
  }
  const own = ownershipMatches(target, lab.attempts[target.attemptId], ws, {
    workspaceMapKey: target.workspaceId,
    attemptMapKey: target.attemptId,
  });
  if (!own.ok) return { ok: false, code: own.reason, message: `归属不符：${own.reason}` };

  const snap = target.entitySnapshot || null;
  if (snap?.manifestId && sub.manifestId && String(snap.manifestId) !== String(sub.manifestId)) {
    return { ok: false, code: 'manifest_ref_mismatch', message: '提交引用的清单不符' };
  }
  const linkedManifest = lab.manifests?.[sub.manifestId];
  if (!linkedManifest) {
    return { ok: false, code: 'manifest_missing', message: '提交引用的清单不存在' };
  }
  // 提交→清单完整语义：用捕获时固定的清单快照／签名核对，禁止读回时倒推
  const wantManSig = target.manifestSignature
    || (target.manifestSnapshot ? manifestSignature(target.manifestSnapshot) : null);
  if (wantManSig) {
    if (manifestSignature(linkedManifest) !== wantManSig) {
      return { ok: false, code: 'manifest_content_mismatch', message: '提交引用的清单内容与捕获不符' };
    }
  }
  if (target.courseId && sub.courseId && String(target.courseId) !== String(sub.courseId)) {
    return { ok: false, code: 'course_mismatch', message: '提交课程不符' };
  }
  if (target.lessonId && sub.lessonId && String(target.lessonId) !== String(sub.lessonId)) {
    return { ok: false, code: 'lesson_mismatch', message: '提交课次不符' };
  }
  const wantSig = expectedSignature || target.submissionSignature || (snap ? submissionSignature(snap) : null);
  if (wantSig) {
    const got = submissionSignature(sub);
    if (got !== wantSig) {
      return { ok: false, code: 'submission_content_mismatch', message: '提交完整内容与捕获不符' };
    }
  }
  return {
    ok: true,
    message: '本机已核对提交',
    submissionId,
    version: sub.version,
  };
}

function recoveryTargetComplete(target) {
  if (!target || typeof target !== 'object') return false;
  if (!target.courseId || !target.lessonId || !target.sessionId || !target.pluginId) return false;
  if (!target.attemptId || !target.workspaceId) return false;
  const owner = target.owner;
  if (!owner || typeof owner !== 'object') return false;
  const ownerId = owner.id ?? owner.ownerId;
  const ownerType = owner.type ?? owner.ownerType;
  return Boolean(ownerId && ownerType);
}

/**
 * 构建恢复包。target 为空或不完整归属时返回 { ok:false }，不产出看似有效的包。
 */
export function buildRecoveryExport({
  target,
  memoryProject,
  undoPast,
  touchedSummary,
  note,
}) {
  if (!recoveryTargetComplete(target)) {
    return {
      ok: false,
      error: '恢复导出拒绝：缺少完整捕获目标归属（course/lesson/session/plugin/attempt/workspace/owner）',
    };
  }
  return {
    ok: true,
    schema: 'miframe.lab.canvasRecovery.v1',
    exportedAt: new Date().toISOString(),
    note: note || '画布保存失败恢复包：含捕获目标与内存工程，不覆盖主 STORAGE_KEY',
    target: {
      courseId: target.courseId,
      lessonId: target.lessonId,
      sessionId: target.sessionId,
      pluginId: target.pluginId,
      attemptId: target.attemptId,
      workspaceId: target.workspaceId,
      baseRevision: target.baseRevision,
      owner: clone(target.owner),
      projectSignature: target.projectSignature,
      syncStatus: target.syncStatus,
      entityKind: target.entityKind,
      entityId: target.entityId,
      actorId: target.actorId,
      mode: target.mode,
    },
    memoryProject: clone(memoryProject),
    undoSteps: Array.isArray(undoPast) ? undoPast.length : 0,
    touchedSummary: touchedSummary || null,
  };
}

export function downloadRecoveryJson(recovery, filename) {
  const text = JSON.stringify(recovery, null, 2);
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return { ok: true, text, downloaded: false };
  }
  try {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `canvas-recovery-${Date.now()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return { ok: true, text, downloaded: true };
  } catch (e) {
    return { ok: false, text, downloaded: false, error: String(e?.message || e) };
  }
}

export function canRetrySave(target, liveWorkspace) {
  if (!target || !liveWorkspace) return { ok: false, reason: '缺少目标或现场工作区' };
  if (Number(liveWorkspace.revision) > Number(target.baseRevision)) {
    return {
      ok: true,
      mode: 'merge_live',
      baseRevision: liveWorkspace.revision,
      project: liveWorkspace.project,
      reason: '现场 revision 已前进，使用内存新稿重试',
    };
  }
  return {
    ok: true,
    mode: 'retry_captured',
    baseRevision: target.baseRevision,
    project: target.projectClone,
  };
}

export function createPendingSaveGate() {
  let pending = false;
  let lastError = null;
  let lastTarget = null;
  return {
    markDirty() {
      pending = true;
    },
    clear() {
      pending = false;
      lastError = null;
    },
    setError(err, target) {
      pending = true;
      lastError = err;
      lastTarget = target || lastTarget;
    },
    isPending() {
      return pending;
    },
    getError() {
      return lastError;
    },
    getTarget() {
      return lastTarget;
    },
    assertAllowSubmit() {
      if (pending || lastError) {
        return {
          ok: false,
          message: '有未确认保存的画布编辑，请先成功保存后再固定清单／提交',
        };
      }
      return { ok: true };
    },
  };
}

/** 创建可注入故障的 memory storage 替身（仅测试）。 */
export function createMemoryStorageDriver(initial = {}) {
  const map = new Map(Object.entries(initial));
  let failSet = null;
  let failGet = null;
  return {
    getItem(k) {
      if (failGet) {
        const e = typeof failGet === 'function' ? failGet(k) : failGet;
        if (e) throw (e instanceof Error ? e : new Error(String(e)));
      }
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      if (failSet) {
        const e = typeof failSet === 'function' ? failSet(k, v) : failSet;
        if (e) throw (e instanceof Error ? e : new Error(String(e)));
      }
      map.set(k, String(v));
    },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
    _setFailSet(err) { failSet = err; },
    _setFailGet(err) { failGet = err; },
    _dump() { return Object.fromEntries(map); },
  };
}

export { STORAGE_KEY, VIEWPORT_NS, stableStringify };
