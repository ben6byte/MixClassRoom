import test from 'node:test'
import assert from 'node:assert/strict'
import {database,identity,roster} from './fixture.mjs'
import {bundle} from './build.mjs'
const code=await bundle()
const worker=(await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))).default
const origin='https://trial.example.invalid',entry='/examples/kickoff/index.html?shared=1&as='
const make=(t,config=roster())=>{
 const DB=database(),env={DB,MIX_MEMBERS:JSON.stringify(config)}
 t.after(()=>DB.close())
 const get=(actor,path='/',headers={})=>worker.fetch(new Request(origin+path,{headers:{...identity(actor),...headers}}),env)
 const context={course:'c1',classId:'k1',device:'电脑',roomId:''}
 const post=(actor,path,body,headers={})=>worker.fetch(new Request(origin+'/local/'+path,{method:'POST',
   headers:{origin,'content-type':'application/json',...identity(actor),...headers},body:JSON.stringify(body)}),env)
 const view=async(actor,user=actor,patch={})=>{
   const result=await post(actor,'view',{user,context:{...context,...patch}})
   assert.equal(result.status,200)
   return result.json()
 }
 const change=(who,revision,action,data={},id='req-'+revision,patch={},user=who)=>
   post(who,'change',{context:{...context,revision,...patch},action,user,data,requestId:id})
 const begin=async()=>{context.runId=(await view('teacher')).runId}
 return {get,post,change,context,view,begin,env}
}
test('无身份、未获邀和缺少成员清单时不提供页面、资源或课堂数据',async t=>{
 const {get,post,env}=make(t)
 for(const actor of ['', 'not-in-list']){
  for(const path of ['/','/examples/kickoff/model.js',entry+'teacher'])
    assert.equal((await get(actor,path)).status,403)
  assert.equal((await post(actor,'view',{user:'teacher',context:{}})).status,403)
 }
 for(const value of [undefined,'{}','{',JSON.stringify({...roster(),solo:true})]){
  env.MIX_MEMBERS=value
  assert.equal((await get('teacher')).status,403)
 }
})
test('按受邀角色进入，改网址、身份参数、请求或投影窗口均不能提权',async t=>{
 const {get,post,view,change,begin}=make(t)
 const start=await get('li')
 assert.equal(start.status,302)
 assert.match(start.headers.get('location'),/as=li/)
 for(const role of ['teacher','admin','lin','screen']){
  assert.equal((await get('li',entry+role)).status,403)
  assert.equal((await post('li','view',{user:role,context:{}})).status,403)
 }
 assert.equal((await get('teacher',entry+'li')).status,403)
 await begin()
 assert.equal((await change('li',0,'publish')).status,400)
 assert.equal((await change('li',0,'publish',{},'other',{},'teacher')).status,403)
 assert.equal((await change('teacher',0,'publish',{},'screen',{},'screen')).status,403)
 assert.equal((await view('teacher')).revision,0)
})
test('站内脚本和样式按清单提供，排除脚本源码之外的文件、图册、服务、配置与账号',async t=>{
 const {get}=make(t),page=await get('li',entry+'li'),html=await page.text()
 assert.equal(page.status,200)
 assert.match(html,/member-roles" content="li"/)
 assert.match(page.headers.get('cache-control'),/no-store/)
 assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/)
 assert.doesNotMatch(html,/example\.invalid|oai-authenticated|onclick=/)
 const refs=[...html.matchAll(/(?:src|href)="(\.[^"]+)"/g)]
 assert.ok(refs.length>16)
 for(const [,f] of refs) {
  const path=new URL(f,origin+entry).pathname
  const r=await get('li',path)
  assert.equal(r.status,200,path)
  assert.doesNotMatch(await r.text(),/oai-authenticated-user|MIX_MEMBERS|site-subject-/)
 }
 for(const p of ['/.git/config','/.openai/hosting.json','/examples/kickoff/members/worker.mjs','/examples/kickoff/server.cjs','/docs/ui/lesson-043/review-043.pdf','/prototype/'])
   assert.equal((await get('li',p)).status,404)
})
test('前台跨角色收取发布、课堂和回应，教师备注、答案、同伴隐私及投影隔离',async t=>{
 const {begin,change,view,context}=make(t)
 await begin()
 assert.equal((await change('teacher',0,'draft',{lesson:'异地试用课',memo:'教师私密',answer:'尚未公开的答案',prompt:'观察两个方向'})).status,200)
 assert.doesNotMatch(JSON.stringify(await view('li')),/教师私密|异地试用课|尚未公开的答案/)
 assert.equal((await change('teacher',1,'publish')).status,200)
 const a=await view('li'),b=await view('lin')
 assert.equal(a.latest.lesson,'异地试用课');assert.equal(b.latest.n,1)
 assert.equal((await view('guest')).latest,undefined)
 assert.doesNotMatch(JSON.stringify(a),/教师私密|尚未公开的答案/)
 const reply=await change('teacher',2,'start',{id:a.latest.id})
 context.roomId=(await reply.json()).result.roomId
 assert.equal((await view('li')).room.active,true)
 assert.equal((await change('li',3,'observe',{text:'学生一的观察'})).status,200)
 assert.equal((await view('teacher')).room.work.li.observation,'学生一的观察')
 assert.doesNotMatch(JSON.stringify(await view('lin')),/学生一的观察|教师私密/)
 const screen=await view('teacher','screen')
 assert.equal(screen.board.title,'异地试用课')
 assert.doesNotMatch(JSON.stringify(screen),/学生一的观察|教师私密|尚未公开的答案|李晨/)
 assert.equal((await change('li',4,'end')).status,400)
 assert.equal((await change('teacher',4,'end')).status,200)
 assert.equal((await view('teacher','screen')).board,null)
})
test('同一发布重试只生成一份快照，过期写入和不同内容复用请求号均拒绝',async t=>{
 const {begin,change,view}=make(t);await begin()
 const pair=await Promise.all([change('teacher',0,'publish'),change('teacher',0,'publish')])
 assert.deepEqual(pair.map(r=>r.status),[200,200])
 assert.deepEqual(await pair[0].json(),await pair[1].json())
 assert.equal((await change('teacher',0,'draft',{memo:'旧内容'})).status,409)
 assert.equal((await change('teacher',0,'publish',{},'new')).status,409)
 assert.equal((await view('teacher')).releases.length,1)
 const changes=await Promise.all(['a','b'].map(s=>change('teacher',1,'draft',{memo:s},s)))
 assert.deepEqual(changes.map(r=>r.status).sort(),[200,409])
 assert.equal((await view('teacher')).revision,2)
})
test('多人资格过期、撤销、账号重新绑定或重复分配时立即拒绝继续访问',async t=>{
 const {post,view,env,get}=make(t)
 await view('li')
 assert.equal((await post('li','view',{user:'li',context:{}},{'oai-authenticated-user-id':'replacement'})).status,403)
 const r=roster()
 for(const change of [
   {until:new Date(0).toISOString()},
   {until:new Date(Date.now()+48*3600*1000).toISOString()},
   {members:r.members.filter(m=>m.actor!=='li')},
   {members:[...r.members.slice(0,2),r.members[1]]},
   {members:[r.members[0],{...r.members[0],actor:'li'}]}
 ]){
  env.MIX_MEMBERS=JSON.stringify({...r,...change})
  assert.equal((await get('li')).status,403)
 }
})
test('个人试演与仓库成员联测相互独立，旧窗口和缺失轮次均不能写入',async t=>{
 const {begin,change,view,env,context,post,get}=make(t,roster(true))
 assert.equal((await get('li')).status,403)
 assert.equal((await change('teacher',0,'publish')).status,409)
 await begin();await change('teacher',0,'publish')
 assert.equal((await view('teacher','li')).latest.n,1)
 env.MIX_MEMBERS=JSON.stringify(roster())
 assert.equal((await change('teacher',0,'publish')).status,409)
 assert.equal((await post('teacher','view',{user:'teacher',context})).status,409)
 assert.equal((await view('li','li',{runId:''})).latest,null)
})
test('拒绝跨站请求、错误类型和过大数据；异常时仅返回简短提示',async t=>{
 const {post,env}=make(t),packet={user:'teacher',context:{}}
 for(const h of [{origin:'https://other.invalid'},{origin:'null'},{'sec-fetch-site':'cross-site'}])
   assert.equal((await post('teacher','view',packet,h)).status,403)
 assert.equal((await post('teacher','view',packet,{'content-type':'text/plain'})).status,415)
 assert.equal((await post('teacher','change',{...packet,data:'a'.repeat(262144)})).status,413)
 env.DB=null
 const r=await post('teacher','view',packet)
 assert.equal(r.status,503)
 assert.doesNotMatch(await r.text(),/trials|TypeError|prepare|example\.invalid/)
})

