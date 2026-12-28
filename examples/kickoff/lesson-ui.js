'use strict'
;(function(K,F,C){
const {$,M,esc:E,day,btn,go,tag,sub,para,card,row,form,input,area,opts,select,check,show,fail,note,handlers:H}=K
const copy=x=>structuredClone(x),num=n=>String(n).padStart(2,'0')
const available=f=>!!f&&f.status==='ready'&&M.active(f,new Date().toISOString())
const methods=Object.entries(F.methods),stepOf=s=>s.doc.steps.find(x=>x.id===s.active)
const attrs=(html,text)=>html.replace('<button ',()=>'<button '+text+' ')
function button(title,a,p,icon,cls='lf-icon',disabled=false){
 return attrs(btn(title,a,p,cls,icon),'aria-label="'+E(title)+'" title="'+E(title)+'"'+(disabled?' disabled':''))
}
Object.assign(paths,{
 lfDrag:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
 lfUp:'M5 11l7-7 7 7M12 4v16',lfDown:'M5 13l7 7 7-7M12 20V4',
 lfFlow:'M3 3h5v5H3zM16 16h5v5h-5zM5.5 8v8a2.5 2.5 0 0 0 2.5 2.5h8M11 5.5h8M13 10h6',
 lfClock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',
 lfSplit:'M12 3v5M5 21v-7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v7M12 8v3M2 18l3 3 3-3m8 0 3 3 3-3',
 lfUndo:'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 0 12H9',
 lfCopy:'M9 8h11v13H9zM15 5V3H4v13h2',
 lfBalance:'M3 7h17M16 3l4 4-4 4M21 17H4m4-4-4 4 4 4',
 lfPrevious:'M15 6l-6 6 6 6',lfMore:'M4 12h.2m7.7 0h.2m7.7 0h.2',
 lfFrame:'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M8 12h8'
})
// Course-specific sample illustrations use no remote assets. Other courses
// receive neutral, method-based covers rather than the film demo content.
function cover(i,id,film){
 const variant=film?i%4:4
 const scene=[
  '<path fill="currentColor" d="M95 45h118a12 12 0 0 1 12 12v76H83V57a12 12 0 0 1 12-12"/><path fill="var(--lf-shine)" d="M110 36h54v9h-54zM230 72l48-20v77l-48-20z"/><circle cx="157" cy="89" r="41" fill="var(--lf-dark)"/><circle cx="157" cy="89" r="32" fill="none" stroke="var(--lf-shine)" stroke-width="2"/><circle cx="157" cy="89" r="22" fill="var(--lf-mid)"/><circle cx="165" cy="81" r="8" fill="var(--lf-shine)"/><path fill="currentColor" d="m140 131-13 34h8l14-34m14 0 14 34h8l-13-34"/>',
  '<path fill="currentColor" d="M73 153C69 103 93 98 107 91l3-12Q89 69 98 42c8-24 46-24 54 4l-2 8 7 12-8 3-6 16-14-1 1 10q26 6 29 59zM187 153q3-49 38-58l1-12-17 2-5-14-7-5 9-13q2-29 32-27 34 10 15 63 27 17 24 64z"/><path stroke="var(--lf-shine)" stroke-width="2" stroke-dasharray="4 4" d="M143 54h70"/><circle fill="#fff" cx="143" cy="54" r="3"/><circle fill="#fff" cx="213" cy="54" r="3"/>',
  '<g fill="none" stroke="currentColor" stroke-width="2"><ellipse cx="172" cy="78" rx="84" ry="50" opacity=".56" stroke-dasharray="5 5"/><path d="M56 66h230" stroke-dasharray="6 5"/><path d="m172 140-54-74h108zM88 115l30-49m108 0 27 49" opacity=".65"/></g><g fill="var(--lf-shine)"><circle cx="118" cy="66" r="12"/><circle cx="226" cy="66" r="12"/><path d="M104 50q14-16 28 0M212 50q14-16 28 0M76 109h24v14H76zm84 20h24v14h-24zm81-20h24v14h-24z"/></g><path d="M69 110v12l7-6zm84 21v12l7-6zm81-22v12l7-6z" fill="white"/>',
  '<g stroke="var(--lf-shine)" stroke-width="2" fill="none"><path d="M83 130h180V40H83z" opacity=".7"/><path d="M124 100Q173 11 228 106m-92-49q52 90 98-6" stroke-dasharray="5 4"/></g><g fill="currentColor"><circle cx="125" cy="100" r="14"/><circle cx="177" cy="58" r="16"/><circle cx="228" cy="106" r="13"/><path d="m158 140 14-22 14 22z"/></g>',
  '<g fill="none" stroke="currentColor" stroke-width="3"><rect x="96" y="22" width="140" height="76" rx="8" transform="rotate(8 174 75)" opacity=".5"/><rect x="86" y="52" width="151" height="80" rx="8"/><path d="M105 76h98m-98 17h74m-74 17h38"/></g>'
 ][variant]
 return '<div class="lf-cover lf-tone-'+i%4+'"><svg viewBox="0 0 320 165" aria-hidden="true">'+
 '<circle fill="none" stroke="currentColor" opacity=".13" cx="185" cy="100" r="123"/><circle fill="none" stroke="currentColor" opacity=".12" cx="185" cy="100" r="105"/>'+
 '<g transform="translate(27 3) scale(.94)">'+scene+'</g><path d="M12 24V12h13m270 0h13v12M12 141v12h13m270 0h13v-12" stroke="white" stroke-width="1.5" opacity=".65" fill="none"/></svg>'+
 '<span>'+num(id)+'</span></div>'
}
function tiles(v){
 const plans=[{id:v.planId,body:v.draft},...v.plans.slice().reverse()]
 const number=p=>+p.body.lesson.match(/^第\s*(\d+)\s*次课/)?.[1]||0
 // Switching a draft changes its position in storage. Keep each tile in
 // place even if its title has no lesson number.
 const order=p=>p.id.endsWith('-base')?0:+p.id.match(/\d+$/)?.[0]||Infinity
 plans.sort((a,b)=>order(a)-order(b)||a.id.localeCompare(b.id))
 const assigned=new Set(plans.map(number).filter(Boolean)),index=new Map()
 let auto=1
 for(const p of plans){
  const explicit=number(p)
  while(assigned.has(auto))auto++
  index.set(p.id,explicit||auto)
  if(!explicit)assigned.add(auto++)
 }
 plans.sort((a,b)=>index.get(a.id)-index.get(b.id))
 const groups=new Map(plans.map(p=>[p.id,[]]))
 for(const rel of v.releases)groups.get(rel.planId||v.course+'-base')?.push(rel)
 return plans.map(p=>{
  const active=v.planId===p.id,d=p.body,doc=F.fromDraft(d,active?v.unitOrigin:null)
  const releases=groups.get(p.id),here=releases.filter(q=>q.classId===v.classId)
  const ordinal=index.get(p.id),n=number(p)||ordinal
  return {id:p.id,d,doc,active,here,releases,ordinal,n}
 })
}
function tile(v,item){
 const {d,doc,id,active,releases,here,n,ordinal}=item
 const method=F.methods[doc.method],kind=here.length?'published':'draft'
 const title=d.lesson.replace(/^第\s*\d+\s*次课\s*[·、.｜\-：:]?\s*/,'')||d.lesson||'未命名课次'
 const codes=doc.steps.map(x=>x.code),max=5,filled=doc.steps.filter(F.hasContent).length
 const search=[d.lesson,d.task,method,...doc.steps.map(F.label)].join(' ')
 const info=[method,d.minutes+' 分钟',doc.steps.length+' 个环节'].join(' · ')
 const call=active?'继续备课':'打开任务'
 const action=attrs(btn(call,'lfOpen',{id},'lf-open'),'aria-label="'+E(call+' · '+d.lesson)+'"').replace('</button>',ic('next')+'</button>')
 const badge=here.length?(v.klass?.name||here.at(-1).className||'本班')+' · 已发布':releases.length?'其他班已发布':'草稿'
 return '<article class="tn-task lf-card'+(active?' lf-current':'')+'" data-kind="'+kind+'" data-tn-match="'+E(search)+'">'+
  cover((n||ordinal)-1,n,/微电影|短剧|影视|摄影|视听/.test(v.draft.name))+
  '<div class="lf-tilecopy"><div class="lf-lesson-no"><span>第 '+n+' 次课</span><small class="lf-flag '+kind+'" title="'+E(badge)+'">'+E(badge)+'</small></div>'+
  '<h3 title="'+E(d.lesson)+'">'+E(title)+'</h3><p>'+E(info)+'</p><div class="lf-tags">'+codes.slice(0,max).map(t=>'<span>'+E(t)+'</span>').join('')+
  (codes.length>max?'<span>+'+(codes.length-max)+'</span>':'')+'</div></div><footer>'+
  (releases.length?btn('版本 · '+releases.length,'lfVersions',{id},'text','time'):active?btn('预览发布','preview',{},'text','send'):'<span>'+ic('edit')+(filled?'已填 '+filled+'/'+doc.steps.length:'待备课')+'</span>')+
  action+'</footer></article>'
}
function board(v,{section,filterBox,emptySearch}){
 const entries=tiles(v),published=entries.filter(q=>q.here.length).length
 const filters=[['','全部任务',entries.length],['draft','本班未发布',entries.length-published],['published','本班已发布',published]]
 return section('教学任务',go('课程设计','design','','layers')+btn('管理课次','plans',{},'','list2')+btn('新建任务','tnLesson',{},'primary','plus'),
  '<div class="lf-board" data-tn-scope><div class="tn-filterbar"><div class="tn-filterset">'+filters.map(([kind,text,n])=>
   attrs(btn(text+' '+n,'tnStatus',{kind},'tn-filter'),'data-tn-status="'+kind+'" aria-pressed="'+!kind+'"')).join('')+
  '</div>'+filterBox('搜索课次、环节或教学法','lesson')+'</div><div class="lf-cards">'+entries.map(t=>tile(v,t)).join('')+'</div>'+
  emptySearch+'</div><div class="tn-links">'+btn('全部发布记录','releaseHistory',{},'text','time')+go('评价与复盘','grade','text')+'</div>')
}
H.lfOpen=({id})=>{
 if(!K.teacher()||!K.discard())return
 if(id===K.view.planId)return K.jump('prep',true)
 if(K.view.plans.some(q=>q.id===id))return K.send('switchLesson',{id},'prep','已打开课次')
}
H.lfVersions=({id})=>{
 const item=tiles(K.view).find(q=>q.id===id)
 if(!item)return
 show('发布版本 · '+item.d.lesson,sub('同一课次的各班版本。打开备课只会编辑当前草稿。')+
  item.releases.slice().reverse().map(r=>row(r.className+' · V'+r.n,day(r.time),btn('查看版本','snapshot',{id:r.id},'text')+btn('追加教学班','releaseExtra',{releaseId:r.id},'soft'))).join(''))
}
H.tnLesson=()=>show('新建教学任务',form('newLesson',input('title','课次名称')+
 K.grid(select('method','初始教学方法',methods,'boppps'),input('minutes','课次时长（分钟）',90,'number').replace('type="number"','type="number" min="1" max="2000"'))+
 check('copy','沿用当前课次的流程、时长与任务，不复制私密备注')+
 sub('一次课对应一个教学任务。创建后先编排流程，再逐个环节备课。'),'创建并备课',K.prepTrial?{to:'prep',grouped:false,rounds:1}:{to:'prep'}))

// Only a single hidden field belongs to the recovery / conflict protocol.
// The visible editors in both views manipulate the same ordered document.
let state
const scope=v=>JSON.stringify([K.ctx.runId,K.user,v.course,v.classId,v.planId])
const field=(x,k,desc,type='text')=>'<input data-lf-id="'+E(x.id)+'" data-lf-key="'+k+'" type="'+type+
 '" aria-label="'+E(desc)+'" value="'+E(x[k])+'" '+(type==='number'?'min="0" max="2000" step="1"':'maxlength="'+(k==='title'?96:16)+'"')+'>'
const long=(x,k,label,rows=3,hint='')=>'<label><span>'+label+'</span><textarea data-lf-id="'+E(x.id)+'" data-lf-key="'+k+
 '" maxlength="'+F.fields[k]+'" rows="'+rows+'" placeholder="'+E(hint)+'">'+E(x[k])+'</textarea></label>'
function tabs(doc,id){
 const tab=(q,label,title)=>attrs(btn(label,'lfTab',{id:q},'lf-tab',q?'':'lfFlow'),
  'role="tab" aria-controls="'+(q?'lf-stage':'lf-overview')+'" aria-selected="'+(q===id)+'" tabindex="'+(q===id?0:-1)+'" title="'+E(title)+'"')
 return tab('','教学流程','设置全课的教学方法、时间和环节')+doc.steps.map(x=>tab(x.id,x.code||'待命名',x.title+' · '+x.minutes+' 分钟')).join('')
}
function sideList(v,doc,id){
 const {subhead,tool}=K.desktop
 return subhead('教学流程',doc.steps.length+' 个环节',tool('缩略图与紧凑列表切换','dcCompact','list2'))+
  doc.steps.map((x,i)=>attrs(btn(F.label(x),'lfTab',{id:x.id},'dc-step lf-side-step'),'aria-pressed="'+(id===x.id)+'"')
   .replace(/<span>.*<\/span>/s,()=>'<span>'+num(i+1)+'</span><i>'+(v.draft.scenario!=='custom'&&i<2?film(!!i):ic('lfFrame'))+
    '</i><b>'+E(x.title)+'<small>'+E(x.code)+' · '+E(x.minutes)+' 分钟</small></b>')).join('')+
  btn('编排教学流程','lfTab',{id:''},'soft','lfFlow')
}
function flowRows(doc){
 return doc.steps.map((x,i)=>{
  const p={id:x.id},a='第 '+(i+1)+' 个环节的'
  return '<div class="lf-row" data-lf-row="'+E(x.id)+'"><span class="lf-handle" draggable="true" title="拖动调整顺序">'+ic('lfDrag')+
   '<small>'+num(i+1)+'</small></span>'+field(x,'code',a+'标签')+field(x,'title',a+'名称')+
   '<div class="lf-min">'+field(x,'minutes',a+'分钟数','number')+'<small>分</small></div><div class="lf-moves">'+
   button('上移'+x.code,'lfChange',{...p,op:'up'},'lfUp','lf-icon',!i)+
   button('下移'+x.code,'lfChange',{...p,op:'down'},'lfDown','lf-icon',i===doc.steps.length-1)+
   button('更多操作 · '+x.code,'lfMore',p,'lfMore')+'</div>'+
   attrs(btn('备课','lfTab',p,'lf-enter'),'aria-label="进入'+E(x.code)+'环节备课"').replace('</button>',ic('next')+'</button>')+'</div>'
 }).join('')
}
function methodTools(doc){
 return '<div class="lf-method"><label><span>教学方法</span><select id="lf-method">'+opts(methods,doc.method)+'</select></label>'+
  '<div id="lf-bop"'+(doc.method!=='boppps'?' hidden':'')+'><label><span>开场设置</span><select id="lf-group">'+
  opts([['yes','合并为 BOP1'],['no','分成 B、O、P1']],doc.method!=='boppps'||doc.grouped?'yes':'no')+'</select></label>'+
  '<label><span>参与式学习</span><select id="lf-rounds">'+opts(Array.from({length:6},(_,i)=>[i+1,i+1+' 轮实践']),doc.method==='boppps'?doc.rounds:2)+'</select></label></div>'+
  btn('AI 推荐流程','lfRecommend',{},'soft','ai')+'</div>'+
  '<div class="lf-choice" role="status" hidden>新设置预览并采纳后生效。'+
  btn('只更改教学方法','lfMethodOnly',{},'text')+btn('恢复原设置','lfResetMethod',{},'text')+'</div>'
}
const flowHead=()=>'<header class="lf-flow-head"><h2>教学环节</h2><span id="lf-summary" role="status"></span>'+
 btn('配平时长','lfBalance',{},'text','lfBalance')+button('撤销上次编排','lfUndo',{},'lfUndo','lf-icon',true)+'</header>'
function overview(v,module,doc){
 const d=v.draft
 return '<div id="lf-overview" role="tabpanel" aria-label="教学流程">'+
  '<div class="lf-main-fields">'+input('lesson','课次名称',d.lesson)+module+
  input('minutes','课次时长（分钟）',d.minutes,'number').replace('type="number"','type="number" min="1" max="2000"')+'</div>'+
  '<div id="lf-methods">'+methodTools(doc)+'</div>'+flowHead()+
  '<div class="lf-table"><div class="lf-cols" aria-hidden="true"><span></span><span>标签</span><span>环节名称</span><span>时长</span><span>顺序与操作</span><span></span></div>'+
  '<div id="lf-rows">'+flowRows(doc)+'</div>'+btn('添加环节','lfChange',{op:'add'},'lf-add','plus')+'</div>'+
  '<header class="lf-flow-head"><h2>本课任务</h2></header>'+
  area('task','实践任务 · 开放活动后可见',d.task,1600,false,3)+area('prompt','观察问题',d.prompt,1600,false,2)+
  K.standardFields.goalForm('课程目标 · 同步课程标准',d.goal,false,true)+
  '<details class="lf-settings"><summary>课件、参考答案与教师备注</summary>'+
  select('scenario','课件类型',[['book','示例 · 书店对话'],['custom','自定义 · 文字与揭示点']],d.scenario||'book')+
  area('markers','可自由揭示的内容 · 每行一项',(d.markers||M.points).join('\n'),650)+
  area('answer','参考答案 · 教师主动开放',d.answer,1600,false,2)+area('memo','教师私密备注',d.memo,1600,false,2)+'</details>'+
  '<details class="lf-settings"><summary>活动权限与提交设置</summary>'+
  select('helper','AI 辅助上限',[['0','L0 关闭'],['1','L1 观察'],['2','L2 比较'],['3','L3 方法'],['4','L4 讲解'],['5','L5 拓展']],d.helper)+
  select('team','小组提交规则',[['lead','指定成员提交'],['all','全员确认同一版本后由指定人提交']],d.team)+
  select('verify','独立验证时机',[['flex','学生选择当堂或课后'],['now','当堂完成'],['later','课后完成']],d.verify)+'</details>'+
  '<div class="lf-tail">'+btn('进入首个环节','lfFirst',{},'primary','next')+'</div></div>'
}
function resources(v,x){
 return x.resources.map(id=>{
  const r=v.resources.find(a=>a.id===id)
  return row(r?.title||'已移除的资料',available(r)?K.agent?.citation(r,x)||'仅本环节备课引用':'当前不可用',
   (available(r)?btn('查看','lfRead',{id},'text'):'')+btn('移除','lfUnlink',{id},'text'),'clip')
 }).join('')
}
function stage(s){
 const x=stepOf(s),list=s.doc.steps,i=list.indexOf(x),prev=list[i-1],next=list[i+1]
 const kinds=F.kinds.includes(x.kind)?F.kinds:[...F.kinds,x.kind]
 return '<div class="lf-flow-head"><h2>环节 '+num(i+1)+' / '+num(list.length)+'</h2>'+tag(F.methods[s.doc.method])+
  btn('编排流程','lfTab',{id:''},'text','lfFlow')+button('撤销上次编排','lfUndo',{},'lfUndo','lf-icon',!s.undo.length)+button('更多操作 · '+x.code,'lfMore',{id:x.id},'lfMore')+'</div>'+
  '<div class="lf-stage-meta"><label><span>标签</span>'+field(x,'code','环节标签')+'</label><label><span>环节名称</span>'+field(x,'title','环节名称')+
  '</label><label><span>时长（分钟）</span>'+field(x,'minutes','环节分钟数','number')+'</label>'+
  '<label><span>活动类型</span><select data-lf-id="'+E(x.id)+'" data-lf-key="kind">'+opts(kinds,x.kind)+'</select></label></div>'+
  '<div class="lf-private">'+ic('edit')+'备课内容仅教师可见</div><div class="lf-pair">'+
  long(x,'teacher','教师活动',4,'怎样组织、讲解和指导？')+long(x,'student','学生活动',4,'学生在这个环节做什么？')+
  long(x,'outcome','阶段成果',2,'学生需要交付什么？')+long(x,'feedback','评价与反馈',2,'用什么证据调整教学？')+'</div>'+
  long(x,'why','设计意图',2,'如何衔接目标和下一环节？')+
  '<section class="lf-refs"><header class="lf-flow-head"><h2>环节资料</h2>'+btn('引用资料','lfMaterials',{},'soft','clip')+'</header>'+
  (resources(K.view,x)||sub('可从本课程已授权的资源中选择。引用不会自动向学生发放。'))+'</section>'+
  '<div class="lf-public">'+long(x,'display','课堂公开提示（选填）',2,'发布后随本环节显示在学生课堂与公共大屏上。')+'</div>'+
  '<div class="lf-tail">'+btn(prev?'上一环节 · '+prev.code:'教学流程','lfTab',{id:prev?.id||''},'','lfPrevious')+
  btn(next?'下一环节 · '+next.code:'回到教学流程','lfTab',{id:next?.id||''},'primary','next')+'</div>'
}
function assistant(){
 return '<div class="dc-assist lf-assist">'+form('lfAsk',
  '<label>'+ic('ai')+'<input id="lf-question" aria-label="备课要求" maxlength="180" placeholder="描述本次课，如用 BOPPPS 安排 3 轮实践…"></label>'+
  '<div class="dc-commands">'+btn('融合备课','fusion',{},'','layers')+btn('引用资料','lfSource',{},'dc-plain','clip')+
  '<small id="lf-model">本机推荐</small><button class="primary dc-icon" type="submit" title="预览推荐" aria-label="预览推荐">'+ic('sendUp')+'</button></div>')+'</div>'
}
function page(v,module,sources){
 const d=v.draft,doc=F.fromDraft(d,v.unitOrigin),D=K.desktop,wide=D?.enabled(v.user)
 const bar='<div class="lf-tabbar"><div id="lf-tabs" role="tablist" aria-label="教学环节">'+tabs(doc,'')+'</div>'+
  button('添加环节','lfChange',{op:'add'},'plus')+'</div>'
 const content='<div class="lf-heading"><h1 id="lf-name">'+E(d.lesson)+'</h1><span class="dc-state"></span></div>'+
  (K.designPrep?.(v)||'')+form('draft','<label hidden><span>教学流程与环节内容</span><textarea hidden name="lessonFlow" id="lf-raw">'+E(JSON.stringify(doc))+'</textarea></label>'+
  overview(v,module,doc)+'<div id="lf-stage" role="tabpanel" aria-label="环节备课" hidden></div>','',{planId:v.planId},'draft lf-draft')
 const assist=assistant()
 if(!wide)return '<div class="lf-mobile-bar">'+go('教学任务','tasks','text','lfPrevious')+btn('保存草稿','lfSave',{},'soft','save2')+
  btn('预览发布','preview',{},'primary','send')+'</div>'+bar+content+'<details id="lf-mobile-sources"><summary>素材与目标</summary>'+sources+'</details>'+assist
 const panel=D.panels(['教学流程','素材与目标','记录'])+
  D.side('<div id="lf-side">'+sideList(v,doc,'')+'</div>')+D.side('<h2>素材与目标</h2>'+sources)+
  D.side('<h2>课次草稿与记录</h2>'+row('当前课次',d.lesson,btn('管理','plans'))+
   v.releases.filter(r=>r.classId===v.classId&&(r.planId||v.course+'-base')===v.planId).reverse().map(r=>row('已发布 V'+r.n,day(r.time),btn('查看版本','snapshot',{id:r.id},'text'))).join('')+K.standardCheck(v))+
  D.footer(go('教学任务','tasks','','layers')+btn('发布记录','releaseHistory',{},'','time'))
 return {tabs:bar,center:content,panel,assist}
}

function totalOf(s){
 const n=+s.form.elements.minutes.value
 if(!Number.isInteger(n)||n<1||n>2000)throw Error('请先设置 1 至 2000 分钟的课次时长。')
 return n
}
function counts(s){
 const a=$('#lf-summary'),n=F.minutesUsed(s.doc),total=+s.form.elements.minutes.value
 a.textContent=s.doc.steps.length+' 个 · '+n+' / '+(total||'—')+' 分钟'+(total>0&&n!==total?' · '+(n>total?'超出 ':'剩余 ')+Math.abs(n-total)+' 分钟':'')
 a.classList.toggle('lf-over',n>total)
 $('[data-a="lfUndo"]').disabled=!s.undo.length
 $('#lf-name').textContent=s.form.elements.lesson.value||'未命名课次'
}
function mark(s){
 s.raw.value=JSON.stringify(s.doc)
 K.edits.update(s.raw)
 K.desktop?.progress()
}
function nav(s,scroll=false){
 const host=$('#lf-tabs')
 host.innerHTML=tabs(s.doc,s.active)
 if(scroll)host.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
 const side=$('#lf-side')
 if(side){
  side.innerHTML=sideList(K.view,s.doc,s.active)
  if(scroll&&s.active)side.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
 }
 counts(s)
}
function paint(s,{scroll=false,method=false}={}){
 if(s.active&&!stepOf(s))s.active=''
 const active=stepOf(s),body=$('#lf-stage')
 $('#lf-overview').hidden=!!active
 body.hidden=!active
 body.innerHTML=active?stage(s):''
 if(method)$('#lf-methods').innerHTML=methodTools(s.doc)
 $('#lf-rows').innerHTML=active?'':flowRows(s.doc)
 $('#lf-question').placeholder=active?'给「'+active.code+'」提要求，预览本环节建议…':'描述本次课，如用 BOPPPS 安排 3 轮实践…'
 nav(s,scroll)
 if(scroll){
  if(K.desktop?.enabled(K.user))$('main').scrollTop=0
  else $('.lf-tabbar').scrollIntoView({block:'start'})
 }
}
function settings(s){
 const method=$('#lf-method').value,bop=method==='boppps'
 $('#lf-bop').hidden=!bop
 const grouped=bop&&$('#lf-group').value==='yes',rounds=bop?+$('#lf-rounds').value:1
 $('[data-a="lfMethodOnly"]').hidden=method===s.doc.method
 $('.lf-choice').hidden=method===s.doc.method&&(!bop||grouped===s.doc.grouped&&rounds===s.doc.rounds)
 return {method,grouped,rounds}
}
function replaceDoc(s,doc,id=s.active,scroll=false){
 s.undo.push({doc:s.doc,id:s.active})
 if(s.undo.length>16)s.undo.shift()
 s.doc=doc;s.active=id
 mark(s);paint(s,{method:true,scroll})
}
function validate(saving=false){
 const s=state
 if(!s||s.raw!==$('#lf-raw'))return false
 try{
  totalOf(s);F.parse(s.doc)
  if(saving&&!$('.lf-choice').hidden){
   s.active='';paint(s,{scroll:true})
   $('#lf-method').focus()
   fail('教学方法的设置尚未应用。请先预览推荐、只更改教学方法或恢复原设置。')
   return false
  }
  return true
 }catch(e){
  const index=Number(e.message.match(/第 (\d+) 个环节/)?.[1])-1
  s.active='';paint(s)
  const what=e.message.includes('标签')?'code':e.message.includes('名称')?'title':'minutes'
  const target=s.doc.steps[index]?document.querySelectorAll('#lf-rows .lf-row')[index]?.querySelector('[data-lf-key="'+what+'"]'):s.form.elements.minutes
  target?.focus();fail(e.message)
  return false
 }
}
function drag(s){
 const rows=$('#lf-rows')
 let item
 const clear=()=>{for(const el of rows.children)el.classList.remove('lf-drop')}
 rows.ondragstart=e=>{
  if(!e.target.closest('.lf-handle'))return
  item=e.target.closest('[data-lf-row]').dataset.lfRow
  e.dataTransfer.setData('text/plain',item);e.dataTransfer.effectAllowed='move'
 }
 rows.ondragover=e=>{
  const row=e.target.closest('[data-lf-row]')
  if(!item||!row)return
  e.preventDefault();clear();row.classList.add('lf-drop')
 }
 rows.ondrop=e=>{
  const target=e.target.closest('[data-lf-row]')?.dataset.lfRow
  if(!item||!target)return
  e.preventDefault();clear()
  const next=copy(s.doc),a=next.steps,i=a.findIndex(x=>x.id===item),j=a.findIndex(x=>x.id===target)
  item=''
  if(i===j||i<0||j<0)return
  a.splice(j,0,a.splice(i,1)[0]);replaceDoc(s,next)
 }
 rows.ondragend=()=>{item='';clear()}
}
function restore(){
 const raw=$('#lf-raw'),old=state
 old?.stop?.()
 state=null
 if(K.page!=='prep'||!raw)return
 let doc
 try{doc=JSON.parse(raw.value)}catch{fail('无法恢复课次流程，请核对本窗口输入。');return}
 const key=scope(K.view),same=old?.key===key&&(old.raw.baseValue===raw.baseValue||old.raw.value===raw.value)
 const s=state={key,form:raw.form,raw,doc,active:same?old.active:'',undo:same&&old.raw.value===raw.value?old.undo:[]}
 if(same&&old.question)$('#lf-question').value=old.question
 const previous=K.dispose
 K.dispose=()=>{s.stop?.();s.question=$('#lf-question')?.value||'';previous?.()}
 s.form.addEventListener('invalid',e=>{
  if(e.target.closest('#lf-overview')?.hidden){s.active='';paint(s)}
  e.target.closest('details')?.setAttribute('open','')
 },true)
 s.form.addEventListener('input',e=>{
  const el=e.target,key=el.dataset.lfKey
  if(el.name==='minutes'||el.name==='lesson')counts(s)
  if(!key)return
  const x=s.doc.steps.find(q=>q.id===el.dataset.lfId)
  if(!x)return
  x[key]=key==='minutes'&&el.value!==''?+el.value:el.value
  if(s.undo.length)s.undo.at(-1).edited=true
  mark(s)
  if(['minutes','code','title'].includes(key))nav(s)
 })
 s.form.addEventListener('change',e=>{if(e.target.closest('#lf-methods'))settings(s)})
 $('#lf-tabs').onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return
  e.preventDefault()
  const ids=['',...s.doc.steps.map(x=>x.id)],i=ids.indexOf(s.active)
  s.active=ids[e.key==='Home'?0:e.key==='End'?ids.length-1:(i+ids.length+(e.key==='ArrowRight'?1:-1))%ids.length]
  paint(s,{scroll:true});$('#lf-tabs [aria-selected=true]').focus({preventScroll:true})
 }
 drag(s);paint(s)
 // The mobile shell has no desktop mount hook. Its save badge still follows
 // the same per-tab recovery and conflict state.
 if(!K.desktop.enabled(K.user)){
  K.desktop.progress()
  s.form.oninput=()=>queueMicrotask(K.desktop.progress)
 }
 if(K.agent?.enabled())$('#lf-model').textContent='本机教学模板'
 else C.available().then(on=>{if(state===s&&s.raw.isConnected)$('#lf-model').textContent=on?'本机模型':'本机模板'})
}
H.lfSave=()=>state.form.requestSubmit()
H.lfTab=({id})=>{state.active=id;paint(state,{scroll:true})}
H.lfFirst=()=>H.lfTab({id:state.doc.steps[0].id})
H.lfResetMethod=()=>{$('#lf-methods').innerHTML=methodTools(state.doc)}
H.lfMethodOnly=()=>{
 const s=state,doc=copy(s.doc)
 doc.method=$('#lf-method').value
 doc.grouped=doc.method==='boppps'&&doc.steps.some(x=>x.code==='BOP1')
 doc.rounds=doc.method==='boppps'?Math.max(1,Math.min(6,doc.steps.filter(x=>/^P2(?:-\d+)?$/i.test(x.code)).length)):1
 replaceDoc(s,doc);note('已更改教学方法，保留原有环节和内容')
}
H.lfBalance=()=>{
 const s=state,doc=F.balance(s.doc,totalOf(s))
 if(JSON.stringify(s.doc)===JSON.stringify(doc))return note('已与课次总时长一致')
 replaceDoc(s,doc);note('已按当前比例分配课次时间')
}
H.lfUndo=()=>{
 const s=state,prior=s.undo.at(-1)
 if(!prior)return
 if(prior.edited&&!confirm('这次编排后还有环节修改。确定一起撤销吗？'))return
 s.undo.pop();s.doc=prior.doc;s.active=prior.id
 mark(s);paint(s,{method:true});note('已撤销上次编排')
}
H.lfMore=({id})=>{
 const s=state,x=s.doc.steps.find(q=>q.id===id)
 if(!x)return
 const act=(op,title,icon)=>btn(title,'lfChange',{id,op},op==='remove'?'lf-remove':'',icon)
 const i=s.doc.steps.indexOf(x)
 show(F.label(x),'<div class="lf-menu">'+(i?act('up','上移环节','lfUp'):'')+(i<s.doc.steps.length-1?act('down','下移环节','lfDown'):'')+act('add','在下方插入环节','plus')+act('split','拆成两个环节，平分时长','lfSplit')+
 act('copy','复制到下一环节','lfCopy')+act('remove','删除这个环节','sfTrash')+'</div>'+
 sub('拆分时原内容留在前一环节。复制时请重新核对公开提示。'))
}
H.lfChange=({id,op})=>{
 const s=state,key=id||s.active||s.doc.steps.at(-1).id,i=s.doc.steps.findIndex(q=>q.id===key)
 if(i<0)return
 if(op==='remove'&&!confirm('确定删除环节「'+F.label(s.doc.steps[i])+'」及其备课内容吗？'))return
 const next=F.change(s.doc,key,op)
 if($('#modal').open)$('#modal').close()
 const inserted=next.steps.find(x=>!s.doc.steps.some(y=>y.id===x.id))
 const active=s.active?(inserted?.id||(op==='remove'?next.steps[Math.min(i,next.steps.length-1)].id:s.active)):''
 replaceDoc(s,next,active)
 if(inserted){
  const field=document.querySelector((active?'#lf-stage':'#lf-rows')+' [data-lf-id="'+inserted.id+'"][data-lf-key="title"]')
  field?.focus();field?.select()
 }
}
H.lfSource=()=>{
 if(state.active)return H.lfMaterials()
 if($('#lf-mobile-sources')){
  const box=$('#lf-mobile-sources');box.open=true;box.scrollIntoView({block:'start'});return
 }
 K.desktop.reveal(1)
}
H.lfRead=({id})=>{
 const x=K.page==='live'?K.view.teachingStage:state&&stepOf(state)
 const r=K.view.resources.find(f=>f.id===id)
 if(!K.teacher()||!x?.resources.includes(id)||!available(r))return fail('此环节的资料已不可用。')
 if(r.agent&&K.agent)return K.agent.reader(r,x.references?.find(q=>q.id===r.id))
 const url=CourseLibrary.safeURL(r.source)
 show(r.title,tag('仅教师查看')+(r.sample?sub('示例资料，仅含说明和示意。'):'')+
  para(r.content||'暂无文字说明')+sub(r.source||'')+(url?K.link('打开来源',url):''))
}
H.lfMaterials=()=>{
 const s=state,x=stepOf(s)
 if(!x)return
 const files=K.view.resources.filter(f=>available(f)||x.resources.includes(f.id))
 s.picking={id:x.id,ids:files.map(f=>f.id)}
 show('引用环节资料 · '+x.code,sub('只供本环节备课和教师授课参考。向学生发放时请另行选择课次资源并核对授权。')+
  (files.length?form('lfPick','<div data-tn-scope><label><input type="search" aria-label="搜索环节资料" placeholder="搜索资料标题或来源" data-tn-filter="step" maxlength="80"></label>'+
   files.map((f,i)=>'<div data-tn-match="'+E([f.title,f.source,f.format].join(' '))+'">'+check('ref'+i,f.title+(!available(f)?'（已失效）':''),x.resources.includes(f.id))+'</div>').join('')+
   '<p data-tn-empty hidden>没有找到匹配资料。</p></div>','确认引用'):
  sub('还没有可用资料。请先保存备课，再到资源中心整理入库。')))
}
function linkFiles(ids){
 const s=state,next=copy(s.doc),x=next.steps.find(q=>q.id===s.active)
 if(!x)return
 if(ids.length>20)return fail('一个环节最多引用 20 份资料。')
 x.resources=ids;replaceDoc(s,next)
 if($('#modal').open)$('#modal').close()
}
H.lfPick=p=>{
 if(state.picking?.id!==state.active)return fail('环节已变化，请重新选择。')
 linkFiles(state.picking.ids.filter((id,i)=>p['ref'+i]))
}
H.lfUnlink=({id})=>linkFiles(stepOf(state).resources.filter(q=>q!==id))

// The teacher picks the teaching method. Optional local inference can refine
// the proposed titles, activities and times, never the audience or permissions.
function prepare(s){
 const fields=s.form.elements,focus=$('#lf-question').value.trim()
 const request={...settings(s),minutes:totalOf(s),lesson:fields.lesson.value,task:fields.task.value,focus,
  goal:K.view.unitOrigin?.goal||fields.goal.value}
 const x=stepOf(s)
 if(x){
  const base=F.make(s.doc.method,request)
  const ref=base.steps.find(a=>a.code===x.code)
  const single=ref||{...x,teacher:'围绕「'+x.title+'」说明要求，示范关键步骤，再请学生操作。',
   student:'独立试做，说明做法并记录问题。',outcome:'一份过程记录与一次独立尝试。',feedback:'对照目标核查证据，给出下一步建议。'}
  const item={...single,code:x.code,id:x.id,title:x.title,minutes:x.minutes,kind:x.kind,
   why:focus||x.why||single.why,display:x.display,resources:x.resources}
  return {request:{...request,minutes:x.minutes},doc:{...s.doc,steps:[item]},id:x.id}
 }
 if(/BOPPPS|BOP1|P2-/i.test(focus))request.method='boppps'
 else if(/问题式|问题导向/.test(focus))request.method='problem'
 else if(/项目式|项目导向/.test(focus)||(/PBL|PLB/i.test(focus)&&request.method!=='problem'))request.method='project'
 else if(/案例教学|案例式/.test(focus))request.method='case'
 else if(/任务驱动/.test(focus))request.method='task'
 if(request.method==='boppps'){
  if($('#lf-method').value!=='boppps'){request.grouped=true;request.rounds=2}
  if(/分开|拆开|拆分开场|独立前测/.test(focus))request.grouped=false
  else if(/BOP1|合并开场/i.test(focus))request.grouped=true
  const rounds=focus.match(/([1-6一二两三四五六])\s*(?:轮|次练习|次实践|段实践)/)?.[1]
  if(rounds)request.rounds=+rounds||'〇一二三四五六'.indexOf(rounds.replace('两','二'))
 }
 return {request,doc:F.make(request.method,request),id:''}
}
function comparison(s,plan,keep){
 if(plan.id){
  const result=copy(s.doc),x=result.steps.find(a=>a.id===plan.id),q=plan.doc.steps[0]
  for(const key of ['teacher','student','why','outcome','feedback'])if(!keep||!x[key])x[key]=q[key]
  return {result,matched:F.hasContent(stepOf(s))?1:0,removed:[],items:[x]}
 }
 const info=F.compare(s.doc,plan.doc)
 const result=keep?info.result:plan.doc
 return {...info,result,items:result.steps}
}
function previewHTML(s,plan,keep){
 const c=comparison(s,plan,keep)
 const lost=keep?c.removed:plan.id?[]:s.doc.steps.filter(F.hasContent)
 return '<div class="lf-proposal"><h3>'+E(plan.id?'只调整当前环节':F.methods[plan.doc.method])+' · '+F.minutesUsed({steps:c.items})+' 分钟</h3>'+
 (keep&&c.matched?sub('已保留 '+c.matched+' 个环节中填写过的活动和资料。'):'')+
 (lost.length?para('应用后会移除下列环节原有的内容或资料。确认前请核对。\n'+lost.map(F.label).join('、'),'warn'):'')+
 c.items.map(x=>'<details><summary><strong>'+E(x.code)+'</strong><b>'+E(x.title)+'</b><small>'+E(x.minutes)+' 分钟</small></summary>'+
  row('教师活动',x.teacher)+row('学生活动',x.student)+row('阶段成果',x.outcome)+row('评价与反馈',x.feedback)+
  (x.why?row('设计意图',x.why):'')+(x.display?row('课堂公开提示',x.display):'')+
  (x.resources.length?sub('保留 '+x.resources.length+' 份环节资料。'):'')+'</details>').join('')+'</div>'
}
function propose(s,plan,source){
 s.proposal=plan
 const prior=plan.id?F.hasContent(stepOf(s)):s.doc.steps.some(F.hasContent)
 const changed=plan.id&&['teacher','student','outcome','feedback','why'].every(k=>stepOf(s)[k])
 const keep=!changed
 show(plan.id?'环节建议 · '+stepOf(s).code:'推荐教学流程',tag(source)+
  sub('展开环节查看具体内容。应用后仍需保存草稿，已发布版本不变。')+
  form('lfAdopt',(prior?check('keep',plan.id?'只补空白，保留本环节已有内容':'保留匹配环节的内容和资料，按建议重新分配时长',keep):'')+
  '<div id="lf-preview">'+previewHTML(s,plan,keep)+'</div>',plan.id?'应用到本环节':'采用这组标签',{keep},'lf-adopt')+
  btn('暂不处理','close',{},'text'))
 const control=$('.lf-adopt [name="keep"]')
 if(control)control.onchange=()=>{$('#lf-preview').innerHTML=previewHTML(s,plan,control.checked)}
}
async function recommend(){
 const s=state,modal=$('#modal')
 if(!s||!validate())return
 const plan=prepare(s)
 s.stop?.()
 const controller=new AbortController(),{signal}=controller
 let model,timer
 const stop=()=>{
  clearTimeout(timer);modal.removeEventListener('close',stop)
  if(!signal.aborted)controller.abort()
  model?.destroy?.()
  if(s.stop===stop)s.stop=null
 }
 s.stop=stop
 show('准备教学建议','<div id="lf-wait">'+para('正在检查本机中文模型。不会下载模型或外发资料。')+btn('取消','close')+'</div>')
 modal.addEventListener('close',stop,{once:true})
 const current=()=>state===s&&s.stop===stop&&modal.open&&$('#lf-wait')&&s.raw.isConnected
 const finish=source=>{
  if(!current())return stop()
  stop();propose(s,plan,source)
 }
 timer=setTimeout(()=>finish('本机模板 · 模型超时'),18000)
 try{
  if(!await C.available())return finish('本机模板 · 未调用 AI 模型')
  if(!current())return stop()
  $('#lf-wait p').textContent='本机模型正在根据教学方法编排活动…'
  model=await globalThis.LanguageModel.create({...C.config,signal})
  if(!current())return stop()
  const answer=await model.prompt(F.prompt(plan.doc,plan.request),{signal})
  if(!current())return stop()
  plan.doc=F.modelResult(plan.doc,answer)
  finish('本机 AI 模型 · 教师确认后应用')
 }catch{if(!signal.aborted)finish('本机模板 · 模型未返回可用建议')}
}
H.lfAsk=H.lfRecommend=recommend
H.lfAdopt=({keep})=>{
 const s=state,plan=s?.proposal
 if(!plan||plan.id!==s.active)return fail('课次已变化，请重新预览。')
 const {result,removed}=comparison(s,plan,keep)
 if((keep?removed.length:plan.id?F.hasContent(stepOf(s)):s.doc.steps.some(F.hasContent))&&
  !confirm('已核对预览，确定替换本次涉及的环节内容吗？保存前可以撤销。'))return
 s.proposal=null
 $('#modal').close()
 if(JSON.stringify(result)===JSON.stringify(s.doc))return note('保留现有内容后，流程没有变化')
 replaceDoc(s,result,s.active,true)
 $('#lf-question').value=''
 note(plan.id?'已更新本环节，请核对后保存':'已更新标签组，请核对后保存')
}
function release(d){
 const doc=d.lessonFlow
 if(!doc)return row('教学环节',d.flow.join(' → '))
 const n=F.minutesUsed(doc)
 return card('课堂流程 · '+n+' 分钟',sub('学生与大屏跟随当前环节。环节备课资料和教师活动说明仅教师可见。')+
  (n!==+d.minutes?para('环节合计与课次时长 '+d.minutes+' 分钟不一致。','warn'):'')+
  doc.steps.map(x=>row(F.label(x)+' · '+x.minutes+' 分钟',x.display?'课堂公开提示　'+x.display:'')).join(''))
}
K.lesson={board,page,restore,validate,release}
})(globalThis.Kickoff,globalThis.LessonFlow,globalThis.CourseFlow)
