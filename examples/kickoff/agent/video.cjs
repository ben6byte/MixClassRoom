'use strict'
const {randomUUID}=require('node:crypto')
const {hash,article,detect,readText}=require('./extract.cjs')
const {channelId,videoURL,splitLink}=require('../brain-store.js')
const {sourceURL}=require('./net.cjs')
const shareKey=url=>channelId(url)?'sph:'+channelId(url):url
const isShare=url=>!!channelId(url)||!!url&&new URL(url).hostname==='channels.weixin.qq.com'
function sourceFromNote(remark){
 const {url}=splitLink(remark)
 return videoURL(url)?sourceURL(url).href:''
}
function waitForVideo(r,stage){
 Object.assign(r,{status:'waiting',target:'video',format:'视频',stage:stage||'等待原片',storedAt:undefined,
  duration:undefined,assets:[],lines:[],points:[],matched:[],autoIds:[],grounded:undefined,hints:[],notes:[],
  graphMethod:undefined,method:undefined,memory:undefined,model:false})
 return r
}
// An old text fallback had a literal copy of the note as its only "original".
// Keep that blob and the original note privately. Invalidate stale review dialogs.
function repair(r){
 if(r.sample||!['ready','failed','manual','paused'].includes(r.status)||r.assets.some(a=>a.kind==='video'))return
 const note=r.remark||''
 if(!r.url&&!(r.assets.length===1&&r.assets[0].kind==='text'&&r.assets[0].key===hash(note)))return
 let url
 try{url=r.url?sourceURL(r.url).href:sourceFromNote(note)}catch{return}
 if(!videoURL(url))return
 const id=channelId(url)
 const title=id&&[url,new URL(url).hostname,note.split('\n')[0]].includes(r.title)&&/^https?:|^weixin\.qq|^channels\.weixin\./i.test(r.title)?
  '微信视频号 · '+id:r.title
 return waitForVideo({...r,source:url,url,title,rev:r.rev+1,ticket:randomUUID(),savedInputs:[...r.savedInputs||[],...r.assets]})
}
// Only retain video bytes. HTML, titles, captions and thumbnail responses are
// never original video evidence. A replacement URL is transient, not persisted.
async function downloadVideo(url,fetchAllowed,options,progress,direct=false){
 if(isShare(url))throw Error('请接收与该视频号匹配的原片。')
 const get=async address=>{
  const raw=await fetchAllowed(address,options)
  const type=raw.headers['content-type']||'',name=new URL(raw.url).pathname
  return {data:raw.data,type,name,url:raw.url,kind:detect(raw.data,type,name)[0]}
 }
 const result=await get(url)
 if(result.kind==='video')return result
 if(!direct&&result.kind==='article'){
  const media=article(readText(result.data,result.type),result.url).media
  const candidate=media.find(item=>!isShare(item))
  if(candidate){
   progress('下载网页中的视频')
   const video=await get(candidate)
   if(video.kind==='video')return video
  }
 }
 throw Error(direct?'补充的地址没有返回视频文件。':'网页未提供可直接保存的视频。')
}
module.exports={sourceFromNote,shareKey,isShare,repair,waitForVideo,downloadVideo}
