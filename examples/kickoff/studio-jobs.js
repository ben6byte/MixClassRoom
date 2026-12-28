'use strict'
// A delivery has an immutable brief. Class grouping, receipts and evaluations
// live here instead of being copied into a card, a draft or a classroom.
;(function(root,P){
const {check,list,copy}=P
const groupOf=(d,user)=>d.groups.find(g=>g.members.includes(user))
const ownerOf=(d,user)=>d.job.mode==='group'?groupOf(d,user)?.id:user
const current=(d,key)=>d.versions.filter(v=>v.owner===key).at(-1)
const published=(d,key)=>d.versions.filter(v=>v.owner===key&&v.review).at(-1)
const canSubmit=(d,user)=>d.job.mode==='solo'||[groupOf(d,user)?.lead,groupOf(d,user)?.deputy].includes(user)
function isOpen(d,r){
 if(r?.active&&d.releases.includes(r.release)&&Object.hasOwn(r.studioOpen||{},d.id))return r.studioOpen[d.id]
 return !!d.opened
}
const passed=(d,r,user)=>!!(r?.active&&d.releases.includes(r.release)&&r.studioPass?.[d.id]?.includes(user))
function access(c,d,r,user){
 const group=groupOf(d,user)
 if(d.job.mode==='group'&&!group)return '请教师安排分组'
 if(!isOpen(d,r))return '等待教师开放'
 if(!d.job.depends||passed(d,r,user))return ''
 const pre=c.deliveries.find(t=>t.classId===d.classId&&t.key===d.job.depends)
 if(!pre||!current(pre,ownerOf(pre,user)))return '请先完成前置任务'+(pre&&!pre.job.independent?'「'+pre.job.title+'」':'')
 return ''
}
function score(d,v,user){
 const e=v?.review
 if(!e||!d.job.graded)return null
 const share=d.job.mode==='group'?d.job.percent:100
 const personal=share<100?e.personal[user]:0
 if(share<100&&!Number.isFinite(personal))return null
 return Math.round((e.value*share+personal*(100-share))*100/100)/100
}
function outcome(d,v,user){
 if(!v)return d.job.mode==='group'?'小组待交':'个人待验证'
 if(!v.review)return '已完成，待评'
 if(v.review.pass===false)return '待补证'
 return d.job.mode==='group'?'作品达标':'个人达标'
}
function learner(c,k,r,user,at){
 return (c.deliveries||[]).filter(d=>d.classId===k.id).map(d=>{
  const owner=ownerOf(d,user),g=groupOf(d,user),reason=access(c,d,r,user)
  const vs=d.versions.filter(x=>x.owner===owner),latest=vs.at(-1)
  const item={id:d.id,key:d.key,kind:d.job.kind,title:reason&&d.job.independent?'个人验证 · 等待开放':d.job.title,mode:d.job.mode,
   lesson:d.lesson,open:!reason,reason,due:d.due,graded:d.job.graded,independent:d.job.independent,allowed:canSubmit(d,user),state:outcome(d,latest,user),
   group:g?{name:g.name,members:g.members,lead:g.lead,deputy:g.deputy}:null,
   versions:vs.map(x=>({id:x.id,n:x.n,at:x.at,body:x.body,note:x.note,files:x.files,by:x.by,change:x.change,
    review:x.review?{score:score(d,x,user),comment:x.review.comment,at:x.review.at,pass:x.review.pass}:null}))}
  if(!reason){item.text=d.job.text;item.criteria=d.job.criteria}
  return item
 })
}
function rollup(records,user){
 const seen=new Set(),indicators=[]
 for(const d of records){
  if(!d.job.graded||seen.has(d.id))continue
  seen.add(d.id)
  const owner=ownerOf(d,user),v=current(d,owner),marked=published(d,owner)
  indicators.push({id:d.id,state:outcome(d,marked||v,user),score:score(d,marked,user),version:marked?.n||0,pending:!!marked&&marked!==v})
 }
 const scored=indicators.filter(x=>x.score!=null)
 return {items:indicators,finished:scored.length,pass:indicators.length>0&&indicators.every(t=>['作品达标','个人达标'].includes(t.state)),
  mean:scored.length===indicators.length&&scored.length?Math.round(scored.reduce((n,x)=>n+x.score,0)/scored.length*100)/100:null}
}
function mutate(M,ctx){
 const {c,k,r,user,data:p,action,teacher,student,at,live,uid,result}=ctx
 const {need,clean,one,number}=M
 const d=list(c.deliveries,p.id)
 check(k&&d?.classId===k.id,'找不到本班发放的作业。')
 const teacherOnly=['studio.open','studio.classOpen','studio.override','studio.group','studio.review','studio.decide']
 const role=teacherOnly.includes(action)
 if(role)teacher()
 else {student();check(k.members.includes(user),'你不属于该班。')}
 const owner=ownerOf(d,user),latest=current(d,owner)
 const history=(what,id)=>d.history.push({what,id,at,user,room:r?.id||''})
 const byVersion=()=>{
  const v=list(d.versions,p.version)
  check(v&&current(d,v.owner)?.id===v.id,'该版本已经更新，请核对最新交稿。')
  return v
 }
 switch(action){
 case 'studio.open':
  live()
  check(d.releases.includes(r.release),'任务不属于本场课堂。')
  ;(r.studioOpen??={})[d.id]=p.open===true
  if(!p.open&&r.projectCard&&P.cards(c.studioBooks[r.release]).find(q=>q.id===r.projectCard)?.job===d.key)r.projectCard=''
  history(p.open?'本场开放':'本场收回',d.id)
  break
 case 'studio.classOpen':
  d.opened=p.open===true
  if(r?.active&&d.releases.includes(r.release)&&r.studioOpen)delete r.studioOpen[d.id]
  history(p.open?'持续开放':'结束开放',d.id)
  break
 case 'studio.override':
  live();check(d.releases.includes(r.release)&&d.job.depends&&k.members.includes(p.person),'请核对本班的前置要求和学生。')
  r.studioPass??={}
  if(!passed(d,r,p.person))(r.studioPass[d.id]??=[]).push(p.person)
  history('教师放行 · '+need(p.reason,140),p.person)
  break
 case 'studio.group':{
  check(!d.versions.length&&d.job.mode==='group','已交稿后不可直接变更小组。')
  const seen=new Set()
  check(Array.isArray(p.groups)&&p.groups.length>0,'请设置小组。')
  d.groups=p.groups.map((g,i)=>{
   check(Array.isArray(g.members)&&g.members.length&&g.members.includes(g.lead),'每组需要一位组长。')
   for(const u of g.members){check(k.members.includes(u)&&!seen.has(u),'成员重复或不在本班。');seen.add(u)}
   return {id:uid('team'),name:'第 '+(i+1)+' 组',members:g.members.slice(),lead:g.lead,deputy:''}
  })
  check(seen.size===k.members.length,'请核对全班分组。');history('更新小组',d.id);break
 }
 case 'studio.delegate':{
  const g=groupOf(d,user)
  check(g?.lead===user,'仅组长可指定代交人。')
  check(!p.person||g.members.includes(p.person)&&p.person!==user,'请选择另一位本组成员。')
  g.deputy=p.person||'';history('指定代交人',g.deputy);break
 }
 case 'studio.submit':{
  const why=access(c,d,r,user)
  check(!why,why)
  check(owner&&canSubmit(d,user),'请由组长或代交人交稿。')
  check(!d.job.independent||p.own===true,'请确认独立完成。')
  check((latest?.id||'')===(p.previous||''),'已有新版本，请先查看最新回执。')
  check(!latest?.review||latest.change?.status==='approved','已正式批阅，请先申请返修并等待教师同意。')
  const files=(p.files||[]).map(f=>{
   check(/^asset-[a-z0-9-]{8,64}$/.test(f.id)&&Number.isInteger(f.size)&&f.size>0&&f.size<=80*1024*1024,'请重新选择本机文件。')
   return {id:f.id,name:need(f.name,220),size:f.size,type:clean(f.type,140)}
  })
  check(files.length<=5,'每版最多附 5 份文件。')
  const row={id:uid('sub'),n:(latest?.n||0)+1,by:user,at,owner,body:need(p.body,3800),note:latest?need(p.note,600):clean(p.note,600),
   files,previous:latest?.id||'',requestKey:p.requestKey||'',review:null,change:null,room:r?.active&&d.releases.includes(r.release)?r.id:''}
  d.versions.push(row);result.receipt=row.id;result.delivery=d.id;history('交稿 V'+row.n,row.id);break
 }
 case 'studio.review':{
  const row=byVersion()
  check(!row.review,'此版本已正式评价。')
  const personal={},share=d.job.mode==='group'?d.job.percent:100
  if(d.job.graded&&share<100){
   const g=list(d.groups,row.owner);check(g,'请核对作品小组。')
   for(const id of g.members)personal[id]=number(p['part_'+id],0,100)
  }
  const review={at,comment:need(p.comment,1400),pass:one(p.verdict,['pass','more'])==='pass',personal,value:d.job.graded?number(p.value,0,100):null}
  row.review=review;history('正式评价',row.id);break
 }
 case 'studio.request':{
  const row=byVersion()
  check(row.owner===owner&&canSubmit(d,user),'只可为本人或本组申请返修。')
  check(row.review&&(!row.change||row.change.status==='denied'),'请先查看教师评价或已有申请。')
  row.change={at,by:user,reason:need(p.reason,540),status:'pending'};history('申请返修 · '+row.change.reason,row.id);break
 }
 case 'studio.decide':{
  const row=byVersion()
  check(row.change?.status==='pending','没有待处理的返修申请。')
  row.change.status=one(p.decision,['approved','denied']);row.change.decisionAt=at;row.change.comment=need(p.comment,420)
  history(row.change.status==='approved'?'允许返修':'拒绝返修',row.id);break
 }
 default:return false
 }
 return true
}
const api={published,passed,ownerOf,groupOf,current,canSubmit,isOpen,access,outcome,score,learner,rollup,mutate}
root.PrepJobs=api
if(typeof module==='object')module.exports=api
})(globalThis,typeof module==='object'?require('./studio-core.js'):globalThis.PrepCore)
