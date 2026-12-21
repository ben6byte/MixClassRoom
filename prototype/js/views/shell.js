import { escapeHtml } from './helpers.js';
import { icon } from './icons.js';
import { getProjects, getLessons } from '../domain/workspace.js';

export const navigation = [
  ['courses', '我的课程', 'course'], ['prep', '备课桌面', 'prep'],
  ['publish', '发布检查', 'check'], ['teach', '授课桌面', 'teach'],
  ['knowledge', '知识库', 'book'], ['resources', '教学资源', 'resource'],
  ['plugins', '插件与工具', 'plugin'],
];

export function mobileToggle() {
  return `<button class="mobile-sidebar-toggle" type="button" data-sidebar-toggle aria-label="展开导航">${icon('panel')}</button>`;
}

export function renderShell(root, state) {
  const scroll = root.querySelector('.sidebar-scroll')?.scrollTop || 0;
  const account = state.account || { name: '演示教师', signedIn: true };
  const projects = getProjects(state);
  const activeLesson = state.workspace.activeLessonId;
  const nav = navigation.map(([route, title, glyph]) =>
    `<button class="nav-item ${state.ui.route === route ? 'active' : ''}" type="button" data-nav="${route}" ${state.ui.route === route ? 'aria-current="page"' : ''} title="${title}">
      <span class="nav-icon">${icon(glyph)}</span><span class="nav-label">${title}</span>
    </button>`).join('');
  const folders = projects.map(project => {
    const open = !(state.ui.closedProjects || []).includes(project.id);
    return `<section class="project-folder">
      <div class="folder-row">
        <button type="button" data-folder-toggle="${escapeHtml(project.id)}" aria-label="${open ? '收起' : '展开'} ${escapeHtml(project.title)}" aria-expanded="${open}">${icon(open ? 'chevronDown' : 'chevron')}</button>
        <button class="folder-title" type="button" data-project="${escapeHtml(project.id)}" title="${escapeHtml(project.title)}">${icon('folder')}<span>${escapeHtml(project.title)}</span></button>
        <button type="button" data-new-lesson="${escapeHtml(project.id)}" title="添加课次" aria-label="为 ${escapeHtml(project.title)} 添加课次">${icon('plus', 15)}</button>
      </div>
      <div class="lesson-list" ${open ? '' : 'hidden'}>${getLessons(state, project.id).map(lesson =>
        `<button type="button" class="lesson-item ${lesson.id === activeLesson ? 'active' : ''}" data-lesson="${escapeHtml(lesson.id)}" title="${escapeHtml(lesson.title)}" ${lesson.id === activeLesson ? 'aria-current="true"' : ''}>${icon('file', 15)}<span>${String(lesson.ordinal || 1).padStart(2, '0')} ${escapeHtml(lesson.title)}</span></button>`).join('')}
      </div>
    </section>`;
  }).join('');
  root.innerHTML = `
    <div class="sidebar-brand">
      <span class="brand-mark" aria-hidden="true">弥</span><span class="brand-name">弥帧上课</span>
      <button class="sidebar-toggle" type="button" data-sidebar-toggle aria-label="收起或展开导航" title="收起或展开导航">${icon('panel')}</button>
    </div>
    <div class="sidebar-scroll">
      <nav class="nav-primary" aria-label="工作区">${nav}</nav>
      <div class="nav-section-label"><span>课程项目</span><button type="button" data-new-project aria-label="新建课程项目" title="新建课程项目">${icon('plus', 16)}</button></div>
      <div class="project-list">${folders}</div>
    </div>
    <div class="sidebar-footer">
      ${state.ui.profileMenu ? `<div class="profile-menu">
        <p>${account.signedIn ? '本机演示账号' : '访客模式'}</p>
        <button type="button" data-nav="account">${icon('user')} 个人信息</button>
        <button type="button" data-nav="settings">${icon('settings')} 设置</button>
        ${account.signedIn ? `<button type="button" data-local-logout>${icon('logout')} 退出演示账号</button>` : `<button type="button" data-nav="account">${icon('login')} 登录</button>`}
      </div>` : ''}
      <button type="button" class="profile-trigger" data-profile-toggle aria-label="个人菜单" aria-expanded="${Boolean(state.ui.profileMenu)}">
        <span class="profile-avatar">${account.signedIn ? escapeHtml((account.name || '教师').slice(0, 1)) : icon('user')}</span>
        <span class="profile-copy"><strong>${account.signedIn ? escapeHtml(account.name || '演示教师') : '访客'}</strong><small>本地原型 · ${account.signedIn ? '教师' : '未登录'}</small></span>
        ${icon('more', 16)}
      </button>
    </div>`;
  root.querySelector('.sidebar-scroll').scrollTop = scroll;
}

export function renderWorkspaceDialog(host, state) {
  const dialog = state.ui.workspaceDialog;
  if (!dialog) { host.innerHTML = ''; return; }
  const project = getProjects(state).find(p => p.id === dialog.projectId);
  const lesson = dialog.kind === 'lesson';
  host.innerHTML = `<div class="overlay">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
      <header><h2 id="create-title">${lesson ? '新建一次课' : '新建课程项目'}</h2><button type="button" data-dialog-close aria-label="关闭">${icon('close')}</button></header>
      <p class="muted">${lesson ? `在「${escapeHtml(project?.title || '当前课程')}」中独立准备本次课的材料与教学流程。` : '每门课是一个项目文件夹，里面按课次组织备课。'}</p>
      <form data-create-workspace>
        <label class="field-label" for="workspace-name">${lesson ? '本次课名称' : '课程名称'}</label>
        <input id="workspace-name" name="title" maxlength="80" required placeholder="${lesson ? '例如：镜头衔接与动作连续性' : '例如：微电影编导'}" autocomplete="off">
        <p class="muted">保存在当前浏览器，可在左侧随时继续准备。</p>
        <div class="toolbar"><button class="primary" type="submit">${lesson ? '创建并开始备课' : '创建课程'}</button><button type="button" data-dialog-close>取消</button></div>
      </form>
    </section></div>`;
  host.querySelector('input')?.focus();
}
