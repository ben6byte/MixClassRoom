'use strict'
const test=require('node:test'), assert=require('node:assert/strict')
const M=require('./model'),R=require('./registrar')
// The local topic can be validated before it is wired into the shared shell.
if(!M.registrar)R.install({...M,person:()=>M.init().personal.guest})
const instant=n=>new Date(Date.UTC(2026,11,27,1,n)).toISOString()
function scenario(){
 let s=M.init({vocational:true}),minute=0
 const raw=()=>s,course=()=>s.courses[0],klass=k=>course().classes.find(x=>x.id===k)
 const act=(action,p={},user='teacher',classId='k1')=>{
  const answer=M.update(s,user,action,p,{course:'c1',classId},instant(minute))
  s=answer.state;return answer.result
 }
 const reg=(op,p,user='teacher',cid='k1')=>act('registry.'+op,{scope:cid,confirm:true,...p},user,cid)
 const see=(user='teacher',cid='k1')=>R.faculty(M,s,course(),klass(cid),user,instant(minute)).registry
 const other=act('class',{name:'2402',term:'秋季',hours:64}).classId
 return {act,reg,see,other,raw,course,klass,advance:()=>minute+=61}
}
test('整批导入先核对，同名保留，复用同学号，冲突行不产生半份名单',()=>{
 const {reg,see,raw,other}=scenario()
 const rawList='学号，姓名，行政班\nf11，小青，动画 2401\nF12\t小青\t编导 2402'
 const res=reg('import',{raw:rawList})
 assert.equal(res.enrolled,2)
 assert.equal(see().people.find(x=>x.number==='F11').cohort,'动画 2401')
 assert.equal(res.created,2)
 assert.equal(reg('import',{raw:rawList}).enrolled,0)
 const ids=see().people.filter(p=>p.name==='小青').map(x=>x.id)
 assert.equal(new Set(ids).size,2)
 assert.equal(reg('import',{raw:rawList},'teacher',other).created,0)
 assert.ok(see('teacher',other).people.filter(x=>ids.includes(x.id)).every(x=>x.member))
 const before=JSON.stringify(raw())
 assert.throws(()=>reg('import',{raw:'Z192,小白\nF11,改名'}),/不符/)
 assert.equal(JSON.stringify(raw()),before)
 assert.throws(()=>reg('import',{raw:'AB1,甲\naB1,乙'}),/重复/)
 assert.throws(()=>reg('import',{raw:'F33,甲',confirm:false}),/确认/)
 assert.throws(()=>reg('import',{raw:'F33,甲'},'li'),/教师/)
})
test('教务按班、权限和期限访问，读写分离，撤权和到期后旧请求立即失效',()=>{
 const {reg,see,advance,other}=scenario()
 assert.equal(see('admin').people,undefined)
 reg('access',{mode:'read',hours:1})
 assert.equal(see('admin').people.length,2)
 assert.equal(see('admin',other).people,undefined)
 assert.throws(()=>reg('edit',{name:'新班',term:'春节'},'admin'),/授权/)
 reg('access',{mode:'edit',hours:1})
 reg('edit',{name:'新班',term:'春季'},'admin')
 assert.throws(()=>reg('transition',{id:'li',kind:'转班',destination:other,reason:'换班'},'admin'),/授权/)
 advance()
 assert.equal(see('admin').people,undefined)
 assert.throws(()=>reg('edit',{name:'伪造',term:'春季'},'admin'),/授权/)
 reg('access',{mode:'edit',hours:1})
 reg('access',{mode:'none'})
 assert.equal(see('admin').people,undefined)
 assert.throws(()=>reg('access',{mode:'edit',hours:1},'admin'),/仅任课/)
 assert.throws(()=>reg('edit',{name:'错误',term:'春季',scope:other}),/班级/)
})
test('同次转班保留原始记录和修读标识，重修另建记录并由教师决定抵免',()=>{
 const {reg,act,see,other,klass,course}=scenario()
 reg('import',{raw:'AB10,示例甲'})
 const student=see().people.find(x=>x.number==='AB10')
 const moved=reg('transition',{kind:'转班',reason:'班次调整',destination:other,id:student.id})
 assert.equal(moved.attempt,student.attempt)
 assert.equal(klass('k1').members.includes(student.id),false)
 assert.ok(klass(other).members.includes(student.id))
 assert.equal(see().people.find(x=>x.id===student.id).history[0].route.length,2)
 assert.throws(()=>R.oldGuard(course(),klass('k1'),student.id),/历史修读/)
 const target=act('class',{name:'重修班',term:'春季',hours:64}).classId
 const fresh=reg('transition',{kind:'重修',reason:'第二次学习',destination:target,id:student.id},'teacher',other)
 assert.notEqual(fresh.attempt,student.attempt)
 const person=()=>see('teacher',target).people.find(x=>x.id===student.id)
 assert.equal(person().history.at(-1).credit,'')
 reg('credit',{decision:'不抵免',reason:'重做项目',id:student.id},'teacher',target)
 assert.equal(person().history.at(-1).credit,'不抵免')
 assert.equal(person().history[0].credit,'')
 assert.throws(()=>reg('transition',{kind:'转班',destination:other,reason:'返回',id:student.id},'teacher',target),/已有/)
})
test('保留多套分组，学生接受后才入组，不得重复或跨班加入',()=>{
 const {reg,klass}=scenario()
 const name='项目 A'
 reg('groups',{name,groups:'DEMO-001 DEMO-002'})
 reg('groups',{name:'项目 B',groups:'DEMO-001\nDEMO-002'})
 assert.throws(()=>reg('groups',{name:'项目 C',groups:'DEMO-001\nDEMO-001'}),/一次/)
 assert.throws(()=>reg('groups',{name:'项目 C',groups:'DEMO-003'}),/本班/)
 const k=klass('k1'),r={active:true,groups:[],teamInvites:k.groupPlans[0]}
 assert.equal(k.groupPlans.length,2)
 assert.equal(R.invitation(k,r,'guest'),null)
 assert.equal(R.invitation(k,r,'li').name,name)
 assert.deepEqual(r.groups,[])
 R.accept(k,r,'li',()=> 'g1')
 assert.deepEqual(r.groups[0].members,['li'])
 assert.throws(()=>R.accept(k,r,'li',()=> 'g1'),/邀请/)
 R.accept(k,r,'lin',()=> 'g2')
 assert.deepEqual(r.groups[0].members,['li','lin'])
})
