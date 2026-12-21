/**
 * 学生／投屏投影：按可见条件返回允许字段，不在视图里用样式隐藏教师信息。
 * 纯函数，不修改入参。
 */

import { effectiveFlowBlocks, effectiveFlowActivities } from './workbench.js';

const TEACHER_ONLY_VIS = new Set(['teacher_only']);

/**
 * @param {object} block
 * @param {object} opts
 * @param {Array} opts.knowledge
 * @param {boolean} opts.answerRevealed
 * @param {object} [opts.activityById]
 * @returns {object|null} 学生可见块，或 null（整块不可见）
 */
export function projectBlockForStudent(block, opts = {}) {
  if (!block) return null;
  if (TEACHER_ONLY_VIS.has(block.visibility)) return null;
  if (block.type === 'teacher_only' || block.type === 'teacher_reference') return null;

  const knowledge = opts.knowledge || [];
  const answerRevealed = Boolean(opts.answerRevealed);
  const activityById = opts.activityById || {};

  const projected = {
    id: block.id,
    type: block.type,
    title: block.title,
    stageIds: block.stageIds ? [...block.stageIds] : [],
    visibility: block.visibility,
    studentContent: block.studentContent == null ? null : structuredClone(block.studentContent),
    knowledgeRefs: [],
    activityId: block.activityId || null,
    rubricId: block.rubricId || null,
  };

  // 教师提示、参考答案字段不进入投影
  // answer 仅在开放条件满足时返回 explanation（不含完整教师参考）

  const refs = block.knowledgeRefs || [];
  for (const ref of refs) {
    const entry = knowledge.find((k) => k.id === ref.id && k.version === ref.version);
    if (!entry) continue;
    if (!entry.studentReadable) continue;
    projected.knowledgeRefs.push({
      id: entry.id,
      version: entry.version,
      title: entry.title,
      summary: entry.summary,
      sourceKb: entry.sourceKb,
      shareSet: entry.shareSet,
      origin: entry.origin,
    });
  }

  if (block.type === 'quiz' && block.answer) {
    const activity = block.activityId ? activityById[block.activityId] : null;
    const revealMode = block.answer.answerExplanationVisibility || 'after_teacher_reveal';
    const canShowAnswer =
      answerRevealed ||
      (revealMode === 'always') ||
      (activity && activity.status === 'closed' && revealMode === 'after_close');

    if (canShowAnswer) {
      projected.answer = {
        correctOptionId: block.answer.correctOptionId,
        explanation: block.answer.explanation,
      };
    }
    // 未开放时不返回 answer 字段
  }

  return projected;
}

/**
 * 投影一组内容块（学生预览／投屏）
 */
export function projectBlocksForStudent(blocks, opts = {}) {
  const out = [];
  for (const block of blocks || []) {
    const p = projectBlockForStudent(block, opts);
    if (p) out.push(p);
  }
  return out;
}

/**
 * 投屏视图：仅当前公开材料；不含教师提示、私密求助、个人 API、个人成绩
 */
export function projectScreenCast(state, session) {
  const pub = state.publications.find((p) => p.id === session.publicationId);
  const blocks = pub ? effectiveFlowBlocks(pub.blockSnapshot, pub.stageSnapshot || []) : [];
  const activityById = {};
  // 定义只来自绑定发布；运行状态只来自当前课堂。没有运行实例即未开放。
  for (const a of effectiveFlowActivities(pub?.activitySnapshot || [], blocks)) {
    activityById[a.id] = {
      ...a,
      status: 'not_open',
      answeringEnabled: false,
      ...(session.activityRuns?.[a.id] || {}),
    };
  }

  const projectedBlocks = projectBlocksForStudent(blocks, {
    knowledge: state.knowledge,
    answerRevealed: state.ui.answerRevealed,
    activityById,
  });

  const current = projectedBlocks.find((b) => b.id === session.currentBlockId) || null;

  return {
    sessionId: session.id,
    publicationId: session.publicationId,
    navigationMode: session.navigationMode,
    broadcastActive: session.broadcastActive,
    currentBlockId: session.currentBlockId,
    currentBlock: current,
    blocks: projectedBlocks,
    // 明确排除
    excluded: {
      teacherTips: true,
      privateHelpBodies: true,
      personalApi: true,
      personalGrades: true,
      knowledge090: true,
      privateNotes: true,
    },
  };
}

/**
 * 学生预览（基于草稿）
 */
export function projectStudentPreview(state) {
  const blocks = effectiveFlowBlocks(state.draft.blocks, state.draft.stages || state.unit?.stages || []);
  const activityById = Object.fromEntries(effectiveFlowActivities(state.activities || [], blocks).map((a) => [a.id, a]));
  return {
    source: 'draft',
    draftId: state.draft.id,
    resourceVersionId: state.draft.resourceVersionId,
    revision: state.draft.revision,
    blocks: projectBlocksForStudent(blocks, {
      knowledge: state.knowledge,
      answerRevealed: false,
      activityById,
    }),
    privateNotesIncluded: false,
    teacherTipsIncluded: false,
  };
}

/**
 * 检查投影结果是否泄漏教师字段（测试用）
 */
export function assertNoTeacherLeak(projectedBlock) {
  if (!projectedBlock) return true;
  if ('teacherTip' in projectedBlock && projectedBlock.teacherTip != null) return false;
  if (projectedBlock.knowledgeRefs) {
    for (const r of projectedBlock.knowledgeRefs) {
      if (r.id === 'DEMO-KNOWLEDGE-090') return false;
    }
  }
  return true;
}

/**
 * 学生插件启动包：按白名单投影，不传整个教师 state。
 * template 为已发布 ExerciseTemplateVersion；可选附带公开素材元数据。
 */
export function projectLabLaunchForStudent(template, assetsById = {}) {
  if (!template) return null;
  const assetIds = [...(template.assetRefs || [])];
  const assets = {};
  for (const id of assetIds) {
    const asset = assetsById[id];
    if (!asset) continue;
    assets[id] = {
      assetId: asset.assetId,
      version: asset.version,
      label: asset.label,
      mime: asset.mime,
      demo: asset.demo,
      dataUrl: asset.dataUrl,
      text: asset.text,
      data: asset.data,
      columns: asset.columns,
    };
  }
  return {
    protocolVersion: template.protocolVersion,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin ? { ...template.plugin } : null,
    title: template.title,
    brief: template.brief,
    inputBindings: structuredClone(template.inputBindings || []),
    submissionRequirements: structuredClone(template.submissionRequirements || []),
    preparation: template.extension?.preparationMode === 'student_practice'
      ? null
      : structuredClone(template.preparation || null),
    extension: {
      schema: template.extension?.schema,
      preparationMode: template.extension?.preparationMode,
      editable: structuredClone(template.extension?.editable || []),
      variables: structuredClone(template.extension?.variables || undefined),
    },
    assets,
    excluded: {
      teacherState: true,
      privateAnswers: true,
      otherStudents: true,
    },
  };
}

export function assertLabLaunchNoTeacherLeak(pack) {
  if (!pack) return true;
  if (pack.teacherKey || pack.privateAnswer) return false;
  if (pack.excluded?.teacherState !== true) return false;
  return true;
}
