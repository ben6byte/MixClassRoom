'use strict'
;(function(K){
// Use the same perspective transform for exported pages and change detection.
// Exclude a small strip along the edges when comparing camera frames.
function warp(rgb,sw,sh,quad,w,h,out,inset=0){
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=quad.map(([x,y])=>[x*(sw-1),y*(sh-1)])
 const dx1=x1-x2,dy1=y1-y2,dx2=x3-x2,dy2=y3-y2
 const den=dx1*dy2-dx2*dy1
 if(Math.abs(den)<1)throw Error('请重新标记四角')
 const sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,g=(sx*dy2-sy*dx2)/den,j=(dx1*sy-dy1*sx)/den
 const a=x1-x0+g*x1,b=x3-x0+j*x3,d=y1-y0+g*y1,e=y3-y0+j*y3
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=inset+(1-2*inset)*x/(w-1),v=inset+(1-2*inset)*y/(h-1),denom=g*u+j*v+1
  const px=Math.round((a*u+b*v+x0)/denom),py=Math.round((d*u+e*v+y0)/denom)
  const i=4*(sw*py+px),o=4*(w*y+x)
  out[o]=rgb[i];out[o+1]=rgb[i+1];out[o+2]=rgb[i+2];out[o+3]=255
 }
 return out
}
function changedRatio(a,b){
 // Compensate for small, uniform changes in projector brightness.
 let sum=0
 for(let i=0;i<a.length;i+=4)sum+=a[i+1]-b[i+1]
 const shift=Math.max(-20,Math.min(20,sum*4/a.length))
 let n=0
 for(let i=0;i<a.length;i+=4){
  const delta=Math.abs(a[i]-b[i]-shift)+Math.abs(a[i+1]-b[i+1]-shift)+Math.abs(a[i+2]-b[i+2]-shift)
  if(delta>98)n++
 }
 return n*4/a.length
}
// Propose a document border only when all four long, straight edges agree.
// Scanning both directions also works on dark slides with a pale surround.
function detectPage(data,w,h){
 const light=new Uint8Array(w*h)
 for(let i=0;i<light.length;i++)light[i]=(data[4*i]*3+data[4*i+1]*6+data[4*i+2])/10
 function edge(vertical,far){
  const along=vertical?h:w,across=vertical?w:h,pts=[]
  const step=Math.max(1,Math.floor(along/70))
  for(let at=0;at<along;at+=step){
   const sample=d=>{
    const j=far?across-1-d:d
    return light[vertical?at*w+j:j*w+at]
   }
   for(let j=3;j<across*.71;j++){
    const before=(sample(j-3)+sample(j-2)+sample(j-1))/3
    const after=(sample(j)+sample(j+1)+sample(j+2))/3
    if(Math.abs(after-before)<34||Math.abs(sample(j)-sample(j-1))<10)continue
    pts.push([at,far?across-1-j:j,Math.sign(after-before)])
    break
   }
  }
  let best=[]
  for(let i=0;i<pts.length;i+=2)for(let j=i+1;j<pts.length;j+=2){
   const [x,y,sign]=pts[i],[x2,y2,other]=pts[j]
   if(x2-x<along*.24||other!==sign)continue
   const slope=(y2-y)/(x2-x)
   if(Math.abs(slope)>.85)continue
   const matches=pts.filter(([u,v,s])=>s===sign&&Math.abs(v-y-slope*(u-x))<2.1)
   if(matches.length>best.length)best=matches
  }
  if(best.length<Math.max(8,along/step*.28))return null
  const x=best.reduce((s,p)=>s+p[0],0)/best.length,y=best.reduce((s,p)=>s+p[1],0)/best.length
  const m=best.reduce((s,p)=>s+(p[0]-x)*(p[1]-y),0)/best.reduce((s,p)=>s+(p[0]-x)**2,0)
  return {m,b:y-m*x,pts:best,step}
 }
 const l=edge(true,false),r=edge(true,true),t=edge(false,false),b=edge(false,true)
 if(!l||!r||!t||!b)return null
 const cross=(v,k)=>{
  const x=(v.b+v.m*k.b)/(1-v.m*k.m)
  return [x,k.m*x+k.b]
 }
 const corners=[cross(l,t),cross(r,t),cross(r,b),cross(l,b)]
 if(!corners.every(([x,y])=>x>=0&&x<w&&y>=0&&y<h))return null
 // Edges must cover most of the proposed side, not just a line in the middle.
 for(const [i,e] of [t,r,b,l].entries()){
  const a=corners[i][i%2],z=corners[(i+1)%4][i%2]
  const hits=e.pts.filter(([v])=>v>=Math.min(a,z)-1&&v<=Math.max(a,z)+1)
  if(hits.length*e.step<Math.abs(a-z)*.60)return null
 }
 const q=corners.map(([x,y])=>[x/(w-1),y/(h-1)])
 const [tl,tr,br,bl]=q
 if(tr[0]-tl[0]<.38||br[0]-bl[0]<.38||bl[1]-tl[1]<.35||br[1]-tr[1]<.35)return null
 if(!q.every(([x,y],i)=>{
  const [a,b]=q[(i+1)%4],[c,d]=q[(i+2)%4]
  return (a-x)*(d-y)-(b-y)*(c-x)>.20
 }))return null
 return q
}
function pageDetector(){
 let last,anchor,stable=0,shotAt=-2,since=0
 const reset=()=>{anchor=null;stable=0}
 return {
  reset,
  get since(){return since},
  remember(frame,t){last=frame;shotAt=t;reset()},
  ready(frame,t){
   // Compare with a fixed candidate. A sequence of slow transitions
   // must not look steady simply because adjacent frames are similar.
   if(!anchor||changedRatio(anchor,frame)>.003){
    anchor=frame;since=t;stable=0;return false
   }
   return ++stable>=2&&t-shotAt>1.3&&(!last||changedRatio(last,frame)>.008)
  }
 }
}
// Originals remain untouched. Edited frames refer to the originals by
// position, or carry a newly imported local image. The first frame covers 0.
function originalTrack(project){
 return project.shots.map((s,i)=>({source:i,time:i===0?0:s.time}))
}
function trackOf(project){
 return (project.timeline||originalTrack(project)).map(q=>({...q}))
}
function pageAt(track,t){
 let n=-1
 while(n+1<track.length&&track[n+1].time<=t)n++
 return n
}
function setTime(track,index,t,duration){
 if(!Number.isFinite(t)||index<1||index>=track.length||t<=track[index-1].time||t>=(track[index+1]?.time??duration))
  throw Error('切换时间应晚于上一页，且早于下一页和录音结束。')
 track[index].time=t
}
function movePage(track,i,j){
 if(!track[i]||!track[j])return
 const a=track[i],b=track[j]
 track[i]={...b,time:a.time}
 track[j]={...a,time:b.time}
}
function stamp(t){
 const ticks=Math.round(t*100)
 return Math.floor(ticks/6000)+':'+String(Math.floor(ticks/100)%60).padStart(2,'0')+'.'+String(ticks%100).padStart(2,'0')
}
function validateTrack(p,track){
 track.forEach((f,i)=>{
  if(!Number.isFinite(f.time)||f.time>=p.duration||(i?f.time<=track[i-1].time:f.time!==0))
   throw Error('请逐页核对切换时间，第一页从零开始，换页不能重叠。')
  if(!f.file&&!p.shots[f.source]?.file)throw Error('找不到页面图片，请重新选择。')
 })
}
function fitPage(ctx,img,w,h){
 const scale=Math.min(w/img.width,h/img.height),a=img.width*scale,b=img.height*scale
 ctx.fillStyle='#142139';ctx.fillRect(0,0,w,h)
 ctx.drawImage(img,(w-a)/2,(h-b)/2,a,b)
}
function moviePlan(width,duration,ratio='original',size='720',start=0,end=duration){
 if(![960,1280].includes(width)||!['original','wide','tall'].includes(ratio)||!['720','1080','2160'].includes(size))throw Error('请选择可用的画面规格。')
 if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<=start||end>duration+.1)
  throw Error('请核对片段起止秒数，结束不能超出录音时长。')
 const height=Number(size),wide=height*16/9
 return {width:ratio==='tall'?height:ratio==='wide'?wide:width*height/720,height:ratio==='tall'?wide:height,start,end:Math.min(end,duration)}
}
function audioSuffix(type){
 return ({'audio/mpeg':'mp3','audio/mp4':'m4a','audio/x-m4a':'m4a','audio/wav':'wav','audio/x-wav':'wav','audio/ogg':'ogg','audio/aac':'aac','audio/flac':'flac'})[type.split(';')[0]]||'webm'
}
if(typeof module==='object'&&module.exports){
 module.exports={warp,changedRatio,pageDetector,detectPage,trackOf,originalTrack,pageAt,setTime,movePage,validateTrack,stamp,moviePlan,audioSuffix}
 return
}
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
function rectify(src,quad,w=1280,h=720){
 const n=canvas(w,h),dest=n.getContext('2d'),sw=src.videoWidth||src.width,sh=src.videoHeight||src.height
 const source=canvas(sw,sh),c=source.getContext('2d',{willReadFrequently:true})
 c.drawImage(src,0,0,sw,sh)
 const rgb=c.getImageData(0,0,sw,sh).data,out=dest.createImageData(w,h)
 warp(rgb,sw,sh,quad,w,h,out.data)
 dest.putImageData(out,0,0);return n
}
const toBlob=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('保存页面失败')),'image/jpeg',.94))
const recordingDB=()=>MixBrainStore.recordingName(MixBrainStore.scope(K))
function storeProject(dbName,mode,project){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(dbName,1)
  req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'id'})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('projects',mode==='list'?'readonly':'readwrite'),s=tx.objectStore('projects')
   let error,task
   if(mode==='list')task=s.getAll()
   else if(mode==='put')task=s.add(project)
   else{
    const previous=s.get(project.id)
    previous.onsuccess=()=>{
     if(!previous.result||(previous.result.revision||0)!==(project.revision||0)){
      error=Error('另一窗口已更新或删除此项目。请先复制修改记录，重新打开再操作。')
      tx.abort();return
     }
     if(mode==='organize'){
      // Keep original audio, page images, timeline and marks on the project.
      task=s.put({...previous.result,title:project.title,brain:project.brain,revision:(project.revision||0)+1})
     }else if(mode==='edit')task=s.put({...project,revision:(project.revision||0)+1})
     else task=s.delete(project.id)
    }
   }
   tx.oncomplete=()=>{
    if(mode==='edit')project.revision=(project.revision||0)+1
    resolve(task.result);db.close()
   }
   tx.onabort=()=>{reject(error||tx.error);db.close()}
  }
 })
}
const button=(id,title,cls='')=>'<button type="button" data-cap="'+id+'" class="'+cls+'">'+esc(title)+'</button>'
const emptyQuad=()=>[[.04,.06],[.96,.06],[.96,.94],[.04,.94]]
const timer=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
let requested
K.localRecordings={
 async audio(item,owner){
  if(owner!==MixBrainStore.scope(K)||!K.teacher())throw Error('请重新核对当前身份。')
  const db=recordingDB(),q=(await storeProject(db,'list')).find(p=>p.id===item.recordId)
  if(!q?.audio||item.rev!==(q.revision||0)||db!==recordingDB())throw Error('录音项目有更新，请重新打开。')
  return new File([q.audio],item.title+'.'+audioSuffix(q.audio.type),{type:q.audio.type})
 },
 async list(){
  const items=await storeProject(recordingDB(),'list')
  return items.map(p=>({key:p.id,title:p.title||'录音 · '+day(p.at),at:p.at,rev:p.revision||0,brain:p.brain,
   duration:timer(p.duration),pages:trackOf(p).length,marks:(p.marks||[]).map(m=>stamp(m.time)+' '+m.label)}))
 },
 async organize(item,owner){
  if(MixBrainStore.scope(K)!==owner)throw Error('请重新核对当前身份。')
  return storeProject(recordingDB(),'organize',{id:item.recordId,revision:item.rev-1,title:item.title,
   brain:{tags:item.tags,text:item.text,updated:item.updated}})
 },
 async open(id){
  const db=recordingDB()
  requested={db,id}
  try{await jump('capture')}finally{requested=null}
 }
}
pages.capture=()=>h('录音拍页','按时间配对录音与 PPT 原页图片。开始前请取得录音和拍摄许可。',go('返回弥帧大脑','brain','soft','mbBrain'))+
 duo(card('取景与校正','<video id="camera" muted playsinline hidden></video><canvas id="framing" width="800" height="450"></canvas><div class="cameraSettings"><div class="actions">'+button('open','开启摄像头')+button('detect','自动找四角','soft')+button('reset','重置四角')+'</div>'+
 sub('让四边完整入镜，再点「自动找四角」。请核对绿色边框，也可以拖动圆点微调。框外的环境会被裁掉。')+
 select('aspect','页面比例',[['wide','宽屏 16∶9'],['normal','标准 4∶3']])+check('auto','检测到稳定新页面时自动拍摄')+sub('切换后请停留约两秒。只改一个字或有动画时，可用「拍一页」补拍。')+
 '</div><div class="actions recordKeys">'+button('record','开始录音','primary')+button('snap','拍一页','soft')+button('pause','暂停录音')+button('stop','结束并保存')+'</div>'+
 '<div hidden id="markBox"><label>录音重点<input id="captureNote" maxlength="80" placeholder="可选，填写提示词"></label>'+button('mark','标记重点','soft')+'</div><p id="capStatus" role="status">等待开始</p><div id="thumbs" class="shots"></div>'),
 card('生成视频',sub('录音结束后可导出配套视频，也可分别下载音频和原页面图片。合成按原时长播放，请保持窗口在前台。')+
 '<input hidden type="file" accept="audio/*" id="importSound">'+button('import','导入已有录音')+'<div id="outputs"></div>')+card('本机项目','<div id="projects">正在读取…</div>'+sub('按当前试用身份保存在本机，不会自动上传。共用设备请勿存放敏感资料。')))
