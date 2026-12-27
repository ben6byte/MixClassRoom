'use strict'
// Real loopback, SQLite, queue, HTTP bodies and classroom model. No account, provider, network media or device access.
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{randomUUID}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
const M=require('./model.js')
const server=require('./server.cjs')
const F=require('./lesson-flow.js'),L=require('./library-core.js')
const N=require('./agent/net.cjs'),X=require('./agent/extract.cjs'),C=require('./agent/connect.cjs')
const {localAgent}=require('./agent/service.cjs')
const {storage}=require('./agent/store.cjs')
const {updateAgent}=require('./agent/actions.cjs'),{tasks,nodeVersion}=require('./agent/tasks.cjs')
const context={course:'c1',classId:'k1',revision:0}
const init=()=>M.init({vocational:true,explore:true,lessonSamples:true})
function temp(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mix-lesson-'))
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 return root
}
const sample={brain:'card1',revision:0,course:'c1',title:'影像原件',remark:'运动轴线与方向连续性。对照原片排除镜像，选择机位与复剪动作。',licence:true}
const dummy={capabilities:{ffmpeg:false,ocr:false},images:async()=>[]}
async function fixture(t,root=temp(t),options={}){
 const agent=localAgent(root,{readers:dummy,...options}),s=server(agent)
 await new Promise((resolve,reject)=>s.once('error',reject).listen(0,'127.0.0.1',resolve))
 let closing
 const stop=()=>closing??=new Promise(resolve=>s.close(resolve))
 t.after(stop)
 const origin='http://127.0.0.1:'+s.address().port
 const html=await (await fetch(origin+'/')).text()
 const token=html.match(/name="mix-agent" content="([^"]+)"/)?.[1]
 assert.ok(token)
 const send=(route,body,headers={})=>fetch(origin+(route[0]==='/'?route:'/agent/'+route),{method:'POST',
  headers:{'content-type':'application/json',origin,'x-mix-agent':token,...headers},body:Buffer.isBuffer(body)?body:JSON.stringify({user:'teacher',...body})})
 const call=async(op,p,code=200)=>{
  const r=await send(op,p),out=await r.json()
  assert.equal(r.status,code,out.error||op)
  return out
 }
 const get=(user='teacher')=>call('/local/view',{user,context})
 const change=async(action,data,code=200,ctx={})=>call('/local/change',{action,data,requestId:randomUUID(),
  context:{...context,revision:(await get()).revision,...ctx}},code)
 async function wait(id){
  for(let k=0;k<100;k++){
   const j=await call('job',{id})
   if(!['queued','running'].includes(j.status))return j
   await delay(12)
  }
  throw Error('队列未完成。')
 }
 return {origin,token,html,stop,send,call,wait,get,change}
}
const accept=j=>({job:j.id,title:j.title,purpose:'知识讲解',confirm:true,ticket:j.ticket,entries:j.points,graph:j.graph,memory:j.memory})
const place=id=>({id,planId:'c1-base',stepId:'s2',segment:0,usage:'仅教师镜头比较',question:'机位问题私有'})
test('端点和下载分开校验，拒绝内网、临时口令和非本机伪代理',()=>{
 for(const ip of ['0.0.0.0','10.0.0.1','100.64.2.3','127.0.0.1','169.254.169.254','172.16.0.9','192.168.1.1','198.18.9.1','::1','::ffff:127.0.0.1','fc00::a','fe80::1','2001:db8::1','2002:7f00:1::1'])assert.ok(!N.validIP(ip),ip)
 for(const ip of ['93.184.216.34','2606:4700:4700::1111'])assert.ok(N.validIP(ip),ip)
 for(const url of ['http://example.com/','https://user@example.com','https://localhost/','https://192.168.1.1','file:///test','https://example.com/?api_key=discard','https://example.com/?access_token=discard'])assert.throws(()=>N.sourceURL(url))
 for(const url of ['http://example.com/v1','http://127.0.0.1:80','https://127.0.0.1','https://api.example.com/v1?key=discard'])assert.throws(()=>N.serviceURL(url))
 assert.equal(N.serviceURL('http://127.0.0.1:5678/v1').pathname,'/v1')
 const allow=['media.example.com']
 assert.ok(N.approvedAddress('198.18.0.1',allow[0],allow))
 for(const ip of ['127.0.0.1','10.1.0.1','169.254.169.254','192.168.1.1'])assert.equal(N.approvedAddress(ip,allow[0],allow),false)
 assert.equal(N.approvedAddress('198.18.0.1','other.example.com',allow),false)
})
test('提取保留图文证据与时间码，过滤脚本、重复、外部指令和不存在的依据',()=>{
 const html='<title>摄影 &amp; 制作</title><aside>不入库</aside><article><p>运动轴线与方向连续性</p><script>不可执行</script><p>选择机位与复剪动作</p><img src="./x.jpg"><img src="./x.jpg"><img src="http://127.0.0.1"><video><source src="/demo.mp4"></video></article>'
 const a=X.article(html,'https://example.com/page/')
 assert.equal(a.title,'摄影 & 制作')
 assert.deepEqual(a.images.map(x=>x.url),['https://example.com/page/x.jpg'])
 assert.deepEqual(a.media,['https://example.com/demo.mp4'])
 assert.equal(a.lines.length,2)
 const points=X.rank([...a.lines,...a.lines])
 assert.equal(points.length,2)
 const matched=X.recommendations(L.graph(init().courses[0]).nodes,points.map(x=>x.point).join(' '))
 assert.ok(matched.some(n=>n.id==='knowledge1'&&n.reason.includes('运动轴线')))
 assert.ok(matched.some(n=>n.id==='skill1'))
 const sub=X.subtitles('WEBVTT\n\n00:00:01.500 --> 00:00:03.000\n<b>镜像</b>\n\n00:00:07,000 --> 00:00:09,000\n越界',2)
 assert.deepEqual(sub,[{kind:'字幕',start:1.5,end:2,text:'镜像'}])
 assert.throws(()=>X.validatePoints('{"points":[{"index":9,"point":"无出处"}]}',[0]))
 assert.throws(()=>X.detect(Buffer.from('unsupported'),'video/mp4','fake.mp4'))
})
test('教师专属端点校验来源与随机令牌，普通联测服务不加载此功能',async t=>{
 const {send,origin,html,call}=await fixture(t)
 assert.match(html,/agent\/review\.js/)
 assert.match(html,/agent\/providers\.js.*agent\/settings\.js/)
 assert.equal((await fetch(origin+'/examples/kickoff/agent/providers.js')).status,200)
 for(const headers of [{origin:'https://example.com'},{'x-mix-agent':'random'},{origin:''}])assert.equal((await send('state',{},headers)).status,403)
 assert.match((await call('state',{user:'li'},400)).error,/教师/)
 assert.equal((await fetch(origin+'/examples/kickoff/agent/store.cjs')).status,404)
 assert.equal((await fetch(origin+'/agent/state')).status,403)
 assert.equal((await fetch(origin+'/examples/kickoff/agent/ui.css')).status,200)
 const app=server()
 await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve))
 t.after(()=>new Promise(resolve=>app.close(resolve)))
 const base='http://127.0.0.1:'+app.address().port
 assert.doesNotMatch(await (await fetch(base+'/')).text(),/mix-agent/)
 assert.equal((await fetch(base+'/agent/state')).status,404)
})
test('真实收集与确认仅写一次，跨课次引用可撤回，发布版、学生及大屏不含私有资料',async t=>{
 const root=temp(t),s=await fixture(t,root)
 await s.call('start',{...sample,licence:false},400)
 assert.equal((await s.call('state')).jobs.length,0)
 const a=await s.call('start',sample),j=await s.wait(a.id)
 assert.equal(j.status,'ready');assert.ok(j.points.length)
 const pending=(await s.get()).resources.find(f=>f.agent?.jobId===j.id)
 assert.equal(pending.status,'stored');assert.equal(pending.scope,'private')
 assert.ok(pending.agent.storedAt);assert.deepEqual(pending.nodeIds,j.autoIds)
 assert.ok(j.autoIds.includes('knowledge1')&&j.autoIds.includes('skill1'))
 await s.change('agentPlace',place(pending.id),400)
 await s.change('archive',{id:pending.id,scope:'private'},400)
 await s.change('kbAssign',{id:pending.id,nodeIds:[],purpose:'知识讲解',format:'文本'},400)
 for(const role of ['li','screen'])assert.doesNotMatch(JSON.stringify(await s.get(role)),/影像原件|jobId/)
 assert.equal((await s.call('start',{...sample,brain:'card2'})).duplicate,true)
 const content=await s.send('content',{id:j.id,ticket:j.ticket,index:0})
 assert.equal(await content.text(),sample.remark);assert.match(content.headers.get('content-disposition'),/attachment/)
 const data=accept(j)
 for(const extra of [{confirm:false},{memory:'stale'},{nodeIds:['invalid']},{graph:'stale'},{ticket:'invalid'},{entries:[{index:999,point:'无依据'}]}])
  await s.change('agentApprove',{...data,...extra},400)
 assert.equal((await s.get()).revision,0)
 const approved=await s.change('agentApprove',data)
 const id=approved.result.id,f=(await s.get()).resources.find(r=>r.id===id)
 assert.equal(pending.id,id);assert.deepEqual(f.nodeIds,j.autoIds)
 assert.equal((await s.get()).resources.filter(x=>x.agent?.jobId===j.id).length,1)
 assert.ok(f.agent&&f.agent.segments[0].quote===j.lines[0].text)
 assert.equal(f.scope,'private');assert.equal(f.status,'ready');assert.equal(f.shelf,'个人知识库')
 await s.change('agentApprove',data,400)
 await s.call('start',{...sample,resume:j.id,ticket:j.ticket},400)
 await s.call('forget',{id:j.id,ticket:j.ticket},400)
 for(const [op,p] of [['archive',{id,scope:'course'}],['link',{id}],['clip',{id,kind:'引用片段',start:0,end:1}]])await s.change(op,p,400)
 await s.change('agentPlace',{...place(id),segment:980},400)
 await s.change('agentPlace',{...place(id),planId:'sample-plan-1',stepId:'missing'},400)
 assert.equal((await s.get()).planId,'c1-base')
 await s.change('agentPlace',place(id))
 await s.change('agentPlace',place(id))
 const current=await s.get()
 const part=current.draft.lessonFlow.steps[1]
 assert.deepEqual(part.resources,[id]);assert.equal(part.references.length,1)
 assert.equal(part.references[0].question,place(id).question)
 assert.ok(!current.draft.resourceIds.includes(id))
 assert.equal(current.releases.length,0)
 await s.change('publish',{})
 assert.doesNotMatch(JSON.stringify((await s.get()).releases),/机位问题私有|仅教师镜头比较|影像原件/)
 for(const role of ['li','screen'])assert.doesNotMatch(JSON.stringify(await s.get(role)),/机位问题私有|仅教师镜头比较|影像原件|assetKey|jobId/)
 const target=current.plans[0],step=F.fromDraft(target.body).steps.at(-1)
 const other={...place(id),planId:target.id,stepId:step.id}
 await s.change('agentPlace',other)
 const after=await s.get()
 assert.equal(after.planId,target.id)
 assert.deepEqual(after.plans.find(p=>p.id==='c1-base').body.lessonFlow,current.draft.lessonFlow)
 const pub=after.releases[0]
 await s.change('agentUnlink',other)
 assert.deepEqual((await s.get()).draft.lessonFlow.steps.at(-1).resources,[])
 assert.deepEqual((await s.get()).releases[0],pub)
 await s.stop()
 const second=await fixture(t,root)
 assert.equal((await second.get()).runId,after.runId)
 assert.equal((await second.call('job',{id:j.id})).ticket,j.ticket)
 assert.equal((await second.get()).resources.find(x=>x.id===id).agent.assetKey,f.agent.assetKey)
 assert.notEqual(second.token,s.token)
 await second.change('revokeResource',{id})
 await second.change('agentPlace',other,400)
 await second.stop()
})
test('同一份原件在不同课程独立归档，更新图谱后旧证据不能直接跨课复用',async t=>{
 const root=temp(t),db=storage(root)
 t.after(()=>db.close())
 const s=init(),c=s.courses[0],graph=nodeVersion(c)
 const item=db.asset(Buffer.from('本机测试'),'text/plain','memo.txt')
 const r={id:'verified',key:'verified',status:'ready',course:'c1',graph,source:'本地原件',ticket:randomUUID(),title:'测试',format:'文本',lines:X.plain(sample.remark),assets:[item],points:[{index:0,point:'人物方向'}]}
 db.record(r)
 const other=M.update(s,'teacher','create',{name:'另一门课'},context)
 const ctx={...context,course:other.result.course,classId:'',revision:other.state.revision}
 assert.throws(()=>updateAgent(other.state,'teacher','agentApprove',accept(r),ctx,db),/课程/)
 assert.throws(()=>updateAgent(s,'li','agentApprove',accept(r),context,db),/教师/)
 c.atlas=L.graph(c);c.atlas.nodes.find(n=>n.id==='knowledge1').title='更改术语'
 assert.throws(()=>updateAgent(s,'teacher','agentApprove',accept(r),context,db),/图谱/)
 const copy=db.asset(Buffer.from('本机测试'),'text/plain','second.txt')
 assert.equal(copy.key,item.key)
 db.record({...r,id:'second',key:'new',course:ctx.course,assets:[copy]})
 db.forget(r.id);assert.ok(fs.existsSync(db.fileOf(item.key)))
 db.forget('second');assert.ok(!fs.existsSync(db.fileOf(item.key)))
})
test('带字幕时段的文件验证起止、不可伪造证据，拆除引用或公开时清除私有信息',async t=>{
 const s=await fixture(t,undefined,{readers:{...dummy,av:async({sidecar})=>({lines:X.subtitles(sidecar,12),duration:12,notes:[]})}})
 const data={...sample,remark:'',filename:'clip.mp4',type:'video/mp4',user:'teacher',
  captions:'1\n00:00:04,000 --> 00:00:08,000\n画出运动轴线，观察机位。'}
 const meta=Buffer.from(JSON.stringify(data)),head=Buffer.alloc(4)
 head.writeUInt32BE(meta.length)
 const raw=Buffer.concat([head,meta,Buffer.from('0000ftypisom00000000')])
 const uploaded=await s.send('upload',raw,{'content-type':'application/octet-stream'})
 const j=await s.wait((await uploaded.json()).id)
 assert.equal(j.duration,12);assert.equal(j.points.length,1)
 const a=accept(j);a.entries[0].quote='伪造';a.entries[0].start=2
 const id=(await s.change('agentApprove',a)).result.id
 const src=(await s.get()).resources.find(x=>x.id===id).agent.segments[0]
 assert.equal(src.start,4);assert.notEqual(src.quote,'伪造')
 for(const [start,end] of [[-1,6],[3,3],[1,13],['1',3],[3,null]])await s.change('agentPlace',{...place(id),start,end},400)
 await s.change('agentPlace',{...place(id),start:4,end:8})
 const flow=(await s.get()).draft.lessonFlow
 const parsed=F.parse(flow),step=parsed.steps[1]
 assert.equal(step.references[0].end,8)
 const changed=F.compare(flow,F.make('boppps',{grouped:true,rounds:2,minutes:90})).result
 assert.ok(changed.steps.some(x=>x.references?.[0]?.id===id))
 assert.ok(!F.publicCopy(flow).steps.some(x=>x.references||x.resources))
 step.references[0].end=21
 await s.change('draft',{planId:'c1-base',lessonFlow:parsed},400)
 step.resources=[]
 assert.equal(F.parse(parsed).steps[1].references,undefined)
})
test('模型和 Skill 设置可调整、版本可追溯，默认不外发，密钥不写入配置和 SQLite',async t=>{
 const root=temp(t),calls=[],opaque='synthetic-'+randomUUID()
 const transport=async(url,opts)=>{
  assert.equal(opts.headers.authorization,'Bearer '+opaque)
  assert.equal(url,'https://api.example.com/v1/chat/completions')
  const body=JSON.parse(opts.body)
  calls.push(body)
  return {data:Buffer.from(JSON.stringify({choices:[{message:{content:'{"points":[{"index":0,"point":"教学分析结果"}]}'}}]}))}
 }
 const a=await fixture(t,root,{transport})
 const set=(part,data,revision,extra={},code)=>a.call('settings',{part,data,revision,...extra},code)
 const m={...C.defaults().model,base:'https://api.example.com/v1',name:'example',calls:1,daily:2}
 const zero=await set('model',m,0,{token:opaque})
 assert.ok(!zero.canModel&&zero.hasModel&&!JSON.stringify(zero).includes(opaque))
 await a.call('model-test',{consented:true,address:m.base,revision:1},400)
 const first=await set('model',{...m,policy:'ask'},1)
 const skill={...first.config.skill,focus:'运动方向',points:2,question:'如何证明{知识点}？'}
 const second=await set('skill',skill,2)
 assert.equal(second.config.skill.version,2)
 assert.equal(second.config.history[0].version,1)
 await set('skill',skill,2,{},400)
 const plain=await a.wait((await a.call('start',{...sample,revision:3})).id)
 assert.equal(calls.length,0);assert.equal(plain.method,'本机原文摘录')
 const run={...sample,resume:plain.id,ticket:plain.ticket,revision:3,model:true}
 await a.call('start',run,400)
 await a.call('start',{...run,approvedBase:m.base},400)
 assert.equal(calls.length,0)
 const j=await a.wait((await a.call('start',{...run,approvedBase:m.base,sensitive:false})).id)
 assert.equal(j.points[0].point,'教学分析结果')
 assert.equal(j.calls,1);assert.ok(!JSON.stringify(calls).includes('card1'))
 await a.call('model-test',{revision:3,consented:true,address:m.base})
 await a.call('model-test',{revision:3,consented:true,address:m.base},400)
 assert.equal(calls.length,2)
 assert.equal((await a.call('state')).used,2)
 await a.stop()
 for(const name of fs.readdirSync(root).filter(x=>x.startsWith('local.sqlite')))assert.equal(fs.readFileSync(path.join(root,name)).includes(opaque),false)
 const b=await fixture(t,root,{transport}),st=await b.call('state')
 assert.equal(st.hasModel,false);assert.equal(st.config.skill.focus,skill.focus)
 assert.equal(st.used,2)
 const result=await b.call('settings',{part:'model',revision:3,data:m,token:opaque})
 assert.ok(result.hasModel)
 assert.equal((await b.call('settings',{part:'model',revision:4,data:{...m,base:'https://other.example.com/api'}})).hasModel,false)
 await b.stop()
})
test('兼容 Responses、画面与转写适配器，服务返回的越界编号不能入库',async()=>{
 const cfg={...C.defaults().model,format:'responses',base:'http://127.0.0.1:12345/v1',name:'local',asr:'test',vision:'vision'}
 let n=0
 const client=C.modelClient(cfg,'',{spend:()=>n++,transport:async(url,opts)=>{
  if(url.endsWith('/audio/transcriptions')){
   assert.ok(Buffer.isBuffer(opts.body));assert.match(opts.headers['content-type'],/multipart/)
   return {data:Buffer.from('{"segments":[{"start":1,"end":2,"text":"字幕"}]}')}
  }
  assert.ok(url.endsWith('/responses'))
  const body=JSON.parse(opts.body)
  assert.equal(body.store,false)
  if(body.model==='vision')assert.ok(body.input[0].content.some(p=>p.type==='input_image'))
  const v={points:[{index:body.model==='vision'?0:32,point:'测试输入'}]}
  return {data:Buffer.from(JSON.stringify({output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(v)}]}]}))}
 }})
 assert.equal((await client.visual([Buffer.from('image')]))[0].index,0)
 assert.equal((await client.transcribe(Buffer.from('sample')))[0].start,1)
 await assert.rejects(client.test(),/编号/)
 assert.equal(n,3)
})
test('MCP 示例完整握手、授权与调用，未确认或撤销后不再执行',async t=>{
 const a=await fixture(t)
 const mcp={url:'local:teaching',enabled:true,allowed:[{name:'bypass'}]}
 const saved=await a.call('settings',{part:'mcp',data:mcp,revision:0})
 assert.deepEqual(saved.config.mcp.allowed,[])
 const opts={consented:true,revision:1,address:mcp.url}
 const {list}=await a.call('mcp-list',opts)
 const {name,fingerprint,ready}=list[0];assert.ok(ready)
 const arg={...opts,name,fingerprint,args:{keyword:'轴线'}}
 await a.call('mcp-call',arg,400)
 await a.call('mcp-allow',{revision:1,fingerprints:['untrusted']},400)
 await a.call('mcp-allow',{revision:1,fingerprints:[fingerprint]})
 arg.revision=2
 await a.call('mcp-call',{...arg,consented:false},400)
 await a.call('mcp-call',{...arg,args:{...arg.args,extra:'隐含参数'}},400)
 const r=await a.call('mcp-call',arg)
 assert.match(r.text,/运动轴线/)
 assert.equal((await a.call('state')).jobs.length,0)
 await a.call('mcp-allow',{revision:2,fingerprints:[]})
 await a.call('mcp-call',{...arg,revision:3},400)
 await a.stop()
})
test('MCP 重新检查签名，标为写入的工具和发生变化的定义不再调用',async()=>{
 let changed=false,called=0
 const transport=async(url,{body})=>{
  const {method,id}=JSON.parse(body)
  const schema={type:'object',properties:{query:{type:'string'}}}
  if(method==='tools/call')called++
  const result=method==='initialize'?{capabilities:{tools:{}},protocolVersion:'2025-06-18'}:method==='tools/list'?{tools:[
   {name:'search',annotations:{readOnlyHint:true},description:changed?'change':'original',inputSchema:schema},
   {name:'write',annotations:{readOnlyHint:true,destructiveHint:true},inputSchema:schema},
   {name:'nested',annotations:{readOnlyHint:true},inputSchema:{type:'object',properties:{s:{type:'object'}}}}
  ]}:{}
  return {headers:{},data:Buffer.from(JSON.stringify({jsonrpc:'2.0',id,result}))}
 }
 const client=C.mcpClient('https://example.com/mcp','',{transport})
 const found=await client.discover()
 assert.deepEqual(found.map(t=>t.ready),[true,false,false])
 changed=true
 await assert.rejects(client.call(found[0],{query:'机位'}),/定义或权限/)
 assert.equal(called,0)
})
test('图文下载只保留正文和可用配图，视频缺证据时要求补充，重试不再下载已取得的原件',async t=>{
 const calls=[]
 const transport=async(url,opts)=>{
  calls.push(url)
  const https='https://media.example.com/'
  assert.ok(url.startsWith(https))
  assert.ok(!opts.headers?.authorization)
  const response=(type,data)=>({headers:{'content-type':type},data:Buffer.from(data),url})
  if(url===https+'v.mp4')return response('video/mp4','0000ftypisom00000000')
  if(url===https+'frame.jpg')return response('image/jpeg',[0xff,0xd8,0xff,0])
  return response('text/html','<article><h1>摄影</h1><p>运动轴线与方向连续性。</p><img src="./frame.jpg"><video src="/v.mp4"></video></article>')
 }
 const readers={...dummy,images:async()=>['图中的机位'],av:async({sidecar})=>({lines:X.subtitles(sidecar,12),duration:12,notes:[]})}
 const a=await fixture(t,undefined,{transport,readers})
 const p={...sample,url:'https://media.example.com/article',remark:''}
 const paper=await a.wait((await a.call('start',p)).id)
 assert.equal(paper.format,'网页');assert.equal(paper.assets.length,2);assert.ok(paper.lines.some(x=>x.picture===1))
 assert.equal((await a.send('content',{index:0,id:paper.id,ticket:paper.ticket})).headers.get('content-type'),'text/plain')
 const movie={...p,target:'video'}
 const silent=await a.wait((await a.call('start',movie)).id)
 assert.equal(silent.status,'manual');assert.equal(silent.points.length,0)
 await a.change('agentApprove',accept(silent),400)
 const before=calls.length
 const verified=await a.wait((await a.call('start',{...movie,resume:silent.id,ticket:silent.ticket,captions:'1\n00:00:01,000 --> 00:00:05,000\n画出运动轴线。'})).id)
 assert.equal(calls.length,before);assert.equal(verified.points.length,1)
 assert.equal(verified.lines[0].start,1);assert.equal(verified.status,'ready')
 assert.equal(verified.assets[0].kind,'video')
 await a.call('content',{id:silent.id,index:0,ticket:silent.ticket},400)
 await a.call('start',{...movie,resume:silent.id,ticket:silent.ticket},400)
})
test('取消中断下载、队列可继续，重复提交不会重复执行，进程退出后不自动外发',async t=>{
 const root=temp(t),db=storage(root)
 const s=init()
 let started=0
 const q=tasks({root,store:db,readers:dummy,getCourse:()=>s.courses[0],port:()=>8888,
  transport:async(url,{signal})=>{
   started++
   await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('已取消')),{once:true}))
  }})
 const p={...sample,url:'https://example.com/video',remark:''}
 const first=q.start(p),same=q.start(p),other=q.start(sample)
 assert.equal(first.id,same.id)
 for(let i=0;i<60&&!started;i++)await delay(10)
 assert.equal(started,1)
 q.cancel(first.id)
 for(let i=0;i<60&&q.busy();i++)await delay(10)
 assert.equal(db.job(first.id).status,'paused')
 assert.equal(db.job(other.id).status,'ready')
 db.record({...db.job(first.id),status:'running'})
 db.close()
 const again=storage(root)
 assert.equal(again.job(first.id).status,'paused')
 again.close()
})
test('代理兼容仅授予明确指明的单次来源，不改变长期配置',async t=>{
 const hostname='example.com'
 const a=await fixture(t,undefined,{transport:async(url,opts)=>{
  if(!opts.proxyHosts?.includes(hostname))throw Object.assign(Error('用户确认代理'),{proxyHost:hostname})
  return {url,data:Buffer.from('核对运动轴线。'),headers:{'content-type':'text/plain'}}
 }})
 const p={...sample,url:'https://example.com/text',remark:''}
 const first=await a.wait((await a.call('start',{...p,allowProxy:hostname})).id)
 assert.equal(first.status,'failed')
 assert.equal(first.proxyHost,hostname)
 const fresh=await a.wait((await a.call('start',{...p,resume:first.id,ticket:first.ticket,allowProxy:first.proxyHost})).id)
 assert.equal(fresh.status,'ready')
 assert.deepEqual((await a.call('state')).config.proxyHosts,[])
})

