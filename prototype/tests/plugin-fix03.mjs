/**
 * DEV-PLUGIN-021 FIX03：编辑缓冲归属／观察零写回／化学未触碰不清空。
 * 行为测试（非源码字符串匹配），覆盖 adapter→缓冲→工程写回路径。
 */
import { strict as assert } from 'node:assert';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
  observeAttempt,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import { CHEM_DEMO_MANIFEST } from '../plugins/chem-demo/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import * as chem from '../plugins/chem-demo/adapter.js';
import {
  sampleAiTemplateDraft,
  sampleChemTemplateDraft,
} from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  makeBufferKey,
  activateBufferContext,
  isWritableLabUi,
  setPrompt,
  getDisplayPrompt,
  setChemVar,
  getDisplayChemVar,
  setChemReport,
  getDisplayChemReport,
  applyTouchedToProject,
  discardWorkspaceFieldBuffers,
  hasTouchedWorkspaceFields,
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

function publishPlugin(lab, sampleDraft, prepare, lessonId, pluginManifest) {
  registerPlugin(lab, pluginManifest);
  const draft = sampleDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = prepare(draft, { mode: 'teacher_prepared', allowDemoFill: true });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true, pub.error?.message);
  return { draft, prep: prep.data, template: pub.data.template };
}

function launchStudent(lab, template, prep, buildInitial, studentId, lessonId, sessionId = 'S-F03') {
  const project = buildInitial(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId,
    sessionId,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin,
    actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: MODES.STUDENT_PRACTICE,
    initialProject: project,
  }, { requestId: `launch-${studentId}-${lessonId}` });
  assert.equal(launched.ok, true, launched.error?.message);
  return launched.data;
}

/** Mimic shell: flush only when writable, only touched fields, current key. */
function flushLikeShell(ui, pluginId, project, adapters) {
  if (!isWritableLabUi(ui)) return false;
  return applyTouchedToProject(project, pluginId, adapters);
}

console.log('plugin-fix03');

test('FIX03-1 A/B 保存后切回互不污染；未保存切走再回可恢复', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { prep, template } = publishPlugin(lab, sampleAiTemplateDraft, ai.prepareInputs, 'F03-1', AI_STUDIO_MANIFEST);
  const a = launchStudent(lab, template, prep, ai.buildInitialProject, 'stu-A', 'F03-1');
  const b = launchStudent(lab, template, prep, ai.buildInitialProject, 'stu-B', 'F03-1');
  const wsA = lab.workspaces[a.workspace.workspaceId];
  const wsB = lab.workspaces[b.workspace.workspaceId];
  const shotId = wsA.project.shots[0].shotId;
  const keyA = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-1', sessionId: 'S-F03',
    pluginId: template.plugin.id, ownerId: 'stu-A', attemptId: a.attempt.attemptId,
  });
  const keyB = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-1', sessionId: 'S-F03',
    pluginId: template.plugin.id, ownerId: 'stu-B', attemptId: b.attempt.attemptId,
  });
  const studentUi = { role: 'student', view: 'workspace' };

  activateBufferContext(keyA);
  setPrompt(shotId, 'A_CONTINUOUS_XYZ_学生甲');
  flushLikeShell(studentUi, template.plugin.id, wsA.project, { updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult });
  const savedA = saveWorkspace(lab, {
    attemptId: a.attempt.attemptId, baseRevision: wsA.revision, project: wsA.project, requestId: 'save-a',
  });
  assert.equal(savedA.ok, true);

  activateBufferContext(keyB);
  setPrompt(shotId, 'B_ONLY_学生乙');
  flushLikeShell(studentUi, template.plugin.id, wsB.project, { updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult });
  const savedB = saveWorkspace(lab, {
    attemptId: b.attempt.attemptId, baseRevision: wsB.revision, project: wsB.project, requestId: 'save-b',
  });
  assert.equal(savedB.ok, true);

  // 切回 A：显示与存储仍为 A，再保存不变成 B
  activateBufferContext(keyA);
  assert.equal(getDisplayPrompt(shotId, wsA.project.shots[0].prompt), 'A_CONTINUOUS_XYZ_学生甲');
  flushLikeShell(studentUi, template.plugin.id, wsA.project, { updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult });
  assert.equal(wsA.project.shots[0].prompt, 'A_CONTINUOUS_XYZ_学生甲');
  assert.equal(wsB.project.shots[0].prompt, 'B_ONLY_学生乙');

  // A 未保存编辑 → 切 B → 回 A 仍恢复
  setPrompt(shotId, 'A_UNSAVED_KEEP');
  activateBufferContext(keyB);
  assert.equal(getDisplayPrompt(shotId, wsB.project.shots[0].prompt), 'B_ONLY_学生乙');
  activateBufferContext(keyA);
  assert.equal(getDisplayPrompt(shotId, wsA.project.shots[0].prompt), 'A_UNSAVED_KEEP');
});

