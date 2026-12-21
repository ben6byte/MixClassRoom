/**
 * DEV-PLUGIN-021 FIX08I：第十轮列表同源同步＋390 顶栏／roster 布局。
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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

console.log('plugin-fix08i (list sync / 390 topbar+roster)');

const shellSrc = readFileSync(SHELL, 'utf8');
const cssSrc = readFileSync(CSS, 'utf8');

test('FIX08i-1 syncListFieldsFromProject 覆盖标题／镜头保活／参考，且同 scope 调用', () => {
  assert.match(shellSrc, /function syncListFieldsFromProject\(/);
  assert.match(shellSrc, /function formatListShotsHeading\(/);
  assert.match(shellSrc, /function patchListShotRows\(/);
  assert.match(shellSrc, /function patchListRefs\(/);
  assert.match(shellSrc, /data-list-shots-panel/);
  assert.match(shellSrc, /data-list-shots/);
  assert.match(shellSrc, /data-list-refs/);
  assert.match(shellSrc, /data-shot-row/);
  assert.match(shellSrc, /isPromptFieldBusy/);
  const chromeStart = shellSrc.indexOf('function updateCanvasChromeOnly');
  const chromeEnd = shellSrc.indexOf('function syncStudioSurfaceDom');
  const chromeBody = shellSrc.slice(chromeStart, chromeEnd);
  assert.match(chromeBody, /syncListFieldsFromProject\(/);
  const refreshStart = shellSrc.indexOf("action === 'refresh-observe'");
  const refreshEnd = shellSrc.indexOf("action === 'teacher-reply'");
  const refreshBody = shellSrc.slice(refreshStart, refreshEnd);
  assert.match(refreshBody, /syncListFieldsFromProject\(/);
  assert.match(refreshBody, /workspaceRevision/);
});

test('FIX08i-2 观察对象按钮与投影同源同步', () => {
  assert.match(shellSrc, /function syncObserveObjectButtons\(/);
  assert.match(shellSrc, /data-observe-object-toolbar/);
  const syncStart = shellSrc.indexOf('function syncObserveProjectionDom');
  const syncEnd = shellSrc.indexOf('function renderObserveReadonlyProject');
  assert.match(shellSrc.slice(syncStart, syncEnd), /syncObserveObjectButtons\(proj\)/);
});

test('FIX08i-3 390 顶栏 flex:0 0 auto，禁止 min-height:0 压扁；roster left>=0', () => {
  assert.match(cssSrc, /\.lab-topbar-compact\s*\{[^}]*flex:\s*0\s+0\s+auto/s);
  assert.match(cssSrc, /\.lab-topbar-compact\s*\{[^}]*flex-shrink:\s*0/s);
  const mqStart = cssSrc.indexOf('@media (max-width: 390px)');
  assert.ok(mqStart >= 0, 'missing 390 media query');
  const mqBody = cssSrc.slice(mqStart, mqStart + 1800);
  assert.match(mqBody, /\.lab-topbar-compact\s*\{[^}]*flex:\s*0\s+0\s+auto/s);
  assert.match(mqBody, /\.lab-topbar-compact\s*\{[^}]*max-height:\s*none/s);
  assert.doesNotMatch(mqBody, /\.lab-topbar-compact\s*\{[^}]*min-height:\s*0\s*;/s);
  assert.match(mqBody, /\.lab-roster-body\s*\{[^}]*left:\s*0/s);
  assert.match(mqBody, /\.lab-roster-body\s*\{[^}]*right:\s*auto/s);
});

console.log(`plugin-fix08i: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
