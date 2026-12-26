'use strict'
// Private device workspace. Metadata and local file bodies share one atomic
// transaction. The storage key deliberately has no class, lesson or course.
;(function(root,L){
const kinds={note:'随手记',link:'网页',image:'图片',file:'文件',recording:'录音拍页'}
const fileTypes={png:'图片',jpg:'图片',jpeg:'图片',webp:'图片',gif:'图片',heic:'图片',
 pdf:'PDF',doc:'Word',docx:'Word',ppt:'PPT',pptx:'PPT',xls:'表格',xlsx:'表格',csv:'表格',md:'文本',txt:'文本',
 mp3:'音频',m4a:'音频',wav:'音频',aac:'音频',ogg:'音频',flac:'音频',mp4:'视频',mov:'视频',webm:'视频',m4v:'视频'}
const maxFile=100*1024*1024
function scope(k){
 if(!k.teacher()&&!k.student())throw Error('请用教师或学生身份进入。')
 if(!k.user||k.user!==k.view?.user)throw Error('当前身份已更改，请重新打开。')
 if(k.shared&&!k.ctx?.runId)throw Error('尚未确认联测空间，请重新连接。')
 const realm=k.shared?'shared:'+k.ctx.runId:'device'
 return JSON.stringify([realm,k.user])
}
function recordingName(owner){
 // The original on-device recorder was available to the teacher only.
 return owner===JSON.stringify(['device','teacher'])?'mix.local.recordings':'mix.local.recordings.'+owner
}
function classify(file){
 if(!file||!file.name||!Number.isSafeInteger(file.size)||file.size<=0)throw Error('请选择有内容的文件。')
 if(file.size>maxFile)throw Error('单个文件不能超过 100 MB。')
 const ext=file.name.split('.').at(-1).toLowerCase()
 if(!file.name.includes('.')||!Object.hasOwn(fileTypes,ext))throw Error('请选择支持的图片、文档、声音或视频。')
 const format=fileTypes[ext]
 return {kind:format==='图片'?'image':'file',format,fileName:file.name,size:file.size}
}
function urlOf(raw){
 raw=String(raw||'').trim()
 if(!raw)return ''
 const value=L.safeURL(raw)
 if(!value||value.length>290)throw Error('请填写不超过 290 字的公开 HTTPS 链接。')
 const u=new URL(value)
 if([...u.searchParams.keys()].some(k=>/^(?:access[_-]?token|token|auth|session|key|signature|sig|code|password|secret|ticket|x-amz-signature)$/i.test(k))||/token=|password=/i.test(u.hash))
  throw Error('链接包含登录或授权参数，请使用可公开访问的原文地址。')
 return value
}
// The same recognizer runs at paste time, at intake and for old private jobs.
// Match an actual host and share ID. Never infer identity from a title or a filename.
function channelId(url){
 try{
  const u=new URL(url)
  if(u.protocol!=='https:'||u.username||u.password||u.port)return ''
  if(u.hostname==='weixin.qq.com')return u.pathname.match(/^\/sph\/([\w-]{1,160})\/?$/)?.[1]||''
  if(u.hostname==='channels.weixin.qq.com'&&/^\/finder-preview\/pages\/sph\/?$/.test(u.pathname)){
   const ids=u.searchParams.getAll('id')
   if(ids.length===1&&/^[\w-]{1,160}$/.test(ids[0]))return ids[0]
  }
 }catch{}
 return ''
}
function videoURL(url){
 try{return !!channelId(url)||/\.(?:mp4|m4v|webm|mov)$/i.test(new URL(url).pathname)}catch{return false}
}
function splitLink(input){
 const text=String(input||'').trim()
 const tokens=text.match(/https?:\/\/[^\s<>"'“”‘’【】（）《》，。；！？、]+/ig)||[]
 if(!tokens.length)return {url:'',text}
 const links=tokens.map(x=>x.replace(/^(https:\/\/weixin\.qq\.com\/sph\/[\w-]+)[\u3400-\u9fff].*$/i,'$1').replace(/[.,;!、）]+$/g,'').replace(/\)+$/g,s=>(x.match(/\(/g)||[]).length?s:''))
 const values=[...new Set(links.map(urlOf))]
 if(values.length>1)throw Error('发现多条链接，请每次收进一条，或在「链接」中指定要处理的网址。')
 let note=text
 for(const token of links)note=note.replace(token,'')
 return {url:values[0],text:note.replace(/^\s*[，。；：、-]\s*/gmu,'').replace(/[（【] *[）】]/gu,'').trim()}
}
function fromNote(q){
 if(q.kind!=='note'||q.url||q.sample)return q
 try{
  const {url,text}=splitLink(q.text)
  if(videoURL(url))return {...q,kind:'link',url,text,format:'视频',title:q.title===url&&channelId(url)?'微信视频号 · '+channelId(url):q.title}
 }catch{}
 return q
}
function workBuddyFile(data,url){
 const id=channelId(url)
 if(!id||data?.platform!=='微信视频号'||data.sph_id!==id||channelId(data.share_url)!==id)
  throw Error('案例与本条视频号链接不匹配，请核对原始数据和原片。')
 const file=data.video_file
 if(typeof file!=='string'||!file||file.length>255||/[/\\:\u0000-\u001f]/.test(file)||!/^视频_.+\.mp4$/i.test(file))
  throw Error('此案例还没有完成 MP4 下载，只有文案或封面不能提取视频知识。')
 return file
}
function clean(x,n){
 const value=String(x||'').trim()
 if(value.length>n)throw Error('内容超出 '+n+' 字，请缩短后再保存。')
 return value
}
function newId(){
 // LAN previews may lack randomUUID. IDs are local IndexedDB keys.
 return crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
}
function make(input,file,at=new Date().toISOString(),id=newId()){
 let text=clean(input.text,3500),url=input.url
 if(!file&&!url)({url,text}=splitLink(text))
 url=urlOf(url)
 if(!file&&!text&&!url)throw Error('请填写内容或粘贴公开网页链接。')
 const info=file?classify(file):{kind:url?'link':'note',format:videoURL(url)?'视频':url?'网页':'文本'}
 const title=clean(input.title,90)||String(info.fileName||(channelId(url)&&'微信视频号 · '+channelId(url))||(videoURL(url)&&new URL(url).pathname.split('/').pop())||text.split('\n')[0]||(url&&new URL(url).hostname)).slice(0,64)
 return {id,...info,title,text,url,at,updated:at,rev:1,sorted:false,tags:[],...(['video','article','photo'].includes(input.sample)?{sample:input.sample}:{})}
}
function organize(item,p,at=new Date().toISOString()){
 const title=clean(p.title,item.kind==='recording'?70:90),text=clean(p.text,3500)
 if(!title||(!text&&item.kind==='note'))throw Error('请填写标题和笔记内容。')
 const tags=[...new Set(clean(p.tags,160).split(/[,，、\s]+/).filter(Boolean))]
 const url=item.url?urlOf(p.url):''
 if(item.url&&!url)throw Error('请保留网页地址。')
 return {...item,title,text,url,tags,...(item.kind==='link'?{format:videoURL(url)?'视频':'网页'}:{}),sorted:true,updated:at,rev:item.rev+1}
}
function matches(q,{kind='',filter='',term=''}={}){
 return (!kind||kind===q.kind)&&(!filter||(filter==='done')===q.sorted)&&
  [q.title,q.text,q.url,q.fileName,q.format,kinds[q.kind],q.kind==='recording'?'录音排页':'',...q.tags].join(' ').toLowerCase().includes(term.trim().toLowerCase())
}
// Only the fields shown in the confirmation may enter the existing lesson APIs.
function handoff(k,p){
 scope(k)
 if(p.user!==k.user||p.course!==k.view.course)throw Error('请重新核对身份和课程。')
 const title=clean(p.title,90),text=clean(p.text,k.teacher()?3500:2400)
 if(!title||!text)throw Error('请填写标题和文字内容。')
 if(k.student())return {action:'savePrivate',data:{title,text},to:'library'}
 const source=clean(p.source,290)
 if(!source||!L.formats.includes(p.format)||!L.purposes.includes(p.purpose))throw Error('请核对来源和分类。')
 if(/^(?:\w+:|\/\/)/.test(source))urlOf(source)
 return {action:'kbCollect',data:{title,source,content:text,format:p.format,purpose:p.purpose,nodeIds:[]},to:'materials'}
}
const stale='另一窗口已更新或删除该条目，请刷新列表后再试。'
function transact(owner,mode,run){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('mix.brain.v1.'+owner,1)
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('cards',{keyPath:'id'})
   request.result.createObjectStore('files')
  }
  request.onerror=()=>reject(request.error)
  request.onsuccess=()=>{
   const db=request.result
   let value,reason
   const tx=db.transaction(['cards','files'],mode)
   tx.oncomplete=()=>{db.close();resolve(value)}
   tx.onabort=()=>{db.close();reject(reason||tx.error||Error('无法保存，请检查本机存储空间。'))}
   const fail=err=>{reason=err;tx.abort()}
   try{run(tx.objectStore('cards'),tx.objectStore('files'),v=>{value=v},fail)}catch(e){fail(e)}
  }
 })
}
function open(owner){
 if(!owner)throw Error('请先选择身份。')
 const read=fn=>transact(owner,'readonly',fn),write=fn=>transact(owner,'readwrite',fn)
 function change(item,next){
  return write((cards,files,done,fail)=>{
   const find=cards.get(item.id)
   find.onsuccess=()=>{
    if(!find.result||find.result.rev!==item.rev)return fail(Error(stale))
    if(!next){cards.delete(item.id);files.delete(item.id);return}
    if(next.id!==item.id||next.rev!==item.rev+1)return fail(Error(stale))
    cards.put(next);done(next)
   }
  })
 }
 return {
  async add(input,file){
   const item=make(input,file)
   return write((cards,files,done)=>{cards.add(item);if(file)files.add(file,item.id);done(item)})
  },
  list:()=>read((cards,files,done)=>{const req=cards.getAll();req.onsuccess=()=>done(req.result.sort((a,b)=>b.updated.localeCompare(a.updated)))}),
  get:id=>read((cards,files,done)=>{const req=cards.get(id);req.onsuccess=()=>done(req.result)}),
  file:id=>read((cards,files,done)=>{const req=files.get(id);req.onsuccess=()=>done(req.result)}),
  update:(item,p)=>change(item,organize(item,p)),
  remove:item=>change(item,null)
 }
}
const api={kinds,fileTypes,maxFile,scope,recordingName,make,organize,matches,open,urlOf,classify,handoff,splitLink,fromNote,channelId,videoURL,workBuddyFile}
if(typeof module==='object'&&module.exports)module.exports=api
else root.MixBrainStore=api
})(globalThis,typeof module==='object'&&module.exports?require('./library-core.js'):globalThis.CourseLibrary)
