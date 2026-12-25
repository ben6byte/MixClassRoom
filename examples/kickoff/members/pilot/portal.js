'use strict'
;(function(K){
 const {M,handlers:H,pages,btn,go,link,sub,esc,tag,row,para,card,show,h,routeURL,ctx,who,$}=K
 Object.assign(paths,{mpCopy:'M8 8h12v13H8z M15 5V3H3v13h2'})
 const until=Number(document.querySelector('meta[name="trial-until"]').content)
 const date=new Date(until).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
 let ended=false
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('mix-private-access'):null
 function leave(){
  if(ended)return
  ended=true
  try{for(const key of Object.keys(sessionStorage))if(key.startsWith('["mix.pending.')||key.startsWith('mix.form.'))sessionStorage.removeItem(key)}catch{}
  K.dispose?.()
  if($('#modal')?.open)$('#modal').close()
  document.body.replaceChildren()
  location.replace('/')
 }
 channel?.addEventListener('message',e=>{if(e.data==='exit')leave()})
 window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
 async function request(name,body){
  const r=await fetch('/access/'+name,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'})
  const x=await r.json()
  if(r.status===401)return leave()
  if(!r.ok)throw Error(x.error||'暂时无法完成操作。')
  return x
 }
 const isTeacher=()=>K.user==='teacher'
 const help=()=>show('我的联测账号',
  row(who(K.user),isTeacher()?'任课教师':K.user==='admin'?'教务测试':'学生',tag('已登录','green'))+
  (isTeacher()?row('学生邀请码','按人发放、重置或停用。',btn('管理邀请码','trialAccounts',{},'primary'))+
    row('课堂大屏','仅展示公开画面。',link('打开大屏',routeURL('screen','screen',true))):'')+
  sub('本轮试用至 '+date+'（北京时间）。同一浏览器的窗口共用登录状态。切换身份前，请先保存并退出。')+
  '<div class="actions">'+go('使用说明','guide','soft')+btn('退出登录','trialLogout',{},'soft','person')+'</div>')
 H.as=H.switch=help
 H.trialLogout=async()=>{
  if(!K.discard())return
  if(!confirm('退出这台设备当前浏览器中的试用账号？'))return
  const r=await request('logout',{})
  if(r?.ok){channel?.postMessage('exit');leave()}
 }
 H.trialAccounts=async()=>{
  if(!isTeacher())return
  const res=await request('students',{action:'list'})
  if(!res||!isTeacher())return
  const members=K.view.klass?.members||[]
  const lines=res.accounts.map(({actor,generation,active})=>{
   const status=active?'已启用':generation?'已停用':'未发放'
   const info=(members.includes(actor)?'已在当前班':'尚未加入当前班')+' · '+status
   return row(who(actor),info,btn(active?'重置':'生成','trialChange',{actor,generation,action:'issue',active},'soft')+(active?btn('停用','trialChange',{actor,generation,action:'revoke',active},'text'):''))
  }).join('')
  show('学生邀请码',para('每人使用一个账号。未入班的学生登录后，在「查看课程」申请加入当前教学班。')+
    sub('仅在生成时显示新码。重置或停用会让该账号旧码和登录会话失效。账号的学习记录仍保留，请勿将旧账号交给另一人。')+
    '<div class="mp-seats">'+lines+'</div>'+sub('邀请码和会话最晚有效至 '+date+'（北京时间）。'))
 }
 H.trialChange=async({actor,generation,action,active},el)=>{
  const issue=action==='issue'
  if(!isTeacher()||el.disabled)return
  const msg=(issue?active?'重置':'生成':'停用')+'「'+who(actor)+'」的邀请码？'
  if(!confirm(msg+(active?'原码和已有登录将同时失效。':'')))return
  el.disabled=true
  try{
   const r=await request('students',{actor,generation,action,confirm:true})
   if(!r)return
   if(!issue){await H.trialAccounts();K.note('已停用');return}
   show(who(actor)+' · 新邀请码',para('现在复制，单独交给对应测试者。关闭后无法再查看原码。')+
    '<label><span>专属邀请码</span><input class="mp-code" readonly value="'+esc(r.code)+'"></label>'+
    '<div class="actions">'+btn('复制网址和邀请码','trialCopy',{},'primary','mpCopy')+btn('返回账号列表','trialAccounts',{},'soft')+'</div>'+
    sub('请保存好邀请码。不要放到网址、公开群聊或截图反馈中。'))
   $('.mp-code').onclick=e=>e.target.select()
  }finally{el.disabled=false}
 }
 H.trialCopy=async()=>{
  const el=$('.mp-code')
  if(!el)return
  try{await navigator.clipboard.writeText('弥帧上课\n'+location.origin+'/\n专属邀请码 '+el.value);K.note('网址和邀请码已复制')}
  catch{el.select();K.note('请手动复制选中的邀请码')}
 }
 H.invitation=()=>show('学生入班',para('请先给学生单独发放专属邀请码。学生登录后，选择课程与教学班，再申请加入。')+
    row('选课码',ctx.course+'-'+ctx.classId)+btn('管理邀请码','trialAccounts',{},'primary'))
 pages.guide=()=>h('联测说明','仅使用虚构的师生资料和测试作品。')+
  card('两台设备共同测试',row('登录','教师和学生使用不同的专属邀请码，选《微电影编导》和 2401 班。',btn('我的账号','switch'))+
   row('开课前','教师编辑、预览并发放问卷。学生从学习首页填写，教师查看回收。',go('学情调研','inquiry'))+
   row('发布课次','教师保存备课、核对目标班级和学生画面后确认发布。已入班学生从「查看课程」收课。',go('查看课程','course'))+
   row('开始课堂','教师开始授课后，学生进入课堂、提交观察，教师在控制台查看。'))+
  card('隐私与同步',para('同一位用户可以在多台设备登录。不同用户请使用各自设备或独立浏览器。前台约 1.5 秒核对一次更新，编辑时注意核对新版。')+
   sub('采集的音视频保存在本机。试用空间在 '+date+'（北京时间）到期。点姓名可以退出登录。'))
 const profile=pages.profile
 pages.profile=v=>profile(v).replace(link('原教师工作台','../../prototype/'),'')+card('联测账号',row(who(K.user),'请勿分享私人邀请码。',btn('账号与退出','switch')))
})(globalThis.Kickoff)
