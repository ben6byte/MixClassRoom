/**
 * 模拟服务适配器：统一返回成功数据或明确错误类型。
 * AI／插件／学情均为预置演示，不做真实调用。
 */

import { IDS } from '../data/ids.js';
import { createSourceTemplates } from '../data/fixture.js';
import { getState, patchState, snapshotSession } from './store.js';
import * as draftDom from '../domain/draft.js';
import * as publishDom from '../domain/publish.js';
import * as classDom from '../domain/classroom.js';
import * as wb from '../domain/workbench.js';
import { normalizeLayout } from '../domain/migrate.js';
import {
  projectStudentPreview,
  projectScreenCast,
} from '../domain/projection.js';
import { patchStateSoft } from './store.js';

function ok(data) {
  return { ok: true, data };
}
function fail(type, message, details) {
  return { ok: false, error: { type, message, details } };
}

function fault() {
  return getState().ui.faultMode;
}

/**
 * 进行中的课堂是否与学生侧断线。
 * 全局 DISCONNECTED 仅作用于 faultSessionId 绑定的课堂；其它课堂看自身 connectionStatus。
 */
export function isLiveDisconnected(session) {
  if (!session || session.status !== 'live') return false;
  if (session.connectionStatus === 'offline' || session.connectionStatus === 'reconnecting') {
    return true;
  }
  const state = getState();
  return (
    state.ui.faultMode === 'DEMO-SCENARIO-DISCONNECTED' &&
    state.ui.faultSessionId === session.id
  );
}

/** 服务端会话缓存：局部 session ID 必须同时带课次命名空间。 */
const serverSessionCache = {};
function sessionCacheKey(sessionId, state = getState()) {
  return `${state.workspace?.activeLessonId || 'legacy'}:${sessionId}`;
}

export function cacheServerSession(sessionId) {
  const snap = snapshotSession(sessionId);
  if (snap) serverSessionCache[sessionCacheKey(sessionId)] = structuredClone(snap);
}

export function getCachedServerSession(sessionId) {
  const snapshot = serverSessionCache[sessionCacheKey(sessionId)];
  return snapshot ? structuredClone(snapshot) : null;
}

export function getTodos(state = getState()) {
  const latestSubs = state.submissions.filter((s) => s.isLatest);
  const pendingReview = latestSubs.filter((s) => s.status === 'pending_review').length;
  const needsRevision = latestSubs.filter((s) => s.status === 'needs_revision').length;
  const waitingTeacher = state.helpThreads.filter((t) => t.status === 'waiting_teacher').length;
  const waitingStudent = state.helpThreads.filter((t) => t.status === 'waiting_student').length;
  const pendingContrib = state.contribution?.status === 'pending_review' ? 1 : 0;
  const teacherTodos = pendingReview + waitingTeacher + pendingContrib;
  return {
    pendingReview,
    needsRevision,
    waitingTeacher,
    waitingStudent,
    unresolvedHelp: waitingTeacher + waitingStudent,
    pendingContrib,
    teacherTodos,
    members: 2,
  };
}

export function getStats(state = getState()) {
  const todos = getTodos(state);
  const answers = state.answers || [];
  const answered = new Set(answers.map((a) => a.studentId)).size;
  const correct = answers.filter((a) => a.correct).length;
  const answeredCount = answers.length;
  const rate = answeredCount === 0 ? null : Math.round((correct / answeredCount) * 100);
  return {
    ...todos,
    answeredCumulative: answered,
    answeredTotal: 2,
    correctRate: rate,
    correctSample: answeredCount,
    submissionsPeople: new Set(state.submissions.map((s) => s.studentId)).size,
    submissionVersions: state.submissions.length,
    liveDevice: null,
  };
}

/* —— 草稿 —— */

export function editTaskBody(body) {
  const state = getState();
  const r = draftDom.updateBlockStudentBody(state.draft, IDS.BLOCK_030, body);
  if (!r.ok) return r;
  let changeSummary = state.draft.changeSummary;
  if (body.includes('角色动作或情绪变化')) {
    changeSummary = '修改说明要求：说明一个镜头理由，并指出它对应的角色动作或情绪变化';
  }
  patchState({ draft: { ...r.data, changeSummary } });
  return ok(r.data);
}

export function editTeacherTip(blockId, tip) {
  const state = getState();
  const r = draftDom.updateBlockTeacherTip(state.draft, blockId, tip);
  if (!r.ok) return r;
  patchState({ draft: r.data });
  return ok(r.data);
}

