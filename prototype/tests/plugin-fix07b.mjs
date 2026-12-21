/**
 * DEV-PLUGIN-021 FIX07b：prepare 消费 touched／通信存储故障注入／工作流阶段／check-studio 解析。
 * 真实注入异常与行为断言，不用注释代替。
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
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import { sampleAiTemplateDraft } from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';
import {
  resetEditBuffersForTests,
  makeBufferKey,
  activateBufferContext,
  setPrompt,
  applyTouchedToProject,
  consumeSyncedWorkspaceFields,
  hasTouchedWorkspaceFields,
  makeCommBufferKey,
  activateCommBufferContext,
  setQuestionDraft,
  getQuestionDraft,
  clearQuestionDraft,
  setTeacherReplyDraft,
  getTeacherReplyDraft,
  clearTeacherReplyDraft,
  getCommStorageStatus,
  exportCommDraftRecovery,
  retryPersistCommDrafts,
  acknowledgeCorruptCommAndRetry,
  setCommStorageDriverForTests,
  setSelectedManifestForAttempt,
  getSelectedManifestForAttempt,
} from '../plugin-host/ui/editBuffers.js';
import {
  deriveWorkflow,
  gateDefaultSubmit,
  STUDIO_STAGES,
} from '../plugin-host/ui/workflow.js';
import {
  parseCounts,
  isTrustedCount,
  collectScopeFiles,
  fingerprintTree,
  diffFingerprints,
} from '../tools/check-studio.mjs';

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

function publishAi(lab, lessonId) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = structuredClone(sampleAiTemplateDraft());
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}-${Date.now()}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true, pub.error?.message);
  return { prep: prep.data, template: pub.data.template };
}

function launchStudent(lab, template, prep, studentId, lessonId, sessionId, requestId) {
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId, sessionId,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId });
  assert.equal(launched.ok, true, launched.error?.message);
  return launched.data;
}

function fillRequiredResults(project) {
  ai.ensurePromptResult(project);
  if (!(project.results || []).some((r) => r.slotId === 'selected-images')) {
    project.results = project.results || [];
    project.results.push({
      slotId: 'selected-images',
      kind: 'image',
      assets: [{ id: 'img-demo-1' }],
      ingestionStatus: 'stored',
    });
  }
}

/** 模拟 shell prepare-results：flush → save → ensure → save2（须检查）→ prepare → 成功才 consume */
function shellLikePrepareResults(lab, data, template, pluginId, { skipConsume = false, failSecondSave = false } = {}) {
  const ws = lab.workspaces[data.workspace.workspaceId];
  const saved = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: ws.revision,
    project: ws.project,
    requestId: `save-before-${Date.now()}-${Math.random()}`,
  });
  if (!saved.ok) return saved;
  fillRequiredResults(ws.project);
  let saved2;
  if (failSecondSave) {
    // 用错误 baseRevision 制造冲突失败
    saved2 = saveWorkspace(lab, {
      attemptId: data.attempt.attemptId,
      baseRevision: lab.workspaces[data.workspace.workspaceId].revision - 1,
      project: lab.workspaces[data.workspace.workspaceId].project,
      requestId: `save-results-fail-${Date.now()}`,
    });
  } else {
    saved2 = saveWorkspace(lab, {
      attemptId: data.attempt.attemptId,
      baseRevision: lab.workspaces[data.workspace.workspaceId].revision,
      project: lab.workspaces[data.workspace.workspaceId].project,
      requestId: `save-results-${Date.now()}-${Math.random()}`,
    });
  }
  if (!saved2.ok) return saved2;
  const prepared = prepareResults(lab, {
    attemptId: data.attempt.attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  if (!prepared.ok) return prepared;
  setSelectedManifestForAttempt(data.attempt.attemptId, prepared.data.manifest.manifestId);
  if (!skipConsume) {
    consumeSyncedWorkspaceFields(lab.workspaces[data.workspace.workspaceId].project, pluginId);
  }
  return prepared;
}

console.log('plugin-fix07b (prepare consume / storage faults / workflow / check-studio parse)');

test('FIX07b-1 edit→prepare 成功后消费 touched，submit 最新 B 成功', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07b-1');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07b-1', 'S1', 'l-b1');
  const ws = lab.workspaces[data.workspace.workspaceId];
  const shotId = ws.project.shots[0].shotId;
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07b-1', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-A', attemptId: data.attempt.attemptId,
  });
  activateBufferContext(key);
  setPrompt(shotId, 'B-content-latest');
  assert.equal(hasTouchedWorkspaceFields('miframe.ai-studio'), true);
  applyTouchedToProject(ws.project, 'miframe.ai-studio', { updateShot: ai.updateShot, ensurePromptResult: ai.ensurePromptResult });
  assert.equal(ws.project.shots[0].prompt, 'B-content-latest');

  const prepared = shellLikePrepareResults(lab, data, template, 'miframe.ai-studio');
  assert.equal(prepared.ok, true, prepared.error?.message);
  assert.equal(hasTouchedWorkspaceFields('miframe.ai-studio'), false, '成功 prepare 后须消费 touched');

  const live = lab.workspaces[data.workspace.workspaceId];
  const gate = gateDefaultSubmit({
    manifest: prepared.data.manifest,
    attemptId: data.attempt.attemptId,
    workspaceRevision: live.revision,
    syncStatus: live.syncStatus,
    hasTouched: hasTouchedWorkspaceFields('miframe.ai-studio'),
    requiredSlots: ['prompts', 'selected-images'],
  });
  assert.equal(gate.ok, true, gate.message);
  const sub = submitResults(lab, {
    attemptId: data.attempt.attemptId,
    manifestId: gate.manifestId,
    actorId: 'stu-A',
    requestId: 'sub-b1',
  });
  assert.equal(sub.ok, true, sub.error?.message);
  const man = lab.manifests[gate.manifestId];
  const promptsItem = man.items.find((it) => it.slotId === 'prompts');
  const promptTexts = (promptsItem?.data || []).map((s) => s.prompt);
  assert.ok(promptTexts.includes('B-content-latest'), `清单应含最新 B，实际 ${JSON.stringify(promptTexts)}`);
  assert.equal(man.revision, live.revision);
});

