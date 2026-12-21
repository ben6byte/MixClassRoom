/**
 * 制作暂存／课程实例／流程顺序 —— 纯领域函数。
 */

import { markDirty } from './draft.js';

function ok(data) {
  return { ok: true, data };
}
function fail(type, message, details) {
  return { ok: false, error: { type, message, details } };
}

export function newId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

const PRIVATE_TYPES = new Set(['teacher_only', 'teacher_reference']);
const DESCRIPTION_TYPES = new Set(['rubric', 'objectives', 'board_template']);

function isPrivateBlock(block) {
  return block?.visibility === 'teacher_only' || PRIVATE_TYPES.has(block?.type);
}

function editableContentField(block) {
  if (block?.type === 'quiz') return 'stem';
  if (block?.type === 'script') return 'scene';
  if (block?.type === 'media_placeholder') return 'caption';
  if (block?.type === 'plugin_entry') return 'label';
  if (DESCRIPTION_TYPES.has(block?.type)) return 'description';
  return 'body';
}

/** 编辑器正文读写使用同一字段映射；结构化集合仍由专用编辑器维护。 */
export function editableBody(block) {
  if (!block) return '';
  if (isPrivateBlock(block)) return String(block.teacherTip ?? '');
  return String(block.studentContent?.[editableContentField(block)] ?? '');
}

/** 返回独立副本，不修改输入；教师内容不会被写进学生字段。 */
export function applyEditableFields(block, fields = {}) {
  if (!block) return null;
  const next = structuredClone(block);
  if (fields.title != null) next.title = String(fields.title);
  if (fields.body != null) {
    if (isPrivateBlock(next)) {
      next.teacherTip = String(fields.body);
    } else {
      const content = next.studentContent && typeof next.studentContent === 'object'
        ? next.studentContent
        : {};
      next.studentContent = { ...content, [editableContentField(next)]: String(fields.body) };
    }
  }
  if (fields.tip != null) next.teacherTip = String(fields.tip);
  return next;
}

/** 按流程顺序输出唯一的有效实例，并按实际挂载位置重建 stageIds。 */
export function effectiveFlowBlocks(blocks = [], stages = []) {
  const byId = new Map(blocks.map((block) => [block.id, block]));
  const placements = new Map();
  for (const stage of stages || []) {
    for (const id of stage.blockIds || []) {
      if (!byId.has(id)) continue;
      if (!placements.has(id)) placements.set(id, []);
      if (!placements.get(id).includes(stage.id)) placements.get(id).push(stage.id);
    }
  }
  return [...placements].map(([id, stageIds]) => ({
    ...structuredClone(byId.get(id)),
    stageIds,
  }));
}

export function effectiveFlowActivities(activities = [], blocks = []) {
  const usedIds = new Set(blocks.map((block) => block.activityId).filter(Boolean));
  return activities.filter((activity) => usedIds.has(activity.id)).map((activity) => structuredClone(activity));
}

/** 每个新增题目有独立题干、选项、答案身份；正确答案仍指向本题选项。 */
function withFreshQuestionIdentity(block) {
  if (block.type !== 'quiz' || !block.studentContent) return block;
  const optionIds = new Map();
  const content = block.studentContent;
  const questionId = newId('DEMO-QUESTION');
  content.options = (content.options || []).map((option) => {
    const id = newId('DEMO-OPTION');
    optionIds.set(option.id, id);
    return { ...option, id };
  });
  content.questionId = questionId;
  if (block.answer) {
    block.answer.id = newId('DEMO-ANSWER-KEY');
    block.answer.questionId = questionId;
    if (block.answer.correctOptionId != null) {
      block.answer.correctOptionId = optionIds.get(block.answer.correctOptionId) ?? null;
    }
    if (Array.isArray(block.answer.correctOptionIds)) {
      block.answer.correctOptionIds = block.answer.correctOptionIds.map((id) => optionIds.get(id)).filter(Boolean);
    }
  }
  return block;
}

function dirtyDraft(draft, patch, hint) {
  return markDirty({ ...draft, ...patch }, hint).data;
}

export function syncUnitStagesFromDraft(state) {
  if (!state?.draft?.stages || !state.unit) return state;
  return {
    ...state,
    unit: { ...state.unit, stages: structuredClone(state.draft.stages) },
  };
}

