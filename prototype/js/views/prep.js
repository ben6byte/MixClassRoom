import * as api from '../services/mockApi.js';
import { getState, patchState, patchStateQuiet } from '../services/store.js';
import { bindPrepLayout } from './prepLayout.js';
import { mobileToggle } from './shell.js';
import { IDS, PREP_LAYOUT_DEFAULTS } from '../data/ids.js';
import { CATALOG_CATEGORIES } from '../data/catalog.js';
import {
  escapeHtml,
  draftStatusLabel,
  draftVersionLabel,
  renderBlockBody,
  findBlock,
  nl2br,
  faultLabel,
  visibilityLabel,
  knowledgeLabel,
  aiStatusLabel,
} from './helpers.js';
import { hasUnresolvedConflict } from '../domain/draft.js';
import { filterCatalog, thumbSummary, editableBody, applyEditableFields } from '../domain/workbench.js';
import {
  prepBuffer,
  captureFromDom,
  restoreToDom,
  flushFields,
  clearContentBuffer,
  bufferKey, activateBuffer, commitCourseBuffers,
} from './prepBuffer.js';

let cleanupLayout = null;
export function disposePrep() { cleanupLayout?.(); cleanupLayout = null; }

export function renderPrep(root, state) {
  disposePrep();
  activateBuffer(state);

  const draft = state.draft;
  const wb = state.workbench;
  const layout = state.ui.prepLayout || { ...PREP_LAYOUT_DEFAULTS };
  const unresolved = hasUnresolvedConflict(draft);
  const stages = draft.stages || state.unit.stages;
  const catalog = filterCatalog(state.catalogItems || [], {
    category: wb.category,
    search: prepBuffer.search != null ? prepBuffer.search : wb.search,
  });

  const editing = resolveEditing(state);
  if (editing.block) {
    editing.block = applyEditableFields(editing.block, flushFields());
    editing.title = editing.block.title;
  }
  const statusClass =
    draft.status === 'error' || unresolved || draft.status === 'conflict'
      ? 'err'
      : draft.status === 'dirty'
        ? 'warn'
        : 'ok';

  root.innerHTML = `
    <div class="prep-v2" data-context-key="${escapeHtml(bufferKey(state))}" style="--prep-left:${layout.leftWidth}px;--prep-right:${layout.rightWidth}px">
      <div class="prep-v2-top">
        <div class="prep-context">
          ${mobileToggle()}
          <h1>备课</h1>
          <span class="prep-context-path" title="${escapeHtml(`${state.course.title} / ${state.unit.title}`)}">${escapeHtml(state.course.title)} <span aria-hidden="true">/</span> ${escapeHtml(state.unit.title)}</span>
        </div>
        <div class="toolbar prep-top-actions">
          <span class="tag ${statusClass}" title="${escapeHtml(draftVersionLabel(draft))}">${escapeHtml(unresolved ? '版本冲突' : draftStatusLabel(draft.status))}</span>
          <button type="button" class="panel-toggle" data-toggle-left>${layout.leftOpen ? '收起资源' : '资源'}</button>
          <button type="button" class="panel-toggle" data-toggle-right>${layout.rightOpen ? '收起流程' : '流程'}</button>
          <button type="button" data-action="save-all" aria-label="保存课程草稿" title="保存课程草稿">保存</button>
          <button type="button" data-action="student-preview">学生预览</button>
          <button type="button" class="primary" data-nav="publish">发布检查</button>
          <details class="prep-options">
            <summary title="课程详情、保存说明和演示工具">更多</summary>
            <div class="prep-options-panel">
              <strong>课程与单元</strong>
              <p>${escapeHtml(state.course.title)}<br>${escapeHtml(state.unit.title)}</p>
              <p class="muted">${escapeHtml(draftVersionLabel(draft))} · 原型演示</p>
              <p class="muted">输入自动留在本机编辑缓冲；暂存制作保留独立材料。保存课程草稿、学生预览或发布检查会写入课程编辑；加入流程不会发布或开放活动。</p>
              <button type="button" data-nav="courses">返回课程</button>
              <details class="prep-faults">
                <summary>故障演示（验收用）${state.ui.faultMode ? ' · 已开启' : ''}</summary>
                <div class="toolbar">
                  <button type="button" data-fault="DEMO-SCENARIO-SAVE-FAIL">模拟保存失败</button>
                  <button type="button" data-fault="DEMO-SCENARIO-VERSION-CONFLICT">模拟版本冲突</button>
                  <button type="button" data-fault="DEMO-SCENARIO-PLUGIN-FAIL">插件失败</button>
                  <button type="button" data-fault="DEMO-SCENARIO-AI-QUOTA">AI 额度不足</button>
                  <button type="button" data-fault="">关闭故障</button>
                  ${state.ui.faultMode ? `<span class="muted">${escapeHtml(faultLabel(state.ui.faultMode))}</span>` : ''}
                </div>
              </details>
            </div>
          </details>
        </div>
      </div>

      ${unresolved ? `<div class="banner err">版本冲突未解决（远程修订 ${escapeHtml(String(draft.conflictRemoteRevision))}）。可继续编辑；须合并并保存课程草稿后才能发布。 <button type="button" data-action="resolve-conflict">保留本地并提升基准</button></div>` : ''}
      ${draft.status === 'error' && !unresolved ? `<div class="banner err">课程草稿保存失败：${escapeHtml(draft.saveError || '')} <button type="button" data-action="retry-save">重试</button></div>` : ''}

      <div class="prep-v2-grid ${layout.leftOpen ? '' : 'no-left'} ${layout.rightOpen ? '' : 'no-right'}">
        <aside class="prep-col prep-left" id="prep-left" ${layout.leftOpen ? '' : 'hidden'}>
          ${renderLeft(state, catalog, wb)}
        </aside>
        <div class="prep-splitter" role="separator" aria-orientation="vertical" aria-valuenow="${layout.leftWidth}" aria-valuemin="${PREP_LAYOUT_DEFAULTS.minLeft}" aria-valuemax="480" aria-label="调整资源栏宽度" tabindex="0" data-split="left"></div>
        <section class="prep-col prep-center" id="prep-center">
          ${renderCenter(state, editing)}
        </section>
        <div class="prep-splitter" role="separator" aria-orientation="vertical" aria-valuenow="${layout.rightWidth}" aria-valuemin="${PREP_LAYOUT_DEFAULTS.minRight}" aria-valuemax="520" aria-label="调整流程栏宽度" tabindex="0" data-split="right"></div>
        <aside class="prep-col prep-right ${layout.flowCompact ? 'compact' : ''}" id="prep-right" ${layout.rightOpen ? '' : 'hidden'}>
          ${renderRight(state, stages, layout)}
        </aside>
      </div>

    </div>
  `;

  restoreToDom(root, state);
  prepBuffer.contextKey = bufferKey(state);
  bindPrep(root, state, editing);
}

