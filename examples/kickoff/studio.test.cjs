'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model.js');require('./workflow.js')
const P=require('./studio-core.js'),J=require('./studio-jobs.js')
const demo=require('./studio-example.js')
const at='2026-12-26T10:05:00.000Z'
function setup(){
 let s=demo.create(M)
 const c=()=>s.courses[0],b=()=>P.makeBook(c()),ctx={course:'c1',classId:'k1',device:'电脑',roomId:''}
 const op=(user,action,data={},more={})=>{
  const x=M.update(s,user,action,data,{...ctx,...more},at);s=x.state
  if(x.result.roomId&&(!more.classId||more.classId===ctx.classId))ctx.roomId=x.result.roomId
  return x.result
 }
 const t=(action,p,opt)=>op('teacher',action,p,opt)
 const save=book=>t('draft',{planId:c().planId,prepBook:JSON.stringify(book)})
 const change=fn=>{const book=b();fn(book);return save(book)}
 const view=(user='teacher',opt={})=>M.stateFor(s,user,'c1',opt.classId??ctx.classId,opt.roomId??ctx.roomId,opt.at||at)
 const text=(user,opt)=>JSON.stringify(view(user,opt))
 const pub=(targets=['k1'],more={})=>t('publish',{targets,planId:c().planId,...more})
 const start=()=>t('start',{id:pub().releaseId}).roomId
 const delivery=(key,klass='k1')=>c().deliveries.find(x=>x.key===key&&x.classId===klass)
 const open=(key,value=true)=>t('studio.open',{id:delivery(key).id,open:value})
 const submit=(user,key,body='一份本机记录',extras={},meta={})=>op(user,'studio.submit',{id:delivery(key).id,body,...extras},meta)
 return {s:()=>s,c,b,ctx,t,op,save,change,view,text,pub,start,delivery,open,submit}
}
const detail=(b,id)=>P.slot(b,id).cards
test('试用 · 从真实单元转换六环节，转入目标、教师意图和资源位置独立保留',()=>{
 const x=setup(),b=x.b(),origin=x.view().unitOrigin
 assert.equal(origin.id,'u5')
 assert.equal(b.studio.aim,origin.goal)
 assert.deepEqual(P.phases.map(p=>P.time(b,p)),[8,90,15])
 assert.equal(P.used(P.slot(b,'s4')),50)
 assert.deepEqual(P.steps(b,'课中').map(q=>q.minutes),[8,5,7,50,15,5])
 for(const [i,s] of P.steps(b,'课中').entries()){
  for(const key of ['teacher','student','why'])assert.equal(s[key],origin.flow[i][key])
  if(origin.flow[i].resource)assert.ok(s.resources.includes(origin.flow[i].resource))
 }
 x.save(b);assert.deepEqual(x.b(),b)
 x.change(a=>a.lessonFlow.steps[3].teacher='先实拍')
 assert.deepEqual(x.view().unitOrigin,origin)
})
test('试用 · 时段与教学用途正交，并行卡只计最长用时，移回课中不丢引用',()=>{
 const x=setup(),before=x.b()
 x.change(b=>{P.slot(b,'s3').phase='课前';for(const q of detail(b,'s4').slice(0,2))q.parallel='同一时间'})
 const b=x.b()
 assert.equal(P.time(b),83);assert.equal(P.time(b,'课前'),15)
 assert.equal(P.used(P.slot(b,'s4')),42)
 assert.equal(x.c().draft.flow.length,5)
 assert.match(P.inspect(M,x.c(),x.c().classes[0],b,at).tips.join(''),/83/)
 x.save(before);assert.deepEqual(x.b(),before)
})
test('试用 · 待选区和教师卡不下发，学生只能读 A 段，投屏仅显示教师选中的 A、B',()=>{
 const x=setup()
 x.change(b=>{
  b.studio.tray.push(P.defaultCard('自定义','私下备选','未选片段'))
  detail(b,'s1').push(P.defaultCard('教师提醒','私下提示','不要公布',{to:'study'}))
  detail(b,'s4')[0].note='讲解私注'
 })
 x.start()
 const teacher=x.view(),b=teacher.studioActive
 assert.equal(b.studio.tray.length,0)
 const screen=detail(b,'s1').find(q=>q.to==='screen')
 x.t('studio.project',{id:screen.id})
 const a=x.text('li'),cast=x.text('screen')
 assert.match(a,/书店打烊 · A 版/)
 assert.doesNotMatch(a,/00:32|多停两拍|站台上|私下提示|讲解私注|私下备选|教师示范答案|教师备忘|教师提示/)
 assert.match(cast,/00:32/)
 assert.doesNotMatch(cast,/私下提示|讲解私注|私下备选|教师示范答案|教师备忘|林夏|李晨|personal|review|score|members/)
 assert.throws(()=>x.t('studio.project',{id:detail(b,'s1').at(-1).id}),/不可投屏/)
 x.t('revokeResource',{id:'bookstore'})
 assert.doesNotMatch(x.text('li'),/书店打烊 · A 版/)
 assert.equal(x.view('screen').board.card,undefined)
})
test('试用 · 按片段、个人、班级和授权时效拦截，失败整批回退',()=>{
 const x=setup(),a=x.b()
 detail(a,'s1').find(q=>q.to==='screen').to='study';x.save(a)
 assert.throws(()=>x.pub(),/仅允许课堂展示/)
 x.change(b=>detail(b,'s1').find(q=>q.title.includes('两版对照')).to='screen')
 x.t('archive',{id:'logsheet',scope:'class',expiry:'2026-12-29',shelf:'个人知识库'})
 assert.throws(()=>x.pub(['k1','k2']),/授权范围/)
 assert.equal(x.c().releases.length,0);assert.equal(x.c().deliveries,undefined)
 assert.throws(()=>x.pub(['k1'],{due:'2027-01-01'}),/早于/)
 x.t('archive',{id:'logsheet',scope:'people',user_li:true,shelf:'个人知识库'})
 assert.throws(()=>x.pub(),/不能覆盖全班/)
 x.t('archive',{id:'logsheet',scope:'class',expiry:'2026-12-27',shelf:'个人知识库'})
 x.pub()
 assert.match(x.text('li'),/三镜场记记录表/)
 assert.doesNotMatch(x.text('li',{at:'2027-01-03T01:00:00.000Z'}),/三镜场记记录表/)
})
test('试用 · 仅引用文字不附带原件，旧版整课散件进入待选区，不能绕过卡片',()=>{
 const x=setup(),asset={id:'asset-exercise123',name:'场记.pdf',size:1234,type:'application/pdf'}
 const {id}=x.t('studio.material',{title:'本机资料',source:'自制样例',content:'一二三四五六七',format:'PDF',purpose:'示范案例',nodeIds:['taking'],asset})
 assert.equal(P.list(x.c().resources,id).status,'inbox')
 x.t('archive',{id,scope:'course',shelf:'个人知识库'})
 x.t('link',{id});assert.ok(x.b().studio.tray.some(q=>q.refs[0].id===id))
 x.pub();assert.doesNotMatch(x.text('li'),/本机资料|一二三|asset-exercise123/)
 x.change(b=>{
  const ref={...P.reference(x.c(),id),start:2,end:5,page:1}
  detail(b,'s4').push(P.defaultCard('文档','看这里','',{refs:[ref]}))
 })
 x.pub()
 assert.match(x.text('li'),/三四五/)
 assert.doesNotMatch(x.text('li'),/一二三|六七|asset-exercise123/)
})

