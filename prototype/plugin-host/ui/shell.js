/**
 * 持久挂载教学插件宿主 UI（FIX01：选择键、课程发布绑定、输入焦点、学生问答闭环）。
 */

import { getState, patchState, patchStateQuiet } from '../../js/services/store.js';
import { IDS } from '../../js/data/ids.js';
import { ensureLabHost, demoActors } from '../labStore.js';
import { getAdapter, listRegisteredPlugins } from '../registry.js';
import * as host from '../hostService.js';
import { sampleChemInvalidVideoRequirement } from '../samples.js';
import { MODES } from '../contract.js';
import { publishDraft, runPublishCheck } from '../../js/domain/publish.js';
import { isDraftReadyToPublish } from '../../js/domain/draft.js';
import {
  makeBufferKey,
  makeDraftBufferKey,
  makeCommBufferKey,
  activateBufferContext,
  activateDraftBufferContext,
  activateCommBufferContext,
  isWritableLabUi,
  setPrompt,
  getDisplayPrompt,
  setChemVar,
  getDisplayChemVar,
  setChemReport,
  getDisplayChemReport,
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
  setSelectedManifestForAttempt,
  getSelectedManifestForAttempt,
  beginOperationRequest,
  completeOperationRequest,
  getCommStorageStatus,
  exportCommDraftRecovery,
  retryPersistCommDrafts,
  acknowledgeCorruptCommAndRetry,
  discardWorkspaceFieldBuffers,
  applyTouchedToProject,
  consumeSyncedWorkspaceFields,
  hasTouchedWorkspaceFields,
  ensureBucket,
  getActiveBufferKey,
  setDraftTitle,
  getDisplayDraftTitle,
  setDraftBrief,
  getDisplayDraftBrief,
  setDraftScript,
  getDisplayDraftScript,
  setCandidatePrompt,
  getDisplayCandidatePrompt,
  setCandidateSource,
  getDisplayCandidateSource,
  applyTouchedToDraft,
  consumeSyncedDraftFields,
  hasTouchedDraftFields,
  discardDraftFieldBuffers,
} from './editBuffers.js';
import {
  deriveWorkflow,
  gateDefaultSubmit,
  pickResultManifestForAttempt,
  isResultManifestRecord,
  listReadableRequirements,
  describeRequirement,
  isSafeImageDataUrl,
  STUDIO_IMAGE_SUPPORT_COPY,
} from './workflow.js';
import { materializeSpatialEdit, projectSpatial } from './canvasModel.js';
import { createCanvasController, mergeEditorIntoLiveProject } from './canvasController.js';
import {
  capturePersistTarget,
  verifyPersistReadback,
  verifyManifestReadback,
  verifySubmissionReadback,
  buildRecoveryExport,
  downloadRecoveryJson,
  canRetrySave,
  createPendingSaveGate,
  makeViewportKey,
  STORAGE_KEY,
  projectSignature,
} from './canvasPersistence.js';

let mounted = false;
let rootEl = null;
let structureKey = '';
let canvasController = null;
let canvasMountKey = '';
let canvasPersistGate = createPendingSaveGate();
let lastCanvasPersistTarget = null;
let canvasLifecycleToken = 0;
let pendingSubmissionRetry = null; // { opKey, submissionId, manifestId, requestId, target, attemptId, workspaceId }
let canvasSaveError = null;
/** 保存／提交错误所属 scope；切换学生时不得把 A 错误套到 B */
let canvasSaveErrorScope = null; // { attemptId, workspaceId }
/** 个人视角所选对象（不写作品 selectedObjectId） */
let personalAnchorObjectId = null;
/** 测试可注入的存储读回；生产默认读 localStorage */
let persistStorageReader = null;

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function labUi(state) {
  return state.ui?.lab || {
    role: 'teacher',
    pluginId: 'miframe.ai-studio',
    view: 'configure',
    studentId: IDS.USER_S01,
    ownerType: 'user',
    attemptId: null,
    sessionId: IDS.SESSION_001,
    message: '',
    observeObjectId: null,
    /** @deprecated FIX07：改用 attempt 作用域 getSelectedManifestForAttempt */
    lastManifestId: null,
  };
}

function setLabUi(patch, { quiet = false } = {}) {
  const apply = quiet ? patchStateQuiet : patchState;
  apply((state) => ({
    ...state,
    ui: { ...state.ui, lab: { ...labUi(state), ...patch } },
  }));
}

function disposeCanvasController() {
  canvasLifecycleToken += 1;
  if (!canvasController) return;
  try { canvasController.dispose(); } catch { /* ignore */ }
  canvasController = null;
  canvasMountKey = '';
}

function preferredStudioSurface(ui) {
  if (ui.studioSurface === 'list' || ui.studioSurface === 'canvas') return ui.studioSurface;
  if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 390px)')?.matches) {
    return 'list';
  }
  return 'canvas';
}

function canvasViewportKeyFor(state, ui, attempt) {
  const ctx = context(state);
  const owner = selectionOwner(ui);
  const observe = ui.role === 'teacher' && ui.view === 'observe';
  return makeViewportKey({
    courseId: ctx.courseId,
    lessonId: ctx.lessonId,
    sessionId: ui.sessionId,
    pluginId: ui.pluginId,
    ownerType: owner.ownerType,
    ownerId: owner.ownerId,
    attemptId: attempt?.attemptId || '',
    role: ui.role,
    view: ui.view,
    mode: selectionMode(ui),
    actorId: ui.role === 'teacher' ? IDS.USER_T01 : owner.ownerId,
    observerId: observe ? (ui.observerId || IDS.USER_T01) : '',
  });
}

function getPersistRawReader() {
  if (typeof persistStorageReader === 'function') return persistStorageReader;
  return () => {
    if (typeof localStorage === 'undefined') {
      const err = new Error('NO_STORAGE');
      err.code = 'NO_STORAGE';
      throw err;
    }
    return localStorage.getItem(STORAGE_KEY);
  };
}

function scopeOfAttempt(attempt) {
  if (!attempt) return null;
  return {
    attemptId: attempt.attemptId || null,
    workspaceId: attempt.workspaceId || null,
  };
}

function scopesEqual(a, b) {
  if (!a || !b) return false;
  return String(a.attemptId || '') === String(b.attemptId || '')
    && String(a.workspaceId || '') === String(b.workspaceId || '');
}

function saveErrorForAttempt(attempt) {
  if (!canvasSaveError) return null;
  if (!canvasSaveErrorScope) return canvasSaveError;
  if (!attempt) return null;
  return scopesEqual(canvasSaveErrorScope, scopeOfAttempt(attempt)) ? canvasSaveError : null;
}

function setScopedSaveError(message, targetOrAttempt) {
  canvasSaveError = message || null;
  if (!message) {
    canvasSaveErrorScope = null;
    return;
  }
  canvasSaveErrorScope = {
    attemptId: targetOrAttempt?.attemptId || null,
    workspaceId: targetOrAttempt?.workspaceId || null,
  };
}

function clearScopedSaveError(attempt) {
  if (!canvasSaveError) return;
  if (!attempt || !canvasSaveErrorScope || scopesEqual(canvasSaveErrorScope, scopeOfAttempt(attempt))) {
    canvasSaveError = null;
    canvasSaveErrorScope = null;
  }
}

function gatePendingForAttempt(attempt) {
  if (!canvasPersistGate.isPending() && !canvasPersistGate.getError?.()) return false;
  const t = canvasPersistGate.getTarget?.();
  if (!t?.attemptId) {
    // 无归属的 dirty：仅当当前 attempt 现场也 dirty 时拦截
    return Boolean(attempt);
  }
  return scopesEqual(t, scopeOfAttempt(attempt));
}

/** 保存用：只把 controller 绑定 scope 的增量合入对应 workspace；拒绝写到别的归属。 */
function mergeCanvasIntoLiveWorkspace() {
  if (!canvasController || canvasController.isDisposed?.()) return;
  if (typeof canvasController.getMergedProject !== 'function') return;
  const lifeToken = canvasController.getLifeToken?.();
  const bindScope = canvasController.getBindScope?.();
  // 无完整 scope／缺 token／过期 token：拒绝合并，不得倒推当前 UI 学生
  if (lifeToken == null || lifeToken !== canvasLifecycleToken) return;
  if (!bindScope?.attemptId || !bindScope?.workspaceId) return;
  if (!bindScope.courseId || !bindScope.lessonId || !bindScope.sessionId || !bindScope.pluginId) return;
  if (!bindScope.ownerId || !bindScope.ownerType || !bindScope.actorId || !bindScope.mode) return;

  // 必须在 mutateLab 外静默 flush：非静默会触发 onDirty→嵌套 mutateLab，
  // 外层仍持有旧 clone，随后把已合入正文盖回空值。
  const hadPendingText = Boolean(canvasController.hasPendingText?.());
  canvasController.flushPendingText?.({ silent: true });
  const touched = Boolean(canvasController.getEditor?.()?.pendingDelta?.touched);
  // 无未失焦输入且无增量：不得把 workspace 标 dirty（否则会误挡固定成果）
  if (!hadPendingText && !touched) return;

  mutateLab((lab) => {
    if (!canvasController || canvasController.isDisposed?.()) return null;
    const att = lab.attempts?.[bindScope.attemptId];
    if (!att || att.workspaceId !== bindScope.workspaceId) return null;
    if ((att.owner?.id || '') !== bindScope.ownerId) return null;
    if ((att.owner?.type || '') !== bindScope.ownerType) return null;
    if (att.courseId && att.courseId !== bindScope.courseId) return null;
    if (att.lessonId && att.lessonId !== bindScope.lessonId) return null;
    if (att.sessionId && att.sessionId !== bindScope.sessionId) return null;
    if (att.plugin?.id && att.plugin.id !== bindScope.pluginId) return null;
    const ws = lab.workspaces[bindScope.workspaceId];
    if (!ws?.project) return null;
    if (ws.attemptId && ws.attemptId !== bindScope.attemptId) return null;
    if (ws.owner?.id && ws.owner.id !== bindScope.ownerId) return null;
    if (ws.owner?.type && ws.owner.type !== bindScope.ownerType) return null;
    const stillTouched = Boolean(canvasController.getEditor?.()?.pendingDelta?.touched);
    if (!stillTouched) return null;
    ws.project = canvasController.getMergedProject(ws.project);
    ws.syncStatus = 'dirty';
    canvasPersistGate.markDirty();
    return { ok: true };
  }, { quiet: true });
}

function markWorkspaceDirtyFromCanvas() {
  mutateLab((lab) => {
    const state = getState();
    const ui = labUi(state);
    if (!isWritableLabUi(ui)) return null;
    const launch = launchTemplate(lab, state, ui, ui.pluginId);
    const attempt = findSelectedAttempt(lab, state, ui, launch.template);
    if (!attempt) return null;
    const ws = lab.workspaces[attempt.workspaceId];
    if (!ws) return null;
    ws.syncStatus = 'dirty';
    canvasPersistGate.markDirty();
    return { ok: true };
  }, { quiet: true });
}

function syncFieldEffectsToBuffers(fieldEffects = []) {
  const key = getActiveBufferKey();
  if (!key) return;
  const bucket = ensureBucket(key);
  for (const fx of fieldEffects) {
    if (fx.type === 'prompt' && fx.shotId) {
      const value = fx.undo || fx.redo ? fx.value : (fx.to ?? fx.value);
      if (value == null) continue;
      // 撤销／重做后缓冲与工程对齐并消费
      if (fx.undo || fx.redo) {
        const cur = bucket.prompts[fx.shotId];
        if (cur?.touched && String(cur.value) === String(fx.to) && String(value) === String(fx.from)) {
          delete bucket.prompts[fx.shotId];
        } else if (cur?.touched && String(cur.value) !== String(value)) {
          // 缓冲仍是新值而工程已回旧：消费为工程值
          bucket.prompts[fx.shotId] = { value: String(value), touched: false };
          delete bucket.prompts[fx.shotId];
        }
      }
    }
    if (fx.type === 'shotRemove' && fx.shotId && !fx.undo) {
      delete bucket.prompts[fx.shotId];
    }
  }
}

function suppressOrphanPromptTouches(project) {
  const live = new Set((project?.shots || []).map((s) => s.shotId));
  const key = getActiveBufferKey();
  if (!key) return;
  const bucket = ensureBucket(key);
  for (const shotId of Object.keys(bucket.prompts || {})) {
    if (!live.has(shotId)) delete bucket.prompts[shotId];
  }
}

function consumePromptBuffersMatchingProject(project) {
  const key = getActiveBufferKey();
  if (!key || !project) return;
  const bucket = ensureBucket(key);
  for (const [shotId, entry] of Object.entries(bucket.prompts || {})) {
    if (!entry?.touched) continue;
    const shot = (project.shots || []).find((s) => s.shotId === shotId);
    if (shot && String(entry.value) === String(shot.prompt || '')) {
      delete bucket.prompts[shotId];
    }
  }
}

function currentPersonalAnchor(project) {
  return personalAnchorObjectId
    || labUi(getState()).observeObjectId
    || project?.selectedObjectId
    || 'root';
}

/** 列表镜头标题行（与 renderAiWorkspace 同源）。 */
function formatListShotsHeading(workspace, { observe = false, preview = false } = {}) {
  const rev = workspace?.revision ?? '—';
  const sync = workspace?.syncStatus || '';
  return `镜头／提示词 · rev ${rev} · ${sync}${preview && !observe ? ' · 预览' : ''}${observe ? ' · 只读观察' : ''}`;
}

function listShotPromptNext(shot, readOnly) {
  return readOnly ? (shot.prompt || '') : getDisplayPrompt(shot.shotId, shot.prompt);
}

function isPromptFieldBusy(ta, active) {
  return active === ta
    || isEditableComposing(ta)
    || Boolean(active?.isComposing);
}

/** 按 shotId 保活 textarea：增删行、更新只读来源，不重建正在输入／组合的节点。 */
function patchListShotRows(hostEl, project, { readOnly = false, observe = false } = {}) {
  if (!hostEl || hostEl.nodeType !== 1) return;
  const shots = project.shots || [];
  const byId = new Map(shots.map((s) => [s.shotId, s]));
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const existing = Array.from(hostEl.querySelectorAll?.('[data-shot-row]') || []);
  for (const row of existing) {
    const id = row.getAttribute('data-shot-id') || row.getAttribute('data-shot-row');
    const shot = byId.get(id);
    const ta = row.querySelector?.(`[data-shot-prompt="${CSS.escape(id)}"]`);
    if (!shot) {
      if (ta && isPromptFieldBusy(ta, active)) continue;
      row.remove?.() || row.parentNode?.removeChild(row);
      continue;
    }
    byId.delete(id);
    row.classList.toggle?.('selected', project.selectedObjectId === id);
    const sourceEl = row.querySelector?.('[data-shot-source]');
    if (sourceEl) sourceEl.textContent = `来源：${shot.sourceText || ''}`;
    if (ta && !isPromptFieldBusy(ta, active)) {
      const next = listShotPromptNext(shot, readOnly);
      if (ta.value !== next) ta.value = next;
      if (ta.textContent !== next) ta.textContent = next;
      if (readOnly) ta.setAttribute?.('readonly', '');
      else ta.removeAttribute?.('readonly');
    }
  }
  for (const shot of byId.values()) {
    const prompt = listShotPromptNext(shot, readOnly);
    const wrap = document.createElement('div');
    wrap.innerHTML = `
              <div class="lab-shot ${project.selectedObjectId === shot.shotId ? 'selected' : ''}" data-shot-row="${esc(shot.shotId)}" data-shot-id="${esc(shot.shotId)}">
                <div><strong>${esc(shot.shotId)}</strong> <span class="lab-muted" data-shot-source>来源：${esc(shot.sourceText)}</span></div>
                <textarea rows="2" data-shot-prompt="${esc(shot.shotId)}" ${readOnly ? 'readonly' : ''}>${esc(prompt)}</textarea>
                <div class="lab-toolbar">
                  ${observe ? '' : `<button type="button" data-lab-select-shot="${esc(shot.shotId)}">选中</button>`}
                  ${readOnly ? '' : `
                    <button type="button" data-lab-generate="${esc(shot.shotId)}">模拟出图（本地）</button>
                    <button type="button" data-lab-generate-fail="${esc(shot.shotId)}">演示失败可恢复媒体</button>
                  `}
                </div>
              </div>`;
    const node = wrap.firstElementChild || wrap.children?.[0];
    if (node) hostEl.appendChild(node);
  }
  const empty = hostEl.querySelector(':scope > .lab-muted');
  if (shots.length && empty) empty.remove?.();
  if (!shots.length && !hostEl.querySelector('[data-list-shots-empty]')) {
    const p = document.createElement('p');
    p.className = 'lab-muted';
    p.setAttribute('data-list-shots-empty', '');
    p.textContent = '无镜头（自主模式需显式准备）';
    hostEl.appendChild(p);
  }
}

/** 参考图区与工程 canvas.references 对齐（只读内容，可整区刷新）。 */
function patchListRefs(hostEl, project) {
  if (!hostEl || hostEl.nodeType !== 1) return;
  const refs = project.canvas?.references || [];
  const next = refs.map((r) => {
    const src = isSafeImageDataUrl(r.dataUrl) ? r.dataUrl : '';
    return src
      ? `<figure><img alt="${esc(r.label)}" src="${esc(src)}" /><figcaption>${esc(r.label)}${r.demo ? ' · 演示' : ''}</figcaption></figure>`
      : `<figure class="lab-media-card is-empty"><span class="lab-muted">无可预览媒体／占位</span><figcaption>${esc(r.label || '')}</figcaption></figure>`;
  }).join('') || '<span class="lab-muted">无参考图</span>';
  if (hostEl.innerHTML !== next) hostEl.innerHTML = next;
}

/**
 * 同 scope 刷新：列表内容／版本标题／镜头增删／参考与工程对齐。
 * 按 shotId 保活输入；组合中／焦点中／touched 草稿不丢。
 * 窄屏 canvas 偏好仍显示列表时同样同步。不整页重建教师问答祖先。
 */
function syncListFieldsFromProject(mainEl, project, {
  readOnly = false,
  workspace = null,
  observe = false,
  preview = false,
  surface = '',
} = {}) {
  if (!mainEl || !project) return;
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const shots = project.shots || [];
  const headingText = formatListShotsHeading(workspace, { observe, preview });
  // 原位节点：data-list-shots-heading 或 panel>strong；不写 main.innerHTML 迎合旧 fixture
  const headingEl = mainEl.querySelector?.('[data-list-shots-heading]')
    || mainEl.querySelector?.('[data-list-shots-panel] > strong');
  const shotsHost = mainEl.querySelector?.('[data-list-shots]');
  const refsHost = mainEl.querySelector?.('[data-list-refs]');
  const realShots = Boolean(shotsHost && shotsHost.nodeType === 1);

  if (headingEl && headingEl.nodeType === 1) {
    if (headingEl.textContent !== headingText) headingEl.textContent = headingText;
  } else if (headingEl && typeof headingEl.textContent === 'string') {
    // 有界 DOM 替身（nodeType 可能缺失）：仍允许原位 textContent
    if (headingEl.textContent !== headingText) headingEl.textContent = headingText;
  }

  if (realShots) {
    patchListShotRows(shotsHost, project, { readOnly, observe });
  } else {
    for (const s of shots) {
      const ta = mainEl.querySelector(`[data-shot-prompt="${CSS.escape(s.shotId)}"]`);
      if (!ta) continue;
      const next = listShotPromptNext(s, readOnly);
      if (isPromptFieldBusy(ta, active)) continue;
      if (ta.value !== next) ta.value = next;
      if (ta.textContent !== next) ta.textContent = next;
    }
  }

  if (refsHost) patchListRefs(refsHost, project);
}

function mountStudioCanvasIfNeeded(mainEl, {
  project, attempt, workspace, readOnly, observe,
}) {
  const root = mainEl?.querySelector?.('[data-studio-canvas-root]');
  if (!root || !project) return;
  const state = getState();
  const ui = labUi(state);
  const surface = preferredStudioSurface(ui);
  const mountKey = [
    attempt?.attemptId || 'none',
    ui.role,
    ui.view,
    ui.pluginId,
    readOnly ? 'ro' : 'rw',
  ].join('|');

  const viewProject = project.spatial
    ? project
    : { ...project, spatial: projectSpatial(project) };

  const needsRemount = !canvasController
    || canvasController.isDisposed?.()
    || canvasMountKey !== mountKey;

  // 先失效／释放旧实例，再为新实例捕获 token 与不可变 scope
  if (needsRemount) {
    disposeCanvasController();
  }

  const scopedErr = saveErrorForAttempt(attempt);
  const pendingSave = gatePendingForAttempt(attempt) || Boolean(scopedErr)
    || workspace?.syncStatus === 'dirty';
  const persistMessage = scopedErr
    ? `保存未确认：${scopedErr}`
    : (pendingSave ? '未保存' : '已保存');

  if (needsRemount) {
    const lifeToken = canvasLifecycleToken;
    const bindScope = Object.freeze({
      courseId: context(state).courseId,
      lessonId: context(state).lessonId,
      sessionId: ui.sessionId,
      pluginId: ui.pluginId,
      attemptId: attempt?.attemptId || null,
      workspaceId: attempt?.workspaceId || workspace?.workspaceId || null,
      ownerId: attempt?.owner?.id || selectionOwner(ui).ownerId,
      ownerType: attempt?.owner?.type || selectionOwner(ui).ownerType,
      actorId: ui.role === 'teacher' ? IDS.USER_T01 : selectionOwner(ui).ownerId,
      mode: selectionMode(ui),
    });

    const scopeStillActive = () => {
      if (lifeToken !== canvasLifecycleToken) return false;
      if (canvasController?.isDisposed?.()) return false;
      const st = getState();
      const u = labUi(st);
      const launch = launchTemplate(st.labHost, st, u, u.pluginId);
      const att = launch.ok ? findSelectedAttempt(st.labHost, st, u, launch.template) : null;
      if (!att || att.attemptId !== bindScope.attemptId) return false;
      if (att.workspaceId !== bindScope.workspaceId) return false;
      if ((att.owner?.id || '') !== (bindScope.ownerId || '')) return false;
      return true;
    };

    canvasController = createCanvasController({
      readOnly,
      surface,
      getSurface: () => preferredStudioSurface(labUi(getState())),
      gptNote: 'GPT 尚未接通。现有出图入口仍为「本地模拟」。',
      onRequestSurface: (next) => {
        if (!scopeStillActive()) return;
        // 工具栏切面：merge 内静默收集未 blur 输入，避免嵌套 mutateLab
        mergeCanvasIntoLiveWorkspace();
        setLabUi({ studioSurface: next });
        queueRender(true);
      },
      onSelectObjects: (ids, meta) => {
        if (!scopeStillActive()) return;
        const id = ids[0] || null;
        personalAnchorObjectId = id;
        if (meta?.readOnly) {
          if (id) {
            setLabUi({ observeObjectId: id }, { quiet: true });
            if (attempt) {
              mutateLab((lab) => host.observeAttempt(lab, {
                attemptId: attempt.attemptId,
                observerId: ui.observerId || IDS.USER_T01,
                cursor: { objectId: id },
              }), { quiet: true });
            }
          }
          return;
        }
      },
      onTextInput: ({ objectId, field, value, composing }) => {
        if (!scopeStillActive()) return;
        if (composing || readOnly) return;
        if (field === 'prompt' && objectId) setPrompt(objectId, value);
        canvasPersistGate.markDirty();
        canvasController?.markPending?.(true);
      },
      onFieldEffects: (effects) => {
        if (!scopeStillActive()) return;
        syncFieldEffectsToBuffers(effects);
        suppressOrphanPromptTouches(
          canvasController?.getProject?.() || project,
        );
      },
      onDirty: ({ project: nextProject, fieldEffects, editor: ed }) => {
        if (readOnly) return;
        if (!scopeStillActive()) return;
        let applied = false;
        mutateLab((lab) => {
          const att = lab.attempts?.[bindScope.attemptId];
          if (!att || att.workspaceId !== bindScope.workspaceId) return null;
          if ((att.owner?.id || '') !== (bindScope.ownerId || '')) return null;
          const ws = lab.workspaces[bindScope.workspaceId];
          if (!ws) return null;
          ws.project = mergeEditorIntoLiveProject(ws.project, ed || {
            project: nextProject,
            spatial: nextProject.spatial,
            pendingDelta: ed?.pendingDelta || canvasController?.getEditor?.()?.pendingDelta,
            contentRevision: nextProject.contentRevision,
            layoutRevision: nextProject.layoutRevision,
          });
          ws.syncStatus = 'dirty';
          canvasPersistGate.markDirty();
          applied = true;
          return { ok: true };
        }, { quiet: true });
        if (applied) canvasController?.consumeDelta?.();
        if (fieldEffects?.length) syncFieldEffectsToBuffers(fieldEffects);
        suppressOrphanPromptTouches(nextProject);
        updateCanvasChromeOnly();
      },
      onChange: ({ viewportOnly }) => {
        if (viewportOnly) return;
      },
    });
    if (typeof canvasController.setBindScope === 'function') {
      canvasController.setBindScope(bindScope, lifeToken);
    } else {
      canvasController.getBindScope = () => bindScope;
      canvasController.getLifeToken = () => lifeToken;
    }
    canvasController.mount(root);
    canvasMountKey = mountKey;
    canvasController.setProject(viewProject, {
      readOnly,
      syncStatus: workspace?.syncStatus || '',
      workspaceRevision: workspace?.revision ?? null,
      viewportKey: canvasViewportKeyFor(state, ui, attempt),
      pendingSave,
      persistMessage,
      observerSelection: observe && ui.observeObjectId ? [ui.observeObjectId] : null,
      preserveHistory: false,
    });
  } else {
    // 同归属：保留 controller 与撤销历史，只同步工程投影
    canvasController.setProject(viewProject, {
      readOnly,
      syncStatus: workspace?.syncStatus || '',
      workspaceRevision: workspace?.revision ?? null,
      viewportKey: canvasViewportKeyFor(state, ui, attempt),
      pendingSave,
      persistMessage,
      observerSelection: observe && ui.observeObjectId ? [ui.observeObjectId] : null,
      preserveHistory: true,
      preserveSelection: true,
    });
  }
}