export function selectBlock(blockId, stageId = null) {
  patchState((s) => ({
    ...s,
    draft: { ...s.draft, selectedBlockId: blockId },
    workbench: { ...s.workbench, mode: 'course', activeStagingId: s.workbench?.activeStagingId || null, selectedStageId: stageId || (s.draft.stages || s.unit.stages).find(st => st.blockIds.includes(blockId))?.id || null },
  }));
  return ok(blockId);
}

export function reorderStageBlocks(stageId, blockId, direction) {
  const r = wb.moveBlockInStage(getState(), stageId, blockId, direction);
  if (!r.ok) return r;
  patchState(r.data);
  return ok(true);
}

/* —— 三栏备课工作台 —— */

export function setPrepCategory(category) {
  patchState((s) => ({
    ...s,
    workbench: { ...s.workbench, category },
  }));
  return ok(category);
}

export function setPrepSearch(search) {
  patchState((s) => ({
    ...s,
    workbench: { ...s.workbench, search },
  }));
  return ok(search);
}

export function setCenterTab(tab) {
  patchState((s) => ({
    ...s,
    workbench: { ...s.workbench, centerTab: tab },
  }));
  return ok(tab);
}

export function setInsertStage(stageId) {
  patchState((s) => ({
    ...s,
    workbench: { ...s.workbench, insertStageId: stageId },
  }));
  return ok(stageId);
}

export function openCatalogItem(catalogItemId) {
  const state = getState();
  const item = (state.catalogItems || []).find((c) => c.id === catalogItemId);
  if (!item) return fail('validation', '目录项不存在');
  if (item.isCourseLink && item.templateBlockId) {
    return selectBlock(item.templateBlockId);
  }
  // 已有同目录暂存则恢复
  const existing = Object.values(state.workbench.stagingDrafts || {}).find(
    (d) => d.catalogItemId === catalogItemId,
  );
  if (existing) {
    patchState((s) => ({
      ...s,
      workbench: {
        ...s.workbench,
        mode: 'staging',
        activeStagingId: existing.id,
      },
      draft: { ...s.draft, selectedBlockId: null },
    }));
    return ok({ stagingId: existing.id, restored: true });
  }
  const template = item.templateBlockId
    ? (state.sourceBlocks || createSourceTemplates()).find((b) => b.id === item.templateBlockId)
    : null;
  const r = wb.createStagingDraft(state, item, template || null);
  if (!r.ok) return r;
  patchState(r.data);
  return ok({ stagingId: r.data.workbench.activeStagingId, restored: false });
}

export function saveStagingFromBuffer(fields) {
  const state = getState();
  const id = state.workbench.activeStagingId;
  if (!id || state.workbench.mode !== 'staging') {
    return fail('validation', '当前不在制作暂存');
  }
  const cur = state.workbench.stagingDrafts[id];
  const block = wb.applyEditableFields(cur.block, fields);
  let r = wb.updateStagingDraft(state, id, {
    title: fields.title ?? cur.title,
    block,
  });
  if (!r.ok) return r;
  r = wb.markStagingSaved(r.data, id);
  if (!r.ok) return r;
  patchState(r.data);
  return ok(r.data.workbench.stagingDrafts[id]);
}

export function insertActiveStaging() {
  const state = getState();
  const id = state.workbench.activeStagingId;
  if (!id) return fail('validation', '没有活动暂存');
  // 若缓冲未写入，先要求调用方 flush；此处按当前暂存插入
  const r = wb.insertStagingIntoFlow(state, id, {
    stageId: state.workbench.insertStageId || 'DEMO-STAGE-IN',
  });
  if (!r.ok) return r;
  // 可复用作业模板携带评分依赖；新课次没有原样例量规时一起实例化。
  const next = r.data;
  const inserted = next.draft.blocks.find(block => block.id === next.draft.selectedBlockId);
  const usedBlocks = wb.effectiveFlowBlocks(next.draft.blocks, next.draft.stages);
  if (inserted?.rubricId && !usedBlocks.some(block =>
    block.type === 'rubric' && block.studentContent?.rubricId === inserted.rubricId &&
    block.studentContent?.criteria?.length,
  )) {
    const source = (state.sourceBlocks || []).find(block =>
      block.type === 'rubric' && block.studentContent?.rubricId === inserted.rubricId &&
      block.studentContent?.criteria?.length,
    );
    if (!source) return fail('validation', '此模板缺少配套评价量规，请先补充量规后再加入流程。');
    const rubric = structuredClone(source);
    rubric.id = wb.newId('DEMO-BLOCK');
    rubric.stageIds = [...inserted.stageIds];
    rubric.includedForBlockId = inserted.id;
    const stage = next.draft.stages.find(item => item.id === inserted.stageIds[0]);
    const index = stage.blockIds.indexOf(inserted.id);
    stage.blockIds.splice(index + 1, 0, rubric.id);
    stage.items.push({ id: `flow-${rubric.id}`, label: rubric.title, blockIds: [rubric.id], kind: 'lecture' });
    next.draft.blocks.push(rubric);
    next.unit = { ...next.unit, stages: structuredClone(next.draft.stages) };
  }
  patchState(next);
  return ok(next.draft.selectedBlockId);
}

