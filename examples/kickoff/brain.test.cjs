'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const B=require('./brain-store')
const M=require('./model')
require('./workflow')
const clock='2026-12-25T08:00:00.000Z'
function user(id,course='c1',runId){
 return {user:id,shared:runId!==undefined,view:{user:id,course},ctx:{course,runId},
  teacher:()=>id==='teacher',student:()=>M.students.includes(id)}
}
const draft=(p,file)=>B.make(p,file,clock,'local-1')
test('分享口令分离链接与说明，视频号按主机、路径和编号识别',()=>{
 const id='New_Id-7',url='https://weixin.qq.com/sph/'+id
 const q=draft({text:url+'\n下载并记录到知识库'})
 assert.deepEqual([q.url,q.text,q.kind,q.format,q.title],[url,'下载并记录到知识库','link','视频','微信视频号 · '+id])
 assert.equal(B.channelId('https://channels.weixin.qq.com/finder-preview/pages/sph?id='+id),id)
 for(const invalid of ['https://notweixin.qq.com/sph/'+id,url+'/next','https://weixin.qq.com.evil.example/sph/'+id,
  'https://channels.weixin.qq.com/finder-preview/pages/sph?id=a&id=b','https://example.org/?url='+url,'https://abc@weixin.qq.com/sph/'+id])
  assert.equal(B.channelId(invalid),'')
 assert.equal(draft({text:'参考片（'+url+'），请归档。'}).url,url)
 assert.equal(draft({text:'分享 https://movie.example.org/Clip.MP4?part=2。'}).format,'视频')
 assert.throws(()=>draft({text:'请收 '+url+'?token=private'}),/授权参数/)
 assert.throws(()=>draft({text:url+'\nhttps://example.org/v.mp4'}),/多条链接/)
 assert.equal(draft({text:url+'\n'+url}).url,url)
 const old={kind:'note',title:url,text:url+'\n下载',id:'old',tags:['待处理']}
 assert.deepEqual([B.fromNote(old).url,B.fromNote(old).id,B.fromNote(old).text],[url,old.id,'下载'])
 assert.equal(old.kind,'note')
 const attached=draft({text:url},{name:'自有短片.mov',size:320})
 assert.equal(attached.kind,'file')
 assert.equal(attached.url,'')
})
test('WorkBuddy 清单要求平台、分享编号、来源和纯文件名一致',()=>{
 const url='https://weixin.qq.com/sph/Sample_U',video_file='视频_标题_作者.mp4'
 const meta={platform:'微信视频号',sph_id:'Sample_U',share_url:url,video_file}
 assert.equal(B.workBuddyFile(meta,url),video_file)
 for(const bad of [{platform:'其他'},{sph_id:'Sample_u'},{share_url:url+'x'},{video_file:''},{video_file:'../'+video_file},
  {video_file:'视频_..\\other.mp4'},{video_file:'视频_照片.jpg'},{video_file:'/tmp/a.mp4'}])
  assert.throws(()=>B.workBuddyFile({...meta,...bad},url))
})

