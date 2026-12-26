'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const modes=['项目任务式','能力导向','工作过程式','章节式','主题式','案例式','情境式','混合式']
pages.home=v=>teacher()?K.teacherNav.home(v):student()?K.learnerHome(v):K.admin(v)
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
const prepSources=(v,d)=>para(d.goal||'先设置课程目标。')+go('课程标准','structure')+
 '<h3>标准中的教学模块</h3>'+(M.modulesOf(d).map((m,i)=>row((i+1)+' · '+m.title,m.mode,btn('选用','useModule',{index:i},'text'))).join('')||sub('可在课程标准的内容节添加模块。'))+'<hr><h3>资源引用</h3>'+
 (v.resources.filter(f=>f.status==='ready').map(f=>row(f.title,M.active(f,new Date().toISOString())?(f.study?'可用于自学':'仅限教师'):'授权失效',btn(d.resourceIds.includes(f.id)?'移除':'引用','link',{id:f.id},'text'))).join('')||sub('入库后可在此引用。'))+
 go('课程知识库','knowledge','soft','library')+go('资源中心','resource')+'<hr><h3>共建备课参考</h3>'+ (v.posts.filter(p=>p.inPrep).map(p=>row(p.title,p.text)).join('')||sub('暂无获授权的投稿。'))
pages.prep=v=>K.lesson.page(v,courseModule(v.draft),prepSources(v,v.draft))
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
 btn('新建任务','tnLesson',{},'primary','plus')+
 card('已保存的课次',v.plans.map(p=>row(p.body.lesson,day(p.at),btn('打开任务','lfOpen',{id:p.id},'soft'))).join('')||sub('新建后会自动保存上一课次。'))+
 card('本体课修改历史',sub('保留最近 24 次修改。恢复前须回到对应课次。恢复会替换课程结构与该课次的草稿，已发布版本不变。')+
 [...v.changes].reverse().map((q,offset)=>q.body?row(q.body.lesson,day(q.at)+' · '+q.body.name,btn('比对','draftCompare',{offset},'text')):'').join('')))
}
handlers.draftCompare=({offset})=>{
 const v=K.view,a=v.changes.at(-1-offset)
 const describe=d=>row(d.name,d.lesson+' · '+d.standard.length+' 节 · '+M.modulesOf(d).length+' 模块')+row('课程目标',d.goal)+row('任务',d.task)+row('教学环节',d.flow.join(' → '))+(d.lessonFlow?'<details><summary>查看环节内容</summary>'+para(LessonFlow.describe(d.lessonFlow))+'</details>':'')+row('私密备注',d.memo)
 show('比对课次草稿',card('现在',describe(v.draft))+card(day(a.at),describe(a.body))+
  (a.planId&&a.planId!==v.planId?btn('回到对应课次','lfOpen',{id:a.planId},'soft'):
   btn('恢复为当前草稿','restoreDraft',{offset,at:a.at,planId:v.planId,confirmText:'按历史版本恢复本体课与当前课次草稿？'},'primary')))
}
})(globalThis.Kickoff)
