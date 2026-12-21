import {
  PROTOCOL_VERSION,
  ERROR_CODES,
  CORE_CAPABILITIES,
  RESULT_KINDS,
  makeError,
  ok,
} from './contract.js';

function missingFields(obj, fields) {
  return fields.filter((f) => obj?.[f] == null);
}

export function validateManifest(manifest) {
  const required = [
    'pluginId', 'name', 'pluginVersion', 'protocolRange', 'projectFormatVersion',
    'capabilities', 'inputSlots', 'outputKinds', 'entrypoints',
  ];
  const miss = missingFields(manifest, required);
  if (miss.length) {
    return makeError(ERROR_CODES.INPUT_INVALID, `插件清单缺少字段：${miss.join(', ')}`, {
      location: 'PluginManifest',
      extra: { miss },
    });
  }
  const range = manifest.protocolRange || [];
  if (!range.includes(PROTOCOL_VERSION)) {
    return makeError(ERROR_CODES.VERSION_UNSUPPORTED, `插件不支持协议 ${PROTOCOL_VERSION}`, {
      location: 'protocolRange',
      extra: { range },
    });
  }
  const caps = new Set(manifest.capabilities || []);
  const missingCaps = CORE_CAPABILITIES.filter((c) => !caps.has(c));
  if (missingCaps.length) {
    return makeError(ERROR_CODES.CAPABILITY_MISMATCH, `缺少核心能力：${missingCaps.join(', ')}`, {
      location: 'capabilities',
      extra: { missingCaps },
    });
  }
  for (const kind of manifest.outputKinds || []) {
    const base = String(kind).split('.')[0];
    if (!RESULT_KINDS.includes(kind) && !RESULT_KINDS.includes(base) && !String(kind).includes('.')) {
      return makeError(ERROR_CODES.INPUT_INVALID, `未知成果种类 ${kind}`, { location: 'outputKinds' });
    }
  }
  return ok({ manifest });
}

/**
 * 发布前能力校验：必交项必须被插件 outputKinds／专业 schema 支持；
 * 必需输入槽须有实际绑定。schema 缺失时不得用「无 schema」兜底放过不支持 kind。
 */
