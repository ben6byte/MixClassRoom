'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

function absent(v){
 if(!v.member)return blank('还未加入本班','选择教学班后申请，教师同意后可查看教学内容。',go('申请入班','course'))
 if(!v.room)return blank('等待教师开始授课','课程已发布后，可先在课程页查看本次目标。',go('课程学习','course'))
 return ''
}
K.absent=absent
const progress=(value,total)=>'<progress value="'+value+'" max="'+Math.max(1,total)+'" aria-label="完成进度"></progress>'
K.learnerHome=v=>{
 const q=v.personal,w=v.work,s=q.self,ver=v.version
 const steps=[!!w?.observation,!!w?.oral,!!w?.verification,!!w?.versions.length].filter(Boolean).length
 const done=s.reduce((n,a)=>n+a.done.length,0),all=s.reduce((n,a)=>n+a.steps.length,0)
 const f=w?.versions.at(-1)?.feedback
 function tile(id,name,title,tip,count,max,target,action,icon){
  return card(name,'<i class="tile big">'+ic(icon)+'</i><h2>'+esc(title)+'</h2>'+sub(tip)+progress(count,max)+go(action,target,'primary','arrow'),q.pin===id?tag('已置顶','green'):btn('置顶','pin',{value:id},'text'),'learning')
 }
 const a=tile('course','课程学习',ver?.name||v.catalog.find(c=>c.id===v.course).name,(ver?.lesson||'还没有发布内容')+' · '+steps+' / 4 项',steps,4,v.room?.active?'live':'course',v.room?.active?'进入课堂':'查看课程','library')
 const b=tile('personal','个人自学',s.at(-1)?.title||'我的学习计划',all?done+' / '+all+' 个步骤已完成':'按自己的节奏设计学习内容',done,all,'learn',all?'继续学习':'新建计划','play')
 return h('我的学习','你好，'+who(v.user)+'。两种学习进度分别保存。',go('查看档案','profile','soft','stats'))+
 (f?row(f.revise?'老师建议修改作品':'已收到教师反馈',f.note,go('查看作品','work'),'note'):'')+
 (q.pin==='course'?grid(a,b):grid(b,a))+
 card('今天的学习',row('小组协作',v.room?.groups.find(g=>g.members?.includes(v.user))?.name||'参与分工与共同提交',go('进入','group'),'group')+
 row('独立验证',w?.assessment?.status||(w?.verification?'等待教师评价':'自己作答，不提供提示'),go('查看','verify'),'shield')+
 row('个人知识库',q.notes.length+' 份笔记 · '+v.myPosts.length+' 次投稿',go('打开','library'),'box')+
 row('问题与答疑','带着观察证据向老师提问',go('查看','help'),'chat'))
}
K.learnerCourse=v=>{
 const ver=v.latest,active=v.history?.find(q=>q.active)
 return h('课程学习','课程和教学班可以在顶部切换。')+
 (!v.classId?blank('暂时没有教学班','等待教师建班。'):!v.member?card('加入教学班',sub(v.pending?'申请已发送，等待教师审核。':'使用同一个示例身份申请加入，无需重复建档。')+(v.pending?btn('撤回申请','withdraw'):btn('申请入班','apply',{},'primary'))):
 duo(card('最新发布',ver?row(ver.lesson,ver.goal,tag('V'+ver.n))+para(ver.prompt)+ver.files.map(f=>row(f.title,f.content,tag(f.source))).join('')+(active?btn('进入正在授课的课堂','attendActive',{id:active.id},'primary'):go('跟课与练习','live','primary')):sub('已加入。教师尚未发布课次。'))+
 card('本班自学案例',v.materials.map(a=>row(a.title,a.text,tag(a.credit))).join('')||sub('还没有教师开放的材料。')),
 card('当前课堂记录',v.room?row(v.version.lesson,'当前选中 V'+v.version.n+' · '+(v.room.active?'正在授课':'已结束'))+
 go('课堂内容','live')+go('独立验证','verify')+go('提交作业','work')+go('请教老师','help'):sub('等待教师开课。'))+
 (v.room?card('学习起点',form('survey',input('text','准备情况与困难',v.work.survey,'text',160),'提交给教师')):'')))
}
handlers.attendActive=async({id})=>{if(discard()){ctx.roomId=id;await jump('live',true)}}
K.attend=v=>{
 if(absent(v))return absent(v)
 const w=v.work,d=v.version,r=v.room
 return h(r.active?'课堂学习':'课堂回看',d.lesson+' · V'+d.n,go('私密求助','help','soft','chat'))+
 duo(card(r.active?'跟随公共画面':'观察问题',r.active?K.scene(v.board):para(d.prompt)+para(w.observation))+
 (d.task?card('本次实践',para(d.task)+go('进入小组','group','primary')+go('个人作业','work')):'')+
 (d.answer?card('教师开放的参考答案',para(d.answer)):''),
 (r.active?card('我的观察',form('observe',area('text','先用自己的话描述发生了什么',w.observation||w.beforeHint,1500,true,4),'提交观察',{questionId:r.questionId})+
 (v.board?.question!==d.prompt?sub('本轮为教师临时提问。'):d.helper>0?btn('再给一点提示','getHint',{},'soft','ai'):sub('本次关闭 AI 提示。'))+v.hint.map((q,i)=>row('提示 '+(i+1),q)).join(''),tag('L'+d.helper+' · 本地示例')):'')+
 card('私人随记',form('notes',area('text','仅自己可见',w.notes,1400,false),'保存随记'))+
 card('下一步',go('独立总结与验证','verify','primary')+go('作业与反馈','work')) )
}
handlers.getHint=()=>send('hint',{text:$('form[data-action=observe] textarea').value},'','已保留首次思考')
pages.help=v=>absent(v)||h('问题与答疑','默认只对本人和任课教师可见。')+
 duo(card('提出问题',form('ask',input('topic','问题位置',v.version.lesson,'text',110)+area('text','描述困难','',1300)+check('share','仅附上以下选中的摘录')+area('excerpt','自选摘录','',360,false,2),'发送给教师')),K.questions(v)+go('回到课堂','live')+go('开始独立验证','verify'))
