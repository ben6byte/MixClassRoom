'use strict'
;(function(K,F,V,W){
const {$,M,btn,sub,form,esc,go,tag,handlers,show,note,send,opts,jump}=K
const {panels,side,footer,tool,named,subhead}=K.desktop
const SF=K.standardFields,positions=new Map(),views=new Map(),refs=new Map()
function trace(rows){
 const ref=refs.get(course())
 if(!ref||!K.view?.atlas||ref.version!==K.view.atlas.version)return {}
 const sections=rows.flatMap((r,i)=>ref.rows.some(q=>JSON.stringify(q)===JSON.stringify(r))?[i]:[])
 return sections.length?{graphRef:{version:ref.version,sections,protectedGoals:ref.protectedGoals}}:{}
}
function markGraph(version,rows,protectedGoals=[]){
 if(!version)return refs.delete(course())
 refs.set(course(),{version,rows:structuredClone(rows),protectedGoals})
}
let current=null,drag=null,job=null,watcher=null
const root=()=>$('#cpStandard')
const course=()=>K.view?.course||K.ctx?.course
const whole=()=>views.get(course())??!!K.initialWhole
const idx=()=>positions.get(course())??0
const serial=i=>String(i+1).padStart(2,'0')
const block=i=>$('#cpFields [data-section="'+i+'"]')
const syncTitle=()=>{if(K.routeURL)try{history.replaceState(null,'',K.routeURL(K.user,'structure',!!K.ctx.roomId))}catch{}}
function classesOf(rows){
 return rows.map((q,i)=>{
  const label=q.label||'未命名小节',hot=idx()===i
  return '<div class="sf-index-row'+(hot?' is-current':'')+'" draggable="true" data-index="'+i+'">'+
   '<button type="button" class="dc-chapter cp-chapter'+(hot?' dc-hot':'')+'" aria-current="'+(hot?'true':'false')+'" title="'+esc(label)+'" data-a="cpChapter" data-p=\'{"index":'+i+'}\'>'+
    '<span>'+serial(i)+'</span><b>'+esc(label)+'</b>'+(q.objective?ic('caGoal'):q.modules?ic('layers'):W.locate(rows).jobs===i?ic('sfCase'):current.generated.has(i)?ic('ai'):'')+'</button>'+
    '<div class="sf-index-actions">'+tool('重命名第 '+(i+1)+' 节','cpRename','sfPencil',{index:i},'sf-mini')+
    tool('删除第 '+(i+1)+' 节','cpRemove','sfTrash',{index:i},'sf-mini sf-red')+'</div></div>'
 }).join('')
}
function editorPanel(v){
 return panels(['标准目录','版本记录','检查'])+
  side(subhead('课程标准',v.draft.standard.length+' 节',tool('新增小节','cpAdd','plus',{},'dc-bordered'))+
   '<div class="cp-meter"><progress max="1" value="0"></progress><small></small></div><div class="cp-list dc-list"></div>'+
   '<div class="dc-links">'+btn('添加小节','cpAdd',{},'','plus')+btn('分节模板','cpTemplates',{},'','layers')+'</div>')+
  side('<h2>标准修订</h2>'+sub('未保存的修改只保留在本窗口。')+btn('版本与执行班','standardVersions',{},'soft')+
   [...v.standards].reverse().map(q=>K.row('教师修订 V'+q.n,(K.day(q.at)||'初始版本')+(q.graphRef?' · 图谱 V'+q.graphRef.version+' · '+q.graphRef.labels.length+' 节':''),btn('查看','readVersion',{n:q.n},'text'))).join(''))+
  side('<h2>检查本次编辑</h2><div class="cp-checks"></div>')+
  footer(btn('融合编制','standardLab',{},'','ai')+btn('预览与导出','cpExport',{},'','save'))
}
function page(v){
 const {draft:d}=v
 const desktop=K.desktop.enabled(v.user)
 const saveButton=named('保存标准','cpSave',{},'dc-save','save2')
 const toolbar=named('保存并备课','cpPrep',{},'primary','arrow')
 const heading='<header class="cp-title"><div><div class="sf-top-name"><h1>课程标准</h1>'+named('编制依据','sfSources',{},'sf-source','sfCase')+named('图谱联动','agReview',{},'sf-source ag-link','atlasNet')+'</div>'+sub(d.name+'　/　'+d.major)+'</div><div>'+tag('修订 V'+v.standards.at(-1).n)+'<span class="cp-save-state" role="status"></span>'+(desktop?saveButton:'')+'</div></header>'
 const mobile=desktop?'':'<div class="cp-mobilebar"><select aria-label="选择小节" id="cpPick"></select>'+tool('新增小节','cpAdd','plus')+saveButton+toolbar+'</div>'
 const control='<input type="hidden" name="rows" value="'+esc(JSON.stringify(d.standard))+'"><div id="cpFields"></div>'
 const center=heading+'<div id="cpOffer" aria-live="polite"></div>'+mobile+form('standard',control,'',{},'cp-standard').replace('<form ','<form id="cpStandard" ')+
  '<div class="cp-next"'+(whole()?' hidden':'')+'>'+btn('上一节','cpShift',{delta:-1},'','left')+btn('下一节','cpShift',{delta:1},'','right')+
  '</div>'+(desktop?'':'<div class="sf-mobile-more">'+btn('预览与导出','cpExport')+btn('融合编制','standardLab')+'</div>')
 return K.courseUI.render('structure',center,editorPanel(v),toolbar,'课次发布前不向学生展示标准草稿')
}

function moduleFields(items,index,rows){
 const modes=K.courseFields.modes
 const jobs=V.readJobs(rows[W.locate(rows).jobs]?.body).rows.map(a=>a[0]).filter(Boolean)
 const input=(m,i,key,label,max)=>'<input aria-label="模块 '+(i+1)+' '+label+'" data-module="'+i+'" data-key="'+key+'" value="'+esc(m[key]??'')+'" '+(key==='hours'?'type="number" min="1" max="2000" step="1"':'maxlength="'+max+'"')+(key==='job'?' list="sfJobChoices"':'')+' placeholder="'+(key==='hours'?'待定':label)+'">'
 return '<section class="cp-modules sf-modules">'+subhead('教学模块',items.length+' 个模块',named('添加模块','cpModule',{op:'add',index},'','plus'))+
  '<datalist id="sfJobChoices">'+jobs.map(s=>'<option value="'+esc(s)+'"></option>').join('')+'</datalist>'+
  (items.length?'<div class="sf-matrix"><div class="sf-unit sf-hd"><span>模块名称</span><span>对应岗位</span><span>学时</span><span>教学组织方式</span><span>操作</span></div>'+
   items.map((m,i)=>'<div class="sf-unit-wrap"><div class="sf-unit"><label><span>模块名称</span>'+input(m,i,'title','名称',80)+'</label>'+
    '<label><span>对应岗位</span>'+input(m,i,'job','对应岗位',80)+'</label><label><span>学时</span>'+input(m,i,'hours','学时')+'</label>'+
    '<label><span>教学组织方式</span><select aria-label="模块 '+(i+1)+' 教学组织方式" data-module="'+i+'" data-key="mode">'+opts(modes.includes(m.mode)?modes:[m.mode,...modes],m.mode)+'</select></label>'+
    '<div class="sf-ops">'+(i?tool('上移模块 '+(i+1),'cpModule','left',{index,i,op:-1},'sf-mini cp-up'):'')+(i+1<items.length?tool('下移模块 '+(i+1),'cpModule','right',{index,i,op:1},'sf-mini cp-down'):'')+
    tool('删除模块 '+(i+1),'cpModule','sfTrash',{index,i,op:'delete'},'sf-mini sf-red')+'</div></div>'+
    '<details class="sf-unit-note"'+(current.openUnits.has(m)?' open':'')+'><summary>工作任务与成果证据</summary><div><label><span>工作任务</span>'+input(m,i,'task','工作任务',180)+'</label>'+
    '<label><span>成果证据</span>'+input(m,i,'evidence','成果证据',180)+'</label></div></details></div>').join('')+'</div>':
   '<div class="cp-empty">添加教学模块，或根据岗位任务生成模块建议。</div>')+
   '<div class="sf-aggregate"><span class="sf-hours"></span>'+btn('按岗位修订','sfAlign',{},'text','ai')+'</div></section>'
}
function fields(q,i,rows){
 const isJob=W.locate(rows).jobs===i&&!q.objective
 const title=whole()?'第 '+(i+1)+' 节标题':'小节标题'
 return '<article data-section="'+i+'" class="sf-section'+(whole()?' sf-page':'')+'">'+
  '<div class="cp-ch-line"><b>第 '+serial(i)+' 节</b>'+(q.objective?tag('同步课程目标','green'):'')+(q.modules?tag('含教学模块'):'')+(isJob?tag('岗位分析'):'')+
  '<small class="cp-origin"></small><div class="cp-order">'+(i?tool('上移第 '+(i+1)+' 节','cpMove','left',{index:i,delta:-1},'cp-up'):'')+(i<rows.length-1?tool('下移第 '+(i+1)+' 节','cpMove','right',{index:i,delta:1},'cp-down'):'')+
   tool('第 '+(i+1)+' 节设置','cpSettings','tune',{index:i})+'</div></div>'+
  '<input class="cp-ch-name" data-field="label" aria-label="'+title+'" maxlength="52" value="'+esc(q.label)+'" placeholder="输入小节标题">'+
  SF.render(q,i,whole(),isJob)+'<div class="cp-info"><small class="cp-count"></small></div>'+(q.modules?moduleFields(q.modules,i,rows):'')+'</article>'
}
function observe(){
 if(watcher){watcher.disconnect();watcher=null}
 if(typeof ResizeObserver==='undefined'||!root())return
 let width=0
 const f=root()
 watcher=new ResizeObserver(()=>{
  if(!f.isConnected||width===f.clientWidth)return
  width=f.clientWidth;SF.fit(f)
 })
 watcher.observe(f)
}
function focusSection(i,force=false){
 const el=block(i)
 if(!el)return
 if(!whole()){if(force)$('main').scrollTop=0;return}
 if(i===0)$('main').scrollTop=0
 else if(document.body.classList.contains('studio')){
  const main=$('main'),header=$('.cp-title')
  const gap=header&&getComputedStyle(header).position==='sticky'?header.offsetHeight:0
  main.scrollTop+=el.getBoundingClientRect().top-main.getBoundingClientRect().top-gap
 }else el.scrollIntoView({block:'start',behavior:'instant'})
}
function paint(scroll=true){
 const rows=current.rows,i=idx()
 const page=$('#cpFields')
 page.innerHTML=whole()?rows.map((q,j)=>fields(q,j,rows)).join(''):fields(rows[i],i,rows)
 page.classList?.toggle('sf-document',whole())
 const next=$('.cp-next')
 if(next)next.hidden=whole()
 for(const b of document.querySelectorAll('[data-standard-view]')){
  if((b.dataset.standardView==='full')===whole())b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')
 }
 for(const el of document.querySelectorAll('#cpFields .sf-unit-note')){
  el.ontoggle=()=>{
   const m=rows[Number(el.closest('[data-section]').dataset.section)].modules[+el.querySelector('[data-module]').dataset.module]
   if(el.open)current.openUnits.add(m);else current.openUnits.delete(m)
  }
 }
 if(scroll)$('main').scrollTop=0
 SF.fit(page);reflect(true)
}
function reflect(rebuild=true){
 const f=root(),rows=current.rows,i=idx(),empty=F.needs(rows).body,done=rows.length-empty.length
 const pending=f.elements.rows.value!==f.elements.rows.baseValue
 const badge=$('.cp-save-state');badge.textContent=pending?'未保存':'已保存'
 badge.classList.toggle('pending',pending)
 for(const el of document.querySelectorAll('[data-section]')){
  const n=+el.dataset.section,row=rows[n]
  if(!row)continue
  el.querySelector('.cp-origin').textContent=current.generated.has(n)?current.source+' · 待核对':''
  const count=el.querySelector('.cp-count')
  count.textContent=row.body.length+' / 1600';count.classList.toggle('sf-invalid',row.body.length>1600)
  if(row.modules){
   const total=row.modules.reduce((sum,m)=>sum+(+m.hours||0),0),label=el.querySelector('.sf-hours')
   if(label){label.textContent='已分配 '+total+' / '+K.view.draft.hours+' 学时'+(total!==+K.view.draft.hours?' · 请核对':'')
   label.classList.toggle('sf-invalid',total!==+K.view.draft.hours)}
  }
 }
 for(const b of document.querySelectorAll('[data-a=cpShift]'))b.disabled=!rows[i+JSON.parse(b.dataset.p).delta]
 K.authorChat?.changed()
 const picker=$('#cpPick')
 if(picker&&rebuild)picker.innerHTML=opts(rows.map((q,j)=>[j,serial(j)+'　'+q.label]),i)
 if(picker)picker.value=String(i)
 const list=$('.cp-list')
 if(!list)return
 if(rebuild)list.innerHTML=classesOf(rows)
 $('.cp-meter progress').max=rows.length;$('.cp-meter progress').value=done
 $('.cp-meter small').textContent='已填写 '+done+' / '+rows.length+' 节正文'
 $('.dc-subpane .dc-between small').textContent=rows.length+' 节'
 const report=W.context(K.view.draft,rows)
 $('.cp-checks').innerHTML=sub(empty.length?'以下小节待补正文，可继续备课。':'所有小节均有正文。')+empty.map(j=>btn(serial(j)+' · '+rows[j].label,'cpChapter',{index:j},'text')).join('')+
  K.row('岗位分析',report.works.length+' 个岗位方向')+K.row('课程目标',report.caps.slice(1).filter(Boolean).length+' / 4 类目标')+K.row('教学模块',M.modulesOf({standard:rows}).length+' 个 · '+report.total+' 学时')+
  W.verify(report).map(t=>sub(t)).join('')+btn('查看编制依据','sfSources',{},'text','book')
}
function touch(repaint=false){
 const hidden=root().elements.rows
 hidden.value=JSON.stringify(current.rows);K.edits.update(hidden)
 if(repaint)paint(false);else reflect(true)
}

function highlight(i){
 const list=$('.cp-list')
 if(list)for(const row of list.querySelectorAll('[data-index]')){
  const hot=i===+row.dataset.index,b=row.querySelector('.cp-chapter')
  row.classList.toggle('is-current',hot)
  if(b){b.classList.toggle('dc-hot',hot);b.setAttribute('aria-current',String(hot))}
 }
 if($('#cpPick'))$('#cpPick').value=String(i)
}
function select(index){
 if(!current?.rows[index])return
 positions.set(course(),index)
 if(whole()){highlight(index);focusSection(index,true)}else paint()
 const list=$('.cp-list')
 if(list&&!list.closest('[hidden]')){
  const b=list.querySelector('[aria-current=true]'),panel=list.closest('.dc-subpane')
  if(b&&panel){const a=b.getBoundingClientRect(),p=panel.getBoundingClientRect();if(a.top<p.top||a.bottom>p.bottom)b.scrollIntoView({block:'nearest'})}
 }
}
function setView(wholeView,position){
 if(!root()||!current)return
 if(whole()!==wholeView){
  views.set(course(),wholeView)
  if(wholeView)positions.set(course(),0)
  paint(true);syncTitle()
 }
 if(position!==undefined)select(position)
}
function move(from,dest){
 const rows=current.rows
 if(!rows[from]||!rows[dest]||from===dest)return
 const gen=[...current.generated].map(k=>rows[k])
 rows.splice(dest,0,...rows.splice(from,1))
 current.generated=new Set(gen.map(q=>rows.indexOf(q)))
 positions.set(course(),dest);touch(true);focusSection(dest,true)
}
function restore(){
 const f=root()
 if(watcher){watcher.disconnect();watcher=null}
 if(job){job.abort();job=null}
 current=null
 if(!f)return
 const rows=JSON.parse(f.elements.rows.value)
 current={rows,course:course(),generated:new Set(),source:'',undo:null,openUnits:new Set()}
 if(!positions.has(course())||!rows[idx()]){
  const j=W.locate(rows).jobs
  positions.set(course(),whole()?0:j>=0?j:0)
 }
 if(!views.has(course())){views.set(course(),!!K.initialWhole);K.initialWhole=false}
 paint(false);observe()
 const main=$('main')
 if(whole()&&idx()>0)focusSection(idx(),true)
 if(main)main.onscroll=()=>{
  if(!whole()||!f.isConnected||!document.body.classList.contains('studio'))return
  const visible=Array.from(f.querySelectorAll('[data-section]'))
  const top=main.getBoundingClientRect().top+($('.cp-title')?.offsetHeight||0)+6
  // If the last sections are short, an explicit jump may not reach the top.
  const currentEl=visible[idx()]
  if(main.scrollTop+main.clientHeight>=main.scrollHeight-2&&currentEl&&currentEl.getBoundingClientRect().top>=top-8&&currentEl.getBoundingClientRect().top<main.getBoundingClientRect().bottom)return
  const first=visible.filter(el=>el.getBoundingClientRect().top<=top).at(-1)||visible[0]
  if(first&&idx()!==+first.dataset.section){positions.set(course(),+first.dataset.section);highlight(idx())}
 }
 f.onfocusin=e=>{
  const card=e.target.closest('[data-section]')
  if(card&&idx()!==+card.dataset.section){positions.set(course(),+card.dataset.section);highlight(idx())}
 }
 f.oninput=e=>{
  const el=e.target,{field,module,key}=el.dataset,card=el.closest?.('[data-section]')
  const index=card?+card.dataset.section:idx(),q=current.rows[index]
  if(!q)return
  if(field){if(field==='label')globalThis.AtlasStandard?.rememberRole(q);q[field]=el.value;if(field==='body')current.generated.delete(index)}
  else if(module!==undefined){
   const moduleRow=q.modules[+module]
   moduleRow[key]=key==='hours'&&el.value!==''?Number(el.value):el.value
  }else{
   if(!card)return
   const body=SF.collect(el,card)
   if(body===null)return
   q.body=body;current.generated.delete(index)
   if(el.dataset.jobCell==='0'){
    const choices=$('#sfJobChoices')
    if(choices)choices.innerHTML=V.readJobs(q.body).rows.map(a=>'<option value="'+esc(a[0])+'"></option>').join('')
   }
  }
  positions.set(course(),index)
  SF.fitOne(el);touch()
 }
 if($('#cpPick'))$('#cpPick').onchange=e=>select(+e.target.value)
 const list=$('.cp-list')
 if(list){
  list.ondragstart=e=>{const b=e.target.closest('[data-index]');if(!b||e.target.closest('.sf-index-actions'))return;drag=+b.dataset.index;e.dataTransfer.setData('text/plain',String(drag));e.dataTransfer.effectAllowed='move'}
  list.ondragover=e=>{const b=e.target.closest('[data-index]');if(b&&drag!==null){e.preventDefault();b.classList.add('dc-over')}}
  list.ondragleave=e=>e.target.closest('[data-index]')?.classList.remove('dc-over')
  list.ondragend=()=>{drag=null}
  list.ondrop=e=>{
   const b=e.target.closest('[data-index]');if(drag===null||!b)return
   e.preventDefault();b.classList.remove('dc-over');move(drag,+b.dataset.index);drag=null
  }
 }
}
function writeSection(value){
 if(!current||job||whole())throw Error('请切换到对应小节后再写入。')
 current.rows[idx()].body=value;current.generated.delete(idx())
 touch(true);focusSection(idx(),true)
}
function updateDocument(rows,focus){
 if(!current||job||!root())throw Error('请先结束当前起草。')
 current.rows=structuredClone(rows)
 current.generated.clear();current.openUnits.clear();current.undo=null
 if(!current.rows[idx()])positions.set(course(),0)
 if($('#cpOffer'))$('#cpOffer').replaceChildren()
 touch(true)
 if(focus!==undefined)select(focus)
}
function welcome(){
 const target=$('#cpOffer')
 if(!target||!current)return
 target.innerHTML='<div class="cp-notice">'+ic('ai')+'<span>高职参考稿已就绪。请先核对岗位分析，再修订目标和模块。</span>'+btn('检查全文','sfAudit',{},'text')+tool('收起提示','cpDismiss','cross')+'</div>'
}
async function offer(start=false,keepChat=false){
 const target=$('#cpOffer')
 if(!target||!current)return
 if(job)return
 const needs=F.needs(current.rows)
 if(!needs.body.length&&needs.modules<0){return note('各节已有正文和模块，可通过完整课程标准修订全文。')}
 target.innerHTML='<div class="cp-offer">'+ic('ai')+'正在检查本机可用的起草方式…</div>'
 const local=await F.available()
 if(!target.isConnected)return
 target.innerHTML='<div class="cp-offer"><div class="cp-offer-title">'+ic('ai')+'<b>'+(start?'要让 AI 先起草课程标准吗？':'补齐课程标准的空白内容？')+'</b>'+tool('暂不处理','cpDismiss','cross')+'</div>'+
  sub((start?'保留已有的目标、正文和模块。':'将补写 '+needs.body.length+' 节正文'+(needs.modules>=0?'和教学模块':'')+'，保留你已填写的内容。')+(local?'使用本机中文模型，内容仅在当前设备处理。':'当前为本机模板演示，未调用 AI 模型。'))+
  (keepChat?sub('整份补写只依据已填课程信息和标准。未发送的要求和引用保留在对话框中。'):'')+
  '<div class="cp-options">'+named(start?'先起草整份':'仅补空白内容','cpFill',{local},'primary','ai')+
  named(start?'我先写，稍后再补':'继续手写','cpWrite',{},'','edit')+btn('暂不处理','cpDismiss',{},'text')+'</div></div>'
 $('main').scrollTop=0
}
async function fill({local}){
 if(job||!root())return
 const target=$('#cpOffer'),original=current,initial=JSON.stringify(current.rows),d=K.view.draft
 const plan=F.needs(current.rows)
 if(!plan.body.length&&plan.modules<0)return offer()
 const controller=new AbortController();job=controller
 const timeout=setTimeout(()=>controller.abort(),60000)
 target.innerHTML='<div class="cp-offer cp-offer-title">'+ic('ai')+'正在起草，保留教师已写内容…'+btn('取消','cpDismiss')+'</div>'
 try{
  const result=local?await F.generate(d,current.rows,controller.signal):F.sample(d,current.rows)
  if(!target.isConnected||original!==current||controller.signal.aborted)return
  if(JSON.stringify(current.rows)!==initial)throw Error('起草期间有新的输入，已保留你的修改。请重新补齐。')
  const next=F.merge(current.rows,result)
  current.source=local?'本机 AI':'本机模板'
  current.rows=next.rows;current.generated=new Set(plan.body)
  current.undo={
   bodies:plan.body.map(i=>({row:next.rows[i],text:next.rows[i].body})),
   modules:(next.rows[plan.modules]?.modules||[]).map(item=>({item,text:JSON.stringify(item)}))
  }
  positions.set(K.view.course,next.changed[0]??0)
  touch(true)
  target.innerHTML='<div class="cp-notice">'+ic('check2')+'<span>'+current.source+'已补写 '+plan.body.length+' 节正文'+(plan.modules>=0?'和 '+next.rows[plan.modules].modules.length+' 个模块':'')+'，请核对后保存。</span>'+btn('撤销补写','cpUndo',{},'text')+tool('收起提示','cpDismiss','cross')+'</div>'
 }catch(e){
  if(!target.isConnected||!target.textContent)return
  target.innerHTML='<div class="cp-offer">'+paraSafe(controller.signal.aborted?'已停止起草，原稿保留。':local?'本机模型未能完整起草，原稿保留。':e.message)+
   (local?btn('改用本机模板','cpFill',{local:false},'soft'):'')+btn('继续手写','cpWrite')+'</div>'
 }finally{clearTimeout(timeout);if(job===controller)job=null}
}
function paraSafe(s){return '<p>'+esc(s)+'</p>'}
async function save(next=''){
 if(!root()||job)return note('请先结束起草。')
 if($('.sf-rename')&&!renameDone())return
 const rows=current.rows
 const seen=new Set()
 for(const [i,row] of rows.entries()){
  const title=row.label.trim()
  if(!title||seen.has(title)){
   select(i)
   const dest=block(i)?.querySelector('[data-field=label]')||$('#cpFields [data-field=label]')
   dest.focus();return note('请填写不重复的小节标题。')
  }
  seen.add(title)
  if(row.body.length>1600){select(i);return note('第 '+(i+1)+' 节超过 1600 字，请先精简。')}
  const n=(row.modules||[]).findIndex(m=>!m.title.trim()||(m.hours!==undefined&&m.hours!==''&&(!Number.isInteger(+m.hours)||Number(m.hours)<1||Number(m.hours)>2000)))
  if(n>=0){
   select(i)
   const k=row.modules[n].title.trim()?'hours':'title'
   $('#cpFields [data-module="'+n+'"][data-key="'+k+'"]').focus()
   return note(k==='title'?'请补全模块名称。':'模块学时请输入 1 至 2000 的整数。')
  }
 }
 if(root().elements.rows.value===root().elements.rows.baseValue)return next?jump(next):note('课程标准已保存，没有新的修改。')
 const id=course()
 const result=await send('standard',{rows,...trace(rows)},next,'已保存课程标准，既有发布保持不变')
 if(result)refs.delete(id)
 return result
}
function add(){
 if(current.rows.length>=40)return note('最多可保留 40 节。')
 const index=current.rows.length
 let n=index+1
 while(current.rows.some(q=>q.label==='新增小节 '+n))n++
 current.rows.push({label:'新增小节 '+n,body:'',objective:false})
 positions.set(course(),index);touch(true);focusSection(index,true)
 block(index).querySelector('[data-field=label]').select()
}
function renameDone(){
 const control=$('.sf-rename')
 if(!control)return true
 const field=control.querySelector('input'),index=Number(control.dataset.index),name=field.value.trim()
 if(!name||current.rows.some((r,i)=>i!==index&&r.label.trim()===name)){
  field.focus();note('请填写不重复的小节标题。');return false
 }
 if(name===current.rows[index].label){reflect(true);return true}
 globalThis.AtlasStandard?.rememberRole(current.rows[index])
 current.rows[index].label=name
 const el=block(index)
 if(el)el.querySelector('[data-field=label]').value=name
 touch();note('小节已改名，保存标准后生效。')
 return true
}
function rename({index}){
 const list=$('.cp-list')
 if(!list){select(index);block(index).querySelector('[data-field=label]').select();return}
 if($('.sf-rename')&&!renameDone())return
 const el=list.querySelector('[data-index="'+index+'"]'),q=current.rows[index]
 if(!el||!q)return
 el.classList.add('sf-rename')
 el.draggable=false
 el.innerHTML='<input aria-label="小节新名称" value="'+esc(q.label)+'" maxlength="52">'+tool('确认改名','cpNameDone','tick',{},'sf-mini')+tool('取消改名','cpNameCancel','cross',{},'sf-mini')
 const field=el.querySelector('input')
 field.onkeydown=e=>{
  if(e.isComposing)return
  if(e.key==='Enter'){e.preventDefault();renameDone()}
  if(e.key==='Escape'){e.preventDefault();reflect(true)}
 }
 field.select()
}
function remove({index}){
 const rows=current.rows,q=rows[index]
 if(rows.length<2)return note('至少保留一节。')
 if(!q)return
 const need=q.objective||q.modules?.length
 const eligible=rows.flatMap((r,j)=>j===index||q.objective&&rows.length>2&&W.locate(rows).jobs===j?[]:[[j,serial(j)+' · '+r.label]])
 const preferred=eligible.find(([j])=>!V.jobSection(rows[j])&&!rows[j].objective&&!rows[j].modules&&!V.readInfo(rows[j].body).rows.length&&!rows[j].body)||
  eligible.find(([j])=>!V.jobSection(rows[j])&&!rows[j].objective&&!rows[j].modules&&!V.readInfo(rows[j].body).rows.length)||eligible[0]
 const explanation=(q.objective?'目标内容将接在所选小节正文后面，课程目标改为与该节同步。':'')+
  (q.modules?.length?'原有 '+q.modules.length+' 个教学模块随同转移，保留备课引用。':'')+
  (V.jobSection(q)?'删除后可在其他小节设置中重新指定岗位分析。':'')
 const fields=K.para('删除第 '+(index+1)+' 节「'+q.label+'」及本节正文。保存前可撤销。')+(explanation?sub(explanation):'')+
  (need?K.select('receiver','承接小节',eligible,preferred[0]):'')+K.btn('取消','close')
 show('删除小节',form('cpDelete',fields,'确认删除',{index},'sf-delete'))
}
function erase({index,receiver}){
 const old=structuredClone(current.rows),dest=receiver===undefined?-1:Number(receiver)
 const next=V.reassigned(old,index,dest)
 const position=dest<0?Math.min(index,next.length-1):dest-(dest>index?1:0)
 $('#modal').close()
 current.deleted={row:old[index],index,receiver:dest,prior:old[dest],after:dest<0?null:next[position],snapshot:JSON.stringify(next),old}
 updateDocument(next,position)
 $('#cpOffer').innerHTML='<div class="cp-notice"><span>已移除「'+esc(old[index].label)+'」</span>'+btn('撤销删除','cpRecover',{},'text','undo')+tool('收起提示','cpDismiss','cross')+'</div>'
 $('main').scrollTop=0
}
function recover(){
 const state=current.deleted
 if(!state)return
 let list=state.old
 if(JSON.stringify(current.rows)!==state.snapshot){
  if(current.rows.length>=40||current.rows.some(r=>r.label===state.row.label))return note('请先核对小节数和重名小节，已有修改会保留。')
  list=structuredClone(current.rows)
  if(state.receiver>=0){
   const target=list.findIndex(r=>JSON.stringify(r)===JSON.stringify(state.after))
   if(target<0)return note('承接小节已有修改，已保留新内容。请先核对承接小节。')
   if(state.row.objective&&list.some((r,j)=>r.objective&&j!==target)||state.row.modules&&list.some((r,j)=>r.modules&&j!==target))return note('目标或模块的位置已改变，请先核对。')
   list[target]=state.prior
  }else if(state.row.modules)delete state.row.modules
  if(state.row.analysis&&list.some(r=>r.analysis))delete state.row.analysis
  list.splice(state.index,0,state.row)
 }
 current.deleted=null;updateDocument(list,Math.min(state.index,list.length-1))
 note('小节已恢复。')
}
function doJob({index,op,row}){
 const r=current.rows[index],data=V.readJobs(r.body)
 if(op==='add'){
  if(data.rows.length>=16)return note('岗位表最多列出 16 行，建议先合并相近方向。')
  data.rows.push(['','','',''])
 }else{
  if(data.rows[row].some(Boolean)&&!confirm('删除这条岗位任务？已有目标和模块保持不变。'))return
  data.rows.splice(row,1)
 }
 r.body=V.writeJobs(data.rows,data.extra)
 positions.set(course(),index);touch(true)
 if(op==='add')block(index).querySelector('[data-job-row="'+(data.rows.length-1)+'"] textarea').focus()
}
Object.assign(handlers,{
 standardEditor:async({index,append}={})=>{
  if(!root()){await jump('structure');if(!root())return}
  $('#modal').close();if(append)add();else if(index!==undefined)select(index)
 },
 standard:()=>save(),cpSave:()=>save(),cpPrep:()=>save('prep'),
 cpView:({whole})=>{if(renameDone())setView(!!whole)},
 cpChapter:({index})=>{if(!renameDone())return;select(index);if($('.dc-panel'))K.desktop.reveal(0)},
 cpShift:({delta})=>select(idx()+delta),cpAdd:add,cpMove:({index,delta})=>move(index,index+delta),
 cpRename:rename,cpNameDone:renameDone,cpNameCancel:()=>reflect(true),cpRemove:remove,cpDelete:erase,cpRecover:recover,
 sfJob:doJob,
 sfAudit(){setView(true);K.authorChat.prompt('请检查全文的岗位分析、四类目标、模块和学时。')},
 sfAlign(){const pos=idx();setView(true,pos);K.authorChat.prompt('请根据岗位分析联动修订课程目标、教学模块和考核证据。')},
 sfSources(){
  show('课程标准的编制依据',K.para('先核对岗位方向和典型工作任务，再确定能力要求、四类目标、教学模块和考核证据。可在「融合编制」加入本校标准与调研材料。')+
    K.row('专业参考','教育部《影视编导专业教学标准（高等职业教育专科）》第 5 至 8 节，专业代码 560204。')+
    K.row('编制参考','教育部《关于职业院校专业人才培养方案制订与实施工作的指导意见》。')+
    sub('本页为可修改的高职教学参考稿。11 节、四类目标、考核比例和学时分配由课程组核定。示例岗位不代表已完成企业调研。')+
    btn('查看岗位分析','sfGoJob',{},'primary'))
 },
 sfGoJob(){$('#modal').close();const i=W.locate(current.rows).jobs;if(i>=0)select(i);else note('请在小节设置中指定岗位分析。')},
 cpSettings({index=idx()}={}){
  const q=current.rows[index]
  show('本节设置',K.row(q.label,'第 '+(index+1)+' 节')+
   (q.objective?sub('本节正文与课程目标同步。'):W.locate(current.rows).jobs===index?'':btn('设为目标节','cpSet',{index,kind:'goal'}))+
   (q.modules?sub('本节承载教学模块。'):btn('将模块移到本节','cpSet',{index,kind:'modules'}))+
   (W.locate(current.rows).jobs===index?sub('本节用来分析岗位与典型任务。'):!q.objective?btn('设为岗位分析','cpSet',{index,kind:'jobs'}):'')+
   btn('删除本节','cpRemove',{index},'danger'))
 },
 cpSet({index:i,kind}){
  const rows=current.rows
  if(kind==='goal'&&W.locate(rows).jobs===i||kind==='jobs'&&rows[i].objective)return note('岗位分析和课程目标请分别放在两个小节。')
  if(kind==='goal')rows.forEach((q,j)=>q.objective=i===j)
  if(kind==='jobs')rows.forEach((q,j)=>{if(j===i)q.analysis=true;else delete q.analysis})
  if(kind==='modules'){
   const old=rows.find(q=>q.modules)
   if(old!==rows[i]){rows[i].modules=old?.modules||[];if(old)delete old.modules}
  }
  $('#modal').close();positions.set(course(),i);touch(true);focusSection(i,true)
 },
 cpModule({i,op,index}){
  const list=current.rows[index].modules
  if(!list)return
  if(op==='add'){
   if(list.length>=24)return note('请保留不超过 24 个教学模块。')
   list.push({title:'',mode:K.courseFields.modes[0]})
  }else if(op==='delete'){
   if(list[i].title&&!confirm('从本节移除这个教学模块？保存标准后生效。'))return
   list.splice(i,1)
  }else if(list[i+op])[list[i],list[i+op]]=[list[i+op],list[i]]
  positions.set(course(),index);touch(true)
  if(op==='add')$('#cpFields [data-module="'+(list.length-1)+'"]').focus()
 },
 cpTemplates(){if(!K.edits.before('publish',{}))return handlers.templates();note('请先保存当前标准后再套用模板。')},
 cpExport(){if(!K.edits.before('publish',{}))return handlers.exportStandard();note('当前有修改，请先保存标准后再导出。')},
 cpUndo(){
  if(!current?.undo)return
  const {bodies,modules}=current.undo
  for(const {row,text} of bodies)if(row.body===text)row.body=''
  for(const q of current.rows)if(q.modules)q.modules=q.modules.filter(m=>!modules.some(({item,text})=>item===m&&JSON.stringify(m)===text))
  current.generated.clear();current.undo=null
  handlers.cpDismiss();touch(true);note('已撤销未修改的建议，你填写和改过的内容已保留。')
 },
 cpOffer:()=>offer(false),cpFill:fill,cpWrite(){handlers.cpDismiss();block(idx()).querySelector('textarea,input[data-info-name]')?.focus()},
 cpDismiss(){job?.abort();if($('#cpOffer'))$('#cpOffer').innerHTML=''}
})
K.editor={restore,page,markGraph,offer,select,whole,setView,welcome,writeSection,updateDocument,editing:()=>root()&&current?{rows:current.rows,index:idx(),busy:!!job,whole:whole()}:null}
})(globalThis.Kickoff,globalThis.CourseFlow,globalThis.Vocational,globalThis.WholeStandard)
