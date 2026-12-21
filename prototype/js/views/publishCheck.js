import * as api from '../services/mockApi.js';
import { patchState } from '../services/store.js';
import { escapeHtml as h, draftVersionLabel, draftStatusLabel, pubLabel } from './helpers.js';
import { hasUnresolvedConflict } from '../domain/draft.js';
import { hasUnpublishedChanges } from '../domain/publish.js';
import { icon } from './icons.js';
import { mobileToggle } from './shell.js';

export function renderPublishCheck(root, state) {
  const result = api.checkPublish().data;
  const changed = hasUnpublishedChanges(state);
  const unresolved = hasUnresolvedConflict(state.draft);
  const nextLabel = result.nextVersionLabel;
  const live = Object.values(state.sessions).filter(s => s.status === 'live');
  root.innerHTML = `<div class="workspace-page">
    <header class="workspace-topbar"><div class="page-heading">${mobileToggle()}<h1>发布检查</h1><span class="muted">${h(state.unit.title)}</span></div><div class="toolbar"><button type="button" data-nav="prep">返回备课</button><button type="button" data-nav="teach">授课桌面 ${icon('arrow',15)}</button></div></header>
    <div class="workspace-body"><section class="workspace-primary">
      <div class="eyebrow">本次课 · ${h(state.course.title)}</div><div class="section-heading"><div><h2>把准备好的内容交给学生</h2><p class="muted">确认材料、阅读权限与课堂活动。</p></div><span class="tag">${changed ? h(nextLabel) + ' 待发布' : '已发布'}</span></div>
      <div class="setting-row"><div><strong>目标班级</strong><p class="muted">${h(state.course.className)} · 演示班级</p></div><span class="tag">本地演示</span></div>
      <div class="setting-row"><div><strong>备课草稿</strong><p class="muted">${h(draftVersionLabel(state.draft))}</p></div><span class="tag">${h(unresolved ? '版本冲突' : draftStatusLabel(state.draft.status))}</span></div>
      <label class="setting-row"><div><strong>学生何时可以阅读</strong><p class="muted">教师提示与答案始终分别保护。</p></div><select data-policy aria-label="材料开放规则"><option value="self_study_after_publish" ${state.ui.materialOpenPolicy === 'self_study_after_publish' ? 'selected' : ''}>发布后可提前自学</option><option value="stage_gated" ${state.ui.materialOpenPolicy === 'stage_gated' ? 'selected' : ''}>按课前、课中、课后开放</option></select></label>
      <div class="inspector-section"><h3>内容变化</h3>${result.baseVersionLabel ? `<p class="muted">与已发布 ${h(result.baseVersionLabel)} 比较</p>` : '<p class="muted">本次课将生成第一份发布快照。</p>'}${(result.diffs || []).map(d => `<div class="diff-box">${h(d.summary)}</div>`).join('') || '<p class="muted">暂无正文差异</p>'}</div>
      <div class="toolbar"><button type="button" class="primary" data-publish ${result.status !== 'ready' || !changed ? 'disabled' : ''}>${icon('check',16)} ${changed ? `发布本次课 ${h(nextLabel)}` : '当前内容已发布'}</button><button type="button" data-preview>学生预览</button></div>
      <p role="status" class="muted">${h(state.ui.publishMessage || result.activityNote || '')}</p>
      <div class="inspector-section"><h3>发布记录</h3>${state.publications.length ? state.publications.slice().reverse().map(p => `<div class="workspace-row"><span>${icon('file')}</span><div class="row-main"><strong>${h(p.versionLabel)}</strong><span class="muted">${h(p.publishedAt)}</span></div><span class="tag">快照已保留</span></div>`).join('') : '<p class="muted">尚未发布。本次课的准备只在教师工作区中。</p>'}</div>
    </section><aside class="workspace-inspector"><div class="eyebrow">检查结果</div><h2>${result.status === 'ready' ? '准备就绪' : '还有内容需要处理'}</h2>${(result.issues || []).map(issue => `<div class="issue ${h(issue.level)}"><strong>${issue.level === 'blocker' ? '需处理' : issue.level === 'info' ? '已检查' : '提示'}</strong><p>${h(issue.message)}</p>${issue.fixHint ? `<small>${h(issue.fixHint)}</small>` : ''}</div>`).join('')}
      <div class="inspector-section"><h3>正在授课的版本</h3>${live.length ? live.map(s => `<p>${h(pubLabel(state,s.publicationId))} · 正在授课</p>`).join('') : '<p>当前没有进行中的课堂。</p>'}<p class="muted">发布新内容不会改变已经开始的课堂。</p></div>
      <details><summary>故障演示</summary><div class="toolbar"><button type="button" data-fault="DEMO-SCENARIO-CLASS-MISSING">班级未选</button><button type="button" data-fault="DEMO-SCENARIO-ACL-CONFLICT">知识权限冲突</button><button type="button" data-fault="">关闭故障</button></div></details>
    </aside></div></div>`;
  root.querySelector('[data-policy]').onchange = e => api.setMaterialPolicy(e.target.value);
  root.querySelector('[data-publish]').onclick = () => {
    const r = api.publishV2();
    patchState(s => ({ ...s, ui: { ...s.ui, publishMessage: r.ok ? `${r.data.publication.versionLabel} ${r.data.message}` : r.error.message } }));
  };
  root.querySelector('[data-preview]').onclick = () => api.setPreviewOpen(true);
  root.querySelectorAll('[data-fault]').forEach(btn => btn.onclick = () => api.setFaultMode(btn.dataset.fault || null));
}
