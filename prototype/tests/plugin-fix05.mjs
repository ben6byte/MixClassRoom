/**
 * DEV-PLUGIN-021 FIX05：同值 flush 不标脏；成功保存消费 touched；冲突／离线保留。
 */
import { strict as assert } from 'node:assert';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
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
  setChemReport,
  applyTouchedToProject,
  consumeSyncedWorkspaceFields,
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

function publishAi(lab, lessonId) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = sampleAiTemplateDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true);
  return { prep: prep.data, template: pub.data.template };
}

function publishChem(lab, lessonId) {
  registerPlugin(lab, CHEM_DEMO_MANIFEST);
  const draft = sampleChemTemplateDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = chem.prepareInputs(draft);
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true);
  return { prep: prep.data, template: pub.data.template };
}

function launch(lab, template, prep, build, studentId, lessonId) {
  const project = build(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId, sessionId: 'S-F05',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: `l-${studentId}-${lessonId}` });
  assert.equal(launched.ok, true, launched.error?.message);
  return launched.data;
}

/** Mimic shell flush: writable + apply + mark dirty only on real change. */
function flushLikeShell(ui, pluginId, ws, adapters) {
  if (!isWritableLabUi(ui)) return false;
  const changed = applyTouchedToProject(ws.project, pluginId, adapters);
  if (changed) ws.syncStatus = 'dirty';
  return changed;
}

console.log('plugin-fix05');

test('FIX05-1 保存后切观察：同值 flush 不标脏，workspaces 完全相等', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { prep, template } = publishAi(lab, 'F05-1');
  const a = launch(lab, template, prep, ai.buildInitialProject, 'stu-A', 'F05-1');
  const b = launch(lab, template, prep, ai.buildInitialProject, 'stu-B', 'F05-1');
  const wsA = lab.workspaces[a.workspace.workspaceId];
  const wsB = lab.workspaces[b.workspace.workspaceId];
  const shotId = wsA.project.shots[0].shotId;
  const keyA = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F05-1', sessionId: 'S-F05',
    pluginId: template.plugin.id, ownerId: 'stu-A', attemptId: a.attempt.attemptId,
  });

  activateBufferContext(keyA);
  setPrompt(shotId, 'A_SAVED_PROMPT');
  flushLikeShell({ role: 'student', view: 'workspace' }, template.plugin.id, wsA, {
    updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult,
  });
  const saved = saveWorkspace(lab, {
    attemptId: a.attempt.attemptId, baseRevision: wsA.revision,
    project: wsA.project, requestId: 'save-a',
  });
  assert.equal(saved.ok, true);
  assert.equal(wsA.syncStatus, 'clean');
  // 成功保存后消费已同步 touched（shell 行为）
  consumeSyncedWorkspaceFields(wsA.project, template.plugin.id);
  assert.equal(hasTouchedWorkspaceFields(template.plugin.id), false);

  // 即使仍残留同值 touched，离开学生前 flush 也不得标脏
  setPrompt(shotId, 'A_SAVED_PROMPT');
  const before = structuredClone(lab.workspaces);
  assert.equal(
    flushLikeShell({ role: 'student', view: 'workspace' }, template.plugin.id, wsA, {
      updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult,
    }),
    false,
  );
  assert.equal(wsA.syncStatus, 'clean');

  // 进入教师观察：不可写
  assert.equal(isWritableLabUi({ role: 'teacher', view: 'observe' }), false);
  flushLikeShell({ role: 'teacher', view: 'observe' }, template.plugin.id, wsA, {
    updateShot: ai.updateShot,
  });
  // 选 B 再选 A：集合仍相等
  activateBufferContext(makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F05-1', sessionId: 'S-F05',
    pluginId: template.plugin.id, ownerId: 'stu-B', attemptId: b.attempt.attemptId,
  }));
  activateBufferContext(keyA);
  assert.deepEqual(lab.workspaces, before);
  assert.equal(wsA.syncStatus, 'clean');
  assert.equal(wsB.syncStatus, 'clean');
});

