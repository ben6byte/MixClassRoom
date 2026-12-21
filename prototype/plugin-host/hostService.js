/**
 * 本地模拟教学宿主服务（FIX01：深隔离、课程发布绑定、session 策略、严格提交）。
 */

import {
  PROTOCOL_VERSION,
  ERROR_CODES,
  MODES,
  makeError,
  ok,
  hashPayload,
} from './contract.js';
import { validateAssignment, validateResultManifest } from './validate.js';

function now() {
  return new Date().toISOString();
}

function clone(v) {
  return v == null ? v : structuredClone(v);
}

function emptyLab() {
  return {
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
}

export function createLabState(seed = null) {
  return seed ? { ...emptyLab(), ...clone(seed) } : emptyLab();
}

/** 课次级键（不含 session） */
export function lessonKey(ctx) {
  return `${ctx.courseId || 'course'}::${ctx.lessonId || 'lesson'}`;
}

/** 课堂活动策略键：course + lesson + session */
export function policyKey(ctx) {
  return `${lessonKey(ctx)}::${ctx.sessionId || 'none'}`;
}

export function attemptOwnerKey(parts) {
  return [
    parts.courseId,
    parts.lessonId,
    parts.pluginId || parts.plugin?.id,
    parts.ownerType || 'user',
    parts.ownerId,
    parts.sessionId || 'none',
    parts.mode || MODES.STUDENT_PRACTICE,
  ].join('::');
}

/** 含模板版本的完整归属（用于隔离不同发布版本） */
export function attemptKey(parts) {
  return [
    attemptOwnerKey(parts),
    parts.templateId,
    parts.templateVersion,
  ].join('::');
}

/** 先查幂等表，未命中才执行 factory */
function rememberIdempotent(lab, scope, requestId, payload, factory) {
  const key = `${scope}::${requestId}`;
  const digest = hashPayload(payload);
  const existing = lab.idempotency[key];
  if (existing) {
    if (existing.digest !== digest) {
      return makeError(ERROR_CODES.IDEMPOTENCY_CONFLICT, '同请求键载荷不一致，拒绝覆盖', {
        location: scope,
        extra: { requestId },
      });
    }
    const prior = clone(existing.result);
    if (prior?.ok && prior.data && typeof prior.data === 'object') {
      prior.data = { ...prior.data, deduped: true };
    }
    return prior;
  }
  const result = typeof factory === 'function' ? factory() : factory;
  lab.idempotency[key] = { digest, result: clone(result), at: now() };
  return result;
}

function pushEvent(lab, attemptId, type, payload) {
  if (!lab.events[attemptId]) lab.events[attemptId] = [];
  const list = lab.events[attemptId];
  const localSeq = list.filter((e) => e.source !== 'external').length + 1;
  const event = {
    eventId: `evt-${lab.nextSeq++}`,
    seq: localSeq,
    type,
    at: now(),
    payload: clone(payload),
    source: 'local',
  };
  list.push(event);
  return event;
}

/**
 * 外部事件：按 stream（operationId／streamKey）独立排序去重；
 * 同流拒绝重复 eventId 与旧序；不同流互不阻塞；不与本地日志序号混比。
 */
export function applyEventMonotonic(lab, attemptId, incoming) {
  if (!lab.events[attemptId]) lab.events[attemptId] = [];
  const list = lab.events[attemptId];
  const eventId = incoming.eventId;
  const streamKey = incoming.streamKey
    || incoming.operationId
    || incoming.payload?.operationId
    || incoming.provider
    || 'default';
  if (eventId && list.some((e) => e.eventId === eventId && (e.streamKey || 'default') === streamKey)) {
    return { applied: false, reason: 'duplicate' };
  }
  if (eventId && list.some((e) => e.eventId === eventId)) {
    return { applied: false, reason: 'duplicate' };
  }
  const providerSeqs = list
    .filter((e) => e.source === 'external' && e.providerSeq != null && (e.streamKey || 'default') === streamKey)
    .map((e) => e.providerSeq);
  const maxProviderSeq = providerSeqs.reduce((m, s) => Math.max(m, s), 0);
  if (incoming.seq != null && incoming.seq <= maxProviderSeq) {
    return { applied: false, reason: 'out_of_order_ignored' };
  }
  list.push({
    eventId: eventId || `ext-${lab.nextSeq++}`,
    providerSeq: incoming.seq ?? null,
    seq: incoming.seq ?? null,
    streamKey,
    type: incoming.type || 'external',
    at: now(),
    payload: clone(incoming.payload != null ? incoming.payload : {}),
    source: 'external',
  });
  return { applied: true };
}

export function registerPlugin(lab, manifest) {
  lab.plugins[manifest.pluginId] = clone(manifest);
  return ok({ pluginId: manifest.pluginId });
}

export function getPlugin(lab, pluginId) {
  const manifest = lab.plugins[pluginId];
  if (!manifest) return makeError(ERROR_CODES.PLUGIN_UNAVAILABLE, `未注册插件 ${pluginId}`);
  if (manifest.enabled === false) {
    return makeError(ERROR_CODES.PLUGIN_UNAVAILABLE, `插件已停用：${pluginId}`, {
      recoverHint: '仍可查看已交成果与问答，不能启动新实验',
    });
  }
  return ok({ manifest: clone(manifest) });
}

export function saveTemplateDraft(lab, draft, { courseId, lessonId } = {}) {
  const id = draft.templateId;
  const key = `${courseId || 'course'}::${lessonId || 'lesson'}::${id}`;
  lab.templateDrafts[key] = {
    ...clone(draft),
    courseId,
    lessonId,
    updatedAt: now(),
  };
  if (draft.assets) {
    for (const [assetId, asset] of Object.entries(draft.assets)) {
      lab.assets[assetId] = clone(asset);
    }
  }
  return ok({ draftKey: key, draft: clone(lab.templateDrafts[key]) });
}

export function publishTemplate(lab, { courseId, lessonId, templateId, requestId, preparation }) {
  const draftKey = `${courseId}::${lessonId}::${templateId}`;
  const draft = lab.templateDrafts[draftKey];
  if (!draft) return makeError(ERROR_CODES.INPUT_INVALID, '找不到任务草稿');

  const plugin = lab.plugins[draft.plugin.id];
  if (!plugin || plugin.enabled === false) {
    return makeError(ERROR_CODES.PLUGIN_UNAVAILABLE, '插件不可用，不能发布');
  }

  const check = validateAssignment(plugin, draft);
  if (!check.ok) return check;

  // 完整行为指纹：草稿内容 + 准备稿，不能只 draftKey
  const payload = {
    draftKey,
    draft: {
      title: draft.title,
      brief: draft.brief,
      inputBindings: draft.inputBindings,
      submissionRequirements: draft.submissionRequirements,
      extension: draft.extension,
      assets: draft.assets,
      plugin: draft.plugin,
    },
    preparation: preparation || null,
  };

  const run = () => {
    const prevVersions = Object.values(lab.templates).filter(
      (t) => t.templateId === templateId && t.courseId === courseId && t.lessonId === lessonId,
    );
    const templateVersion = prevVersions.reduce((m, t) => Math.max(m, t.templateVersion), 0) + 1;
    const frozen = {
      protocolVersion: PROTOCOL_VERSION,
      templateId,
      templateVersion,
      courseId,
      lessonId,
      plugin: clone(draft.plugin),
      title: draft.title,
      brief: draft.brief,
      inputBindings: clone(draft.inputBindings || []),
      submissionRequirements: clone(draft.submissionRequirements || []),
      preparation: preparation ? clone(preparation) : null,
      extension: clone(draft.extension || {}),
      assetRefs: Object.keys(draft.assets || {}),
      publishedAt: now(),
      immutable: true,
    };
    const id = `${templateId}@${templateVersion}::${courseId}::${lessonId}`;
    lab.templates[id] = frozen;
    return ok({ template: clone(frozen), templateKey: id });
  };

  if (requestId) return rememberIdempotent(lab, `publishTemplate::${draftKey}`, requestId, payload, run);
  return run();
}

export function listTemplates(lab, { courseId, lessonId } = {}) {
  return Object.values(lab.templates)
    .filter((t) => (!courseId || t.courseId === courseId) && (!lessonId || t.lessonId === lessonId))
    .map((t) => clone(t));
}

export function getTemplate(lab, templateKey) {
  const t = lab.templates[templateKey];
  return t ? clone(t) : null;
}

export function getTemplateByVersion(lab, { courseId, lessonId, templateId, templateVersion }) {
  const id = `${templateId}@${templateVersion}::${courseId}::${lessonId}`;
  return getTemplate(lab, id);
}

/** 从课程发布快照解析插件模板（唯一启动依据） */
export function resolveTemplateFromPublication(lab, publication, pluginId) {
  if (!publication) return null;
  const snap = publication.labExerciseSnapshot || [];
  const entries = snap
    .filter((e) => e.pluginId === pluginId)
    .sort((a, b) => (b.templateVersion || 0) - (a.templateVersion || 0));
  const entry = entries[0];
  if (!entry) return null;
  return getTemplateByVersion(lab, {
    courseId: entry.courseId,
    lessonId: entry.lessonId,
    templateId: entry.templateId,
    templateVersion: entry.templateVersion,
  });
}

function policyFor(lab, ctx) {
  const key = policyKey(ctx);
  return lab.activityPolicy[key] || { running: true, submitting: true, pluginEnabled: true };
}

export function setActivityPolicy(lab, ctx, patch) {
  const key = policyKey(ctx);
  lab.activityPolicy[key] = { ...policyFor(lab, ctx), ...patch };
  return ok({ policy: clone(lab.activityPolicy[key]), key });
}

function findActiveAttemptId(lab, aKey) {
  return lab.activeAttempts[aKey] || null;
}

function setActiveAttempt(lab, aKey, attemptId) {
  lab.activeAttempts[aKey] = attemptId;
}

/**
 * 启动或恢复：恢复当前有效 attempt；explicitNew 新建并成为当前。
 * 必须提供已发布 templateVersion；teacher_preview 不可提交。
 */
export function initializeOrResume(lab, launch, { requestId, explicitNew = false } = {}) {
  const pluginId = launch.plugin?.id || launch.pluginId;
  const plugin = lab.plugins[pluginId];
  if (!plugin || plugin.enabled === false) {
    return makeError(ERROR_CODES.PLUGIN_UNAVAILABLE, '插件不可用');
  }
  if (launch.templateId == null || launch.templateVersion == null) {
    return makeError(ERROR_CODES.INPUT_INVALID, '启动必须指定已发布模板 ID 与版本');
  }
  const template = getTemplateByVersion(lab, {
    courseId: launch.courseId,
    lessonId: launch.lessonId,
    templateId: launch.templateId,
    templateVersion: launch.templateVersion,
  });
  if (!template) {
    return makeError(ERROR_CODES.INPUT_INVALID, '找不到已发布模板版本，拒绝启动', {
      location: 'templateVersion',
      extra: {
        templateId: launch.templateId,
        templateVersion: launch.templateVersion,
      },
    });
  }
  if (template.plugin?.id && pluginId && template.plugin.id !== pluginId) {
    return makeError(ERROR_CODES.CAPABILITY_MISMATCH, '启动插件与已发布模板插件不一致', {
      location: 'plugin',
      extra: { templatePlugin: template.plugin.id, launchPlugin: pluginId },
    });
  }

  const policy = policyFor(lab, launch);
  if (policy.pluginEnabled === false || plugin.enabled === false) {
    return makeError(ERROR_CODES.PLUGIN_UNAVAILABLE, '插件已停用');
  }
  if (!policy.running && launch.mode !== MODES.TEACHER_OBSERVE) {
    return makeError(ERROR_CODES.ACTIVITY_CLOSED, '当前课堂不允许运行实验', {
      recoverHint: '仍可阅读材料与已有成果',
    });
  }

  const owner = launch.owner || { type: 'user', id: launch.actorId };
  const mode = launch.mode || MODES.STUDENT_PRACTICE;
  const aKey = attemptKey({
    courseId: launch.courseId,
    lessonId: launch.lessonId,
    pluginId,
    templateId: launch.templateId,
    templateVersion: launch.templateVersion,
    ownerType: owner.type,
    ownerId: owner.id,
    sessionId: launch.sessionId,
    mode,
  });

  const payload = {
    aKey,
    explicitNew,
    mode,
    templateId: launch.templateId,
    templateVersion: launch.templateVersion,
    publicationId: launch.publicationId || null,
    initialProjectFingerprint: hashPayload(launch.initialProject || {}),
  };

  const run = () => {
    const currentId = findActiveAttemptId(lab, aKey);
    if (currentId && !explicitNew) {
      const attempt = lab.attempts[currentId];
      const workspace = lab.workspaces[attempt.workspaceId];
      return ok({
        launch: buildLaunch(attempt, launch),
        attempt: clone(attempt),
        workspace: clone(workspace),
        importLog: clone(attempt.importLog || []),
        resumed: true,
      });
    }

    if (explicitNew && currentId) {
      lab.attempts[currentId].status = 'archived';
    }

    const attemptId = `attempt-${lab.nextSeq++}`;
    const workspaceId = `ws-${lab.nextSeq++}`;
    const importLog = [];
    const bindings = clone(launch.inputBindings || template.inputBindings || []);
    const seenAssets = new Set();
    for (const b of bindings) {
      const assetKey = `${b.assetRef?.assetId}@${b.assetRef?.version}`;
      if (seenAssets.has(assetKey)) {
        importLog.push({ slotId: b.slotId, assetKey, status: 'skipped_duplicate' });
        continue;
      }
      seenAssets.add(assetKey);
      importLog.push({ slotId: b.slotId, assetKey, status: 'imported', at: now() });
    }

    const attempt = {
      attemptId,
      ownerKey: aKey,
      归属键: aKey,
      courseId: launch.courseId,
      lessonId: launch.lessonId,
      sessionId: launch.sessionId || null,
      publicationId: launch.publicationId || null,
      templateId: launch.templateId,
      templateVersion: launch.templateVersion,
      pluginId,
      owner: clone(owner),
      mode,
      status: 'active',
      workspaceId,
      importLog: clone(importLog),
      createdAt: now(),
      teacherPreview: mode === MODES.TEACHER_PREVIEW,
    };
    const workspace = {
      attemptId,
      workspaceId,
      templateId: launch.templateId,
      templateVersion: launch.templateVersion,
      pluginId,
      projectFormatVersion: plugin.projectFormatVersion,
      revision: 1,
      savedAt: now(),
      syncStatus: 'clean',
      owner: clone(owner),
      project: clone(launch.initialProject || { objects: [], meta: {} }),
      offline: false,
      conflictCopy: null,
    };
    lab.attempts[attemptId] = attempt;
    lab.workspaces[workspaceId] = workspace;
    setActiveAttempt(lab, aKey, attemptId);
    pushEvent(lab, attemptId, 'workspace.saved', { revision: 1 });
    return ok({
      launch: buildLaunch(attempt, launch),
      attempt: clone(attempt),
      workspace: clone(workspace),
      importLog: clone(importLog),
      resumed: false,
    });
  };

  if (requestId) return rememberIdempotent(lab, `init::${aKey}`, requestId, payload, run);
  return run();
}

function buildLaunch(attempt, launch) {
  return {
    protocolVersion: PROTOCOL_VERSION,
    mode: launch.mode || attempt.mode,
    courseId: attempt.courseId,
    lessonId: attempt.lessonId,
    sessionId: attempt.sessionId,
    publicationId: attempt.publicationId,
    templateId: attempt.templateId,
    templateVersion: attempt.templateVersion,
    attemptId: attempt.attemptId,
    actorId: launch.actorId,
    plugin: { id: attempt.pluginId, version: launch.plugin?.version },
    permissions: launch.permissions || defaultPermissions(launch.mode || attempt.mode),
  };
}

function defaultPermissions(mode) {
  if (mode === MODES.TEACHER_OBSERVE || mode === MODES.TEACHER_REVIEW) {
    return { read: true, write: false, run: false, submit: false, observe: true };
  }
  if (mode === MODES.TEACHER_PREVIEW) {
    return { read: true, write: true, run: true, submit: false, observe: false, preview: true };
  }
  return { read: true, write: true, run: true, submit: true, observe: false };
}

function assertAttemptWritable(attempt, action = 'write') {
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  if (attempt.mode === MODES.TEACHER_OBSERVE || attempt.mode === MODES.TEACHER_REVIEW) {
    return makeError(ERROR_CODES.PERMISSION_DENIED, `观察／评阅模式不能${action === 'run' ? '运行专业操作' : '修改学生作品'}`, {
      location: 'mode',
      extra: { mode: attempt.mode },
    });
  }
  return null;
}

export function saveWorkspace(lab, { attemptId, baseRevision, project, requestId, offline = false }) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const denied = assertAttemptWritable(attempt, 'write');
  if (denied) return denied;
  const ws = lab.workspaces[attempt.workspaceId];
  if (!ws) return makeError(ERROR_CODES.INPUT_INVALID, '未知工作区');

  // 完整指纹含 offline；同键 offline 变化必须冲突
  const payload = { baseRevision, project, offline: Boolean(offline) };
  const run = () => {
    if (offline) {
      ws.offline = true;
      ws.syncStatus = 'offline';
      ws.localProject = clone(project);
      return ok({ workspace: clone(ws), saved: false, offline: true });
    }
    if (baseRevision != null && baseRevision !== ws.revision) {
      ws.conflictCopy = {
        at: now(),
        baseRevision,
        project: clone(project),
        note: '保存冲突：已保留本地恢复副本，未覆盖服务器版本',
      };
      ws.syncStatus = 'conflict';
      return makeError(ERROR_CODES.REVISION_CONFLICT, 'baseRevision 冲突，已保留编辑恢复副本', {
        extra: { serverRevision: ws.revision, conflictCopy: clone(ws.conflictCopy) },
        recoverHint: '选择合并或另存，禁止静默覆盖',
      });
    }
    // 保存不重标历史媒体的 sourceRevision
    const nextProject = clone(project);
    if (Array.isArray(nextProject.results) && Array.isArray(ws.project?.results)) {
      for (const item of nextProject.results) {
        const prev = ws.project.results.find((r) => r.slotId === item.slotId);
        if (!prev?.assets || !item.assets) continue;
        for (const asset of item.assets) {
          const old = prev.assets.find((a) => a.id === asset.id);
          if (old && old.sourceRevision != null) asset.sourceRevision = old.sourceRevision;
        }
      }
    }
    ws.revision += 1;
    ws.project = nextProject;
    ws.savedAt = now();
    ws.syncStatus = 'clean';
    ws.offline = false;
    pushEvent(lab, attemptId, 'workspace.saved', { revision: ws.revision });
    return ok({ workspace: clone(ws), revision: ws.revision });
  };

  if (requestId) return rememberIdempotent(lab, `save::${attemptId}`, requestId, payload, run);
  return run();
}

