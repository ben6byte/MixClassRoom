'use strict'
// One assignment is linked by a delivery id from the library, course, student
// work list and actual live classroom. Only the teacher sees the full ledger.
;(function(K,P,J,U){
if(!K.prepTrial)return
const {$,M,handlers:H,pages,esc:E,day,who,input,area,select,check,form,sub,para,tag,go,card,row,grid,h,send,fail,note,link,routeURL}=K
const {T,action,line,end,badge,dialog,close,cardContent}=U
const {list,copy,slot,steps,cards,jobs,title,jobOf}=P
const V=()=>K.view
const current=()=>U.s?.book||V().draft
const records=(v=V(),classId=v.classId)=>v.deliveries?.filter(d=>d.classId===classId)||[]
const jobRow=(id,v=V())=>list(records(v),id)
const personal=(v=V())=>v.studio?.deliveries||[]
const active=(d,v=V())=>v.room?.active&&d.releases.includes(v.room.release)
const latest=d=>d.versions.filter(x=>J.current(d,x.owner)===x)
const targetCount=(d,v=V())=>d.job.mode==='group'?d.groups.length:v.klass?.members.length||0
const asStudent=(v=V(),page='work')=>(v.klass?.members||[]).map(id=>link(who(id)+' · 学生端',routeURL(id,page),'person')).join('')
const backJobs=()=>T('lfPrevious','作业库','wJobs',{tab:'sent'},'text')
const info=d=>[d.job.kind,d.job.mode==='group'?'小组':'个人',d.job.independent?'独立验证':'',d.job.graded?'计分':'不计分'].filter(Boolean).join(' · ')
function numbers(d){
 const vs=latest(d),checked=vs.map(x=>J.published(d,x.owner)).filter(Boolean),pending=vs.filter(q=>q.change?.status==='pending').length
 return {done:vs.length,revised:vs.filter(x=>!x.review&&J.published(d,x.owner)).length,count:targetCount(d),marked:checked.length,pending,passed:checked.filter(q=>q.review.pass).length}
}
function stats(d){
 const x=numbers(d)
 return [x.done+' / '+x.count+(d.job.mode==='group'?' 组':' 人')+'已交','已评 '+x.marked,x.marked?'达标 '+x.passed+' / '+x.marked:'达标暂无依据',x.revised?'待复评 '+x.revised+' 份，沿用上次公布值':'',x.pending?'返修申请 '+x.pending:''].filter(Boolean).join(' · ')
}
function showJob(d,opts={}){
 const state=J.isOpen(d,V().room)
 return row(d.job.title,info(d)+'　'+(state?'已开放':'待开放')+'\n'+d.lesson+' · '+stats(d),T('tTask','收件与评阅','wInbox',{id:d.id},'soft')+
  (opts.link?T('link','关联备课','wBindDelivery',{id:d.id}):''))
}
function switchClass(v){
 return v.classes.length>1?select('jobClass','教学班',v.classes.map(t=>[t.id,t.name]),v.classId):sub(v.klass?.name||'未建班')
}
function library({tab}={}){
 const v=V(),b=current(),items=records(v)
 const all=[{id:v.planId,body:b},...v.plans]
 const drafts=b.studio?jobs(b):[]
 const selected=tab||(items.length?'sent':'draft')
 let html=''
 if(selected==='sent'){
  html=switchClass(v)+
   (items.slice().reverse().map(d=>showJob(d,{link:true})).join('')||sub('本班暂无发放。先选择草稿中的作业，随课次发布。'))+
   (items.length?end(T('stats','查看项目成绩','wSummary',{},'soft'),...[(asStudent(v))]):'')
 }else if(selected==='draft'){
  html=row('正在备课 · '+b.lesson,'选取当前课次的已有任务，沿用同一份提交。',T('plus','新建作业','wMakeFromJobs',{},'primary'))+
    (drafts.map(j=>row(j.title,(j.mode==='group'?'小组':'个人')+' · '+j.kind+' · '+cards(b).filter(q=>q.job===j.id).length+' 个入口',
     T('link','关联到环节','wBindDraft',{id:j.id},'soft')+T('layers','存为模板','wStoreDraft',{id:j.id},'text'))).join('')||sub('当前草稿还没有可收件任务。'))+
   '<h3>课次中的实践要求</h3>'+all.filter(p=>p.body.task).map(p=>row(p.body.lesson,p.body.task,T('plus','用要求新建','wFromTask',{id:p.id},'soft'))).join('')
 }else{
  html=sub('使用模板只带入提交说明与评价依据，另建练习默认不计分。')+
  (v.workTemplates.map(t=>row(t.job.title,t.job.text,T('plus','另发到备课','wUseTemplate',{id:t.id},'soft'))).join('')||sub('还没有保存模板。可在已保存的作业卡菜单中另存。'))
 }
 dialog('作业库',line(...[['draft','备课草稿'],['sent','已发放与批阅'],['templates','作业模板']].map(([tab,name])=>T('',name,'wJobs',{tab},tab===selected?'w-on':'')))+
 '<div class="w-info">'+html+'</div>'+end(go('资源中心','resource','text'),go('备课工作台','prep','soft')),'w-inbox')
 const picker=$('#modal [name="jobClass"]')
 if(picker)picker.onchange=async()=>{
  if(K.edits.before('publish',{})){picker.value=v.classId;return fail('请先保存课次，再切换教学班。')}
  if(await K.changeContext('classId',picker.value,'resource'))library({tab:'sent'})
 }
}
H.wJobs=library
H.wMakeFromJobs=async()=>{if(!U.s){if(!K.discard())return;await K.jump('prep',true)}H.wNewWork()}
H.wUseTemplate=({id})=>U.bring({job:list(V().workTemplates,id).job,separate:true})
H.wBindDraft=({id})=>U.bring({job:list(current().studio.jobs,id)})
H.wBindDelivery=({id})=>U.bring({job:jobRow(id).job})
H.wFromTask=({id})=>{
 const b=id===V().planId?current():list(V().plans,id).body
 return U.bring({job:{title:b.lesson,text:b.task,kind:'作业',mode:'solo',open:'teacher',percent:100,criteria:'',depends:'',independent:false,graded:false},separate:true})
}
H.wStoreDraft=({id})=>{
 if(K.edits.before('publish',{}))return fail('请先保存本课。')
 return send('studio.template',{id,planId:V().planId},'','模板已保存')
}
U.receipt=(v,r)=>{
 const ds=records(v,r.classId).filter(t=>r.studioIds.includes(t.id))
 return '<div class="w-info">'+row('本班发放 · '+r.className,ds.filter(t=>t.releases.length===1).length+' 项新增，'+ds.filter(t=>t.releases.length>1).length+' 项沿用。教师开放后学生才能作答。')+
 end(T('tTask','作业库','wJobs',{tab:'sent'},'soft'),!v.room?.active?T('play','用此版本开课','start',{id:r.id,to:'live',notice:'已开启本机课堂'},'primary'):go('回到当前课堂','live','soft'))+
 (v.klass?.id===r.classId?end(asStudent(v,'course')):'')+'</div>'
}
function groupLabels(d,v=V()){
 return d.groups.map(g=>row(g.name,g.members.map(u=>who(u)+(u===g.lead?'（组长）':u===g.deputy?'（代交人）':'')).join('、'))).join('')
}
function openControls(d){
 const session=active(d),opened=J.isOpen(d,V().room)
 return line(badge(opened?'已开放':'未开放',opened?'g':'warn'),
 session?T(opened?'pause':'play',opened?'仅本场收回':'仅本场开放','wSetOpen',{id:d.id,open:!opened,room:true},'soft'):'',
 T(d.opened?'pause':'play',d.opened?'停止持续开放':'持续开放至课后','wSetOpen',{id:d.id,open:!d.opened},session?'':'primary'))
}
function receiptName(d,x){
 return d.job.mode==='group'?(list(d.groups,x.owner)?.name||'小组'):who(x.owner)
}
function inbox({id}){
 const d=jobRow(id)
 if(!d)return fail('已切换班级，请重新选择作业。')
 const rows=latest(d)
 const m=V().klass.members.filter(a=>!J.current(d,J.ownerOf(d,a)))
 dialog('收件与评阅 · '+d.job.title,
  line(backJobs(),badge(V().klass.name),badge(info(d)))+para(d.job.text)+sub(d.job.criteria||'无附加量规')+
  '<div class="w-info">'+openControls(d)+sub('仅本场的开关随课堂结束失效。持续开放可用于课后提交和返修。')+'</div>'+
  (d.job.mode==='group'?'<details><summary>分组与代交 · '+d.groups.length+' 组</summary>'+groupLabels(d)+
  (!d.versions.length?T('edit','调整分组','wGroup',{id}):sub('已有正式交稿，保留提交时的组别。'))+'</details>':'')+
  line('<h3>最新交稿</h3>',badge(stats(d),'g'))+
  (rows.map(x=>row(receiptName(d,x)+' · V'+x.n+' · '+J.outcome(d,x,x.by),
   who(x.by)+' · '+day(x.at)+'\n'+x.body.slice(0,110),
   (x.change?.status==='pending'?badge('待处理返修','warn'):'')+T('edit',x.review?'核对与返修':'批阅','wReview',{id,version:x.id},'soft'))).join('')||sub('尚无交稿。没有有效样本，暂不计算达标率。'))+
  (m.length?sub('尚未提交　'+m.map(who).join('、')):'')+
  (d.job.depends&&active(d)?'<h3>前置条件</h3>'+V().klass.members.map(u=>row(who(u),J.access(V(),d,V().room,u)||'已满足或已放行',!J.passed(d,V().room,u)?T('','人工放行','wPass',{id,person:u},'text'):'')).join(''):'')+
  '<details><summary>处理记录 · '+d.history.length+'</summary>'+d.history.slice().reverse().map(t=>row(t.what,day(t.at)+' · '+who(t.user))).join('')+'</details>'+
  end(T('stats','查看项目成绩','wSummary',{release:d.releases.at(-1)}),asStudent()),'w-inbox')
}
H.wInbox=inbox
H.wSetOpen=async({id,room,open,stay})=>{
 const result=await send(room?'studio.open':'studio.classOpen',{id,open},'',open?'任务已开放':'已结束本次开放')
 if(result&&!stay)inbox({id})
}
H.wPass=({id,person})=>dialog('为 '+who(person)+' 放行',sub('仅在本场课堂跳过本任务的前置提交要求，仍要等待教师开放。不会增加成绩或伪造交稿。')+form('wPassSave',input('reason','放行理由','','text',140),'确认放行',{id,person}))
H.wPassSave=async p=>{if(await send('studio.override',p,'','已记录放行'))inbox(p)}
H.wGroup=({id})=>{
 const v=V(),d=jobRow(id),opts=v.klass.members.map((_,i)=>[i+1,'第 '+(i+1)+' 组'])
 dialog('调整分组',sub('每名同学安排到一个组，每组指定一名组长。正式交稿前可重新编组。')+
 form('wGroupSave',v.klass.members.map(u=>line(select('team_'+u,who(u),opts,Math.max(1,d.groups.findIndex(t=>t.members.includes(u))+1)),check('lead_'+u,'组长',J.groupOf(d,u)?.lead===u))).join(''),'确认分组',{id}))
}
H.wGroupSave=async p=>{
 const groups=new Map()
 for(const u of V().klass.members){
  const key=p['team_'+u]
  if(!groups.has(key))groups.set(key,{members:[],lead:''})
  const g=groups.get(key);g.members.push(u)
  if(p['lead_'+u]){if(g.lead)return fail('每组只能有一位组长。');g.lead=u}
 }
 if(await send('studio.group',{id:p.id,groups:[...groups.values()]},'','已调整分组'))inbox(p)
}
const gradeInput=(name,label)=>input(name,label,'','number').replace('type="number"','type="number" min="0" max="100" step="0.01"')
const files=x=>(x.files||[]).map(f=>row(f.name,Math.ceil(f.size/1024)+' KB',T('clip','读取附件','wDownload',{id:f.id},'text'))).join('')
const oldVersions=vs=>vs.length<2?'':'<details><summary>历史版本 · '+(vs.length-1)+'</summary>'+vs.slice(0,-1).reverse().map(x=>row('V'+x.n+' · '+day(x.at),x.body+'\n'+(x.note||''))+files(x)+(x.review?row('原评价',x.review.comment+(x.review.score==null?'':'　'+x.review.score+' 分')):'')).join('')+'</details>'
H.wReview=({id,version})=>{
 const d=jobRow(id),x=list(d.versions,version),g=list(d.groups,x.owner)
 const parts=!!g&&d.job.percent<100
 const seen=d.versions.filter(t=>t.owner===x.owner)
 const approved=x.change
 const review=x.review?
  card('教师评价',row(x.review.pass?'已达标':'待补证',x.review.comment)+
   (d.job.graded?(g?.members||[x.owner]).map(u=>row(who(u),J.score(d,x,u)+' 分')).join(''):'')+
   (approved?row('返修申请 · '+({pending:'待处理',approved:'已同意',denied:'未同意'}[approved.status]),approved.reason+'\n'+(approved.comment||'')):'')+
   (approved?.status==='pending'?form('wDecide',select('decision','处理结果',[['approved','同意返修'],['denied','暂不同意']])+area('comment','给学生的说明','',420,true,2),'确认处理',{id,version}):'')):
  form('wReviewDone',select('verdict','达标判断',[['pass','达到要求'],['more','待补证']])+
    (d.job.graded?gradeInput('value',parts?'小组作品（满分 100，占 '+d.job.percent+'%）':'得分（满分 100）')+
     (parts?grid(...g.members.map(u=>gradeInput('part_'+u,who(u)+' · 个人贡献（占 '+(100-d.job.percent)+'%）'))):''):'')+
    area('comment','评阅意见','',1400,true,3)+sub('正式评价后锁定本版。学生需申请返修并获准，才能提交下一版。'),'确认正式评价',{id,version})
 dialog('批阅 · '+receiptName(d,x),T('lfPrevious','回到收件','wInbox',{id},'text')+
 row(d.job.title+' · V'+x.n,who(x.by)+'　'+day(x.at))+para(x.body)+files(x)+(x.note?row('修改说明',x.note):'')+
 oldVersions(seen)+(d.job.criteria?row('评价依据',d.job.criteria):'')+review,'w-wide')
}
H.wReviewDone=async p=>{if(await send('studio.review',p,'','已记录本版评价'))inbox(p)}
H.wDecide=async p=>{if(await send('studio.decide',p,'','已处理返修申请'))inbox(p)}
H.wSummary=({release}={})=>{
 const v=V(),rs=v.releases.filter(t=>t.classId===v.classId&&t.studioIds?.length).reverse()
 const r=list(rs,release)||rs[0]
 if(!r)return dialog('项目成绩',sub('本班还没有发布过含作业的课次。')+backJobs())
 const ds=records().filter(t=>r.studioIds.includes(t.id)&&t.job.graded)
 dialog('项目成绩与复盘',backJobs()+select('summaryRelease','班级与版本',rs.map(t=>[t.id,t.className+' · V'+t.n+' · '+t.body.lesson]),r.id)+
  sub('本机按该版本唯一的计分项取等权平均，未齐评不计算均分。达标状态单独核对。')+
  (ds.length?v.klass.members.map(u=>{
   const result=J.rollup(ds,u)
   return row(who(u)+' · '+(result.pass?'本课达标':'待核对'),result.items.map(x=>list(ds,x.id).job.title+'　'+x.state+(x.score==null?'':'　'+x.score+' 分')+(x.pending?' · 沿用 V'+x.version+'，新版待评':'')).join('\n'),
    badge(result.mean==null?'已评 '+result.finished+' / '+ds.length:result.mean+' 分',result.pass?'g':''))
  }).join('')||sub('本班暂无成员。'):sub('本课没有计分作业。'))+
  '<h3>任务反馈</h3>'+ds.map(d=>row(d.job.title,stats(d),T('','查看反馈','wInbox',{id:d.id},'text'))).join('')+
  end(T('plus','把复盘建议存入待选区','wReflection',{release:r.id},'soft')),'w-inbox')
 $('#modal [name=summaryRelease]').onchange=e=>H.wSummary({release:e.target.value})
}
H.wReflection=({release})=>{
 const r=list(V().releases,release)
 const summary=records().filter(d=>r.studioIds.includes(d.id)&&d.job.graded).map(d=>d.job.title+' · '+stats(d)).join('\n')
 dialog('加入备课待选区',sub('当前草稿　'+V().draft.lesson)+form('wSaveReflection',area('body','仅教师可见的复盘提示',summary+'\n下一步练习建议　',1400,true,6),'加入待选区',{release}))
}
H.wSaveReflection=async({body,release})=>{
 const r=list(V().releases,release)
 if(!U.s){if(!K.discard())return;await K.jump('prep',true)}
 U.edit(b=>b.studio.tray.push(P.defaultCard('教师提醒','复盘 · '+r.className+' V'+r.n,body,{to:'private',note:'来源课次　'+r.body.lesson})),'已放入当前草稿待选区')
}


// Store real attachments separately from the small synchronous lesson state.
// New files are staged under fresh ids. On a refused submit, erase only
// those unreferenced staged files, never an existing submission.
let cache
function fileDB(){
 if(!cache)cache=new Promise((resolve,reject)=>{
  const req=indexedDB.open('mix-prep049-attachments',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('files')
  req.onsuccess=()=>resolve(req.result)
  req.onerror=()=>reject(req.error)
 })
 return cache
}
async function fileAction(action,id,data){
 const db=await fileDB()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('files',action==='get'?'readonly':'readwrite'),store=tx.objectStore('files')
  const req=action==='put'?store.put(data,id):store[action](id)
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=tx.onerror=()=>reject(tx.error||Error('附件写入失败'))
 })
}
async function stageFiles(inputs){
 const out=[]
 if(inputs.length>5||inputs.some(f=>!f.size||f.size>80*1024*1024))throw Error('每版最多 5 份非空文件，每份不超过 80 MB。')
 try{
  for(const file of inputs){
   const id='asset-'+crypto.randomUUID()
   await fileAction('put',id,file)
   out.push({id,name:file.name,size:file.size,type:file.type})
   if((await fileAction('get',id))?.size!==file.size)throw Error('附件回读不完整')
  }
  return out
 }catch(e){
  await Promise.allSettled(out.map(x=>fileAction('delete',x.id)))
  throw Error('附件未能保存在当前浏览器，请核对可用空间或改交文字。')
 }
}
U.stageFiles=stageFiles
// Files use the same inbox, catalogue, poster and class visibility as text.
// A material is an explicit whole-file grant. Character-only clips never
// inherit the file pointer, and only the current role's view is consulted.
const inlineMedia=/^(?:image\/(?:png|jpeg|webp|gif|avif)|audio\/(?:mp4|aac|mpeg|wav|x-wav|ogg|webm)|video\/(?:mp4|webm|ogg|quicktime))$/
const allowedDoc=/\.(pdf|docx?|xlsx?|pptx?|csv|txt|md|rtf)$/i
const fileFormat=file=>{
 const x=file.type.split('/')[0]
 if(['image','audio','video'].includes(x))return {image:'图片',video:'视频',audio:'音频'}[x]
 const ext=file.name.toLowerCase().split('.').at(-1)
 return ({pdf:'PDF',doc:'Word',docx:'Word',ppt:'PPT',pptx:'PPT',csv:'表格',xls:'表格',xlsx:'表格',md:'文本',txt:'文本'})[ext]||'其他'
}
H.wFileAdd=()=>{
 if(K.edits.before('publish',{}))return dialog('保留当前修改',sub('保存草稿后继续添加资料。')+end(T('','返回','close'),T('save2','保存并选文件','wFileGo',{},'primary')))
 dialog('添加本机文件',form('wFileSave',
  '<label><span>文件 · 最大 80 MB</span><input required type="file" name="upload" accept="image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime,audio/*,.pdf,.docx,.doc,.pptx,.ppt,.xls,.xlsx,.txt,.md,.csv,.rtf"></label>'+
  sub('文件只留在此浏览器的本地存储中。请选择有权用于演示的文件。需发放片段时，先在本机裁出该片段。')+
  input('title','资料标题','','text',90)+input('source','来源或作者','教师自制','text',290)+
  area('content','内容或使用说明','',3500,true,3)+K.kb.fields({format:'其他'})+
  sub('先存入课程收件箱。下一步确认图谱关联与使用授权，默认仅教师可见。'),'收集并整理',{},'w-resource'),'w-wide')
 const f=$('#modal [data-action=wFileSave]')
 let title=''
 f.elements.upload.onchange=()=>{
  const a=f.elements.upload.files[0]
  if(!a)return
  const t=f.elements.title
  if(!t.value||t.value===title)t.value=title=a.name.replace(/\.[a-z0-9]+$/i,'').slice(0,90)
  f.elements.format.value=fileFormat(a)
 }
}
H.wFileGo=async()=>{if(await U.save())H.wFileAdd()}
H.wFileSave=async(p,f)=>{
 if(f.dataset.posting)return
 const file=f.elements.upload.files[0]
 if(!file||(!inlineMedia.test(file.type)&&!allowedDoc.test(file.name)))return fail('请选择常用图片、音视频、PDF、Office 或文字文件。')
 if(file.name.length>220)return fail('文件名较长，请缩短后重试。')
 delete p.upload
 const prev=V(),guard=e=>e.preventDefault(),button=f.querySelector('[type=submit]'),label=button.textContent
 f.dataset.posting='1';button.disabled=true;button.textContent='正在核对文件…'
 const busy=K.busy
 let asset,success=false
 $('#modal').addEventListener('cancel',guard)
 try{
  K.busy=true
  ;[asset]=await stageFiles([file])
  K.busy=busy
  if(!f.isConnected||!$('#modal').open||V()!==prev)throw Error('资料库已变化，请重新核对。')
  const result=await send('studio.material',{...K.kb.parse(p),asset},'','文件已加入收件箱')
  if(result){success=true;H.organize({id:result.id})}
 }finally{
  K.busy=busy
  $('#modal').removeEventListener('cancel',guard)
  button.disabled=false;button.textContent=label;delete f.dataset.posting
  if(!success&&asset)await fileAction('delete',asset.id).catch(()=>{})
 }
}
H.wFileRead=({id})=>{
 const f=list(V().resources,id)
 if(!f?.asset||!P.exists(f,new Date().toISOString()))return fail('文件不可用，请检查授权。')
 dialog(f.title,sub(f.source)+para(f.content)+'<div data-w-media="'+E(f.asset.id)+'"></div>'+
  end(T('','返回','close'),T('plus','加入备课环节','wSelectFile',{id},'primary')),'w-wide')
}
const visibleAsset=id=>{
 const v=V()
 if(!v||!id)return
 if(K.teacher())return v.resources?.find(r=>r.asset?.id===id&&P.exists(r,new Date().toISOString()))?.asset
 const refs=K.student()?v.studio?.lessons.flatMap(t=>t.items.flatMap(s=>s.cards.flatMap(q=>q.refs||[]))):v.board?.card?.refs
 return refs?.find(x=>x.asset?.id===id)?.asset
}
H.wGetFile=async({id})=>{
 const f=visibleAsset(id)
 if(!f||K.user==='screen')return fail('当前页面没有这份资料的授权。')
 const blob=await fileAction('get',id)
 if(!blob||blob.size!==f.size||visibleAsset(id)?.id!==id)return fail('文件无法打开，请检查当前浏览器和授权。')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([blob],{type:'application/octet-stream'}))
 a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
const mediaLinks=new Map()
function clearMedia(el){
 const url=mediaLinks.get(el)
 if(url)URL.revokeObjectURL(url)
 mediaLinks.delete(el)
 el.replaceChildren()
}
async function renderMedia(el){
 const id=el.dataset.wMedia,f=visibleAsset(id)
 if(!f)return
 mediaLinks.set(el,null)
 const isScreen=K.user==='screen'
 const canEmbed=inlineMedia.test(f.type)
 try{
  const blob=await fileAction('get',id)
  if(!el.isConnected||!mediaLinks.has(el)||!visibleAsset(id)||el.closest('dialog:not([open])'))return
  if(!blob||blob.size!==f.size)throw Error()
  if(!isScreen){
   el.innerHTML=end(sub(f.name+' · '+(f.size/1048576<1?Math.max(1,Math.round(f.size/1024))+' KB':(f.size/1048576).toFixed(1)+' MB')),T('clip','下载资料','wGetFile',{id},'soft'))
  }
  if(!canEmbed){if(isScreen)el.textContent='请教师用本机阅读器展示此文档。';return}
  const tag=f.type.split('/')[0],child=document.createElement(tag==='image'?'img':tag)
  if(tag!=='image'){child.controls=true;child.preload='metadata';child.playsInline=true}
  else child.alt='教学图片'
  const url=URL.createObjectURL(new Blob([blob],{type:f.type}))
  mediaLinks.set(el,url)
  child.addEventListener('error',()=>{if(child.isConnected)child.replaceWith(document.createTextNode('浏览器无法预览该格式。'))},{once:true})
  child.src=url
  el.prepend(child)
 }catch{if(el.isConnected)el.textContent='此浏览器未找到附件，请使用保存它的浏览器和入口。'}
}
U.hydrate=()=>{
 for(const [el] of mediaLinks)if(!el.isConnected||el.closest('dialog:not([open])')||!visibleAsset(el.dataset.wMedia))clearMedia(el)
 for(const el of document.querySelectorAll('[data-w-media]')){
  if(!mediaLinks.has(el)&&!el.closest('dialog:not([open])'))renderMedia(el)
 }
}
$('#modal').addEventListener('close',U.hydrate)
window.addEventListener('pagehide',()=>{for(const [el] of mediaLinks)clearMedia(el)})
window.addEventListener('pageshow',()=>U.hydrate())

H.wDownload=async({id})=>{
 const all=K.teacher()?records():personal()
 const allowed=all.flatMap(t=>t.versions).flatMap(t=>t.files).find(x=>x?.id===id)
 if(!allowed)throw Error('此账户未获该附件的访问权。')
 const content=await fileAction('get',id)
 if(!content||content.size!==allowed.size)return fail('本浏览器中没有这份附件。')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([content],{type:'application/octet-stream'}))
 a.download=allowed.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
function openReceipt(d){
 const last=d.versions.at(-1)
 if(!last)return ''
 return card('提交回执 · '+last.id,row('V'+last.n+' · '+day(last.at),last.body)+(last.note?sub(last.note):'')+files(last)+
 (!last.review&&d.versions.some(x=>x.review)?(()=>{const marked=d.versions.filter(x=>x.review).at(-1);return row('新版待评 · 沿用 V'+marked.n+' 评价',marked.review.comment,marked.review.score==null?'':tag(marked.review.score+' 分'))})():'')+
 (last.review?row(last.review.pass?'达到要求':'待补证',last.review.comment,last.review.score==null?'':tag(last.review.score+' 分','green')):sub('已收件，等待教师反馈。'))+
 (last.change?row('返修 · '+({pending:'待处理',approved:'已同意',denied:'暂不同意'}[last.change.status]),last.change.reason+'\n'+(last.change.comment||'')):'')+
 oldVersions(d.versions))
}
const unsent=new Map()
const pendingKey=(id,previous='')=>[K.user,V().course,V().classId,id,previous].join('/')
const forget=U.forget
U.forget=()=>{unsent.clear();forget()}
function submission({id}){
 const d=list(personal(),id)
 if(!d)return fail('该班没有这份任务。')
 const v=V(),last=d.versions.at(-1),g=d.group
 const prompt=d.open?para(d.text)+(d.criteria?row('公开评价依据',d.criteria):''):''
 const locked=last?.review&&last.change?.status!=='approved'
 const group=g?row(g.name,'组长　'+who(g.lead)+(g.deputy?' · 代交人　'+who(g.deputy):'')+'\n组员　'+g.members.map(who).join('、'),
   g.lead===v.user&&g.members.length>1?T('group','指定代交人','wDelegate',{id},'soft'):''):''
 const sendForm=locked?last.change?.status==='pending'?sub('修改申请在等待教师处理。'):
  form('wRequest',area('reason','申请返修的原因','',540,true,2),'申请返修',{id,version:last.id}):
  d.open?form('wTurnIn',
   area('body',d.independent?'独立作答':d.kind==='主题讨论'?'我的回应':'作品说明与记录',last?.body||'',3800,true,5)+
   (d.kind==='作业'||d.kind==='分组任务'?'<label>本版附件 · 选填<input type="file" name="attachments" multiple></label>'+sub('仅保存在当前浏览器。每版最多 5 个文件，每个不超过 80 MB。新版本需重新选择附件。'):'')+
   (last?area('note','本版修改说明','',600,true,2):'')+
   (d.independent?check('own','本次由我独立完成',false).replace('type="checkbox"','type="checkbox" required'):'')+
   sub('以成功回执为准。'+(g?'组长和一名代交人均可交稿，保留版本历史。':'')),
   (last?'提交新版本 V'+(last.n+1):'提交 V1'),{id,previous:last?.id||''},'w-submit'):sub(d.reason)
 dialog(d.title,line(badge(d.kind),badge(d.mode==='group'?'小组提交':'个人提交'),badge(d.state,last?'g':''),d.independent?badge('独立完成','warn'):'')+
  sub(d.lesson+(d.due?' · 提醒日期 '+d.due:''))+prompt+group+openReceipt(d)+
  (d.allowed?sendForm:sub(d.reason||'由组长或指定代交人交稿，提交记录全组共用。'))+
  end(go('我的作业','work','soft'),go('课程学习','course','text')),'w-wide')
 $('#modal .w-modal').dataset.submission=id
 const f=$('#modal .w-submit')
 if(f){
  const key=pendingKey(id,last?.id),memo=unsent.get(key)
  if(memo){
   f.elements.body.value=memo.body
   if(f.elements.note)f.elements.note.value=memo.note
   f.insertAdjacentHTML('afterbegin',sub('已恢复此窗口的未交文字，请重新核对附件。'))
  }
  f.addEventListener('input',()=>unsent.set(key,{body:f.elements.body.value,note:f.elements.note?.value||''}))
 }
}
U.syncStudentDialog=(old,v)=>{
 const box=$('#modal[open] .w-modal')
 if(!box||!K.student())return false
 const id=box.dataset.submission
 const lesson=box.dataset.lesson
 if(!id&&!lesson)return false
 const hide=()=>{close();$('#modal').replaceChildren();note('可见范围已变化，请重新查看。')}
 if(!v.member||!v.studio){hide();return true}
 if(lesson){if(list(v.studio.lessons,lesson))H.wLesson({id:lesson});else hide();return true}
 const next=list(v.studio.deliveries,id)
 if(!next){hide();return true}
 const prior=list(old.studio?.deliveries,id)
 if(!P.equal(prior,next)){
  submission({id})
  if(!next.open)note('任务已收回。未交文字在本窗口暂存，再次开放可继续填写。')
  else if(prior?.versions.at(-1)?.id!==next.versions.at(-1)?.id)note('已收到更新版本，请核对回执后再交。')
 }
 return true
}
H.wDo=submission
H.wDelegate=({id})=>{
 const d=list(personal(),id),g=d.group
 dialog('选择代交人',sub('组长本人保留交稿权。最近一次成功交稿作为本组当前版本。')+
  form('wSetDelegate',select('person','本组成员',[['','不指定'],...g.members.filter(u=>u!==g.lead).map(u=>[u,who(u)])],g.deputy),'保存代交安排',{id}))
}
H.wSetDelegate=async p=>{if(await send('studio.delegate',p,'','已更新代交权限'))submission(p)}
H.wRequest=async p=>{if(await send('studio.request',p,'','已申请返修'))submission(p)}
H.wTurnIn=async(p,f)=>{
 const d=list(personal(),p.id)
 if(!d||d.independent&&!p.own)return fail('请先确认本次为独立作答。')
 if(f.dataset.posting)return
 f.dataset.posting='1'
 const button=f.querySelector('button[type=submit]'),txt=button.textContent
 const start=V(),user=K.user,chosen=[...f.elements.attachments?.files||[]]
 const guard=e=>e.preventDefault()
 $('#modal').addEventListener('cancel',guard)
 button.disabled=true;button.textContent='正在保存…'
 const original=K.busy
 let attached=[],success=false
 try{
  if(chosen.length){K.busy=true;attached=await stageFiles(chosen);K.busy=original}
  if(start!==V()||user!==K.user||!f.isConnected||!$('#modal').open)throw Error('课堂或身份发生变化，请重新核对。')
  const result=await send('studio.submit',{id:d.id,previous:p.previous,requestKey:crypto.randomUUID(),own:!!p.own,body:p.body,note:p.note,files:attached},'','已收到本版交稿')
  if(result){success=true;unsent.delete(pendingKey(d.id,p.previous));submission({id:p.id})}
 }finally{
  K.busy=original
  if(!success)await Promise.allSettled(attached.map(t=>fileAction('delete',t.id)))
  $('#modal').removeEventListener('cancel',guard)
  button.disabled=false;button.textContent=txt;delete f.dataset.posting
 }
}
function learnerLine(d){
 const last=d.versions.at(-1)
 return row(d.title,[d.mode==='group'?'小组':'个人',d.kind,d.open?'开放中':d.reason,last?'当前 V'+last.n:'',d.state].filter(Boolean).join(' · '),
  T(last?'tTask':d.open?'edit':'time',last?'回执与反馈':d.open?'去完成':'查看安排','wDo',{id:d.id},last||!d.open?'soft':'primary'))
}
function materialCard(q){
 const t=q.delivery?list(personal(),q.delivery):null
 return '<div class="w-student-card">'+cardContent(q)+(t?end(T('tTask',t.versions.length?'回执与反馈':q.locked?'查看安排':'进入任务','wDo',{id:t.id},'soft')):'')+'</div>'
}
function lessonView(v,lesson){
 if(!lesson)return ''
 const items=lesson.items
 return '<div class="w-lesson-view">'+line(badge('V'+lesson.n),'<b>'+E(lesson.lesson)+'</b>',go('我的作业','work','soft','tTask'))+
 (items.map((s,i)=>'<details class="w-student-step" '+(i===0?'open':'')+'><summary>'+E(s.phase+' · '+s.code+' '+s.title)+'<small>'+s.minutes+' 分钟</small></summary>'+
 s.cards.map(materialCard).join('')+'</details>').join('')||sub('这份课次暂无学生可见内容。'))+'</div>'
}
function learnerCourse(v){
 const all=[...v.studio.lessons].reverse()
 return '<section class="w-taskset">'+card('任务与材料',lessonView(v,all[0])+
 (all.length>1?'<h3>其他已发版本</h3>'+all.slice(1).map(t=>row('V'+t.n+' · '+t.lesson,'',T('eye','查看','wLesson',{id:t.id},'text'))).join(''):''),
 tag('本机试用'))+'</section>'
}
H.wLesson=({id})=>{dialog('课次内容',lessonView(V(),list(V().studio.lessons,id)),'w-wide');$('#modal .w-modal').dataset.lesson=id}
function liveControls(v){
 const b=v.studioActive
 if(!v.room?.active||!b)return ''
 const focus=steps(b,'课中')[v.room.step],g=focus&&slot(b,focus.id)
 const owned=v.room.control===K.ctx.device
 const nav=line(...steps(b,'课中').map((t,i)=>T('',t.code+' '+t.title,'control',{kind:'step',value:i},i===v.room.step?'primary':'soft')))
 if(!owned)return card('课次任务',sub('请在主控设备 '+v.room.control+' 开放与投屏。'))
 return '<div class="w-taskset">'+card('本场卡片 · '+v.version.className+' V'+v.version.n,nav+
 (g?.cards||[]).map(q=>{
  const j=jobOf(b,q),d=records(v).find(t=>t.key===j?.id&&t.releases.includes(v.version.id))
  const canProject=q.to!=='private'&&!j?.independent&&!j?.depends&&(!d||J.isOpen(d,v.room))&&q.refs.every(x=>!P.reason(M,v,v.klass,x,'screen'))
  return row(title(b,q),[q.minutes+' 分钟',j?stats(d):q.to==='private'?'仅教师':P.targets[q.to],q.note].filter(Boolean).join(' · '),
    (canProject?T('screen',v.room.projectCard===q.id?'停止投屏':'投到大屏','studio.project',{id:v.room.projectCard===q.id?'':q.id,notice:'本场大屏已更新'},'soft'):'')+
    (d?T(J.isOpen(d,v.room)?'pause':'play',J.isOpen(d,v.room)?'本场收回':'本场开放','wSetOpen',{id:d.id,room:true,open:!J.isOpen(d,v.room),stay:true},'primary')+
      T('tTask','收件','wInbox',{id:d.id},'soft'):''))
 }).join('')+
 (focus?.teacher?'<details><summary>教师提示 · 仅自己可见</summary>'+para(focus.teacher)+para(focus.why||'')+'</details>':'')+
 end(T('tTask','作业库','wJobs',{tab:'sent'}),asStudent(v),link('打开大屏',routeURL('screen','screen',true),'screen'))+
 sub('切换环节不自动开放任务。本场开关仅在本课堂生效。若需课后提交，请在作业库选择持续开放。'),badge(v.version.body.lesson))+'</div>'
}
function studentTasks(v){
 const ds=personal(v).slice().reverse()
 if(!ds.length)return ''
 const formal=ds.filter(t=>['作业','分组任务'].includes(t.kind))
 const practice=ds.filter(t=>!formal.includes(t))
 return '<div class="w-taskset">'+h('我的作业','从课次、课堂或作业页进入，共用一份版本记录。',go('课程学习','course','soft','book'))+
  card('作业与个人验证',formal.map(learnerLine).join('')||sub('暂时没有需提交的作业。'),tag(formal.length+' 项'))+
  (practice.length?card('课堂讨论与练习',practice.map(learnerLine).join('')):'')+'</div>'
}
const legacy={work:pages.work,home:pages.home,course:pages.course,grade:pages.grade,live:pages.live,group:pages.group,verify:pages.verify}
pages.home=v=>K.teacher()?legacy.home(v):(K.student()&&personal(v).length?card('课次任务',row('我的作业与反馈',personal(v).filter(d=>d.open&&!d.versions.length).length+' 项可参与，按发放记录合并重复入口。',go('打开作业','work','primary','tTask'))):'')+legacy.home(v)
pages.course=v=>{
 const prior=legacy.course(v)
 return K.student()&&v.studio?.lessons.length?learnerCourse(v)+prior:prior
}
pages.work=v=>{
 const html=studentTasks(v)
 if(!html)return legacy.work(v)
 return html+(v.room&&(!list(v.studio.lessons,v.version?.id)||v.work?.versions?.length)?'<details><summary>其他课堂的作品</summary>'+legacy.work(v)+'</details>':'')
}
pages.live=v=>{
 const base=legacy.live(v)
 if(K.teacher())return liveControls(v)+base
 if(K.student()&&v.studio?.lessons.length){
  const x=list(v.studio.lessons,v.version?.id)
  if(x&&v.room?.active){
   const now=x.items.find(q=>q.phase==='课中'&&q.code+' · '+q.title===v.board?.stage)
   return card('当前环节 · '+(v.board?.stage||''),(now?.cards||[]).map(materialCard).join('')||sub('等待教师开放下一步。'),go('我的作业','work','soft'))+base
  }
 }
 return base
}
for(const name of ['group','verify']){
 pages[name]=v=>{
  const x=personal(v).filter(q=>name==='group'?q.mode==='group':q.independent)
  if(!x.length)return legacy[name](v)
  return card(name==='group'?'我的小组任务':'个人独立验证',x.map(learnerLine).join(''),go('全部作业','work','soft'))+
   (v.room?'<details><summary>原有课堂练习</summary>'+legacy[name](v)+'</details>':'')
 }
}
pages.grade=v=>{
 const base=legacy.grade(v)
 if(!K.teacher()||!records(v).length)return base
 return '<div class="w-taskset">'+card('作业收件与反馈',records(v).map(t=>showJob(t)).join(''),T('stats','项目成绩与复盘','wSummary',{},'primary'))+'</div>'+base
}
})(globalThis.Kickoff,globalThis.PrepCore,globalThis.PrepJobs,globalThis.Kickoff.studio)
