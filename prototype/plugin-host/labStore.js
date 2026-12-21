/**
 * 将 labHost 挂到课次 state；与主 store 协同，不另造第二套发布系统。
 */

import { createLabState, registerPlugin } from './hostService.js';
import { ensurePluginsRegistered } from './registry.js';

export function ensureLabHost(state) {
  if (state.labHost?.version === 1) {
    ensurePluginsRegistered(state.labHost, registerPlugin);
    return state;
  }
  const labHost = createLabState();
  ensurePluginsRegistered(labHost, registerPlugin);
  return { ...state, labHost };
}

export function withLab(state, mutator) {
  const next = ensureLabHost(state);
  const lab = structuredClone(next.labHost);
  const result = mutator(lab);
  return { state: { ...next, labHost: lab }, result };
}

export function demoActors() {
  return {
    teacher: { id: 'DEMO-USER-T01', name: '演示教师' },
    students: [
      { id: 'DEMO-USER-S01', name: '学生 A' },
      { id: 'DEMO-USER-S02', name: '学生 B' },
    ],
    group: { id: 'DEMO-GROUP-01', name: '小组甲', memberIds: ['DEMO-USER-S01', 'DEMO-USER-S02'] },
  };
}