test('试用 · 三个入口同一份收件，重发只回原请求，跨班和另发练习各自独立',()=>{
 const x=setup()
 x.change(b=>detail(b,'s1').push({...P.copy(detail(b,'after')[0]),id:'linkThird'}))
 const targets=['k1','k2'],p={planId:x.c().planId,targets,requestKey:'trial-run-id'}
 const rev=x.s().revision,initial=x.t('publish',p)
 const old=x.s()
 assert.deepEqual(x.t('publish',p,{revision:rev}),initial)
 assert.equal(x.s(),old)
 assert.throws(()=>x.t('publish',{...p,targets:['k1']}),/变更/)
 const a=x.delivery('takes'),b=x.delivery('takes','k2')
 assert.notEqual(a.id,b.id);assert.equal(a.groups[0].lead,'li');assert.equal(b.groups[0].lead,'guest')
 assert.equal(x.view('li').studio.lessons[0].items.flatMap(s=>s.cards).filter(q=>q.delivery===a.id).length,3)
 assert.equal(x.view('li').studio.deliveries.filter(q=>q.id===a.id).length,1)
 x.pub()
 assert.equal(x.delivery('takes').releases.length,2)
 x.change(book=>{
  book.studio.jobs.push({...book.studio.jobs.find(j=>j.id==='takes'),id:'another',graded:false})
  detail(book,'s4').push(P.defaultCard('作业','另发','',{job:'another'}))
 })
 x.pub()
 assert.equal(x.c().deliveries.length,9)
 assert.notEqual(x.delivery('another').id,a.id)
 assert.equal(x.view('guest',{classId:'k2'}).studio.deliveries.length,4)
})
test('试用 · 已发作业规则不可静默覆盖，调班复用原发布，不吃下新草稿',()=>{
 const x=setup(),one=x.pub()
 x.change(b=>{b.lesson='新版草稿';b.studio.jobs.find(t=>t.id==='takes').percent=50})
 assert.throws(()=>x.pub(),/另发练习/)
 x.t('extendPublish',{releaseId:one.releaseId,targets:['k2'],requestKey:'extra-new'})
 assert.equal(x.delivery('takes','k2').job.percent,80)
 assert.equal(x.c().releases[1].body.lesson,'把控镜头时长')
 assert.throws(()=>x.t('extendPublish',{releaseId:one.releaseId,targets:['k2']}),/已收到/)
})
test('试用 · 版本冻结、主控、两班会话与课后持续开放分别生效',()=>{
 const x=setup(),r1=x.start(),v1=x.view().version.id
 x.open('takes')
 x.change(b=>{b.lesson='第二版';detail(b,'s4')[0].text='更新讲法'})
 x.pub(['k1','k2'])
 const second={classId:'k2',roomId:''}
 second.roomId=x.t('start',{id:x.c().releases.at(-1).id},second).roomId
 assert.notEqual(r1,second.roomId)
 assert.equal(x.view().studioActive.lesson,'把控镜头时长')
 assert.equal(x.view().room.release,v1)
 assert.equal(x.view('teacher',second).studioActive.lesson,'第二版')
 assert.ok(!x.view('guest',second).studio.deliveries.some(d=>d.open))
 assert.throws(()=>x.t('studio.open',{id:x.delivery('takes').id,open:false},{device:'手机'}),/主控/)
 assert.throws(()=>x.t('studio.open',{id:x.delivery('takes').id,open:true},second),/找不到/)
 x.t('end')
 assert.ok(!x.view('li').studio.deliveries.some(d=>d.open))
 assert.ok(x.view('teacher',second).room.active)
 x.t('studio.classOpen',{id:x.delivery('takes').id,open:true})
 assert.equal(x.view('li').studio.deliveries.filter(d=>d.open).length,1)
 assert.equal(x.view('guest',second).studio.deliveries.filter(d=>d.open).length,0)
})
test('试用 · 课堂条件放行只在本场有效，不能代替交稿和达标，不在大屏显示受控题面',()=>{
 const x=setup()
 x.change(b=>b.studio.jobs.find(t=>t.id==='transfer').depends='takes')
 x.start();x.open('transfer')
 assert.doesNotMatch(x.text('li'),/站台上/)
 const d=x.delivery('transfer')
 x.t('studio.override',{id:d.id,person:'li',reason:'缺席补测'})
 assert.match(x.text('li'),/站台上/);assert.doesNotMatch(x.text('lin'),/站台上/)
 assert.equal(J.rollup(x.c().deliveries,'li').pass,false)
 assert.equal(x.delivery('takes').versions.length,0)
 assert.throws(()=>x.t('studio.project',{id:detail(x.b(),'s5')[0].id}),/不可投屏/)
 x.t('end')
 x.t('start',{id:x.c().releases[0].id});x.open('transfer')
 assert.doesNotMatch(x.text('li'),/站台上/)
 x.open('takes');x.submit('li','takes')
 assert.match(x.text('lin'),/站台上/)
})
test('试用 · 阻止循环、缺失及个人作业错误锁住小组任务',()=>{
 for(const [first,next,msg] of [['transfer','transfer',/循环/],['transfer','gone',/已移除/],['takes','transfer',/小组共同/]]){
  const x=setup()
  x.change(b=>b.studio.jobs.find(q=>q.id===first).depends=next)
  assert.throws(()=>x.pub(),msg)
  assert.equal(x.c().releases.length,0)
 }
})
test('试用 · 草稿复制重建任务标识，不带私注、学生、交稿或课堂，原稿完整保留',()=>{
 const x=setup()
 x.change(b=>detail(b,'s4')[0].note='仅本课提醒')
 x.start();x.open('takes');x.submit('li','takes')
 const prior=x.c().planId
 x.t('newLesson',{title:'下一轮',copy:true})
 const b=x.b()
 assert.ok(!JSON.stringify(b).includes('仅本课提醒'))
 assert.ok(!b.studio.jobs.some(j=>j.id==='takes'))
 assert.equal(detail(b,'after')[0].job,detail(b,'s4').at(-1).job)
 x.pub()
 assert.deepEqual(x.c().deliveries.slice(-4).map(t=>t.versions.length),[0,0,0,0])
 x.t('switchLesson',{id:prior})
 assert.equal(detail(x.b(),'s4')[0].note,'仅本课提醒')
 assert.equal(x.delivery('takes').versions.length,1)
})


