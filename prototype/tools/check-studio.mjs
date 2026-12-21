#!/usr/bin/env node
/**
 * FIX07 创作室检查入口（仅 Node 内置模块）。
 * 覆盖既有 11 套回归 + 动态 plugin-fix*.mjs + 目标原型 JS/MJS 语法检查。
 * 不是完整知识库验收、浏览器验收或真实服务就绪检查。
 *
 * 用法：
 *   node prototype/tools/check-studio.mjs
 *   node prototype/tools/check-studio.mjs --serial
 *   node prototype/tools/check-studio.mjs --jobs 2 --json
 */
import { spawn } from 'node:child_process';
import {
  availableParallelism,
  cpus,
} from 'node:os';
import {
  createHash,
} from 'node:crypto';
import {
  readdirSync,
  readFileSync,
  statSync,
  existsSync,
} from 'node:fs';
import {
  join,
  relative,
  resolve,
  extname,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const __filename = fileURLToPath(import.meta.url);
const TOOLS_DIR = resolve(__filename, '..');
const PROTOTYPE_ROOT = resolve(TOOLS_DIR, '..');
const WORKSPACE_ROOT = resolve(PROTOTYPE_ROOT, '..');
const TESTS_DIR = join(PROTOTYPE_ROOT, 'tests');

const MANDATORY_BEHAVIOR = [
  'run.mjs',
  'prep-layout.mjs',
  'workspace.mjs',
  'plugin-contract.mjs',
  'plugin-host.mjs',
  'plugin-fix01.mjs',
  'plugin-fix02.mjs',
  'plugin-fix03.mjs',
  'plugin-fix04.mjs',
  'plugin-fix05.mjs',
  'plugin-fix06.mjs',
];

const DEFAULT_TIMEOUT_MS = 120_000;

function parallelismCap() {
  let n = 4;
  try {
    if (typeof availableParallelism === 'function') n = availableParallelism();
    else n = cpus()?.length || 4;
  } catch {
    n = 4;
  }
  return Math.max(1, Math.min(4, n));
}

function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      serial: { type: 'boolean', default: false },
      jobs: { type: 'string' },
      json: { type: 'boolean', default: false },
      timeout: { type: 'string' },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: false,
    strict: true,
  });
  if (values.help) {
    console.log(`check-studio — 创作室回归与语法检查（非知识库／浏览器／真实服务验收）
  --serial          串行执行（与默认并发仅差在并发度）
  --jobs <n>        并发上限（默认 min(4, availableParallelism)）
  --json            机器可读摘要
  --timeout <ms>    单任务超时（默认 ${DEFAULT_TIMEOUT_MS}）`);
    process.exit(0);
  }
  const jobs = values.serial
    ? 1
    : Math.max(1, Number(values.jobs) || parallelismCap());
  const timeoutMs = Math.max(1000, Number(values.timeout) || DEFAULT_TIMEOUT_MS);
  return { serial: Boolean(values.serial), jobs, json: Boolean(values.json), timeoutMs };
}

function sha256File(filePath) {
  const hash = createHash('sha256');
  hash.update(readFileSync(filePath));
  return hash.digest('hex');
}

function listFilesRecursive(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git') continue;
    const full = join(dir, name);
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) listFilesRecursive(full, acc);
    else if (st.isFile()) acc.push(full);
  }
  return acc;
}

function discoverFixTests() {
  if (!existsSync(TESTS_DIR)) return [];
  return readdirSync(TESTS_DIR)
    .filter((n) => /^plugin-fix\d+.*\.mjs$/.test(n))
    .filter((n) => !MANDATORY_BEHAVIOR.includes(n))
    .sort();
}

function collectSyntaxTargets() {
  const files = listFilesRecursive(PROTOTYPE_ROOT)
    .filter((f) => {
      const ext = extname(f);
      if (ext !== '.js' && ext !== '.mjs') return false;
      const rel = relative(PROTOTYPE_ROOT, f);
      // 独立知识库验收工具若存在则只做语法、不执行其行为
      if (rel.startsWith('tests/acceptance/')) return true;
      if (rel.includes('knowledge') && rel.startsWith('tools/')) return true;
      return true;
    })
    .sort();
  return files;
}

