/**
 * DEV-PLUGIN-021 FIX07：假成功／可编辑回复／清单作用域／新尝试键／草稿持久化／提交闸门。
 * 真实行为断言，不改旧测试期望。
 */
import { strict as assert } from 'node:assert';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
  prepareResults,
  submitResults,
  createQuestion,
  replyQuestion,
  recordGuidance,
  respondGuidance,
  listQuestions,
  observeAttempt,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import { sampleAiTemplateDraft } from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  makeCommBufferKey,
  activateCommBufferContext,
  setQuestionDraft,
  getQuestionDraft,
  clearQuestionDraft,
  setRevisionDraft,
  getRevisionDraft,
  clearRevisionDraft,
  setTeacherReplyDraft,
  getTeacherReplyDraft,
  clearTeacherReplyDraft,
  setTeacherGuidanceDraft,
  getTeacherGuidanceDraft,
  setSelectedManifestForAttempt,
  getSelectedManifestForAttempt,
  beginOperationRequest,
  completeOperationRequest,
  peekOperationRequest,
  makeBufferKey,
  activateBufferContext,
  setPrompt,
  getDisplayPrompt,
} from '../plugin-host/ui/editBuffers.js';
import {
  gateDefaultSubmit,
  isManifestStale,
  deriveWorkflow,
} from '../plugin-host/ui/workflow.js';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`  ✗ ${name}`);
    console.error(`    ${e.stack || e.message}`);
  }
}

/** Node 无 sessionStorage 时提供内存实现，验证持久化 API。 */
if (typeof globalThis.sessionStorage === 'undefined') {
  const mem = Object.create(null);
  globalThis.sessionStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; },
    clear: () => { for (const k of Object.keys(mem)) delete mem[k]; },
  };
}

function publishAi(lab, lessonId) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = structuredClone(sampleAiTemplateDraft());
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}-${Date.now()}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true, pub.error?.message);
  return { prep: prep.data, template: pub.data.template };
}

function launchStudent(lab, template, prep, studentId, lessonId, sessionId, requestId) {
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId, sessionId,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId });
  assert.equal(launched.ok, true, launched.error?.message);
  return launched.data;
}

console.log('plugin-fix07 (reply / manifest scope / fresh ops / drafts / submit gate)');

test('FIX07-1 无问题回复须失败，不得假成功', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-1');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07-1', 'S1', 'l-a-1');
  const list = listQuestions(lab, { attemptId: data.attempt.attemptId });
  assert.equal(list.length, 0);
  const reply = replyQuestion(lab, {
    threadId: 'missing-thread',
    speakerId: IDS.USER_T01,
    body: '任何正文',
    requestId: 'reply-missing',
  });
  assert.equal(reply.ok, false);
  assert.match(reply.error.message, /未知|无/);
});

test('FIX07-2 可按线程回复；新回复新键、同正文重试复用', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-2');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07-2', 'S1', 'l-a-2');
  const q1 = createQuestion(lab, {
    attemptId: data.attempt.attemptId,
    askerId: 'stu-A',
    body: '问题一',
    requestId: 'q1',
  });
  const q2 = createQuestion(lab, {
    attemptId: data.attempt.attemptId,
    askerId: 'stu-A',
    body: '问题二',
    requestId: 'q2',
  });
  assert.equal(q1.ok && q2.ok, true);

  const key = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07-2', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-A',
  });
  activateCommBufferContext(key);
  setTeacherReplyDraft(q1.data.thread.threadId, '答复线程一');
  setTeacherReplyDraft(q2.data.thread.threadId, '答复线程二');
  assert.equal(getTeacherReplyDraft(q1.data.thread.threadId), '答复线程一');
  assert.equal(getTeacherReplyDraft(q2.data.thread.threadId), '答复线程二');

  const op = `reply::${q1.data.thread.threadId}`;
  const id1 = beginOperationRequest(op, { fingerprint: '答复线程一' });
  const r1 = replyQuestion(lab, {
    threadId: q1.data.thread.threadId,
    speakerId: IDS.USER_T01,
    body: '答复线程一',
    requestId: id1,
  });
  assert.equal(r1.ok, true);
  completeOperationRequest(op);
  clearTeacherReplyDraft(q1.data.thread.threadId);

  const idRetry = beginOperationRequest(op, { fingerprint: '新答复' });
  const idRetry2 = beginOperationRequest(op, { fingerprint: '新答复' });
  assert.equal(idRetry, idRetry2, '同正文重试复用 requestId');
  const idChanged = beginOperationRequest(op, { fingerprint: '改写正文' });
  assert.notEqual(idChanged, idRetry, '正文变更须新操作键');
});

function fillRequiredResults(project) {
  ai.ensurePromptResult(project);
  if (!(project.results || []).some((r) => r.slotId === 'selected-images')) {
    project.results = project.results || [];
    project.results.push({
      slotId: 'selected-images',
      kind: 'image',
      assets: [{ id: 'img-demo-1' }],
      ingestionStatus: 'stored',
    });
  }
}

