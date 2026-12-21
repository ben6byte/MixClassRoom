import { runWorkbenchDomainTests } from './workbench-domain.mjs';
import { runPrepIntegrationTests } from './prep-integration.mjs';
/**
 * Node 内置测试：投影、发布不可变、课堂绑定、断线／冲突／故障切换／场景切换回归。
 */
import { strict as assert } from 'node:assert';
import { createBaselineFixture } from '../js/data/fixture.js';
import { IDS } from '../js/data/ids.js';
import {
  projectBlockForStudent,
  projectStudentPreview,
  projectScreenCast,
  assertNoTeacherLeak,
} from '../js/domain/projection.js';
import * as draftDom from '../js/domain/draft.js';
import * as publishDom from '../js/domain/publish.js';
import * as classDom from '../js/domain/classroom.js';
import { getState, resetDemo, patchState, loadFromStorage } from '../js/services/store.js';
import { migrateState, normalizeLayout } from '../js/domain/migrate.js';
import { STORAGE_KEY } from '../js/data/ids.js';
import * as api from '../js/services/mockApi.js';

/** Node 无浏览器 localStorage 时提供内存实现 */
if (typeof globalThis.localStorage === 'undefined') {
  const mem = Object.create(null);
  globalThis.localStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => {
      mem[k] = String(v);
    },
    removeItem: (k) => {
      delete mem[k];
    },
    clear: () => {
      for (const k of Object.keys(mem)) delete mem[k];
    },
  };
}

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

console.log('projection');
test('学生投影不包含教师提示与知识 090', () => {
  const state = createBaselineFixture();
  const tipBlock = state.draft.blocks.find((b) => b.id === IDS.BLOCK_020);
  const refBlock = state.draft.blocks.find((b) => b.id === IDS.BLOCK_090);
  const task = state.draft.blocks.find((b) => b.id === IDS.BLOCK_030);

  assert.equal(projectBlockForStudent(tipBlock, { knowledge: state.knowledge }), null);
  assert.equal(projectBlockForStudent(refBlock, { knowledge: state.knowledge }), null);

  const projected = projectBlockForStudent(task, { knowledge: state.knowledge });
  assert.ok(projected);
  assert.ok(assertNoTeacherLeak(projected));
  assert.ok(projected.knowledgeRefs.every((r) => r.id !== IDS.KNOWLEDGE_090));
  assert.ok(projected.knowledgeRefs.some((r) => r.id === IDS.KNOWLEDGE_001));
});

test('未开放答案时 quiz 投影不含 explanation', () => {
  const state = createBaselineFixture();
  const quiz = state.draft.blocks.find((b) => b.id === IDS.BLOCK_012);
  const p = projectBlockForStudent(quiz, {
    knowledge: state.knowledge,
    answerRevealed: false,
    activityById: Object.fromEntries(state.activities.map((a) => [a.id, a])),
  });
  assert.ok(p);
  assert.equal(p.answer, undefined);
});

test('学生预览与投屏均不含私密字段', () => {
  const state = createBaselineFixture();
  const preview = projectStudentPreview(state);
  assert.equal(preview.teacherTipsIncluded, false);
  assert.equal(preview.privateNotesIncluded, false);
  for (const b of preview.blocks) assert.ok(assertNoTeacherLeak(b));

  const session = state.sessions[IDS.SESSION_001];
  const cast = projectScreenCast(state, session);
  assert.equal(cast.excluded.teacherTips, true);
  for (const b of cast.blocks) {
    assert.ok(assertNoTeacherLeak(b));
    assert.ok(b.id !== IDS.BLOCK_020 && b.id !== IDS.BLOCK_090);
  }
});

console.log('draft / publish');
test('编辑草稿不修改已发布 V1 快照', () => {
  const state = createBaselineFixture();
  const v1Json = JSON.stringify(state.publications[0].blockSnapshot);
  const r = draftDom.updateBlockStudentBody(state.draft, IDS.BLOCK_030, '改写后的任务');
  assert.ok(r.ok);
  assert.equal(JSON.stringify(state.publications[0].blockSnapshot), v1Json);
});

