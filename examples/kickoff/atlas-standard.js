'use strict'
// Construct a proposal against the CURRENT standard editor, including unsaved
// teacher input. This module has no write path to a draft, release or grade.
;(function(root,A,V,W){
const {by,get,active,copy,targets}=A
const titles={position:'课程性质与定位',teaching:'教学设计与实施',resources:'教学条件与资源',assessment:'考核与评价',ethics:'课程思政',review:'教学质量保障'}
const role=r=>r.mapRole||Object.keys(titles).find(k=>titles[k]===r.label)
function rememberRole(r){
 const key=role(r)
 if(key&&!r.objective&&!r.analysis&&!r.modules)r.mapRole=key
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const join=(a,sep='，')=>[...new Set(a.map(s=>String(s??'').trim()).filter(Boolean))].join(sep)
const lines=(a)=>join(a,'\n')
const item=(name,v)=>v?name+'　'+v:''
const sentence=v=>v&&!/[。！？]$/.test(v)?v+'。':v
const heading=(s,v)=>v?item(s,sentence(v)):''
const field=(n,k)=>n.fields[k]
const names=ns=>join(ns.map(n=>n.title),'、')
const enumText=(a,fn)=>lines(a.map(n=>heading(n.title,fn(n,n.fields))))
const parentSet=(n,pool)=>pool.filter(p=>n.links.includes(p.id))
const linked=(n,pool)=>pool.some(p=>n.links.includes(p.id))
function scope(g){
 const industry=active(g,'industry')
 const job=active(g,'job').filter(n=>linked(n,industry)&&n.fields.task)
 const occupation=active(g,'occupation').filter(n=>linked(n,job)&&n.fields.action)
 const major=active(g,'major').filter(n=>linked(n,job)&&n.fields.role)
 const course=active(g,'course').filter(n=>linked(n,occupation)&&linked(n,major)&&n.fields.action)
 const child=k=>active(g,k).filter(n=>linked(n,course)&&n.fields.action)
 const skill=child('skill'),quality=child('quality'),value=child('value')
 const knowledge=active(g,'knowledge').filter(n=>n.fields.action&&(linked(n,course)||linked(n,skill)||
   (!A.parents(g,n).some(t=>['course','skill'].includes(t.kind))&&n.fields.reason)))
 const question=active(g,'question').filter(n=>linked(n,course))
 return {industry,job,occupation,major,course,skill,knowledge,quality,value,question}
}
function trace(g,n,b=scope(g)){
 const group=(k,pool)=>pool.filter(t=>t.kind===k&&t.links.includes(n.id))
 const occupation=parentSet(n,b.occupation)
 const job=b.job.filter(t=>occupation.some(o=>o.links.includes(t.id)))
 const industry=b.industry.filter(t=>job.some(j=>j.links.includes(t.id)))
 const major=parentSet(n,b.major)
 const skill=group('skill',b.skill)
 const knowledge=b.knowledge.filter(t=>t.links.includes(n.id)||linked(t,skill))
 const quality=group('quality',b.quality),value=group('value',b.value),question=group('question',b.question)
 return {industry,job,occupation,major,skill,knowledge,quality,value,question}
}
function modules(old,b,notes,editions){
 const bindings=new Map()
 for(const e of editions)for(const q of e.graphRef?.units||[])bindings.set(q.id,q.unit)
 const unit=n=>bindings.get(n.id)||n.unit
 const result=copy(old),groups=new Map()
 for(const n of b.course){
  const name=field(n,'module')
  if(!name)continue
  const group=groups.get(name)||[]
  group.push(n);groups.set(name,group)
 }
 const reserved=new Set()
 for(const [name,group] of groups){
  const ns=group.flatMap(n=>parentSet(n,b.occupation))
  const jobs=b.job.filter(j=>ns.some(o=>o.links.includes(j.id)))
  const i=old.findIndex(m=>m.id&&group.some(n=>unit(n)===m.id))
  const index=i>=0?i:old.findIndex(m=>m.title===name)
  const matches=new Set(group.map(unit).filter(id=>id&&old.some(m=>m.id===id)))
  const modes=[...new Set(group.map(n=>field(n,'mode')).filter(Boolean))]
  const hours=[...new Set(group.map(n=>field(n,'hours')).filter(Boolean))]
  if(matches.size>1||modes.length>1||hours.length>1||(index>=0&&reserved.has(index))){
   notes.push('「'+name+'」有不同的模块归属、组织方式或学时，请核对。');continue
  }
  const module={...old[index],title:name,mode:modes[0]||old[index]?.mode||'项目任务式'}
  const tasks=join(jobs.map(j=>j.fields.task),'、')
  const actions=join(group.map(n=>field(n,'action')),'。')
  const values={job:names(jobs),task:join([tasks,actions],'。'),evidence:join(group.map(n=>field(n,'evidence')),'、')}
  if(values.job.length>80||values.task.length>180||values.evidence.length>180){
   notes.push('「'+name+'」内容超出模块字段长度，已保留原模块。');continue
  }
  for(const [key,v] of Object.entries(values))if(v)module[key]=v
  if(hours.length)module.hours=+hours[0]
  if(index>=0){result[index]=module;reserved.add(index)}
  else if(result.length<24)result.push(module)
  else notes.push('「'+name+'」超过 24 个模块上限。')
 }
 if(old.length>reserved.size)notes.push('保留 '+(old.length-reserved.size)+' 个未匹配的原模块，请核对学时或自行调整。')
 return result
}
function plan(c,g,editions=[]){
 const b=scope(g),rows=copy(c.rows),notes=[],origins={},auto=[]
 const {industry,job,occupation,major,course,skill,knowledge,quality,value,question}=b
 const available=Object.values(b).flat().length,excluded=g.nodes.filter(n=>n.use).length-available
 if(excluded)notes.push(excluded+' 个节点的关联或内容待补全，未写入建议。')
 const slots={...c.at}
 for(const [k,label] of Object.entries(titles)){
  const marked=rows.findIndex(r=>r.mapRole===k)
  const index=marked>=0?marked:rows.findIndex(r=>role(r)===k)
  slots[k]=index>=0?index:slots[k]??-1
  if([slots.jobs,slots.goals,slots.modules].includes(slots[k]))slots[k]=-1
 }
 const basis=V.content(c.info),seen=new Set()
 function write(k,body,source,units){
  if(!body)return
  const i=slots[k],name=titles[k]||({jobs:V.jobTitle,goals:'课程目标',modules:'课程内容与要求'})[k]
  if(i<0||seen.has(i)){notes.push('未找到独立的「'+name+'」小节，已跳过。');return}
  if(body.length>1600){notes.push('「'+name+'」超过 1600 字，请缩小选用范围。');return}
  if(units&&units.length>24){notes.push('请先核对教学模块数量。');return}
  const r=rows[i],original=c.rows[i]
  r.body=body
  if(units)r.modules=units
  seen.add(i)
  origins[i]=source
  // Only blank, untouched reference material or an unchanged, previously
  // accepted graph suggestion is preselected. All other diffs start unchecked.
  const base=V.modules(c.info)
  const exampleUnits=!original.modules?.length||same(original.modules.map(({id,...rest})=>rest),base)
  const clean=(!original.body||basis.includes(original.body))&&exampleUnits
  const previous=[...editions].reverse().find(e=>e.graphRef?.labels.includes(original.label))
  if(clean||same(previous?.rows.find(r=>r.label===original.label),original))auto.push(i)
 }
 const position=lines([
  enumText(industry,(n,f)=>join([f.domain,f.product,f.region])),
  enumText(major,(n,f)=>join([f.indicator,f.role,f.before&&'前修衔接《'+f.before+'》',f.next&&'后续衔接《'+f.next+'》'],'。')),
  heading('职业面向',names(job))
 ])
 write('position',position,'行业、岗位与专业')
 const prior=V.readJobs(rows[slots.jobs]?.body)
 const work=job.map(j=>{
  const oc=occupation.filter(o=>o.links.includes(j.id))
  const abilities=join(oc.map(o=>join([o.title,o.fields.action,o.fields.criterion],'，')),'。')
  return [j.title,j.fields.task,abilities||prior.rows.find(t=>t[0]===j.title)?.[2]||'',j.fields.evidence]
 })
 if(work.length)write('jobs',V.writeJobs(work,prior.extra),'岗位与职业能力')
 const oldGoals=V.readGoals(rows[slots.goals]?.body)
 const reference=V.readGoals(basis[3]),protectedGoals=[]
 const earlier=[...editions].reverse().find(e=>e.graphRef?.labels.includes(e.rows.find(r=>r.objective)?.label))
 const last=V.readGoals(earlier?.rows.find(r=>r.objective)?.body)
 const summary=course.length?'学生完成本课程后，应能独立完成以下任务。\n'+enumText(course,(n,f)=>f.action):''
 const goals=[
  summary,
  enumText(skill,(n,f)=>join([f.action,f.criterion])),
  enumText(knowledge,(n,f)=>join([f.action,f.depth&&'达到“'+f.depth+'”层次'])),
  enumText(quality,(n,f)=>join([f.action,f.context])),
  enumText(value,(n,f)=>join([f.context,f.action]))
 ]
 // A teacher can fill just one dimension. Do not replace that choice when
 // completing the others, even on a later run against a new graph version.
 const combined=goals.map((v,i)=>{
  const custom=oldGoals[i]&&oldGoals[i]!==reference[i]&&
   (oldGoals[i]!==last[i]||earlier?.graphRef?.protectedGoals?.includes(i))
  if(custom){protectedGoals.push(i);return oldGoals[i]}
  return v||oldGoals[i]
 })
 if(goals.some(Boolean)){
  const kept=protectedGoals.map(i=>V.goalNames[i]).join('、')
  write('goals',V.writeGoals(combined),'课程能力与四类目标'+(kept?' · 保留教师的'+kept:''))
  if(kept)notes.push('保留教师的'+kept+'，其余目标按选用节点补充。')
 }
 if(course.length&&slots.modules>=0){
  const updated=modules(rows[slots.modules].modules,b,notes,editions)
  const body=enumText(course,(n,f)=>{
   const path=trace(g,n,b),goals=targets.map(k=>names(path[k])).filter(Boolean)
   return join([f.level,f.action,f.criterion&&'达成要求为'+f.criterion,
    names(path.occupation)&&'岗位要求为'+names(path.occupation),
    goals.length&&'关联目标包括'+goals.join('、')||''],'。')
  })
  write('modules',body,'课程能力与教学模块',updated)
  if(updated.length&&updated.reduce((s,m)=>s+(+m.hours||0),0)!==+c.info.hours)notes.push('请核对模块总学时。')
 }
 const tasks=lines([
  enumText(question,(n,f)=>join([f.type&&'作为'+f.type,f.phenomenon,f.probe],'。')),
  enumText(skill,(n,f)=>f.support),enumText(course,(n,f)=>f.support)
 ])
 write('teaching',tasks,'问题、技能与课程能力')
 write('resources',lines([enumText(major,(n,f)=>f.resources),enumText(occupation,(n,f)=>f.condition)]),'专业与职业能力')
 write('assessment',lines([
  enumText(course,(n,f)=>join([f.evidence&&'提交'+f.evidence,f.criterion,f.support],'。')),
  enumText(quality,(n,f)=>f.evidence&&'跨任务核对'+f.evidence),
  enumText(question,(n,f)=>f.retest&&'独立复测时'+f.retest)
 ]),'课程能力、素质与问题')
 write('ethics',enumText(value,(n,f)=>join([f.direction,f.context,f.action,f.evidence],'。')),'思政')
 write('review',enumText(question,(n,f)=>join([f.causes&&'待验证的原因有'+f.causes,f.probe,f.retest,f.feedback],'。')),'问题与复测反馈')
 const result=W.proposal(c,rows)
 if(!result.changes)return {note:lines([result.note,...notes])}
 const selected=result.changes.map(r=>r.index).filter(i=>auto.includes(i))
 const manual=result.changes.length-selected.length
 const note=lines(['依据图谱 V'+g.version+' 生成 '+result.changes.length+' 节建议。勾选后只更新标准草稿。',
   manual?'其中 '+manual+' 节已有自定内容，默认不选。采用会替换对应正文，请先对照。':'请对照原文，保留需要的修改。',...notes])
 return {...result,note,selected,origins,protectedGoals,version:g.version}
}
const api={titles,rememberRole,scope,trace,plan}
if(typeof module==='object'&&module.exports)module.exports=api
else root.AtlasStandard=api
})(globalThis,...(typeof module==='object'&&module.exports?[require('./atlas.js'),require('./vocational.js'),require('./standard-whole.js')]:[globalThis.CourseAtlas,globalThis.Vocational,globalThis.WholeStandard]))
