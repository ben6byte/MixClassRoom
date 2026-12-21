/**
 * DEV-PLUGIN-021 FIX08D：第三轮根因——增量合并／删除持久化／严格归属／完整实体读回。
 */
import { strict as assert } from 'node:assert';
import {
  createEditorState,
  applyCommand,
  undo,
  materializeSpatialEdit,
  mergeEditorIntoLiveProject,
  ensureSpatial,
  projectSpatial,
  consumePendingDelta,
} from '../plugin-host/ui/canvasModel.js';
import {
  projectSignature,
  contentHash,
  capturePersistTarget,
  verifyPersistReadback,
  verifyManifestReadback,
  verifySubmissionReadback,
  createMemoryStorageDriver,
  STORAGE_KEY,
  manifestSignature,
  submissionSignature,
} from '../plugin-host/ui/canvasPersistence.js';
import {
  createLabState,
  registerPlugin,
  saveTemplateDraft,
  publishTemplate,
  initializeOrResume,
  saveWorkspace,
  prepareResults,
  submitResults,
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

function sampleProject() {
  return {
    schema: 'ai.project.v1',
    canvas: {
      references: [{
        objectId: 'ref-a', characterId: 'character-a', assetId: 'a1', version: 1,
        label: '人物甲', dataUrl: 'data:image/png;base64,AAAA_SAME_PREFIX_THEN_ONE',
        role: 'canvas.reference',
      }],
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
    results: [{
      slotId: 'selected-images', kind: 'image',
      assets: [{
        id: 'img-1', label: '旧图', sourceShotId: 'shot-01', sourceRevision: 3,
        dataUrl: 'data:image/png;base64,BBB',
      }],
      sourceRevision: 3,
    }],
    generationHistory: [{ id: 'gen-1', shotId: 'shot-01', status: 'succeeded' }],
    meta: { scriptText: '外景：巷口\n内景：房间', demo: true },
  };
}

function publishAi(lab, lessonId) {
  registerPlugin(lab, AI_STUDIO_MANIFEST);
  const draft = structuredClone(sampleAiTemplateDraft());
  saveTemplateDraft(lab, draft, { courseId: IDS.COURSE, lessonId });
  const prep = ai.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert.equal(prep.ok, true);
  prep.data.status = 'confirmed';
  const pub = publishTemplate(lab, {
    courseId: IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: `pub-${lessonId}-${Date.now()}`, preparation: prep.data,
  });
  assert.equal(pub.ok, true);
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
  assert.equal(launched.ok, true);
  return launched.data;
}

function packLab(lab) {
  return JSON.stringify({ state: { labHost: lab } });
}

console.log('plugin-fix08d (incremental merge / delete persist / ownership / entities)');

test('FIX08D-1 便签正文经 pendingDelta 合入 live，不得丢字', () => {
  let live = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(live);
  state = applyCommand(state, { type: 'addNote', x: 10, y: 10 }).state;
  const noteId = state.spatial.objects.find((o) => o.kind === 'note').objectId;
  // 模拟 onDirty 消费后再编辑
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  state = applyCommand(state, {
    type: 'updateText', objectId: noteId, field: 'text', value: 'KEEP_NOTE_TEXT',
  }).state;
  assert.equal(state.pendingDelta.touched, true);
  assert.equal(state.pendingDelta.notesById[noteId].text, 'KEEP_NOTE_TEXT');
  live = mergeEditorIntoLiveProject(live, state);
  const note = live.spatial.objects.find((o) => o.objectId === noteId);
  assert.ok(note, '便签应写入 live');
  assert.equal(note.text, 'KEEP_NOTE_TEXT');
  assert.match(JSON.stringify(live.meta?.canvasNotes || []), /KEEP_NOTE_TEXT/);
});

test('FIX08D-2 未改 shot 字段不得覆盖 live 新提示词', () => {
  let live = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(live);
  state = applyCommand(state, { type: 'moveObjects', ids: ['shot-01'], dx: 12, dy: 0 }).state;
  // live 列表侧更新 shot-02
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live.shots = live.shots.map((s) => (
    s.shotId === 'shot-02' ? { ...s, prompt: 'NEWER_LIVE_PROMPT' } : s
  ));
  // 仅布局增量残留不应存在；再 move 一次
  state = applyCommand(state, { type: 'moveObjects', ids: ['shot-01'], dx: 3, dy: 0 }).state;
  const merged = mergeEditorIntoLiveProject(live, state);
  assert.equal(merged.shots.find((s) => s.shotId === 'shot-02').prompt, 'NEWER_LIVE_PROMPT');
});

test('FIX08D-3 删除便签／镜头／用户边后 merge 持久化，不再复活', () => {
  let live = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(live);
  state = applyCommand(state, { type: 'addNote', x: 5, y: 5, text: 'temp' }).state;
  const noteId = state.spatial.objects.find((o) => o.kind === 'note').objectId;
  live = mergeEditorIntoLiveProject(live, state);

  state = createEditorState(live);
  state = applyCommand(state, {
    type: 'addEdge', from: 'ref-a', to: 'shot-02', relation: 'reference->shot',
  }).state;
  const edgeId = state.spatial.edges.find((e) => e.from === 'ref-a' && e.to === 'shot-02')?.edgeId;
  assert.ok(edgeId);
  live = mergeEditorIntoLiveProject(live, state);

  state = createEditorState(live);
  state = applyCommand(state, { type: 'deleteObjects', ids: [noteId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.equal(live.spatial.objects.some((o) => o.objectId === noteId), false);

  state = createEditorState(live);
  state = applyCommand(state, { type: 'deleteObjects', ids: ['shot-01'] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.equal(live.shots.some((s) => s.shotId === 'shot-01'), false);
  assert.equal(live.spatial.objects.some((o) => o.objectId === 'shot-01'), false);

  state = createEditorState(live);
  const userEdge = state.spatial.edges.find((e) => e.edgeId === edgeId);
  assert.ok(userEdge, '用户边应仍在 live');
  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.equal(live.spatial.edges.some((e) => e.edgeId === edgeId), false);
});

test('FIX08D-4 删参考派生边压制后投影不复活；生成来源边不可删', () => {
  let project = materializeSpatialEdit(sampleProject()).project;
  let state = createEditorState(project);
  const refEdge = state.spatial.edges.find((e) => e.relation === 'reference->shot');
  assert.ok(refEdge);
  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [refEdge.edgeId] }).state;
  assert.ok(state.pendingDelta.suppressedEdgeKeys.includes(`${refEdge.from}|${refEdge.to}|${refEdge.relation}`));
  project = mergeEditorIntoLiveProject(project, state);
  const again = ensureSpatial(project);
  assert.equal(
    again.edges.some((e) => e.from === refEdge.from && e.to === refEdge.to && e.relation === 'reference->shot'),
    false,
  );

  state = createEditorState(project);
  const genEdge = state.spatial.edges.find((e) => e.relation === 'shot->result');
  if (genEdge) {
    const r = applyCommand(state, { type: 'deleteEdges', edgeIds: [genEdge.edgeId] });
    assert.equal(Boolean(r.noop) || Boolean(r.error), true);
  }
});

test('FIX08D-5 删镜头撤销恢复完整 prompt／sourceText／characterIds', () => {
  let state = createEditorState(materializeSpatialEdit(sampleProject()).project);
  state = applyCommand(state, { type: 'deleteObjects', ids: ['shot-01'] }).state;
  assert.equal(state.project.shots.some((s) => s.shotId === 'shot-01'), false);
  const u = undo(state);
  const shot = u.state.project.shots.find((s) => s.shotId === 'shot-01');
  assert.ok(shot);
  assert.equal(shot.prompt, '提示1');
  assert.equal(shot.sourceText, '外景：巷口');
  assert.deepEqual(shot.characterIds, ['character-a']);
});

test('FIX08D-6 完整媒体 hash 区分同前缀同长度不同后缀', () => {
  const a = structuredClone(sampleProject());
  const b = structuredClone(sampleProject());
  a.canvas.references[0].dataUrl = 'data:image/png;base64,AAAA_SAME_PREFIX_THEN_ONE';
  b.canvas.references[0].dataUrl = 'data:image/png;base64,AAAA_SAME_PREFIX_THEN_TWO';
  assert.equal(a.canvas.references[0].dataUrl.slice(0, 32), b.canvas.references[0].dataUrl.slice(0, 32));
  assert.equal(a.canvas.references[0].dataUrl.length, b.canvas.references[0].dataUrl.length);
  assert.notEqual(contentHash(a.canvas.references[0].dataUrl), contentHash(b.canvas.references[0].dataUrl));
  assert.notEqual(projectSignature(a), projectSignature(b));
});

test('FIX08D-7 A target 不得因同 rev 内容接受 B workspace', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08D-7');
  const dataA = launchStudent(lab, template, prep, 'stu-A', 'F08D-7', 'S1', 'l-a');
  const dataB = launchStudent(lab, template, prep, 'stu-B', 'F08D-7', 'S1', 'l-b');
  const wsA = lab.workspaces[dataA.attempt.workspaceId];
  const target = capturePersistTarget({
    courseId: IDS.COURSE, lessonId: 'F08D-7', sessionId: 'S1',
    pluginId: 'miframe.ai-studio',
    attemptId: dataA.attempt.attemptId,
    workspaceId: dataA.attempt.workspaceId,
    revision: wsA.revision,
    owner: dataA.attempt.owner,
    project: wsA.project,
    syncStatus: 'clean',
  });
  // 把 A 的 map 槽换成 B 的工作区对象（同 revision／相似内容）
  const tampered = structuredClone(lab);
  tampered.workspaces[dataA.attempt.workspaceId] = structuredClone(
    lab.workspaces[dataB.attempt.workspaceId],
  );
  // 保持 revision 数字一致
  tampered.workspaces[dataA.attempt.workspaceId].revision = wsA.revision;
  tampered.workspaces[dataA.attempt.workspaceId].syncStatus = 'clean';
  const driver = createMemoryStorageDriver({ [STORAGE_KEY]: packLab(tampered) });
  const bad = verifyPersistReadback(target, {
    getRawStorage: () => driver.getItem(STORAGE_KEY),
    expectedRevision: wsA.revision,
  });
  assert.equal(bad.ok, false);
});

test('FIX08D-8 清单 items 被清空／提交 manifest 引用错误必须失败', () => {
  const lab = createLabState();
  const { template, prep } = publishAi(lab, 'F08D-8');
  const data = launchStudent(lab, template, prep, 'stu-A', 'F08D-8', 'S1', 'l8');
  const ws = lab.workspaces[data.attempt.workspaceId];
  const shotId = ws.project.shots[0].shotId;
  ai.simulateGenerate(ws.project, { shotId, baseRevision: ws.revision });
  ai.ensurePromptResult(ws.project);
  saveWorkspace(lab, {
    attemptId: data.attempt.attemptId, baseRevision: ws.revision,
    project: ws.project, requestId: 'd8-1',
  });
  ai.ensurePromptResult(lab.workspaces[data.attempt.workspaceId].project);
  saveWorkspace(lab, {
    attemptId: data.attempt.attemptId,
    baseRevision: lab.workspaces[data.attempt.workspaceId].revision,
    project: lab.workspaces[data.attempt.workspaceId].project,
    requestId: 'd8-2',
  });
  const prepRes = prepareResults(lab, {
    attemptId: data.attempt.attemptId,
    selectedSlots: ['prompts', 'selected-images'],
    requirements: template.submissionRequirements,
  });
  assert.equal(prepRes.ok, true, prepRes.error?.message);
  const man = prepRes.data.manifest;
  const live = lab.workspaces[data.attempt.workspaceId];
  const manTarget = capturePersistTarget({
    courseId: IDS.COURSE, lessonId: 'F08D-8', sessionId: 'S1',
    pluginId: 'miframe.ai-studio',
    attemptId: data.attempt.attemptId,
    workspaceId: data.attempt.workspaceId,
    revision: live.revision,
    owner: data.attempt.owner,
    project: live.project,
    syncStatus: 'clean',
    entityKind: 'manifest',
    entityId: man.manifestId,
    entitySnapshot: man,
  });
  const driver = createMemoryStorageDriver({ [STORAGE_KEY]: packLab(lab) });
  assert.equal(verifyManifestReadback(manTarget, {
    getRawStorage: () => driver.getItem(STORAGE_KEY),
    manifestId: man.manifestId,
    expectedRevision: man.revision,
  }).ok, true);

  const emptied = structuredClone(lab);
  emptied.manifests[man.manifestId].items = [];
  assert.equal(verifyManifestReadback(manTarget, {
    getRawStorage: () => createMemoryStorageDriver({ [STORAGE_KEY]: packLab(emptied) }).getItem(STORAGE_KEY),
    manifestId: man.manifestId,
    expectedRevision: man.revision,
  }).ok, false);

  const sub = submitResults(lab, {
    attemptId: data.attempt.attemptId,
    manifestId: man.manifestId,
    actorId: 'stu-A',
    requestId: 'sub-d8',
  });
  assert.equal(sub.ok, true);
  const submission = sub.data.submission;
  const subTarget = capturePersistTarget({
    courseId: IDS.COURSE, lessonId: 'F08D-8', sessionId: 'S1',
    pluginId: 'miframe.ai-studio',
    attemptId: data.attempt.attemptId,
    workspaceId: data.attempt.workspaceId,
    revision: lab.workspaces[data.attempt.workspaceId].revision,
    owner: data.attempt.owner,
    project: lab.workspaces[data.attempt.workspaceId].project,
    syncStatus: 'clean',
    entityKind: 'submission',
    entityId: submission.submissionId,
    entitySnapshot: submission,
  });
  driver.setItem(STORAGE_KEY, packLab(lab));
  assert.equal(verifySubmissionReadback(subTarget, {
    getRawStorage: () => driver.getItem(STORAGE_KEY),
    submissionId: submission.submissionId,
  }).ok, true);

  const wrong = structuredClone(lab);
  wrong.submissions[submission.submissionId].manifestId = 'WRONG-MANIFEST';
  assert.equal(verifySubmissionReadback(subTarget, {
    getRawStorage: () => createMemoryStorageDriver({ [STORAGE_KEY]: packLab(wrong) }).getItem(STORAGE_KEY),
    submissionId: submission.submissionId,
  }).ok, false);
  void manifestSignature;
  void submissionSignature;
});

test('FIX08D-9 5+ 镜头时成果区不与第二排镜头重叠', () => {
  const shots = [];
  for (let i = 1; i <= 6; i += 1) {
    shots.push({
      shotId: `shot-${String(i).padStart(2, '0')}`,
      order: i,
      sourceText: `外景：场景描述足够长${i}`,
      prompt: `p${i}`,
      characterIds: [],
      editable: true,
    });
  }
  const project = {
    schema: 'ai.project.v1',
    canvas: { references: [] },
    shots,
    results: [{
      slotId: 'selected-images', kind: 'image',
      assets: [{ id: 'img-x', label: '图', sourceShotId: 'shot-01', sourceRevision: 1 }],
    }],
    meta: { scriptText: shots.map((s) => s.sourceText).join('\n') },
  };
  const spat = ensureSpatial(project);
  const shotCards = spat.objects.filter((o) => o.kind === 'shot');
  const resultCards = spat.objects.filter((o) => o.kind === 'result');
  assert.ok(shotCards.length >= 6);
  assert.ok(resultCards.length >= 1);
  const maxShotBottom = Math.max(...shotCards.map((o) => o.y + (o.h || 180)));
  const minResultTop = Math.min(...resultCards.map((o) => o.y));
  assert.ok(minResultTop >= maxShotBottom, `results@${minResultTop} vs shotsBottom@${maxShotBottom}`);
});

test('FIX08D-10 无 pendingDelta 时 merge 原样返回 live（保护后到媒体）', () => {
  const live = materializeSpatialEdit(sampleProject()).project;
  live.results[0].assets.push({ id: 'LATE', label: '后到', sourceShotId: 'shot-01', sourceRevision: 9 });
  const stale = createEditorState(materializeSpatialEdit(sampleProject()).project);
  assert.equal(stale.pendingDelta.touched, false);
  const merged = mergeEditorIntoLiveProject(live, stale);
  assert.ok(merged.results[0].assets.some((a) => a.id === 'LATE'));
});

console.log(`plugin-fix08d: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
