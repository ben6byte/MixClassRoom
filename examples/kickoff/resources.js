'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const now=()=>new Date().toISOString()
const status={pending:'待审核',approved:'已通过，待入库',returned:'退回修改',rejected:'不予收录',stored:'已入库'}
const uses={prep:'教师备课',display:'课堂展示',study:'学生自学'}
const state=a=>a.withdrawn?'已撤回':M.active(a,now())?status[a.status]:'已到期'
const scope=a=>a.uses.map(x=>uses[x]).join('、')+' · '+(a.expiry?'有效至 '+a.expiry:'未设到期日')
const noteBy=id=>K.view.personal.notes.find(q=>q.id===id)
handlers.collect=()=>show('收集到资源收件箱',form('resource',input('title','资料标题')+input('source','来源或链接','','text',290)+area('content','文字内容或片段说明','',3500,true,5)+sub('仅录入有权使用的示例内容。不会访问链接。'),'先收集',{to:'resource'}))
handlers.organize=({id})=>{
 const q=K.view.resources.find(f=>f.id===id)
 show('整理与确认入库',row(q.title,q.source)+para(q.content)+form('archive',check('study','允许本课学生自学',q.study)+input('expiry','授权到期日（北京时间）',q.expiry,'date',10,false)+sub('不勾选自学时仅供教师使用，发布将检查所有引用。'),'确认入库',{id}))
}
pages.resource=v=>{
 const inbox=v.resources.filter(q=>q.status==='inbox')
 return h('资源中心','先收集，再整理和确认。授权撤回后停止学生访问。',btn('收集资源','collect',{},'primary','plus'))+
 duo(card('统一收件箱',inbox.map(a=>row(a.title,a.source,btn('整理','organize',{id:a.id},'soft'))).join('')||blank('收件箱为空','可以先保存一条素材和它的来源。',btn('收集资料','collect')),tag(inbox.length+' 项'))+card('现场采集',sub('保留幻灯片画面，按录制时间定位。')+go('录音拍页','capture','soft','camera')),
 card('本课资源',v.resources.filter(a=>a.status==='ready').map(a=>{
  const valid=M.active(a,now()),linked=v.draft.resourceIds.includes(a.id)
  return '<article><header><h3>'+esc(a.title)+'</h3>'+tag(!valid?'授权失效':a.study?'可供学生自学':'仅供教师',valid?'green':'amber')+'</header>'+para(a.content)+sub(a.source+' · '+(a.expiry||'未设到期日'))+sub('在 '+v.releases.filter(r=>r.body.resourceIds.includes(a.id)).length+' 个课次版本引用')+
  (linked||valid?btn(linked?'断开草稿引用':'引用到草稿','link',{id:a.id},'soft'):'')+(!a.revoked?btn('授权','organize',{id:a.id})+btn('撤回','revokeResource',{id:a.id,confirmText:'撤回会停止已发布版本的学生访问，确认继续？'},'danger text'):'')+'</article>'
 }).join('')||sub('确认后可引用到备课。'))+card('师生共建',go('审核学生投稿','share')))
}
handlers.writeNote=({id,text})=>{
 const n=id?noteBy(id):null
 show(n?'保存新版本':'新增私人笔记',form(n?'newVersion':'savePrivate',(n?row(n.title,'V'+n.version):input('title','标题'))+area('text','仅本人可见',n?.text||text,2400,true,6),'保存到个人库',{id,to:'library'}))
}
handlers.choosePost=({id})=>{
 const v=K.view,n=noteBy(id),c=v.catalog.find(a=>a.id===v.course)
 show('选择投稿内容与用途',row(n.title,'V'+n.version+' · '+c.name+' / '+c.classes.find(k=>k.id===v.classId).name)+para(n.text)+
 form('reviewPreview',input('attachment','附件说明或来源（可选）','','text',300,false)+check('named','显示本人姓名，默认匿名')+
 check('prep','供教师备课',true)+check('display','允许课堂展示')+check('study','允许作为学生自学材料')+
 input('expiry','有效至（北京时间）','','date',10,false)+sub('仅发送当前版本和已填说明。不会上传本机文件、录音、问答及其他笔记。'),'双视角预览',{id,version:n.version}))
}
handlers.reviewPreview=p=>{
 const n=noteBy(p.id),text=para(n.text)+sub(p.attachment),range=Object.keys(uses).filter(k=>p[k])
 if(!range.length)return fail('至少选择一种用途，或继续保留在个人库。')
 show('投稿前核对',row(n.title,'V'+n.version+' · '+(p.named?who(K.user):'匿名'))+card('教师收到的内容',text+sub(scope({...p,uses:range})))+
 card('学生可能看到的内容',p.study||p.display?text+sub('当前不可见。审核入库后需由教师另行展示或开放。'):sub('仅限教师备课，其他学生看不到。'))+
 form('contribute',check('accept','我有权分享所选内容，同意以上用途和有效期。'),'确认送审',p)+btn('返回重选','choosePost',{id:p.id},'text'))
}
pages.library=v=>h('个人知识库','原始笔记默认私有。投稿只发送已确认的版本。',btn('新建笔记','writeNote',{},'primary','plus'))+
 duo(card('私人笔记',v.personal.notes.map(n=>'<article><header><h3>'+esc(n.title)+'</h3>'+tag('V'+n.version)+'</header>'+para(n.text)+btn('编辑','writeNote',{id:n.id})+(v.member?btn('选择投稿','choosePost',{id:n.id},'soft'):'')+'</article>').join('')||sub('还没有私人笔记。'))+
 card('贡献记录',v.personal.badges.map(b=>row(b.title,day(b.at),tag(b.kind,'green'))).join('')||sub('正式入库后记录贡献。')),
 card('本课投稿',v.myPosts.map(q=>'<article><header><h3>'+esc(q.title)+' · V'+q.version+'</h3>'+tag(state(q))+'</header>'+sub(scope(q))+para(q.note)+q.history.map(e=>row(uses[e.use],day(e.at)+' · '+e.lesson)).join('')+
 (!q.withdrawn?btn('撤回授权','withdrawPost',{id:q.id,confirmText:'确认停止此版本的后续使用？'},'danger'):'')+'</article>').join('')||sub('加入教学班后，可选择一份笔记预览投稿。')))
