'use strict'
// Course resource records keep stable graph IDs. Only accepted materials can
// be cited. Site distribution and pre-course diagnostics are independent of lessons.
;(function(root,A){
const formats=['视频','音频','图片','PDF','PPT','Word','表格','网页','文本','其他']
const purposes=['知识讲解','示范案例','实践任务','评价工具','拓展阅读']
const groups=['课程与教材','创作与教程','影像素材','音效与配乐','行业与研究']
const defs=[
 ['mooc','中国大学 MOOC','www.icourse163.org',0,'视频 网页','查找专业课、课程大纲与示范课。'],
 ['smart','国家智慧教育平台','www.smartedu.cn',0,'网页 视频 PDF','寻找课程、教学案例和专题资源。'],
 ['bili','哔哩哔哩','search.bilibili.com',1,'视频','搜索实操演示，记录有用的时间段。'],
 ['xpc','新片场','www.xinpianchang.com',1,'视频 网页','比较创作短片、访谈和幕后制作。'],
 ['douyin','抖音','www.douyin.com',1,'视频','观察竖屏叙事与短视频创作。'],
 ['pexels','Pexels','www.pexels.com',2,'图片 视频','按场景寻找画面参照和镜头素材。'],
 ['unsplash','Unsplash','unsplash.com',2,'图片','寻找光线与构图参照，建议用英文关键词。'],
 ['pixabay','Pixabay 音效','pixabay.com',3,'音频','搜索拟音、环境声及转场，建议用英文关键词。'],
 ['mixkit','Mixkit 音效','mixkit.co',3,'音频','查找音效分类和试听页面。'],
 ['scholar','百度学术','xueshu.baidu.com',4,'网页 PDF','搜索论文和文献出处，全文按来源权限访问。'],
 ['film','国家电影局','www.chinafilm.gov.cn',4,'网页 PDF','查阅公开的行业动态与政策资料。']
]
const catalog=defs.map(([id,name,host,i,k,t])=>({id,name,host,group:groups[i],formats:k.split(' '),tip:t}))
const direct=['mooc','bili','xpc','douyin','pexels','unsplash','pixabay','scholar']
function safeURL(raw){
 if(typeof raw!=='string'||!/^https:\/\//i.test(raw)||/[\s\\\u0000-\u001f]/.test(raw))return ''
 try{
  const u=new URL(raw)
  if(u.username||u.password||u.port||!/^([a-z0-9][a-z0-9-]*\.)+[a-z]{2,63}$/i.test(u.hostname)||/\.(local|internal|localhost|invalid|lan|home|test)$/i.test(u.hostname))return ''
  return u.href
 }catch{return ''}
}
function home(site){
 const url=safeURL('https://'+site.host+'/')
 if(!url||new URL(url).host!==site.host)return ''
 if(site.id==='bili')return 'https://www.bilibili.com/'
 if(site.id==='pixabay')return url+'sound-effects/'
 if(site.id==='mixkit')return url+'free-sound-effects/'
 return url
}
function siteSearch(sites,word){
 const domains=[...new Set(sites.map(s=>home(s)?s.host:'').filter(Boolean))]
 if(!domains.length||!word.trim())return ''
 return 'https://www.bing.com/search?q='+encodeURIComponent(word.trim()+' ('+domains.map(h=>'site:'+h.replace(/^www\./,'')).join(' OR ')+')')
}
function search(site,term,fmt=''){
 const word=String(term||'').trim()
 if(!word||!home(site)||/^\.+$/.test(word))return ''
 const t=encodeURIComponent(word)
 switch(site.id){
 case 'mooc':return 'https://www.icourse163.org/search.htm?search='+t
 case 'bili':return 'https://search.bilibili.com/all?keyword='+t
 case 'xpc':return 'https://www.xinpianchang.com/index.php?app=search&kw='+t+'&ts=exp'
 case 'douyin':return 'https://www.douyin.com/search/'+t
 case 'pexels':return 'https://www.pexels.com/zh-cn/search/'+(fmt==='视频'?'videos/':'')+t+'/'
 case 'unsplash':return 'https://unsplash.com/s/photos/'+encodeURIComponent(word.replace(/\s+/g,'-'))
 case 'pixabay':return 'https://pixabay.com/sound-effects/search/'+t+'/'
 case 'scholar':return 'https://xueshu.baidu.com/s?wd='+t
 default:return siteSearch([site],word)
 }
}
const graph=v=>v.atlas||A.seed(v.draft)
const units=v=>v.draft.standard.flatMap(t=>t.modules||[])
const nextKinds={industry:['job','major'],job:['occupation'],occupation:['course'],major:['course'],course:['skill','knowledge','quality','value','question'],skill:['skill','knowledge'],knowledge:[],quality:[],value:[],question:[]}
// A direction matters. In particular a job must not collect all tasks in
// its major. Knowledge prerequisites do not imply every downstream lesson.
function reach(g,id){
 const paths=new Map(),queue=[]
 if(A.get(g,id)){paths.set(id,[id]);queue.push(id)}
 for(const key of queue){
  const at=A.get(g,key)
  for(const r of g.nodes)if(!paths.has(r.id)&&r.links.includes(key)&&nextKinds[at.kind].includes(r.kind)){
   paths.set(r.id,[...paths.get(key),r.id]);queue.push(r.id)
  }
 }
 return paths
}
// Only the teacher gets a graph. Related sites use the same forward edges as resources.
function siteRoutes(v,node){
 const result=new Map()
 if(!v.draft||!node)return result
 const paths=reach(graph(v),node)
 for(const [id,links] of Object.entries(v.siteLinks||{})){
  const best=links.map(key=>paths.get(key)).filter(Boolean).sort((a,b)=>a.length-b.length)[0]
  if(best)result.set(id,best)
 }
 return result
}
function inUnit(v,g,id){
 const mod=units(v).find(r=>r.id===id)
 if(!mod)return []
 const chosen=new Set()
 for(const r of A.list(g,'course')){
  const unit=v.atlasUse?.units?.find(x=>x.id===r.id)?.unit||r.unit
  if(unit?unit===mod.id:mod.title===r.fields.module&&units(v).filter(m=>m.title===mod.title).length===1){
   for(const key of reach(g,r.id).keys())if(A.get(g,key).kind==='knowledge')chosen.add(key)
  }
 }
 return A.list(g,'knowledge').filter(r=>chosen.has(r.id))
}
function query(v,{kind='knowledge',unit='',node='',format='',purpose='',text='',all=false,readyOnly=false}={},time=new Date().toISOString()){
 const g=graph(v),nodes=kind==='knowledge'&&unit?inUnit(v,g,unit):A.list(g,kind)
 const starts=nodes.filter(n=>!node||n.id===node)
 const ways=new Map()
 for(const r of starts)for(const [id,p] of reach(g,r.id))if(!ways.has(id)||ways.get(id).length>p.length)ways.set(id,p)
 const words=text.trim().toLowerCase().split(/\s+/)
 const list=[]
 for(const f of v.resources){
  const pending=f.status==='stored'&&f.agent?.jobId
  if(f.status!=='ready'&&!pending||format&&(f.format||'文本')!==format||purpose&&f.purpose!==purpose)continue
  const ids=f.nodeIds||[],path=ids.map(id=>ways.get(id)).filter(Boolean).sort((a,b)=>a.length-b.length)[0]
  if(!all&&!path)continue
  const source=[f.title,f.source,f.content,...f.tags||[],f.format,f.purpose,...ids.map(id=>A.get(g,id)?.title)].join(' ').toLowerCase()
  if(words.some(t=>!source.includes(t)))continue
  const valid=!pending&&!f.revoked&&(!f.expiry||f.expiry>=new Date(Date.parse(time)+28800000).toISOString().slice(0,10))
  if(!valid&&readyOnly)continue
  list.push({f,path:path||[],valid})
 }
 return {g,nodes,list}
}
function sites(v){return [...catalog,...v.webSites||[]]}
function infer(raw){
 const s=String(raw||'').split(/[?#]/)[0]
 const ext=s.split('.').at(-1).toLowerCase()
 const match=Object.entries({'视频':'mp4 mov mkv avi webm m4v','音频':'mp3 m4a wav ogg aac','图片':'svg png heic jpg jpeg gif webp','PDF':'pdf','PPT':'ppt pptx key','Word':'doc docx odt','表格':'xls xlsx csv','文本':'txt md'}).find(([,s])=>s.split(' ').includes(ext))
 return match?.[0]||(safeURL(raw)?'网页':'文本')
}

// These are fictional catalogue records, not bundled copies of third-party media.
const samples=[
 ['轴线与方向连续性','图片','知识讲解','knowledge1 skill1 course1','用一条直线表示人物从左向右行走的路径。比较同侧和异侧的摄影机位置，说明剪接后银幕上的运动方向。','示意图 01','axis'],
 ['《转角书屋》进门段落','视频','示范案例','knowledge1 skill1 question1 value1','观察主角进门前后的运动方向。暂停后检查招牌文字有无翻转，再对照机位图。练习时每次只改一个条件。','片段 00:08–00:41','movie'],
 ['越轴还是镜像？','PPT','知识讲解','knowledge1 question1','首张只放接点，第二张给出招牌细节，最后揭示机位图。学生要说明哪个证据能排除素材镜像。','课件第 4–7 页','slides'],
 ['车站换景 · 独立选位任务','PDF','实践任务','knowledge1 skill1 question1','从车站另一侧进站。先独立画出运动路线和两个机位，再说明选位理由。提交机位图与试剪，记录是否得到提示。','任务单第 1 页','work'],
 ['从机位图到剪辑的交接表','表格','评价工具','knowledge1 quality1 value1','按镜号记录初始位置、修改依据、接手岗位与复核结果。交接双方核实人物原意有无改变。','工作表 1','grid'],
 ['同一场对话的两种剪法','视频','示范案例','knowledge1 knowledge3 skill3 value3','在两个版本的相同位置暂停。分别记录方向、视线和声音的变化，判断节奏与人物意图是否一致。','对照片段 01','compare'],
 ['景别与画面构成速查','图片','拓展阅读','foundation major1','对比远景、中景和近景。分别记录能够看清的环境线索与人物动作。','先修图示','photo'],
 ['把内心旁白改成动作','Word','实践任务','knowledge0 skill0 question0','把“他不想被认出”改写成三个可拍的动作，请同伴反推人物动机。','改写练习','work'],
 ['围读意见与两稿对照','PDF','评价工具','quality0 value0 knowledge0','记录同伴意见，指出是否出现人物刻板印象，以原文和修改稿说明取舍。','核对单','work'],
 ['人物与光线连续性检查','图片','示范案例','knowledge2 skill2 question2','标出相邻镜头中人物外套、发型和主光方向的差异。保留参考图和修正结果。','对照图','photo'],
 ['镜头来源与人物授权清单','表格','评价工具','knowledge2 quality2 value2 job2','记录原件出处、使用范围、授权期限、加工说明与署名。缺少许可的素材列入替换清单。','工作表 2','grid'],
 ['环境声桥与剪接点','音频','示范案例','knowledge3 skill3 question3','第一条音轨先切画面后接环境声，第二条提前铺入环境声。比较场景切换前后的听觉连续性。','声音片段 00:02–00:19','sound'],
 ['短片返修与交付说明','网页','拓展阅读','knowledge3 quality3 value3 job3','按镜号记录反馈、处理决定、质检结论与最终交付版本。对照原片核实内容没有失真。','教学条目','reading'],
 ['镜头叙事的岗位任务','文本','拓展阅读','industry1 major1','编剧提出动作，导演组织空间，影像制作核对连续性，剪辑完成叙事。讨论每个岗位交接的具体证据。','课程导读','reading']]
function seed(c){
 c.atlas=A.seed(c.draft)
 c.shelves.push('课程知识库')
 c.resources.push(...samples.map(([title,format,purpose,ids,content,place,art],i)=>({
  id:'sample-'+i,title,format,purpose,nodeIds:ids.split(' '),content,source:'课程组示例 · '+place,art,sample:true,
  tags:['教学样例'],status:'ready',shelf:'课程知识库',scope:'course',study:true,expiry:'',classId:'',people:[]
 })))
 c.siteLinks={pexels:['knowledge1','skill1','knowledge2'],bili:['knowledge1','skill1','question1','knowledge3'],xpc:['value1','knowledge0','knowledge1'],unsplash:['knowledge2','foundation'],pixabay:['knowledge3','skill3'],mixkit:['knowledge3'],mooc:['major1','industry1'],film:['industry1'],scholar:['major1','knowledge0'],douyin:['job0','job3'],smart:['major1']}
}
// The capacity descriptors are observational examples, never an AI permission or a grade.
const stages=[
 ['尚未尝试','目前没有可说明的 AI 使用经历，或希望先体验。'],
 ['提问与使用','我能说清学习问题，向 AI 提问并使用回答。'],
 ['核实与改进','我能指出回答的问题，查证资料并纠正结果。'],
 ['协作完成作品','我能拆分创作任务，用 AI 协助制作，并说明自己的贡献。'],
 ['设计学习流程','我能把诊断、练习、反馈和复测串成可重复使用的学习流程。'],
 ['自主开发学习系统或学习游戏','我能自己设计并实现可运行的学习系统或学习游戏，测试效果后再修改。']
]
const habits=['列学习计划','分时段练习','主动查证来源','整理笔记','复盘错题或返修','换情境独立重做']
const frequency=['暂时没有','1–2 天','3–6 天','7 天及以上','暂不回答']
const timeSlots=['暂不回答','清晨或上午','下午','晚上','周末集中','时间不固定']
const lengthSlots=['暂不回答','不足 15 分钟','15–30 分钟','31–60 分钟','超过 60 分钟','视任务而定']
const obstacles=['暂不回答','先自己尝试','查资料或看示范','问同学','请教教师','请 AI 给提示','暂时搁置','其他']
const modes=['独立探索','教师示范','同伴协作','项目实践','视频跟练','阅读图文','AI 陪练','游戏闯关','其他']
const artKinds=['暂无作品','学习系统','学习游戏','其他学习作品']
const formTitles=['技能起点','知识基础','素质表现','思政情境']
function questions(d){
 const film=/影视|电影|微短剧|视听|编导/.test(d.name)&&/镜头|分镜|轴线|运镜/.test(d.goal||'')
 return film?['人物向东走，首镜在路南拍摄。第二个机位放在路南还是路北？说明理由。','人物没有转身，相邻两镜运动方向却相反。观众会有什么感觉？你会检查哪些线索？','同伴认为画面不连贯。你怎样核查、回应并交接修改？','改剪把“赶去还书”变成了“逃跑”。你会怎样对照原片和剧本做决定？']:[
  '围绕本课任务，你已经能独立完成哪一步？举例说明。',
  '写出本课程的一个基础概念，以及你会怎样在实际任务中用它。',
  '同伴提出修改意见时，你怎样核实、回应并交接？',
  '作品中的一份素材来源不清。交付前你会怎样处理？']
}
const surveyBy=(c,k)=>k?(c.diagnostics||[]).filter(x=>x.classId===k.id):[]
function learner(c,k,user,at){
 if(!k?.members.includes(user))return {webSites:[],surveys:[]}
 const web=sites(c)
 const webSites=(c.siteShares||[]).filter(a=>a.classId===k.id&&!a.revoked&&(!a.expiry||a.expiry>=new Date(Date.parse(at)+28800000).toISOString().slice(0,10))).flatMap(a=>{
  const site=web.find(x=>x.id===a.site)
  if(!site)return []
  const {id,name,host,group,formats}=site
  return [{id,name,host,group,formats,tip:a.message,expiry:a.expiry}]
 })
 const surveys=surveyBy(c,k).map(({id,title,questions,closed,at,answers})=>{
  const record=answers[user]
  return {id,title,questions,closed,at,own:record?{...record.data,submitted:record.at,rev:record.rev}:null}
 })
 return {webSites,surveys}
}
function faculty(c,k){
 return {webSites:c.webSites||[],siteLinks:c.siteLinks||{},siteShares:c.siteShares||[],surveys:surveyBy(c,k),
  surveyPlan:c.surveyPlan||null}
}

function install(M){
 const {ok,need,clean,one}=M
 const meta=(c,p)=>{
  const g=graph(c)
  ok(Array.isArray(p.nodeIds)&&p.nodeIds.length<=g.nodes.length,'请核对图谱节点。')
  const ids=[...new Set(p.nodeIds)]
  ok(ids.every(id=>A.get(g,id)),'图谱已变化，请重新选择节点。')
  if(ids.length&&!c.atlas)c.atlas=g
  return {nodeIds:ids,format:one(p.format,formats),purpose:one(p.purpose,purposes)}
 }
 M.classify=(c,f,p)=>Object.assign(f,meta(c,p))
 M.extend(({c,k,d,action,data:p,teacher,student,user,uid,result,at})=>{
  const site=()=>{const item=sites(c).find(x=>x.id===p.site);ok(item,'网站不存在。');return item}
  const form=()=>{const x=surveyBy(c,k).find(r=>r.id===p.id);ok(x,'请选择本班问卷。');return x}
  switch(action){
  case 'kbCollect':{
   teacher()
   const source=need(p.source,290)
   if(p.isLink||/^(?:\w+:|\/\/)/.test(source))ok(safeURL(source),'请仅填写完整的公开 HTTPS 网址。')
   const entry={id:uid('f'),title:need(p.title,90),source,content:need(p.content,3500),status:'inbox',shelf:'个人知识库',tags:[],scope:'private',expiry:'',study:false,added:at,...meta(c,p)}
   if(p.site){
    ok(safeURL(source),'请填写平台的公开 HTTPS 链接。')
    const host=new URL(safeURL(source)).hostname
    const allowed=site().host.replace(/^(www|search)\./,'')
    ok(host===allowed||host.endsWith('.'+allowed),'链接和平台不一致，请核对来源或选择其他网站。')
    entry.site=p.site
   }
   c.resources.push(entry);result.id=entry.id;break}
  case 'kbAssign':{
   teacher();const f=c.resources.find(x=>x.id===p.id)
   ok(f&&!f.revoked,'条目已撤回或不存在。')
   Object.assign(f,meta(c,p))
   if(f.homeRecord){c.siteLinks??={};c.siteLinks[f.site]=[...f.nodeIds]}
   break}
  case 'addWebsite':{
   teacher()
   const url=safeURL(need(p.url,280))
   ok(url,'请填写有效的公开 HTTPS 网站首页。')
   const parsed=new URL(url)
   ok(parsed.pathname==='/'&&!parsed.search&&!parsed.hash,'网站图谱只保存根网址。资料页请用「收集链接」。')
   const host=parsed.hostname
   ok(!sites(c).some(a=>a.host===host||new URL(home(a)).host===host),'图谱已收录这个网站。')
   const fmts=formats.filter(f=>p.formats?.includes(f))
   ok(fmts.length&&Array.isArray(p.formats),'请选至少一种格式。')
   const id=uid('web')
   c.webSites??=[]
   c.webSites.push({id,name:need(p.name,32),host,group:one(p.group,groups),formats:fmts,tip:clean(p.tip,180)})
   result.site=id;break}
  case 'bindWebsite':{
   teacher();const s=site()
   const data=meta(c,{format:'网页',purpose:'拓展阅读',nodeIds:p.nodeIds})
   c.siteLinks??={};c.siteLinks[s.id]=data.nodeIds
   for(const f of c.resources)if(f.site===s.id&&f.homeRecord)f.nodeIds=[...data.nodeIds]
   break}
  case 'citeWebsite':{
   teacher();const s=site()
   const present=c.resources.find(f=>f.site===s.id&&f.homeRecord)
   ok(!present||M.active(present,at),'此网站引用已失效，请先核对资源授权。')
   const item=present||{id:uid('f'),site:s.id,homeRecord:true,title:s.name,source:home(s),content:need(p.content,240),
    status:'ready',format:'网页',purpose:'拓展阅读',nodeIds:c.siteLinks?.[s.id]||[],tags:['资源网站'],shelf:'课程知识库',
    scope:'private',study:false,expiry:'',added:at}
   if(!present){c.shelves??=['个人知识库'];if(!c.shelves.includes(item.shelf))c.shelves.push(item.shelf);c.resources.push(item)}
   ok(!d.resourceIds.includes(item.id),'本课次草稿已经引用。')
   d.resourceIds.push(item.id);result.id=item.id;break}
  case 'openWebsite':{
   teacher()
   const x=site()
   ok(k&&p.classId===k.id,'请核对开放的教学班。')
   ok(p.confirm===true,'请先核对学生可见内容。')
   const message=need(p.message,200)
   c.siteShares??=[]
   const old=c.siteShares.find(a=>a.site===x.id&&a.classId===k.id&&!a.revoked)
   if(old)old.revoked=at
   c.siteShares.push({id:uid('ws'),site:x.id,classId:k.id,message,expiry:M.expiry(p.expiry,at),at});break}
  case 'closeWebsite':{
   teacher()
   const old=c.siteShares?.find(a=>a.id===p.id&&a.classId===k?.id&&!a.revoked)
   ok(old,'本班没有这项开放记录。');old.revoked=at;break}
  case 'planInquiry':{
   teacher()
   ok(Array.isArray(p.questions)&&p.questions.length===4,'请核对四类目标。')
   c.surveyPlan={title:need(p.title,80),questions:p.questions.map(t=>need(t,320)),goal:d.goal,at}
   break}
  case 'startInquiry':{
   teacher();ok(k&&p.classId===k.id,'请选择本次调研对象。')
   ok(p.confirm===true,'请确认发放给本班。')
   const plan=c.surveyPlan||{title:d.name+' · 开课学情调研',questions:questions(d),goal:d.goal}
   ok(plan.goal===d.goal,'课程目标已经修订，请先编辑并保存问卷。')
   ok(!surveyBy(c,k).some(r=>!r.closed),'本班已有问卷在回收中。请先结束回收。')
   c.diagnostics??=[]
   const id=uid('diag')
   c.diagnostics.push({id,classId:k.id,title:plan.title,questions:[...plan.questions],goal:plan.goal,at,answers:{},checks:{}})
   result.id=id;break}
  case 'endInquiry':{
   teacher();const q=form()
   ok(!q.closed,'已停止收卷。');q.closed=at;break}

  case 'answerInquiry':{
   student();ok(k?.members.includes(user),'请先加入本班。')
   const q=form()
   ok(!q.closed,'调研已结束，未提交本次修改。')
   const takes=prefix=>modes.filter((m,i)=>p[prefix+i]===true)
   const data={timeSlot:one(p.timeSlot||timeSlots[0],timeSlots),duration:one(p.duration||lengthSlots[0],lengthSlots),firstHelp:one(p.firstHelp||obstacles[0],obstacles),modeNote:clean(p.modeNote,240),experience:clean(p.experience,300),practice:clean(p.practice,300),support:clean(p.support,260),
    stage:one(p.stage,['未知',...stages.map((a,i)=>String(i))]),piece:one(p.piece,artKinds),
    name:clean(p.name,100),purpose:clean(p.purpose,450),demo:clean(p.demo,700),change:clean(p.change,480),
    help:clean(p.help,300),check:clean(p.check,240),
    ...Object.fromEntries(formTitles.map((_,i)=>['q'+i,clean(p['q'+i],480)])),
    ...Object.fromEntries(habits.map((_,i)=>['h'+i,one(p['h'+i],frequency)])),
    ...Object.fromEntries(modes.flatMap((_,i)=>['often','prefer'].map(prefix=>[prefix+i,p[prefix+i]===true])))}
   ok(takes('often').length&&takes('prefer').length,'请各选一项平时使用和希望尝试的方式。')
   const previous=q.answers[user]
   ok(p.rev===(previous?.rev||0),'另一窗口已更新作答，请刷新后再核对。')
   q.answers[user]={at,data,rev:(previous?.rev||0)+1}
   if(q.checks[user]){q.history??=[];q.history.push({user,prior:previous,check:q.checks[user]});delete q.checks[user]}
   break}
  case 'checkInquiry':{
   teacher();const q=form()
   ok(k.members.includes(p.user)&&M.students.includes(p.user),'学生已不在本班。')
   const r=q.answers[p.user]
   ok(r&&p.rev===r.rev,'作答已更新，请重新核对。')
   const level=one(p.level,['待核实',...stages.slice(1).map((a,i)=>String(i+1))])
   if(level==='5'){
    ok(p.run===true&&p.explain===true&&p.iterate===true,'最高层需核对独立实现、可运行的学习反馈与测试改进。')
    ok(['学习系统','学习游戏'].includes(r.data.piece)&&r.data.name&&r.data.purpose&&r.data.demo&&r.data.change,'请学生先补充学习系统或学习游戏的作品名称、设计、演示和修改记录。')
   }
   const why=need(p.why,520)
   if(q.checks[p.user]){q.history??=[];q.history.push({user:p.user,prior:r,check:q.checks[p.user]})}
   q.checks[p.user]={rev:r.rev,level,why,run:p.run===true,explain:p.explain===true,iterate:p.iterate===true,at};break}
  default:return false
  }
  return true
 })
}
const api={formats,purposes,groups,sites,home,search,direct,siteSearch,safeURL,graph,reach,siteRoutes,units,inUnit,query,infer,seed,stages,habits,frequency,modes,timeSlots,lengthSlots,obstacles,artKinds,formTitles,questions,faculty,learner,install}
if(typeof module==='object'&&module.exports)module.exports=api
else root.CourseLibrary=api
})(globalThis,typeof module==='object'&&module.exports?require('./atlas.js'):globalThis.CourseAtlas)
