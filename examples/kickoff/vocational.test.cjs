'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const M=require('./model.js');require('./workflow.js')
const V=require('./vocational.js'),F=require('./course-flow.js'),C=require('./standard-chat.js'),W=require('./standard-whole.js')
const files=require('./standard-files.js'),standard=require('./standards.js')
const sample=()=>V.create(M.seedDraft())
function course(){
 let state=M.init({vocational:true})
 const ctx={course:'c1',classId:'k1',roomId:''}
 const act=(a,p={},role='teacher')=>{
  const response=M.update(state,role,a,p,ctx,'2026-12-24T09:00:00Z')
  state=response.state
  return response.result
 }
 const view=(role='teacher')=>M.stateFor(state,role,ctx.course,ctx.classId,ctx.roomId)
 return {ctx,act,view,current:()=>state.courses.find(c=>c.id===ctx.course)}
}
function apply(c,reply,chosen=reply.changes.map(e=>e.index)){
 return W.apply(c.rows,c.body,reply.changes,chosen)
}
test('课程标准和备课导航互相独立，全文页保留常驻助手，建课入口留给建课流程',()=>{
 for(const wide of [true,false]){
  const K={handlers:{},after:{},enhance:{},desktop:{enabled:()=>wide,named:(label,a)=>'<button data-a="'+a+'">'+label+'</button>'},editor:{whole:()=>true},authorChat:{shell:()=>'<div id="authorChat"></div>'}}
  vm.runInNewContext(fs.readFileSync(require.resolve('./course-ui.js'),'utf8'),{Kickoff:K})
  const ui=K.courseUI
  const std=ui.tabs('structure'),prep=ui.tabs('prep')
  assert.match(std,/分节编辑.*完整课程标准.*教学班/)
  assert.match(std,/data-standard-view="full" aria-current="page"/)
  assert.match(prep,/课程标准.*课次备课.*教学班/)
  assert.doesNotMatch(std+prep,/新建课程|标准与备课|去备课/)
  assert.match(ui.tabs('newCourse'),/新建课程/)
  const html=ui.render('structure','正文','','','')
  assert.match(wide?html.assist:html,/authorChat/)
 }
})
test('新建课默认参考稿有 11 节、岗位矩阵、四类目标和可编辑模块；没有同步创建教学班',()=>{
 const s=course()
 Object.assign(s.ctx,s.act('create',{name:'镜头设计',major:'AI微短剧创作',type:'微专业',vocational:true,goal:'技能目标　教师指定目标',intro:'观察校园。',hours:64,credits:'4'}))
 const {draft:d,classes,releases,standards}=s.view()
 assert.equal(classes.length+releases.length,0);assert.equal(standards.length,1)
 assert.equal(d.standard.length,11);assert(d.standard.every(F.filled))
 assert.deepEqual(W.locate(d.standard),{jobs:2,goals:3,modules:4,assessment:7})
 assert.equal(V.readJobs(d.standard[2].body).rows.length,4)
 assert.deepEqual(V.readGoals(d.goal).slice(1),['教师指定目标',...V.desired(d).slice(1)])
 assert.equal(d.goal,d.standard[3].body)
 assert.deepEqual(M.modulesOf(d).map(m=>m.hours),[12,16,20,16])
 assert.equal(V.readInfo(d.standard[0].body).other,'观察校园。')
 assert.match(d.standard[0].body,/学分　4/)
 assert(!M.seedDraft().standard[0].body)
})
test('旧目标、超长原目标、空白课及复制课不会被参考样例覆盖',()=>{
 const d=M.seedDraft();d.goal='教师原文\n第二行'
 assert.equal(V.readGoals(V.create(d).goal)[0],d.goal)
 d.goal='文'.repeat(1600)
 assert.equal(V.create(d).goal,d.goal)
 const s=course()
 Object.assign(s.ctx,s.act('create',{name:'从空白起步',goal:'原判断'}))
 assert.equal(F.needs(s.view().draft.standard).body.length,10)
 Object.assign(s.ctx,s.act('create',{name:'沿用教师旧稿',copyFrom:s.ctx.course,vocational:true}))
 assert.equal(s.view().draft.goal,'原判断')
 assert.equal(F.needs(s.view().draft.standard).body.length,10)
 assert.doesNotMatch(V.create({...M.seedDraft('零售实务'),major:'商贸'}).goal,/成片|分镜/)
})
test('岗位、目标与基本信息均能无损往返，手写依据独立于岗位表',()=>{
 const d=sample()
 const a=V.readJobs(d.standard[2].body)
 a.rows.push(['场记','标记场次','校验连续性','场记单'])
 assert.deepEqual(V.readJobs(V.writeJobs(a.rows,'实训访谈\n待教师核对')),{rows:a.rows,extra:'实训访谈\n待教师核对'})
 const goals=['保留原文','技能一\n技能二','知识','素质','思政']
 assert.deepEqual(V.readGoals(V.writeGoals(goals)),goals)
 assert.deepEqual(V.readGoals('技能目标：剪辑\n思政目标: 署名'),['','剪辑','','','署名'])
 const info=V.readInfo(d.standard[0].body)
 assert.equal(V.writeInfo(info.rows,info.other),d.standard[0].body)
 for(let n=1;n<=16;n++)for(let h=n;h<160;h++){
  const result=V.distribute(Array(n).fill({}),h)
  assert.equal(result.reduce((a,b)=>a+b,0),h)
  assert(result.every(x=>Number.isInteger(x)&&x>0))
 }
})
test('全文修改可以选择部分小节；拒绝空选、重复与过期建议，原文可恢复',()=>{
 const d=sample(),c=W.context(d,d.standard),p=W.make(c,'把全文的「成片」改为「最终作品」')
 assert.deepEqual(p.changes.map(e=>e.index),[2,3,4,7])
 const next=apply(c,p,[3,4])
 assert.match(next[3].body,/最终作品/)
 assert.match(next[4].modules[3].title,/最终作品/)
 assert.deepEqual(next[7],d.standard[7]);assert.deepEqual(next[2],d.standard[2])
 assert.equal(c.body,JSON.stringify(d.standard))
 assert.throws(()=>apply(c,p,[]),/至少选择/)
 assert.throws(()=>apply(c,p,[3,3]),/小节已变化/)
 assert.throws(()=>W.apply(next,c.body,p.changes,[2]),/已经改动/)
 assert.throws(()=>W.apply([...c.rows].reverse(),c.body,p.changes,[2]),/已经改动/)
 assert.deepEqual(JSON.parse(c.body),d.standard)
})
test('当前任务修改可联动目标、作品证据和课程定位，保留已有模块名、方法、次序与标识',()=>{
 const d=sample(),rows=d.standard,job=V.readJobs(rows[2].body)
 const modules=rows[4].modules.reverse()
 modules[0].title='教师指定课题';modules[0].mode='项目实践';modules[0].hours=14;modules[1].hours=22
 rows[4].body='原有课程实施要求'
 job.rows[0][0]='策划师';job.rows[0][3]='策划依据手册'
 rows[2].body=V.writeJobs(job.rows,'虚构资料')
 const c=W.context(d,rows)
 assert(W.verify(c).some(q=>q.includes('尚未关联')))
 const next=apply(c,W.make(c,'根据岗位分析联动修订目标和模块'))
 assert.match(next[1].body,/策划师/);assert.match(next[3].body,/策划依据手册/)
 assert.match(next[4].body,/原有课程实施要求/);assert.match(next[7].body,/策划依据手册/)
 const signature=m=>[m.title,m.mode,m.hours,m.id]
 assert.deepEqual(next[4].modules.map(signature),modules.map(signature))
 assert.equal(next[4].modules.at(-1).job,'策划师')
 assert(!W.verify(W.context(d,next)).some(q=>q.includes('尚未关联')))
})
test('研究依据、新岗位、单项目标和引用材料可定向编辑，禁止误选其他小节',()=>{
 const d=sample(),c=W.context(d,d.standard)
 const one=W.make(c,'把思政目标改为能核验素材来源并说明署名规则。')
 const after=V.readGoals(apply(c,one)[3].body)
 assert.deepEqual(after.slice(0,4),c.caps.slice(0,4));assert.equal(after[4],'能核验素材来源并说明署名规则。')
 const ref=W.make(c,'将这份岗位调研内容追加至第三节',[{title:'依据',text:'校企交流示例'}])
 assert.deepEqual(ref.changes.map(e=>e.index),[2]);assert.equal(V.readJobs(apply(c,ref)[2].body).extra,'校企交流示例')
 const sixth=W.make(c,'第6节追加：每人交一份修订说明。')
 assert.deepEqual(sixth.changes.map(e=>e.index),[5])
 assert.match(apply(c,sixth)[5].body,/修订说明。$/)
 assert.equal(W.make(c,'第40节追加：不写入。').changes,undefined)
 const audit=W.make(c,'检查全文的岗位分析与学时')
 assert.match(audit.note,/11 节.*4 个岗位方向.*4\/4 类目标.*4 个模块.*64\/64 学时/)
 assert.match(audit.note,/调研来源/);assert.equal(audit.changes,undefined)
})
test('分节助手与空白起草使用同一套岗位与四类目标，模块学时采用教师的实际分配',()=>{
 const d=sample(),rows=d.standard
 const goals=C.context(d,rows,3),job=C.context(d,rows,2)
 assert.equal(C.makeReply(goals,'根据岗位分析起草本节').text,d.goal)
 assert.equal(V.readJobs(C.makeReply(job,'帮我起草本节').text).rows.length,4)
 assert.match(C.lessons(goals).split,/12 学时[\s\S]+16 学时[\s\S]+20 学时/)
 const copy=M.seedDraft('影视策划')
 const filled=F.merge(copy.standard,F.sample(copy,copy.standard)).rows
 assert.equal(V.readJobs(filled[2].body).rows.length,4)
 assert.equal(V.readGoals(filled[3].body).filter(Boolean).length,4)
 assert.equal(filled[4].modules[0].hours,12)
 assert.equal(filled[4].modules[0].job,'编剧与策划')
 assert.equal(W.verify(W.context(copy,filled)).filter(t=>t.includes('学时')).length,0)
})

