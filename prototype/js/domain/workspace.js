import { createBaselineFixture } from '../data/fixture.js';
import { IDS } from '../data/ids.js';

// 本地原型保留旧领域 ID；完整身份是 (lessonId, localId)，不能跨课直接比较 localId。
const LESSON_FIELDS = [
  'course', 'unit', 'draft', 'workbench', 'activities', 'publications',
  'sessions', 'presence', 'helpThreads', 'submissions', 'answers',
  'privateNotes', 'ai', 'plugin', 'scenarioId',
  // DEV-PLUGIN-021：课次级插件宿主状态与已发布实验任务索引
  'labHost', 'labExercises',
];
const SHARED_FIELDS = ['knowledge', 'contribution', 'catalogItems', 'sourceBlocks'];
const LESSON_UI_FIELDS = [
  'teachScenario', 'faultMode', 'faultSessionId', 'publishRequestId',
  'lastPublishRequestIds', 'answerRevealed', 'materialOpenPolicy',
  'previewOpen', 'screenCastOpen', 'dirtyNavGuard', 'publishMessage',
];
const clone = (value) => value === undefined ? undefined : structuredClone(value);

/** 可移植来源只保留当前课程实际拥有的知识依赖；不修改课程稿或发布快照。 */
function portableSources(knowledge = [], catalogItems = [], sourceBlocks = []) {
  const available = (id, version) => knowledge.some(entry => entry.id === id && entry.version === version);
  const catalog = catalogItems.filter(item =>
    item.kind !== 'knowledge' || available(item.knowledgeId, item.knowledgeVersion || 1),
  );
  let sourcesChanged = false;
  const sources = sourceBlocks.map(block => {
    const references = block.knowledgeRefs || [];
    const retained = references.filter(ref => available(ref.id, ref.version));
    if (retained.length === references.length) return block;
    sourcesChanged = true;
    return { ...block, knowledgeRefs: retained };
  });
  return {
    catalogItems: catalog.length === catalogItems.length ? catalogItems : catalog,
    sourceBlocks: sourcesChanged ? sources : sourceBlocks,
  };
}

function captureLesson(state) {
  const snapshot = {};
  for (const key of LESSON_FIELDS) snapshot[key] = clone(state[key]);
  snapshot.lessonUi = {};
  for (const key of LESSON_UI_FIELDS) snapshot.lessonUi[key] = clone(state.ui?.[key]);
  return snapshot;
}

function captureShared(state) {
  const shared = {};
  for (const key of SHARED_FIELDS) shared[key] = clone(state[key]);
  shared.libraryUi = clone(state.ui?.library);
  return shared;
}

/** 首次迁移只登记现有状态，不用样例覆盖已编辑的草稿。 */
export function ensureWorkspace(state) {
  if (!state?.draft) return state;
  if (state.workspace?.version === 1 &&
      state.workspace.lessons?.[state.workspace.activeLessonId] &&
      state.workspace.projects?.some(p => p.id === state.workspace.activeProjectId)) {
    const portable = portableSources(state.knowledge, state.catalogItems, state.sourceBlocks);
    return portable.catalogItems === state.catalogItems && portable.sourceBlocks === state.sourceBlocks
      ? state : { ...state, ...portable };
  }
  const projectId = 'WORKSPACE-COURSE-001';
  const lessonId = 'WORKSPACE-LESSON-001';
  return {
    ...state,
    workspace: {
      version: 1,
      nextProject: 2,
      nextLesson: 2,
      activeProjectId: projectId,
      activeLessonId: lessonId,
      projects: [{
        id: projectId, title: state.course.title,
        lessonIds: [lessonId], shared: captureShared(state),
      }],
      lessons: {
        [lessonId]: {
          id: lessonId, projectId, title: state.unit.title, ordinal: 1,
          snapshot: captureLesson(state),
        },
      },
    },
  };
}

export function getProjects(rawState) {
  const state = ensureWorkspace(rawState);
  return (state.workspace?.projects || []).map(project => ({
    ...project,
    lessonIds: [...project.lessonIds],
    isActive: project.id === state.workspace.activeProjectId,
  }));
}

export function getLessons(rawState, projectId) {
  const state = ensureWorkspace(rawState);
  const project = state.workspace?.projects.find(p => p.id === projectId);
  return (project?.lessonIds || []).map(id => {
    const lesson = state.workspace.lessons[id];
    const active = id === state.workspace.activeLessonId;
    const source = active ? state : lesson.snapshot;
    return {
      ...lesson,
      title: active ? state.unit.title : lesson.title,
      isActive: active,
      draftStatus: source.draft.status,
      blockCount: source.draft.blocks.length,
      publicationCount: source.publications.length,
    };
  });
}

function checkpoint(rawState) {
  const state = ensureWorkspace(rawState);
  const workspace = clone(state.workspace);
  const lesson = workspace.lessons[workspace.activeLessonId];
  lesson.title = state.unit.title;
  lesson.snapshot = captureLesson(state);
  const project = workspace.projects.find(p => p.id === workspace.activeProjectId);
  project.shared = captureShared(state);
  return { ...state, workspace };
}

