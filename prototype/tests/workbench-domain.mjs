import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { createBaselineFixture, createSourceTemplates, createV1Snapshots } from '../js/data/fixture.js';
import { IDS } from '../js/data/ids.js';
import * as wb from '../js/domain/workbench.js';
import { injectConflict, beginSave, completeSave } from '../js/domain/draft.js';
import { migrateState } from '../js/domain/migrate.js';
import { runPublishCheck, publishDraft } from '../js/domain/publish.js';
import { projectStudentPreview, projectScreenCast } from '../js/domain/projection.js';

function value(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.data;
}

function stage(state, id) {
  return state.draft.stages.find((item) => item.id === id);
}

function staging(state, catalogId) {
  const item = state.catalogItems.find((entry) => entry.id === catalogId);
  const source = item.templateBlockId
    ? state.sourceBlocks.find((block) => block.id === item.templateBlockId)
    : null;
  return value(wb.createStagingDraft(state, item, source));
}

function saved(state) {
  const started = value(beginSave(state.draft, state.draft.revision));
  return { ...state, draft: value(completeSave(started, '2026-11-30T12:00:00Z')) };
}

const cases = [
  ['source templates do not inherit course edits or share nested arrays', () => {
    const state = createBaselineFixture();
    const original = createSourceTemplates();
    state.draft.blocks.find((block) => block.id === IDS.BLOCK_012).teacherTip = 'course edit';
    state.draft.blocks.find((block) => block.id === IDS.BLOCK_010).studentContent.lines[0].text = 'course script edit';
    const next = staging(state, 'CAT-T-QUIZ');
    const made = next.workbench.stagingDrafts[next.workbench.activeStagingId].block;
    assert.equal(made.teacherTip, original.find((block) => block.id === IDS.BLOCK_012).teacherTip);
    assert.deepEqual(state.sourceBlocks, original);
    state.sourceBlocks[0].studentContent.lines[0].text = 'one source copy edited';
    assert.deepEqual(createSourceTemplates(), original);
  }],

  ['editable field mapping preserves structures and keeps teacher text private', () => {
    const state = createBaselineFixture();
    const all = state.draft.blocks;
    const cases = [
      [IDS.BLOCK_012, 'stem'],
      [IDS.BLOCK_010, 'scene'],
      [IDS.BLOCK_034, 'caption'],
      [IDS.BLOCK_033, 'label'],
      [IDS.BLOCK_040, 'description'],
      [IDS.BLOCK_011, 'description'],
      [IDS.BLOCK_031, 'description'],
      [IDS.BLOCK_030, 'body'],
      [IDS.BLOCK_032, 'body'],
    ];
    for (const [id, field] of cases) {
      const original = all.find((block) => block.id === id);
      const before = structuredClone(original);
      const edited = wb.applyEditableFields(original, { title: 'new title', body: 'new text' });
      assert.equal(edited.studentContent[field], 'new text');
      assert.equal(wb.editableBody(edited), 'new text');
      assert.deepEqual(original, before);
      for (const collection of ['lines', 'options', 'criteria', 'columns', 'objectives']) {
        if (before.studentContent[collection]) assert.deepEqual(edited.studentContent[collection], before.studentContent[collection]);
      }
    }
    for (const id of [IDS.BLOCK_020, IDS.BLOCK_090]) {
      const original = all.find((block) => block.id === id);
      const edited = wb.applyEditableFields(original, { body: 'private body' });
      assert.equal(wb.editableBody(edited), 'private body');
      assert.equal(edited.studentContent, null);
      assert.deepEqual(edited.answer, original.answer);
      assert.equal(wb.applyEditableFields(original, { body: 'body', tip: 'explicit tip' }).teacherTip, 'explicit tip');
    }
  }],

  ['staging, insertion and copying allocate independent quiz identities with valid answers', () => {
    let state = staging(createBaselineFixture(), 'CAT-T-QUIZ');
    const source = state.sourceBlocks.find((block) => block.id === IDS.BLOCK_012);
    const made = structuredClone(state.workbench.stagingDrafts[state.workbench.activeStagingId].block);
    state = value(wb.insertStagingIntoFlow(state, state.workbench.activeStagingId, { stageId: 'DEMO-STAGE-IN' }));
    const inserted = structuredClone(state.draft.blocks.find((block) => block.id === state.draft.selectedBlockId));
    state = value(wb.copyCourseBlock(state, inserted.id, 'DEMO-STAGE-IN'));
    const copied = state.draft.blocks.find((block) => block.id === state.draft.selectedBlockId);
    const all = [source, made, inserted, copied];
    assert.equal(new Set(all.map((block) => block.studentContent.questionId)).size, 4);
    const optionIds = all.flatMap((block) => block.studentContent.options.map((option) => option.id));
    assert.equal(new Set(optionIds).size, optionIds.length);
    assert.equal(new Set([made, inserted, copied].map((block) => block.answer.id)).size, 3);
    for (const block of all) {
      assert.equal(block.studentContent.options.find((option) => option.id === block.answer.correctOptionId)?.label, '错');
    }
    assert.notEqual(inserted.activityId, copied.activityId);
    assert.equal(state.activities.find((activity) => activity.id === copied.activityId).status, 'not_open');
    assert.deepEqual(state.sourceBlocks.find((block) => block.id === IDS.BLOCK_012), source);
  }],

  ['effective flow retains other placements and excludes fully removed blocks and activities', () => {
    let state = createBaselineFixture();
    state = value(wb.removeBlockFromFlow(state, 'DEMO-STAGE-PRE', IDS.BLOCK_010));
    const stillInClass = projectStudentPreview(state).blocks.find((block) => block.id === IDS.BLOCK_010);
    assert.deepEqual(stillInClass.stageIds, ['DEMO-STAGE-IN']);

    state = staging(state, 'CAT-A-DISC');
    const stagingId = state.workbench.activeStagingId;
    state = value(wb.insertStagingIntoFlow(state, stagingId, { stageId: 'DEMO-STAGE-IN' }));
    const id = state.draft.selectedBlockId;
    const activityId = state.draft.blocks.find((block) => block.id === id).activityId;
    // An unpublished invalid/private reference on a removed instance must not block this lesson.
    state = value(wb.updateCourseBlock(state, id, {
      knowledgeRefs: [{ id: IDS.KNOWLEDGE_090, version: 1 }],
    }));
    state = value(wb.removeBlockFromFlow(state, 'DEMO-STAGE-IN', id));
    state = saved(state);
    assert.equal(runPublishCheck(state).status, 'ready');
    assert.ok(!projectStudentPreview(state).blocks.some((block) => block.id === id));
    const result = value(publishDraft(state, { requestId: 'domain-remove' }));
    assert.ok(!result.publication.blockSnapshot.some((block) => block.id === id));
    assert.ok(!result.publication.activitySnapshot.some((activity) => activity.id === activityId));
    assert.ok(result.draft.blocks.some((block) => block.id === id), 'unplaced work remains in draft storage');
    assert.ok(state.workbench.stagingDrafts[stagingId]);
    assert.ok(state.catalogItems.some((item) => item.id === 'CAT-A-DISC'));
  }],

  ['publish blocks missing flow references and missing referenced activities', () => {
    const state = createBaselineFixture();
    stage(state, 'DEMO-STAGE-IN').blockIds.push('missing-block');
    state.draft.blocks.find((block) => block.id === IDS.BLOCK_030).activityId = 'missing-activity';
    const check = runPublishCheck(state);
    assert.equal(check.status, 'blocked');
    assert.ok(check.issues.some((issue) => issue.code === 'FLOW_BLOCK_MISSING'));
    assert.ok(check.issues.some((issue) => issue.code === 'ACTIVITY_MISSING'));
  }],

  ['copy, move and remove operate on the selected placement', () => {
    let state = createBaselineFixture();
    const preBefore = structuredClone(stage(state, 'DEMO-STAGE-PRE'));
    state = value(wb.copyCourseBlock(state, IDS.BLOCK_010, 'DEMO-STAGE-IN'));
    const copiedId = state.draft.selectedBlockId;
    assert.deepEqual(stage(state, 'DEMO-STAGE-PRE'), preBefore);
    assert.deepEqual(state.draft.blocks.find((block) => block.id === copiedId).stageIds, ['DEMO-STAGE-IN']);
    assert.equal(stage(state, 'DEMO-STAGE-IN').blockIds[1], copiedId);
    assert.equal(wb.copyCourseBlock(state, IDS.BLOCK_010, 'DEMO-STAGE-POST').ok, false);
    state = value(wb.moveBlockInStage(state, 'DEMO-STAGE-IN', IDS.BLOCK_010, 'down'));
    assert.deepEqual(stage(state, 'DEMO-STAGE-PRE'), preBefore);
    state = value(wb.removeBlockFromFlow(state, 'DEMO-STAGE-IN', IDS.BLOCK_010));
    assert.deepEqual(stage(state, 'DEMO-STAGE-PRE'), preBefore);
    assert.ok(!stage(state, 'DEMO-STAGE-IN').blockIds.includes(IDS.BLOCK_010));
    assert.equal(wb.removeBlockFromFlow(state, 'DEMO-STAGE-POST', IDS.BLOCK_010).ok, false);
  }],

  ['flow edits keep unresolved conflict gates intact', () => {
    let state = createBaselineFixture();
    state.draft = value(injectConflict(state.draft, 9));
    const operations = [
      (s) => wb.updateCourseBlock(s, IDS.BLOCK_030, { title: 'edited while conflicted' }),
      (s) => wb.copyCourseBlock(s, IDS.BLOCK_010, 'DEMO-STAGE-IN'),
      (s) => wb.moveBlockInStage(s, 'DEMO-STAGE-IN', IDS.BLOCK_030, 'up'),
      (s) => wb.removeBlockFromFlow(s, 'DEMO-STAGE-IN', IDS.BLOCK_034),
    ];
    for (const op of operations) {
      const changed = value(op(state));
      assert.equal(changed.draft.status, 'conflict');
      assert.equal(changed.draft.conflictRemoteRevision, 9);
      assert.equal(runPublishCheck(changed).status, 'blocked');
    }
    state = staging(state, 'CAT-A-DISC');
    state = value(wb.insertStagingIntoFlow(state, state.workbench.activeStagingId, { stageId: 'DEMO-STAGE-IN' }));
    assert.equal(state.draft.status, 'conflict');
    assert.equal(state.draft.conflictRemoteRevision, 9);
  }],

  ['legacy migration recovers known V1 and preserves edited draft, buffers and history', () => {
    const old = createBaselineFixture();
    old.schemaVersion = '0.1.0';
    delete old.draft.stages;
    delete old.sourceBlocks;
    delete old.publications[0].stageSnapshot;
    delete old.publications[0].activitySnapshot;
    old.unit.stages[1].blockIds.reverse();
    old.draft.blocks.find((block) => block.id === IDS.BLOCK_030).studentContent.body = 'old unsaved edit';
    old.sessions[IDS.SESSION_001].status = 'ended';
    old.helpThreads[0].replyDraft = 'unfinished reply';
    Object.assign(old.workbench, {
      editorBuffers: { 'course:example': { body: 'unfinished buffer' } },
      aiInput: 'unfinished AI question',
      selectedStageId: 'DEMO-STAGE-POST',
      futureField: { preserved: true },
    });
    const before = structuredClone(old);
    const next = migrateState(old);
    assert.deepEqual(next.publications[0].stageSnapshot, createV1Snapshots().stageSnapshot);
    assert.deepEqual(next.publications[0].activitySnapshot, createV1Snapshots().activitySnapshot);
    assert.deepEqual(next.draft.stages, old.unit.stages);
    assert.equal(next.draft.blocks.find((block) => block.id === IDS.BLOCK_030).studentContent.body, 'old unsaved edit');
    assert.equal(next.sessions[IDS.SESSION_001].status, 'ended');
    assert.equal(next.helpThreads[0].replyDraft, 'unfinished reply');
    assert.deepEqual(next.workbench.editorBuffers, old.workbench.editorBuffers);
    assert.equal(next.workbench.aiInput, old.workbench.aiInput);
    assert.equal(next.workbench.selectedStageId, old.workbench.selectedStageId);
    assert.deepEqual(next.workbench.futureField, old.workbench.futureField);
    assert.deepEqual(next.sourceBlocks, createSourceTemplates());
    assert.deepEqual(old, before);
    assert.deepEqual(migrateState(next), next, 'migration is repeatable without changing history');
  }],

  ['unknown historical publications preserve content and report unavailable snapshots', () => {
    const old = createBaselineFixture();
    const pub = {
      ...structuredClone(old.publications[0]),
      id: 'unknown-release',
      resourceVersionId: 'unknown-resource',
    };
    delete pub.stageSnapshot;
    delete pub.activitySnapshot;
    old.publications.push(pub);
    old.draft.stages[1].blockIds.reverse();
    const next = migrateState(old);
    const unknown = next.publications.find((item) => item.id === 'unknown-release');
    assert.deepEqual(unknown.blockSnapshot, pub.blockSnapshot);
    assert.deepEqual(unknown.stageSnapshot, []);
    assert.deepEqual(unknown.activitySnapshot, []);
    assert.equal(unknown.compatibility.snapshotRecovery, 'unavailable');
    assert.match(unknown.compatibility.note, /无法/);
    assert.deepEqual(migrateState(next).publications, next.publications);
  }],

  ['screencast uses only bound definitions and current session activity runs', () => {
    const state = createBaselineFixture();
    const pub = state.publications[0];
    const quiz = pub.blockSnapshot.find((block) => block.id === IDS.BLOCK_012);
    quiz.answer.answerExplanationVisibility = 'after_close';
    const session = state.sessions[IDS.SESSION_001];
    delete session.activityRuns[quiz.activityId];
    pub.activitySnapshot.find((activity) => activity.id === quiz.activityId).status = 'closed';
    state.activities.find((activity) => activity.id === quiz.activityId).status = 'closed';
    assert.equal(projectScreenCast(state, session).blocks.find((block) => block.id === quiz.id).answer, undefined);
    session.activityRuns[quiz.activityId] = { status: 'closed', answeringEnabled: false };
    assert.ok(projectScreenCast(state, session).blocks.find((block) => block.id === quiz.id).answer);
    // A run whose definition does not belong to this publication cannot reveal its answer.
    pub.activitySnapshot = pub.activitySnapshot.filter((activity) => activity.id !== quiz.activityId);
    assert.equal(projectScreenCast(state, session).blocks.find((block) => block.id === quiz.id).answer, undefined);
    pub.stageSnapshot = pub.stageSnapshot.map((item) => ({
      ...item, blockIds: item.blockIds.filter((id) => id !== quiz.id),
    }));
    assert.ok(!projectScreenCast(state, session).blocks.some((block) => block.id === quiz.id));
  }],

  ['new publication snapshots preserve updated quiz content and resist later draft edits', () => {
    let state = createBaselineFixture();
    state = value(wb.updateCourseBlock(state, IDS.BLOCK_012, wb.applyEditableFields(
      state.draft.blocks.find((block) => block.id === IDS.BLOCK_012),
      { body: 'A newly edited question' },
    )));
    state = saved(state);
    const { publication, draft } = value(publishDraft(state, { requestId: 'domain-quiz' }));
    const stateAfter = { ...state, draft, publications: [...state.publications, publication] };
    const session = { ...state.sessions[IDS.SESSION_001], publicationId: publication.id, currentBlockId: IDS.BLOCK_012 };
    assert.equal(projectScreenCast(stateAfter, session).currentBlock.studentContent.stem, 'A newly edited question');
    draft.blocks.find((block) => block.id === IDS.BLOCK_012).studentContent.stem = 'later edit';
    draft.stages[0].blockIds.reverse();
    assert.equal(projectScreenCast(stateAfter, session).currentBlock.studentContent.stem, 'A newly edited question');
    assert.notDeepEqual(draft.stages[0].blockIds, publication.stageSnapshot[0].blockIds);
  }],
];

/** Pass the existing test(name, fn) harness to include these cases in run.mjs. */
export function runWorkbenchDomainTests(test) {
  for (const [name, fn] of cases) test(name, fn);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let passed = 0;
  let failed = 0;
  runWorkbenchDomainTests((name, fn) => {
    try {
      fn();
      passed += 1;
      console.log(`PASS ${name}`);
    } catch (error) {
      failed += 1;
      console.error(`FAIL ${name}\n${error.stack || error.message}`);
    }
  });
  console.log(`${passed} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
}