function resolveEditing(state) {
  const wb = state.workbench;
  if (wb.mode === 'staging' && wb.activeStagingId && wb.stagingDrafts[wb.activeStagingId]) {
    const st = wb.stagingDrafts[wb.activeStagingId];
    return {
      mode: 'staging',
      label: '制作草稿',
      title: st.title,
      block: st.block,
      stagingId: st.id,
      kind: st.kind,
    };
  }
  const block = findBlock(state.draft.blocks, state.draft.selectedBlockId);
  return {
    mode: 'course',
    label: '课程中的环节',
    title: block?.title || '未选择环节',
    block,
    stagingId: null,
    kind: block?.type,
  };
}

function renderLeft(state, catalog, wb) {
  const cats = CATALOG_CATEGORIES.map(
    (c) =>
      `<button type="button" class="${wb.category === c.id ? 'active' : ''}" data-cat="${c.id}">${escapeHtml(c.label)}</button>`,
  ).join('');
  const items =
    catalog.length === 0
      ? `<p class="muted empty-search">没有符合条件的资源。试试其他分类或清空搜索。</p>`
      : catalog
          .map((it) => {
            const badge = it.mock || it.note ? `<span class="tag warn">${escapeHtml(it.note || '模拟')}</span>` : '';
            return `<button type="button" class="catalog-item" data-catalog="${it.id}">
              <strong>${escapeHtml(it.title)}</strong>${badge}
              <small>${escapeHtml(it.summary || '')}</small>
            </button>`;
          })
          .join('');
  const products = Object.values(wb.stagingDrafts || {});
  const productList =
    products.length === 0
      ? ''
      : `<div class="staging-list"><div class="muted">制作草稿</div>${products
          .map(
            (p) =>
              `<button type="button" class="catalog-item" data-open-staging="${p.id}">${escapeHtml(p.title)} <span class="tag">${p.status === 'dirty' ? '未写入暂存确认' : '已暂存'}</span></button>`,
          )
          .join('')}</div>`;

  return `
    <h3>资源与能力</h3>
    <p class="muted">选择原料和工具，在中央制作；不直接改来源。</p>
    <input data-field="search" type="search" placeholder="搜索资源…" aria-label="搜索资源" value="${escapeHtml(wb.search || '')}" />
    <nav class="prep-cats" aria-label="资源类别">${cats}</nav>
    <div class="catalog-items">${items}</div>
    ${productList}
  `;
}

