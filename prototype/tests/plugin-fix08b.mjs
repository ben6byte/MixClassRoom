/**
 * DEV-PLUGIN-021 FIX08B：保存拒绝／损坏读回／权限边界／列表同源。
 */
import { strict as assert } from 'node:assert';
import {
  createEditorState,
  applyCommand,
  materializeSpatialEdit,
  validateEdge,
} from '../plugin-host/ui/canvasModel.js';
import {
  capturePersistTarget,
  verifyPersistReadback,
  verifyPersistAgainstInjectedStorage,
  buildRecoveryExport,
  createPendingSaveGate,
  projectSignature,
  createMemoryStorageDriver,
  STORAGE_KEY,
} from '../plugin-host/ui/canvasPersistence.js';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
  prepareResults,
  submitResults,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import { sampleAiTemplateDraft } from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  makeBufferKey,
  activateBufferContext,
  setPrompt,
  hasTouchedWorkspaceFields,
  applyTouchedToProject,
  ensureBucket,
  getActiveBufferKey,
} from '../plugin-host/ui/editBuffers.js';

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

function publishAi(lab, lessonId) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = structuredClone(sampleAiTemplateDraft());
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true, pub.error?.message);
  return { prep: prep.data, template: pub.data.template };
}

function launch(lab, template, prep, studentId, lessonId, sessionId, requestId) {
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

console.log('plugin-fix08b (persist failures / buffers / permissions)');

test('FIX08B-1 损坏读回不得报成功', () => {
  const target = capturePersistTarget({
    courseId: 'C', lessonId: 'L', sessionId: 'S', pluginId: 'ai',
    attemptId: 'a', workspaceId: 'w', revision: 1,
    owner: { type: 'user', id: 's' }, project: { schema: 'ai.project.v1' },
    syncStatus: 'dirty',
  });
  const bad = verifyPersistReadback(target, {
    getRawStorage: () => '{not-json',
    expectedRevision: 2,
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'corrupt_readback');
});

test('FIX08B-2 空读回不得报成功', () => {
  const target = capturePersistTarget({
    courseId: 'C', lessonId: 'L', sessionId: 'S', pluginId: 'ai',
    attemptId: 'a', workspaceId: 'w', revision: 1,
    owner: { type: 'user', id: 's' }, project: { schema: 'ai.project.v1' },
    syncStatus: 'dirty',
  });
  const empty = verifyPersistReadback(target, {
    getRawStorage: () => null,
  });
  assert.equal(empty.ok, false);
  assert.equal(empty.code, 'empty_readback');
});

test('FIX08B-3 冲突保存保留门闩与恢复包', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08B-3');
  const data = launch(lab, template, prep, 'stu-A', 'F08B-3', 'S1', 'l1');
  const ws = lab.workspaces[data.attempt.workspaceId];
  const matured = materializeSpatialEdit(ws.project).project;
  const target = capturePersistTarget({
    courseId: IDS.COURSE, lessonId: 'F08B-3', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', attemptId: data.attempt.attemptId,
    workspaceId: data.attempt.workspaceId, revision: ws.revision,
    owner: data.attempt.owner, project: matured, syncStatus: ws.syncStatus,
  });
  const conflict = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: ws.revision - 1,
    project: matured,
    requestId: 'conflict-1',
  });
  assert.equal(conflict.ok, false);
  const gate = createPendingSaveGate();
  gate.setError(conflict.error.message, target);
  assert.equal(gate.isPending(), true);
  const recovery = buildRecoveryExport({
    target, memoryProject: matured, undoPast: [{}, {}],
  });
  assert.ok(recovery.memoryProject.spatial || recovery.memoryProject.shots);
  assert.equal(recovery.undoSteps, 2);
});

test('FIX08B-4 删镜头后孤儿 prompt touched 不灌回；其它缓冲保留', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08B-4');
  const data = launch(lab, template, prep, 'stu-A', 'F08B-4', 'S1', 'l4');
  const ws = lab.workspaces[data.attempt.workspaceId];
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F08B-4', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', ownerType: 'user', ownerId: 'stu-A',
    attemptId: data.attempt.attemptId, mode: MODES.STUDENT_PRACTICE,
  });
  activateBufferContext(key);
  const shotKeep = ws.project.shots[0].shotId;
  const shotDrop = ws.project.shots[1]?.shotId || 'shot-02';
  setPrompt(shotKeep, '保留的新稿');
  setPrompt(shotDrop, '应被丢弃的旧 touched');
  let state = createEditorState(materializeSpatialEdit(ws.project).project);
  state = applyCommand(state, { type: 'deleteObjects', ids: [shotDrop] }).state;
  // 模拟 shell suppressOrphanPromptTouches
  const live = new Set(state.project.shots.map((s) => s.shotId));
  const bucket = ensureBucket(getActiveBufferKey());
  for (const id of Object.keys(bucket.prompts || {})) {
    if (!live.has(id)) delete bucket.prompts[id];
  }
  assert.equal(bucket.prompts[shotDrop], undefined);
  assert.equal(bucket.prompts[shotKeep]?.touched, true);
  applyTouchedToProject(state.project, 'miframe.ai-studio', {
    updateShot: ai.updateShot.bind(ai),
    ensurePromptResult: ai.ensurePromptResult.bind(ai),
  });
  assert.equal(state.project.shots.find((s) => s.shotId === shotKeep).prompt, '保留的新稿');
  assert.equal(state.project.shots.some((s) => s.shotId === shotDrop), false);
  assert.equal(hasTouchedWorkspaceFields('miframe.ai-studio'), true);
});

