/**
 * FIX08 画布视图（第二轮）：分区工具栏、深色可读控件、边标签按需显示。
 */

import { isSafeImageDataUrl } from './workflow.js';
import { worldToScreen, CANVAS_CONSTANTS } from './canvasModel.js';

export const SVG_NS = 'http://www.w3.org/2000/svg';

function createEl(tag, className, attrs = {}) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = String(v);
    else el.setAttribute(k, String(v));
  }
  return el;
}

/** SVG 根与子节点必须 createElementNS；禁止把 SVGAnimatedString 当 HTML className。 */
function createSvgEl(tag, className, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  if (className) el.setAttribute('class', className);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') el.textContent = String(v);
    else el.setAttribute(k, String(v));
  }
  return el;
}

function kindLabel(kind) {
  return ({
    reference: '参考图',
    shot: '镜头',
    result: '已有结果',
    note: '便签',
    text: '文本',
    script: '剧本',
  })[kind] || kind;
}

export function ensureCanvasDom(root) {
  if (!root) return null;
  let shell = root.querySelector('.miframe-canvas-shell');
  if (shell) return shell;
  root.textContent = '';
  shell = createEl('div', 'miframe-canvas-shell');
  // 用 DOM API 构建，避免依赖 innerHTML 解析（测试替身／安全）
  const toolbar = createEl('div', 'miframe-canvas-toolbar', { 'data-canvas-toolbar': '' });
  const wrap = createEl('div', 'miframe-canvas-stage-wrap');
  const stage = createEl('div', 'miframe-canvas-stage', {
    'data-canvas-stage': '',
    tabindex: '0',
    role: 'application',
    'aria-label': '创作画布',
  });
  const edges = createSvgEl('svg', 'miframe-canvas-edges', { 'data-canvas-edges': '' });
  const world = createEl('div', 'miframe-canvas-world', { 'data-canvas-world': '' });
  const marquee = createEl('div', 'miframe-canvas-marquee', { 'data-canvas-marquee': '', hidden: true });
  stage.appendChild(edges);
  stage.appendChild(world);
  stage.appendChild(marquee);
  wrap.appendChild(stage);
  wrap.appendChild(createEl('aside', 'miframe-canvas-inspector', { 'data-canvas-inspector': '' }));
  shell.appendChild(toolbar);
  shell.appendChild(wrap);
  shell.appendChild(createEl('div', 'miframe-canvas-status', { 'data-canvas-status': '' }));
  shell.appendChild(createEl('div', 'miframe-canvas-minimap', { 'data-canvas-minimap': '', hidden: true }));
  root.appendChild(shell);
  return shell;
}

function btn(attrs) {
  const b = createEl('button', attrs.className || '', {
    type: 'button',
    ...attrs,
  });
  return b;
}