function fingerprintTree(files) {
  const map = new Map();
  for (const f of files) {
    try {
      const st = statSync(f);
      map.set(f, `${st.size}:${st.mtimeMs}:${sha256File(f)}`);
    } catch {
      map.set(f, 'missing');
    }
  }
  return map;
}

function diffFingerprints(before, after) {
  const changed = [];
  const added = [];
  const deleted = [];
  for (const [f, dig] of after) {
    if (!before.has(f)) added.push(f);
    else if (before.get(f) !== dig) changed.push(f);
  }
  for (const f of before.keys()) {
    if (!after.has(f)) deleted.push(f);
  }
  return { changed, added, deleted };
}

function buildJobs() {
  const jobs = [];
  const missing = [];
  for (const name of MANDATORY_BEHAVIOR) {
    const file = join(TESTS_DIR, name);
    if (!existsSync(file)) {
      missing.push(name);
      continue;
    }
    jobs.push({
      id: `behavior:${name}`,
      kind: 'behavior',
      file,
      hash: sha256File(file),
      mandatory: true,
    });
  }
  for (const name of discoverFixTests()) {
    const file = join(TESTS_DIR, name);
    jobs.push({
      id: `behavior:${name}`,
      kind: 'behavior',
      file,
      hash: sha256File(file),
      mandatory: false,
    });
  }
  const syntaxFiles = collectSyntaxTargets();
  for (const file of syntaxFiles) {
    jobs.push({
      id: `syntax:${relative(PROTOTYPE_ROOT, file)}`,
      kind: 'syntax',
      file,
      hash: sha256File(file),
      mandatory: false,
    });
  }
  return { jobs, missing, syntaxCount: syntaxFiles.length };
}

function runOne(job, timeoutMs) {
  return new Promise((resolveJob) => {
    const started = Date.now();
    const args = job.kind === 'syntax'
      ? ['--check', job.file]
      : [job.file];
    const child = spawn(process.execPath, args, {
      cwd: WORKSPACE_ROOT,
      env: { ...process.env, FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
      }, 1000);
      resolveJob({
        id: job.id,
        kind: job.kind,
        file: job.file,
        hash: job.hash,
        ok: false,
        code: null,
        signal: 'TIMEOUT',
        ms: Date.now() - started,
        stdout,
        stderr: `${stderr}\n[check-studio] timeout after ${timeoutMs}ms`.trim(),
        counts: null,
      });
    }, timeoutMs);

    child.stdout.on('data', (buf) => { stdout += String(buf); });
    child.stderr.on('data', (buf) => { stderr += String(buf); });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolveJob({
        id: job.id,
        kind: job.kind,
        file: job.file,
        hash: job.hash,
        ok: false,
        code: null,
        signal: null,
        ms: Date.now() - started,
        stdout,
        stderr: `${stderr}\n${err.message}`.trim(),
        counts: null,
      });
    });
    child.on('close', (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      let counts = job.kind === 'behavior' ? parseCounts(`${stdout}\n${stderr}`) : null;
      const unparseable = job.kind === 'behavior' && !isTrustedCount(counts);
      // 行为套件必须有可信正整数用例统计；无摘要即使 exit0 也不得报成功
      let ok = code === 0 && !signal;
      let failReason = null;
      if (job.kind === 'behavior') {
        if (unparseable) {
          ok = false;
          failReason = 'coverage_summary_unparseable';
          counts = counts || { passed: null, failed: null, unparseable: true };
        } else if (counts.failed > 0) {
          ok = false;
          failReason = 'assertions_failed';
        } else if (!(counts.passed > 0)) {
          ok = false;
          failReason = 'zero_or_missing_passed';
        }
      }
      resolveJob({
        id: job.id,
        kind: job.kind,
        file: job.file,
        hash: job.hash,
        ok,
        code,
        signal: signal || null,
        ms: Date.now() - started,
        stdout,
        stderr: failReason
          ? `${stderr}\n[check-studio] ${failReason} (exit ${code})`.trim()
          : stderr,
        counts,
        unparseable,
        failReason,
      });
    });
  });
}

