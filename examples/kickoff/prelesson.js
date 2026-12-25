'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const situation={
 尚未接触:['你最想了解什么？','先看人物、位置和方向，再用自己的话说出一个变化。'],
 尝试过:['之前尝试时哪一步最困难？','画一个平面图，对比分镜选择与视线变化。'],
 能独立完成:['你还想验证哪个细节？','试着给出两种安排，再找一个反例说明适用条件。']
}
K.policies=v=>!v.klass?'':form('joinPolicy',select('join','新申请的处理方式',[['request','教师审核'],['auto','自动入班']],v.klass.join),'保存入班方式')+
 btn('入班链接','invitation',{},'soft','link')
handlers.invitation=()=>{
 const {course,classId}=ctx
 const url=new URL(routeURL('guest','course'),location.href)
 if(!K.portable){url.searchParams.set('course',course);url.searchParams.set('classId',classId)}
 show('本机入班入口',sub('仅用于虚构学生陈佳在本机演练。对方从其他设备打开本机地址无法访问。')+link('打开学生申请页',url.href)+row('本机选课码',course+'-'+classId))
}
handlers.reason=({id})=>show('说明拒绝原因',form('reject',input('reason','会向申请者本人显示','','text',220),'确认拒绝',{id}))
handlers.hall=()=>{
 const rows=K.view.catalog.flatMap(c=>c.classes.map(k=>'<div class="listing" data-filter="'+esc([c.name,c.major,k.name,c.id+'-'+k.id].join(' '))+'">'+
 row(c.name,k.name+' · '+k.term+' · 王老师 · '+(k.join==='auto'?'自动加入':'教师审核'),btn('查看','chooseClass',{course:c.id,classId:k.id},'soft'))+'</div>'))
 show('课程大厅',input('keyword','课程名、班级或选课码','','search',100,false)+(rows.join('')||sub('还没有开设教学班。')))
 const f=$('#modal input')
 f.oninput=()=>$('#modal').querySelectorAll('.listing').forEach(e=>{e.hidden=!e.dataset.filter.toLowerCase().includes(f.value.trim().toLowerCase())})
}
handlers.chooseClass=async p=>{if(!discard())return;Object.assign(ctx,p,{roomId:''});await jump('course',true)}
K.hall=()=>btn('课程大厅','hall',{},'soft','library')
K.preTeacher=v=>{
 const p=v.pre
 if(!p)return ''
 const ver=v.releases.find(a=>a.id===p.version),started=v.history.some(q=>q.release===p.version)
 const entries=p.entries||{},completed=Object.keys(entries).length
 const cap=Math.min(4,ver.body.helper)
 return card('课前准备 · V'+ver.n,
 row(ver.body.lesson,'提交 '+completed+' / '+v.klass.members.length+' 人',tag(started?'已转入课堂':'课前开放'))+
 (!started&&cap?form('issueHint',select('level','向全班开放提示 · 仍受课次权限限制',Array.from({length:cap+1},(_,n)=>[n,n?'开放至第 '+n+' 层':'按课次权限主动申请']),p.issued),'确认开放',{version:p.version}):'')+
 Object.entries(entries).map(([id,a])=>row(who(id)+' · '+a.experience,a.device+' · '+a.answer+(a.difficulty?'\n'+a.difficulty:''),tag(a.level?'已辅助 '+a.level+' 次':'独立观察'))).join(''))
}
K.preHistory=q=>q?'<details><summary>我的课前原始记录</summary>'+row('首次思考',q.first||'未写下首次想法')+row('最后暂存的观察',q.observation||'尚未填写')+row('私人预习随记',q.privateNote||'无')+(q.receipt?row('已交观察',q.receipt.answer):sub('这份记录尚未提交。'))+'</details>':''
K.preStudent=v=>{
 const p=v.pre,ver=v.latest
 if(!p||!ver)return ''
 const q=p.experience||'尚未接触',cap=Math.min(ver.helper,4)
 const hints=ver.scenario==='custom'?['描述你能直接观察到的事实。','比较两个例子，找出一处不同。','用一个知识点解释你的判断。',p.explanation||'请再核对判断的适用条件。']:M.hints
 const level=Math.min(p.level||0,p.issued||3,cap)
 const existing=p.receipt?row('已提交 · '+day(p.receipt.at),p.receipt.answer,tag(p.receipt.level?'提示后作答':'独立观察','green')):''
 if(!p.canEdit)return card('课前记录 · V'+ver.n,existing+K.preHistory(p)+sub('课前阶段已结束。课堂练习与预习记录分开。'))
 return card('课前准备 · V'+ver.n,existing+sub('暂存仅本人可见。提交时发送经验、设备、困难和这次观察，不发送私人随记。')+
 form('preSave',grid(select('experience','之前的经验',Object.keys(situation),q),select('device','可用设备',['手机','Pad','电脑','暂时无设备'],p.device))+
 area('difficulty',situation[q][0],p.difficulty,360,false,2)+row('预习建议',situation[q][1])+
 para(ver.prompt)+(ver.scenario!=='custom'?'<div class="frames">'+film()+film(true,1)+'</div>':'')+
 area('observation','先写下自己的观察',p.observation,1000,false,3)+check('uncertain','我暂时看不出来')+
 area('privateNote','私人随记与疑问',p.privateNote,900,false,2)+
 (cap?sub(p.issued?'教师允许使用至第 '+p.issued+' 层提示。':'需要时可主动请求提示。')+K.scoped(hints.slice(0,level).map((x,i)=>row('提示 '+(i+1),x)).join(''))+
 ((p.level||0)<Math.min(cap,p.issued||3)?btn('给我一点提示','preAction',{action:'preHint'},'soft','ai'):''):tag('本课关闭提示'))+
 '<div class="actions">'+submit('暂存续答')+btn('提交我的观察','preAction',{action:'preSubmit'},'soft','send')+'</div>',
 '',{version:ver.id})+(p.first!=null?row('首次私人记录',p.first||'请求提示前尚未填写'):''))
}
handlers.preAction=async({action},button)=>{
 const formEl=button.closest('form')
 const data={...JSON.parse(formEl.dataset.p),...Object.fromEntries(new FormData(formEl)),uncertain:formEl.elements.uncertain.checked}
 if(action==='preSubmit'&&!confirm('确认向任课教师提交本次观察和准备情况？私人随记不包含在内。'))return
 const result=await send(action,data,'',action==='preHint'?'已保留首次尝试':'已送达教师')
 if(result){K.edits.done('preSave',data);K.setDirty(false)}
}
K.preAdmin=v=>v.classId?card('教务统一安排',sub('选择虚构身份加入当前教学班。已有记录会沿用，不重复建档。')+
 form('enrollAdmin',select('id','安排学生',M.students.map(id=>[id,who(id)])),'确认安排',{confirmText:'确认安排到当前教学班？'})):''
enhance.course=()=>{
 const f=$('form[data-action=preSave]')
 if(!f)return
 f.elements.experience.onchange=()=>{
  const [label,tip]=situation[f.elements.experience.value]
  f.elements.difficulty.closest('label').querySelector('span').textContent=label
  f.querySelector('.row p').textContent=tip
 }
}
})(globalThis.Kickoff)