export function renderToolbar(toolbarEl, {
  tool,
  zoom,
  canUndo,
  canRedo,
  readOnly,
  showMinimap,
  surface,
  inspectorCollapsed,
} = {}) {
  if (!toolbarEl) return;
  const zpct = Math.round((Number(zoom) || 1) * 100);
  const ro = Boolean(readOnly);
  toolbarEl.textContent = '';

  const tools = createEl('div', 'miframe-canvas-zone miframe-canvas-zone-tools');
  tools.appendChild(createEl('span', 'miframe-canvas-zone-label', { text: '工具' }));
  for (const [id, label] of [['select', '选择'], ['pan', '移动视角']]) {
    const b = btn({
      className: tool === id ? 'is-active' : '',
      'data-canvas-tool': id,
      text: label,
      title: label,
    });
    tools.appendChild(b);
  }
  if (!ro) {
    tools.appendChild(btn({ 'data-canvas-act': 'add-note', text: '便签', title: '新增便签' }));
    tools.appendChild(btn({ 'data-canvas-act': 'add-shot', text: '镜头', title: '新增镜头' }));
  }
  toolbarEl.appendChild(tools);

  const zoomZ = createEl('div', 'miframe-canvas-zone miframe-canvas-zone-zoom');
  zoomZ.appendChild(createEl('span', 'miframe-canvas-zone-label', { text: '缩放' }));
  for (const [act, label] of [
    ['zoom-out', '缩小'],
    ['zoom-in', '放大'],
    ['zoom-100', '100%'],
    ['fit-all', '适配'],
    ['fit-sel', '选中'],
  ]) {
    zoomZ.appendChild(btn({ 'data-canvas-act': act, text: label, title: label }));
  }
  zoomZ.appendChild(createEl('span', 'miframe-canvas-zoom-label', { text: `${zpct}%` }));
  toolbarEl.appendChild(zoomZ);

  if (!ro) {
    const edit = createEl('div', 'miframe-canvas-zone miframe-canvas-zone-edit');
    edit.appendChild(createEl('span', 'miframe-canvas-zone-label', { text: '编辑' }));
    const acts = [
      ['undo', '撤销', !canUndo],
      ['redo', '重做', !canRedo],
      ['duplicate', '复制', false],
      ['delete', '删除', false],
      ['group', '分组', false],
      ['ungroup', '解组', false],
      ['lock', '锁定', false],
      ['unlock', '解锁', false],
      ['bring-forward', '上移一层', false],
      ['send-backward', '下移一层', false],
      ['bring-front', '置顶', false],
      ['send-back', '置底', false],
    ];
    for (const [act, label, dis] of acts) {
      const b = btn({ 'data-canvas-act': act, text: label, title: label });
      if (dis) b.disabled = true;
      edit.appendChild(b);
    }
    toolbarEl.appendChild(edit);
  }

  const misc = createEl('div', 'miframe-canvas-zone miframe-canvas-zone-misc');
  misc.appendChild(btn({
    'data-canvas-act': 'toggle-minimap',
    text: showMinimap ? '隐藏小地图' : '小地图',
  }));
  misc.appendChild(btn({
    'data-canvas-act': 'toggle-inspector',
    text: inspectorCollapsed ? '显示属性' : '收起属性',
  }));
  if (surface != null) {
    misc.appendChild(btn({
      'data-canvas-act': 'toggle-surface',
      text: surface === 'canvas' ? '列表' : '画布',
    }));
  }
  toolbarEl.appendChild(misc);
}

function portEl(side, objectId) {
  return createEl('button', `miframe-canvas-port miframe-canvas-port-${side}`, {
    type: 'button',
    'data-canvas-port': side,
    'data-object-id': objectId,
    title: side === 'out' ? '从此建立关系' : '连接到此',
    text: '＋',
  });
}

function renderCard(obj, selected, readOnly) {
  const card = createEl('div', `miframe-canvas-card kind-${obj.kind}${selected ? ' is-selected' : ''}${obj.locked ? ' is-locked' : ''}`);
  card.style.left = `${obj.x}px`;
  card.style.top = `${obj.y}px`;
  card.style.width = `${obj.w || CANVAS_CONSTANTS.DEFAULT_CARD_W}px`;
  card.style.height = `${obj.h || CANVAS_CONSTANTS.DEFAULT_CARD_H}px`;
  card.style.zIndex = String(obj.z || 1);
  card.dataset.objectId = obj.objectId;
  card.dataset.kind = obj.kind;

  const head = createEl('div', 'miframe-canvas-card-head');
  head.appendChild(createEl('span', 'miframe-canvas-kind', { text: kindLabel(obj.kind) }));
  head.appendChild(createEl('strong', 'miframe-canvas-title', { text: obj.label || obj.objectId }));
  if (obj.locked) head.appendChild(createEl('span', 'miframe-canvas-lock', { text: '锁' }));
  card.appendChild(head);

  const body = createEl('div', 'miframe-canvas-card-body');
  const promptVal = obj.prompt ?? obj._proj?.prompt ?? '';
  const textVal = obj.text ?? obj._proj?.text ?? '';
  const dataUrl = obj.dataUrl ?? obj._proj?.dataUrl ?? null;

  if (obj.kind === 'reference' || obj.kind === 'result') {
    const src = isSafeImageDataUrl(dataUrl) ? dataUrl : '';
    if (src) {
      const img = createEl('img', 'miframe-canvas-thumb', { alt: obj.label || '' });
      img.src = src;
      body.appendChild(img);
    } else {
      body.appendChild(createEl('div', 'miframe-canvas-empty', { text: '无可预览媒体／占位' }));
    }
    body.appendChild(createEl('p', 'miframe-canvas-hint', {
      text: obj.kind === 'reference'
        ? '参考媒体只读，不冒充生成成果'
        : (obj.source?.sourceRevision != null
          ? `来源 revision ${obj.source.sourceRevision}`
          : '已有结果（历史保留）'),
    }));
  } else if (obj.kind === 'shot') {
    body.appendChild(createEl('p', 'miframe-canvas-excerpt', { text: textVal || '（无原文）' }));
    if (!readOnly && obj.editable !== false) {
      const ta = createEl('textarea', 'miframe-canvas-prompt');
      ta.dataset.field = 'prompt';
      ta.dataset.objectId = obj.objectId;
      ta.rows = 3;
      ta.value = promptVal;
      ta.placeholder = '镜头提示词…';
      body.appendChild(ta);
    } else {
      body.appendChild(createEl('p', 'miframe-canvas-excerpt', { text: promptVal }));
    }
  } else {
    if (!readOnly && obj.editable !== false) {
      const ta = createEl('textarea', 'miframe-canvas-note');
      ta.dataset.field = 'text';
      ta.dataset.objectId = obj.objectId;
      ta.rows = 4;
      ta.value = textVal;
      body.appendChild(ta);
    } else {
      body.appendChild(createEl('p', 'miframe-canvas-excerpt', { text: textVal }));
    }
  }
  card.appendChild(body);

  if (!readOnly) {
    card.appendChild(portEl('in', obj.objectId));
    card.appendChild(portEl('out', obj.objectId));
    if (!obj.locked) {
      card.appendChild(createEl('div', 'miframe-canvas-resize', {
        'data-canvas-resize': '1',
        'data-object-id': obj.objectId,
      }));
    }
  }
  return card;
}