function isTrustedCount(counts) {
  return Boolean(
    counts
    && Number.isInteger(counts.passed)
    && counts.passed >= 0
    && Number.isInteger(counts.failed)
    && counts.failed >= 0
    && !counts.unparseable,
  );
}

/**
 * 解析既有套件中英／中文摘要。必须得到可信整数；否则返回 null。
 * 例：
 *  - `10 layout tests passed (...)`
 *  - `plugin-fix06: 13 passed / 0 failed`
 *  - `workspace: 14 passed, 0 failed`
 *  - `43 passed, 0 failed`
 *  - `11 passed / 0 failed`
 */
function parseCounts(text) {
  if (!text) return null;
  const patterns = [
    // N layout tests passed
    /(\d+)\s+layout\s+tests?\s+passed/i,
    // name: N passed / M failed  OR  N passed / M failed
    /(\d+)\s+passed\s*\/\s*(\d+)\s+failed/i,
    // N passed, M failed
    /(\d+)\s+passed\s*,\s*(\d+)\s+failed/i,
    // 中文：N 通过，M 失败 / N通过, M失败
    /(\d+)\s*通过\s*[，,]\s*(\d+)\s*失败/,
    // passed: N / failed: M（分列）
  ];

  let m = text.match(/(\d+)\s+layout\s+tests?\s+passed/i);
  if (m) return { passed: Number(m[1]), failed: 0, format: 'layout_tests_passed' };

  m = text.match(/(\d+)\s+passed\s*\/\s*(\d+)\s+failed/i);
  if (m) return { passed: Number(m[1]), failed: Number(m[2]), format: 'passed_slash_failed' };

  m = text.match(/(\d+)\s+passed\s*,\s*(\d+)\s+failed/i);
  if (m) return { passed: Number(m[1]), failed: Number(m[2]), format: 'passed_comma_failed' };

  m = text.match(/(\d+)\s*通过\s*[，,]\s*(\d+)\s*失败/);
  if (m) return { passed: Number(m[1]), failed: Number(m[2]), format: 'zh_passed_failed' };

  const mPass = text.match(/passed\s*:\s*(\d+)/i);
  const mFail = text.match(/failed\s*:\s*(\d+)/i);
  if (mPass && mFail) {
    return { passed: Number(mPass[1]), failed: Number(mFail[1]), format: 'passed_failed_labels' };
  }

  // 仅当有明确汇总行时接受；禁止用 ✓ 推断冒充可信统计
  void patterns;
  return null;
}

/** 与 buildJobs 相同范围：行为套件文件 + prototype 下全部 JS/MJS */
function collectScopeFiles() {
  const files = new Set();
  for (const name of MANDATORY_BEHAVIOR) {
    files.add(join(TESTS_DIR, name));
  }
  for (const name of discoverFixTests()) {
    files.add(join(TESTS_DIR, name));
  }
  for (const f of collectSyntaxTargets()) {
    files.add(f);
  }
  return [...files].sort();
}

