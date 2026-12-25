import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {createHash,randomBytes} from 'node:crypto'
import {pilotSource} from './build.mjs'
const code=await pilotSource()
const worker=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
const origin='https://trial.example.invalid'
const sum=s=>createHash('sha256').update(s).digest('hex')
const random=()=>Array.from(randomBytes(20),x=>'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[x%32]).join('')
const prepare=t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const f of ['../0000_trials.sql','0001_access.sql'])db.exec(readFileSync(new URL(f,import.meta.url),'utf8'))
 const DB={prepare(sql){const s=db.prepare(sql);return{bind(...p){return{
  first:async()=>s.get(...p)??null,all:async()=>({results:s.all(...p)}),apply:()=>s.run(...p)}}}},
  batch:async rows=>{db.exec('BEGIN');try{rows.forEach(x=>x.apply());db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}
 const people=['teacher','li','lin','guest','admin'],keys=Object.fromEntries(people.map(n=>[n,random()]))
 const seeds=Object.fromEntries(people.map(n=>[n,sum(keys[n])]))
 const env={DB,MIX_PILOT:JSON.stringify([{id:'test-room',expires:Date.now()+90*60000,seeds}])}
 const fetch=(path,cookie='',data,headers={})=>worker.fetch(new Request(origin+path,{method:data?'POST':'GET',headers:{origin,'content-type':'application/json',cookie,...headers},body:data?JSON.stringify(data):undefined}),env)
 const login=async n=>{
  const r=await fetch('/access/sign-in','',{code:keys[n]||n})
  assert.equal(r.status,200)
  const cookie=r.headers.get('set-cookie')
  for(const k of ['__Host-','Secure','HttpOnly','SameSite=Lax','Path=/'])assert.ok(cookie.includes(k))
  assert.ok(!cookie.includes(keys[n]||n))
  return cookie.split(';')[0]
 }
 const context={course:'c1',classId:'k1',roomId:'',device:'电脑'}
 const view=(cookie,user)=>fetch('/local/view',cookie,{user,context})
 const act=(cookie,user,action,data,revision=0)=>fetch('/local/change',cookie,{user,action,data,context:{...context,revision},requestId:crypto.randomUUID()})
 return {db,env,keys,context,fetch,login,view,act}
}
test('登录前只返回入口，所有客户端和数据接口需要有效会话',async t=>{
 const {keys,fetch}=prepare(t)
 const gate=await fetch('/')
 const html=await gate.text()
 assert.match(html,/专属邀请码/)
 assert.ok(!html.includes('MixModel')&&!html.includes('微电影编导')&&!html.includes(keys.teacher))
 assert.equal(gate.headers.get('cache-control').includes('no-store'),true)
 assert.match(gate.headers.get('content-security-policy'),/nonce-/)
 for(const url of ['/examples/kickoff/model.js','/examples/kickoff/index.html?shared=1&as=teacher','/docs/ui/lesson-043/src/art.js','/members/worker.mjs','/local/view']){
  const r=await fetch(url)
  assert.ok([302,404].includes(r.status))
 }
 for(const url of ['/local/view','/local/change','/access/students']){
  const r=await fetch(url,'',{user:'teacher',action:'list',context:{}})
  assert.equal(r.status,401)
 }
 const r=await fetch('/access/sign-in','',{code:keys.li},{origin:'https://example.org'})
 assert.equal(r.status,403)
})
test('专属码区分师生，独立会话同步；非本人、跨角色、退出会话不可读写',async t=>{
 const {login,view,act,context,fetch,db,keys}=prepare(t)
 const a=await login('teacher'),b=await login('li'),d=await login('teacher')
 assert.notEqual(a,d)
 const route=await fetch('/',a)
 const app=await fetch(route.headers.get('location'),a)
 const html=await app.text()
 assert.ok(html.includes('member-roles')&&html.includes('MixModel')&&!html.includes(keys.teacher)&&!html.includes('src="./app.js"'))
 const init=await (await view(a,'teacher')).json()
 context.runId=init.runId
 assert.equal((await view(b,'teacher')).status,403)
 assert.equal((await view(b,'lin')).status,403)
 assert.equal((await act(b,'li','publish',{targets:['k1']})).status,400)
 assert.equal((await act(a,'teacher','publish',{targets:['k1']})).status,200)
 assert.equal((await (await view(b,'li')).json()).latest.n,1)
 assert.equal((await (await view(d,'teacher')).json()).revision,1)
 assert.equal((await view(a,'screen')).status,200)
 assert.equal((await fetch('/access/logout',a,{})).status,200)
 assert.equal((await view(a,'teacher')).status,401)
 assert.equal((await view(d,'teacher')).status,200)
 assert.ok(db.prepare('SELECT verifier FROM mix_passes').all().every(x=>x.verifier.length===64))
})
test('教师增发、换码与停用立即生效，失效旧码不会重新初始化',async t=>{
 const {login,fetch,keys,view}=prepare(t)
 const a=await login('teacher'),b=await login('li')
 const manage=(cookie,action,actor,generation)=>fetch('/access/students',cookie,{action,actor,generation,confirm:true})
 assert.equal((await manage(b,'issue','lin',0)).status,403)
 assert.equal((await manage(a,'issue','teacher',1)).status,400)
 const list=await (await manage(a,'list')).json()
 assert.equal(list.accounts.length,20)
 assert.equal(list.accounts.find(x=>x.actor==='li').active,true)
 const next=await (await manage(a,'issue','li',1)).json()
 assert.equal((await view(b,'li')).status,401)
 assert.equal((await fetch('/access/sign-in','',{code:keys.li})).status,401)
 const c=await login(next.code)
 assert.equal((await manage(a,'revoke','li',1)).status,409)
 assert.equal((await manage(a,'revoke','li',2)).status,200)
 assert.equal((await view(c,'li')).status,401)
 assert.equal((await fetch('/access/sign-in','',{code:next.code})).status,401)
 const seat=await (await manage(a,'issue','p20',0)).json()
 const extra=await login(seat.code)
 assert.equal((await (await view(extra,'p20')).json()).member,false)
 assert.equal((await manage(a,'revoke','lin',0)).status,200)
 assert.equal((await fetch('/access/sign-in','',{code:keys.lin})).status,401)
})
test('登录限流、过期令牌和过期联测场次均关闭访问',async t=>{
 const {env,login,view,fetch,db}=prepare(t)
 const a=await login('teacher'),b=await login('li')
 db.exec("UPDATE mix_sessions SET expires=0 WHERE actor='li'")
 assert.equal((await view(b,'li')).status,401)
 for(let i=0;i<12;i++)assert.equal((await fetch('/access/sign-in','',{code:'invalid'})).status,401)
 assert.equal((await fetch('/access/sign-in','',{code:'invalid'})).status,429)
 env.MIX_PILOT='[]'
 assert.equal((await view(a,'teacher')).status,401)
})

test('并发交卷只按本人版本核对；重试不重复写，暂停和同账号冲突仍受保护',async t=>{
 const {login,act,view,context,fetch}=prepare(t)
 const a=await login('teacher'),b=await login('li'),c=await login('lin')
 const read=async(cookie,user)=>(await view(cookie,user)).json()
 context.runId=(await read(a,'teacher')).runId
 const plan={title:'多端问卷',items:[{id:'q1',title:'练习感受',type:'short',limit:100,required:true}],allowEdit:true}
 const saved=await (await act(a,'teacher','form.save',{plan})).json()
 assert.ok(saved.result,saved.error)
 const form=saved.result.formId
 const launch=await act(a,'teacher','form.launch',{id:form,rev:1,confirm:true,targets:['k1']},1)
 const id=(await launch.json()).result.campaignId
 const body=(user,msg)=>({user,context:{...context,revision:2},action:'form.answer',requestId:crypto.randomUUID(),
  data:{id,rev:0,partialRev:0,values:{q1:msg}}})
 const p=body('li','未来的镜头一'),q=body('lin','未来的镜头二')
 const send=(cookie,p)=>fetch('/local/change',cookie,p)
 const responses=await Promise.all([send(b,p),send(c,q)])
 assert.deepEqual(responses.map(x=>x.status),[200,200])
 assert.deepEqual(await (await send(b,p)).json(),await responses[0].json())
 assert.equal((await send(b,body('li','不应覆盖'))).status,400)
 const snapshot=await read(a,'teacher')
 assert.equal(snapshot.revision,4)
 const g=snapshot.campaigns[0].groups.k1
 assert.equal(g.answers.li.values.q1,'未来的镜头一')
 assert.equal(g.answers.lin.values.q1,'未来的镜头二')
 assert.equal((await act(a,'teacher','form.manage',{id,rev:1,confirm:true,op:'pause'},3)).status,409)
 assert.equal((await act(a,'teacher','form.manage',{id,rev:1,confirm:true,op:'pause'},4)).status,200)
 const late=body('li','已暂停')
 late.data.rev=1
 assert.equal((await send(b,late)).status,400)
 assert.equal((await read(a,'teacher')).revision,5)
})
