'use strict'
// Only a placement belongs to a stage. The job it points at has one identity,
// shared between all its placements. A class delivery is created on publication.
;(function(root,F,L){
const copy=x=>structuredClone(x)
const phases=['课前','课中','课后']
const menu=[['学习内容','视频 音频 文档 章节 知识点 电子书 3D资源 虚拟仿真'],['教学活动','线下课堂 线上课堂 主题讨论 分组任务 AI课堂'],['练习评估','作业 考试 自测 AI实践'],['其他','问卷 审批 签到 AI陪练 链接']]
const kinds=[...menu.flatMap(([,s])=>s.split(' ')),'自定义','示范','教师提醒','工作页','口令','量规']
const targets={study:'学生与大屏',screen:'仅投屏',private:'仅教师'}
const list=(a,id)=>a?.find(x=>x.id===id)
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const instant=()=>new Date().toISOString()
const token=(prefix='p')=>prefix+crypto.randomUUID().replace(/-/g,'')
const cards=b=>b.studio.slots.flatMap(s=>s.cards)
const jobOf=(b,card)=>list(b.studio.jobs,card.job)
const jobs=b=>b.studio.jobs.filter(j=>cards(b).some(q=>q.job===j.id))
const slot=(b,id)=>list(b.studio.slots,id)
const steps=(b,phase)=>b.lessonFlow.steps.filter(s=>!phase||slot(b,s.id)?.phase===phase)
const time=(b,phase='课中')=>steps(b,phase).reduce((s,x)=>s+Number(x.minutes),0)
const used=s=>s.cards.reduce((n,x)=>n+(x.parallel?0:+x.minutes),0)+[...new Set(s.cards.map(x=>x.parallel).filter(Boolean))].reduce((n,key)=>n+Math.max(...s.cards.filter(x=>x.parallel===key).map(x=>+x.minutes)),0)
const audience=(b,q)=>q.job?'study':q.to
const title=(b,q)=>jobOf(b,q)?.title||q.title
const asId=x=>{check(typeof x==='string'&&/^[a-zA-Z][\w-]{0,89}$/.test(x)&&!Object.hasOwn(Object.prototype,x),'标识无效，请重新选择。');return x}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const unique=(xs,max,label)=>{
 check(Array.isArray(xs)&&xs.length<=max&&xs.every(x=>x&&typeof x==='object')&&new Set(xs.map(x=>asId(x.id))).size===xs.length,label+'过多或标识重复。')
 return xs
}
const graph=c=>L.graph({draft:c.draft,atlas:c.atlas})
const exists=(f,at)=>f?.status==='ready'&&!f.revoked&&(!f.expiry||f.expiry>=new Date(Date.parse(at)+28800000).toISOString().slice(0,10))
function reference(c,id,part='',kind='file'){
 const f=kind==='node'?list(graph(c).nodes,id):list(c.resources,id)
 const x=part?list(f?.parts,part):f
 check(x,'未找到所选内容。')
 return {kind,id,part,version:kind==='node'?graph(c).version:(f.version||1),
  label:x.title,displayClass:f.displayClass||'',scope:kind==='node'?'':(f.scope||'course'),classId:f.classId||'',people:[...f.people||[]],
  study:kind==='node'?!!f.use:!!f.study&&!f.agent&&x.study!==false,display:kind==='node'?!!f.use:!!(f.display||f.study&&!f.agent)&&x.display!==false&&!f.agent,
  expiry:f.expiry||'',range:x.range||'',excerpt:kind==='node'?(x.fields?.action||x.fields?.criterion||''):''}
}
function findRef(c,ref){
 const f=ref.kind==='node'?list(graph(c).nodes,ref.id):list(c.resources,ref.id)
 const part=ref.part?list(f?.parts,ref.part):f
 return {f,part}
}
function reason(M,c,k,ref,to,at=instant(),who='',due=''){
 const {f,part}=findRef(c,ref)
 if(!f||!part)return '来源已移除'
 if(ref.kind==='node'){
  if(!f.use&&to!=='private')return '知识点尚未选用'
  if(to!=='private'&&!ref.study)return '知识点需重新确认'
  return ''
 }
 if(!exists(f,at)||ref.expiry&&!exists({status:'ready',expiry:ref.expiry},at))return '资料已撤回或过期'
 if(f.parts?.length&&!ref.part)return '须选具体片段'
 if((f.version||1)!==ref.version)return '版本已变，请重新选材'
 if(to==='private')return ''
 if(due&&[ref.expiry,f.expiry].some(s=>s&&s<due))return '授权早于作业提醒日'
 const allowed=q=>q.scope==='course'||!q.scope||q.classId===k?.id&&
  (q.scope==='class'||q.scope==='people'&&(who?q.people?.includes(who):k?.members.some(u=>q.people?.includes(u))))
 if(f.agent)return '仅限教师备课'
 if(to==='screen'){
  if(!ref.display||part.display===false||!(f.display||f.study))return '没有课堂展示授权'
  for(const x of [f,ref]){
   if(x.displayClass){if(x.displayClass!==k?.id)return '仅限指定班级投屏'}
   else if(!allowed(x)||x.scope==='people')return '未获该班投屏授权'
  }
 }else{
  if(!ref.study||!f.study||part.study===false)return f.display||f.study?'仅允许课堂展示':'未授权学生自学'
  if(!allowed(f)||!allowed(ref))return '不在本班授权范围'
 }
 return ''
}
function material(M,c,k,ref,to,at,who){
 if(reason(M,c,k,ref,to,at,who))return null
 const {f,part}=findRef(c,ref)
 const text=ref.kind==='node'?ref.excerpt:part.content||''
 const result={title:ref.label,version:ref.version,range:ref.range||'',text:ref.start!=null?text.slice(ref.start,ref.end):text}
 if(['axis','book','bookA','bookB'].includes(part.art))result.art=part.art
 if(ref.page)result.page=ref.page
 if(part.asset&&ref.start==null&&ref.end==null)result.asset=copy(part.asset)
 return result
}
function defaultCard(kind,title,text='',props={}){
 return {id:token('c'),kind,title,text,minutes:0,to:'study',refs:[],note:'',job:'',parallel:'',...props}
}
function makeBook(c,d=c.draft,origin=c.unitOrigin||c.unitOrigins?.[c.planId]){
 const lessonFlow=F.fromDraft(d,origin)
 const book=Object.fromEntries(['lesson','lessonModule','minutes','prompt','task','memo','answer','helper','team','verify'].map(k=>[k,d[k]??'']))
 Object.assign(book,{lessonFlow,studio:d.studio?copy(d.studio):{v:1,aim:origin?.goal||'',product:origin?.outcome||'',project:origin?.project||'',jobs:[],slots:[],tray:[]}})
 const placed=new Set(),S=book.studio
 for(const s of lessonFlow.steps){
  let q=slot(book,s.id)
  if(!q){q={id:s.id,phase:'课中',cards:[]};S.slots.push(q)}
  // Old per-step associations without a use stay private. Unit references are
  // already checked for student scope at the moment of transfer.
  if(!d.studio){
   for(const id of s.resources){
    const f=list(c.resources,id)
    if(!f)continue
    const isUnit=!!origin?.flow?.some(x=>x.resource===id)&&d.resourceIds.includes(id)
    q.cards.push(defaultCard(kinds.includes(f.format)?f.format:'文档',f.title,'',{id:'use-'+s.id+'-'+q.cards.length,
     refs:[reference(c,id)],to:isUnit?'study':'private'}))
   }
  }
  for(const card of q.cards)for(const ref of card.refs)if(ref.kind==='file')placed.add(ref.id)
 }
 for(const id of d.resourceIds||[]){
  const f=list(c.resources,id)
  if(f&&!placed.has(id)&&!S.tray.some(a=>a.refs.some(t=>t.id===id)))S.tray.push(defaultCard('文档',f.title,'',{id:'loose-'+id,refs:[reference(c,id)],to:'private'}))
 }
 return book
}
function parse(M,c,d,raw,at=instant()){
 if(typeof raw==='string'){check(raw.length<=650000,'备课内容较长，请将长文保存为资料。');raw=JSON.parse(raw)}
 check(raw?.studio?.v===1,'无法识别该备课版本，原稿已保留。')
 const a=raw.studio,doc=F.parse(raw.lessonFlow),old=F.fromDraft(d,c.unitOrigins?.[c.planId])
 const num=(n,max,min=0)=>{check(Number.isInteger(+n)&&n!==''&&+n>=min&&+n<=max,'请核对时间和分值范围。');return +n}
 const str=M.clean,need=M.need,one=M.one
 const b={lesson:need(raw.lesson,90),lessonModule:one(raw.lessonModule||'',['',...M.modulesOf(d).map(q=>q.id)]),minutes:num(raw.minutes,2000,1),
 prompt:str(raw.prompt,1600),task:str(raw.task,1600),memo:str(raw.memo,1600),answer:str(raw.answer,1600),
 helper:one(+raw.helper,[0,1,2,3,4,5]),verify:one(raw.verify,['now','later','flex']),team:one(raw.team,['lead','all']),lessonFlow:doc,resourceIds:[]}
 const S=b.studio={v:1,aim:str(a.aim,1600),product:str(a.product,1000),project:str(a.project,130),jobs:[],slots:[],tray:[]}
 S.jobs=unique(a.jobs,160,'作业').map(j=>({id:j.id,title:need(j.title,110),text:need(j.text,3200),criteria:str(j.criteria,1000),
 kind:one(j.kind,['作业','自测','主题讨论','分组任务']),mode:one(j.mode,['group','solo']),open:one(j.open,['teacher','now']),
 percent:num(j.percent??100,100),graded:!!j.graded,independent:!!j.independent,depends:j.depends?asId(j.depends):''}))
 const existing=[...(d.studio?.slots.flatMap(s=>s.cards)||[]),...d.studio?.tray||[]]
 const parseCard=q=>{
  const job=q.job?asId(q.job):'',j=list(S.jobs,job)
  check(!job||j,'任务引用已变化。')
  const item={id:asId(q.id),kind:one(q.kind,kinds),title:j?j.title:need(q.title,110),text:j?'':str(q.text,3500),minutes:num(q.minutes,2000),
   parallel:str(q.parallel,20),to:j?'study':one(q.to,Object.keys(targets)),note:str(q.note,1600),job,refs:[]}
  if(q.kind==='教师提醒')item.to='private'
  check(Array.isArray(q.refs)&&q.refs.length<=12,'一张卡最多关联 12 条资料。')
  for(const x of q.refs){
   const previous=existing.flatMap(t=>t.refs).find(t=>equal(t,x))
   if(previous){item.refs.push(copy(previous));continue}
   const ref=reference(c,need(x.id,120),str(x.part,90),one(x.kind,['file','node']))
   const {f,part}=findRef(c,ref)
   check(ref.kind==='node'||exists(f,at),'新引用的资料已失效。')
   check(ref.version===x.version,'选材已更新，请核对版本。')
   if(x.start!=null||x.end!=null){
    const text=ref.kind==='node'?ref.excerpt:part.content||''
    ref.start=num(x.start,text.length);ref.end=num(x.end,text.length,ref.start+1)
   }
   if(x.page)ref.page=num(x.page,9999,1)
   item.refs.push(ref)
  }
  return item
 }
 unique(a.slots,40,'环节')
 check(doc.steps.length===a.slots.length,'教学流程和环节不一致。')
 for(const s of doc.steps){
  const q=list(a.slots,s.id)
  check(q,'找不到教学环节。')
  const made={id:s.id,phase:one(q.phase,phases),cards:unique(q.cards,80,'卡片').map(parseCard)}
  S.slots.push(made)
  s.resources=[...new Set(made.cards.flatMap(q=>q.refs.filter(r=>r.kind==='file').map(r=>r.id)))]
  check(s.resources.length<=20,'每个环节最多关联 20 份不同的资料。')
  if(s.references)s.references=s.references.filter(q=>s.resources.includes(q.id))
 }
 S.tray=unique(a.tray,100,'待选卡片').map(parseCard)
 unique([...cards(b),...S.tray],320,'全课卡片')
 check(steps(b,'课中').length>0,'课中至少保留一个教学环节。')
 F.checkResources(doc,old,c.resources,f=>M.active(f,at))
 b.flow=steps(b,'课中').map(F.label)
 return b
}
function detach(b,uid){
 const links=new Map(b.studio.jobs.map(j=>[j.id,uid('job')]))
 for(const q of [...cards(b),...b.studio.tray]){if(q.job)q.job=links.get(q.job);q.note=''}
 for(const j of b.studio.jobs){j.id=links.get(j.id);if(j.depends)j.depends=links.get(j.depends)||''}
 b.memo=''
}

function inspect(M,c,k,b,at=instant(),due='',planId=c.planId){
 const blocked=[],tips=[],entries=jobs(b),placements=cards(b).filter(q=>q.job)
 const add=(msg,step='',card='')=>blocked.push({msg,step,card})
 if(!b.lesson||!b.task||!b.prompt)add('请在基础信息补齐课次、观察问题和实践任务。')
 const total=time(b)
 if(total!==+b.minutes)tips.push('课内 '+total+' 分钟，计划 '+b.minutes+' 分钟。')
 if(!total)add('课中有效时间为零。')
 const origins=c.unitOrigins?.[planId]||c.origins?.[planId]||(planId===c.planId?c.unitOrigin:null)
 if(origins?.scope&&origins.scope!=='general'&&origins.scope!==k?.id)add('此课次来自指定班设计，请先复制为通用变体再分发给其他班。')
 for(const step of b.lessonFlow.steps){
  const s=slot(b,step.id),budget=used(s)
  if(budget>+step.minutes)tips.push(step.title+' 已排 '+budget+' 分钟，超出 '+(budget-step.minutes)+' 分钟。')
  if(!s.cards.length&&!step.student&&!step.display)tips.push(step.title+' 待补学生活动。')
  for(const q of s.cards){
   const name=step.code+' · '+title(b,q)
   if(audience(b,q)!=='private'&&!q.job&&!q.text&&!q.refs.length)add(name+' 缺少学生可用的内容。',step.id,q.id)
   for(const x of q.refs){
    const to=audience(b,q)
    if(to==='private')continue
    const error=reason(M,c,k,x,to,at,'',due)
    if(error)add(name+' / '+x.label+' · '+error,step.id,q.id)
    else if(to==='study'&&((x.scope==='people'||findRef(c,x).f?.scope==='people')&&k.members.some(u=>reason(M,c,k,x,to,at,u))))
     add(name+' · 指定学生授权不能覆盖全班，请换材料或改为教师自用。',step.id,q.id)
   }
  }
 }
 const deliveries=c.deliveries||[]
 let reused=0
 for(const j of entries){
  const present=deliveries.find(d=>d.classId===k.id&&d.key===j.id)
  if(present){
   reused++
   if((due||'')!==(present.due||''))tips.push(j.title+' 沿用原任务提醒日'+(present.due?' '+present.due:'（未设置）')+'。')
   if(!equal(j,present.job))add(j.title+' 已发放。请恢复原规则或在卡片设置中选择「另发练习」。')
  }
  const seen=new Set([j.id])
  let edge=j.depends
  while(edge){
   if(seen.has(edge)){add(j.title+' 的开放前提存在循环。');break}
   seen.add(edge)
   const prev=list(entries,edge)
   if(!prev){add(j.title+' 的前置作业已移除。');break}
   if(prev.mode==='solo'&&j.mode==='group'){add(j.title+' 需要小组共同的前置，不能绑定个人提交。');break}
   edge=prev.depends
  }
 }
 if(b.studio.tray.length)tips.push(b.studio.tray.length+' 张待选卡不会发布。')
 return {blocked,tips,reused,added:entries.length-reused,placements:placements.length,works:entries.filter(x=>['作业','分组任务'].includes(x.kind)).length}
}
function freeze(M,c,k,snap,d,at,source,seq){
 const book=makeBook(c,d,null),report=inspect(M,c,k,book,at,snap.due,snap.planId)
 check(!report.blocked.length,k.name+' · '+report.blocked.map(x=>x.msg).join(' / '))
 const S=book.studio
 S.tray=[];S.jobs=jobs(book)
 ;(c.studioBooks??={})[snap.id]=copy(book)
 delete snap.body.studio
 const guide=copy(book.lessonFlow)
 guide.steps=steps(book,'课中')
 ;(c.lessonGuides??={})[snap.id]=copy(guide)
 snap.body.lessonFlow=F.publicCopy(guide)
 snap.body.flow=guide.steps.map(F.label)
 snap.studioIds=[]
 for(const j of S.jobs){
  const records=c.deliveries??=[]
  let x=records.find(g=>g.classId===k.id&&g.key===j.id)
  if(!x){
   x={id:'delivery'+seq(),key:j.id,classId:k.id,job:copy(j),created:at,planId:snap.planId,lesson:snap.body.lesson,
    opened:j.open==='now',overrides:[],versions:[],groups:[],history:[],releases:[],due:snap.due||''}
   if(j.mode==='group'&&k.members.length)x.groups=[{id:'team'+seq(),name:'第 1 组',members:[...k.members],lead:k.members[0],deputy:''}]
   records.push(x)
  }
  x.releases.push(snap.id)
  snap.studioIds.push(x.id)
 }
}
function faculty(c,k,r){
 return {deliveries:c.deliveries||[],studioBooks:c.studioBooks||{},workTemplates:c.workTemplates||[],origins:c.unitOrigins||{},
  studioActive:r?c.studioBooks?.[r.release]||null:null}
}
function publicCard(M,c,k,b,q,dest,at,person,delivery){
 if(q.to==='private'||dest==='study'&&q.to==='screen')return null
 const j=jobOf(b,q)
 if(dest==='screen'&&(j?.independent||j?.depends))return null
 if(j&&!delivery?.open)return dest==='screen'?null:{kind:j.kind,title:j.independent?'个人验证 · 等待开放':j.title,locked:true,delivery:delivery?.id,reason:delivery?.reason||'等待教师开放'}
 const refs=q.refs.map(x=>material(M,c,k,x,dest,at,person)).filter(Boolean)
 if(q.refs.length!==refs.length)return null
 return {kind:q.kind,title:j?.title||q.title,text:j?.text||q.text,minutes:q.minutes,refs,...(j?{delivery:delivery.id,criteria:j.criteria,mode:j.mode,independent:j.independent}:{})}
}
function project(M,c,k,v,r,board,at){
 const book=c.studioBooks?.[v.id]
 if(!book)return
 board.studio=true
 if(!r.projectCard)return
 const q=list(cards(book),r.projectCard)
 if(!q)return
 const job=c.deliveries?.find(x=>v.studioIds.includes(x.id)&&x.key===q.job)
 const item=publicCard(M,c,k,book,q,'screen',at,'',job&&{id:job.id,open:root.PrepJobs.isOpen(job,r)})
 if(item)board.card=item
}
function learner(M,c,k,r,user,at){
 if(!c.studioBooks)return {}
 const view=root.PrepJobs.learner(c,k,r,user,at)
 const lessons=c.releases.filter(x=>x.classId===k.id&&c.studioBooks[x.id]).map(x=>{
  const b=c.studioBooks[x.id]
  const items=phases.flatMap(phase=>steps(b,phase).map(s=>({phase,title:s.title,code:s.code,minutes:s.minutes,
   cards:slot(b,s.id).cards.map(q=>{
    const job=view.find(d=>d.key===q.job&&x.studioIds.includes(d.id))
    return publicCard(M,c,k,b,q,'study',at,user,job)
   }).filter(Boolean)}))).filter(s=>s.cards.length)
  return {id:x.id,lesson:x.body.lesson,plan:x.planId,n:x.n,items,deliveries:x.studioIds}
 })
 return {studio:{lessons,deliveries:view}}
}
function validateStorage(s){
 check(s?.schema===1&&s.prepSchema===1&&Number.isSafeInteger(s.seq)&&Number.isSafeInteger(s.revision)&&Array.isArray(s.courses)&&s.courses.length,'无法识别本机记录')
 for(const c of s.courses){
  check(c.draft&&Array.isArray(c.classes)&&Array.isArray(c.releases)&&Array.isArray(c.plans)&&Array.isArray(c.resources),'课程记录异常')
  for(const b of [c.draft,...c.plans.map(x=>x.body),...Object.values(c.studioBooks||{})]){
   if(!b.studio)continue
   const s=b.studio
   check(s.v===1&&Array.isArray(s.jobs)&&Array.isArray(s.tray)&&Array.isArray(s.slots)&&Array.isArray(b.lessonFlow?.steps)&&s.slots.length===b.lessonFlow.steps.length,'教学卡版本不兼容')
   for(const step of b.lessonFlow.steps){
    const d=slot(b,step.id)
    check(d&&phases.includes(d.phase)&&Array.isArray(d.cards)&&d.cards.every(q=>Array.isArray(q.refs)&&(!q.job||jobOf(b,q))),'卡片引用异常')
   }
  }
 }
}
function describe(b){
 return [b.lesson,b.studio.aim,b.studio.product,b.prompt,b.task,b.memo,b.answer,...b.lessonFlow.steps.map(s=>[slot(b,s.id).phase+' · '+s.code+' '+s.title+' '+s.minutes+' 分钟',s.teacher,s.student,s.why,s.feedback,s.outcome,s.display,...slot(b,s.id).cards.map(q=>[title(b,q),jobOf(b,q)?.text||q.text,q.minutes+' 分钟',targets[q.to],q.note,q.refs.map(x=>x.label).join('、')].filter(Boolean).join(' · '))].filter(Boolean).join('\n'))].join('\n')
}
function install(M,J){
 root.PrepJobs=J
 M.extend(ctx=>{
  if(!ctx.action.startsWith('studio.'))return false
  const {c,k,r,v,d,user,data:p,action,teacher,at,live,uid}=ctx
  if(action==='studio.material'){
   teacher()
   const a=p.asset
   check(a&&/^asset-[a-z0-9-]{8,64}$/.test(a.id)&&Number.isInteger(a.size)&&a.size>0&&a.size<=80*1024*1024,'请重新选择不超过 80 MB 的文件。')
   check(!c.resources.some(f=>f.asset?.id===a.id),'这份文件已加入收件箱。')
   const item={id:uid('f'),title:M.need(p.title,90),source:M.need(p.source,290),content:M.need(p.content,3500),
    status:'inbox',shelf:'个人知识库',tags:[],scope:'private',study:false,expiry:'',added:at,
    asset:{id:a.id,name:M.need(a.name,220),size:a.size,type:M.clean(a.type,140)}}
   M.classify(c,item,p)
   c.resources.unshift(item)
   ctx.result.id=item.id
   return true
  }
  if(action==='studio.project'){
   teacher();live()
   const b=c.studioBooks?.[v.id]
   if(!p.id){r.projectCard='';return true}
   const q=b&&list(cards(b),p.id),job=c.deliveries?.find(j=>j.key===q?.job&&v.studioIds?.includes(j.id))
   check(q&&publicCard(M,c,k,b,q,'screen',at,'',job&&{id:job.id,open:J.isOpen(job,r)}),'本卡尚未开放或不可投屏。')
   r.projectCard=q.id
   r.step=steps(b,'课中').findIndex(s=>slot(b,s.id).cards.some(x=>x.id===q.id))
   if(r.step<0)r.step=0
   return true
  }
  if(action==='studio.template'){
   teacher()
   const j=d.studio?.jobs.find(q=>q.id===p.id)
   check(j&&c.planId===p.planId,'请先保存作业所在的课次。')
   const templates=c.workTemplates??=[]
   if(!templates.some(t=>equal(t.job,j)))templates.push({id:uid('tpl'),job:copy(j),at})
   return true
  }
  return J.mutate(M,ctx)
 })
}
const api={copy,token,menu,kinds,phases,targets,check,unique,exists,list,reference,findRef,reason,material,makeBook,parse,defaultCard,steps,slot,time,used,cards,jobs,jobOf,title,equal,describe,validateStorage,detach,inspect,freeze,faculty,project,learner,publicCard,install}
root.PrepCore=api
if(typeof module==='object')module.exports=api
})(globalThis,typeof module==='object'?require('./lesson-flow.js'):globalThis.LessonFlow,typeof module==='object'?require('./library-core.js'):globalThis.CourseLibrary)
