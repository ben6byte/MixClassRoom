import { IDS } from '../data/ids.js';

export function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function nl2br(str) {
  return escapeHtml(str).replace(/\n/g, '<br>');
}

export function userName(state, id) {
  return state.users.find((u) => u.id === id)?.name || id;
}

export function draftStatusLabel(status) {
  const map = {
    clean: '已同步',
    dirty: '有未保存修改',
    saving: '正在保存…',
    saved: '已保存',
    error: '保存失败',
    conflict: '版本冲突',
  };
  return map[status] || status;
}

export function sessionStatusLabel(status) {
  const map = {
    not_started: '尚未开课',
    live: '正在授课',
    ended: '已结束',
  };
  return map[status] || status;
}

export function navModeLabel(mode) {
  const map = {
    follow_teacher: '跟随讲解',
    free_learn: '自由学习',
    broadcast: '临时广播',
  };
  return map[mode] || mode;
}

export function connectionLabel(status) {
  const map = {
    connected: '已连接',
    reconnecting: '重连中',
    offline: '未连接',
  };
  return map[status] || status;
}

export function activityStatusLabel(status) {
  const map = {
    not_open: '未开放',
    open: '已开放',
    closed: '已结束',
  };
  return map[status] || status;
}

export function helpStatusLabel(status) {
  const map = {
    waiting_teacher: '待教师回应',
    waiting_student: '待学生回复',
    in_progress: '处理中',
    resolved: '已解决',
  };
  return map[status] || status;
}

export function submissionStatusLabel(status) {
  const map = {
    pending_review: '待批阅',
    needs_revision: '待返修',
    accepted: '已通过',
  };
  return map[status] || status;
}

export function sourceLabel(source) {
  const map = {
    self_study: '历史／自学',
    classroom: '本场课堂',
  };
  return map[source] || source;
}

export function aiStatusLabel(status) {
  const map = {
    mock_ready: '演示可用',
    not_configured: '未配置',
    quota_exceeded: '额度不足',
    running: '运行中',
    success: '已完成',
    failed: '失败',
  };
  return map[status] || status;
}

export function pluginStatusLabel(status) {
  const map = {
    idle: '待命',
    failed: '不可用',
    success: '已出结果',
    running: '运行中',
  };
  return map[status] || status;
}

export function blockTypeLabel(type) {
  const map = {
    script: '剧本',
    objectives: '学习目标',
    quiz: '判断题',
    teacher_only: '教师提示',
    task: '学生任务',
    board_template: '分镜表',
    submission: '提交要求',
    plugin_entry: '工具入口',
    media_placeholder: '媒体占位',
    rubric: '作品量规',
    reflection: '返修反思',
    teacher_reference: '教师参考',
  };
  return map[type] || type;
}

export function visibilityLabel(v) {
  const map = {
    shared: '师生共享',
    teacher_only: '仅教师',
  };
  return map[v] || v;
}

export function faultLabel(mode) {
  const map = {
    'DEMO-SCENARIO-SAVE-FAIL': '保存失败演示',
    'DEMO-SCENARIO-VERSION-CONFLICT': '版本冲突演示',
    'DEMO-SCENARIO-CLASS-MISSING': '班级缺失演示',
    'DEMO-SCENARIO-ACL-CONFLICT': '知识权限冲突演示',
    'DEMO-SCENARIO-DISCONNECTED': '连接中断演示',
    'DEMO-SCENARIO-PLUGIN-FAIL': '插件失败演示',
    'DEMO-SCENARIO-AI-QUOTA': 'AI 额度不足演示',
    'DEMO-SCENARIO-AI-NOT-CONFIGURED': 'AI 未配置演示',
  };
  return map[mode] || mode || '';
}

/** 面向教师的版本名，不含原始资源 ID */
export function pubLabel(state, publicationId) {
  const p = state.publications.find((x) => x.id === publicationId);
  return p ? `课程版本 ${p.versionLabel}` : publicationId ? '未命名版本' : '—';
}

export function draftVersionLabel(draft) {
  if (!draft) return '—';
  if (!draft.basePublicationId) return '首版备课草稿';
  if (draft.baseVersionLabel) return `草稿（相对 ${draft.baseVersionLabel}）`;
  if (draft.resourceVersionId === IDS.RESOURCE_V2D) return '草稿（相对 V1）';
  if (draft.basePublicationId === IDS.RELEASE_002) return '草稿（相对 V2）';
  return '备课草稿';
}

/** 默认收起的开发信息；data-id 便于 DOM 定位 */
export function devInfo(lines) {
  const body = (lines || [])
    .filter(Boolean)
    .map((line) => `<div class="mono muted">${escapeHtml(line)}</div>`)
    .join('');
  return `<details class="dev-info"><summary>开发信息</summary>${body}</details>`;
}

export function knowledgeLabel(ref, catalog) {
  const entry = (catalog || []).find((k) => k.id === ref.id && k.version === (ref.version ?? 1));
  const title = ref.title || entry?.title || '知识条目';
  const ver = ref.version ?? entry?.version ?? 1;
  return `${title}（第 ${ver} 版）`;
}

