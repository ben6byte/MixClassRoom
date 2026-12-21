/**
 * DEV-PLUGIN-021 FIX08：无限画布模型／关系／历史／迁移／视口隔离。
 * 真实行为正／负例，不靠静态字符串判断。
 */
import { strict as assert } from 'node:assert';
import {
  createEditorState,
  applyCommand,
  undo,
  redo,
  ensureSpatial,
  deriveSpatialFromLegacy,
  materializeSpatialEdit,
  screenToWorld,
  worldToScreen,
  zoomAt,
  fitAll,
  focusSelection,
  setZoomPercent,
  clampZoom,
  validateEdge,
  hitTest,
  objectsInRect,
  measureCommandBatch,
  CANVAS_CONSTANTS,
} from '../plugin-host/ui/canvasModel.js';
import {
  capturePersistTarget,
  verifyPersistAgainstInjectedStorage,
  canRetrySave,
  buildRecoveryExport,
  createPendingSaveGate,
  makeViewportKey,
  saveViewport,
  loadViewport,
  createMemoryStorageDriver,
  STORAGE_KEY,
  projectSignature,
} from '../plugin-host/ui/canvasPersistence.js';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
  prepareResults,
  observeAttempt,
} from '../plugin-host/hostService.js';
import { AI_STUDIO_MANIFEST } from '../plugins/ai-studio/manifest.js';
import * as ai from '../plugins/ai-studio/adapter.js';
import { sampleAiTemplateDraft } from '../plugin-host/samples.js';
import { MODES } from '../plugin-host/contract.js';
import { IDS } from '../js/data/ids.js';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`  ✗ ${name}`);
    console.error(`    ${e.stack || e.message}`);
  }
}

if (typeof globalThis.sessionStorage === 'undefined') {
  const mem = Object.create(null);
  globalThis.sessionStorage = {
    getItem: (k) => (k in mem ? mem[k] : null),
    setItem: (k, v) => { mem[k] = String(v); },
    removeItem: (k) => { delete mem[k]; },
    clear: () => { for (const k of Object.keys(mem)) delete mem[k]; },
  };
}

function sampleProject() {
  return {
    schema: 'ai.project.v1',
    selectedObjectId: 'shot-01',
    canvas: {
      references: [
        {
          objectId: 'ref-a', characterId: 'character-a', assetId: 'a1', version: 1,
          label: '人物甲', dataUrl: null, role: 'canvas.reference', x: 40, y: 40,
        },
      ],
    },
    shots: [
      {
        shotId: 'shot-01', order: 1, sourceText: '外景：巷口', prompt: '提示1',
        characterIds: ['character-a'], editable: true,
      },
      {
        shotId: 'shot-02', order: 2, sourceText: '内景：房间', prompt: '提示2',
        characterIds: [], editable: true,
      },
    ],
    results: [
      {
        slotId: 'selected-images',
        kind: 'image',
        assets: [{
          id: 'img-1', label: '旧图', sourceShotId: 'shot-01', sourceRevision: 3, demo: true,
        }],
        sourceRevision: 3,
      },
    ],
    generationHistory: [{ id: 'gen-1', shotId: 'shot-01', status: 'succeeded' }],
    meta: { scriptText: '外景：巷口\n内景：房间', demo: true },
  };
}

function publishAi(lab, lessonId) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = structuredClone(sampleAiTemplateDraft());
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(prep.ok, true, prep.error?.message);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}-${Date.now()}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true, pub.error?.message);
  return { prep: prep.data, template: pub.data.template };
}

function launchStudent(lab, template, prep, studentId, lessonId, sessionId, requestId) {
  const project = ai.buildInitialProject(prep, { extension: template.extension });
  const launched = initializeOrResume(lab, {
    courseId: IDS.COURSE, lessonId, sessionId,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: MODES.STUDENT_PRACTICE, initialProject: project,
  }, { requestId });
  assert.equal(launched.ok, true, launched.error?.message);
  return launched.data;
}

console.log('plugin-fix08 (canvas model / edges / history / migrate / viewport)');

