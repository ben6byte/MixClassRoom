/**
 * DEV-PLUGIN-021 FIX01 行为回归：不得用旧通过数代替本文件。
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
  setActivityPolicy,
  startOperation,
  runGuardedOperation,
  applyEventMonotonic,
  recordGuidance,
  findAttemptBySelection,
  resolveTemplateFromPublication,
} from '../plugin-host/hostService.js';
import { validateResultManifest } from '../plugin-host/validate.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import { CHEM_DEMO_MANIFEST } from '../plugins/chem-demo/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import * as chem from '../plugins/chem-demo/adapter.js';
import {
  sampleAiTemplateDraft,
  sampleChemTemplateDraft,
} from '../plugin-host/samples.js';
import { MODES, hashPayload } from '../plugin-host/contract.js';
import { createBaselineFixture } from '../js/data/fixture.js';
import { ensureWorkspace } from '../js/domain/workspace.js';
import { hasUnpublishedChanges, publishDraft } from '../js/domain/publish.js';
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

function publishAi(lab, { courseId = IDS.COURSE, lessonId = 'FIX-L1', mode = 'teacher_prepared', requestId } = {}) {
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
    requestId: requestId || `pub-${lessonId}-${mode}`,
    preparation: prep.data,
  });
  assert.equal(pub.ok, true);
  return { draft, prep: prep.data, template: pub.data.template, templateKey: pub.data.templateKey };
}

console.log('plugin-fix01');

test('FIX1 幂等：同键同载荷无额外副作用；同键异载荷拒绝且不写；发布含内容指纹', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, { lessonId: 'F1', requestId: 'pub-f1' });
  const beforeTemplates = Object.keys(lab.templates).length;
  const beforeEvents = JSON.stringify(lab.events);
  const again = publishTemplate(lab, {
    courseId: IDS.COURSE,
    lessonId: 'F1',
    templateId: template.templateId,
    requestId: 'pub-f1',
    preparation: prep,
  });
  assert.equal(again.data.deduped, true);
  assert.equal(Object.keys(lab.templates).length, beforeTemplates);
  assert.equal(JSON.stringify(lab.events), beforeEvents);

  const conflict = publishTemplate(lab, {
    courseId: IDS.COURSE,
    lessonId: 'F1',
    templateId: template.templateId,
    requestId: 'pub-f1',
    preparation: { ...prep, objects: [...(prep.objects || []), { shotId: 'extra' }] },
  });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, 'IDEMPOTENCY_CONFLICT');
  assert.equal(Object.keys(lab.templates).length, beforeTemplates);

  const a = hashPayload({ draftKey: 'x', preparation: null });
  const b = hashPayload({
    draftKey: 'x',
    draft: { title: 't', inputBindings: [] },
    preparation: { id: 1 },
  });
  assert.notEqual(a, b);
});

test('FIX2 深隔离：改学生工程不影响已发布 preparation；两 attempt 不串对象', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'F2' });
  const frozenLabel = prep.canvasRefs[0].label;
  const p1 = ai.buildInitialProject(prep, { extension: template.extension });
  const p2 = ai.buildInitialProject(prep, { extension: template.extension });
  p1.canvas.references[0].label = '学生私改';
  p1.shots[0].characterIds.push('hijack');
  assert.equal(prep.canvasRefs[0].label, frozenLabel);
  assert.ok(!prep.objects[0].characterIds.includes('hijack'));
  assert.notEqual(p2.canvas.references[0].label, '学生私改');

  const l1 = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F2', sessionId: 'S1',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 'A', owner: { type: 'user', id: 'A' },
    mode: MODES.STUDENT_PRACTICE, initialProject: p1,
  }, { requestId: 'f2-a' });
  const l2 = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F2', sessionId: 'S1',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 'B', owner: { type: 'user', id: 'B' },
    mode: MODES.STUDENT_PRACTICE, initialProject: p2,
  }, { requestId: 'f2-b' });
  lab.workspaces[l1.data.workspace.workspaceId].project.meta.mark = 'only-A';
  assert.equal(lab.workspaces[l2.data.workspace.workspaceId].project.meta.mark, undefined);
});

test('FIX3 恢复当前有效 attempt；选择键无匹配不回退他人', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'F3' });
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const first = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F3', sessionId: IDS.SESSION_001,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'f3-1' });
  const second = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F3', sessionId: IDS.SESSION_001,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'f3-2', explicitNew: true });
  assert.notEqual(second.data.attempt.attemptId, first.data.attempt.attemptId);
  const resumed = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F3', sessionId: IDS.SESSION_001,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: IDS.USER_S01, owner: { type: 'user', id: IDS.USER_S01 },
    mode: MODES.STUDENT_PRACTICE,
  }, { requestId: 'f3-resume' });
  assert.equal(resumed.data.attempt.attemptId, second.data.attempt.attemptId);

  const miss = findAttemptBySelection(lab, {
    courseId: IDS.COURSE, lessonId: 'F3', pluginId: template.plugin.id,
    templateId: template.templateId, templateVersion: template.templateVersion,
    ownerId: IDS.USER_S02, sessionId: IDS.SESSION_001, mode: MODES.STUDENT_PRACTICE,
  });
  assert.equal(miss, null);
});

test('FIX4 课程发布比较含 labExerciseSnapshot；启动读 publication 绑定版本', () => {
  let state = ensureWorkspace(createBaselineFixture());
  state.draft.status = 'clean';
  state.draft.dirtyFields = [];
  state.labExercises = [];
  const basePub = publishDraft(state, { requestId: 'base-empty', classId: state.course.classId });
  assert.equal(basePub.ok, true);
  state = {
    ...state,
    publications: [...state.publications, basePub.data.publication],
    draft: basePub.data.draft,
  };
  state.labExercises = [{
    templateId: 'demo-ai-assignment', templateVersion: 1, pluginId: AI_STUDIO_MANIFEST.pluginId,
    lessonId: state.workspace.activeLessonId, courseId: state.course.id, publishedAt: 't',
  }];
  assert.equal(hasUnpublishedChanges(state), true);
  const withLab = publishDraft(state, { requestId: 'with-lab', classId: state.course.classId });
  assert.equal(withLab.ok, true);
  assert.equal(withLab.data.deduped, false);
  assert.equal((withLab.data.publication.labExerciseSnapshot || []).length, 1);

  const lab = createLabState();
  const { template } = publishAi(lab, { lessonId: state.workspace.activeLessonId, courseId: state.course.id });
  // 模拟 V1 无插件、V2 有插件
  const pubV1 = { id: 'P1', labExerciseSnapshot: [] };
  const pubV2 = {
    id: 'P2',
    labExerciseSnapshot: [{
      pluginId: template.plugin.id,
      templateId: template.templateId,
      templateVersion: template.templateVersion,
      courseId: state.course.id,
      lessonId: state.workspace.activeLessonId,
    }],
  };
  assert.equal(resolveTemplateFromPublication(lab, pubV1, template.plugin.id), null);
  const bound = resolveTemplateFromPublication(lab, pubV2, template.plugin.id);
  assert.equal(bound.templateVersion, template.templateVersion);

  // 再发 V2 模板后，旧 publication 仍解析旧版本
  saveTemplateDraft(lab, sampleAiTemplateDraft(), { courseId: state.course.id, lessonId: state.workspace.activeLessonId });
  const prep2 = ai.prepareInputs(sampleAiTemplateDraft(), { mode: 'teacher_prepared' });
  prep2.data.status = 'confirmed';
  publishTemplate(lab, {
    courseId: state.course.id,
    lessonId: state.workspace.activeLessonId,
    templateId: template.templateId,
    requestId: 'v2-tpl',
    preparation: prep2.data,
  });
  const still = resolveTemplateFromPublication(lab, pubV2, template.plugin.id);
  assert.equal(still.templateVersion, template.templateVersion);
});

test('FIX5 无模板版本拒绝启动；预览不可提交；不回退空 requirements', () => {
  const lab = createLabState();
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const bad = initializeOrResume(lab, {
    courseId: 'c', lessonId: 'l', plugin: { id: AI_STUDIO_MANIFEST.pluginId },
    actorId: 'x', owner: { type: 'user', id: 'x' }, mode: MODES.STUDENT_PRACTICE,
  });
  assert.equal(bad.ok, false);

  const { prep, template } = publishAi(lab, { lessonId: 'F5' });
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  ai.ensurePromptResult(project);
  project.results.push({
    slotId: 'selected-images', kind: 'image', assets: [{ id: 'i1' }], ingestionStatus: 'stored',
  });
  const preview = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F5', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 't', owner: { type: 'preview', id: 't' },
    mode: MODES.TEACHER_PREVIEW, initialProject: project,
  }, { requestId: 'prev' });
  assert.equal(preview.ok, true);
  saveWorkspace(lab, {
    attemptId: preview.data.attempt.attemptId, baseRevision: 1, project, requestId: 'ps',
  });
  const manif = prepareResults(lab, {
    attemptId: preview.data.attempt.attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  assert.equal(manif.ok, true);
  const sub = submitResults(lab, {
    attemptId: preview.data.attempt.attemptId,
    manifestId: manif.data.manifest.manifestId,
    actorId: 't',
    requestId: 'prev-sub',
  });
  assert.equal(sub.ok, false);
  assert.equal(sub.error.code, 'PERMISSION_DENIED');

  const missingTpl = validateResultManifest({ items: [] }, null);
  assert.equal(missingTpl.ok, false);
});

test('FIX6 成果严校：kind/数量/stored；省略 ingestion 不放行；dirty 不可固定', () => {
  const reqs = [
    { slotId: 'images', kind: 'image', required: true, minCount: 2 },
  ];
  const wrong = validateResultManifest({
    items: [{ slotId: 'images', kind: 'text', content: '', ingestionStatus: 'stored' }],
  }, reqs);
  assert.equal(wrong.ok, false);

  const omit = validateResultManifest({
    items: [{ slotId: 'images', kind: 'image', assets: [{ id: 1 }, { id: 2 }] }],
  }, reqs);
  assert.equal(omit.ok, false);
  assert.equal(omit.error.code, 'INGESTION_FAILED');

  const few = validateResultManifest({
    items: [{ slotId: 'images', kind: 'image', assets: [{ id: 1 }], ingestionStatus: 'stored' }],
  }, reqs);
  assert.equal(few.ok, false);

  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'F6' });
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F6', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'f6' });
  lab.workspaces[launched.data.workspace.workspaceId].syncStatus = 'dirty';
  const blocked = prepareResults(lab, {
    attemptId: launched.data.attempt.attemptId,
    selectedSlots: ['prompts'],
    requirements: template.submissionRequirements,
  });
  assert.equal(blocked.ok, false);
});

test('FIX7 session 策略隔离；运行入口检查；失败零作品变化', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'F7' });
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const a1 = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F7', sessionId: IDS.SESSION_001,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'f7-1' });
  const a2 = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F7', sessionId: IDS.SESSION_002,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: structuredClone(project),
  }, { requestId: 'f7-2' });
  setActivityPolicy(lab, {
    courseId: IDS.COURSE, lessonId: 'F7', sessionId: IDS.SESSION_001,
  }, { running: false });
  const blocked = startOperation(lab, {
    attemptId: a1.data.attempt.attemptId, type: 'generate_image', requestId: 'op-block', payload: {},
  });
  assert.equal(blocked.error.code, 'ACTIVITY_CLOSED');
  const ok2 = startOperation(lab, {
    attemptId: a2.data.attempt.attemptId, type: 'generate_image', requestId: 'op-ok', payload: {},
  });
  assert.equal(ok2.ok, true);

  const before = structuredClone(lab.workspaces[a2.data.workspace.workspaceId].project);
  const fail = runGuardedOperation(lab, {
    attemptId: a2.data.attempt.attemptId,
    type: 'gen',
    requestId: 'fail-zero',
    payload: {},
    factory: () => {
      lab.workspaces[a2.data.workspace.workspaceId].project.meta.broken = true;
      return { ok: false, error: { code: 'X', message: 'fail' } };
    },
  });
  assert.equal(fail.ok, false);
  assert.deepEqual(lab.workspaces[a2.data.workspace.workspaceId].project, before);
});

test('FIX8 外部事件保留 ID/seq；重复与旧序拒绝', () => {
  const lab = createLabState();
  lab.attempts['a'] = { attemptId: 'a', workspaceId: 'w' };
  const r1 = applyEventMonotonic(lab, 'a', {
    eventId: 'provider-100', seq: 100, type: 'operation.status', payload: { status: 'succeeded' },
  });
  assert.equal(r1.applied, true);
  const dup = applyEventMonotonic(lab, 'a', {
    eventId: 'provider-100', seq: 100, type: 'operation.status', payload: { status: 'succeeded' },
  });
  assert.equal(dup.applied, false);
  assert.equal(dup.reason, 'duplicate');
  const old = applyEventMonotonic(lab, 'a', {
    eventId: 'provider-90', seq: 90, type: 'operation.status', payload: { status: 'running' },
  });
  assert.equal(old.applied, false);
  assert.equal(old.reason, 'out_of_order_ignored');
  assert.equal(lab.events.a[0].eventId, 'provider-100');
  assert.equal(lab.events.a[0].providerSeq, 100);
});

test('FIX9 缺失剧本素材失败且不静默替换；自主模式不自动拆镜', () => {
  const draft = sampleAiTemplateDraft();
  draft.inputBindings = draft.inputBindings.map((b) => (
    b.slotId === 'script'
      ? { ...b, assetRef: { assetId: 'missing-real-script', version: 1 } }
      : b
  ));
  delete draft.assets['demo-script'];
  const fail = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(fail.ok, false);
  assert.equal(fail.error.code, 'ASSET_UNAVAILABLE');
  assert.equal(fail.error.location, 'script');

  const okDraft = sampleAiTemplateDraft();
  const student = ai.prepareInputs(okDraft, { mode: 'student_practice' });
  assert.equal(student.ok, true);
  assert.equal(student.data.objects.length, 0);
  assert.ok(student.data.canvasRefs.length >= 2);
  assert.ok(student.data.scriptText);
});

test('FIX11 提交前评价绑草稿；提交后可绑 submission；多返修独立', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, { lessonId: 'F11' });
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  ai.ensurePromptResult(project);
  project.results.push({
    slotId: 'selected-images', kind: 'image', assets: [{ id: 'i' }], ingestionStatus: 'stored',
  });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F11', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'f11' });
  const attemptId = launched.data.attempt.attemptId;
  saveWorkspace(lab, { attemptId, baseRevision: 1, project, requestId: 's1' });
  const gDraft = recordGuidance(lab, {
    attemptId, teacherId: 't', kind: 'revision', body: '改草稿',
    snapshot: { revision: 2, project }, requestId: 'gd',
  });
  assert.equal(lab.manifests[`snap:${gDraft.data.guidance.snapshotId}`].bindKind, 'draft');
  const manif = prepareResults(lab, {
    attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  const sub = submitResults(lab, {
    attemptId, manifestId: manif.data.manifest.manifestId, actorId: 's', requestId: 'sub',
  });
  const gSub = recordGuidance(lab, {
    attemptId, teacherId: 't', kind: 'feedback', body: '评提交',
    bindSubmissionId: sub.data.submission.submissionId, requestId: 'gs',
  });
  assert.equal(lab.manifests[`snap:${gSub.data.guidance.snapshotId}`].bindKind, 'submission');
  assert.equal(lab.manifests[`snap:${gSub.data.guidance.snapshotId}`].submissionId, sub.data.submission.submissionId);
  const g2 = recordGuidance(lab, {
    attemptId, teacherId: 't', kind: 'revision', body: '另一条',
    snapshot: { revision: 2, project }, requestId: 'g2',
  });
  assert.equal(lab.guidance[gDraft.data.guidance.guidanceId].status, 'pending_student');
  assert.equal(lab.guidance[g2.data.guidance.guidanceId].status, 'pending_student');
});

test('化学缺失素材失败', () => {
  registerPlugin(createLabState(), CHEM_DEMO_MANIFEST);
  const draft = sampleChemTemplateDraft();
  delete draft.assets['demo-chem-conditions'];
  const r = chem.prepareInputs(draft);
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'ASSET_UNAVAILABLE');
});

console.log(`plugin-fix01: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
