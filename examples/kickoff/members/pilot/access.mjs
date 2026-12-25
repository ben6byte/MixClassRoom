// The only public document is the invitation form. Everything else, including
// the application bundle and views, is authorized on each server request.
import {api as classroom} from '../worker.mjs'

const utf8=new TextEncoder()
const browserCookie='__Host-mc_pilot'
const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const cryptoBytes=n=>crypto.getRandomValues(new Uint8Array(n))
const toHex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('')
const fingerprint=async s=>toHex(new Uint8Array(await crypto.subtle.digest('SHA-256',utf8.encode(s))))
const pass=()=>Array.from(cryptoBytes(20),n=>alphabet[n%32]).join('')
const normalize=s=>typeof s==='string'?s.toUpperCase().replace(/[\s-]/g,''):''
const dbOne=(db,query,...args)=>db.prepare(query).bind(...args).first()
const entryPath='/examples/kickoff/index.html'
const redirect=location=>serve('',302,'text/plain',{Location:location})
const policy={
 'Cache-Control':'private, no-store, max-age=0',
 'X-Robots-Tag':'noindex, nofollow, noarchive, nosnippet',
 'X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
 'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
 'Permissions-Policy':'camera=(self), microphone=(self), geolocation=(), payment=()'
}
function serve(text,status=200,type='text/html',extra={}){
 return new Response(text,{status,headers:{...policy,'Content-Type':type+'; charset=utf-8',...extra}})
}
const sendJson=(data,status=200,extra={})=>serve(JSON.stringify(data),status,'application/json',extra)
const reject=(status,error)=>sendJson({error},status)
const uaCookie=(token,life)=>browserCookie+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+life
const noAuth=()=>sendJson({error:'登录已失效，请重新输入邀请码。',code:'denied'},401)
const devNonce=()=>toHex(cryptoBytes(16))
function render(html,head=false,publicPage=false){
 const nonce=devNonce()
 const csp="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'; connect-src 'self' blob:; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'"
 return serve(head?null:html.replaceAll('%%NONCE%%',nonce),200,'text/html',{'Content-Security-Policy':csp,...(publicPage?{'Permissions-Policy':'microphone=(), camera=(), geolocation=()'}:{})})
}
function spaces(env,now,model){
 let records
 try {records=JSON.parse(env.MIX_PILOT)}catch{return []}
 if(!Array.isArray(records)||records.length>5)return []
 const ids=new Set(),seen=new Set()
 for(const row of records){
  if(!row||!Number.isSafeInteger(row.expires)||!/^[-a-zA-Z0-9_]{6,45}$/.test(row.id)||ids.has(row.id)||!row.seeds?.teacher)return []
  ids.add(row.id)
  for(const [a,h] of Object.entries(row.seeds)){
   if(!Object.hasOwn(model.actors,a)||a==='screen'||!/^[a-f0-9]{64}$/.test(h)||seen.has(h))return []
   seen.add(h)
  }
 }
 return records.filter(x=>x.expires>now)
}
async function payload(request){
 if(Number(request.headers.get('content-length'))>2048)return
 const rd=request.body?.getReader()
 if(!rd)return
 let msg='',length=0
 const dec=new TextDecoder('utf-8',{fatal:true})
 try{
  while(true){
   const {done,value}=await rd.read()
   if(done)break
   length+=value.length
   if(length>2048){await rd.cancel();return}
   msg+=dec.decode(value,{stream:true})
  }
  const x=JSON.parse(msg+dec.decode())
  if(x&&typeof x==='object'&&!Array.isArray(x))return x
 }catch{return}
}
async function current(req,db,available,now,model){
 const token=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(browserCookie+'='))?.slice(browserCookie.length+1)
 if(!token||!/^[a-f0-9]{64}$/.test(token))return null
 const id=await fingerprint(token)
 const seat=await dbOne(db,'SELECT s.space, s.actor, s.expires FROM mix_sessions s JOIN mix_passes p ON p.space=s.space AND p.actor=s.actor AND p.generation=s.generation WHERE s.session_id=? AND p.verifier IS NOT NULL AND s.expires>?',id,now)
 if(!seat)return null
 const room=available.find(x=>x.id===seat.space)
 const actor=seat.actor
 if(!room||!Object.hasOwn(model.actors,actor)||actor==='screen')return null
 return {id,room,actor,roles:actor==='teacher'?[actor,'screen']:[actor],trial:room.id,subject:await fingerprint('seat:'+room.id+':'+actor)}
}
async function signIn(req,db,available,now,model){
 if(!available.length)return reject(503,'本轮试用暂未开放或已到期，请联系组织者。')
 const identifier=req.headers.get('CF-Connecting-IP')||'gateway'
 const bucket=await fingerprint('login:'+identifier+':'+Math.floor(now/60000))
 const count=await dbOne(db,'SELECT attempts FROM mix_throttle WHERE bucket=?',bucket)
 if(count?.attempts>=12)return sendJson({error:'尝试次数过多，请稍后再试。'},429,{'Retry-After':'60'})
 const form=await payload(req)
 const code=normalize(form?.code)
 let seat
 if(code.length===20&&[...code].every(x=>alphabet.includes(x))){
  const h=await fingerprint(code)
  // Pre-provisioned invitations exist only as verifiers in the runtime secret.
  // A revoked or replaced invitation always has a row, so cannot be reseeded.
  for(const space of available){
   const a=Object.keys(space.seeds).find(x=>space.seeds[x]===h)
   if(a)await dbOne(db,'INSERT OR IGNORE INTO mix_passes(space,actor,verifier,generation,refreshed) VALUES(?,?,?,1,?) RETURNING generation',space.id,a,h,now)
  }
  seat=await dbOne(db,'SELECT space,actor,generation FROM mix_passes WHERE verifier=?',h)
 }
 const room=available.find(x=>x.id===seat?.space)
 if(!room||!Object.hasOwn(model.actors,seat.actor)||seat.actor==='screen'){
  await dbOne(db,'INSERT INTO mix_throttle(bucket,attempts,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 RETURNING attempts',bucket,now+120000)
  return reject(401,'邀请码不正确、已失效或已到期。请核对后重试。')
 }
 const token=toHex(cryptoBytes(32)),id=await fingerprint(token)
 const ttl=Math.min(form.remember===true?7*86400:12*3600,Math.ceil((room.expires-now)/1000))
 await db.batch([
  db.prepare('DELETE FROM mix_sessions WHERE expires<=?').bind(now),
  db.prepare('DELETE FROM mix_throttle WHERE expires<=?').bind(now),
  db.prepare('INSERT INTO mix_sessions(session_id,space,actor,generation,expires) VALUES(?,?,?,?,?)').bind(id,room.id,seat.actor,seat.generation,now+ttl*1000)
 ])
 return sendJson({ok:true},200,{'Set-Cookie':uaCookie(token,ttl)})
}
async function manage(req,db,seat,model,now){
 if(seat.actor!=='teacher')return reject(403,'仅任课教师可以管理学生邀请码。')
 const form=await payload(req)
 if(!form)return reject(400,'请核对操作。')
 if(form.action==='list'){
  const rows=await db.prepare('SELECT actor, generation, refreshed, verifier IS NOT NULL AS active FROM mix_passes WHERE space=?').bind(seat.trial).all()
  return sendJson({expires:seat.room.expires,accounts:model.students.map(actor=>{
   const x=rows.results.find(y=>y.actor===actor)
   return {actor,generation:x?.generation||0,active:x?!!x.active:!!seat.room.seeds[actor],refreshed:x?.refreshed||null}
  })})
 }
 const actor=form.actor
 if(!model.students.includes(actor)||!['issue','revoke'].includes(form.action)||form.confirm!==true||!Number.isSafeInteger(form.generation)||form.generation<0)return reject(400,'请先选择学生并确认操作。')
 const code=form.action==='issue'?pass():null
 const verifier=code?await fingerprint(code):null
 const changed=form.generation===0?
  await dbOne(db,'INSERT OR IGNORE INTO mix_passes(space,actor,verifier,generation,refreshed) VALUES(?,?,?,1,?) RETURNING generation',seat.trial,actor,verifier,now):
  await dbOne(db,'UPDATE mix_passes SET generation=generation+1,verifier=?,refreshed=? WHERE space=? AND actor=? AND generation=? RETURNING generation',verifier,now,seat.trial,actor,form.generation)
 if(!changed)return reject(409,'账号状态已变化。请重新打开邀请码管理。')
 return sendJson({actor,active:!!code,code:code?.match(/.{5}/g).join('-'),expires:seat.room.expires})
}
export function makePilot(model,loginPage,appPage){
 return {async fetch(req,env){
  try{
   const u=new URL(req.url),path=u.pathname,head=req.method==='HEAD',read=head||req.method==='GET'
   const now=Date.now(),db=env.DB,available=spaces(env,now,model)
   if(read&&path==='/robots.txt')return serve(head?null:'User-agent: *\nDisallow: /\n',200,'text/plain')
   if(!read){
    if(req.method!=='POST')return reject(405,'该操作不可用。')
    if(req.headers.get('origin')!==u.origin||!['same-origin',null].includes(req.headers.get('sec-fetch-site')))return reject(403,'请从本站操作。')
    if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return reject(415,'请使用本站表单。')
    if(path==='/access/sign-in')return await signIn(req,db,available,now,model)
   }
   const seat=await current(req,db,available,now,model)
   if(read){
    if(path!=='/'&&path!==entryPath&&path!=='/login')return serve('',404,'text/plain')
    if(!seat)return path==='/'||path==='/login'?render(loginPage,head,true):redirect('/')
    if(path!==entryPath)return redirect(entryPath+'?shared=1&as='+seat.actor+'#home')
    const actor=u.searchParams.get('as')
    if(!seat.roles.includes(actor))return redirect('/')
    const meta='<meta name="member-roles" content="'+seat.roles.join(',')+'"><meta name="trial-until" content="'+seat.room.expires+'">'
    return render(appPage.replace('<!--member-access-->',meta),head)
   }
   if(path==='/access/logout'){
    if(seat)await dbOne(db,'DELETE FROM mix_sessions WHERE session_id=? RETURNING session_id',seat.id)
    return sendJson({ok:true},200,{'Set-Cookie':uaCookie('',0)})
   }
   if(!seat)return noAuth()
   if(path==='/access/students')return await manage(req,db,seat,model,now)
   if(['/local/view','/local/change'].includes(path)){
    const result=await classroom(req,db,seat,model,path==='/local/view')
    const headers=new Headers(result.headers)
    for(const [k,v] of Object.entries(policy))headers.set(k,v)
    return new Response(result.body,{status:result.status,headers})
   }
   return reject(404,'没有这个操作。')
  }catch{
   return reject(503,'在线服务暂时不可用，请稍后重试。')
  }
 }}
}