test('发布检查阻断时不生成成功记录', () => {
  const state = createBaselineFixture();
  const blocked = publishDom.publishDraft(state, {
    requestId: 'req-blocked',
    checkOptions: { forceMissingClass: true },
  });
  assert.equal(blocked.ok, false);
  assert.ok(!state.publications.some((p) => p.id === IDS.RELEASE_002));
});

test('发布 V2 快照不可变，且同 requestId 去重', () => {
  const state = createBaselineFixture();
  const first = publishDom.publishDraft(state, { requestId: 'req-v2-test' });
  assert.ok(first.ok);
  assert.equal(first.data.deduped, false);

  const stateAfter = {
    ...state,
    publications: [...state.publications, first.data.publication],
    draft: first.data.draft,
  };

  const edited = draftDom.updateBlockStudentBody(
    stateAfter.draft,
    IDS.BLOCK_030,
    '发布后继续改草稿',
  );
  assert.ok(edited.ok);
  const v2Body = first.data.publication.blockSnapshot.find((b) => b.id === IDS.BLOCK_030)
    .studentContent.body;
  assert.notEqual(
    edited.data.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    v2Body,
  );
  assert.ok(publishDom.assertPublicationImmutable(first.data.publication, edited.data.blocks));

  const again = publishDom.publishDraft(stateAfter, { requestId: 'req-v2-test' });
  assert.ok(again.ok);
  assert.equal(again.data.deduped, true);
});

test('保存失败保留编辑内容且不提升成功状态', () => {
  const state = createBaselineFixture();
  let d = draftDom.updateBlockStudentBody(state.draft, IDS.BLOCK_030, '保留这段文字').data;
  d = draftDom.beginSave(d, d.revision).data;
  const failed = draftDom.failSave(d, '模拟失败');
  assert.ok(failed.ok);
  assert.equal(failed.data.status, 'error');
  assert.equal(
    failed.data.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    '保留这段文字',
  );
});

test('未解决 conflict 时发布检查阻断且 publish 失败，保留冲突与正文', () => {
  resetDemo();
  api.setFaultMode('DEMO-SCENARIO-VERSION-CONFLICT');
  const bodyBefore = getState().draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body;
  const save = api.saveDraft();
  assert.equal(save.ok, false);
  assert.equal(getState().draft.status, 'conflict');
  assert.ok(draftDom.hasUnresolvedConflict(getState().draft));

  const check = api.checkPublish();
  assert.ok(check.ok);
  assert.equal(check.data.status, 'blocked');
  assert.ok(check.data.issues.some((i) => i.code === 'DRAFT_CONFLICT'));

  const pub = api.publishV2();
  assert.equal(pub.ok, false);
  assert.ok(pub.error.type === 'conflict' || pub.error.type === 'validation');
  assert.equal(getState().draft.status, 'conflict');
  assert.equal(
    getState().draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    bodyBefore,
  );
  assert.ok(!getState().publications.some((p) => p.id === IDS.RELEASE_002));

  const resolved = api.resolveConflict();
  assert.ok(resolved.ok);
  assert.equal(draftDom.hasUnresolvedConflict(getState().draft), false);
});

