import { strict as assert } from 'node:assert';
import { createBaselineFixture } from '../js/data/fixture.js';
import { IDS } from '../js/data/ids.js';
import {
  ensureWorkspace, getProjects, getLessons, switchLesson, createLesson, createProject,
} from '../js/domain/workspace.js';
import { hasUnpublishedChanges, runPublishCheck } from '../js/domain/publish.js';
import { draftVersionLabel } from '../js/views/helpers.js';
import { resetDemo, setState, getState, patchState, loadFromStorage } from '../js/services/store.js';
import * as api from '../js/services/mockApi.js';

const storage = new Map();
globalThis.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: key => storage.delete(key),
};

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}
const body = state => state.draft.blocks.find(block => block.id === IDS.BLOCK_030).studentContent.body;
const makeSecond = state => createLesson(state, state.workspace.activeProjectId, '第二次课');

test('旧草稿登记为第一个课次，原状态与发布快照不被迁移重写', () => {
  const old = createBaselineFixture();
  old.draft.blocks.find(block => block.id === IDS.BLOCK_030).studentContent.body = '已有本地内容';
  old.workbench.editorBuffers = { [`course:${IDS.BLOCK_030}`]: { body: '未提交编辑' } };
  const before = JSON.stringify(old);
  const next = ensureWorkspace(old);
  assert.equal(JSON.stringify(old), before);
  assert.equal(body(next), '已有本地内容');
  assert.equal(next.workbench.editorBuffers[`course:${IDS.BLOCK_030}`].body, '未提交编辑');
  assert.deepEqual(next.publications, old.publications);
  assert.equal(getProjects(next).length, 1);
  assert.equal(getLessons(next, next.workspace.activeProjectId).length, 1);
});

test('新课次无样例发布、学情、作业和正在进行的课堂；空任务阻断发布', () => {
  const first = ensureWorkspace(createBaselineFixture());
  const second = makeSecond(first);
  assert.equal(first.workspace.projects[0].lessonIds.length, 1);
  assert.equal(second.unit.title, '第二次课');
  assert.equal(second.publications.length, 0);
  assert.equal(second.helpThreads.length, 0);
  assert.equal(second.submissions.length, 0);
  assert.equal(second.answers.length, 0);
  assert.equal(second.privateNotes.length, 0);
  assert.ok(Object.values(second.sessions).every(session => session.status === 'not_started' && !session.publicationId));
  assert.ok(runPublishCheck(second).issues.some(issue => issue.code === 'TASK_EMPTY'));
  assert.equal(draftVersionLabel(second.draft), '首版备课草稿');
});

test('切换课次恢复未提交输入、AI 输入、发布和课堂，互不覆盖', () => {
  let first = ensureWorkspace(createBaselineFixture());
  const firstId = first.workspace.activeLessonId;
  first.workbench.editorBuffers = { [`course:${IDS.BLOCK_030}`]: { body: '第一课未提交' } };
  first.workbench.aiInput = '第一课 AI';
  const originalPublication = JSON.stringify(first.publications);
  let second = makeSecond(first);
  const secondId = second.workspace.activeLessonId;
  second.workbench.editorBuffers = { [`course:${IDS.BLOCK_030}`]: { body: '第二课未提交' } };
  second.workbench.aiInput = '第二课 AI';
  first = switchLesson(second, firstId);
  assert.equal(first.workbench.editorBuffers[`course:${IDS.BLOCK_030}`].body, '第一课未提交');
  assert.equal(first.workbench.aiInput, '第一课 AI');
  assert.equal(JSON.stringify(first.publications), originalPublication);
  assert.equal(first.sessions[IDS.SESSION_001].status, 'live');
  second = switchLesson(first, secondId);
  assert.equal(second.workbench.editorBuffers[`course:${IDS.BLOCK_030}`].body, '第二课未提交');
  assert.equal(second.workbench.aiInput, '第二课 AI');
  assert.equal(second.publications.length, 0);
});

test('课次策略与故障保留，导航外观偏好跨课保持', () => {
  let first = ensureWorkspace(createBaselineFixture());
  const firstId = first.workspace.activeLessonId;
  first.ui.materialOpenPolicy = 'stage_gated';
  first.ui.faultMode = 'DEMO-SCENARIO-DISCONNECTED';
  first.ui.faultSessionId = IDS.SESSION_001;
  let second = makeSecond(first);
  assert.equal(second.ui.faultMode, null);
  assert.equal(second.ui.materialOpenPolicy, 'self_study_after_publish');
  second.ui.sidebarCollapsed = true;
  second.ui.prepLayout.flowCompact = true;
  first = switchLesson(second, firstId);
  assert.equal(first.ui.faultSessionId, IDS.SESSION_001);
  assert.equal(first.ui.materialOpenPolicy, 'stage_gated');
  assert.equal(first.ui.sidebarCollapsed, true);
  assert.equal(first.ui.prepLayout.flowCompact, true);
});

