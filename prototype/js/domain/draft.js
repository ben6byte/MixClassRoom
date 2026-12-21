/**
 * 草稿状态与修订 —— 纯领域函数；失败不返回成功结果。
 */

/**
 * 真实未解决冲突：以 conflictRemoteRevision 为准，不依赖展示文案或短暂 status。
 */
export function hasUnresolvedConflict(draft) {
  if (!draft) return false;
  return (
    draft.conflictRemoteRevision != null &&
    Number.isFinite(Number(draft.conflictRemoteRevision))
  );
}

/**
 * 是否允许进入发布：无未解决冲突，且已成功保存（非 dirty／error／saving／conflict）。
 * 保存失败与未保存语义一致：都必须先成功保存。
 */
export function isDraftReadyToPublish(draft) {
  if (!draft) return false;
  if (hasUnresolvedConflict(draft)) return false;
  if (draft.status === 'conflict' || draft.status === 'error') return false;
  if (draft.status === 'dirty' || draft.status === 'saving') return false;
  return draft.status === 'clean' || draft.status === 'saved';
}

/**
 * 标记草稿已脏；若仍有未解决冲突，保持 conflict 状态与 remote 修订标志。
 */
export function markDirty(draft, fieldHint) {
  if (!draft) return fail('validation', '缺少草稿');
  const dirtyFields = new Set(draft.dirtyFields || []);
  if (fieldHint) dirtyFields.add(fieldHint);
  const unresolved = hasUnresolvedConflict(draft);
  return ok({
    ...draft,
    status: unresolved ? 'conflict' : 'dirty',
    dirtyFields: [...dirtyFields],
    saveError: unresolved ? draft.saveError : null,
    conflictRemoteRevision: unresolved ? draft.conflictRemoteRevision : undefined,
  });
}

/**
 * 更新块的学生正文（不改发布快照）
 */
export function updateBlockStudentBody(draft, blockId, body) {
  if (!draft) return fail('validation', '缺少草稿');
  const blocks = draft.blocks.map((b) => {
    if (b.id !== blockId) return b;
    if (!b.studentContent || typeof b.studentContent !== 'object') {
      return { ...b, studentContent: { body } };
    }
    return { ...b, studentContent: { ...b.studentContent, body } };
  });
  if (!blocks.some((b) => b.id === blockId)) {
    return fail('validation', `内容块不存在: ${blockId}`);
  }
  return markDirty({ ...draft, blocks }, `block:${blockId}:body`);
}

/**
 * 更新教师提示（独立字段）
 */
export function updateBlockTeacherTip(draft, blockId, tip) {
  if (!draft) return fail('validation', '缺少草稿');
  const blocks = draft.blocks.map((b) => (b.id === blockId ? { ...b, teacherTip: tip } : b));
  if (!blocks.some((b) => b.id === blockId)) {
    return fail('validation', `内容块不存在: ${blockId}`);
  }
  return markDirty({ ...draft, blocks }, `block:${blockId}:tip`);
}

/**
 * 调整块在某阶段条目中的顺序（上移／下移）
 */
export function moveBlockInList(blockIds, blockId, direction) {
  const list = [...blockIds];
  const idx = list.indexOf(blockId);
  if (idx < 0) return fail('validation', '块不在列表中');
  const swap = direction === 'up' ? idx - 1 : idx + 1;
  if (swap < 0 || swap >= list.length) {
    return fail('validation', '已到边界，无法移动');
  }
  [list[idx], list[swap]] = [list[swap], list[idx]];
  return ok(list);
}

/**
 * 添加知识引用到块
 */
export function addKnowledgeRef(draft, blockId, ref, knowledgeCatalog) {
  if (!draft) return fail('validation', '缺少草稿');
  const entry = (knowledgeCatalog || []).find((k) => k.id === ref.id && k.version === ref.version);
  if (!entry) return fail('validation', '知识条目版本不存在');

  const blocks = draft.blocks.map((b) => {
    if (b.id !== blockId) return b;
    const refs = [...(b.knowledgeRefs || [])];
    if (refs.some((r) => r.id === ref.id && r.version === ref.version)) {
      return b;
    }
    refs.push({ id: ref.id, version: ref.version });
    return { ...b, knowledgeRefs: refs };
  });
  return markDirty({ ...draft, blocks }, `block:${blockId}:knowledge`);
}

