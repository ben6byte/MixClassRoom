import { getState, patchState, patchStateQuiet } from '../services/store.js';
import * as api from '../services/mockApi.js';
import { escapeHtml as h, renderBlockBody } from './helpers.js';
import { icon } from './icons.js';
import { newId } from '../domain/workbench.js';
import { openPluginHost } from '../../plugin-host/ui/shell.js';

const libraryState = state => state.ui.library || {};
const latestEntries = state => {
  const entries = new Map();
  for (const entry of state.knowledge || []) {
    if (!entries.has(entry.id) || entries.get(entry.id).version < entry.version) entries.set(entry.id, entry);
  }
  return [...entries.values()];
};

function setLibrary(patch, { quiet = false } = {}) {
  const update = quiet ? patchStateQuiet : patchState;
  update(state => ({
    ...state,
    ui: { ...state.ui, library: { ...libraryState(state), ...patch } },
  }));
}

function page(title, subtitle, actions, content, inspector) {
  return `<div class="workspace-page library-page">
    <div class="workspace-topbar"><div class="library-top-context"><strong>${h(title)}</strong><span>${h(subtitle)}</span></div><div class="library-actions">${actions}</div></div>
    <div class="workspace-body library-body"><section class="workspace-primary library-main">${content}</section><aside class="workspace-inspector library-inspector">${inspector}</aside></div>
  </div>`;
}

function notice() {
  return '<div class="library-feedback" role="status" aria-live="polite"></div>';
}

function feedback(root, text) {
  const el = root.querySelector('.library-feedback');
  if (el) el.textContent = text;
}

