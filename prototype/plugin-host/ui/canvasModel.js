/**
 * FIX08 无限画布纯模型（第二轮）：
 * refs/shots/results 为内容权威；spatial 只存布局／便签／关系引用；
 * 投影合并新增删除；undo 按字段差异恢复。
 */

const SPATIAL_SCHEMA = 'ai.spatial.v1';
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2;
const DEFAULT_CARD_W = 220;
const DEFAULT_CARD_H = 140;
const NOTE_W = 200;
const NOTE_H = 120;
const COL_GAP = 40;
const ROW_GAP = 48;
const LAYOUT_KEYS = ['x', 'y', 'w', 'h', 'z', 'locked', 'groupId'];
/** 按镜头行数计算分区，避免成果卡盖住第二排镜头。 */
function computeZones(project) {
  const shotCount = Math.max(1, (project?.shots || []).length);
  const cols = 3;
  const rows = Math.ceil(shotCount / cols);
  const shotCardH = DEFAULT_CARD_H + 40;
  const shotsTop = 280;
  const shotsBlock = rows * (shotCardH + ROW_GAP);
  const resultsTop = shotsTop + shotsBlock + 48;
  const notesTop = resultsTop + DEFAULT_CARD_H + ROW_GAP + 48;
  return {
    script: { x: 48, y: 48 },
    refs: { x: 360, y: 48 },
    shots: { x: 48, y: shotsTop },
    results: { x: 48, y: resultsTop },
    notes: { x: 48, y: notesTop },
  };
}

const ZONE = computeZones({ shots: new Array(3) });

export function emptyPendingDelta() {
  return {
    touched: false,
    layoutById: Object.create(null),
    notesById: Object.create(null),
    removedNoteIds: [],
    shotPatches: Object.create(null),
    removedShotIds: [],
    removedShotSnapshots: Object.create(null),
    addedEdges: [],
    removedEdgeIds: [],
    suppressedEdgeKeys: [],
    /** 逆向：从 live.spatial.suppressedEdges 解除本次 tombstone（不能只清编辑器本地）。 */
    unsuppressEdgeKeys: [],
    hiddenResultIds: [],
    /** 逆向：从 live.spatial.hiddenObjectIds 解除本次隐藏。 */
    unhideResultIds: [],
    groups: null,
    scriptText: undefined,
    clearCharacterBindings: [], // { shotId, characterId }
    /** 逆向：仅加回本次解除的角色绑定，保留 live 其它 characterIds／提示词。 */
    restoreCharacterBindings: [], // { shotId, characterId }
  };
}

function bindingKey(b) {
  return `${b.shotId}|${b.characterId}`;
}

function pushBinding(list, b) {
  if (!b?.shotId || !b?.characterId) return list || [];
  const k = bindingKey(b);
  const next = [...(list || []).filter((x) => bindingKey(x) !== k), { shotId: b.shotId, characterId: b.characterId }];
  return next;
}

function edgeKey(e) {
  return `${e.from}|${e.to}|${e.relation}`;
}

function uniqueIds(list) {
  return [...new Set((list || []).filter(Boolean))];
}

/** 从历史条目累加本次真正改过的增量（未改字段无写回权）。 */
export function accumulateDeltaFromEntry(delta, entry) {
  const d = delta ? clone(delta) : emptyPendingDelta();
  if (!entry) return d;
  d.touched = true;
  for (const ch of entry.layoutChanges || []) {
    const lay = { ...(d.layoutById[ch.objectId] || {}) };
    for (const k of LAYOUT_KEYS) {
      if (ch[k] && ch[k].to !== undefined) lay[k] = ch[k].to;
    }
    d.layoutById[ch.objectId] = lay;
  }
  for (const o of entry.addedObjects || []) {
    if (o.kind === 'note' || o.kind === 'text') {
      d.notesById[o.objectId] = clone(o);
      d.removedNoteIds = d.removedNoteIds.filter((id) => id !== o.objectId);
    }
    if (o.kind === 'shot') {
      const sid = o.shotId || o.objectId;
      d.shotPatches[sid] = {
        ...(d.shotPatches[sid] || {}),
        add: true,
        prompt: o.prompt ?? o._proj?.prompt ?? '',
        sourceText: o.text ?? o._proj?.text ?? '',
        characterIds: clone(o.characterIds || []),
      };
      d.removedShotIds = d.removedShotIds.filter((id) => id !== sid);
    }
    if (o.kind === 'result') {
      d.hiddenResultIds = d.hiddenResultIds.filter((id) => id !== o.objectId);
    }
    d.layoutById[o.objectId] = {
      x: o.x, y: o.y, w: o.w, h: o.h, z: o.z,
      locked: o.locked, groupId: o.groupId ?? null,
    };
  }
  for (const o of entry.removedObjects || []) {
    if (o.kind === 'note' || o.kind === 'text') {
      d.removedNoteIds = uniqueIds([...d.removedNoteIds, o.objectId]);
      delete d.notesById[o.objectId];
    } else if (o.kind === 'shot') {
      const sid = o.shotId || o.objectId;
      d.removedShotIds = uniqueIds([...d.removedShotIds, sid]);
      delete d.shotPatches[sid];
      if (o._shot) d.removedShotSnapshots[sid] = clone(o._shot);
    } else if (o.kind === 'result') {
      d.hiddenResultIds = uniqueIds([...d.hiddenResultIds, o.objectId]);
      d.unhideResultIds = (d.unhideResultIds || []).filter((id) => id !== o.objectId);
    }
    delete d.layoutById[o.objectId];
  }
  for (const patch of entry.contentPatches || []) {
    if (patch.kind === 'shot' && patch.shotId) {
      // 与 clearCharacter 同条目的整表 characterIds 是旧式绑定补丁：忽略，改走成员级
      const memberClear = (entry.contentPatches || []).some(
        (p) => p.kind === 'clearCharacter' && p.shotId === patch.shotId,
      );
      const stripIds = memberClear && patch.characterIds !== undefined && !patch.add;
      const nextPatch = stripIds ? { ...patch, characterIds: undefined } : patch;
      if (nextPatch.add || nextPatch.prompt !== undefined || nextPatch.sourceText !== undefined
        || nextPatch.characterIds !== undefined) {
        d.shotPatches[patch.shotId] = {
          ...(d.shotPatches[patch.shotId] || {}),
          ...nextPatch,
        };
        if (stripIds && d.shotPatches[patch.shotId].characterIds !== undefined) {
          delete d.shotPatches[patch.shotId].characterIds;
        }
      }
    }
    if (patch.kind === 'removeShot' && patch.shotId) {
      d.removedShotIds = uniqueIds([...d.removedShotIds, patch.shotId]);
      delete d.shotPatches[patch.shotId];
    }
    if (patch.kind === 'script' && patch.text !== undefined) {
      d.scriptText = patch.text;
    }
    if (patch.kind === 'clearCharacter' && patch.shotId) {
      d.clearCharacterBindings = pushBinding(d.clearCharacterBindings, {
        shotId: patch.shotId,
        characterId: patch.characterId,
      });
      d.restoreCharacterBindings = (d.restoreCharacterBindings || [])
        .filter((x) => bindingKey(x) !== bindingKey(patch));
    }
  }
  for (const fx of entry.fieldEffects || []) {
    if (fx.type === 'note' && fx.objectId) {
      const field = fx.field === 'label' ? 'label' : 'text';
      // 已有便签只携带本次字段；完整默认对象仅由 addedObjects/新建路径提供
      d.notesById[fx.objectId] = {
        objectId: fx.objectId,
        kind: 'note',
        ...(d.notesById[fx.objectId] || {}),
        [field]: fx.to ?? fx.value ?? '',
      };
      d.removedNoteIds = d.removedNoteIds.filter((id) => id !== fx.objectId);
    }
  }
  for (const e of entry.edgeChanges?.added || []) {
    d.addedEdges = [...d.addedEdges.filter((x) => x.edgeId !== e.edgeId), clone(e)];
    d.removedEdgeIds = d.removedEdgeIds.filter((id) => id !== e.edgeId);
    d.suppressedEdgeKeys = d.suppressedEdgeKeys.filter((k) => k !== edgeKey(e));
    d.unsuppressEdgeKeys = uniqueIds([...(d.unsuppressEdgeKeys || []), edgeKey(e)]);
  }
  for (const e of entry.edgeChanges?.removed || []) {
    d.removedEdgeIds = uniqueIds([...d.removedEdgeIds, e.edgeId]);
    d.addedEdges = d.addedEdges.filter((x) => x.edgeId !== e.edgeId);
    d.suppressedEdgeKeys = uniqueIds([...d.suppressedEdgeKeys, edgeKey(e)]);
    d.unsuppressEdgeKeys = (d.unsuppressEdgeKeys || []).filter((k) => k !== edgeKey(e));
  }
  if (entry.groupAfter) d.groups = clone(entry.groupAfter);
  return d;
}

export function consumePendingDelta(editor) {
  if (!editor) return editor;
  return { ...editor, pendingDelta: emptyPendingDelta() };
}

export function rebuildPendingDeltaFromHistory(history) {
  let d = emptyPendingDelta();
  for (const entry of history?.past || []) {
    d = accumulateDeltaFromEntry(d, entry);
  }
  return d;
}

/**
 * 从单次 history entry 生成明确的正向／逆向 pendingDelta。
 * 已合入并 consume 后，undo/redo 必须用本次 entry 的逆／正 patch，不能用剩余 history 重建。
 */