/** 可编辑字段键（教学沟通草稿）。 */
function editableFieldKey(el) {
  if (!el) return null;
  if (el.hasAttribute?.('data-student-question')) return 'question';
  const rev = el.getAttribute?.('data-rev-response');
  if (rev) return `revision:${rev}`;
  const reply = el.getAttribute?.('data-teacher-reply');
  if (reply) return `teacher-reply:${reply}`;
  const guide = el.getAttribute?.('data-teacher-guidance');
  if (guide) return `teacher-guidance:${guide}`;
  return null;
}

function authoritativeDraftForKey(key) {
  if (!key) return '';
  if (key === 'question') return getQuestionDraft();
  if (key.startsWith('revision:')) return getRevisionDraft(key.slice('revision:'.length), '');
  if (key.startsWith('teacher-reply:')) {
    return getTeacherReplyDraft(key.slice('teacher-reply:'.length), '');
  }
  if (key.startsWith('teacher-guidance:')) {
    return getTeacherGuidanceDraft(key.slice('teacher-guidance:'.length), '');
  }
  return '';
}

/** 标准 DOM 换节点：禁止写 HTMLCollection／只读 parentElement。 */
function replaceDomNode(oldNode, newNode) {
  if (!oldNode || !newNode || oldNode === newNode) return;
  if (typeof oldNode.replaceWith === 'function') {
    oldNode.replaceWith(newNode);
    return;
  }
  const parent = oldNode.parentNode || oldNode.parentElement;
  if (!parent) {
    if (typeof oldNode.remove === 'function') oldNode.remove();
    return;
  }
  const newParent = newNode.parentNode || newNode.parentElement;
  if (newParent) newParent.removeChild(newNode);
  if (typeof parent.replaceChild === 'function') {
    parent.replaceChild(newNode, oldNode);
    return;
  }
  if (typeof parent.insertBefore === 'function') {
    parent.insertBefore(newNode, oldNode);
    parent.removeChild(oldNode);
    return;
  }
  // 极简替身：在旧节点位置用同级重排近似替换
  const kids = Array.from(parent.children || []);
  const idx = kids.indexOf(oldNode);
  parent.removeChild(oldNode);
  parent.appendChild(newNode);
  if (idx >= 0) {
    for (let i = idx; i < kids.length; i += 1) {
      if (kids[i] !== oldNode) parent.appendChild(kids[i]);
    }
  }
}

/** textarea 无原生 isComposing：用 composition 事件跟踪。 */
const composingEditables = new WeakSet();
let compositionListenersBound = false;

function isEditableComposing(el) {
  return Boolean(el && composingEditables.has(el));
}

function onEditableCompositionStart(e) {
  const t = e?.target;
  if (t && editableFieldKey(t)) composingEditables.add(t);
}

function onEditableCompositionEnd(e) {
  const t = e?.target;
  if (!t || !editableFieldKey(t)) return;
  composingEditables.delete(t);
  queueMicrotask(() => {
    if (!rootEl || !mounted) return;
    updateCanvasChromeOnly({ listsOnly: true });
  });
}

function bindEditableCompositionListeners() {
  if (!rootEl || compositionListenersBound) return;
  rootEl.addEventListener('compositionstart', onEditableCompositionStart, true);
  rootEl.addEventListener('compositionend', onEditableCompositionEnd, true);
  compositionListenersBound = true;
}

function unbindEditableCompositionListeners() {
  if (!rootEl || !compositionListenersBound) return;
  rootEl.removeEventListener('compositionstart', onEditableCompositionStart, true);
  rootEl.removeEventListener('compositionend', onEditableCompositionEnd, true);
  compositionListenersBound = false;
}

/**
 * 成功发送后：仅当输入仍是已发送正文且缓冲已空时清空；
 * 用户已改成新稿则保留并写回缓冲。
 */
function clearEditableIfStillSent(el, sentBody, key) {
  if (!el || sentBody == null) return;
  if (isEditableComposing(el)) return;
  const draft = authoritativeDraftForKey(key);
  if (draft && draft !== sentBody) {
    if (el.value !== draft) el.value = draft;
    return;
  }
  if (!draft && el.value === sentBody) {
    el.value = '';
    return;
  }
  if (!draft && el.value && el.value !== sentBody) {
    if (key === 'question') setQuestionDraft(el.value);
    else if (key.startsWith('revision:')) setRevisionDraft(key.slice('revision:'.length), el.value);
    else if (key.startsWith('teacher-reply:')) {
      setTeacherReplyDraft(key.slice('teacher-reply:'.length), el.value);
    } else if (key.startsWith('teacher-guidance:')) {
      setTeacherGuidanceDraft(key.slice('teacher-guidance:'.length), el.value);
    }
  }
}

function latestSubmission(subs) {
  if (!subs?.length) return null;
  const marked = subs.find((s) => s.isLatest);
  if (marked) return marked;
  return subs.reduce((best, s) => (
    !best || (Number(s.version) || 0) > (Number(best.version) || 0) ? s : best
  ), null);
}

function setRegionHtml(el, html) {
  if (!el) return;
  el.innerHTML = html;
}

let teachingPanelFp = '';

function teachingFingerprint(st, u, att, ws, lab, subs, manifest) {
  const qs = att ? host.listQuestions(lab, { attemptId: att.attemptId }) : [];
  const gs = att ? host.listGuidance(lab, { attemptId: att.attemptId }) : [];
  const project = ws?.project;
  const latest = latestSubmission(subs);
  return [
    u.role, u.view, att?.attemptId || '',
    ws?.revision ?? '', ws?.syncStatus || '', ws?.offline ? '1' : '0',
    manifest?.manifestId || '', manifest?.revision ?? '',
    qs.map((q) => `${q.threadId}:${q.status}:${q.messages?.length || 0}`).join(','),
    gs.map((g) => `${g.guidanceId}:${g.status}:${g.studentResponse ? 1 : 0}`).join(','),
    (project?.results || []).map((r) => `${r.resultId}:${(r.assets || []).length}`).join(','),
    (project?.generationHistory || []).map((h) => h.jobId || h.id || h.status).join(','),
    latest ? `${latest.submissionId}:v${latest.version}` : 'none',
    subs.length,
    u.message || '',
  ].join('|');
}

function renderQuestionThreadsHtml(questions) {
  return questions.map((q) => `
        <div class="lab-thread" data-thread-id="${esc(q.threadId)}">
          <div>${esc(q.status)}</div>
          ${q.messages.map((m) => `<div>${esc(m.speakerId)}: ${esc(m.body)}</div>`).join('')}
        </div>`).join('') || '<p class="lab-muted">暂无问答</p>';
}

function renderRevisionThreadHtml(g) {
  return `
        <div class="lab-thread" data-guidance-id="${esc(g.guidanceId)}">
          <div data-rev-meta>${esc(g.kind)} · ${esc(g.status)} · ${g.bindSubmissionId ? '提交版' : '草稿版'}</div>
          <div data-rev-body>${esc(g.body)}</div>
          <div data-rev-response-view>${g.studentResponse ? `<div class="lab-muted">我的回应：${esc(g.studentResponse.body)}</div>` : ''}</div>
          <div data-rev-response-slot>${g.status === 'pending_student' ? `
            <textarea rows="2" data-rev-response="${esc(g.guidanceId)}">${esc(getRevisionDraft(g.guidanceId))}</textarea>
            <button type="button" data-lab-respond="${esc(g.guidanceId)}">回应并标为待复核</button>
          ` : ''}</div>
        </div>`;
}

function renderRevisionListHtml(guidance) {
  return guidance.map((g) => renderRevisionThreadHtml(g)).join('')
    || '<p class="lab-muted" data-rev-empty>暂无评价／返修</p>';
}

/**
 * 按 guidanceId 保活既有线程与 pending_student 输入祖先；
 * 只改只读 meta/body／已提交回应区，追加新指导。禁止整表 innerHTML。
 */
function patchRevisionList(hostEl, guidance) {
  if (!hostEl) return;
  const byId = new Map((guidance || []).map((g) => [g.guidanceId, g]));
  const empty = hostEl.querySelector('[data-rev-empty]');
  if ((guidance || []).length && empty) empty.remove();

  const existing = Array.from(hostEl.querySelectorAll?.('.lab-thread[data-guidance-id]') || []);
  for (const threadEl of existing) {
    const id = threadEl.getAttribute('data-guidance-id');
    const g = byId.get(id);
    const ta = threadEl.querySelector('[data-rev-response]');
    if (!g) {
      // 权威列表已无此条：组合中保留，否则移除
      if (ta && isEditableComposing(ta)) continue;
      threadEl.remove?.() || threadEl.parentNode?.removeChild(threadEl);
      continue;
    }
    byId.delete(id);
    const meta = threadEl.querySelector('[data-rev-meta]');
    if (meta) meta.textContent = `${g.kind} · ${g.status} · ${g.bindSubmissionId ? '提交版' : '草稿版'}`;
    const body = threadEl.querySelector('[data-rev-body]');
    if (body) body.textContent = g.body || '';
    const view = threadEl.querySelector('[data-rev-response-view]');
    if (view) {
      view.innerHTML = g.studentResponse
        ? `<div class="lab-muted">我的回应：${esc(g.studentResponse.body)}</div>`
        : '';
    }
    let slot = threadEl.querySelector('[data-rev-response-slot]');
    if (!slot) {
      slot = document.createElement('div');
      slot.setAttribute('data-rev-response-slot', '');
      threadEl.appendChild(slot);
    }
    if (g.status === 'pending_student') {
      // 已有输入：绝不赋 value、不拆祖先；仅补缺失的按钮
      if (ta) {
        if (!threadEl.querySelector(`[data-lab-respond="${id}"]`)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.setAttribute('data-lab-respond', id);
          btn.textContent = '回应并标为待复核';
          slot.appendChild(btn);
        }
      } else if (!isEditableComposing(document.activeElement)) {
        const wrap = document.createElement('div');
        wrap.innerHTML = `
            <textarea rows="2" data-rev-response="${esc(g.guidanceId)}">${esc(getRevisionDraft(g.guidanceId))}</textarea>
            <button type="button" data-lab-respond="${esc(g.guidanceId)}">回应并标为待复核</button>`;
        while (wrap.firstChild) slot.appendChild(wrap.firstChild);
      }
    } else if (ta && !isEditableComposing(ta)) {
      // 状态已离开 pending_student：仅此时收起输入区
      slot.innerHTML = '';
    }
  }

  for (const g of byId.values()) {
    const wrap = document.createElement('div');
    wrap.innerHTML = renderRevisionThreadHtml(g);
    const node = wrap.firstElementChild || wrap.children?.[0];
    if (node) hostEl.appendChild(node);
  }

  if (!(guidance || []).length && !hostEl.querySelector('[data-rev-empty]')) {
    const p = document.createElement('p');
    p.className = 'lab-muted';
    p.setAttribute('data-rev-empty', '');
    p.textContent = '暂无评价／返修';
    hostEl.appendChild(p);
  }
}

function patchObserveThreadMessages(qPanel, questions) {
  if (!qPanel) return;
  const byId = new Map(questions.map((q) => [q.threadId, q]));
  qPanel.querySelectorAll?.('.lab-thread[data-thread-id]').forEach((threadEl) => {
    const id = threadEl.getAttribute('data-thread-id');
    const q = byId.get(id);
    if (!q) return;
    const meta = threadEl.querySelector('[data-thread-meta]');
    if (meta) meta.textContent = `${q.askerId} · ${q.status} · ${q.threadId}`;
    const msgs = threadEl.querySelector('[data-thread-messages]');
    if (msgs) {
      msgs.innerHTML = q.messages.map((m) => `<div>${esc(m.speakerId)}: ${esc(m.body)}</div>`).join('');
    }
    byId.delete(id);
  });
  // 新线程：追加到列表区
  const list = qPanel.querySelector('[data-observe-thread-list]');
  if (!list) return;
  for (const q of byId.values()) {
    const wrap = document.createElement('div');
    wrap.innerHTML = `
        <div class="lab-thread" data-thread-id="${esc(q.threadId)}">
          <div data-thread-meta>${esc(q.askerId)} · ${esc(q.status)} · ${esc(q.threadId)}</div>
          <div data-thread-messages>${q.messages.map((m) => `<div>${esc(m.speakerId)}: ${esc(m.body)}</div>`).join('')}</div>
          <label>回复此问题
            <textarea rows="2" data-teacher-reply="${esc(q.threadId)}" placeholder="填写针对该问题的回复…">${esc(getTeacherReplyDraft(q.threadId))}</textarea>
          </label>
          <div class="lab-toolbar">
            <button type="button" class="primary" data-lab-reply-thread="${esc(q.threadId)}">发送回复</button>
          </div>
        </div>`;
    const node = wrap.firstElementChild || wrap.children?.[0];
    if (node) list.appendChild(node);
  }
  const empty = list.querySelector(':scope > .lab-muted');
  if (questions.length && empty) empty.remove();
}

function patchObserveGuidanceHistory(gPanel, guidance) {
  if (!gPanel) return;
  const hist = gPanel.querySelector('[data-observe-guidance-history]');
  if (!hist) return;
  setRegionHtml(hist, guidance.map((g) => `
        <div class="lab-thread" data-guidance-id="${esc(g.guidanceId)}">
          <div>${esc(g.kind)} · ${esc(g.status)} · ${esc(g.guidanceId)} ${g.bindSubmissionId ? `· 提交 ${esc(g.bindSubmissionId)}` : '· 草稿快照'}</div>
          <div>${esc(g.body)}</div>
          ${g.studentResponse ? `<div class="lab-muted">学生回应：${esc(g.studentResponse.body)}</div>` : ''}
          ${g.status === 'pending_review' ? `<button type="button" data-lab-review="${esc(g.guidanceId)}">教师验收通过</button>` : ''}
        </div>
      `).join('') || '<p class="lab-muted">暂无已发送指导</p>');
}

/** 同归属增量：只刷变化的列表区，不重建输入祖先。 */
function refreshStudioTeachingPanels(st, u, launch, att, ws, { force = false } = {}) {
  if (!rootEl) return;
  const template = launch?.ok ? launch.template : null;
  const lab = st.labHost;
  const manifest = att ? resolveManifestForAttempt(lab, att.attemptId) : null;
  const subs = att ? host.listSubmissions(lab, { attemptId: att.attemptId }) : [];
  const fp = teachingFingerprint(st, u, att, ws, lab, subs, manifest);
  if (!force && fp === teachingPanelFp) return;
  teachingPanelFp = fp;

  const wfHost = rootEl.querySelector('[data-lab-workflow]');
  if (wfHost && att) {
    let wf = null;
    if (u.role === 'student' && u.view === 'workspace' && template) {
      wf = deriveWorkflow({
        role: 'student',
        view: 'workspace',
        hasTemplate: Boolean(template),
        hasAttempt: Boolean(att),
        syncStatus: ws?.syncStatus || '',
        hasTouched: hasTouchedWorkspaceFields(u.pluginId),
        manifest,
        workspaceRevision: ws?.revision ?? null,
        requiredSlots: requiredSlotsFor(template),
        manifestItems: manifest?.items || [],
        submissionCount: subs.length,
      });
    } else if (u.role === 'teacher' && u.view === 'observe') {
      const questions = host.listQuestions(lab, { attemptId: att.attemptId });
      const guidance = host.listGuidance(lab, { attemptId: att.attemptId });
      wf = deriveWorkflow({
        role: 'teacher',
        view: 'observe',
        hasAttempt: true,
        questionCount: questions.length,
        pendingGuidance: guidance.filter((g) => g.status === 'pending_review').length,
        submissionCount: subs.length,
      });
    }
    if (wf) {
      const wrap = document.createElement('div');
      wrap.innerHTML = renderWorkflowBanner(wf);
      const next = wrap.firstElementChild || wrap.children?.[0];
      if (next) replaceDomNode(wfHost, next);
    }
  }

  if (att && u.role === 'student') {
    const questions = host.listQuestions(lab, { attemptId: att.attemptId });
    const guidance = host.listGuidance(lab, { attemptId: att.attemptId });
    const threads = rootEl.querySelector('[data-guidance-threads]');
    if (threads) setRegionHtml(threads, renderQuestionThreadsHtml(questions));
    const revList = rootEl.querySelector('[data-guidance-revision-list]');
    if (revList) patchRevisionList(revList, guidance);
  }

  if (ws?.project) {
    const resultsBody = rootEl.querySelector('[data-studio-panel="results"] .lab-drawer-body');
    if (resultsBody) setRegionHtml(resultsBody, renderResultMediaPanel(ws.project));
    const historyBody = rootEl.querySelector('[data-studio-panel="history"] .lab-drawer-body');
    if (historyBody) setRegionHtml(historyBody, renderGenerationHistoryPanel(ws.project));
  }

  const receipt = rootEl.querySelector('[data-submission-receipt]');
  if (receipt && att) {
    const latest = latestSubmission(subs);
    receipt.textContent = latest
      ? `最近提交 ${latest.submissionId} v${latest.version} · ${latest.status || 'accepted'}`
      : '尚未提交';
  }

  if (u.role === 'teacher' && u.view === 'observe' && att) {
    const questions = host.listQuestions(lab, { attemptId: att.attemptId });
    const guidance = host.listGuidance(lab, { attemptId: att.attemptId });
    const qPanel = rootEl.querySelector('[data-observe-panel="questions"]');
    if (qPanel) {
      if (!qPanel.querySelector('[data-observe-thread-list]')) {
        setRegionHtml(qPanel, renderObserveQuestionsInner(lab, att));
      } else {
        patchObserveThreadMessages(qPanel, questions);
      }
    }
    const gPanel = rootEl.querySelector('[data-observe-panel="guidance"]');
    if (gPanel) {
      if (!gPanel.querySelector('[data-observe-guidance-history]')) {
        setRegionHtml(gPanel, renderObserveGuidanceInner(lab, att, subs));
      } else {
        patchObserveGuidanceHistory(gPanel, guidance);
        const subSlot = gPanel.querySelector('[data-observe-sub-feedback-slot]');
        if (subSlot) {
          const need = Boolean(subs.length);
          const has = Boolean(subSlot.querySelector('[data-teacher-guidance="feedback-on-submission"]'));
          if (need && !has) {
            subSlot.innerHTML = `
        <label>评价最新提交
          <textarea rows="2" data-teacher-guidance="feedback-on-submission" placeholder="针对已提交版本…">${esc(getTeacherGuidanceDraft('feedback-on-submission', ''))}</textarea>
        </label>`;
          } else if (!need && has) {
            subSlot.innerHTML = '';
          }
        }
      }
    }
  }
}

function renderObserveQuestionsInner(lab, attempt) {
  const questions = host.listQuestions(lab, { attemptId: attempt.attemptId });
  return `
      <strong>问答（按线程回复）</strong>
      <div data-observe-thread-list>
      ${questions.map((q) => `
        <div class="lab-thread" data-thread-id="${esc(q.threadId)}">
          <div data-thread-meta>${esc(q.askerId)} · ${esc(q.status)} · ${esc(q.threadId)}</div>
          <div data-thread-messages>${q.messages.map((m) => `<div>${esc(m.speakerId)}: ${esc(m.body)}</div>`).join('')}</div>
          <label>回复此问题
            <textarea rows="2" data-teacher-reply="${esc(q.threadId)}" placeholder="填写针对该问题的回复…">${esc(getTeacherReplyDraft(q.threadId))}</textarea>
          </label>
          <div class="lab-toolbar">
            <button type="button" class="primary" data-lab-reply-thread="${esc(q.threadId)}">发送回复</button>
          </div>
        </div>
      `).join('') || '<p class="lab-muted">暂无问题可回复（不经提问也可观察）</p>'}
      </div>
  `;
}

function renderObserveGuidanceInner(lab, attempt, subs) {
  const guidance = host.listGuidance(lab, { attemptId: attempt.attemptId });
  const feedbackDraft = getTeacherGuidanceDraft('feedback', '');
  const revisionDraft = getTeacherGuidanceDraft('revision', '');
  const revision2Draft = getTeacherGuidanceDraft('revision-2', '');
  const subFeedbackDraft = getTeacherGuidanceDraft('feedback-on-submission', '');
  return `
      <strong>评价／返修（可编辑正文）</strong>
      <label>过程评价
        <textarea rows="2" data-teacher-guidance="feedback" placeholder="过程评价正文…">${esc(feedbackDraft)}</textarea>
      </label>
      <label>返修
        <textarea rows="2" data-teacher-guidance="revision" placeholder="返修正文…">${esc(revisionDraft)}</textarea>
      </label>
      <label>再发独立返修
        <textarea rows="2" data-teacher-guidance="revision-2" placeholder="另一条独立返修…">${esc(revision2Draft)}</textarea>
      </label>
      <div data-observe-sub-feedback-slot>
      ${subs.length ? `
        <label>评价最新提交
          <textarea rows="2" data-teacher-guidance="feedback-on-submission" placeholder="针对已提交版本…">${esc(subFeedbackDraft)}</textarea>
        </label>` : ''}
      </div>
      <div class="lab-toolbar lab-toolbar-primary">
        <button type="button" data-lab-action="add-feedback">发送过程评价</button>
        <button type="button" data-lab-action="add-revision">发送返修</button>
        <button type="button" data-lab-action="add-revision-2">再发独立返修</button>
        ${subs.length ? '<button type="button" data-lab-action="feedback-on-submission">评价最新提交版本</button>' : ''}
      </div>
      <div data-observe-guidance-history>
      ${guidance.map((g) => `
        <div class="lab-thread" data-guidance-id="${esc(g.guidanceId)}">
          <div>${esc(g.kind)} · ${esc(g.status)} · ${esc(g.guidanceId)} ${g.bindSubmissionId ? `· 提交 ${esc(g.bindSubmissionId)}` : '· 草稿快照'}</div>
          <div>${esc(g.body)}</div>
          ${g.studentResponse ? `<div class="lab-muted">学生回应：${esc(g.studentResponse.body)}</div>` : ''}
          ${g.status === 'pending_review' ? `<button type="button" data-lab-review="${esc(g.guidanceId)}">教师验收通过</button>` : ''}
        </div>
      `).join('') || '<p class="lab-muted">暂无已发送指导</p>'}
      </div>
  `;
}