export function validateAssignment(manifest, draft) {
  const mCheck = validateManifest(manifest);
  if (!mCheck.ok) return mCheck;

  const issues = [];
  const output = new Set(manifest.outputKinds || []);
  const slots = new Map((manifest.inputSlots || []).map((s) => [s.slotId, s]));
  const bindings = draft.inputBindings || [];

  for (const slot of manifest.inputSlots || []) {
    if (!slot.required) continue;
    const bound = bindings.some((b) => b.slotId === slot.slotId && b.assetRef?.assetId);
    if (!bound) {
      issues.push({
        level: 'blocker',
        code: ERROR_CODES.INPUT_INVALID,
        message: `缺少必需输入槽绑定：${slot.slotId}`,
        location: slot.slotId,
      });
    }
  }

  for (const binding of bindings) {
    if (!slots.has(binding.slotId)) {
      issues.push({
        level: 'blocker',
        code: ERROR_CODES.INPUT_INVALID,
        message: `未知输入槽 ${binding.slotId}`,
        location: binding.slotId,
      });
      continue;
    }
    if (binding.assetRef && binding.assetRef.missing) {
      issues.push({
        level: 'blocker',
        code: ERROR_CODES.ASSET_UNAVAILABLE,
        message: `素材不可用：${binding.slotId}`,
        location: binding.slotId,
      });
    }
  }

  for (const req of draft.submissionRequirements || []) {
    if (!req.required) continue;
    if (!req.kind) {
      issues.push({
        level: 'blocker',
        code: ERROR_CODES.INPUT_INVALID,
        message: `必交成果缺少 kind：${req.slotId}`,
        location: req.slotId,
      });
      continue;
    }
    const kindSupported = output.has(req.kind);
    if (!kindSupported) {
      issues.push({
        level: 'blocker',
        code: ERROR_CODES.CAPABILITY_MISMATCH,
        message: `插件 ${manifest.pluginId} 不支持必交成果 kind「${req.kind}」（槽 ${req.slotId}）`,
        location: req.slotId,
      });
    }
    if (req.schema) {
      const schemaSupported = output.has(req.schema);
      if (!schemaSupported) {
        issues.push({
          level: 'blocker',
          code: ERROR_CODES.CAPABILITY_MISMATCH,
          message: `插件 ${manifest.pluginId} 不支持 schema「${req.schema}」（槽 ${req.slotId}）；同 kind 不能替代错误 schema`,
          location: req.slotId,
        });
      }
    }
    if ((req.kind === 'video' || req.schema?.includes('video'))
      && !output.has('video')
      && ![...output].some((k) => String(k).includes('video'))) {
      issues.push({
        level: 'blocker',
        code: ERROR_CODES.CAPABILITY_MISMATCH,
        message: `插件未声明 video 产出，不能将「${req.slotId}」设为必交视频`,
        location: req.slotId,
      });
    }
  }

  const blockers = issues.filter((i) => i.level === 'blocker');
  const seen = new Set();
  const unique = [];
  for (const issue of blockers) {
    const key = `${issue.code}:${issue.location}:${issue.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(issue);
  }

  if (unique.length) {
    return makeError(ERROR_CODES.CAPABILITY_MISMATCH, '任务配置与插件能力不兼容', {
      extra: { issues: unique },
      location: 'submissionRequirements',
    });
  }
  return ok({ issues, publishable: true });
}

function itemCount(item) {
  if (Array.isArray(item.assets)) return item.assets.filter((a) => a && !a.invalid).length;
  if (Array.isArray(item.data)) return item.data.length;
  if (item.data && typeof item.data === 'object') {
    if (Array.isArray(item.data.rows)) return item.data.rows.length;
    if (Array.isArray(item.data.prompts) || Array.isArray(item.data.items)) {
      return (item.data.prompts || item.data.items).length;
    }
    return Object.keys(item.data).length ? 1 : 0;
  }
  if (typeof item.text === 'string') return item.text.trim() ? 1 : 0;
  if (typeof item.content === 'string') return item.content.trim() ? 1 : 0;
  return item.kind ? 1 : 0;
}

/**
 * kind 与 schema 必须同时满足要求。
 * - req.schema 存在时：item.schema===req.schema，或兼容「专业 schema 用作 kind」；
 *   不得仅因 coarse kind 相同（如同为 structured_data）就放行错误／缺失 schema。
 * - 无 req.schema 时：要求 item.kind===req.kind。
 */
function kindMatches(item, req) {
  if (!item) return false;

  if (req.schema) {
    const schemaMatch = item.schema === req.schema || item.kind === req.schema;
    if (!schemaMatch) return false;
    // 若同时声明了 coarse kind，须与要求一致（schema-as-kind 时 item.kind===req.schema 已过）
    if (item.schema && item.kind && item.kind !== req.schema && item.kind !== req.kind) {
      return false;
    }
    return true;
  }

  return Boolean(item.kind) && item.kind === req.kind;
}

function hasValidContent(item, req) {
  if (item.invalid) return false;
  if (req.kind === 'image' || req.kind === 'video' || req.kind === 'audio') {
    return Array.isArray(item.assets) && item.assets.some((a) => a && (a.id || a.dataUrl || a.label));
  }
  if (req.kind === 'document' || req.kind === 'text') {
    const text = item.text ?? item.content ?? '';
    return String(text).trim().length > 0;
  }
  if (req.kind === 'structured_data' || req.schema) {
    if (Array.isArray(item.data)) return item.data.length > 0;
    if (item.data && typeof item.data === 'object') {
      if (Array.isArray(item.data.rows)) return item.data.rows.length > 0;
      return Object.keys(item.data).length > 0;
    }
    return false;
  }
  return itemCount(item) > 0;
}

/**
 * 按权威模板校验 kind/schema、数量、有效内容、显式 stored。
 * 省略 ingestionStatus 不得放行；不得把未知状态当 stored。
 */
export function validateResultManifest(manifest, requirements, { ingestionOk = true } = {}) {
  if (!Array.isArray(requirements)) {
    return makeError(ERROR_CODES.INPUT_INVALID, '缺少权威模板成果要求，拒绝校验／提交', {
      location: 'submissionRequirements',
    });
  }
  const bySlot = new Map((manifest?.items || []).map((item) => [item.slotId, item]));
  for (const req of requirements) {
    if (!req.required) continue;
    const item = bySlot.get(req.slotId);
    if (!item) {
      return makeError(ERROR_CODES.REQUIRED_RESULT_MISSING, `缺少必交成果：${req.slotId}`, {
        location: req.slotId,
      });
    }
    if (!kindMatches(item, req)) {
      return makeError(ERROR_CODES.INPUT_INVALID, `成果类型不匹配：${req.slotId} 需要 ${req.kind}${req.schema ? `/${req.schema}` : ''}，实际 ${item.kind || '无'}`, {
        location: req.slotId,
      });
    }
    if (!hasValidContent(item, req)) {
      return makeError(ERROR_CODES.INPUT_INVALID, `成果内容无效或为空：${req.slotId}`, {
        location: req.slotId,
      });
    }
    const minCount = req.minCount || 1;
    if (itemCount(item) < minCount) {
      return makeError(ERROR_CODES.REQUIRED_RESULT_MISSING, `成果数量不足：${req.slotId} 需要至少 ${minCount}`, {
        location: req.slotId,
      });
    }
    if (item.ingestionStatus !== 'stored') {
      return makeError(ERROR_CODES.INGESTION_FAILED, `成果未显式入库（stored）：${req.slotId}`, {
        location: req.slotId,
        retryable: true,
        recoverHint: '继续同一成果版本上传，勿标为已提交',
        extra: { ingestionStatus: item.ingestionStatus ?? null },
      });
    }
  }
  if (!ingestionOk) {
    return makeError(ERROR_CODES.INGESTION_FAILED, '模拟入库失败，不能显示已提交', {
      retryable: true,
      recoverHint: '保留已准备清单，稍后重试同一请求键',
    });
  }
  return ok({ manifest });
}

export function assertShape(name, obj, fields) {
  const miss = missingFields(obj, fields);
  if (miss.length) {
    return makeError(ERROR_CODES.INPUT_INVALID, `${name} 缺少：${miss.join(', ')}`, {
      location: name,
      extra: { miss },
    });
  }
  return ok(obj);
}
