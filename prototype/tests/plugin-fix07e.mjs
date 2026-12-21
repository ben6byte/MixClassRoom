/**
 * DEV-PLUGIN-021 FIX07e：SVG 白名单、课堂绑定≠可启动、桌面 fold summary 可恢复。
 * 不改 samples.js／editBuffers／check-studio；只读导入演示 SVG。
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { DEMO_CHARACTER_A, DEMO_CHARACTER_B } from '../plugin-host/samples.js';
import {
  deriveWorkflow,
  STUDIO_STAGES,
  isSafeImageDataUrl,
  isTrustedDemoSvgDataUrl,
  STUDIO_IMAGE_SUPPORT_COPY,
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

/** 与 shell 各入口一致的 src 决策（不另实现清洗器）。 */
function renderImgOrPlaceholder(url, alt = 'img') {
  if (isSafeImageDataUrl(url)) {
    return `<img alt="${alt}" src="${url}" />`;
  }
  return `<span class="lab-muted">无可预览媒体／占位</span>`;
}

function assertNoSrc(html) {
  assert.equal(/\ssrc\s*=/.test(html), false, `不得生成 src：${html.slice(0, 120)}`);
}

const here = dirname(fileURLToPath(import.meta.url));
const stylesPath = join(here, '../plugin-host/styles.css');

console.log('plugin-fix07e (trusted SVG / session bind / fold summary)');

test('FIX07e-1 内置 DEMO A／B 精确 SVG 可渲染；文案常量一致', () => {
  assert.equal(isTrustedDemoSvgDataUrl(DEMO_CHARACTER_A.dataUrl), true);
  assert.equal(isTrustedDemoSvgDataUrl(DEMO_CHARACTER_B.dataUrl), true);
  assert.equal(isSafeImageDataUrl(DEMO_CHARACTER_A.dataUrl), true);
  assert.equal(isSafeImageDataUrl(DEMO_CHARACTER_B.dataUrl), true);
  const htmlA = renderImgOrPlaceholder(DEMO_CHARACTER_A.dataUrl, '角色甲');
  const htmlB = renderImgOrPlaceholder(DEMO_CHARACTER_B.dataUrl, '角色乙');
  assert.match(htmlA, /src="/);
  assert.match(htmlB, /src="/);
  assert.ok(htmlA.includes(DEMO_CHARACTER_A.dataUrl));
  assert.match(STUDIO_IMAGE_SUPPORT_COPY, /PNG/);
  assert.match(STUDIO_IMAGE_SUPPORT_COPY, /SVG 仅内置演示/);
});

test('FIX07e-2 百分号编码 SVG 含 script／onload／外链 image → 拒绝且无 src', () => {
  const withScript = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
  );
  const withOnload = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>',
  );
  const withHref = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image href="https://evil.example/x.png" xlink:href="https://evil.example/x.png"/></svg>',
  );
  for (const bad of [withScript, withOnload, withHref]) {
    assert.equal(isSafeImageDataUrl(bad), false);
    assertNoSrc(renderImgOrPlaceholder(bad));
  }
});

test('FIX07e-3 Base64 SVG 含 script／外链 → 拒绝且无 src', () => {
  const b64Script = 'data:image/svg+xml;base64,' + Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
    'utf8',
  ).toString('base64');
  const b64Image = 'data:image/svg+xml;base64,' + Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/a.png"/></svg>',
    'utf8',
  ).toString('base64');
  assert.equal(isSafeImageDataUrl(b64Script), false);
  assert.equal(isSafeImageDataUrl(b64Image), false);
  assertNoSrc(renderImgOrPlaceholder(b64Script));
  assertNoSrc(renderImgOrPlaceholder(b64Image));
});

