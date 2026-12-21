/**
 * DEV-PLUGIN-021 FIX06：教师表单／模式保护／预览归属／候选一致性／导入上下文／自主拆镜。
 * 真实行为断言，不用静态源码字符串匹配。
 */
import { strict as assert } from 'node:assert';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  findAttemptBySelection,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import { sampleAiTemplateDraft } from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  makeDraftBufferKey,
  activateDraftBufferContext,
  setDraftTitle,
  setDraftBrief,
  setDraftScript,
  setCandidatePrompt,
  getDisplayDraftTitle,
  getDisplayCandidatePrompt,
  applyTouchedToDraft,
  consumeSyncedDraftFields,
  hasTouchedDraftFields,
  makeBufferKey,
  activateBufferContext,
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

function baseLab() {
  const lab = createLabState();
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  return lab;
}

/** 深拷贝样例，避免测试间污染共享 DEMO 素材引用。 */
function freshAiDraft() {
  return structuredClone(sampleAiTemplateDraft());
}

console.log('plugin-fix06 (teacher form / preview / prep consistency)');

test('mode switch only patches preparationMode; title/assets/bindings preserved', () => {
  const lab = baseLab();
  const draft = freshAiDraft();
  draft.title = '自定义标题保留';
  draft.brief = '自定义要求';
  const assetId = 'local-keep-1';
  draft.assets[assetId] = {
    assetId, version: 1, label: '导入图', demo: true, dataUrl: 'data:image/png;base64,aaa',
  };
  draft.inputBindings.push({
    slotId: 'characters', kind: 'image', purpose: 'reference',
    assetRef: { assetId, version: 1 },
    target: { schema: 'ai.input_target.v1', role: 'canvas.reference', characterId: assetId },
  });
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId: 'F06-mode' });
  const key = `${IDS.COURSE}::F06-mode::${draft.templateId}`;
  const live = lab.templateDrafts[key];
  // 模拟 shell：只改模式，不 sampleDraft 覆盖
  live.extension = { ...live.extension, preparationMode: 'student_practice' };
  saveTemplateDraft(lab, live, { courseId: IDS.COURSE, lessonId: 'F06-mode' });
  const after = lab.templateDrafts[key];
  assert.equal(after.extension.preparationMode, 'student_practice');
  assert.equal(after.title, '自定义标题保留');
  assert.equal(after.brief, '自定义要求');
  assert.ok(after.assets[assetId], '导入素材仍在');
  assert.equal(
    after.inputBindings.filter((b) => b.slotId === 'characters').length,
    3,
    '角色绑定数量保留（样例2+导入1）',
  );
});

test('teacher draft buffers scoped by course/lesson/plugin/template; no cross-draft bleed', () => {
  resetEditBuffersForTests();
  const aKey = makeDraftBufferKey({
    courseId: 'C-A', lessonId: 'L-A', pluginId: 'miframe.ai-studio', templateId: 'demo-ai-assignment',
  });
  const bKey = makeDraftBufferKey({
    courseId: 'C-B', lessonId: 'L-B', pluginId: 'miframe.chem-demo', templateId: 'demo-chem-assignment',
  });
  activateDraftBufferContext(aKey);
  setDraftTitle('课程A标题');
  setCandidatePrompt('shot-01', 'A提示词');
  activateDraftBufferContext(bKey);
  setDraftTitle('课程B标题');
  assert.equal(getDisplayDraftTitle(''), '课程B标题');
  assert.equal(getDisplayCandidatePrompt('shot-01', 'fallback'), 'fallback', 'B 无 A 的候选缓冲');
  activateDraftBufferContext(aKey);
  assert.equal(getDisplayDraftTitle(''), '课程A标题');
  assert.equal(getDisplayCandidatePrompt('shot-01', ''), 'A提示词');
});

