/**
 * DEV-PLUGIN-021：合同校验与能力拒绝（行为测试）。
 */
import { strict as assert } from 'node:assert';
import { validateManifest, validateAssignment } from '../plugin-host/validate.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import { CHEM_DEMO_MANIFEST } from '../plugins/chem-demo/manifest.js';
import {
  sampleAiTemplateDraft,
  sampleChemTemplateDraft,
  sampleChemInvalidVideoRequirement,
} from '../plugin-host/samples.js';
import { PROTOCOL_VERSION, CONTRACT_SHAPES } from '../plugin-host/contract.js';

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
    console.error(`    ${e.message}`);
  }
}

console.log('plugin-contract');

test('两插件清单均通过核心能力校验且声明同一协议', () => {
  const a = validateManifest(AI_STUDIO_MANIFEST);
  const c = validateManifest(CHEM_DEMO_MANIFEST);
  assert.equal(a.ok, true);
  assert.equal(c.ok, true);
  assert.ok(AI_STUDIO_MANIFEST.protocolRange.includes(PROTOCOL_VERSION));
  assert.ok(CHEM_DEMO_MANIFEST.protocolRange.includes(PROTOCOL_VERSION));
  assert.ok(CONTRACT_SHAPES.PluginManifest.length >= 8);
});

test('AI 样例任务可发布；化学样例可发布', () => {
  assert.equal(validateAssignment(AI_STUDIO_MANIFEST, sampleAiTemplateDraft()).ok, true);
  assert.equal(validateAssignment(CHEM_DEMO_MANIFEST, sampleChemTemplateDraft()).ok, true);
});

test('P01：化学不支持视频必交时发布被拒绝', () => {
  const result = validateAssignment(CHEM_DEMO_MANIFEST, sampleChemInvalidVideoRequirement());
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'CAPABILITY_MISMATCH');
});

test('AI 支持视频可选成果，化学 outputKinds 不含 video', () => {
  assert.ok(AI_STUDIO_MANIFEST.outputKinds.includes('video'));
  assert.ok(!CHEM_DEMO_MANIFEST.outputKinds.includes('video'));
  assert.ok(!CHEM_DEMO_MANIFEST.outputKinds.some((k) => String(k).includes('video')));
});

console.log(`plugin-contract: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