export function pendingDeltaFromHistoryEntry(entry, direction = 'forward') {
  if (!entry) return emptyPendingDelta();
  if (direction !== 'undo') {
    return accumulateDeltaFromEntry(emptyPendingDelta(), entry);
  }
  const d = emptyPendingDelta();
  d.touched = true;

  for (const ch of entry.layoutChanges || []) {
    const lay = { ...(d.layoutById[ch.objectId] || {}) };
    for (const k of LAYOUT_KEYS) {
      if (ch[k] && ch[k].from !== undefined) lay[k] = ch[k].from;
    }
    if (Object.keys(lay).length) d.layoutById[ch.objectId] = lay;
  }

  for (const o of entry.addedObjects || []) {
    if (o.kind === 'note' || o.kind === 'text') {
      d.removedNoteIds = uniqueIds([...d.removedNoteIds, o.objectId]);
      delete d.notesById[o.objectId];
    } else if (o.kind === 'shot') {
      const sid = o.shotId || o.objectId;
      d.removedShotIds = uniqueIds([...d.removedShotIds, sid]);
      delete d.shotPatches[sid];
    } else if (o.kind === 'result') {
      d.hiddenResultIds = uniqueIds([...d.hiddenResultIds, o.objectId]);
      d.unhideResultIds = (d.unhideResultIds || []).filter((id) => id !== o.objectId);
    }
    delete d.layoutById[o.objectId];
  }

  for (const o of entry.removedObjects || []) {
    if (o.kind === 'note' || o.kind === 'text') {
      d.notesById[o.objectId] = clone(o);
      d.removedNoteIds = d.removedNoteIds.filter((id) => id !== o.objectId);
      d.layoutById[o.objectId] = {
        x: o.x, y: o.y, w: o.w, h: o.h, z: o.z,
        locked: o.locked, groupId: o.groupId ?? null,
      };
    } else if (o.kind === 'shot') {
      const sid = o.shotId || o.objectId;
      const shot = o._shot || null;
      d.shotPatches[sid] = {
        add: true,
        prompt: shot?.prompt ?? o.prompt ?? '',
        sourceText: shot?.sourceText ?? o.text ?? '',
        characterIds: clone(shot?.characterIds || o.characterIds || []),
        ...(shot ? { _shot: clone(shot) } : {}),
      };
      d.removedShotIds = d.removedShotIds.filter((id) => id !== sid);
      d.layoutById[o.objectId] = {
        x: o.x, y: o.y, w: o.w, h: o.h, z: o.z,
        locked: o.locked, groupId: o.groupId ?? null,
      };
    } else if (o.kind === 'result') {
      d.hiddenResultIds = d.hiddenResultIds.filter((id) => id !== o.objectId);
      d.unhideResultIds = uniqueIds([...(d.unhideResultIds || []), o.objectId]);
      d.layoutById[o.objectId] = {
        x: o.x, y: o.y, w: o.w, h: o.h, z: o.z,
        locked: o.locked, groupId: o.groupId ?? null,
      };
    }
  }

  for (const patch of entry.contentPatches || []) {
    if (patch.kind === 'shot' && patch.shotId && patch.add) {
      d.removedShotIds = uniqueIds([...d.removedShotIds, patch.shotId]);
      delete d.shotPatches[patch.shotId];
    }
    if (patch.kind === 'removeShot' && patch.shotId) {
      // 正向删除；逆向恢复由 removedObjects / fieldEffects.shotRemove 处理
    }
    if (patch.kind === 'script' && patch.text !== undefined) {
      // from 在 fieldEffects
    }
    if (patch.kind === 'clearCharacter' && patch.shotId && patch.characterId) {
      // 正向解除绑定 → 逆向只加回该角色，不整表覆盖 characterIds
      d.restoreCharacterBindings = pushBinding(d.restoreCharacterBindings, {
        shotId: patch.shotId,
        characterId: patch.characterId,
      });
      d.clearCharacterBindings = (d.clearCharacterBindings || [])
        .filter((x) => bindingKey(x) !== bindingKey(patch));
    }
  }

  for (const fx of entry.fieldEffects || []) {
    if (fx.type === 'prompt' && fx.shotId) {
      const field = fx.field === 'text' ? 'sourceText' : (fx.field || 'prompt');
      d.shotPatches[fx.shotId] = {
        ...(d.shotPatches[fx.shotId] || {}),
        [field]: fx.from,
      };
    } else if (fx.type === 'note' && fx.objectId) {
      const field = fx.field === 'label' ? 'label' : 'text';
      d.notesById[fx.objectId] = {
        objectId: fx.objectId,
        kind: 'note',
        ...(d.notesById[fx.objectId] || {}),
        [field]: fx.from ?? '',
      };
      d.removedNoteIds = d.removedNoteIds.filter((id) => id !== fx.objectId);
    } else if (fx.type === 'script') {
      d.scriptText = fx.from;
    } else if (fx.type === 'shotRemove' && fx.shotId) {
      const shot = fx.snapshot || null;
      const snapObj = (entry.removedObjects || []).find(
        (o) => (o.shotId || o.objectId) === fx.shotId,
      );
      d.shotPatches[fx.shotId] = {
        add: true,
        prompt: shot?.prompt ?? snapObj?.prompt ?? '',
        sourceText: shot?.sourceText ?? snapObj?.text ?? '',
        characterIds: clone(shot?.characterIds || snapObj?.characterIds || []),
        ...(shot ? { _shot: clone(shot) } : {}),
      };
      d.removedShotIds = d.removedShotIds.filter((id) => id !== fx.shotId);
      if (snapObj) {
        d.layoutById[snapObj.objectId || fx.shotId] = {
          x: snapObj.x, y: snapObj.y, w: snapObj.w, h: snapObj.h, z: snapObj.z,
          locked: snapObj.locked, groupId: snapObj.groupId ?? null,
        };
      }
    } else if (fx.type === 'noteRemove' && fx.objectId) {
      const snap = fx.snapshot || (entry.removedObjects || []).find((o) => o.objectId === fx.objectId);
      if (snap) {
        d.notesById[fx.objectId] = clone(snap);
        d.layoutById[fx.objectId] = {
          x: snap.x, y: snap.y, w: snap.w, h: snap.h, z: snap.z,
          locked: snap.locked, groupId: snap.groupId ?? null,
        };
      }
      d.removedNoteIds = d.removedNoteIds.filter((id) => id !== fx.objectId);
    } else if (fx.type === 'resultHide' && fx.objectId) {
      d.hiddenResultIds = d.hiddenResultIds.filter((id) => id !== fx.objectId);
      d.unhideResultIds = uniqueIds([...(d.unhideResultIds || []), fx.objectId]);
    } else if (fx.type === 'duplicate') {
      for (const id of fx.createdIds || []) {
        d.removedShotIds = uniqueIds([...d.removedShotIds, id]);
        delete d.shotPatches[id];
      }
    } else if (fx.type === 'noteAdd' && fx.objectId) {
      d.removedNoteIds = uniqueIds([...d.removedNoteIds, fx.objectId]);
      delete d.notesById[fx.objectId];
      delete d.layoutById[fx.objectId];
    }
  }

  for (const e of entry.edgeChanges?.added || []) {
    // 撤销「新增边」：删边并压制
    d.removedEdgeIds = uniqueIds([...d.removedEdgeIds, e.edgeId]);
    d.addedEdges = d.addedEdges.filter((x) => x.edgeId !== e.edgeId);
    d.suppressedEdgeKeys = uniqueIds([...d.suppressedEdgeKeys, edgeKey(e)]);
    d.unsuppressEdgeKeys = (d.unsuppressEdgeKeys || []).filter((k) => k !== edgeKey(e));
  }
  for (const e of entry.edgeChanges?.removed || []) {
    // 撤销「删除边」：恢复边并明确解除 live tombstone
    d.addedEdges = [...d.addedEdges.filter((x) => x.edgeId !== e.edgeId), clone(e)];
    d.removedEdgeIds = d.removedEdgeIds.filter((id) => id !== e.edgeId);
    d.suppressedEdgeKeys = d.suppressedEdgeKeys.filter((k) => k !== edgeKey(e));
    d.unsuppressEdgeKeys = uniqueIds([...(d.unsuppressEdgeKeys || []), edgeKey(e)]);
  }

  if (entry.groupBefore) d.groups = clone(entry.groupBefore);
  return d;
}

const RELATION_RULES = Object.freeze({
  'reference->shot': { from: 'reference', to: 'shot', label: '参考图→镜头' },
  'text->shot': { from: ['text', 'note', 'script'], to: 'shot', label: '文本来源→镜头' },
  'shot->result': {
    from: 'shot', to: 'result', label: '镜头→生成来源结果',
    requireSourceShotMatch: true,
  },
  'shot-related->result': {
    from: 'shot', to: 'result', label: '镜头关联结果（非生成来源）',
  },
});

function clone(v) {
  return v == null ? v : structuredClone(v);
}

function clamp(n, lo, hi) {
  return Math.min(hi, Math.max(lo, n));
}

export function clampZoom(z) {
  return clamp(Number(z) || 1, MIN_ZOOM, MAX_ZOOM);
}

export function emptyHistory() {
  return { past: [], future: [], limit: 80 };
}

export function emptyViewport() {
  return { x: 0, y: 0, zoom: 1, selectedIds: [], tool: 'select', showMinimap: true };
}

function layoutSlot(zone, index, w, h, cols = 3) {
  const col = index % cols;
  const row = Math.floor(index / cols);
  return {
    x: zone.x + col * (w + COL_GAP),
    y: zone.y + row * (h + ROW_GAP),
  };
}

function refObjectId(ref, i = 0) {
  return ref.objectId || `ref-${ref.characterId || ref.assetId || i}`;
}

function resultObjectId(slot, asset, resultIndex) {
  return `result-${asset.id || `${slot.slotId}-${resultIndex}`}`;
}

