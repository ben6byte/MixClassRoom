import * as api from '../services/mockApi.js';
import { escapeHtml, renderBlockBody, navModeLabel, pubLabel } from './helpers.js';
import { getState } from '../services/store.js';

export function renderOverlays(host, state) {
  host.innerHTML = '';
  if (state.ui.previewOpen) {
    host.appendChild(buildPreviewModal(state));
  }
  if (state.ui.screenCastOpen) {
    host.appendChild(buildScreenCastModal(state));
  }
}

function buildPreviewModal(state) {
  const r = api.getStudentPreview();
  const preview = r.ok ? r.data : null;

  const blocksHtml = (preview?.blocks || [])
    .map(
      (b) =>
        `<div class="content-block" style="margin-bottom:0.65rem" data-block-id="${escapeHtml(b.id)}">
          <h3 style="margin-top:0">${escapeHtml(b.title)}</h3>
          ${renderBlockBody(b, { showTeacher: false, audience: 'student', knowledge: state.knowledge })}
        </div>`,
    )
    .join('');

  const wrap = document.createElement('div');
  wrap.className = 'overlay';
  wrap.innerHTML = `
    <div class="modal wide">
      <header>
        <h2>学生预览 <span class="proto-badge">原型演示</span></h2>
        <button type="button" data-close>关闭</button>
      </header>
      <p class="muted">按当前备课草稿生成的学生可见内容（非登录学生账号）。</p>
      ${blocksHtml || '<p class="muted">暂无学生可见内容</p>'}
    </div>
  `;
  wrap.querySelector('[data-close]')?.addEventListener('click', () => api.setPreviewOpen(false));
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) api.setPreviewOpen(false);
  });
  return wrap;
}

function buildScreenCastModal(state) {
  const sid = api.getActiveTeachSessionId();
  const r = api.getScreenCast(sid);
  const cast = r.ok ? r.data : null;

  const wrap = document.createElement('div');
  wrap.className = 'overlay screencast';

  if (!cast) {
    wrap.innerHTML = `
      <div class="modal">
        <header><h2>投屏视图</h2><button type="button" data-close>关闭</button></header>
        <p>${escapeHtml(r.error?.message || '无法生成投屏')}</p>
      </div>`;
  } else {
    const current = cast.currentBlock;
    const fullState = getState();
    wrap.innerHTML = `
      <div class="modal wide">
        <header>
          <h2>投屏视图 <span class="proto-badge">原型演示</span></h2>
          <button type="button" data-close>关闭</button>
        </header>
        <p class="muted">${escapeHtml(pubLabel(fullState, cast.publicationId))} · ${escapeHtml(navModeLabel(cast.navigationMode))}</p>
        <div class="content-block" data-block-id="${escapeHtml(current?.id || '')}">
          <h2 style="margin-top:0">${escapeHtml(current?.title || '当前无选中内容')}</h2>
          ${
            current
              ? renderBlockBody(current, {
                  showTeacher: false,
                  audience: 'screencast',
                  knowledge: fullState.knowledge,
                })
              : ''
          }
        </div>
      </div>`;
  }

  wrap.querySelector('[data-close]')?.addEventListener('click', () => api.setScreenCastOpen(false));
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) api.setScreenCastOpen(false);
  });
  return wrap;
}