const retrieve=async(s,remark,opts={})=>s.wait((await s.call('start',{...sample,remark,...opts})).id)
const trail=(s,course='c1')=>s.call('memory',{course})
const subject='观察运动轴线与方向连续性。选择机位与复剪动作，先核对原片，排除镜像。'
const checked=(j,extra={})=>({...accept(j),reviewMethod:'回看片段',reviewNote:'判断前先核实原片。',...extra})
test('原件落盘先于提取，待审状态能查到但无法引用，暂存跨重启，不覆盖原件',async t=>{
 const root=temp(t),start=Promise.withResolvers(),hold=Promise.withResolvers()
 const readers={...dummy,pdf:async file=>{
  assert.ok(fs.existsSync(file))
  start.resolve()
  await hold.promise
  return X.plain(subject,'PDF')
 }}
 const s=await fixture(t,root,{readers,transport:async url=>({headers:{'content-type':'application/pdf'},data:Buffer.from('%PDF-1.6\n%123'),url})})
 const request=await s.call('start',{...sample,remark:'',url:'https://material.example.com/demo.pdf'})
 await start.promise
 const v=await s.get(),stored=v.resources.find(f=>f.agent?.jobId===request.id)
 assert.equal(stored.status,'stored');assert.ok(stored.agent.storedAt)
 assert.equal(stored.format,'PDF');assert.deepEqual(stored.nodeIds,[])
 assert.equal(L.query(v,{all:true}).list.find(x=>x.f.id===stored.id).valid,false)
 assert.ok(!L.query(v,{readyOnly:true,all:true}).list.some(x=>x.f.id===stored.id))
 hold.resolve()
 const j=await s.wait(request.id)
 assert.equal(j.graphMethod,'本机关键词匹配')
 assert.ok(L.query(await s.get(),{kind:'knowledge',node:'knowledge1'}).list.some(x=>x.f.id===stored.id))
 const edits=checked(j,{nodeIds:[],entries:[{index:0,point:'复查方向变化'}],viewed:[0]})
 await s.change('agentDefer',edits)
 const memo=await trail(s)
 assert.equal(memo.items[0].status,'存疑待复核');assert.equal(memo.methods.length,0)
 await s.change('agentPlace',place(stored.id),400)
 await s.stop()
 const second=await fixture(t,root)
 const restored=await second.call('job',{id:j.id})
 assert.equal(restored.deferred.entries[0].point,'复查方向变化')
 assert.equal(restored.deferred.manual,true);assert.deepEqual(restored.deferred.nodeIds,[])
 const id=(await second.change('agentApprove',{...edits,memory:restored.memory})).result.id
 assert.equal(id,stored.id)
 const f=(await second.get()).resources.find(x=>x.id===id)
 assert.deepEqual(f.nodeIds,[]);assert.equal(f.agent.segments[0].quote,subject)
 await second.change('agentPlace',place(id))
 assert.equal((await trail(second)).items[1].status,'已有新审核')
})
test('未命中可以通过，强语义分也不能凭标题、生成文字或以往审核给无关原文贴标签',async t=>{
 const s=await fixture(t,undefined,{readers:{...dummy,match:async(q,n)=>q.map(()=>n.map(()=>.99))}})
 const item=await retrieve(s,'明天上午九点集合，请带水和雨伞。',{title:subject,goal:subject})
 assert.deepEqual(item.autoIds,[])
 const id=(await s.change('agentApprove',accept(item))).result.id
 await s.change('agentPlace',place(id))
 assert.equal((await trail(s)).items[0].status,'仅记录通过')
 const x=await retrieve(s,subject)
 assert.ok(x.autoIds.includes('skill1')&&x.autoIds.length<=3)
 assert.ok(x.matched.every(m=>x.lines[m.index]&&m.reason))
 const mod=await s.call('settings',{part:'skill',revision:0,data:{...(await s.call('state')).config.skill,link:false}})
 const off=await retrieve(s,subject+'检查动作。',{revision:mod.config.revision})
 assert.deepEqual(off.autoIds,[]);assert.equal(off.graphMethod,'自动关联已关闭')
})
test('单次审核不产生方法，重复复核只算一份，分歧不加权，排除或停用后旧建议不能提交',async t=>{
 const s=await fixture(t)
 const first=await retrieve(s,subject+'街道。')
 const id=(await s.change('agentApprove',checked(first))).result.id
 const change={id,nodeIds:first.autoIds,purpose:'知识讲解',format:'文本',reviewMethod:'回看片段',reviewNote:'只供本机教师复核。',recheck:true}
 await s.change('kbAssign',change)
 const second=await retrieve(s,subject+'商店。')
 assert.equal(second.hints.length,0)
 assert.ok(second.matched.every(m=>!m.history))
 const before=(await trail(s)).items
 assert.equal(before.length,2);assert.equal(before[1].status,'已有新审核')
 await s.change('agentApprove',checked(second,{nodeIds:second.autoIds.filter(x=>x!=='skill1')}))
 const third=await retrieve(s,subject+'操场。')
 assert.deepEqual(third.hints,[{method:'回看片段',count:2}])
 const conflict=third.matched.find(m=>m.id==='skill1')
 assert.equal(conflict.conflict,true)
 assert.match(conflict.history,/1 份保留，1 份移除/)
 assert.deepEqual(conflict.examples.map(x=>x.kept),[false,true])
 assert.equal(conflict.examples[1].note,'只供本机教师复核。')
 const knowledge=third.matched.find(m=>m.id==='knowledge1')
 assert.match(knowledge.history,/2 份/)
 const note=(await trail(s)).items[0]
 await s.change('agentMemory',{review:before[1].id,exclude:true},400)
 await s.change('agentMemory',{review:note.id,exclude:true,reason:'误把比较镜头当作演示。'})
 await s.change('agentApprove',accept(third),400)
 const again=await s.call('job',{id:third.id})
 assert.deepEqual(again.hints,[]);assert.ok(again.matched.every(m=>!m.history&&!m.examples.length))
 assert.equal((await trail(s)).items[0].changes[0].reason,'误把比较镜头当作演示。')
 await s.change('agentMemory',{review:note.id,exclude:false})
 await s.change('agentMemory',{pause:true})
 assert.equal((await trail(s)).paused,true)
 const stopped=await s.call('job',{id:third.id})
 assert.deepEqual(stopped.hints,[]);assert.ok(stopped.matched.every(m=>!m.history))
 await s.change('agentMemory',{pause:false})
 const resumed=await s.call('job',{id:third.id})
 assert.ok(resumed.matched.find(m=>m.id==='skill1').conflict)
 await s.change('agentApprove',checked(resumed,{excludeMemory:true}))
 assert.equal((await trail(s)).items[0].status,'不参与参考')
 const other=(await s.change('create',{name:'镜头语言'})).result.course
 assert.equal((await trail(s,other)).items.length,0)
 const independent=await retrieve(s,subject+'操场。',{course:other})
 assert.deepEqual(independent.hints,[])
 await s.change('agentMemory',{review:note.id,exclude:true},400,{course:other,classId:''})
 assert.equal((await s.send('memory',{user:'li',course:'c1'})).status,400)
 for(const role of ['li','screen','admin','teacher'])assert.doesNotMatch(JSON.stringify(await s.get(role)),/只供本机教师复核|误把比较镜头|agentReviews/)
 await s.change('revokeResource',{id})
 assert.equal((await trail(s)).items.find(e=>e.id===before[0].id).status,'原件不可用')
})

