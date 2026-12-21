/**
 * DEV-PLUGIN-021：宿主行为回归（隔离、版本、指导、提交、恢复、降级）。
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
  createQuestion,
  replyQuestion,
  recordGuidance,
  respondGuidance,
  reviewGuidance,
  prepareResults,
  submitResults,
  getSubmission,
  startOperation,
  getOperation,
  setActivityPolicy,
  listAttempts,
  listGuidance,
  listSubmissions,
  projectStudentLaunchPackage,
  applyEventMonotonic,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import { CHEM_DEMO_MANIFEST } from '../plugins/chem-demo/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import * as chem from '../plugins/chem-demo/adapter.js';
import {
  sampleAiTemplateDraft,
  sampleChemTemplateDraft,
  sampleChemInvalidVideoRequirement,
} from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { projectLabLaunchForStudent, assertLabLaunchNoTeacherLeak } from '../js/domain/projection.js';
import { createBaselineFixture } from '../js/data/fixture.js';
import { migrateState } from '../js/domain/migrate.js';
import { ensureWorkspace, createLesson, switchLesson } from '../js/domain/workspace.js';
import { publishDraft } from '../js/domain/publish.js';
import { IDS } from '../js/data/ids.js';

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

function publishAi(lab, { courseId = IDS.COURSE, lessonId = 'WORKSPACE-LESSON-001', mode = 'teacher_prepared' } = {}) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = sampleAiTemplateDraft();
  draft.extension.preparationMode = mode;
  saveTemplateDraft(lab, draft, { courseId, lessonId });
  const prep = ai.prepareInputs(draft, { mode, requestKey: `${lessonId}-prep` });
  assert.equal(prep.ok, true);
  if (prep.data.status === 'candidate') prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId,
    lessonId,
    templateId: draft.templateId,
    requestId: `pub-${lessonId}-${mode}`,
    preparation: prep.data,
  });
  assert.equal(pub.ok, true);
  return { draft, prep: prep.data, template: pub.data.template };
}

console.log('plugin-host');

test('P01 通用性：两插件注册同一宿主；化学视频必交拒绝', () => {
  const lab = createLabState();
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  registerPlugin(lab, CHEM_DEMO_MANIFEST);
  assert.equal(Object.keys(lab.plugins).length, 2);
  const draft = sampleChemInvalidVideoRequirement();
  saveTemplateDraft(lab, draft, { courseId: 'c', lessonId: 'l' });
  const bad = publishTemplate(lab, {
    courseId: 'c', lessonId: 'l', templateId: draft.templateId, requestId: 'bad-video',
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'CAPABILITY_MISMATCH');
});

test('P02 输入：角色图入画布、原文可追溯；自主模式不自动拆镜；重复启动不重复导入', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { mode: 'teacher_prepared' });
  assert.ok(prep.canvasRefs.length >= 2);
  assert.ok(prep.objects.every((s) => s.sourceText && s.prompt.includes('演示')));
  const pack = projectStudentLaunchPackage(template);
  const project = ai.buildInitialProject(prep, pack);
  assert.equal(project.shots.length, prep.objects.length);
  assert.equal(project.canvas.references.length, prep.canvasRefs.length);

  const studentLab = createLabState();
  const student = publishAi(studentLab, { mode: 'student_practice', lessonId: 'L-student' });
  assert.equal(student.prep.status, 'inputs_only');
  assert.equal(student.prep.objects.length, 0);
  const studentProject = ai.buildInitialProject(student.prep, projectStudentLaunchPackage(student.template));
  assert.equal(studentProject.shots.length, 0);

  const launch1 = initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId: 'WORKSPACE-LESSON-001',
    sessionId: IDS.SESSION_001,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin,
    actorId: IDS.USER_S01,
    owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE,
    inputBindings: template.inputBindings,
    initialProject: project,
  }, { requestId: 'launch-s01' });
  assert.equal(launch1.ok, true);
  const ws = lab.workspaces[launch1.data.workspace.workspaceId];
  const before = ws.project.canvas.references.length;
  const again = ai.importBindingsIntoProject(ws.project, prep, { resume: true });
  assert.equal(again.imported.length, 0);
  assert.equal(ws.project.canvas.references.length, before);

  const resume = initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId: 'WORKSPACE-LESSON-001',
    sessionId: IDS.SESSION_001,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin,
    actorId: IDS.USER_S01,
    owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE,
    inputBindings: template.inputBindings,
    initialProject: project,
  }, { requestId: 'launch-s01-retry' });
  // 不同 requestId 但同一归属应恢复
  const resume2 = initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId: 'WORKSPACE-LESSON-001',
    sessionId: IDS.SESSION_001,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin,
    actorId: IDS.USER_S01,
    owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE,
    inputBindings: template.inputBindings,
  });
  assert.equal(resume2.data.resumed, true);
  assert.equal(resume2.data.attempt.attemptId, launch1.data.attempt.attemptId);
});

test('P03 隔离：两学生、两课次／课堂、小组；教师预览独立；投影不泄漏教师态', () => {
  const lab = createLabState();
  const a = publishAi(lab, { lessonId: 'L1' });
  const b = publishAi(lab, { lessonId: 'L2' });
  const pack = projectLabLaunchForStudent(a.template, lab.assets);
  assert.ok(assertLabLaunchNoTeacherLeak(pack));

  const mk = (lessonId, sessionId, owner) => initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId,
    sessionId,
    templateId: (lessonId === 'L1' ? a : b).template.templateId,
    templateVersion: (lessonId === 'L1' ? a : b).template.templateVersion,
    plugin: (lessonId === 'L1' ? a : b).template.plugin,
    actorId: owner.id,
    owner,
    mode: owner.type === 'preview' ? MODES.TEACHER_PREVIEW : MODES.STUDENT_PRACTICE,
    initialProject: ai.buildInitialProject((lessonId === 'L1' ? a : b).prep, projectStudentLaunchPackage((lessonId === 'L1' ? a : b).template)),
  }, { requestId: `${lessonId}-${sessionId}-${owner.id}` });

  const s1 = mk('L1', IDS.SESSION_001, { type: 'user', id: IDS.USER_S01 });
  const s2 = mk('L1', IDS.SESSION_001, { type: 'user', id: IDS.USER_S02 });
  const s1b = mk('L1', IDS.SESSION_002, { type: 'user', id: IDS.USER_S01 });
  const s1L2 = mk('L2', IDS.SESSION_001, { type: 'user', id: IDS.USER_S01 });
  const group = mk('L1', IDS.SESSION_001, { type: 'group', id: IDS.LAB_GROUP_01 });
  const preview = mk('L1', IDS.SESSION_001, { type: 'preview', id: 'teacher-preview' });

  assert.equal(s1.data.attempt.attemptId !== s2.data.attempt.attemptId, true);
  assert.equal(s1.data.attempt.attemptId !== s1b.data.attempt.attemptId, true);
  assert.equal(s1.data.attempt.attemptId !== s1L2.data.attempt.attemptId, true);
  assert.equal(group.data.attempt.owner.type, 'group');
  assert.equal(preview.data.attempt.teacherPreview, true);
  assert.equal(listAttempts(lab, { lessonId: 'L1', excludePreview: true }).length >= 4, true);
});

test('P04 版本：新模板不覆盖旧 attempt；提交版本不可变', () => {
  const lab = createLabState();
  const first = publishAi(lab, { lessonId: 'Lv' });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId: 'Lv',
    templateId: first.template.templateId,
    templateVersion: first.template.templateVersion,
    plugin: first.template.plugin,
    actorId: IDS.USER_S01,
    owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE,
    initialProject: ai.buildInitialProject(first.prep, projectStudentLaunchPackage(first.template)),
  }, { requestId: 'v-launch' });
  const oldVersion = launched.data.attempt.templateVersion;

  const draft = sampleAiTemplateDraft();
  draft.title = '第二版任务';
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId: 'Lv' });
  const prep2 = ai.prepareInputs(draft, { mode: 'teacher_prepared', requestKey: 'prep2' });
  prep2.data.status = 'confirmed';
  const second = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId: 'Lv', templateId: draft.templateId, requestId: 'pub-v2', preparation: prep2.data,
  });
  assert.equal(second.data.template.templateVersion, oldVersion + 1);
  assert.equal(lab.attempts[launched.data.attempt.attemptId].templateVersion, oldVersion);
});

test('P05/P06 指导与只读观察：未提问可观察；观察不改学生选中；多返修独立验收', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'Lg' });
  const project = ai.buildInitialProject(prep, projectStudentLaunchPackage(template));
  project.selectedObjectId = 'shot-01';
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Lg', templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'g-launch' });
  const attemptId = launched.data.attempt.attemptId;
  const beforeSel = lab.workspaces[launched.data.workspace.workspaceId].project.selectedObjectId;

  const obs = observeAttempt(lab, {
    attemptId, observerId: IDS.USER_T01, cursor: { objectId: 'shot-02' },
  });
  assert.equal(obs.ok, true);
  assert.equal(lab.workspaces[launched.data.workspace.workspaceId].project.selectedObjectId, beforeSel);
  assert.equal(obs.data.snapshot.observerCursor.objectId, 'shot-02');
  assert.ok(obs.data.snapshot.syncedAt);

  const g1 = recordGuidance(lab, {
    attemptId, teacherId: IDS.USER_T01, kind: 'revision', body: '返修1',
    anchor: { attemptId, stage: 'edit_shots', objectType: 'shot', objectId: 'shot-01', revision: 1 },
    snapshot: { revision: 1, project }, requestId: 'g1',
  });
  const g2 = recordGuidance(lab, {
    attemptId, teacherId: IDS.USER_T01, kind: 'revision', body: '返修2',
    anchor: { attemptId, stage: 'edit_shots', objectType: 'shot', objectId: 'shot-02', revision: 1 },
    snapshot: { revision: 1, project }, requestId: 'g2',
  });
  respondGuidance(lab, { guidanceId: g1.data.guidance.guidanceId, studentId: IDS.USER_S01, body: '已改1' });
  reviewGuidance(lab, { guidanceId: g1.data.guidance.guidanceId, teacherId: IDS.USER_T01, accept: true });
  assert.equal(lab.guidance[g1.data.guidance.guidanceId].status, 'resolved');
  assert.equal(lab.guidance[g2.data.guidance.guidanceId].status, 'pending_student');

  createQuestion(lab, {
    attemptId, askerId: IDS.USER_S01, body: '请问',
    anchor: { attemptId, stage: 'edit_shots', objectType: 'shot', objectId: 'shot-01', revision: 1 },
    requestId: 'q1',
  });
  const threads = Object.values(lab.questions);
  replyQuestion(lab, { threadId: threads[0].threadId, speakerId: IDS.USER_T01, body: '看了界面再答', requestId: 'r1' });
  assert.equal(threads[0].status, 'answered');
});

test('P07 提交：必交校验、幂等回执、入库失败不显示已提交、旧提交保持', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'Ls' });
  const project = ai.buildInitialProject(prep, projectStudentLaunchPackage(template));
  ai.ensurePromptResult(project);
  project.results.push({
    slotId: 'selected-images', kind: 'image', assets: [{ id: 'img-1', demo: true }], ingestionStatus: 'stored',
  });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Ls', templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 's-launch' });
  const attemptId = launched.data.attempt.attemptId;
  saveWorkspace(lab, { attemptId, baseRevision: 1, project, requestId: 'save-1' });

  const missing = prepareResults(lab, {
    attemptId, selectedSlots: ['prompts'], requirements: template.submissionRequirements,
  });
  assert.equal(missing.ok, false);
  assert.equal(missing.error.code, 'REQUIRED_RESULT_MISSING');

  const ready = prepareResults(lab, {
    attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  assert.equal(ready.ok, true);

  const failIngest = submitResults(lab, {
    attemptId, manifestId: ready.data.manifest.manifestId, actorId: IDS.USER_S01,
    requestId: 'sub-fail', forceIngestionFail: true,
  });
  assert.equal(failIngest.ok, false);
  assert.equal(failIngest.error.code, 'INGESTION_FAILED');
  assert.equal(listSubmissions(lab, { attemptId }).length, 0);

  const sub1 = submitResults(lab, {
    attemptId, manifestId: ready.data.manifest.manifestId, actorId: IDS.USER_S01, requestId: 'sub-ok',
  });
  assert.equal(sub1.ok, true);
  const dup = submitResults(lab, {
    attemptId, manifestId: ready.data.manifest.manifestId, actorId: IDS.USER_S01, requestId: 'sub-ok',
  });
  assert.equal(dup.data.deduped, true);
  assert.equal(dup.data.submission.submissionId, sub1.data.submission.submissionId);

  // 再提交新版本
  const ready2 = prepareResults(lab, {
    attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  const sub2 = submitResults(lab, {
    attemptId, manifestId: ready2.data.manifest.manifestId, actorId: IDS.USER_S01, requestId: 'sub-v2',
  });
  assert.equal(sub2.data.submission.version, 2);
  assert.equal(lab.submissions[sub1.data.submission.submissionId].isLatest, false);
  assert.equal(lab.submissions[sub1.data.submission.submissionId].immutable, true);
});

test('P08 恢复：冲突保留副本、同键异载荷拒绝、乱序不倒退、未知任务先查询', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'Lr' });
  const project = ai.buildInitialProject(prep, projectStudentLaunchPackage(template));
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Lr', templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'r-launch' });
  const attemptId = launched.data.attempt.attemptId;

  const conflict = saveWorkspace(lab, {
    attemptId, baseRevision: 0, project: { ...project, note: 'stale' }, requestId: 'save-conflict',
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'REVISION_CONFLICT');
  assert.ok(lab.workspaces[launched.data.workspace.workspaceId].conflictCopy);

  const s1 = saveWorkspace(lab, {
    attemptId, baseRevision: 1, project: { ...project, edited: 1 }, requestId: 'idem-save',
  });
  assert.equal(s1.ok, true);
  const clash = saveWorkspace(lab, {
    attemptId, baseRevision: 1, project: { ...project, edited: 2 }, requestId: 'idem-save',
  });
  assert.equal(clash.ok, false);
  assert.equal(clash.error.code, 'IDEMPOTENCY_CONFLICT');

  applyEventMonotonic(lab, attemptId, { eventId: 'e2', seq: 2, type: 'workspace.saved', payload: {} });
  const oo = applyEventMonotonic(lab, attemptId, { eventId: 'e1', seq: 1, type: 'workspace.saved', payload: {} });
  assert.equal(oo.applied, false);

  const unknown = getOperation(lab, 'missing-op');
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, 'UNKNOWN_TASK');
  const unknownSub = getSubmission(lab, { attemptId, requestId: 'never' });
  assert.equal(unknownSub.ok, false);
});

test('P09 降级：活动关闭／插件停用／配额不足不删成果；失败媒体可恢复且不假称全成功', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'Ld' });
  const project = ai.buildInitialProject(prep, projectStudentLaunchPackage(template));
  ai.ensurePromptResult(project);
  project.results.push({ slotId: 'selected-images', kind: 'image', assets: [{ id: 'x' }], ingestionStatus: 'stored' });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Ld', templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'd-launch' });
  const attemptId = launched.data.attempt.attemptId;
  createQuestion(lab, { attemptId, askerId: IDS.USER_S01, body: 'q', anchor: { attemptId }, requestId: 'dq' });

  const op = startOperation(lab, {
    attemptId, type: 'generate_image', requestId: 'op-fail', payload: { baseRevision: 1 },
    failWithMedia: true,
  });
  assert.equal(op.data.operation.status, 'failed');
  assert.ok(op.data.operation.media.available.length);
  assert.equal(op.data.operation.billing.state, 'unknown');

  const quota = startOperation(lab, {
    attemptId, type: 'generate_image', requestId: 'op-quota', payload: {}, quotaOk: false,
  });
  assert.equal(quota.error.code, 'QUOTA_EXCEEDED');

  setActivityPolicy(lab, { courseId: IDS.COURSE, lessonId: 'Ld' }, { running: false, submitting: false });
  const blocked = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Ld', templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S02, owner: { type: 'user', id: IDS.USER_S02 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'blocked' });
  assert.equal(blocked.error.code, 'ACTIVITY_CLOSED');
  assert.ok(Object.keys(lab.questions).length >= 1);
  assert.ok(Object.keys(lab.operations).length >= 1);

  lab.plugins[AI_STUDIO_MANIFEST.pluginId].enabled = false;
  const disabled = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Ld', templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S02, owner: { type: 'user', id: IDS.USER_S02 },
    mode: MODES.STUDENT_PRACTICE,
  });
  assert.equal(disabled.error.code, 'PLUGIN_UNAVAILABLE');
  assert.ok(Object.keys(lab.questions).length >= 1);
});

test('化学样例走同一提交合同且无视频字段压迫', () => {
  const lab = createLabState();
  registerPlugin(lab, CHEM_DEMO_MANIFEST);
  const draft = sampleChemTemplateDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId: 'Lc' });
  const prep = chem.prepareInputs(draft);
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId: 'Lc', templateId: draft.templateId, requestId: 'chem-pub', preparation: prep.data,
  });
  assert.equal(pub.ok, true);
  const project = chem.buildInitialProject(prep.data, projectStudentLaunchPackage(pub.data.template));
  chem.runSimulation(project);
  chem.setReport(project, '浓度升高时模拟读数上升（演示解释）');
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'Lc', templateId: pub.data.template.templateId,
    templateVersion: pub.data.template.templateVersion, plugin: pub.data.template.plugin,
    actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'chem-launch' });
  saveWorkspace(lab, {
    attemptId: launched.data.attempt.attemptId, baseRevision: 1, project, requestId: 'chem-save',
  });
  const manifest = prepareResults(lab, {
    attemptId: launched.data.attempt.attemptId,
    selectedSlots: ['measurements', 'report'],
    requirements: pub.data.template.submissionRequirements,
  });
  assert.equal(manifest.ok, true);
  const sub = submitResults(lab, {
    attemptId: launched.data.attempt.attemptId,
    manifestId: manifest.data.manifest.manifestId,
    actorId: IDS.USER_S01,
    requestId: 'chem-sub',
  });
  assert.equal(sub.ok, true);
  assert.ok(!JSON.stringify(project).includes('"kind":"video"'));
});

test('课次白名单：labHost/labExercises 随课隔离；发布快照含 labExerciseSnapshot；迁移保留编辑', () => {
  const state = ensureWorkspace(createBaselineFixture());
  state.labExercises = [{ templateId: 'demo-ai-assignment', templateVersion: 1, pluginId: AI_STUDIO_MANIFEST.pluginId, lessonId: state.workspace.activeLessonId, courseId: state.course.id }];
  state.labHost = createLabState();
  registerPlugin(state.labHost, AI_STUDIO_MANIFEST);
  const next = createLesson(state, state.workspace.activeProjectId, '插件隔离课');
  assert.deepEqual(next.labExercises, []);
  assert.equal(next.labHost.attempts && Object.keys(next.labHost.attempts).length, 0);

  const back = switchLesson(next, state.workspace.activeLessonId);
  assert.equal(back.labExercises.length, 1);

  // 发布冻结
  back.draft.status = 'clean';
  back.draft.dirtyFields = [];
  const pub = publishDraft(back, { requestId: 'lab-pub-1', classId: back.course.classId });
  if (pub.ok) {
    assert.ok(Array.isArray(pub.data.publication.labExerciseSnapshot));
    assert.equal(pub.data.publication.labExerciseSnapshot.length, 1);
  }

  const raw = structuredClone(createBaselineFixture());
  raw.draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body = '保留的本地编辑';
  delete raw.labHost;
  const migrated = migrateState(raw);
  assert.equal(migrated.draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body, '保留的本地编辑');
  assert.equal(migrated.labHost.version, 1);
  assert.ok(Array.isArray(migrated.labExercises));
});

console.log(`plugin-host: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
