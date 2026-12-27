'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model'),Q=require('./questionnaire'),B=require('./blueprint'),I=require('./insights'),F=require('./design-files')
function setup(){
 let state=M.init({vocational:true,explore:true}),n=0
 const time=()=>new Date(Date.UTC(2026,11,2,2,0,++n)).toISOString()
 function act(action,data,user='teacher',classId='k1'){
  const r=M.update(state,user,action,data,{course:'c1',classId},time());state=r.state;return r.result
 }
 const view=(user='teacher',cid='k1')=>M.stateFor(state,user,'c1',cid,'',time())
 const other=act('class',{name:'2402 班',hours:64,term:'秋季'}).classId
 act('admit',{id:'guest'},'teacher',other)
 const items=[Q.field('yesno','q1','能独立开发学习系统吗'),{...Q.field('multiple','q2','偏好方式'),options:['跟做','讨论','自主'],when:{id:'q1',equals:'是'}},Q.field('short','q3','备注')]
 const form=act('form.save',{plan:{items,title:'前测',allowEdit:true}}).formId
 const id=act('form.launch',{id:form,targets:['k1',other],rev:1,confirm:true}).campaignId
 return {act,id,view,other,raw:()=>state}
}
test('按班暂停，另一班继续作答，保持本班暂存，全局暂停期间不可恢复',()=>{
 const {act,view,other,id}=setup()
 const before=B.source(view('teacher',other),other,id)
 const hold={id,classId:'k1',rev:1,pause:true,confirm:true}
 act('form.partial',{id,rev:0,partialRev:0,values:{q3:'私人暂存'}},'li')
 act('form.hold',hold)
 assert.equal(view('li').forms[0].status,'paused')
 assert.equal(view('guest',other).forms[0].status,'open')
 assert.deepEqual(B.source(view('teacher',other),other,id).basis,before.basis)
 assert.doesNotMatch(JSON.stringify(view()),/私人暂存/)
 assert.throws(()=>act('form.hold',hold),/更新/)
 assert.throws(()=>act('form.answer',{id,values:{q1:'否'},partialRev:1,rev:0},'li'),/作答时间/)
 act('form.answer',{id,values:{q1:'否'},rev:0,partialRev:0},'guest',other)
 act('form.manage',{id,rev:2,confirm:true,op:'pause'})
 assert.throws(()=>act('form.hold',{...hold,pause:false,rev:3}),/时间/)
 act('form.manage',{id,rev:3,confirm:true,op:'resume'})
 assert.equal(view('li').forms[0].status,'paused')
 act('form.hold',{...hold,pause:false,rev:4})
 assert.equal(view('li').forms[0].draft.values.q3,'私人暂存')
 assert.throws(()=>act('form.hold',{...hold,rev:5},'admin'),/教师/)
})
test('按实际展示题目计算分母，开放题、临时答卷和普通选择题不充当 AI 能力证据',()=>{
 const {act,view,id}=setup()
 const answer=values=>({id,values,rev:0,partialRev:0})
 act('form.answer',answer({q1:'是',q2:['讨论','跟做'],q3:'学生开放回答'}),'li')
 act('form.answer',answer({q1:'否',q2:['跟做']}),'lin')
 act('form.check',{id,classId:'k1',user:'li',rev:1,why:'原核实意见'})
 const report=I.analyse(view(),id,'k1')
 assert.equal(report.verified,0)
 assert.equal(report.checked,1)
 assert.equal(report.items[1].skipped,1)
 assert.equal(report.items[1].n,1)
 assert.equal(report.items[1].counts.reduce((x,y)=>x+y.n,0),2)
 assert.doesNotMatch(JSON.stringify(report),/学生开放回答|原核实意见/)
 assert.throws(()=>I.analyse(view('li'),id,'k1'),/教师/)
 assert.equal(I.analyse({...view(),practiceSignals:[{id:'li',independent:true,result:'需再练习'},{id:'lin',independent:true,result:'已掌握'}]},id,'k1').matched,1)
 act('form.answer',{...answer({q1:'否'}),rev:1},'li')
 assert.equal(I.analyse(view(),id,'k1').checked,0)
})
test('同一修读人核对作品与独立验证，课堂正文、评语、他班不入分析',()=>{
 const fixture={rooms:[{id:'r',classId:'k',release:'v',started:'now',work:{li:{verification:{text:'未公开内容'},hints:2,assessment:{status:'已掌握',note:'教师私注'}},lin:{observation:'课堂正文'}}},
  {id:'other',classId:'else',release:'v',work:{li:{verification:{}}}}],releases:[{id:'v',classId:'k',n:3,body:{lesson:'验收课'}}]}
 const data=I.evidence(fixture,{id:'k',members:['li']})
 assert.equal(data.length,1)
 assert.equal(data[0].assistance,2)
 assert.doesNotMatch(JSON.stringify(data),/未公开内容|教师私注|课堂正文|other/)
})
test('本班景别调给轴线 2 实践学时，三份文件同源，保留自写流程并隔离其他班、课标与学生',()=>{
 const {view,act,other,id}=setup(),v=view(),src=B.source(v,'k1',id)
 const plan=B.start(src),a=plan.rows[3],b=plan.rows[4]
 a.topic='景别';b.topic='轴线'
 const flow=B.unitFor(src,plan,a).flow
 flow[1].teacher='教师自写指导'
 plan.units[a.id]={flow}
 const args={from:a.id,to:b.id,type:'practice',amount:2,reason:'景别已有基础，优先轴线实操'}
 const shifted=I.moveHours(B,src,plan,args)
 assert.deepEqual(B.total(shifted),B.total(plan))
 assert.deepEqual([a.hours,b.hours],[4,4])
 assert.deepEqual(shifted.rows.slice(3,5).map(r=>r.hours),[2,6])
 assert.equal(shifted.units[a.id].flow.reduce((s,r)=>s+r.minutes,0),90)
 assert.equal(shifted.units[a.id].flow[1].teacher,'教师自写指导')
 for(const file of [F.outline(src,shifted),F.schedule(src,shifted),F.unit(src,shifted,shifted.rows[3],[])])assert.match(JSON.stringify(file),/优先轴线实操/)
 const rows=F.details(src,shifted)
 assert.equal(rows.filter(row=>row.at(-1).includes(args.reason)).length,2)
 assert.equal(rows[1].at(-1),'')
 for(const type of ['overall','schedule','excel','unit']){
  const data=Buffer.from(F.make(src,shifted,type,{unit:b.id}).bytes).toString()
  assert.match(data,/学情依据/)
  assert.match(data,/优先轴线实操/)
 }
 assert.throws(()=>I.moveHours(B,src,plan,{...args,amount:4}),/学时/)
 assert.throws(()=>I.moveHours(B,src,plan,{...args,type:'theory'}),/不足/)
 assert.throws(()=>I.moveHours(B,src,plan,{...args,reason:' '}),/理由/)
 assert.throws(()=>I.moveHours(B,B.source(v,'general'),plan,args),/具体教学班/)
 act('design.prepare',{plan:shifted,unit:a.id,scope:'k1',batch:id,basis:src.basis,rev:0,planId:v.planId,confirm:true})
 assert.equal(view().unitOrigin.moves[0].reason,args.reason)
 assert.equal(view().designs.current.plan.moves.length,1)
 assert.equal(view('teacher',other).designs.current,null)
 assert.deepEqual(view().draft.standard,v.draft.standard)
 for(const user of ['li','admin','screen'])assert.doesNotMatch(JSON.stringify(view(user)),/优先轴线实操|教师自写指导/)
})
