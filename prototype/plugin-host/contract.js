/**
 * miframe.lab.v1 — C0 合同常量与纯结构说明（可执行校验见 validate.js）。
 * 专业字段只出现在 extension / detail，不污染共同外壳。
 */

export const PROTOCOL_VERSION = 'miframe.lab.v1';

export const ERROR_CODES = Object.freeze({
  INPUT_INVALID: 'INPUT_INVALID',
  ASSET_UNAVAILABLE: 'ASSET_UNAVAILABLE',
  VERSION_UNSUPPORTED: 'VERSION_UNSUPPORTED',
  REVISION_CONFLICT: 'REVISION_CONFLICT',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  ACTIVITY_CLOSED: 'ACTIVITY_CLOSED',
  REQUIRED_RESULT_MISSING: 'REQUIRED_RESULT_MISSING',
  OPERATION_PENDING: 'OPERATION_PENDING',
  PLUGIN_UNAVAILABLE: 'PLUGIN_UNAVAILABLE',
  QUOTA_EXCEEDED: 'QUOTA_EXCEEDED',
  IDEMPOTENCY_CONFLICT: 'IDEMPOTENCY_CONFLICT',
  CAPABILITY_MISMATCH: 'CAPABILITY_MISMATCH',
  UNKNOWN_TASK: 'UNKNOWN_TASK',
  INGESTION_FAILED: 'INGESTION_FAILED',
});

export const MODES = Object.freeze({
  TEACHER_PREVIEW: 'teacher_preview',
  STUDENT_PRACTICE: 'student_practice',
  TEACHER_OBSERVE: 'teacher_observe',
  TEACHER_REVIEW: 'teacher_review',
});

export const CORE_CAPABILITIES = Object.freeze([
  'configure',
  'validateAssignment',
  'initializeOrResume',
  'saveWorkspace',
  'observe',
  'questionAnchor',
  'prepareResults',
  'submitCoordinate',
]);

export const RESULT_KINDS = Object.freeze([
  'text',
  'structured_data',
  'image',
  'video',
  'audio',
  'document',
  'project',
  'evidence',
]);

/** 共同合同外壳字段（文档用途；运行时由校验函数强制） */
export const CONTRACT_SHAPES = Object.freeze({
  PluginManifest: [
    'pluginId', 'name', 'pluginVersion', 'protocolRange', 'projectFormatVersion',
    'capabilities', 'inputSlots', 'outputKinds', 'entrypoints', 'errorTypes',
  ],
  ExerciseTemplateVersion: [
    'protocolVersion', 'templateId', 'templateVersion', 'plugin',
    'inputBindings', 'submissionRequirements', 'title', 'brief',
  ],
  LaunchContext: [
    'protocolVersion', 'mode', 'courseId', 'lessonId', 'templateId', 'templateVersion',
    'attemptId', 'actorId', 'plugin',
  ],
  AttemptWorkspace: [
    'attemptId', 'workspaceId', 'templateId', 'templateVersion', 'pluginId',
    'projectFormatVersion', 'revision', 'savedAt', 'owner',
  ],
  ObservationSnapshot: [
    'attemptId', 'stage', 'objectRef', 'revision', 'syncedAt', 'online', 'readonlyView',
  ],
  ContextAnchor: [
    'attemptId', 'stage', 'objectType', 'objectId', 'revision',
  ],
  QuestionThread: [
    'threadId', 'attemptId', 'askerId', 'anchor', 'status', 'messages',
  ],
  GuidanceRecord: [
    'guidanceId', 'attemptId', 'kind', 'anchor', 'snapshotId', 'status', 'body',
  ],
  ResultManifest: [
    'manifestId', 'attemptId', 'revision', 'items', 'preparedAt',
  ],
  SubmissionVersion: [
    'submissionId', 'version', 'attemptId', 'manifestId', 'templateVersion',
    'acceptedAt', 'status',
  ],
  InputBinding: [
    'slotId', 'kind', 'purpose', 'assetRef',
  ],
  PreparationPlan: [
    'id', 'version', 'status', 'sourceInputVersions', 'objects', 'method',
  ],
});

export function makeError(code, message, details = {}) {
  return {
    ok: false,
    error: {
      code,
      message,
      retryable: Boolean(details.retryable),
      recoverHint: details.recoverHint || null,
      location: details.location || null,
      details: details.extra || details,
    },
  };
}

export function ok(data) {
  return { ok: true, data };
}

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

export function hashPayload(value) {
  const text = stableStringify(value);
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (`00000000${(h >>> 0).toString(16)}`).slice(-8);
}
