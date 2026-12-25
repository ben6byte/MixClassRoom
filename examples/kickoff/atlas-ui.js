'use strict'
;(function(K,A,B,H,C){
const {$,btn,form,esc,handlers,note,day,opts,sub,show}=K
const {named,tool,panels,side,footer}=K.desktop
const {defs,by,targets,list,get,parents,children,copy}=A
Object.assign(paths,{
 atlasNet:'M4 6a2.5 2.5 0 1 0 .01 0M19 2a2.5 2.5 0 1 0 .01 0M19 17a2.5 2.5 0 1 0 .01 0M6.5 8l10-3m-10.4 5 10.8 8.2m2-10.5v9',
 agIndustry:'M3 21V6h4v7l7-5v5l7-5v13H3ZM6 17h2m3 0h2m3 0h2M5 3h.1',
 agJob:'M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1ZM8 7V4h8v3M3 12q9 3 18 0M12 12v4',
 agOccupation:'M20 11a8 8 0 1 1-7-7.9M16 11a4 4 0 1 1-4-4m0 4 8-8m-3 0v3h4',
 agMajor:'M2 9l10-5 10 5-10 5L2 9Zm4 2v6q6 5 12 0v-6m4-2v7',
 agCourse:'m12 2 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 17l9 5 9-5',
 agSkill:'M14 6a5 5 0 0 0-6 6L2.8 17.2a2.8 2.8 0 0 0 4 4L12 16a5 5 0 0 0 6-6l-3 3-4-4 3-3ZM19 2v5m-2.5-2.5h5',
 agKnowledge:paths.book,agQuality:'M15 20v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 4a3.5 3.5 0 0 1 0 7m1 3q5 1 5 6',
 agValue:'M12 21S2 15 2 8.2C2 3 8 1 12 6c4-5 10-3 10 2.2C22 15 12 21 12 21ZM7 12h3l1-3 2 6 1-3h3',
 agQuestion:'M21 11a9 9 0 0 1-9 9c-1 0-2-.1-3-.5L3 21l1.5-6A9 9 0 1 1 21 11ZM9.5 8a2.5 2.5 0 1 1 4 2.5q-1.5.8-1.5 2.5m0 3h.1',
 agNetwork:'M3 4h6v6H3zM15 4h6v6h-6zM9 15h6v6H9zM6 10v2h12v-2m-6 2v3',
 agDot:'M12 20a8 8 0 1 1 0-16 8 8 0 0 1 0 16ZM9 12l2 2 4-4',
 agReview:'M3 4h13v16H3zM7 8h5m-5 4h4m-4 4h3m8-3 2 2 3-5',
 agRedo:'M8 7H4m0 0V3m0 4a9 9 0 1 1-1 7',
 agUndo:'M8 5 3 10l5 5M3 10h11a6 6 0 0 1 6 6v3',
 agUp:'m6 15 6-6 6 6',agDown:'m6 9 6 6 6-6',agJump:'M6 18 18 6M8 6h10v10',
 agInfo:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5M12 8h.1'
})
const symbol=k=>'ag'+k[0].toUpperCase()+k.slice(1)
const number=i=>String(i+1).padStart(2,'0')
const data=v=>esc(JSON.stringify(v))
const title=n=>n?.title||'未命名节点'
const ico=k=>'<i class="ag-icon" data-k="'+k+'">'+ic(symbol(k))+'</i>'
const desktop=()=>K.desktop.enabled(K.user)
const newId=()=> 'n'+Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16)).join('')
const formEl=()=>$('#agForm'),hidden=()=>formEl()?.elements.namedItem('graph')
let state,observer,prior=null
const graph=()=>state?.graph
const current=()=>get(graph(),state.id)
const label=()=>by[state?.kind]?.label||'十图框架'
const options=()=>[['','十图框架'],...defs.map(d=>[d.kind,d.label])]
function context(){
 const g=graph(),n=current(),d=K.view.draft
 return {...C.context(d,d.standard),field:'graph',kind:state.kind,id:state.id,label:label(),
  title:label()+(n?' · '+title(n):''),body:JSON.stringify(g),graph:copy(g)}
}
function contextLink(q){
 if(state?.tab==='matrix'&&!state.kind){q.set('matrix','1');return}
 if(!state?.kind||state.cid!==K.view?.course)return
 q.set('map',state.kind)
 if(state.id)q.set('node',state.id)
}
function syncURL(){
 try{history.replaceState(null,'',K.routeURL(K.user,'graph',!!K.ctx.roomId))}catch{}
}
function select(kind='',id='',tab='detail',focus=false){
 if(!state||!formEl())return
 if(kind&&!Object.hasOwn(by,kind))return
 const nodes=list(graph(),kind)
 if(state.kind&&state.id)state.selected[state.kind]=state.id
 state.kind=kind;state.tab=tab
 const next=nodes.find(n=>n.id===id)||nodes.find(n=>n.id===state.selected[kind])||nodes[0]
 state.id=next?.id||''
 if(state.id)state.selected[kind]=state.id
 state.filter=''
 paint(true);syncURL()
 if(focus)$('#agName')?.focus()
}
const home=()=>select('')
function dirty(){return !!hidden()&&hidden().value!==hidden().baseValue}
function mark(){
 const h=hidden();h.value=JSON.stringify(graph());K.edits.update(h)
 refreshStatus()
 K.authorChat?.changed()
}
function remember(){
 const saved={graph:copy(graph()),id:state.id,kind:state.kind,tab:state.tab}
 state.past.push(saved)
 if(state.past.length>30)state.past.shift()
 state.field=null
}
function undo(){
 const row=state.past.pop()
 if(!row)return note('本次编辑还没有可以撤销的操作。')
 state.graph=row.graph;mark()
 select(row.kind,row.id,row.tab)
}
function refreshStatus(){
 const el=$('#agStatus')
 if(!el)return
 const g=graph(),pending=dirty()
 el.textContent=pending?'未保存':g.version?'已保存 · V'+g.version:'参考稿'
 el.classList.toggle('pending',pending)
 const button=$('[data-a="agUndo"]')
 if(button)button.disabled=!state.past.length
 const b=$('[data-a="agSave"] span')
 if(b)b.textContent='保存图谱'
}
function mapButton(k){
 const d=by[k],nodes=list(graph(),k)
 return '<button class="ag-node" type="button" data-box="'+k+'" data-k="'+k+'" data-a="agMap" data-p="'+data({kind:k})+'" title="'+esc(d.hint)+'" aria-label="'+d.label+'">'+
  ico(k)+'<span><b>'+d.label+'</b><small>'+esc(d.tag)+'</small></span><em>'+nodes.length+'</em></button>'
}
function matrix(){
 const g=graph(),b=B.scope(g),all=list(g,'course')
 const cell=(items,hint='待关联')=>items.length?items.map(n=>'<button type="button" class="ag-anchor" data-k="'+n.kind+'" data-a="agMap" data-p="'+data({kind:n.kind,id:n.id})+'" title="打开'+by[n.kind].label+'">'+ico(n.kind)+'<span>'+esc(title(n))+'</span></button>').join(''):'<small class="ag-missing">'+hint+'</small>'
 const columns=[['skill','技能目标'],['knowledge','知识目标'],['quality','素质目标'],['value','思政目标']]
 return '<section class="ag-matrix"><p>本课选用 '+b.course.length+' / '+all.length+' 项课程能力。点击节点可直接编辑，未选用的能力或关联不进入生成建议。</p>'+
  (all.length?all.map((n,index)=>{
   const path=B.trace(g,n,b),f=n.fields,ready=b.course.includes(n)
   return '<article><div class="ag-matrix-title"><small>'+number(index)+'</small>'+cell([n])+
   '<small class="'+(ready?'ag-used':'ag-missing')+'">'+(ready?'本课选用':n.use?'待补依据或行动':'暂不选用')+'</small></div>'+
   '<div class="ag-basis"><div><b>岗位与职业能力</b>'+cell(path.job)+cell(path.occupation)+'</div><div><b>专业分工</b>'+cell(path.major)+(path.major.length?sub(path.major.map(m=>m.fields.role).join('、')):'')+'</div></div>'+
   '<div class="ag-matrix-targets">'+columns.map(([k,l])=>'<div><b>'+l+'</b>'+cell(path[k])+'</div>').join('')+'</div>'+
   '<div class="ag-matrix-notes">'+[['教学模块',[f.module,f.hours&&f.hours+' 学时',f.mode].filter(Boolean).join(' · ')],['独立行动',f.action],['达成判据',f.criterion],['个人证据',f.evidence]].map(([l,t])=>'<div><b>'+l+'</b><span>'+esc(t||'待核定')+'</span></div>').join('')+
   '<div><b>驱动与复测</b><div>'+cell(path.question,'待补充问题')+'</div></div></div></article>'
  }).join(''):btn('设计课程能力','agMap',{kind:'course'},'soft','agCourse'))+
  '<div class="ag-matrix-tail">'+btn('返回十图框架','agMap',{},'text','left')+btn('生成课程标准','agGenerate',{},'primary','arrow')+'</div></section>'
}

