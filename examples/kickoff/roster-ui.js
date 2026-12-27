'use strict'
;(function(K,R){
const {btn:B,card,esc:e,form,sub,para,row,tag,show,day,who,handlers:H,select,input,area,check,go,link}=K
const actions=s=>'<div class="roster-actions">'+s+'</div>'
const modes={edit:'名单维护',read:'名单只读',none:'仅运行汇总'}
const stamp=()=>({scope:K.view.classId,revision:K.view.revision})
const directory=()=>K.view.registry.people
const person=id=>directory().find(x=>x.id===id)
const get=id=>{const t=person(id);if(!t)throw Error('名单或权限已变更。');return t}
const format=at=>at?new Date(at).toLocaleString('zh-CN',{hour12:false}):''
function tools(v){
 const r=v.registry
 if(!r)return ''
 const editable=r.mode==='edit'
 const log=(r.log||[]).slice().reverse()
 const grant=v.user==='teacher'
  ?B('教务授权','rgGrant',{},'soft','person')
  :tag(modes[r.mode])
 const group=v.user==='teacher'?B('分组方案','rgGroups',{},'soft','group'):''
 return '<section class="roster-board"><div class="roster-heading"><h2>班级与学生</h2>'+grant+'</div>'+
  sub('教务 · '+modes[r.grant]+(r.grant!=='none'?'，至 '+format(r.expires):'')+'　仅使用虚构示例。')+
  actions((editable?B('添加或导入学生','rgAdd',{},'primary','plus')+B('编辑教学班','rgEdit',{},'soft','edit'):'')+group+
   (v.user==='teacher'?go('发放学情调研','inquiry','text'):'')+
   (log.length?B('变更记录 · '+log.length,'rgLog',{},'text','time'):''))+
  (r.people?roster(v):'')+'</section>'
}
function roster(v){
 const r=v.registry,teacher=v.user==='teacher'
 const label=x=>x.request?'待审核':x.member?'在班':x.past?'历史修读':'未加入'
 const order=x=>x.request?0:x.member?1:x.past?3:2
 const list=[...r.people].sort((a,b)=>order(a)-order(b)).map(x=>{
  const info=[x.number,x.cohort].filter(Boolean).join(' · ')
  const status=label(x)
  const invite=!x.member&&!x.past&&r.mode==='edit'&&x.request&&teacher
   ?B('通过','admit',{id:x.id},'soft')+B('拒绝','reason',{id:x.id},'text danger')
   :!x.member&&!x.past&&r.mode==='edit'?B(x.request?'通过申请':'加入','rgAdmit',{id:x.id},'soft'):''
  const profile=B('档案','rgOne',{id:x.id},'text')
  return '<article class="roster-person" data-member="'+e(status)+'" data-lookup="'+e([info,x.name,status].join(' ').toLowerCase())+'"><i>'+e(x.name.slice(0,1))+'</i>'+
   '<div><b>'+e(x.name)+'</b>'+sub(info)+'</div>'+tag(status,x.member?'green':'')+actions(invite+profile)+'</article>'
 }).join('')
 return '<div class="roster-filter"><input type="search" aria-label="检索学生" placeholder="搜索姓名、学号或行政班" data-roster-search>'+
  '<select aria-label="按入班状态筛选" data-roster-filter>'+K.opts(['全部','在班','待审核','未加入','历史修读'].map(n=>[n,n]),'全部')+'</select></div>'+
  '<div class="roster-list" aria-label="学生名单">'+list+'<p data-not-found '+(list?'hidden':'')+'>暂无对应学生。</p></div>'
}
function filter(evt){
 if(!evt.target.matches?.('[data-roster-search],[data-roster-filter]'))return
 const s=evt.target.closest('.roster-board')
 const q=s.querySelector('[data-roster-search]').value.trim().toLowerCase(),state=s.querySelector('[data-roster-filter]').value
 let n=0
 for(const el of s.querySelectorAll('[data-member]')){
  el.hidden=!el.dataset.lookup.includes(q)||state!=='全部'&&el.dataset.member!==state
  if(!el.hidden)n++
 }
 s.querySelector('[data-not-found]').hidden=n>0
}
document.addEventListener('input',filter)
document.addEventListener('change',filter)
H.rgLog=()=>show('本班变更记录',K.view.registry.log.slice().reverse().map(x=>row(x.action,x.note+' · '+who(x.user)+' · '+format(x.at))).join(''))
H.rgGrant=()=>{
 const v=K.view,r=v.registry
 show('本班教务授权',para(v.klass.name+' · '+v.klass.term)+sub('只对当前教学班生效。维护权限含导入、班级名称、修读变动、抵免意见。转班须同时获得两个班的维护权。答卷、作品和评分不在授权内。')+
  form('rgSave',select('mode','教务可做什么',[['none','仅汇总 · 撤回名单权限'],['read','查看本班名单'],['edit','维护本班名单']],r.grant)+
  select('hours','从现在起有效',[['1','1 小时'],['24','1 天'],['168','7 天']],'1')+
  check('confirm','已核对范围和操作权限'),'更新本班授权',{...stamp(),op:'access'}))
}
H.rgEdit=()=>{
 const v=K.view,k=v.registry.classes.find(x=>x.id===v.classId)
 show('编辑教学班',form('rgSave',input('name','教学班名称',k.name,'text',45)+input('term','学期',k.term,'text',45)+
  sub('名称更新后，请核对本班课程设计依据。历史发布仍保留原名。')+check('confirm','确认修改当前教学班'),'保存班级',{...stamp(),op:'edit'}))
}
H.rgAdd=({raw=''})=>{
 show('添加或导入学生',sub('每行一人，依次填学号、姓名、行政班。可从表格粘贴，也可用逗号分隔。这里只使用虚构资料。')+
  B('填入 3 位示例学生','rgSample',{},'soft')+
  form('rgPreview',area('raw','虚构名单',raw,16000,true,6)+sub('同学号沿用已有档案，同名不同学号分别保留。入班后可查看本班已开放内容。'),'预览名单',stamp()))
}
H.rgSample=()=>{K.$('dialog [name=raw]').value='S24011，顾言，影视 2401\nS24012，唐禾，影视 2401\nS24013，顾言，影视 2402'}
H.rgPreview=p=>{
 if(K.view.revision!==p.revision||K.view.classId!==p.scope)return K.fail('名单已有变化，请重新打开。')
 const list=R.preview(directory(),p.raw),newCount=list.filter(x=>x.status!=='已在班').length
 show('核对导入名单',para('将加入 '+newCount+' 人 · 跳过 '+(list.length-newCount)+' 人')+
  list.map(x=>row(x.name+' · '+x.number,[x.cohort,x.namesake?'同名不同学号，请核对':''].filter(Boolean).join(' · '),tag(x.status))).join('')+
  actions(B('返回编辑','rgAdd',{raw:p.raw},'soft')+(newCount?B('确认加入本班','rgSave',{...p,op:'import',confirm:true},'primary'):'')))
}
H.rgSave=async({op,revision,...data})=>{
 if(revision!==K.view.revision||data.scope!==K.view.classId)return K.fail('数据已变更，请重新核对。')
 if(!data.confirm)return K.fail('请勾选确认变更。')
 const result=await K.send('registry.'+op,data,'','已更新本班记录')
 if(result?.enrolled!=null)K.note('加入 '+result.enrolled+' 人 · 新建 '+result.created+' 份档案')
}
H.rgAdmit=({id})=>{
 const x=get(id)
 show('核对入班身份',para(x.name+' · '+x.number)+sub('加入后可以看到本班已开放的学习材料。')+
  B('确认入班',K.user==='teacher'?'admit':'enrollAdmin',{id},'primary'))
}
H.rgOne=({id})=>{
 const v=K.view,x=get(id),r=v.registry,edit=r.mode==='edit'
 const prior=x.history.filter(h=>h.ended).at(-1),current=x.history.find(h=>h.id===x.attempt)
 const history=x.history.slice().reverse().map(h=>row(h.kind+' · '+h.id,h.route.map(y=>y.name+(y.end?'（已转出或结束）':'')).join(' → ')+(h.credit?' · '+h.credit:''),tag(h.ended?'已结束':'修读中'))).join('')
 const destinations=r.classes.filter(k=>k.id!==v.classId&&k.mode==='edit').map(k=>[k.id,k.name+' · '+k.term])
 const change=edit&&x.member?form('rgSave',
  select('kind','修读变动',[['转班','转班 · 沿用修读'],['重修','重修 · 新建记录'],['结束修读','结束修读 · 不加入新班']],'转班')+
  select('destination','目标班级',[['','请选择，结束修读可留空'],...destinations])+
  area('reason','变动依据','',180,true,2)+sub('转出后原班学习内容关闭，历史作品保留。重修请选未修读过的班级，成绩不自动继承。')+
  check('confirm','确认该生退出当前班级'),'确认修读变动',{...stamp(),id,op:'transition'}):''
 const retake=!x.member&&!x.past&&prior&&v.user==='teacher'?form('rgSave',area('reason','重修依据','',180,true,2)+check('confirm','另建修读，不继承原成绩'),'办理重修',{...stamp(),id,previous:prior.id,op:'retake'}):''
 const credit=current?.kind==='重修'&&edit?form('rgSave',select('decision','抵免意见',['待复核','不抵免','准予抵免'].map(y=>[y,y]),current.credit)+
  area('reason','认定范围与依据','',180,true,2)+check('confirm','仅记录意见，不改原成绩'),'保存意见',{...stamp(),id,op:'credit'}):''
 const test=v.user==='teacher'&&x.member&&!K.invited?actions(link('以此学生试答',K.routeURL(x.id,'inquiry'))+B('打开学情分析','qixOpen',{},'soft')):''
 show(x.name+' · '+x.number,sub(x.cohort||'未标注行政班')+test+'<h3>本课修读</h3>'+(history||sub(x.member?'当前班级在读':'暂无修读记录'))+credit+change+retake)
}
H.rgGroups=()=>{
 const v=K.view,d=directory().filter(x=>x.member)
 const lines=d.map((x,i)=>i%2===0?[x.number,d[i+1]?.number].filter(Boolean).join(' '):'').filter(Boolean)
 const previous=v.registry.groupPlans.map(t=>row(t.name,t.groups.map(g=>g.members.map(who).join('、')).join(' / '),v.room?.active?
   B('本场发邀请','rgInvite',{id:t.id},'soft'):tag(t.groups.length+' 组'))).join('')
 show('本班分组方案',sub('一个任务可选一套方案。在当前课堂发邀请，学生去“小组”接受后才计入。已有作品不改组。')+
  previous+(d.length?form('rgSave',input('name','方案名称','','text',42)+area('groups','每行一组，组内用空格分开学号',lines.join('\n'),14000,true,5)+
  sub(d.map(p=>p.name+' '+p.number).join(' · '))+check('confirm','本方案中每人仅安排一次'),'保存新方案',{...stamp(),op:'groups'}):sub('请先添加学生。')))
}
H.rgInvite=({id})=>show('核对分组范围',para('仅对本班当前课堂发出分组邀请。首位接受者担任组长。')+
 B('确认发出','rgSave',{...stamp(),op:'useGroups',plan:id,confirm:true},'primary'))
K.roster={tools}
})(globalThis.Kickoff,globalThis.ClassRegistrar)