pages.share=v=>h('共建审核','仅当前班级的有效投稿。审核、入库与使用分别确认。')+
 (v.posts.map(a=>card(a.title+' · V'+a.version,sub(a.credit+' · '+scope(a))+para(a.text)+sub(a.attachment)+
 (a.status==='pending'?form('reviewPost',select('status','审核意见',[['approved','通过'],['returned','退回修改'],['rejected','不予收录']])+area('note','反馈理由 · 退回或拒绝时必填','',360,false,2),'确认审核',{id:a.id}):
 a.status==='approved'?btn('确认正式入库','storePost',{id:a.id},'primary'):
 a.status==='stored'?a.uses.map(use=>btn(use==='prep'?(a.inPrep?'已放入备课参考':'加入备课参考'):use==='display'?'在当前大屏展示':'开放给学生自学','usePost',{id:a.id,use,confirmText:'确认用于'+uses[use]+'？'},'soft')).join(''):para(a.note))+
 a.history.map(e=>row(uses[e.use],day(e.at)+' · '+e.lesson)).join(''),tag(status[a.status]))).join('')||blank('暂无可审核的投稿','学生可从个人知识库选择版本及授权范围。'))
K.admin=v=>h('教学运行','教务示例只接收班级与课堂汇总。')+duo(card('本课程教学班',v.classes.map(c=>row(c.name,c.term+' · '+c.hours+' 学时 · '+c.requests+' 个入班申请',tag(c.people+' 人'))).join('')||sub('尚未建班。'))+
 card('所选班级的课堂',v.stats.map((r,i)=>row('课堂 '+(i+1),'已回应 '+r.submitted+' / '+r.total+' 人 · 已交 '+r.done+' / '+r.groups+' 组',tag(r.active?'进行中':'已结束'))).join('')||sub('暂无课堂。')),
 card('教学运行偏好',form('settings',input('team','教学团队名称',v.settings.team)+select('focus','专注模式',['提醒','自由'],v.settings.focus)+input('budget','AI 演示额度（0 至 10000）',v.settings.budget,'number')+sub('仅保存演示设置，不接管个人设备，不产生费用。'),'确认更新',{confirmText:'确认更改本地示例的运行偏好与额度？'})))
