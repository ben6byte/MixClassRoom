'use strict'
// Explicit service agreements. Tokens are write-only and never pass through the lesson edit buffer.
;(function(K,G){
const {btn,esc:E,handlers:H,tag,note,fail,form,sub,check,input,area,select,para,row,$,submit}=K
const {api,showBox,foot,tip,busy}=G,modal=$('#modal')
const tabs=[['model','大模型 API'],['skill','Skill 教学技能'],['mcp','MCP 工具'],['network','本机与网络']]
const local='local:teaching'
const modelTitle=x=>x==='local'?'限本机模型':x==='ask'?'逐次确认':'已停用'
const toolUrl=cfg=>cfg.url===local?'本机示例 · 教学卡片':cfg.url
let found,panel,rev,output
const optional=(k,label,v,max=96,hint='')=>input(k,label,v||'','text',max,false).replace('<input ','<input autocomplete="off" spellcheck="false" placeholder="'+E(hint)+'" ')
const n=(k,label,v,min,max)=>'<label><span>'+E(label)+'</span><input type="number" required name="'+k+'" value="'+v+'" min="'+min+'" max="'+max+'" step="1"></label>'
const secret=exists=>'<label><span>密钥 '+(exists?' · 已在内存中设置':'（可选）')+'</span><input name="token" type="password" maxlength="2048" autocomplete="new-password" placeholder="'+(exists?'留空保留当前值':'仅填写密钥值，支持 Bearer')+'"></label>'+
 (exists?check('clear','清除本次会话的密钥'):'')+sub('仅本机服务内存使用。重启后需重填，更换地址会清除旧值。')
const grid=(...values)=>'<div class="mxa-grid">'+values.join('')+'</div>'
const actions=(label='保存设置')=>foot(sub('仅此本机试用空间')+submit(label))
const mcpRow=t=>'<strong>'+E(t.name)+'</strong>'+sub(t.info)
function models(s){
 const m=s.config.model
 return '<header><h3>资料整理模型</h3>'+tag(modelTitle(m.policy))+'</header>'+
  sub('不填 API 也能用本机摘录、字幕和已安装的系统识别能力。模型仅用于你选中的本次整理。')+
  form('agSet',grid(select('policy','调用范围',[['local','仅允许本机模型'],['ask','允许外部服务，每次确认'],['off','停用模型 API']],m.policy),
   select('format','接口协议',[['chat','Chat Completions'],['responses','Responses']],m.format))+
   optional('base','API 根地址（含服务要求的版本路径）',m.base,400,'https://服务域名/v1 或 http://127.0.0.1:端口/v1')+
   grid(optional('name','文字模型 ID',m.name),optional('vision','视觉模型 ID（选填）',m.vision),
    optional('asr','语音转写模型 ID（选填）',m.asr),select('lang','讲解语言',[['zh-CN','中文'],['en-US','英语']],m.lang))+
   secret(s.hasModel)+grid(n('calls','单份调用上限',m.calls,1,8),n('daily','每日调用上限',m.daily,1,500))+
   n('minutes','每份音视频最长分钟数（含本机）',m.minutes,1,180)+
   sub('今日已请求 '+s.used+' 次，按北京时间重置。按请求次数限制，收费以服务方为准。')+
   actions('保存模型设置'),'',{part:'model'})+
   '<section class="mxa-test"><h3>测试已保存的文字模型</h3>'+
   (s.canModel&&m.name?sub(m.name+' · '+m.base)+sub('仅发送一句运动轴线示例并验证知识点编号，会计入今日请求。')+
    btn('发送示例并测试','agTest',{},'soft'):'请先保存可用的文字模型及对应范围。')+'</section>'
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
 panel=which
 const s=G.state
 rev=s.config.revision
 const body={model:models,skill:skills,mcp:tools,network}[which]
 showBox('智能体设置','<nav class="mxa-tabs" aria-label="设置分类">'+tabs.map(([tab,t])=>btn(t,'agConfig',{tab},tab===which?'soft':'text')
  .replace('<button ','<button aria-pressed="'+(tab===which)+'" ')).join('')+'</nav>'+
  '<div class="mxa-prefs">'+body(s,history)+'</div><div role="status" id="mxa-result"></div>','mxa-config')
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
 async agSet(p,el){
  const {part,token,clear,...data}=p
  const cfg=current(),revision=rev
  if(part==='model'){for(const key of ['calls','daily','minutes'])data[key]=Number(data[key])}
  if(part==='skill')data.points=Number(data.points)
  if(clear&&token)return fail('如要更换密钥，取消勾选清除并输入新值。')
  if(part==='mcp'&&data.url===local&&token)return fail('本机示例不使用密钥，请清空输入。')
  if((part==='model'&&cfg.model.base!==data.base||part==='mcp'&&cfg.mcp.url!==data.url)&&token&&!confirm('请核对将使用新密钥的服务地址\n'+(data.url||data.base)))return
  await busy(el,'正在保存…',async()=>{
   const result=await api('settings',{part,data,token,clear,revision})
   if(el.elements.token)el.elements.token.value=''
   if(el.isConnected&&modal.open){
    saved(result,part==='alias'?'入口名称已更新。':part==='skill'?'已保存 V'+result.config.skill.version+'，新整理任务将按此执行。':'设置已保存。')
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
})(globalThis.Kickoff,globalThis.Kickoff.agent)