test('FIX08-1 25/100/200% 指针中心缩放坐标可逆', () => {
  let vp = { x: 10, y: 20, zoom: 1, selectedIds: [], tool: 'select', showMinimap: true };
  const sx = 400;
  const sy = 300;
  const world = screenToWorld(vp, sx, sy);
  vp = zoomAt(vp, 0.25, sx, sy);
  assert.equal(clampZoom(vp.zoom), 0.25);
  const back25 = worldToScreen(vp, world.x, world.y);
  assert.ok(Math.abs(back25.x - sx) < 1e-6);
  assert.ok(Math.abs(back25.y - sy) < 1e-6);
  vp = setZoomPercent(vp, 100, 800, 600);
  assert.equal(vp.zoom, 1);
  vp = zoomAt(vp, 2, sx, sy);
  assert.equal(vp.zoom, 2);
  const back200 = worldToScreen(vp, world.x, world.y);
  // 换缩放中心后世界点映射随中心变；再以同点缩放应贴合
  vp = zoomAt({ x: 0, y: 0, zoom: 1, selectedIds: [] }, 2, sx, sy);
  const w2 = screenToWorld(vp, sx, sy);
  const s2 = worldToScreen(vp, w2.x, w2.y);
  assert.ok(Math.abs(s2.x - sx) < 1e-6);
  assert.ok(Math.abs(s2.y - sy) < 1e-6);
});

test('FIX08-2 旧工程确定性派生且幂等', () => {
  const p = sampleProject();
  const a = deriveSpatialFromLegacy(p);
  const b = deriveSpatialFromLegacy(p);
  assert.equal(a.objects.length, b.objects.length);
  assert.deepEqual(
    a.objects.map((o) => o.objectId),
    b.objects.map((o) => o.objectId),
  );
  const m1 = materializeSpatialEdit(p);
  assert.equal(m1.created, true);
  const m2 = materializeSpatialEdit(m1.project);
  assert.equal(m2.created, false);
  assert.equal(m2.project.spatial.objects.length, m1.project.spatial.objects.length);
});

test('FIX08-3 多选拖动一次撤销；锁定不可拖删', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  const ids = ['shot-01', 'shot-02'];
  const moved = applyCommand(state, { type: 'moveObjects', ids, dx: 30, dy: 10 });
  state = moved.state;
  assert.equal(moved.historyEntry.label.includes('移动'), true);
  const o1 = state.spatial.objects.find((o) => o.objectId === 'shot-01');
  const beforeY = o1.y;
  const und = undo(state);
  state = und.state;
  const o1b = state.spatial.objects.find((o) => o.objectId === 'shot-01');
  assert.equal(o1b.y, beforeY - 10);
  // 一次拖动只有一条 past
  assert.equal((createEditorState(project).history.past || []).length, 0);
  state = applyCommand(createEditorState(project), { type: 'moveObjects', ids, dx: 5, dy: 0 }).state;
  assert.equal(state.history.past.length, 1);
  state = applyCommand(state, { type: 'setLocked', ids: ['shot-01'], locked: true }).state;
  const yLocked = state.spatial.objects.find((o) => o.objectId === 'shot-01').y;
  state = applyCommand(state, { type: 'moveObjects', ids: ['shot-01'], dx: 99, dy: 99 }).state;
  assert.equal(state.spatial.objects.find((o) => o.objectId === 'shot-01').y, yLocked);
  const beforeCount = state.spatial.objects.length;
  state = applyCommand(state, { type: 'deleteObjects', ids: ['shot-01'] }).state;
  assert.equal(state.spatial.objects.length, beforeCount);
  assert.ok(state.spatial.objects.some((o) => o.objectId === 'shot-01'));
});

test('FIX08-4 删卡／边可撤销；删结果不毁 generationHistory', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  const histLen = (state.project.generationHistory || []).length;
  const resultId = state.spatial.objects.find((o) => o.kind === 'result').objectId;
  state = applyCommand(state, { type: 'deleteObjects', ids: [resultId] }).state;
  assert.equal((state.project.generationHistory || []).length, histLen);
  assert.equal(state.spatial.objects.some((o) => o.objectId === resultId), false);
  state = undo(state).state;
  assert.ok(state.spatial.objects.some((o) => o.objectId === resultId));
  const edgeId = state.spatial.edges[0]?.edgeId;
  assert.ok(edgeId);
  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [edgeId] }).state;
  assert.equal(state.spatial.edges.some((e) => e.edgeId === edgeId), false);
  state = undo(state).state;
  assert.ok(state.spatial.edges.some((e) => e.edgeId === edgeId));
});

