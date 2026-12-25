import test from 'node:test'
import assert from 'node:assert/strict'
import {start} from './start.mjs'
import http from 'node:http'

test('本机演练仅在回环地址开放，四个端口共享一节课并固定身份',async t=>{
 const {links,stop}=await start(0)
 t.after(stop)
 const [teacher,li,lin,guest]=links
 assert.equal(new Set(links.map(p=>p.url)).size,4)
 for(const {who,url} of links) {
   assert.equal(new URL(url).hostname,'127.0.0.1')
   const r=await fetch(url)
   assert.equal(r.status,200)
   assert.equal(new URL(r.url).searchParams.get('as'),who)
   assert.match(await r.text(),/trial-local/)
 }
 const headers={'oai-authenticated-user-email':'teacher@example.invalid','oai-authenticated-user-id':'site-subject-teacher','content-type':'application/json'}
 assert.equal((await fetch(li.url+'?as=teacher',{headers})).status,403)
 const host=await new Promise((resolve,reject)=>{
   http.get(li.url,{headers:{Host:'elsewhere.invalid'}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject)
 })
 assert.equal(host,403)
 const api=(seat,name='view',payload={},origin=new URL(seat.url).origin)=>fetch(seat.url+'local/'+name,{
  method:'POST',headers:{...headers,origin},body:JSON.stringify({user:seat.who,context:{course:'c1',classId:'k1'},...payload})})
 const view=async seat=>{const r=await api(seat);assert.equal(r.status,200);return r.json()}
 assert.equal((await api(teacher,'view',{},new URL(li.url).origin)).status,403)
 assert.equal((await api(teacher,'view',{},'null')).status,403)
 assert.equal((await api(li,'view',{user:'teacher'})).status,403)
 const a=await view(teacher)
 assert.ok(a.resources.some(r=>r.sample&&r.nodeIds.includes('knowledge1')))
 assert.equal((await view(li)).resources,undefined)
 assert.equal((await view(li)).latest,null)
 const post=await api(teacher,'change',{requestId:'first',action:'publish',data:{},context:{runId:a.runId,course:a.course,classId:a.classId,revision:a.revision}})
 assert.equal(post.status,200)
 for(const student of [li,lin])assert.equal((await view(student)).latest.n,1)
 assert.equal((await view(guest)).member,false)
 await stop()
 await assert.rejects(view(li))
})
test('演练启动时校验端口，不能向班级地址或外部域名绑定',async()=>{
 for(const port of [65533,-1,'0.0.0.0',3.2])await assert.rejects(start(port),/端口/)
})

test('本机进程持续运行超过一小时后，师生仍在同一轮虚构课堂',async t=>{
 const {links,stop}=await start(0)
 t.after(stop)
 const view=async seat=>{
  const r=await fetch(seat.url+'local/view',{method:'POST',
   headers:{'content-type':'application/json',origin:new URL(seat.url).origin},
   body:JSON.stringify({user:seat.who,context:{course:'c1',classId:'k1'}})})
  assert.equal(r.status,200)
  return r.json()
 }
 const first=await view(links[0]),later=Date.now()+2*3600000
 t.mock.method(Date,'now',()=>later)
 for(const s of links.slice(0,2)){
  const result=await view(s)
  assert.equal(result.user,s.who)
  assert.equal(result.runId,first.runId)
 }
})