function renderCenter(state, editing) {
  const wb = state.workbench;
  const block = editing.block;
  const tab = wb.centerTab || 'content';
  const bodyValue = editableBody(block);
  const privateBlock = block?.visibility === 'teacher_only' || ['teacher_only', 'teacher_reference'].includes(block?.type);
  const bodyLabel = privateBlock ? '教师专用内容' : block?.type === 'quiz' ? '题干' : block?.type === 'script' ? '场景说明（对白原文保留）' : '内容／补充说明';
  const structuredNote = block && ['script', 'rubric', 'objectives', 'board_template'].includes(block.type)
    ? '<p class="muted">此处编辑说明，原有对白、评价维度或表格结构保留。</p>' : '';
  const kindLabels = { script: '阅读材料', task: '讲解与任务', ppt_draft: '讲解页提纲', quiz: '练习题', plugin_entry: '互动工具', media_placeholder: '媒体占位', course_qa: '课程问答', discussion: '讨论', practice: '练习', homework: '作业', teacher_only: '教师提示', teacher_reference: '教师参考', objectives: '学习目标', rubric: '作品量规', board_template: '分镜表' };
  return `
    <div class="prep-center-scroll">
      <div class="toolbar between">
        <div>
          <h3 style="margin:0">制作与预览</h3>
          <span class="tag">${escapeHtml(editing.label)}</span>
          <span class="muted">${escapeHtml(kindLabels[editing.kind] || '教学材料')}</span>
        </div>
        <div class="toolbar">
          <button type="button" class="${tab === 'content' ? 'primary' : ''}" data-tab="content">内容</button>
          <button type="button" class="${tab === 'settings' ? 'primary' : ''}" data-tab="settings">设置</button>
          <button type="button" class="${tab === 'preview' ? 'primary' : ''}" data-tab="preview">预览</button>
        </div>
      </div>

      ${
        !block
          ? `<p class="muted">从左侧选择资源或工具，或在右侧点选环节。</p>`
          : `
        <label class="field-label">标题
          <input data-field="title" value="${escapeHtml(editing.title || block.title || '')}" />
        </label>
        ${structuredNote}
        ${
          tab === 'settings'
            ? `
          <label class="field-label">教师提示（私有）
            <textarea data-field="tip" rows="4">${escapeHtml(block.teacherTip || '')}</textarea>
          </label>
          <label class="field-label">材料开放
            <select data-policy aria-label="材料开放"><option value="self_study_after_publish" ${state.ui.materialOpenPolicy === 'self_study_after_publish' ? 'selected' : ''}>发布后可提前自学</option><option value="stage_gated" ${state.ui.materialOpenPolicy === 'stage_gated' ? 'selected' : ''}>按课前／课中／课后开放</option></select>
          </label>
          <label class="field-label">添加知识引用
            <select data-knowledge aria-label="知识引用">${state.knowledge.map(k => `<option value="${k.id}">${escapeHtml(k.title)} · 第 ${k.version} 版 · ${k.studentReadable ? '学生可读' : '仅教师'}</option>`).join('')}</select>
          </label>
          <button type="button" data-action="cite">引用到当前材料</button>
          <p>可见范围：${escapeHtml(visibilityLabel(block.visibility))}</p>
          <p class="muted">知识引用：${
            (block.knowledgeRefs || [])
              .map((r) => escapeHtml(knowledgeLabel(r, state.knowledge)))
              .join('；') || '无'
          }</p>
          <p class="muted">活动：${block.activityId ? '已关联（课堂中单独开放）' : '无独立活动'}</p>
        `
            : tab === 'preview'
              ? `<div class="content-block">${renderBlockBody(block, { showTeacher: true, knowledge: state.knowledge })}</div>`
              : `<label class="field-label">${bodyLabel}
                  <textarea data-field="${privateBlock ? 'tip' : 'body'}" rows="10">${escapeHtml(bodyValue)}</textarea>
                </label>
                ${
                  block.studentContent?.pptPages
                    ? `<div class="ppt-mini">${block.studentContent.pptPages
                        .map((p) => `<div class="ppt-page"><strong>${escapeHtml(p.title)}</strong><div class="muted">${escapeHtml(p.note || '')}</div></div>`)
                        .join('')}</div>`
                    : ''
                }
                ${
                  block.type === 'script' || block.type === 'quiz' || block.type === 'rubric'
                    ? `<div class="content-block muted-structure">${renderBlockBody(block, { showTeacher: false, knowledge: state.knowledge })}</div>`
                    : ''
                }
              `
        }

        ${block.type === 'plugin_entry' ? `<div class="plugin-trial"><button type="button" data-action="try-plugin">试运行白板（模拟）</button>${state.plugin.lastError ? `<p class="banner err">${escapeHtml(state.plugin.lastError.message)}；可继续编辑文字材料。</p>` : ''}${state.plugin.lastResult ? `<p class="banner">${escapeHtml(state.plugin.lastResult.label)}：${escapeHtml(state.plugin.lastResult.note)}</p>` : ''}</div>` : ''}
        <div class="toolbar prep-center-actions">
          ${
            editing.mode === 'staging'
              ? `
            <button type="button" class="primary" data-action="save-staging">暂存制作</button>
            <select data-insert-stage aria-label="加入阶段">
              ${(state.draft.stages || state.unit.stages)
                .map(
                  (s) =>
                    `<option value="${s.id}" ${wb.insertStageId === s.id ? 'selected' : ''}>${escapeHtml(s.name)}</option>`,
                )
                .join('')}
            </select>
            <button type="button" data-action="insert-flow">加入教学流程</button>
          `
              : `
            <button type="button" class="primary" data-action="update-course">更新当前环节</button>
            <button type="button" data-action="copy-course">复制为新环节</button>
            <button type="button" data-action="save-course-draft">保存课程草稿</button>
          `
          }
        </div>
      `
      }
    </div>

    <section class="prep-ai-dock" aria-label="备课助手">
      <div class="toolbar between">
        <div>
          <strong>备课助手</strong>
          <span class="tag">${escapeHtml(aiStatusLabel(state.ai.status))}</span>
          <span class="muted">${escapeHtml(editing.title || '未选材料')} · 模拟，未调用模型</span>
          <small class="muted">教师演示额度 · 知识范围：${(block?.knowledgeRefs || []).map(r => escapeHtml(knowledgeLabel(r, state.knowledge))).join('、') || '当前材料'}</small>
        </div>
        <button type="button" data-action="toggle-ai" aria-expanded="${wb.aiTranscriptOpen ? 'true' : 'false'}">${wb.aiTranscriptOpen ? '收起记录' : '展开记录'}</button>
      </div>
      ${
        wb.aiTranscriptOpen
          ? `<div class="prep-ai-log">${
              (wb.aiMessages || []).length
                ? wb.aiMessages
                    .map((m) => `<div class="help-msg teacher"><span class="tag warn">${escapeHtml(m.label || '预置')}</span><div>${nl2br(m.body)}</div>
                      ${m.role === 'assistant' ? `<button type="button" data-adopt="${escapeHtml(m.body)}">采纳到正文</button>` : ''}</div>`)
                    .join('')
                : '<p class="muted">尚无对话。生成结果先供采纳，不会自动插入流程。</p>'
            }</div>`
          : ''
      }
      <div class="prep-ai-input-row">
        <textarea data-field="ai-input" rows="2" placeholder="围绕当前材料提问或索取提示…" aria-label="AI 输入"></textarea>
        <button type="button" class="primary" data-action="ai-run">生成提示</button>
      </div>
    </section>
  `;
}

