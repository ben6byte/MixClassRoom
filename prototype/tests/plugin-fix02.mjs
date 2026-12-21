/**
 * DEV-PLUGIN-021 FIX02：合同与实际 adapter→host 调用链回归。
 */
import { strict as assert } from 'node:assert';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
  recordGuidance,
  runGuardedOperation,
  startOperation,
  applyEventMonotonic,
  normalizeOperationResult,
} from '../plugin-host/hostService.js';
import { validateAssignment } from '../plugin-host/validate.js';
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

function publishAi(lab, lessonId = 'F02-L') {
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
  return { draft, prep: prep.data, template: pub.data.template };
}

console.log('plugin-fix02');

test('FIX02-1 失败生成经 host 保留 failed/unknown/可恢复媒体；成功带 sourceRevision；保存不重标', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, 'F02-1');
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F02-1', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'l1' });
  const attemptId = launched.data.attempt.attemptId;
  const ws = lab.workspaces[launched.data.workspace.workspaceId];

  const fail = runGuardedOperation(lab, {
    attemptId,
    type: 'generate_image',
    requestId: 'gen-fail',
    payload: { shotId: 'shot-01', failKeepMedia: true },
    keepProjectOnSoftFail: true,
    factory: () => ai.simulateGenerate(ws.project, {
      shotId: 'shot-01', failKeepMedia: true, baseRevision: ws.revision,
    }),
  });
  assert.equal(fail.ok, true);
  assert.equal(fail.data.operation.status, 'failed');
  assert.equal(fail.data.operation.execution.state, 'failed');
  assert.equal(fail.data.operation.billing.state, 'unknown');
  assert.ok(fail.data.operation.media.available.length >= 1);
  assert.equal(fail.data.operation.media.available[0].sourceRevision, ws.revision);
  assert.ok(ws.project.generationHistory.some((h) => h.status === 'failed'));

  const okGen = runGuardedOperation(lab, {
    attemptId,
    type: 'generate_image',
    requestId: 'gen-ok',
    payload: { shotId: 'shot-01' },
    factory: () => ai.simulateGenerate(ws.project, {
      shotId: 'shot-01', baseRevision: ws.revision,
    }),
  });
  assert.equal(okGen.ok, true);
  assert.equal(okGen.data.operation.status, 'succeeded');
  const mediaId = okGen.data.operation.media.available[0].id;
  assert.equal(okGen.data.operation.media.available[0].sourceRevision, 1);
  const frozenRev = okGen.data.operation.media.available[0].sourceRevision;

  // 提升 revision 后再保存，不得重标旧媒体来源
  ws.revision = 5;
  const asset = ws.project.results.find((r) => r.slotId === 'selected-images').assets.find((a) => a.id === mediaId);
  assert.equal(asset.sourceRevision, frozenRev);
  saveWorkspace(lab, {
    attemptId, baseRevision: 5, project: ws.project, requestId: 'save-keep-rev',
  });
  const again = lab.workspaces[ws.workspaceId].project.results
    .find((r) => r.slotId === 'selected-images').assets.find((a) => a.id === mediaId);
  assert.equal(again.sourceRevision, frozenRev);

  const norm = normalizeOperationResult({
    ok: true,
    data: { history: { status: 'failed', billing: 'unknown', mediaRecoverable: [{ id: 'h' }] } },
  });
  assert.equal(norm.status, 'failed');
  assert.equal(norm.billing.state, 'unknown');
  assert.equal(norm.media.available[0].id, 'h');
});

test('FIX02-2 未知 kind／错误 schema／缺必需输入均拒绝发布', () => {
  const chem = validateAssignment(CHEM_DEMO_MANIFEST, {
    ...sampleChemTemplateDraft(),
    submissionRequirements: [{ slotId: 'x', kind: 'audio', required: true }],
  });
  assert.equal(chem.ok, false);

  const wrongSchema = validateAssignment(AI_STUDIO_MANIFEST, {
    ...sampleAiTemplateDraft(),
    submissionRequirements: [{
      slotId: 'prompts', kind: 'structured_data', schema: 'chem.measurements.v1', required: true, minCount: 1,
    }],
  });
  assert.equal(wrongSchema.ok, false);

  const noBind = validateAssignment(AI_STUDIO_MANIFEST, {
    ...sampleAiTemplateDraft(),
    inputBindings: [],
  });
  assert.equal(noBind.ok, false);
  assert.ok(noBind.error.details?.issues?.some((i) => i.location === 'script')
    || String(noBind.error.message).includes('不兼容'));
});

