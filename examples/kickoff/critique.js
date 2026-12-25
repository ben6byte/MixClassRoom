'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const time=t=>[Math.floor(t/60),Math.floor(t)%60].map(q=>String(q).padStart(2,'0')).join(':')+'.'+String(Math.floor(t*10)%10)
const dimensions=[['构图与景别',25],['镜头连续性',30],['叙事表达',25],['创作说明',20]]
const button=(label,key,cls='')=>'<button type="button" class="'+cls+'" data-video="'+key+'">'+esc(label)+'</button>'
K.comments=(q,id)=>{
 const marks=q.marks||[]
 return (q.feedback?.rubric?'<details><summary>量规明细</summary>'+q.feedback.rubric.map((n,i)=>row(dimensions[i][0],n+' / '+dimensions[i][1])).join('')+'</details>':'')+
 (marks.length?'<details><summary>'+marks.length+' 条视频批注</summary>'+marks.map(x=>row(time(x.time),x.note,tag('画面 '+Math.round(x.x*100)+'% / '+Math.round(x.y*100)+'%'))).join('')+'</details>':'')+
 (teacher()||marks.length?btn(teacher()?'视频批注与讲评':'定位视频批注','critique',{user:id,id:q.id},'soft','play'):'')
}
K.rubric=()=>'<details><summary>按评分量规计分（可选）</summary>'+check('useRubric','采用以下四项之和，手填总分不生效')+dimensions.map(([name,limit],i)=>input('dim'+i,name+' · 最高 '+limit+' 分','','number',3,false)).join('')+'</details>'
handlers.critique=({user,id})=>{
 const w=teacher()?K.view.room.work[user]:K.view.work
 const q=w?.versions.find(v=>v.id===id)
 if(!q)return fail('无法定位这份作品')
 const marks=M.copy(q.marks||[])
 const editable=teacher()&&!q.feedback
 show('作品 V'+q.n+' · 视频批注',sub('在本机选择与这个作品版本相同的视频。原视频不上传，批注保存时间、位置与文字。')+
 '<div class="player"><input type="file" id="localVideo" accept="video/*" aria-label="选择本机视频">'+
 '<video hidden muted playsinline></video><canvas width="960" height="540" aria-label="点击选择画面位置"></canvas>'+
 '<div class="actions">'+button('播放 / 暂停','play')+button('后退 1 秒','back')+button('前进 1 秒','next')+'<output id="timecode">00:00.0</output></div>'+
 '<input aria-label="视频时间轴" type="range" min="0" max="0" value="0" step=".1" id="videoSlider">'+
 (editable?area('mark','批注文字 · 点击画面定位','',380,false,2)+button('加入批注','annotate','soft')+button('保存并通知学生','saveMarks','primary'):'')+
 '<div id="marks"></div>'+(teacher()?'<hr><h3>录制本机讲评</h3>'+sub('仅录制播放器画面、标注和麦克风。原片声音关闭。完成后自行下载，不自动发送。')+button('开始录制讲评','record')+button('结束录制','stop')+'<div id="critiqueOut"></div>':'')+'</div>')
 const modal=$('#modal'),player=modal.querySelector('.player'),video=player.querySelector('video'),canvas=player.querySelector('canvas'),file=$('#localVideo'),slider=$('#videoSlider')
 const c=canvas.getContext('2d'),urls=[]
 let point=null,recording,mic,feed,source,dirty=false,closed=false
 const originals=q.video
 const url=b=>{const u=URL.createObjectURL(b);urls.push(u);return u}
 const stop=stream=>stream?.getTracks().forEach(t=>t.stop())
 function cleanup(){
  closed=true;clearInterval(loop);video.pause();stop(feed);stop(mic);urls.forEach(u=>URL.revokeObjectURL(u));K.busy=false
 }
 const prevent=e=>{if(K.busy)e.preventDefault()}
 modal.addEventListener('close',()=>{modal.removeEventListener('cancel',prevent);cleanup()},{once:true})
 modal.addEventListener('cancel',prevent)
 const drawing=()=>{
  c.fillStyle='#142139';c.fillRect(0,0,960,540)
  if(video.readyState>=2){
   const scale=Math.min(960/video.videoWidth,540/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale
   c.drawImage(video,(960-w)/2,(540-h)/2,w,h)
   slider.value=video.currentTime
   $('#timecode').textContent=time(video.currentTime)
   c.lineWidth=5
   const draw=(a,color,note)=>{
    c.strokeStyle=color;c.fillStyle=color;c.beginPath();c.arc(a.x*960,a.y*540,23,0,Math.PI*2);c.stroke()
    if(note){
     c.font='23px sans-serif';c.fillStyle='rgba(8,15,34,.86)';c.fillRect(0,477,960,63)
     c.fillStyle='#fff';c.fillText(time(a.time)+' · '+a.note.slice(0,32),20,517,910)
    }
   }
   for(const m of marks)if(Math.abs(m.time-video.currentTime)<1.2)draw(m,'#ffb659',true)
   if(point)draw(point,'#65ffe0')
  }else{
   c.fillStyle='#dde6f9';c.font='26px sans-serif';c.fillText('请选择本机视频',385,274)
  }
 }
 const loop=setInterval(drawing,80)
 function render(){
  $('#marks').innerHTML=marks.map((a,i)=>row(time(a.time),a.note,button('定位','seek-'+i)+(editable?button('删除','remove-'+i,'text danger'):''))).join('')||sub('还没有时间轴批注。')
 }
 render();drawing()
 file.onchange=()=>{
  const f=file.files[0]
  if(!f||K.busy)return
  if(originals&&(f.name!==originals.name||f.size!==originals.size))return fail('文件名或大小与已批注的视频不同，请选择同一原片。')
  if(marks.length&&source&&(f.name!==source.name||f.size!==source.size))return fail('已有未保存批注，请继续使用同一原片。')
  source={name:f.name,size:f.size};video.src=url(f);point=null
 }
 video.onloadedmetadata=()=>{
  if(!Number.isFinite(video.duration)){
   video.addEventListener('seeked',()=>{video.currentTime=0},{once:true})
   video.currentTime=1e8
  }
 }
 video.ondurationchange=()=>{if(Number.isFinite(video.duration)&&source){slider.max=video.duration;source.duration=video.duration}}
 video.onerror=()=>fail('无法解码此视频，请检查浏览器是否支持该格式。')
 slider.oninput=()=>{if(video.readyState>=1){point=null;video.currentTime=+slider.value}}
 canvas.onclick=e=>{
  if(!editable||video.readyState<2)return
  const r=canvas.getBoundingClientRect()
  video.pause();point={x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height}
 }
 async function start(){
  if(!navigator.mediaDevices||!window.MediaRecorder)throw Error('浏览器无法录制讲评')
  K.busy=true
  try{
   mic=await navigator.mediaDevices.getUserMedia({audio:true})
   if(closed){stop(mic);return}
   feed=canvas.captureStream(12);feed.addTrack(mic.getAudioTracks()[0])
   const parts=[];recording=new MediaRecorder(feed)
   recording.ondataavailable=e=>{if(e.data.size)parts.push(e.data)}
   recording.onstop=()=>{
    stop(feed);stop(mic);K.busy=false
    if(closed)return
    const out=$('#critiqueOut'),a=document.createElement('a')
    a.href=url(new Blob(parts,{type:recording.mimeType}));a.className='btn';a.download='讲评-V'+q.n+(recording.mimeType.includes('mp4')?'.mp4':'.webm');a.textContent='下载讲评视频'
    out.replaceChildren(a);file.disabled=false
   }
   recording.start(800);file.disabled=true;$('#critiqueOut').textContent='正在录制 · 只录播放器和麦克风'
   await video.play()
  }catch(e){if(recording?.state==='recording')recording.stop();stop(feed);stop(mic);K.busy=false;throw e}
 }
 player.onclick=async e=>{
  const key=e.target.closest('[data-video]')?.dataset.video;if(!key)return
  const [op,i]=key.split('-')
  try{
   if(op==='stop'){if(recording?.state==='recording'){video.pause();recording.stop()}return}
   if(op==='remove'){marks.splice(+i,1);dirty=true;render();return}
   if(op==='saveMarks'){
    if(!dirty)return fail('先添加或调整批注')
    await send('annotate',{id,user,marks,markRevision:q.markRevision||0,video:source||originals},'','批注已向该学生开放')
    return
   }
   M.ok(video.readyState>=2&&Number.isFinite(video.duration),'先选择本机视频并等待读取完成')
   if(op==='play'){point=null;if(video.paused)await video.play();else video.pause()}
   if(op==='back'||op==='next'){point=null;video.currentTime+=op==='back'?-1:1}
   if(op==='seek'){point=null;video.pause();video.currentTime=marks[i].time}
   if(op==='annotate'){
    M.ok(point,'请先点击画面中的位置')
    const note=M.need(player.querySelector('textarea').value,380)
    marks.push({...point,time:video.currentTime,note});marks.sort((a,b)=>a.time-b.time);point=null;dirty=true
    player.querySelector('textarea').value='';render()
   }
   if(op==='record'&&!K.busy)await start()
  }catch(e){fail(e.message)}
 }
}
})(globalThis.Kickoff)