export function observeAttempt(lab, { attemptId, observerId, cursor }) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const ws = lab.workspaces[attempt.workspaceId];
  if (cursor) {
    lab.observerCursors[`${attemptId}::${observerId}`] = {
      ...clone(cursor),
      observerId,
      at: now(),
    };
  }
  const observerCursor = lab.observerCursors[`${attemptId}::${observerId}`] || null;
  const snapshot = {
    attemptId,
    stage: ws.project?.currentStage || 'work',
    objectRef: observerCursor?.objectId || ws.project?.selectedObjectId || null,
    revision: ws.revision,
    syncedAt: ws.savedAt,
    online: !ws.offline,
    syncStatus: ws.syncStatus,
    readonlyView: {
      project: clone(ws.project),
      note: '只读观察：不移动学生页面、不改作品、不触发生成',
    },
    studentSelection: ws.project?.selectedObjectId || null,
    observerCursor: clone(observerCursor),
  };
  return ok({ snapshot, attempt: clone(attempt) });
}

export function createQuestion(lab, { attemptId, askerId, body, anchor, requestId }) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const payload = { attemptId, askerId, body, anchor };
  const run = () => {
    const threadId = `q-${lab.nextSeq++}`;
    const thread = {
      threadId,
      attemptId,
      courseId: attempt.courseId,
      lessonId: attempt.lessonId,
      askerId,
      anchor: clone(anchor || { attemptId, stage: 'work', objectType: 'task', objectId: 'root', revision: null }),
      status: 'open',
      messages: [
        { messageId: `qm-${lab.nextSeq++}`, speakerId: askerId, body, at: now() },
      ],
      createdAt: now(),
    };
    lab.questions[threadId] = thread;
    pushEvent(lab, attemptId, 'question.created', { threadId });
    return ok({ thread: clone(thread) });
  };
  if (requestId) return rememberIdempotent(lab, `question::${attemptId}`, requestId, payload, run);
  return run();
}

