/**
 * DEV-PLUGIN-021 FIX07d：沟通草稿清除标记版本对齐 + 读失败不覆盖回归。
 * 不改旧固定测试；仅新增本文件。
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
  exportCommDraftRecovery,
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
  // 模拟模块刷新：丢内存桶，保留 sessionStorage，再激活
  const drafts = sessionStorage.getItem(COMM_KEY);
  const clears = sessionStorage.getItem(CLEARS_KEY);
  resetEditBuffersForTests();
  if (drafts != null) sessionStorage.setItem(COMM_KEY, drafts);
  if (clears != null) sessionStorage.setItem(CLEARS_KEY, clears);
  activateCommBufferContext(key);
}

console.log('plugin-fix07d (comm draft clear-rev + read-fail merge)');

test('FIX07d-1 提问：发送后写新稿→刷新仍保留新稿（不被旧清除标记吃掉）', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-1');
  activateCommBufferContext(key);
  setQuestionDraft('sent-A');
  clearQuestionDraft();
  setQuestionDraft('unsent-B');
  assert.equal(getQuestionDraft(), 'unsent-B');
  const raw = sessionStorage.getItem(COMM_KEY);
  assert.ok(raw.includes('unsent-B'), '主键应已保存 B');
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'unsent-B', '刷新后新稿 B 不得被旧 questionCleared 清空');
});

test('FIX07d-2 教师答复：同线程发送后写第二条→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-2');
  activateCommBufferContext(key);
  setTeacherReplyDraft('th-1', 'reply-1');
  clearTeacherReplyDraft('th-1');
  setTeacherReplyDraft('th-1', 'reply-2-draft');
  simulateModuleRefresh(key);
  assert.equal(getTeacherReplyDraft('th-1', ''), 'reply-2-draft');
});

test('FIX07d-3 返修回应：消费后写新稿→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-3');
  activateCommBufferContext(key);
  setRevisionDraft('g-1', 'rev-sent');
  clearRevisionDraft('g-1');
  setRevisionDraft('g-1', 'rev-new');
  simulateModuleRefresh(key);
  assert.equal(getRevisionDraft('g-1', ''), 'rev-new');
});

test('FIX07d-4 教师指导草稿：消费后写新稿→刷新保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-4');
  activateCommBufferContext(key);
  setTeacherGuidanceDraft('slot-a', 'guide-1');
  clearTeacherGuidanceDraft('slot-a');
  setTeacherGuidanceDraft('slot-a', 'guide-2');
  simulateModuleRefresh(key);
  assert.equal(getTeacherGuidanceDraft('slot-a', ''), 'guide-2');
});

test('FIX07d-5 发送主键清除失败：旧稿不得伪装新稿', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-5');
  activateCommBufferContext(key);
  setQuestionDraft('must-not-resurrect');
  const revBeforeClear = JSON.parse(sessionStorage.getItem(COMM_KEY))[key].questionDraftRev;
  clearQuestionDraft();
  // 模拟主存储仍残留已发送正文，但 clears 已记下该版
  const store = JSON.parse(sessionStorage.getItem(COMM_KEY) || '{}');
  store[key] = {
    ...(store[key] || {}),
    questionDraft: 'must-not-resurrect',
    questionTouched: true,
    questionDraftRev: revBeforeClear,
  };
  sessionStorage.setItem(COMM_KEY, JSON.stringify(store));
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), '', '清除标记应对齐已发送版本并抑制复活');
});

test('FIX07d-6 同毫秒：清除后立即新写，新稿仍保留', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-6');
  activateCommBufferContext(key);
  const fixedNow = Date.now();
  const realNow = Date.now;
  Date.now = () => fixedNow;
  try {
    setQuestionDraft('A');
    clearQuestionDraft();
    setQuestionDraft('B-same-ms');
  } finally {
    Date.now = realNow;
  }
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'B-same-ms', '同毫秒新稿靠 draftRev 不被旧标记消耗');
});

test('FIX07d-7 getItem 持续失败：重试不得写 {} 并报成功', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-7');
  activateCommBufferContext(key);
  setQuestionDraft('precious-original');
  const before = sessionStorage.getItem(COMM_KEY);
  assert.ok(before.includes('precious-original'));

  setCommStorageDriverForTests({
    getItem: (k) => {
      if (k === COMM_KEY) throw new Error('getItem sustained fail');
      return sessionStorage.getItem(k);
    },
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  });
  try {
    setQuestionDraft('memory-only-while-read-fail');
    assert.equal(getCommStorageStatus().state, 'read_error');
    assert.equal(sessionStorage.getItem(COMM_KEY), before, '读失败不得改写原载荷');

    const retry = retryPersistCommDrafts();
    assert.equal(retry.ok, false, '读仍失败时重试必须失败');
    assert.equal(sessionStorage.getItem(COMM_KEY), before, '重试不得用空对象覆盖');
    assert.notEqual(getCommStorageStatus().state, 'ok');
  } finally {
    setCommStorageDriverForTests(null);
  }
});

test('FIX07d-8 水合读失败后恢复：未触碰字段不得用空桶覆盖', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-8');
  activateCommBufferContext(key);
  setQuestionDraft('keep-me');
  setRevisionDraft('g-keep', 'rev-keep');
  const before = sessionStorage.getItem(COMM_KEY);

  // 强制丢内存并以 getItem 抛错水合
  resetEditBuffersForTests();
  sessionStorage.setItem(COMM_KEY, before);
  setCommStorageDriverForTests({
    getItem: (k) => {
      if (k === COMM_KEY) throw new Error('hydrate boom');
      return sessionStorage.getItem(k);
    },
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  });
  try {
    activateCommBufferContext(key);
    assert.equal(getQuestionDraft(), '');
    assert.equal(getCommStorageStatus().state, 'read_error');
  } finally {
    setCommStorageDriverForTests(null);
  }
  // 恢复可读、不编辑、直接重试
  const retry = retryPersistCommDrafts();
  assert.equal(retry.ok, true);
  const after = sessionStorage.getItem(COMM_KEY);
  assert.ok(after.includes('keep-me'), '未触碰空桶不得覆盖原稿');
  assert.ok(after.includes('rev-keep'));
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'keep-me');
  assert.equal(getRevisionDraft('g-keep', ''), 'rev-keep');
});

test('FIX07d-9 故障期间只新写一字段：恢复后与旧其它字段合并', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-9');
  activateCommBufferContext(key);
  setQuestionDraft('old-question');
  setRevisionDraft('g-1', 'old-revision');
  setTeacherReplyDraft('th-1', 'old-reply');
  const before = sessionStorage.getItem(COMM_KEY);

  resetEditBuffersForTests();
  sessionStorage.setItem(COMM_KEY, before);
  setCommStorageDriverForTests({
    getItem: (k) => {
      if (k === COMM_KEY) throw new Error('write-path read fail');
      return sessionStorage.getItem(k);
    },
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  });
  try {
    activateCommBufferContext(key);
    setQuestionDraft('new-question-only');
    assert.equal(getCommStorageStatus().state, 'read_error');
    assert.equal(sessionStorage.getItem(COMM_KEY), before);
  } finally {
    setCommStorageDriverForTests(null);
  }
  const retry = retryPersistCommDrafts();
  assert.equal(retry.ok, true, JSON.stringify(retry));
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'new-question-only');
  assert.equal(getRevisionDraft('g-1', ''), 'old-revision', '同上下文未触碰返修应保留');
  assert.equal(getTeacherReplyDraft('th-1', ''), 'old-reply');
});

test('FIX07d-10 多学生上下文不串稿', () => {
  resetEditBuffersForTests();
  const keyA = ctxKey('F07d-10', 'stu-A');
  const keyB = ctxKey('F07d-10', 'stu-B');
  activateCommBufferContext(keyA);
  setQuestionDraft('from-A');
  setRevisionDraft('g-a', 'rev-A');
  activateCommBufferContext(keyB);
  setQuestionDraft('from-B');
  setTeacherReplyDraft('th-b', 'reply-B');

  simulateModuleRefresh(keyA);
  assert.equal(getQuestionDraft(), 'from-A');
  assert.equal(getRevisionDraft('g-a', ''), 'rev-A');
  assert.equal(getTeacherReplyDraft('th-b', ''), '');

  simulateModuleRefresh(keyB);
  assert.equal(getQuestionDraft(), 'from-B');
  assert.equal(getRevisionDraft('g-a', ''), '');
  assert.equal(getTeacherReplyDraft('th-b', ''), 'reply-B');
});

test('FIX07d-11 配额失败→恢复→重试保存最新稿（既有控制保留）', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-11');
  activateCommBufferContext(key);
  setQuestionDraft('before-quota');
  const mem = Object.create(null);
  setCommStorageDriverForTests({
    getItem: (k) => (k in mem ? mem[k] : sessionStorage.getItem(k)),
    setItem: (k, v) => {
      if (k === COMM_KEY) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      mem[k] = String(v);
      sessionStorage.setItem(k, v);
    },
    removeItem: (k) => { delete mem[k]; sessionStorage.removeItem(k); },
  });
  try {
    setQuestionDraft('latest-after-quota');
    assert.equal(getCommStorageStatus().state, 'quota');
    assert.equal(getQuestionDraft(), 'latest-after-quota');
  } finally {
    setCommStorageDriverForTests(null);
  }
  const retry = retryPersistCommDrafts();
  assert.equal(retry.ok, true);
  simulateModuleRefresh(key);
  assert.equal(getQuestionDraft(), 'latest-after-quota');
});

test('FIX07d-12 导出在读失败时不静默覆盖原载荷', () => {
  resetEditBuffersForTests();
  const key = ctxKey('F07d-12');
  activateCommBufferContext(key);
  setQuestionDraft('export-guard');
  const before = sessionStorage.getItem(COMM_KEY);
  setCommStorageDriverForTests({
    getItem: (k) => {
      if (k === COMM_KEY) throw new Error('export read fail');
      return sessionStorage.getItem(k);
    },
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  });
  try {
    const snap = exportCommDraftRecovery();
    assert.ok(snap.memoryDrafts);
    assert.equal(sessionStorage.getItem(COMM_KEY), before, '导出不得改写存储');
    const retry = retryPersistCommDrafts();
    assert.equal(retry.ok, false);
    assert.equal(sessionStorage.getItem(COMM_KEY), before);
  } finally {
    setCommStorageDriverForTests(null);
  }
});

console.log(`\nplugin-fix07d: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