/** 从目录项或模板块创建制作暂存（不改来源、不进流程） */
export function createStagingDraft(state, catalogItem, templateBlock) {
  if (!catalogItem) return fail('validation', '缺少目录项');
  const id = newId('STAGING');
  let block;
  if (templateBlock) {
    block = withFreshQuestionIdentity(structuredClone(templateBlock));
    block.id = newId('DEMO-BLOCK');
  } else {
    block = buildBlockFromCatalog(catalogItem, newId('DEMO-BLOCK'));
  }
  const draft = {
    id,
    catalogItemId: catalogItem.id,
    title: catalogItem.title,
    kind: catalogItem.kind,
    block,
    updatedAt: new Date().toISOString(),
    status: 'saved',
  };
  const stagingDrafts = { ...state.workbench.stagingDrafts, [id]: draft };
  return ok({
    ...state,
    workbench: {
      ...state.workbench,
      stagingDrafts,
      activeStagingId: id,
      mode: 'staging',
    },
    draft: {
      ...state.draft,
      selectedBlockId: null,
    },
  });
}

function buildBlockFromCatalog(item, blockId) {
  const base = {
    id: blockId,
    type: mapKindToType(item.kind),
    title: item.title,
    stageIds: [],
    visibility: item.kind === 'knowledge' ? 'shared' : 'shared',
    studentContent: null,
    teacherTip: null,
    answer: null,
    knowledgeRefs: [],
    activityId: null,
    rubricId: null,
    sourceCatalogId: item.id,
  };
  if (item.kind === 'knowledge') {
    base.type = 'task';
    base.studentContent = {
      body: item.summary || '',
    };
    base.knowledgeRefs = [{ id: item.knowledgeId, version: item.knowledgeVersion || 1 }];
  } else if (item.kind === 'ppt_draft') {
    base.type = 'task';
    base.studentContent = {
      body: '讲解页提纲（演示）\n1. 人物目标\n2. 转折动作\n3. 镜头理由',
      pptPages: [
        { title: '人物目标', note: '甲催促／乙回避' },
        { title: '转折动作', note: '放下钥匙' },
        { title: '镜头理由', note: '观众如何理解留下' },
      ],
    };
  } else if (item.kind === 'image_placeholder') {
    base.type = 'media_placeholder';
    base.studentContent = {
      mediaId: 'DEMO-MEDIA-IMG',
      caption: item.title,
      note: '图片占位 · 暂无真实文件（演示）',
    };
  } else if (item.kind === 'discussion' || item.kind === 'practice' || item.kind === 'homework') {
    base.type = 'task';
    base.studentContent = { body: item.summary || item.title };
  } else if (item.kind === 'course_qa') {
    base.type = 'task';
    base.studentContent = {
      body: '课程问答入口（演示配置）。学生可就获准知识提问；未接真实问答服务。',
    };
  } else {
    base.type = 'task';
    base.studentContent = { body: item.summary || '' };
  }
  return base;
}

function mapKindToType(kind) {
  const map = {
    script: 'script',
    quiz: 'quiz',
    media_placeholder: 'media_placeholder',
    plugin_entry: 'plugin_entry',
    task: 'task',
  };
  return map[kind] || 'task';
}

export function updateStagingDraft(state, stagingId, patch) {
  const cur = state.workbench.stagingDrafts[stagingId];
  if (!cur) return fail('validation', '暂存不存在');
  const next = {
    ...cur,
    ...patch,
    block: patch.block ? patch.block : cur.block,
    updatedAt: new Date().toISOString(),
    status: 'dirty',
  };
  return ok({
    ...state,
    workbench: {
      ...state.workbench,
      stagingDrafts: { ...state.workbench.stagingDrafts, [stagingId]: next },
      mode: 'staging',
      activeStagingId: stagingId,
    },
  });
}

export function markStagingSaved(state, stagingId) {
  const cur = state.workbench.stagingDrafts[stagingId];
  if (!cur) return fail('validation', '暂存不存在');
  const next = { ...cur, status: 'saved', updatedAt: new Date().toISOString() };
  return ok({
    ...state,
    workbench: {
      ...state.workbench,
      stagingDrafts: { ...state.workbench.stagingDrafts, [stagingId]: next },
    },
  });
}

/**
 * 将暂存加入教学流程：复制为课程实例块；可选新建活动（默认未开放）。
 */