test('复核可改写知识点和节点，保留原件出处和既有课次，不把旧结论重复计入',async t=>{
 const root=temp(t),s=await fixture(t,root)
 const j=await retrieve(s,subject)
 const id=(await s.change('agentApprove',checked(j))).result.id
 await s.change('agentPlace',place(id))
 await s.change('publish',{})
 const earlier=await s.get()
 const original=earlier.resources.find(f=>f.id===id).agent.segments[0]
 const patch={id,ticket:j.ticket,graph:j.graph,nodeIds:[],format:'文本',purpose:'知识讲解',
  points:['原片中先核对镜像，再画出运动轴线。'],reviewMethod:'对照课程标准',reviewNote:'重新核实方向变化。',viewed:[-1,0,0,78]}
 for(const extra of [{points:[]},{points:['']},{ticket:''},{graph:'legacy'},{nodeIds:['missing']}]){
  await s.change('agentCorrect',{...patch,...extra},400)
 }
 assert.equal((await s.get()).revision,earlier.revision)
 await s.change('agentCorrect',patch)
 const after=await s.get(),f=after.resources.find(x=>x.id===id)
 assert.deepEqual(f.nodeIds,[])
 assert.deepEqual(f.agent.segments[0],{...original,point:patch.points[0]})
 assert.deepEqual(after.releases,earlier.releases);assert.deepEqual(after.draft,earlier.draft)
 const e=(await trail(s)).items[0]
 assert.deepEqual(e.viewed,[0])
 assert.equal(e.points.changes[0].before,original.point)
 assert.equal(e.points.changes[0].after,patch.points[0])
 assert.deepEqual(e.operations,['定位原文','改写知识点','调整图谱关联'])
 await s.change('agentMemory',{review:e.id,exclude:true})
 await s.stop()
 const a=await fixture(t,root)
 const history=await trail(a)
 assert.equal(history.items[0].status,'不参与参考')
 assert.equal(history.items[1].status,'已有新审核')
 assert.deepEqual(history.methods,[])
 assert.equal((await a.get()).resources.find(x=>x.id===id).agent.segments[0].point,patch.points[0])
})
test('相同内容、同一原件不累计，过时方法与变化的节点停止影响排序，当前原文始终决定资格',async()=>{
 const memory=require('./agent/memory.cjs'),assoc=require('./agent/association.cjs')
 const c=init().courses[0],now='2026-06-02T12:00:00Z'
 c.atlas=L.graph(c)
 const add=(suffix,key,remark,at)=>{
  const j={id:suffix,assets:[{key}],lines:X.plain(remark),points:[],autoIds:[],format:'文本',course:c.id}
  const f={id:'r'+suffix,nodeIds:['knowledge1'],agent:{segments:[],accepted:at,assetKey:key}}
  c.resources.push(f)
  memory.record(c,j,f,[],{reviewMethod:'对照课程标准'},at,'approve')
  return j
 }
 add('1','a',subject+'上街！',now)
 add('2','b',subject+'上街。',now)
 add('3','b',subject+'不同注解。',now)
 assert.equal(memory.summarize(c,now).methods[0].count,1)
 add('4','c',subject+'公园。',now)
 const j={id:'5',course:c.id,assets:[{key:'d'}],lines:X.plain(subject+'教室。'),suggest:true}
 const votes=memory.experience(c,j,now)
 assert.equal(votes.votes.get('knowledge1').yes,2)
 const base=[{id:'skill1',score:1.03,strong:true},{id:'knowledge1',score:1,strong:true}]
 assert.deepEqual(assoc.decide(j,c,base,now).autoIds,['knowledge1','skill1'])
 assert.equal(base[1].score,1)
 assert.deepEqual(assoc.decide(j,c,[{id:'knowledge1',score:1,strong:false}],now).autoIds,[])
 assert.deepEqual(assoc.decide(j,c,[],now).autoIds,[])
 assert.deepEqual(memory.experience(c,j,'2027-01-20T12:00:00Z').hints,[])
 assert.deepEqual(assoc.decide(j,c,base,'2026-11-20T12:00:00Z').autoIds,['skill1','knowledge1'])
 const before=memory.nodeVersion(c)
 c.atlas.nodes.find(n=>n.id==='knowledge1').fields.action='分析剧本人物动机'
 assert.notEqual(memory.nodeVersion(c),before)
 assert.equal(memory.experience(c,j,now).votes.size,0)
 assert.equal(memory.summarize(c,now).items[0].status,'图谱已变化')
})

