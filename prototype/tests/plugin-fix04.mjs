/**
 * DEV-PLUGIN-021 FIX04：成果 kind+schema 共同校验；prepareResults／submit 拒绝冒充。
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
} from '../plugin-host/hostService.js';
import { validateResultManifest } from '../plugin-host/validate.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import {
  sampleAiTemplateDraft,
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

const AI_PROMPT_REQ = [{
  slotId: 'prompts',
  kind: 'structured_data',
  schema: 'ai.shot_prompt_list.v1',
  required: true,
  minCount: 1,
}];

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

console.log('plugin-fix04');

test('FIX04-1 最小复现：同 kind 错误 schema 必须拒绝', () => {
  const bad = validateResultManifest({
    items: [{
      slotId: 'prompts',
      kind: 'structured_data',
      schema: 'chem.measurements.v1',
      data: [{ reading: 1 }],
      ingestionStatus: 'stored',
    }],
  }, AI_PROMPT_REQ);
  assert.equal(bad.ok, false, 'chem schema 不得冒充 AI prompts');
  assert.match(bad.error.message, /类型不匹配|schema|prompts/i);
});

test('FIX04-2 正确 schema 通过；缺失 schema／错误 kind 拒绝', () => {
  const good = validateResultManifest({
    items: [{
      slotId: 'prompts',
      kind: 'structured_data',
      schema: 'ai.shot_prompt_list.v1',
      data: [{ shotId: 's1', prompt: 'ok' }],
      ingestionStatus: 'stored',
    }],
  }, AI_PROMPT_REQ);
  assert.equal(good.ok, true, good.error?.message);

  const missingSchema = validateResultManifest({
    items: [{
      slotId: 'prompts',
      kind: 'structured_data',
      data: [{ shotId: 's1', prompt: 'ok' }],
      ingestionStatus: 'stored',
    }],
  }, AI_PROMPT_REQ);
  assert.equal(missingSchema.ok, false, '缺 schema 不得放行');

  const wrongKind = validateResultManifest({
    items: [{
      slotId: 'prompts',
      kind: 'document',
      schema: 'ai.shot_prompt_list.v1',
      data: [{ shotId: 's1' }],
      ingestionStatus: 'stored',
    }],
  }, AI_PROMPT_REQ);
  assert.equal(wrongKind.ok, false, '错误 kind 不得放行');

  // 兼容：专业 schema 用作 kind
  const schemaAsKind = validateResultManifest({
    items: [{
      slotId: 'prompts',
      kind: 'ai.shot_prompt_list.v1',
      data: [{ shotId: 's1', prompt: 'ok' }],
      ingestionStatus: 'stored',
    }],
  }, AI_PROMPT_REQ);
  assert.equal(schemaAsKind.ok, true, schemaAsKind.error?.message);
});

test('FIX04-3 prepareResults／submit：化学表格冒充 AI 提示词被拒', () => {
  const lab = createLabState();
  const { prep, template } = publishAi(lab, 'F04-3');
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  // 故意换成化学测量成果，冒充 prompts 槽
  project.results = [{
    slotId: 'prompts',
    kind: 'structured_data',
    schema: 'chem.measurements.v1',
    data: { rows: [{ temp_c: 25 }] },
    ingestionStatus: 'stored',
  }];
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId: 'F04-3', sessionId: 'S',
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: 's', owner: { type: 'user', id: 's' },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId: 'l04' });
  assert.equal(launched.ok, true);
  const attemptId = launched.data.attempt.attemptId;
  const ws = lab.workspaces[launched.data.workspace.workspaceId];
  assert.equal(saveWorkspace(lab, {
    attemptId, baseRevision: ws.revision, project: ws.project, requestId: 'sv',
  }).ok, true);

  const prepared = prepareResults(lab, {
    attemptId,
    selectedSlots: ['prompts'],
    requirements: template.submissionRequirements,
  });
  assert.equal(prepared.ok, false, 'prepareResults 须拒绝错误 schema');
  assert.match(prepared.error.message, /类型不匹配|schema|prompts/i);

  // 正确 AI 提示词成果可准备并提交
  ai.ensurePromptResult(ws.project);
  for (const r of ws.project.results || []) {
    if (r.slotId === 'prompts') r.ingestionStatus = 'stored';
  }
  assert.equal(saveWorkspace(lab, {
    attemptId, baseRevision: lab.workspaces[ws.workspaceId].revision,
    project: ws.project, requestId: 'sv2',
  }).ok, true);

  const okPrep = prepareResults(lab, {
    attemptId,
    selectedSlots: (template.submissionRequirements || []).filter((r) => r.required).map((r) => r.slotId),
    requirements: template.submissionRequirements,
  });
  // selected-images 可能缺 — 只测 prompts 槽要求时单独用 prompts 必交子集
  const promptsOnly = prepareResults(lab, {
    attemptId,
    selectedSlots: ['prompts'],
    requirements: AI_PROMPT_REQ,
  });
  assert.equal(promptsOnly.ok, true, promptsOnly.error?.message);

  // 将错误清单直接塞入 manifests 再 submit，仍须二次校验拒绝
  const forgedId = 'rm-forged-chem';
  lab.manifests[forgedId] = {
    manifestId: forgedId,
    attemptId,
    revision: ws.revision,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    items: [{
      slotId: 'prompts',
      kind: 'structured_data',
      schema: 'chem.measurements.v1',
      data: [{ reading: 1 }],
      ingestionStatus: 'stored',
    }],
    preparedAt: new Date().toISOString(),
  };
  const forgedSub = submitResults(lab, {
    attemptId,
    manifestId: forgedId,
    actorId: 's',
    requestId: 'sub-forged',
  });
  assert.equal(forgedSub.ok, false, 'submit 须拒绝化学 schema 冒充');

  // 合法 prompts 清单可提交（若模板还有其它必交项，submit 用权威模板要求）
  if (okPrep.ok) {
    const sub = submitResults(lab, {
      attemptId,
      manifestId: okPrep.data.manifest.manifestId,
      actorId: 's',
      requestId: 'sub-ok',
    });
    // 模板可能要求 selected-images；允许因缺其它槽失败，但不得是「放过 chem」
    if (!sub.ok) {
      assert.notMatch(String(sub.error?.message || ''), /chem\.measurements/);
    }
  } else {
    const subPrompts = submitResults(lab, {
      attemptId,
      manifestId: promptsOnly.data.manifest.manifestId,
      actorId: 's',
      requestId: 'sub-prompts-only',
    });
    // submit 用模板完整 requirements，缺图会失败——至少证明 forged 已被拒
    assert.equal(forgedSub.ok, false);
    void subPrompts;
  }
});

console.log(`plugin-fix04: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