test('弥帧大脑 | 按试用身份隔离，换课不换库，联测轮次独立，旧教师录音保留',()=>{
 const t=B.scope(user('teacher')),a=B.scope(user('li')),b=B.scope(user('lin'))
 assert.equal(B.recordingName(t),'mix.local.recordings')
 assert.equal(B.scope(user('li','c2')),a)
 assert.equal(B.scope(user('teacher','c9')),t)
 const spaces=[a,b,t,B.scope(user('guest')),B.scope(user('teacher','c1','A')),B.scope(user('li','c1','A')),B.scope(user('li','c1','B'))]
 assert.equal(new Set(spaces.map(B.recordingName)).size,spaces.length)
 assert.throws(()=>B.scope(user('screen')),/教师或学生/)
 assert.throws(()=>B.scope(user('admin')),/教师或学生/)
 assert.throws(()=>B.scope(user('li','c1','')),/联测/)
 assert.throws(()=>B.scope({...user('li'),view:{user:'lin'}}),/身份/)
 assert.throws(()=>B.open(''),/身份/)
})
test('弥帧大脑 | 笔记首行作标题，单独的公开链接按网页保存，原件记录只带文件元数据',()=>{
 const note=draft({text:'  分镜节奏\n检查情绪转折 '})
 assert.deepEqual([note.title,note.kind,note.text,note.rev,note.sorted],['分镜节奏','note','分镜节奏\n检查情绪转折',1,false])
 assert.equal(draft({text:'https://EXAMPLE.ORG/film'}).url,'https://example.org/film')
 const link=draft({url:'https://example.org/film',text:'对白'})
 assert.deepEqual([link.format,link.kind,link.title],['网页','link','对白'])
 const pic=draft({text:'构图',url:link.url},{name:'分镜.PNG',size:1000,data:'原始字节'})
 assert.deepEqual([pic.title,pic.kind,pic.format,pic.size],['分镜.PNG','image','图片',1000])
 assert.ok(!JSON.stringify(pic).includes('原始字节'))
 assert.throws(()=>draft({text:'\n   '}),/填写内容/)
 assert.throws(()=>draft({text:'字'.repeat(3501)}),/3500/)
})
test('弥帧大脑 | 避免将身份参数作为网页地址保存，认领的来源同样校验',()=>{
 for(const url of ['javascript:alert(1)','data:text/html,hi','file:///private/notes','http://example.com','https://127.0.0.1/',
  'https://example.com/?sig=a','https://example.com/?access_token=a','https://user:pw@example.com','https://example.com/#token=a',
  'https://example.com/?%61uth=value','https://example.org/'+'1'.repeat(295)]){
  assert.throws(()=>draft({url}))
  assert.throws(()=>B.organize(draft({url:'https://example.com'}),{title:'示例',url}))
 }
 assert.throws(()=>draft({text:'https://example.com/?ticket=abc'}),/授权参数/)
})
test('弥帧大脑 | 文件类型、空件和单件体积限制一致',()=>{
 for(const [name,format] of [['讲义.PDF','PDF'],['作品.MOV','视频'],['收音.m4a','音频'],['课件.pptx','PPT'],['课堂笔记.docx','Word'],['成绩表.csv','表格'],['构图.heic','图片']])
  assert.equal(B.classify({name,size:B.maxFile}).format,format)
 for(const name of ['pdf','a.html','错.png.js','a.svg','a.exe','b.'])assert.throws(()=>B.classify({name,size:1}))
 for(const size of [0,-1,B.maxFile+1])assert.throws(()=>B.classify({name:'示例.pdf',size}))
})
test('弥帧大脑 | 整理保留原件及采集时间，个人标签去重，筛选和录音别名检索',()=>{
 const original=draft({text:'构图'}, {name:'样张.jpg',size:20})
 const q=B.organize(original,{title:'轴线',text:'双人对话',tags:'练习，剪辑 练习、AI'},'2026-12-26T08:00:00.000Z')
 assert.deepEqual(q.tags,['练习','剪辑','AI'])
 assert.deepEqual([q.at,q.fileName,q.id,q.rev],[clock,original.fileName,original.id,2])
 assert.equal(original.sorted,false)
 assert.ok(B.matches(q,{filter:'done',term:'ai',kind:'image'}))
 assert.ok(B.matches(q,{term:'样张'}))
 assert.ok(!B.matches(q,{filter:'todo'}))
 assert.ok(!B.matches(q,{kind:'note'}))
 const recording={...q,kind:'recording'}
 assert.ok(B.matches(recording,{term:'录音排页'}))
 assert.ok(B.matches(recording,{term:'录音拍页'}))
 assert.throws(()=>B.organize(recording,{title:'声'.repeat(71)}),/70/)
 assert.throws(()=>B.organize(draft({text:'一条笔记'}),{title:'只有标题'}),/笔记/)
})
const reviewed={user:'teacher',course:'c1',title:'分镜练习',text:'公开的课堂摘录',source:'弥帧大脑 · 本机图片',format:'图片',purpose:'知识讲解',
 tags:['本地标签'],fileName:'私人照片.jpg',audio:'录音原件',file:'图片内容',url:'个人链接',scope:'course',status:'ready',nodeIds:['未选择的图谱节点']}
test('弥帧大脑 | 只提交预览字段，草稿与发布记录不变，教师确认前不对学生展示',()=>{
 const next=B.handoff(user('teacher'),reviewed)
 assert.equal(next.action,'kbCollect');assert.equal(next.to,'materials')
 assert.deepEqual(next.data,{title:reviewed.title,content:reviewed.text,source:reviewed.source,format:'图片',purpose:'知识讲解',nodeIds:[]})
 const input=M.init({vocational:true,explore:true})
 const {state,result}=M.update(input,'teacher',next.action,next.data,{course:'c1',classId:'k1'},clock)
 const r=M.stateFor(state,'teacher','c1','k1').resources.find(q=>q.id===result.id)
 assert.deepEqual([r.status,r.scope,r.tags],['inbox','private',[]])
 for(const key of ['draft','releases','rooms'])assert.deepEqual(state.courses[0][key],input.courses[0][key])
 for(const actor of ['li','lin','admin','screen'])assert.ok(!JSON.stringify(M.stateFor(state,actor,'c1','k1')).includes(reviewed.text))
 assert.throws(()=>M.update(input,'li',next.action,next.data,{course:'c1',classId:'k1'},clock))
})
test('弥帧大脑 | 学生只另存个人笔记，不投稿，未加入示例班级也可保留个人记录',()=>{
 for(const id of M.students){
  const next=B.handoff(user(id),{...reviewed,user:id})
  assert.deepEqual(next,{action:'savePrivate',data:{title:reviewed.title,text:reviewed.text},to:'library'})
  const input=M.init({vocational:true})
  const {state}=M.update(input,id,next.action,next.data,{course:'c1',classId:'k1'},clock)
  assert.deepEqual(state.contributions,input.contributions)
  assert.deepEqual(state.courses,input.courses)
  assert.equal(M.stateFor(state,id,'c1','k1').personal.notes.at(-1).text,reviewed.text)
  for(const other of Object.keys(M.actors).filter(i=>i!==id))
   assert.ok(!JSON.stringify(M.stateFor(state,other,'c1','k1')).includes(reviewed.text))
 }
})
test('弥帧大脑 | 身份、课程或字段不匹配时阻止转存，长笔记由本人缩短',()=>{
 for(const change of [{course:'c2'},{user:'li'},{source:'https://example.org/?token=abc'},{purpose:'空'},{format:'不明'},{text:' '}])
  assert.throws(()=>B.handoff(user('teacher'),{...reviewed,...change}))
 assert.throws(()=>B.handoff(user('li'),{...reviewed,user:'li',text:'长'.repeat(2401)}),/2400/)
})