export function renderWorld(worldEl, {
  spatial, selectedIds, readOnly, mode = 'full', touchIds = null,
}) {
  if (!worldEl) return;
  const selected = new Set(selectedIds || []);
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const focusId = active?.dataset?.objectId;
  const focusField = active?.dataset?.field;
  const selStart = active?.selectionStart;
  const selEnd = active?.selectionEnd;
  const composing = Boolean(active?.isComposing || worldEl.dataset.composing === '1');
  if (composing && focusId && mode === 'full') return;

  const objs = [...(spatial?.objects || [])].sort((a, b) => (a.z || 0) - (b.z || 0));
  const touch = touchIds ? new Set(touchIds) : null;
  const byId = new Map();
  for (const child of [...worldEl.children]) {
    const id = child.getAttribute?.('data-object-id') || child.dataset?.objectId;
    if (id) byId.set(id, child);
  }

  if (mode === 'selection') {
    for (const child of byId.values()) {
      const id = child.getAttribute('data-object-id') || child.dataset?.objectId;
      child.classList.toggle('is-selected', selected.has(id));
    }
    return;
  }

  if (mode === 'geometry' && touch) {
    for (const obj of objs) {
      if (!touch.has(obj.objectId)) continue;
      const card = byId.get(obj.objectId);
      if (!card) continue;
      applyCardGeometry(card, obj);
      card.classList.toggle('is-selected', selected.has(obj.objectId));
      card.classList.toggle('is-locked', Boolean(obj.locked));
      card.style.zIndex = String(obj.z || 1);
    }
    return;
  }

  const keep = new Set();
  for (const obj of objs) {
    keep.add(obj.objectId);
    let card = byId.get(obj.objectId);
    if (!card) {
      card = renderCard(obj, selected.has(obj.objectId), readOnly);
      worldEl.appendChild(card);
    } else {
      applyCardGeometry(card, obj);
      const wantSelected = selected.has(obj.objectId);
      card.className = `miframe-canvas-card kind-${obj.kind}${wantSelected ? ' is-selected' : ''}${obj.locked ? ' is-locked' : ''}`;
      syncCardContent(card, obj, readOnly, {
        focusId, focusField, composing,
      });
      worldEl.appendChild(card); // 按 z 重排，移动已有节点不重建
    }
  }
  for (const [id, el] of byId) {
    if (!keep.has(id)) el.remove();
  }

  if (focusId && focusField && !composing) {
    const el = worldEl.querySelector(
      `textarea[data-object-id="${CSS.escape(focusId)}"][data-field="${CSS.escape(focusField)}"]`,
    );
    if (el && typeof document !== 'undefined' && document.activeElement !== el) {
      el.focus();
      if (typeof selStart === 'number') {
        try { el.setSelectionRange(selStart, selEnd); } catch { /* ignore */ }
      }
    }
  }
}

