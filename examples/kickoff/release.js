'use strict'
;(function(K){
const {M,$,handlers,after,show,btn,form,para,sub,row,esc,card,input,tag,go,day,send,fail,note}=K
const check='<span hidden data-release-check></span>'
const batch=q=>q.batch||q.id
function history(v){
 const seen=new Set()
 return v.releases.slice().reverse().map(r=>{
  if(seen.has(batch(r)))return ''
  seen.add(batch(r))
  const other=v.releases.filter(q=>batch(q)===batch(r))
  const labels=other.map(q=>q.className+' · V'+q.n).join('、')
  return row(r.body.lesson,day(other[0].time)+'\n'+labels,btn('追加教学班','releaseExtra',{releaseId:r.id},'soft','plus'))
 }).join('')||sub('保存备课后，在「发布课次」中选择接收班级。')
}
function options(v,original){
 const existing=original?v.releases.filter(r=>batch(r)===batch(original)).map(r=>r.classId):[]
 const available=v.classes.filter(q=>!existing.includes(q.id))
 const hasDefault=available.some(q=>q.isDefault||q.name==='默认教学班'&&q.term==='待定')
 if(!original&&!hasDefault)available.unshift({id:M.defaultTarget,isDefault:true,name:'默认教学班',term:'待定',members:[]})
 return available
}
function originalOf(id){
 const source=id?K.view.releases.find(r=>r.id===id):null
 if(id&&!source)throw Error('发布记录已变化，请重新打开。')
 return source
}
function getSelection(f){
 return {targets:Array.from(f.querySelectorAll('input[name=target]:checked')).map(el=>el.value),due:f.elements.due?.value||''}
}
function availableInfo(q,v,src){
 const placeholder=q.id===M.defaultTarget
 return q.term+' · '+q.members.length+' 人 · '+(placeholder?'确认发布时创建':src?'沿用原发布内容':K.editionLabel(v,q))
}
function picker({releaseId='',targets,due=''}={}){
 const v=K.view,src=originalOf(releaseId),d=src?.body||v.draft,groups=options(v,src)
 if(!src){
  const reason=K.edits.before('publish',{})
  if(reason)return note(reason)
  const missing=[['课次名称',d.lesson],['观察问题',d.prompt],['实践任务',d.task]].filter(([,val])=>!val?.trim()).map(([name])=>name)
  if(missing.length)return show('先补齐备课内容',sub('待填写 · '+missing.join('、'))+go('去备课','prep','primary','edit'))
 }
 const selected=targets??(src?[]:groups.filter(q=>q.isDefault&&q.members.length===0&&(q.id!==M.defaultTarget||v.classes.length===0)).map(q=>q.id))
 const head=src?sub('沿用 V'+src.n+' 的发布内容，当前备课草稿不会一同发送。'):sub('只发送给你勾选的班级。空班可先发布，之后再加入学生或追加教学班。')
 const items=groups.map(q=>'<label class="cp-recipient"><input name="target" value="'+esc(q.id)+'" type="checkbox" '+(selected.includes(q.id)?'checked':'')+'>'+
  '<span><b>'+esc(q.name)+'</b><small>'+esc(availableInfo(q,v,src))+'</small></span>'+(q.members.length?'':tag('空班'))+'</label>').join('')
 const advanced=src?'':'<details '+(due?'open':'')+'><summary>高级设置</summary>'+input('due','作业提醒截止日（北京时间，可选）',due,'date',10,false)+sub('截止日用于提醒，允许补交。')+'</details>'
 show(src?'追加教学班':'发布课次 · 选择教学班',check+'<h3>'+esc(d.lesson)+'</h3>'+head+
  form('publishMany','<div class="cp-groups">'+(items||sub('其他班级已收到这次发布。可以在这里新增教学班。'))+'</div>'+
   btn('新增教学班','releaseAdd',{releaseId},'text','plus')+advanced+'<div class="cp-total"></div>',
   src?'核对追加范围':'下一步 · 核对发布',{releaseId},'cp-picker'))
 const f=$('.cp-picker')
 f.onchange=()=>{
  const ids=getSelection(f).targets
  f.querySelector('.cp-total').textContent='已选择 '+ids.length+' 个教学班'
  f.querySelector('[type=submit]').disabled=!ids.length
 }
 f.onchange()
}
handlers.preview=()=>picker()
handlers.releaseExtra=({releaseId})=>{
 const src=originalOf(releaseId)
 const family=K.view.releases.filter(q=>batch(q)===batch(src))
 const byStandard=new Map()
 for(const r of family){
  const key=JSON.stringify([r.standardNo,r.body.standard])
  if(!byStandard.has(key))byStandard.set(key,r)
 }
 if(byStandard.size<=1)return picker({releaseId:family[0].id})
 show('选择要追加的原发布',check+sub('本次发布包含多个标准执行版。请先选择沿用哪一版，再选择新班级。')+
  [...byStandard.values()].map(q=>row(q.className+' · 发布 V'+q.n,'执行标准 V'+(q.standardNo||1)+' · '+q.body.goal,
   btn('沿用这一版','releaseBack',{releaseId:q.id},'soft'))).join(''))
}
handlers.releaseHistory=()=>show('已发布课次',history(K.view))
handlers.releaseBack=p=>picker(p)
handlers.releaseAdd=({releaseId})=>{
 const saved={releaseId,...getSelection($('.cp-picker'))}
 show('新增教学班',check+form('releaseNew',K.courseUI.classFields(K.view),'创建并返回选班',{saved})+btn('返回选班','releaseBack',saved))
}
handlers.releaseNew=async({saved,...fields})=>{
 const r=await send('class',fields,'','已建班，尚未发布')
 if(!r)return
 picker({...saved,targets:[...saved.targets.filter(id=>id!==M.defaultTarget),r.classId]})
}
handlers.publishMany=({releaseId},f)=>{
 const v=K.view,src=originalOf(releaseId),d=src?.body||v.draft
 const {targets,due}=getSelection(f),groups=options(v,src).filter(q=>targets.includes(q.id))
 if(!targets.length||groups.length!==targets.length)return fail('请选择接收班级。')
 const goals=groups.map(q=>src?src.body.goal:K.editionGoal(v,q))
 const empty=goals.some(s=>!s?.trim())
 const link=groups.map(q=>M.moduleOf(src?src.body:{...d,standard:q.standardEdition?.rows||d.standard}))
 const mismatch=link.some((m,i)=>d.lessonModule&&!m||src&&groups[i].standardEdition&&(src.standardNo!==groups[i].standardEdition.n||JSON.stringify(groups[i].standardEdition.rows)!==JSON.stringify(src.body.standard)))
 const settings=src?{targets,releaseId}:{targets,due,planId:v.planId}
 const prep=K.studio?.release(v,src,groups,due)
 if(K.prepTrial)settings.requestKey=crypto.randomUUID()
 const sendBtn=btn('确认'+(src?'追加到':'发布到')+' '+groups.length+' 个班',src?'extendPublish':'publish',settings,'primary','send')
 const summary=groups.map((q,i)=>row(q.name+' · '+q.members.length+' 人',q.term+' · '+(src?'原发布 V'+src.n:K.editionLabel(v,q))+'\n'+(link[i]?'模块 · '+link[i].title+'（'+link[i].mode+'）\n':d.lessonModule?'该执行版缺少本课次引用的模块\n':'')+(goals[i]||'未填写课程目标'))).join('')
 show(src?'确认追加班级':'确认发布范围',check+tag(d.name)+row(d.lesson,(src?'沿用原发布内容':'仅使用已保存的备课')+((src?.due||due)?' · 截止 '+(src?.due||due):''))+
  card('接收班级',summary)+card('学生端',para(d.prompt)+sub('教师开放活动后显示')+para(d.task))+
  card('公共大屏',para(d.lesson)+para(d.prompt)+sub('姓名、单独反馈和教师备注不投屏。'))+
  (prep?.html||K.lesson.release(d))+
  sub(prep?'按班级核对材料的最新授权。每个班独立保存发布记录。':'引用 '+d.resourceIds.length+' 份原件与 '+(d.clips||[]).length+' 个片段。每个班独立保存发布记录。')+
  (empty?para('所选教学班缺少课程目标，请先补全课程标准或核对固定执行版。','warn')+go('课程标准','structure'):'')+
  (mismatch?para('教学班执行版与所选模块或原发布不一致，请返回选班，或核对执行版。','warn'):'')+
  '<div class="actions sticky">'+btn('返回选班','releaseBack',{releaseId,targets,due})+(empty||mismatch||prep?.blocked?'':sendBtn)+'</div>')
}
function receipt(result){
 const v=K.view,r=v.releases.find(q=>q.id===result.releaseId)
 if(!r)return
 const copies=v.releases.filter(q=>batch(q)===batch(r))
 show('发布完成',tag('已发布','green')+row(r.body.lesson,'本次发布已覆盖 '+copies.length+' 个教学班')+
  copies.map(q=>row(q.className,'V'+q.n+' · '+(v.classes.find(g=>g.id===q.classId)?.members.length||0)+' 人')).join('')+
  sub('可随时向空班加入学生，或将这次发布追加给其他教学班。')+
  (r.studioIds?K.studio?.receipt(v,r)||'':'')+
  '<div class="actions">'+btn('追加教学班','releaseExtra',{releaseId:r.id},'soft','plus')+go('管理教学班','classes')+go('进入课堂','live','primary','play')+'</div>')
}
after.publish=receipt;after.extendPublish=receipt
K.release={history,options}
})(globalThis.Kickoff)
