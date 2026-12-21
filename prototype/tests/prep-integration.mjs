import { strict as assert } from 'node:assert';
import { getState, resetDemo, patchState, initStore, subscribe } from '../js/services/store.js';
import * as api from '../js/services/mockApi.js';
import { captureFromDom, restoreToDom, activateBuffer, commitCourseBuffers, bufferKey } from '../js/views/prepBuffer.js';
import { IDS } from '../js/data/ids.js';

export function runPrepIntegrationTests(test) {
  test('教师专用正文跨内容/设置编辑使用同一提示缓冲且不进入学生数据', () => {
    resetDemo(); api.selectBlock(IDS.BLOCK_020);
    const key = bufferKey(getState());
    const tip = { value: '设置页更新的教师提示' };
    const root = {querySelector: sel => sel === '.prep-v2' ? {dataset:{contextKey:key}} : sel === '[data-field="tip"]' ? tip : null};
    activateBuffer(getState()); captureFromDom(root);
    tip.value = '内容页再次更新的教师专用正文'; captureFromDom(root);
    commitCourseBuffers();
    const block = getState().draft.blocks.find(b => b.id === IDS.BLOCK_020);
    assert.equal(block.teacherTip, tip.value);
    assert.equal(block.studentContent, null);
    assert.ok(!api.getStudentPreview().data.blocks.some(b => b.id === IDS.BLOCK_020));
  });
  test('未保存制作编辑切换对象/重载保留，输入不触发重绘', () => {
    resetDemo(); api.openCatalogItem('CAT-T-PPT');
    const key = bufferKey(getState());
    const body = { value: '未暂存的中文讲解提纲' };
    const ai = { value: '我想先讲人物目标' };
    const root = {querySelector: sel => sel === '.prep-v2' ? {dataset:{contextKey:key}} : sel === '[data-field="body"]' ? body : sel === '[data-field="ai-input"]' ? ai : null};
    let renders = 0; const stop = subscribe(() => renders++);
    activateBuffer(getState()); captureFromDom(root); stop();
    assert.equal(renders, 0);
    api.openCatalogItem('CAT-A-DISC'); api.openCatalogItem('CAT-T-PPT'); initStore();
    body.value = ''; ai.value = '';
    restoreToDom(root, getState());
    assert.equal(body.value, '未暂存的中文讲解提纲'); assert.equal(ai.value, '我想先讲人物目标');
    assert.ok(!getState().draft.blocks.some(b => b.studentContent?.body === body.value));
  });
  test('课程编辑提交到预览而制作半成品保持独立，失败保存继续阻断发布', () => {
    resetDemo();
    patchState(s => ({...s, workbench:{...s.workbench, editorBuffers:{
      [`course:${IDS.BLOCK_030}`]:{body:'已修订课程任务'},
      'staging:HALF':{body:'半成品不发布'},
    }}}));
    commitCourseBuffers();
    assert.equal(api.getStudentPreview().data.blocks.find(b => b.id === IDS.BLOCK_030).studentContent.body,'已修订课程任务');
    assert.equal(getState().workbench.editorBuffers['staging:HALF'].body,'半成品不发布');
    api.setFaultMode('DEMO-SCENARIO-SAVE-FAIL'); assert.equal(api.saveDraft().ok,false);
    assert.equal(api.publishV2().ok,false);
  });
  test('题干通过服务保存后显示新值，原始模板保持独立', () => {
    resetDemo(); api.editTeacherTip(IDS.BLOCK_012,'只属于课程的修改');
    api.openCatalogItem('CAT-T-QUIZ');
    api.saveStagingFromBuffer({body:'新的判断题题干',title:'新题'});
    api.insertActiveStaging();
    const newBlock = getState().draft.blocks.find(b => b.id === getState().draft.selectedBlockId);
    assert.equal(newBlock.studentContent.stem,'新的判断题题干');
    assert.notEqual(newBlock.teacherTip,'只属于课程的修改');
    assert.notEqual(newBlock.studentContent.questionId,IDS.QUESTION_001);
  });
  test('未发布活动不允许写入或排队到V1，V2开课活动默认为关闭', () => {
    resetDemo(); api.openCatalogItem('CAT-A-DISC'); api.insertActiveStaging();
    const block = getState().draft.blocks.find(b => b.id === getState().draft.selectedBlockId);
    api.setFaultMode('DEMO-SCENARIO-DISCONNECTED');
    const old = JSON.stringify(getState().sessions[IDS.SESSION_001]);
    assert.equal(api.openActivity(block.activityId).error.type,'forbidden');
    assert.equal(JSON.stringify(getState().sessions[IDS.SESSION_001]),old);
    api.setFaultMode(null); api.saveDraft(); assert.equal(api.publishV2().ok,true);
    api.switchTeachScenario('new'); api.startClassroom(IDS.RELEASE_002);
    assert.equal(getState().sessions[IDS.SESSION_002].activityRuns[block.activityId].status,'not_open');
    assert.equal(api.openActivity(block.activityId).ok,true);
  });
  test('AI记录保留实际输入，配额失败不改制作或流程', () => {
    resetDemo(); api.openCatalogItem('CAT-T-PPT');
    assert.equal(api.runAiAssist('先讲动作还是景别？').ok,true);
    assert.ok(getState().workbench.aiMessages.some(m => m.role === 'user' && m.body === '先讲动作还是景别？'));
    const before = JSON.stringify(getState().draft); api.setFaultMode('DEMO-SCENARIO-AI-QUOTA');
    assert.equal(api.runAiAssist('不能丢失').ok,false); assert.equal(JSON.stringify(getState().draft),before);
  });
}