function applyCardGeometry(card, obj) {
  card.style.left = `${obj.x}px`;
  card.style.top = `${obj.y}px`;
  card.style.width = `${obj.w || CANVAS_CONSTANTS.DEFAULT_CARD_W}px`;
  card.style.height = `${obj.h || CANVAS_CONSTANTS.DEFAULT_CARD_H}px`;
  card.style.zIndex = String(obj.z || 1);
}

function syncCardContent(card, obj, readOnly, { focusId, focusField, composing }) {
  const title = card.querySelector('.miframe-canvas-title');
  if (title) {
    const next = obj.label || obj.objectId;
    if (title.textContent !== next) title.textContent = next;
  }
  const lockBadge = card.querySelector('.miframe-canvas-lock');
  if (obj.locked && !lockBadge) {
    const head = card.querySelector('.miframe-canvas-card-head');
    head?.appendChild(createEl('span', 'miframe-canvas-lock', { text: '锁' }));
  } else if (!obj.locked && lockBadge) {
    lockBadge.remove();
  }
  const promptVal = obj.prompt ?? obj._proj?.prompt ?? '';
  const textVal = obj.text ?? obj._proj?.text ?? '';
  const dataUrl = obj.dataUrl ?? obj._proj?.dataUrl ?? null;
  if (obj.kind === 'reference' || obj.kind === 'result') {
    const img = card.querySelector('img.miframe-canvas-thumb');
    const src = isSafeImageDataUrl(dataUrl) ? dataUrl : '';
    if (img && src && img.getAttribute('src') !== src) img.src = src;
  } else if (obj.kind === 'shot') {
    const ta = card.querySelector('textarea.miframe-canvas-prompt');
    if (ta) {
      const editing = (focusId === obj.objectId && focusField === 'prompt') || composing;
      if (!editing && ta.value !== promptVal) ta.value = promptVal;
    }
  } else {
    const ta = card.querySelector('textarea.miframe-canvas-note');
    if (ta) {
      const editing = (focusId === obj.objectId && focusField === 'text') || composing;
      if (!editing && ta.value !== textVal) ta.value = textVal;
    }
  }
  // 结构随锁／只读变化：复用卡片时同步 resize handle，避免残留
  const resize = card.querySelector('[data-canvas-resize]');
  if (!readOnly && !obj.locked) {
    if (!resize) {
      card.appendChild(createEl('div', 'miframe-canvas-resize', {
        'data-canvas-resize': '1',
        'data-object-id': obj.objectId,
      }));
    }
  } else if (resize) {
    resize.remove();
  }
}

