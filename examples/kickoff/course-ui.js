'use strict'
;(function(K){
const {M,$,input,area,esc,grid,form,btn,go,select,tag,sub,para,card,row,day,show,handlers,after,enhance,jump,note,send,who}=K
const {head,panels,side,footer,named,tool}=K.desktop
const desktop=()=>K.desktop.enabled(K.user)
const steps=[['newCourse','新建课程','plus'],['structure','课程标准','book'],['classes','教学班','group']]
const navButton=(id,label,symbol,active)=>named(label,'go',{page:id},'cp-tab',symbol).replace('<button ','<button '+(active?'aria-current="page" ':''))
function tabs(page){
 const classes=navButton('classes','教学班','group',page==='classes')
 const mode=(whole,label,icon)=>named(label,'cpView',{whole},'cp-tab',icon)
  .replace('<button ','<button data-standard-view="'+(whole?'full':'part')+'" '+(K.editor.whole()===whole?'aria-current="page" ':''))
 const content=page==='structure'?mode(false,'分节编辑','book')+mode(true,'完整课程标准','caPaper')+classes:
  page==='prep'?navButton('structure','课程标准','book',false)+navButton('design','课程设计','layers',false)+navButton('prep','课次备课','edit',true)+classes:
  steps.map(([id,label,icon])=>navButton(id,label,icon,id===page||page==='course'&&id==='newCourse')).join('')
 return '<nav class="cp-tabs" aria-label="课程工作区">'+content+'</nav>'
}
const mobileNav=page=>desktop()?'':tabs(page)
const links=page=>[['course','课程基本信息','note'],['structure','标准正文','book'],['prep','备课与发布','edit'],['classes','教学班管理','group']].map(([id,label,icon])=>navButton(id,label,icon,id===page)).join('')
function render(page,center,panel,tools,status){
 const assistant=page==='classes'?'':K.authorChat.shell(page)
 if(!desktop())return mobileNav(page)+'<div class="cp-mobile">'+center+'</div>'+assistant
 return {tabs:tabs(page),center,panel,tools,status:'　·　'+status,assist:assistant}
}
let copyFrom=''
function create(v){
 const source=v.catalog.find(q=>q.id===copyFrom)
 const base=source?{}:{major:'AI微短剧创作',type:'微专业',hours:64}
 const selectSource=select('copyFrom','创建方式',[['@vocational','高职参考稿 · 11 节'],['','空白结构 · 11 节'],...v.catalog.map(c=>[c.id,'复制结构与备课 · '+c.name])],source?.id||'@vocational')
 const fields=input('name','课程名称').replace('type="text"','type="text" placeholder="例如：AI 微短剧创作实训"')+
  '<div class="grid">'+input('major','所属专业',base.major||'','text',90,false)+input('type','专业类型',base.type||'','text',90,false)+'</div>'+
  '<div class="dc-three cp-create-options">'+selectSource+input('hours','总学时',base.hours||'','number',4,false)+input('credits','学分','','number',7,false).replace('type="number"','type="number" min="0" step="any" placeholder="选填"')+'</div>'+
  area('intro','课程简介与主要内容','',1600,false,4).replace('rows="4"','rows="4" placeholder="这门课面向谁？学生将完成哪些项目、作品或训练？"')+
  K.standardFields.goalForm('课程目标（选填）','',true)+
  '<div class="cp-tip">'+ic('ai')+'高职参考稿依据示例岗位预填，保留你写的目标。也可以从空白结构开始。</div>'
 const center=head('新建课程','先填写课程基本信息，发布时再确定教学班。','')+
  form('create',fields+'<div class="actions ag-create">'+named('创建并设计图谱','agCreate',{},'soft','atlasNet')+K.submit('创建并进入课程标准','book')+'</div>','',{},'dc-form cp-create')
 const existing=v.catalog.map(c=>'<div class="cp-course-item">'+ic('book')+'<div><strong>'+esc(c.name)+'</strong>'+sub(c.major||'专业待填写')+
  '<div class="actions">'+btn('打开标准','cpOpen',{id:c.id,page:'structure'},'text')+btn('复制建课','newCourse',{copyFrom:c.id},'text')+'</div></div></div>').join('')
 const panel=panels(['已有课程','复制范围'])+side('<h2>我的课程 <small>'+v.catalog.length+' 门</small></h2>'+existing)+
  side('<h2>从已有课程开始</h2>'+para('仅复制课程基本信息、标准中的教学模块和备课内容。')+sub('教学班、学生档案、资源授权与教师私密备注不随课程复制。默认 11 节，可改名、增删和调序。岗位分析和四类目标都可以由教师修改。'))
 return render('newCourse',center,panel,named('创建课程','dcSave',{},'primary','plus'),'创建课程不会自动发布')
}
function info(v){
 const d=v.draft
 const editor=form('draft',input('name','课程名称',d.name)+grid(input('major','所属专业',d.major),input('type','专业类型',d.type))+
  input('hours','课程学时',d.hours,'number')+K.standardFields.goalForm('课程目标 · 与标准同步',d.goal)+K.courseFields.details(d),'保存课程',{},'dc-form')
 const panel=panels(['课程概览'])+side('<h2>'+esc(d.name)+'</h2>'+row('所属专业',d.major)+row('专业类型',d.type)+row('课程学时',d.hours+' 学时')+row('课程标准',d.standard.length+' 节 · '+M.modulesOf(d).length+' 个教学模块'))+footer(go('编制课程标准','structure','primary','book'))
 return render('course',head('课程基本信息',d.name,named('查看标准','go',{page:'structure'},'','book'))+editor,panel,named('保存课程','dcSave',{},'primary','save2'),'修改仅影响课程草稿')
}
function classFields(v){
 return input('name','班级名称','','text',45)+input('term','学期','秋季','text',45)+input('hours','本班学时',v.draft.hours,'number')+
  grid(input('weeks','教学周数','','number',3,false),input('perWeek','每周学时','','number',3,false))
}
function classes(v){
 const cl=v.klass
 const create=named('新增教学班','newClass',{},'primary','plus')
 const groups=v.classes.map(q=>'<button class="cp-group" type="button" aria-pressed="'+(q.id===v.classId)+'" data-a="cpGroup" data-p="'+esc(JSON.stringify({id:q.id}))+'">'+ic('group')+'<span><b>'+esc(q.name)+'</b><small>'+esc(q.term)+' · '+q.members.length+' 人</small></span>'+ic('right')+'</button>').join('')
 const list=groups||sub('还没有教学班。可先完成备课，发布时创建默认空班。')
 const panel=panels(['本课教学班','发布记录'])+
  side('<h2>教学班 <small>'+v.classes.length+' 个</small></h2>'+list)+side(K.release.history(v))+
  footer(named('追加发布班级','releaseHistory',{},'','send'))
 const heading=head(cl?.name||'教学班',v.draft.name+'　/　'+(cl?cl.term+'　·　'+cl.hours+' 学时':'暂未开班'),cl?btn('入班链接','invitation',{},'','link'):'')
 const roster=cl&&v.registry&&K.roster?K.roster.tools(v):cl?M.students.map(id=>{
  const inClass=cl.members.includes(id),applied=cl.requests.includes(id)
  return '<div class="cp-person"><i>'+esc(who(id).slice(0,1))+'</i><b>'+esc(who(id))+'</b>'+tag(inClass?'已入班':applied?'待审核':'未加入',inClass?'green':'')+
   '<div class="actions">'+(!inClass?btn(applied?'通过':'直接加入','admit',{id},'soft')+(applied?btn('拒绝','reason',{id},'text danger'):''):'')+'</div></div>'
 }).join(''):''
 const content=cl?'<div class="cp-class-meta">'+[['已入班',cl.members.length+' 人'],['待审核',cl.requests.length+' 人'],['执行标准',K.editionLabel(v,cl)]].map(([title,value])=>'<div><small>'+title+'</small><b>'+esc(value)+'</b></div>').join('')+'</div>'+
  (v.registry&&K.roster?roster:'<div class="dc-between"><h2>学生名单</h2><small>仅使用虚构学生</small></div><div class="dc-table">'+roster+'</div>')+
  '<h3>入班设置</h3>'+form('joinPolicy',select('join','新申请的处理方式',[['request','教师审核'],['auto','自动入班']],cl.join),'保存入班方式',{},'cp-join')+
  '<div class="cp-tip">'+ic('info')+'加入已有发布的班级后，学生可以查看该班已发布的内容。</div>':
  K.blank('这门课程还没有教学班','可以先编制标准和备课。发布时可使用空的默认教学班。',create+go('课程标准','structure'))
 const center=(desktop()?'':(cl?create:'')+list)+heading+content+'<div class="cp-actions">'+btn('管理已发布课次','releaseHistory',{},'','time')+go('备课与发布','prep','','edit')+'</div>'
 return render('classes',center,panel,create,'本页管理名单，发布时再选班')
}
handlers.newCourse=({copyFrom:id=''}={})=>{
 if(!K.discard())return
 K.authorChat.resetNew();copyFrom=id;return jump('newCourse',true)
}
handlers.agCreate=()=>{
 const f=$('main form[data-action=create]')
 if(!f.reportValidity())return
 return handlers.create({...Object.fromEntries(new FormData(f)),openGraph:true})
}
handlers.create=p=>{
 if(p.copyFrom==='@vocational'){p.copyFrom='';p.vocational=true}
 if(p.copyFrom)for(const key of ['credits','intro'])if(!p[key])delete p[key]
 return send('create',p,p.openGraph?'graph':'structure','已建课，尚未发布')
}
after.create=(_,p)=>{copyFrom='';if(p.openGraph){K.authorChat.resetNew();return}K.authorChat.created();if(p.vocational)K.editor.welcome();else K.editor.offer(true)}
handlers.newClass=()=>show('新增教学班',form('class',classFields(K.view),'创建教学班',{to:'classes'}))
handlers.cpOpen=({id,page})=>{
 if(!K.discard())return
 if(id!==K.ctx.course)Object.assign(K.ctx,{course:id,classId:'',roomId:''})
 return jump(page,true)
}
handlers.cpGroup=({id})=>{
 if(!K.discard())return
 Object.assign(K.ctx,{classId:id,roomId:''});return jump('classes',true)
}
handlers.useModule=({index})=>{
 const f=$('main .draft'),m=M.modulesOf(K.view.draft)[index];if(!m||!f)return
 const el=f.elements.lessonModule
 el.value=m.id;el.dispatchEvent(new Event('input',{bubbles:true}));el.focus()
 note('本课次已选择「'+m.title+'」，保存草稿后生效。')
}
enhance.newCourse=()=>{
 const f=$('main [data-action=create]')
 if(!f)return
 const choices=f.elements.copyFrom
 choices.onchange=()=>{
  const blank=!choices.value||choices.value==='@vocational'
  for(const [key,value] of [['major','AI微短剧创作'],['type','微专业'],['hours','64']]){
   const el=f.elements[key]
   if(!el.value||el.value===value){el.value=blank?value:'';el.dispatchEvent(new Event('input',{bubbles:true}))}
   el.placeholder=blank?'选填':'沿用原课程'
  }
 }
}
K.courseUI={create,info,classes,tabs,mobileNav,links,classFields,render}
})(globalThis.Kickoff)
