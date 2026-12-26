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
  '<details><summary>来源与原件</summary>'+para(j.source,'mxa-source')+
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
function graphChoice(j){
 const list=nodes(),matches=j.matched||[],ids=matches.map(x=>x.id)
 const order=n=>ids.includes(n.id)?ids.indexOf(n.id):Object.hasOwn(roles,n.kind)?20:30
 const choices=[...list].sort((a,b)=>order(a)-order(b)).map(n=>{
  const hit=matches.find(m=>m.id===n.id)
  return '<label class="mxa-node"><input type="checkbox" data-node="'+E(n.id)+'" '+(hit&&hit.score>=1.5?'checked':'')+'><span><b>'+E(graphLabel(n))+'</b>'+
   (hit?'<small>'+E(hit.reason)+'</small>':'')+'</span></label>'
 }).join('')
 return '<header id="mxa-graph-title"><h3>关联课程图谱</h3><span id="mxa-nodes-total"></span></header>'+
  sub(matches.length?'优先显示与材料用词相近的节点。请核对已选项。':'请按教学用途选择至少一个节点。')+
  '<input id="mxa-node-search" type="search" placeholder="搜索知识、技能、课程能力、思政、素质或其他节点" aria-label="查找图谱节点">'+
  '<div class="mxa-nodes">'+(choices||sub('当前图谱为空。请先在课程图谱中创建节点。'))+'</div>'
}
function review(j){
 clear();view={j}
 showBox('核对知识与图谱','<div class="mxa-context">'+tag(K.view.draft.name)+tag(j.method)+tag(j.skill+' V'+j.version)+btn('核对图谱','agShowGraph',{},'soft','mbSource')+'</div>'+
  form('agApprove','<div class="mxa-columns">'+mediaBox(j)+'<div class="mxa-edit">'+
   input('title','资料标题',j.title,'text',90)+
   '<div class="mxa-grid">'+select('purpose','教学用途',L.purposes,j.format==='视频'?'示范案例':'知识讲解')+
    input('author','作者或出处（选填）',j.author,'text',90,false)+'</div>'+
   '<header><h3>核心知识点</h3><small id="mxa-n"></small></header>'+sub('直接修改或移除，点击来源证据下的「选作要点」可补充。')+
   j.notes.map(sub).join('')+'<div id="mxa-points">'+j.points.map(pointBlock).join('')+'</div>'+
   graphChoice(j)+input('tags','标签（选填，用顿号分隔）','','text',260,false)+'</div></div>'+
   foot(check('confirm','已核对内容与授权，仅教师可见')+
    btn('重新整理','agAgain',{id:j.id},'text')+G.removeBtn(j)+submit('确认入库','tick')),'',{id:j.id}),'mxa-review')
 proof(j,true)
 const graph=$('.mxa-nodes'),find=$('#mxa-node-search')
 find.oninput=()=>{for(const entry of graph.children)entry.hidden=!entry.textContent.toLowerCase().includes(find.value.trim().toLowerCase())}
 graph.onchange=counts
 counts()
}
function counts(){
 $('#mxa-n').textContent=$('#mxa-points').children.length+' / 8'
 const total=modal.querySelectorAll('[data-node]:checked').length
 $('#mxa-nodes-total').textContent='已选 '+total
 modal.querySelector('[data-a=agShowGraph] span').textContent=total?'核对图谱 · 已选 '+total:'选择图谱节点'
}
async function approve(p,el){
 const j=view.j
 if(p.id!==j.id||K.view.course!==j.course)return fail('课程已切换，请重新打开。')
 const entries=Array.from(el.querySelectorAll('.mxa-point'),x=>({index:+x.dataset.index,point:x.querySelector('textarea').value.trim()}))
 const nodeIds=Array.from(el.querySelectorAll('[data-node]:checked'),x=>x.dataset.node)
 if(!entries.length)return fail('请从来源证据中保留至少一个要点。')
 if(!nodeIds.length){fail('请至少选择一个图谱节点。');return H.agShowGraph()}
 if(!p.confirm)return fail('请核对来源、知识点和关联，再勾选确认。')
 const result=await K.send('agentApprove',{...p,job:j.id,ticket:j.ticket,graph:j.graph,nodeIds,entries},'','已存入个人知识库并关联本课程')
 if(!result)return
 try{
  const store=MixBrainStore.open(MixBrainStore.scope(K)),q=await store.get(j.brain)
  if(q&&!q.sorted)await store.update(q,{...q,tags:q.tags.join('、')})
 }catch{note('知识库已保存，浏览器收件箱的整理标记未更新。')}
 if(modal.open||K.view.course!==j.course)return
 const f=kb(result.id)
 showBox('已关联课程知识库','<div class="mxa-done">'+ic('tick')+'<h3>'+E(f.title)+'</h3>'+sub(f.agent.segments.length+' 个知识点 · 个人知识库 · 教师私有')+'</div>'+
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
  '<h3>关联图谱</h3>'+badges(f)+'<h3>备课引用 · '+places.length+'</h3>'+(rows||sub('尚未引用到教学环节。'))+'</div></div>'+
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
 agShowGraph(){
  $('#mxa-graph-title').scrollIntoView({block:'start'})
  $('#mxa-node-search').focus({preventScroll:true})
 },
 agSeek({index}){
  const line=view?.j.lines[index]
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
Object.assign(G,{review,reader,citation})
})(globalThis.Kickoff,globalThis.Kickoff.agent,globalThis.CourseLibrary,globalThis.CourseAtlas,globalThis.LessonFlow)
