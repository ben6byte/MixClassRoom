import assert from 'node:assert/strict';
import { bindPrepLayout, constrainPrepWidths } from '../js/views/prepLayout.js';

function makeLayoutHost(width = 1000) {
  class Element extends EventTarget {
    constructor() {
      super();
      this.dataset = {};
      this.attributes = new Map();
      this.values = new Map();
      this.hidden = false;
      this.isConnected = true;
      this.style = {
        setProperty: (name, value) => this.values.set(name, value),
        getPropertyValue: (name) => this.values.get(name),
      };
      const classes = new Set();
      this.classList = {
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name),
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
        contains: (name) => classes.has(name),
      };
    }
    setAttribute(name, value) { this.attributes.set(name, value); }
    hasAttribute(name) { return this.attributes.has(name); }
    focus() { this.focused = true; }
    setPointerCapture(id) { this.captured = id; }
    hasPointerCapture(id) { return this.captured === id; }
    releasePointerCapture() { this.captured = null; }
    closest(selector) {
      return selector.split(',').some((part) => this.hasAttribute(part.trim().slice(1, -1))) ? this : null;
    }
  }
  const win = new EventTarget();
  win.requestAnimationFrame = (fn) => fn();
  const observers = [];
  win.ResizeObserver = class {
    constructor(fn) { this.callback = fn; observers.push(this); }
    observe() {}
    disconnect() { this.disconnected = true; }
  };
  const root = new Element();
  root.ownerDocument = { defaultView: win };
  const shell = new Element();
  const grid = new Element();
  grid.clientWidth = width;
  const left = new Element();
  const right = new Element();
  const toggleLeft = new Element();
  toggleLeft.setAttribute('data-toggle-left', '');
  const toggleRight = new Element();
  toggleRight.setAttribute('data-toggle-right', '');
  const splitLeft = new Element();
  splitLeft.dataset.split = 'left';
  const splitRight = new Element();
  splitRight.dataset.split = 'right';
  const entries = {
    '.prep-v2': shell, '.prep-v2-grid': grid,
    '.prep-left': left, '.prep-right': right,
    '[data-toggle-left]': toggleLeft, '[data-toggle-right]': toggleRight,
    '[data-split="left"]': splitLeft, '[data-split="right"]': splitRight,
  };
  root.querySelector = (selector) => entries[selector] || null;
  root.querySelectorAll = (selector) => selector === '[data-split]' ? [splitLeft, splitRight] : [];
  root.contains = (element) => Object.values(entries).includes(element);
  return { root, shell, grid, win, observers, left, right, toggleLeft, toggleRight, splitLeft, splitRight };
}

function fire(target, type, fields = {}) {
  const event = new Event(type, { cancelable: true });
  for (const [name, value] of Object.entries(fields)) {
    Object.defineProperty(event, name, { value });
  }
  target.dispatchEvent(event);
  return event;
}