export function replyQuestion(lab, { threadId, speakerId, body, requestId }) {
  const thread = lab.questions[threadId];
  if (!thread) return makeError(ERROR_CODES.INPUT_INVALID, '未知问答线程');
  const payload = { threadId, speakerId, body };
  const run = () => {
    thread.messages.push({
      messageId: `qm-${lab.nextSeq++}`,
      speakerId,
      body,
      at: now(),
    });
    thread.status = 'answered';
    return ok({ thread: clone(thread) });
  };
  if (requestId) return rememberIdempotent(lab, `reply::${threadId}`, requestId, payload, run);
  return run();
}

export function recordGuidance(lab, {
  attemptId, teacherId, kind, body, anchor, snapshot, requestId, bindSubmissionId = null,
}) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const ws = lab.workspaces[attempt.workspaceId];
  const payload = {
    attemptId,
    teacherId,
    kind,
    body,
    anchor,
    bindSubmissionId,
    snapshot: snapshot
      ? { revision: snapshot.revision, project: snapshot.project }
      : null,
  };
  const run = () => {
    const guidanceId = `g-${lab.nextSeq++}`;
    const snapshotId = `snap-${lab.nextSeq++}`;
    let frozenSnap;
    if (bindSubmissionId) {
      const sub = lab.submissions[bindSubmissionId];
      if (!sub || sub.attemptId !== attemptId) {
        return makeError(ERROR_CODES.INPUT_INVALID, '评价绑定的提交版本不存在');
      }
      const manifest = lab.manifests[sub.manifestId];
      frozenSnap = {
        snapshotId,
        attemptId,
        revision: manifest?.revision ?? null,
        submissionId: bindSubmissionId,
        submissionVersion: sub.version,
        project: clone(manifest || { items: [] }),
        at: now(),
        immutable: true,
        bindKind: 'submission',
      };
    } else {
      frozenSnap = {
        snapshotId,
        attemptId,
        revision: snapshot?.revision ?? ws.revision,
        project: clone(snapshot?.project ?? ws.project),
        at: now(),
        immutable: true,
        bindKind: 'draft',
      };
    }
    const record = {
      guidanceId,
      attemptId,
      courseId: attempt.courseId,
      lessonId: attempt.lessonId,
      teacherId,
      kind: kind || 'feedback',
      body,
      anchor: clone(anchor || {
        attemptId,
        stage: 'work',
        objectType: 'task',
        objectId: 'root',
        revision: frozenSnap.revision,
      }),
      snapshotId,
      bindSubmissionId: bindSubmissionId || null,
      status: kind === 'revision' ? 'pending_student' : 'recorded',
      studentResponse: null,
      createdAt: now(),
    };
    lab.guidance[guidanceId] = record;
    lab.manifests[`snap:${snapshotId}`] = frozenSnap;
    pushEvent(lab, attemptId, 'feedback.created', { guidanceId });
    return ok({ guidance: clone(record), snapshot: clone(frozenSnap) });
  };
  if (requestId) return rememberIdempotent(lab, `guidance::${attemptId}`, requestId, payload, run);
  return run();
}

