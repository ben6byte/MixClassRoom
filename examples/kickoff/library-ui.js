'use strict'
;(function(K,A,L){
const {esc:E,btn,show,go,handlers:H,form,select,input,opts,sub,area,check,grid,tag,note,send,day,$}=K
const {tool,panels,footer,side}=K.desktop
Object.assign(paths,{
 kbGlobe:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 0 1 19 0M2.5 12h19M12 2.5c-5 4-5 15 0 19 5-4 5-15 0-19',
 kbSurvey:'M9 5H4v16h16V5h-5M9 3h6v4H9zM8 13l3 3 5-5',
 kbGo:'M7 17 18 6M8 6h10v10',
 kbPlay:'M4 4h16v16H4zM10 8l6 4-6 4z',
 kbSound:'M3 9v6m4-9v12m5-15v18m5-16v14m4-10v6',
 kbGrid:'M3 3h18v18H3zM3 9h18M3 15h18M10 3v18',
 kbPdf:'M5 3h10l4 4v14H5zM14 3v5h5M8 13h8M8 16h5',
 kbSlide:'M3 4h18v13H3zM12 17v4M8 21h8M8 9h8M8 12h4',
 kbDoc:'M4 4h16v16H4zM7 9h10M7 12h10M7 15h6',
 kbShelf:'M3.5 4H7v16H3.5zM10 4v16M13 5l3.5-1 4 15-3.5 1z'
})
const sym={视频:'kbPlay',音频:'kbSound',图片:'picture',PDF:'kbPdf',PPT:'kbSlide',Word:'kbDoc',表格:'kbGrid',网页:'kbGlobe',文本:'text',其他:'clip'}
const graphIcons=Object.fromEntries(A.defs.map(t=>[t.kind,'ag'+t.kind[0].toUpperCase()+t.kind.slice(1)]))
const chain={industry:'行业领域 › 岗位与专业方向',job:'典型任务 › 交付成果',occupation:'岗位能力 › 胜任要求',major:'培养规格 › 课程分工',course:'课程能力 › 评价证据',skill:'操作步骤 › 实践任务',knowledge:'教学模块 › 知识点',quality:'行为表现 › 过程证据',value:'职业情境 › 价值判断',question:'教学问题 › 成因与复测'}
const labelOf={industry:'行业领域',job:'岗位',occupation:'职业能力',major:'专业',course:'课程能力',skill:'技能点',knowledge:'知识点',quality:'素质要求',value:'思政主题',question:'教学问题'}
const tipOf={industry:'domain',job:'task',occupation:'criterion',major:'indicator',course:'criterion',skill:'action',knowledge:'action',quality:'action',value:'context',question:'causes'}
const useDesktop=()=>K.desktop.enabled(K.user)
const quoted=v=>v.draft.resourceIds
const ico=(fmt)=>'<i class="kb-type" data-format="'+E(fmt)+'">'+ic(sym[fmt]||'clip')+'</i>'
const press=(str,on)=>str.replace('<button ','<button aria-pressed="'+!!on+'" ')
const line=(action,pp,cls,html,extra='')=>'<button type="button" data-a="'+action+'" data-p="'+E(JSON.stringify(pp))+'" class="'+cls+'" '+extra+'>'+html+'</button>'
const external=(title,url,cls='')=>L.safeURL(url)?'<a class="btn kb-go '+cls+'" target="_blank" rel="noreferrer noopener" referrerpolicy="no-referrer" href="'+E(url)+'">'+E(title)+ic('kbGo')+'</a>':''
const selectOne=(k,caption,items,value)=>'<label class="kb-sel"><span>'+E(caption)+'</span><select aria-label="'+E(caption)+'" data-kb-select="'+k+'">'+opts(items,value)+'</select></label>'
const model=new Map()
let first=true,S=null
function state(v){
 const key=[v.user,v.course,v.classId].join('/')
 if(!model.has(key)){
  const start=first&&v.user==='teacher'?K.libraryStart:{}
  first=false
  const teacher=v.user==='teacher',g=teacher?L.graph(v):null
  const kind=Object.hasOwn(A.by,start.kind)?start.kind:'knowledge'
  const demo=teacher&&v.resources.some(f=>f.sample)&&v.course==='c1'
  const tab=!teacher?'sites':['sites','search','all','inbox','browse'].includes(start.tab)?start.tab:'browse'
  const unit=kind==='knowledge'&&teacher?(start.unit||(!start.kind&&demo?'base-2':'')):''
  const node=teacher&&A.get(g,start.node)?.kind===kind?start.node:''
  model.set(key,{kind,unit,node,tab,selected:'',format:'',purpose:'',text:'',readyOnly:false,
   site:start.site||'pexels',group:'',siteFormat:'',siteNode:'',word:'',sendTo:[],assist:'',result:'',start})
 }
 S=model.get(key);return S
}
function route(q){
 if(!S)return
 q.set('tab',S.tab);q.set('facet',S.kind)
 if(S.unit)q.set('unit',S.unit)
 if(S.node)q.set('focus',S.node)
 if(['sites','search'].includes(S.tab))q.set('site',S.site)
}
function scroll(){
 const main=$('main')
 return {a:main.scrollTop,b:window.scrollY}
}
async function draw(p={},keep=false,focus=''){
 const s=scroll()
 Object.assign(S,p)
 $('#modal').close()
 await K.refresh()
 if(keep){$('main').scrollTop=s.a;window.scrollTo(0,s.b)}
 else if(!useDesktop())window.scrollTo(0,0)
 if(focus)$(focus)?.focus({preventScroll:true})
}
const fields=(f={},web=false)=>{
 const g=L.graph(K.view)
 const selected=f.nodeIds||[]
 const mapped=new Set(selected)
 const checked=A.defs.filter(d=>A.list(g,d.kind).length).map(d=>{
  const ns=A.list(g,d.kind),hits=ns.filter(n=>mapped.has(n.id)).length
  return '<details '+(hits?'open':'')+'><summary>'+E(d.label)+' <small>'+hits+' / '+ns.length+'</small></summary>'+ns.map(n=>check('node_'+n.id,n.title,mapped.has(n.id))).join('')+'</details>'
 }).join('')
 return (web?'':grid(select('format','资料格式',L.formats,f.format||L.infer(f.source||f.title)),select('purpose','用途类型',L.purposes,f.purpose||L.purposes[0])))+
 '<details class="kb-mapping" '+(web?'open':'')+'><summary>关联图谱节点 · 可多选</summary>'+sub('同一条目可从多个图谱找到，不复制原件。')+checked+'</details>'
}
function parse(p){
 return {...p,nodeIds:L.graph(K.view).nodes.filter(n=>p['node_'+n.id]===true).map(n=>n.id)}
}
function tabs(v){
 const inbox=v.resources.filter(f=>f.status==='inbox').length
 return '<nav class="kb-tabs" aria-label="课程知识库视图">'+[
 ['browse','图谱浏览','atlasNet'],['all','全部资料','kbShelf'],['sites','资源网站图谱','kbGlobe'],['search','跨平台搜索','magnify'],['inbox','收件箱'+(inbox?' '+inbox:''),'box']
 ].map(([id,t,i])=>press(btn(t,'kbTab',{tab:id},'',i),id===S.tab)).join('')+'</nav>'
}
function mapped(v){
 const g=L.graph(v)
 if(S.unit&&!L.units(v).some(m=>m.id===S.unit))S.unit=''
 if(S.node&&A.get(g,S.node)?.kind!==S.kind)S.node=''
 const {nodes}=L.query(v,S)
 if(S.node&&!nodes.some(n=>n.id===S.node))S.node=''
 return L.query(v,{...S,all:S.tab==='all'})
}
function mapNav(v,g,ns){
 const unit=S.kind==='knowledge'
 const n=A.get(g,S.node)
 return '<div class="kb-kinds">'+A.defs.map(x=>press(line('kbKind',{kind:x.kind},'kb-kind',ic(graphIcons[x.kind])+'<span>'+E(x.label)+'</span>','title="'+E(chain[x.kind])+'" data-kind="'+x.kind+'"'),S.kind===x.kind)).join('')+'</div>'+
 '<div class="kb-way">'+(unit?selectOne('unit','按模块',[['','全部模块'],...L.units(v).map(m=>[m.id,m.title])],S.unit)+ic('next'):'')+
 selectOne('node',labelOf[S.kind],unit&&S.unit&&ns.length===1?[[ns[0].id,ns[0].title]]:[['','全部'+labelOf[S.kind]],...ns.map(m=>[m.id,m.title])],S.node)+
 (unit?'':'<small>'+E(chain[S.kind])+'</small>')+'</div>'+
 (n?'<div class="kb-note">'+ic('info')+'<span>'+E(n.fields[tipOf[n.kind]]||n.title)+'</span></div>':'')
}
function searchbar(isWebsite=false){
 const term=isWebsite?S.word:S.text
 const label=isWebsite?'输入平台搜索词，如 运动轴线、摄影机位':'搜索标题、内容、标签或图谱节点'
 return '<div class="kb-find">'+ic('magnify')+'<input type="search" maxlength="110" id="'+(isWebsite?'kb-word':'kb-text')+'" value="'+E(term)+'" aria-label="'+label+'" placeholder="'+label+'">'+
 btn(isWebsite?'查找平台':'搜索','kbFind',{web:isWebsite},'primary')+'</div>'
}
function filters(v,isWebsite=false){
 const key=isWebsite?'siteFormat':'format'
 return '<div class="kb-filters">'+selectOne(key,'格式',[['','全部格式'],...L.formats],S[key])+
 (isWebsite?selectOne('group','网站类型',[['','全部类别'],...L.groups],S.group)
 :selectOne('purpose','类型',[['','全部用途'],...L.purposes],S.purpose)+press(btn('仅可引用','kbReady',{},'kb-toggle','check'),S.readyOnly))+
 btn('重置','kbClear',{},'text')+'</div>'
}
const fmt=f=>f.format||'文本'
const useOf=f=>f.purpose||'未标用途'
const linked=(v,f)=>quoted(v).includes(f.id)
const reviewLink=f=>btn(f.agent.stage==='waiting'?'接收原片':f.agent.stage==='ready'?(f.agent.deferred?'继续复核':'人工审核'):'查看进度','agOpen',{id:f.agent.jobId},'soft')
const reviewStatus=f=>f.agent.stage==='waiting'?'等待原片':f.agent.deferred?'存疑待复核':f.agent.stage==='ready'?'待人工审核':f.agent.storedAt?'原件已入库':'来源已保存'
const fBadge=(v,f,valid)=>!valid?tag('授权失效','amber'):linked(v,f)?tag('本课已引用','green'):tag(f.study?'允许自学':f.displayClass?'仅课堂投屏':'仅教师',f.study?'green':'')
function resourceLine(v,{f,valid,path},inbox){
 const a=linked(v,f)
 return '<div class="kb-line '+(S.selected===f.id?'kb-current':'')+'">'+
  press(line('kbChoose',{id:f.id},'kb-pick',ico(fmt(f))+'<span class="kb-info"><b>'+E(f.title)+'</b><small>'+E([fmt(f),useOf(f),f.status==='stored'?reviewStatus(f):inbox?'待确认':path.length>1?'图谱关联':f.sample?'示例':f.shelf].join('　·　'))+'</small></span>'),S.selected===f.id)+
  (f.status==='stored'?reviewLink(f):inbox?btn('整理入库','organize',{id:f.id},'soft'):(!valid&&!a?tag('已失效','amber'):f.agent&&K.agent?btn('引用','agPlace',{id:f.id},'soft','clip'):btn(a?'已引用':'引用','kbLink',{id:f.id,remove:a},a?'kb-yes':'soft',a?'check':'clip')))+
  '</div>'
}

function detail(v,g,entry,inbox){
 if(!entry)return K.blank('未选择资料',inbox?'收集后可以在此核对来源。':'选择一个条目，核对来源和引用范围。')
 const {f,path,valid}=entry,nodes=f.nodeIds||[],a=linked(v,f)
 if(f.status==='stored')return '<div class="kb-detail"><h2>'+E(f.title)+'</h2><div class="kb-badges">'+tag(fmt(f))+tag(reviewStatus(f),'amber')+tag('仅教师')+'</div>'+
  '<p>'+E(f.content)+'</p><small>'+E(f.source)+'</small><h3>自动关联</h3>'+
  (f.agent.stage==='waiting'?sub('收到原片后，智能体将提取内容并关联本课图谱。'):f.agent.stale?sub('图谱或审核经验已变化，打开审核时将重新匹配。'):nodes.map(id=>tag(A.get(g,id)?.title||'原节点已移除')).join('')||sub('暂未关联节点。'))+
  sub('审核通过后即可用于备课。')+'<div class="kb-footer">'+reviewLink(f)+'</div></div>'
 const art=f.art==='axis'?axis(true):['photo','movie','compare'].includes(f.art)?film(f.art==='compare'):''
 const route=path.length>1?'<div class="kb-route">'+path.map(id=>E(A.get(g,id).title)).join('  ›  ')+'</div>':''
 return '<div class="kb-detail">'+(art?'<figure class="kb-cover">'+art+'<small>教学示意</small></figure>':'')+
  '<h2>'+E(f.title)+'</h2><div class="kb-badges">'+tag(fmt(f))+(inbox?tag('待确认','amber'):fBadge(v,f,valid))+'</div>'+
  '<p>'+E(f.content)+'</p><small>'+E(f.source)+'</small>'+(L.safeURL(f.source)?external('打开来源',f.source):'')+
  (f.sample?sub('示例目录记录，仅含说明和示意。'):'')+
  '<div class="kb-between"><h3>关联图谱</h3>'+btn('编辑关联','kbAssignDialog',{id:f.id},'text','edit')+'</div>'+route+
  nodes.map(id=>{const n=A.get(g,id);return n?line('kbJumpNode',{id},'kb-related',ic(graphIcons[n.kind])+'<span><small>'+E(A.by[n.kind].label)+'</small>'+E(n.title)+'</span>'+ic('next')):sub('原节点已移除，请重新关联。')}).join('')+
  (K.studio?nodes.map(id=>A.get(g,id)?.use?btn('引用知识 · '+A.get(g,id).title,'wSelectNode',{id},'text','node'):'').join(''):'')+
  (!nodes.length?sub('尚未关联，在全部资料中仍可找到。'):'')+
  (inbox?'':sub((f.expiry?'有效至 '+f.expiry:'未设到期日')+' · '+(f.shelf||'个人知识库'))+
   (valid&&f.agent&&K.agent?btn('查看原件与出处','agRead',{id:f.id},'soft','mbSource'):valid&&K.studio&&f.asset?btn('查看文件','wFileRead',{id:f.id},'soft','eye'):valid?btn('选取文字片段','extract',{id:f.id},'soft','text'):'')+(f.revoked?'':btn('使用授权','organize',{id:f.id},'text','shield')))+
  (valid&&!inbox&&K.studio&&!f.agent?'<div class="kb-footer">'+btn('加入备课环节','wSelectFile',{id:f.id},'primary','plus')+'</div>'+K.studio.references(v,f):'')+
  '<div class="kb-footer">'+(inbox?btn('整理并确认入库','organize',{id:f.id},'primary'):valid&&f.agent&&K.agent?btn('引用到备课','agPlace',{id:f.id},'primary','clip'):a||valid&&!K.studio?btn(a?'移除草稿引用':'引用到备课','kbLink',{id:f.id,remove:a},a?'':'primary',a?'cross':'clip'):'')+'</div></div>'
}
function references(v,entry){
 const f=entry?.f
 const stepRefs=(K.studio?.references(v)||'')+(v.draft.lessonFlow?.steps||[]).flatMap(s=>s.resources.flatMap(id=>{
  const x=v.resources.find(r=>r.id===id)
  return x?.agent&&K.agent?[K.row(x.title,s.code+' · '+s.title,K.agent.alive(x)?btn('查看','agRead',{id},'text'):tag('授权失效','amber'))]:[]
 })).join('')
 const record=f?v.releases.filter(a=>a.body.resourceIds.includes(f.id)||a.body.clips?.some(b=>b.sourceId===f.id)):[]
 return '<div class="kb-detail"><h2>当前备课</h2>'+sub(v.draft.lesson)+
 v.draft.resourceIds.map(id=>{const f=v.resources.find(a=>a.id===id);return f?K.row(f.title,K.M.active(f,new Date().toISOString())?fmt(f):'授权已失效',btn('移除','kbLink',{id,remove:true},'text')):''}).join('')+
 (v.draft.clips||[]).map(q=>K.row(v.resources.find(z=>z.id===q.sourceId)?.title,q.kind)).join('')+
 (stepRefs?'<h3>环节引用 · 仅教师</h3>'+stepRefs:'')+
 (!stepRefs&&!v.draft.resourceIds.length&&!v.draft.clips?.length?sub('当前草稿暂无引用。'):'')+go('去备课工作台','prep','soft','arrow')+
 (f?.agent&&K.agent?'<h3>这份资料的全部备课引用</h3>'+sub(f.title)+
  (K.agent.citations(f).map(c=>K.row(c.lesson,c.step.code+' · '+c.step.title,K.agent.alive(f)?btn('调整','agPlace',{id:f.id,planId:c.planId,stepId:c.step.id},'text'):'')).join('')||sub('尚未引用到教学环节。')):f?'<h3>已发布的引用</h3>'+sub(f.title)+(record.map(a=>K.row(a.body.lesson,'V'+a.n+' · '+a.className)).join('')||sub('尚未在已发布的课次中使用。')):'')+'</div>'
}
function library(v){
 const inbox=S.tab==='inbox',chosen=mapped(v)
 const list=inbox?v.resources.filter(f=>f.status==='inbox').map(f=>({f,valid:false,path:[]})):chosen.list
 const entry=list.find(x=>x.f.id===S.selected)||list[0]
 S.selected=entry?.f.id||''
 const header=inbox?'统一收件箱':S.tab==='all'?'全部课程资料':A.by[S.kind].label
 const extra=S.tab==='browse'?mapNav(v,chosen.g,chosen.nodes):''
 const info=inbox?sub('确认入库之前，资料不会出现在图谱和备课里。'):searchbar()+filters(v)
 const page=extra+info+'<div class="kb-between kb-count"><h2>'+E(header)+'<small>'+list.length+' 条</small></h2>'+
 (inbox?go('去资源中心批量整理','resource','text'):btn('找相关网站','kbRelatedSites',{},'text','kbGlobe'))+'</div>'+
 (list.length?'<div class="kb-lines">'+list.map(r=>resourceLine(v,r,inbox)).join('')+'</div>':
 K.blank(inbox?'暂时没有待整理的资料':'当前条件下没有资料',inbox?'从平台收集链接，或录入资料。':'换个图谱节点，或者从全部资料中补充关联。',inbox?btn('收集资料','kbCollectDialog'):btn('查看全部资料','kbAll',{},'soft')+btn('去平台搜索','kbFromHere',{},'text')))
 return {page,details:detail(v,chosen.g,entry,inbox),alt:references(v,entry),names:['资料详情','引用记录']}
}
function getSites(v){
 return v.user==='teacher'?L.sites(v):v.webSites||[]
}
const status=(v,s)=>v.siteShares?.find(q=>q.classId===v.classId&&q.site===s.id&&!q.revoked)
const webIcon=(site)=>'<i class="kb-mark" data-group="'+L.groups.indexOf(site.group)+'">'+ic(['book','kbPlay','picture','kbSound','kbDoc'][L.groups.indexOf(site.group)])+'</i>'
const domainText=s=>s.host.replace(/^www\./,'')
function siteTitle(s,format=true){
 return webIcon(s)+'<span class="kb-info"><b>'+E(s.name)+'</b><small>'+E(format?s.formats.join(' · '):domainText(s))+'</small></span>'
}
function visibleSites(v){
 const teacher=v.user==='teacher',source=getSites(v)
 if(!teacher||S.siteNode&&!A.get(L.graph(v),S.siteNode))S.siteNode=''
 const routes=S.siteNode?L.siteRoutes(v,S.siteNode):null
 return source.filter(s=>(!S.siteFormat||s.formats.includes(S.siteFormat))&&(!routes||routes.has(s.id)))
}
function mapDiagram(v,sites,sel){
 const groups=L.groups.filter(a=>sites.find(s=>s.group===a))
 const main=S.group||sel?.group||groups[0]
 const shown=sites.filter(s=>s.group===main)
 const title=v.user==='teacher'?'教学资源':'学习资源'
 if(!groups.length)return K.blank('没有匹配的网站','更换格式或显示其他关联节点。',btn('重置条件','kbClear',{},'soft'))
 return '<div class="kb-tree"><div class="kb-root">'+ic('kbGlobe')+'<strong>'+title+'</strong><small>'+sites.length+' 个网站</small></div>'+
 '<div class="kb-groups">'+groups.map(a=>press(line('kbGroup',{group:a},'kb-group','<span>'+E(a)+'</span><small>'+sites.filter(s=>s.group===a).length+'</small>'),main===a)).join('')+'</div>'+
 '<div class="kb-nodes">'+(shown.length?shown.map(s=>press(line('kbSite',{id:s.id},'kb-site',siteTitle(s)),sel?.id===s.id)).join(''):sub('当前类别暂无网站。'))+'</div></div>'
}
function siteInfo(v,s){
 if(!s)return K.blank('暂无可用网站','选择网站查看使用说明。')
 const teacher=v.user==='teacher',ref=teacher?v.resources.find(f=>f.site===s.id&&f.homeRecord):null
 const share=teacher?status(v,s):null,available=share&&K.M.active(share,new Date().toISOString())
 const ready=!!S.word.trim()
 const search=S.word.trim()?external('搜索「'+S.word.trim()+'」',L.search(s,S.word,S.siteFormat),'kb-primary'):''
 const ids=v.siteLinks?.[s.id]||[]
 const path=teacher&&S.siteNode?L.siteRoutes(v,S.siteNode).get(s.id):null
 const route=path?.length>1?'<div class="kb-route">'+path.map(key=>E(A.get(L.graph(v),key)?.title||'')).join('  ›  ')+'</div>':''
 return '<div class="kb-detail"><div class="kb-site-name">'+siteTitle(s,false)+'</div><div class="kb-badges">'+s.formats.map(x=>tag(x)).join('')+'</div>'+
 '<p>'+E(s.tip||'可按需查看本站资源。')+'</p><div class="kb-visit">'+external('访问网站',L.home(s))+(ready?search:btn('在此搜索','kbSingle',{id:s.id},'soft','magnify'))+'</div>'+
 sub(L.direct.includes(s.id)?'新标签页打开站内搜索。':'通过 Bing 限定此网站搜索。')+
 (!teacher?sub(s.expiry?'教师推荐至 '+s.expiry:'由任课教师推荐。'):'<div class="kb-between"><h3>教学使用</h3></div>'+
 (ref&&linked(v,ref)?btn('移除草稿引用','kbLink',{id:ref.id,remove:true},'soft'):btn('引用到备课','kbCiteWeb',{id:s.id},'soft','clip'))+
 btn('收集链接','kbCollectDialog',{site:s.id},'text','plus')+
 '<div class="kb-between"><h3>学生使用</h3>'+(available?tag('已开放','green'):tag(share?'已到期':'未开放'))+'</div>'+
 (available?sub((v.klass?.name||'')+' · '+share.message)+btn('撤回本班推荐','closeWebsite',{id:share.id,confirmText:'从本班学生网站图谱移除此推荐？不改变另行授权的课次引用。'},'danger text'):btn('提供给学生','kbOffer',{id:s.id},'primary','group'))+
 '<div class="kb-between"><h3>关联图谱</h3>'+btn('编辑','kbWebAssign',{id:s.id},'text','edit')+'</div>'+
 route+(ids.map(id=>{const n=A.get(L.graph(v),id);return n?btn(n.title,'kbJumpNode',{id},'text',graphIcons[n.kind]):sub('原节点已移除。')}).join('')||sub('可为这个网站关联多个教学节点。')))+'</div>'
}

function approved(v){
 const allowed=getSites(v).filter(s=>{const a=status(v,s);return a&&K.M.active(a,new Date().toISOString())})
 return '<div class="kb-detail"><h2>'+E(v.klass?.name||'未选教学班')+'</h2>'+sub('学生在资源网站图谱中只会看到已开放、未到期的网站及学习提示。')+
 (allowed.map(s=>K.row(s.name,status(v,s).message,btn('查看','kbSite',{id:s.id},'text'))).join('')||sub('这个班还没有开放的网站。'))+
 (K.portable&&v.klass?.members?.length?K.link('打开学生示例',K.routeURL(v.klass.members[0],'webmap')):'')+'</div>'
}
function web(v){
 const teacher=v.user==='teacher',master=getSites(v),search=S.tab==='search'
 if(!teacher&&!master.length)return {page:K.blank(v.member?'老师还没有推荐网站':'请先加入教学班',v.member?'教师开放后，可在这里查看和搜索资源网站。':'加入后才可访问本班推荐。',go('查看课程','course')),details:''}
 const subTree=visibleSites(v)
 const visible=subTree.filter(a=>!S.group||S.group===a.group)
 const site=visible.find(s=>s.id===S.site)||visible[0]
 S.site=site?.id||''
 const selected=visible.filter(s=>S.sendTo.includes(s.id))
 const word=S.word.trim()
 const target=selected.length?selected:visible
 const noteSite=teacher?'<div class="kb-scope">'+selectOne('siteNode','关联节点',[['','全部教学节点'],...L.graph(v).nodes.map(n=>[n.id,A.by[n.kind].label+' · '+n.title])],S.siteNode)+btn('添加网站','kbAddWeb',{},'text','plus')+'</div>':''
 const links=visible.map(s=>{
  const on=S.sendTo.includes(s.id)
  const head=siteTitle(s,false)
  const jump=word?external(L.direct.includes(s.id)?'去站内搜':'限定站点搜',L.search(s,word,S.siteFormat),'kb-lite'):btn('填关键词','kbSingle',{id:s.id},'text')
  return '<div class="kb-line kb-engine '+(S.site===s.id?'kb-current':'')+'"><label class="kb-choose"><input type="checkbox" data-kb-check="'+s.id+'" aria-label="选择'+E(s.name)+'" '+(on?'checked':'')+'></label>'+
   line('kbSite',{id:s.id},'kb-pick',head)+jump+'</div>'
 }).join('')
 const open=word&&target.length?external('用 Bing 联合搜索 · '+target.length+' 站',L.siteSearch(target,word),'kb-primary'):''
 const resultView='<div class="kb-between kb-count"><h2>可搜索的平台<small>'+visible.length+' 个</small></h2>'+open+'</div>'+
 sub('点击站内搜索可直接带入关键词。联合搜索限定勾选的网站，未勾选时按当前列表。')+(links||K.blank('没有匹配的平台','请调整筛选条件。',btn('重置','kbClear')))
 const webView='<div class="kb-between kb-count"><h2>网站关系图<small>'+subTree.length+' 站</small></h2>'+btn('跨平台搜索','kbTab',{tab:'search'},'text','magnify')+'</div>'+
 (visible.length?mapDiagram(v,subTree,site):K.blank('该组合暂无网站','请更换筛选条件。',btn('清除条件','kbClear')))+
 (site?'<div class="kb-selected">'+siteTitle(site,false)+external('访问网站',L.home(site))+btn('查看详情','kbSite',{id:site.id},'text')+'</div>':'')
 const page=(search?searchbar(true):'')+filters(v,true)+noteSite+
  (search?resultView:webView)+'<div class="kb-note">'+ic('info')+'<span>点击外部搜索才发送关键词。结果在新标签页打开，访问和使用遵循原站要求。</span></div>'
 return {page,details:siteInfo(v,site),alt:teacher?approved(v):'',names:['网站详情','本班推荐']}
}
function assist(){
 return '<div class="kb-assist">'+(S.result?'<div class="kb-reply"><span>'+E(S.result)+'</span>'+tool('收起回复','kbDismiss','cross')+'</div>':'')+
 '<div class="kb-chat"><label>'+ic('ai')+'<input aria-label="知识库助手" id="kb-ask" maxlength="160" value="'+E(S.assist)+'" placeholder="问 AI 找资料，如「找轴线视频」或「检查缺什么」"></label>'+
 '<div>'+tool('插入教学内容','kbPlus','plus')+'<small>'+E(['search','sites'].includes(S.tab)?'资源网站':S.tab==='browse'?A.by[S.kind].label:'本课资料')+'</small><span></span><small>本机规则</small>'+btn('检查缺口','kbGap',{},'text')+tool('发送','kbAsk','sendUp',{},'primary')+'</div></div></div>'
}
function page(v){
 const t=v.user==='teacher'
 state(v)
 const network=['sites','search'].includes(S.tab)
 const {page,details,alt,names}=network?web(v):library(v)
 const content='<div class="kb-wrap">'+page+'</div>'
 const actions=(!network&&K.studio&&!K.invited?btn('本机文件','wFileAdd',{},'soft','clip'):'')+(network&&S.tab==='sites'?btn('添加网站','kbAddWeb',{},'primary','plus'):btn(network?'收集链接':'添加资料','kbCollectDialog',{isLink:network},'primary','plus'))
 if(!t)return K.h('资源网站图谱',v.member?'仅显示本班获推荐的网站。':'登录示例学生后加入本班。',go('回到学习','home','soft'))+
 (getSites(v).length?'<nav class="kb-tabs">'+press(btn('网站图谱','kbTab',{tab:'sites'},'','kbGlobe'),!S.tab||S.tab==='sites')+press(btn('跨平台搜索','kbTab',{tab:'search'},'','magnify'),S.tab==='search')+'</nav>':'')+
 content+(details?K.scoped('<div class="kb-read">'+details+'</div>'):'')
 if(!useDesktop())return K.h('课程知识库',v.draft.name,actions)+tabs(v)+content+assist()
 return {tabs:tabs(v),tools:actions,center:content,assist:assist(),panelTitle:network?'网站详情与本班推荐':'资料与引用记录',
  status:'　·　'+(network?'外部平台在新标签页打开':'示例为目录记录，引用写入当前课次草稿'),
  panel:panels(names)+side(details)+side(alt)+footer(network?btn('本班推荐','dcPanel',{i:1},'soft','group')+go('资源中心','resource','text'):go('资源中心','resource','soft','box')+go('去备课','prep','primary','arrow'))}
}
K.pages.knowledge=page;K.pages.webmap=page
function showDetail(v){
 const webTab=['sites','search'].includes(S.tab)
 show(webTab?'网站详情':'资料详情',(webTab?web(v):library(v)).details)
}
function detailAfter(){
 if(useDesktop()&&!$('.dc-body').classList.contains('dc-hide'))K.desktop.reveal(0)
 else if(K.user==='teacher')showDetail(K.view)
 else $('.kb-read')?.scrollIntoView({block:'start'})
}
function updateTargets(v){
 const word=S.word.trim(),visible=visibleSites(v).filter(a=>!S.group||S.group===a.group)
 const selected=visible.filter(s=>S.sendTo.includes(s.id)),target=selected.length?selected:visible
 const replace=(root,what,html)=>{
  if(!root)return
  const n=root.querySelector(what)
  if(n){if(html)n.outerHTML=html;else n.remove()}
  else if(html)root.insertAdjacentHTML('beforeend',html)
 }
 for(const row of document.querySelectorAll('.kb-engine')){
  const site=visible.find(s=>s.id===row.querySelector('[data-kb-check]').dataset.kbCheck)
  if(!site)continue
  replace(row,'a.kb-lite,button[data-a=kbSingle]',word?external(L.direct.includes(site.id)?'去站内搜':'限定站点搜',L.search(site,word,S.siteFormat),'kb-lite'):btn('填关键词','kbSingle',{id:site.id},'text'))
 }
 replace($('.kb-count'),'a.kb-primary',word&&target.length?external('用 Bing 联合搜索 · '+target.length+' 站',L.siteSearch(target,word),'kb-primary'):'')
 const site=visible.find(s=>s.id===S.site)
 if(site)replace($('.kb-visit'),'a.kb-primary,button[data-a=kbSingle]',word?external('搜索「'+word+'」',L.search(site,word,S.siteFormat),'kb-primary'):btn('在此搜索','kbSingle',{id:site.id},'soft','magnify'))
}
let treeObserver
function connectTree(){
 treeObserver?.disconnect()
 const el=$('.kb-tree')
 if(!el)return
 const wires=document.createElementNS('http://www.w3.org/2000/svg','svg')
 wires.setAttribute('aria-hidden','true')
 wires.setAttribute('class','kb-wires')
 el.prepend(wires)
 const paint=()=>{
  if(!el.isConnected){treeObserver?.unobserve(el);return}
  const origin=wires.getBoundingClientRect()
  const path=(from,to)=>{
   const a=from.getBoundingClientRect(),b=to.getBoundingClientRect()
   const x=a.right-origin.left,y=a.top+a.height/2-origin.top,w=b.left-origin.left,h=b.top+b.height/2-origin.top
   const active=to.getAttribute('aria-pressed')==='true'
   const dx=(w-x)*.54
   return '<path d="M'+x+' '+y+' C'+(x+dx)+' '+y+' '+(w-dx)+' '+h+' '+w+' '+h+'" fill="none" stroke="currentColor" stroke-width="'+(active?2:1.35)+'" class="'+(active?'kb-active':'')+'"/>'
  }
  const root=el.querySelector('.kb-root'),active=el.querySelector('.kb-group[aria-pressed=true]')
  wires.innerHTML=Array.from(el.querySelectorAll('.kb-group'),n=>path(root,n)).join('')+(active?Array.from(el.querySelectorAll('.kb-site'),n=>path(active,n)).join(''):'')
 }
 paint()
 if(window.ResizeObserver){
  treeObserver=new ResizeObserver(paint)
  for(const n of [el,...el.querySelectorAll('.kb-group,.kb-site')])treeObserver.observe(n)
 }
}
function mount(v){
 connectTree()
 const previous=K.dispose
 K.dispose=()=>{treeObserver?.disconnect();previous?.()}
 for(const el of document.querySelectorAll('[data-kb-select]'))el.onchange=()=>{
  const k=el.dataset.kbSelect
  const next={[k]:el.value,selected:''}
  if(k==='unit')next.node=''
  if(k==='siteFormat'||k==='siteNode')Object.assign(next,{group:'',sendTo:[]})
  if(k==='group')next.sendTo=[]
  draw(next,true)
 }
 for(const el of document.querySelectorAll('[data-kb-check]'))el.onchange=()=>{
  const id=el.dataset.kbCheck
  draw({sendTo:el.checked?[...S.sendTo,id]:S.sendTo.filter(q=>q!==id)},true)
 }
 for(const [id,k,fn] of [['#kb-ask','assist',()=>H.kbAsk()],['#kb-text','text',()=>H.kbFind({})],['#kb-word','word',()=>H.kbFind({web:true})]]){
  const el=$(id);if(!el)continue
  el.oninput=()=>{
   S[k]=el.value
   if(k==='word')updateTargets(v)
   if(k==='text'&&el.value==='')draw({text:'',selected:''},true,id)
  }
  el.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();fn()}}
 }
}
K.enhance.knowledge=mount;K.enhance.webmap=mount