export function updateCourseFromBuffer(fields) {
  const state = getState();
  const blockId = state.draft.selectedBlockId;
  if (!blockId || state.workbench.mode === 'staging') {
    return fail('validation', '当前未选中课程环节');
  }
  const cur = state.draft.blocks.find((b) => b.id === blockId);
  if (!cur) return fail('validation', '环节不存在');
  const patch = wb.applyEditableFields(cur, fields);
  const r = wb.updateCourseBlock(state, blockId, patch);
  if (!r.ok) return r;
  patchState(r.data);
  return ok(blockId);
}

export function copySelectedCourseBlock() {
  const state = getState();
  const id = state.draft.selectedBlockId;
  if (!id) return fail('validation', '未选中环节');
  const r = wb.copyCourseBlock(state, id, state.workbench.selectedStageId);
  if (!r.ok) return r;
  patchState(r.data);
  return ok(r.data.draft.selectedBlockId);
}

export function removeSelectedFromFlow(stageId) {
  const state = getState();
  const blockId = state.draft.selectedBlockId;
  if (!blockId) return fail('validation', '未选中环节');
  const r = wb.removeBlockFromFlow(state, stageId, blockId);
  if (!r.ok) return r;
  patchState(r.data);
  return ok(true);
}

export function setFlowCompact(compact) {
  patchState((s) => ({
    ...s,
    ui: {
      ...s.ui,
      prepLayout: normalizeLayout({ ...s.ui.prepLayout, flowCompact: Boolean(compact) }),
    },
  }));
  return ok(compact);
}

export function setPrepPanelOpen(side, open) {
  patchState((s) => {
    const layout = { ...s.ui.prepLayout };
    if (side === 'left') layout.leftOpen = open;
    if (side === 'right') layout.rightOpen = open;
    return { ...s, ui: { ...s.ui, prepLayout: normalizeLayout(layout) } };
  });
  return ok(true);
}

export function setPrepWidths(leftWidth, rightWidth, { persist = true } = {}) {
  const updater = (s) => ({
    ...s,
    ui: {
      ...s.ui,
      prepLayout: normalizeLayout({
        ...s.ui.prepLayout,
        leftWidth,
        rightWidth,
      }),
    },
  });
  if (persist) patchState(updater);
  else patchStateSoft(updater, { persist: false });
  return ok(true);
}

export function resetPrepWidths() {
  patchState((s) => ({
    ...s,
    ui: {
      ...s.ui,
      prepLayout: normalizeLayout({
        ...s.ui.prepLayout,
        leftWidth: 220,
        rightWidth: 280,
      }),
    },
  }));
  return ok(true);
}

export function toggleAiTranscript() {
  patchState((s) => ({
    ...s,
    workbench: {
      ...s.workbench,
      aiTranscriptOpen: !s.workbench.aiTranscriptOpen,
    },
  }));
  return ok(true);
}

export function adoptAiSuggestion(text) {
  const state = getState();
  if (state.workbench.mode === 'staging' && state.workbench.activeStagingId) {
    return saveStagingFromBuffer({
      body: text,
      title: state.workbench.stagingDrafts[state.workbench.activeStagingId]?.title,
    });
  }
  if (state.draft.selectedBlockId) {
    return updateCourseFromBuffer({ body: text });
  }
  return fail('validation', '没有可采纳的编辑目标');
}

export function citeKnowledge(blockId, knowledgeId, version = 1) {
  const state = getState();
  const r = draftDom.addKnowledgeRef(
    state.draft,
    blockId,
    { id: knowledgeId, version },
    state.knowledge,
  );
  if (!r.ok) return r;
  patchState({ draft: r.data });
  return ok(r.data);
}

