import * as api from '../services/mockApi.js';
import { IDS } from '../data/ids.js';
import {
  escapeHtml,
  nl2br,
  userName,
  sessionStatusLabel,
  navModeLabel,
  connectionLabel,
  activityStatusLabel,
  helpStatusLabel,
  submissionStatusLabel,
  sourceLabel,
  pluginStatusLabel,
  pubLabel,
  renderBlockBody,
  findBlock,
  v2Published,
  faultLabel,
  devInfo,
} from './helpers.js';
import { countConnected } from '../domain/classroom.js';
import { mobileToggle } from './shell.js';
import { openPluginHost } from '../../plugin-host/ui/shell.js';

export function renderTeach(root, state) {
  const scenario = state.ui.teachScenario;
  const sid = scenario === 'new' ? IDS.SESSION_002 : IDS.SESSION_001;
  const session = state.sessions[sid];
  const pub = state.publications.find((p) => p.id === session.publicationId);
  const blocks = pub?.blockSnapshot || [];
  const flowStages = pub?.stageSnapshot || state.unit.stages;
  const current = findBlock(blocks, session.currentBlockId);
  const stats = api.getStats(state);
  const students = [IDS.USER_S01, IDS.USER_S02];
  const presence = state.presence[sid] || {};
  const conn =
    session.status === 'not_started' ? null : countConnected(presence, students);

  const inStage = flowStages.find((s) => s.id === 'DEMO-STAGE-IN');
  // 流程权威：发布快照 blockIds；items 仅作标签兼容
  const flowEntries = inStage
    ? (inStage.blockIds?.length
        ? inStage.blockIds.map((bid, i) => {
            const fromItem = (inStage.items || []).find((it) => (it.blockIds || []).includes(bid));
            return {
              id: fromItem?.id || `flow-${bid}`,
              label: fromItem?.label || findBlock(blocks, bid)?.title || `环节 ${i + 1}`,
              blockIds: [bid],
              kind: fromItem?.kind || 'lecture',
            };
          })
        : (inStage.items || []).map((it) => ({
            id: it.id,
            label: it.label,
            blockIds: it.blockIds || [],
            kind: it.kind || 'lecture',
          })))
    : [];
  const flowHtml = flowEntries
    .map((it) => {
      const bid = it.blockIds[0];
      const active =
        session.currentBlockId === bid || session.currentFlowItemId === it.id ? 'active' : '';
      const kind = it.kind === 'practice' ? '实践' : '讲解';
      return `<button type="button" class="flow-item ${active}" data-flow="${it.id}" data-block="${bid}">
        ${escapeHtml(it.label)} <span class="muted">${kind}</span>
      </button>`;
    })
    .join('');

  const activityDefs = pub?.activitySnapshot || state.activities;
  const activityHtml = activityDefs
    .map((a) => {
      const run = session.activityRuns?.[a.id] || { status: 'not_open' };
      return `<div style="margin-bottom:0.45rem" data-activity-id="${a.id}">
        <div><strong>${escapeHtml(a.title)}</strong>
          <span class="tag">${escapeHtml(activityStatusLabel(run.status))}</span>
        </div>
        <div class="toolbar">
          <button type="button" data-open-act="${a.id}" ${session.status !== 'live' ? 'disabled' : ''}>开放活动</button>
          <button type="button" data-close-act="${a.id}" ${session.status !== 'live' ? 'disabled' : ''}>结束活动</button>
        </div>
      </div>`;
    })
    .join('');

  const helpHtml = state.helpThreads
    .map((t) => {
      const msgs = t.messages
        .map(
          (m) =>
            `<div class="help-msg ${m.speakerId === IDS.USER_T01 ? 'teacher' : ''}">
              <strong>${escapeHtml(userName(state, m.speakerId))}</strong>
              ${m.demoLabel ? `<span class="tag warn">${escapeHtml(m.demoLabel)}</span>` : ''}
              <div>${escapeHtml(m.body)}</div>
            </div>`,
        )
        .join('');
      return `<div class="help-thread" data-thread="${t.id}">
        <div>
          <span class="tag private">私密</span>
          <strong>${escapeHtml(userName(state, t.askerId))}</strong>
          <span class="tag">${escapeHtml(helpStatusLabel(t.status))}</span>
          ${t.unreadTeacher ? '<span class="tag err">未读</span>' : ''}
        </div>
        ${msgs}
        ${
          scenario === 'existing'
            ? `<textarea data-reply="${t.id}" rows="3" placeholder="填写回复（演示）">${escapeHtml(t.replyDraft || '')}</textarea>
               <div class="toolbar"><button type="button" data-send-reply="${t.id}">发送演示回复</button>
               <span class="muted">不会发给真实学生</span></div>`
            : '<p class="muted">历史求助供回顾，不算本场实时产生。</p>'
        }
      </div>`;
    })
    .join('');

  const pubOptions = state.publications
    .filter((p) => p.status === 'published')
    .map((p) => `<option value="${p.id}">课程版本 ${escapeHtml(p.versionLabel)}</option>`)
    .join('');

  const connLabel =
    session.status === 'not_started'
      ? '—／尚未开课'
      : conn
        ? `${conn.connected}／${conn.total}`
        : '—';

  const pluginResult = state.plugin.lastResult
    ? `<div class="banner">${escapeHtml(state.plugin.lastResult.label)}
        <div>节点：${state.plugin.lastResult.nodes.join('、')}</div>
        ${renderBoardSvg()}
      </div>`
    : '';

  const scenarioTitle = scenario === 'new' ? '新建课堂' : '已有课堂';

  root.innerHTML = `
    <div class="main-inner">
      <div class="page-title">
        <div>
          <h1>${mobileToggle()}授课桌面 <span class="muted">/ ${escapeHtml(state.unit.title)}</span></h1>
          <div class="sub">${escapeHtml(scenarioTitle)} · ${escapeHtml(sessionStatusLabel(session.status))} · ${escapeHtml(pubLabel(state, session.publicationId))}
            <span class="proto-badge">原型演示</span>
          </div>
        </div>
        <div class="toolbar">
          <span class="tag ${session.connectionStatus === 'connected' ? 'ok' : 'err'}">${escapeHtml(connectionLabel(session.connectionStatus))}</span>
          <button type="button" class="panel-toggle" data-toggle-flow>流程</button>
          <button type="button" class="panel-toggle" data-toggle-aux>概况</button>
          <button type="button" data-action="screencast" ${!session.publicationId ? 'disabled' : ''}>投屏视图</button>
          <button type="button" class="danger" data-action="end" ${session.status !== 'live' ? 'disabled' : ''}>结束课堂</button>
        </div>
      </div>

      <div class="toolbar teach-controls">
        <span class="muted">课堂视图：</span>
        ${state.sessions[IDS.SESSION_001].publicationId ? `<button type="button" class="${scenario === 'existing' ? 'primary' : ''}" data-scenario="existing">已有课堂（${escapeHtml(pubLabel(state, state.sessions[IDS.SESSION_001].publicationId))}）</button>` : ''}
        <button type="button" class="${scenario === 'new' ? 'primary' : ''}" data-scenario="new">新建课堂</button>
        <details class="teach-fault-options"><summary>故障演示</summary><div class="toolbar">
        <button type="button" data-fault="DEMO-SCENARIO-DISCONNECTED">模拟断线</button>
        <button type="button" data-fault="DEMO-SCENARIO-PLUGIN-FAIL">插件失败</button>
        <button type="button" data-fault="DEMO-SCENARIO-AI-QUOTA">AI 额度不足</button>
        <button type="button" data-fault="">恢复／关闭故障</button>
        </div></details>
      </div>

      ${
        session.connectionStatus === 'offline' && session.status === 'live'
          ? `<div class="banner err">本课堂连接中断。本地材料仍可读；未确认指令不会当作已送达。待确认 ${
              (session.pendingCommands || []).length
            } 条。</div>`
          : ''
      }
      ${
        state.ui.faultMode === 'DEMO-SCENARIO-DISCONNECTED' &&
        state.ui.faultSessionId &&
        state.ui.faultSessionId !== sid
          ? `<div class="banner warn">断线故障绑定在另一课堂；本课堂连接状态不受影响。在任意视图点「恢复」将恢复被注入的那一课堂。</div>`
          : ''
      }
      ${
        state.plugin.lastError
          ? `<div class="banner err">白板暂时不可用。可改用分镜表；教材与求助仍可用。</div>`
          : ''
      }
      ${
        state.ai.status === 'quota_exceeded'
          ? `<div class="banner warn">备课助手额度不足。不自动改用学生账户。材料可读，课堂可继续。</div>`
          : ''
      }
      ${state.ui.faultMode ? `<p class="muted">正在演示：${escapeHtml(faultLabel(state.ui.faultMode))}</p>` : ''}
      ${hasV2Notice(state, session)}
      ${pub?.compatibility?.note ? `<p class="banner warn">${escapeHtml(pub.compatibility.note)}</p>` : ''}

      ${
        scenario === 'new' && session.status === 'not_started'
          ? `<div class="card" style="margin-bottom:0.85rem">
              <h2>开始演示课堂</h2>
              <p>选择本课程已发布版本（两课堂共用发布列表；活动与连接各自独立）：</p>
              <select data-pub-select aria-label="开课版本" ${!pubOptions ? 'disabled' : ''}>${pubOptions || '<option>本次课尚未发布</option>'}</select>
              <div class="toolbar" style="margin-top:0.5rem">
                <button type="button" class="primary" data-action="start" ${!pubOptions ? 'disabled' : ''}>开始演示课堂</button>${!pubOptions ? '<button type="button" data-nav="publish">前往发布检查</button>' : ''}
              </div>
              <p class="muted">开始前无实时在线人数。历史提交带来源标签。</p>
            </div>`
          : ''
      }

      ${
        scenario === 'new' && session.status === 'live'
          ? `<div class="toolbar"><button type="button" data-action="join-a">模拟学生 A 加入</button>
             <button type="button" data-action="join-b">模拟学生 B 加入</button></div>`
          : ''
      }

      ${
        scenario === 'existing'
          ? `<div class="toolbar"><button type="button" data-action="reconnect-b">模拟 B 重连</button>
             <span class="muted">当前连接 ${escapeHtml(connLabel)}</span></div>`
          : `<p class="muted">当前连接 ${escapeHtml(connLabel)}</p>`
      }

      <div class="workbench">
        <aside class="wb-col flow" id="teach-flow">
          <h3>本节流程</h3>
          ${flowHtml || '<p class="muted">无流程</p>'}
          <p class="muted" style="font-size:12px;margin-top:0.75rem">进入实践时请手动切换「自由学习」。</p>
        </aside>

        <section class="wb-col">
          <h3>当前学生可见内容</h3>
          <div class="toolbar">
            <button type="button" data-nav-mode="follow_teacher" class="${session.navigationMode === 'follow_teacher' ? 'primary' : ''}">跟随讲解</button>
            <button type="button" data-nav-mode="free_learn" class="${session.navigationMode === 'free_learn' ? 'primary' : ''}">自由学习</button>
            <button type="button" data-nav-mode="broadcast" class="${session.broadcastActive ? 'primary' : ''}">临时广播</button>
            <span class="muted">当前：${escapeHtml(navModeLabel(session.navigationMode))}（与活动开放独立）</span>
          </div>
          <div class="content-block" data-block-id="${current?.id || ''}">
            <h2 style="margin-top:0">${escapeHtml(current?.title || '（尚未选定内容）')}</h2>
            ${
              session.publicationId
                ? renderBlockBody(current, { showTeacher: false, knowledge: state.knowledge })
                : '<p class="muted">尚未绑定发布版本</p>'
            }
            ${
              current?.teacherTip
                ? `<div class="banner warn"><strong>教师提示（仅教师，不进投屏）</strong><br>${nl2br(current.teacherTip)}</div>`
                : ''
            }
          </div>
          <div style="margin-top:0.75rem">
            <h3>活动开放</h3>
            ${activityHtml}
          </div>
          <div style="margin-top:0.75rem">
            <h3>分镜空间白板</h3>
            <div class="toolbar">
              <button type="button" data-action="plugin-run">运行示意</button>
              <button type="button" data-action="plugin-retry">重新模拟</button>
              <span class="muted">${escapeHtml(pluginStatusLabel(state.plugin.status))} · 失败时可改用分镜表</span>
            </div>
            ${pluginResult}
          </div>
          <div style="margin-top:0.75rem">
            <h3>教学实验插件</h3>
            <p class="muted" style="font-size:12px">AI 创作室／化学样例走统一宿主；观察默认只读，不改学生页面。</p>
            <div class="toolbar">
              <button type="button" data-action="lab-observe-ai">观察 AI 创作室</button>
              <button type="button" data-action="lab-observe-chem">观察化学样例</button>
              <button type="button" data-action="lab-configure">配置实验任务</button>
            </div>
            <p class="muted" style="font-size:12px">本课已发布实验任务 ${(state.labExercises || []).length} 项（随课程发布快照固定）。</p>
          </div>
        </section>

        <aside class="wb-col aux" id="teach-aux">
          <h3>课堂概况</h3>
          <div class="stat-row">
            <div class="stat"><div class="n">${connLabel}</div><div class="l">当前连接</div></div>
            <div class="stat"><div class="n">${stats.answeredCumulative}/${stats.answeredTotal}</div><div class="l">本题累计已答</div></div>
            <div class="stat"><div class="n">${stats.correctRate == null ? '—' : stats.correctRate + '%'}</div><div class="l">正确率（样本 ${stats.correctSample}）</div></div>
            <div class="stat"><div class="n">${stats.submissionsPeople}/${stats.answeredTotal}</div><div class="l">累计已提交</div></div>
            <div class="stat"><div class="n">${stats.pendingReview}</div><div class="l">待批阅</div></div>
          </div>
          <p class="muted" style="font-size:12px">作答／作品多为历史／自学记录，非本场实时提交。</p>

          <h3 style="margin-top:0.85rem">待回应问题</h3>
          ${helpHtml}

          <h3 style="margin-top:0.85rem">提交概况</h3>
          <ul>
            ${state.submissions
              .filter((s) => s.isLatest)
              .map(
                (s) =>
                  `<li>${escapeHtml(userName(state, s.studentId))} ·
                    <span class="tag">${escapeHtml(submissionStatusLabel(s.status))}</span>
                    <span class="tag warn">${escapeHtml(sourceLabel(s.source))}</span>
                    <div class="muted">${escapeHtml(s.summary)}（附件占位）</div></li>`,
              )
              .join('')}
          </ul>
          ${devInfo([`课堂 ${sid}`, `事件序号 ${session.eventSeq}`])}
        </aside>
      </div>

      ${
        session.status === 'ended'
          ? `<div class="card" style="margin-top:0.85rem">
              <h2>课堂已结束</h2>
              <p>结束于 ${escapeHtml(session.endedAt || '')}。未解决求助仍保留（${stats.unresolvedHelp} 条）。切换视图不会清空本课堂记录。</p>
              <button type="button" data-nav="courses">返回课程</button>
            </div>`
          : ''
      }
    </div>
  `;

  bindTeach(root, state);
}