const readonly=s=>'<div data-kb-review>'+s+'</div>'
const bySite=id=>getSites(K.view).find(s=>s.id===id)
function currentNode(){
 if(!K.teacher())return ''
 if(S.node)return S.node
 const m=mapped(K.view);return m.nodes.length===1?m.nodes[0].id:''
}
function resetFilters(){return {format:'',purpose:'',readyOnly:false,text:'',siteFormat:'',siteNode:'',group:'',sendTo:[],selected:''}}
Object.assign(H,{
 kbTab({tab}){return draw({tab,selected:'',result:''})},
 kbKind({kind}){return draw({kind,node:'',unit:'',selected:'',result:''},true)},
 kbClear(){return draw({...resetFilters(),word:'',result:''},true)},
 kbAll(){return draw({...resetFilters(),tab:'all'})},
 kbReady(){return draw({readyOnly:!S.readyOnly,selected:''},true)},
 kbFind({web}){return draw(web?{word:S.word.trim(),tab:'search'}:{text:S.text.trim(),selected:''},true)},
 kbRelatedSites(){
  const node=S.tab==='browse'?currentNode():''
  return draw({tab:'sites',siteNode:node,siteFormat:S.format,group:'',sendTo:[],result:''})
 },
 kbFromHere(){return draw({tab:'search',word:S.text.trim(),siteFormat:'',siteNode:'',group:'',sendTo:[],result:''})},
 kbJumpNode({id}){
  const n=A.get(L.graph(K.view),id)
  if(n)return draw({tab:'browse',kind:n.kind,node:n.id,unit:'',text:'',format:'',purpose:'',readyOnly:false,result:''})
 },
 async kbChoose({id}){await draw({selected:id},true);detailAfter()},
 async kbLink({id,remove}){
  const f=K.view.resources.find(r=>r.id===id)
  if(!f||linked(K.view,f)!==remove)return note('该条目已改变，请核对。')
  if(K.studio&&!remove)return H.wSelectFile({id})
  if(remove&&!confirm('从当前课次草稿移除「'+f.title+'」？原件和已发布课次保留。'))return
  return send('link',{id},'',remove?'已移除草稿引用':'已引用到「'+K.view.draft.lesson+'」草稿')
 },
 kbAssignDialog({id}){
  const f=K.view.resources.find(a=>a.id===id)
  if(f.agent?.accepted&&K.agent?.enabled())return H.agRecheck({id})
  show('关联图谱与格式',readonly(form('kbAssignForm',K.para(f.title)+fields(f),'保存关联',{id})))
 },
 kbAssignForm(p){return send('kbAssign',parse(p),'','已更新关联，原件和已发布课次不变')},
 kbCollectDialog({site='',isLink=false}={}){
  const link=!!site||isLink||['search','sites'].includes(S?.tab)
  const id=K.page==='knowledge'?(S.tab==='browse'?currentNode():['sites','search'].includes(S.tab)?S.siteNode:''):''
  const a=site?bySite(site):null
  show(link?'收集网页到收件箱':'添加资料到收件箱',readonly(form('kbCollectForm',
   (link?select('site','来源网站',[['','其他网站'],...L.sites(K.view).map(s=>[s.id,s.name])],site):'')+
   input('title','资料标题','','text',90)+input('source',link?'原文或作品的公开 HTTPS 链接':'来源、页码或公开 HTTPS 链接','',link?'url':'text',290)+
   area('content','教学用途、摘要或有权使用的文字','',3500,true,3)+
   fields({format:a?.formats.length===1?a.formats[0]:link?'网页':'文本',nodeIds:id?[id]:[]})+
   sub('仅登记来源与文字，不下载原件。请勿粘贴登录凭证或私人链接。确认入库前仅保存在收件箱。'),'先收集',{isLink:link})))
  const scope=$('#modal')
  const source=scope.querySelector('[name=source]'),fmt=scope.querySelector('[name=format]')
  let custom=false
  fmt.onchange=()=>custom=true
  source.onchange=()=>{if(!custom&&(!a||L.infer(source.value)!=='网页'))fmt.value=L.infer(source.value)}
 },
 async kbCollectForm(p){
  const res=await send('kbCollect',parse(p),'','已收到，核对后再确认入库')
  if(res)await draw({tab:'inbox',selected:res.id})
 },
 kbGroup({group}){const s=visibleSites(K.view).find(a=>a.group===group);return draw({site:s?.id||'',group,sendTo:[]},true)},
 async kbSite({id}){
  const a=bySite(id)
  if(!a)return
  if(!S||!visibleSites(K.view).includes(a))Object.assign(S,{siteFormat:'',siteNode:''})
  await draw({site:id,group:S.group&&S.group!==a.group?a.group:S.group},true);detailAfter()
 },
 async kbSingle({id}){
  const a=bySite(id)
  await draw({tab:'search',site:id,group:a.group,sendTo:[id]},false,'#kb-word')
 },
 kbAddWeb(){show('添加资源网站',readonly(form('kbSaveWeb',input('name','网站名称','','text',32)+input('url','网站首页 · https://','','url',280)+select('group','网站类别',L.groups)+
  '<div>可查找的资料格式</div><div class="kb-pills">'+L.formats.map((s,i)=>check('fmt'+i,s,s==='网页')).join('')+'</div>'+
  area('tip','教学用途 · 仅教师可见','',180,false,2)+sub('将公开网站加入本门课，使用 Bing 限定站点检索。确认给学生使用前不开放。'),'加入网站图谱')))},
 async kbSaveWeb(p){
  const z=await send('addWebsite',{...p,formats:L.formats.filter((f,i)=>p['fmt'+i])})
  if(z)await draw({...resetFilters(),tab:'sites',group:p.group,site:z.site})
 },
 kbWebAssign({id}){show('给网站关联教学节点',readonly(form('kbBind',fields({nodeIds:K.view.siteLinks[id]||[]},true),'保存关联',{site:id})))},
 kbBind(p){return send('bindWebsite',parse(p),'','网站与图谱节点已关联')},
 kbCiteWeb({id}){
  const s=bySite(id)
  const item=K.view.resources.find(f=>f.homeRecord&&f.site===id)
  show('引用网站到当前课次',readonly(K.row(s.name,L.home(s))+sub('目标草稿 · '+K.view.draft.lesson)+
   (item?K.para(item.content)+btn('引用已有条目','citeWebsite',{site:id},'primary'):
    form('citeWebsite',area('content','给备课的使用说明',s.tip,240,true,3)+sub('新增的网站条目默认为教师私有。课次发布前请在资源中心核对学生授权。学生网站推荐另行确认。'),'确认引用',{site:id}))))
 },
 kbOffer({id}){
  const v=K.view,s=bySite(id)
  if(!v.klass)return show('先设置教学班',sub('本课还没有教学班。可先将网站用于教师备课。')+go('教学班管理','classes'))
  show('提供给学生',readonly(K.row(s.name,L.home(s))+form('openWebsite',
   K.para('当前教学班　'+v.klass.name+' · '+v.klass.term)+area('message','学生看到的学习提示','',200,true,3)+
   input('expiry','推荐截止日 · 选填','','date',10,false)+sub('只推荐网站入口和学习提示。学生可访问外部平台。不会开放备课说明、原始资料、其他网站或课次。')+
   check('confirm','我已核对网站、教学班与可见内容'),'确认开放',{site:id,classId:v.classId,notice:'已加入本班学生的资源网站图谱'})))
 },
 kbDismiss(){return draw({result:''},true)},
 kbPlus(){
  show('插入教学内容','<div class="menu">'+btn('当前节点','kbInsert',{type:'node'},'','atlasNet')+btn('当前条目','kbInsert',{type:'resource'},'','clip')+
   btn('课程目标','kbInsert',{type:'goal'},'','book')+btn('收集资料','kbCollectDialog',{},'','plus')+'</div>')
 },
 kbInsert({type}){
  const v=K.view
  const chosen=type==='node'?A.get(L.graph(v),currentNode())?.title:type==='goal'?v.draft.goal:v.resources.find(f=>f.id===S.selected)?.title
  if(!chosen)return K.fail('请先选择相应的条目或节点。')
  return draw({assist:(S.assist+' '+chosen).trim().slice(0,160)},true,'#kb-ask')
 },
 kbGap(){
  const list=L.query(K.view,{kind:S.kind,unit:S.unit,node:S.node,all:S.tab!=='browse',readyOnly:true}).list
  const gaps=L.purposes.filter(s=>!list.some(x=>x.f.purpose===s))
  return draw({result:'按当前范围的 '+list.length+' 条有效记录核对。'+(gaps.length?'可补充'+gaps.join('、')+'。':'五种用途均有记录，教学质量请再核对。')},true)
 },
 kbAsk(){
  const q=S.assist.trim()
  if(!q)return note('试试“找轴线视频”或“检查缺口”。')
  S.assist=''
  if(/缺|检查|补充/.test(q))return H.kbGap()
  const f=L.formats.find(a=>q.toUpperCase().includes(a.toUpperCase()))||''
  const p=L.purposes.find(a=>q.includes(a))||''
  if(/网站|平台/.test(q))return draw({tab:'sites',siteFormat:f,siteNode:'',group:'',result:'已筛选课程网站。外部搜索需要单独输入并确认关键词。'})
  const words=q.replace(f,'').replace(p,'').replace(/帮我|给我|搜一下|找一下|关于|查找|搜索|相关|适合|推荐|一个|一些|当前|本课|[的找搜查。，？\s]/g,'')
  const next={tab:'all',format:f,purpose:p,text:words,selected:'',readyOnly:true}
  const n=L.query(K.view,{...next,all:true}).list.length
  return draw({...next,result:'在本课找到 '+n+' 条可引用资料。'+(n?'选择条目后可引用到备课。':'可以缩短关键词或更换格式。')})
 }
})
K.kb={route,fields,parse,external,async openTab(tab,selected=''){
 const teacher=K.teacher()
 const allowed=teacher?['browse','sites','search','inbox','all']:K.student()?['sites','search']:[]
 if(!allowed.includes(tab)||(!teacher&&tab==='search'&&!getSites(K.view).length)||!K.discard())return
 Object.assign(state(K.view),{tab,selected,result:'',sendTo:[],...(selected?{node:'',unit:'',format:'',purpose:'',text:'',readyOnly:false}:{})})
 await K.jump(teacher?'knowledge':'webmap',true)
 if(teacher&&selected&&S?.selected===selected&&K.page==='knowledge')detailAfter()
}}
})(globalThis.Kickoff,globalThis.CourseAtlas,globalThis.CourseLibrary)
