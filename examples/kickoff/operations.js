'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

function summary(v){
 const c=v.catalog.find(t=>t.id===v.course),k=v.classes.find(t=>t.id===v.classId)
 return {course:c.name,term:k?.term,group:k?.name,enrolled:k?.people,sessions:v.stats.map(a=>({
  id:a.id,lesson:a.lesson,version:a.version,started:a.started,active:a.active,
  people:a.total,responded:a.submitted,groups:a.groups,groupDeliveries:a.done,submissions:a.handedIn,assessments:a.assessed
 }))}
}
K.registryHome=v=>{
 if(!v.registry)return K.preAdmin(v)
 const choices=v.registry.classes.map(c=>row(c.name,c.term+' · '+c.people+' 人 · '+(c.mode==='edit'?'可维护':c.mode==='read'?'只读':'仅汇总'),c.id===v.classId?tag('当前班'):btn('切换','rgSwitch',{id:c.id},'soft'))).join('')
 return card('教务管理',choices||sub('暂无教学班，请教师先开班。'))+
  (v.classId?K.roster.tools(v)+(v.registry.mode==='none'?sub('如需名单，请任课教师在该班的“教务授权”中选择权限和有效时间。'): ''):'')
}
handlers.rgSwitch=({id})=>{
 if(!K.discard())return
 Object.assign(ctx,{classId:id,roomId:''})
 return jump('home',true)
}
K.operatingReport=v=>{
 if(!v.classId)return ''
 const x=summary(v),stats=v.stats
 const sum=k=>stats.reduce((i,r)=>i+r[k],0)
 return card('课堂运行汇总',sub(x.course+' · '+x.group+' · '+x.term)+
 row('课堂覆盖',stats.length+' 次课堂 · '+sum('total')+' 人次',tag(sum('submitted')+' 回应人次'))+
 row('小组提交',sum('done')+' / '+sum('groups')+' 组次')+
 row('学生作品与评价',sum('handedIn')+' 人次提交 · '+sum('assessed')+' 人次有独立评价')+
 stats.slice().reverse().map(a=>'<details><summary>'+esc(a.lesson)+' · V'+a.version+'</summary>'+
 row(day(a.started),a.active?'进行中':'已结束')+row('个人回应',a.submitted+' / '+a.total+' 人')+row('小组成果',a.done+' / '+a.groups+' 组')+
 row('个人作品',a.handedIn+' / '+a.total+' 人')+row('已确认的独立评价',a.assessed+' / '+a.total+' 人')+sub('按本节课计算，返修多次只计一人。个人内容不在此教务范围内。')+'</details>').join('')+
 sub('人数分母按每节课结课时名单保存，进行中的课堂按当前名单。课程汇总为人次，同一学生出席多次分别计算。仅保留最新一轮提问的回应人数。')+
 (stats.length?btn('预览汇总导出','previewStats',{},'soft','file'):''))
}
handlers.previewStats=()=>{
 const v=K.view,q=summary(v)
 show('核对教务导出范围',row(q.course,q.group+' · '+q.term+' · '+q.sessions.length+' 节课')+
 sub('仅导出当前班级的课次、人数与小组汇总，不含个人标识、成绩和求助正文。确认后记录生成时间与范围。')+
 q.sessions.map(s=>row(s.lesson,day(s.started)+' · '+s.responded+' / '+s.people+' 人')).join('')+
 btn('确认生成汇总','issueSummary',{},'primary'))
}
after.issueSummary=r=>{
 const content=JSON.stringify(r.report,null,2)
 show('教务汇总已生成',sub('仅下载到当前设备。日志记录本次生成，不代表文件已经下载。')+
 '<a class="btn" download="课堂汇总.json" href="data:application/json;charset=utf-8,'+encodeURIComponent(content)+'">下载班级汇总</a>')
}
K.adminHistory=v=>card('运行记录',v.adminLog.length?v.adminLog.slice().reverse().map(p=>row(p.title,p.note,tag(day(p.at)))).join(''):sub('确认修改设置或生成汇总后在此留痕。'))
handlers.inspectSettings=payload=>{
 const s=K.view.settings
 show('核对运行偏好',row('团队名称',s.team+' → '+payload.team)+row('专注方式',s.focus+' → '+payload.focus)+row('本机演示额度',s.budget+' → '+payload.budget)+sub('影响当前示例的教务设置。不会扣费、暂停学生设备或改变正式权限。')+
 btn('确认更新','settings',payload,'primary'))
}
})(globalThis.Kickoff)
