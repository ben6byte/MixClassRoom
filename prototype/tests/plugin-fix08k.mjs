/**
 * DEV-PLUGIN-021 FIX08K：第十二轮关系删除撤销后的持久化。
 * 真实 applyCommand → mergeEditorIntoLiveProject → consumePendingDelta → undo → merge
 * → JSON 保存／读回 → createEditor；覆盖删后立即撤销、删后保存再撤销再保存、redo 再删。
 * 不把“编辑器里重新画出来”视为已保存。
 */
import { strict as assert } from 'node:assert';
import {
  createEditorState,
  applyCommand,
  undo,
  redo,
  mergeEditorIntoLiveProject,
  consumePendingDelta,
  ensureSpatial,
  rebaseEditorToProject,
} from '../plugin-host/ui/canvasModel.js';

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
    contentRevision: 10,
    layoutRevision: 10,
    selectedObjectId: 'shot-01',
    canvas: {
      references: [
        {
          objectId: 'ref-character-a',
          characterId: 'character-a',
          assetId: 'a1',
          version: 1,
          label: '人物甲',
          dataUrl: null,
          role: 'canvas.reference',
          x: 40,
          y: 40,
        },
        {
          objectId: 'ref-character-b',
          characterId: 'character-b',
          assetId: 'b1',
          version: 1,
          label: '人物乙',
          dataUrl: null,
          role: 'canvas.reference',
          x: 280,
          y: 40,
        },
      ],
    },
    shots: [
      {
        shotId: 'shot-01',
        order: 1,
        sourceText: '外景：巷口',
        prompt: '提示词-保留',
        characterIds: ['character-a', 'character-b'],
        editable: true,
      },
    ],
    results: [
      {
        slotId: 'selected-images',
        kind: 'image',
        assets: [{
          id: 'img-1',
          label: '旧图',
          sourceShotId: 'shot-01',
          sourceRevision: 3,
          demo: true,
        }],
        sourceRevision: 3,
      },
    ],
    generationHistory: [{ id: 'gen-1', shotId: 'shot-01', status: 'succeeded' }],
    meta: { scriptText: '外景：巷口\n旁白', demo: true },
  };
}

function roundTripSave(project) {
  return JSON.parse(JSON.stringify(project));
}

function edgeKey(e) {
  return `${e.from}|${e.to}|${e.relation}`;
}

function findRefEdge(spatial, characterRefId = 'ref-character-a') {
  return (spatial.edges || []).find(
    (e) => e.relation === 'reference->shot'
      && e.from === characterRefId
      && e.to === 'shot-01',
  );
}

function assertAuthorityPreserved(live, baseline) {
  assert.equal(
    live.results?.[0]?.assets?.[0]?.sourceRevision,
    baseline.results[0].assets[0].sourceRevision,
    '旧成果 sourceRevision 不得被改',
  );
  assert.equal(live.generationHistory?.[0]?.id, baseline.generationHistory[0].id);
  assert.equal(live.shots.find((s) => s.shotId === 'shot-01')?.prompt, '提示词-保留');
}

console.log('plugin-fix08k (edge delete undo persist / tombstone reverse delta)');

test('FIX08k-1 删除参考边后立即撤销再 merge：边／压制／characterIds 恢复，保留其它绑定', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);
  const refEdge = findRefEdge(state.spatial);
  assert.ok(refEdge, '应有 reference→shot 派生边');
  const key = edgeKey(refEdge);

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [refEdge.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.equal(live.spatial.edges.some((e) => e.edgeId === refEdge.edgeId), false);
  assert.ok((live.spatial.suppressedEdges || []).includes(key));
  assert.equal(
    live.shots.find((s) => s.shotId === 'shot-01').characterIds.includes('character-a'),
    false,
  );
  assert.ok(
    live.shots.find((s) => s.shotId === 'shot-01').characterIds.includes('character-b'),
    '其它角色绑定应保留',
  );

  const u = undo(state);
  state = u.state;
  // 撤销后立刻读编辑器权威：不等 merge
  assert.deepEqual(
    state.project.shots.find((s) => s.shotId === 'shot-01').characterIds.sort(),
    ['character-a', 'character-b'],
    'undo 后 editor.project.characterIds 须与可见关系一致',
  );
  assert.ok(
    (state.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId),
    'undo 后 editor.spatial 须有参考边',
  );
  assert.ok(
    (state.pendingDelta.unsuppressEdgeKeys || []).includes(key),
    '逆增量须含 unsuppressEdgeKeys',
  );
  assert.ok(
    (state.pendingDelta.restoreCharacterBindings || [])
      .some((b) => b.shotId === 'shot-01' && b.characterId === 'character-a'),
    '逆增量须恢复本次角色绑定',
  );
  const deletedEntry = state.history.future?.[0];
  assert.ok(deletedEntry, 'undo 后原删除条目应在 future');
  assert.ok(
    (deletedEntry.contentPatches || []).every(
      (p) => !(p.kind === 'shot' && p.characterIds !== undefined && !p.add),
    ),
    '删除条目不得含整表 characterIds 补丁',
  );

  live = mergeEditorIntoLiveProject(live, state);
  assert.ok(
    (live.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId),
    'merge 后 live 须恢复该边（非仅编辑器画面）',
  );
  assert.equal(
    (live.spatial.suppressedEdges || []).includes(key),
    false,
    'live tombstone 须解除',
  );
  const ids = live.shots.find((s) => s.shotId === 'shot-01').characterIds;
  assert.ok(ids.includes('character-a'));
  assert.ok(ids.includes('character-b'));
  assertAuthorityPreserved(live, baseline);
});