handlers.portfolio=async({course,classId,roomId})=>{if(discard()){Object.assign(ctx,{course,classId,roomId});await jump('profile',true)}}
pages.profile=v=>h('我的',who(v.user)+' · '+(K.shared?'本机服务':'浏览器本地保存'),btn('切换身份','switch',{},'primary','person'))+
 duo(card('常用入口',student()?row('个人自学','查看个人计划',go('打开','learn'))+row('私人笔记','管理自己的资料和授权',go('打开','library')):teacher()?row('备课工作台','编辑课次草稿',go('进入','prep'))+row('课后复盘','查看课堂与批改',go('查看','grade')):go('教学运行','home'))+
 card('使用帮助',go('使用说明','guide')+link('原教师工作台','../../prototype/')),
 student()?card('本次学习档案',v.work?row('首次尝试',v.work.first||'暂无记录')+row('辅导后回应',v.work.observation||'暂无回应',tag(v.work.hints+' 次提示'))+row('独立作答',v.work.verification?.text||'待验证')+row('教师确认',v.work.assessment?.note||'等待教师确认',tag(v.work.assessment?.status||'待评价'))+go('作业成绩','work')+go('个人计划','learn'):sub('选择已参加的课堂查看。'))+card('跨课成长记录',v.personal.portfolio.slice().reverse().map(a=>row(a.courseName+' · '+a.lesson,a.className+' · '+a.attempts+' 次回应 · '+a.versions.length+' 版作品 · '+(a.assessment?.status||'未评价'),btn('查看该次','portfolio',{course:a.course,classId:a.classId,roomId:a.roomId},'soft'))).join('')||sub('个人练习不会写入正式课程成绩。')):card('使用范围',sub('虚构班级与样例身份，仅限本机试用。请勿录入真实学生信息、内部教材和个人凭证。')))
pages.guide=()=>h('使用说明','AI微短剧创作 · 微专业')+duo(card('完成一节示例课',
 row('01　以王老师进入','选择《微电影编导》和 2401 班。备课页可编辑课次和小组提交方式，先保存草稿。')+
 row('02　看预览再发布','在预览中查看学生端和公共大屏，确认发布后点击开始授课。')+
 row('03　打开其他身份','在右上角打开李晨、林夏和课堂大屏的新窗口。任一窗口都可以从顶部选择班级。')+
 row('04　练习与验证','教师开放实践任务。学生加入小组，保存作品并按规则提交。个人先做独立总结，再完成验证。')+
 row('05　批改与复盘','教师在评价与复盘中确认能力、批注与返修。学生在作业页查看反馈。')),
 card('已有样例',link('原教师三栏工作台','../../prototype/')+link('学生练习','../student/')+link('课堂分镜演示','../../docs/ui/lesson-043/#demo')+link('多端原型图册','../../docs/ui/lesson-043/review-043.pdf'))+
 card('使用边界',para('本机模式仅在同一浏览器、同一地址下共享数据。请使用示例内容。浏览器清理站点数据会删除本地记录。')+sub('课堂助手使用规则和模板。身份切换、主控设备和正式权限均为演示。不同示例入口的记录各自独立。')))
})(globalThis.Kickoff)