test('完整路径：冲突后继续编辑仍阻断发布；合并并保存后才可发布；保存失败与未保存语义一致', () => {
  resetDemo();
  api.setFaultMode('DEMO-SCENARIO-VERSION-CONFLICT');
  assert.equal(api.saveDraft().ok, false);
  const remote = getState().draft.conflictRemoteRevision;
  assert.ok(Number.isFinite(remote));

  // 不解决冲突，直接改正文
  const editedBody = '冲突未解决时继续修改的任务说明';
  const edit = api.editTaskBody(editedBody);
  assert.ok(edit.ok);
  const afterEdit = getState().draft;
  assert.ok(draftDom.hasUnresolvedConflict(afterEdit));
  assert.equal(afterEdit.conflictRemoteRevision, remote);
  assert.equal(afterEdit.status, 'conflict');
  assert.equal(afterEdit.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body, editedBody);

  // 仅看 status=dirty 的旧逻辑会放行；现在必须以标志阻断
  const checkWhileConflict = api.checkPublish();
  assert.equal(checkWhileConflict.data.status, 'blocked');
  assert.ok(checkWhileConflict.data.issues.some((i) => i.code === 'DRAFT_CONFLICT'));
  assert.equal(api.publishV2().ok, false);
  assert.ok(!getState().publications.some((p) => p.id === IDS.RELEASE_002));
  assert.ok(draftDom.hasUnresolvedConflict(getState().draft));
  assert.equal(
    getState().draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    editedBody,
  );

  // 显式合并 → 仍未保存 → 阻断
  assert.ok(api.resolveConflict().ok);
  assert.equal(draftDom.hasUnresolvedConflict(getState().draft), false);
  assert.equal(getState().draft.status, 'dirty');
  const checkUnsaved = api.checkPublish();
  assert.equal(checkUnsaved.data.status, 'blocked');
  assert.ok(checkUnsaved.data.issues.some((i) => i.code === 'DRAFT_UNSAVED'));
  assert.equal(api.publishV2().ok, false);

  // 模拟保存失败 → 与未保存一致阻断
  api.setFaultMode('DEMO-SCENARIO-SAVE-FAIL');
  assert.equal(api.saveDraft().ok, false);
  assert.equal(getState().draft.status, 'error');
  assert.equal(
    getState().draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    editedBody,
  );
  const checkSaveFail = api.checkPublish();
  assert.equal(checkSaveFail.data.status, 'blocked');
  assert.ok(checkSaveFail.data.issues.some((i) => i.code === 'DRAFT_SAVE_ERROR'));
  assert.equal(api.publishV2().ok, false);

  // 关闭故障、成功保存后才可发布
  api.setFaultMode(null);
  assert.ok(api.saveDraft().ok);
  assert.ok(draftDom.isDraftReadyToPublish(getState().draft));
  const checkReady = api.checkPublish();
  assert.equal(checkReady.data.status, 'ready');
  const pub = api.publishV2();
  assert.ok(pub.ok);
  assert.equal(pub.data.publication.id, IDS.RELEASE_002);
  assert.equal(
    getState().publications.find((p) => p.id === IDS.RELEASE_002).blockSnapshot.find((b) => b.id === IDS.BLOCK_030)
      .studentContent.body,
    editedBody,
  );
});

console.log('classroom');
test('已有会话 001 拒绝绑定非 V1 发布版', () => {
  const state = createBaselineFixture();
  const session = { ...state.sessions[IDS.SESSION_001], status: 'not_started' };
  const r = classDom.startSession(session, IDS.RELEASE_002);
  assert.equal(r.ok, false);
  assert.equal(r.error.type, 'forbidden');
});

test('新课堂可绑定 V2；导航切换不改活动开放', () => {
  const state = createBaselineFixture();
  const pub = publishDom.publishDraft(state, { requestId: 'req-for-session' });
  assert.ok(pub.ok);
  const started = classDom.startSession(state.sessions[IDS.SESSION_002], IDS.RELEASE_002);
  assert.ok(started.ok);
  const opened = classDom.setActivityRun(started.data, IDS.ACTIVITY_002, {
    status: 'open',
    answeringEnabled: true,
  });
  const nav = classDom.setNavigationMode(opened.data, 'free_learn');
  assert.ok(classDom.activityIndependentOfNavigation(opened.data, nav.data));
  assert.equal(nav.data.activityRuns[IDS.ACTIVITY_002].status, 'open');
});

test('完整路径：冲突解决不得抹掉断线归属；关闭故障按 faultSessionId 恢复遗留离线', () => {
  resetDemo();
  api.switchTeachScenario('existing');

  // VERSION-CONFLICT → 保存形成冲突
  api.setFaultMode('DEMO-SCENARIO-VERSION-CONFLICT');
  assert.equal(api.saveDraft().ok, false);
  assert.ok(draftDom.hasUnresolvedConflict(getState().draft));

  // 再注入断线并绑定 001
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultMode, 'DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'offline');
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'live');

  // resolveConflict 只清冲突模拟，必须保留断线归属
  assert.ok(api.resolveConflict().ok);
  assert.equal(draftDom.hasUnresolvedConflict(getState().draft), false);
  assert.equal(getState().ui.faultMode, 'DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'offline');

  // 关闭故障：按 faultSessionId 恢复连接，并清空归属元数据
  api.setFaultMode(null);
  assert.equal(getState().ui.faultMode, null);
  assert.equal(getState().ui.faultSessionId, null);
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'live');
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
  assert.equal(api.isLiveDisconnected(getState().sessions[IDS.SESSION_001]), false);
  const nav = api.changeNavMode('free_learn');
  assert.ok(nav.ok, nav.error?.message);
  assert.equal(getState().sessions[IDS.SESSION_001].navigationMode, 'free_learn');

  // retrySave 不得清断线归属：先再断线，再切 SAVE-FAIL 后 retry
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  api.setFaultMode('DEMO-SCENARIO-SAVE-FAIL');
  assert.equal(getState().ui.faultSessionId, null); // 切走断线时已按归属恢复
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  api.editTaskBody(getState().draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body + '·');
  // 直接 retrySave：仅当 fault 为 SAVE-FAIL 才清；当前为 DISCONNECTED，应保持
  api.retrySave();
  assert.equal(getState().ui.faultMode, 'DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);
  api.setFaultMode(null);
});