/** 从权威主本构建节点骨架（不含已保存布局覆盖）。 */
function buildAuthorityNodes(project) {
  const objects = [];
  const edges = [];
  const refs = project?.canvas?.references || [];
  const shots = project?.shots || [];
  const results = project?.results || [];
  const scriptText = project?.meta?.scriptText || '';
  const zones = computeZones(project);
  const hidden = new Set(project?.spatial?.hiddenObjectIds || []);
  const suppressed = new Set(project?.spatial?.suppressedEdges || []);

  if (scriptText) {
    const pos = layoutSlot(zones.script, 0, 280, 160, 1);
    objects.push({
      objectId: 'obj-script',
      kind: 'script',
      label: '剧本来源',
      x: pos.x,
      y: pos.y,
      w: 280,
      h: 160,
      z: 1,
      locked: false,
      groupId: null,
      source: { type: 'script', role: 'text' },
      editable: true,
      // 内容投影字段：渲染时从主本读取，不作为权威
      _proj: { text: scriptText },
    });
  }

  refs.forEach((ref, i) => {
    const id = refObjectId(ref, i);
    const hasSavedXY = Number.isFinite(ref.x) && Number.isFinite(ref.y)
      && project?.spatial?.objects?.some((o) => o.objectId === id);
    const pos = hasSavedXY
      ? { x: ref.x, y: ref.y }
      : layoutSlot(zones.refs, i, DEFAULT_CARD_W, DEFAULT_CARD_H, 3);
    objects.push({
      objectId: id,
      kind: 'reference',
      label: ref.label || id,
      x: pos.x,
      y: pos.y,
      w: DEFAULT_CARD_W,
      h: DEFAULT_CARD_H,
      z: 10 + i,
      locked: false,
      groupId: null,
      source: {
        type: 'reference',
        assetId: ref.assetId,
        version: ref.version,
        characterId: ref.characterId,
        role: ref.role || 'canvas.reference',
      },
      editable: false,
      readOnlyMedia: true,
      demo: Boolean(ref.demo),
      _proj: { dataUrl: ref.dataUrl || null, label: ref.label || id },
    });
  });

  shots.forEach((shot, i) => {
    const id = shot.shotId;
    const pos = layoutSlot(zones.shots, i, DEFAULT_CARD_W + 20, DEFAULT_CARD_H + 40, 3);
    objects.push({
      objectId: id,
      kind: 'shot',
      label: shot.shotId,
      x: pos.x,
      y: pos.y,
      w: DEFAULT_CARD_W + 20,
      h: DEFAULT_CARD_H + 40,
      z: 100 + i,
      locked: false,
      groupId: null,
      source: { type: 'shot', shotId: shot.shotId },
      shotId: shot.shotId,
      editable: shot.editable !== false,
      characterIds: clone(shot.characterIds || []),
      _proj: {
        text: shot.sourceText || '',
        prompt: shot.prompt || '',
        label: shot.shotId,
      },
    });
    for (const cid of shot.characterIds || []) {
      const refObj = objects.find((o) => o.kind === 'reference' && o.source?.characterId === cid);
      if (refObj) {
        const ek = `${refObj.objectId}|${id}|reference->shot`;
        if (!suppressed.has(ek)) {
          edges.push({
            edgeId: `e-${refObj.objectId}-${id}-reference`,
            from: refObj.objectId,
            to: id,
            relation: 'reference->shot',
            label: '参考图→镜头',
          });
        }
      }
    }
    if (scriptText) {
      const ek = `obj-script|${id}|text->shot`;
      if (!suppressed.has(ek)) {
        edges.push({
          edgeId: `e-obj-script-${id}-text`,
          from: 'obj-script',
          to: id,
          relation: 'text->shot',
          label: '文本来源→镜头',
        });
      }
    }
  });

  let resultIndex = 0;
  for (const slot of results) {
    if (slot.kind === 'structured_data' && slot.slotId === 'prompts') continue;
    for (const asset of slot.assets || []) {
      const id = resultObjectId(slot, asset, resultIndex);
      if (hidden.has(id)) {
        resultIndex += 1;
        continue;
      }
      const pos = layoutSlot(zones.results, resultIndex, DEFAULT_CARD_W, DEFAULT_CARD_H, 4);
      objects.push({
        objectId: id,
        kind: 'result',
        label: asset.label || slot.slotId,
        x: pos.x,
        y: pos.y,
        w: DEFAULT_CARD_W,
        h: DEFAULT_CARD_H,
        z: 200 + resultIndex,
        locked: false,
        groupId: null,
        source: {
          type: 'result',
          slotId: slot.slotId,
          assetId: asset.id,
          sourceRevision: asset.sourceRevision ?? slot.sourceRevision ?? null,
          sourceShotId: asset.sourceShotId || null,
        },
        editable: false,
        readOnlyMedia: true,
        demo: Boolean(asset.demo || slot.demo),
        _proj: { dataUrl: asset.dataUrl || null, label: asset.label || slot.slotId },
      });
      if (asset.sourceShotId) {
        const ek = `${asset.sourceShotId}|${id}|shot->result`;
        if (!suppressed.has(ek)) {
          edges.push({
            edgeId: `e-${asset.sourceShotId}-${id}-result`,
            from: asset.sourceShotId,
            to: id,
            relation: 'shot->result',
            label: '镜头→生成来源结果',
          });
        }
      }
      resultIndex += 1;
    }
  }

  return { objects, edges };
}

function pickLayout(obj) {
  const out = { objectId: obj.objectId, kind: obj.kind };
  for (const k of LAYOUT_KEYS) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  if (obj.kind === 'note' || obj.kind === 'text') {
    out.text = obj.text ?? '';
    out.label = obj.label ?? obj.kind;
    out.source = obj.source || { type: obj.kind };
    out.editable = true;
  }
  if (obj.kind === 'shot') {
    out.shotId = obj.shotId || obj.objectId;
    out.source = obj.source || { type: 'shot', shotId: obj.shotId || obj.objectId };
    out.editable = obj.editable !== false;
    out.characterIds = clone(obj.characterIds || []);
  }
  if (obj.kind === 'reference' || obj.kind === 'result' || obj.kind === 'script') {
    out.source = clone(obj.source);
    out.editable = obj.editable;
    out.readOnlyMedia = obj.readOnlyMedia;
    out.demo = obj.demo;
    if (obj.label) out.label = obj.label;
  }
  return out;
}

/**
 * 投影：权威主本 + 已有 spatial 布局合并。
 * 新增对象用确定性空位；已有布局保留；已删权威对象移除（便签保留）。
 */
export function projectSpatial(project, { mutate = false } = {}) {
  const auth = buildAuthorityNodes(project);
  const prev = project?.spatial?.schema === SPATIAL_SCHEMA
    ? project.spatial
    : { schema: SPATIAL_SCHEMA, objects: [], edges: [], groups: [] };
  const prevMap = new Map((prev.objects || []).map((o) => [o.objectId, o]));
  const authIds = new Set(auth.objects.map((o) => o.objectId));

  const merged = [];
  for (const node of auth.objects) {
    const old = prevMap.get(node.objectId);
    if (old) {
      merged.push({
        ...node,
        x: old.x,
        y: old.y,
        w: old.w ?? node.w,
        h: old.h ?? node.h,
        z: old.z ?? node.z,
        locked: Boolean(old.locked),
        groupId: old.groupId ?? null,
        label: old.label || node.label,
      });
    } else {
      merged.push(node);
    }
  }
  // 保留便签／自定义文本（非权威）
  for (const old of prev.objects || []) {
    if ((old.kind === 'note' || old.kind === 'text') && !authIds.has(old.objectId)) {
      merged.push(clone(old));
    }
  }

  // 边：保留用户边（非派生）+ 刷新派生边；去掉指向已删对象的边
  const liveIds = new Set(merged.map((o) => o.objectId));
  const derivedKeys = new Set(auth.edges.map((e) => `${e.from}|${e.to}|${e.relation}`));
  const keptUser = (prev.edges || []).filter((e) => {
    if (!liveIds.has(e.from) || !liveIds.has(e.to)) return false;
    const key = `${e.from}|${e.to}|${e.relation}`;
    // 派生边由 auth 刷新
    if (derivedKeys.has(key) && String(e.edgeId).startsWith('e-')) return false;
    return true;
  });
  const edges = [
    ...auth.edges.filter((e) => liveIds.has(e.from) && liveIds.has(e.to)),
    ...keptUser.filter((e) => !derivedKeys.has(`${e.from}|${e.to}|${e.relation}`)),
  ];

  const groups = (prev.groups || []).filter((g) => (
    merged.some((o) => o.groupId === g.groupId)
  ));

  const spatial = {
    schema: SPATIAL_SCHEMA,
    objects: merged,
    edges,
    groups,
    migrated: Boolean(prev.migrated) || !(project?.spatial?.objects?.length),
    suppressedEdges: uniqueIds(project?.spatial?.suppressedEdges || prev.suppressedEdges || []),
    hiddenObjectIds: uniqueIds(project?.spatial?.hiddenObjectIds || prev.hiddenObjectIds || []),
  };

  if (mutate && project) {
    project.spatial = stripProjection(spatial);
  }
  return spatial;
}

/** 存盘 spatial：去掉 _proj 投影缓存。 */
export function stripProjection(spatial) {
  return {
    schema: SPATIAL_SCHEMA,
    objects: (spatial.objects || []).map((o) => {
      const { _proj, ...rest } = o;
      void _proj;
      return pickLayout(rest);
    }),
    edges: clone(spatial.edges || []),
    groups: clone(spatial.groups || []),
    migrated: Boolean(spatial.migrated),
    suppressedEdges: uniqueIds(spatial?.suppressedEdges || []),
    hiddenObjectIds: uniqueIds(spatial?.hiddenObjectIds || []),
  };
}

/** 渲染用：把权威内容填进卡片。 */
export function hydrateProjection(spatial, project) {
  const refs = new Map((project?.canvas?.references || []).map((r, i) => [refObjectId(r, i), r]));
  const shots = new Map((project?.shots || []).map((s) => [s.shotId, s]));
  const resultMap = new Map();
  let ri = 0;
  for (const slot of project?.results || []) {
    if (slot.kind === 'structured_data' && slot.slotId === 'prompts') continue;
    for (const asset of slot.assets || []) {
      resultMap.set(resultObjectId(slot, asset, ri), { slot, asset });
      ri += 1;
    }
  }
  return {
    ...spatial,
    objects: (spatial.objects || []).map((o) => {
      if (o.kind === 'script') {
        return { ...o, text: project?.meta?.scriptText || o.text || '', _proj: { text: project?.meta?.scriptText || '' } };
      }
      if (o.kind === 'reference') {
        const r = refs.get(o.objectId);
        return {
          ...o,
          label: r?.label || o.label,
          dataUrl: r?.dataUrl ?? null,
          demo: Boolean(r?.demo),
          _proj: { dataUrl: r?.dataUrl ?? null, label: r?.label || o.label },
        };
      }
      if (o.kind === 'shot') {
        const s = shots.get(o.shotId || o.objectId);
        return {
          ...o,
          text: s?.sourceText ?? o.text ?? '',
          prompt: s?.prompt ?? o.prompt ?? '',
          characterIds: clone(s?.characterIds || o.characterIds || []),
          _proj: {
            text: s?.sourceText || '',
            prompt: s?.prompt || '',
            label: s?.shotId || o.objectId,
          },
        };
      }
      if (o.kind === 'result') {
        const hit = resultMap.get(o.objectId);
        return {
          ...o,
          label: hit?.asset?.label || o.label,
          dataUrl: hit?.asset?.dataUrl ?? null,
          source: {
            ...o.source,
            sourceRevision: hit?.asset?.sourceRevision ?? o.source?.sourceRevision ?? null,
            sourceShotId: hit?.asset?.sourceShotId ?? o.source?.sourceShotId ?? null,
          },
          _proj: { dataUrl: hit?.asset?.dataUrl ?? null, label: hit?.asset?.label || o.label },
        };
      }
      return o;
    }),
  };
}

