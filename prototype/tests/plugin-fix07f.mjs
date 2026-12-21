/**
 * DEV-PLUGIN-021 FIX07f：草稿版本高水位跨刷新／失败水合延续。
 * 不改旧固定测试、独立验收脚本、共享 store。
 */
import { strict as assert } from 'node:assert';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  makeCommBufferKey,
  activateCommBufferContext,
  setQuestionDraft,
  getQuestionDraft,
  clearQuestionDraft,
  setRevisionDraft,
  getRevisionDraft,
  clearRevisionDraft,
  setTeacherReplyDraft,
  getTeacherReplyDraft,
  clearTeacherReplyDraft,
  setTeacherGuidanceDraft,
  getTeacherGuidanceDraft,
  clearTeacherGuidanceDraft,
  getCommStorageStatus,
  setCommStorageDriverForTests,
  retryPersistCommDrafts,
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

if (typeof globalThis.sessionStorage === 'undefined') {
  const mem = Object.create(null);
  globalThis.sessionStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; },
    clear: () => { for (const k of Object.keys(mem)) delete mem[k]; },
  };
}

const COMM_KEY = 'miframe.lab.commDrafts.v1';
const CLEARS_KEY = 'miframe.lab.commClears.v1';

function ctxKey(lesson, student = 'stu-A') {
  return makeCommBufferKey({
    courseId: IDS.COURSE,
    lessonId: lesson,
    sessionId: 'S1',
    pluginId: 'miframe.ai-studio',
    studentId: student,
  });
}

function simulateModuleRefresh(key) {
  const drafts = sessionStorage.getItem(COMM_KEY);
  const clears = sessionStorage.getItem(CLEARS_KEY);
  resetEditBuffersForTests();
  if (drafts != null) sessionStorage.setItem(COMM_KEY, drafts);
  if (clears != null) sessionStorage.setItem(CLEARS_KEY, clears);
  activateCommBufferContext(key);
}

function forceSeqResetButKeepStorage() {
  // 仅丢内存序号与桶，模拟「刷新后 seq 归零」；保留 sessionStorage
  const drafts = sessionStorage.getItem(COMM_KEY);
  const clears = sessionStorage.getItem(CLEARS_KEY);
  resetEditBuffersForTests();
  if (drafts != null) sessionStorage.setItem(COMM_KEY, drafts);
  if (clears != null) sessionStorage.setItem(CLEARS_KEY, clears);
}

function readFailDriver() {
  return {
    getItem: (k) => {
      if (k === COMM_KEY) throw new Error('getItem boom');
      return sessionStorage.getItem(k);
    },
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  };
}

console.log('plugin-fix07f (comm draft rev high-water across refresh / failed hydrate)');

test('FIX07f-1 提问：发送→刷新→新写→再刷新仍保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-1');
  activateCommBufferContext(key);
  setQuestionDraft('q-sent');
  clearQuestionDraft();
  simulateModuleRefresh(key);
  setQuestionDraft('q-new-after-refresh');
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'q-new-after-refresh');
});

test('FIX07f-2 教师答复：发送 rev 后刷新再新写→再刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-2');
  activateCommBufferContext(key);
  setTeacherReplyDraft('th-1', 'r1');
  setTeacherReplyDraft('th-1', 'r2-sent');
  clearTeacherReplyDraft('th-1');
  simulateModuleRefresh(key);
  setTeacherReplyDraft('th-1', 'r-new');
  simulateModuleRefresh(key);
  assert.equal(getTeacherReplyDraft('th-1', ''), 'r-new');
});

test('FIX07f-3 教师指导：发送→刷新→新写→再刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-3');
  activateCommBufferContext(key);
  setTeacherGuidanceDraft('slot-a', 'g1');
  setTeacherGuidanceDraft('slot-a', 'g2-sent');
  clearTeacherGuidanceDraft('slot-a');
  simulateModuleRefresh(key);
  setTeacherGuidanceDraft('slot-a', 'g-new');
  simulateModuleRefresh(key);
  assert.equal(getTeacherGuidanceDraft('slot-a', ''), 'g-new');
});

