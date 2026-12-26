'use strict'
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path')
const {randomUUID}=require('node:crypto')
const {hash,text,space,plain,article,rank,readText,subtitles}=require('./extract.cjs')
const {request,sourceURL}=require('./net.cjs')
const {modelClient,permitsModel}=require('./connect.cjs')
const {nodeVersion,version,identity,latest,history}=require('./memory.cjs')
const {associate,decide}=require('./association.cjs')
const maxBytes=100*1024*1024
const types={image:'图片',audio:'音频',article:'网页',pdf:'PDF',video:'视频',text:'文本'}
const approved=(c,j)=>c?.resources.some(f=>f.agent?.jobId===j.id&&f.agent.accepted)
const publicJob=r=>({id:r.id,brain:r.brain,sample:r.sample,rev:r.rev,course:r.course,title:r.title,source:r.source,status:r.status,
 stage:r.stage,updated:r.updated,storedAt:r.storedAt,autoCount:r.autoIds?.length||0,format:r.format,size:r.assets?.reduce((s,a)=>s+a.size,0)||0,count:r.points?.length||0,calls:r.calls||0,skill:r.skill,version:r.version})
function details(r){
 return {...publicJob(r),assets:r.assets.map(({kind,mime,ext,size,caption})=>({kind,mime,ext,size,caption})),duration:r.duration,points:r.points||[],notes:r.notes||[],lines:r.lines||[],
  matched:r.matched||[],autoIds:r.autoIds||[],graphMethod:r.graphMethod,hints:r.hints||[],memory:r.memory,suggest:r.suggest,method:r.method,question:r.question,ticket:r.ticket,graph:r.graph,goal:r.goal,hasFile:!!r.assets.length,
  author:r.author||'',captions:r.captions||'',title:r.title,url:r.url||'',remark:r.remark||'',sample:r.sample||'',target:r.target,licence:r.licence,proxyHost:r.proxyHost||''}
}
function tasks({root,store,secrets,readers,samples,transport=request,port,getCourse}){
 let active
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
 function start(p,asset){
  if(p.licence!==true)throw Error('未获许可时请选择「仅收藏」，不会下载或分析。')
  const cfg=store.config(),skill=cfg.skill
  if(p.revision!==cfg.revision)throw Error('设置已变化，请重新核对数据范围。')
  const c=getCourse(p.course)
  if(!c)throw Error('请先选择课程。')
  const brain=space(p.brain,90)
  if(!brain)throw Error('请先将资料存入个人收件箱。')
  const url=p.url?sourceURL(p.url).href:'',remarks=text(p.remark,3500),sample=space(p.sample,18)
  const title=space(p.title,90),originLink=asset&&p.originLink?sourceURL(p.originLink).href:''
  if(!title)throw Error('请填写原件标题。')
  if(sample&&!['video','article','photo'].includes(sample))throw Error('没有此示例。')
  if(!asset&&!url&&!remarks&&!sample&&!p.resume)throw Error('请先选择一份资料。')
  if(p.captions&&p.captions.length>90000)throw Error('字幕文稿上限 9 万字。')
  if(p.model===true&&(!permitsModel(cfg.model)||!Object.values([cfg.model.name,cfg.model.asr,cfg.model.vision]).some(Boolean)))throw Error('模型未配置或当前策略不允许调用。')
  if(p.model===true&&p.approvedBase!==cfg.model.base)throw Error('模型地址已变化，请再次确认。')
  if(p.model===true&&p.sensitive!==false)throw Error('学生个人数据及未公开材料请只在本机整理。')
  const target=p.target==='video'?'video':'article'
  const prev=p.resume?store.job(p.resume):null
  if(p.resume&&(!prev||prev.course!==c.id||prev.brain!==brain))throw Error('找不到对应的整理记录。')
  if(prev?.proxyHost&&p.allowProxy===prev.proxyHost)cfg.proxyHosts=[...new Set([...cfg.proxyHosts,prev.proxyHost])]
  const key=prev?.key||hash(JSON.stringify([c.id,sample||asset?.key||url||remarks,target,asset?.key?remarks:'']))
  const old=prev||store.find(key)
  if(old&&runnable(old))return publicJob(old)
  if(old&&!p.resume&&['ready','manual'].includes(old.status))return {...publicJob(old),duplicate:true}
  if(old&&approved(c,old))throw Error('资料已确认入库，原文和证据已经固定。')
  if(old&&p.resume&&p.ticket!==old.ticket)throw Error('任务已有新版本，请重新打开。')
  // A completed or cancelled job may be retried while its scratch files are still being removed.
  // The FIFO worker runs the next attempt only after cleanup, and retains its new controller.
  if(queue.length>=6)throw Error('已有多份资料在整理中，请稍后再试。')
  const main=old?.assets?.[0]||asset
  const link=old?.url||url
  const data={id:old?.id||randomUUID(),key,intakeAt:old?.intakeAt||new Date().toISOString(),storedAt:old?.storedAt,brain:old?.brain||brain,course:c.id,rev:old?.rev+1||1,ticket:randomUUID(),graph:nodeVersion(c),
   source:old?.source||link||originLink||(sample||old?.sample?'弥帧示例 · '+title:'本机原件 · '+title),title,url:link,sample:old?.sample||sample,target:old?.target||target,
   assets:main?[main]:[],remark:remarks,captions:text(p.captions,90000),author:space(p.author,90),status:'queued',stage:'来源已收录，等待整理',
   model:p.model===true,licence:'本人确认可下载、分析和教师备课',calls:0,skill:skill.name,version:skill.version,question:skill.question,
   goal:space(p.goal,180),notes:[],lines:[],points:[],matched:[],suggest:skill.link}
  store.record(data)
  if(old)store.release(old.assets.slice(1).map(a=>a.key))
  const controller=new AbortController()
  controllers.set(data.id,controller)
  queue.push({r:data,cfg,controller});pump()
  return publicJob(data)
 }
 async function pump(){
  if(active)return
  active=true
  while(queue.length){
   const {r,cfg,controller}=queue.shift(),signal=controller.signal
   const tmp=path.join(root,'tmp-'+r.id)
   try{
    signal.throwIfAborted()
    await fsp.mkdir(tmp,{mode:0o700,recursive:true})
    await processOne(r,cfg,tmp,signal)
   }catch(e){
    if(!signal.aborted){
     r.status='failed'
     if(e.proxyHost)r.proxyHost=e.proxyHost
     r.stage=e?.message&&/^[\u4e00-\u9fffA-Z]{1}/.test(e.message)&&!/^(Command|Error|ENOENT|EACCES|EPERM|TypeError|Invalid|SyntaxError|Cannot)/.test(e.message)&&!/[\\/]|Bearer|sk-|token=/i.test(e.message)?
      space(e.message,140):'未完成提取，请检查来源、文件格式和连接，或补充文字后再试。'
     store.record(r)
    }
   }finally{
    if(controllers.get(r.id)===controller)controllers.delete(r.id)
    await fsp.rm(tmp,{recursive:true,force:true}).catch(()=>{})

   }
  }
  active=false
 }
 async function processOne(r,cfg,tmp,signal){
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
   }else if(r.url){
    progress('下载已授权原件')
    const raw=await fetchAllowed(r.url,{limit:maxBytes,timeout:120000,signal})
    add(raw.data,raw.headers['content-type']||'',new URL(raw.url).pathname,{origin:raw.url,charset:raw.headers['content-type']||''})
   }else add(Buffer.from(r.remark),'text/plain',r.title)
  }
  progress('原件已入库，正在提取内容')
  let main=r.assets[0],body=store.fileOf(main.key),lines=[]
  if(main.kind==='article'){
   const parsed=article(readText(fs.readFileSync(body),main.charset),main.origin||'')
   if(parsed.title&&r.url&&r.title===new URL(r.url).hostname)r.title=parsed.title
   if(r.target==='video'){
    if(!parsed.media.length)throw Error('没有找到可直接下载的视频文件。仅保留来源，请上传获准的原片或粘贴直链。')
    progress('下载网页中获准的视频')
    const raw=await fetchAllowed(parsed.media[0],{limit:maxBytes-main.size,timeout:120000,signal})
    const candidate=add(raw.data,raw.headers['content-type']||'',new URL(raw.url).pathname,{origin:raw.url})
    if(candidate.kind!=='video')throw Error('网页未返回可用的视频文件。')
    r.assets=[candidate,main];main=candidate;body=store.fileOf(main.key)
   }else{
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
  if(main.kind!=='text'&&r.remark)lines.push(...plain(r.remark,'教师补充'))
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
 return {start,cancel,snapshot,pending,review,forget,busy:()=>!!controllers.size,stop(){for(const c of controllers.values())c.abort()}}
}
module.exports={tasks,publicJob,details,nodeVersion,maxBytes}