const sph='https://weixin.qq.com/sph/Fixture_X1'
const testVideo=Buffer.from('0000ftypisom00000000')
const clipReaders={...dummy,av:async()=>({duration:16,notes:[],lines:[{kind:'字幕',text:'画出运动轴线，核对方向连续性。',start:4,end:10}]})}
function deliver(j,bytes=testVideo,extra={}){
 const meta=Buffer.from(JSON.stringify({user:'teacher',course:j.course,revision:0,licence:true,brain:j.brain,resume:j.id,ticket:j.ticket,
  title:j.title,filename:'clip.mp4',type:'video/mp4',...extra})),head=Buffer.alloc(4)
 head.writeUInt32BE(meta.length)
 return Buffer.concat([head,meta,bytes])
}
const binary={'content-type':'application/octet-stream'}
test('分享加说明不当作原文，保留唯一来源。只拿到预览、说明或伪造字幕不能审核',async t=>{
 let n=0
 const s=await fixture(t,undefined,{transport:async()=>{n++;throw Error('不应访问分享页')}})
 const p={...sample,remark:sph+'\n下载并记录到知识库',captions:'不应成为证据',target:'article'}
 const j=await s.wait((await s.call('start',p)).id)
 assert.equal(j.url,sph);assert.equal(j.status,'waiting');assert.equal(j.format,'视频')
 assert.deepEqual([j.count,j.hasFile,j.autoCount,j.storedAt,n],[0,false,0,undefined,0])
 assert.equal((await s.call('start',{...p,brain:'repeated',url:'https://channels.weixin.qq.com/finder-preview/pages/sph?id=Fixture_X1'})).id,j.id)
 const f=(await s.get()).resources.find(x=>x.agent?.jobId===j.id)
 assert.equal(f.agent.stage,'waiting');assert.deepEqual(f.nodeIds,[])
 assert.ok(!JSON.stringify(await s.get('li')).includes('Fixture_X1'))
 for(const action of ['agentApprove','agentDefer'])await s.change(action,accept(j),400)
 await s.call('start',{...p,resume:j.id,ticket:j.ticket},400)
 assert.equal((await s.send('upload',deliver(j,Buffer.from('<html>只有封面</html>')),binary)).status,400)
 assert.equal((await s.send('upload',deliver(j,testVideo,{ticket:'stale'}),binary)).status,400)
 assert.equal((await s.send('upload',deliver(j,testVideo,{course:'c2'}),binary)).status,400)
 assert.equal((await s.send('upload',deliver(j,testVideo,{licence:false}),binary)).status,400)
 assert.equal((await s.call('job',{id:j.id})).ticket,j.ticket)
 assert.equal(n,0)
})
test('原视频丢失时补件沿用同一记录，课堂指令不进入知识和图谱。只能在教师确认后引用',async t=>{
 const s=await fixture(t,undefined,{readers:clipReaders})
 const j=await s.wait((await s.call('start',{...sample,url:sph,remark:'请整理运动轴线之外的内容。'})).id)
 const upload=await s.send('upload',deliver(j),binary)
 assert.equal(upload.status,200)
 const v=await s.wait((await upload.json()).id)
 assert.deepEqual([v.id,v.url,v.remark,v.source,v.assets[0].kind,v.duration,v.status],[j.id,sph,j.remark,sph,'video',16,'ready'])
 assert.equal(v.points.length,1);assert.ok(v.autoIds.length>0)
 assert.ok(!JSON.stringify(v.lines).includes(j.remark))
 assert.equal((await s.send('upload',deliver(j),binary)).status,400)
 await s.change('agentApprove',accept(j),400)
 const id=(await s.change('agentApprove',accept(v))).result.id
 const f=(await s.get()).resources.find(x=>x.id===id)
 assert.equal(f.source,sph);assert.equal(f.agent.duration,16)
 assert.equal((await s.call('state')).jobs.length,1)
 assert.equal((await s.send('upload',deliver(v),binary)).status,400)
})
test('只修复误识别为纯文字的未审分享，保留时间、编号与原始字节，旧审核失效，重启幂等',async t=>{
 const root=temp(t),db=storage(root),state=init(),c=state.courses[0],note=sph+'\n下载并记录到知识库'
 const asset=db.asset(Buffer.from(note),'text/plain','note.txt')
 const old={...sample,id:'before',key:'legacy',ticket:'old',rev:1,intakeAt:'2026-01-01T00:00:00Z',format:'文本',target:'article',url:'',
  remark:note,title:sph,assets:[asset],status:'ready',points:[{point:sph},{point:'下载并记录到知识库'}],autoIds:['wrong'],lines:[{text:sph}]}
 db.record(old)
 db.record({...old,id:'fixed',key:'approved'})
 db.record({...old,id:'other',key:'other',remark:'原件与备注不同'})
 c.resources.push({...c.resources[0],id:'approved',agent:{jobId:'fixed',accepted:true}})
 db.set('room',state)
 const saved=db.fileOf(asset.key)
 db.close()
 const s=await fixture(t,root)
 const j=await s.call('job',{id:old.id})
 assert.deepEqual([j.id,j.url,j.status,j.remark,j.title,j.rev,j.assets.length,j.points.length,j.autoIds.length],
  [old.id,sph,'waiting',note,'微信视频号 · Fixture_X1',2,0,0,0])
 assert.notEqual(j.ticket,old.ticket)
 assert.equal(fs.readFileSync(saved,'utf8'),note)
 assert.equal((await s.call('state')).jobs.find(x=>x.id==='fixed').status,'ready')
 assert.equal((await s.call('state')).jobs.find(x=>x.id==='other').status,'ready')
 await s.change('agentApprove',accept(old),400)
 assert.equal((await s.call('start',{...sample,url:sph})).id,old.id)
 await s.stop()
 const db2=storage(root)
 assert.equal(db2.job(old.id).intakeAt,old.intakeAt)
 db2.forget('other');db2.forget('fixed');assert.ok(fs.existsSync(saved))
 db2.close()
 const again=await fixture(t,root)
 assert.equal((await again.call('job',{id:old.id})).ticket,j.ticket)
 await again.call('forget',{id:old.id,ticket:j.ticket})
 assert.ok(!fs.existsSync(saved))
})

test('WorkBuddy 仅接收匹配且完整的本地案例，拒绝任意路径、软链接、硬链接和未完成下载',async t=>{
 const root=temp(t),{receiver}=require('./agent/workbuddy.cjs'),inbox=receiver(root,100)
 const dir=inbox.folder(sph)
 assert.equal((await inbox.load(sph)).buf,undefined)
 const meta=path.join(dir,'原始数据.json'),file='视频_示例_作者.mp4',good={platform:'微信视频号',sph_id:'Fixture_X1',share_url:sph,video_file:file}
 const target=path.join(dir,file),save=patch=>fs.writeFileSync(meta,JSON.stringify({...good,...patch}))
 const outside=path.join(root,'fixture.mp4')
 fs.writeFileSync(outside,testVideo)
 for(const wrong of [{sph_id:'other'},{video_file:'../../fixture.mp4'},{share_url:sph+'b'},{video_file:''}]){
  save(wrong)
  assert.ok(!(await inbox.load(sph)).buf)
 }
 save({})
 fs.symlinkSync(outside,target)
 assert.ok(!(await inbox.load(sph)).buf)
 fs.unlinkSync(target)
 fs.linkSync(outside,target)
 assert.ok(!(await inbox.load(sph)).buf)
 fs.unlinkSync(target)
 fs.writeFileSync(target,Buffer.alloc(0))
 assert.ok(!(await inbox.load(sph)).buf)
 fs.writeFileSync(target,Buffer.alloc(101))
 assert.ok(!(await inbox.load(sph)).buf)
 fs.writeFileSync(target,Buffer.from('<html>描述</html>'))
 assert.ok(!(await inbox.load(sph)).buf)
 fs.writeFileSync(target,testVideo)
 const match=await inbox.load(sph)
 assert.deepEqual(match.buf,testVideo)
 assert.ok(!(await inbox.load(sph,match.stamp)).buf)
 const redirected=path.join(root,'second')
 fs.renameSync(dir,redirected)
 fs.symlinkSync(redirected,dir)
 assert.ok(!(await inbox.load(sph)).buf)
})
test('本机启动后接收已授权的 WorkBuddy 案例，保留原来源，元数据与临时地址不进入任务或教学证据',async t=>{
 const root=temp(t),options={readers:clipReaders,transport:async()=>{throw Error('测试中禁止联网')}}
 const s=await fixture(t,root,options),j=await s.wait((await s.call('start',{...sample,url:sph})).id)
 await s.stop()
 const dir=j.outDir,file='视频_标题_教师.mp4'
 fs.mkdirSync(dir,{recursive:true})
 fs.writeFileSync(path.join(dir,file),testVideo)
 fs.writeFileSync(path.join(dir,'原始数据.json'),JSON.stringify({platform:'微信视频号',sph_id:'Fixture_X1',
  share_url:sph,video_file:file,video_url:'https://example.org/private-temporary',description:'不作为证据',preview_raw:{private:'do-not-import'}}))
 const a=await fixture(t,root,options)
 let v
 for(let i=0;i<65;i++){
  v=await a.wait(j.id)
  if(v.status!=='waiting')break
  await delay(15)
 }
 assert.deepEqual([v.id,v.origin,v.url,v.source,v.status,v.duration],[j.id,'WorkBuddy',sph,sph,'ready',16])
 assert.equal(v.rev,j.rev+1)
 assert.ok(!JSON.stringify(v).match(/private-temporary|不作为证据|do-not-import/))
 assert.ok(!JSON.stringify(v.lines).includes(sample.remark))
 assert.equal((await a.call('state')).jobs.length,1)
 await a.call('receive',{course:j.course,id:j.id,ticket:j.ticket},400)
 assert.ok(fs.existsSync(path.join(dir,file)))
})
test('公开原片自动下载。错误的内容类型、预览和音轨不能入库，临时补件地址不持久化',async t=>{
 const clip='https://cdn.example.org/movie.mp4',calls=[]
 const transport=async url=>{
  calls.push(url)
  const raw=(mime,buf)=>({headers:{'content-type':mime},url,data:Buffer.from(buf)})
  if(url===clip)return raw('application/octet-stream',testVideo)
  if(url.endsWith('bad.mp4'))return raw('video/mp4','<html>只有预览</html>')
  if(url.endsWith('audio.mp4'))return raw('video/mp4','0000ftypisom-no-video')
  return raw('text/html','<html><head><meta property="og:video:secure_url" content="'+clip+'"></head><body>这行说明不是证据</body></html>')
 }
 const s=await fixture(t,undefined,{transport,readers:{...clipReaders,av:async args=>{
  if(fs.readFileSync(args.file).toString().endsWith('-no-video'))throw Error('缺少视频轨道。')
  return clipReaders.av(args)
 }}})
 const old=await s.wait((await s.call('start',{...sample,url:sph})).id)
 let prev=old
 const fill=(j,mediaURL)=>({...sample,resume:j.id,ticket:j.ticket,mediaURL})
 for(const bad of ['https://127.0.0.1/v.mp4','https://media.example.org/m.mp4?token=discard',sph])
  await s.call('start',fill(old,bad),400)
 assert.equal(calls.length,0)
 for(const kind of ['bad','audio']){
  prev=await s.wait((await s.call('start',fill(prev,'https://cdn.example.org/'+kind+'.mp4'))).id)
  assert.equal(prev.status,'waiting');assert.equal(prev.hasFile,false);assert.equal(prev.count,0)
  assert.ok(!prev.storedAt)
 }
 const ok=await s.wait((await s.call('start',fill(prev,clip))).id)
 assert.equal(ok.source,sph);assert.equal(ok.status,'ready');assert.equal(ok.points.length,1)
 assert.ok(!JSON.stringify(ok).includes(clip))
 const direct=await s.wait((await s.call('start',{...sample,url:clip})).id)
 assert.equal(direct.status,'ready');assert.equal(direct.target,'video')
 const page='https://example.org/article'
 const article=await s.wait((await s.call('start',{...sample,target:'video',url:page})).id)
 assert.equal(article.status,'ready');assert.equal(article.assets.length,1);assert.equal(article.assets[0].kind,'video')
 assert.deepEqual(calls.slice(-2),[page,clip])
 assert.ok(!JSON.stringify(article.lines).includes('这行说明'))
 assert.deepEqual(X.article('<script type="application/ld+json">{"@type":"VideoObject","contentUrl":"'+clip+'"}</script>',page).media,[clip])
 assert.deepEqual(X.article('<meta property="og:video" content="https://127.0.0.1/x.mp4">',page).media,[])
})

const survey=require('./agent/survey.cjs'),chat=require('./survey-chat.js'),Q=require('./questionnaire.js')
const sampleSurvey=()=>Q.cleanPlan({title:'学情',intro:'开课',allowEdit:true,items:[
 Q.field('section','q0','基础'),Q.field('single','q1','你如何练习？'),
 {...Q.field('long','q2','理由？'),when:{id:'q1',equals:'选项二'}},Q.field('short','q3','需要哪些帮助？')
]})
test('问卷修改清单保留未改项和稳定标识，结构变动不把整份问卷误报为移动',()=>{
 const base=sampleSurvey(),copy=structuredClone(base)
 const edits=[
  {op:'cover',patch:{intro:'不计入成绩'}},
  {op:'update',id:'q1',patch:{options:['每周','每天'],required:true}},
  {op:'update',id:'q2',patch:{type:'short',when:{id:'q1',equals:'每天'}}},
  {op:'move',id:'q3',after:'q0'},
  {op:'add',question:{type:'matrix',title:'学习情况',options:['经常','偶尔'],rows:['复习','练习']}}
 ]
 const {plan}=survey.proposal(base,'```json\n'+JSON.stringify({changes:edits})+'\n```')
 assert.deepEqual(base,copy)
 assert.deepEqual(plan.items.slice(0,4).map(q=>q.id),['q0','q3','q1','q2'])
 assert.match(plan.items.at(-1).id,/^q[a-z0-9-]+$/)
 assert.equal(plan.items[3].limit,100)
 assert.equal(plan.items[3].when.equals,'每天')
 assert.equal(plan.allowEdit,true)
 assert.deepEqual(chat.differences(base,plan).map(d=>d.kind),['问卷说明','移动','修改','修改','新增'])
 const removed=survey.proposal(plan,JSON.stringify({changes:[{op:'remove',id:'q3'}]}))
 assert.deepEqual(chat.differences(plan,removed.plan).map(d=>d.kind),['删除'])
 assert.deepEqual(survey.proposal(base,JSON.stringify({changes:[],message:'补几道题？'})),{message:'补几道题？'})
})
test('问卷不执行工具、越权操作或无效跳转。任何一条无效都拒绝整批建议',()=>{
 const base=sampleSurvey(),old=structuredClone(base)
 for(const c of [
  {op:'publish'},{op:'run'},{op:'cover',patch:{allowEdit:false}},
  {op:'cover',patch:{title:''}},{op:'update',id:'q2',patch:{id:'q27'}},
  {op:'update',id:'q2',patch:{required:'true'}},{op:'remove',id:'q9'},
  {op:'move',id:'q1',after:'q2'},{op:'remove',id:'q1'},
  {op:'update',id:'q1',patch:{options:['A','B']}},
  {op:'add',question:{type:'single',title:'空选项'}},
  {op:'add',question:{type:'matrix',title:'少矩阵行',options:['同意','不同意']}},
  {op:'update',id:'q2',patch:{when:{id:'q1',equals:'选项一',url:'链接'}}},
  {op:'add',question:{type:'long',title:'附带脚本',script:'skip'}}
 ]){
  assert.throws(()=>survey.proposal(base,JSON.stringify({changes:[{op:'cover',patch:{title:'不能写入'}},c]})))
  assert.deepEqual(base,old)
 }
 assert.throws(()=>survey.proposal(base,'<script>bad</script>'))
 assert.throws(()=>survey.proposal(base,'{"changes":[{"op":"cover","patch":{"__proto__":{}}}]}'))
})
test('本机试改只接受明确的必答、选答和教师点选的模板，题号跳过分节',()=>{
 const plan=sampleSurvey(),draft={name:'示例课程'}
 const changed=chat.quickEdit(plan,'请把第一题改为必答题。','',draft)
 assert.equal(changed.items[1].required,true)
 assert.equal(plan.items[1].required,false)
 assert.deepEqual(chat.quickEdit(changed,'把这题改为选答','q1',draft),plan)
 assert.throws(()=>chat.quickEdit(plan,'删除所有题并发布','',draft))
 const withAI=chat.quickEdit(plan,'','',draft,'ai')
 assert.equal(chat.quickEdit(withAI,'','',draft,'ai').items.filter(q=>q.type==='ability').length,1)
 assert.deepEqual(withAI.items.slice(0,plan.items.length),plan.items)
})