test('删除有引用的小节要保留目标和教学模块，最后一节不能删除，保护原稿',()=>{
 const d=sample(),r=d.standard,backup=structuredClone(r)
 assert.throws(()=>V.reassigned(r,4),/承接/)
 assert.throws(()=>V.reassigned(r,3,2),/岗位分析/)
 const next=V.reassigned(r,4,5)
 assert.deepEqual(next[4].modules,r[4].modules)
 const split=V.reassigned(next,3,8)
 assert.equal(split.filter(row=>row.objective).length,1)
 assert(split.find(row=>row.objective).body.endsWith(d.goal))
 assert.throws(()=>V.reassigned([{label:'唯一节',body:''}],0),/至少/)
 assert.deepEqual(r,backup)
 const overflow=structuredClone(r);overflow[6].body='长'.repeat(1599)
 assert.throws(()=>V.reassigned(overflow,3,6),/超过 1600/)
})
test('重排、重命名和删除后保存不影响原发布，备课和标准共用四类目标及模块引用',()=>{
 const s=course()
 const m=M.modulesOf(s.view().draft)[1]
 s.act('draft',{lessonModule:m.id});s.act('publish',{targets:['k1']})
 const issued=structuredClone(s.current().releases)
 let rows=structuredClone(s.view().draft.standard)
 rows[2].label='专业调研';rows.unshift(rows.splice(2,1)[0])
 rows[3].body=rows[3].body.replace('人物冲突','戏剧情境')
 rows=V.reassigned(rows,4,5)
 s.act('standard',{rows})
 assert.equal(s.view().standards.length,2)
 assert.equal(s.view().draft.lessonModule,m.id)
 assert.deepEqual(M.modulesOf(s.view().draft)[1],m)
 assert.equal(W.locate(s.view().draft.standard).jobs,0)
 assert.equal(s.view().draft.goal,rows[3].body)
 assert.deepEqual(s.current().releases,issued)
 s.act('draft',{goal:rows[3].body.replace('戏剧情境','对话情境')})
 assert.match(s.view().draft.standard[3].body,/对话情境/)
 assert.deepEqual(s.current().releases,issued)
 assert.equal(s.view('li').draft,undefined)
 assert.throws(()=>s.act('standard',{rows},'li'))
})
test('模板和版本比较保留独立岗位分析标记，导出的模块含岗位、任务、学时和证据且无内部编号',async()=>{
 const d=sample(),rows=d.standard,old=structuredClone(rows)
 delete old[2].analysis
 assert.equal(standard.differences(rows,old).length,1)
 rows[2].label='调研情况'
 const fromTemplate=standard.useTemplate(rows,M.seedDraft().standard)
 assert.equal(fromTemplate.filter(q=>q.analysis).length,1)
 const src={course:d.name,version:'测试',rows}
 const json=JSON.parse(await files.make(src,'json').text())
 assert.equal(json.rows[2].analysis,true)
 assert.equal(json.rows[4].modules[0].hours,12)
 assert.equal(json.rows[4].modules[0].id,undefined)
 for(const format of ['md','html']){
  const t=await files.make(src,format).text()
  assert.match(t,/12 学时/);assert.match(t,/分场剧本/);assert.match(t,/思政目标/)
  assert.doesNotMatch(t,/base-1/)
 }
})
test('只把选择的参考内容和教学字段交给本机接口，拒绝缺失表格和越界的回复',()=>{
 const d=sample()
 d.memo='内部备忘';d.students=['学生名单'];d.answer='私密答案';d.info={code:'TEST',notes:'私有附注'}
 const c=W.context(d,d.standard)
 const p=W.prompt(c,'检查全文',[{title:'引用',text:'手动选择',key:'私有凭据'}])
 assert.match(p,/手动选择/);assert.match(p,/技能目标/);assert.match(p,/TEST/)
 assert.doesNotMatch(p,/内部备忘|学生名单|私密答案|私有附注|私有凭据|base-1/)
 const answer=(...edits)=>W.acceptModel(c,JSON.stringify({note:'校对',edits}))
 for(const index of [0,1,3,4,12])assert.throws(()=>answer({index,body:'丢失表格或越界'}))
 assert.throws(()=>answer({index:6,body:'a'},{index:6,body:'b'}))
 assert.throws(()=>answer({index:6,body:'文'.repeat(1601)}))
 assert.equal(apply(c,answer({index:6,body:'可采用的示例。'}))[5].body,'可采用的示例。')
 assert.equal(JSON.stringify(d.standard),c.body)
})
test('本机模型只在确认可用时启动，结构校验失败也会清理；没有安装时不触发下载',async t=>{
 const prev=globalThis.LanguageModel
 t.after(()=>{if(prev===undefined)delete globalThis.LanguageModel;else globalThis.LanguageModel=prev})
 const d=sample(),c=W.context(d,d.standard),signal=new AbortController().signal
 let ready=false,created=0,destroyed=0
 globalThis.LanguageModel={availability:async()=>ready?'available':'downloadable',create:async()=>{created++;return {prompt:async()=>'{}',destroy:()=>destroyed++}}}
 await assert.rejects(W.local(c,'检查',[],[],signal),/不可用/)
 assert.equal(created,0);ready=true
 await assert.rejects(W.local(c,'检查',[],[],signal),/格式不完整/)
 assert.equal(created,1);assert.equal(destroyed,1)
})

