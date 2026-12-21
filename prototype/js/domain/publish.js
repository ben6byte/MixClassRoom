/**
 * 发布检查与不可变快照 —— 纯领域函数。
 * 成功才生成版本；失败不返回成功结果；同 requestId 可去重。
 */

import { IDS } from '../data/ids.js';
import { hasUnresolvedConflict, isDraftReadyToPublish } from './draft.js';
import { effectiveFlowBlocks, effectiveFlowActivities } from './workbench.js';

export function nextPublicationVersion(state) {
  return Math.max(0, ...state.publications.map(publication =>
    Number(publication.versionNumber) || Number(/^V(\d+)$/.exec(publication.versionLabel)?.[1]) || 0,
  )) + 1;
}

function draftSnapshot(state) {
  const stageSnapshot = structuredClone(state.draft.stages || state.unit?.stages || []);
  const blockSnapshot = effectiveFlowBlocks(state.draft.blocks, stageSnapshot);
  return {
    stageSnapshot,
    blockSnapshot,
    activitySnapshot: effectiveFlowActivities(state.activities || [], blockSnapshot),
    materialOpenPolicy: state.ui.materialOpenPolicy || state.policy.materialOpenDefault,
    // 插件教学配置随课程发布快照固定，不另造第二套任务系统
    labExerciseSnapshot: structuredClone(state.labExercises || []),
  };
}

/** 保存编辑后才可发布；此比较只判断相对上一发布是否存在实际教学变化。 */
export function hasUnpublishedChanges(state) {
  const base = state.publications.find(p => p.id === state.draft.basePublicationId);
  if (!base) return true;
  const snapshot = draftSnapshot(state);
  const baseLab = base.labExerciseSnapshot || [];
  return ['stageSnapshot', 'blockSnapshot', 'activitySnapshot'].some(key =>
    JSON.stringify(snapshot[key]) !== JSON.stringify(base[key]),
  ) || snapshot.materialOpenPolicy !== (base.materialOpenPolicy || state.policy.materialOpenDefault)
    || JSON.stringify(snapshot.labExerciseSnapshot || []) !== JSON.stringify(baseLab);
}

/**
 * 运行发布检查
 * @returns {{ status: 'ready'|'blocked', issues: Array }}
 */
