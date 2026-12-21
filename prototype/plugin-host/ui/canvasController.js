/**
 * FIX08 画布控制器（第二轮）：
 * 保留历史；pointercancel 回滚；blur 清 Space；层级与删线可点。
 */

import {
  createEditorState,
  applyCommand,
  undo,
  redo,
  screenToWorld,
  zoomAt,
  fitAll,
  focusSelection,
  setZoomPercent,
  hitTest,
  objectsInRect,
  materializeSpatialEdit,
  clampZoom,
  relationOptions,
  validateEdge,
  rebaseEditorToProject,
  mergeEditorIntoLiveProject,
  hydrateProjection,
  projectSpatial,
  stripProjection,
  consumePendingDelta,
  expandSelectionWithGroups,
} from './canvasModel.js';
import {
  ensureCanvasDom,
  renderToolbar,
  renderWorld,
  renderEdges,
  applyStageTransform,
  renderInspector,
  renderStatus,
  renderMinimap,
  setMarquee,
} from './canvasView.js';
import {
  loadViewport,
  saveViewport,
} from './canvasPersistence.js';

function isEditableTarget(t) {
  if (!t) return false;
  const el = t.nodeType === 3 ? t.parentElement : t;
  if (!el?.closest) return false;
  return Boolean(el.closest('textarea, input, [contenteditable="true"]'));
}

function isComposingEvent(e) {
  return Boolean(e?.isComposing || e?.keyCode === 229);
}