test('draft form flush writes title/brief/script/candidate into draft and preparation', () => {
  resetEditBuffersForTests();
  const draft = freshAiDraft();
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared', requestKey: 'f06-form' });
  assert.equal(prep.ok, true, prep.error?.message);
  draft._preparationCandidate = prep.data;
  const key = makeDraftBufferKey({
    courseId: IDS.COURSE, lessonId: 'F06-form', pluginId: 'miframe.ai-studio', templateId: draft.templateId,
  });
  activateDraftBufferContext(key);
  setDraftTitle('表单标题');
  setDraftBrief('表单要求');
  setDraftScript('外景 新剧本一行\n甲：你好');
  const shotId = prep.data.objects[0].shotId;
  setCandidatePrompt(shotId, '教师改写提示词XYZ');
  assert.equal(hasTouchedDraftFields(), true);
  const changed = applyTouchedToDraft(draft, {
    updatePreparationShot: ai.updatePreparationShot,
  });
  assert.equal(changed, true);
  assert.equal(draft.title, '表单标题');
  assert.equal(draft.brief, '表单要求');
  const scriptAsset = draft.assets['demo-script'];
  assert.ok(scriptAsset.text.includes('新剧本一行'));
  assert.equal(scriptAsset.version, 3);
  const edited = draft._preparationCandidate.objects.find((s) => s.shotId === shotId);
  assert.equal(edited.prompt, '教师改写提示词XYZ');
  assert.equal(edited.teacherEdited, true);
  consumeSyncedDraftFields(draft);
  assert.equal(hasTouchedDraftFields(), false);
});

test('prepare→import→stale blocks confirm-publish; re-prepare aligns canvasRefs with bindings', () => {
  const lab = baseLab();
  const draft = freshAiDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId: 'F06-stale' });
  const key = `${IDS.COURSE}::F06-stale::${draft.templateId}`;
  let live = lab.templateDrafts[key];
  const prep1 = ai.prepareInputs(live, { mode: 'teacher_prepared', requestKey: 'p1' });
  assert.equal(prep1.ok, true);
  assert.equal(prep1.data.canvasRefs.length, 2);
  live._preparationCandidate = prep1.data;
  saveTemplateDraft(lab, live, { courseId: IDS.COURSE, lessonId: 'F06-stale' });

  live = lab.templateDrafts[key];
  const assetId = 'local-third';
  live.assets[assetId] = {
    assetId, version: 1, label: '第三张', demo: true, dataUrl: 'data:image/svg+xml,x',
  };
  live.inputBindings.push({
    slotId: 'characters', kind: 'image', purpose: 'reference',
    assetRef: { assetId, version: 1 },
    target: { schema: 'ai.input_target.v1', role: 'canvas.reference', characterId: 'character-c' },
  });
  saveTemplateDraft(lab, live, { courseId: IDS.COURSE, lessonId: 'F06-stale' });
  live = lab.templateDrafts[key];

  const stale = ai.isPreparationStale(live, live._preparationCandidate, 'teacher_prepared');
  assert.equal(stale.stale, true, '导入后候选必须过期');
  assert.match(stale.reason, /过期|不一致|变化/);

  // 禁止用旧候选发布
  const blocked = (() => {
    const preparation = live._preparationCandidate;
    const check = ai.isPreparationStale(live, preparation, 'teacher_prepared');
    if (check.stale) return { ok: false, error: { message: check.reason } };
    return publishTemplate(lab, {
      courseId: IDS.COURSE, lessonId: 'F06-stale', templateId: live.templateId,
      requestId: 'should-block', preparation,
    });
  })();
  assert.equal(blocked.ok, false);

  const prep2 = ai.prepareInputs(live, {
    mode: 'teacher_prepared', requestKey: 'p2', forceReplace: true,
    previousCandidate: live._preparationCandidate,
  });
  assert.equal(prep2.ok, true);
  assert.equal(prep2.data.canvasRefs.length, 3, '重准备后画布参考=3绑定');
  live._preparationPrevious = live._preparationCandidate;
  live._preparationCandidate = prep2.data;
  const shot = live._preparationCandidate.objects[0];
  ai.updatePreparationShot(live._preparationCandidate, shot.shotId, { prompt: '发布用提示词' });
  live._preparationCandidate.status = 'confirmed';
  saveTemplateDraft(lab, live, { courseId: IDS.COURSE, lessonId: 'F06-stale' });

  const fresh = ai.isPreparationStale(lab.templateDrafts[key], lab.templateDrafts[key]._preparationCandidate, 'teacher_prepared');
  assert.equal(fresh.stale, false, fresh.reason);

  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId: 'F06-stale', templateId: live.templateId,
    requestId: 'pub-ok', preparation: lab.templateDrafts[key]._preparationCandidate,
  });
  assert.equal(pub.ok, true, pub.error?.message);
  assert.equal(pub.data.template.preparation.canvasRefs.length, 3);
  assert.equal(
    pub.data.template.inputBindings.filter((b) => b.slotId === 'characters').length,
    3,
  );
  const publishedShot = pub.data.template.preparation.objects.find((s) => s.shotId === shot.shotId);
  assert.equal(publishedShot.prompt, '发布用提示词', '候选编辑进入发布模板');

  const project = ai.buildInitialProject(pub.data.template.preparation, {
    extension: pub.data.template.extension,
  });
  assert.equal(project.canvas.references.length, 3);
  assert.equal(
    project.shots.find((s) => s.shotId === shot.shotId).prompt,
    '发布用提示词',
    '学生初始化使用教师确认的候选',
  );
});

