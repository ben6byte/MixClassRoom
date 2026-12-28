'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const vm=require('node:vm')
const nav=require('./teacher-nav.js')
const {layout}=require('./desktop.js')
const {bundle}=require('./portable.cjs')
const M=require('./model.js')
require('./workflow.js')
const source=path=>readFileSync(join(__dirname,path),'utf8')
const scripts=Array.from(source('index.html').matchAll(/<script src="([^"]+)"/g),([,filename])=>
 new vm.Script(source(filename),{filename}))
const sections=['首页','教学任务','教学活动','资源中心','AI助教','学情统计','课程管理']

// Run the actual route, page and HTML renderers. No browser session, real roster,
// API key, external model or third-party library is needed for this test.
async function open(page,{width=1440,user='teacher',state,red=false}={}){
 const root={},modal={open:false,addEventListener(){},removeEventListener(){},close(){this.open=false},showModal(){this.open=true}}
 const storage={getItem(k){
  if(k==='mixclass.preview22.local'&&state)return JSON.stringify(state)
  if(k==='mix.classroom.desktop.1')return JSON.stringify({red})
  return null
 }}
 const document={body:{dataset:{},classList:{toggle(){}}},documentElement:{classList:{remove(){}}},
  querySelector:q=>q==='#root'?root:q==='#modal'?modal:null,querySelectorAll:()=>[],addEventListener(){}}
 const context=vm.createContext({URL,URLSearchParams,TextEncoder,TextDecoder,structuredClone,
  location:new URL('file:///test/MixClassRoom.html#'+page+'?as='+user),innerWidth:width,
  matchMedia:q=>({matches:q.includes('min-width:781')&&width>=781}),history:{replaceState(){}},
  document,localStorage:storage,sessionStorage:storage,window:{addEventListener(){},scrollTo(){}},
  console:{error:e=>{throw e}}})
 for(const script of scripts)script.runInContext(context)
 const k=context.Kickoff
 await k.refresh()
 return {k,root,modal,document}
}
test('教师导航 | 七个且仅七个栏目，原有教学工作仍有唯一的上级入口',async()=>{
 assert.deepEqual(nav.sections.map(x=>x[1]),sections)
 assert.equal(new Set(nav.routes).size,nav.routes.length)
 for(const p of ['graph','structure','knowledge','inquiry','course','newCourse','classes','design','prep','live','grade','materials','capture','share','profile','guide']){
  assert.ok(nav.isSection(nav.parent(p))||p==='capture'&&nav.parent(p)==='brain',p)
  assert.ok(nav.label(p))
 }
 for(const [id,title] of nav.sections){
  const {root,k,document}=await open(id)
  assert.equal(k.page,id)
  assert.ok(root.innerHTML.indexOf('弥帧大脑')>=0&&root.innerHTML.indexOf('弥帧大脑')<root.innerHTML.indexOf('class="tn-menu"'))
  assert.ok(document.title.startsWith(title))
  const items=[...root.innerHTML.matchAll(/<button title="([^"]+)"[^>]+class="tn-nav"[^>]*>/g)]
  assert.deepEqual(items.map(x=>x[1]),sections)
  assert.deepEqual(items.filter(x=>x[0].includes('aria-current="page"')).map(x=>x[1]),[title])
  assert.doesNotMatch(root.innerHTML,/dc-tree|暂时无法打开|d="undefined"/)
 }
})
test('教师导航 | 手机七栏目菜单与五个稳定快捷入口，窄屏不渲染桌面栏',async()=>{
 for(const [id] of nav.sections){
  const {k,root,modal}=await open(id,{width:390})
  assert.doesNotMatch(root.innerHTML,/class="dc-body|class="tn-rail/)
  const bar=root.innerHTML.split('<nav class="mobile"')[1]
  assert.equal((bar.match(/<button /g)||[]).length,5)
  assert.match(bar,/data-a="quick"/)
  await k.handlers.drawer()
  assert.equal((modal.innerHTML.match(/class="tn-nav"/g)||[]).length,7)
  assert.match(modal.innerHTML,/模拟教师设备/)
 }
})
test('教师导航 | 图标折叠、栏宽与主题不改变页面和草稿',async()=>{
 const prefs={slim:true}
 assert.equal(layout(1440,prefs).left,96)
 assert.equal(layout(1440,{...prefs,fold:true}).left,62)
 assert.equal(layout(1440,{...prefs,left:256}).left,256)
 assert.equal(layout(1440,prefs,true,true).right,0)
 for(const w of [781,860,1010,1280,1700]){
  for(const left of [0,88,110,388,480]){
   const q=layout(w,{...prefs,narrowFold:false,left,right:520})
   assert.ok(w-q.left-q.right>=438)
  }
 }
 const {document,k}=await open('resource',{red:true})
 const original=JSON.stringify(k.view.draft)
 assert.equal(document.body.dataset.skin,'red')
 k.handlers.dcTheme()
 assert.equal(document.body.dataset.skin,'blue')
 assert.equal(JSON.stringify(k.view.draft),original)
})
test('教师导航 | 学生、教务和大屏不能用教师栏目链接取得教师视图',async()=>{
 for(const user of ['li','lin','admin','screen']){
  for(const id of ['tasks','activities','resource','assistant','insights','manage','materials']){
   const {root,k}=await open(id,{user})
   assert.doesNotMatch(root.innerHTML,/tn-menu|tn-page|教学资源全景库|资料管理|课程管理|新建课次/)
   if(user!=='screen')assert.equal(k.page,'home')
  }
 }
})
test('资源中心 | 十二入口共用课次稿，未接入的 4 项无写入行为',async()=>{
 const {root,modal,k}=await open('resource')
 assert.equal(nav.libraries.length,12)
 assert.equal(new Set(nav.libraries.map(a=>a.id)).size,12)
 assert.equal((root.innerHTML.match(/class="tn-resource[ "]/g)||[]).length,12)
 assert.equal((root.innerHTML.match(/<small>待接入<\/small>/g)||[]).length,4)
 const before=JSON.stringify(k.view)
 for(const item of nav.libraries){
  if(item.page){assert.ok(nav.routes.includes(item.page));continue}
  k.handlers.tnLibrary({id:item.id})
  if(item.pending){
   assert.match(modal.innerHTML,/待接入/)
   assert.doesNotMatch(modal.innerHTML,/data-a="(?:publish|start|create|grade)"/)
  }
  if(['questions','work'].includes(item.id)){
   assert.match(modal.innerHTML,item.id==='work'?/作业库[\s\S]*已发放与批阅[\s\S]*作业模板/:/题库与作业库/)
   assert.ok(modal.innerHTML.includes(item.id==='work'?k.view.draft.task:k.view.draft.prompt))
  }
 }
 assert.equal(JSON.stringify(k.view),before)
 k.handlers.collect({})
 assert.match(modal.innerHTML,/&quot;to&quot;:&quot;materials&quot;/)
 await k.jump('materials')
 assert.match(root.innerHTML,/统一收件箱/)
 assert.match(root.innerHTML,/草稿中的片段/)
})
test('教师导航 | 无班、未开课和跨班记录，统计只计算当前班级与当前课堂',async()=>{
 const state=M.init({vocational:true,explore:true})
 state.courses[0].classes=[]
 for(const [id] of nav.sections){
  const {root}=await open(id,{state})
  assert.doesNotMatch(root.innerHTML,/暂时无法打开|NaN|undefined|Infinity/)
 }
 const view={releases:[{classId:'A'},{classId:'B'}],campaigns:[{targets:['A']},{targets:['B','C']}],
  classId:'B',klass:{members:['li','lin'],requests:[]},posts:[],resources:[],
  room:{work:{li:{versions:[{feedback:'上一版'},{}],observation:'已回应'},lin:{versions:[{feedback:'完成'}],verification:{}}},questions:[{done:false},{done:true}]}}
 const s=nav.stats(view)
 assert.equal(s.students,2);assert.equal(s.released.length,1);assert.equal(s.released[0].classId,'B')
 assert.equal(s.surveys.length,1);assert.equal(s.submissions,2);assert.equal(s.marked,1)
 assert.equal(s.verified,1);assert.equal(s.questions,1);assert.equal(s.observations,1)
})
test('教师导航 | 通过全局查找可直达各个资源入口，已显示的页面不重复列举',async()=>{
 const {modal,k}=await open('home')
 k.handlers.tnFind()
 const buttons=[...modal.innerHTML.matchAll(/class="tn-result"[^>]*><span>([^<]+)<\/span>/g)].map(m=>m[1])
 for(const {name} of nav.libraries)assert.equal(buttons.filter(t=>t===name).length,1,name)
 assert.match(modal.innerHTML,/课件库 资源中心 PPT/)
 assert.match(modal.innerHTML,/学情调研 学情统计 问卷/)
 assert.match(modal.innerHTML,/考试库<\/span><small>待接入/)
})
test('教师导航 | 在学情统计查看往期课堂后，回到首页或教学活动可继续上课',async()=>{
 let state=M.init({vocational:true,explore:true})
 const ctx={course:'c1',classId:'k1'}
 const apply=(action,data={})=>{
  const result=M.update(state,'teacher',action,data,ctx)
  state=result.state
  if(result.result.roomId)ctx.roomId=result.result.roomId
 }
 apply('publish')
 const id=state.courses[0].releases[0].id
 apply('start',{id});const older=ctx.roomId
 apply('end');apply('start',{id})
 const {k,root}=await open('insights',{state})
 for(const target of ['home','activities']){
  await k.jump('insights')
  await k.changeContext('roomId',older)
  assert.equal(k.page,'insights')
  assert.equal(k.view.room.active,false)
  assert.equal(k.view.roomId,older)
  await k.jump(target)
  assert.equal(k.view.roomId,ctx.roomId)
  assert.equal(k.view.room.active,true)
  assert.match(root.innerHTML,/返回课堂/)
 }
})
test('教师导航 | 自定义课程名和任务内容作为纯文本呈现',async()=>{
 const state=M.init({vocational:true,explore:true})
 const example='<img src=x onerror=alert(1)>'
 Object.assign(state.courses[0].draft,{name:example,lesson:example,task:example,prompt:example})
 for(const [id] of nav.sections){
  const {root}=await open(id,{state})
  assert.doesNotMatch(root.innerHTML,/<img src=x/)
  assert.match(root.innerHTML,/&lt;img src=x/)
 }
})
test('教师导航 | 线上与离线打包同一份脚本和完整主题、手机、栏宽样式',async()=>{
 const single=bundle(),css=source('teacher-nav.css'),app=source('teacher-nav.js')
 for(const marker of ['.tn-shell .dc-top','.tn-shell .tn-rail','.tn-menu button.tn-nav','--tn-banner:','.tn-page .tn-catalog','.tn-phonebar']){
  assert.ok(css.includes(marker),marker)
 }
 assert.ok(single.includes(css)&&single.includes(app))
 assert.equal(single,source('MixClassRoom.html'))
 const files=await (await import('./members/build.mjs')).files()
 for(const name of ['teacher-nav.js','teacher-nav.css','brain.css','brain-store.js','brain.js','lesson-flow.js','lesson-ui.js','lesson.css']){
  assert.equal(files['/examples/kickoff/'+name],source(name))
  assert.ok(source('server.cjs').includes("'"+name+"'"))
 }
})