test('FIX08k-2 删除→保存／consume→撤销→再保存／读回→createEditor：边仍在', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);
  const e0 = findRefEdge(state.spatial);
  const key = edgeKey(e0);

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [e0.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);
  assert.equal((live.spatial.edges || []).some((e) => e.edgeId === e0.edgeId), false);
  assert.ok((live.spatial.suppressedEdges || []).includes(key));
  assert.ok((state.history.past || []).length >= 1, 'consume 后 past 仍可撤销');

  state = undo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);

  const reloaded = createEditorState(live);
  assert.ok(
    (reloaded.spatial.edges || []).some((e) => e.edgeId === e0.edgeId),
    'JSON 读回后参考边须存在',
  );
  assert.equal(
    (reloaded.project.spatial?.suppressedEdges || []).includes(key),
    false,
  );
  const ids = reloaded.project.shots.find((s) => s.shotId === 'shot-01').characterIds;
  assert.ok(ids.includes('character-a'));
  assert.ok(ids.includes('character-b'));
  assertAuthorityPreserved(reloaded.project, baseline);
});

test('FIX08k-3 redo 再删除后 merge：压制与绑定再次正确；再 undo 仍可恢复', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);
  const refEdge = findRefEdge(state.spatial);
  const key = edgeKey(refEdge);

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [refEdge.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = undo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.ok((live.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId));

  state = redo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.equal((live.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId), false);
  assert.ok((live.spatial.suppressedEdges || []).includes(key));
  assert.equal(
    live.shots.find((s) => s.shotId === 'shot-01').characterIds.includes('character-a'),
    false,
  );
  assert.ok(live.shots.find((s) => s.shotId === 'shot-01').characterIds.includes('character-b'));

  state = undo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  live = roundTripSave(live);
  const again = createEditorState(live);
  assert.ok((again.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId));
  assertAuthorityPreserved(again.project, baseline);
});

test('FIX08k-4 文本边／用户新建边：删除撤销后 live 解除压制并保留边', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);

  const textEdge = (state.spatial.edges || []).find((e) => e.relation === 'text->shot');
  assert.ok(textEdge, '应有剧本→镜头文本边');
  const textKey = edgeKey(textEdge);

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [textEdge.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  assert.ok((live.spatial.suppressedEdges || []).includes(textKey));

  state = undo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);
  const afterText = createEditorState(live);
  assert.ok((afterText.spatial.edges || []).some((e) => e.edgeId === textEdge.edgeId));
  assert.equal((afterText.project.spatial?.suppressedEdges || []).includes(textKey), false);

  // 用户新建关系
  state = afterText;
  live = state.project;
  state = applyCommand(state, {
    type: 'addEdge',
    from: 'ref-character-b',
    to: 'shot-01',
    relation: 'reference->shot',
  }).state;
  // shot-01 已有 character-b，可能已有派生边；改连到仅用户边：shot-related 不适用无 result。
  // 使用 note→shot 文本边：先加便签再连
  state = createEditorState(live);
  state = applyCommand(state, { type: 'addNote', x: 20, y: 400, text: '备注' }).state;
  const noteId = state.spatial.objects.find((o) => o.kind === 'note')?.objectId;
  assert.ok(noteId);
  state = applyCommand(state, {
    type: 'addEdge', from: noteId, to: 'shot-01', relation: 'text->shot',
  }).state;
  const userEdge = state.spatial.edges.find(
    (e) => e.from === noteId && e.to === 'shot-01' && e.relation === 'text->shot',
  );
  assert.ok(userEdge);
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [userEdge.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  const userKey = edgeKey(userEdge);
  assert.ok((live.spatial.suppressedEdges || []).includes(userKey));
  state = consumePendingDelta(state);

  state = undo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);
  const afterUser = createEditorState(live);
  assert.ok(
    (afterUser.spatial.edges || []).some((e) => e.edgeId === userEdge.edgeId),
    '用户新建边撤销后须持久化',
  );
  assert.equal((afterUser.project.spatial?.suppressedEdges || []).includes(userKey), false);
});

