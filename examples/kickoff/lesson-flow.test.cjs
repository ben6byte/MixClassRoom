'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const F=require('./lesson-flow.js'),M=require('./model.js')
require('./workflow.js')
const codes=d=>d.steps.map(s=>s.code)
const trial=()=>M.init({explore:true,vocational:true,lessonSamples:true})
function session(seed=trial()){
 let state=seed
 const ctx={course:'c1',classId:'k1',roomId:'',device:'电脑'}
 const call=(action,data={},user='teacher')=>{
  const out=M.update(state,user,action,data,ctx)
  state=out.state
  if(out.result.roomId)ctx.roomId=out.result.roomId
  return out.result
 }
 const view=(user='teacher')=>M.stateFor(state,user,ctx.course,ctx.classId,ctx.roomId)
 const save=doc=>call('draft',{planId:view().planId,lessonFlow:JSON.stringify(doc)})
 return {ctx,call,view,save,raw:()=>state.courses[0]}
}

test('教学任务 | 额外课次只在全新演练中创建，每个课次有自己的草稿',()=>{
 for(const options of [{},{explore:true},{lessonSamples:true}])assert.equal(M.init(options).courses[0].plans.length,0)
 const t=session(),v=t.view()
 assert.equal(v.plans.length,3)
 const ids=[v.planId,...v.plans.map(p=>p.id)]
 assert.equal(new Set(ids).size,4)
 assert.deepEqual(codes(v.draft.lessonFlow),['BOP1','P2-1','P2-2','P3','S'])
 const doc=M.copy(v.draft.lessonFlow)
 doc.steps[1].teacher='这条建议只适用于第三次课'
 t.save(doc)
 for(const id of [...ids.slice(1),ids[0]]){
  t.call('switchLesson',{id})
  assert.equal(t.view().plans.length,3)
  assert.equal(t.view().draft.lessonFlow.steps[1].teacher===doc.steps[1].teacher,id===ids[0])
  assert.equal(t.view().draft.goal,v.draft.goal)
  assert.equal(t.view().releases.length,0)
 }
})
test('教学任务 | 教学方法生成可编辑的标签，拆开 B、O、P1 与多轮 P2 后仍按总时长分配',()=>{
 for(const method of Object.keys(F.methods))for(const minutes of [1,12,45,80,90,135,2000]){
  const doc=F.make(method,{minutes,grouped:false,rounds:4})
  assert.deepEqual(F.parse(JSON.stringify(doc)),doc)
  assert.equal(F.minutesUsed(doc),minutes)
  if(minutes>=doc.steps.length)assert(doc.steps.every(x=>x.minutes>0))
  assert.equal(new Set(codes(doc)).size,doc.steps.length)
  assert.equal(F.minutesUsed(F.balance(doc,47)),47)
  for(const x of doc.steps){assert.equal(x.display,'');assert.deepEqual(x.resources,[])}
 }
 assert.deepEqual(codes(F.make('boppps',{grouped:false,rounds:3})),['B','O','P1','P2-1','P2-2','P2-3','P3','S'])
 assert.deepEqual(codes(F.make('project')),['立项','计划','制作','评改','交付'])
 assert.deepEqual(codes(F.make('problem')),['问题','假设','探究','论证','迁移'])
 assert.throws(()=>F.make('toString'))
})
test('教学任务 | 调序、复制、拆分和删除按环节标识处理，副本不自动带公开提示',()=>{
 const base=F.make('boppps'),id=base.steps[1].id
 Object.assign(base.steps[1],{resources:['x'],display:'提示'})
 const moved=F.change(base,id,'up')
 assert.equal(moved.steps[0].display,'提示')
 assert.equal(base.steps[0].code,'BOP1')
 const copied=F.change(moved,id,'copy')
 assert.notEqual(copied.steps[1].id,id)
 assert.equal(copied.steps[1].display,'')
 copied.steps[1].resources.push('y')
 assert.deepEqual(copied.steps[0].resources,['x'])
 const split=F.change(base,base.steps[2].id,'split')
 assert.equal(split.steps[3].code,'P2-3')
 assert.equal(F.minutesUsed(split),F.minutesUsed(base))
 assert.equal(F.change(split,split.steps[3].id,'remove').steps.length,5)
 const custom=F.make('custom')
 assert.throws(()=>F.change(custom,custom.steps[0].id,'remove'),/至少/)
 assert.throws(()=>F.change(custom,'gone','up'),/变更/)
 let many=base
 while(many.steps.length<F.maxSteps)many=F.change(many,id,'add')
 assert.equal(F.parse(many).steps.length,40)
 assert.throws(()=>F.change(many,id,'copy'),/40/)
})
test('教学任务 | 应用新建议保留匹配环节的私有内容，明确列出将不再沿用的内容',()=>{
 const current=F.change(F.make('boppps'),'s1','add')
 const added=current.steps[1]
 added.teacher='自定义环节'
 current.steps[2].student='教师手写的要求'
 current.steps[2].resources=['保留']
 const before=M.copy(current)
 const {result,matched,removed}=F.compare(current,F.make('boppps',{rounds:4}))
 assert.equal(matched,5)
 assert.deepEqual(removed,[added])
 assert.equal(result.steps[1].student,'教师手写的要求')
 assert.deepEqual(result.steps[1].resources,['保留'])
 assert.deepEqual(current,before)
 assert.deepEqual(F.parse(result),result)
 assert.equal(F.compare(current,F.make('problem')).removed.length,6)
})
test('教学任务 | 新建、复制、切换和保存都受当前课次与教师身份约束',()=>{
 const t=session(),id=t.view().planId
 t.call('draft',{memo:'私密备注'})
 t.call('newLesson',{title:'另一次课',method:'project',minutes:45})
 const a=t.view()
 assert.equal(a.draft.minutes,45)
 assert.equal(a.draft.lessonFlow.method,'project')
 assert.equal(a.draft.task,'')
 assert.deepEqual(a.draft.flow,a.draft.lessonFlow.steps.map(F.label))
 assert.throws(()=>t.call('draft',{planId:id,lessonFlow:F.make('task')}),/切换/)
 assert.throws(()=>t.call('draft',{planId:a.planId,lessonFlow:F.make('task'),flow:'旧流程'}),/一份/)
 assert.throws(()=>t.call('draft',{planId:a.planId,lessonFlow:F.make('task')},'li'),/教师/)
 t.call('switchLesson',{id})
 assert.equal(t.view().draft.memo,'私密备注')
 t.call('newLesson',{title:'副本',copy:true,minutes:45,method:'case'})
 assert.equal(t.view().draft.memo,'')
 assert.equal(t.view().draft.lessonFlow.method,'boppps')
 assert.equal(t.view().draft.minutes,90)
 assert.equal(t.view().plans.filter(p=>p.id===id).length,1)
})
test('教学任务 | 重复标签、非法时长、损坏数据和无权限的资料不能写入草稿',()=>{
 const t=session(),before=M.copy(t.view().draft)
 for(const bad of [{id:'s1'},{id:'a"><b>'},{code:' bop1 '},{code:''},{title:' '},{minutes:''},
  {minutes:2.1},{minutes:-1},{minutes:2001},{teacher:'微'.repeat(801)},{resources:['no-such-file']} ]){
  const doc=F.make('boppps')
  Object.assign(doc.steps[1],bad)
  assert.throws(()=>t.save(doc))
 }
 for(const value of ['{',null,{},[],{steps:[]},{method:'custom',steps:[]}])assert.throws(()=>F.parse(value))
 assert.deepEqual(t.view().draft,before)
 const doc=F.make('boppps')
 doc.steps[0].resources=['sample-0','sample-0'];t.save(doc)
 assert.deepEqual(t.view().draft.lessonFlow.steps[0].resources,['sample-0'])
 assert.deepEqual(t.view().draft.resourceIds,[])
 t.raw().resources.find(r=>r.id==='sample-0').revoked=true
 doc.steps[0].teacher='已撤权引用不阻塞其他编辑'
 t.save(doc)
 doc.steps[1].resources=['sample-0'];assert.throws(()=>t.save(doc),/失效/)
})
test('教学任务 | 发布、课堂与草稿相互隔离，学生与大屏只能看到当前环节的显式公开提示',()=>{
 const t=session(),doc=F.make('boppps')
 const secret='教师的独立私有指导'
 Object.assign(doc.steps[1],{teacher:secret,student:secret,why:secret,outcome:secret,feedback:secret,resources:['sample-0'],display:'画出本次对话的轴线'})
 doc.steps[2].display='第二轮提示'
 t.save(doc)
 const {releaseId}=t.call('publish')
 assert.doesNotMatch(JSON.stringify(t.view().releases),/教师的独立私有指导/)
 assert.equal(t.view().releases[0].resources.length,0)
 doc.steps[1].teacher='新版教师稿';doc.steps[1].display='新版提示'
 t.save(doc)
 t.call('start',{id:releaseId})
 assert.equal(t.view('screen').board.stagePrompt,'')
 t.call('control',{kind:'step',value:1})
 assert.equal(t.view().teachingStage.teacher,secret)
 for(const actor of ['li','lin','screen']){
  const data=t.view(actor)
  assert.equal(data.board.stagePrompt,'画出本次对话的轴线')
  assert.equal(data.board.stage,F.label(doc.steps[1]))
  assert.doesNotMatch(JSON.stringify(data),/教师的独立私有指导|第二轮提示|新版提示|新版教师稿|lessonGuides/)
 }
 t.call('switchLesson',{id:'sample-plan-1'})
 assert.equal(t.view().teachingStage.teacher,secret)
 assert.equal(t.view().draft.lessonFlow.method,'case')
 t.call('control',{kind:'step',value:2})
 assert.equal(t.view('li').board.stagePrompt,'第二轮提示')
 t.call('end');assert.equal(t.view('screen').board,null)
})

