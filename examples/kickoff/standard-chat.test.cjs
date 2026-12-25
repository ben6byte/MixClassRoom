'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model.js');require('./workflow.js')
const {partsOf}=require('./standards.js')
const C=require('./standard-chat.js'), F=require('./course-flow.js'),Files=require('./standard-files.js')
const initial=()=>{
 const course=M.seedDraft('微短剧镜头设计',true)
 course.info={credits:4,intro:'合作完成校园短剧。'}
 return course
}
test('默认 11 节；中文序号、旧版章名、对话框小节标题都能正确识别',()=>{
 const rows=initial().standard
 assert.equal(rows.length,11);assert.equal(C.section(7,rows[7]),'第 08 节 · 考核与评价')
 const refs=partsOf({text:'# 第 4 节 课程目标\n镜头\n第五节 课程内容与要求：调度\n第八章 考核与评价\n证据\n'+C.section(10,rows[10])+'\n清单'},rows)
 assert.deepEqual(refs,[[3,'镜头'],[4,'调度'],[7,'证据'],[10,'清单']])
 const d=initial()
 for(const [index,row] of rows.entries()){
  const c=C.context(d,rows,index)
  assert.equal(c.label,row.label)
  assert.equal(c.body,row.body)
  assert.equal(c.done,1)
  assert(C.makeReply(c,'起草本节').text.trim())
 }
})
test('对话使用最新的未保存正文、目标、模块与调序，保留原稿的首尾空白',()=>{
 const d=initial(),rows=structuredClone(d.standard)
 rows[3].body='拍摄一个长镜头。'
 rows[4].modules[0].title='长镜头练习'
 rows.unshift({label:'项目背景',body:'已有的内容'})
 const c=C.context(d,rows,5)
 assert.equal(c.title,'第 06 节 · 课程内容与要求')
 assert.equal(c.goal,'拍摄一个长镜头。')
 assert.equal(c.moduleHost,true);assert.equal(c.done,2)
 assert.match(C.tags(c.modules),/长镜头练习/);assert.equal(c.outline.length,12)
 assert.equal(C.context(d,rows,4).objective,true)
 d.info.intro='  教师输入 \n'
 const raw=C.context(d)
 assert.equal(raw.body,d.info.intro)
 assert.equal(C.apply(raw.body,'建议','append',d.info.intro),d.info.intro+'\n建议')
 assert.equal(C.context(d,[],-1,'goal').body,d.goal)
 assert.notEqual(d.goal,c.goal)
})
test('＋ 提供实践任务、量规、学时、活动、成果，与实际教学模块和学时联动',()=>{
 const d=initial();d.hours=67
 const c=C.context(d,d.standard,4),ex=C.examples(c)
 assert.deepEqual(ex.map(a=>a.title),['实践任务','评价量规','学时分配','教学活动','学习成果'])
 assert(ex.every(a=>a.text.trim()))
 const r=C.makeReply(c,'请按课时分配实践任务。')
 assert.equal(r.text,ex[2].text)
 assert.match(r.text,/双人对话与视线/);assert.match(r.text,/多人调度/)
 assert.equal([...r.text.matchAll(/(\d+) 学时/g)].reduce((n,a)=>n+Number(a[1]),0),67)
 assert.match(C.reference(c),/67 学时 · 4 学分/)
})
test('按过程和成片比例起草、依据目标调整、同节追问精简；错误配比不会写出正文',()=>{
 const d=initial(),c=C.context(d,d.standard,7)
 const refs=[{title:'课程目标',text:c.goal},C.examples(c)[1]]
 const r=C.makeReply(c,'结合成片要求，过程评价 60%、成片 40%，请起草这一节。',refs)
 assert.match(r.text,/过程评价占 60%，成片评价占 40%/)
 assert(r.text.includes('人物移动后如何保持画面连续'))
 assert.equal(C.makeReply(c,'请精简成一句话。',[],r.text).text,'过程评价占 60%，成片评价占 40%。')
 assert.match(C.makeReply(c,'成片占30％，平时占70％').text,/过程评价占 70%/)
 for(const q of ['过程60%，成片60%','平时120%','考核30% 30% 40%']){
  const invalid=C.makeReply(c,q)
  assert(!invalid.text);assert.match(invalid.note,/100%/)
 }
 assert.equal(d.standard[7].body,'')
})
test('本节补写不触发整份起草，整份补空白先提出核对，不替教师保存',()=>{
 const d=initial(),rows=d.standard,copy=structuredClone(rows)
 const c=C.context(d,rows,5)
 for(const q of ['请仅补齐本节','请帮我补齐这一节','不要补齐空白，只写本节','起草本节']){
  assert(!C.bulk(q));assert(C.makeReply(c,q).text)
 }
 for(const q of ['补齐空白','请起草整份标准','剩余的全部填好','请补齐课程标准']){
  const r=C.makeReply(c,q,[C.examples(c)[0]])
  assert(r.fill);assert(!r.text);assert.match(r.note,/1 \/ 11/);assert.match(r.note,/先将它写入/)
 }
 assert.deepEqual(copy,rows)
 const result=F.merge(rows,F.sample(d,rows))
 assert.equal(result.changed.length,10);assert.equal(result.rows[3].body,c.goal)
 assert.deepEqual(result.rows[4],{...rows[4],body:result.rows[4].body})
})
test('已有正文必须显式追加或替换；过时或超长建议不改正文',()=>{
 assert.equal(C.apply('','空白填入','fill',''),'空白填入')
 assert.equal(C.apply('教师','建议','append','教师'),'教师\n建议')
 assert.equal(C.apply('教师','建议','replace','教师'),'建议')
 assert.throws(()=>C.apply('教师','建议','fill','教师'),/已有正文/)
 assert.throws(()=>C.apply('原稿','建议','replace','教师改动'),/已改动/)
 assert.throws(()=>C.apply('','建议','invalid',''),/未知/)
 assert.throws(()=>C.apply('','  ','fill',''),/为空/)
 assert.throws(()=>C.apply('已有','文'.repeat(1598),'append','已有'),/1600/)
 assert.equal(C.apply('','文'.repeat(1600),'fill','').length,1600)
})
test('仅提供本课程已授权资源，资料变动、过期或撤回时旧引用立即失效',()=>{
 const active={status:'ready',scope:'course',study:true,title:'课程片段',id:'r1',expiry:'2026-12-25',content:'示例内容'}
 const v={resources:[active,...[{scope:'private'},{scope:'people'},{scope:'class'},{study:false},{revoked:true},{status:'pending'},{expiry:'2026-12-24'},{content:' '}].map((p,i)=>({...active,id:'deny'+i,...p}))],bases:[{title:'培养方案',id:'b',text:'培养目标'},{title:'空',id:'b2',text:''}]}
 const t='2026-12-24T16:00:00Z'
 const items=C.sourceList(v,t)
 assert.deepEqual(items.map(a=>a.key),['base:b','res:r1'])
 assert(C.valid(items,v,t))
 assert(!C.valid(items,v,'2026-12-25T16:00:00Z'))
 active.revoked=true;assert(!C.valid(items,v,t))
 active.revoked=false;active.content='替换后的材料';assert(!C.valid(items,v,t))
 active.content='示例内容';v.bases=[];assert(!C.valid(items,v,t))
})
test('本地教学资料可作为引用，重复、空、超量或过长输入不会破坏原列表',async()=>{
 const input={title:'分镜练习',text:'给出两个机位的拍摄方案。'}
 const content=await Files.read(new File([input.text],'虚构教学资料.txt'))
 const current=C.add([],{title:input.title,text:content})
 assert.equal(current[0].text,input.text)
 assert.throws(()=>C.add(current,input),/已加入/)
 assert.throws(()=>C.add(current,{text:' '}),/空白/)
 assert.throws(()=>C.add(current,{title:'过长',text:'甲'.repeat(24000)}),/24000/)
 assert.throws(()=>C.add(Array(8).fill(input),{title:'第九项',text:'新内容'}),/8 项/)
 assert.equal(current.length,1)
 const d=initial(),c=C.context(d,d.standard,7)
 assert.match(C.makeReply(c,'参考教学资料起草本节',current).text,/两个机位/)
})
test('模型上下文只保留当前教学信息、明确选取的资料和最近四轮，无其他节正文、私密备注或学生档案',()=>{
 const d=initial();d.memo='私密备注';d.info.other='个人信息';d.answer='答案信息';d.standard[0].body='其他小节正文';d.students=['学生档案']
 const c=C.context(d,d.standard,7)
 const turns=Array.from({length:6},(_,i)=>({question:'问题'+i,reply:{text:'回复'+i},meta:'不传字段'}))
 const prompt=C.chatPrompt(c,'帮我设计评价。',[{key:'res:私密编号',title:'资料名',text:'已授权资料'}],turns)
 assert.doesNotMatch(prompt,/私密备注|个人信息|答案信息|其他小节正文|学生档案|不传字段|私密编号|问题0|回复1/)
 const obj=JSON.parse(prompt.slice(prompt.indexOf('\n')+1))
 assert.equal(obj.本位置最近对话.length,4);assert.equal(obj.编辑位置,c.title)
 assert.deepEqual(obj.已选教学资料,[{标题:'资料名',内容:'已授权资料'}])
})
test('可用本机模型使用中文和取消信号，失败也销毁模型，会话从不触发下载或外部请求',async t=>{
 const d=initial(),c=C.context(d,d.standard,2)
 const signal=new AbortController().signal
 const reply={note:'按目标起草',text:'用可观察的学习证据描述岗位能力。'}
 let answer=JSON.stringify(reply),availability='available',spawned=0,closed=0,network=0
 const saved=globalThis.LanguageModel,request=globalThis.fetch
 t.after(()=>{if(saved)globalThis.LanguageModel=saved;else delete globalThis.LanguageModel;globalThis.fetch=request})
 globalThis.fetch=()=>{network++;throw Error('不允许访问网络')}
 globalThis.LanguageModel={
  availability:async cfg=>{assert.deepEqual(cfg.expectedInputs,[{type:'text',languages:['zh']}]);return availability},
  create:async cfg=>{
   spawned++;assert.equal(cfg.signal,signal)
   return {prompt:async(prompt,opts)=>{assert.match(prompt,/岗位任务与能力分析/);assert.equal(opts.signal,signal);return answer},destroy(){closed++}}
  }
 }
 assert.deepEqual(await C.local(c,'请起草本节',[],[],signal),reply)
 for(answer of ['坏数据','{}','{"text":"","note":"   "}',JSON.stringify({note:'',text:'文'.repeat(1601)})]){
  await assert.rejects(C.local(c,'请起草本节',[],[],signal))
 }
 assert.equal(spawned,5);assert.equal(closed,spawned)
 await assert.rejects(C.local(c,'请起草本节',[],[],AbortSignal.abort()),/已停止/)
 for(availability of ['downloadable','downloading','unavailable']){
  await assert.rejects(C.local(c,'请起草本节',[],[],signal),/不可用/)
 }
 assert.equal(spawned,5);assert.equal(network,0)
})