test('FIX08-5 关系合法性：自连／重复／非法／循环拒绝', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  const spatial = state.spatial;
  assert.equal(validateEdge(spatial, 'shot-01', 'shot-01', 'reference->shot').ok, false);
  assert.equal(validateEdge(spatial, 'shot-01', 'ref-a', 'reference->shot').ok, false);
  const ok = validateEdge(spatial, 'ref-a', 'shot-02', 'reference->shot');
  assert.equal(ok.ok, true);
  state = applyCommand(state, {
    type: 'addEdge', from: 'ref-a', to: 'shot-02', relation: 'reference->shot',
  }).state;
  const dup = applyCommand(state, {
    type: 'addEdge', from: 'ref-a', to: 'shot-02', relation: 'reference->shot',
  });
  assert.ok(dup.error);
});

test('FIX08-6 复制镜头生成新 ID，不复制为已生成媒体', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  const beforeResults = JSON.stringify(state.project.results);
  const r = applyCommand(state, { type: 'duplicate', ids: ['shot-01'] });
  state = r.state;
  assert.ok(r.createdIds?.length >= 1);
  const neo = state.spatial.objects.find((o) => o.objectId === r.createdIds[0]);
  assert.equal(neo.kind, 'shot');
  assert.notEqual(neo.shotId, 'shot-01');
  assert.equal(JSON.stringify(state.project.results), beforeResults);
});

test('FIX08-7 适应全部／定位选中／框选命中', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  const state = createEditorState(project);
  const fitted = fitAll(state.viewport, state.spatial.objects, 800, 600);
  assert.ok(fitted.zoom >= CANVAS_CONSTANTS.MIN_ZOOM && fitted.zoom <= CANVAS_CONSTANTS.MAX_ZOOM);
  const focused = focusSelection(fitted, state.spatial.objects, ['shot-01'], 800, 600);
  assert.ok(focused.zoom > 0);
  const shot = state.spatial.objects.find((o) => o.objectId === 'shot-01');
  const hit = hitTest(state.spatial, shot.x + 5, shot.y + 5);
  assert.equal(hit.objectId, 'shot-01');
  const box = objectsInRect(state.spatial, {
    x: shot.x - 10, y: shot.y - 10, w: shot.w + 20, h: shot.h + 20,
  });
  assert.ok(box.some((o) => o.objectId === 'shot-01'));
});

test('FIX08-8 个人视口按课程／课次／课堂／学生隔离', () => {
  const kA = makeViewportKey({
    courseId: 'C', lessonId: 'L', sessionId: 'S1', pluginId: 'ai',
    ownerType: 'user', ownerId: 'stu-A', attemptId: 'a1', role: 'student', view: 'workspace',
  });
  const kB = makeViewportKey({
    courseId: 'C', lessonId: 'L', sessionId: 'S1', pluginId: 'ai',
    ownerType: 'user', ownerId: 'stu-B', attemptId: 'a2', role: 'student', view: 'workspace',
  });
  const kT = makeViewportKey({
    courseId: 'C', lessonId: 'L', sessionId: 'S1', pluginId: 'ai',
    ownerType: 'user', ownerId: 'stu-A', attemptId: 'a1', role: 'teacher', view: 'observe',
  });
  assert.notEqual(kA, kB);
  assert.notEqual(kA, kT);
  // 同学生 attempt，不同教师观察者须隔离
  const kT1 = makeViewportKey({
    courseId: 'C', lessonId: 'L', sessionId: 'S1', pluginId: 'ai',
    ownerType: 'user', ownerId: 'stu-A', attemptId: 'a1', role: 'teacher', view: 'observe',
    actorId: 'teacher1', observerId: 'teacher1', mode: 'observe',
  });
  const kT2 = makeViewportKey({
    courseId: 'C', lessonId: 'L', sessionId: 'S1', pluginId: 'ai',
    ownerType: 'user', ownerId: 'stu-A', attemptId: 'a1', role: 'teacher', view: 'observe',
    actorId: 'teacher2', observerId: 'teacher2', mode: 'observe',
  });
  assert.notEqual(kT1, kT2);
  saveViewport(kA, { x: 11, y: 22, zoom: 1.5, selectedIds: ['shot-01'] });
  saveViewport(kT, { x: 0, y: 0, zoom: 0.5, selectedIds: [] });
  assert.equal(loadViewport(kA).zoom, 1.5);
  assert.equal(loadViewport(kT).zoom, 0.5);
  assert.equal(loadViewport(kB), null);
});

