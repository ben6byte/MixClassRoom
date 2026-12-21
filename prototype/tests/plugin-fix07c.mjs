/**
 * DEV-PLUGIN-021 FIX07c：成果清单甄别／作业要求易读／安全媒体 URL／工作流未固定态。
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
  recordGuidance,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import { sampleAiTemplateDraft } from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  setSelectedManifestForAttempt,
  getSelectedManifestForAttempt,
} from '../plugin-host/ui/editBuffers.js';
import {
  isResultManifestRecord,
  pickResultManifestForAttempt,
  describeRequirement,
  listReadableRequirements,
  isSafeImageDataUrl,
  deriveWorkflow,
  formatVersionNote,
  gateDefaultSubmit,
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
  return { prep: prep.data, template: pub.data.template, draft };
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

function fillRequiredResults(project) {
  ai.ensurePromptResult(project);
  if (!(project.results || []).some((r) => r.slotId === 'selected-images')) {
    project.results.push({
      slotId: 'selected-images',
      kind: 'image',
      assets: [{
        id: 'img-1',
        label: '模拟出图',
        demo: true,
        sourceShotId: project.shots?.[0]?.shotId || 'shot-01',
        dataUrl: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxIiBoZWlnaHQ9IjEiLz4=',
      }],
      ingestionStatus: 'stored',
      demo: true,
    });
  }
}

console.log('plugin-fix07c (manifest pick / requirements / safe media)');

test('FIX07c-1 纯指导快照不得回退为成果清单；versionNote 无 undefined', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07c-1');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07c-1', 'S1', 'l-c1');
  const g = recordGuidance(lab, {
    attemptId: data.attempt.attemptId,
    teacherId: IDS.USER_T01,
    kind: 'feedback',
    body: '过程评价',
    requestId: 'g-c1',
  });
  assert.equal(g.ok, true);
  const snapKey = `snap:${g.data.guidance.snapshotId}`;
  assert.ok(lab.manifests[snapKey], '指导快照应存在');
  assert.equal(isResultManifestRecord(lab.manifests[snapKey], snapKey), false);
  assert.equal(pickResultManifestForAttempt(lab, data.attempt.attemptId), null);

  const note = formatVersionNote({
    workspaceRevision: 1,
    manifest: lab.manifests[snapKey],
    requiredSlots: ['prompts', 'selected-images'],
    missing: ['prompts', 'selected-images'],
  });
  assert.ok(!/undefined/.test(note), note);
  assert.match(note, /尚未固定成果清单/);

  const wf = deriveWorkflow({
    role: 'student',
    hasAttempt: true,
    syncStatus: 'clean',
    hasTouched: false,
    manifest: lab.manifests[snapKey],
    workspaceRevision: 1,
    requiredSlots: ['prompts', 'selected-images'],
    manifestItems: lab.manifests[snapKey].items || [],
  });
  assert.ok(!/undefined/.test(wf.versionNote), wf.versionNote);
  assert.ok(!wf.blockers.some((b) => /必交项缺失/.test(b)), '未固定前不应误报必交缺失');
});

test('FIX07c-2 真实旧 manifest 正向路径；选中与回退均属当前 attempt', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07c-2');
  const a = launchStudent(lab, template, prep, 'stu-A', 'F07c-2', 'S1', 'l-c2a');
  const b = launchStudent(lab, template, prep, 'stu-B', 'F07c-2', 'S1', 'l-c2b');

  function prepOne(data, tag) {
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

  const manA = prepOne(a, 'A');
  const manB = prepOne(b, 'B');
  assert.notEqual(manA.manifestId, manB.manifestId);
  assert.equal(isResultManifestRecord(manA, manA.manifestId), true);

  // 仅有指导快照时也不串
  recordGuidance(lab, {
    attemptId: a.attempt.attemptId,
    teacherId: IDS.USER_T01,
    kind: 'revision',
    body: '返修',
    requestId: 'g-c2',
  });

  assert.equal(
    pickResultManifestForAttempt(lab, a.attempt.attemptId, getSelectedManifestForAttempt(a.attempt.attemptId)).manifestId,
    manA.manifestId,
  );
  assert.equal(
    pickResultManifestForAttempt(lab, b.attempt.attemptId).manifestId,
    manB.manifestId,
  );

  // 新 attempt：旧选中不应落到新 attempt
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const anew = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F07c-2', sessionId: 'S1',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 'stu-A',
    owner: { type: 'user', id: 'stu-A' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: `l-c2-new-${Date.now()}`, explicitNew: true });
  assert.equal(anew.ok, true);
  assert.notEqual(anew.data.attempt.attemptId, a.attempt.attemptId);
  assert.equal(
    pickResultManifestForAttempt(lab, anew.data.attempt.attemptId, manA.manifestId),
    null,
    '他 attempt 的清单不得被新 attempt 选中',
  );
  assert.equal(pickResultManifestForAttempt(lab, anew.data.attempt.attemptId), null);
});

test('FIX07c-3 作业要求易读标签含 kind 与 minCount；课堂模板 brief 可用', () => {
  const { template, draft } = publishAi(createLabState(), 'F07c-3');
  assert.ok(template.brief && template.brief.length > 0);
  assert.notEqual(template.brief, draft?._unpublishedBrief || 'UNPUBLISHED');
  const reqs = listReadableRequirements(template);
  const prompts = reqs.find((r) => r.slotId === 'prompts');
  assert.equal(prompts.label, '提示词列表');
  assert.equal(prompts.kind, '结构化数据');
  assert.ok(prompts.minCount >= 1);
  assert.match(prompts.text, /提示词列表/);
  assert.match(prompts.text, /至少/);
  const images = describeRequirement({
    slotId: 'selected-images', kind: 'image', required: true, minCount: 1,
  });
  assert.equal(images.label, '选定图片');
  assert.equal(images.kind, '图片');
});

test('FIX07c-4 安全媒体 URL：仅内置演示 SVG／栅格；脚本／http／任意 SVG 拒绝', () => {
  // 任意／编码 SVG 不再放行（见 FIX07e）；栅格与拒绝规则保留
  assert.equal(
    isSafeImageDataUrl('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciLz4='),
    false,
  );
  assert.equal(isSafeImageDataUrl('data:image/png;base64,aaa'), true);
  assert.equal(isSafeImageDataUrl('https://evil.example/x.png'), false);
  assert.equal(isSafeImageDataUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeImageDataUrl('data:image/svg+xml,<svg><script>alert(1)</script></svg>'), false);
  assert.equal(isSafeImageDataUrl(''), false);
});

test('FIX07c-5 闸门拒绝伪清单；真实清单可过结构检查', () => {
  const fake = { snapshotId: 'snap-1', attemptId: 'a1', revision: 1, project: {} };
  assert.equal(gateDefaultSubmit({
    manifest: fake,
    attemptId: 'a1',
    workspaceRevision: 1,
    syncStatus: 'clean',
    requiredSlots: [],
  }).ok, false);

  const real = {
    manifestId: 'rm-1',
    attemptId: 'a1',
    revision: 1,
    items: [{ slotId: 'prompts' }],
    preparedAt: '2026-01-01',
  };
  assert.equal(isResultManifestRecord(real), true);
  assert.equal(gateDefaultSubmit({
    manifest: real,
    attemptId: 'a1',
    workspaceRevision: 1,
    syncStatus: 'clean',
    requiredSlots: ['prompts'],
  }).ok, true);
});

console.log(`plugin-fix07c: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