test('课程目标和标准第 4 章同步，学生仅在发布后看到目标，之后改稿不改变已发内容',async t=>{
 const {begin,change,view}=make(t)
 await begin()
 const before=await view('teacher')
 const goal=before.draft.goal+' 测试'
 assert.equal((await change('teacher',0,'draft',{goal})).status,200)
 const draft=await view('teacher')
 assert.equal(draft.draft.standard.length,11)
 assert.equal(draft.draft.standard[3].body,goal)
 assert.equal(draft.standards.at(-1).rows[3].body,goal)
 assert.equal((await view('li')).latest,null)
 assert.equal((await change('teacher',1,'publish')).status,200)
 assert.equal((await view('li')).latest.goal,goal)
 await change('teacher',2,'draft',{goal:'仅草稿'})
 assert.equal((await view('li')).latest.goal,goal)
 assert.doesNotMatch(JSON.stringify(await view('lin')),/仅草稿/)
})
test('陈佳申请时不能提前查看课次，获准后可以接收最新发布',async t=>{
 const {begin,change,view}=make(t)
 await begin()
 assert.equal((await change('teacher',0,'publish')).status,200)
 assert.equal((await change('guest',1,'apply')).status,200)
 const pending=await view('guest')
 assert.equal(pending.pending,true);assert.equal(pending.latest,undefined)
 assert.deepEqual((await view('teacher')).klass.requests,['guest'])
 assert.equal((await change('teacher',2,'admit',{id:'guest'})).status,200)
 assert.equal((await view('guest')).latest.n,1)
})