async function runPool(jobs, concurrency, timeoutMs) {
  const results = new Array(jobs.length);
  let next = 0;
  async function worker() {
    while (next < jobs.length) {
      const i = next;
      next += 1;
      results[i] = await runOne(jobs[i], timeoutMs);
    }
  }
  const n = Math.max(1, Math.min(concurrency, jobs.length || 1));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

export {
  parseCounts,
  isTrustedCount,
  collectScopeFiles,
  fingerprintTree,
  diffFingerprints,
};

async function main() {
  const opts = parseCli(process.argv.slice(2));
  const wallStart = Date.now();
  const { jobs, missing, syntaxCount } = buildJobs();

  if (missing.length) {
    const payload = {
      ok: false,
      error: 'missing_mandatory_tests',
      missing,
      scope: 'studio-regression-not-knowledge-or-browser',
    };
    if (opts.json) console.log(JSON.stringify(payload, null, 2));
    else {
      console.error('check-studio: 缺少必需套件：');
      for (const m of missing) console.error(`  - ${m}`);
    }
    process.exitCode = 1;
    return;
  }

  // 开始／结束都按同范围重新枚举，识别运行期新增／删除／修改／缺失
  const scopeBefore = collectScopeFiles();
  const before = fingerprintTree(scopeBefore);

  console.error(`check-studio: jobs=${jobs.length} (behavior=${jobs.filter((j) => j.kind === 'behavior').length}, syntax=${syntaxCount}) concurrency=${opts.jobs}${opts.serial ? ' (serial)' : ''}`);
  for (const j of jobs) {
    console.error(`  · ${j.id}  sha256=${j.hash.slice(0, 12)}…`);
  }

  const results = await runPool(jobs, opts.jobs, opts.timeoutMs);
  const scopeAfter = collectScopeFiles();
  const after = fingerprintTree(scopeAfter);
  const drift = diffFingerprints(before, after);
  // 开始清单中结束时已不存在 → missing（并入 deleted 语义，另标）
  const missingDuring = scopeBefore.filter((f) => !scopeAfter.includes(f));
  drift.missing = missingDuring;

  const failed = results.filter((r) => !r.ok);
  const wallMs = Date.now() - wallStart;
  const sumMs = results.reduce((a, r) => a + r.ms, 0);
  const assertionTotal = results
    .filter((r) => r.kind === 'behavior' && isTrustedCount(r.counts))
    .reduce((a, r) => a + r.counts.passed + r.counts.failed, 0);

  const stabilityOk = drift.changed.length === 0
    && drift.added.length === 0
    && drift.deleted.length === 0
    && missingDuring.length === 0;

  const summary = {
    ok: failed.length === 0 && stabilityOk,
    wallMs,
    cpuSumMs: sumMs,
    concurrency: opts.jobs,
    serial: opts.serial,
    jobCount: jobs.length,
    behaviorCount: jobs.filter((j) => j.kind === 'behavior').length,
    syntaxCount,
    assertionTotal,
    failed: failed.map((r) => ({
      id: r.id,
      code: r.code,
      signal: r.signal,
      ms: r.ms,
      unparseable: Boolean(r.unparseable),
      failReason: r.failReason || null,
      stderrTail: String(r.stderr || '').slice(-400),
    })),
    jobs: results.map((r) => ({
      id: r.id,
      kind: r.kind,
      hash: r.hash,
      ok: r.ok,
      code: r.code,
      signal: r.signal,
      ms: r.ms,
      counts: r.counts,
      failReason: r.failReason || null,
    })),
    sourceStability: drift,
    scopeNote: '本检查覆盖创作室回归与语法，不等于知识库验收、浏览器验收或真实服务就绪。工程目标：相同工作量墙钟耗时相对串行降低 ≥50%（由 Codex 独立测量）。',
  };

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(`check-studio: ${summary.ok ? 'PASS' : 'FAIL'}  wall=${wallMs}ms  cpuSum=${sumMs}ms  jobs=${jobs.length}  assertions=${assertionTotal}  concurrency=${opts.jobs}`);
    if (failed.length) {
      console.log('失败任务：');
      for (const f of failed) {
        console.log(`  ✗ ${f.id} code=${f.code} signal=${f.signal} reason=${f.failReason || ''} (${f.ms}ms)`);
        if (f.stderr) console.log(String(f.stderr).split('\n').slice(-8).join('\n'));
      }
    }
    if (!stabilityOk) {
      console.log('源码稳定性：检查期间作用域文件发生变化或缺失（失败闭合，不忽略新增）');
      for (const f of drift.changed) console.log(`  changed ${relative(WORKSPACE_ROOT, f)}`);
      for (const f of drift.added) console.log(`  added ${relative(WORKSPACE_ROOT, f)}`);
      for (const f of drift.deleted) console.log(`  deleted ${relative(WORKSPACE_ROOT, f)}`);
      for (const f of missingDuring) console.log(`  missing ${relative(WORKSPACE_ROOT, f)}`);
      summary.ok = false;
    }
    console.log(summary.scopeNote);
  }

  process.exitCode = summary.ok ? 0 : 1;
}

const isDirectRun = process.argv[1]
  && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