test('遗留元数据：faultMode 已空但 faultSessionId 仍在时，setFaultMode(null) 可恢复；ended 不复活', () => {
  resetDemo();
  api.switchTeachScenario('existing');
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);

  // 模拟错误路径：faultMode 被清空但断线副作用与归属仍在
  patchState((s) => ({
    ...s,
    ui: { ...s.ui, faultMode: null },
  }));
  assert.equal(getState().ui.faultMode, null);
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'offline');

  api.setFaultMode(null);
  assert.equal(getState().ui.faultSessionId, null);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
  assert.ok(api.changeNavMode('broadcast').ok);

  // ended 保护：结束后残留归属清理不复活
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  assert.equal(api.endClassroom().ok, false);
  api.setFaultMode(null);
  assert.ok(api.endClassroom().ok);
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'ended');
  patchState((s) => ({
    ...s,
    sessions: {
      ...s.sessions,
      [IDS.SESSION_001]: {
        ...s.sessions[IDS.SESSION_001],
        connectionStatus: 'offline',
      },
    },
    ui: { ...s.ui, faultSessionId: IDS.SESSION_001, faultMode: null },
  }));
  api.setFaultMode(null);
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'ended');
  assert.equal(getState().ui.faultSessionId, null);
});

test('断线时结束课堂与发送求助不得伪成功，草稿保留', () => {
  resetDemo();
  api.switchTeachScenario('existing');
  api.cacheServerSession(IDS.SESSION_001);
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');

  const before = getState();
  assert.equal(before.sessions[IDS.SESSION_001].status, 'live');
  assert.equal(before.sessions[IDS.SESSION_001].connectionStatus, 'offline');

  const thread = before.helpThreads.find((t) => t.id === IDS.HELP_002);
  const draftText = thread.replyDraft;
  const msgCount = thread.messages.length;

  const end = api.endClassroom();
  assert.equal(end.ok, false);
  assert.equal(end.error.type, 'offline');
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'live');

  const reply = api.sendHelpReply(IDS.HELP_002);
  assert.equal(reply.ok, false);
  assert.equal(reply.error.type, 'offline');
  const afterThread = getState().helpThreads.find((t) => t.id === IDS.HELP_002);
  assert.equal(afterThread.messages.length, msgCount);
  assert.equal(afterThread.replyDraft, draftText);

  const nav = api.changeNavMode('free_learn');
  assert.equal(nav.ok, false);
  assert.equal(getState().sessions[IDS.SESSION_001].navigationMode, 'follow_teacher');
});

test('断线后切换到插件失败再关闭，连接恢复且不污染其他会话', () => {
  resetDemo();
  api.switchTeachScenario('existing');
  const session2Before = structuredClone(getState().sessions[IDS.SESSION_002]);

  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'offline');

  api.setFaultMode('DEMO-SCENARIO-PLUGIN-FAIL');
  const mid = getState();
  assert.equal(mid.sessions[IDS.SESSION_001].connectionStatus, 'connected');
  assert.equal(mid.plugin.status, 'failed');
  assert.deepEqual(mid.sessions[IDS.SESSION_002], session2Before);

  const nav = api.changeNavMode('free_learn');
  assert.ok(nav.ok);
  assert.equal(getState().sessions[IDS.SESSION_001].navigationMode, 'free_learn');

  api.setFaultMode(null);
  assert.equal(getState().plugin.status, 'idle');
  assert.equal(getState().plugin.lastError, null);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
  assert.deepEqual(getState().sessions[IDS.SESSION_002], session2Before);
});

