'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const now=()=>new Date().toISOString()
const status={pending:'待审核',approved:'已通过，待入库',returned:'退回修改',rejected:'不予收录',stored:'已入库'}
const uses={prep:'教师备课',display:'课堂展示',study:'学生自学'}
const state=a=>a.withdrawn?'已撤回':M.active(a,now())?status[a.status]:'已到期'
const scope=a=>a.uses.map(x=>uses[x]).join('、')+' · '+(a.expiry?'有效至 '+a.expiry:'未设到期日')
const noteBy=id=>K.view.personal.notes.find(q=>q.id===id)
const scopes={private:'仅教师私有',course:'本课各班',class:'仅当前教学班',people:'本班指定学生'}
handlers.collect=({source})=>show('收集到资源收件箱',form('resource',input('title','资料标题')+input('source','来源或链接',source,'text',290)+area('content','文字内容或片段说明','',3500,true,5)+sub('仅录入有权使用的示例内容。不会访问链接。'),'先收集',{to:'materials'}))
handlers.organize=({id})=>{
 const q=K.view.resources.find(f=>f.id===id)
 const v=K.view,k=v.klass,owner=v.classes.find(a=>a.id===(q.classId||q.displayClass))
 const suggested=['机位','调度','构图','镜头','声音','轴线','剪辑','分镜','剧本','人物','色彩'].filter(t=>q.content.includes(t)||q.title.includes(t))
 show('整理与确认入库',row(q.title,q.source)+para(q.content)+form('archive',
 select('shelf','知识库',v.shelves,q.shelf)+input('tags','标签 · 顿号分隔',(q.tags?.length?q.tags:suggested).join('、'),'text',260,false)+sub('标签由本地关键词匹配，可编辑。')+K.kb.fields(q)+
 (owner&&owner.id!==v.classId?para('原授权属于 '+owner.name+'。未勾选重新授权时，保留原班级、学生范围与期限，仅调整知识库和标签。','warn')+check('rebind','明确改用以下范围重新授权'):'')+
 select('scope','学生可见范围',q.agent?[['private','仅教师私有']]:[...Object.entries(scopes),...(q.asset&&k?[['screen','仅 '+k.name+' 课堂投屏']]:[])],q.displayClass?'screen':q.scope||(q.study?'course':'private'))+
 (q.asset?sub('附件将按整份文件授权。只展示一段时，请先在本机裁出所需片段，再单独收集。'):'')+(q.agent?sub('原件仅获准用于教师备课，不随课程发布。'):'')+
 (k&&!q.agent?'<details '+(q.scope==='people'?'open':'')+'><summary>指定学生 · '+esc(k.name)+'</summary>'+k.members.map(id=>check('user_'+id,who(id),q.people?.includes(id))).join('')+'</details>':'')+
 input('expiry','授权到期日（北京时间）',q.expiry,'date',10,false)+(q.agent?'':sub('按班或个人授权将绑定当前班。旧发布版本受原范围及最新范围共同限制。')),'确认入库',{id})+
 (q.audit?.length?'<details><summary>授权变更</summary>'+q.audit.map(change=>row(day(change.at),(change.scope==='screen'?'仅投屏':scopes[change.scope])+' · '+(change.expiry||'未设置到期日'))).join('')+'</details>':''))
}
handlers.archive=p=>send('archive',K.kb.parse(p),'','入库与授权设置已保存')
handlers.newShelfDialog=()=>show('自定义知识库',form('newShelf',input('name','知识库名称','','text',50),'创建'))
handlers.sourceDialog=()=>show('持续关注的来源',form('followSource',input('name','来源名称','','text',100)+input('address','来源说明或网址','','text',290)+sub('保存关注清单，可从列表手动收集。不会自动抓取或向站外发送资料。'),'加入关注'))
handlers.batchDialog=()=>show('批量整理',form('batchArchive',K.view.resources.filter(q=>q.status==='inbox').map(a=>check('pick_'+a.id,a.title)).join('')+
 select('shelf','归入知识库',K.view.shelves)+input('tags','统一标签','','text',260,false)+sub('批量操作默认私有。开放范围在每一份原件上分别确认。'),'核对并入库'))
