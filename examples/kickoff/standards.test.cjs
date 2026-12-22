'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model.js')
require('./workflow.js')
const {proposals,useTemplate,differences}=require('./standards.js')
const files=require('./standard-files.js')
function exercise(){
 let state=M.init()
 const ctx={course:'c1',classId:'k1'}
 const call=(action,data={},actor='teacher')=>{
  const next=M.update(state,actor,action,data,ctx)
  state=next.state
  return next.result
 }
 const see=(actor='teacher')=>M.stateFor(state,actor,ctx.course,ctx.classId,ctx.roomId)
 return {ctx,call,see,state:()=>state}
}
test('按章节合并多份依据，重复句不加两次，不直接改本体课',()=>{
 const {see}=exercise(),rows=see().draft.standard
 const before=structuredClone(rows)
 const q=proposals(rows,[
  {id:'a',kind:'学校正式标准',title:'示例',text:'第四章 课程目标\n能校准视线\n5. 课程内容与要求\n调度与机位'},
  {id:'b',kind:'参考课程标准',title:'参考',text:'## 课程目标\n能校准视线'},
  {id:'c',kind:'能力图谱',title:'能力',text:'观察、构图、剪辑'},
  {id:'d',kind:'手动编写',title:'补充',text:'解释摄影选择',target:'课程目标'}
 ])
 assert.deepEqual(q.map(z=>z.i),[2,3,4])
 assert.equal(q[1].sources.length,3)
 assert.equal(q[1].body.split('能校准视线').length,2)
 assert.match(q[1].body,/解释摄影选择/)
 assert.deepEqual(rows,before)
})
test('学校原文不被教师修订替换，来源、旧稿和私密信息不进入学生、管理或大屏',()=>{
 const {call,see}=exercise()
 const src={kind:'学校正式标准',title:'教师私看标题',text:'仅供编制的原文'}
 const {id}=call('addBasis',src)
 assert.throws(()=>call('addBasis',src),/已经保存/)
 const rows=M.copy(see().draft.standard)
 rows[3].body='新的目标';rows[1].body='内部修订内容'
 call('standard',{rows,basisIds:[id]})
 call('draft',{memo:'教师留存'})
 call('bindStandard',{n:2,targets:['k1']})
 call('publish')
 assert.deepEqual(see().standards.at(-1).sources.map(e=>e.id),[id])
 assert.equal(see().bases[0].text,src.text)
 assert.equal(see().draft.goal,'新的目标')
 assert.doesNotMatch(JSON.stringify(see().releases),/仅供编制的原文|教师私看标题/)
 call('start',{id:see().releases[0].id})
 for(const user of ['li','guest','screen','admin'])assert.doesNotMatch(JSON.stringify(see(user)),/仅供编制的原文|教师私看标题|教师留存|内部修订内容/)
 assert.equal(see('li').latest.goal,'新的目标')
})
test('锁定一班执行版，二班跟随最新修订，多班发布各存快照，原课堂保留',()=>{
 const {call,see,ctx}=exercise()
 const first=see().draft.goal
 const second=call('class',{name:'2402 班',hours:56,term:'春季',weeks:14,perWeek:4}).classId
 call('publish');call('start',{id:see().releases[0].id})
 const running=see().room.id
 call('bindStandard',{targets:['k1'],n:1})
 call('draft',{goal:'新版目标'})
 call('publish',{targets:['k1',second]})
 assert.equal(see().klass.hours,64)
 assert.equal(see().draft.hours,64)
 assert.equal(see().classes[1].perWeek,4)
 assert.deepEqual(see().releases.map(q=>[q.standardNo,q.body.goal]),[[1,first],[1,first],[2,'新版目标']])
 call('bindStandard',{targets:['k1'],follow:true})
 call('publish')
 ctx.roomId=running
 assert.equal(see().version.body.goal,first)
 assert.equal(see().releases.at(-1).body.goal,'新版目标')
 assert.equal(see().releases.at(-1).body.standard[3].body,'新版目标')
})
test('按班应用失败没有半写入，陈旧版本与无权者被拒绝',()=>{
 const {call,see}=exercise()
 assert.throws(()=>call('bindStandard',{targets:['k1','other'],n:1}),/没有找到/)
 assert.equal(see().klass.standardEdition,undefined)
 assert.throws(()=>call('bindStandard',{targets:['k1'],n:91}),/已变化/)
 assert.throws(()=>call('bindStandard',{targets:['k1','k1'],n:1}),/勾选/)
 for(const a of ['standard','saveStructure','addBasis','bindStandard'])for(const actor of ['li','admin','guest'])assert.throws(()=>call(a,{},actor),/仅限教师/)
 const rows=structuredClone(see().draft.standard);rows[1].body='改版'
 assert.throws(()=>call('standard',{rows,basisIds:['missing']}),/依据已变化/)
 assert.equal(see().standards.length,1)
})
test('历史最多保留 24 次修订，长期固定的执行版不丢失，回退后生成新版本',()=>{
 const {call,see}=exercise()
 const first=see().draft.goal
 call('bindStandard',{targets:['k1'],n:1})
 for(let i=0;i<26;i++)call('draft',{goal:'第 '+i+' 次调整'})
 const old=see().standards.at(-5)
 assert.equal(see().standards.length,24)
 assert.equal(see().standards.at(-1).n,27)
 call('standard',{rows:old.rows})
 assert.equal(see().standards.at(-1).n,28)
 assert.equal(see().draft.goal,old.rows[3].body)
 call('publish')
 assert.equal(see().releases[0].body.goal,first)
})
test('模板跨课只传结构，转换后保留目标和未匹配的已有正文',()=>{
 const {call,see,ctx}=exercise()
 const goal=see().draft.goal
 call('saveStructure',{title:'模板一'})
 const copy=call('create',{name:'摄影入门',major:'AI微短剧创作',goal:'解释轴线',credits:'3.5',practice:'32',intro:'机位课'}).course
 ctx.course=copy;ctx.classId=''
 assert.equal(see().draft.info.credits,'3.5')
 const template=see().standardTemplates[0]
 assert.doesNotMatch(JSON.stringify(template),new RegExp(goal))
 const draft=see().draft.standard
 draft[0].label='自定说明';draft[0].body='课前须知'
 const next=useTemplate(draft,template.rows)
 assert.equal(next.find(q=>q.objective).body,'解释轴线')
 assert.equal(next.at(-1).body,'课前须知')
 assert.ok(differences(draft,next).some(q=>q.label==='自定说明'))
})
test('发布目标不能由其他班的非空草稿替代，班级标准单独校验',()=>{
 const {call,see}=exercise()
 const b=call('class',{name:'测试班',term:'春季',hours:20}).classId
 call('draft',{goal:''});call('bindStandard',{targets:[b],n:2})
 call('draft',{goal:'新目标'})
 assert.throws(()=>call('publish',{targets:['k1',b]}),/补齐/)
 assert.equal(see().releases.length,0)
 call('publish');assert.equal(see().releases[0].body.goal,'新目标')
})
test('导出只使用选中正文，文本、结构化数据和可编辑文档不带私密字段',async()=>{
 const spec={course:'试用课',version:'V3',memo:'教师备注',rows:[{label:'章节一',body:'图文 & <标题>\n=演示',objective:true,detail:'隐藏资料'}]}
 for(const ext of ['html','md','json','xlsx','docx']){
  const blob=files.make(spec,ext)
  assert.doesNotMatch(await blob.text(),/教师备注|隐藏资料/)
  if(ext==='html')assert.match(await blob.text(),/&lt;标题&gt;/)
  if(ext==='xlsx')assert.match(await blob.text(),/t="inlineStr"/)
  if(ext==='docx')assert.match(await blob.text(),/word\/document.xml/)
  if(ext==='json'){
   const text=await files.read(new File([blob],'x.json'))
   assert.match(text,/图文 & <标题>/)
  }
 }
})
test('不支持的文件和过长文字在导入前拦截，可保留已有输入',async()=>{
 await assert.rejects(files.read(new File(['x'],'x.exe')),/支持普通/)
 await assert.rejects(files.read(new File(['x'.repeat(24001)],'x.txt')),/24000/)
 await assert.rejects(files.read(new File(['{}'],'x.json')),/章节/)
 await assert.rejects(files.read(new File(['虚构'],'x.docx')),/无法识别/)
})