export function respondGuidance(lab, { guidanceId, studentId, body }) {
  const g = lab.guidance[guidanceId];
  if (!g) return makeError(ERROR_CODES.INPUT_INVALID, '未知指导记录');
  g.studentResponse = { studentId, body, at: now() };
  g.status = 'pending_review';
  return ok({ guidance: clone(g) });
}

export function reviewGuidance(lab, { guidanceId, teacherId, accept }) {
  const g = lab.guidance[guidanceId];
  if (!g) return makeError(ERROR_CODES.INPUT_INVALID, '未知指导记录');
  if (accept) {
    g.status = 'resolved';
    g.resolvedAt = now();
    g.resolvedBy = teacherId;
  } else {
    g.status = 'pending_student';
  }
  return ok({ guidance: clone(g) });
}

export function prepareResults(lab, { attemptId, selectedSlots, requirements }) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const ws = lab.workspaces[attempt.workspaceId];
  if (ws.syncStatus === 'dirty' || ws.syncStatus === 'conflict' || ws.syncStatus === 'offline') {
    return makeError(ERROR_CODES.INPUT_INVALID, '工作区未保存或存在冲突，不能固定成果', {
      recoverHint: '先成功保存为 clean 再固定清单',
      extra: { syncStatus: ws.syncStatus },
    });
  }
  const template = getTemplateByVersion(lab, {
    courseId: attempt.courseId,
    lessonId: attempt.lessonId,
    templateId: attempt.templateId,
    templateVersion: attempt.templateVersion,
  });
  if (!template) {
    return makeError(ERROR_CODES.INPUT_INVALID, '找不到 attempt 固定模板版本');
  }
  const reqs = requirements || template.submissionRequirements;
  if (!Array.isArray(reqs)) {
    return makeError(ERROR_CODES.INPUT_INVALID, '权威模板缺少成果要求');
  }

  const items = [];
  const project = ws.project || {};
  for (const slotId of selectedSlots || []) {
    const fromProject = (project.results || []).find((r) => r.slotId === slotId);
    if (!fromProject) {
      items.push({ slotId, invalid: true, reason: 'missing' });
      continue;
    }
    // 不强制改 stored；原样深拷贝，缺省保持缺失
    items.push({
      ...clone(fromProject),
      sourceRevision: fromProject.sourceRevision ?? fromProject.fixedRevision ?? null,
      fixedRevision: ws.revision,
    });
  }
  const manifestId = `rm-${lab.nextSeq++}`;
  const manifest = {
    manifestId,
    attemptId,
    revision: ws.revision,
    templateId: attempt.templateId,
    templateVersion: attempt.templateVersion,
    items,
    preparedAt: now(),
  };
  const check = validateResultManifest(manifest, reqs);
  lab.manifests[manifestId] = clone(manifest);
  if (!check.ok) return check;
  pushEvent(lab, attemptId, 'results.ready', { manifestId });
  return ok({ manifest: clone(manifest) });
}