test('FIX07f-4 返修回应：发送→刷新→新写→再刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-4');
  activateCommBufferContext(key);
  setRevisionDraft('g-1', 'v1');
  setRevisionDraft('g-1', 'v2-sent');
  clearRevisionDraft('g-1');
  simulateModuleRefresh(key);
  setRevisionDraft('g-1', 'v-new');
  simulateModuleRefresh(key);
  assert.equal(getRevisionDraft('g-1', ''), 'v-new');
});

test('FIX07f-5 提问：发送→读故障水合→新写→恢复重试→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-5');
  activateCommBufferContext(key);
  setQuestionDraft('q1');
  setQuestionDraft('q2');
  setQuestionDraft('q3-sent');
  clearQuestionDraft();
  const before = sessionStorage.getItem(COMM_KEY);

  forceSeqResetButKeepStorage();
  setCommStorageDriverForTests(readFailDriver());
  try {
    activateCommBufferContext(key);
    assert.equal(getCommStorageStatus().state, 'read_error');
    setQuestionDraft('q-during-fail');
    assert.equal(sessionStorage.getItem(COMM_KEY), before);
  } finally {
    setCommStorageDriverForTests(null);
  }
  const retry = retryPersistCommDrafts();
  assert.equal(retry.ok, true, JSON.stringify(retry));
  assert.ok(sessionStorage.getItem(COMM_KEY).includes('q-during-fail'));
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'q-during-fail');
});

test('FIX07f-6 教师答复：读故障水合新写→重试→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-6');
  activateCommBufferContext(key);
  setTeacherReplyDraft('th-1', 'a');
  setTeacherReplyDraft('th-1', 'b');
  setTeacherReplyDraft('th-1', 'c-sent');
  clearTeacherReplyDraft('th-1');
  const before = sessionStorage.getItem(COMM_KEY);

  forceSeqResetButKeepStorage();
  setCommStorageDriverForTests(readFailDriver());
  try {
    activateCommBufferContext(key);
    setTeacherReplyDraft('th-1', 'during-fail-reply');
    assert.equal(sessionStorage.getItem(COMM_KEY), before);
  } finally {
    setCommStorageDriverForTests(null);
  }
  assert.equal(retryPersistCommDrafts().ok, true);
  simulateModuleRefresh(key);
  assert.equal(getTeacherReplyDraft('th-1', ''), 'during-fail-reply');
});

test('FIX07f-7 教师指导：读故障水合新写→重试→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-7');
  activateCommBufferContext(key);
  setTeacherGuidanceDraft('slot-a', 'a');
  setTeacherGuidanceDraft('slot-a', 'b');
  setTeacherGuidanceDraft('slot-a', 'c-sent');
  clearTeacherGuidanceDraft('slot-a');
  forceSeqResetButKeepStorage();
  setCommStorageDriverForTests(readFailDriver());
  try {
    activateCommBufferContext(key);
    setTeacherGuidanceDraft('slot-a', 'guide-fail');
  } finally {
    setCommStorageDriverForTests(null);
  }
  assert.equal(retryPersistCommDrafts().ok, true);
  simulateModuleRefresh(key);
  assert.equal(getTeacherGuidanceDraft('slot-a', ''), 'guide-fail');
});

test('FIX07f-8 返修：读故障水合新写→重试→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-8');
  activateCommBufferContext(key);
  setRevisionDraft('g-1', 'a');
  setRevisionDraft('g-1', 'b');
  setRevisionDraft('g-1', 'c-sent');
  clearRevisionDraft('g-1');
  forceSeqResetButKeepStorage();
  setCommStorageDriverForTests(readFailDriver());
  try {
    activateCommBufferContext(key);
    setRevisionDraft('g-1', 'rev-fail');
  } finally {
    setCommStorageDriverForTests(null);
  }
  assert.equal(retryPersistCommDrafts().ok, true);
  simulateModuleRefresh(key);
  assert.equal(getRevisionDraft('g-1', ''), 'rev-fail');
});