test('教学任务 | 追加空班及另存为课次复用冻结的版本，不能引用后来修改的备课',()=>{
 const t=session(),doc=F.make('case')
 doc.steps[0].teacher='版本一教师稿';doc.steps[0].display='第一版公开提示'
 t.save(doc)
 const {releaseId}=t.call('publish')
 const {classId}=t.call('class',{name:'空班',term:'春季',hours:64})
 doc.steps[0].teacher='版本二教师稿';doc.steps[0].display='后来公开提示'
 t.save(doc)
 const extra=t.call('extendPublish',{targets:[classId],releaseId})
 assert.equal(t.raw().lessonGuides[extra.releaseId].steps[0].teacher,'版本一教师稿')
 assert.equal(t.view().releases[1].body.lessonFlow.steps[0].display,'第一版公开提示')
 assert.equal(t.view().releases[1].planId,t.view().planId)
 t.call('importLesson',{id:extra.releaseId})
 assert.equal(t.view().draft.lessonFlow.steps[0].teacher,'版本一教师稿')
 assert.notEqual(t.view().planId,t.view().releases[1].planId)
})
test('教学任务 | 课程设计转入的教师指导只在流程对应时继承，第一次发布就有教师提示',()=>{
 const t=session(M.init()),d=t.raw().draft
 d.flow=['情境 · 10 分钟','实操 · 80 分钟']
 const origin={flow:[{title:'情境',minutes:10,kind:'情境导入',teacher:'单元教师提示',student:'发言',why:'导入',resource:''},
  {title:'实操',minutes:80,kind:'小组实践',teacher:'示范',student:'练习',why:'尝试',resource:''}]}
 t.raw().unitOrigins={[t.view().planId]:origin}
 const doc=F.fromDraft(d,origin)
 assert.equal(doc.steps[0].teacher,'单元教师提示')
 assert.equal(doc.steps[1].minutes,80)
 assert.equal(F.fromDraft({...d,flow:['观察','制作']},origin).steps[0].teacher,'')
 const {releaseId}=t.call('publish');t.call('start',{id:releaseId})
 assert.equal(t.view().teachingStage.teacher,'单元教师提示')
 assert.doesNotMatch(JSON.stringify(t.view('li')),/单元教师提示/)
 assert.doesNotMatch(JSON.stringify(t.view().releases),/单元教师提示/)
 t.call('newLesson',{title:'单元副本',copy:true})
 assert.equal(t.view().draft.lessonFlow.steps[0].teacher,'单元教师提示')
})
test('教学任务 | 旧版逐行流程仍可打开，融合备课不会静默丢弃已填的环节内容',()=>{
 const t=session(M.init())
 t.call('draft',{flow:'导入\n目标\n前测\n参与式学习\n后测\n总结'})
 const draft=t.view().draft,doc=F.fromDraft(draft)
 assert.deepEqual(codes(doc),['B','O','P1','P2','P3','S'])
 doc.steps[1].teacher='保护这条指导'
 t.save(doc)
 assert.throws(()=>t.call('draft',{flow:'自定义\n演示'}),/保留当前流程/)
 const changed=F.syncLegacy(t.view().draft,['目标','示范'])
 assert.equal(changed.steps[0].teacher,'保护这条指导')
 assert.equal(F.minutesUsed(changed),90)
})
test('教学任务 | 本机模型不能改变标签、公开提示、资料授权或读取教师笔记',()=>{
 const skeleton=F.make('boppps',{rounds:3})
 skeleton.steps[0].resources=['不外发引用']
 skeleton.steps[0].display='原公开提示'
 skeleton.steps[0].teacher='教师备课私密注释'
 const prompt=F.prompt(skeleton,{task:'本课公开任务',memo:'不外发私密笔记',students:['学生姓名'],minutes:90})
 assert.match(prompt,/本课公开任务/)
 assert.doesNotMatch(prompt,/学生姓名|教师备课私密注释|原公开提示|不外发/)
 const result={steps:skeleton.steps.map(s=>({...s,teacher:'模型建议',resources:['错误引用'],display:'强行公开',minutes:20}))}
 const confirmed=F.modelResult(skeleton,JSON.stringify(result))
 assert.equal(confirmed.steps[0].teacher,'模型建议')
 assert.equal(confirmed.steps[0].display,'原公开提示')
 assert.deepEqual(confirmed.steps[0].resources,['不外发引用'])
 assert.equal(F.minutesUsed(confirmed),90)
 for(const change of [{title:'<b>标题</b>'},{minutes:0},{code:'变造标签'},{student:''},{teacher:'长'.repeat(801)}]){
  const altered=M.copy(result);Object.assign(altered.steps[1],change)
  assert.throws(()=>F.modelResult(skeleton,JSON.stringify(altered)))
 }
 assert.throws(()=>F.modelResult(skeleton,'{"steps":[]}'))
 assert.throws(()=>F.modelResult(skeleton,'invalid'))
})