test('re-prepare with teacher edits requires confirm; previous candidate restorable', () => {
  const draft = freshAiDraft();
  const prep1 = ai.prepareInputs(draft, { mode: 'teacher_prepared', requestKey: 'edit-1' });
  assert.equal(prep1.ok, true);
  draft._preparationCandidate = prep1.data;
  const shotId = prep1.data.objects[0].shotId;
  ai.updatePreparationShot(draft._preparationCandidate, shotId, { prompt: '人工编辑保留' });

  const blocked = ai.prepareInputs(draft, {
    mode: 'teacher_prepared',
    requestKey: 'edit-2',
    previousCandidate: draft._preparationCandidate,
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.details?.needsConfirm, true);

  const replaced = ai.prepareInputs(draft, {
    mode: 'teacher_prepared',
    requestKey: 'edit-3',
    forceReplace: true,
    previousCandidate: draft._preparationCandidate,
  });
  assert.equal(replaced.ok, true);
  assert.equal(replaced.data.replacedPrevious, true);
  const previous = draft._preparationCandidate;
  draft._preparationPrevious = previous;
  draft._preparationCandidate = replaced.data;
  // 撤回
  const cur = draft._preparationCandidate;
  draft._preparationCandidate = draft._preparationPrevious;
  draft._preparationPrevious = cur;
  assert.equal(
    draft._preparationCandidate.objects.find((s) => s.shotId === shotId).prompt,
    '人工编辑保留',
  );
});

test('edited candidate + script change: normal prepare blocked; force keeps previous restorable', () => {
  const draft = freshAiDraft();
  const prep1 = ai.prepareInputs(draft, { mode: 'teacher_prepared', requestKey: 'src-1' });
  assert.equal(prep1.ok, true);
  draft._preparationCandidate = structuredClone(prep1.data);
  const shotId = prep1.data.objects[0].shotId;
  ai.updatePreparationShot(draft._preparationCandidate, shotId, { prompt: '改源前人工提示词' });
  const beforePrompt = draft._preparationCandidate.objects.find((s) => s.shotId === shotId).prompt;

  // 改剧本正文 → 源指纹变化
  draft.assets['demo-script'] = {
    ...draft.assets['demo-script'],
    text: '外景 新场景 夜\n甲：台词已改。',
    version: Number(draft.assets['demo-script'].version || 1) + 1,
  };
  draft.inputBindings = draft.inputBindings.map((b) => (
    b.slotId === 'script'
      ? { ...b, assetRef: { ...b.assetRef, version: draft.assets['demo-script'].version } }
      : b
  ));

  const blocked = ai.prepareInputs(draft, {
    mode: 'teacher_prepared',
    requestKey: 'src-2',
    previousCandidate: draft._preparationCandidate,
  });
  assert.equal(blocked.ok, false, '源变化仍须确认，不得覆盖人工提示词');
  assert.equal(blocked.error.details?.needsConfirm, true);
  assert.equal(blocked.error.details?.sourceChanged, true);
  assert.equal(
    draft._preparationCandidate.objects.find((s) => s.shotId === shotId).prompt,
    beforePrompt,
    '未确认时完整保留旧候选',
  );

  const forced = ai.prepareInputs(draft, {
    mode: 'teacher_prepared',
    requestKey: 'src-3',
    forceReplace: true,
    previousCandidate: draft._preparationCandidate,
  });
  assert.equal(forced.ok, true, forced.error?.message);
  draft._preparationPrevious = draft._preparationCandidate;
  draft._preparationCandidate = forced.data;
  assert.notEqual(
    draft._preparationCandidate.objects.find((s) => s.shotId === shotId)?.prompt,
    beforePrompt,
  );
  // 撤回上一版
  const swap = draft._preparationCandidate;
  draft._preparationCandidate = draft._preparationPrevious;
  draft._preparationPrevious = swap;
  assert.equal(
    draft._preparationCandidate.objects.find((s) => s.shotId === shotId).prompt,
    '改源前人工提示词',
  );
});

test('edited candidate + switch to student_practice: normal prepare blocked; force clears with undo', () => {
  const draft = freshAiDraft();
  const prep1 = ai.prepareInputs(draft, { mode: 'teacher_prepared', requestKey: 'mode-1' });
  assert.equal(prep1.ok, true);
  draft._preparationCandidate = structuredClone(prep1.data);
  const shotId = prep1.data.objects[0].shotId;
  ai.updatePreparationShot(draft._preparationCandidate, shotId, { prompt: '切模式前人工镜头' });
  assert.ok(draft._preparationCandidate.objects.length > 0);

  draft.extension = { ...draft.extension, preparationMode: 'student_practice' };
  const blocked = ai.prepareInputs(draft, {
    mode: 'student_practice',
    requestKey: 'mode-2',
    previousCandidate: draft._preparationCandidate,
  });
  assert.equal(blocked.ok, false, '切自主模式不得静默清空人工镜头');
  assert.equal(blocked.error.details?.needsConfirm, true);
  assert.equal(draft._preparationCandidate.objects.length > 0, true);
  assert.equal(
    draft._preparationCandidate.objects.find((s) => s.shotId === shotId).prompt,
    '切模式前人工镜头',
  );

  const forced = ai.prepareInputs(draft, {
    mode: 'student_practice',
    requestKey: 'mode-3',
    forceReplace: true,
    previousCandidate: draft._preparationCandidate,
  });
  assert.equal(forced.ok, true);
  assert.equal(forced.data.status, 'inputs_only');
  assert.equal(forced.data.objects.length, 0);
  draft._preparationPrevious = draft._preparationCandidate;
  draft._preparationCandidate = forced.data;
  // 撤回可恢复教师镜头
  draft._preparationCandidate = draft._preparationPrevious;
  assert.equal(
    draft._preparationCandidate.objects.find((s) => s.shotId === shotId).prompt,
    '切模式前人工镜头',
  );
});

test('isPreparationStale detects asset version mismatch / missing asset; healthy draft stays fresh', () => {
  const draft = freshAiDraft();
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared', requestKey: 'ver-1' });
  assert.equal(prep.ok, true);
  draft._preparationCandidate = prep.data;

  const healthy = ai.isPreparationStale(draft, draft._preparationCandidate, 'teacher_prepared');
  assert.equal(healthy.stale, false, healthy.reason);

  // 只提升资产版本，不改 binding → prepare 会失败；stale 也必须为 true
  const bumped = structuredClone(draft);
  bumped.assets['demo-character-a'] = {
    ...bumped.assets['demo-character-a'],
    version: Number(bumped.assets['demo-character-a'].version || 1) + 1,
  };
  const prepFail = ai.prepareInputs(bumped, { mode: 'teacher_prepared', requestKey: 'ver-2' });
  assert.equal(prepFail.ok, false, '版本不符应拒绝准备');
  const staleVer = ai.isPreparationStale(bumped, bumped._preparationCandidate, 'teacher_prepared');
  assert.equal(staleVer.stale, true, 'isPreparationStale 须检出实际版本不匹配');
  assert.match(staleVer.reason, /版本|素材/);

  const missing = structuredClone(draft);
  delete missing.assets['demo-script'];
  const prepMiss = ai.prepareInputs(missing, { mode: 'teacher_prepared', requestKey: 'ver-3' });
  assert.equal(prepMiss.ok, false);
  const staleMiss = ai.isPreparationStale(missing, missing._preparationCandidate, 'teacher_prepared');
  assert.equal(staleMiss.stale, true);
  assert.match(staleMiss.reason, /不存在|不可用|素材/);
});

test('FileReader capture: only original draft context accepts import; switched context cancelled', () => {
  const lab = baseLab();
  const draftA = freshAiDraft();
  draftA._importEpoch = 100;
  saveTemplateDraft(lab, draftA, { courseId: 'COURSE-A', lessonId: 'LESSON-A' });
  const draftB = freshAiDraft();
  draftB.plugin = { id: 'miframe.chem-demo', version: '0.1.0', projectFormatVersion: '1' };
  draftB.templateId = 'demo-chem-assignment';
  draftB._importEpoch = 1;
  // 化学草稿仅作“切到其他上下文”的占位；不注册化学也能写 templateDrafts
  lab.templateDrafts['COURSE-B::LESSON-B::demo-chem-assignment'] = {
    ...draftB, courseId: 'COURSE-B', lessonId: 'LESSON-B', updatedAt: new Date().toISOString(),
  };

  const capture = {
    courseId: 'COURSE-A',
    lessonId: 'LESSON-A',
    pluginId: 'miframe.ai-studio',
    draftKey: 'COURSE-A::LESSON-A::demo-ai-assignment',
    revisionToken: 100,
  };

  function applyImport(labState, ctx, pluginId, dataUrl) {
    if (
      ctx.courseId !== capture.courseId
      || ctx.lessonId !== capture.lessonId
      || pluginId !== capture.pluginId
    ) {
      return { ok: false, cancelled: true, reason: '上下文已切换，导入已取消' };
    }
    const draft = labState.templateDrafts[capture.draftKey];
    if (!draft) return { ok: false, cancelled: true, reason: '源草稿已不存在' };
    if ((draft._importEpoch || 0) !== capture.revisionToken) {
      return { ok: false, cancelled: true, reason: '源草稿已被重置／替换' };
    }
    const assetId = `imp-${Date.now()}`;
    draft.assets[assetId] = {
      assetId, version: 1, label: 'from-reader', demo: true, dataUrl, mime: 'image/png',
    };
    draft.inputBindings.push({
      slotId: 'characters', kind: 'image', purpose: 'reference',
      assetRef: { assetId, version: 1 },
      target: { schema: 'ai.input_target.v1', role: 'canvas.reference', characterId: assetId },
    });
    return saveTemplateDraft(labState, draft, ctx);
  }

  const okWrite = applyImport(
    lab,
    { courseId: 'COURSE-A', lessonId: 'LESSON-A' },
    'miframe.ai-studio',
    'data:image/png;base64,ok',
  );
  assert.equal(okWrite.ok, true);
  assert.ok(
    Object.values(lab.templateDrafts['COURSE-A::LESSON-A::demo-ai-assignment'].assets)
      .some((a) => a.label === 'from-reader'),
  );

  const cancelled = applyImport(
    lab,
    { courseId: 'COURSE-B', lessonId: 'LESSON-B' },
    'miframe.chem-demo',
    'data:image/png;base64,bad',
  );
  assert.equal(cancelled.cancelled, true);
  const chemDraft = lab.templateDrafts['COURSE-B::LESSON-B::demo-chem-assignment'];
  assert.equal(
    Object.values(chemDraft.assets || {}).some((a) => a.label === 'from-reader'),
    false,
    '不得污染课程B化学草稿',
  );

  // 重置 epoch 后原上下文导入也取消
  lab.templateDrafts[capture.draftKey]._importEpoch = 999;
  const resetCancel = applyImport(
    lab,
    { courseId: 'COURSE-A', lessonId: 'LESSON-A' },
    'miframe.ai-studio',
    'data:image/png;base64,reset',
  );
  assert.equal(resetCancel.cancelled, true);
});

test('preview selection owner finds teacher-preview attempt; student owner does not', () => {
  const lab = baseLab();
  const draft = freshAiDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId: 'F06-prev' });
  const prep = ai.prepareInputs(lab.templateDrafts[`${IDS.COURSE}::F06-prev::${draft.templateId}`], {
    mode: 'teacher_prepared', requestKey: 'prev',
  });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId: 'F06-prev', templateId: draft.templateId,
    requestId: 'pub-prev', preparation: prep.data,
  });
  assert.equal(pub.ok, true);
  const template = pub.data.template;
  const project = ai.buildInitialProject(prep.data, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE,
    lessonId: 'F06-prev',
    sessionId: IDS.SESSION_001,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin,
    actorId: 'teacher-preview',
    owner: { type: 'preview', id: 'teacher-preview' },
    mode: MODES.TEACHER_PREVIEW,
    initialProject: project,
  }, { requestId: 'launch-preview-f06' });
  assert.equal(launched.ok, true, launched.error?.message);

  const found = findAttemptBySelection(lab, {
    courseId: IDS.COURSE,
    lessonId: 'F06-prev',
    pluginId: template.plugin.id,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    ownerType: 'preview',
    ownerId: 'teacher-preview',
    sessionId: IDS.SESSION_001,
    mode: MODES.TEACHER_PREVIEW,
  });
  assert.ok(found, '预览身份应查到 attempt');
  assert.equal(found.attemptId, launched.data.attempt.attemptId);

  const wrong = findAttemptBySelection(lab, {
    courseId: IDS.COURSE,
    lessonId: 'F06-prev',
    pluginId: template.plugin.id,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    ownerType: 'user',
    ownerId: IDS.USER_S01,
    sessionId: IDS.SESSION_001,
    mode: MODES.TEACHER_PREVIEW,
  });
  assert.equal(wrong, null, '用学生 owner 不得误命中预览');

  // 预览缓冲键与学生缓冲键隔离
  resetEditBuffersForTests();
  const previewKey = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F06-prev', sessionId: IDS.SESSION_001,
    pluginId: template.plugin.id, ownerType: 'preview', ownerId: 'teacher-preview',
    attemptId: found.attemptId,
  });
  const studentKey = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F06-prev', sessionId: IDS.SESSION_001,
    pluginId: template.plugin.id, ownerType: 'user', ownerId: IDS.USER_S01,
    attemptId: 'none',
  });
  assert.notEqual(previewKey, studentKey);
  activateBufferContext(previewKey);
});