export function insertStagingIntoFlow(state, stagingId, { stageId, index } = {}) {
  const staging = state.workbench.stagingDrafts[stagingId];
  if (!staging) return fail('validation', '暂存不存在');
  const stages = structuredClone(state.draft.stages || state.unit.stages);
  const stage = stages.find((s) => s.id === stageId);
  if (!stage) return fail('validation', '阶段不存在');

  const block = withFreshQuestionIdentity(structuredClone(staging.block));
  block.id = newId('DEMO-BLOCK');
  block.stageIds = [stageId];
  block.sourceCatalogId = staging.catalogItemId;
  block.fromStagingId = stagingId;

  let activities = structuredClone(state.activities || []);
  const needsActivity = ['discussion', 'practice', 'homework', 'quiz'].includes(staging.kind);
  if (needsActivity) {
    const actId = newId('DEMO-ACTIVITY');
    activities.push({
      id: actId,
      title: staging.title,
      stageId,
      status: 'not_open',
      openPolicy: 'teacher_open',
      answerReveal: 'never_auto',
      answeringEnabled: false,
      responseForms: staging.kind === 'quiz' ? ['choice', 'text'] : ['text'],
      createdFromStaging: stagingId,
    });
    block.activityId = actId;
  }

  const list = stage.blockIds || (stage.blockIds = []);
  const at = index == null || index < 0 || index > list.length ? list.length : index;
  list.splice(at, 0, block.id);
  // 权威：blockIds；items 为授课导航兼容视图，与 blockIds 一一对齐
  if (!Array.isArray(stage.items)) stage.items = [];
  stage.items = syncItemsToBlockIds(stage, [...state.draft.blocks, block]);

  const blocks = [...state.draft.blocks, block];
  let next = {
    ...state,
    activities,
    draft: dirtyDraft(state.draft, {
      blocks,
      stages,
      selectedBlockId: block.id,
    }, 'flow:insert'),
    workbench: {
      ...state.workbench,
      mode: 'course',
      activeStagingId: stagingId,
      selectedStageId: stageId,
    },
  };
  next = syncUnitStagesFromDraft(next);
  return ok(next);
}

/** 更新当前课程实例块（不改其他实例／来源） */
export function updateCourseBlock(state, blockId, patchBlock) {
  if (!blockId) return fail('validation', '缺少块 ID');
  const blocks = state.draft.blocks.map((b) =>
    b.id === blockId ? { ...structuredClone(b), ...structuredClone(patchBlock), id: blockId } : b,
  );
  if (!blocks.some((b) => b.id === blockId)) return fail('validation', '课程实例不存在');
  return ok({
    ...state,
    draft: dirtyDraft(state.draft, {
      blocks,
      selectedBlockId: blockId,
    }, `block:${blockId}`),
    workbench: { ...state.workbench, mode: 'course' },
  });
}

/** 复制为新环节：新块 ID，活动若有则新开独立未开放活动 */
export function copyCourseBlock(state, blockId, requestedStageId) {
  const src = state.draft.blocks.find((b) => b.id === blockId);
  if (!src) return fail('validation', '源环节不存在');
  const stages = structuredClone(state.draft.stages || state.unit.stages);
  const preferredId = requestedStageId ?? state.workbench?.selectedStageId;
  let stage = preferredId
    ? stages.find((s) => s.id === preferredId && (s.blockIds || []).includes(blockId))
    : null;
  if (requestedStageId && !stage) return fail('validation', '所选阶段不包含源环节');
  if (!stage) stage = stages.find((s) => (s.blockIds || []).includes(blockId));
  if (!stage) return fail('validation', '找不到所在阶段');
  const stageId = stage.id;

  const block = withFreshQuestionIdentity(structuredClone(src));
  block.id = newId('DEMO-BLOCK');
  block.title = `${src.title}（副本）`;
  block.stageIds = [stageId];
  block.copiedFrom = src.id;

  let activities = structuredClone(state.activities || []);
  if (src.activityId) {
    const srcAct = activities.find((a) => a.id === src.activityId);
    const actId = newId('DEMO-ACTIVITY');
    activities.push({
      ...(srcAct || {
        title: block.title,
        stageId,
        openPolicy: 'teacher_open',
        answerReveal: 'never_auto',
        responseForms: ['text'],
      }),
      id: actId,
      title: block.title,
      stageId,
      status: 'not_open',
      answeringEnabled: false,
      copiedFrom: src.activityId,
    });
    block.activityId = actId;
  }

  const list = stage.blockIds || (stage.blockIds = []);
  const idx = list.indexOf(blockId);
  list.splice(idx < 0 ? list.length : idx + 1, 0, block.id);
  stage.items = syncItemsToBlockIds(stage, state.draft.blocks.concat(block));

  let next = {
    ...state,
    activities,
    draft: dirtyDraft(state.draft, {
      blocks: [...state.draft.blocks, block],
      stages,
      selectedBlockId: block.id,
    }, 'flow:copy'),
    workbench: { ...state.workbench, mode: 'course', selectedStageId: stageId },
  };
  next = syncUnitStagesFromDraft(next);
  return ok(next);
}

export function moveBlockInStage(state, stageId, blockId, direction) {
  if (!['up', 'down'].includes(direction)) return fail('validation', '排序方向无效');
  const stages = structuredClone(state.draft.stages || state.unit.stages);
  const stage = stages.find((s) => s.id === stageId);
  if (!stage) return fail('validation', '阶段不存在');
  const list = [...(stage.blockIds || [])];
  const idx = list.indexOf(blockId);
  if (idx < 0) return fail('validation', '块不在该阶段');
  const swap = direction === 'up' ? idx - 1 : idx + 1;
  if (swap < 0 || swap >= list.length) return fail('validation', '已到边界');
  [list[idx], list[swap]] = [list[swap], list[idx]];
  stage.blockIds = list;
  stage.items = syncItemsToBlockIds(stage, state.draft.blocks);

  let next = {
    ...state,
    draft: dirtyDraft(state.draft, {
      stages,
    }, 'flow:move'),
  };
  next = syncUnitStagesFromDraft(next);
  return ok(next);
}

