'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const server=require('./server.cjs')
async function start(t){
 const app=server()
 await new Promise((resolve,reject)=>app.once('error',reject).listen(0,'127.0.0.1',resolve))
 t.after(()=>new Promise(resolve=>app.close(resolve)))
 const base='http://127.0.0.1:'+app.address().port
 const request=(route,payload)=>fetch(base+'/local/'+route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)})
 const context={course:'c1',classId:'k1',roomId:'',device:'电脑'}
 return {base,context,view:async(user,ctx=context)=>(await request('view',{user,context:ctx})).json(),
 change:(user,rev,action,data={},requestId='req'+rev,ctx=context)=>request('change',{requestId,user,action,context:{...ctx,revision:rev},data})}
}
test('联动服务只提供预览入口，禁止非预览路径和其他来源请求',async t=>{
 const {base}=await start(t)
 const res=await fetch(base+'/')
 assert.equal(res.status,200);assert.match(res.url,/shared=1/);assert.match(await res.text(),/弥帧上课/)
 for(const p of ['/examples/kickoff/server.cjs','/.git/config','/examples/kickoff/model.test.cjs','/examples/kickoff/guide.pdf'])assert.equal((await fetch(base+p)).status,404)
 assert.equal((await fetch(base+'/local/view',{method:'POST',headers:{Origin:'https://example.org'}})).status,403)
})
test('同一请求重试不产生第二份快照，冲突时拒绝旧稿',async t=>{
 const {view,change}=await start(t)
 const a=await (await change('teacher',0,'publish')).json()
 const b=await (await change('teacher',0,'publish')).json()
 assert.deepEqual(a,b);assert.equal(a.result.version,1)
 assert.equal((await change('teacher',0,'draft',{goal:'旧值'})).status,409)
 assert.equal((await change('teacher',0,'draft',{goal:'旧值'},'other')).status,409)
 const v=await view('teacher')
 assert.equal(v.revision,1);assert.equal(v.releases.length,1);assert.notEqual(v.draft.goal,'旧值')
})
test('跨窗口操作、主控切换与公开投影',async t=>{
 const {view,change,context}=await start(t)
 await change('teacher',0,'draft',{memo:'内部备注'});await change('teacher',1,'publish')
 const v=await view('teacher')
 const op=await (await change('teacher',2,'start',{id:v.releases[0].id})).json()
 context.roomId=op.result.roomId
 assert.equal((await change('li',3,'observe',{text:'私人回应'})).status,200)
 assert.equal((await change('li',4,'end')).status,400)
 assert.equal((await change('teacher',4,'control',{kind:'handoff',value:'手机'})).status,200)
 assert.equal((await change('teacher',5,'control',{kind:'accept',value:'手机'},'ok',{...context,device:'手机'})).status,200)
 assert.equal((await change('teacher',6,'end')).status,400)
 assert.equal((await change('teacher',6,'control',{kind:'publicCount',value:true},'count',{...context,device:'手机'})).status,200)
 const pub=await view('screen')
 assert.equal(pub.board.count.done,1);assert.doesNotMatch(JSON.stringify(pub),/私人回应|内部备注|李晨/)
 const admin=await view('admin');assert.doesNotMatch(JSON.stringify(admin),/私人回应|内部备注|李晨/)
 assert.equal((await view('teacher')).room.work.li.observation,'私人回应')
})
test('课堂未指定与不匹配的区别及服务重启',async t=>{
 const {view,change}=await start(t)
 await change('teacher',0,'publish')
 await change('teacher',1,'start',{id:(await view('teacher')).releases[0].id})
 assert((await view('screen')).board)
 assert.equal((await view('screen',{course:'c1',classId:'k2'})).board,null)
 const independent=await start(t)
 assert.equal((await independent.view('teacher')).revision,0)
})

test('重启后即使课程、课堂、修订号重复，也拒绝旧窗口的读写请求',async t=>{
 const a=await start(t),b=await start(t)
 for(const session of [a,b]){
  await session.change('teacher',0,'publish')
  const v=await session.view('teacher')
  const res=await session.change('teacher',1,'start',{id:v.releases[0].id})
  session.context.roomId=(await res.json()).result.roomId
 }
 const old=await a.view('teacher'),fresh=await b.view('teacher')
 assert.equal(old.roomId,fresh.roomId);assert.equal(old.revision,fresh.revision)
 assert.ok(old.runId&&fresh.runId);assert.notEqual(old.runId,fresh.runId)
 const stale={...a.context,runId:old.runId}
 assert.equal((await b.view('screen',stale)).code,'newRun')
 const edit=await b.change('teacher',2,'end',{},'expired',stale)
 assert.equal(edit.status,409)
 assert.equal((await edit.json()).code,'newRun')
 assert.equal((await b.view('teacher')).room.active,true)
 const open=await b.change('teacher',2,'end',{},'fresh',{...stale,runId:fresh.runId})
 assert.equal(open.status,200)
})

test('联动入口引用的每份脚本和样式均从允许的本机路径加载',async t=>{
 const {base}=await start(t),res=await fetch(base+'/')
 const html=await res.text(),items=[...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)]
 assert.ok(items.length>10)
 for(const [,f] of items){
  const u=new URL(f,res.url)
  assert.equal(u.origin,base)
  const body=await fetch(u)
  assert.equal(body.status,200,f)
  assert.match(body.headers.get('content-type'),f.endsWith('.js')?/javascript/:/css/,f)
 }
})