export function ensureSpatial(project) {
  if (!project || typeof project !== 'object') {
    return { schema: SPATIAL_SCHEMA, objects: [], edges: [], groups: [], migrated: false };
  }
  return projectSpatial(project);
}

export function deriveSpatialFromLegacy(project) {
  // 无 layout 时确定性分区排布（不重叠）
  const bare = { ...project, spatial: null };
  return projectSpatial(bare);
}

export function materializeSpatialEdit(project) {
  const next = clone(project) || { schema: 'ai.project.v1' };
  const had = next.spatial?.schema === SPATIAL_SCHEMA && Array.isArray(next.spatial.objects);
  next.spatial = stripProjection(projectSpatial(next));
  next.contentRevision = Number(next.contentRevision) || 0;
  next.layoutRevision = Number(next.layoutRevision) || 0;
  return { project: next, created: !had };
}

/**
 * 将 spatial 中的便签／布局写回工程，但绝不从 spatial 重建 shots/refs/results 正文。
 * 镜头 prompt／正文只在显式 patchContent 时更新权威主本。
 */
export function syncLayoutToProject(project, spatial, contentPatches = []) {
  const next = clone(project) || {};
  next.spatial = stripProjection(spatial);

  // 便签存进 spatial；可选镜像到 meta.notes
  const notes = (spatial.objects || []).filter((o) => o.kind === 'note' || o.kind === 'text');
  next.meta = { ...(next.meta || {}), canvasNotes: notes.map((n) => ({
    objectId: n.objectId, text: n.text || '', label: n.label || '', x: n.x, y: n.y, w: n.w, h: n.h,
  })) };

  for (const patch of contentPatches) {
    if (patch.kind === 'shot' && patch.shotId) {
      next.shots = (next.shots || []).map((s) => {
        if (s.shotId !== patch.shotId) return s;
        const out = { ...s, edited: true };
        if (patch.prompt !== undefined) out.prompt = patch.prompt;
        if (patch.sourceText !== undefined) out.sourceText = patch.sourceText;
        if (patch.characterIds !== undefined) out.characterIds = clone(patch.characterIds);
        return out;
      });
      if (patch.add && !(next.shots || []).some((s) => s.shotId === patch.shotId)) {
        const baseShot = patch._shot ? clone(patch._shot) : {};
        next.shots = [...(next.shots || []), {
          ...baseShot,
          shotId: patch.shotId,
          order: baseShot.order ?? ((next.shots || []).length + 1),
          sourceText: patch.sourceText ?? baseShot.sourceText ?? '',
          prompt: patch.prompt ?? baseShot.prompt ?? '',
          characterIds: clone(patch.characterIds || baseShot.characterIds || []),
          editable: true,
          edited: true,
        }];
      }
    }
    if (patch.kind === 'removeShot' && patch.shotId) {
      next.shots = (next.shots || []).filter((s) => s.shotId !== patch.shotId);
    }
    if (patch.kind === 'script' && patch.text !== undefined) {
      next.meta = { ...(next.meta || {}), scriptText: patch.text };
    }
    if (patch.kind === 'clearCharacter' && patch.shotId && patch.characterId) {
      next.shots = (next.shots || []).map((s) => (
        s.shotId === patch.shotId
          ? {
            ...s,
            characterIds: (s.characterIds || []).filter((id) => id !== patch.characterId),
            edited: true,
          }
          : s
      ));
    }
    if (patch.kind === 'restoreCharacter' && patch.shotId && patch.characterId) {
      next.shots = (next.shots || []).map((s) => {
        if (s.shotId !== patch.shotId) return s;
        const ids = s.characterIds || [];
        if (ids.includes(patch.characterId)) return s;
        return { ...s, characterIds: [...ids, patch.characterId], edited: true };
      });
    }
  }

  // 参考图坐标可写回（布局），不改 dataUrl／版本
  if (Array.isArray(next.canvas?.references)) {
    next.canvas = {
      ...next.canvas,
      references: next.canvas.references.map((r, i) => {
        const id = refObjectId(r, i);
        const lay = (spatial.objects || []).find((o) => o.objectId === id);
        if (!lay) return r;
        return { ...r, x: lay.x, y: lay.y };
      }),
    };
  }

  return next;
}

// 兼容旧名
export function syncContentFromSpatial(project, spatial) {
  return syncLayoutToProject(project, spatial, []);
}

export function createEditorState(project, viewport = null) {
  const spatial = hydrateProjection(ensureSpatial(project), project);
  return {
    project,
    spatial,
    viewport: viewport ? { ...emptyViewport(), ...viewport } : emptyViewport(),
    history: emptyHistory(),
    pendingDelta: emptyPendingDelta(),
    contentRevision: Number(project?.contentRevision) || 0,
    layoutRevision: Number(project?.layoutRevision) || 0,
    composing: false,
    interaction: null,
  };
}

export function screenToWorld(viewport, sx, sy) {
  const z = clampZoom(viewport.zoom);
  return { x: (sx - viewport.x) / z, y: (sy - viewport.y) / z };
}

export function worldToScreen(viewport, wx, wy) {
  const z = clampZoom(viewport.zoom);
  return { x: wx * z + viewport.x, y: wy * z + viewport.y };
}

export function zoomAt(viewport, nextZoom, screenX, screenY) {
  const z0 = clampZoom(viewport.zoom);
  const z1 = clampZoom(nextZoom);
  if (z0 === z1) return { ...viewport, zoom: z1 };
  const world = screenToWorld(viewport, screenX, screenY);
  return {
    ...viewport,
    zoom: z1,
    x: screenX - world.x * z1,
    y: screenY - world.y * z1,
  };
}

export function fitAll(viewport, objects, viewW, viewH, padding = 48) {
  const list = (objects || []).filter((o) => !o.hidden);
  if (!list.length || viewW <= 0 || viewH <= 0) {
    return { ...viewport, x: 0, y: 0, zoom: 1 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of list) {
    minX = Math.min(minX, o.x);
    minY = Math.min(minY, o.y);
    maxX = Math.max(maxX, o.x + (o.w || DEFAULT_CARD_W));
    maxY = Math.max(maxY, o.y + (o.h || DEFAULT_CARD_H));
  }
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const z = clampZoom(Math.min((viewW - padding * 2) / bw, (viewH - padding * 2) / bh));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return {
    ...viewport,
    zoom: z,
    x: viewW / 2 - cx * z,
    y: viewH / 2 - cy * z,
  };
}

export function focusSelection(viewport, objects, selectedIds, viewW, viewH) {
  const set = new Set(selectedIds || []);
  const list = (objects || []).filter((o) => set.has(o.objectId));
  if (!list.length) return viewport;
  return fitAll(viewport, list, viewW, viewH, 80);
}

export function setZoomPercent(viewport, percent, viewW, viewH) {
  const z = clampZoom((Number(percent) || 100) / 100);
  return zoomAt(viewport, z, viewW / 2, viewH / 2);
}

function pushHistory(history, entry) {
  if (!entry || entry.noop) return history;
  const past = [...(history.past || []), entry];
  const limit = history.limit || 80;
  while (past.length > limit) past.shift();
  return { past, future: [], limit };
}

function objectsById(spatial) {
  const map = new Map();
  for (const o of spatial.objects || []) map.set(o.objectId, o);
  return map;
}

export function expandSelectionWithGroups(spatial, ids) {
  const set = new Set(ids || []);
  const groupIds = new Set();
  for (const o of spatial.objects || []) {
    if (set.has(o.objectId) && o.groupId) groupIds.add(o.groupId);
  }
  for (const o of spatial.objects || []) {
    if (o.groupId && groupIds.has(o.groupId)) set.add(o.objectId);
  }
  return [...set];
}

export function validateEdge(spatial, fromId, toId, relation, project = null) {
  if (!fromId || !toId) return { ok: false, reason: '缺少端点' };
  if (fromId === toId) return { ok: false, reason: '不能连接自己' };
  const rule = RELATION_RULES[relation];
  if (!rule) return { ok: false, reason: '未知关系类型' };
  const map = objectsById(spatial);
  const from = map.get(fromId);
  const to = map.get(toId);
  if (!from || !to) return { ok: false, reason: '对象不存在' };
  const fromOk = Array.isArray(rule.from) ? rule.from.includes(from.kind) : from.kind === rule.from;
  const toOk = Array.isArray(rule.to) ? rule.to.includes(to.kind) : to.kind === rule.to;
  if (!fromOk || !toOk) {
    return { ok: false, reason: `关系「${rule.label}」类型不符` };
  }
  if (rule.requireSourceShotMatch) {
    const srcShot = to.source?.sourceShotId;
    if (srcShot && srcShot !== fromId && srcShot !== from.shotId) {
      return {
        ok: false,
        reason: `该结果生成来源是 ${srcShot}，不能标成 ${fromId} 的生成来源；可用「镜头关联结果」`,
      };
    }
    // 若无 sourceShotId，也不允许伪造生成来源
    if (!srcShot) {
      return {
        ok: false,
        reason: '该结果无生成来源镜头，请使用「镜头关联结果（非生成来源）」',
      };
    }
  }
  void project;
  const dup = (spatial.edges || []).some(
    (e) => e.from === fromId && e.to === toId && e.relation === relation,
  );
  if (dup) return { ok: false, reason: '关系已存在' };
  const adj = new Map();
  for (const e of spatial.edges || []) {
    if (!adj.has(e.from)) adj.set(e.from, []);
    adj.get(e.from).push(e.to);
  }
  if (!adj.has(fromId)) adj.set(fromId, []);
  adj.get(fromId).push(toId);
  const seen = new Set();
  const stack = [toId];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === fromId) return { ok: false, reason: '会形成循环引用' };
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const n of adj.get(cur) || []) stack.push(n);
  }
  return { ok: true, label: rule.label };
}