function ensureBannerRecoveryActions(banner) {
  if (!banner) return;
  let bar = banner.querySelector(':scope > .lab-toolbar');
  if (!bar) {
    bar = document.createElement('div');
    bar.className = 'lab-toolbar';
    banner.appendChild(bar);
  }
  if (!bar.querySelector('[data-lab-action="save"]')) {
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.setAttribute('data-lab-action', 'save');
    saveBtn.textContent = '保存／重试';
    bar.appendChild(saveBtn);
  }
  if (!bar.querySelector('[data-lab-action="canvas-export-recovery"]')) {
    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.setAttribute('data-lab-action', 'canvas-export-recovery');
    expBtn.textContent = '导出恢复 JSON';
    bar.appendChild(expBtn);
  }
}

function removeBannerRecoveryActions(banner) {
  const bar = banner?.querySelector?.(':scope > .lab-toolbar');
  if (bar) bar.remove();
}

/** 同源 banner 节点上按状态切换文案／恢复按钮；观察页不提供写入动作。 */
function syncPersistBannerDom({
  readOnly = false,
  pending = false,
  scopedErr = null,
  ws = null,
} = {}) {
  const banner = rootEl?.querySelector?.('[data-canvas-save-banner]');
  if (!banner) return;
  const offline = Boolean(ws?.offline || ws?.syncStatus === 'offline');
  const dirty = ws?.syncStatus === 'dirty';
  const needsRecovery = Boolean(!readOnly && (pending || scopedErr || offline || dirty));

  if (readOnly) {
    // 只读：反映实际快照／工作区状态，绝不露出保存／导出
    removeBannerRecoveryActions(banner);
    const showStatus = offline || dirty || ws?.syncStatus === 'conflict';
    if (!showStatus) {
      banner.hidden = true;
      banner.classList.add('is-clean');
      return;
    }
    banner.hidden = false;
    banner.classList.toggle('is-clean', false);
    const strong = banner.querySelector('strong') || banner.appendChild(document.createElement('strong'));
    let muted = banner.querySelector('.lab-muted');
    if (!muted) {
      muted = document.createElement('span');
      muted.className = 'lab-muted';
      banner.appendChild(muted);
    }
    if (offline) {
      strong.textContent = '学生工作区离线／未确认';
      muted.textContent = `同步 ${ws?.syncStatus || 'offline'} · rev ${ws?.revision ?? '—'}（观察只读）`;
    } else if (dirty) {
      strong.textContent = '学生工作区未保存';
      muted.textContent = `同步 dirty · rev ${ws?.revision ?? '—'}（观察只读，不提供恢复写入）`;
    } else {
      strong.textContent = '学生工作区状态';
      muted.textContent = `同步 ${ws?.syncStatus || '—'} · rev ${ws?.revision ?? '—'}`;
    }
    return;
  }

  banner.hidden = false;
  banner.classList.toggle('is-clean', !needsRecovery);
  let strong = banner.querySelector('strong');
  if (!strong) {
    strong = document.createElement('strong');
    banner.insertBefore(strong, banner.firstChild);
  }
  let muted = banner.querySelector('.lab-muted');
  if (!muted) {
    muted = document.createElement(needsRecovery ? 'p' : 'span');
    muted.className = 'lab-muted';
    strong.insertAdjacentElement?.('afterend', muted) || banner.appendChild(muted);
  }
  if (scopedErr) {
    strong.textContent = '本机保存未确认';
    muted.textContent = scopedErr;
    ensureBannerRecoveryActions(banner);
  } else if (offline) {
    strong.textContent = '本机保存未确认';
    muted.textContent = '离线未写入本机确认（本地模拟一次失败；点保存／重试可恢复在线成功，非真实断网测试）';
    ensureBannerRecoveryActions(banner);
  } else if (pending || dirty) {
    strong.textContent = '未保存';
    muted.textContent = '有画布或列表编辑尚未确认落盘。平移／缩放不要求保存。';
    ensureBannerRecoveryActions(banner);
  } else {
    strong.textContent = '已保存';
    muted.textContent = ` · 工作区 rev ${ws?.revision ?? '—'}`;
    removeBannerRecoveryActions(banner);
  }
}

function updateCanvasChromeOnly(opts = {}) {
  const feedback = rootEl?.querySelector?.('[data-lab-feedback]');
  const ui = labUi(getState());
  if (feedback) feedback.textContent = ui.message || '';
  const st = getState();
  const u = labUi(st);
  const launch = launchTemplate(st.labHost, st, u, u.pluginId);
  const att = launch.ok ? findSelectedAttempt(st.labHost, st, u, launch.template) : null;
  const ws = att ? st.labHost.workspaces[att.workspaceId] : null;
  const scopedErr = saveErrorForAttempt(att);
  const readOnly = u.view === 'observe' || u.view === 'preview';
  const pending = gatePendingForAttempt(att)
    || Boolean(scopedErr)
    || ws?.syncStatus === 'dirty'
    || Boolean(ws?.offline || ws?.syncStatus === 'offline');
  syncPersistBannerDom({ readOnly, pending, scopedErr, ws });
  const manifest = att ? resolveManifestForAttempt(st.labHost, att.attemptId) : null;
  rootEl?.querySelectorAll?.('[data-manifest-status]').forEach((el) => {
    el.textContent = isResultManifestRecord(manifest)
      ? `清单：${manifest.manifestId} · rev ${manifest.revision} · 工作区 rev ${ws?.revision ?? '—'}`
      : `清单：未固定 · 工作区 rev ${ws?.revision ?? '—'}`;
  });
  if (ws?.project) {
    const anchor = currentPersonalAnchor(ws.project);
    rootEl?.querySelectorAll?.('[data-personal-anchor]').forEach((el) => {
      el.textContent = `问答锚点使用当前个人所选对象（不改作品 revision）。当前锚点：${anchor}`;
    });
  }
  if (ui.message) {
    rootEl?.querySelectorAll?.('[data-lab-status-message]').forEach((el) => {
      el.textContent = ui.message;
    });
  }
  if (u.role === 'teacher' && u.view === 'observe' && att && ws) {
    syncObserveProjectionDom(buildObserveProjection(st.labHost, u, att, ws));
  }
  // 列表／窄屏列表回退：同 scope 与工程对齐（含已在列表、或 canvas 偏好被 CSS 显示列表）
  if (ws?.project) {
    const inner = rootEl?.querySelector?.('#lab-shell-inner');
    const main = inner?.querySelector?.('[data-lab-main]')
      || rootEl?.querySelector?.('[data-lab-main]');
    if (main) {
      syncListFieldsFromProject(main, ws.project, {
        readOnly,
        workspace: ws,
        observe: u.view === 'observe',
        preview: u.view === 'preview',
        surface: preferredStudioSurface(u),
      });
    }
  }
  refreshStudioTeachingPanels(st, u, launch, att, ws, { force: Boolean(opts.forceTeaching) });
  if (!opts.listsOnly && canvasController?.setPersistMessage && !readOnly) {
    canvasController.setPersistMessage(
      scopedErr
        ? `保存未确认：${scopedErr}`
        : (pending ? '未保存' : '已保存'),
      { pending },
    );
  } else if (!opts.listsOnly && !readOnly) {
    canvasController?.paint?.({ skipWorld: true });
  }
}

/** 列表／画布快切：同步稳定外壳 class，不整页重挂 controller。 */
function syncStudioSurfaceDom(main, surfaceNow, {
  workspace = null,
  readOnly = false,
  selectedAttempt = null,
} = {}) {
  const studentMain = main.querySelector('.lab-student-main');
  if (studentMain) {
    // AI 创作室始终保持 is-space 高度链；仅切换表面展示
    studentMain.classList.add('is-space');
    studentMain.dataset.surface = surfaceNow;
  }
  const wsEl = main.querySelector('[data-lab-ai-workspace]');
  if (!wsEl) {
    main.dataset.surface = '';
    return false;
  }
  wsEl.classList.toggle('is-canvas-mode', surfaceNow === 'canvas');
  wsEl.classList.toggle('is-list-mode', surfaceNow === 'list');
  main.querySelectorAll('[data-lab-action="studio-surface-canvas"]').forEach((b) => {
    b.classList.toggle('primary', surfaceNow === 'canvas');
  });
  main.querySelectorAll('[data-lab-action="studio-surface-list"]').forEach((b) => {
    b.classList.toggle('primary', surfaceNow === 'list');
  });
  main.dataset.surface = surfaceNow;
  if (workspace?.project) {
    syncListFieldsFromProject(main, workspace.project, {
      readOnly,
      workspace,
      observe: labUi(getState()).view === 'observe',
      preview: labUi(getState()).view === 'preview',
      surface: surfaceNow,
    });
  }
  if (surfaceNow === 'canvas' && selectedAttempt && workspace) {
    mountStudioCanvasIfNeeded(main, {
      project: workspace.project,
      attempt: selectedAttempt,
      workspace,
      readOnly,
      observe: labUi(getState()).view === 'observe',
    });
  }
  updateCanvasChromeOnly();
  return true;
}

function mutateLab(mutator, { quiet = false } = {}) {
  let result;
  const apply = quiet ? patchStateQuiet : patchState;
  apply((state) => {
    const ensured = ensureLabHost(state);
    const lab = structuredClone(ensured.labHost);
    result = mutator(lab, ensured);
    return { ...ensured, labHost: lab };
  });
  return result;
}

function context(state) {
  return {
    courseId: state.course?.id || IDS.COURSE,
    lessonId: state.workspace?.activeLessonId || 'WORKSPACE-LESSON-001',
    unitTitle: state.unit?.title || '',
    courseTitle: state.course?.title || '',
  };
}

function boundPublication(state, sessionId) {
  const session = state.sessions?.[sessionId];
  if (!session?.publicationId) return null;
  return state.publications.find((p) => p.id === session.publicationId) || null;
}

function launchTemplate(lab, state, ui, pluginId) {
  const pub = boundPublication(state, ui.sessionId);
  if (!pub) {
    return {
      ok: false,
      error: '当前课堂还没有绑定课程发布版。请先到授课桌面选择发布版并开始课堂，或在本页先「发布到课程」。',
    };
  }
  const template = host.resolveTemplateFromPublication(lab, pub, pluginId);
  if (!template) {
    return {
      ok: false,
      error: `课堂绑定的 ${pub.versionLabel || pub.id} 里没有本插件任务。请先确认整包并发布插件任务 → 再发布到课程 → 用新课堂选择该版本。`,
      publication: pub,
    };
  }
  return { ok: true, template, publication: pub };
}

function selectionMode(ui) {
  return ui.role === 'teacher' && ui.view === 'observe'
    ? MODES.STUDENT_PRACTICE
    : ui.role === 'teacher' && ui.view === 'preview'
      ? MODES.TEACHER_PREVIEW
      : MODES.STUDENT_PRACTICE;
}

/** 预览身份与学生身份分离，避免 findSelectedAttempt 用学生 owner 查不到预览。 */
function selectionOwner(ui) {
  if (ui.role === 'teacher' && ui.view === 'preview') {
    return { ownerType: 'preview', ownerId: 'teacher-preview' };
  }
  return {
    ownerType: ui.ownerType || 'user',
    ownerId: ui.studentId,
  };
}

function findSelectedAttempt(lab, state, ui, template) {
  if (!template) return null;
  const owner = selectionOwner(ui);
  return host.findAttemptBySelection(lab, {
    courseId: context(state).courseId,
    lessonId: context(state).lessonId,
    pluginId: ui.pluginId,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    ownerType: owner.ownerType,
    ownerId: owner.ownerId,
    sessionId: ui.sessionId,
    mode: selectionMode(ui),
  });
}

function bufferKeyFor(state, ui, attempt) {
  const ctx = context(state);
  const owner = selectionOwner(ui);
  return makeBufferKey({
    courseId: ctx.courseId,
    lessonId: ctx.lessonId,
    sessionId: ui.sessionId,
    pluginId: ui.pluginId,
    ownerType: owner.ownerType,
    ownerId: owner.ownerId,
    attemptId: attempt?.attemptId || ui.attemptId || 'none',
  });
}

function draftBufferKeyFor(state, ui, templateId) {
  const ctx = context(state);
  return makeDraftBufferKey({
    courseId: ctx.courseId,
    lessonId: ctx.lessonId,
    pluginId: ui.pluginId,
    templateId: templateId || 'none',
  });
}

function syncBufferContext(state, ui, attempt) {
  activateBufferContext(bufferKeyFor(state, ui, attempt));
}

function syncDraftBufferContext(state, ui, templateId) {
  activateDraftBufferContext(draftBufferKeyFor(state, ui, templateId));
}

function commBufferKeyFor(state, ui) {
  const ctx = context(state);
  return makeCommBufferKey({
    courseId: ctx.courseId,
    lessonId: ctx.lessonId,
    sessionId: ui.sessionId,
    pluginId: ui.pluginId,
    studentId: ui.studentId,
    targetType: 'owner',
    targetId: `${ui.ownerType || 'user'}:${ui.studentId}`,
  });
}

function syncCommBufferContext(state, ui) {
  activateCommBufferContext(commBufferKeyFor(state, ui));
}

function resolveManifestForAttempt(lab, attemptId) {
  if (!attemptId || !lab) return null;
  const selectedId = getSelectedManifestForAttempt(attemptId);
  // 选中与回退均只接受真实成果清单；指导快照（snap:）永不入选
  return pickResultManifestForAttempt(lab, attemptId, selectedId);
}

function requiredSlotsFor(template) {
  return (template?.submissionRequirements || [])
    .filter((r) => r.required)
    .map((r) => r.slotId);
}

function nlBrief(text) {
  return esc(text || '').replace(/\n/g, '<br />');
}

/** 课堂固定模板的作业要求（完整 brief，保留换行）+ 易读必交项 */
function renderAssignmentRequirements(template, { observe = false } = {}) {
  if (!template) {
    return `<div class="lab-panel"><strong>作业要求</strong><p class="lab-muted">无课堂绑定模板</p></div>`;
  }
  const reqs = listReadableRequirements(template);
  const required = reqs.filter((r) => r.required);
  const optional = reqs.filter((r) => !r.required);
  return `
    <div class="lab-panel lab-assignment" data-lab-assignment>
      <strong>作业要求${observe ? '（只读对照）' : ''}</strong>
      <p class="lab-muted">课堂固定模板 ${esc(template.title || template.templateId)} · <strong>第 ${esc(String(template.templateVersion))} 版</strong>（不以未发布草稿为准）</p>
      <div class="lab-brief">${nlBrief(template.brief) || '<span class="lab-muted">（无文字要求）</span>'}</div>
      <p class="lab-section-title">必交成果</p>
      <ul class="lab-req-readable">
        ${required.map((r) => `<li><strong>${esc(r.label)}</strong> · ${esc(r.kind)} · 至少 ${esc(String(r.minCount))} 项 <span class="lab-muted">(${esc(r.slotId)})</span></li>`).join('') || '<li class="lab-muted">模板未标必交</li>'}
      </ul>
      ${optional.length ? `
        <p class="lab-section-title">可选成果</p>
        <ul class="lab-req-readable">
          ${optional.map((r) => `<li>${esc(r.label)} · ${esc(r.kind)} · 至少 ${esc(String(r.minCount))} 项</li>`).join('')}
        </ul>` : ''}
    </div>
  `;
}

function mediaAssetCard(asset, { fallbackLabel = '媒体' } = {}) {
  if (!asset || typeof asset !== 'object') {
    return `<div class="lab-media-card is-empty"><span class="lab-muted">无可预览媒体／占位</span></div>`;
  }
  const label = asset.label || asset.id || fallbackLabel;
  const shot = asset.sourceShotId || asset.shotId || '';
  const demo = asset.demo ? '<span class="lab-badge">演示</span>' : '';
  const kind = asset.kind || 'image';
  const url = asset.dataUrl || asset.url || '';
  let body;
  if (kind === 'video') {
    body = isSafeImageDataUrl(url)
      ? `<img alt="${esc(label)}" src="${esc(url)}" />`
      : '<span class="lab-muted">无可预览媒体／占位（视频未提供可渲染画面）</span>';
  } else if (isSafeImageDataUrl(url)) {
    body = `<img alt="${esc(label)}" src="${esc(url)}" />`;
  } else {
    body = '<span class="lab-muted">无可预览媒体／占位</span>';
  }
  return `
    <figure class="lab-media-card">
      ${body}
      <figcaption>
        ${esc(label)} ${demo}
        ${shot ? `<span class="lab-muted">· 镜头 ${esc(shot)}</span>` : ''}
        <span class="lab-muted">· 非真实 AI 计费结果</span>
      </figcaption>
    </figure>
  `;
}

function renderResultMediaPanel(project) {
  const results = project?.results || [];
  const blocks = results.map((r) => {
    const desc = describeRequirement({ slotId: r.slotId, kind: r.kind, required: false, minCount: (r.assets || []).length });
    const assets = Array.isArray(r.assets) ? r.assets : [];
    return `
      <div class="lab-result-block">
        <div><strong>${esc(desc.label || r.slotId)}</strong> · ${esc(desc.kind || r.kind || '—')}
          <span class="lab-muted">(${esc(r.slotId)}${r.schema ? ` · ${esc(r.schema)}` : ''})</span>
          ${r.demo ? '<span class="lab-badge">演示</span>' : ''}
        </div>
        <div class="lab-media-row">
          ${assets.length
    ? assets.map((a) => mediaAssetCard(a, { fallbackLabel: desc.label })).join('')
    : (r.kind === 'structured_data'
      ? `<p class="lab-muted">结构化条目 ${(r.data || []).length} 条（无媒体预览）</p>`
      : '<p class="lab-muted">无可预览媒体／占位</p>')}
        </div>
      </div>`;
  });
  return `
    <div class="lab-panel">
      <strong>成果与媒体</strong>
      <p class="lab-muted">仅展示当前作品已有媒体；参考图不等于生成结果。${esc(STUDIO_IMAGE_SUPPORT_COPY)}</p>
      ${blocks.join('') || '<p class="lab-muted">暂无成果槽位</p>'}
    </div>
  `;
}

function renderGenerationHistoryPanel(project) {
  const hist = project?.generationHistory || [];
  if (!hist.length) {
    return `
      <div class="lab-panel">
        <strong>生成历史（模拟）</strong>
        <p class="lab-muted">无</p>
      </div>`;
  }
  return `
    <div class="lab-panel">
      <strong>生成历史（模拟）</strong>
      ${hist.map((h) => {
    const media = [
      ...(Array.isArray(h.media) ? h.media : []),
      ...(Array.isArray(h.mediaRecoverable) ? h.mediaRecoverable : []),
    ];
    return `
        <div class="lab-gen-hist">
          <div>${esc(h.status)} · ${esc(h.note || h.id || '')}
            ${h.demo ? '<span class="lab-badge">演示</span>' : ''}
            ${h.shotId ? `<span class="lab-muted">· 镜头 ${esc(h.shotId)}</span>` : ''}
          </div>
          <div class="lab-media-row">
            ${media.length
    ? media.map((m) => mediaAssetCard(m, { fallbackLabel: '历史媒体' })).join('')
    : '<span class="lab-muted">无可预览媒体／占位</span>'}
          </div>
        </div>`;
  }).join('')}
    </div>
  `;
}