/** 从本课移除：不删除来源资料与暂存 */
export function removeBlockFromFlow(state, stageId, blockId) {
  const stages = structuredClone(state.draft.stages || state.unit.stages);
  const stage = stages.find((s) => s.id === stageId);
  if (!stage) return fail('validation', '阶段不存在');
  if (!(stage.blockIds || []).includes(blockId)) return fail('validation', '所选阶段不包含该环节');
  stage.blockIds = (stage.blockIds || []).filter((id) => id !== blockId);
  stage.items = syncItemsToBlockIds(stage, state.draft.blocks);
  // 块仍保留在 draft.blocks；不删除来源目录与制作暂存
  let next = {
    ...state,
    draft: dirtyDraft(state.draft, {
      stages,
      selectedBlockId: state.draft.selectedBlockId === blockId ? null : state.draft.selectedBlockId,
    }, 'flow:remove'),
    workbench: {
      ...state.workbench,
      selectedStageId: state.draft.selectedBlockId === blockId ? null : state.workbench?.selectedStageId,
    },
  };
  next = syncUnitStagesFromDraft(next);
  return ok(next);
}

/**
 * 按 stage.blockIds 重建 items，保证备课卡序与授课导航一致。
 * 保留已有 item 的 id/label/kind；新块补默认项。
 */
export function syncItemsToBlockIds(stage, allBlocks = []) {
  const blockIds = stage.blockIds || [];
  const prev = Array.isArray(stage.items) ? stage.items : [];
  const byBlock = new Map();
  for (const it of prev) {
    for (const bid of it.blockIds || []) {
      if (!byBlock.has(bid)) byBlock.set(bid, it);
    }
  }
  return blockIds.map((bid) => {
    const old = byBlock.get(bid);
    if (old) {
      const multi = (old.blockIds || []).length > 1;
      return {
        id: multi ? newId('flow-item') : old.id,
        label: old.label,
        blockIds: [bid],
        kind: old.kind || 'lecture',
      };
    }
    const block = allBlocks.find((b) => b.id === bid);
    return {
      id: newId('flow-item'),
      label: block?.title || bid,
      blockIds: [bid],
      kind: block?.activityId ? 'practice' : 'lecture',
    };
  });
}

export function filterCatalog(items, { category, search }) {
  const q = (search || '').trim().toLowerCase();
  return (items || []).filter((it) => {
    if (category && it.category !== category) return false;
    if (!q) return true;
    return (
      it.title.toLowerCase().includes(q) ||
      (it.summary || '').toLowerCase().includes(q) ||
      (it.kind || '').toLowerCase().includes(q)
    );
  });
}

/** 缩略摘要：结构预览文本，不冒充真实媒体 */
export function thumbSummary(block) {
  if (!block) return { kindLabel: '空', lines: ['暂无内容'] };
  const type = block.type;
  if (type === 'script') {
    const n = block.studentContent?.lines?.length || 0;
    return { kindLabel: '阅读', lines: [block.studentContent?.scene?.slice(0, 36) || block.title, `${n} 段对白`] };
  }
  if (type === 'quiz') {
    return { kindLabel: '题目', lines: [(block.studentContent?.stem || '').slice(0, 40) || '判断题'] };
  }
  if (type === 'media_placeholder') {
    return {
      kindLabel: '媒体占位',
      lines: [block.studentContent?.caption || block.title, '无真实文件'],
    };
  }
  if (type === 'plugin_entry') {
    return { kindLabel: '工具', lines: [block.studentContent?.label || block.title, '模拟入口'] };
  }
  if (block.studentContent?.pptPages) {
    return {
      kindLabel: '讲解页',
      lines: block.studentContent.pptPages.slice(0, 3).map((p) => p.title),
    };
  }
  if (block.studentContent?.body) {
    return { kindLabel: '任务', lines: [String(block.studentContent.body).slice(0, 42)] };
  }
  if (type === 'rubric') return { kindLabel: '量规', lines: ['作品评价维度'] };
  if (type === 'objectives') return { kindLabel: '目标', lines: ['学习目标'] };
  if (type === 'teacher_only' || type === 'teacher_reference') {
    return { kindLabel: '教师', lines: ['仅教师可见'] };
  }
  return { kindLabel: '内容', lines: [block.title] };
}
