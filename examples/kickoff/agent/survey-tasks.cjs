'use strict'
// Teacher-only, loopback jobs. Never store prompts, model replies or draft bodies in classroom data.
// A browser can reconnect. Only a teacher's explicit stop, a configuration change, or service shutdown cancels work.
const {randomUUID}=require('node:crypto')
const {hash}=require('./extract.cjs')
const {ModelKeyError}=require('./connect.cjs')
const Q=require('../questionnaire.js')
const survey=require('./survey.cjs')
const converter=require('./survey-convert.cjs')
const assert=(test,msg)=>{if(!test)throw Error(msg)}
const draftKey=plan=>hash(JSON.stringify(Q.cleanPlan(plan)))
const finished=t=>t.status!=='running'&&t.status!=='prepared'
const summary=spec=>spec?{
 types:spec.types,total:spec.total,keep:spec.keep.length,direct:spec.direct.map(x=>x.n),
 batches:spec.batches.map(group=>group.map(x=>x.n))
}:null
const maxWait=10*60*1000,maxAge=4*60*60*1000
function surveyTasks({getCourse,store,clientFor,checkAccess}){
 const tasks=new Map()
 function sweep(){
  const now=Date.now()
  for(const [id,t] of tasks)if(t.status!=='running'&&now-t.updated>(finished(t)?maxAge:maxWait))tasks.delete(id)
 }
 const cleanup=setInterval(sweep,60000)
 cleanup.unref()
 function scope(p){
  const c=getCourse(p.course)
  assert(c&&typeof p.classId==='string'&&(p.classId?c.classes.some(k=>k.id===p.classId):!c.classes.length),'请先核对课程和教学班。')
  assert(typeof p.draftId==='string'&&Number.isSafeInteger(p.draftRev),'请先核对问卷版本。')
  if(p.draftId)assert(c.formDrafts?.some(q=>q.id===p.draftId&&q.rev===p.draftRev),'问卷已有新版本，请在当前草稿中重新核对。')
  else assert(p.draftRev===0,'请先核对问卷版本。')
  return JSON.stringify([p.course,p.classId,p.draftId,p.draftRev])
 }
 function lookup(p){
  const t=tasks.get(p.id)
  assert(t&&t.scope===scope(p),'找不到此问卷任务，可能已结束、过期或切换了问卷。')
  return t
 }
 function publicState(t,same=true){
  const info={id:t.id,status:t.status,stage:t.stage,label:t.label,processed:t.processed,total:t.total,
   batch:t.batch,batches:t.batches,calls:t.calls,limit:t.limit,repairCount:t.repairCount,
   model:t.model,used:store.calls(),summary:t.summary,different:!same}
  if(!same)return info
  if(t.status==='prepared')return {...info,notices:t.notices,repairLimit:t.repairLimit,
   outbound:t.spec?t.spec.batches.map(b=>JSON.parse(converter.payload(t.base,t.spec,b,t.input,new Map()))):
    {request:t.input,draft:{title:t.base.title,intro:t.base.intro,items:t.base.items},focus:t.focus||undefined,recent:t.recent.length?t.recent:undefined}}
  if(!finished(t))return {...info,input:t.input}
  return {...info,input:t.input,plan:t.plan,counts:t.counts,unresolved:t.unresolved,notices:t.notices,
   message:t.message,code:t.code}
 }
 function prepare(p){
  const key=scope(p),cfg=checkAccess(p),m=cfg.model
  assert(typeof p.input==='string'&&p.input.trim()&&p.input.length<=2400,'请输入不超过 2400 字的要求。')
  const plan=Q.cleanPlan(p.plan),source=Q.cleanPlan(p.source||plan)
  assert(!p.focus||plan.items.some(q=>q.id===p.focus),'引用的题目已变化，请重新选择。')
  const input=p.input.trim(),spec=converter.outline(plan,input)
  const estimate=spec?spec.batches.length:1,room=m.daily-store.calls()
  assert(estimate<=room,'今日剩余 '+Math.max(room,0)+' 次，完成这次修改至少需 '+estimate+' 次。请缩小范围或稍后再试。')
  const repairLimit=spec&&estimate?Math.min(2,room-estimate):0
  const old=[...tasks.values()].find(t=>t.scope===key&&t.status==='running')
  assert(!old,'已有改题任务正在执行，请查看进度或先停止。')
  const list=[...tasks.values()].filter(t=>t.status==='prepared')
  if(list.length>=12)tasks.delete(list[0].id)
  const t={id:randomUUID(),scope:key,sourceKey:draftKey(source),source,base:plan,input,focus:p.focus||'',
   recent:Array.isArray(p.recent)?plan.items.filter(q=>p.recent.includes(q.id)).map(q=>q.id):[],
   context:{course:p.course,classId:p.classId,draftId:p.draftId,draftRev:p.draftRev},
   model:p.model,address:m.base,revision:cfg.revision,updated:Date.now(),status:'prepared',calls:0,repairCount:0,
   total:spec?.total||plan.items.filter(q=>q.type!=='section').length,processed:0,spec,summary:summary(spec),
   notices:spec?converter.issuesFor(plan):[],estimate,repairLimit,limit:estimate+repairLimit}
  tasks.set(t.id,t)
  return publicState(t)
 }
 function stop(t,label){
  if(t.status!=='running')return
  t.status='stopped';t.updated=Date.now();t.message=label
  t.controller.abort();delete t.controller
 }
 const cancel=(message='设置已更新，改题已停止。请核对设置后重试。')=>{
  for(const t of tasks.values())stop(t,message)
 }
 async function execute(t,cfg,signal){
  const m=cfg.model
  const spend=()=>{
   signal.throwIfAborted()
   assert(scope(t.context)===t.scope,'问卷已切换，请核对草稿。')
   assert(t.calls<t.limit,'本次授权次数已用完，请核对结果。')
   store.spend(m.daily)
   t.calls++
   if(t.stage==='repair')t.repairCount++
  }
  const update=data=>{
   signal.throwIfAborted()
   Object.assign(t,data,{updated:Date.now()})
  }
  try{
   const client=clientFor(cfg,signal,spend)
   if(t.spec){
    const result=await converter.rewrite(client,t.model,t.input,t.base,t.spec,{signal,repairLimit:t.repairLimit,progress:update})
    const missing=result.unresolved.length
    update({...result,status:missing?'partial':'ready',
     message:missing?'还有 '+missing+' 道题需要补改。已保留其他通过检查的建议。':''})
   }else{
    update({stage:'writing',label:'正在按要求修改问卷'})
    const result=await survey.edit(client,m,{input:t.input,plan:t.base,model:t.model,focus:t.focus,recent:t.recent})
    update({...result,status:result.plan?'ready':'message',processed:result.plan?t.total:0})
   }
  }catch(e){
   if(signal.aborted)return
   const safe=e instanceof ModelKeyError||e.public||/^(模型|题目|设置|当前|已达到|问卷|这份|请|选项|显示|内容|分节|输入|不支持|最多|每份|至少|本次)/.test(e.message||'')
   const message=safe?e.message.slice(0,200):'本次修改未完成，请检查模型设置或稍后重试。'
   update({status:t.plan&&t.unresolved?.length?'partial':'error',message,code:e instanceof ModelKeyError?e.code:undefined})
  }finally{delete t.controller}
 }
 function start(p){
  const t=lookup(p),cfg=checkAccess(p)
  assert(t.model===p.model&&t.address===p.address&&t.revision===p.revision,'模型配置已变化，请重新确认。')
  assert(p.consented===true&&p.limit===t.limit,'请核对本次任务和调用次数。')
  if(new URL(t.address).hostname!=='127.0.0.1'&&t.limit)assert(p.approved===true,'请先授权本次任务的外发范围和次数。')
  if(t.status!=='prepared')return publicState(t)
  const running=[...tasks.values()].filter(x=>x.status==='running')
  assert(!running.some(x=>x.scope===t.scope),'此问卷已有任务正在执行。')
  assert(running.length<3,'请等当前问卷任务完成后再开始。')
  assert(!t.estimate||store.calls()+t.estimate<=cfg.model.daily,'今日剩余次数不足，请核对设置。')
  for(const [id,x] of tasks){
   if(x.scope===t.scope&&x.sourceKey===t.sourceKey&&x!==t&&finished(x))tasks.delete(id)
  }
  const settled=[...tasks.values()].filter(finished).sort((a,b)=>a.updated-b.updated)
  if(settled.length>=20)tasks.delete(settled[0].id)
  t.status='running';t.stage='planning';t.label='正在核对转换计划'
  t.controller=new AbortController()
  void execute(t,cfg,t.controller.signal)
  return publicState(t)
 }
 function api(op,p){
  sweep()
  if(op==='survey-prepare')return prepare(p)
  if(op==='survey-run')return start(p)
  if(op==='survey-find'){
   const key=scope(p),sourceKey=draftKey(p.source)
   const latest=[...tasks.values()].filter(t=>t.scope===key&&t.status!=='prepared').reverse()
   const t=latest.find(t=>t.sourceKey===sourceKey)||latest.find(x=>x.status==='running'||x.plan)
   return t?publicState(t,t.sourceKey===sourceKey):{status:'none'}
  }
  const t=lookup(p)
  if(op==='survey-status')return publicState(t,!!p.source&&draftKey(p.source)===t.sourceKey)
  if(op==='survey-recover'){
   assert(p.confirmed===true&&t.status!=='prepared','请确认要取回任务开始时的问卷。')
   return {source:t.source,task:publicState(t)}
  }
  if(op==='survey-stop'){
   stop(t,'已停止改题，未改动草稿。')
   return publicState(t,!!p.source&&draftKey(p.source)===t.sourceKey)
  }
  if(op==='survey-dismiss'){
   assert(t.status!=='running','请先停止正在进行的任务。')
   tasks.delete(t.id)
   return {ok:true}
  }
  throw Error('未知问卷任务。')
 }
 function close(){
  clearInterval(cleanup)
  cancel('教师服务已关闭。')
  tasks.clear()
 }
 return {api,cancel,close}
}
module.exports={surveyTasks}