export function citeCurrentKnowledge(knowledgeId, version = null) {
  const state = getState();
  const candidates = state.knowledge.filter(entry => entry.id === knowledgeId);
  const entry = version == null
    ? candidates.reduce((latest, candidate) =>
      !latest || Number(candidate.version) > Number(latest.version) ? candidate : latest, null)
    : candidates.find(candidate => Number(candidate.version) === Number(version));
  if (!entry) return fail('validation', version == null ? '知识条目不存在' : '所选知识版本不存在');
  if (state.workbench.mode !== 'staging') return citeKnowledge(state.draft.selectedBlockId, entry.id, entry.version);
  const id = state.workbench.activeStagingId;
  const staging = state.workbench.stagingDrafts[id];
  if (!staging) return fail('validation', '制作草稿不存在');
  const refs = staging.block.knowledgeRefs || [];
  if (refs.some(r => r.id === entry.id && r.version === entry.version)) return ok(true);
  const result = wb.updateStagingDraft(state, id, { block: { ...staging.block, knowledgeRefs: [...refs, {id: entry.id, version: entry.version}] } });
  if (result.ok) patchState(result.data);
  return result;
}

export function saveDraft() {
  const state = getState();
  const mode = fault();

  if (mode === 'DEMO-SCENARIO-SAVE-FAIL') {
    const started = draftDom.beginSave(state.draft, state.draft.revision);
    if (!started.ok) return started;
    const failed = draftDom.failSave(started.data, '模拟保存失败：存储不可用');
    patchState({ draft: failed.data });
    return fail('unavailable', failed.data.saveError);
  }

  if (mode === 'DEMO-SCENARIO-VERSION-CONFLICT') {
    const conflicted = draftDom.injectConflict(state.draft, state.draft.revision + 1);
    patchState({ draft: conflicted.data });
    return fail('conflict', conflicted.data.saveError);
  }

  const started = draftDom.beginSave(state.draft, state.draft.revision);
  if (!started.ok) return started;
  patchState({ draft: started.data });

  const done = draftDom.completeSave(started.data, new Date().toISOString());
  if (!done.ok) return done;
  patchState({ draft: done.data });
  return ok(done.data);
}

export function retrySave() {
  // 仅清除 SAVE-FAIL 模拟，保留断线归属等其它故障元数据
  patchState((s) => {
    if (s.ui.faultMode !== 'DEMO-SCENARIO-SAVE-FAIL') return s;
    return {
      ...s,
      ui: { ...s.ui, faultMode: null },
    };
  });
  return saveDraft();
}

export function resolveConflict() {
  const state = getState();
  const r = draftDom.resolveConflictKeepLocal(state.draft);
  if (!r.ok) return r;
  patchState((s) => {
    const ui = { ...s.ui };
    // 只清除属于自己的 VERSION-CONFLICT 模拟，不清 DISCONNECTED 等仍生效故障
    if (ui.faultMode === 'DEMO-SCENARIO-VERSION-CONFLICT') {
      ui.faultMode = null;
    }
    return { ...s, draft: r.data, ui };
  });
  return ok(r.data);
}

/* —— 预览／投屏 —— */

export function getStudentPreview() {
  return ok(projectStudentPreview(getState()));
}

export function getScreenCast(sessionId) {
  const state = getState();
  const session = state.sessions[sessionId];
  if (!session) return fail('validation', '会话不存在');
  if (!session.publicationId) return fail('validation', '尚未绑定发布版本');
  return ok(projectScreenCast(state, session));
}

/* —— 发布 —— */

export function checkPublish() {
  const state = getState();
  const mode = fault();
  const options = {};
  if (mode === 'DEMO-SCENARIO-CLASS-MISSING') options.forceMissingClass = true;
  if (mode === 'DEMO-SCENARIO-ACL-CONFLICT') options.forceAclConflict = true;
  const check = publishDom.runPublishCheck(state, options);
  return ok(check);
}

