'use strict'
// The editable document participates in the existing per-user tab recovery,
// conflict and atomic save protocol. UI selection is stored separately.
;(function(K,P,F,L,A){
if(!K.prepTrial)return
const {$,M,btn,esc:E,handlers:H,go,tag,sub,para,form,row,note,fail,input,area,select,check,show,send,card}=K
const {copy,slot,steps,list,title,jobOf,time,used,jobs,token}=P
let s=null,pending=null
const T=(icon,label,action,p={},cls='')=>btn(label,action,p,'w-btn '+cls,icon)
const action=(icon,label,a,p={},cls='')=>T(icon,label,a,p,'w-icon '+cls).replace('<button ',()=>'<button aria-label="'+E(label)+'" title="'+E(label)+'" ')
const line=(...items)=>'<div class="w-line">'+items.join('')+'</div>'
const end=(...items)=>'<div class="w-end">'+items.join('')+'</div>'
const badge=(name,tone='')=>'<span class="w-tag '+tone+'">'+E(name)+'</span>'
const dialog=(name,html,cls='')=>{show(name,'<div data-studio-dialog class="w-modal '+cls+'">'+html+'</div>');K.studio?.hydrate?.()}
const close=()=>$('#modal').close()
const names={phase:'课中',left:'本课',focus:'',selected:'',tab:'edit',overview:true,search:'',compact:false}
const key=v=>['prepFlow',K.ctx.runId||'offline',K.user,v.course,v.classId,v.planId].join(':')
const read=(k,fb={})=>{try{return JSON.parse(sessionStorage.getItem(k))||fb}catch{return fb}}
const write=(k,o)=>{try{sessionStorage.setItem(k,JSON.stringify(o))}catch{}}
const remember=()=>{
 if(!s)return
 write(s.key,Object.fromEntries(Object.keys(names).map(k=>[k,s[k]])))
}
const stage=()=>list(s.book.lessonFlow.steps,s.focus),position=()=>slot(s.book,s.focus),picked=()=>list(position()?.cards,s.selected)
function find(id){
 for(const g of s.book.studio.slots){const q=list(g.cards,id);if(q)return {q,g,step:list(s.book.lessonFlow.steps,g.id)}}
 return {}
}
function choose(id,selected=''){
 const entry=slot(s.book,id)
 if(!entry)return
 s.focus=id;s.phase=entry.phase;s.selected=selected||entry.cards[0]?.id||''
 s.overview=false;s.tab='edit'
}
function normalize(){
 const all=steps(s.book,s.phase)
 if(!all.some(t=>t.id===s.focus))s.focus=all[0]?.id||''
 if(!picked())s.selected=position()?.cards[0]?.id||''
 if(!['本课','课程知识库','资源中心','作业库'].includes(s.left))s.left='本课'
}
function makeTools(phone){
 return T('eye',phone?'预览':'学生与大屏','wPreview')+
 T('save2',phone?'保存':'保存草稿','wSave')+T('send','发布检查','preview',{},'primary')
}
function page(v){
 const b=P.makeBook(v),phone=!K.desktop.enabled(v.user)
 const sep=(edge,name)=>'<div class="w-grip '+edge+'" data-edge="'+edge+'" role="separator" aria-label="'+name+'宽度" title="拖动或用左右键调整，双击恢复" aria-orientation="vertical" tabindex="0"><i></i></div>'
 const phoneBar='<div class="w-mobbar">'+action('lfPrevious','教学任务','go',{page:'tasks'})+makeTools(true)+'</div>'
 const inside=(phone?phoneBar:'')+
 '<div id="wb49" class="wb49"><div class="w-switch">'+[['pick','选材'],['edit','编辑'],['order','教序']].map(([tab,l])=>T('',l,'wTab',{tab})).join('')+action('plus','添加内容','wAdd')+'</div>'+
 '<section class="w-pick" aria-label="选材与工具"></section>'+sep('left','选材')+
 '<section class="w-edit" aria-label="本课编排"><div class="w-scroll">'+flowTabs(b,'课中','',true)+'</div><div class="w-ai"></div></section>'+sep('right','教序')+
 '<section class="w-order" aria-label="教学顺序"></section></div>'+
 form('draft','<label hidden><span>备课课次与教学卡</span><textarea name="prepBook" hidden>'+E(JSON.stringify(b))+'</textarea></label>','',{planId:v.planId},'w-raw draft')
 return phone?inside:{center:inside,tools:makeTools(false),status:'本机试用 · 教师确认后才发布'}
}
function mount(){
 const root=$('#wb49'),el=$('textarea[name=prepBook]')
 if(!root||!el){s=null;return}
 const v=K.view,cache=key(v),prior=s?.key===cache?s:null
 let book
 try{book=JSON.parse(el.value)}catch{return fail('本次暂存内容无法解析，请先核对冲突。')}
 const ui=read(cache)
 s={key:cache,v,book,root,el,undo:prior&&prior.el.value===el.value?prior.undo:[],...names,...ui,question:prior?.question||'',leftTop:prior?.leftTop||0}
 if(!ui.phase){
  // New lessons start on the process overview and retain the last visited tab.
  s.focus=steps(book,'课中')[0]?.id||''
 }
 const resize=new ResizeObserver(()=>size())
 resize.observe(root)
 const dispose=K.dispose
 K.dispose=()=>{resize.disconnect();dispose?.()}
 normalize();size();paint()
 for(const grip of root.querySelectorAll('.w-grip'))gripEvents(grip)
 root.addEventListener('input',e=>{
  if(e.target.id==='w-search'){s.search=e.target.value;s.leftTop=0;remember();updateAssets()}
  if(e.target.id==='w-question')s.question=e.target.value
 })
 root.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&s.tab!=='edit')H.wTab({tab:'edit'})
  if(e.key==='Enter'&&e.target.id==='w-question'&&!e.isComposing){e.preventDefault();H.wCoach()}
 })
 root.addEventListener('dragstart',e=>{
  const target=e.target.closest('[data-w-drag]')
  if(!target)return
  e.dataTransfer.setData('application/x-mix-step',target.dataset.wDrag)
  e.dataTransfer.effectAllowed='move'
 })
 root.addEventListener('dragover',e=>{if(e.target.closest('[data-w-drop]')&&e.dataTransfer.types.includes('application/x-mix-step'))e.preventDefault()})
 root.addEventListener('drop',e=>{
  const target=e.target.closest('[data-w-drop]'),source=e.dataTransfer.getData('application/x-mix-step')
  if(!target||!source||!source.includes(':'))return
  e.preventDefault()
  const [kind,id]=source.split(':'),[dest,other]=target.dataset.wDrop.split(':')
  if(!id||!other||id===other)return
  if(kind==='card'&&find(id).q){
   if(dest==='step'&&slot(s.book,other))H.wMove({id,step:other})
   if(dest==='card'&&find(other).q)H.wMove({id,step:find(other).g.id,before:other})
  }
  if(kind==='step'&&dest==='step'&&slot(s.book,id)&&slot(s.book,other))H.wShiftStep({id,other})
 })
 if(pending&&pending.key===cache){
  const p=pending;pending=null
  if(p.step&&slot(s.book,p.step))choose(p.step)
  paint()
  if(p.ref)queueMicrotask(()=>K.studio.pickRef(p.ref))
  if(p.job)queueMicrotask(()=>K.studio.linkJob(p.job,p.separate))
 }
}
function size(){
 if(!s||!s.root.isConnected)return
 const root=s.root,W=root.clientWidth,prefs=read('prep049-widths')
 const compact=W<941
 root.classList.toggle('w-small',compact)
 const max=W-438
 const left=Math.min(Math.max(222,Number(prefs.left)||Math.round(W*.20)),Math.max(222,max-228),435)
 const right=Math.min(Math.max(228,Number(prefs.right)||Math.round(W*.21)),Math.max(228,max-left),440)
 s.widths={left,right}
 for(const [edge,width,min,other,limit] of [['left',left,222,right,435],['right',right,228,left,440]]){
  root.style.setProperty('--w-'+edge,width+'px')
  const grip=$('.w-grip.'+edge)
  for(const [key,value] of Object.entries({min,max:Math.max(min,Math.min(limit,max-other)),now:width}))grip.setAttribute('aria-value'+key,value)
 }
}
function gripEvents(g){
 const e=g.dataset.edge,sign=e==='left'?1:-1
 function set(w){
  const {left,right}=s.widths
  const other=e==='left'?right:left
  const prefs={left,right}
  prefs[e]=Math.round(Math.min(s.root.clientWidth-other-438,Math.max(e==='left'?222:228,w),e==='left'?435:440))
  write('prep049-widths',prefs);size()
 }
 g.ondblclick=()=>{write('prep049-widths',{});size()}
 g.onkeydown=ev=>{
  if(!['Home','End','ArrowLeft','ArrowRight'].includes(ev.key))return
  ev.preventDefault();set(ev.key==='Home'?0:ev.key==='End'?900:s.widths[e]+(ev.key==='ArrowLeft'?-1:1)*sign*(ev.shiftKey?40:12))
 }
 g.onpointerdown=ev=>{
  ev.preventDefault();g.setPointerCapture(ev.pointerId)
  const x=ev.clientX,w=s.widths[e]
  g.onpointermove=a=>{if(g.hasPointerCapture(a.pointerId))set(w+(a.clientX-x)*sign)}
  g.onlostpointercapture=()=>{g.onpointermove=null}
 }
}
function put(){
 s.el.value=JSON.stringify(s.book)
 s.el.dispatchEvent(new Event('input',{bubbles:true}))
 K.desktop.progress()
}
function edit(fn,msg='',options={}){
 if(!s)return
 const before=copy(s.book),ui=[s.focus,s.selected,s.phase,s.overview]
 try{
  fn(s.book)
  normalize()
  const checked=P.parse(M,s.v,s.v.draft,s.book,new Date().toISOString())
  s.book.lessonFlow=checked.lessonFlow;s.book.studio=checked.studio
 }catch(e){s.book=before;[s.focus,s.selected,s.phase,s.overview]=ui;fail(e.message);return false}
 if(!P.equal(before,s.book)){
  s.undo.push({before,ui});if(s.undo.length>28)s.undo.shift()
  put()
 }
 close();paint(options)
 if(msg)note(msg+' · 记得保存草稿')
 return true
}
async function save(ret=false){
 if(!s)return
 const result=await send('draft',{planId:s.v.planId,prepBook:s.el.value},ret?'tasks':'','已保存课次草稿，发布版本保持不变')
 if(result&&s)s.undo=[]
 return result
}
const tip=(items,fn)=>items.length?items.map(fn).join(''):sub('暂无匹配内容。')
const section=(icon,name,act,p)=>T(icon,name,act,p,'w-category').replace('</button>',ic('next')+'</button>')
const item=(icon,label,detail,act,p={},cls='',tail='plus')=>'<button type="button" class="w-item" data-a="'+act+'" data-p="'+E(JSON.stringify(p))+'"><i class="w-chip '+cls+'">'+ic(icon)+'</i><span><b>'+E(label)+'</b><small>'+E(detail)+'</small></span>'+ic(tail)+'</button>'
const iconOf=k=>({视频:'play',图片:'picture',音频:'audio',知识点:'node',主题讨论:'chat',分组任务:'group',作业:'tTask',自测:'edit',线下课堂:'group',示范:'camera',章节:'book',教师提醒:'lock',链接:'link',量规:'tick'}[k]||'docs')
const refs=v=>v.resources.filter(f=>P.exists(f,new Date().toISOString())).flatMap(f=>(f.parts||[f]).map(q=>P.reference(v,f.id,f.parts?q.id:'')))
function curriculumNodes(v){
 return L.graph(v).nodes.filter(n=>['knowledge','skill','question','course','quality','value'].includes(n.kind)&&n.use)
}
const usableNodes=v=>curriculumNodes(v).map(n=>P.reference(v,n.id,'','node'))
function leftBody(){
 const {book:b,v,search,left}=s
 const match=(...parts)=>parts.join(' ').toLowerCase().includes(search.trim().toLowerCase())
 const group=left==='本课',g=L.graph(v)
 const recent=[...new Set(P.cards(b).flatMap(a=>a.refs.map(x=>x.id)))]
 const entries=refs(v).filter(t=>{const f=list(v.resources,t.id);return match(t.label,f.content,f.format,f.purpose,f.source,...f.tags||[],...(f.nodeIds||[]).map(i=>list(g.nodes,i)?.title))})
 const nodes=usableNodes(v).filter(x=>match(x.label,x.excerpt,A.by[list(g.nodes,x.id).kind].label))
 const sorted=rows=>rows.slice().sort((a,b)=>Number(recent.includes(b.id))-Number(recent.includes(a.id)))
 const visible=(rows,n)=>group&&!search?sorted(rows).slice(0,n):rows
 const jobList=jobs(b).filter(t=>match(t.title,t.text,t.kind))
 const addRef=t=>{
  if(t.kind==='node'){
   const n=list(g.nodes,t.id)
   return item(n.kind==='skill'?'book':'node',t.label,A.by[n.kind].label+' · 本课选用','wPickRef',{ref:t},'v')
  }
  const f=list(v.resources,t.id),label=t.study?'可自学':t.display?'仅投屏':'仅教师'
  return item(iconOf(f.format),t.label,[t.range||f.format||'资料',label].join(' · '),'wPickRef',{ref:t},!t.study?'o':'')
 }
 const earlier=(v.deliveries||[]).filter(x=>x.classId===v.classId&&!b.studio.jobs.some(j=>j.id===x.key)&&match(x.job.title,x.job.text))
 return (group&&!search?section('lfFlow','课程设计','wOrigin',{})+
 '<div class="w-source"><b>'+E(b.studio.project||v.unitOrigin?.topic||M.moduleOf(v.draft)?.title||b.lesson)+'</b>'+para(b.studio.aim||b.studio.product||b.task||'从课程设计转入，或填写本课目标。')+
 T('','查看单元设计 ↗','wOrigin',{},'text')+'</div>':'')+
 (group||left==='课程知识库'?section('library','课程知识库','wLibrary',{page:'knowledge'})+tip(visible(nodes,2),addRef)+
 (!group?'<h4>按图谱关联的资料</h4>'+tip(entries.filter(x=>list(v.resources,x.id)?.nodeIds?.length),addRef):''):'')+
 (group||left==='资源中心'?section('tStore','资源中心','wLibrary',{page:'resource'})+tip(visible(entries,3),addRef)+
 (!group?end(T('clip','本机文件','wFileAdd',{},'soft'),T('plus','收集资料','collect'),go('管理资料库','materials')):''):'')+
 (group||left==='作业库'?section('tTask','作业库','wJobs',{})+
 tip(visible(jobList.filter(t=>!group||['作业','分组任务'].includes(t.kind)),2),t=>item(t.mode==='group'?'group':'person',t.title,(t.mode==='group'?'小组':'个人')+' · 已关联','wLink',{key:t.id},'g'))+
 (!group?'<h4>本班可关联</h4>'+tip(earlier,d=>item('link',d.job.title,d.lesson,'wDelivery',{id:d.id},'g'))+'<h4>作业模板</h4>'+tip(v.workTemplates.filter(t=>match(t.job.title)),t=>item('layers',t.job.title,'另发，不复制成绩','wFromTemplate',{id:t.id}))+T('plus','新建作业','wNewWork',{},'soft'):''):'')
}
function updateAssets(){
 const panel=$('.w-stock');if(!panel)return
 panel.innerHTML=leftBody();panel.scrollTop=s.leftTop;panel.onscroll=()=>{if(s)s.leftTop=panel.scrollTop}
}
function paintLeft(){
 $('.w-pick').innerHTML=line('<strong>选材与工具</strong>',action('grid','全部类型','wAdd'))+
 '<label class="w-search">'+ic('magnify')+'<input id="w-search" type="search" aria-label="搜索本课内容" maxlength="80" value="'+E(s.search)+'" placeholder="搜索本课内容"></label>'+
 '<div class="w-cats">'+['本课','课程知识库','资源中心','作业库'].map(l=>T('',l,'wLeft',{name:l},l===s.left?'w-on':'')).join('')+'</div><div class="w-stock"></div>'+
 section('layers','待选区　'+s.book.studio.tray.length,'wTray',{})
 updateAssets()
}

