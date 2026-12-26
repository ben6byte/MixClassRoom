'use strict'
// Loaded only by the loopback teacher service. No model credentials, files or jobs in localStorage.
;(function(K){
const {btn,go,esc:E,handlers:H,show,tag,note,fail,day,form,sub,check,input,area,select,para,row,$}=K
const meta=document.querySelector('meta[name="mix-agent"]'),headers=()=>({'X-Mix-Agent':meta.content})
const modal=$('#modal')
let state,source,limit=3,serial=0
const enabled=()=>K.shared&&K.teacher()&&K.user==='teacher'
const name=()=>enabled()?state?.config.alias||meta.dataset.alias||'弥帧大脑':'弥帧大脑'
const pending=x=>['queued','running'].includes(x.status)
const files=()=>K.view?.resources||[]
const linked=id=>files().find(f=>f.agent?.jobId===id&&f.agent.accepted)
const alive=f=>f?.agent&&f.status==='ready'&&K.M.active(f,new Date().toISOString())
const kb=id=>{const f=files().find(f=>f.id===id);if(!alive(f))throw Error('资料已失效或当前课程未收录。');return f}
const size=n=>Number(n)>1048576?(n/1048576).toFixed(1)+' MB':Math.ceil((+n||0)/1024)+' KB'
async function api(op,data={},file){
 if(!enabled())throw Error('请回到本机教师端。')
 const user=K.user
 let body=JSON.stringify({...data,user})
 if(file){
  if(file.size>100*1024*1024)throw Error('文件请控制在 100 MB 以内。')
  const json=new TextEncoder().encode(body),head=new DataView(new ArrayBuffer(4))
  head.setUint32(0,json.length)
  body=new Blob([head,json,file])
 }
 let response
 try{response=await fetch('/agent/'+op,{method:'POST',cache:'no-store',headers:{...headers(),'Content-Type':file?'application/octet-stream':'application/json'},body})}
 catch{throw Error('本机整理服务暂时不可用，收件箱仍会保留。请检查试用服务。')}
 if(K.user!==user)throw Error('身份已切换，请重新进入。')
 if(op==='content'&&response.ok)return response.blob()
 const out=await response.json()
 if(!response.ok)throw Error(out.error||'本机未能完成操作。')
 return out
}
const showBox=(title,body,cls='')=>show(title,'<div class="mxa-box '+cls+'">'+body+'</div>')
const foot=s=>'<div class="actions mxa-foot">'+s+'</div>'
const tip=s=>'<div class="mxa-tip">'+E(s)+'</div>'
async function busy(el,text,fn){
 const button=el?.matches('button')?el:el?.querySelector('[type=submit]')
 if(button?.disabled)return
 const old=button?.innerHTML
 if(button){button.disabled=true;button.textContent=text}
 try{return await fn()}finally{if(button){button.disabled=false;button.innerHTML=old}}
}
const settingsBtn=()=>enabled()?btn('智能体设置','agConfig',{},'soft','edit'):''
const bar=()=>enabled()?'<div class="mxa-bar"><span>试一试</span>'+
 btn('16 秒短片','agExample',{sample:'video'},'','play')+btn('图文','agExample',{sample:'article'},'','docs')+
 btn('图片','agExample',{sample:'photo'},'','mbPhoto')+'<div class="mxa-spacer"></div><span id="mxa-tools"></span>'+btn('审核记忆','agMemory',{},'soft','mbSource')+settingsBtn()+'</div>':''
const panel=()=>enabled()?'<section class="mxa-jobs" id="mxa-jobs" aria-live="polite" hidden></section>':''
function draw(){
 const host=$('#mxa-jobs')
 if(!enabled()||!host||!state)return
 const items=state.jobs.filter(j=>j.course===K.view.course)
 const entry=$('#mxa-tools')
 if(entry)entry.innerHTML=state.config.mcp.enabled&&state.config.mcp.allowed.length?btn('调用工具','agTool',{},'','mbSource'):''
 host.hidden=!items.length
 const view=items.slice(0,limit).map(r=>{
  const f=linked(r.id),actions=[],working=pending(r)
  let label=r.stage,style='soft'
  if(f){
   const count=citations(f).length
   label=alive(f)?'已审核 · '+(f.nodeIds.length?f.nodeIds.length+' 个图谱节点':'未关联节点')+(count?' · '+count+' 处引用':''):'授权已失效'
   if(alive(f))actions.push(btn('看原件','agRead',{id:f.id},'text'),btn('引用到备课','agPlace',{id:f.id},'soft','clip'))
  }else if(working)actions.push(btn('进度','agOpen',{id:r.id},'text'),btn('暂停','agCancel',{id:r.id},'soft'))
  else {
   if(r.status==='ready'){
    const f=files().find(x=>x.agent?.jobId===r.id)
    label=(r.deferred?'存疑待复核':'已入库 · 待审核')+' · '+r.count+' 个要点 · '+(f?.agent.stale?'待更新关联':(f?.nodeIds?.length??r.autoCount)?'自动关联 '+(f?.nodeIds?.length??r.autoCount)+' 个节点':'暂无关联')
    style='primary'
   }else if(!working)label=(r.storedAt?'原件已入库 · ':'来源已保存 · ')+r.stage
   actions.push(btn(r.status==='ready'?(r.deferred?'继续复核':'人工审核'):r.status==='paused'?'继续整理':'查看与补充','agOpen',{id:r.id},style))
  }
  return '<div class="mxa-job'+(working?' is-active':'')+'"><i>'+ic(r.format==='视频'?'play':r.format==='图片'?'mbPhoto':'docs')+'</i><div><b>'+E(r.title)+'</b>'+
   '<small>'+E([r.format,label,r.size?size(r.size):'',day(r.updated)].filter(Boolean).join(' · '))+'</small></div><div class="actions">'+actions.join('')+'</div></div>'
 }).join('')
 const html='<header><h2>本课整理记录</h2><small>'+E(K.view.draft.name)+'</small></header>'+view+
  (items.length>3?btn(items.length>limit?'展开全部 '+items.length+' 份':'收起','agMore',{},'text'):'')
 if(host.innerHTML!==html)host.innerHTML=html
}
function apply(s){
 state=s;draw()
 if(enabled()){
  for(const e of document.querySelectorAll('.mb-entry')){e.title=name();e.setAttribute('aria-label',name());const span=e.querySelector('span');if(span)span.textContent=name()}
  if($('.mb-heading h1'))$('.mb-heading h1').textContent=name()
 }
 return s
}
async function refresh(){
 const tick=++serial,s=await api('state')
 if(tick===serial)apply(s)
 return s
}
function mount(){
 const host=$('#mxa-jobs')
 if(!enabled()||!host)return
 const poll=async()=>{
  if(!host.isConnected||!enabled())return
  let wait=12000
  try{
   const v=await refresh()
   if(!host.isConnected||!enabled())return
   const progress=$('#mxa-wait'),job=modal.open&&progress&&v.jobs.find(x=>x.id===progress.dataset.id)
   if(job&&job.course===K.view.course){
    if(!pending(job)){
     const result=await api('job',{id:job.id})
     if(modal.open&&progress.isConnected&&enabled())await handle(result)
    }else progress.textContent=job.stage
   }
   if(v.jobs.some(pending))wait=800
  }catch(e){if(host.isConnected){host.hidden=false;host.innerHTML=tip(e.message)+btn('重试','agRefresh',{},'text')}}
  if(host.isConnected&&enabled())host.timer=setTimeout(poll,wait)
 }
 host.wake=()=>{clearTimeout(host.timer);poll()}
 host.wake()
}
function intakeBtn(q){
 if(!enabled())return ''
 const j=state?.jobs.find(j=>j.course===K.view.course&&(j.brain===q.id||q.sample&&j.sample===q.sample))
 const label=!j?'入库整理':linked(j.id)?'查看知识':j.status==='ready'?(j.deferred?'继续复核':'人工审核'):'查看进度'
 return btn(label,'mbAgent',{id:q.id,rev:q.rev},'text','mbBrain')
}
const names={video:'转角书屋 · 先查镜像再判断越轴',article:'镜头里的方向连续性',photo:'运动轴线 · 机位笔记'}
async function intake(q,store,owner,quick){
 if(!enabled())return
 const course=K.view.course,v=await refresh()
 if(K.view.course!==course||!enabled())return
 const old=v.jobs.find(x=>(x.brain===q.id||q.sample&&x.sample===q.sample)&&x.course===course)
 if(old){
  if(!q.sorted&&q.sample&&linked(old.id)){
   await store.update(q,{...q,tags:q.tags.join('、')}).catch(()=>{})
   if(K.page==='brain')K.repaint()
  }
  return H.agOpen({id:old.id})
 }
 source={q,store,owner,course}
 if(quick&&q.sample)return launch({title:q.title,licence:true,revision:v.config.revision})
 collect()
}
function collect(){
 const {q,job}=source,{model,skill,revision}=state.config
 const title=job?.title||q?.title,url=job?.url||q?.url||'',sample=job?.sample||q?.sample
 const attached=!!(q?.fileName||q?.kind==='recording'),video=!!(url||sample==='video'||job?.duration||['视频','音频'].includes(q?.format||job?.format))
 const transfer=state.canModel?'<details class="mxa-more"><summary>本次使用模型 API</summary>'+
  sub('仅在勾选后调用 '+model.base+' 。可能按供应商规则计费。')+
  sub([model.asr&&video?'本机无转写时发送讲解音轨':'',model.vision?'发送 JPEG 图片或最多 4 帧视频画面':'',model.name?'发送不超过 36 段摘录、教学要求和关注问题':''].filter(Boolean).join(' · '))+
  check('model','本次同意调用，已核对接收方和资料使用权，不含个人信息及未公开教学资料')+'</details>':''
 const local=(attached?q.fileName||'录音拍页 · 讲解音轨':url||job?.source||'个人收件箱 · '+(sample?'自带示例':'文字笔记'))
 const advanced=video||job?'<details class="mxa-more" '+(job&&job.status!=='ready'?'open':'')+'><summary>补充字幕或文稿</summary>'+
  area('captions','可粘贴 SRT、VTT 或原文说明',job?.captions||'',90000,false,4)+
  '<input type="file" accept=".srt,.vtt,.txt" aria-label="读取字幕文件" id="mxa-srt">'+sub('带时间码的字幕优先使用。没有文字或讲解的画面可以补充说明。')+'</details>':''
 showBox(job?'继续整理':'已收进大脑',tag(K.view.draft.name)+tag(skill.name+' V'+skill.version)+
  (job?tip(job.stage):sub('已存入个人收件箱。入库后会提取知识，'+(skill.link?'自动关联本课程图谱，':'')+'待你审核通过后才能用于备课。'))+
  '<p class="mxa-source">'+E(local)+'</p>'+
  form('agStart',input('title','原件标题',title,'text',90)+
   (url&&!attached&&!job?select('target','网页采集方式',[['article','图文或文件直链'],['video','下载正文中的首个视频']],'article')+sub('仅下载允许保存的 HTTPS 原件。登录页、加密播放、受限平台请改用已授权文件。'):'')+
   input('goal','希望提取什么（选填）',job?.goal||skill.focus,'text',180,false).replace('<input ','<input placeholder="例如，找出越轴判断依据和纠错方法" ')+
   advanced+transfer+
   (job?.proxyHost?tip('检测到此域名使用代理映射。请先核对你正在使用的网络代理，仍会校验 HTTPS 证书。')+
   check('proxy','我使用可信代理，仅本次允许 '+job.proxyHost+' 的 198.18 或 198.19 映射'):'')+
   check('licence','我有权保存、分析原件并用于教师备课',!!sample)+
   sub('本机默认处理。每份最多 100 MB，音视频最长 '+model.minutes+' 分钟。原件另存于本机服务。')+
   foot(btn(job?'暂不处理':'仅收藏','close',{},'text')+(job?removeBtn(job):'')+K.submit(job?'重新整理':url&&!attached?'下载入库并整理':'入库并整理','mbBrain')),
   '',{revision}), 'mxa-intake')
 const pick=$('#mxa-srt')
 if(pick)pick.onchange=async()=>{
  const file=pick.files[0]
  if(!file)return
  if(file.size>360000)return fail('字幕文件过大，请缩短到 9 万字内。')
  const text=await file.text()
  if(text.length>90000)return fail('字幕文件超过 9 万字。')
  if(pick.isConnected)pick.form.elements.captions.value=text
 }
}
async function launch(p){
 if(!p.licence)return fail('请先确认原件使用权。没有许可时可以仅收藏。')
 const {job,q,owner,store,course}=source
 if(K.view.course!==course)return fail('课程已变化，请重新打开。')
 const data={revision:p.revision,course,title:p.title,goal:p.goal||'',licence:true,brain:job?.brain||q.id,
  remark:job?.remark??(q.sample?'':q.text),sample:job?.sample||q?.sample||'',target:p.target||job?.target,
  captions:p.captions||'',author:job?.author||'',resume:job?.id,ticket:job?.ticket,model:p.model===true}
 if(job?.proxyHost&&p.proxy)data.allowProxy=job.proxyHost
 if(p.model){data.approvedBase=state.config.model.base;data.sensitive=false}
 let file
 if(!job){
  if(q.kind==='recording')file=await K.localRecordings.audio(q,owner)
  else if(q.fileName)file=await store.file(q.id)
  if(file)Object.assign(data,{filename:file.name,type:file.type||'application/octet-stream',originLink:q.url||''})
  else if(q.fileName)throw Error('找不到本机附件，请重新导入。')
  else if(q.url)data.url=q.url
 }
 const result=await api(file?'upload':'start',data,file)
 source=null
 if(K.view.course!==course||!enabled())return
 if(pending(result))waiting(result)
 else await H.agOpen(result)
 $('#mxa-jobs')?.wake?.()
}
function waiting(j){
 showBox('正在整理',tag(j.skill+' V'+j.version)+para(j.title)+
  '<div class="mxa-working"><span></span><strong id="mxa-wait" role="status" data-id="'+E(j.id)+'">'+E(j.stage)+'</strong></div>'+
  sub('原件先存入个人知识库，再提取内容。可在后台整理，审核通过前不能引用或发布。')+
  foot(btn('暂停','agCancel',{id:j.id},'text')+btn('后台整理','close',{},'soft')))
}
function removeBtn(j){return btn('移除记录','agForget',{id:j.id,ticket:j.ticket,confirmText:'移除这份整理记录和未被引用的本机原件？浏览器收件箱会保留。'},'text')}
async function handle(j){
 if(j.course!==K.view.course)throw Error('请切换到资料对应的课程。')
 const f=linked(j.id)
 if(f)return G.reader(kb(f.id))
 if(pending(j))return waiting(j)
 if(j.status==='ready')return G.review(j)
 source={job:j,course:j.course}
 collect()
}
const plans=()=>[{id:K.view.planId,body:K.view.draft,origin:K.view.unitOrigin},...(K.view.plans||[])]
function citations(f){
 return plans().flatMap(p=>LessonFlow.fromDraft(p.body,p.origin).steps.filter(x=>x.resources.includes(f.id))
  .map(step=>({planId:p.id,lesson:p.body.lesson,step,ref:step.references?.find(r=>r.id===f.id)})))
}
Object.assign(H,{
 agRefresh:()=>refresh(),
 agMore(){limit=limit===3?Infinity:3;draw()},
 async agExample({sample},el){
  if(!Object.hasOwn(names,sample))return
  return busy(el,'读取中…',()=>H.mbAgentSave({title:names[sample],text:names[sample],sample}))
 },
 agOpen:async({id})=>handle(await api('job',{id})),
 agStart:(p,el)=>busy(el,'送入本机…',()=>launch(p)),
 agCancel:async({id})=>{apply(await api('cancel',{id}));modal.close();note('已暂停，原件保留在本机。')},
 agForget:async p=>{apply(await api('forget',p));modal.close();note('已移除整理记录。')},
 agAgain:async({id})=>{const job=await api('job',{id});source={job,course:job.course};collect()}
})
const G=K.agent={headers,name,enabled,panel,bar,mount,intake,intakeBtn,settingsBtn,showBox,tip,foot,api,apply,refresh,kb,alive,removeBtn,
 plans,citations,busy,size,get state(){return state}}
})(globalThis.Kickoff)