test('试用 · 并发交稿按拥有者和上一版核对，相同请求只返回原回执',()=>{
 const x=setup();x.start();x.open('takes');x.open('transfer')
 const id=x.delivery('takes').id
 assert.throws(()=>x.submit('lin','takes'),/组长/)
 x.op('li','studio.delegate',{id,person:'lin'})
 const rev=x.s().revision,one=x.submit('lin','takes','初稿',{requestKey:'form-once'})
 const state=x.s()
 assert.deepEqual(x.submit('lin','takes','初稿',{requestKey:'form-once'},{revision:rev}),one)
 assert.equal(x.s(),state)
 assert.throws(()=>x.submit('lin','takes','修改初稿',{requestKey:'form-once'}),/内容已变/)
 assert.throws(()=>x.submit('li','takes','同组另一窗口',{},{revision:rev}),/已有新版本/)
 assert.throws(()=>x.submit('li','transfer','未确认'),/独立完成/)
 x.submit('li','transfer','组长的独立回答',{own:true},{revision:rev})
 x.submit('lin','transfer','组员的独立回答',{own:true},{revision:rev})
 assert.equal(x.delivery('transfer').versions.length,2)
 assert.doesNotMatch(x.text('li'),/组员的独立回答/)
 assert.doesNotMatch(x.text('lin'),/组长的独立回答/)
 x.open('transfer',false)
 assert.throws(()=>x.submit('li','transfer','撤回后尝试',{own:true},{revision:rev}),/等待教师/)
})
test('试用 · 作品和个人分别评价，返修须同意，新版待评期间沿用上次已公布值',()=>{
 const x=setup();x.start();x.open('takes');x.open('transfer')
 const id=x.delivery('takes').id
 const {receipt:version}=x.submit('li','takes')
 const summary=(who='li')=>J.rollup(x.c().deliveries,who)
 assert.equal(summary().mean,null)
 const review={id,version,value:'90',part_li:'100',part_lin:'75',verdict:'pass',comment:'修改依据充分。'}
 x.t('studio.review',review)
 assert.equal(summary().items[0].score,92);assert.equal(summary('lin').items[0].score,87)
 assert.equal(summary().pass,false)
 assert.equal(summary().items[1].state,'个人待验证')
 const repair=()=>x.submit('li','takes','更新记录',{previous:version,note:'补充时长'})
 assert.throws(repair,/返修/)
 x.op('li','studio.request',{id,version,reason:'补做'})
 assert.throws(repair,/返修/)
 x.t('studio.decide',{id,version,decision:'approved',comment:'同意复拍一次。'})
 const revision=repair().receipt
 assert.ok(summary().items[0].pending)
 assert.equal(summary().items[0].score,92)
 assert.throws(()=>x.t('studio.review',review),/已经更新/)
 x.t('studio.review',{...review,version:revision,value:'95'})
 const single=x.submit('li','transfer','个人作答',{own:true}).receipt
 x.t('studio.review',{id:x.delivery('transfer').id,version:single,value:'84',comment:'能够解释判断。',verdict:'pass'})
 assert.equal(summary().pass,true)
 assert.equal(summary().mean,90)
 assert.equal(summary('lin').pass,false)
})
test('试用 · 新入班与未入班学生隔离，空班可先发放，加入后单独分组',()=>{
 const x=setup(),classId=x.t('class',{term:'秋季',name:'新班',hours:64}).classId
 const opt={classId,roomId:''}
 x.pub([classId])
 assert.equal(x.view('lin',opt).studio,undefined)
 x.op('teacher','admit',{id:'li'},opt)
 const d=x.delivery('takes',classId)
 x.t('studio.classOpen',{id:d.id,open:true},opt)
 assert.match(x.text('li',opt),/安排分组/)
 x.t('studio.group',{id:d.id,groups:[{lead:'li',members:['li']}]},opt)
 x.op('li','studio.submit',{id:d.id,body:'补交作品'},opt)
 assert.throws(()=>x.op('lin','studio.submit',{id:d.id,body:'未入班'},opt),/不属于/)
 assert.equal(x.view('li',opt).studio.deliveries.find(q=>q.id===d.id).versions.length,1)
})
test('试用 · 图谱引用固定讲解版本，知识点停用即停止展示，原始卡片仍可核对',()=>{
 const x=setup();x.pub()
 const graph=P.copy(x.c().atlas),old=P.list(graph.nodes,'duration').fields.action
 P.list(graph.nodes,'duration').fields.action='新版讲法由教师核定'
 x.t('atlas',{graph})
 assert.ok(x.text('li').includes(old));assert.doesNotMatch(x.text('li'),/新版讲法/)
 const next=P.copy(x.c().atlas);P.list(next.nodes,'duration').use=false
 x.t('atlas',{graph:next})
 assert.ok(!x.text('li').includes(old))
 assert.throws(()=>x.pub(),/尚未选用/)
 assert.ok(JSON.stringify(x.b()).includes(old))
})
test('试用 · 新建空白课次保持六步或自选方法，不带已有提交与作品',()=>{
 const x=setup(),old=x.c().planId
 x.t('newLesson',{title:'空白新课',method:'boppps',minutes:45,rounds:1,grouped:false})
 assert.equal(P.time(x.b()),45);assert.equal(P.steps(x.b()).length,6)
 assert.equal(P.cards(x.b()).length,0);assert.equal(P.jobs(x.b()).length,0)
 assert.throws(()=>x.t('draft',{planId:old,prepBook:x.b()}),/切换/)
 x.t('newLesson',{title:'项目练习',method:'project',minutes:60,grouped:false})
 assert.equal(x.b().lessonFlow.method,'project')
 x.t('switchLesson',{id:old})
 assert.equal(P.time(x.b()),90);assert.equal(P.jobs(x.b()).length,4)
})
test('试用 · 结构不明、重复卡号、空课中与未来版本阻止写回',()=>{
 const x=setup()
 const stored=structuredClone(x.s())
 P.validateStorage(JSON.parse(JSON.stringify(stored)))
 for(const bad of [{...stored,prepSchema:4},{...stored,schema:2},{...stored,courses:[]}]){
  assert.throws(()=>P.validateStorage(bad))
 }
 assert.throws(()=>x.change(b=>detail(b,'s4').push(P.copy(detail(b,'s4')[0]))),/标识重复/)
 assert.throws(()=>x.change(b=>b.studio.slots.forEach(s=>s.phase='课后')),/课中至少/)
 assert.throws(()=>x.change(b=>b.studio.v=2),/无法识别/)
 assert.deepEqual(x.s(),stored)
})