function labelFor(q){
 const j=jobOf(s.book,q)
 if(j)return (j.mode==='group'?'小组':'个人')+j.kind+' · '+(j.independent?'独立验证 · ':'')+(j.open==='teacher'?'教师开放':'发布后开放')+
  (P.cards(s.book).filter(x=>x.job===j.id).length>1?' · 共用一次发放':'')
 return q.to==='private'?'仅教师可见':q.to==='screen'?'仅投屏':q.text||q.kind
}
function art(q,large=false){
 const ref=q.refs.find(x=>['book','bookA','bookB','axis'].includes(P.findRef(s.v,x).part?.art)&&!P.reason(M,s.v,s.v.klass,x,'private'))
 if(!ref)return ''
 const a=P.findRef(s.v,ref).part.art
 return '<div class="w-art">'+(a==='axis'?axis(true):film(false,a==='bookB'?1:0))+(large?'<small>示意分镜</small>':'')+'</div>'
}
function renderCard(q,i){
 const b=s.book,j=jobOf(b,q),name=title(b,q),media=art(q,true)
 const error=q.refs.map(t=>P.reason(M,s.v,s.v.klass,t,q.to)).find(Boolean)
 const brief=labelFor(q),sel=s.selected===q.id
 const meta=j?'':q.refs.map(r=>r.label+(r.page?' · 第 '+r.page+' 页':'')).join('　·　')
 const tags=[q.parallel?'并行 '+q.parallel:'',q.to!=='study'?P.targets[q.to]:'',error||''].filter(Boolean)
 const icon=iconOf(j?.kind||q.kind)
 const main=(media||'<i class="w-chip '+(j?'g':i%3===0?'o':'v')+'">'+ic(icon)+'</i>')+
 '<span class="w-copy"><span class="w-label">'+(media?badge(q.kind):'')+'<b>'+E(name)+'</b></span>'+
 '<small>'+E(j?brief:q.text||q.kind)+'</small>'+
 (meta||tags.length?'<span class="w-caption">'+(meta?ic('clip')+E(meta):'')+tags.map(x=>badge(x,error?'warn':'')).join('')+'</span>':'')+'</span>'
 const params={id:q.id},drag='card:'+E(q.id)
 return '<article class="w-card'+(sel?' selected':'')+(media?' w-hero':'')+'" data-w-drop="'+drag+'" data-w-drag="'+drag+'" draggable="true">'+
 '<span class="w-grab" aria-hidden="true">'+ic('dots')+'</span><button type="button" data-a="wEdit" data-p="'+E(JSON.stringify(params))+'" class="w-face" aria-label="编辑 '+E(name)+'">'+main+'</button>'+
 '<div class="w-tail"><span>'+E(q.minutes?q.minutes+' 分钟':'不计时')+'</span>'+action('more',name+' · 更多操作','wMore',params)+'</div></article>'
}
function heading(){
 const b=s.book,x=s.v.unitOrigin
 const t=time(b),warning=t!==+b.minutes
 const other=x&&x.scope!=='general'&&x.scope!==s.v.classId
 const source=x&&(x.scope==='general'?s.v.designs?.general:s.v.designs?.current)
 const notice=other?'本课来自「'+x.label+'」，发布前请切回来源班级。':
  source?.rev>x?.rev?'设计已更新至 V'+source.rev+'，此课保留 V'+x.rev+' 的编排。请先核对设计依据。':''
 return '<div class="w-heading">'+line('<div>'+(b.studio.project||x?'<small>'+E(b.studio.project||x?.label||'')+(x?badge('来自单元设计 V'+x.rev):'')+(notice?badge(notice,'warn'):'')+'</small>':'')+'<h1>'+E(b.lesson)+'</h1></div>',
 '<span class="dc-state"></span>',action('lfUndo','撤销上次编排','wUndo').replace('<button ',s.undo.length?'<button ':'<button disabled '),T('tune','基础信息','wBase'))+
 '<div class="w-phase">'+P.phases.map(p=>T('',p+' '+time(b,p)+'′','wPhase',{phase:p},s.phase===p?'w-on':'')).join('')+
 '<span class="w-budget'+(warning?' over':'')+'">'+ic('time')+' 课内 '+t+' / '+b.minutes+' 分钟</span></div></div>'
}
function renderOrder(){
 const {book:b,phase,focus,compact}=s
 const list=steps(b,phase),work=jobs(b).filter(t=>t.kind==='作业'||t.kind==='分组任务')
 const lineItem=(x,i)=>{
  const row=slot(b,x.id),a=row.cards.map(q=>art(q)).find(Boolean)
  const label=x.code+' '+x.title
  return '<button type="button" class="w-ord'+(!s.overview&&focus===x.id?' w-on':'')+'" data-w-drag="step:'+E(x.id)+'" data-w-drop="step:'+E(x.id)+'" draggable="true" data-a="wStage" data-p="'+E(JSON.stringify({id:x.id}))+'">'+
   '<small>'+String(i+1).padStart(2,'0')+'</small>'+(compact?'':a||'<i>'+ic(iconOf(row.cards[0]?.kind||'章节'))+'</i>')+
   '<span><b>'+E(label)+'</b><small>'+x.minutes+' 分钟 · '+row.cards.length+' 张卡</small></span></button>'
 }
 $('.w-order').innerHTML=line('<strong>教学顺序</strong>',action(compact?'cards':'list2',compact?'切换到缩略图':'切换到紧凑列表','wCompact'))+
 '<div class="w-orders"><small>'+phase+' · '+list.length+' 个环节</small>'+list.map(lineItem).join('')+
 T('lfFlow','整课总览与调序','wOverview',{},'soft w-full')+
 '<div class="w-sum"><b>本课交付</b>'+tip(work,t=>item(t.mode==='group'?'group':'person',t.title,t.mode==='group'?'小组作品':t.independent?'独立验证':'个人作业','wLocateJob',{key:t.id},t.mode==='group'?'g':'v','next'))+'</div>'+
 end(T('tTask','作业库','wJobs'),T('time','历史草稿','plans'))+'</div>'+
 section('time','发布记录','releaseHistory',{})
}
function flowTabs(book,phase,focus,overview){
 const tab=(label,handler,target,active)=>T('',label,handler,target,active?'w-on':'').replace('<button ','<button aria-pressed="'+active+'" ')
 return '<nav class="w-tabs" aria-label="教学环节">'+tab('授课流程','wOverview',{},overview)+
  steps(book,phase).map(x=>tab(x.code+' '+x.title,'wStage',{id:x.id},!overview&&focus===x.id)).join('')+action('plus','添加环节','wAddStage')+'</nav>'
}
function overview(){
 const b=s.book
 return flowTabs(b,s.phase,s.focus,true)+(s.v.unitOrigin?'<div class="w-origin">'+line(badge(s.v.unitOrigin.label),badge('第 '+s.v.unitOrigin.week+' 周'),T('layers','查看设计依据','wOrigin',{},'text'))+sub([s.v.unitOrigin.goal?.replace(/。$/,''),s.v.unitOrigin.basisLabel].filter(Boolean).join(' · '))+'</div>':'')+line('<strong>整课总览</strong>',T('layers',F.methods[b.lessonFlow.method],'wMethod',{},'soft'),T('plus','环节','wAddStage',{},'primary'))+
 sub('拖动环节调整顺序，或点右侧箭头。跨时段移动会保留内容和引用。')+
 P.phases.map(p=>'<div class="w-phase-title"><b>'+p+' · '+time(b,p)+' 分钟</b>'+T('plus','添加环节','wAddStage',{phase:p},'text')+'</div>'+
 steps(b,p).map((t,i)=>{
  const g=slot(b,t.id),a={id:t.id}
  return '<article class="w-over" draggable="true" data-w-drag="step:'+t.id+'" data-w-drop="step:'+t.id+'">'+
   line(ic('dots'),T('',t.code+' '+t.title,'wStage',a,'text'),badge(used(g)+' / '+t.minutes+' 分钟',used(g)>t.minutes?'warn':'g'),
   action('lfUp','上移 '+t.code,'wShiftStep',{...a,dir:-1}),action('lfDown','下移 '+t.code,'wShiftStep',{...a,dir:1}),action('edit','编辑 '+t.code,'wStep',a))+
   '<div class="w-chips">'+g.cards.map(q=>T('',title(b,q),'wEdit',{id:q.id},'w-little')).join('')+(g.cards.length?'':sub(t.student||'暂未添加'))+'</div></article>'
 }).join('')).join('')+
 end(T('lfBalance','配平课中时间','wBalance'),T('lfPrevious','返回环节','wBackStage',{},'soft'))
}
function stageBody(){
 const {book:b,phase,focus}=s,t=stage(),g=position()
 if(!t)return '<div class="w-empty"><h2>'+phase+'暂未安排环节</h2>'+para('可以增加新环节，也可以从总览调整已有环节的时段。')+end(T('lfFlow','整课总览','wOverview'),T('plus','添加环节','wAddStage',{},'primary'))+'</div>'
 const n=used(g),j=jobOf(b,picked()||{})
 return flowTabs(b,phase,focus,false)+
 '<div class="w-head">'+line('<strong>'+E(t.title)+'</strong>',badge((g.cards.length?n+' / ':'')+t.minutes+' 分钟',n>t.minutes?'warn':'g'),
 T('edit','编辑环节','wStep',{id:t.id},'text'),T('tTask','任务单','wSheet',{},'soft'),T('plus','添加','wAdd',{},'primary'))+'</div>'+
 (n>t.minutes?para('本环节比计划多 '+(n-t.minutes)+' 分钟，请核对时间。','warn'):'')+
 (g.cards.map(renderCard).join('')||'<div class="w-empty">'+para(t.student||'在这个环节加入一份材料、活动或作业。')+T('plus','添加内容','wAdd',{},'soft')+'</div>')+
 (t.teacher||t.student||t.outcome||t.why||t.feedback?'<details class="w-private"><summary>'+ic('lock')+' 教师提示　<span>'+E(t.teacher||'查看师生活动与教学意图')+'</span></summary>'+
 [['教师活动',t.teacher],['学生活动',t.student],['阶段成果',t.outcome],['评价反馈',t.feedback],['设计意图',t.why]].filter(a=>a[1]).map(x=>row(...x)).join('')+T('edit','调整师生活动','wStep',{id:t.id},'text')+'</details>':'')+
 (j?.independent?sub('本次独立验证不提供题内提示、示范答案或同伴作品。'):'')
}
function renderAi(){
 const options=(position()?.cards||[]).filter(q=>!q.job&&!['教师提醒'].includes(q.kind))
 // Teacher chooses the scope explicitly. Jobs are edited in their own card.
 return '<div class="w-agent">'+
 '<label>'+ic('ai')+'<input id="w-question" maxlength="230" aria-label="备课要求" value="'+E(s.question)+'" placeholder="描述想调整的内容，先预览再采纳…"></label>'+
 line(action('clip','引用资料','wTab',{tab:'pick'}),'<select aria-label="建议对象" id="w-scope">'+K.opts([['*','整课建议'],['@','本环节建议'],...options.map(q=>[q.id,'润色 · '+q.title]),['','润色教师活动']],s.overview?'*':'@')+'</select>',T('sendUp','智能备课','wCoach',{},'primary'))+'</div>'
}
function paint({top=false}={}){
 if(!s||!s.root.isConnected)return
 normalize();remember()
 s.root.dataset.tab=s.tab
 const box=$('.w-scroll'),seq=$('.w-orders')?.scrollTop||0,prev=box.scrollTop
 paintLeft()
 box.innerHTML=heading()+(s.overview?overview():stageBody())+
 '<div class="w-footer">'+T('lfFlow','整课总览','wOverview',{},'text')+T('save2','保存并返回','wSave',{ret:true},'text')+T('person','切换身份','switch',{},'text')+'</div>'
 box.scrollTop=top?0:prev
 renderOrder();$('.w-orders').scrollTop=seq
 $('.w-ai').innerHTML=renderAi()
 for(const t of s.root.querySelectorAll('.w-switch [data-a="wTab"]'))t.setAttribute('aria-pressed',JSON.parse(t.dataset.p).tab===s.tab)
 const tab=$('.w-tabs .w-on')
 if(tab)tab.parentElement.scrollLeft=Math.max(0,tab.offsetLeft-tab.parentElement.offsetLeft-tab.parentElement.clientWidth*.54)
 K.desktop.progress()
}
function jumpTo(step,id){
 choose(step,id);paint({top:true})
 if(id)requestAnimationFrame(()=>document.querySelector('[data-w-drop="card:'+CSS.escape(id)+'"]')?.scrollIntoView({block:'nearest'}))
}
Object.assign(H,{
 wLeft({name}){s.left=name;s.leftTop=0;paintLeft();remember()},
 wTab({tab}){s.tab=tab;paint();if(tab==='pick')$('#w-search').focus()},
 wPhase({phase}){s.phase=phase;s.overview=false;s.tab='edit';paint({top:true})},
 wStage({id}){jumpTo(id)},
 wCompact(){s.compact=!s.compact;paint()},
 wOverview(){close();s.overview=true;s.tab='edit';paint({top:true})},
 wBackStage(){s.overview=false;paint({top:true})},
 wLocateJob({key}){const item=P.cards(s.book).find(x=>x.job===key);if(item)jumpTo(find(item.id).step.id,item.id)},
 wSave({ret}){return save(ret)},
 wUndo(){const op=s.undo.pop();if(!op)return note('没有可撤销的修改。');s.book=op.before;[s.focus,s.selected,s.phase,s.overview]=op.ui;put();close();paint();note('已撤销上次编排。')},
 wLibrary({page}){return leave(page)},
 wOrigin(){
  const v=s.v
  dialog('课程设计与课次来源',K.designPrep(v)||sub('本课未关联单元，可从课程设计选择课次并转入。')+row('课程目标',v.draft.goal)+go('课程设计','design','soft'))
 },
 async wLeave({page}){if(await save())await K.jump(page,true)},
 async wContinue({id}){
  if(!K.discard())return
  if(id===K.view.planId)return K.jump('prep',true)
  return K.send('switchLesson',{id},'prep','已打开原稿')
 }
})
function leave(page){
 if(K.edits.before('publish',{}))return dialog('离开前保存',sub('本次修改还没有保存。先保存草稿，即可从资料页回到这个位置。')+end(T('','取消','close'),T('save2','保存并前往','wLeave',{page},'primary')))
 return K.jump(page)
}
async function bring(what){
 const v=K.view
 if(!K.teacher())return
 if(s&&s.v===v&&K.page==='prep'){
  if(what.ref)return K.studio.pickRef(what.ref)
  if(what.job)return K.studio.linkJob(what.job,what.separate)
 }
 if(!K.discard())return
 pending={...what,key:key(v)}
 await K.jump('prep',true)
}
const legacyPage=K.pages.prep
K.pages.prep=page
K.studio={legacyPage,get s(){return s},mount,paint,find,stage,position,choose,picked,edit,save,jumpTo,bring,remember,put,refs,usableNodes,action,T,line,end,badge,dialog,close,iconOf,read,write,
 forget(){pending=null;s=null}}
})(globalThis.Kickoff,globalThis.PrepCore,globalThis.LessonFlow,globalThis.CourseLibrary,globalThis.CourseAtlas)
