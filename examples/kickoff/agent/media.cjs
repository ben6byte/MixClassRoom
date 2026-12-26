'use strict'
const fs=require('node:fs'),fsp=fs.promises,path=require('node:path'),os=require('node:os')
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const runFile=promisify(execFile)
const {subtitles,plain,space,hash,detect}=require('./extract.cjs')
function phrases(lines,duration){
 const out=[]
 for(const x of lines){
  if(!(x.start>=0&&x.start<duration&&x.end>x.start&&space(x.text)))continue
  const prev=out.at(-1)
  if(prev&&x.start-prev.end<.9&&!/[。！？!?]$/.test(prev.text)&&prev.text.length+space(x.text).length<=230&&x.end-prev.start<23){
   prev.text+=(/[a-zA-Z]$/.test(prev.text)&&/^[a-zA-Z]/.test(x.text)?' ':'')+space(x.text)
   prev.end=Math.min(duration,x.end)
  }else out.push({kind:'本机转写',start:x.start,end:Math.min(duration,x.end),text:space(x.text)})
  if(out.length>=800)break
 }
 return out
}
const tools={}
for(const key of ['ffmpeg','ffprobe','swiftc']){
 const dirs=[path.join(os.homedir(),'.local/bin'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin',...String(process.env.PATH||'').split(path.delimiter).filter(path.isAbsolute)]
 tools[key]=dirs.map(dir=>path.join(dir,key)).find(x=>{try{fs.accessSync(x,fs.constants.X_OK);return fs.statSync(x).isFile()}catch{return false}})
}
const env={HOME:os.homedir(),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',TMPDIR:os.tmpdir()}
const cmd=async(bin,args,signal,timeout=45000)=>(await runFile(bin,args,{signal,timeout,maxBuffer:4*1024*1024,env,killSignal:'SIGKILL'})).stdout
const readArgs=['-hide_banner','-loglevel','error','-protocol_whitelist','file','-max_alloc','67108864','-threads','2']
function input(file,type){
 const demux={mp4:'mov',m4a:'mov',webm:'matroska',ogg:'ogg',mp3:'mp3',wav:'wav',flac:'flac'}[type]
 if(!demux)throw Error('无法辨认音视频封装。')
 return [...readArgs,'-f',demux,...(demux==='mov'?['-enable_drefs','0','-use_absolute_path','0']:[]),'-i',file]
}
async function buildNative(dir){
 const source=path.join(__dirname,'Native.swift')
 if(process.platform!=='darwin'||!tools.swiftc)return null
 const bin=path.join(dir,'vision-'+hash(fs.readFileSync(source)).slice(0,14))
 if(!fs.existsSync(bin)){
  const tmp=bin+'-'+process.pid
  await cmd(tools.swiftc,['-parse-as-library','-module-cache-path',path.join(dir,'swift-cache'),source,'-o',tmp],undefined,150000)
  await fsp.rename(tmp,bin)
 }
 return bin
}
function createReaders(dir,{native=true}={}){
 let binary
 const capabilities={ffmpeg:!!tools.ffmpeg&&!!tools.ffprobe,ocr:false,pdf:false,semantic:false,languages:[],building:false}
 const run=async(args,signal,timeout)=>JSON.parse(await cmd(binary,args,signal,timeout))
 capabilities.building=native&&!!tools.swiftc&&process.platform==='darwin'
 const setup=(async()=>{
  if(!capabilities.building)return
  try{
   binary=await buildNative(dir)
   capabilities.ocr=capabilities.pdf=!!binary
   if(binary)capabilities.semantic=await run(['embedding'],undefined,20000).catch(()=>false)
   if(binary)capabilities.languages=await run(['languages'],undefined,20000)
  }catch{/* Other extraction methods stay available. No automatic asset downloads. */}
  finally{capabilities.building=false}
 })()
 async function images(files,signal){
  await setup
  if(!binary||!files.length)return []
  return await run(['ocr',...files],signal,55000).catch(()=>[])
 }
 async function pdf(file,signal){
  await setup
  const pages=binary?await run(['pdf',file],signal).catch(()=>[]):[]
  return pages.flatMap((s,i)=>plain(s,'PDF').map(line=>({...line,page:i+1}))).slice(0,400)
 }
 async function av({file,type,source,signal,tmp,progress,sidecar='',lang='zh-CN',maxMinutes=60,ocr=true,extraFrames=false,transcribe,visual}){
  if(!capabilities.ffmpeg)throw Error('本机未检测到 FFmpeg 和 FFprobe。可先导入图文或字幕。')
  const args=input(file,type),notes=[]
  const convert=(opts,ms)=>cmd(tools.ffmpeg,['-nostdin',...args,...opts],signal,ms)
  let meta
  try{meta=JSON.parse(await cmd(tools.ffprobe,[...args,'-show_entries','stream=codec_type,width,height:stream_disposition=attached_pic:format=duration','-of','json'],signal,16000))}
  catch{throw Error('无法读取视频或音频，请检查文件是否完整。')}
  const duration=Number(meta.format?.duration),tracks=meta.streams||[]
  if(!Number.isFinite(duration)||duration<=0||duration>maxMinutes*60+.1)throw Error('时长未知或超出本次上限（'+maxMinutes+' 分钟），可以先截取片段。')
  if(tracks.some(t=>t.width*t.height>34000000))throw Error('视频分辨率过高，请先压缩。')
  const video=tracks.some(t=>t.codec_type==='video'&&!t.disposition?.attached_pic&&t.width>0&&t.height>0)&&source==='video'
  if(source==='video'&&!video)throw Error('原件没有可用的视频画面，请核对后重新选择。')
  const audio=tracks.some(t=>t.codec_type==='audio')
  if(!video&&!audio)throw Error('未找到可用的视频或音轨。')
  const lines=[]
  if(sidecar){
   const parsed=subtitles(sidecar,duration)
   if(!parsed.length&&/-->/.test(sidecar))throw Error('未读到有效的字幕时间，请核对 SRT 或 VTT 格式与视频时长。')
   lines.push(...(parsed.length?parsed.map(l=>({...l,kind:'补充字幕'})):plain(sidecar,'补充文稿')))
  }
  if(!lines.length&&tracks.some(t=>t.codec_type==='subtitle')){
   progress('读取内嵌字幕')
   const s=await convert(['-map','0:s:0','-f','srt','pipe:1']).catch(()=>'')
   lines.push(...subtitles(s,duration))
  }
  if(lines.length&&!extraFrames)ocr=false
  if(ocr||!lines.length&&audio)await setup
  signal?.throwIfAborted()
  if(!lines.length&&audio){
   const installed=capabilities.languages.some(x=>x.toLowerCase().startsWith(lang.slice(0,2)))
   if(installed||transcribe){
    progress('提取音轨并转写')
    const wav=path.join(tmp,'speech.wav')
    if(installed){
     try{
      await convert(['-vn','-map','0:a:0','-ac','1','-ar','16000','-t',String(duration),'-y',wav],120000)
      const records=await run(['speech',wav,lang],signal,240000)
      lines.push(...phrases(records,duration))

     }catch{notes.push('本机语音转写未完成。')}
    }
    if(!lines.length&&transcribe){
     const mp3=path.join(tmp,'audio.mp3')
     await convert(['-vn','-map','0:a:0','-t',String(duration),'-ac','1','-ar','16000','-b:a','48k','-y',mp3],90000)
     const voice=await fsp.readFile(mp3)
     if(voice.length>23*1024*1024)throw Error('音轨超出转写上限，请先缩短素材。')
     const output=await transcribe(voice)
     lines.push(...output.filter(x=>x.start==null||x.start>=0&&x.start<duration&&x.end>x.start).map(x=>x.end?{...x,end:Math.min(duration,x.end)}:x))
    }
   }else notes.push('没有匹配的本机语音模型，未读取讲解音轨。可补字幕，或按需配置语音 API。')
  }
  signal?.throwIfAborted()
  if(video&&(ocr&&binary||visual)){
   progress('核对画面文字和时间点')
   const interval=Math.max(2,duration/12)
   // Sample at most twelve frames, seeking on input even for long lessons.
   const times=Array.from({length:Math.min(12,Math.ceil(duration/interval))},(_,i)=>Math.floor(i*interval*1000)/1000)
   const frames=[]
   for(const t of times){
    signal?.throwIfAborted()
    const jpg=path.join(tmp,'frame-'+frames.length+'.jpg')
    await cmd(tools.ffmpeg,['-nostdin','-ss',String(t),...args,'-map','0:v:0','-frames:v','1','-vf','scale=min(1100\\,iw):-2','-q:v','3','-y',jpg],signal,14000).catch(()=>null)
    if(fs.existsSync(jpg))frames.push({jpg,t})
   }
   const seen=new Set()
   if(ocr&&binary){
    const reads=await images(frames.map(x=>x.jpg),signal)
    for(const [idx,raw] of reads.entries()){
     const value=space(raw,440),t=frames[idx]?.t
     if(value.length<3||seen.has(value)||t===undefined)continue
     seen.add(value)
     lines.push({kind:'画面文字',text:value,start:t,end:Math.min(duration,t+interval)})
    }
   }
   if(visual&&frames.length){
    const selected=frames.filter((x,i)=>i%Math.max(1,Math.ceil(frames.length/4))===0).slice(0,4)
    const observations=await visual(selected.map(x=>fs.readFileSync(x.jpg)))
    for(const o of observations){
     const t=selected[o.index]?.t
     if(t!==undefined)lines.push({kind:'视觉模型观察',text:o.point,start:t,end:Math.min(duration,t+interval)})
    }
   }
   notes.push('画面按时间抽样，共 '+frames.length+' 帧。要点需回看片段核实。')
  }
  return {duration,lines:lines.sort((a,b)=>(a.start??Infinity)-(b.start??Infinity)),notes}
 }
 async function match(lines,nodes,signal){
  await setup
  if(!capabilities.semantic||!lines.length||!nodes.length)return []
  const tmp=await fsp.mkdtemp(path.join(dir,'match-'))
  try{
   const input=path.join(tmp,'batch.json')
   await fsp.writeFile(input,JSON.stringify([lines,nodes]),{mode:0o600})
   return await run(['match',input],signal,20000).catch(()=>[])
  }finally{await fsp.rm(tmp,{recursive:true,force:true})}
 }
 // Dictation is ephemeral. Never create a resource, a queue job or an inbox entry.
 async function dictate(bytes,{signal,lang,transcribe}){
  if(!capabilities.ffmpeg)throw Error('本机缺少音频转换工具，请先使用文字输入。')
  const [kind,,type]=detect(bytes,'audio/webm')
  if(kind!=='audio'&&type!=='mp4')throw Error('请使用 WebM、MP3、M4A、OGG、FLAC 或 WAV 录音。')
  if(!transcribe){
   await setup
   if(!capabilities.languages.some(x=>x.toLowerCase().startsWith(lang.slice(0,2))))throw Error('本机未安装此语言的听写资源，请在语音输入设置中更换。')
  }
  signal.throwIfAborted()
  const tmp=await fsp.mkdtemp(path.join(os.tmpdir(),'mix-dictation-'))
  try{
   const source=path.join(tmp,'source'),wav=path.join(tmp,'speech.wav')
   await fsp.writeFile(source,bytes,{mode:0o600,signal})
   const convert=async args=>{
    try{await cmd(tools.ffmpeg,args,signal,20000)}
    catch{signal.throwIfAborted();throw Error('录音无法解码，请重新录制。')}
   }
   await convert([...input(source,type),'-vn','-map','0:a:0','-map_metadata','-1','-ac','1','-ar','16000','-t','92','-c:a','pcm_s16le',wav])
   const size=(await fsp.stat(wav)).size
   if(size<6400||size>32000*91+128)throw Error('请提供 1 至 90 秒的清晰语音。')
   let records
   if(transcribe){
    const mp3=path.join(tmp,'speech.mp3')
    await convert([...input(wav,'wav'),'-map_metadata','-1','-b:a','48k',mp3])
    records=await transcribe(await fsp.readFile(mp3))
   }else{
    try{records=await run(['speech',wav,lang],signal,90000)}
    catch{signal.throwIfAborted();throw Error('本机听写未完成，请检查语音设置或重试。')}
   }
   const value=records.map(r=>space(r.text)).filter(Boolean).join(lang==='zh-CN'?'':' ').trim()
   if(!value)throw Error('没有听清，请靠近麦克风再试一次。')
   if(value.length>2400)throw Error('转写超过 2400 字，请分次录入。')
   return value
  }finally{await fsp.rm(tmp,{recursive:true,force:true})}
 }
 return {capabilities,setup,images,pdf,av,match,dictate}
}
module.exports={createReaders,tools,cmd}
