'use strict'
// An editable teaching example. Section bodies are plain text for old versions,
// exports and course goals. Parsed fields are views, never a second saved copy.
;(function(root){
const goals=['技能目标','知识目标','素质目标','思政目标']
const jobHead=['岗位方向','典型工作任务','能力要求','成果证据']
const fields=['课程名称','适用专业','课程性质','课程代码','总学时','学分','理论学时','实践学时','先修课程','后续课程']
const max=1600
const jobTitle='岗位任务与能力分析'
const goalNames=['总体目标',...goals]
const jobHeader=jobHead.join('｜')
const safe=s=>String(s??'').trim()
const jobSection=r=>!!r&&(r.analysis===true||r.label===jobTitle||r.body?.split('\n').includes(jobHeader))
const plain=s=>safe(s).replace(/[\n\r]+/g,' ').replaceAll('｜','／')
const lines=array=>array.map(s=>s.trim()).filter(Boolean).join('\n')
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
function readGoals(value=''){
 const result=['','','','','']
 let i=0
 for(const line of value.split(/\r?\n/)){
  const match=/^\s*(?:【)?(总体目标|技能目标|知识目标|素质目标|思政目标)(?:】|[ 　:：\t]+|$)\s*(.*)$/.exec(line)
  if(match)i=goalNames.indexOf(match[1])
  const text=match?match[2]:line
  if(text||result[i])result[i]+=(result[i]?'\n':'')+text
 }
 return result.map(s=>s.trim())
}
function writeGoals(values){
 return lines(values.map((v,i)=>safe(v)?(i?goalNames[i]+'　':'')+safe(v):''))
}
function readJobs(value=''){
 const rows=[],extra=[]
 let active=false
 for(const line of value.split(/\r?\n/)){
  if(line===jobHeader){active=true;continue}
  const cells=line.split('｜')
  if(active&&cells.length===4)rows.push(cells)
  else if(line.trim())extra.push(line)
 }
 return {rows,extra:extra.join('\n')}
}
function writeJobs(rows,extra=''){
 return [rows.length?jobHeader:'',...rows.map(row=>row.map(plain).join('｜')),safe(extra)].filter(Boolean).join('\n')
}
function readInfo(value=''){
 const rows=[],other=[]
 for(const s of value.split(/\r?\n/)){
  const key=fields.find(f=>s.startsWith(f+'　'))
  if(key&&!rows.some(t=>t[0]===key))rows.push([key,s.slice(key.length+1)])
  else other.push(s)
 }
 return {rows,other:other.join('\n').trim()}
}
function writeInfo(entries,other){
 return [...entries.map(([k,v])=>k+'　'+plain(v)),safe(other)].filter(Boolean).join('\n')
}
function infoText(d){
 const info=d.info||d,verify='待核定'
 const values=[d.name||'待命名',[d.major,d.type].filter(Boolean).join(' · ')||verify,info.nature||info.category||verify,info.code||verify,
 d.hours?d.hours+' 学时':verify,info.credits||verify,info.lecture||verify,info.practice||verify,info.previous||verify,info.next||verify]
 return writeInfo(fields.map((k,i)=>[k,values[i]]),safe(info.intro).slice(0,440)||(cinema(d)?'学生以小组为单位完成一部微短剧，轮换策划、编导、影像制作与剪辑岗位。每人提交分镜、制作记录与独立修改说明，说明如何用镜头表现人物行动。':'学生围绕真实工作任务完成需求分析、方案设计、项目实施和质量检验，提交成果与独立改进记录。'))
}
const cinema=d=>/电影|微短剧|短片|影视|编导|视听|分镜|剪辑|摄影|视频/.test((d.name||'')+(d.major||''))
function jobs(d){
 return cinema(d)?[
  ['编剧与策划','分析受众，提炼冲突，编写分场剧本','用人物行动交代动机与因果','选题单、分场剧本'],
  ['导演与分镜','拆解剧本，安排机位和人物调度','用景别、视线与轴线组织镜头','分镜表、机位图'],
  ['影像制作','实拍或用 AI 制作镜头，核验素材','控制人物、光色和空间连续性','样片、素材来源记录'],
  ['剪辑与交付','剪辑声画，检查字幕，按反馈返修','用剪辑节奏塑造情绪并独立质检','成片、修改对照表']
 ]:[
  ['需求分析','明确服务对象与交付条件','区分关键要求和一般偏好','需求清单'],
  ['方案设计','比较不同方案及可行性','说明选择依据并分配资源','方案与评审记录'],
  ['项目实施','按操作规范完成任务','独立操作、发现并记录问题','过程记录与成果'],
  ['质检与交付','依据要求检查并修正成果','向委托方说明结果和局限','验收单与修订对照']
 ]
}
function distribute(list,total){
 const h=Number(total)
 if(!list.length||!Number.isInteger(h)||h<list.length)return list.map(()=>null)
 const weights=list.length===4?[3,4,5,4]:list.map(()=>1)
 const sum=weights.reduce((a,b)=>a+b,0)
 const raw=weights.map(w=>w*h/sum)
 const numbers=raw.map(n=>Math.max(1,Math.floor(n)))
 let remain=h-numbers.reduce((n,i)=>n+i,0)
 for(const [i] of raw.map((n,i)=>[i,n-numbers[i]]).sort((a,b)=>b[1]-a[1])){
  if(remain<=0)break
  numbers[i]++;remain--
 }
 return numbers
}
function modules(d,work=jobs(d)){
 const film=cinema(d),basis=jobs(d)
 const names=['选题策划与剧本开发','分镜设计与场面调度','镜头制作与素材管理','声画剪辑与成片交付']
 const modes=['项目任务式','案例式','工作过程式','能力导向']
 const h=distribute(work,d.hours)
 return work.slice(0,24).map(([job,task,ability,evidence],i)=>{
  const n=basis.findIndex(row=>row[0]===job)
  return {title:film&&n>=0?names[n]:(job||'实践')+'训练',mode:modes[(n>=0?n:i)%4],job,task,evidence,...(h[i]?{hours:h[i]}:{})}
 })
}
function desired(d,work=jobs(d)){
 const film=cinema(d),typical=jobs(d)
 const custom=work.filter(row=>!typical.some(r=>same(r,row)))
 const practical=custom.length?work.map(([role,task,ability,evidence])=>
  '能在'+role+'岗位完成“'+task+'”，'+ability+'，提交'+evidence+'。').join('\n'):''
 return [
  practical||(film?'能把人物冲突写成分场剧本，绘制分镜与机位图，完成镜头制作和声画剪辑，提交叙事连贯的短剧及修订记录。':'能根据任务要求分析需求、编制方案、组织实施并检验交付成果。'),
  custom.length?'能结合岗位交付要求解释'+custom.map(a=>a[2]).join('、')+'的方法，说明关键步骤及常见错误的成因。':film?'能结合成片解释人物动机、景别、轴线、视线与剪辑节奏的关系，指出生成影像出现跳轴或角色不一致的原因。':'能说明工作流程、核心原理、关键质量指标与常见错误的成因。',
  '能按岗位分工履行交接责任，用具体证据回应同伴反馈，记录自己的贡献并独立完成一次返修。',
  film?'能辨识人物塑造中的刻板印象，尊重真实生活与文化差异，核查素材来源、肖像授权及署名，主动说明 AI 的使用范围。':'能结合职业情境说明服务对象权益与社会责任，遵守诚信、安全和质量规范，核实来源并如实记录工作过程。'
 ]
}
function content(d,work=jobs(d)){
 const film=cinema(d),roles=work.map(r=>r[0]).join('、'),name='《'+d.name+'》'
 const product=film?'短剧成片':'专业实践成果'
 const evidence=work.map(r=>r[3]).filter(Boolean).slice(0,6).join('、')
 return [
  infoText(d),
  '课程定位　'+name+'面向'+(d.major||'本专业')+'学生，对接'+roles+'等工作方向。'+(film?'以视听叙事为核心，将剧本创作、镜头调度、实拍与生成式制作、后期交付贯通。':'通过分析、设计、实施和质检训练独立完成任务的能力。')+'\n学习基础　开课前用样例与短任务了解学生基础，按差异提供示范、练习和拓展任务。\n课程衔接　依据本校人才培养方案核定前后续课程，衔接综合项目与岗位实践。',
  writeJobs(work),
  writeGoals(['',...desired(d,work)]),
  '以岗位任务组织模块。学生在每个模块提交可检查的成果，保留初稿、反馈和修改对照。结课时提交'+product+'，并独立说明关键决策和个人贡献。',
  '课前　比较两份同类样例，独立记录观察依据，列出需要解决的问题。\n课中　教师示范关键步骤，学生按岗位轮换完成任务，同伴依据量规指出可改进处。'+(film?'例如将同一段对白按两种视点剪辑，比较观众获得的信息。':'用两套不同方案说明选择依据。')+'\n课后　每人独立修改一处不足，提交修改依据与新旧版本，完成同类情境的独立验证。',
  '师资　由任课教师组织实训，具备条件时邀请行业导师参与示范与作品评议。\n实训环境　'+(film?'准备拍摄、收音和剪辑设备，配置可用的生成工具、离线素材和本地备份。':'准备实践工位、操作设备和备用工具。')+'\n教学资源　提供经授权的案例、任务书、评价量规和操作示范。开课前检查访问权限、设备及离线替代方案。',
  '评价建议　过程评价占 60%，'+(film?'成片':'成果')+'评价占 40%。比例可按校本要求调整。\n过程证据　'+evidence+'。小组成果与每人的岗位记录、独立操作和返修说明分别核对。\n作品评价　专业质量、表达依据、协作交接、反思改进四项分别记录达标情况。可邀请企业导师并列评分、签署意见，校企权重由课程组核定。\n★ 关键检查　核验授权、署名和 AI 使用声明。缺项先补正，生成内容须能说明人工判断与修改。\n反馈复评　说明尚需提升的能力，学生复述反馈、提出方案、修订后复评。把沟通与返修证据归入学习档案。\n拓展报告（选用）　分析受众与市场、作品和账号表现、运营收支及变现路径，提出改进方案。',
  film?'选题阶段　对照真实生活核查叙事依据，讨论人物尊严、文化表达与公共责任。\n制作阶段　说明如何处理肖像、隐私、素材授权和生成内容标识。\n展示阶段　提交署名与来源记录，用一处具体修改说明如何纠正偏见或误导。':'把诚信、责任、安全与职业伦理落实到需求确认、实施记录、成果交付和问题复盘。用一次具体的改进记录说明如何维护服务对象权益。',
  '过程检查　逐项核对岗位任务、四类目标、教学模块及评价证据，检查模块学时与课程总学时。\n达成分析　抽查不同水平的作品和个人独立验证，记录共性难点、已改进内容和待跟进问题。\n持续改进　课程组汇总学生、教师及行业反馈，明确改进措施、负责人和复核时间，留存标准修订记录。',
  '附表一　岗位能力与分级观察\n职业能力（P）　按规范完成岗位成果。合格能独立交付，良好能比较方案，优秀能迁移到新情境。\n通用能力（G）　核验信息、说明取舍。合格能列证据，良好能辨别矛盾，优秀能复核团队判断。\n社会能力（S）　协调分工、复述反馈和交接。合格能完成交接，良好能协调冲突，优秀能带领小组改进。\n发展能力（D）　复盘、返修、迁移。合格能完成修订，良好能归纳方法，优秀能跨平台验证。\n附表二　任务书、作品评分表、个人贡献与复评表、素材授权清单、AI 工具使用声明。\n编制记录　课程负责人、修订日期、校企意见与审批信息由课程组核定。'
 ]
}
function create(d){
 const next=structuredClone(d),work=jobs(d),parts=content(d,work)
 const original=readGoals(d.goal)
 const defaults=desired(d,work)
 const combined=writeGoals([original[0],...defaults.map((s,i)=>original[i+1]||s)])
 // A long teacher-authored objective always wins over a reference example.
 next.goal=combined.length<=max?combined:d.goal
 next.standard=next.standard.map((q,i)=>({...q,body:q.objective?next.goal:parts[i]||q.body,
  ...(i===2?{analysis:true}:{}),...(q.modules?{modules:modules(d,work).map((m,n)=>({...m,id:'base-'+(n+1)}))}:{})}))
 return next
}
function reassigned(rows,index,receiver){
 if(!Number.isInteger(index)||!rows[index])throw Error('待删除的小节已变化。')
 if(rows.length<2)throw Error('课程标准至少保留一节。')
 const next=structuredClone(rows),row=next[index],dest=next[receiver]
 if(row.objective||row.modules?.length){
  if(!dest||dest===row)throw Error('请先选择承接小节。')
  if(row.objective){
   if(next.length>2&&dest.analysis)throw Error('请将课程目标转移到岗位分析以外的小节。')
   if(dest.analysis)delete dest.analysis
   const merged=[dest.body,row.body].filter(s=>s.trim()).join('\n')
   if(merged.length>max)throw Error('合并后超过 1600 字，请改选其他承接小节或先精简正文。')
   dest.body=merged;dest.objective=true
  }
  if(row.modules?.length)dest.modules=row.modules
 }
 next.splice(index,1)
 if(!next.some(r=>r.modules))(next.find(r=>!r.objective)||next[0]).modules=[]
 return next
}
function summary(m){
 return [m.job,m.task,m.mode,m.hours?m.hours+' 学时':'',m.evidence].filter(Boolean).join(' · ')
}
const api={goals,goalNames,jobHead,jobTitle,jobHeader,fields,jobSection,readGoals,writeGoals,readJobs,writeJobs,readInfo,writeInfo,infoText,modules,distribute,jobs,desired,content,create,reassigned,summary,cinema}
if(typeof module==='object'&&module.exports)module.exports=api
else root.Vocational=api
})(globalThis)