export function renderBlockBody(block, { editable = false, showTeacher = false, audience = 'teacher', knowledge = [] } = {}) {
  if (!block) return '<p class="muted">未选择内容块</p>';
  const studentFacing = audience === 'student' || audience === 'screencast';
  const parts = [];

  if (!studentFacing) {
    parts.push(
      `<div class="meta-row"><span class="tag">${escapeHtml(blockTypeLabel(block.type))}</span></div>`,
    );
  }

  if (block.type === 'script' && block.studentContent) {
    parts.push(`<p>${escapeHtml(block.studentContent.scene)}</p>`);
    for (const line of block.studentContent.lines || []) {
      parts.push(`<div class="script-line">${escapeHtml(line.text)}</div>`);
    }
  } else if (block.type === 'objectives' && block.studentContent) {
    parts.push('<ul>');
    for (const o of block.studentContent.objectives || []) {
      parts.push(`<li>${escapeHtml(o.text)}</li>`);
    }
    parts.push('</ul>');
  } else if (block.type === 'quiz' && block.studentContent) {
    parts.push(`<p><strong>${escapeHtml(block.studentContent.stem)}</strong></p>`);
    parts.push('<ul>');
    for (const opt of block.studentContent.options || []) {
      parts.push(`<li>${escapeHtml(opt.label)}</li>`);
    }
    parts.push('</ul>');
    if (showTeacher && block.answer) {
      parts.push(`<div class="banner warn"><strong>教师参考答案</strong><br>${nl2br(block.answer.explanation)}</div>`);
    } else if (block.answer?.explanation) {
      parts.push(`<div class="banner"><strong>题目解析</strong><br>${nl2br(block.answer.explanation)}</div>`);
    }
  } else if (block.type === 'task' && block.studentContent) {
    if (editable) {
      parts.push(
        `<label class="muted">学生任务说明</label><textarea data-edit-task>${escapeHtml(block.studentContent.body || '')}</textarea>`,
      );
    } else {
      parts.push(`<div>${nl2br(block.studentContent.body || '')}</div>`);
    }
  } else if (block.type === 'rubric' && block.studentContent) {
    parts.push('<table class="rubric-table"><thead><tr><th>维度</th><th>权重</th><th>达成</th><th>需返修</th></tr></thead><tbody>');
    for (const c of block.studentContent.criteria || []) {
      parts.push(
        `<tr><td>${escapeHtml(c.name)}</td><td>${c.weight}</td><td>${escapeHtml(c.pass)}</td><td>${escapeHtml(c.revise)}</td></tr>`,
      );
    }
    parts.push('</tbody></table>');
  } else if (block.type === 'board_template' && block.studentContent) {
    parts.push('<p>分镜表字段：</p><ul>');
    for (const col of block.studentContent.columns || []) {
      parts.push(`<li>${escapeHtml(col.name)}</li>`);
    }
    parts.push('</ul>');
  } else if (block.type === 'media_placeholder' && block.studentContent) {
    parts.push(
      `<div class="media-ph"><div>${escapeHtml(block.studentContent.caption)}</div><p class="muted">${escapeHtml(block.studentContent.note)}</p><button type="button" disabled>播放（暂不可用）</button></div>`,
    );
  } else if (block.type === 'plugin_entry' && block.studentContent) {
    parts.push(`<p>${escapeHtml(block.studentContent.label)}</p><p class="muted">${escapeHtml(block.studentContent.fallback)}</p>`);
  } else if (block.studentContent?.body) {
    parts.push(`<div>${nl2br(block.studentContent.body)}</div>`);
  } else if (!block.studentContent && showTeacher) {
    parts.push('<p class="muted">此块无学生正文（教师专用）</p>');
  }

  if (block.studentContent?.description) parts.push(`<p>${nl2br(block.studentContent.description)}</p>`);

  if (showTeacher && block.teacherTip) {
    parts.push(`<div class="banner warn"><strong>教师提示（仅教师可见）</strong><br>${nl2br(block.teacherTip)}</div>`);
  }

  if (showTeacher && block.type === 'teacher_reference' && block.answer?.referenceShots) {
    parts.push('<p><strong>参考分镜（教师专用）</strong></p><ul>');
    for (const sh of block.answer.referenceShots) {
      parts.push(`<li>${escapeHtml(sh.framing)} — ${escapeHtml(sh.reason)}</li>`);
    }
    parts.push('</ul>');
  }

  if (block.knowledgeRefs?.length) {
    parts.push('<p class="muted">相关知识：</p><ul>');
    for (const r of block.knowledgeRefs) {
      parts.push(`<li><strong>${escapeHtml(knowledgeLabel(r, knowledge))}</strong>`);
      if (r.summary) parts.push(`<div class="muted">${escapeHtml(r.summary)}</div>`);
      parts.push('</li>');
    }
    parts.push('</ul>');
  }

  if (!studentFacing && block.id) {
    parts.push(devInfo([`内容块 ${block.id}`]));
  }

  return parts.join('');
}

export function findBlock(blocks, id) {
  return (blocks || []).find((b) => b.id === id) || null;
}

export function v2Published(state) {
  return state.publications.some((p) => p.id === IDS.RELEASE_002);
}