export function publishV2() {
  const state = getState();
  const mode = fault();
  if (mode === 'DEMO-SCENARIO-CLASS-MISSING' || mode === 'DEMO-SCENARIO-ACL-CONFLICT') {
    const check = publishDom.runPublishCheck(state, {
      forceMissingClass: mode === 'DEMO-SCENARIO-CLASS-MISSING',
      forceAclConflict: mode === 'DEMO-SCENARIO-ACL-CONFLICT',
    });
    return fail('validation', '发布检查未通过', { check });
  }

  if (draftDom.hasUnresolvedConflict(state.draft)) {
    const check = publishDom.runPublishCheck(state, {});
    return fail('conflict', '存在未解决的版本冲突，请先合并并保存后再发布', { check });
  }
  if (!draftDom.isDraftReadyToPublish(state.draft)) {
    const check = publishDom.runPublishCheck(state, {});
    return fail('validation', '草稿未保存或保存失败，请先成功保存后再发布', { check });
  }

  let requestId = state.ui.publishRequestId;
  const fulfilledRequest = state.publications.some(p => p.requestId === requestId);
  if (!requestId || (fulfilledRequest && publishDom.hasUnpublishedChanges(state))) {
    requestId = `req-${state.workspace?.activeLessonId || 'lesson'}-${state.draft.id}-${state.draft.revision}-${Date.now()}`;
    patchState((s) => ({ ...s, ui: { ...s.ui, publishRequestId: requestId } }));
  }

  const result = publishDom.publishDraft(getState(), { requestId });
  if (!result.ok) return result;

  const { publication, draft, deduped } = result.data;
  patchState((s) => {
    const pubs = s.publications.some((p) => p.id === publication.id)
      ? s.publications
      : [...s.publications, publication];
    const reqIds = s.ui.lastPublishRequestIds.includes(requestId)
      ? s.ui.lastPublishRequestIds
      : [...s.ui.lastPublishRequestIds, requestId];
    return {
      ...s,
      publications: pubs,
      draft,
      ui: {
        ...s.ui,
        publishRequestId: requestId,
        lastPublishRequestIds: reqIds,
      },
    };
  });
  return ok({
    publication,
    deduped,
    message: deduped ? '重复请求已去重，未创建第二份发布' : '模拟发布成功（未通知真实班级）',
  });
}

/* —— 课堂 —— */

export function getActiveTeachSessionId() {
  const s = getState();
  return s.ui.teachScenario === 'new' ? IDS.SESSION_002 : IDS.SESSION_001;
}

/** 仅切换视图；不重置会话。首次初始化／恢复演示样例才重建会话。 */
export function switchTeachScenario(scenario) {
  patchState((s) => ({
    ...s,
    ui: { ...s.ui, teachScenario: scenario },
  }));
  return ok(scenario);
}

export function startClassroom(publicationId) {
  const state = getState();
  const sid = getActiveTeachSessionId();
  const session = state.sessions[sid];
  if (isLiveDisconnected(session)) {
    return fail('offline', '连接中断（模拟）：无法开始／变更课堂，请恢复后重试', {
      pending: true,
    });
  }
  const r = classDom.startSession(session, publicationId);
  if (!r.ok) return r;
  const publication = state.publications.find(p => p.id === publicationId && p.status === 'published');
  if (!publication) return fail('validation', '发布版本不存在');
  r.data.activityRuns = Object.fromEntries((publication.activitySnapshot || []).map(a => [a.id, { status: 'not_open', answeringEnabled: false }]));
  const firstId = publication.stageSnapshot?.find(st => st.id === 'DEMO-STAGE-IN')?.blockIds?.[0];
  if (firstId) r.data.currentBlockId = firstId;
  patchState((s) => ({
    ...s,
    sessions: { ...s.sessions, [sid]: r.data },
    presence: {
      ...s.presence,
      [sid]: s.presence[sid] || {},
    },
  }));
  cacheServerSession(sid);
  return ok(r.data);
}

export function endClassroom() {
  const sid = getActiveTeachSessionId();
  const session = getState().sessions[sid];
  if (isLiveDisconnected(session)) {
    return fail('offline', '连接中断（模拟）：结束课堂指令未发送，课堂仍在进行。请恢复后重试', {
      pending: true,
      sessionStatus: session.status,
    });
  }
  const r = classDom.endSession(session);
  if (!r.ok) return r;
  patchState((s) => ({
    ...s,
    sessions: { ...s.sessions, [sid]: r.data },
  }));
  cacheServerSession(sid);
  return ok(r.data);
}

export function changeNavMode(mode) {
  const sid = getActiveTeachSessionId();
  const session = getState().sessions[sid];

  if (isLiveDisconnected(session)) {
    const queued = classDom.enqueueCommand(session, {
      type: 'setNavigationMode',
      payload: { mode },
    });
    if (queued.ok) {
      patchState((s) => ({
        ...s,
        sessions: { ...s.sessions, [sid]: queued.data },
      }));
    }
    return fail('offline', '连接中断（模拟）：导航指令未确认到达学生', {
      pending: true,
      mode,
    });
  }

  const r = classDom.setNavigationMode(session, mode);
  if (!r.ok) return r;
  patchState((s) => ({
    ...s,
    sessions: { ...s.sessions, [sid]: r.data },
  }));
  cacheServerSession(sid);
  return ok(r.data);
}

