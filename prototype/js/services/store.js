import { STORAGE_KEY, SCHEMA_VERSION } from '../data/ids.js';
import { createBaselineFixture } from '../data/fixture.js';
import { migrateState } from '../domain/migrate.js';
import { ensureWorkspace } from '../domain/workspace.js';

let state = null;
const listeners = new Set();

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  for (const fn of listeners) {
    try {
      fn(state);
    } catch (e) {
      console.error(e);
    }
  }
}

export function setState(next) {
  state = ensureWorkspace(next);
  persist();
  notify();
}

export function patchState(patcher) {
  const next = typeof patcher === 'function' ? patcher(state) : { ...state, ...patcher };
  setState(next);
  return state;
}

/** 编辑缓冲落盘但不重绘：保留焦点、选区与中文输入法组合态。 */
export function patchStateQuiet(patcher) {
  state = typeof patcher === 'function' ? patcher(state) : { ...state, ...patcher };
  persist();
  return state;
}

/** 仅更新内存并通知，可选跳过 persist（拖动中） */
export function patchStateSoft(patcher, { persist: doPersist = true } = {}) {
  const next = typeof patcher === 'function' ? patcher(state) : { ...state, ...patcher };
  state = next;
  if (doPersist) persist();
  notify();
  return state;
}

export function persist() {
  try {
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      state,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn('localStorage 写入失败', e);
  }
}

export function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const candidate = parsed.state || parsed;
    return ensureWorkspace(migrateState(candidate));
  } catch {
    return null;
  }
}

export function clearProjectStorage() {
  localStorage.removeItem(STORAGE_KEY);
}

export function initStore({ reset = false } = {}) {
  if (reset) {
    clearProjectStorage();
    state = ensureWorkspace(createBaselineFixture());
    persist();
    notify();
    return state;
  }
  const saved = loadFromStorage();
  if (saved && saved.fixtureId === 'DEMO-FIXTURE-001') {
    state = saved;
  } else {
    state = ensureWorkspace(createBaselineFixture());
    persist();
  }
  notify();
  return state;
}

export function resetDemo() {
  return initStore({ reset: true });
}

export function snapshotSession(sessionId) {
  const s = state.sessions[sessionId];
  return s ? structuredClone(s) : null;
}