/**
 * 开始保存
 */
export function beginSave(draft, expectedRevision) {
  if (!draft) return fail('validation', '缺少草稿');
  if (hasUnresolvedConflict(draft)) {
    return fail('conflict', '存在未解决的版本冲突，请先合并', {
      conflictRemoteRevision: draft.conflictRemoteRevision,
      localRevision: draft.revision,
    });
  }
  if (expectedRevision != null && draft.revision !== expectedRevision) {
    return fail('conflict', '基准修订不匹配，请先处理版本冲突', {
      localRevision: draft.revision,
      expectedRevision,
    });
  }
  if (draft.status === 'conflict') {
    return fail('conflict', '存在未解决的版本冲突');
  }
  return ok({ ...draft, status: 'saving', saveError: null });
}

/**
 * 保存成功
 */
export function completeSave(draft, savedAt) {
  if (!draft) return fail('validation', '缺少草稿');
  if (draft.status !== 'saving') {
    return fail('validation', '当前不在保存中');
  }
  if (hasUnresolvedConflict(draft)) {
    return fail('conflict', '保存不能在未解决冲突时完成');
  }
  return ok({
    ...draft,
    status: 'saved',
    revision: draft.revision + 1,
    dirtyFields: [],
    saveError: null,
    conflictRemoteRevision: undefined,
    lastSavedAt: savedAt || new Date().toISOString(),
  });
}

/**
 * 保存失败 —— 保留编辑内容与冲突标志
 */
export function failSave(draft, reason) {
  if (!draft) return fail('validation', '缺少草稿');
  return ok({
    ...draft,
    status: hasUnresolvedConflict(draft) ? 'conflict' : 'error',
    saveError: reason || '保存失败（模拟）',
  });
}

/**
 * 注入版本冲突
 */
export function injectConflict(draft, remoteRevision) {
  if (!draft) return fail('validation', '缺少草稿');
  const remote = Number(remoteRevision);
  if (!Number.isFinite(remote)) {
    return fail('validation', '远程修订号无效');
  }
  return ok({
    ...draft,
    status: 'conflict',
    saveError: `检测到较新草稿修订 ${remote}，禁止直接覆盖`,
    conflictRemoteRevision: remote,
  });
}

/**
 * 解决冲突：保留本地并提升基准；清除 conflictRemoteRevision
 */
export function resolveConflictKeepLocal(draft) {
  if (!draft || !hasUnresolvedConflict(draft)) {
    return fail('validation', '当前无冲突可解决');
  }
  const nextRev = Math.max(draft.revision, Number(draft.conflictRemoteRevision) || 0) + 1;
  return ok({
    ...draft,
    status: 'dirty',
    revision: nextRev,
    saveError: null,
    conflictRemoteRevision: undefined,
    dirtyFields: [...new Set([...(draft.dirtyFields || []), 'conflict_resolved'])],
  });
}

/**
 * 发布后从快照生成新草稿（不修改已发布）
 */
export function createDraftFromPublication(publication, draftId, resourceVersionId) {
  if (!publication || publication.status !== 'published') {
    return fail('validation', '只能基于已发布版本创建草稿');
  }
  return ok({
    id: draftId,
    resourceVersionId,
    basePublicationId: publication.id,
    revision: 1,
    status: 'clean',
    saveError: null,
    blocks: structuredClone(publication.blockSnapshot),
    selectedBlockId: publication.blockSnapshot[0]?.id || null,
    dirtyFields: [],
    lastSavedAt: new Date().toISOString(),
    changeSummary: '',
  });
}

/**
 * 验证已发布快照未被草稿修改污染
 */
export function publicationUnchanged(publication, expectedBlocksJson) {
  if (!publication) return false;
  return JSON.stringify(publication.blockSnapshot) === expectedBlocksJson;
}

function ok(data) {
  return { ok: true, data };
}
function fail(type, message, details) {
  return { ok: false, error: { type, message, details } };
}