test('完整路径：001 断线不影响 002 导航；在 002 恢复只修被注入的 001；不复活已结束课堂', () => {
  resetDemo();
  assert.ok(api.publishV2().ok);

  api.switchTeachScenario('new');
  assert.ok(api.startClassroom(IDS.RELEASE_002).ok);
  assert.equal(getState().sessions[IDS.SESSION_002].status, 'live');
  assert.equal(getState().sessions[IDS.SESSION_002].connectionStatus, 'connected');
  const navModeBefore = getState().sessions[IDS.SESSION_002].navigationMode;

  // 切回 001 注入断线
  api.switchTeachScenario('existing');
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'offline');
  assert.equal(getState().sessions[IDS.SESSION_002].connectionStatus, 'connected');

  // 再切 002：界面为 connected，导航必须成功（不受 001 全局 fault 误伤）
  api.switchTeachScenario('new');
  const s2 = getState().sessions[IDS.SESSION_002];
  assert.equal(s2.connectionStatus, 'connected');
  assert.equal(api.isLiveDisconnected(s2), false);
  const nav = api.changeNavMode('free_learn');
  assert.ok(nav.ok, nav.error?.message);
  assert.equal(getState().sessions[IDS.SESSION_002].navigationMode, 'free_learn');
  assert.notEqual(navModeBefore, 'free_learn');
  // 001 仍保持断线
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'offline');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);

  // 在 002 视图关闭故障：应恢复 001，002 保持自身状态
  api.setFaultMode(null);
  assert.equal(getState().ui.faultMode, null);
  assert.equal(getState().ui.faultSessionId, null);
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'live');
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
  assert.equal(getState().sessions[IDS.SESSION_002].status, 'live');
  assert.equal(getState().sessions[IDS.SESSION_002].connectionStatus, 'connected');
  assert.equal(getState().sessions[IDS.SESSION_002].navigationMode, 'free_learn');

  // 插件／AI 为课程级，不改连接；结束后对已结束课堂注入断线不得复活
  api.setFaultMode('DEMO-SCENARIO-PLUGIN-FAIL');
  assert.equal(getState().plugin.status, 'failed');
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
  assert.equal(getState().sessions[IDS.SESSION_002].connectionStatus, 'connected');
  api.setFaultMode('DEMO-SCENARIO-AI-QUOTA');
  assert.equal(getState().ai.status, 'quota_exceeded');
  assert.equal(getState().plugin.status, 'idle'); // 切换故障先清理插件
  assert.equal(getState().sessions[IDS.SESSION_002].connectionStatus, 'connected');
  api.setFaultMode(null);

  assert.ok(api.endClassroom().ok);
  assert.equal(getState().sessions[IDS.SESSION_002].status, 'ended');
  const endedAt = getState().sessions[IDS.SESSION_002].endedAt;
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  // 已结束课堂不绑定断线
  assert.equal(getState().ui.faultSessionId, null);
  assert.equal(getState().sessions[IDS.SESSION_002].status, 'ended');
  api.switchTeachScenario('existing');
  api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
  assert.equal(getState().ui.faultSessionId, IDS.SESSION_001);
  api.switchTeachScenario('new');
  api.setFaultMode(null);
  assert.equal(getState().sessions[IDS.SESSION_002].status, 'ended');
  assert.equal(getState().sessions[IDS.SESSION_002].endedAt, endedAt);
  assert.equal(getState().sessions[IDS.SESSION_001].connectionStatus, 'connected');
});

test('切换课堂视图不重置已结束的新建课堂；发布列表仍共享', () => {
  resetDemo();
  // 先在备课发布 V2（课程级）
  const published = api.publishV2();
  assert.ok(published.ok);

  api.switchTeachScenario('new');
  const start = api.startClassroom(IDS.RELEASE_002);
  assert.ok(start.ok);
  assert.equal(getState().sessions[IDS.SESSION_002].publicationId, IDS.RELEASE_002);

  const ended = api.endClassroom();
  assert.ok(ended.ok);
  assert.equal(getState().sessions[IDS.SESSION_002].status, 'ended');
  const endedAt = getState().sessions[IDS.SESSION_002].endedAt;

  api.switchTeachScenario('existing');
  assert.equal(getState().sessions[IDS.SESSION_001].publicationId, IDS.RELEASE_001);
  assert.equal(getState().sessions[IDS.SESSION_001].status, 'live');

  api.switchTeachScenario('new');
  const s2 = getState().sessions[IDS.SESSION_002];
  assert.equal(s2.status, 'ended');
  assert.equal(s2.endedAt, endedAt);
  assert.equal(s2.publicationId, IDS.RELEASE_002);
  assert.ok(getState().publications.some((p) => p.id === IDS.RELEASE_002));
});