test('FIX07-3 固定 A 后改 B：默认提交闸门拒绝旧清单', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-3');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07-3', 'S1', 'l-a-3');
  const ws = lab.workspaces[data.workspace.workspaceId];
  fillRequiredResults(ws.project);
  let saved = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: ws.revision,
    project: ws.project,
    requestId: 'save-3a',
  });
  assert.equal(saved.ok, true);
  const prepared = prepareResults(lab, {
    attemptId: data.attempt.attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  assert.equal(prepared.ok, true, prepared.error?.message);
  const manifestA = prepared.data.manifest;
  const revA = manifestA.revision;

  // 编辑为 B 并保存 → revision 前进
  const shot = ws.project.shots[0];
  shot.prompt = 'B-content-after-edit';
  fillRequiredResults(ws.project);
  saved = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: lab.workspaces[data.workspace.workspaceId].revision,
    project: lab.workspaces[data.workspace.workspaceId].project,
    requestId: 'save-3b',
  });
  assert.equal(saved.ok, true);
  const revB = lab.workspaces[data.workspace.workspaceId].revision;
  assert.ok(revB > revA);

  assert.equal(isManifestStale({
    manifest: manifestA,
    workspaceRevision: revB,
    syncStatus: 'clean',
  }), true);

  const gate = gateDefaultSubmit({
    manifest: manifestA,
    attemptId: data.attempt.attemptId,
    workspaceRevision: revB,
    syncStatus: 'clean',
    requiredSlots: ['prompts', 'selected-images'],
  });
  assert.equal(gate.ok, false);
  assert.equal(gate.code, 'STALE_MANIFEST');
  assert.match(gate.message, /重新.*固定|清单/);

  // 显式历史提交仍可由调用方 allowHistorical（合同能力；默认 UI 不用）
  const hist = gateDefaultSubmit({
    manifest: manifestA,
    attemptId: data.attempt.attemptId,
    workspaceRevision: revB,
    syncStatus: 'clean',
    allowHistorical: true,
    requiredSlots: [],
  });
  assert.equal(hist.ok, true);
});

test('FIX07-4 显式新尝试每次新 requestId，第二次产生新 attempt', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-4');
  const opKey = 'launch-new::user::stu-A::S1::miframe.ai-studio';
  resetEditBuffersForTests();
  const id1 = beginOperationRequest(opKey, { fresh: true });
  const first = launchStudent(lab, template, prep, 'stu-A', 'F07-4', 'S1', id1);
  completeOperationRequest(opKey);
  const id2 = beginOperationRequest(opKey, { fresh: true });
  assert.notEqual(id1, id2);
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const second = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F07-4', sessionId: 'S1',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 'stu-A',
    owner: { type: 'user', id: 'stu-A' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: id2, explicitNew: true });
  assert.equal(second.ok, true);
  assert.notEqual(second.data.attempt.attemptId, first.attempt.attemptId);
  assert.equal(second.data.resumed, false);

  // 同失败重试：fresh=false + 同 fingerprint 复用
  const retryKey = 'launch::resume::demo';
  const r1 = beginOperationRequest(retryKey, { fresh: false, fingerprint: 'same' });
  const r2 = beginOperationRequest(retryKey, { fresh: false, fingerprint: 'same' });
  assert.equal(r1, r2);
  assert.equal(peekOperationRequest(retryKey), r1);
});

test('FIX07-5 A/B 学生清单按 attempt 隔离', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-5');
  const a = launchStudent(lab, template, prep, 'stu-A', 'F07-5', 'S1', 'l-a-5');
  const b = launchStudent(lab, template, prep, 'stu-B', 'F07-5', 'S1', 'l-b-5');

  function prepareFor(data, tag) {
    const ws = lab.workspaces[data.workspace.workspaceId];
    fillRequiredResults(ws.project);
    const saved = saveWorkspace(lab, {
      attemptId: data.attempt.attemptId,
      baseRevision: ws.revision,
      project: ws.project,
      requestId: `save-${tag}`,
    });
    assert.equal(saved.ok, true);
    const prepared = prepareResults(lab, {
      attemptId: data.attempt.attemptId,
      selectedSlots: ['prompts', 'selected-images'],
      requirements: template.submissionRequirements,
    });
    assert.equal(prepared.ok, true, prepared.error?.message);
    setSelectedManifestForAttempt(data.attempt.attemptId, prepared.data.manifest.manifestId);
    return prepared.data.manifest;
  }

  const manA = prepareFor(a, 'A');
  const manB = prepareFor(b, 'B');
  assert.notEqual(manA.manifestId, manB.manifestId);
  assert.equal(getSelectedManifestForAttempt(a.attempt.attemptId), manA.manifestId);
  assert.equal(getSelectedManifestForAttempt(b.attempt.attemptId), manB.manifestId);

  // 切回 A：仍是 A 的清单
  assert.equal(getSelectedManifestForAttempt(a.attempt.attemptId), manA.manifestId);
  const sub = submitResults(lab, {
    attemptId: a.attempt.attemptId,
    manifestId: getSelectedManifestForAttempt(a.attempt.attemptId),
    actorId: 'stu-A',
    requestId: 'sub-a',
  });
  assert.equal(sub.ok, true, sub.error?.message);
  assert.equal(sub.data.submission.manifestId, manA.manifestId);
});