function renderRight(state, stages, layout) {
  const selected = state.draft.selectedBlockId;
  const stagesHtml = (stages || [])
    .map((st) => {
      const cards = (st.blockIds || [])
        .map((bid) => {
          const block = findBlock(state.draft.blocks, bid);
          if (!block) return '';
          const thumb = thumbSummary(block);
          const active = selected === bid && (!state.workbench.selectedStageId || state.workbench.selectedStageId === st.id) ? 'active' : '';
          return `<button type="button" class="flow-card ${active}" data-flow-block="${bid}" data-flow-stage="${st.id}">
            <div class="flow-thumb" aria-hidden="true">
              <div class="flow-thumb-label">${escapeHtml(thumb.kindLabel)}</div>
              ${thumb.lines.map((l) => `<div class="flow-thumb-line">${escapeHtml(l)}</div>`).join('')}
            </div>
            <div class="flow-card-meta">
              <div class="flow-card-title">${escapeHtml(block.title)}</div>
              <small>${escapeHtml(thumb.kindLabel)} · ${block.visibility === 'teacher_only' ? '仅教师' : '可准备'} · ${block.activityId ? '活动未随加入开放' : '材料'}</small>
            </div>
          </button>`;
        })
        .join('');
      return `<div class="flow-stage">
        <div class="flow-stage-title">${escapeHtml(st.name)} <span class="muted">${st.durationMin} 分钟</span></div>
        <div class="flow-cards">${cards || '<p class="muted">尚无环节</p>'}</div>
      </div>`;
    })
    .join('');

  return `
    <div class="toolbar between">
      <h3 style="margin:0">教学流程</h3>
      <button type="button" data-action="toggle-compact">${layout.flowCompact ? '缩略卡' : '紧凑列表'}</button>
    </div>
    <p class="muted">默认缩略预览；点卡回中央。加入不等于发布。</p>
    ${stagesHtml}
    <div class="toolbar" style="margin-top:0.75rem">
      <button type="button" data-action="move-up" ${selected ? '' : 'disabled'}>上移</button>
      <button type="button" data-action="move-down" ${selected ? '' : 'disabled'}>下移</button>
      <button type="button" data-action="remove-flow" ${selected ? '' : 'disabled'}>从本课移除</button>
      <button type="button" data-action="reset-widths">恢复默认宽度</button>
    </div>
  `;
}

