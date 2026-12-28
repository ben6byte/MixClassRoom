/* Survey definitions, publication snapshots and answer validation are shared by
 * the hosted Worker and the offline application. All timestamps are instants. */
'use strict'
;(function(global){
const L=typeof module==='object'&&module.exports?require('./library-core.js'):global.CourseLibrary
const types={single:'单选题',multiple:'多选题',dropdown:'下拉选择',yesno:'判断题',short:'填空题',long:'问答题',number:'数字题',date:'日期题',scale:'量表题',rating:'星级评分',matrix:'矩阵单选',rank:'排序题',ability:'AI 能力自评',section:'分节说明'}
const choices=['single','multiple','dropdown','matrix','rank','ability']
const triggers=['single','multiple','dropdown','yesno','scale','rating','ability']
const fieldTypes=Object.keys(types)
const statuses={pending:'定时发布',open:'回收中',paused:'已暂停',closed:'已结束',cancelled:'已取消'}
const check=(x,m)=>{if(!x)throw Error(m)}
const text=(v,max,required=false)=>{const t=v==null?'':v;check(typeof t==='string'&&t.trim().length<=max,'内容格式不正确或超过 '+max+' 字。');check(!required||t.trim(),'请填写完整的题目与设置。');return t.trim()}
const unique=a=>new Set(a).size===a.length
const integer=(v,a,b)=>{check(Number.isInteger(v)&&v>=a&&v<=b,'请填写 '+a+' 到 '+b+' 之间的整数。');return v}
const record=x=>x&&typeof x==='object'&&!Array.isArray(x)
const isoString=(v,allowBlank=true)=>{
 if(!v&&allowBlank)return ''
 check(typeof v==='string'&&Number.isFinite(Date.parse(v))&&/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(v),'请核对日期和时间。')
 return new Date(v).toISOString()
}
function field(type,id,title=''){
 check(fieldTypes.includes(type),'不支持这种题型。')
 const f={id,type,title,help:'',required:false}
 if(choices.includes(type))f.options=['选项一','选项二','选项三']
 if(type==='matrix')f.rows=['项目一','项目二']
 if(type==='multiple'){f.min=1;f.max=0}
 if(type==='number'){f.min=null;f.max=null}
 if(type==='rating'||type==='scale'){f.max=5;f.low='';f.high=''}
 if(type==='short'||type==='long')f.limit=type==='short'?100:500
 if(type==='ability'){
  f.options=['暂不确定',...L.stages.map(x=>x[0])]
  f.help='按目前能独立完成的最高水平作答。选择最高档时，请补充学习系统或学习游戏的设计、运行和改进证据。'
 }
 return f
}
function starter(d,kind='entry'){
 let i=0
 const list=[],add=(type,title,extra)=>list.push({...field(type,'q'+(++i),title),...extra})
 if(kind==='entry'){
  add('section','课程基础',{help:'结合自己的实际经历回答，暂时不能确定的选答题可以留空。'})
  add('long','你接触过哪些与本课程相关的任务或工具？')
  L.questions(d).forEach((t,j)=>add('long',t,{help:L.formTitles[j]+' · '+(d.goal?.split('\n')[j]||'结合实际经历说明。').slice(0,190)}))
  add('short','学习这门课，你最需要哪些支持？')
 }
 if(['entry','ai'].includes(kind)){
  add('section','AI 应用能力')
  add('ability','你目前能独立完成哪类 AI 学习任务？',{required:true})
  add('long','你如何判断 AI 给出的内容是否可靠？请举一例。')
  add('long','有没有借助 AI 完成过一项学习任务？请说明自己做了哪些工作。')
 }
 if(['entry','habit'].includes(kind)){
  add('section','学习习惯与学习模式')
  add('matrix','近 14 天，你有多少天做过以下事情？',{options:[...L.frequency],rows:[...L.habits],required:true})
  add('single','你通常在什么时间学习？',{options:[...L.timeSlots]})
  add('dropdown','单次学习通常持续多久？',{options:[...L.lengthSlots]})
  add('single','遇到困难时，你通常先做什么？',{options:[...L.obstacles]})
  add('multiple','平时最常使用哪些学习方式？',{options:[...L.modes],required:true})
  add('multiple','希望在本课尝试哪些学习方式？',{options:[...L.modes],required:true})
  add('long','你还希望教师了解什么？')
 }
 if(kind==='feedback'){
  add('rating','这次课的内容对你有多大帮助？',{low:'帮助很小',high:'帮助很大',required:true})
  add('rank','请把最希望增加的环节排在前面。',{options:['教师示范','动手实践','小组交流','个别指导']})
  add('long','还有什么问题希望下次课解决？')
 }
 const names={entry:'开课学情调研',habit:'学习习惯与模式',ai:'AI 应用能力调研',feedback:'课后反馈',blank:'未命名问卷'}
 return {id:'',rev:0,title:kind==='blank'?names.blank:(d.name+' · '+names[kind]).slice(0,80),
  intro:kind==='entry'?'请按真实学习经历作答，结果仅用于调整教学，不计入成绩。':'',items:list,allowEdit:true}
}
function optionsOf(q){
 if(q.type==='yesno')return ['是','否']
 if(['scale','rating'].includes(q.type))return Array.from({length:q.max},(_,i)=>String(i+1))
 return q.options||[]
}
function validateField(v,previous=[],standalone=false){
 check(record(v)&&typeof v.id==='string'&&/^q[a-zA-Z0-9_-]{1,47}$/.test(v.id)&&!previous.some(q=>q.id===v.id),'题目编号异常，请重新打开。')
 const f=field(v.type,v.id,text(v.title,320,true))
 f.help=text(v.help,520)
 f.required=f.type!=='section'&&v.required===true
 const many=(items,label,min=2,max=30)=>{
  check(Array.isArray(items)&&items.length>=min&&items.length<=max,label+'数量应为 '+min+' 至 '+max+'。')
  const data=items.map(s=>text(s,150,true))
  check(unique(data),label+'不可重复。')
  return data
 }
 if(choices.includes(f.type))f.options=many(v.options,'选项',2,30)
 if(f.type==='ability'){
  check(f.options.length===7&&!previous.some(x=>x.type==='ability'),'每份问卷保留一道 AI 能力自评题，含暂不确定、尚未尝试和五档能力。')
 }
 if(f.type==='matrix')f.rows=many(v.rows,'矩阵行',1,18)
 if(f.type==='multiple'){
  f.min=integer(v.min??1,1,f.options.length);f.max=integer(v.max??0,0,f.options.length)
  check(!f.max||f.min<=f.max,'最少选择数不能大于最多选择数。')
 }
 if(f.type==='number'){
  for(const k of ['min','max']){check(v[k]==null||Number.isFinite(v[k]),'请输入有效的数值范围。');f[k]=v[k]??null}
  check(f.min===null||f.max===null||f.min<=f.max,'最低数值超过最高数值。')
 }
 if(['scale','rating'].includes(f.type)){
  f.max=integer(v.max,2,10);f.low=text(v.low,36);f.high=text(v.high,36)
 }
 if(['short','long'].includes(f.type))f.limit=integer(v.limit,1,f.type==='short'?300:2000)
 if(!standalone&&v.when){
  const src=previous.find(x=>x.id===v.when.id)
  check(src&&triggers.includes(src.type)&&optionsOf(src).includes(v.when.equals),'「'+f.title.slice(0,22)+'」的显示条件须引用前面的有效选项。请调整顺序或条件。')
  f.when={id:src.id,equals:v.when.equals}
 }
 return f
}
function cleanPlan(v){
 check(record(v)&&Array.isArray(v.items)&&v.items.length<=100,'每份问卷最多 100 项。')
 const out={title:text(v.title,80,true),intro:text(v.intro,900),items:[],allowEdit:v.allowEdit===true}
 for(const x of v.items)out.items.push(validateField(x,out.items))
 check(JSON.stringify(out).length<=58000,'问卷内容过长，请拆成多份。')
 return out
}
const has=(raw,what)=>Array.isArray(raw)?raw.includes(what):record(raw)?raw.level===what:raw===what
function visible(q,values,shown){
 return !q.when||shown.has(q.when.id)&&has(values[q.when.id],q.when.equals)
}
function validateAnswers(spec,values,partial=false){
 check(record(values),'作答格式有误。')
 const out={},shown=new Set()
 for(const q of spec.items){
  if(!visible(q,values,shown))continue
  shown.add(q.id)
  if(q.type==='section')continue
  const v=values[q.id],opt=optionsOf(q),title='「'+q.title.slice(0,26)+'」'
  const missing=v==null||typeof v==='string'&&!v.trim()||Array.isArray(v)&&!v.length||q.type==='ability'&&!v?.level
  if(missing){check(partial||!q.required,'请完成'+title+'。');continue}
  if(q.type==='short'||q.type==='long')out[q.id]=text(v,q.limit)
  else if(q.type==='number'){
   const x=Number(v)
   check((typeof v==='number'||typeof v==='string'&&/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v.trim()))&&Number.isFinite(x)&&(q.min==null||q.min<=x)&&(q.max==null||q.max>=x),title+'超出数值范围。')
   out[q.id]=x
  }else if(q.type==='date'){
   check(typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,title+'日期无效。')
   out[q.id]=v
  }else if(q.type==='multiple'||q.type==='rank'){
   check(Array.isArray(v)&&unique(v)&&v.every(x=>opt.includes(x)),title+'含无效或重复选项。')
   if(q.type==='rank')check(v.length===opt.length,title+'请完成全部排序。')
   else check((partial||v.length>=q.min)&&(!q.max||v.length<=q.max),title+'请选择 '+q.min+' 至 '+(q.max||opt.length)+' 项。')
   out[q.id]=[...v]
  }else if(q.type==='matrix'){
   check(Array.isArray(v)&&v.length===q.rows.length&&v.every(x=>opt.includes(x)||(!q.required||partial)&&x===''),title+'请核对每一行。')
   if(v.some(Boolean))out[q.id]=[...v]
  }else if(q.type==='ability'){
   check(record(v)&&opt.includes(v.level),title+'请核对自评分档。')
   const a={level:v.level}
   for(const key of ['piece','name','purpose','demo','change'])a[key]=text(v[key],key==='name'?100:700)
   check(!a.piece||L.artKinds.includes(a.piece),'请选择作品类型。')
   out[q.id]=a
  }else{check(opt.includes(v),title+'请选择有效选项。');out[q.id]=v}
 }
 check(JSON.stringify(out).length<=24000,'作答过长，请精简文字。')
 return out
}
function status(q,at){
 if(q.cancelled)return 'cancelled'
 if(q.stopped||q.closes&&at>=q.closes)return 'closed'
 if(q.paused)return 'paused'
 if(at<q.opens)return 'pending'
 return 'open'
}
// A class can pause within a campaign window. A global pause or deadline
// always wins. A class cannot accidentally resume another class's intake.
function classStatus(q,id,at){
 const phase=status(q,at)
 return phase==='open'&&q.groups[id]?.held?'paused':phase
}
function faculty(c,at){
 return {formDrafts:c.formDrafts||[],formPrefs:c.formPrefs||{order:fieldTypes,hidden:[],bank:[],rev:0},
  // Unsubmitted answers are private on the server. Do not include them in
  // a teacher response, even if a client happens to hide them in the report.
  campaigns:(c.campaigns||[]).map(q=>({...q,status:status(q,at),
   groups:Object.fromEntries(q.targets.map(id=>{
    const {answers,checks,history}=q.groups[id]
    const g=q.groups[id]
    return [id,{answers,checks,history,held:g.held||'',status:classStatus(q,id,at),scopeRev:g.scopeRev||q.rev}]
   }))}))}
}
function learner(c,k,user,at){
 if(!k?.members.includes(user))return {}
 const forms=[]
 for(const f of c.campaigns||[]){
  if(!f.targets.includes(k.id)||at<f.opens||f.cancelled)continue
  const group=f.groups[k.id],s=classStatus(f,k.id,at),own=group.answers[user]||null
  forms.push({id:f.id,title:f.title,version:f.version,intro:f.intro,
   opens:f.opens,closes:f.closes,status:s,allowEdit:f.allowEdit,
   items:s==='open'||own?f.items:[],own,draft:s==='open'?group.drafts[user]||null:null})
 }
 return {forms}
}
function install(M){
 M.extend(({teacher,student,action,c,d,k,uid,user,data:p,at,result})=>{
  if(!action.startsWith('form.'))return false
  const command=action.slice(5)
  if(['answer','partial'].includes(command)){student();check(k?.members.includes(user),'仅本班学生可以作答。')}
  else teacher()
  const plans=c.formDrafts??=[],sent=c.campaigns??=[]
  const lookup=(list,id)=>{const a=list.find(x=>x.id===id);check(a,'没有找到这份问卷，请刷新后重试。');return a}
  const same=(a,r)=>check(a.rev===r,'问卷已有更新，请刷新后核对，原内容不会被覆盖。')
  if(command==='prefs'){
   const f=c.formPrefs||{rev:0};same(f,p.rev)
   const {order,hidden,bank}=p
   for(const a of [order,hidden])check(Array.isArray(a)&&unique(a)&&a.every(x=>fieldTypes.includes(x)),'题型设置无效。')
   check(order.length===fieldTypes.length&&hidden.length<order.length,'至少保留一种常用题型。')
   check(Array.isArray(bank)&&bank.length<=40,'常用题最多 40 项。')
   const items=bank.map(x=>({label:text(x.label,42,true),question:validateField(x.question,[],true)}))
   check(unique(items.map(x=>x.label)),'常用题名称不能重复。')
   c.formPrefs={rev:f.rev+1,order:[...order],hidden:[...hidden],bank:items}
   return true
  }
  if(command==='save'){
   const spec=cleanPlan(p.plan)
   let f
   if(p.id){f=lookup(plans,p.id);same(f,p.rev)}
   else{check(plans.length<50,'本课最多保留 50 份草稿。');f={id:uid('form'),rev:0,created:at};plans.push(f)}
   Object.assign(f,spec,{rev:f.rev+1,modified:at,goal:d.goal||''})
   result.formId=f.id;result.formRev=f.rev
   return true
  }
  if(command==='remove'){
   const f=lookup(plans,p.id);same(f,p.rev)
   check(p.confirm===true,'请确认删除草稿。');plans.splice(plans.indexOf(f),1);return true
  }
  if(command==='launch'){
   const f=lookup(plans,p.id);same(f,p.rev)
   check(p.confirm===true&&f.items.some(q=>q.type!=='section'),'请添加问题，并确认问卷与发放范围。')
   check(f.goal===(d.goal||''),'课程目标已变化，请核对题目并重新保存。')
   const ids=p.targets
   check(Array.isArray(ids)&&ids.length>=1&&unique(ids)&&ids.every(i=>c.classes.some(t=>t.id===i)),'请选择本课有效的教学班。')
   const opens=p.opens?isoString(p.opens):at,closes=isoString(p.closes)
   check(!p.opens||opens>at,'定时发布须晚于当前时间。可改为立即发布。')
   check(!closes||closes>opens,'截止时间须晚于发布时间。')
   check(!sent.some(x=>x.formId===f.id&&x.formRev===f.rev&&x.targets.some(i=>ids.includes(i))&&['open','paused','pending'].includes(status(x,at))),'这份草稿的相同版本已在所选班级发放或排期。')
   const record={...M.copy(f),id:uid('batch'),formId:f.id,formRev:f.rev,rev:1,
    version:1+sent.filter(q=>q.formId===f.id).length,at,opens,closes,targets:[...ids],
    groups:Object.fromEntries(ids.map(id=>[id,{answers:{},checks:{},drafts:{},history:[]}]))}
   sent.push(record);result.campaignId=record.id
   return true
  }
  const q=lookup(sent,p.id)
  const phase=status(q,at)
  if(command==='hold'){
   same(q,p.rev)
   check(p.confirm===true&&q.targets.includes(p.classId)&&phase==='open','请核对本班与回收时间。')
   const g=q.groups[p.classId]
   check(p.pause===!g.held,'本班发放状态已变化，请刷新核对。')
   for(const id of q.targets)q.groups[id].scopeRev??=q.rev
   g.held=p.pause?at:''
   g.scopeRev=++q.rev;q.modified=at
   return true
  }
  if(command==='manage'){
   same(q,p.rev);check(p.confirm===true&&phase!=='cancelled','请核对当前发放状态。')
   switch(p.op){
    case 'cancel':check(phase==='pending','仅能取消未到期的排期。');q.cancelled=at;break
    case 'pause':check(phase==='open','问卷当前不在回收中。');q.paused=at;break
    case 'resume':check(phase==='paused','问卷当前未暂停。');q.paused='';break
    case 'close':check(['open','paused'].includes(phase),'当前不能结束回收。');q.stopped=at;break
    case 'times':case 'reopen':{
     check((p.op==='reopen')===(phase==='closed'),'请先核对收卷状态。')
     const start=phase==='pending'?isoString(p.opens,false):q.opens
     check(phase!=='pending'||start>at,'定时发布须晚于现在。')
     const end=isoString(p.closes)
     check(!end||end>at&&end>start,'截止时间须晚于现在和发布时间。')
     q.opens=start;q.closes=end
     if(p.op==='reopen'){q.stopped='';q.paused=''}
     break}
    default:throw Error('不支持的管理操作。')
   }
   q.rev++;q.modified=at
   for(const id of q.targets)q.groups[id].scopeRev=q.rev
   return true
  }
  if(command==='check'){
   const g=q.groups[p.classId],item=c.classes.find(i=>i.id===p.classId)
   check(q.targets.includes(p.classId)&&item?.members.includes(p.user),'请选择本班学生。')
   const a=g.answers[p.user];check(a&&p.rev===a.rev,'答卷已更新，请重新核对。')
   const ai=q.items.find(x=>x.type==='ability')
   const level=ai?M.one(p.level,['待核实','1','2','3','4','5']):'已阅'
   if(level==='5'){
    const data=a.values[ai.id]
    check(data&&['学习系统','学习游戏'].includes(data.piece)&&data.name&&data.purpose&&data.demo&&data.change,'请先补充学习系统或学习游戏的作品名称、设计、演示、测试改进。')
    check(p.run===true&&p.explain===true&&p.iterate===true,'请核对独立实现、可运行反馈与测试改进。')
   }
   if(g.checks[p.user])g.history.push({user:p.user,check:g.checks[p.user]})
   g.checks[p.user]={at,level,why:text(p.why,520,true),rev:a.rev,run:p.run===true,explain:p.explain===true,iterate:p.iterate===true}
   return true
  }
  check(command==='answer'||command==='partial','问卷操作不可用。')
  check(q.targets.includes(k.id)&&classStatus(q,k.id,at)==='open','当前不在本班问卷的作答时间内。')
  const g=q.groups[k.id],a=g.answers[user],temp=g.drafts[user]
  check(!a||q.allowEdit,'这份问卷提交后不能修改。')
  check((a?.rev||0)===p.rev&&(temp?.rev||0)===p.partialRev,'另一窗口已更新答卷，请刷新后再次核对。')
  const values=validateAnswers(q,p.values,command==='partial')
  if(command==='partial'){
   g.drafts[user]={at,values,rev:(temp?.rev||0)+1}
  }else{
   if(a)g.history.push({user,prior:a,check:g.checks[user]})
   delete g.checks[user];delete g.drafts[user]
   g.answers[user]={at,values,rev:(a?.rev||0)+1}
  }
  return true
 })
}
const api={types,choices,triggers,fieldTypes,statuses,field,starter,optionsOf,cleanPlan,validateField,validateAnswers,status,classStatus,visible,install,faculty,learner}
if(typeof module==='object'&&module.exports)module.exports=api
global.MixSurvey=api
})(globalThis)
