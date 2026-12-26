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
const accept=j=>({job:j.id,title:j.title,purpose:'知识讲解',confirm:true,ticket:j.ticket,entries:j.points,graph:j.graph,nodeIds:['knowledge1','skill1']})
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
 assert.equal((await s.get()).resources.some(f=>f.agent),false)
 assert.equal((await s.call('start',{...sample,brain:'card2'})).duplicate,true)
 const content=await s.send('content',{id:j.id,ticket:j.ticket,index:0})
 assert.equal(await content.text(),sample.remark);assert.match(content.headers.get('content-disposition'),/attachment/)
 const data=accept(j)
 for(const extra of [{confirm:false},{nodeIds:[]},{nodeIds:['invalid']},{graph:'stale'},{ticket:'invalid'},{entries:[{index:999,point:'无依据'}]}])
  await s.change('agentApprove',{...data,...extra},400)
 assert.equal((await s.get()).revision,0)
 const approved=await s.change('agentApprove',data)
 const id=approved.result.id,f=(await s.get()).resources.find(r=>r.id===id)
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
