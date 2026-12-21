import { initStore, subscribe, getState, setState, patchState } from './services/store.js';
import * as api from './services/mockApi.js';
import { renderCourses } from './views/courses.js';
import { renderPrep, disposePrep } from './views/prep.js';
import { renderPublishCheck } from './views/publishCheck.js';
import { renderTeach } from './views/teach.js';
import { renderOverlays } from './views/overlays.js';
import { renderShell, renderWorkspaceDialog, navigation } from './views/shell.js';
import { renderAccount, renderSettings } from './views/account.js';
import { renderKnowledge, renderResources, renderPlugins } from './views/library.js';
import { switchLesson, createLesson, createProject, getLessons } from './domain/workspace.js';
import { IDS } from './data/ids.js';
import { captureFromDom, commitCourseBuffers } from './views/prepBuffer.js';
import {
  mountPluginHost,
  syncPluginHostFromState,
  isPluginHostOpen,
} from '../plugin-host/ui/shell.js';
import { ensureLabHost } from '../plugin-host/labStore.js';

const routes = { courses: renderCourses, prep: renderPrep, publish: renderPublishCheck, teach: renderTeach,
  knowledge: renderKnowledge, resources: renderResources, plugins: renderPlugins, account: renderAccount, settings: renderSettings };
const routeTitles = Object.fromEntries([...navigation.map(([id,title]) => [id,title]), ['account','个人信息'], ['settings','设置']]);

function render() {
  const state = ensureLabHost(getState());
  if (state !== getState()) {
    setState(state);
    return;
  }
  if (!state) return;
  const route = routes[state.ui.route] ? state.ui.route : 'courses';
  document.title = `${route === 'account' && state.account?.signedIn === false ? '登录' : routeTitles[route]} · 弥帧上课`;
  const app = document.getElementById('app');
  app.className = `route-${route}${state.preferences?.sidebarCollapsed ? ' sidebar-collapsed' : ''}${state.ui.sidebarOpen ? ' sidebar-open' : ''}`;
  app.querySelector('.sidebar-backdrop').hidden = !state.ui.sidebarOpen;
  renderShell(document.getElementById('side-nav'), state);
  // 插件宿主挂在 #plugin-host-root，打开时不重绘销毁编辑器；主区仍可更新外壳
  if (!isPluginHostOpen()) {
    const main = document.getElementById('main');
    disposePrep();
    main.onclick = null;
    main.oninput = null;
    main.onchange = null;
    routes[route](main, state);
  }
  renderOverlays(document.getElementById('overlays'), state);
  renderWorkspaceDialog(document.getElementById('shell-dialogs'), state);
  syncPluginHostFromState();
}

function capturePrep() {
  if (getState().ui.route === 'prep') captureFromDom(document.getElementById('main'));
}

function onNavClick(route) {
  if (!routes[route]) return;
  capturePrep();
  if (route === 'publish') commitCourseBuffers();
  patchState(s => ({ ...s, ui: { ...s.ui, route, profileMenu: false, sidebarOpen: false, workspaceDialog: null } }));
}

function openLesson(lessonId) {
  capturePrep();
  const next = switchLesson(getState(), lessonId);
  setState({ ...next, ui: { ...next.ui, route: 'prep', browseProjectId: next.workspace.activeProjectId, sidebarOpen: false, profileMenu: false, workspaceDialog: null } });
  for (const sid of [IDS.SESSION_001, IDS.SESSION_002]) api.cacheServerSession(sid);
}