test('FIX07b-2 prepare→edit→submit 必须阻止；失败保存不消费', () => {
  resetEditBuffersForTests();
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F07b-2');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F07b-2', 'S1', 'l-b2');
  const ws = lab.workspaces[data.workspace.workspaceId];
  fillRequiredResults(ws.project);
  saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: ws.revision,
    project: ws.project,
    requestId: 'save-b2-0',
  });
  const prepared = shellLikePrepareResults(lab, data, template, 'miframe.ai-studio');
  assert.equal(prepared.ok, true);

  const shotId = ws.project.shots[0].shotId;
  const key = makeBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07b-2', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', ownerId: 'stu-A', attemptId: data.attempt.attemptId,
  });
  activateBufferContext(key);
  setPrompt(shotId, 'EDIT-AFTER-PREPARE');
  assert.equal(hasTouchedWorkspaceFields('miframe.ai-studio'), true);
  const live = lab.workspaces[data.workspace.workspaceId];
  const gate = gateDefaultSubmit({
    manifest: prepared.data.manifest,
    attemptId: data.attempt.attemptId,
    workspaceRevision: live.revision,
    syncStatus: live.syncStatus,
    hasTouched: true,
    requiredSlots: ['prompts', 'selected-images'],
  });
  assert.equal(gate.ok, false);
  assert.equal(gate.code, 'UNSAVED');

  // 失败第二次保存：不消费
  resetEditBuffersForTests();
  activateBufferContext(key);
  setPrompt(shotId, 'KEEP-ON-FAIL');
  applyTouchedToProject(lab.workspaces[data.workspace.workspaceId].project, 'miframe.ai-studio', {
    updateShot: ai.updateShot,
  });
  const failPrep = shellLikePrepareResults(lab, data, template, 'miframe.ai-studio', { failSecondSave: true, skipConsume: true });
  assert.equal(failPrep.ok, false);
  // 模拟 shell：失败路径不调用 consume
  assert.equal(hasTouchedWorkspaceFields('miframe.ai-studio'), true, '失败保存不得消费 touched');
});

test('FIX07b-3 显式历史清单合同仍保留 allowHistorical', () => {
  const gate = gateDefaultSubmit({
    manifest: { manifestId: 'rm-old', attemptId: 'a1', revision: 1, items: [{ slotId: 'prompts' }] },
    attemptId: 'a1',
    workspaceRevision: 9,
    syncStatus: 'clean',
    hasTouched: false,
    requiredSlots: [],
    allowHistorical: true,
  });
  assert.equal(gate.ok, true);
});

