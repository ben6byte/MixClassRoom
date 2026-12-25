'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const M=require('./model');require('./workflow')
const L=require('./library-core'),A=require('./atlas')
const at='2026-12-25T08:00:00.000Z',after='2026-12-25T16:00:00.000Z'
function setup(){
 let state=M.init({vocational:true,explore:true})
 const act=(action,p={},as='teacher',k='k1',time=at)=>{
  const next=M.update(state,as,action,structuredClone(p),{course:'c1',classId:k,roomId:''},time)
  state=next.state;return next.result
 }
 const view=(as='teacher',k='k1',time=at,c='c1')=>structuredClone(M.stateFor(state,as,c,k,'',time))
 return {act,view,form:()=>act('startInquiry',{classId:'k1',confirm:true}).id}
}
const answer=(id,more={})=>({id,rev:0,stage:'5',piece:'学习游戏',name:'轴线侦探',purpose:'学习判断方向，设计关卡',demo:'错题提示后换场景复测',change:'随机出题，复测排除背题',help:'自行实现，AI 提示报错',
  ...Object.fromEntries(L.habits.map((_,i)=>['h'+i,L.frequency[i%5]])),timeSlot:'晚上',duration:'15–30 分钟',firstHelp:'先自己尝试',often0:true,often3:true,prefer7:true,...more})