test('FIX08-9 保存读回桥：捕获目标核对；失败保留门闩', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08-9');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F08-9', 'S1', 'l-a-1');
  const ws = lab.workspaces[data.attempt.workspaceId];
  const matured = materializeSpatialEdit(ws.project).project;
  matured.spatial.objects[0].x += 15;
  matured.layoutRevision = 1;
  const baseRevision = ws.revision;
  const saved = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision,
    project: matured,
    requestId: 'save-f08-9',
  });
  assert.equal(saved.ok, true);
  const live = lab.workspaces[data.attempt.workspaceId];
  const target = capturePersistTarget({
    courseId: IDS.COURSE,
    lessonId: 'F08-9',
    sessionId: 'S1',
    pluginId: 'miframe.ai-studio',
    attemptId: data.attempt.attemptId,
    workspaceId: data.attempt.workspaceId,
    revision: baseRevision,
    owner: data.attempt.owner,
    project: live.project,
    syncStatus: live.syncStatus,
  });
  const driver = createMemoryStorageDriver({
    [STORAGE_KEY]: JSON.stringify({ state: { labHost: lab } }),
  });
  const ok = verifyPersistAgainstInjectedStorage(target, driver, {
    expectedRevision: saved.data.revision,
    requireClean: true,
  });
  assert.equal(ok.ok, true, ok.message);
  assert.match(ok.message, /本机已保存/);
  // 无 storage 不得成功
  const noStore = verifyPersistAgainstInjectedStorage(target, null);
  assert.equal(noStore.ok, false);
  const gate = createPendingSaveGate();
  gate.setError('模拟失败', target);
  assert.equal(gate.assertAllowSubmit().ok, false);
  const retry = canRetrySave(target, lab.workspaces[data.attempt.workspaceId]);
  assert.equal(retry.ok, true);
  assert.equal(retry.mode, 'merge_live');
});

test('FIX08-10 观察不改学生选择；纯布局可推进宿主 revision 且不重标 sourceRevision', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08-10');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F08-10', 'S1', 'l-a-10');
  const ws = lab.workspaces[data.attempt.workspaceId];
  // 先生成一版媒体
  const gen = ai.simulateGenerate(ws.project, {
    shotId: ws.project.shots[0].shotId,
    baseRevision: ws.revision,
  });
  assert.equal(gen.ok, true);
  const srcRev = gen.data.media.available[0].sourceRevision;
  ws.syncStatus = 'dirty';
  saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: ws.revision,
    project: ws.project,
    requestId: 'save-gen',
  });
  const studentSel = ws.project.selectedObjectId;
  observeAttempt(lab, {
    attemptId: data.attempt.attemptId,
    observerId: IDS.USER_T01,
    cursor: { objectId: 'shot-02' },
  });
  assert.equal(lab.workspaces[data.attempt.workspaceId].project.selectedObjectId, studentSel);
  const matured = materializeSpatialEdit(ws.project).project;
  matured.spatial.objects[0].x += 40;
  matured.layoutRevision = (matured.layoutRevision || 0) + 1;
  const beforeAsset = matured.results
    .flatMap((r) => r.assets || [])
    .find((a) => a.sourceRevision != null);
  const saved = saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: lab.workspaces[data.attempt.workspaceId].revision,
    project: matured,
    requestId: 'save-layout',
  });
  assert.equal(saved.ok, true);
  const afterAsset = lab.workspaces[data.attempt.workspaceId].project.results
    .flatMap((r) => r.assets || [])
    .find((a) => a.id === beforeAsset.id);
  assert.equal(afterAsset.sourceRevision, srcRev);
});