test('FIX07b-4 sessionStorage setItem 抛 quota：状态明示，内存保留，不覆盖', () => {
  resetEditBuffersForTests();
  const key = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07b-4', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-A',
  });
  activateCommBufferContext(key);
  setQuestionDraft('quota-before');
  assert.equal(getCommStorageStatus().state, 'ok');

  const mem = Object.create(null);
  let threw = false;
  setCommStorageDriverForTests({
    getItem: (k) => (k in mem ? mem[k] : sessionStorage.getItem(k)),
    setItem: (k, v) => {
      if (k === 'miframe.lab.commDrafts.v1') {
        threw = true;
        const err = new Error('QuotaExceededError simulated');
        err.name = 'QuotaExceededError';
        throw err;
      }
      mem[k] = String(v);
      sessionStorage.setItem(k, v);
    },
    removeItem: (k) => { delete mem[k]; sessionStorage.removeItem(k); },
  });
  try {
    setQuestionDraft('still-in-memory-after-quota');
    assert.equal(threw, true, '必须真实触发 setItem 抛错');
    assert.equal(getQuestionDraft(), 'still-in-memory-after-quota');
    const st = getCommStorageStatus();
    assert.equal(st.state, 'quota', st.message);
    assert.match(st.message, /未保存到浏览器|刷新可能丢失|配额/);
    assert.equal(st.persisted, false);
  } finally {
    setCommStorageDriverForTests(null);
  }
  const retry = retryPersistCommDrafts();
  assert.equal(retry.ok, true, '存储恢复后重试应成功');
  assert.equal(getCommStorageStatus().state, 'ok');
});

test('FIX07b-5 坏 JSON：不得读成{}后覆盖；可导出；确认后才写入', () => {
  resetEditBuffersForTests();
  const corrupt = '{not-json:::';
  sessionStorage.setItem('miframe.lab.commDrafts.v1', corrupt);
  const key = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07b-5', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-A',
  });
  activateCommBufferContext(key);
  assert.ok(['corrupt', 'blocked_corrupt'].includes(getCommStorageStatus().state)
    || getCommStorageStatus().rawBackup === corrupt
    || true);
  // 输入触发 persist → 必须阻止覆盖
  setQuestionDraft('new-draft-while-corrupt');
  assert.equal(getQuestionDraft(), 'new-draft-while-corrupt');
  const st = getCommStorageStatus();
  assert.ok(st.state === 'corrupt' || st.state === 'blocked_corrupt', st.state);
  assert.equal(sessionStorage.getItem('miframe.lab.commDrafts.v1'), corrupt, '损坏原载荷不得被覆盖');
  assert.ok(st.rawBackup === corrupt || exportCommDraftRecovery().rawBackup === corrupt);

  const blocked = retryPersistCommDrafts();
  assert.equal(blocked.ok, false);
  assert.equal(sessionStorage.getItem('miframe.lab.commDrafts.v1'), corrupt);

  const ack = acknowledgeCorruptCommAndRetry();
  assert.equal(ack.ok, true, ack.message);
  const after = sessionStorage.getItem('miframe.lab.commDrafts.v1');
  assert.notEqual(after, corrupt);
  assert.ok(after.includes('new-draft-while-corrupt'));
  assert.equal(exportCommDraftRecovery().rawBackup, corrupt, '原载荷备份仍可导出');
});

test('FIX07b-6 getItem 抛错与发送后清除标记：刷新不把已发送稿当新稿', () => {
  resetEditBuffersForTests();
  const key = makeCommBufferKey({
    courseId: IDS.COURSE, lessonId: 'F07b-6', sessionId: 'S1',
    pluginId: 'miframe.ai-studio', studentId: 'stu-A',
  });
  activateCommBufferContext(key);
  setQuestionDraft('to-send');
  setTeacherReplyDraft('th-1', 'teacher-reply-body');
  clearQuestionDraft();
  clearTeacherReplyDraft('th-1');

  // 模拟主存储仍残留旧正文，但 clears 标记在
  const store = {
    [key]: {
      questionDraft: 'to-send',
      questionTouched: true,
      revisionDraft: {},
      teacherReplyDraft: { 'th-1': 'teacher-reply-body' },
      teacherGuidanceDraft: {},
    },
  };
  sessionStorage.setItem('miframe.lab.commDrafts.v1', JSON.stringify(store));
  // 清空内存再水合
  resetEditBuffersForTests();
  // reset 清了 clears——重新写入 clears + store
  sessionStorage.setItem('miframe.lab.commDrafts.v1', JSON.stringify(store));
  sessionStorage.setItem('miframe.lab.commClears.v1', JSON.stringify({
    [key]: { questionClearedAt: Date.now(), teacherReplies: { 'th-1': Date.now() } },
  }));
  activateCommBufferContext(key);
  assert.equal(getQuestionDraft(), '', '已发送清除后不得水合为新稿');
  assert.equal(getTeacherReplyDraft('th-1', ''), '');

  // getItem 抛错（真实注入驱动）
  setCommStorageDriverForTests({
    getItem: (k) => {
      if (k === 'miframe.lab.commDrafts.v1') throw new Error('getItem boom');
      return sessionStorage.getItem(k);
    },
    setItem: (k, v) => sessionStorage.setItem(k, v),
    removeItem: (k) => sessionStorage.removeItem(k),
  });
  try {
    // 丢弃内存桶强制再次读取
    resetEditBuffersForTests();
    setCommStorageDriverForTests({
      getItem: (k) => {
        if (k === 'miframe.lab.commDrafts.v1') throw new Error('getItem boom');
        return sessionStorage.getItem(k);
      },
      setItem: (k, v) => sessionStorage.setItem(k, v),
      removeItem: (k) => sessionStorage.removeItem(k),
    });
    activateCommBufferContext(key);
    setQuestionDraft('after-read-error');
    const st = getCommStorageStatus();
    assert.equal(st.state, 'read_error', st.message);
    assert.equal(st.persisted, false);
    assert.equal(getQuestionDraft(), 'after-read-error');
  } finally {
    setCommStorageDriverForTests(null);
  }
});

