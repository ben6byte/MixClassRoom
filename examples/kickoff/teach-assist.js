'use strict'
// Suggestions affect only teacher-facing fields. Model output cannot publish,
// select recipients or change grades, identifiers or resource permissions.
;(function(root){
const fields={teacher:'教师活动',student:'学生活动',outcome:'阶段成果',feedback:'评价反馈'}
const levels=['独立完成','仅可提问','允许提示','允许讨论与反馈','可生成局部草稿','允许协同创作并说明贡献']
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const short=(v,n)=>String(v||'').trim().slice(0,n)
const exact=(o,names)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===names.length&&names.every(n=>Object.hasOwn(o,n))
function plain(value,max,optional=false){
 check(typeof value==='string'&&(optional||value.trim())&&value.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value),'请检查备课文字和长度。')
 return value.trim()
}
function packet(book,ids,input){
 const steps=book.lessonFlow.steps.filter(t=>ids.includes(t.id)).map((t,i)=>({id:'s'+(i+1),title:t.title,minutes:t.minutes}))
 return validate({request:input.trim()||'按各环节安排师生活动、成果和评价反馈。',lesson:book.lesson,goal:short(book.studio.aim,500),steps})
}
function validate(data){
 check(exact(data,['request','lesson','goal','steps'])&&Array.isArray(data.steps)&&data.steps.length>=1&&data.steps.length<=24,'每次请选择 1 至 24 个教学环节。')
 return {request:plain(data.request,500),lesson:plain(data.lesson,90),goal:plain(data.goal,500,true),steps:data.steps.map((t,i)=>{
  check(exact(t,['id','title','minutes'])&&t.id==='s'+(i+1)&&Number.isInteger(t.minutes)&&t.minutes>=0&&t.minutes<=2000,'环节顺序或时长无效。')
  return {id:t.id,title:plain(t.title,96),minutes:t.minutes}
 })}
}
function parse(packet,raw){
 validate(packet)
 const msg='模型结果不完整或环节不对应，未修改草稿。请重试或使用本机建议。'
 let result
 try{result=JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\s*\x60{3}$/,''))}catch{throw Error(msg)}
 check(exact(result,['steps'])&&Array.isArray(result.steps)&&result.steps.length===packet.steps.length,msg)
 return packet.steps.map(({id})=>{
  const t=result.steps.find(x=>x?.id===id)
  check(exact(t,['id',...Object.keys(fields)]),msg)
  const entry={}
  for(const k of Object.keys(fields))entry[k]=plain(t[k],['teacher','student'].includes(k)?800:420)
  return entry
 })
}
function local(book,steps,req,source){
 const focus=short(source?.topic||book.lesson,84),target=short(book.studio.aim||book.task||focus,100)
 const product=short(book.studio.product||source?.outcome||'一份能说明个人选择的作品',90)
 return steps.map((s,i)=>{
  const kind=[s.code,s.title,s.kind].join(' ')
  const level=/分步|示范|基础|新手|入门/.test(req),pair=/互评|交流|同伴|小组|合作/.test(req)
  const [teacher,student,outcome,feedback]=
   /后测|独立|迁移|P3|检验/.test(kind)?
   ['更换一个限制条件，围绕「'+focus+'」单独验收。收起示范和提示。','独立完成新情境，指出与初稿不同的一处判断和理由。',product+'及个人说明','先核查是否独立，再看判断依据。未完成者另约补测。']:
   /总结|复盘|反思|^S\b/.test(kind)?
   ['回到「'+target+'」，请学生用修改前后的证据解释收获。','提交一条保留的做法和下次准备修改的一点。','一张离堂条','对照目标标出仍需练习的步骤，记录下一次反馈时间。']:
   /前测|诊断|起点|P1/.test(kind)?
   ['给出「'+focus+'」中两个易混的处理方案，先独立判断，收齐证据再讲解。','用自己的话解释差异，圈出一个无法确定的细节。','初次判断和一条依据','分开记录不理解术语、缺少证据与操作困难，不用问卷直接定级。']:
   /目标|^O\b/.test(kind)?
   ['把「'+target+'」拆成可观察的动作，展示合格成果的核对要点。','用自己的话复述交付要求，并指出判断质量的一个标准。','个人验收清单','核对是否说清成果、证据和限制条件。']:
   /导入|情境|问题|激活|^B\b/.test(kind)?
   ['展示「'+focus+'」的两个对照片段，在关键差异处发问。','独立指出一个细节，并说出你的第一判断。','一句判断与一条依据','先收集不同观点，再追问可观察的依据。']:
   ['围绕「'+focus+'」'+(level?'分步演示一次并提供检查清单。':'说明本轮限制，示范一个关键决策。')+(s.minutes<=5?'只做一个动作。':'中途暂停一次，检查阶段稿。'),
    (pair?'结对试作，交换意见后各自修订。':'独立试作，对照要求修改一处。')+'保留修改前后两个版本。',product+'及修改记录',
    '先看成果是否满足要求，再用一次追问核验个人判断。']
  const practice=/P2|练习|实践|参与式|试作|制作|实操|讨论|协作|实施|操练/.test(kind)&&!/前测|诊断|后测|独立|P1|P3/.test(kind)
  const tips=practice?short(source?.support,140):''
  return {teacher:short([teacher,tips?'本班支持　'+tips:''].filter(Boolean).join('\n'),800),student,
   outcome:short(outcome,420),feedback:short(feedback+(i===steps.length-1&&source?.feedback?' '+short(source.feedback,170):''),420)}
 })
}
function apply(book,ids,changes){
 check(ids.length===changes.length,'请重新生成建议。')
 const next=structuredClone(book)
 for(const [i,id] of ids.entries()){
  const step=next.lessonFlow.steps.find(x=>x.id===id)
  check(step&&Object.keys(changes[i]).every(k=>Object.hasOwn(fields,k)),'环节已变化，请重新预览。')
  for(const [k,v] of Object.entries(changes[i]))step[k]=plain(v,['teacher','student'].includes(k)?800:420)
 }
 return next
}
function alignSheet(text,independent){
 // Update only the standard footer. A teacher's own requirements stay intact.
 return independent?text.replace(/^AI 辅助上限　L[1-5] · [^\n]*\n请声明实际使用的工具、采用的建议和个人修订。$/m,
  'AI 辅助上限　L0 · 独立完成\n本项独立完成，不使用 AI 和同伴答案。'):text
}
function taskSheet(p){
 const level=p.independent?0:Number(p.level)
 check(Number.isInteger(level)&&!!levels[level],'请选择允许的 AI 辅助级别。')
 check(Number.isInteger(+p.minutes)&&+p.minutes>0&&+p.minutes<=2000,'请核对完成时间。')
 return {title:plain(p.title,110),text:[plain(p.task,1400),'交付形式　'+plain(p.product,420),'过程证据　'+plain(p.evidence,420),
  '建议用时　'+p.minutes+' 分钟','AI 辅助上限　L'+level+' · '+levels[level],level?'请声明实际使用的工具、采用的建议和个人修订。':'本项独立完成，不使用 AI 和同伴答案。'].join('\n'),
  criteria:plain(p.criteria,800),minutes:+p.minutes,independent:!!p.independent}
}
const api={fields,levels,packet,validate,parse,local,apply,taskSheet,alignSheet}
if(typeof module==='object'&&module.exports)module.exports=api
root.TeachAssist=api
})(globalThis)