export function submitResults(lab, {
  attemptId, manifestId, requestId, actorId, forceIngestionFail = false,
}) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  if (attempt.teacherPreview || attempt.mode === MODES.TEACHER_PREVIEW) {
    return makeError(ERROR_CODES.PERMISSION_DENIED, '教师预览模式不能提交');
  }
  if (attempt.mode === MODES.TEACHER_OBSERVE || attempt.mode === MODES.TEACHER_REVIEW) {
    return makeError(ERROR_CODES.PERMISSION_DENIED, '只读／审阅模式不能提交');
  }
  const policy = policyFor(lab, attempt);
  if (!policy.submitting) {
    return makeError(ERROR_CODES.ACTIVITY_CLOSED, '当前课堂不允许提交', {
      recoverHint: '成果与问答保留，待开放后再提交',
    });
  }
  const manifest = lab.manifests[manifestId];
  if (!manifest || manifest.attemptId !== attemptId) {
    return makeError(ERROR_CODES.INPUT_INVALID, '成果清单无效');
  }

  const template = getTemplateByVersion(lab, {
    courseId: attempt.courseId,
    lessonId: attempt.lessonId,
    templateId: attempt.templateId,
    templateVersion: attempt.templateVersion,
  });
  if (!template) {
    return makeError(ERROR_CODES.INPUT_INVALID, '找不到 attempt 固定模板，拒绝提交');
  }
  const requirements = template.submissionRequirements;
  if (!Array.isArray(requirements)) {
    return makeError(ERROR_CODES.INPUT_INVALID, '权威模板缺少成果要求，拒绝提交');
  }
  const check = validateResultManifest(manifest, requirements, { ingestionOk: !forceIngestionFail });
  if (!check.ok) return check;

  const payload = { attemptId, manifestId, templateVersion: attempt.templateVersion };
  const run = () => {
    const prev = Object.values(lab.submissions).filter((s) => s.attemptId === attemptId);
    const version = prev.reduce((m, s) => Math.max(m, s.version), 0) + 1;
    // 旧提交不可原地改：替换为新对象
    for (const s of prev) {
      lab.submissions[s.submissionId] = { ...clone(s), isLatest: false };
    }
    const submissionId = `sub-${lab.nextSeq++}`;
    const submission = {
      submissionId,
      version,
      attemptId,
      manifestId,
      templateId: attempt.templateId,
      templateVersion: attempt.templateVersion,
      courseId: attempt.courseId,
      lessonId: attempt.lessonId,
      actorId,
      status: 'accepted',
      acceptedAt: now(),
      isLatest: true,
      receipt: {
        serverTime: now(),
        note: '本地模拟宿主回执（非真实服务端签名）',
      },
      immutable: true,
    };
    lab.submissions[submissionId] = submission;
    pushEvent(lab, attemptId, 'submission.accepted', { submissionId, version });
    return ok({ submission: clone(submission) });
  };

  if (requestId) return rememberIdempotent(lab, `submit::${attemptId}`, requestId, payload, run);
  return run();
}

