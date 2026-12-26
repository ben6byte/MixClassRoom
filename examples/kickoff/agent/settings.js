'use strict'
// Explicit service agreements. Tokens are write-only and never pass through the lesson edit buffer.
;(function(K,G){
// Provider selection only edits the form. Model availability and billing depend on the teacher's account.
const providers=[
 {"region":"国内","label":"DeepSeek","name":"DeepSeek","base":"https://api.deepseek.com","format":"chat","example":"deepseek-flash","note":"使用开放平台 API 密钥。","docs":"https://api-docs.deepseek.com/zh-cn/"},
 {"region":"国内","label":"通义千问","name":"阿里云百炼 · 通义千问","base":"https://dashscope.aliyuncs.com/compatible-mode/v1","format":"chat","example":"qwen-plus","note":"北京地域通用地址。其他地域或专属业务空间请按控制台改地址。","docs":"https://help.aliyun.com/zh/model-studio/get-api-key"},
 {"region":"国内","label":"智谱 GLM","name":"智谱开放平台 · GLM","base":"https://open.bigmodel.cn/api/paas/v4","format":"chat","example":"glm-4.7-flash","note":"使用智谱国内通用接口，编程套餐请按控制台改地址。","docs":"https://docs.bigmodel.cn/cn/guide/develop/openai/introduction"},
 {"region":"国内","label":"Kimi","name":"月之暗面 · Kimi","base":"https://api.moonshot.cn/v1","format":"chat","example":"kimi-k3.1-pro","note":"请使用中国大陆开放平台签发的密钥。","docs":"https://platform.moonshot.cn/docs/guide/start-using-kimi-api"},
 {"region":"国内","label":"豆包","name":"火山方舟 · 豆包","base":"https://ark.cn-beijing.volces.com/api/v3","format":"chat","example":"doubao-seed-2-2-turbo-261215","note":"北京地域。请填写已开通的模型 ID 或推理接入点 ID。","docs":"https://docs.volcengine.com/docs/ark/compatible-with-openai-sdk?lang=zh"},
 {"region":"国外","label":"OpenAI","name":"OpenAI · GPT","base":"https://api.openai.com/v1","format":"responses","example":"gpt-6.1-terra","note":"使用 API 平台密钥，按项目可用模型选择 ID。","docs":"https://developers.openai.com/api/reference/resources/responses/methods/create"},
 {"region":"国外","label":"Gemini","name":"Google · Gemini","base":"https://generativelanguage.googleapis.com/v1beta/openai","format":"chat","example":"gemini-helium","note":"使用 Gemini API 的 OpenAI 兼容接口。","docs":"https://ai.google.dev/gemini-api/docs/openai"},
 {"region":"国外","label":"Claude","name":"Anthropic · Claude","base":"https://api.anthropic.com/v1","format":"chat","example":"claude-haiku-5-5","note":"使用兼容接口和单个工作区的密钥。暂不支持额外工作区请求头。","docs":"https://platform.claude.com/docs/en/cli-sdks-libraries/libraries/openai-sdk"},
 {"region":"国外","label":"Grok","name":"Grok","base":"https://api.grok.com/v1","format":"responses","example":"grok-4.7","note":"请按账号已开通的推理模型填写。","docs":"https://docs.x.ai/developers/quickstart"},
 {"region":"国外","label":"Mistral","name":"Mistral AI","base":"https://api.mistral.ai/openai/v1","format":"chat","example":"mistral-small-latest","note":"使用 Mistral 的 OpenAI 兼容接口。","docs":"https://docs.mistral.ai/inference/conversations/chat-completion"}
]
const bare=value=>value.trim().replace(/\/+$/,'')
const providerAt=value=>providers.find(x=>x.base===bare(value))
if(typeof module==='object'&&module.exports){module.exports={providers,providerAt};return}
function providerPanel(){
 const groups=['国内','国外'].map(region=>'<optgroup label="'+region+'服务商">'+providers.filter(p=>p.region===region)
  .map(p=>'<option value="'+E(p.base)+'">'+E(p.name)+'</option>').join('')+'</optgroup>').join('')
 return '<div class="mxa-services"><label><span>模型服务商</span><select aria-label="模型服务商">'+
  '<option value="">自定义 / 本机</option>'+groups+'</select></label></div>'
}
function savedModel(s){
 const m=s.config.model,profile=providerAt(m.base)
 if(!m.base)return '<div class="mxa-no-model">选择服务商后自动填入地址和协议。可先保存密钥，稍后再选模型。</div>'
 const status=s.hasModel?(s.modelAccess?.remembered?'密钥已存入钥匙串':'密钥仅本次有效'):
  s.modelAccess?.locked?'钥匙串暂不可用':'未设置密钥'
 const name=profile?.label||'自定义 / 本机'
 const date=m.savedAt?new Date(m.savedAt):null
 const when=date&&Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):''
 const extra=m.alternatives?.length?'<div class="mxa-alt"><span>其他模型</span>'+E(m.alternatives.join('、'))+'</div>':''
 const show=s.hasModel&&s.modelAccess?.viewer?btn('查看完整密钥','agViewModelKey',{},'text','agShowKey'):''
 return '<section class="mxa-saved-model" aria-label="已保存的 API 配置">'+
  '<div class="mxa-model-name"><span>已保存</span><strong>'+E(name)+'</strong><b>'+E(m.name||'待选择文字模型')+'</b>'+
  (when?'<time>'+E(when)+' 保存</time>':'')+'</div>'+
  '<div class="mxa-endpoint"><span>API 地址</span><code>'+E(m.base)+'</code></div>'+extra+
  '<div class="mxa-key-state"><span>API 密钥</span>'+(s.hasModel?'<b aria-hidden="true">••••••••</b>':'')+
  '<small>'+E(status)+'</small>'+show+'</div></section>'
}
function generalSettings(s){
 return '<div class="mxa-api-heading"><h3>大模型 API</h3>'+
  btn(s.config.model.base?'管理配置':'配置 API','agConfig',{tab:'model'},'soft','ai')+'</div>'+
  (s.config.model.base?savedModel(s):sub('还没有保存模型配置。可从国内、国外服务商或自定义接口中选择。'))+
  K.teacherNav.preferences()
}
function modelSecret(s){
 const locked=s.modelAccess?.locked,stored=s.modelAccess?.remembered
 const hint=s.hasModel?'••••••••  留空保留，输入可替换':'只粘贴密钥值，不含 Bearer'
 return '<label><span>API 密钥</span><input name="token" type="password" maxlength="2048" autocomplete="new-password" spellcheck="false" placeholder="'+hint+'"></label>'+
  '<div class="mxa-key-options">'+
  (s.modelAccess?.available?check('remember','保存到这台 Mac 的钥匙串',stored||locked):
    sub('密钥仅在本机服务运行期间有效。'))+
  (s.hasModel||locked?check('clear','移除已保存的密钥'):'')+'</div>'+
  (locked&&s.modelAccess?.available?btn('重新读取钥匙串','agRestoreModel',{},'soft'):'')+
  (locked?sub('暂时无法读取钥匙串。请解锁并重试，或在本机重新填写密钥。'):'')
}
function bindProviders(f){
 const picker=f.querySelector('.mxa-services select'),info=f.querySelector('.mxa-service-note')
 const fields=f.elements,base=fields.base,token=fields.token,initial=G.state.config.model
 const initialPlaceholder=token.placeholder,initialName=fields.name.placeholder
 const badge=f.closest('.mxa-prefs').querySelector('header > :last-child')
 const updatePolicy=()=>{badge.textContent=modelTitle(fields.policy.value)}
 fields.policy.addEventListener('change',updatePolicy)
 const fieldsForService=['name','alternatives','vision','asr']
 const cache=new Map()
 const key=()=>bare(base.value)
 const remember=()=>cache.set(key(),Object.fromEntries(['base','format','policy',...fieldsForService].map(k=>[k,fields[k].value])))
 let tokenFor='',custom=''
 const rememberInitially=!!fields.remember?.checked
 const dirty=f.closest('.mxa-prefs').querySelector('.mxa-dirty')
 const trackEdits=()=>{dirty.hidden=false}
 f.addEventListener('input',e=>{if(!e.target.closest('.mxa-connection'))trackEdits()})
 function refresh(){
  const profile=providerAt(base.value)
  picker.value=profile?.base||''
  const switched=key()!==bare(initial.base)
  updatePolicy()
  token.placeholder=switched?'填写当前地址的密钥，不会沿用其他服务的密钥':initialPlaceholder
  if(fields.clear){
   fields.clear.closest('label').hidden=switched
   if(switched)fields.clear.checked=false
  }
  fields.name.placeholder=profile?'例如 '+profile.example:initialName
  info.innerHTML=profile?E(profile.note)+' <a href="'+E(profile.docs)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">官方说明 ↗</a>':
   '可填兼容的 HTTPS 根地址或本机模型地址。'
  const fill=f.querySelector('.mxa-fill-example')
  fill.hidden=!profile
  if(profile){fill.title='填入 '+profile.example;fill.setAttribute('aria-label','填入示例模型 '+profile.example)}
 }
 function forgetKey(){
  token.value='';tokenFor=''
  if(fields.clear)fields.clear.checked=false
 }
 token.addEventListener('input',()=>{tokenFor=token.value?key():''})
 base.addEventListener('input',()=>{
  if(token.value&&tokenFor&&tokenFor!==key())forgetKey()
  if(fields.remember)fields.remember.checked=key()===bare(initial.base)&&rememberInitially
  if(!providerAt(base.value))custom=key()
  refresh()
 })
 base.addEventListener('change',()=>{if(token.value)tokenFor=key()})
 picker.addEventListener('change',()=>{
  const next=providerAt(picker.value)
  const target=next?.base||custom
  if(key()===target)return
  if(key()&&token.value&&!confirm('切换服务商会清空输入框中尚未保存的密钥。继续切换？')){refresh();return}
  if(!providerAt(base.value))custom=key()
  remember()
  if(key())forgetKey()
  if(token.value)tokenFor=target
  const stored=cache.get(target)
  base.value=target
  fields.format.value=stored?.format||next?.format||'chat'
  fields.policy.value=fields.policy.value==='off'?'off':stored?.policy||(next?'ask':'local')
  for(const k of fieldsForService)fields[k].value=stored?.[k]||''
  if(fields.remember)fields.remember.checked=target===bare(initial.base)&&rememberInitially
  refresh()
  fields.format.dispatchEvent(new Event('input',{bubbles:true}))
  if(!next)base.focus()
 })
 f.querySelector('.mxa-fill-example').onclick=()=>{
  const item=providerAt(base.value)
  if(!item)return
  fields.name.value=item.example
  fields.name.dispatchEvent(new Event('input',{bubbles:true}))
  fields.name.focus()
 }
 refresh()
}
const {btn,esc:E,handlers:H,tag,note,fail,form,sub,check,input,area,select,para,row,$,submit}=K
const {api,showBox,foot,tip,busy}=G,modal=$('#modal')
const tabs=[['general','通用','tnGear'],['model','大模型 API','ai'],['voice','语音输入','qbMic'],['skill','Skill 教学技能','docs'],['mcp','MCP 工具','tune'],['network','本机与网络','panel']]
const local='local:teaching'
const modelTitle=x=>x==='local'?'限本机模型':x==='ask'?'逐次确认':'已停用'
const toolUrl=cfg=>cfg.url===local?'本机示例 · 教学卡片':cfg.url
let found,panel,rev,output,probe,viewing
Object.assign(paths,{agShowKey:'M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7-10-7-10-7ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',tnLink:'M9 15l6-6M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2'})
function cancelProbe(){
 if(probe){probe.controller.abort();probe.release();probe=null}
}
function watchConnection(f){
 f.addEventListener('input',()=>{
  cancelProbe()
  const target=f.querySelector('.mxa-connection')
  target.hidden=true;target.replaceChildren()
  $('#mxa-result')?.replaceChildren()
 })
 modal.addEventListener('close',cancelProbe,{once:true})
}
function connectionMessage(f,state,title,detail='',models=[]){
 const target=f.querySelector('.mxa-connection')
 target.hidden=false;target.dataset.state=state
 target.innerHTML='<strong>'+E(title)+'</strong>'+(detail?sub(detail):'')
 if(models.length){
  const select=document.createElement('select')
  select.setAttribute('aria-label','选择读取到的模型')
  select.add(new Option('选择一个模型填入默认文字模型 ID',''))
  for(const id of models)select.add(new Option(id,id))
  select.onchange=()=>{
   if(!select.value)return
   f.elements.name.value=select.value
   f.elements.name.dispatchEvent(new Event('input',{bubbles:true}))
   connectionMessage(f,'info','已填入模型 ID','再点「测试连接」，检查该模型能否返回文字。')
  }
  target.append(select)
 }
 target.scrollIntoView({block:'nearest'})
}
function offerProxy(f,host){
 const box=f.querySelector('.mxa-connection')
 const action=document.createElement('button')
 action.type='button';action.className='soft'
 action.textContent='仅为 '+host+' 设置代理兼容'
 action.onclick=async()=>{
  if(!action.isConnected||!modal.open)return
  if(!confirm('确认本机正在使用可信代理？\n仅允许 '+host+' 使用本机代理映射的 198.18 或 198.19 地址，仍校验 HTTPS 证书。此项保存在本机，可在「本机与网络」取消。不会修改系统设置或自动发送密钥。'))return
  try{
   const cfg=current(),hosts=[...new Set([...cfg.proxyHosts,host])]
   action.disabled=true
   const s=await api('settings',{part:'network',revision:rev,data:{hosts:hosts.join('\n')}})
   G.apply(s)
   if(!f.isConnected||!modal.open)return
   rev=s.config.revision
   if(action.isConnected)connectionMessage(f,'info','已开启 '+host+' 的代理兼容','表单内容已保留。请再次点击「测试连接」。')
  }catch(e){if(action.isConnected){action.disabled=false;fail(e.message)}}
 }
 box.append(action)
 box.scrollIntoView({block:'nearest'})
}
async function checkConnection(el){
 const f=el.form,fields=f.elements,m=current().model
 if(probe){
  cancelProbe();connectionMessage(f,'info','已停止等待','已发出的请求可能仍会计费。')
  return
 }
 const address=fields.base.value.trim(),name=fields.name.value.trim()
 const policy=fields.policy.value,format=fields.format.value
 const invalid=(msg,field)=>{
  field.focus({preventScroll:true})
  connectionMessage(f,'error','尚未发出测试',msg)
 }
 if(!address)return invalid('请填写 API 根地址。模型 ID 可留空以尝试读取模型列表。',fields.base)
 if(policy==='off')return invalid('请先选择本机模型或逐次确认外部服务。',fields.policy)
 let u
 try{u=new URL(address)}catch{return invalid('请检查 API 根地址，应包含 http:// 或 https://。',fields.base)}
 if(u.username||u.password||u.search||u.hash)return invalid('根地址不能带账号、密码或查询参数。请将密钥单独填写。',fields.base)
 const external=u.hostname!=='127.0.0.1'
 if(external&&policy!=='ask')return invalid('此地址为外部服务，请选择「允许外部服务，每次确认」。',fields.policy)
 if(external&&u.protocol!=='https:')return invalid('外部服务须使用 HTTPS 地址。',fields.base)
 const clear=!!fields.clear?.checked
 if(clear&&fields.token.value)return invalid('请取消清除密钥，或移除新输入的密钥。',fields.clear)
 const changed=u.href.replace(/\/+$/,'')!==m.base
 const method=name?'发送固定短消息 OK 给「'+name+'」':'请求读取可用模型列表'
 const notice=changed&&G.state.hasModel&&!fields.token.value?'地址已更改，不会使用之前的密钥。\n':''
 if((external||changed&&fields.token.value)&&!confirm('测试以下 API 连接？\n'+u.href+'\n'+notice+method+'。不发送问卷或教学资料。本次计一次请求，服务商可能收费。'))return
 const controller=new AbortController(),label=el.querySelector('span')
 const save=f.querySelector('button[type=submit]')
 const ticket=probe={controller,release:()=>{label.textContent='测试连接';save.disabled=false}}
 label.textContent='停止测试';save.disabled=true
 $('#mxa-result')?.replaceChildren()
 connectionMessage(f,'info','正在测试…',method+'，最多等待 30 秒。')
 try{
  const result=await api('model-probe',{address,revision:rev,consented:true,approved:external,format,policy,name,clear,token:fields.token.value.trim()},null,controller.signal)
  if(probe!==ticket||!el.isConnected||!modal.open)return
  G.state.used=result.used
  $('#mxa-meter').textContent='今日已用 '+result.used+' / '+m.daily+' 次'
  const title=result.passed?(name?'连接成功 · '+name:'模型列表可访问'):(result.httpStatus?'服务已响应 · 测试未通过':'连接失败')
  const detail=[result.httpStatus?'HTTP '+result.httpStatus:'',result.ms+' ms',result.message].filter(Boolean).join(' · ')
  connectionMessage(f,result.passed?'success':'error',title,detail,result.models)
  if(external&&!result.passed&&(result.proxyHost===u.hostname||result.message==='域名指向代理保留地址。请先在「本机与网络」核对代理设置。')&&!current().proxyHosts.includes(u.hostname))offerProxy(f,u.hostname)
 }catch(e){
  if(probe===ticket&&el.isConnected&&modal.open)connectionMessage(f,'error','测试未完成',e.message)
 }finally{
  if(probe===ticket){probe=null;ticket.release()}
 }
}
const optional=(k,label,v,max=96,hint='')=>input(k,label,v||'','text',max,false).replace('<input ','<input autocomplete="off" spellcheck="false" placeholder="'+E(hint)+'" ')
const n=(k,label,v,min,max)=>'<label><span>'+E(label)+'</span><input type="number" required name="'+k+'" value="'+v+'" min="'+min+'" max="'+max+'" step="1"></label>'
const secret=exists=>'<label><span>密钥 '+(exists?' · 已在内存中设置':'（可选）')+'</span><input name="token" type="password" maxlength="2048" autocomplete="new-password" placeholder="'+(exists?'留空保留当前值':'仅填写密钥值，支持 Bearer')+'"></label>'+
 (exists?check('clear','清除本次会话的密钥'):'')+sub('仅本机服务内存使用。重启后需重填，更换地址会清除旧值。')
const grid=(...values)=>'<div class="mxa-grid">'+values.join('')+'</div>'
const actions=(label='保存设置')=>foot(sub('仅此本机试用空间')+submit(label))
const mcpRow=t=>'<strong>'+E(t.name)+'</strong>'+sub(t.info)
function models(s){
 const m=s.config.model
 const enabled=s.canModel&&m.name
 const test=enabled?'<section class="mxa-test"><h3>测试已保存的模型</h3>'+
  sub(m.base+' · 测试仅发送虚构示例，每次计一次调用。')+
  '<div class="mxa-probe">'+select('trialModel','测试问卷的模型',[m.name,...m.alternatives||[]],m.name)+
  btn('发送示例题测试','agSurveyTest',{},'soft','tQuiz')+'</div>'+
  sub('发送“你常用哪种学习工具？”并要求改为必答。不会发送当前问卷。')+
  '<details><summary>测试资料整理</summary>'+sub('用默认文字模型整理一句关于运动轴线的示例。')+
   btn('发送示例并测试','agTest',{},'soft')+'</details></section>':''
 return '<header><h3>大模型 API</h3><small class="mxa-dirty" hidden>有修改未保存</small>'+tag(modelTitle(m.policy))+'</header>'+
  savedModel(s)+
  form('agSet',grid(providerPanel(),select('policy','调用范围',[['local','仅允许本机模型'],['ask','允许外部服务，每次确认'],['off','停用模型 API']],m.policy))+
   '<div class="mxa-service-note" aria-live="polite"></div>'+
   '<div class="mxa-grid mxa-base-grid">'+optional('base','API 根地址（含版本路径）',m.base,400,'https://服务域名/v1 或 http://127.0.0.1:端口/v1')+
   select('format','接口协议',[['chat','Chat Completions'],['responses','Responses']],m.format)+'</div>'+
   grid('<div class="mxa-service-model">'+optional('name','默认文字模型 ID',m.name,96,'留空可测试读取模型列表')+'<button class="mxa-fill-example" type="button" hidden>填入示例</button></div>',optional('alternatives','其他文字模型 ID（选填）',(m.alternatives||[]).join(', '),1300,'同一服务，逗号分隔，最多 12 个'))+
   modelSecret(s)+
   '<details class="mxa-advanced"><summary>语音、视觉与调用上限</summary>'+
   grid(optional('asr','语音转写模型 ID（选填）',m.asr),optional('vision','视觉模型 ID（选填）',m.vision),
    select('lang','识别语言',[['zh-CN','中文'],['en-US','英语']],m.lang),n('minutes','单份资料最长分钟数',m.minutes,1,180),
    n('calls','资料整理单份调用上限',m.calls,1,8),n('daily','每日调用上限',m.daily,1,500))+
   sub('调用次数按北京时间重置。实际收费以服务方为准。')+'</details>'+
   '<div class="mxa-connection" role="status" aria-live="polite" hidden></div>'+
   foot('<span class="sub" id="mxa-meter">今日已用 '+s.used+' / '+m.daily+' 次</span>'+btn('测试连接','agConnect',{},'soft','tnLink')+submit('保存模型设置')),'',{part:'model'})+
   (enabled?test:sub(m.base&&m.name?'当前调用范围不允许使用这个地址，请调整范围后保存。':'保存文字模型后，还可以用示例题验证问卷修改能力。'))
}
const presets=[
 {name:'案例拆解',points:4,focus:'情境、冲突、镜头选择、转折、证据',instructions:'只引用案例中能核对的关键段落或时间点，说明创作选择、视听效果及可讨论的另一种方案，标明推断。',question:'围绕「{知识点}」，换一种机位或剪法会产生什么变化？'},
 {name:'操作示范',points:5,focus:'准备、步骤、关键操作、易错点、验收',instructions:'把有原文支持的操作按先后顺序整理，说明关键动作、常见错误及成品如何检查。不要补造缺失步骤。',question:'请独立演示「{知识点}」，你会如何检查操作是否正确？'},
 {name:'原理与结构',points:3,focus:'定义、原理、结构、条件、因果、反例',instructions:'先找定义，再寻找有原文支持的结构、因果及适用条件。区分事实与作者意见。',question:'「{知识点}」需要哪些前提？能否找出一个不适用的情境？'}
]
const skillKeys=['name','points','focus','instructions','question','enabled','ocr','extraFrames','link']
const pickSkill=s=>Object.fromEntries(skillKeys.map(k=>[k,s[k]]))
function skills(s,old){
 const k=old||s.config.skill,h=s.config.history
 return '<header><h3>从原件提取教学知识</h3>'+tag('当前 V'+s.config.skill.version)+'</header>'+
  sub('采用可编辑的教学步骤。原件入库后，技能可以整理内容、自动关联节点和拟定课堂追问。审核与引用由教师决定。')+
  '<details class="mxa-more"><summary>视频号原片 · WorkBuddy 接收</summary>'+
   sub('在弥帧大脑粘贴分享链接和备注。点「接收原片」可选择 mix-download-skill 的案例文件夹，或查看本条视频的接收目录。')+
   sub('只接收分享编号一致的本机 MP4。下载由 WorkBuddy 完成，这里不读取元宝登录信息。原片到达后按下方设置整理。')+'</details>'+
  '<div class="mxa-presets">'+presets.map((p,i)=>btn(p.name,'agPreset',{i},'soft')).join('')+
    btn('导入配置','agImportSkill',{},'text')+btn('导出当前版本','agExportSkill',{},'text')+
    '<input id="mxa-import" type="file" accept=".json" hidden></div>'+
   (old?tip('正在查看'+(k.version?' V'+k.version:'新模板')+' 的设置，保存后将成为新版本。'):'')+
  form('agSet',grid(input('name','技能名称',k.name,'text',36),n('points','最多推荐知识点数',k.points,1,8))+
   check('enabled','生成知识点候选（关闭后手动选原文）',k.enabled)+
   check('ocr','本机识别图片和无字幕画面中的文字',k.ocr)+
   check('extraFrames','有字幕时也抽帧识别文字，最多 12 帧',k.extraFrames)+
   check('link','提取后自动关联课程图谱，交由教师审核',k.link)+
   sub((s.capabilities.semantic?'本机中文语义模型已就绪':'当前使用本机关键词匹配')+'。审核记忆只在本课程使用，可在大脑首页查看或暂停。')+
   optional('focus','优先关注（本机摘录也生效）',k.focus,160,'例如，镜头衔接、视线方向、机位变化')+
   area('instructions','发给文字模型的整理要求',k.instructions,1400,true,3)+
   area('question','备课追问模板，用 {知识点} 代入所选要点',k.question,220,true,2)+
   sub('只接受文本和选项，不运行导入脚本。本机规则按用词筛选原文，只有启用文字模型才解读自然语言要求。')+
   actions('保存新版本'),'',{part:'skill'})+
  (h.length?'<details class="mxa-more"><summary>历史版本 · '+h.length+'</summary>'+
    h.map(k=>row('V'+k.version+' · '+k.name,k.focus||k.question,btn('载入','agHistory',{version:k.version},'text'))).join('')+'</details>':'')
}
function tools(s){
 const m=s.config.mcp
 return '<header><h3>只读工具服务</h3>'+tag(m.enabled?'已启用':'未启用')+'</header>'+
  sub('支持 MCP Streamable HTTP。先连接并检查工具，再逐项授权。请只连接你信任的服务，工具声明由提供方给出。')+
  form('agSet',optional('url','服务端点',m.url,400,'https://服务域名/mcp')+
   btn('填入本机示例','agDemo',{},'soft','mbSource')+
   sub('本机示例通过真实 MCP 连接检索 3 张自带教学卡片，不需要密钥。')+
   check('enabled','启用这个端点',m.enabled)+secret(s.hasMcp)+
   actions('保存 MCP 设置'),'',{part:'mcp'})+
   (m.enabled?'<section class="mxa-test"><h3>已保存的端点</h3>'+sub(toolUrl(m))+
    btn('连接并检查工具','agDiscover',{},'soft')+
    (m.allowed.length?btn('撤销全部授权','agRevoke',{},'text'):'')+
    '<div id="mxa-found">'+(found?toolList(m):m.allowed.length?m.allowed.map(t=>row(t.name,t.info,btn('调用','agTool',{name:t.name},'soft'))).join(''):sub('还没有授权工具。'))+'</div></section>':'')
}
function toolList(m){
 if(!found.length)return sub('没有发现工具。')
 return form('agAllow',found.map((t,i)=>'<div class="mxa-tool">'+
  (t.ready?check('t'+i,t.name,m.allowed.some(x=>x.fingerprint===t.fingerprint)):E(t.name)+' '+tag('非只读或参数不兼容'))+
  sub(t.info)+'</div>').join('')+sub('调用前会再次核对工具定义，仅发送你填写的参数。'), '保存工具授权')
}
function voice(s){
 const mode=s.config.dictation||'native',m=s.config.model,cap=s.capabilities
 const languages=(cap.languages||[]).map(x=>x.replace('_','-'))
 const available=cap.ffmpeg&&languages.some(x=>x.startsWith(m.lang.slice(0,2)))
 const remote=s.canModel&&m.asr
 return '<header><h3>语音输入</h3>'+tag(mode==='native'?'本机听写':'转写 API')+'</header>'+
  sub('点一下麦克风开始说话，再点一次停止。识别结果会放回输入框，编辑后按发送。单次最长 90 秒。')+
  form('agSet',grid(select('dictation','问卷听写方式',[['native','本机离线听写'],['api','使用语音转写 API']],mode),
   select('lang','识别语言（与资料转写共用）',[['zh-CN','中文'],['en-US','英语']],m.lang))+
   '<h3>本机离线听写</h3>'+sub(cap.building?'正在检查本机能力，请稍后重新打开。':available?'已就绪 · '+languages.join('、'):'本机尚未就绪，请检查音频工具与已安装的听写语言。')+
   sub('默认仅在本机处理。若识别失败，保留已输入的文字，不会自动改用外部服务。')+
   '<h3>语音转写 API</h3>'+sub(remote?m.asr+' · '+m.base:'请先在「大模型 API」中配置语音转写模型 ID 和调用范围。')+
   sub('外发录音前会单独确认。语音转写计入每日调用次数。录音临时文件在转写结束后清理。')+
   actions('保存语音设置'),'',{part:'voice'})+btn('配置大模型 API','agConfig',{tab:'model'},'text','ai')
}
function network(s){
 const c=s.capabilities
 return '<h3>本机空间</h3>'+form('agSet',input('alias','入口名称',s.config.alias,'text',14),'保存名称',{part:'alias'})+
  '<div class="mxa-context">'+tag('音视频 '+(c.ffmpeg?'就绪':'不可用'))+tag('文字识别 '+(c.building?'准备中':c.ocr?'就绪':'不可用'))+
   tag('PDF '+(c.pdf?'就绪':'未就绪'))+tag('图谱 '+(c.building?'准备中':c.semantic?'本机语义模型':'关键词匹配'))+tag('本机语音 '+(c.languages.join('、')||'暂未检测到'))+'</div>'+
  sub('个人收件箱在此浏览器中。你确认整理的副本、原件、知识、审核记录和备课草稿由本机服务保存。仅供这台电脑上的单人测试。')+
  '<h3>网络代理兼容</h3>'+sub('默认仅访问可验证的公网 HTTPS 地址。如可信本机代理把域名解析到 198.18 或 198.19 地址段，可单独填写确切域名。不会放行内网，仍需验证证书。')+
  form('agSet',area('hosts','允许使用代理映射的域名，每行一个',s.config.proxyHosts.join('\n'),2400,false,4)+
   sub('最多 16 个域名，不接受通配符。删除条目并保存可取消兼容。')+actions('保存网络设置'),'',{part:'network'})
}
function render(which='model',history){
 viewing?.abort()
 cancelProbe()
 panel=which
 const s=G.state
 rev=s.config.revision
 const body={general:generalSettings,model:models,voice,skill:skills,mcp:tools,network}[which]
 showBox('设置','<nav class="mxa-tabs" aria-label="设置分类">'+tabs.map(([tab,t,icon])=>btn(t,'agConfig',{tab},tab===which?'soft':'text',icon)
  .replace('<button ','<button aria-pressed="'+(tab===which)+'" ')).join('')+'</nav>'+
  '<div class="mxa-prefs">'+body(s,history)+'<div role="status" id="mxa-result"></div></div>','mxa-config mxa-settings')
 const details=modal.querySelector('.mxa-advanced')
 if(details){
  details.addEventListener('invalid',()=>{details.open=true},true)
  watchConnection(details.closest('form'))
  bindProviders(details.closest('form'))
 }
 modal.querySelector('.mxa-tabs [aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function saved(s,message){
 G.apply(s);found=null
 render(panel)
 $('#mxa-result').innerHTML=tip(message)
 note(message)
}
function current(){
 if(rev!==G.state.config.revision)throw Error('设置已更新，请关闭并重新进入。')
 return G.state.config
}
function argsForm(t){
 return t.fields.map((field,i)=>{
  const label=field.name+' '+field.label+(field.required?'（必填）':''),key='arg'+i
  if(field.type==='boolean'||field.enum.length)return select(key,label,[['','不填写'],...(field.type==='boolean'?[['true','是'],['false','否']]:field.enum)],'')
  return input(key,label,'',field.type==='string'?'text':'number',600,field.required).replace('type="number"','type="number" step="'+(field.type==='integer'?'1':'any')+'"')
 }).join('')
}
function inspectTool(name){
 const cfg=current().mcp,t=cfg.allowed.find(x=>x.name===name)||cfg.allowed[0]
 if(!cfg.enabled||!t)return fail('请先连接并授权只读工具。')
 output=null
 showBox('调用只读工具',select('tool','已授权工具',cfg.allowed.map(x=>x.name),t.name)+
  tip(toolUrl(cfg))+sub(t.info)+
  form('agCall',argsForm(t)+check('consent','仅发送以上参数，我已核对接收方、授权和隐私范围')+
    foot(btn('返回设置','agConfig',{tab:'mcp'},'text')+submit('调用工具')),'',{name:t.name})+
   '<div id="mxa-output"></div>','mxa-config')
 modal.querySelector('[name=tool]').onchange=e=>inspectTool(e.target.value)
}
Object.assign(H,{
 async agConfig({tab='model'}={}){
  if(!tabs.some(([k])=>k===tab))return
  found=null
  await G.refresh();render(tab)
 },
 async agViewModelKey(_,el){
  const cfg=current()
  if(!G.state.hasModel||!G.state.modelAccess?.viewer)return fail('请先在本机保存模型密钥。')
  if(!confirm('在本机查看 '+(providerAt(cfg.model.base)?.label||'已保存服务')+' 的完整 API 密钥？\n请先停止投屏和录屏。通过 Mac 身份验证后，本机窗口最多显示 20 秒。'))return
  const controller=new AbortController(),cancel=()=>controller.abort()
  viewing=controller
  modal.addEventListener('close',cancel,{once:true})
  try{
   await busy(el,'请在 Mac 完成验证…',async()=>{
    await api('model-view',{consented:true,address:cfg.model.base,revision:rev},null,controller.signal)
   })
  }catch(e){if(!controller.signal.aborted)fail(e.message)}
  finally{
   modal.removeEventListener('close',cancel)
   if(viewing===controller)viewing=null
  }
 },
 async agRestoreModel(_,el){
  const f=el.form
  if(!f.closest('.mxa-prefs').querySelector('.mxa-dirty').hidden)return fail('请先保存或撤销当前输入，再重新读取钥匙串。')
  const revision=rev
  await busy(el,'正在读取…',async()=>{
   const result=await api('model-restore',{revision})
   if(el.isConnected&&modal.open)saved(result,'钥匙串已解锁，可测试连接。')
   else G.apply(result)
  })
 },
 async agSet(p,el){
  const {part,clear,remember,...data}=p
  const token=(data.token||'').trim();delete data.token
  const cfg=current(),revision=rev
  if(part==='model'){
   data.base=data.base.trim()
   if(!data.base&&token){
    el.elements.base.focus({preventScroll:true})
    connectionMessage(el,'error','尚未保存','还需要 API 根地址。输入框里的密钥已保留，请补充地址并测试连接。')
    return
   }
   if(!data.base&&!cfg.model.base&&!data.name&&!data.asr&&!data.vision){
    connectionMessage(el,'error','尚未保存','请先选择服务商或填写 API 根地址。')
    return
   }
   for(const key of ['calls','daily','minutes'])data[key]=Number(data[key])
   if(data.base&&/\/(chat\/completions|responses|audio\/transcriptions|models)\/?$/i.test(data.base.trim()))return fail('请填写 API 根地址，移除末尾的具体接口路径。')
  }
  if(part==='skill')data.points=Number(data.points)
  if(clear&&token)return fail('如要更换密钥，取消勾选清除并输入新值。')
  if(part==='mcp'&&data.url===local&&token)return fail('本机示例不使用密钥，请清空输入。')
  if(part==='model'){
   const changing=bare(cfg.model.base)!==bare(data.base)
   const forget=cfg.model.base&&(G.state.hasModel||G.state.modelAccess?.locked)&&(changing||clear)
   if(forget&&!confirm('保存后将移除当前配置的密钥。请先确定仍能从服务商处获取密钥。继续保存？'))return
   if(!forget&&!remember&&G.state.modelAccess?.remembered&&!confirm('将从钥匙串移除密钥，仅保留到本机服务关闭。继续？'))return
  }
  if((part==='model'&&cfg.model.base!==data.base||part==='mcp'&&cfg.mcp.url!==data.url)&&token&&!confirm('请核对将使用新密钥的服务地址\n'+(data.url||data.base)))return
  await busy(el,'正在保存…',async()=>{
   const result=await api('settings',{part,data,token,clear,remember,revision})
   if(el.elements.token)el.elements.token.value=''
   if(el.isConnected&&modal.open){
    saved(result,part==='model'&&result.config.model.base&&!result.config.model.name?'配置已保存。可点「测试连接」选择文字模型。':part==='alias'?'入口名称已更新。':part==='skill'?'已保存 V'+result.config.skill.version+'，新整理任务将按此执行。':'设置已保存。')
    if(part==='mcp'&&result.config.mcp.enabled)modal.querySelector('[data-a=agDiscover]')?.scrollIntoView({block:'center'})
   }else G.apply(result)
  })
 },
 agPreset({i}){
  if(!presets[i])return
  render('skill',{...current().skill,...presets[i],version:0,enabled:true})
 },
 agImportSkill(){
  const picker=$('#mxa-import')
  picker.onchange=async()=>{
   const file=picker.files[0]
   if(!file)return
   try{
    if(file.size>16384)throw Error()
    const s=JSON.parse(await file.text())
    if(s.schema!=='mix.teaching-skill/1'||Object.keys(s).some(k=>!['schema','skill'].includes(k))||
     Object.keys(s.skill).some(k=>!skillKeys.includes(k))||skillKeys.some(k=>typeof s.skill[k]!==typeof current().skill[k])||
     !Number.isInteger(s.skill.points)||s.skill.points<1||s.skill.points>8)throw Error()
    if(picker.isConnected&&modal.open)render('skill',{...pickSkill(s.skill),version:0})
   }catch{picker.value='';fail('请导入本系统导出的教学技能 JSON，最大 16 KB。不接受脚本或额外权限。')}
  }
  picker.click()
 },
 agExportSkill(){
  const s=current().skill,a=document.createElement('a')
  const file=new Blob([JSON.stringify({schema:'mix.teaching-skill/1',skill:pickSkill(s)},null,2)],{type:'application/json'})
  const url=URL.createObjectURL(file)
  a.href=url;a.download='teaching-skill-v'+s.version+'.json';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),3000)
 },
 agHistory({version}){const s=current().history.find(x=>x.version===version);if(s)render('skill',s)},
 agDemo(p,el){
  const f=el.form.elements
  f.url.value=local;f.enabled.checked=true;f.token.value=''
  if(f.clear)f.clear.checked=true
  f.url.focus()
 },
 agConnect:async(p,el)=>checkConnection(el),
 async agSurveyTest(p,el){
  const m=current().model,model=modal.querySelector('[name=trialModel]').value
  const plan={title:'连接测试',intro:'',allowEdit:false,items:[globalThis.MixSurvey.field('short','q1','你常用哪种学习工具？')]}
  const external=new URL(m.base).hostname!=='127.0.0.1'
  if(external&&!confirm('将一条虚构示例题发送给 '+model+' 验证修改能力？\n'+m.base+'\n本次请求可能产生费用。'))return
  await busy(el,'正在测试…',async()=>{
   $('#mxa-result').replaceChildren()
   const result=await api('survey-edit',{revision:rev,address:m.base,consented:true,approved:external,course:K.view.course,model,
    plan,focus:'q1',input:'只把第 1 题设为必答，保留其余全部内容。'})
   if(!el.isConnected||!modal.open)return
   plan.items[0].required=true
   G.state.used=result.used
   $('#mxa-meter').textContent='今日已用 '+result.used+' / '+m.daily+' 次'
   const valid=JSON.stringify(result.plan)===JSON.stringify(globalThis.MixSurvey.cleanPlan(plan))
   $('#mxa-result').innerHTML=tip(model+(valid?' 已将示例题改为必答，问卷修改测试通过。':' 已返回内容，但没有按要求只改必答设置。请核对模型。'))
   $('#mxa-result').scrollIntoView({block:'nearest'})
  })
 },
 async agTest(p,el){
  const m=current().model
  await busy(el,'正在测试…',async()=>{
   const r=await api('model-test',{consented:true,address:m.base,revision:rev})
   if(!el.isConnected)return
   G.state.used=r.used;render('model')
   $('#mxa-result').innerHTML=tip(r.message);$('#mxa-result').scrollIntoView({block:'nearest'})
  })
 },
 agDiscover:(p,el)=>busy(el,'正在连接…',async()=>{
  const m=current().mcp
  const result=await api('mcp-list',{consented:true,address:m.url,revision:rev})
  if(!el.isConnected||!modal.open)return
  found=result.list
  $('#mxa-found').innerHTML=toolList(m)
  $('#mxa-found').scrollIntoView({block:'nearest'})
 }),
 async agAllow(p){
  current()
  const fingerprints=found.filter((x,i)=>x.ready&&p['t'+i]).map(t=>t.fingerprint)
  saved(await api('mcp-allow',{fingerprints,revision:rev}),'授权已更新。')
  $('#mxa-found').scrollIntoView({block:'nearest'})
 },
 async agRevoke(){
  current()
  saved(await api('mcp-allow',{fingerprints:[],revision:rev}),'已撤销全部工具授权。')
 },
 async agTool({name}){
  await G.refresh();rev=G.state.config.revision
  inspectTool(name)
 },
 async agCall(p,el){
  if(!p.consent)return fail('请核对参数，确认后调用。')
  const m=current().mcp,t=m.allowed.find(x=>x.name===p.name)
  if(!t)return fail('请重新选择工具。')
  const args=Object.fromEntries(t.fields.map((f,i)=>[f.name,p['arg'+i]]))
  output=null;$('#mxa-output').innerHTML=''
  await busy(el,'正在调用…',async()=>{
   const result=await api('mcp-call',{consented:true,address:m.url,name:t.name,fingerprint:t.fingerprint,revision:rev,args})
   if(!el.isConnected||!modal.open)return
   output={title:'MCP · '+t.name,text:result.text}
   $('#mxa-output').innerHTML='<h3>返回内容</h3>'+area('contents','先审核，按需修改后收集',result.text,3500,true,6)+
    (K.page==='brain'?btn('收进大脑','agKeepTool',{},'primary','mbBrain'):sub('请从大脑入口调用工具以收集结果。'))
   $('#mxa-output').scrollIntoView({block:'nearest'})
  })
 },
 async agKeepTool(){
  const text=$('#mxa-output textarea')?.value.trim()
  if(!output||!text)return fail('请保留要收集的文字。')
  await H.mbAgentSave({title:output.title,text})
 }
})
})(globalThis.Kickoff,globalThis.Kickoff?.agent)