const check=id=>({id,user:'li',rev:1,level:'5',run:true,explain:true,iterate:true,why:'已核对独立修改与运行反馈'})
const share={site:'pexels',confirm:true,classId:'k1',message:'找出画面里的方向线索'}
const resource={title:'联系任务单',format:'PDF',purpose:'实践任务',content:'标注两个机位',source:'https://www.pexels.com/photo/test.pdf',site:'pexels',isLink:true,nodeIds:['knowledge1','quality1']}
test('知识库 | 仅独立预览加载示例，十图都通且课程图谱首次确认写入 V1',()=>{
 const {act,view}=setup(),v=view()
 const plain=M.init({vocational:true}).courses[0]
 assert.ok(!plain.resources.some(f=>f.sample))
 assert.equal(v.resources.filter(r=>r.sample).length,14)
 assert.equal(A.defs.length,10)
 for(const d of A.defs)assert.ok(L.query(v,{kind:d.kind}).list.length,d.kind)
 assert.equal(act('atlas',{graph:v.atlas}).atlasVersion,1)
 assert.equal(view().atlasLog[0].version,1)
 assert.equal(act('atlas',{graph:view().atlas}).atlasVersion,1)
 assert.equal(view().atlasLog.length,1)
 assert.equal(view().releases.length,0)
})
test('知识库 | 同专业中的岗位不能越过岗位链，资料可多路径定位且只有一份',()=>{
 const {view}=setup(),v=view(),select=q=>L.query(v,q).list
 const job=select({kind:'job',node:'job1'})
 assert.equal(job.length,6)
 assert.deepEqual(job.find(x=>x.f.id==='sample-0').path,['job1','occupation1','course1'])
 assert.ok(job.every(x=>!['sample-7','sample-9','sample-12'].includes(x.f.id)))
 const same=select({kind:'question',node:'question1',format:'视频'})
 assert.equal(same.length,1)
 assert.ok(job.map(x=>x.f).includes(same[0].f))
 assert.equal(select({kind:'skill',node:'skill1',format:'视频',purpose:'实践任务'}).length,0)
 assert.equal(select({kind:'knowledge',node:'knowledge1',format:'视频',purpose:'示范案例',text:'进门 方向'}).length,1)
})
test('知识库 | 按课程标准的模块编号找知识，改名不失联，移除后不落到别的模块',()=>{
 const v=setup().view(),opts={unit:'base-2'}
 assert.equal(L.query(v,opts).list.length,6)
 assert.equal(L.inUnit(v,v.atlas,'base-2')[0].id,'knowledge1')
 L.units(v).find(r=>r.id==='base-2').title='改名后的导演课'
 assert.equal(L.query(v,opts).list.length,6)
 v.atlasUse={units:[{id:'course1',unit:'base-3'}]}
 assert.equal(L.query(v,opts).list.length,0)
 assert.ok(L.query(v,{unit:'base-3'}).list.some(r=>r.f.id==='sample-0'))
 assert.equal(L.query(v,{unit:'unknown'}).list.length,0)
 assert.equal(L.query(v,{kind:'quality',unit:'base-2'}).list.length,4)
})
test('知识库 | 未确认的资料不进入图谱，引用与发布分离，撤权禁止新引用',()=>{
 const {act,view}=setup()
 const {id}=act('kbCollect',resource)
 assert.ok(!L.query(view(),{all:true}).list.some(x=>x.f.id===id))
 assert.throws(()=>act('link',{id}),/入库/)
 act('archive',{id})
 assert.equal(view().resources.find(x=>x.id===id).scope,'private')
 act('link',{id})
 assert.throws(()=>act('publish'),/授权/)
 act('archive',{id,scope:'class'})
 act('publish')
 act('kbAssign',{id,format:'网页',purpose:'拓展阅读',nodeIds:['quality1','quality1']})
 const v=view()
 assert.deepEqual(v.draft.resourceIds,[id])
 assert.equal(v.releases[0].resources.find(x=>x.id===id).format,'PDF')
 assert.deepEqual(v.resources.find(x=>x.id===id).nodeIds,['quality1'])
 act('revokeResource',{id})
 assert.ok(!L.query(view(),{all:true,readyOnly:true},at).list.find(x=>x.f.id===id))
 act('link',{id});assert.throws(()=>act('link',{id}),/授权/)
 assert.deepEqual(view().releases[0].body.resourceIds,[id])
})
test('知识库 | 阻止伪造节点、平台来源和未授权入库',()=>{
 const {act,view}=setup()
 for(const changes of [{nodeIds:['missing']},{source:'https://example.com/abc'},{source:'https://pexels.com.example.org/'},{source:'ftp://example.org'},{format:'任意'},{purpose:'未知'}]){
  assert.throws(()=>act('kbCollect',{...resource,...changes}))
 }
 assert.throws(()=>act('kbCollect',resource,'li'))
 assert.equal(view().resources.filter(x=>x.title===resource.title).length,0)
})
test('知识库 | 搜索组合、关键词编码、格式识别和外链限制',()=>{
 const sites=L.sites({}),search=(id,word,fmt)=>L.search(sites.find(s=>s.id===id),word,fmt),q='构图 #1 & A/B?'
 assert.equal(sites.length,11);assert.equal(new Set(sites.map(s=>s.group)).size,5)
 for(const s of sites){
  assert.ok(L.safeURL(L.home(s)))
  assert.ok(L.safeURL(search(s.id,q)),s.id)
  assert.ok(!search(s.id,'  '))
 }
 assert.equal(new URL(search('bili',q)).searchParams.get('keyword'),q)
 assert.match(search('pexels',q,'视频'),/search\/videos\//)
 const b=new URL(L.siteSearch([sites[0],sites[1],sites[0]],q)).searchParams.get('q')
 assert.ok(b.startsWith(q));assert.equal(b.match(/site:/g).length,2)
 for(const bad of ['http://example.com','javascript:alert(0)','//example.com','https://foo:pwd@example.com/','https://127.0.0.1/','https://localhost/','https://site.local/','https://example.com:8080','https://a\\b.com/'])assert.equal(L.safeURL(bad),'')
 for(const [file,kind] of [['a.pdf?download=1','PDF'],['a.MP4','视频'],['https://example.com/lesson','网页'],['课件.PPTX','PPT'],['表.xlsx','表格'],['原文','文本']])assert.equal(L.infer(file),kind)
})
test('网站 | 私人备课、网站关联、明确推荐和学生投影各自独立',()=>{
 const {act,view}=setup()
 const config={name:'自建站',url:'https://example.edu/',group:L.groups[0],formats:['视频','PDF'],tip:'不应展示的教师笔记'}
 assert.throws(()=>act('addWebsite',{...config,url:config.url+'path/'}))
 const {site}=act('addWebsite',config)
 assert.throws(()=>act('addWebsite',config))
 act('bindWebsite',{site,nodeIds:['knowledge1']})
 const {id}=act('citeWebsite',{site,content:'只供教师参考的备课说明'})
 assert.throws(()=>act('citeWebsite',{site,content:'多一份'}),/已经引用/)
 assert.throws(()=>act('publish'),/授权/)
 assert.equal(view('li').webSites.length,0)
 act('bindWebsite',{site,nodeIds:['knowledge3']})
 assert.deepEqual(view().resources.find(r=>r.id===id).nodeIds,['knowledge3'])
 act('kbAssign',{id,nodeIds:['knowledge2'],purpose:'示范案例',format:'网页'})
 assert.deepEqual(view().siteLinks[site],['knowledge2'])
 assert.throws(()=>act('openWebsite',{...share,site,confirm:false}))
 assert.throws(()=>act('openWebsite',{...share,site},'li'))
 act('openWebsite',{...share,site})
 const v=view('li')
 assert.deepEqual(v.webSites.map(x=>x.tip),[share.message])
 assert.doesNotMatch(JSON.stringify(v),/不应展示|只供教师参考/)
 for(const u of ['admin','guest','screen'])assert.ok(!view(u)?.webSites?.length)
 assert.equal(view().releases.length,0)
})
test('网站 | 截止日以北京时间计，跨班不可见，撤回后不再提供入口',()=>{
 const {act,view}=setup()
 const {classId}=act('class',{name:'2402 班',term:'秋季',hours:64})
 act('enrollAdmin',{id:'li'},'admin',classId)
 act('openWebsite',{...share,expiry:'2026-12-25'})
 assert.equal(view('li',classId).webSites.length,0)
 assert.equal(view('li','k1','2026-12-25T15:59:59.999Z').webSites.length,1)
 assert.equal(view('li','k1',after).webSites.length,0)
 act('openWebsite',{...share,message:'更新提示'})
 assert.deepEqual(view('li').webSites.map(s=>s.tip),['更新提示'])
 const id=view().siteShares.at(-1).id
 assert.throws(()=>act('closeWebsite',{id},'teacher',classId))
 act('closeWebsite',{id});assert.equal(view('li').webSites.length,0)
})
test('学情 | 发放快照与下次问卷互相独立，开课前可作答，不向外班或教务大屏展示',()=>{
 const {act,view,form}=setup(),questions=['编写分镜','解释机位','如何协作','说明授权']
 act('planInquiry',{title:'本班调研',questions})
 assert.throws(()=>act('startInquiry',{classId:'k1'}))
 const id=form()
 assert.throws(form,/回收/)
 act('planInquiry',{title:'更新草稿',questions:questions.map(x=>x+'？')})
 assert.deepEqual(view('lin').surveys[0].questions,questions)
 assert.equal(view('lin').surveys[0].title,'本班调研')
 const {classId}=act('class',{name:'2402',term:'春季',hours:'32'})
 act('enrollAdmin',{id:'li'},'admin',classId)
 assert.throws(()=>act('answerInquiry',answer(id),'li',classId))
 assert.throws(()=>act('answerInquiry',answer(id),'guest'))
 act('answerInquiry',answer(id),'li')
 assert.equal(view('li').surveys[0].own.rev,1)
 assert.equal(view('lin').surveys[0].own,null)
 assert.equal(view('li',classId).surveys.length,0)
 for(const who of ['lin','admin','screen','guest'])assert.doesNotMatch(JSON.stringify(view(who)),/轴线侦探/)
 assert.equal(view().releases.length,0)
 act('endInquiry',{id})
 assert.throws(()=>act('answerInquiry',answer(id,{rev:1}),'li'),/结束/)
 assert.notEqual(form(),id)
 assert.equal(view('li').surveys[1].title,'更新草稿')
})
test('学情 | 四类问题与课程目标版本一致，目标变更提示先核对',()=>{
 const {act,view,form}=setup()
 act('planInquiry',{title:'本次',questions:L.questions(view().draft)})
 act('draft',{goal:'课程新目标'})
 assert.throws(form,/修订/)
 assert.equal(view().surveys.length,0)
})
test('学情 | 学习习惯、常用与希望尝试分别保存，越界选项或缺组均被拒',()=>{
 const {act,view,form}=setup(),id=form()
 for(const change of [{stage:'6'},{h0:'80 天'},{firstHelp:'模型代答'},{prefer7:false},{often3:false,often0:false}]){
  assert.throws(()=>act('answerInquiry',answer(id,change),'li'))
 }
 act('answerInquiry',answer(id,{stage:'未知',piece:'暂无作品',name:''}),'li')
 const d=view('li').surveys[0].own
 assert.equal(d.h0,'暂时没有');assert.equal(d.h4,'暂不回答')
 assert.equal(d.stage,'未知');assert.equal(d.timeSlot,'晚上');assert.equal(d.duration,'15–30 分钟')
 assert.equal(d.often0,true);assert.equal(d.often7,false);assert.equal(d.prefer7,true)
 assert.equal(view().surveys[0].checks.li,undefined)
})
for(const piece of ['学习系统','学习游戏'])test('学情 | '+piece+'需要最高层三项核对，补交后自动转待核实，不能覆盖新答卷',()=>{
 const {act,view,form}=setup(),id=form(),before=view()
 act('answerInquiry',answer(id,{piece}),'li')
 for(const key of ['run','explain','iterate'])assert.throws(()=>act('checkInquiry',{...check(id),[key]:false}),/最高层/)
 assert.throws(()=>act('checkInquiry',check(id),'li'))
 act('checkInquiry',check(id))
 assert.equal(view().surveys[0].checks.li.level,'5')
 assert.doesNotMatch(JSON.stringify(view('lin')),/独立修改与运行反馈/)
 assert.throws(()=>act('answerInquiry',answer(id,{piece}),'li'),/更新/)
 act('answerInquiry',answer(id,{rev:1,piece,change:'第二轮改动'}),'li')
 const q=view().surveys[0]
 assert.equal(q.checks.li,undefined)
 assert.equal(q.history[0].check.level,'5')
 assert.throws(()=>act('checkInquiry',check(id)),/更新/)
 assert.deepEqual(before.draft,view().draft)
 assert.deepEqual(before.releases,view().releases)
})
test('学情 | 仅自报、作品类型不符或缺少改进记录均不足以确认第五档',()=>{
 for(const m of [{piece:'暂无作品'},{name:''},{purpose:''},{demo:''},{change:''},{piece:'其他学习作品'}]){
  const {act,view,form}=setup(),id=form()
  act('answerInquiry',answer(id,m),'li')
  assert.throws(()=>act('checkInquiry',check(id)),/作品名称/)
  act('checkInquiry',{...check(id),level:'待核实'})
  assert.equal(view().surveys[0].checks.li.level,'待核实')
 }
})
test('跨课 | 复制课程不带走个人网站、推荐、调研、复核或资源原件',()=>{
 const {act,view,form}=setup(),id=form()
 act('answerInquiry',answer(id),'li');act('openWebsite',share)
 act('addWebsite',{name:'示例站',url:'https://example.org',formats:['网页'],group:L.groups[0]})
 const {course}=act('create',{name:'新课程',copyFrom:'c1'})
 const next=view('teacher','',at,course)
 assert.equal(next.surveys.length+next.webSites.length+next.siteShares.length,0)
 assert.ok(!next.resources.some(x=>x.sample))
 assert.equal(next.atlas,null)
})

test('网站 | 沿当前岗位、课程能力找到网站，不串入其他岗位或越过学生推荐',()=>{
 const {act,view}=setup()
 const routes=L.siteRoutes(view(),'job1')
 assert.deepEqual([...routes.keys()].sort(),['bili','pexels','xpc'])
 assert.deepEqual(routes.get('pexels'),['job1','occupation1','course1','knowledge1'])
 assert.ok(!routes.has('pixabay'))
 assert.equal(L.siteRoutes(view(),'不存在').size,0)
 act('openWebsite',share)
 assert.equal(L.siteRoutes(view('li'),'job1').size,0)
 assert.equal(view('li').webSites.length,1)
})