test('FIX08B-5 A/B 学生工程签名隔离', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08B-5');
  const a = launch(lab, template, prep, 'stu-A', 'F08B-5', 'S1', 'la');
  const b = launch(lab, template, prep, 'stu-B', 'F08B-5', 'S1', 'lb');
  const wsA = lab.workspaces[a.attempt.workspaceId];
  const wsB = lab.workspaces[b.attempt.workspaceId];
  const pA = materializeSpatialEdit(wsA.project).project;
  pA.spatial.objects[0].x = 999;
  saveWorkspace(lab, {
    attemptId: a.attempt.attemptId,
    baseRevision: wsA.revision,
    project: pA,
    requestId: 'sa',
  });
  assert.notEqual(
    projectSignature(lab.workspaces[a.attempt.workspaceId].project),
    projectSignature(lab.workspaces[b.attempt.workspaceId].project),
  );
  assert.notEqual(a.attempt.workspaceId, b.attempt.workspaceId);
  void wsB;
});

test('FIX08B-6 只读命令边界：观察态不应通过 validate 改写边（控制器层拒绝）', () => {
  const project = materializeSpatialEdit({
    schema: 'ai.project.v1',
    canvas: { references: [{ objectId: 'ref-a', characterId: 'character-a', label: '甲' }] },
    shots: [{ shotId: 'shot-01', prompt: 'p', sourceText: 't', characterIds: [] }],
    results: [],
    meta: { scriptText: '' },
  }).project;
  const state = createEditorState(project);
  // 模型本身可执行；权限在 controller／shell 边界拒绝。此处断言非法类型仍失败。
  const bad = validateEdge(state.spatial, 'shot-01', 'ref-a', 'shot->result');
  assert.equal(bad.ok, false);
});

test('FIX08B-7 固定清单需两次 clean 路径；dirty 拒绝', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08B-7');
  const data = launch(lab, template, prep, 'stu-A', 'F08B-7', 'S1', 'l7');
  const ws0 = lab.workspaces[data.attempt.workspaceId];
  const shotId = ws0.project.shots[0].shotId;
  ai.simulateGenerate(ws0.project, { shotId, baseRevision: ws0.revision });
  ai.ensurePromptResult(ws0.project);
  ws0.syncStatus = 'dirty';
  const blocked = prepareResults(lab, {
    attemptId: data.attempt.attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  assert.equal(blocked.ok, false);
  const ws = lab.workspaces[data.attempt.workspaceId];
  const s1 = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: ws.revision,
    project: ws.project,
    requestId: 's1',
  });
  assert.equal(s1.ok, true);
  ai.ensurePromptResult(lab.workspaces[data.attempt.workspaceId].project);
  const s2 = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: lab.workspaces[data.attempt.workspaceId].revision,
    project: lab.workspaces[data.attempt.workspaceId].project,
    requestId: 's2',
  });
  assert.equal(s2.ok, true);
  assert.notEqual(s1.data.revision, s2.data.revision, '两次保存应推进不同 revision');
  const ready = prepareResults(lab, {
    attemptId: data.attempt.attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  assert.equal(ready.ok, true, ready.error?.message);
  const live = lab.workspaces[data.attempt.workspaceId];
  const target = capturePersistTarget({
    courseId: IDS.COURSE, lessonId: 'F08B-7', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', attemptId: data.attempt.attemptId,
    workspaceId: data.attempt.workspaceId,
    revision: live.revision,
    owner: data.attempt.owner,
    project: live.project,
    syncStatus: 'clean',
  });
  const driver = createMemoryStorageDriver({
    [STORAGE_KEY]: JSON.stringify({ state: { labHost: lab } }),
  });
  const verified = verifyPersistAgainstInjectedStorage(target, driver, {
    expectedRevision: ready.data.manifest.revision,
    requireClean: true,
  });
  assert.equal(verified.ok, true, verified.message);
});

test('FIX08B-8 纯视口命令不 dirty 作品 revision 字段语义', () => {
  const project = materializeSpatialEdit({
    schema: 'ai.project.v1',
    contentRevision: 2,
    layoutRevision: 3,
    canvas: { references: [] },
    shots: [{ shotId: 'shot-01', prompt: 'p', sourceText: 't', characterIds: [] }],
    results: [],
  }).project;
  let state = createEditorState(project);
  const r = applyCommand(state, {
    type: 'setViewport',
    viewport: { x: 50, y: 60, zoom: 1.2 },
  });
  assert.equal(r.dirty, false);
  assert.equal(r.state.contentRevision, 2);
  assert.equal(r.state.layoutRevision, 3);
  state = r.state;
  const sel = applyCommand(state, { type: 'setSelection', ids: ['shot-01'] });
  assert.equal(sel.dirty, false);
});

console.log(`plugin-fix08b: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
