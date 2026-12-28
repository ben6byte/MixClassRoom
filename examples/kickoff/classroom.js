'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const wrap=(s,cls='actions')=>'<div class="'+cls+'">'+s+'</div>'
const control=(label,kind,value,style='soft',confirmText)=>btn(label,'control',{kind,value,confirmText},style)
function scene(b){
 if(b?.studio&&b.card)return '<div class="scene w-active-card"><header>'+tag('V'+b.version)+'<b>'+esc(b.title)+'</b>'+tag(b.stage)+'</header>'+K.studio.cardContent(b.card)+'</div>'
 if(!b)return blank('等待教师开始授课','课堂开启后，这里将显示教师选择的公共内容。')
 return '<div class="scene"><header>'+tag('V'+b.version+' · '+(b.mode==='follow'?'跟随课堂':'自由探索'))+'<b>'+esc(b.title)+'</b>'+tag('环节 '+(b.step+1)+' · '+b.stage)+'</header>'+
 (b.broadcast?para(b.broadcast,'broadcast'):'')+(b.stagePrompt?para(b.stagePrompt,'lf-stage-prompt'):'')+para(b.question,'question')+
 (b.scenario==='custom'?'':'<div class="frames"><figure>'+film()+'<figcaption>镜头 01</figcaption></figure><figure>'+film(true,1)+'<figcaption>镜头 02</figcaption></figure></div>')+
 wrap(b.revealed.map(p=>tag(p.n+' · '+p.label,'green')).join(''),'chips')+
 (b.task?para(b.task,'task'):'')+(b.count?para('已回应 '+b.count.done+' / '+b.count.total):'')+
 (b.example?'<article><h3>'+esc(b.example.title)+'</h3>'+para(b.example.text)+para(b.example.attachment)+sub(b.example.credit)+'</article>':'')+'</div>'
}
K.scene=scene
pages.screen=v=>'<header>'+brand+tag('公共画面')+'</header>'+scene(v.board)
function versions(v){
 return card('课次版本',v.releases.filter(q=>q.classId===v.classId).reverse().map(q=>row('V'+q.n+' · '+q.body.lesson,day(q.time)+' · '+q.className,btn('核对','snapshot',{id:q.id},'text')+btn('追加教学班','releaseExtra',{releaseId:q.id},'text')+btn('开始授课','start',{id:q.id,notice:'课堂已开启'},'primary','play'))).join('')||blank('还没有已发布的课次','先核对已保存的备课，再选择接收班级。',go('备课','prep')+btn('预览发布','preview',{},'primary')),tag('按课次发布'))
}
handlers.snapshot=({id})=>{
 const q=K.view.releases.find(r=>r.id===id),d=q.body
 show('V'+q.n+' · '+q.className,para(d.lesson)+row('教学目标',d.goal)+row('观察问题',d.prompt)+row('实践任务',d.task)+row('参考答案',d.answer)+K.lesson.release(d)+sub('此处为教师预览。开课将使用此快照。')+(q.classId===K.view.classId?btn('使用本版授课','start',{id},'primary'):sub('如需使用本版授课，请先切换到该教学班。'))+btn('另存为课次草稿','importLesson',{id,to:'prep'},'soft'))
}
function questions(v){
 const rows=v.room.questions
 return card(teacher()?'私密求助':'提问记录',[...rows].reverse().map(q=>'<article><header><h3>'+esc(q.topic)+'</h3>'+tag(q.done?'已解决':'待跟进',q.done?'green':'amber')+'</header>'+sub((teacher()?who(q.owner)+' · ':'')+day(q.at))+para(q.body)+(q.excerpt?row('附上片段',q.excerpt):'')+q.thread.map(m=>row(who(m.by),m.text,sub(day(m.at)))).join('')+form('reply',area('text','私密回复','',1200,true,2),'发送',{id:q.id})+btn(q.done?'重新打开':'标为解决','resolve',{id:q.id},'text')+'</article>').join('')||sub('还没有求助。'),tag('仅师生双方可见'))
}
K.questions=questions
function cue(v){
 const s=v.teachingStage
 if(!s)return ''
 const files=s.resources.map(id=>v.resources.find(r=>r.id===id))
 const refs=files.map(f=>f?.status==='ready'&&M.active(f,new Date().toISOString())?
  btn(f.title,'lfRead',{id:f.id},'text','clip'):tag('资料不可用')).join('')
 return '<details class="lf-cue" open><summary>教师提示 · '+esc(s.code)+' · '+esc(s.minutes)+' 分钟</summary>'+
  [['教师活动',s.teacher],['学生活动',s.student],['阶段成果',s.outcome],['评价与反馈',s.feedback],['设计意图',s.why]]
   .filter(([,value])=>value).map(([title,text])=>row(title,text)).join('')+refs+'</details>'
}
function controller(v){
 const r=v.room,d=v.version.body
 if(r.control!==ctx.device)return card('主控设备 · '+r.control,sub('当前窗口模拟'+ctx.device+'。请先由主控端发起移交。')+(r.transfer===ctx.device?control('确认接管','accept',ctx.device,'primary'):''))
 return card('课堂控制',wrap(control('跟随','mode','follow',r.mode==='follow'?'primary':'')+control('自由探索','mode','free',r.mode==='free'?'primary':''))+
 '<h3>教学环节</h3>'+wrap(d.flow.map((q,i)=>control(q,'step',i,i===r.step?'primary':'')).join(''))+
 cue(v)+'<h3>自由揭示</h3>'+wrap((d.markers||M.points).map((q,i)=>control((i+1)+' '+q,'reveal',i,r.revealed.includes(i)?'active':'')).join('')+control('撤销上次','undo',null,'text'))+
 '<h3>开放与收回</h3>'+wrap([['activity','实践任务'],['answers','参考答案'],['publicCount','汇总人数']].map(([key,label])=>control((r[key]?'收回':'开放')+label,key,!r[key],r[key]?'soft':'','确定'+(r[key]?'收回':'开放')+label+'？')).join('')+(r.showItem?btn('停止案例展示','clearDisplay'):'') )+
 '<details><summary>提问与临时集合</summary>'+form('control',input('value','课堂提问 · 留空恢复原题',r.question,'text',260,false),'更新提问',{kind:'question'})+
 form('control',input('value','临时广播 · 留空结束集合',r.broadcast,'text',260,false),'更新广播',{kind:'broadcast'})+'</details>'+
 '<details><summary>移交主控</summary>'+sub('在目标窗口切换模拟设备并确认接管。在此之前原主控继续有效。')+(r.transfer?control('取消移交到'+r.transfer,'cancel'):wrap(['手机','Pad','电脑'].filter(x=>x!==r.control).map(x=>control('移交到'+x,'handoff',x)).join('')))+'</details>'+
 btn('结束课堂','end',{confirmText:'确认结束本次课堂？公共画面将关闭，记录会保留。',notice:'本次课堂已结束'},'danger'),tag('当前 · '+r.control,'green'))
}
pages.live=v=>{
 if(student())return K.attend(v)
 const r=v.room
 const header=h('课堂控制台',v.klass?.name||'尚未创建教学班',btn('课前检查','deviceChecks',{},'soft','tick')+link('打开大屏',routeURL('screen','screen',true),'screen')+btn('身份切换','switch',{},'','person'))
 if(!r?.active)return header+(r?card('本次课堂已结束',sub(day(r.started)+' 至 '+day(r.ended))+go('评价与复盘','grade','primary')):'')+versions(v)+K.preTeacher(v)+(r?questions(v):'')
 return header+duo(card('实时回看',scene(v.board),tag('公共画面','green'))+
 card('实时学情',v.klass.members.map(id=>{const w=r.work[id];return row(who(id),w?.observation||'尚未回应',tag((w?.hints||0)+' 次提示'))}).join('')||sub('本班暂时没有学生。'),tag('仅教师'))+
 questions(v)+card('课堂开始前的准备',Object.entries(r.pre||{}).map(([id,q])=>row(who(id),q.answer,tag(q.experience))).join('')||sub('暂无提交。'))+card('往轮提问',(r.rounds||[]).map(q=>'<details><summary>'+esc(q.question)+' · '+q.answers.length+' 人回应</summary>'+q.answers.map(a=>row(who(a.id),a.text)).join('')+'</details>').join('')||sub('更换提问后按轮保存回应。')),controller(v)+card('小组与分工',r.groups.map(g=>row(g.name,g.members.map(id=>who(id)+' · '+g.roles[id]).join('\n'),g.submitted?tag('已交','green'):form('designate',select('user','指定提交人',g.members.map(id=>[id,who(id)]),g.lead),'指定',{id:g.id}))).join('')||sub('开放实践任务后，学生可创建小组。')))
}
function records(w,id){
 if(!w)return sub('本次暂无学习记录。')
 const z=w.verification
 return row('观察回应',w.observation||'尚未提交',tag(w.hints+' 次提示'))+
 (w.survey?row('课前反馈',w.survey):'')+
 (w.oral?row('独立口述',w.oral+(w.doubt?'\n疑问 · '+w.doubt:'')):'')+
 (z?row('独立验证 · '+z.choice,z.text)+form('assess',select('status','教师判断',['待评价','已掌握','需再练习'],w.assessment?.status)+area('note','判断依据',w.assessment?.note,600,true,2),'更新能力档案',{id}):sub(w.later?'已选择课后验证':'尚未独立验证'))+
 w.versions.map(q=>'<article><h3>作业 V'+q.n+'</h3>'+para(q.work)+sub(q.why||day(q.at))+K.answerHistory(q)+K.comments(q,id)+K.appealCard(q,id)+(q.feedback?row(q.feedback.revise?'已退回修改':(q.appeal?.decision?'原评 ':'')+q.feedback.score+' 分',q.feedback.note,tag(q.feedback.point||'整体反馈')):
 form('grade',input('point','批注位置或时间码','','text',80,false)+area('note','反馈与建议','',1200)+K.rubric()+input('score','分数 · 0 至 100，返修可留空','','number',3,false)+check('revise','发回修改，暂不计分'),'确认反馈',{user:id,id:q.id}))+'</article>').join('')
}
pages.grade=v=>{
 const r=v.room
 return h('评价与复盘','只显示所选课堂的提交和反馈。'+(r?' · '+day(r.started):''))+
 (!r?blank('尚未开课','开始授课后会在此积累评价证据。',go('进入课堂','live')):
 duo(card('个人学习记录',(r.roster||v.klass.members).map(id=>'<details><summary>'+esc(who(id))+' '+tag(r.work[id]?.assessment?.status||'待评价')+' '+tag((r.work[id]?.versions.length||0)+' 次交稿')+'</summary>'+records(r.work[id],id)+'</details>').join('')||sub('暂无学生。'))+
 card('小组作品与贡献',r.groups.map(g=>row(g.name,g.submitted?.text||'未提交',tag('V'+g.revision))+K.teacherMap(g)+g.members.map(id=>row(who(id)+' · '+g.roles[id],'参与 '+g.history.filter(x=>x.by===id).length+' 次改稿 · '+g.messages.filter(x=>x.by===id).length+' 条讨论')).join('')).join('')||sub('暂无小组。')),
 card('课后复盘',form('review',area('note','哪些环节需要改进？'),'保存复盘')+v.reviews.filter(q=>q.room===r.id).map(q=>row(day(q.at),q.note,btn('带入备课备注','adopt',{id:q.id},'soft'))).join(''))+
 card('成绩与返修记录',v.gradeLog.filter(q=>q.room===r.id).map(q=>row(who(q.user)+(q.kind==='复核'?' · 复核':''),day(q.at)+'\n'+q.note,tag(q.revise?'返修':q.score+' 分'))).join('')||sub('教师确认后自动记录。'))))
}
})(globalThis.Kickoff)
