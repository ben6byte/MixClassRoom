'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const prefKey='mixclass.home.layout.v1'
const blocks={
 metrics:'教学数据',steps:'本次进度',tools:'教学工具',tasks:'待处理事项',recent:'最近的课次',inbox:'收件箱'
}
const defaults=['tools','metrics','steps','tasks']
const preferences=()=>{
 try{const saved=JSON.parse(localStorage.getItem(prefKey));if(saved?.length&&saved.every(q=>Object.hasOwn(blocks,q)))return saved}catch{}
 return [...defaults]
}
K.toolsHome=(v,metrics,steps,tools)=>{
 const r=v.room
 const pending=v.klass?.requests.length||0
 const issues=r?.questions.filter(q=>!q.done).length||0
 const posted=v.posts.filter(a=>a.status==='pending').length
 const reviews=Object.values(r?.work||{}).filter(w=>w.verification&&!w.assessment).length
 const work=Object.values(r?.work||{}).filter(w=>w.versions.length&&!w.versions.at(-1).feedback).length
 const rows=[
  [pending,'入班申请','classes'],[issues,'学生求助','live'],[reviews,'待确认能力','grade'],[work,'待批个人作品','grade'],[posted,'共建投稿待审','share']
 ].filter(x=>x[0])
 const tasks=card('待处理事项',rows.map(([n,title,p])=>row(title,n+' 项',go('查看',p,'text','arrow'))).join('')||'<div class="tn-empty-tasks">'+ic('check2')+sub('当前没有待处理的申请或作业。')+'</div>')
 const recent=card('最近的课次',v.releases.filter(q=>q.classId===v.classId).slice(-4).reverse().map(q=>row(q.body.lesson,day(q.time)+' · V'+q.n,btn('查看版本','snapshot',{id:q.id},'text'))).join('')||sub('本班尚未发布课次。'))
 const inbox=card('待整理资源',v.resources.filter(q=>q.status==='inbox').slice(-4).reverse().map(a=>row(a.title,a.source,btn('整理','organize',{id:a.id},'soft'))).join('')||sub('当前没有待整理的资源。'),go('资料库','materials','text'))
 const items={metrics,steps,tools,tasks,recent,inbox}
 return '<div class="homeBlocks">'+preferences().map(key=>'<div class="home-'+key+'">'+items[key]+'</div>').join('')+'</div>'
}
let choosing=[]
function setup(){
 show('自定义教学工作台',sub('选择本机首页显示的内容与顺序。课程和底部入口不会变化。')+choosing.map((key,i)=>row(blocks[key],'',
 (i>0?btn('上移','adjustHome',{i,dir:-1},'text'):'')+
 (i+1<choosing.length?btn('下移','adjustHome',{i,dir:1},'text'):'')+
 btn('隐藏','adjustHome',{i,dir:0},'text danger'))).join('')+
 Object.keys(blocks).filter(key=>!choosing.includes(key)).map(key=>row(blocks[key],'',btn('添加','adjustHome',{key},'soft','plus'))).join('')+
 '<div class="actions sticky">'+btn('恢复默认','homeDefault')+btn('保存布局','homeSave',{},'primary')+'</div>')
}
handlers.customHome=()=>{choosing=preferences();setup()}
handlers.adjustHome=({i,dir,key})=>{
 if(key)choosing.push(key)
 else if(dir===0)choosing.splice(i,1)
 else{const [q]=choosing.splice(i,1);choosing.splice(i+dir,0,q)}
 setup()
}
handlers.homeDefault=()=>{choosing=[...defaults];setup()}
handlers.homeSave=()=>{if(!choosing.length)return fail('至少保留一块首页内容');localStorage.setItem(prefKey,JSON.stringify(choosing));return jump('home',true)}
const lessonTemplates={
 '项目任务式':['接收委托','分析案例','分工制作','展示互评','独立验证','迭代修订'],
 '能力导向':['明确能力','前测诊断','方法示范','分级训练','独立迁移','评价反馈'],
 '案例式':['导入情境','独立观察','对照讨论','归纳方法','新例应用','复盘改进'],
 '章节式':['课前回顾','概念讲解','例题演示','课堂练习','独立验证','归纳总结']
}
handlers.fusion=()=>{
 const v=K.view,d=v.draft,assets=v.resources.filter(a=>a.status==='ready'&&M.active(a,new Date().toISOString()))
 if(K.page==='prep'&&K.edits.before('publish',{}))return fail('请先保存本课修改，再开始融合备课。')
 if(!discard())return
 show('融合备课',tag('本机规则 · 不外发资料')+form('planFusion',
 check('goal','课程目标',true)+check('standard','课程标准各节',true)+check('modules','教学模块',true)+check('lesson','当前课次任务',true)+
 check('flow','保留当前教学流程',!!d.lessonFlow||!!v.unitOrigin)+check('reviews','最近一条课后复盘')+
 select('mode','教学组织方式',Object.keys(lessonTemplates),M.moduleOf(d)?.mode||M.modulesOf(d)[0]?.mode)+
 input('need','本次重点（可选）','','text',120,false)+
 '<details><summary>已入库资料 · '+assets.length+' 份</summary>'+assets.map(q=>check('r_'+q.id,q.title,d.resourceIds.includes(q.id))).join('')+'</details>'+
 sub('按已选来源生成结构化建议。资料正文、复盘和私密信息不会直接写入学生任务。可只查看，不采纳。'),'生成备课建议'))
}
handlers.planFusion=p=>{
 const v=K.view,d=v.draft
 const materials=v.resources.filter(q=>p['r_'+q.id]&&M.active(q,new Date().toISOString()))
 const names=materials.map(q=>q.title),goal=p.goal&&d.goal?d.goal:'本次课的目标'
 const module=p.modules?(M.moduleOf(d)?.title||M.modulesOf(d).map(q=>q.title).join('、')):''
 const review=p.reviews?v.reviews.at(-1)?.note:''
 const base=p.lesson?d.task:''
 const suggestions={
  task:[base, p.need?'重点关注「'+p.need+'」。':'',module?'联系「'+module+'」完成一次独立实践。':'',materials.length?'结合教师已授权的参考材料，标记证据并说明选取理由。':'', '对照「'+goal+'」检查作品，写下一个可改进的细节。'].filter(Boolean).join('\n'),
  prompt:'先独立观察，再用一个具体证据说明'+(p.need||'你的判断')+'。',
  flow:(p.flow?d.flow:lessonTemplates[p.mode]).join('\n'),
  memo:[d.memo,p.standard?'标准核对 · '+d.standard.map(q=>q.label).join('、'):'',names.length?'备课参考 · '+names.join('、'):'',review?'复盘提醒 · '+review:''].filter(Boolean).join('\n')
 }
 show('逐项核对建议',sub('确认后仅写入当前草稿。原稿可在课次历史中找回。')+form('adoptFusion',
 Object.entries({task:'实践任务',prompt:'观察问题',flow:'教学流程',memo:'教师私密备注'}).map(([k,t])=>check('pick_'+k,'采用'+t,k==='task')+area(k,t,suggestions[k],k==='flow'?(d.lessonFlow?5200:440):1600,false,k==='task'?5:3)).join(''),
 '确认写入草稿')+btn('暂不处理','close',{},'text'))
}
handlers.adoptFusion=p=>{
 const selected={}
 for(const key of ['task','prompt','flow','memo'])if(p['pick_'+key]&&(key!=='flow'||p.flow!==K.view.draft.flow.join('\n')))selected[key]=p[key]
 if(!Object.keys(selected).length)return fail('请勾选需要采纳的项目，或暂不处理。')
 return send('draft',selected,'prep')
}
})(globalThis.Kickoff)