test('弥帧大脑 | 师生共用课程之上的一级入口，录音拍页只作为采集工具',async()=>{
 for(const user of ['teacher',...M.students]){
  const {root,modal,k}=await open('brain',{user})
  assert.equal(k.page,'brain')
  const html=root.innerHTML
  assert.match(html,/aria-current="page"[^>]*class="mb-entry active"/)
  assert.doesNotMatch(html,/暂时无法打开|d="undefined"|data-switch="classId"|data-switch="roomId"/)
  for(const name of ['随手记','网页链接','拍照存图','导入文件','录音拍页','个人收件箱','资源网站图谱'])assert.ok(html.includes(name),name)
  if(user==='teacher'){
   assert.ok(html.indexOf('mb-entry')<html.indexOf('class="tn-menu"'))
   assert.match(html,/课程收件箱/)
  }else{
   assert.ok(html.indexOf('mb-entry')<html.indexOf('>首页<'))
   assert.doesNotMatch(html,/课程收件箱|关注的来源|资料库|tn-menu/)
   assert.match(html,/私人笔记/)
  }
  k.handlers.quick()
  assert.equal((modal.innerHTML.match(/class="mb-entry/g)||[]).length,1)
  const phone=await open('home',{user,width:390})
  phone.k.handlers.drawer()
  assert.ok(phone.modal.innerHTML.indexOf('mb-entry')>=0&&phone.modal.innerHTML.indexOf('mb-entry')<phone.modal.innerHTML.indexOf('>首页<'))
  assert.doesNotMatch(phone.modal.innerHTML,/录音拍页/)
  const bottom=phone.root.innerHTML.split('<nav class="mobile"').at(-1).split('</nav>')[0]
  assert.equal((bottom.match(/<button/g)||[]).length,5)
 }
 const {root,k,modal}=await open('resource')
 assert.doesNotMatch(root.innerHTML,/录音拍页/)
 k.handlers.tnFind()
 assert.match(modal.innerHTML,/录音拍页 弥帧大脑 录音排页 自动翻页/)
 assert.equal(nav.parent('capture'),'brain')
})
test('弥帧大脑 | 教务、大屏不接受个人收集或录音深链接',async()=>{
 for(const user of ['admin','screen'])for(const page of ['brain','capture']){
  const {root}=await open(page,{user})
  assert.doesNotMatch(root.innerHTML,/mb-entry|弥帧大脑|个人收件箱|开启摄像头|录音拍页|暂时无法打开/)
 }
})

test('教学任务 | 电脑和手机首次进入都展示本课方块，发布两个版本不增加课次',async()=>{
 let state=M.init({vocational:true,explore:true,lessonSamples:true})
 const ctx={course:'c1',classId:'k1'}
 for(let i=0;i<2;i++)state=M.update(state,'teacher','publish',{},ctx).state
 for(const width of [1440,390]){
  const {root,k,modal}=await open('tasks',{state,width})
  const html=root.innerHTML
  assert.equal((html.match(/data-a="lfOpen"/g)||[]).length,4)
  assert.equal((html.match(/data-kind="published"/g)||[]).length,1)
  assert.equal((html.match(/data-a="lfVersions"/g)||[]).length,1)
  assert.match(html,/2401 班 · 已发布/)
  assert.match(html,/新建任务/)
  assert.doesNotMatch(html,/id="lf-overview"/)
  let at=-1
  for(const title of ['景别与叙事信息','双人对话与视线','轴线与机位','多人场面调度']){
   const next=html.indexOf('<h3 title="第 ',at+1)
   assert.ok(next>at&&html.slice(next,html.indexOf('</h3>',next)).includes(title))
   at=next
  }
  k.handlers.lfVersions({id:k.view.planId})
  assert.equal((modal.innerHTML.match(/data-a="snapshot"/g)||[]).length,2)
  assert.equal(k.page,'tasks')
 }
})
test('教学任务 | 每个课次先展示教学流程，再显示环节标签，手机和电脑均保留助手与保存入口',async()=>{
 const state=M.init({vocational:true,explore:true,lessonSamples:true})
 for(const width of [1440,390]){
  const {root,k}=await open('prep',{state,width})
  assert.match(root.innerHTML,/aria-label="教学环节"/)
  assert.match(root.innerHTML,/aria-pressed="true"[^>]*data-a="wOverview"/)
  assert.match(root.innerHTML,/授课流程[\s\S]*BOP1[\s\S]*P2-1[\s\S]*P2-2[\s\S]*P3[\s\S]*S /)
  assert.match(root.innerHTML,/name="prepBook"/)
  assert.match(root.innerHTML,/data-a="wSave"/)
  // Legacy reader for drafts predating the new book format.
  const old=k.studio.legacyPage(k.view)
  const html=typeof old==='string'?old:Object.values(old).join('')
  const tabs=[...html.matchAll(/role="tab" aria-controls="lf-(overview|stage)" aria-selected="(true|false)"[^>]*>.*?<span>([^<]*)<\/span><\/button>/g)]
  assert.deepEqual(tabs.map(t=>t[3]),['教学流程','BOP1','P2-1','P2-2','P3','S'])
  assert.deepEqual(tabs.map(t=>t[2]),['true','false','false','false','false','false'])
  assert.match(html,/id="lf-stage"[^>]* hidden/)
  assert.equal((html.match(/name="lessonFlow"/g)||[]).length,1)
  assert.doesNotMatch(html,/name="flow"/)
  assert.match(root.innerHTML,width>=781?/保存草稿/:/保存/)
  assert.match(html,/data-action="lfAsk"/)
  assert.match(html,/推荐流程/)
  assert.match(html,/课次时长/)
 }
})
test('教学任务 | 自定义命名课次在切换后保持位置，课程与课次筛选相互隔离',async()=>{
 let state=M.init()
 const context={course:'c1',classId:'k1'}
 const apply=(op,params)=>{state=M.update(state,'teacher',op,params,context).state}
 apply('newLesson',{title:'第一份练习',method:'task'})
 const id=state.courses[0].planId
 apply('newLesson',{title:'第二份练习',method:'case'})
 const list=async()=>[...(await open('tasks',{state})).root.innerHTML.matchAll(/<h3 title="([^"]+)"/g)].map(q=>q[1])
 const before=await list()
 apply('switchLesson',{id})
 assert.deepEqual(await list(),before)
 assert(before.indexOf('第一份练习')<before.indexOf('第二份练习'))
 apply('create',{name:'另一门课程'})
 state.courses.reverse()
 const html=(await open('tasks',{state})).root.innerHTML
 assert.equal((html.match(/data-a="lfOpen"/g)||[]).length,1)
 assert.doesNotMatch(html,/第一份练习|第二份练习|轴线与机位/)
})