test('知识库按课程共享，跨课程保留独立版本与知识编辑输入', () => {
  let first = ensureWorkspace(createBaselineFixture());
  const firstId = first.workspace.activeLessonId;
  first.knowledge.push({ id: 'LOCAL-K', version: 1, title: '共享条目' });
  first.ui.library = { knowledgeEdits: { 'LOCAL-K': { title: '未提交标题' } } };
  let second = makeSecond(first);
  assert.ok(second.knowledge.some(entry => entry.id === 'LOCAL-K'));
  assert.equal(second.ui.library.knowledgeEdits['LOCAL-K'].title, '未提交标题');
  second.knowledge.unshift({ id: 'LOCAL-K', version: 2, title: '更新版本' });
  let otherCourse = createProject(second, '声音设计');
  const otherId = otherCourse.workspace.activeLessonId;
  assert.deepEqual(otherCourse.knowledge, []);
  assert.equal(otherCourse.ui.library, undefined);
  otherCourse.knowledge.push({ id: 'SOUND-K', version: 1, title: '声音条目' });
  first = switchLesson(otherCourse, firstId);
  assert.ok(first.knowledge.some(entry => entry.id === 'LOCAL-K' && entry.version === 2));
  assert.ok(!first.knowledge.some(entry => entry.id === 'SOUND-K'));
  otherCourse = switchLesson(first, otherId);
  assert.equal(otherCourse.course.title, '声音设计');
  assert.deepEqual(otherCourse.knowledge.map(entry => entry.id), ['SOUND-K']);
});

test('刷新以当前课次顶层状态为准，不用旧 snapshot 覆盖；其他课次仍可恢复', () => {
  resetDemo();
  const firstId = getState().workspace.activeLessonId;
  api.editTaskBody('第一课保存内容');
  api.saveDraft();
  setState(makeSecond(getState()));
  const secondId = getState().workspace.activeLessonId;
  api.editTaskBody('第二课刷新前最新内容');
  patchState(state => ({ ...state, account: { displayName: '我的资料' } }));
  const loaded = loadFromStorage();
  assert.equal(loaded.workspace.activeLessonId, secondId);
  assert.equal(body(loaded), '第二课刷新前最新内容');
  const first = switchLesson(loaded, firstId);
  assert.equal(body(first), '第一课保存内容');
  assert.equal(first.account.displayName, '我的资料');
});

test('服务端恢复缓存按课次隔离，重复局部课堂 ID 不串课', () => {
  resetDemo();
  const firstId = getState().workspace.activeLessonId;
  api.cacheServerSession(IDS.SESSION_001);
  assert.equal(api.getCachedServerSession(IDS.SESSION_001).eventSeq, 12);
  setState(makeSecond(getState()));
  assert.equal(api.getCachedServerSession(IDS.SESSION_001), null);
  api.cacheServerSession(IDS.SESSION_001);
  assert.equal(api.getCachedServerSession(IDS.SESSION_001).status, 'not_started');
  setState(switchLesson(getState(), firstId));
  assert.equal(api.getCachedServerSession(IDS.SESSION_001).status, 'live');
});

test('新课首次发布 V1，保存改动后发布 V2，重试去重且旧快照不变', () => {
  resetDemo();
  setState(makeSecond(getState()));
  api.editTaskBody('第二次课第一版');
  api.saveDraft();
  const first = api.publishV2();
  assert.ok(first.ok);
  assert.equal(first.data.publication.versionLabel, 'V1');
  assert.equal(getState().publications.length, 1);
  assert.equal(hasUnpublishedChanges(getState()), false);
  const repeated = api.publishV2();
  assert.ok(repeated.ok && repeated.data.deduped);
  assert.equal(getState().publications.length, 1);
  api.editTaskBody('第二次课改进版');
  assert.equal(api.publishV2().ok, false);
  api.saveDraft();
  const second = api.publishV2();
  assert.ok(second.ok && !second.data.deduped);
  assert.equal(second.data.publication.versionLabel, 'V2');
  assert.equal(getState().publications[0].blockSnapshot[0].studentContent.body, '第二次课第一版');
  assert.equal(draftVersionLabel(getState().draft), '草稿（相对 V2）');
  api.publishV2();
  assert.equal(getState().publications.length, 2);
});

test('样例课程延续 V2/V3，已有课堂始终绑定 V1，另一课次没有这些发布', () => {
  resetDemo();
  const firstId = getState().workspace.activeLessonId;
  assert.equal(api.publishV2().data.publication.versionLabel, 'V2');
  api.editTaskBody('第三版的新任务');
  api.saveDraft();
  assert.equal(api.publishV2().data.publication.versionLabel, 'V3');
  assert.equal(getState().sessions[IDS.SESSION_001].publicationId, IDS.RELEASE_001);
  setState(makeSecond(getState()));
  assert.equal(getState().publications.length, 0);
  setState(switchLesson(getState(), firstId));
  assert.deepEqual(getState().publications.map(publication => publication.versionLabel), ['V1', 'V2', 'V3']);
});

test('无效课次/空课程名操作不丢当前内容', () => {
  const state = ensureWorkspace(createBaselineFixture());
  assert.equal(switchLesson(state, 'missing'), state);
  assert.equal(createProject(state, '   '), state);
  assert.equal(createLesson(state, 'missing', '无效'), state);
});