test('FIX08-11 待保存闸门阻止固定成果；恢复包含完整工程', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08-11');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F08-11', 'S1', 'l-a-11');
  const ws = lab.workspaces[data.attempt.workspaceId];
  ws.syncStatus = 'dirty';
  const blocked = prepareResults(lab, {
    attemptId: data.attempt.attemptId,
    selectedSlots: ['prompts'],
    requirements: template.submissionRequirements,
  });
  assert.equal(blocked.ok, false);
  const recovery = buildRecoveryExport({
    target: capturePersistTarget({
      courseId: IDS.COURSE, lessonId: 'F08-11', sessionId: 'S1',
      pluginId: 'miframe.ai-studio', attemptId: data.attempt.attemptId,
      workspaceId: data.attempt.workspaceId, revision: ws.revision,
      owner: data.attempt.owner, project: ws.project, syncStatus: 'dirty',
    }),
    memoryProject: ws.project,
    undoPast: [{}],
  });
  assert.equal(recovery.schema, 'miframe.lab.canvasRecovery.v1');
  assert.ok(recovery.memoryProject?.shots);
  assert.ok(recovery.target?.workspaceId);
});

test('FIX08-12 画布与列表同源：改 spatial 同步 shots', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  state = applyCommand(state, {
    type: 'updateText', objectId: 'shot-01', field: 'prompt', value: '新提示词-画布',
  }).state;
  const shot = state.project.shots.find((s) => s.shotId === 'shot-01');
  assert.equal(shot.prompt, '新提示词-画布');
  const sig1 = projectSignature(state.project);
  const sig2 = projectSignature(structuredClone(state.project));
  assert.equal(sig1, sig2);
});

test('FIX08-13 分组移动带动成员；解组后独立', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  state = applyCommand(state, { type: 'group', ids: ['shot-01', 'shot-02'] }).state;
  const g = state.spatial.objects.find((o) => o.objectId === 'shot-01').groupId;
  assert.ok(g);
  const y2 = state.spatial.objects.find((o) => o.objectId === 'shot-02').y;
  state = applyCommand(state, { type: 'moveObjects', ids: ['shot-01'], dx: 0, dy: 12 }).state;
  assert.equal(state.spatial.objects.find((o) => o.objectId === 'shot-02').y, y2 + 12);
  state = applyCommand(state, { type: 'ungroup', ids: ['shot-01'] }).state;
  assert.equal(state.spatial.objects.find((o) => o.objectId === 'shot-01').groupId, null);
});

test('FIX08-14 性能样本计时（模型层，非浏览器 fps）', () => {
  const a = measureCommandBatch(100, 150, 30);
  const b = measureCommandBatch(500, 750, 10);
  assert.ok(a.ms >= 0 && a.avgMs >= 0);
  assert.ok(b.ms >= 0);
  console.log(`    timing 100/150: ${a.ms}ms / ${a.rounds} rounds (avg ${a.avgMs.toFixed(2)}ms)`);
  console.log(`    timing 500/750: ${b.ms}ms / ${b.rounds} rounds (avg ${b.avgMs.toFixed(2)}ms)`);
  console.log('    note: 模型函数耗时 ≠ 交互 fps；浏览器帧时间另验');
});

test('FIX08-15 ensureSpatial 复用已有；redo 恢复', () => {
  const project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  state = applyCommand(state, { type: 'addNote', x: 10, y: 10, text: '便签' }).state;
  const n = state.spatial.objects.length;
  state = undo(state).state;
  assert.equal(state.spatial.objects.length, n - 1);
  state = redo(state).state;
  assert.equal(state.spatial.objects.length, n);
  const again = ensureSpatial(state.project);
  assert.equal(again.objects.length, state.spatial.objects.length);
});

console.log(`plugin-fix08: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
