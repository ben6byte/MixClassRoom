'use strict'
;(function(K,V){
const {$,esc,btn}=K
const {tool}=K.desktop
Object.assign(paths,{
 sfTrash:'M3 6h18m-12 0V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7',
 sfPencil:'M4 16 16 4l4 4L8 20H4v-4zm9-9 4 4M3 22h18',
 sfCase:'M3 7h18v14H3zM9 7V3h6v4M3 12q9 4 18 0M11 13h2v3h-2z',
 sfList:'M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',
 sfDoc:'M5 3h10l4 4v14H5zM14 3v5h5M9 12h6m-6 4h6'
})
const hint=['可保留原课程目标，或在下面分项填写','学生能独立完成什么工作，交付什么成果？','学生要能解释哪些原理和方法？','如何体现协作、质量和职业责任？','怎样在具体任务中体现价值判断与职业伦理？']
function goals(value,basic=false){
 const values=V.readGoals(value)
 return '<div class="sf-goals">'+V.goalNames.map((name,i)=>!i&&!values[0]?'':
  '<label class="sf-goal'+(i?'':' sf-main-goal')+'"><span>'+esc(i?name:'原有目标')+'</span>'+
  '<textarea class="sf-fit" rows="1" aria-label="'+esc(name)+'" data-goal="'+i+'" maxlength="1600" placeholder="'+hint[i]+'">'+esc(values[i])+'</textarea></label>').join('')+'</div>'
}
function goalForm(label,value='',basic=false,fold=false){
 const title='<strong>'+esc(label)+'</strong>'
 const inner='<div class="sf-goal-host" data-basic="'+(basic?'true':'false')+'"><textarea hidden name="goal" maxlength="1600">'+esc(value)+'</textarea><div class="sf-goal-visible">'+goals(value,basic)+'</div><small class="sf-limit"></small></div>'
 return fold?'<details class="sf-form-goals"><summary>'+title+'</summary>'+inner+'</details>':'<section class="sf-form-goals">'+title+inner+'</section>'
}
function restore(){
 for(const host of document.querySelectorAll('.sf-goal-host')){
  const control=host.querySelector('[name=goal]'),display=host.querySelector('.sf-goal-visible')
  const bound=()=>{
   const n=control.value.length
   const msg=n>1600?'四类目标共 '+n+' 字，请精简至 1600 字以内。':''
   host.querySelector('.sf-limit').textContent=msg
   display.querySelector('[data-goal]')?.setCustomValidity(msg)
  }
  const paint=()=>{display.innerHTML=goals(control.value,host.dataset.basic==='true');bound();fit(host)}
  let typing=false
  display.oninput=e=>{
   if(!e.target.hasAttribute('data-goal'))return
   fitOne(e.target)
   control.value=V.writeGoals(readGoalFields(display))
   typing=true
   try{control.dispatchEvent(new Event('input',{bubbles:true}))}finally{typing=false}
   bound()
  }
  control.oninput=()=>{if(!typing)paint()}
  if(host.parentElement.tagName==='DETAILS')host.parentElement.ontoggle=()=>fit(host)
  paint()
 }
}
function readGoalFields(el){
 return V.goalNames.map((_,i)=>el.querySelector('[data-goal="'+i+'"]')?.value||'')
}
function fitOne(t){
 if(!t?.classList?.contains('sf-fit')||!t.clientWidth)return
 t.style.height='auto'
 t.style.height=(t.scrollHeight+2)+'px'
}
function fit(host){
 if(!host?.querySelectorAll)return
 for(const t of host.querySelectorAll('.sf-fit'))fitOne(t)
}
function jobTable(row,i){
 const jobs=V.readJobs(row.body)
 return '<div class="sf-jobs">'+
  '<div class="sf-job sf-hd">'+V.jobHead.map(s=>'<span>'+s+'</span>').join('')+'<span></span></div>'+
  jobs.rows.map((cells,n)=>'<div class="sf-job" data-job-row="'+n+'">'+cells.map((s,k)=>
   '<label><span>'+V.jobHead[k]+'</span><textarea data-job-cell="'+k+'" class="sf-fit" rows="1" maxlength="'+(k===0?80:180)+'" aria-label="岗位 '+(n+1)+' '+V.jobHead[k]+'" placeholder="'+V.jobHead[k]+'">'+esc(s)+'</textarea></label>'
  ).join('')+tool('删除岗位 '+(n+1),'sfJob','sfTrash',{index:i,op:'delete',row:n},'sf-mini')+'</div>').join('')+
  '<div class="sf-job-bottom">'+btn('添加岗位','sfJob',{index:i,op:'add'},'','plus')+btn('按岗位修订目标与模块','sfAlign',{},'','ai')+'</div></div>'+
  '<label class="sf-basis"><span>岗位分析依据</span><textarea class="sf-fit" data-job-extra rows="1" maxlength="1600" placeholder="填写调研来源、访谈要点或校企核定意见">'+esc(jobs.extra)+'</textarea></label>'
}
function info(row){
 const data=V.readInfo(row.body)
 return '<div class="sf-info">'+data.rows.map(([name,value])=>'<label><span>'+esc(name)+'</span>'+
  '<input type="text" aria-label="标准中的'+esc(name)+'" data-info-name="'+esc(name)+'" value="'+esc(value)+'" maxlength="120" placeholder="待核定"></label>').join('')+'</div>'+
  '<label class="sf-intro"><span>课程简介</span><textarea class="sf-fit" data-info-extra maxlength="1600" rows="1" placeholder="补充课程内容、培养对象和学习成果">'+esc(data.other)+'</textarea></label>'
}
function render(row,i,all,isJob=V.jobSection(row)){
 if(row.objective)return goals(row.body)
 if(isJob)return jobTable(row,i)
 if(V.readInfo(row.body).rows.length>=3)return info(row)
 const label=all?'第 '+(i+1)+' 节 '+row.label+'正文':'本节正文'
 return '<label class="cp-text">'+(all?'':'<span>本节正文</span>')+
  '<textarea data-field="body" class="'+(all?'sf-fit':'')+'" rows="'+(all?1:row.modules?3:8)+'" maxlength="1600" aria-label="'+esc(label)+'" placeholder="直接填写本节内容，或交给下方助手起草。">'+esc(row.body)+'</textarea></label>'
}
function collect(t,el){
 if(t.matches('[data-goal]'))return V.writeGoals(readGoalFields(el))
 if(t.matches('[data-job-cell],[data-job-extra]')){
  return V.writeJobs(Array.from(el.querySelectorAll('[data-job-row]'),r=>Array.from(r.querySelectorAll('[data-job-cell]'),a=>a.value)),el.querySelector('[data-job-extra]').value)
 }
 if(t.matches('[data-info-name],[data-info-extra]')){
  return V.writeInfo(Array.from(el.querySelectorAll('[data-info-name]'),a=>[a.dataset.infoName,a.value||'待核定']),el.querySelector('[data-info-extra]').value)
 }
 return null
}
K.standardFields={restore,fit,fitOne,goals,goalForm,render,collect}
})(globalThis.Kickoff,globalThis.Vocational)
