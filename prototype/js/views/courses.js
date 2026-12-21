import * as api from '../services/mockApi.js';
import { escapeHtml, draftStatusLabel } from './helpers.js';
import { getProjects, getLessons } from '../domain/workspace.js';
import { icon } from './icons.js';
import { mobileToggle } from './shell.js';

export function renderCourses(root, state) {
  const projects = getProjects(state);
  const project = projects.find(p => p.id === (state.ui.browseProjectId || state.workspace.activeProjectId)) || projects[0];
  const lessons = getLessons(state, project.id);
  const stats = api.getStats(state);
  root.innerHTML = `<div class="workspace-page">
    <header class="workspace-topbar"><div class="page-heading">${mobileToggle()}<h1>我的课程</h1><span class="muted">${projects.length} 个项目</span></div>
      <button type="button" data-new-project>${icon('plus', 16)} 新建课程</button></header>
    <div class="workspace-body">
      <section class="workspace-primary">
        <div class="eyebrow">课程项目</div>
        <div class="course-project-tabs">${projects.map(p => `<button type="button" data-project="${escapeHtml(p.id)}" class="${p.id === project.id ? 'active' : ''}">${icon('folder', 17)} ${escapeHtml(p.title)}</button>`).join('')}</div>
        <div class="section-heading"><div><h2>${escapeHtml(project.title)}</h2><p class="muted">按课次准备，沿教学流程展开。</p></div><button type="button" data-new-lesson="${escapeHtml(project.id)}">${icon('plus', 16)} 添加课次</button></div>
        <div class="row-list">${lessons.map(lesson => {
          const active = lesson.id === state.workspace.activeLessonId;
          const snapshot = active ? state : lesson.snapshot;
          const draft = snapshot?.draft;
          const pubCount = snapshot?.publications?.length || 0;
          return `<button type="button" class="workspace-row ${active ? 'active' : ''}" data-lesson="${escapeHtml(lesson.id)}">
            <span class="lesson-number">${String(lesson.ordinal || 1).padStart(2, '0')}</span>
            <span class="row-main"><strong>${escapeHtml(lesson.title)}</strong><span class="muted">${draft?.blocks?.length || 0} 份材料 · ${pubCount ? `已发布 ${pubCount} 版` : '尚未发布'}</span></span>
            <span class="row-meta">${active ? '当前课次' : escapeHtml(draftStatusLabel(draft?.status || 'clean'))}</span>${icon('arrow', 17)}
          </button>`;
        }).join('')}</div>
        <div class="course-bottom-note">${icon('folder', 18)}<div><strong>一门课程，一个持续生长的项目</strong><p class="muted">知识与资源可复用，每次课保留自己的草稿、发布版本和课堂记录。</p></div></div>
      </section>
      <aside class="workspace-inspector">
        <div class="eyebrow">继续工作</div><h2>${escapeHtml(state.unit.title)}</h2><p class="muted">${escapeHtml(state.course.title)}</p>
        <button type="button" class="primary inspector-primary" data-nav="prep">${icon('prep', 17)} 继续备课</button>
        <div class="inspector-section"><h3>当前课次</h3><dl class="property-list"><div><dt>草稿</dt><dd>${escapeHtml(draftStatusLabel(state.draft.status))}</dd></div><div><dt>发布版本</dt><dd>${state.publications.length}</dd></div><div><dt>教学材料</dt><dd>${state.draft.blocks.length}</dd></div></dl></div>
        <div class="inspector-section"><h3>教学待办 <span class="muted">演示</span></h3><button class="inspector-link" type="button" data-nav="teach"><span>待批阅作品</span><strong>${stats.pendingReview}</strong></button><button class="inspector-link" type="button" data-nav="teach"><span>待回应求助</span><strong>${stats.waitingTeacher}</strong></button><button class="inspector-link" type="button" data-nav="knowledge"><span>知识贡献</span><strong>${stats.pendingContrib}</strong></button></div>
        <div class="inspector-section"><h3>课程工作流</h3><p class="muted">备课 → 发布检查 → 授课<br>学生阅读材料与课堂活动分别开放。</p><div class="toolbar"><button type="button" data-nav="publish">发布检查</button><button type="button" data-nav="teach">授课桌面</button></div></div>
      </aside>
    </div>
  </div>`;
}
