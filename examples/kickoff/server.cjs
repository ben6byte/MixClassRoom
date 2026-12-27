'use strict'
// Loopback demonstration only. The caller can choose any demo identity.
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const M=require('./model.js')
require('./workflow.js')
const dir='/examples/kickoff/',art='/docs/ui/lesson-043/src/art.js'
const assets=new Set(['insights.js','insights-ui.js','registrar.js','roster-ui.js','roster.css','studio-core.js','studio-jobs.js','studio-ui.js','studio-room.js','studio-editor.js','teach-assist.js','studio.css','index.html','ui.css','atlas.css','library.css','forms.css','design.css','teacher-nav.css','teacher-nav.js','brain.css','brain-store.js','brain.js','lesson.css','lesson-flow.js','lesson-ui.js','blueprint.js','design-files.js','design-ui.js','questionnaire.js','survey-chat.js','forms-ui.js','library-core.js','library-ui.js','inquiry.js','atlas.js','atlas-standard.js','atlas-assistant.js','atlas-ui.js','app.js','desktop.js','vocational.js','course-flow.js','standard-chat.js','standard-whole.js','standard-fields.js','chat-ui.js','course-ui.js','standard-editor.js','release.js','teacher.js','standards.js','standard-files.js','classroom.js','devices.js','student.js','capture.js','resources.js','editing.js','critique.js','workbench.js','prelesson.js','blocking.js','review.js','operations.js','model.js','workflow.js'])
const mime={'.css':'text/css','.js':'text/javascript','.html':'text/html','.pdf':'application/pdf'}
const existing=new Set(['/prototype/index.html','/examples/student/index.html','/docs/ui/lesson-043/index.html','/docs/ui/lesson-043/review-043.pdf'])
const root=path.resolve(__dirname,'../..')
function server(agent=null,practice=null){
 if(agent&&practice)throw Error('示例班与本机个人数据必须分别启动。')
 const runId=agent?.runId||require('node:crypto').randomUUID()
 let state=agent?.restore()||practice?.create()||M.init({vocational:true,explore:true,lessonSamples:true})
 state.prepSchema=1
 const receipts=new Map()
 agent?.attach(()=>state)
 const service=http.createServer(async function(req,res){
  const port=req.socket.localPort
  const reply=(code,data)=>{
   res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
   res.end(JSON.stringify(data))
  }
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Referrer-Policy','no-referrer')
  const host=req.headers.host
  if(!['localhost:'+port,'127.0.0.1:'+port].includes(host))return reply(403,{error:'仅限本机访问'})
  if(req.headers.origin&&req.headers.origin!=='http://'+host)return reply(403,{error:'请使用同一站点打开'})
  const route=req.url.split('?')[0]
  if(agent){
   try{if(await agent.route(req,res,route,reply))return}
   catch{return reply(500,{error:'本机服务文件不可用。'})}
   if(req.method==='POST'&&!agent.allowed(req))return reply(403,{error:'请从同一台电脑重新进入本机课堂。'})
  }
  if(req.method==='GET'||req.method==='HEAD'){
   if(['/',dir,dir+'index.html'].includes(route)&&!new URL(req.url,'http://'+host).searchParams.has('shared')){
    const u=new URL(req.url,'http://'+host)
    u.searchParams.set('shared','1')
    res.writeHead(302,{Location:dir+'index.html'+u.search});return res.end()
   }
   if(practice&&route==='/phase/progress')return reply(200,practice.progress(state))
   if(practice&&route==='/phase/status.js'){
    const js=await fs.promises.readFile(path.join(__dirname,'agent','phase-status.js')).catch(()=>null)
    if(!js)return reply(404,{error:'联测状态不可用'})
    res.writeHead(200,{'Content-Type':mime['.js'],'Content-Length':js.length})
    return res.end(req.method==='HEAD'?undefined:js)
   }
   if(practice&&route==='/phase'){
    const file=await fs.promises.readFile(path.join(__dirname,'agent','phase-review.html')).catch(()=>null)
    if(!file)return reply(404,{error:'联测说明不可用'})
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':file.length,
     'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"})
    return res.end(req.method==='HEAD'?undefined:file)
   }
   const pathname=route==='/'?dir+'index.html':route.endsWith('/')?route+'index.html':route
   const extension=path.extname(pathname)
   const approved=(pathname.startsWith(dir)&&assets.has(pathname.slice(dir.length)))||pathname===art||existing.has(pathname)||
    (/^\/prototype\/[\w/-]+\.(js|css)$/.test(pathname))
   if(!approved)return reply(404,{error:'预览范围之外'})
   try{
    const filename=path.join(root,pathname)
    if(fs.realpathSync(filename)!==filename)throw Error()
    let file=await fs.promises.readFile(filename)
    if(agent&&pathname===dir+'index.html')file=agent.inject(file)
    res.writeHead(200,{'Content-Type':mime[extension],'Content-Length':file.length})
    return res.end(req.method==='HEAD'?undefined:file)
   }catch{return reply(404,{error:'文件不可用'})}
  }
  if(req.method!=='POST'||!['/local/view','/local/change'].includes(route))return reply(404,{error:'操作不可用'})
  if(req.headers['content-type']?.split(';')[0]!=='application/json')return reply(415,{error:'请使用 JSON'})
  try{
   const chunks=[]
   let length=0
   for await(const chunk of req){
    length+=chunk.length
    if(length>256*1024)return reply(413,{error:'一次保存的内容过多'})
    chunks.push(chunk)
   }
   const {user,context,action,data,requestId}=JSON.parse(Buffer.concat(chunks).toString('utf8'))
   M.ok(context&&typeof context==='object','请选择教学班')
   // Qualify room IDs with this service lifetime. IDs can repeat after restart.
   if(context.runId&&context.runId!==runId)return reply(409,{code:'newRun',error:'本机课堂服务已重启。请重新进入，本轮输入不会自动提交。'})
   if(route==='/local/view'){
    const result=M.stateFor(state,user,context.course,context.classId,context.roomId)
    if(user==='teacher')agent?.library(result)
    return reply(200,{...result,runId})
   }
   const id=M.need(requestId,100)
   const key=JSON.stringify([user,id]),body=JSON.stringify([user,action,data,context])
   if(receipts.has(key)){
    const stored=receipts.get(key)
    if(stored.body!==body)return reply(409,{error:'此操作编号已用于不同内容，请刷新'})
    return reply(200,stored.response)
   }
   if(context.revision!==state.revision&&!(context.runId===runId&&M.answerMerge(action,context,state.revision)))return reply(409,{error:'同一示例已有新版本，请刷新并比较改动'})
   M.ok(data&&typeof data==='object'&&!Array.isArray(data),'请检查输入格式')
   const next=agent?agent.change(state,user,action,data,context):M.update(state,user,action,data,context)
   const response={revision:next.state.revision,result:next.result}
   state=next.state
   receipts.set(key,{body,response})
   if(receipts.size>250)receipts.delete(receipts.keys().next().value)
   return reply(200,response)
  }catch(e){
   if(e instanceof TypeError||e instanceof SyntaxError)return reply(400,{error:'请检查输入或重新选择课次'})
   return reply(400,{error:e.message})
  }
 })
 if(agent)service.once('close',agent.close)
 return service
}
if(require.main===module){
 const port=Number(process.argv[2]||8766)
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('端口范围为 1 至 65535')
 const s=server()
 s.listen(port,'127.0.0.1',()=>console.log('本机联动示例 http://127.0.0.1:'+port+'/  ·  停止服务即清空本轮示例教学记录'))
}
module.exports=server