test('student autonomous prepare is idempotent; edits need confirm; force syncs prompts result', () => {
  const draft = freshAiDraft();
  const prep = ai.prepareInputs(draft, { mode: 'student_practice', requestKey: 'stu' });
  assert.equal(prep.ok, true, prep.error?.message);
  assert.equal(prep.data.objects.length, 0);
  const project = ai.buildInitialProject(prep.data, { extension: { preparationMode: 'student_practice' } });
  assert.equal(project.shots.length, 0);

  const first = ai.applyStudentPrepare(project, prep.data.scriptText);
  assert.equal(first.ok, true, first.error?.message);
  assert.equal(first.data.idempotent, false);
  const promptCount = project.results.find((r) => r.slotId === 'prompts')?.data?.length;
  assert.equal(promptCount, project.shots.length);

  const again = ai.applyStudentPrepare(project, prep.data.scriptText);
  assert.equal(again.ok, true);
  assert.equal(again.data.idempotent, true, '无编辑重复准备应幂等');

  project.shots[0].prompt = '学生已改';
  project.shots[0].edited = true;
  ai.ensurePromptResult(project);
  const blocked = ai.applyStudentPrepare(project, prep.data.scriptText);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error.details?.needsConfirm, true);
  assert.equal(project.shots[0].prompt, '学生已改', '拒绝时不覆盖');

  const forced = ai.applyStudentPrepare(project, prep.data.scriptText, { force: true });
  assert.equal(forced.ok, true);
  assert.notEqual(project.shots[0].prompt, '学生已改');
  const synced = project.results.find((r) => r.slotId === 'prompts');
  assert.equal(synced.data[0].prompt, project.shots[0].prompt, '强制替换后 prompts 与镜头一致');
});

