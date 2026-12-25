'use strict'
;(function(M,K){
const moduleInfo=m=>[m.job,m.task,m.mode,m.hours?m.hours+' 学时':'',m.evidence].filter(Boolean).join(' · ')
const kinds=['学校正式标准','参考课程标准','能力图谱','人才培养方案','课程知识库','对话描述','手动编写']
function partsOf(source,rows){
 const exact=rows.findIndex(q=>q.label===source.target)
 if(exact>=0)return [[exact,source.text.trim()]]
 const chunks=[]
 let ix=-1,lines=[]
 function push(){const text=lines.join('\n').trim();if(ix>=0&&text)chunks.push([ix,text]);lines=[]}
 for(const line of source.text.split(/\r?\n/)){
  const heading=line.trim().replace(/^#{1,6}\s*/,'').replace(/^(?:第\s*[零一二三四五六七八九十百\d]+\s*[章节]\s*(?:[·、:：]\s*)?|[零一二三四五六七八九十百\d]+[.．、)）\s]+)\s*/,'')
  const i=rows.findIndex(q=>heading===q.label||heading.startsWith(q.label+'：')||heading.startsWith(q.label+':'))
  if(i<0){if(ix>=0)lines.push(line);continue}
  push();ix=i
  lines.push(heading.slice(rows[i].label.length).replace(/^[：:]\s*/,''))
 }
 push()
 if(chunks.length)return chunks
 const rule={'学校正式标准':/课程内容|内容与要求/,'参考课程标准':/课程内容|内容与要求/,'能力图谱':/能力分析|岗位/,'人才培养方案':/性质|定位/,'课程知识库':/条件|资源/,'对话描述':/设计|实施/,'手动编写':/附录/}
 const fallback=rows.findIndex(q=>rule[source.kind]?.test(q.label))
 return [[fallback>=0?fallback:0,source.text.trim()]]
}
function proposals(rows,bases){
 const result=new Map()
 for(const source of bases)for(const [i,text] of partsOf(source,rows)){
  if(!text)continue
  if(!result.has(i))result.set(i,{i,label:rows[i].label,before:rows[i].body,items:[],sources:[]})
  const q=result.get(i)
  if(!q.items.includes(text)&&!q.before.split('\n').includes(text))q.items.push(text)
  if(!q.sources.some(e=>e.id===source.id))q.sources.push({id:source.id,title:source.title})
 }
 return [...result.values()].filter(q=>q.items.length).sort((a,b)=>a.i-b.i).map(q=>({...q,body:[q.before,...q.items].filter(Boolean).join('\n')}))
}
function useTemplate(rows,pattern){
 const taken=new Set()
 const out=pattern.map(q=>{
  const old=rows.find(p=>q.objective?p.objective:!p.objective&&p.label===q.label)
  if(old)taken.add(old)
  return {...q,body:old?.body||'',...(old?.analysis?{analysis:true}:{})}
 })
 for(const row of rows)if(!taken.has(row)&&row.body){
  let label=row.label
  let n=2
  while(out.some(q=>q.label===label))label=row.label.slice(0,42)+'（保留 '+n+++'）'
  out.push({...row,label,objective:false})
 }
 const jobs=out.find(r=>r.analysis&&!r.objective&&r.body)||out.find(r=>r.analysis&&!r.objective)
 for(const r of out)if(r!==jobs)delete r.analysis
 const owner=rows.find(q=>q.modules)
 const host=out.find(q=>q.modules)||out.find(q=>q.label===owner?.label)||out.find(q=>q.label==='课程内容与要求')||out.find(q=>!q.objective)||out[0]
 if(host&&owner){
  for(const q of out)delete q.modules
  host.modules=structuredClone(owner.modules)
 }
 return out
}
function selectedEdition(v,k){return k?.standardEdition||v.standards.at(-1)}
function differences(before,after){
 const keys=[...new Set([...before,...after].map(q=>q.label))]
 return keys.map(label=>{
  const a=before.findIndex(q=>q.label===label),b=after.findIndex(q=>q.label===label)
  if(a===b&&a>=0&&before[a].body===after[b].body&&before[a].objective===after[b].objective&&!!before[a].analysis===!!after[b].analysis&&JSON.stringify(before[a].modules)===JSON.stringify(after[b].modules))return null
  const text=(rows,i)=>i<0?'无此节':(i+1)+' · '+(rows[i].objective?'目标节 · ':rows[i].analysis?'岗位分析 · ':'')+(rows[i].body||'未填写')+(rows[i].modules?' · 模块 '+rows[i].modules.map(m=>m.title+'（'+moduleInfo(m)+'）').join('、'):'')
  return {label,from:text(before,a),to:text(after,b),before:a,after:b}
 }).filter(Boolean)
}
if(typeof module==='object'&&module.exports){module.exports={proposals,partsOf,useTemplate,differences};return}
const {btn,$,esc,tag,input,area,select,form,row,card,sub,para,check,grid,show,fail,send,handlers,day,discard}=K
const flag='<span hidden data-standard-check></span>'
const date=t=>t?day(t):'初始版本'
const audience=v=>v.classes.map(k=>k.name+' · '+K.editionLabel(v,k)).join('、')
const blank=rows=>rows.filter(q=>!q.body.trim())
K.editionLabel=(v,k)=>!k?'尚未开班':(k.standardEdition?'固定执行':'跟随修订')+' V'+selectedEdition(v,k).n
K.editionGoal=(v,k)=>selectedEdition(v,k).rows.find(q=>q.objective)?.body||''
K.standardCheck=v=>{
 const rows=v.draft.standard,pending=blank(rows)
 return sub('教师修订 V'+v.standards.at(-1).n+' · '+v.bases.length+' 份编制依据 · '+(rows.length-pending.length)+' / '+rows.length+' 节有正文')+
  (pending.length?'<details><summary>查看待补小节</summary>'+sub(pending.map(q=>q.label).join('、'))+sub('可先备好一节课，其他小节后续再补。')+'</details>':'')
}
K.courseSeed=()=>'<details><summary>基本信息与建课描述（选填）</summary>'+
 grid(input('major','专业','','text',90,false),input('type','类别','','text',90,false))+
 input('hours','标准总学时','','number',4,false)+area('goal','课程目标','',1600,false,3)+
 area('intro','建课描述或课程简介','',1600,false,3)+sub('留空时采用起点课程的默认信息。可在建课后导入多份依据，逐节编制。')+'</details>'
function chapterHtml(rows){
 return rows.map((q,i)=>'<article class="chapterView"><h3>'+esc((i+1)+' · '+q.label)+'</h3>'+(q.objective?tag('与课程目标共用','green'):'')+para(q.body||'待补充')+(q.modules||[]).map((m,n)=>row((n+1)+'. '+m.title,moduleInfo(m))).join('')+'</article>').join('')
}
function nav(){
 return '<div class="actions">'+btn('新增依据','basisInput',{},'soft','plus')+btn('个人模板','templates')+btn('版本对比','standardVersions')+'</div>'
}
function guard(){
 if(document.querySelector('#cpStandard')&&K.edits.before('publish',{})){
  K.note('请先保存正在编辑的课程标准，再使用其他编制方式。');return false
 }
 if(document.querySelector('#editAlert .conflict, main form .conflict'))return fail('请先核对并保存当前修改。')
 return discard()
}
handlers.standardLab=()=>{
 if(!guard())return
 const v=K.view
 const opts=v.bases.map(a=>'<article>'+check('use_'+a.id,a.title)+'<div class="basisRow">'+tag(a.kind)+sub(a.target||'自动匹配小节')+btn('查看原文','basisRead',{id:a.id},'text')+'</div></article>').join('')
 const entries=opts||sub('尚无编制依据。可添加正式标准、参考材料、能力图谱、培养方案、课程知识或教师描述。')
 const ready=v.resources.filter(r=>r.status==='ready'&&M.active(r,new Date().toISOString())).length
 show('融合编制课程标准',flag+sub('本机按标题和指定小节归集。只读取所选依据，逐节确认后才写入修订版。')+nav()+
  form('prepareStandard',entries+check('outline','结合本体课、总学时与课程简介')+
   check('modules','结合当前教学模块与组织方式')+
   (ready?check('shelf','参考课程知识库的 '+ready+' 份有效资源数量')+sub('仅用于规划教学条件，不复制受限资料或个人笔记。'):'')+
   area('describe','想调整什么（选填）','',1000,false,2)+
   select('focus','描述对应小节',v.draft.standard.map(q=>q.label),v.draft.standard.find(q=>q.objective).label),'生成分节建议')+
   btn('直接编辑标准','standardEditor',{},'text'))
}
handlers.basisRead=({id})=>{
 const a=K.view.bases.find(q=>q.id===id);if(!a)return fail('请重新打开编制依据。')
 show(a.title,flag+tag(a.kind)+sub(date(a.at)+' · '+(a.target||'自动匹配'))+para(a.text)+btn('返回编制','standardLab'))
}
handlers.basisInput=()=>{
 const v=K.view
 show('新增编制依据',flag+sub('仅试用虚构资料。个人草稿与学校示例原文分开存放。保存后如需修订，请新增一份依据。')+
  form('saveBasis',select('kind','来源类型',kinds)+input('title','来源名称','','text',100)+
   '<label>导入本机资料（可选）<input id="readStandard" type="file" accept=".txt,.md,.json,.docx"></label>'+
   sub('可读 UTF-8 文本、Markdown、本工具导出的 JSON 和普通 Word 文档的段落。仅读取文字，请核对编号、表格及段落。')+
   area('text','用于编制的文字','',24000,true,7)+
   select('target','写入位置',[['','按标题匹配，无法匹配时按来源建议'],...v.draft.standard.map(q=>q.label)]),'保存编制依据')+btn('返回编制','standardLab',{},'text'))
 const file=$('#readStandard'),box=file.closest('form')
 file.onchange=async()=>{
  const chosen=file.files[0];if(!chosen)return
  if(box.elements.text.value&&!confirm('用文件中的文字替换当前尚未保存的输入？'))return
  const submit=box.querySelector('[type=submit]');submit.disabled=true
  try{
   const text=await globalThis.StandardFiles.read(chosen)
   if(!box.isConnected||file.files[0]!==chosen)return
   if(!box.elements.title.value)box.elements.title.value=chosen.name.slice(0,100)
   box.elements.text.value=text;box.querySelector('[role=alert]')?.remove()
  }catch(e){if(box.isConnected)fail(e.message)}
  finally{if(file.files[0]===chosen)submit.disabled=false}
 }
}
handlers.saveBasis=async data=>{if(await send('addBasis',data))handlers.standardLab()}
let proposalsOpen=null
handlers.prepareStandard=p=>{
 const v=K.view,d=v.draft
 const bases=v.bases.filter(a=>p['use_'+a.id])
 const suggest=(title,target,text)=>{if(text)bases.push({id:'',title,target,kind:'手动编写',text})}
 if(p.outline)suggest('课程基本信息',d.standard[0].label,[d.name,d.major,d.type,d.hours+' 学时',d.info?.intro].filter(Boolean).join(' · '))
 if(p.modules)suggest('教学模块',d.standard[M.moduleIndex(d.standard)].label,M.modulesOf(d).map(q=>q.title+' · '+moduleInfo(q)).join('\n'))
 if(p.shelf){
  const count=v.resources.filter(r=>r.status==='ready'&&M.active(r,new Date().toISOString())).length
  if(count)suggest('课程知识库',d.standard.find(q=>q.label.includes('资源'))?.label||d.standard.at(-1).label,'从课程知识库的 '+count+' 份有效资料中按授权选择教学示例，发布前核对可见范围。')
 }
 if(p.describe?.trim())suggest('本次描述',p.focus,p.describe.trim())
 if(!bases.length)return fail('请选择编制依据，或填写本次想调整的内容。')
 const choices=proposals(d.standard,bases)
 if(!choices.length)return fail('所选内容已存在或没有新增文字。请检查来源。')
 proposalsOpen={course:v.course,n:v.standards.at(-1).n,choices}
 show('逐节核对修订建议',flag+sub('原文保持不变。仅把已勾选的小节写入教师修订版，课程目标将与目标节同步。')+
  form('approveChapters',choices.map(q=>'<article class="proposed">'+
   check('accept_'+q.i,'采用第 '+(q.i+1)+' 节 · '+q.label)+sub('依据 · '+q.sources.map(e=>e.title).join('、'))+
   '<details><summary>当前正文</summary>'+para(q.before||'待补充')+'</details>'+
   area('body_'+q.i,'建议正文，可修改',q.body,24000,false,5)+
   (q.body.length>1600?para('超过单节 1600 字，请缩减后再采用。','warn'):'')+'</article>').join('')+
   sub('涉及 '+v.classes.length+' 个教学班。固定执行版、已发布快照和进行中课堂保持原样。按需从「版本与执行班」更新。')+
   sub(audience(v)),'保存所选修订')+btn('暂不处理','close',{},'text'))
}
handlers.approveChapters=p=>{
 const v=K.view
 if(proposalsOpen?.course!==v.course||proposalsOpen.n!==v.standards.at(-1).n)return fail('标准已更新，请重新生成并核对。')
 const rows=M.copy(v.draft.standard),ids=new Set()
 let count=0
 for(const q of proposalsOpen.choices)if(p['accept_'+q.i]){
  count++;rows[q.i].body=p['body_'+q.i]
  for(const e of q.sources)if(e.id)ids.add(e.id)
 }
 if(!count)return fail('请选择需要采用的小节，或暂不处理。')
 return send('standard',{rows,basisIds:[...ids]},'','已保存教师修订，既有课堂不变')
}
handlers.templates=()=>{
 const v=K.view
 show('个人分节模板',flag+sub('个人模板保留小节标题、顺序、目标节和模块所在节。套用时沿用本课程已有的正文和模块。')+
  form('nameStructure',input('title','把当前结构另存为模板','','text',70),'保存个人模板')+
  row('默认 11 节','恢复默认分节结构',btn('预览套用','templateView',{id:''},'soft'))+
  v.standardTemplates.map(q=>row(q.title,q.rows.length+' 节 · '+date(q.at),btn('预览套用','templateView',{id:q.id},'soft'))).join(''))
}
handlers.nameStructure=async data=>{if(await send('saveStructure',data))handlers.templates()}
function templateRows(id){
 const v=K.view
 const source=id?v.standardTemplates.find(q=>q.id===id)?.rows:M.seedDraft().standard
 if(!source)throw Error('未找到个人模板。')
 return useTemplate(v.draft.standard,source)
}
handlers.templateView=({id})=>{
 const rows=templateRows(id)
 show('核对套用结果',flag+sub('同名小节保留正文，目标节连同正文迁移。无法匹配且已有正文的小节附在最后。')+
  chapterHtml(rows)+btn('确认套用','applyStructure',{id},'primary')+btn('暂不处理','close',{},'text'))
}
handlers.applyStructure=({id})=>send('standard',{rows:templateRows(id)})
handlers.standardVersions=()=>{
 if(!guard())return
 const v=K.view
 show('修订历史与执行班',flag+sub('各班默认在下次发布时使用最新标准。固定执行版后只使用指定版本，直到教师手动变更。')+
  card('各班下次发布',v.classes.map(k=>row(k.name+' · '+k.term,K.editionGoal(v,k)||'课程目标待填写',tag(K.editionLabel(v,k)))).join('')||sub('尚未开班，发布时可直接使用空的默认教学班。'),
   v.classes.length?btn('选择执行班','standardScope',{},'soft'):'')+
  card('教师修订历史',sub('保留最近 24 版。恢复会新建修订，其他课程字段与课次草稿不变。')+
   [...v.standards].reverse().map((a,i)=>row('V'+a.n+' · '+date(a.at),a.rows.length+' 节 · '+(a.sources.length?a.sources.map(q=>q.title).join('、'):'课程编辑'),
    btn('查看','readVersion',{n:a.n},'text')+(i?btn('比对修订','compareStandard',{n:a.n},'soft'):tag('当前','green')))).join(''))+
  btn('预览与导出','exportStandard',{},'soft'))
}
handlers.standardScope=()=>{
 const v=K.view
 show('选择执行班',flag+sub('仅影响勾选班级下次发布的版本。已经发布的课次和课堂都不变。')+
  form('scopePreview',select('n','执行方式',[['follow','跟随最新教师修订'],...[...v.standards].reverse().map(q=>[q.n,'固定执行 V'+q.n+' · '+date(q.at)])])+
   v.classes.map(k=>check('class_'+k.id,k.name+' · '+k.term+' · '+K.editionLabel(v,k))).join(''),'预览执行范围'))
}
handlers.scopePreview=p=>{
 const v=K.view,groups=v.classes.filter(k=>p['class_'+k.id])
 if(!groups.length)return fail('请勾选要变更的教学班。')
 const selected=p.n==='follow'?v.standards.at(-1):v.standards.find(a=>a.n===Number(p.n))
 if(!selected)return fail('执行版已变动，请重新选择。')
 const goal=selected.rows.find(q=>q.objective).body||'目标待补充'
 show('按班核对标准',flag+tag((p.n==='follow'?'跟随最新修订 · 当前':'固定执行')+' V'+selected.n)+
  groups.map(k=>card(k.name+' · '+k.term,row('原目标',K.editionGoal(v,k)||'待补充')+row('下次发布目标',goal))).join('')+
  sub('未勾选班级保持原执行方式。已发布内容和正在进行的课堂不受影响。')+
  btn('确认按班应用','bindStandard',{targets:groups.map(q=>q.id),n:selected.n,follow:p.n==='follow'},'primary')+btn('暂不处理','close',{},'text'))
}
handlers.readVersion=({n})=>{
 const q=K.view.standards.find(a=>a.n===n)
 if(!q)return fail('历史版本已更新，请重新选择。')
 show('教师修订 V'+n,flag+sub('保存时间 · '+date(q.at))+chapterHtml(q.rows)+btn('返回版本','standardVersions',{},'soft'))
}
handlers.compareStandard=({n})=>{
 const v=K.view,old=v.standards.find(a=>a.n===n)
 if(!old)return fail('历史版本已更新，请重新选择。')
 const items=differences(old.rows,v.draft.standard)
 show('比对 V'+n+' 与当前修订',flag+sub('局部恢复只替换仍同名小节的正文。恢复完整标准会连同顺序和目标节一起还原。')+
  (items.length?form('recoverChapters',items.map(q=>card(q.label,row('V'+n,q.from)+row('当前',q.to)+
   (q.before>=0&&q.after>=0?check('pick_'+q.before,'恢复此节正文'):sub('分节结构已变化，可选择恢复完整标准。')))).join(''),'恢复所选正文',{n})+
   btn('恢复完整标准','recoverChapters',{n,all:true,confirmText:'确认用该版本的标准替换现有标准并新建修订？'},'soft'):sub('这两版的小节内容与顺序相同。'))+
  btn('暂不处理','close',{},'text'))
}
handlers.recoverChapters=p=>{
 const v=K.view,old=v.standards.find(a=>a.n===p.n)
 if(!old)return fail('历史版本已变动，请重新核对。')
 const rows=M.copy(p.all?old.rows:v.draft.standard)
 if(!p.all){
  let count=0
  old.rows.forEach((a,i)=>{
   const dest=rows.find(b=>b.label===a.label)
   if(p['pick_'+i]&&dest){
    dest.body=a.body
    if(a.modules){for(const r of rows)delete r.modules;dest.modules=M.copy(a.modules)}
    count++
   }
  })
  if(!count)return fail('请勾选需要恢复的小节。')
 }
 return send('standard',{rows},'','已按历史版本新建修订')
}
function exportsFor(v){
 const items=[
  {id:'current',name:'教师修订 V'+v.standards.at(-1).n,rows:v.draft.standard},
  ...v.classes.map(k=>({id:'k'+k.id,name:k.name+' · '+k.term+' · '+K.editionLabel(v,k),rows:selectedEdition(v,k).rows})),
  ...v.bases.filter(a=>a.kind==='学校正式标准').map(a=>({id:'b'+a.id,name:'学校原文 · '+a.title,rows:[{label:a.title,body:a.text,objective:false}]})),
  ...v.standards.slice(0,-1).reverse().map(q=>({id:'n'+q.n,name:'教师历史修订 V'+q.n,rows:q.rows})),
  ...[...v.releases].reverse().map(a=>({id:'v'+a.id,name:a.className+' · 课次快照 V'+a.n+' · '+a.body.lesson,rows:a.body.standard,courseName:a.body.name}))
 ]
 return items
}
handlers.exportStandard=()=>{
 if(!guard())return
 const v=K.view
 show('预览与导出课程标准',flag+sub('导出课程名称、所选版本和各节正文，教学模块随所在小节一并导出。默认不附编制依据、原始材料、教师备注、成员或成绩。')+
  form('exportPreview',select('edition','选择版本',exportsFor(v).map(a=>[a.id,a.name]))+
   select('format','文件格式',[['docx','Word 文档'],['pdf','PDF · 浏览器打印'],['xlsx','Excel 分节表'],['md','Markdown'],['html','HTML 阅读页'],['json','JSON 结构化数据']])+
   select('layout','小节范围',[['all','完整正文'],['written','仅有内容的小节'],['goal','只选课程目标']])+
   sub('学校原文导出为当时留存的文本，不含原文件版式。试用版提供通用样式。'),'核对输出内容'))
}
handlers.exportPreview=({edition,format,layout})=>{
 const v=K.view,item=exportsFor(v).find(a=>a.id===edition)
 if(!item)return fail('未找到所选版本。')
 const rows=item.rows.filter(q=>layout==='all'||(layout==='goal'?q.objective:!!q.body||q.modules?.length))
 if(!rows.length)return fail('所选范围没有可导出的小节。')
 const spec={course:item.courseName||v.draft.name,version:item.name,rows}
 const name=spec.course+' · '+spec.version
 const file=globalThis.StandardFiles
 show('导出前核对',flag+tag(format.toUpperCase())+sub('共 '+rows.length+' 节 · 请核对课程名称、版本与允许传播的范围。')+
  '<div class="standardPrint"><h1>'+esc(spec.course)+'</h1>'+sub(spec.version)+chapterHtml(rows)+'</div>'+
  '<div class="actions sticky"><button id="makeStandard" class="primary">'+(format==='pdf'?'打印或另存 PDF':'确认下载')+'</button>'+btn('返回选择','exportStandard',{},'soft')+'</div>')
 const box=$('#makeStandard')
 box.onclick=()=>{
  try{
   if(format==='pdf'){
    const win=window.open('','_blank')
    if(!win)return fail('请允许打开本机打印预览。')
    win.opener=null;win.document.open();win.document.write(file.html(spec));win.document.close();win.focus();win.print()
    return
   }
   const content=file.make(spec,format)
   const url=URL.createObjectURL(content),a=document.createElement('a')
   a.download=name.replace(/[\\/:*?"<>|]/g,'-').slice(0,130)+'.'+format
   a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)
  }catch(e){fail(e.message)}
 }
}
})(globalThis.MixModel,globalThis.Kickoff)
