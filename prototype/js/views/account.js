import { getState, patchState, patchStateQuiet, resetDemo } from '../services/store.js';
import { escapeHtml } from './helpers.js';
import { icon } from './icons.js';
import { mobileToggle } from './shell.js';

export function renderAccount(root, state) {
  const account = { ...(state.account || { name: '演示教师', signedIn: true, bio: '' }), ...state.ui.accountDraft };
  root.innerHTML = `<div class="workspace-page">
    <header class="workspace-topbar"><div class="page-heading">${mobileToggle()}<h1>${account.signedIn ? '个人信息' : '登录'}</h1></div><span class="proto-badge">本机演示</span></header>
    <div class="workspace-body"><section class="workspace-primary">
      <div class="account-heading"><span class="profile-avatar large">${icon('user', 28)}</span><div><h2>${account.signedIn ? escapeHtml(account.name) : '欢迎来到弥帧上课'}</h2><p class="muted">${account.signedIn ? '教师 · 个人工作区' : '选择一个显示名称，体验教师工作区。'}</p></div></div>
      <form class="settings-form" data-account-form>
        <label>显示名称<input name="name" required maxlength="40" autocomplete="off" value="${escapeHtml(account.name || '')}" placeholder="如何称呼您"></label>
        <label>教学简介<textarea name="bio" rows="4" maxlength="300" placeholder="您的教学方向与课程">${escapeHtml(account.bio || '')}</textarea></label>
        <div class="toolbar"><button class="primary" type="submit">${account.signedIn ? '保存个人信息' : '进入演示工作区'}</button>${account.signedIn ? '<button type="button" data-local-logout>退出演示账号</button>' : '<button type="button" data-nav="courses">以访客继续</button>'}</div>
        <p class="muted" role="status">${escapeHtml(state.ui.accountMessage || '')}</p>
      </form>
    </section><aside class="workspace-inspector"><div class="eyebrow">账号与工作区</div><h2>属于您的教学桌面</h2><p class="muted">名称与偏好只保存在这台设备的当前浏览器。</p><div class="inspector-section"><h3>登录演示</h3><p class="muted">当前不收集密码、不连接身份服务。退出后保留本机课程；此演示切换不提供真实的数据访问隔离。</p></div><div class="inspector-section"><h3>后续接入</h3><p class="muted">学校账号、团队成员与课程角色将在真实服务阶段配置。</p><button type="button" data-nav="settings">${icon('settings', 16)} 工作区设置</button></div></aside></div></div>`;
  root.querySelector('[data-account-form]').onsubmit = e => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const name = String(form.get('name')).trim();
    if (!name) return;
    patchState(s => ({ ...s, account: { ...account, name, bio: String(form.get('bio')).trim(), signedIn: true }, ui: { ...s.ui, accountDraft: null, accountMessage: '个人信息已保存到本机。' } }));
  };
  root.querySelector('[data-account-form]').oninput = e => {
    const form = new FormData(e.currentTarget);
    patchStateQuiet(s => ({ ...s, ui: { ...s.ui, accountDraft: { name: String(form.get('name')), bio: String(form.get('bio')) } } }));
  };
}