export function renderEdges(svgEl, {
  spatial, viewport, selectedEdgeId, hoverEdgeId, mode = 'full', touchIds = null,
}) {
  if (!svgEl) return;
  let layer = svgEl.querySelector('[data-canvas-edges-layer]');
  if (!layer) {
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);
    layer = createSvgEl('g');
    layer.setAttribute('data-canvas-edges-layer', '');
    svgEl.appendChild(layer);
  }
  const z = viewport?.zoom || 1;
  layer.setAttribute('transform', `translate(${viewport?.x || 0} ${viewport?.y || 0}) scale(${z})`);

  const map = new Map((spatial?.objects || []).map((o) => [o.objectId, o]));
  const showLabels = z >= 0.75;
  const touch = touchIds ? new Set(touchIds) : null;
  const existing = new Map();
  for (const child of [...layer.children]) {
    const id = child.getAttribute('data-edge-id');
    if (id) existing.set(id, child);
  }

  const edges = spatial?.edges || [];
  const keep = new Set();
  for (const edge of edges) {
    const a = map.get(edge.from);
    const b = map.get(edge.to);
    if (!a || !b) continue;
    if (mode === 'geometry' && touch && !touch.has(edge.from) && !touch.has(edge.to)) {
      keep.add(edge.edgeId);
      continue;
    }
    keep.add(edge.edgeId);
    const ax = a.x + (a.w || CANVAS_CONSTANTS.DEFAULT_CARD_W);
    const ay = a.y + (a.h || CANVAS_CONSTANTS.DEFAULT_CARD_H) / 2;
    const bx = b.x;
    const by = b.y + (b.h || CANVAS_CONSTANTS.DEFAULT_CARD_H) / 2;
    const midX = (ax + bx) / 2;
    const d = `M ${ax} ${ay} C ${midX} ${ay}, ${midX} ${by}, ${bx} ${by}`;
    const selected = selectedEdgeId === edge.edgeId || hoverEdgeId === edge.edgeId;
    let path = existing.get(edge.edgeId);
    if (!path || path.tagName?.toLowerCase() !== 'path') {
      if (path) path.remove();
      path = createSvgEl('path');
      path.setAttribute('data-edge-id', edge.edgeId);
      path.setAttribute('fill', 'none');
      if (path.style) path.style.pointerEvents = 'stroke';
      else path.setAttribute('style', 'pointer-events: stroke');
      layer.appendChild(path);
    }
    path.setAttribute('d', d);
    path.setAttribute('class', `miframe-canvas-edge${selected ? ' is-selected' : ''}`);
    path.setAttribute('stroke-width', String(Math.max(1.5, 2 / z)));

    let label = path.nextSibling;
    if (!(label && label.getAttribute?.('data-edge-label') === edge.edgeId)) {
      label = null;
    }
    if (showLabels && selected) {
      if (!label || label.tagName?.toLowerCase() !== 'text') {
        label = createSvgEl('text');
        label.setAttribute('data-edge-label', edge.edgeId);
        label.setAttribute('class', 'miframe-canvas-edge-label');
        insertBeforeCompat(layer, label, path.nextSibling || null);
      }
      label.setAttribute('x', String(midX));
      label.setAttribute('y', String((ay + by) / 2 - 6));
      label.textContent = edge.label || edge.relation;
      keep.add(`label:${edge.edgeId}`);
    } else if (label) {
      safeRemove(label);
    }
  }

  for (const [id, el] of existing) {
    if (!keep.has(id)) {
      const lab = el.nextSibling;
      if (lab?.getAttribute?.('data-edge-label') === id) safeRemove(lab);
      safeRemove(el);
    }
  }
}

function safeRemove(el) {
  if (!el) return;
  if (typeof el.remove === 'function') {
    el.remove();
    return;
  }
  if (el.parentElement && typeof el.parentElement.removeChild === 'function') {
    el.parentElement.removeChild(el);
  }
}

export function applyStageTransform(worldEl, viewport, edgesSvg = null) {
  if (!worldEl) return;
  const z = viewport.zoom || 1;
  worldEl.style.transform = `translate(${viewport.x}px, ${viewport.y}px) scale(${z})`;
  worldEl.style.transformOrigin = '0 0';
  if (edgesSvg) {
    const layer = edgesSvg.querySelector('[data-canvas-edges-layer]');
    if (layer) {
      layer.setAttribute('transform', `translate(${viewport.x} ${viewport.y}) scale(${z})`);
    }
  }
}

function insertBeforeCompat(parent, node, ref) {
  if (typeof parent.insertBefore === 'function') {
    parent.insertBefore(node, ref || null);
    return;
  }
  if (!ref) {
    parent.appendChild(node);
    return;
  }
  const idx = parent.children.indexOf(ref);
  if (idx < 0) parent.appendChild(node);
  else {
    if (node.parentElement) node.parentElement.removeChild(node);
    parent.children.splice(idx, 0, node);
    node.parentElement = parent;
  }
}

