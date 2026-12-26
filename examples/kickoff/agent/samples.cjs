'use strict'
// Original tiny lesson samples built locally, with real timestamps and embedded captions.
const {tools,cmd}=require('./media.cjs')
const path=require('node:path'),fs=require('node:fs/promises')
const {hash}=require('./extract.cjs')
const text=[
 ['方向变化','两个镜头中的人物运动方向反转，能否判断人物折返？','先描述镜头中看得见的变化'],
 ['核对镜像','检查原片招牌是否被水平翻转，排除素材镜像。','先找招牌、门牌等固定参照物'],
 ['判断越轴','画出运动轴线，核对两个机位的拍摄侧，判断方向连续性。','同一运动，换侧拍摄时方向可能反转'],
 ['动手复剪','选择机位与复剪动作时，先比较两个版本，再说明取舍。','用原片和机位图说明你的判断']
]
const article='<article><h1>镜头里的方向连续性</h1><p>运动轴线是沿主体运动方向延伸的假想直线。它可以帮助导演在机位图上判断拍摄侧。</p><p>遇到方向突然反转时，先看原片招牌是否被水平翻转，排除素材镜像，再检查机位与运动轴线的关系。</p><p>练习时保留两版机位图，选择机位与复剪动作后，标出修改位置，向同伴解释选择依据。</p><p>职业规范要求剪辑尊重人物原意。改变镜头次序后，需要对照原片检查含义是否改变。</p></article>'
const sec=n=>'00:00:'+String(n).padStart(2,'0')+',000'
const captions=text.map((x,i)=>String(i+1)+'\n'+sec(i*4)+' --> '+sec(i*4+4)+'\n'+x[1]).join('\n\n')+'\n'
const result={video:{name:'转角书屋 · 先查镜像再判断越轴',format:'video/mp4',ext:'mp4'},article:{name:'镜头里的方向连续性',format:'text/html',ext:'html'},photo:{name:'运动轴线 · 机位笔记',format:'image/png',ext:'png'}}
async function buildSamples(dir){
 await fs.mkdir(dir,{recursive:true,mode:0o700})
 const source=hash(article+captions).slice(0,12)
 const output=Object.fromEntries(Object.entries(result).map(([k,v])=>[k,{...v,file:path.join(dir,source+'.'+v.ext)}]))
 await fs.writeFile(output.article.file,article)
 if(!tools.ffmpeg)return {article:output.article}
 const filter=[]
 const font=process.platform==='darwin'?'fontfile=/System/Library/Fonts/STHeiti Medium.ttc:':''
 const draw=(s,x,y,size,tone,when='')=>'drawtext='+font+'text=\''+s+'\':x='+x+':y='+y+':fontsize='+size+':fontcolor=0x'+tone+(when?":enable='"+when+"'":'')
 filter.push('drawbox=x=50:y=54:w=8:h=32:color=0x57DFCB:t=fill',draw('微电影编导     /     转角书屋',78,59,24,'BED8FF'))
 text.forEach(([title,desc,note],i)=>{
  const when='between(t,'+i*4+','+(i+1)*4+')'
  filter.push(draw('0'+(i+1)+'   '+title,54,132,52,'FFFFFF',when),draw(desc,56,225,26,'D6E6FF',when),draw(note,56,421,28,'79EBD4',when))
 })
 filter.push('drawbox=x=56:y=327:w=806:h=3:color=0x719ACB:t=fill',draw('A    走向书屋',58,280,24,'FFFFFF'),
  draw('机位 1',146,349,22,'82B8FF'),draw('机位 2',594,349,22,'82B8FF'),draw('B    进入画面',685,280,24,'FFFFFF'),
  'drawbox=x=282:y=297:w=288:h=4:color=0x59DFCB:t=fill','drawbox=x=570:y=289:w=20:h=20:color=0x59DFCB:t=fill')
 const base=['-nostdin','-loglevel','error','-f','lavfi','-i','color=c=0x122A48:s=960x540:d=16:r=10']
 const srt=path.join(dir,source+'.srt')
 await fs.writeFile(srt,captions)
 try{
  await cmd(tools.ffmpeg,[...base,'-vf',filter.join(','),'-frames:v','1','-y',output.photo.file])
 }catch{delete output.photo}
 const args=[...base,'-i',srt,'-map','0:v:0','-map','1:s:0','-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p','-c:s','mov_text','-metadata:s:s:0','language=zho','-movflags','+faststart','-y',output.video.file]
 try{
  if(!output.photo)throw Error()
  await cmd(tools.ffmpeg,[...args.slice(0,-2),'-vf',filter.join(','),...args.slice(-2)])
 }catch{
  try{await cmd(tools.ffmpeg,args)}catch{delete output.video}
 }
 return output
}
module.exports={buildSamples,captions}
