'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const modes=['项目任务式','能力导向','工作过程式','章节式','主题式','案例式','情境式','混合式']
const mod=(label,value,action)=>'<div class="metric"><span>'+esc(label)+'</span><b>'+esc(value)+'</b>'+action+'</div>'
function greeting(v){
 const d=v.draft,live=v.room?.active,release=latest(v)
 return h('教学工作台',d.major+' · '+d.type,btn('自定义','customHome',{},'','grid')+btn('新建课程','newCourse',{},'primary','plus'))+
 '<section class="hero"><div><div class="overline">'+tag(live?'正在授课':release?'已发布 V'+release.n:'备课中')+esc(v.klass?.name||'暂无教学班')+'</div><h2>'+esc(d.name)+'</h2><p>'+esc(live?v.version.body.lesson:d.lesson)+'</p><div class="actions">'+go(live?'返回课堂':'继续备课',live?'live':'prep','bright',live?'play':'edit')+(live?link('打开大屏',routeURL('screen','screen',true),'screen'):go('课程结构','course','ghost','library'))+'</div></div><div class="poster">'+film()+'</div></section>'
}
function latest(v){return v.releases.filter(r=>r.classId===v.classId).at(-1)}
function launch(v){
 const r=v.room,d=v.draft,release=latest(v),w=Object.values(r?.work||{})
 const waiting=v.posts.filter(q=>q.status==='pending').length
 return greeting(v)+K.toolsHome(v,'<div class="metrics">'+mod('本班学生',v.klass?.members.length||0,go('班级管理','course','text'))+
 mod('待批作品',w.filter(a=>a.versions.length&&!a.versions.at(-1).feedback).length,go('去批改','grade','text'))+
 mod('课堂求助',r?.questions.filter(q=>!q.done).length||0,go('查看课堂','live','text'))+mod('待审投稿',waiting,go('共建审核','share','text'))+'</div>',
 card('这节课的进度',
 row('课程与教学班',v.klass?d.name+' · '+v.klass.name:'创建教学班后才能发布',go('管理','course'),'library')+
 row('本次备课',d.prompt||'先填写一个观察问题',go('编辑','prep'),'edit')+
 row('课次发布',release?'最近一次发布于 '+day(release.time):'学生只会看到发布的内容',btn('预览发布','preview',{},'soft'),'send')+
 row('开始授课',r?.active?'当前主控 · '+r.control:release?'可从任一已发布版本开启':'发布后进入课堂',go(r?.active?'继续':'进入','live','primary'),'play')),
 card('教学工具',row('收件箱',v.resources.filter(q=>q.status==='inbox').length+' 份资料等你整理',go('打开','resource'),'box')+
 row('录音与拍页','按时间对齐幻灯片与录音',go('采集','capture'),'camera')+
 row('多端演练','切换身份或打开独立窗口',btn('选择','switch',{},'soft'),'screen')+
 row('初次使用','按步骤完成一次课',go('查看','guide'),'note')))
}
pages.home=v=>teacher()?launch(v):student()?K.learnerHome(v):K.admin(v)
const details=(d,showCredits=true)=>{
 const q=d.info||{}
 const field=(key,label,type='text')=>input(key,label,q[key]??'',type,100,false).replace('type="number"','type="number" step="any" min="0"')
 return '<details><summary>更多课程信息</summary>'+
  grid(field('nature','课程性质'),field('category','课程类型'))+
  grid(field('code','课程代码'),field('level','教育层次'))+
  grid(showCredits?field('credits','学分','number'):'',field('lecture','理论学时','number'),field('practice','实践学时','number'))+
  grid(field('previous','先修课程'),field('next','后续课程'))+area('intro','课程简介',q.intro||'',1600,false)+'</details>'+
  (q.lecture&&q.practice&&Number(q.lecture)+Number(q.practice)!==Number(d.hours)?para('理论和实践学时之和与本体课总学时不同，建议核对。','warn'):'')
}
const classCard=(v,cl)=>card('教学班',cl?row(cl.name,cl.term+' · '+cl.hours+' 学时 · '+cl.members.length+' 人'+(cl.weeks?' · '+cl.weeks+' 周':'')+(cl.perWeek?' · 每周 '+cl.perWeek+' 学时':'')+' · '+K.editionLabel(v,cl),tag('当前班','green'))+M.students.map(id=>row(who(id),cl.members.includes(id)?'已入班':cl.requests.includes(id)?'申请待审核':'未加入',cl.members.includes(id)?'':btn(cl.requests.includes(id)?'通过':'直接加入','admit',{id},'soft')+(cl.requests.includes(id)?btn('拒绝','reason',{id}):''))).join('')+K.policies(v):sub('先创建一个教学班，再选择学生。'),btn('新增班','newClass',{},'soft','plus'))
pages.course=v=>{
 if(student())return K.learnerCourse(v)
 const d=v.draft,cl=v.klass
 if(K.desktop?.enabled(v.user))return K.desktop.course(v,details(d,false),classCard(v,cl),modes)
 return h('课程与结构','修改保存在本体课草稿。已发布课次保持原样。',btn('新建课程','newCourse',{},'primary','plus'))+
 duo(card('本体课',form('draft',input('name','课程名称',d.name)+grid(input('major','专业',d.major),input('type','类型',d.type))+input('hours','课程学时',d.hours,'number')+
 area('goal','课程目标',d.goal,1600,false)+sub('这里与课程标准的目标章共用同一份内容。')+details(d),'保存课程'),tag('草稿'))+
 card('课程标准',sub('首次创建含 11 章，可增删、调序及修改正文。变更目标章时会同步课程目标。')+'<div class="chips">'+d.standard.map((a,i)=>tag((i+1)+' '+a.label,a.objective?'green':'')).join('')+'</div>'+'<div class="actions">'+btn('编辑标准','standardEditor',{},'soft','edit')+btn('融合编制','standardLab',{},'','layers')+btn('版本与执行班','standardVersions')+btn('预览与导出','exportStandard')+'</div>'+K.standardCheck(v),tag(d.standard.length+' 章')),
 classCard(v,cl)+
 card('教学模块',d.modules.map((m,i)=>row((i+1)+'. '+m.title,m.mode,(i?btn('上移','moduleMove',{index:i,to:-1},'text'):'')+(i+1<d.modules.length?btn('下移','moduleMove',{index:i,to:1},'text'):'')+btn('删除','moduleMove',{index:i,to:'remove',confirmText:'从草稿中移除此模块？'},'text danger'))).join('')+
 form('module',input('title','模块名称','', 'text',80)+select('mode','本模块采用',modes),'添加模块'),tag('独立组织')))+
 card('备课与发布',sub('本体课的内容在发布时固化为指定教学班的课次版本。')+go('打开备课工作台','prep','primary','edit'))
}
handlers.newCourse=({copyFrom=''}={})=>show('新建本体课',form('create',input('name','课程名称')+select('copyFrom','起点',[['','空白课程 · 默认 11 章'],...K.view.catalog.map(v=>[v.id,'复制结构与备课 · '+v.name])],copyFrom)+K.courseSeed()+sub('默认专业为 AI微短剧创作。复制时不带入教学班、学生记录、资源和私密备注。'),'创建并编辑',{to:'course'}))
handlers.newClass=()=>show('新增教学班',form('class',input('name','班级名称','','text',45)+input('term','学期','秋季','text',45)+input('hours','本班学时',K.view.draft.hours,'number')+grid(input('weeks','教学周数','','number',3,false),input('perWeek','每周学时','','number',3,false)),'创建教学班',{to:'course'}))
let chapterRows=[]
function standardEditor(pos){
 show('课程标准 · '+chapterRows.length+' 章','<div id="chapters">'+chapterRows.map((q,i)=>'<details '+(pos===i?'open':'')+'><summary>'+esc((i+1)+' · '+q.label)+(q.objective?tag('课程目标','green'):'')+'</summary>'+input('label','章名',q.label,'text',52)+area('body','正文',q.body,1600,false)+
 '<div class="actions">'+(i?btn('上移','chapter',{i,op:-1}):'')+(i+1<chapterRows.length?btn('下移','chapter',{i,op:1}):'')+(q.objective?'':btn('设为目标章','chapter',{i,op:'goal'})+btn('删除','chapter',{i,op:'remove'},'danger'))+'</div></details>').join('')+'</div><div class="actions sticky">'+btn('增加一章','chapter',{op:'add'},'','plus')+btn('保存标准','chapter',{op:'save'},'primary')+'</div>')
 if(pos>=0)$('#chapters details[open]')?.scrollIntoView({block:'nearest'})
}
handlers.standardEditor=({index=-1,append=false,from,dest}={})=>{
 chapterRows=M.copy(K.view.draft.standard)
 if(append){index=chapterRows.length;chapterRows.push({label:'新增章节 '+(index+1),body:'',objective:false})}
 if(chapterRows[from]&&chapterRows[dest]&&from!==dest){
  chapterRows.splice(dest,0,...chapterRows.splice(from,1));index=dest
 }
 standardEditor(index)
}
handlers.chapter=({i,op})=>{
 document.querySelectorAll('#chapters details').forEach((e,j)=>{chapterRows[j].label=e.querySelector('input').value;chapterRows[j].body=e.querySelector('textarea').value})
 if(op==='save')return send('standard',{rows:chapterRows})
 if(op==='add'){i=chapterRows.length;chapterRows.push({label:'新增章节 '+(i+1),body:'',objective:false})}
 else if(op==='remove'){if(!confirm('移除本章及其正文？保存标准后生效。'))return;chapterRows.splice(i,1)}
 else if(op==='goal'){if(!confirm('将本章正文同步为本体课目标？'))return;chapterRows.forEach((q,j)=>q.objective=j===i)}
 else{const [row]=chapterRows.splice(i,1);i+=op;chapterRows.splice(i,0,row)}
 standardEditor(i)
}
const draftForm=d=>form('draft',
 input('lesson','课次名称',d.lesson)+area('goal','目标 · 同步课程标准',d.goal,1600,false,2)+
 area('prompt','观察问题',d.prompt,1600,false,2)+area('task','实践任务 · 开放活动后可见',d.task,1600,false)+
 area('answer','参考答案 · 教师主动开放',d.answer,1600,false,2)+area('memo','教师私密备注',d.memo,1600,false,2)+
 '<details><summary>流程、权限与任务设置</summary>'+select('scenario','课件类型',[['book','示例 · 书店对话'],['custom','自定义 · 文字与揭示点']],d.scenario||'book')+area('markers','可自由揭示的内容 · 每行一项',(d.markers||M.points).join('\n'),650)+area('flow','教学环节 · 每行一项',d.flow.join('\n'),440)+grid(input('minutes','时长（分钟）',d.minutes,'number'),select('helper','AI 辅助上限',[['0','L0 关闭'],['1','L1 观察'],['2','L2 比较'],['3','L3 方法'],['4','L4 讲解'],['5','L5 拓展']],d.helper))+
 select('team','小组提交规则',[['lead','指定成员提交'],['all','全员确认同一版本后由指定人提交']],d.team)+
 select('verify','独立验证时机',[['flex','学生选择当堂或课后'],['now','当堂完成'],['later','课后完成']],d.verify)+'</details>','保存备课草稿',{},'draft')
