'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model'),B=require('./blueprint'),I=require('./insights')
const P=require('./studio-core'),A=require('./teach-assist')
const demo=require('./agent/phase-demo.cjs')
function setup(){
 let s=demo.create()
 const course=()=>s.courses[0]
 const read=(user='teacher',classId='k1')=>M.stateFor(s,user,'c1',classId)
 const write=(action,data,user='teacher',classId='k1',context={})=>{
  const next=M.update(s,user,action,data,{course:'c1',classId,roomId:read(user,classId).roomId,...context})
  s=next.state
  return next.result
 }
 const reg=(action,data,user='teacher',classId='k1')=>write('registry.'+action,{scope:classId,confirm:true,...data},user,classId)
 const id=read().campaigns[0].id
 const answer=(user,classId,why)=>{
  const {items,groups}=read().campaigns[0]
  const values=structuredClone(groups.k1.answers.lin.values)
  values[items.find(q=>q.type==='long').id]=why
  return write('form.answer',{id,rev:0,partialRev:0,values},user,classId)
 }
 const fromUnit=(classId='k1')=>{
  const v=read('teacher',classId),src=B.source(v,classId,id),plan=B.start(src)
  const a=plan.rows[3],b=plan.rows[5]
  const adjusted=I.moveHours(B,src,plan,{from:a.id,to:b.id,type:'practice',amount:2,reason:'本班调课原因仅限教师'})
  return write('design.prepare',{scope:classId,rev:0,batch:id,basis:src.basis,plan:adjusted,unit:b.id,confirm:true,structured:true,planId:v.planId},'teacher',classId)
 }
 return {course,read,write,reg,answer,id,fromUnit}
}

test('同名示例按独立修读统计，教务授权不会解锁答卷、课件或其他班名单，转班后关闭原班入口',()=>{
 const {read,reg,answer,id,write,fromUnit}=setup()
 const v=read('teacher','k2'),peers=v.registry.people.filter(p=>p.name==='顾言')
 assert.equal(peers.length,2)
 const [a,b]=peers
 assert.notEqual(a.id,b.id)
 assert.equal(read('admin','k2').registry.people,undefined)
 reg('access',{mode:'read',hours:1},'teacher','k2')
 assert.equal(read('admin','k2').registry.people.length,3)
 assert.equal(read('admin').registry.people,undefined)
 write('apply',{},'guest')
 assert.throws(()=>write('enrollAdmin',{id:'guest'},'admin'),/授权/)
 reg('access',{mode:'read',hours:1})
 assert.throws(()=>write('enrollAdmin',{id:'guest'},'admin'),/授权/)
 reg('access',{mode:'edit',hours:1})
 write('enrollAdmin',{id:'guest'},'admin')
 assert.ok(read('guest').member)
 reg('access',{mode:'none'})
 assert.throws(()=>write('enrollAdmin',{id:'guest'},'admin'),/授权/)
 assert.throws(()=>reg('transition',{kind:'结束修读',reason:'不应生效',id:a.id},'admin','k2'),/授权/)
 answer(a.id,'k2','同名甲的个人陈述')
 assert.equal(I.analyse(read('teacher','k2'),id,'k2').submitted,1)
 for(const u of [b.id,'guest','screen','admin'])assert.doesNotMatch(JSON.stringify(read(u,'k2')),/同名甲的个人陈述/)
 reg('access',{mode:'none'},'teacher','k2')
 assert.equal(read('admin','k2').registry.people,undefined)
 fromUnit('k2')
 write('publish',{targets:['k2'],planId:read().planId},'teacher','k2')
 assert.equal(read(a.id,'k2').assigned.length,1)
 reg('transition',{kind:'转班',reason:'调换实践时间',id:a.id,destination:'k1'},'teacher','k2')
 assert.equal(read(a.id,'k2').member,false)
 assert.equal(read(a.id,'k2').assigned,undefined)
 assert.equal(read(a.id).member,true)
 assert.equal(I.analyse(read('teacher','k2'),id,'k2').submitted,0)
 assert.equal(I.analyse(read(),id,'k1').submitted,1)
 assert.doesNotMatch(JSON.stringify(read(a.id)),/同名甲的个人陈述/)
 assert.throws(()=>answer(a.id,'k2','不能转回旧班提交'))
 assert.ok(read().campaigns[0].groups.k2.answers[a.id])
})