function nextId(prefix, spatial) {
  let n = (spatial.objects?.length || 0) + (spatial.edges?.length || 0) + 1;
  let id = `${prefix}-${n}`;
  const used = new Set([
    ...(spatial.objects || []).map((o) => o.objectId),
    ...(spatial.edges || []).map((e) => e.edgeId),
    ...(spatial.groups || []).map((g) => g.groupId),
  ]);
  while (used.has(id)) {
    n += 1;
    id = `${prefix}-${n}`;
  }
  return id;
}

function applyPatchesToState(state, {
  spatial,
  contentPatches = [],
  content = false,
  layout = true,
  historyEntry = null,
}) {
  const project = syncLayoutToProject(state.project, spatial, contentPatches);
  let contentRevision = state.contentRevision || 0;
  let layoutRevision = state.layoutRevision || 0;
  if (content) contentRevision += 1;
  if (layout) layoutRevision += 1;
  project.contentRevision = contentRevision;
  project.layoutRevision = layoutRevision;
  // 保留 tombstone
  if (state.project?.spatial?.suppressedEdges || spatial?.suppressedEdges) {
    project.spatial = {
      ...project.spatial,
      suppressedEdges: uniqueIds([
        ...(state.project?.spatial?.suppressedEdges || []),
        ...(spatial?.suppressedEdges || []),
        ...(project.spatial?.suppressedEdges || []),
      ]),
      hiddenObjectIds: uniqueIds([
        ...(state.project?.spatial?.hiddenObjectIds || []),
        ...(spatial?.hiddenObjectIds || []),
        ...(project.spatial?.hiddenObjectIds || []),
      ]),
    };
  }
  const hydrated = hydrateProjection(spatial, project);
  const pendingDelta = historyEntry
    ? accumulateDeltaFromEntry(state.pendingDelta || emptyPendingDelta(), historyEntry)
    : (state.pendingDelta || emptyPendingDelta());
  return {
    ...state,
    spatial: hydrated,
    project,
    contentRevision,
    layoutRevision,
    pendingDelta,
    history: historyEntry
      ? pushHistory(state.history, historyEntry)
      : state.history,
  };
}

function diffLayoutEntry(beforeObjs, afterObjs, ids) {
  const bmap = new Map(beforeObjs.map((o) => [o.objectId, o]));
  const amap = new Map(afterObjs.map((o) => [o.objectId, o]));
  const changes = [];
  for (const id of ids) {
    const b = bmap.get(id);
    const a = amap.get(id);
    if (!b || !a) continue;
    const patch = { objectId: id };
    let changed = false;
    for (const k of LAYOUT_KEYS) {
      if (b[k] !== a[k]) {
        patch[k] = { from: b[k], to: a[k] };
        changed = true;
      }
    }
    if (changed) changes.push(patch);
  }
  return changes;
}

