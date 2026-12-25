import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,readdir,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createHash,randomBytes,randomUUID} from 'node:crypto'
import {buildHost} from './host/build.mjs'

async function fixture(t){
 const base=await mkdtemp(join(tmpdir(),'mix-host-check-'))
 t.after(()=>rm(base,{recursive:true,force:true}))
 const app=join(base,'release'),data=join(base,'state')
 const commit=randomBytes(20).toString('hex')
 await mkdir(data)
 await buildHost(app,commit)
 return {base,app,data,commit}
}
test('云站 | 只构建运行文件，不能覆盖现有版本或向站点打包持久数据和凭证',async t=>{
 const {app,commit}=await fixture(t)
 const entries=(await readdir(app,{recursive:true})).sort()
 assert.deepEqual(entries,['drizzle','drizzle/0000_trials.sql','drizzle/0001_access.sql','package.json','server.mjs','store.mjs','worker','worker/index.js'])
 assert.equal(JSON.parse(await readFile(join(app,'package.json'),'utf8')).sourceCommit,commit)
 const server=await readFile(join(app,'server.mjs'),'utf8')
 assert.match(server,/server\.listen\(port,'127\.0\.0\.1'/)
 assert.doesNotMatch(await readFile(join(app,'worker/index.js'),'utf8'),/CREDENTIALS_DIRECTORY|STATE_DIRECTORY|node:sqlite/)
 await assert.rejects(buildHost(app,commit),{code:'EEXIST'})
 await assert.rejects(buildHost(app,'main'),/完整提交/)
})
test('云站 | 通过邀请码写入设计后重新打开 SQLite，保留版本、会话、课次和请求记录，学生只见发布结果',async t=>{
 const {app,data}=await fixture(t)
 const load=path=>import(pathToFileURL(join(app,path)))
 const {openStore}=await load('store.mjs')
 const worker=(await load('worker/index.js')).default
 const B=globalThis.CourseDesign
 const create=()=>Array.from(randomBytes(20),x=>'23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[x%32]).join('')
 const keys={teacher:create(),li:create()},seeds=Object.fromEntries(Object.entries(keys).map(([id,key])=>[id,createHash('sha256').update(key).digest('hex')]))
 const config=JSON.stringify([{id:'test-only',expires:Date.now()+900000,seeds}])
 const origin='https://pilot.example.invalid'
 let store=openStore(data)
 try{
  const call=(path,cookie='',value)=>worker.fetch(new Request(origin+path,{method:value?'POST':'GET',headers:{origin,cookie,'content-type':'application/json'},body:value?JSON.stringify(value):undefined}),{DB:store.binding,MIX_PILOT:config})
  const login=async id=>{
   const r=await call('/access/sign-in','',{code:keys[id]})
   assert.equal(r.status,200)
   return r.headers.get('set-cookie').split(';')[0]
  }
  const teacher=await login('teacher'),student=await login('li')
  const context={course:'c1',classId:'k1',roomId:'',device:'电脑'}
  const view=async user=>{
   const response=await call('/local/view',user==='teacher'?teacher:student,{user,context})
   assert.equal(response.status,200);return response.json()
  }
  const change=(v,action,data)=>({user:v.user,context:{...context,revision:v.revision,runId:v.runId},requestId:randomUUID(),action,data})
  const initial=await view('teacher'),source=B.source(initial,'k1'),plan=B.start(source)
  plan.outline.students='仅供教师参考'
  const data1={scope:'k1',basis:source.basis,batch:'',plan,rev:0}
  const request=change(initial,'design.save',data1)
  const first=await call('/local/change',teacher,request)
  assert.equal(first.status,200)
  const receipt=await first.json()
  store.close();store=openStore(data)
  const replay=await call('/local/change',teacher,request)
  assert.deepEqual(await replay.json(),receipt)
  const updated=await view('teacher')
  assert.equal(updated.designs.current.rev,1)
  assert.equal(updated.designs.current.plan.outline.students,plan.outline.students)
  assert.equal(updated.runId,initial.runId)
  assert.equal((await call('/local/change',teacher,{...request,requestId:randomUUID()})).status,409)
  const learner=await view('li')
  assert.equal(learner.designs,undefined)
  assert.notEqual((await call('/local/change',student,change(learner,'design.save',{...data1,rev:1}))).status,200)
  const move=change(updated,'design.prepare',{...data1,rev:1,unit:'u2',planId:updated.planId,confirm:true})
  assert.equal((await call('/local/change',teacher,move)).status,200)
  assert.equal((await view('li')).latest,null)
  store.close();store=openStore(data)
  const current=await view('teacher')
  assert.equal(current.unitOrigin.id,'u2');assert.equal(current.plans.length,1)
  const send=change(current,'publish',{targets:['k1'],planId:current.planId})
  assert.equal((await call('/local/change',teacher,send)).status,200)
  const after=await view('li')
  assert.equal(after.latest.lesson,current.draft.lesson)
  assert.equal(after.latest.task,'')
  assert.doesNotMatch(JSON.stringify(after),/仅供教师参考|unitOrigin|designs/)
 }finally{store.close()}
})
