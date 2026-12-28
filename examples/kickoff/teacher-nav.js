'use strict'
// Teacher routes are separate from student and projector routes. Every original
// editor keeps its own URL, state, unsaved-change guard and publishing controls.
;(function(K){
const sections=[
 ['home','首页','tHome',['profile','guide']],
 ['tasks','教学任务','tTask',['design','prep']],
 ['activities','教学活动','tActivity',['live']],
 ['resource','资源中心','tStore',['knowledge','materials','share']],
 ['assistant','AI助教','tAI',[]],
 ['insights','学情统计','tStats',['inquiry','grade']],
 ['manage','课程管理','tCourse',['course','classes','structure','graph','newCourse']]
]
const icons=Object.fromEntries(sections.map(([id,text,symbol])=>[id,[text,symbol]]))
icons.brain=['弥帧大脑','mbBrain']
icons.materials=['资料库','box']
const names={course:'课程基本信息',newCourse:'新建课程',structure:'课程标准',graph:'课程图谱',knowledge:'课程知识库',classes:'教学班',
 design:'课程设计',prep:'备课工作台',live:'课堂控制',inquiry:'学情调研',grade:'评价与复盘',capture:'录音拍页',share:'共建审核',profile:'我的',guide:'使用说明'}
const isSection=page=>sections.some(([id])=>id===page)
const routes=['brain','capture',...sections.flatMap(([id,,,children])=>[id,...children])]
const parent=page=>page==='brain'||page==='capture'?'brain':sections.find(([id,,,children])=>page===id||children.includes(page))?.[0]
const label=page=>Object.hasOwn(icons,page)?icons[page][0]:(Object.hasOwn(names,page)?names[page]:'')
const libraries=[
 {id:'chapters',name:'课程章节',symbol:'book',tone:'blue',group:0},
 {id:'graph',name:'课程图谱',symbol:'atlasNet',tone:'teal',group:0,page:'graph'},
 {id:'materials',name:'资料库',symbol:'tFolder',tone:'amber',group:0,page:'materials'},
 {id:'slides',name:'课件库',symbol:'tSlide',tone:'coral',group:0},
 {id:'knowledge',name:'课程知识库',symbol:'library',tone:'purple',group:0,page:'knowledge'},
 {id:'questions',name:'智能题库',symbol:'tQuiz',tone:'purple',group:1},
 {id:'work',name:'作业库',symbol:'tTask',tone:'blue',group:1},
 {id:'exam',name:'考试库',symbol:'docs',tone:'teal',group:1,pending:true},
 {id:'activity',name:'活动库',symbol:'tActivity',tone:'coral',group:2,page:'activities'},
 {id:'practice',name:'AI 实践库',symbol:'cube',tone:'blue',group:2,pending:true},
 {id:'classroom',name:'AI 课堂库',symbol:'tSlide',tone:'purple',group:2,pending:true},
 {id:'agents',name:'AI 智能体库',symbol:'tAI',tone:'teal',group:2,pending:true}
]
function stats(v){
 const room=v.room,work=Object.values(room?.work||{})
 const released=v.releases.filter(r=>r.classId===v.classId)
 return {students:v.klass?.members.length||0,released,pending:v.klass?.requests.length||0,
  submissions:work.filter(w=>w.versions.length).length,marked:work.filter(w=>w.versions.at(-1)?.feedback).length,
  questions:room?.questions.filter(q=>!q.done).length||0,observations:work.filter(w=>w.observation).length,
  verified:work.filter(w=>w.verification).length,posts:v.posts.filter(q=>q.status==='pending').length,
  inbox:v.resources.filter(q=>q.status==='inbox').length,
  surveys:(v.campaigns||[]).filter(c=>c.targets.includes(v.classId))}
}
const spec={sections,routes,parent,label,icons,isSection,libraries,stats}
if(typeof module!=='undefined'&&module.exports){module.exports=spec;return}

const {M,esc,day,btn,go,row,sub,show,handlers,pages,card,tag,para,link,routeURL,opts}=K
Object.assign(paths,{
 tHome:'M3 10.3 12 3l9 7.3V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 tTask:'M8 5H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M8 3h8v4H8zM8 11h8M8 15h3m2 2 1.5 1.5L18 14',
 tActivity:'M2.5 4.5h19v13h-19zM12 17.5V21M8 21h8M10 8l5 3-5 3Z',
 tStore:'M3 11h5l1.5 3h5L16 11h5v9H3zM3 11l2-6h14l2 6M8 2h8M8 8h8',
 tAI:'M12 3v3m-1-3h2M6 6h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3ZM1 11v4m22-4v4M8 11v2m8-2v2m-6 3h4',
 tStats:'M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8Z',
 tCourse:'m12 2 9 5v10l-9 5-9-5V7ZM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5V13',
 tFolder:'M3 5a1 1 0 0 1 1-1h6l2 2h8a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1ZM3 9h18',
 tSlide:'M3 4h18v13H3zM8 21l4-4 4 4M7 13v-2m5 2V8m5 5v-3',
 tQuiz:'M3 4h18v14h-9l-5 3v-3H3zM9.5 9a2.5 2.5 0 1 1 3.4 2.3c-.7.3-.9.6-.9 1.2M12 15h.1'
})
const menu=page=>K.brain.entry(page)+'<nav class="tn-menu" aria-label="教师主导航">'+sections.map(([id,title,symbol])=>
 go(title,id,'tn-nav',symbol).replace('<button ','<button title="'+title+'" aria-label="'+title+'" '+(id===parent(page)?'aria-current="page" ':''))
).join('')+'</nav>'
// A redraw may follow a student submission. Preserve unsent text only in the
// same teacher view, class and lesson. Never send it to storage or the server.
const searchKey=value=>value.replace(/\s+/g,'').toLowerCase()
function keepInput(){
 const selector='main [data-tn-filter],main [data-tn-prompt]'
 const field=K.$(selector),scope=field?.closest('[data-tn-context]')?.dataset.tnContext
 if(!scope)return
 const {value,selectionStart,selectionEnd}=field,focused=field===document.activeElement
 const kind=K.$('main [data-tn-status][aria-pressed="true"]')?.dataset.tnStatus
 return ()=>{
  const el=K.$(selector)
  if(el?.closest('[data-tn-context]')?.dataset.tnContext!==scope)return
  el.value=value
  if(el.hasAttribute('data-tn-filter')){
   if(kind)handlers.tnStatus({kind},el)
   else applyFilter(el)
  }
  if(focused){el.focus({preventScroll:true});el.setSelectionRange(selectionStart,selectionEnd)}
 }
}
const contextKey=()=>esc(JSON.stringify([K.page,K.view.course,K.view.classId,K.view.planId]))
const section=(title,tools,body)=>'<div class="tn-page" data-tn-context="'+contextKey()+'"><div class="tn-heading"><h1>'+title+'</h1><div class="actions">'+tools+'</div></div>'+body+'</div>'
const tile=(symbol,tone='blue')=>'<i class="tn-icon tn-'+tone+'">'+ic(symbol)+'</i>'
const jumpButton=(id,style='soft')=>go(label(id),id,style)
function shortcut(name,symbol,tone,page,action='go',hint=''){
 const content=tile(symbol,tone)+'<span><b>'+esc(name)+'</b>'+(hint?'<small>'+esc(hint)+'</small>':'')+'</span>'
 return btn(name,action,page?{page}:{},'tn-shortcut').replace('<span>'+esc(name)+'</span>',content)
}
// Aggregate only the selected class and classroom. No student-level data
// is sent to the board or to an assistant.
function measures(items){
 return '<div class="tn-numbers">'+items.map(([title,n,id,symbol])=>
  go(title,id,'tn-number',symbol).replace('<span>'+title+'</span>','<span>'+title+'<strong>'+esc(n)+'</strong></span>'+ic('next'))
 ).join('')+'</div>'
}
const units=v=>M.modulesOf(v.draft)
const ready=v=>v.resources.filter(a=>a.status==='ready'&&M.active(a,new Date().toISOString()))
function slate(){
 const sprockets=Array.from({length:15},(_,i)=>'<rect x="'+(12+i*17)+'" y="5" width="9" height="5" rx="1.2"/>').join('')
 return '<svg class="tn-clapper" viewBox="0 -10 430 224" aria-hidden="true" fill="none">'+
 '<defs><linearGradient id="tn-back" x1="0" x2="1" y1="0" y2="1"><stop stop-color="var(--art-low)"/><stop offset="1" stop-color="var(--art-deep)"/></linearGradient>'+
 '<linearGradient id="tn-flap" x2="0.8" y2="1"><stop stop-color="var(--art-deep)"/><stop offset="1" stop-color="var(--art-ink)"/></linearGradient>'+
 '<linearGradient id="tn-glass" x1="0" y1="0" x2=".5" y2="1"><stop stop-color="white" stop-opacity=".94"/><stop offset="1" stop-color="white" stop-opacity=".61"/></linearGradient></defs>'+
 '<g stroke="var(--art-low)" stroke-width="1.2" opacity=".38"><ellipse cx="268" cy="106" rx="143" ry="94" transform="rotate(-22 268 106)"/><ellipse cx="258" cy="100" rx="182" ry="76" transform="rotate(12 258 100)"/></g>'+
 '<g transform="translate(109 114) rotate(-13)" opacity=".46"><rect width="268" height="83" rx="8" fill="var(--art-low)"/><g fill="white">'+sprockets+'<g transform="translate(0 68)">'+sprockets+'</g>'+
 [11,75,139,203].map(x=>'<rect x="'+x+'" y="15" width="56" height="52" rx="3" opacity=".72"/>').join('')+'</g></g>'+
 '<g transform="translate(165 68) rotate(7 80 60)"><rect x="3" y="7" width="165" height="118" rx="15" fill="var(--art-deep)" opacity=".22"/>'+
 '<rect width="164" height="114" rx="12" fill="url(#tn-back)" stroke="white" stroke-opacity=".8" stroke-width="1.5"/>'+
 '<path d="M1 13Q1 1 13 1H152Q163 1 163 12V24H1Z" fill="url(#tn-flap)"/>'+
 '<path d="M24 1H44L28 24H8ZM65 1H85L69 24H49ZM106 1H126L110 24H90ZM145 1H154Q162 1 163 10L153 24H129Z" fill="url(#tn-glass)"/>'+
 '<g transform="rotate(-24 4 8)"><rect x="-1" y="-18" width="165" height="23" rx="5" fill="url(#tn-flap)"/>'+
 '<path d="M7-18H27L43 5H23ZM48-18H68L84 5H64ZM89-18H109L125 5H105ZM130-18H150L164 2V5H146Z" fill="url(#tn-glass)"/></g>'+
 '<circle cx="9" cy="13" r="4" fill="white"/><path d="M16 43V35H28M136 35H148V43M16 92V100H28M136 100H148V92" stroke="white" stroke-opacity=".76" stroke-width="2.4" stroke-linecap="round"/>'+
 '<path d="M70 49Q70 44 75 47L105 64Q110 67 105 70L75 88Q70 91 70 85Z" fill="url(#tn-glass)"/></g>'+
 '<g fill="var(--art-deep)" opacity=".68"><path d="M112 40Q114 53 126 55Q114 57 112 70Q110 57 98 55Q110 53 112 40M369 144Q371 154 380 155Q371 157 369 167Q367 157 358 155Q367 154 369 144"/><circle cx="73" cy="125" r="4"/><circle cx="363" cy="34" r="3"/></g></svg>'
}
function home(v){
 const d=v.draft,s=stats(v),live=v.room?.active,lesson=live?v.version.body:d
 const banner='<section class="tn-hero">'+slate()+'<div class="tn-hero-copy">'+
  '<div class="tn-overline">'+esc(d.major)+' · '+esc(d.type)+'</div><h1>'+esc(d.name)+'</h1>'+
  '<div class="tn-lesson">'+esc(lesson.lesson)+(lesson.minutes?' <span>·　'+esc(lesson.minutes)+' 分钟</span>':'')+'</div>'+
  '<div class="actions">'+go(live?'返回课堂':'继续备课',live?'live':'prep','primary',live?'play':'edit')+
  (live?link('打开大屏',routeURL('screen','screen',true),'screen'):btn('预览发布','preview',{},'','send'))+'</div></div></section>'
 const tools=card('常用功能','<div class="tn-shortcuts">'+[
  ['课程图谱','atlasNet','purple','graph'],['课程标准','book','blue','structure'],['学情调研','kbSurvey','teal','inquiry'],['课程设计','layers','amber','design'],
  ['课堂控制','tActivity','blue','live'],['评价与复盘','tTask','coral','grade'],['课程知识库','library','purple','knowledge'],['多端演练','screen','teal','','switch']
 ].map(args=>shortcut(...args)).join('')+'</div>',btn('自定义','customHome',{},'text','grid'))
 const metrics=measures([['本班学生',s.students,'classes','group'],['待批作品',s.submissions-s.marked,'grade','tTask'],['课堂求助',s.questions,'live','chat'],['待审投稿',s.posts,'share','tFolder']])
 const steps=card('本次教学',row('课次草稿',d.lesson,go('备课','prep','text','next'))+
  row('课次发布',s.released.length?'本班已发布 '+s.released.length+' 个版本':'本班暂无已发布课次',btn('查看','releaseHistory',{},'text','next'))+
  row('课堂活动',live?'进行中':'准备课堂与活动',go('进入','activities','text','next')))
 return '<div class="tn-page tn-home">'+banner+K.toolsHome(v,metrics,steps,tools)+'</div>'
}

function filterBox(title,kind){
 return '<label class="tn-search">'+ic('magnify')+'<input type="search" aria-label="'+title+'" placeholder="'+title+'" data-tn-filter="'+kind+'"></label>'
}
const emptySearch='<p class="tn-none" role="status" data-tn-empty hidden>没有找到匹配项，请换个关键词。</p>'
function applyFilter(field){
 const box=field.closest('[data-tn-scope]')
 if(!box)return
 const term=searchKey(field.value)
 // A bare PPT query still leads to the slide library. Capturing a slide is a different action.
 const q=box.classList.contains('tn-finder')&&/^拍(摄)?ppt$/.test(term)?'录音拍页':term
 const state=box.querySelector('[data-tn-status][aria-pressed=true]')?.dataset.tnStatus
 let count=0
 for(const entry of box.querySelectorAll('[data-tn-match]')){
  const ok=(!state||entry.dataset.kind===state)&&searchKey(entry.dataset.tnMatch).includes(q)
  entry.hidden=!ok
  if(ok)count++
 }
 for(const group of box.querySelectorAll('[data-tn-group]'))group.hidden=!group.querySelector('[data-tn-match]:not([hidden])')
 box.querySelector('[data-tn-empty]').hidden=!!count
}
document.addEventListener('input',e=>{if(e.target.matches('[data-tn-filter]'))applyFilter(e.target)})
handlers.tnStatus=({kind},el)=>{
 const box=el.closest('[data-tn-scope]')
 for(const b of box.querySelectorAll('[data-tn-status]'))b.setAttribute('aria-pressed',b.dataset.tnStatus===kind?'true':'false')
 applyFilter(box.querySelector('input'))
}
pages.tasks=v=>K.lesson.board(v,{section,filterBox,emptySearch})
function actionsGrid(items){
 return '<div class="tn-grid">'+items.map(([id,title,hint,symbol,tone,action])=>shortcut(title,symbol,tone,id,action,hint)).join('')+'</div>'
}
function panel(title,body,extra=''){
 return '<section class="tn-surface"><div class="tn-subtitle"><h2>'+title+'</h2>'+extra+'</div>'+body+'</section>'
}
pages.activities=v=>{
 const s=stats(v),live=v.room?.active
 const current=live?v.version?.body:s.released.at(-1)?.body
 const now=current?row(current.lesson,live?'正在授课 · '+s.questions+' 条未解决求助':'最近发布到本班的课次',go(live?'返回课堂':'进入课堂','live','primary','play'),'screen'):
  row('本班暂未发布课次','可先检查教学设备，发布后再开始课堂。',btn('预览发布','preview',{},'soft'),'screen')
 return section('教学活动',btn('课前设备检查','deviceChecks',{},'','scan')+go('课堂控制','live','primary','play'),
  panel('当前课堂',now)+panel('活动与互动',actionsGrid([
   ['inquiry','学情调研','编排问卷与发放时段','kbSurvey','teal'],
   ['live','课堂提问','开启提问、查看回应','chat','blue'],
   ['live','小组协作','进入课堂分组与指导','group','purple'],
   ['grade','作品讲评','批注、反馈与返修','edit','amber'],
   ['share','师生共建','审核学生的课堂投稿','shield','teal'],
   ['classes','教学班','管理学生名单与入班申请','tCourse','coral']
  ]))+panel('本班活动记录',s.surveys.map(c=>row(c.title||'学情问卷','问卷调研',go('查看调研','inquiry','text'))).join('')+
   (v.history||[]).slice().reverse().map(r=>row('课堂 · '+day(r.started),r.active?'进行中':'已结束',btn('课堂记录','tnRoom',{id:r.id},'text'))).join('')||
   sub('发布问卷或开始授课后，这里显示本班的活动记录。')))
}
function resourceHint(item,v,assets){
 const total=assets.length,ppt=assets.filter(a=>a.format==='PPT').length
 return {chapters:units(v).length+' 个教学模块',graph:'节点与关联',materials:total+' 份可用资料',
 slides:ppt+' 份 PPT',knowledge:'按图谱与类型查找',questions:'本课观察问题',work:(v.deliveries?.filter(t=>t.classId===v.classId).length||0)+' 项发放 · 收件与评价',
 exam:'待接入',activity:'课堂与调研',practice:'待接入',classroom:'待接入',agents:'待接入'}[item.id]
}
const pendingText={exam:'独立组卷、考试场次和试卷保密尚未接入。',practice:'AI 实践训练和过程反馈尚未接入。',classroom:'多环节 AI 课堂编排尚未接入。',agents:'教学智能体配置与授权尚未接入。'}
pages.resource=v=>{
 const s=stats(v),assets=ready(v)
 const tileFor=item=>{
  const hint=resourceHint(item,v,assets)
  return btn(item.name,item.page?'go':'tnLibrary',item.page?{page:item.page}:{id:item.id},'tn-resource'+(item.pending?' tn-pending':''))
   .replace('<button ','<button data-tn-match="'+esc(item.name+' '+hint)+'" ')
   .replace('<span>'+item.name+'</span>',tile(item.symbol,item.tone)+'<span><b>'+item.name+'</b><small>'+esc(hint)+'</small></span>'+ic('next'))
 }
 const blocks=['课程与内容','练习与考核','互动与实践'].map((name,i)=>'<section class="tn-library-group" data-tn-group><h3>'+name+'</h3>'+
  '<div class="tn-library">'+libraries.filter(item=>item.group===i).map(tileFor).join('')+'</div></section>').join('')
 return section('资源中心',go('资料管理','materials','','tFolder')+go('去收集','brain','primary','mbBrain'),
  '<div class="tn-surface tn-catalog" data-tn-scope><div class="tn-subtitle"><h2>教学资源全景库</h2>'+filterBox('查找资源入口','library')+'</div>'+blocks+emptySearch+'</div>'+
  '<div class="tn-strip">'+go('课程收件箱 · '+s.inbox,'materials','text','box')+
  (s.inbox?btn('批量整理','batchDialog',{},'text','layers'):'')+
  go('共建审核 · '+s.posts,'share','text','shield')+'</div>')
}
handlers.tnLibrary=({id})=>{
 const item=libraries.find(a=>a.id===id),v=K.view
 if(!item||!K.teacher())return
 if(id==='work'&&K.studio)return handlers.wJobs({})
 if(item.pending)return show(item.name,tag('待接入')+para(pendingText[id])+sub('此入口仅供界面评审，未创建、发放或修改任何内容。')+
  (id==='exam'?go('查看课次任务','tasks'):go('查看现有助教工具','assistant')))
 if(id==='chapters')return show('课程章节',sub('按课程标准中的教学模块展示。学习章节的独立编排仍待接入。')+
  (units(v).map((u,i)=>row((i+1)+'　'+u.title,u.mode)).join('')||sub('请先编写教学模块。'))+
  '<div class="actions">'+jumpButton('structure')+jumpButton('design','primary')+'</div>')
 if(id==='slides'){
  const ppt=ready(v).filter(a=>a.format==='PPT')
  return show(item.name,sub('来自资料库的可用 PPT，可引用到当前备课草稿。')+
   (ppt.map(a=>row(a.title,a.source,K.studio?btn('加入备课环节','wSelectFile',{id:a.id},'soft','plus'):v.draft.resourceIds.includes(a.id)?tag('已引用','green'):btn('引用到草稿','link',{id:a.id},'soft'))).join('')||sub('还没有可用 PPT。'))+
   '<div class="actions">'+jumpButton('materials')+jumpButton('prep','primary')+'</div>')
 }
 if(id==='questions'||id==='work'){
  const key=id==='questions'?'prompt':'task'
  const bodies=[v.draft,...v.plans.map(p=>p.body)]
  return show('题库与作业库','<div class="tn-switch">'+['questions','work'].map(key=>btn(libraries.find(q=>q.id===key).name,'tnLibrary',{id:key},id===key?'soft':'text')).join('')+'</div>'+
   sub('这里汇总课次草稿中的'+(key==='task'?'实践任务':'观察问题')+'，独立建题和组卷待接入。')+
   bodies.map((d,i)=>row(d.lesson,d[key]||'尚未填写',i===0?go('编辑','prep','text'):btn('切换备课','switchLesson',{id:v.plans[i-1].id,to:'prep'},'text'))).join('')+
   '<div class="actions">'+jumpButton('tasks')+go('查看批阅','grade','primary')+'</div>')
 }
}

const suggestionKinds=[
 {match:/图谱|岗位/,title:'课程图谱',page:'graph',text:'从岗位任务出发，核对课程能力与知识、技能的支撑关系。'},
 {match:/标准|目标|思政/,title:'起草课程标准',page:'structure',text:'先补充岗位要求，再分别检查技能、知识、素质和思政目标。'},
 {match:/问卷|调研|习惯|学情/,title:'设计学情问卷',page:'inquiry',text:'先了解学生的已有经验和学习习惯，再调查 AI 的使用方式与独立完成任务的能力。'},
 {match:/资料|资源|知识库|案例|课件/,title:'查找教学资料',page:'knowledge',text:'可以从课程模块或知识点出发，用格式和用途缩小查找范围。'},
 {match:/设计|单元|计划/,title:'设计教学单元',page:'design',text:'结合课标和学情安排单元，先确定授课流程，再为每一步选资源和活动。'},
 {match:/评价|批阅|复盘|成绩/,title:'查看评价与复盘',page:'grade',text:'先查看课堂提交和反馈，再决定哪些改进记录需要带入备课。'},
 {match:/发布|上课|课堂/,title:'检查课堂准备',page:'activities',text:'先核对课次的发布版本、教学班与课堂设备。开始授课前请再次确认。'}
]
pages.assistant=v=>section('AI助教',K.agent?.settingsBtn()||tag('本机规则 · 不外发资料'),
 '<section class="tn-ask"><div class="tn-spark">'+ic('ai')+'</div><h2>这节课想先准备什么？</h2>'+
 '<p>'+esc(v.draft.name)+'　/　'+esc(v.draft.lesson)+'</p>'+
 '<div class="tn-compose"><textarea data-tn-prompt aria-label="教学需求" maxlength="240" rows="3" placeholder="输入教学需求，例如帮我安排小组实践…"></textarea>'+
 '<div class="tn-send">'+btn('融合备课','fusion',{},'text','layers')+btn('获取建议','tnAsk',{},'primary','sendUp')+'</div></div>'+
 '<div class="tn-prompts">'+['完善课程标准','设计学情问卷','查找教学案例','设计教学单元'].map(q=>btn(q,'tnAsk',{q})).join('')+'</div>'+
 sub('此处依照本机关键词推荐工具和起步建议。草稿、任务和学生状态仅在你确认后改变。')+'</section>')
handlers.tnAsk=({q})=>{
 const input=K.$('[data-tn-prompt]')
 if(!K.teacher()||!input)return
 const question=(q||input.value).trim()
 if(!question){input.focus();return K.note('请先填写教学需求')}
 if(q)input.value=q
 const item=suggestionKinds.find(x=>x.match.test(question))
 const d=K.view.draft
 show('教学建议',tag('本机规则')+para(question)+
  (item?row(item.title,item.text,go('打开',item.page,'primary','arrow')):
   row('围绕「'+d.lesson+'」组织实践','让学生先提交一个观察证据，再围绕「'+(d.task||d.goal||'本课任务')+'」开展小组讨论，最后安排独立验证。'))+
  '<div class="actions">'+btn('带入融合备课','tnFusion',{},'soft','layers')+btn('暂不处理','close',{},'text')+'</div>')
}
handlers.tnFusion=()=>{
 const input=K.$('[data-tn-prompt]')
 if(!input||!K.teacher())return
 handlers.fusion()
 const field=K.$('#modal [name=need]')
 if(field)field.value=input.value.trim().slice(0,field.maxLength)
}
pages.insights=v=>{
 const s=stats(v),r=v.room,n=r?.roster?.length??s.students
 const lines=[['课堂回应',s.observations,n],['个人提交',s.submissions,n],['完成批阅',s.marked,s.submissions],['独立验证提交',s.verified,n]]
 const bars=lines.map(([title,value,total])=>'<div class="tn-measure"><span>'+title+'</span>'+
  '<progress aria-label="'+title+'" max="'+(total||1)+'" value="'+value+'"></progress><b>'+value+' / '+total+'</b></div>').join('')
 const roomPick=(v.history||[]).length>1?'<select data-switch="roomId" aria-label="选择课堂">'+K.opts(v.history.map((q,i)=>[q.id,'课堂 '+(i+1)+(q.active?' · 进行中':' · '+day(q.started))]),v.roomId)+'</select>':''
 return section('学情统计',btn('学情分析','qixOpen',{},'soft','stats')+jumpButton('inquiry','')+go('评价与复盘','grade','primary','stats'),
  measures([['本班学生',s.students,'classes','group'],['本班问卷',s.surveys.length,'inquiry','kbSurvey'],['授课记录',v.history.length,'live','tActivity'],['待批作品',s.submissions-s.marked,'grade','edit']])+
  panel('课堂学情',r?sub((v.version?.body?.lesson||'课堂')+' · '+day(r.started)+' · 仅教师可见')+bars:
   K.blank('本班暂无课堂数据','开始授课后，可按课堂查看回应、提交与批阅进度。',go('查看教学活动','activities')),roomPick)+
  panel('学情调研',row('问卷与回收分析',s.surveys.length?'本班共 '+s.surveys.length+' 份问卷，查看分题统计与学习需求。':'了解学习基础、学习习惯和 AI 应用能力。',go('打开调研','inquiry','soft'),'kbSurvey')))
}
pages.manage=v=>{
 const d=v.draft
 return section('课程管理',btn('切换课程','dcCourse',{},'','library')+btn('新建课程','newCourse',{},'primary','plus'),
  panel('课程建设',actionsGrid([
   ['course','课程基本信息',d.name,'docs','blue'],
   ['graph','课程图谱','岗位、能力与教学要点','atlasNet','purple'],
   ['structure','课程标准',d.standard.length+' 节 · '+units(v).length+' 个教学模块','book','teal'],
   ['knowledge','课程知识库','管理课程内容来源','library','amber'],
   ['inquiry','学情调研','问卷、发放与回收','kbSurvey','blue'],
   ['design','课程设计','整体设计、授课计划与单元','layers','coral']
  ]))+
  panel('教学班',v.classes.map(c=>row(c.name,[c.term,c.members.length+' 名学生',c.requests.length?c.requests.length+' 条入班申请':''].filter(Boolean).join(' · '),
   btn('管理','tnClass',{id:c.id},'soft'),'group')).join('')||sub('可以先完成课程设计，发布时再选择教学班。'),btn('新增教学班','newClass',{},'text','plus'))+
  panel('课程使用',row('课次与发布','核对草稿和已发布版本，或补充接收班级。',btn('发布记录','releaseHistory',{},'text')+jumpButton('tasks'),'send')))
}
handlers.tnClass=({id})=>{
 if(!K.teacher()||!K.view.classes.some(c=>c.id===id))return
 return K.changeContext('classId',id,'classes')
}
handlers.tnRoom=({id})=>{
 if(!K.teacher()||!K.view.history.some(r=>r.id===id))return
 return K.changeContext('roomId',id,'live')
}
handlers.tnFind=()=>{
 if(!K.teacher())return
 const result=(title,group,action,p,aliases='')=>btn(title,action,p,'tn-result')
  .replace('<button ','<button data-tn-match="'+esc([title,group,aliases].join(' '))+'" ')
  .replace('</button>','<small>'+esc(group)+'</small></button>')
 const extra={brain:'随手记 网页 资料收集 拍照 图片 文件 音频 来源 个人空间 第二大脑',capture:'录音排页 自动翻页 拍幻灯片',tasks:'课次 发布',materials:'收件箱 资料管理 素材',grade:'评分 批改 成绩',inquiry:'问卷',live:'上课 授课',classes:'班级'}
 const list=routes.filter(p=>p!=='newCourse'||!['structure','prep','graph','knowledge','inquiry','design'].includes(K.page))
 show('查找功能','<div class="tn-finder" data-tn-scope>'+filterBox('输入功能名，如备课、图谱','page')+
  '<div class="tn-results">'+list.map(p=>{
   const title=label(p),group=isSection(p)||p==='brain'?'':label(parent(p))
   return result(title,group,p==='newCourse'?'newCourse':'go',p==='newCourse'?{}:{page:p},extra[p])
  }).join('')+libraries.filter(q=>q.name!==label(q.page)).map(q=>
   result(q.name,q.pending?'待接入':'资源中心',q.page?'go':'tnLibrary',q.page?{page:q.page}:{id:q.id},q.id==='slides'?'PPT':'')
  ).join('')+'</div>'+emptySearch+'</div>')
 K.$('.tn-finder input')?.focus()
}
Object.assign(paths,{
 tnGear:'M9 4l.5-2h5l.5 2 2.1 1.2 2.2-.5 2.5 4.2-1.6 1.6v3l1.6 1.6-2.5 4.2-2.2-.5L15 20l-.5 2h-5L9 20l-2.1-1.2-2.2.5-2.5-4.2 1.6-1.6v-3L2.2 8.9l2.5-4.2 2.2.5L9 4zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 tnSwitch:'M3 8h17l-4-4M21 16H4l4 4'
})
function preferences(){
 const pc=K.desktop.enabled(K.user),blue=K.desktop.appearance()==='蓝白'
 return '<div class="tn-general"><h3>外观与布局</h3>'+
  row(pc?'主题配色':'电脑端配色','当前使用'+(blue?'蓝白':'红黑')+'主题',btn('切换为'+(blue?'红黑':'蓝白'),'tnTheme',{},'soft','color'))+
  (pc?row('工作区布局','左右分隔线可拖动调整，双击恢复默认宽度。',btn('布局与专注','dcLayout',{},'text','panel')):'')+
  '<h3>账户与帮助</h3>'+row(K.who(K.user),'当前为教师试用身份',btn('切换测试身份','switch',{},'text','tnSwitch'))+
  row('使用说明','查看教师工作台操作指引。',go('打开说明','guide'))+'</div>'
}
handlers.tnTheme=()=>{
 handlers.dcTheme()
 const general=K.$('#modal .tn-general')
 if(general)general.outerHTML=preferences()
}
handlers.tnSettings=({tab='general'}={})=>{
 if(K.agent?.enabled())return handlers.agConfig({tab})
 show('设置',preferences()+'<h3>大模型 API 与语音输入</h3>'+sub('当前版本仅提供本机模板。请在本机教师服务中配置模型和听写，密钥只保留在该服务的内存中。'))
}
let closeAccount
handlers.tnAccount=(p,el)=>{
 if(closeAccount){closeAccount();return}
 const box=document.createElement('div'),ctl=new AbortController()
 box.className='tn-user-menu';box.setAttribute('role','dialog');box.setAttribute('aria-label','教师账户')
 box.innerHTML='<div>'+ic('person')+'<strong>'+esc(K.who(K.user))+'</strong><small>教师</small></div>'+
  btn('设置','tnSettings',{},'text','tnGear')+
  btn('大模型 API','tnSettings',{tab:'model'},'text','ai')+
  btn('使用说明','go',{page:'guide'},'text','info')+
  btn('切换测试身份','switch',{},'text','tnSwitch')
 document.body.append(box)
 el.setAttribute('aria-expanded','true')
 const r=el.getBoundingClientRect()
 box.style.left=Math.max(8,Math.min(innerWidth-box.offsetWidth-8,r.left))+'px'
 box.style.top=Math.max(8,Math.min(innerHeight-box.offsetHeight-8,r.top>innerHeight/2?r.top-box.offsetHeight-6:r.bottom+6))+'px'
 const listen=(target,event,f)=>target.addEventListener(event,f,{signal:ctl.signal})
 const close=closeAccount=()=>{
  ctl.abort();box.remove();el.setAttribute('aria-expanded','false');closeAccount=null
 }
 listen(document,'pointerdown',e=>{if(!el.contains(e.target)&&!box.contains(e.target))close()})
 listen(document,'keydown',e=>{if(e.key==='Escape'){close();el.focus()}})
 listen(document,'focusin',e=>{if(!box.contains(e.target)&&!el.contains(e.target))close()})
 listen(box,'click',e=>{if(e.target.closest('button'))close()})
 listen(window,'resize',close)
 box.querySelector('button').focus({preventScroll:true})
}
function drawer(page){
 return menu(page)+'<div class="tn-drawer-tools">'+btn('查找功能','tnFind',{},'text','magnify')+
  (page==='home'?btn('自定义首页','customHome',{},'text','grid'):'')+
  '<select data-switch="device" aria-label="模拟教师设备">'+opts(['电脑','手机','Pad'],K.ctx.device)+'</select></div>'
}
function phone(page,courses,classes,rooms,content,bottom){
 const courseOnly=['brain','capture','newCourse','course','structure','prep','graph'].includes(page)
 const history=['live','grade'].includes(page)?rooms:''
 const top='<div class="bar tn-phonebar"><div class="location">'+
  btn('菜单','drawer',{},'drawer square','grid').replace('<button ','<button title="教师导航" aria-label="教师导航" ')+
  courses+(courseOnly?'':classes)+'</div>'+btn(K.who(K.user),K.user==='teacher'?'tnAccount':'switch',{},'tn-phone-user','person')+'</div>'
 return '<div class="workspace">'+top+(history?'<div class="tn-phone-room">'+history+'</div>':'')+
  '<div id="fresh"></div><div id="editAlert"></div><main id="main" tabindex="-1">'+content+'</main></div>'+
  '<nav class="mobile" aria-label="手机快捷入口">'+bottom+'</nav>'
}
K.teacherNav={...spec,menu,drawer,phone,home,keepInput,preferences,closeMenu:()=>closeAccount?.()}
})(globalThis.Kickoff)
