'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const M=require('./model.js')
require('./workflow.js')
const B=require('./blueprint.js'),Files=require('./design-files.js'),Q=require('./questionnaire.js')
const setup=()=>{
 let state=M.init({vocational:true,explore:true}),n=0
 const source=(user='teacher',classId='k1',course='c1')=>M.stateFor(state,user,course,classId,'',now())
 const now=()=>new Date(Date.UTC(2026,4,8,1,++n)).toISOString()
 const doAs=(user,action,p={},classId='k1',course='c1',context={})=>{
  const res=M.update(state,user,action,p,{course,classId,...context},now())
  state=res.state;return res.result
 }
 const t=(action,...args)=>doAs('teacher',action,...args)
 function prepare(scope='k1',batch='',course='c1',classId=scope==='general'?'k1':scope){
  const v=source('teacher',classId,course),src=B.source(v,scope,batch)
  const entry=scope==='general'?v.designs.general:v.designs.current
  const plan=entry?structuredClone(entry.plan):B.start(src)
  const data={scope,rev:entry?.rev||0,plan,batch,basis:src.basis,unit:plan.rows[0].id,planId:v.planId,confirm:true}
  return {src,plan,data,v}
 }
 return {see:source,doAs,t,prepare,raw:()=>state}
}
const newClass=(t,hours=64,more={})=>t('class',{name:'新班',term:'春季',hours,...more}).classId
const survey=(t,targets=['k1'])=>{
 const ai=Q.field('ability','q1','AI 能力')
 const plan={title:'开课调研',intro:'根据课标核对学习起点',allowEdit:true,items:[
  {...ai,required:true},Q.field('long','q2','举例'),{...Q.field('multiple','q3','本学期希望尝试的方式'),options:['同伴互评','先试再讲','个人练习']},
  Q.field('matrix','q4','学习习惯'),Q.field('rank','q5','资源偏好'),Q.field('scale','q6','准备程度')]}
 const draft=t('form.save',{plan}).formId
 const id=t('form.launch',{id:draft,rev:1,targets,confirm:true}).campaignId
 const values={q1:{level:ai.options.at(-1),piece:'学习游戏',name:'自制镜头排序练习',purpose:'练习镜头',demo:'演示原文',change:'修改提示'},q2:'学生姓名和开放陈述',
  q3:['先试再讲','同伴互评'],q4:['选项一','选项二'],q5:['选项二','选项三','选项一'],q6:'4'}
 return {id,values,request:{id,values,rev:0,partialRev:0}}
}
const stringify=JSON.stringify
test('设计 | 无班先做通用设计，转入课次与发布到空班是两次明确操作',()=>{
 const {see,t,prepare}=setup()
 const cid=t('create',{name:'交互叙事',major:'影视',hours:24,vocational:true}).course
 const {src,plan,data}=prepare('general','',cid,'')
 assert.equal(src.title,'课程通用');assert.equal(src.survey,null)
 assert.equal(B.total(plan).hours,24);assert.equal(src.target,see('teacher','',cid).draft.goal)
 t('design.save',data,'',cid)
 assert.equal(see('teacher','',cid).classes.length,0)
 assert.throws(()=>t('design.prepare',{...data,rev:1,confirm:false},'',cid),/确认/)
 t('design.prepare',{...data,rev:1},'',cid)
 const v=see('teacher','',cid)
 assert.equal(v.plans.length,1);assert.equal(v.releases.length,0);assert.equal(v.classes.length,0)
 const published=t('publish',{targets:[M.defaultTarget],planId:v.planId},'',cid)
 const k=see('teacher',published.classId,cid)
 assert.equal(k.klass.members.length,0)
 assert.equal(k.designs.current,null);assert.equal(k.designs.general.rev,2)
})
test('设计 | 教学班采用固定课标，通用设计跟随本体课，课标变更须重新核对',()=>{
 const {see,t,prepare}=setup()
 const before=prepare(),general=prepare('general')
 t('bindStandard',{n:1,targets:['k1']})
 t('draft',{goal:'技能目标　用镜头证明选择\n知识目标　叙事方向\n素质目标　合作\n思政目标　如实署名'})
 const now=prepare('general')
 assert.notEqual(now.src.target,before.src.target)
 assert.equal(now.src.target,see().draft.goal)
 assert.equal(prepare().src.edition,1)
 assert.equal(prepare().src.target,before.src.target)
 assert.throws(()=>t('design.save',general.data),/依据已更新/)
 t('design.save',before.data);t('design.save',now.data)
 assert.equal(see().designs.current.basis.edition,1)
 assert.equal(see().designs.general.basis.edition,2)
})
test('设计 | 当前班、通用版与另一班分别保存，撤销班级选择不提升权限',()=>{
 const {see,t,prepare,doAs}=setup(),cid=newClass(t)
 const a=prepare(),base=prepare('general'),b=prepare(cid)
 a.plan.outline.students='一班私密分析';base.plan.outline.students='通用起点';b.plan.outline.students='二班私密分析'
 t('design.save',a.data);t('design.save',base.data);t('design.save',b.data,cid)
 assert.equal(see().designs.current.plan.outline.students,'一班私密分析')
 assert.equal(see('teacher',cid).designs.current.plan.outline.students,'二班私密分析')
 assert.equal(see('teacher',cid).designs.general.plan.outline.students,'通用起点')
 assert.doesNotMatch(stringify(see().designs),/二班私密/)
 assert.throws(()=>t('design.save',prepare(cid).data),/对应教学班|选定教学班/)
 for(const role of ['li','lin','guest','admin','screen']){
  assert.throws(()=>doAs(role,'design.save',a.data),/教师/)
  assert.throws(()=>doAs(role,'design.prepare',a.data),/教师/)
  assert.throws(()=>B.source(see(role)),/教师/)
  assert.doesNotMatch(stringify(see(role)),/一班私密|二班私密|通用起点|unitOrigin|designs/)
 }
})
test('设计 | 只汇总本班在册已交答卷，区分最高档自评与核实，排除开放题、作品、备注及暂存',()=>{
 const {see,doAs,t,prepare}=setup(),cid=newClass(t)
 doAs('teacher','admit',{id:'li'},cid)
 const {id,request,values}=survey(t,['k1',cid])
 doAs('li','form.answer',request)
 doAs('lin','form.partial',{...request,values:{q2:'仅暂存',q3:['个人练习']}})
 doAs('li','form.answer',{...request,values:{...values,q3:['个人练习']}},cid)
 const first=prepare('k1',id),a=first.src.survey
 assert.deepEqual([a.submitted,a.total,a.reviewed,a.activeAI,a.numbers.at(-1)],[1,2,0,0,1])
 assert.equal(a.items.find(r=>r.kind==='rank').top[0][0],'选项二')
 assert.equal(a.items.filter(r=>r.kind==='matrix').length,2)
 assert.deepEqual(a.items.find(r=>r.kind==='scale').top,[['4',1]])
 assert.doesNotMatch(stringify(first.data),/个人练习|仅暂存|学生姓名和开放陈述|自制镜头排序练习|演示原文|修改提示/)
 assert.match(stringify(prepare(cid,id).src.survey),/个人练习/)
 assert.throws(()=>prepare('general',id),/问卷/)
 const verify={id,rev:1,user:'li',classId:'k1',level:'5',why:'教师私密备注',run:true,explain:true,iterate:true}
 t('form.check',verify)
 assert.throws(()=>t('design.save',first.data),/依据已更新/)
 const second=prepare('k1',id)
 assert.equal(second.src.survey.activeAI,1);assert.equal(second.src.survey.reviewed,1)
 assert.match(B.intro(second.src),/已核实.*1 人/)
 assert.doesNotMatch(stringify(second.data),/教师私密备注/)
 t('design.save',second.data)
 doAs('li','form.answer',{...request,rev:1,values:{q1:{level:'暂不确定'}}})
 assert.equal(prepare('k1',id).src.survey.activeAI,0)
 assert.equal(see().designs.current.basis.survey.activeAI,1)
 assert.throws(()=>t('design.save',{...second.data,rev:1}),/依据已更新/)
})
test('设计 | 同一模块跨周、一周多课次，按稳定编号保留流程，改学时后需重新配平',()=>{
 const {t,see,prepare}=setup(),{plan,src,data}=prepare()
 assert.deepEqual(B.total(plan),{weeks:16,hours:64,theory:16,practice:48})
 assert.equal(plan.rows[0].moduleId,plan.rows[1].moduleId)
 assert.notEqual(plan.rows[0].topic,plan.rows[1].topic)
 assert.equal(B.checks(src,plan).length,0)
 const first=plan.rows[0]
 const u=B.unitFor(src,plan,first)
 u.flow[1].teacher='不能覆盖原文';plan.units[first.id]={flow:u.flow}
 first.hours=3
 const flags=B.checks(src,plan)
 assert.ok(flags.some(x=>x.id===first.id&&x.msg.includes('分钟')))
 assert.throws(()=>t('design.prepare',data),/时长/)
 assert.equal(see().designs.current,null)
 const another={...first,hours:1,theory:0,variant:'补充练习',id:'u80'}
 plan.rows.unshift(another)
 assert.equal(B.total(plan).hours,src.hours)
 assert.equal(B.unitFor(src,plan,first).flow[1].teacher,'不能覆盖原文')
 assert.notEqual(B.unitFor(src,plan,another).flow[1].teacher,'不能覆盖原文')
 const split=B.splitTime(B.minutesOf(plan,first))
 split.forEach((minutes,i)=>u.flow[i].minutes=minutes)
 t('design.prepare',data)
 assert.equal(see().draft.minutes,135)
 assert.equal(see().unitOrigin.flow[1].teacher,'不能覆盖原文')
 assert.match(see().draft.lesson,/第 2 次课/)
 assert.equal(see().draft.lessonModule,first.moduleId)
})
test('设计 | 已保存版本、上一份课次、课堂与发布快照互不覆盖，私密字段不进入备课正文和公开视图',()=>{
 const {see,t,prepare,raw}=setup()
 t('draft',{memo:'上一份课次私密备忘',answer:'上一份课次参考答案'})
 const old=t('publish',{targets:['k1']})
 t('start',{id:old.releaseId})
 const release=structuredClone(see().releases[0]),room=structuredClone(see().room)
 const {data,src,plan,v}=prepare()
 const r=plan.rows[0],u=B.unitFor(src,plan,r)
 u.flow[0].teacher='专用授课提示';u.flow[0].resource='sample-0';u.flow[3].resource='sample-0'
 u.rubric='未公开评分点';u.reflection='未公开反思';u.question='哪一处有变化';u.task='公开练习'
 plan.units[r.id]=u;plan.outline.students='班级分析只给教师'
 const result=t('design.prepare',data)
 const now=see()
 assert.notEqual(result.designPlan,v.planId);assert.equal(result.designPlan,now.planId)
 assert.equal(now.draft.task,'公开练习');assert.deepEqual(now.draft.resourceIds,['sample-0'])
 assert.equal(now.draft.answer,'');assert.equal(now.draft.memo,'')
 assert.equal(now.unitOrigin.rubric,u.rubric);assert.equal(now.plans[0].body.memo,'上一份课次私密备忘')
 assert.deepEqual(now.releases,[release]);assert.deepEqual(now.room,room)
 assert.doesNotMatch(stringify(now.draft),/班级分析只给教师|专用授课提示|未公开/)
 assert.throws(()=>t('design.prepare',data),/被更新/)
 t('switchLesson',{id:v.planId})
 assert.equal(see().draft.memo,'上一份课次私密备忘');assert.equal(see().unitOrigin,null)
 t('switchLesson',{id:now.planId})
 const next=t('publish',{targets:['k1'],planId:now.planId})
 assert.notEqual(next.releaseId,old.releaseId)
 assert.deepEqual(see().room,room)
 assert.doesNotMatch(stringify(raw().courses[0].releases.at(-1)),/班级分析只给教师|专用授课提示|未公开/)
 assert.equal(see('li').latest.prompt,'哪一处有变化')
 assert.equal(see('li').latest.task,'')
 t('end',{},'k1','c1',{roomId:room.id})
 const open=t('start',{id:next.releaseId})
 t('control',{kind:'activity',value:true},'k1','c1',{roomId:open.roomId})
 assert.equal(see('li').version.task,'公开练习')
 assert.equal(see('screen').board.task,'公开练习')
 for(const id of ['screen','admin','li','lin','guest'])assert.doesNotMatch(stringify(see(id)),/班级分析只给教师|专用授课提示|未公开|私密备忘|designs|unitOrigin/)
})
test('设计 | 入库、适用范围、到期和撤回逐次复查，禁止越班和把班级资料带入通用设计',()=>{
 const {see,t,prepare}=setup(),cid=newClass(t)
 const file=t('resource',{title:'自制案例',source:'虚构自制',content:'示例内容'}).id
 const using=(scope='k1')=>{
  const {plan,src,data}=prepare(scope)
  const x=B.unitFor(src,plan,plan.rows[0]).flow;x[0].resource=file
  plan.units.u1={flow:x};return data
 }
 assert.throws(()=>t('design.save',using()),/资料/)
 t('archive',{id:file,scope:'private'})
 assert.throws(()=>t('design.prepare',using()),/资料/)
 t('archive',{id:file,scope:'class',expiry:'2027-01-01'})
 assert.equal(B.usable(M,see().resources.at(-1),prepare().src,see().klass,'2027-02-01T01:00:00.000Z'),false)
 assert.throws(()=>t('design.save',using('general')),/资料/)
 assert.throws(()=>t('design.save',using(cid),cid),/资料/)
 t('design.save',using())
 t('revokeResource',{id:file})
 assert.throws(()=>t('design.prepare',using()),/授权/)
 assert.equal(see().plans.length,0)
})
test('设计 | 严格校验编号、模块、时长、超限、流程与白名单，不接受孤立单元及未知设计字段',()=>{
 const {prepare,t}=setup(),{src,plan,data}=prepare()
 const u=B.unitFor(src,plan,plan.rows[0])
 for(const fn of [
  a=>a.rows[0].id='__proto__',a=>a.rows[0].id='constructor',a=>a.rows[0].moduleId='unknown',
  a=>a.rows[0].week=0,a=>a.rows[0].hours=1.5,a=>a.rows[0].theory=40,a=>a.minutes=0,
  a=>a.rows.push(a.rows[0]),a=>a.units.u404={},a=>a.rows=[],a=>a.outline.method='x'.repeat(2201),
  a=>a.units.u1={flow:[]},a=>a.units.u1={flow:[{...u.flow[0],minutes:0}]},
  a=>a.units.u1={flow:[{...u.flow[0],title:'甲、乙'}]},a=>a.units.u1={flow:Array(13).fill(u.flow[0])},
  a=>a.units.u1={mode:'无效模式'},a=>a.units.u1={goal:2}
 ]){
  const raw=structuredClone(plan);fn(raw)
  assert.throws(()=>B.parsePlan(raw,src))
 }
 assert.throws(()=>t('design.prepare',{...data,planId:'other'}),/草稿已切换/)
 assert.throws(()=>t('design.save',{...data,basis:{...data.basis,hours:3}}),/依据已更新/)
 plan.outline.names='原始名单';plan.rows[0].private='原始名单';plan.units.u1={private:'原始名单'}
 assert.doesNotMatch(stringify(B.parsePlan(plan,src)),/原始名单/)
})
test('设计 | 版本并发防覆盖，最多保留当前与前两版，历史不递归嵌套',()=>{
 const {prepare,t,see}=setup()
 const first=prepare()
 for(let i=1;i<=5;i++){
  const {data}=prepare()
  data.plan.outline.aim='证据 '+i;t('design.save',data)
 }
 assert.throws(()=>t('design.save',first.data),/更新/)
 const current=see().designs.current
 assert.equal(current.rev,5);assert.deepEqual(current.history.map(x=>x.rev),[4,3])
 assert.equal(current.history[1].plan.outline.aim,'证据 3')
 assert.equal(current.history[0].history,undefined)
})
// Read the uncompressed UTF-8 packages emitted by the zero-dependency
// exporter. Verify path safety, payload boundaries and nested document parts.
function unpack(bytes){
 const buf=Buffer.from(bytes),parts={}
 let offset=0
 while(buf.readUInt32LE(offset)===0x04034b50){
  assert.equal(buf.readUInt16LE(offset+8),0)
  const size=buf.readUInt32LE(offset+18),len=buf.readUInt16LE(offset+26)
  const name=buf.subarray(offset+30,offset+30+len).toString('utf8')
  assert.ok(!name.startsWith('/')&&!name.includes('..')&&!Object.hasOwn(parts,name))
  offset+=30+len+buf.readUInt16LE(offset+28)
  parts[name]=buf.subarray(offset,offset+size);offset+=size
 }
 assert.equal(buf.readUInt32LE(offset),0x02014b50)
 return parts
}
test('设计 | 单元目录、两种授课计划、九项整体设计、逐课十一项 Word 文件均可解析，不包含私有原始对象',()=>{
 const {t,prepare,doAs}=setup(),{id,request}=survey(t)
 doAs('li','form.answer',request)
 const {plan,src}=prepare('k1',id),r=plan.rows[0]
 plan.outline.overview='完整 & <可编辑> 的内容'
 r.topic='../../桌面/案例<纸>';r.task='=SUM(A1:A2)';r.civic='真实署名'
 const u=B.unitFor(src,plan,r)
 u.flow[0].resource='sample-0'
 plan.units[r.id]=u
 const report=Files.make(src,plan,'all',{resources:[{id:'sample-0',title:'分镜参考',content:'不可导出全文'}]})
 const parts=unpack(report.bytes)
 assert.equal(Object.keys(parts).length,4+plan.rows.length)
 assert.equal(Files.outline(src,plan).length,9)
 assert.equal(Files.unit(src,plan,r,[]).length,11)
 assert.doesNotMatch(Buffer.from(report.bytes).toString(),/演示原文|自制镜头排序练习|学生姓名和开放陈述|不可导出全文|sample-0/)
 const intro=unpack(parts['01-课程整体设计.docx'])['word/document.xml'].toString()
 assert.match(intro,/完整 &amp; &lt;可编辑&gt;/);assert.match(intro,/技能目标/)
 const schedule=unpack(parts['02-授课计划.docx'])['word/document.xml'].toString()
 assert.match(schedule,/w:orient="landscape"/);assert.match(schedule,/真实署名/)
 const excel=unpack(parts['02-授课计划.xlsx'])
 assert.match(excel['xl/workbook.xml'].toString(),/周次授课计划/)
 const cells=excel['xl/worksheets/sheet2.xml'].toString()
 assert.match(cells,/思政要素/);assert.match(cells,/t="inlineStr"><is><t xml:space="preserve">=SUM\(A1:A2\)/)
 assert.doesNotMatch(cells,/<f>/)
 const key=Object.keys(parts).find(k=>k.startsWith('03-课程单元设计/001-'))
 const unit=unpack(parts[key])['word/document.xml'].toString()
 assert.match(unit,/教师活动/);assert.match(unit,/分镜参考/);assert.match(unit,/教学检查/)
 assert.throws(()=>Files.make(src,plan,'unit',{unit:'u404'}),/选择/)
})
test('学习首页 | 默认按最近学习排序，两条进度独立，旧版置顶兼容，个人内容不出现在教师或其他学生端',()=>{
 const {see,doAs,raw}=setup()
 const old=raw().personal.li
 old.pin='course';delete old.lastLane
 assert.equal(see('li').personal.pin,'')
 doAs('li','self',{title:'仅本人学习计划',steps:'观察\n练习'})
 const id=see('li').personal.lastSelf
 const p={id,version:1,index:1,position:78,method:'阅读',rating:'已掌握',practice:'私人过程',material:'私有资料'}
 doAs('li','selfProgress',p)
 assert.equal(see('li').personal.lastLane,'personal')
 assert.equal(see('li').personal.self[0].entries[1].position,78)
 doAs('li','pin',{value:'personal'})
 doAs('li','progress',{mode:'文字',progress:26,text:'个人草稿'})
 assert.equal(see('li').personal.lastLane,'course')
 assert.equal(see('li').personal.pin,'personal')
 doAs('li','pin',{value:''})
 assert.equal(see('li').personal.pin,'')
 doAs('li','pin',{value:'course'})
 doAs('li','completeStep',{id,index:0})
 assert.equal(see('li').personal.lastLane,'personal')
 assert.equal(see('li').personal.pin,'course')
 assert.equal(see('li').personal.progress,26)
 assert.throws(()=>doAs('li','pin',{value:'other'}))
 assert.throws(()=>doAs('teacher','pin',{value:'course'}),/学生/)
 for(const user of ['lin','teacher','guest','admin','screen'])assert.doesNotMatch(stringify(see(user)),/私人过程|仅本人学习计划|私有资料|个人草稿/)
})
test('设计 | 单文件与两种联测的运行清单一致，先装载问卷与设计再初始化数据模型',()=>{
 const {readFileSync}=require('node:fs')
 const read=f=>readFileSync(require.resolve('./'+f),'utf8')
 const html=read('index.html')
 assert.ok(html.indexOf('questionnaire.js')<html.indexOf('blueprint.js'))
 assert.ok(html.indexOf('blueprint.js')<html.indexOf('model.js'))
 assert.ok(html.indexOf('forms-ui.js')<html.indexOf('design-ui.js'))
 for(const f of ['blueprint.js','design-ui.js','design-files.js','design.css','insights.js','insights-ui.js','studio-core.js','studio-jobs.js','teach-assist.js','registrar.js','roster-ui.js']){
  for(const source of [html,read('server.cjs'),read('members/build.mjs')])assert.ok(source.includes(f))
  assert.ok(require('./portable.cjs').bundle().includes(read(f)))
 }
 assert.match(read('members/pilot/build.mjs'),/'questionnaire.js','insights.js','blueprint.js','registrar.js','studio-core.js','studio-jobs.js','model.js'/)
})
test('设计 | 真实周学时、末周余数和短模块，完整示例仅匹配原项目，教师二次创作优先',()=>{
 const {t,prepare,see}=setup()
 const a=prepare()
 assert.equal(new Set(a.plan.rows.map(r=>r.outcome)).size,16)
 assert.match(a.plan.rows[9].topic,/AI/)
 const orig=structuredClone(a.src)
 orig.modules[0].task='先完成用户访谈，再做动机分析'
 const adapted=B.start(orig)
 assert.match(adapted.rows[0].task,/用户访谈/)
 assert.doesNotMatch(adapted.rows[0].task,/校园故事/)
 const cid=newClass(t,10,{weeks:3,perWeek:4})
 const short=prepare(cid)
 assert.deepEqual(short.plan.rows.map(r=>r.hours),[4,4,2])
 assert.equal(B.total(short.plan).theory,3)
 assert.ok(B.checks(short.src,short.plan).some(x=>x.msg.includes('没有关联')))
 const uneven=structuredClone(a.src)
 uneven.modules.forEach((m,i)=>m.hours=i===0?61:1)
 assert.equal(new Set(B.schedule(uneven).map(x=>x.moduleId)).size,4)
 for(const hours of [1,7,17,32,56,63,66,120,321,1999,2000]){
  const src={...a.src,hours,weeks:Math.min(80,Math.ceil(hours/4))}
  const p=B.parsePlan(B.start(src),src)
  assert.equal(B.total(p).hours,hours)
  for(const r of p.rows){
   const f=B.unitFor(src,p,r).flow
   assert.equal(f.reduce((n,s)=>n+s.minutes,0),B.minutesOf(p,r))
   assert.ok(f.every(s=>s.minutes>=1&&Number.isInteger(s.minutes)))
  }
 }
 assert.equal(see().draft.hours,64)
})
test('设计 | 学习模式和习惯产生可选的教师建议，未核实的最高档不触发开发挑战，学生任务保持不变',()=>{
 const {t,doAs,prepare,see}=setup()
 const draft=Q.starter(see().draft)
 const {formId}=t('form.save',{plan:draft})
 const id=t('form.launch',{id:formId,rev:1,confirm:true,targets:['k1']}).campaignId
 const values={}
 for(const f of draft.items){
  if(f.type==='ability')values[f.id]={level:f.options[1]}
  if(f.type==='multiple')values[f.id]=['教师示范']
  if(f.type==='matrix')values[f.id]=f.rows.map(()=>'暂时没有')
 }
 doAs('li','form.answer',{id,values,rev:0,partialRev:0})
 const {plan,src,data}=prepare('k1',id),r=plan.rows[1]
 const tips=B.guidance(src,r)
 assert.deepEqual(tips.map(x=>x.key),['support','feedback','practice','adjustment'])
 assert.match(tips[2].body,/教师示范/)
 assert.match(tips.at(-1).reason,/未交/)
 const lesson=B.toLesson(src,plan,r.id)
 plan.units[r.id]=Object.fromEntries(tips.map(x=>[x.key,x.body]))
 assert.deepEqual(B.toLesson(src,plan,r.id),lesson)
 t('design.prepare',{...data,unit:r.id})
 assert.equal(see().unitOrigin.adjustment,tips.at(-1).body)
 assert.doesNotMatch(stringify(see().draft),/允许学生自行选择支持或挑战任务/)
 assert.deepEqual(B.guidance(prepare('general').src,r),[])
})
test('设计 | 重新排课或复制计划不复用旧单元关联，切换课次和恢复不同课次的草稿要分开',()=>{
 const {t,prepare,see}=setup()
 t('draft',{lesson:'旧课堂草稿'})
 const {plan,data}=prepare()
 plan.units.u2={goal:'已有单元目标'}
 t('design.prepare',{...data,unit:'u2'})
 let n=0
 const next=B.detached(plan,()=>'ufresh'+(++n))
 assert.equal(plan.rows[1].id,'u2')
 assert.equal(next.units.ufresh2.goal,'已有单元目标')
 assert.equal(next.units.u2,undefined)
 assert.throws(()=>B.detached(plan,()=>'u1'),/编号/)
 t('design.save',{...prepare().data,plan:next})
 assert.equal(see().unitOrigin.id,'u2')
 assert.ok(!see().designs.current.plan.rows.some(r=>r.id===see().unitOrigin.id))
 const old=see().changes.at(-1)
 t('restoreDraft',{offset:0,at:old.at})
 assert.equal(see().unitOrigin,null)
})
