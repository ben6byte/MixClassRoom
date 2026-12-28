'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const M=require('./model.js');require('./workflow.js')
const A=require('./atlas'),B=require('./atlas-standard'),H=require('./atlas-assistant')
const V=require('./vocational'),W=require('./standard-whole')
const get=A.get
function setup(){
 let state=M.init({vocational:true})
 const ctx={course:'c1',classId:'k1',roomId:''}
 const act=(name,data={},as='teacher',extra={})=>{
  const next=M.update(state,as,name,structuredClone(data),{...ctx,...extra},'2026-12-24T09:00:00Z')
  state=next.state;return next.result
 }
 const view=(as='teacher')=>M.stateFor(state,as,ctx.course,ctx.classId,ctx.roomId)
 const graph=()=>structuredClone(view().atlas||A.seed(view().draft))
 const context=(d=view().draft)=>W.context(d,d.standard)
 const proposal=(g=graph(),c=context())=>B.plan(c,g,view().standards)
 function write(p,sections=p.changes.map(q=>q.index)){
  const c=context()
  act('standard',{rows:W.apply(c.rows,c.body,p.changes,sections),graphRef:{version:p.version,sections,protectedGoals:p.protectedGoals}})
 }
 return {ctx,act,view,graph,context,proposal,write}
}
test('十图 | 两条依据与四类目标汇合为一项能独立核验的课程能力',()=>{
 const s=setup(),g=s.graph(),c=get(g,'course1')
 assert.deepEqual(A.defs.map(d=>d.label),['行业图谱','岗位图谱','职业能力图谱','专业图谱','课程能力图谱','技能图谱','知识图谱','素质图谱','思政图谱','问题图谱'])
 assert.equal(new Set(g.nodes.map(n=>n.id)).size,g.nodes.length)
 assert.deepEqual(A.validate(g),g);assert.deepEqual(A.issues(g),[])
 const p=B.trace(g,c)
 for(const k of ['industry','job','occupation','major',...A.targets,'question'])assert.ok(p[k].length,k)
 assert.deepEqual(p.job.map(n=>n.title),['导演与分镜'])
 assert.match(p.question[0].title,/书屋/)
 assert.ok(A.impact(g,p.job[0]).some(n=>n.id===c.id))
 assert.equal(s.view().atlas,null)
})
test('十图 | 保存单独建版本，未改动标准、课次、现有课堂或学生活动',()=>{
 const s=setup()
 s.act('publish',{targets:['k1']})
 const before=structuredClone(s.view()),g=s.graph()
 g.nodes[0].source='教师研究便笺 ABC123'
 s.act('atlas',{graph:g})
 const after=s.view()
 assert.equal(after.atlas.version,1)
 assert.equal(after.atlasLog.length,1)
 assert.deepEqual(after.draft,before.draft)
 assert.deepEqual(after.standards,before.standards)
 assert.deepEqual(after.releases,before.releases)
 assert.deepEqual(after.history,before.history)
 for(const id of ['li','lin','guest','admin','screen']){
  assert.doesNotMatch(JSON.stringify(s.view(id)),/ABC123|"atlas"|atlasLog|atlasUse/)
  assert.throws(()=>s.act('atlas',{graph:g},id),/仅限教师/)
 }
 s.act('atlas',{graph:s.graph()})
 assert.equal(s.view().atlas.version,1)
 assert.throws(()=>s.act('atlas',{graph:g}),/其他窗口/)
 assert.throws(()=>s.act('atlas',{graph:s.graph()},'teacher',{revision:0}),/数据已更新/)
})
test('十图 | 复制课程不带走原课程私有调研资料，教师可为不同课设置独立图谱',()=>{
 const s=setup(),g=s.graph()
 get(g,'job1').source='岗位访谈内部备忘'
 s.act('atlas',{graph:g})
 Object.assign(s.ctx,s.act('create',{name:'课程二',copyFrom:'c1'}))
 assert.equal(s.view().atlas,null)
 assert.doesNotMatch(JSON.stringify(s.graph()),/岗位访谈内部备忘/)
 s.act('atlas',{graph:s.graph()})
 assert.equal(s.view().atlas.version,1)
 Object.assign(s.ctx,{course:'c1',classId:'k1'})
 assert.equal(get(s.view().atlas,'job1').source,'岗位访谈内部备忘')
})
test('十图 | 不同类型的字段、来源和关联必须有效，草稿允许待核定依据',()=>{
 for(const [change,re] of [
  [g=>g.nodes.push(g.nodes[0]),/重复/],
  [g=>g.nodes[0].title=' ',/节点名称/],
  [g=>g.nodes[0].source='甲'.repeat(241),/长度/],
  [g=>get(g,'course1').fields.hours='-2',/学时/],
  [g=>get(g,'course1').fields.level='虚假选项',/选项/],
  [g=>get(g,'course1').links.push('missing'),/关联/],
  [g=>get(g,'course1').links.push('occupation1'),/重复/],
  [g=>get(g,'skill0').links.push('question1'),/不适用/],
  [g=>g.nodes[0].kind='constructor',/类型/],
  [g=>g.nodes[0].id='" onload="bad',/编号/],
  [g=>g.nodes[0].use='false',/范围/],
  [g=>g.nodes[0].fields.domain=42,/格式/]
 ]){
  const s=setup(),g=s.graph();change(g);assert.throws(()=>s.act('atlas',{graph:g}),re)
  assert.equal(s.view().atlas,null)
 }
 const s=setup(),g=s.graph()
 get(g,'course1').links=[]
 s.act('atlas',{graph:g})
 assert.ok(A.issues(s.graph()).some(x=>x.id==='course1'&&x.text.includes('专业图谱')))
 assert.ok(!B.scope(s.graph()).course.some(n=>n.id==='course1'))
})
test('十图 | 先修关系拒绝环路，保留专业知识论证设课的跨图反馈',()=>{
 const s=setup(),g=s.graph()
 get(g,'knowledge0').links.push('knowledge1')
 get(g,'knowledge2').links.push('knowledge0')
 assert.equal(A.wouldCycle(g,get(g,'knowledge1'),get(g,'knowledge2')),true)
 get(g,'knowledge1').links.push('knowledge2')
 assert.throws(()=>A.validate(g),/前置关系不能成环/)
 get(g,'knowledge1').links.pop()
 get(g,'major1').links.push('knowledge0')
 assert.doesNotThrow(()=>A.validate(g))
 assert.ok(A.impact(g,get(g,'knowledge0')).length<g.nodes.length)
})
test('十图 | 删除清除两端引用，改名、调序不改变已有关系',()=>{
 const s=setup(),g=s.graph()
 get(g,'job1').title='现场编导'
 g.nodes.reverse()
 const changed=A.validate(g)
 assert.equal(A.parents(changed,get(g,'occupation1'),'job')[0].title,'现场编导')
 const next=A.remove(changed,'job1')
 assert.ok(!next.nodes.some(n=>n.links.includes('job1')))
 assert.equal(next.nodes.length+1,g.nodes.length)
 assert.ok(get(next,'course1'))
 assert.doesNotThrow(()=>A.validate(next))
 assert.ok(A.issues(next).some(t=>t.id==='occupation1'&&t.text.includes('岗位')))
 assert.ok(A.changes(changed,next).some(t=>t.kind==='job'&&t.removed===1))
})
test('十图 | 九节生成可选可撤，四类目标共用课程目标字段，标准和发布分离',()=>{
 const s=setup(),g=s.graph(),c=s.context()
 s.act('publish',{targets:['k1']})
 const v1=structuredClone(s.view().releases)
 get(g,'course1').fields.criterion='核对两个不同方向后给出独立解释'
 s.act('atlas',{graph:g})
 const p=s.proposal()
 assert.deepEqual(p.changes.map(r=>r.index),[1,2,3,4,5,6,7,8,9])
 assert.deepEqual(p.selected,p.changes.map(r=>r.index))
 const selected=[4,7],before=s.context()
 const chosen=W.apply(before.rows,before.body,p.changes,selected)
 assert.equal(chosen[3].body,before.rows[3].body)
 for(const i of selected)assert.match(chosen[i].body,/两个不同方向/)
 assert.deepEqual(s.view().draft.standard,c.rows)
 const undo=JSON.parse(before.body)
 assert.deepEqual(undo,c.rows)
 s.write(p,selected)
 const v=s.view()
 assert.deepEqual(v.atlasUse.labels,['课程内容与要求','考核与评价'])
 assert.equal(v.atlasUse.standard,2)
 assert.equal(v.standards.at(-1).graphRef.version,1)
 assert.deepEqual(v.releases,v1)
 assert.deepEqual(M.modulesOf(v.draft).map(m=>m.id),c.rows[4].modules.map(m=>m.id))
 const p2=s.proposal()
 assert.deepEqual(p2.changes.map(r=>r.index),[1,2,3,5,6,8,9])
 s.write(p2)
 const d=s.view().draft
 assert.equal(d.goal,d.standard[3].body)
 const goals=V.readGoals(d.goal)
 assert.equal(goals.length,5)
 for(const [i,k] of A.targets.entries())assert.ok(goals[i+1].includes(get(g,k+'1').title))
 assert.doesNotMatch(d.goal,/折返/)
 assert.match(d.standard[5].body,/折返/)
 assert.match(d.standard[7].body,/进入车站/)
 assert.match(d.standard[9].body,/素材镜像/)
 assert.equal(s.proposal().changes,undefined)
 assert.deepEqual(s.view().releases,v1)
})