export function changePosition(flowItemId, blockId) {
  const sid = getActiveTeachSessionId();
  const session = getState().sessions[sid];
  if (isLiveDisconnected(session)) {
    const queued = classDom.enqueueCommand(session, {
      type: 'setCurrentPosition',
      payload: { flowItemId, blockId },
    });
    if (queued.ok) {
      patchState((s) => ({
        ...s,
        sessions: { ...s.sessions, [sid]: queued.data },
      }));
    }
    return fail('offline', '连接中断（模拟）：位置切换未确认', { pending: true });
  }
  const r = classDom.setCurrentPosition(session, { flowItemId, blockId });
  if (!r.ok) return r;
  patchState((s) => ({
    ...s,
    sessions: { ...s.sessions, [sid]: r.data },
  }));
  cacheServerSession(sid);
  return ok(r.data);
}

export function openActivity(activityId) {
  return setActivity(activityId, { status: 'open', answeringEnabled: true });
}

export function closeActivity(activityId) {
  return setActivity(activityId, { status: 'closed', answeringEnabled: false });
}

function setActivity(activityId, patch) {
  const sid = getActiveTeachSessionId();
  const session = getState().sessions[sid];
  const publication = getState().publications.find(p => p.id === session.publicationId);
  if (!publication?.activitySnapshot?.some(a => a.id === activityId)) {
    return fail('forbidden', '该活动不属于本课堂绑定的发布版本');
  }
  if (isLiveDisconnected(session)) {
    const queued = classDom.enqueueCommand(session, {
      type: 'setActivityRun',
      payload: { activityId, ...patch },
    });
    if (queued.ok) {
      patchState((s) => ({
        ...s,
        sessions: { ...s.sessions, [sid]: queued.data },
      }));
    }
    return fail('offline', '连接中断（模拟）：活动指令未确认到达学生', { pending: true });
  }
  const r = classDom.setActivityRun(session, activityId, patch);
  if (!r.ok) return r;
  patchState((s) => ({
    ...s,
    sessions: { ...s.sessions, [sid]: r.data },
  }));
  cacheServerSession(sid);
  return ok(r.data);
}

/**
 * 切换故障：先清理上一故障副作用，再施加新故障。
 * 断线故障绑定 faultSessionId；恢复时只恢复该课堂，不改写其它课堂，不把已结束课堂复活。
 * 关闭故障（null）时若仍残留 faultSessionId，按归属清理遗留离线副作用。
 * 插件／AI 为课程级故障（无会话绑定），与课堂连接态独立。
 */
export function setFaultMode(mode) {
  const normalized = mode || null;
  patchState((s) => {
    const prev = s.ui.faultMode;
    const viewSid = s.ui.teachScenario === 'new' ? IDS.SESSION_002 : IDS.SESSION_001;
    let next = {
      ...s,
      ui: { ...s.ui, faultMode: normalized },
    };
    next = clearFaultSideEffects(next, prev, normalized);
    next = applyFaultSideEffects(next, normalized, viewSid);
    return next;
  });
  return ok(normalized);
}

/** 按 faultSessionId 恢复断线副作用；ended 不复活为 live */
function clearDisconnectSideEffects(state) {
  const targetSid = state.ui.faultSessionId;
  if (!targetSid || !state.sessions[targetSid]) {
    return { ...state, ui: { ...state.ui, faultSessionId: null } };
  }
  const current = state.sessions[targetSid];
  if (current.status === 'ended') {
    return {
      ...state,
      sessions: {
        ...state.sessions,
        [targetSid]: {
          ...current,
          connectionStatus: 'offline',
          pendingCommands: [],
        },
      },
      ui: { ...state.ui, faultSessionId: null },
    };
  }
  if (current.status === 'live') {
    const server = serverSessionCache[sessionCacheKey(targetSid, state)];
    if (server && server.status === 'live') {
      const recovered = classDom.recoverFromServer(current, {
        ...server,
        status: 'live',
        connectionStatus: 'connected',
      });
      if (recovered.ok) {
        return {
          ...state,
          sessions: { ...state.sessions, [targetSid]: recovered.data },
          ui: { ...state.ui, faultSessionId: null },
        };
      }
    }
    const r = classDom.setConnectionStatus(current, 'connected');
    if (r.ok) {
      return {
        ...state,
        sessions: {
          ...state.sessions,
          [targetSid]: { ...r.data, pendingCommands: [] },
        },
        ui: { ...state.ui, faultSessionId: null },
      };
    }
  }
  return { ...state, ui: { ...state.ui, faultSessionId: null } };
}

