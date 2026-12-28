'use strict'
// A personal collection sits above the course navigation. The optional local agent
// accepts an explicitly selected copy. Ordinary saves stay in the browser.
;(function(K,B,L){
const {$,btn,go,esc,day,show,tag,row,sub,para,input,area,form,opts,note,fail,teacher,student,handlers:H}=K
Object.assign(paths,{
 mbBrain:'M12 5a3.2 3.2 0 0 0-6.4.1 4.3 4.3 0 0 0-2 6.9 4.1 4.1 0 0 0 2.5 6.6A3.1 3.1 0 0 0 12 18V5Zm0 0a3.2 3.2 0 0 1 6.4.1 4.3 4.3 0 0 1 2 6.9 4.1 4.1 0 0 1-2.5 6.6A3.1 3.1 0 0 1 12 18M8.5 9A3 3 0 0 1 5.6 6m12.9.1a3 3 0 0 1-2.9 3M4 12.2c2.5-.9 4.4.3 4.7 2.6M20 12c-2.3-.6-4.1.5-4.6 2.7M9 18c0-1.6 1.2-2.5 3-2.5',
 mbLink:'M10 13a4 4 0 0 0 6 .5l4-4a4.2 4.2 0 0 0-6-6L11.8 6M14 11a4 4 0 0 0-6-.5l-4 4a4.2 4.2 0 1 0 6 6l2-2',
 mbLock:'M6 10V7a6 6 0 0 1 12 0v3M5 10h14a1.5 1.5 0 0 1 1.5 1.5V20A1.5 1.5 0 0 1 19 21.5H5A1.5 1.5 0 0 1 3.5 20v-8.5A1.5 1.5 0 0 1 5 10ZM12 15v2',
 mbPhoto:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM3 17l5-5 4 4 4-5 5 6M13.5 8a1.5 1.5 0 1 0 .1 0',
 mbUpload:'M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4M12 16V3M6 9l6-6 6 6',
 mbWave:'M3 10v4m4.5-9v14M12 3v18m4.5-15v12M21 9v6',
 mbSource:'M3 5h4v4H3zM17 5h4v4h-4zM10 16h4v4h-4zM5 9v3h14V9m-7 3v4'
})
const symbols={note:'edit',link:'mbLink',image:'mbPhoto',file:'docs',recording:'mbWave'}
const entry=page=>{
 const on=['brain','capture'].includes(page)
 const label=K.agent?.name()||'弥帧大脑'
 return go(label,'brain','mb-entry'+(on?' active':''),'mbBrain')
  .replace('<button ','<button aria-label="'+esc(label)+'" title="'+esc(label)+'" '+(on?'aria-current="page" ':''))
}
// Decorative two-lobe line drawing with synapses, made only from SVG paths.
function drawing(){
 const dots=[[12,66],[28,35],[43,39],[63,10],[69,45],[41,66],[22,95],[58,110],[75,84],[88,63],[78,132]]
 const joins='M12 66 28 35 43 39 63 10 69 45 88 63 75 84 78 132 58 110 22 95 12 66 41 66 43 39 69 45 41 66 75 84 58 110 41 66 22 95M69 45 75 84'
 const half='<path d="M95 27C95 5 72-2 57 11Q27 8 23 34Q-4 45 6 72Q-3 99 24 108Q32 132 55 126Q84 155 95 126ZM6 72Q20 57 39 66M23 34Q42 32 43 48M57 11Q72 26 66 40M55 126Q60 105 77 98M24 108Q27 90 42 87M93 60Q82 43 74 53" stroke-width="2.5"/>'+
  '<path d="'+joins+'" opacity=".52"/>'+dots.map(([x,y],i)=>'<circle fill="currentColor" stroke="none" cx="'+x+'" cy="'+y+'" r="'+(i%3?2.8:4.1)+'"/>').join('')
 return '<svg class="mb-drawing" aria-hidden="true" viewBox="0 0 390 202" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><g opacity=".42"><ellipse cx="201" cy="103" rx="178" ry="55" transform="rotate(-15 201 103)"/><ellipse cx="201" cy="103" rx="167" ry="76" transform="rotate(16 201 103)"/></g><path d="M53 43v22m-11-11h22m269 69v30m-15-15h30m-42-120v16m-8-8h16" stroke-width="2"/><g transform="translate(103 26)">'+half+'<g transform="translate(200 0) scale(-1 1)">'+half+'</g></g></svg>'
}
const privacy=()=>K.agent?.enabled()?'个人收件箱保存在本浏览器。入库后，原件、审核记录和教学草稿保存在本机服务。请勿在共享电脑存入敏感资料。':(K.shared?'本机收集按当前试用身份和联测轮次分开。':'收集保存在当前浏览器，试用身份可切换。')+'请勿存入敏感资料。清除网站数据前，请备份原件。'
const target=()=>teacher()?(K.agent?.enabled()?'仅转文字':'转入本课'):'存为私人笔记'
const kinds=Object.entries(B.kinds)
function composer(){
 return '<section class="mb-compose" aria-label="快速收集"><textarea id="mb-note" rows="3" maxlength="3500" aria-label="随手记" placeholder="记下灵感、摘录，或粘贴一个网页链接…"></textarea>'+
 '<div id="mb-link-line" hidden>'+ic('mbLink')+'<input id="mb-link" autocomplete="off" maxlength="290" type="url" aria-label="网页地址" placeholder="https://">'+btn('取消链接','mbLink',{},'text')+'</div>'+
 '<div id="mb-video-intent" role="status" hidden></div>'+
 '<div id="mb-file-line" hidden><span></span>'+btn('移除附件','mbRemove',{},'text')+'</div>'+
 '<input hidden type="file" id="mb-photo" accept="image/jpeg,image/png,image/gif,image/webp,image/heic"><input hidden type="file" id="mb-file" accept="'+Object.keys(B.fileTypes).map(s=>'.'+s).join(',')+'">'+
 '<div class="mb-tools"><div class="mb-picks">'+
  btn('网页链接','mbLink',{},'','mbLink')+btn('拍照存图','mbPick',{kind:'photo'},'','camera')+
  btn('导入文件','mbPick',{kind:'file'},'','mbUpload').replace('<button ','<button title="可拖放单份文件到输入框，最大 100 MB" ')+go('录音拍页','capture','','mbWave')+
 '</div>'+btn('收进大脑','mbSave',{},'primary','plus')+'</div></section>'
}
function sourcePanel(v){
 const t=teacher(),inbox=t?v.resources.filter(x=>x.status==='inbox').length:0
 function line(name,icon,action,p={}){
  return btn(name,action,p,'mb-tool',icon).replace('</button>',ic('next')+'</button>')
 }
 const places=t?line('资源网站图谱','kbGlobe','mbTab',{tab:'sites'})+
  line('跨平台搜索','magnify','mbTab',{tab:'search'})+line('关注的来源','mbSource','mbSources'):
  line('资源网站图谱','kbGlobe','mbTab',{tab:'sites'})+
  (v.webSites?.length?line('跨平台搜索','magnify','mbTab',{tab:'search'}):'')+line('自主学习','book','go',{page:'learn'})
 const destination=t?
  line('课程收件箱 · '+inbox,'box','mbTab',{tab:'inbox'})+line('课程知识库','library','mbTab',{tab:'browse'})+
  line('资料库','tFolder','go',{page:'materials'}):
  line('私人笔记 · '+v.personal.notes.length,'edit','go',{page:'library'})+line('我的课程','library','go',{page:'course'})
 return '<div class="mb-side"><section class="mb-panel"><h2>发现与收集</h2>'+places+'</section>'+
 '<section class="mb-panel"><h2>'+(t?'当前课程':'个人知识库')+'</h2>'+(t?'<p class="mb-caption">'+esc(v.draft.name)+'</p>':'')+destination+'</section>'+
 '<div class="mb-local">'+ic('mbLock')+'<span>'+privacy()+'</span></div></div>'
}
K.pages.brain=v=>{
 if(!teacher()&&!student())return ''
 return '<div class="mb-page"><div class="mb-hero">'+drawing()+
  '<div class="mb-heading"><h1>'+esc(K.agent?.name()||'弥帧大脑')+'</h1><span>'+ic('mbLock')+'个人空间</span></div><p>随手收集，跨课程整理和使用</p>'+
  composer()+(K.agent?.bar()||'')+'</div>'+(K.agent?.panel()||'')+'<div class="mb-columns"><section class="mb-panel mb-inbox" aria-label="个人收件箱">'+
  '<div class="mb-title"><h2>个人收件箱 <span id="mb-count"></span></h2><label class="mb-search">'+ic('magnify')+'<input id="mb-search" type="search" placeholder="搜索标题、内容、标签" aria-label="搜索个人收集"></label></div>'+
  '<div class="mb-filters"><div>'+[['','全部'],['todo','待整理'],['done','已整理']].map(([filter,t])=>btn(t,'mbFilter',{filter}).replace('<button ','<button data-mb-filter="'+filter+'" aria-pressed="'+!filter+'" ')).join('')+'</div>'+
  '<select id="mb-type" aria-label="按类型筛选">'+opts([['','全部类型'],...kinds])+'</select></div>'+
  '<div id="mb-items" aria-live="polite">'+sub('正在读取本机收集…')+'</div><div id="mb-status" role="status"></div></section>'+
  sourcePanel(v)+'</div></div>'
}
let current,carry
const visible=state=>!!state&&state===current&&K.page==='brain'&&K.user===state.user&&K.view.course===state.course
const dirty=()=>!!current&&!!(current.file||current.text.value.trim()||current.url.value.trim())
function reset(){
 if(!current)return
 current.file=null;current.url.value=current.text.value=''
 current.linkLine.hidden=current.fileLine.hidden=true
 videoHint(current)
 K.setDirty(false)
}
function guarded(){
 if(!visible(current))throw Error('请重新打开弥帧大脑。')
 return current
}
function icon(kind){return '<i class="mb-type mb-'+kind+'">'+ic(symbols[kind])+'</i>'}
const kindLabel=q=>q.detail||(q.kind==='link'&&B.channelId(q.url)?'微信视频号':q.kind==='link'&&B.videoURL(q.url)?'视频链接':B.kinds[q.kind])
function article(q){
 const label=[({video:'示例短片',photo:'示例图片',article:'示例图文'})[q.sample]||kindLabel(q),q.kind==='file'?q.format:'',q.sorted?'已整理':'待整理'].filter(Boolean).join(' · ')
 const body=q.text.startsWith(q.title+'\n')?q.text.slice(q.title.length+1).trim():q.text
 const content=body&&body!==q.title?body:q.url||''
 return '<article class="mb-item">'+icon(q.kind)+'<div class="mb-summary"><button type="button" data-a="mbView" data-p="'+esc(JSON.stringify({id:q.id}))+'">'+esc(q.title)+'</button>'+
 (content?'<p>'+esc(content)+'</p>':'')+
 '<small>'+esc(label)+(q.tags.length?'　'+esc(q.tags.map(x=>'#'+x).join(' ')):'')+'　'+esc(day(q.at))+'</small></div>'+
 '<div class="mb-options">'+(q.kind==='recording'?btn('回放','mbOpen',{id:q.id},'text'):'')+
 (K.agent?.intakeBtn(q)||'')+btn(q.sorted?'详情':'整理',q.sorted?'mbView':'mbEdit',{id:q.id},'soft')+'</div></article>'
}
function render(s){
 if(!visible(s))return
 const filter=s.filter,kind=s.kind.value,term=s.search.value
 for(const b of s.root.querySelectorAll('[data-mb-filter]'))b.setAttribute('aria-pressed',String(b.dataset.mbFilter===filter))
 const list=s.items.filter(item=>B.matches(item,{kind,filter,term}))
 s.root.querySelector('#mb-count').textContent=s.items.length
 const empty=s.items.length?'没有匹配的收集':'从第一条灵感开始'
 const prompt=s.items.length?btn('清除筛选','mbClear',{},'text'):sub('随手记一笔，或在上方粘贴图片、拖入文件。')
 s.host.innerHTML=list.map(article).join('')||'<div class="mb-empty">'+ic('box')+'<h3>'+empty+'</h3>'+prompt+'</div>'
}
K.refreshBrainButtons=()=>{
 if(!visible(current)||!K.agent?.enabled())return
 const items=new Map(current.items.map(q=>[q.id,q]))
 for(const el of current.host.querySelectorAll('[data-a="mbAgent"]')){
  const q=items.get(JSON.parse(el.dataset.p).id),label=el.querySelector('span')
  if(q&&label){
   const next=K.agent.intakeLabel(q)
   if(label.textContent!==next)label.textContent=next
  }
 }
}
function storageError(e){
 return e?.name==='QuotaExceededError'?'本机存储空间不足，输入已保留。':'本机存储不可用，请检查浏览器是否允许保存网站数据。'
}
async function refreshList(s){
 const serial=++s.serial
 const [cards,recordings]=await Promise.allSettled([s.store.list(),K.localRecordings.list()])
 if(!visible(s)||serial!==s.serial)return
 const recordingsList=(recordings.value||[]).map(q=>({kind:'recording',id:'audio-'+q.key,recordId:q.key,
  at:q.at,rev:q.rev,updated:q.brain?.updated||q.at,detail:'录音拍页 · '+q.duration+' · '+q.pages+' 页',title:q.title,format:'音频',
  text:q.brain?.text??q.marks.join('\n').slice(0,3500),tags:q.brain?.tags||[],sorted:!!q.brain}))
 s.items=[...(cards.value||[]).map(q=>K.agent?.enabled()?B.fromNote(q):q),...recordingsList].sort((a,b)=>b.updated.localeCompare(a.updated))
 s.status.textContent=[cards,recordings].some(q=>q.status==='rejected')?storageError(cards.reason||recordings.reason):''
 render(s)
}

function videoHint(s){
 const el=s.root.querySelector('#mb-video-intent')
 if(!el)return
 let url=''
 if(!s.file&&K.agent?.enabled()){
  try{url=s.url.value.trim()?B.urlOf(s.url.value):B.splitLink(s.text.value).url}catch{}
 }
 el.hidden=!B.videoURL(url)
 if(el.hidden){el.textContent='';return}
 const channel=!!B.channelId(url)
 el.innerHTML='<i>'+ic('play')+'</i><div><b>'+(channel?'已识别微信视频号':'已识别视频直链')+'</b>'+
  '<small>点击「收进大脑」即确认有权'+(channel?'接收 WorkBuddy 原片':'下载原片')+'并在本机整理。提取和关联后由你审核。</small></div>'+btn('仅收藏','mbSave',{only:true},'text')
}
function attachment(s,file){
 s.file=file||null
 videoHint(s)
 s.fileLine.hidden=!file
 s.fileLine.querySelector('span').textContent=file?file.name+' · '+(file.size<1048576?Math.ceil(file.size/1024)+' KB':(file.size/1048576).toFixed(1)+' MB'):''
 K.setDirty(dirty())
}
function clearFilters(s){
 s.filter=s.search.value=s.kind.value=''
}
function findItem(s,p){
 const q=s.items.find(i=>i.id===p.id)
 if(!q||p.rev!=null&&q.rev!==p.rev)throw Error('条目已变化，请重新打开核对。')
 return q
}
function clearPreview(s){
 if(s.preview)URL.revokeObjectURL(s.preview)
 s.preview=''
}
K.enhance.brain=()=>{
 const root=$('.mb-page')
 if(!root)return
 K.agent?.mount()
 const owner=B.scope(K),course=K.view.course
 const s=current={root,user:K.user,course,owner,store:B.open(owner),serial:0,items:[],filter:'',
  host:$('#mb-items'),status:$('#mb-status'),kind:$('#mb-type'),search:$('#mb-search'),text:$('#mb-note'),
  url:$('#mb-link'),linkLine:$('#mb-link-line'),fileLine:$('#mb-file-line'),file:null,modal:$('#modal')}
 if(carry?.owner===owner&&carry.course===course){
  s.text.value=carry.text;s.url.value=carry.url;s.linkLine.hidden=carry.hidden
  s.filter=carry.filter;s.search.value=carry.search;s.kind.value=carry.kind
  attachment(s,carry.file)
 }
 carry=null
 s.search.oninput=s.kind.onchange=()=>render(s)
 s.text.oninput=s.url.oninput=()=>{videoHint(s);K.setDirty(dirty())}
 videoHint(s)
 s.text.onkeydown=e=>{
  if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.isComposing){e.preventDefault();H.mbSave().catch(e=>fail(e.message))}
 }
 function receive(files,photo=false){
  if(!files?.length||!visible(s)||K.busy)return
  if(files.length!==1)return fail('每条收集可附一份原件，请逐一保存。')
  const file=files[0]
  try{
   if(B.classify(file).kind!=='image'&&photo)throw Error('请选择图片。')
   if(s.file&&!confirm('替换当前尚未保存的附件？'))return
   attachment(s,file)
  }catch(e){fail(e.message)}
 }
 const compose=root.querySelector('.mb-compose')
 // Only a deliberate paste/drop in the composer is handled. No clipboard reads.
 s.url.onpaste=e=>{
  const raw=e.clipboardData?.getData('text/plain')
  if(!raw||!raw.includes('https://')||!/\s/.test(raw.trim()))return
  e.preventDefault()
  try{
   const {url,text}=B.splitLink(raw)
   if(!url)throw Error('请粘贴一条公开链接。')
   const combined=[s.text.value.trim(),text].filter(Boolean).join('\n')
   if(combined.length>3500)throw Error('备注过长，请删减后再粘贴。')
   s.text.value=combined;s.url.value=url
   videoHint(s);K.setDirty(dirty())
  }catch(err){fail(err.message)}
 }
 s.text.onpaste=e=>{
  if(!e.clipboardData?.files.length)return
  e.preventDefault();receive(e.clipboardData.files)
 }
 compose.ondragover=e=>{if(e.dataTransfer?.types.includes('Files')){e.preventDefault();compose.classList.add('mb-drag')}}
 compose.ondragleave=e=>{if(!compose.contains(e.relatedTarget))compose.classList.remove('mb-drag')}
 compose.ondrop=e=>{
  compose.classList.remove('mb-drag')
  if(!e.dataTransfer?.files.length)return
  e.preventDefault();receive(e.dataTransfer.files)
 }
 for(const key of ['photo','file']){
  const picker=$('#mb-'+key)
  picker.onchange=()=>{
   receive(picker.files,key==='photo')
   picker.value=''
  }
 }
 const release=()=>clearPreview(s),reload=()=>{if(visible(s)&&!K.busy&&!s.modal.open)refreshList(s)}
 s.modal.addEventListener('close',release)
 window.addEventListener('focus',reload)
 K.dispose=()=>{
  s.modal.removeEventListener('close',release)
  window.removeEventListener('focus',reload)
  release()
  carry=visible(s)?{owner,course,text:s.text.value,url:s.url.value,hidden:s.linkLine.hidden,file:s.file,
   filter:s.filter,search:s.search.value,kind:s.kind.value}:null
  current=null
 }
 refreshList(s)
}
// Local writes never pass through the application's course or session API.
async function write(s,operation,message,after){
 if(K.busy)return
 K.busy=s.root.inert=true
 try{
  const saved=await operation()
  if(!visible(s))return
  after?.()
  if(s.modal.open)s.modal.close()
  await refreshList(s)
  note(message)
  return saved
 }catch(e){
  if(visible(s)){
   fail(e.name==='Error'?e.message:storageError(e))
   if(e.name==='Error'&&e.message.includes('另一窗口'))await refreshList(s)
  }
 }finally{s.root.inert=false;K.busy=false}
}
Object.assign(H,{
 mbSave:async({only=false}={})=>{
  const s=guarded()
  if(!s.linkLine.hidden&&!s.url.value.trim())return fail('请填写网页地址，或先取消链接。')
  const q=await write(s,()=>s.store.add({text:s.text.value,url:s.url.value},s.file),'已存入本机个人收件箱',()=>{reset();clearFilters(s)})
  if(q&&!only)await K.agent?.intake(q,s.store,s.owner,q.kind==='link'&&B.videoURL(q.url))
 },
 mbAgent:async p=>{
  const s=guarded()
  if(dirty())return fail('请先保存收集框里的资料。')
  return K.agent?.intake(findItem(s,p),s.store,s.owner)
 },
 mbAgentSave:async p=>{
  const s=guarded()
  if(!K.agent||!teacher())return
  if(dirty())return fail('请先保存收集框里的资料。')
  const {title,text,sample}=p
  const existing=sample&&s.items.find(x=>x.sample===sample)
  const q=existing||await write(s,()=>s.store.add({title,text,sample}),'已存入个人收件箱',()=>clearFilters(s))
  if(q)await K.agent.intake(q,s.store,s.owner,!!sample)
 },
 mbPick:({kind})=>{
  guarded()
  if(['photo','file'].includes(kind))$('#mb-'+kind).click()
 },
 mbRemove:()=>attachment(guarded(),null),
 mbLink:()=>{
  const s=guarded()
  s.linkLine.hidden=!s.linkLine.hidden
  if(s.linkLine.hidden){s.url.value='';videoHint(s);K.setDirty(dirty());s.text.focus()}
  else s.url.focus()
 },
 mbFilter:({filter})=>{const s=guarded();s.filter=filter;render(s)},
 mbClear:()=>{const s=guarded();clearFilters(s);render(s)},
 mbOpen(p){
  const q=findItem(guarded(),p)
  if(q.kind==='recording')return K.localRecordings.open(q.recordId)
 },
 async mbView(p){
  const s=guarded(),q=findItem(s,p)
  const key={id:q.id,rev:q.rev}
  clearPreview(s)
  show('收集详情','<div class="mb-detail"><h3>'+esc(q.title)+'</h3>'+
   sub([kindLabel(q),day(q.at),q.sorted?'已整理':'待整理'].join(' · '))+
   (q.text?para(q.text,'mb-body'):'')+
   (q.url?'<a class="mb-url" href="'+esc(B.urlOf(q.url))+'" target="_blank" rel="noopener noreferrer">'+esc(q.url)+ic('arrow')+'</a>':'')+
   (q.fileName?'<div id="mb-preview">'+sub(q.fileName)+'</div>':'')+
   (q.tags.length?'<div class="actions">'+q.tags.map(t=>tag(t)).join('')+'</div>':'')+
   '</div><div class="actions">'+(K.agent?.intakeBtn(q)||'')+btn('整理','mbEdit',key,'soft','edit')+btn(target(),'mbReview',key,'primary')+
    (q.kind==='recording'?btn('打开录音与原页','mbOpen',key):
     btn('删除','mbDelete',{...key,confirmText:'删除浏览器中的收集及附件？已另存的整理记录和知识库原件会保留。'},'danger'))+'</div>')
  if(!q.fileName)return
  const host=$('#mb-preview'),file=await s.store.file(q.id)
  if(!visible(s)||!s.modal.open||host!==$('#mb-preview'))return
  if(!file)return fail('本机附件已不可用。')
  const image=q.kind==='image'&&/^image\/(jpeg|png|gif|webp)$/.test(file.type)
  s.preview=URL.createObjectURL(image?file:file.slice(0,file.size,'application/octet-stream'))
  host.innerHTML=(image?'<img alt="本机图片预览" src="'+esc(s.preview)+'">':'')+
   '<a class="mb-download" download="'+esc(q.fileName)+'" href="'+esc(s.preview)+'">'+ic('docs')+esc('下载原件 · '+q.fileName)+'</a>'
 },
 mbEdit(p){
  const s=guarded(),q=findItem(s,p)
  clearPreview(s)
  show('整理收集',form('mbKeep',input('title','标题',q.title,'text',q.kind==='recording'?70:90)+
   (q.url?input('url','网页地址',q.url,'url',290):'')+
   (q.fileName?sub('本机附件 · '+q.fileName):'')+
   area('text',q.kind==='note'?'笔记内容':q.kind==='recording'?'录音摘要或重点':'内容说明',q.text,3500,q.kind==='note',5)+
   input('tags','个人标签，用空格或逗号分隔',q.tags.join(' '),'text',160,false)+
   sub((q.kind==='recording'?'标题与录音项目同步更新，原录音、拍页和标记保留。':'整理只更新个人收件箱。')+'可从详情页选择「'+target()+'」。'),'整理完成',{id:q.id,rev:q.rev}))
 },
 mbKeep:async p=>{
  const s=guarded(),q=findItem(s,p)
  const keep=()=>q.kind==='recording'?K.localRecordings.organize(B.organize(q,p),s.owner):s.store.update(q,p)
  await write(s,keep,'已整理，详情中可'+target())
 },
 mbDelete:async p=>{
  const s=guarded(),q=findItem(s,p)
  if(q.kind==='recording')return
  await write(s,()=>s.store.remove(q),'已从本机个人收件箱删除')
 },
 mbTab:({tab})=>K.kb.openTab(tab),
 mbSources(){
  guarded()
  if(!teacher())return
  if(dirty())return note('请先保存正在收集的内容。')
  const sources=K.view.sources||[]
  show('关注的来源',sub('关注清单保存在当前课程「'+K.view.draft.name+'」。手动收集公开资料，不会自动抓取。')+
   (sources.map(a=>row(a.name,(a.tracking?'关注中':'已暂停')+' · '+a.address,
    btn('收集','mbFrom',{id:a.id},'soft')+btn(a.tracking?'暂停':'恢复','toggleSource',{id:a.id},'text'))).join('')||para('暂未关注来源。'))+
   btn('添加来源','sourceDialog',{},'primary','plus'))
 },
 mbFrom({id}){
  const s=guarded()
  if(!teacher()||dirty())return
  const a=K.view.sources.find(q=>q.id===id)
  if(!a)return fail('找不到此来源，请重新核对。')
  if(/^https?:/i.test(a.address)){s.url.value=B.urlOf(a.address);s.linkLine.hidden=false;s.text.value=a.name}
  else s.text.value=a.name+'\n'+a.address
  s.modal.close();s.text.focus();videoHint(s);K.setDirty(true)
 }
})
// A separate human review is mandatory before putting any text in course state.
H.mbReview=p=>{
 const s=guarded(),q=findItem(s,p)
 if(dirty())return fail('请先保存正在收集的内容，再转存条目。')
 clearPreview(s)
 const t=teacher(),max=t?3500:2400
 const title=t?'转入课程收件箱':'另存为私人笔记'
 const body=t?q.text:[q.text,q.url].filter(Boolean).join('\n')
 const hint=t?'只提交下方标题、来源、文字和分类。先进入本课的教师收件箱，确认入库后才能引用。':
  '只保存下方标题和文字到个人知识库。不会投稿或提交给老师。'
 show(title,form('mbTransfer','<div data-kb-review>'+row(t?K.view.draft.name:'我的个人知识库',hint)+
  sub('本机原件和个人标签留在弥帧大脑。')+'</div>'+input('title','标题',q.title)+
  (t?input('source','来源或公开链接',q.url||'弥帧大脑 · 本机'+B.kinds[q.kind],'text',290)+
   K.select('format','原资料格式',L.formats,q.format)+K.select('purpose','教学用途',L.purposes,L.purposes[0]):'')+
  area('text',q.kind==='recording'?'录音摘要或重点（请填写）':q.fileName?'原件说明或摘录（请填写）':'笔记或网页内容摘要',body,max,true,6)+
  (body.length>max?sub('请在此精简至 '+max+' 字以内，原文将保留。'):''),
  t?'确认转入收件箱':'确认保存私人笔记',{id:q.id,rev:q.rev,course:s.course,user:s.user}))
}
H.mbTransfer=async p=>{
 const s=guarded(),q=findItem(s,p)
 if(s.transferring)return
 if(B.scope(K)!==s.owner||dirty())return fail('请重新核对身份和课程。')
 const {action,data,to}=B.handoff(K,p)
 const review=s.modal.querySelector('form[data-action=mbTransfer]')
 if(!review)return
 const submit=review.querySelector('button[type=submit]')
 s.transferring=submit.disabled=true
 try{
  const latest=q.kind==='recording'?(await K.localRecordings.list()).find(a=>a.key===q.recordId):await s.store.get(q.id)
  if(!visible(s)||!s.modal.open||!review.isConnected)return
  if(!latest||latest.rev!==q.rev){
   await refreshList(s)
   return fail('另一窗口已更新或删除此条目，请关闭并重新核对。')
  }
  return await K.send(action,data,to,teacher()?'已转入本课教师收件箱，请核对后再入库':'已保存到个人知识库，未投稿')
 }finally{s.transferring=submit.disabled=false}
}
K.brain={entry,dirty,drop(){carry=null;reset()}}
})(globalThis.Kickoff,globalThis.MixBrainStore,globalThis.CourseLibrary)
