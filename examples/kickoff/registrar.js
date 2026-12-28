'use strict'
// Course enrolments are kept independently from a student's identity.
// A transfer appends to one attempt. A retake starts in another class.
;(function(root){
const ensure=(x,msg)=>{if(!x)throw Error(msg)}
const nameOf=(s,M,id)=>M.actors[id]||s.studentsById?.[id]?.name
const dynamic=id=>typeof id==='string'&&/^stu[1-9]\d{0,11}$/.test(id)
const registered=(s,id)=>dynamic(id)&&Object.hasOwn(s.studentsById||{},id)
const keys=(s,M)=>[...M.students,...Object.keys(s.studentsById||{}).filter(dynamic)]
const access=(k,at)=>k?.office?.expires>at?k.office.mode:'none'
const allowed=(user,k,at,write=false)=>user==='teacher'||user==='admin'&&!!k&&(access(k,at)==='edit'||!write&&access(k,at)==='read')
const profiles=(s,M)=>keys(s,M).map((id,i)=>s.studentsById?.[id]||{id,name:M.actors[id],number:'DEMO-'+String(i+1).padStart(3,'0'),cohort:'示例行政班'})
const current=(c,k,id)=>c.attempts?.find(x=>x.student===id&&x.classId===k.id&&!x.ended)
const seen=(c,k,id)=>c.attempts?.some(x=>x.student===id&&x.route.some(h=>h.classId===k.id))
const prior=(c,id)=>c.attempts?.filter(x=>x.student===id)||[]
const past=(c,k,id)=>!!k&&!k.members.includes(id)&&!!seen(c,k,id)
const className=(c,id)=>c.classes.find(x=>x.id===id)?.name||'原教学班'
const stamp=(k,at,user,action,note)=>{(k.rosterLog??=[]).push({at,user,action,note})}
function field(raw,max){
 ensure(typeof raw==='string'&&raw.trim()&&raw.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(raw),'请核对文字和长度。')
 return raw.trim()
}
function start(c,k,id,at,uid,kind='修读'){
 const old=current(c,k,id)
 if(old)return old
 const record={id:uid('att'),student:id,classId:k.id,kind,at,route:[{classId:k.id,at}],credit:null}
 ;(c.attempts??=[]).push(record)
 return record
}
function enroll(c,k,id,at,uid){
 if(!k.members.includes(id))k.members.push(id)
 k.requests=k.requests.filter(x=>x!==id)
 if(k.refusals)delete k.refusals[id]
 return start(c,k,id,at,uid)
}
function parse(raw){
 ensure(typeof raw==='string'&&raw.length<=16000,'本次名单过长。')
 const lines=raw.trim().split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 if(/^学号[，,\t ]+姓名/.test(lines[0]||''))lines.shift()
 ensure(lines.length&&lines.length<=100,'一次请填写 1 至 100 名虚构学生。')
 const seen=new Set()
 return lines.map((line,i)=>{
  const parts=line.split(/[,，\t]/.test(line)?/\s*[,，\t]\s*/:/ +/).map(x=>x.trim()),[code,name,cohort='']=parts
  const number=code.normalize('NFKC').toUpperCase()
  ensure(parts.length>=2&&parts.length<=3&&/^[A-Z0-9][A-Z0-9_-]{1,23}$/.test(number)&&name&&name.length<=32&&cohort.length<=45&&!/[\x00-\x1f<>]/.test(name+cohort),'第 '+(i+1)+' 行请按“学号，姓名，行政班”填写，学号用 2 至 24 位字母、数字、短横线或下划线。')
  ensure(!seen.has(number),'本次名单有重复学号 '+number+'，请合成一行。')
  seen.add(number)
  return {number,name,cohort}
 })
}
function preview(directory,raw){
 const rows=parse(raw)
 return rows.map(row=>{
  const existing=directory.find(p=>p.number===row.number)
  if(existing){
   ensure(existing.name===row.name&&(!row.cohort||existing.cohort===row.cohort),'学号 '+row.number+' 与既有档案不符，请核对。')
   ensure(!existing.past,'学号 '+row.number+' 在本班已有历史修读，请使用转班或重修。')
  }
  return {...row,id:existing?.id||'',status:existing?.member?'已在班':existing?'沿用档案':'新建档案',namesake:directory.some(p=>p.name===row.name&&p.number!==row.number)||rows.some(p=>p.name===row.name&&p.number!==row.number)}
 })
}
function faculty(M,s,c,k,user,at){
 if(!['teacher','admin'].includes(user))return {}
 const teacher=user==='teacher',mode=teacher?'edit':access(k,at)
 const registry={mode,expires:k?.office?.expires||'',grant:access(k,at),restricted:!!k?.office,
  classes:c.classes.map(g=>({id:g.id,name:g.name,term:g.term,people:g.members.length,hours:g.hours,mode:teacher?'edit':access(g,at)}))}
 if(!k||!allowed(user,k,at))return {registry}
 // No answers, submissions, grades, private profile or cross-class reasons.
 const all=profiles(s,M)
 registry.people=all.filter(p=>teacher||k.members.includes(p.id)||k.requests.includes(p.id)).map(p=>{
  const rec=current(c,k,p.id),member=k.members.includes(p.id)
  return {...p,member,request:k.requests.includes(p.id),past:past(c,k,p.id),attempt:rec?.id||(member?'初次修读':''),
   history:prior(c,p.id).filter(r=>teacher||r.route.some(h=>h.classId===k.id)).map(r=>({
    id:r.id,kind:r.kind,ended:r.ended||'',credit:r.credit?.decision||'',route:r.route.filter(h=>teacher||h.classId===k.id).map(h=>({name:className(c,h.classId),at:h.at,end:h.end||''}))
   }))}
 })
 registry.log=(k.rosterLog||[]).slice(-100)
 registry.groupPlans=k.groupPlans||[]
 return {registry}
}
function editGuard(user,k,at){
 ensure(k&&allowed(user,k,at,true),'请取得本班有效的名单维护授权。')
}
function oldGuard(c,k,id){
 ensure(!past(c,k,id),'该生在本班已有历史修读，不能重新打开原班资料。')
}
function install(M){
 M.extend(ctx=>{
  const {s,c,k,user,action,data:p,at,uid,result}=ctx
  if(!action.startsWith('registry.'))return false
  ensure(user==='teacher'||user==='admin','仅任课教师与获授权的教务可以操作。')
  ensure(k&&c&&k.id===p.scope,'班级已变化，请重新核对。')
  ensure(p.confirm===true,'请先确认变更范围。')
  const audit=(title,text)=>stamp(k,at,user,title,text)
  if(action==='registry.access'){
   ensure(user==='teacher','仅任课教师可以授权。')
   const mode=M.one(p.mode,['none','read','edit'])
   const hours=mode==='none'?0:M.one(Number(p.hours),[1,24,168])
   k.office={mode,at,expires:new Date(Date.parse(at)+hours*3600000).toISOString()}
   audit('教务权限',mode==='none'?'已撤回':(mode==='read'?'名单只读':'名单维护')+' · '+hours+' 小时')
   return true
  }
  editGuard(user,k,at)
  const directory=profiles(s,M),find=id=>directory.find(r=>r.id===id)
  const quiet=g=>ensure(!c.rooms.some(r=>r.classId===g.id&&r.active),'该班正在上课，请先结束本次课堂再调整名单。')
  switch(action){
   case 'registry.edit':{
    const name=field(p.name,45),term=field(p.term,45)
    ensure(!c.classes.some(t=>t.id!==k.id&&t.name===name&&t.term===term),'本学期已有同名教学班。')
    audit('更新教学班',k.name+' · '+k.term+' → '+name+' · '+term)
    Object.assign(k,{name,term});break
   }
   case 'registry.import':{
    const list=preview(directory.map(x=>({...x,member:k.members.includes(x.id),past:past(c,k,x.id)})),p.raw)
    if(user==='admin')ensure(list.every(r=>!r.id||k.members.includes(r.id)||k.requests.includes(r.id)),'部分学号需任课教师核对后安排。')
    ensure(directory.length+list.filter(x=>!x.id).length<=500,'本机试用最多保留 500 位虚构学生。')
    let added=0,created=0
    for(const r of list){
     if(!r.id){
      r.id=uid('stu')
      ;(s.studentsById??={})[r.id]={id:r.id,name:r.name,number:r.number,cohort:r.cohort}
      s.personal[r.id]=M.person()
      created++
     }
     if(k.members.includes(r.id))continue
     enroll(c,k,r.id,at,uid);added++
    }
    result.enrolled=added;result.created=created
    audit('批量入班','加入 '+added+' 人 · 新建 '+created+' 档 · 跳过 '+(list.length-added)+' 人')
    break
   }
   case 'registry.transition':{
    quiet(k)
    const person=find(p.id)
    ensure(person&&k.members.includes(p.id),'学生不在本班。')
    const kind=M.one(p.kind,['转班','结束修读','重修']),reason=field(p.reason,180)
    const target=kind==='结束修读'?null:c.classes.find(x=>x.id===p.destination&&x.id!==k.id)
    if(kind!=='结束修读'){
     ensure(target,'请选择同一课程下的其他教学班。')
     editGuard(user,target,at);quiet(target)
     ensure(!target.members.includes(p.id)&&!seen(c,target,p.id),'目标班已有此人的修读，请选择新教学班。')
    }
    const rec=start(c,k,p.id,at,uid)
    rec.route.at(-1).end=at
    k.members=k.members.filter(x=>x!==p.id)
    if(kind==='转班'){
     rec.classId=target.id;rec.route.push({classId:target.id,at})
    }else rec.ended=at
    if(target){
     const next=kind==='重修'?start(c,target,p.id,at,uid,'重修'):rec
     if(kind==='重修')next.previous=rec.id
     enroll(c,target,p.id,at,uid)
     stamp(target,at,user,kind+'入班',person.name+' · '+person.number+' · '+reason)
     result.attempt=next.id
    }
    audit(kind,person.name+' · '+person.number+(target?' → '+target.name:'')+' · '+reason)
    break
   }
   case 'registry.retake':{
    const person=find(p.id),rec=prior(c,p.id).find(a=>a.id===p.previous&&a.ended)
    ensure(user==='teacher'&&person&&rec&&!seen(c,k,p.id)&&!k.members.includes(p.id),'请在未修读过的新班级办理重修。')
    const reason=field(p.reason,180),next=start(c,k,p.id,at,uid,'重修')
    next.previous=rec.id
    enroll(c,k,p.id,at,uid)
    audit('重修入班',person.name+' · '+person.number+' · '+reason)
    break
   }
   case 'registry.credit':{
    const rec=current(c,k,p.id)
    ensure(rec?.previous&&k.members.includes(p.id),'仅适用于重修记录。')
    const decision=M.one(p.decision,['待复核','不抵免','准予抵免'])
    const reason=field(p.reason,180)
    rec.credit={at,by:user,decision,reason}
    audit('抵免意见',find(p.id).number+' · '+decision+' · '+reason)
    break
   }
   case 'registry.groups':{
    const label=field(p.name,42)
    ensure(!k.groupPlans?.some(x=>x.name===label),'已有同名分组方案。')
    const rows=fieldLines(p.groups)
    const ids=new Set()
    const groups=rows.map((line,i)=>{
     const members=line.split(/[,，\s]+/).map(n=>{
      const record=directory.find(x=>x.number===n.toUpperCase())
      ensure(record&&k.members.includes(record.id)&&!ids.has(record.id),'每个学号须属于本班，且只能在本方案中出现一次。')
      ids.add(record.id);return record.id
     })
     ensure(members.length<=12,'每组最多 12 人。')
     return {name:'第 '+(i+1)+' 组',members}
    })
    ensure((k.groupPlans||[]).length<30,'本班已有 30 套分组方案。')
    ;(k.groupPlans??=[]).push({name:label,id:uid('team'),groups,at})
    audit('新建分组',label+' · '+ids.size+' 人');break
   }
   case 'registry.useGroups':{
    const r=ctx.r,plan=k.groupPlans?.find(x=>x.id===p.plan)
    ensure(user==='teacher'&&plan&&r?.active&&r.classId===k.id,'请在本班进行中的课堂调用。')
    ensure(!r.groups.length&&!r.teamInvites,'本场已有小组或邀请，请保留原作品归属。')
    ensure(plan.groups.every(g=>g.members.every(id=>k.members.includes(id))),'成员有变动，请按新名单另建分组。')
    r.teamInvites={name:plan.name,groups:structuredClone(plan.groups)}
    audit('课堂分组邀请',plan.name);break
   }
   default:throw Error('未知名单操作。')
  }
  return true
 })
}
function fieldLines(raw){
 ensure(typeof raw==='string'&&raw.trim()&&raw.length<=14000,'请逐行填写小组学号。')
 return raw.trim().split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
}
function invitation(k,r,user){
 if(!r?.active||!k?.members.includes(user))return null
 const i=r.teamInvites?.groups.findIndex(g=>g.members.includes(user))??-1
 return i<0||r.groups.some(g=>g.members.includes(user))?null:{name:r.teamInvites.name,group:r.teamInvites.groups[i].name,index:i}
}
function accept(k,r,user,uid){
 const choice=invitation(k,r,user)
 ensure(choice,'分组邀请不适用或已接受。')
 let g=r.groups.find(t=>t.templateIndex===choice.index)
 if(!g){
  g={id:uid('g'),name:choice.group,templateIndex:choice.index,members:[],lead:user,roles:{},messages:[],approvals:[],revision:0,text:'',history:[],submitted:false}
  r.groups.push(g)
 }
 ensure(!g.submitted,'本组已交稿，请联系教师。')
 g.members.push(user);g.roles[user]=g.lead===user?'组长':'组员';g.revision++;g.approvals=[]
}
const api={nameOf,dynamic,registered,keys,access,allowed,profiles,faculty,install,oldGuard,enroll,preview,past,accept,invitation,stamp}
root.ClassRegistrar=api
if(typeof module==='object'&&module.exports)module.exports=api
})(globalThis)
