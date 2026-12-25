'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const M=require('./model.js')
const Q=require('./questionnaire.js')

const at=n=>new Date(Date.UTC(2026,2,2,0,n)).toISOString()
const subject=(type,id,extra={})=>({...Q.field(type,id,'问题 '+id),...extra})
const make=(...items)=>({title:'课程调研',intro:'课程基础',items,allowEdit:true})
const form=()=>make(subject('yesno','q1',{required:true}),subject('long','q2'))
const setup=()=>{
 let state=M.init({vocational:true,explore:true})
 const act=(action,data,user='teacher',time=0,classId='k1',revision)=>{
  const next=M.update(state,user,action,data,{course:'c1',classId,revision},at(time))
  state=next.state
  return next.result
 }
 const read=(user='teacher',time=0,k='k1')=>M.stateFor(state,user,'c1',k,'',at(time))
 const save=(plan=form(),id='',rev=0)=>act('form.save',{plan,id,rev}).formId
 const send=(id,extra={})=>act('form.launch',{id,confirm:true,targets:['k1'],rev:1,...extra}).campaignId
 return {act,read,save,send}
}
const answer=(id,values={q1:'是'},rev=0,partialRev=0)=>({id,rev,partialRev,values})
test('开课、AI 能力、学习习惯、课后反馈、空白模板可编辑，课程常用题不带引用条件',()=>{
 const {act,read}=setup(),draft=read().draft
 const plans=['entry','ai','habit','feedback','blank'].map(t=>Q.cleanPlan(Q.starter(draft,t)))
 assert.ok(plans[0].items.some(q=>q.type==='matrix'))
 assert.ok(plans[1].items.some(q=>q.type==='ability'))
 assert.equal(plans.at(-1).items.length,0)
 const q=subject('short','q2',{when:{id:'q1',equals:'是'}})
 const data={order:[...Q.fieldTypes].reverse(),hidden:['rank'],rev:0,bank:[{label:'新题',question:q}]}
 act('form.prefs',data)
 assert.equal(read().formPrefs.bank[0].question.when,undefined)
 assert.equal(read().formPrefs.order[0],'section')
 assert.equal(read('li').formPrefs,undefined)
 assert.throws(()=>act('form.prefs',data),/已有更新/)
 assert.throws(()=>act('form.prefs',{...data,rev:1,hidden:data.order}),/保留一种/)
 assert.throws(()=>act('form.prefs',{...data,rev:1},'li'),/教师/)
})
test('题目调整与分支条件校验，隐藏分支不提交、不做必答校验',()=>{
 const spec=form()
 spec.items[1].when={id:'q1',equals:'是'}
 spec.items[1].required=true
 const q=Q.cleanPlan(spec)
 assert.deepEqual(Q.validateAnswers(q,{q1:'否',q2:'应被丢弃'}),{q1:'否'})
 assert.throws(()=>Q.validateAnswers(q,{q1:'是'}),/请完成/)
 assert.throws(()=>Q.cleanPlan(make(...[...q.items].reverse())),/条件/)
 assert.throws(()=>Q.cleanPlan(make(q.items[0],q.items[0])),/编号/)
 assert.throws(()=>Q.cleanPlan(make(subject('short','__proto__'))),/编号/)
 assert.throws(()=>Q.cleanPlan(make(subject('single','q2',{options:['甲','甲 ']}))),/重复/)
 assert.throws(()=>Q.cleanPlan(make(subject('multiple','q3',{min:3,max:2}))),/最少/)
 assert.throws(()=>Q.cleanPlan(make(subject('ability','q1'),subject('ability','q2'))),/一道/)
})
test('13 种作答题型加分节说明，检查日期、矩阵、分值、选项及数值边界',()=>{
 const q=Q.cleanPlan(make(...Q.fieldTypes.map(k=>subject(k,'q'+k,{required:true}))))
 const values={qsingle:'选项一',qmultiple:['选项二'],qdropdown:'选项一',qyesno:'否',qshort:'表演',qlong:'剧本',
  qnumber:'0',qdate:'2024-02-29',qscale:'5',qrating:'2',qmatrix:['选项一','选项三'],
  qrank:['选项三','选项一','选项二'],qability:{level:'暂不确定'}}
 const result=Q.validateAnswers(q,values)
 assert.equal(result.qnumber,0)
 assert.equal(Object.keys(result).length,13)
 for(const [k,v] of Object.entries({qdate:'2023-02-29',qscale:'6',qrating:'0',qmatrix:['','选项一'],
  qrank:['选项一','选项一','选项二'],qnumber:'Infinity',qmultiple:['选项四'],qability:{level:'X'},qshort:'A'.repeat(101)})){
  assert.throws(()=>Q.validateAnswers(q,{...values,[k]:v}),undefined,k)
 }
 assert.deepEqual(Q.validateAnswers(q,{qmatrix:['','选项一']},true),{qmatrix:['','选项一']})
})
test('修改题序和删除草稿保留已发版本，阻止同一版本重复发放',()=>{
 const {act,save,send,read}=setup(),id=save(),a=send(id)
 assert.throws(()=>send(id),/相同版本/)
 assert.throws(()=>act('form.save',{plan:form()},'li'),/教师/)
 const f=form();f.items.reverse();f.title='第二份'
 save(f,id,1)
 assert.throws(()=>save(f,id,1),/更新/)
 const b=send(id,{rev:2})
 act('form.remove',{id,rev:2,confirm:true})
 assert.equal(read().formDrafts.length,0)
 assert.deepEqual(read('li').forms.map(q=>[q.id,q.items[0].id,q.version]),[[a,'q1',1],[b,'q2',2]])
 assert.equal(read('li').formDrafts,undefined)
 assert.equal(read('guest').forms,undefined)
 assert.equal(read('admin').campaigns,undefined)
 assert.equal(read('screen').campaigns,undefined)
 assert.equal(read().releases.length,0)
})
test('服务时间到才可见，延后发布、取消排期和自动截止不依赖浏览器时钟',()=>{
 const {act,save,send,read}=setup(),draft=save()
 assert.throws(()=>send(draft,{opens:at(-5)}),/晚于/)
 assert.throws(()=>send(draft,{opens:at(10),closes:at(5)}),/截止/)
 assert.throws(()=>send(draft,{targets:['k9']}),/教学班/)
 const id=send(draft,{opens:at(10),closes:at(20)})
 assert.equal(read('li',9).forms.length,0)
 assert.equal(read('teacher',8).campaigns[0].status,'pending')
 assert.throws(()=>act('form.answer',answer(id),'li',9),/作答时间/)
 act('form.manage',{id,rev:1,confirm:true,op:'times',opens:at(12),closes:at(20)})
 assert.equal(read('li',10).forms.length,0)
 assert.equal(read('li',12).forms[0].status,'open')
 act('form.answer',answer(id),'li',12)
 assert.equal(read('li',20).forms[0].status,'closed')
 assert.equal(read('lin',20).forms[0].items.length,0)
 assert.throws(()=>act('form.answer',answer(id),'lin',20),/作答时间/)
 const other=send(save(),{opens:at(22)})
 act('form.manage',{id:other,op:'cancel',confirm:true,rev:1})
 assert.equal(read('li',23).forms.length,1)
})
test('不同教学班的范围、迟加入与暂停、恢复、提前结束、重新开放',()=>{
 const {act,save,send,read}=setup()
 const {classId:k}=act('class',{name:'另一教学班',term:'秋季',hours:8})
 const id=send(save(),{targets:[k]})
 assert.deepEqual(read('li').forms,[])
 assert.throws(()=>act('form.answer',answer(id),'li'),/本班问卷/)
 act('joinPolicy',{join:'auto'},'teacher',0,k)
 act('apply',{},'li',0,k)
 assert.equal(read('li',1,k).forms.length,1)
 const change=(op,rev)=>act('form.manage',{id,rev,op,confirm:true},'teacher',rev,k)
 change('pause',1)
 assert.throws(()=>act('form.partial',answer(id),'li',1,k),/作答时间/)
 change('resume',2)
 act('form.answer',answer(id),'li',2,k)
 change('close',3)
 assert.equal(read('li',3,k).forms[0].status,'closed')
 change('reopen',4)
 assert.equal(read('li',4,k).forms[0].own.rev,1)
})
test('暂存仅本人可见，交卷版本与暂存版本独立，锁定问卷不允许二次作答',()=>{
 const {act,save,send,read}=setup(),id=send(save({...form(),allowEdit:false}))
 act('form.partial',answer(id,{q2:'私有的未完成回答'}),'li')
 assert.equal(read('li').forms[0].draft.rev,1)
 for(const u of ['lin','teacher','screen','admin','guest'])assert.ok(!JSON.stringify(read(u)).includes('私有的未完成回答'),u)
 assert.throws(()=>act('form.answer',answer(id),'li'),/另一窗口/)
 act('form.answer',answer(id,{q1:'是',q2:'已交答卷'},0,1),'li')
 assert.equal(read('li').forms[0].draft,null)
 assert.equal(read().campaigns[0].groups.k1.answers.li.values.q2,'已交答卷')
 assert.ok(!JSON.stringify(read('lin')).includes('已交答卷'))
 assert.throws(()=>act('form.partial',answer(id,{q1:'否'},1),'li'),/不能修改/)
 assert.throws(()=>act('form.answer',answer(id),'guest'),/本班学生/)
})
test('学生自评与最高档核实分开，教师必须核对作品，修改答卷后可追溯旧记录',()=>{
 const {act,save,send,read}=setup()
 const ai=subject('ability','q1',{required:true})
 const id=send(save(make(ai))),data={level:ai.options.at(-1)}
 const verify={id,rev:1,user:'li',classId:'k1',level:'5',why:'演示有效',run:true,explain:true,iterate:true}
 act('form.answer',answer(id,{q1:data}),'li')
 assert.throws(()=>act('form.check',verify),/学习系统/)
 Object.assign(data,{piece:'学习游戏',name:'镜头排序',purpose:'自主编写和配置',demo:'完成一轮',change:'调整反馈'})
 act('form.answer',answer(id,{q1:data},1),'li')
 verify.rev=2
 assert.throws(()=>act('form.check',{...verify,run:false}),/核对/)
 act('form.check',verify)
 assert.equal(read().campaigns[0].groups.k1.checks.li.level,'5')
 act('form.answer',answer(id,{q1:{level:'暂不确定'}},2),'li')
 const g=read().campaigns[0].groups.k1
 assert.equal(g.checks.li,undefined)
 assert.equal(g.history.at(-1).check.why,'演示有效')
 assert.throws(()=>act('form.check',verify),/答卷已更新/)
})