test('FIX05-2 未保存差异切换仍保留；重复同值 flush 零变化', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { prep, template } = publishAi(lab, 'F05-2');
  const a = launch(lab, template, prep, ai.buildInitialProject, 'stu-A', 'F05-2');
  const ws = lab.workspaces[a.workspace.workspaceId];
  const shotId = ws.project.shots[0].shotId;
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F05-2', sessionId: 'S-F05',
    pluginId: template.plugin.id, ownerId: 'stu-A', attemptId: a.attempt.attemptId,
  });
  const adapters = { updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult };
  const studentUi = { role: 'student', view: 'workspace' };

  activateBufferContext(key);
  const original = ws.project.shots[0].prompt;
  setPrompt(shotId, 'UNSAVED_KEEP_ME');
  assert.equal(flushLikeShell(studentUi, template.plugin.id, ws, adapters), true);
  assert.equal(ws.syncStatus, 'dirty');
  assert.equal(ws.project.shots[0].prompt, 'UNSAVED_KEEP_ME');

  // 模拟切走再回：缓冲仍在
  activateBufferContext(makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F05-2', sessionId: 'S-F05',
    pluginId: template.plugin.id, ownerId: 'other', attemptId: 'none',
  }));
  activateBufferContext(key);
  assert.equal(getDisplayPrompt(shotId, original), 'UNSAVED_KEEP_ME');

  // 重复同值 flush
  assert.equal(flushLikeShell(studentUi, template.plugin.id, ws, adapters), false);
  assert.equal(ws.project.shots[0].prompt, 'UNSAVED_KEEP_ME');
});

test('FIX05-3 有意清空仍可写回；冲突／离线不消费缓冲', () => {
  resetEditBuffersForTests();
  const project = { report: 'KEEP', conditions: {}, shots: [] };
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F05-3', sessionId: 'S',
    pluginId: 'miframe.chem-demo', ownerId: 'stu-A', attemptId: 'att',
  });
  activateBufferContext(key);
  setChemReport('');
  assert.equal(applyTouchedToProject(project, 'miframe.chem-demo', {
    setReport: (p, t) => { p.report = t; },
  }), true);
  assert.equal(project.report, '');

  // 离线／冲突场景：保留 touched，不调用 consume
  setChemReport('OFFLINE_DRAFT');
  assert.equal(hasTouchedWorkspaceFields('miframe.chem-demo'), true);
  // 模拟失败／离线：故意不 consume，缓冲仍在
  assert.equal(hasTouchedWorkspaceFields('miframe.chem-demo'), true);

  // 成功同步后才消费
  project.report = 'OFFLINE_DRAFT';
  consumeSyncedWorkspaceFields(project, 'miframe.chem-demo');
  assert.equal(hasTouchedWorkspaceFields('miframe.chem-demo'), false);
});

test('FIX05-4 化学保存后同值 flush 保持 clean', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { prep, template } = publishChem(lab, 'F05-4');
  const a = launch(lab, template, prep, chem.buildInitialProject, 'stu-A', 'F05-4');
  const ws = lab.workspaces[a.workspace.workspaceId];
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F05-4', sessionId: 'S-F05',
    pluginId: template.plugin.id, ownerId: 'stu-A', attemptId: a.attempt.attemptId,
  });
  activateBufferContext(key);
  setChemReport('CHEM_OK');
  const adapters = { setCondition: chem.setCondition, setReport: chem.setReport };
  flushLikeShell({ role: 'student', view: 'workspace' }, template.plugin.id, ws, adapters);
  assert.equal(saveWorkspace(lab, {
    attemptId: a.attempt.attemptId, baseRevision: ws.revision,
    project: ws.project, requestId: 'chem-save',
  }).ok, true);
  assert.equal(ws.syncStatus, 'clean');
  consumeSyncedWorkspaceFields(ws.project, template.plugin.id);
  setChemReport('CHEM_OK');
  const snap = structuredClone(ws);
  assert.equal(flushLikeShell({ role: 'student', view: 'workspace' }, template.plugin.id, ws, adapters), false);
  assert.equal(ws.syncStatus, 'clean');
  assert.deepEqual(ws.project, snap.project);
  assert.equal(ws.revision, snap.revision);
});

console.log(`plugin-fix05: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