function boot() {
  initStore();
  patchState((s) => ensureLabHost(s));
  const hostRoot = document.getElementById('plugin-host-root');
  if (hostRoot) mountPluginHost(hostRoot);
  for (const sid of [IDS.SESSION_001, IDS.SESSION_002]) api.cacheServerSession(sid);
  subscribe(render);
  document.addEventListener('click', e => {
    const btn = e.target.closest('button, [data-nav]');
    if (!btn || btn.disabled) return;
    if (btn.dataset.nav) return onNavClick(btn.dataset.nav);
    if (btn.dataset.lesson) return openLesson(btn.dataset.lesson);
    const shellAction = ['data-project','data-folder-toggle','data-new-project','data-new-lesson','data-profile-toggle','data-sidebar-toggle','data-sidebar-close','data-dialog-close','data-local-logout'].some(attr => btn.hasAttribute(attr));
    if (!shellAction) return;
    capturePrep();
    if (btn.dataset.project) {
      const projectId = btn.dataset.project;
      // A course folder sets the context for knowledge and teaching as well as the course list.
      let state = getState();
      if (state.workspace.activeProjectId !== projectId) {
        const lesson = getLessons(state, projectId)[0];
        if (lesson) state = switchLesson(state, lesson.id);
      }
      setState({ ...state, ui: { ...state.ui, browseProjectId: projectId, route: 'courses', sidebarOpen: false } });
    } else if (btn.dataset.folderToggle) {
      const id = btn.dataset.folderToggle;
      patchState(s => { const set = new Set(s.ui.closedProjects || []); set.has(id) ? set.delete(id) : set.add(id); return { ...s, ui: { ...s.ui, closedProjects: [...set] } }; });
    } else if (btn.hasAttribute('data-new-project') || btn.hasAttribute('data-new-lesson')) {
      patchState(s => ({ ...s, ui: { ...s.ui, workspaceDialog: { kind: btn.hasAttribute('data-new-project') ? 'project' : 'lesson', projectId: btn.dataset.newLesson || s.workspace.activeProjectId }, profileMenu: false } }));
    } else if (btn.hasAttribute('data-dialog-close')) {
      patchState(s => ({ ...s, ui: { ...s.ui, workspaceDialog: null } }));
    } else if (btn.hasAttribute('data-profile-toggle')) {
      patchState(s => ({ ...s, ui: { ...s.ui, profileMenu: !s.ui.profileMenu } }));
    } else if (btn.hasAttribute('data-local-logout')) {
      patchState(s => ({ ...s, account: { ...(s.account || { name: '演示教师' }), signedIn: false }, ui: { ...s.ui, route: 'account', profileMenu: false, accountMessage: '' } }));
    } else if (btn.hasAttribute('data-sidebar-close')) {
      patchState(s => ({ ...s, ui: { ...s.ui, sidebarOpen: false } }));
    } else if (btn.hasAttribute('data-sidebar-toggle')) {
      if (window.innerWidth <= 1040) patchState(s => ({ ...s, ui: { ...s.ui, sidebarOpen: !s.ui.sidebarOpen } }));
      else patchState(s => ({ ...s, preferences: { ...s.preferences, sidebarCollapsed: !s.preferences?.sidebarCollapsed }, ui: { ...s.ui, sidebarOpen: false } }));
    }
  });
  document.addEventListener('submit', e => {
    if (!e.target.matches('[data-create-workspace]')) return;
    e.preventDefault();
    const title = String(new FormData(e.target).get('title') || '').trim();
    if (!title) return;
    capturePrep();
    const state = getState();
    const dialog = state.ui.workspaceDialog;
    if (!dialog) return;
    const next = dialog.kind === 'project' ? createProject(state, title) : createLesson(state, dialog.projectId, title);
    next.ui = { ...next.ui, workspaceDialog: null, sidebarOpen: false, browseProjectId: next.workspace.activeProjectId };
    setState(next);
    for (const sid of [IDS.SESSION_001, IDS.SESSION_002]) api.cacheServerSession(sid);
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const s = getState();
      if (s.ui.workspaceDialog || s.ui.profileMenu || s.ui.sidebarOpen) {
        capturePrep();
        patchState(s => ({ ...s, ui: { ...s.ui, workspaceDialog: null, profileMenu: false, sidebarOpen: false } }));
      }
    }
    if (e.key === 'Tab' && getState().ui.workspaceDialog) {
      const elements = [...document.querySelectorAll('#shell-dialogs button, #shell-dialogs input')];
      const first = elements[0], last = elements.at(-1);
      if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  });
  window.addEventListener('beforeunload', capturePrep);
  render();
}
boot();
