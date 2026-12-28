// Student evidence stays in the teacher view. Class totals are calculated
// from the current roster, never by subtracting two unrelated populations.
'use strict'
;(function(root,Q){
const check=(x,msg)=>{if(!x)throw Error(msg)}
const themes=['课程基础','AI 应用','学习习惯','学习模式']
function theme(f){
 if(f.type==='ability'||/人工智能|智能体|学习系统|学习游戏|AI/i.test(f.title))return 1
 if(f.type==='matrix'||/习惯|近.{0,3}天|最近.{0,4}周|复盘|频率|每周|通常.*(多久|时间)|查证/.test(f.title))return 2
 if(/喜欢|希望|偏好|资源|方式|困难|模式|最想|帮助|支持/.test(f.title)||f.type==='rank')return 3
 return 0
}
const archived=(q,k)=>!q.targets.includes(k.id)||!['open','paused','closed'].includes(q.status)
function responses(q,g,ids){
 return ids.filter(id=>g.answers[id]).map(id=>{
  const a=g.answers[id],shown=new Set()
  for(const f of q.items)if(f.type!=='section'&&Q.visible(f,a.values,shown))shown.add(f.id)
  return {a,shown}
 })
}
function matrix(q,k){
 const g=q.groups[k.id],rows=responses(q,g,k.members),items=[]
 let no=0
 for(const f of q.items){
  if(f.type==='section')continue
  no++
  const offered=rows.filter(r=>r.shown.has(f.id)),cols=f.type==='matrix'?f.rows:['']
  cols.forEach((subtitle,i)=>{
   const values=offered.map(({a})=>{
    const v=a.values[f.id]
    return f.type==='matrix'?v?.[i]:f.type==='rank'?v?.[0]:f.type==='ability'?v?.level:v
   }).filter(v=>v!=null&&v!==''&&(!Array.isArray(v)||v.length))
   const counts=Q.optionsOf(f).map(label=>({label,n:values.filter(v=>Array.isArray(v)?v.includes(label):v===label).length})).sort((a,b)=>b.n-a.n)
   const n=values.length,top=counts.filter(c=>c.n&&c.n===counts[0].n)
   const detail=top.length?top.slice(0,3).map(c=>'「'+c.label.slice(0,54)+'」'+c.n+'/'+n+' 人').join('，')+(top.length>3?' 等并列':''):n+' 份待教师阅读'
   const title=f.title+(subtitle?' · '+subtitle:'')
   items.push({no,id:f.id,part:i,theme:theme(f),title,kind:f.type,n,counts,offered:offered.length,skipped:rows.length-offered.length,
    summary:'第 '+no+' 题 · '+title.slice(0,95)+'　'+(f.type==='rank'?'首选 ':f.type==='multiple'?'多选 ':f.type==='ability'?'自评 ':'')+detail})
  })
 }
 return {items,submitted:rows.length,total:k.members.length}
}
// Aggregate independent work separately. A teacher's judgement on one
// classroom task is not evidence of AI engineering proficiency.
function evidence(c,k){
 if(!k)return []
 return c.rooms.filter(r=>r.classId===k.id).flatMap(r=>{
  const rel=c.releases.find(v=>v.id===r.release&&v.classId===k.id)
  if(!rel)return []
  return k.members.flatMap(id=>{
   const w=r.work[id]
   if(!w||r.roster&&!r.roster.includes(id)||!w.verification&&!w.versions?.length&&!w.observation&&!w.assessment)return []
   return [{id,room:r.id,version:rel.n,lesson:rel.body.lesson,at:w.assessment?.at||w.verification?.at||r.started,
    observed:!!w.observation,work:!!w.versions?.length,independent:!!w.verification,assistance:w.hints||0,result:w.assessment?.status||'待评价'}]
  })
 })
}
function analyse(v,id,cid){
 check(v.user==='teacher','学情仅限任课教师。')
 const k=v.classes.find(x=>x.id===cid),q=v.campaigns.find(x=>x.id===id)
 check(k&&q&&!archived(q,k),'先选择本班已发放的问卷。')
 const g=q.groups[cid],f=q.items.find(x=>x.type==='ability')
 const reports=v.campaigns.filter(t=>!archived(t,k))
 const people=k.members.map(user=>{
  const a=g.answers[user],r=a&&g.checks[user]?.rev===a.rev?g.checks[user]:null
  const self=a?.values[f?.id]?.level||''
  const confirmed=!!(f&&r&&/^[1-5]$/.test(r.level))
  const history=reports.flatMap(t=>{
   const h=t.groups[cid],answer=h.answers[user],review=h.checks[user]
   if(!answer)return []
   const field=t.items.find(x=>x.type==='ability')
   return [{id:t.id,version:t.version,title:t.title,at:answer.at,rev:answer.rev,self:answer.values[field?.id]?.level||'',
    checked:review?.rev===answer.rev,level:field&&review?.rev===answer.rev?field.options[Number(review.level)+1]||'待核实':''}]
  })
  const practice=(v.practiceSignals||[]).filter(row=>v.classId===cid&&row.id===user)
  const matched=practice.filter(row=>row.independent&&row.result==='已掌握')
  return {user,rev:a?.rev||0,history,practice,matched:matched.length,self,confirmed,checked:!!r,
   status:!a?'未提交':!f?r?'已核对 · 无能力题':'待核对':confirmed?'已核实 · '+f.options[Number(r.level)+1]:!self?'未作答':self===f.options[0]?'暂不确定':self===f.options[1]?'自评未尝试':'自评待核实'}
 })
 const facts=matrix(q,k)
 return {...facts,people,checked:people.filter(p=>p.checked).length,verified:people.filter(p=>p.confirmed).length,
   independent:people.filter(p=>p.practice.some(t=>t.independent)).length,
   matched:people.filter(p=>p.matched&&p.rev).length,hasAbility:!!f,attached:v.classId===cid}
}
function moveHours(B,src,original,{from,to,amount,type,reason}){
 check(src.linked&&src.scope!=='general','调课只用于具体教学班。')
 const p=B.parsePlan(original,src),a=p.rows.find(x=>x.id===from),b=p.rows.find(x=>x.id===to)
 const n=Number(amount)
 check(a&&b&&a!==b,'请选择两次不同的课。')
 check(Number.isSafeInteger(n)&&n>0&&['theory','practice'].includes(type),'请核对学时数与类型。')
 check(typeof reason==='string'&&reason.trim()&&reason.length<=200,'请写明本班调整理由，最多 200 字。')
 check(a.hours>n&&b.hours+n<=40,'每课须保留 1 至 40 学时。')
 check((type==='theory'?a.theory:a.hours-a.theory)>=n,'调出的该类学时不足。')
 const label=x=>'第 '+x.week+' 周「'+x.topic+'」'
 const note=label(a)+' → '+label(b)+' · '+(type==='theory'?'理论':'实践')+' '+n+' 学时'
 a.hours-=n;b.hours+=n
 if(type==='theory'){a.theory-=n;b.theory+=n}
 for(const r of [a,b]){
  const flow=p.units[r.id]?.flow
  if(!flow)continue
  const times=B.splitTime(B.minutesOf(p,r),flow.map(x=>Math.max(1,x.minutes-1)))
  flow.forEach((x,i)=>x.minutes=times[i])
 }
 const changes=p.moves||[]
 check(changes.length<60,'已保留 60 条调整，请先导出并另建计划。')
 p.moves=[...changes,{from,to,note,reason:reason.trim(),batch:src.survey?.id||'',version:src.survey?.version||0}]
 return B.parsePlan(p,src)
}
const api={themes,theme,matrix,evidence,analyse,moveHours}
if(typeof module==='object'&&module.exports)module.exports=api
root.ClassInsights=api
})(globalThis,typeof module==='object'&&module.exports?require('./questionnaire.js'):globalThis.MixSurvey)