enhance.capture=()=>{
 const db=recordingDB(),initialId=requested?.db===db?requested.id:undefined
 // Keep asynchronous recorder callbacks bound to the identity at mount.
 const projectsDB=(mode,item)=>storeProject(db,mode,item)
 const host=$('main'),camera=$('#camera'),preview=$('#framing'),surface=preview.getContext('2d')
 const mark=$('#capStatus'),projects=$('#projects'),thumbs=$('#thumbs'),outputs=$('#outputs'),urls=[]
 let quad=emptyQuad(),drag=-1,cameraStream,recorder,mic,started=0,pausedAt=0,finishing=false,project,active=true,detector=pageDetector(),pending=[]
 const warn=e=>{mark.textContent=e.message||String(e);note(mark.textContent)}
 const stop=s=>s?.getTracks().forEach(t=>t.stop())
 const blobUrl=b=>{const url=URL.createObjectURL(b);urls.push(url);return url}
 const elapsed=()=>Math.max(0,((pausedAt||performance.now())-started)/1000)
 const running=()=>recorder?.state==='recording'
 const paused=()=>recorder?.state==='paused'
 const recording=()=>running()||paused()
 function controls(){
  const take=key=>host.querySelector('[data-cap="'+key+'"]')
  take('record').disabled=recording()||finishing
  host.classList.toggle('capturing',recording())
  take('snap').disabled=!running()
  take('pause').disabled=!recording()
  take('pause').textContent=paused()?'继续录音':'暂停录音'
  take('mark').disabled=!running()
  host.querySelector('[name=aspect]').disabled=recording()||finishing
  $('#markBox').hidden=!recording()
 }
 function pauseOrResume(){
  if(running()){
   pausedAt=performance.now();recorder.pause()
  }else if(paused()){
   started+=performance.now()-pausedAt;pausedAt=0;recorder.resume()
  }
  detector.reset();controls();status()
 }
 function addMarker(){
  if(!running())return
  const field=$('#captureNote')
  project.marks.push({time:elapsed(),label:field.value.trim()||'重点 '+(project.marks.length+1)})
  field.value='';status();note('已标记 '+stamp(project.marks.at(-1).time))
 }
 const download=(blob,name,label)=>'<a class="btn" download="'+esc(name)+'" href="'+blobUrl(blob)+'">'+esc(label)+'</a>'
 const status=()=>{mark.textContent=(paused()?'已暂停':'录音中')+' · '+timer(elapsed())+' · 已拍 '+project.shots.length+' 页 · '+project.marks.length+' 个重点'}
 function displayShot(x,i){
  const item=document.createElement('a');item.href=blobUrl(x.file);item.className='shot';item.download='PPT-'+(i+1)+'.jpg'
  item.innerHTML='<img alt="第 '+(i+1)+' 页"><small>'+timer(x.time)+' ↓</small>';item.querySelector('img').src=item.href;thumbs.appendChild(item)
 }
 function revokeMedia(){
  outputs.querySelectorAll('audio,video').forEach(element=>element.pause())
  urls.splice(0).forEach(u=>URL.revokeObjectURL(u))
 }
 function videoOptions(){
  const mp4=globalThis.MediaRecorder?.isTypeSupported?.('video/mp4')
  const format=[['auto','浏览器推荐'],['webm','WebM'],...(mp4?[['mp4','MP4']]:[])]
  const duration=Math.ceil(project.duration*100)/100
  return '<details id="makeVideo"><summary>合成设置 · 画幅、清晰度与片段</summary>'+
   grid(select('ratio','画面比例',[['original','原始比例'],['wide','横屏 16∶9'],['tall','竖屏 9∶16']]),select('quality','短边像素',[['720','720p'],['1080','1080p'],['2160','4K · 2160p']]))+
   select('container','视频格式',format)+
   grid('<label>从第几秒开始<input type="number" min="0" name="clipStart" step="0.01" value="0"></label>',
    '<label>到第几秒结束<input type="number" min="0" name="clipEnd" step="0.01" placeholder="末尾 · '+duration+'"></label>')+
   sub('默认合成整段。页面会完整显示，比例不同时补边。支持的格式与清晰度取决于浏览器和设备。放大不能恢复原图细节。')+'</details>'
 }
 function newProject(){
  return {id:Date.now(),at:new Date().toISOString(),shots:[],marks:[],w:host.querySelector('select[name=aspect]').value==='normal'?960:1280}
 }
 async function importAudio(file){
  if(!file||K.busy||recording())return
  if(!/^audio\/(mpeg|mp4|x-m4a|wav|x-wav|ogg|aac|flac|webm)$/.test(file.type)||file.size>100*1024*1024)return note('请选择浏览器支持的音频文件，最大 100 MB。')
  K.busy=true
  let context
  try{
   context=new AudioContext()
   const decoded=await context.decodeAudioData(await file.arrayBuffer())
   const fresh={...newProject(),duration:decoded.duration,audio:file,title:file.name.replace(/\.[^.]*$/,'').slice(0,70)||'导入录音'}
   await projectsDB('put',fresh)
   project=fresh;summary();await listing()
   mark.textContent='已导入录音 '+timer(fresh.duration)+' · 请在校准换页中补入图片。'
   outputs.scrollIntoView({block:'center'})
  }catch{warn(Error('无法导入，请核对音频格式和本机可用空间。'))}
  finally{K.busy=false;await context?.close()}
 }
 function summary(){
  revokeMedia()
  thumbs.replaceChildren()
  project.shots.forEach(displayShot)
  const track=trackOf(project)
  outputs.innerHTML='<h3>'+esc(project.title||'课堂讲解')+'</h3>'+sub('已选 '+track.length+' 页 · '+(project.marks||[]).length+' 个重点')+
   '<audio controls></audio>'+(track.length?videoOptions():'')+'<div class="actions">'+download(project.audio,'讲解.'+audioSuffix(project.audio.type),'下载录音')+button('edit','校准换页','soft')+(track.length?button('video','合成视频','primary'):'')+'</div><p id="renderStatus" role="status"></p><button type="button" data-cap="cancel" hidden>取消合成</button><div id="movie"></div>'
  outputs.querySelector('audio').src=blobUrl(project.audio)
  mark.textContent='录音 '+timer(project.duration)+' · '+project.shots.length+' 张原页'
 }
 function editTiming(){
  const track=trackOf(project),id=project.id,links=new Map(),limit=project.duration
  let selected=0
  const url=b=>{
   if(!links.has(b))links.set(b,URL.createObjectURL(b))
   return links.get(b)
  }
  const pageFile=f=>f.file||project.shots[f.source].file
  const option=(kind,label,style='')=>'<button type="button" class="'+style+'" data-time="'+kind+'">'+label+'</button>'
  const markerList=(project.marks||[]).map((m,i)=>option('mark-'+i,esc(stamp(m.time)+' · '+m.label),'soft')).join('')
  outputs.querySelector('audio')?.pause()
  outputs.querySelector('video')?.pause()
  show('校准换页与回听',sub('修改只用于合成，原录音和全部原页会保留。关闭前请保存。')+
   input('projectName','项目名称',project.title||'课堂讲解 · '+day(project.at),'text',70,false)+
   '<div class="syncPreview"><img alt="跟随录音的课件页" hidden><div id="slideTime"></div></div>'+
   '<audio id="slideSound" controls preload="auto"></audio>'+
   '<input type="range" id="playCursor" min="0" step=".01" max="'+limit+'" value="0" aria-label="录音播放位置">'+
   (markerList?'<details><summary>录音重点 · '+project.marks.length+'</summary><div class="actions">'+markerList+'</div></details>':'')+
   '<div id="pageRail" aria-label="选择要调整的图片"></div><div id="slideEdit"></div>'+
   '<p role="alert"></p><div class="actions">'+option('add','在此补页')+option('reset','恢复原始顺序')+option('save','保存项目','primary')+'</div>'+
   '<input hidden type="file" accept="image/png,image/jpeg,image/webp" id="pickSlide">'+
   sub('支持已获许可的 JPG、PNG 和 WebP。先将播放位置拖到补页时间。新图等比放入画面，前移或后移只调整图片顺序。'))
  const dialog=$('#modal'),preview=dialog.querySelector('.syncPreview img'),readout=$('#slideTime'),audio=$('#slideSound'),cursor=$('#playCursor'),rail=$('#pageRail'),edit=$('#slideEdit'),picker=$('#pickSlide'),warning=dialog.querySelector('[role=alert]')
  const abort=new AbortController()
  const listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:abort.signal})
  audio.src=url(project.audio)
  dialog.addEventListener('close',()=>{
   abort.abort();audio.pause();audio.removeAttribute('src');audio.load()
   for(const link of links.values())URL.revokeObjectURL(link)
  },{once:true})
  const display=t=>{
   const i=pageAt(track,t)
   const src=i<0?'':url(pageFile(track[i]))
   if(src&&preview.src!==src)preview.src=src
   preview.hidden=!src
   readout.textContent=stamp(t)+' / '+stamp(limit)+(i<0?' · 等待图片':' · 播放第 '+(i+1)+' 页')
  }
  const seek=t=>{
   cursor.value=t
   try{audio.currentTime=t}catch{}
   display(t)
  }
  listen(audio,'timeupdate',()=>{cursor.value=audio.currentTime;display(audio.currentTime)})
  listen(cursor,'input',()=>seek(Number(cursor.value)))
  function build(){
   selected=Math.max(0,Math.min(track.length-1,selected))
   rail.innerHTML=track.map((s,i)=>'<button type="button" data-time="select-'+i+'" aria-pressed="'+(selected===i)+'"><img src="'+url(pageFile(s))+'" alt="第 '+(i+1)+' 页"><span>'+(i+1)+' · '+stamp(s.time)+'</span></button>').join('')||sub('仅有录音时也可以在此补页。')
   const current=track[selected]
   edit.innerHTML=current?'<h3>调整第 '+(selected+1)+' 页</h3>'+
    (selected?'<label>切换时间（秒）<input type="number" name="slideSeconds" min="0" step="0.01" value="'+Number(current.time.toFixed(2))+'"></label>'+
     '<div class="actions">'+option('enter','应用秒数')+option('cursor','用当前播放时间','soft')+'</div>':sub('首张图片从录音起点开始显示。'))+
    '<div class="actions">'+(selected?option('left','前移'):'')+(selected+1<track.length?option('right','后移'):'')+option('replace','替换图片')+option('omit','移出视频','text danger')+'</div>':''
   const activeButton=rail.querySelector('[aria-pressed=true]')
   if(activeButton)rail.scrollLeft=Math.max(0,activeButton.offsetLeft-rail.clientWidth/2+activeButton.offsetWidth/2)
   display(Number(cursor.value))
  }
  function report(e){warning.textContent=e.message||String(e);warning.scrollIntoView({block:'nearest'})}
  let fileTask,processing=false
  listen(picker,'change',async()=>{
   const file=picker.files[0]
   if(!file||processing)return
   processing=true
   let im
   try{
    if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('请选择 20 MB 以内的 JPG、PNG 或 WebP 图片。')
    im=await createImageBitmap(file)
    const c=canvas(project.w,720);fitPage(c.getContext('2d'),im,c.width,c.height)
    const blob=await toBlob(c)
    if(abort.signal.aborted)return
    if(fileTask==='replace')track[selected]={time:track[selected].time,file:blob}
    else{
     const t=track.length?Number(cursor.value):0
     if(t>=limit||track.some(f=>Math.abs(f.time-t)<.05))throw Error('请把播放位置移到两个换页点之间再补页。')
     selected=pageAt(track,t)+1
     track.splice(selected,0,{time:t,file:blob})
    }
    build()
   }catch(e){if(!abort.signal.aborted)report(e)}finally{im?.close();processing=false}
  })
  listen(dialog,'click',async e=>{
   const act=e.target.closest('[data-time]')?.dataset.time
   if(!act||processing)return
   const [op,idx]=act.split('-')
   warning.textContent=''
   audio.pause()
   try{
    if(op==='save'){
     validateTrack(project,track)
     const next={...project,id,timeline:track,title:dialog.querySelector('[name=projectName]').value.trim()||'课堂讲解'}
     processing=true;K.busy=true
     try{
      await projectsDB('edit',next)
      project=next;dialog.close();summary();await listing();note('已保存，下一次合成将采用当前顺序。')
     }finally{processing=false;K.busy=false}
     return
    }
    if(op==='select'){selected=Number(idx);seek(track[selected].time)}
    if(op==='mark')seek(project.marks[Number(idx)].time)
    if(op==='enter'||op==='cursor'){
     const t=op==='cursor'?Number(cursor.value):edit.querySelector('input').valueAsNumber
     setTime(track,selected,t,limit);seek(t)
    }
    if(op==='left'||op==='right'){
     const j=selected+(op==='left'?-1:1)
     movePage(track,selected,j);selected=j;seek(track[j].time)
    }
    if(op==='omit'){
     track.splice(selected,1)
     if(track.length)track[0].time=0
    }
    if(op==='reset'&&confirm('恢复为本次拍摄的全部原页和初始时间点？保存项目后生效。')){
     track.splice(0,track.length,...originalTrack(project));selected=0;seek(0)
    }
    if(op==='replace'||op==='add'){fileTask=op;picker.value='';picker.click();return}
    build()
   }catch(err){report(err)}
  })
  build()
 }
 let saved=[]
 async function listing(){
  saved=(await projectsDB('list')).reverse()
  projects.innerHTML=saved.map((p,i)=>row(p.title||day(p.at),(p.title?day(p.at)+' · ':'')+timer(p.duration)+' · '+trackOf(p).length+' 页',button('load-'+i,'打开')+button('delete-'+i,'删除','danger'))).join('')||sub('还没有采集记录。')
 }
 function paint(){
  if(camera.readyState<2){surface.fillStyle='#182743';surface.fillRect(0,0,800,450)}
  else surface.drawImage(camera,0,0,800,450)
  surface.strokeStyle='#6df4dc';surface.lineWidth=4;surface.beginPath()
  for(const [x,y] of quad)surface.lineTo(x*800,y*450)
  surface.closePath();surface.stroke()
  for(const [x,y] of quad){surface.beginPath();surface.arc(x*800,y*450,15,0,Math.PI*2);surface.fillStyle='#fff';surface.fill();surface.stroke()}
 }
 function coords(e){const r=preview.getBoundingClientRect();return [(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height].map(v=>Math.min(1,Math.max(0,v)))}
 preview.onpointerdown=e=>{const [x,y]=coords(e);drag=quad.findIndex(([a,b])=>Math.hypot(x-a,(y-b)*.6)<.085);if(drag>=0)preview.setPointerCapture(e.pointerId)}
 preview.onpointermove=e=>{
  if(drag<0)return
  const trial=quad.slice();trial[drag]=coords(e)
  if(trial.every(([x,y],i)=>{const [a,b]=trial[(i+1)%4],[c,d]=trial[(i+2)%4];return (a-x)*(d-y)-(b-y)*(c-x)>.024}))quad=trial
 }
 preview.onpointerup=preview.onpointercancel=()=>{drag=-1;detector.reset()}
 async function open(){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('请在支持媒体采集的浏览器中打开本机站点。')
  if(cameraStream)return
  cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}})
  if(!active){stop(cameraStream);return}
  camera.srcObject=cameraStream;await camera.play()
 }
 function shoot(time=elapsed()){
  if(!running()||camera.readyState<2)throw Error('请先开启摄像头并开始录音。')
  const w=project.w
  const frame=rectify(camera,quad,w,720)
  detector.remember(sample(),time)
  pending.push(toBlob(frame).then(file=>{const x={time,file};project.shots.push(x);displayShot(x,project.shots.length-1)}).catch(warn))
 }
 const probe=canvas(480,270),probeCtx=probe.getContext('2d',{willReadFrequently:true})
 probeCtx.imageSmoothingQuality='high'
 const sample=()=>{
  probeCtx.drawImage(camera,0,0,probe.width,probe.height)
  const rgb=probeCtx.getImageData(0,0,probe.width,probe.height).data
  return warp(rgb,probe.width,probe.height,quad,160,90,new Uint8ClampedArray(160*90*4),.02)
 }
 const monitor=setInterval(()=>{
  if(!running())return
  status()
  if(!host.querySelector('[name=auto]').checked||drag>=0||camera.readyState<2)return detector.reset()
  try{if(detector.ready(sample(),elapsed()))shoot(detector.since)}catch(e){warn(e)}
 },350)
 const draw=setInterval(paint,90);paint()
 async function record(){
  if(!window.MediaRecorder)throw Error('此浏览器不支持本地录制。')
  await open()
  if(!active)return
  mic=await navigator.mediaDevices.getUserMedia({audio:true})
  if(!active){stop(mic);return}
  const parts=[];recorder=new MediaRecorder(mic)
  recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
  recorder.onstop=async()=>{
   const duration=project.duration??elapsed()
   stop(mic);stop(cameraStream);cameraStream=null
   await Promise.all(pending)
   project.shots.sort((a,b)=>a.time-b.time)
   project.audio=new Blob(parts,{type:recorder.mimeType});project.duration=duration
   try{
    if(active)summary()
    await projectsDB('put',project)
    if(active)await listing()
   }catch{if(active)warn(Error('本机保存失败，请立即下载本次成果。'))}
   finally{finishing=false;K.busy=false;controls()}
  }
  project=newProject()
  detector=pageDetector();pending=[]
  revokeMedia();outputs.replaceChildren();thumbs.replaceChildren();pausedAt=0;$('#captureNote').value='';started=performance.now()
  recorder.start(1000);controls();status()
  if(innerWidth<700)preview.scrollIntoView({block:'center'})
  if(host.querySelector('[name=auto]').checked)shoot()
 }


 let cancelMovie
 async function movie(){
  const frames=trackOf(project)
  validateTrack(project,frames)
  if(!frames.length||!globalThis.MediaRecorder||!globalThis.AudioContext)throw Error('当前设备暂不支持合成，原页和录音仍可单独下载。')
  const value=name=>outputs.querySelector('[name='+name+']').value
  const format=value('container')
  const mp4=['video/mp4'],webm=['video/webm;codecs=vp8,opus','video/webm']
  const type=(format==='mp4'?mp4:format==='webm'?webm:[...webm,...mp4]).find(t=>MediaRecorder.isTypeSupported(t))
  if(!type)throw Error('此浏览器不支持该格式，请选择浏览器推荐。')
  const plan=moviePlan(project.w,project.duration,value('ratio'),value('quality'),Number(value('clipStart')),Number(value('clipEnd')||project.duration))
  outputs.querySelector('audio')?.pause()
  outputs.querySelector('video')?.pause()
  const track=new AudioContext(),c=canvas(plan.width,plan.height),paint=c.getContext('2d')
  let stream,timerId,writer,player,aborted=false,closing=false
  const status=$('#renderStatus'),cancel=host.querySelector('[data-cap=cancel]')
  const progress=msg=>{status.textContent=msg;mark.textContent=msg}
  try{
   progress('正在读取录音与图片…')
   await track.resume()
   const sound=await track.decodeAudioData(await project.audio.arrayBuffer()),dest=track.createMediaStreamDestination()
   const length=Math.min(plan.end,sound.duration)-plan.start
   if(length<=0)throw Error('所选片段已超出可用录音。')
   player=track.createBufferSource()
   player.buffer=sound;player.connect(dest)
   let index=pageAt(frames,plan.start)
   const drawSlide=async i=>{
    const im=await createImageBitmap(frames[i].file||project.shots[frames[i].source].file)
    try{if(!closing)fitPage(paint,im,c.width,c.height)}finally{im.close()}
   }
   await drawSlide(index)
   stream=c.captureStream(12);stream.addTrack(dest.stream.getAudioTracks()[0])
   const bps=Math.min(24000000,Math.round(plan.height*plan.width*2.8))
   writer=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:bps})
   const parts=[]
   writer.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   let rejectWrite
   const result=new Promise((resolve,reject)=>{
    rejectWrite=reject
    writer.onstop=()=>resolve(new Blob(parts,{type:writer.mimeType||type}))
    writer.onerror=()=>reject(Error('合成中断，请尝试较低清晰度或其他格式。'))
   })
   writer.start(900)
   const start=track.currentTime
   player.onended=()=>{if(writer.state==='recording')writer.stop()}
   cancelMovie=()=>{aborted=true;if(writer.state==='recording')writer.stop()}
   cancel.hidden=false
   player.start(0,plan.start,length)
   let busy=false
   timerId=setInterval(async()=>{
    const elapsed=track.currentTime-start,t=plan.start+elapsed
    if(!busy&&frames[index+1]&&frames[index+1].time<=t){
     busy=true
     try{index=pageAt(frames,t);await drawSlide(index)}catch{rejectWrite(Error('无法读取图片，合成已停止。请先检查页面。'));return}finally{busy=false}
    }
    if(closing)return
    paint.fillStyle='rgba(0,0,0,.002)';paint.fillRect(0,0,1,1)
    progress('视频合成 · '+timer(elapsed)+' / '+timer(length))
   },65)
   const file=await result
   if(aborted)return progress('已取消合成，录音和页面仍保留。')
   if(!file.size)throw Error('视频未写入，请尝试降低清晰度。')
   const label=(project.title||'讲解与PPT').replace(/[\\/:*?"<>|]/g,'-')
   $('#movie').innerHTML='<video controls playsinline></video>'+download(file,label+(type.includes('mp4')?'.mp4':'.webm'),'下载配套视频')
   $('#movie video').src=blobUrl(file)
   progress('已合成视频 · '+timer(length)+' · '+c.width+' × '+c.height)
  }catch(e){progress('合成未完成，项目仍保留。');throw e}
  finally{
   closing=true;cancelMovie=null;cancel.hidden=true;clearInterval(timerId)
   if(writer?.state==='recording')writer.stop()
   if(player){player.onended=null;try{player.stop()}catch{}}
   stop(stream);await track.close()
  }
 }
 $('#importSound').onchange=e=>importAudio(e.target.files[0])
 host.onclick=async e=>{
  const key=e.target.closest('[data-cap]')?.dataset.cap
  if(!key)return
  try{
   if(key==='cancel')return cancelMovie?.()
   if(K.busy&&!recording())return
   if(key==='pause')return pauseOrResume()
   if(key==='mark')return addMarker()
   if(key==='snap')return shoot()
   if(key==='stop'){
    if(recording()){project.duration=elapsed();finishing=true;recorder.stop();controls()}
    else{stop(cameraStream);cameraStream=null}
    return
   }
   if(key==='reset'){quad=emptyQuad();detector.reset();return}
   if(key==='detect'){
    if(!cameraStream||camera.readyState<2)return note('请先开启摄像头，等画面稳定再找四角。')
    probeCtx.drawImage(camera,0,0,probe.width,probe.height)
    const found=detectPage(probeCtx.getImageData(0,0,probe.width,probe.height).data,probe.width,probe.height)
    if(!found)return note('四边不够清楚，已保留原框。请拖动圆点手动对齐。')
    quad=found;detector.reset();paint();note('已找到候选边框。请核对四角与页面比例。')
    return
   }
   if(recording())return note('请先结束录音')
   if(key==='edit')return editTiming()
   if(key==='import'){const f=$('#importSound');f.value='';f.click();return}
   K.busy=true
   const [op,index]=key.split('-')
   if(op==='open'){await open();mark.textContent='拖动四角校正页面，开始录音后可拍页。'}
   if(op==='record')await record()
   if(op==='video')await movie()
   if(op==='load'){project=saved[index];summary()}
   if(op==='delete'&&confirm('删除此设备上的这一份采集记录？')){
    await projectsDB('delete',saved[index])
    if(project?.id===saved[index].id){revokeMedia();project=null;outputs.replaceChildren();thumbs.replaceChildren();mark.textContent='已删除本机记录'}
    await listing()
   }
  }catch(e){if(!recording()){stop(mic);stop(cameraStream);cameraStream=null}warn(e)}
  finally{if(!recording()&&!finishing)K.busy=false}
 }
 controls();listing().then(()=>{
  if(!active||initialId===undefined)return
  project=saved.find(q=>q.id===initialId)
  if(!project)return warn(Error('本机没有找到这份录音。'))
  summary();outputs.scrollIntoView({block:'nearest'})
 }).catch(e=>{if(active){projects.textContent='无法读取本机项目，请检查浏览器存储权限。';warn(e)}})
 K.dispose=()=>{active=false;stop(cameraStream);stop(mic);clearInterval(monitor);clearInterval(draw);revokeMedia()}
}
})(globalThis.Kickoff)