// Exercise the actual page and save handlers with an in-memory editor form.
// Browser review covers sticky positioning, keyboard focus and subsequent routing.
function editorFixture(wide=true){
 const vm=require('node:vm'),{readFileSync}=require('node:fs')
 const draft=initial(),view={draft,user:'teacher',course:'c1',standards:[{n:2}]}
 const saved=JSON.stringify(draft.standard),rows={value:saved,baseValue:saved}
 const events=[],fields={'#cpStandard':{elements:{rows}},'#cpFields':{},'.cp-save-state':{classList:{toggle(){}}},'.cp-origin':{},'.cp-count':{},main:{}}
 const blank=()=>'',focus=()=>events.push('focus')
 fields['#cpFields [data-field=label]']={focus}
 const named=(label,action)=>'<button data-a="'+action+'">'+label+'</button>'
 const K={M,view,standardFields:{fit(){},fitOne(){},render:()=>''},day:blank,row:blank,handlers:{},$:s=>fields[s],btn:named,esc:String,sub:String,tag:String,form:()=>'<form ></form>',
  courseFields:{modes:[]},opts:blank,edits:{update(){}},
  desktop:{enabled:()=>wide,named,panels:blank,side:blank,footer:blank,tool:blank,subhead:blank},
  courseUI:{render:(page,center,panel,tools)=>({page,center,tools:wide?tools:''})},
  note:m=>events.push(m),send:(action,p,next)=>events.push([action,p.rows[7].body,next]),jump:page=>events.push(page)}
 vm.runInNewContext(readFileSync(require.resolve('./standard-editor.js'),'utf8'),{Kickoff:K,CourseFlow:F,Vocational:require('./vocational.js'),WholeStandard:require('./standard-whole.js'),ic:blank,document:{querySelectorAll:()=>[]}})
 const page=K.editor.page(view)
 K.editor.restore();K.editor.select(7)
 const type=(field,value)=>fields['#cpStandard'].oninput({target:{dataset:{field},value}})
 return {K,page,events,type,status:()=>fields['.cp-save-state'].textContent}
}
test('课程标准保存按钮移入标题，顶栏固定显示保存并备课，窄屏各保留一个入口',()=>{
 for(const wide of [true,false]){
  const {page,type,status}=editorFixture(wide)
  const html=page.center+page.tools
  for(const label of ['保存标准','保存并备课'])assert.equal(html.split(label).length,2)
  assert.doesNotMatch(html,/去备课/)
  if(wide){
   assert.match(page.center,/<header[^>]*class="cp-title"[\s\S]*cp-save-state[\s\S]*cpSave[\s\S]*保存标准[\s\S]*<\/header>/)
   assert.doesNotMatch(page.tools,/cpSave|保存标准/)
   assert.match(page.tools,/cpPrep.*保存并备课/)
  }else assert.match(page.center,/cp-mobilebar.*保存标准.*保存并备课/)
  assert.equal(status(),'已保存')
  type('body','改后的正文');assert.equal(status(),'未保存')
  type('body','');assert.equal(status(),'已保存')
 }
})
test('保存和备课分开处理，无修改不创建版本，校验失败不跳转也不丢失正文',async()=>{
 const {K,events,type}=editorFixture(),h=K.handlers
 await h.cpSave();assert.match(events.shift(),/已保存/)
 await h.cpPrep();assert.deepEqual(events.splice(0),['prep'])
 type('body','课程考核要求')
 type('label','课程目标')
 await h.cpPrep();assert.deepEqual(events.splice(0),['focus','请填写不重复的小节标题。'])
 assert.equal(K.editor.editing().rows[7].body,'课程考核要求')
 type('label','考核与评价')
 await h.cpSave();assert.deepEqual(events.splice(0),[['standard','课程考核要求','']])
 await h.cpPrep();assert.deepEqual(events.splice(0),[['standard','课程考核要求','prep']])
})
