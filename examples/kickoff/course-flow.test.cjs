'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model.js');require('./workflow.js')
const F=require('./course-flow.js')
const {differences,useTemplate}=require('./standards.js')
const files=require('./standard-files.js')
function scenario(state=M.init()){
 const ctx={course:'c1',classId:'k1',roomId:''}
 const act=(a,p={},u='teacher',at='2026-12-24T09:00:00Z')=>{
  const response=M.update(state,u,a,p,ctx,at)
  state=response.state
  return response.result
 }
 const read=(u='teacher',id=ctx.classId)=>M.stateFor(state,u,ctx.course,id,ctx.roomId)
 const open=(name='校园影像实训')=>{Object.assign(ctx,act('create',{name,major:'AI微短剧创作',intro:'分组创作一部 90 秒的校园短剧。'}))}
 const plan=()=>{
  const d=read().draft
  act('standard',{rows:F.merge(d.standard,F.sample(d,d.standard)).rows})
  act('draft',{lesson:'叙事镜头',prompt:'如何表现犹豫？',task:'用三个镜头讲述。',memo:'限教师可见',answer:'教学答案'})
 }
 const add=name=>act('class',{name,term:'春季',hours:24}).classId
 return {ctx,act,read,open,plan,add,state:()=>state}
}
test('建课不建班，教师可选择从 11 个空节起草，选择前后均不自动保存',()=>{
 const {open,read}=scenario();open()
 const d=read().draft,source=structuredClone(d)
 assert.equal(read().classes.length,0)
 assert.equal(F.needs(d.standard).body.length,11)
 const {rows,changed}=F.merge(d.standard,F.sample(d,d.standard))
 assert.deepEqual(d,source);assert.deepEqual(read().draft,source)
 assert.equal(changed.length,11);assert(rows.every(F.filled))
 assert.equal(rows[4].modules.length,4)
 assert.match(rows[0].body,/90 秒的校园短剧/)
 assert.deepEqual(F.needs(rows),{body:[],modules:-1})
 assert.deepEqual(F.merge(rows,{}),{rows,changed:[]})
 assert.equal(read().releases.length,0)
})
test('教师先行填写，保留目标、考核比例、模块顺序与组织方式，忽略模型越界修改',()=>{
 const d=M.seedDraft('分镜创作',true),rows=d.standard
 rows[7].body='过程考核 60%\n成片 40%'
 rows[4].modules.reverse();rows[4].modules[0].title='教师指定'
 const saved=structuredClone(rows),p=F.sample(d,rows)
 p.body[3]='不允许覆盖';p.body[7]='不允许覆盖';p.modules=[]
 const next=F.merge(rows,p)
 assert.deepEqual(next.rows[3],saved[3]);assert.deepEqual(next.rows[7],saved[7])
 assert.deepEqual(next.rows[4].modules,saved[4].modules)
 assert.equal(next.changed.length,9);assert.deepEqual(rows,saved)
 assert.match(next.rows[5].body,/教师指定/)
})
test('自定义的目标节、模块节和新节按当前结构起草，正文与空模块分别处理',()=>{
 const d=M.seedDraft('自定义'),rows=d.standard
 rows.push({label:'特别要求',body:'',objective:false})
 rows[4].body='只需修改模块列表';rows[4].label='课程项目'
 rows.unshift(rows.splice(4,1)[0]);rows.reverse()
 const next=F.merge(rows,F.sample(d,rows)).rows
 assert.equal(next.length,12);assert(next.every(F.filled))
 assert.equal(next.at(-1).body,'只需修改模块列表')
 assert.equal(next.at(-1).modules.length,4);assert.match(next[0].body,/特别要求/)
})
test('建议不完整或超长时整批保留原文，最长合法简介可起草',()=>{
 const d=M.seedDraft('基础实训'),rows=d.standard
 d.info={intro:'教'.repeat(1600)}
 const p=F.sample(d,rows),original=structuredClone(rows)
 assert(F.merge(rows,p).rows.every(r=>r.body.length<=1600))
 for(const modules of [[],null,[{title:'有效',mode:''}],Array(25).fill({title:'重复',mode:'练习'})]){
  assert.throws(()=>F.merge(rows,{...p,modules}),/模块建议/)
 }
 for(const body of [{},{...p.body,10:' '},{...p.body,5:'学'.repeat(1601)}]){
  assert.throws(()=>F.merge(rows,{...p,body}),/原稿已保留/)
 }
 assert.deepEqual(rows,original)
})
test('本机模型仅在可用时启动，限制输入字段，解析后释放会话，失败同样释放',async t=>{
 const d=M.seedDraft('对话实训',true),rows=d.standard
 d.memo='教师私人记录';d.answer='参考解答';d.classList=['学生甲']
 const original=globalThis.LanguageModel
 t.after(()=>{if(original===undefined)delete globalThis.LanguageModel;else globalThis.LanguageModel=original})
 let started=0,ended=0,can='downloadable',raw=JSON.stringify(F.sample(d,rows))
 const signal=new AbortController().signal
 globalThis.LanguageModel={availability:async cfg=>{
  assert.deepEqual(cfg.expectedOutputs[0].languages,['zh']);return can
 },create:async cfg=>{
  started++;assert.equal(cfg.signal,signal)
  return {prompt:async(text,opt)=>{
   assert.equal(opt.signal,signal);assert.match(text,/对话实训/);assert.match(text,/双人对话与视线/)
   assert.doesNotMatch(text,/教师私人记录|学生甲|参考解答/)
   const data=JSON.parse(text.slice(text.indexOf('\n')+1))
   assert(!data.待填序号.includes(3));assert.equal(data.待补模块节,-1)
   return raw
  },destroy:()=>{ended++}}
 }}
 await assert.rejects(F.generate(d,rows,signal),/未检测/);assert.equal(started,0)
 can='available'
 assert(F.merge(rows,await F.generate(d,rows,signal)).rows.every(F.filled))
 raw='非结构化输出';await assert.rejects(F.generate(d,rows,signal))
 assert.equal(started,2);assert.equal(ended,2)
})
test('课次仅引用标准模块，移动、改名、课次切换时保持关联，移除后禁止误发',()=>{
 const {open,plan,read,act}=scenario();open();plan()
 const id=M.modulesOf(read().draft)[1].id;assert(id)
 assert.throws(()=>act('draft',{lessonModule:'foreign'}))
 act('draft',{lessonModule:id});const planId=read().planId
 const rows=structuredClone(read().draft.standard),item=rows[4].modules.splice(1,1)[0]
 item.title='个人分镜与故事节奏';rows[4].modules.push(item);rows.unshift(rows.splice(4,1)[0])
 act('standard',{rows});assert.equal(M.moduleOf(read().draft).title,item.title)
 act('newLesson',{title:'其他课次'});assert.equal(read().draft.lessonModule,'')
 act('switchLesson',{id:planId});assert.equal(M.moduleOf(read().draft).id,id)
 const {classId}=act('publish',{targets:[M.defaultTarget]})
 const released=read().releases[0]
 assert.equal(M.moduleOf(released.body).title,item.title)
 rows[0].modules.pop();act('standard',{rows})
 assert.throws(()=>act('publish',{targets:[classId]}),/教学模块/)
 act('draft',{lessonModule:''});act('publish',{targets:[classId]})
 assert.equal(M.moduleOf(read().releases[0].body).id,id)
})
test('默认教学班确认时创建且只建一次，入班后可见原课次，未入班者不可见',()=>{
 const {open,plan,read,act,ctx}=scenario();open()
 assert.throws(()=>act('publish',{targets:[M.defaultTarget]}));assert.equal(read().classes.length,0)
 plan()
 const first=act('publish',{targets:[M.defaultTarget]});ctx.classId=first.classId
 assert(read().klass.isDefault);assert.deepEqual(read().klass.members,[])
 assert.throws(()=>act('publish',{targets:[M.defaultTarget]}),/已存在/)
 assert.equal(read().classes.length,1);assert.equal(read().releases.length,1)
 assert(!read('li').latest)
 act('admit',{id:'li'})
 assert.equal(read('li').latest.id,first.releaseId);assert(!read('guest').latest)
 assert.doesNotMatch(JSON.stringify(read('li')),/限教师可见|教学答案/)
})
test('显式选班排除当前班，非法目标、重复目标和过期草稿整批拒绝',()=>{
 const {add,act,read}=scenario()
 const b=add('乙班'),c=add('丙班')
 for(const targets of [[],[b,b],[b,'其他课的班'],[M.defaultTarget,'其他课的班']])assert.throws(()=>act('publish',{targets}))
 assert.throws(()=>act('publish',{targets:[b],planId:'obsolete'}))
 assert.equal(read().classes.length,3);assert.equal(read().releases.length,0)
 act('publish',{targets:[b,c]})
 assert.deepEqual(read().releases.map(r=>r.classId),[b,c])
 assert.equal(new Set(read().releases.map(q=>q.batch)).size,1)
})
test('发布后追加使用原内容，当前改稿、开课状态与补班相互独立，防止重复追加',()=>{
 const {open,plan,read,act,ctx,add}=scenario();open();plan()
 const first=act('publish',{targets:[M.defaultTarget],due:'2027-01-05'})
 ctx.classId=first.classId;ctx.roomId=act('start',{id:first.releaseId}).roomId
 const before=structuredClone(read().releases[0])
 act('draft',{lesson:'后续课次',task:'新版任务',goal:'后续目标'})
 const b=add('乙班'),c=add('丙班')
 const extra=targets=>act('extendPublish',{releaseId:first.releaseId,targets})
 assert.throws(()=>extra([b,first.classId]),/已收到/);assert.equal(read().releases.length,1)
 assert.throws(()=>extra([b,M.defaultTarget]));assert.throws(()=>extra([b,'未知班级']))
 assert.throws(()=>act('extendPublish',{releaseId:first.releaseId,targets:[b]},'guest'),/仅限教师/)
 const addition=extra([b,c])
 assert.equal(read().releases.length,3)
 assert.deepEqual(read().releases[0],before)
 for(const q of read().releases.slice(1)){
  assert.equal(q.linkedFrom,first.releaseId);assert.equal(q.batch,before.batch)
  assert.deepEqual(q.body,before.body);assert.equal(q.due,before.due)
 }
 assert.equal(read().room.release,first.releaseId)
 assert.equal(read().board.title,before.body.lesson);assert.equal(read().draft.lesson,'后续课次')
 assert.throws(()=>act('extendPublish',{releaseId:addition.releaseId,targets:[c]}),/已收到/)
})
test('追加时同时检查原授权、当前授权、到期日和固定执行版',()=>{
 for(const kind of ['先前限班','现在限班','过期','固定版本']){
  const {act,read,add}=scenario()
  const b=add('乙班')
  const id=act('resource',{title:'原创分镜',content:'参考图',source:'教师自有'}).id
  act('archive',{id,scope:kind==='先前限班'?'class':'course',expiry:kind==='过期'?'2027-01-01':''})
  act('link',{id})
  const {releaseId}=act('publish',{targets:['k1']})
  if(kind==='先前限班')act('archive',{id,scope:'course'})
  if(kind==='现在限班')act('archive',{id,scope:'class'})
  if(kind==='固定版本'){act('draft',{goal:'另一个目标'});act('bindStandard',{targets:[b],n:2})}
  assert.throws(()=>act('extendPublish',{releaseId,targets:[b]},'teacher','2027-01-02T13:00:00Z'),/授权|执行版/)
  assert.equal(read().releases.length,1)
 }
})
test('旧课程模块迁入新修订，读取时不改源记录，旧发布与固定版逐字保留',()=>{
 const old=scenario()
 old.act('draft',{goal:'旧的课程目标'})
 old.act('bindStandard',{targets:['k1'],n:2})
 old.act('publish')
 const state=structuredClone(old.state()),c=state.courses[0]
 function flatten(d){
  d.modules=M.modulesOf(d).map(({title,mode})=>({title,mode}))
  for(const q of d.standard)delete q.modules
 }
 flatten(c.draft);flatten(c.releases[0].body)
 for(const item of [...c.standards,c.classes[0].standardEdition])for(const q of item.rows)delete q.modules
 const saved=structuredClone(c)
 const {read,act,state:current}=scenario(state)
 assert.equal(M.modulesOf(read().draft).length,2);assert.deepEqual(state.courses[0],saved)
 assert.equal(read().standards.at(-1).n,3)
 act('draft',{memo:'不触碰其他数据'})
 const course=current().courses[0]
 assert.equal(course.standards.length,3);assert.equal(course.draft.modules,undefined)
 assert.equal(M.moduleIndex(course.draft.standard),4)
 assert.deepEqual(course.releases,saved.releases)
 assert.deepEqual(course.standards.slice(0,2),saved.standards)
 assert.deepEqual(course.classes[0].standardEdition,saved.classes[0].standardEdition)
})
test('模块重排和还原进入版本差异，结构模板仅含空模块位置，导出携带模块但不带内部标识',async()=>{
 const {read,act}=scenario()
 const rows=structuredClone(read().draft.standard)
 act('moduleMove',{index:1,to:-1})
 const next=read().draft.standard
 assert.notDeepEqual(rows,next);assert.equal(differences(rows,next).length,1)
 act('saveStructure',{title:'标准结构'})
 const tpl=read().standardTemplates[0].rows
 assert.deepEqual(tpl[4].modules,[]);assert.deepEqual(useTemplate(next,tpl)[4].modules,next[4].modules)
 act('standard',{rows});assert.deepEqual(read().draft.standard,rows)
 const src={course:'模块实训',version:'V3',rows}
 for(const type of ['json','docx','xlsx','md','html']){
  const blob=files.make(src,type),content=await blob.text()
  assert.match(content,/双人对话与视线/);assert.match(content,/项目任务式/)
  assert.doesNotMatch(content,/base-1/)
  if(type==='json')assert.match(await files.read(new File([blob],'提纲.json')),/双人对话与视线/)
 }
})
test('班级固定早期执行版时，不能发布后来增加的模块，异常不留空班或部分发布',()=>{
 const {act,read}=scenario()
 act('bindStandard',{targets:['k1'],n:1})
 act('module',{title:'新拍摄方法',mode:'案例式'})
 const item=M.modulesOf(read().draft).at(-1)
 act('draft',{lessonModule:item.id})
 assert.throws(()=>act('publish',{targets:[M.defaultTarget,'k1']}),/教学模块/)
 assert.equal(read().classes.length,1);assert.equal(read().releases.length,0)
 act('bindStandard',{targets:['k1'],follow:true})
 act('publish',{targets:['k1']})
 assert.equal(M.moduleOf(read().releases[0].body).title,'新拍摄方法')
})
test('模块不得重复挂在多节，课程复制不携带学生与发布记录',()=>{
 const {act,read,ctx}=scenario()
 const rows=structuredClone(read().draft.standard);rows[0].modules=rows[4].modules
 assert.throws(()=>act('standard',{rows}),/一个小节/)
 delete rows[0].modules;rows[4].modules[1].id=rows[4].modules[0].id
 assert.throws(()=>act('standard',{rows}),/重复/)
 act('draft',{memo:'私人备注'});act('publish')
 Object.assign(ctx,act('create',{name:'新课程',copyFrom:'c1'}))
 const v=read()
 assert.equal(v.classes.length,0);assert.equal(v.releases.length,0);assert.equal(v.draft.memo,'')
 assert.equal(M.modulesOf(v.draft).length,2)
})

test('嵌入式电脑标签初始为零宽或窗口较窄时不误判手机，手动设备优先',()=>{
 const {authorDevice}=require('./desktop.js')
 assert.equal(authorDevice(0,false),'电脑')
 assert.equal(authorDevice(390,false),'电脑')
 assert.equal(authorDevice(850,false),'电脑')
 assert.equal(authorDevice(390,true),'手机')
 assert.equal(authorDevice(850,true),'Pad')
 assert.equal(authorDevice(1440,false,'手机'),'手机')
 assert.equal(authorDevice(390,true,'电脑'),'电脑')
})
