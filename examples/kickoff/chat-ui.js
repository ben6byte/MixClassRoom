'use strict'
;(function(K,F,C,W,V){
const {esc,$,note}=K
Object.assign(paths,{
 caUp:'M12 20V4m-7 7 7-7 7 7',caStop:'M6 6h12v12H6z',caPaper:'M6 4h12v16H6zm3 4h6m-6 4h6m-6 4h3',
 caGoal:'M21 12a9 9 0 1 1-9-9m5 9a5 5 0 1 1-5-5m0 5 8-8m-3 0V1m3 6h3',caText:'M4 6h16M4 12h16M4 18h10',
 caFile:'M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
 caTask:'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 14l3 3 5-6',caHist:'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 0v5l3 2',
 caBook:'M4 4h12a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2zm0 13h14M8 8h6m-6 4h3'
})
const states=new Map()
const fallback='本机模板'
let active=null,job=null,cleanup=null,serial=0
const select=(r,sel)=>r.querySelector(sel)
const icon=(id,label,name,cls='',extra='')=>'<button type="button" class="ca-button ca-icon '+cls+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" data-chat="'+id+'" '+extra+'>'+ic(name)+'</button>'
const action=(id,label,symbol='',cls='',extra='')=>'<button type="button" class="ca-button '+cls+'" data-chat="'+id+'" '+extra+'>'+(symbol?ic(symbol):'')+'<span>'+esc(label)+'</span></button>'
function shell(page){
 const std=page==='structure',graph=page==='graph'
 const placeholder=graph?'问 AI，或说说你想怎样调整图谱…':std?'问 AI，或说说你想怎样修改这一节…':'告诉 AI 你想开一门怎样的课…'
 return '<section id="authorChat" class="ca-dock" aria-label="课程 AI 对话">'+
  '<div class="ca-thread" hidden><div class="ca-heading">'+ic('ai')+'<strong>课程助手</strong><small>本页对话 · 仅教师可见</small><button type="button" class="ca-button ca-older" data-chat="older" hidden></button>'+icon('fold','收起对话','down')+'</div>'+
  '<div class="ca-log" role="log" aria-label="对话记录" aria-live="polite"></div></div>'+
  '<div class="ca-compose"><div class="ca-menu" role="dialog" aria-label="插入教学内容" id="caMenu" hidden></div>'+
  '<div class="ca-refs" aria-label="已选教学资料" hidden></div>'+
  '<textarea class="ca-message" rows="1" maxlength="2000" aria-label="与 AI 对话" placeholder="'+placeholder+'"></textarea>'+
  '<div class="ca-tools">'+icon('plus','插入教学内容','plus','ca-plus','aria-haspopup="dialog" aria-controls="caMenu" aria-expanded="false"')+
   '<label class="ca-scope">'+ic(graph?'atlasNet':std?'caBook':'note')+'<span></span>'+ic('down')+'<select aria-label="'+(graph?'对话关联图谱':std?'对话所在小节':'对话关联字段')+'"></select></label>'+
   '<div class="ca-space"></div><small class="ca-mode" title="只使用当前设备，不自动下载模型"></small>'+
   (graph?action('agAudit','检查图谱','ai','ca-fill'):std?action('fill','补齐空白','ai','ca-fill'):'')+
   icon('history','查看对话记录','caHist','ca-history','aria-expanded="false"')+
   icon('send','发送消息','caUp','ca-send')+
  '</div><input type="file" hidden class="ca-file" accept=".txt,.md,.docx,.json" multiple aria-label="选择本地教学文档"></div>'+
  '<div class="ca-status" role="status" hidden></div></section>'
}
function obtain(key){
 if(!states.has(key))states.set(key,{draft:'',items:[],turns:[],open:false,field:'intro',ready:null})
 return states.get(key)
}
const visible=x=>active===x&&x.root.isConnected
function inputData(x){
 if(x.graph)return K.atlas.context()
 const form=$('main form[data-action=create],main form[data-action=draft]')
 const get=name=>form?.elements.namedItem(name)?.value||''
 if(x.std){
  const {rows,index,whole}=K.editor.editing()
  if(whole)return W.context(K.view.draft,rows)
  const current=C.context(K.view.draft,rows,index)
  const jobs=W.locate(rows).jobs
  current.jobs=V.readJobs(rows[jobs]?.body).rows
  current.isJob=index===jobs
  current.exactModules=rows.find(r=>r.modules)?.modules||[]
  return current
 }
 return C.context({name:get('name'),type:get('type'),major:get('major'),hours:get('hours'),goal:get('goal'),
  info:{credits:get('credits'),intro:get('intro')}},[],-1,x.state.field)
}
const targetKey=c=>JSON.stringify(c.field==='graph'?[c.field,c.kind,c.id]:[c.field,c.label])
function changed(){
 const x=active
 if(!x||!visible(x)||x.page!==K.page)return
 const c=inputData(x)
 const full=c.field==='whole'
 const opts=x.graph?K.atlas.options():x.std?[['full','完整课程标准 · '+c.outline.length+' 节'],...c.outline.map((title,i)=>[String(i),C.section(i,{label:title})])]:[['intro','课程简介'],['goal','课程目标']]
 if(x.graph)x.input.placeholder=c.kind?'询问当前节点，或输入“把节点名称改为…”':'问 AI 怎样设计图谱，或输入“检查全部图谱”…'
 const value=x.graph?c.kind:full?'full':x.std?String(c.index):c.field
 if(x.std){
  x.input.placeholder=full?'告诉 AI 怎样修改整份课程标准，例如“按岗位分析联动修订目标和模块”…':'问 AI，或说说你想怎样修改这一节…'
  const tool=select(x.root,'.ca-fill')
  if(tool){
   const complete=full&&c.done===c.rows.length&&c.caps.slice(1).every(Boolean)&&c.modules.length
   tool.dataset.chat=complete?'audit':'fill'
   select(tool,'span').textContent=complete?'检查全文':'补齐空白'
  }
 }
 const handle=select(x.root,'.ca-scope'),sel=select(handle,'select')
 const signature=JSON.stringify(opts)
 if(signature!==x.options){sel.innerHTML=K.opts(opts,value);x.options=signature}
 sel.value=value
 const title=opts.find(q=>q[0]===value)?.[1]||c.title
 handle.title=title;select(handle,'span').textContent=title
 const key=targetKey(c),moved=x.target!==key
 const affected=x.body!==c.body&&x.state.turns.some(t=>{
  const original=t.applied?t.applied.after:t.before
  return t.key===key&&(original===c.body||original===x.body)
 })
 x.body=c.body;x.target=key
 if(x.state.open&&(moved||affected))thread(x)
 if(moved&&!x.menu.hidden)hideMenu(x)
}
function status(x,s){
 if(!visible(x))return
 const el=select(x.root,'.ca-status')
 clearTimeout(x.timer);el.textContent=s;el.hidden=!s
 if(s)x.timer=setTimeout(()=>{el.hidden=true},5000)
}
function controls(x){
 const busy=job?.x===x
 const send=select(x.root,'.ca-send')
 send.disabled=!busy&&(!x.input.value.trim()&&!x.state.items.length||x.reading)
 send.innerHTML=ic(busy?'caStop':'caUp')
 send.title=busy?'停止生成':'发送消息 · Enter 发送，Shift + Enter 换行'
 send.setAttribute('aria-label',busy?'停止生成':'发送消息')
 const count=x.state.turns.length
 const hist=select(x.root,'.ca-history')
 hist.classList.toggle('has-log',!!count)
 hist.setAttribute('aria-expanded',String(x.state.open))
 hist.title=x.state.open?'收起对话':count?'查看对话记录':'试试这些提问'
 hist.setAttribute('aria-label',x.state.open?'隐藏对话记录':'查看对话记录')
 const mode=select(x.root,'.ca-mode')
 mode.textContent=x.state.ready===null?'检测中':x.state.ready?'本机 AI':fallback
 mode.classList.toggle('ready',!!x.state.ready)
 mode.title=x.state.ready?'使用浏览器本机模型，不外发课程资料':'本机模板演示，未调用 AI 模型'
}
function resize(x){
 x.input.style.height='auto'
 x.input.style.height=Math.min(108,Math.max(32,x.input.scrollHeight))+'px'
}
function chips(x){
 const el=select(x.root,'.ca-refs')
 el.innerHTML=x.state.items.map((r,i)=>'<div class="ca-chip">'+action('inspect',r.title,'note','','data-i="'+i+'" title="'+esc(r.title)+'"')+
  icon('remove','移除'+r.title,'cross','','data-i="'+i+'"')+'</div>').join('')
 el.hidden=!x.state.items.length;controls(x)
}
function hideMenu(x,focus=false){
 x.menu.hidden=true;x.menu.replaceChildren()
 select(x.root,'.ca-plus').setAttribute('aria-expanded','false')
 if(focus)x.input.focus({preventScroll:true})
}
function showMenu(x,title,html,back=false){
 const menu=x.menu
 menu.innerHTML='<div class="ca-menu-title">'+(back?icon('home','返回插入菜单','left'):'')+'<b>'+esc(title)+'</b>'+icon('close','关闭插入菜单','cross')+'</div>'+html
 menu.hidden=false;menu.scrollTop=0
 select(x.root,'.ca-plus').setAttribute('aria-expanded','true')
 const room=select(x.root,'.ca-compose').getBoundingClientRect().top
 menu.style.maxHeight=Math.max(132,Math.min(room-16,488))+'px'
}
const option=(id,label,symbol,desc='',next=false,extra='')=>'<button type="button" class="ca-option" data-chat="'+id+'" '+extra+'>'+ic(symbol)+'<span><b>'+esc(label)+'</b>'+(desc?'<small>'+esc(desc)+'</small>':'')+'</span>'+(next?ic('next'):'')+'</button>'
function menu(x){
 const c=inputData(x)
 showMenu(x,'插入教学内容',
  (x.graph||x.std&&K.view.atlas?option('agNodes','图谱节点','atlasNet','',true):'')+
  option('info','课程基本信息','caBook')+
  option('goal','课程目标','caGoal','',!c.goal)+
  (x.graph||x.std?option('mods','教学模块','layers','',!c.modules.length)+option('section','引用其他小节','caText','',true):'')+
  '<div class="ca-line"></div>'+
  option('lesson','教学任务与评价','caTask','',true)+
  (x.page!=='newCourse'?option('source','编制依据与课程资源','library','',true):'')+
  '<div class="ca-line"></div>'+
  option('upload','添加本地文档','caFile','Word、TXT、Markdown、标准 JSON')+option('paste','粘贴资料','note'))
}
function join(x,item){
 x.state.items=C.add(x.state.items,item)
 status(x,'');hideMenu(x,true);chips(x)
 const el=select(x.root,'.ca-refs');el.scrollLeft=el.scrollWidth
}
function list(x,title,items,empty){
 x.choices=items
 showMenu(x,title,items.length?items.map((a,i)=>option('item',a.title,a.icon||'note',a.kind||'',false,'data-i="'+i+'"')).join(''):
  '<p>'+esc(empty)+'</p>'+option('paste','粘贴教学资料','note')+option('upload','选择本地文档','caFile'),true)
}
function pick(x,id){
 const c=inputData(x),h=C.lessons(c)
 if(id==='agNodes'){
  const g=x.graph?c.graph:K.view.atlas
  return list(x,'图谱节点',g.nodes.map(n=>({...AtlasAssistant.describe(g,n),icon:'atlasNet'})),'可以先在课程图谱中新增节点。')
 }
 if(id==='goal'&&c.goal)return join(x,{title:'课程目标',text:c.goal})
 if(id==='info')return join(x,{title:'课程基本信息',text:C.reference(c)})
 if(id==='mods'&&c.modules.some(m=>m.title))return join(x,{title:'教学模块',text:C.tags(c.modules.filter(m=>m.title))})
 if(['goal','mods'].includes(id)){
  const goal=id==='goal'
  x.choices=[{title:goal?'课程目标示例':'教学模块示例',text:goal?h.target:h.split}]
  return showMenu(x,goal?'课程目标':'教学模块','<p>尚未填写。可先引用以下本机示例。</p><p class="ca-preview">'+esc(x.choices[0].text)+'</p>'+
   action('item','加入对话','plus','ca-accent','data-i="0"')+action('paste','输入自己的内容','edit'),true)
 }
 if(id==='section'){
  const items=(x.graph?K.view.draft.standard:K.editor.editing().rows).map((r,i)=>({title:C.section(i,r),text:[r.body,r.modules?.length?C.tags(r.modules):''].filter(Boolean).join('\n')}))
    .filter((a,i)=>i!==c.index&&a.text.trim())
  return list(x,'引用其他小节',items,'其他小节还没有可引用的正文或模块。')
 }
 if(id==='source')return list(x,'编制依据与课程资源',C.sourceList(K.view),'目前没有编制依据或授权给本课程的可用资料。')
 if(id==='lesson'){
  return list(x,'教学任务与评价',C.examples(c).map(a=>({...a,kind:'本机示例 · '+a.text.slice(0,24)+'…',icon:'caTask'})))
 }
 if(id==='paste'){
  showMenu(x,'粘贴教学资料','<label>资料名称<input class="ca-name" maxlength="60" placeholder="如 人才培养方案"></label>'+
   '<label>资料内容<textarea class="ca-paste" rows="4" maxlength="24000" placeholder="粘贴想让助手参考的文字"></textarea></label>'+
   action('pasteDone','加入对话','plus','ca-accent'),true)
  select(x.menu,'.ca-name').focus()
 }
}
async function files(x,arr){
 if(!arr.length||x.reading)return
 x.reading=true;controls(x)
 try{
  if(x.state.items.length+arr.length>8)throw Error('一次可引用 8 项内容。')
  let selected=[]
  for(const f of arr)selected=C.add(selected,{title:f.name,text:await globalThis.StandardFiles.read(f),kind:'本地文档'})
  if(!visible(x))return
  x.state.items=selected.reduce((all,a)=>C.add(all,a),x.state.items)
  status(x,'');hideMenu(x,true)
 }catch(e){status(x,e.message)}
 finally{x.reading=false;if(visible(x))chips(x)}
}

function stillAllowed(t){
 return C.valid(t.refs,K.view)
}
function countSelection(t){return '已选 '+W.chosen(t).length+' / '+t.reply.changes.length+' 节'}
function changeList(t){
 const chosen=new Set(W.chosen(t))
 const text=r=>[r.body,...(r.modules||[]).map(m=>m.title+' · '+V.summary(m))].filter(Boolean).join('\n')
 return '<div class="sf-change-list">'+t.reply.changes.map(({index,before,after})=>{
  return '<div class="sf-change"><label><input type="checkbox" data-choice-turn="'+t.id+'" data-change="'+index+'" aria-label="采用第 '+(index+1)+' 节修改"'+(chosen.has(index)?' checked':'')+'><span>'+esc(C.section(index,before))+(t.reply.origins?.[index]?'<small>依据 · '+esc(t.reply.origins[index])+'</small>':'')+'</span></label>'+
   '<details><summary>对照原文</summary><div><div class="sf-before"><b>原文</b><p>'+esc(text(before)||'空白')+'</p></div><div class="sf-after"><b>建议</b><p>'+esc(text(after))+'</p></div></div></details></div>'
 }).join('')+'</div>'
}
function applyAll(x,t,button){
 const c=inputData(x)
 if(!t?.reply.changes||c.field!=='whole'||!stillAllowed(t))throw Error('标准或引用已变化，请重新核对。')
 const ids=W.chosen(t)
 const checked=Array.from(button.closest('.ca-turn-actions').querySelectorAll('[data-change]:checked'),el=>+el.dataset.change)
 if(ids.length!==checked.length||ids.some((n,j)=>n!==checked[j]))throw Error('勾选已经变动，请重新核对所选小节。')
 if(t.reply.version&&t.reply.version!==K.view.atlas?.version)throw Error('图谱已更新，请重新生成建议。')
 const next=W.apply(c.rows,t.before,t.reply.changes,ids)
 K.editor.updateDocument(next,ids[0])
 if(t.reply.version)K.editor.markGraph(t.reply.version,ids.map(i=>next[i]),t.reply.protectedGoals)
 t.applied={after:JSON.stringify(next)}
 t.reply.note='已采用 '+ids.length+' 节修改。保存标准后生效。'
 thread(x)
}
function undoAll(x,t){
 const c=inputData(x)
 if(!t?.applied||c.field!=='whole'||t.applied.after!==c.body)throw Error('标准已有新改动，当前内容已保留。')
 const list=JSON.parse(t.before)
 K.editor.updateDocument(list,t.reply.changes[0].index)
 if(t.reply.version)K.editor.markGraph(null)
 delete t.applied;t.reply.note='已撤销本次修改。'
 thread(x)
}
function renderTurn(x,t,c){
 const same=t.key===targetKey(c)
 const extra='data-turn="'+t.id+'"'
 const ask=t.question?'<div class="ca-you"><div>'+esc(t.question)+(t.refs.length?'<small>'+ic('link')+esc(t.refs.map(a=>a.title).join(' · '))+'</small>':'')+'</div></div>':''
 if(!stillAllowed(t))return '<p>引用资料已变更或过期，请重新选择。</p>'
 const r=t.reply
 if(!r)return ask+'<p class="ca-wait">正在结合你的要求起草…</p>'
 let buttons=''
 const field=x.std?'本节':c.label
 if(t.applied){
  const saved=t.reply.version&&K.view.standards.at(-1)?.graphRef?.version===t.reply.version&&t.applied.after===JSON.stringify(K.view.draft.standard)
  buttons='<small>'+ic('tick')+(saved?'修改已保存':'已写入草稿')+'</small>'
  if(!saved&&same&&c.body===t.applied.after)buttons+=action(x.graph?'agUndo':t.field==='whole'?'undoAll':'undo',t.field==='whole'?'撤销本次修改':'撤销写入','undo','',extra)
 }else if(x.graph){
  if(r.review)buttons=action('agReview','生成标准建议','arrow','ca-accent',extra)
  else if(r.edit||r.add){
   if(c.body!==t.before)buttons='<small>图谱已变化，请重新提问。</small>'
   else if(same)buttons=action('agApply','应用到图谱','tick','ca-accent',extra)+action('skipAll','暂不修改','','',extra)
   else buttons=action('agReturn','返回对应图谱','left','',extra)
  }
 }else if(!same){
  if((x.std&&(t.field==='whole'||t.field==='section'&&c.outline.includes(t.label)))||(!x.std&&['goal','intro'].includes(t.field)))buttons=action('return','回到'+t.label,'left','',extra)
 }else if(r.changes){
  if(r.version&&r.version!==K.view.atlas?.version)buttons='<small>图谱已更新，请点击「图谱联动」重新核对。</small>'
  else if(c.body!==t.before)buttons='<small>原文已变化，请重新提问。</small>'
  else{
   const actions=action('applyAll','应用所选修改','tick','ca-accent',extra+(W.chosen(t).length?'':' disabled'))+action('skipAll','暂不修改','','',extra)+'<small class="sf-choice-count" role="status">'+countSelection(t)+'</small>'
   buttons=r.version?'<div class="ag-checkbar">'+action('agAll','全选','','',extra)+action('agNone','取消全选','','',extra)+actions+'</div>'+changeList(t):changeList(t)+actions
  }
 }else if(r.fill)buttons=action('fill','核对补写范围','ai','ca-accent',extra)
 else if(r.text){
  if(c.body!==t.before)buttons='<small>原文已变化，建议重新提问。</small>'
  else if(!c.body.trim())buttons=action('fillText','填入'+field,'plus','ca-accent',extra)
  else buttons=action('append','追加到'+field,'plus','ca-accent',extra)+action('replace','替换'+field+'正文','edit','',extra)
 }
 if(same&&r.error)buttons=action('retry','重新提问','redo','',extra)
 return ask+'<article class="ca-turn"><div class="ca-by">'+ic('ai')+esc(t.provider)+'<span>·</span>'+esc(t.title)+'</div>'+
  (r.note?'<p class="ca-note">'+esc(r.note)+'</p>':'')+(r.text?'<p class="ca-answer">'+esc(r.text)+'</p>':'')+
  (buttons?'<div class="ca-turn-actions">'+buttons+'</div>':'')+'</article>'
}
function thread(x){
 const {state,root}=x,el=select(root,'.ca-thread'),log=select(root,'.ca-log')
 el.hidden=!state.open;controls(x)
 if(!state.open)return
 const c=inputData(x)
 const older=select(root,'.ca-older')
 older.hidden=state.turns.length<2
 older.textContent=state.all?'只看最新一轮':'查看前 '+(state.turns.length-1)+' 轮'
 older.setAttribute('aria-expanded',String(!!state.all))
 log.classList.toggle('ca-full',!!state.all)
 const prompts=x.graph?(c.kind?['检查本图谱','追溯上下游','这个节点影响哪些小节？']:['检查全部图谱','十张图谱的关系是什么？','根据图谱生成课程标准']):c.field==='whole'?['检查全文','依据岗位分析联动修订目标和模块','把全文的「成片」改为「最终作品」']:x.std?['帮我起草本节','检查本节','给出学时分配']:['帮我起草课程简介','帮我写课程目标']
 const tips='<div class="ca-start">'+prompts.map((q,i)=>action('prompt',q,'','', 'data-i="'+i+'"')).join('')+'</div>'
 x.prompts=prompts
 const visibleTurns=state.all?state.turns:state.turns.slice(-1)
 log.innerHTML=visibleTurns.length?visibleTurns.map(t=>'<div class="ca-exchange">'+renderTurn(x,t,c)+'</div>').join(''):tips
 const recent=visibleTurns.at(-1)
 log.scrollTop=!state.all&&recent?.reply?.version&&recent.reply.changes&&!recent.applied?0:log.scrollHeight
}
function open(x,value=true){
 hideMenu(x);x.state.open=value;thread(x)
}
function write(x,value){
 if(x.std)return K.editor.writeSection(value)
 const field=$('main form [name="'+x.state.field+'"]')
 if(!field||!field.isConnected||K.editor.editing()?.busy)throw Error('请先结束当前起草，再采用建议。')
 field.value=value
 field.dispatchEvent(new Event('input',{bubbles:true}))
 if(field.closest('details'))field.closest('details').open=true
 ;(field.closest('.sf-goal-host')||field).scrollIntoView({block:'nearest'})
}
function remember(s,t){
 s.turns.push(t)
 if(s.turns.length>24)s.turns.shift()
 s.all=false
}
function direct(x,i){
 const s=x.state,a=s.items[i],c=inputData(x)
 if(!a||a.key?.startsWith('res:')||!C.valid([a],K.view))throw Error('这项资料仅可作为有效的对话引用。')
 if(job||x.reading)throw Error('请先完成当前操作。')
 if(x.inspect?.item!==a||x.inspect.key!==targetKey(c)||x.inspect.before!==c.body)throw Error('填写位置或原文有变动，请重新预览资料。')
 const turn={id:++serial,key:targetKey(c),title:c.title,label:c.label,field:c.field,before:c.body,question:'',
  refs:[a],provider:'插入资料 · '+a.title,reply:{text:a.text}}
 accept(x,turn,c.body.trim()?'append':'fill')
 remember(s,turn);s.items.splice(i,1);chips(x);open(x)
}
function accept(x,t,kind){
 const c=inputData(x)
 if(!t||t.key!==targetKey(c)||!stillAllowed(t))throw Error('小节或教学资料已变化，请重新核对。')
 if(x.std&&(!c.label.trim()||c.outline.filter(n=>n===c.label.trim()).length!==1))throw Error('请先为本节填写不重复的标题。')
 if(kind==='undo'){
  if(!t.applied||t.applied.after!==c.body)throw Error('正文已改动，已保留最新内容。')
  write(x,t.before);delete t.applied
 }else{
  const after=C.apply(t.before,t.reply.text,kind,c.body)
  if(kind==='replace'&&!confirm('用这条建议替换「'+c.title+'」的现有正文？仅修改当前草稿。'))return
  write(x,after);t.applied={after}
 }
 thread(x)
}
async function ask(x){
 if(job||x.reading)return
 const s=x.state,refs=s.items
 const q=x.input.value.trim()||(refs.length?'结合所选资料，起草'+inputData(x).label+'。':'')
 if(!q)return
 if(!C.valid(refs,K.view))return status(x,'资料已变化或授权失效，请移除后重新选择。')
 if(x.std&&K.editor.editing()?.busy)return status(x,'请先完成或取消正在进行的起草。')
 if(!x.std&&!x.graph&&/写.*目标|起草.*目标|生成.*目标/.test(q)){s.field='goal';changed()}
 else if(!x.std&&!x.graph&&/写.*简介|起草.*简介|生成.*简介/.test(q)){s.field='intro';changed()}
 if(x.std&&K.view.atlas&&/图谱/.test(q)&&/生成|修订|制作|联动|起草|更新/.test(q)&&!refs.length){
  s.draft=x.input.value='';resize(x);return graphReview(q)
 }
 const c=inputData(x),key=targetKey(c)
 const history=s.turns.filter(t=>t.key===key&&t.reply&&!t.reply.error&&stillAllowed(t))
 const previous=history.filter(t=>!t.refs.some(r=>r.key))
 const last=previous.filter(t=>t.reply.text).at(-1)
 const turn={id:++serial,key,title:c.title,label:c.label,field:c.field,before:c.body,question:q,refs,provider:''}
 if(x.graph)turn.node={kind:c.kind,id:c.id}
 const bulk=c.field==='section'&&C.bulk(q)
 remember(s,turn)
 s.draft='';s.items=bulk?[...refs]:[]
 x.input.value='';resize(x);chips(x);status(x,'')
 const controller=new AbortController(),request=job={controller,x,turn}
 const timeout=setTimeout(()=>controller.abort(),60000)
 open(x);x.input.focus({preventScroll:true})
 try{
  if(s.ready===null)s.ready=await F.available()
  if(controller.signal.aborted||!visible(x))return
  const document=c.field==='whole'
  const deterministic=document&&(W.replaceExpression(q)||/检查全文|按岗位修订|岗位分析联动|学时分配/.test(q))
  turn.provider=bulk?'课程助手':deterministic?'全文工具':s.ready?'本机 AI':fallback
  if(x.graph)Object.assign(turn,await AtlasAssistant.reply(c,q,refs,s.ready,controller.signal))
  else if(document)turn.reply=s.ready&&!deterministic?await W.local(c,q,refs,previous,controller.signal):W.make(c,q,refs)
  else turn.reply=s.ready&&!bulk?await C.local(c,q,refs,previous,controller.signal):C.makeReply(c,q,refs,last?.reply.text||'')
  if(!stillAllowed(turn))turn.reply={note:'资料已变化，请重新提问。',error:true}
 }catch(err){
  turn.reply={note:c.field==='whole'&&!s.ready?err.message:'未能得到完整的本机回复。原稿保持不变，可重新提问。',error:true}
 }finally{
  clearTimeout(timeout)
  if(controller.signal.aborted||!turn.reply){turn.provider='课程助手';turn.reply={note:'已停止，原稿保留。',error:true}}
  if(job===request)job=null
  if(visible(x))thread(x)
 }
}
function goField(x,field){
 if(x.graph)return K.atlas.select(field)
 if(x.std)K.editor.setView(field==='full',field==='full'?undefined:Number(field))
 else{x.state.field=field;changed()}
}
function handle(x,b){
 const id=b.dataset.chat,s=x.state,i=Number(b.dataset.i)
 const t=s.turns.find(a=>a.id===Number(b.dataset.turn))
 status(x,'')
 switch(id){
 case 'plus':if(x.menu.hidden)menu(x);else hideMenu(x,true);return
 case 'home':return menu(x)
 case 'close':return hideMenu(x,true)
 case 'history':s.all=!s.open&&s.turns.length>1;return open(x,!s.open)
 case 'older':{
  s.all=!s.all;thread(x)
  const log=select(x.root,'.ca-log')
  if(s.all&&log.lastElementChild)log.scrollTop=Math.max(0,log.scrollHeight-log.lastElementChild.offsetHeight-log.clientHeight)
  return
 }
 case 'fold':return open(x,false)
 case 'agAll':case 'agNone':{
  if(!t?.reply?.changes)return
  const area=b.closest('.ca-turn-actions')
  t.selected=id==='agAll'?t.reply.changes.map(q=>q.index):[]
  for(const el of area.querySelectorAll('[data-choice-turn]'))el.checked=id==='agAll'
  select(area,'.sf-choice-count').textContent=countSelection(t)
  select(area,'[data-chat=applyAll]').disabled=!t.selected.length
  return
 }
 case 'agAudit':return prompt('检查图谱',true)
 case 'agReview':return K.atlas.generate()
 case 'agReturn':return K.atlas.select(t.node.kind,t.node.id)
 case 'agApply':{
  if(!x.graph||!t||!stillAllowed(t)||t.key!==targetKey(inputData(x)))throw Error('原节点或资料已变化，请重新核对。')
  K.atlas.apply(t)
  const c=inputData(x);t.key=targetKey(c);t.applied={after:c.body}
  thread(x);return
 }
 case 'agUndo':{
  if(!x.graph||!t?.applied||t.applied.after!==inputData(x).body)throw Error('已有其他修改，请先核对。')
  K.atlas.undoTurn(t)
  delete t.applied;t.key=targetKey(inputData(x));t.reply={note:'已撤销对图谱的修改。'}
  thread(x);return
 }
 case 'audit':return prompt('检查全文',true)
 case 'applyAll':return applyAll(x,t,b)
 case 'undoAll':return undoAll(x,t)
 case 'skipAll':t.reply={note:'未应用这组修改，原文保持不变。'};thread(x);return
 case 'fill':
  if(job)return status(x,'请先完成当前对话。')
  open(x,false);return K.editor.offer(false,!!(s.items.length||s.draft.trim()))
 case 'send':if(job?.x===x){job.controller.abort();return}return ask(x)
 case 'item':return join(x,x.choices[i])
 case 'remove':s.items.splice(i,1);chips(x);hideMenu(x,true);return
 case 'inspect':{
  const a=s.items[i]
  if(!C.valid([a],K.view))throw Error('这项资料无法继续使用，请移除。')
  const c=inputData(x),short=a.text.length<=1600,restricted=a.key?.startsWith('res:')
  const attr='data-i="'+i+'"'
  x.inspect={item:a,before:c.body,key:targetKey(c)}
  const target=x.std?'本节':c.label
  const toField=x.graph||c.field==='whole'?'':action('direct',(c.body.trim()?'追加到':'填入')+target,'plus','ca-accent',attr)
  showMenu(x,a.title,'<p class="ca-preview">'+esc(a.text)+'</p><div class="ca-choices">'+
   (restricted?'<p>课程资源仅用作对话参考，保留原授权。</p>':short?
    toField+action('insert','插入输入框','caText','',attr):'<p>资料超过 1600 字，可保留为对话引用或另行粘贴节选。</p>')+
   action('remove','移除引用','cross','',attr)+'</div>')
  return
 }
 case 'direct':return direct(x,i)
 case 'insert':{
  const a=s.items[i]
  if(a.key?.startsWith('res:')||!C.valid([a],K.view))throw Error('资料已失效，请重新选择。')
  const merged=[x.input.value,a.text].filter(Boolean).join('\n')
  if(merged.length>2000)throw Error('输入内容超过 2000 字，可直接保留为引用。')
  s.draft=x.input.value=merged;s.items.splice(i,1);resize(x);chips(x);hideMenu(x,true);return
 }
 case 'upload':hideMenu(x);select(x.root,'.ca-file').click();return
 case 'pasteDone':return join(x,{title:select(x.menu,'.ca-name').value.trim()||'教学资料',text:select(x.menu,'.ca-paste').value,kind:'粘贴资料'})
 case 'prompt':s.draft=x.input.value=x.prompts[i];resize(x);controls(x);x.input.focus();return
 case 'retry':if(s.draft||s.items.length)throw Error('请先处理输入框中的内容。')
  s.draft=x.input.value=t.question;s.items=[...t.refs];chips(x);resize(x);x.input.focus();return
 case 'return':return goField(x,t.field==='whole'?'full':x.std?inputData(x).outline.indexOf(t.label):t.field)
 case 'fillText':return accept(x,t,'fill')
 case 'replace':case 'append':case 'undo':return accept(x,t,id)
 default:return pick(x,id)
 }
}
function mount(user,page){
 if(page==='newCourse'&&active?.page!=='newCourse')states.delete('new')
 if(cleanup){cleanup();cleanup=null}
 const root=$('#authorChat')
 if(user!=='teacher'){states.clear();return}
 if(!root)return
 const key=page==='newCourse'?'new':page==='graph'?'graph:'+K.view.course:'course:'+K.view.course
 const state=obtain(key)
 const x=active={root,page,key,state,std:page==='structure',graph:page==='graph',input:select(root,'.ca-message'),menu:select(root,'.ca-menu')}
 x.input.value=state.draft
 const file=select(root,'.ca-file')
 x.input.oninput=()=>{state.draft=x.input.value;resize(x);controls(x)}
 x.input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){
   e.preventDefault()
   if(!job)ask(x).catch(err=>status(x,err.message))
  }
 }
 select(root,'.ca-scope select').onchange=e=>goField(x,e.target.value)
 file.onchange=()=>{const arr=Array.from(file.files||[]);file.value='';files(x,arr)}
 root.oninput=e=>{
  const el=e.target
  if(!el.matches('[data-choice-turn][data-change]'))return
  const turn=state.turns.find(t=>t.id===Number(el.dataset.choiceTurn))
  if(!turn?.reply?.changes)return
  const actions=el.closest('.ca-turn-actions')
  const ids=W.choose(turn,Number(el.dataset.change),el.checked)
  select(actions,'.sf-choice-count').textContent=countSelection(turn)
  select(actions,'[data-chat=applyAll]').disabled=!ids.length
 }
 root.onclick=async e=>{
  const b=e.target.closest('button[data-chat]')
  if(!b||b.disabled)return
  try{await handle(x,b)}catch(err){status(x,err.message)}
 }
 const outside=e=>{
  if(!x.menu.hidden&&!x.menu.contains(e.target)&&!e.target.closest('.ca-plus'))hideMenu(x)
 }
 const escape=e=>{
  if(e.key!=='Escape'||$('#modal').open)return
  if(!x.menu.hidden){e.preventDefault();hideMenu(x,true)}
  else if(state.open&&root.contains(e.target)){e.preventDefault();open(x,false)}
 }
 const focus=e=>{
  const field=e.target.closest?.('.sf-goal-host')?'goal':e.target.name
  if(!x.std&&['goal','intro'].includes(field)&&e.target.closest('main form')){
   state.field=field;changed()
  }
 }
 const resizeObserver=new ResizeObserver(()=>resize(x))
 resizeObserver.observe(select(root,'.ca-compose'))
 if(!x.std)document.addEventListener('input',focus)
 document.addEventListener('pointerdown',outside)
 document.addEventListener('keydown',escape)
 document.addEventListener('focusin',focus)
 cleanup=()=>{
  if(job?.x===x){job.controller.abort();job.turn.provider='课程助手';job.turn.reply={note:'已停止，输入已保留。',error:true};job=null}
  clearTimeout(x.timer)
  resizeObserver.disconnect()
  document.removeEventListener('input',focus)
  document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);document.removeEventListener('focusin',focus)
  active=null
 }
 changed();chips(x);thread(x);resize(x)
 F.available().then(available=>{if(visible(x)){state.ready=available;controls(x)}})
}
function created(){
 const prior=states.get('new')
 states.delete('new')
 if(!prior||!active?.std)return
 const x=active,s=x.state
 s.turns=prior.turns;s.draft=prior.draft;s.items=prior.items;s.open=false
 x.input.value=s.draft
 resize(x);chips(x);thread(x)
}
function prompt(text,run=false){
 const x=active
 if(!x||!visible(x)||(!x.std&&!x.graph))return
 if(x.input.value.trim()||x.state.items.length)return status(x,'已保留你正在编辑的对话，请先处理输入框中的内容。')
 x.state.draft=x.input.value=text;resize(x);controls(x);x.input.focus({preventScroll:true})
 if(run)return ask(x)
}
function graphReview(question='根据课程图谱生成课程标准'){
 const x=active
 if(!x?.std||!visible(x)||!K.view.atlas)return
 if(job||K.editor.editing()?.busy)return status(x,'请先完成当前起草。')
 K.editor.setView(true)
 const c=inputData(x)
 const reply=AtlasStandard.plan(c,K.view.atlas,K.view.standards)
 const t={id:++serial,key:targetKey(c),title:c.title,label:c.label,field:'whole',before:c.body,question,refs:[],provider:'图谱 V'+K.view.atlas.version,reply,selected:reply.selected}
 remember(x.state,t);open(x)
 const log=select(x.root,'.ca-log')
 log.scrollTop=0
 requestAnimationFrame(()=>{if(visible(x)&&x.state.turns.at(-1)===t)log.scrollTop=0})
}
K.authorChat={shell,mount,changed,created,prompt,graphReview,resetNew:()=>states.delete('new')}
})(globalThis.Kickoff,globalThis.CourseFlow,globalThis.StandardChat,globalThis.WholeStandard,globalThis.Vocational)
