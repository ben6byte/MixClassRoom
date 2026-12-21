/**
 * DEV-PLUGIN-021 FIX08H：第九轮返修输入保活＋观察同源投影＋roster 对比度。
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

console.log('plugin-fix08h (revision keepalive / observe projection / roster contrast)');

const shellSrc = readFileSync(SHELL, 'utf8');
const cssSrc = readFileSync(CSS, 'utf8');

test('FIX08h-1 patchRevisionList 不整表 innerHTML，按 guidanceId 保活输入', () => {
  assert.match(shellSrc, /function patchRevisionList\(/);
  assert.match(shellSrc, /data-rev-response-slot/);
  assert.match(shellSrc, /data-rev-meta/);
  const fnStart = shellSrc.indexOf('function patchRevisionList');
  const fnEnd = shellSrc.indexOf('function patchObserveThreadMessages');
  const body = shellSrc.slice(fnStart, fnEnd);
  assert(!body.includes('setRegionHtml(hostEl'), 'must not wipe hostEl via setRegionHtml');
  assert(!/hostEl\.innerHTML\s*=/.test(body), 'must not assign hostEl.innerHTML');
  assert.match(body, /pending_student/);
});

test('FIX08h-2 观察页统一投影节点与原位同步', () => {
  assert.match(shellSrc, /function buildObserveProjection\(/);
  assert.match(shellSrc, /function syncObserveProjectionDom\(/);
  assert.match(shellSrc, /data-observe-version/);
  assert.match(shellSrc, /data-observe-selection/);
  assert.match(shellSrc, /data-observe-json/);
  assert.match(shellSrc, /版本说明与画布同源/);
  assert.match(shellSrc, /action === 'refresh-observe'/);
  assert.match(shellSrc, /syncObserveProjectionDom\(proj\)/);
});

test('FIX08h-3 roster 控件显式前景／背景／selected，避免白底白字', () => {
  assert.match(cssSrc, /\.lab-roster-body select option/);
  assert.match(cssSrc, /\.lab-roster-body[\s\S]*button\[data-lab-student\][\s\S]*background:\s*#2a2a2a/);
  assert.match(cssSrc, /\.lab-roster-body[\s\S]*\.selected[\s\S]*color:\s*#111/);
});

console.log(`plugin-fix08h: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