export function applyCommand(state, command) {
  const cmd = command || {};
  const type = cmd.type;

  if (type === 'setViewport') {
    return {
      state: { ...state, viewport: { ...state.viewport, ...cmd.viewport } },
      dirty: false,
      layoutDirty: false,
      historyEntry: null,
    };
  }
  if (type === 'setSelection') {
    return {
      state: { ...state, viewport: { ...state.viewport, selectedIds: [...new Set(cmd.ids || [])] } },
      dirty: false,
      layoutDirty: false,
      historyEntry: null,
    };
  }
  if (type === 'setTool') {
    return {
      state: { ...state, viewport: { ...state.viewport, tool: cmd.tool || 'select' } },
      dirty: false,
      layoutDirty: false,
      historyEntry: null,
    };
  }
  if (type === 'toggleMinimap') {
    return {
      state: {
        ...state,
        viewport: { ...state.viewport, showMinimap: cmd.value ?? !state.viewport.showMinimap },
      },
      dirty: false,
      layoutDirty: false,
      historyEntry: null,
    };
  }

  const beforeSpatial = stripProjection(state.spatial);
  let spatial = clone(beforeSpatial);
  // 保留 hydrate 字段供校验
  spatial = hydrateProjection(spatial, state.project);
  let contentPatches = [];
  let content = false;
  let label = type;
  let fieldEffects = []; // 供 undo 同步 buffer
  let removedEnriched = null; // 删除时带完整正文的快照

  if (type === 'moveObjects') {
    const ids = expandSelectionWithGroups(spatial, cmd.ids || []);
    const dx = Number(cmd.dx) || 0;
    const dy = Number(cmd.dy) || 0;
    let moved = 0;
    spatial.objects = spatial.objects.map((o) => {
      if (!ids.includes(o.objectId) || o.locked) return o;
      moved += 1;
      return { ...o, x: o.x + dx, y: o.y + dy };
    });
    if (!moved || (!dx && !dy)) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    label = '移动卡片';
  } else if (type === 'resizeObject') {
    const obj = spatial.objects.find((o) => o.objectId === cmd.objectId);
    if (!obj || obj.locked) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    const w = Math.max(80, Number(cmd.w) || obj.w);
    const h = Math.max(60, Number(cmd.h) || obj.h);
    if (w === obj.w && h === obj.h) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    spatial.objects = spatial.objects.map((o) => (
      o.objectId === cmd.objectId ? { ...o, w, h } : o
    ));
    label = '调整大小';
  } else if (type === 'setLocked') {
    const ids = new Set(cmd.ids || []);
    let changed = 0;
    spatial.objects = spatial.objects.map((o) => {
      if (!ids.has(o.objectId)) return o;
      if (Boolean(o.locked) === Boolean(cmd.locked)) return o;
      changed += 1;
      return { ...o, locked: Boolean(cmd.locked) };
    });
    if (!changed) return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    label = cmd.locked ? '锁定' : '解锁';
  } else if (type === 'bringForward' || type === 'sendBackward' || type === 'bringToFront' || type === 'sendToBack') {
    const ids = new Set(cmd.ids || []);
    const zs = spatial.objects.map((o) => o.z || 0);
    const maxZ = Math.max(0, ...zs);
    const minZ = Math.min(0, ...zs);
    let changed = 0;
    spatial.objects = spatial.objects.map((o) => {
      if (!ids.has(o.objectId) || o.locked) return o;
      changed += 1;
      if (type === 'bringForward') return { ...o, z: (o.z || 0) + 1 };
      if (type === 'sendBackward') return { ...o, z: (o.z || 0) - 1 };
      if (type === 'bringToFront') return { ...o, z: maxZ + 1 };
      return { ...o, z: minZ - 1 };
    });
    if (!changed) return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    label = ({
      bringForward: '上移一层',
      sendBackward: '下移一层',
      bringToFront: '置顶',
      sendToBack: '置底',
    })[type];
  } else if (type === 'updateText') {
    const obj = spatial.objects.find((o) => o.objectId === cmd.objectId);
    if (!obj || obj.locked) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    content = true;
    const value = String(cmd.value ?? '');
    if (obj.kind === 'shot') {
      const field = cmd.field || 'prompt';
      const prev = field === 'prompt' ? (obj.prompt || obj._proj?.prompt || '') : (obj.text || obj._proj?.text || '');
      if (prev === value) {
        return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
      }
      spatial.objects = spatial.objects.map((o) => (
        o.objectId === cmd.objectId
          ? { ...o, [field]: value, edited: true, _proj: { ...o._proj, [field]: value } }
          : o
      ));
      contentPatches.push({
        kind: 'shot',
        shotId: obj.shotId || obj.objectId,
        [field === 'text' ? 'sourceText' : field]: value,
      });
      fieldEffects.push({
        type: 'prompt',
        shotId: obj.shotId || obj.objectId,
        field,
        from: prev,
        to: value,
      });
    } else if (obj.kind === 'note' || obj.kind === 'text') {
      const field = cmd.field === 'label' ? 'label' : 'text';
      const prev = field === 'label' ? (obj.label || '') : (obj.text || '');
      if (prev === value) {
        return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
      }
      spatial.objects = spatial.objects.map((o) => (
        o.objectId === cmd.objectId
          ? { ...o, [field]: value }
          : o
      ));
      fieldEffects.push({
        type: 'note', objectId: obj.objectId, field, from: prev, to: value,
      });
    } else if (obj.kind === 'script') {
      const prev = obj.text || obj._proj?.text || '';
      if (prev === value) {
        return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
      }
      spatial.objects = spatial.objects.map((o) => (
        o.objectId === cmd.objectId ? { ...o, text: value, _proj: { text: value } } : o
      ));
      contentPatches.push({ kind: 'script', text: value });
      fieldEffects.push({ type: 'script', from: prev, to: value });
    } else {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    label = '编辑文本';
  } else if (type === 'addNote') {
    content = true;
    const objectId = cmd.objectId || nextId('note', spatial);
    const noteZone = computeZones(state.project).notes;
    spatial.objects = [
      ...spatial.objects,
      {
        objectId,
        kind: 'note',
        label: cmd.label || '便签',
        text: cmd.text || '',
        x: Number.isFinite(cmd.x) ? cmd.x : noteZone.x,
        y: Number.isFinite(cmd.y) ? cmd.y : noteZone.y,
        w: NOTE_W,
        h: NOTE_H,
        z: 50 + spatial.objects.length,
        locked: false,
        groupId: null,
        source: { type: 'note' },
        editable: true,
      },
    ];
    fieldEffects.push({ type: 'noteAdd', objectId });
    label = '新增便签';
  } else if (type === 'addShot') {
    content = true;
    const shotId = cmd.shotId || nextId('shot', spatial);
    const pos = layoutSlot(
      computeZones(state.project).shots,
      (state.project.shots || []).length,
      DEFAULT_CARD_W + 20,
      DEFAULT_CARD_H + 40,
      3,
    );
    spatial.objects = [
      ...spatial.objects,
      {
        objectId: shotId,
        kind: 'shot',
        label: shotId,
        text: cmd.text || '',
        prompt: cmd.prompt || `【演示·本地】${shotId}`,
        x: Number.isFinite(cmd.x) ? cmd.x : pos.x,
        y: Number.isFinite(cmd.y) ? cmd.y : pos.y,
        w: DEFAULT_CARD_W + 20,
        h: DEFAULT_CARD_H + 40,
        z: 100 + spatial.objects.length,
        locked: false,
        groupId: null,
        source: { type: 'shot', shotId },
        shotId,
        editable: true,
        characterIds: [],
      },
    ];
    contentPatches.push({
      kind: 'shot',
      shotId,
      add: true,
      prompt: cmd.prompt || `【演示·本地】${shotId}`,
      sourceText: cmd.text || '',
    });
    label = '新增镜头';
  } else if (type === 'deleteObjects') {
    const ids = new Set(expandSelectionWithGroups(spatial, cmd.ids || []));
    for (const o of spatial.objects) {
      if (o.locked) ids.delete(o.objectId);
    }
    if (!ids.size) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    content = true;
    const removedRaw = spatial.objects.filter((o) => ids.has(o.objectId));
    // 删除镜头时保存完整权威正文，供撤销恢复（不能靠 stripProjection 空壳）
    const removed = removedRaw.map((o) => {
      if (o.kind === 'shot') {
        const shot = (state.project.shots || []).find((s) => s.shotId === (o.shotId || o.objectId));
        return {
          ...clone(o),
          prompt: shot?.prompt ?? o.prompt ?? o._proj?.prompt ?? '',
          text: shot?.sourceText ?? o.text ?? o._proj?.text ?? '',
          characterIds: clone(shot?.characterIds || o.characterIds || []),
          _shot: shot ? clone(shot) : {
            shotId: o.shotId || o.objectId,
            prompt: o.prompt || o._proj?.prompt || '',
            sourceText: o.text || o._proj?.text || '',
            characterIds: clone(o.characterIds || []),
            editable: true,
            edited: true,
          },
        };
      }
      if (o.kind === 'note' || o.kind === 'text') return clone(o);
      return clone(o);
    });
    spatial.objects = spatial.objects.filter((o) => !ids.has(o.objectId));
    spatial.edges = (spatial.edges || []).filter((e) => !ids.has(e.from) && !ids.has(e.to));
    spatial.groups = (spatial.groups || []).filter((g) => (
      spatial.objects.some((o) => o.groupId === g.groupId)
    ));
    const hidden = new Set(spatial.hiddenObjectIds || state.project?.spatial?.hiddenObjectIds || []);
    for (const o of removed) {
      if (o.kind === 'shot') {
        contentPatches.push({ kind: 'removeShot', shotId: o.shotId || o.objectId });
        fieldEffects.push({
          type: 'shotRemove',
          shotId: o.shotId || o.objectId,
          snapshot: clone(o._shot),
        });
      } else if (o.kind === 'note' || o.kind === 'text') {
        fieldEffects.push({ type: 'noteRemove', objectId: o.objectId, snapshot: clone(o) });
      } else if (o.kind === 'result') {
        // 成果卡：画布隐藏，保留 results／generationHistory
        hidden.add(o.objectId);
        fieldEffects.push({ type: 'resultHide', objectId: o.objectId });
      }
    }
    spatial.hiddenObjectIds = [...hidden];
    removedEnriched = removed;
    label = `删除 ${removed.length} 项`;
  } else if (type === 'deleteEdges') {
    const eids = new Set(cmd.edgeIds || []);
    const candidates = (spatial.edges || []).filter((e) => eids.has(e.edgeId));
    if (!candidates.length) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    // 生成来源关系不可删除
    const immutable = candidates.filter((e) => e.relation === 'shot->result');
    if (immutable.length && immutable.length === candidates.length) {
      return {
        state,
        dirty: false,
        layoutDirty: false,
        historyEntry: null,
        error: '生成来源关系不可删除（表示真实出图来源）',
        noop: true,
      };
    }
    const removed = candidates.filter((e) => e.relation !== 'shot->result');
    if (!removed.length) {
      return {
        state,
        dirty: false,
        layoutDirty: false,
        historyEntry: null,
        error: '生成来源关系不可删除（表示真实出图来源）',
        noop: true,
      };
    }
    const removeIds = new Set(removed.map((e) => e.edgeId));
    spatial.edges = (spatial.edges || []).filter((e) => !removeIds.has(e.edgeId));
    spatial.suppressedEdges = uniqueIds([
      ...(spatial.suppressedEdges || state.project?.spatial?.suppressedEdges || []),
      ...removed.map((e) => edgeKey(e)),
    ]);
    content = true;
    for (const e of removed) {
      if (e.relation === 'reference->shot') {
        const fromObj = spatial.objects.find((o) => o.objectId === e.from)
          || (state.spatial?.objects || []).find((o) => o.objectId === e.from);
        const cid = fromObj?.source?.characterId;
        const shotId = e.to;
        if (cid && shotId) {
          // 成员级解除：禁止再写整表 characterIds，避免 redo 覆盖 live 后来新增角色
          contentPatches.push({ kind: 'clearCharacter', shotId, characterId: cid });
        }
      }
    }
    fieldEffects.push({ type: 'edgeRemove', edges: clone(removed) });
    label = '删除关系';
  } else if (type === 'addEdge') {
    const check = validateEdge(spatial, cmd.from, cmd.to, cmd.relation, state.project);
    if (!check.ok) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, error: check.reason };
    }
    content = true;
    const edge = {
      edgeId: cmd.edgeId || nextId('edge', spatial),
      from: cmd.from,
      to: cmd.to,
      relation: cmd.relation,
      label: check.label,
    };
    spatial.edges = [...(spatial.edges || []), edge];
    fieldEffects.push({ type: 'edgeAdd', edge });
    label = `连接：${check.label}`;
  } else if (type === 'duplicate') {
    content = true;
    const ids = expandSelectionWithGroups(spatial, cmd.ids || []);
    const created = [];
    for (const id of ids) {
      const src = spatial.objects.find((o) => o.objectId === id);
      if (!src || src.kind === 'result' || src.kind === 'reference') continue;
      if (src.kind === 'shot') {
        const shotId = nextId('shot', { ...spatial, objects: [...spatial.objects, ...created] });
        created.push({
          ...clone(src),
          objectId: shotId,
          shotId,
          source: { type: 'shot', shotId },
          x: src.x + 24,
          y: src.y + 24,
          label: shotId,
          edited: true,
        });
        contentPatches.push({
          kind: 'shot',
          shotId,
          add: true,
          prompt: src.prompt || src._proj?.prompt || '',
          sourceText: src.text || src._proj?.text || '',
        });
      } else if (src.kind === 'note' || src.kind === 'text') {
        const objectId = nextId(src.kind, { ...spatial, objects: [...spatial.objects, ...created] });
        created.push({
          ...clone(src),
          objectId,
          x: src.x + 24,
          y: src.y + 24,
          groupId: null,
        });
      }
    }
    if (!created.length) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    }
    spatial.objects = [...spatial.objects, ...created];
    label = `复制 ${created.length} 项`;
    const entry = {
      label,
      content: true,
      layoutChanges: [],
      contentPatches: clone(contentPatches),
      fieldEffects: [{ type: 'duplicate', createdIds: created.map((c) => c.objectId) }],
      addedObjects: clone(created.map(pickLayout)),
      removedObjectIds: [],
      edgeChanges: { added: [], removed: [] },
    };
    const nextState = applyPatchesToState(state, {
      spatial,
      contentPatches,
      content: true,
      layout: true,
      historyEntry: entry,
    });
    nextState.viewport = {
      ...nextState.viewport,
      selectedIds: created.map((c) => c.objectId),
    };
    return {
      state: nextState,
      dirty: true,
      layoutDirty: true,
      historyEntry: { label },
      createdIds: created.map((c) => c.objectId),
      fieldEffects: entry.fieldEffects,
    };
  } else if (type === 'group') {
    const ids = [...new Set(cmd.ids || [])];
    if (ids.length < 2) {
      return { state, dirty: false, layoutDirty: false, historyEntry: null, error: '至少选中两项才能分组' };
    }
    const groupId = cmd.groupId || nextId('group', spatial);
    spatial.groups = [...(spatial.groups || []), { groupId, label: cmd.label || '分组' }];
    spatial.objects = spatial.objects.map((o) => (
      ids.includes(o.objectId) && !o.locked ? { ...o, groupId } : o
    ));
    label = '分组';
  } else if (type === 'ungroup') {
    const gids = new Set(cmd.groupIds || []);
    if (!gids.size) {
      for (const id of cmd.ids || []) {
        const o = spatial.objects.find((x) => x.objectId === id);
        if (o?.groupId) gids.add(o.groupId);
      }
    }
    if (!gids.size) return { state, dirty: false, layoutDirty: false, historyEntry: null, noop: true };
    spatial.objects = spatial.objects.map((o) => (
      o.groupId && gids.has(o.groupId) ? { ...o, groupId: null } : o
    ));
    spatial.groups = (spatial.groups || []).filter((g) => !gids.has(g.groupId));
    label = '解组';
  } else if (type === 'reproject') {
    // 从最新主本重新投影，保留布局
    const reproj = hydrateProjection(projectSpatial(state.project), state.project);
    return {
      state: { ...state, spatial: reproj, project: { ...state.project, spatial: stripProjection(reproj) } },
      dirty: false,
      layoutDirty: false,
      historyEntry: null,
    };
  } else {
    return { state, dirty: false, layoutDirty: false, historyEntry: null, error: `未知命令 ${type}` };
  }

  const afterStrip = stripProjection(spatial);
  afterStrip.suppressedEdges = uniqueIds(spatial.suppressedEdges || beforeSpatial.suppressedEdges || []);
  afterStrip.hiddenObjectIds = uniqueIds(spatial.hiddenObjectIds || beforeSpatial.hiddenObjectIds || []);
  const layoutChanges = diffLayoutEntry(beforeSpatial.objects, afterStrip.objects, afterStrip.objects.map((o) => o.objectId));
  const beforeIds = new Set(beforeSpatial.objects.map((o) => o.objectId));
  const afterIds = new Set(afterStrip.objects.map((o) => o.objectId));
  const addedObjects = afterStrip.objects.filter((o) => !beforeIds.has(o.objectId));
  const removedObjects = removedEnriched
    || beforeSpatial.objects.filter((o) => !afterIds.has(o.objectId));
  const beforeEdges = beforeSpatial.edges || [];
  const afterEdges = afterStrip.edges || [];
  const beforeEdgeIds = new Set(beforeEdges.map((e) => e.edgeId));
  const afterEdgeIds = new Set(afterEdges.map((e) => e.edgeId));

  const entry = {
    label,
    content,
    layoutChanges,
    contentPatches: clone(contentPatches),
    fieldEffects: clone(fieldEffects),
    addedObjects: clone(addedObjects),
    removedObjects: clone(removedObjects),
    edgeChanges: {
      added: clone(afterEdges.filter((e) => !beforeEdgeIds.has(e.edgeId))),
      removed: clone(beforeEdges.filter((e) => !afterEdgeIds.has(e.edgeId))),
    },
    groupBefore: clone(beforeSpatial.groups || []),
    groupAfter: clone(afterStrip.groups || []),
    suppressedEdges: clone(afterStrip.suppressedEdges || []),
    hiddenObjectIds: clone(afterStrip.hiddenObjectIds || []),
  };

  const nextState = applyPatchesToState(state, {
    spatial,
    contentPatches,
    content,
    layout: true,
    historyEntry: entry,
  });
  return {
    state: nextState,
    dirty: true,
    layoutDirty: true,
    historyEntry: { label, content },
    fieldEffects,
  };
}

