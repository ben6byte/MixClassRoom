'use strict'
// This local profile has exactly one trusted operator. It is never mounted by the members/pilot servers.
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto')
const {storage}=require('./store.cjs')
const {modelKeys}=require('./model-keys.cjs')
const {modelClient,mcpClient,normalize,credential,permitsModel,requireModelKey,ModelKeyError}=require('./connect.cjs')
const {keyRequired}=require('./providers.js')
const {request}=require('./net.cjs')
const memory=require('./memory.cjs')
const survey=require('./survey.cjs')
const preparation=require('./prepare.cjs')
const {surveyTasks}=require('./survey-tasks.cjs')
const {probe}=require('./connection.cjs')
const {createReaders}=require('./media.cjs')
const {buildSamples}=require('./samples.cjs')
const {demoServer}=require('./lab.cjs')
const {tasks,maxBytes}=require('./tasks.cjs')
const {updateAgent}=require('./actions.cjs')

const M=require('../model.js')
const {ok,need}=M
const base='/examples/kickoff/'
const maxMeta=512*1024
const maxVoice=8*1024*1024
async function body(req,binary,cap=maxBytes){
 const limit=maxMeta+(binary?cap+4:0),chunks=[]
 ok(req.headers['content-type']?.split(';')[0]===(binary?'application/octet-stream':'application/json'),'请求格式有误。')
 ok(!(Number(req.headers['content-length'])>limit),cap===maxVoice?'录音请控制在 8 MB 以内。':'文件超过本机 100 MB 限制。')
 let total=0
 for await(const buf of req){total+=buf.length;ok(total<=limit,'内容超过本机限制。');chunks.push(buf)}
 const bytes=Buffer.concat(chunks)
 if(!binary)return [JSON.parse(bytes.toString())]
 ok(bytes.length>4,'上传的原件为空。')
 const n=bytes.readUInt32BE()
 ok(n>1&&n<=maxMeta&&n+4<bytes.length&&bytes.length-4-n<=cap,'请检查原件和说明的长度。')
 return [JSON.parse(bytes.subarray(4,n+4).toString()),bytes.subarray(n+4)]
}
function localAgent(root,options={}){
 const store=storage(root),readers=options.readers||createReaders(root),token=randomUUID()
 const secrets={model:'',mcp:''},transport=options.transport||request,controls=new Set()
 const keys=modelKeys(root,store,options.keychain,secrets)
 let getState,port,demo,sampleFiles,discovered=[],viewing=false
 const getCourse=id=>getState().courses.find(c=>c.id===id)
 const samples=()=>sampleFiles??=buildSamples(path.join(root,'samples')).catch(e=>{sampleFiles=null;throw e})
 const queue=tasks({root,store,readers,secrets,samples,transport,port:()=>port,getCourse})
 const canUseModel=m=>!!(permitsModel(m)&&(m.name||m.asr||m.vision)&&(!keyRequired(m)||secrets.model))
 const ready=()=>({config:store.config(),capabilities:readers.capabilities,surveyTasks:true,hasModel:!!secrets.model,hasMcp:!!secrets.mcp,
  modelAccess:{...keys.status(),viewer:!!options.viewModelKey},used:store.calls(),canModel:canUseModel(store.config().model),jobs:queue.snapshot()})
 const current=p=>{
  const cfg=store.config()
  ok(cfg.revision===p.revision,'设置已更新，请重新打开后核对。')
  return cfg
 }
 const edits=surveyTasks({getCourse,store,
  checkAccess(p){
   const cfg=current(p),m=cfg.model
   requireModelKey(m,secrets.model)
   ok(canUseModel(m)&&p.address===m.base,'请核对 API 地址、密钥与调用范围。')
   ok(p.model&&[m.name,...m.alternatives||[]].includes(p.model),'请在设置中选择已配置的文字模型。')
   return cfg
  },
  clientFor:(cfg,signal,spend)=>modelClient(cfg.model,secrets.model,{guardPort:port,signal,spend,
   transport:(url,extras)=>transport(url,{...extras,proxyHosts:cfg.proxyHosts})})
 })
 const pinned=id=>getState().courses.some(c=>c.resources.some(f=>f.agent?.jobId===id))
 const settings=(p,cfg)=>{
  const part=p.part
  ok(!queue.busy(),'还有资料在整理中，请等待完成或暂停后再调整。')
  if(part==='model'&&p.token&&!p.data?.base?.trim())throw Error('密钥需要配套 API 根地址。请补充地址后测试连接，当前未保存。')
  if(part==='model'&&p.clear&&p.token)throw Error('请先取消清除密钥，再保存新密钥。')
  const next=normalize(cfg,part,p.data)
  let change
  if(['model','mcp'].includes(part)){
   const key=part==='model'?'base':'url'
   const changed=next[part][key]!==cfg[part][key]
   change=credential(p.token||'')||(changed||p.clear?'':secrets[part])
   if(!next[part][key]||next[part][key]==='local:teaching')change=''
   if(part==='mcp'&&(change!==secrets.mcp||p.clear))next.mcp.allowed=[]
  }
  if(part==='model')keys.save(cfg,next,p,change)
  else store.set('config',next)
  if(change!==undefined)secrets[part]=change
  edits.cancel()
  for(const c of controls)c.abort()
  discovered=[]
  return ready()
 }
 async function remote(op,p,cfg,bytes,res){
  const controller=new AbortController(),signal=controller.signal
  controls.add(controller)
  const cancel=()=>controller.abort()
  res.once('close',cancel)
  if(res.destroyed)cancel()
  const opts={guardPort:port,signal,transport:(url,extras)=>transport(url,{...extras,proxyHosts:cfg.proxyHosts})}
  try{
   ok(p.consented===true,'请先核对即将发送的内容。')
   if(op==='model-probe'){
    // The probe validates the draft address and key together before it spends a call.
    const result=await probe(p,cfg,secrets.model,{...opts,spend:()=>store.spend(cfg.model.daily)})
    signal.throwIfAborted()
    return {...result,used:store.calls()}
   }
   if(op==='prep-suggest'||op==='survey-edit'||op==='survey-voice'){
    const m=cfg.model,voice=op==='survey-voice',native=voice&&(cfg.dictation||'native')==='native'
    ok(getCourse(p.course),'请先进入课程。')
    ok(!voice||p.mode===(cfg.dictation||'native'),'语音设置已更改。')
    if(!native){
     requireModelKey(m,secrets.model)
     ok(canUseModel(m)&&p.address===m.base,'请核对 API 地址、密钥与调用范围。')
     if(new URL(m.base).hostname!=='127.0.0.1')ok(p.approved===true,'外部服务需要本次明确授权。')
    }
    const client=modelClient(m,secrets.model,{...opts,spend:()=>store.spend(m.daily)})
    let result
    if(voice){
     ok(bytes?.length&&bytes.length<=maxVoice&&readers.dictate,'请使用本机教师端提供短录音。')
     ok(native||m.asr&&p.model===m.asr,'请核对语音转写模型。')
     result={text:await readers.dictate(bytes,{lang:m.lang,signal,transcribe:native?undefined:client.transcribe})}
    }else result=op==='prep-suggest'?await preparation.suggest(client,m,p):await survey.edit(client,m,p)
    signal.throwIfAborted()
    return {...result,used:store.calls()}
   }
   if(op==='model-test'){
    requireModelKey(cfg.model,secrets.model)
    ok(canUseModel(cfg.model),'请先选择并保存模型 ID。')
    ok(p.address===cfg.model.base,'模型地址不一致，请刷新。')
    const client=modelClient(cfg.model,secrets.model,{...opts,spend:()=>store.spend(cfg.model.daily)})
    const message=await client.test()
    return {message,used:store.calls()}
   }
   const conf=cfg.mcp
   ok(conf.enabled&&conf.url&&p.address===conf.url,'工具未启用或服务地址有变化。')
   const local=conf.url==='local:teaching'
   if(local&&!demo){
    const s=demoServer()
    await new Promise((resolve,reject)=>{s.once('error',reject);s.listen(0,'127.0.0.1',resolve)})
    if(!demo&&!signal.aborted)demo=s
    else s.close()
   }
   signal.throwIfAborted()
   const url=local?'http://127.0.0.1:'+demo.address().port+'/mcp':conf.url
   const client=mcpClient(url,local?'':secrets.mcp,opts)
   if(op==='mcp-list'){
    const list=await client.discover()
    signal.throwIfAborted()
    current(p);discovered=list
    return {list}
   }
   const tool=conf.allowed.find(x=>x.name===p.name&&x.fingerprint===p.fingerprint)
   ok(tool,'请先在设置中逐项授权只读工具。')
   const text=await client.call(tool,p.args)
   signal.throwIfAborted()
   return {text}
  }finally{res.off('close',cancel);controls.delete(controller)}
 }
 async function viewKey(p,res){
  const cfg=current(p)
  ok(options.viewModelKey&&secrets.model,'请先在本机保存模型密钥。')
  ok(p.consented===true&&p.address===cfg.model.base,'请从已保存的模型配置发起查看。')
  ok(!viewing,'请先关闭本机正在显示的密钥窗口。')
  const controller=new AbortController()
  const cancel=()=>controller.abort()
  viewing=true
  controls.add(controller)
  res.once('close',cancel)
  if(res.destroyed)cancel()
  try{
   await options.viewModelKey(()=>{
    controller.signal.throwIfAborted()
    current(p)
    return secrets.model
   },controller.signal)
   controller.signal.throwIfAborted()
   return {closed:true}
  }catch(e){
   if(e.message==='已取消查看密钥。')throw e
   throw Error('本机未完成身份验证或查看窗口已关闭。未向网页返回密钥。')
  }finally{
   viewing=false
   controls.delete(controller)
   res.off('close',cancel)
  }
 }
 async function api(op,p,bytes,res){
  if(op==='state')return ready()
  if(['survey-prepare','survey-run','survey-find','survey-status','survey-recover','survey-stop','survey-dismiss'].includes(op))return edits.api(op,p)
  if(op==='memory'){
   const c=getCourse(p.course)
   ok(c,'请先进入课程。')
   return memory.summarize(c)
  }
  if(op==='model-view')return viewKey(p,res)
  if(op==='model-restore'){
   const cfg=current(p)
   ok(cfg.model.remembered&&!secrets.model,'请先确认需要恢复的钥匙串配置。')
   await keys.prepare({part:'model'})
   current(p)
   keys.restore()
   return ready()
  }
  if(op==='settings'){
   current(p)
   await keys.prepare(p)
   return settings(p,current(p))
  }
  if(['model-test','model-probe','prep-suggest','survey-edit','survey-voice','mcp-list','mcp-call'].includes(op))return remote(op,p,current(p),bytes,res)
  if(op==='mcp-allow'){
   const cfg=current(p)
   ok(cfg.mcp.enabled&&Array.isArray(p.fingerprints)&&p.fingerprints.length<=20,'请选择最多 20 个已检查的工具。')
   const allowed=discovered.filter(t=>t.ready&&p.fingerprints.includes(t.fingerprint))
   ok(allowed.length===p.fingerprints.length,'工具未完成检查或需要写权限，不能启用。')
   for(const c of controls)c.abort()
   edits.cancel()
   cfg.mcp.allowed=allowed;cfg.revision++;store.set('config',cfg)
   return ready()
  }
  if(op==='upload'||op==='start'){
   current(p)
   if(p.model===true)requireModelKey(store.config().model,secrets.model)
   ok(p.licence===true,'请先确认资料处理权限。')
   if(bytes){
    ok(!p.url&&!p.mediaURL&&!p.sample,'请每次上传一个原件。')
    const file=store.asset(bytes,need(p.type||'application/octet-stream',100),need(p.filename,255))
    try{return queue.start(p,file)}finally{store.release([file.key])}
   }
   return queue.start(p)
  }
  const id=need(p.id,100),r=store.job(id)
  ok(r,'找不到这份资料。')
  if(op==='cancel'){queue.cancel(id);return ready()}
  if(op==='forget'){
   ok(!pinned(id),'这份原件已被知识库引用，请保留出处。')
   ok(p.ticket===r.ticket,'请重新打开再移除。')
   queue.forget(id);return ready()
  }
  if(op==='job')return queue.review(r)
  if(op==='receive'){
   ok(p.ticket===r.ticket&&r.status==='waiting'&&r.course===p.course,'资料有更新，请重新打开。')
   const result=await queue.receive(r)
   if(result?.message)return {waiting:true,message:result.message}
   return queue.review(store.job(id))
  }
  if(op==='content'){
   const a=r.assets[p.index]
   ok(p.ticket===r.ticket&&Number.isSafeInteger(p.index)&&a,'原件有变化，请重新打开。')
   const stream=fs.createReadStream(store.fileOf(a.key))
   res.writeHead(200,{'Content-Type':a.mime,'Content-Length':a.size,'Content-Security-Policy':"default-src 'none'; sandbox",
    'Content-Disposition':'attachment; filename="source.'+a.ext+'"'})
   stream.on('error',()=>res.destroy()).pipe(res)
   return
  }
  throw Error('未找到这项功能。')
 }
 const allowed=(req)=>req.headers.origin==='http://'+req.headers.host&&req.headers['x-mix-agent']===token
 async function route(req,res,pathname,reply){
  port=req.socket.localPort
  const client=[base+'agent/ui.js',base+'agent/review.js',base+'agent/providers.js',base+'agent/settings.js',base+'agent/ui.css'].includes(pathname)
  if(client&&['GET','HEAD'].includes(req.method)){
   const file=await fs.promises.readFile(path.join(__dirname,path.basename(pathname)))
   res.writeHead(200,{'Content-Type':pathname.endsWith('js')?'text/javascript':'text/css','Content-Length':file.length})
   res.end(req.method==='HEAD'?undefined:file);return true
  }
  if(!pathname.startsWith('/agent/'))return false
  if(req.method!=='POST'||!allowed(req)){reply(403,{error:'请从本机教师页进入。'});return true}
  try{
   const op=pathname.slice(7),[p,b]=await body(req,op==='upload'||op==='survey-voice',op==='survey-voice'?maxVoice:maxBytes)
   ok(p?.user==='teacher','请使用本机教师身份。')
   const result=await api(op,p,b,res)
   if(result)reply(200,result)
  }catch(e){
   const message=typeof e.message==='string'&&/^[\u4e00-\u9fff]|^(MCP|API) /u.test(e.message)?e.message.slice(0,200):'操作未完成，请检查输入或稍后重试。'
   if(!res.headersSent)reply(400,{error:message,code:e instanceof ModelKeyError?e.code:undefined})
  }
  return true
 }
 const inject=file=>Buffer.from(file.toString().replace('</head>',()=>'<meta name="mix-agent" content="'+token+'" data-alias="'+M.clean(store.config().alias,14).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;')+'"><link rel="stylesheet" href="./agent/ui.css"></head>')
   .replace('</body>','<script src="./agent/ui.js"></script><script src="./agent/review.js"></script><script src="./agent/providers.js"></script><script src="./agent/settings.js"></script></body>'))
 const change=(state,user,action,p,context)=>{
  const next=typeof action==='string'&&action.startsWith('agent')?updateAgent(state,user,action,p,context,store):M.update(state,user,action,p,context)
  if(user==='teacher'&&['kbAssign','archive'].includes(action)&&Array.isArray(p.nodeIds)){
   const c=next.state.courses.find(x=>x.id===context.course)
   const f=c?.resources.find(x=>x.id===p.id)
   if(f?.agent?.accepted){
    const prior=state.courses.find(x=>x.id===c.id).resources.find(x=>x.id===f.id).nodeIds||[]
    const j=store.job(f.agent.jobId)
    if(j&&(!memory.same(prior,f.nodeIds)||p.reviewMethod||p.reviewNote||p.recheck===true)){
     ok(!p.graph||p.graph===memory.nodeVersion(c),'图谱已变化，请重新审核。')
     f.agent.graph=memory.nodeVersion(c)
     memory.record(c,j,f,prior,p,new Date().toISOString(),'correct',f.agent.segments)
    }
   }
  }
  store.set('room',next.state)
  return next
 }
 function close(){
  edits.close()
  queue.stop()
  for(const c of controls)c.abort()
  demo?.close()
  secrets.model=secrets.mcp=''
  store.close()
 }
 function library(view){
  const c=getCourse(view.course)
  if(c&&view.resources)view.resources=[...queue.pending(c),...view.resources]
 }
 return {route,inject,allowed,change,library,restore:()=>store.get('room'),attach:fn=>{getState=fn;queue.restore()},runId:store.runId,close}
}
module.exports={localAgent}
