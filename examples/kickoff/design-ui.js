'use strict'
;(function(K,D,F){
const {M,$,esc:e,btn:B,go,show,tag,para,sub,fields,opts,handlers:H,day,form,input,row}=K
const {panels,side,footer,tool}=K.desktop
Object.assign(paths,{bpFile:'M4 20h16M12 3v12m-5-5 5 5 5-5',bpCopy:'M8 8h12v13H8zM16 5V3H4v13h1',
 bpPlan:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 14h2m4 0h2m-8 3h2m4 0h2',
 bpFlow:'M5 3h14v5H5zM5 16h14v5H5zM12 8v8m-3-3 3 3 3-3'})
const copies=new Map(),scopes=new Map()
let route=null
const uid=()=> 'u'+crypto.randomUUID().replaceAll('-','').slice(0,16)
const copy=v=>structuredClone(v)
const num=n=>String(n).padStart(2,'0')
const key=(v,scope)=>JSON.stringify([K.ctx.runId,v.user,v.course,scope])
const scopeOf=v=>scopes.get(key(v,v.classId))||(v.classId||'general')
const saved=(v,scope)=>scope==='general'?v.designs.general:v.designs.current
const tabNames=[['overall','课程整体设计','layers'],['schedule','授课计划','bpPlan'],['unit','课程单元设计','bpFlow']]
const itemOf=s=>s.plan.rows.find(r=>r.id===s.focus)||s.plan.rows[0]
const unitOf=s=>D.unitFor(s.src,s.plan,itemOf(s))
const available=(v,s)=>v.resources.filter(r=>D.usable(M,r,s.src,v.klass,new Date().toISOString()))
function state(v=K.view){
 const intent=route
 if(intent){scopes.set(key(v,v.classId),intent.scope);route=null}
 const scope=scopeOf(v),entry=saved(v,scope),k=key(v,scope)
 let s=copies.get(k)
 const list=D.reportList(v,scope)
 const batch=intent?.batch??(s?.dirty?s.batch:entry?.basis.batch??s?.batch??list[0]?.id??'')
 const src=D.source(v,scope,list.find(q=>q.id===batch)?.id||'')
 if(!s||!s.dirty&&((entry?.rev||0)!==s.rev||!entry&&!D.sameBasis(src.basis,s.basis))||s.saving&&entry?.rev===s.rev+1){
  const plan=entry?copy(entry.plan):D.start(src)
  const focus=plan.rows.some(r=>r.id===s?.focus)?s.focus:plan.rows[0].id
  s={scope,src,batch:src.basis.batch,rev:entry?.rev||0,plan,basis:entry?.basis||src.basis,focus,
    tab:s?.tab||'overall',dirty:false,step:0,open:s?.open||new Set(),question:s?.question||'',anchor:s?.anchor||'overview',undo:[]}
  copies.set(k,s)
 }
 s.src=src
 if(intent){
  s.tab=intent.tab||'overall'
  if(intent.id){
   s.step=0
   if(s.plan.rows.some(x=>x.id===intent.id))s.focus=intent.id
   else s.tab='schedule'
  }
  if(intent.batch&&entry&&intent.batch!==entry.basis.batch){
   s.batch=intent.batch;s.dirty=true;s.merge=true
  }
 }
 s.stale=!D.sameBasis(src.basis,s.basis)
 s.conflict=s.rev!==(entry?.rev||0)
 return s
}
K.designDirty=()=>K.page==='design'&&!!copies.get(key(K.view,scopeOf(K.view)))?.dirty
K.dropDesign=()=>{if(K.page==='design')copies.delete(key(K.view,scopeOf(K.view)))}
const stamp=s=>s.conflict?'版本待核对':s.dirty?'有修改未保存':s.rev?'已保存 · V'+s.rev:'建议稿 · 未保存'
const current=(html,on)=>html.replace('<button ','<button aria-pressed="'+!!on+'" ')
const disable=(html,on)=>on?html.replace('<button ','<button disabled '):html
const act=(title,id,icon,p,off=false)=>disable(tool(title,id,icon,p),off)
const actions=body=>'<div class="bp-actions">'+body+'</div>'
const group=(label,body,desc='')=>'<div class="bp-heading"><div><h2>'+e(label)+'</h2>'+(desc?sub(desc):'')+'</div>'+body+'</div>'
const select=(label,name,optsList,value)=>fields(label,'<select data-bp="'+name+'">'+opts(optsList,value)+'</select>')
const value=(label,key,val,limit,lines=0,attr='')=>fields(label,lines?
 '<textarea data-bp="'+key+'" maxlength="'+limit+'" rows="'+lines+'" '+attr+'>'+e(val)+'</textarea>':
 '<input data-bp="'+key+'" maxlength="'+limit+'" value="'+e(val)+'" '+attr+'>')
const numeric=(label,key,n,min,max)=>fields(label,'<input type="number" data-bp="'+key+'" min="'+min+'" max="'+max+'" step="1" inputmode="numeric" value="'+e(n)+'">')
const pair=(...body)=>'<div class="bp-pair">'+body.join('')+'</div>'
const details=(s,id,title,body,open=false)=>'<details data-bp-open="'+id+'" '+((s.open.has(id)||open&&!s.open.has('!'+id))?'open':'')+'><summary>'+e(title)+'</summary>'+body+'</details>'
const courseLabel=(r,i)=>num(i+1)+'　第 '+r.week+' 周 · '+(r.topic||'待命名')+(r.variant?' · '+r.variant:'')
function mark(s){
 s.dirty=true;K.setDirty(true)
 const el=$('#bp-status')
 if(el){el.textContent=stamp(s);el.classList.add('bp-pending')}
}
function remember(s){
 s.undo.push({focus:s.focus,plan:copy(s.plan),basis:copy(s.basis),batch:s.batch,step:s.step})
 if(s.undo.length>8)s.undo.shift()
}
function repaint(target=''){
 const top=$('main')?.scrollTop||0,y=scrollY
 const rail=$('.bp-index')?.parentElement?.scrollTop||0
 K.repaint()
 const pane=$('.bp-index')?.parentElement
 if(pane)pane.scrollTop=rail
 if(target==='top'){
  $('main').scrollTop=0
  if(!K.desktop.enabled(K.user))window.scrollTo(0,0)
 }else if(target){$(target)?.scrollIntoView({block:'start'})}
 else{$('main').scrollTop=top;window.scrollTo(0,y)}
}
function jumpTo(s,id,tab){
 if(id&&s.focus!==id){s.step=0;s.focus=id}
 if(tab)s.tab=tab
 repaint(tab==='schedule'?'#bp-details':'top')
}
function warnings(v,s){
 let html=''
 if(s.conflict)html+='<div class="bp-alert">'+para('另一台设备已保存新版。你的修改还在本页，请先核对版本。')+B('核对版本','bpCompare',{},'soft')+'</div>'
 if(s.stale)html+='<div class="bp-alert">'+para('标准、班级或问卷有更新。已保留原文，请核对本次采用的依据。')+B('更新依据','bpBasis',{},'soft')+'</div>'
 return html
}
function heading(v,s){
 const src=s.src
 const scope=D.classScopes(v)
 const change=scope.length>1?'<select aria-label="设计适用范围" data-bp="scope">'+opts(scope.map(x=>[x.id,x.name]),src.scope)+'</select>':tag('课程通用')
 return '<div class="bp-title"><div><h1>'+e(v.draft.name)+'</h1>'+
  '<div class="bp-meta"><span>课标 V'+src.edition+'</span><i></i><span>'+src.hours+' 学时</span><i></i><span>'+s.plan.rows.length+' 次课</span></div></div>'+
  '<div class="bp-scope">'+change+'<small id="bp-status" role="status" class="'+(s.dirty?'bp-pending':'')+'">'+e(stamp(s))+'</small></div></div>'+warnings(v,s)
}
function evidence(v,s){
 const {src}=s,a=src.survey,list=D.reportList(v,src.scope)
 const choose=list.length?'<select aria-label="学情依据" data-bp="batch">'+opts([['','暂不引用问卷'],...list.map(x=>[x.id,x.title+' · V'+x.version])],src.basis.batch)+'</select>':''
 const body=src.linked?(a?'<b>'+a.submitted+' / '+a.total+' 人已交</b>　<span>教师已核对 '+a.reviewed+' 份</span>':'可按课堂观察填写学生分析，也可关联本班问卷。'):'通用设计不引用任何班级的调研结果。可先写整体安排，建班后再按班调整。'
 return '<section class="bp-evidence"><div class="bp-line"><strong>'+ic('kbSurvey')+(src.linked?'本班学情':'设计依据')+'</strong>'+choose+'</div>'+
  '<div class="bp-line"><p>'+body+'</p>'+actions((a?B('查看汇总','bpFindings',{},'text')+(a.submitted?B('选用分题依据','bpSelectEvidence',{},'soft'):''):src.linked?go('学情调研','inquiry','text'):go('课程标准','structure','text'))+
  (src.linked&&v.designs.general?B('沿用通用设计','bpAdapt',{},'text'):'') )+'</div></section>'
}
const outlineLabels={aim:'目标达成证据',students:'学生分析',timing:'进程安排'}
function overall(v,s){
 const src=s.src
 const body=D.outline.map(([k,label],i)=>{
  const extra=k==='aim'?'<div class="bp-target">'+tag('同步课标 V'+src.edition)+para(src.target||'尚未填写课程目标。请在课程标准中维护技能、知识、素质和思政目标。')+go('编辑课程标准','structure','text','edit')+'</div>':''
  const append=k==='students'&&src.survey?B('对照问卷建议','bpFindings',{},'soft','kbSurvey'):k==='timing'?B('查看授课计划','bpTab',{tab:'schedule'},'soft','bpPlan'):''
  const lines=['students','content','assessment'].includes(k)?5:3
  return '<section class="bp-section" id="bp-'+k+'"><div class="bp-line"><h2><em>'+num(i+1)+'</em>'+label+'</h2>'+append+'</div>'+extra+
   value(outlineLabels[k]||label,'outline.'+k,s.plan.outline[k],2200,lines,'aria-label="'+(outlineLabels[k]||label)+'"')+'</section>'
 }).join('')
 return evidence(v,s)+'<article class="bp-outline">'+body+'</article>'+actions(B('继续编排授课计划','bpTab',{tab:'schedule'},'primary','arrow'))
}
function stats(s){
 const a=D.total(s.plan),flags=a.hours!==s.src.hours||a.practice<0
 return '<div class="bp-stats" id="bp-stats">'+[['已排学时',a.hours+' / '+s.src.hours],['授课周数',a.weeks+' 周'],['理论学时',a.theory],['实践学时',a.practice]].map(([t,n],i)=>'<div class="'+(flags&&i===0?'bp-pending':'')+'"><small>'+t+'</small><strong>'+n+'</strong></div>').join('')+'</div>'
}
const units=s=>select('选择课次','focus',s.plan.rows.map((r,i)=>[r.id,courseLabel(r,i)]),s.focus)
function timetable(v,s){
 const p=s.plan,r=itemOf(s),i=p.rows.indexOf(r)
 const add=disable(B('添加课次','bpAdd',{},'soft','plus'),p.rows.length>=120)
 const tools=actions((s.src.linked?disable(B('本班调课','bpShift',{},'soft','bpPlan'),p.rows.length<2):'')+B('重新排课','bpReset',{},'text','bpPlan')+add)
 const line=p.rows.map((t,j)=>'<button type="button" data-a="bpPick" data-p="'+e(JSON.stringify({id:t.id,tab:'schedule'}))+'" aria-pressed="'+(t.id===r.id)+'"><small>'+num(j+1)+'</small><span>第 '+e(t.week)+' 周</span><b>'+e(t.topic||'待命名')+'<small>'+e([t.project,t.variant].filter(Boolean).join(' · '))+'</small></b><span>'+e(t.hours)+'</span><span>'+e(t.theory)+'</span><span>'+(t.hours-t.theory)+'</span></button>').join('')
 const table='<div class="bp-grid" aria-label="周次与任务"><div><span>课次</span><span>周次</span><span>任务 / 项目</span><span>学时</span><span>理论</span><span>实践</span></div><div class="bp-scroll">'+line+'</div></div>'
 const movements=actions(act('上移课次','bpMove','qbUp',{dir:-1},!i)+act('下移课次','bpMove','qbDown',{dir:1},i===p.rows.length-1)+
  act('复制课次','bpAdd','bpCopy',{duplicate:true},p.rows.length>=120)+act('删除课次','bpRemove','cross',{confirmText:'删除这次课及其单元设计？保存前可撤销。'},p.rows.length===1))
 const data=(k,label,lines)=>value(label,'row.'+k,r[k],D.fieldLimits[k],lines)
 const moduleNames=[['','暂不关联'],...s.src.modules.map(m=>[m.id,m.title])]
 if(r.moduleId&&!s.src.modules.some(m=>m.id===r.moduleId))moduleNames.push([r.moduleId,'原模块已移除 · 请重选'])
 const moves=p.moves?.length?details(s,'moves','本班调课记录 · '+p.moves.length,p.moves.map(m=>row(m.note,m.reason)).join('')):''
 return stats(s)+moves+group('周次与任务',tools)+table+
  '<section id="bp-details">'+group('第 '+num(i+1)+' 次课',movements)+units(s)+
  '<div class="bp-hours">'+numeric('周次','row.week',r.week,1,80)+numeric('总学时','row.hours',r.hours,1,40)+numeric('理论学时','row.theory',r.theory,0,40)+
  numeric('分钟 / 学时','minutes',p.minutes,30,50)+'</div>'+
  sub('每学时分钟数适用于本课程设计的所有课次。实践学时按总学时减去理论学时计算。')+
  pair(select('课标模块','row.moduleId',moduleNames,r.moduleId),data('project','项目名称'))+
  pair(data('topic','任务主题'),data('variant','方案名（选填）'))+data('task','学习任务',2)+
  data('outcome','预期成果',2)+pair(data('focus','教学重点',3),data('difficulty','教学难点',3))+
  data('civic','思政要素',2)+pair(data('homework','课后任务',2),data('chapter','线上章节（选填）',2))+
  actions(B('设计本次课','bpTab',{tab:'unit'},'primary','bpFlow'))+'</section>'
}
function stepList(s,u){
 const time=D.minutesOf(s.plan,itemOf(s)),sum=u.flow.reduce((n,x)=>n+(+x.minutes||0),0)
 const buttons=u.flow.map((x,i)=>'<button type="button" data-a="bpStage" data-p="'+e(JSON.stringify({i}))+'" aria-pressed="'+(s.step===i)+'"><small>'+num(i+1)+'</small><b>'+e(x.title||'未命名')+'</b><span>'+e(x.minutes||0)+' 分</span></button>').join('')
 return group('授课流程',actions('<span id="bp-clock" class="'+(time===sum?'':'bp-pending')+'">'+sum+' / '+time+' 分钟</span>'+B('配平时间','bpBalance',{},'text','time'))) +
 '<div class="bp-steps">'+buttons+disable(B('添加环节','bpPlusStep',{},'bp-insert','plus'),u.flow.length>=12)+'</div>'
}
function stage(v,s,u){
 const i=s.step,x=u.flow[i],list=[['','暂不引用'],...available(v,s).map(r=>[r.id,r.title])]
 if(x.resource&&!list.some(([id])=>id===x.resource))list.push([x.resource,'授权或范围已变化 · 请重新选择'])
 const movement=actions(act('上移环节','bpMoveStep','qbUp',{dir:-1},!i)+act('下移环节','bpMoveStep','qbDown',{dir:1},i===u.flow.length-1)+
  act('删除环节','bpRemoveStep','cross',{confirmText:'删除当前环节？保存前可撤销。'},u.flow.length===1))
 const field=(k,label,lines=3)=>value(label,'step.'+k,x[k],D.stepsLimits[k],lines)
 return '<section id="bp-stage">'+group('环节 '+num(i+1)+' / '+num(u.flow.length),movement)+
  '<div class="bp-stage-id">'+field('title','环节名称',0)+numeric('时长（分钟）','step.minutes',x.minutes,1,2000)+'</div>'+
  pair(select('活动类型','step.kind',D.assignmentTypes,x.kind),select('引用知识库资源','step.resource',list,x.resource))+
  ((!x.resource&&list.length===1)?sub('暂无适用资源。可先设计活动，稍后在知识库核对授权。'):'')+
  pair(field('teacher','教师活动'),field('student','学生活动'))+field('why','设计意图',2)+'</section>'
}
function unit(v,s){
 const r=itemOf(s),u=unitOf(s),i=s.plan.rows.indexOf(r)
 s.step=Math.min(s.step,u.flow.length-1)
 const field=(k,label,n=3)=>value(label,'unit.'+k,u[k],D.unitLimits[k],n)
 const info=[['第 '+r.week+' 周',r.hours+' 学时',r.project,r.variant].filter(Boolean).join(' · '),r.task].filter(Boolean).join('\n')
 return '<div class="bp-unit-heading">'+units(s)+B('调整计划','bpTab',{tab:'schedule'},'text','bpPlan')+'</div>'+
  '<div class="bp-brief">'+para(info)+sub('成果　'+(r.outcome||'待填写'))+(s.src.survey?.submitted?B('按本班学情调整','bpGuide',{},'text','kbSurvey'):'')+'</div>'+
  stepList(s,u)+stage(v,s,u)+
  details(s,'task','目标、任务与评价',field('goal','单元目标')+field('question','观察问题')+field('task','学生任务单')+field('rubric','评价依据')+field('professional','岗位与标准'),true)+
  details(s,'practice','练习、反馈与课后迁移',select('练习方式','unit.mode',D.modes,u.mode)+field('practice','练习设计')+field('progression','递进路径')+field('feedback','反馈方式')+field('transfer','课后迁移'))+
  details(s,'support','分层支持与课堂调整',pair(field('support','基础支持'),field('stretch','拓展挑战'))+field('adjustment','课堂调整'))+
  details(s,'media','板书、资源与数字内容',field('board','板书设计')+field('materials','准备清单')+field('video','微课脚本')+field('storyboard','动画分镜')+field('online','线上学习'))+
  details(s,'review','课后反思',field('reflection','实际完成、作品证据与下次调整',4))+
  '<div class="bp-line">'+disable(B('上次课','bpPick',{id:s.plan.rows[i-1]?.id},'soft','qbUp'),!i)+B('转入备课','bpPreview',{},'primary','arrow')+
  disable(B('下次课','bpPick',{id:s.plan.rows[i+1]?.id},'soft','qbDown'),i===s.plan.rows.length-1)+'</div>'
}
function checklist(v,s){
 const flags=D.checks(s.src,s.plan),list=available(v,s)
 for(const r of s.plan.rows)if(s.plan.units[r.id]?.flow?.some(x=>x.resource&&!list.some(y=>y.id===x.resource)))flags.push({id:r.id,msg:'第 '+r.week+' 周的资源授权已变化，请替换。'})
 return '<div class="bp-checks">'+group('设计检查',tag(flags.length?flags.length+' 项待核对':'已通过',flags.length?'amber':'green'))+
  (flags.length?flags.map(x=>'<div class="bp-check">'+para(x.msg)+B(x.id?'查看单元':'查看计划','bpPick',{id:x.id,tab:x.id?'unit':'schedule'},'text','arrow')+'</div>').join(''):
  sub('学时与环节时间相符，课次已填写必要项目。请再核对教学内容和授权。'))+
  actions(B('版本记录','bpHistory',{},'soft','time'))+'</div>'
}
function index(s){
 const a=D.total(s.plan)
 return '<div class="bp-index">'+group(s.tab==='overall'?'整体设计目录':'授课单元',tag(s.tab==='overall'?'9 项':s.plan.rows.length+' 次课'))+
  (s.tab==='overall'?D.outline.map(([key,label],i)=>current(B(num(i+1)+'　'+label,'bpAnchor',{key}),s.anchor===key)).join('')+
  '<hr>'+B('编排授课计划','bpTab',{tab:'schedule'},'text','bpPlan'):
  sub(a.hours+' / '+s.src.hours+' 学时 · '+a.weeks+' 周')+
  s.plan.rows.map((r,i)=>current(B(courseLabel(r,i),'bpPick',{id:r.id}),r.id===s.focus)).join(''))+'</div>'
}
function assist(s){
 const hint={overall:'依据问卷分析学情，或检查与课标的衔接…',schedule:'按 16 周重新安排，或检查学时与任务…',unit:'配平时间、增加互评，或检查本节流程…'}[s.tab]
 return '<div class="kb-assist bp-assist"><div class="kb-chat"><label>'+ic('ai')+'<input id="bp-ask" aria-label="课程设计助手" value="'+e(s.question)+'" maxlength="180" placeholder="'+e(hint)+'"></label><div>'+
  tool('添加参考内容','bpInsert','plus')+B(s.tab==='overall'?'学情建议':s.tab==='schedule'?'核对学时':'检查流程','bpAsk',{kind:s.tab==='overall'?'survey':'check'},'text')+
  '<span></span><small>本机规则 · 确认后写入</small>'+tool('生成建议','bpAsk','sendUp',{},'primary')+'</div></div></div>'
}
K.pages.design=v=>{
 const s=state(v)
 const tabs='<nav class="kb-tabs bp-tabs" aria-label="课程设计">'+tabNames.map(([tab,label,icon])=>current(B(label,'bpTab',{tab},'',icon),tab===s.tab)).join('')+'</nav>'
 const content=s.tab==='overall'?overall(v,s):s.tab==='schedule'?timetable(v,s):unit(v,s)
 const center='<div class="bp-page">'+heading(v,s)+content+'</div>'
 const tools=B('导出','bpFiles',{},'','bpFile')+B('保存设计','bpSave',{},s.tab==='unit'?'':'primary','save2')+(s.tab==='unit'?B('转入备课','bpPreview',{},'primary','arrow'):'')
 const undo=disable(B('撤销','bpUndo',{},'soft','undo'),!s.undo.length)
 const history=B('版本记录','bpHistory',{},'soft','time')
 if(!K.desktop.enabled(v.user))return tabs+'<div class="bp-touch">'+actions(tools)+'</div>'+center+
  actions(undo+history+B('设计检查','bpAsk',{kind:'check'},'soft','tick'))+assist(s)
 const panel=panels(['设计目录','设计检查'])+side(index(s))+side(checklist(v,s))+footer(undo+history)
 return {tabs,tools,center,panel,panelTitle:'课程设计目录与检查',assist:assist(s),status:'　·　仅教师可见，转入备课需确认'}
}
function close(){if($('#modal').open)$('#modal').close()}
function writeUnit(s){
 const r=itemOf(s)
 return s.plan.units[r.id]??={}
}
function flow(s){
 const o=writeUnit(s)
 return o.flow??=unitOf(s).flow
}
function edit(s,el){
 const [field,k]=el.dataset.bp.split('.')
 const val=el.type==='number'&&el.value!==''?Number(el.value):el.value
 if(field==='outline'){s.plan.outline[k]=val;s.anchor=k}
 else if(field==='row'){itemOf(s)[k]=val}
 else if(field==='minutes')s.plan.minutes=val
 else if(field==='unit')writeUnit(s)[k]=val
 else if(field==='step')flow(s)[s.step][k]=val
 else return
 mark(s)
}
function updateIndicators(v,s){
 if($('#bp-stats'))$('#bp-stats').outerHTML=stats(s)
 if($('#bp-clock')){
  const u=unitOf(s),required=D.minutesOf(s.plan,itemOf(s)),n=u.flow.reduce((t,x)=>t+(+x.minutes||0),0)
  $('#bp-clock').textContent=n+' / '+required+' 分钟'
  $('#bp-clock').classList.toggle('bp-pending',n!==required)
  const step=$('.bp-steps [aria-pressed=true]')
  if(step){step.querySelector('b').textContent=u.flow[s.step].title||'未命名';step.querySelector('span').textContent=(u.flow[s.step].minutes||0)+' 分'}
 }
 if($('.bp-index'))$('.bp-index').outerHTML=index(s)
 if($('.bp-checks'))$('.bp-checks').outerHTML=checklist(v,s)
 const button=$('[data-a=bpUndo]')
 if(button)button.disabled=!s.undo.length
 if($('.bp-scroll')){
  const r=itemOf(s),cols=$('.bp-scroll [aria-pressed=true]').children
  cols[1].textContent='第 '+r.week+' 周'
  cols[2].firstChild.textContent=r.topic||'待命名'
  cols[2].querySelector('small').textContent=[r.project,r.variant].filter(Boolean).join(' · ')
  cols[3].textContent=r.hours;cols[4].textContent=r.theory;cols[5].textContent=r.hours-r.theory
  $('[data-bp=focus]').selectedOptions[0].textContent=courseLabel(r,s.plan.rows.indexOf(r))
 }
}
K.enhance.design=v=>{
 const s=state(v),box=$('.bp-page'),ask=$('#bp-ask')
 ask.oninput=()=>{s.question=ask.value}
 ask.onkeydown=ev=>{if(!ev.isComposing&&ev.key==='Enter'){ev.preventDefault();H.bpAsk({})}}
 for(const x of box.querySelectorAll('details[data-bp-open]'))x.ontoggle=()=>{
  const k=x.dataset.bpOpen
  s.open.delete(x.open?'!'+k:k);s.open.add(x.open?k:'!'+k)
 }
 let snapshot=true
 box.addEventListener('focusin',ev=>{
  snapshot=true
  const x=ev.target.dataset.bp
  if(x?.startsWith('outline.'))s.anchor=x.split('.')[1]
 })
 box.oninput=ev=>{
  const el=ev.target
  if(!el.dataset.bp||el.tagName==='SELECT')return
  if(snapshot){remember(s);snapshot=false}
  edit(s,el)
  if(el.type==='number'||el.dataset.bp==='step.title'||el.dataset.bp==='row.topic')updateIndicators(v,s)
  else if($('[data-a=bpUndo]'))$('[data-a=bpUndo]').disabled=false
 }
 box.onchange=ev=>{
  const el=ev.target,k=el.dataset.bp
  if(!k)return
  if(k==='scope'){
   if(!K.discard()){el.value=s.scope;return}
   scopes.set(key(v,v.classId),el.value);repaint('top');return
  }
  if(k==='batch'){
   const next=el.value;el.value=s.src.basis.batch
   chooseBasis(v,s,next);return
  }
  if(k==='focus'){jumpTo(s,el.value,s.tab);return}
  if(el.tagName==='SELECT'){remember(s);edit(s,el)}
  updateIndicators(v,s)
 }
 if($('.bp-scroll')){const selected=$('.bp-scroll [aria-pressed=true]');$('.bp-scroll').scrollTop=selected.offsetTop-56}
 if(s.merge){s.merge=false;chooseBasis(v,s,s.batch)}
}
H.bpTab=({tab})=>{
 const s=state(),from=s.tab
 s.tab=tab
 repaint(from==='unit'&&tab==='schedule'?'#bp-details':'top')
}
H.bpPick=({id,tab})=>{close();const s=state();jumpTo(s,id,tab||s.tab)}
H.bpStage=({i})=>{state().step=i;repaint()}
H.bpAnchor=({key})=>{close();const s=state();s.anchor=key;s.tab='overall';repaint('#bp-'+key)}
H.bpFromSurvey=async({cid,id})=>{
 const q=K.view.campaigns.find(r=>r.id===id)
 if(!q?.targets.includes(cid)||!['open','paused','closed'].includes(q.status))return K.fail('请先选择已发放问卷和教学班。')
 if(!K.discard())return
 route={scope:cid,batch:id};K.ctx.classId=cid;K.ctx.roomId=''
 await K.jump('design',true)
}
H.bpUndo=()=>{
 const s=state(),prev=s.undo.pop()
 if(!prev)return
 Object.assign(s,prev);mark(s);repaint()
}
function swapped(list,i,dir){
 if(!list[i+dir])return
 const other=list[i+dir];list[i+dir]=list[i];list[i]=other
}
function changed(s,fn,target){
 remember(s);fn();mark(s);close();repaint(target)
}
const insights=globalThis.ClassInsights
const selectedItems=s=>{
 const q=K.view.campaigns.find(x=>x.id===s.batch)
 if(!q||s.scope!==K.view.classId||s.stale||s.conflict)throw Error('依据有变化，请先核对本班版本。')
 return insights.matrix(q,K.view.klass).items.filter(x=>x.n&&x.counts.length)
}
H.bpSelectEvidence=()=>{
 const s=state()
 if(s.stale)return H.bpBasis()
 const items=selectedItems(s)
 if(!items.length)return H.bpFindings()
 const q=s.src.survey
 show('选用分题依据',sub('《'+q.title+'》V'+q.version+' · '+s.src.title+' · '+q.submitted+'/'+q.total+' 人已交。仅追加勾选的选项统计，保留原文。')+
  form('bpAppendEvidence',items.map((x,i)=>K.check('stat'+i,x.summary,false)).join('')+
   K.area('reason','教学判断与调整建议','',340,true)+
   sub('请结合课前操作或作品验证。自评与学习习惯不直接定级。'),'追加到学生分析',{revision:K.view.revision,batch:s.batch,scope:s.scope}))
}
H.bpAppendEvidence=p=>{
 const s=state()
 if(K.view.revision!==p.revision||s.batch!==p.batch||s.scope!==p.scope)return K.fail('本班依据已更新，请重新选择。')
 const items=selectedItems(s).filter((x,i)=>p['stat'+i]===true)
 if(!items.length)return K.fail('请至少选择一条统计。')
 const a=s.src.survey,reason=M.need(p.reason,340)
 const text=[s.plan.outline.students.trim(),'《'+a.title+'》V'+a.version+' · '+a.submitted+'/'+a.total+' 人已交',...items.map(x=>x.summary),'教师判断　'+reason].filter(Boolean).join('\n')
 if(text.length>2200)return K.fail('学生分析超过 2200 字，请少选几条或先精简原文。')
 changed(s,()=>{s.plan.outline.students=text;s.tab='overall';s.anchor='students'},'#bp-students')
}
H.bpShift=()=>{
 const s=state(),rows=s.plan.rows,r=itemOf(s)
 if(s.stale)return H.bpBasis()
 const picks=rows.map((x,i)=>[x.id,courseLabel(x,i)+' · 理论 '+x.theory+' / 实践 '+(x.hours-x.theory)])
 show('本班调课',sub('适用 '+s.src.title+'。保持班级总学时、理论与实践总量不变。')+
  form('bpShiftPreview',K.select('from','调出课次',picks,r.id)+K.select('destination','调入课次',picks,rows[(rows.indexOf(r)+1)%rows.length].id)+
   pair(K.select('type','学时类型',[['practice','实践'],['theory','理论']],'practice'),input('amount','调整学时','1','number',2))+
   K.area('reason','本班调整理由','',200,true),'预览两次课',{rev:K.view.revision,scope:s.scope}))
}
function shifted(p){
 const s=state()
 if(s.stale||s.conflict||K.view.revision!==p.rev||s.scope!==p.scope)throw Error('班级或依据有更新，请重新预览。')
 return insights.moveHours(D,s.src,s.plan,{...p,to:p.destination})
}
H.bpShiftPreview=p=>{
 const s=state(),plan=shifted(p),item=plan.moves.at(-1)
 const before=D.total(s.plan),after=D.total(plan)
 const change=id=>{
  const r=s.plan.rows.find(x=>x.id===id),out=plan.rows.find(x=>x.id===id)
  return row('第 '+r.week+' 周 · '+r.topic,r.hours+' → '+out.hours+' 学时 · '+D.minutesOf(s.plan,r)+' → '+D.minutesOf(plan,out)+' 分钟')
 }
 show('核对本班调整',para(s.src.title+' · '+item.reason)+change(p.from)+change(p.destination)+
  row('总学时',before.hours+' → '+after.hours+'　理论 '+after.theory+' · 实践 '+after.practice)+
  sub('同步配平两份单元的流程时长。已保存的课次草稿和已发布版本保持原样。保存本班设计后生效。')+
  actions(B('取消','close',{},'soft')+B('采用本班调整','bpShiftApply',p,'primary')))
}
H.bpShiftApply=p=>{
 const s=state(),plan=shifted(p)
 changed(s,()=>{s.plan=plan;s.focus=p.destination;s.tab='schedule';s.step=0;s.open.add('moves')},'top')
}
H.bpMove=({dir})=>{
 const s=state(),rows=s.plan.rows,i=rows.indexOf(itemOf(s))
 if(!rows[i+dir])return
 changed(s,()=>{
  // Reorder the lesson in the timetable, keeping the original time slots.
  const prev=rows[i].week;rows[i].week=rows[i+dir].week;rows[i+dir].week=prev
  swapped(rows,i,dir)
 },'#bp-details')
}
H.bpAdd=({duplicate})=>{
 const s=state(),r=itemOf(s),rows=s.plan.rows
 if(rows.length>=120)return K.fail('已达到 120 个课次。')
 const i=rows.indexOf(r)+1,id=uid()
 const week=duplicate?r.week:Math.min(80,(+r.week||1)+1,rows[i]?.week||80)
 const a=duplicate?{...copy(r),id,variant:('副本 '+(r.variant||'')).trim().slice(0,80)}:
  {...D.makeRow(s.src,s.src.modules.find(m=>m.id===r.moduleId),id,week,r.hours,r.theory),topic:'新任务'}
 changed(s,()=>{
  rows.splice(i,0,a)
  if(duplicate&&s.plan.units[r.id])s.plan.units[id]=copy(s.plan.units[r.id])
  s.tab='schedule';s.focus=id;s.step=0
 },'#bp-details')
}
H.bpRemove=()=>{
 const s=state(),rows=s.plan.rows,i=rows.indexOf(itemOf(s))
 if(rows.length===1)return
 changed(s,()=>{delete s.plan.units[s.focus];rows.splice(i,1);s.focus=(rows[i]||rows.at(-1)).id;s.step=0},'#bp-details')
}
H.bpReset=({count})=>{
 const s=state()
 show('重新安排授课计划',para('按课标模块的学时比例分配 '+s.src.hours+' 学时，每周生成一次课。')+
  sub('将重建当前设计的授课计划和单元内容，保留整体设计、已建备课和发布记录。保存前可撤销。')+
  form('bpGenerate',input('weeks','实际授课周数',count||s.src.weeks,'number'),'确认重新排课'))
}
H.bpGenerate=({weeks})=>{
 const s=state(),w=M.number(weeks,1,Math.min(80,s.src.hours))
 if(!Number.isInteger(w))return K.fail('请填写整数周数。')
 const rows=D.detached({rows:D.schedule(s.src,w),units:{}},uid).rows
 changed(s,()=>{s.plan.rows=rows;s.plan.units={};s.tab='schedule';s.focus=rows[0].id;s.step=0},'top')
}
H.bpMoveStep=({dir})=>{
 const s=state()
 if(!unitOf(s).flow[s.step+dir])return
 changed(s,()=>{swapped(flow(s),s.step,dir);s.step+=dir})
}
H.bpRemoveStep=()=>{
 const s=state()
 if(unitOf(s).flow.length<=1)return
 changed(s,()=>{const f=flow(s);f.splice(s.step,1);s.step=Math.max(0,s.step-1)})
}
H.bpPlusStep=({peer})=>{
 const s=state(),u=unitOf(s)
 if(u.flow.length>=12)return K.fail('每次课最多 12 个环节。')
 const x={title:'新环节',kind:'其他活动',minutes:5,teacher:'',student:'',why:'',resource:''}
 if(peer)Object.assign(x,{title:'互评修订',kind:'互评修订',teacher:'展示量规，邀请学生指出一处可观察的证据。',student:'交换阶段稿，提出一条建议并据此修订。',why:'用同伴反馈检查任务和作品是否一致。'})
 changed(s,()=>{flow(s).splice(++s.step,0,x);s.tab='unit'},'#bp-stage')
}
H.bpBalance=()=>{
 const s=state(),u=unitOf(s),mins=D.minutesOf(s.plan,itemOf(s))
 if(!Number.isInteger(mins)||mins<u.flow.length||mins>2000)return K.fail('请先在授课计划中核对学时和分钟数。')
 const before=u.flow.map(x=>x.minutes),after=D.splitTime(mins,before.map(n=>Math.max(1,(+n||1)-1)))
 show('配平 '+mins+' 分钟',sub('按当前时长的比例调整，每个环节至少 1 分钟。活动、顺序和资源保持原样。')+
  u.flow.map((x,i)=>row(x.title,'',tag(before[i]+' → '+after[i]+' 分钟'))).join('')+B('采用时间分配','bpApplyTime',{after},'primary'))
}
H.bpApplyTime=({after})=>{
 const s=state()
 changed(s,()=>{flow(s).forEach((x,i)=>x.minutes=after[i]);s.tab='unit'})
}
function chooseBasis(v,s,batch,showAll=false){
 const src=D.source(v,s.scope,batch)
 const facts=src.survey?D.findings(src.survey):[]
 const intro=D.intro(src),basis=src.basis
 const same=D.sameBasis(s.basis,basis)
 const current=s.basis
 const report=b=>'课标 V'+b.edition+' · '+b.hours+' 学时 · '+(b.survey?'《'+b.survey.title+'》V'+b.survey.version+' · '+b.survey.submitted+' 人已交':'未引用问卷')
 const note=!same?row('原依据',report(current))+row('本次依据',report(basis)):''
 const lost=s.plan.rows.filter(r=>r.moduleId&&!src.modules.some(m=>m.id===r.moduleId))
 const text=lost.length?para('有 '+lost.length+' 次课的原模块已移除。采用新依据时会解除这些关联，保留任务和流程。','warn'):''
 const desc=showAll&&facts.length?facts.map(x=>para(x)).join('')+group('教学建议','')+D.advice(src.survey).map(x=>para(x)).join(''):para(intro)
 show(same?'学情建议':'核对设计依据',note+text+'<div class="bp-dialog">'+desc+'</div>'+
  sub('仅使用当前班已提交答卷的汇总。不会带入姓名、开放题原文、个人作品或暂存答卷。')+
  (s.plan.outline.students?'<details><summary>查看当前的学生分析</summary>'+para(s.plan.outline.students)+'</details>':'')+
  actions(B(!same?'只更新依据，保留原文':'保留原文','bpUseBasis',{batch,keep:true},'soft')+
   B('替换学生分析','bpUseBasis',{batch,keep:false},'primary')))
}
H.bpBasis=()=>{const s=state();chooseBasis(K.view,s,s.src.basis.batch)}
H.bpFindings=()=>{const s=state();chooseBasis(K.view,s,s.src.basis.batch,true)}
function unlinkRemoved(s,src){
 for(const r of s.plan.rows)if(r.moduleId&&!src.modules.some(m=>m.id===r.moduleId))r.moduleId=''
}
H.bpUseBasis=({batch,keep})=>{
 const s=state(),src=D.source(K.view,s.scope,batch)
 if(keep&&D.sameBasis(s.basis,src.basis))return close()
 changed(s,()=>{
  unlinkRemoved(s,src);s.batch=batch;s.basis=src.basis;s.src=src
  if(!keep){s.plan.outline.students=D.intro(src);s.tab='overall';s.anchor='students'}
 },keep?'':'#bp-students')
}
H.bpAdapt=()=>{
 const s=state(),base=K.view.designs.general
 if(!s.src.linked||!base)return
 show('沿用课程通用设计',para('将通用 V'+base.rev+' 的整体设计、授课计划和单元复制到「'+s.src.scopeName+'」，覆盖本页内容。')+
  sub('学生分析按本班当前依据重新起草。请核对班级学时和参考模块，通用原稿不变。')+
  B('复制到本班工作稿','bpCopyBase',{},'primary','bpCopy'))
}
H.bpCopyBase=()=>{
 const s=state()
 changed(s,()=>{
  s.plan=D.detached(K.view.designs.general.plan,uid);s.plan.outline.students=D.intro(s.src)
  unlinkRemoved(s,s.src);s.basis=s.src.basis;s.batch=s.basis.batch
  s.focus=s.plan.rows[0].id;s.step=0;s.tab='overall'
 },'top')
}
function versionSummary(entry){
 const a=D.total(entry.plan)
 return 'V'+entry.rev+' · '+day(entry.at)+' · '+entry.plan.rows.length+' 次课 · '+a.hours+' 学时 · 标准 V'+entry.basis.edition
}
H.bpHistory=()=>{
 const s=state(),x=saved(K.view,s.scope)
 show('设计版本记录',sub(s.src.scopeName+' · 保留最近三次保存。取回的内容先进入本页工作稿，再次保存会创建新版本。')+
  (x?[x,...x.history].map(v=>row('设计 V'+v.rev,versionSummary(v),B('取回','bpRestore',{rev:v.rev,confirmText:'取回该版作为当前工作稿？尚未保存的修改可用撤销找回。'},'soft','undo'))).join(''):para('还没有保存的版本。')))
}
H.bpRestore=({rev})=>{
 const s=state(),x=saved(K.view,s.scope),entry=[x,...x.history].find(y=>y.rev===rev)
 changed(s,()=>{
  s.plan=copy(entry.plan);s.batch=entry.basis.batch;s.basis=copy(entry.basis)
  s.focus=s.plan.rows[0].id;s.tab='overall';s.step=0
 },'top')
}
H.bpCompare=()=>{
 const s=state(),entry=saved(K.view,s.scope)
 const fields=D.outline.filter(([k])=>s.plan.outline[k]!==entry.plan.outline[k]).map(([k,label])=>'<details><summary>'+label+'</summary>'+row('本页',s.plan.outline[k])+row('另一设备',entry.plan.outline[k])+'</details>').join('')
 const desc=p=>p.rows.map(courseLabel).join('\n')
 const lessons=JSON.stringify([s.plan.minutes,s.plan.rows,s.plan.units])!==JSON.stringify([entry.plan.minutes,entry.plan.rows,entry.plan.units])
 show('核对不同版本',para('另一设备已保存 '+versionSummary(entry))+
  fields+(lessons?'<details><summary>授课计划或单元设计有变更</summary>'+row('本页课次',desc(s.plan))+row('另一设备课次',desc(entry.plan))+'</details>':'')+
  sub('可以先导出本页内容。保留本页后仍须手动保存，新版会留在版本记录里。')+actions(B('改用已保存版','bpOther',{confirmText:'放弃本页改动，载入已保存版本？'},'soft')+B('保留本页待保存','bpKeep',{rev:entry.rev},'primary')))
}
H.bpOther=()=>{close();K.dropDesign();repaint('top')}
H.bpKeep=({rev})=>{const s=state();s.rev=rev;mark(s);close();repaint('top')}
function validated(v,s,exporting=false){
 if(s.conflict&&!exporting)throw Error('请先核对另一台设备保存的版本。')
 if(s.stale)throw Error('课标或调研信息已变化，请先更新依据。')
 const p=D.parsePlan(s.plan,s.src),list=available(v,s)
 for(const r of p.rows)for(const x of p.units[r.id]?.flow||[]){
  if(x.resource&&!list.some(t=>t.id===x.resource))throw Error('第 '+r.week+' 周「'+x.title+'」的资料已不适用，请先替换或移除。')
 }
 return p
}
async function commit(prepare=false){
 const s=state(),v=K.view,plan=validated(v,s)
 const payload={scope:s.scope,rev:s.rev,batch:s.basis.batch,basis:s.basis,plan}
 if(prepare)Object.assign(payload,{unit:s.focus,planId:v.planId,confirm:true,structured:!!K.prepTrial})
 if(s.saving)return
 s.saving=true
 try{
  const result=await K.send(prepare?'design.prepare':'design.save',payload,prepare?'prep':'',prepare?'设计已保存，已建立新课次草稿':'课程设计已保存')
  if(result?.designRev){
   s.dirty=false
   if(prepare)copies.delete(key(v,s.scope))
  }
 }finally{s.saving=false}
}
H.bpSave=()=>commit()
H.bpPreview=()=>{
 const s=state(),v=K.view,p=validated(v,s)
 const lesson=D.toLesson(s.src,p,s.focus),r=itemOf(s),u=unitOf(s)
 if(!r.topic.trim()||!r.task.trim()||!r.outcome.trim()||!u.goal.trim()||!lesson.prompt||!lesson.task)return K.fail('请补齐主题、学习任务、成果、目标、问题与学生任务单。')
 if(u.flow.reduce((n,x)=>n+Number(x.minutes),0)!==lesson.minutes)return H.bpBalance()
 show('确认转入备课',(K.studio?.transfer(v,s.focus,s.scope)||'')+para(lesson.lesson)+'<div class="bp-dialog">'+row('课次流程 · '+lesson.minutes+' 分钟',lesson.flow.join('\n'))+
  row('观察问题',lesson.prompt)+row('学生任务单',lesson.task)+
  row('引用资源',lesson.resourceIds.map(id=>v.resources.find(r=>r.id===id).title).join('、')||'暂未引用')+'</div>'+
  sub('将保存本次设计，并另建课次草稿。原草稿「'+v.draft.lesson+'」可在课次草稿中找回。教师活动、评价依据、学情分析保留在教师端。')+
  sub('此操作不会发布。发布时再确认教学班和可见内容。')+actions(B('返回修改','close')+B('保存并新建备课草稿','bpConfirm',{rev:v.revision,unit:s.focus},'primary','arrow')))
}
H.bpConfirm=({rev,unit})=>{
 if(rev!==K.view.revision||state().focus!==unit)return K.fail('数据已更新，请重新预览。')
 return commit(true)
}
K.designPrep=v=>{
 const a=v.unitOrigin
 if(!a)return ''
 return '<details class="bp-origin"><summary>来自单元设计 V'+a.rev+' · 第 '+a.week+' 周 · '+e(a.topic)+'</summary>'+
  sub(a.label+' · 课标 V'+a.edition+' · 以下为转入时的教师参考，仅教师可见。')+row('单元目标',a.goal)+row('成果与评价',a.outcome+'\n'+a.rubric)+
  a.flow.map(x=>row(x.title+' · '+x.minutes+' 分钟 · '+x.kind,'教师　'+x.teacher+'\n学生　'+x.student+'\n意图　'+x.why)).join('')+
  (a.adjustment?'<details><summary>练习与分层支持</summary>'+row('练习设计',a.practice)+row('反馈方式',a.feedback)+row('基础支持',a.support)+row('拓展挑战',a.stretch)+row('课堂调整',a.adjustment)+'</details>':'')+
  B('打开对应设计','bpOrigin',{},'soft','bpFlow')+'</details>'
}
H.bpOrigin=async()=>{
 const a=K.view.unitOrigin
 if(!K.discard())return
 route={scope:a.scope,tab:'unit',id:a.id}
 if(a.scope!=='general'){K.ctx.classId=a.scope;K.ctx.roomId=''}
 await K.jump('design',true)
 if(itemOf(state()).id!==a.id)K.note('原单元已重新编排。现显示最新授课计划，原流程仍保留在备课草稿中。')
}
H.bpFiles=()=>{
 const s=state()
 validated(K.view,s,true)
 const choices=[['overall','九项设计 · 同步课标目标','Word'],['schedule','项目分配和周次安排','Word'],['excel','项目学时、周次明细两张表','Excel'],['unit',itemOf(s).topic,'Word'],['all','整体设计、授课计划、目录与 '+s.plan.rows.length+' 个单元','ZIP']]
 show('导出可编辑文件',sub(s.src.scopeName+' · '+stamp(s)+'。文件可能包含班级汇总与教师手写内容，请按教学权限保管。')+
  choices.map(([id,desc,label])=>row(F.names[id],desc,B(label,'bpDownload',{id},'soft','bpFile'))).join(''))
}
H.bpDownload=({id})=>{
 const v=K.view,s=state(),p=validated(v,s,true)
 const out=F.make(s.src,p,id,{unit:s.focus,label:stamp(s),resources:available(v,s)})
 const a=document.createElement('a'),url=URL.createObjectURL(out.blob)
 a.href=url;a.download=out.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
 K.note('已生成 '+out.name)
}
H.bpGuide=()=>{
 const s=state(),a=s.src.survey,r=itemOf(s),u=unitOf(s),items=D.guidance(s.src,r)
 if(s.stale)return H.bpBasis()
 if(!items.length)return H.bpFindings()
 const fields=items.map(x=>{
  const custom=Object.hasOwn(s.plan.units[r.id]||{},x.key)
  return '<section class="bp-dialog">'+K.check(x.key,x.label+(custom?' · 已编辑':''),!custom)+sub(x.reason)+para(x.body)+
   '<details><summary>对照当前内容</summary>'+para(u[x.key])+'</details></section>'
 }).join('')
 show('按本班学情调整',sub('《'+a.title+'》V'+a.version+' · 第 '+r.week+' 周 · '+r.topic)+
  form('bpGuidance',fields+sub('仅替换勾选的教师参考。保留教学流程、资源和学生任务，不为学生分组或定级。'),'用于本次课',{lesson:r.id,revision:K.view.revision}))
}
H.bpGuidance=p=>{
 const s=state(),r=itemOf(s)
 if(p.revision!==K.view.revision||p.lesson!==r.id||s.stale)return K.fail('依据或单元已有更新，请重新核对。')
 const picks=D.guidance(s.src,r).filter(x=>p[x.key]===true)
 if(!picks.length)return K.fail('请至少选择一项建议。')
 const reveal=x=>['practice','feedback'].includes(x.key)?'practice':'support'
 const target=reveal(picks[0])
 changed(s,()=>{
  s.tab='unit'
  const u=writeUnit(s)
  for(const x of picks){u[x.key]=x.body;s.open.add(reveal(x))}
 },'[data-bp-open="'+target+'"]')
 K.note('已采用 '+picks.length+' 项建议，可继续修改。')
}
H.bpInsert=()=>{
 const s=state()
 show('添加教学内容',
  row('课标目标','目标跟随本课程标准的执行版。',B('查看目标','bpAnchor',{key:'aim'},'soft','book'))+
  row('调研依据','对照已交答卷的班级汇总。',B('学情建议','bpFindings',{},'soft','kbSurvey'))+
  row('周次与任务','在选中课次后插入。',B('添加课次','bpAdd',{},'soft','plus'))+
  row('互评活动','为本次课增加互评修订。',B('查看建议','bpAsk',{kind:'peer'},'soft','group'))+
  row('知识库资源','按教学范围选择可用资源。',B('选择资源','bpResource',{},'soft','clip'))+
  row('本次课 · '+itemOf(s).topic,'查看所有课次的检查结果。',B('设计检查','bpAsk',{kind:'check'},'soft','tick')))
}
H.bpResource=()=>{
 const s=state();s.tab='unit';close();repaint('#bp-stage')
 $('[data-bp="step.resource"]')?.focus({preventScroll:true})
}
H.bpAsk=({kind})=>{
 const s=state(),raw=s.question.trim(),match=raw.match(/([0-9]{1,2})\s*周/)
 const action=kind||(match&&/排|计划|调整|生成/.test(raw)?'schedule':
  /调课|调出|调入/.test(raw)&&s.src.linked?'shift':/学情|调研|问卷|能力|习惯|学习模式/.test(raw)?'survey':/互评|小组/.test(raw)?'peer':
  /检查|核对|冲突|缺|纠错/.test(raw)?'check':/配平|时间|分配|分钟/.test(raw)?'balance':
  /资源|资料|引用/.test(raw)?'resource':/目标/.test(raw)?'goal':'')
 if(action==='shift')return H.bpShift()
 if(action==='survey')return s.tab==='unit'?H.bpGuide():H.bpFindings()
 if(action==='schedule')return H.bpReset({count:+match[1]})
 if(action==='check')return show('设计检查',checklist(K.view,s)+sub('仅核对时间、授权和填写缺口。教学内容和方法请自行确认。'))
 if(action==='balance')return H.bpBalance()
 if(action==='resource')return H.bpResource()
 if(action==='goal')return H.bpAnchor({key:'aim'})
 if(action==='peer')return show('建议增加互评修订',para('在「'+unitOf(s).flow[s.step].title+'」之后预留 5 分钟。教师展示评价依据，学生交换阶段稿，给出一条建议并修订。')+
  sub('添加后请核对时间。')+B('添加互评环节','bpPlusStep',{peer:true},'primary','plus'))
 show('课程设计助手',sub('本机规则支持学情汇总、课标目标、按周排课、配平时间、同伴互评、引用资源和设计检查。可以输入“按 12 周重新排课”或“检查课程设计”。')+
  actions(B('学情建议','bpFindings',{},'soft')+B('检查设计','bpAsk',{kind:'check'},'soft')+B('添加内容','bpInsert',{},'soft','plus')))
}
})(globalThis.Kickoff,globalThis.CourseDesign,globalThis.CourseDesignFiles)
