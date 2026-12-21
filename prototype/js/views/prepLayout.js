import { PREP_LAYOUT_DEFAULTS } from '../data/ids.js';

const SPLITTER_WIDTH = 6;
const NARROW_WIDTH = 820;
const bindings = new WeakMap();

function finiteWidth(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

/**
 * Stored widths survive collapsed/mobile panels; tracks describe actual space.
 * All resize paths reserve the same center minimum and splitter widths.
 */
export function constrainPrepWidths(layout = {}, totalWidth = 0) {
  const defaults = PREP_LAYOUT_DEFAULTS;
  const total = Math.max(0, Number.isFinite(Number(totalWidth)) ? Number(totalWidth) : 0);
  const leftOpen = layout.leftOpen !== false;
  const rightOpen = layout.rightOpen !== false;
  let leftWidth = finiteWidth(layout.leftWidth, defaults.leftWidth, defaults.minLeft, 480);
  let rightWidth = finiteWidth(layout.rightWidth, defaults.rightWidth, defaults.minRight, 520);
  const narrow = total < NARROW_WIDTH;

  if (narrow) {
    return {
      leftWidth, rightWidth, leftTrack: 0, rightTrack: 0,
      leftSplitter: 0, rightSplitter: 0, centerWidth: total, narrow,
    };
  }

  const leftSplitter = leftOpen ? SPLITTER_WIDTH : 0;
  const rightSplitter = rightOpen ? SPLITTER_WIDTH : 0;
  const available = Math.max(0, total - defaults.minCenter - leftSplitter - rightSplitter);
  const leftMin = leftOpen ? defaults.minLeft : 0;
  const rightMin = rightOpen ? defaults.minRight : 0;
  const requestedLeft = leftOpen ? leftWidth : 0;
  const requestedRight = rightOpen ? rightWidth : 0;
  const requested = requestedLeft + requestedRight;
  if (requested > available) {
    const extraBudget = Math.max(0, available - leftMin - rightMin);
    const extraRequested = requested - leftMin - rightMin;
    const scale = extraRequested > 0 ? Math.min(1, extraBudget / extraRequested) : 0;
    if (leftOpen) leftWidth = leftMin + (leftWidth - leftMin) * scale;
    if (rightOpen) rightWidth = rightMin + (rightWidth - rightMin) * scale;
  }
  const leftTrack = leftOpen ? leftWidth : 0;
  const rightTrack = rightOpen ? rightWidth : 0;
  return {
    leftWidth, rightWidth, leftTrack, rightTrack, leftSplitter, rightSplitter,
    centerWidth: Math.max(0, total - leftTrack - rightTrack - leftSplitter - rightSplitter),
    narrow,
  };
}

/**
 * Bind once per rendered workbench. No state writes during pointermove/resize.
 * onCommit(leftWidth, rightWidth) runs only when a user adjustment finishes.
 */
export function bindPrepLayout(root, state, onCommit) {
  const previous = bindings.get(root);
  previous?.cleanup();
  const shell = root.querySelector('.prep-v2');
  const grid = root.querySelector('.prep-v2-grid');
  if (!shell || !grid) return () => {};

  const win = root.ownerDocument.defaultView;
  const layout = { ...PREP_LAYOUT_DEFAULTS, ...state.ui?.prepLayout };
  let widths = constrainPrepWidths(layout, grid.clientWidth);
  let desired = { leftWidth: widths.leftWidth, rightWidth: widths.rightWidth };
  let activeDrag = null;
  let activeKey = null;
  let disposed = false;
  const removers = [];
  const entry = { narrowPanel: previous?.narrowPanel || null, cleanup: null };
  const panels = {
    left: root.querySelector('.prep-left'),
    right: root.querySelector('.prep-right'),
  };
  const toggles = {
    left: root.querySelector('[data-toggle-left]'),
    right: root.querySelector('[data-toggle-right]'),
  };
  const separators = [...root.querySelectorAll('[data-split]')];
  const listen = (node, type, handler, options) => {
    node?.addEventListener(type, handler, options);
    removers.push(() => node?.removeEventListener(type, handler, options));
  };

  function sideRange(side) {
    const left = side === 'left';
    const minimum = left ? PREP_LAYOUT_DEFAULTS.minLeft : PREP_LAYOUT_DEFAULTS.minRight;
    const other = left ? widths.rightTrack : widths.leftTrack;
    const available = grid.clientWidth - other - widths.leftSplitter - widths.rightSplitter - PREP_LAYOUT_DEFAULTS.minCenter;
    return { min: minimum, max: Math.max(minimum, Math.min(left ? 480 : 520, available)) };
  }

  function requestWidth(side, value) {
    const range = sideRange(side);
    desired[`${side}Width`] = Math.max(range.min, Math.min(range.max, value));
  }

  function paint() {
    if (disposed) return;
    widths = constrainPrepWidths({ ...layout, ...desired }, grid.clientWidth);
    shell.classList.toggle('is-narrow', widths.narrow);
    shell.dataset.layoutReady = 'true';
    shell.style.setProperty('--prep-left', `${widths.leftTrack}px`);
    shell.style.setProperty('--prep-right', `${widths.rightTrack}px`);
    grid.dataset.narrowPanel = widths.narrow ? entry.narrowPanel || 'none' : 'none';
    for (const side of ['left', 'right']) {
      const opened = widths.narrow ? entry.narrowPanel === side : layout[`${side}Open`];
      if (panels[side]) panels[side].hidden = !opened;
      if (toggles[side]) {
        toggles[side].textContent = `${opened ? '收起' : ''}${side === 'left' ? '资源' : '流程'}`;
        toggles[side].setAttribute('aria-expanded', String(Boolean(opened)));
        toggles[side].setAttribute('aria-controls', `prep-${side}`);
      }
    }
    for (const sep of separators) {
      const side = sep.dataset.split;
      const visible = !widths.narrow && layout[`${side}Open`];
      sep.hidden = !visible;
      sep.tabIndex = visible ? 0 : -1;
      const range = sideRange(side);
      sep.setAttribute('aria-valuemin', String(range.min));
      sep.setAttribute('aria-valuemax', String(Math.round(range.max)));
      sep.setAttribute('aria-valuenow', String(Math.round(widths[`${side}Width`])));
    }
  }

  function commit() {
    if (disposed) return;
    desired = { leftWidth: widths.leftWidth, rightWidth: widths.rightWidth };
    onCommit?.(desired.leftWidth, desired.rightWidth);
  }

  function finishPointer(event, cancelled = false) {
    const drag = activeDrag;
    if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
    activeDrag = null;
    shell.classList.remove('is-resizing');
    try {
      if (drag.sep.hasPointerCapture(drag.pointerId)) drag.sep.releasePointerCapture(drag.pointerId);
    } catch { /* An interrupted render may already have released capture. */ }
    if (cancelled) desired = { ...drag.start };
    paint();
    if (!cancelled) commit();
  }

  function finishKey(restoreFocus = true) {
    if (!activeKey) return;
    const side = activeKey;
    activeKey = null;
    commit();
    // A commit may replace the DOM; restore focus to its newly rendered separator.
    if (restoreFocus) {
      win.requestAnimationFrame(() => {
        const replacement = root.querySelector(`[data-split="${side}"]`);
        if (replacement && !replacement.hidden) replacement.focus({ preventScroll: true });
      });
    }
  }

  for (const sep of separators) {
    const side = sep.dataset.split;
    listen(sep, 'pointerdown', (event) => {
      if (disposed || widths.narrow || !layout[`${side}Open`] || activeDrag ||
          event.button !== 0 || event.isPrimary === false) return;
      finishKey(false);
      if (disposed) return;
      activeDrag = {
        sep, side, pointerId: event.pointerId, x: event.clientX,
        start: { leftWidth: widths.leftWidth, rightWidth: widths.rightWidth },
      };
      desired = { ...activeDrag.start };
      sep.focus({ preventScroll: true });
      try { sep.setPointerCapture(event.pointerId); } catch { /* Window listeners remain a fallback. */ }
      shell.classList.add('is-resizing');
      event.preventDefault();
    });
    listen(sep, 'lostpointercapture', (event) => finishPointer(event, true));
    listen(sep, 'keydown', (event) => {
      if (disposed || widths.narrow || !layout[`${side}Open`] || activeDrag) return;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      activeKey = side;
      desired = { leftWidth: widths.leftWidth, rightWidth: widths.rightWidth };
      const field = `${side}Width`;
      const step = event.shiftKey ? 24 : 12;
      if (event.key === 'Home') requestWidth(side, sideRange(side).min);
      else if (event.key === 'End') requestWidth(side, sideRange(side).max);
      else requestWidth(side, desired[field] + (event.key === 'ArrowRight' ? 1 : -1) * (side === 'left' ? 1 : -1) * step);
      paint();
    });
    listen(sep, 'keyup', (event) => {
      if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) finishKey();
    });
    listen(sep, 'blur', () => finishKey(false));
  }

  listen(win, 'pointermove', (event) => {
    if (!activeDrag || event.pointerId !== activeDrag.pointerId) return;
    const { start, side, x } = activeDrag;
    desired = { ...start };
    requestWidth(side, start[`${side}Width`] + (event.clientX - x) * (side === 'left' ? 1 : -1));
    paint();
    event.preventDefault();
  }, { passive: false });
  listen(win, 'pointerup', (event) => finishPointer(event));
  listen(win, 'pointercancel', (event) => finishPointer(event, true));
  listen(win, 'blur', () => {
    finishPointer(null, true);
    finishKey(false);
  });

  // Mobile panels share one bounded area; these controls do not alter desktop preferences.
  listen(root, 'click', (event) => {
    if (!widths.narrow || disposed) return;
    const toggle = event.target.closest?.('[data-toggle-left], [data-toggle-right]');
    if (toggle && root.contains(toggle)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const side = toggle.hasAttribute('data-toggle-left') ? 'left' : 'right';
      entry.narrowPanel = entry.narrowPanel === side ? null : side;
      paint();
      return;
    }
    if (event.target.closest?.('[data-catalog], [data-open-staging], [data-flow-block]')) {
      entry.narrowPanel = null;
      paint();
    }
  }, true);

  const resize = () => {
    if (disposed) return;
    if (shell.isConnected === false) {
      entry.cleanup();
      return;
    }
    if (activeDrag) finishPointer(null, true);
    paint();
  };
  listen(win, 'resize', resize);
  const observer = win.ResizeObserver ? new win.ResizeObserver(resize) : null;
  observer?.observe(grid);
  entry.cleanup = () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    removers.forEach((remove) => remove());
    if (activeDrag) {
      try { activeDrag.sep.releasePointerCapture(activeDrag.pointerId); } catch { /* Already released. */ }
      activeDrag = null;
    }
    activeKey = null;
    shell.classList.remove('is-resizing');
  };
  bindings.set(root, entry);
  paint();
  return entry.cleanup;
}