test('空课程隐藏缺失知识目录，所有可用模板加入后都没有悬空依赖', () => {
  resetDemo();
  setState(createProject(getState(), '新建通用课程'));
  assert.equal(getState().knowledge.length, 0);
  assert.ok(getState().catalogItems.every(item => item.kind !== 'knowledge'));
  assert.ok(getState().sourceBlocks.every(block => !block.knowledgeRefs?.length));
  assert.equal(getState().plugin.input.knowledgeRefs.length, 0);
  assert.equal(api.openCatalogItem('CAT-K-001').ok, false);
  api.editTaskBody('新课程学习任务');
  api.saveDraft();
  const templates = JSON.stringify(getState().sourceBlocks);
  const items = getState().catalogItems.filter(item => !item.isCourseLink);
  for (const item of items) {
    assert.ok(api.openCatalogItem(item.id).ok, item.id);
    assert.ok(api.insertActiveStaging().ok, item.id);
    api.saveDraft();
    const blockers = runPublishCheck(getState()).issues.filter(issue => issue.level === 'blocker');
    assert.deepEqual(blockers, [], `${item.id} 模板依赖必须可用`);
  }
  const homework = getState().draft.blocks.find(block => block.sourceCatalogId === 'CAT-A-HW');
  const rubric = getState().draft.blocks.find(block => block.includedForBlockId === homework.id);
  assert.ok(rubric.studentContent.criteria.length);
  assert.equal(rubric.studentContent.rubricId, homework.rubricId);
  assert.ok(getState().draft.stages.some(stage => stage.blockIds.includes(rubric.id)));
  assert.equal(JSON.stringify(getState().sourceBlocks), templates);
});

test('作业缺配套量规时原子拒绝插入，内容和活动都不增加', () => {
  resetDemo();
  setState(createProject(getState(), '缺依赖测试'));
  patchState(state => ({ ...state, sourceBlocks: state.sourceBlocks.filter(block => block.type !== 'rubric') }));
  api.openCatalogItem('CAT-A-HW');
  const blocks = JSON.stringify(getState().draft.blocks);
  const activities = JSON.stringify(getState().activities);
  const result = api.insertActiveStaging();
  assert.equal(result.ok, false);
  assert.match(result.error.message, /评价量规/);
  assert.equal(JSON.stringify(getState().draft.blocks), blocks);
  assert.equal(JSON.stringify(getState().activities), activities);
});

test('旧本地课程的来源依赖修复不修改已入课或已发布内容', () => {
  let state = ensureWorkspace(createBaselineFixture());
  state.knowledge = [];
  const oldDraft = JSON.stringify(state.draft);
  const oldPublications = JSON.stringify(state.publications);
  const fixed = ensureWorkspace(state);
  assert.ok(fixed.catalogItems.every(item => item.kind !== 'knowledge'));
  assert.ok(fixed.sourceBlocks.every(block => !block.knowledgeRefs?.length));
  assert.equal(JSON.stringify(fixed.draft), oldDraft);
  assert.equal(JSON.stringify(fixed.publications), oldPublications);
});

test('知识引用默认选择最高数字版本，显式旧版可用，既有引用不改写', () => {
  resetDemo();
  const knowledgeId = IDS.KNOWLEDGE_001;
  const base = getState().knowledge.find(entry => entry.id === knowledgeId);
  patchState(state => ({
    ...state,
    knowledge: [...state.knowledge, { ...base, version: 10, summary: '第十版' }, { ...base, version: 2, summary: '第二版' }],
  }));
  const beforePublication = JSON.stringify(getState().publications);
  assert.ok(api.citeCurrentKnowledge(knowledgeId).ok);
  let refs = getState().draft.blocks.find(block => block.id === IDS.BLOCK_030).knowledgeRefs;
  assert.ok(refs.some(ref => ref.id === knowledgeId && ref.version === 10));
  assert.ok(refs.some(ref => ref.id === knowledgeId && ref.version === 1));
  assert.ok(api.citeCurrentKnowledge(knowledgeId, 2).ok);
  refs = getState().draft.blocks.find(block => block.id === IDS.BLOCK_030).knowledgeRefs;
  assert.ok(refs.some(ref => ref.id === knowledgeId && ref.version === 2));
  const beforeInvalid = JSON.stringify(refs);
  assert.equal(api.citeCurrentKnowledge(knowledgeId, 9).ok, false);
  assert.equal(JSON.stringify(getState().draft.blocks.find(block => block.id === IDS.BLOCK_030).knowledgeRefs), beforeInvalid);
  assert.equal(JSON.stringify(getState().publications), beforePublication);
  api.openCatalogItem('CAT-T-PPT');
  assert.ok(api.citeCurrentKnowledge(knowledgeId).ok);
  const staging = getState().workbench.stagingDrafts[getState().workbench.activeStagingId];
  assert.deepEqual(staging.block.knowledgeRefs, [{ id: knowledgeId, version: 10 }]);
});

console.log(`workspace: ${passed} passed, 0 failed`);
