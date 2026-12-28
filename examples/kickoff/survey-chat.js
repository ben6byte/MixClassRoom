'use strict'
// One in-memory composer per teacher/draft. Only the loopback profile owns an API client.
;(function(K){
const Q=typeof module==='object'&&module.exports?require('./questionnaire.js'):globalThis.MixSurvey
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const uid=()=>'q'+crypto.randomUUID().replaceAll('-','').slice(0,15)
function numberAt(plan,q){
 return q.type==='section'?'分节':'第 '+plan.items.slice(0,plan.items.indexOf(q)+1).filter(x=>x.type!=='section').length+' 题'
}
function differences(before,after){
 const rows=[],left=new Map(before.items.map(q=>[q.id,q])),right=new Map(after.items.map(q=>[q.id,q]))
 const sameOrder=before.items.filter(q=>right.has(q.id)),common=after.items.filter(q=>left.has(q.id))
 // Keep a longest common subsequence so inserting one question does not mark its neighbours as moved.
 const seq=[]
 for(const q of common){
  const pos=sameOrder.findIndex(x=>x.id===q.id)
  let i=seq.findIndex(s=>s.at(-1)>=pos)
  if(i<0)i=seq.length
  seq[i]=[...(seq[i-1]||[]),pos]
 }
 const kept=new Set((seq.at(-1)||[]).map(i=>sameOrder[i].id))
 for(const k of ['title','intro'])if(before[k]!==after[k])rows.push({kind:k==='title'?'问卷标题':'问卷说明',old:before[k],value:after[k]})
 for(const old of before.items)if(!right.has(old.id))rows.push({kind:'删除',old})
 for(const value of after.items){
  const old=left.get(value.id),moved=old&&!kept.has(value.id)
  if(!old||moved||!equal(old,value))rows.push({kind:!old?'新增':moved?(equal(old,value)?'移动':'移动并修改'):'修改',old,value})
 }
 return rows
}
const templates={ai:'AI 应用能力',habit:'学习习惯与模式',feedback:'课后反馈',entry:'课程基础'}
function quickEdit(plan,input,focus,draft,template){
 const next=structuredClone(plan)
 if(Object.hasOwn(templates,template)){
  const list=Q.starter(draft,template).items
  const add=(template==='entry'?list.slice(1,7):list).filter(q=>q.type!=='ability'||!plan.items.some(i=>i.type==='ability'))
  next.items.push(...add.map(q=>({...q,id:uid()})))
 }else{
  const text=input.replace(/[\s，。！,.!]/g,'')
  const m=text.match(/^(?:请)?(?:帮我)?(?:把|将)?(第?(\d{1,3}|[一二三四五六七八九十])题|这道题|这题|本题|当前题|选中题目)?(?:改成|改为|设成|设为|设置为|调整为)?(必答|选答|非必答|必填|选填|取消必答)题?$/)
  const n=m&&m[2]&&(Number(m[2])||'零一二三四五六七八九十'.indexOf(m[2]))
  const q=m&&(m[2]?next.items.filter(x=>x.type!=='section')[n-1]:next.items.find(x=>x.id===focus))
  if(!q||q.type==='section')throw Error('本机规则支持“把第 1 题改为必答”或“把第 2 题改为选答”。更多要求请配置文字模型。')
  q.required=['必答','必填'].includes(m[3])
 }
 return Q.cleanPlan(next)
}
// Build a fresh, validated plan for just the accepted changes. Never mutate the teacher's draft.
function selectChanges(before,after,rows,picks){
 if(!rows.length||rows.length!==picks.length||!picks.some(Boolean))throw Error('请先选择要应用的修改。')
 if(picks.every(Boolean))return Q.cleanPlan(after)
 const next=structuredClone(before),items=next.items,insert=new Set()
 const remove=id=>{
  const i=items.findIndex(q=>q.id===id)
  if(i>=0)items.splice(i,1)
 }
 for(const [i,r] of rows.entries()){
  if(!picks[i])continue
  if(r.kind==='问卷标题')next.title=r.value
  else if(r.kind==='问卷说明')next.intro=r.value
  else if(r.kind==='删除')remove(r.old.id)
  else if(r.kind==='修改')items[items.findIndex(q=>q.id===r.old.id)]=structuredClone(r.value)
  else{
   if(r.old)remove(r.old.id)
   insert.add(r.value.id)
  }
 }
 let previous=''
 for(const q of after.items){
  if(insert.has(q.id)){
   const idx=items.findIndex(x=>x.id===previous)
   items.splice(idx+1,0,structuredClone(q))
  }
  if(items.some(x=>x.id===q.id))previous=q.id
 }
 return Q.cleanPlan(next)
}
if(typeof module==='object'&&module.exports){module.exports={quickEdit,differences,selectChanges};return}
const {esc:E,handlers:H,btn:B,$,show,sub}=K
Object.assign(paths,{
 qbMic:'M9 5a3 3 0 1 1 6 0v7a3 3 0 1 1-6 0V5zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3',
 qbStop:'M6 6h12v12H6z',qbTick:'M4 12l5.5 5.5L20 6.5',
 qbWave:'M3 10v4M7.5 6v12M12 3v18M16.5 8v8M21 10v4'
})
const local=()=>K.agent?.enabled()?K.agent:null
const state=()=>local()?.state
const modelNames=()=>{
 const s=state(),m=s?.config.model
 return s?.canModel&&m.name?[m.name,...m.alternatives||[]]:[]
}
const icon=(action,title,id,cls='')=>'<button type="button" class="sq-icon '+cls+'" data-sq="'+action+'" aria-label="'+E(title)+'" title="'+E(title)+'">'+ic(id)+'</button>'
const action=(key,label,id='',extra='')=>'<button type="button" data-sq="'+key+'" '+extra+'>'+(id?ic(id):'')+'<span>'+E(label)+'</span></button>'
function composer(s){
 const c=s.chat??={text:'',mode:'auto',model:'',problem:'',preview:null,focus:''}
 return '<div class="kb-assist qb-assist"><div class="sq-shell" role="group" aria-label="问卷设计助手">'+
  '<div class="sq-message" aria-live="polite"></div><div class="sq-card">'+
  '<div class="sq-context"></div><textarea id="qb-ask" rows="1" maxlength="2400" aria-label="问卷修改要求" placeholder="想怎样修改问卷？例如，增加两道关于 AI 实践的单选题">'+E(c.text)+'</textarea>'+
  '<div class="sq-tools">'+icon('plus','添加题目、引用或插入模板','plus','sq-plus')+
  '<div class="sq-picker"></div><div class="sq-spacer"></div><div class="sq-voice"></div>'+
  '<div class="sq-go"></div></div><div class="sq-menu" hidden></div></div>'+
  '<input type="file" id="sq-file" hidden accept="audio/*,.m4a,.webm,.ogg,.wav,.mp3,.flac"></div></div>'
}
function description(q,plan){
 if(typeof q==='string')return E(q||'（空）')
 const values=[Q.types[q.type],q.type!=='section'&&(q.required?'必答':'选答'),q.help]
 if(q.options||q.type==='yesno')values.push('选项　'+Q.optionsOf(q).join(' / '))
 if(q.rows)values.push('矩阵行　'+q.rows.join(' / '))
 if(q.limit)values.push('最多 '+q.limit+' 字')
 if(q.type==='multiple')values.push('可选 '+q.min+' 至 '+(q.max||q.options.length)+' 项')
 if(q.type==='number')values.push('范围 '+(q.min??'不限')+' 至 '+(q.max??'不限'))
 if(q.type==='rating'||q.type==='scale')values.push('1 '+q.low+' 至 '+q.max+' '+q.high)
 if(q.when)values.push('显示条件　'+plan.items.find(x=>x.id===q.when.id)?.title+' 选择「'+q.when.equals+'」')
 return '<strong>'+E(numberAt(plan,q)+'　'+q.title)+'</strong>'+values.filter(Boolean).map(v=>'<span>'+E(v)+'</span>').join('')
}
function verdict(t){
 if(!t?.summary)return ''
 return '题型核对 '+t.processed+'/'+t.total+'　·　'+t.summary.types.map(key=>Q.types[key]+' '+(t.counts?.[key]||0)).join('　')
}
function reviewBody(a){
 const task=a.task,details=task?.summary
 const warnings=[...task?.notices||[],...task?.unresolved?.map(x=>'第 '+x.n+' 题　'+x.reason)||[]]
 const meta=[a.model,a.rows.length+' 处修改',task?.calls?'模型调用 '+task.calls+' 次':''].filter(Boolean)
 return '<div class="sq-review">'+sub(meta.join('　·　'))+
  (details?'<div id="sq-audit" class="sq-audit'+(task.unresolved?.length?' sq-incomplete':'')+'">'+E(verdict(task))+'</div>':'')+
  '<div class="sq-toolbar"><label><input type="checkbox" id="sq-all">全选</label><span id="sq-picked" aria-live="polite"></span>'+B('学生预览','sqPreview',{},'text','person')+'</div>'+
  '<div class="sq-changes"><p class="sq-request">'+E(a.request)+'</p>'+
  (task?.message?'<p role="status">'+E(task.message)+'</p>':'')+
  (warnings.length?'<ul class="sq-notices">'+warnings.map(t=>'<li>'+E(t)+'</li>').join('')+'</ul>':'')+
  a.rows.map((row,i)=>{
   const item=row.value||row.old,desc=item?.id?numberAt(row.value?a.plan:a.before,item):row.kind
   return '<section><label><input type="checkbox" data-pick="'+i+'" aria-label="选用'+E(desc)+'的修改" '+(a.picks[i]?'checked':'')+'><b>'+E(row.kind)+'</b></label>'+
    (row.old!==undefined?'<div class="sq-old"><em>原来</em><div>'+description(row.old,a.before)+'</div></div>':'')+
    (row.value!==undefined?'<div class="sq-new"><em>改后</em><div>'+description(row.value,a.plan)+'</div></div>':'')+'</section>'
  }).join('')+'</div><div class="sq-feedback" role="alert"></div><div class="sq-review-foot">'+B('放弃建议','sqDiscard',{},'text')+
  (task?.unresolved?.length?B('继续补改','sqRetry',{},'soft'):B('继续调整','sqRevise',{},'soft'))+
  B('应用到草稿','sqUse',{},'primary','qbTick')+'</div></div>'
}
function consentBody(task,input,model,m){
 const info=task.summary
 const summary=info?'<div class="sq-audit">共 '+task.total+' 题　·　保留 '+info.keep+' 题　·　本机转换 '+info.direct.length+' 题　·　模型改写 '+info.batches.flat().length+' 题</div>'+
  '<ol class="sq-batches">'+info.batches.map(b=>'<li>第 '+b.join('、')+' 题</li>').join('')+'</ol>'+
  sub('分 '+info.batches.length+' 批发送。'+(task.repairLimit?'仅对漏题或格式不合格的题目补改，最多再调用 '+task.repairLimit+' 次。':'不自动补改。')):''
 return sub(model+' · '+m.base)+'<h3>修改要求</h3><p class="sq-request">'+E(input)+'</p>'+summary+
  '<p><strong>本次最多调用 '+task.limit+' 次</strong>　今日剩余 '+Math.max(0,m.daily-task.used)+' 次</p>'+
  sub((info?'仅发送要求和下列待改题目。':'发送要求和当前问卷，包括说明、选项与显示条件。')+'请先移除敏感内容。学生答卷和发放名单不会发送。')+
  '<details><summary>查看将发送的问卷内容</summary><pre>'+E(JSON.stringify(task.outbound,null,2))+'</pre></details>'+
  sub('离开页面后本机继续处理。结果暂存 4 小时，重启服务后清除。只有你确认应用才会改动草稿。')
}
let current
function detach(){
 if(current){current.dispose();current=null}
}
function mount(s,apply,preview){
 const shell=$('.sq-shell')
 if(!shell)return
 const c=s.chat,ask=$('#qb-ask'),menu=shell.querySelector('.sq-menu'),modal=$('#modal')
 const lifetime=new AbortController()
 const listen=(el,key,fn)=>el.addEventListener(key,fn,{signal:lifetime.signal})
 let popup='',job,record,approval,voiceFile
 const active=()=>current===ctx&&shell.isConnected&&K.user==='teacher'&&s.chat===c
 const selected=()=>{
  const choices=modelNames()
  if(c.mode==='quick')return ''
  if(c.mode==='pick')return choices.includes(c.model)?c.model:''
  return choices[0]||''
 }
 const hasLocal=()=>!local()||c.mode==='quick'
 const keyIssue=()=>{
  const st=state()
  if(!st||hasLocal()||st.config.model.policy==='off')return ''
  return st.modelAccess?.locked?'locked':st.modelAccess?.missing?'missing':''
 }
 const repair=()=>H.agConfig({tab:'model',focusKey:true})
 const fingerprint=()=>JSON.stringify(s.plan)
 const valid=a=>a&&a.source===fingerprint()
 const target=()=>s.plan.items.find(x=>x.id===c.focus)
 function resize(){
  ask.style.height='auto'
  ask.style.height=Math.min(ask.scrollHeight,Math.max(60,Math.min(154,innerHeight*.19)))+'px'
 }
 const focus=()=>{ask.focus({preventScroll:true});resize()}
 function setText(t){
  ask.value=c.text=t;resize()
 }
 function dismiss(){
  if(popup)shell.querySelector('[data-sq="'+popup+'"]')?.setAttribute('aria-expanded','false')
  popup='';menu.hidden=true;menu.replaceChildren()
 }
 const scope=()=>({course:K.view.course,classId:K.view.classId||'',draftId:s.plan.id||'',draftRev:s.plan.rev||0})
 let timer,sequence=0,starting='',checked=false,reconnecting=false
 const running=()=>c.task?.status==='running'
 const busyNow=()=>!!(job||record||starting||running())
 const keyFault=e=>['MODEL_KEY_MISSING','MODEL_KEY_LOCKED','MODEL_KEY_REJECTED'].includes(e?.code)
 function forget(id){
  clearTimeout(timer);sequence++;checked=true;reconnecting=false
  c.task=null
  if(id)c.ignored=id
  if(id)local()?.api('survey-dismiss',{...scope(),id}).catch(()=>{})
 }
 function invalidated(){
  if(c.preview&&!valid(c.preview)){
   if(!ask.value)setText(c.preview.request)
   if(c.preview.task&&!running())c.task={...c.preview.task,different:true}
   c.preview=null;c.problem='问卷已经改变，请核对当前草稿。'
  }
  if(!target())c.focus=''
 }
 function taskHint(t){
  if(reconnecting)return '<span>暂时无法获取进度，任务可能仍在运行。</span>'+action('resume','重新连接')
  if(running()){
   const info=t.summary?'已核对 '+t.processed+'/'+t.total+' · ':''
   return '<span class="sq-working">'+ic('ai')+E(info+(t.label||'正在准备问卷'))+'</span>'+
    (t.different?'<small>草稿已变化</small>':'')
  }
  if(t?.different)return '<span>有一份建议基于不同的草稿内容。</span>'+action('restore','取回原稿')+action('ignore','忽略')
  return ''
 }
 function status(){
  const hint=shell.querySelector('.sq-message'),context=shell.querySelector('.sq-context')
  const busy=busyNow()
  ask.readOnly=busy
  ask.setAttribute('aria-busy',String(busy))
  const item=target()
  context.innerHTML=item?'<div>'+ic('clip')+'<span>'+E(numberAt(s.plan,item)+' · '+item.title)+'</span>'+icon('unpin','取消引用','cross')+'</div>':''
  const issue=keyIssue(),fix=issue||(c.problem&&c.keyError?'rejected':'')
  const repairButton=fix?action('repair',fix==='locked'?'解锁钥匙串':fix==='missing'||!state()?.hasModel?'补填密钥':'更新密钥'):''
  const pending=taskHint(c.task)
  hint.innerHTML=job||starting?'<span class="sq-working">'+ic('ai')+E(starting||job.label)+'</span>':
   record?'<span class="sq-recording">'+ic('qbWave')+'<span id="sq-seconds">'+(record.recorder?'正在录音':'等待麦克风权限')+'</span></span>'+action('stop','取消'):
   pending||(
   c.problem?'<span>'+E(c.problem)+'</span>'+repairButton+(c.preview?action('review','查看修改'):'')+icon('clear','关闭提示','cross'):
   c.preview?'<span>'+E(c.preview.task?.summary?'题型核对 '+c.preview.task.processed+'/'+c.preview.task.total:c.preview.model)+' · 待确认 '+c.preview.rows.length+' 处修改</span>'+action('review','查看修改')+action('discard','放弃'):
   issue?'<span>'+(issue==='locked'?'未能读取钥匙串，问卷不会发送。':'已保存 API 地址，请补填密钥后再发送。')+'</span>'+repairButton:'')
  const model=selected(),lang=state()?.config.dictation==='api'?'语音转写 API':'本机听写'
  const label=hasLocal()?'本机规则':model||(issue&&state()?.config.model.name)||'选择模型'
  const modelBtn='<button type="button" data-sq="models" title="'+E(model||label)+'" aria-label="选择模型，当前'+E(label)+'" aria-expanded="false" aria-haspopup="true">'+ic('ai')+'<span>'+E(label)+'</span>'+ic('chev')+'</button>'
  shell.querySelector('.sq-picker').innerHTML=modelBtn+(local()&&!model&&!hasLocal()&&!issue?action('settings','配置 API','tnGear','class="sq-config"'):'')
  shell.querySelector('.sq-voice').innerHTML=record?icon('finish','结束录音并转文字','qbStop','sq-finish'):icon('mic','语音输入 · '+lang,'qbMic')
  const send=shell.querySelector('.sq-go')
  send.innerHTML=running()?icon('halt','停止改题','qbStop','sq-submit'):job?icon('stop','停止请求','qbStop','sq-submit'):icon('submit','发送修改要求（Enter）','sendUp','sq-submit')
  if(!job&&!running())send.firstElementChild.disabled=busy||!ask.value.trim()
  for(const el of shell.querySelectorAll('.sq-plus,.sq-picker button,[data-sq=mic],[data-sq=unpin]'))el.disabled=busy
  if(record)shell.querySelector('[data-sq=finish]').disabled=!record.recorder
  ask.placeholder=c.preview?'继续调整这份建议，或点“查看修改”确认应用':hasLocal()?'本机规则试改，例如，把第 1 题改为必答':'想怎样修改问卷？例如，增加两道关于 AI 实践的单选题'
  resize()
 }
 function problem(message){
  c.keyError=false;c.problem=message;status()
 }
 function openMenu(which){
  if(popup===which){dismiss();return}
  dismiss()
  const choices=modelNames(),item=s.plan.items.find(q=>q.id===s.focus)
  popup=which
  if(which==='plus'){
   menu.innerHTML=(item?action('pin','引用'+numberAt(s.plan,item),'clip'):'')+
    action('add','手动添加题目','plus')+action('recording','导入录音转文字','qbMic')+
    '<small>从课程模板补题</small>'+Object.entries(templates).map(([id,t])=>action('template',t,'docs','data-key="'+id+'"')).join('')
  }else{
   const pick=(id,name,checked)=>action('choose',name,checked?'qbTick':'','data-key="'+id+'" aria-pressed="'+checked+'"')
   menu.innerHTML='<small>问卷编辑模型</small>'+choices.map((name,i)=>pick(i,name,selected()===name)).join('')+
    (choices.length?'':keyIssue()?action('repair',keyIssue()==='locked'?'重新读取钥匙串':'补填 API 密钥','tnGear'):
     '<p>'+E(local()?'尚未配置可用的文字模型':'模型服务需在本机教师版启用')+'</p>')+
    pick('quick','本机规则 · 必答与选答',hasLocal())+'<hr>'+action('settings','配置大模型 API','tnGear')+action('speech','语音输入设置','qbMic')
  }
  menu.hidden=false
  const owner=shell.querySelector('[data-sq="'+which+'"]')
  owner.setAttribute('aria-expanded','true')
  menu.style.left=Math.max(0,Math.min(owner.offsetLeft,shell.clientWidth-menu.offsetWidth-6))+'px'
  menu.style.maxHeight=Math.max(100,Math.min(390,owner.getBoundingClientRect().top-22))+'px'
  menu.querySelector('button')?.focus({preventScroll:true})
 }
 function review(){
  invalidated()
  const a=c.preview
  if(!a||busyNow()){status();return}
  show('核对问卷修改',reviewBody(a))
  const all=$('#sq-all'),checks=Array.from(modal.querySelectorAll('[data-pick]'))
  const button=modal.querySelector('button[data-a=sqUse]')
  const changed=()=>{
   const count=a.picks.filter(Boolean).length
   all.checked=count===a.rows.length;all.indeterminate=!!count&&!all.checked
   const inspect=modal.querySelector('[data-a=sqPreview]')
   inspect.disabled=button.disabled=!count
   if(a.task?.summary){
    const target=$('#sq-audit')
    let display=verdict(a.task)
    if(!all.checked){
     try{
      const plan=count?selectChanges(a.before,a.plan,a.rows,a.picks):a.before
      const judged=plan.items.filter(q=>q.type!=='section'),types=a.task.summary.types
      const n=judged.filter(q=>types.includes(q.type)).length
      display='按当前选择，符合目标题型 '+n+'/'+judged.length+'　·　仍需调整 '+(judged.length-n)+' 题'
     }catch{display='选中项有依赖冲突，请核对前置题和显示条件。'}
    }
    target.textContent=display
   }
   button.querySelector('span').textContent=all.checked?'应用到草稿':'应用选中 '+count+' 项'
   $('#sq-picked').textContent='已选 '+count+' / '+a.rows.length+(all.checked?'':' · 未选项保留原稿')
   modal.querySelector('.sq-feedback').textContent=''
  }
  all.onchange=()=>{for(const box of checks)box.checked=all.checked;a.picks.fill(all.checked);changed()}
  for(const box of checks)box.onchange=()=>{a.picks[Number(box.dataset.pick)]=box.checked;changed()}
  changed()
 }
 function present(plan,source,request,model,task=null,open=true){
  if(source!==fingerprint())return problem('问卷已经改变，请按当前草稿重新提交。')
  const before=Q.cleanPlan(s.plan),rows=differences(before,plan)
  if(!rows.length){
   if(task?.unresolved?.length||task?.message)return fault(task)
   return problem('当前问卷已经符合这项要求，没有新的变化。')
  }
  c.preview={source,request,model,before,plan,rows,task,picks:rows.map(()=>true)}
  c.problem=task?.code?task.message:''
  c.keyError=keyFault(task)
  if(ask.value.trim()===request||!task)setText('')
  status()
  if(open&&!modal.open&&!document.hidden)review()
 }
 function use(tryOnly=false){
  const a=c.preview
  if(!valid(a)){modal.close();invalidated();status();return}
  let candidate
  try{
   candidate=selectChanges(a.before,a.plan,a.rows,a.picks)
  }catch(e){
   modal.querySelector('.sq-feedback').textContent='选中的修改不能独立应用。'+e.message;return
  }
  if(tryOnly)return preview(candidate)
  const first=a.rows.find((r,i)=>a.picks[i]&&r.value?.id)?.value.id
  forget(c.task?.id)
  c.preview=null;c.problem='';c.focus=''
  modal.close()
  apply(candidate,first)
 }
 function discard(){
  if(!ask.value&&c.preview?.request)setText(c.preview.request)
  forget(c.task?.id)
  c.preview=null;c.problem='';modal.close();status();focus()
 }
 function retry(){
  const a=c.preview
  if(!valid(a)||!a.task?.unresolved?.length)return
  modal.close()
  setText(a.request)
  tryAction(submit)
 }
 function quick(template){
  const draft=c.preview?.plan||Q.cleanPlan(s.plan)
  const plan=quickEdit(draft,c.text,c.focus,K.view.draft,template)
  present(plan,fingerprint(),templates[template]?'补充'+templates[template]+'题目':c.text,templates[template]?'本机模板':'本机规则')
 }
 function confirmOnce(label,details,send){
  const tag=crypto.randomUUID()
  approval={send,tag}
  show(label,'<div class="sq-consent">'+details+K.form('sqAllow',K.check('approve','我已核对接收地址和内容，同意仅本次发送')+
   '<div class="sq-consent-buttons">'+B('取消','close',{},'text')+K.submit('确认发送')+'</div>','',{tag})+'</div>')
  modal.addEventListener('close',()=>{if(approval?.tag===tag)approval=null},{once:true,signal:lifetime.signal})
 }
 function allow(p){
  if(!approval||p.tag!==approval.tag||!p.approve)return K.fail('请核对后勾选本次发送。')
  const {send}=approval;approval=null;modal.close();return send()
 }
 async function request(op,p,file,done){
  if(!active()||busyNow())return
  c.keyError=false
  const ticket=job={ctrl:new AbortController(),label:file?'正在转写录音…':p.model+' 正在修改问卷…'}
  c.problem='';status()
  try{
   const result=await local().api(op,{...p,consented:true,course:K.view.course},file,ticket.ctrl.signal)
   if(!active()||job!==ticket)return
   if(state())state().used=result.used
   done(result)
  }catch(e){
   if(active()&&job===ticket){
    c.problem=e.message||'操作未完成，输入内容已保留。'
    c.keyError=['MODEL_KEY_MISSING','MODEL_KEY_LOCKED','MODEL_KEY_REJECTED'].includes(e.code)
    if(c.keyError||c.problem.includes('设置已更新'))local()?.refresh().catch(()=>{})
   }
  }finally{
   if(job===ticket){
    job=null
    if(active()){status();if(!modal.open)focus()}
   }
  }
 }
 const config=tab=>H.tnSettings({tab})
 function fault(e){
  c.problem=e.message||'暂时无法改题，输入内容已保留。'
  c.keyError=keyFault(e)
  if(c.keyError||c.problem.includes('设置已更新'))local()?.refresh().catch(()=>{})
  status()
 }
 function accept(t,source,open){
  if(state()&&Number.isFinite(t.used))state().used=t.used
  reconnecting=false
  if(t.status==='none'||t.id===c.ignored){
   c.task=null;status();return
  }
  const same=source===fingerprint()&&!t.different
  c.task=same?t:{id:t.id,status:t.status,different:true,processed:t.processed,total:t.total,label:t.label,summary:t.summary}
  if(!same){
   if(!running()&&!t.plan&&['error','stopped','message'].includes(t.status))c.task=null
   invalidated()
  }else if(running()){
   if(!ask.value)setText(t.input)
   c.problem=''
  }else if(t.plan&&['ready','partial'].includes(t.status)){
   present(Q.cleanPlan(t.plan),source,t.input,t.model,t,open)
   return
  }else{
   if(!ask.value)setText(t.input)
   return fault(t)
  }
  status()
  if(running())timer=setTimeout(()=>observe('status',open),1050)
 }
 async function observe(kind='find',open=false){
  if(!active()||!state()?.surveyTasks||starting)return
  clearTimeout(timer)
  const id=c.task?.id,ticket=++sequence,source=fingerprint()
  let draft
  try{draft=Q.cleanPlan(s.plan)}catch{
   if(kind==='find')return
  }
  checked=true
  try{
   const t=await local().api('survey-'+kind,{...scope(),id,source:draft||null},null,lifetime.signal)
   if(!active()||ticket!==sequence)return
   if(source!==fingerprint()&&kind!=='stop')return observe(kind,open)
   accept(t,source,open)
  }catch(e){
   if(!active()||ticket!==sequence)return
   if(kind==='find'){
    if(running()){reconnecting=true;status()}
    return
   }
   if(e.message.startsWith('找不到此问卷任务')||e.message.includes('新版本')){
    c.task=null;reconnecting=false;fault(e)
   }else{
    reconnecting=true;status()
   }
  }
 }
 function restore(){
  if(!c.task?.different||running())return
  show('取回任务开始时的问卷',sub('问卷内容有变化。取回后，当前编辑内容会暂存到撤销记录，已有的保存版本和学生收到的问卷不受影响。你还可以再核对并应用建议。')+
   '<div class="sq-consent-buttons">'+B('取消','close',{},'text')+B('取回并核对','sqRestore',{},'primary')+'</div>')
 }
 async function restoreConfirmed(){
  if(!c.task?.different||running()||starting)return
  const id=c.task.id,source=fingerprint()
  const result=await local().api('survey-recover',{...scope(),id,confirmed:true},null,lifetime.signal)
  if(!active()||!modal.open||!modal.querySelector('[data-a=sqRestore]')||source!==fingerprint()||c.task?.id!==id)return
  modal.close();c.preview=null;c.task=null;c.problem='';c.ignored=''
  apply(result.source,'','已取回原稿，当前编辑内容可以撤销恢复。')
 }
 async function submit(){
  if(busyNow()||!ask.value.trim())return
  dismiss();invalidated()
  if(hasLocal())return quick()
  if(keyIssue())return repair()
  const model=selected()
  if(!model){
   openMenu('models')
   return
  }
  if(!state().surveyTasks)return problem('请更新本机教师服务并刷新，再提交改题要求。')
  const cfg=state().config,m=cfg.model
  const input=ask.value.trim(),draft=Q.cleanPlan(s.plan),plan=c.preview?.plan||draft,source=fingerprint()
  const focus=plan.items.some(q=>q.id===c.focus)?c.focus:''
  const recent=c.preview?.rows.map(r=>r.value?.id).filter(Boolean)
  const params={...scope(),address:m.base,revision:cfg.revision,model}
  const matches=()=>active()&&fingerprint()===source&&ask.value.trim()===input&&selected()===model&&state().config.revision===params.revision
  const ticket=++sequence
  checked=true;c.keyError=false;c.problem='';reconnecting=false
  starting='正在本机核对题型与调用范围…';status()
  let proposal
  try{
   proposal=await local().api('survey-prepare',{...params,input,plan,focus,recent,source:draft},null,lifetime.signal)
  }catch(e){
   if(active()&&ticket===sequence){
    starting=''
    fault(e)
    if(e.message.includes('已有改题任务'))observe()
   }
   return
  }
  if(!active()||ticket!==sequence)return
  starting='';status()
  if(!matches())return problem('草稿、要求或配置已更新，请核对后重新提交。')
  const run=async approved=>{
   if(!matches()||ticket!==sequence)return problem('草稿、要求或配置已更新，请核对后重新提交。')
   const {limit,id}=proposal
   starting='正在提交改题任务…';status()
   try{
    // Once confirmed the job belongs to the service. Page disposal only detaches the observer.
    const result=await local().api('survey-run',{...params,id,consented:true,approved,limit})
    if(!active()||ticket!==sequence)return
    starting='';accept(result,source,true)
   }catch(e){
    if(!active()||ticket!==sequence)return
    starting='';fault(e)
    if(e.message.includes('已有任务')||e.message.includes('暂时不可用'))observe()
   }
  }
  if(new URL(m.base).hostname==='127.0.0.1'||!proposal.limit)return run(false)
  confirmOnce('确认本次问卷外发',consentBody(proposal,input,model,m),()=>run(true))
 }
 function speechSettings(){
  const st=state()
  if(!st)return
  const m=st.config.model,native=(st.config.dictation||'native')==='native'
  if(!st.capabilities.ffmpeg)return
  if(native&&!(st.capabilities.languages||[]).some(x=>x.toLowerCase().startsWith(m.lang.slice(0,2))))return
  if(!native&&(!st.canModel||!m.asr))return
  return {mode:native?'native':'api',revision:st.config.revision,address:native?'':m.base,model:native?'':m.asr}
 }
 async function transcribe(file,settings){
  if(!active()||!file||busyNow())return
  if(!settings||state()?.config.revision!==settings.revision)return problem('语音设置已变化，请核对后重试。')
  if(!file.size||file.size>8*1024*1024)return problem('请选择 8 MB 以内的有效录音。')
  const run=approved=>request('survey-voice',{...settings,approved},file,result=>{
   const val=ask.value.trimEnd()
   const t=val+(val?'\n':'')+result.text
   if(t.length>2400){
    show('语音转写结果',sub('合并后超过 2400 字，已保留原输入。请复制需要的部分。')+'<textarea readonly rows="8">'+E(result.text)+'</textarea>');return
   }
   setText(t)
  })
  if(settings.mode==='native'||new URL(settings.address).hostname==='127.0.0.1')return run(false)
  confirmOnce('确认本次录音外发',sub(settings.model+' · '+settings.address)+
   sub('仅发送本次录音用于转文字。问卷和输入框中的文字不会随录音一起发送。识别后由你决定是否提交问卷修改。'),()=>run(true))
 }
 function release(r){
  if(!r)return
  clearInterval(r.timer)
  if(r.recorder&&r.recorder.state!=='inactive')r.recorder.stop()
  r.stream?.getTracks().forEach(t=>t.stop())
 }
 function stop(message=''){
  const old=record;record=null
  release(old)
  job?.ctrl.abort();job=null
  if(active()){problem(message);focus()}
 }
 async function mic(){
  if(busyNow())return
  const settings=speechSettings()
  if(!settings)return config('voice')
  if(!navigator.mediaDevices?.getUserMedia||!globalThis.MediaRecorder){
   problem('当前浏览器无法使用麦克风，可从“＋”导入录音。');return
  }
  const r=record={chunks:[]}
  problem('')
  try{
   const stream=r.stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false})
   if(!active()||r!==record){release(r);return}
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(m=>MediaRecorder.isTypeSupported(m))
   const recorder=r.recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined)
   recorder.ondataavailable=e=>{if(r===record&&e.data.size)r.chunks.push(e.data)}
   recorder.onerror=()=>{if(r===record)stop('录音未完成，请重试或从“＋”导入录音。')}
   recorder.onstop=()=>{
    release(r)
    if(!active()||r!==record)return
    record=null;status()
    if(!r.finished)return problem('麦克风已断开，请重新录音。')
    transcribe(new Blob(r.chunks,{type:recorder.mimeType}),settings).catch(e=>{if(active())problem(e.message)})
   }
   recorder.start(500);status()
   const start=Date.now()
   const tick=()=>{
    if(!active()||r!==record)return release(r)
    const t=Math.floor((Date.now()-start)/1000)
    const label=$('#sq-seconds')
    if(label)label.textContent='正在录音　'+Math.floor(t/60)+':'+String(t%60).padStart(2,'0')+' / 1:30'
    if(t>=90)finish()
   }
   tick();r.timer=setInterval(tick,300)
  }catch(e){
   if(active()&&r===record)stop(e.name==='NotAllowedError'?'麦克风权限未开启。请在浏览器中允许访问，或从“＋”导入录音。':'麦克风不可用，可从“＋”导入一段录音。')
   else release(r)
  }
 }
 function finish(){
  if(!record?.recorder||record.finished)return
  record.finished=true;release(record)
 }
 function tryAction(run){
  try{Promise.resolve(run()).catch(e=>{if(active())problem(e.message)})}catch(e){problem(e.message)}
 }
 const actions={
  plus:()=>openMenu('plus'),models:()=>openMenu('models'),add:()=>H.qbAddMenu({}),
  template:kind=>quick(kind),settings:()=>config('model'),speech:()=>config('voice'),
  choose:key=>{
   c.mode=key==='quick'?'quick':'pick';c.model=modelNames()[Number(key)]||''
   problem('');focus()
  },
  pin:()=>{c.focus=s.focus;status();focus()},unpin:()=>{c.focus='';status();focus()},
  mic,finish,stop:()=>stop(),recording:()=>{
   voiceFile=speechSettings()
   if(voiceFile)$('#sq-file').click()
   else return config('voice')
  },
  discard,review,clear:()=>problem(''),repair,submit,
  halt:()=>observe('stop'),resume:()=>observe(c.task?.id?'status':'find'),restore,
  ignore:()=>{forget(c.task?.id);c.problem='';status()}
 }
 const ctx=current={
  use,discard,allow,retry,restoreConfirmed,review,revise(){modal.close();focus()},
  changed(){if(c.preview&&!valid(c.preview)){invalidated();status()}},
  refresh(){
   if(!active())return
   const cfg=state()?.config
   if(c.keyError&&cfg&&(c.revision!==cfg.revision||c.locked&&!state().modelAccess?.locked)){
    c.problem='';c.keyError=false
   }
   c.locked=state()?.modelAccess?.locked
   if(cfg&&c.revision!==cfg.revision){
    dismiss()
    if(c.mode==='pick'&&!modelNames().includes(c.model)||c.mode==='quick'&&!c.hadModel&&modelNames().length)c.mode='auto'
    c.hadModel=!!modelNames().length
    if(c.problem?.startsWith('本机设置暂时'))c.problem=''
    c.revision=cfg.revision
   }
   if(!checked&&state()?.surveyTasks&&!c.preview&&!starting&&!job&&!record){
    observe(running()?'status':'find')
   }
   status()
  },
  dispose(){
   clearTimeout(timer);sequence++;lifetime.abort();approval=null
   if(modal.open&&modal.querySelector('.sq-review,.sq-consent,[data-a=sqRestore],[data-a=sqBack]'))modal.close()
   if(job||record)c.problem='操作已停止，已保留输入内容。'
   job?.ctrl.abort();job=null
   const old=record;record=null;release(old)
  }
 }
 listen(shell,'click',e=>{
  const button=e.target.closest('button[data-sq]')
  if(!button||button.disabled)return
  const key=button.dataset.sq
  if(!['models','plus'].includes(key))dismiss()
  if(Object.hasOwn(actions,key))tryAction(()=>actions[key](button.dataset.key))
 })
 listen($('#sq-file'),'change',e=>{
  const file=e.target.files?.[0];e.target.value=''
  if(file)tryAction(()=>transcribe(file,voiceFile))
 })
 listen(ask,'input',()=>{
  c.text=ask.value
  if(c.problem)problem('')
  shell.querySelector('.sq-submit').disabled=!ask.value.trim();resize()
 })
 listen(ask,'keydown',e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
   e.preventDefault()
   if(!e.repeat)tryAction(submit)
  }
 })
 listen(document,'pointerdown',e=>{if(popup&&!menu.contains(e.target)&&!e.target.closest('[data-sq=models],[data-sq=plus]'))dismiss()})
 listen(document,'focusin',e=>{if(popup&&!shell.contains(e.target))dismiss()})
 listen(document,'keydown',e=>{
  if(e.key==='Escape'&&!modal.open){
   if(popup){dismiss();focus()}
   else if(record||job)stop()
  }
 })
 listen(document,'visibilitychange',()=>{
  if(!document.hidden&&active()&&!modal.open&&!job&&!record&&local())local().refresh().catch(()=>{})
 })
 listen(window,'pagehide',detach)
 listen(window,'resize',resize)
 invalidated();ctx.refresh()
 if(local()&&!state())local().refresh().catch(()=>{if(active())problem('本机设置暂时无法读取，请检查服务。')})
}
K.surveyChat={composer,mount,detach,refresh:()=>current?.refresh(),changed:()=>current?.changed()}
Object.assign(H,{sqPreview:()=>current?.use(true),sqBack:()=>current?.review(),sqRetry:()=>current?.retry(),sqRestore:()=>current?.restoreConfirmed(),sqUse:()=>current?.use(),sqDiscard:()=>current?.discard(),sqRevise:()=>current?.revise(),sqAllow:p=>current?.allow(p)})
})(globalThis.Kickoff)