test('FIX03-2 教师观察切换不写回学生作品（revision 与 prompt 不变）', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { prep, template } = publishPlugin(lab, sampleAiTemplateDraft, ai.prepareInputs, 'F03-2', AI_STUDIO_MANIFEST);
  const a = launchStudent(lab, template, prep, ai.buildInitialProject, 'stu-A', 'F03-2');
  const b = launchStudent(lab, template, prep, ai.buildInitialProject, 'stu-B', 'F03-2');
  const wsA = lab.workspaces[a.workspace.workspaceId];
  const wsB = lab.workspaces[b.workspace.workspaceId];
  const shotId = wsA.project.shots[0].shotId;

  ai.updateShot(wsA.project, shotId, { prompt: 'A_PRIVATE' });
  ai.updateShot(wsB.project, shotId, { prompt: 'B_PRIVATE' });
  assert.equal(saveWorkspace(lab, {
    attemptId: a.attempt.attemptId, baseRevision: wsA.revision, project: wsA.project, requestId: 'sa',
  }).ok, true);
  assert.equal(saveWorkspace(lab, {
    attemptId: b.attempt.attemptId, baseRevision: wsB.revision, project: wsB.project, requestId: 'sb',
  }).ok, true);
  const revA = lab.workspaces[a.workspace.workspaceId].revision;

  const keyA = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-2', sessionId: 'S-F03',
    pluginId: template.plugin.id, ownerId: 'stu-A', attemptId: a.attempt.attemptId,
  });
  const keyB = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-2', sessionId: 'S-F03',
    pluginId: template.plugin.id, ownerId: 'stu-B', attemptId: b.attempt.attemptId,
  });

  // 学生态留下 B 的缓冲后进入教师观察
  activateBufferContext(keyB);
  setPrompt(shotId, 'B_PRIVATE');
  const observeUi = { role: 'teacher', view: 'observe' };
  assert.equal(isWritableLabUi(observeUi), false);
  assert.equal(isWritableLabUi({ role: 'teacher', view: 'configure' }), false);

  // 观察 A：即使错误地仍持有 B 缓冲内容，观察 flush 也不得写 A
  activateBufferContext(keyA);
  // 模拟旧 bug：全局缓冲仍是 B —— 这里故意在 A 键上不写入，改用 B 键内容尝试 flush 到 A
  activateBufferContext(keyB);
  const changed = flushLikeShell(observeUi, template.plugin.id, wsA.project, {
    updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult,
  });
  assert.equal(changed, false);
  assert.equal(wsA.project.shots[0].prompt, 'A_PRIVATE');
  assert.equal(lab.workspaces[a.workspace.workspaceId].revision, revA);

  observeAttempt(lab, { attemptId: a.attempt.attemptId, observerId: IDS.USER_T01, cursor: { objectId: shotId } });
  observeAttempt(lab, { attemptId: b.attempt.attemptId, observerId: IDS.USER_T01, cursor: { objectId: shotId } });
  assert.equal(wsA.project.shots[0].prompt, 'A_PRIVATE');
  assert.equal(wsB.project.shots[0].prompt, 'B_PRIVATE');
});