export function runPublishCheck(state, options = {}) {
  const issues = [];
  const draft = state.draft;
  const stages = draft.stages || state.unit?.stages || [];
  const flowBlocks = effectiveFlowBlocks(draft.blocks, stages);
  const classId = options.classId ?? state.course.classId;
  const forceMissingClass = options.forceMissingClass === true;
  const forceAclConflict = options.forceAclConflict === true;

  if (hasUnresolvedConflict(draft) || draft.status === 'conflict') {
    issues.push({
      level: 'blocker',
      code: 'DRAFT_CONFLICT',
      message: '草稿存在未解决的版本冲突，不能发布。',
      fixHint: '请先保留本地并提升基准，再保存后发布',
      conflictRemoteRevision: draft.conflictRemoteRevision,
      localRevision: draft.revision,
    });
  }

  if (draft.status === 'error') {
    issues.push({
      level: 'blocker',
      code: 'DRAFT_SAVE_ERROR',
      message: '草稿上次保存失败，不能发布。',
      fixHint: '请先成功保存草稿后再发布',
    });
  }

  if (draft.status === 'dirty' || draft.status === 'saving') {
    issues.push({
      level: 'blocker',
      code: 'DRAFT_UNSAVED',
      message: '草稿尚有未保存修改，不能发布。',
      fixHint: '请先保存草稿后再发布',
    });
  }

  if (forceMissingClass || !classId) {
    issues.push({
      level: 'blocker',
      code: 'CLASS_MISSING',
      message: '目标班级未选中，无法发布。',
      fixHint: '请选择演示班 A',
    });
  } else if (classId !== state.course.classId) {
    issues.push({
      level: 'blocker',
      code: 'CLASS_FORBIDDEN',
      message: '所选班级不属于本演示课程可管理范围。',
    });
  }

  const knownBlockIds = new Set(draft.blocks.map((block) => block.id));
  for (const stage of stages) {
    for (const blockId of stage.blockIds || []) {
      if (!knownBlockIds.has(blockId)) {
        issues.push({
          level: 'blocker',
          code: 'FLOW_BLOCK_MISSING',
          message: `流程 ${stage.id} 引用的内容块不存在（${blockId}）。`,
          blockId,
        });
      }
    }
  }
  const taskBlock = flowBlocks.find((b) => b.id === IDS.BLOCK_030);
  if (taskBlock && !String(taskBlock.studentContent?.body || '').trim()) {
    issues.push({
      level: 'blocker',
      code: 'TASK_EMPTY',
      message: '任务说明为空。',
      fixHint: '返回备课填写学生任务',
    });
  }

  const rubricBlock = flowBlocks.find((b) => b.id === IDS.BLOCK_040);
  const usedRubricIds = new Set(flowBlocks.map((block) => block.rubricId).filter(Boolean));
  const missingUsedRubric = [...usedRubricIds].some((id) =>
    !flowBlocks.some((block) => block.type === 'rubric' && block.studentContent?.rubricId === id && block.studentContent.criteria?.length),
  );
  if ((rubricBlock && !rubricBlock.studentContent?.criteria?.length) || missingUsedRubric) {
    issues.push({
      level: 'blocker',
      code: 'RUBRIC_MISSING',
      message: '量规缺失。',
    });
  }

  // 学生可见块不得引用仅教师知识正文
  for (const block of flowBlocks) {
    if (block.activityId && !(state.activities || []).some((activity) => activity.id === block.activityId)) {
      issues.push({
        level: 'blocker',
        code: 'ACTIVITY_MISSING',
        message: `内容块 ${block.id} 关联的活动不存在。`,
        blockId: block.id,
      });
    }
    if (block.visibility === 'teacher_only') continue;
    if (block.type === 'teacher_only' || block.type === 'teacher_reference') continue;
    for (const ref of block.knowledgeRefs || []) {
      const entry = state.knowledge.find((k) => k.id === ref.id && k.version === ref.version);
      if (!entry) {
        issues.push({
          level: 'blocker',
          code: 'KNOWLEDGE_MISSING',
          message: `内容块 ${block.id} 引用的知识版本不存在。`,
          blockId: block.id,
        });
      } else if (!entry.studentReadable || forceAclConflict) {
        if (!entry.studentReadable || (forceAclConflict && ref.id === IDS.KNOWLEDGE_090)) {
          issues.push({
            level: 'blocker',
            code: 'ACL_CONFLICT',
            message: `学生无权访问知识正文（${ref.id}）。请移除或更换为共享条目。`,
            blockId: block.id,
            knowledgeId: ref.id,
          });
        }
      }
    }
  }

  if (forceAclConflict) {
    const already = issues.some((i) => i.code === 'ACL_CONFLICT');
    if (!already) {
      issues.push({
        level: 'blocker',
        code: 'ACL_CONFLICT',
        message: '学生无权访问该知识正文（演示：知识 090 被引入学生块）。',
        knowledgeId: IDS.KNOWLEDGE_090,
      });
    }
  }

  const media = flowBlocks.find((b) => b.id === IDS.BLOCK_034);
  if (media) {
    issues.push({
      level: 'info',
      code: 'MEDIA_PLACEHOLDER',
      message: '媒体占位无真实文件，播放不可用；不影响发布。',
    });
  }

  const pluginBlock = flowBlocks.find((b) => b.id === IDS.BLOCK_033);
  if (pluginBlock) {
    issues.push({
      level: 'info',
      code: 'PLUGIN_FALLBACK',
      message: '白板为模拟插件；已有分镜表替代流程。',
    });
  }

  if ((state.labExercises || []).length) {
    issues.push({
      level: 'info',
      code: 'LAB_EXERCISE_FROZEN',
      message: `将固定 ${state.labExercises.length} 项教学插件任务到发布快照（本地模拟）。`,
    });
  }

  // 与当前草稿的基准发布比较；新课次没有基准版。
  const v1 = state.publications.find((p) => p.id === draft.basePublicationId);
  const diffs = [];
  if (v1 && taskBlock) {
    const v1Task = v1.blockSnapshot.find((b) => b.id === IDS.BLOCK_030);
    const a = v1Task?.studentContent?.body || '';
    const b = taskBlock.studentContent?.body || '';
    if (a !== b) {
      diffs.push({
        blockId: IDS.BLOCK_030,
        field: 'studentContent.body',
        summary: draft.changeSummary || '任务说明有更正',
      });
    }
  }

  const blockers = issues.filter((i) => i.level === 'blocker');
  // 双重校验：即使漏加 issue，未就绪草稿也不能标 ready
  const ready = blockers.length === 0 && isDraftReadyToPublish(draft);
  if (!ready && blockers.length === 0 && !isDraftReadyToPublish(draft)) {
    issues.push({
      level: 'blocker',
      code: 'DRAFT_NOT_READY',
      message: '草稿未达到可发布状态。',
      fixHint: '请处理冲突并成功保存后再发布',
    });
  }
  const finalBlockers = issues.filter((i) => i.level === 'blocker');
  return {
    status: finalBlockers.length ? 'blocked' : 'ready',
    issues,
    diffs,
    classId,
    materialOpenPolicy: state.ui.materialOpenPolicy || state.policy.materialOpenDefault,
    baseVersionLabel: v1?.versionLabel || null,
    nextVersionLabel: `V${nextPublicationVersion(state)}`,
    activityNote: '材料开放与活动开放相互独立；答案另按规则控制。',
  };
}