test('断线排队命令不标记成功；恢复以服务端为准', () => {
  const state = createBaselineFixture();
  let session = state.sessions[IDS.SESSION_001];
  const offline = classDom.setConnectionStatus(session, 'offline');
  const queued = classDom.enqueueCommand(offline.data, {
    type: 'setNavigationMode',
    payload: { mode: 'free_learn' },
  });
  assert.equal(queued.data.pendingCommands[0].status, 'pending_unconfirmed');
  assert.equal(queued.data.navigationMode, 'follow_teacher');

  const server = structuredClone(session);
  server.connectionStatus = 'connected';
  const recovered = classDom.recoverFromServer(queued.data, server);
  assert.equal(recovered.data.pendingCommands.length, 0);
  assert.equal(recovered.data.navigationMode, 'follow_teacher');
});

test('学生重连只改 presence，不复制求助或提交', () => {
  const state = createBaselineFixture();
  const helpCount = state.helpThreads.length;
  const subCount = state.submissions.length;
  const r = classDom.setPresence(state.presence, IDS.SESSION_001, IDS.USER_S02, 'connected');
  assert.ok(r.ok);
  assert.equal(state.helpThreads.length, helpCount);
  assert.equal(state.submissions.length, subCount);
});

test('结束课堂保留 ended 状态且连接离线', () => {
  const state = createBaselineFixture();
  const ended = classDom.endSession(state.sessions[IDS.SESSION_001]);
  assert.ok(ended.ok);
  assert.equal(ended.data.status, 'ended');
  assert.equal(ended.data.connectionStatus, 'offline');
});

console.log('workbench / prep v0.2');
test('制作暂存恢复：换材料后返回内容保留且目录原件不变', () => {
  resetDemo();
  const catId = 'CAT-T-PPT';
  const open1 = api.openCatalogItem(catId);
  assert.ok(open1.ok);
  const stagingId = open1.data.stagingId;
  const title = '讲解页·人物目标改稿';
  const body = '暂存正文：只写转折动作';
  assert.ok(api.saveStagingFromBuffer({ title, body, tip: '私有提示A' }).ok);
  const saved = getState().workbench.stagingDrafts[stagingId];
  assert.equal(saved.title, title);
  assert.equal(saved.block.studentContent.body, body);
  assert.equal(saved.block.teacherTip, '私有提示A');
  const catalogTitle = getState().catalogItems.find((c) => c.id === catId).title;
  assert.equal(catalogTitle, '制作讲解页（PPT）');

  assert.ok(api.openCatalogItem('CAT-M-IMG').ok);
  assert.equal(getState().workbench.mode, 'staging');
  assert.notEqual(getState().workbench.activeStagingId, stagingId);

  assert.ok(api.openCatalogItem(catId).ok);
  assert.equal(getState().workbench.activeStagingId, stagingId);
  assert.equal(getState().workbench.stagingDrafts[stagingId].block.studentContent.body, body);
  assert.equal(getState().catalogItems.find((c) => c.id === catId).title, catalogTitle);
});

