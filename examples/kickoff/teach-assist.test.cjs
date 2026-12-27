'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const A=require('./teach-assist'),P=require('./studio-core'),M=require('./model'),client=require('./agent/prepare.cjs')
const doc=()=>P.makeBook(M.init({vocational:true,explore:true,lessonSamples:true}).courses[0])
const model={name:'unit-test'}
const candidate=(id)=>({id,teacher:'对照两种做法',student:'标记一个差异',outcome:'对照记录',feedback:'按证据修订'})
test('整课建议仅发送核对过的文字和时长，不含学生、已写活动、私注、答案和图谱',async()=>{
 const b=doc(),steps=b.lessonFlow.steps
 b.memo='私密笔记';b.answer='内置答案';b.studio.tray.push({text:'内部图谱'})
 b.learner='林夏';steps[0].teacher='已有原文'
 const ids=steps.map(x=>x.id)
 const packet=A.packet(b,ids,'加入同伴互评')
 const calls=[]
 const out=await client.suggest({complete:async(...args)=>{
  calls.push(args)
  return JSON.stringify({steps:packet.steps.map(x=>candidate(x.id)).reverse()})
 }},model,{model:model.name,packet,notes:'不发送'})
 assert.equal(calls.length,1)
 assert.doesNotMatch(JSON.stringify(calls),/私密笔记|内置答案|内部图谱|林夏|已有原文|不发送/)
 assert.equal(out.suggestions.length,steps.length)
 const original=b.lessonFlow.steps[0].outcome
 const next=A.apply(b,ids,out.suggestions.map(({outcome})=>({outcome})))
 assert.equal(next.lessonFlow.steps[0].teacher,'已有原文')
 assert.equal(b.lessonFlow.steps[0].outcome,original)
 assert.equal(next.lessonFlow.steps[0].outcome,'对照记录')
 assert.deepEqual(b.studio,next.studio)
 assert.equal(next.memo,b.memo)
})
test('逐项权限校验，禁止缺项、重复、越权字段、工具操作、错误模型和陌生字段',async()=>{
 const b=doc(),ids=b.lessonFlow.steps.slice(0,2).map(x=>x.id)
 const p=A.packet(b,ids,'比较'),s=candidate('s1'),t=candidate('s2')
 for(const steps of [[s],[s,s],[s,{...t,action:'publish'}],[s,{...t,student:''}],[s,{...t,teacher:'x'.repeat(801)}]])assert.throws(()=>A.parse(p,JSON.stringify({steps})))
 assert.throws(()=>A.apply(b,ids,[{answer:'越权'},{}]))
 assert.throws(()=>A.validate({...p,profile:{}}))
 await assert.rejects(client.suggest({},model,{packet:p,model:'not-configured'}),/模型/)
})
test('本机建议随单元和操作意图变化，独立验证卡强制 L0',()=>{
 const b=doc(),steps=[{code:'P2',title:'练习',minutes:25},{code:'P3',title:'验证',minutes:5}]
 const plan=A.local(b,steps,'分步示范并互评',{topic:'轴线与动作',support:'分解起点与终点'})
 assert.match(plan[0].teacher,/轴线与动作.*分步/)
 assert.match(plan[0].teacher,/分解起点与终点/)
 assert.match(plan[0].student,/结对/)
 assert.doesNotMatch(plan[1].teacher,/分解起点与终点/)
 const p={title:'分镜',task:'分解动作',product:'两张图',evidence:'修改前后对照',minutes:'30',level:'5',criteria:'动作清晰'}
 assert.match(A.taskSheet(p).text,/L5/)
 assert.match(A.taskSheet({...p,independent:true}).text,/L0/)
 assert.throws(()=>A.taskSheet({...p,level:6}),/级别/)
})

test('任务单转卡保留时长，改为独立验证时同步修正自动页尾且不改变教师正文',()=>{
 const p={title:'镜头练习',task:'画出动作轴线',product:'图',evidence:'标注',minutes:'27',level:'5',criteria:'镜头连续'}
 const sheet=A.taskSheet(p)
 assert.equal(sheet.minutes,27)
 assert.equal(A.alignSheet(sheet.text,false),sheet.text)
 assert.equal(A.alignSheet(sheet.text,true),A.taskSheet({...p,independent:true}).text)
 assert.equal(A.alignSheet('L5 对照案例\n教师自写说明',true),'L5 对照案例\n教师自写说明')
 const codes=['B','O','P1','P2','P3','S']
 const rows=A.local(doc(),codes.map(code=>({code,minutes:5,title:code+' 片段'})),'',{support:'只在实践时给图示'})
 assert.deepEqual(rows.map(x=>x.teacher.includes('只在实践时给图示')),[false,false,false,true,false,false])
})