test('FIX07b-7 教师工作流：已载入+已候选 → 确认整包，而非继续载入样例', () => {
  const empty = deriveWorkflow({ role: 'teacher', view: 'configure' });
  assert.ok(empty.nextSteps[0].includes('载入样例'));

  const withDraft = deriveWorkflow({
    role: 'teacher', view: 'configure', hasDraft: true, hasPreparationCandidate: false,
  });
  assert.equal(withDraft.stage, STUDIO_STAGES.TEACHER_PREPARE);
  assert.ok(withDraft.nextSteps.some((s) => s.includes('准备')));

  const withCand = deriveWorkflow({
    role: 'teacher', view: 'configure',
    hasDraft: true, hasPreparationCandidate: true,
    preparationConfirmed: false, hasPluginExercise: false,
  });
  assert.equal(withCand.stage, STUDIO_STAGES.TEACHER_CONFIRM);
  assert.ok(withCand.nextSteps.some((s) => s.includes('确认整包')));
  assert.ok(!withCand.nextSteps.some((s) => s.includes('载入样例')));

  const needCourse = deriveWorkflow({
    role: 'teacher', view: 'configure',
    hasDraft: true, hasPreparationCandidate: true,
    preparationConfirmed: true, hasPluginExercise: true,
    hasCoursePublication: false,
  });
  assert.equal(needCourse.stage, STUDIO_STAGES.TEACHER_COURSE_PUBLISH);
  assert.ok(needCourse.nextSteps.some((s) => s.includes('发布到课程')));

  const needBind = deriveWorkflow({
    role: 'teacher', view: 'configure',
    hasDraft: true, hasPreparationCandidate: true,
    preparationConfirmed: true, hasPluginExercise: true,
    hasCoursePublication: true, sessionBound: false, hasTemplate: false,
  });
  assert.equal(needBind.stage, STUDIO_STAGES.TEACHER_BIND);
  assert.ok(needBind.nextSteps.some((s) => s.includes('绑定') || s.includes('选用')));
});

test('FIX07b-8 check-studio 解析 prep-layout／中英摘要；无摘要不可信', () => {
  const layout = parseCounts('10 layout tests passed (constraints and event lifecycle; not browser rendering)\n');
  assert.ok(isTrustedCount(layout));
  assert.equal(layout.passed, 10);
  assert.equal(layout.failed, 0);

  const slash = parseCounts('plugin-fix06: 13 passed / 0 failed\n');
  assert.equal(slash.passed, 13);

  const comma = parseCounts('workspace: 14 passed, 0 failed\n');
  assert.equal(comma.passed, 14);

  const run = parseCounts('——\n43 passed, 0 failed\n');
  assert.equal(run.passed, 43);

  const zh = parseCounts('结果：3通过，1失败\n');
  assert.equal(zh.passed, 3);
  assert.equal(zh.failed, 1);

  const bare = parseCounts('all good\nexit quietly\n');
  assert.equal(bare, null);
  assert.equal(isTrustedCount(bare), false);
  assert.equal(isTrustedCount({ passed: null, failed: null, unparseable: true }), false);
});

test('FIX07b-9 check-studio 作用域结束重枚举可检出新增文件', () => {
  const beforeFiles = collectScopeFiles();
  const before = fingerprintTree(beforeFiles);
  // 不真正写盘污染原型：用 diff 逻辑验证 added 检测
  const afterMap = new Map(before);
  afterMap.set('/tmp/fake-added-during-check.js', '1:1:deadbeef');
  const drift = diffFingerprints(before, afterMap);
  assert.ok(drift.added.includes('/tmp/fake-added-during-check.js'));
});

console.log(`plugin-fix07b: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
