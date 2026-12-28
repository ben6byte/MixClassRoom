'use strict'
// Dialogs edit a temporary copy. Only “加入/应用” changes the current book.
// Draft save is separate from both release and classroom open.
;(function(K,P,F,U){
if(!K.prepTrial)return
const {M,$,esc:E,handlers:H,day,who,check,go,form,row,tag,card,fields,input,select,area,sub,para,note,fail,grid,send}=K
const {T,action,line,end,dialog,close,badge,edit,stage,position,find,paint,choose,jumpTo}=U
const {copy,list,slot,steps,token,jobs,jobOf,title,defaultCard,time,phases}=P
const state=()=>U.s,B=()=>state().book,S=()=>B().studio,V=()=>state().v
const publicGroups=['作业','主题讨论','自测','分组任务']
const custom=['3D资源','虚拟仿真','线上课堂','AI课堂','考试','AI实践','审批','签到','AI陪练','问卷']
const number=(name,label,n,max=2000,min=0)=>input(name,label,n,'number').replace('type="number"','type="number" min="'+min+'" max="'+max+'" step="1"')
const where=()=>stage()?state().phase+'　'+stage().code+' '+stage().title:'当前时段暂无环节'
const stepOptions=()=>phases.flatMap(phase=>steps(B(),phase).map(t=>[t.id,phase+' · '+t.code+' '+t.title]))
const fill=(k,source,keys)=>{for(const name of keys)if(source[name]!=null)k[name]=String(source[name]).trim()}
const area2=(name,label,value,max=1600,req=false,rows=2)=>area(name,label,value||'',max,req,rows)
const stageOf=id=>list(B().lessonFlow.steps,id)
const promptEmpty=()=>{if(stage())return true;dialog('先安排一个环节',sub('本时段目前为空。可新建环节或在整课总览调整已有环节。')+end(T('lfFlow','整课总览','wOverview'),T('plus','新建环节','wAddStage',{},'primary')));return false}
function refreshSlotOrder(b){
 const list=b.lessonFlow.steps
 list.sort((a,c)=>phases.indexOf(slot(b,a.id).phase)-phases.indexOf(slot(b,c.id).phase))
 b.studio.slots=list.map(t=>slot(b,t.id))
}
function setTarget(id,phase){
 const b=B(),q=slot(b,id)
 if(q.phase===phase)return
 q.phase=phase
 const arr=b.lessonFlow.steps
 arr.push(arr.splice(arr.findIndex(t=>t.id===id),1)[0])
 refreshSlotOrder(b)
}
function setStep(id){
 const old=state().overview
 choose(id)
 if(old)state().overview=true
}
H.wBase=()=>{
 const b=B(),a=V().unitOrigin
 const modules=M.modulesOf(V().draft)
 const choices=[['','暂不指定'],...modules.map(m=>[m.id,m.title])]
 if(b.lessonModule&&!modules.some(m=>m.id===b.lessonModule))choices.push([b.lessonModule,'原模块已移除，请重新选择'])
 dialog('基础信息',sub('只修改这次课。课程标准与原单元设计保持原样。')+
 form('wBaseDone',grid(input('lesson','课次名称',b.lesson),number('minutes','课中可用分钟',b.minutes,2000,1))+
 grid(input('project','项目或岗位',S().project,'text',130,false),select('lessonModule','所属教学模块',choices,b.lessonModule))+
 area2('aim','本课目标',S().aim)+area2('product','预期成果',S().product,1000)+
 area2('prompt','公开观察问题',b.prompt)+area2('task','公开实践任务 · 开放实践后显示',b.task)+
 '<details><summary>教师参考与原有课堂设置</summary>'+area2('memo','私密备注',b.memo)+area2('answer','讲评参考 · 教师另行揭示',b.answer)+
 grid(select('helper','原课堂观察提示层数',[0,1,2,3,4].map(i=>[i,i?'最多 '+i+' 层':'关闭提示']),b.helper),select('team','原课堂小组提交',[['lead','组长提交'],['all','全员确认']],b.team))+
 select('verify','独立验证时机',[['now','当堂完成'],['later','课后完成'],['flex','学生选择']],b.verify)+
 sub('独立验证卡始终不显示题内提示。作业卡的分组与开放设置在各张卡中调整。')+'</details>'+
 '<details><summary>课程标准中的目标</summary>'+para(V().draft.goal||'暂未填写')+'</details>','应用到草稿')+
 (a?K.designPrep(V()):''),'w-wide')
}
H.wBaseDone=p=>edit(b=>{
 fill(b,p,['lesson','lessonModule','prompt','task','memo','answer','team','verify'])
 b.minutes=+p.minutes;b.helper=+p.helper
 fill(b.studio,p,['project','aim','product'])
},'已调整基础信息')
H.wStep=({id})=>{
 const t=stageOf(id),g=slot(B(),id)
 if(!t)return fail('环节已变化，请重新选择。')
 const kinds=[...new Set([t.kind,...F.kinds])]
 dialog('编辑环节 · '+t.code,form('wStepDone',
 '<div class="w-step-meta">'+input('code','标签',t.code,'text',16)+input('title','环节名称',t.title,'text',96)+number('minutes','分钟',t.minutes)+'</div>'+
 grid(select('phase','发生时段',phases,g.phase),select('kind','教学用途',kinds,t.kind))+
 line(badge('仅教师可见','g'),sub('以下活动和评价保存在教师稿中。'))+
 grid(area2('teacher','教师活动',t.teacher,800,false,3),area2('student','学生活动',t.student,800,false,3))+
 grid(area2('outcome','阶段成果',t.outcome,420),area2('feedback','评价与反馈',t.feedback,420))+
 area2('why','设计意图',t.why,460)+area2('display','公开提示 · 跟随课堂环节显示',t.display,500),
 '应用到本环节',{id})+
 end(T('lfSplit','拆分','wSplit',{id}),T('lfCopy','复制','wCopyStep',{id}),T('cross','移除环节','wDeleteStep',{id},'danger text')),'w-wide')
}
H.wStepDone=p=>edit(()=>{
 const t=stageOf(p.id)
 fill(t,p,['code','title','kind','teacher','student','why','outcome','feedback','display'])
 t.minutes=+p.minutes;setTarget(p.id,p.phase)
 setStep(p.id)
},'已更新环节')
function addStep(phase,initial={}){
 let n=1
 while(B().lessonFlow.steps.some(t=>t.code==='环节'+n))n++
 dialog('添加环节',form('wNewStepDone',grid(input('code','标签',initial.code||'环节'+n,'text',16),input('title','环节名称',initial.title||'','text',96))+
 grid(select('phase','时段',phases,phase),number('minutes','预计分钟',5))+select('kind','教学用途',F.kinds,initial.kind||'其他活动')+
 area2('student','计划让学生做什么',initial.student||'',800),'加入教学流程'))
}
H.wAddStage=({phase})=>addStep(phase||state().phase)
H.wNewStepDone=p=>edit(b=>{
 const t={id:token('s'),code:p.code,title:p.title,kind:p.kind,minutes:+p.minutes,teacher:'',student:p.student,why:'',outcome:'',feedback:'',display:'',resources:[]}
 b.lessonFlow.steps.push(t);S().slots.push({id:t.id,phase:p.phase,cards:[]})
 refreshSlotOrder(b);choose(t.id)
},'已添加环节',{top:true})
H.wShiftStep=({id,other,dir})=>edit(b=>{
 const g=slot(b,id),arr=steps(b,g.phase),idx=arr.findIndex(t=>t.id===id)
 const move=other||arr[idx+dir]?.id
 if(!move)throw Error('已到本时段边界。可从编辑环节调整时段。')
 if(other)g.phase=slot(b,other).phase
 const a=b.lessonFlow.steps,from=a.findIndex(t=>t.id===id),target=a.findIndex(t=>t.id===move)
 a.splice(target,0,a.splice(from,1)[0])
 refreshSlotOrder(b)
},'已调整顺序')
H.wSplit=({id})=>edit(b=>{
 const t=stageOf(id),g=slot(b,id),newDoc=F.change(b.lessonFlow,id,'split')
 const i=newDoc.steps.findIndex(x=>x.id===id),newId=token('s');newDoc.steps[i+1].id=newId
 b.lessonFlow=newDoc;S().slots.push({id:newId,phase:g.phase,cards:[]});refreshSlotOrder(b);choose(newId)
},'已拆分时间，原卡片保留在前半段')
H.wCopyStep=({id})=>edit(b=>{
 const g=slot(b,id),doc=F.change(b.lessonFlow,id,'copy')
 const next=doc.steps[doc.steps.findIndex(x=>x.id===id)+1];next.id=token('s')
 b.lessonFlow=doc;S().slots.push({id:next.id,phase:g.phase,cards:g.cards.map(q=>({...copy(q),id:token('c')}))})
 refreshSlotOrder(b);choose(next.id)
},'已复制环节，作业沿用同一次发放')
H.wDeleteStep=({id})=>{
 const g=slot(B(),id)
 dialog('移除 '+stageOf(id).title,sub('含 '+g.cards.length+' 张卡。移除环节不会删除原件、已发布版本和交稿。')+
 form('wRemoveStep',select('dest','原卡片移到',[['tray','待选区，不发布'],...stepOptions().filter(([key])=>key!==id)]),'确认移除',{id}))
}
H.wRemoveStep=({id,dest})=>edit(b=>{
 const g=slot(b,id)
 const bucket=dest==='tray'?S().tray:slot(b,dest).cards
 bucket.push(...g.cards)
 b.lessonFlow=F.change(b.lessonFlow,id,'remove');S().slots=S().slots.filter(x=>x.id!==id)
 choose(steps(b,g.phase)[0]?.id||steps(b,'课中')[0]?.id)
},'已移除环节并转移卡片')
H.wBalance=()=>edit(b=>{
 const t=steps(b,'课中'),times=F.distribute(b.minutes,t.map(x=>x.minutes||1))
 t.forEach((x,i)=>x.minutes=times[i])
},'已按原比例配平课中分钟')
let recommendation
H.wMethod=()=>{
 const f=B().lessonFlow
 dialog('选择教学流程',sub('课前、课后保留原安排。先预览课中流程差异，再决定是否采用。')+
 form('wRecommend',select('method','教学方法',Object.entries(F.methods),f.method)+number('rounds','BOPPPS 参与式学习轮次',f.rounds||1,6,1)+
 check('grouped','合并导入、目标与前测',!!f.grouped),'预览差异'))
}
H.wRecommend=p=>{
 const b=B(),prior={...b.lessonFlow,steps:steps(b,'课中')},next=F.make(p.method,{...b,goal:S().aim,grouped:p.grouped,rounds:+p.rounds})
 const {result,removed,matched}=F.compare(prior,next)
 for(const t of result.steps)if(!list(prior.steps,t.id))t.id=token('s')
 recommendation={result,base:JSON.stringify(b)}
 const missing=prior.steps.filter(x=>!list(result.steps,x.id))
 dialog('核对新流程',line(badge(F.methods[result.method]),sub('保留 '+matched+' 个已填环节，合计 '+F.minutesUsed(result)+' 分钟'))+
 result.steps.map(t=>row(F.label(t)+' · '+t.minutes+' 分钟',t.student)).join('')+
 (missing.length?para('以下原环节将移出课中，卡片移至待选区。原有教师文字可用撤销找回。\\n'+missing.map(F.label).join('、'),'warn'):'')+
 end(T('lfPrevious','重新选择','wMethod'),T('tick','采纳课中流程','wMethodAdopt',{},'primary')))
}
H.wMethodAdopt=()=>edit(b=>{
 if(!recommendation||recommendation.base!==JSON.stringify(b))throw Error('当前课次已经变化，请重新预览。')
 const {result}=recommendation,keep=b.lessonFlow.steps.filter(t=>slot(b,t.id).phase!=='课中')
 const next=[...result.steps,...keep]
 for(const q of S().slots)if(!list(next,q.id))S().tray.push(...q.cards)
 S().slots=next.map(t=>slot(b,t.id)||{id:t.id,phase:'课中',cards:[]})
 b.lessonFlow={...result,steps:next}
 refreshSlotOrder(b);choose(result.steps[0].id);state().overview=true
},'已更新课中流程')
H.wMore=({id})=>{
 const {q,g}=find(id),j=jobOf(B(),q)
 dialog(title(B(),q),line(badge(q.kind),badge(g.phase),badge(q.minutes+' 分钟'))+
 end(T('edit','编辑卡片','wEdit',{id}),T('plus','在此卡后添加','wAdd',{after:id},'soft'),T('eye','预览本卡','wPreview',{id}))+
 form('wMove',select('step','移动到',[...stepOptions(),['tray','待选区']],g.id),'移动到末尾',{id})+
 end(T('lfUp','上移','wNudge',{id,dir:-1}),T('lfDown','下移','wNudge',{id,dir:1}),T('lfCopy',j?'增加同一入口':'复制卡片','wCopy',{id}))+
 (j?end(T('layers','存作业模板','wTemplate',{id:j.id}),T('plus','另发练习','wDuplicate',{id})):'' )+
 end(T('cross','移回待选区','wMove',{id,step:'tray'},'text')))
}
H.wMove=({id,step,before})=>edit(b=>{
 const {q,g}=find(id),arr=step==='tray'?S().tray:slot(b,step).cards
 if(!q)throw Error('卡片已经移走。')
 g.cards.splice(g.cards.indexOf(q),1)
 const i=before?arr.findIndex(x=>x.id===before):-1
 arr.splice(i<0?arr.length:i,0,q)
 if(step!=='tray')choose(step,id)
},step==='tray'?'已放回待选区':'已移动卡片')
H.wNudge=({id,dir})=>edit(()=>{
 const {q,g}=find(id),i=g.cards.indexOf(q)
 if(i+dir<0||i+dir>=g.cards.length)throw Error('已到当前环节边界。')
 g.cards.splice(i+dir,0,g.cards.splice(i,1)[0]);choose(g.id,id)
},'已调整卡片顺序')
H.wCopy=({id})=>edit(()=>{
 const {q,g}=find(id),i=g.cards.indexOf(q),x={...copy(q),id:token('c')}
 if(q.job)x.minutes=0
 g.cards.splice(i+1,0,x);choose(g.id,x.id)
},'已复制卡片')
H.wTray=()=>{
 dialog('待选区',sub(where()+' · 确认加入后才进入教序。')+
 (S().tray.map(q=>row(title(B(),q),q.kind+' · '+(q.refs.map(x=>x.label).join('、')||'待安排'),
 T('plus','加入此处','wRestoreCard',{id:q.id},'soft')+T('cross','移除','wDropCard',{id:q.id,confirmText:'只移除这张待选卡，原件和交稿仍保留。'},'text'))).join('')||sub('暂时没有待选内容。'))+
 ((V().draft.clips||[]).length?'<h3>原有整课摘录</h3>'+V().draft.clips.map(t=>row(t.kind,t.body||'原始片段',T('cross','断开整课引用','wUnclip',{id:t.id},'text'))).join(''):''))
}
H.wUnclip=({id})=>{if(K.edits.before('publish',{}))return fail('请先保存当前草稿。');return send('unlinkClip',{id})}
H.wRestoreCard=({id})=>{
 if(!promptEmpty())return
 edit(()=>{const q=list(S().tray,id);S().tray=S().tray.filter(x=>x.id!==id);position().cards.push(q);choose(stage().id,id)},'已加入当前环节')
}
H.wDropCard=({id})=>edit(()=>{
 S().tray=S().tray.filter(x=>x.id!==id)
 S().jobs=S().jobs.filter(j=>[...P.cards(B()),...S().tray].some(q=>q.job===j.id))
},'已移除待选卡')


let draft,anchor='',localProposal
const choices=(k='')=>{
 const v=V(),rs=U.refs(v),ns=U.usableNodes(v)
 if(k==='知识点')return ns
 if(k==='章节')return rs.filter(x=>!x.part&&!['视频','音频'].includes(list(v.resources,x.id)?.format))
 if(['视频','音频'].includes(k))return rs.filter(x=>list(v.resources,x.id)?.format===k)
 if(k==='文档')return rs.filter(x=>!['视频','音频'].includes(list(v.resources,x.id)?.format))
 return [...rs,...ns]
}
function cardPicker({after='',all=false}={}){
 if(!promptEmpty())return
 anchor=after
 const quick=['视频','文档','知识点','主题讨论','作业','自测']
 const group=(name,items)=>'<h3>'+E(name)+'</h3><div class="w-types">'+items.map(kind=>T('',kind,'wKind',{kind},kind==='作业'?'soft':'')).join('')+'</div>'
 const list=P.menu.map(([name,t])=>group(name,t.split(' '))).join('')
 dialog('添加内容',sub('插入位置　'+where()+(after?' › '+title(B(),find(after).q)+'之后':' › 末尾'))+
  (all?'':group('常用',quick))+list+
 end(T('plus','自定义','wKind',{kind:'自定义'}),T('lock','教师提醒','wKind',{kind:'教师提醒'}),T('layers','待选区','wTray'))+
 sub('线上课堂、考试、AI 与仿真等未接入的工具，可记录手工步骤和备用办法。'),'w-tools')
}
H.wAdd=cardPicker
H.wKind=({kind})=>{
 if(publicGroups.includes(kind))return kind==='作业'?chooseJob():newWork(kind)
 if(['视频','音频','文档','章节','知识点','电子书'].includes(kind)){
  const pool=choices(kind)
  const modules=kind==='章节'?M.modulesOf(V().draft):[]
  dialog('选择'+kind,sub(where()+' · 选定后可调整具体用法。')+
    modules.map(t=>row(t.title,'课程设计 · '+t.mode,T('plus','选用章节','wChapter',{id:t.id},'soft'))).join('')+
    (pool.map(x=>row(x.label,[x.range||'',x.kind==='node'?'课程图谱':x.study?'可自学':x.display?'仅投屏':'教师私有','V'+x.version].filter(Boolean).join(' · '),
      T('plus','选用','wPickRef',{ref:x,kind,after:anchor},'soft'))).join('')||sub('本课没有可用的此类资料。'))+
    end(T('lfPrevious','返回','wAdd',{after:anchor}),T('edit','手写教学步骤','wManual',{kind})))
  return
 }
 H.wManual({kind})
}
H.wChapter=({id})=>{
 const x=M.modulesOf(V().draft).find(t=>t.id===id)
 startCard({kind:'章节',title:x.title,text:'阅读「'+x.title+'」，标出与本课任务相关的内容。',note:'课程标准模块 · '+x.id})
}
H.wManual=({kind})=>startCard({kind,title:custom.includes(kind)?kind+' · 手工步骤':'',to:kind==='教师提醒'?'private':'study'})
function pickRef(ref,kind='',after=''){
 if(!promptEmpty())return
 anchor=after
 const {f,part}=P.findRef(V(),ref)
 const k=kind||(ref.kind==='node'?'知识点':P.kinds.includes(f?.format)?f.format:'文档')
 if(!$('[data-a="wPickRef"]')&&!f)return fail('所选资源已变化。')
 if(f?.parts&&!ref.part){
  dialog('选择具体片段',sub(where())+f.parts.map(x=>row(x.title,x.range+' · '+(x.study?'可自学':'仅投屏'),
    T('plus','选用','wPickRef',{ref:P.reference(V(),f.id,x.id),kind:k,after},'soft'))).join(''));return
 }
 startCard({kind:k,title:ref.label.slice(0,110),text:'',refs:[copy(ref)],to:ref.study?'study':ref.display?'screen':'private'})
}
U.pickRef=pickRef
H.wPickRef=({ref,kind,after})=>pickRef(ref,kind,after)
function startCard(values={},job=null,existing='',stepId='',isLink=false){
 if(!existing&&!promptEmpty())return
 const q=existing?copy(find(existing).q):defaultCard(values.kind||'自定义',values.title||'',values.text||'',values)
 if(job){q.job=job.id;q.kind=job.kind;q.title=job.title;q.to='study'}
 draft={key:state().key,q,j:job?copy(job):null,existing,step:stepId||state().focus,after:existing?'':anchor,isLink}
 anchor=''
 editCard()
}
H.wEdit=({id})=>{
 const {q,g}=find(id)
 if(!q)return fail('卡片已变化。')
 choose(g.id,id);paint()
 startCard({},jobOf(B(),q)||null,id,g.id)
}
function captureCard(p){
 const {q,j}=draft
 q.minutes=+p.minutes;q.note=p.note||'';q.parallel=p.parallel||''
 if(p.step)draft.step=p.step
 if(j){
  fill(j,p,['title','text','criteria','mode','open','depends'])
  if(!draft.isLink&&p.text!=null){j.text=A.alignSheet(j.text,!!p.independent);j.percent=j.mode==='group'?+(p.percent??j.percent):100;j.graded=!!p.graded;j.independent=!!p.independent}
  q.title=j.title
 }else{
  fill(q,p,['title','text'])
  q.to=p.audience||q.to
 }
 q.refs.forEach((ref,i)=>{
  if(p['start'+i]!=null||p['end'+i]!=null){
   const a=p['start'+i],z=p['end'+i]
   if(a||z){ref.start=a?Number(a)-1:0;ref.end=z?Number(z):String(P.findRef(V(),ref).part?.content||ref.excerpt||'').length}
   else{delete ref.start;delete ref.end}
  }
  if(p['page'+i])ref.page=Number(p['page'+i]);else delete ref.page
 })
}
function captureVisible(){
 const f=$('#modal form[data-action="wApply"]')
 if(!f)return
 const p=Object.fromEntries(new FormData(f))
 for(const x of f.querySelectorAll('input[type=checkbox][name]'))p[x.name]=x.checked
 captureCard(p)
}
function refRow(ref,i){
 const {f,part}=P.findRef(V(),ref)
 const text=ref.kind==='node'?ref.excerpt:part?.content||''
 const n=ref.kind==='node'?'课程图谱':f?.format||'资料库'
 const valid=!P.reason(M,V(),V().klass,ref,'private')
 const access=P.reason(M,V(),V().klass,ref,draft.q.to)
 const limits=part?.asset?sub('按整份文件提供。页码仅用于定位，需节选时请先单独制作文件。')+(valid?'<div data-w-media="'+E(part.asset.id)+'"></div>':''):text&&!ref.part?grid(input('start'+i,'起始字符（从 1 起）',ref.start==null?'':ref.start+1,'number',7,false),input('end'+i,'结束字符（含）',ref.end||'','number',7,false)):''
 return '<article class="w-reference">'+line(badge(n),'<b>'+E(ref.label)+'</b>',badge('V'+ref.version),action('cross','移除引用 '+ref.label,'wForgetRef',{i}))+
 (access?para(access,'warn'):'')+sub([ref.range,ref.study?'可自学':ref.display?'仅投屏':'教师私有'].filter(Boolean).join(' · '))+
 (!valid?sub('源材料失效，请移除或替换。'):'<details><summary>查看出处与使用范围</summary>'+para(text)+sub(f.source||'')+
 (['PPT','PDF','Word'].includes(f?.format)?input('page'+i,'页码定位提示',ref.page||'','number',4,false):'')+limits+'</details>')+'</article>'
}
function editCard(){
 const {q,j,existing,step,after,isLink}=draft,h=existing?'编辑卡片':isLink?'关联到当前环节':'添加'+(j?.kind||q.kind)
 const multiple=j?P.cards(B()).filter(t=>t.job===j.id).length:0
 const issued=j&&V().deliveries.some(x=>x.key===j.id)
 const readonly=j&&(isLink||issued)
 const candidates=jobs(B()).filter(t=>t.id!==j?.id)
 const text=j&&readonly?card(j.title,para(j.text)+sub(j.criteria)+line(badge(j.mode==='group'?'小组提交':'个人提交'),badge(j.open==='teacher'?'教师开放':'发布后开放'),badge(j.graded?'计分':'不计分'))+
 sub('多个入口共用提交版本与评价。变更已发要求，请另发练习。')):input('title','标题',j?.title??q.title,'text',110)+
  area2('text',j?'任务要求':q.kind==='链接'?'链接地址或使用说明':'内容与操作要求',j?.text??q.text,j?3200:3500,!!j,3)
 const settings=j&&!readonly?area2('criteria','公开评价依据',j.criteria,1000)+grid(select('mode','提交方式',[['solo','个人'],['group','小组']],j.mode),select('open','何时开放',[['teacher','等教师开放'],['now','随发布开放']],j.open))+
  line(check('graded','纳入本课成绩',j.graded),check('independent','独立验证 · 不给提示、不投屏',j.independent))+
  grid(number('percent','小组同分占比（%）',j.percent??100,100),select('depends','提交后方可进入',[['','无前置条件'],...candidates.map(t=>[t.id,t.title])],j.depends))+
  sub('小组作业可按个人贡献区分成绩。选 100 表示全组同分。个人作业按个人成绩计算。'):''
 const body=line(badge(q.kind),badge(existing?'原卡更新':after?'指定卡后':'环节末尾'),j&&multiple?badge('已有 '+multiple+' 个入口','g'):'')+
  (custom.includes(q.kind)?para('本机仅记录手工步骤。此处不会启动外部工具、签到、问卷或正式考试。','warn'):'')+
  grid(select('step','所在环节',stepOptions(),step),number('minutes','安排时间（分钟，0 表示不另计时）',q.minutes))+
  text+settings+(j?'':select('audience','可见范围',q.kind==='教师提醒'?[['private','仅教师']]:Object.entries(P.targets),q.to))+
  (j&&multiple>1&&!readonly?para('修改任务要求会同步本草稿内指向它的其他入口。','warn'):'')+
  q.refs.map(refRow).join('')+
  line(T('clip','添加引用','wAttach',{},'soft'),sub('只引用选用范围，系统会再次检查授权。'))+
  '<details'+(q.note||q.parallel?' open':'')+'><summary>教师私注与并行计时</summary>'+
  area2('note','备课提示 · 学生和大屏均不可见',q.note)+input('parallel','并行组名 · 同名卡按最长用时计',q.parallel,'text',20,false)+'</details>'+
  end(T('','取消','close'),!existing?T('layers','放进待选区','wStash'):'',K.submit(existing?'应用修改':isLink?'关联到当前环节':'加入当前环节','tick'))
 dialog(h,form('wApply',body,'',{},'w-edit-form')+(existing?end(T('more','更多操作','wMore',{id:q.id},'text'),j?T('plus','另发练习','wDuplicate',{id:q.id}):'',T('cross','移回待选区','wMove',{id:q.id,step:'tray'},'text')):''),'w-wide')
 $('#modal form[data-action="wApply"]').addEventListener('change',e=>{
  if(e.target.name==='independent'&&e.target.checked){
   const text=e.target.form.elements.namedItem('text')
   if(text)text.value=A.alignSheet(text.value,true)
  }
  if(e.target.name==='audience'){
   captureVisible()
   const errors=q.refs.map(x=>P.reason(M,V(),V().klass,x,q.to)).filter(Boolean)
   if(errors.length)fail(errors.join(' · ')+'。可先存草稿，发布前需处理。')
   else $('#modal [role=alert]')?.remove()
  }
 })
}
H.wForgetRef=({i})=>{captureVisible();draft.q.refs.splice(i,1);editCard()}
H.wAttach=()=>{
 captureVisible()
 dialog('为当前卡片添加引用',sub('选择图谱点或资料，返回编辑后再确认。')+T('lfPrevious','返回卡片','wResumeCard')+
 choices().map(r=>row(r.label,[r.range,r.kind==='node'?'图谱':r.study?'可自学':r.display?'仅投屏':'教师私用'].filter(Boolean).join(' · '),
 T('plus','引用','wAttachRef',{ref:r},'soft'))).join(''))
}
H.wAttachRef=({ref})=>{draft.q.refs.push(ref);editCard()}
H.wResumeCard=()=>editCard()
function applyCard(p,tray=false){
 if(!draft||draft.key!==state().key)return fail('课次已切换。')
 captureCard(p)
 const {q,j,existing,step,after}=draft
 const done=edit(b=>{
  const dest=slot(b,step)
  if(!dest)throw Error('请先选择环节。')
  if(j){
   const prior=list(S().jobs,j.id)
   if(prior)Object.assign(prior,copy(j));else S().jobs.push(copy(j))
  }
  if(existing){
   const {g,q:old}=find(existing)
   if(!g)throw Error('原卡已变更。')
   const i=g.cards.indexOf(old)
   if(g===dest)g.cards[i]=copy(q)
   else{g.cards.splice(i,1);dest.cards.push(copy(q))}
  }else if(tray)S().tray.push(copy(q))
  else{
   const i=after?dest.cards.findIndex(x=>x.id===after):-1
   if(after&&i<0&&find(after).g===dest)throw Error('插入位置已变更。')
   dest.cards.splice(i<0?dest.cards.length:i+1,0,copy(q))
  }
  if(!tray)choose(step,q.id)
 },tray?'已暂存到待选区':existing?'已更新当前卡片':j?'已关联本次任务':'已加入教学顺序')
 if(done){draft=null;if(!tray)jumpTo(step,q.id)}
}
H.wApply=p=>applyCard(p)
H.wStash=(_,button)=>{
 const f=button.form
 if(!f.reportValidity())return
 const p=Object.fromEntries(new FormData(f))
 for(const q of f.querySelectorAll('input[type=checkbox][name]'))p[q.name]=q.checked
 applyCard(p,true)
}
function newWork(kind='作业',values={},minutes=0){
 const j={id:token('j'),title:'',text:'',kind,mode:kind==='分组任务'?'group':'solo',criteria:'',graded:kind==='作业',percent:100,open:'teacher',
  independent:kind==='自测',depends:'',...values}
 startCard({minutes},j)
}
function linkJob(j,separate=false){
 if(separate)return newWork(j.kind,{...copy(j),id:token('j'),depends:'',graded:false})
 startCard({},j,'','',true)
}
U.linkJob=linkJob
H.wNewWork=()=>newWork()
H.wLink=({key})=>linkJob(list(S().jobs,key))
H.wDelivery=({id})=>linkJob(list(V().deliveries,id).job)
H.wFromTemplate=({id})=>linkJob(list(V().workTemplates,id).job,true)
H.wDuplicate=({id})=>{
 const {g,q}=find(id)
 choose(g.id,id);anchor=id
 const j=jobOf(B(),q)
 newWork(j.kind,{...copy(j),id:token('j'),title:(j.title.slice(0,100)+' · 再练'),depends:'',graded:false})
}
function chooseJob(view='same'){
 const v=V(),b=B()
 const existing=jobs(b).filter(t=>['作业','分组任务'].includes(t.kind))
 const recordList=v.deliveries.filter(x=>x.classId===v.classId&&!list(existing,x.key)&&['作业','分组任务'].includes(x.job.kind))
 const same=existing.map(j=>row(j.title,(j.mode==='group'?'小组':'个人')+' · '+P.cards(b).filter(x=>x.job===j.id).length+' 个入口',T('link','关联','wLink',{key:j.id},'soft'))).join('')+
 recordList.map(d=>row(d.job.title,d.lesson+' · '+v.klass.name,T('link','关联','wDelivery',{id:d.id},'soft'))).join('')
 const templates=v.workTemplates.map(t=>row(t.job.title,t.job.text,T('plus','用模板另发','wFromTemplate',{id:t.id},'soft'))).join('')
 dialog('关联作业',sub('插入位置　'+where()+(anchor?' › '+title(b,find(anchor).q)+'之后':''))+
 line(T('link','关联已有作业','wChoose',{view:'same'},view==='same'?'w-on':''),T('layers','用模板另发','wChoose',{view:'new'},view==='new'?'w-on':''),T('plus','新建作业','wNewWork',{},'primary'))+
 (view==='same'?(same||sub('本班暂无可关联作业。')):(templates||sub('还没有模板，可现场新建。')))+
 '<div class="w-info">'+(view==='same'?'同一班级、同一任务共用提交记录、开放条件和评价。多个入口只收一份。':'新练习有独立回执，默认不计分，不复制原班分组、作品和成绩。')+'</div>'+
 end(T('edit','用本课实践要求新建','wTaskBrief')))
}
H.wChoose=({view})=>chooseJob(view)
H.wTaskBrief=()=>newWork('作业',{title:B().lesson,text:B().task})
H.wTemplate=async({id})=>{
 if(K.edits.before('publish',{}))return fail('请先保存课次，再将这份作业存为可复用模板。')
 await send('studio.template',{id,planId:V().planId},'','已在资源中心保存为作业模板')
}


const A=globalThis.TeachAssist
let pendingPlan=null,coachTicket=0
const currentPlan=t=>t&&state()?.key===t.key&&V().revision===t.rev&&JSON.stringify(B())===t.draft&&!$('#modal .modalSync')
H.wCoach=async()=>{
 const ticket=++coachTicket
 const scope=$('#w-scope')?.value||'',req=$('#w-question')?.value.trim()||''
 if(!['*','@'].includes(scope))return H.wSuggest()
 if(scope==='@'&&!stage())return fail('请先选择一个教学环节。')
 const active=state(),v=V(),origin=v.unitOrigin,step=stage()?.id
 const stale=origin&&origin.scope!=='general'&&origin.scope!==v.classId
 if(stale)return fail('该单元属于其他教学班，请切回原班核对学情。')
 const steps=scope==='*'?B().lessonFlow.steps:[stage()]
 let m=null,warning=''
 // A direct link to the lesson has no survey or collection widget to load the
 // agent configuration. Bind each preview to the version returned here.
 if(steps.length>24)warning='本机可为全部环节起草。调用模型时，请改选本环节建议。'
 else if(K.agent?.enabled()){
  try{m=await K.agent.refresh()}catch{warning='暂时无法读取本机模型设置。可先使用本机规则，或关闭后重试。'}
  if(ticket!==coachTicket||K.page!=='prep'||!K.agent?.enabled()||state()!==active||stage()?.id!==step||$('#modal')?.open)return
 }
 const pick=m?.canModel&&m.config?.model?.name?m.config.model:null
 const options=[['','本机规则 · 不外发'],...(pick?[pick.name,...pick.alternatives||[]].map(n=>[n,n]):[])]
 const request=req||'按目标安排师生活动，加入分步示范、同伴互评与独立验证。'
 pendingPlan={key:state().key,rev:v.revision,draft:JSON.stringify(B()),steps:copy(steps),ids:steps.map(t=>t.id),address:pick?.base,configRevision:m?.config?.revision}
 dialog('智能备课 · '+(scope==='*'?'整课 '+steps.length+' 个环节':stage().title),
  sub(origin?origin.label+' · 单元 V'+origin.rev+' · '+(origin.basisLabel||'以单元设计为依据'):'按当前课次和流程拟稿。可先从单元设计转入课次。')+
  form('wPlanInput',area('request','本次要求',request,500,true,3)+select('model','起草方式',options,'')+
   sub('本机按环节类型、分步示范、同伴互评等规则起草，可参考教师已选的本班支持。使用模型前将展示待发送文字。')+
   (warning?sub(warning):'')+
   (!pick&&!warning&&K.agent?.enabled()?T('tune','配置模型 API','agConfig',{tab:'model'},'text'):'')+
   sub('建议默认只勾选空白项，保留每个环节的标题、时长、卡片和作业。'),'下一步'))
}
H.wPlanInput=p=>{
 const t=pendingPlan
 if(!currentPlan(t))return fail('已切换课次，请重新生成建议。')
 t.model=p.model
 if(!p.model){
  t.results=A.local(B(),t.steps,p.request,V().unitOrigin)
  return reviewPlan(t)
 }
 if(!t.address)return fail('请先保存可用的模型设置。')
 t.packet=A.packet(B(),t.ids,p.request)
 dialog('确认本次模型调用',row(p.model,t.address)+sub('下方是本次发送的全部教学内容，另附固定备课格式指令。不自动发送答卷、名单、教师备注、标准答案或素材。请确认文字可交给该服务。')+
  '<div class="w-proposal"><pre>'+E(JSON.stringify(t.packet,null,2))+'</pre></div>'+
  end(T('','取消','close'),T('sendUp','确认并调用一次','wPlanSend',{},'primary')))
}
H.wPlanSend=async()=>{
 const t=pendingPlan
 if(!currentPlan(t)||!t.model||t.running)return fail('请重新核对本次请求。')
 const api=K.agent
 if(!api?.enabled())return fail('请从本机教师服务打开。')
 const ctl=new AbortController()
 t.running=ctl
 dialog('正在起草',para('正在用 '+t.model+' 为 '+t.ids.length+' 个环节准备建议。')+sub('返回后仍需逐项确认。取消不会撤销已产生的服务费用。')+T('','取消','wPlanCancel'))
 const modal=$('#modal'),onClose=()=>ctl.abort()
 modal.addEventListener('close',onClose,{once:true})
 try{
  const out=await api.api('prep-suggest',{course:V().course,model:t.model,address:t.address,revision:t.configRevision,packet:t.packet,approved:true,consented:true},null,ctl.signal)
  if(ctl.signal.aborted||!modal.open||t!==pendingPlan)return
  if(!currentPlan(t))return fail('本班或课次已更新，未覆盖任何文字。请刷新后重新起草。')
  t.results=out.suggestions
  reviewPlan(t)
 }catch(e){
  if(!ctl.signal.aborted&&modal.open)dialog('本次未生成建议',para(e.message)+sub('原课次保持不变。')+T('ai','改用本机规则','wPlanLocal',{},'soft'))
 }finally{modal.removeEventListener('close',onClose);t.running=null}
}
H.wPlanCancel=()=>{pendingPlan?.running?.abort();close()}
H.wPlanLocal=()=>H.wPlanInput({model:'',request:pendingPlan.packet.request})
function reviewPlan(t){
 const body=t.steps.map((x,i)=>'<section class="w-proposal"><h3>'+E(x.code+' · '+x.title+'　'+x.minutes+' 分钟')+'</h3>'+
  Object.entries(A.fields).map(([key,label])=>{
   const name=key+i,existing=x[key]
   return '<div class="w-choice">'+check('use'+name,'采用'+label+(!existing?' · 原为空白':' · 已有内容'),!existing)+
    (existing?'<details><summary>对照原文</summary>'+para(existing)+'</details>':'')+
    area2(name,'建议稿',t.results[i][key],['teacher','student'].includes(key)?800:420,false,2)+'</div>'
  }).join('')+'</section>').join('')
 dialog('核对备课建议',sub((t.model||'本机规则')+' · 共 '+t.steps.length+' 个环节。可改写每一项。勾选后只写入教师草稿，保存前可撤销。')+
  form('wPlanApply',actionsForPlan()+body+actionsForPlan(),'采用勾选内容'),'w-wide')
}
function actionsForPlan(){
 return line(T('tick','全选建议','wPlanPick',{kind:'all'},'soft'),T('edit','仅补空白','wPlanPick',{kind:'blank'},'text'),T('','取消选择','wPlanPick',{kind:'none'},'text'))
}
H.wPlanPick=({kind})=>{
 pendingPlan.steps.forEach((x,i)=>Object.keys(A.fields).forEach(k=>{
  const input=$('dialog [name="use'+k+i+'"]')
  if(input)input.checked=kind==='all'||kind==='blank'&&!x[k]
 }))
}
H.wPlanApply=p=>{
 const t=pendingPlan
 if(!currentPlan(t))return fail('草稿有更新，请重新核对。')
 const items=t.steps.map((x,i)=>Object.fromEntries(Object.keys(A.fields).filter(k=>p['use'+k+i]).map(k=>[k,p[k+i]])))
 const count=items.reduce((sum,row)=>sum+Object.keys(row).length,0)
 if(!count)return fail('请勾选要采用的内容。')
 const next=A.apply(B(),t.ids,items)
 if(edit(b=>{b.lessonFlow=next.lessonFlow;state().question=''},'已采用 '+count+' 项，保存前可撤销'))pendingPlan=null
}
H.wSheet=()=>{
 if(!promptEmpty())return
 const b=B(),t=stage(),origin=V().unitOrigin
 const independent=/独立|后测|P3/.test(t.title+t.code)
 dialog('编制学生任务单',sub(t.code+' · '+t.title+'　下一步选择交付方式与开放条件。任务单正文会对学生可见。')+
  form('wSheetNext',input('title','任务名称',(t.title+' · '+b.lesson).slice(0,110),'text',110)+
   area2('task','任务要求',(b.task||t.student).slice(0,1400),1400,true,3)+
   area2('product','交付形式',(b.studio.product||'作品和个人说明').slice(0,420),420,true)+
   area2('evidence','过程证据','保留初次判断、关键修改与前后对照。',420,true)+
   area2('criteria','公开量规','核对成果是否符合目标、操作依据是否明确、修改是否有证据。',800,true)+
   grid(number('minutes','建议用时',Math.max(1,t.minutes),2000,1),select('level','AI 辅助上限',A.levels.map((x,i)=>[i,'L'+i+' · '+x]),independent?0:2))+
   check('independent','独立验证 · 强制 L0，不提供提示',independent)+
   sub('辅助级别会写入任务单。无法监测学生在外部工具中的使用。')+
   (origin?.rubric?'<details><summary>单元评价依据 · 仅供教师核对</summary>'+para(origin.rubric)+'</details>':''),
   '预览作业卡',{step:t.id}))
}
H.wSheetNext=p=>{
 if(p.step!==stage()?.id)return fail('当前环节已变化。')
 const {minutes,...sheet}=A.taskSheet(p)
 newWork(p.independent?'自测':'作业',{...sheet,open:'teacher',graded:false},minutes)
}
H.wSuggest=()=>{
 const id=$('#w-scope')?.value||'',q=list(position()?.cards,id),req=$('#w-question')?.value.trim(),t=stage()
 if(!t)return fail('请先选择环节。')
 if(!req)return fail('请先写下备课要求。')
 if(q?.job)return fail('请从作业卡调整任务要求。')
 const text=q?q.text:t.teacher
 const scope=q?q.title:t.title+' · 教师活动'
 const support=/示范|跟|模仿|演一遍|演示/.test(req)?'先完整示范一遍，第二遍在关键动作处停下。请学生跟做，并说出自己调整的位置。':
 /简|短|精炼/.test(req)?(text.split(/[。！？\n]/).filter(Boolean)[0]?.slice(0,90)||'请说出一个可验证的观察。')+'。':
 /比较|对比|互评/.test(req)?'先独立观察，再与同伴交换判断。指出一个具体差异和一条画面依据。':
 /提问|问题|追问/.test(req)?'请先给出你的判断。你看到了什么？如果改变其中一个条件，判断还成立吗？':
 '本轮要求　'+req
 const next=/简|短|精炼/.test(req)?support:[text,support].filter(Boolean).join('\n')
 localProposal={key:state().key,id,step:t.id,base:JSON.stringify(B()),rev:V().revision}
 dialog('预览建议 · 本机模板',line(badge(t.code),badge(scope),badge('仅当前一项','g'))+
 row('依据','当前文字与输入要求。未调用外部模型。')+row('原文',text||'尚未填写')+
 form('wApplyProposal',area2('text','建议稿 · 可以继续改',next,q?3500:800,true,5)+
 sub('只更新此处文字。保留其他环节、时长、引用、开放条件和作业规则。')+end(T('','放弃','close'),K.submit('采纳本条','tick'))))
}
H.wApplyProposal=p=>{
 const a=localProposal
 if(!a||a.key!==state().key||a.rev!==V().revision||a.base!==JSON.stringify(B())||$('#modal .modalSync'))return fail('草稿或本机记录已经变化，请重新预览建议。')
 edit(()=>{
  if(a.id)find(a.id).q.text=p.text
  else stageOf(a.step).teacher=p.text
  state().question=''
 },'仅采纳当前一条')
}
function media(m){
 const graphic=m.art==='axis'?axis(true):m.art?film(false,m.art==='bookB'?1:0):''
 const meta=[m.range,m.page?'第 '+m.page+' 页':'',m.version?'V'+m.version:'',m.art?'示意分镜':''].filter(Boolean)
 return '<div class="w-media">'+(graphic?'<figure>'+graphic+'</figure>':'')+
 '<div><b>'+E(m.title)+'</b>'+sub(meta.join(' · '))+para(m.text||'')+(m.asset?'<div data-w-media="'+E(m.asset.id)+'"></div>':'')+'</div></div>'
}
function cardContent(q){
 if(!q)return sub('当前范围没有可展示内容。')
 const description=q.locked?sub(q.reason):para(q.text||'')+(q.criteria?sub('评价依据　'+q.criteria):'')+(q.refs||[]).map(media).join('')
 const url=q.kind==='链接'&&/^https?:\/\/[^\s]*$/i.test(q.text)?K.link('打开链接',q.text,'link'):''
 return '<article class="w-public">'+line(badge(q.kind),'<b>'+E(q.title)+'</b>',q.locked?badge('未开放','warn'):'')+description+url+'</article>'
}
U.media=media;U.cardContent=cardContent
function inspectPreview({id='',klass='',phase='before',step=''}={}){
 const b=B(),v=V(),t=stageOf(step||find(id).g?.id||state().focus)||steps(b,'课中')[0]
 const active=list(v.classes,klass)||v.klass||{id:'',name:'未选班',members:[]}
 const g=slot(b,t.id),q=list(g.cards,id)||list(g.cards,state().selected)||g.cards[0]
 const report=P.inspect(M,v,active,b)
 const at=new Date().toISOString()
 const draw=(card,dest)=>{
  const j=jobOf(b,card)
  return P.publicCard(M,v,active,b,card,dest,at,'',j?{id:j.id,open:(!j.depends&&j.open==='now')||phase==='open',reason:'等待教师开放'}:null)
 }
 const items=g.cards.map(t=>draw(t,'study')).filter(Boolean),screen=q&&draw(q,'screen')
 const notices=[]
 if(g.cards.some(t=>t.to==='screen'))notices.push('仅投屏的材料不会出现在学生端。')
 if(g.cards.some(t=>t.to==='private'))notices.push('教师自用卡不对学生和大屏显示。')
 if(g.cards.some(t=>jobOf(b,t)?.depends))notices.push('有前置要求的任务只在个人端按条件显示。')
 if(g.cards.some(t=>jobOf(b,t)?.independent))notices.push('独立验证不投屏，开放前隐藏题面。')
 if(!active.id)notices.push('未选班，实际许可须在选班后核对。')
 const setup=grid(select('klass','预览班级',v.classes.map(x=>[x.id,x.name]),active.id),select('phase','假设时点',[['before','发布后 · 教师尚未开放'],['open','教师已开放 · 条件已满足']],phase))+
 grid(select('step','预览环节',stepOptions(),t.id),select('id','大屏选中卡片',g.cards.map(x=>[x.id,title(b,x)]),q?.id||''))
 dialog('学生与大屏预览',sub(b.lesson+' · 当前草稿 · 不产生发放或作答')+'<div class="w-preview-pick">'+setup+'</div>'+
 '<div class="w-views"><div><h3>'+ic('phone')+' 学生设备</h3><div class="w-learner">'+(items.map(cardContent).join('')||sub('此环节暂无学生可见卡片。'))+'</div></div>'+
 '<div><h3>'+ic('screen')+' 公共大屏</h3><div class="w-cast">'+(screen?cardContent(screen):para('等待教师选择可投屏内容。'))+'</div></div></div>'+
 '<div class="w-info"><b>教师核对</b>'+para('课内 '+time(b)+' 分钟 · '+report.works+' 项作业 · '+report.placements+' 个作答入口。'+notices.join(''))+
 report.blocked.map(x=>row(x.msg,'',x.card?T('edit','定位处理','wResolve',{id:x.card},'soft'):'')).join('')+report.tips.map(sub).join('')+'</div>'+
 end(T('lfPrevious','返回编辑','close'),T('send','发布检查','preview',{},'primary')),'w-preview')
 const box=$('.w-preview-pick')
 box.onchange=e=>inspectPreview(Object.fromEntries([...box.querySelectorAll('select')].map(x=>[x.name,e.target.name==='step'&&x.name==='id'?'':x.value])))
}
H.wPreview=inspectPreview
H.wResolve=({id})=>{
 const b=K.view.draft
 if(!state()||K.page!=='prep'){
  const g=b.studio?.slots.find(x=>list(x.cards,id))
  if(g)return U.bring({step:g.id})
  return K.jump('prep')
 }
 const result=find(id)
 if(!result.q)return fail('卡片已变化。')
 close();jumpTo(result.g.id,id);H.wEdit({id})
}
const preview=H.preview
H.preview=()=>{
 if(state()&&K.page==='prep'&&K.edits.before('publish',{}))return dialog('先保存当前草稿',sub('发布检查使用已保存版本。保存后仍需选班并确认，不会立即发布。')+
  end(T('','回到编辑','close'),T('save2','保存并检查','wSaveCheck',{},'primary')))
 if(state()&&K.page==='prep'&&!V().draft.studio)return dialog('保存教学顺序',sub('本课尚未保存卡片版草稿。保存后再核对可见内容。')+end(T('','返回','close'),T('save2','保存并检查','wSaveCheck',{},'primary')))
 return preview()
}
H.wSaveCheck=async()=>{if(await U.save())preview()}
U.release=(v,src,groups,due)=>{
 const b=src?v.studioBooks?.[src.id]:v.draft
 if(!b?.studio)return null
 const result=groups.map(k=>({k,report:P.inspect(M,v,k,b,new Date().toISOString(),src?.due||due,src?.planId||v.planId)}))
 return {blocked:result.some(x=>x.report.blocked.length),html:
  card('教学顺序与作业',line(badge('课内 '+time(b)+' 分钟'),badge('课前 '+time(b,'课前')+' 分钟'),badge('课后 '+time(b,'课后')+' 分钟'))+
  result.map(({k,report:r})=>row(k.name+' · '+r.works+' 项作业',r.placements+' 个参与入口，新增 '+r.added+' 项任务，沿用 '+r.reused+' 项。')+
   r.tips.map(t=>para(t,'warn')).join('')+r.blocked.map(x=>row(x.msg,'',!src&&x.card?T('edit','定位处理','wResolve',{id:x.card},'soft'):tag('须处理','amber'))).join('')).join('')+
  '<details><summary>查看实际发放清单</summary>'+jobs(b).map(j=>row(j.title,[j.mode==='group'?'小组':'个人',j.kind,j.graded?'计分':'不计分',j.open==='now'?'立即开放':'教师另开'].join(' · '))).join('')+'</details>'+
  sub('待选区、教师私注、备课依据不下发。课内任务需按设置另行开放。'))}
}
U.transfer=(v,id,scope)=>{
 const existing=Object.entries(v.origins||{}).filter(([key,o])=>o.id===id&&o.scope===scope&&(key===v.planId||list(v.plans,key)))
 return existing.length?card('已有同一单元的备课稿',existing.map(([key,o])=>row((key===v.planId?v.draft:list(v.plans,key).body).lesson,'转自设计 V'+o.rev,
  T('arrow','继续原稿','wContinue',{id:key},'soft'))).join('')+sub('继续原稿保留原备课内容。保存并新建会保留旧稿，另建课次。')):''
}
U.references=(v,file)=>{
 const b=v.draft
 if(!b.studio)return ''
 return b.studio.slots.flatMap(g=>g.cards.filter(q=>q.refs.some(x=>!file||x.id===file.id)).map(q=>{
  const t=list(b.lessonFlow.steps,g.id)
  return row(title(b,q),g.phase+' · '+t.code+' '+t.title+' · '+P.targets[q.to],T('arrow','回到环节','wFromLib',{step:t.id},'soft'))
 })).join('')
}
H.wFromLib=p=>U.bring(p)
H.wSelectFile=({id})=>U.bring({ref:P.reference(K.view,id)})
H.wSelectNode=({id})=>U.bring({ref:P.reference(K.view,id,'','node')})
})(globalThis.Kickoff,globalThis.PrepCore,globalThis.LessonFlow,globalThis.Kickoff.studio)
