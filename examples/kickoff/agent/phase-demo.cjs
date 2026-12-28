'use strict'
// Ephemeral, loopback-only. No agent, keychain, import from disk or user records.
const M=require('../model'),Q=require('../questionnaire')
require('../workflow')
function create(){
 let state=M.init({vocational:true,explore:true,lessonSamples:true})
 const run=(action,data,user='teacher',classId='k1')=>{
  const out=M.update(state,user,action,data,{course:'c1',classId})
  state=out.state
  return out.result
 }
 const other=run('class',{name:'2402 班',term:'秋季',hours:64}).classId
 run('admit',{id:'guest'},'teacher',other)
 run('registry.import',{scope:other,confirm:true,raw:'S24011,顾言,摄影 2402\nS24013,顾言,编导 2402'},'teacher',other)
 const plan=Q.starter(state.courses[0].draft)
 const id=run('form.save',{plan}).formId
 const batch=run('form.launch',{id,targets:['k1',other],rev:1,confirm:true}).campaignId
 const values={}
 for(const q of plan.items){
  if(q.type==='ability')values[q.id]={level:q.options[2]}
  if(q.type==='matrix')values[q.id]=q.rows.map((_,i)=>q.options[1+i%2])
  if(q.type==='multiple')values[q.id]=[q.options[0],q.options[1]]
 }
 run('form.answer',{id:batch,values,rev:0,partialRev:0},'lin')
 return state
}
function progress(s){
 const c=s.courses[0],k=c.classes[0],v=M.stateFor(s,'teacher',c.id,k.id)
 const group=v.campaigns[0]?.groups[k.id],plan=v.designs.current,origin=v.unitOrigin
 const releases=c.releases.filter(x=>x.classId===k.id),ids=releases.at(-1)?.studioIds||[]
 const jobs=v.deliveries.filter(x=>ids.includes(x.id))
 return {submitted:k.members.filter(id=>group?.answers[id]).length,total:k.members.length,
  design:plan?.rev||0,unit:origin?.scope===k.id?origin.rev:0,
  releases:releases.length,jobs:jobs.length,submissions:jobs.reduce((n,j)=>n+j.versions.length,0)}
}
if(require.main===module){
 const port=Number(process.argv[2]||8798)
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('端口范围为 1 至 65535')
 const server=require('../server.cjs')(null,{create,progress})
 server.listen(port,'127.0.0.1',()=>console.log('弥帧上课 · 本机联测 http://127.0.0.1:'+port+'/phase  ·  仅虚构班级，停止后清空。'))
}
module.exports={create,progress}