export function getSubmission(lab, { submissionId, requestId, attemptId }) {
  if (submissionId && lab.submissions[submissionId]) {
    return ok({ submission: clone(lab.submissions[submissionId]) });
  }
  if (requestId && attemptId) {
    const key = `submit::${attemptId}::${requestId}`;
    const hit = lab.idempotency[key];
    if (hit?.result?.ok) return ok({ submission: clone(hit.result.data.submission), fromRequestKey: true });
    if (hit && !hit.result?.ok) return clone(hit.result);
  }
  return makeError(ERROR_CODES.UNKNOWN_TASK, '未找到提交，请先查询再决定是否新建', {
    retryable: true,
    recoverHint: '禁止无脑重复提交',
  });
}

/**
 * 统一适配器与宿主操作结果：执行状态／可恢复媒体／费用分列。
 * 兼容 simulateGenerate 的 history.status／billing／mediaRecoverable。
 */
export function normalizeOperationResult(adapterResult) {
  const data = adapterResult?.data || {};
  const history = data.history;
  const status = history?.status || data.status || (adapterResult?.ok ? 'succeeded' : 'failed');
  let billing = data.billing;
  if (billing == null && history?.billing != null) billing = history.billing;
  if (typeof billing === 'string') billing = { state: billing };
  if (!billing || typeof billing !== 'object') billing = { state: status === 'failed' ? 'unknown' : 'simulated' };
  const mediaAvailable = data.media?.available
    || history?.media
    || history?.mediaRecoverable
    || [];
  return {
    status,
    execution: { state: status },
    billing: clone(billing),
    media: { available: clone(mediaAvailable) },
    history: history ? clone(history) : undefined,
    adapter: clone(data),
  };
}