function hasV2Notice(state, session) {
  const latest = state.publications.at(-1);
  if (latest && session.publicationId && session.publicationId !== latest.id) return `<div class="banner">${escapeHtml(latest.versionLabel)} 可供新课堂使用；本课堂继续使用 ${escapeHtml(pubLabel(state, session.publicationId))}。</div>`;
  return '';
}

function renderBoardSvg() {
  return `<svg class="wb-svg" viewBox="0 0 480 240" xmlns="http://www.w3.org/2000/svg" aria-label="分镜空间示意">
    <rect x="160" y="90" width="120" height="50" fill="#dddddd" stroke="#666666"/>
    <text x="200" y="120" font-size="12">桌子</text>
    <circle cx="140" cy="100" r="16" fill="#cccccc" stroke="#333333"/><text x="132" y="104" font-size="12">甲</text>
    <circle cx="300" cy="115" r="16" fill="#cccccc" stroke="#333333"/><text x="292" y="119" font-size="12">乙</text>
    <rect x="40" y="40" width="28" height="50" fill="none" stroke="#666666"/><text x="42" y="105" font-size="11">门</text>
    <rect x="380" y="30" width="50" height="36" fill="#eeeeee" stroke="#666666"/><text x="390" y="80" font-size="11">窗</text>
    <line x1="140" y1="100" x2="300" y2="115" stroke="#555555" stroke-dasharray="4"/>
    <text x="60" y="200" font-size="11" fill="#666666">K1 桌前侧</text>
    <text x="300" y="200" font-size="11" fill="#666666">K2 同侧偏乙</text>
  </svg>`;
}

