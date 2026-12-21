import { getState, patchStateQuiet } from '../services/store.js';
import { applyEditableFields, updateCourseBlock } from '../domain/workbench.js';

/** 每个材料有自己的编辑缓冲；持久化不触发 render。 */
export const prepBuffer = {
  title: null, body: null, tip: null, aiInput: null, search: null, contextKey: null,
};

export function bufferKey(state) {
  const wb = state.workbench || {};
  if (wb.mode === 'staging' && wb.activeStagingId) return `staging:${wb.activeStagingId}`;
  if (state.draft?.selectedBlockId) return `course:${state.draft.selectedBlockId}`;
  return 'none';
}

export function activateBuffer(state) {
  const key = bufferKey(state);
  const saved = state.workbench?.editorBuffers?.[key] || {};
  Object.assign(prepBuffer, {
    contextKey: key,
    title: saved.title ?? null, body: saved.body ?? null, tip: saved.tip ?? null,
    aiInput: state.workbench?.aiInput || '', search: state.workbench?.search || '',
  });
}

export function captureFromDom(root) {
  const state = getState();
  if (!state?.workbench) return;
  const key = root.querySelector('.prep-v2')?.dataset.contextKey || prepBuffer.contextKey;
  if (!key) return;
  const fields = { ...(state.workbench.editorBuffers?.[key] || {}) };
  for (const field of ['title', 'body', 'tip']) {
    const el = root.querySelector(`[data-field="${field}"]`);
    if (el) fields[field] = el.value;
  }
  const ai = root.querySelector('[data-field="ai-input"]');
  const search = root.querySelector('[data-field="search"]');
  patchStateQuiet(s => ({
    ...s,
    workbench: {
      ...s.workbench,
      editorBuffers: { ...(s.workbench.editorBuffers || {}), ...(key === 'none' ? {} : { [key]: fields }) },
      aiInput: ai ? ai.value : s.workbench.aiInput || '',
      search: search ? search.value : s.workbench.search || '',
    },
  }));
  activateBuffer(getState());
}

export function restoreToDom(root, state) {
  activateBuffer(state);
  for (const [field, value] of [
    ['title', prepBuffer.title], ['body', prepBuffer.body], ['tip', prepBuffer.tip],
    ['ai-input', prepBuffer.aiInput], ['search', prepBuffer.search],
  ]) {
    const el = root.querySelector(`[data-field="${field}"]`);
    if (el && value != null) el.value = value;
  }
}

export function flushFields() {
  return { title: prepBuffer.title, body: prepBuffer.body, tip: prepBuffer.tip };
}

/** 仅在明确写入当前对象后清除它的缓冲；切换材料不调用。 */
export function clearContentBuffer(key = prepBuffer.contextKey) {
  const state = getState();
  if (state?.workbench) {
    const editorBuffers = { ...(state.workbench.editorBuffers || {}) };
    delete editorBuffers[key];
    patchStateQuiet(s => ({ ...s, workbench: { ...s.workbench, editorBuffers } }));
  }
  prepBuffer.title = prepBuffer.body = prepBuffer.tip = null;
}

/** 保存/学生预览/发布检查前写入课程缓冲，制作半成品仍独立。 */
export function commitCourseBuffers() {
  let state = getState();
  const buffers = { ...(state.workbench.editorBuffers || {}) };
  for (const [key, fields] of Object.entries(buffers)) {
    if (!key.startsWith('course:')) continue;
    const id = key.slice(7);
    const block = state.draft.blocks.find(b => b.id === id);
    if (block) {
      const next = applyEditableFields(block, fields);
      if (JSON.stringify(block) !== JSON.stringify(next)) {
        const result = updateCourseBlock(state, id, next);
        if (result.ok) state = result.data;
      }
    }
    delete buffers[key];
  }
  const before = getState();
  state.draft = { ...state.draft, selectedBlockId: before.draft.selectedBlockId };
  state.workbench = { ...before.workbench, editorBuffers: buffers };
  patchStateQuiet(state);
  activateBuffer(state);
}
