import worker from './worker/index.js'
import {openStore} from './store.mjs'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {isIP} from 'node:net'
import {createServer} from 'node:http'
process.umask(0o077)
const host = process.env.MIX_HOST
const port = Number(process.env.MIX_PORT||18580)
if (isIP(host)!==4 || !Number.isInteger(port) || port<1024 || port>65535) throw Error('Invalid host or port')
const origin='https://'+host
const secret = readFileSync(join(process.env.CREDENTIALS_DIRECTORY,'pilot.json'),'utf8')
const rooms=JSON.parse(secret)
const actors=globalThis.MixModel.actors
const seen=new Set(), ids=new Set()
if (!Array.isArray(rooms)||!rooms.length||rooms.length>5) throw Error('Invalid invitation config')
for(const room of rooms){
  if (!/^[-a-zA-Z0-9_]{6,45}$/.test(room.id)||ids.has(room.id)||!Number.isSafeInteger(room.expires)||!room.seeds?.teacher) throw Error('Invalid room')
  ids.add(room.id)
  for(const [actor,value] of Object.entries(room.seeds)){
    if(!Object.hasOwn(actors,actor)||actor==='screen'||!/^[0-9a-f]{64}$/.test(value)||seen.has(value)) throw Error('Invalid invitation settings')
    seen.add(value)
  }
}
const storage=openStore(process.env.STATE_DIRECTORY)
const env={DB:storage.binding,MIX_PILOT:secret}
const max=256*1024
function refuse(res,status){
  if(res.headersSent){res.destroy();return}
  res.writeHead(status,{'cache-control':'no-store','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','connection':'close'})
  res.end(JSON.stringify({error:status===413?'本次保存内容过多。':'暂时无法处理，请稍后再试。'}))
}
const server=createServer({maxHeaderSize:16384,requestTimeout:25000,headersTimeout:12000},async(req,res)=>{
  try {
    const path=req.url
    if (req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==host||req.headers['x-forwarded-proto']!=='https'||!isIP(req.headers['x-real-ip']))return refuse(res,403)
    if(!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('#'))return refuse(res,400)
    if(!['GET','HEAD','POST'].includes(req.method))return refuse(res,405)
    const url=new URL(origin+path)
    if(url.origin!==origin) return refuse(res,400)
    if(+req.headers['content-length']>max)return refuse(res,413)
    if(req.headers['content-encoding']) return refuse(res,415)
    const chunks=[]
    let length=0
    for await(const data of req){
      length+=data.length
      if(length>max) return refuse(res,413)
      chunks.push(data)
    }
    if(length&&req.method!=='POST')return refuse(res,400)
    const headers=new Headers()
    for(const key of ['content-type','cookie','origin','sec-fetch-site']){
      if (req.headers[key]!==undefined) headers.set(key,req.headers[key])
    }
    headers.set('CF-Connecting-IP',req.headers['x-real-ip'])
    if(req.method==='POST')headers.set('content-length',String(length))
    const request=new Request(url,{headers,method:req.method,body:length?Buffer.concat(chunks,length):undefined})
    const result=await worker.fetch(request,env)
    const fields=Object.fromEntries(result.headers)
    if(result.headers.has('set-cookie'))fields['set-cookie']=result.headers.getSetCookie()
    const body=Buffer.from(await result.arrayBuffer())
    if(req.method!=='HEAD')fields['content-length']=String(body.length)
    if(result.status>=500) console.error('Application response',result.status)
    res.writeHead(result.status,fields)
    res.end(req.method==='HEAD'?undefined:body)
  } catch(error) {
    console.error('Request failed',error.name)
    refuse(res,500)
  }
})
server.maxRequestsPerSocket=1000
server.keepAliveTimeout=10000
server.listen(port,'127.0.0.1',()=>console.log('Classroom ready on loopback'))
let stopping=false
function stop(){
  if(stopping)return
  stopping=true
  server.close(()=>{storage.close();process.exit(0)})
  setTimeout(()=>server.closeAllConnections(),9000).unref()
}
process.on('SIGTERM',stop)
process.on('SIGINT',stop)