function applyLayoutChanges(objects, changes, direction) {
  const map = new Map(changes.map((c) => [c.objectId, c]));
  return objects.map((o) => {
    const c = map.get(o.objectId);
    if (!c) return o;
    const next = { ...o };
    for (const k of LAYOUT_KEYS) {
      if (c[k]) next[k] = direction === 'undo' ? c[k].from : c[k].to;
    }
    return next;
  });
}

function invertContentPatches(patches) {
  // undo：反向 patch；add↔remove；文本回到 from（存于 fieldEffects）
  return patches;
}

export function undo(state) {
  const past = state.history?.past || [];
  if (!past.length) return { state, dirty: false, fieldEffects: [] };
  const entry = past[past.length - 1];
  let spatial = stripProjection(state.spatial);
  spatial.objects = applyLayoutChanges(spatial.objects, entry.layoutChanges || [], 'undo');

  // 恢复被删对象／移除新增对象
  if (entry.removedObjects?.length) {
    spatial.objects = [...spatial.objects, ...clone(entry.removedObjects)];
  }
  if (entry.addedObjects?.length) {
    const drop = new Set(entry.addedObjects.map((o) => o.objectId));
    spatial.objects = spatial.objects.filter((o) => !drop.has(o.objectId));
  }
  if (entry.edgeChanges) {
    const dropAdd = new Set((entry.edgeChanges.added || []).map((e) => e.edgeId));
    spatial.edges = (spatial.edges || []).filter((e) => !dropAdd.has(e.edgeId));
    spatial.edges = [...spatial.edges, ...clone(entry.edgeChanges.removed || [])];
  }
  if (entry.groupBefore) spatial.groups = clone(entry.groupBefore);

  // 内容：按 fieldEffects／成员级绑定反向写权威主本，而不是整包旧 spatial
  const contentPatches = [];
  const fieldEffects = [];
  for (const fx of entry.fieldEffects || []) {
    if (fx.type === 'prompt') {
      contentPatches.push({
        kind: 'shot',
        shotId: fx.shotId,
        [fx.field === 'text' ? 'sourceText' : fx.field]: fx.from,
      });
      fieldEffects.push({ ...fx, value: fx.from, undo: true });
    } else if (fx.type === 'script') {
      contentPatches.push({ kind: 'script', text: fx.from });
      fieldEffects.push({ ...fx, value: fx.from, undo: true });
    } else if (fx.type === 'shotRemove') {
      const snapObj = (entry.removedObjects || []).find((o) => (o.shotId || o.objectId) === fx.shotId);
      const shot = fx.snapshot || snapObj?._shot || null;
      contentPatches.push({
        kind: 'shot',
        shotId: fx.shotId,
        add: true,
        prompt: shot?.prompt ?? snapObj?.prompt ?? '',
        sourceText: shot?.sourceText ?? snapObj?.text ?? '',
        characterIds: clone(shot?.characterIds || snapObj?.characterIds || []),
        _shot: shot ? clone(shot) : undefined,
      });
      fieldEffects.push({ ...fx, undo: true });
    } else if (fx.type === 'resultHide') {
      // 撤销隐藏：从 hidden 去掉
      fieldEffects.push({ ...fx, undo: true });
    } else if (fx.type === 'duplicate') {
      for (const id of fx.createdIds || []) {
        contentPatches.push({ kind: 'removeShot', shotId: id });
      }
      fieldEffects.push({ ...fx, undo: true });
    } else {
      fieldEffects.push({ ...fx, undo: true });
    }
  }
  // 成员级：clearCharacter → restoreCharacter；忽略旧式整表 characterIds 回放
  for (const patch of entry.contentPatches || []) {
    if (patch.kind === 'clearCharacter' && patch.shotId && patch.characterId) {
      contentPatches.push({
        kind: 'restoreCharacter',
        shotId: patch.shotId,
        characterId: patch.characterId,
      });
    }
  }
  void invertContentPatches;

  let next = applyPatchesToState(state, {
    spatial: hydrateProjection(spatial, state.project),
    contentPatches,
    content: Boolean(entry.content),
    layout: true,
    historyEntry: null,
  });
  // 对 duplicate undo 后需再投影去掉镜头卡
  next = {
    ...next,
    history: {
      past: past.slice(0, -1),
      future: [entry, ...(state.history.future || [])],
      limit: state.history.limit,
    },
  };
  // 重新投影以合并权威；撤销隐藏／压制边
  let spat = stripProjection(projectSpatial(next.project));
  if (entry.fieldEffects?.some((fx) => fx.type === 'resultHide')) {
    const unhide = new Set(
      (entry.fieldEffects || []).filter((fx) => fx.type === 'resultHide').map((fx) => fx.objectId),
    );
    spat.hiddenObjectIds = (spat.hiddenObjectIds || []).filter((id) => !unhide.has(id));
    next.project = {
      ...next.project,
      spatial: { ...next.project.spatial, hiddenObjectIds: spat.hiddenObjectIds },
    };
  }
  if (entry.edgeChanges?.removed?.length) {
    const restoreKeys = new Set(entry.edgeChanges.removed.map((e) => edgeKey(e)));
    spat.suppressedEdges = (next.project.spatial?.suppressedEdges || [])
      .filter((k) => !restoreKeys.has(k));
    next.project = {
      ...next.project,
      spatial: { ...next.project.spatial, suppressedEdges: spat.suppressedEdges },
    };
  }
  next.spatial = hydrateProjection(projectSpatial(next.project), next.project);
  next.project = { ...next.project, spatial: stripProjection(next.spatial) };
  next.pendingDelta = pendingDeltaFromHistoryEntry(entry, 'undo');
  return { state: next, dirty: true, layoutDirty: true, fieldEffects };
}

export function redo(state) {
  const future = state.history?.future || [];
  if (!future.length) return { state, dirty: false, fieldEffects: [] };
  const entry = future[0];
  // 重放：用原 contentPatches + layoutChanges
  let spatial = stripProjection(state.spatial);
  spatial.objects = applyLayoutChanges(spatial.objects, entry.layoutChanges || [], 'redo');
  if (entry.addedObjects?.length) {
    spatial.objects = [...spatial.objects, ...clone(entry.addedObjects)];
  }
  if (entry.removedObjects?.length) {
    const drop = new Set(entry.removedObjects.map((o) => o.objectId));
    spatial.objects = spatial.objects.filter((o) => !drop.has(o.objectId));
  }
  if (entry.edgeChanges) {
    const dropRem = new Set((entry.edgeChanges.removed || []).map((e) => e.edgeId));
    spatial.edges = (spatial.edges || []).filter((e) => !dropRem.has(e.edgeId));
    spatial.edges = [...spatial.edges, ...clone(entry.edgeChanges.added || [])];
  }
  if (entry.groupAfter) spatial.groups = clone(entry.groupAfter);

  const fieldEffects = (entry.fieldEffects || []).map((fx) => ({
    ...fx,
    value: fx.to,
    redo: true,
  }));

  // 重放绑定时只用成员级 clearCharacter；丢弃旧式整表 characterIds
  const redoPatches = (entry.contentPatches || []).filter((p) => !(
    p.kind === 'shot'
    && p.characterIds !== undefined
    && !p.add
    && (entry.contentPatches || []).some(
      (c) => c.kind === 'clearCharacter' && c.shotId === p.shotId,
    )
  ));
  let next = applyPatchesToState(state, {
    spatial: hydrateProjection(spatial, state.project),
    contentPatches: redoPatches,
    content: Boolean(entry.content),
    layout: true,
    historyEntry: null,
  });
  next = {
    ...next,
    history: {
      past: [...(state.history.past || []), entry],
      future: future.slice(1),
      limit: state.history.limit,
    },
  };
  next.spatial = hydrateProjection(projectSpatial(next.project), next.project);
  next.project = { ...next.project, spatial: stripProjection(next.spatial) };
  next.pendingDelta = pendingDeltaFromHistoryEntry(entry, 'forward');
  return { state: next, dirty: true, layoutDirty: true, fieldEffects };
}

/**
 * 合并权威工程到编辑器：保留历史与视口；刷新投影。
 */
export function rebaseEditorToProject(editor, liveProject) {
  const spatial = hydrateProjection(projectSpatial(liveProject), liveProject);
  return {
    ...editor,
    project: { ...liveProject, spatial: stripProjection(spatial) },
    spatial,
    contentRevision: Number(liveProject?.contentRevision) || editor.contentRevision || 0,
    layoutRevision: Number(liveProject?.layoutRevision) || editor.layoutRevision || 0,
  };
}

/**
 * 保存／onDirty 合并：以 live 权威为底，只应用 editor.pendingDelta 中真正改过的字段／对象。
 * 未改 shot 正文无写回权；不得因 editor 缺少对象而删除 live 后到成果／参考。
 */