test('加入流程→更新实例；复制／移除不污染来源与其他实例', () => {
  resetDemo();
  assert.ok(api.openCatalogItem('CAT-A-DISC').ok);
  const stagingId = getState().workbench.activeStagingId;
  assert.ok(api.saveStagingFromBuffer({ title: '讨论·镜头理由改', body: '讨论提纲一' }).ok);
  const beforeBlocks = getState().draft.blocks.length;
  const v1StagesJson = JSON.stringify(getState().publications[0].stageSnapshot);

  assert.ok(api.insertActiveStaging().ok);
  const newId = getState().draft.selectedBlockId;
  assert.ok(newId);
  assert.equal(getState().draft.blocks.length, beforeBlocks + 1);
  const inStage = getState().draft.stages.find((s) => s.id === 'DEMO-STAGE-IN');
  assert.ok(inStage.blockIds.includes(newId));
  assert.ok(inStage.items.some((it) => (it.blockIds || []).includes(newId)));
  assert.equal(getState().workbench.stagingDrafts[stagingId].block.studentContent.body, '讨论提纲一');

  assert.ok(api.updateCourseFromBuffer({ title: '讨论实例', body: '实例正文独立', tip: '仅此实例' }).ok);
  assert.equal(getState().draft.blocks.find((b) => b.id === newId).studentContent.body, '实例正文独立');
  assert.equal(getState().workbench.stagingDrafts[stagingId].block.studentContent.body, '讨论提纲一');

  const actId = getState().draft.blocks.find((b) => b.id === newId).activityId;
  assert.ok(actId);
  assert.equal(getState().activities.find((a) => a.id === actId).status, 'not_open');

  const copy = api.copySelectedCourseBlock();
  assert.ok(copy.ok);
  const copyId = copy.data;
  assert.notEqual(copyId, newId);
  const copied = getState().draft.blocks.find((b) => b.id === copyId);
  assert.equal(copied.studentContent.body, '实例正文独立');
  assert.notEqual(copied.activityId, actId);
  assert.equal(getState().activities.find((a) => a.id === copied.activityId).status, 'not_open');

  copied.studentContent.body = '副本改写不得回写原实例';
  assert.equal(getState().draft.blocks.find((b) => b.id === newId).studentContent.body, '实例正文独立');

  assert.ok(api.removeSelectedFromFlow('DEMO-STAGE-IN').ok); // removes copy (selected)
  assert.ok(!getState().draft.stages.find((s) => s.id === 'DEMO-STAGE-IN').blockIds.includes(copyId));
  assert.ok(getState().draft.stages.find((s) => s.id === 'DEMO-STAGE-IN').blockIds.includes(newId));
  assert.ok(getState().workbench.stagingDrafts[stagingId]);
  assert.equal(JSON.stringify(getState().publications[0].stageSnapshot), v1StagesJson);
});

test('发布快照含流程与活动；改草稿不影响 V1 课堂；新 V2 含新增块', () => {
  resetDemo();
  const v1Stage = structuredClone(getState().publications[0].stageSnapshot);
  const session1Pub = getState().sessions[IDS.SESSION_001].publicationId;
  assert.equal(session1Pub, IDS.RELEASE_001);

  assert.ok(api.openCatalogItem('CAT-T-PPT').ok);
  assert.ok(api.saveStagingFromBuffer({ title: 'V2 新讲解', body: '新页' }).ok);
  assert.ok(api.insertActiveStaging().ok);
  const addedId = getState().draft.selectedBlockId;
  assert.ok(api.saveDraft().ok);

  // 改流程后 V1 快照不变
  assert.deepEqual(getState().publications[0].stageSnapshot, v1Stage);
  assert.ok(!v1Stage.find((s) => s.id === 'DEMO-STAGE-IN').blockIds.includes(addedId));

  const pub = api.publishV2();
  assert.ok(pub.ok);
  const v2 = getState().publications.find((p) => p.id === IDS.RELEASE_002);
  assert.ok(v2.stageSnapshot);
  assert.ok(v2.activitySnapshot);
  assert.ok(v2.stageSnapshot.find((s) => s.id === 'DEMO-STAGE-IN').blockIds.includes(addedId));
  assert.ok(v2.blockSnapshot.some((b) => b.id === addedId));

  // 已有课堂仍绑 V1
  assert.equal(getState().sessions[IDS.SESSION_001].publicationId, IDS.RELEASE_001);
  api.switchTeachScenario('existing');
  const teachStages = getState().publications.find((p) => p.id === IDS.RELEASE_001).stageSnapshot;
  assert.ok(!teachStages.find((s) => s.id === 'DEMO-STAGE-IN').blockIds.includes(addedId));

  api.switchTeachScenario('new');
  assert.ok(api.startClassroom(IDS.RELEASE_002).ok);
  const s2 = getState().sessions[IDS.SESSION_002];
  assert.equal(s2.publicationId, IDS.RELEASE_002);
  assert.ok(
    getState()
      .publications.find((p) => p.id === IDS.RELEASE_002)
      .stageSnapshot.find((s) => s.id === 'DEMO-STAGE-IN')
      .blockIds.includes(addedId),
  );
});