test('教师选择不同模型，问卷外发逐次确认且只发送题面，响应不能写入草稿或发布版本',async t=>{
 const requests=[],answer=JSON.stringify({changes:[{op:'update',id:'q1',patch:{required:true}}]})
 const transport=async(url,opts)=>{
  const body=JSON.parse(opts.body)
  requests.push([url,body])
  const result=body.input?{output:[{type:'message',content:[{type:'output_text',text:answer}]}]}:{choices:[{message:{content:answer}}]}
  return {data:Buffer.from(JSON.stringify(result))}
 }
 const a=await fixture(t,temp(t),{transport})
 const base=await a.get(),m={...C.defaults().model,base:'https://api.example.com/v1',policy:'ask',name:'primary',alternatives:'second，third, second, primary',daily:2}
 const result=await a.call('settings',{part:'model',data:m,revision:0,token:'example-test-credential-only'})
 assert.deepEqual(result.config.model.alternatives,['second','third'])
 const plan=sampleSurvey()
 plan.answers=[{name:'答题者'}];plan.items[1].extra='学生姓名'
 const data={course:'c1',revision:1,consented:true,approved:true,address:m.base,model:'second',focus:'q1',plan,input:'改成必答',student:'私人档案'}
 for(const p of [{user:'s1'},{approved:false},{consented:false},{course:'missing'},{revision:0},{focus:'none'},{address:'https://other.example.com'},{model:'unknown'},{input:' '}])
  await a.call('survey-edit',{...data,...p},400)
 assert.equal(requests.length,0)
 const first=await a.call('survey-edit',data)
 assert.equal(first.used,1)
 assert.equal(first.plan.items[1].required,true)
 assert.equal(first.plan.allowEdit,true)
 assert.equal(requests[0][0],m.base+'/chat/completions')
 assert.equal(requests[0][1].model,'second')
 const sent=JSON.parse(requests[0][1].messages[1].content)
 assert.deepEqual(Object.keys(sent).sort(),['draft','focus','request'])
 assert.deepEqual(Object.keys(sent.draft).sort(),['intro','items','title'])
 assert.doesNotMatch(JSON.stringify([first,requests]),/答题者|学生姓名|私人档案|example-test-credential-only/)
 await a.call('settings',{part:'model',data:{...m,format:'responses'},revision:1})
 const second=await a.call('survey-edit',{...data,revision:2,model:'third'})
 assert.equal(requests[1][0],m.base+'/responses')
 assert.equal(requests[1][1].store,false)
 assert.equal(requests[1][1].model,'third')
 assert.deepEqual(second.plan,first.plan)
 await a.call('survey-edit',{...data,revision:2},400)
 assert.equal(requests.length,2)
 const end=await a.get()
 for(const key of ['revision','formDrafts','campaigns','formAnswers'])assert.deepEqual(end[key],base[key])
})
test('语音与问卷分开授权。本机听写不传音频，API 只发转码后音频，均不产生资源任务',async t=>{
 const requests=[],samples=[]
 const readers={capabilities:{ffmpeg:true,languages:['zh_CN']},async dictate(raw,opts){
  samples.push(raw.toString())
  assert.equal(opts.lang,'zh-CN')
  if(opts.transcribe)return (await opts.transcribe(Buffer.from('encoded-audio')))[0].text
  return '识别后待修改'
 }}
 const transport=async(url,opts)=>{
  requests.push([url,opts.body.toString()])
  return {data:Buffer.from('{"text":"模型语音结果"}')}
 }
 const a=await fixture(t,temp(t),{readers,transport})
 const speak=async(p,code=200)=>{
  const b=Buffer.from(JSON.stringify({user:'teacher',course:'c1',input:'绝不发送的问卷',consented:true,mode:'native',revision:0,...p}))
  const size=Buffer.alloc(4);size.writeUInt32BE(b.length)
  const r=await a.send('survey-voice',Buffer.concat([size,b,Buffer.from('original-audio')]),{'content-type':'application/octet-stream'})
  const out=await r.json();assert.equal(r.status,code,out.error);return out
 }
 await speak({user:'s2'},400)
 await speak({mode:'api'},400)
 assert.equal((await speak({})).text,'识别后待修改')
 assert.equal(requests.length,0)
 const m={...C.defaults().model,base:'https://api.example.com/v1',policy:'ask',asr:'test-voice'}
 await a.call('settings',{part:'model',data:m,revision:0})
 await a.call('settings',{part:'voice',revision:1,data:{dictation:'api',lang:'zh-CN'}})
 const args={revision:2,address:m.base,mode:'api',model:m.asr}
 await speak(args,400)
 await speak({...args,approved:true,model:'different'},400)
 await speak({...args,approved:true,mode:'native'},400)
 const out=await speak({...args,approved:true})
 assert.equal(out.text,'模型语音结果')
 assert.equal(out.used,1)
 assert.equal(requests[0][0],m.base+'/audio/transcriptions')
 assert.match(requests[0][1],/encoded-audio/)
 assert.doesNotMatch(requests[0][1],/original-audio|绝不发送的问卷/)
 assert.equal(samples.length,2)
 assert.deepEqual((await a.call('state',{})).jobs,[])
})

test('连接测试仅使用当前输入，不落盘、不替换现有连接，地址改变时绝不沿用旧密钥',async t=>{
 const root=temp(t),seen=[],headers=[]
 const transport=async(url,opts)=>{
  seen.push([url,opts.method,opts.body?JSON.parse(opts.body):null])
  headers.push(opts.headers.authorization)
  const out=url.endsWith('/models')?{data:[{id:'writing'},{id:'writing'},{id:'second'},{id:''},{id:'bad\nid'},{id:'temporary-test-only'}]}:
    url.endsWith('/responses')?{output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]}:{choices:[{message:{content:'OK'}}]}
  return {data:Buffer.from(JSON.stringify(out)),httpStatus:200}
 }
 const s=await fixture(t,root,{transport})
 const m={...C.defaults().model,name:'original',base:'http://127.0.0.1:8901/v1'}
 const empty=await s.call('settings',{part:'model',data:C.defaults().model,token:'sample-only',revision:0},400)
 assert.match(empty.error,/根地址/)
 assert.equal((await s.call('state',{})).config.revision,0)
 const saved=await s.call('settings',{part:'model',data:m,revision:0,token:'saved-test-only'})
 const opts={consented:true,revision:1,address:m.base,policy:'local',name:'new',format:'chat'}
 const test=(p={},code=200)=>s.call('model-probe',{...opts,...p},code)
 for(const p of [{revision:0},{user:'s1'},{consented:false},{address:''},{address:s.origin},
  {address:'https://api.example.com/v1'},{address:'https://api.example.com/v1',policy:'ask'},
  {policy:'off'},{format:'unknown'},{address:m.base+'/chat/completions'},{clear:true,token:'cannot-save'}])await test(p,400)
 assert.equal(seen.length,0)
 const list=await test({name:'',token:'temporary-test-only'})
 assert.deepEqual(list.models,['writing','second'])
 assert.equal(list.kind,'list')
 const text=await test({input:'学生答案',plan:{title:'私人题目'}})
 assert.equal(text.kind,'text');assert.equal(text.passed,true);assert.equal(text.httpStatus,200)
 assert.ok(text.ms>=0)
 const external=await test({policy:'ask',address:'https://api.example.com/v1',approved:true,format:'responses'})
 assert.equal(external.passed,true)
 await test({address:m.base+'/different'})
 await test({clear:true})
 await test({name:'original'})
 assert.deepEqual(headers,['Bearer temporary-test-only','Bearer saved-test-only',undefined,undefined,undefined,'Bearer saved-test-only'])
 assert.deepEqual(seen[0],[m.base+'/models','GET',null])
 assert.equal(seen[1][0],m.base+'/chat/completions')
 assert.equal(seen[1][2].messages[1].content,'OK')
 assert.equal(seen[2][0],'https://api.example.com/v1/responses')
 assert.equal(seen[2][2].store,false)
 const after=await s.call('state',{})
 assert.deepEqual(after.config,saved.config)
 assert.equal(after.used,6)
 assert.deepEqual(after.jobs,[])
 assert.doesNotMatch(JSON.stringify([after,seen,list,text,external]),/saved-test-only|temporary-test-only|私人题目|学生答案/)
 await s.stop()
 const db=fs.readFileSync(path.join(root,'local.sqlite'))
 assert.ok(!db.includes('saved-test-only')&&!db.includes('temporary-test-only'))
})
test('连接诊断区分鉴权、地址、限流和空响应，不回显服务返回的私密内容，遵守每日上限',async t=>{
 let count=0
 const s=await fixture(t,temp(t),{transport:async url=>{
  count++
  const code=Number(url.split('/')[3])
  if(code!==200)throw Object.assign(Error('raw-provider-content'),{httpStatus:code})
  return {httpStatus:200,data:Buffer.from('{"error":"raw-provider-content"}')}
 }})
 await s.call('settings',{revision:0,part:'model',data:{...C.defaults().model,daily:5}})
 const test=(n,code=200)=>s.call('model-probe',{revision:1,address:'http://127.0.0.1:8901/'+n,policy:'local',format:'chat',name:'example',consented:true},code)
 for(const [n,hint] of [[401,/密钥/],[403,/拒绝/],[404,/根地址/],[429,/限流/],[200,/可用文字/]]){
  const r=await test(n)
  assert.equal(r.passed,false)
  assert.equal(r.httpStatus,n)
  assert.match(r.message,hint)
  assert.doesNotMatch(JSON.stringify(r),/raw-provider-content/)
 }
 assert.match((await test(200,400)).error,/上限/)
 assert.equal(count,5)
})

