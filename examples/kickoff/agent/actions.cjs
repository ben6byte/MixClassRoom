'use strict'
// A single room write commits all intermediate changes or none of them.
// The request carries selections; source text, media, course and time codes come from the local record.
const M=require('../model.js')
require('../workflow.js')
const F=require('../lesson-flow.js')
const {nodeVersion}=require('./tasks.cjs')
const {ok,need,clean}=M
const course=(s,id)=>s.courses.find(c=>c.id===id)
function updateAgent(state,user,action,p,ctx,store,now=new Date().toISOString()){
 ok(user==='teacher','仅教师可确认入库和备课。')
 ok(ctx.revision===state.revision,'草稿已更新，请刷新并重新选择。')
 const c=course(state,ctx.course)
 ok(c,'请先进入课程。')
 const run=(s,a,d)=>M.update(s,user,a,d,{...ctx,revision:s.revision},now)
 if(action==='agentApprove'){
  const j=store.job(need(p.job,100))
  ok(j?.course===c.id&&j.status==='ready'&&j.ticket===p.ticket,'整理记录已变化，请重新打开本课程的候选内容。')
  ok(!c.resources.some(f=>f.agent?.jobId===j.id),'这份资料已经确认过，请直接从知识库引用。')
  ok(p.confirm===true,'核对原文和来源后，请确认本次入库。')
  ok(p.graph===nodeVersion(c),'课程图谱有更新，请重新打开，核对推荐节点。')
  ok(Array.isArray(p.nodeIds)&&p.nodeIds.length>0,'请至少选择一个课程图谱节点。')
  ok(Array.isArray(p.entries)&&p.entries.length>0&&p.entries.length<=8,'请保留 1 至 8 条已核实的知识点。')
  const segments=p.entries.map(({index,point})=>{
   const src=j.lines[index]
   ok(Number.isSafeInteger(index)&&src,'找不到对应原文，请重新指定出处。')
   const {text:quote,kind,part,page,picture,start,end}=src
   return {index,point:need(point,400),quote,kind,part,page,picture,start,end}
  })
  const content=segments.map((x,i)=>(i+1)+'．'+x.point).join('\n')
  const first=run(state,'kbCollect',{title:need(p.title,90),content,source:j.source,format:j.format,purpose:p.purpose,nodeIds:p.nodeIds})
  const id=first.result.id
  const next=run(first.state,'archive',{id,scope:'private',shelf:'个人知识库',tags:clean(p.tags,260)})
  const item=course(next.state,c.id).resources.find(x=>x.id===id)
  item.agent={jobId:j.id,assetKey:j.assets[0].key,author:clean(p.author,90),duration:j.duration,segments,skill:j.skill,version:j.version,
   method:j.method,question:j.question,accepted:now,licence:j.licence,graph:p.graph}
  return {...next,result:{id}}
 }
 ok(['agentPlace','agentUnlink'].includes(action),'不支持的操作。')
 const f=c.resources.find(x=>x.id===p.id)
 ok(f?.agent,'请选择本课程已确认的知识。')
 const selected=need(p.planId,120)
 const base=selected===c.planId?state:run(state,'switchLesson',{id:selected}).state
 const current=course(base,c.id)
 const doc=F.fromDraft(current.draft,current.unitOrigins?.[selected])
 const step=doc.steps.find(x=>x.id===p.stepId)
 ok(step,'环节有变化，请重新选择。')
 const other=(step.references||[]).filter(x=>x.id!==f.id)
 if(action==='agentUnlink'){
  ok(step.resources.includes(f.id),'此环节已没有该引用。')
  step.resources=step.resources.filter(x=>x!==f.id)
  if(other.length)step.references=other
  else delete step.references
 }else{
  ok(f.status==='ready'&&M.active(f,now),'这份资料的授权已失效。')
  const r=store.job(f.agent.jobId)
  ok(r?.assets[0]?.key===f.agent.assetKey,'原件已变化，请重新核对。')
  ok(Number.isInteger(p.segment)&&f.agent.segments[p.segment],'请选择已确认的知识点。')
  const ref={id:f.id,segment:p.segment,usage:need(p.usage,90),question:clean(p.question,320)}
  if(p.start!=null||p.end!=null){
   ok(Number.isFinite(p.start)&&Number.isFinite(p.end)&&p.start>=0&&p.start<p.end&&p.end<=f.agent.duration,'请核对片段的起止秒数。')
   Object.assign(ref,{start:p.start,end:p.end})
  }
  if(!step.resources.includes(f.id))step.resources.push(f.id)
  step.references=[...other,ref]
 }
 const next=run(base,'draft',{planId:selected,lessonFlow:doc})
 return {...next,result:{id:f.id,stepId:step.id,planId:selected}}
}
module.exports={updateAgent}
