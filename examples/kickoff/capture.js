'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
function rectify(src,quad,w=1280,h=720){
 const n=canvas(w,h),dest=n.getContext('2d'),sw=src.videoWidth||src.width,sh=src.videoHeight||src.height
 const source=canvas(sw,sh),c=source.getContext('2d',{willReadFrequently:true})
 c.drawImage(src,0,0,sw,sh)
 const rgb=c.getImageData(0,0,sw,sh).data,out=dest.createImageData(w,h)
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=quad.map(([x,y])=>[x*(sw-1),y*(sh-1)])
 const dx1=x1-x2,dy1=y1-y2,dx2=x3-x2,dy2=y3-y2
 const den=dx1*dy2-dx2*dy1
 if(Math.abs(den)<1)throw Error('请重新标记四角')
 const sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,g=(sx*dy2-sy*dx2)/den,j=(dx1*sy-dy1*sx)/den
 const a=x1-x0+g*x1,b=x3-x0+j*x3,d=y1-y0+g*y1,e=y3-y0+j*y3
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=x/(w-1),v=y/(h-1),denom=g*u+j*v+1
  const px=Math.round((a*u+b*v+x0)/denom),py=Math.round((d*u+e*v+y0)/denom)
  const i=4*(sw*py+px),o=4*(w*y+x)
  out.data[o]=rgb[i];out.data[o+1]=rgb[i+1];out.data[o+2]=rgb[i+2];out.data[o+3]=255
 }
 dest.putImageData(out,0,0);return n
}
const toBlob=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('保存页面失败')),'image/jpeg',.94))
function storeProject(mode,project){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('mix.local.recordings',1)
  req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'id'})
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>{
   const db=req.result,tx=db.transaction('projects',mode==='list'?'readonly':'readwrite'),s=tx.objectStore('projects')
   const task=mode==='list'?s.getAll():mode==='put'?s.put(project):s.delete(project.id)
   tx.oncomplete=()=>{resolve(task.result);db.close()};tx.onabort=()=>{reject(tx.error);db.close()}
  }
 })
}
const button=(id,title,cls='')=>'<button type="button" data-cap="'+id+'" class="'+cls+'">'+esc(title)+'</button>'
const emptyQuad=()=>[[.04,.06],[.96,.06],[.96,.94],[.04,.94]]
const timer=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')
pages.capture=()=>h('录音拍页','只采集 PPT 页面图片，不做文字提取。录音与图片均留在这台设备。')+
 duo(card('取景与校正','<video id="camera" muted playsinline hidden></video><canvas id="framing" width="800" height="450"></canvas><div class="actions">'+button('open','开启摄像头')+button('reset','重置四角')+'</div>'+
 sub('拖动四个圆点对齐投影页边角，画框外的环境会被裁掉。固定设备后再开始录音。')+
 select('aspect','页面比例',[['wide','宽屏 16∶9'],['normal','标准 4∶3']])+check('auto','检测到稳定新页面时自动拍摄')+
 '<div class="actions">'+button('record','开始录音','primary')+button('snap','拍一页','soft')+button('stop','结束并保存')+'</div><p id="capStatus" role="status">等待开始</p><div id="thumbs" class="shots"></div>'),
 card('生成视频',sub('录音结束后可导出配套视频，也可分别下载音频和原页面图片。合成按原时长播放，请保持窗口在前台。')+
 '<div id="outputs"></div>')+card('本机项目','<div id="projects">正在读取…</div>'+sub('仅用于已获许可的示例资料。其他能访问此浏览器的人也能打开这些项目。')))
