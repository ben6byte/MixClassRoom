'use strict'
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path')
const {randomUUID}=require('node:crypto')
const {hash,text,space,plain,article,rank,readText,subtitles}=require('./extract.cjs')
const {request,sourceURL}=require('./net.cjs')
const {modelClient,permitsModel}=require('./connect.cjs')
const {nodeVersion,version,identity,latest,history}=require('./memory.cjs')
const {associate,decide}=require('./association.cjs')
const {channelId,videoURL}=require('../brain-store.js')
const {sourceFromNote,shareKey,isShare,repair,waitForVideo,downloadVideo}=require('./video.cjs')
const {receiver}=require('./workbuddy.cjs')
const maxBytes=100*1024*1024
const types={image:'图片',audio:'音频',article:'网页',pdf:'PDF',video:'视频',text:'文本'}
const approved=(c,j)=>c?.resources.some(f=>f.agent?.jobId===j.id&&f.agent.accepted)
const publicJob=r=>({id:r.id,brain:r.brain,sample:r.sample,rev:r.rev,course:r.course,title:r.title,source:r.source,status:r.status,
 channel:channelId(r.url),origin:r.origin,stage:r.stage,updated:r.updated,storedAt:r.storedAt,autoCount:r.autoIds?.length||0,format:r.format,size:r.assets?.reduce((s,a)=>s+a.size,0)||0,count:r.points?.length||0,calls:r.calls||0,skill:r.skill,version:r.version})
