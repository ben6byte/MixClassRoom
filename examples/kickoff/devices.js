'use strict'
;(function(K){
const {handlers,show,tag,sub,row,esc,card,btn,ctx,$,link,routeURL}=K
handlers.deviceChecks=()=>{
 const v=K.view,d=v.releases.filter(q=>q.classId===v.classId).at(-1)
 const media=!!navigator.mediaDevices?.getUserMedia
 const mode=K.shared?'临时服务 · 仅这台电脑':'双击 / 静态预览 · 当前浏览器'
 let writable=true
 try{
  const key='mix.device.temp.'+Date.now()
  sessionStorage.setItem(key,'test');sessionStorage.removeItem(key)
  localStorage.setItem(key,'test');localStorage.removeItem(key)
 }catch{writable=false}
 const action=(id,label)=>'<button type="button" class="soft" id="'+id+'">'+esc(label)+'</button>'
 show('课前检查',sub('试用时只检查当前浏览器。摄像头和麦克风按需开启，不录制，不传输。')+
  card('本节课与演练环境',
   row(v.klass?.name||'未选择教学班',d?'最近发布 V'+d.n+' · '+d.body.lesson:'保存并发布后可以开始授课。',tag(d?'可开课':'待发布',d?'green':'amber'))+
   row('本机入口',mode,tag('模拟设备 · '+ctx.device))+
   row('网络提示',navigator.onLine?'浏览器报告在线，仍需核对大屏实际画面。':'浏览器报告离线，本地入口可能仍然可用。')+
   row('本地暂存',writable?'已完成测试写入并清除。站点数据不等同于备份。':'无法写入本机缓存，请勿关闭含未交输入的窗口。',tag(writable?'可用':'需检查',writable?'green':'amber'))+
   row('公共窗口','请核对大屏没有显示教师私密信息。',link('预览大屏',routeURL('screen','screen',true),'screen')))+
  card('听与看',sub('检查前先降低音量。视频预览与音量指示最多运行 15 秒，可随时关闭。')+
   '<div class="actions">'+action('testSpeaker','播放测试音')+(media?action('testVideo','检查摄像头')+action('testMic','检查麦克风'):'')+'</div>'+
   '<p id="deviceInfo" role="status">'+(media?'尚未调用相机或麦克风。':'此浏览器没有提供本机采集接口。')+'</p>'+
   '<video id="checkVideo" hidden muted autoplay playsinline></video><meter id="levelCheck" aria-label="麦克风电平" min="0" max="1" hidden></meter>'+
   '<button type="button" id="deviceStop" hidden>停止检查</button>')+
  card('开始前再确认',sub('王老师、学生和大屏选择同一门课和班级。主控交接前，原主控继续有效。出现断线提示时请先恢复并核对状态。'))+
  btn('完成检查','close',{},'primary'))
 const dialog=$('#modal'),info=$('#deviceInfo'),video=$('#checkVideo'),meter=$('#levelCheck'),stop=$('#deviceStop')
 let stream,context,generation=0,timer,tick
 function finish(message){
  generation++;clearTimeout(timer);clearInterval(tick)
  stream?.getTracks().forEach(track=>track.stop());stream=null
  if(context&&context.state!=='closed')context.close().catch(()=>{})
  context=null
  stop.hidden=video.hidden=meter.hidden=true;video.srcObject=null;meter.value=0
  if(message)info.textContent=message
 }
 stop.onclick=()=>finish('检查已停止，设备已释放。')
 const listen=async kind=>{
  finish('正在等待本机授权…')
  stop.hidden=false
  const cycle=generation
  try{
   const feed=await navigator.mediaDevices.getUserMedia({[kind]:true})
   if(cycle!==generation||!dialog.open||!info.isConnected){feed.getTracks().forEach(t=>t.stop());return}
   stream=feed
   if(kind==='video'){
    video.srcObject=feed;video.hidden=false
    await video.play()
    if(generation!==cycle)return
    info.textContent='已取得摄像头画面 · '+video.videoWidth+' × '+video.videoHeight+'。请确认画面清晰。'
   }else{
    const ac=context=new AudioContext(),analyser=ac.createAnalyser()
    await ac.resume()
    if(generation!==cycle)return
    ac.createMediaStreamSource(feed).connect(analyser)
    const bytes=new Uint8Array(analyser.fftSize)
    meter.hidden=false
    info.textContent='已开启麦克风。请说一句话，观察下方电平是否变化。'
    tick=setInterval(()=>{
     analyser.getByteTimeDomainData(bytes)
     meter.value=Math.min(1,Math.sqrt(bytes.reduce((n,b)=>n+(b-128)**2,0)/bytes.length)/32)
    },120)
   }
   timer=setTimeout(()=>finish('本次检查已自动停止，设备已释放。'),15000)
  }catch{if(generation===cycle)finish('未能打开设备。请核对浏览器授权、设备占用或换用可用设备。')}
 }
 if(media){$('#testVideo').onclick=()=>listen('video');$('#testMic').onclick=()=>listen('audio')}
 $('#testSpeaker').onclick=async()=>{
  finish('正在播放短提示音。')
  const cycle=generation
  try{
   const ac=context=new AudioContext()
   await ac.resume()
   if(generation!==cycle)return
   const tone=ac.createOscillator(),gain=ac.createGain()
   gain.gain.setValueAtTime(.025,ac.currentTime)
   gain.gain.exponentialRampToValueAtTime(.0001,ac.currentTime+.48)
   tone.connect(gain).connect(ac.destination);tone.frequency.value=520
   tone.onended=()=>{if(cycle===generation)finish('已播放提示音。若没听到，请核对音量和输出设备。')}
   tone.start();tone.stop(ac.currentTime+.5)
  }catch{if(cycle===generation)finish('浏览器未能播放测试音。')}
 }
 const close=()=>{finish();window.removeEventListener('pagehide',close)}
 window.addEventListener('pagehide',close)
 dialog.addEventListener('close',close,{once:true})
}
})(globalThis.Kickoff)