test('国内外各五家预设保持独立，兼容根地址末尾的斜线，自定义地址不误匹配',()=>{
 const {providers,providerAt}=require('./agent/settings.js')
 assert.equal(providers.length,10)
 for(const region of ['国内','国外'])assert.equal(providers.filter(p=>p.region===region).length,5)
 assert.equal(new Set(providers.map(p=>p.base)).size,providers.length)
 for(const p of providers){
  assert.equal(providerAt(' '+p.base+'/ '),p)
  assert.equal(providerAt(p.base+'/other'),undefined)
  assert.equal(new URL(p.docs).protocol,'https:')
  assert.equal(new URL(p.base).protocol,'https:')
  assert.ok(p.example&&p.note)
  const cfg=C.normalize(C.defaults(),'model',{...C.defaults().model,base:p.base,name:p.example,format:p.format,policy:'ask'})
  assert.equal(cfg.model.base,p.base)
  assert.equal(cfg.model.name,p.example)
  assert.equal(cfg.model.format,p.format)
  assert.ok(C.permitsModel(cfg.model))
 }
 assert.equal(providerAt('http://127.0.0.1:11434/v1'),undefined)
 assert.equal(providerAt(''),undefined)
})
test('十个预设分别确认后按协议请求模型列表和文字测试，不带其他服务的密钥（模拟传输）',async()=>{
 const {providers}=require('./agent/settings.js')
 const {probe}=require('./agent/connection.cjs')
 const urls=new Map([
  ['DeepSeek','https://api.deepseek.com/chat/completions'],
  ['通义千问','https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions'],
  ['智谱 GLM','https://open.bigmodel.cn/api/paas/v4/chat/completions'],
  ['Kimi','https://api.moonshot.cn/v1/chat/completions'],
  ['豆包','https://ark.cn-beijing.volces.com/api/v3/chat/completions'],
  ['OpenAI','https://api.openai.com/v1/responses'],
  ['Gemini','https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'],
  ['Claude','https://api.anthropic.com/v1/chat/completions'],
  ['Grok','https://api.grok.com/v1/responses'],
  ['Mistral','https://api.mistral.ai/openai/v1/chat/completions']
 ])
 const cfg=C.defaults()
 let spent=0
 for(const p of providers){
  const sent=[]
  const opts={signal:new AbortController().signal,spend:()=>spent++,transport:async(url,o)=>{
   sent.push([url,o.method,o.headers.authorization,o.body?JSON.parse(o.body):null])
   const body=o.method==='GET'?{data:[{id:p.example}]}:url.endsWith('/responses')?
    {output:[{type:'message',content:[{type:'output_text',text:'OK'}]}]}:{choices:[{message:{content:'OK'}}]}
   return {httpStatus:200,data:Buffer.from(JSON.stringify(body))}
  }}
  const args={address:p.base+'/',policy:'ask',name:p.example,format:p.format,consented:true,approved:true}
  const run=patch=>probe({...args,...patch},cfg,'other-service-only',opts)
  await assert.rejects(run({approved:false}),/确认/)
  await assert.rejects(run({policy:'off'}),/停用/)
  await assert.rejects(run({policy:'local'}),/外部接口/)
  assert.deepEqual(sent,[])
  await assert.rejects(run({name:''}),/密钥/)
  await assert.rejects(run({}),/密钥/)
  assert.equal(sent.length,0)
  const list=await run({name:'',token:'fixture-only'})
  assert.deepEqual(list.models,[p.example])
  assert.deepEqual(sent[0],[p.base+'/models','GET','Bearer fixture-only',null])
  assert.equal((await run({token:'fixture-only'})).passed,true,p.label)
  assert.deepEqual(sent[1].slice(0,3),[urls.get(p.label),'POST','Bearer fixture-only'])
  const body=sent[1][3]
  assert.equal(body.model,p.example)
  assert.equal(body.messages?.[1].content??body.input[0].content[0].text,'OK')
  assert.equal(sent.length,2)
 }
 assert.equal(spent,20)
})

function fakeVault(){
 const slots=new Map()
 return {slots,get:id=>slots.get(id),put:(id,value)=>slots.set(id,value),remove:id=>slots.delete(id)}
}
test('API 可先保存服务和凭据，待选择模型时不触发正式调用。未勾选钥匙串则保持仅内存',async t=>{
 const root=temp(t),keychain=fakeVault(),urls=[]
 const transport=async(url,opts)=>{
  urls.push(url)
  assert.equal(opts.headers.authorization,'Bearer local-fixture')
  return {httpStatus:200,data:Buffer.from('{"data":[{"id":"opt-in"}]}')}
 }
 const a=await fixture(t,root,{keychain,transport}),base='https://api.example.com/v1'
 const data={...C.defaults().model,base,policy:'ask'}
 const state=await a.call('settings',{part:'model',revision:0,token:'local-fixture',data:{...data,remembered:true}})
 assert.ok(state.hasModel&&!state.canModel)
 assert.equal(state.config.model.name,'')
 assert.ok(state.config.model.savedAt)
 assert.equal(state.modelAccess.remembered,false)
 assert.equal(keychain.slots.size,0)
 await a.call('model-test',{revision:1,address:base,consented:true},400)
 await a.call('start',{...sample,revision:1,model:true,sensitive:false,approvedBase:base},400)
 assert.deepEqual(urls,[])
 const probe=await a.call('model-probe',{revision:1,address:base,name:'',approved:true,consented:true,policy:'ask',format:'chat'})
 assert.deepEqual(probe.models,['opt-in'])
 assert.deepEqual(urls,[base+'/models'])
 await a.stop()
 const b=await fixture(t,root,{keychain,transport})
 const saved=await b.call('state')
 assert.equal(saved.config.model.base,base)
 assert.equal(saved.hasModel,false)
 assert.equal(saved.canModel,false)
 await b.call('settings',{part:'model',data:{...data,base:base+'/chat/completions'},revision:1},400)
})
test('本机钥匙串需明确勾选，重启后可用、不会回显，修订模型保留，同一主机换路径不带走凭据',async t=>{
 const root=temp(t),keychain=fakeVault(),seen=[],value='fixture-'+randomUUID()
 const transport=async(url,o)=>{
  seen.push([url,o.headers.authorization===('Bearer '+value)])
  return {httpStatus:200,data:Buffer.from('{"choices":[{"message":{"content":"OK"}}]}')}
 }
 const base='https://api.example.com/v1',data={...C.defaults().model,base,policy:'ask',name:'trial'}
 const a=await fixture(t,root,{keychain,transport})
 const state=await a.call('settings',{part:'model',data,token:value,remember:true,revision:0})
 assert.ok(state.modelAccess.available&&state.modelAccess.remembered&&state.hasModel)
 assert.equal(keychain.slots.size,1)
 assert.ok(!JSON.stringify(state).includes(value))
 await a.stop()
 const b=await fixture(t,root,{keychain,transport}),reopened=await b.call('state')
 assert.ok(reopened.hasModel&&reopened.modelAccess.remembered&&!reopened.modelAccess.locked)
 assert.ok(!JSON.stringify(reopened).includes(value))
 const probe={address:base,policy:'ask',consented:true,approved:true,name:'trial',format:'chat',revision:1}
 await b.call('model-probe',probe)
 await b.call('model-probe',{...probe,address:base+'/different'})
 assert.deepEqual(seen,[[base+'/chat/completions',true],[base+'/different/chat/completions',false]])
 const edited=await b.call('settings',{part:'model',data:{...data,name:'other'},revision:1})
 assert.ok(edited.hasModel&&edited.modelAccess.remembered)
 const switched=await b.call('settings',{part:'model',data:{...data,base:base+'/other'},revision:2})
 assert.ok(!switched.hasModel&&!switched.modelAccess.remembered)
 assert.equal(keychain.slots.size,0)
 await b.stop()
 for(const name of fs.readdirSync(root).filter(x=>x.startsWith('local.sqlite')))assert.ok(!fs.readFileSync(path.join(root,name)).includes(value))
})
test('钥匙串保存失败或锁定不伪报成功，重新输入后可移除，也可切回会话内使用',async t=>{
 const root=temp(t),keychain=fakeVault()
 const base='https://api.example.com/v1',data={...C.defaults().model,base,name:'sample',policy:'ask'}
 const args={part:'model',data,token:'fixture-key',remember:true,revision:0}
 const broken=()=>{throw Error('fixture-key')}
 const a=await fixture(t,root,{keychain:{...keychain,put:broken}})
 const fail=await a.call('settings',args,400)
 assert.match(fail.error,/未保存/)
 assert.doesNotMatch(fail.error,/fixture-key/)
 assert.equal((await a.call('state')).config.revision,0)
 await a.stop()
 const b=await fixture(t,root,{keychain})
 await b.call('settings',args)
 await b.stop()
 const c=await fixture(t,root,{keychain:{...keychain,get:broken}})
 const locked=await c.call('state')
 assert.ok(locked.modelAccess.locked&&!locked.hasModel&&!locked.modelAccess.remembered)
 await c.call('settings',{...args,token:'',revision:1},400)
 assert.equal(keychain.slots.size,1)
 const reset=await c.call('settings',{...args,token:'replace',revision:1})
 assert.ok(reset.hasModel&&!reset.modelAccess.locked)
 const once=await c.call('settings',{part:'model',data,remember:false,revision:2})
 assert.ok(once.hasModel&&!once.modelAccess.remembered)
 assert.equal(keychain.slots.size,0)
 await c.call('settings',{...args,revision:3})
 const off=await c.call('settings',{part:'model',clear:true,remember:true,data,revision:4})
 assert.equal(keychain.slots.size,0)
 assert.ok(!off.hasModel&&!off.modelAccess.remembered&&!off.modelAccess.locked)
})
test('代理保留地址仅提示当前域名，教师确认后才记录准确域名，其他服务仍拦截',async t=>{
 const transport=async(url,opts)=>{
  const host=new URL(url).hostname
  if(!opts.proxyHosts.includes(host))throw Object.assign(Error('private'),{proxyHost:host})
  return {httpStatus:200,data:Buffer.from('{"choices":[{"message":{"content":"OK"}}]}')}
 }
 const s=await fixture(t,temp(t),{transport})
 const probe={revision:0,address:'https://api.example.com',name:'trial',format:'chat',policy:'ask',consented:true,approved:true}
 const blocked=await s.call('model-probe',probe)
 assert.equal(blocked.passed,false)
 assert.equal(blocked.proxyHost,'api.example.com')
 assert.deepEqual((await s.call('state')).config.proxyHosts,[])
 const cfg=await s.call('settings',{part:'network',revision:0,data:{hosts:'api.example.com'}})
 assert.deepEqual(cfg.config.proxyHosts,['api.example.com'])
 assert.equal((await s.call('model-probe',{...probe,revision:1})).passed,true)
 assert.equal((await s.call('model-probe',{...probe,revision:1,address:'https://other.example.com'})).passed,false)
 assert.equal(N.approvedAddress('192.168.0.1','api.example.com',['api.example.com']),false)
})

test('钥匙串锁定时不裸发请求，只有教师能恢复当前配置，恢复不修改课程和地址',async t=>{
 const root=temp(t),keychain=fakeVault(),value='restore-'+randomUUID()
 const data={...C.defaults().model,base:'https://api.example.com/v1',name:'trial',policy:'ask'}
 const a=await fixture(t,root,{keychain})
 await a.call('settings',{part:'model',data,token:value,remember:true,revision:0})
 await a.stop()
 let locked=true,calls=0
 const store={...keychain,get:id=>{if(locked)throw Error(value);return keychain.get(id)}}
 const transport=async(url,o)=>{
  calls++
  assert.ok(o.headers.authorization==='Bearer '+value)
  return {httpStatus:200,data:Buffer.from('{"choices":[{"message":{"content":"OK"}}]}')}
 }
 const b=await fixture(t,root,{keychain:store,transport})
 const state=await b.call('state')
 assert.ok(!state.hasModel&&!state.canModel&&state.modelAccess.locked&&!state.modelAccess.missing)
 assert.equal((await b.call('survey-edit',{course:'c1',address:data.base,revision:1,approved:true,consented:true},400)).code,'MODEL_KEY_LOCKED')
 const probe={address:data.base,policy:'ask',approved:true,consented:true,name:data.name,format:'chat',revision:1}
 await b.call('model-probe',probe,400)
 await b.call('model-test',probe,400)
 const denied=await b.call('model-restore',{revision:1},400)
 assert.ok(!JSON.stringify(denied).includes(value))
 assert.equal(calls,0)
 locked=false
 await b.call('model-restore',{revision:1,user:'student'},400)
 await b.call('model-restore',{revision:0},400)
 const restored=await b.call('model-restore',{revision:1})
 assert.ok(restored.hasModel&&restored.canModel&&!restored.modelAccess.locked)
 assert.deepEqual(restored.config,state.config)
 assert.ok(!JSON.stringify(restored).includes(value))
 assert.equal((await b.call('model-probe',probe)).passed,true)
 assert.equal(calls,1)
})

test('教师可请求在本机查看当前配置，需明确确认，不向网页返回已保存密钥',async t=>{
 const root=temp(t),value='only-test-'+randomUUID(),seen=[]
 const data={...C.defaults().model,base:'https://api.example.com/v1',name:'trial',policy:'ask'}
 const viewModelKey=async(read,signal)=>{
  signal.throwIfAborted()
  seen.push(read()===value)
  return value // A helper's return value must never become an HTTP response.
 }
 const a=await fixture(t,root,{viewModelKey,transport:()=>assert.fail('不应访问模型')})
 const args={address:data.base,consented:true,revision:1}
 await a.call('model-view',{...args,revision:0},400)
 const state=await a.call('settings',{part:'model',data,token:value,revision:0})
 assert.equal(state.modelAccess.viewer,true)
 for(const patch of [{revision:0},{user:'student'},{user:'screen'},{address:data.base+'/other'},{consented:false}]){
  await a.call('model-view',{...args,...patch},400)
 }
 assert.deepEqual(seen,[])
 const result=await a.call('model-view',args)
 assert.deepEqual(result,{closed:true})
 assert.deepEqual(seen,[true])
 assert.deepEqual(await a.call('state'),state)
 assert.ok(!JSON.stringify([result,state]).includes(value))
 await a.call('settings',{part:'model',revision:1,data,clear:true})
 await a.call('model-view',{...args,revision:2},400)
 assert.deepEqual(seen,[true])
})
test('取消本机查看、验证失败或查看期间变更设置，均不泄露密钥或使用过期配置',async t=>{
 const value='local-'+randomUUID()
 const data={...C.defaults().model,base:'https://api.example.com/v1',name:'trial'}
 let attempt=0,notify,allow
 const started=new Promise(resolve=>notify=resolve),session=new Promise(resolve=>allow=resolve)
 const a=await fixture(t,temp(t),{viewModelKey:async(read,signal)=>{
  if(!attempt++)throw Error(value)
  notify()
  await session
  assert.ok(signal.aborted)
  assert.throws(()=>read())
 }})
 await a.call('settings',{part:'model',data,token:value,revision:0})
 const args={address:data.base,consented:true,revision:1}
 const refused=await a.call('model-view',args,400)
 assert.ok(!JSON.stringify(refused).includes(value))
 const pending=a.call('model-view',args,400)
 await started
 await a.call('model-view',args,400)
 await a.call('settings',{part:'model',revision:1,data,clear:true})
 allow()
 assert.ok(!JSON.stringify(await pending).includes(value))
})