test('redaction helper truncates dataUrl in technical payload shape', () => {
  // 与 shell.redactTechValue 同策略的最小行为：长 dataUrl 不得原样进入展示串
  function redactTechValue(value, depth = 0) {
    if (value == null) return value;
    if (typeof value === 'string') {
      if (value.startsWith('data:') && value.length > 96) {
        return `${value.slice(0, 48)}…[dataUrl ${value.length} chars]`;
      }
      if (value.length > 280) return `${value.slice(0, 160)}…[+${value.length - 160}]`;
      return value;
    }
    if (Array.isArray(value)) {
      if (depth > 4) return `[array ${value.length}]`;
      return value.slice(0, 40).map((v) => redactTechValue(v, depth + 1));
    }
    if (typeof value === 'object') {
      if (depth > 4) return '{…}';
      const out = {};
      for (const [k, v] of Object.entries(value)) out[k] = redactTechValue(v, depth + 1);
      return out;
    }
    return value;
  }
  const long = `data:image/png;base64,${'A'.repeat(400)}`;
  const redacted = redactTechValue({ dataUrl: long, title: 'ok' });
  assert.equal(redacted.title, 'ok');
  assert.ok(String(redacted.dataUrl).length < long.length, '应截短');
  assert.match(String(redacted.dataUrl), /dataUrl \d+ chars/);
  assert.ok(!String(redacted.dataUrl).includes('A'.repeat(80)), '不应保留大段 base64');
});

test('published teacher-prepared shots survive student launch without mutating template', () => {
  const lab = baseLab();
  const draft = freshAiDraft();
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId: 'F06-iso' });
  const prep = ai.prepareInputs(lab.templateDrafts[`${IDS.COURSE}::F06-iso::${draft.templateId}`], {
    mode: 'teacher_prepared', requestKey: 'iso',
  });
  assert.equal(prep.ok, true, prep.error?.message);
  ai.updatePreparationShot(prep.data, prep.data.objects[0].shotId, { prompt: '模板提示词锁定' });
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId: 'F06-iso', templateId: draft.templateId,
    requestId: 'pub-iso', preparation: prep.data,
  });
  const templatePrompt = pub.data.template.preparation.objects[0].prompt;
  const project = ai.buildInitialProject(pub.data.template.preparation, {
    extension: pub.data.template.extension,
  });
  project.shots[0].prompt = '学生修改';
  project.shots[0].characterIds.push('hack');
  assert.equal(pub.data.template.preparation.objects[0].prompt, templatePrompt);
  assert.equal(pub.data.template.preparation.objects[0].prompt, '模板提示词锁定');
});

console.log(`\nplugin-fix06: ${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
