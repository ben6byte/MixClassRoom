'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

// Per-tab, per-identity working copy. Teacher edits and student notes never enter the public view.
const drafts=new Map()
// The recovery copy never leaves this tab. Partition by identity, site path and
// service run as well as course, class, room, task and question in idFor().
let opened='',storageWarning=false
const cacheKey=()=>JSON.stringify(['mix.pending.2',location.pathname,K.shared?ctx.runId:'local',K.user])
function loadPending(){
 const key=cacheKey()
 if(opened===key)return
 opened=key;drafts.clear();previousQuestion=null
 try{
  const raw=sessionStorage.getItem(key)
  if(!raw)return
  const state=JSON.parse(raw)
  if(!Array.isArray(state.rows))return
  for(const [id,pairs] of state.rows){
   if(!Array.isArray(pairs)||JSON.parse(id)[0]!==K.user)continue
   drafts.set(id,new Map(pairs))
  }
  if(state.previous?.user===K.user)previousQuestion=state.previous
 }catch{drafts.clear();storageWarning=true}
}
function savePending(){
 if(!opened||opened!==cacheKey())return
 try{
  if(!drafts.size&&!previousQuestion)sessionStorage.removeItem(opened)
  else sessionStorage.setItem(opened,JSON.stringify({rows:[...drafts].map(([id,rows])=>[id,[...rows]]),previous:previousQuestion}))
  storageWarning=false
 }catch{storageWarning=true}
}
const idFor=f=>{
 const p=JSON.parse(f.dataset.p||'{}')
 return JSON.stringify([K.user,ctx.course,ctx.classId,ctx.roomId,K.page,f.dataset.action==='draft'?K.view.planId:'',f.dataset.action,p.id||p.user||p.kind||p.questionId||p.version||''])
}
const value=el=>el.type==='checkbox'?el.checked:el.value
const assign=(el,v)=>{if(el.type==='checkbox')el.checked=v;else el.value=v}
function update(el){
 const f=el.closest('main form[data-action]')
 if(!f||!el.name||f.dataset.action==='findResources')return
 const key=idFor(f),record=drafts.get(key)||new Map()
 const entry=record.get(el.name)||{base:el.baseValue,title:el.closest('label')?.querySelector('span')?.textContent||el.name}
 if(value(el)===el.baseValue)record.delete(el.name)
 else{entry.mine=value(el);record.set(el.name,entry)}
 if(record.size)drafts.set(key,record);else drafts.delete(key)
 savePending()
}
function banner(){
 const count=visible().length
 const target=$('#editAlert')
 if(!target)return
 const n=visible().reduce((total,f)=>total+[...drafts.get(idFor(f)).values()].filter(q=>q.conflict).length,0)
 target.innerHTML=n?'<b>'+n+' 项内容与新版冲突</b> '+btn('对比并选择','compareEdits',{},'soft'):
 count?'本窗口有 '+count+' 份未提交的输入。'+btn('核对输入','compareEdits',{},'text'):''
 if(K.page==='prep')for(const key of drafts.keys()){
  const [user,c,k,r,page,plan,act]=JSON.parse(key)
  if(user===K.user&&c===ctx.course&&k===ctx.classId&&r===ctx.roomId&&page==='prep'&&act==='draft'&&plan!==K.view.planId){
   const old=K.view.plans.find(o=>o.id===plan)
   if(old)target.innerHTML+=btn('返回未保存的「'+old.body.lesson+'」','switchLesson',{id:plan},'text')
  }
 }
 if(count)target.innerHTML+=sub(storageWarning?'浏览器无法暂存，请保留此窗口并手动复制。':'本标签页已暂存，尚未送达。切换身份或关闭标签前请确认已保存。')
 if(previousQuestion&&previousQuestion.user===K.user&&previousQuestion.course===ctx.course&&previousQuestion.classId===ctx.classId&&previousQuestion.roomId===ctx.roomId&&K.page==='live')target.innerHTML+=btn('查看上题未提交内容','previousQuestion',{},'text')
}
function visible(){return Array.from(document.querySelectorAll('main form[data-action]')).filter(f=>drafts.has(idFor(f)))}
function reconcile(){
 loadPending()
 for(const f of document.querySelectorAll('main form[data-action]')){
  const pending=drafts.get(idFor(f))
  for(const el of f.elements){
   if(!el.name)continue
   el.baseValue=value(el)
   const q=pending?.get(el.name)
   if(!q)continue
   if(el.baseValue===q.mine){pending.delete(el.name);continue}
   q.current=el.baseValue
   q.conflict=q.current!==q.base
   assign(el,q.mine)
   if(q.conflict){el.classList.add('conflict');el.closest('details')?.setAttribute('open','')}
  }
  if(pending&&!pending.size)drafts.delete(idFor(f))
 }
 savePending();banner()
 return visible().length>0
}
let changes=[],previousQuestion=null
handlers.compareEdits=()=>{
 changes=[]
 for(const f of visible())for(const [name,entry] of drafts.get(idFor(f))){
  const el=f.elements.namedItem(name)
  if(el)changes.push({entry,el})
 }
 show('核对本窗口输入',sub('按字段选择。确认后只回填表单，仍需手动保存或提交。')+
 form('selectEdits',changes.map(({entry,el},i)=>card(entry.title,
 row('已保存的内容',String(el.baseValue)||'（空）')+row('本窗口输入',String(entry.mine)||'（空）')+
 select('v'+i,'采用',[['mine','本窗口输入'],['current','已保存的内容']]),tag(entry.conflict?'需核对':'未提交',entry.conflict?'amber':'green'))).join(''),'确认选择'))
}
handlers.selectEdits=p=>{
 changes.forEach(({entry,el},i)=>{
  entry.base=el.baseValue;entry.conflict=false
  assign(el,p['v'+i]==='current'?entry.base:entry.mine)
  update(el);el.classList.remove('conflict')
 })
 $('#modal').close();changes=[];banner();K.setDirty(visible().length>0)
}
handlers.previousQuestion=()=>{if(previousQuestion&&previousQuestion.user===K.user&&previousQuestion.course===ctx.course&&previousQuestion.classId===ctx.classId&&previousQuestion.roomId===ctx.roomId)show('上一题的私人草稿',row(previousQuestion.question,previousQuestion.text)+sub('没有提交给教师，也不会自动填入下一题。'))}
K.edits={
 keepPreviousQuestion(){
  const f=$('form[data-action=observe]')
  if(f&&drafts.has(idFor(f))){previousQuestion={user:K.user,course:ctx.course,classId:ctx.classId,roomId:ctx.roomId,question:K.view.board?.question,text:f.elements.text.value};drafts.delete(idFor(f));savePending()}
 },
 update(el){update(el);K.setDirty(visible().length>0)},
 reconcile,
 forget(){for(const f of visible())drafts.delete(idFor(f));savePending()},
 clear(){drafts.clear();changes=[];previousQuestion=null;savePending();opened=''},
 before(action,p){
  const list=visible()
  if(['groupSubmit','groupApprove'].includes(action)&&list.some(f=>f.dataset.action==='groupWrite'))return '请先保存共同作品，再核对版本'
  const f=list.find(f=>{
   if(f.dataset.action!==action)return false
   const metadata=JSON.parse(f.dataset.p)
   return ['id','user','kind'].every(k=>metadata[k]==null||metadata[k]===p[k])
  })
  if(f&&[...drafts.get(idFor(f)).values()].some(q=>q.conflict))return '请先对比并选择冲突内容'
  if(action==='publish'&&list.some(f=>f.dataset.action==='draft'))return '请先保存备课内容'
  return ''
 },
 done(action,p){
  for(const f of visible()){
   const q=JSON.parse(f.dataset.p)
   if(f.dataset.action===action&&['id','user','kind'].every(k=>q[k]==null||q[k]===p[k]))drafts.delete(idFor(f))
  }
  savePending()
 }
}
})(globalThis.Kickoff)