/**
 * 专业运行入口：检查课堂策略／插件／模式／配额后再执行。
 * factory 返回 { ok, data?, error? }；失败不改作品（除非适配器约定保留历史媒体）。
 */
export function runGuardedOperation(lab, {
  attemptId, type, requestId, payload, quotaOk = true, factory, keepProjectOnSoftFail = false,
}) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const denied = assertAttemptWritable(attempt, 'run');
  if (denied) return denied;
  const plugin = lab.plugins[attempt.pluginId];
  if (!plugin || plugin.enabled === false) {
    return makeError(ERROR_CODES.PLUGIN_UNAVAILABLE, '插件不可用');
  }
  const policy = policyFor(lab, attempt);
  if (!policy.running || policy.pluginEnabled === false) {
    return makeError(ERROR_CODES.ACTIVITY_CLOSED, '当前课堂不允许运行实验');
  }
  if (!quotaOk) {
    return makeError(ERROR_CODES.QUOTA_EXCEEDED, '模拟配额不足，不改用其他账户', {
      recoverHint: '保留学习、已有成果与允许的提交',
    });
  }
  const body = { type, payload };
  const run = () => {
    const before = clone(lab.workspaces[attempt.workspaceId]?.project);
    const result = typeof factory === 'function' ? factory() : factory;
    if (!result?.ok) {
      lab.workspaces[attempt.workspaceId].project = before;
      return result || makeError(ERROR_CODES.INPUT_INVALID, '专业操作失败');
    }
    const normalized = normalizeOperationResult(result);
    // 硬失败且无保留媒体约定时回滚；软失败（failed+可恢复媒体）保留适配器写入的历史
    if (normalized.status === 'failed' && !(normalized.media.available?.length) && !keepProjectOnSoftFail) {
      lab.workspaces[attempt.workspaceId].project = before;
    }
    const operationId = `op-${lab.nextSeq++}`;
    const op = {
      operationId,
      attemptId,
      type,
      status: normalized.status,
      createdAt: now(),
      billing: normalized.billing,
      execution: normalized.execution,
      media: normalized.media,
      history: normalized.history,
      result: normalized.adapter,
    };
    lab.operations[operationId] = op;
    return ok({ operation: clone(op), ...normalized });
  };
  if (requestId) return rememberIdempotent(lab, `op::${attemptId}::${type}`, requestId, body, run);
  return run();
}