test('FIX02-3 插件不一致拒绝启动；观察／评阅不可保存或运行', () => {
  const lab = createLabState();
  registerPlugin(lab, CHEM_DEMO_MANIFEST);
  const { prep, template } = publishAi(lab, 'F02-3');
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const mismatch = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F02-3', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: { id: CHEM_DEMO_MANIFEST.pluginId, version: '0.1.0' },
    actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'mm' });
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.error.code, 'CAPABILITY_MISMATCH');

  const observe = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F02-3', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 't', owner: { type: 'user', id: 'obs' },
    mode: MODES.TEACHER_OBSERVE, initialProject: project,
  }, { requestId: 'obs' });
  assert.equal(observe.ok, true);
  const saveDenied = saveWorkspace(lab, {
    attemptId: observe.data.attempt.attemptId,
    baseRevision: 1,
    project: { hacked: true },
    requestId: 'obs-save',
  });
  assert.equal(saveDenied.ok, false);
  assert.equal(saveDenied.error.code, 'PERMISSION_DENIED');
  assert.equal(lab.workspaces[observe.data.workspace.workspaceId].project.hacked, undefined);

  const review = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F02-3', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 't', owner: { type: 'user', id: 'rev' },
    mode: MODES.TEACHER_REVIEW, initialProject: project,
  }, { requestId: 'rev' });
  const runDenied = startOperation(lab, {
    attemptId: review.data.attempt.attemptId, type: 'generate_image', requestId: 'rev-op', payload: {},
  });
  assert.equal(runDenied.ok, false);
  assert.equal(runDenied.error.code, 'PERMISSION_DENIED');
});

test('FIX02-4 化学按绑定解析自定义条件；AI 缺资产失败；NaN 运行零变化', () => {
  const draft = sampleChemTemplateDraft();
  draft.assets['custom-cond'] = {
    assetId: 'custom-cond', version: 1, data: { temp_c: 75, conc_m: 0.2 },
  };
  draft.inputBindings = draft.inputBindings.map((b) => (
    b.slotId === 'conditions'
      ? { ...b, assetRef: { assetId: 'custom-cond', version: 1 } }
      : b
  ));
  const prep = chem.prepareInputs(draft);
  assert.equal(prep.ok, true);
  const cond = prep.data.objects.find((o) => o.type === 'conditions').data;
  assert.equal(cond.temp_c, 75);
  assert.equal(cond.conc_m, 0.2);

  const aiDraft = sampleAiTemplateDraft();
  delete aiDraft.assets['demo-script'];
  const miss = ai.prepareInputs(aiDraft, { mode: 'teacher_prepared' });
  assert.equal(miss.ok, false);
  assert.equal(miss.error.code, 'ASSET_UNAVAILABLE');

  const project = chem.buildInitialProject(prep.data, { extension: draft.extension });
  project.conditions.temp_c = 'abc';
  const before = structuredClone(project);
  const bad = chem.runSimulation(project);
  assert.equal(bad.ok, false);
  assert.deepEqual(project.table.rows, before.table.rows);
  assert.equal(project.runs.length, before.runs.length);
});

test('FIX02-5 guidance／save 完整幂等指纹：snapshot 与 offline 变化冲突', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, 'F02-5');
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F02-5', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'l5' });
  const attemptId = launched.data.attempt.attemptId;

  const g1 = recordGuidance(lab, {
    attemptId, teacherId: 't', kind: 'feedback', body: '评',
    anchor: { attemptId, stage: 'work', objectType: 'shot', objectId: 'shot-01', revision: 1 },
    snapshot: { revision: 1, project: { a: 1 } },
    requestId: 'same-g',
  });
  assert.equal(g1.ok, true);
  const g2 = recordGuidance(lab, {
    attemptId, teacherId: 't', kind: 'feedback', body: '评',
    anchor: { attemptId, stage: 'work', objectType: 'shot', objectId: 'shot-01', revision: 1 },
    snapshot: { revision: 2, project: { a: 2 } },
    requestId: 'same-g',
  });
  assert.equal(g2.ok, false);
  assert.equal(g2.error.code, 'IDEMPOTENCY_CONFLICT');

  const off = saveWorkspace(lab, {
    attemptId, baseRevision: 1, project, requestId: 'save-off', offline: true,
  });
  assert.equal(off.ok, true);
  assert.equal(off.data.offline, true);
  const online = saveWorkspace(lab, {
    attemptId, baseRevision: 1, project, requestId: 'save-off', offline: false,
  });
  assert.equal(online.ok, false);
  assert.equal(online.error.code, 'IDEMPOTENCY_CONFLICT');

  const same = saveWorkspace(lab, {
    attemptId, baseRevision: 1, project, requestId: 'save-off', offline: true,
  });
  assert.equal(same.data.deduped, true);
});

test('FIX02-6 事件按 operation 流排序：独立 op 不互相阻塞', () => {
  const lab = createLabState();
  lab.attempts.a = { attemptId: 'a' };
  assert.equal(applyEventMonotonic(lab, 'a', {
    eventId: 'provider-100', seq: 100, operationId: 'op-a',
    type: 'operation.status', payload: { status: 'succeeded' },
  }).applied, true);
  assert.equal(applyEventMonotonic(lab, 'a', {
    eventId: 'provider-1b', seq: 1, operationId: 'op-b',
    type: 'operation.status', payload: { status: 'running' },
  }).applied, true);
  assert.equal(applyEventMonotonic(lab, 'a', {
    eventId: 'provider-100', seq: 100, operationId: 'op-a',
    type: 'operation.status', payload: { status: 'succeeded' },
  }).applied, false);
  assert.equal(applyEventMonotonic(lab, 'a', {
    eventId: 'provider-90', seq: 90, operationId: 'op-a',
    type: 'operation.status', payload: { status: 'running' },
  }).applied, false);
});

console.log(`plugin-fix02: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
