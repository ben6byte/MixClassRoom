'use strict'
;(function(K,L){
const {esc:e,btn,form,sub,para,select,input,area,show,check,fields,opts,go,row,tag,day,handlers:H,who,$}=K
const {panels,side,footer,tool}=K.desktop
const states=new Map()
function state(v){
 const key=JSON.stringify([v.user,v.course,v.classId])
 if(!states.has(key))states.set(key,{section:'form',id:'',learner:''})
 return states.get(key)
}
const get=(v)=>v.surveys?.find(r=>r.id===state(v).id)||v.surveys?.at(-1)
const label=val=>L.stages[val]?.[0]||'暂不确定'
function change(p){if(!K.discard())return;Object.assign(state(K.view),p);$('#modal').close();return K.refresh(true)}
const pressed=(s,b)=>s.replace('<button ','<button aria-pressed="'+!!b+'" ')
const anchors=(names=['课程基础','AI 应用','学习习惯','学习模式'])=>'<div class="iq-anchors" aria-label="快速定位">'+names.map((t,i)=>btn(t,'iqPoint',{i},'text')).join('')+'</div>'
const nav=(v,tabs)=>'<nav class="kb-tabs" aria-label="学情调研">'+tabs.map(([id,name,icon])=>pressed(btn(name,'iqSection',{id},'',icon),state(v).section===id)).join('')+(state(v).section==='form'?anchors():get(v)&&summary(v,get(v)).all.length?anchors(['答卷','AI 能力','学习习惯','学习模式','备课建议']):'')+'</nav>'
const smallTitle=(n,t,s='')=>'<header class="iq-label"><i>'+n+'</i><b>'+e(t)+'</b>'+(s?'<small>'+e(s)+'</small>':'')+'</header>'
const stats=(list)=>'<div class="iq-sums">'+list.map(([a,b])=>'<div><small>'+e(a)+'</small><b>'+e(b)+'</b></div>').join('')+'</div>'
const examples=()=>'<details class="iq-examples"><summary>学习系统和学习游戏可以怎样演示？</summary>'+
 para('学习系统 · 机位练习台。让同伴选择机位，按错误类型给出提示，再换一个场景复测。演示怎样修改规则并验证反馈是否更有用。')+
 para('学习游戏 · 轴线侦探。让玩家连续闯两关，指出判断依据，答错可改选。现场增加一个干扰项，观察玩家能否用证据排除。')+
 sub('两类任选其一，也可以用其他学科的作品。重点说明你的设计、实现过程、AI 的帮助和测试记录。')+'</details>'
const stages=()=>'<div class="iq-stage">'+L.stages.map(([h,s],i)=>'<div class="'+(i===5?'iq-peak':'')+'"><i>'+(!i?'·':i)+'</i><span><b>'+e(h)+'</b><small>'+e(s)+'</small></span></div>').join('')+'</div>'
function template(v){
 return v.surveyPlan||{title:v.draft.name+' · 开课学情调研',questions:L.questions(v.draft),goal:v.draft.goal}
}
function current(v){return v.surveys?.find(q=>!q.closed)}
function editView(v){
 const p=template(v)
 return '<div class="iq-head"><div><h1>开课学情调研</h1>'+sub(v.draft.name+'　/　按课程目标和学习起点编制')+'</div>'+btn('编辑问卷','iqEdit',{},'soft','edit')+'</div>'+
 '<section class="iq-block">'+smallTitle('01','先修基础与四类课程目标','情境题')+
 '<details><summary>对照课程标准中的目标</summary>'+para(v.draft.goal||'请先在课程标准中填写目标。')+'</details>'+
 p.questions.map((t,i)=>'<div class="iq-q"><strong>'+L.formTitles[i]+'</strong><span>'+e(t)+'</span></div>').join('')+'</section>'+
 '<section class="iq-block">'+smallTitle('02','AI 应用能力','自评与作品验证')+sub('从最近一次真实经历中选择能做到的表现。没有尝试过和证据不足单独记录。')+stages()+
 '<div class="kb-note">'+ic('info')+'<span>可用代码、低代码或其他方式开发。最高层需说明本人设计、演示学习反馈，并展示一次测试后的改进。与课堂 AI 权限分开。</span></div>'+examples()+'</section>'+
 '<section class="iq-block">'+smallTitle('03','学习习惯','最近 14 天')+para(L.habits.join('　/　'))+sub('按天记录频率，另问学习时段、单次时长、可用设备和遇到困难时的第一反应。')+'</section>'+
 '<section class="iq-block">'+smallTitle('04','学习模式','可以多选')+para(L.modes.join('、'))+sub('分开询问平时怎样学、这门课想怎样学。按任务调整，不给学生固定分类。')+'</section>'
}
const switcher=(v,q)=>v.surveys?.length?'<label class="kb-sel"><span>问卷版本</span><select id="iq-switch" aria-label="切换调研版本">'+opts([...v.surveys].reverse().map((t,i)=>[t.id,'第 '+(v.surveys.length-i)+' 次 · '+t.title+(t.closed?'（已结束）':'（回收中）')]),q.id)+'</select></label>':''
const summary=(v,q)=>{
 const members=v.klass?.members||[],all=members.filter(id=>q?.answers[id]).map(user=>({user,...q.answers[user],review:q.checks[user]}))
 const verified=all.filter(r=>r.review&&r.review.level!=='待核实')
 return {members,all,verified}
}
function metrics(v,q){
 const {members,all,verified}=summary(v,q)
 return stats([['在班人数',members.length],['已提交',all.length],['待提交',members.length-all.length],['已核实 AI 表现',verified.length]])
}
const meter=(title,labels,records,count,tip='')=>'<section class="iq-block"><h2>'+title+'</h2>'+sub(tip)+
 labels.map((x,i)=>{const a=records.filter(t=>count(t,i)).length;return '<div class="iq-meter"><span>'+e(x)+'</span><progress max="'+(records.length||1)+'" value="'+a+'"></progress><small>'+a+' 人</small></div>'}).join('')+'</section>'
function roster(v,q){
 const {members}=summary(v,q)
 return members.map(id=>{
  const a=q.answers[id],ver=q.checks[id]
  const status=ver&&ver.level!=='待核实'?'已核实 · '+label(ver.level):a?'待核实 · '+label(a.data.stage):'待提交'
  return row(who(id),status,a?btn('查看与核实','iqInspect',{id:q.id,user:id},'text'):tag('无记录'))
 }).join('')||sub('当前班级暂时没有学生。')
}
function habitsTable(all){
 return '<section class="iq-block"><h2>学习习惯</h2>'+sub('近 14 天内各项行为的出现频率，按人数统计。未回答单列。')+
 '<div class="iq-table"><table><thead><tr><th>行为</th>'+L.frequency.map(val=>'<th>'+e(val)+'</th>').join('')+'</tr></thead><tbody>'+
 L.habits.map((h,i)=>'<tr><th scope="row">'+e(h)+'</th>'+L.frequency.map(val=>{
 const n=all.filter(r=>r.data['h'+i]===val).length
 return '<td class="'+(n&&val!=='暂不回答'?'iq-present':'')+'">'+n+'</td>'
 }).join('')+'</tr>').join('')+'</tbody></table></div>'+
 [['常用时段','timeSlot',L.timeSlots],['单次时长','duration',L.lengthSlots],['遇到困难先做什么','firstHelp',L.obstacles]].map(([k,key,items])=>'<div class="iq-summary"><b>'+k+'</b><span>'+items.map(x=>{const n=all.filter(r=>(r.data[key]||items[0])===x).length;return n?x+' '+n+' 人':''}).filter(Boolean).join('　')+'</span></div>').join('')+'</section>'
}
function modesTable(all){
 return '<section class="iq-block"><h2>学习模式</h2>'+sub('平时常用与本课希望尝试的方式分别多选。人数可以重叠，可根据课堂表现再修订。')+
 '<div class="iq-compare"><b>学习方式</b><b>平时常用</b><b>本课希望尝试</b>'+
 L.modes.map((name,i)=>'<span>'+e(name)+'</span>'+['often','prefer'].map(k=>{
 const n=all.filter(a=>a.data[k+i]).length
 return '<span><progress max="'+all.length+'" value="'+n+'"></progress>'+n+' 人</span>'
 }).join('')).join('')+'</div></section>'
}
function report(v){
 const q=get(v)
 if(!q)return K.blank('等待发放问卷','选定教学班后单独发放调研，无需先发布课次。',btn('查看问卷','iqSection',{id:'form'},'soft'))
 const {all,verified}=summary(v,q)
 const n=all.filter(a=>a.data.stage==='5').length,confirmed=verified.filter(a=>a.review.level==='5').length
 return '<div class="iq-head"><h1>班级学情</h1>'+tag(q.closed?'已结束':'回收中','green')+'</div>'+
 switcher(v,q)+metrics(v,q)+'<section class="iq-block"><h2>学生作答与教师复核</h2>'+sub('问卷不计分。仅统计本班提交的答卷。自评、独立证据与教师判断分开保留。')+roster(v,q)+'</section>'+
 (all.length?meter('AI 应用能力自评',[...L.stages.map(x=>x[0]),'暂不确定'],all,(a,i)=>a.data.stage===(i===6?'未知':String(i)),'自评能独立开发 '+n+' 人，教师核实达到该层 '+confirmed+' 人。')+
 habitsTable(all)+modesTable(all)+
 '<section class="iq-block"><h2>备课时可参考</h2>'+suggestions(all,confirmed).map(s=>para(s)).join('')+sub('本机按已提交选项提示。请先核对个人证据，建议不直接改变课程、分组或成绩。')+'</section>':sub('回收后显示分项结果。未提交不会计作能力不足。'))
}
function suggestions(a,confirmed){
 const tips=[]
 if(confirmed)tips.push('已有 '+confirmed+' 人演示过独立开发。可邀请其自愿制作本单元的学习工具或练习游戏，和同伴一起试用、修订。')
 if(a.some(x=>x.data.stage==='5'&&x.review?.level!=='5'))tips.push('有学生自评能开发系统或游戏，尚待演示核对。请其现场改一条反馈规则并复测。')
 if(a.some(x=>['0','1','未知'].includes(x.data.stage)))tips.push('提供不依赖 AI 的起步任务，用一次查证练习示范怎样发现错误。')
 if(a.some(x=>x.data.duration==='不足 15 分钟'))tips.push('有学生单次学习时间不足 15 分钟。可将一次示范分成观察、练习和核对三个可单独完成的步骤。')
 if(a.some(x=>x.data.firstHelp==='请 AI 给提示'))tips.push('安排一次先预测、再向 AI 提问、最后独立验证的练习，让学生写下判断依据。')
 if(a.some(x=>x.data.prefer7))tips.push('有人希望游戏闯关。可把同一目标做成短关卡，保留等价的常规练习。')
 if(a.some(x=>['暂时没有','1–2 天'].includes(x.data.h5)))tips.push('在有提示的练习后留一轮独立迁移，比较两次表现。')
 if(!tips.length)tips.push('用同一个任务试两种组织方式，并根据实际作品与学生反馈调整。')
 return tips
}

function recipient(v,q){
 const send=current(v)
 return '<div class="kb-detail"><h2>本次调研对象</h2>'+
 (v.klass?select('iqClass','调研教学班',v.classes.map(k=>[k.id,k.name+' · '+k.term]),v.classId):sub('可以先编制问卷。发放前请建立教学班。'))+
 sub('只向所选班级收集学情，课次发布对象以后单独选择。')+
 (send?tag('正在回收','green')+para(send.title)+sub('编辑只更新下次使用的草稿。')+btn('结束回收','endInquiry',{id:send.id,confirmText:'确定结束本次调研？学生不能再提交，已收答卷保留。'},'text'):
 v.klass?btn('发放调研','iqLaunch',{},'primary','send'):go('教学班管理','classes'))+
 (q?'<h3>收卷情况</h3>'+sub(q.title+' · '+day(q.at))+roster(v,q):'')+
 (K.portable&&v.klass?.members?.length?'<h3>测试填写</h3>'+K.link('打开学生示例',K.routeURL(v.klass.members[0],'inquiry'))+sub('同一浏览器里的虚构身份，仅用于本机测试。'):'')+'</div>'
}
const guide=()=>'<div class="kb-detail"><h2>怎样核实最高层</h2>'+[
 ['学习目标','学生说清楚谁在学、要学会什么，以及为什么选择系统或游戏。'],
 ['独立设计与实现','能演示本人实现的功能，指出 AI、同伴或模板协助的位置。'],
 ['学习反馈','操作一次答题或闯关，展示如何判断表现并给出有用反馈。'],
 ['测试与改进','现场换一个条件或修改一条规则，说明测试结果和改进。']
 ].map(([a,b])=>'<h3>'+a+'</h3>'+para(b)).join('')+
 sub('已有作品和现场操作都可以作为依据。不以使用哪款工具、AI 使用次数、是否写代码或一张截图判定。')+'</div>'
function studentFields(q,preview=false){
 const d=q.own||{}
 const txt=(name,t,n=300,rows=2)=>area(name,t,d[name]||'',n,false,rows)
 const multi=(key,name)=>'<fieldset class="iq-options"><legend>'+e(name)+'</legend>'+L.modes.map((m,i)=>check(key+i,m,!!d[key+i])).join('')+'</fieldset>'
 return '<div class="iq-form">'+anchors()+smallTitle('01','我已有的经历')+txt('experience','以前做过哪些任务？哪些是你独立完成的？')+
 q.questions.map((t,i)=>txt('q'+i,L.formTitles[i]+'　'+t,480)).join('')+txt('support','哪些题用了提示、AI 或其他人的帮助？',260)+
 smallTitle('02','我怎样用 AI 学习')+select('stage','最接近你最近一次实际表现的选项',[['未知','暂不确定'],...L.stages.map((a,i)=>[String(i),a[0]])],d.stage??'未知')+
 '<p class="iq-describe">'+e(L.stages[d.stage]?.[1]||'按真实经历选择。只作调研，不影响成绩。')+'</p>'+
 '<details><summary>比较各项描述</summary>'+stages()+'</details>'+
 txt('check','举一个你发现并纠正 AI 错误的例子。没有尝试过也可说明。',240)+select('piece','可用来说明的作品',L.artKinds,d.piece)+
 '<details class="iq-proof" '+(d.stage==='5'||d.piece&&d.piece!=='暂无作品'?'open':'')+'><summary>补充作品和演示说明</summary>'+
 sub('可课上演示。无需公开作品或提交账号、密钥、同伴隐私。最高层可选学习系统或学习游戏。')+examples()+
 input('name','作品名称',d.name||'','text',100,false)+txt('purpose','谁在用它学什么？你亲自设计和实现了哪些功能？',450)+
 txt('demo','写一个完整的操作过程，包括学习任务、作答或闯关、判断、反馈与再试。',700,3)+
 txt('change','你测试出了什么问题？改过哪条规则，复测有什么变化？',480)+
 txt('help','AI、模板或同伴帮了你什么？你能独立修改哪一部分？')+'</details>'+
 smallTitle('03','我的学习习惯','最近 14 天')+'<div class="iq-frequency">'+L.habits.map((x,i)=>select('h'+i,x,L.frequency,d['h'+i]||'暂不回答')).join('')+'</div>'+
 select('timeSlot','通常什么时候学习？',L.timeSlots,d.timeSlot)+select('duration','每次通常学习多久？',L.lengthSlots,d.duration)+select('firstHelp','遇到困难时通常先做什么？',L.obstacles,d.firstHelp)+
 txt('practice','常用什么设备？还需要什么支持？可以写一次具体经历。')+
 smallTitle('04','我的学习模式','每组至少一项')+multi('often','平时常用哪些方式？')+multi('prefer','这门课想尝试哪些方式？')+txt('modeNote','可以补充其他方式，或举例说说什么任务适合怎样学。',240)+'</div>'
}
function review(v){
 const q=get(v)
 if(!v.member||!q)return K.blank(v.member?'还没有开课调研':'请先加入教学班',v.member?'教师发放后即可填写，不必等待课次发布。':'问卷只发给本班学生。',go('回到课程','course'))
 return '<div class="iq-wrap iq-student">'+switcher(v,q)+'<h1>'+e(q.title)+'</h1>'+sub('用于安排教学，仅任课教师核对。按真实经历作答，可留空补充项，不计分。')+
 (q.own?tag('已提交 · '+day(q.own.submitted),'green'):tag('待填写'))+
 (q.closed?para('已停止回收。')+(q.own?readOnly(q,q.own):''):form('answerInquiry',studentFields(q),q.own?'更新作答':'提交调研',{id:q.id,rev:q.own?.rev||0,notice:'已提交给教师'}))+'</div>'
}
function readOnly(q,d){
 const items=[['已有经历',d.experience],...q.questions.map((title,i)=>[title,d['q'+i]]),['作答中的辅助',d.support],['AI 应用自评',label(d.stage)],['核实回答',d.check],['作品类型',d.piece],['作品名称',d.name],['自主设计',d.purpose],['运行与反馈',d.demo],['测试与改进',d.change],['协作边界',d.help],['最近 14 天',L.habits.map((x,i)=>x+' · '+d['h'+i]).join('\n')],['学习时段与时长',[d.timeSlot,d.duration].filter(Boolean).join(' · ')],['遇到困难时',d.firstHelp],['设备与支持',d.practice],['习惯使用',L.modes.filter((m,i)=>d['often'+i]).join('、')],['希望尝试',L.modes.filter((m,i)=>d['prefer'+i]).join('、')],['学习模式补充',d.modeNote]]
 return '<div class="iq-read">'+items.map(([a,b])=>'<b>'+e(a)+'</b>'+para(b||'未补充')).join('')+'</div>'
}
function view(v){
 if(v.user!=='teacher')return review(v)
 const q=get(v),plan=template(v)
 const tabs=nav(v,[['form','问卷设计','kbSurvey'],['report','班级学情','stats']])
 const center='<div class="iq-wrap">'+(state(v).section==='report'?report(v):editView(v))+'</div>'
 const preview=btn('学生预览','iqPreview',{},'soft','person')
 const desc=recipient(v,q)
 if(!K.desktop.enabled(v.user))return K.h('学情调研',v.draft.name,preview)+tabs+'<details class="iq-mobile" '+(!q?'open':'')+'><summary>调研对象与收卷</summary>'+desc+'</details>'+center
 return {tabs,center,panelTitle:'发放与核实',tools:preview+(current(v)?btn('查看回收','iqSection',{id:'report'},'primary','stats'):btn('发放调研','iqLaunch',{},'primary','send')),
  panel:panels(['调研对象','核实指南'])+side(desc)+side(guide())+footer(btn('查看问卷','iqSection',{id:'form'},'soft')+btn('班级学情','iqSection',{id:'report'},'soft')),
  status:'　·　开课调研独立于课次，结果不计入成绩',
  assist:'<div class="kb-assist"><div class="kb-chat"><label>'+ic('ai')+'<input id="iq-ask" maxlength="120" aria-label="学情调研助手" placeholder="问 AI 怎样核实作品，或查看学习模式、备课建议"></label><div>'+tool('调研依据','iqContext','plus')+'<small>课程标准与调研</small><span></span><small>本机规则</small>'+tool('发送','iqAsk','sendUp',{},'primary')+'</div></div></div>'}
}

Object.assign(H,{
 iqPoint({i},btn){
  const form=btn.closest('.iq-form'),container=form||document.querySelector('main .iq-wrap')
  const target=container?.querySelectorAll(form?'.iq-label':'.iq-block')[i]
  if(!target)return
  target.scrollIntoView({block:'start'})
  target.tabIndex=-1
  target.focus({preventScroll:true})
  for(const el of btn.parentNode.children)el.setAttribute('aria-pressed',String(el===btn))
 },
 iqSection({id}){return change({section:id})},
 iqContext(){show('调研依据',para(K.view.draft.goal||'请先填写四类课程目标。')+sub('课程目标、AI 作品、学习习惯和方式分开记录。')+go('打开课程标准','structure','soft'))},
 iqPreview(){
  const v=K.view,p=state(v).section==='report'&&get(v)?get(v):template(v)
  show('学生预览',para(p.title)+sub('预览不会保存或提交。')+studentFields(p))
 },
 iqLaunch(){
  const v=K.view,plan=template(v)
  if(!v.klass)return show('尚未选择教学班',sub('发放前请添加教学班。')+go('教学班管理','classes'))
  if(current(v))return H.iqSection({id:'report'})
  show('发放开课调研','<div data-kb-review>'+row(plan.title,v.klass.name+' · '+v.klass.members.length+' 人')+
   form('startInquiry',sub('按本班名册开放。加入本班后可在收卷截止前作答。本次不发布课次。')+check('confirm','已核对本次调研对象与问卷内容'),'确认发放',{classId:v.classId,notice:'已开放，请在学生端填写调研'})+'</div>')
 },
 iqEdit(){
  const v=K.view,p=template(v)
  show('编辑调研草稿','<div data-kb-review>'+sub('根据本课目标编辑诊断题，变更仅影响以后发放的问卷。')+
   '<details><summary>核对本课目标</summary>'+para(v.draft.goal)+'</details>'+
   form('iqSave',input('title','调研名称',p.title,'text',80)+p.questions.map((t,i)=>area('q'+i,L.formTitles[i],t,320,true,2)).join('')+
   sub('保留 AI 作品核实、近 14 天学习习惯和学习模式三部分。'),'保存问卷草稿')+'</div>')
 },
 iqSave(p){return K.send('planInquiry',{title:p.title,questions:L.formTitles.map((k,i)=>p['q'+i])},'','已保存问卷草稿')},
 iqInspect({id,user}){
  const q=K.view.surveys.find(t=>t.id===id)
  const a=q.answers[user],r=q.checks[user]||{}
  show(who(user)+' · 作答与复核','<div data-kb-review>'+sub('仅供任课教师核对 · 版本 '+a.rev+' · '+day(a.at))+
   readOnly(q,a.data)+form('checkInquiry',select('level','教师核实的 AI 应用表现',[['待核实','待核实或暂无独立证据'],...L.stages.slice(1).map(([s],i)=>[String(i+1),s])],r.level)+
   check('run','已核对本人设计和独立实现的功能',r.run)+
   check('explain','已看过可运行的学习任务、操作与反馈',r.explain)+
   check('iterate','已核对一次测试、修改和复测',r.iterate)+
   area('why','核实依据或需要补充的证据',r.why||'',520,true)+
   sub('只用于学习支持，不调整课堂权限或成绩。学生更新后须重新核实。'),'保存教师判断',{id,user,rev:a.rev})+'</div>')
 },
 iqAsk(){
  const txt=$('#iq-ask').value.trim(),v=K.view,q=get(v)
  if(!txt)return H.iqContext()
  if(/开发|游戏|作品|最高/.test(txt))return show('核实建议',guide())
  if(!q)return show('调研建议',para('先核对四类目标对应的小任务。使用自评记录已有经历，再用独立操作补证。')+btn('查看学生问卷','iqPreview'))
  const {all,verified}=summary(v,q)
  show('本班调研建议',all.length?suggestions(all,verified.filter(a=>a.review.level==='5').length).map(t=>para(t)).join(''):sub('还没有收到答卷，暂无判断依据。'))
 }
})
K.after.startInquiry=({id})=>change({id,section:'report'})
K.pages.inquiry=view
K.enhance.inquiry=()=>{
 const cls=$('select[name=iqClass]'),versions=$('#iq-switch')
 const initial=K.inquiryPart
 if(initial){
  const index=['base','ai','habits','modes'].indexOf(initial)
  if(index>=0){
   const shortcuts=document.querySelectorAll('main .iq-form .iq-anchors button,.kb-tabs .iq-anchors button')
   if(shortcuts[index]){K.inquiryPart='';requestAnimationFrame(()=>shortcuts[index].isConnected&&shortcuts[index].click())}
  }
 }

 if(cls)cls.onchange=()=>{const other=$('select[data-switch=classId]');if(other&&other!==cls){other.value=cls.value;other.dispatchEvent(new Event('change',{bubbles:true}))}else{cls.dataset.switch='classId'}}
 if(versions)versions.onchange=()=>change({id:versions.value})
 if($('#iq-ask'))$('#iq-ask').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)H.iqAsk()}
}
document.addEventListener('change',e=>{
 const field=e.target,el=field.closest('.iq-form')
 if(!el)return
 if(field.name==='stage')el.querySelector('.iq-describe').textContent=L.stages[field.value]?.[1]||'按真实经历选择。只作调研，不影响成绩。'
 if(field.name==='stage'&&field.value==='5'||field.name==='piece'&&field.value!=='暂无作品')el.querySelector('.iq-proof').open=true
})
})(globalThis.Kickoff,globalThis.CourseLibrary)