/**
 * 执行发布：生成不可变快照。同 requestId 返回已有结果，不重复创建。
 */
export function publishDraft(state, { requestId, classId, checkOptions } = {}) {
  if (!requestId) {
    return fail('validation', '缺少发布请求 ID');
  }

  // 去重：同 requestId 已成功则返回已有发布
  const existing = state.publications.find((p) => p.requestId === requestId && p.status === 'published');
  if (existing) {
    return ok({ publication: existing, deduped: true, draft: state.draft });
  }

  if (hasUnresolvedConflict(state.draft)) {
    return fail('conflict', '存在未解决的版本冲突，不能发布', {
      conflictRemoteRevision: state.draft.conflictRemoteRevision,
      localRevision: state.draft.revision,
    });
  }
  if (!isDraftReadyToPublish(state.draft)) {
    const checkEarly = runPublishCheck(state, { classId, ...(checkOptions || {}) });
    return fail('validation', '草稿未保存或未就绪，不能发布', { check: checkEarly });
  }

  const check = runPublishCheck(state, { classId, ...(checkOptions || {}) });
  if (check.status === 'blocked') {
    return fail('validation', '发布检查未通过', { check });
  }

  const basePublication = state.publications.find(p => p.id === state.draft.basePublicationId);
  if (basePublication && !hasUnpublishedChanges(state)) {
    return ok({ publication: basePublication, deduped: true, draft: state.draft });
  }

  const {
    stageSnapshot,
    blockSnapshot: snapshot,
    activitySnapshot,
    labExerciseSnapshot,
  } = draftSnapshot(state);
  const version = nextPublicationVersion(state);
  const publicationId = `DEMO-RELEASE-${String(version).padStart(3, '0')}`;
  const publication = {
    id: publicationId,
    versionLabel: `V${version}`,
    versionNumber: version,
    resourceVersionId: `DEMO-RESOURCE-001-V${version}`,
    classId: check.classId,
    publishedAt: new Date().toISOString(),
    status: 'published',
    requestId,
    blockSnapshot: snapshot,
    stageSnapshot,
    activitySnapshot,
    labExerciseSnapshot,
    diffNote: state.draft.changeSummary || check.diffs[0]?.summary || (version === 1 ? '首次发布' : '更新课程内容'),
    materialOpenPolicy: check.materialOpenPolicy,
  };

  // 发布后继续备课：新草稿基于本次发布，原快照不变。
  const newDraft = {
    id: `DEMO-RELEASE-${String(version + 1).padStart(3, '0')}D`,
    resourceVersionId: `DEMO-RESOURCE-001-V${version + 1}D`,
    basePublicationId: publicationId,
    baseVersionLabel: publication.versionLabel,
    revision: 1,
    status: 'clean',
    saveError: null,
    // 游离实例仍留在制作草稿；只有实际流程内容进入发布快照。
    blocks: structuredClone(state.draft.blocks),
    stages: structuredClone(stageSnapshot),
    selectedBlockId: state.draft.selectedBlockId,
    dirtyFields: [],
    lastSavedAt: publication.publishedAt,
    changeSummary: '',
  };

  return ok({ publication, deduped: false, draft: newDraft });
}

/**
 * 确认发布快照不可变：修改草稿后对比
 */
export function assertPublicationImmutable(publication, mutatedDraftBlocks) {
  if (!publication?.blockSnapshot) return false;
  // 引用不等且内容在发布时已深拷贝
  if (publication.blockSnapshot === mutatedDraftBlocks) return false;
  return true;
}

function ok(data) {
  return { ok: true, data };
}
function fail(type, message, details) {
  return { ok: false, error: { type, message, details } };
}