function details(r){
 return {...publicJob(r),assets:r.assets.map(({kind,mime,ext,size,caption})=>({kind,mime,ext,size,caption})),duration:r.duration,points:r.points||[],notes:r.notes||[],lines:r.lines||[],
  matched:r.matched||[],autoIds:r.autoIds||[],graphMethod:r.graphMethod,hints:r.hints||[],memory:r.memory,suggest:r.suggest,method:r.method,question:r.question,ticket:r.ticket,graph:r.graph,goal:r.goal,hasFile:!!r.assets.length,
  author:r.author||'',captions:r.captions||'',title:r.title,url:r.url||'',remark:r.remark||'',sample:r.sample||'',target:r.target,licence:r.licence,proxyHost:r.proxyHost||''}
}
function tasks({root,store,secrets,readers,samples,transport=request,port,getCourse}){
 const inbox=receiver(root,maxBytes)
 let active,stopped=false,timer,checking
 const controllers=new Map(),queue=[]
 const runnable=r=>r&&['queued','running'].includes(r.status)
 function cancel(id){
  const r=store.job(id)
  if(!runnable(r))throw Error('此任务已不在处理中。')
  controllers.get(id)?.abort()
  store.record({...r,status:'paused',stage:'已暂停，保留已取得的原件。'})
 }
 const snapshot=()=>store.jobs().map(r=>{
  const c=getCourse(r.course)
  return {...publicJob(r),deferred:c&&latest(c,r.id)?.action==='defer'}
 })
 // The SQLite job is the private intake record before approval. Project it into
 // the library for its teacher only. A published lesson never sees this list.
 function pending(c){
  const graph=nodeVersion(c),memory=version(c)
  return store.jobs().filter(j=>j.course===c.id&&!approved(c,j)).map(j=>{
   const fresh=j.status==='ready'&&j.graph===graph&&!!j.grounded
   const ids=fresh&&j.memory!==memory&&j.suggest?decide(j,c,j.grounded).autoIds:j.autoIds
   return {id:identity(j),title:j.title,source:j.source,added:j.intakeAt||j.updated,content:j.points?.map(x=>x.point).join('\n')||j.stage,
    format:j.format||types[j.assets[0]?.kind]||'其他',purpose:j.format==='视频'?'示范案例':'知识讲解',shelf:'个人知识库',status:'stored',
    tags:[],nodeIds:fresh?ids||[]:[],scope:'private',study:false,expiry:'',
    agent:{jobId:j.id,storedAt:j.storedAt,stage:j.status,stale:j.status==='ready'&&!fresh,deferred:latest(c,j.id)?.action==='defer'}}
  })
 }
 const indexing=new Map()
 async function review(r){
  const c=getCourse(r.course)
  if(r.status==='waiting'&&channelId(r.url))return {...details(r),outDir:inbox.folder(r.url)}
  if(r.status!=='ready'||!c)return details(r)
  if(approved(c,r))return {...details(r),currentGraph:nodeVersion(c),hints:[]}
  if(r.graph!==nodeVersion(c)||r.memory!==version(c)||!r.grounded){
   // Coalesce readers of a stale result. Never restore a forgotten/retried task.
   const key=r.ticket
   if(!indexing.has(key))indexing.set(key,(async()=>{
    const fresh=await associate(r,getCourse,readers)
    const copy=store.job(r.id)
    if(copy?.ticket!==key||copy.status!=='ready')throw Error('资料有更新，请重新打开。')
    if(approved(getCourse(r.course),r))return copy
    return store.record({...copy,...fresh})
   })().finally(()=>indexing.delete(key)))
   r=await indexing.get(key)
  }
  const last=latest(getCourse(r.course),r.id)
  const deferred=last?.action==='defer'&&last.draft?.ticket===r.ticket?last.draft:undefined
  // Resolve examples on demand. Never persist another material's rationale
  // inside a job or send it to a media reader, model or tool.
  const examples=new Map(history(getCourse(r.course)).filter(x=>x.status==='可供参考').map(x=>[x.e.id,x.e]))
  const matched=(r.matched||[]).map(m=>({...m,examples:(m.reviews||[]).map(id=>examples.get(id)).filter(Boolean)
   .map(e=>({title:e.title,kept:e.after.includes(m.id),method:e.method,note:e.note}))}))
  return {...details(r),matched,deferred}
 }
 // Scan only per-share folders associated with consented, pending jobs.
 // Local delivery never enables an external model, posts a link or starts a login.
 function schedule(ms=6000){
  if(stopped||timer)return
  timer=setTimeout(()=>{
   timer=undefined
   scan().catch(()=>{}).finally(()=>{
    if(!stopped&&store.jobs().some(j=>j.status==='waiting'&&channelId(j.url)))schedule()
   })
  },ms)
  timer.unref()
 }
 async function receive(job){
  const c=getCourse(job.course)
  if(job.status!=='waiting'||!channelId(job.url)||!job.licence||!c||approved(c,job))return
  const {buf,stamp,message}=await inbox.load(job.url,job.caseStamp)
  if(stopped)return
  const j=store.job(job.id)
  if(!j||j.ticket!==job.ticket||j.status!=='waiting'||!buf)return {message}
  const file=store.asset(buf,'video/mp4','case.mp4')
  try{
   return start({resume:j.id,ticket:j.ticket,revision:store.config().revision,course:j.course,brain:j.brain,
    title:j.title,licence:true},file,{stamp})
  }finally{store.release([file.key])}
 }
 async function scan(){
  if(checking)return checking
  checking=(async()=>{
   for(const j of store.jobs()){
    if(stopped)break
    if(j.status==='waiting'&&channelId(j.url))await receive(j).catch(()=>{})
   }
  })().finally(()=>{checking=undefined})
  return checking
 }
 function restore(){
  let pending=false
  for(let j of store.jobs()){
   const c=getCourse(j.course)
   if(!c||c.resources.some(f=>f.agent?.jobId===j.id))continue
   const fixed=repair(j)
   if(fixed)j=store.record(fixed)
   if(j.status==='waiting'&&channelId(j.url))pending=true
  }
  if(pending)schedule(0)
 }
 function start(p,asset,delivery){
  if(p.licence!==true)throw Error('未获许可时请选择「仅收藏」，不会下载或分析。')
  const cfg=store.config(),skill=cfg.skill
  if(p.revision!==cfg.revision)throw Error('设置已变化，请重新核对数据范围。')
  const c=getCourse(p.course)
  if(!c)throw Error('请先选择课程。')
  const brain=space(p.brain,90)
  if(!brain)throw Error('请先将资料存入个人收件箱。')
  const remarks=text(p.remark,3500),sample=space(p.sample,18)
  const url=p.url?sourceURL(p.url).href:!p.resume&&!sample&&!asset?sourceFromNote(remarks):''
  const title=space(p.title,90),originLink=asset&&p.originLink?sourceURL(p.originLink).href:''
  if(!title)throw Error('请填写原件标题。')
  if(sample&&!['video','article','photo'].includes(sample))throw Error('没有此示例。')
  if(!asset&&!url&&!remarks&&!sample&&!p.resume)throw Error('请先选择一份资料。')
  if(p.captions&&p.captions.length>90000)throw Error('字幕文稿上限 9 万字。')
  if(p.model===true&&(!permitsModel(cfg.model)||!Object.values([cfg.model.name,cfg.model.asr,cfg.model.vision]).some(Boolean)))throw Error('模型未配置或当前策略不允许调用。')
  if(p.model===true&&p.approvedBase!==cfg.model.base)throw Error('模型地址已变化，请再次确认。')
  if(p.model===true&&p.sensitive!==false)throw Error('学生个人数据及未公开材料请只在本机整理。')
  const target=videoURL(url)||p.target==='video'||asset?.kind==='video'?'video':'article'
  const prev=p.resume?store.job(p.resume):null
  if(p.resume&&(!prev||prev.course!==c.id||prev.brain!==brain))throw Error('找不到对应的整理记录。')
  const mediaURL=p.mediaURL?sourceURL(p.mediaURL).href:''
  const filling=prev?.status==='waiting'
  if((mediaURL&&(!filling||isShare(mediaURL)||asset))||(asset&&prev&&!filling))throw Error('请只为等待中的视频补充一份原片。')
  if(filling&&(sample||url||asset&&asset.kind!=='video'||p.model===true))throw Error('请为这条记录提供有效的原片，默认在本机整理。')
  if(filling&&isShare(prev.url)&&!asset&&!mediaURL)throw Error('请接收 WorkBuddy 案例、选择视频文件或补充公开直链。')
  if(prev?.proxyHost&&p.allowProxy===prev.proxyHost)cfg.proxyHosts=[...new Set([...cfg.proxyHosts,prev.proxyHost])]
  const key=prev?.key||hash(JSON.stringify([c.id,sample||asset?.key||shareKey(url)||remarks,target,asset?.key?remarks:'']))
  const old=prev||store.find(key)||(url&&videoURL(url)&&store.jobs().find(j=>j.course===c.id&&j.url&&shareKey(j.url)===shareKey(url)))
  if(old&&runnable(old))return publicJob(old)
  if(old&&!p.resume&&['ready','manual','waiting'].includes(old.status))return {...publicJob(old),duplicate:true}
  if(old&&approved(c,old))throw Error('资料已确认入库，原文和证据已经固定。')
  if(old&&p.resume&&p.ticket!==old.ticket)throw Error('任务已有新版本，请重新打开。')
  // A completed or cancelled job may be retried while its scratch files are still being removed.
  // The FIFO worker runs the next attempt only after cleanup, and retains its new controller.
  if(queue.length>=6)throw Error('已有多份资料在整理中，请稍后再试。')
  const main=old?.assets?.[0]||asset
  const link=old?.url||url
  const data={id:old?.id||randomUUID(),key,intakeAt:old?.intakeAt||new Date().toISOString(),storedAt:old?.storedAt,brain:old?.brain||brain,course:c.id,rev:old?.rev+1||1,ticket:randomUUID(),graph:nodeVersion(c),
   source:old?.source||link||originLink||(sample||old?.sample?'弥帧示例 · '+title:'本机原件 · '+title),title:filling?old.title:title,url:link,sample:old?.sample||sample,target:old?.target||target,
   savedInputs:old?.savedInputs,origin:delivery?'WorkBuddy':filling&&asset?'本机补充':mediaURL?'公开原片地址':old?.origin,caseStamp:delivery?.stamp||old?.caseStamp,
   format:(old?.target||target)==='video'?'视频':undefined,
   assets:main?[main]:[],remark:filling?old.remark:remarks,captions:filling?old.captions:text(p.captions,90000),author:filling?old.author:space(p.author,90),status:'queued',stage:'来源已收录，等待整理',
   model:p.model===true,licence:'本人确认可下载、分析和教师备课',calls:0,skill:skill.name,version:skill.version,question:skill.question,
   goal:filling?old.goal:space(p.goal,180),notes:[],lines:[],points:[],matched:[],suggest:skill.link}
  if(!main&&!mediaURL&&!sample&&link&&isShare(link)){
   store.record(waitForVideo(data))
   schedule(0)
   return publicJob(data)
  }
  store.record(data)
  if(old)store.release(old.assets.slice(1).map(a=>a.key))
  const controller=new AbortController()
  controllers.set(data.id,controller)
  queue.push({r:data,cfg,controller,mediaURL});pump()
  return publicJob(data)
 }
 async function pump(){
  if(active)return
  active=true
  while(queue.length){
   const {r,cfg,controller,mediaURL}=queue.shift(),signal=controller.signal
   const tmp=path.join(root,'tmp-'+r.id)
   try{
    signal.throwIfAborted()
    await fsp.mkdir(tmp,{mode:0o700,recursive:true})
    await processOne(r,cfg,tmp,signal,mediaURL)
   }catch(e){
    if(!signal.aborted){
     r.status='failed'
     if(e.proxyHost)r.proxyHost=e.proxyHost
     r.stage=e?.message&&/^[\u4e00-\u9fffA-Z]{1}/.test(e.message)&&!/^(Command|Error|ENOENT|EACCES|EPERM|TypeError|Invalid|SyntaxError|Cannot)/.test(e.message)&&!/[\\/]|Bearer|sk-|token=/i.test(e.message)?
      space(e.message,140):'未完成提取，请检查来源、文件格式和连接，或补充文字后再试。'
     if(r.target==='video'&&r.url&&!(r.duration>0)){
      const discard=r.assets.map(a=>a.key)
      waitForVideo(r,'等待原片 · '+r.stage)
      store.record(r)
      store.release(discard)
      if(channelId(r.url))schedule()
     }else store.record(r)
    }
   }finally{
    if(controllers.get(r.id)===controller)controllers.delete(r.id)
    await fsp.rm(tmp,{recursive:true,force:true}).catch(()=>{})

   }
  }
  active=false
 }
 async function processOne(r,cfg,tmp,signal,mediaURL){
  const skill=cfg.skill,model=cfg.model
  const progress=msg=>{signal.throwIfAborted();r.stage=msg;r.status='running';store.record(r)}
  const fetchAllowed=(url,options)=>transport(url,{...options,proxyHosts:cfg.proxyHosts})
  const client=r.model?modelClient(model,secrets.model,{guardPort:port(),signal,transport:fetchAllowed,spend(){
   signal.throwIfAborted()
   if(cfg.revision!==store.config().revision)throw Error('设置已变化，请重新确认。')
   if(r.calls>=model.calls)throw Error('已达到本次模型调用上限。')
   store.spend(model.daily);r.calls++;store.record(r)
  }}):null
  const add=(buf,type,name,extras={})=>{
   signal.throwIfAborted()
   if(r.assets.reduce((s,a)=>s+a.size,0)+buf.length>maxBytes)throw Error('原件总量超过 100 MB。')
   const a={...store.asset(buf,type,name),...extras}
   if(!r.assets.some(t=>t.key===a.key))r.assets.push(a)
   store.record(r)
   return a
  }
  progress('核对来源')
  if(!r.assets.length){
   if(r.sample){
    const examples=await samples(),sample=examples[r.sample]
    if(!sample)throw Error('本机无法生成此类样例，请选择图文或导入文件。')
    add(await fsp.readFile(sample.file),sample.format,sample.name)
   }else if(r.url&&r.target==='video'){
    progress('下载并核对视频原片')
    const raw=await downloadVideo(mediaURL||r.url,fetchAllowed,{limit:maxBytes,timeout:120000,signal},progress,!!mediaURL)
    add(raw.data,raw.type,raw.name)
   }else if(r.url){
    progress('下载已授权原件')
    const raw=await fetchAllowed(r.url,{limit:maxBytes,timeout:120000,signal})
    add(raw.data,raw.headers['content-type']||'',new URL(raw.url).pathname,{origin:raw.url,charset:raw.headers['content-type']||''})
   }else add(Buffer.from(r.remark),'text/plain',r.title)
  }
  progress(r.assets[0].kind==='video'?'正在核对视频画面和时长':'原件已入库，正在提取内容')
  let main=r.assets[0],body=store.fileOf(main.key),lines=[]
  if(main.kind==='article'){
   const parsed=article(readText(fs.readFileSync(body),main.charset),main.origin||'')
   if(parsed.title&&r.url&&r.title===new URL(r.url).hostname)r.title=parsed.title
   if(r.target!=='video'){
    lines=parsed.lines
    if(parsed.images.length)progress('下载正文配图')
    for(const image of parsed.images){
     signal.throwIfAborted()
     try{
      const res=await fetchAllowed(image.url,{limit:6*1024*1024,timeout:12000,signal})
      if(!/^image\/(?:png|jpe?g|gif|webp|heic)\b/i.test(res.headers['content-type']||''))throw Error()
      add(res.data,res.headers['content-type'],'',{origin:res.url,caption:image.caption})
     }catch{r.notes.push('一张正文配图不可用，已保留可读取的文字。')}
    }
    if(r.sample==='article'){
     const poster=(await samples()).photo
     if(poster)add(await fsp.readFile(poster.file),poster.format,'',{caption:'方向变化示意'})
    }
    if(parsed.media.length)r.notes.push('网页另有视频。本次按图文整理，视频需单独选择。')
   }
  }
  r.format=types[main.kind]
  if(r.target==='video'&&main.kind!=='video')throw Error('未找到可直接使用的视频，请检查文件或链接。')
  if(main.kind==='text'){
   const raw=readText(fs.readFileSync(body),main.charset)
   lines=subtitles(raw)
   if(!lines.length)lines=plain(raw)
  }
  if(main.kind==='pdf'){
   progress('读取 PDF 的文字层')
   lines=await readers.pdf(body,signal)
   r.notes.push('只读取前 60 页的可选中文字，扫描件可导入页面图片。')
  }
  if(main.kind==='audio'||main.kind==='video'){
   const result=await readers.av({file:body,type:main.ext,source:main.kind,signal,tmp,progress,sidecar:r.captions,lang:model.lang,maxMinutes:model.minutes,
    ocr:skill.ocr,extraFrames:skill.extraFrames,transcribe:client&&model.asr?client.transcribe:null,visual:client&&model.vision?client.visual:null})
   if(main.kind==='video'&&!(Number.isFinite(result.duration)&&result.duration>0))throw Error('无法确认视频时长，请检查原片。')
   lines=result.lines;r.duration=result.duration;r.notes.push(...result.notes)
  }
  const images=r.assets.filter(a=>a.kind==='image')
  if(images.length&&skill.ocr){
   progress('识别画面文字')
   const read=await readers.images(images.map(a=>store.fileOf(a.key)),signal)
   for(const [idx,value] of read.entries())lines.push(...plain(value,'图片识别').map(x=>({...x,picture:idx+1})))
  }
  if(main.kind==='image'&&client&&model.vision){
   if(main.mime==='image/jpeg'){
    const observations=await client.visual([fs.readFileSync(body)])
    lines.push(...observations.map(o=>({kind:'视觉模型观察',text:o.point,picture:1})))
   }else r.notes.push('外部图像理解仅接收 JPEG，当前文件使用本机识别。')
  }
  if(main.kind!=='text'&&main.kind!=='video'&&r.remark)lines.push(...plain(r.remark,'教师补充'))
  if(!['video','audio'].includes(main.kind)&&r.captions)lines.push(...plain(r.captions,'教师补充'))
  signal.throwIfAborted()
  r.lines=lines.slice(0,1200)
  if(r.lines.length===180&&main.kind==='article')r.notes.push('篇幅较长，仅整理网页前 180 段，原始页面已保存在本机。')
  if(!r.lines.length){
   r.status='manual';r.stage='原件已保存，缺少可核验内容。请补充字幕、正文或教师说明。'
   store.record(r);return
  }
  progress('整理知识点')
  const focus=[skill.focus,r.goal].filter(Boolean).join(' ')
  r.method='本机原文摘录'
  if(skill.enabled&&client&&model.name){
   r.points=await client.summarize(r.lines,skill,focus)
   r.method='模型候选 · '+model.name
  }else if(skill.enabled){
   const preferred=r.lines.map((l,i)=>({l,i})).filter(({l})=>!['画面文字','图片识别'].includes(l.kind))
   r.points=preferred.length?rank(preferred.map(e=>e.l),focus,skill.points).map(x=>({...x,index:preferred[x.index].i})):rank(r.lines,focus,skill.points)
  }
  else r.method='手动选择原文'
  if(skill.link)progress('正在自动关联本课程图谱')
  Object.assign(r,await associate(r,getCourse,readers,signal))
  signal.throwIfAborted()
  r.status='ready';r.stage='已入库，待人工审核';store.record(r)
 }
 function forget(id){
  const r=store.job(id)
  if(!r||runnable(r)||controllers.has(id))throw Error('请先暂停处理，再移除。')
  store.forget(id)
 }
 return {start,cancel,snapshot,pending,review,forget,restore,receive,busy:()=>!!controllers.size,stop(){stopped=true;clearTimeout(timer);for(const c of controllers.values())c.abort()}}
}
module.exports={tasks,publicJob,details,nodeVersion,maxBytes}
