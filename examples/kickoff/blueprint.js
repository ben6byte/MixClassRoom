// Teacher-owned curriculum design. Derivations are identical in the file,
// the shared trial and the invitation server. Never put designs in a release.
'use strict'
;(function(global){
const Q=typeof module==='object'&&module.exports?require('./questionnaire.js'):global.MixSurvey
const I=typeof module==='object'&&module.exports?require('./insights.js'):global.ClassInsights
const copy=x=>structuredClone(x)
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const clip=(text,n)=>String(text||'').trim().slice(0,n)
const asInt=(x,min,max,msg)=>{
 const v=Number(x)
 check((typeof x==='number'||typeof x==='string'&&x.trim()!=='')&&Number.isSafeInteger(v)&&v>=min&&v<=max,msg)
 return v
}
const text=(v,n,msg='请核对输入内容')=>{
 check(typeof v==='string'&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v)&&v.length<=n,msg+'，最多 '+n+' 字')
 return v.trim()
}
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const classScopes=(v)=>[{id:'general',name:'课程通用'},...(v.klass?[{id:v.klass.id,name:v.klass.name}]:[])]
const assignmentTypes=['观察比较','目标说明','诊断提问','示范讲解','小组实践','独立练习','成果展示','互评修订','迁移验证','复盘总结','其他活动']
const modes=['递进练习','贯穿式任务','混合练习']
const outline=[['overview','课程概况'],['position','课程作用'],['students','学生分析'],['aim','课程目标'],['content','课程内容'],['project','学习任务与情境'],['assessment','学业评价'],['method','教学方法'],['timing','进程与学时']]
const fieldLimits={topic:72,project:120,task:400,outcome:240,focus:240,difficulty:240,civic:220,homework:300,chapter:160,variant:80}
const unitLimits={question:420,goal:640,task:640,rubric:640,board:520,materials:640,support:520,stretch:520,reflection:640,video:900,storyboard:900,online:640,practice:620,progression:520,feedback:520,adjustment:440,transfer:440,professional:440}
const stepsLimits={title:23,teacher:340,student:340,why:240}
const rowsOf=d=>d.standard?.find(x=>Array.isArray(x.modules))?.modules||[]
function reportList(v,scope){
 if(scope==='general'||!v.klass||scope!==v.klass.id)return []
 return (v.campaigns||[]).filter(q=>q.targets.includes(scope)&&['open','closed','paused'].includes(q.status)).slice().reverse()
}
// Use counts over current members only. No comments, respondent IDs, written
// answers, private drafts, evidence or review notes are part of the result.
function aggregate(q,k){
 if(!q||!k)return null
 const g=q.groups[k.id]
 check(g&&q.targets.includes(k.id),'这份问卷没有向当前班级发放。')
 const ids=k.members.filter(id=>g.answers[id])
 const rows=ids.map(id=>g.answers[id])
 const reviews=ids.map(id=>g.checks[id]?.rev===g.answers[id].rev?g.checks[id]:null).filter(Boolean)
 const items=[],numbers=[],levels=[]
 let activeAI=0,numSelf=0,available=0
 for(const f of q.items){
  if(f.type==='section')continue
  const vals=rows.map(a=>a.values[f.id]).filter(v=>v!=null&&v!=='')
  if(!vals.length)continue
  available++
  if(f.type==='ability'&&!numSelf){
   numSelf=vals.length
   for(const label of f.options){levels.push(label);numbers.push(vals.filter(x=>x.level===label).length)}
   activeAI=reviews.filter(x=>x.level==='5').length
   continue
  }
  if(!['single','multiple','rank','dropdown','yesno','matrix','rating','scale'].includes(f.type))continue
  const choices=Q.optionsOf(f)
  if(!Array.isArray(choices)||!choices.length)continue
  const indices=f.type==='matrix'?f.rows.map((_,i)=>i):[0]
  for(const i of indices){
   const count=choices.map(label=>[label,vals.filter(v=>f.type==='multiple'?v.includes(label):f.type==='rank'?v[0]===label:f.type==='matrix'?v[i]===label:v===label).length]).filter(x=>x[1])
   count.sort((a,b)=>b[1]-a[1])
   if(!count.length)continue
   const title=f.type==='matrix'?f.rows[i]:f.title
   items.push({title:clip(title,55),kind:f.type,n:f.type==='matrix'?vals.filter(x=>x[i]).length:vals.length,top:count.slice(0,3).map(x=>[clip(x[0],46),x[1]])})
  }
 }
 const latest=rows.concat(reviews).map(a=>a.at).sort().at(-1)||''
 const detail=items.sort((a,b)=>Number(a.kind==='matrix')-Number(b.kind==='matrix')).slice(0,60)
 return {id:q.id,title:q.title,version:q.version,revision:g.scopeRev||q.rev,total:k.members.length,submitted:rows.length,reviewed:reviews.length,available,latest,
  numbers,levels,numSelf,activeAI,items:detail}
}
function findings(stats){
 if(!stats)return []
 const result=[stats.submitted+' / '+stats.total+' 人已提交，教师已核对 '+stats.reviewed+' 份。']
 if(!stats.submitted)return result.concat('还没有已交答卷。可用课前任务观察起点，未提交者不作能力判断。')
 if(stats.numSelf)result.push('AI 能力自评共 '+stats.numSelf+' 份，'+stats.numbers.map((n,i)=>n?stats.levels[i]+' '+n+' 人':'').filter(Boolean).join('、')+'。教师已核实能自主开发学习系统或学习游戏的有 '+stats.activeAI+' 人。')
 for(const x of stats.items){
  result.push(x.title+(x.kind==='rank'?'（首选）':x.kind==='multiple'?'（多选）':'')+' · '+x.top.map(([label,n])=>label+' '+n+'/'+x.n+' 人').join('，'))
 }
 if(!stats.items.length&&!stats.numSelf)result.push('暂没有可汇总的选择类作答。请在回收分析中核对开放题，再填写教学判断。')
 return result
}
function advice(stats){
 const tips=[]
 if(!stats||!stats.submitted)return ['先做一次独立尝试，再按作品证据调整讲解与练习。']
 const preference=stats.items.find(x=>/希望|尝试|最想/.test(x.title)&&!/不回答|不确定|其他/.test(x.top[0][0]))
 if(preference)tips.push('可先试用「'+preference.top[0][0]+'」，再让学生独立完成同类任务，比较两次成果。')
 if(stats.numSelf&&stats.numbers[1]+stats.numbers[2]>0)tips.push('安排一次 AI 工具操作示范，提供分步任务卡，要求学生核验结果并保留修改依据。')
 if(stats.activeAI>0)tips.push('提供选做挑战，让学生制作小型学习工具并记录同伴试用反馈。')
 if(stats.submitted<stats.total)tips.push('尚有 '+(stats.total-stats.submitted)+' 人未提交。保留课前补测机会，暂不据此分层。')
 return tips.length?tips:['从高频选项挑一个问题做现场验证，结合独立操作再确定练习难度。']
}
// Suggestions are opt-in. Never assign a learner to a level from a survey.
function guidance(src,row){
 const a=src.survey
 if(!a?.submitted)return []
 const tips=[],topic=clip(row.topic,72)||'本次任务'
 const add=(key,label,reason,body)=>tips.push({key,label,reason,body})
 const low=(a.numbers[1]||0)+(a.numbers[2]||0)
 if(low)add('support','基础支持','有 '+low+' 份自评为尚未尝试或提问与使用。','用「'+topic+'」做一次分步示范。先写判断，再让 AI 给一条建议，逐项核对来源和适用条件。保留不用 AI 的完成路径。')
 const habit=a.items.find(x=>x.kind==='matrix'&&/复盘|查证|重做|学习计划/.test(x.title)&&['暂时没有','1–2 天'].includes(x.top[0]?.[0]))
 if(habit)add('feedback','反馈方式','「'+habit.title+'」的高频选项为「'+habit.top[0][0]+'」。','在「'+topic+'」中设置两次短暂停顿。第一次记录证据来源，第二次对照反馈独立修订。下课前交一份修改说明。')
 const choices=a.items.find(x=>/希望|最想|学习方式/.test(x.title)&&['single','multiple','rank','dropdown'].includes(x.kind))
 const mode=choices?.top.find(([label])=>!/不回答|不确定|其他|无偏好/.test(label))
 if(mode)add('practice','练习设计','「'+choices.title+'」中有 '+mode[1]+' 份选择「'+mode[0]+'」。','以「'+mode[0]+'」进行一轮「'+topic+'」的短练习。随后更换条件，由每人独立提交成果并说明一次判断。')
 if(a.activeAI)add('stretch','拓展挑战','有 '+a.activeAI+' 人的学习系统或学习游戏作品已经教师核实。','选做任务　围绕「'+topic+'」制作一个带即时反馈的小练习，邀请同伴试用，记录一次误判和修订依据。')
 const partial=a.submitted<a.total
 add('adjustment','课堂调整',partial?'仍有 '+(a.total-a.submitted)+' 人未交，不能据此推断起点。':'已交 '+a.submitted+' 份，仍需结合课堂表现核实。','先让每人独立完成「'+topic+'」的一小步。依据现场证据决定是否补充示范，允许学生自行选择支持或挑战任务。')
 return tips
}
function source(v,scope='general',batch=''){
 check(v.user==='teacher'&&v.draft,'课程设计仅供任课教师使用。')
 check(classScopes(v).some(x=>x.id===scope),'请在对应教学班下打开设计。')
 const k=scope==='general'?null:v.klass
 const ed=k?.standardEdition||v.standards.at(-1)
 const d={...v.draft,standard:ed.rows}
 const pick=reportList(v,scope).find(x=>x.id===batch)
 check(!batch||pick,'问卷不可用，请切换到对应的教学班或更换依据。')
 const survey=aggregate(pick,k),hours=Number(k?.hours||d.hours),rate=Number(k?.perWeek||4)
 const weeks=Math.max(1,Math.min(80,Math.ceil(Number(k?.weeks||hours/rate))))
 const target=ed.rows.find(x=>x.objective)?.body||''
 const modules=rowsOf(d)
 const title=k?k.name+(k.term?' · '+k.term:''):'课程通用'
 const basis={course:v.course,scope,name:d.name,major:d.major,type:d.type,title,edition:ed.n,hours,weeks,perWeek:k?.perWeek||null,
  theory:d.info?.lecture||'',practice:d.info?.practice||'',batch:batch||'',survey}
 return {basis,d,modules,target,goal:target,edition:ed.n,hours,title,weeks,survey,scope,linked:!!k,scopeName:k?.name||title}
}
function sameBasis(a,b){return !!a&&JSON.stringify(a)===JSON.stringify(b)}
function intro(src){
 const report=src.survey
 if(!report)return src.linked?'结合课前任务、课堂观察与作品判断学习起点。可选一份本班已发问卷作为补充依据。':'先让学生独立完成一次短任务，结合已有作品判断起点。按班使用时补充该班的调研结果。'
 return ('《'+report.title+'》第 '+report.version+' 次发放\n'+findings(report).slice(0,6).join('\n')+'\n教学建议\n'+advice(report).join('\n')).slice(0,2200)
}
function fromSection(src,pattern){return clip(src.d.standard.find(t=>pattern.test(t.label))?.body,1600)}
function proposedOutline(src){
 const d=src.d,film=d.scenario==='book'||/微电影|短剧|影视|拍摄|分镜/.test(d.name)
 const list=src.modules.map((m,i)=>(i+1)+'．'+m.title+(m.hours?' · '+m.hours+' 学时':'')+(m.task?'　'+m.task:'')).join('\n')
 const first=src.modules[0],last=src.modules.at(-1)
 return {
  overview:clip([d.name,d.major,d.type,d.info?.nature,d.info?.category].filter(Boolean).join('　·　')+'\n'+(d.info?.intro||'以典型工作任务为主线，每个阶段保留可核对的成果与修改记录。'),2200),
  position:fromSection(src,/性质|定位/)||'衔接'+(d.info?.previous||'已有专业基础')+'，在真实任务中运用所学方法，为'+(d.info?.next||'后续项目实践')+'积累作品证据。',
  students:intro(src),
  aim:film?'在限定场地和时长内完成一段叙事清楚的短片，能用镜头证据解释创作选择，并根据反馈独立返修。':'围绕「'+clip(first?.task||d.name,130)+'」独立完成工作任务，按标准检查成果并说明改进依据。',
  content:clip(list||'围绕课程目标设置项目，将任务分解为可观察、可反馈的阶段成果。',2200),
  project:film?'以校园生活为背景，围绕一处人物冲突制作 60–90 秒微短剧。小组交付成片，每人提交分工记录和一次独立修改。':'从岗位情境出发，完成「'+clip(last?.evidence||d.name+'项目成果',140)+'」，报告关键决策、实施依据与个人贡献。',
  assessment:fromSection(src,/评价|考核/)||'以作品和操作为证据，逐次反馈。区分个人贡献和小组成果，保留初稿、返修稿与核对记录。',
  method:'课前提出问题，课中依次导入、明确目标、前测、参与式学习、后测和总结。先示范，再结对互评，最后换一个情境独立完成。',
  timing:'按项目进程组织学习，先完成可检查的阶段成果，再根据反馈修订。周次、学时与课外任务共用下方授课计划。'
 }
}

// Align each week to a task within its project. A reference module can span
// several weeks. No course, school, or term is assumed to have 16 weeks.
function proRata(total,count,i){
 return Math.round(total*(i+1)/count)-Math.round(total*i/count)
}
const normHours=x=>Math.max(1,Math.round(Number(x)||1))
// The starter class has a complete example project. Use it only for
// unchanged vocational film modules. A teacher's own task always wins.
const filmStages=[
 ['选题策划与剧本开发','分析受众，提炼冲突，编写分场剧本',[
  ['为校园短剧选题','比较两条校园故事梗概，选定一类观众，把一件小事写成一句可拍的故事。','受众卡与一句话故事','具体的观众需求','不依赖背景介绍，也能看清谁想做什么','隐去原型身份，获得讲述许可'],
  ['用行动推动冲突','把人物愿望、阻碍和选择写成三段行动。交换阅读，删去一处只靠台词解释的冲突。','三段式情节卡与同伴反馈','人物行动的因果关系','让两种合理诉求发生冲突，避免人物脸谱化','尊重不同立场，用事实呈现分歧'],
  ['完成分场剧本','按场景、时间和人物拆分剧本。分组围读计时，将故事调整为 60–90 秒。','分场剧本与围读计时表','场次转换与叙事节奏','在限定时长内保留动机、转折和结果','如实标明改编和协作来源']
 ]],
 ['分镜设计与场面调度','拆解剧本，安排机位和人物调度',[
  ['拆分镜头与选择景别','为同一场对话画出六格分镜，分别标清视点、动作起止和预计时长。','带时长的六格分镜','景别与叙事信息','让每次切换都增加有效信息','用镜头尊重人物立场'],
  ['设计双人对话的机位','在平面图上标出人物、视线、轴线和三个机位。分别画出两组正反打，比较方向。','机位图和正反打分镜','轴线两侧的空间关系','用画面证据判断人物是否仍在相互注视','轮换表达和倾听角色，准确记录同伴意见'],
  ['排演走位与越轴处理','用手机试拍人物换位的两套方案，分别用全景交代和运动镜头重建方向。','两版走位样片与越轴说明','运动中的轴线变化','交代换位的过程，维持观众对空间的理解','事先征得出镜同意，尊重同伴提出的拍摄边界'],
  ['分镜预演与拍摄安排','用静帧和临时对白预演全片。按场地、光线和演员时间编排拍摄顺序，标记必拍镜头。','动态分镜与拍摄清单','叙事顺序与拍摄顺序','在拍摄顺序调整后保持动作和道具衔接','共同确认分工与交接条件']
 ]],
 ['镜头制作与素材管理','实拍或用 AI 制作镜头，核验素材',[
  ['建立角色和场景参照','对照分镜采集人物、服装、道具与场地参照。标明来源和可用范围，记录关键特征。','角色参照页与场景连续性表','跨镜头一致的视觉特征','区分不能变化的特征与可调整的画面细节','未经同意不上传他人肖像或未公开素材'],
  ['拍摄主镜头与环境声','按清单实拍一个完整动作，记录曝光、收音与动作接点。独立收集一段环境声。','主镜头样片、环境声与场记单','稳定的画面与可用同期声','在动作变化时保持构图和对白清晰','核对拍摄许可并避开无关人员'],
  ['用 AI 辅助制作补充镜头','使用自有或获准的参照完成一个补充镜头。每次只变更一个条件，标记两版的可用与失真处。','两版镜头与生成条件对照表','控制变量与生成结果核验','对齐前后镜头的运动方向、光色和道具状态','标注 AI 参与的步骤，保留素材来源和人工判断'],
  ['排查连续性问题','按分镜拼接样片，逐帧核对视线、动作与道具。标注问题时间码，补拍或调整一个镜头。','连续性检查表与修正样片','剪辑点两侧的动作匹配','区分镜头本身的问题和衔接产生的问题','以可复现的时间码说明问题，避免归咎个人'],
  ['核验与交接素材','整理镜号、版本、来源与授权。让另一组按清单定位文件，核对缺项后提交可剪辑素材。','镜头素材包与来源授权清单','素材命名与交接检查','同名多版本下准确找到可用片段','按授权范围分发，保留创作者署名']
 ]],
 ['声画剪辑与成片交付','剪辑声画，检查字幕，按反馈返修',[
  ['搭建叙事粗剪','按事件转折拼接主镜头。比较两个开场，在不加字幕的情况下请同伴复述人物选择。','粗剪版与观众复述记录','信息顺序和叙事节奏','剪掉重复信息后仍能理解人物动机','准确转述试看片反馈'],
  ['修整声画与字幕','分别处理对白、环境声和音乐。对照文字稿核准字幕、断句与入出点，静音复查。','带字幕精剪版与声音检查单','声音层次和字幕可读性','在对白交叠处保留信息与节奏','使用有授权的声音，照顾不同观看条件'],
  ['依据试映证据返修','邀请同伴看片，记录不清楚的时点。每人独立修改一处，并说明采纳或保留意见的理由。','修改前后对照片段与个人说明','将意见还原到具体镜头','区分个人偏好与影响叙事的障碍','尊重观众意见并保留不同判断'],
  ['导出成片与复盘交付','按约定格式导出成片，在手机与电脑复看。核对字幕、片尾、授权和 AI 使用说明，归档可追溯版本。','60–90 秒成片、交付清单与个人复盘','跨设备质量检查','依据任务标准判断是否可以交付','明确署名和使用边界，如实说明个人贡献']
 ]]
]
function projectPart(mod,part,n){
 const job=filmStages.find(([name,task,rows])=>mod?.title===name&&mod.task===task&&n===rows.length)
 if(!job)return
 const [topic,task,outcome,focus,difficulty,civic]=job[2][part]
 return {topic,task,outcome,focus,difficulty,civic:civic+'。',chapter:job[0]+' / '+topic,
  homework:'独立更换一个情境，围绕「'+focus+'」修订'+outcome+'，说明修改依据。'}
}
function makeRow(src,mod,id,week,hours,theory,part=0,n=1){
 const project=clip(mod?.title||src.d.name,110)
 const sample=projectPart(mod,part,n)
 if(sample)return {id,week,hours,theory,moduleId:mod.id,project,variant:'',...sample}
 const steps=String(mod?.task||'').split(/[，；、。;\n]/).map(x=>x.trim()).filter(Boolean)
 const output=clip(mod?.evidence||'项目成果与过程记录',132)
 const phase=n===1?'完成任务':part===0?'分析任务':part===n-1?'交付与复盘':part===n-2?'试作与互评':'独立实践'
 const action=steps[part]||((steps.length===0||part===0)?project:part===n-1?'核验与交付'+output:'修订'+output)
 const topic=clip(n===1?action:action+' · '+phase+(part>0&&part<n-2?' '+part:''),72)
 const goal=clip(mod?.task||'依据标准完成'+action,185)
 const early=part===0&&n>1,finish=part===n-1
 const outcome=clip((early?'任务分析单、':finish?'':'阶段稿、')+output+(finish?'与修改说明':''),230)
 const specific=/剪辑|机位|场面|分镜|镜头|剧本|短剧/.test(project)
 return {id,week,hours,theory,moduleId:mod?.id||'',project,topic,
  task:clip((early?'分析情境与受众，明确验收要求。':finish?'核对初稿和反馈，完成交付。':'先独立试作，再互评修订。')+goal+'。',400),outcome,
  focus:clip(action+'的操作步骤与判断依据',240),difficulty:clip('在情境变化后独立完成「'+clip(action,100)+'」，说明两次选择的差异。',240),
  civic:specific?'记录素材出处和授权，尊重拍摄对象与合作者的署名权。':'如实保留过程证据，明确分工并说明本人贡献。',
  homework:clip('换一个情境独立完成「'+clip(action,110)+'」，交一份修改前后对照和理由。',300),
  chapter:'',variant:''}
}
function theoryHours(src){
 const h=normHours(src.hours),base=normHours(src.d.hours)
 const lecture=src.d.info?.lecture,practice=src.d.info?.practice
 const ratio=Number.isFinite(parseFloat(lecture))?+lecture/base:Number.isFinite(parseFloat(practice))?1-(+practice/base):.25
 return Math.max(0,Math.min(h,Math.round(h*ratio)))
}
function schedule(src,count=src.weeks){
 const total=normHours(src.hours)
 const n=asInt(Math.min(total,Number(count)),1,80,'周数须在 1 到 80 之间。')
 check(total<=n*40,'每周超过 40 学时，请增加授课周数或分多次课安排。')
 const theory=theoryHours(src)
 const rate=Number(src.basis.perWeek||4)
 const useRate=Number.isInteger(rate)&&rate>0&&rate<=40&&Math.ceil(total/rate)===n
 const modules=src.modules.length?src.modules:[null]
 const weights=modules.map(m=>normHours(m?.hours))
 const weight=weights.reduce((a,b)=>a+b,0)
 let spent=0,prior=-1
 const grouped=modules.map(()=>0)
 const defs=Array.from({length:n},(_,i)=>{
  const hours=useRate?Math.min(rate,total-spent):proRata(total,n,i)
  let remaining=(spent+hours/2)*weight/total,idx=0
  while(idx<weights.length-1&&remaining>=weights[idx])remaining-=weights[idx++]
  // With enough weeks, reserve at least one task for every module,
  // including short modules that fall between two weekly midpoints.
  if(n>=modules.length)idx=Math.max(0,prior,modules.length-(n-i),Math.min(idx,prior+1))
  prior=idx
  const t=Math.round((spent+hours)*theory/total)-Math.round(spent*theory/total)
  spent+=hours
  return {idx,hours,t,part:grouped[idx]++}
 })
 return defs.map(({idx,hours,t,part},i)=>makeRow(src,modules[idx],'u'+(i+1),i+1,hours,t,part,grouped[idx]))
}
function start(src){
 const n=Math.min(80,Math.max(src.weeks,Math.ceil(src.hours/40)))
 return {outline:proposedOutline(src),minutes:45,rows:schedule(src,n),units:{}}
}
// An imported or regenerated timetable belongs to a new set of lessons.
// Reusing positional IDs would attach earlier prep drafts to unrelated units.
function detached(plan,uid){
 const next=copy(plan),units={},ids=new Set(plan.rows.map(x=>x.id))
 for(const r of next.rows){
  const id=uid()
  check(!ids.has(id),'请重试，课次编号发生重复。')
  ids.add(id)
  if(Object.hasOwn(next.units,r.id))units[id]=next.units[r.id]
  r.id=id
 }
 next.units=units;delete next.moves
 return next
}
function minutesOf(plan,row){return Number(row.hours)*Number(plan.minutes)}
const ratios=[8,6,12,48,18,8]
function splitTime(total,weights=ratios){
 const sum=weights.reduce((a,b)=>a+b,0)
 let used=0
 return weights.map(w=>{
  const first=Math.round(used*(total-weights.length)/sum)
  used+=w
  return 1+Math.round(used*(total-weights.length)/sum)-first
 })
}
function buildUnit(src,plan,row){
 const topic=clip(row.topic,72)||'本次学习任务',product=clip(row.outcome,160)||'阶段成果'
 const tip=clip(row.focus,170)||topic,task=clip(row.task,390)||'独立试做一次并记录关键选择。'
 const job=src.modules.find(m=>m.id===row.moduleId)?.job
 const durations=splitTime(minutesOf(plan,row))
 const steps=[
  ['导入','观察比较','展示两份有明显差异的'+clip(product,75)+'，暂不公布结论。','先独立指出一处差异，标出观察位置。','从具体证据进入任务。'],
  ['目标','目标说明','说明本次成果、评价依据和提交要求。','用自己的话复述验收条件，相互确认分工。','把目标转为可以核验的表现。'],
  ['前测','诊断提问','让每人独立判断「'+clip(tip,95)+'」的关键一步，追问理由。','提交第一次判断与依据，保留原始答案。','区分概念理解与操作困难。'],
  ['参与式学习','小组实践','示范一个关键步骤，组织结对检查，逐步撤去提示。','围绕「'+clip(topic,72)+'」试做、记录同伴反馈，再修订一处。','阶段练习直接改进最终作品。'],
  ['后测','迁移验证','更换条件，按同一标准检查个人独立完成情况。','独立交付'+clip(product,126)+'，解释选择并自查。','验证换情境后是否会用。'],
  ['总结','复盘总结','选取经同意展示的片段，回顾判断依据和常见误区。','写下保留的做法和下一次要改的一点。','将经验带入课后任务。']
 ]
 return {
  question:'比较两个示例，哪一处最能体现「'+clip(tip,150)+'」？请说出观察依据。',
  goal:'能独立完成「'+topic+'」，用过程证据解释关键选择，并按反馈修订成果。',
  task:clip(task+'\n提交'+product+'，附上个人贡献和一次修改的依据。',640),
  rubric:'核对任务要求、成果质量与说明依据。保留初稿和修改记录，在新情境中独立验证。',
  board:topic+' → 观察证据 → 关键步骤 → '+clip(product,95)+' → 迁移',
  materials:'两份可对照样例、操作工具、评价量规和任务单。选择具体资料时须核对其授权范围。',
  support:'提供分步示范和检查清单，允许先用一份简化样例练习，再独立重做。',
  stretch:'更换受众或交付条件，再做一个版本，比较选择与结果。',
  reflection:'',
  video:'开场展示「'+topic+'」常见分歧。放大一个关键细节，示范如何检查。结尾留出独立试做题。',
  storyboard:'镜头一并列初稿和目标样例。镜头二逐步标出「'+clip(tip,90)+'」。镜头三展示修订结果，停留供学生判断。',
  online:'课前查看「'+topic+'」案例并先答一题。课中提交阶段稿，课后上传修订说明并完成迁移练习。',
  mode:'混合练习',practice:'先判断「'+clip(tip,95)+'」，再简述依据，最后在自己的作品中完成一次修改。',
  progression:'由辨别样例到解释选择，再撤除提示，独立处理不同情境。',
  feedback:'同伴指出一条可验证的问题，作者据此修订并保留前后对照。',
  adjustment:'结合前测分歧调整示范长度，基础掌握充分时把时间留给独立试作。',
  transfer:clip(row.homework,300),
  professional:clip([job?'对接岗位　'+job:'对照岗位工作要求','以「'+product+'」核对任务标准。'].join('\n'),440),
  flow:steps.map(([title,kind,teacher,student,why],i)=>({title,kind,teacher,student,why,minutes:durations[i],resource:''}))
 }
}
function unitFor(src,plan,row){
 return {...buildUnit(src,plan,row),...copy(plan.units[row.id]||{})}
}
function total(plan){
 const sum=k=>plan.rows.reduce((n,r)=>n+(Number(r[k])||0),0)
 return {hours:sum('hours'),theory:sum('theory'),practice:sum('hours')-sum('theory'),weeks:new Set(plan.rows.map(r=>+r.week)).size}
}
function checks(src,plan){
 const totals=total(plan),flags=[],seen=new Set()
 const issue=(msg,id='')=>flags.push({msg,id})
 if(!src.target)issue('课程标准尚未填写课程目标。')
 if(totals.hours!==src.hours)issue('已排 '+totals.hours+' / '+src.hours+' 学时，请核对课时分配。')
 if((src.basis.theory!==''||src.basis.practice!=='')&&totals.theory!==theoryHours(src))issue('理论学时已排 '+totals.theory+'，按课程比例建议 '+theoryHours(src)+' 学时，请核对。')
 if(src.linked&&plan.rows.some(r=>Number(r.week)>src.weeks))issue('存在超过教学班预计 '+src.weeks+' 周的课次。')
 const missing=src.modules.filter(m=>!plan.rows.some(r=>r.moduleId===m.id))
 if(missing.length)issue('还有 '+missing.length+' 个参考模块没有关联课次。')
 let last=0
 for(const row of plan.rows){
  const u=unitFor(src,plan,row),name='第 '+row.week+' 周 · '+row.topic
  const required=minutesOf(plan,row),sum=u.flow.reduce((a,b)=>a+(+b.minutes||0),0)
  if(sum!==required)issue(name+' 需要 '+required+' 分钟，已安排 '+sum+' 分钟。',row.id)
  if(!row.topic||!row.task||!row.outcome||!u.task||!u.question||!u.goal)issue(name+' 还需要补全任务、目标、成果或问题。',row.id)
  if(u.flow.some(x=>!x.title.trim()||!x.teacher.trim()||!x.student.trim()||!x.why.trim()))issue(name+' 还需核对活动或设计意图。',row.id)
  if(!row.civic)issue(name+' 还需核对思政要素。',row.id)
  if(row.week<last)issue(name+' 的周次早于上一行。',row.id)
  last=row.week
  if(row.moduleId&&!src.modules.some(m=>m.id===row.moduleId))issue(name+' 的参考模块已变化。',row.id)
  if(+row.theory>+row.hours)issue(name+' 的理论学时超过总学时。',row.id)
  const key=JSON.stringify([row.week,row.topic,row.variant])
  if(seen.has(key))issue(name+' 有同名课次，可补充不同的任务或方案名。',row.id)
  seen.add(key)
 }
 return flags
}

function parsePlan(raw,src){
 check(record(raw)&&record(raw.outline)&&Array.isArray(raw.rows)&&raw.rows.length>=1&&raw.rows.length<=120&&record(raw.units),'请保留 1 到 120 个授课单元。')
 const plan={minutes:asInt(raw.minutes,30,50,'每学时应为 30 到 50 分钟。'),outline:{},rows:[],units:{}}
 for(const [key,label] of outline)plan.outline[key]=text(raw.outline[key],2200,'请核对'+label)
 const ids=new Set()
 for(const value of raw.rows){
  check(record(value)&&typeof value.id==='string'&&/^u[a-zA-Z0-9_-]{1,38}$/.test(value.id)&&!ids.has(value.id),'单元编号无效或重复。')
  const id=value.id
  ids.add(id)
  const week=asInt(value.week,1,80,'周次须在 1 到 80 之间。')
  const hours=asInt(value.hours,1,40,'每个单元应安排 1 到 40 学时。')
  const theory=asInt(value.theory,0,hours,'理论学时需要在 0 和本单元总学时之间。')
  const row={id,week,hours,theory,moduleId:text(value.moduleId,90)}
  check(!row.moduleId||src.modules.some(m=>m.id===row.moduleId),'第 '+week+' 周的模块已变化，请重新选择。')
  for(const [k,limit] of Object.entries(fieldLimits))row[k]=text(value[k],limit,'请核对第 '+week+' 周的授课计划')
  plan.rows.push(row)
  if(!Object.hasOwn(raw.units,id))continue
  const u=raw.units[id],item={}
  check(record(u),'请核对单元内容。')
  if(Object.hasOwn(u,'mode')){
   check(modes.includes(u.mode),'请选择练习组织方式。')
   item.mode=u.mode
  }
  for(const [key,limit] of Object.entries(unitLimits))if(Object.hasOwn(u,key))item[key]=text(u[key],limit,'请核对第 '+week+' 周的单元内容')
  if(Object.hasOwn(u,'flow')){
   check(Array.isArray(u.flow)&&u.flow.length>=1&&u.flow.length<=12,'每单元保留 1 到 12 个教学环节。')
   item.flow=u.flow.map((s,i)=>{
    check(record(s)&&assignmentTypes.includes(s.kind),'请核对活动类型。')
    const out={minutes:asInt(s.minutes,1,2000,'每个教学环节至少安排 1 分钟。'),kind:s.kind,resource:text(s.resource,80)}
    for(const [key,limit] of Object.entries(stepsLimits))out[key]=text(s[key],limit,'请核对第 '+(i+1)+' 个环节的内容')
    check(out.title&&!/[、\n\r]/.test(out.title),'请填写环节名称，名称中不要输入顿号或换行。')
    return out
   })
  }
  if(Object.keys(item).length)plan.units[id]=item
 }
 if(raw.moves!==undefined){
  check(src.linked&&Array.isArray(raw.moves)&&raw.moves.length<=60,'仅本班计划可保留调课说明。')
  plan.moves=raw.moves.map(x=>{
   check(record(x)&&x.from!==x.to&&typeof x.reason==='string'&&x.reason.trim()&&x.note,'请核对本班调课说明。')
   return {from:text(x.from,40),to:text(x.to,40),note:text(x.note,240),reason:text(x.reason,200),batch:text(x.batch,90),version:asInt(x.version,0,100000,'请核对依据版本。')}
  })
 }
 check(Object.keys(raw.units).every(id=>ids.has(id)),'有不再对应授课计划的单元，请核对。')
 check(new TextEncoder().encode(JSON.stringify(plan)).length<=218000,'本份设计的文字过多，请缩短长段内容，将参考材料放入知识库。')
 return plan
}
function faculty(c,k){
 const select=x=>x?{...x,history:x.history||[]}:null
 return {practiceSignals:I.evidence(c,k),designs:{general:select(c.designBase),current:select(k&&c.designGroups?.[k.id])},
   unitOrigin:c.unitOrigins?.[c.planId]||null}
}
function usable(m,resource,src,klass,at){
 return !!resource&&resource.status==='ready'&&m.active(resource,at)&&resource.study&&
  (src.scope==='general'?(!resource.scope||resource.scope==='course'):m.permits(resource,klass))
}
function toLesson(src,plan,id){
 const i=plan.rows.findIndex(r=>r.id===id)
 check(i>=0,'请先选择授课单元。')
 const row=plan.rows[i],u=unitFor(src,plan,row)
 const flow=u.flow.map(x=>x.title+' · '+x.minutes+' 分钟')
 const title='第 '+(i+1)+' 次课 · '+row.topic
 return {lesson:title,lessonModule:row.moduleId,flow,minutes:minutesOf(plan,row),
  prompt:u.question,task:u.task,resourceIds:[...new Set(u.flow.map(x=>x.resource).filter(Boolean))]}
}
function install(M){
 M.extend(({user,c,k,d,action,data,at,teacher,result,uid})=>{
  if(action!=='design.save'&&action!=='design.prepare')return false
  teacher()
  const {scope,rev}=data
  check(scope==='general'||k&&scope===k.id,'请回到选定教学班后再操作。')
  const stored=scope==='general'?c.designBase:c.designGroups?.[scope]
  check((stored?.rev||0)===rev,'这份课程设计已被更新，请刷新后比对。')
  const src=source({user,course:c.id,draft:d,klass:k,standards:M.standardVersions(c),...Q.faculty(c,at)},scope,data.batch||'')
  check(sameBasis(data.basis,src.basis),'课标或调研依据已更新，请刷新并核对。')
  const plan=parsePlan(data.plan,src)
  for(const unit of Object.values(plan.units))for(const step of unit.flow||[]){
   if(!step.resource)continue
   const r=c.resources.find(x=>x.id===step.resource)
   check(usable(M,r,src,k,at),'流程中有资料未入库、授权已失效或不适用于本班，请移除或替换。')
  }
  const history=stored?[{at:stored.at,rev:stored.rev,basis:stored.basis,plan:stored.plan},...(stored.history||[])].slice(0,2):[]
  const entry={rev:rev+1,at,plan,basis:src.basis,history}
  if(action==='design.prepare'){
   check(data.confirm===true,'请预览并确认创建课次草稿。')
   check(data.planId===(c.planId||c.id+'-base'),'当前备课草稿已切换，请刷新后重试。')
   const row=plan.rows.find(x=>x.id===data.unit)
   check(row,'这份设计中找不到该单元。')
   const u=unitFor(src,plan,row)
   check(row.topic&&row.task&&row.outcome&&u.goal&&u.question&&u.task,'请先补全本课任务、成果、目标和观察问题。')
   check(u.flow.reduce((n,x)=>n+x.minutes,0)===minutesOf(plan,row),'环节时长与本单元学时不符，请先配平。')
   const lesson=toLesson(src,plan,row.id)
   check(lesson.flow.join('\n').length<=440,'请缩短教学环节名称。')
   if(row.moduleId)check(M.modulesOf(d).some(m=>m.id===row.moduleId),'本班固定课标中的模块已不在本体课。可在授课计划中暂不指定模块，或先核对课标。')
   c.plans??=[]
   c.plans.push({id:c.planId||c.id+'-base',body:M.lessonCopy(d),at})
   c.planId=uid('plan')
   const base=M.lessonCopy(M.seedDraft(d.name))
   Object.assign(d,base,lesson,{lessonFlow:null})
   // Do not store grade criteria, private guidance or survey analysis in
   // the public draft. This teacher-only reference follows the new plan ID.
   c.unitOrigins??={}
   c.unitOrigins[c.planId]={id:row.id,scope,week:row.week,edition:src.edition,rev:entry.rev,label:src.title,
    basisLabel:src.survey?'《'+src.survey.title+'》V'+src.survey.version+' · '+src.survey.submitted+'/'+src.survey.total+' 人已交':'',
    moves:(plan.moves||[]).filter(m=>[m.from,m.to].includes(row.id)),topic:row.topic,project:row.project,goal:u.goal,outcome:row.outcome,mode:u.mode,rubric:u.rubric,flow:copy(u.flow),at,
    support:u.support,stretch:u.stretch,practice:u.practice,feedback:u.feedback,adjustment:u.adjustment}
   result.designPlan=c.planId
  }
  if(scope==='general')c.designBase=entry
  else (c.designGroups??={})[scope]=entry
  result.designRev=entry.rev
  return true
 })
}
const api={source,reportList,aggregate,findings,advice,guidance,intro,classScopes,sameBasis,proposedOutline,schedule,makeRow,start,detached,buildUnit,unitFor,minutesOf,splitTime,total,checks,parsePlan,faculty,install,toLesson,usable,outline,fieldLimits,unitLimits,stepsLimits,modes,assignmentTypes}
global.CourseDesign=api
if(typeof module==='object'&&module.exports)module.exports=api
})(globalThis)