test('FIX07-6 观察快照只读且含画布字段；不改学生工程', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-6');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07-6', 'S1', 'l-a-6');
  const ws = lab.workspaces[data.workspace.workspaceId];
  const before = structuredClone(ws.project);
  const snap = observeAttempt(lab, {
    attemptId: data.attempt.attemptId,
    observerId: IDS.USER_T01,
    cursor: { objectId: ws.project.shots?.[0]?.shotId || 'root' },
  });
  assert.equal(snap.ok, true);
  const project = snap.data.snapshot.readonlyView.project;
  assert.ok(project.shots?.length >= 1, '观察应有镜头');
  assert.ok(project.canvas?.references, '观察应有参考图画布字段');
  // 观察不得改动学生工程
  assert.deepEqual(lab.workspaces[data.workspace.workspaceId].project, before);
});

test('FIX07-7 沟通草稿按上下文隔离并经 sessionStorage 恢复', () => {
  resetEditBuffersForTests();
  const keyA = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07-7', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-A',
  });
  const keyB = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07-7', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-B',
  });
  activateCommBufferContext(keyA);
  setQuestionDraft('A未发送问题');
  setRevisionDraft('g-1', 'A返修回应');
  setTeacherGuidanceDraft('revision', '教师给A的返修');
  activateCommBufferContext(keyB);
  setQuestionDraft('B未发送问题');
  assert.equal(getQuestionDraft(), 'B未发送问题');
  assert.equal(getRevisionDraft('g-1', ''), '', 'B 不应看到 A 的返修草稿');
  activateCommBufferContext(keyA);
  assert.equal(getQuestionDraft(), 'A未发送问题');
  assert.equal(getRevisionDraft('g-1'), 'A返修回应');
  assert.equal(getTeacherGuidanceDraft('revision'), '教师给A的返修');

  // 模拟刷新：清空内存桶，从 sessionStorage 水合
  resetEditBuffersForTests();
  // reset 清了 storage——重新写入再验证 hydrate 路径
  activateCommBufferContext(keyA);
  setQuestionDraft('刷新前草稿');
  const raw = sessionStorage.getItem('miframe.lab.commDrafts.v1');
  assert.ok(raw && raw.includes('刷新前草稿'));
  // 丢弃内存、保留 storage
  activateCommBufferContext(null);
  // 直接再 activate 同键应 hydrate
  // 先手动清 Map 但保留 storage：通过 reset 再写回 storage
  const saved = raw;
  resetEditBuffersForTests();
  sessionStorage.setItem('miframe.lab.commDrafts.v1', saved);
  activateCommBufferContext(keyA);
  assert.equal(getQuestionDraft(), '刷新前草稿');
  clearQuestionDraft();
  clearRevisionDraft('g-1');
});

test('FIX07-8 工作流派生给出下一步；attempt 缓冲不串学生', () => {
  resetEditBuffersForTests();
  const wf = deriveWorkflow({
    role: 'student',
    hasAttempt: true,
    syncStatus: 'clean',
    manifest: { manifestId: 'rm-1', revision: 2, items: [{ slotId: 'prompts' }] },
    workspaceRevision: 2,
    requiredSlots: ['prompts'],
    manifestItems: [{ slotId: 'prompts' }],
  });
  assert.equal(wf.stage, 'ready_submit');
  assert.ok(wf.nextSteps.length >= 1);

  const k1 = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07-8', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-A', attemptId: 'att-1',
  });
  const k2 = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07-8', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-B', attemptId: 'att-2',
  });
  activateBufferContext(k1);
  setPrompt('shot-01', 'A-prompt');
  activateBufferContext(k2);
  assert.equal(getDisplayPrompt('shot-01', 'fallback'), 'fallback');
});

test('FIX07-9 指导正文可编辑草稿；成功才消费', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07-9');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07-9', 'S1', 'l-a-9');
  const key = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07-9', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-A',
  });
  activateCommBufferContext(key);
  setTeacherGuidanceDraft('revision', '请改镜头一提示词');
  const g = recordGuidance(lab, {
    attemptId: data.attempt.attemptId,
    teacherId: IDS.USER_T01,
    kind: 'revision',
    body: getTeacherGuidanceDraft('revision'),
    requestId: 'g-edit-1',
  });
  assert.equal(g.ok, true);
  assert.equal(g.data.guidance.body, '请改镜头一提示词');
  // 模拟成功后消费
  setTeacherGuidanceDraft('revision', '');
  assert.equal(getTeacherGuidanceDraft('revision', ''), '');

  setRevisionDraft(g.data.guidance.guidanceId, '学生已改');
  const resp = respondGuidance(lab, {
    guidanceId: g.data.guidance.guidanceId,
    studentId: 'stu-A',
    body: getRevisionDraft(g.data.guidance.guidanceId),
  });
  assert.equal(resp.ok, true);
  clearRevisionDraft(g.data.guidance.guidanceId);
  assert.equal(getRevisionDraft(g.data.guidance.guidanceId, ''), '');
});

console.log(`plugin-fix07: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
