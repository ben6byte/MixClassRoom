'use strict'
;(function(K){
// Widths are preferences. Never replace a wide-screen preference when a narrow
// window temporarily needs more room. The editor keeps at least 438 px.
function layout(width,prefs={},hasPanel=true,focus=false){
 const narrow=width<1010
 const folded=focus||(narrow?prefs.narrowFold!==false:!!prefs.fold)
 const leftMin=folded?62:186,center=438,rightMin=232
 const open=hasPanel&&!focus&&!prefs.closed&&width-leftMin-center>=rightMin
 const clamp=(n,min,max)=>Math.min(max,Math.max(min,Math.round(n)))
 const leftMax=Math.min(388,width-center-(open?rightMin:0))
 const left=folded?62:clamp(Number(prefs.left)||248,leftMin,leftMax)
 const rightMax=Math.min(520,width-center-left)
 const right=open?clamp(Number(prefs.right)||(narrow?252:316),rightMin,rightMax):0
 return {left,right,folded,open,leftMax:Math.min(388,width-center-right),rightMax}
}
if(typeof module!=='undefined'&&module.exports){module.exports={layout};return}
const {$,esc,day,input,select,opts,btn,go,form,tag,para,sub,row,show,handlers,who,ctx}=K
Object.assign(paths,{
 lpanel:'M3 4h18v16H3z M9 4v16',rpanel:'M3 4h18v16H3z M15 4v16',nav:'M4 6h16M4 12h16M4 18h16',
 chev:'M7 9l5 6 5-6',expand:'M5 9l4 4 4-4',next:'M9 6l6 6-6 6',more:'M6 12h.2m5.8 0h.2m5.8 0h.2',
 tune:'M3 6h10m3 0h5M3 12h4m3 0h11M3 18h10m3 0h5M13 4v4M7 10v4M16 16v4',
 panel:'M3 4h18v16H3zM3 9h18M8 9v11M16 9v11',
 cube:'M12 2l10 5.3v9.4L12 22 2 16.7V7.3zM2 7.3L12 13l10-5.7M12 13v9',
 color:'M12 3a9 9 0 1 0 0 18c3 0 2-3 1-4s0-3 2-3h3c6 0 3-11-6-11M6 11h.3M9 7.4h.4M14 7h.3M17.5 10h.3',
 sendUp:'M12 20V4M5 11l7-7 7 7',text:'M4 5h16v2m-8-2v14m-4 0h8',picture:'M3 4h18v16H3zM3 16l6-6 5 5 2-2 5 5M17.5 9a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0',
 magnify:'M18 10a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0Zm-2 6 5 5',
 dots:'M9 5h.5M15 5h.5M9 12h.5M15 12h.5M9 19h.5M15 19h.5',
 clip:'M9 10l5-5a4 4 0 0 1 6 6l-8 8a6 6 0 0 1-9-8l8-8m-4 11 8-8a1.6 1.6 0 0 1 2 2l-7 7a2.3 2.3 0 0 1-3-3l6-6',
 list2:'M8 5h13M8 12h13M8 19h13M3 5h.2M3 12h.2M3 19h.2',
 cards:'M3 4h7v6H3zM3 14h7v6H3zM14 5h7m-7 4h5m-5 6h7m-7 4h5',
 check2:'M9 18h9a4 4 0 0 0 0-8 7 7 0 0 0-13.5-1.5A5 5 0 0 0 5 18h1M8 13l3 3 5-6',
 info:'M12 22A10 10 0 1 1 12 2a10 10 0 0 1 0 20M12 11v5M12 7h.1',book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
 save2:'M4 3h13l4 4v14H3V3zM7 3v6h9V3M7 21v-8h10v8',docs:'M4 3h11l4 4v14H4zM14 3v6h5M8 12h7M8 16h7',upload:'M4 15v5h16v-5M12 16V3M7 8l5-5 5 5',
 photo:'M2 6h5l2-3h6l2 3h5v14H2zM16 13a4 4 0 1 0-8 0 4 4 0 0 0 8 0',
 check:'M5 12l4 4L19 6',node:'M9 3h6v5H9zM12 8v5M5 17v-4h14v4M2 17h6v4H2zM16 17h6v4h-6z'
})
const logo='<svg width="34" height="31" fill="none" viewBox="0 0 36 30"><path d="M2 26V4h5l8 15 8-15h5v22h-5V13L17 26h-4L7 13v13Z" fill="var(--logo)"/><path d="M20 26 31 4h5L25 26Z" fill="var(--accent)"/></svg>'
const key='mix.classroom.desktop.1',wide=matchMedia('(min-width:781px)')
let prefs={},focus=false,last='',selected=0,central=0,dragChapter=null
try{const p=JSON.parse(localStorage.getItem(key));if(p&&typeof p==='object'&&!Array.isArray(p))prefs=p}catch{}
function remember(){try{localStorage.setItem(key,JSON.stringify(prefs))}catch{/* in-window settings only */}}
const enabled=user=>user==='teacher'&&wide.matches
const named=(title,action,params={},style='',icon='')=>btn(title,action,params,style,icon)
 .replace('<button ','<button title="'+esc(title)+'" aria-label="'+esc(title)+'" ')
const tool=(title,action,icon,p={},style='')=>named(title,action,p,'dc-icon '+style,icon)
const number=n=>String(n+1).padStart(2,'0')
const appearance=()=>prefs.red?'红黑':'蓝白'
function skin(){
 document.body.dataset.skin=prefs.red?'red':'blue'
 for(const b of document.querySelectorAll('[data-a="dcTheme"]')){
  const title='当前'+appearance()+'，切换到'+(prefs.red?'蓝白':'红黑')
  b.title=title;b.setAttribute('aria-label',title)
  b.querySelector('span').textContent='外观 · '+appearance()
 }
}
function prepare(user,page){
 document.body.classList.toggle('studio',enabled(user))
 if(!enabled(user)){delete document.body.dataset.skin;focus=false;return}
 if(last!==page){selected=central=0;last=page;focus=false}
 skin()
}
const names={home:'教学工作台',course:'课程与结构',prep:'备课工作台',live:'课堂控制',grade:'评价与复盘',resource:'资源中心',capture:'录音拍页',share:'共建审核'}
const panels=(labels)=>'<div class="dc-tabs">'+labels.map((l,i)=>named(l,'dcPanel',{i})).join('')+tool('关闭右栏','dcSide','cross')+'</div>'
const tab=(title,i)=>named(title,'dcSection',{i},'dc-tab')
const tabbar=labels=>'<div class="dc-tabs dc-sections">'+labels.map(tab).join('')+'<span class="dc-state"></span></div>'
const side=(html)=>'<div class="dc-subpane" hidden>'+html+'</div>'
const footer=html=>'<div class="dc-actions">'+html+'</div>'
const head=(title,small,actions)=>'<div class="dc-heading"><div><h1>'+esc(title)+'</h1>'+sub(small)+'</div>'+actions+'</div>'
const subhead=(title,hint,actions)=>'<div class="dc-between"><h2>'+esc(title)+'</h2><small>'+esc(hint)+'</small>'+actions+'</div>'
const grip=(side,label)=>'<div class="dc-grip '+side+'" role="separator" aria-orientation="vertical" aria-label="'+label+'宽度" title="拖动调整'+label+'宽度，双击恢复默认" tabindex="0"><i></i></div>'
function command(prep){
 const hint=prep?'描述课次要求，生成备课建议…':'描述教学要求，生成课程目标建议…'
 return '<div class="dc-assist">'+form(prep?'suggest':'dcSuggest',
  '<label>'+ic('ai')+'<input name="question" aria-label="'+hint+'" placeholder="'+hint+'" maxlength="180" required></label>'+
  '<div class="dc-commands">'+(prep?named('融合备课','fusion',{},'','layers')+named('引用资料','dcPanel',{i:1},'dc-plain','clip'):
  named('添加依据','basisInput',{},'','plus')+named('编辑标准','standardEditor',{},'dc-plain','link'))+
  '<small>本机规则</small><button class="primary dc-icon" type="submit" title="生成建议" aria-label="生成建议">'+ic('sendUp')+'</button></div>')+'</div>'
}
function rail(v,page,icons){
 const d=v.draft
 const menu=Object.keys(names).map(id=>named(names[id],'go',{page:id},'dc-nav'+(page===id?' dc-hot':''),id==='live'?'screen':icons[id][1])).join('')
 const branches=page==='course'?['课程基本信息','课程标准','教学模块','教学班'].map((label,i)=>named(label,'dcSection',{i},'dc-tab',i===3?'group':'note')).join('')+go('备课与发布','prep','','edit'):
 page==='prep'?['课次草稿','教学流程','任务设置'].map((label,i)=>named(label,'dcSection',{i},'dc-tab','note')).join('')+btn('课次管理','plans',{},'','layers'):go('课程与结构','course','','note')+go('备课与发布','prep','','edit')
 return '<nav class="dc-rail" aria-label="教师工作区">'+
 '<button class="dc-pick" title="我的课程" aria-label="我的课程" data-a="dcCourse" data-p="{}">'+ic('library')+'<span>'+esc(d.major)+'<small>'+esc(d.type)+'</small></span>'+ic('down')+'</button>'+
 '<div class="dc-menu">'+menu+'<div class="dc-tree">'+subhead('我的课程','',tool('切换课程','dcCourse','magnify')+tool('新建课程','newCourse','plus'))+
 named(d.name,'dcCourse',{},'dc-open','file')+'<div class="dc-branch">'+branches+'</div></div></div>'+
 '<div class="dc-bottom">'+named('外观 · '+appearance(),'dcTheme',{},'dc-nav','color')+
 named(who(K.user),'switch',{},'dc-nav dc-user','person')+'</div></nav>'
}
function shell({page,content,view:v,courses,classes,rooms,shared,icons}){
 const {center,panel,tabs,assist}=typeof content==='string'?{center:content}:content
 const prep=page==='prep',course=page==='course'
 const called=names[page]||icons[page][0]
 const title='<div class="dc-brand">'+logo+'<b>弥帧上课<small>MIX CLASSROOM</small></b></div>'
 const actions=(panel?
 named(course?'学生预览':'预览发布','preview',{},'dc-plain dc-sm','eye')+
 named(course?'保存课程':'保存草稿','dcSave',{},'dc-save','save2')+
 (course?named('新建课程','newCourse',{},'primary','plus'):named('课次草稿','plans',{},'primary','layers')):
 named('快捷操作','quick',{},'primary','plus'))
 const top='<div class="dc-top">'+tool('收起左栏','dcFold','lpanel')+title+
 '<div class="dc-location">'+courses+'<b>'+esc(called)+'</b></div><div class="dc-tools">'+
 named('外观 · '+appearance(),'dcTheme',{},'dc-plain dc-sm','color')+
 named('布局','dcLayout',{},'dc-plain dc-sm','panel')+named('专注模式','dcFocus',{},'dc-plain dc-sm','zoom')+
 actions+(panel?tool('收起右栏','dcSide','rpanel'):'')+'</div></div>'
 const controls=classes+rooms+'<select data-switch="device" aria-label="模拟教师设备">'+opts(['电脑','手机','Pad'],ctx.device)+'</select>'
 const status=K.portable?'单文件试用':document.querySelector('meta[name="trial-local"]')?'本机演练':shared?'成员联测':'本机试用'
 const bar='<div class="dc-foot"><small>'+status+'<span class="dc-remark">'+(panel?'　·　草稿不影响已发布课次':'　·　仅使用示例资料')+'</span></small>'+controls+tool('我的','go','person',{page:'profile'})+tool('使用说明','go','info',{page:'guide'})+'</div>'
 return top+'<div class="dc-body">'+rail(v,page,icons)+grip('dc-left','左栏')+
 '<div class="dc-center'+(panel?' dc-editor':'')+'">'+(tabs||'')+'<div id="fresh"></div><div id="editAlert"></div><main id="main" tabindex="-1">'+center+'</main>'+(assist||'')+bar+'</div>'+
 (panel?'<section class="dc-panel" aria-label="'+(prep?'教学流程与素材':'课程标准与版本')+'">'+panel+'</section>'+grip('dc-right','右栏'):'')+'</div>'
}
function course(v,details,classes,modes){
 const d=v.draft,index=d.standard.findIndex(q=>q.objective)
 const main=form('draft',
  '<div class="grid">'+input('name','课程名称',d.name)+input('major','所属专业',d.major)+'</div>'+
  '<div class="dc-three">'+input('type','专业类型',d.type)+input('hours','课程学时',d.hours,'number')+
  input('credits','学分',d.info?.credits||'','number',7,false).replace('type="number"','type="number" step="any" min="0" placeholder="选填"')+'</div>'+
  '<label><span class="dc-label">课程目标 <small>'+ic('link')+' 与标准第 '+(index+1)+' 章同步</small></span>'+
  '<textarea name="goal" rows="3" maxlength="1600">'+esc(d.goal)+'</textarea></label>'+details+
  '<button class="primary dc-submit" type="submit">保存课程</button>','',{},'dc-form')
 const list=d.modules.map((m,i)=>'<div class="dc-module"><small>'+number(i)+'</small><strong>'+esc(m.title)+'</strong><span>'+esc(m.mode)+'</span>'+
  tool('管理模块 · '+m.title,'dcModule','dot',{index:i})+'</div>').join('')
 const modules='<section id="dcModules">'+subhead('教学模块',d.modules.length+' 个模块',named('添加模块','dcAdd',{},'','plus'))+
  (list?'<div class="dc-table"><div class="dc-module"><span></span><span>模块名称</span><span>教学组织方式</span></div>'+list+'</div>':sub('可按不同教学组织方式添加模块。'))+
  '<details class="dc-add"><summary>新增教学模块</summary>'+form('module',input('title','模块名称','','text',80)+select('mode','教学组织方式',modes),'确认添加')+'</details></section>'
 const chapters=d.standard.map((q,i)=>
  '<button type="button" class="dc-chapter'+(q.objective?' dc-hot':'')+'" draggable="true" data-chapter="'+i+'" data-a="standardEditor" data-p=\'{"index":'+i+'}\'>'+
  '<span>'+number(i)+'</span><b>'+esc(q.label)+'</b>'+ic(q.objective?'link':'next')+'</button>').join('')
 const revisions=[...v.standards].reverse().map(a=>row('教师修订 V'+a.n,a.rows.length+' 章 · '+(day(a.at)||'初始版本'),btn('查看','readVersion',{n:a.n},'text'))).join('')
 const panel=panels(['课程标准','版本记录','检查'])+
  side(subhead('章节目录',d.standard.length+' 章',tool('新增章节','standardEditor','plus',{append:true},'dc-bordered'))+
   sub('拖动调整顺序，点击章名编辑正文。')+'<div class="dc-list">'+chapters+'</div>'+
   '<div class="dc-links">'+btn('添加章节','standardEditor',{append:true},'','plus')+btn('调整顺序','standardEditor',{},'','tune')+'</div>')+
  side('<h2>版本记录</h2>'+sub(K.editionLabel(v,v.klass))+btn('版本与执行班','standardVersions',{},'soft')+revisions)+
  side('<h2>编制检查</h2>'+K.standardCheck(v)+row('教学模块',d.modules.length+' 个')+row('当前教学班',v.klass?.name||'尚未创建')+btn('编辑标准','standardEditor',{},'soft','edit'))+
  footer(btn('融合编制','standardLab',{},'','ai')+btn('预览与导出','exportStandard',{},'','save'))
 return {tabs:tabbar(['基本信息','课程标准','教学模块','教学班']),panel,assist:command(false),
  center:head(d.name,d.major+'　/　'+d.type,named('从已有课程复制','newCourse',{copyFrom:v.course},'dc-copy','layers'))+
  main+modules+'<div id="dcClasses">'+classes+'</div>'+go('打开备课工作台','prep','primary','edit')}
}
function prep(v,draft,sources){
 const d=v.draft,story=d.scenario!=='custom'
 const shots=story?'<div class="dc-shots">'+['镜头 A','镜头 B'].map((n,i)=>'<figure>'+film(!!i)+'<figcaption>'+esc(n)+'　·　书店对话</figcaption></figure>').join('')+'</div>':''
 const flow=d.flow.map((s,i)=>'<button type="button" class="dc-step" aria-pressed="false" data-a="dcStage" data-p=\'{"i":'+i+'}\'><span>'+number(i)+'</span>'+
  '<i>'+(i<2&&story?film(!!i):ic('layers'))+'</i><b>'+esc(s)+'</b></button>').join('')
 const panel=panels(['教学流程','素材与目标','记录'])+
  side(subhead('教学流程',d.flow.length+' 个环节',tool('缩略图与紧凑列表切换','dcCompact','list2'))+
   sub('选择环节可在草稿中修改。')+flow+btn('编辑教学流程','dcStage',{i:0},'soft','edit'))+
  side('<h2>素材与目标</h2>'+sources)+
  side('<h2>课次草稿与记录</h2>'+row('当前课次',d.lesson,btn('管理','plans'))+
   v.releases.filter(r=>r.classId===v.classId).reverse().map(r=>row('已发布 V'+r.n,day(r.time))).join('')+K.standardCheck(v))+
  footer(btn('融合备课','fusion',{},'','ai')+btn('预览发布','preview',{},'primary','send'))
 return {tabs:tabbar(['课次草稿','教学流程','任务设置']),panel,assist:command(true),
  center:head(d.lesson,d.name+'　/　'+d.minutes+' 分钟',named('引用资料','dcPanel',{i:1},'','clip'))+shots+draft}
}
function fold(value){prefs[innerWidth<1010?'narrowFold':'fold']=value}
function setTitle(el,text){
 if(!el)return
 el.title=text;el.setAttribute('aria-label',text);el.querySelector('span').textContent=text
}
function sync(){
 const box=$('.dc-body')
 if(!box)return
 const current=layout(box.clientWidth,prefs,!!$('.dc-panel'),focus)
 const {left,right,folded,open,leftMax,rightMax}=current
 box.style.setProperty('--dc-left',left+'px');box.style.setProperty('--dc-right',right+'px')
 box.classList.toggle('dc-fold',folded);box.classList.toggle('dc-hide',!open)
 box.classList.toggle('dc-compact',!!prefs.compact)
 const update=(sel,lo,hi,value)=>{
  const g=$(sel);if(!g)return
  for(const [name,num] of Object.entries({min:lo,max:Math.max(hi,value),now:value}))g.setAttribute('aria-value'+name,num)
 }
 update('.dc-left',62,leftMax,left);update('.dc-right',open?232:0,rightMax,right)
 setTitle($('.dc-top [data-a=dcFold]'),folded?'展开左栏':'收起左栏')
 setTitle($('.dc-top [data-a=dcSide]'),open?'收起右栏':'展开右栏')
 setTitle($('.dc-top [data-a=dcFocus]'),focus?'退出专注':'专注模式')
 for(const [i,p] of document.querySelectorAll('.dc-subpane').entries())p.hidden=i!==selected
 for(const [i,b] of document.querySelectorAll('.dc-panel .dc-tabs button[data-a=dcPanel]').entries())b.setAttribute('aria-pressed',i===selected)
 for(const b of document.querySelectorAll('.dc-tab'))b.setAttribute('aria-pressed',JSON.parse(b.dataset.p).i===central)
 return current
}
function gripEvents(g){
 const right=g.classList.contains('dc-right')
 function resize(value){
  const size=sync()
  focus=false
  if(right)prefs.right=Math.max(232,Math.min(size.rightMax,Math.round(value)))
  else if(value<130)fold(true)
  else{
   fold(false)
   prefs.left=Math.max(186,Math.min(Math.max(186,size.leftMax),Math.round(value)))
  }
  sync()
 }
 g.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();g.setPointerCapture(e.pointerId)}
 g.onpointermove=e=>{
  if(!g.hasPointerCapture(e.pointerId))return
  const rect=g.parentElement.getBoundingClientRect()
  resize(right?rect.right-e.clientX:e.clientX-rect.left)
 }
 g.onlostpointercapture=remember
 g.ondblclick=()=>{
  if(right)delete prefs.right
  else{delete prefs.left;delete prefs.narrowFold;delete prefs.fold}
  focus=false;remember();sync()
 }
 g.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
  e.preventDefault()
  const n=Number(g.getAttribute('aria-valuenow')),dir=(right?-1:1)*(e.key==='ArrowRight'?1:-1)
  if(e.key==='Home')resize(0)
  else if(e.key==='End')resize(999)
  else if(!right&&n===62&&dir>0)resize(186)
  else if(!right&&n===186&&dir<0)resize(62)
  else resize(n+dir*(e.shiftKey?32:12))
  remember()
 }
}
function progress(){
 const badge=$('.dc-state')
 if(!badge)return
 const dirty=!!K.edits.before('publish',{})
 badge.innerHTML=ic(dirty?'edit':'check2')+(dirty?'尚未保存':'草稿已保存')
 badge.classList.toggle('pending',dirty)
}
function mount(){
 if(!$('.dc-body'))return
 skin();sync();progress()
 for(const g of document.querySelectorAll('.dc-grip'))gripEvents(g)
 const draft=$('main form[data-action=draft]')
 if(draft)draft.oninput=()=>queueMicrotask(progress)
 const add=$('.dc-add')
 if(add&&(add.querySelector('input').value||add.querySelector('select').selectedIndex>0))add.open=true
 for(const b of document.querySelectorAll('[data-chapter]')){
  const i=+b.dataset.chapter
  b.ondragstart=e=>{dragChapter=i;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(i+1))}
  b.ondragover=e=>{if(dragChapter!==null){e.preventDefault();b.classList.add('dc-over')}}
  b.ondragleave=()=>b.classList.remove('dc-over')
  b.ondragend=()=>{dragChapter=null}
  b.ondrop=e=>{
   e.preventDefault();b.classList.remove('dc-over')
   if(dragChapter!==null&&dragChapter!==i)handlers.standardEditor({from:dragChapter,dest:i})
   dragChapter=null
  }
 }
}
function watch(redraw){
 wide.addEventListener('change',redraw)
 window.addEventListener('resize',sync)
}
function reveal(i){
 selected=i;focus=false;prefs.closed=false
 if(innerWidth<186+438+232)fold(true)
 sync();remember()
}
function scrollToEl(el){
 if(!el)return
 el.closest('details')?.setAttribute('open','')
 el.scrollIntoView({block:'nearest'})
 if(el.matches('input,textarea,select'))el.focus({preventScroll:true})
}
Object.assign(handlers,{
 dcTheme(){prefs.red=!prefs.red;skin();remember()},
 dcFold(){const {folded}=sync();focus=false;fold(!folded);remember();sync()},
 dcSide(){if(!sync().open)return reveal(selected);prefs.closed=true;remember();sync()},
 dcFocus(){focus=!focus;sync()},
 dcCompact(){prefs.compact=!prefs.compact;remember();sync()},
 dcLayout(){
  show('布局与外观',row('配色','当前 · '+appearance(),btn('切换为'+(prefs.red?'蓝白':'红黑'),'dcAppearance',{},'soft','color'))+
   row('左栏与右栏','拖动分隔线调整宽度，双击分隔线恢复默认。聚焦分隔线后也可用方向键调整。',btn('重置布局','dcReset'))+
   row('专注模式','左侧只保留图标，右栏收起。再次点击即可还原。',btn(focus?'退出专注':'进入专注','dcFull'))+
   row('账户与帮助','当前为虚构身份。',btn('我的','go',{page:'profile'})+btn('使用说明','go',{page:'guide'})))
 },
 dcAppearance(){handlers.dcTheme();handlers.dcLayout()},
 dcFull(){$('#modal').close();handlers.dcFocus()},
 dcReset(){prefs={red:prefs.red};focus=false;remember();sync();$('#modal').close()},
 dcCourse(){
  const v=K.view
  show('我的课程',v.catalog.map(c=>row(c.name,c.classes.length+' 个教学班',c.id===v.course?tag('当前课程','green'):btn('打开课程','dcChoose',{id:c.id},'soft'),'file')).join('')+
   btn('新建课程','newCourse',{},'primary','plus'))
 },
 dcChoose({id}){
  const sel=$('.dc-location select');sel.value=id;sel.dispatchEvent(new Event('change',{bubbles:true}))
 },
 dcPanel({i}){reveal(i)},
 dcSection({i}){
  central=i;sync()
  if(i===0){$('main').scrollTop=0;return}
  if(i===1){reveal(0);$('.dc-subpane').scrollTop=0;return}
  if(K.page==='prep')scrollToEl($('.draft [name=team]'))
  else (i===2?$('#dcModules'):$('#dcClasses')).scrollIntoView({block:'start'})
 },
 dcStage({i}){
  for(const [n,b] of document.querySelectorAll('.dc-step').entries())b.setAttribute('aria-pressed',n===i)
  const el=$('.draft [name=flow]');scrollToEl(el)
  const lines=el.value.split('\n'),start=lines.slice(0,i).reduce((n,l)=>n+l.length+1,0)
  el.setSelectionRange(start,start+(lines[i]?.length||0))
 },
 dcSave(){
  const f=$('main form[data-action=draft]')
  const invalid=f.querySelector(':invalid')
  if(invalid)scrollToEl(invalid)
  f.requestSubmit()
 },
 dcAdd(){const add=$('.dc-add');add.open=true;add.scrollIntoView({block:'nearest'});add.querySelector('input').focus({preventScroll:true})},
 dcModule({index}){
  const all=K.view.draft.modules,m=all[index]
  show('管理模块',row(m.title,m.mode)+'<div class="actions">'+
   (index?btn('上移','moduleMove',{index,to:-1}):'')+(index<all.length-1?btn('下移','moduleMove',{index,to:1}):'')+
   btn('删除','moduleMove',{index,to:'remove',confirmText:'从草稿中移除此模块？'},'danger')+'</div>')
 },
 dcSuggest({question}){
  const f=$('main form[data-action=draft]'),course=f.elements.name.value
  const text='完成《'+course+'》后，学生能围绕“'+question+'”独立完成一份作品，结合具体片段说明创作选择，并依据同伴反馈提出修改方案。'
  show('课程目标建议',tag('本机模板 · 未调用外部模型')+para(text)+sub('仅填入输入框，保存课程后同步目标章。')+
   btn('填入课程目标','dcApply',{text},'primary'))
 },
 dcApply({text}){
  const field=$('main form[data-action=draft] [name=goal]')
  $('#modal').close();field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));scrollToEl(field)
 }
})
K.desktop={enabled,prepare,shell,course,prep,mount,watch}
})(globalThis.Kickoff)