test('FIX07e-4 javascript／http／file／HTML-data 拒绝；栅格 data URL 允许', () => {
  assert.equal(isSafeImageDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageDataUrl('http://evil.example/a.png'), false);
  assert.equal(isSafeImageDataUrl('https://evil.example/a.png'), false);
  assert.equal(isSafeImageDataUrl('file:///tmp/a.png'), false);
  assert.equal(isSafeImageDataUrl('data:text/html,<img src=x onerror=alert(1)>'), false);
  assert.equal(isSafeImageDataUrl('data:image/png;base64,iVBOR'), true);
  assert.equal(isSafeImageDataUrl('data:image/jpeg;base64,/9j/'), true);
  assert.equal(isSafeImageDataUrl('data:image/webp;base64,UklG'), true);
  assert.equal(isSafeImageDataUrl('data:image/gif;base64,R0lG'), true);
  assert.match(renderImgOrPlaceholder('data:image/png;base64,iVBOR'), /src="/);
  assertNoSrc(renderImgOrPlaceholder('https://evil.example/a.png'));
});

test('FIX07e-5 微调内置 SVG（改 fill）不得冒充 DEMO', () => {
  const tweaked = DEMO_CHARACTER_A.dataUrl.replace('%23f2f2f2', '%23f2f2f3');
  assert.notEqual(tweaked, DEMO_CHARACTER_A.dataUrl);
  assert.equal(isSafeImageDataUrl(tweaked), false);
  assertNoSrc(renderImgOrPlaceholder(tweaked));
});

test('FIX07e-6 课程已发含插件 + 课堂仅绑无插件旧版 → 课堂选用，不可「已可授课」', () => {
  const wf = deriveWorkflow({
    role: 'teacher',
    view: 'configure',
    hasDraft: true,
    hasPreparationCandidate: true,
    preparationConfirmed: true,
    hasPluginExercise: true,
    hasCoursePublication: true,
    sessionBound: true,
    sessionHasPluginTemplate: false,
    hasTemplate: false,
    boundPublicationLabel: 'V1',
    latestPluginPublicationLabel: 'V2',
    latestPluginTemplateVersion: 2,
  });
  assert.equal(wf.stage, STUDIO_STAGES.TEACHER_BIND);
  assert.match(wf.headline, /课堂选用/);
  assert.ok(wf.nextSteps.some((s) => /选用|绑定/.test(s)));
  assert.ok(!/学生可在绑定课堂中启动/.test(wf.nextSteps.join('\n')));
  assert.match(wf.versionNote, /V1/);
  assert.match(wf.versionNote, /V2|不自动升级/);
  assert.ok(wf.blockers.some((b) => /不能启动|无本插件|快照/.test(b)));
});

test('FIX07e-7 新课堂绑定含插件发布 → 可授课；旧版绑定仍可用', () => {
  const ready = deriveWorkflow({
    role: 'teacher',
    view: 'configure',
    hasDraft: true,
    hasPreparationCandidate: true,
    preparationConfirmed: true,
    hasPluginExercise: true,
    hasCoursePublication: true,
    sessionBound: true,
    sessionHasPluginTemplate: true,
    hasTemplate: true,
    boundPublicationLabel: 'V2',
    boundTemplateVersion: 2,
    latestPluginPublicationLabel: 'V2',
    latestPluginTemplateVersion: 2,
  });
  assert.equal(ready.stage, STUDIO_STAGES.TEACHER_PUBLISH);
  assert.match(ready.headline, /可授课/);
  assert.ok(ready.nextSteps.some((s) => /启动/.test(s)));

  const oldOk = deriveWorkflow({
    role: 'teacher',
    view: 'configure',
    hasDraft: true,
    hasPreparationCandidate: true,
    preparationConfirmed: true,
    hasPluginExercise: true,
    hasCoursePublication: true,
    sessionHasPluginTemplate: true,
    boundPublicationLabel: 'V1-with-plugin',
    boundTemplateVersion: 1,
    latestPluginPublicationLabel: 'V2',
    latestPluginTemplateVersion: 2,
    confirmedTemplateVersion: 2,
  });
  assert.equal(oldOk.stage, STUDIO_STAGES.TEACHER_PUBLISH);
  assert.match(oldOk.versionNote, /v1/i);
  assert.match(oldOk.versionNote, /v2/i);
  assert.ok(oldOk.nextSteps.some((s) => /最新发布|新课堂/.test(s)));
});

test('FIX07e-8 仅 sessionBound 旧语义不得放行（无 sessionHasPluginTemplate）', () => {
  // 旧调用：sessionBound=true 且 hasTemplate=false 曾误入「可授课」
  const wf = deriveWorkflow({
    role: 'teacher',
    view: 'configure',
    hasDraft: true,
    hasPreparationCandidate: true,
    preparationConfirmed: true,
    hasPluginExercise: true,
    hasCoursePublication: true,
    sessionBound: true,
    hasTemplate: false,
  });
  assert.equal(wf.stage, STUDIO_STAGES.TEACHER_BIND);
});

test('FIX07e-9 桌面样式不得 display:none 折叠 summary', () => {
  const css = readFileSync(stylesPath, 'utf8');
  const start = css.indexOf('@media (min-width: 901px)');
  assert.ok(start >= 0, '应有桌面媒体查询');
  const nextMedia = css.indexOf('@media', start + 1);
  const block = css.slice(start, nextMedia < 0 ? css.length : nextMedia);
  assert.equal(
    /\.lab-fold-summary\s*\{[^}]*display:\s*none/i.test(block),
    false,
    '桌面不得隐藏 .lab-fold-summary',
  );
  assert.match(block, /\.lab-fold-summary\s*\{[^}]*display:\s*block/i);
  assert.equal(
    /lab-fold-body\s*\{[^}]*display:\s*block\s*!important/i.test(block),
    false,
    '不得用 !important 强行覆盖 closed details',
  );
});

console.log(`\nplugin-fix07e: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
