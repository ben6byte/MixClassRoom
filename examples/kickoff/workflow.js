/* Learning workflow. The server and the single-browser version share these checks. */
'use strict'
;(function(M){
const {ok,need,clean,one,number,copy,active,actors,students}=M
const get=(rows,id)=>{const row=rows.find(t=>t.id===id);ok(row,'没有找到这条记录，请刷新后再试');return row}
const per=(status,id)=>({status,id})
function grant(item,p,c,k,at){
 ok(!item.revoked,'授权已撤回')
 const target=item.classId||item.displayClass
 const keep=!!target&&target!==k?.id&&p.rebind!==true
 if(keep){k=c.classes.find(q=>q.id===target);p={...p,scope:item.displayClass?'screen':item.scope,expiry:item.expiry}}
 const display=p.scope==='screen'
 if(display)ok(item.asset&&k&&!item.agent,'请选择教学班，并核对文件授权。')
 if(item.asset){item.display=display;item.displayClass=display?k.id:''}
 const scope=display?'private':one(p.scope||(p.study===true?'course':'private'),['private','course','class','people'])
 ok(!item.agent||scope==='private','大脑原件只获准教师备课，请保持私有。')
 const members=keep?[...item.people]:scope==='people'?(k?.members||[]).filter(id=>p['user_'+id]===true):[]
 if(['class','people'].includes(scope))ok(k,'请先选择教学班')
 if(scope==='people')ok(members.length,'请至少选一位本班学生')
 const shelf=one(p.shelf||item.shelf||'个人知识库',c.shelves||['个人知识库'])
 const tags=clean(p.tags??item.tags?.join('、'),260).split(/[、,，]+/).map(t=>t.trim()).filter(Boolean)
 Object.assign(item,{status:'ready',scope,shelf,tags:[...new Set(tags)],classId:['class','people'].includes(scope)?k.id:'',people:members,study:scope!=='private',expiry:M.expiry(p.expiry,at)})
 item.audit??=[];item.audit.push({at,scope:display?'screen':scope,expiry:item.expiry,classId:item.classId||item.displayClass||'',people:members})
}
function requireVersion(g){ok(!g.submitted,'这个版本已经提交，请创建新版本')}
M.extend(ctx=>{
 const {s,c,k,r,v,d,result,at,uid,user,action,data:p,teacher,student,enrolled,live,mine}=ctx
 const me=()=>{student();return s.personal[user]}
 const team=()=>{enrolled();const g=r?.groups.find(g=>g.members.includes(user));ok(g,'请先在本次课加入小组');return g}
 const during=()=>{enrolled();live();ok(r.activity,'活动尚未开放或已经结束')}
 const ownPost=()=>{student();const post=get(s.contributions,p.id);ok(post.owner===user&&post.course===c.id,'只能修改自己的投稿');return post}
 const assignedPost=()=>{teacher();const item=get(s.contributions,p.id);ok(item.course===c.id&&item.classId===k?.id&&!item.withdrawn&&active(item,at),'授权已失效或不在本班范围');return item}
 switch(action){
 case 'addBasis':{
  teacher()
  const kind=one(p.kind,['学校正式标准','参考课程标准','能力图谱','人才培养方案','课程知识库','对话描述','手动编写'])
  const title=need(p.title,100)
  c.bases??=[]
  ok(c.bases.length<40,'本机示例最多保存 40 份依据')
  const text=need(p.text,24000)
  ok(!c.bases.some(q=>q.kind===kind&&q.title===title&&q.text===text),'这份依据已经保存')
  const id=uid('base')
  c.bases.push({id,kind,title,text,target:clean(p.target,52),at})
  result.id=id;break}
 case 'saveStructure':{
  teacher();s.standardTemplates??=[]
  const title=need(p.title,70)
  ok(!s.standardTemplates.some(q=>q.title===title),'个人模板名称已使用')
  ok(s.standardTemplates.length<30,'本机示例最多保存 30 套模板')
  s.standardTemplates.push({id:uid('tpl'),title,at,rows:d.standard.map(q=>({label:q.label,objective:q.objective,body:'',...(q.analysis?{analysis:true}:{}),...(q.modules?{modules:[]}:{})}))})
  break}
 case 'bindStandard':{
  teacher()
  const targets=p.targets
  ok(Array.isArray(targets)&&targets.length&&new Set(targets).size===targets.length,'请勾选需要调整的教学班')
  const selected=p.follow===true?null:M.standardVersions(c).find(q=>q.n===p.n)
  ok(p.follow===true||selected,'标准版本已变化，请刷新后重新核对')
  const groups=targets.map(id=>get(c.classes,id))
  for(const group of groups){
   if(selected)group.standardEdition={at,n:selected.n,rows:copy(selected.rows)}
   else delete group.standardEdition
  }
  break}
 case 'standard':{
  teacher()
  const rows=p.rows;ok(Array.isArray(rows)&&rows.length&&rows.length<=40,'请保留 1 至 40 节')
  const seen=new Set(),previous=M.modulesOf(d)
  ok(rows.filter(q=>q.modules!==undefined).length<=1,'教学模块只能归属一个小节')
  d.standard=rows.map(e=>{
   const label=need(e.label,52);ok(!seen.has(label),'小节标题不能重复');seen.add(label)
   const item={label,body:clean(e.body,1600),objective:!!e.objective}
   if(e.analysis===true)item.analysis=true
   if(e.mapRole&&['position','teaching','resources','assessment','ethics','review'].includes(e.mapRole))item.mapRole=e.mapRole
   if(e.modules!==undefined){
    ok(Array.isArray(e.modules),'教学模块格式无效')
    const ids=new Set(),known=new Set([...previous,...(c.standards||[]).flatMap(s=>M.modulesOf({standard:s.rows}))].map(m=>m.id).filter(Boolean))
    item.modules=e.modules.map(q=>{
     const id=known.has(q.id)?q.id:uid('mod')
     ok(!ids.has(id),'模块标识重复，请核对教学模块')
     ids.add(id)
     const unit={id,title:need(q.title,80),mode:need(q.mode,18)}
     for(const key of ['job','task','evidence'])if(q[key]!=null)unit[key]=M.clean(q[key],key==='job'?80:180)
     if(q.hours!=null&&q.hours!==''){
      ok(Number.isInteger(Number(q.hours))&&Number(q.hours)>0&&Number(q.hours)<=2000,'模块学时请输入 1 至 2000 的整数，或留空待核定')
      unit.hours=Number(q.hours)
     }
     return unit
    })
   }
   return item
  })
  ok(d.standard.filter(r=>r.analysis).length<=1,'请仅指定一个岗位分析小节')
  if(!d.standard.some(q=>q.modules))d.standard[M.moduleIndex(d.standard)].modules=previous
  ok(d.standard.filter(row=>row.objective).length===1,'保留一节作为课程目标')
  d.goal=d.standard.find(row=>row.objective).body;break}
 case 'module':teacher();M.modulesOf(d).push({id:uid('mod'),title:need(p.title,80),mode:need(p.mode,18)});break
 case 'moduleMove':{
  teacher();const i=+p.index,items=M.modulesOf(d);ok(Number.isInteger(i)&&items[i],'模块位置已变化')
  if(p.to==='remove'){items.splice(i,1);break}
  const j=i+one(+p.to,[-1,1]);ok(items[j],'已到边界');[items[i],items[j]]=[items[j],items[i]];break}
 case 'resource':{
  teacher();const item={id:uid('f'),title:need(p.title,90),source:need(p.source,290),content:need(p.content,3500),status:'inbox',shelf:'个人知识库',tags:[],study:false,expiry:'',added:at}
  c.resources.push(item);result.id=item.id;break}
 case 'archive':{
  teacher();const item=get(c.resources,p.id)
  if(p.nodeIds!==undefined)M.classify(c,item,p)
  grant(item,p,c,k,at);break}
 case 'batchArchive':{
  teacher()
  const items=c.resources.filter(a=>a.status==='inbox'&&p['pick_'+a.id]===true)
  ok(items.length,'请勾选至少一条待入库资源')
  for(const item of items)grant(item,{...p,scope:'private'},c,k,at)
  break}
 case 'newShelf':{
  teacher();c.shelves??=['个人知识库']
  const name=need(p.name,50);ok(!c.shelves.includes(name),'已有同名知识库');c.shelves.push(name);break}
 case 'followSource':{
  teacher();c.sources??=[]
  const name=need(p.name,100),address=need(p.address,290)
  ok(!c.sources.some(a=>a.address===address),'已有这个来源')
  c.sources.push({id:uid('src'),name,address,tracking:true,at});break}
 case 'toggleSource':{
  teacher();const src=get(c.sources||[],p.id);src.tracking=!src.tracking;break}
 case 'clip':{
  teacher();const item=get(c.resources,p.id)
  ok(item.status==='ready'&&active(item,at),'请核对原件授权')
  ok(!item.agent,'请通过「引用到备课」选择原件片段。')
  const start=number(p.start,0,item.content.length-1),end=number(p.end,start+1,item.content.length)
  ok(Number.isInteger(start)&&Number.isInteger(end),'请使用完整的起止位置')
  const kind=one(p.kind,['引用片段','保存摘录','改编片段'])
  const body=kind==='改编片段'?need(p.body,3500):kind==='保存摘录'?item.content.slice(start,end):''
  d.clips??=[];d.clips.push({id:uid('clip'),sourceId:item.id,kind,start,end,body,at});break}
 case 'unlinkClip':teacher();get(d.clips||[],p.id);d.clips=d.clips.filter(q=>q.id!==p.id);break
 case 'revokeResource':teacher();get(c.resources,p.id).revoked=true;break
 case 'link':{
  teacher();const item=get(c.resources,p.id);const has=d.resourceIds.includes(item.id)
  ok(has||!item.agent,'请将此私有资料引用到备课环节。')
  ok(has||(item.status==='ready'&&active(item,at)),'请先确认入库及授权')
  d.resourceIds=has?d.resourceIds.filter(id=>id!==item.id):[...d.resourceIds,item.id];break}
 case 'review':teacher();ok(r,'请先选择一节课');c.reviews.push({id:uid('rev'),room:r.id,note:need(p.note,1600),at});break
 case 'adopt':teacher();d.memo=clean(d.memo+'\n'+get(c.reviews,p.id).note,1600);break
 case 'settings':{
  ok(user==='admin','仅限教务');const old=s.settings
  s.settings={focus:one(p.focus,['提醒','自由']),team:need(p.team,90),budget:number(p.budget,0,10000)}
  s.adminLog??=[];s.adminLog.push({title:'变更运行偏好',at,note:old.team+' / '+old.focus+' / '+old.budget+' → '+s.settings.team+' / '+s.settings.focus+' / '+s.settings.budget})
  break}
 case 'issueSummary':{
  ok(user==='admin'&&k,'仅限当前教学班的教务汇总')
  const info=M.stateFor(s,user,c.id,k.id,null,at)
  result.report={course:c.publicName,className:k.name,term:k.term,generatedAt:at,enrolled:k.members.length,stats:info.stats}
  s.adminLog??=[];s.adminLog.push({title:'生成班级汇总',classId:k.id,at,note:k.name+' · '+k.term+' · '+info.stats.length+' 次课堂'})
  break}
 case 'survey':{const w=mine();w.survey=need(p.text,160);break}
 case 'preSave':case 'preSubmit':case 'preHint':case 'issueHint':{
  ok(k,'请选择教学班')
  const ver=c.releases.filter(q=>q.classId===k.id).at(-1)
  ok(ver&&ver.id===p.version,'课次已变化，请重新核对')
  ok(!c.rooms.some(room=>room.release===ver.id),'课前阶段已结束，请进入课堂')
  c.pre??={}
  const pre=c.pre[ver.id]??={personal:{},sent:{},issued:0}
  const max=Math.min(ver.body.helper,4)
  if(action==='issueHint'){
   teacher();const n=number(p.level,0,max)
   ok(Number.isInteger(n),'请选择提示层级')
   pre.issued=n;break
  }
  enrolled()
  const q=pre.personal[user]??={level:0,first:null}
  const experience=one(p.experience,['尚未接触','尝试过','能独立完成'])
  const text=clean(p.observation,1000)
  Object.assign(q,{experience,device:one(p.device,['手机','Pad','电脑','暂时无设备']),difficulty:clean(p.difficulty,360),observation:text,privateNote:clean(p.privateNote,900),at})
  if(action==='preHint'){
   ok(q.level<Math.min(max,pre.issued||3),'当前没有更多已开放提示')
   q.first??=text;q.level++
  }
  if(action==='preSubmit'){
   q.first??=text
   const answer=p.uncertain===true?'我暂时看不出来':need(text,1000)
   pre.sent[user]={experience,device:q.device,difficulty:q.difficulty,answer,level:q.level,at}
   q.receipt=copy(pre.sent[user])
  }
  break}
 case 'notes':{const w=mine();w.notes=clean(p.text,1400);break}
 case 'ask':{
  const w=mine();const q={id:uid('q'),owner:user,topic:need(p.topic,110),body:need(p.text,1300),at,thread:[],done:false}
  if(p.share===true)q.excerpt=clean(p.excerpt,360)
  r.questions.push(q);w.log.push({kind:'求助',at});break}
 case 'reply':case 'resolve':{
  ok(r,'请选择课堂');const q=get(r.questions,p.id);if(user!=='teacher'){enrolled();ok(user===q.owner,'仅限提问本人或授权教师')}
  if(action==='reply'){q.thread.push({by:user,at,text:need(p.text,1200)});q.done=false}
  else q.done=!q.done;break}
 case 'groupCreate':{
  during();ok(!r.teamInvites,'请接受教师的分组邀请。');ok(!r.groups.some(g=>g.members.includes(user)),'你已经加入小组')
  const name=need(p.name,32);ok(!r.groups.some(g=>g.name===name),'组名已存在')
  r.groups.push({id:uid('g'),name,members:[user],lead:user,roles:{[user]:'导演 / 分镜'},messages:[],approvals:[],revision:1,text:'',history:[],submitted:false});break}
 case 'groupJoin':{
  during();ok(!r.teamInvites,'请接受教师的分组邀请。');const g=get(r.groups,p.id);requireVersion(g)
  ok(!r.groups.some(row=>row.members.includes(user)),'已参加其他组，换组请联系教师')
  ok(g.members.length<2,'该岗位已被认领');g.members.push(user);g.roles[user]='摄影 / 机位';g.approvals=[];break}
 case 'groupChat':{during();const g=team();g.messages.push({by:user,text:need(p.text,500),at});break}
 case 'groupMap':{
  during();const g=team();requireVersion(g)
  ok(g.revision===+p.revision,'共同作品已更新，请重新核对版本')
  ok(Array.isArray(p.cameras)&&p.cameras.length===3,'请核对机位图')
  g.cameras=p.cameras.map(item=>item===null?null:{x:number(item.x,24,396),y:number(item.y,24,196)})
  g.revision++;g.approvals=[]
  g.history.push({by:user,at,revision:g.revision,text:'已摆 '+g.cameras.filter(Boolean).length+'/3 个机位',cameras:copy(g.cameras)})
  break}
 case 'groupWrite':{
  during();const g=team();requireVersion(g);ok(g.revision===+p.revision,'草稿已变化，请重新核对')
  g.text=need(p.text,2600);g.revision++;g.approvals=[];g.history.push({by:user,at,revision:g.revision,text:g.text});break}
 case 'groupApprove':case 'groupSubmit':{
  during();const g=team();requireVersion(g);ok(g.text&&g.revision===+p.revision,'请先保存并核对当前版本')
  ok(!g.cameras||g.cameras.every(Boolean)||g.cameras.every(q=>!q),'机位草稿尚未完整，请摆满三个机位或移除全部机位')
  if(action==='groupApprove'){if(!g.approvals.includes(user))g.approvals.push(user);break}
  ok(user===g.lead,'仅指定提交人可提交');ok(v.body.team==='lead'||g.members.every(id=>g.approvals.includes(id)),'还有成员未确认这个版本')
  g.submitted={at,by:user,revision:g.revision,cameras:copy(g.cameras||[]),text:g.text,members:[...g.members],roles:{...g.roles},id:uid('sub')};break}
 case 'designate':{teacher();live();const g=get(r.groups,p.id);requireVersion(g);g.lead=one(p.user,g.members);break}
 case 'understanding':{
  const w=mine();w.understanding=one(p.value,['自评已理解','需要再练习'])
  w.log.push({at,kind:'理解自评',text:w.understanding});break}
 case 'oral':{
  const w=mine();ok(!w.verification,'已完成独立验证，原始口述已锁定');ok(r.active||v.body.verify!=='now','本任务须在课堂中完成')
  w.oral=need(p.oral,1200);w.doubt=clean(p.doubt,600);w.log.push({kind:'独立总结',text:w.oral,at});break}
 case 'defer':{
  const w=mine();ok(v.body.verify!=='now'&&!w.verification,'本次不能延期');w.later=true;break}
 case 'verify':{
  const w=mine();ok(!w.verification,'已提交首次独立验证');ok(w.oral,'请先完成独立总结')
  ok(v.body.verify!=='now'||r.active,'限时测验已结束');ok(v.body.verify!=='later'||!r.active,'请在课后完成')
  w.verification={at,choice:one(p.choice,['A','B','C']),text:need(p.text,900)};w.later=false;break}
 case 'assess':{
  teacher();const w=r?.work[one(p.id,M.registrar.keys(ctx.s,M))];ok(w?.verification,'尚无独立验证证据')
  w.assessment={at,status:one(p.status,['已掌握','需再练习','待评价']),note:need(p.note,600)};w.log.push({kind:'教师确认',...w.assessment});break}
 case 'submit':{
  const w=mine();ok(r.activity||!r.active,'请等待活动开放')
  ok(!w.versions.length||w.versions.at(-1).feedback?.revise,'当前版本正在等待反馈或已完成')
  const n=w.versions.length+1
  const responses=(w.versions.at(-1)?.marks||[]).map((_,i)=>clean(p['response'+i],360))
  w.versions.push({id:uid('a'),n,at,responses,work:need(p.text,3200),why:n===1?clean(p.why,520):need(p.why,520),feedback:null})
  break}
 case 'appeal':{
  const w=mine(),entry=get(w.versions,p.id)
  ok(entry.feedback&&!entry.feedback.revise&&!entry.appeal,'未评分、正在返修或已发起复核')
  entry.appeal={at,reason:need(p.reason,760),decision:null};break}
 case 'decideAppeal':{
  teacher()
  const w=r?.work[one(p.user,M.registrar.keys(ctx.s,M))]
  ok(w,'请核对提交人')
  const entry=get(w.versions,p.id)
  ok(entry.appeal&&!entry.appeal.decision,'没有待复核的申请')
  const decision={score:number(p.score,0,100),note:need(p.note,900),at}
  entry.appeal.decision=decision
  c.gradeLog.push({id:entry.id,user:p.user,room:r.id,kind:'复核',original:entry.feedback.score,...decision})
  break}
 case 'annotate':{
  teacher();const w=r?.work[one(p.user,M.registrar.keys(ctx.s,M))],row=w?.versions.at(-1)
  ok(row&&row.id===p.id&&!row.feedback,'该作品已批改或已有新版本')
  ok((p.markRevision??0)===(row.markRevision??0),'批注已有新版本，请关闭后重新核对')
  const meta=p.video
  ok(meta&&typeof meta==='object'&&Array.isArray(p.marks)&&p.marks.length<=60,'请核对视频，每版最多保留 60 条批注')
  const video={name:need(meta.name,240),size:number(meta.size,1,1e12),duration:number(meta.duration,.01,86400)}
  if(row.video)ok(row.video.name===video.name&&row.video.size===video.size&&Math.abs(row.video.duration-video.duration)<.5,'不能将批注移到另一原片')
  row.video=video;row.marks=p.marks.map(a=>({time:number(a.time,0,video.duration),x:number(a.x,0,1),y:number(a.y,0,1),note:need(a.note,380)}))
  row.markedAt=at;row.markRevision=(row.markRevision||0)+1;break}
 case 'grade':{
  teacher();const w=r?.work[one(p.user,M.registrar.keys(ctx.s,M))];ok(w?.versions?.length,'请选择已交作品')
  const row=w.versions.at(-1);ok(row.id===p.id&&!row.feedback,'此版本已处理，请核对最新版本')
  const rubric=p.useRubric===true?[25,30,25,20].map((max,i)=>number(p['dim'+i],0,max)):null
  const fb={at,note:need(p.note,1200),point:clean(p.point,80),revise:p.revise===true,rubric,score:p.revise===true?null:rubric?rubric.reduce((a,b)=>a+b,0):number(p.score,0,100)}
  row.feedback=fb;c.gradeLog.push({id:row.id,user:p.user,room:r.id,...fb});break}
 case 'savePrivate':{const q=me();q.notes.push({id:uid('n'),at,title:need(p.title,90),text:need(p.text,2400),version:1});break}
 case 'newVersion':{const q=me();const row=get(q.notes,p.id);row.version++;row.text=need(p.text,2400);row.at=at;break}
 case 'pin':me().pin=one(p.value,['','course','personal']);me().pinChosen=true;break
 case 'progress':{
  const profile=me();profile.study??={};const q=profile.study[M.studyKey(c,k,r)]??={};q.progress=number(p.progress,0,92);q.mode=one(p.mode,['原声','文字','合成朗读']);q.savedPractice=clean(p.text,900);break}
 case 'self':{
  const q=me();const title=need(p.title,100),steps=need(p.steps,900).split('\n').filter(x=>x.trim())
  const row=p.id?get(q.self,p.id):{id:uid('l'),version:0}
  if(p.id){
   ok(row.version===+p.version,'计划已更新，请重新核对')
   row.archive??=[]
   row.archive.push({at,title:row.title,version:row.version,steps:row.steps,done:row.done,last:row.last||0,entries:row.entries||{}})
   row.archive=row.archive.slice(-12)
  }
  row.title=title;row.steps=steps;row.version++;row.done=[];row.entries={};row.last=0
  if(!p.id)q.self.push(row)
  q.lastSelf=row.id
  break}
 case 'selfProgress':{
  const profile=me(),row=get(profile.self,p.id)
  ok(row.version===+p.version,'自学计划已变化，请核对当前版本')
  const step=one(+p.index,row.steps.map((_,j)=>j))
  row.entries??={};row.entries[step]={at,position:number(p.position,0,86400),practice:clean(p.practice,1500),reflection:clean(p.reflection,900),material:clean(p.material,200),method:one(p.method,['观看','听讲','阅读','实践']),rating:one(p.rating,['未评估','已掌握','需要再练'])}
  row.last=step;profile.lastSelf=row.id;break}
 case 'selfRestore':{
  const row=get(me().self,p.id),old=row.archive?.find(a=>a.version===+p.version)
  ok(old,'无法找到旧版计划')
  row.archive.push({at,title:row.title,version:row.version,steps:row.steps,done:row.done,last:row.last||0,entries:row.entries||{}})
  Object.assign(row,copy({title:old.title,version:row.version+1,steps:old.steps,done:old.done,entries:old.entries,last:old.last||0}))
  row.archive=row.archive.slice(-12);break}
 case 'completeStep':{
  const lesson=get(me().self,p.id);me().lastSelf=lesson.id;const i=one(+p.index,lesson.steps.map((_,j)=>j))
  lesson.done=lesson.done.includes(i)?lesson.done.filter(j=>j!==i):[...lesson.done,i];break}
 case 'contribute':{
  enrolled();const n=get(me().notes,p.id)
  ok(n.version===+p.version,'所选版本已有改动，请重新预览')
  const uses=['prep','display','study'].filter(k=>p[k]===true)
  ok(uses.length,'请选择至少一种授权用途');ok(p.accept===true,'请核对内容及授权后再提交')
  ok(!s.contributions.some(x=>x.classId===k.id&&x.privateId===n.id&&x.version===n.version&&!x.withdrawn&&!['returned','rejected'].includes(x.status)),'这个版本已经提交，请勿重复')
  const expiry=M.expiry(p.expiry,at)
  s.contributions.push({id:uid('p'),owner:user,at,course:c.id,classId:k.id,privateId:n.id,version:n.version,title:n.title,text:n.text,
    credit:p.named===true?M.registrar.nameOf(ctx.s,M,user):'匿名',uses,expiry,status:'pending',live:false,withdrawn:false,history:[],attachment:clean(p.attachment,300)})
  break}
 case 'withdrawPost':{const a=ownPost();a.withdrawn=true;a.live=false;a.withdrawnAt=at;break}
 case 'reviewPost':{
  const a=assignedPost();ok(a.status==='pending','已审核此版本');a.status=one(p.status,['approved','returned','rejected'])
  a.note=a.status==='approved'?clean(p.note,360):need(p.note,360);break}
 case 'storePost':{
  const a=assignedPost();ok(a.status==='approved','请先审核通过');a.status='stored';a.storedAt=at
  const badges=s.personal[a.owner].badges,key=[c.id,a.privateId,a.version].join('/')
  if(!badges.some(x=>x.key===key))badges.push({key,id:a.id,title:a.title,at,kind:'正式入库'});break}
 case 'usePost':{
  const a=assignedPost();ok(a.status==='stored','尚未入库')
  const use=one(p.use,a.uses);if(use==='display'){live();r.showItem=a.id}else if(use==='study'){a.live=true}
  if(use==='prep'){a.inPrep=true;break}
  const spot=use==='study'?k.id:r.id
  if(!a.history.some(h=>h.use===use&&h.spot===spot))a.history.push({at,spot,use,lesson:v?.body.lesson||k.name})
  break}
 case 'clearDisplay':teacher();live();r.showItem='';break
 default:return false
 }
 return true
})
})(globalThis.MixModel)