test('FIX03-3 化学条件／报告按学生隔离；B 新启动不显示 A 的缓冲', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { prep, template } = publishPlugin(lab, sampleChemTemplateDraft, chem.prepareInputs, 'F03-3', CHEM_DEMO_MANIFEST);
  const a = launchStudent(lab, template, prep, chem.buildInitialProject, 'stu-A', 'F03-3');
  const wsA = lab.workspaces[a.workspace.workspaceId];
  const keyA = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-3', sessionId: 'S-F03',
    pluginId: template.plugin.id, ownerId: 'stu-A', attemptId: a.attempt.attemptId,
  });

  activateBufferContext(keyA);
  setChemVar('temp_c', '65');
  setChemReport('A_CHEM_REPORT');
  flushLikeShell({ role: 'student', view: 'workspace' }, template.plugin.id, wsA.project, {
    setCondition: chem.setCondition, setReport: chem.setReport,
  });
  assert.equal(saveWorkspace(lab, {
    attemptId: a.attempt.attemptId, baseRevision: wsA.revision, project: wsA.project, requestId: 'chem-a',
  }).ok, true);
  assert.equal(wsA.project.conditions.temp_c, 65);
  assert.equal(wsA.project.report, 'A_CHEM_REPORT');

  const b = launchStudent(lab, template, prep, chem.buildInitialProject, 'stu-B', 'F03-3');
  const wsB = lab.workspaces[b.workspace.workspaceId];
  const keyB = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-3', sessionId: 'S-F03',
    pluginId: template.plugin.id, ownerId: 'stu-B', attemptId: b.attempt.attemptId,
  });
  activateBufferContext(keyB);
  // 新键无 touched：界面应落回 B 工程默认，而非 A 的 65／报告
  assert.equal(Number(getDisplayChemVar('temp_c', wsB.project.conditions.temp_c)), Number(wsB.project.conditions.temp_c));
  assert.notEqual(Number(getDisplayChemVar('temp_c', wsB.project.conditions.temp_c)), 65);
  assert.equal(getDisplayChemReport(wsB.project.report || ''), wsB.project.report || '');
  assert.notEqual(getDisplayChemReport(wsB.project.report || ''), 'A_CHEM_REPORT');
  assert.equal(hasTouchedWorkspaceFields(template.plugin.id), false);
});

test('FIX03-4 未触碰空缓冲不得清空已有报告；有意清空可保存', () => {
  resetEditBuffersForTests();
  const project = { report: 'KEEP_ME', conditions: { temp_c: 40 }, shots: [] };
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F03-4', sessionId: 'S', pluginId: 'miframe.chem-demo',
    ownerId: 'stu-A', attemptId: 'att-1',
  });
  const setReport = (p, text) => { p.report = text; };
  activateBufferContext(key);
  // 刷新后默认空桶：模拟点「学生」触发 flush
  assert.equal(applyTouchedToProject(project, 'miframe.chem-demo', { setReport }), false);
  assert.equal(project.report, 'KEEP_ME');

  // 教师配置／观察同样不得写
  assert.equal(flushLikeShell({ role: 'teacher', view: 'configure' }, 'miframe.chem-demo', project, {
    setReport,
  }), false);
  assert.equal(project.report, 'KEEP_ME');

  setChemReport('');
  assert.equal(applyTouchedToProject(project, 'miframe.chem-demo', { setReport }), true);
  assert.equal(project.report, '');
});

test('FIX03-5 课堂／新 attempt 键隔离；丢弃未触碰镜像不丢其它学生', () => {
  resetEditBuffersForTests();
  const shotId = 'shot-01';
  const keyS1 = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'L', sessionId: 'SESSION_001',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-A', attemptId: 'att-1',
  });
  const keyS2 = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'L', sessionId: 'SESSION_002',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-A', attemptId: 'att-1',
  });
  const keyNewAttempt = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'L', sessionId: 'SESSION_001',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-A', attemptId: 'att-2',
  });

  activateBufferContext(keyS1);
  setPrompt(shotId, 'IN_SESSION_001');
  activateBufferContext(keyS2);
  assert.equal(getDisplayPrompt(shotId, 'fallback-s2'), 'fallback-s2');
  setPrompt(shotId, 'IN_SESSION_002');

  activateBufferContext(keyNewAttempt);
  discardWorkspaceFieldBuffers();
  assert.equal(getDisplayPrompt(shotId, 'fresh-attempt'), 'fresh-attempt');

  activateBufferContext(keyS1);
  assert.equal(getDisplayPrompt(shotId, 'x'), 'IN_SESSION_001');
  activateBufferContext(keyS2);
  assert.equal(getDisplayPrompt(shotId, 'x'), 'IN_SESSION_002');
});

console.log(`plugin-fix03: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
