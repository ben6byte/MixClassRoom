'use strict'
const L=require('../library-core.js')
const {core,units,recommendations,rank}=require('./extract.cjs')
const {experience,nodeVersion,version}=require('./memory.cjs')

// Match only evidence from this material. User prompts, filenames, model prose and
// past notes aren't evidence. The native model and all course nodes stay local.
const description=n=>[n.title,n.fields?.action].filter(Boolean).join('。').slice(0,180)
function candidates(j,c){
 const picks=j.points?.length?j.points:rank(j.lines,'',8)
 const rows=[...new Set(picks.map(p=>p.index))].slice(0,8)
  .map(index=>({index,text:j.lines[index]?.text})).filter(x=>x.text)
 const nodes=L.graph(c).nodes.filter(n=>n.use!==false&&core.includes(n.kind))
 return {rows,nodes}
}
function evidence(n,x,sim=0){
 const tokens=new Set(units(x.text)),title=units(n.title),desc=units(n.fields?.action)
 const hits=title.filter(t=>tokens.has(t)),extra=desc.filter(t=>!hits.includes(t)&&tokens.has(t))
 const exact=n.title.length>=2&&x.text.includes(n.title)
 const lexical=recommendations([n],x.text)[0]
 const score=lexical?.score||0
 const details=extra.length/Math.sqrt(Math.max(1,desc.length))
 // Weak semantic similarity by itself is too ambiguous for an automatic link.
 const anchor=hits.length+extra.length
 const topical=sim>=.79&&anchor>=2||sim>=.83&&anchor>=1
 const strong=exact||score>=1.3||hits.length>=3||details>=1.3||topical||
  score>=.65&&anchor>=3||sim>=.76&&score>=.58&&anchor>=2
 const possible=strong||anchor>=2&&(score>=.42||details>=.55||sim>=.72)
 if(!possible)return
 const reason=lexical?.reason||'原文与节点要求都提到「'+[...hits,...extra].slice(0,3).join('、')+'」'
 return {id:n.id,kind:n.kind,index:x.index,score:score+details*.65+Math.max(0,sim-.6)*3,
  reason,semantic:sim>=.76,strong,exact}
}
function decide(j,c,grounded,now){
 const {votes,hints}=experience(c,j,now)
 const matched=[]
 for(const entry of grounded){
  const best={...entry},v=votes.get(best.id)
  if(v?.yes&&v.no){
   best.history='审核有分歧 · '+v.yes+' 份保留，'+v.no+' 份移除，本次只看原文'
   best.conflict=true
  }else if(v&&v.total>=1.1&&v.yes+v.no>=2){
   // An independent, repeated signal may only nudge order, never pass the evidence gate.
   const boost=Math.min(.16,.05*v.total)
   best.score+=v.yes?boost:-boost
   best.history=v.yes?v.yes+' 份相近资料保留了此关联':v.no+' 份相近资料移除了此关联，请留意差异'
  }
  if(best.history)best.reviews=v.examples
  matched.push(best)
 }
 matched.sort((a,b)=>Number(b.strong)-Number(a.strong)||b.score-a.score)
 const autoIds=matched.filter(x=>x.strong).slice(0,3).map(x=>x.id)
 return {matched:matched.slice(0,6),autoIds,hints}
}
async function associate(j,getCourse,readers,signal){
 // Keep evidence scores independent of feedback. An excluded review or a change
 // of policy must not require a fresh download, transcript or model invocation.
 const initial=getCourse(j.course)
 if(j.graph===nodeVersion(initial)&&j.grounded)return {
  ...(j.suggest?decide(j,initial,j.grounded):{matched:[],autoIds:[],hints:[]}),memory:version(initial)
 }
 // Compare against the current graph again after native inference completes.
 for(let attempt=0;attempt<3;attempt++){
  const c=getCourse(j.course),graph=nodeVersion(c),{rows,nodes}=candidates(j,c)
  let scores=[]
  if(j.suggest&&readers.match&&rows.length&&nodes.length){
   const lines=rows.map(x=>x.text.slice(0,220))
   for(let start=0;start<nodes.length;start+=96){
    signal?.throwIfAborted()
    const batch=nodes.slice(start,start+96)
    const matrix=await readers.match(lines,batch.map(description),signal).catch(()=>[])
    if(matrix.length!==rows.length||!matrix.every(row=>row.length===batch.length&&row.every(Number.isFinite))){
     scores=[];break
    }
    matrix.forEach((row,i)=>{(scores[i]??=[]).push(...row)})
   }
  }
  signal?.throwIfAborted()
  const current=getCourse(j.course)
  if(nodeVersion(current)!==graph)continue
  const grounded=j.suggest?nodes.map((n,idx)=>rows.map((row,i)=>evidence(n,row,scores[i]?.[idx])).filter(Boolean)
   .sort((a,b)=>Number(b.strong)-Number(a.strong)||b.score-a.score)[0]).filter(Boolean):[]
  const result=j.suggest?decide(j,current,grounded):{matched:[],autoIds:[],hints:[]}
  const graphMethod=!j.suggest?'自动关联已关闭':!nodes.length?'暂无可用节点':scores.length?'本机语义模型与原文核对':'本机关键词匹配'
  return {...result,grounded,graph,graphMethod,memory:version(current)}
 }
 throw Error('图谱正在更新，原件已保存，请稍后重试。')
}
module.exports={candidates,decide,associate}