function stage(){
 return '<section class="ag-diagram" aria-label="十大图谱框架图">'+
 '<div class="ag-lanes"><b>工作链</b><b>专业链</b></div>'+
 '<div class="ag-plot" id="agPlot">'+
  '<svg class="ag-paths" aria-hidden="true"></svg>'+
  '<div class="ag-row ag-upper">'+['industry','job','occupation','major'].map(mapButton).join('')+'</div>'+
  '<div class="ag-row ag-core">'+mapButton('course')+'</div>'+
  '<div class="ag-row ag-goals">'+targets.map(mapButton).join('')+'</div>'+
  '<div class="ag-row ag-flow">'+
   '<button type="button" data-a="agGenerate" data-p="{}" data-box="standard" class="ag-dest" title="按选用节点生成可逐节确认的建议">'+ic('book')+'<span><b>课程标准</b><small>核对并生成</small></span>'+ic('arrow')+'</button>'+
   '<div class="ag-delivery" data-box="evaluation"><b>教学与评价</b><small>项目任务 · 学习证据</small></div>'+mapButton('question')+
  '</div>'+
 '</div>'+
 '<div class="ag-footnote"><span><i></i>设计关系</span><span><i></i>诊断与复测</span>'+btn('查看建构逻辑','agLogic',{},'text','agInfo')+'</div></section>'
}
function draw(){
 const plot=$('#agPlot'),svg=plot?.querySelector('svg.ag-paths')
 if(!plot||!svg)return
 const bounds=plot.getBoundingClientRect()
 if(!bounds.width||!bounds.height)return
 const at=k=>{
  const b=plot.querySelector('[data-box="'+k+'"]').getBoundingClientRect()
  const x=b.left-bounds.left,y=b.top-bounds.top,w=b.width,h=b.height
  return {x,y,w,h,r:x+w,b:y+h,c:x+w/2,m:y+h/2}
 }
 const [ind,job,occ,major,hub,...rest]=defs.map(d=>at(d.kind))
 const goals=rest.slice(0,4),problem=rest[4],std=at('standard'),evaluation=at('evaluation')
 const paths=[]
 function line(d,end=true,style='wire'){
  paths.push('<path d="'+d+'" class="ag-'+style+'"'+(end?' marker-end="url(#arrow-'+style+')"':'')+'/>')
 }
 const cross=(a,b,y=a.m,style='wire')=>line('M'+a.r+' '+y+'H'+(b.x-2),true,style)
 cross(ind,job);cross(job,occ)
 // Both chains end at the course. Keep each join and each crossing explicit.
 const rise=(a,b,x,offset,style)=>{
  const y=(b.y+a.b)/2+offset
  line('M'+a.c+' '+a.b+'V'+y+'H'+x+'V'+(b.y-3),true,style)
 }
 rise(occ,hub,hub.c-hub.w*.18,-5,'wire')
 rise(major,hub,hub.c+hub.w*.31,6,'rail')
 const mid=(hub.b+goals[0].y)/2
 line('M'+hub.c+' '+hub.b+'V'+mid+'M'+goals[0].c+' '+mid+'H'+goals[3].c,false,'rail')
 for(const p of goals)line('M'+p.c+' '+mid+'V'+(p.y-3),true,'rail')
 const join=(goals[0].b+std.y)/2
 for(const p of goals)line('M'+p.c+' '+p.b+'V'+join,false)
 line('M'+Math.min(std.c,goals[0].c)+' '+join+'H'+goals[3].c+'M'+std.c+' '+join+'V'+(std.y-3))
 cross(std,evaluation)
 cross(evaluation,problem,evaluation.m+6,'feedback')
 line('M'+problem.x+' '+(evaluation.m-6)+'H'+(evaluation.r+2),true,'feedback')
 svg.setAttribute('viewBox','0 0 '+bounds.width+' '+bounds.height)
 svg.innerHTML='<defs>'+['wire','rail','feedback'].map(s=>'<marker id="arrow-'+s+'" orient="auto" markerWidth="6" markerHeight="7" refX="5.4" refY="3" viewBox="0 0 6 6"><path class="ag-'+s+'" d="M0 0L6 3 0 6Z"/></marker>').join('')+'</defs>'+paths.join('')
}

