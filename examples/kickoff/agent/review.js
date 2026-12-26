'use strict'
;(function(K,G,L,A,F){
const {btn,esc:E,handlers:H,tag,note,fail,form,sub,check,input,area,select,opts,para,row,$,submit}=K
const {api,showBox,foot,tip,kb,busy,size}=G,modal=$('#modal')
let view,placement,urls=[],endAt,stopTimer
const stamp=x=>Math.floor(x/60)+':'+String(Math.floor(x%60)).padStart(2,'0')+(x%1?'.'+String(Math.floor((x%1)*10)):'')
const time=x=>x?.start!=null?stamp(x.start)+' – '+stamp(x.end):''
function sourceLine(x){
 return [x.kind,time(x),x.page?'第 '+x.page+' 页':x.picture?'图 '+x.picture:x.part?'第 '+x.part+' 段':''].filter(Boolean).join(' · ')
}
const roles={knowledge:'知识',skill:'技能',course:'课程能力',value:'思政',quality:'素质'}
const nodes=()=>L.graph(K.view).nodes
const graphLabel=n=>(roles[n.kind]||A.by[n.kind].label)+' · '+n.title
function clear(){
 for(const src of urls)URL.revokeObjectURL(src)
 clearTimeout(stopTimer);urls=[];view=placement=null;endAt=null
}
modal.addEventListener('close',()=>{if(!modal.open)clear()})
function mediaBox(j){
 const assets=j.assets.map((a,index)=>btn((index?'配图或附件 '+index:'保存原件')+' · '+size(a.size),'agFile',{index},'text','mbUpload')).join('')
 return '<div class="mxa-source-side"><div id="mxa-media"></div>'+
  '<div class="mxa-metadata"><b>'+E(j.format||'已保存')+(j.duration?' · '+E(stamp(j.duration)):'')+'</b>'+
  (L.safeURL(j.url)?K.link('打开来源',j.url):'')+'</div>'+
  '<details><summary>来源与原件</summary>'+para(j.source,'mxa-source')+(j.origin?sub('原片来自'+(j.origin==='WorkBuddy'?' WorkBuddy · mix-download-skill':j.origin)):'')+
  sub(j.licence)+'<div class="actions">'+assets+'</div>'+sub('网页原始代码以纯文本保存，不在页面执行。')+'</details>'+
  '<div class="mxa-evidence-top"><b>来源证据 · '+j.lines.length+'</b><input type="search" id="mxa-line-search" placeholder="查找原文" aria-label="查找原文"></div>'+
  '<div class="mxa-lines" id="mxa-lines"></div></div>'
}
async function blobUrl(j,i){
 if(!j.assets[i]||view?.j!==j)return
 const blob=await api('content',{index:i,id:j.id,ticket:j.ticket})
 if(view?.j!==j||!modal.open)return
 const url=URL.createObjectURL(blob);urls.push(url);return url
}
async function preview(j,clip){
 const host=$('#mxa-media')
 if(!host)return
 const a=j.assets[0],movie=['video','audio'].includes(a?.kind)
 const picks=movie?[0]:j.assets.map((a,i)=>a.kind==='image'?i:-1).filter(x=>x>=0)
 if(!picks.length)return
 host.innerHTML=sub('正在读取本机原件…')
 const files=await Promise.all(picks.map(i=>blobUrl(j,i)))
 if(!host.isConnected||!files.every(Boolean))return
 host.innerHTML=''
 if(movie){
  const media=document.createElement(a.kind)
  media.controls=media.playsInline=true
  media.onloadedmetadata=()=>{const q=view?.clip||clip;if(q?.start!=null){media.currentTime=q.start;endAt=q.end}}
  media.onerror=()=>{if(host.isConnected)host.append('当前浏览器无法播放此编码，可保存原件后查阅。')}
  function guard(){
   clearTimeout(stopTimer)
   if(endAt==null||!host.isConnected||media.paused||media.seeking)return
   const remaining=endAt-media.currentTime
   if(remaining<=.006){
    const target=endAt
    endAt=null;media.pause()
    if(Math.abs(target-media.currentTime)>.003)media.currentTime=target
   }else stopTimer=setTimeout(guard,Math.max(5,Math.min(350,remaining*1000/(media.playbackRate||1))))
  }
  media.ontimeupdate=media.onplaying=media.onratechange=media.onseeked=guard
  media.onseeking=()=>{if(media.currentTime>=(endAt??Infinity)+.3)endAt=null}
  host.appendChild(media);media.src=files[0]
 }else{
  for(const [i,url] of files.entries()){
   const img=new Image()
   img.alt=j.assets[picks[i]].caption||'原件图片 '+(i+1)
   img.src=url;host.append(img)
  }
 }
}
function listen(clip){
 const el=$('#mxa-media :is(video,audio)')
 if(clip?.start==null)return
 view.clip=clip
 if(!el||!el.readyState)return note('原件就绪后将定位到片段起点。')
 el.currentTime=clip.start;endAt=clip.end
 el.play().catch(()=>note('请点击播放器查看片段。'))
}
function proof(j,editing,clip){
 const lines=$('#mxa-lines'),find=$('#mxa-line-search')
 function paint(){
  const query=find.value.trim().toLowerCase()
  lines.innerHTML=j.lines.map((x,i)=>{
   if(query&&!x.text.toLowerCase().includes(query))return ''
   return '<article id="mxa-line-'+i+'"><div><small>'+E(sourceLine(x))+'</small>'+
    (x.start!=null&&j.duration?btn('播放','agSeek',{index:i},'text','play'):'')+
    (editing?btn('选作要点','agAddPoint',{index:i},'text','plus'):'')+'</div>'+para(x.text)+'</article>'
  }).join('')||sub('没有匹配的原文。')
 }
 find.oninput=paint;paint()
 preview(j,clip).catch(e=>{if(lines.isConnected)fail(e.message)})
}
function pointBlock(x){
 const src=view.j.lines[x.index]
 return '<article class="mxa-point" data-index="'+x.index+'"><div>'+btn(sourceLine(src),'agSeek',{index:x.index},'text',src.start!=null&&view.j.duration?'play':'docs')+
  btn('移除','agDropPoint',{},'text','cross')+'</div>'+
  '<textarea maxlength="400" rows="2" required aria-label="编辑知识点">'+E(x.point)+'</textarea>'+
  '<details><summary>对照原话</summary>'+para(src.text)+'</details></article>'
}
const selected=()=>Array.from(modal.querySelectorAll('[data-node]:checked'),x=>x.dataset.node)
function graphChoice(j,f){
 const matches=f?[]:j.matched,initial=view.initial
 const order=n=>initial.includes(n.id)?0:matches.some(m=>m.id===n.id)?1:roles[n.kind]?2:3
 const list=[...nodes()].sort((a,b)=>order(a)-order(b))
 const choices=list.map(n=>{
  const hit=matches.find(m=>m.id===n.id)
  return '<label class="mxa-node"><input type="checkbox" data-node="'+E(n.id)+'" '+(initial.includes(n.id)?'checked':'')+'><span><b>'+E(graphLabel(n))+'</b>'+
   (hit?'<small>'+E([hit.reason,hit.history].filter(Boolean).join(' · '))+'</small>':'')+'</span></label>'
 }).join('')
 return '<section class="mxa-association"><header id="mxa-graph-title"><h3>'+(f?'复核图谱关联':'自动关联')+'</h3><small id="mxa-nodes-total"></small></header>'+
  (!f?sub(j.graphMethod+' · '+(j.autoIds.length?'可点出处核对':'没有充分依据，可以不关联')):'')+
  '<div id="mxa-matched" aria-live="polite"></div>'+
  (!f?(j.hints||[]).map(h=>sub('审核参考　'+h.count+' 份相近资料曾采用「'+h.method+'」')).join(''):'')+
  (choices?'<details class="mxa-revise" '+(f?'open':'')+'><summary>纠正关联</summary>'+
   '<input id="mxa-node-search" type="search" placeholder="查找本课程节点" aria-label="查找图谱节点">'+
   '<div class="mxa-nodes">'+choices+'</div><div class="actions">'+btn('全部取消','agResetLinks',{empty:true},'text')+
   btn(f?'还原已审关联':'恢复自动关联','agResetLinks',{},'text')+'</div></details>':'')+'</section>'
}
function memoryFields(j,d={}){
 const methods=['核对原文','回看片段','对照岗位任务','对照课程标准','课堂验证','同行复核']
 return '<section class="mxa-method"><header><h3>审核方式</h3><small>选填</small></header>'+

  '<div class="mxa-presets">'+methods.map(method=>btn(method,'agMethod',{method},'soft')).join('')+'</div>'+
  input('reviewMethod','也可填写自己的方法',d.reviewMethod,'text',50,false)+
  area('reviewNote','判断依据或疑问',d.reviewNote,400,false,2).replace('<textarea ','<textarea placeholder="例如，回看片段后发现是镜像，不能作为越轴示例。" ')+
  check('excludeMemory','只记录本次审核，不用于后续参考',d.excludeMemory)+
  sub('本课私有。记录打开过的出处、要点修改、关联变化及审核说明。存疑的资料不参与参考。')+'</section>'
}
function review(j,f){
 clear()
 const d=f?{}:j.deferred||{},resumed=d.manual&&d.graph===j.graph
 view={j,f,initial:f?f.nodeIds:resumed?d.nodeIds:j.autoIds,viewed:new Set(d.viewed||[])}
 const main=f?
  '<div class="mxa-grid">'+select('format','资料格式',L.formats,f.format)+select('purpose','教学用途',L.purposes,f.purpose)+'</div>'+
  graphChoice(j,f)+sub('可纠正关联与知识点表述。文字会同步到引用它的教师备课视图，原件、片段范围、既有追问和发布版保持不变。')+
  '<h3>已审核要点</h3>'+f.agent.segments.map((x,i)=>'<article class="mxa-proof">'+btn(sourceLine(x),'agSeek',{index:x.index},'text','docs')+
   '<textarea maxlength="400" required rows="2" data-recheck aria-label="复核第 '+(i+1)+' 条知识点">'+E(x.point)+'</textarea>'+sub('原文　'+x.quote)+'</article>').join(''):
  input('title','资料标题',d.title??j.title,'text',90)+
  (d.ticket?tip('已恢复上次暂存的审核意见。'+(d.manual&&!resumed?'图谱有更新，已重新匹配。':'')):'')+
  graphChoice(j)+
  '<header><h3>核心知识点</h3><small id="mxa-n"></small></header>'+sub('可以直接修改，或从来源证据补充。')+
  j.notes.map(sub).join('')+'<div id="mxa-points">'+(d.entries||j.points).map(pointBlock).join('')+'</div>'+
  '<div class="mxa-grid">'+select('purpose','教学用途',L.purposes,d.purpose||(j.format==='视频'?'示范案例':'知识讲解'))+
   input('author','作者或出处（选填）',d.author??j.author,'text',90,false)+'</div>'+
  input('tags','标签（选填，用顿号分隔）',d.tags,'text',260,false)
 const actions=f?btn('取消','close',{},'text')+submit('保存复核','tick'):
  btn('重新整理','agAgain',{id:j.id},'text')+G.removeBtn(j)+btn('存疑，稍后复核','agDefer',{},'soft')+submit('通过审核','tick')
 showBox(f?'复核已审资料':d.ticket?'继续复核':'人工审核','<div class="mxa-context">'+tag(K.view.draft.name)+tag('个人知识库 · 私有')+tag(j.method)+
  btn('查看关联','agShowLinks',{},'soft','mbSource')+btn('记录审核方式','agShowMethod',{},'soft','edit')+'</div>'+
  form('agApprove','<div class="mxa-columns">'+mediaBox(j)+'<div class="mxa-edit">'+main+memoryFields(f?{}:j,d)+'</div></div>'+
   foot((f?'':sub('核实原件与提取内容后，通过审核即可引用。'))+actions),'',{id:j.id}),'mxa-review')
 proof(j,!f)
 const graph=$('.mxa-nodes'),find=$('#mxa-node-search')
 if(find)find.oninput=()=>{for(const entry of graph.children)entry.hidden=!entry.textContent.toLowerCase().includes(find.value.trim().toLowerCase())}
 if(graph)graph.onchange=counts
 $('#mxa-points')?.addEventListener('toggle',e=>{
  if(e.target.open)view.viewed.add(+e.target.closest('.mxa-point').dataset.index)
 },true)
 counts()
}
function precedent(hit){
 if(!hit.history)return ''
 const examples=(hit.examples||[]).map(x=>'<li>'+tag(x.kept?'保留':'移除')+' '+E(x.title)+
  (x.method||x.note?sub([x.method,x.note].filter(Boolean).join(' · ')):'')+'</li>').join('')
 return '<details class="mxa-history'+(hit.conflict?' mxa-divided':'')+'"><summary>'+E(hit.history)+'</summary>'+
  (examples?'<ul>'+examples+'</ul>':'')+sub('列举近期相似资料。请以本次原文为准。')+'</details>'
}
function counts(){
 const {j,f}=view,ids=selected()
 if(!f)$('#mxa-n').textContent=$('#mxa-points').children.length+' / 8'
 const changed=ids.length!==j.autoIds.length||ids.some(id=>!j.autoIds.includes(id))
 if(!f)$('#mxa-graph-title h3').textContent=changed?'已手动纠正':'自动关联'
 $('#mxa-nodes-total').textContent=ids.length+' 个节点'
 $('#mxa-matched').innerHTML=ids.map(id=>{
  const n=nodes().find(n=>n.id===id),hit=!f&&j.matched.find(x=>x.id===id)
  const evidence=hit?j.lines[hit.index]:null
  return '<div class="mxa-match"><div><b>'+E(graphLabel(n))+'</b>'+
   (evidence?btn(sourceLine(evidence),'agSeek',{index:hit.index},'text',evidence.start!=null?'play':'docs'):'')+'</div>'+
   (hit?sub(hit.reason)+precedent(hit):'')+'</div>'
 }).join('')||sub('无关联节点，仍可保留知识点。')
}
async function approve(p,el,defer=false){
 const {j,f:existing,viewed}=view
 if(p.id!==j.id||K.view.course!==j.course)return fail('课程已切换，请重新打开。')
 const ids=selected(),changed=existing||ids.length!==j.autoIds.length||ids.some(id=>!j.autoIds.includes(id))
 const meta={...p,viewed:[...viewed],graph:j.currentGraph||j.graph,...(changed?{nodeIds:ids}:{})}
 if(existing){
  const points=Array.from(el.querySelectorAll('[data-recheck]'),e=>e.value.trim())
  const result=await K.send('agentCorrect',{...meta,id:existing.id,ticket:j.ticket,points},'','已保存复核意见与关联。')
  if(result)await reader(kb(existing.id))
  return
 }
 const entries=Array.from(el.querySelectorAll('.mxa-point'),x=>({index:+x.dataset.index,point:x.querySelector('textarea').value.trim()}))
 if(!defer&&!entries.length)return fail('请从来源证据中保留至少一个要点。')
 const result=await K.send(defer?'agentDefer':'agentApprove',{...meta,job:j.id,ticket:j.ticket,memory:j.memory,confirm:!defer,entries},'',
  defer?'已保存审核草稿，复核前不会引用或参与参考。':'已通过审核，可引用到备课。')
 if(!result||defer)return
 try{
  const store=MixBrainStore.open(MixBrainStore.scope(K)),q=await store.get(j.brain)
  if(q&&!q.sorted)await store.update(q,{...q,tags:q.tags.join('、')})
 }catch{note('知识库已保存，浏览器收件箱的整理标记未更新。')}
 if(modal.open||K.view.course!==j.course)return
 const f=kb(result.id)
 showBox('已通过人工审核','<div class="mxa-done">'+ic('tick')+'<h3>'+E(f.title)+'</h3>'+sub(f.agent.segments.length+' 个知识点 · 个人知识库 · 教师私有')+'</div>'+
  badges(f)+sub('原件只保存一份。可以在不同课次和环节引用，学生端不会自动收到。')+
  foot(btn('稍后再用','close',{},'text')+btn('在知识库查看','agLibrary',{id:f.id},'soft')+btn('引用到备课','agPlace',{id:f.id},'primary','clip')))
}
const badges=f=>'<div class="mxa-context">'+f.nodeIds.map(id=>{const n=nodes().find(x=>x.id===id);return tag(n?graphLabel(n):'原节点已移除')}).join('')+'</div>'
function citation(f,x){
 const q=x.references?.find(t=>t.id===f?.id)
 if(!f?.agent)return ''
 const point=f.agent.segments[q?.segment]?.point
 return [q?.usage||'教师知识库',time(q),point,q?.question?'追问　'+q.question:'','仅供教师'].filter(Boolean).join(' · ')
}
async function reader(f,ref){
 const j=await api('job',{id:f.agent.jobId})
 if(j.course!==K.view.course||!G.alive(f))throw Error('请重新核对原件及课程。')
 clear();view={j}
 const editable=['brain','knowledge','materials'].includes(K.page)
 const places=G.citations(f)
 const rows=places.map(({step,lesson,planId,ref:r})=>
  row(step.code+' · '+step.title,[lesson,r?.usage,time(r)].filter(Boolean).join(' · '),editable?
   btn('调整','agPlace',{id:f.id,planId,stepId:step.id},'text')+btn('移除','agUnlink',{id:f.id,planId,stepId:step.id,confirmText:'从「'+lesson+'」的这个备课环节移除引用？将切换到该草稿，原件和发布版保持不变。'},'text'):'')).join('')
 showBox(f.title,'<div class="mxa-context">'+tag('教师私有')+tag(f.purpose)+tag(f.agent.method)+'</div>'+
  '<div class="mxa-columns">'+mediaBox(j)+'<div class="mxa-edit">'+
  (ref?tip([ref.usage,time(ref),ref.question].filter(Boolean).join('　'))+
   (time(ref)?btn('播放引用片段','agReplay',{},'primary','play'):''):'')+
  (f.agent.author?sub('原作者或出处　'+f.agent.author):'')+
  '<h3>已确认的知识</h3>'+f.agent.segments.map((x,i)=>'<article class="mxa-proof '+(ref?.segment===i?'is-chosen':'')+'">'+
   btn(sourceLine(x),'agSeek',{index:x.index},'text',x.start!=null&&j.duration?'play':'docs')+para(x.point)+
   (x.point!==x.quote?sub('原话　'+x.quote):'')+'</article>').join('')+
  '<header><h3>关联图谱</h3>'+btn('重新审核','agRecheck',{id:f.id},'text','edit')+'</header>'+badges(f)+'<h3>备课引用 · '+places.length+'</h3>'+(rows||sub('尚未引用到教学环节。'))+'</div></div>'+
  foot(btn('关闭','close',{},'text')+(editable?btn('引用到备课','agPlace',{id:f.id},'primary','clip'):'')),'mxa-review')
 view.ref=ref
 proof(j,false,ref)
}
function place({id,planId,stepId}){
 const f=kb(id),plans=G.plans()
 clear();placement={f,plans,course:K.view.course}
 showBox('引用到备课',tag(K.view.draft.name)+para(f.title)+
  form('agAttach',select('planId','教学任务',plans.map((p,i)=>[p.id,(i?'':'当前 · ')+p.body.lesson]),planId||K.view.planId)+
   '<div id="mxa-step"></div><div id="mxa-ref"></div>'+
   sub('只修改所选课次的备课草稿。不会将原件、片段或追问发给学生。')+
   foot(btn('取消','close',{},'text')+submit('引用并查看环节','clip')),'',{id}),'mxa-place')
 const lesson=modal.querySelector('[name=planId]')
 const steps=active=>{
  const plan=plans.find(q=>q.id===lesson.value)
  const rows=F.fromDraft(plan.body,plan.origin).steps
  const first=rows.find(s=>s.resources.includes(id))||rows.find(s=>/^P2(-1)?$/.test(s.code))||rows[0]
  $('#mxa-step').innerHTML=select('stepId','教学环节',rows.map(s=>[s.id,F.label(s)+(s.resources.includes(id)?' · 已引用':'')]),active||first.id)
  const picker=$('#mxa-step select')
  picker.onchange=()=>fields(rows.find(s=>s.id===picker.value),f)
  picker.onchange()
 }
 lesson.onchange=()=>steps()
 steps(stepId)
}
function fields(step,f){
 const old=step.references?.find(x=>x.id===f.id),segments=f.agent.segments
 const linked=nodes().filter(n=>f.nodeIds.includes(n.id)&&n.kind==='knowledge')
 const aligned=segments.findIndex(x=>linked.some(n=>n.title.length>=2&&x.point.includes(n.title.slice(0,Math.min(4,n.title.length)))))
 const seed=old?.segment??Math.max(0,aligned)
 const use=/导入|热身/.test(step.title)?'导入提问':/实践|练习|制作/.test(step.title)?'指导练习':/总结/.test(step.title)?'复盘与迁移':'示范讲解'
 $('#mxa-ref').innerHTML=(old?tip('此环节已引用这份原件，保存会更新用途和片段。'):'')+
  select('segment','侧重知识点',segments.map((s,i)=>[String(i),[i+1+'．',time(s),s.point].filter(Boolean).join(' ')]),seed)+
  '<div id="mxa-ref-part"></div>'+
  input('usage','环节用途',old?.usage||use,'text',90)+area('question','课堂追问（选填）',old?.question||'',320,false,2)
 const choice=$('#mxa-ref select'),question=$('#mxa-ref textarea')
 let generated
 function segment(init){
  const point=segments[+choice.value],duration=f.agent.duration
  const timecode=init&&old?old:point
  const timed=duration&&timecode.start!=null
  const hint=f.agent.question.replaceAll('{知识点}',()=>point.point.slice(0,80).replace(/[。！？!?]+$/,'')).slice(0,320)
  if((init&&!old)||!init&&generated===question.value)question.value=hint
  generated=hint
  const field=(k,label,t)=>'<label><span>'+label+'</span><input type="number" min="0" max="'+duration+'" name="'+k+'" step="any" value="'+t+'"></label>'
  $('#mxa-ref-part').innerHTML=tip(point.point)+sub(sourceLine(point))+
   (duration?check('clip','仅引用指定片段（全长 '+stamp(duration)+'）',timed)+
    '<div class="mxa-grid" id="mxa-range">'+field('start','开始秒数',timecode.start??0)+field('end','结束秒数',timecode.end??duration)+'</div>':'')
  if(duration){
   const clip=$('#mxa-ref-part input[type=checkbox]')
   clip.onchange=()=>{$('#mxa-range').hidden=!clip.checked;for(const x of $('#mxa-range').querySelectorAll('input')){x.disabled=!clip.checked;x.required=clip.checked}}
   clip.onchange()
  }
 }
 choice.onchange=()=>segment(false)
 segment(true)
}
async function attach(p,el){
 if(!placement||p.id!==placement.f.id||K.view.course!==placement.course)return fail('请重新选择课次和环节。')
 const data={id:p.id,planId:p.planId,stepId:p.stepId,usage:p.usage,question:p.question,segment:+p.segment}
 if(p.clip){
  if(!p.start||!p.end||+p.start<0||+p.end<=+p.start||+p.end>placement.f.agent.duration)return fail('请填写在原件时长内、先后顺序正确的起止秒数。')
  Object.assign(data,{start:+p.start,end:+p.end})
 }
 await busy(el,'写入草稿…',async()=>{
  const result=await K.send('agentPlace',data,'prep','已引用到当前环节，仅教师可见')
  if(!result||K.page!=='prep'||K.view.planId!==result.planId)return
  H.lfTab({id:result.stepId})
  requestAnimationFrame(()=>{const block=$('.lf-refs');if(block){block.scrollIntoView({block:'center'});block.classList.add('mxa-new-ref')}})
 })
}
Object.assign(H,{
 agApprove:(p,el)=>busy(el,'保存中…',()=>approve(p,el)),
 agPlace:place,agAttach:attach,agRead:({id})=>reader(kb(id)),
 agLibrary:({id})=>K.kb.openTab('all',id),
 agReplay:()=>listen(view.ref),
 agShowLinks(){$('.mxa-association').scrollIntoView({block:'start'})},
 agShowMethod(){
  $('.mxa-method').scrollIntoView({block:'nearest'})
  if(innerWidth>=760)$('.mxa-method [name=reviewMethod]').focus({preventScroll:true})
 },
 agMethod({method}){$('.mxa-method [name=reviewMethod]').value=method},
 agResetLinks({empty}){
  for(const el of modal.querySelectorAll('[data-node]'))el.checked=!empty&&(view.f?.nodeIds||view.j.autoIds).includes(el.dataset.node)
  counts()
 },
 async agRecheck({id}){
  const f=kb(id),j=await api('job',{id:f.agent.jobId})
  if(K.view.course===j.course)review(j,f)
 },
 agDefer(p,el){
  const form=el.form
  const input={...JSON.parse(form.dataset.p),...Object.fromEntries(new FormData(form)),excludeMemory:form.elements.excludeMemory.checked}
  return busy(form,'暂存中…',()=>approve(input,form,true))
 },
 agSeek({index}){
  const line=view?.j.lines[index]
  if(line)view.viewed?.add(+index)
  if(!line)return
  if(!$('#mxa-line-'+index)){$('#mxa-line-search').value='';$('#mxa-line-search').oninput()}
  modal.querySelector('.mxa-lines .is-chosen')?.classList.remove('is-chosen')
  const el=$('#mxa-line-'+index)
  el?.classList.add('is-chosen')
  if(line.start!=null&&view.j.duration){
   listen(line)
   if(innerWidth<760)$('#mxa-media').scrollIntoView({block:'nearest'})
   if(el)$('#mxa-lines').scrollTop=el.offsetTop-$('#mxa-lines').offsetTop
  }else el?.scrollIntoView({block:'nearest'})
 },
 agAddPoint({index}){
  const list=$('#mxa-points')
  if(list.children.length>=8)return fail('每份最多保留 8 个要点，请先移除一条。')
  const x=view.j.lines[index]
  if(x)view.viewed.add(+index)
  if(!x)return
  list.insertAdjacentHTML('beforeend',pointBlock({index,point:x.text.slice(0,400)}))
  counts();list.lastElementChild.querySelector('textarea').focus()
 },
 agDropPoint(p,el){el.closest('.mxa-point').remove();counts()},
 async agFile({index},el){
  const j=view.j
  await busy(el,'读取中…',async()=>{
   const url=await blobUrl(j,index)
   if(!url)return
   const link=document.createElement('a')
   link.href=url;link.download=j.title.replace(/[\/\\:*?"<>|\x00-\x1f]/g,'_')+(index?'-'+index:'')+'.'+j.assets[index].ext
   link.click()
  })
 },
 async agUnlink(p){
  const result=await K.send('agentUnlink',p,'','已从备课环节移除，保留原件和其他引用。')
  if(result)await reader(kb(p.id))
 }
})
function auditCard(e){
 const file=G.alive(K.view.resources.find(f=>f.id===e.item))
 const title=id=>e.nodes.find(n=>n.id===id)?.title||'已移除节点'
 const snapshot=ids=>ids.map(title).join('、')||'无关联'
 const method=e.method||'未注明方式'
 const reason=e.changes.at(-1)?.reason
 const action=e.action==='defer'?'存疑':e.action==='correct'?'复核':e.points.edited||e.points.added||e.points.removed||
  e.after.length!==e.before.length||e.after.some(id=>!e.before.includes(id))?'调整后通过':'通过'
 const edits=e.points?[e.points.edited?'改写 '+e.points.edited+' 条':'',e.points.added?'新增 '+e.points.added+' 条':'',e.points.removed?'移除 '+e.points.removed+' 条':''].filter(Boolean):[]
 const wording=(e.points?.changes||[]).map(change=>'<div class="mxa-wording">'+
  (change.before?sub('修改前　'+change.before):'')+(change.after?sub('修改后　'+change.after):'')+'</div>').join('')
 const timeline=e.changes.map(q=>sub(K.day(q.at)+'　'+(q.excluded?'不再参考':'恢复参考')+(q.reason?' · '+q.reason:''))).join('')
 const detail=e.action==='defer'?sub('暂存审核意见，尚未确认。'):
  sub((e.action==='correct'?'复核前':'自动关联')+'　'+snapshot(e.before))+sub('审核后　'+snapshot(e.after))
 return '<article class="mxa-record"><header><b>'+E(e.title)+'</b>'+tag(e.status,e.status==='可供参考'?'green':'')+'</header>'+
  sub(K.day(e.at)+' · 本机教师 · '+action+' · '+method)+
  (e.note?para(e.note):'')+
  (reason&&e.excluded?sub('排除原因　'+reason):'')+
  '<details><summary>查看审核过程</summary>'+detail+
  (e.viewed.length?sub('定位过原文第 '+e.viewed.map(i=>i+1).join('、')+' 条'):'')+
  (edits.length?sub(edits.join(' · ')):'')+wording+timeline+'</details>'+
  '<div class="actions">'+(e.current&&file&&e.action!=='defer'?btn(e.excluded?'恢复参考':'不再参考','agExclude',{review:e.id,exclude:!e.excluded},'text'):'')+
  (file?btn('查看原件','agRead',{id:e.item},'text')+btn('重新审核','agRecheck',{id:e.item},'soft'):
   e.current&&e.action==='defer'&&K.view.resources.some(f=>f.agent?.jobId===e.job)?btn('继续复核','agOpen',{id:e.job},'soft'):'')+'</div></article>'
}
async function memoryPage(){
 const course=K.view.course
 const {items,paused,methods,practices}=await api('memory',{course})
 if(course!==K.view.course)return
 clear()
 const usable=items.filter(e=>e.status==='可供参考')
 const cards=methods.map(({method,count})=>'<span>'+E(method)+'<b>'+count+' 份</b></span>').join('')
 showBox('审核记忆','<div class="mxa-context">'+tag(K.view.draft.name)+tag('教师私有')+
  btn(paused?'启用本课参考':'暂停本课参考','agToggleMemory',{pause:!paused},'soft')+'</div>'+
  (paused?tip('本课已暂停参考。继续记录审核过程，自动关联只看本次内容。'):'')+
  '<h3>本课审核方法</h3><div class="mxa-patterns">'+cards+'</div>'+
  sub(cards?'按近期有效资料计数，每份原件只算一次。':'审核时可记录自己的方法，系统会在这里归纳。')+
  (practices.length?sub('常见操作　'+practices.map(([name,count])=>name+' '+count+' 份').join(' · ')):'')+
  '<details class="mxa-how"><summary>系统如何参考这些经验</summary>'+
  sub('先看本次原文。至少两份相近资料的判断一致，才可能微调已有匹配的排序。没有足够原文依据时，历史不会新增关联。')+
  sub('只参考本课最近 180 天内的有效审核，时间越久影响越小。单纯点击通过、存疑、已排除、已失效或相关节点已变化的记录不参与。存在分歧时，相关节点只看本次证据。')+
  sub('审核说明只供教师回看。可排除误审，也可重新审核以更新关联，操作过程会保留。')+'</details>'+
  '<div class="mxa-log-title"><h3>审核记录 · '+items.length+'</h3><small>'+usable.length+' 份可供参考</small></div>'+
  (items.length?'<input type="search" id="mxa-memory-search" aria-label="筛选审核记录" placeholder="搜索资料、审核方法、节点或意见">'+
   '<div class="mxa-log">'+items.map(auditCard).join('')+'</div><p id="mxa-empty" hidden>没有符合条件的记录</p>':sub('还没有审核记录。试试图文或短片示例。'))+
  foot(btn('完成','close',{},'soft')),'mxa-config mxa-memory')
 const input=$('#mxa-memory-search')
 if(input)input.oninput=()=>{
  const term=input.value.trim().toLowerCase()
  let count=0
  for(const el of modal.querySelectorAll('.mxa-record')){
   el.hidden=!el.textContent.toLowerCase().includes(term)
   if(!el.hidden)count++
  }
  $('#mxa-empty').hidden=!!count
 }
}
Object.assign(H,{
 agMemory:memoryPage,
 agExclude(p){
  showBox(p.exclude?'不再参考这次审核':'恢复参考这次审核',
   sub('只调整后续建议的参考范围。已审核的图谱关联、备课和发布内容都保持原样。')+
   form('agChangeMemory',area('reason','原因（选填）','',200,false,2)+
    foot(btn('返回','agMemory',{},'text')+submit(p.exclude?'确认排除':'确认恢复')),'',p))
 },
 async agChangeMemory(p){
  if(await K.send('agentMemory',p,'',p.exclude?'已排除该次判断。':'已恢复该次审核的参考资格。'))await memoryPage()
 },
 async agToggleMemory(p){
  if(await K.send('agentMemory',p,'',p.pause?'本课已暂停参考。':'本课已开启参考。'))await memoryPage()
 }
})
Object.assign(G,{review,reader,citation})
})(globalThis.Kickoff,globalThis.Kickoff.agent,globalThis.CourseLibrary,globalThis.CourseAtlas,globalThis.LessonFlow)
