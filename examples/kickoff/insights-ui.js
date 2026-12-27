'use strict'
;(function(K,I,Q){
const {esc:e,btn:B,sub,para,tag,row,show,go,form,handlers:H,who,day}=K
const opened=q=>['paused','open','closed'].includes(q.status)
function evidence(v,q,cid){
 const report=I.analyse(v,q.id,cid),{items,total,submitted,people,checked}=report
 const number=(n,label)=>'<div><b>'+e(n)+'</b><span>'+e(label)+'</span></div>'
 const detail=i=>{
  const bars=i.counts.map(x=>'<div class="qix-bar"><span>'+e(x.label)+'</span><progress max="'+Math.max(i.n,1)+'" value="'+x.n+'"></progress><b>'+x.n+' / '+i.n+'</b></div>').join('')
  const hint={'rank':'只统计第一位','ability':'仅为自评','multiple':'一人可选多项'}[i.kind]
  return '<details class="qix-item"><summary>'+e(i.summary)+'</summary>'+sub(i.title)+sub([Q.types[i.kind],hint,'应答 '+i.offered,'未填 '+(i.offered-i.n),'按条件跳过 '+i.skipped].filter(Boolean).join(' · '))+(bars||sub('文字、数值和日期请在答卷中核实，分析页不展示原文。'))+'</details>'
 }
 const groups=I.themes.map((title,j)=>{
  const list=items.filter(i=>i.theme===j)
  if(!list.length)return ''
  return '<section class="qix-section"><h3>'+title+tag(new Set(list.map(i=>i.id)).size+' 题')+'</h3>'+list.map(detail).join('')+'</section>'
 }).join('')
 const cards=number(submitted+' / '+total,'已交卷 / 在班')+number(checked+' / '+submitted,'核对答卷')+number(report.hasAbility?report.verified:'—','AI 能力已核实')+number(report.attached?report.matched+' / '+submitted:'—','已交卷且独立验证达标')
 const base=report.attached?('本班 '+report.independent+' 人有课堂独立验证记录。交叉人数按同一修读人逐个核对，课堂达标仅对应当次任务。'):'切换到这个教学班后可核对课堂验证。'
 return '<div class="qix"><div class="qix-numbers">'+cards+'</div>'+
  '<section class="qix-note">'+para(submitted<total?'有 '+(total-submitted)+' 人尚未提交。先留出补测机会，再调整本班教学安排。':total?'已收齐本班答卷。可选择分析依据，再安排一次独立练习。':'当前班级还没有学生。')+
  sub((report.hasAbility?'AI 自评需教师核实。':'本卷没有专门的 AI 能力核验题。普通选择题只反映自述。')+base)+'</section>'+
  '<div class="qix-heading"><h2>起点与教学建议</h2>'+B('用于本班课程设计','bpFromSurvey',{cid,id:q.id},'primary','layers')+'</div>'+
  sub('仅按本班正式提交的答卷统计。展开题目核对有效人数与跳题，进入课程设计后可逐项选用。')+
  groups+'<section class="qix-section"><h3>个人证据'+tag('仅教师')+'</h3>'+
  (people.map(p=>row(who(p.user),[p.status,p.rev?'答卷 V'+p.rev:'',report.attached?'独立验证 '+p.practice.filter(x=>x.independent).length+' 次':''].filter(Boolean).join(' · '),
   B('查证据','qixDetail',{cid,id:q.id,user:p.user},'soft'))).join('')||go('管理学生','classes','soft'))+'</section></div>'
}
H.qixDetail=({cid,id,user})=>{
 const r=I.analyse(K.view,id,cid),p=r.people.find(x=>x.user===user)
 if(!p)return K.fail('学生名单已变更。')
 const surveys=p.history.slice().reverse().map(t=>row(t.title+' · 发放 V'+t.version,[day(t.at),'答卷 V'+t.rev,t.self?'自评 '+t.self:'',t.checked?t.level?'教师核实 '+t.level:'已核对':'待核对'].filter(Boolean).join(' · '),
  B('查看与复核','qbInspect',{cid,id:t.id,user},'soft'))).join('')
 const practice=p.practice.slice().reverse().map(t=>row(t.lesson+' · V'+t.version,[day(t.at),t.observed?'已有观察':'',t.work?'已有作品':'',t.independent?'已交独立验证':'尚无独立验证','提示 '+t.assistance+' 次',t.result].filter(Boolean).join(' · '))).join('')
 show(who(user)+' · 本班学习证据',sub('核对原始提交版本后可修正判断，保留原核实记录。')+
  '<h3>问卷与教师复核</h3>'+(surveys||sub('暂无正式答卷，暂不判断起点。'))+'<h3>课堂观察与独立验证</h3>'+(practice||sub(r.attached?'本次修读暂无对应记录。':'切换到本班后查看。'))+
  sub('作品和验证分开记录。未提交、使用过提示或一次未达标，均不自动决定学生等级。'))
}
K.insightPanel=(v,s,list)=>{
 const qs=v.campaigns.filter(opened).slice().reverse(),q=qs.find(t=>t.id===s.campaign)||qs.find(t=>t.targets.includes(v.classId))||qs[0]
 if(!q)return K.blank('尚无已发问卷','先发放一份学情调研，学生正式提交后再查看学情分析。',B('设计问卷','qbTab',{tab:'design'},'primary'))
 const cid=q.targets.includes(s.target)?s.target:q.targets.includes(v.classId)?v.classId:q.targets[0]
 const name=id=>v.classes.find(x=>x.id===id)?.name||'历史班级'
 return '<div class="qb-heading"><h1>学情分析</h1>'+B('查看答卷','qbReport',{id:q.id,cid},'soft')+'</div>'+
 '<div class="qb-grid">'+K.fields('问卷与版本',list('问卷与版本',qs.map(x=>[x.id,x.title+' · V'+x.version]),q.id,'id="qb-batch"'))+
 K.fields('分析教学班',list('分析教学班',q.targets.map(id=>[id,name(id)+' · '+Q.statuses[q.groups[id].status]]),cid,'id="qb-target"'))+'</div>'+evidence(v,q,cid)
}
H.qixOpen=async({id='',cid=K.view.classId})=>{
 if(!K.discard())return
 K.openInsights={id,cid}
 await K.jump('inquiry',true)
}
})(globalThis.Kickoff,globalThis.ClassInsights,globalThis.MixSurvey)