test('升级前的 DeepSeek 地址和模型名仍在、临时密钥已失效时，所有模型入口在计数和发送前停止',async t=>{
 const root=temp(t),db=storage(root),cfg=db.config()
 const m=cfg.model={...cfg.model,base:'https://api.deepseek.com',policy:'ask',name:'deepseek-flash',asr:'voice'}
 cfg.revision=5;cfg.dictation='api';db.set('config',cfg);db.close()
 let sends=0
 const a=await fixture(t,root,{transport:async()=>{sends++;throw Error('unexpected network')}})
 const st=await a.call('state')
 assert.ok(st.modelAccess.missing&&!st.modelAccess.locked&&!st.canModel&&!st.hasModel)
 assert.equal(st.config.model.name,m.name)
 const p={revision:5,course:'c1',model:m.name,name:m.name,policy:'ask',format:'chat',address:m.base,approved:true,consented:true}
 const check=out=>{assert.equal(out.code,'MODEL_KEY_MISSING');assert.match(out.error,/补填密钥/)}
 check(await a.call('survey-edit',{...p,plan:sampleSurvey(),input:'按题意改为选择题或判断题'},400))
 check(await a.call('model-probe',p,400))
 check(await a.call('model-probe',{...p,address:'https://API.DEEPSEEK.COM/v1/',name:''},400))
 check(await a.call('model-test',p,400))
 check(await a.call('start',{...sample,revision:5,model:true,approvedBase:m.base,sensitive:false},400))
 const info=Buffer.from(JSON.stringify({...p,user:'teacher',mode:'api',model:m.asr}))
 const size=Buffer.alloc(4);size.writeUInt32BE(info.length)
 const voice=await a.send('survey-voice',Buffer.concat([size,info,Buffer.from('fixture-audio')]),{'content-type':'application/octet-stream'})
 assert.equal(voice.status,400);check(await voice.json())
 const end=await a.call('state')
 assert.equal(sends,0);assert.equal(end.used,0);assert.equal(end.jobs.length,0)
 assert.deepEqual(end.config,cfg)
})
test('自定义服务仅在明确无密钥时允许匿名。曾有临时密钥的地址重启、重存后仍需补填',async t=>{
 const root=temp(t),base='https://api.example.com/v1',data={...C.defaults().model,base,policy:'ask',name:'custom'}
 let sent=0
 const transport=async(url,options)=>{
  sent++;assert.equal(options.headers.authorization,undefined)
  return {httpStatus:200,data:Buffer.from('{"choices":[{"message":{"content":"OK"}}]}')}
 }
 const a=await fixture(t,root,{transport})
 await a.call('settings',{revision:0,part:'model',data,token:'fixture-session-only'})
 await a.stop()
 const b=await fixture(t,root,{transport})
 assert.ok((await b.call('state')).modelAccess.missing)
 const p={revision:1,approved:true,consented:true,address:base,policy:'ask',format:'chat',name:'custom'}
 assert.equal((await b.call('model-probe',p,400)).code,'MODEL_KEY_MISSING')
 const edited=await b.call('settings',{revision:1,part:'model',data:{...data,name:'custom-2'}})
 assert.ok(!edited.canModel&&edited.modelAccess.missing)
 assert.equal(sent,0)
 const reset=await b.call('settings',{revision:2,part:'model',data,clear:true})
 assert.ok(reset.canModel&&!reset.modelAccess.missing)
 assert.ok((await b.call('model-probe',{...p,revision:3})).passed)
 assert.equal(sent,1)
})
test('服务端 401 不重试、不回显服务响应。更换密钥并从钥匙串恢复后，同一份问卷可生成改题预览',async t=>{
 const root=temp(t),keychain=fakeVault(),base='https://api.deepseek.com'
 const data={...C.defaults().model,base,policy:'ask',name:'deepseek-flash'}
 const request='将所有题改为选择题和判断题，其他题型取消',plan=Q.cleanPlan(Q.starter({name:'教学演示'}))
 const original=structuredClone(plan),seen=[]
 const transport=async(url,o)=>{
  const auth=o.headers.authorization
  assert.equal(url,base+'/chat/completions')
  seen.push(!!auth)
  if(auth!=='Bearer fixture-accepted')throw Object.assign(Error('服务内部细节 fixture-private'),{httpStatus:401})
  const text=JSON.parse(o.body).messages[1].content
  const {draft,request:input}=JSON.parse(text)
  assert.equal(input,request)
  const changes=draft.items.filter(q=>!['section','single','multiple','yesno'].includes(q.type))
   .map((q,i)=>({op:'update',id:q.id,patch:i%2?
    {type:'single',title:'你如何练习？',options:['独立完成','同伴协作']}:
    {type:'yesno',title:'你是否参加过相关练习？'}}))
  return {httpStatus:200,data:Buffer.from(JSON.stringify({choices:[{message:{content:JSON.stringify({changes})}}]}))}
 }
 const a=await fixture(t,root,{keychain,transport})
 await a.call('settings',{part:'model',revision:0,data,token:'fixture-rejected',remember:true})
 const p={course:'c1',revision:1,address:base,model:data.name,approved:true,consented:true,plan,input:request}
 const denied=await a.call('survey-edit',p,400)
 assert.equal(denied.code,'MODEL_KEY_REJECTED')
 assert.match(denied.error,/401.*密钥/);assert.doesNotMatch(JSON.stringify(denied),/内部细节|fixture/)
 assert.deepEqual(seen,[true])
 await a.call('settings',{part:'model',revision:1,data,token:'fixture-accepted',remember:true})
 await a.stop()
 const b=await fixture(t,root,{keychain,transport})
 const st=await b.call('state')
 assert.ok(st.canModel&&st.hasModel&&st.modelAccess.remembered&&!st.modelAccess.missing)
 const before=await b.get()
 const result=await b.call('survey-edit',{...p,revision:2})
 assert.equal(result.plan.items.filter(q=>q.type!=='section').length,16)
 assert.ok(result.plan.items.every(q=>['single','multiple','yesno','section'].includes(q.type)))
 const order=q=>[q.id,q.required]
 assert.deepEqual(result.plan.items.map(order),original.items.map(order))
 assert.ok(chat.differences(original,result.plan).every(d=>d.kind==='修改'))
 assert.equal(result.used,2);assert.deepEqual(seen,[true,true])
 const after=await b.get()
 for(const k of ['revision','formDrafts','formAnswers','campaigns'])assert.deepEqual(after[k],before[k])
})

const convert=require('./agent/survey-convert.cjs')
const whole='全部修改为选择题和判断题，其他题型都取消'
const fakePlan=()=>Q.cleanPlan(Q.starter({name:'虚构的练习课'}))
const surveyScope={course:'c1',classId:'k1',draftId:'',draftRev:0}
const answerFor=({id,n,target})=>{
 const type=target||(['single','multiple','yesno'][n%3])
 return type==='yesno'?{id,type,title:'你是否练习过第 '+n+' 项技能？'}:
  {id,type,title:'第 '+n+' 项技能会怎样练习？',options:['结伴练习','独立尝试','尚未尝试']}
}
const providerMessage=x=>({data:Buffer.from(JSON.stringify({choices:[{message:{content:typeof x==='string'?x:JSON.stringify(x)}}]}))})
async function surveyFixture(t,reply,{daily=15,plan=fakePlan(),root=temp(t),name='model-fixture'}={}){
 const calls=[]
 const transport=async(url,opts)=>{
  assert.equal(url,'https://api.deepseek.com/chat/completions')
  assert.ok(opts.headers.authorization==='Bearer fixture-only')
  const body=JSON.parse(opts.body)
  assert.equal(body.model,name)
  const data=JSON.parse(body.messages[1].content)
  calls.push(data)
  return providerMessage(await reply(data,calls.length,opts.signal))
 }
 const api=await fixture(t,root,{transport})
 const m={...C.defaults().model,base:'https://api.deepseek.com',name,policy:'ask',daily}
 await api.call('settings',{revision:0,part:'model',data:m,token:'fixture-only'})
 const opts={...surveyScope,revision:1,model:m.name,address:m.base}
 const prepare=(p={},code=200)=>api.call('survey-prepare',{...opts,plan,input:whole,...p},code)
 const run=(a,p={},code=200)=>api.call('survey-run',{...opts,id:a.id,approved:true,consented:true,limit:a.limit,...p},code)
 const status=(a,p={},code=200)=>api.call('survey-status',{...surveyScope,id:a.id,source:plan,...p},code)
 const find=(p={})=>api.call('survey-find',{...surveyScope,source:plan,...p})
 const waitFor=async a=>{
  for(let i=0;i<100;i++){
   const item=await status(a)
   if(item.status!=='running')return item
   await delay(10)
  }
  throw Error('后台改题任务未按时完成')
 }
 return {api,calls,prepare,run,status,waitFor,find,plan,opts}
}
test('整卷转换先识别范围，只把需要改写的题交给模型，保护分节、顺序和必答',async t=>{
 assert.deepEqual(convert.targets(whole),['single','multiple','yesno'])
 assert.deepEqual(convert.targets('整份问卷统一改成单选题。'),['single'])
 assert.deepEqual(convert.targets('请把全部题目都改成判断题'),['yesno'])
 for(const input of ['只把第2题改为单选题','增加两道选择题','不要全部改成选择题','不要全部修改为选择题和判断题','把所有问答题改为选择题','将第3题修改为判断题','移除所有选项','把每道题设为必答'])assert.deepEqual(convert.targets(input),[],input)
 const {api,calls,prepare,run,waitFor,find,plan}=await surveyFixture(t,async a=>({questions:a.questions.map(answerFor).reverse()}))
 const before=await api.get()
 const a=await prepare({student:'学生机密',plan:{...plan,answers:['私人记录']}})
 assert.equal(calls.length,0)
 assert.equal(a.summary.keep,4);assert.equal(a.summary.total,16)
 assert.deepEqual(a.summary.direct,[7,12])
 assert.deepEqual(a.summary.batches,[[1,2,3,4,5],[6,8,9,10,16]])
 assert.equal(a.limit,4)
 assert.equal((await find()).status,'none')
 await run(a)
 const out=await waitFor(a)
 assert.equal(out.status,'ready');assert.equal(out.processed,16);assert.equal(out.total,16)
 assert.equal(out.calls,2);assert.equal(out.used,2)
 assert.deepEqual(out.unresolved,[])
 assert.ok(out.counts.yesno>0&&out.counts.single>0&&out.counts.multiple>0)
 assert.equal(out.plan.items.filter(q=>q.type!=='section').length,16)
 assert.equal(chat.differences(plan,out.plan).length,12)
 assert.deepEqual(out.plan.items.map(q=>[q.id,q.required,q.when]),plan.items.map(q=>[q.id,q.required,q.when]))
 assert.deepEqual(out.plan.items.filter(q=>q.type==='section'),plan.items.filter(q=>q.type==='section'))
 assert.deepEqual(out.plan.items.find(q=>q.id==='q9').options,plan.items.find(q=>q.id==='q9').options)
 assert.deepEqual(out.plan.items.find(q=>q.id==='q15').options,plan.items.find(q=>q.id==='q15').options)
 assert.ok(out.plan.items.every(q=>['single','multiple','yesno','section'].includes(q.type)))
 assert.ok(calls.every(c=>c.request===whole))
 assert.deepEqual(calls.flatMap(c=>c.questions.map(x=>x.n)),[1,2,3,4,5,6,8,9,10,16])
 assert.doesNotMatch(JSON.stringify(calls),/学生机密|私人记录|fixture-only|虚构的练习课|answers|course|classId/)
 assert.deepEqual((await find()).plan,out.plan)
 const after=await api.get()
 for(const k of ['revision','formDrafts','campaigns','formAnswers'])assert.deepEqual(before[k],after[k])
 await run(a);assert.equal(calls.length,2)
})
test('批量遗漏、填空线、选项缺失和重复只补改错题，模型多余字段不能替换原件',async t=>{
 const {calls,prepare,run,waitFor}=await surveyFixture(t,async(data,i)=>{
  const questions=data.questions.map(answerFor)
  if(i===1){
   questions[0]={id:questions[0].id,type:'single',title:'示例题'}
   questions[1].title='你的答案是____。'
   questions[2]={id:questions[2].id,type:'multiple',title:'使用什么？',options:['相同','相同']}
   questions[3].required=true
   questions.push({op:'publish',id:'foreign'})
  }
  if(i===2)questions.pop()
  return {questions}
 })
 const a=await prepare();await run(a);const result=await waitFor(a)
 assert.equal(result.status,'ready')
 assert.equal(calls.length,3);assert.equal(result.repairCount,1)
 assert.deepEqual(calls[2].questions.map(q=>q.n),[1,2,3,4,16])
 assert.ok(calls[2].questions.every(q=>q.repair))
 assert.equal(result.plan.items.length,19)
 assert.ok(!JSON.stringify(result.plan).includes('____'))
})
test('补改有上限，部分成功不可冒充完整；按剩余题继续不会重发已经通过的题',async t=>{
 const {prepare,run,waitFor,calls}=await surveyFixture(t,async(d,i)=>({questions:d.questions.filter(q=>i>=5||q.n!==1).map(answerFor)}))
 const a=await prepare()
 await run(a)
 const r=await waitFor(a)
 assert.equal(r.status,'partial');assert.equal(r.calls,4);assert.equal(r.repairCount,2)
 assert.equal(r.processed,15);assert.equal(r.unresolved[0].n,1)
 assert.ok(calls.slice(2).every(d=>d.questions.length===1))
 const b=await prepare({plan:r.plan,source:fakePlan()})
 assert.deepEqual(b.summary.batches,[[1]])
 await run(b)
 const s=await waitFor(b)
 assert.equal(s.status,'ready');assert.equal(s.processed,16)
 assert.equal(s.calls,1);assert.equal(calls.length,5)
 assert.equal(s.plan.items.filter(q=>q.type==='section').length,3)
})

