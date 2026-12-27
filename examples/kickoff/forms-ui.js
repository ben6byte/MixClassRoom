'use strict'
;(function(K,Q,L){
const {esc:e,btn:B,sub,para,tag,row,show,fields,go,opts,check,form,select,input,area,handlers:H,who,$,day}=K
const {side,panels,footer,tool}=K.desktop
Object.assign(paths,{qbUp:'M6 15l6-6 6 6',qbDown:'M6 9l6 6 6-6'})
const original=K.pages.inquiry,legacyMount=K.enhance.inquiry
const copies=new Map()
const copy=x=>structuredClone(x)
const key=v=>JSON.stringify([K.ctx.runId,v.user,v.course,v.classId])
const fresh=()=>({tab:'design',chat:null,focus:'',undo:[],redo:[],touched:false,campaign:'',target:'',student:'',pending:null,filter:'all'})
function state(v=K.view){
 const id=key(v)
 if(!copies.has(id))copies.set(id,fresh())
 const s=copies.get(id)
 if(v.user==='teacher'){
  if(!s.plan)s.plan=copy(v.formDrafts?.at(-1)||Q.starter(v.draft))
  const f=v.formDrafts.find(f=>f.id===s.plan.id)
  if(!s.touched&&s.plan.id&&f?.rev!==s.plan.rev){s.chat=null;s.plan=copy(f||v.formDrafts.at(-1)||Q.starter(v.draft));s.focus='';s.undo=[];s.redo=[]}
 }
 return s
}
const uid=()=> 'q'+crypto.randomUUID().replaceAll('-','').slice(0,15)
const selected=()=>state().plan.items.find(q=>q.id===state().focus)
const pressed=(b,is)=>b.replace('<button ','<button aria-pressed="'+!!is+'" ')
const disabled=(b,is)=>is?b.replace('<button ','<button disabled '):b
const list=(name,pairs,value,attrs='')=>'<select aria-label="'+e(name)+'" '+attrs+'>'+opts(pairs,value)+'</select>'
const dated=t=>t?new Date(Date.parse(t)+28800000).toISOString().slice(0,16).replace('T',' '):'无截止'
const localTime=t=>t?dated(t).replace(' ','T'):''
const utc=t=>t?new Date(t+':00+08:00').toISOString():''
const tint=q=>q.status==='open'?'green':q.status==='pending'||q.status==='paused'?'amber':''
const count=plan=>plan.items.filter(x=>x.type!=='section').length
const types=p=>p.order.filter(t=>!p.hidden.includes(t))
const tags=Object.freeze({single:'◉',multiple:'☑',dropdown:'▾',yesno:'✓',short:'T',long:'≡',number:'#',date:'日',rating:'★',scale:'1–5',matrix:'▦',rank:'↕',ability:'AI',section:'§'})
const pos=(p,i)=>p.items[i].type==='section'?'§':String(p.items.slice(0,i+1).filter(e=>e.type!=='section').length).padStart(2,'0')
const stamp=(s)=>s.touched?'有修改未保存':s.plan.id?'草稿已保存 · V'+s.plan.rev:'未保存的草稿'
const pack=(s)=>({plan:copy(s.plan),focus:s.focus})
const buffer=(a,x)=>{a.push(x);if(a.length>32)a.shift()}
function touched(){
 const s=state()
 s.touched=true;K.setDirty(true)
 const t=$('#q-save-state');if(t)t.textContent=stamp(s)
 const undo=$('button[data-a=qbUndo]');if(undo)undo.disabled=false
}
function before(){
 const s=state()
 buffer(s.undo,pack(s));s.redo=[];s.input=null;touched()
}
function paint(anchor,top=false){
 const y=$('main')?.scrollTop||0,w=window.scrollY,p=$('.dc-subpane:not([hidden])')?.scrollTop||0
 K.repaint()
 const main=$('main')
 if(main)main.scrollTop=top?0:y
 const side=$('.dc-subpane:not([hidden])');if(side)side.scrollTop=p
 window.scrollTo(0,top?0:w)
 if(anchor)requestAnimationFrame(()=>document.getElementById('item-'+anchor)?.scrollIntoView({block:'nearest'}))
}
K.formsDirty=()=>K.page==='inquiry'&&!!K.view&&!!(state().touched||state().pending?.dirty)
K.dropSurvey=()=>{if(K.page==='inquiry'&&K.view)copies.delete(key(K.view))}
const later=(id,fn)=>{if(id)document.getElementById(id)?.addEventListener('change',fn)}
const confirmDrop=()=>!K.formsDirty()||confirm('尚有未保存的内容，确认放弃这些修改？')
function usePlan(plan,modified=false){
 const s=state()
 Object.assign(s,{...fresh(),plan:copy(plan),touched:modified})
 $('#modal').close();paint('',true)
}
function scopeId(s,id){return s.plan.items.findIndex(q=>q.id===id)}
function newItem(q,anchor=state().focus){
 const s=state(),pos=scopeId(s,anchor)
 if(s.plan.items.length>=100)return K.fail('每份问卷最多 100 项。')
 if(q.type==='ability'&&s.plan.items.some(x=>x.type==='ability'))return K.fail('已有 AI 能力自评题，可以在原题中修改。')
 before()
 const next={...copy(q),id:uid()}
 s.plan.items.splice(pos>=0?pos+1:s.plan.items.length,0,next)
 s.focus=next.id
 $('#modal').close()
 paint(next.id)
 requestAnimationFrame(()=>{const t=$('.qb-active [data-prop=title]');t?.focus({preventScroll:true});t?.select()})
}
function move(id,index){
 const s=state(),from=scopeId(s,id),items=s.plan.items
 if(index<0||index>=items.length||from<0||from===index)return
 const next=[...items];next.splice(index,0,...next.splice(from,1))
 if(next.some((q,i)=>q.when&&!next.slice(0,i).some(a=>a.id===q.when.id)))return K.fail('请让条件题排在引用它的问题之前。')
 before();s.plan.items=next;paint(id)
}
function tile(type){
 return B(Q.types[type],'qbAdd',{type},'qb-type').replace('<span>','<i aria-hidden="true">'+tags[type]+'</i><span>')
}
function palette(v){
 const p=v.formPrefs
 return '<div class="qb-palette"><div class="qb-line"><b>添加题目</b>'+B('管理题型','qbPrefs',{},'text','tune')+'</div>'+
  '<div class="qb-pool">'+types(p).map(tile).join('')+'</div>'+
  sub(state(v).focus?'点击题型，插入到当前题下方。':'点击题型，添加到问卷末尾。')+
  '<div class="qb-line"><b>我的常用题</b><small>'+p.bank.length+' / 40</small></div>'+
  (p.bank.length?p.bank.map((x,i)=>B(x.label,'qbUseBank',{i},'qb-type','plus')).join(''):sub('编辑好一道题后，点「存为常用题」，可保留题目和选项供下次使用。'))+'</div>'
}
function tree(s){
 return '<div class="qb-tree">'+s.plan.items.map((q,i)=>pressed(B((pos(s.plan,i))+'  '+(q.title||'未命名问题'),'qbFocus',{id:q.id},'text'),q.id===s.focus)).join('')+'</div>'
}
function header(v,s){
 return '<div class="qb-heading"><div><h1>学情调研</h1><small id="q-save-state">'+e(stamp(s))+'</small></div><div class="qb-actions">'+
 list('切换问卷草稿',[...(!s.plan.id?[['','当前草稿']]:[]),...v.formDrafts.slice().reverse().map(x=>[x.id,x.title])],s.plan.id,'id="qb-draft"')+
 (!K.desktop.enabled(v.user)?B('管理题型','qbPrefs',{},'text','tune'):'')+B('新建问卷','qbNew',{},'soft','plus')+'</div></div>'
}
function cover(s){
 const p=s.plan
 return '<section class="qb-cover"><label><span>问卷标题</span><input id="qb-title" aria-label="问卷标题" data-meta="title" maxlength="80" value="'+e(p.title)+'" placeholder="填写问卷标题"></label>'+
 '<textarea aria-label="问卷说明" rows="2" data-meta="intro" maxlength="900" placeholder="填写调研目的、作答说明（选填）">'+e(p.intro)+'</textarea>'+
 '<div class="qb-line"><label class="qb-check"><input type="checkbox" data-meta="allowEdit" '+(p.allowEdit?'checked':'')+'>截止前允许修改答卷</label>'+
 '<div class="qb-actions">'+B('复制问卷','qbClone',{},'text')+
 (p.id?B('删除草稿','qbRemove',{},'text'):'')+'</div></div></section>'
}
function content(q,p,i,prefs){
 if(q.id!==state().focus){
  const details=q.type==='section'?q.help:q.type==='ability'?'可核对学习系统、学习游戏等作品证据':Q.choices.includes(q.type)?q.options.length+' 个选项'+(q.rows?' · '+q.rows.length+' 行':''):q.help
  return '<button class="qb-compact" type="button" data-a="qbFocus" data-p="'+e(JSON.stringify({id:q.id}))+'"><span class="qb-label">'+e(Q.types[q.type])+(q.required?' · 必答':'')+(q.when?' · 条件显示':'')+'</span><b>'+e(q.title||'点击编辑题目')+'</b>'+(details?'<small>'+e(details)+'</small>':'')+'</button>'
 }
 const kind=q.type
 const prop=(name,label,value=q[name],type='text',extra='')=>'<label><span>'+e(label)+'</span><input aria-label="'+e(label)+'" data-prop="'+name+'" type="'+type+'" '+extra+' value="'+e(value)+'"></label>'
 const group=(field,caption)=>'<div class="qb-options"><div class="qb-line"><b>'+caption+'</b>'+B('添加'+caption,'qbOption',{field,op:'add'},'text','plus')+'</div>'+
  q[field].map((v,j)=>'<div class="qb-opt"><small>'+(j+1)+'</small><input aria-label="'+caption+(j+1)+'" maxlength="150" data-list="'+field+'" data-at="'+j+'" value="'+e(v)+'">'+
    disabled(tool('上移'+caption,'qbOption','qbUp',{field,j,op:'up'}),j===0)+disabled(tool('下移'+caption,'qbOption','qbDown',{field,j,op:'down'}),j===q[field].length-1)+
    disabled(tool('删除'+caption,'qbOption','cross',{field,j,op:'remove'}),q[field].length<=(field==='rows'?1:2))+'</div>').join('')+'</div>'
 const sources=p.items.slice(0,i).filter(x=>Q.triggers.includes(x.type))
 const source=sources.find(x=>q.when?.id===x.id)
 const limit=(name,label)=>prop(name,label,q[name],'number','min="1"')
 const allowed=new Set([kind,...types(prefs)])
 return '<div class="qb-editor"><div class="qb-line">'+list('题目类型',[...allowed].map(x=>[x,Q.types[x]]),kind,'data-change-kind')+
  (kind==='section'?'':'<label class="qb-check"><input type="checkbox" data-prop="required" '+(q.required?'checked':'')+'>必答</label>')+'</div>'+
  '<textarea aria-label="编辑题目" rows="2" maxlength="320" data-prop="title" placeholder="'+(kind==='section'?'分节标题':'输入题目内容')+'">'+e(q.title)+'</textarea>'+
  '<textarea aria-label="答题提示" data-prop="help" rows="2" maxlength="520" placeholder="补充说明或答题提示（选填）">'+e(q.help)+'</textarea>'+
  (q.rows?group('rows','矩阵行'):'')+(kind==='ability'?'<div class="qb-ability iq-peak">'+q.options.map((v,j)=>'<label><span>'+(j<2?v:'第 '+(j-1)+' 档')+'</span><input aria-label="能力描述 '+(j+1)+'" maxlength="150" data-list="options" data-at="'+j+'" value="'+e(v)+'"></label>').join('')+sub('最高档须附可运行的学习系统或游戏、独立设计和测试改进证据，由教师核实。')+'</div>':q.options?group('options','选项'):'')+
  (kind==='multiple'?'<div class="qb-grid">'+limit('min','最少选几项')+prop('max','最多选几项（0 不限）',q.max,'number','min="0"')+'</div>':'')+
  (kind==='number'?'<div class="qb-grid">'+prop('min','最小值（可留空）',q.min,'number','step="any"')+prop('max','最大值（可留空）',q.max,'number','step="any"')+'</div>':'')+
  (q.limit?limit('limit','字数上限'):'')+
  (['scale','rating'].includes(kind)?limit('max','最高分（2 至 10）')+'<div class="qb-grid">'+prop('low','最低分说明')+prop('high','最高分说明')+'</div>':'')+
  (sources.length&&kind!=='section'?'<details class="qb-when" '+(q.when?'open':'')+'><summary>显示条件 · '+(q.when?'按前题答案':'始终显示')+'</summary>'+
   list('依据问题',[['','始终显示'],...sources.map(x=>[x.id,'当「'+x.title.slice(0,30)+'」选择…'])],q.when?.id,'data-source')+
   (source?list('触发选项',Q.optionsOf(source),q.when.equals,'data-trigger'):'')+'</details>':'')+
  '<div class="qb-actions">'+B('存为常用题','qbBankSave',{},'text')+B('复制','qbDuplicate',{id:q.id},'soft')+B('完成编辑','qbFocus',{id:''},'primary')+'</div></div>'
}
function design(v,s){
 const p=s.plan
 return header(v,s)+cover(s)+'<div class="qb-line qb-summary"><b>'+count(p)+' 道题 <small id="qb-required"> · '+p.items.filter(x=>x.required).length+' 道必答</small></b>'+
 '<div class="qb-actions">'+disabled(B('撤销','qbUndo',{},'text'),!s.undo.length)+disabled(B('重做','qbRedo',{},'text'),!s.redo.length)+B('添加题目','qbAddMenu',{},'soft','plus')+'</div></div>'+
 '<div class="qb-list">'+p.items.map((q,i)=>'<section id="item-'+q.id+'" class="qb-item '+(s.focus===q.id?'qb-active ':'')+(q.type==='section'?'qb-section':'')+'" data-ref="'+q.id+'">'+
 '<div class="qb-index" draggable="true" title="拖动调整顺序"><i aria-hidden="true">⠿</i>'+pos(p,i)+'</div>'+
 content(q,p,i,v.formPrefs)+'<div class="qb-moves">'+
 disabled(tool('上移题目','qbMove','qbUp',{id:q.id,dir:-1}),i===0)+disabled(tool('下移题目','qbMove','qbDown',{id:q.id,dir:1}),i===p.items.length-1)+
 tool('删除题目','qbDelete','cross',{id:q.id})+'</div></section>').join('')+'</div>'+
 (!p.items.length?K.blank('添加第一道题','可以从题型库开始，也可选用已有模板。',B('选择题型','qbAddMenu',{},'primary','plus')):'')+
 '<div class="qb-actions qb-bottom">'+B('末尾添加','qbAddMenu',{end:true},'soft','plus')+B('学生预览','qbPreview',{},'soft','person')+B('保存草稿','qbSave',{},'primary','save2')+'</div>'
}
function editBindings(v,s){
 const zone=$('.qb-designer')
 if(!zone)return
 later('qb-draft',event=>{
  if(!confirmDrop()){event.target.value=s.plan.id;return}
  const chosen=v.formDrafts.find(x=>x.id===event.target.value)
  if(chosen)usePlan(chosen)
 })
 const editor=$('.qb-editor')
 const q=selected()
 zone.oninput=ev=>{
  const a=ev.target,k=a.dataset
  if(!k.meta&&!k.prop&&!k.list)return
  if(s.input!==a){before();s.input=a}
  const val=a.type==='checkbox'?a.checked:a.type==='number'?(a.value===''?null:Number(a.value)):a.value
  if(k.meta)s.plan[k.meta]=val
  if(q&&k.prop)q[k.prop]=val
  if(q&&k.list){
   const was=q[k.list][Number(k.at)]
   if(k.list==='options')for(const item of s.plan.items)if(item.when?.id===q.id&&item.when.equals===was)item.when.equals=val
   q[k.list][Number(k.at)]=val
  }
  K.surveyChat.changed()
  if(k.prop==='required')$('#qb-required').textContent=' · '+s.plan.items.filter(i=>i.required).length+' 道必答'
 }
 if(editor&&q)editor.onchange=ev=>{
  const t=ev.target
  if(t.matches('[data-change-kind]')){
   if(t.value===q.type)return
   if(t.value==='ability'&&s.plan.items.some(x=>x.type==='ability')){t.value=q.type;return K.note('每份问卷保留一道 AI 能力自评题。')}
   if(s.plan.items.some(x=>x.when?.id===q.id)){t.value=q.type;return K.note('请先调整引用这道题的显示条件。')}
   if((q.options||q.rows)&&!confirm('换题型后将按新题型设置选项，保留题目文字和提示。继续吗？')){t.value=q.type;return}
   before()
   const next=Q.field(t.value,q.id,q.title)
   if(q.options&&next.options&&![t.value,q.type].includes('ability'))next.options=copy(q.options)
   next.required=q.required&&t.value!=='section';next.help=q.help||next.help
   if(q.when&&t.value!=='section')next.when=copy(q.when)
   s.plan.items[scopeId(s,q.id)]=next;paint(q.id)
  }else if(t.matches('[data-source]')){
   before()
   const x=s.plan.items.find(f=>f.id===t.value)
   if(x)q.when={id:x.id,equals:Q.optionsOf(x)[0]}
   else delete q.when
   paint(q.id)
  }else if(t.matches('[data-trigger]')){before();q.when.equals=t.value}
 }
 zone.ondragstart=ev=>{
  if(!ev.target.matches('.qb-index'))return
  ev.dataTransfer.setData('text/plain',ev.target.closest('[data-ref]').dataset.ref)
  ev.dataTransfer.effectAllowed='move'
 }
 zone.ondragover=ev=>{const el=ev.target.closest('[data-ref]');if(el){ev.preventDefault();el.classList.add('qb-over')}}
 zone.ondragleave=ev=>ev.target.closest('[data-ref]')?.classList.remove('qb-over')
 zone.ondrop=ev=>{
  const target=ev.target.closest('[data-ref]');if(!target)return
  ev.preventDefault();target.classList.remove('qb-over')
  move(ev.dataTransfer.getData('text/plain'),scopeId(s,target.dataset.ref))
 }
 K.surveyChat.mount(s,(plan,id,message)=>{
  if(s!==state()||s.tab!=='design')return
  const edited=Q.cleanPlan(plan)
  before()
  s.plan={...s.plan,...edited}
  s.focus=edited.items.some(q=>q.id===id)?id:''
  paint(s.focus)
  K.note(message||'已应用到草稿，可以撤销。保存后再决定是否发放。')
 },q=>{
  if(s!==state()||s.tab!=='design'||K.user!=='teacher')return
  if(!count(q))return K.fail('请先添加题目。')
  s.preview={q,values:{},review:true}
  preview(q,innerWidth<600)
 })
}
const templates=[['blank','空白问卷','自由添加题目与分节'],['entry','开课学情调研','课程目标、AI 应用、学习习惯与模式'],['ai','AI 应用能力','学习系统、游戏开发与证据核实'],['habit','学习习惯与模式','学习频率、学习方式与需求'],['feedback','课后反馈','评分、排序与改进意见']]
async function savePlan(){
 const s=state(),plan=Q.cleanPlan(s.plan)
 const r=await K.send('form.save',{id:s.plan.id,rev:s.plan.rev,plan},'','问卷草稿已保存')
 if(!r)return false
 const saved=K.view.formDrafts.find(q=>q.id===r.formId)
 if(!saved){K.note('已保存，请刷新查看。');return false}
 s.plan=copy(saved);s.touched=false;s.input=null;s.undo=[];s.redo=[]
 K.setDirty(false);paint()
 return true
}
function prefDialog(p){
 state().prefs=p
 const rows=p.order.map((id,i)=>'<div class="qb-setting"><label class="qb-check"><input type="checkbox" data-show="'+id+'" '+(!p.hidden.includes(id)?'checked':'')+'>'+e(Q.types[id])+'</label><div class="qb-actions">'+
 disabled(tool('上移题型','qbPrefMove','qbUp',{i,dir:-1}),i===0)+disabled(tool('下移题型','qbPrefMove','qbDown',{i,dir:1}),i===p.order.length-1)+'</div></div>').join('')
 show('管理题型','<div class="qb-settings">'+sub('勾选常用题型，调整右栏排列顺序。隐藏题型不会影响已有问题。')+rows+
 '<h3>我的常用题</h3>'+(p.bank.map((x,i)=>'<div class="qb-setting"><input aria-label="常用题名称 '+(i+1)+'" maxlength="42" data-name="'+i+'" value="'+e(x.label)+'">'+B('移除','qbForget',{i},'text')+'</div>').join('')||sub('在题目编辑区可将自定义题目和设置存入这里。'))+'</div>'+
 '<div class="qb-actions qb-stick">'+B('保存设置','qbPrefSave',{},'primary')+'</div>')
 $('.qb-settings').oninput=ev=>{
  const t=ev.target
  if(t.dataset.show)p.hidden=[...document.querySelectorAll('[data-show]:not(:checked)')].map(el=>el.dataset.show)
  if(t.dataset.name!=null)p.bank[Number(t.dataset.name)].label=t.value
 }
}
const prefsSave=async(p)=>{
 const r=await K.send('form.prefs',p,'','题型设置已保存')
 if(r)paint()
}
function undo(from,to){
 const s=state()
 if(!s[from].length)return
 buffer(s[to],pack(s));Object.assign(s,s[from].pop())
 s.input=null;touched();paint(s.focus)
}
Object.assign(H,{
 qbFocus({id}){const s=state();s.focus=id;s.input=null;paint(id)},
 qbMove({id,dir}){move(id,scopeId(state(),id)+dir)},
 qbAddMenu({end}){state().end=!!end;show('添加题目',palette(K.view))},
 qbAdd({type},el){newItem(Q.field(type,uid()),el?.closest('dialog')&&state().end?'':state().focus)},
 qbUndo(){undo('undo','redo')},qbRedo(){undo('redo','undo')},
 qbDuplicate({id}){newItem(state().plan.items.find(x=>x.id===id),id)},
 qbDelete({id}){
  const s=state(),p=s.plan,i=scopeId(s,id)
  if(i<0)return
  if(p.items.some(q=>q.when?.id===id))return K.note('请先移除后续题目对本题设置的显示条件。')
  if(!confirm('删除「'+(p.items[i].title||'未命名问题').slice(0,48)+'」？保存前可撤销。'))return
  before();p.items.splice(i,1);if(id===s.focus)s.focus='';paint()
 },
 qbOption({field,j,op}){
  const q=selected(),items=q[field]
  if(op==='add'&&items.length>=(field==='rows'?18:30))return K.note('已达到数量上限。')
  if(op==='remove'&&field==='options'&&state().plan.items.some(x=>x.when?.id===q.id&&x.when.equals===items[j]))return K.note('该选项已被后面的题目引用，请先修改显示条件。')
  before()
  if(op==='add')items.push('')
  else if(op==='remove')items.splice(j,1)
  else items.splice(j+(op==='up'?-1:1),0,...items.splice(j,1))
  paint()
  if(op==='add')requestAnimationFrame(()=>$('.qb-active [data-list="'+field+'"][data-at="'+(items.length-1)+'"]')?.focus())
 },
 qbNew(){show('新建问卷',templates.map(([kind,name,detail])=>row(name,detail,B('选用','qbCreate',{kind},'soft'))).join('')+sub('课程基础题依据当前课标生成。新建后所有题目均可修改和删除。'))},
 qbCreate({kind}){if(confirmDrop())usePlan(Q.starter(K.view.draft,kind),true)},
 qbClone(){const plan=copy(state().plan);plan.id='';plan.rev=0;plan.title=(plan.title.slice(0,71)+' · 副本');usePlan(plan,true)},
 qbRemove:async()=>{
  const p=state().plan
  if(!p.id||!confirm('删除当前草稿？已经发放的版本与答卷仍会保留。'))return
  if(await K.send('form.remove',{id:p.id,rev:p.rev,confirm:true},'','已删除草稿'))usePlan(K.view.formDrafts.at(-1)||Q.starter(K.view.draft))
 },
 qbSave:savePlan,
 qbPrefs(){prefDialog(copy(K.view.formPrefs))},
 qbPrefMove({i,dir}){const p=state().prefs;p.order.splice(i+dir,0,...p.order.splice(i,1));const y=$('#modal').scrollTop;prefDialog(p);$('#modal').scrollTop=y},
 qbForget({i}){const p=state().prefs;p.bank.splice(i,1);prefDialog(p)},
 qbPrefSave(){return prefsSave(state().prefs)},
 qbBankSave(){
  const q=Q.validateField(selected(),[],true)
  show('存为常用题',form('qbStore',input('label','显示名称',q.title.slice(0,42),'text',42)+sub('保留题型、选项和提示，不复制前题条件与答卷。'),'保存常用题'))
 },
 qbStore({label}){const p=copy(K.view.formPrefs);p.bank.push({label,question:copy(selected())});return prefsSave(p)},
 qbUseBank({i},el){newItem(K.view.formPrefs.bank[i].question,el?.closest('dialog')&&state().end?'':state().focus)},
})
// Publishing always snapshots the saved revision. The server rechecks times and audience.
function scheduleFields(a,b,mode){
 return '<div class="qb-times">'+(mode==='new'?select('mode','发放方式',[['now','立即发放'],['later','定时发布']],'now'):'')+
 (mode==='new'||mode==='scheduled'?'<label data-opening '+(mode==='new'?'hidden':'')+'><span>发布时间</span><input name="opens" type="datetime-local" value="'+localTime(a)+'"></label>':'')+
 '<label><span>截止时间（选填）</span><input type="datetime-local" name="closes" value="'+localTime(b)+'"></label>'+
 sub('均按北京时间（UTC+8）。不填截止时间时由教师手动结束。')+'</div>'
}
const findCampaign=id=>K.view.campaigns.find(x=>x.id===id)
const groupName=(v,id)=>v.classes.find(x=>x.id===id)?.name||'历史班级'
const itemsFor=q=>q.items.filter(f=>f.type!=='section')
function totals(q,v){
 let done=0,members=0,checked=0
 for(const id of q.targets){
  const team=v.classes.find(c=>c.id===id)?.members||[]
  const g=q.groups[id]
  members+=team.length;done+=team.filter(x=>g.answers[x]).length;checked+=team.filter(x=>g.checks[x]).length
 }
 return {done,members,checked}
}
function batch(q,v){
 const stateLabel=Q.statuses[q.status],n=totals(q,v)
 const perClass=q.targets.map(cid=>{
  const g=q.groups[cid],team=v.classes.find(c=>c.id===cid)?.members||[],label=Q.statuses[g.status||q.status]
  const tools=q.status==='open'?B(g.held?'恢复本班':'暂停本班','qbHold',{id:q.id,cid,pause:!g.held},'soft'):''
  return row(groupName(v,cid),label+' · '+team.filter(x=>g.answers[x]).length+' / '+team.length+' 份'+(g.held&&q.status!=='open'?' · 本班另有暂停设置':''),tools)
 }).join('')
 const command=(t,op)=>B(t,'qbManage',{op,id:q.id},'soft')
 const menu={pending:[['修改时间','times'],['取消排期','cancel']],open:[['修改截止','times'],['暂停回收','pause'],['结束回收','close']],paused:[['恢复回收','resume'],['修改截止','times'],['结束回收','close']],closed:[['重新开放','reopen']],cancelled:[]}
 return '<article class="qb-batch"><div class="qb-line"><b>'+e(q.title)+'</b>'+tag(stateLabel,tint(q))+'</div>'+
 sub('发放 V'+q.version+' · '+count(q)+' 道题 · '+q.targets.map(id=>groupName(v,id)).join('、'))+
 '<div class="qb-line">'+para('发布 '+dated(q.opens)+'　/　'+(q.closes?'截止 '+dated(q.closes):'手动收卷'))+
 '<b>'+n.done+' / '+n.members+' 份</b></div>'+perClass+
 '<div class="qb-actions">'+B('查看原卷','qbPreview',{id:q.id},'text')+B('另存草稿','qbFromBatch',{id:q.id},'text')+
 menu[q.status].map(([name,op])=>command((q.targets.length>1?'全部班 · ':'')+name,op)).join('')+
 (!['pending','cancelled'].includes(q.status)?B('回收分析','qbReport',{id:q.id},'primary','stats'):'')+'</div></article>'
}
function manageView(v,s){
 const listQ=v.campaigns.filter(q=>(s.filter==='all'||s.filter===q.status)&&(!s.classFilter||q.targets.includes(s.classFilter)))
 return '<div class="qb-heading"><h1>发放管理</h1><div class="qb-actions">'+
 list('按状态筛选',[['all','全部状态'],...Object.entries(Q.statuses)],s.filter,'id="qb-status"')+
 list('按班级筛选',[['','全部教学班'],...v.classes.map(x=>[x.id,x.name])],s.classFilter,'id="qb-class"')+'</div></div>'+
 sub('以下时间为北京时间。发放后题目和选项保留原版，修改草稿不影响这次调研。')+
 (listQ.length?listQ.reverse().map(q=>batch(q,v)).join(''):K.blank('没有符合条件的发放记录','先设计问卷，选择教学班和时间，再确认发放。',B('设计问卷','qbTab',{tab:'design'},'primary')))
}
Object.assign(H,{
 qbLaunch:async()=>{
  const v=K.view,s=state()
  if(!v.classes.length)return show('请先创建教学班',sub('问卷可以在分班前保存。发放时需要至少一个教学班。')+go('教学班管理','classes'))
  if(!count(s.plan))return K.note('请先添加至少一道题。')
  if((s.touched||!s.plan.id||s.plan.goal!==v.draft.goal)&&!(await savePlan()))return
  const p=s.plan
  show('发放问卷',row(p.title,count(p)+' 道题 · 草稿 V'+p.rev+(p.allowEdit?' · 允许修改答卷':' · 仅可提交一次'))+
   form('qbPublish','<div class="qb-publish"><b>接收教学班</b>'+K.view.classes.map((x,i)=>check('target'+i,x.name+' · '+x.term+' · '+x.members.length+' 人',x.id===v.classId)).join('')+
   sub('仅本班成员可见。发放期间新入班的学生也能填写。')+
   scheduleFields('','','new')+check('confirm','已核对问卷内容、班级与时间')+'</div>','确认发放',{id:p.id,rev:p.rev,classIds:K.view.classes.map(x=>x.id)}))
  const m=$('dialog [name=mode]');m.onchange=()=>{
   const timed=m.value==='later';$('dialog [data-opening]').hidden=!timed;$('dialog [name=opens]').required=timed
   $('dialog [type=submit]').textContent=timed?'确认定时发布':'确认发放'
  }
 },
 async qbPublish(p){
  const targets=p.classIds.filter((_,i)=>p['target'+i])
  if(!targets.length)return K.fail('请至少选一个教学班。')
  if(!p.confirm)return K.fail('请先核对并勾选确认。')
  if(p.mode==='later'&&!p.opens)return K.fail('请填写定时发布时间。')
  const opens=p.mode==='later'?utc(p.opens):''
  const r=await K.send('form.launch',{id:p.id,rev:p.rev,targets,opens,closes:utc(p.closes),confirm:p.confirm},'',opens?'已安排定时发布':'问卷已发放')
  if(r){Object.assign(state(),{tab:'manage',campaign:r.campaignId,filter:'all',classFilter:''});paint('',true)}
 },
 qbHold({id,cid,pause}){
  const q=findCampaign(id),title=pause?'暂停本班':'恢复本班'
  show(title+' · '+groupName(K.view,cid),para(q.title+' · V'+q.version)+sub('只调整该班，其他班保持原状态。已交卷与暂存内容保留，全部班的截止时间仍然有效。')+
   B('确认'+title,'form.hold',{id,classId:cid,pause,rev:q.rev,confirm:true,notice:'已更新本班回收状态'},'primary'))
 },
 qbManage({op,id}){
  const q=findCampaign(id),labels={pause:'暂停回收',resume:'恢复回收',cancel:'取消排期',close:'结束回收',reopen:'重新开放',times:'修改发放时间'}
  const detail={pause:'暂停后学生暂时不能提交。',resume:'恢复后允许学生继续作答。',cancel:'取消后学生不会收到此版本，草稿仍保留。',close:'立即停止提交，保留已收答卷。',reopen:'保留全部答卷，并按原设置重新接受提交。',times:'时间变更将应用到本次发放的全部教学班。'}
  show(labels[op],row(q.title,q.targets.map(i=>groupName(K.view,i)).join('、'))+
   form('qbControl',sub(detail[op])+(['times','reopen'].includes(op)?scheduleFields(q.opens,op==='reopen'?'':q.closes,q.status==='pending'?'scheduled':'edit'):'')+
   check('confirm','确认这项修改'),'确认'+labels[op],{op,id,rev:q.rev}))
 },
 async qbControl({id,rev,op,opens,closes,confirm}){return K.send('form.manage',{id,rev,op,opens:utc(opens),closes:utc(closes),confirm},'','已更新回收设置')},
 qbFromBatch({id}){
  if(!confirmDrop())return
  const q=findCampaign(id)
  usePlan({id:'',rev:0,title:(q.title.slice(0,72)+' · 副本'),intro:q.intro,items:copy(q.items),allowEdit:q.allowEdit},true)
 },
 qbReport({id,cid=''}){Object.assign(state(),{tab:'report',campaign:id,target:cid});paint('',true)}
})
function choice(label,field,v,multi=false,small=false){
 return '<label class="qb-answer-choice'+(small?' qb-tick':'')+'"><input type="'+(multi?'checkbox':'radio')+'" name="ans-'+e(field)+'" value="'+e(label)+'" '+(multi?v?.includes(label)?'checked':'':v===label?'checked':'')+'><span>'+e(label)+'</span></label>'
}
const answerNote=(q,mandatory=true)=>q.required&&mandatory?'<i class="qb-star">必答</i>':''
function fieldInput(q,v){
 const o=Q.optionsOf(q),sel=(name,options,value,attr)=>list(name,[['','请选择'],...options],value,attr)
 switch(q.type){
 case 'multiple':return sub('可多选 · 最少 '+q.min+' 项'+(q.max?'，最多 '+q.max+' 项':''))+o.map(x=>choice(x,q.id,v,true)).join('')
 case 'yesno':case 'single':return o.map(x=>choice(x,q.id,v)).join('')
 case 'scale':case 'rating':return '<div class="qb-scale">'+o.map(x=>choice(x,q.id,v,false,true)).join('')+'</div><div class="qb-line"><small>'+e(q.low||'1 分')+'</small><small>'+e(q.high||q.max+' 分')+'</small></div>'
 case 'dropdown':return sel(q.title,o,v,'data-value')
 case 'short':case 'date':case 'number':return '<input data-value type="'+(q.type==='short'?'text':q.type)+'" '+(q.type==='number'?'step="any"':'')+' maxlength="'+(q.limit||48)+'" aria-label="'+e(q.title)+'" value="'+e(v)+'">'+(q.type==='number'&&(q.min!=null||q.max!=null)?sub('范围 '+(q.min??'不限')+' 至 '+(q.max??'不限')):'')
 case 'long':return '<textarea data-value rows="4" maxlength="'+q.limit+'" aria-label="'+e(q.title)+'" placeholder="请填写，最多 '+q.limit+' 字">'+e(v)+'</textarea>'
 case 'matrix':return '<div class="qb-matrix">'+q.rows.map((x,j)=>fields(x,sel(x,q.options,v?.[j],'data-matrix="'+j+'"'))).join('')+'</div>'
 case 'rank':return sub('从上到下排列优先次序。调整顺序或确认当前排序。')+
  '<div data-rank>'+rankUI(q,v)+'</div>'
 case 'ability':return o.map(x=>choice(x,q.id,v?.level)).join('')+
  '<details class="qb-proof" '+(v?.piece||v?.level===o.at(-1)?'open':'')+'><summary>学习作品与开发证据</summary>'+
  fields('作品类型',sel('作品类型',L.artKinds,v?.piece,'data-proof="piece"'))+
  [['name','作品名称'],['purpose','自主设计与实现'],['demo','运行过程和学习反馈'],['change','测试、修改和复测记录']].map(([k,n])=>fields(n,'<textarea data-proof="'+k+'" rows="2" maxlength="'+(k==='name'?100:700)+'">'+e(v?.[k])+'</textarea>')).join('')+'</details>'
 default:return ''
 }
}
const rankUI=(q,v)=>(v||q.options).map((x,i)=>'<div class="qb-line"><span>'+(i+1)+'. '+e(x)+'</span><div class="qb-actions">'+disabled(tool('排序上移','qbRank','qbUp',{i,id:q.id,dir:-1}),i===0)+disabled(tool('排序下移','qbRank','qbDown',{i,id:q.id,dir:1}),i===q.options.length-1)+'</div></div>').join('')+B(v?'已确认排序':'确认当前排序','qbRank',{id:q.id},'soft')
function answerMarkup(q,values){
 return '<div class="qb-answer"><h2>'+e(q.title)+'</h2>'+para(q.intro)+
  q.items.map((f,i)=>f.type==='section'?'<div class="qb-divider" data-answer="'+f.id+'"><h3>'+e(f.title)+'</h3>'+sub(f.help)+'</div>':
  '<section class="qb-answer-unit" data-answer="'+f.id+'" tabindex="-1"><h3>'+pos(q,i)+'　'+e(f.title)+answerNote(f)+'</h3>'+
  (f.help?sub(f.help):'')+fieldInput(f,values[f.id])+'</section>').join('')+'</div>'
}
function watchAnswer(root,q,values,onChange){
 const refresh=()=>{
  const shown=new Set()
  for(const f of q.items){
   const el=root.querySelector('[data-answer="'+f.id+'"]')
   if(!el)continue
   el.hidden=!Q.visible(f,values,shown)
   if(!el.hidden)shown.add(f.id)
  }
 }
 root.oninput=ev=>{
  const el=ev.target,node=el.closest('[data-answer]');if(!node)return
  const id=node.dataset.answer,f=q.items.find(x=>x.id===id)
  if(f.type==='multiple')values[id]=[...node.querySelectorAll('input:checked')].map(x=>x.value)
  else if(f.type==='matrix')values[id]=[...node.querySelectorAll('[data-matrix]')].map(x=>x.value)
  else if(f.type==='ability'){
   const x=values[id]??={}
   x[el.dataset.proof||'level']=el.value
   if(x.level===f.options.at(-1))node.querySelector('details').open=true
  }else values[id]=el.value
  refresh();onChange()
 }
 root._move=(p,el)=>{
  const f=q.items.find(x=>x.id===p.id),v=values[p.id]??=[...f.options]
  if(p.dir)v.splice(p.i+p.dir,0,...v.splice(p.i,1))
  el.closest('[data-rank]').innerHTML=rankUI(f,v);onChange()
 }
 refresh()
}
function pendingFor(s,q){
 if(!s.pending||s.pending.id!==q.id||!s.pending.dirty&&(s.pending.rev!==(q.own?.rev||0)||s.pending.partialRev!==(q.draft?.rev||0))){
  s.pending={id:q.id,values:copy(q.draft?.values||q.own?.values||{}),rev:q.own?.rev||0,partialRev:q.draft?.rev||0,dirty:false}
 }
 return s.pending
}
// Keep the selected answer in memory during a pause or deadline transition.
K.surveyStatusChanged=(old,next)=>{
 if(K.page!=='inquiry'||!old.forms||!next.forms)return false
 const current=state(old).pending?.id
 if(!current)return false
 const before=old.forms.find(x=>x.id===current),after=next.forms.find(x=>x.id===current)
 return before?.status!==after?.status||before?.closes!==after?.closes
}
K.surveyNotice=(old,next)=>{
 const latest=next.forms?.findLast(x=>x.status==='open'&&!old.forms?.some(a=>a.id===x.id))
 if(!latest)return
 const s=state(next)
 if(s.notified===latest.id)return
 s.notified=latest.id
 K.note('收到新问卷 · '+latest.title+'，请前往「学情调研」')
}
function mySurvey(v,s){
 const forms=[...(v.forms||[])].reverse()
 const title=K.h('学情调研','结果仅供教师了解学情，不计入成绩。',v.surveys?.length?B('历史问卷','qbTab',{tab:'legacy'},'soft'):'')
 if(!forms.length)return title+K.blank('暂无已发放问卷','请确认已加入教学班。到达发布时间后，问卷会自动出现在这里。',go('查看课程','course'))
 const q=forms.find(x=>s.pending?.dirty&&x.id===s.pending.id)||forms.find(x=>x.id===s.student)||forms.find(x=>x.status==='open'&&!x.own)||forms[0]
 const can=q.status==='open'&&(!q.own||q.allowEdit)
 const selectBatch=fields('选择问卷',list('选择问卷',forms.map(x=>[x.id,x.title+' · V'+x.version+' · '+(x.status!=='open'?Q.statuses[x.status]:x.draft?'有暂存':x.own?'已提交':'待填写')]),q.id,'id="qb-student"'))
 const banner=tag(q.status!=='open'?Q.statuses[q.status]:q.own?'已提交':'待填写',tint(q))+
  (q.own?sub('已提交第 '+q.own.rev+' 版 · '+day(q.own.at)+(q.allowEdit?'，修改后需要再次提交。':'')):'')+
  (!can&&s.pending?.dirty&&s.pending.id===q.id?sub('回收已暂停或结束，未提交的内容暂留在本窗口。重新开放后可继续作答。'):'')+
  (q.draft?sub('有暂存的答案，尚未作为正式答卷提交。'):'')+sub(q.closes?'截至 '+dated(q.closes)+'（北京时间）':'由教师手动收卷')
 return title+'<div class="qb-learner">'+selectBatch+banner+
 (can?answerMarkup(q,pendingFor(s,q).values)+
 '<div class="qb-actions qb-student-end">'+B('暂存到账号','qbSubmit',{id:q.id,partial:true},'soft','save2')+B(q.own?'更新作答':'提交答卷','qbSubmit',{id:q.id},'primary','send')+'</div>':
 q.own?readAnswer(q,q.own.values):sub('当前暂不接受作答。'))+'</div>'
}
function preview(q,phone=false){
 const preview=state().preview
 show('学生预览','<div class="qb-line"><small>仅预览，填写内容不会提交</small><div class="qb-actions">'+
 pressed(B('电脑','qbDevice',{phone:false},'soft'),!phone)+pressed(B('手机','qbDevice',{phone:true},'soft'),phone)+'</div></div>'+
 '<div class="qb-preview '+(phone?'qb-phone':'')+'">'+answerMarkup(q,preview.values)+'</div>'+
 '<div class="qb-actions qb-stick">'+B('检查填写','qbValidate',{},'soft')+(preview.review?B('返回核对','sqBack',{},'primary'):B('完成预览','close',{},'primary'))+'</div>')
 watchAnswer($('dialog .qb-answer'),q,preview.values,()=>{})
}
Object.assign(H,{
 qbDevice({phone}){preview(state().preview.q,phone)},
 qbValidate(){const {q,values}=state().preview;Q.validateAnswers(q,values);$('#modal [role=alert]')?.remove();K.note('填写检查通过，预览未提交。')},
 qbPreview({id}={}){
  const s=state(),q=id?findCampaign(id):Q.cleanPlan(s.plan)
  if(!count(q))return K.fail('请先添加题目。')
  s.preview={q,values:{}};preview(q,innerWidth<600)
 },
 qbRank(p,el){el.closest('.qb-answer')._move(p,el)},
 async qbSubmit({id,partial}){
  const s=state(),q=K.view.forms.find(x=>x.id===id),pending=s.pending
  if(!q||!pending||pending.id!==id)return K.fail('请重新选择问卷。')
  let values
  try{values=Q.validateAnswers(q,pending.values,!!partial)}catch(e){
   const unit=q.items.find(f=>e.message.includes('「'+f.title.slice(0,26)+'」'))
   if(unit)document.querySelector('[data-answer="'+unit.id+'"]')?.focus()
   return K.fail(e.message)
  }
  if(!partial&&!confirm(q.allowEdit?'确认提交答卷？截止前可以修改。':'确认提交答卷？本次提交后不能修改。'))return
  const result=await K.send(partial?'form.partial':'form.answer',{id,values,rev:pending.rev,partialRev:pending.partialRev},'',partial?'已暂存，可换设备继续填写':'答卷已提交')
  if(result){s.pending=null;s.student=id;K.setDirty(false);paint('',true)}
 }
})
const valueText=(f,v)=>{
 if(v==null||v==='')return '未作答'
 if(f.type==='matrix')return v.map((x,i)=>f.rows[i]+' · '+(x||'未填')).join('；')
 if(f.type==='ability')return [v.level,v.piece,v.name,v.purpose,v.demo,v.change].filter(Boolean).join(' / ')
 if(Array.isArray(v))return v.join(f.type==='rank'?' › ':'、')
 return String(v)
}
function readAnswer(q,values){
 const shown=new Set()
 return '<div class="qb-read">'+q.items.map(f=>{
  if(!Q.visible(f,values,shown))return ''
  shown.add(f.id);if(f.type==='section')return '<h3>'+e(f.title)+'</h3>'
  return '<b>'+e(f.title)+'</b>'+para(valueText(f,values[f.id]))
 }).join('')+'</div>'
}
const choose=(v,s)=>v.campaigns.find(x=>x.id===s.campaign)||v.campaigns.at(-1)
function statsFor(q,v,s){
 const cid=q.targets.includes(s.target)?s.target:q.targets.includes(v.classId)?v.classId:q.targets[0]
 const group=q.groups[cid],people=v.classes.find(h=>h.id===cid)?.members||[]
 const names=people.filter(x=>group.answers[x]),answers=names.map(x=>group.answers[x].values)
 return {cid,group,people,names,answers}
}
function tally(q,list){
 const a=list.map(v=>v[q.id]).filter(x=>x!==undefined)
 if(!a.length)return sub('尚无有效作答')
 const bar=(label,n,base)=>'<div class="qb-stat"><span>'+e(label)+'</span><progress max="'+base+'" value="'+n+'"></progress><b>'+n+' 人</b></div>'
 const dist=(options,values)=>options.map(x=>bar(x,values.filter(y=>Array.isArray(y)?y.includes(x):y===x).length,Math.max(1,values.length))).join('')
 if(q.type==='matrix')return q.rows.map((r,i)=>'<details><summary>'+e(r)+'</summary>'+dist(q.options,a.map(y=>y[i]))+'</details>').join('')
 if(q.type==='number'){const mean=a.reduce((n,m)=>n+m,0)/a.length;return para('均值 '+mean.toFixed(2)+' · 最小值 '+Math.min(...a)+' · 最大值 '+Math.max(...a))}
 if(q.type==='rank')return sub('排在第一位的人数')+dist(q.options,a.map(y=>y[0]))
 if(q.type==='ability')return sub('学生自评，需教师核实')+dist(q.options,a.map(y=>y.level))
 if(Q.optionsOf(q).length)return (q.type==='multiple'?sub('本题可多选，各项人数相互独立。'):'')+dist(Q.optionsOf(q),a)
 return '<details><summary>查看 '+a.length+' 条文字或日期</summary>'+a.map(x=>para(x)).join('')+'</details>'
}
function reportView(v,s){
 const q=choose(v,s)
 if(!q)return K.blank('还没有发放记录','发放后可以查看各班答卷、分题统计和核实情况。',B('设计问卷','qbTab',{tab:'design'},'primary'))
 const {cid,group,people,names,answers}=statsFor(q,v,s)
 const checks=names.filter(user=>group.checks[user])
 const ai=q.items.find(f=>f.type==='ability')
 const top=checks.filter(user=>group.checks[user].level==='5').length
 const summary=ai?sub('AI 自评与核实分开记录。教师确认达到自主开发档的学生有 '+top+' 人。'):''
 const counters=[['应答人数',people.length],['已提交',names.length],['未提交',people.length-names.length],['已核对',checks.length]]
 const fmt=(q,i)=>'<article class="qb-batch"><h3>'+(i+1)+'　'+e(q.title)+'</h3>'+sub(Q.types[q.type]+' · '+answers.filter(v=>v[q.id]!==undefined).length+' 份有效作答')+tally(q,answers)+'</article>'
 return '<div class="qb-heading"><h1>回收分析</h1><div class="qb-actions">'+disabled(B('导出答卷 CSV','qbExport',{},'soft'),!names.length)+(cid&&['open','closed','paused'].includes(q.status)?B('学情分析','qbAnalyse',{cid,id:q.id},'soft','stats')+B('用于课程设计','bpFromSurvey',{cid,id:q.id},'primary','layers'):'')+'</div></div>'+
  '<div class="qb-grid">'+fields('发放版本',list('发放版本',[...v.campaigns].reverse().map(x=>[x.id,x.title+' · V'+x.version+' · '+Q.statuses[x.status]]),q.id,'id="qb-batch"'))+
  fields('查看教学班',list('查看教学班',q.targets.map(id=>[id,groupName(v,id)]),cid,'id="qb-target"'))+'</div>'+
  '<div class="iq-sums">'+counters.map(([label,n])=>'<div><small>'+label+'</small><b>'+n+'</b></div>').join('')+'</div>'+summary+
  '<section class="qb-batch"><h2>答卷记录</h2>'+
  (people.map(user=>{const a=group.answers[user],review=group.checks[user];return row(who(user),a?'第 '+a.rev+' 版 · '+day(a.at)+(review?' · 已核对':' · 待核对'):'尚未提交',a?B('查看答卷','qbInspect',{id:q.id,cid,user},'soft'):'')}).join('')||sub('当前班级还没有学生。'))+'</section>'+
  (answers.length?'<h2>分题统计</h2>'+itemsFor(q).map(fmt).join(''):sub('学生暂存的答案只对本人可见。'))
}
Object.assign(H,{
 qbInspect({id,cid,user}){
  const q=findCampaign(id),g=q.groups[cid],a=g.answers[user],r=g.checks[user]||{},ai=q.items.find(f=>f.type==='ability')
  const prior=g.history.filter(a=>a.user===user)
  show(who(user)+' · 答卷 V'+a.rev,sub('仅教师可见 · '+day(a.at))+readAnswer(q,a.values)+
   (prior.length?'<details><summary>历史提交与核实记录（'+prior.length+'）</summary>'+prior.map(x=>(x.prior?readAnswer(q,x.prior.values):'')+sub(x.check?.why||'未核实')).join('')+'</details>':'')+
   form('form.check',(ai?select('level','教师核实结果',[['待核实','暂不核定'],...ai.options.slice(2).map((x,i)=>[String(i+1),x])],r.level)+
   check('run','已核对独立设计和实现',r.run)+check('explain','已核对可运行的学习任务和反馈',r.explain)+check('iterate','已核对测试改进过程',r.iterate):'')+
   area('why','核实依据与教学建议',r.why||'',520,true)+sub('学生修改并提交后会转回待核对。'),'保存核实记录',{id,classId:cid,user,rev:a.rev,notice:'教师核实记录已保存'}))
 },
 qbExport(){
  const v=K.view,s=state(),q=choose(v,s),{cid,names,group}=statsFor(q,v,s),questions=itemsFor(q)
  if(!names.length||!confirm('将导出本班已提交答卷、姓名和教师核实记录，仅供教师使用。确认下载？'))return
  const data=[['班级','学生','问卷版本','提交时间（北京时间）','答卷版本',...questions.map(x=>x.title),'核实结果','核实依据'],
   ...names.map(n=>{const a=group.answers[n],r=group.checks[n]
   return [groupName(v,cid),who(n),q.version,dated(a.at),a.rev,...questions.map(f=>valueText(f,a.values[f.id])),r?.level||'',r?.why||'']})]
  const cell=x=>{let s=String(x??'');if(/^\s*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
  const url=URL.createObjectURL(new Blob(['\ufeff'+data.map(line=>line.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='学情调研-'+q.id+'-'+cid+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)
 }
})
H.qbTab=({tab})=>{
 const s=state()
 if(s.tab===tab)return
 if(tab==='legacy'&&!confirmDrop())return
 if(tab==='legacy'){s.touched=false;s.pending=null;s.plan=null}
 s.tab=tab;$('#modal').close();paint('',true)
}
H.qbAnalyse=({cid,id})=>{Object.assign(state(),{tab:'analysis',campaign:id,target:cid});paint('',true)}
function navigation(v,s){
 const defs=[['design','问卷设计','kbSurvey'],['manage','发放管理','send'],['report','回收分析','stats'],['analysis','学情分析','layers']]
 if(v.surveys?.length)defs.push(['legacy','历史问卷','time'])
 return '<nav class="kb-tabs qb-tabs" aria-label="学情调研">'+defs.map(([tab,t,i])=>pressed(B(t,'qbTab',{tab},'',i),tab===s.tab)).join('')+'</nav>'
}
function inquiry(v){
 const s=state(v)
 if(s.tab==='legacy'&&v.surveys?.length){
  const old=original(v),back=B('返回新版问卷','qbTab',{tab:'design'},'soft')
  if(typeof old==='string')return back+old
  return {...old,tabs:back+old.tabs}
 }
 if(v.user!=='teacher')return mySurvey(v,s)
 if(K.openInsights){
  Object.assign(s,{tab:'analysis',campaign:K.openInsights.id,target:K.openInsights.cid})
  K.openInsights=null
 }
 if(K.inquiryPart){
  const ix={base:0,ai:s.plan.items.findIndex(q=>q.type==='ability'),habits:s.plan.items.findIndex(q=>q.type==='matrix'),modes:s.plan.items.findIndex(q=>q.type==='multiple')}
  const f=s.plan.items[ix[K.inquiryPart]]
  if(f){s.focus=f.id;s.scrollTo=f.id}
  K.inquiryPart=''
 }
 const designer=s.tab==='design',tabs=navigation(v,s)
 const actions=designer?B('学生预览','qbPreview',{},'soft','person')+B('保存草稿','qbSave',{},'soft','save2')+B('发放问卷','qbLaunch',{},'primary','send'):B('设计问卷','qbTab',{tab:'design'},'primary','edit')
 const center='<div class="qb-page '+(designer?'qb-designer':'')+'">'+(designer?design(v,s):s.tab==='report'?reportView(v,s):s.tab==='analysis'?K.insightPanel(v,s,list):manageView(v,s))+'</div>'
 const assist=designer?K.surveyChat.composer(s):''
 if(!K.desktop.enabled(v.user))return tabs+'<div class="qb-actions qb-mobile">'+actions+'</div>'+center+assist
 const panel=designer?panels(['题型库','问卷目录'])+side(palette(v))+side(tree(s))+footer(B('选用模板','qbNew',{},'soft')+B('发放设置','qbLaunch',{},'primary')):''
 return {tabs,center,tools:actions,panelTitle:'问卷题型与目录',panel,assist,status:'　·　独立于课次发布，结果不计入成绩'}
}
K.pages.inquiry=inquiry
K.enhance.inquiry=()=>{
 const v=K.view,s=state(v)
 if(s.tab==='legacy')return legacyMount?.()
 if(v.user==='teacher'){
  if(s.tab==='design')editBindings(v,s)
  if(s.scrollTo){const id=s.scrollTo;s.scrollTo='';requestAnimationFrame(()=>document.getElementById('item-'+id)?.scrollIntoView({block:'start'}))}
  for(const [id,field] of [['qb-status','filter'],['qb-class','classFilter'],['qb-batch','campaign'],['qb-target','target']])later(id,ev=>{
   s[field]=ev.target.value;if(field==='campaign')s.target='';paint()
  })
 }else{
  later('qb-student',ev=>{
   if(!confirmDrop()){ev.target.value=s.pending.id;return}
   s.pending=null;s.student=ev.target.value;paint('',true)
  })
  const answer=$('main .qb-answer'),t=s.pending
  if(answer&&t){
   const q=v.forms.find(a=>a.id===t.id)
   watchAnswer(answer,q,t.values,()=>{t.dirty=true;K.setDirty(true)})
  }
 }
}
})(globalThis.Kickoff,globalThis.MixSurvey,globalThis.CourseLibrary)
