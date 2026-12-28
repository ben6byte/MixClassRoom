'use strict'
// Consume completed mix-download-skill exports, never its account or browser.
// The directory is fixed by the private profile, not a path sent by the client.
const fs=require('node:fs'),path=require('node:path'),fsp=fs.promises
const {channelId,workBuddyFile}=require('../brain-store.js')
const {detect}=require('./extract.cjs')
const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
const manifest='原始数据.json'
function receiver(root,limit){
 const base=fs.realpathSync(root)
 function folder(url){
  const id=channelId(url)
  if(!id)throw Error('仅视频号链接可以接收对应案例。')
  return path.join(base,'workbuddy',id)
 }
 function ensure(url){
  const dir=folder(url)
  for(const item of [path.dirname(dir),dir]){
   try{fs.mkdirSync(item,{mode:0o700})}catch(e){if(e.code!=='EEXIST')throw e}
   const st=fs.lstatSync(item)
   if(!st.isDirectory()||st.isSymbolicLink()||fs.realpathSync(item)!==item)throw Error('接收目录不可用，请直接选择视频文件。')
  }
  return dir
 }
 async function read(dir,name,max){
  const target=path.join(dir,name)
  if(await fsp.realpath(target)!==target)throw Error('不能从快捷方式接收原片。')
  const f=await fsp.open(target,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
  try{
   const a=await f.stat()
   if(!a.isFile()||a.nlink!==1||!a.size||a.size>max)throw Error(a.size>max?'案例文件超过本机大小限制。':'请等待案例写入完成。')
   const buf=Buffer.alloc(a.size)
   let offset=0
   while(offset<a.size){
    const {bytesRead}=await f.read(buf,offset,a.size-offset,offset)
    if(!bytesRead)throw Error('文件正在更新。')
    offset+=bytesRead
   }
   const b=await f.stat()
   if(b.size!==a.size||b.mtimeMs!==a.mtimeMs||b.ctimeMs!==a.ctimeMs||await fsp.realpath(target)!==target)
    throw Error('文件正在更新。')
   return {buf,stamp:[a.ino,a.size,a.mtimeMs,a.ctimeMs].join('-')}
  }finally{await f.close()}
 }
 async function load(url,skip){
  let message='尚未收到与分享编号匹配的 WorkBuddy 原片。'
  try{
   const dir=ensure(url)
   const data=await read(dir,manifest,2*1024*1024)
   const name=workBuddyFile(JSON.parse(data.buf.toString()),url)
   const st=await fsp.lstat(path.join(dir,name))
   const stamp=data.stamp+'-'+[st.ino,st.size,st.mtimeMs,st.ctimeMs].join('-')
   if(skip===stamp)return {message:'上次的原片未通过校验，请更换文件。'}
   const video=await read(dir,name,limit)
   if(data.stamp+'-'+video.stamp!==stamp||(await read(dir,manifest,2*1024*1024)).stamp!==data.stamp)
    throw Error('请等待案例写入完成。')
   if(detect(video.buf,'video/mp4',name)[0]!=='video')throw Error('案例中缺少有效的视频文件。')
   return {buf:video.buf,stamp}
  }catch(e){
   if(/^[\u4e00-\u9fff]/.test(e.message))message=e.message
   else if(e.code!=='ENOENT')message='案例尚未就绪，请核对原始数据和视频文件。'
   return {message}
  }
 }
 return {folder,load}
}
module.exports={receiver}