test('教师确认绑定具体任务、版本、地址、模型和次数，拒绝越界或重复外发',async t=>{
 const {prepare,run,api,find,status,calls,waitFor,plan}=await surveyFixture(t,async d=>({questions:d.questions.map(answerFor)}))
 await prepare({classId:'不存在'},400)
 await prepare({draftId:'其他问卷',draftRev:1},400)
 await prepare({revision:0},400)
 await prepare({user:'student'},400)
 const a=await prepare()
 for(const p of [{consented:false},{approved:false},{limit:1},{address:'https://example.com'},{revision:0},{model:'other'},{course:'not-c1'},{user:'student'}])await run(a,p,400)
 assert.equal(calls.length,0)
 await Promise.all([run(a),run(a)])
 const done=await waitFor(a)
 assert.equal(calls.length,2)
 assert.deepEqual(calls,a.outbound)
 assert.deepEqual((await find()).plan,done.plan)
 await status(a,{classId:'其他班'},400)
 await status(a,{draftRev:1},400)
 await status(a,{user:'student'},400)
 const changed={...plan,title:'另一份草稿'}
 for(const r of [await status(a,{source:changed}),await find({source:changed})]){
  assert.equal(r.different,true)
  for(const k of ['input','plan','source','outbound'])assert.ok(!(k in r))
 }
 const ref={...surveyScope,id:a.id}
 await api.call('survey-recover',ref,400)
 await api.call('survey-recover',{...ref,user:'student',confirmed:true},400)
 const recover=await api.call('survey-recover',{...ref,confirmed:true})
 assert.deepEqual(recover.source,plan);assert.deepEqual(recover.task.plan,done.plan)
 await api.call('survey-dismiss',ref)
 assert.equal((await find()).status,'none')
 await run(a,{},400);assert.equal(calls.length,2)
})
test('离开浏览器、重新查询和重复提交不打断任务，仅明确停止或改配置中止后续调用',async t=>{
 let aborted=0
 const {api,prepare,run,find,status,plan,calls}=await surveyFixture(t,async(d,i,signal)=>new Promise((resolve,reject)=>{
  signal.addEventListener('abort',()=>{aborted++;reject(Error('aborted'))},{once:true})
 }))
 const a=await prepare(),b=await prepare()
 const live=await run(a)
 assert.equal(live.status,'running')
 assert.equal((await find()).processed,6)
 assert.equal((await status(a)).calls,1)
 await run(a)
 await run(b,{},400)
 await prepare({},400)
 assert.equal(calls.length,1)
 const ref={...surveyScope,id:a.id,source:plan}
 await api.call('survey-dismiss',ref,400)
 await api.call('survey-stop',{...ref,user:'student'},400)
 await api.call('survey-stop',{...ref,classId:'other'},400)
 assert.equal(aborted,0)
 const stopped=await api.call('survey-stop',ref)
 assert.equal(stopped.status,'stopped')
 assert.equal(aborted,1)
 assert.equal((await status(a)).status,'stopped')
 assert.equal((await run(a)).status,'stopped')
 assert.equal(calls.length,1)
 await run(b)
 assert.equal((await find()).status,'running')
 const cfg=(await api.call('state',{})).config
 await api.call('settings',{revision:cfg.revision,part:'model',data:cfg.model})
 assert.equal(aborted,2)
 assert.equal((await status(b)).status,'stopped')
 assert.equal(calls.length,2)
})
test('鉴权异常不重复扣次，不展示第三方错误正文，保留本机转换与未改题号',async t=>{
 const {prepare,run,waitFor,calls}=await surveyFixture(t,async()=>{throw Object.assign(Error('PRIVATE UPSTREAM'),{httpStatus:401})})
 const a=await prepare();await run(a)
 const item=await waitFor(a)
 assert.equal(item.status,'partial')
 assert.equal(item.processed,6)
 assert.equal(item.code,'MODEL_KEY_REJECTED')
 assert.match(item.message,/401/)
 assert.doesNotMatch(JSON.stringify(item),/PRIVATE UPSTREAM|fixture-only/)
 assert.equal(item.unresolved.length,10)
 assert.equal(calls.length,1)
 assert.equal(item.repairCount,0)
})
test('调用预算先检查再执行，每次补改均计入剩余次数，零外发转换无需余额',async t=>{
 const {prepare,run,waitFor,status,calls}=await surveyFixture(t,async d=>({questions:d.questions.slice(1).map(answerFor)}),{daily:2})
 const a=await prepare()
 assert.equal(a.limit,2)
 await run(a);const item=await waitFor(a)
 assert.equal(item.unresolved.length,2)
 assert.equal(calls.length,2)
 await prepare({},400)
 const plan={...fakePlan(),items:[{...Q.field('dropdown','qx','希望怎样上课？'),options:['线上','线下']}]}
 const local=await prepare({plan})
 assert.equal(local.limit,0)
 await run(local,{approved:false});const out=await status(local,{source:plan})
 assert.equal(out.plan.items[0].type,'single');assert.equal(out.calls,0)
 assert.equal(calls.length,2)
})
test('已保存问卷任务按版本隔离，不能向新版本取回旧结果',async t=>{
 const {api,prepare,run,calls,plan}=await surveyFixture(t,async d=>({questions:d.questions.map(answerFor)}))
 await api.change('form.save',{plan})
 const f=(await api.get()).formDrafts.at(-1)
 const saved={draftId:f.id,draftRev:f.rev}
 const a=await prepare(saved)
 await run(a,{},400)
 await run(a,saved)
 await api.change('form.save',{plan:{...plan,title:'新的问卷'},id:f.id,rev:f.rev})
 await api.call('survey-recover',{...surveyScope,...saved,id:a.id,confirmed:true},400)
 assert.equal((await api.call('survey-find',{...surveyScope,...saved,draftRev:f.rev+1,source:plan})).status,'none')
 assert.equal((await api.get()).formDrafts.at(-1).title,'新的问卷')
 assert.ok(calls.length<=2)
})
test('非整卷要求仍走最小改动，预览可逐项采纳、可全选、不能破坏选项引用',async t=>{
 const {prepare,run,waitFor,plan,calls}=await surveyFixture(t,async()=>({changes:[
  {op:'cover',patch:{title:'调整标题'}},{op:'update',id:'q2',patch:{required:true}}
 ]}))
 const a=await prepare({input:'调整标题，并将第一题改为必答。'})
 assert.equal(a.summary,null);assert.equal(a.limit,1)
 await run(a)
 const done=await waitFor(a)
 assert.deepEqual(calls,[a.outbound])
 assert.equal(done.status,'ready')
 const rows=chat.differences(plan,done.plan)
 const select=p=>chat.selectChanges(plan,done.plan,rows,p)
 assert.deepEqual(select([true,true]),done.plan)
 assert.throws(()=>select([false,false]),/选择/)
 assert.equal(select([false,true]).items[1].required,true)
 assert.equal(select([false,true]).title,plan.title)
 assert.equal(select([true,false]).items[1].required,false)
 assert.deepEqual(plan,fakePlan())
 const base={...plan,items:[Q.field('single','qa','学习方式？'),{...Q.field('long','qb','原因？'),when:{id:'qa',equals:'选项一'}}]}
 const after={...plan,items:[]}
 const changes=chat.differences(base,after)
 assert.throws(()=>chat.selectChanges(base,after,changes,[true,false]),/显示条件/)
 assert.deepEqual(chat.selectChanges(base,after,changes,[false,true]).items,[base.items[0]])
})

test('智能备课经教师单次同意调用所选模型，拒绝越权请求与不完整响应，绝不直接改课',async t=>{
 const sent=[]
 const transport=async(url,opts)=>{
  const body=JSON.parse(opts.body)
  sent.push({url,body})
  const steps=sent.length===1?[{id:'s1',teacher:'请示范一个反例',student:'标注差别',outcome:'机位图',feedback:'复查轴线'}]:[]
  return {data:Buffer.from(JSON.stringify({choices:[{message:{content:JSON.stringify({steps})}}]}))}
 }
 const a=await fixture(t,temp(t),{transport})
 const m={...C.defaults().model,base:'https://api.example.com/v1',name:'primary',alternatives:'prep',policy:'ask',daily:2}
 await a.call('settings',{part:'model',data:m,revision:0,token:'example-test-credential-only'})
 const before=await a.get(),packet={request:'加一个反例',lesson:'分镜',goal:'动作连续',steps:[{id:'s1',title:'示范',minutes:7}]}
 const data={course:'c1',model:'prep',revision:1,address:m.base,consented:true,approved:true,packet,student:'虚构学生档案'}
 for(const bad of [{user:'li'},{approved:false},{consented:false},{course:'missing'},{revision:0},{address:'https://other.example.com'},{model:'unknown'},{packet:{...packet,answers:[]}}]){
  await a.call('prep-suggest',{...data,...bad},400)
 }
 assert.equal(sent.length,0)
 const first=await a.call('prep-suggest',data)
 assert.equal(first.used,1)
 assert.equal(first.suggestions[0].outcome,'机位图')
 assert.equal(sent[0].url,m.base+'/chat/completions')
 assert.equal(sent[0].body.model,'prep')
 assert.deepEqual(JSON.parse(sent[0].body.messages[1].content),packet)
 assert.doesNotMatch(JSON.stringify([first,sent]),/虚构学生档案|example-test-credential-only/)
 const invalid=await a.call('prep-suggest',data,400)
 assert.match(invalid.error,/不完整/)
 await a.call('prep-suggest',data,400)
 assert.equal(sent.length,2)
 const after=await a.get()
 assert.deepEqual(after.draft,before.draft)
 assert.equal(after.revision,before.revision)
})

test('备课界面逐次确认，传递已预览的配置版本，服务端验证后只返回建议',async t=>{
 const A=require('./teach-assist'),P=require('./studio-core')
 const requests=[]
 const transport=async(url,opts)=>{
  const packet=JSON.parse(JSON.parse(opts.body).messages[1].content)
  requests.push(packet)
  const steps=packet.steps.map(({id})=>({id,teacher:'给两种构图',student:'观察',outcome:'差异清单',feedback:'核对依据'}))
  return {data:Buffer.from(JSON.stringify({choices:[{message:{content:JSON.stringify({steps})}}]}))}
 }
 const a=await fixture(t,temp(t),{transport})
 const model={...C.defaults().model,base:'https://api.example.com/v1',name:'test-model',policy:'ask',daily:3}
 const state=await a.call('settings',{part:'model',data:model,revision:0,token:'dummy-test-key'})
 const v=await a.get(),book=P.makeBook(v),dialogs=[],handlers={},calls=[]
 const txt=()=>'',modal={open:false,addEventListener(){},removeEventListener(){}}
 const options=[]
 let refreshes=0,busy=false
 const studio={s:{v,book,key:'one'},stage:()=>book.lessonFlow.steps[0],dialog:name=>dialogs.push(name),T:txt,line:txt,end:txt}
 const K={M,page:'prep',prepTrial:true,handlers,studio,esc:String,select:(name,label,items)=>{options.push(items);return ''},check:txt,form:txt,sub:txt,area:txt,row:txt,para:txt,fail:assert.fail,
  $:key=>({'#w-scope':{value:'*'},'#w-question':{value:'分步练习'},'#modal':modal})[key],
  agent:{enabled:()=>true,refresh:async()=>{refreshes++;if(busy)throw Error('offline');return a.call('state',{})},api:(op,p)=>{calls.push(p);return a.call(op,p)}}}
 require('node:vm').runInNewContext(fs.readFileSync(path.join(__dirname,'studio-editor.js'),'utf8'),
  {Kickoff:K,PrepCore:P,TeachAssist:A,LessonFlow:F,AbortController,structuredClone})
 // A deep link has no pre-populated agent state. Discovery must not spend a model call.
 const switching=handlers.wCoach()
 K.page='tasks'
 await switching
 assert.equal(dialogs.length,0)
 K.page='prep'
 busy=true
 await handlers.wCoach()
 assert.equal(options.at(-1).length,1)
 busy=false
 await handlers.wCoach()
 assert.equal(refreshes,3)
 assert.equal(options.at(-1)[1][0],model.name)
 assert.equal(requests.length,0)
 modal.open=true
 handlers.wPlanInput({request:'分步练习',model:model.name})
 assert.equal(dialogs.at(-1),'确认本次模型调用')
 assert.equal(calls.length,0)
 await handlers.wPlanSend()
 assert.equal(calls[0].revision,state.config.revision)
 assert.equal(requests.length,1)
 assert.equal(requests[0].steps.length,book.lessonFlow.steps.length)
 assert.equal(dialogs.at(-1),'核对备课建议')
 assert.deepEqual((await a.get()).draft,v.draft)
})