const navButton=(d,i,n)=>'<button type="button" data-a="agMap" data-p="'+data({kind:d.kind})+'" class="ag-index" aria-label="编辑'+d.label+'"><small>'+number(i)+'</small>'+ico(d.kind)+'<b>'+d.label+'</b><span>'+n+'</span>'+ic('next')+'</button>'
function rail(){
 const g=graph(),kind=state.kind
 if(!kind){
  const counts=g.nodes.reduce((total,n)=>total+n.links.length,0)
  return '<div class="ag-side-title"><b>图谱目录</b><span>10 张</span></div><div class="ag-counts"><span>'+g.nodes.length+' 个节点</span><span>'+counts+' 条关联</span></div>'+
   '<div class="ag-index-list">'+defs.map((d,i)=>navButton(d,i,list(g,d.kind).length)).join('')+'</div>'+
   '<div class="ag-caption">'+ic('agInfo')+'<span>'+(g.version?'选用节点可用于生成标准建议。':'参考稿可自由编辑，示例内容待教师核定。')+'</span></div>'
 }
 const nodes=list(g,kind)
 return '<div class="ag-side-title"><b>'+label()+'</b><span>'+nodes.length+' 个节点</span>'+tool('新增节点','agAdd','plus',{},'dc-bordered')+'</div>'+
  '<label class="ag-find">'+ic('magnify')+'<input id="agFind" aria-label="筛选本图节点" placeholder="查找节点" value="'+esc(state.filter)+'"></label>'+
  '<div id="agNodes">'+nodeDirectory(nodes)+'</div>'+
  '<div class="ag-caption">'+ic('agInfo')+'<span>'+esc(by[kind].hint)+'</span></div>'+
  '<div class="ag-impact"><h3>对应课程标准</h3>'+sub(by[kind].impact)+'</div>'
}
function nodeDirectory(nodes){
 const g=graph()
 return nodes.map((n,i)=>{
  if(state.filter&&!([n.title,...Object.values(n.fields)].join(' ').toLowerCase().includes(state.filter.toLowerCase())))return ''
  const used=n.use?'':n.kind==='knowledge'?'专业全集 · ': '备用 · '
  return '<button type="button" class="ag-item" data-a="agMap" data-p="'+data({kind:n.kind,id:n.id,tab:state.tab})+'" aria-current="'+(n.id===state.id)+'"><small>'+number(i)+'</small><span><b>'+esc(title(n))+'</b><small>'+used+n.links.length+' 项依据 · '+children(g,n).length+' 项关联</small></span></button>'
 }).join('')||sub(nodes.length?'没有匹配的节点。':'可从新增节点开始。')
}
function checks(){
 const g=graph(),check=A.issues(g),draft=g.nodes.filter(n=>n.use&&/示例|待核定/.test(n.source)).length
 const items=check.map(q=>'<button type="button" class="ag-issue" data-a="agMap" data-p="'+data({kind:q.kind,id:q.id})+'"><b>'+esc(get(g,q.id)?.title||by[q.kind].label)+'</b><small>'+esc(q.text)+'</small></button>').join('')
 return '<div class="ag-side-title"><b>关联检查</b><span>'+check.length+' 项待核对</span></div>'+
 (items||'<div class="ag-pass">'+ic('agDot')+'基础关联检查通过</div>')+
 (draft?sub('有 '+draft+' 个选用节点使用示例或待核定来源，生成建议后仍需教师确认。'):'')+
 '<h3>生成规则</h3>'+sub('备用节点和依据不足的内容不自动写入。问题用于探究与复测。任何建议都需先核对。')+btn('查看建构逻辑','agLogic',{},'text','agInfo')
}
function logs(){
 const v=K.view,u=v.atlasUse
 return '<div class="ag-side-title"><b>课程标准引用</b></div>'+
 (u?'<div class="ag-entry"><b>图谱 V'+u.version+' → 标准 V'+u.standard+'</b>'+sub(u.labels.join('、'))+
 (u.version!==v.atlas?.version?sub('图谱有新版本，可重新核对。'):'')+'</div>':sub('尚未保存来自图谱的修订。'))+
 '<h3>图谱保存记录</h3>'+
 ([...v.atlasLog].reverse().map(e=>'<div class="ag-entry"><b>图谱 V'+e.version+' · '+e.count+' 个节点</b><small>'+esc(day(e.at))+'</small>'+
 sub(e.diff.map(r=>by[r.kind].label+'　'+(['created','updated','removed'].map((k,i)=>r[k]?['新增','修改','移除'][i]+r[k]:'').filter(Boolean).join('、')||'调整顺序')).join('\n')||'保存空白图谱')+'</div>').join('')||sub('保存图谱后，在这里查看变动记录。'))
}
function panel(){
 return panels(['目录','检查','记录'])+['agDirectory','agChecks','agLogs'].map(k=>side('<div class="ag-side" id="'+k+'"></div>')).join('')+
 footer(named('打开标准','go',{page:'structure'},'ag-to','book')+named('能力对照表','agMap',{tab:'matrix'},'soft','agReview'))
}
function updatePanel(){
 if(!$('#agDirectory'))return
 $('#agDirectory').innerHTML=rail()
 $('#agChecks').innerHTML=checks()
 $('#agLogs').innerHTML=logs()
 const filter=$('#agFind')
 if(filter)filter.oninput=()=>{
  state.filter=filter.value
  $('#agNodes').innerHTML=nodeDirectory(list(graph(),state.kind))
 }
}
function switcher(){
 return '<label class="ag-switch" title="切换图谱">'+ico(state.kind)+'<span>'+label()+'</span>'+ic('agDown')+'<select aria-label="切换图谱">'+opts(options(),state.kind)+'</select></label>'
}
function tools(){
 return named('生成课程标准','agGenerate',{},'primary ag-gen','arrow').replace('title="生成课程标准"','title="先保存图谱，再核对分节建议"')
}
function header(){
 return '<div class="ag-bar">'+(state.kind?named('十图框架','agMap',{},'text ag-back','left')+'<i></i>'+switcher():state.tab==='matrix'?named('十图框架','agMap',{},'text ag-back','left')+'<i></i><h1>能力对照表</h1>':'<h1>十图框架</h1>'+named('能力对照表','agMap',{tab:'matrix'},'text ag-matrix-open','agReview'))+
  '<span class="ag-spacer"></span><small id="agStatus" aria-live="polite"></small>'+
  tool('撤销上一步','agUndo','agUndo')+named('保存图谱','agSave',{},'dc-save','save2')+'</div>'
}
function relationButton(n,showType=true){
 return '<button type="button" data-a="agMap" data-p="'+data({kind:n.kind,id:n.id})+'" class="ag-peer" data-k="'+n.kind+'" title="打开'+by[n.kind].label+'">'+(showType?ico(n.kind):'')+'<span>'+(showType?'<small>'+by[n.kind].label+'</small>':'')+esc(title(n))+'</span>'+ic('agJump')+'</button>'
}
function miniMap(n,all=false){
 const g=graph(),before=parents(g,n),after=children(g,n)
 const group=(label,nodes)=>{
  const shown=all?nodes:nodes.slice(0,2)
  return '<div class="ag-stack"><small>'+label+' · '+nodes.length+'</small>'+
    (shown.map(p=>relationButton(p)).join('')||'<span>暂无'+label+'</span>')+
    (nodes.length>shown.length?btn('另有 '+(nodes.length-shown.length)+' 项','agTab',{tab:'trace'},'text'):'')+'</div>'
 }
 return '<div class="ag-trace">'+group('直接依据',before)+'<i></i><div class="ag-central">'+ico(n.kind)+'<b data-ag-title>'+esc(title(n))+'</b></div><i></i>'+group('下游关联',after)+'</div>'
}
function field(f,value){
 const at=' data-ag-field="'+f.key+'" aria-label="'+f.label+'"'
 const shared=at+' maxlength="'+f.max+'" placeholder="'+esc(f.hint)+'"'
 const body=f.options?'<select'+at+'>'+opts([['','待核定'],...f.options],value)+'</select>':
  f.max<=80?'<input'+shared+' value="'+esc(value)+'"'+(f.key==='hours'?' inputmode="numeric"':'')+'>':
  '<textarea rows="2"'+shared+'>'+esc(value)+'</textarea>'
 return '<label class="ag-field'+(f.key==='source'?' ag-wide':'')+'"><span>'+f.label+'</span>'+body+'</label>'
}
function formFields(n){
 const d=by[n.kind]
 return '<div class="ag-form-grid">'+d.fields.map(f=>field(f,n.fields[f.key])).join('')+
  field({key:'source',label:'来源与依据',hint:'填写材料名称、时间、范围和核定情况，避免记录学生个人信息',max:240},n.source)+
  '</div><div class="ag-edit-foot">'+ic('agReview')+'<span>对应标准 · '+d.impact+'</span>'+btn('设计关联','agTab',{tab:'links'},'text','arrow')+'</div>'
}
function relations(n){
 const g=graph(),d=by[n.kind]
 const input=(p,outgoing)=>{
  const target=outgoing?p:n,src=outgoing?n:p
  const checked=target.links.includes(src.id)
  if(target.id===src.id||!checked&&A.wouldCycle(g,target,src))return ''
  return '<label><input type="checkbox" data-ag-id="'+p.id+'" data-ag-dir="'+(outgoing?'out':'in')+'" '+(checked?'checked':'')+'><span>'+esc(title(p))+(p.use?'':'<small> · 备用</small>')+'</span></label>'
 }
 function fields(to){
  return defs.flatMap(other=>{
   const target=to?other:d,origin=to?d:other
   if(!Object.hasOwn(target.from,origin.kind))return []
   const nodes=list(g,other.kind)
   const group=nodes.map(p=>input(p,to)).join('')
   return ['<fieldset class="ag-group"><legend>'+ico(other.kind)+other.label+'<small>'+target.from[origin.kind]+(!to&&d.required.includes(other.kind)?' · 关键依据':'')+'</small></legend><div>'+(group||sub('暂无可选节点。'))+'</div>'+
    btn('新增并关联','agAdd',{kind:other.kind,dir:to?'out':'in'},'text','plus')+'</fieldset>']
  }).join('')
 }
 const upstream=fields(false),downstream=fields(true)
 return '<div class="ag-design">'+sub('勾选建立关联，取消勾选只解除这条关系。方向由两端节点决定。')+(upstream?'<h3>本节点的依据</h3>'+upstream:'')+
  (downstream?'<h3>使用本节点的下游图谱</h3>'+downstream:'')+'</div>'
}
function detail(){
 const n=current(),kind=state.kind,d=by[kind],nodes=list(graph(),kind)
 if(!n)return '<div class="ag-empty">'+ico(kind)+'<h2>'+d.label+'</h2>'+sub(d.hint)+btn('新增节点','agAdd',{},'primary','plus')+'</div>'
 const nav=[['detail','节点设计'],['links','编辑关联'],['trace','关系图']]
 const last=nodes.length===1
 const i=nodes.indexOf(n)
 const flags=n.kind==='knowledge'?[['yes','本课选用'],['no','仅专业全集']]:[['yes','本课选用'],['no','暂不选用']]
 const go=(delta,caption,icon)=>tool(caption,'agMove',icon,{delta}).replace('<button ',last||!nodes[i+delta]?'<button disabled ':'<button ')
 return '<div class="ag-detail">'+
  '<div class="ag-row-tools"><select id="agPicker" aria-label="选择图谱节点">'+opts(nodes.map((p,i)=>[p.id,number(i)+'　'+title(p)]),state.id)+'</select>'+go(-1,'上移节点','agUp')+go(1,'下移节点','down')+
  '<span></span>'+tool('删除节点','agRemove','sfTrash',{},'ag-remove')+named('新增节点','agAdd',{},'soft','plus')+'</div>'+
  '<div class="ag-name"><input id="agName" maxlength="80" aria-label="节点名称" data-ag-field="title" placeholder="填写节点名称" value="'+esc(n.title)+'"><select data-ag-field="use" aria-label="选用范围">'+opts(flags,n.use?'yes':'no')+'</select></div>'+
  '<p class="ag-guide">'+esc(d.hint)+'</p>'+
  '<div class="ag-tabs">'+nav.map(([tab,caption])=>'<button type="button" data-a="agTab" data-p="'+data({tab})+'" aria-pressed="'+(tab===state.tab)+'">'+caption+(tab==='links'?'<small>'+(n.links.length+children(graph(),n).length)+'</small>':'')+'</button>').join('')+'</div>'+
  (state.tab==='links'?relations(n):state.tab==='trace'?miniMap(n,true)+
  '<h3>对课程标准的影响</h3>'+sub(d.impact)+sub('可追踪至 '+A.impact(graph(),n).length+' 个下游选用节点。确认修改前，既有课程标准和课堂记录保持原样。')+
  btn('编辑关联','agTab',{tab:'links'},'soft','link'):miniMap(n)+formFields(n))+'</div>'
}