const cases = [
  ['saved large widths keep a usable center', () => {
    const value = constrainPrepWidths({ leftWidth: 480, rightWidth: 520 }, 900);
    assert.equal(value.narrow, false);
    assert.ok(value.centerWidth >= 320);
    assert.ok(value.leftWidth >= 160 && value.rightWidth >= 200);
    assert.equal(value.leftTrack + value.rightTrack + value.leftSplitter + value.rightSplitter + value.centerWidth, 900);
  }],
  ['collapsed left consumes no track and keeps its saved preference', () => {
    const value = constrainPrepWidths({ leftOpen: false, leftWidth: 470, rightWidth: 520 }, 850);
    assert.equal(value.leftTrack, 0);
    assert.equal(value.leftSplitter, 0);
    assert.equal(value.leftWidth, 470);
    assert.equal(value.rightWidth, 520);
    assert.equal(value.centerWidth, 324);
  }],
  ['collapsed right consumes no track and both collapsed free the center', () => {
    const one = constrainPrepWidths({ rightOpen: false, rightWidth: 510, leftWidth: 480 }, 850);
    assert.equal(one.rightTrack, 0);
    assert.equal(one.rightSplitter, 0);
    assert.equal(one.rightWidth, 510);
    assert.equal(one.centerWidth, 364);
    const both = constrainPrepWidths({ leftOpen: false, rightOpen: false }, 900);
    assert.equal(both.centerWidth, 900);
  }],
  ['phone uses a full-width center without erasing desktop widths', () => {
    const value = constrainPrepWidths({ leftWidth: 300, rightWidth: 360 }, 390);
    assert.equal(value.narrow, true);
    assert.equal(value.leftTrack + value.rightTrack + value.leftSplitter + value.rightSplitter, 0);
    assert.equal(value.centerWidth, 390);
    assert.equal(value.leftWidth, 300);
    assert.equal(value.rightWidth, 360);
  }],
  ['invalid stored widths normalize to safe values', () => {
    const value = constrainPrepWidths({ leftWidth: NaN, rightWidth: Infinity }, 1200);
    assert.equal(value.leftWidth, 220);
    assert.equal(value.rightWidth, 280);
    const negative = constrainPrepWidths({ leftWidth: -1, rightWidth: 'bad' }, 1200);
    assert.equal(negative.leftWidth, 160);
    assert.equal(negative.rightWidth, 280);
    assert.equal(constrainPrepWidths({}, NaN).centerWidth, 0);
  }],
  ['repeated keyboard or pointer requests never exhaust the center', () => {
    for (const total of [820, 850, 960, 1280, 1800]) {
      for (const left of [-100, 160, 220, 480, 10000]) {
        for (const right of [-100, 200, 280, 520, 10000]) {
          const value = constrainPrepWidths({ leftWidth: left, rightWidth: right }, total);
          assert.ok(value.centerWidth >= 320 - 1e-8);
          assert.ok(value.leftWidth >= 160 && value.leftWidth <= 480);
          assert.ok(value.rightWidth >= 200 && value.rightWidth <= 520);
          const again = constrainPrepWidths(value, total);
          assert.ok(Math.abs(again.leftWidth - value.leftWidth) < 1e-8);
          assert.ok(Math.abs(again.rightWidth - value.rightWidth) < 1e-8);
        }
      }
    }
  }],
  ['keyboard commits once at release and cleanup removes old listeners', () => {
    const host = makeLayoutHost(900);
    const commits = [];
    const state = { ui: { prepLayout: { leftWidth: 220, rightWidth: 280 } } };
    const cleanup = bindPrepLayout(host.root, state, (...values) => commits.push(values));
    fire(host.splitLeft, 'keydown', { key: 'End' });
    fire(host.splitLeft, 'keydown', { key: 'ArrowRight' });
    assert.equal(commits.length, 0);
    assert.equal(host.shell.values.get('--prep-right'), '280px');
    fire(host.splitLeft, 'keyup', { key: 'ArrowRight' });
    assert.deepEqual(commits, [[288, 280]]);
    assert.equal(host.splitLeft.focused, true);
    cleanup();
    fire(host.splitLeft, 'keydown', { key: 'ArrowLeft' });
    fire(host.splitLeft, 'keyup', { key: 'ArrowLeft' });
    assert.equal(commits.length, 1);
    assert.equal(host.observers[0].disconnected, true);
  }],
  ['pointer capture commits at completion; cancelled and foreign pointers do not', () => {
    const host = makeLayoutHost(900);
    const commits = [];
    const cleanup = bindPrepLayout(host.root, { ui: { prepLayout: {} } }, (...values) => commits.push(values));
    fire(host.splitRight, 'pointerdown', { pointerId: 7, button: 0, clientX: 600 });
    assert.equal(host.splitRight.captured, 7);
    fire(host.win, 'pointermove', { pointerId: 8, clientX: -1000 });
    assert.equal(host.shell.values.get('--prep-right'), '280px');
    fire(host.win, 'pointermove', { pointerId: 7, clientX: -1000 });
    assert.equal(commits.length, 0);
    assert.equal(host.shell.values.get('--prep-left'), '220px');
    assert.equal(host.shell.values.get('--prep-right'), '348px');
    fire(host.win, 'pointerup', { pointerId: 7 });
    assert.deepEqual(commits, [[220, 348]]);
    fire(host.splitLeft, 'pointerdown', { pointerId: 9, button: 0, clientX: 200 });
    fire(host.win, 'pointermove', { pointerId: 9, clientX: 100 });
    fire(host.win, 'pointercancel', { pointerId: 9 });
    assert.equal(commits.length, 1);
    assert.equal(host.shell.values.get('--prep-left'), '220px');
    assert.equal(host.splitLeft.captured, null);
    cleanup();
  }],
  ['resize keeps one optional mobile panel and preserves desktop preferences', () => {
    const host = makeLayoutHost(1000);
    const commits = [];
    const state = { ui: { prepLayout: { leftWidth: 400, rightWidth: 400, leftOpen: false } } };
    const cleanup = bindPrepLayout(host.root, state, (...values) => commits.push(values));
    assert.equal(host.shell.values.get('--prep-left'), '0px');
    host.grid.clientWidth = 390;
    fire(host.win, 'resize');
    assert.equal(host.shell.classList.contains('is-narrow'), true);
    assert.equal(host.left.hidden, true);
    assert.equal(host.right.hidden, true);
    assert.equal(host.splitLeft.hidden, true);
    fire(host.root, 'click', { target: host.toggleLeft });
    assert.equal(host.left.hidden, false);
    assert.equal(host.right.hidden, true);
    fire(host.root, 'click', { target: host.toggleRight });
    assert.equal(host.left.hidden, true);
    assert.equal(host.right.hidden, false);
    assert.equal(commits.length, 0);
    host.grid.clientWidth = 1000;
    fire(host.win, 'resize');
    assert.equal(host.left.hidden, true);
    assert.equal(host.right.hidden, false);
    assert.equal(host.shell.values.get('--prep-right'), '400px');
    cleanup();
  }],
  ['rebinding disconnects the previous observer and commits only once', () => {
    const host = makeLayoutHost();
    const commits = [];
    const state = { ui: { prepLayout: {} } };
    bindPrepLayout(host.root, state, () => commits.push('old'));
    const cleanup = bindPrepLayout(host.root, state, () => commits.push('new'));
    assert.equal(host.observers[0].disconnected, true);
    fire(host.splitLeft, 'keydown', { key: 'ArrowRight' });
    fire(host.splitLeft, 'keyup', { key: 'ArrowRight' });
    assert.deepEqual(commits, ['new']);
    cleanup();
  }],
];

for (const [name, run] of cases) {
  run();
  console.log(`PASS ${name}`);
}
console.log(`${cases.length} layout tests passed (constraints and event lifecycle; not browser rendering)`);