pages.group=v=>{
 if(absent(v))return absent(v)
 const r=v.room,g=r.groups.find(a=>a.members?.includes(v.user)),live=r.active&&r.activity
 const title=h('小组协作',v.version.team==='all'?'全员确认相同版本后，由指定成员提交。':'由指定成员代表小组提交。')
 if(!g)return title+(live?grid(card('加入小组',r.groups.map(q=>row(q.name,q.count+' / 2 人',q.count<2?btn('加入','groupJoin',{id:q.id},'soft'):tag('已满'))).join('')||sub('还没有小组。')),card('发起协作',form('groupCreate',input('name','小组名称','','text',32),'创建小组'))):blank('当前没有开放的活动','等待教师开放实践任务。',go('回到课堂','live')))
 const write=live&&!g.submitted
 return title+duo(card(g.name,g.members.map(id=>row(who(id),g.roles[id],(id===g.lead?tag('提交人'):'')+(g.approvals.includes(id)?tag('已确认','green'):''))).join(''))+
 card('组内讨论',g.messages.map(q=>row(who(q.by),q.text,sub(day(q.at)))).join('')+(live?form('groupChat',area('text','发送给组员','',500,true,2),'发送'):'')),
 card('共同作品',write?form('groupWrite',area('text','分镜与拍摄理由',g.text,2600,true,6),'保存新版本',{revision:g.revision})+sub('再次修改会清空对旧稿的确认。')+
 (g.text?btn('确认已保存的 V'+g.revision,'groupApprove',{revision:g.revision},'soft')+(v.user===g.lead?btn('提交 V'+g.revision,'groupSubmit',{revision:g.revision,confirmText:'提交已保存的共同作品？'},'primary'):''):''):
 para(g.text)+(g.submitted?row('小组提交回执',g.submitted.id+' · '+day(g.submitted.at)+' · '+who(g.submitted.by),tag('已交','green')):sub('当前活动已关闭。')),tag('V'+g.revision))+
 card('修改记录',[...g.history].reverse().map(entry=>row('V'+entry.revision+' · '+who(entry.by),entry.text,sub(day(entry.at)))).join('')||sub('暂无修改。')))
}
pages.verify=v=>{
 if(absent(v))return absent(v)
 const w=v.work,z=w.verification,now=v.version.verify,allow=now==='flex'||(now==='now'?v.room.active:!v.room.active)
 return h('独立验证','此处不提供 AI 提示。教师核对后才更新能力档案。')+
 duo(card('第一步 · 独立总结',z?para(w.oral):form('oral',area('oral','用自己的话复述今天的方法',w.oral,1200)+area('doubt','还不确定的地方',w.doubt,600,false),'保存总结'))+
 (now!=='now'&&!z&&v.room.active?btn(w.later?'已标记课后完成':'课后再做','defer',{},'soft'):''),
 card('第二步 · 新情境',z?row('已提交选项 '+z.choice,z.text,tag(day(z.at))):!w.oral?sub('完成总结后开始。'):!allow?sub(now==='now'?'当堂验证已结束。':'教师设置为课后完成。'):
 form('verify',para('两位演员在走廊交谈，其中一人绕到对方身后。你会怎样处理下一个镜头？')+
 select('choice','选择方案',[['','请选择'],['A','沿用原机位'],['B','调整机位与衔接'],['C','改变对话顺序']])+area('text','说明理由','',900),'提交独立作答',{confirmText:'确认本人独立完成？提交后本次回答会锁定。'}))+
 card('第三步 · 教师确认',w.assessment?row(w.assessment.status,w.assessment.note):sub('待教师核对证据。')))
}
pages.work=v=>{
 if(absent(v))return absent(v)
 const w=v.work.versions,last=w.at(-1)
 return h('作业与反馈',v.version.task||'课后可提交个人作品。')+
 duo(card('已交版本',[...w].reverse().map(q=>'<article>'+row('V'+q.n+' · '+day(q.at),q.work,tag(q.id))+sub(q.why)+(q.feedback?row(q.feedback.revise?'修改建议':q.feedback.score+' 分',q.feedback.note,tag(q.feedback.point||'整体反馈')):sub('等待教师批改。'))+'</article>').join('')||sub('尚未提交。')),
 card('提交作品',v.room.active&&!v.room.activity?sub('等待开放任务。'):last&&!last.feedback?.revise?sub('当前版本已提交。教师发回修改后可交新版本。'):form('submit',area('text','作品说明与分镜内容',last?.work,3200,true,6)+area('why',last?'本版修改说明':'创作思路','',520,!!last),'提交 V'+(w.length+1),{confirmText:'确认提交本版作品？'})))
}
handlers.selfEditor=({id})=>{
 const l=K.view.personal.self.find(o=>o.id===id)
 show('个人自学计划',form('self',input('title','学习目标',l?.title,'text',100)+area('steps','学习步骤 · 每行一步',l?.steps.join('\n')||'观看片段，记录两个镜头\n绘制机位平面图\n独立解释剪辑选择',900,true,6)+sub('新版本会从第一步重新开始。'),'保存个人计划',{id}))
}
pages.learn=v=>{
 const q=v.personal
 return h('个人自学','个人练习不会改变课程成绩。',btn('新建计划','selfEditor',{},'primary','plus'))+
 duo(card('个人计划',q.self.map(x=>'<article><header><h3>'+esc(x.title)+'</h3>'+btn('编辑','selfEditor',{id:x.id},'text')+'</header>'+progress(x.done.length,x.steps.length)+x.steps.map((s,index)=>row(s,'',btn(x.done.includes(index)?'已完成':'完成','completeStep',{id:x.id,index},x.done.includes(index)?'soft':''))).join('')+'</article>').join('')||sub('创建一份计划，自行增删并调整学习顺序。')),
 card('课程练习 · 书店对话',film(q.progress>45)+form('progress',fields('进度 · 0 至 92 秒','<input type="range" min="0" max="92" name="progress" value="'+q.progress+'">')+select('mode','阅读偏好',['文字','原声','合成朗读'],q.mode)+area('text','练习草稿',q.savedPractice,900,false),'保存进度')+sub('当前以分镜演示位置记录。原声和合成朗读仅保存偏好。')+btn('另记为私人笔记','writeNote',{text:q.savedPractice},'soft')))
}
})(globalThis.Kickoff)