test('教学任务 | 切换方块不挤占修改历史，其他课次的历史不能覆盖当前内容',()=>{
 const t=session(),initial=t.view().planId
 t.call('draft',{task:'当前课次新任务'})
 const record=t.view().changes.at(-1)
 for(let i=0;i<26;i++)t.call('switchLesson',{id:i%2?initial:'sample-plan-1'})
 assert.equal(t.view().changes.length,1)
 t.call('switchLesson',{id:'sample-plan-4'})
 const other=M.copy(t.view().draft)
 assert.throws(()=>t.call('restoreDraft',{at:record.at,offset:0,planId:t.view().planId}),/对应的教学任务/)
 assert.deepEqual(t.view().draft,other)
 t.call('restoreDraft',{at:record.at,offset:0})
 assert.equal(t.view().planId,initial)
 assert.equal(t.view().draft.task,record.body.task)
 t.call('switchLesson',{id:'sample-plan-4'})
 assert.deepEqual(t.view().draft,other)
})
test('教学任务 | 旧课次缺失的资料与备注不从上一个方块继承，融合备课保留带顿号的标题',()=>{
 const t=session(),d=t.view().draft
 t.call('draft',{flow:d.flow.join('\n')})
 assert.deepEqual(t.view().draft.flow,d.flow)
 assert.equal(t.view().draft.flow.length,5)
 const body=t.raw().plans[0].body,id=t.raw().plans[0].id
 for(const key of ['lessonFlow','memo','clips','resourceIds'])delete body[key]
 t.raw().draft.memo='不应出现在其他课次'
 t.raw().draft.resourceIds=['sample-0']
 t.raw().draft.clips=[{sourceId:'sample-0'}]
 t.call('switchLesson',{id})
 assert.deepEqual(t.view().draft.clips,[])
 assert.deepEqual(t.view().draft.resourceIds,[])
 assert.equal(t.view().draft.memo,'')
 assert.equal(t.view().draft.lessonFlow,null)
})