test('FIX07f-9 同毫秒：四类字段清除后立即新写仍保留（R04）', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-9');
  activateCommBufferContext(key);
  const fixed = Date.now();
  const realNow = Date.now;
  Date.now = () => fixed;
  try {
    setQuestionDraft('Q');
    clearQuestionDraft();
    setQuestionDraft('Q2');
    setRevisionDraft('g', 'R');
    clearRevisionDraft('g');
    setRevisionDraft('g', 'R2');
    setTeacherReplyDraft('t', 'T');
    clearTeacherReplyDraft('t');
    setTeacherReplyDraft('t', 'T2');
    setTeacherGuidanceDraft('s', 'G');
    clearTeacherGuidanceDraft('s');
    setTeacherGuidanceDraft('s', 'G2');
  } finally {
    Date.now = realNow;
  }
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'Q2');
  assert.equal(getRevisionDraft('g', ''), 'R2');
  assert.equal(getTeacherReplyDraft('t', ''), 'T2');
  assert.equal(getTeacherGuidanceDraft('s', ''), 'G2');
});

test('FIX07f-10 故障恢复未编辑字段保留；只改一字段合并', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-10');
  activateCommBufferContext(key);
  setQuestionDraft('keep-q');
  setRevisionDraft('g-1', 'keep-r');
  setTeacherReplyDraft('th-1', 'keep-t');
  const before = sessionStorage.getItem(COMM_KEY);

  forceSeqResetButKeepStorage();
  setCommStorageDriverForTests(readFailDriver());
  try {
    activateCommBufferContext(key);
    setQuestionDraft('only-q');
    assert.equal(sessionStorage.getItem(COMM_KEY), before);
  } finally {
    setCommStorageDriverForTests(null);
  }
  assert.equal(retryPersistCommDrafts().ok, true);
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'only-q');
  assert.equal(getRevisionDraft('g-1', ''), 'keep-r');
  assert.equal(getTeacherReplyDraft('th-1', ''), 'keep-t');
});

test('FIX07f-11 主键清除失败：旧稿不复活（R05）', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-11');
  activateCommBufferContext(key);
  setQuestionDraft('must-die');
  const rev = JSON.parse(sessionStorage.getItem(COMM_KEY))[key].questionDraftRev;
  clearQuestionDraft();
  const store = JSON.parse(sessionStorage.getItem(COMM_KEY) || '{}');
  store[key] = {
    ...(store[key] || {}),
    questionDraft: 'must-die',
    questionTouched: true,
    questionDraftRev: rev,
  };
  sessionStorage.setItem(COMM_KEY, JSON.stringify(store));
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), '');
});

test('FIX07f-12 读仍失败时重试不得报成功／不得写', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07f-12');
  activateCommBufferContext(key);
  setQuestionDraft('precious');
  const before = sessionStorage.getItem(COMM_KEY);
  setCommStorageDriverForTests(readFailDriver());
  try {
    setQuestionDraft('mem');
    const retry = retryPersistCommDrafts();
    assert.equal(retry.ok, false);
    assert.equal(sessionStorage.getItem(COMM_KEY), before);
  } finally {
    setCommStorageDriverForTests(null);
  }
});

test('FIX07f-13 多上下文隔离：A 高水位不影响 B 内容串稿', () => {
  resetEditBuffersForTests();
  const keyA = ctxKey('F07f-13', 'stu-A');
  const keyB = ctxKey('F07f-13', 'stu-B');
  activateCommBufferContext(keyA);
  setQuestionDraft('A1');
  clearQuestionDraft();
  setQuestionDraft('A-new');
  activateCommBufferContext(keyB);
  setQuestionDraft('B-only');
  simulateModuleRefresh(keyA);
  assert.equal(getQuestionDraft(), 'A-new');
  simulateModuleRefresh(keyB);
  assert.equal(getQuestionDraft(), 'B-only');
});

console.log(`\nplugin-fix07f: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