test('旧存储 0.1.0 迁移：补 workbench／layout／stageSnapshot，不清空草稿正文', () => {
  resetDemo();
  const body = getState().draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body;
  const legacy = createBaselineFixture();
  delete legacy.workbench;
  delete legacy.catalogItems;
  delete legacy.ui.prepLayout;
  legacy.schemaVersion = '0.1.0';
  legacy.publications = legacy.publications.map((p) => {
    const { stageSnapshot, activitySnapshot, ...rest } = p;
    return rest;
  });
  legacy.draft.stages = undefined;
  legacy.ui.prepLayout = { leftWidth: 9999, rightWidth: -3, flowCompact: true };

  const migrated = migrateState(legacy);
  assert.ok(migrated);
  assert.equal(migrated.schemaVersion, '0.2.0');
  assert.equal(migrated.migratedFrom, '0.1.0');
  assert.ok(migrated.workbench);
  assert.ok(migrated.catalogItems.length);
  assert.ok(migrated.draft.stages?.length);
  assert.equal(
    migrated.draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    body,
  );
  assert.ok(migrated.publications[0].stageSnapshot?.length);
  assert.ok(migrated.publications[0].activitySnapshot?.length);
  const layout = normalizeLayout(migrated.ui.prepLayout);
  assert.ok(layout.leftWidth <= 480);
  assert.ok(layout.rightWidth >= 200);
  assert.equal(layout.flowCompact, true);

  localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: '0.1.0', state: legacy }));
  const loaded = loadFromStorage();
  assert.equal(loaded.schemaVersion, '0.2.0');
  assert.equal(
    loaded.draft.blocks.find((b) => b.id === IDS.BLOCK_030).studentContent.body,
    body,
  );
});

test('布局偏好规范化与流程重排同步 blockIds／items', () => {
  resetDemo();
  api.setFlowCompact(true);
  assert.equal(getState().ui.prepLayout.flowCompact, true);
  api.setPrepWidths(180, 240);
  assert.equal(getState().ui.prepLayout.leftWidth, 180);
  assert.equal(getState().ui.prepLayout.rightWidth, 240);
  api.resetPrepWidths();
  assert.equal(getState().ui.prepLayout.leftWidth, 220);

  const stageId = 'DEMO-STAGE-IN';
  const first = getState().draft.stages.find((s) => s.id === stageId).blockIds[0];
  const second = getState().draft.stages.find((s) => s.id === stageId).blockIds[1];
  assert.ok(api.reorderStageBlocks(stageId, second, 'up').ok);
  const after = getState().draft.stages.find((s) => s.id === stageId);
  assert.equal(after.blockIds[0], second);
  assert.equal(after.blockIds[1], first);
  assert.equal(after.items[0].blockIds[0], after.blockIds[0]);
  assert.equal(after.items.length, after.blockIds.length);
  assert.equal(JSON.stringify(getState().unit.stages), JSON.stringify(getState().draft.stages));
});

test('AI 额度失败保留制作与流程；采纳不自动插入', () => {
  resetDemo();
  const stageJson = JSON.stringify(getState().draft.stages);
  assert.ok(api.openCatalogItem('CAT-T-PPT').ok);
  assert.ok(api.saveStagingFromBuffer({ title: '保留稿', body: '制作中正文' }).ok);
  const stagingId = getState().workbench.activeStagingId;
  api.setFaultMode('DEMO-SCENARIO-AI-QUOTA');
  const failAi = api.runAiAssist();
  assert.equal(failAi.ok, false);
  assert.equal(getState().workbench.stagingDrafts[stagingId].block.studentContent.body, '制作中正文');
  assert.equal(JSON.stringify(getState().draft.stages), stageJson);
  api.setFaultMode(null);
  assert.ok(api.runAiAssist().ok);
  assert.ok(getState().workbench.aiMessages.length);
  assert.equal(JSON.stringify(getState().draft.stages), stageJson);
});

runWorkbenchDomainTests(test);
runPrepIntegrationTests(test);

console.log('\n——');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