test('十图 | 修改任一图谱都影响对应建议，问题不进入第五类目标',()=>{
 const s=setup(),g=s.graph()
 s.act('atlas',{graph:g});s.write(s.proposal())
 const expected={industry:[1],job:[1,2,4],occupation:[2,4,6],major:[1,6],course:[3,4,5,7],skill:[3,4,5],knowledge:[3,4],quality:[3,4,7],value:[3,4,8],question:[5,7,9]}
 for(const [kind,sections] of Object.entries(expected)){
  const next=s.graph()
  const n=A.active(next,kind)[0]
  n.title='标识'+kind
  const p=s.proposal(next)
  assert.deepEqual(p.changes.map(c=>c.index),sections,kind)
  for(const c of p.changes)assert.match(JSON.stringify(c.after),new RegExp('标识'+kind),kind)
 }
 const changed=s.graph()
 get(changed,'job1').fields.task='根据表演节奏安排镜头'
 const p=s.proposal(changed)
 assert.match(p.changes.find(t=>t.index===2).after.body,/表演节奏/)
 assert.match(p.changes.find(t=>t.index===4).after.modules[1].task,/表演节奏/)
})
test('十图 | 一项知识可供多项能力选用，专业全集不自动进入本课',()=>{
 const s=setup(),g=s.graph(),n=get(g,'knowledge1')
 const before=s.proposal()
 const goals=p=>p.changes.find(r=>r.index===3).after.body
 assert.doesNotMatch(goals(before),/景别与画面构成/)
 n.links.push('course3')
 const between=s.proposal(g)
 assert.equal(goals(before),goals(between))
 assert.notEqual(before.changes.find(t=>t.index===4).after.body,between.changes.find(t=>t.index===4).after.body)
 for(const id of ['course1','course3'])assert.ok(B.trace(g,get(g,id)).knowledge.includes(n))
 n.use=false
 assert.ok(!goals(s.proposal(g)).includes(n.title))
 get(g,'foundation').use=true
 assert.match(goals(s.proposal(g)),/景别与画面构成/)
})
test('十图 | 已有自定内容不预选，岗位来源保留，改名调序后仍按原作用定位',()=>{
 const s=setup(),g=s.graph(),d=structuredClone(s.view().draft)
 d.standard[2].body+='\n校企访谈摘要占位'
 d.standard[3].body='自主修订的总体目标'
 d.standard[4].modules[1].task='教师自定任务'
 const teaching=d.standard[5]
 B.rememberRole(teaching);teaching.label='实训组织策略'
 d.standard.reverse()
 s.act('standard',{rows:d.standard})
 const c=s.context(),p=s.proposal(g)
 const index=label=>c.rows.findIndex(r=>r.label===label)
 const choice=label=>p.changes.find(t=>t.index===index(label))
 assert.equal(choice('实训组织策略').after.mapRole,'teaching')
 assert.match(choice('实训组织策略').after.body,/走进书屋/)
 for(const l of ['岗位任务与能力分析','课程目标','课程内容与要求'])assert.ok(!p.selected.includes(index(l)),l)
 assert.match(choice('岗位任务与能力分析').after.body,/校企访谈摘要占位/)
 const dirty=structuredClone(c.rows);dirty[0].body='又有新修改'
 assert.throws(()=>W.apply(dirty,c.body,p.changes,p.selected),/标准已经改动/)
 const removed=c.rows.filter(r=>r.mapRole!=='teaching')
 const after=s.proposal(g,W.context(d,removed))
 assert.match(after.note,/未找到独立的「教学设计与实施」/)
})
test('十图 | 教师只写技能目标时保护该维度，首次与后续都能生成另一维度',()=>{
 const s=setup()
 const original='按不同表演节奏画出两个机位图'
 Object.assign(s.ctx,s.act('create',{name:'短剧视听语言',goal:'技能目标　'+original,hours:32}))
 s.act('atlas',{graph:s.graph()})
 const draft=s.proposal()
 assert.deepEqual(draft.protectedGoals,[1])
 assert.match(draft.note,/保留教师的技能目标/)
 assert.ok(!draft.selected.includes(3))
 s.write(draft)
 const before=V.readGoals(s.view().draft.goal)
 assert.equal(before[1],original)
 assert.ok(before.every(Boolean))
 const revised=s.graph()
 get(revised,'knowledge0').fields.action='额外的知识要求'
 get(revised,'skill1').fields.action='图谱中的技能更新'
 s.act('atlas',{graph:revised})
 const p=s.proposal()
 assert.deepEqual(p.protectedGoals,[1])
 s.write(p)
 const after=V.readGoals(s.view().draft.goal)
 assert.equal(after[1],original)
 assert.match(after[2],/额外的知识要求/)
})
test('十图 | 标准对应过期图谱时拒绝保存，教师草稿与发布均无变化',()=>{
 const s=setup()
 s.act('atlas',{graph:s.graph()})
 const p=s.proposal(),before=structuredClone(s.view().draft)
 const next=s.graph();get(next,'job0').title='策划岗'
 s.act('atlas',{graph:next})
 assert.throws(()=>s.write(p),/图谱已更新/)
 assert.equal(s.view().standards.length,1)
 assert.deepEqual(s.view().draft,before)
 assert.equal(s.view().atlasUse,null)
})
test('十图 | 空白课首次从图谱生成模块，改名保留原编号和备课关联',()=>{
 const s=setup()
 Object.assign(s.ctx,s.act('create',{name:'电商项目实务',major:'数字商务',type:'专业课',hours:32}))
 const g=s.graph()
 s.act('atlas',{graph:g});s.write(s.proposal())
 const before=M.modulesOf(s.view().draft)
 assert.equal(before.length,4)
 s.act('draft',{lessonModule:before[0].id})
 const changed=s.graph()
 get(changed,'course0').fields.module='新模块名称'
 s.act('atlas',{graph:changed})
 const p=s.proposal()
 assert.ok(p.changes.some(t=>t.index===4))
 s.write(p)
 const d=s.view().draft,after=M.modulesOf(d)
 assert.equal(after.length,4)
 assert.equal(after[0].title,'新模块名称')
 assert.equal(M.moduleOf(d).id,before[0].id)
})
test('十图 | 控制长文建议范围，不截断教师原文，不重复同名模块',()=>{
 const s=setup(),g=s.graph()
 const n=get(g,'course0')
 for(let i=0;i<11;i++)g.nodes.push({...structuredClone(n),id:'long'+i,title:'其他责任'+i,fields:{...n.fields,criterion:'判据'.repeat(90)}})
 const p=s.proposal(g)
 assert.match(p.note,/超过 1600 字/)
 assert.ok(!p.changes.some(t=>t.index===7))
 assert.ok(p.changes.some(t=>t.index===2))
 assert.equal(M.modulesOf(s.view().draft).length,4)
})
test('十图 | 图谱助手可检查、提取上下游、修改单个字段和新增节点，旧提议无法改动新稿',async()=>{
 const s=setup(),g=s.graph(),n=get(g,'course1')
 const c={graph:g,kind:n.kind,id:n.id,body:JSON.stringify(g)}
 assert.match(H.audit(g).note,/通过/)
 assert.match(H.direct(c,'这个节点影响什么').note,/总体目标/)
 assert.match(H.describe(g,n).text,/个人成果与证据/)
 const text='能对照两版样片解释人物移动方向'
 const request=await H.reply(c,'把达成判据改为'+text,[],false,new AbortController().signal)
 const turn={before:c.body,reply:request.reply}
 assert.equal(request.provider,'图谱工具')
 const next=H.accept(c,turn,'n1')
 assert.equal(get(next.graph,n.id).fields.criterion,text)
 assert.notEqual(n.fields.criterion,text)
 assert.throws(()=>H.accept({...c,body:JSON.stringify(next.graph)},turn,'n2'),/已修改/)
 const reply=H.direct(c,'在技能图谱新增节点 对照取景')
 const add=H.accept(c,{before:c.body,reply},'newskill')
 assert.deepEqual(get(add.graph,add.id).links,[n.id])
 assert.equal(get(add.graph,add.id).title,'对照取景')
 assert.ok(H.direct(c,'根据图谱生成课程标准').review)
 assert.equal(H.direct(c,'把模块学时改为9999').edit,undefined)
 assert.equal(H.direct(c,'填入达成判据',[{key:'res:1',text:'只读引用'}]),null)
})
test('十图 | 独立单文件、服务端和课程管理、资源中心都提供十图',()=>{
 const read=file=>readFileSync(require.resolve('./'+file),'utf8')
 const nav=require('./teacher-nav.js')
 assert.equal(nav.parent('graph'),'manage')
 assert.equal(nav.label('graph'),'课程图谱')
 assert.ok(nav.libraries.some(item=>item.page==='graph'&&item.name==='课程图谱'))
 assert.doesNotMatch(read('desktop.js')+read('course-ui.js'),/课程与结构/)
 const html=read('index.html')
 for(const f of ['atlas.js','atlas-standard.js','atlas-assistant.js','atlas-ui.js','atlas.css']){
  for(const source of [html,read('server.cjs'),read('members/build.mjs')])assert.ok(source.includes(f),f)
 }
 assert.ok(html.indexOf('atlas.js')<html.indexOf('model.js'))
 assert.match(read('atlas-ui.js'),/K\.authorChat\.shell\('graph'\)/)
 assert.ok(require('./portable.cjs').bundle().includes(read('atlas.css')))
})