function bindTeach(root, state) {
  root.querySelectorAll('[data-scenario]').forEach((btn) => {
    btn.addEventListener('click', () => api.switchTeachScenario(btn.getAttribute('data-scenario')));
  });

  root.querySelectorAll('[data-fault]').forEach((btn) => {
    btn.addEventListener('click', () => api.setFaultMode(btn.getAttribute('data-fault') || null));
  });

  root.querySelector('[data-action="start"]')?.addEventListener('click', () => {
    const sel = root.querySelector('[data-pub-select]');
    const r = api.startClassroom(sel?.value);
    if (!r.ok) alert(r.error.message);
  });

  root.querySelector('[data-action="end"]')?.addEventListener('click', () => {
    if (confirm('结束演示课堂？未处理问题将保留。')) {
      const r = api.endClassroom();
      if (!r.ok) alert(r.error.message);
    }
  });

  root.querySelectorAll('[data-nav-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = api.changeNavMode(btn.getAttribute('data-nav-mode'));
      if (!r.ok) alert(r.error.message);
    });
  });

  root.querySelectorAll('[data-flow]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = api.changePosition(btn.getAttribute('data-flow'), btn.getAttribute('data-block'));
      if (!r.ok) alert(r.error.message);
    });
  });

  root.querySelectorAll('[data-open-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = api.openActivity(btn.getAttribute('data-open-act'));
      if (!r.ok) alert(r.error.message);
    });
  });
  root.querySelectorAll('[data-close-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = api.closeActivity(btn.getAttribute('data-close-act'));
      if (!r.ok) alert(r.error.message);
    });
  });

  root.querySelectorAll('[data-send-reply]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-send-reply');
      const ta = root.querySelector(`[data-reply="${id}"]`);
      if (ta) api.updateHelpDraft(id, ta.value);
      const r = api.sendHelpReply(id);
      alert(r.ok ? r.data.note : r.error.message);
    });
  });

  root.querySelector('[data-action="screencast"]')?.addEventListener('click', () => api.setScreenCastOpen(true));
  root.querySelector('[data-action="reconnect-b"]')?.addEventListener('click', () => api.simulateReconnectB());
  root.querySelector('[data-action="join-a"]')?.addEventListener('click', () => {
    const r = api.simulateStudentJoin(IDS.USER_S01);
    if (!r.ok) alert(r.error.message);
  });
  root.querySelector('[data-action="join-b"]')?.addEventListener('click', () => {
    const r = api.simulateStudentJoin(IDS.USER_S02);
    if (!r.ok) alert(r.error.message);
  });

  root.querySelector('[data-action="plugin-run"]')?.addEventListener('click', () => {
    const r = api.runWhiteboard();
    if (!r.ok) alert(r.error.message);
  });
  root.querySelector('[data-action="plugin-retry"]')?.addEventListener('click', () => {
    if (state.ui.faultMode === 'DEMO-SCENARIO-PLUGIN-FAIL') {
      alert('请先关闭插件失败演示，再重新模拟。');
      return;
    }
    const r = api.runWhiteboard();
    alert(r.ok ? (r.data.deduped ? '已有结果，未重复创建' : '示意完成') : r.error.message);
  });
  root.querySelector('[data-action="lab-observe-ai"]')?.addEventListener('click', () => {
    openPluginHost({ pluginId: IDS.PLUGIN_AI_STUDIO, role: 'teacher', view: 'observe' });
  });
  root.querySelector('[data-action="lab-observe-chem"]')?.addEventListener('click', () => {
    openPluginHost({ pluginId: IDS.PLUGIN_CHEM_DEMO, role: 'teacher', view: 'observe' });
  });
  root.querySelector('[data-action="lab-configure"]')?.addEventListener('click', () => {
    openPluginHost({ pluginId: IDS.PLUGIN_AI_STUDIO, role: 'teacher', view: 'configure' });
  });

  root.querySelector('[data-toggle-flow]')?.addEventListener('click', () => {
    root.querySelector('#teach-flow')?.classList.toggle('open');
  });
  root.querySelector('[data-toggle-aux]')?.addEventListener('click', () => {
    root.querySelector('#teach-aux')?.classList.toggle('open');
  });
}
