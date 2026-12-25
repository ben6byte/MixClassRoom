'use strict'
// A course owns one graph. All ten maps are projections over the same stable
// node IDs. Relations point from a prerequisite/source to the node that cites it.
// No teacher research notes are copied into a release, room or learner record.
;(function(root,V){
const filmModes=['项目任务式','案例式','工作过程式','能力导向','章节式','主题式','情境式','混合式']
const fields=(...a)=>a.map(([key,label,hint,options,max])=>({key,label,hint,options,max:max||180}))
const defs=[
 {kind:'industry',label:'行业图谱',icon:'factory',tag:'工作领域',hint:'从产品与服务界定工作对象和业务边界。',impact:'课程性质与定位',from:{},required:[],
  fields:fields(['domain','工作领域','围绕哪类业务与工作对象展开'],['product','产品与服务','面向谁，交付什么'],['region','区域与产业变化','行业环境、技术变化与适用范围'])},
 {kind:'job',label:'岗位图谱',icon:'case',tag:'典型工作任务',hint:'把岗位放进具体情境，明确任务、交接与责任。',impact:'课程定位、岗位任务与能力分析、教学模块',from:{industry:'界定工作情境'},required:['industry'],
  fields:fields(['task','典型工作任务','谁在什么条件下完成什么'],['evidence','交接成果','交给下一岗位的成果及记录'],['flow','流程与责任边界','上游交付、本岗判断与下游复核'])},
 {kind:'occupation',label:'职业能力图谱',icon:'target',tag:'岗位胜任要求',hint:'分析典型任务，提炼胜任完整工作所需的判断和行动。',impact:'岗位能力要求、教学模块、教学条件',from:{job:'提炼职业能力',major:'标定培养水平'},required:['job'],
  fields:fields(['action','综合行动','完整工作中要独立作出哪些决定'],['criterion','岗位质量要求','交付怎样才算合格'],['condition','工作条件与约束','资源、对象与条件变化'])},
 {kind:'major',label:'专业图谱',icon:'cap',tag:'培养规格与分工',hint:'落实专业培养要求，划分前修、本课与后续课程的责任。',impact:'课程定位、课程分工、教学条件',from:{industry:'提供产业依据',job:'确定职业面向',knowledge:'论证设课'},required:['job'],
  fields:fields(['indicator','培养规格与指标点','毕业时学生须独立完成什么'],['role','本课程承担的责任','哪些要求由本课程培养、评价'],['before','前修与已有水平','其他课程已经解决了什么'],['next','后续课程与进阶','交给哪门课继续训练和评价'],['resources','学时与实施条件','实训环境、设备和学时约束'])},
 {kind:'course',label:'课程能力图谱',icon:'hub',tag:'学习成果与评价证据',hint:'汇合职业要求与专业分工，确定学生独立完成的任务、水平和证据。',impact:'总体目标、教学模块、教学实施、考核与评价',from:{occupation:'映射职业能力',major:'分配课程责任',course:'前置课程能力'},required:['occupation','major'],
  fields:fields(['action','独立行动与判断','给定哪些条件，学生独立判断或完成什么'],['criterion','达成判据','哪些可观察的表现说明达到要求'],['evidence','个人成果与证据','学生拿什么证明，怎样区分个人贡献'],['support','允许帮助与撤除时机','练习时提供什么，验证时撤去什么'],['level','培养阶段','选择阶段',['基础理解','专项训练','专项应用','综合应用','迁移创新']],['module','教学模块','可与其他课程能力共用同一模块',null,80],['mode','教学组织方式','选择方式',filmModes],['hours','模块学时','待核定',null,4],['decision','筛选与重组依据','说明对职业任务的筛选、重组、分解、分级与配置'])},
 {kind:'skill',label:'技能图谱',icon:'tool',tag:'操作与判断',hint:'说明训练什么动作、何时撤去帮助、如何独立验证。',impact:'技能目标、教学模块、教学实施',from:{course:'分解技能目标',skill:'前置技能'},required:['course'],
  fields:fields(['action','技能表现','条件、操作或认知动作'],['criterion','熟练程度与要求','独立完成的标准'],['support','训练与撤除提示','练习时提供的支架及撤除时机'])},
 {kind:'knowledge',label:'知识图谱',icon:'book',tag:'范围与深度',hint:'同一知识点可供多项能力使用，按必需、够用选入本课。',impact:'知识目标、教学内容',from:{course:'选取课程知识',skill:'限定知识深度',knowledge:'先修知识'},required:[],
  fields:fields(['action','原理与适用边界','解释什么现象，哪些情形例外'],['depth','掌握深度','选择要求',['了解','理解','应用','分析','评价','创造']],['reason','课程选取依据','技能调用、专业基础或通识要求'],['discipline','所属知识领域','学科、理论或实践来源'])},
 {kind:'quality',label:'素质图谱',icon:'people',tag:'跨情境表现',hint:'观察学生在不同任务中的稳定行为，保留多次证据。',impact:'素质目标、教学模块、评价证据',from:{course:'细化素质目标'},required:['course'],
  fields:fields(['action','可观察行为','学生实际做了什么'],['context','跨情境观察','换任务后如何再次观察'],['evidence','多次表现证据','分别保留哪些记录，避免一次定性'])},
 {kind:'value',label:'思政图谱',icon:'heart',tag:'价值判断与行动',hint:'把育人要求放到具体职业冲突中，核对判断、理由和行动。',impact:'思政目标、教学模块、课程思政',from:{course:'明确思政目标'},required:['course'],
  fields:fields(['action','价值判断与行动','学生如何辨析并采取行动'],['context','利益相关者与冲突','不同选择分别影响谁'],['evidence','理由与行动证据','以何种选择、说明和修订取证'],['direction','育人方向','落实的育人要求'])},
 {kind:'question',label:'问题图谱',icon:'question',tag:'驱动探究与复测',hint:'从作品偏差提出不同假设，换情境复测，再反馈教学。',impact:'教学设计与实施、考核与评价、质量改进',from:{course:'对应达成判据',skill:'检查技能',knowledge:'澄清原理',quality:'观察行为',value:'辨析选择',question:'递进或对照'},required:['course'],
  fields:fields(['type','问题类型','选择类型',['驱动问题','工作难题','学科疑问','学习障碍','变式复测']],['phenomenon','待观察的现象与证据','用作品或操作表现描述偏差'],['causes','可能的不同成因','列出待验证的假设'],['probe','区分原因的追问','用什么证据区分假设'],['retest','换情境独立复测','改变什么条件，如何判断'],['feedback','改进教学','多次复现后需复核哪些教学安排'])}
]
const by=Object.fromEntries(defs.map(d=>[d.kind,d]))
const targets=['skill','knowledge','quality','value']
const get=(g,id)=>g.nodes.find(n=>n.id===id)
const list=(g,kind)=>g.nodes.filter(n=>n.kind===kind)
const parents=(g,n,k)=>g.nodes.filter(t=>n.links.includes(t.id)&&(!k||k===t.kind))
const children=(g,n,k)=>g.nodes.filter(t=>t.links.includes(n.id)&&(!k||k===t.kind))
const active=(g,k)=>list(g,k).filter(t=>t.use)
const copy=x=>structuredClone(x)
const ok=(v,s)=>{if(!v)throw Error(s)}
const str=(v,max)=>{ok(typeof v==='string'&&v.length<=max,'图谱字段格式或长度不符，请核对。');return v.trim()}
const cleanId=s=>{ok(typeof s==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(s),'节点编号无效。');return s}
const node=(kind,id,title,f={},links=[],source='',use=true,unit='')=>({id,kind,title,fields:Object.fromEntries(by[kind].fields.map(q=>[q.key,String(f[q.key]??'')])),links,source,use,unit})
// Professional knowledge can justify a programme, which in turn assigns a
// course. That is a design loop. Prerequisite edges within a map must be acyclic.
function wouldCycle(g,n,p){
 if(n.kind!==p.kind)return false
 const seen=new Set(),todo=[p]
 while(todo.length){
  const t=todo.pop()
  if(t.id===n.id)return true
  if(!seen.has(t.id)){seen.add(t.id);todo.push(...parents(g,t,n.kind))}
 }
 return false
}
function validate(g){
 ok(g&&Number.isSafeInteger(g.version)&&g.version>=0&&Array.isArray(g.nodes)&&g.nodes.length<=300,'每门课的试用图谱最多保留 300 个节点。')
 ok(new TextEncoder().encode(JSON.stringify(g)).length<235*1024,'图谱过大，请精简来源或节点说明后保存。')
 const ids=new Set(),nodes=[]
 for(const t of g.nodes){
  ok(t&&Object.hasOwn(by,t.kind)&&t.fields&&typeof t.use==='boolean','图谱类型或适用范围无效。')
  const id=cleanId(t.id),title=str(t.title,80),fields={}
  ok(!ids.has(id),'请检查重复的节点编号。');ids.add(id)
  ok(title,'请填写'+by[t.kind].label+'中的节点名称。')
  ok(Array.isArray(t.links)&&new Set(t.links).size===t.links.length,'请检查重复的关联。')
  for(const f of by[t.kind].fields){
   const val=str(t.fields[f.key]??'',f.max)
   if(val&&f.options)ok(f.options.includes(val),'请核对「'+f.label+'」的选项。')
   if(val&&f.key==='hours')ok(/^[1-9]\d{0,3}$/.test(val)&&+val<=2000,'请将模块学时设为 1 至 2000 之间的整数。')
   fields[f.key]=val
  }
  nodes.push(node(t.kind,id,title,fields,t.links.map(cleanId),str(t.source??'',240),t.use,t.kind==='course'&&t.unit?cleanId(t.unit):''))
 }
 const next={version:g.version,nodes}
 const index=new Map(nodes.map(n=>[n.id,n])),visiting=new Set(),done=new Set()
 function visit(n){
  if(done.has(n.id))return
  ok(!visiting.has(n.id),'前置关系不能成环，请重新选择。')
  visiting.add(n.id)
  for(const id of n.links){
   const p=index.get(id)
   ok(p&&Object.hasOwn(by[n.kind].from,p.kind),'存在失效或不适用的关联，请重新选择来源。')
   if(n.kind===p.kind)visit(p)
  }
  visiting.delete(n.id);done.add(n.id)
 }
 nodes.forEach(visit)
 return next
}

// Original, editable classroom examples. No imported job survey, school
// approval, actual student work or hidden model inference is implied.
const film=[
 {
  job:'从采访素材到一页剧本，编剧负责核对事实，导演确认可拍性',
  occupation:['把选题转化为可拍的情节','辨别事实与虚构，取舍情节并组织行动','人物行动能建立因果，场景符合拍摄条件','有限场景与演员'],
  course:['用人物行动建构冲突','读两份人物小传，独立改写一个冲突场景','观众能从动作看出人物目的与转折','一页分场剧本和删改理由','练习时提供情节卡，验证时撤去范例','专项应用','保留叙事取舍，项目立项由教师负责'],
  skill:['动作化改写','把解释性台词改写为动作','不用旁白也能交代人物目的','先对照案例，再独立改写一场戏'],
  knowledge:['戏剧动机与因果','解释动机、障碍和行动之间的因果关系','分析','区分戏剧动作与事件堆砌','剧作基础'],
  quality:['倾听与修订','记录试读反馈并说明取舍','比较剧本试读和现场改词','两次意见记录与修订痕迹'],
  value:['真实表达与人物尊严','辨别刻板印象并修改人物行动','戏剧冲突与原型人物尊严发生冲突','说明删改依据并对照两稿','尊重劳动者与真实生活'],
  question:['去掉旁白，还能看出人物为何离开吗？','试读者无法复述人物动机','缺少触发事件，或行动没有呈现选择','对照两版剧本，标出人物改变计划的瞬间','换一组人物，仅用动作写出转折','补充行动因果的短练习']
 },{
  job:'接收分场剧本，确定调度和机位，向摄影与剪辑交接',
  occupation:['组织空间连续的镜头叙事','综合判断动作方向、机位与剪接关系','方向可辨，视线匹配，越轴有明确过渡','机位受限的室内外衔接'],
  course:['设计并修订连贯的动作段落','为《转角书屋》进门段落独立选择拍摄侧，复剪并解释取舍','进门方向清楚，能区分镜像与越轴，修改保留人物原意','两版机位图、对照样片和个人答辩','练习提供轴线提示，换场景后独立标注与复剪','综合应用','把分镜与复剪重组为一次完整判断，现场安全由教师把关'],
  skill:['选择机位与复剪动作','标出运动轴线，选择拍摄侧并复剪动作段落','换机位后仍能保持动作方向清楚','先用可移动机位图，再撤去轴线标注'],
  knowledge:['运动轴线与方向连续性','解释拍摄侧、镜像与银幕运动方向的关系，说明过渡镜头的作用','分析','用于判断换机位后能否连续剪接','视听语言'],
  quality:['交接复核与改进','依据反馈修订机位图，与团队确认变动','比较走位排练和成片返修的交接','两轮改图记录和同伴确认单'],
  value:['尊重人物原意','对照原片检查重新组接是否歪曲人物原意','叙事冲击力与人物真实意图之间的冲突','给出保留或改剪的理由与对应片段','坚持真实表达与职业责任'],
  question:['为什么走进书屋看起来像折返？','对照两版机位图和进门样片，标出方向突变的切点','拍摄侧越过轴线，或素材被水平镜像','核查原片招牌和机位图，分别关掉镜像与更换拍摄侧试剪','改为从另一侧进入车站，独立选机位并说明方向','若反复混淆，先辨别素材镜像，再复核拍摄侧']
 },{
  job:'承接分镜与美术设定，对实拍和生成素材分类并提交来源单',
  occupation:['管理镜头一致性与来源','在实拍与生成之间选取方案并核验接片','造型和光向连贯，素材来源可追溯','固定角色设定和有限生成次数'],
  course:['核验相邻镜头的连续性','独立比对两版镜头，选择并修订角色或光向不连贯的画面','指出不一致的位置并以原始设定论证修改','镜头对照表、样片与来源记录','练习使用检查表，验证时自行制定复核顺序','专项应用','兼顾设备条件和个人复核责任'],
  skill:['镜头比对与修正','逐帧比对相邻镜头并修正光向或服装差异','独立提交可以连续剪接的两镜','先示范一处差异，再自主查找其他差异'],
  knowledge:['光向与造型连续性','解释主光位置、反射与角色识别线索','应用','支持判断生成镜头是否可用','摄影与造型'],
  quality:['规范留档','记录关键参数和材料来源','在实拍与生成两类任务中复核','两份可追溯的来源和修改记录'],
  value:['肖像与素材权益','识别使用边界，说明授权和 AI 使用范围','制作便利与被摄者选择权发生冲突','提交替代方案与使用说明','尊重他人权益'],
  question:['同一个人物为什么像换了演员？','比对人物设定和连续两镜','服装细节变化或主光位置反转','固定服装后只改变光向做对照','换一场景，独立复核角色连续性','增加一次单变量比对练习']
 },{
  job:'接收镜头与修改单，输出审看版，复核后由授权人交付',
  occupation:['完成声画质检与交付','结合叙事节奏、声音和字幕反馈调整成片','叙事连贯，字幕准确，版本可核对','多终端播放与交付时限'],
  course:['独立完成短片返修与交付','根据放映反馈定位声画问题，独立调整剪点并复核交付版','能说清修改依据，两个终端均可顺畅观看','成片、时间码修订单与交付检查表','练习提供质检表，验收时独立设计检查步骤','综合应用','课堂重在自检与返修，正式发布需另行核准'],
  skill:['声画剪接与质检','按时间码定位并修正声画错位','换终端检查音画与字幕同步','先按清单核对，再独立完成整段质检'],
  knowledge:['声画同步与节奏','解释剪接点、声音延续和情绪节奏的关系','应用','用于区分技术错位和叙事处理','非线性编辑'],
  quality:['反馈闭环','逐条核对修改意见并验证修订结果','比较内部审片与交付复核','两次返修对照与复核签记'],
  value:['审慎传播','核实引文、来源与署名，说明取舍','传播效果与原始语境之间的冲突','保留核实过程并修正误导性剪接','公共责任与诚信表达'],
  question:['对白迟了一拍，是设计还是错位？','对照口型、波形与情绪转折','音轨偏移或有意的声音延续','对照原始素材与导出片，标出同步点','更换一段对白，独立解释并修正错位','加入导出后复听和交叉检查']
 }
]
function seed(d){
 const nodes=[],base=V.jobs(d)
 const current=V.readJobs(d.standard.find(V.jobSection)?.body).rows
 const work=(current.length?current:base).slice(0,24)
 const modules=d.standard.find(t=>t.modules)?.modules||[],defaults=V.modules(d,work)
 const isFilm=V.cinema(d),example='教学示例 · 待教师核定'
 const add=(k,id,title,data,links=[],use=true,src=example,unit='')=>{
  const f=Array.isArray(data)?Object.fromEntries(by[k].fields.map((q,i)=>[q.key,data[i]])):data
  nodes.push(node(k,id,title,f,links,src,use,unit))
 }
 add('industry','industry1',isFilm?'影视与数字内容制作':'专业服务与项目实施',isFilm?['微短剧策划、拍摄与后期制作','面向移动端观众的叙事短片','实拍与生成影像协同制作，区域需求待调研']:['围绕专业实践组织项目交付','满足服务对象的项目需求','具体产业与地区待调研'])
 add('major','major1',d.major||'专业培养要求',[isFilm?'围绕创作意图完成协作制作，独立说明关键创作选择':'结合项目需求完成方案、实施和验证',
  isFilm?'本课负责镜头叙事的综合应用与独立返修评价':'本课承担项目实施与独立核验',
  d.info?.previous||(isFilm?'视听语言与剧作基础':'专业基础'),d.info?.next||(isFilm?'综合实训中迁移到多场景创作':'综合实训'),
  [d.hours?d.hours+' 学时':'',isFilm?'机位模拟、拍摄设备与剪辑工作站':'实训环境与项目材料'].filter(Boolean).join('，')],
  ['industry1',...work.map((_,i)=>'job'+i),...(isFilm?['foundation']:[])])
 if(isFilm)add('knowledge','foundation','景别与画面构成',['解释景别、取景范围与注意力的关系','理解','专业基础，前修课程已承担','视听语言'],[],false)
 for(const [i,row] of work.entries()){
  const [job,task,ability,evidence]=row
  const n=base.findIndex(r=>r[0]===job),z=isFilm&&n>=0?film[n]:null
  const m=modules.find(t=>t.job&&t.job===job)||defaults[i]
  const source=current.length?'本课岗位分析 · 待核定':example
  const j='job'+i,o='occupation'+i,c='course'+i,s='skill'+i,k='knowledge'+i
  const cut=(v,max=180)=>(v||'').slice(0,max)
  add('job',j,cut(job,80)||'待核定岗位 '+(i+1),[cut(task),cut(evidence),z?.job],['industry1'],true,source)
  const occ=z?z.occupation:[cut(ability||job,80),ability,'按约定完成交付并能说明取舍','给定项目任务与条件']
  add('occupation',o,occ[0],[cut(z&&ability===base[n][2]?occ[1]:ability||occ[1]),occ[2],occ[3]],[j],true,source)
  const a=z?z.course:[cut(job+'任务实践',80),cut(task),'能说明关键选择并独立核验成果',cut(evidence),'撤去步骤提示后独立完成','专项应用','依据本课教学条件选择实践任务']
  add('course',c,a[0],[a[1],a[2],a[3],a[4],a[5],cut(m?.title,80),filmModes.includes(m?.mode)?m.mode:'项目任务式',m?.hours,a[6]],[o,'major1'],true,example,m?.id||'')
  const skill=z?.skill||[cut(job+'操作',80),cut(task),'独立操作并解释判断','从演示过渡到自主完成']
  add('skill',s,skill[0],skill.slice(1),[c])
  const knowledge=z?.knowledge||[cut(job+'依据',80),cut(ability),'应用','支持完成典型任务','专业基础']
  add('knowledge',k,knowledge[0],knowledge.slice(1),[c,s,...(z&&n===1?['foundation']:[])])
  const quality=z?.quality||[cut(job+'过程复核',80),'按分工复核个人交付结果','在新任务中再次观察交接','两次交接记录']
  add('quality','quality'+i,quality[0],quality.slice(1),[c])
  const value=z?.value||[cut(job+'职业责任',80),'说明对服务对象的影响并采取行动','交付进度与质量之间的冲突','依据记录说明选择','诚信与责任']
  add('value','value'+i,value[0],value.slice(1),[c])
  const q=z?.question||[cut('如何验证'+job+'的成果？',80),'对照需求与交付材料','要求不清或执行偏差','复核原始条件与过程记录','更换对象后重新验证','据重复偏差调整示范']
  add('question','question'+i,q[0],['驱动问题',...q.slice(1)],[c,s,k])
 }
 return validate({version:0,nodes})
}

function issues(g){
 const out=[]
 const add=(kind,id,text)=>out.push({kind,id,text})
 for(const d of defs){
  const all=list(g,d.kind)
  if(!all.length)add(d.kind,'','还没有节点')
  for(const n of all.filter(t=>t.use)){
   const f=n.fields
   const missing=d.required.filter(k=>!parents(g,n,k).some(p=>p.use))
   if(missing.length)add(n.kind,n.id,'待关联'+missing.map(k=>by[k].label).join('、'))
   const must=({industry:['domain','product'],job:['task','evidence'],occupation:['action','criterion'],major:['indicator','role'],course:['action','criterion','evidence','module'],skill:['action','criterion'],knowledge:['action','depth'],quality:['action','context','evidence'],value:['action','context','evidence'],question:['probe','retest']})[n.kind]
   const blank=must.filter(k=>!f[k]).map(k=>d.fields.find(q=>q.key===k).label)
   if(blank.length)add(n.kind,n.id,'待补充'+blank.join('、'))
   if(n.kind==='knowledge'&&!parents(g,n).some(p=>p.use&&['course','skill'].includes(p.kind))&&!f.reason)add(n.kind,n.id,'请关联课程能力、技能或写明基础知识选取依据')
   if(n.kind==='course'){
    const missing=targets.filter(k=>!children(g,n,k).some(q=>q.use))
    if(missing.length)add(n.kind,n.id,'未覆盖'+missing.map(k=>by[k].label.slice(0,2)+'目标').join('、'))
    if(!children(g,n,'question').some(q=>q.use))add(n.kind,n.id,'尚未配置驱动问题或复测')
   }
   if(n.kind==='job'&&!children(g,n,'occupation').some(q=>q.use))add(n.kind,n.id,'尚未提炼职业能力')
   if(n.kind==='occupation'&&!children(g,n,'course').some(q=>q.use))add(n.kind,n.id,'待确定由哪项课程能力承接')
   if(!n.source)add(n.kind,n.id,'补充来源与依据，便于后续核定')
  }
 }
 return out
}
function changes(prev,next){
 const summary=[]
 for(const d of defs){
  const old=list(prev,d.kind),current=list(next,d.kind)
  if(JSON.stringify(old)===JSON.stringify(current))continue
  const created=current.filter(n=>!get(prev,n.id)).length
  const removed=old.filter(n=>!get(next,n.id)).length
  const updated=current.filter(n=>get(prev,n.id)&&JSON.stringify(n)!==JSON.stringify(get(prev,n.id))).length
  summary.push({kind:d.kind,created,removed,updated})
 }
 return summary
}
function save(c,doc,at){
 const next=validate(doc)
 ok(next.version===(c.atlas?.version||0),'图谱已在其他窗口更新，请刷新后重新核对。')
 const diff=changes(c.atlas?.version>0?c.atlas:{nodes:[]},next)
 if(!diff.length&&c.atlas?.version>0)return
 next.version++
 c.atlas=next
 c.atlasLog=[...(c.atlasLog||[]),{version:next.version,at,count:next.nodes.length,diff}].slice(-24)
}
function remove(g,id){
 ok(get(g,id),'该节点已被移除。')
 return {...g,nodes:g.nodes.filter(n=>n.id!==id).map(n=>({...n,links:n.links.filter(p=>p!==id)}))}
}
function impact(g,n){
 const result=[],seen=new Set([n.id]),todo=[n]
 while(todo.length){
  for(const p of children(g,todo.shift()))if(!seen.has(p.id)&&p.use){seen.add(p.id);result.push(p);todo.push(p)}
 }
 return result
}
const api={defs,by,targets,get,list,parents,children,active,node,wouldCycle,validate,seed,issues,changes,save,remove,impact,copy}
if(typeof module==='object'&&module.exports)module.exports=api
else root.CourseAtlas=api
})(globalThis,typeof module==='object'&&module.exports?require('./vocational.js'):globalThis.Vocational)