test('教师取消勾选后，重绘、收起对话和同题新建议互不影响；零选不能写入',()=>{
 const d=sample(),c=W.context(d,d.standard),reply=W.make(c,'把全文的「成片」改为「最终作品」')
 const first={reply},second={reply}
 W.choose(first,3,false)
 assert.deepEqual(W.chosen(structuredClone(first)),[2,4,7])
 assert.deepEqual(W.chosen(second),[2,3,4,7])
 assert.equal(apply(c,reply,W.chosen(first))[3].body,d.goal)
 W.choose(first,2,false);W.choose(first,4,false);W.choose(first,7,false)
 assert.deepEqual(W.chosen(first),[])
 assert.throws(()=>apply(c,reply,W.chosen(first)),/至少/)
 W.choose(first,4,true)
 assert.deepEqual(W.chosen(first),[4])
})
test('演示课示例学时自洽；老师自建课的院校代码与学分始终待核定',()=>{
 const s=course()
 const info=d=>Object.fromEntries(V.readInfo(d.standard[0].body).rows)
 const demo=info(s.view().draft)
 assert.equal(+demo['理论学时']+ +demo['实践学时'],64)
 assert.match(demo['课程代码'],/示例/)
 Object.assign(s.ctx,s.act('create',{name:'短剧编导实训',vocational:true}))
 assert.equal(info(s.view().draft)['课程代码'],'待核定')
 assert.equal(info(s.view().draft)['学分'],'待核定')
})
