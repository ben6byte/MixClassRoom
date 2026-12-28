'use strict'
;(function(M){
const $=s=>document.querySelector(s), root=$('#root'),modal=$('#modal')
const esc=x=>String(x??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const data=x=>esc(JSON.stringify(x||{})), day=t=>t?new Date(t).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):''
const fields=(label,s,desc='')=>'<label><span>'+esc(label)+'</span>'+s+(desc?'<small>'+esc(desc)+'</small>':'')+'</label>'
const input=(k,title,v='',type='text',max=90,req=true)=>fields(title,'<input name="'+k+'" type="'+type+'" maxlength="'+max+'" value="'+esc(v)+'" '+(req?'required':'')+'>')
const area=(k,title,v='',max=1600,req=true,rows=3)=>fields(title,'<textarea rows="'+rows+'" name="'+k+'" maxlength="'+max+'" '+(req?'required':'')+'>'+esc(v)+'</textarea>')
const opts=(items,v)=>items.map(t=>{const [id,name]=Array.isArray(t)?t:[t,t];return '<option value="'+esc(id)+'" '+(String(id)===String(v)?'selected':'')+'>'+esc(name)+'</option>'}).join('')
const select=(k,label,items,v)=>fields(label,'<select name="'+k+'">'+opts(items,v)+'</select>')
const check=(k,label,on=false)=>'<label class="check"><input type="checkbox" name="'+k+'" '+(on?'checked':'')+'>'+esc(label)+'</label>'
const btn=(label,action,p={},style='',icon='')=>'<button type="button" class="'+style+'" data-a="'+action+'" data-p="'+data(p)+'">'+(icon?ic(icon):'')+'<span>'+esc(label)+'</span></button>'
const go=(label,page,style='soft',icon='')=>btn(label,'go',{page},style,icon)
const submit=(s,icon='')=>'<button type="submit" class="primary">'+(icon?ic(icon):'')+esc(s)+'</button>'
const form=(action,body,label,p={},cls='')=>'<form class="'+cls+'" data-action="'+action+'" data-p="'+data(p)+'">'+body+(label?submit(label):'')+'</form>'
const card=(title,body,extra='',cls='')=>'<section class="card '+cls+'">'+(title||extra?'<header><h2>'+esc(title)+'</h2>'+extra+'</header>':'')+body+'</section>'
const tag=(label,tone='')=>'<span class="tag '+tone+'">'+esc(label)+'</span>'
const para=(s,cls='')=>'<p class="'+cls+'">'+esc(s)+'</p>',sub=s=>para(s,'sub')
const row=(title,detail='',actions='',symbol='')=>'<div class="row">'+(symbol?'<i class="tile">'+ic(symbol)+'</i>':'')+'<div class="grow"><strong>'+esc(title)+'</strong>'+(detail?sub(detail):'')+'</div><div class="actions">'+actions+'</div></div>'
const h=(title,detail='',right='')=>'<div class="heading"><div><h1>'+esc(title)+'</h1>'+sub(detail)+'</div><div class="actions">'+right+'</div></div>'
const blank=(title,tip,buttons='')=>'<div class="blank">'+ic('layers')+'<h3>'+esc(title)+'</h3>'+sub(tip)+buttons+'</div>'
const grid=(...bodies)=>'<div class="grid">'+bodies.join('')+'</div>'
const duo=(a,b)=>'<div class="duo"><div>'+a+'</div><div>'+b+'</div></div>'
const link=(title,url,icon='arrow')=>'<a class="btn" target="_blank" rel="noopener" href="'+esc(url)+'">'+ic(icon)+esc(title)+'</a>'
const icons={brain:['弥帧大脑','mbBrain'],knowledge:['课程知识库','library'],webmap:['资源网站图谱','kbGlobe'],inquiry:['学情调研','kbSurvey'],design:['课程设计','layers'],home:['首页','home'],graph:['课程图谱','atlasNet'],course:['课程信息','library'],newCourse:['新建课程','plus'],structure:['课程标准','book'],classes:['教学班','group'],prep:['备课','edit'],live:['课堂','play'],grade:['评价与复盘','stats'],resource:['资源中心','box'],share:['共建审核','shield'],profile:['我的','person'],learn:['自主学习','play'],help:['答疑','chat'],group:['小组','group'],work:['作业','edit'],verify:['独立验证','tick'],library:['个人知识库','box'],admin:['教务','stats'],guide:['使用说明','note'],capture:['录音拍页','mic']}
const pages={},handlers={},after={},enhance={},K=globalThis.Kickoff={M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance}
const portable=location.protocol==='file:'||!!document.querySelector('meta[name="mix-offline"]')
const [pageHash,hashQuery='']=location.hash.slice(1).split('?')
const params=new URLSearchParams(portable&&hashQuery?hashQuery:location.search)
const key='mixclass.preview22.local',shared=params.get('shared')==='1'&&!portable
K.portable=portable
K.invited=false
K.prepTrial=true
if(portable&&'scrollRestoration' in history)history.scrollRestoration='manual'
K.initialMap={kind:params.get('map'),id:params.get('node'),matrix:params.get('matrix')==='1'}
K.libraryStart={tab:params.get('tab'),kind:params.get('facet'),node:params.get('focus'),unit:params.get('unit'),site:params.get('site')}
K.inquiryPart=pageHash==='inquiry'?params.get('part'):''
K.initialWhole=params.get('view')==='full'
let user=Object.hasOwn(M.actors,params.get('as'))||M.registrar.dynamic(params.get('as'))?params.get('as'):'teacher'
const ctx={runId:shared?params.get('run')||'':'',course:params.get('course')||'',classId:params.get('classId')||'',roomId:params.get('roomId')||'',device:innerWidth<700?'手机':innerWidth<1050&&matchMedia('(pointer:coarse)').matches?'Pad':'电脑'}
const deviceKey='mix.classroom.preview-device'
let manualDevice=''
if(portable)try{manualDevice=sessionStorage.getItem(deviceKey)||''}catch{}
// An explicit lesson, survey or graph link wins. Otherwise each role owns its home.
let page=pageHash||'home',view,dirty=false,changed=false,saving=false,painted=0,errors=0,noticeId
const teacher=()=>user==='teacher',student=()=>M.students.includes(user)||M.registrar.dynamic(user)
const who=id=>{
 const people=view?.registry?.people,profile=people?.find(x=>x.id===id)
 if(profile&&people.some(x=>x.id!==id&&x.name===profile.name))return profile.name+' · '+profile.number
 return M.actors[id]||profile?.name||(view?.user===id&&view?.studentName)||view?.classmates?.[id]||'同学'
}
const routeURL=(as,p='home',fixed=false)=>{
 const q=new URLSearchParams({as,course:ctx.course,classId:ctx.classId,...(fixed?{roomId:ctx.roomId}:{}),...(shared?{shared:1,run:ctx.runId}:{})})
 if(p==='knowledge'&&as==='teacher')K.kb?.route(q)
 if(p==='graph'&&as==='teacher')K.atlas?.route(q)
 if(p==='structure'&&as==='teacher'&&K.editor?.whole())q.set('view','full')
 return portable?'#'+p+'?'+q:'?'+q+'#'+p
}
function note(msg){clearTimeout(noticeId);$('#notice').textContent=msg;noticeId=setTimeout(()=>$('#notice').textContent='',3900)}
function show(title,body){
 modal.innerHTML='<header><h2>'+esc(title)+'</h2>'+btn('关闭','close',{},'square','cross')+'</header>'+body
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
let tempState=null
function inMemory(state){
 tempState=state
 const banner=$('#connectionAlert')
 banner.hidden=false;banner.textContent='浏览器限制本地存储，本次修改仅保留在当前窗口。请在窗口内切换试用身份。'
 return state
}
function load(){
 if(tempState)return tempState
 let raw
 try {raw=localStorage.getItem(key)}
 catch {
  if(!portable)throw Error('请允许浏览器保存本机数据。')
  return inMemory(M.init({vocational:true,explore:true,lessonSamples:true}))
 }
 if(!raw)return M.init({vocational:true,explore:true,lessonSamples:true})
 try{return JSON.parse(raw)}catch{throw Error('本机记录无法读取，原记录已保留。请换用其他浏览器试用。')}
}
let serviceState='ready',polling=false
K.scoped=body=>body?'<div class="needsLive">'+body+'</div>':''
function connection(state){
 if(state===serviceState)return
 serviceState=state
 if(state!=='ready')document.documentElement.classList.add('scopeLost')
 const box=$('#connectionAlert')
 box.hidden=state==='ready'
 if(state==='ready'){
  box.replaceChildren()
  if(user!=='screen')note('已恢复连接，请核对当前课堂和提交状态。')
  return
 }
 const restarted=state==='newRun'
 if(user==='screen'){
  box.hidden=true
  root.innerHTML='<main>'+blank(restarted?'本轮演练已结束':'正在重新连接',restarted?'请由教师从当前课堂重新打开大屏。':'暂时停止展示，等待核对课堂与授权。')+'</main>'
  return
 }
 const msg=restarted?'服务已重启。旧窗口停止写入，请先保留未交文字，再进入新一轮。':'本机联动暂时中断。尚未确认送达，请保留本页并在恢复后核对。'
 box.innerHTML='<span>'+esc(msg+(student()?' 授权资料和公共画面已暂停展示。':''))+'</span>'+btn(restarted?'重新进入':'重新核对',restarted?'newRun':'reconnect',{},'soft')
}
function disconnected(e){
 if(!shared||(!e?.unreachable&&e?.code!=='newRun'))return false
 connection(e.code==='newRun'?'newRun':'offline')
 return true
}
async function remote(path,payload){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000)
 try{
  const response=await fetch('/local/'+path,{method:'POST',headers:{'Content-Type':'application/json',...K.agent?.headers()},body:JSON.stringify({user,context:ctx,...payload}),cache:'no-store',signal:controller.signal})
  const result=await response.json()
  if(!response.ok)throw Object.assign(Error(result.error||'本机服务无法完成操作'),{code:result.code})
  return result
 }catch(e){
  if(e instanceof TypeError||e.name==='AbortError'||e instanceof SyntaxError)
   throw Object.assign(Error('连接中断，未确认送达。请恢复连接后核对记录。'),{unreachable:true})
  throw e
 }finally{clearTimeout(timer)}
}
function navigation(){
 return teacher()?(K.teacherNav?.routes||['brain','capture','home','graph','course','newCourse','structure','classes','knowledge','inquiry','design','prep','live','grade','resource','share','profile','guide']):student()?['brain','capture','home','course','webmap','inquiry','live','learn','help','group','work','verify','library','profile','guide']:['home','profile','guide']
}
function nav(items,bottom=false){
 return items.filter(id=>id!=='capture').filter(id=>id!=='newCourse'||!['structure','prep','graph','knowledge','inquiry','design'].includes(page)).map(id=>{
  if(id==='brain')return K.brain?.entry(page)||''
  if(id==='quick')return btn(teacher()?'新建':'助学','quick',{},'mainBtn',teacher()?'plus':'ai')
  const [label,icon]=icons[id]
  if(bottom&&teacher()&&id==='course')return go('课程','manage',K.teacherNav?.parent(page)==='manage'?'active':'','library')
  if(bottom&&teacher()&&id==='resource')return go('知识','resource',K.teacherNav?.parent(page)==='resource'?'active':'','box')
  return go(bottom&&id==='resource'?'知识':bottom&&id==='group'?'协作':label,id,page===id?'active':'',icon)
 }).join('')
}
function shell(content){
 const mobile=teacher()?['home','course','quick','resource','profile']:student()?['home','course','quick','group','profile']:['home','profile','guide']
 const personal=['brain','capture'].includes(page)
 const authoring=teacher()&&['newCourse','course','structure','prep','graph','knowledge','inquiry','design'].includes(page)
 const catalog=view.catalog,course=catalog.find(c=>c.id===view.course)
 const courses='<select data-switch="course" aria-label="选择课程">'+opts(catalog.map(c=>[c.id,c.name]),view.course)+'</select>'
 const classes=course.classes.length?'<select data-switch="classId" aria-label="选择教学班">'+opts(course.classes.map(k=>[k.id,k.name+' · '+k.term]),view.classId)+'</select>':''
 const history=view.history||[]
 const rooms=history.length>1?'<select data-switch="roomId" aria-label="选择课堂">'+opts(history.map((q,i)=>[q.id,'课堂 '+(i+1)+(q.active?' · 进行中':' · '+day(q.started))]),view.roomId)+'</select>':''
 if(K.desktop?.enabled(user))return K.desktop.shell({page,content,view,courses,classes,rooms,shared,icons})
 if(teacher()&&K.teacherNav)return K.teacherNav.phone(page,courses,classes,rooms,content,nav(mobile,true))
 return '<aside>'+brand+'<div class="major">AI微短剧创作 · 微专业</div><nav>'+nav(navigation())+'</nav><div class="sidefoot">'+tag(shared?'本机联动':'本地示例','green')+sub('仅使用虚构数据')+'</div></aside>'+
 '<div class="workspace"><div class="bar"><div class="location">'+btn('菜单','drawer',{},'drawer square','grid')+courses+(personal?'':authoring?['knowledge','inquiry','design'].includes(page)?classes:'':classes+rooms)+'</div><div class="right">'+(user==='teacher'?'<select data-switch="device" aria-label="模拟教师设备">'+opts(['电脑','手机','Pad'],ctx.device)+'</select>':'')+
 btn(who(user),'switch',{},'identity','person')+'</div></div><div id="fresh"></div><div id="editAlert"></div><main tabindex="-1">'+content+'</main></div><nav class="mobile">'+nav(mobile,true)+'</nav>'
}
function redraw(top=false){
 const restoreInput=teacher()&&K.teacherNav?.keepInput()
 K.teacherNav?.closeMenu?.();K.surveyChat?.detach()
 dirty=changed=false
 K.dispose?.();K.dispose=null
 if(user!=='screen'&&(!navigation().includes(page)||!Object.hasOwn(pages,page)))page='home'
 document.body.className=(user==='screen'?'projector ':teacher()?'teacher-view ':'')+'page-'+page
 if(portable&&teacher()&&K.desktop&&!view.room?.active&&['newCourse','course','structure','prep','classes','graph','knowledge','inquiry','design'].includes(page)){
  ctx.device=K.desktop.authorDevice(innerWidth,matchMedia('(pointer:coarse)').matches,manualDevice)
 }
 K.desktop?.prepare(user,page)
 if(user==='screen')root.innerHTML='<main>'+pages.screen(view)+'</main>'
 else{
  root.innerHTML=shell(pages[page](view))
  if(restoreInput)restoreInput()
 }
 try{history.replaceState(null,'',routeURL(user,page,!!ctx.roomId))}catch(e){if(!portable)throw e}
 document.title=(user==='screen'?'公共大屏':(teacher()&&K.teacherNav?.label(page))||icons[page]?.[0]||'工作台')+' · 弥帧上课'
 if(top)window.scrollTo(0,0)
 if(user!=='screen'){K.page=page;enhance[page]?.(view);dirty=!!K.brain?.dirty()||K.edits.reconcile()||!!K.formsDirty?.()||!!K.designDirty?.();K.desktop?.mount(view,page);K.standardFields?.restore();K.editor?.restore();K.atlas?.restore();K.lesson?.restore();K.studio?.mount()}
 K.studio?.hydrate?.()
 K.authorChat?.mount(user,page)
 if(serviceState==='ready')document.documentElement.classList.remove('scopeLost')
}
function stale(){
 changed=true
 const fresh=$('#fresh')
 if(modal.open&&!modal.querySelector('.modalSync')){
  const banner=document.createElement('div')
  banner.className='modalSync'
  banner.innerHTML=sub('已有新记录。可先核对再继续填写。')+btn('核对更新','rebaseModal',{},'soft')
  modal.querySelector('header')?.after(banner)
 }
 if(fresh)fresh.innerHTML='有新的课堂记录，已保留当前输入。'+btn('载入新版并保留输入','syncEdits',{},'soft')
}
const readView=()=>shared?remote('view'):M.stateFor(load(),user,ctx.course,ctx.classId,ctx.roomId)
function audienceChanged(next){
 const old=view
 return old&&student()&&(
  old.member!==next.member||JSON.stringify(old.studio)!==JSON.stringify(next.studio)||K.surveyStatusChanged?.(old,next)||JSON.stringify(old.webSites)!==JSON.stringify(next.webSites)||old.pre?.canEdit!==next.pre?.canEdit||old.pre?.issued!==next.pre?.issued||old.room?.active!==next.room?.active||
  old.room?.questionId!==next.room?.questionId||
  old.room?.answers!==next.room?.answers||
  JSON.stringify([old.board,old.materials,old.version?.files,old.latest?.files,old.assigned])!==
  JSON.stringify([next.board,next.materials,next.version?.files,next.latest?.files,next.assigned]))
}
async function refresh(top=false,poll=false){
 if(K.busy||serviceState==='newRun'||(poll&&page==='capture'&&view))return
 const index=++painted
 try{
  const next=await readView()
  if(index!==painted||K.busy||(poll&&page==='capture'))return
  if(shared&&next.runId)ctx.runId=next.runId
  const recovered=errors||serviceState!=='ready';errors=0
  if(shared)connection('ready')
  if(poll&&student()&&view?.course===next.course&&view.classId===next.classId)K.surveyNotice?.(view,next)
  if(poll&&!recovered&&next.revision===view?.revision&&JSON.stringify(next)===JSON.stringify(view))return
  // Permission changes take precedence over the ordinary stale-edit banner.
  // Hide already-rendered rosters and materials. Do not submit pending text.
  const sameClass=view&&view.course===next.course&&view.classId===next.classId
  const lostRoster=user==='admin'&&view?.registry?.people&&
   (!next.registry?.people||view.registry.mode==='edit'&&next.registry.mode!=='edit'||
    view.registry.people.some(p=>!next.registry.people.some(q=>q.id===p.id)))
  const lostSeat=student()&&view?.member&&!next.member
  if(poll&&sameClass&&(lostRoster||lostSeat)){
   if(modal.open)modal.close()
   modal.replaceChildren()
   view=next;Object.assign(K,{view,user,page,shared})
   Object.assign(ctx,{course:view.course,classId:view.classId,roomId:view.roomId})
   redraw(true)
   note(lostRoster?'本班授权或名单已变化，已重新核对可见范围。':'本班修读已变更，原班教学内容已关闭。')
   return
  }
  if(poll&&user!=='screen'&&(dirty||modal.open||saving||K.busy)){
   // Background intake is independent of the editable classroom revision.
   if(!recovered&&K.agent?.enabled()&&view?.revision===next.revision&&!audienceChanged(next))return
   if(!saving&&!K.busy&&audienceChanged(next)&&view.roomId===next.roomId){
    const prior=view
    if(view.room?.questionId!==next.room?.questionId)K.edits.keepPreviousQuestion()
    view=next;K.view=view;redraw()
    if(modal.open&&!K.studio?.syncStudentDialog?.(prior,next))stale()
    return
   }
   if(recovered&&!audienceChanged(next))document.documentElement.classList.remove('scopeLost')
   stale();return
  }
  view=next;Object.assign(K,{view,user,page,shared})
  if(user==='screen'&&view.board&&!ctx.roomId)ctx.roomId=view.board.id
  if(user!=='screen')Object.assign(ctx,{course:view.course,classId:view.classId,roomId:view.roomId})
  redraw(top)
 }catch(e){
  if(index!==painted)return
  errors++
  if(disconnected(e))return
  if(errors>1&&poll)return
  if(poll&&user!=='screen'&&view){stale();note('同步暂时中断，输入已保留');return}
  root.innerHTML='<main>'+blank('暂时无法打开',shared?'请确认本机联动服务正在运行。':e.message,btn('重新载入','reload')+(user!=='screen'?link('重新选择','?as='+user+(shared?'&shared=1':'')) :''))+'</main>'
  console.error(e)
 }
}
function discard(){if(K.busy){note('请先结束当前采集或导出');return false}if(!dirty)return true;if(!confirm('当前有未保存的输入。放弃这些修改并继续？'))return false;K.edits.forget();K.dropSurvey?.();K.dropDesign?.();K.brain?.drop();dirty=false;return true}
async function jump(next,force=false){
 if(shared&&serviceState!=='ready')return note('请先核对连接，当前输入已保留。')
 if(!force&&!discard())return
 // Leaving historical reports for a dashboard resumes the current classroom.
 if(teacher()&&['home','activities'].includes(next))ctx.roomId=''
 modal.close();dirty=false;page=next;await refresh(true)
}
async function send(action,p={},next='',msg='已保存'){
 if(saving||!view)return
 if(shared&&serviceState!=='ready'){fail('连接尚未恢复，本次操作没有发出。请重连后核对。');return}
 if(K.busy){note('请先结束当前采集或导出');return}
 const reason=K.edits.before(action,p);if(reason){fail(reason);return}
 saving=true
 // A survey or course design action must not expose buttons for the previous revision while
 // its write has landed and its readback is still in flight.
 const survey=action.startsWith('form.')||action.startsWith('design.')
 const blockCancel=ev=>ev.preventDefault()
 const submitButton=survey&&modal.open?modal.querySelector('button[type=submit]'):null
 const priorLabel=submitButton?.textContent
 if(survey){
  for(const el of [root,modal]){el.inert=true;el.setAttribute('aria-busy','true')}
  modal.addEventListener('cancel',blockCancel)
  if(submitButton)submitButton.textContent='正在同步…'
 }
 try{
  const transact=async()=>{
   const context={...ctx,revision:view.revision}
   if(shared){
    const requestId=crypto.randomUUID()
    const payload={action,data:p,context,requestId}
    try{return (await remote('change',payload)).result}
    catch(e){
     // Only retry ordinary data writes with exactly the same request ID.
     // Never replay an unconfirmed public action if the response was lost.
     if(!e.unreachable||['control','publish','extendPublish','openWebsite','form.launch','form.manage','form.answer','design.prepare','startInquiry','start','end','usePost','clearDisplay','archive','grade','assess','bindStandard'].includes(action))throw e
     return (await remote('change',payload)).result
    }
   }
   const {state,result}=M.update(load(),user,action,p,context)
   if(tempState)tempState=state
   else {
    try{localStorage.setItem(key,JSON.stringify(state))}
    catch(e){
     if(!portable||e.name!=='SecurityError')throw e
     inMemory(state)
    }
   }
   return result
  }
  const result=(!shared&&!tempState&&navigator.locks)?await navigator.locks.request(key,transact):await transact()
  K.edits.done(action==='settings'?'inspectSettings':action,p)
  for(const key of ['course','classId','roomId'])if(key in result)ctx[key]=result[key]
  dirty=false
  if(!survey)modal.close()
  if(next)page=next
  await refresh(!!next)
  if(survey)modal.close()
  note(result.versions?.length>1?'已发布到 '+result.versions.length+' 个教学班':result.version?'已发布 V'+result.version:msg)
  after[action]?.(result,p)
  return result
  }catch(e){if(!disconnected(e)&&e.message.includes('刷新'))stale();fail(e.message)}finally{
   saving=false
   if(survey){
    if(submitButton)submitButton.textContent=priorLabel
    modal.removeEventListener('cancel',blockCancel)
    for(const el of [root,modal]){el.inert=false;el.removeAttribute('aria-busy')}
   }
  }
}
function fail(msg){
 if(!modal.open){note(msg);return}
 let error=modal.querySelector('[role=alert]')
 if(!error){error=document.createElement('p');error.setAttribute('role','alert');modal.querySelector('header').after(error)}
 error.textContent=msg;error.scrollIntoView({block:'nearest'})
}
Object.assign(K,{repaint:()=>redraw(false),setDirty:v=>{dirty=v},note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail})
Object.assign(handlers,{
 reconnect:()=>refresh(false,true),
 newRun:()=>{if(discard()){K.edits.clear();location.replace('?as='+user+'&shared=1'+(page==='course'?'#course':''))}},
 syncEdits:()=>refresh(),rebaseModal:async()=>{
  const next=await readView()
  if(shared)connection('ready')
  if(K.busy)return fail('请先结束当前录制')
  if(teacher()&&next.planId!==view.planId)return fail('当前课次已经切换。请关闭此窗口，载入新版后重新核对。')
  if(modal.querySelector('[data-action=qbPublish]')&&JSON.stringify([view.formDrafts,view.classes,view.draft.goal])!==JSON.stringify([next.formDrafts,next.classes,next.draft.goal]))return fail('问卷、课标或班级已有变化，请关闭窗口并重新核对发放范围。')
  if(modal.querySelector('[data-kb-review]'))return fail('内容已更新，请先保留文字并重新打开这个窗口核对。')
  const guarded=modal.querySelector('[data-a=publish],[data-action=publishMany],[data-release-check],[data-action=adoptFusion],[data-action=planFusion],[data-a=fillSuggestion],[data-action=lfPick],[data-action=lfAdopt],[data-action=archive],[data-a=restoreDraft]')
  if(guarded&&JSON.stringify([view.draft,view.resources,view.changes])!==JSON.stringify([next.draft,next.resources,next.changes]))return fail('草稿或资料已经变更。请关闭此窗口，载入新版后重新核对。')
  if(modal.querySelector('[data-standard-check]')&&JSON.stringify([next.bases,next.standards,next.classes,next.draft,next.standardTemplates])!==JSON.stringify([view.bases,view.standards,view.classes,view.draft,view.standardTemplates]))return fail('课程标准、依据或班级已改变。请先复制未保存的文字，再重新载入核对。')
  if(modal.querySelector('[data-studio-dialog]')&&view.revision!==next.revision)return fail('其他窗口已更新，请保留输入，关闭此窗口后核对。')
  if(modal.querySelector('[data-a=publish],[data-action=publishMany],[data-release-check]')&&JSON.stringify([next.classes,next.releases])!==JSON.stringify([view.classes,view.releases]))return fail('教学班或执行版已变化。请关闭旧预览，重新载入核对。')
  if(modal.querySelector('#chapters')&&JSON.stringify(view.draft.standard)!==JSON.stringify(next.draft.standard)){
   const box=modal.querySelector('.modalSync')
   if(!box.querySelector('details'))box.insertAdjacentHTML('beforeend','<details open><summary>查看另一窗口保存的标准</summary>'+next.draft.standard.map((q,i)=>row((i+1)+' · '+q.label,q.body)).join('')+'</details>')
   if(!confirm('课程标准有改动。保留当前编辑内容继续核对？下次点击保存标准将替换另一窗口的版本。'))return
  }
  if(next.course!==view.course||next.classId!==view.classId||next.roomId!==view.roomId)return fail('选择的课堂已变化，请先复制当前内容并重新打开。')
  view=next;K.view=view;redraw();modal.querySelector('.modalSync')?.remove();modal.querySelector('[role=alert]')?.remove();note('已载入新版，弹窗输入已保留')
 },go:p=>p.page==='graph'&&page==='graph'&&K.atlas?K.atlas.home():jump(p.page),close:()=>{if(K.busy)fail('请先结束录制');else modal.close()},reload:()=>jump(page),
 drawer:()=>teacher()&&K.teacherNav?show('教师导航',K.teacherNav.drawer(page)):show('全部功能','<div class="menu">'+nav(navigation())+'</div>'),
 switch:()=>show('切换示例身份',sub('不同身份共用一套虚构数据。切换仅用于演示，不能替代登录。')+Object.entries({...M.actors,...Object.fromEntries((view?.registry?.people||[]).filter(x=>x.member&&M.registrar.dynamic(x.id)).map(x=>[x.id,x.name+' · '+x.number]))}).map(([id,name])=>row(name,id==='teacher'?'教师':id==='screen'?'仅公共画面':id==='admin'?'教务管理':'学生',(id==='screen'?'':btn(id===user?'当前身份':'切换','as',{id}))+link('新窗口',routeURL(id,id==='screen'?'screen':'home',id==='screen')))).join('')),
 as:async p=>{if(discard()){K.edits.clear();K.studio?.forget();modal.replaceChildren();user=p.id;ctx.roomId='';await jump('home',true)}},
 quick:()=>show(teacher()?'快捷操作':'助学与协作',(K.brain?.entry(page)||'')+'<div class="menu">'+(teacher()?(['structure','prep','graph','knowledge','inquiry','design'].includes(page)?'':btn('新建课程','newCourse',{},'','plus'))+btn('新增教学班','newClass',{},'','group')+nav(['prep','live','grade','share']):nav(['live','help','learn','group','verify','work','library']))+'</div>')
})
async function act(action,p,el){
 if(shared&&serviceState!=='ready'&&['as','chooseClass','attendActive','portfolio'].includes(action))return fail('请在恢复连接后再切换身份或课堂。')
 const {to,notice,confirmText,...body}=p
 if(action==='moduleMove')body.to=to
 if(confirmText&&!confirm(confirmText))return
 try{
  if(Object.hasOwn(handlers,action))return await handlers[action](body,el)
  return await send(action,body,action==='moduleMove'?'':to,notice)
 }catch(e){disconnected(e);fail(e.message)}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-a]');if(b)act(b.dataset.a,JSON.parse(b.dataset.p),b)
})
document.addEventListener('submit',e=>{
 e.preventDefault();const f=e.target
 if(f.classList.contains('lf-draft')&&!K.lesson.validate(true))return
 const p={...JSON.parse(f.dataset.p),...Object.fromEntries(new FormData(f))}
 for(const el of f.querySelectorAll('[type=checkbox][name]'))p[el.name]=el.checked
 act(f.dataset.action,p,f)
})
document.addEventListener('input',e=>{if(e.target.closest('main form'))K.edits.update(e.target)})
async function changeContext(field,value,destination=''){
 if((shared&&serviceState!=='ready')||!discard())return false
 ctx[field]=value
 if(portable&&field==='device'){
  manualDevice=ctx.device
  try{sessionStorage.setItem(deviceKey,manualDevice)}catch{}
 }
 if(field==='course')ctx.classId=''
 if(['course','classId'].includes(field))ctx.roomId=''
 const keepCourse=teacher()&&(['newCourse','course','structure','prep','classes','graph','knowledge','inquiry','design','materials'].includes(page)||K.teacherNav?.isSection(page))&&['course','classId'].includes(field)
 const keepRoom=teacher()&&field==='roomId'&&['insights','live','grade'].includes(page)
 await jump(destination||(['brain','capture'].includes(page)?page:field==='course'&&page==='newCourse'?'structure':(field==='device'||keepCourse||keepRoom?page:'home')),true)
 return true
}
K.changeContext=changeContext
document.addEventListener('change',async e=>{
 const field=e.target.dataset.switch
 if(field&&!await changeContext(field,e.target.value))e.target.value=ctx[field]
})
if(portable)window.addEventListener('hashchange',e=>{
 if(location.href!==e.newURL)return
 if(!discard()){history.replaceState(null,'',e.oldURL);return}
 location.reload()
})
window.addEventListener('storage',e=>{if(!shared&&e.key===key)refresh(false,true)})
window.addEventListener('beforeunload',e=>{if(dirty||K.busy){e.preventDefault();e.returnValue=''}})
document.addEventListener('DOMContentLoaded',()=>{
 K.desktop?.watch(()=>{if(view&&!K.busy&&!saving&&user!=='screen'&&serviceState==='ready')redraw()})
 const poll=async()=>{
  if(polling||saving||serviceState==='newRun'||(document.hidden&&user!=='screen'))return
  polling=true
  try{await refresh(false,true)}finally{polling=false}
 }
 refresh();setInterval(poll,shared||portable?1500:10000)
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()})
 window.addEventListener('online',poll)
})
})(globalThis.MixModel)