export function renderInspector(el, {
  spatial,
  selectedIds,
  selectedEdgeId,
  readOnly,
  gptNote,
  collapsed,
}) {
  if (!el) return;
  el.hidden = Boolean(collapsed);
  if (collapsed) return;
  el.textContent = '';
  el.appendChild(createEl('strong', '', { text: '选中属性／指导' }));
  const ids = selectedIds || [];
  if (selectedEdgeId) {
    const edge = (spatial?.edges || []).find((e) => e.edgeId === selectedEdgeId);
    el.appendChild(createEl('p', '', { text: edge ? `关系：${edge.label || edge.relation}` : '关系' }));
    el.appendChild(createEl('p', 'miframe-canvas-hint', {
      text: '关系只表达用途，不会自动生成。',
    }));
    if (!readOnly) {
      el.appendChild(createEl('button', '', {
        type: 'button',
        'data-canvas-act': 'delete-edge',
        text: '删除关系',
      }));
    }
    return;
  }
  if (!ids.length) {
    el.appendChild(createEl('p', 'miframe-canvas-hint', {
      text: '点选卡片查看属性。作业要求／提问／提交在侧栏抽屉中打开。',
    }));
  } else {
    for (const id of ids.slice(0, 5)) {
      const obj = (spatial?.objects || []).find((o) => o.objectId === id);
      if (!obj) continue;
      const box = createEl('div', 'miframe-canvas-insp-item');
      box.appendChild(createEl('div', '', { text: `${kindLabel(obj.kind)} · ${obj.label || id}` }));
      if (obj.kind === 'shot') {
        box.appendChild(createEl('p', 'miframe-canvas-hint', {
          text: obj.prompt || obj._proj?.prompt || '',
        }));
      }
      el.appendChild(box);
    }
  }
  const gpt = createEl('div', 'miframe-canvas-gpt');
  gpt.appendChild(createEl('strong', '', { text: '未来 GPT 入口说明' }));
  gpt.appendChild(createEl('p', 'miframe-canvas-hint', {
    text: gptNote || 'GPT 尚未接通。当前仅本地模拟。',
  }));
  el.appendChild(gpt);
}

export function renderStatus(el, {
  message,
  syncStatus,
  contentRevision,
  layoutRevision,
  workspaceRevision,
  persistMessage,
  readOnly,
  pendingSave,
}) {
  if (!el) return;
  el.textContent = '';
  const dirty = pendingSave || syncStatus === 'dirty' || syncStatus === 'conflict' || syncStatus === 'offline';
  const saveState = persistMessage
    || (dirty ? '未保存' : (syncStatus === 'clean' ? '已保存' : (syncStatus || '')));
  const line = [
    readOnly ? '只读观察' : '可编辑',
    saveState,
    workspaceRevision != null ? `工作区 rev ${workspaceRevision}` : null,
    contentRevision != null ? `内容 ${contentRevision}` : null,
    layoutRevision != null ? `布局 ${layoutRevision}` : null,
  ].filter(Boolean).join(' · ');
  el.appendChild(createEl('span', dirty ? 'is-pending' : 'is-clean', { text: line }));
  if (message) el.appendChild(createEl('span', 'miframe-canvas-msg', { text: `　${message}` }));
}

export function renderMinimap(el, { spatial, viewport, viewW, viewH, visible }) {
  if (!el) return;
  el.hidden = !visible;
  if (!visible) return;
  el.textContent = '';
  const canvas = createEl('canvas', 'miframe-canvas-minimap-cv');
  const w = 160;
  const h = 100;
  canvas.width = w;
  canvas.height = h;
  el.appendChild(canvas);
  const ctx = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
  if (!ctx) return;
  ctx.fillStyle = '#1a1d22';
  ctx.fillRect(0, 0, w, h);
  const objs = spatial?.objects || [];
  if (!objs.length) return;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const o of objs) {
    minX = Math.min(minX, o.x);
    minY = Math.min(minY, o.y);
    maxX = Math.max(maxX, o.x + (o.w || 100));
    maxY = Math.max(maxY, o.y + (o.h || 80));
  }
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const scale = Math.min(w / bw, h / bh) * 0.9;
  const ox = (w - bw * scale) / 2 - minX * scale;
  const oy = (h - bh * scale) / 2 - minY * scale;
  ctx.fillStyle = '#6b7280';
  for (const o of objs) {
    ctx.fillRect(o.x * scale + ox, o.y * scale + oy, (o.w || 100) * scale, (o.h || 80) * scale);
  }
  const z = viewport.zoom || 1;
  const vx = (-viewport.x) / z;
  const vy = (-viewport.y) / z;
  const vw = (viewW || 800) / z;
  const vh = (viewH || 500) / z;
  ctx.strokeStyle = '#e5e7eb';
  ctx.strokeRect(vx * scale + ox, vy * scale + oy, vw * scale, vh * scale);
}

export function setMarquee(el, screenRect) {
  if (!el) return;
  if (!screenRect) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.style.left = `${Math.min(screenRect.x, screenRect.x + screenRect.w)}px`;
  el.style.top = `${Math.min(screenRect.y, screenRect.y + screenRect.h)}px`;
  el.style.width = `${Math.abs(screenRect.w)}px`;
  el.style.height = `${Math.abs(screenRect.h)}px`;
}

export { kindLabel };