function renderWorkflowBanner(wf) {
  if (!wf) return '';
  return `
    <div class="lab-workflow" data-lab-workflow>
      <strong class="lab-section-title">${esc(wf.headline)}</strong>
      ${wf.versionNote ? `<p class="lab-muted">${esc(wf.versionNote)}</p>` : ''}
      ${wf.blockers.length ? `<ul class="lab-workflow-blockers">${wf.blockers.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
      <ol class="lab-workflow-next">
        ${wf.nextSteps.map((s) => `<li>${esc(s)}</li>`).join('') || '<li class="lab-muted">暂无</li>'}
      </ol>
    </div>
  `;
}

function renderCommStorageBanner() {
  const st = getCommStorageStatus();
  if (!st || st.state === 'ok') return '';
  const msg = st.message || '沟通草稿未能可靠写入浏览器存储';
  return `
    <div class="lab-storage-warn" data-lab-comm-storage role="status">
      <strong>沟通草稿存储异常</strong>
      <p>${esc(msg)}</p>
      <p class="lab-muted">当前输入仍留在本页内存；刷新可能丢失。损坏的原始载荷不会被悄悄覆盖或删除。</p>
      <div class="lab-toolbar">
        <button type="button" data-lab-comm-retry>重试保存当前未发送草稿</button>
        <button type="button" data-lab-comm-export>复制／导出原值与当前草稿</button>
        ${st.state === 'corrupt' || st.state === 'blocked_corrupt'
          ? '<button type="button" data-lab-comm-ack-corrupt>确认保留原载荷备份并写入当前草稿</button>'
          : ''}
      </div>
    </div>
  `;
}

function currentDraftRecord(lab, state, ui) {
  const entry = getAdapter(ui.pluginId);
  if (!entry) return { draftKey: null, draft: null, templateId: null };
  const templateId = entry.sampleDraft().templateId;
  const ctx = context(state);
  const draftKey = `${ctx.courseId}::${ctx.lessonId}::${templateId}`;
  return {
    draftKey,
    templateId,
    draft: lab.templateDrafts[draftKey] || null,
  };
}

/** Flush teacher configure buffers into the matching template draft only. */
function flushDraftBuffersToLab() {
  const state = getState();
  const ui = labUi(state);
  if (ui.role !== 'teacher' || ui.view !== 'configure') return;
  const lab = state.labHost;
  if (!lab) return;
  const { draftKey, templateId, draft } = currentDraftRecord(lab, state, ui);
  if (!draftKey || !draft) return;
  syncDraftBufferContext(state, ui, templateId);
  if (!hasTouchedDraftFields()) return;
  const entry = getAdapter(ui.pluginId);
  mutateLab((labState, st) => {
    const live = labState.templateDrafts[draftKey];
    if (!live) return null;
    const changed = applyTouchedToDraft(live, {
      updatePreparationShot: entry?.adapter?.updatePreparationShot?.bind(entry.adapter),
    });
    if (!changed) return null;
    return host.saveTemplateDraft(labState, live, context(st));
  }, { quiet: true });
  const after = getState().labHost?.templateDrafts?.[draftKey];
  if (after) {
    syncDraftBufferContext(getState(), labUi(getState()), templateId);
    consumeSyncedDraftFields(after);
  }
}

function redactTechValue(value, depth = 0) {
  if (value == null) return value;
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.length > 96) {
      return `${value.slice(0, 48)}…[dataUrl ${value.length} chars]`;
    }
    if (value.length > 280) return `${value.slice(0, 160)}…[+${value.length - 160}]`;
    return value;
  }
  if (Array.isArray(value)) {
    if (depth > 4) return `[array ${value.length}]`;
    return value.slice(0, 40).map((v) => redactTechValue(v, depth + 1));
  }
  if (typeof value === 'object') {
    if (depth > 4) return '{…}';
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/^(dataUrl|privateAnswer|teacherKey)$/i.test(k) && typeof v === 'string') {
        out[k] = redactTechValue(v, depth + 1);
        continue;
      }
      out[k] = redactTechValue(v, depth + 1);
    }
    return out;
  }
  return value;
}

function renderTechDetails(label, payload) {
  const safe = redactTechValue(payload);
  const text = JSON.stringify(safe, null, 2);
  return `
    <details class="lab-tech">
      <summary>${esc(label)}（技术详情·已脱敏／截短）</summary>
      <pre class="lab-tech-pre">${esc(text)}</pre>
    </details>
  `;
}

function workspaceAdapters(pluginId) {
  const entry = getAdapter(pluginId);
  if (!entry?.adapter) return {};
  return {
    updateShot: entry.adapter.updateShot?.bind(entry.adapter),
    ensurePromptResult: entry.adapter.ensurePromptResult?.bind(entry.adapter),
    setCondition: entry.adapter.setCondition?.bind(entry.adapter),
    setReport: entry.adapter.setReport?.bind(entry.adapter),
  };
}

function isStudioHash(hash = typeof location !== 'undefined' ? location.hash : '') {
  const h = String(hash || '').replace(/^#/, '');
  return h === 'studio' || h.startsWith('studio/') || h.startsWith('studio?');
}

/** /#studio：打开原宿主，不重置身份／数据，不自动启动或提交。 */
function syncStudioHashRoute() {
  if (typeof location === 'undefined') return;
  if (!isStudioHash(location.hash)) return;
  if (!rootEl) return;
  if (!isPluginHostOpen()) openPluginHost();
}

function onCanvasBeforeUnload(e) {
  if (!canvasPersistGate.isPending() && !canvasSaveError && !hasTouchedWorkspaceFields('miframe.ai-studio')) {
    return;
  }
  e.preventDefault();
  e.returnValue = '有未保存或未确认的画布编辑，离开可能丢失。';
}

export function mountPluginHost(el) {
  if (mounted) return;
  rootEl = el;
  mounted = true;
  rootEl.className = 'lab-shell-host';
  rootEl.innerHTML = '<div class="lab-shell" id="lab-shell-inner"></div>';
  rootEl.addEventListener('click', onClick);
  rootEl.addEventListener('change', onChange);
  rootEl.addEventListener('input', onInput);
  bindEditableCompositionListeners();
  if (typeof window !== 'undefined') {
    window.addEventListener('hashchange', syncStudioHashRoute);
    window.addEventListener('beforeunload', onCanvasBeforeUnload);
  }
  renderPluginHost({ force: true });
  syncStudioHashRoute();
}

export function openPluginHost(options = {}) {
  if (!rootEl) return;
  if (options.pluginId || options.view || options.role) {
    setLabUi({
      pluginId: options.pluginId || labUi(getState()).pluginId,
      view: options.view || 'configure',
      role: options.role || 'teacher',
      attemptId: null,
      message: '',
    });
  }
  rootEl.classList.add('is-open');
  rootEl.hidden = false;
  document.body.classList.add('lab-host-open');
  bindEditableCompositionListeners();
  renderPluginHost({ force: true });
}

export function closePluginHost() {
  if (!rootEl) return;
  flushBuffersToWorkspace();
  flushDraftBuffersToLab();
  unbindEditableCompositionListeners();
  rootEl.classList.remove('is-open');
  rootEl.hidden = true;
  document.body.classList.remove('lab-host-open');
  patchState((s) => ({ ...s, ui: { ...s.ui, route: s.ui.route === 'lab' ? 'plugins' : s.ui.route } }));
}

export function isPluginHostOpen() {
  return Boolean(rootEl?.classList.contains('is-open'));
}

/**
 * Flush only the active context's touched fields into the matching attempt.
 * Teacher observe/configure never write; untouched empty buffers never clear project data.
 */
function flushBuffersToWorkspace() {
  const state = getState();
  const ui = labUi(state);
  if (!isWritableLabUi(ui)) return;
  const lab = state.labHost;
  if (!lab) return;
  const launch = launchTemplate(lab, state, ui, ui.pluginId);
  if (!launch.ok) return;
  const attempt = findSelectedAttempt(lab, state, ui, launch.template);
  if (!attempt) return;
  syncBufferContext(state, ui, attempt);
  mutateLab((labState) => {
    const ws = labState.workspaces[attempt.workspaceId];
    if (!ws?.project) return null;
    const changed = applyTouchedToProject(ws.project, ui.pluginId, workspaceAdapters(ui.pluginId));
    if (changed) ws.syncStatus = 'dirty';
    return changed ? { ok: true } : null;
  }, { quiet: true });
}

/** Flush current writable context, then change lab UI (never flush old buffers into the next owner). */
function switchLabUi(patch, { forceRender = true } = {}) {
  flushBuffersToWorkspace();
  flushDraftBuffersToLab();
  const prev = labUi(getState());
  const identityChanged = [
    'studentId', 'role', 'view', 'sessionId', 'pluginId', 'attemptId',
    'ownerType', 'ownerId', 'observerId',
  ].some((k) => patch[k] !== undefined && patch[k] !== prev[k]);
  if (identityChanged) {
    // 旧身份仍有效时先收敛 A 未失焦输入／画布增量，再失效实例
    mergeCanvasIntoLiveWorkspace();
    disposeCanvasController();
    // 保留按 scope 隔离的 pendingSubmissionRetry／saveError，不因切 B 清掉 A
  }
  setLabUi(patch);
  if (forceRender) queueRender(true);
}

export function renderPluginHost(opts = {}) {
  if (!rootEl || !rootEl.classList.contains('is-open')) return;
  const state = ensureLabHost(getState());
  if (state !== getState()) {
    patchState(() => state);
    return;
  }
  const ui = labUi(state);
  const ctx = context(state);
  const lab = state.labHost;
  const actors = demoActors();
  const plugin = listRegisteredPlugins().find((p) => p.pluginId === ui.pluginId) || listRegisteredPlugins()[0];
  const adapterEntry = getAdapter(plugin.pluginId);
  const launch = launchTemplate(lab, state, ui, plugin.pluginId);
  const template = launch.ok ? launch.template : null;
  const selectedAttempt = findSelectedAttempt(lab, state, ui, template);
  const workspace = selectedAttempt ? lab.workspaces[selectedAttempt.workspaceId] : null;

  // 同步 attemptId 到完整选择，禁止串课堂残留
  if (selectedAttempt && ui.attemptId !== selectedAttempt.attemptId) {
    setLabUi({ attemptId: selectedAttempt.attemptId }, { quiet: true });
  } else if (!selectedAttempt && ui.attemptId) {
    setLabUi({ attemptId: null }, { quiet: true });
  }

  // 按当前选择键激活缓冲；切学生／课堂／插件不串写
  syncBufferContext(getState(), labUi(getState()), selectedAttempt);
  syncCommBufferContext(getState(), labUi(getState()));
  const draftMeta = currentDraftRecord(lab, state, ui);
  if (ui.role === 'teacher' && ui.view === 'configure') {
    syncDraftBufferContext(state, ui, draftMeta.templateId);
  }

  const nextKey = [
    ui.view, ui.role, ui.pluginId, ui.studentId, ui.sessionId,
    ui.ownerType, selectedAttempt?.attemptId || 'none', template?.templateVersion || 'none',
    draftMeta.templateId || 'none',
  ].join('|');
  const surfaceNow = preferredStudioSurface(ui);

  const active = document.activeElement;
  const focusShot = active?.getAttribute?.('data-shot-prompt');
  const focusChem = active?.getAttribute?.('data-chem-var');
  const focusReport = active?.hasAttribute?.('data-chem-report');
  const focusQ = active?.hasAttribute?.('data-student-question');
  const focusRev = active?.getAttribute?.('data-rev-response');
  const focusReply = active?.getAttribute?.('data-teacher-reply');
  const focusGuide = active?.getAttribute?.('data-teacher-guidance');
  const focusDraftTitle = active?.hasAttribute?.('data-draft-title');
  const focusDraftBrief = active?.hasAttribute?.('data-draft-brief');
  const focusDraftScript = active?.hasAttribute?.('data-draft-script');
  const focusCandPrompt = active?.getAttribute?.('data-cand-prompt');
  const focusCandSource = active?.getAttribute?.('data-cand-source');
  const focusCanvasField = active?.classList?.contains?.('miframe-canvas-prompt')
    || active?.classList?.contains?.('miframe-canvas-note')
    || Boolean(active?.closest?.('.miframe-canvas-shell textarea'));
  const focusCanvasObjectId = active?.dataset?.objectId;
  const focusCanvasFieldName = active?.dataset?.field;
  const selStart = active?.selectionStart;
  const selEnd = active?.selectionEnd;
  const composing = Boolean(
    active?.isComposing
    || isEditableComposing(active)
    || active?.closest?.('[data-canvas-world]')?.dataset?.composing === '1'
    || canvasController?.isComposing?.(),
  );
  const typing = Boolean(
    focusShot || focusChem || focusReport || focusQ || focusRev
    || focusReply || focusGuide
    || focusDraftTitle || focusDraftBrief || focusDraftScript
    || focusCandPrompt || focusCandSource
    || focusCanvasField
    || composing
    || canvasController?.hasPendingText?.(),
  );

  // 列表与画布均使用主工作区全宽，避免列表退回三栏挤在左侧
  const spaceMode = ui.pluginId === 'miframe.ai-studio'
    && (ui.view === 'workspace' || ui.view === 'observe' || ui.view === 'preview');

  const inner = rootEl.querySelector('#lab-shell-inner');
  const structureChanged = structureKey !== nextKey || !inner.dataset.hydrated;
  // force 不得绕过输入／组合／拖动保护
  const canvasBusy = Boolean(
    canvasController?.isInteracting?.()
    || composing
    || typing,
  );
  const allowShellRebuild = structureChanged && !canvasBusy;
  let didRebuildShell = false;
  if (allowShellRebuild) {
    structureKey = nextKey;
    didRebuildShell = true;
    teachingPanelFp = '';
    inner.innerHTML = `
      <header class="lab-topbar lab-topbar-compact">
        <div>
          <h1>教学插件宿主 · ${esc(plugin.name)}</h1>
          <div class="lab-meta">
            <span class="lab-badge">FIX08 · 本地模拟</span>
            <span class="lab-badge warn">非真实服务</span>
            <span>${esc(ctx.lessonId)}</span>
          </div>
        </div>
        <div class="lab-toolbar">
          <button type="button" data-lab-role="teacher" class="${ui.role === 'teacher' ? 'primary' : ''}">教师</button>
          <button type="button" data-lab-role="student" class="${ui.role === 'student' ? 'primary' : ''}">学生</button>
          <button type="button" data-lab-close>返回</button>
        </div>
      </header>
      <div class="lab-body ${spaceMode ? 'lab-body-space' : ''}">
        <aside class="lab-col lab-col-nav" data-lab-nav hidden></aside>
        <section class="lab-col lab-col-main" data-lab-main></section>
        <aside class="lab-col lab-col-side" data-lab-side hidden></aside>
      </div>
    `;
    inner.dataset.hydrated = '1';
    // 结构变化才 dispose
    disposeCanvasController();
  }

  const nav = inner.querySelector('[data-lab-nav]');
  const main = inner.querySelector('[data-lab-main]');
  const side = inner.querySelector('[data-lab-side]');
  if (!nav || !main || !side) return;

  const body = inner.querySelector('.lab-body');
  if (body) body.classList.toggle('lab-body-space', spaceMode);
  ensureTopRoster(inner, ui, actors, state, spaceMode);

  // 同归属非结构更新：禁止强制整页重挂；只更新反馈／画布 chrome
  if (canvasBusy) {
    updateCanvasChromeOnly();
    return;
  }

  // surface 切换：同步 student-main／workspace 稳定外壳，不整页重挂
  if (main.dataset.studioReady && main.dataset.surface !== surfaceNow) {
    const ok = syncStudioSurfaceDom(main, surfaceNow, {
      workspace,
      readOnly: ui.view === 'observe' || ui.view === 'preview',
      selectedAttempt,
    });
    if (!ok) main.dataset.surface = '';
  }

  const needMainHtml = didRebuildShell || !main.dataset.studioReady || opts.forceSoftMain;
  if (needMainHtml) {
    if (!spaceMode) {
      nav.hidden = false;
      side.hidden = false;
      nav.innerHTML = renderNav(ui, plugin, actors, state);
      side.innerHTML = renderSide(state, ui, lab, selectedAttempt, launch);
    } else {
      nav.hidden = true;
      side.hidden = true;
      nav.innerHTML = '';
      side.innerHTML = '';
    }

    main.innerHTML = ui.role === 'student'
      ? renderStudentMain(state, ui, plugin, adapterEntry, template, selectedAttempt, workspace, launch)
      : renderTeacherMain(state, ui, plugin, adapterEntry, template, selectedAttempt, workspace, lab, launch);
    main.dataset.studioReady = '1';
    main.dataset.surface = surfaceNow;
  } else {
    updateCanvasChromeOnly();
  }

  const feedback = main.querySelector('[data-lab-feedback]');
  if (feedback && ui.message) feedback.textContent = ui.message;

  const canvasRoot = main.querySelector('[data-studio-canvas-root]');
  if (canvasRoot && ui.pluginId === 'miframe.ai-studio' && workspace?.project) {
    const observe = ui.role === 'teacher' && ui.view === 'observe';
    const preview = ui.role === 'teacher' && ui.view === 'preview';
    mountStudioCanvasIfNeeded(main, {
      project: workspace.project,
      attempt: selectedAttempt,
      workspace,
      readOnly: observe || preview,
      observe,
    });
  }

  // 恢复焦点与选区
  queueMicrotask(() => {
    let el = null;
    if (focusShot) el = rootEl.querySelector(`[data-shot-prompt="${CSS.escape(focusShot)}"]`);
    else if (focusChem) el = rootEl.querySelector(`[data-chem-var="${CSS.escape(focusChem)}"]`);
    else if (focusReport) el = rootEl.querySelector('[data-chem-report]');
    else if (focusQ) el = rootEl.querySelector('[data-student-question]');
    else if (focusRev) el = rootEl.querySelector(`[data-rev-response="${CSS.escape(focusRev)}"]`);
    else if (focusReply) el = rootEl.querySelector(`[data-teacher-reply="${CSS.escape(focusReply)}"]`);
    else if (focusGuide) el = rootEl.querySelector(`[data-teacher-guidance="${CSS.escape(focusGuide)}"]`);
    else if (focusDraftTitle) el = rootEl.querySelector('[data-draft-title]');
    else if (focusDraftBrief) el = rootEl.querySelector('[data-draft-brief]');
    else if (focusDraftScript) el = rootEl.querySelector('[data-draft-script]');
    else if (focusCandPrompt) el = rootEl.querySelector(`[data-cand-prompt="${CSS.escape(focusCandPrompt)}"]`);
    else if (focusCandSource) el = rootEl.querySelector(`[data-cand-source="${CSS.escape(focusCandSource)}"]`);
    else if (focusCanvasObjectId && focusCanvasFieldName) {
      el = rootEl.querySelector(
        `textarea[data-object-id="${CSS.escape(focusCanvasObjectId)}"][data-field="${CSS.escape(focusCanvasFieldName)}"]`,
      );
    }
    if (el) {
      el.focus();
      if (typeof selStart === 'number' && el.setSelectionRange) {
        try { el.setSelectionRange(selStart, selEnd); } catch { /* ignore */ }
      }
    }
  });
}

function renderIdentityControls(ui, actors, state, { compact = false } = {}) {
  const pub = boundPublication(state, ui.sessionId);
  const showStudents = ui.role === 'student' || ui.view === 'observe' || ui.view === 'preview';
  return `
        ${ui.role === 'teacher' ? `
          <div class="lab-toolbar" style="flex-direction:column;align-items:stretch">
            <button type="button" data-lab-view="configure" class="${ui.view === 'configure' ? 'primary' : ''}">任务配置与发布</button>
            <button type="button" data-lab-view="observe" class="${ui.view === 'observe' ? 'primary' : ''}">班级观察／指导</button>
            <button type="button" data-lab-view="preview" class="${ui.view === 'preview' ? 'primary' : ''}">教师预览（不可提交）</button>
          </div>
        ` : `
          <div class="lab-toolbar" style="flex-direction:column;align-items:stretch">
            <button type="button" data-lab-view="workspace" class="${ui.view === 'workspace' ? 'primary' : ''}">学生工作区</button>
          </div>
        `}
        <h3>演示身份</h3>
        <p class="lab-muted">浏览器切换仅为本地演示，不宣称真实鉴权。</p>
        ${showStudents ? `
          <div class="lab-list">
            ${actors.students.map((s) => `<button type="button" class="block ${ui.studentId === s.id ? 'selected' : ''}" data-lab-student="${s.id}" data-owner-type="user">${esc(s.name)}</button>`).join('')}
            <button type="button" class="block ${ui.studentId === actors.group.id ? 'selected' : ''}" data-lab-student="${actors.group.id}" data-owner-type="group">小组甲</button>
          </div>
        ` : ''}
        <h3>课次／课堂</h3>
        <select data-lab-session="1" aria-label="课堂会话">
          <option value="${IDS.SESSION_001}" ${ui.sessionId === IDS.SESSION_001 ? 'selected' : ''}>课堂 SESSION_001</option>
          <option value="${IDS.SESSION_002}" ${ui.sessionId === IDS.SESSION_002 ? 'selected' : ''}>课堂 SESSION_002</option>
        </select>
        <p class="lab-muted">绑定发布：${pub ? esc(pub.versionLabel || pub.id) : '未开课／未绑定'}${compact ? '' : ''}</p>
  `;
}

function renderRosterPopover(ui, actors, state) {
  return `
    <details class="lab-roster-pop" data-lab-roster>
      <summary>班级／学生</summary>
      <div class="lab-roster-body">
        ${renderIdentityControls(ui, actors, state, { compact: true })}
      </div>
    </details>
  `;
}

function ensureTopRoster(inner, ui, actors, state, spaceMode) {
  const toolbar = inner?.querySelector?.('.lab-topbar .lab-toolbar');
  if (!toolbar) return;
  let pop = toolbar.querySelector('[data-lab-roster]');
  // 全宽空间模式收起侧栏时，顶栏提供同一套 data-lab-student／session 入口
  if (!spaceMode) {
    if (pop) pop.remove();
    return;
  }
  const html = renderRosterPopover(ui, actors, state);
  if (!pop) {
    const wrap = document.createElement('div');
    wrap.innerHTML = html;
    const node = wrap.firstElementChild || wrap.children?.[0];
    if (node) prependChild(toolbar, node);
    return;
  }
  const body = pop.querySelector('.lab-roster-body');
  if (body) body.innerHTML = renderIdentityControls(ui, actors, state, { compact: true });
}

function prependChild(parent, node) {
  if (!parent || !node) return;
  if (typeof parent.insertBefore === 'function') {
    parent.insertBefore(node, parent.firstChild || null);
    return;
  }
  parent.appendChild(node);
  const kids = Array.from(parent.children || []);
  for (const k of kids) {
    if (k !== node) parent.appendChild(k);
  }
}

function renderNav(ui, plugin, actors, state) {
  const plugins = listRegisteredPlugins();
  return `
    <details class="lab-fold lab-fold-nav" open>
      <summary class="lab-fold-summary">导航 · 插件／视图／身份</summary>
      <div class="lab-fold-body">
        <h2>插件</h2>
        <div class="lab-list">
          ${plugins.map((p) => `<button type="button" class="block ${p.pluginId === plugin.pluginId ? 'selected' : ''}" data-lab-plugin="${esc(p.pluginId)}">${esc(p.name)}<div class="lab-muted">${esc(p.pluginId)}</div></button>`).join('')}
        </div>
        <h3>视图</h3>
        ${renderIdentityControls(ui, actors, state)}
      </div>
    </details>
  `;
}

function renderTeacherMain(state, ui, plugin, adapterEntry, template, attempt, workspace, lab, launch) {
  if (ui.view === 'observe') return renderObserve(ui, attempt, workspace, lab);
  if (ui.view === 'preview') return renderTeacherPreview(ui, plugin, attempt, workspace, launch, template);
  return renderTeacherConfigure(state, ui, plugin, adapterEntry, template, lab, launch);
}

function renderTeacherPreview(ui, plugin, attempt, workspace, launch, template) {
  const project = workspace?.project;
  return `
    <h2>教师预览</h2>
    <p class="lab-muted">独立 preview／teacher-preview 工作区，不可提交，不改学生 attempt。${launch.ok ? '' : esc(launch.error)}</p>
    <p class="lab-feedback" data-lab-feedback></p>
    <div class="lab-toolbar">
      <button type="button" class="primary" data-lab-action="launch-preview">启动／恢复预览</button>
    </div>
    ${!attempt || !project
      ? '<p class="lab-muted">尚未启动预览（查询键已对齐 preview 身份）。</p>'
      : `
        <p class="lab-muted">预览 attempt ${esc(attempt.attemptId)} · 模板 v${esc(String(attempt.templateVersion))} · ${esc(attempt.owner?.type)}/${esc(attempt.owner?.id)}</p>
        ${plugin.pluginId === 'miframe.ai-studio'
          ? renderAiWorkspace(project, attempt, workspace, template, { preview: true })
          : renderChemWorkspace(project, attempt, workspace, template, { preview: true })}
        ${renderTechDetails('预览工程 JSON', project)}
      `}
  `;
}

function renderRequirementEditor(draft, plugin) {
  const manifest = plugin;
  const reqs = draft?.submissionRequirements || [];
  const outputKinds = manifest.outputKinds || [];
  const presets = plugin.pluginId === 'miframe.ai-studio'
    ? [
      { slotId: 'prompts', kind: 'structured_data', schema: 'ai.shot_prompt_list.v1', label: '提示词列表' },
      { slotId: 'selected-images', kind: 'image', label: '选定图片' },
      { slotId: 'selected-videos', kind: 'video', label: '选定视频（可选）' },
    ]
    : [
      { slotId: 'measurements', kind: 'structured_data', schema: 'chem.measurements.v1', label: '测量记录' },
      { slotId: 'report', kind: 'document', label: '简短报告' },
    ];
  return presets.map((p) => {
    const cur = reqs.find((r) => r.slotId === p.slotId);
    const supported = outputKinds.includes(p.kind) || (p.schema && outputKinds.includes(p.schema));
    const checked = Boolean(cur?.required);
    const minCount = cur?.minCount ?? (p.slotId === 'selected-videos' ? 0 : 1);
    return `
      <label class="lab-req-row ${supported ? '' : 'is-unsupported'}">
        <input type="checkbox" data-req-slot="${esc(p.slotId)}" ${checked ? 'checked' : ''} ${supported ? '' : 'disabled'} />
        <span class="lab-req-copy">
          <span class="lab-req-title">${esc(p.label)}</span>
          <span class="lab-muted">${esc(p.kind)}${p.schema ? ` · ${esc(p.schema)}` : ''}</span>
        </span>
        <input type="number" min="0" max="8" step="1" data-req-min="${esc(p.slotId)}" value="${esc(minCount)}" ${supported ? '' : 'disabled'} aria-label="${esc(p.label)} 数量" />
        ${supported ? '' : '<span class="lab-muted lab-req-note">插件不支持</span>'}
      </label>
    `;
  }).join('');
}

function renderAssetBindingList(draft) {
  const assets = draft?.assets || {};
  const bindings = draft?.inputBindings || [];
  if (!bindings.length) return '<p class="lab-muted">暂无素材绑定</p>';
  return `
    <ul class="lab-asset-list">
      ${bindings.map((b, idx) => {
    const asset = assets[b.assetRef?.assetId];
    const label = asset?.label || b.assetRef?.assetId || '未知';
    const ver = b.assetRef?.version ?? '—';
    const raw = asset?.dataUrl || '';
    const thumb = isSafeImageDataUrl(raw)
      ? `<img class="lab-thumb" alt="" src="${esc(raw)}" />`
      : (raw
        ? '<span class="lab-muted lab-thumb-ph">无可预览媒体／占位</span>'
        : '');
    return `<li data-binding-index="${idx}">
          ${thumb}
          <div>
            <div><strong>${esc(b.slotId)}</strong> · ${esc(label)}</div>
            <div class="lab-muted">${esc(b.assetRef?.assetId)} @v${esc(String(ver))} · ${esc(b.kind || '')}</div>
          </div>
        </li>`;
  }).join('')}
    </ul>
  `;
}

function renderCandidateEditor(draft, pluginId) {
  if (pluginId !== 'miframe.ai-studio') {
    return '<p class="lab-muted">化学样例使用通用配置；不宣称科学仿真。</p>';
  }
  const prep = draft?._preparationCandidate;
  if (!prep) return '<p class="lab-muted">尚未准备分镜候选</p>';
  const stale = draft
    ? (getAdapter(pluginId)?.adapter?.isPreparationStale?.(draft, prep, draft.extension?.preparationMode)
      || { stale: false })
    : { stale: false };
  const shots = prep.objects || [];
  return `
    <p class="lab-muted">状态 ${esc(prep.status)} · 画布参考 ${(prep.canvasRefs || []).length} · 镜头 ${shots.length}
      ${stale.stale ? ` · <span class="lab-badge err">已过期：${esc(stale.reason)}</span>` : ' · <span class="lab-badge ok">与当前绑定一致</span>'}</p>
    ${prep.status === 'inputs_only' ? '<p class="lab-muted">自主拆镜模式：仅输入，无教师候选镜头</p>' : ''}
    <div class="lab-canvas">
      ${(prep.canvasRefs || []).map((r) => {
    const src = isSafeImageDataUrl(r.dataUrl) ? r.dataUrl : '';
    return src
      ? `<figure><img alt="${esc(r.label)}" src="${esc(src)}" /><figcaption>${esc(r.label)}</figcaption></figure>`
      : `<figure class="lab-media-card is-empty"><span class="lab-muted">无可预览媒体／占位</span><figcaption>${esc(r.label || '')}</figcaption></figure>`;
  }).join('') || '<span class="lab-muted">无画布参考</span>'}
    </div>
    ${shots.map((s) => `
      <div class="lab-shot">
        <div><strong>${esc(s.shotId)}</strong> ${s.teacherEdited || s.edited ? '<span class="lab-badge">已编辑</span>' : ''}</div>
        <label class="lab-muted">镜头描述／原文</label>
        <textarea rows="2" data-cand-source="${esc(s.shotId)}">${esc(getDisplayCandidateSource(s.shotId, s.sourceText || ''))}</textarea>
        <label class="lab-muted">提示词</label>
        <textarea rows="2" data-cand-prompt="${esc(s.shotId)}">${esc(getDisplayCandidatePrompt(s.shotId, s.prompt || ''))}</textarea>
      </div>
    `).join('')}
    ${draft._preparationPrevious ? `
      <div class="lab-toolbar">
        <button type="button" data-lab-action="restore-previous-candidate">撤回为上一版候选</button>
      </div>
    ` : ''}
  `;
}

function renderTeacherConfigure(state, ui, plugin, adapterEntry, template, lab, launch) {
  const ctx = context(state);
  const templateId = adapterEntry.sampleDraft().templateId;
  const draftKey = `${ctx.courseId}::${ctx.lessonId}::${templateId}`;
  const draft = lab.templateDrafts[draftKey];
  syncDraftBufferContext(state, ui, templateId);
  const check = runPublishCheck(state);
  const scriptBinding = (draft?.inputBindings || []).find((b) => b.slotId === 'script');
  const scriptAsset = scriptBinding?.assetRef?.assetId
    ? draft?.assets?.[scriptBinding.assetRef.assetId]
    : null;
  const title = getDisplayDraftTitle(draft?.title || '');
  const brief = getDisplayDraftBrief(draft?.brief || '');
  const scriptText = getDisplayDraftScript(scriptAsset?.text || '');
  const mode = draft?.extension?.preparationMode || 'teacher_prepared';
  const prepCand = draft?._preparationCandidate || null;
  const preparationConfirmed = Boolean(
    prepCand && (prepCand.status === 'confirmed' || prepCand.status === 'ready'),
  );
  const hasPluginExercise = (state.labExercises || []).some(
    (e) => e?.pluginId === plugin.pluginId || e?.templateId === templateId,
  );
  const pluginId = plugin.pluginId;
  const pubsWithPlugin = (state.publications || []).filter((p) => {
    const snap = p.labExerciseSnapshot;
    return Array.isArray(snap) && snap.some((e) => e && e.pluginId === pluginId);
  });
  const hasCoursePublication = pubsWithPlugin.length > 0;
  const boundPub = boundPublication(state, ui.sessionId);
  const sessionBound = Boolean(boundPub);
  const sessionHasPluginTemplate = Boolean(template);
  const latestPluginPub = pubsWithPlugin[pubsWithPlugin.length - 1] || null;
  let latestPluginTemplateVersion = null;
  if (latestPluginPub) {
    const entries = (latestPluginPub.labExerciseSnapshot || [])
      .filter((e) => e?.pluginId === pluginId);
    for (const e of entries) {
      const v = Number(e.templateVersion) || 0;
      if (latestPluginTemplateVersion == null || v > latestPluginTemplateVersion) {
        latestPluginTemplateVersion = v;
      }
    }
  }
  let confirmedTemplateVersion = null;
  for (const e of state.labExercises || []) {
    if (e?.pluginId === pluginId || e?.templateId === templateId) {
      const v = Number(e.templateVersion) || 0;
      if (confirmedTemplateVersion == null || v > confirmedTemplateVersion) {
        confirmedTemplateVersion = v;
      }
    }
  }
  const wf = deriveWorkflow({
    role: 'teacher',
    view: 'configure',
    hasTemplate: Boolean(template),
    hasDraft: Boolean(draft),
    hasPreparationCandidate: Boolean(prepCand),
    preparationConfirmed,
    hasPluginExercise,
    hasCoursePublication,
    sessionBound,
    sessionHasPluginTemplate,
    boundPublicationLabel: boundPub?.versionLabel || boundPub?.id || '',
    boundTemplateVersion: template?.templateVersion ?? null,
    latestPluginPublicationLabel: latestPluginPub?.versionLabel || latestPluginPub?.id || '',
    latestPluginTemplateVersion,
    confirmedTemplateVersion,
  });

  return `
    <h2>任务配置</h2>
    ${renderWorkflowBanner(wf)}
    ${renderCommStorageBanner()}
    <p class="lab-muted">先确认插件任务整包，再<strong>发布到课程</strong>；课堂选用该版本后学生才能启动。详细技术数据放在下方折叠区，不用 JSON 当主编辑器。</p>
    <div class="lab-toolbar lab-toolbar-primary">
      <button type="button" class="primary" data-lab-action="load-sample">载入样例配置</button>
      <button type="button" data-lab-action="prepare">准备分镜／初始化</button>
      <button type="button" data-lab-action="prepare-replace">确认替换已编辑的分镜</button>
      <button type="button" data-lab-action="confirm-publish">确认整包并发布插件任务</button>
      <button type="button" data-lab-action="course-publish">发布到课程（供课堂选用）</button>
    </div>
    <details class="lab-tech">
      <summary>故障演示／诊断</summary>
      <div class="lab-toolbar">
        <button type="button" data-lab-action="reject-video">试配化学必交视频（应拒绝）</button>
      </div>
    </details>
    <p class="lab-feedback" data-lab-feedback role="status"></p>
    <div class="lab-panel">
      <strong>课程发布检查</strong>
      <p class="lab-muted">检查结果：${esc(check.status)} · 已登记插件任务 ${(state.labExercises || []).length} 项
      · 备课草稿 ${esc(state.draft?.status)} ${isDraftReadyToPublish(state.draft) ? '可发布' : '未就绪（请先在备课桌面保存）'}</p>
    </div>
    <div class="lab-panel">
      <strong>基本信息</strong>
      <label>任务标题
        <input type="text" data-draft-title value="${esc(title)}" placeholder="未载入草稿" ${draft ? '' : 'disabled'} />
      </label>
      <label>任务要求
        <textarea rows="3" data-draft-brief placeholder="说明练习目标与提交期望" ${draft ? '' : 'disabled'}>${esc(brief)}</textarea>
      </label>
    </div>
    ${plugin.pluginId === 'miframe.ai-studio' ? `
      <div class="lab-panel">
        <strong class="lab-section-title">准备模式</strong>
        <label class="lab-choice-row"><input type="radio" name="prep-mode" data-prep-mode="teacher_prepared" ${mode !== 'student_practice' ? 'checked' : ''}> 教师预制分镜</label>
        <label class="lab-choice-row"><input type="radio" name="prep-mode" data-prep-mode="student_practice" ${mode === 'student_practice' ? 'checked' : ''}> 学生自主拆镜</label>
        <p class="lab-muted">切换模式只改准备方式，标题、要求、素材和已准备的分镜都会保留。</p>
      </div>
      <div class="lab-panel">
        <strong>剧本来源</strong>
        <p class="lab-muted">按 script 绑定读写 · ${esc(scriptBinding?.assetRef?.assetId || '无绑定')} @v${esc(String(scriptBinding?.assetRef?.version ?? '—'))}</p>
        <textarea rows="5" data-draft-script ${draft && scriptAsset ? '' : 'disabled'}>${esc(scriptText)}</textarea>
      </div>
      <div class="lab-panel">
        <strong>素材列表／绑定</strong>
        ${renderAssetBindingList(draft)}
        <p class="lab-muted">本地图片导入（演示·支持多选）。${esc(STUDIO_IMAGE_SUPPORT_COPY)}</p>
        <input type="file" accept="image/png,image/jpeg,image/jpg,image/gif,image/webp" data-lab-import-image multiple />
      </div>
      <div class="lab-panel">
        <strong>分镜候选（可编辑，确认后发布）</strong>
        ${renderCandidateEditor(draft, plugin.pluginId)}
      </div>
    ` : `
      <div class="lab-panel">
        <strong>化学通用配置</strong>
        <p class="lab-muted">${esc(plugin.disclaimer || '接口演示，不宣称真实化学仿真。')}</p>
        ${renderAssetBindingList(draft)}
      </div>
    `}
    <div class="lab-panel">
      <strong>成果必交项</strong>
      <p class="lab-muted">按插件能力勾选；不支持的 kind 不可启用。</p>
      ${draft ? renderRequirementEditor(draft, plugin) : '<p class="lab-muted">请先载入样例</p>'}
    </div>
    <div class="lab-panel">
      <strong>已发布插件模板（须进入课程快照）</strong>
      <p>${template ? `课堂可见：${esc(template.title)} v${template.templateVersion}` : esc(launch.error || '当前课堂快照无本插件')}</p>
    </div>
    ${renderTechDetails('当前草稿 JSON', draft || { note: '尚未载入' })}
  `;
}

/**
 * 教师观察统一只读投影：版本说明／画布／列表／成果／历史／JSON 同源。
 * 采用实时工作区一致读数（不另存陈旧 snap 与 live 混用）。
 */
function buildObserveProjection(lab, ui, attempt, workspace) {
  const observed = host.observeAttempt(lab, {
    attemptId: attempt.attemptId,
    observerId: IDS.USER_T01,
    cursor: ui.observeObjectId ? { objectId: ui.observeObjectId } : null,
  });
  const snap = observed?.data?.snapshot || {};
  const project = workspace?.project || snap.readonlyView?.project || null;
  const syncStatus = workspace?.syncStatus || snap.syncStatus || (snap.online ? 'clean' : 'offline');
  const online = workspace?.offline ? false : (snap.online !== false && syncStatus !== 'offline');
  return {
    workspaceId: attempt.workspaceId || workspace?.workspaceId || null,
    revision: workspace?.revision ?? snap.revision ?? null,
    syncStatus,
    online,
    stage: snap.stage || project?.currentStage || 'work',
    studentSelection: snap.studentSelection ?? project?.selectedObjectId ?? null,
    observerCursor: snap.observerCursor || null,
    project,
  };
}

function formatObserveVersionLine(proj) {
  return `只读画布 · ${proj.stage} · rev ${proj.revision} · 同步状态 ${proj.syncStatus} · ${proj.online ? '在线' : '离线'} · 本机读回以工作区为准 · 版本说明与画布同源`;
}

function formatObserveSelectionLine(proj) {
  return `学生选中=${String(proj.studentSelection ?? '—')}；教师光标=${String(proj.observerCursor?.objectId || '—')}`;
}

/** 观察对象按钮与同一 project.shots 对齐（保活已有按钮，增删差量）。 */
function syncObserveObjectButtons(proj) {
  const bar = rootEl?.querySelector?.('[data-observe-object-toolbar]');
  if (!bar || bar.nodeType !== 1 || !proj?.project) return;
  const shots = proj.project.shots || [];
  const wanted = new Set(shots.map((s) => s.shotId));
  if (proj.project.conditions) wanted.add('conditions');
  for (const btn of Array.from(bar.querySelectorAll?.('[data-observe-object]') || [])) {
    const id = btn.getAttribute('data-observe-object');
    if (!wanted.has(id)) {
      btn.remove?.() || btn.parentNode?.removeChild(btn);
    } else {
      wanted.delete(id);
      if (id !== 'conditions' && btn.textContent !== `看 ${id}`) btn.textContent = `看 ${id}`;
    }
  }
  for (const s of shots) {
    if (!wanted.has(s.shotId)) continue;
    wanted.delete(s.shotId);
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-observe-object', s.shotId);
    b.textContent = `看 ${s.shotId}`;
    bar.appendChild(b);
  }
  if (wanted.has('conditions') && proj.project.conditions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-observe-object', 'conditions');
    b.textContent = '看条件';
    bar.appendChild(b);
  }
}

/** 同 scope 原位更新观察元数据／JSON／对象按钮，不整页重挂、不碰教师输入。 */
function syncObserveProjectionDom(proj) {
  if (!rootEl || !proj) return;
  const ver = rootEl.querySelector('[data-observe-version]');
  if (ver) ver.textContent = formatObserveVersionLine(proj);
  const sel = rootEl.querySelector('[data-observe-selection]');
  if (sel) sel.textContent = formatObserveSelectionLine(proj);
  const jsonPre = rootEl.querySelector('[data-observe-json]');
  if (jsonPre && proj.project) {
    try {
      jsonPre.textContent = JSON.stringify(proj.project, null, 2);
    } catch {
      jsonPre.textContent = String(proj.project);
    }
  }
  syncObserveObjectButtons(proj);
}

function renderObserveReadonlyProject(ui, attempt, workspace, pluginId, template) {
  const project = workspace?.project || null;
  if (!project) return '<p class="lab-muted">无工程快照</p>';
  if (pluginId === 'miframe.ai-studio') {
    return renderAiWorkspace(project, attempt, workspace, template, { preview: true, observe: true });
  }
  return renderChemWorkspace(project, attempt, workspace, template, { preview: true, observe: true });
}

function renderObserve(ui, attempt, workspace, lab) {
  if (!attempt || !workspace) {
    const wfEmpty = deriveWorkflow({
      role: 'teacher', view: 'observe', hasAttempt: false,
    });
    return `
      <h2>班级观察</h2>
      ${renderWorkflowBanner(wfEmpty)}
      <p>当前选择键下无学生 attempt（未启动不会回退显示他人作品）。</p>
      <p class="lab-feedback" data-lab-feedback></p>`;
  }
  const proj = buildObserveProjection(lab, ui, attempt, workspace);
  const questions = host.listQuestions(lab, { attemptId: attempt.attemptId });
  const guidance = host.listGuidance(lab, { attemptId: attempt.attemptId });
  const subs = host.listSubmissions(lab, { attemptId: attempt.attemptId });
  const project = proj.project || {};
  const pendingGuidance = guidance.filter((g) => g.status === 'pending_review').length;
  const wf = deriveWorkflow({
    role: 'teacher',
    view: 'observe',
    hasAttempt: true,
    questionCount: questions.length,
    pendingGuidance,
    submissionCount: subs.length,
  });
  const state = getState();
  const launch = launchTemplate(lab, state, ui, ui.pluginId);
  const boundTemplate = launch.ok ? launch.template : null;
  const observeWs = {
    ...workspace,
    project,
    revision: proj.revision,
    syncStatus: proj.syncStatus,
  };
  let jsonText = '';
  try { jsonText = JSON.stringify(project, null, 2); } catch { jsonText = ''; }
  return `
    <h2>观察：${esc(attempt.owner?.id)} · 模板 v${attempt.templateVersion}</h2>
    ${renderWorkflowBanner(wf)}
    ${renderCommStorageBanner()}
    ${renderAssignmentRequirements(boundTemplate, { observe: true })}
    <p class="lab-muted" data-observe-version>${esc(formatObserveVersionLine(proj))}</p>
    <p class="lab-feedback" data-lab-feedback></p>
    <div class="lab-toolbar lab-toolbar-primary">
      <button type="button" data-lab-action="refresh-observe">刷新快照</button>
    </div>
    <div class="lab-panel">
      <strong>学习界面（只读 · 不改学生选择／作品／费用／生成）</strong>
      <p class="lab-muted" data-observe-selection>${esc(formatObserveSelectionLine(proj))}</p>
      <div class="lab-toolbar" data-observe-object-toolbar>
        ${(project.shots || []).map((s) => `<button type="button" data-observe-object="${esc(s.shotId)}">看 ${esc(s.shotId)}</button>`).join('')}
        ${project.conditions ? '<button type="button" data-observe-object="conditions">看条件</button>' : ''}
      </div>
      ${renderObserveReadonlyProject(ui, attempt, observeWs, ui.pluginId, boundTemplate)}
      <details class="lab-tech" data-observe-json-fold>
        <summary>只读工程快照 JSON（默认收起）</summary>
        <pre class="lab-code" data-observe-json>${esc(jsonText)}</pre>
      </details>
    </div>
    <div class="lab-panel" data-observe-panel="questions">
      ${renderObserveQuestionsInner(lab, attempt)}
    </div>
    <div class="lab-panel" data-observe-panel="guidance">
      ${renderObserveGuidanceInner(lab, attempt, subs)}
    </div>
    <details class="lab-tech">
      <summary>故障演示／诊断（默认收起）</summary>
      <p class="lab-muted">以下不影响日常主路径。</p>
    </details>
  `;
}

function renderStudentMain(state, ui, plugin, adapterEntry, template, attempt, workspace, launch) {
  if (!launch.ok) {
    return `<h2>学生工作区</h2><p>${esc(launch.error)}</p><p class="lab-feedback" data-lab-feedback></p>`;
  }
  if (!template) {
    return `<h2>学生工作区</h2><p>无可用模板。</p><p class="lab-feedback" data-lab-feedback></p>`;
  }
  const project = workspace?.project;
  const lab = state.labHost;
  const manifest = attempt ? resolveManifestForAttempt(lab, attempt.attemptId) : null;
  const requiredSlots = requiredSlotsFor(template);
  const subs = attempt ? host.listSubmissions(lab, { attemptId: attempt.attemptId }) : [];
  const wf = deriveWorkflow({
    role: 'student',
    view: 'workspace',
    hasTemplate: Boolean(template),
    hasAttempt: Boolean(attempt),
    syncStatus: workspace?.syncStatus || '',
    hasTouched: hasTouchedWorkspaceFields(ui.pluginId),
    manifest,
    workspaceRevision: workspace?.revision ?? null,
    requiredSlots,
    manifestItems: manifest?.items || [],
    submissionCount: subs.length,
  });
  // AI 创作室始终用稳定 is-space 外壳；列表／画布只改 workspace 模式，避免软切遗留首屏展开结构
  const space = plugin.pluginId === 'miframe.ai-studio';
  return `
    <div class="lab-student-main ${space ? 'is-space' : ''}" data-student-main data-surface="${esc(preferredStudioSurface(ui))}">
      <div class="lab-studio-top compact">
        <strong>学生 · ${esc(ui.studentId)}</strong>
        <span class="lab-muted">${esc(template.title || template.templateId)} v${template.templateVersion}</span>
        <span class="lab-badge">本地模拟</span>
        <div class="lab-toolbar">
          <button type="button" class="primary" data-lab-action="launch">启动／恢复</button>
          <button type="button" data-lab-action="launch-new">新尝试</button>
          <button type="button" data-lab-action="save" ${attempt ? '' : 'disabled'}>保存</button>
        </div>
      </div>
      <p class="lab-feedback" data-lab-feedback data-lab-status-message></p>
      ${space ? `
        <details class="lab-drawer lab-drawer-status" data-studio-panel="status">
          <summary>作业状态／要求／通信</summary>
          <div class="lab-drawer-body">
            ${renderWorkflowBanner(wf)}
            ${renderCommStorageBanner()}
            ${renderAssignmentRequirements(template)}
            <p class="lab-muted" data-lab-status-message></p>
            <div class="lab-toolbar">
              <button type="button" data-lab-action="save-conflict" ${attempt ? '' : 'disabled'}>模拟保存冲突</button>
              <button type="button" data-lab-action="offline" ${attempt ? '' : 'disabled'}>标记离线</button>
            </div>
          </div>
        </details>
      ` : `
        ${renderWorkflowBanner(wf)}
        ${renderCommStorageBanner()}
        ${renderAssignmentRequirements(template)}
        <details class="lab-tech">
          <summary>故障演示（冲突／离线）</summary>
          <div class="lab-toolbar">
            <button type="button" data-lab-action="save-conflict" ${attempt ? '' : 'disabled'}>模拟保存冲突</button>
            <button type="button" data-lab-action="offline" ${attempt ? '' : 'disabled'}>标记离线</button>
          </div>
        </details>
      `}
      ${!attempt || !project
        ? '<p class="lab-muted">当前选择键下尚未启动（不会显示其他学生作品）。</p>'
        : `${renderPluginWorkspace(plugin.pluginId, project, attempt, workspace, template)}
           ${space
             ? `<details class="lab-drawer" data-studio-panel="guidance"><summary>提问／返修</summary><div class="lab-drawer-body">${renderStudentGuidance(state, ui, attempt)}</div></details>`
             : renderStudentGuidance(state, ui, attempt)}`}
    </div>
  `;
}

function renderStudentGuidance(state, ui, attempt) {
  const lab = state.labHost;
  const questions = host.listQuestions(lab, { attemptId: attempt.attemptId });
  const guidance = host.listGuidance(lab, { attemptId: attempt.attemptId });
  return `
    <div class="lab-panel" data-guidance-ask>
      <strong>向老师提问</strong>
      <p class="lab-muted">自动带入当前环节／对象／已同步 revision</p>
      <textarea rows="2" data-student-question placeholder="描述问题…">${esc(getQuestionDraft())}</textarea>
      <div class="lab-toolbar"><button type="button" data-lab-action="student-ask">发送提问</button></div>
      <div data-guidance-threads>${renderQuestionThreadsHtml(questions)}</div>
    </div>
    <div class="lab-panel" data-guidance-revise>
      <strong>评价与返修</strong>
      <div data-guidance-revision-list>${renderRevisionListHtml(guidance)}</div>
    </div>
  `;
}

function renderPluginWorkspace(pluginId, project, attempt, workspace, template) {
  if (pluginId === 'miframe.ai-studio') return renderAiWorkspace(project, attempt, workspace, template);
  return renderChemWorkspace(project, attempt, workspace, template);
}

function renderAiWorkspace(project, attempt, workspace, template, opts = {}) {
  const preview = Boolean(opts.preview);
  const observe = Boolean(opts.observe);
  const readOnly = preview || observe;
  const refs = project.canvas?.references || [];
  const shots = project.shots || [];
  const ui = labUi(getState());
  const surface = preferredStudioSurface(ui);
  const modeClass = surface === 'list' ? 'is-list-mode' : 'is-canvas-mode';
  const manifest = (!readOnly && attempt)
    ? resolveManifestForAttempt(getState().labHost, attempt.attemptId)
    : null;
  const readableRequired = listReadableRequirements(template).filter((r) => r.required);
  const scopedBannerErr = saveErrorForAttempt(attempt);
  const dirty = Boolean(scopedBannerErr || gatePendingForAttempt(attempt) || workspace?.syncStatus === 'dirty');
  const persistBanner = (!readOnly && dirty)
    ? `<div class="lab-canvas-save-banner" data-canvas-save-banner>
        <strong>${scopedBannerErr ? '本机保存未确认' : '未保存'}</strong>
        <p class="lab-muted">${esc(scopedBannerErr || '有画布或列表编辑尚未确认落盘。平移／缩放不要求保存。')}</p>
        <div class="lab-toolbar">
          <button type="button" data-lab-action="save">保存／重试</button>
          <button type="button" data-lab-action="canvas-export-recovery">导出恢复 JSON</button>
        </div>
      </div>`
    : `<div class="lab-canvas-save-banner is-clean" data-canvas-save-banner ${!readOnly && workspace?.syncStatus === 'clean' && !dirty ? '' : 'hidden'}>
        <strong>已保存</strong>
        <span class="lab-muted"> · 工作区 rev ${esc(String(workspace?.revision ?? '—'))}</span>
      </div>`;
  const manifestStatus = isResultManifestRecord(manifest)
    ? `清单：${esc(manifest.manifestId)} · rev ${manifest.revision} · 工作区 rev ${workspace.revision}`
    : `清单：未固定 · 工作区 rev ${workspace.revision}`;
  const latestSub = (!readOnly && attempt)
    ? latestSubmission(host.listSubmissions(getState().labHost, { attemptId: attempt.attemptId }))
    : null;
  const submissionReceipt = latestSub
    ? `最近提交 ${esc(latestSub.submissionId)} v${latestSub.version} · ${esc(latestSub.status || 'accepted')}`
    : '尚未提交';
  return `
    <div class="lab-ai-workspace ${modeClass}" data-lab-ai-workspace data-studio-layout="stable-v6">
      <div class="lab-studio-bar">
        <div class="lab-studio-surface-toggle">
          <button type="button" data-lab-action="studio-surface-canvas" class="${surface === 'canvas' ? 'primary' : ''}">画布</button>
          <button type="button" data-lab-action="studio-surface-list" class="${surface === 'list' ? 'primary' : ''}">列表</button>
        </div>
        <div class="lab-toolbar lab-studio-quick">
          <button type="button" data-lab-action="save" ${attempt && !readOnly ? '' : 'disabled'}>保存</button>
          ${!readOnly ? `
            <button type="button" data-lab-action="prepare-results">固定清单</button>
            <button type="button" data-lab-action="submit">提交</button>
          ` : ''}
        </div>
      </div>
      ${persistBanner}
      <div class="lab-studio-work" data-studio-work>
        <div data-studio-canvas-root
          data-readonly="${readOnly ? '1' : '0'}"
          data-observe="${observe ? '1' : '0'}"></div>
        <div class="lab-ai-list-fallback">
          <div class="lab-panel">
            <strong>画布参考（演示素材）${observe ? ' · 教师只读观察' : ''}</strong>
            <p class="lab-muted">参考图仅作输入对照，不是生成结果。与画布共用同一工程主本。${esc(STUDIO_IMAGE_SUPPORT_COPY)}</p>
            <div class="lab-canvas" data-list-refs>
              ${refs.map((r) => {
    const src = isSafeImageDataUrl(r.dataUrl) ? r.dataUrl : '';
    return src
      ? `<figure><img alt="${esc(r.label)}" src="${esc(src)}" /><figcaption>${esc(r.label)}${r.demo ? ' · 演示' : ''}</figcaption></figure>`
      : `<figure class="lab-media-card is-empty"><span class="lab-muted">无可预览媒体／占位</span><figcaption>${esc(r.label || '')}</figcaption></figure>`;
  }).join('') || '<span class="lab-muted">无参考图</span>'}
            </div>
            ${!readOnly && template?.extension?.preparationMode === 'student_practice' ? `
              <div class="lab-toolbar">
                <button type="button" data-lab-action="student-prepare">显式准备分镜</button>
                <button type="button" data-lab-action="student-prepare-replace">确认替换分镜</button>
              </div>
            ` : ''}
          </div>
          <div class="lab-panel" data-list-shots-panel>
            <strong>${esc(formatListShotsHeading(workspace, { observe, preview }))}</strong>
            <div data-list-shots>
            ${shots.map((s) => {
    const prompt = readOnly ? (s.prompt || '') : getDisplayPrompt(s.shotId, s.prompt);
    return `
              <div class="lab-shot ${project.selectedObjectId === s.shotId ? 'selected' : ''}" data-shot-row="${esc(s.shotId)}" data-shot-id="${esc(s.shotId)}">
                <div><strong>${esc(s.shotId)}</strong> <span class="lab-muted" data-shot-source>来源：${esc(s.sourceText)}</span></div>
                <textarea rows="2" data-shot-prompt="${esc(s.shotId)}" ${readOnly ? 'readonly' : ''}>${esc(prompt)}</textarea>
                <div class="lab-toolbar">
                  ${observe ? '' : `<button type="button" data-lab-select-shot="${esc(s.shotId)}">选中</button>`}
                  ${readOnly ? '' : `
                    <button type="button" data-lab-generate="${esc(s.shotId)}">模拟出图（本地）</button>
                    <button type="button" data-lab-generate-fail="${esc(s.shotId)}">演示失败可恢复媒体</button>
                  `}
                </div>
              </div>`;
  }).join('') || '<p class="lab-muted" data-list-shots-empty>无镜头（自主模式需显式准备）</p>'}
            </div>
          </div>
        </div>
      </div>
      <div class="lab-studio-drawers" data-studio-drawers>
        <details class="lab-drawer" data-studio-panel="guide-entry">
          <summary>作业要求／指导入口</summary>
          <div class="lab-drawer-body">
            <p class="lab-muted" data-personal-anchor>问答锚点使用当前个人所选对象（不改作品 revision）。当前锚点：${esc(currentPersonalAnchor(project))}</p>
            ${!readOnly && template?.extension?.preparationMode === 'student_practice' ? `
              <div class="lab-toolbar">
                <button type="button" data-lab-action="student-prepare">显式准备分镜</button>
                <button type="button" data-lab-action="student-prepare-replace">确认替换分镜</button>
              </div>
            ` : ''}
          </div>
        </details>
        <details class="lab-drawer" data-studio-panel="results">
          <summary>成果与媒体</summary>
          <div class="lab-drawer-body">${renderResultMediaPanel(project)}</div>
        </details>
        <details class="lab-drawer" data-studio-panel="history">
          <summary>生成历史</summary>
          <div class="lab-drawer-body">${renderGenerationHistoryPanel(project)}</div>
        </details>
        ${readOnly ? `
        <details class="lab-drawer" data-studio-panel="readonly-note">
          <summary>观察／预览说明</summary>
          <div class="lab-drawer-body">
            <p class="lab-muted">${observe ? '观察模式仅可平移缩放定位，不改学生选择、作品、费用或生成记录。' : '预览模式不可提交、不写入学生成果。'}</p>
          </div>
        </details>` : `
        <details class="lab-drawer" data-studio-panel="submit">
          <summary>提交前核对／固定／导出</summary>
          <div class="lab-drawer-body">
            <ul class="lab-req-readable">
              ${readableRequired.map((r) => `<li>${esc(r.text)}</li>`).join('') || '<li class="lab-muted">（模板未标必交）</li>'}
            </ul>
            <p class="lab-muted" data-manifest-status>${manifestStatus}</p>
            <p class="lab-muted" data-submission-receipt>${submissionReceipt}</p>
            <div class="lab-toolbar lab-toolbar-primary">
              <button type="button" class="primary" data-lab-action="prepare-results">固定成果清单</button>
              <button type="button" data-lab-action="submit">提交当前清单</button>
              <button type="button" data-lab-action="export">导出 JSON</button>
            </div>
            <details class="lab-tech">
              <summary>故障演示：模拟入库失败</summary>
              <button type="button" data-lab-action="submit-ingest-fail">模拟入库失败提交</button>
            </details>
          </div>
        </details>`}
      </div>
    </div>
  `;
}

function renderChemWorkspace(project, attempt, workspace, template, opts = {}) {
  const preview = Boolean(opts.preview);
  const observe = Boolean(opts.observe);
  const readOnly = preview || observe;
  const manifest = (!readOnly && attempt)
    ? resolveManifestForAttempt(getState().labHost, attempt.attemptId)
    : null;
  const readableRequired = listReadableRequirements(template).filter((r) => r.required);
  return `
    <div class="lab-panel">
      <strong>条件与单位（演示）${observe ? ' · 只读观察' : ''}</strong>
      ${(project.variables || []).map((v) => {
    const val = readOnly
      ? project.conditions?.[v.id]
      : getDisplayChemVar(v.id, project.conditions?.[v.id]);
    return `<label>${esc(v.label)} (${esc(v.unit)})
          <input type="number" data-chem-var="${esc(v.id)}" value="${esc(val)}" min="${v.min}" max="${v.max}" step="${v.step}" ${readOnly ? 'readonly' : ''} /></label>`;
  }).join('')}
      ${readOnly ? '' : '<div class="lab-toolbar"><button type="button" data-lab-action="chem-run">运行模拟</button></div>'}
      <p class="lab-muted">${esc(project.meta?.disclaimer || '')}</p>
    </div>
    <div class="lab-panel">
      <strong>记录表</strong>
      <table class="lab-table"><thead><tr>${(project.table?.columns || []).map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${(project.table?.rows || []).map((row) => `<tr>${(project.table.columns || []).map((c) => `<td>${esc(row[c.id])}</td>`).join('')}</tr>`).join('')}</tbody></table>
    </div>
    <div class="lab-panel">
      <strong>报告</strong>
      <textarea rows="4" data-chem-report ${readOnly ? 'readonly' : ''}>${esc(readOnly ? (project.report || '') : getDisplayChemReport(project.report || ''))}</textarea>
    </div>
    ${renderResultMediaPanel(project)}
    ${readOnly ? `<p class="lab-muted">${observe ? '观察模式只读。' : '预览模式不可提交。'}</p>` : `
    <div class="lab-panel">
      <strong>提交前核对</strong>
      <ul class="lab-req-readable">
        ${readableRequired.map((r) => `<li>${esc(r.text)}</li>`).join('') || '<li class="lab-muted">（无）</li>'}
      </ul>
      <p class="lab-muted">清单 ${isResultManifestRecord(manifest) ? esc(manifest.manifestId) : '未固定'} · 工作区 rev ${workspace.revision}</p>
    </div>
    <div class="lab-toolbar lab-toolbar-primary">
      <button type="button" data-lab-action="save">保存</button>
      <button type="button" class="primary" data-lab-action="prepare-results">固定成果清单</button>
      <button type="button" data-lab-action="submit">提交当前清单</button>
      <button type="button" data-lab-action="export">导出 JSON</button>
    </div>`}
    <p class="lab-muted">rev ${workspace.revision} · ${esc(workspace.syncStatus)}</p>
  `;
}

function renderSide(state, ui, lab, attempt, launch) {
  const ctx = context(state);
  const p = lab.activityPolicy[host.policyKey({ ...ctx, sessionId: ui.sessionId })]
    || { running: true, submitting: true, pluginEnabled: true };
  const subs = attempt ? host.listSubmissions(lab, { attemptId: attempt.attemptId }) : [];
  return `
    <details class="lab-fold lab-fold-side" open>
      <summary class="lab-fold-summary">宿主服务 · 策略／版本</summary>
      <div class="lab-fold-body">
        <div class="lab-panel">
          <strong class="lab-section-title">本课堂策略</strong>
          <label class="lab-choice-row"><input type="checkbox" data-policy="running" ${p.running ? 'checked' : ''}/> 允许运行</label>
          <label class="lab-choice-row"><input type="checkbox" data-policy="submitting" ${p.submitting ? 'checked' : ''}/> 允许提交</label>
          <label class="lab-choice-row"><input type="checkbox" data-policy="pluginEnabled" ${p.pluginEnabled !== false ? 'checked' : ''}/> 插件启用</label>
          <p class="lab-muted">${esc(ui.sessionId)} 与另一课堂互不影响。</p>
        </div>
        <div class="lab-panel">
          <strong>启动依据</strong>
          <p class="lab-muted">${launch.ok
    ? `publication ${esc(launch.publication?.versionLabel || launch.publication?.id)} → 模板 v${launch.template.templateVersion}`
    : esc(launch.error)}</p>
        </div>
        <div class="lab-panel">
          <strong>提交版本</strong>
          ${subs.map((s) => `<div class="lab-muted">${esc(s.submissionId)} v${s.version} · ${s.isLatest ? '最新' : '历史不可变'}</div>`).join('') || '<p class="lab-muted">无</p>'}
        </div>
      </div>
    </details>
  `;
}

function onClick(event) {
  const t = event.target.closest('button, [data-lab-close]');
  if (!t) return;
  if (t.hasAttribute('data-lab-close')) {
    closePluginHost();
    return;
  }
  if (t.dataset.labRole) {
    switchLabUi({
      role: t.dataset.labRole,
      view: t.dataset.labRole === 'student' ? 'workspace' : 'configure',
      attemptId: null,
    });
    return;
  }
  if (t.dataset.labPlugin) {
    switchLabUi({ pluginId: t.dataset.labPlugin, attemptId: null, message: '' });
    return;
  }
  if (t.dataset.labView) {
    switchLabUi({ view: t.dataset.labView, attemptId: null });
    return;
  }
  if (t.dataset.labStudent) {
    switchLabUi({
      studentId: t.dataset.labStudent,
      ownerType: t.dataset.ownerType || 'user',
      attemptId: null,
    });
    return;
  }
  if (t.dataset.observeObject) {
    setLabUi({ observeObjectId: t.dataset.observeObject }, { quiet: true });
    const state = getState();
    const ui = labUi(state);
    const launch = launchTemplate(state.labHost, state, ui, ui.pluginId);
    const attempt = findSelectedAttempt(state.labHost, state, ui, launch.template);
    if (attempt) {
      mutateLab((lab) => host.observeAttempt(lab, {
        attemptId: attempt.attemptId,
        observerId: IDS.USER_T01,
        cursor: { objectId: t.dataset.observeObject },
      }), { quiet: true });
    }
    setLabUi({ message: `教师观察定位到 ${t.dataset.observeObject}（未改学生视图）` });
    queueRender(true);
    return;
  }
  if (t.dataset.labSelectShot) {
    updateAiShotSelection(t.dataset.labSelectShot);
    return;
  }
  if (t.dataset.labGenerate) {
    runAiGenerate(t.dataset.labGenerate, false);
    return;
  }
  if (t.dataset.labGenerateFail) {
    runAiGenerate(t.dataset.labGenerateFail, true);
    return;
  }
  if (t.hasAttribute('data-lab-comm-retry')) {
    const r = retryPersistCommDrafts();
    setLabUi({
      message: r.ok
        ? '沟通草稿已重试写入浏览器存储'
        : (r.message || '重试保存失败，内存草稿仍保留'),
    });
    queueRender(true);
    return;
  }
  if (t.hasAttribute('data-lab-comm-export')) {
    const snap = exportCommDraftRecovery();
    const text = JSON.stringify(snap, null, 2);
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch { /* ignore */ }
    setLabUi({
      message: copied
        ? '已复制原载荷备份与当前草稿 JSON'
        : `导出内容（请手动复制）：${text.slice(0, 180)}…`,
    });
    queueRender(true);
    return;
  }
  if (t.hasAttribute('data-lab-comm-ack-corrupt')) {
    const r = acknowledgeCorruptCommAndRetry();
    setLabUi({
      message: r.ok
        ? '已保留损坏原载荷备份，并写入当前草稿'
        : (r.message || '无法写入；原载荷备份仍保留'),
    });
    queueRender(true);
    return;
  }
  if (t.dataset.labReplyThread) {
    handleTeacherReply(t.dataset.labReplyThread);
    return;
  }
  if (t.dataset.labRespond) {
    const gid = t.dataset.labRespond;
    syncCommBufferContext(getState(), labUi(getState()));
    const body = (getRevisionDraft(gid)
      || rootEl.querySelector(`[data-rev-response="${CSS.escape(gid)}"]`)?.value
      || '').trim();
    if (!body) {
      setLabUi({ message: '请先填写返修回应' });
      queueRender(true);
      return;
    }
    const result = mutateLab((lab) => host.respondGuidance(lab, {
      guidanceId: gid,
      studentId: labUi(getState()).studentId,
      body,
    }));
    if (result?.ok) {
      clearRevisionDraft(gid);
      const revTa = rootEl?.querySelector?.(`[data-rev-response="${gid}"]`);
      clearEditableIfStillSent(revTa, body, `revision:${gid}`);
      setLabUi({ message: '已回应返修并标为待复核' });
    } else {
      setLabUi({ message: result?.error?.message || '回应失败' });
    }
    queueRender(true);
    return;
  }
  if (t.dataset.labReview) {
    const result = mutateLab((lab) => host.reviewGuidance(lab, {
      guidanceId: t.dataset.labReview,
      teacherId: IDS.USER_T01,
      accept: true,
    }));
    setLabUi({
      message: result?.ok ? '已验收该条；其他返修保持独立' : (result?.error?.message || '验收失败'),
    });
    queueRender(true);
    return;
  }
  if (t.dataset.labAction) handleAction(t.dataset.labAction);
}

function onChange(event) {
  const el = event.target;
  if (el.hasAttribute('data-lab-session')) {
    switchLabUi({ sessionId: el.value, attemptId: null });
    return;
  }
  if (el.dataset.policy) {
    const checked = el.checked;
    const key = el.dataset.policy;
    mutateLab((lab, state) => {
      const ctx = context(state);
      const ui = labUi(state);
      const patch = { [key]: checked };
      if (key === 'pluginEnabled' && lab.plugins[ui.pluginId]) {
        lab.plugins[ui.pluginId].enabled = checked;
      }
      return host.setActivityPolicy(lab, { ...ctx, sessionId: ui.sessionId }, patch);
    });
    setLabUi({ message: `已更新 ${labUi(getState()).sessionId} 策略` });
    queueRender(true);
    return;
  }
  if (el.dataset.prepMode) {
    flushDraftBuffersToLab();
    mutateLab((lab, state) => {
      const ctx = context(state);
      const ui = labUi(state);
      const entry = getAdapter(ui.pluginId);
      const templateId = entry.sampleDraft().templateId;
      const draftKey = `${ctx.courseId}::${ctx.lessonId}::${templateId}`;
      const existing = lab.templateDrafts[draftKey];
      if (!existing) {
        return { ok: false, error: { message: '请先载入样例配置再切换模式' } };
      }
      // 只更新模式，保护标题／要求／素材／候选
      existing.extension = { ...existing.extension, preparationMode: el.dataset.prepMode };
      return host.saveTemplateDraft(lab, existing, ctx);
    });
    setLabUi({
      message: el.dataset.prepMode === 'student_practice'
        ? '已改为学生自主拆镜（标题、要求、素材与已编辑分镜均保留）'
        : '已改为教师预制分镜（标题、要求、素材与已编辑分镜均保留）',
    });
    queueRender(true);
    return;
  }
  if (el.dataset.reqSlot || el.dataset.reqMin) {
    flushDraftBuffersToLab();
    const slotId = el.dataset.reqSlot || el.dataset.reqMin;
    mutateLab((lab, state) => {
      const ctx = context(state);
      const ui = labUi(state);
      const entry = getAdapter(ui.pluginId);
      const plugin = entry.manifest;
      const templateId = entry.sampleDraft().templateId;
      const draftKey = `${ctx.courseId}::${ctx.lessonId}::${templateId}`;
      const draft = lab.templateDrafts[draftKey];
      if (!draft) return { ok: false, error: { message: '无草稿' } };
      const presets = ui.pluginId === 'miframe.ai-studio'
        ? [
          { slotId: 'prompts', kind: 'structured_data', schema: 'ai.shot_prompt_list.v1', required: true, minCount: 1 },
          { slotId: 'selected-images', kind: 'image', required: true, minCount: 1 },
          { slotId: 'selected-videos', kind: 'video', required: false, minCount: 0 },
        ]
        : [
          { slotId: 'measurements', kind: 'structured_data', schema: 'chem.measurements.v1', required: true, minCount: 1 },
          { slotId: 'report', kind: 'document', required: true, minCount: 1 },
        ];
      const preset = presets.find((p) => p.slotId === slotId);
      if (!preset) return { ok: false, error: { message: '未知成果槽' } };
      const supported = (plugin.outputKinds || []).includes(preset.kind)
        || (preset.schema && (plugin.outputKinds || []).includes(preset.schema));
      if (!supported) return { ok: false, error: { message: '插件不支持该成果类型' } };
      let reqs = [...(draft.submissionRequirements || [])];
      let cur = reqs.find((r) => r.slotId === slotId);
      if (!cur) {
        cur = { ...preset };
        reqs.push(cur);
      }
      if (el.dataset.reqSlot) {
        cur.required = el.checked;
      }
      if (el.dataset.reqMin) {
        const n = Math.max(0, Math.min(8, Number(el.value) || 0));
        cur.minCount = n;
      }
      draft.submissionRequirements = reqs;
      return host.saveTemplateDraft(lab, draft, ctx);
    });
    setLabUi({ message: `已更新必交项 ${slotId}` });
    queueRender(true);
    return;
  }
  if (el.hasAttribute('data-lab-import-image') && el.files?.length) {
    const state0 = getState();
    const ui0 = labUi(state0);
    const ctx0 = context(state0);
    const entry0 = getAdapter(ui0.pluginId);
    if (!entry0 || ui0.pluginId !== 'miframe.ai-studio') {
      setLabUi({ message: '当前插件不支持角色图导入' });
      queueRender(true);
      return;
    }
    const templateId = entry0.sampleDraft().templateId;
    const draftKey = `${ctx0.courseId}::${ctx0.lessonId}::${templateId}`;
    const draft0 = state0.labHost?.templateDrafts?.[draftKey];
    if (!draft0) {
      setLabUi({ message: '请先载入样例配置再导入图片' });
      queueRender(true);
      el.value = '';
      return;
    }
    const capture = {
      courseId: ctx0.courseId,
      lessonId: ctx0.lessonId,
      pluginId: ui0.pluginId,
      templateId,
      draftKey,
      draftUpdatedAt: draft0.updatedAt,
      revisionToken: draft0._importEpoch || 0,
    };
    const files = Array.from(el.files);
    let remaining = files.length;
    let imported = 0;
    let cancelled = 0;
    let lastError = '';
    files.forEach((file, index) => {
      const reader = new FileReader();
      reader.onerror = () => {
        remaining -= 1;
        lastError = `${file.name} 读取失败`;
        if (remaining === 0) finishImport();
      };
      reader.onload = () => {
        const result = mutateLab((lab, state) => {
          const ctx = context(state);
          const ui = labUi(state);
          if (
            ctx.courseId !== capture.courseId
            || ctx.lessonId !== capture.lessonId
            || ui.pluginId !== capture.pluginId
          ) {
            return { ok: false, cancelled: true, reason: '上下文已切换，导入已取消' };
          }
          const draft = lab.templateDrafts[capture.draftKey];
          if (!draft) {
            return { ok: false, cancelled: true, reason: '源草稿已不存在，导入已取消' };
          }
          if ((draft._importEpoch || 0) !== capture.revisionToken) {
            return { ok: false, cancelled: true, reason: '源草稿已被重置／替换，导入已取消' };
          }
          const assetId = `local-import-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`;
          draft.assets = {
            ...(draft.assets || {}),
            [assetId]: {
              assetId, version: 1, label: `${file.name}（本地导入·演示）`, demo: true,
              dataUrl: reader.result, mime: file.type,
            },
          };
          draft.inputBindings = [
            ...(draft.inputBindings || []),
            {
              slotId: 'characters', kind: 'image', purpose: 'reference',
              assetRef: { assetId, version: 1 },
              target: { schema: 'ai.input_target.v1', role: 'canvas.reference', characterId: assetId },
            },
          ];
          // 绑定变化使旧候选过期（指纹会变）；保留候选供对照，发布前须重准备
          return host.saveTemplateDraft(lab, draft, ctx);
        });
        if (result?.cancelled || result?.ok === false && result?.reason) {
          cancelled += 1;
          lastError = result.reason || result.error?.message || '导入取消';
        } else if (result?.ok) {
          imported += 1;
        } else {
          cancelled += 1;
          lastError = result?.error?.message || '导入失败';
        }
        remaining -= 1;
        if (remaining === 0) finishImport();
      };
      reader.readAsDataURL(file);
    });
    function finishImport() {
      el.value = '';
      setLabUi({
        message: imported
          ? `已导入 ${imported} 张图片到原草稿${cancelled ? `；${cancelled} 张因上下文变化取消` : ''}。若已有候选请重新准备以对齐绑定。`
          : (lastError || '导入未写入任何草稿'),
      });
      queueRender(true);
    }
  }
}

function onInput(event) {
  const el = event.target;
  const state = getState();
  const ui = labUi(state);
  const lab = state.labHost;
  const launch = lab ? launchTemplate(lab, state, ui, ui.pluginId) : { ok: false };
  const attempt = launch.ok ? findSelectedAttempt(lab, state, ui, launch.template) : null;
  syncBufferContext(state, ui, attempt);

  if (el.hasAttribute('data-draft-title')
    || el.hasAttribute('data-draft-brief')
    || el.hasAttribute('data-draft-script')
    || el.dataset.candPrompt
    || el.dataset.candSource) {
    const { templateId, draftKey } = currentDraftRecord(lab || {}, state, ui);
    syncDraftBufferContext(state, ui, templateId);
    if (el.hasAttribute('data-draft-title')) setDraftTitle(el.value);
    if (el.hasAttribute('data-draft-brief')) setDraftBrief(el.value);
    if (el.hasAttribute('data-draft-script')) setDraftScript(el.value);
    if (el.dataset.candPrompt) setCandidatePrompt(el.dataset.candPrompt, el.value);
    if (el.dataset.candSource) setCandidateSource(el.dataset.candSource, el.value);
    // 局部写回当前草稿，避免切视图丢失；不重建主区
    if (lab && draftKey && lab.templateDrafts[draftKey]) {
      mutateLab((labState, st) => {
        const live = labState.templateDrafts[draftKey];
        if (!live) return null;
        const entry = getAdapter(ui.pluginId);
        const changed = applyTouchedToDraft(live, {
          updatePreparationShot: entry?.adapter?.updatePreparationShot?.bind(entry.adapter),
        });
        if (!changed) return null;
        const saved = host.saveTemplateDraft(labState, live, context(st));
        return saved;
      }, { quiet: true });
      const after = getState().labHost?.templateDrafts?.[draftKey];
      if (after) {
        syncDraftBufferContext(getState(), ui, templateId);
        consumeSyncedDraftFields(after);
      }
    }
    return;
  }

  if (el.dataset.shotPrompt) {
    if (!isWritableLabUi(ui)) return;
    const shotId = el.dataset.shotPrompt;
    setPrompt(shotId, el.value);
    if (!attempt) return;
    mutateLab((labState) => {
      const ws = labState.workspaces[attempt.workspaceId];
      if (!ws?.project) return null;
      getAdapter('miframe.ai-studio').adapter.updateShot(ws.project, shotId, { prompt: el.value });
      ws.syncStatus = 'dirty';
      return { ok: true };
    }, { quiet: true });
    return;
  }
  if (el.dataset.chemVar) {
    if (!isWritableLabUi(ui)) return;
    setChemVar(el.dataset.chemVar, el.value);
    if (!attempt) return;
    mutateLab((labState) => {
      const ws = labState.workspaces[attempt.workspaceId];
      if (!ws?.project) return null;
      getAdapter('miframe.chem-demo').adapter.setCondition(ws.project, el.dataset.chemVar, Number(el.value));
      ws.syncStatus = 'dirty';
      return { ok: true };
    }, { quiet: true });
    return;
  }
  if (el.hasAttribute('data-chem-report')) {
    if (!isWritableLabUi(ui)) return;
    setChemReport(el.value);
    if (!attempt) return;
    mutateLab((labState) => {
      const ws = labState.workspaces[attempt.workspaceId];
      if (!ws?.project) return null;
      getAdapter('miframe.chem-demo').adapter.setReport(ws.project, el.value);
      ws.syncStatus = 'dirty';
      return { ok: true };
    }, { quiet: true });
    return;
  }
  if (el.hasAttribute('data-student-question')) {
    syncCommBufferContext(state, ui);
    setQuestionDraft(el.value);
    return;
  }
  if (el.dataset.revResponse) {
    syncCommBufferContext(state, ui);
    setRevisionDraft(el.dataset.revResponse, el.value);
    return;
  }
  if (el.dataset.teacherReply) {
    syncCommBufferContext(state, ui);
    setTeacherReplyDraft(el.dataset.teacherReply, el.value);
    return;
  }
  if (el.dataset.teacherGuidance) {
    syncCommBufferContext(state, ui);
    setTeacherGuidanceDraft(el.dataset.teacherGuidance, el.value);
  }
}

function handleTeacherReply(threadId) {
  const state = getState();
  const ui = labUi(state);
  syncCommBufferContext(state, ui);
  const body = (getTeacherReplyDraft(threadId)
    || rootEl?.querySelector(`[data-teacher-reply="${CSS.escape(threadId)}"]`)?.value
    || '').trim();
  if (!body) {
    setLabUi({ message: '请先填写回复内容' });
    queueRender(true);
    return;
  }
  const opKey = `reply::${threadId}`;
  const requestId = beginOperationRequest(opKey, { fresh: false, fingerprint: body });
  const result = mutateLab((lab) => host.replyQuestion(lab, {
    threadId,
    speakerId: IDS.USER_T01,
    body,
    requestId,
  }));
  if (result?.ok) {
    completeOperationRequest(opKey);
    clearTeacherReplyDraft(threadId);
    const replyTa = rootEl?.querySelector?.(`[data-teacher-reply="${threadId}"]`);
    clearEditableIfStillSent(replyTa, body, `teacher-reply:${threadId}`);
    setLabUi({ message: `已回复问题 ${threadId}` });
  } else {
    setLabUi({ message: result?.error?.message || '回复失败' });
  }
  queueRender(true);
}

function handleAction(action) {
  const state = getState();
  const ui = labUi(state);
  const ctx = context(state);
  const entry = getAdapter(ui.pluginId);

  if (action === 'studio-surface-canvas' || action === 'studio-surface-list') {
    // 先收集未提交输入，再切面；结构键含 surface，立即换 DOM
    flushBuffersToWorkspace();
    mergeCanvasIntoLiveWorkspace();
    setLabUi({ studioSurface: action.endsWith('list') ? 'list' : 'canvas' });
    queueRender(true);
    return;
  }

  if (action === 'canvas-export-recovery') {
    flushBuffersToWorkspace();
    mergeCanvasIntoLiveWorkspace();
    const st = getState();
    const u = labUi(st);
    const launch = launchTemplate(st.labHost, st, u, u.pluginId);
    const attempt = launch.ok
      ? findSelectedAttempt(st.labHost, st, u, launch.template)
      : null;
    const ws = attempt ? st.labHost.workspaces[attempt.workspaceId] : null;
    if (!attempt || !ws?.project) {
      setLabUi({ message: '无当前有效工程，不能导出完整恢复包' });
      queueRender(true);
      return;
    }
    const exportTarget = capturePersistTarget({
      courseId: ctx.courseId,
      lessonId: ctx.lessonId,
      sessionId: u.sessionId,
      pluginId: u.pluginId,
      attemptId: attempt.attemptId,
      workspaceId: attempt.workspaceId,
      revision: ws.revision,
      owner: attempt.owner,
      project: ws.project,
      syncStatus: ws.syncStatus,
      actorId: u.role === 'teacher' ? IDS.USER_T01 : attempt.owner?.id,
      mode: selectionMode(u),
    });
    const recovery = buildRecoveryExport({
      target: exportTarget,
      memoryProject: ws.project,
      undoPast: canvasController?.getEditor?.()?.history?.past || [],
      touchedSummary: { hasTouched: hasTouchedWorkspaceFields(u.pluginId) },
      note: canvasSaveError || '手动导出恢复包',
    });
    if (!recovery || recovery.ok === false || !recovery.target) {
      setLabUi({
        message: recovery?.error || '恢复导出失败：归属不完整',
      });
      queueRender(true);
      return;
    }
    const dl = downloadRecoveryJson(recovery, `canvas-recovery-${u.studentId || 'lab'}.json`);
    setLabUi({
      message: dl.ok
        ? (dl.downloaded ? '已导出完整恢复 JSON' : '已生成恢复 JSON（当前环境无下载）')
        : (dl.error || '导出失败'),
    });
    queueRender(true);
    return;
  }

  if (action === 'load-sample') {
    flushDraftBuffersToLab();
    const sample = entry.sampleDraft();
    sample._importEpoch = Date.now();
    mutateLab((lab) => host.saveTemplateDraft(lab, sample, ctx));
    syncDraftBufferContext(getState(), ui, sample.templateId);
    discardDraftFieldBuffers();
    setLabUi({ message: '已载入样例配置（未发布）；进行中的图片导入若指向旧草稿将被取消' });
    queueRender(true);
    return;
  }

  if (action === 'reject-video') {
    const result = mutateLab((lab) => {
      host.registerPlugin(lab, getAdapter('miframe.chem-demo').manifest);
      const draft = sampleChemInvalidVideoRequirement();
      host.saveTemplateDraft(lab, draft, ctx);
      return host.publishTemplate(lab, {
        courseId: ctx.courseId, lessonId: ctx.lessonId, templateId: draft.templateId,
        requestId: `reject-video-${Date.now()}`,
      });
    });
    setLabUi({
      pluginId: 'miframe.chem-demo',
      message: result?.ok ? '意外通过' : `已拒绝：${result?.error?.message}`,
    });
    queueRender(true);
    return;
  }

  if (action === 'prepare' || action === 'prepare-replace') {
    flushDraftBuffersToLab();
    const forceReplace = action === 'prepare-replace';
    const result = mutateLab((lab) => {
      const draftKey = `${ctx.courseId}::${ctx.lessonId}::${entry.sampleDraft().templateId}`;
      let draft = lab.templateDrafts[draftKey];
      if (!draft) {
        draft = entry.sampleDraft();
        draft._importEpoch = Date.now();
        host.saveTemplateDraft(lab, draft, ctx);
      }
      const mode = draft.extension?.preparationMode || 'teacher_prepared';
      const previous = draft._preparationCandidate || null;
      const prep = entry.adapter.prepareInputs(draft, {
        mode,
        requestKey: `prep-${ctx.lessonId}-${Date.now()}`,
        forceReplace,
        previousCandidate: previous,
      });
      if (!prep.ok) return prep;
      if (previous) {
        draft._preparationPrevious = previous;
      }
      draft._preparationCandidate = prep.data;
      host.saveTemplateDraft(lab, draft, ctx);
      return prep;
    });
    syncDraftBufferContext(getState(), ui, entry.sampleDraft().templateId);
    if (result?.ok) discardDraftFieldBuffers();
    setLabUi({
      message: result?.ok
        ? (result.data.status === 'inputs_only'
          ? '学生自主拆镜：只加载输入，不会自动生成分镜'
          : (forceReplace && result.data.replacedPrevious
            ? '已替换分镜候选（可点「撤回为上一版候选」恢复）'
            : '已生成可编辑分镜候选，请确认后再发布'))
        : (result?.error?.details?.needsConfirm
          ? `${result.error.message}。请点「确认替换已编辑的分镜」，或先保留当前候选。`
          : result?.error?.message),
    });
    queueRender(true);
    return;
  }

  if (action === 'restore-previous-candidate') {
    flushDraftBuffersToLab();
    const result = mutateLab((lab) => {
      const draftKey = `${ctx.courseId}::${ctx.lessonId}::${entry.sampleDraft().templateId}`;
      const draft = lab.templateDrafts[draftKey];
      if (!draft?._preparationPrevious) {
        return { ok: false, error: { message: '没有可撤回的上一版候选' } };
      }
      const cur = draft._preparationCandidate;
      draft._preparationCandidate = draft._preparationPrevious;
      draft._preparationPrevious = cur || null;
      return host.saveTemplateDraft(lab, draft, ctx);
    });
    syncDraftBufferContext(getState(), ui, entry.sampleDraft().templateId);
    discardDraftFieldBuffers();
    setLabUi({
      message: result?.ok ? '已撤回为上一版候选' : result?.error?.message,
    });
    queueRender(true);
    return;
  }

  if (action === 'confirm-publish') {
    flushDraftBuffersToLab();
    const result = mutateLab((lab) => {
      const draftKey = `${ctx.courseId}::${ctx.lessonId}::${entry.sampleDraft().templateId}`;
      let draft = lab.templateDrafts[draftKey];
      if (!draft) {
        draft = entry.sampleDraft();
        host.saveTemplateDraft(lab, draft, ctx);
      }
      const mode = draft.extension?.preparationMode || 'teacher_prepared';
      let preparation = draft._preparationCandidate;
      if (!preparation) {
        return {
          ok: false,
          error: { message: '请先准备分镜，不能用空的或过期的候选直接发布' },
        };
      }
      if (entry.adapter.isPreparationStale) {
        const stale = entry.adapter.isPreparationStale(draft, preparation, mode);
        if (stale.stale) {
          return { ok: false, error: { message: stale.reason } };
        }
      }
      if (preparation.status === 'candidate') preparation = { ...preparation, status: 'confirmed' };
      draft._preparationCandidate = preparation;
      host.saveTemplateDraft(lab, draft, ctx);
      return host.publishTemplate(lab, {
        courseId: ctx.courseId,
        lessonId: ctx.lessonId,
        templateId: draft.templateId,
        requestId: `pub-${draft.templateId}-${ctx.lessonId}-${Date.now()}`,
        preparation,
      });
    });
    if (result?.ok) {
      patchState((s) => {
        const ensured = ensureLabHost(s);
        const tpl = result.data.template;
        const list = [...(ensured.labExercises || []).filter((e) =>
          !(e.templateId === tpl.templateId && e.lessonId === ctx.lessonId && e.pluginId === tpl.plugin.id))];
        list.push({
          templateId: tpl.templateId,
          templateVersion: tpl.templateVersion,
          pluginId: tpl.plugin.id,
          title: tpl.title,
          lessonId: ctx.lessonId,
          courseId: ctx.courseId,
          publishedAt: tpl.publishedAt,
        });
        return { ...ensured, labExercises: list };
      });
    }
    setLabUi({
      message: result?.ok
        ? `插件任务 v${result.data.template.templateVersion} 已发布（画布参考 ${(result.data.template.preparation?.canvasRefs || []).length} 张）。请再点「发布到课程」，课堂才能选用。`
        : result?.error?.message,
    });
    queueRender(true);
    return;
  }

  if (action === 'course-publish') {
    flushBuffersToWorkspace();
    let outcome;
    patchState((s) => {
      const ensured = ensureLabHost(s);
      if (!isDraftReadyToPublish(ensured.draft)) {
        // 尝试标 clean 仅当已是 clean；否则提示
        outcome = { ok: false, error: { message: '备课草稿尚未就绪，请先在备课桌面保存，再发布到课程' } };
        return ensured;
      }
      const requestId = `course-lab-${Date.now()}`;
      const pub = publishDraft(ensured, { requestId, classId: ensured.course.classId });
      outcome = pub;
      if (!pub.ok) return ensured;
      return {
        ...ensured,
        publications: [...ensured.publications, pub.data.publication],
        draft: pub.data.draft,
      };
    });
    setLabUi({
      message: outcome?.ok
        ? (outcome.data.deduped
          ? '课程内容没有新变化，未生成新版本。若刚改过插件任务却仍提示无变化，请检查是否已确认发布插件任务。'
          : `课程已发布为 ${outcome.data.publication.versionLabel}，其中含插件任务 ${(outcome.data.publication.labExerciseSnapshot || []).length} 项。请到授课桌面用新课堂选择该版本。`)
        : outcome?.error?.message,
    });
    queueRender(true);
    return;
  }

  if (action === 'launch' || action === 'launch-new' || action === 'launch-preview') {
    flushBuffersToWorkspace();
    const ownerProbe = action === 'launch-preview'
      ? { type: 'preview', id: 'teacher-preview' }
      : (ui.ownerType === 'group'
        ? { type: 'group', id: ui.studentId }
        : { type: 'user', id: ui.studentId });
    // 显式新尝试：每次点击新操作标识；恢复／预览保持可重试的稳定业务键
    const opKey = action === 'launch-new'
      ? `launch-new::${ownerProbe.type}::${ownerProbe.id}::${ui.sessionId}::${ui.pluginId}`
      : `launch::${action}::${ownerProbe.type}::${ownerProbe.id}::${ui.sessionId}::${ui.pluginId}`;
    const requestId = beginOperationRequest(opKey, { fresh: action === 'launch-new' });
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), {
        ...ui,
        sessionId: ui.sessionId,
      }, ui.pluginId);
      if (!launch.ok) return { ok: false, error: { message: launch.error } };
      const template = launch.template;
      const pack = host.projectStudentLaunchPackage(template);
      const prep = template.preparation || entry.adapter.prepareInputs({
        ...template,
        assets: lab.assets,
        inputBindings: template.inputBindings,
        extension: template.extension,
      }, { mode: template.extension?.preparationMode }).data;
      if (!prep) return { ok: false, error: { message: '准备包不可用' } };
      const initialProject = entry.adapter.buildInitialProject(prep, pack);
      if (action !== 'launch-new') {
        entry.adapter.importBindingsIntoProject?.(initialProject, prep, { resume: false });
      }
      const owner = ownerProbe;
      const mode = action === 'launch-preview' ? MODES.TEACHER_PREVIEW : MODES.STUDENT_PRACTICE;
      return host.initializeOrResume(lab, {
        courseId: ctx.courseId,
        lessonId: ctx.lessonId,
        sessionId: ui.sessionId,
        publicationId: launch.publication.id,
        templateId: template.templateId,
        templateVersion: template.templateVersion,
        plugin: template.plugin,
        actorId: owner.id,
        owner,
        mode,
        inputBindings: template.inputBindings,
        initialProject,
      }, {
        requestId,
        explicitNew: action === 'launch-new',
      });
    });
    if (result?.ok) {
      completeOperationRequest(opKey);
      if (result.data.resumed) {
        mutateLab((lab) => {
          const ws = lab.workspaces[result.data.workspace.workspaceId];
          const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
          const prep = launch.template?.preparation;
          if (prep && entry.adapter.importBindingsIntoProject) {
            entry.adapter.importBindingsIntoProject(ws.project, prep, { resume: true });
          }
          return { ok: true };
        }, { quiet: true });
      }
      setLabUi({
        attemptId: result.data.attempt.attemptId,
        message: result.data.resumed
          ? `已恢复当前有效 attempt ${result.data.attempt.attemptId}（模板 v${result.data.attempt.templateVersion}）`
          : `已创建 ${result.data.attempt.attemptId}`,
      });
      // 激活新 attempt 键；丢弃未触碰镜像，显示以 project 为准（保留该键上未保存的 touched）
      syncBufferContext(getState(), labUi(getState()), result.data.attempt);
      syncCommBufferContext(getState(), labUi(getState()));
      if (!hasTouchedWorkspaceFields(ui.pluginId)) discardWorkspaceFieldBuffers();
    } else {
      setLabUi({ message: result?.error?.message || '启动失败' });
    }
    queueRender(true);
    return;
  }

  if (action === 'student-prepare' || action === 'student-prepare-replace') {
    const force = action === 'student-prepare-replace';
    let preparedAttempt = null;
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      preparedAttempt = attempt;
      const ws = lab.workspaces[attempt.workspaceId];
      const beforePrompts = structuredClone(
        (ws.project.results || []).find((r) => r.slotId === 'prompts') || null,
      );
      const prepResult = entry.adapter.applyStudentPrepare(
        ws.project,
        ws.project.meta?.scriptText,
        { force },
      );
      if (!prepResult?.ok) {
        return prepResult;
      }
      if (prepResult.data?.idempotent) {
        return { ok: true, idempotent: true, beforePrompts };
      }
      ws.syncStatus = 'dirty';
      return { ok: true, idempotent: false };
    });
    if (result?.ok && preparedAttempt) {
      syncBufferContext(getState(), ui, preparedAttempt);
      if (!result.idempotent) discardWorkspaceFieldBuffers();
    }
    setLabUi({
      message: result?.ok
        ? (result.idempotent
          ? '分镜未变（幂等），已同步 prompts 成果与镜头一致'
          : '学生显式准备分镜完成，prompts 已同步')
        : (result?.error?.details?.needsConfirm
          ? `${result.error.message}。可点「确认替换分镜」。`
          : result?.error?.message || '准备失败'),
    });
    queueRender(true);
    return;
  }

  if (action === 'student-ask') {
    flushBuffersToWorkspace();
    syncCommBufferContext(getState(), ui);
    const body = getQuestionDraft().trim();
    if (!body) {
      setLabUi({ message: '请先填写问题' });
      queueRender(true);
      return;
    }
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      const ws = lab.workspaces[attempt.workspaceId];
      const opKey = `question::${attempt.attemptId}`;
      const requestId = beginOperationRequest(opKey, { fresh: true, fingerprint: body });
      const created = host.createQuestion(lab, {
        attemptId: attempt.attemptId,
        askerId: ui.studentId,
        body,
        anchor: {
          attemptId: attempt.attemptId,
          stage: ws.project?.currentStage || 'work',
          objectType: 'object',
          objectId: currentPersonalAnchor(ws.project),
          revision: ws.revision,
        },
        requestId,
      });
      if (created?.ok) completeOperationRequest(opKey);
      return created;
    });
    if (result?.ok) {
      clearQuestionDraft();
      const qTa = rootEl?.querySelector?.('[data-student-question]');
      clearEditableIfStillSent(qTa, body, 'question');
    }
    setLabUi({ message: result?.ok ? '提问已发送' : (result?.error?.message || '提问失败') });
    queueRender(true);
    return;
  }

  if (action === 'save' || action === 'save-conflict' || action === 'offline') {
    // 先 flush 列表缓冲，再合并画布布局（禁止旧 controller 整包覆盖后到媒体）
    flushBuffersToWorkspace();
    mergeCanvasIntoLiveWorkspace();
    let savedAttempt = null;
    let persistTarget = null;
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      savedAttempt = attempt;
      const ws = lab.workspaces[attempt.workspaceId];
      let project = ws.project;
      let baseRevision = action === 'save-conflict' ? ws.revision - 1 : ws.revision;
      if (action === 'save' && lastCanvasPersistTarget && canvasSaveError) {
        const retry = canRetrySave(lastCanvasPersistTarget, ws);
        if (retry.ok && retry.mode === 'merge_live') {
          project = ws.project;
          baseRevision = ws.revision;
        }
      }
      // 捕获时签名必须对最终将写入的 project
      persistTarget = capturePersistTarget({
        courseId: ctx.courseId,
        lessonId: ctx.lessonId,
        sessionId: ui.sessionId,
        pluginId: ui.pluginId,
        attemptId: attempt.attemptId,
        workspaceId: attempt.workspaceId,
        revision: baseRevision,
        owner: attempt.owner,
        project,
        syncStatus: ws.syncStatus,
      });
      lastCanvasPersistTarget = persistTarget;
      return host.saveWorkspace(lab, {
        attemptId: attempt.attemptId,
        baseRevision,
        project,
        requestId: action === 'save' ? `save-${attempt.attemptId}-${baseRevision}` : `save-${action}-${Date.now()}`,
        offline: action === 'offline',
      });
    });
    if (action === 'offline' || result?.data?.offline) {
      setScopedSaveError('离线未写入本机确认', persistTarget);
      canvasPersistGate.setError(canvasSaveError, persistTarget);
      canvasController?.setPersistMessage?.(canvasSaveError, { pending: true });
      setLabUi({ message: '已标记离线（未确认本机保存成功）' });
      queueRender(true);
      return;
    }
    if (!result?.ok) {
      setScopedSaveError(result?.error?.message || '保存失败', persistTarget);
      canvasPersistGate.setError(canvasSaveError, persistTarget);
      canvasController?.setPersistMessage?.(canvasSaveError, { pending: true });
      setLabUi({
        message: `${canvasSaveError}。内存编辑与撤销历史已保留，可重试或导出恢复 JSON。`,
      });
      queueRender(true);
      return;
    }
    // 重新捕获签名：saveWorkspace 可能规范化 project（如保留 sourceRevision）
    const liveAfter = getState().labHost?.workspaces?.[persistTarget.workspaceId];
    if (liveAfter?.project) {
      persistTarget = capturePersistTarget({
        ...persistTarget,
        revision: persistTarget.baseRevision,
        project: liveAfter.project,
        syncStatus: liveAfter.syncStatus,
      });
      // 用已写入后的签名核对读回
      lastCanvasPersistTarget = persistTarget;
    }
    const expectedRev = result.data.revision;
    const readback = verifyPersistReadback(persistTarget, {
      expectedRevision: expectedRev,
      requireClean: true,
      requireSignature: true,
      getRawStorage: getPersistRawReader(),
    });
    if (!readback.ok) {
      setScopedSaveError(readback.message || '读回未确认', persistTarget);
      canvasPersistGate.setError(canvasSaveError, persistTarget);
      canvasController?.setPersistMessage?.(canvasSaveError, { pending: true });
      // 不消费 touched／不清历史
      setLabUi({
        message: `保存写回未确认：${canvasSaveError}。请重试或导出恢复 JSON。`,
      });
      queueRender(true);
      return;
    }
    if (savedAttempt) {
      syncBufferContext(getState(), ui, savedAttempt);
      const ws = getState().labHost?.workspaces?.[savedAttempt.workspaceId];
      if (ws?.project) {
        consumeSyncedWorkspaceFields(ws.project, ui.pluginId);
        consumePromptBuffersMatchingProject(ws.project);
      }
    }
    clearScopedSaveError(savedAttempt);
    canvasPersistGate.clear();
    canvasController?.clearPendingAfterSave?.('本机已保存');
    setLabUi({
      message: `本机已保存 · revision ${expectedRev}`,
    });
    queueRender(true);
    return;
  }

  if (action === 'chem-run') {
    flushBuffersToWorkspace();
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      const before = structuredClone(lab.workspaces[attempt.workspaceId].project);
      return host.runGuardedOperation(lab, {
        attemptId: attempt.attemptId,
        type: 'chem_simulate',
        requestId: `chem-run-${attempt.attemptId}-${Date.now()}`,
        payload: { conditions: before.conditions },
        factory: () => {
          const ws = lab.workspaces[attempt.workspaceId];
          const r = entry.adapter.runSimulation(ws.project);
          if (r.ok) ws.syncStatus = 'dirty';
          return r;
        },
      });
    });
    setLabUi({ message: result?.ok ? '已写入模拟读数' : result?.error?.message });
    queueRender(true);
    return;
  }

  if (action === 'prepare-results') {
    flushBuffersToWorkspace();
    mergeCanvasIntoLiveWorkspace();
    {
      const st = getState();
      const launch0 = launchTemplate(st.labHost, st, ui, ui.pluginId);
      const att0 = launch0.ok ? findSelectedAttempt(st.labHost, st, ui, launch0.template) : null;
      const ws0 = att0 ? st.labHost.workspaces[att0.workspaceId] : null;
      const scopedErr0 = saveErrorForAttempt(att0);
      if (scopedErr0 || gatePendingForAttempt(att0)
        || ws0?.syncStatus === 'dirty' || ws0?.syncStatus === 'conflict' || ws0?.syncStatus === 'offline'
        || hasTouchedWorkspaceFields(ui.pluginId)) {
        setLabUi({
          message: scopedErr0
            ? `有未确认保存（${scopedErr0}），不能固定成果`
            : '有未保存编辑，请先成功保存后再固定成果清单',
        });
        queueRender(true);
        return;
      }
    }
    let preparedAttempt = null;
    let finalTarget = null;
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      preparedAttempt = attempt;
      const ws = lab.workspaces[attempt.workspaceId];
      const saved = host.saveWorkspace(lab, {
        attemptId: attempt.attemptId,
        baseRevision: ws.revision,
        project: ws.project,
        requestId: `save-before-result-${Date.now()}`,
      });
      if (!saved.ok) return saved;
      const template = launch.template;
      if (ui.pluginId === 'miframe.ai-studio') entry.adapter.ensurePromptResult(ws.project);
      if (ui.pluginId === 'miframe.chem-demo') entry.adapter.syncResults(ws.project);
      const saved2 = host.saveWorkspace(lab, {
        attemptId: attempt.attemptId,
        baseRevision: lab.workspaces[attempt.workspaceId].revision,
        project: lab.workspaces[attempt.workspaceId].project,
        requestId: `save-results-${Date.now()}`,
      });
      if (!saved2.ok) return saved2;
      const slots = (template.submissionRequirements || []).filter((r) => r.required).map((r) => r.slotId);
      for (const r of lab.workspaces[attempt.workspaceId].project.results || []) {
        if (!slots.includes(r.slotId)) slots.push(r.slotId);
      }
      const prepared = host.prepareResults(lab, {
        attemptId: attempt.attemptId,
        selectedSlots: slots,
        requirements: template.submissionRequirements,
      });
      if (prepared?.ok) {
        const liveWs = lab.workspaces[attempt.workspaceId];
        const man = prepared.data.manifest;
        finalTarget = capturePersistTarget({
          courseId: ctx.courseId,
          lessonId: ctx.lessonId,
          sessionId: ui.sessionId,
          pluginId: ui.pluginId,
          attemptId: attempt.attemptId,
          workspaceId: attempt.workspaceId,
          revision: liveWs.revision,
          owner: attempt.owner,
          project: liveWs.project,
          syncStatus: liveWs.syncStatus,
          entityKind: 'manifest',
          entityId: man.manifestId,
          entitySnapshot: man,
          actorId: ui.studentId,
          mode: selectionMode(ui),
        });
      }
      return prepared;
    });
    if (!result?.ok || !preparedAttempt) {
      setLabUi({
        message: result?.error?.message || '固定成果失败',
        lastManifestId: null,
      });
      queueRender(true);
      return;
    }
    const manifestId = result.data.manifest.manifestId;
    const liveWs = getState().labHost?.workspaces?.[preparedAttempt.workspaceId];
    if (!finalTarget && liveWs) {
      finalTarget = capturePersistTarget({
        courseId: ctx.courseId,
        lessonId: ctx.lessonId,
        sessionId: ui.sessionId,
        pluginId: ui.pluginId,
        attemptId: preparedAttempt.attemptId,
        workspaceId: preparedAttempt.workspaceId,
        revision: liveWs.revision,
        owner: preparedAttempt.owner,
        project: liveWs.project,
        syncStatus: liveWs.syncStatus,
        entityKind: 'manifest',
        entityId: manifestId,
      });
    }
    const wsRead = verifyPersistReadback(finalTarget, {
      expectedRevision: result.data.manifest.revision,
      requireClean: true,
      requireSignature: true,
      getRawStorage: getPersistRawReader(),
    });
    const manRead = verifyManifestReadback(finalTarget, {
      getRawStorage: getPersistRawReader(),
      manifestId,
      expectedRevision: result.data.manifest.revision,
    });
    if (!wsRead.ok || !manRead.ok) {
      setScopedSaveError(wsRead.ok ? manRead.message : wsRead.message, finalTarget);
      canvasPersistGate.setError(canvasSaveError, finalTarget);
      setLabUi({
        message: `固定成果未确认落盘：${canvasSaveError}。内存稿与操作键已保留。`,
        lastManifestId: null,
      });
      queueRender(true);
      return;
    }
    setSelectedManifestForAttempt(preparedAttempt.attemptId, manifestId);
    syncBufferContext(getState(), labUi(getState()), preparedAttempt);
    if (liveWs?.project) consumeSyncedWorkspaceFields(liveWs.project, ui.pluginId);
    clearScopedSaveError(preparedAttempt);
    canvasPersistGate.clear();
    setLabUi({
      message: `成果清单已固定 ${manifestId}（rev ${result.data.manifest.revision}，仅绑定本尝试；本机已核对工作区与清单）`,
      lastManifestId: null,
    });
    queueRender(true);
    return;
  }

  if (action === 'submit' || action === 'submit-ingest-fail') {
    flushBuffersToWorkspace();
    mergeCanvasIntoLiveWorkspace();
    const gateState = getState();
    const gateUi = labUi(gateState);
    const gateLaunch = launchTemplate(gateState.labHost, gateState, gateUi, gateUi.pluginId);
    const gateAttempt = gateLaunch.ok
      ? findSelectedAttempt(gateState.labHost, gateState, gateUi, gateLaunch.template)
      : null;
    const gateWs = gateAttempt ? gateState.labHost.workspaces[gateAttempt.workspaceId] : null;
    const gateManifest = gateAttempt
      ? resolveManifestForAttempt(gateState.labHost, gateAttempt.attemptId)
      : null;

    // 提交重试：仅同 scope 的未确认提交可绕过提交读回错误；A 错误不得挡 B
    const isSubmitRetry = Boolean(
      pendingSubmissionRetry
      && gateAttempt
      && pendingSubmissionRetry.attemptId === gateAttempt.attemptId
      && (!pendingSubmissionRetry.workspaceId
        || pendingSubmissionRetry.workspaceId === gateAttempt.workspaceId),
    );
    const scopedErrSubmit = saveErrorForAttempt(gateAttempt);
    const savePendingBlocksSubmit = (scopedErrSubmit || gatePendingForAttempt(gateAttempt))
      && !isSubmitRetry
      && lastCanvasPersistTarget?.entityKind !== 'submission';
    if (savePendingBlocksSubmit) {
      setLabUi({
        message: scopedErrSubmit
          ? `有未确认保存（${scopedErrSubmit}），不能提交`
          : '有未保存的画布编辑，请先成功保存后再提交',
      });
      queueRender(true);
      return;
    }

    const controllerPending = Boolean(canvasController?.getEditor?.()?.pendingDelta?.touched);
    const hasNewDraft = Boolean(
      controllerPending
      || hasTouchedWorkspaceFields(gateUi.pluginId)
      || gateWs?.syncStatus === 'dirty'
      || gateWs?.syncStatus === 'conflict'
      || gateWs?.syncStatus === 'offline',
    );

    const gate = gateDefaultSubmit({
      manifest: gateManifest,
      attemptId: gateAttempt?.attemptId || null,
      workspaceRevision: gateWs?.revision ?? null,
      syncStatus: gateWs?.syncStatus || '',
      hasTouched: hasTouchedWorkspaceFields(gateUi.pluginId) || controllerPending,
      requiredSlots: requiredSlotsFor(gateLaunch.template),
      allowHistorical: false,
    });
    if (!gate.ok) {
      setLabUi({ message: gate.message });
      queueRender(true);
      return;
    }
    const opKey = `submit::${gateAttempt.attemptId}::${gate.manifestId}`;
    // 若有未确认提交：先核对已有实体；有新稿则不得把旧回执当成新稿已交
    if (pendingSubmissionRetry?.opKey === opKey && pendingSubmissionRetry.submissionId) {
      if (hasNewDraft) {
        setLabUi({
          message: '提交后已有新编辑，旧回执不能作为当前稿提交成功；请先保存并重新固定成果清单',
        });
        queueRender(true);
        return;
      }
      const retryTarget = pendingSubmissionRetry.target || capturePersistTarget({
        courseId: ctx.courseId,
        lessonId: ctx.lessonId,
        sessionId: ui.sessionId,
        pluginId: ui.pluginId,
        attemptId: gateAttempt.attemptId,
        workspaceId: gateAttempt.workspaceId,
        revision: gateWs.revision,
        owner: gateAttempt.owner,
        project: gateWs.project,
        syncStatus: gateWs.syncStatus,
        entityKind: 'submission',
        entityId: pendingSubmissionRetry.submissionId,
        entitySnapshot: pendingSubmissionRetry.entitySnapshot || null,
        actorId: ui.studentId,
        manifestSnapshot: pendingSubmissionRetry.manifestSnapshot || gateManifest,
      });
      const existing = verifySubmissionReadback(retryTarget, {
        getRawStorage: getPersistRawReader(),
        submissionId: pendingSubmissionRetry.submissionId,
      });
      if (existing.ok) {
        completeOperationRequest(opKey);
        const sid = pendingSubmissionRetry.submissionId;
        pendingSubmissionRetry = null;
        clearScopedSaveError(gateAttempt);
        canvasPersistGate.clear();
        setLabUi({
          message: `提交已接受 ${sid} v${existing.version}（本机已核对；重试确认）`,
        });
        queueRender(true);
        return;
      }
    }

    const requestId = pendingSubmissionRetry?.opKey === opKey && pendingSubmissionRetry.requestId
      ? pendingSubmissionRetry.requestId
      : beginOperationRequest(opKey, { fresh: false });
    const submitTarget = capturePersistTarget({
      courseId: ctx.courseId,
      lessonId: ctx.lessonId,
      sessionId: ui.sessionId,
      pluginId: ui.pluginId,
      attemptId: gateAttempt.attemptId,
      workspaceId: gateAttempt.workspaceId,
      revision: gateWs.revision,
      owner: gateAttempt.owner,
      project: gateWs.project,
      syncStatus: gateWs.syncStatus,
      entityKind: 'submission',
      actorId: ui.studentId,
      mode: selectionMode(ui),
      manifestSnapshot: gateManifest,
    });
    const result = mutateLab((lab) => host.submitResults(lab, {
      attemptId: gateAttempt.attemptId,
      manifestId: gate.manifestId,
      actorId: ui.studentId,
      requestId,
      forceIngestionFail: action === 'submit-ingest-fail',
    }));
    if (!result?.ok) {
      setLabUi({
        message: `提交未成功：${result?.error?.message || '未知错误'}`,
      });
      queueRender(true);
      return;
    }
    const submission = result.data.submission;
    const submissionId = submission.submissionId;
    const submitTargetFinal = capturePersistTarget({
      ...submitTarget,
      entityId: submissionId,
      entitySnapshot: submission,
      manifestSnapshot: gateManifest,
    });
    const subRead = verifySubmissionReadback(submitTargetFinal, {
      getRawStorage: getPersistRawReader(),
      submissionId,
    });
    if (!subRead.ok) {
      pendingSubmissionRetry = {
        opKey,
        submissionId,
        manifestId: gate.manifestId,
        requestId,
        attemptId: gateAttempt.attemptId,
        workspaceId: gateAttempt.workspaceId,
        target: submitTargetFinal,
        entitySnapshot: submission,
        manifestSnapshot: gateManifest,
      };
      setScopedSaveError(subRead.message || '提交读回未确认', submitTargetFinal);
      canvasPersistGate.setError(canvasSaveError, submitTargetFinal);
      lastCanvasPersistTarget = submitTargetFinal;
      setLabUi({
        message: `提交未确认落盘：${canvasSaveError}。可再次点提交重试（将核对同一提交），或导出恢复。`,
      });
      queueRender(true);
      return;
    }
    completeOperationRequest(opKey);
    pendingSubmissionRetry = null;
    clearScopedSaveError(gateAttempt);
    canvasPersistGate.clear();
    setLabUi({
      message: `提交已接受 ${submissionId} v${submission.version}（${gate.versionNote}；本机已核对）`,
    });
    queueRender(true);
    return;
  }

  if (action === 'export') {
    flushBuffersToWorkspace();
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      return host.exportReadable(lab, attempt.attemptId);
    });
    if (result?.ok) {
      const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lab-export-${ui.studentId}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setLabUi({ message: '已导出可读 JSON' });
    } else setLabUi({ message: result?.error?.message });
    queueRender(true);
    return;
  }

  if (action === 'refresh-observe') {
    // 实时一致投影：原位同步版本／JSON／列表／成果／历史，不整页重挂以免清教师草稿
    teachingPanelFp = '';
    const st = getState();
    const u = labUi(st);
    const launch = launchTemplate(st.labHost, st, u, u.pluginId);
    const att = launch.ok ? findSelectedAttempt(st.labHost, st, u, launch.template) : null;
    const ws = att ? st.labHost.workspaces[att.workspaceId] : null;
    if (att && ws) {
      const proj = buildObserveProjection(st.labHost, u, att, ws);
      syncObserveProjectionDom(proj);
      const inner = rootEl?.querySelector?.('#lab-shell-inner');
      const main = inner?.querySelector?.('[data-lab-main]')
        || rootEl?.querySelector?.('[data-lab-main]');
      if (main && proj.project) {
        syncListFieldsFromProject(main, proj.project, {
          readOnly: true,
          workspace: {
            ...ws,
            revision: proj.revision,
            syncStatus: proj.syncStatus,
          },
          observe: true,
          surface: preferredStudioSurface(u),
        });
      }
      refreshStudioTeachingPanels(st, u, launch, att, ws, { force: true });
      // 画布／controller 同投影工程（只读，不写学生选中）
      if (canvasController?.setProject && proj.project) {
        canvasController.setProject(proj.project, {
          readOnly: true,
          observe: true,
          syncStatus: proj.syncStatus || ws.syncStatus || '',
          workspaceRevision: proj.revision ?? ws.revision ?? null,
          preserveHistory: true,
          preserveSelection: true,
        });
      }
    }
    setLabUi({ message: '已刷新观察快照' });
    queueRender(true);
    return;
  }

  if (action === 'teacher-reply') {
    // 兼容旧按钮：若仍触发，改为对最新线程走可编辑回复；无问题则如实失败
    const launch = launchTemplate(getState().labHost, getState(), ui, ui.pluginId);
    const attempt = findSelectedAttempt(getState().labHost, getState(), ui, launch.template);
    const list = attempt
      ? host.listQuestions(getState().labHost, { attemptId: attempt.attemptId })
      : [];
    const thread = list[list.length - 1];
    if (!thread) {
      setLabUi({ message: '无问题可回复' });
      queueRender(true);
      return;
    }
    handleTeacherReply(thread.threadId);
    return;
  }

  if (action === 'add-feedback' || action === 'add-revision' || action === 'add-revision-2' || action === 'feedback-on-submission') {
    syncCommBufferContext(getState(), ui);
    const draftSlot = action === 'add-feedback'
      ? 'feedback'
      : action === 'add-revision'
        ? 'revision'
        : action === 'add-revision-2'
          ? 'revision-2'
          : 'feedback-on-submission';
    const body = (getTeacherGuidanceDraft(draftSlot)
      || rootEl?.querySelector(`[data-teacher-guidance="${CSS.escape(draftSlot)}"]`)?.value
      || '').trim();
    if (!body) {
      setLabUi({ message: '请先填写指导／返修正文' });
      queueRender(true);
      return;
    }
    const opKey = `guidance::${ui.studentId}::${ui.sessionId}::${action}`;
    const requestId = beginOperationRequest(opKey, { fresh: false, fingerprint: body });
    const result = mutateLab((lab) => {
      const launch = launchTemplate(lab, getState(), ui, ui.pluginId);
      const attempt = findSelectedAttempt(lab, getState(), ui, launch.template);
      if (!attempt) return { ok: false, error: { message: '无 attempt' } };
      const ws = lab.workspaces[attempt.workspaceId];
      const subs = host.listSubmissions(lab, { attemptId: attempt.attemptId });
      const latest = subs.find((s) => s.isLatest);
      if (action === 'feedback-on-submission' && !latest) {
        return { ok: false, error: { message: '尚无提交版本可评价' } };
      }
      return host.recordGuidance(lab, {
        attemptId: attempt.attemptId,
        teacherId: IDS.USER_T01,
        kind: action.startsWith('add-revision') ? 'revision' : 'feedback',
        body,
        anchor: {
          attemptId: attempt.attemptId,
          stage: ws.project?.currentStage || 'work',
          objectType: 'object',
          objectId: ui.observeObjectId || ws.project?.selectedObjectId || 'root',
          revision: ws.revision,
        },
        snapshot: { revision: ws.revision, project: ws.project },
        bindSubmissionId: action === 'feedback-on-submission' ? latest?.submissionId : null,
        requestId,
      });
    });
    if (result?.ok) {
      completeOperationRequest(opKey);
      clearTeacherGuidanceDraft(draftSlot);
      const gTa = rootEl?.querySelector?.(`[data-teacher-guidance="${draftSlot}"]`);
      clearEditableIfStillSent(gTa, body, `teacher-guidance:${draftSlot}`);
      setLabUi({ message: '已记录指导（草稿或提交版本快照）' });
    } else {
      setLabUi({ message: result?.error?.message || '指导记录失败' });
    }
    queueRender(true);
  }
}

function updateAiShotSelection(shotId) {
  // 个人视角锚点：不写作品 selectedObjectId，不 dirty
  personalAnchorObjectId = shotId;
  queueRender(true);
}

function runAiGenerate(shotId, failKeepMedia) {
  flushBuffersToWorkspace();
  const result = mutateLab((lab) => {
    const state = getState();
    const ui = labUi(state);
    const launch = launchTemplate(lab, state, ui, ui.pluginId);
    const attempt = findSelectedAttempt(lab, state, ui, launch.template);
    if (!attempt) return { ok: false, error: { message: '无 attempt' } };
    const before = structuredClone(lab.workspaces[attempt.workspaceId].project);
    return host.runGuardedOperation(lab, {
      attemptId: attempt.attemptId,
      type: 'generate_image',
      requestId: `gen-${attempt.attemptId}-${shotId}-${Date.now()}`,
      payload: { shotId, failKeepMedia },
      keepProjectOnSoftFail: failKeepMedia,
      factory: () => {
        const ws = lab.workspaces[attempt.workspaceId];
        const r = getAdapter('miframe.ai-studio').adapter.simulateGenerate(ws.project, {
          shotId,
          failKeepMedia,
          baseRevision: ws.revision,
        });
        if (!r.ok) {
          ws.project = before;
          return r;
        }
        ws.syncStatus = 'dirty';
        return r;
      },
    });
  });
  setLabUi({
    message: result?.ok
      ? (failKeepMedia ? '任务失败但历史媒体可恢复' : '模拟出图完成')
      : result?.error?.message,
  });
  queueRender(true);
}

let renderQueued = false;
let forceNext = false;
function queueRender(force = false) {
  forceNext = forceNext || force;
  if (renderQueued) return;
  renderQueued = true;
  queueMicrotask(() => {
    renderQueued = false;
    const f = forceNext;
    forceNext = false;
    renderPluginHost({ force: f });
  });
}

export function syncPluginHostFromState() {
  if (!isPluginHostOpen()) return;
  // 输入／拖动／中文组合过程中不重建；仅结构变化由显式 queueRender(true) 触发
  const active = document.activeElement;
  if (active && rootEl?.contains(active) && (
    active.matches('textarea, input')
    || active.closest?.('.miframe-canvas-shell')
  )) {
    return;
  }
  if (canvasController?.isInteracting?.()) return;
  if (canvasController?.isComposing?.()) return;
  if (rootEl?.querySelector?.('[data-canvas-world][data-composing="1"]')) return;
  renderPluginHost();
}

/** 测试／独立验收注入：存储读回与动作入口（实现体与生产相同）。 */
export function __fixSetPersistStorageReader(fn) {
  persistStorageReader = typeof fn === 'function' ? fn : null;
}

export function __testHandleAction(action) {
  return handleAction(action);
}

export function __testGetCanvasController() {
  return canvasController;
}

export function __testGetPersistGate() {
  return canvasPersistGate;
}

export function __testGetPersonalAnchor() {
  return personalAnchorObjectId;
}
