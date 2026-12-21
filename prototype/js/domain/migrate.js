import { SCHEMA_VERSION, SCHEMA_VERSION_LEGACY, PREP_LAYOUT_DEFAULTS, IDS } from '../data/ids.js';
import { createCatalogItems } from '../data/catalog.js';
import { createSourceTemplates, createV1Snapshots } from '../data/fixture.js';

function clamp(n, min, max) {
  const x = Number(n);
  if (!Number.isFinite(x)) return min;
  return Math.min(max, Math.max(min, x));
}

function normalizeLayout(raw) {
  const d = PREP_LAYOUT_DEFAULTS;
  const leftWidth = clamp(raw?.leftWidth ?? d.leftWidth, d.minLeft, 480);
  const rightWidth = clamp(raw?.rightWidth ?? d.rightWidth, d.minRight, 520);
  return {
    ...raw,
    leftWidth,
    rightWidth,
    flowCompact: Boolean(raw?.flowCompact),
    leftOpen: raw?.leftOpen !== false,
    rightOpen: raw?.rightOpen !== false,
  };
}

/**
 * 将旧存储／不完整状态迁移到 0.2.0；不静默清空草稿内容。
 */
export function migrateState(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (raw.fixtureId !== IDS.FIXTURE) return null;

  let state = structuredClone(raw);
  const from = state.schemaVersion || SCHEMA_VERSION_LEGACY;

  // 流程权威：draft.stages；缺省从 unit.stages 补
  if (!state.draft) return null;
  if (!state.draft.stages?.length && state.unit?.stages?.length) {
    state.draft.stages = structuredClone(state.unit.stages);
  }
  if (state.draft.stages?.length && state.unit) {
    state.unit.stages = structuredClone(state.draft.stages);
  }

  // 已知 V1 用固定历史基线恢复；未知版本只保留已有快照，绝不猜用后来草稿。
  if (Array.isArray(state.publications)) {
    const v1Snapshots = createV1Snapshots();
    state.publications = state.publications.map((p) => {
      const missingStages = !Array.isArray(p.stageSnapshot);
      const missingActivities = !Array.isArray(p.activitySnapshot);
      if (!missingStages && !missingActivities) return p;
      if (p.id === IDS.RELEASE_001 && (!p.resourceVersionId || p.resourceVersionId === IDS.RESOURCE_V1)) {
        return {
          ...p,
          stageSnapshot: missingStages ? structuredClone(v1Snapshots.stageSnapshot) : p.stageSnapshot,
          activitySnapshot: missingActivities ? structuredClone(v1Snapshots.activitySnapshot) : p.activitySnapshot,
          compatibility: {
            ...(p.compatibility || {}),
            snapshotRecovery: 'known_v1_baseline',
            note: '缺失的流程或活动快照由演示 V1 固定基线恢复。',
          },
        };
      }
      return {
        ...p,
        stageSnapshot: missingStages ? [] : p.stageSnapshot,
        activitySnapshot: missingActivities ? [] : p.activitySnapshot,
        compatibility: {
          ...(p.compatibility || {}),
          snapshotRecovery: 'unavailable',
          missingStageSnapshot: missingStages || Boolean(p.compatibility?.missingStageSnapshot),
          missingActivitySnapshot: missingActivities || Boolean(p.compatibility?.missingActivitySnapshot),
          note: '历史内容已保留；原流程或活动快照缺失，无法从当前草稿可靠重建，需人工确认。',
        },
      };
    });
  }

  // 工作台
  if (!Array.isArray(state.sourceBlocks)) state.sourceBlocks = createSourceTemplates();
  if (!state.catalogItems) {
    state.catalogItems = createCatalogItems();
  }
  if (!state.workbench) {
    state.workbench = {
      category: 'media',
      search: '',
      mode: 'course',
      stagingDrafts: {},
      activeStagingId: null,
      centerTab: 'content',
      aiTranscriptOpen: false,
      aiMessages: [],
      editorBuffers: {},
      aiInput: '',
      selectedStageId: state.draft.stages?.find((stage) => stage.blockIds?.includes(state.draft.selectedBlockId))?.id || null,
      insertStageId: 'DEMO-STAGE-IN',
    };
  } else {
    state.workbench = {
      ...state.workbench,
      category: state.workbench.category || 'media',
      search: state.workbench.search || '',
      mode: state.workbench.mode === 'staging' ? 'staging' : 'course',
      stagingDrafts: state.workbench.stagingDrafts || {},
      activeStagingId: state.workbench.activeStagingId || null,
      centerTab: ['content', 'settings', 'preview'].includes(state.workbench.centerTab)
        ? state.workbench.centerTab
        : 'content',
      aiTranscriptOpen: Boolean(state.workbench.aiTranscriptOpen),
      aiMessages: Array.isArray(state.workbench.aiMessages) ? state.workbench.aiMessages : [],
      editorBuffers: state.workbench.editorBuffers && typeof state.workbench.editorBuffers === 'object'
        ? state.workbench.editorBuffers
        : {},
      aiInput: typeof state.workbench.aiInput === 'string' ? state.workbench.aiInput : '',
      selectedStageId: state.workbench.selectedStageId ?? state.draft.stages?.find((stage) => stage.blockIds?.includes(state.draft.selectedBlockId))?.id ?? null,
      insertStageId: state.workbench.insertStageId || 'DEMO-STAGE-IN',
    };
  }

  if (!state.ui) state.ui = {};
  state.ui.prepLayout = normalizeLayout(state.ui.prepLayout);
  if (state.ui.faultSessionId === undefined) state.ui.faultSessionId = null;
  if (!state.ui.lab) {
    state.ui.lab = {
      role: 'teacher',
      pluginId: IDS.PLUGIN_AI_STUDIO,
      view: 'configure',
      studentId: IDS.USER_S01,
      attemptId: null,
      sessionId: IDS.SESSION_001,
      message: '',
      observeObjectId: null,
    };
  }

  // DEV-PLUGIN-021：保留用户既有本地编辑，仅补齐课次插件宿主容器
  if (!state.labHost || state.labHost.version !== 1) {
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
  } else if (!state.labHost.activeAttempts) {
    state.labHost.activeAttempts = {};
  }
  if (!Array.isArray(state.labExercises)) state.labExercises = [];

  // 已保存的编辑缓冲和 AI 输入继续保留；宽度边界在 normalizeLayout 处理。
  state.schemaVersion = SCHEMA_VERSION;
  state.migratedFrom = from === SCHEMA_VERSION ? state.migratedFrom || null : from;
  return state;
}

export { normalizeLayout, clamp };