export function startOperation(lab, {
  attemptId, type, requestId, payload, quotaOk = true, succeed = true, failWithMedia = false,
}) {
  return runGuardedOperation(lab, {
    attemptId,
    type,
    requestId,
    payload,
    quotaOk,
    factory: () => {
      if (failWithMedia) {
        return ok({
          status: 'failed',
          billing: { state: 'unknown' },
          media: {
            available: [{
              id: 'hist-media-1',
              label: '历史媒体可恢复（演示）',
              sourceRevision: payload?.baseRevision || 1,
            }],
          },
          error: { code: 'TASK_FAILED', message: '任务报错但历史媒体可恢复；恢复不再次执行' },
        });
      }
      if (!succeed) {
        return makeError(ERROR_CODES.INPUT_INVALID, '模拟运行失败');
      }
      return ok({
        status: 'succeeded',
        billing: { state: 'settled', amountSimulated: 0, note: '费用仅模拟，不纳入原站点预算' },
        media: {
          available: [{
            id: `media-${type}`,
            label: '模拟生成结果（非真实视频／账单）',
            demo: true,
          }],
        },
        result: { demo: true, note: '本地模拟生成，未调用真实模型' },
      });
    },
  });
}

export function getOperation(lab, operationId) {
  const op = lab.operations[operationId];
  if (!op) return makeError(ERROR_CODES.UNKNOWN_TASK, '未知专业任务，请先查询', { retryable: true });
  return ok({ operation: clone(op) });
}

export function listAttempts(lab, filter = {}) {
  return Object.values(lab.attempts).filter((a) => {
    if (filter.courseId && a.courseId !== filter.courseId) return false;
    if (filter.lessonId && a.lessonId !== filter.lessonId) return false;
    if (filter.templateId && a.templateId !== filter.templateId) return false;
    if (filter.templateVersion != null && a.templateVersion !== filter.templateVersion) return false;
    if (filter.pluginId && a.pluginId !== filter.pluginId) return false;
    if (filter.ownerId && a.owner?.id !== filter.ownerId) return false;
    if (filter.sessionId && a.sessionId !== filter.sessionId) return false;
    if (filter.mode && a.mode !== filter.mode) return false;
    if (filter.excludePreview && a.teacherPreview) return false;
    if (filter.activeOnly && a.status !== 'active') return false;
    return true;
  }).map((a) => clone(a));
}

/** 按完整选择键精确查找当前有效 attempt */
export function findAttemptBySelection(lab, sel) {
  const aKey = attemptKey({
    courseId: sel.courseId,
    lessonId: sel.lessonId,
    pluginId: sel.pluginId,
    templateId: sel.templateId,
    templateVersion: sel.templateVersion,
    ownerType: sel.ownerType || 'user',
    ownerId: sel.ownerId || sel.studentId,
    sessionId: sel.sessionId,
    mode: sel.mode || MODES.STUDENT_PRACTICE,
  });
  const id = lab.activeAttempts[aKey];
  if (!id) return null;
  const attempt = lab.attempts[id];
  if (!attempt || attempt.status === 'archived') return null;
  return clone(attempt);
}

export function listQuestions(lab, { attemptId, courseId, lessonId } = {}) {
  return Object.values(lab.questions).filter((q) => {
    if (attemptId && q.attemptId !== attemptId) return false;
    if (courseId && q.courseId !== courseId) return false;
    if (lessonId && q.lessonId !== lessonId) return false;
    return true;
  }).map((q) => clone(q));
}

export function listGuidance(lab, { attemptId } = {}) {
  return Object.values(lab.guidance)
    .filter((g) => !attemptId || g.attemptId === attemptId)
    .map((g) => clone(g));
}

export function listSubmissions(lab, { attemptId } = {}) {
  return Object.values(lab.submissions)
    .filter((s) => !attemptId || s.attemptId === attemptId)
    .map((s) => clone(s));
}

export function projectStudentLaunchPackage(template, { includeTeacherPrivate = false } = {}) {
  const pack = {
    protocolVersion: PROTOCOL_VERSION,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: clone(template.plugin),
    title: template.title,
    brief: template.brief,
    inputBindings: clone(template.inputBindings || []),
    submissionRequirements: clone(template.submissionRequirements || []),
    preparation: template.extension?.preparationMode === 'student_practice'
      ? null
      : clone(template.preparation),
    extension: {
      schema: template.extension?.schema,
      preparationMode: template.extension?.preparationMode,
      editable: clone(template.extension?.editable || []),
      variables: clone(template.extension?.variables || undefined),
    },
    assetIds: [...(template.assetRefs || [])],
  };
  if (!includeTeacherPrivate) {
    delete pack.teacherKey;
    delete pack.privateAnswer;
  }
  return pack;
}

export function exportReadable(lab, attemptId) {
  const attempt = lab.attempts[attemptId];
  if (!attempt) return makeError(ERROR_CODES.INPUT_INVALID, '未知 attempt');
  const ws = lab.workspaces[attempt.workspaceId];
  return ok({
    format: 'miframe.lab.export.v1',
    exportedAt: now(),
    attempt: clone(attempt),
    workspaceRevision: ws.revision,
    project: clone(ws.project),
    questions: listQuestions(lab, { attemptId }),
    guidance: listGuidance(lab, { attemptId }),
    submissions: listSubmissions(lab, { attemptId }),
    note: '可读 JSON 导出（本地演示）',
  });
}

export {
  pushEvent,
  emptyLab,
};
