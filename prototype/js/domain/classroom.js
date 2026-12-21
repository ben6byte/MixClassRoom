/**
 * 课堂状态机 —— 导航、活动开放、连接状态相互独立。
 * 纯领域函数；失败不返回成功结果。
 */

import { IDS } from '../data/ids.js';

const NAV_MODES = new Set(['follow_teacher', 'free_learn', 'broadcast']);
const SESSION_STATUS = new Set(['not_started', 'live', 'ended']);

/**
 * 绑定发布版并开始课堂
 */
export function startSession(session, publicationId) {
  if (!session) return fail('validation', '缺少会话');
  if (session.status === 'live') return fail('conflict', '课堂已在进行中');
  if (session.status === 'ended') return fail('conflict', '已结束的课堂不能重新开始（请新建）');
  if (!publicationId) return fail('validation', '开课必须绑定发布版本');

  // 已有会话 001 固定 V1 —— 调用方应传入其既有 publicationId
  if (session.id === IDS.SESSION_001 && publicationId !== IDS.RELEASE_001) {
    return fail('forbidden', '已有演示课堂固定绑定 V1，不可更换发布版本');
  }

  return ok({
    ...session,
    publicationId,
    status: 'live',
    connectionStatus: 'connected',
    navigationMode: 'follow_teacher',
    broadcastActive: false,
    startedAt: new Date().toISOString(),
    endedAt: null,
    eventSeq: (session.eventSeq || 0) + 1,
    pendingCommands: [],
  });
}

/**
 * 结束课堂 —— 不断线即结束；保留未处理问题由上层处理
 */
export function endSession(session) {
  if (!session) return fail('validation', '缺少会话');
  if (session.status !== 'live') return fail('validation', '仅进行中的课堂可结束');
  return ok({
    ...session,
    status: 'ended',
    connectionStatus: 'offline',
    broadcastActive: false,
    endedAt: new Date().toISOString(),
    eventSeq: session.eventSeq + 1,
    pendingCommands: [],
  });
}

/**
 * 切换导航模式（不改变活动作答权限）
 */
export function setNavigationMode(session, mode) {
  if (!session) return fail('validation', '缺少会话');
  if (session.status !== 'live') return fail('validation', '课堂未开始');
  if (!NAV_MODES.has(mode)) return fail('validation', `未知导航模式: ${mode}`);

  const broadcastActive = mode === 'broadcast';
  const navigationMode = mode === 'broadcast' ? 'broadcast' : mode;

  return ok({
    ...session,
    navigationMode,
    broadcastActive,
    eventSeq: session.eventSeq + 1,
  });
}

/**
 * 设置当前内容位置
 */
export function setCurrentPosition(session, { flowItemId, blockId }) {
  if (!session) return fail('validation', '缺少会话');
  if (session.status !== 'live') return fail('validation', '课堂未开始');
  return ok({
    ...session,
    currentFlowItemId: flowItemId ?? session.currentFlowItemId,
    currentBlockId: blockId ?? session.currentBlockId,
    eventSeq: session.eventSeq + 1,
  });
}

/**
 * 开放／结束活动 —— 与导航独立
 */
export function setActivityRun(session, activityId, { status, answeringEnabled }) {
  if (!session) return fail('validation', '缺少会话');
  if (session.status !== 'live') return fail('validation', '课堂未开始');
  if (!activityId) return fail('validation', '缺少活动 ID');

  const allowed = new Set(['not_open', 'open', 'closed']);
  if (status && !allowed.has(status)) return fail('validation', `非法活动状态: ${status}`);

  const prev = session.activityRuns?.[activityId] || { status: 'not_open', answeringEnabled: false };
  const next = {
    ...prev,
    status: status ?? prev.status,
    answeringEnabled:
      answeringEnabled != null ? answeringEnabled : status === 'open' ? true : status === 'closed' ? false : prev.answeringEnabled,
  };

  return ok({
    ...session,
    activityRuns: { ...session.activityRuns, [activityId]: next },
    eventSeq: session.eventSeq + 1,
  });
}

/**
 * 连接状态：断线 ≠ 结束课堂
 */
export function setConnectionStatus(session, connectionStatus) {
  if (!session) return fail('validation', '缺少会话');
  const allowed = new Set(['connected', 'reconnecting', 'offline']);
  if (!allowed.has(connectionStatus)) return fail('validation', '非法连接状态');

  // 断线时未确认命令不得伪装成功
  const pending = connectionStatus === 'offline' || connectionStatus === 'reconnecting'
    ? [...(session.pendingCommands || [])]
    : session.pendingCommands || [];

  return ok({
    ...session,
    connectionStatus,
    // status 保持 live / ended / not_started
    pendingCommands: pending,
    eventSeq: session.eventSeq + 1,
  });
}

/**
 * 在断线时排队命令 —— 不标记为已生效
 */
export function enqueueCommand(session, command) {
  if (!session) return fail('validation', '缺少会话');
  if (session.connectionStatus === 'connected') {
    return fail('validation', '已连接时应直接执行，无需排队');
  }
  const cmd = {
    id: command.id || `cmd-${Date.now()}`,
    type: command.type,
    payload: command.payload,
    status: 'pending_unconfirmed',
    createdAt: new Date().toISOString(),
  };
  return ok({
    ...session,
    pendingCommands: [...(session.pendingCommands || []), cmd],
  });
}

/**
 * 恢复连接：丢弃未确认命令，以服务端会话为准（由调用方传入 serverSession）
 */
export function recoverFromServer(localSession, serverSession) {
  if (!serverSession) return fail('unavailable', '无法获取服务端会话');
  if (localSession.id !== serverSession.id) return fail('conflict', '会话 ID 不一致');
  return ok({
    ...structuredClone(serverSession),
    connectionStatus: 'connected',
    pendingCommands: [],
    eventSeq: Math.max(localSession.eventSeq || 0, serverSession.eventSeq || 0) + 1,
  });
}

/**
 * 模拟学生加入（仅新课堂）
 */
export function setPresence(presenceMap, sessionId, userId, status) {
  const map = structuredClone(presenceMap || {});
  if (!map[sessionId]) map[sessionId] = {};
  map[sessionId][userId] = status;
  return ok(map);
}

/**
 * 统计连接人数
 */
export function countConnected(presenceForSession, studentIds) {
  if (!presenceForSession) return { connected: 0, total: studentIds.length };
  let connected = 0;
  for (const sid of studentIds) {
    if (presenceForSession[sid] === 'connected') connected += 1;
  }
  return { connected, total: studentIds.length };
}

/**
 * 验证活动开放与导航独立
 */
export function activityIndependentOfNavigation(sessionBefore, sessionAfter) {
  const a = JSON.stringify(sessionBefore.activityRuns);
  // 仅改导航时 activityRuns 应不变
  if (sessionBefore.navigationMode === sessionAfter.navigationMode) return true;
  return a === JSON.stringify(sessionAfter.activityRuns);
}

function ok(data) {
  return { ok: true, data };
}
function fail(type, message, details) {
  return { ok: false, error: { type, message, details } };
}

export { SESSION_STATUS, NAV_MODES };
