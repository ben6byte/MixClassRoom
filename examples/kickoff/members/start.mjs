// Single-machine dress rehearsal. No login simulator may bind a network address.
import http from 'node:http'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {files} from './build.mjs'
import {database,identity,roster} from './fixture.mjs'
import {createMemberWorker} from './worker.mjs'
import model from '../model.js'
import '../workflow.js'

const roles=[['teacher','教师 · 王老师'],['li','学生 · 李晨'],['lin','学生 · 林夏'],['guest','待入班 · 陈佳']]
const ip='127.0.0.1'
function localPage(worker,env,actor) {
  return http.createServer(async(req,res)=>{
    try {
      const host=ip+':'+req.socket.localPort,origin='http://'+host
      if(req.headers.host!==host||!req.url.startsWith('/')||req.url.startsWith('//')||
         (req.headers.origin&&req.headers.origin!==origin)||new URL(req.url,origin).origin!==origin){
        res.writeHead(403);res.end();return
      }
      // The listening socket determines the synthetic actor. Never trust client
      // identity, cookies, forwarded hosts or proxy headers in this adapter.
      const headers=new Headers(identity(actor))
      for(const k of ['origin','content-type','sec-fetch-site'])
        if(req.headers[k])headers.set(k,req.headers[k])
      const parts=[]
      let size=0
      for await(const chunk of req){
        size+=chunk.length
        if(size>262144){res.writeHead(413);res.end();return}
        parts.push(chunk)
      }
      const request=new Request(origin+req.url,{method:req.method,headers,body:size?Buffer.concat(parts):undefined})
      const answer=await worker.fetch(request,env)
      res.writeHead(answer.status,Object.fromEntries(answer.headers))
      res.end(Buffer.from(await answer.arrayBuffer()))
    }catch{if(!res.headersSent)res.writeHead(400);res.end()}
  })
}
export async function start(first=8870) {
  if(!Number.isInteger(first)||first<0||first>65532)throw Error('请指定四个连续可用端口。')
  const assets=await files()
  const base='/examples/kickoff/'
  assets[base+'index.html']=assets[base+'index.html'].replace('</head>','<meta name="trial-local" content="1"></head>')
  for(const file of ['app.js','resources.js'])
    assets[base+file]=assets[base+file].replaceAll('私密联测','本机演练')
  const worker=createMemberWorker(model,assets)
  // These four loopback identities are valid only while this local process runs.
  // Never pass a production roster to the synthetic adapter.
  const env={DB:database(),get MIX_MEMBERS(){return JSON.stringify(roster())}}
  const opened=[],links=[]
  let closed=false
  const stop=async()=>{
    if(closed)return
    closed=true
    await Promise.all(opened.map(s=>new Promise(resolve=>s.close(resolve))))
    env.DB.close()
  }
  try{
    for(const [who,label] of roles){
      const s=localPage(worker,env,who)
      await new Promise((yes,no)=>s.once('error',no).listen(first?first+opened.length:0,ip,yes))
      opened.push(s)
      links.push({who,label,url:'http://'+ip+':'+s.address().port+'/'})
    }
    return {links,stop}
  }catch(e){await stop();throw e}
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  try{
    const run=await start(Number(process.argv[2]??8870))
    console.log('\n弥帧上课 · 本机分角色演练（仅限虚构数据）\n')
    for(const x of run.links)console.log(x.label+'  '+x.url+'#course')
    console.log('\n只在这台电脑打开。不同电脑分别启动会生成独立课堂。请勿公开或转发端口。\n保持终端开启。按 Ctrl+C 停止并清空演练记录。浏览器本地采集项目另存。')
    const finish=()=>run.stop().catch(()=>{process.exitCode=1})
    process.once('SIGINT',finish);process.once('SIGTERM',finish)
  }catch(e){
    console.error(e.code==='EADDRINUSE'?'端口已占用。命令末尾加空格和 0 可自动选择空闲端口。':'未能启用本机演练，请检查 Node.js 版本和本机端口。')
    process.exitCode=1
  }
}
