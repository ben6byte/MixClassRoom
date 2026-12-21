/**
 * AI 创作室专业适配（FIX01：缺失素材失败、深复制隔离）。
 */

import { ERROR_CODES, makeError, ok } from '../../plugin-host/contract.js';
import { DEMO_CHARACTER_A, DEMO_CHARACTER_B, DEMO_SCRIPT } from '../../plugin-host/samples.js';

function clone(v) {
  return v == null ? v : structuredClone(v);
}

function splitScriptToShots(scriptText) {
  const lines = String(scriptText || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const shots = [];
  let idx = 1;
  for (const line of lines) {
    if (/^(外景|内景|INT|EXT)/i.test(line) || line.includes('：') || line.length > 8) {
      shots.push({
        shotId: `shot-${String(idx).padStart(2, '0')}`,
        order: idx,
        sourceText: line,
        prompt: `【演示·规则准备】镜头${idx}：${line}`,
        characterIds: [],
        editable: true,
        method: 'rule_split_v1',
        demo: true,
      });
      idx += 1;
    }
  }
  if (!shots.length) {
    shots.push({
      shotId: 'shot-01',
      order: 1,
      sourceText: scriptText || '',
      prompt: '【演示·规则准备】空剧本占位镜头',
      characterIds: [],
      editable: true,
      method: 'rule_split_v1',
      demo: true,
    });
  }
  return shots;
}

/**
 * 默认不自动补演示素材。仅显式 allowDemoFill（样例初始化）才填入 DEMO_*。
 * prepare 缺资源应失败，不能静默替换。
 */
export function resolveAssets(draft, { allowDemoFill = false } = {}) {
  const assets = clone(draft.assets || {});
  if (allowDemoFill) {
    if (!assets[DEMO_CHARACTER_A.assetId]) assets[DEMO_CHARACTER_A.assetId] = clone(DEMO_CHARACTER_A);
    if (!assets[DEMO_CHARACTER_B.assetId]) assets[DEMO_CHARACTER_B.assetId] = clone(DEMO_CHARACTER_B);
    if (!assets[DEMO_SCRIPT.assetId]) assets[DEMO_SCRIPT.assetId] = clone(DEMO_SCRIPT);
  }
  return assets;
}

function requireBindingAsset(assets, binding) {
  const ref = binding?.assetRef;
  if (!ref?.assetId) {
    return makeError(ERROR_CODES.INPUT_INVALID, `输入槽 ${binding?.slotId || '?'} 缺少 assetRef`, {
      location: binding?.slotId,
    });
  }
  if (ref.missing) {
    return makeError(ERROR_CODES.ASSET_UNAVAILABLE, `素材标记缺失：${binding.slotId}`, {
      location: binding.slotId,
      extra: { assetId: ref.assetId },
    });
  }
  const asset = assets[ref.assetId];
  if (!asset) {
    return makeError(ERROR_CODES.ASSET_UNAVAILABLE, `素材不存在：${binding.slotId} → ${ref.assetId}`, {
      location: binding.slotId,
      extra: { assetId: ref.assetId, version: ref.version },
    });
  }
  if (ref.version != null && asset.version != null && Number(ref.version) !== Number(asset.version)) {
    return makeError(ERROR_CODES.ASSET_UNAVAILABLE, `素材版本不符：${binding.slotId}`, {
      location: binding.slotId,
      extra: { assetId: ref.assetId, expected: ref.version, actual: asset.version },
    });
  }
  return ok({ asset: clone(asset), ref });
}

/**
 * 源指纹：剧本正文、角色绑定与模式。素材／剧本／模式变化会使旧候选过期。
 */
export function preparationSourceFingerprint(draft, mode = 'teacher_prepared') {
  const assets = draft?.assets || {};
  const scriptBinding = (draft?.inputBindings || []).find((b) => b.slotId === 'script');
  const characterBindings = (draft?.inputBindings || []).filter((b) => b.slotId === 'characters');
  const scriptAsset = scriptBinding?.assetRef?.assetId
    ? assets[scriptBinding.assetRef.assetId]
    : null;
  return JSON.stringify({
    mode: mode || 'teacher_prepared',
    script: {
      assetId: scriptBinding?.assetRef?.assetId || null,
      version: scriptBinding?.assetRef?.version ?? null,
      text: scriptAsset?.text ?? '',
    },
    characters: characterBindings.map((b) => ({
      assetId: b.assetRef?.assetId || null,
      version: b.assetRef?.version ?? null,
      characterId: b.target?.characterId || null,
    })),
  });
}

/** 候选是否相对当前草稿过期；过期时给出可读原因。 */
export function isPreparationStale(draft, preparation, mode) {
  if (!preparation) {
    return { stale: true, reason: '尚无准备候选，请先准备分镜' };
  }
  const assets = draft?.assets || {};
  const bindings = draft?.inputBindings || [];
  // 与 prepareInputs 同源：已绑定资源必须存在，且实际版本匹配 binding
  for (const binding of bindings) {
    const check = requireBindingAsset(assets, binding);
    if (!check.ok) {
      return {
        stale: true,
        reason: check.error?.message || `素材不可用：${binding?.slotId || '?'}`,
      };
    }
  }
  const resolvedMode = mode || draft?.extension?.preparationMode || 'teacher_prepared';
  const expected = preparationSourceFingerprint(draft, resolvedMode);
  if (preparation.sourceFingerprint && preparation.sourceFingerprint !== expected) {
    return {
      stale: true,
      reason: '源剧本、素材绑定或准备模式已变化，旧候选已过期，请重新准备后再发布',
    };
  }
  if (!preparation.sourceFingerprint) {
    return {
      stale: true,
      reason: '候选缺少源指纹（旧数据），请重新准备分镜',
    };
  }
  const charCount = bindings.filter((b) => b.slotId === 'characters').length;
  const refCount = (preparation.canvasRefs || []).length;
  if (charCount !== refCount) {
    return {
      stale: true,
      reason: `素材绑定 ${charCount} 张与候选画布参考 ${refCount} 张不一致，请重新准备`,
    };
  }
  return { stale: false, reason: '' };
}

export function candidateHasTeacherEdits(preparation) {
  return (preparation?.objects || []).some((o) => o?.edited || o?.teacherEdited);
}

export function prepareInputs(draft, {
  mode = 'teacher_prepared',
  requestKey,
  allowDemoFill = false,
  forceReplace = false,
  previousCandidate = null,
} = {}) {
  const assets = resolveAssets(draft, { allowDemoFill });
  const scriptBinding = (draft.inputBindings || []).find((b) => b.slotId === 'script');
  if (!scriptBinding) {
    return makeError(ERROR_CODES.INPUT_INVALID, '缺少剧本输入槽 script', { location: 'script' });
  }
  const scriptCheck = requireBindingAsset(assets, scriptBinding);
  if (!scriptCheck.ok) return scriptCheck;
  const script = scriptCheck.data.asset;
  const fingerprint = preparationSourceFingerprint(draft, mode);

  const characterBindings = (draft.inputBindings || []).filter((b) => b.slotId === 'characters');
  const canvasRefs = [];
  for (const b of characterBindings) {
    const check = requireBindingAsset(assets, b);
    if (!check.ok) return check;
    const asset = check.data.asset;
    canvasRefs.push({
      objectId: `ref-${b.target?.characterId || b.assetRef.assetId}`,
      characterId: b.target?.characterId,
      assetId: b.assetRef.assetId,
      version: b.assetRef.version,
      label: asset.label || b.assetRef.assetId,
      dataUrl: asset.dataUrl,
      role: 'canvas.reference',
      demo: Boolean(asset.demo),
    });
  }

  const prior = previousCandidate || draft._preparationCandidate || null;
  // 凡有人工编辑的旧候选，不论源／模式是否变化，未显式 forceReplace 一律要求确认
  if (prior && candidateHasTeacherEdits(prior) && !forceReplace) {
    return makeError(ERROR_CODES.INPUT_INVALID, '已有教师编辑过的候选分镜，确认后才能替换', {
      location: 'preparation',
      extra: {
        needsConfirm: true,
        previousId: prior.id,
        sourceChanged: prior.sourceFingerprint !== fingerprint,
        mode,
      },
    });
  }

  if (mode === 'student_practice') {
    return ok({
      id: `prep-student-${requestKey || 'open'}`,
      version: 1,
      status: 'inputs_only',
      method: 'none',
      sourceFingerprint: fingerprint,
      sourceInputVersions: characterBindings.map((b) => clone(b.assetRef)).concat(clone(scriptBinding.assetRef)),
      objects: [],
      canvasRefs: clone(canvasRefs),
      scriptText: script.text,
      note: '学生自主拆镜模式：仅加载输入，不自动拆镜',
      demo: true,
    });
  }

  const shots = splitScriptToShots(script.text);
  canvasRefs.forEach((ref, i) => {
    if (shots[i]) shots[i].characterIds = [ref.characterId];
    else if (shots[0] && ref.characterId) {
      shots[0].characterIds = [...new Set([...(shots[0].characterIds || []), ref.characterId])];
    }
    ref.x = 40 + i * 180;
    ref.y = 40;
  });

  return ok({
    id: `prep-${requestKey || 'teacher'}`,
    version: 1,
    status: 'candidate',
    method: 'rule_split_v1',
    sourceFingerprint: fingerprint,
    sourceInputVersions: [
      ...characterBindings.map((b) => clone(b.assetRef)),
      clone(scriptBinding.assetRef),
    ],
    objects: clone(shots),
    canvasRefs: clone(canvasRefs),
    scriptText: script.text,
    warnings: ['分镜由本地规则生成，属演示／非模型输出'],
    needsConfirm: true,
    estimatedCost: { amount: 0, currency: 'CNY', note: '本地规则准备，无费用' },
    demo: true,
    replacedPrevious: Boolean(forceReplace && prior),
  });
}

/** 教师在候选上编辑镜头描述／提示词；写回 preparation.objects。 */
export function updatePreparationShot(preparation, shotId, patch) {
  if (!preparation || !Array.isArray(preparation.objects)) {
    return makeError(ERROR_CODES.INPUT_INVALID, '无候选镜头可编辑');
  }
  const shot = preparation.objects.find((s) => s.shotId === shotId);
  if (!shot) return makeError(ERROR_CODES.INPUT_INVALID, '未知候选镜头');
  Object.assign(shot, clone(patch), { edited: true, teacherEdited: true });
  return ok({ preparation: clone(preparation), shot: clone(shot) });
}

export function buildInitialProject(preparation, launchPack) {
  const mode = launchPack?.extension?.preparationMode || 'teacher_prepared';
  const refs = clone(preparation?.canvasRefs || []);
  const shots = mode === 'student_practice' ? [] : clone(preparation?.objects || []);
  return {
    schema: 'ai.project.v1',
    currentStage: shots.length ? 'edit_shots' : 'review_inputs',
    selectedObjectId: shots[0]?.shotId || refs[0]?.objectId || null,
    canvas: { references: refs },
    shots,
    generationHistory: [],
    results: [],
    meta: {
      preparationMode: mode,
      scriptText: preparation?.scriptText || '',
      demo: true,
      simulatedGeneration: true,
    },
  };
}

export function importBindingsIntoProject(project, preparation, { resume = false } = {}) {
  const next = project;
  if (resume && next?.canvas?.references?.length) {
    return { project: next, imported: [], skipped: clone(preparation?.canvasRefs || []) };
  }
  const existing = new Set((next.canvas?.references || []).map((r) => `${r.assetId}@${r.version}`));
  const imported = [];
  const skipped = [];
  next.canvas = next.canvas || { references: [] };
  for (const ref of preparation?.canvasRefs || []) {
    const key = `${ref.assetId}@${ref.version}`;
    if (existing.has(key)) {
      skipped.push(clone(ref));
      continue;
    }
    next.canvas.references.push(clone(ref));
    existing.add(key);
    imported.push(clone(ref));
  }
  if (!next.meta) next.meta = {};
  if (preparation?.scriptText && !next.meta.scriptText) next.meta.scriptText = preparation.scriptText;
  return { project: next, imported, skipped };
}

/**
 * 学生显式准备分镜。已有编辑时须 force；无编辑重复点击幂等且同步 prompts 成果。
 */
export function applyStudentPrepare(project, scriptText, { force = false } = {}) {
  const existing = project.shots || [];
  const hasEdits = existing.some((s) => s.edited);
  if (existing.length && hasEdits && !force) {
    return makeError(ERROR_CODES.INPUT_INVALID, '已有编辑过的分镜，确认后才能重新拆镜替换', {
      location: 'shots',
      extra: { needsConfirm: true },
    });
  }
  if (
    existing.length
    && !hasEdits
    && !force
    && project.meta?.lastPrepare === 'student_explicit'
  ) {
    ensurePromptResult(project);
    return ok({ project, idempotent: true });
  }
  const shots = splitScriptToShots(scriptText || project.meta?.scriptText);
  project.shots = clone(shots);
  project.currentStage = 'edit_shots';
  project.selectedObjectId = shots[0]?.shotId || null;
  project.meta = { ...project.meta, lastPrepare: 'student_explicit', demo: true };
  ensurePromptResult(project);
  return ok({ project, idempotent: false });
}

export function simulateGenerate(project, {
  shotId, quotaOk = true, failKeepMedia = false, baseRevision = null,
}) {
  if (!quotaOk) {
    return makeError(ERROR_CODES.QUOTA_EXCEEDED, '模拟额度不足', {
      recoverHint: '不改用其他账户；已有媒体可继续选用',
    });
  }
  const shot = (project.shots || []).find((s) => s.shotId === shotId);
  if (!shot) return makeError(ERROR_CODES.INPUT_INVALID, '未知镜头');
  const sourceRevision = baseRevision ?? project.revision ?? project._revision;
  if (sourceRevision == null || !Number.isFinite(Number(sourceRevision))) {
    return makeError(ERROR_CODES.INPUT_INVALID, '生成必须提供实际来源 revision', {
      location: 'sourceRevision',
    });
  }
  const rev = Number(sourceRevision);

  if (failKeepMedia) {
    const hist = {
      id: `gen-fail-${Date.now()}`,
      shotId,
      status: 'failed',
      demo: true,
      note: '任务报错但历史媒体可恢复；恢复不再次执行',
      mediaRecoverable: [{ id: 'hist-img-1', label: '历史演示图', demo: true, sourceRevision: rev }],
      billing: 'unknown',
    };
    project.generationHistory = [...(project.generationHistory || []), hist];
    return ok({
      history: hist,
      status: 'failed',
      billing: { state: 'unknown' },
      media: { available: clone(hist.mediaRecoverable) },
      project,
    });
  }

  const media = {
    id: `img-${shotId}-${(project.generationHistory || []).length + 1}`,
    slotHint: 'selected-images',
    kind: 'image',
    label: `模拟出图 ${shotId}（非真实生成）`,
    demo: true,
    prompt: shot.prompt,
    sourceShotId: shotId,
    sourceRevision: rev,
    dataUrl: shot.characterIds?.[0]
      ? (project.canvas?.references || []).find((r) => r.characterId === shot.characterIds[0])?.dataUrl
      : null,
  };
  const hist = {
    id: `gen-${media.id}`,
    shotId,
    status: 'succeeded',
    demo: true,
    media: [media],
    billing: 'simulated_settled',
    note: '本地模拟生成，未产生真实费用',
  };
  project.generationHistory = [...(project.generationHistory || []), hist];
  project.results = project.results || [];
  const imgResult = project.results.find((r) => r.slotId === 'selected-images');
  if (imgResult) {
    imgResult.assets = [...(imgResult.assets || []), clone(media)];
    imgResult.ingestionStatus = 'stored';
  } else {
    project.results.push({
      slotId: 'selected-images',
      kind: 'image',
      assets: [clone(media)],
      ingestionStatus: 'stored',
      sourceRevision: media.sourceRevision,
      demo: true,
    });
  }
  ensurePromptResult(project);
  return ok({
    history: hist,
    media: { available: [clone(media)] },
    status: 'succeeded',
    billing: { state: 'simulated_settled' },
    project,
  });
}

export function ensurePromptResult(project) {
  const prompts = (project.shots || []).map((s) => ({
    shotId: s.shotId,
    prompt: s.prompt,
    sourceText: s.sourceText,
  }));
  project.results = project.results || [];
  const existing = project.results.find((r) => r.slotId === 'prompts');
  const item = {
    slotId: 'prompts',
    kind: 'structured_data',
    schema: 'ai.shot_prompt_list.v1',
    data: clone(prompts),
    ingestionStatus: 'stored',
    demo: true,
  };
  if (existing) Object.assign(existing, item);
  else project.results.push(item);
  return project;
}

export function updateShot(project, shotId, patch) {
  const shot = (project.shots || []).find((s) => s.shotId === shotId);
  if (!shot) return makeError(ERROR_CODES.INPUT_INVALID, '未知镜头');
  Object.assign(shot, clone(patch), { edited: true });
  project.selectedObjectId = shotId;
  ensurePromptResult(project);
  // 若已有 spatial，同步对应镜头卡文本（画布／列表同源）
  if (project.spatial?.objects) {
    project.spatial.objects = project.spatial.objects.map((o) => {
      if (o.kind !== 'shot' || o.shotId !== shotId) return o;
      return {
        ...o,
        prompt: shot.prompt,
        text: shot.sourceText,
        edited: true,
      };
    });
  }
  return ok({ shot: clone(shot), project });
}

/**
 * FIX08：可选画布扩展 —— 保证 content／layout revision 字段存在。
 * 不强制升级 schema；spatial 由 canvasModel 在首次编辑时物化。
 */
export function ensureProjectRevisions(project) {
  if (!project || typeof project !== 'object') return project;
  if (project.contentRevision == null) project.contentRevision = 0;
  if (project.layoutRevision == null) project.layoutRevision = 0;
  return project;
}

/** 列表侧改 prompt 后写回 spatial 卡，保持同源。 */
export function syncShotPromptToSpatial(project, shotId, prompt) {
  if (!project?.spatial?.objects) return project;
  project.spatial.objects = project.spatial.objects.map((o) => (
    o.kind === 'shot' && o.shotId === shotId
      ? { ...o, prompt, edited: true }
      : o
  ));
  return project;
}
