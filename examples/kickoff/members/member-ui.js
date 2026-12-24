'use strict'
// Loaded only by the private bundle. The Worker enforces all role checks.
;(function(K){
 const {M,handlers,pages,routeURL,ctx,link,show,row,sub,h,card,go,tag,para,btn}=K
 const local=!!document.querySelector('meta[name="trial-local"]')
 const roles=document.querySelector('meta[name="member-roles"]').content.split(',')
 const solo=roles.includes('teacher')&&roles.includes('li')
 const roleName=id=>id==='teacher'?'教师':id==='screen'?'匿名大屏':'学生'
 document.querySelector('.skip')?.addEventListener('click',e=>{
  e.preventDefault();document.querySelector('main')?.focus()
 })
 handlers.switch=()=>show(local?'本机演练 · 当前窗口':solo?'个人演练 · 打开其他窗口':'仓库成员 · 当前权限',
   sub(local?'每个端口对应一个演练身份。请从终端给出的地址另开窗口。':solo?'每个窗口使用不同的虚构身份。请在两个窗口选择相同课程和班级。':'角色由组织者分配。其他成员登录后会进入各自的身份。')+
   roles.map(id=>row(M.actors[id],roleName(id),id===K.user?tag('当前身份','green'):
      link('打开新窗口',routeURL(id,id==='screen'?'screen':id==='teacher'?'home':'course',id==='screen')))).join('')+
   sub('数据仅用于本轮联测。请勿输入真实师生信息、个人凭证或内部教材。'))
 handlers.as=handlers.switch
 handlers.invitation=()=>{
  if(local)return show('本机入班演练',sub('在陈佳的待入班窗口，进入课程大厅，输入下方选课码申请。')+row('选课码',ctx.course+'-'+ctx.classId))
  const url=new URL('/',location.origin)
  url.searchParams.set('course',ctx.course);url.searchParams.set('classId',ctx.classId)
  if(solo)url.searchParams.set('as','guest')
  url.hash='course'
  show('教学班入口',sub(solo?'用陈佳的虚构身份演练入班申请。多人联测另用独立数据。':'仅已获准的仓库成员可以打开。网址不能授予试用权限。')+
    row('选课码',ctx.course+'-'+ctx.classId)+row('教学班网址',url.href,link('打开',url.href)))
 }
 pages.guide=()=>h('师生联测',local?'本机演练 · 关闭服务后结束':solo?'仅本人 · 多窗口演练':'仅限受邀仓库成员')+
   card('共用一个虚构教学班',
     row('1　准备','选择《微电影编导》和 2401 班。'+(local?'请从终端给出的地址分别进入教师和学生窗口。':solo?'点右上角姓名另开李晨的窗口，保留两个窗口。':'教师和学生分别用获邀的登录账号进入。'),btn('我的权限','switch'))+
     row('2　教师发布','备课后保存草稿。预览学生画面，再确认发布。草稿不会自动发给学生。')+
     row('3　学生接收','停留在课程页查看最新发布。前台约每 1.5 秒核对一次，恢复网络后自动核对。',go('打开课程','course'))+
     row('4　进入课堂','教师点击开始授课。学生进入同一课堂提交观察，教师在课堂控制台核对。'))+
   card('试用边界',para('仅用于虚构班级。'+(local?'关闭本机服务后，本轮课堂记录清空。':'课堂文字保存到私密联测站。')+'采集的本机音视频不随教学记录自动上传。')+
     sub('个人演练和多人联测分开保存。切换到后台或未保存时，界面可能延后载入新记录。'))
 const home=K.learnerHome
 K.learnerHome=v=>{
  const latest=v.latest,current=v.version
  const recent=latest&&current?.id!==latest.id?row('已发布 V'+latest.n,latest.lesson,go('查看新课次','course','primary')):''
  return recent+home(v)
 }
 const profile=pages.profile
 pages.profile=v=>profile(v).replace(link('原教师工作台','../../prototype/'),'')
})(globalThis.Kickoff)
