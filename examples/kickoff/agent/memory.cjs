'use strict'
// Private per-course record. Only the local teacher API returns the audit trail.
// Explicit evidence and the latest decision count, never the number of saves.
const {randomUUID}=require('node:crypto')
const {active,clean,ok}=require('../model.js')
const L=require('../library-core.js')
const {units,hash}=require('./extract.cjs')
const day=86400000
const titleOf=n=>hash(JSON.stringify([n.id,n.kind,n.title,n.fields,n.use]))
const nodeVersion=c=>hash(JSON.stringify(L.graph(c).nodes.map(titleOf)))
const same=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id))
const log=c=>c.agentReviews||[]
const latest=(c,job)=>log(c).find(e=>e.job===job)
const identity=j=>'material-'+j.id
const sampleKey=j=>hash(j.lines.map(l=>l.text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')).join(''))
const termsOf=j=>units(j.lines.map(l=>l.text).join(' ').slice(0,12000)).slice(0,240)
function evidenceSummary(points,entries){
 const changes=[]
 for(const x of points){
  const after=entries.find(y=>y.index===x.index)
  if(after?.point!==x.point)changes.push({index:x.index,before:x.point,after:after?.point||''})
 }
 for(const x of entries)if(!points.some(y=>y.index===x.index))changes.push({index:x.index,before:'',after:x.point})
 return {added:changes.filter(x=>!x.before).length,removed:changes.filter(x=>!x.after).length,
  edited:changes.filter(x=>x.before&&x.after).length,changes}
}
// Capture actions, not guesses about what someone understood by opening a clip.
function operations(j,viewed,points,before,after){
 const actions=[...new Set(viewed.map(i=>'定位'+j.lines[i].kind))]
 if(points?.added)actions.push('补充原文要点')
 if(points?.removed)actions.push('删减要点')
 if(points?.edited)actions.push('改写知识点')
 if(!same(before,after))actions.push('调整图谱关联')
 return actions
}
function record(c,j,item,previous,p,at,action,previousPoints){
 const method=clean(p.reviewMethod,50),note=clean(p.reviewNote,400)
 const before=previous||[],after=item?.nodeIds||[],pending=action==='defer'
 const nodes=L.graph(c).nodes
 const ids=new Set([...before,...after,...(j.autoIds||[])])
 const viewed=Array.isArray(p.viewed)?[...new Set(p.viewed)].filter(i=>Number.isSafeInteger(i)&&j.lines[i]).slice(0,24):[]
 const event={
  id:randomUUID(),at,job:j.id,item:item?.id||identity(j),source:j.assets[0].key,digest:sampleKey(j),terms:termsOf(j),
  action,method,note,viewed,format:j.format,title:item?.title||j.title,reviewer:'teacher',
  before:[...before],after:pending?[]:[...after],automatic:[...(j.autoIds||[])],
  nodes:nodes.filter(n=>ids.has(n.id)).map(n=>({id:n.id,title:n.title,key:titleOf(n)})),
  points:pending?null:evidenceSummary(previousPoints||j.points||[],item.agent.segments),
  excluded:pending||p.excludeMemory===true,changes:[],prior:latest(c,j.id)?.id||''
 }
 event.operations=pending?[]:operations(j,viewed,event.points,before,after)
 c.agentReviews??=[]
 c.agentReviews.unshift(event)
 return event
}
function toggle(c,p,at){
 const e=log(c).find(x=>x.id===p.review)
 ok(e&&e.action!=='defer'&&e===latest(c,e.job),'此记录已有后续审核或尚未通过。')
 ok(typeof p.exclude==='boolean'&&p.exclude!==e.excluded,'参考状态已变化，请重新核对。')
 e.changes.push({at,excluded:p.exclude,reason:clean(p.reason,200)})
 e.excluded=p.exclude
}
// Decide which independent examples are still comparable. Filtering is deliberately
// after deduplication: an excluded correction must never revive a previous mistake.
function history(c,now=new Date().toISOString()){
 const seen=new Set(),nodes=new Map(L.graph(c).nodes.map(n=>[n.id,titleOf(n)]))
 const files=new Map(c.resources.map(f=>[f.id,f]))
 const entries=log(c).map(e=>{
  const keys=['j'+e.job,'s'+e.source,'d'+e.digest]
  const newer=keys.some(k=>seen.has(k))
  keys.forEach(k=>seen.add(k))
  const f=files.get(e.item),age=Math.max(0,(Date.parse(now)-Date.parse(e.at))/day)
  const status=newer?'已有新审核':e.action==='defer'?'存疑待复核':e.excluded?'不参与参考':
   !f?.agent?.accepted||!active(f,now)||f.agent.assetKey!==e.source?'原件不可用':
   !same(e.after,f.nodeIds||[])||e.nodes.some(n=>nodes.get(n.id)!==n.key)?'图谱已变化':
   age>180?'已超过 180 天':!e.method&&!e.note&&(e.operations||[]).every(op=>op.startsWith('定位'))?'仅记录通过':'可供参考'
  return {e,status,age,current:!newer}
 })
 return entries
}
const version=(c,now)=>hash(JSON.stringify(c.agentMemoryPaused?'paused':history(c,now).filter(x=>x.status==='可供参考').map(x=>x.e.id)))
function summarize(c,now){
 const entries=history(c,now),stats=new Map(),habits=new Map()
 for(const {e,status} of entries){
  if(status!=='可供参考')continue
  for(const step of e.operations||[])habits.set(step,(habits.get(step)||0)+1)
  if(!e.method)continue
  stats.set(e.method,(stats.get(e.method)||0)+1)
 }
 const methods=[...stats].map(([method,count])=>({method,count})).sort((a,b)=>b.count-a.count)
 const practices=[...habits].filter(([,count])=>count>=2).sort((a,b)=>b[1]-a[1])
 return {paused:!!c.agentMemoryPaused,methods,practices,items:entries.map(({e,status,current})=>{
  const {terms,source,digest,nodes,draft,...visible}=e
  return {...visible,nodes:nodes.map(({id,title})=>({id,title})),status,current}
 })}
}
function experience(c,j,now=new Date().toISOString()){
 const material=new Set(termsOf(j)),digest=sampleKey(j)
 const votes=new Map(),methods=new Map()
 const none={votes,hints:[]}
 if(c.agentMemoryPaused||material.size<4)return none
 for(const {e,status,age} of history(c,now)){
  if(status!=='可供参考'||e.job===j.id||e.source===j.assets[0].key||e.digest===digest)continue
  const hits=e.terms.filter(t=>material.has(t)).length
  const similarity=hits/Math.sqrt(material.size*e.terms.length)
  if(hits<4||similarity<.32)continue
  // One decision per source. A missing tag that was never proposed isn't a rejection.
  const weight=Math.pow(.5,age/90)
  for(const id of new Set([...e.before,...e.after,...e.automatic])){
   const a=votes.get(id)||{yes:0,no:0,total:0,examples:[]}
   if(a.examples.length<6||!a.yes&&e.after.includes(id)||!a.no&&!e.after.includes(id))a.examples.push(e.id)
   if(e.after.includes(id))a.yes++
   else a.no++
   a.total+=weight
   votes.set(id,a)
  }
  if(e.method){
   const m=methods.get(e.method)||{method:e.method,count:0,total:0}
   m.count++;m.total+=weight
   methods.set(e.method,m)
  }
 }
 const hints=[...methods.values()].filter(m=>m.count>=2&&m.total>=1.1).sort((a,b)=>b.total-a.total)
  .slice(0,2).map(({method,count})=>({method,count}))
 return {votes,hints}
}
module.exports={identity,latest,record,toggle,history,summarize,experience,version,nodeVersion,same}
