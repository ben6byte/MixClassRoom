'use strict'
// Fictional practice project. Build the actual course design and convert it
// through the normal design.prepare action instead of hardcoding page markup.
;(function(root,B,L,P){
function create(M){
 const at='2026-12-26T10:00:00.000Z'
 let state=M.init({vocational:true,explore:true,lessonSamples:true})
 state.prepSchema=1
 let c=state.courses[0]
 c.classes.push({id:'k2',name:'2402 班',term:'秋季',hours:64,members:['guest'],requests:[]})
 c.atlas=structuredClone(L.graph(c));c.atlas.version=1
 c.atlas.nodes.push(
  {id:'taking',kind:'skill',title:'调度演员动作',fields:{action:'给出能执行的起点、停顿与动作落点。',criterion:'场记可复测，演员能重复。',support:'先走位，再实拍。'},source:'微电影编导 · 示例教学设计',links:['course1'],unit:'',use:true},
  {id:'duration',kind:'knowledge',title:'镜头时长与叙事节奏',fields:{action:'在总时长不变时，比较停顿位置怎样影响观众对人物的判断。',depth:'应用',reason:'控制镜头节奏',discipline:'影视导演'},source:'微电影编导 · 示例教学设计',links:['course1','taking'],unit:'',use:true})
 const shared={sample:true,tags:['现场导演','项目五'],status:'ready',shelf:'课程知识库',scope:'course',study:true,expiry:'',classId:'',people:[],source:'项目五 · 教师自制示例'}
 c.resources.unshift(
  {...shared,id:'bookstore',title:'书店打烊 · 两版对照',version:2,format:'视频',purpose:'示范案例',nodeIds:['duration','taking','course1'],
   content:'同一情境的两种节奏处理。课堂示意分镜，按片段授权。',parts:[
    {id:'a',title:'书店打烊 · A 版',range:'00:08–00:20',content:'甲推来钥匙，乙伸手又收回，甲看向门口。请找出动作的起止点。',study:true,display:true,art:'bookA'},
    {id:'b',title:'书店打烊 · B 版',range:'00:32–00:44',content:'让指尖悬在钥匙上方，多停两拍，再收回手。抬眼后提早结束。',study:false,display:true,art:'bookB'}]},
  {...shared,id:'logsheet',title:'三镜场记记录表',format:'表格',purpose:'实践任务',nodeIds:['taking','duration'],
   content:'镜次 ｜ 导演口令 ｜ 计划秒数 ｜ A 版实测 ｜ B 版实测 ｜ 调整依据\n01　推钥匙\n02　伸手又收回\n03　看向门口\n两版合计分别为 ____ 秒、____ 秒。'},
  {...shared,id:'bookstory',title:'书店打烊 · 情境阅读',format:'文本',purpose:'知识讲解',nodeIds:['duration'],
   content:'书店即将打烊。甲推来一把钥匙。乙伸手又收回，甲望向门口。用三镜拍完这段动作，总时长 12 秒。'},
  {...shared,id:'criteria',title:'镜头时长 · 公开量规',format:'文本',purpose:'评价工具',nodeIds:['taking','duration'],
   content:'每版三镜合计 12 秒，实测允许偏差 0.5 秒。动作完整，停顿可辨，能说清如何根据反馈修订。'})
 const v=M.stateFor(state,'teacher','c1','k1')
 const src=B.source(v,'general',''),plan=B.start(src),row=plan.rows[4]
 plan.minutes=45
 plan.rows.splice(5,0,{...row,id:'u5b',hours:2,theory:0})
 Object.assign(row,{project:'项目五 · 现场导演',topic:'把控镜头时长',hours:2,theory:1,task:'用三镜拍摄书店打烊的十二秒。',outcome:'两版三镜试拍、场记表和一条个人解释',focus:'人物动作的起止与停顿',difficulty:'在总时长不变时突出犹豫',chapter:'项目五 / 现场导演',homework:'根据同伴意见复拍一个镜头。'})
 const unit=B.buildUnit(src,plan,row)
 const stages=[
  [8,'先比较动作起止点，再讨论停顿的长短。','指出看出犹豫的时刻，并说出依据。','bookstory'],
  [5,'出示任务和公开量规，明确个人与小组证据。','复述交什么、怎样判断。','criteria'],
  [7,'收集初判，不公开参考答案。','独立判断从哪一镜借时间。',''],
  [50,'先比较动作起止点，再讨论停顿的长短。','分工试拍，记时、互看、调整后复拍。','logsheet'],
  [15,'换情境，撤去提示，独立验证。','独立写出三镜时间、导演口令和取舍理由。',''],
  [5,'对照初判和成片，引导学生解释。','复盘调整的那一拍。','']]
 unit.flow.forEach((s,i)=>{[s.minutes,s.teacher,s.student,s.resource]=stages[i]})
 Object.assign(unit,{goal:'控制三镜总长，用停顿表现人物的犹豫。',question:'同样 12 秒，哪一刻让你看出乙在犹豫？',task:'横拍推钥匙、伸手又收回、看向门口三镜。小组交两版试拍及场记，个人独立写导演口令。',rubric:'核对三镜总长、停顿变化和反馈依据。个人能独立安排三镜并解释取舍。',practice:'分工、走位、试拍、互看和复拍。',board:'动作起点 → 停顿 → 落点 → 复测',transfer:'换一个情境设计时长，独立说明判断。',professional:'现场导演 · 调度与节奏'})
 plan.units[row.id]=unit
 state=M.update(state,'teacher','design.prepare',{scope:'general',rev:0,basis:src.basis,plan,unit:row.id,planId:c.planId,confirm:true},{course:'c1',classId:'k1'},at).state
 c=state.courses[0]
 const d=c.draft,book=P.makeBook(c)
 const S=book.studio,F=book.lessonFlow
 S.project=row.project
 Object.assign(book,{lesson:'把控镜头时长',memo:'教师备忘 · 核对计时器和桌面位置标记。',answer:'教师示范答案 · 3、5、4 秒。允许有依据的其他安排。',helper:0,verify:'now'})
 let n=0
 const ref=(id,part='',kind='file')=>P.reference(c,id,part,kind)
 const add=(id,kind,title,text,minutes,props={})=>P.slot(book,id).cards.push(P.defaultCard(kind,title,text,{id:'demo'+(++n),minutes,...props}))
 function work(id,key,title,text,minutes,options={}){
  const j={id:key,title,text,kind:'作业',mode:'solo',open:'teacher',criteria:'',percent:100,independent:false,graded:false,depends:'',...options}
  S.jobs.push(j);add(id,j.kind,title,'',minutes,{job:key})
 }
 const outside=(id,phase,title,minutes)=>{
  F.steps.push({id,code:phase,title,minutes,kind:'其他活动',teacher:'',student:'',why:'',outcome:'',feedback:'',display:'',resources:[]})
  S.slots.push({id,phase,cards:[]})
 }
 outside('before','课前','情境预读',8)
 outside('after','课后','反馈与返修',15)
 add('before','章节','读故事，带着初判进课堂','标出一个需要留时间的动作，带着理由进课堂。',8,{refs:[ref('bookstory'),ref('logsheet')]})
 add('s1','视频','两版对照 · 课堂展示','先看动作落点，再比较时间分配。',4,{to:'screen',refs:[ref('bookstore','a'),ref('bookstore','b')]})
 work('s1','talk','在哪一刻看出犹豫？','写出一个具体时刻和画面依据。',4,{kind:'主题讨论'})
 P.slot(book,'s2').cards[0].minutes=5
 work('s3','diagnosis','初判 · 从哪一镜借时间','若延长伸手这一镜，怎样保持总时长？先独立判断。',7,{kind:'自测'})
 P.slot(book,'s4').cards=[]
 add('s4','示范','同样 12 秒，哪里要多停一拍？','先看伸手和收回的时刻。把停顿延长两秒，试试从哪一镜借回时间。',8,{refs:[ref('bookstore','a'),ref('duration','','node')]})
 add('s4','线下课堂','分工与走位','分导演、演员、摄影与场记，核对三镜计划。',10,{refs:[ref('taking','','node')]})
 add('s4','自定义','拍摄 A 版','按计划试拍，记下实测时长与看不清的动作。',16,{refs:[ref('logsheet')]})
 add('s4','自定义','邻组互看','记录一条能落实到画面的修改建议。',8)
 work('s4','takes','两版试拍与修改记录','每组交 A、B 两版三镜试拍和一张场记表。说明哪一镜加时、哪一镜减时及修改理由。设备不足可先交走位计时表，注明待补实拍。',8,
  {mode:'group',graded:true,percent:80,criteria:'每版三镜合计 12 秒，实测容差 0.5 秒。动作完整，停顿可辨，能核对一条反馈。'})
 work('s5','transfer','站台送别 · 三镜设计','站台上，甲递出车票，乙想接又停住，广播响起。总长 10 秒。独立写下三镜秒数、第二镜导演口令和挪动 1 秒的理由。',15,
  {graded:true,independent:true,criteria:'时间约束成立，口令能执行，取舍有画面依据。'})
 add('s6','自定义','出口条','我调整了哪一拍，观众因此看到了什么？请用一句话说明。',5)
 add('after','作业','两版试拍与修改记录','',15,{job:'takes'})
 Object.assign(d,P.parse(M,c,d,book,at))
 c.workTemplates=[{id:'tplBoth',job:structuredClone(P.list(S.jobs,'takes')),at},{id:'tplSolo',job:structuredClone(P.list(S.jobs,'transfer')),at}]
 P.validateStorage(state)
 return state
}
const api={create}
root.PrepExample=api
if(typeof module==='object')module.exports=api
})(globalThis,typeof module==='object'?require('./blueprint.js'):globalThis.CourseDesign,typeof module==='object'?require('./library-core.js'):globalThis.CourseLibrary,typeof module==='object'?require('./studio-core.js'):globalThis.PrepCore)