export function switchLesson(rawState, lessonId) {
  const initial = ensureWorkspace(rawState);
  if (initial.workspace.activeLessonId === lessonId) return initial;
  if (!initial.workspace.lessons[lessonId]) return initial;
  const state = checkpoint(initial);
  const lesson = state.workspace.lessons[lessonId];
  const project = state.workspace.projects.find(p => p.id === lesson.projectId);
  const next = { ...state };
  for (const key of LESSON_FIELDS) next[key] = clone(lesson.snapshot[key]);
  for (const key of SHARED_FIELDS) next[key] = clone(project.shared[key]);
  next.course = { ...next.course, title: project.title };
  next.ui = {
    ...state.ui,
    ...clone(lesson.snapshot.lessonUi),
    library: clone(project.shared.libraryUi),
    route: 'prep', previewOpen: false, screenCastOpen: false,
  };
  next.workspace = {
    ...state.workspace, activeProjectId: project.id, activeLessonId: lesson.id,
  };
  return next;
}

function makeLessonState(project, title) {
  const state = createBaselineFixture();
  const task = {
    ...state.draft.blocks.find(block => block.id === IDS.BLOCK_030),
    title: '本次课学习任务',
    studentContent: { body: '' },
    teacherTip: '', knowledgeRefs: [], activityId: null, rubricId: null,
  };
  const stages = state.unit.stages.map(stage => ({
    ...stage,
    durationMin: 0,
    blockIds: stage.id === 'DEMO-STAGE-IN' ? [task.id] : [],
    items: stage.id === 'DEMO-STAGE-IN'
      ? [{ id: 'in-intro', label: '学习任务', blockIds: [task.id], kind: 'lecture' }]
      : [],
  }));
  state.course = { ...state.course, title: project.title, lastPrepBlockId: task.id };
  state.unit = { ...state.unit, title, taskTitle: title, stages };
  state.draft = {
    ...state.draft, id: 'DEMO-RELEASE-001D', resourceVersionId: 'DEMO-RESOURCE-001-V1D',
    basePublicationId: null, baseVersionLabel: null, blocks: [task],
    stages: clone(stages), selectedBlockId: task.id,
    lastSavedAt: null, changeSummary: '', revision: 1,
  };
  state.publications = [];
  state.activities = [];
  for (const session of Object.values(state.sessions)) {
    Object.assign(session, {
      publicationId: null, status: 'not_started', connectionStatus: 'connected',
      currentFlowItemId: 'in-intro', currentBlockId: task.id, eventSeq: 0,
      activityRuns: {}, broadcastActive: false, startedAt: null, endedAt: null,
      pendingCommands: [], presence: {},
    });
  }
  state.presence = {};
  state.helpThreads = [];
  state.submissions = [];
  state.answers = [];
  state.privateNotes = [];
  state.plugin.input.knowledgeRefs = state.plugin.input.knowledgeRefs.filter(ref =>
    project.shared.knowledge.some(entry => entry.id === ref.id && entry.version === ref.version),
  );
  state.labHost = {
    version: 1,
    plugins: {},
    templates: {},
    templateDrafts: {},
    attempts: {},
    workspaces: {},
    questions: {},
    guidance: {},
    manifests: {},
    submissions: {},
    idempotency: {},
    operations: {},
    events: {},
    assets: {},
    activityPolicy: {},
    activeAttempts: {},
    observerCursors: {},
    nextSeq: 1,
  };
  state.labExercises = [];
  state.ui.teachScenario = 'new';
  state.ui.route = 'prep';
  return state;
}

/** 新课次为空白任务，不复制样例发布、学生成果或正在进行的课堂。 */
export function createLesson(rawState, projectId, requestedTitle) {
  let state = checkpoint(rawState);
  const project = state.workspace.projects.find(p => p.id === projectId);
  if (!project) return rawState;
  const ordinal = project.lessonIds.length + 1;
  const title = String(requestedTitle || `第 ${ordinal} 次课`).trim().slice(0, 120);
  if (!title) return rawState;
  let id;
  do {
    id = `WORKSPACE-LESSON-${String(state.workspace.nextLesson++).padStart(3, '0')}`;
  } while (state.workspace.lessons[id]);
  const lessonState = makeLessonState(project, title);
  state.workspace.lessons[id] = {
    id, projectId, title, ordinal, snapshot: captureLesson(lessonState),
  };
  project.lessonIds.push(id);
  return switchLesson(state, id);
}

export function createProject(rawState, requestedTitle) {
  const title = String(requestedTitle || '').trim().slice(0, 120);
  if (!title) return rawState;
  const state = checkpoint(rawState);
  let id;
  do {
    id = `WORKSPACE-COURSE-${String(state.workspace.nextProject++).padStart(3, '0')}`;
  } while (state.workspace.projects.some(project => project.id === id));
  const templates = createBaselineFixture();
  state.workspace.projects.push({
    id, title, lessonIds: [],
    shared: {
      knowledge: [], contribution: null,
      ...portableSources([], templates.catalogItems, templates.sourceBlocks),
      libraryUi: undefined,
    },
  });
  return createLesson(state, id, '第 1 次课');
}