test('16 题联测从提交、调课、单元转入到逐项采用、发布、开放、分组和交稿，版本与班级隔离',()=>{
 const {read,reg,answer,id,write,course,fromUnit}=setup()
 assert.equal(read().campaigns[0].items.filter(q=>q.type!=='section').length,16)
 assert.equal(I.analyse(read(),id,'k1').submitted,1)
 answer('li','k1','本班个人问卷私注')
 assert.equal(I.analyse(read(),id,'k1').submitted,2)
 assert.equal(I.analyse(read('teacher','k2'),id,'k2').submitted,0)
 const {designPlan:planId}=fromUnit()
 const v=read(),origin=v.unitOrigin
 assert.equal(origin.scope,'k1')
 assert.match(origin.basisLabel,/2\/2 人已交/)
 assert.equal(v.draft.minutes,270)
 assert.ok(v.draft.studio)
 const b=P.makeBook(course()),stages=b.lessonFlow.steps,ids=stages.map(t=>t.id)
 const suggestions=A.local(b,stages,'比较两版画面',origin)
 const next=A.apply(b,ids,suggestions.map(x=>({feedback:x.feedback})))
 assert.equal(next.lessonFlow.steps[0].teacher,stages[0].teacher)
 next.lessonFlow.steps[0].teacher='教师阶段提示私注'
 const jobId='jexercise',slot=P.slot(next,ids[3])
 const {minutes,...sheet}=A.taskSheet({title:'分镜判断',task:'请对照两个机位图',product:'标注',evidence:'改动轨迹',criteria:'场面连续',minutes:20,level:2,independent:false})
 next.studio.jobs.push({...sheet,id:jobId,kind:'作业',mode:'solo',open:'teacher',graded:false})
 slot.cards.push(P.defaultCard('作业',sheet.title,'',{job:jobId,minutes,note:'教师卡片私注'}))
 const save=book=>write('draft',{planId,prepBook:JSON.stringify(book)})
 save(next)
 assert.equal(read('li').assigned.length,0)
 assert.throws(()=>write('publish',{targets:['k1','k2'],planId}),/指定班/)
 assert.equal(read().releases.length,0)
 const {releaseId}=write('publish',{targets:['k1'],planId})
 assert.throws(()=>write('extendPublish',{releaseId,targets:['k2']}),/指定班/)
 const recorded=structuredClone(course().releases[0])
 const later=P.makeBook(course())
 later.lesson='待确认新版备课'
 save(later)
 assert.deepEqual(course().releases[0],recorded)
 const d=read('li').studio.deliveries[0]
 assert.equal(d.open,false)
 assert.doesNotMatch(JSON.stringify(read('li')),/对照两个机位图|待确认新版备课/)
 assert.equal(read('guest','k2').studio.lessons.length,0)
 const {roomId}=write('start',{id:releaseId})
 assert.ok(roomId)
 reg('groups',{name:'分镜组',groups:'DEMO-001 DEMO-002'})
 reg('useGroups',{plan:read().registry.groupPlans[0].id})
 assert.ok(read('li').teamInvite)
 assert.equal(read('li').room.groups.length,0)
 for(const user of ['li','lin'])write('groupAccept',{},user)
 assert.deepEqual(read('li').room.groups[0].members,['li','lin'])
 assert.throws(()=>reg('transition',{kind:'结束修读',reason:'进行中',id:'li'}),/正在上课/)
 assert.throws(()=>write('studio.submit',{id:d.id,body:'提交试验'},'li'))
 write('studio.open',{id:d.id,open:true})
 assert.match(read('li').studio.deliveries[0].text,/对照两个机位图/)
 write('studio.submit',{id:d.id,body:'个人机位图稿'},'li')
 assert.equal(read('li').studio.deliveries[0].versions.length,1)
 for(const actor of ['lin','screen','admin']){
  assert.doesNotMatch(JSON.stringify(read(actor)),/本班个人问卷私注|本班调课原因仅限教师|教师阶段提示私注|教师卡片私注|个人机位图稿|待确认新版备课/)
 }
 write('end',{})
 assert.equal(read('li').room.active,false)
})

test('联测入口仅服务独立的虚构班，进度只含计数，个人版与默认开发服务无此路由',async t=>{
 const server=require('./server.cjs')
 assert.throws(()=>server({},demo),/分别/)
 const start=async service=>{
  await new Promise((resolve,reject)=>service.once('error',reject).listen(0,'127.0.0.1',resolve))
  t.after(()=>new Promise(resolve=>service.close(resolve)))
  return 'http://127.0.0.1:'+service.address().port
 }
 const origin=await start(server(null,demo)),regular=await start(server())
 for(const route of ['/phase','/phase/status.js','/phase/progress']){
  assert.equal((await fetch(regular+route)).status,404)
  assert.equal((await fetch(origin+route)).status,200)
 }
 const html=await (await fetch(origin+'/phase')).text()
 const links=[...html.matchAll(/href="([^"]+)"/g)].map(([,u])=>new URL(u.replaceAll('&amp;','&'),origin))
 assert.ok(links.length>=12)
 for(const url of links){
  assert.equal(url.origin,origin)
  assert.equal(url.searchParams.get('shared'),'1')
  const q=url.searchParams,user=q.get('as')
  const context={course:q.get('course'),classId:q.get('classId')}
  const r=await fetch(origin+'/local/view',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({user,context})})
  assert.equal(r.status,200)
  const v=await r.json()
  assert.equal(v.user,user)
  if(M.students.includes(user))assert.ok(v.member)
 }
 assert.deepEqual(await (await fetch(origin+'/phase/progress')).json(),{submitted:1,total:2,design:0,unit:0,releases:0,jobs:0,submissions:0})
 assert.equal((await fetch(origin+'/agent/prep-suggest',{method:'POST'})).status,404)
})