function bindPrep(root, state, editing) {
  const capture = () => captureFromDom(root);
  const report = result => { if (result && !result.ok) alert(result.error.message); return result?.ok; };
  const saveCurrent = (override = {}) => {
    capture();
    const fields = { ...flushFields(), ...override };
    const key = bufferKey(getState());
    clearContentBuffer(key);
    const result = editing.mode === 'staging'
      ? api.saveStagingFromBuffer(fields) : api.updateCourseFromBuffer(fields);
    if (!result.ok) {
      patchStateQuiet(s => ({ ...s, workbench: { ...s.workbench, editorBuffers: { ...s.workbench.editorBuffers, [key]: fields } } }));
    }
    return report(result);
  };

  root.querySelectorAll('[data-field]').forEach(el => el.addEventListener('input', () => {
    capture();
    if (el.dataset.field === 'search') refreshCatalogList(root, getState());
  }));
  root.querySelector('[data-insert-stage]')?.addEventListener('change', e => {
    capture(); api.setInsertStage(e.target.value);
  });
  root.querySelector('[data-policy]')?.addEventListener('change', e => {
    capture(); api.setMaterialPolicy(e.target.value);
  });

  root.onclick = event => {
    const btn = event.target.closest('button');
    if (!btn || btn.disabled || !root.contains(btn)) return;
    if (btn.hasAttribute('data-nav')) return; // 页面级导航由 app 统一捕获缓冲。
    capture();
    if (btn.dataset.cat) return api.setPrepCategory(btn.dataset.cat);
    if (btn.dataset.catalog) return report(api.openCatalogItem(btn.dataset.catalog));
    if (btn.dataset.openStaging) {
      return patchState(s => ({ ...s, workbench: { ...s.workbench, mode: 'staging', activeStagingId: btn.dataset.openStaging }, draft: { ...s.draft, selectedBlockId: null } }));
    }
    if (btn.dataset.tab) return api.setCenterTab(btn.dataset.tab);
    if (btn.dataset.flowBlock) return api.selectBlock(btn.dataset.flowBlock, btn.dataset.flowStage);
    if (btn.hasAttribute('data-fault')) return api.setFaultMode(btn.dataset.fault || null);
    if (btn.hasAttribute('data-toggle-left')) return api.setPrepPanelOpen('left', !getState().ui.prepLayout.leftOpen);
    if (btn.hasAttribute('data-toggle-right')) return api.setPrepPanelOpen('right', !getState().ui.prepLayout.rightOpen);
    if (btn.hasAttribute('data-adopt')) {
      const privateBlock = editing.block?.visibility === 'teacher_only' || ['teacher_only', 'teacher_reference'].includes(editing.block?.type);
      return saveCurrent({ [privateBlock ? 'tip' : 'body']: btn.dataset.adopt });
    }
    const action = btn.dataset.action;
    if (action === 'save-staging' || action === 'update-course') return saveCurrent();
    if (action === 'insert-flow') { if (saveCurrent()) report(api.insertActiveStaging()); return; }
    if (action === 'copy-course') { if (saveCurrent()) report(api.copySelectedCourseBlock()); return; }
    if (action === 'save-course-draft' || action === 'save-all') {
      commitCourseBuffers(); return report(api.saveDraft());
    }
    if (action === 'student-preview') { commitCourseBuffers(); return api.setPreviewOpen(true); }
    if (action === 'toggle-compact') return api.setFlowCompact(!getState().ui.prepLayout.flowCompact);
    if (action === 'move-up' || action === 'move-down' || action === 'remove-flow') {
      const current = getState();
      const id = current.draft.selectedBlockId;
      const stageId = current.workbench.selectedStageId || (current.draft.stages || current.unit.stages).find(s => s.blockIds.includes(id))?.id;
      if (!id || !stageId) return;
      if (action === 'remove-flow') {
        if (confirm('从所选阶段移除此环节？来源资料与制作草稿会保留；其他阶段的引用不变。')) report(api.removeSelectedFromFlow(stageId));
      } else report(api.reorderStageBlocks(stageId, id, action === 'move-up' ? 'up' : 'down'));
      return;
    }
    if (action === 'reset-widths') return api.resetPrepWidths();
    if (action === 'resolve-conflict') return report(api.resolveConflict());
    if (action === 'retry-save') { commitCourseBuffers(); return report(api.retrySave()); }
    if (action === 'toggle-ai') return api.toggleAiTranscript();
    if (action === 'ai-run') return report(api.runAiAssist(getState().workbench.aiInput || ''));
    if (action === 'try-plugin') return report(api.runWhiteboard());
    if (action === 'cite') return report(api.citeCurrentKnowledge(root.querySelector('[data-knowledge]').value));
  };
  cleanupLayout = bindPrepLayout(root, state, (left, right) => {
    capture(); api.setPrepWidths(left, right);
  });
}

function refreshCatalogList(root, state) {
  const host = root.querySelector('.catalog-items');
  const catalog = filterCatalog(state.catalogItems, state.workbench);
  host.innerHTML = catalog.length ? catalog.map(it => `<button type="button" class="catalog-item" data-catalog="${it.id}"><strong>${escapeHtml(it.title)}</strong>${it.mock || it.note ? `<span class="tag warn">${escapeHtml(it.note || '模拟')}</span>` : ''}<small>${escapeHtml(it.summary || '')}</small></button>`).join('') : '<p class="muted empty-search">没有符合条件的资源。试试其他分类或清空搜索。</p>';
}