function saveFile(name, content, type = 'text/markdown;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[\\/:*?"<>|]/g, '-');
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function queryMarkup(placeholder, value) {
  return `<label class="library-search">${icon('search', 16)}<input type="search" data-library-search aria-label="${h(placeholder)}" placeholder="${h(placeholder)}" value="${h(value || '')}"></label>`;
}

function bindSearch(root, key, selector) {
  root.querySelector('[data-library-search]')?.addEventListener('input', event => {
    const value = event.target.value;
    setLibrary({ [key]: value }, { quiet: true });
    let visible = 0;
    root.querySelectorAll(selector).forEach(row => {
      row.hidden = !row.dataset.search.toLowerCase().includes(value.toLowerCase().trim());
      if (!row.hidden) visible++;
    });
    const empty = root.querySelector('[data-search-empty]');
    if (empty) empty.hidden = visible > 0;
  });
}

function property(label, value) {
  return `<div class="library-property"><dt>${h(label)}</dt><dd>${h(value)}</dd></div>`;
}

export function renderKnowledge(root, state) {
  const ui = libraryState(state);
  const entries = latestEntries(state);
  const selected = entries.find(entry => entry.id === ui.knowledgeId) || entries[0];
  const editing = ui.knowledgeEditing === true;
  const isNew = ui.knowledgeId === '__new__';
  const key = isNew ? '__new__' : selected?.id;
  const savedEdit = ui.knowledgeEdits?.[key];
  const fields = savedEdit || (isNew ? { title: '', summary: '', studentReadable: true } : selected);
  const currentBlock = state.workbench?.mode === 'staging'
    ? state.workbench.stagingDrafts?.[state.workbench.activeStagingId]?.block
    : state.draft.blocks.find(block => block.id === state.draft.selectedBlockId);
  const q = ui.knowledgeSearch || '';
  const rows = entries.map(entry => `<button type="button" class="library-item ${!isNew && selected?.id === entry.id ? 'selected' : ''}" data-knowledge-id="${h(entry.id)}" data-search="${h(`${entry.title} ${entry.summary}`)}" ${`${entry.title} ${entry.summary}`.toLowerCase().includes(q.toLowerCase().trim()) ? '' : 'hidden'}>
    ${icon('file', 17)}<span><strong>${h(entry.title)}</strong><small>${entry.studentReadable ? '课程知识' : '教师专用'} · V${h(entry.version)}</small></span>
  </button>`).join('');
  const document = editing && fields ? `
    <div class="library-document-header"><span class="eyebrow">${isNew ? '新建知识' : '编辑新版本'}</span><h1>${isNew ? '写下可以复用的知识' : h(selected?.title)}</h1><p>先留在本机草稿。保存后成为课程知识，旧引用保持原版本。</p></div>
    <form class="library-editor" data-knowledge-form>
      <label>标题<input name="title" value="${h(fields.title)}" required maxlength="100" placeholder="例如：镜头衔接检查清单"></label>
      <label>知识正文<textarea name="summary" rows="13" required placeholder="写下概念、操作步骤、案例与来源。支持保存 Markdown 文本。">${h(fields.summary)}</textarea></label>
      <label class="library-checkbox"><input name="studentReadable" type="checkbox" ${fields.studentReadable ? 'checked' : ''}>允许学生通过课程引用阅读</label>
      <div class="library-actions"><button class="primary" type="submit">${icon('check', 16)}保存${isNew ? '知识' : '新版本'}</button><button type="button" data-knowledge-cancel>返回阅读</button></div>
    </form>` : selected ? `
    <div class="library-document-header"><span class="eyebrow">${selected.studentReadable ? '课程知识' : '教师专用'} / V${h(selected.version)}</span><h1>${h(selected.title)}</h1><p>${h(selected.origin || '课程教师整理')}</p></div>
    <article class="library-document">${h(selected.summary)}</article>
    <div class="library-document-end">${icon('book', 17)} <span>在课程中引用这一条知识；后续可导出到个人 Markdown 知识库。</span></div>` : `<div class="empty-state">${icon('book', 28)}<h2>建立课程的第一条知识</h2><p>把概念、方法和案例放在这里，备课时随时引用。</p><button type="button" class="primary" data-knowledge-new>新建知识</button></div>`;

  const inspector = `<h3>知识详情</h3><dl>${property('所属课程', state.course.title)}${property('可见范围', isNew ? '保存时设置' : selected?.studentReadable ? '可供学生阅读' : '教师专用')}${property('版本', isNew ? '新建' : selected ? `V${selected.version}` : '—')}</dl>
    <div class="library-inspector-section"><h4>加入本次课</h4><p>${h(state.unit.title)}</p><div class="library-context-note">${currentBlock ? `当前环节：${h(currentBlock.title)}` : '请先在备课桌面选择一个环节。'}</div>
    <button type="button" data-knowledge-cite ${!selected || isNew || editing || !currentBlock ? 'disabled' : ''}>${icon('plus', 16)}引用到当前环节</button><button type="button" data-nav="prep">${icon('arrow', 16)}打开备课桌面</button></div>
    <div class="library-inspector-section"><h4>本地知识管理</h4><p>新版本保留旧内容，已发布课程仍按引用版本读取。</p><p>Markdown 导出可交给 Obsidian 等工具管理。自动同步与学生贡献审核服务待接入。</p></div>`;

  root.innerHTML = page('知识库', '按课程积累，按版本引用', `<button type="button" data-knowledge-new>${icon('plus', 16)}新建知识</button><button type="button" data-knowledge-export ${!selected || isNew ? 'disabled' : ''}>${icon('download', 16)}导出 Markdown</button>`,
    `<div class="library-split"><div class="library-browser">${queryMarkup('搜索课程知识', q)}<div class="library-browser-caption">${entries.length} 条知识</div><div class="library-items">${rows}</div><p class="library-search-empty" data-search-empty ${entries.some(entry => `${entry.title} ${entry.summary}`.toLowerCase().includes(q.toLowerCase().trim())) ? 'hidden' : ''}>没有匹配的知识。</p></div><div class="library-document-wrap">${!editing && selected ? '<div class="library-document-tools"><button type="button" data-knowledge-edit>编辑新版本</button></div>' : ''}${document}${notice()}</div></div>`,
    inspector);
  bindSearch(root, 'knowledgeSearch', '[data-knowledge-id]');

  root.onclick = event => {
    const row = event.target.closest('[data-knowledge-id]');
    if (row) return setLibrary({ knowledgeId: row.dataset.knowledgeId, knowledgeEditing: false });
    if (event.target.closest('[data-knowledge-new]')) return setLibrary({ knowledgeId: '__new__', knowledgeEditing: true });
    if (event.target.closest('[data-knowledge-edit]')) return setLibrary({ knowledgeId: selected.id, knowledgeEditing: true });
    if (event.target.closest('[data-knowledge-cancel]')) return setLibrary({ knowledgeId: isNew ? entries[0]?.id || null : selected?.id, knowledgeEditing: false });
    if (event.target.closest('[data-knowledge-cite]') && selected && !editing) {
      const result = api.citeCurrentKnowledge(selected.id);
      feedback(root, result.ok ? `已引用到“${currentBlock.title}”，可返回备课查看。` : result.error.message);
    }
    if (event.target.closest('[data-knowledge-export]') && selected) {
      saveFile(`${selected.title}-V${selected.version}.md`, `# ${selected.title}\n\n${selected.summary}\n\n---\n版本：V${selected.version}\n来源：${selected.origin || '课程教师整理'}\n可见范围：${selected.studentReadable ? '课程学生可读' : '教师专用'}\n`);
      feedback(root, '已发起 Markdown 下载，可在 Obsidian 中打开。');
    }
  };
  const form = root.querySelector('[data-knowledge-form]');
  if (form) {
    form.addEventListener('input', () => {
      const current = libraryState(getState());
      setLibrary({ knowledgeEdits: { ...(current.knowledgeEdits || {}), [key]: {
        title: form.elements.title.value,
        summary: form.elements.summary.value,
        studentReadable: form.elements.studentReadable.checked,
      } } }, { quiet: true });
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const title = form.elements.title.value.trim();
      const summary = form.elements.summary.value.trim();
      if (!title || !summary) return feedback(root, '请填写标题和知识正文。');
      const id = isNew ? newId('KNOWLEDGE') : selected.id;
      const entry = {
        ...(isNew ? {} : selected), id, title, summary,
        version: isNew ? 1 : selected.version + 1,
        sourceKb: isNew ? `COURSE-KB:${state.course.id}` : selected.sourceKb,
        shareSet: null,
        studentReadable: form.elements.studentReadable.checked,
        origin: '课程教师在本机整理',
        updatedAt: new Date().toISOString(),
      };
      patchState(current => {
        const currentUi = libraryState(current);
        const edits = { ...(currentUi.knowledgeEdits || {}) };
        delete edits[key];
        return {
          ...current, knowledge: [entry, ...current.knowledge],
          ui: { ...current.ui, library: { ...currentUi, knowledgeId: id, knowledgeEditing: false, knowledgeEdits: edits } },
        };
      });
      feedback(root, `已保存 V${entry.version}；原有引用继续使用原版本。`);
    });
  }
}

const resourceKind = kind => ({
  script: '文本', image_placeholder: '图片', media_placeholder: '视频',
  discussion: '讨论', practice: '练习', homework: '作业', task: '任务',
})[kind] || '材料';

export function renderResources(root, state) {
  const ui = libraryState(state);
  const items = (state.catalogItems || []).filter(item => ['media', 'activities', 'products'].includes(item.category))
    .filter(item => !item.isCourseLink || state.draft.blocks.some(block => block.id === item.templateBlockId))
    .map(item => {
      if (!item.isCourseLink) return item;
      const block = state.draft.blocks.find(block => block.id === item.templateBlockId);
      return { ...item, title: `${block.title}（课程稿）`, summary: '本次课中正在准备的内容。' };
    });
  const selected = items.find(item => item.id === ui.resourceId) || items[0];
  const q = ui.resourceSearch || '';
  const source = selected?.isCourseLink ? state.draft.blocks : state.sourceBlocks;
  const block = source?.find(item => item.id === selected?.templateBlockId);
  const rows = items.map(item => `<button type="button" class="library-item ${selected?.id === item.id ? 'selected' : ''}" data-resource-id="${h(item.id)}" data-search="${h(`${item.title} ${resourceKind(item.kind)} ${item.summary}`)}" ${`${item.title} ${resourceKind(item.kind)} ${item.summary}`.toLowerCase().includes(q.toLowerCase().trim()) ? '' : 'hidden'}>${icon('file', 17)}<span><strong>${h(item.title)}</strong><small>${resourceKind(item.kind)}${item.mock ? ' · 占位素材' : ''}</small></span></button>`).join('');
  const preview = selected ? `<div class="library-document-header"><span class="eyebrow">教学资源 / ${resourceKind(selected.kind)}</span><h1>${h(selected.title)}</h1><p>${h(selected.summary)}</p></div><div class="library-resource-preview">${block ? renderBlockBody(block, { showTeacher: false, knowledge: state.knowledge }) : `<div class="library-preview-placeholder">${icon('resource', 32)}<strong>${h(selected.mock ? '等待接入真实素材' : '可在备课桌面编辑内容')}</strong><p>${h(selected.mock ? '当前为资源占位，可先编排教学流程。' : '将此材料放到中央工作区，设置内容与活动要求。')}</p></div>`}</div>${notice()}` : '<div class="empty-state"><h2>暂无教学资源</h2></div>';
  root.innerHTML = page('教学资源', '选择材料，再到备课桌面加工', '',
    `<div class="library-split"><div class="library-browser">${queryMarkup('搜索资源或类型', q)}<div class="library-browser-caption">${items.length} 份资源与活动模板</div><div class="library-items">${rows}</div><p class="library-search-empty" data-search-empty ${items.some(item => `${item.title} ${resourceKind(item.kind)} ${item.summary}`.toLowerCase().includes(q.toLowerCase().trim())) ? 'hidden' : ''}>没有匹配的资源。</p></div><div class="library-document-wrap">${preview}</div></div>`,
    `<h3>资源详情</h3><dl>${property('类型', resourceKind(selected?.kind))}${property('来源', selected?.isCourseLink ? '本次课草稿' : '课程模板库')}${property('状态', selected?.mock ? '原型占位' : '可在本机编辑')}</dl><div class="library-inspector-section"><h4>用于本次课</h4><p>${h(state.unit.title)}</p><button class="primary" type="button" data-resource-use ${selected ? '' : 'disabled'}>${icon('arrow', 16)}在本次课加工</button><p>先进入中央工作区制作，再由你决定加入哪一段教学流程。</p></div><div class="library-inspector-section"><h4>素材说明</h4><p>原始模板与课次副本分别保存。视频、图片和文件导入服务将在后续接入。</p></div>`);
  bindSearch(root, 'resourceSearch', '[data-resource-id]');
  root.onclick = event => {
    const row = event.target.closest('[data-resource-id]');
    if (row) return setLibrary({ resourceId: row.dataset.resourceId });
    if (event.target.closest('[data-resource-use]') && selected) {
      const result = api.openCatalogItem(selected.id);
      if (result.ok) api.navigate('prep');
      else feedback(root, result.error.message);
    }
  };
}

const PLUGINS = [
  { id: 'ai-studio', name: 'AI 创作室', category: '教学实验插件', status: 'C0/C1 本地演示', labPluginId: 'miframe.ai-studio', summary: '人物参考图与剧本进入通用教学宿主，完成分镜／提示词练习与模拟生成。', body: '遵循 miframe.lab.v1 合同。教师配置任务并发布不可变模板；学生在独立 attempt 中编辑镜头与提示词；教师可全过程只读观察、问答、评价与返修。生成仅为本地模拟，不调用真实模型、不产生真实账单。', outputs: ['提示词表', '演示图片成果', '提交版本回执', '问答与返修记录'], scope: '当前课次 · 本地模拟宿主' },
  { id: 'chem-demo', name: '虚拟化学接口样例', category: '教学实验插件', status: 'C0/C1 接口演示', labPluginId: 'miframe.chem-demo', summary: '用最小条件／单位／记录表／报告验证同一宿主合同。', body: '与 AI 创作室共用任务、归属、问答、返修和提交服务；专业字段留在 chem 扩展。不宣称真实化学仿真或专业准确性。若配置视频必交将被能力校验拒绝。', outputs: ['测量记录', '实验报告（演示）', '提交版本回执'], scope: '当前课次 · 接口样例' },
  { id: 'whiteboard', name: '分镜空间白板', category: '交互教学', status: '模拟可用', catalogId: 'CAT-T-BOARD', summary: '在备课时准备空间与机位关系，加入课堂教学流程。', body: '设置画布尺寸、机位标记与人物关系线，在备课桌面查看预置模拟结果。当前尚未调用外部白板服务。', outputs: ['机位与人物关系示意', '可加入教学流程的插件入口'], scope: '当前课次的演示配置' },
  { id: 'director', name: '导演台', category: '专业创作', status: '接入规划', summary: '从教师练习模板开始，完成学生创作与作品提交。', body: '规划先接入受控的景别与机位实验，再扩展自由场景与多镜头创作。已有独立导演台项目可供复用，本页面尚未加载其编辑器。', outputs: ['教师初始化场景与练习要求', '学生独立工程与练习记录', '作品包、分镜表与静态预览', '正式提交回执与教师反馈'], scope: '待建立课程与导演台之间的授权和作品回传' },
  { id: 'quiz', name: '题目编辑器', category: '课堂工具', status: '本机可用', catalogId: 'CAT-T-QUIZ', summary: '准备判断题、选项与解析，独立控制活动开放。', body: '在中央工作区编辑题干与教师解析，完成后加入教学流程。参考答案与学生题目分别管理。', outputs: ['课程题目', '教师参考解析'], scope: '当前课次' },
  { id: 'slides', name: '讲解页制作', category: '内容制作', status: '提纲演示', catalogId: 'CAT-T-PPT', summary: '先组织每页讲什么，再接入课件制作能力。', body: '当前可编排讲解页提纲并加入课程。真实 PPT 文件生成与第三方制作工具将在后续接入。', outputs: ['讲解页提纲', '课堂讲解内容'], scope: '当前课次的制作草稿' },
  { id: 'qa', name: '课程智能问答', category: '学习支持', status: '配置演示', catalogId: 'CAT-T-QA', summary: '围绕获准的课程知识提供学习帮助。', body: '当前可配置课程问答入口和适用范围。真实模型、教师分配额度、学生自带 API 以及服务鉴权尚未接通。', outputs: ['课程问答入口配置'], scope: '课程获准的知识范围' },
];

export function renderPlugins(root, state) {
  const ui = libraryState(state);
  const selected = PLUGINS.find(plugin => plugin.id === ui.pluginId) || PLUGINS[0];
  const rows = PLUGINS.map(plugin => `<button type="button" class="library-item ${selected.id === plugin.id ? 'selected' : ''}" data-plugin-id="${plugin.id}">${icon('plugin', 17)}<span><strong>${plugin.name}</strong><small>${plugin.category} · ${plugin.status}</small></span></button>`).join('');
  const pluginSteps = selected.id === 'director' || selected.labPluginId ? `<div class="library-workflow"><h3>练习如何流转</h3>${['教师配置任务并校验能力后发布不可变模板', '学生启动独立 attempt，保存与恢复工作区', '教师全过程只读观察、问答、评价与返修', '固定成果清单，由宿主签发提交版本回执'].map((step, index) => `<div><span>${index + 1}</span><p>${step}</p></div>`).join('')}</div>` : '';
  const labActions = selected.labPluginId
    ? `<button class="primary" type="button" data-lab-open>${icon('arrow', 16)}打开教学插件宿主</button>`
    : selected.catalogId
      ? `<button class="primary" type="button" data-plugin-use>${icon('arrow', 16)}在备课桌面配置</button>`
      : '<div class="library-context-note">导演台仍在接入规划；AI 创作室与化学样例请从上方入口进入宿主。</div>';
  root.innerHTML = page('插件', '按课程组合专业工具与智能能力', '<span class="library-top-note">本地原型 · 外部连接待接入</span>',
    `<div class="library-split"><div class="library-browser"><div class="library-browser-caption">教学能力</div><div class="library-items">${rows}</div><div class="library-browser-footnote">MCP、Skill 和交互应用将通过各自的适配器接入。</div></div><div class="library-document-wrap"><div class="library-plugin-symbol">${icon('plugin', 28)}</div><div class="library-document-header"><span class="eyebrow">${selected.category} / ${selected.status}</span><h1>${selected.name}</h1><p>${selected.summary}</p></div><article class="library-document">${selected.body}</article><div class="library-output-list"><h3>教学产出</h3>${selected.outputs.map(output => `<div>${icon('file', 16)}<span>${h(output)}</span></div>`).join('')}</div>${pluginSteps}${notice()}</div></div>`,
    `<h3>插件详情</h3><dl>${property('状态', selected.status)}${property('运行范围', selected.scope)}${property('费用与账号', selected.id === 'quiz' ? '本机编辑，无调用费用' : selected.labPluginId ? '本地模拟，无真实计费' : '未连接真实服务')}</dl><div class="library-inspector-section"><h4>用于本次课</h4><p>${h(state.unit.title)}</p>${labActions}</div><div class="library-inspector-section"><h4>扩展约定</h4><p>插件配置随课程版本固定；每位学生的练习与提交分别保存。</p><p>插件不可用时，已发布的基础教学材料与已交成果／问答仍应能够阅读。</p></div>`);
  root.onclick = event => {
    const row = event.target.closest('[data-plugin-id]');
    if (row) return setLibrary({ pluginId: row.dataset.pluginId });
    if (event.target.closest('[data-lab-open]') && selected.labPluginId) {
      openPluginHost({ pluginId: selected.labPluginId, role: 'teacher', view: 'configure' });
      feedback(root, '已打开持久挂载的教学插件宿主（不随主区重绘销毁）。');
      return;
    }
    if (event.target.closest('[data-plugin-use]') && selected.catalogId) {
      const result = api.openCatalogItem(selected.catalogId);
      if (result.ok) api.navigate('prep');
      else feedback(root, result.error.message);
    }
  };
}

export function disposeLibrary() {
  // Events are attached only to the replaced root and its children.
}