enhance.capture=()=>{
 const host=$('main'),camera=$('#camera'),preview=$('#framing'),surface=preview.getContext('2d')
 const mark=$('#capStatus'),projects=$('#projects'),thumbs=$('#thumbs'),outputs=$('#outputs'),urls=[]
 let quad=emptyQuad(),drag=-1,cameraStream,recorder,mic,started=0,finishing=false,project,active=true,last,buffer,stable=0,shotAt=0,pending=[]
 const warn=e=>{mark.textContent=e.message||String(e);note(mark.textContent)}
 const stop=s=>s?.getTracks().forEach(t=>t.stop())
 const blobUrl=b=>{const url=URL.createObjectURL(b);urls.push(url);return url}
 const elapsed=()=>Math.max(0,(performance.now()-started)/1000)
 const running=()=>recorder?.state==='recording'
 const download=(blob,name,label)=>'<a class="btn" download="'+esc(name)+'" href="'+blobUrl(blob)+'">'+esc(label)+'</a>'
 const status=()=>{mark.textContent='录音中 · '+timer(elapsed())+' · 已拍 '+project.shots.length+' 页'}
 function displayShot(x,i){
  const item=document.createElement('a');item.href=blobUrl(x.file);item.className='shot';item.download='PPT-'+(i+1)+'.jpg'
  item.innerHTML='<img alt="第 '+(i+1)+' 页"><small>'+timer(x.time)+' ↓</small>';item.querySelector('img').src=item.href;thumbs.appendChild(item)
 }
 function summary(){
  thumbs.replaceChildren()
  project.shots.forEach(displayShot)
  outputs.innerHTML='<audio controls></audio><div class="actions">'+download(project.audio,'讲解.'+(project.audio.type.includes('mp4')?'m4a':'webm'),'下载录音')+(project.shots.length?button('video','合成视频','primary'):'')+'</div><div id="movie"></div>'
  outputs.querySelector('audio').src=blobUrl(project.audio)
  mark.textContent='录音 '+timer(project.duration)+' · '+project.shots.length+' 页'
 }
 let saved=[]
 async function listing(){
  saved=(await storeProject('list')).reverse()
  projects.innerHTML=saved.map((p,i)=>row(day(p.at),timer(p.duration)+' · '+p.shots.length+' 页',button('load-'+i,'打开')+button('delete-'+i,'删除','danger'))).join('')||sub('还没有采集记录。')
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
 preview.onpointerup=preview.onpointercancel=()=>{drag=-1;stable=0}
 async function open(){
  if(!navigator.mediaDevices?.getUserMedia)throw Error('请在支持媒体采集的浏览器中打开本机站点。')
  if(cameraStream)return
  cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}}})
  if(!active){stop(cameraStream);return}
  camera.srcObject=cameraStream;await camera.play()
 }
 function shoot(){
  if(!running()||camera.readyState<2)throw Error('请先开启摄像头并开始录音。')
  const time=elapsed(),w=project.w
  const frame=rectify(camera,quad,w,720)
  shotAt=time;last=sample();stable=0
  pending.push(toBlob(frame).then(file=>{const x={time,file};project.shots.push(x);displayShot(x,project.shots.length-1)}).catch(warn))
 }
 const sample=()=>{
  const small=canvas(48,27),c=small.getContext('2d')
  const l=Math.min(quad[0][0],quad[3][0]),t=Math.min(quad[0][1],quad[1][1]),r=Math.max(quad[1][0],quad[2][0]),b=Math.max(quad[2][1],quad[3][1])
  c.drawImage(camera,l*camera.videoWidth,t*camera.videoHeight,(r-l)*camera.videoWidth,(b-t)*camera.videoHeight,0,0,48,27)
  return c.getImageData(0,0,48,27).data
 }
 const diff=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>95)n++;return n*4/a.length}
 const monitor=setInterval(()=>{
  if(!running())return
  status()
  if(!host.querySelector('[name=auto]').checked||drag>=0||camera.readyState<2)return
  const a=sample()
  stable=buffer&&diff(a,buffer)<.025?stable+1:0;buffer=a
  if(stable>=2&&(!last||diff(a,last)>.06)&&elapsed()-shotAt>1.3)try{shoot()}catch(e){warn(e)}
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
   stop(mic);stop(cameraStream);cameraStream=null
   await Promise.all(pending)
   project.shots.sort((a,b)=>a.time-b.time)
   project.audio=new Blob(parts,{type:recorder.mimeType});project.duration=elapsed()
   try{
    if(active)summary()
    await storeProject('put',project)
    if(active)await listing()
   }catch{if(active)warn(Error('本机保存失败，请立即下载本次成果。'))}
   finally{finishing=false;K.busy=false}
  }
  project={id:Date.now(),at:new Date().toISOString(),shots:[],w:host.querySelector('select[name=aspect]').value==='normal'?960:1280}
  last=buffer=null;stable=0;shotAt=-2;pending=[]
  outputs.replaceChildren();thumbs.replaceChildren();started=performance.now()
  recorder.start(1000);status()
  if(host.querySelector('[name=auto]').checked)shoot()
 }


 async function movie(){
  const track=new AudioContext(),c=canvas(project.w,720),paint=c.getContext('2d')
  let stream,timerId
  try{
   await track.resume()
   const sound=await track.decodeAudioData(await project.audio.arrayBuffer()),dest=track.createMediaStreamDestination(),player=track.createBufferSource()
   player.buffer=sound;player.connect(dest)
   let index=0
   const drawSlide=async i=>{const im=await createImageBitmap(project.shots[i].file);paint.drawImage(im,0,0,c.width,c.height);im.close()}
   await drawSlide(0)
   stream=c.captureStream(12);stream.addTrack(dest.stream.getAudioTracks()[0])
   const type=['video/webm;codecs=vp8,opus','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t))
   if(!type)throw Error('没有可用的本机视频编码器。')
   const writer=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:2600000}),parts=[]
   writer.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   const result=new Promise((resolve,reject)=>{writer.onstop=()=>resolve(new Blob(parts,{type}));writer.onerror=e=>reject(e.error||Error('视频合成中断'))})
   writer.start(900);const start=track.currentTime
   player.onended=()=>{if(writer.state==='recording')writer.stop()}
   player.start()
   let busy=false
   timerId=setInterval(async()=>{
    const t=track.currentTime-start
    if(!busy&&project.shots[index+1]&&project.shots[index+1].time<=t){
     busy=true;try{await drawSlide(++index)}catch(e){warn(e)}finally{busy=false}
    }
    paint.fillStyle='rgba(0,0,0,.002)';paint.fillRect(0,0,1,1)
    mark.textContent='视频合成 · '+timer(t)+' / '+timer(sound.duration)
   },90)
   const file=await result
   $('#movie').innerHTML='<video controls playsinline></video>'+download(file,'讲解与PPT.'+(type.includes('mp4')?'mp4':'webm'),'下载配套视频')
   $('#movie video').src=blobUrl(file)
   mark.textContent='已合成视频 · '+timer(sound.duration)
  }finally{clearInterval(timerId);stop(stream);await track.close()}
 }
 host.onclick=async e=>{
  const key=e.target.closest('[data-cap]')?.dataset.cap
  if(!key)return
  try{
   if(K.busy&&!running())return
   if(key==='snap')return shoot()
   if(key==='stop'){
    if(running()){finishing=true;recorder.stop()}
    else{stop(cameraStream);cameraStream=null}
    return
   }
   if(key==='reset'){quad=emptyQuad();return}
   if(running())return note('请先结束录音')
   K.busy=true
   const [op,index]=key.split('-')
   if(op==='open'){await open();mark.textContent='拖动四角校正页面，开始录音后可拍页。'}
   if(op==='record')await record()
   if(op==='video')await movie()
   if(op==='load'){project=saved[index];summary()}
   if(op==='delete'&&confirm('删除此设备上的这一份采集记录？')){
    await storeProject('delete',saved[index])
    if(project?.id===saved[index].id){project=null;outputs.replaceChildren();thumbs.replaceChildren();mark.textContent='已删除本机记录'}
    await listing()
   }
  }catch(e){if(!running()){stop(mic);stop(cameraStream);cameraStream=null}warn(e)}
  finally{if(!running()&&!finishing)K.busy=false}
 }
 listing().catch(warn)
 K.dispose=()=>{active=false;stop(cameraStream);stop(mic);clearInterval(monitor);clearInterval(draw);urls.forEach(u=>URL.revokeObjectURL(u))}
}
})(globalThis.Kickoff)
