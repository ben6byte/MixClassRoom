'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const modes=['项目任务式','能力导向','工作过程式','章节式','主题式','案例式','情境式','混合式']
const mod=(label,value,action)=>'<div class="metric"><span>'+esc(label)+'</span><b>'+esc(value)+'</b>'+action+'</div>'
function greeting(v){
 const d=v.draft,live=v.room?.active,release=latest(v)
 return h('教学工作台',d.major+' · '+d.type,btn('自定义','customHome',{},'','grid')+btn('新建课程','newCourse',{},'primary','plus'))+
 '<section class="hero"><div><div class="overline">'+tag(live?'正在授课':release?'已发布 V'+release.n:'备课中')+esc(v.klass?.name||'暂无教学班')+'</div><h2>'+esc(d.name)+'</h2><p>'+esc(live?v.version.body.lesson:d.lesson)+'</p><div class="actions">'+go(live?'返回课堂':'继续备课',live?'live':'prep','bright',live?'play':'edit')+(live?link('打开大屏',routeURL('screen','screen',true),'screen'):go('课程标准','structure','ghost','book'))+'</div></div><div class="poster">'+film()+'</div></section>'
}
function latest(v){return v.releases.filter(r=>r.classId===v.classId).at(-1)}
function launch(v){
 const r=v.room,d=v.draft,release=latest(v),w=Object.values(r?.work||{})
 const waiting=v.posts.filter(q=>q.status==='pending').length
 return greeting(v)+K.toolsHome(v,'<div class="metrics">'+mod('本班学生',v.klass?.members.length||0,go('班级管理','classes','text'))+
 mod('待批作品',w.filter(a=>a.versions.length&&!a.versions.at(-1).feedback).length,go('去批改','grade','text'))+
 mod('课堂求助',r?.questions.filter(q=>!q.done).length||0,go('查看课堂','live','text'))+mod('待审投稿',waiting,go('共建审核','share','text'))+'</div>',
 card('这节课的进度',
 row('课程与教学班',v.klass?d.name+' · '+v.klass.name:'创建教学班后才能发布',go('管理','classes'),'library')+
 row('本次备课',d.prompt||'先填写一个观察问题',go('编辑','prep'),'edit')+
 row('课次发布',release?'最近一次发布于 '+day(release.time):'学生只会看到发布的内容',btn('预览发布','preview',{},'soft'),'send')+
 row('开始授课',r?.active?'当前主控 · '+r.control:release?'可从任一已发布版本开启':'发布后进入课堂',go(r?.active?'继续':'进入','live','primary'),'play')),
 card('教学工具',
 row('课程图谱','编制十张图谱，核对课标依据',go('打开','graph'),'atlasNet')+
 row('课程知识库','按图谱查找资料和资源网站',go('打开','knowledge'),'library')+
 row('学情调研',(v.campaigns?.some(q=>q.status==='open'&&q.targets.includes(v.classId))||v.surveys?.some(q=>!q.closed))?'本班问卷正在回收':'设计问卷、安排发放与查看班级学情',go('打开','inquiry'),'kbSurvey')+
 row('课程设计','依据课标和学情编写整体设计、授课计划与单元设计',go('打开','design'),'layers')+
 row('收件箱',v.resources.filter(q=>q.status==='inbox').length+' 份资料等你整理',go('打开','resource'),'box')+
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
K.courseFields={details,modes}
pages.course=v=>student()?K.learnerCourse(v):K.courseUI.info(v)
pages.newCourse=v=>K.courseUI.create(v)
pages.structure=v=>K.editor.page(v)
pages.classes=v=>K.courseUI.classes(v)
function courseModule(d){
 const list=M.modulesOf(d),missing=d.lessonModule&&!M.moduleOf(d)
 const choice=select('lessonModule','所属教学模块',[['','暂不指定'],...(missing?[[d.lessonModule,'原模块已移除，请重新选择']]:[]),...list.map(m=>[m.id,m.title+' · '+m.mode])],d.lessonModule||'')
 if(missing)return choice+'<small class="warn">原模块已从标准移除，请重新选择或改为暂不指定。</small>'
 return list.length?choice:choice+sub('在课程标准中添加模块后可直接选用。')
}
const draftForm=d=>(K.designPrep?.(K.view)||'')+form('draft',
 '<div class="cp-lesson-fields">'+input('lesson','课次名称',d.lesson)+courseModule(d)+'</div>'+K.standardFields.goalForm('课程目标 · 同步课程标准',d.goal,false,true)+
 area('prompt','观察问题',d.prompt,1600,false,2)+area('task','实践任务 · 开放活动后可见',d.task,1600,false)+
 area('answer','参考答案 · 教师主动开放',d.answer,1600,false,2)+area('memo','教师私密备注',d.memo,1600,false,2)+
 '<details><summary>流程、权限与任务设置</summary>'+select('scenario','课件类型',[['book','示例 · 书店对话'],['custom','自定义 · 文字与揭示点']],d.scenario||'book')+area('markers','可自由揭示的内容 · 每行一项',(d.markers||M.points).join('\n'),650)+area('flow','教学环节 · 每行一项',d.flow.join('\n'),440)+grid(input('minutes','时长（分钟）',d.minutes,'number'),select('helper','AI 辅助上限',[['0','L0 关闭'],['1','L1 观察'],['2','L2 比较'],['3','L3 方法'],['4','L4 讲解'],['5','L5 拓展']],d.helper))+
 select('team','小组提交规则',[['lead','指定成员提交'],['all','全员确认同一版本后由指定人提交']],d.team)+
 select('verify','独立验证时机',[['flex','学生选择当堂或课后'],['now','当堂完成'],['later','课后完成']],d.verify)+'</details>','保存备课草稿',{},'draft')
const prepSources=(v,d)=>para(d.goal||'先设置课程目标。')+go('课程标准','structure')+
 '<h3>标准中的教学模块</h3>'+(M.modulesOf(d).map((m,i)=>row((i+1)+' · '+m.title,m.mode,btn('选用','useModule',{index:i},'text'))).join('')||sub('可在课程标准的内容节添加模块。'))+'<hr><h3>资源引用</h3>'+
 (v.resources.filter(f=>f.status==='ready').map(f=>row(f.title,M.active(f,new Date().toISOString())?(f.study?'可用于自学':'仅限教师'):'授权失效',btn(d.resourceIds.includes(f.id)?'移除':'引用','link',{id:f.id},'text'))).join('')||sub('入库后可在此引用。'))+
 go('课程知识库','knowledge','soft','library')+go('资源中心','resource')+'<hr><h3>共建备课参考</h3>'+ (v.posts.filter(p=>p.inPrep).map(p=>row(p.title,p.text)).join('')||sub('暂无获授权的投稿。'))
pages.prep=v=>{
 const d=v.draft
 if(K.desktop?.enabled(v.user))return K.desktop.prep(v,draftForm(d),prepSources(v,d))
 return K.courseUI.mobileNav('prep')+h('备课工作台','草稿更新不会改变正在进行的课堂。',btn('融合备课','fusion',{},'soft','ai')+btn('课次草稿','plans',{},'','layers')+btn('预览发布','preview',{},'primary','send'))+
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
 const describe=d=>row(d.name,d.lesson+' · '+d.standard.length+' 节 · '+M.modulesOf(d).length+' 模块')+row('课程目标',d.goal)+row('任务',d.task)+row('私密备注',d.memo)
 show('比对课次草稿',card('现在',describe(v.draft))+card(day(a.at),describe(a.body))+btn('恢复为当前草稿','restoreDraft',{offset,at:a.at,confirmText:'按历史版本恢复本体课与当前课次草稿？'},'primary'))
}
})(globalThis.Kickoff)