export function mergeEditorIntoLiveProject(liveProject, editor) {
  const live = clone(liveProject) || {};
  const delta = editor?.pendingDelta;
  // 无增量：不改 live（列表新稿／后到媒体保持）
  if (!delta?.touched) {
    return live;
  }

  let next = live;
  next.results = clone(live.results || []);
  next.generationHistory = clone(live.generationHistory || []);
  next.canvas = {
    ...(live.canvas || {}),
    references: clone(live.canvas?.references || []),
  };

  // 1) 仅应用明确 shot 字段补丁
  const shotPatches = delta.shotPatches || {};
  next.shots = (next.shots || []).map((s) => {
    const p = shotPatches[s.shotId];
    if (!p || delta.removedShotIds?.includes(s.shotId)) return s;
    const out = { ...s };
    if (p.prompt !== undefined) {
      out.prompt = p.prompt;
      out.edited = true;
    }
    if (p.sourceText !== undefined) {
      out.sourceText = p.sourceText;
      out.edited = true;
    }
    if (p.characterIds !== undefined) {
      out.characterIds = clone(p.characterIds);
      out.edited = true;
    }
    return out;
  });
  for (const [shotId, p] of Object.entries(shotPatches)) {
    if (!p?.add) continue;
    if (delta.removedShotIds?.includes(shotId)) continue;
    if ((next.shots || []).some((s) => s.shotId === shotId)) continue;
    if (p._shot) {
      next.shots = [...(next.shots || []), {
        ...clone(p._shot),
        shotId,
        prompt: p.prompt ?? p._shot.prompt ?? '',
        sourceText: p.sourceText ?? p._shot.sourceText ?? '',
        characterIds: clone(p.characterIds || p._shot.characterIds || []),
      }];
    } else {
      next.shots = [...(next.shots || []), {
        shotId,
        order: (next.shots || []).length + 1,
        sourceText: p.sourceText || '',
        prompt: p.prompt || '',
        characterIds: clone(p.characterIds || []),
        editable: true,
        edited: true,
      }];
    }
  }

  // 2) 删除镜头（用户明确删除）
  if (delta.removedShotIds?.length) {
    const drop = new Set(delta.removedShotIds);
    next.shots = (next.shots || []).filter((s) => !drop.has(s.shotId));
  }

  // 3) 解除／恢复参考绑定（同 delta 内恢复优先；只动本次角色，保留 live 其它绑定）
  const restoreBindKeys = new Set(
    (delta.restoreCharacterBindings || []).map((b) => bindingKey(b)),
  );
  for (const b of delta.clearCharacterBindings || []) {
    if (restoreBindKeys.has(bindingKey(b))) continue;
    next.shots = (next.shots || []).map((s) => (
      s.shotId === b.shotId
        ? {
          ...s,
          characterIds: (s.characterIds || []).filter((id) => id !== b.characterId),
          edited: true,
        }
        : s
    ));
  }
  for (const b of delta.restoreCharacterBindings || []) {
    next.shots = (next.shots || []).map((s) => {
      if (s.shotId !== b.shotId) return s;
      const ids = s.characterIds || [];
      if (ids.includes(b.characterId)) return s;
      return { ...s, characterIds: [...ids, b.characterId], edited: true };
    });
  }

  if (delta.scriptText !== undefined) {
    next.meta = { ...(next.meta || {}), scriptText: delta.scriptText };
  }

  // 4) tombstone：先合并压制／隐藏，再应用本次逆向解除（不得整包覆盖 live）
  const unsuppress = new Set(delta.unsuppressEdgeKeys || []);
  const unhide = new Set(delta.unhideResultIds || []);
  const suppressed = uniqueIds([
    ...(live.spatial?.suppressedEdges || []),
    ...(delta.suppressedEdgeKeys || []),
  ]).filter((k) => !unsuppress.has(k));
  const hidden = uniqueIds([
    ...(live.spatial?.hiddenObjectIds || []),
    ...(delta.hiddenResultIds || []),
  ]).filter((id) => !unhide.has(id));

  // 5) 投影 live 权威，再叠布局／便签／用户边
  let spatial = stripProjection(projectSpatial({
    ...next,
    spatial: {
      ...(live.spatial || {}),
      suppressedEdges: suppressed,
      hiddenObjectIds: hidden,
    },
  }));
  spatial.suppressedEdges = suppressed;
  spatial.hiddenObjectIds = hidden;

  const layMap = delta.layoutById || {};
  spatial.objects = spatial.objects.map((o) => {
    const lay = layMap[o.objectId];
    if (!lay) return o;
    return {
      ...o,
      x: lay.x ?? o.x,
      y: lay.y ?? o.y,
      w: lay.w ?? o.w,
      h: lay.h ?? o.h,
      z: lay.z ?? o.z,
      locked: lay.locked ?? o.locked,
      groupId: lay.groupId !== undefined ? lay.groupId : o.groupId,
    };
  });

  // 便签：upsert 正文／标题；删除
  const removedNotes = new Set(delta.removedNoteIds || []);
  spatial.objects = spatial.objects.filter((o) => !(
    (o.kind === 'note' || o.kind === 'text') && removedNotes.has(o.objectId)
  ));
  for (const [id, note] of Object.entries(delta.notesById || {})) {
    if (removedNotes.has(id)) continue;
    const lay = layMap[id] || {};
    const existing = spatial.objects.find((o) => o.objectId === id);
    const mergedNote = {
      objectId: id,
      kind: note.kind || existing?.kind || 'note',
      label: note.label ?? existing?.label ?? '便签',
      text: note.text ?? existing?.text ?? '',
      x: lay.x ?? note.x ?? existing?.x ?? ZONE.notes.x,
      y: lay.y ?? note.y ?? existing?.y ?? ZONE.notes.y,
      w: lay.w ?? note.w ?? existing?.w ?? NOTE_W,
      h: lay.h ?? note.h ?? existing?.h ?? NOTE_H,
      z: lay.z ?? note.z ?? existing?.z ?? 50,
      locked: lay.locked ?? note.locked ?? existing?.locked ?? false,
      groupId: lay.groupId !== undefined
        ? lay.groupId
        : (note.groupId !== undefined ? note.groupId : (existing?.groupId ?? null)),
      source: note.source || existing?.source || { type: 'note' },
      editable: true,
    };
    if (existing) {
      spatial.objects = spatial.objects.map((o) => (o.objectId === id ? mergedNote : o));
    } else {
      spatial.objects.push(mergedNote);
    }
  }

  // 用户边：去掉明确删除的，加上新增的
  const removedEdgeIds = new Set(delta.removedEdgeIds || []);
  spatial.edges = (spatial.edges || []).filter((e) => !removedEdgeIds.has(e.edgeId));
  for (const e of delta.addedEdges || []) {
    if (removedEdgeIds.has(e.edgeId)) continue;
    if (suppressed.includes(edgeKey(e))) continue;
    if (!(spatial.edges || []).some((x) => x.edgeId === e.edgeId)) {
      spatial.edges = [...(spatial.edges || []), clone(e)];
    }
  }

  if (delta.groups) spatial.groups = clone(delta.groups);

  // 布局坐标写回 refs（仅 layout 触及的）
  next.canvas.references = next.canvas.references.map((r, i) => {
    const id = refObjectId(r, i);
    const lay = layMap[id];
    return lay && lay.x != null ? { ...r, x: lay.x, y: lay.y } : r;
  });

  next = syncLayoutToProject(next, spatial, []);
  next.spatial = {
    ...stripProjection(spatial),
    suppressedEdges: suppressed,
    hiddenObjectIds: hidden,
  };
  // 最终再投影一次，确保权威内容与 tombstone 一致
  next.spatial = stripProjection(projectSpatial(next));

  next.contentRevision = Math.max(
    Number(live.contentRevision) || 0,
    Number(editor?.contentRevision) || 0,
  );
  next.layoutRevision = Math.max(
    Number(live.layoutRevision) || 0,
    Number(editor?.layoutRevision) || 0,
  );
  return next;
}

export function hitTest(spatial, worldX, worldY) {
  const objs = [...(spatial.objects || [])].sort((a, b) => (b.z || 0) - (a.z || 0));
  for (const o of objs) {
    if (
      worldX >= o.x && worldX <= o.x + (o.w || DEFAULT_CARD_W)
      && worldY >= o.y && worldY <= o.y + (o.h || DEFAULT_CARD_H)
    ) {
      return o;
    }
  }
  return null;
}

export function objectsInRect(spatial, rect) {
  const x1 = Math.min(rect.x, rect.x + rect.w);
  const y1 = Math.min(rect.y, rect.y + rect.h);
  const x2 = Math.max(rect.x, rect.x + rect.w);
  const y2 = Math.max(rect.y, rect.y + rect.h);
  return (spatial.objects || []).filter((o) => {
    const ox2 = o.x + (o.w || DEFAULT_CARD_W);
    const oy2 = o.y + (o.h || DEFAULT_CARD_H);
    return o.x < x2 && ox2 > x1 && o.y < y2 && oy2 > y1;
  });
}

export function relationOptions() {
  return Object.entries(RELATION_RULES).map(([key, rule]) => ({
    relation: key,
    label: rule.label,
    from: rule.from,
    to: rule.to,
  }));
}

export function measureCommandBatch(objectsCount, edgesCount, rounds = 20) {
  const objects = [];
  for (let i = 0; i < objectsCount; i += 1) {
    objects.push({
      objectId: `o${i}`,
      kind: i % 5 === 0 ? 'shot' : 'note',
      label: `o${i}`,
      text: 'x',
      x: (i % 40) * 30,
      y: Math.floor(i / 40) * 30,
      w: 100,
      h: 80,
      z: i,
      locked: false,
      groupId: null,
      source: { type: 'note' },
      editable: true,
      shotId: i % 5 === 0 ? `o${i}` : undefined,
    });
  }
  const edges = [];
  for (let i = 0; i < edgesCount; i += 1) {
    const from = objects[i % objectsCount]?.objectId;
    const to = objects[(i * 7) % objectsCount]?.objectId;
    if (from && to && from !== to) {
      edges.push({ edgeId: `e${i}`, from, to, relation: 'text->shot', label: 't' });
    }
  }
  let state = createEditorState({
    schema: 'ai.project.v1',
    spatial: { schema: SPATIAL_SCHEMA, objects, edges, groups: [] },
    shots: objects.filter((o) => o.kind === 'shot').map((o) => ({
      shotId: o.shotId, prompt: '', sourceText: '', characterIds: [],
    })),
    canvas: { references: [] },
    results: [],
  });
  const t0 = Date.now();
  for (let r = 0; r < rounds; r += 1) {
    const ids = objects.slice(0, Math.min(12, objects.length)).map((o) => o.objectId);
    state = applyCommand(state, { type: 'moveObjects', ids, dx: 1, dy: 0 }).state;
  }
  const ms = Date.now() - t0;
  return { ms, rounds, objectsCount, edgesCount, avgMs: ms / rounds };
}

export const CANVAS_CONSTANTS = Object.freeze({
  SPATIAL_SCHEMA,
  MIN_ZOOM,
  MAX_ZOOM,
  DEFAULT_CARD_W,
  DEFAULT_CARD_H,
  RELATION_RULES,
  ZONE,
});
