// This handler must be behind the private Sites identity gateway. Never forward
// client-supplied identity headers from a generic public reverse proxy.
const entry = '/examples/kickoff/'
const enc = new TextEncoder()
const noStore = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' data: blob:; connect-src 'self' blob:"
}
const response = (body,status=200,type='application/json',extra={}) =>
  new Response(body,{status,headers:{...noStore,'Content-Type':type+'; charset=utf-8',...extra}})
const json = (value,status=200) => response(JSON.stringify(value),status)
const fail = (error,status,code) => json({error,code},status)
const record = x => !!x && typeof x==='object' && !Array.isArray(x)
async function digest(value) {
  const hash=await crypto.subtle.digest('SHA-256',enc.encode(value))
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
}
const actors = ['teacher','li','lin','guest']
// The operator verifies the GitHub login and the email mapping before a grant.
// The list is an encrypted runtime setting, never a file shipped to a browser.
async function membership(headers,settings) {
  const id=headers.get('oai-authenticated-user-id')?.trim()
  const email=headers.get('oai-authenticated-user-email')?.trim().toLowerCase()
  if(!id||!email||!settings)return
  let conf
  try { conf=JSON.parse(settings) } catch { return }
  if(!record(conf)||typeof conf.trial!=='string'||!/^[-a-zA-Z0-9_]{4,64}$/.test(conf.trial))return
  const {members}=conf
  if(!Array.isArray(members)||!members.length||members.length>actors.length)return
  const seen=new Set(),assigned=new Set()
  let seat
  for(const m of members) {
    if(!record(m)||typeof m.email!=='string'||!actors.includes(m.actor))return
    const address=m.email.trim().toLowerCase()
    if(!address||seen.has(address)||assigned.has(m.actor))return
    seen.add(address); assigned.add(m.actor)
    if(address===email)seat=m
  }
  if(!seat||!assigned.has('teacher'))return
  const solo=conf.solo===true && members.length===1 && seat.actor==='teacher'
  if(conf.solo===true&&!solo)return
  // A shared session is deliberately time-limited. Its roster must be checked
  // again in the repository before renewal. Solo and group data never overlap.
  if(!solo) {
    const start=Date.parse(conf.checkedAt),end=Date.parse(conf.until),now=Date.now()
    if(!(start<=now&&now<end&&end-start<=24*3600*1000))return
  }
  const trial=conf.trial+(solo?'-solo':'-group')
  const roles=solo?[...actors,'screen']:seat.actor==='teacher'?['teacher','screen']:[seat.actor]
  return {roles,trial,actor:seat.actor,subject:await digest(JSON.stringify([trial,id]))}
}
function denyPage() {
  return response('<!doctype html><html lang="zh-Hans"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>弥帧上课 · 仅限受邀成员</title><main style="font:17px/1.8 system-ui;max-width:36em;margin:12vh auto;padding:24px"><h1>仅限受邀仓库成员</h1><p>当前账号没有这个试用角色，或本次联测已结束。请用收到邀请的账号登录，或请组织者核对 GitHub 成员身份和试用角色。</p><p><a href="/">返回我的试用入口</a></p></main></html>',403,'text/html')
}
async function readTrial(db,seat,model) {
  const {trial,actor,subject}=seat
  const find=()=>db.prepare('SELECT t.run_id, t.revision, t.snapshot, t.receipts, b.subject FROM trials t LEFT JOIN trial_seats b ON t.id=b.trial AND b.actor=? WHERE t.id=?').bind(actor,trial).first()
  let saved=await find()
  if(!saved?.subject) {
    // Serialize first visits. A freshly reused email cannot silently inherit
    // another signed-in subject's seat, even on a concurrent first request.
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO trials(id,run_id,revision,snapshot,receipts) VALUES(?,?,0,?,?)').bind(trial,crypto.randomUUID(),JSON.stringify(model.init({vocational:true,explore:true})),'[]'),
      db.prepare('INSERT OR IGNORE INTO trial_seats(trial,actor,subject) VALUES(?,?,?)').bind(trial,actor,subject)
    ])
    saved=await find()
  }
  return saved?.subject===subject?saved:null
}
async function readPacket(req) {
  const max=256*1024,reader=req.body?.getReader()
  if(!reader)return null
  const dec=new TextDecoder('utf-8',{fatal:true})
  let n=0,s=''
  for(;;) {
    const {done,value}=await reader.read()
    if(done)break
    n+=value.byteLength
    if(n>max){await reader.cancel();return false}
    s+=dec.decode(value,{stream:true})
  }
  return JSON.parse(s+dec.decode())
}
function replay(log,user,id,fingerprint) {
  const row=log.find(r=>r.user===user&&r.id===id)
  if(row)return row.fingerprint===fingerprint?json(row.receipt):fail('操作编号已用于其他内容，请刷新核对。',409)
}
function conflict() { return fail('课堂已更新，请刷新并核对当前内容。',409) }
export async function api(req,db,seat,model,view) {
  const u=new URL(req.url)
  if(req.headers.get('origin')!==u.origin||!['same-origin',null].includes(req.headers.get('sec-fetch-site')))
    return fail('请从试用站本身发起操作。',403)
  if(req.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return fail('请使用 JSON。',415)
  let body
  try {body=await readPacket(req)} catch {return fail('请检查请求格式。',400)}
  if(body===false)return fail('本次保存内容过多。',413)
  if(!record(body)||!record(body.context))return fail('请选择课程和班级。',400)
  const {user,context,action,data,requestId}=body
  if(!seat.roles.includes(user)||(!view&&user==='screen'))return fail('该账号未获此角色权限。',403,'denied')
  let saved=await readTrial(db,seat,model)
  if(!saved)return fail('试用身份已变化，请重新核对。',403,'denied')
  const runId=saved.run_id
  if((!view||context.runId)&&context.runId!==runId)
    return fail('本轮联测已结束，请重新进入。本次输入未提交。',409,'newRun')
  let state=JSON.parse(saved.snapshot)
  if(view) {
    try {
      return json({...model.stateFor(state,user,context.course,context.classId,context.roomId),runId})
    } catch { return fail('请重新核对课程、教学班和课堂。',400) }
  }
  if(typeof requestId!=='string'||!/^[-A-Za-z0-9_]{1,100}$/.test(requestId)||!record(data)||typeof action!=='string')
    return fail('请检查提交内容。',400)
  const fingerprint=await digest(JSON.stringify([context,action,data]))
  const individual=model.answerMerge?.(action,context,saved.revision)
  // Retry a lost compare-and-swap only for independent student answers.
  // Preserve request identity and always reauthorize against the winning state.
  for(let attempt=0;attempt<6;attempt++){
    const journal=JSON.parse(saved.receipts)
    const previous=replay(journal,user,requestId,fingerprint)
    if(previous)return previous
    if(context.revision!==saved.revision&&!individual)return conflict()
    let next
    try {next=model.update(state,user,action,data,context)}
    catch(e) {return fail(e?.constructor===Error?e.message:'请检查输入和操作权限。',400)}
    const snapshot=JSON.stringify(next.state)
    const receipt={revision:next.state.revision,result:next.result}
    journal.push({user,id:requestId,fingerprint,receipt})
    const receipts=JSON.stringify(journal.slice(-100))
    if(enc.encode(snapshot).byteLength+enc.encode(receipts).byteLength>1500000)
      return fail('本轮演练容量已满，请保留输入并联系组织者。',413)
    const applied=await db.prepare('UPDATE trials SET revision=?, snapshot=?, receipts=? WHERE id=? AND run_id=? AND revision=? RETURNING revision')
      .bind(receipt.revision,snapshot,receipts,seat.trial,runId,saved.revision).first()
    if(applied)return json(receipt)
    const current=await readTrial(db,seat,model)
    if(!current||current.run_id!==runId)return fail('联测已更换，请重新进入。',409,'newRun')
    const done=replay(JSON.parse(current.receipts),user,requestId,fingerprint)
    if(done||!individual)return done||conflict()
    saved=current
    state=JSON.parse(saved.snapshot)
  }
  return conflict()
}
export function createMemberWorker(model,assets) {
  return {async fetch(req,env) {
    try {
      const url=new URL(req.url),path=url.pathname,read=req.method==='GET'||req.method==='HEAD'
      const seat=await membership(req.headers,env.MIX_MEMBERS)
      if(!seat)return read?denyPage():fail('请联系组织者核对联测资格。',403,'denied')
      if(!read) {
        if(req.method==='POST'&&(path==='/local/view'||path==='/local/change'))
          return await api(req,env.DB,seat,model,path==='/local/view')
        return fail('操作不可用。',404)
      }
      let filename=path,source
      if(path==='/'||path===entry||path===entry+'index.html') {
        const actor=url.searchParams.get('as')||seat.actor
        if(!seat.roles.includes(actor))return denyPage()
        if(path!==entry+'index.html'||url.searchParams.get('shared')!=='1'||url.searchParams.get('as')!==actor) {
          url.searchParams.set('shared','1');url.searchParams.set('as',actor)
          return response(null,302,'text/plain',{Location:entry+'index.html'+url.search})
        }
        source=assets[path].replace('<!--member-access-->','<meta name="member-roles" content="'+seat.roles.join(',')+'">')
      } else if(Object.hasOwn(assets,path))source=assets[path]
      else return fail('联测不提供此文件。',404)
      const type=filename.endsWith('.html')?'text/html':filename.endsWith('.css')?'text/css':'text/javascript'
      return response(req.method==='HEAD'?null:source,200,type)
    } catch {
      // Never send database errors, identity headers, or the state to the browser.
      return fail('联测暂不可用，请稍后核对保存状态。',503)
    }
  }}
}