function clearFaultSideEffects(state, previousMode, nextMode) {
  let next = state;
  // 上一模式为断线，或关闭／切换走时仍残留 faultSessionId（含 mode 已被误清的遗留态）
  const shouldClearDisconnect =
    previousMode === 'DEMO-SCENARIO-DISCONNECTED' ||
    (Boolean(state.ui.faultSessionId) && nextMode !== 'DEMO-SCENARIO-DISCONNECTED');
  if (shouldClearDisconnect) {
    next = clearDisconnectSideEffects(next);
  }
  if (previousMode === 'DEMO-SCENARIO-PLUGIN-FAIL') {
    next = {
      ...next,
      plugin: { ...next.plugin, status: 'idle', lastError: null },
    };
  }
  if (previousMode === 'DEMO-SCENARIO-AI-QUOTA') {
    next = {
      ...next,
      ai: {
        ...next.ai,
        status: 'mock_ready',
        account: { ...next.ai.account, balance: 3800, used: 1200 },
      },
    };
  }
  if (previousMode === 'DEMO-SCENARIO-AI-NOT-CONFIGURED') {
    next = { ...next, ai: { ...next.ai, status: 'mock_ready' } };
  }
  return next;
}

function applyFaultSideEffects(state, mode, viewSid) {
  if (!mode) return state;
  let next = state;
  if (mode === 'DEMO-SCENARIO-DISCONNECTED') {
    const session = next.sessions[viewSid];
    if (session?.status === 'live') {
      cacheServerSession(viewSid);
      const r = classDom.setConnectionStatus(session, 'offline');
      if (r.ok) {
        next = {
          ...next,
          sessions: { ...next.sessions, [viewSid]: r.data },
          ui: { ...next.ui, faultSessionId: viewSid },
        };
      }
    }
    // 非 live（含已结束）不注入断线，也不绑定 faultSessionId
  }
  if (mode === 'DEMO-SCENARIO-PLUGIN-FAIL') {
    next = {
      ...next,
      plugin: {
        ...next.plugin,
        status: 'failed',
        lastError: { code: 'PLUGIN_DEMO_TIMEOUT', message: '白板超时（模拟）' },
      },
      // 插件为课程级；不改写任一课堂连接
    };
  }
  if (mode === 'DEMO-SCENARIO-AI-QUOTA') {
    next = {
      ...next,
      ai: {
        ...next.ai,
        status: 'quota_exceeded',
        account: { ...next.ai.account, balance: 0, used: next.ai.account.total },
      },
    };
  }
  if (mode === 'DEMO-SCENARIO-AI-NOT-CONFIGURED') {
    next = { ...next, ai: { ...next.ai, status: 'not_configured' } };
  }
  return next;
}

export function simulateStudentJoin(userId) {
  const sid = getActiveTeachSessionId();
  const state = getState();
  const session = state.sessions[sid];
  if (session.status !== 'live') {
    return fail('validation', '课堂尚未开始，不能模拟加入');
  }
  if (isLiveDisconnected(session)) {
    return fail('offline', '连接中断（模拟）：学生加入未确认，请恢复后重试', { pending: true });
  }
  const r = classDom.setPresence(state.presence, sid, userId, 'connected');
  if (!r.ok) return r;
  patchState({ presence: r.data });
  return ok(r.data);
}

export function simulateReconnectB() {
  return simulateStudentJoin(IDS.USER_S02);
}

/* —— 求助 —— */