const prepSources=(v,d)=>para(d.goal||'先设置课程目标。')+go('课程标准','course')+'<hr><h3>资源引用</h3>'+
 (v.resources.filter(f=>f.status==='ready').map(f=>row(f.title,M.active(f,new Date().toISOString())?(f.study?'可用于自学':'仅限教师'):'授权失效',btn(d.resourceIds.includes(f.id)?'移除':'引用','link',{id:f.id},'text'))).join('')||sub('入库后可在此引用。'))+
 go('资源中心','resource')+'<hr><h3>共建备课参考</h3>'+ (v.posts.filter(p=>p.inPrep).map(p=>row(p.title,p.text)).join('')||sub('暂无获授权的投稿。'))
pages.prep=v=>{
 const d=v.draft
 if(K.desktop?.enabled(v.user))return K.desktop.prep(v,draftForm(d),prepSources(v,d))
 return h('备课工作台','草稿更新不会改变正在进行的课堂。',btn('融合备课','fusion',{},'soft','ai')+btn('课次草稿','plans',{},'','layers')+btn('预览发布','preview',{},'primary','send'))+
 '<div class="desk"><section class="pane leftPane"><h2>素材与目标</h2>'+prepSources(v,d)+'</section>'+
 '<div class="grip" tabindex="0" role="separator" aria-label="调整左栏" aria-orientation="vertical"></div>'+
 '<section class="pane middlePane"><h2>课次草稿</h2>'+draftForm(d)+'<div class="assistant">'+form('suggest',input('question','备课助手 · 本机规则示例','','text',180),'生成建议')+'</div></section>'+
 '<div class="grip" tabindex="0" role="separator" aria-label="调整右栏" aria-orientation="vertical"></div>'+
 '<section class="pane rightPane"><header><h2>教学流程</h2>'+btn('紧凑 / 缩略图','compact',{},'text')+'</header>'+d.flow.map((s,i)=>'<div class="thumb">'+(i<2&&d.scenario!=='custom'?film(i===1):'<div class="mini">'+esc(s)+'</div>')+para((i+1)+' · '+s)+'</div>').join('')+'</section></div>'
}
function readPanel(key){try{return localStorage.getItem(key)}catch{return null}}
function rememberPanel(key,value){try{localStorage.setItem(key,value)}catch{/* Keep the current layout in this window. */}}
enhance.prep=()=>{
 const box=$('.desk')
 if(!box)return
 box.classList.toggle('compact',readPanel('mix.compact')==='1')
 document.querySelectorAll('.grip').forEach((g,i)=>{
  const name=i?'--right':'--left'
  const set=width=>{const n=Math.min(33,Math.max(17,width));box.style.setProperty(name,n+'%');g.setAttribute('aria-valuenow',Math.round(n));rememberPanel('mix'+name,n)}
  set(Number(readPanel('mix'+name))||23)
  g.onpointerdown=e=>{g.setPointerCapture(e.pointerId);e.preventDefault()}
  g.onpointermove=e=>{if(g.hasPointerCapture(e.pointerId)){const rect=box.getBoundingClientRect();set((i?rect.right-e.clientX:e.clientX-rect.left)/rect.width*100)}}
  g.onkeydown=e=>{if(['ArrowRight','ArrowLeft'].includes(e.key)){e.preventDefault();set(Number(g.getAttribute('aria-valuenow'))+(i?-1:1)*(e.key==='ArrowRight'?1:-1))}}
 })
}
handlers.compact=()=>rememberPanel('mix.compact',$('.desk').classList.toggle('compact')?'1':'0')
handlers.suggest=p=>{
 const f=$('.draft'),goal=f.elements.goal.value||'本课目标'
 const resources=K.view.resources.filter(a=>K.view.draft.resourceIds.includes(a.id)&&M.active(a,new Date().toISOString()))
 const text='围绕「'+goal+'」，'+(resources.length?'对照教师已授权的参考资料，':'')+'先各自记录一个观察证据，再两人交换分镜。结合「'+p.question+'」标注不同机位的选择理由，最后独立复述。'
 show('备课建议',tag('本地模板 · 未调用模型')+para(text)+btn('填入任务草稿','fillSuggestion',{text},'primary'))
}
handlers.fillSuggestion=({text})=>{const field=$('.draft').elements.task;field.value=text;field.dispatchEvent(new Event('input',{bubbles:true}));$('#modal').close();field.focus()}
handlers.plans=()=>{
 if(!discard())return
 const v=K.view
 show('管理课次草稿',row('当前 · '+v.draft.lesson,'课程目标与标准在所有课次中共用。')+
 form('newLesson',input('title','新课次名称')+check('copy','复制本次任务和流程，不带私密备注'),'新建课次')+
 card('已保存的课次',v.plans.map(p=>row(p.body.lesson,day(p.at),btn('切换','switchLesson',{id:p.id},'soft'))).join('')||sub('新建后会自动保存上一课次。'))+
 card('本体课修改历史',sub('最近 24 次。恢复会替换当前课程结构与课次草稿，已发布版本不变。')+
 [...v.changes].reverse().map((q,offset)=>q.body?row(q.body.lesson,day(q.at)+' · '+q.body.name,btn('比对','draftCompare',{offset},'text')):'').join('')))
}
handlers.draftCompare=({offset})=>{
 const v=K.view,a=v.changes.at(-1-offset)
 const describe=d=>row(d.name,d.lesson+' · '+d.standard.length+' 章 · '+d.modules.length+' 模块')+row('课程目标',d.goal)+row('任务',d.task)+row('私密备注',d.memo)
 show('比对课次草稿',card('现在',describe(v.draft))+card(day(a.at),describe(a.body))+btn('恢复为当前草稿','restoreDraft',{offset,at:a.at,confirmText:'按历史版本恢复本体课与当前课次草稿？'},'primary'))
}
handlers.advanced=()=>{
 const v=K.view
 show('高级发布',row('当前班 · '+v.klass.name,v.draft.lesson+' · '+K.editionLabel(v,v.klass))+sub(K.editionGoal(v,v.klass)||'本班当前执行版缺少目标')+form('publishMany',
 v.classes.filter(q=>q.id!==v.classId).map(q=>check('class_'+q.id,'同时发布到 '+q.name+' · '+q.term+' · '+K.editionLabel(v,q)+' · '+(K.editionGoal(v,q)||'缺少目标'))).join('')+
 input('due','作业提醒截止日（北京时间，可选）','','date',10,false)+sub('截止日用于提醒，允许补交。各班各存一份快照，后续分别开课。'),'确认发布到所选班级'))
}
handlers.publishMany=p=>{
 const targets=[ctx.classId,...K.view.classes.filter(q=>p['class_'+q.id]).map(q=>q.id)]
 return send('publish',{targets,due:p.due,planId:K.view.planId},'live')
}
handlers.preview=()=>{
 if(K.edits.before('publish',{}))return note('请先保存课程或备课草稿，再预览发布。')
 const v=K.view,d=v.draft
 const goal=K.editionGoal(v,v.klass)
 const missing=[['目标',goal],['课次',d.lesson],['观察问题',d.prompt],['任务',d.task],['教学班',v.klass]].filter(x=>!x[1]).map(x=>x[0])
 show('课次发布预览',tag(v.klass?.name||'未建班')+tag('使用已保存的草稿')+row(d.lesson,goal)+sub(K.editionLabel(v,v.klass))+
 card('学生端',para(d.prompt)+sub('教师开放活动后显示')+para(d.task))+
 card('公共大屏',para(d.lesson)+para(d.prompt)+sub('学生姓名、私人笔记和教师备注不会投屏。'))+
 sub('本次引用 '+d.resourceIds.length+' 份原件与 '+(d.clips||[]).length+' 个片段。新版本不会覆盖往期课堂。')+
 (missing.length?para('待补充 · '+missing.join('、'),'warn')+go('编辑课程','course')+go('编辑备课','prep'):btn('确认发布到本班','publish',{to:'live',planId:v.planId},'primary','send')+btn('高级设置','advanced',{},'soft')))
}
})(globalThis.Kickoff)