test('FIX08k-5b 删除后 live 增角色／改提示词→undo→merge→读回：两角色与新提示词保留', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);
  const refEdge = findRefEdge(state.spatial);

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [refEdge.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);

  live.shots.find((s) => s.shotId === 'shot-01').characterIds.push('LATER-LIVE');
  live.shots.find((s) => s.shotId === 'shot-01').prompt = '提示词-后来改';

  state = undo(state).state;
  assert.ok(state.project.shots.find((s) => s.shotId === 'shot-01').characterIds.includes('character-a'));
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);
  const again = createEditorState(live);
  const ids = again.project.shots.find((s) => s.shotId === 'shot-01').characterIds;
  assert.ok(ids.includes('character-a'));
  assert.ok(ids.includes('character-b'));
  assert.ok(ids.includes('LATER-LIVE'));
  assert.equal(again.project.shots.find((s) => s.shotId === 'shot-01').prompt, '提示词-后来改');
  assert.ok((again.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId));
});

test('FIX08k-5c rebase 后 redo：只移除本次角色，后来 live 角色保留', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);
  const refEdge = findRefEdge(state.spatial);
  const own = 'character-a';

  state = applyCommand(state, { type: 'deleteEdges', edgeIds: [refEdge.edgeId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  state = undo(state).state;
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);

  live.shots.find((s) => s.shotId === 'shot-01').characterIds.push('LATER-KEEP-ON-REDO');
  live.shots.find((s) => s.shotId === 'shot-01').prompt = '提示词-redo前改';
  state = rebaseEditorToProject(state, live);

  // undo 后删除条目在 future，可供 redo
  const last = state.history?.future?.[0];
  assert.ok(last, '应有可 redo 的 future 条目');
  assert.ok(
    (last.contentPatches || []).every(
      (p) => !(p.kind === 'shot' && p.characterIds !== undefined && !p.add),
    ),
    '删除条目不得含整表 characterIds 补丁',
  );
  assert.ok(
    (last.contentPatches || []).some((p) => p.kind === 'clearCharacter' && p.characterId === own),
  );

  state = redo(state).state;
  const editorIds = state.project.shots.find((s) => s.shotId === 'shot-01').characterIds;
  assert.equal(editorIds.includes(own), false);
  assert.ok(editorIds.includes('LATER-KEEP-ON-REDO'));
  assert.ok(editorIds.includes('character-b'));

  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);
  const again = createEditorState(live);
  const ids = again.project.shots.find((s) => s.shotId === 'shot-01').characterIds;
  assert.equal(ids.includes(own), false);
  assert.ok(ids.includes('LATER-KEEP-ON-REDO'));
  assert.ok(ids.includes('character-b'));
  assert.equal(again.project.shots.find((s) => s.shotId === 'shot-01').prompt, '提示词-redo前改');
  assert.equal((again.spatial.edges || []).some((e) => e.edgeId === refEdge.edgeId), false);
});

test('FIX08k-5 隐藏成果卡撤销后 unhide 写入 live；旧 sourceRevision／历史不动', () => {
  const baseline = sampleProject();
  let live = createEditorState(baseline).project;
  live = { ...live, spatial: ensureSpatial(live) };
  let state = createEditorState(live);
  const resultObj = state.spatial.objects.find((o) => o.kind === 'result');
  assert.ok(resultObj);

  state = applyCommand(state, { type: 'deleteObjects', ids: [resultObj.objectId] }).state;
  live = mergeEditorIntoLiveProject(live, state);
  assert.ok((live.spatial.hiddenObjectIds || []).includes(resultObj.objectId));
  state = consumePendingDelta(state);

  state = undo(state).state;
  assert.ok(
    (state.pendingDelta.unhideResultIds || []).includes(resultObj.objectId),
    '逆增量须含 unhideResultIds',
  );
  live = mergeEditorIntoLiveProject(live, state);
  state = consumePendingDelta(state);
  live = roundTripSave(live);
  const again = createEditorState(live);
  assert.equal(
    (again.project.spatial?.hiddenObjectIds || []).includes(resultObj.objectId),
    false,
  );
  assert.ok((again.spatial.objects || []).some((o) => o.objectId === resultObj.objectId));
  assertAuthorityPreserved(again.project, baseline);
});

console.log(`plugin-fix08k: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
