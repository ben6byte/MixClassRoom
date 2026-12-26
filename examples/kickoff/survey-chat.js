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
if(typeof module==='object'&&module.exports){module.exports={quickEdit,differences};return}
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
 if(q.options)values.push('选项　'+q.options.join(' / '))
 if(q.rows)values.push('矩阵行　'+q.rows.join(' / '))
 if(q.limit)values.push('最多 '+q.limit+' 字')
 if(q.type==='multiple')values.push('可选 '+q.min+' 至 '+(q.max||q.options.length)+' 项')
 if(q.type==='number')values.push('范围 '+(q.min??'不限')+' 至 '+(q.max??'不限'))
 if(q.type==='rating'||q.type==='scale')values.push('1 '+q.low+' 至 '+q.max+' '+q.high)
 if(q.when)values.push('显示条件　'+plan.items.find(x=>x.id===q.when.id)?.title+' 选择「'+q.when.equals+'」')
 return '<strong>'+E(numberAt(plan,q)+'　'+q.title)+'</strong>'+values.filter(Boolean).map(v=>'<span>'+E(v)+'</span>').join('')
}
function reviewBody(a){
 return '<div class="sq-review">'+sub(a.model+'　·　'+a.rows.length+' 处变化')+
  '<p class="sq-request">'+E(a.request)+'</p><div class="sq-changes">'+a.rows.map(row=>'<section><b>'+E(row.kind)+'</b>'+
   (row.old!==undefined?'<div class="sq-old"><em>原来</em><div>'+description(row.old,a.before)+'</div></div>':'')+
   (row.value!==undefined?'<div class="sq-new"><em>改后</em><div>'+description(row.value,a.plan)+'</div></div>':'')+'</section>').join('')+
  '</div><div class="sq-review-foot">'+B('放弃建议','sqDiscard',{},'text')+B('继续调整','sqRevise',{},'soft')+B('应用到草稿','sqUse',{},'primary','qbTick')+'</div></div>'
}
let current
function detach(){
 if(current){current.dispose();current=null}
}
function mount(s,apply){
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
 function invalidated(){
  if(c.preview&&!valid(c.preview)){
   if(!ask.value)setText(c.preview.request)
   c.preview=null;c.problem='问卷已经改变，之前的建议已失效。请按当前草稿重新提交。'
  }
  if(!target())c.focus=''
 }
 function status(){
  const hint=shell.querySelector('.sq-message'),context=shell.querySelector('.sq-context')
  const busy=!!job||!!record
  ask.readOnly=busy
  ask.setAttribute('aria-busy',String(busy))
  const item=target()
  context.innerHTML=item?'<div>'+ic('clip')+'<span>'+E(numberAt(s.plan,item)+' · '+item.title)+'</span>'+icon('unpin','取消引用','cross')+'</div>':''
  const issue=keyIssue(),fix=issue||(c.problem&&c.keyError?'rejected':'')
  const repairButton=fix?action('repair',fix==='locked'?'解锁钥匙串':fix==='missing'||!state()?.hasModel?'补填密钥':'更新密钥'):''
  hint.innerHTML=job?'<span class="sq-working">'+ic('ai')+E(job.label)+'</span>':
   record?'<span class="sq-recording">'+ic('qbWave')+'<span id="sq-seconds">'+(record.recorder?'正在录音':'等待麦克风权限')+'</span></span>'+action('stop','取消'):
   c.problem?'<span>'+E(c.problem)+'</span>'+repairButton+icon('clear','关闭提示','cross'):
   c.preview?'<span>'+E(c.preview.model)+' · 待确认 '+c.preview.rows.length+' 处修改</span>'+action('review','查看修改')+action('discard','放弃'):
   issue?'<span>'+(issue==='locked'?'未能读取钥匙串，问卷不会发送。':'已保存 API 地址，请补填密钥后再发送。')+'</span>'+repairButton:''
  const model=selected(),lang=state()?.config.dictation==='api'?'语音转写 API':'本机听写'
  const label=hasLocal()?'本机规则':model||(issue&&state()?.config.model.name)||'选择模型'
  const modelBtn='<button type="button" data-sq="models" title="'+E(model||label)+'" aria-label="选择模型，当前'+E(label)+'" aria-expanded="false" aria-haspopup="true">'+ic('ai')+'<span>'+E(label)+'</span>'+ic('chev')+'</button>'
  shell.querySelector('.sq-picker').innerHTML=modelBtn+(local()&&!model&&!hasLocal()&&!issue?action('settings','配置 API','tnGear','class="sq-config"'):'')
  shell.querySelector('.sq-voice').innerHTML=record?icon('finish','结束录音并转文字','qbStop','sq-finish'):icon('mic','语音输入 · '+lang,'qbMic')
  const send=shell.querySelector('.sq-go')
  send.innerHTML=job?icon('stop','停止请求','qbStop','sq-submit'):icon('submit','发送修改要求（Enter）','sendUp','sq-submit')
  if(!job)send.firstElementChild.disabled=!!record||!ask.value.trim()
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
  if(!c.preview){status();return}
  show('核对问卷修改',reviewBody(c.preview))
 }
 function present(plan,source,request,model){
  if(source!==fingerprint())return problem('问卷已经改变，请按当前草稿重新提交。')
  const before=Q.cleanPlan(s.plan),rows=differences(before,plan)
  if(!rows.length)return problem('当前问卷已经符合这项要求，没有新的变化。')
  c.preview={source,request,model,before,plan,rows}
  c.problem=''
  setText('')
  status();review()
 }
 function use(){
  const a=c.preview
  if(!valid(a)){modal.close();invalidated();status();return}
  const first=a.rows.find(r=>r.value?.id)?.value.id
  c.preview=null;c.problem='';c.focus=''
  modal.close()
  apply(a.plan,first)
 }
 function discard(){
  if(!ask.value&&c.preview?.request)setText(c.preview.request)
  c.preview=null;c.problem='';modal.close();status();focus()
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
  if(!active()||job||record)return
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
 async function submit(){
  if(job||record||!ask.value.trim())return
  dismiss();invalidated()
  if(hasLocal())return quick()
  if(keyIssue())return repair()
  const model=selected()
  if(!model){
   openMenu('models')
   return
  }
  const cfg=state().config,m=cfg.model
  const input=ask.value.trim(),plan=c.preview?.plan||Q.cleanPlan(s.plan),source=fingerprint()
  const ref=plan.items.some(q=>q.id===c.focus)?c.focus:''
  const recent=c.preview?.rows.map(r=>r.value?.id).filter(Boolean)
  const p={address:m.base,revision:cfg.revision,input,model,plan,focus:ref,recent}
  const run=approved=>{
   if(source!==fingerprint())return problem('草稿已更新，请核对后重新提交。')
   return request('survey-edit',{...p,approved},null,result=>{
    if(result.message)return problem(result.message)
    present(Q.cleanPlan(result.plan),source,input,model)
   })
  }
  if(new URL(m.base).hostname==='127.0.0.1')return run(false)
  confirmOnce('确认本次问卷外发',sub(model+' · '+m.base)+
   '<h3>修改要求</h3><p>'+E(input)+'</p>'+
   sub('发送本次要求和当前问卷内容，包含题目、选项、说明及显示条件。请先移除敏感内容。学生答卷和发放名单不会发送。')+
   '<details><summary>查看将发送的问卷内容</summary><pre>'+E(JSON.stringify({title:plan.title,intro:plan.intro,items:plan.items,focus:ref||undefined,recent},null,2))+'</pre></details>',()=>run(true))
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
  if(!active()||!file)return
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
  if(job||record)return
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
  discard,review,clear:()=>problem(''),repair,submit
 }
 const ctx=current={
  use,discard,allow,revise(){modal.close();focus()},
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
   status()
  },
  dispose(){
   lifetime.abort();approval=null
   if(modal.open&&modal.querySelector('.sq-review,.sq-consent'))modal.close()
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
Object.assign(H,{sqUse:()=>current?.use(),sqDiscard:()=>current?.discard(),sqRevise:()=>current?.revise(),sqAllow:p=>current?.allow(p)})
})(globalThis.Kickoff)