function paint(top=false){
 const root=formEl()
 if(!root)return
 observer?.disconnect()
 const area=$('#agContent')
 area.innerHTML=header()+(state.kind?detail():state.tab==='matrix'?matrix():stage())
 root.classList.toggle('is-map',!!state.kind||state.tab==='matrix')
 updatePanel()
 refreshStatus()
 const pick=$('#agPicker')
 if(pick)pick.onchange=()=>select(state.kind,pick.value,state.tab)
 const map=$('.ag-switch select')
 if(map)map.onchange=()=>select(map.value)
 if($('#agPlot')){
  observer=new ResizeObserver(draw)
  observer.observe($('#agPlot'))
  draw()
 }
 if(top){
  $('main').scrollTop=0
  if(!desktop())window.scrollTo(0,0)
 }
 K.authorChat?.changed()
}
function change(el){
 const n=current()
 if(!n)return
 const key=el.dataset.agField
 if(!key)return
 if(state.field!==el){remember();state.field=el}
 if(key==='title'){
  n.title=el.value
  for(const b of formEl().querySelectorAll('[data-ag-title]'))b.textContent=title(n)
  const pick=$('#agPicker')
  if(pick)pick.options[pick.selectedIndex].textContent=number(pick.selectedIndex)+'　'+title(n)
 }else if(key==='source')n.source=el.value
 else if(key==='use')n.use=el.value==='yes'
 else n.fields[key]=el.value
 mark();updatePanel()
}
function connection(el){
 const n=current(),p=get(graph(),el.dataset.agId),out=el.dataset.agDir==='out'
 if(!n||!p)return
 const target=out?p:n,src=out?n:p
 if(el.checked&&A.wouldCycle(graph(),target,src)){el.checked=false;return note('前置关系不能成环。')}
 remember()
 target.links=el.checked?[...new Set([...target.links,src.id])]:target.links.filter(i=>i!==src.id)
 mark()
 const scroll=$('main').scrollTop
 paint()
 $('main').scrollTop=scroll
}
function restore(){
 if(!formEl())return
 const h=hidden()
 state.graph=JSON.parse(h.value)
 // Saved titles are validated on write. A working copy may contain an
 // unfinished title, but no untrusted relation IDs or types enter markup.
 if(!state.graph.nodes.every(n=>Object.hasOwn(by,n.kind)&&/^[a-zA-Z][a-zA-Z0-9_-]{0,59}$/.test(n.id))){
  state.graph=JSON.parse(h.baseValue);h.value=h.baseValue;K.edits.update(h)
  note('暂存的编号无法识别，已载入保存稿。')
 }
 const root=formEl()
 root.oninput=e=>{if(e.target.dataset.agField)change(e.target)}
 root.onchange=e=>{if(e.target.dataset.agId)connection(e.target)}
 root.onfocusout=e=>{if(e.target===state.field)state.field=null}
 root.onkeydown=e=>{if(e.target.tagName==='INPUT'&&e.key==='Enter'&&!e.isComposing)e.preventDefault()}
 select(state.kind,state.id,state.tab)
 K.dispose=()=>{
  observer?.disconnect()
  prior={cid:state.cid,kind:state.kind,id:state.id,tab:state.tab,selected:state.selected}
 }
}
function page(v){
 const g=v.atlas||A.seed(v.draft)
 const last=K.page==='graph'&&prior?.cid===v.course?prior:{}
 const initial=K.initialMap||{}
 const kind=initial.kind||last.kind||''
 K.initialMap=null
 state={cid:v.course,graph:g,kind:Object.hasOwn(by,kind)?kind:'',id:initial.id||last.id||'',tab:initial.matrix&&!kind?'matrix':last.tab||'detail',past:[],field:null,filter:'',selected:last.selected||{}}
 const body='<input name="graph" type="hidden" value="'+esc(JSON.stringify(g))+'"><div id="agContent"></div>'
 const center=form('atlas',body,'',{},'ag-form').replace('<form ','<form id="agForm" ')
 const assist=K.authorChat.shell('graph')
 if(!K.desktop.enabled(v.user))return '<div class="ag-mobile"><div>'+named('目录与检查','agDrawer',{},'','list2')+tools()+'</div>'+center+'</div>'+assist
 return {center,panel:panel(),panelTitle:'图谱目录、关联检查与记录',tools:tools(),assist,status:'　·　图谱与草稿仅教师可见'}
}
function add({kind=state.kind,dir}={}){
 if(!Object.hasOwn(by,kind))return
 if(graph().nodes.length>=300)return note('本次试用每门课程最多 300 个节点。')
 const n=current(),id=newId(),links=n&&dir==='out'?[n.id]:[]
 remember()
 const next=A.node(kind,id,'',{},links,'',kind!=='knowledge'||!!dir)
 graph().nodes.push(next)
 if(n&&dir==='in')n.links.push(id)
 mark();select(kind,id,'detail',true)
}
function move({delta}){
 const n=current(),all=list(graph(),state.kind),other=all[all.indexOf(n)+delta]
 if(!other)return
 const a=graph().nodes,i=a.indexOf(n),j=a.indexOf(other)
 remember();a[i]=other;a[j]=n;mark();paint()
}
function remove(){
 const n=current(),g=graph()
 if(!n)return
 const down=children(g,n),up=parents(g,n)
 show('删除图谱节点',K.para('将删除「'+title(n)+'」，解除 '+(up.length+down.length)+' 条直接关联。其余节点、课程标准与已发布课次保持原样。')+
  (down.length?sub('下游关联　'+down.map(title).join('、')):'')+K.para('保存前可撤销。')+
  '<div class="actions">'+btn('取消','close')+btn('确认删除节点','agDelete',{id:n.id},'danger','sfTrash')+'</div>')
}
function removeDone({id}){
 if(id!==current()?.id)return
 remember()
 const index=list(graph(),state.kind).indexOf(current())
 state.graph=A.remove(graph(),id)
 const nodes=list(graph(),state.kind)
 $('#modal').close()
 mark();select(state.kind,(nodes[index]||nodes.at(-1))?.id)
}
async function save(generate=false){
 const missing=graph().nodes.find(n=>!n.title.trim())
 if(missing){select(missing.kind,missing.id,'detail',true);return note('请先填写节点名称，或删除未完成的空节点。')}
 const badHours=list(graph(),'course').find(n=>n.fields.hours&&(!/^[1-9]\d{0,3}$/.test(n.fields.hours)||+n.fields.hours>2000))
 if(badHours){select('course',badHours.id);$('[data-ag-field="hours"]').focus();return note('请核对模块学时。')}
 const course=K.view.course
 if(!graph().version||dirty()){
  const doc=A.validate(graph())
  const result=await K.send('atlas',{graph:doc},generate?'structure':'',generate?'已保存图谱。请逐节核对建议。':'已保存课程图谱，课程标准尚未改变。')
  if(!result)return
 }else if(generate)await K.jump('structure')
 else return note('图谱已保存，没有新的修改。')
 if(generate&&K.page==='structure'&&K.view.course===course)review()
}
function review(){
 if(K.page!=='structure')return
 if(!K.view.atlas)return show('从课程图谱编制标准',K.para('本课还没有保存图谱。请先核对十张图谱，保存后可在此逐节对照修改建议。')+K.go('打开课程图谱','graph','primary','atlasNet'))
 K.authorChat.graphReview()
}
function apply(turn){
 const change=H.accept(context(),turn,newId())
 remember();state.graph=change.graph
 mark();select(change.kind,change.id)
}
function undoTurn(t){
 remember();state.graph=JSON.parse(t.before)
 mark();select(t.node.kind,t.node.id)
}
function logic(){
 show('课程图谱如何影响标准','<div class="ag-explain">'+
 K.row('工作链','由产品与服务划定工作领域。分析岗位的典型工作任务、成果交接与质量要求，提炼职业能力。','',symbol('job'))+
 K.row('专业链','依据产业与岗位要求、学科知识和培养规格，划分前修、本课与后续课程的培养和评价责任。','',symbol('major'))+
 K.row('两条链汇合为课程能力','筛选岗位责任，重组跨岗任务，分解关键判断，按已有水平分级，把培养和评价责任配置到课程。明确每位学生能独立完成什么、拿什么证明。','',symbol('course'))+
 K.row('四类目标写入标准','技能规定行为与熟练程度。知识从专业全集选入本课，说明深度与先修要求。素质要跨情境观察。思政关注权益冲突和价值选择。','',symbol('knowledge'))+
 K.row('问题驱动探究和复测','对照作品和判据提出不同成因，换情境独立复测。若同类困难多次出现，由教师决定是否回查课程能力和课程分工。','',symbol('question'))+
 K.row('教师核定后生效','保存图谱后生成建议。逐节对照，再应用与保存标准。原有发布、班级执行版和学生成绩均保持原样。','', 'agReview')+
 sub('设计依据　《职业教育课程图谱的生成逻辑、关联机制与建构路径》图 1 与《弥帧上课·十类图谱关系说明》。')+'</div>')
}
function drawer(){
 show('课程图谱','<div class="ag-side">'+rail()+checks()+logs()+'</div>')
 const b=$('#modal .ag-side')
 b.addEventListener('click',e=>{if(e.target.closest('[data-a=agMap],[data-a=agAdd]'))$('#modal').close()})
 const f=b.querySelector('#agFind')
 if(f)f.oninput=()=>{state.filter=f.value;b.querySelector('#agNodes').innerHTML=nodeDirectory(list(graph(),state.kind))}
}
Object.assign(handlers,{
 agMap:({kind,id,tab})=>select(kind,id,tab),
 agTab:({tab})=>{state.tab=tab;paint(true)},
 agLogic:logic,agUndo:undo,agMove:move,agRemove:remove,agDelete:removeDone,agDrawer:drawer,agAdd:add,
 agSave:()=>save(),agGenerate:()=>save(true),agReview:review,atlas:()=>save()
})
K.atlas={restore,context,select,home,options,route:contextLink,apply,undoTurn,generate:()=>save(true)}
K.pages.graph=page
})(globalThis.Kickoff,globalThis.CourseAtlas,globalThis.AtlasStandard,globalThis.AtlasAssistant,globalThis.StandardChat)
