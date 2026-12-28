'use strict'
// No browser cookies, ambient credentials, forwarded proxy headers or executable page content.
// Validate all DNS answers, then bind the connection to the validated address (including redirects).
const http=require('node:http'),https=require('node:https')
const dns=require('node:dns').promises
const {BlockList,isIP}=require('node:net')
const {urlOf,channelId}=require('../brain-store.js')
const deny=new BlockList()
for(const range of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12',
 '192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3',
 '2001::/23','2001:db8::/32','2002::/16','3fff::/20']){
 const [addr,size]=range.split('/')
 deny.addSubnet(addr,+size,isIP(addr)===6?'ipv6':'ipv4')
}
const validIP=addr=>isIP(addr)===4?!deny.check(addr,'ipv4'):isIP(addr)===6&&/^[23]/i.test(addr)&&!deny.check(addr,'ipv6')
function serviceURL(raw){
 let u
 try{u=new URL(String(raw).trim())}catch{throw Error('请填写完整的服务地址。')}
 if(u.username||u.password||u.search||u.hash||u.href.length>400)throw Error('服务地址不能包含账号、口令、查询参数或锚点。')
 const local=u.hostname==='127.0.0.1'
 if(local&&u.protocol==='http:'&&+u.port>=1024)return u
 if(u.protocol!=='https:'||u.port||!/^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/i.test(u.hostname)||/\.(local|internal|lan|test|invalid|localhost|home)$/i.test(u.hostname))
  throw Error('服务仅支持公网 HTTPS 或本机 http://127.0.0.1:端口，端口须大于 1023。')
 return u
}
function sourceURL(raw){
 const safe=urlOf(raw)
 if(!safe)throw Error('请提供允许下载的公开 HTTPS 原文链接。')
 const u=new URL(safe)
 if([...u.searchParams.keys()].some(x=>/token|secret|session|cookie|password|credential|auth|signatur|api[-_]?key|security-token/i.test(x)))throw Error('请移除临时签名或登录参数。')
 u.hash=''
 return u
}
function approvedAddress(addr,name,proxyHosts=[]){
 // A trusted local proxy can issue benchmarking IPs for a host explicitly opted into.
 // Still pin DNS, use HTTPS with that hostname for SNI + verification, never allow private IPs.
 return validIP(addr)||(isIP(addr)===4&&/^198\.(18|19)\./.test(addr)&&proxyHosts.includes(name))
}
async function resolveHost(name,signal,proxyHosts){
 const records=await Promise.race([dns.lookup(name,{all:true,verbatim:false}),new Promise((_,reject)=>{
  signal.addEventListener('abort',()=>reject(Error('解析来源超时。')),{once:true})
 })])
 if(!records.length||records.some(a=>!approvedAddress(a.address,name,proxyHosts))){
  if(records.length&&records.every(a=>approvedAddress(a.address,name,[name])))throw Object.assign(safeError('域名被映射到网络代理保留地址。'),{proxyHost:name})
  throw Error('来源地址不在允许访问的公网范围。')
 }
 return records.find(x=>x.family===4)||records[0]
}
function safeError(s){const e=new Error(s);e.public=true;return e}
async function request(raw,opts={}){
 const {service=false,method='GET',body,limit=2*1024*1024,headers={},timeout=24000,signal,guardPort,onHead,readEvent}=opts
 const deadline=AbortSignal.timeout(timeout)
 const combined=signal?AbortSignal.any([signal,deadline]):deadline
 let u=service?serviceURL(raw):sourceURL(raw)
 for(let count=0;count<4;count++){
  combined.throwIfAborted()
  // A Channels preview is a share reference. Only accept its separate local media.
  if(!service&&(channelId(u.href)||u.hostname==='channels.weixin.qq.com'))throw safeError('视频号分享页没有提供公开原片，请接收已授权的视频文件。')
  const local=service&&u.hostname==='127.0.0.1'
  if(local&&Number(u.port)===guardPort)throw Error('请填写模型或工具服务的端口，不能使用本应用的端口。')
  let dest
  try{dest=local?{address:u.hostname,family:4}:await resolveHost(u.hostname,combined,opts.proxyHosts)}
  catch(e){if(e.proxyHost)throw e;throw safeError('无法确认公网地址。请检查网络，不能访问私网或保留地址。')}
  try{
   const response=await new Promise((resolve,reject)=>{
    const transport=u.protocol==='https:'?https:http
    const r=transport.request(u,{method,signal:combined,agent:false,family:dest.family,autoSelectFamily:false,
     ...(!local?{servername:u.hostname,rejectUnauthorized:true}:{}),
     lookup:(_h,_o,cb)=>cb(null,dest.address,dest.family),
     headers:{'user-agent':'MixClassRoom-Local/1.0','accept-encoding':'identity',...headers,
      ...(body?{'content-length':Buffer.byteLength(body)}:{})}},resolve)
    r.on('error',reject)
    r.end(body)
   })
   const code=response.statusCode,h=response.headers
   if(!service&&[301,302,303,307,308].includes(code)&&h.location){
    response.destroy()
    u=sourceURL(new URL(h.location,u).href)
    continue
   }
   if(code<200||code>299){
    response.destroy()
    throw Object.assign(safeError((service?'服务':'来源')+'返回 HTTP '+code+([401,403].includes(code)?'，请核对授权。':'，请检查地址和可用性。')),{httpStatus:code})
   }
   if(Number(h['content-length'])>limit){response.destroy();throw safeError('文件超过本次大小限制，已停止读取。')}
   if(h['content-encoding']&&h['content-encoding']!=='identity'){response.destroy();throw safeError('不接受压缩传输，请换用原件或直接上传。')}
   onHead?.(h)
   let length=0,pending=''
   const chunks=[],sse=readEvent&&/^text\/event-stream\b/i.test(h['content-type'])
   const decoder=new TextDecoder()
   for await(const chunk of response){
    length+=chunk.length
    if(length>limit)throw safeError('文件超过本次大小限制，已停止读取。')
    if(sse){
     pending+=decoder.decode(chunk,{stream:true})
     const events=pending.split(/\r?\n\r?\n/);pending=events.pop()
     for(const event of events){
      const data=event.split(/\r?\n/).filter(t=>t.startsWith('data:')).map(t=>t.slice(5).trimStart()).join('\n')
      if(data&&readEvent(data))return {data:Buffer.from(data),headers:h,url:u.href}
     }
    }else chunks.push(chunk)
   }
   if(sse)throw safeError('MCP 事件流结束，未返回对应结果。')
   return {data:Buffer.concat(chunks),headers:h,url:u.href,httpStatus:code}
  }catch(e){
   if(e.public)throw e
   if(signal?.aborted)throw safeError('操作已取消。')
   throw safeError(deadline.aborted?'连接超时，请稍后重试。':'连接失败，请检查地址、服务、证书或网络。')
  }
 }
 throw safeError('链接跳转次数过多，请直接提供原文或源文件。')
}
module.exports={request,sourceURL,serviceURL,validIP,approvedAddress,safeError}
