'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const http=require('node:http')
const vm=require('node:vm')
const {layout}=require('./desktop.js')
const {bundle,server}=require('./portable.cjs')

test('蓝白与红黑共用三栏，窄窗让出左栏，专注模式还原宽度偏好',()=>{
 const prefs={left:286,right:360}
 const usual=layout(1500,prefs)
 assert.deepEqual([usual.left,usual.right],[286,360])
 assert.deepEqual(layout(1500,{...prefs,red:true}),usual)
 const focus=layout(1500,prefs,true,true)
 assert.deepEqual([focus.left,focus.right],[62,0])
 const slim=layout(850)
 assert.deepEqual([slim.left,slim.right],[62,252])
 assert.equal(layout(850,{narrowFold:false}).open,false)
 assert.equal(layout(1500,{closed:true}).right,0)
 assert.equal(layout(1500,prefs,false).right,0)
 assert.deepEqual(layout(1500,prefs),usual)
 assert.deepEqual(prefs,{left:286,right:360})
})

test('拖动极值、旧设置和临界宽度始终为编辑区保留空间',()=>{
 for(const width of [781,800,849,850,855,856,980,1009,1010,1024,1280,1500,3000]){
  for(const n of [-30,'bad',0,200,800,Infinity]){
   for(const fold of [true,false]){
    const q=layout(width,{left:n,right:n,fold,narrowFold:fold})
    assert.ok(width-q.left-q.right>=438)
    assert.ok(q.folded?q.left===62:q.left>=186&&q.left<=388&&q.left<=q.leftMax)
    assert.ok(q.open?q.right>=232&&q.right<=520&&q.right<=q.rightMax:q.right===0)
   }
  }
 }
})

test('单文件按原顺序保留每段脚本，样式和素材内嵌，无外部脚本、成员端与本机服务代码',()=>{
 const html=bundle()
 const entry=readFileSync(join(__dirname,'index.html'),'utf8')
 const refs=Array.from(entry.matchAll(/<script src="([^"]+)"><\/script>/g),m=>m[1])
 const parts=Array.from(html.matchAll(/<script>\n([\s\S]+?)\n<\/script>/g),m=>m[1])
 assert.equal(parts.length,refs.length)
 assert.ok(refs.includes('./desktop.js')&&refs.includes('./student.js')&&refs.includes('./standards.js'))
 assert.doesNotMatch(html,/<script\s+src=|<link rel="stylesheet"|oai-authenticated-user|MIX_MEMBERS|node:sqlite/)
 assert.match(html,/<meta name="mix-offline"/)
 assert.ok(html.includes(readFileSync(join(__dirname,'ui.css'),'utf8')))
 for(const [i,source] of parts.entries()){
  new vm.Script(source,{filename:refs[i]})
  assert.equal(source,readFileSync(join(__dirname,refs[i]),'utf8').replace(/<\/script/gi,'<\\/script'))
 }
})

test('成员下载文件与当前单文件构建完全一致，可按原文件名直接打开',()=>{
 const delivered=readFileSync(join(__dirname,'MixClassRoom.html'),'utf8')
 assert.ok(delivered===bundle(),'请先重新生成并核对 MixClassRoom.html，避免成员下载旧版')
})

test('单文件预览只提供当前页面，拒绝访问源码、上级路径、其他主机或提交数据',async t=>{
 const local=server()
 await new Promise((resolve,reject)=>local.once('error',reject).listen(0,'127.0.0.1',resolve))
 t.after(()=>new Promise(done=>local.close(done)))
 const {port,address}=local.address()
 assert.equal(address,'127.0.0.1')
 const url='http://'+address+':'+port+'/'
 const r=await fetch(url)
 assert.equal(r.status,200)
 assert.equal(await r.text(),bundle())
 assert.equal(r.headers.get('cache-control'),'no-store')
 assert.equal((await fetch(url+'index.html',{method:'HEAD'})).status,200)
 for(const path of ['app.js','members/start.mjs','README.md','../.git/config','local/view','?as=li']){
  assert.equal((await fetch(url+path)).status,404)
 }
 assert.equal((await fetch(url,{method:'POST'})).status,405)
 assert.equal((await fetch(url,{headers:{Origin:'null'}})).status,403)
 const status=await new Promise((resolve,reject)=>http.get(url,{headers:{Host:'outside.invalid'}},r=>{r.resume();resolve(r.statusCode)}).on('error',reject))
 assert.equal(status,403)
})

test('启动 | 文件、内嵌单页与普通网页默认按身份进首页，明确的功能链接优先',async()=>{
 const source=readFileSync(join(__dirname,'app.js'),'utf8')
 async function visit(href,single=false){
  const root={},location=new URL(href)
  const store={getItem(){return null}}
  const document={body:{},documentElement:{classList:{remove(){}}},addEventListener(){},
   querySelector:key=>key==='#root'?root:key==='meta[name="mix-offline"]'?single:null}
  const context={MixModel:require('./model'),URLSearchParams,location,history:{replaceState(){}},
   innerWidth:1280,matchMedia:()=>({matches:false}),localStorage:store,sessionStorage:store,
   document,window:{addEventListener(){}},brand:'',ic:()=>'',console}
  vm.runInNewContext(source,context)
  const app=context.Kickoff
  app.edits={reconcile:()=>false}
  for(const name of ['home','graph','structure','knowledge','inquiry','webmap'])app.pages[name]=v=>'<b>'+v.user+' / '+name+'</b>'
  await app.refresh()
  assert.ok(root.innerHTML.includes('<b>'+app.user+' / '+app.page+'</b>'))
  return [app.user,app.page]
 }
 const base='http://127.0.0.1/'
 assert.deepEqual(await visit('file:///tmp/course/index.html'),['teacher','home'])
 assert.deepEqual(await visit(base,true),['teacher','home'])
 assert.deepEqual(await visit(base),['teacher','home'])
 assert.deepEqual(await visit(base+'?as=li'),['li','home'])
 assert.deepEqual(await visit(base+'#home?as=lin',true),['lin','home'])
 for(const page of ['knowledge','structure','graph','inquiry'])assert.deepEqual(await visit(base+'#'+page,true),['teacher',page])
 assert.deepEqual(await visit(base+'#inquiry?as=li&course=c1&classId=k1',true),['li','inquiry'])
 assert.deepEqual(await visit(base+'?as=li#knowledge'),['li','home'])
})
