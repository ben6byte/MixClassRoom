/* Shared domain, used by the local browser and the Node service. No DOM or network. */
'use strict'
;(function (global) {
const actors={teacher:'王老师',li:'李晨',lin:'林夏',guest:'陈佳',admin:'教务员',screen:'课堂大屏'}
const students=['li','lin','guest']
const chapters=['课程基本信息','课程性质与定位','岗位任务与能力分析','课程目标','课程内容与要求','教学设计与实施','教学条件与资源','考核与评价','课程思政','教学质量保障','附录']
const customHints=['先列出你能直接观察到的事实。','找出两条能够相互对照的证据。','换一个角度检查证据能否支持结论。','逐项核对结论、证据与适用条件，并尝试迁移到另一情境。']
const hints=['选一位人物，看看他在两个镜头中的位置。','比较同一人物与画面两侧的距离。','连接对话双方，核对机位是否在连线的同侧。','两机分处轴线两侧可能造成银幕方向反转。可用全景交代移动后再建立新轴线。']
const points=['人物位置','轴线规则','摄影机位','空间连续','剪辑点','过肩构图','人物视线','动作衔接','景别变化','光线方向']
const ok=(v,m)=>{if(!v)throw new Error(m)}
const clean=(x,n=3000)=>{ok(x==null||typeof x==='string','请检查输入内容');const s=(x||'').trim();ok(s.length<=n,'输入超过 '+n+' 字');return s}
const need=(x,n=3000)=>{const s=clean(x,n);ok(s,'请填写必要内容');return s}
const one=(v,vs)=>{ok(vs.includes(v),'选项不可用');return v}
const number=(x,min,max)=>{let n=Number(x);ok(String(x??'').trim()&&Number.isFinite(n)&&n>=min&&n<=max,'请输入 '+min+' 至 '+max+' 之间的数值');return n}
const copy=x=>structuredClone(x)
function seedDraft(name='微电影编导',demo=false) {
 const goal=demo?'能为双人对话选择机位，说明人物移动后如何保持画面连续。':''
 return {scenario:demo?'book':'custom',markers:demo?[...points]:['目标','观察','证据','实践','评价'],name,major:'AI微短剧创作',type:'微专业',hours:64,goal,
  standard:chapters.map((label,i)=>({label,body:i===3?goal:'',objective:i===3})),
  modules:demo?[{title:'双人对话与视线',mode:'项目任务式'},{title:'多人调度',mode:'能力导向'}]:[],
  lesson:demo?'第 3 次课 · 轴线与机位':'第 1 次课',
  prompt:demo?'观察两个镜头，用自己的话描述你看到的变化。':'',
  task:demo?'为书店对话安排三个机位，提交分镜与拍摄理由。':'',
  memo:'',answer:demo?hints[3]:'',helper:1,team:'lead',verify:'flex',resourceIds:[],clips:[],
  flow:['导入','观察','示范','小组实践','独立验证','总结'],minutes:90}
}
function makeCourse(id,name,demo=false){
 return {id,pre:{},publicName:name,publicMajor:'AI微短剧创作',draft:seedDraft(name,demo),classes:demo?[{id:'k1',name:'2401 班',term:'秋季',hours:64,members:['li','lin'],requests:[]}]:[],
  sources:[],shelves:['个人知识库'],plans:[],planId:id+'-base',releases:[],rooms:[],history:[],resources:[],reviews:[],gradeLog:[]}
}
function person(){return {study:{},notes:[],self:[],pin:'course',progress:0,mode:'原声',privateText:'',savedPractice:'',badges:[]}}
function init(){
 const c=makeCourse('c1','微电影编导',true)
 const s={schema:1,revision:0,seq:1,courses:[c],personal:Object.fromEntries(students.map(id=>[id,person()])),contributions:[],settings:{team:'任课教师',focus:'提醒',budget:0},log:[]}
 return s
}
function room(id,release){return {id,release:release.id,classId:release.classId,active:true,control:'电脑',transfer:null,mode:'follow',step:0,
  revealed:[],activity:false,answers:false,question:'',questionId:id+'-0',rounds:[],broadcast:'',publicCount:false,showItem:'',privateRecord:'',
  work:{},groups:[],questions:[],feedback:[],posts:[],attendance:[],started:release.time,ended:null}}
function work(){return {survey:'',observation:'',first:'',hints:0,beforeHint:'',notes:'',practice:'',oral:'',doubt:'',verification:null,assessment:null,versions:[],log:[]}}
function permits(r,k,who){
 if(!r?.study||r.scope==='private')return false
 if(!r.scope||r.scope==='course')return true
 if(r.classId!==k?.id)return false
 if(r.scope==='class')return true
 return r.scope==='people'&&(who?r.people.includes(who):r.people.some(id=>k.members.includes(id)))
}
function standardVersions(c){
 return c?.standards?.length?c.standards:[{n:1,at:'',action:'initial',rows:c.draft.standard,sources:[]}]
}
function editionOf(c,k){
 return k?.standardEdition||standardVersions(c).at(-1)
}
function currentBody(c,k){
 const edition=editionOf(c,k),goal=edition.rows.find(row=>row.objective)?.body||''
 return {...c.draft,standard:edition.rows,goal}
}
function courseDetails(d,data){
 const info=d.info??={}
 for(const key of ['nature','category','code','level','previous','next','intro']){
  if(key in data)info[key]=clean(data[key],key==='intro'?1600:100)
 }
 for(const key of ['credits','lecture','practice']){
  if(key in data)info[key]=String(data[key]??'').trim()===''?'':String(number(data[key],0,2000))
 }
}
function saveEdition(c,before,at,action,sourceIds=[]){
 if(!c||!before||JSON.stringify(before)===JSON.stringify(c.draft.standard))return
 c.standards??=[{n:1,at:'',action:'initial',rows:copy(before),sources:[]}]
 const sources=[]
 if(action==='standard'){
  ok(Array.isArray(sourceIds)&&sourceIds.length<=40,'请检查引用的标准来源')
  for(const id of new Set(sourceIds)){
   const s=c.bases?.find(q=>q.id===id)
   ok(s,'编制依据已变化，请重新核对')
   sources.push({id:s.id,kind:s.kind,title:s.title})
  }
 }
 c.standards.push({n:c.standards.at(-1).n+1,at,action,rows:copy(c.draft.standard),sources})
 if(c.standards.length>24)c.standards=c.standards.slice(-24)
}
function publish(s,c,k,at,options={}){
 const d=currentBody(c,k)
 ok(k,'请先创建教学班')
 ok(d.goal&&d.lesson&&d.prompt&&d.task,'请补齐课程目标、课次、观察问题和实践任务')
 const clips=d.clips||[]
 const source=[...new Set([...d.resourceIds,...clips.map(q=>q.sourceId)])].map(id=>c.resources.find(v=>v.id===id))
 ok(source.every(r=>r&&r.status==='ready'&&permits(r,k)&&active(r,at)),'引用中有未入库、过期或未授权自学的素材，请先移除或补充授权')
 const due=expiry(options.due,at)
 if(due)ok(source.every(r=>!r.expiry||r.expiry>=due),'资源授权早于任务截止日，请调整期限或替换资源')
 const snap={standardNo:editionOf(c,k).n,planId:c.planId||c.id+'-base',due,id:'v'+(++s.seq),n:c.releases.length+1,classId:k.id,courseId:c.id,className:k.name,time:at,body:copy(d),resources:copy(source)}
 c.publicName=d.name;c.publicMajor=d.major;c.releases.push(snap);return snap
}
const today=t=>new Date(Date.parse(t)+8*3600000).toISOString().slice(0,10)
function expiry(value,at){
 if(!value)return ''
 const v=clean(value,10),time=Date.parse(v+'T00:00:00Z')
 ok(Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===v&&v>=today(at),'请填写有效的到期日（北京时间）')
 return v
}
const active=(r,t)=>!r.revoked&&(!r.expiry||r.expiry>=today(t))
const studyKey=(c,k,r)=>[c.id,k?.id||'',r?.id||''].join('/')
function audience(s,c,v,r,at,who){
 if(!v)return null
 const d=v.body
 const a={due:v.due||'',scenario:d.scenario||'book',id:v.id,n:v.n,lesson:d.lesson,prompt:d.prompt,goal:d.goal,flow:d.flow,className:v.className,major:d.major,name:d.name,minutes:d.minutes,
  task:r?.activity?d.task:'',answer:r?.answers?d.answer:'',helper:d.helper,verify:d.verify,team:d.team}
 const k=c.classes.find(q=>q.id===v.classId)
 const files=v.resources.filter(x=>c.resources.some(e=>e.id===x.id&&permits(e,k,who)&&active(e,at))&&active(x,at)&&permits(x,k,who))
 a.files=files.filter(f=>d.resourceIds.includes(f.id)).map(({title,content,source})=>({title,content,source}))
 for(const clip of d.clips||[]){
  const src=files.find(x=>x.id===clip.sourceId)
  if(src)a.files.push({title:src.title+' · '+clip.kind,source:src.source,content:clip.kind==='引用片段'?src.content.slice(clip.start,clip.end):clip.body})
 }
 return a
}
function stateFor(s,user,course,classId,roomId,time=new Date().toISOString()){
 one(user,Object.keys(actors))
 const teacher=user==='teacher',student=students.includes(user),admin=user==='admin'
 const c=course?s.courses.find(v=>v.id===course):s.courses[0],k=classId?c?.classes.find(v=>v.id===classId):c?.classes[0]
 const noScreen={revision:s.revision,user,board:null}
 if(!c||(classId&&!k)){if(user==='screen')return noScreen;throw Error('课程或教学班已变更，请重新选择')}
 const member=!!k?.members.includes(user)
 const rr=c.rooms.filter(r=>r.classId===k?.id&&(!student||!r.roster||r.roster.includes(user)))
 const r=roomId?rr.find(v=>v.id===roomId):rr.at(-1)
 if(roomId&&!r){if(user==='screen')return noScreen;throw Error('课堂不属于本班或当前身份')}
 const latest=c.releases.filter(v=>v.classId===k?.id).at(-1)
 const prepare=c.pre?.[latest?.id]||{}
 const v=r?c.releases.find(v=>v.id===r.release):latest
 const list=s.courses.map(o=>({id:o.id,name:teacher?o.draft.name:o.publicName,major:teacher?o.draft.major:o.publicMajor||'AI微短剧创作',classes:o.classes.map(q=>({id:q.id,name:q.name,term:q.term,join:q.join||'request'}))}))
 const meta={revision:s.revision,user,course:c.id,classId:k?.id||'',roomId:r?.id||'',catalog:list}
 const board=r?.active?{id:r.id,mode:r.mode,step:r.step,stage:v.body.flow[r.step],title:v.body.lesson,course:v.body.name,version:v.n,scenario:v.body.scenario||'book',questionId:r.questionId,question:r.question||v.body.prompt,broadcast:r.broadcast,
  task:r.activity?v.body.task:'',revealed:r.revealed.map(j=>({n:j+1,label:(v.body.markers||points)[j]})),count:r.publicCount?{done:Object.values(r.work).filter(w=>w.observation).length,total:k.members.length}:null}:null
 
 if(admin)return {...meta,settings:s.settings,adminLog:(s.adminLog||[]).filter(q=>!q.classId||q.classId===k?.id),classes:c.classes.map(q=>({id:q.id,name:q.name,term:q.term,people:q.members.length,requests:q.requests.length,hours:q.hours})),stats:rr.map(z=>{const v=c.releases.find(q=>q.id===z.release);const work=Object.values(z.work);return {id:z.id,active:z.active,lesson:v.body.lesson,version:v.n,started:z.started,total:(z.roster||k.members).length,submitted:work.filter(x=>x.observation).length,groups:z.groups.length,done:z.groups.filter(x=>x.submitted).length,handedIn:work.filter(x=>x.versions.length).length,assessed:work.filter(x=>x.assessment&&x.assessment.status!=='待评价').length}})}
 const post=s.contributions.filter(p=>p.course===c.id&&p.classId===k?.id&&!p.withdrawn&&active(p,time))
 const allow=post.filter(p=>p.status==='stored'&&p.live&&p.uses.includes('study')).map(p=>({id:p.id,title:p.title,text:p.text,credit:p.credit,attachment:p.attachment}))
 const shown=post.find(p=>p.id===r?.showItem&&p.status==='stored'&&p.uses.includes('display'))
 if(board&&shown)board.example={title:shown.title,text:shown.text,credit:shown.credit,attachment:shown.attachment}
 if(user==='screen')return {revision:s.revision,user,board}
 // Public board is a fresh allowlist. User data never enters it by spreading course or room.
 if(teacher){
  const history=rr.map(z=>({id:z.id,release:z.release,active:z.active,started:z.started}))
  const view=copy(r)
  if(view)for(const w of Object.values(view.work)){delete w.notes;delete w.practice;delete w.beforeHint;delete w.first}
  return {...meta,board,pre:latest?{version:latest.id,issued:prepare.issued||0,entries:copy(prepare.sent||{})}:null,draft:c.draft,standards:standardVersions(c),bases:c.bases||[],standardTemplates:s.standardTemplates||[],shelves:c.shelves||['个人知识库'],sources:c.sources||[],plans:c.plans||[],planId:c.planId||c.id+'-base',classes:c.classes,klass:k,releases:c.releases,resources:c.resources,history,room:view,version:v,changes:c.history,
    posts:post.map(({privateId,owner,...rest})=>rest),reviews:c.reviews,gradeLog:c.gradeLog}
 }
 ok(student,'身份不可用')
 const {study={},...profile}=s.personal[user]
 const personal={...profile,...(study[studyKey(c,k,r)]||study[studyKey(c,k,null)]||{})}
 personal.portfolio=[]
 for(const course of s.courses)for(const session of course.rooms){
  const w=session.work[user]
  if(!w)continue
  const snapshot=course.releases.find(q=>q.id===session.release)
  personal.portfolio.push({course:course.id,classId:session.classId,roomId:session.id,courseName:snapshot.body.name,lesson:snapshot.body.lesson,className:snapshot.className,goal:snapshot.body.goal,at:session.started,
    assessment:w.assessment,versions:w.versions.map(x=>({n:x.n,at:x.at,score:x.appeal?.decision?.score??x.feedback?.score??null})),attempts:w.log.filter(a=>a.kind==='观察').length})
 }
 const basic={...meta,personal,member,refusal:k?.refusals?.[user]||'',pending:!!k?.requests.includes(user),myPosts:s.contributions.filter(p=>p.owner===user&&p.course===c.id)}
 if(!member)return {...basic,roomId:''}
 const own=r?.work[user]||work(),min={...basic,board,pre:latest?{version:latest.id,...copy(prepare.personal?.[user]||{}),issued:prepare.issued||0,explanation:!c.rooms.some(x=>x.release===latest.id)&&prepare.issued===4&&latest.body.helper>=4&&prepare.personal?.[user]?.level>=4?latest.body.answer:'',canEdit:!c.rooms.some(x=>x.release===latest.id)}:null,history:rr.map(z=>({id:z.id,active:z.active,started:z.started})),assigned:c.releases.filter(q=>q.classId===k.id).map(q=>({...audience(s,c,q,null,time,user),myPrep:copy(c.pre?.[q.id]?.personal?.[user]||null),submitted:rr.some(room=>room.release===q.id&&room.work[user]?.versions.length)})),latest:audience(s,c,latest,null,time,user),version:audience(s,c,v,r,time,user),materials:allow}
 if(!r)return min
 const groups=r.groups.map(g=>g.members.includes(user)?g:{id:g.id,name:g.name,count:g.members.length})
 return {...min,work:own,room:{id:r.id,questionId:r.questionId,active:r.active,mode:r.mode,activity:r.activity,answers:r.answers,step:r.step,groups,
   questions:r.questions.filter(q=>q.owner===user),joined:r.attendance.includes(user)},hint:own.hints?(v.body.scenario==='custom'?customHints:hints).slice(0,Math.min(own.hints,r.answers?4:3,v.body.helper)):[]}
}
const lessonFields=['lesson','prompt','task','memo','answer','helper','team','verify','resourceIds','clips','flow','minutes','scenario','markers']
function lessonCopy(d){return Object.fromEntries(lessonFields.filter(k=>k in d).map(k=>[k,copy(d[k])]))}
function archiveDraft(c,at,action){
 c.history.push({at,action,body:copy(c.draft)})
 if(c.history.length>24)c.history=c.history.slice(-24)
}
const extensions=[]
const api={standardVersions,editionOf,currentBody,students,actors,chapters,points,hints,seedDraft,init,copy,ok,one,need,clean,number,active,permits,expiry,studyKey,stateFor,extend(fn){extensions.push(fn)}}
function update(original,user,action,data={},context={},at=new Date().toISOString()){
 if(context.revision!=null)ok(context.revision===original.revision,'数据已更新，请刷新后重新核对')
 const s=copy(original)
 one(user,Object.keys(actors))
 const c=s.courses.find(v=>v.id===context.course),k=c?.classes.find(v=>v.id===context.classId),r=c?.rooms.find(v=>v.id===context.roomId&&k&&v.classId===k.id)
 const v=c?.releases.find(v=>v.id===r?.release)
 const uid=p=>p+(++s.seq)
 const teacher=()=>ok(user==='teacher','此操作仅限教师')
 const student=()=>ok(students.includes(user),'此操作仅限学生')
 const enrolled=()=>{student();ok(k?.members.includes(user),'请先加入本教学班');ok(!r?.roster||r.roster.includes(user),'未参与这次修读')}
 const live=()=>ok(r?.active,'请先选择正在进行的课堂')
 const mine=()=>{enrolled();ok(r,'当前没有课堂记录');return r.work[user]??=work()}
 const result={}
 ok(!context.classId||k,'无效教学班')
 ok(!context.roomId||r,'无效课堂')
 if(r?.active&&['control','end','clearDisplay','usePost','designate'].includes(action)){
  const device=context.device||'电脑'
  if(action==='control'&&data.kind==='accept')ok(device===r.transfer,'请在目标设备确认接管')
  else ok(device===r.control,'请在当前主控设备操作')
 }
 ok(c||action==='create','课程已切换，请刷新后重试')
 const d=c?.draft
 const beforeStandard=user==='teacher'&&d?copy(d.standard):null
 const restored=action==='restoreDraft'?c.history.at(-1-Number(data.offset)):null
 if(c&&user==='teacher'&&['draft','module','moduleMove','standard','link','restoreDraft','adopt','newLesson','switchLesson','importLesson','clip','unlinkClip'].includes(action))archiveDraft(c,at,action)
 switch(action) {
 case 'create':{
  teacher();const next=makeCourse(uid('c'),need(data.name,90))
  if(data.copyFrom){const src=s.courses.find(t=>t.id===data.copyFrom);ok(src,'找不到来源');next.draft=copy(src.draft);next.draft.name=need(data.name,90);next.draft.resourceIds=[];next.draft.clips=[];next.draft.memo=''}
  for(const key of ['major','type'])if(data[key])next.draft[key]=need(data[key],90)
  if(data.hours)next.draft.hours=number(data.hours,1,2000)
  if(data.goal){next.draft.goal=need(data.goal,1600);next.draft.standard.find(q=>q.objective).body=next.draft.goal}
  courseDetails(next.draft,data)
  s.courses.push(next);Object.assign(result,{course:next.id,classId:'',roomId:''});break}
 case 'draft':{
  teacher()
  for(const f of ['name','major','type','goal','lesson','prompt','task','answer','memo'])if(f in data)d[f]=f==='name'?need(data[f],90):clean(data[f],['major','type','lesson'].includes(f)?90:1600)
  courseDetails(d,data)
  for(const f of ['hours','minutes'])if(f in data)d[f]=number(data[f],1,2000)
  if('helper' in data)d.helper=one(+data.helper,[0,1,2,3,4,5])
  if('team' in data)d.team=one(data.team,['lead','all'])
  if('verify' in data)d.verify=one(data.verify,['now','later','flex'])
  if('flow' in data){const stages=need(data.flow,440).split(/[\n、]+/).map(s=>s.trim()).filter(Boolean);ok(stages.length&&stages.length<=40,'请保留 1 到 40 个教学环节');d.flow=stages}
  const goal=d.standard.find(q=>q.objective);if(goal)goal.body=d.goal
  if('scenario' in data)d.scenario=one(data.scenario,['book','custom'])
  if('markers' in data){
   d.markers=need(data.markers,650).split(/[\n、]+/).map(q=>q.trim()).filter(Boolean)
   ok(d.markers.length&&d.markers.length<=20&&d.markers.every(q=>q.length<=52),'请提供 1 到 20 个揭示点，每项不超过 52 字')
  }
  break}
 case 'newLesson':case 'switchLesson':case 'importLesson':{
  teacher();c.plans??=[];c.planId??=c.id+'-base'
  const old={id:c.planId,body:lessonCopy(d),at}
  let next
  if(action==='newLesson'){
   next={id:uid('plan'),body:lessonCopy(data.copy?d:seedDraft(d.name))}
   next.body.lesson=need(data.title,90)
   if(data.copy)next.body.memo=''
  }else if(action==='importLesson'){
   const ver=c.releases.find(q=>q.id===data.id)
   ok(ver,'找不到所选课次版本')
   next={id:uid('plan'),body:lessonCopy(ver.body)}
  }else{
   next=c.plans.find(x=>x.id===data.id);ok(next,'没有这个草稿')
   c.plans=c.plans.filter(x=>x.id!==data.id)
  }
  c.plans.push(old);c.planId=next.id
  Object.assign(d,next.body)
  break}
 case 'restoreDraft':{
  teacher()
  const row=restored
  ok(+data.offset>=0&&Number.isInteger(+data.offset)&&row?.body&&row.at===data.at,'历史已变化，请重新核对')
  c.draft=copy(row.body)
  break}
 case 'class':{
  teacher();const name=need(data.name,45),term=need(data.term,45)
  ok(!c.classes.some(cls=>cls.name===name&&cls.term===term),'本学期已有这个教学班')
  const id=uid('k');c.classes.push({id,name,term,hours:number(data.hours,1,2000),weeks:data.weeks?number(data.weeks,1,80):'',perWeek:data.perWeek?number(data.perWeek,1,168):'',members:[],requests:[]})
  Object.assign(result,{classId:id,roomId:''});break}
 case 'apply':student();ok(k&&!k.members.includes(user)&&!k.requests.includes(user),'请刷新入班状态')
  if(k.refusals)delete k.refusals[user]
  if(k.join==='auto')k.members.push(user);else k.requests.push(user)
  break
 case 'joinPolicy':teacher();ok(k,'请先创建教学班');k.join=one(data.join,['request','auto']);break
 case 'enrollAdmin':{
  ok(user==='admin'&&k,'此操作需要所选班级的教务身份')
  const id=one(data.id,students)
  if(!k.members.includes(id))k.members.push(id)
  k.requests=k.requests.filter(q=>q!==id)
  if(k.refusals)delete k.refusals[id]
  break}
 case 'withdraw':student();ok(k?.requests.includes(user),'没有待审核申请');k.requests=k.requests.filter(x=>x!==user);break
 case 'admit':
 case 'reject':{
  teacher();ok(k,'请先开班');const id=one(data.id,students)
  k.refusals??={}
  if(action==='reject'){ok(k.requests.includes(id),'申请状态已变化');k.refusals[id]=need(data.reason,220)}
  if(action==='admit'&&!k.members.includes(id)){k.members.push(id);delete k.refusals[id]}
  k.requests=k.requests.filter(x=>x!==id);break}
 case 'publish':{
  teacher()
  ok(!data.planId||data.planId===(c.planId||c.id+'-base'),'课次已切换，请重新预览')
  const list=data.targets||[k?.id]
  ok(Array.isArray(list)&&list.length>0&&new Set(list).size===list.length&&list.includes(k?.id),'请核对发布的教学班')
  result.versions=list.map(id=>publish(s,c,c.classes.find(x=>x.id===id),at,data).n)
  result.version=result.versions[0];break}
 case 'start':{
  teacher();const ver=c.releases.find(q=>q.id===data.id&&q.classId===k?.id)
  ok(ver,'请选择本班发布版本');ok(!c.rooms.some(z=>z.active&&z.classId===k.id),'本班仍有未结束的课堂')
  const z=room(uid('r'),ver);z.control=one(context.device||'电脑',['手机','Pad','电脑']);z.started=at;z.pre=copy(c.pre?.[ver.id]?.sent||{});c.rooms.push(z);result.roomId=z.id;break}
 case 'end':teacher();live();r.roster=[...k.members];r.active=false;r.ended=at;r.transfer=null;r.broadcast='';break
 case 'control':{
  teacher();live()
  switch(data.kind){
   case 'mode':r.mode=one(data.value,['follow','free']);break
   case 'step':r.step=one(+data.value,v.body.flow.map((q,i)=>i));break
   case 'activity':case 'answers':case 'publicCount':r[data.kind]=data.value===true;break
   case 'broadcast':r.broadcast=clean(data.value,260);break
   case 'question':{
    const next=clean(data.value,260)
    if((next||v.body.prompt)===(r.question||v.body.prompt))break
    const answers=Object.entries(r.work).filter(([,w])=>w.observation).map(([id,w])=>({id,text:w.observation,hints:w.hints}))
    r.rounds??=[];r.rounds.push({id:r.questionId,question:r.question||v.body.prompt,answers,at})
    r.questionId=uid('question');r.question=next;r.answers=false
    for(const w of Object.values(r.work))Object.assign(w,{observation:'',first:'',beforeHint:'',hints:0})
    break
   }
   case 'reveal':{const p=one(+data.value,(v.body.markers||points).map((q,i)=>i));if(!r.revealed.includes(p))r.revealed.push(p);break}
   case 'undo':r.revealed.pop();break
   case 'handoff':r.transfer=one(data.value,['手机','Pad','电脑']);break
   case 'accept':ok(r.transfer&&r.transfer===data.value,'请先核对申请接管的设备');r.control=r.transfer;r.transfer=null;break
   case 'cancel':r.transfer=null;break
   default:throw Error('未知的课堂操作')
  }break}
 case 'observe':{
  live();ok(!data.questionId||data.questionId===r.questionId,'提问已更新，请核对新问题');const w=mine();const answer=need(data.text,1500)
  if(!w.first&&!w.hints)w.first=answer
  w.observation=answer;w.log.push({kind:'观察',question:r.question||v.body.prompt,questionId:r.questionId,text:answer,at,hints:w.hints});if(!r.attendance.includes(user))r.attendance.push(user);break}
 case 'hint':{
  live();ok(!r.question,'临时提问不沿用原题的提示');const w=mine();ok(v.body.helper>0,'本次任务关闭 AI 提示')
  const max=Math.min(v.body.helper,r.answers?4:3)
  ok(w.hints<max,'已达本次开放的提示层级')
  if(!w.hints){w.beforeHint=clean(data.text,1500);if(!w.first)w.first=w.beforeHint}
  w.hints++;break}
 default:{
  const ctx={s,c,k,r,v,d,result,at,uid,user,action,data,teacher,student,enrolled,live,mine}
  ok(extensions.some(fn=>fn(ctx)),'暂不支持此操作')
 }}
 saveEdition(c,beforeStandard,at,action,data.basisIds)
 s.revision++;s.log.push({at,action,user,cid:result.course||c?.id,room:result.roomId||r?.id})
 if(s.log.length>1500)s.log=s.log.slice(-1000)
 return {state:s,result}
}
api.update=update
global.MixModel=api
if(typeof module==='object')module.exports=api
})(globalThis)