export function createCanvasController(options = {}) {
  const opts = { ...options };
  let disposed = false;
  let bindScope = null;
  let lifeToken = null;
  let shell = null;
  let stage = null;
  let world = null;
  let edgesSvg = null;
  let toolbar = null;
  let inspector = null;
  let statusEl = null;
  let minimap = null;
  let marquee = null;

  let editor = null;
  let readOnly = Boolean(opts.readOnly);
  let viewportKey = opts.viewportKey || null;
  let selectedEdgeId = null;
  let hoverEdgeId = null;
  let linkDraft = null;
  let spacePan = false;
  let message = '';
  let persistMessage = '';
  let pendingSave = false;
  let inspectorCollapsed = false;
  let syncMeta = {
    syncStatus: '',
    contentRevision: 0,
    layoutRevision: 0,
    workspaceRevision: null,
  };
  let drag = null;
  let dragSnapshot = null;
  let listeners = [];
  let pendingText = null;
  let paintRaf = null;
  let paintRafKind = null; // 'move' | 'pan' | 'resize' | null
  let paintRafTouchIds = null;
  let lastPointerSample = null;

  const onChange = typeof opts.onChange === 'function' ? opts.onChange : () => {};
  const onDirty = typeof opts.onDirty === 'function' ? opts.onDirty : () => {};
  const onRequestSurface = typeof opts.onRequestSurface === 'function' ? opts.onRequestSurface : null;
  const onFieldEffects = typeof opts.onFieldEffects === 'function' ? opts.onFieldEffects : () => {};
  const canEdit = () => !readOnly && !opts.permissionDenied;

  /** 实时读当前 surface，避免 mount 闭包冻结导致切换按钮文案／目标反了。 */
  function currentSurface() {
    if (typeof opts.getSurface === 'function') {
      try {
        const live = opts.getSurface();
        if (live === 'list' || live === 'canvas') return live;
      } catch { /* fall through */ }
    }
    return opts.surface === 'list' ? 'list' : 'canvas';
  }

  function bind(el, type, fn, capture) {
    if (!el) return;
    el.addEventListener(type, fn, capture);
    listeners.push([el, type, fn, capture]);
  }

  function unbindAll() {
    for (const [el, type, fn, capture] of listeners) {
      el.removeEventListener(type, fn, capture);
    }
    listeners = [];
  }

  function cancelPaintRaf() {
    if (paintRaf != null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(paintRaf);
    }
    paintRaf = null;
    paintRafKind = null;
    paintRafTouchIds = null;
  }

  function flushPaintRaf() {
    if (paintRaf == null) return;
    const kind = paintRafKind;
    const touchIds = paintRafTouchIds;
    cancelPaintRaf();
    if (!editor) return;
    if (kind === 'pan') {
      applyStageTransform(world, editor.viewport, edgesSvg);
      return;
    }
    if (kind === 'move' || kind === 'resize') {
      renderWorld(world, {
        spatial: editor.spatial,
        selectedIds: editor.viewport.selectedIds,
        readOnly: !canEdit(),
        mode: 'geometry',
        touchIds,
      });
      applyStageTransform(world, editor.viewport, edgesSvg);
      renderEdges(edgesSvg, {
        spatial: editor.spatial,
        viewport: editor.viewport,
        selectedEdgeId,
        hoverEdgeId,
        mode: 'geometry',
        touchIds,
      });
      return;
    }
    paint();
  }

  function schedulePaint(kind, touchIds = null) {
    paintRafKind = kind;
    paintRafTouchIds = touchIds;
    if (paintRaf != null) return;
    const raf = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb) => setTimeout(cb, 16);
    paintRaf = raf(() => {
      paintRaf = null;
      const k = paintRafKind;
      const ids = paintRafTouchIds;
      paintRafKind = null;
      paintRafTouchIds = null;
      if (!editor || disposed) return;
      if (k === 'pan') {
        applyStageTransform(world, editor.viewport, edgesSvg);
        return;
      }
      if (k === 'move' || k === 'resize') {
        renderWorld(world, {
          spatial: editor.spatial,
          selectedIds: editor.viewport.selectedIds,
          readOnly: !canEdit(),
          mode: 'geometry',
          touchIds: ids,
        });
        applyStageTransform(world, editor.viewport, edgesSvg);
        renderEdges(edgesSvg, {
          spatial: editor.spatial,
          viewport: editor.viewport,
          selectedEdgeId,
          hoverEdgeId,
          mode: 'geometry',
          touchIds: ids,
        });
        return;
      }
      paint();
    });
  }

  function paint({ skipWorld = false, chromeOnly = false } = {}) {
    if (!shell || !editor) return;
    const vp = editor.viewport;
    if (!chromeOnly) {
      renderToolbar(toolbar, {
        tool: vp.tool,
        zoom: vp.zoom,
        canUndo: (editor.history?.past || []).length > 0,
        canRedo: (editor.history?.future || []).length > 0,
        readOnly: !canEdit(),
        showMinimap: vp.showMinimap !== false,
        surface: currentSurface(),
        inspectorCollapsed,
      });
    }
    if (!skipWorld && !chromeOnly) {
      renderWorld(world, {
        spatial: editor.spatial,
        selectedIds: vp.selectedIds,
        readOnly: !canEdit(),
      });
    }
    applyStageTransform(world, vp, edgesSvg);
    if (!chromeOnly) {
      renderEdges(edgesSvg, {
        spatial: editor.spatial,
        viewport: vp,
        selectedEdgeId,
        hoverEdgeId,
      });
    }
    if (!chromeOnly) {
      renderInspector(inspector, {
        spatial: editor.spatial,
        selectedIds: vp.selectedIds,
        selectedEdgeId,
        readOnly: !canEdit(),
        gptNote: opts.gptNote,
        collapsed: inspectorCollapsed,
      });
    }
    if (shell) {
      shell.classList.toggle('inspector-collapsed', inspectorCollapsed);
    }
    renderStatus(statusEl, {
      message,
      persistMessage,
      pendingSave,
      readOnly: !canEdit(),
      ...syncMeta,
      contentRevision: editor.contentRevision,
      layoutRevision: editor.layoutRevision,
    });
    if (!chromeOnly) {
      const rect = stage?.getBoundingClientRect?.();
      renderMinimap(minimap, {
        spatial: editor.spatial,
        viewport: vp,
        viewW: rect?.width || 800,
        viewH: rect?.height || 500,
        visible: vp.showMinimap !== false,
      });
    }
  }

  function flushPendingText({ silent = false } = {}) {
    if (!pendingText || !canEdit()) {
      pendingText = null;
      return null;
    }
    const { objectId, field, value } = pendingText;
    pendingText = null;
    return commitCommand(
      { type: 'updateText', objectId, field, value },
      { silent },
    );
  }

  function commitCommand(cmd, { silent = false } = {}) {
    if (!editor) return null;
    if (!canEdit() && !['setViewport', 'setSelection', 'setTool', 'toggleMinimap'].includes(cmd.type)) {
      message = '观察／预览模式不能编辑学生作品';
      paint();
      return null;
    }
    if (!['setViewport', 'setSelection', 'setTool', 'toggleMinimap'].includes(cmd.type)) {
      const mat = materializeSpatialEdit(editor.project);
      if (mat.created) {
        editor = {
          ...editor,
          project: mat.project,
          spatial: hydrateProjection(mat.project.spatial, mat.project),
        };
      }
    }
    const result = applyCommand(editor, cmd);
    if (result.error) {
      message = result.error;
      paint();
      return result;
    }
    if (result.noop) {
      return result;
    }
    editor = result.state;
    if (result.dirty) {
      pendingSave = true;
      persistMessage = '';
      if (!silent) {
        onDirty({
          layoutDirty: result.layoutDirty,
          content: result.historyEntry?.content,
          project: editor.project,
          editor,
          fieldEffects: result.fieldEffects || [],
          pendingDelta: editor.pendingDelta,
        });
        onChange({ project: editor.project, editor });
        if (result.fieldEffects?.length) onFieldEffects(result.fieldEffects);
      }
    }
    message = result.historyEntry?.label || message;
    if (!silent) paint();
    return result;
  }

  function persistViewportLocal() {
    if (!viewportKey || !editor) return;
    saveViewport(viewportKey, editor.viewport, opts.viewportStorage);
  }

  function clearSpacePan() {
    spacePan = false;
  }

  function stagePoint(e) {
    const rect = stage.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function beginDragSnapshot() {
    dragSnapshot = {
      spatial: stripProjection(editor.spatial),
      viewport: { ...editor.viewport },
    };
  }

  function rollbackDragPreview({ silent = false } = {}) {
    if (!dragSnapshot || !editor) return;
    editor = {
      ...editor,
      spatial: hydrateProjection(dragSnapshot.spatial, editor.project),
      viewport: dragSnapshot.viewport,
    };
    dragSnapshot = null;
    if (!silent) paint();
  }

  function onPointerDown(e) {
    if (disposed || !editor) return;
    if (e.button != null && e.button !== 0) return;
    const t = e.target;
    if (isEditableTarget(t)) return;
    flushPendingText();

    const sp = stagePoint(e);
    const worldPt = screenToWorld(editor.viewport, sp.x, sp.y);
    const port = t.closest?.('[data-canvas-port]');
    const edgePath = t.closest?.('[data-edge-id]');
    const resize = t.closest?.('[data-canvas-resize]');
    const card = t.closest?.('.miframe-canvas-card[data-object-id]');

    if (edgePath) {
      selectedEdgeId = edgePath.getAttribute('data-edge-id');
      commitCommand({ type: 'setSelection', ids: [] });
      paint();
      return;
    }

    if (port && canEdit()) {
      const oid = port.getAttribute('data-object-id');
      const side = port.getAttribute('data-canvas-port');
      if (!linkDraft) {
        linkDraft = { from: side === 'out' ? oid : null, to: side === 'in' ? oid : null, startId: oid };
        message = '选择另一端口完成关系';
        paint({ skipWorld: true });
      } else {
        const from = linkDraft.from || (side === 'out' ? oid : linkDraft.startId);
        const to = linkDraft.to || (side === 'in' ? oid : oid);
        linkDraft = null;
        let picked = null;
        for (const opt of relationOptions()) {
          const check = validateEdge(editor.spatial, from, to, opt.relation, editor.project);
          if (check.ok) {
            picked = opt;
            break;
          }
        }
        if (picked) {
          commitCommand({ type: 'addEdge', from, to, relation: picked.relation });
          message = `已建立：${picked.label}`;
        } else {
          message = '无法建立合法关系（类型不符、重复、循环或来源不符）';
          paint();
        }
      }
      return;
    }

    if (resize && canEdit()) {
      const oid = resize.getAttribute('data-object-id');
      const obj = editor.spatial.objects.find((o) => o.objectId === oid);
      if (obj && !obj.locked) {
        beginDragSnapshot();
        drag = {
          mode: 'resize',
          objectId: oid,
          startX: sp.x,
          startY: sp.y,
          origW: obj.w,
          origH: obj.h,
          pointerId: e.pointerId,
        };
        stage.setPointerCapture?.(e.pointerId);
      }
      return;
    }

    const tool = spacePan || editor.viewport.tool === 'pan' ? 'pan' : 'select';
    if (tool === 'pan') {
      drag = {
        mode: 'pan',
        startX: sp.x,
        startY: sp.y,
        origX: editor.viewport.x,
        origY: editor.viewport.y,
        pointerId: e.pointerId,
      };
      stage.setPointerCapture?.(e.pointerId);
      return;
    }

    const hit = card
      ? editor.spatial.objects.find((o) => o.objectId === card.dataset.objectId)
      : hitTest(editor.spatial, worldPt.x, worldPt.y);

    if (hit) {
      selectedEdgeId = null;
      let ids = [...(editor.viewport.selectedIds || [])];
      if (e.shiftKey) {
        if (ids.includes(hit.objectId)) ids = ids.filter((id) => id !== hit.objectId);
        else ids.push(hit.objectId);
      } else if (!ids.includes(hit.objectId)) {
        ids = [hit.objectId];
      }
      commitCommand({ type: 'setSelection', ids });
      if (opts.onSelectObjects) opts.onSelectObjects(ids, { readOnly: !canEdit() });

      if (canEdit() && !hit.locked) {
        beginDragSnapshot();
        const moveIds = expandSelectionWithGroups(editor.spatial, ids)
          .filter((id) => {
            const o = editor.spatial.objects.find((x) => x.objectId === id);
            return o && !o.locked;
          });
        drag = {
          mode: 'move',
          ids: moveIds.length ? moveIds : ids,
          startWorld: worldPt,
          lastWorld: worldPt,
          accumDx: 0,
          accumDy: 0,
          pointerId: e.pointerId,
        };
        stage.setPointerCapture?.(e.pointerId);
      }
      return;
    }

    selectedEdgeId = null;
    if (!e.shiftKey) commitCommand({ type: 'setSelection', ids: [] });
    drag = {
      mode: 'marquee',
      startX: sp.x,
      startY: sp.y,
      pointerId: e.pointerId,
      shift: e.shiftKey,
    };
    stage.setPointerCapture?.(e.pointerId);
  }

  function applyDragVisual(kind, touchIds) {
    if (!editor) return;
    if (kind === 'pan') {
      applyStageTransform(world, editor.viewport, edgesSvg);
      return;
    }
    renderWorld(world, {
      spatial: editor.spatial,
      selectedIds: editor.viewport.selectedIds,
      readOnly: !canEdit(),
      mode: 'geometry',
      touchIds,
    });
    applyStageTransform(world, editor.viewport, edgesSvg);
    renderEdges(edgesSvg, {
      spatial: editor.spatial,
      viewport: editor.viewport,
      selectedEdgeId,
      hoverEdgeId,
      mode: 'geometry',
      touchIds,
    });
  }

  function applyPointerSample(sample) {
    if (!drag || !editor || !sample) return;
    const sp = sample.sp;
    if (drag.mode === 'pan') {
      const next = {
        ...editor.viewport,
        x: drag.origX + (sp.x - drag.startX),
        y: drag.origY + (sp.y - drag.startY),
      };
      editor = { ...editor, viewport: next };
      // 仅更新模型；几何 DOM 写入收敛到预约帧（松手前 flush 消费最终坐标）
      schedulePaint('pan');
      return;
    }
    if (drag.mode === 'move') {
      const worldPt = screenToWorld(editor.viewport, sp.x, sp.y);
      const dx = worldPt.x - drag.lastWorld.x;
      const dy = worldPt.y - drag.lastWorld.y;
      drag.lastWorld = worldPt;
      drag.accumDx += dx;
      drag.accumDy += dy;
      editor = {
        ...editor,
        spatial: {
          ...editor.spatial,
          objects: editor.spatial.objects.map((o) => {
            if (!drag.ids.includes(o.objectId) || o.locked) return o;
            return { ...o, x: o.x + dx, y: o.y + dy };
          }),
        },
      };
      schedulePaint('move', drag.ids);
      return;
    }
    if (drag.mode === 'resize') {
      const z = editor.viewport.zoom || 1;
      const dw = (sp.x - drag.startX) / z;
      const dh = (sp.y - drag.startY) / z;
      const w = Math.max(80, drag.origW + dw);
      const h = Math.max(60, drag.origH + dh);
      editor = {
        ...editor,
        spatial: {
          ...editor.spatial,
          objects: editor.spatial.objects.map((o) => (
            o.objectId === drag.objectId ? { ...o, w, h } : o
          )),
        },
      };
      schedulePaint('resize', [drag.objectId]);
      return;
    }
    if (drag.mode === 'marquee') {
      setMarquee(marquee, {
        x: drag.startX, y: drag.startY, w: sp.x - drag.startX, h: sp.y - drag.startY,
      });
    }
  }

  function onPointerMove(e) {
    if (!drag || !editor) {
      const edge = e.target?.closest?.('[data-edge-id]');
      const hid = edge?.getAttribute('data-edge-id') || null;
      if (hid !== hoverEdgeId) {
        hoverEdgeId = hid;
        renderEdges(edgesSvg, {
          spatial: editor?.spatial,
          viewport: editor?.viewport,
          selectedEdgeId,
          hoverEdgeId,
        });
      }
      return;
    }
    const sp = stagePoint(e);
    lastPointerSample = { sp: { x: sp.x, y: sp.y }, clientX: e.clientX, clientY: e.clientY };
    applyPointerSample(lastPointerSample);
  }

  function finishPointer(e, { cancel = false } = {}) {
    if (!drag || !editor) return;
    // 先消费最后坐标（即使 rAF 未跑）
    if (!cancel && e) {
      const sp = stagePoint(e);
      lastPointerSample = { sp: { x: sp.x, y: sp.y } };
      applyPointerSample(lastPointerSample);
    }
    flushPaintRaf();
    if (cancel) {
      cancelPaintRaf();
      if (drag.mode === 'move' || drag.mode === 'resize') rollbackDragPreview({ silent: false });
      setMarquee(marquee, null);
      drag = null;
      dragSnapshot = null;
      lastPointerSample = null;
      return;
    }
    const sp = stagePoint(e);
    if (drag.mode === 'pan') {
      persistViewportLocal();
      onChange({ project: editor.project, editor, viewportOnly: true });
      paint({ chromeOnly: true });
    } else if (drag.mode === 'move') {
      const dx = drag.accumDx;
      const dy = drag.accumDy;
      rollbackDragPreview({ silent: true });
      if (dx || dy) commitCommand({ type: 'moveObjects', ids: drag.ids, dx, dy });
      else paint();
    } else if (drag.mode === 'resize') {
      const obj = editor.spatial.objects.find((o) => o.objectId === drag.objectId);
      const w = obj?.w;
      const h = obj?.h;
      rollbackDragPreview({ silent: true });
      if (w != null) commitCommand({ type: 'resizeObject', objectId: drag.objectId, w, h });
      else paint();
    } else if (drag.mode === 'marquee') {
      const rectScreen = {
        x: drag.startX, y: drag.startY, w: sp.x - drag.startX, h: sp.y - drag.startY,
      };
      setMarquee(marquee, null);
      const w1 = screenToWorld(editor.viewport, rectScreen.x, rectScreen.y);
      const w2 = screenToWorld(
        editor.viewport,
        rectScreen.x + rectScreen.w,
        rectScreen.y + rectScreen.h,
      );
      const hits = objectsInRect(editor.spatial, {
        x: w1.x, y: w1.y, w: w2.x - w1.x, h: w2.y - w1.y,
      });
      let ids = hits.map((o) => o.objectId);
      if (drag.shift) ids = [...new Set([...(editor.viewport.selectedIds || []), ...ids])];
      commitCommand({ type: 'setSelection', ids });
      if (opts.onSelectObjects) opts.onSelectObjects(ids, { readOnly: !canEdit() });
    }
    drag = null;
    dragSnapshot = null;
    lastPointerSample = null;
  }

  function onPointerUp(e) {
    finishPointer(e, { cancel: false });
  }
  function onPointerCancel(e) {
    finishPointer(e, { cancel: true });
  }

  function onWheel(e) {
    if (!editor || !stage) return;
    e.preventDefault();
    const sp = stagePoint(e);
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const next = zoomAt(editor.viewport, editor.viewport.zoom * factor, sp.x, sp.y);
    editor = { ...editor, viewport: next };
    applyStageTransform(world, next, edgesSvg);
    renderEdges(edgesSvg, {
      spatial: editor.spatial, viewport: next, selectedEdgeId, hoverEdgeId, mode: 'geometry',
    });
    paint({ chromeOnly: true });
    persistViewportLocal();
  }

  function runHistory(direction) {
    flushPendingText();
    const result = direction === 'undo' ? undo(editor) : redo(editor);
    editor = result.state;
    if (result.dirty) {
      pendingSave = true;
      persistMessage = '';
      onDirty({
        layoutDirty: true,
        content: true,
        project: editor.project,
        editor,
        fieldEffects: result.fieldEffects || [],
        pendingDelta: editor.pendingDelta,
      });
      onChange({ project: editor.project, editor });
      if (result.fieldEffects?.length) onFieldEffects(result.fieldEffects);
    }
    paint();
  }

  function onKeyDown(e) {
    if (!editor || disposed) return;
    if (isEditableTarget(e.target) || isComposingEvent(e)) return;
    if (e.code === 'Space') {
      spacePan = true;
      e.preventDefault();
      return;
    }
    if (!canEdit()) {
      if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+' || e.key === '-' || e.key === '0')) {
        e.preventDefault();
        handleZoomKey(e.key);
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      runHistory(e.shiftKey ? 'redo' : 'undo');
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      commitCommand({ type: 'duplicate', ids: editor.viewport.selectedIds });
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selectedEdgeId) {
        commitCommand({ type: 'deleteEdges', edgeIds: [selectedEdgeId] });
        selectedEdgeId = null;
      } else {
        commitCommand({ type: 'deleteObjects', ids: editor.viewport.selectedIds });
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+' || e.key === '-' || e.key === '0')) {
      e.preventDefault();
      handleZoomKey(e.key);
    }
  }

  function onKeyUp(e) {
    if (e.code === 'Space') clearSpacePan();
  }

  function handleZoomKey(key) {
    const rect = stage.getBoundingClientRect();
    let z = editor.viewport.zoom;
    if (key === '-') z *= 0.9;
    else if (key === '0') z = 1;
    else z *= 1.1;
    editor = { ...editor, viewport: zoomAt(editor.viewport, z, rect.width / 2, rect.height / 2) };
    paint({ skipWorld: true });
    persistViewportLocal();
  }

  function onToolbarClick(e) {
    const btnEl = e.target.closest('button');
    if (!btnEl || !editor) return;
    const tool = btnEl.dataset.canvasTool;
    const act = btnEl.dataset.canvasAct;
    if (tool) {
      commitCommand({ type: 'setTool', tool });
      return;
    }
    if (!act) return;
    const rect = stage.getBoundingClientRect();
    const zoomActs = {
      'zoom-in': () => zoomAt(editor.viewport, editor.viewport.zoom * 1.1, rect.width / 2, rect.height / 2),
      'zoom-out': () => zoomAt(editor.viewport, editor.viewport.zoom * 0.9, rect.width / 2, rect.height / 2),
      'zoom-100': () => setZoomPercent(editor.viewport, 100, rect.width, rect.height),
      'zoom-50': () => setZoomPercent(editor.viewport, 50, rect.width, rect.height),
      'zoom-200': () => setZoomPercent(editor.viewport, 200, rect.width, rect.height),
      'fit-all': () => fitAll(editor.viewport, editor.spatial.objects, rect.width, rect.height),
      'fit-sel': () => focusSelection(
        editor.viewport, editor.spatial.objects, editor.viewport.selectedIds, rect.width, rect.height,
      ),
    };
    if (zoomActs[act]) {
      editor = { ...editor, viewport: zoomActs[act]() };
      paint({ skipWorld: true });
      persistViewportLocal();
      return;
    }
    if (act === 'toggle-minimap') {
      commitCommand({ type: 'toggleMinimap' });
      persistViewportLocal();
      return;
    }
    if (act === 'toggle-inspector') {
      inspectorCollapsed = !inspectorCollapsed;
      paint({ skipWorld: true });
      return;
    }
    if (act === 'toggle-surface' && onRequestSurface) {
      onRequestSurface(currentSurface() === 'canvas' ? 'list' : 'canvas');
      return;
    }
    if (act === 'undo') { runHistory('undo'); return; }
    if (act === 'redo') { runHistory('redo'); return; }
    if (act === 'add-note') {
      const c = screenToWorld(editor.viewport, rect.width / 2, rect.height / 2);
      commitCommand({ type: 'addNote', x: c.x, y: c.y });
      return;
    }
    if (act === 'add-shot') {
      const c = screenToWorld(editor.viewport, rect.width / 2, rect.height / 2);
      commitCommand({ type: 'addShot', x: c.x, y: c.y });
      return;
    }
    if (act === 'duplicate') {
      commitCommand({ type: 'duplicate', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'delete') {
      commitCommand({ type: 'deleteObjects', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'delete-edge' && selectedEdgeId) {
      commitCommand({ type: 'deleteEdges', edgeIds: [selectedEdgeId] });
      selectedEdgeId = null;
      return;
    }
    if (act === 'group') {
      commitCommand({ type: 'group', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'ungroup') {
      commitCommand({ type: 'ungroup', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'lock') {
      commitCommand({ type: 'setLocked', ids: editor.viewport.selectedIds, locked: true });
      return;
    }
    if (act === 'unlock') {
      commitCommand({ type: 'setLocked', ids: editor.viewport.selectedIds, locked: false });
      return;
    }
    if (act === 'bring-forward') {
      commitCommand({ type: 'bringForward', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'send-backward') {
      commitCommand({ type: 'sendBackward', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'bring-front') {
      commitCommand({ type: 'bringToFront', ids: editor.viewport.selectedIds });
      return;
    }
    if (act === 'send-back') {
      commitCommand({ type: 'sendToBack', ids: editor.viewport.selectedIds });
    }
  }

  function onInput(e) {
    const ta = e.target.closest?.('textarea[data-object-id]');
    if (!ta || !canEdit()) return;
    pendingText = {
      objectId: ta.dataset.objectId,
      field: ta.dataset.field,
      value: ta.value,
    };
    if (opts.onTextInput) {
      opts.onTextInput({
        ...pendingText,
        composing: Boolean(e.isComposing),
      });
    }
    // 未 blur 也标记未保存
    if (!e.isComposing) {
      pendingSave = true;
      persistMessage = '';
      paint({ skipWorld: true });
    }
  }

  function onTextChange(e) {
    const ta = e.target.closest?.('textarea[data-object-id]');
    if (!ta || !canEdit()) return;
    pendingText = null;
    commitCommand({
      type: 'updateText',
      objectId: ta.dataset.objectId,
      field: ta.dataset.field,
      value: ta.value,
    });
  }

  function onCompositionStart() {
    if (world) world.dataset.composing = '1';
  }
  function onCompositionEnd(e) {
    if (world) world.dataset.composing = '0';
    onTextChange(e);
  }

  function mount(root) {
    if (disposed) return;
    shell = ensureCanvasDom(root);
    toolbar = shell.querySelector('[data-canvas-toolbar]');
    stage = shell.querySelector('[data-canvas-stage]');
    world = shell.querySelector('[data-canvas-world]');
    edgesSvg = shell.querySelector('[data-canvas-edges]');
    inspector = shell.querySelector('[data-canvas-inspector]');
    statusEl = shell.querySelector('[data-canvas-status]');
    minimap = shell.querySelector('[data-canvas-minimap]');
    marquee = shell.querySelector('[data-canvas-marquee]');

    bind(toolbar, 'click', onToolbarClick);
    bind(inspector, 'click', onToolbarClick);
    bind(stage, 'pointerdown', onPointerDown);
    bind(stage, 'pointermove', onPointerMove);
    bind(stage, 'pointerup', onPointerUp);
    bind(stage, 'pointercancel', onPointerCancel);
    bind(stage, 'wheel', onWheel, { passive: false });
    bind(stage, 'keydown', onKeyDown);
    bind(stage, 'keyup', onKeyUp);
    bind(shell, 'input', onInput);
    bind(shell, 'change', onTextChange);
    bind(shell, 'compositionstart', onCompositionStart);
    bind(shell, 'compositionend', onCompositionEnd);
    if (typeof window !== 'undefined') {
      bind(window, 'blur', clearSpacePan);
      bind(document, 'visibilitychange', () => {
        if (document.visibilityState === 'hidden') clearSpacePan();
      });
    }
    // stage 失焦／焦点离开也释放 Space（不仅 window blur）
    bind(stage, 'blur', clearSpacePan);
    bind(stage, 'focusout', clearSpacePan);
    paint();
  }

  function setProject(project, meta = {}) {
    readOnly = Boolean(meta.readOnly ?? opts.readOnly);
    syncMeta = {
      syncStatus: meta.syncStatus || '',
      contentRevision: Number(project?.contentRevision) || 0,
      layoutRevision: Number(project?.layoutRevision) || 0,
      workspaceRevision: meta.workspaceRevision ?? null,
    };
    if (meta.persistMessage != null) persistMessage = meta.persistMessage;
    if (meta.pendingSave != null) pendingSave = Boolean(meta.pendingSave);
    viewportKey = meta.viewportKey || viewportKey;

    if (editor && meta.preserveHistory) {
      const keepHistory = editor.history;
      const keepVp = editor.viewport;
      editor = rebaseEditorToProject(editor, project);
      editor = {
        ...editor,
        history: keepHistory,
        viewport: {
          ...keepVp,
          ...(meta.observerSelection
            ? { selectedIds: meta.observerSelection }
            : {}),
        },
      };
      paint();
      return;
    }

    const savedVp = viewportKey ? loadViewport(viewportKey, opts.viewportStorage) : null;
    const keepSel = meta.preserveSelection ? editor?.viewport?.selectedIds : null;
    const keepHistory = meta.preserveHistory ? editor?.history : null;
    editor = createEditorState(project, savedVp || editor?.viewport);
    if (keepHistory) editor = { ...editor, history: keepHistory };
    if (keepSel) {
      editor = { ...editor, viewport: { ...editor.viewport, selectedIds: keepSel } };
    }
    if (readOnly && meta.observerSelection) {
      editor = {
        ...editor,
        viewport: { ...editor.viewport, selectedIds: meta.observerSelection },
      };
    }
    paint();
  }

  function getProject() {
    flushPendingText();
    return editor?.project || null;
  }

  function getMergedProject(liveProject) {
    // 保存路径：静默 flush，避免嵌套 onDirty 与 mutateLab 竞态
    flushPendingText({ silent: true });
    if (!editor) return liveProject;
    const merged = mergeEditorIntoLiveProject(liveProject || editor.project, editor);
    editor = consumePendingDelta(editor);
    return merged;
  }

  function consumeDelta() {
    editor = consumePendingDelta(editor);
    return editor;
  }

  function getEditor() {
    return editor;
  }

  function setMessage(msg) {
    message = msg || '';
    paint({ skipWorld: true });
  }

  function setPersistMessage(msg, { pending = null } = {}) {
    persistMessage = msg || '';
    if (pending != null) pendingSave = Boolean(pending);
    paint({ skipWorld: true });
  }

  function markPending(v = true) {
    pendingSave = Boolean(v);
    if (v) persistMessage = '';
    paint({ skipWorld: true });
  }

  function clearPendingAfterSave(msg) {
    pendingSave = false;
    persistMessage = msg || '本机已保存';
    paint({ skipWorld: true });
  }

  function isComposing() {
    return world?.dataset?.composing === '1';
  }

  function hasPendingText() {
    return Boolean(pendingText);
  }

  function dispose() {
    disposed = true;
    cancelPaintRaf();
    flushPendingText({ silent: true });
    unbindAll();
    persistViewportLocal();
    shell = null;
    editor = null;
    drag = null;
    dragSnapshot = null;
    bindScope = null;
    lifeToken = null;
  }

  function setBindScope(scope, token) {
    bindScope = scope || null;
    lifeToken = token;
  }

  return {
    mount,
    dispose,
    consumeDelta,
    setProject,
    getProject,
    getMergedProject,
    getEditor,
    setMessage,
    setPersistMessage,
    markPending,
    clearPendingAfterSave,
    paint,
    commitCommand,
    flushPendingText,
    isDisposed: () => disposed,
    isInteracting: () => Boolean(drag),
    isComposing,
    hasPendingText,
    getPendingSave: () => pendingSave,
    setBindScope,
    getBindScope: () => bindScope,
    getLifeToken: () => lifeToken,
  };
}

export { clampZoom, mergeEditorIntoLiveProject };