handlers.extract=({id})=>{
 const a=K.view.resources.find(x=>x.id===id)
 show('引用资源片段',row(a.title,a.source)+para(a.content)+form('clip',
 grid(input('first','起始字符（从 1 开始）',1,'number'),input('end','结束字符（含）',a.content.length,'number'))+
 select('kind','使用方式',['引用片段','保存摘录','改编片段'])+
 area('body','改编时填写新版文字','',3500,false)+sub('片段跟随原件授权。只引用片段时，原件其他内容不会发送给学生。'),'添加至当前课次',{id}))
}
handlers.clip=p=>send('clip',{...p,start:Number(p.first)-1})
handlers.findResources=(p)=>{
 const rows=Array.from(document.querySelectorAll('.libFile'))
 const filter=p.term.trim().toLowerCase()
 for(const node of rows)node.hidden=!(node.textContent.toLowerCase().includes(filter)&&(!p.shelf||node.dataset.shelf===p.shelf))
 note('找到 '+rows.filter(node=>!node.hidden).length+' 份资源')
}
pages.materials=v=>{
 const inbox=v.resources.filter(q=>q.status==='inbox')
 return h('资料库','先收集，再整理和确认。授权撤回后停止学生访问。',go('资源中心','resource','text','box')+go('课程知识库','knowledge','soft','library')+(K.studio?btn('本机文件','wFileAdd',{},'primary','clip'):'')+btn('新增资料','collect',{},'soft','plus')+go('去收集','brain','primary','mbBrain'))+
 duo(card('统一收件箱',inbox.map(a=>row(a.title,a.source,btn('整理','organize',{id:a.id},'soft'))).join('')||blank('收件箱为空','可以先保存一条素材和它的来源。',go('去弥帧大脑','brain')),(inbox.length?btn('批量整理','batchDialog',{},'soft'):'')+tag(inbox.length+' 项'))+
 card('个人收集',sub('在弥帧大脑里记录灵感、关注来源、保存文件或录音拍页。'),go('弥帧大脑','brain','soft','mbBrain')),
 card('我的知识库',btn('新增知识库','newShelfDialog',{},'soft','plus')+form('findResources',select('shelf','知识库',[['','全部知识库'],...v.shelves])+input('term','查找标题、正文、来源和标签','','text',180,false),'筛选')+v.resources.filter(a=>a.status==='ready').map(a=>{
  const valid=M.active(a,now()),linked=v.draft.resourceIds.includes(a.id)
  return '<article class="libFile" data-shelf="'+esc(a.shelf||'个人知识库')+'"><header><h3>'+esc(a.title)+'</h3>'+tag(!valid?'授权失效':(a.displayClass?'仅 '+(v.classes.find(k=>k.id===a.displayClass)?.name||'该班')+' 投屏':a.classId?((v.classes.find(k=>k.id===a.classId)?.name||'')+' · '+(a.scope==='people'?'指定学生':'全班')):scopes[a.scope]||(a.study?'可供学生自学':'仅供教师')),valid?'green':'amber')+'</header>'+sub((a.shelf||'个人知识库')+' · '+(a.tags||[]).join('、'))+para(a.content)+sub(a.source+' · '+(a.expiry||'未设到期日'))+sub(a.agent&&K.agent?'已在 '+K.agent.citations(a).length+' 个教学环节引用 · 仅教师':'在 '+v.releases.filter(r=>r.body.resourceIds.includes(a.id)||r.body.clips?.some(q=>q.sourceId===a.id)).length+' 个课次版本引用')+
  (valid&&a.asset&&K.studio?btn('查看文件','wFileRead',{id:a.id},'text','eye'):'')+(valid&&K.studio&&!a.agent?btn('加入备课环节','wSelectFile',{id:a.id},'soft','plus')+K.studio.references(v,a):'')+
  (a.agent&&K.agent?(valid?btn('查看原件与出处','agRead',{id:a.id})+btn('引用到备课','agPlace',{id:a.id},'soft'):''):
   (valid&&!K.studio?btn('选择片段','extract',{id:a.id}):'')+(linked||valid&&!K.studio?btn(linked?'断开草稿引用':'引用到草稿','link',{id:a.id},'soft'):''))+(!a.revoked?btn('授权','organize',{id:a.id})+btn('撤回','revokeResource',{id:a.id,confirmText:a.agent?'撤回后备课环节将无法再打开这份原件，确认继续？':'撤回会停止已发布版本的学生访问，确认继续？'},'danger text'):'')+'</article>'
 }).join('')||sub('确认后可引用到备课。'))+card('草稿中的片段',(v.draft.clips||[]).map(q=>{const f=v.resources.find(a=>a.id===q.sourceId);return row(f.title+' · '+q.kind,M.active(f,now())?q.body||f.content.slice(q.start,q.end):'授权失效，请移除引用。',btn('移除','unlinkClip',{id:q.id},'text'))}).join('')||sub('从入库资料中选择片段。'))+card('师生共建',go('审核学生投稿','share')))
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
pages.library=v=>h('个人知识库','原始笔记默认私有。投稿只发送已确认的版本。',go('弥帧大脑','brain','soft','mbBrain')+btn('新建笔记','writeNote',{},'primary','plus'))+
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
K.admin=v=>h('教务管理','按班查看教学运行与获授权的学生名单。')+K.registryHome(v)+duo(K.operatingReport(v),
 card('教学运行偏好',form('inspectSettings',input('team','教学团队名称',v.settings.team)+select('focus','专注模式',['提醒','自由'],v.settings.focus)+input('budget','AI 演示额度（0 至 10000）',v.settings.budget,'number')+sub('仅保存演示设置，不接管个人设备，不产生费用。'),'预览变更'))+K.adminHistory(v))
handlers.portfolio=async({course,classId,roomId})=>{if(discard()){Object.assign(ctx,{course,classId,roomId});await jump('profile',true)}}
pages.profile=v=>h('我的',who(v.user)+' · '+(K.shared?'本机服务':'浏览器本地保存'),btn('切换身份','switch',{},'primary','person'))+
 duo(card('常用入口',student()?row('个人自学','查看个人计划',go('打开','learn'))+row('私人笔记','管理自己的资料和授权',go('打开','library')):teacher()?row('备课工作台','编辑课次草稿',go('进入','prep'))+row('课后复盘','查看课堂与批改',go('查看','grade')):go('教学运行','home'))+
 card('使用帮助',go('使用说明','guide')+(K.portable?'':link('原教师工作台','../../prototype/'))),
 student()?card('本次学习档案',v.work?row('首次尝试',v.work.first||'暂无记录')+row('辅导后回应',v.work.observation||'暂无回应',tag(v.work.hints+' 次提示'))+row('独立作答',v.work.verification?.text||'待验证')+row('教师确认',v.work.assessment?.note||'等待教师确认',tag(v.work.assessment?.status||'待评价'))+go('作业成绩','work')+go('个人计划','learn'):sub('选择已参加的课堂查看。'))+card('跨课成长记录',v.personal.portfolio.slice().reverse().map(a=>row(a.courseName+' · '+a.lesson,a.className+' · '+a.attempts+' 次回应 · '+a.versions.length+' 版作品 · '+(a.assessment?.status||'未评价'),btn('查看该次','portfolio',{course:a.course,classId:a.classId,roomId:a.roomId},'soft'))).join('')||sub('个人练习不会写入正式课程成绩。')):card('使用范围',sub('虚构班级与样例身份，仅限本机试用。请勿录入真实学生信息、内部教材和个人凭证。')))
pages.guide=()=>h('使用说明','AI微短剧创作 · 微专业')+duo(card('完成一节示例课',
 row('01　以王老师进入','选择《微电影编导》和 2401 班。备课页可编辑课次和小组提交方式，先保存草稿。')+
 row('02　看预览再发布','在预览中查看学生端和公共大屏，确认发布后点击开始授课。')+
 row('03　打开其他身份','点姓名选择李晨、林夏和课堂大屏。各窗口需选择同一门课和教学班。')+
 row('04　练习与验证','教师开放实践任务。学生加入小组，保存作品并按规则提交。个人先做独立总结，再完成验证。')+
 row('05　批改与复盘','教师在评价与复盘中确认能力、批注与返修。学生在作业页查看反馈。')),
 (K.portable?card('单文件试用',sub('通过姓名按钮切换身份。若浏览器限制本地文件共享，请在同一窗口内切换。')+btn('选择身份','switch')):card('已有样例',link('原教师三栏工作台','../../prototype/')+link('学生练习','../student/')+link('课堂分镜演示','../../docs/ui/lesson-043/#demo')+link('多端原型图册','../../docs/ui/lesson-043/review-043.pdf')))+
 card('使用边界',para('本机模式仅在同一浏览器、同一地址下共享数据。请使用示例内容。浏览器清理站点数据会删除本地记录。')+sub('课堂助手使用规则和模板。身份切换、主控设备和正式权限均为演示。不同示例入口的记录各自独立。')))
})(globalThis.Kickoff)