export function sendHelpReply(threadId) {
  const state = getState();
  const sid = getActiveTeachSessionId();
  const session = state.sessions[sid];
  if (isLiveDisconnected(session)) {
    return fail('offline', '连接中断（模拟）：回复未发送，草稿已保留。请恢复后重试', {
      pending: true,
      threadId,
    });
  }
  const thread = state.helpThreads.find((t) => t.id === threadId);
  if (!thread) return fail('validation', '求助线程不存在');
  if (!thread.replyDraft || !thread.replyDraft.trim()) {
    return fail('validation', '回复草稿为空');
  }
  const msgId = `DEMO-HELP-M${String(100 + state.helpThreads.reduce((n, t) => n + t.messages.length, 0)).slice(-3)}`;
  const message = {
    id: msgId,
    speakerId: IDS.USER_T01,
    body: thread.replyDraft,
    demoLabel: '演示回复（未向真实学生发送）',
  };
  const updated = state.helpThreads.map((t) => {
    if (t.id !== threadId) return t;
    return {
      ...t,
      messages: [...t.messages, message],
      status: 'waiting_student',
      unreadTeacher: false,
      replyDraft: '',
    };
  });
  patchState({ helpThreads: updated });
  return ok({ threadId, message, note: '演示回复已记录，未向真实学生发送' });
}

export function updateHelpDraft(threadId, text) {
  patchState((s) => ({
    ...s,
    helpThreads: s.helpThreads.map((t) =>
      t.id === threadId ? { ...t, replyDraft: text } : t,
    ),
  }));
  return ok(true);
}

/* —— AI／插件预置 —— */

export function runAiAssist(prompt = null) {
  const state = getState();
  if (state.ai.status === 'not_configured') {
    return fail('unavailable', 'AI 未配置（演示）；可继续手工备课');
  }
  if (state.ai.status === 'quota_exceeded' || fault() === 'DEMO-SCENARIO-AI-QUOTA') {
    return fail('quota_exceeded', '教师演示额度不足，不切换到学生个人账户');
  }
  const run = {
    id: wb.newId('DEMO-AI-RUN'),
    prompt: prompt ?? state.workbench.aiInput ?? '',
    reply: state.ai.presetReply,
    label: state.ai.label,
    knowledgeRefs: [
      { id: IDS.KNOWLEDGE_001, version: 1 },
      { id: IDS.KNOWLEDGE_002, version: 1 },
    ],
  };
  patchState((s) => ({
    ...s,
    ai: { ...s.ai, lastRun: run, status: 'mock_ready' },
    workbench: {
      ...s.workbench,
      aiMessages: [
        ...(s.workbench.aiMessages || []),
        ...(run.prompt ? [{ id: `${run.id}-question`, role: 'user', body: run.prompt, label: '您的输入（本地演示）', at: new Date().toISOString() }] : []),
        {
          id: run.id,
          role: 'assistant',
          body: run.reply,
          label: run.label,
          at: new Date().toISOString(),
        },
      ],
      aiTranscriptOpen: true,
    },
  }));
  return ok(run);
}

export function runWhiteboard() {
  const state = getState();
  if (fault() === 'DEMO-SCENARIO-PLUGIN-FAIL' || state.plugin.status === 'failed') {
    patchState((s) => ({
      ...s,
      plugin: {
        ...s.plugin,
        status: 'failed',
        lastError: { code: 'PLUGIN_DEMO_TIMEOUT', message: '白板超时（模拟）' },
      },
    }));
    return fail('unavailable', '白板暂时不可用。可改用分镜表继续。', {
      keepInput: true,
    });
  }
  if (state.plugin.lastResult?.id === 'DEMO-PLUGIN-RESULT-001') {
    return ok({ result: state.plugin.lastResult, deduped: true });
  }
  const result = {
    id: 'DEMO-PLUGIN-RESULT-001',
    type: 'board_snapshot',
    nodes: ['桌子', '甲', '乙', '门', '窗'],
    cameras: [
      { id: 'K1', note: '桌前侧' },
      { id: 'K2', note: '同一侧偏乙方向' },
    ],
    note: '先比较视线关系，再决定是否改变机位。',
    label: '预置示意结果（未连接外部白板）',
  };
  patchState((s) => ({
    ...s,
    plugin: { ...s.plugin, status: 'success', lastResult: result, lastError: null },
  }));
  return ok({ result, deduped: false });
}

export function navigate(route) {
  patchState((s) => ({ ...s, ui: { ...s.ui, route } }));
  return ok(route);
}

export function setMaterialPolicy(policy) {
  patchState((s) => ({ ...s, draft: draftDom.markDirty(s.draft, 'materialOpenPolicy').data, ui: { ...s.ui, materialOpenPolicy: policy } }));
  return ok(policy);
}

export function setPreviewOpen(open) {
  patchState((s) => ({ ...s, ui: { ...s.ui, previewOpen: open } }));
  return ok(open);
}

export function setScreenCastOpen(open) {
  patchState((s) => ({ ...s, ui: { ...s.ui, screenCastOpen: open } }));
  return ok(open);
}
