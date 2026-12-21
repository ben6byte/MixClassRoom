/**
 * DEV-PLUGIN-021 FIX08E：第六轮 shell 稳定结构／表面软切换／高度链契约。
 * 检查真实产品源码结构与 CSS 高度链覆盖；不冒充浏览器 1280／390 几何已通过。
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SHELL = join(__dirname, '../plugin-host/ui/shell.js');
const CSS = join(__dirname, '../plugin-host/canvas.css');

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

console.log('plugin-fix08e (shell stable structure / surface soft switch / height chain)');

const shellSrc = readFileSync(SHELL, 'utf8');
const cssSrc = readFileSync(CSS, 'utf8');

test('FIX08e-1 AI 学生主区始终 is-space，不依赖当前 surface', () => {
  // 稳定外壳：space 由 pluginId 决定，而非 preferredStudioSurface===canvas
  assert.match(
    shellSrc,
    /const space = plugin\.pluginId === 'miframe\.ai-studio';/,
  );
  assert.match(shellSrc, /data-student-main/);
  assert.match(shellSrc, /data-studio-panel="status"/);
  assert.match(shellSrc, /data-studio-panel="guidance"/);
});

test('FIX08e-2 工作区稳定 layout：成果／历史／提交并入折叠抽屉', () => {
  assert.match(shellSrc, /data-studio-layout="stable-v6"/);
  assert.match(shellSrc, /data-studio-work/);
  assert.match(shellSrc, /data-studio-drawers/);
  assert.match(shellSrc, /data-studio-panel="results"/);
  assert.match(shellSrc, /data-studio-panel="history"/);
  assert.match(shellSrc, /data-studio-panel="submit"/);
  // 提交／故障入口仍在抽屉内可达
  const submitBlock = shellSrc.slice(shellSrc.indexOf('data-studio-panel="submit"'));
  assert.match(submitBlock, /prepare-results/);
  assert.match(submitBlock, /submit-ingest-fail/);
  // 旧松散大面板：renderAiWorkspace 返回式内不应在 drawers 外再直接拼 renderResultMediaPanel
  const fnStart = shellSrc.indexOf('function renderAiWorkspace');
  const fnEnd = shellSrc.indexOf('function renderChemWorkspace');
  const body = shellSrc.slice(fnStart, fnEnd);
  const drawersAt = body.indexOf('data-studio-drawers');
  assert(drawersAt > 0, 'drawers marker missing in renderAiWorkspace');
  const beforeDrawers = body.slice(0, drawersAt);
  assert(
    !beforeDrawers.includes('renderResultMediaPanel('),
    'result media must not render as loose block before drawers',
  );
  assert(
    !beforeDrawers.includes('renderGenerationHistoryPanel('),
    'generation history must not render as loose block before drawers',
  );
  assert(body.includes('renderResultMediaPanel('), 'results still reachable inside drawers');
});

test('FIX08e-3 表面软切换同步 student-main／workspace，不整页重挂', () => {
  assert.match(shellSrc, /function syncStudioSurfaceDom\(/);
  assert.match(shellSrc, /studentMain\.classList\.add\('is-space'\)/);
  assert.match(shellSrc, /syncStudioSurfaceDom\(main, surfaceNow/);
  // 仍保留 controller／history 的软切意图
  assert.match(shellSrc, /不整页重挂/);
});

test('FIX08e-4 chrome 定点更新覆盖清单／锚点／状态文案', () => {
  assert.match(shellSrc, /data-manifest-status/);
  assert.match(shellSrc, /data-personal-anchor/);
  assert.match(shellSrc, /data-lab-status-message/);
  assert.match(shellSrc, /querySelectorAll\?\.\('\s*\[data-manifest-status\]/);
});

test('FIX08e-5 空间模式高度链：shell／stage-wrap／stage 覆盖旧 480min', () => {
  assert.match(cssSrc, /\.lab-body-space\s+\.miframe-canvas-shell[\s\S]*?min-height:\s*0\s*!important/);
  assert.match(cssSrc, /\.lab-body-space\s+\.miframe-canvas-stage-wrap[\s\S]*?min-height:\s*0\s*!important/);
  assert.match(cssSrc, /\.lab-body-space\s+\.miframe-canvas-stage[\s\S]*?min-height:\s*0\s*!important/);
  assert.match(cssSrc, /grid-template-rows:\s*minmax\(0,\s*1fr\)/);
  assert.match(cssSrc, /\.lab-studio-work/);
  // 折叠 summary 不得压成 0
  assert.match(cssSrc, /\.lab-body-space\s+\.lab-drawer:not\(\[open\]\)[\s\S]*?min-height:\s*1\.75rem/);
  assert.match(cssSrc, /\.lab-drawer\[open\]\s*>\s*\.lab-drawer-body[\s\S]*?overflow:\s*auto/);
});

test('FIX08e-6 小地图落在 shell 内且避开顶栏叠层', () => {
  assert.match(cssSrc, /\.miframe-canvas-minimap[\s\S]*?bottom:\s*36px/);
  assert.match(cssSrc, /\.miframe-canvas-shell\.inspector-collapsed\s+\.miframe-canvas-minimap/);
});

console.log(`plugin-fix08e: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