export function renderSettings(root, state) {
  const tab = state.ui.settingsTab || 'appearance';
  const tabs = [['appearance','界面与布局'], ['teaching','教学偏好'], ['connections','模型与连接'], ['data','本地数据']];
  let content;
  if (tab === 'appearance') content = `<h2>界面与布局</h2>
    <div class="setting-row"><div><strong>外观</strong><p class="muted">黑白灰色系，紧凑的工作区布局。</p></div><span class="tag">浅色</span></div>
    <label class="setting-row"><div><strong>默认收起导航</strong><p class="muted">保留图标，把更多宽度留给备课。</p></div><input type="checkbox" data-setting="sidebarCollapsed" ${state.preferences?.sidebarCollapsed ? 'checked' : ''}></label>
    <label class="setting-row"><div><strong>紧凑教学流程</strong><p class="muted">关闭时显示缩略图，也可在备课中随时切换。</p></div><input type="checkbox" data-setting="flowCompact" ${state.ui.prepLayout?.flowCompact ? 'checked' : ''}></label>
    <div class="setting-row"><div><strong>备课栏宽</strong><p class="muted">拖动资源、编辑和流程之间的分隔线调整。</p></div><button type="button" data-reset-layout>恢复默认</button></div>`;
  else if (tab === 'teaching') content = `<h2>教学偏好</h2><div class="setting-row"><div><strong>阅读材料</strong><p class="muted">发布后可提前自学；课堂活动由教师单独开放。</p></div><span class="tag">默认</span></div><div class="setting-row"><div><strong>课堂导航</strong><p class="muted">讲解时跟随教师，实践时由教师切换自由学习。</p></div><span class="tag">默认</span></div><p class="muted">本次课的阅读策略可在发布检查中修改，导航在授课桌面切换。</p><button type="button" data-nav="publish">打开本次课发布设置</button>`;
  else if (tab === 'connections') content = `<h2>模型与连接</h2><div class="setting-row"><div><strong>备课助手</strong><p class="muted">预置演示回复；未调用外部模型。</p></div><span class="tag">模拟</span></div><div class="setting-row"><div><strong>API 费用来源</strong><p class="muted">设计支持教师分配与学生自带，真实凭证管理待接入。</p></div><span class="tag">待接入</span></div><div class="setting-row"><div><strong>Obsidian</strong><p class="muted">可在知识库导出 Markdown，双向同步待接入。</p></div><button type="button" data-nav="knowledge">知识库</button></div><div class="setting-row"><div><strong>教学插件与工具</strong><p class="muted">查看模拟工具与导演台的接入方向。</p></div><button type="button" data-nav="plugins">管理插件</button></div>`;
  else content = `<h2>本地数据</h2><p class="muted">本轮课程、草稿和偏好保存在当前浏览器。清理浏览器数据会清除这些内容。</p><div class="setting-row"><div><strong>导出工作区备份</strong><p class="muted">包含本机全部演示课程及教师内容，请自行保管。</p></div><button type="button" data-export-workspace>${icon('download', 16)} 导出 JSON</button></div><div class="setting-row"><div><strong>恢复演示样例</strong><p class="muted">会清除本机新建的课程与编辑，建议先导出备份。</p></div><button type="button" data-reset-demo>恢复样例</button></div>`;
  root.innerHTML = `<div class="workspace-page"><header class="workspace-topbar"><div class="page-heading">${mobileToggle()}<h1>设置</h1></div><span class="muted">个人工作区</span></header><div class="workspace-body"><section class="workspace-primary"><nav class="settings-tabs" aria-label="设置分类">${tabs.map(([id,title]) => `<button type="button" data-settings-tab="${id}" class="${tab === id ? 'active' : ''}">${title}</button>`).join('')}</nav><div class="settings-content">${content}<p class="muted" role="status">${escapeHtml(state.ui.settingsMessage || '')}</p></div></section><aside class="workspace-inspector"><div class="eyebrow">偏好设置</div><h2>让桌面适合您的工作</h2><p class="muted">布局偏好即时生效，并保留到下次打开。</p><div class="inspector-section"><h3>当前工作区</h3><p>${escapeHtml(state.course.title)}</p><p class="muted">${escapeHtml(state.unit.title)}</p><button type="button" data-nav="prep">返回备课桌面</button></div><div class="inspector-section"><h3>原型边界</h3><p class="muted">本地演示尚未连接账号、多人课堂或模型服务。</p></div></aside></div></div>`;
  root.onclick = e => {
    const target = e.target.closest('button');
    if (!target) return;
    if (target.dataset.settingsTab) patchState(s => ({ ...s, ui: { ...s.ui, settingsTab: target.dataset.settingsTab, settingsMessage: '' } }));
    if (target.hasAttribute('data-reset-layout')) import('../services/mockApi.js').then(api => api.resetPrepWidths());
    if (target.hasAttribute('data-export-workspace')) {
      const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob); const a = document.createElement('a');
      a.href = url; a.download = '弥帧上课-本机工作区备份.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (target.hasAttribute('data-reset-demo') && confirm('恢复样例会清除本原型中新建的课程、知识和编辑。已导出所需内容后继续？')) resetDemo();
  };
  root.querySelectorAll('[data-setting]').forEach(input => input.onchange = () => {
    const key = input.dataset.setting;
    patchState(s => ({ ...s, preferences: { ...s.preferences, ...(key === 'sidebarCollapsed' ? { sidebarCollapsed: input.checked } : {}) }, ui: { ...s.ui, ...(key === 'flowCompact' ? { prepLayout: { ...s.ui.prepLayout, flowCompact: input.checked } } : {}), settingsMessage: '布局偏好已保存。' } }));
  });
}
