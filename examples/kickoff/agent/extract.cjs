'use strict'
const {createHash}=require('node:crypto')
const {sourceURL}=require('./net.cjs')
const hash=x=>createHash('sha256').update(x).digest('hex')
const text=(s,max=12000)=>typeof s==='string'?s.normalize('NFC').replace(/[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').trim().slice(0,max):''
const space=(s,n=400)=>text(s,n*2).replace(/\s+/g,' ').slice(0,n)
const entities={nbsp:' ',amp:'&',gt:'>',lt:'<',quot:'"',apos:"'",ndash:'–',mdash:'—',hellip:'…',ldquo:'“',rdquo:'”'}
function decode(s){
 return s.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,(whole,k)=>{
  if(k[0]!=='#')return Object.hasOwn(entities,k)?entities[k]:whole
  const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1))
  return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):''
 })
}
const stripped=s=>decode(s.replace(/<[^>]{0,6000}>/g,' ')).replace(/[ \t]+/g,' ').trim()
function plain(s,kind='原文'){
 const lines=[]
 for(const paragraph of text(s,150000).split(/\r?\n/)){
  const p=space(paragraph,9000)
  if(!p)continue
  for(let i=0;i<p.length&&lines.length<180;i+=450)lines.push({text:p.slice(i,i+450),kind,part:lines.length+1})
  if(lines.length>=180)break
 }
 return lines
}
function attribute(tag,name){
 const m=tag.match(new RegExp('\\s'+name+'\\s*=\\s*(?:"([^"]*)"|'+"'([^']*)'"+'|([^\\s>]+))','i'))
 return m?decode(m[1]??m[2]??m[3]??''):''
}
// Deliberately extract inert text and a small set of media links. Never serve or execute HTML.
function article(raw,origin){
 const title=space(stripped(raw.match(/<title\b[^>]*>([^<]{1,600})/i)?.[1]||''),90)
 let main=raw.replace(/<!--[\s\S]*?-->/g,' ')
 for(const t of ['script','style','noscript','head','iframe','svg','template','nav','footer','aside','form']){
  main=main.replace(new RegExp('<'+t+'\\b[^>]*>[\\s\\S]*?<\\/'+t+'\\s*>','gi'),' ')
 }
 main=main.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||main.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||main
 const images=[],media=[]
 for(const [tag,kind] of main.matchAll(/<(img|video|source)\b[^>]{1,4096}>/ig)){
  const src=attribute(tag,'src')||attribute(tag,'data-src')
  if(!src||!origin)continue
  try{
   const u=sourceURL(new URL(src,origin).href)
   const image=kind.toLowerCase()==='img'
   if(image&&images.length<5&& !images.some(a=>a.url===u.href)&& !/pixel|tracker|tracking|icon[./]|spacer\.gif/i.test(u.pathname))
    images.push({url:u.href,caption:space(attribute(tag,'alt'),200)})
   else if(!image&&/\.(mp4|mov|webm|m4v)$/i.test(u.pathname)&&!media.includes(u.href))media.push(u.href)
  }catch{}
 }
 const lines=plain(stripped(main.replace(/\r?\n/g,' ').replace(/<\/?(?:h[1-6]|p|li|article|div|blockquote|section|tr|br|figcaption)\b[^>]*>/gi,'\n')),'网页')
 // Structured public video references are data, never execute page code.
 const include=src=>{
  if(!origin||typeof src!=='string'||!src.trim()||src.length>290||media.length>=8)return
  try{
   const u=sourceURL(new URL(src,origin).href)
   if(u.href!==origin&&!media.includes(u.href))media.push(u.href)
  }catch{}
 }
 for(const [tag] of raw.matchAll(/<meta\b[^>]{1,1600}>/ig)){
  if(/^og:video(?::secure_url|:url)?$/i.test(attribute(tag,'property')))include(attribute(tag,'content'))
 }
 for(const [,tag,doc] of raw.matchAll(/(<script\b[^>]{0,800}>)([\s\S]*?)<\/script\s*>/ig)){
  if(doc.length>65536||attribute(tag,'type').toLowerCase()!=='application/ld+json')continue
  try{
   const data=JSON.parse(doc)
   const entries=Array.isArray(data)?data:Array.isArray(data?.['@graph'])?data['@graph']:[data]
   for(const obj of entries.slice(0,30))if(obj?.['@type']==='VideoObject')include(obj.contentUrl)
  }catch{}
 }
 return {title,lines,images,media}
}
function detect(buf,type='',name=''){
 if(!Buffer.isBuffer(buf)||!buf.length)throw Error('来源没有可用内容。')
 const sig=buf.subarray(0,16).toString('hex'),brand=buf.toString('ascii',4,8),t=type.split(';')[0].trim().toLowerCase()
 if(sig.startsWith('89504e470d0a1a0a'))return ['image','image/png','png']
 if(sig.startsWith('ffd8ff'))return ['image','image/jpeg','jpg']
 if(/^47494638(37|39)61/.test(sig))return ['image','image/gif','gif']
 if(sig.startsWith('52494646')&&sig.slice(16,24)==='57454250')return ['image','image/webp','webp']
 if(brand==='ftyp'&&/heic|heix|mif1|avif/.test(buf.toString('ascii',8,12)))return ['image','image/heic','heic']
 if(brand==='ftyp'&&(t==='audio/mp4'||/M4A |M4B /.test(buf.toString('ascii',8,12))))return ['audio','audio/mp4','m4a']
 if(['ftyp','moov','mdat','wide'].includes(brand))return ['video','video/mp4','mp4']
 if(sig.startsWith('1a45dfa3'))return t==='audio/webm'?['audio','audio/webm','webm']:['video','video/webm','webm']
 if(/^494433|^ff(fb|f3|f2)/.test(sig))return ['audio','audio/mpeg','mp3']
 if(sig.startsWith('52494646')&&sig.slice(16,24)==='57415645')return ['audio','audio/wav','wav']
 if(sig.startsWith('664c6143'))return ['audio','audio/flac','flac']
 if(sig.startsWith('4f676753'))return ['audio','audio/ogg','ogg']
 if(sig.startsWith('25504446'))return ['pdf','application/pdf','pdf']
 if(buf.length<=3*1024*1024&&!buf.includes(0)){
  const snippet=buf.toString('utf8',0,1000)
  if(['text/html','application/xhtml+xml'].includes(t)||/<(html|!doctype html|article|head|body)\b/i.test(snippet))return ['article','text/plain','txt']
  if(/^text\/(plain|markdown|vtt|csv)|^application\/(x-subrip|vtt)/.test(t)||/\.(md|txt|srt|vtt|csv)$/i.test(name))return ['text','text/plain','txt']
 }
 throw Error('暂不支持这种原件。可换用 MP4、常见图片、PDF、文本或公开图文。')
}
function readText(buf,type=''){
 const meta=buf.toString('latin1',0,1200)
 const enc=(type+' '+meta).match(/charset\s*=\s*["']?([\w-]+)/i)?.[1]
 return new TextDecoder(/^(gbk|gb2312|gb18030)$/i.test(enc)?'gb18030':/big5/i.test(enc)?'big5':'utf-8').decode(buf)
}
const sec=t=>t.replace(',','.').split(':').reduce((x,n)=>x*60+Number(n),0)
function subtitles(raw,duration){
 const lines=[]
 for(const block of String(raw).replace(/\r/g,'').split(/\n[ \t]*\n/)){
  const m=block.match(/(?:^|\n)\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{1,2}:\d{2}[.,]\d{1,3})[^\n]*\n([\s\S]+)/)
  if(!m)continue
  const start=sec(m[1]),end=Math.min(sec(m[2]),duration||Infinity),value=space(stripped(m[3]),450)
  if(start>=0&&end>start&&value)lines.push({kind:'字幕',start,end,text:value})
  if(lines.length>=900)break
 }
 return lines
}
const core=['knowledge','skill','course','value','quality']
const chunks=s=>String(s||'').normalize('NFKC').toLowerCase().match(/[\u3400-\u9fff]{2,}|[a-z0-9]{2,}/g)||[]
function units(s){
 const set=new Set()
 for(const part of chunks(s)){
  if(!/^[\u3400-\u9fff]/.test(part)){set.add(part);continue}
  for(let j=0;j<part.length-1;j++)set.add(part.slice(j,j+2))
 }
 return [...set].filter(v=>!['如何','可以','我们','通过','使用','老师','学生','教学','一个','课程','内容','自己','进行','视频','示例','材料','根据','什么','需要','课次'].includes(v))
}
function recommendations(nodes,content){
 const material=new Set(units(content))
 return nodes.filter(n=>core.includes(n.kind)).map(n=>{
  const keys=units(n.title)
  const hit=keys.filter(k=>material.has(k))
  const score=hit.length/Math.sqrt(keys.length||1)+(content.includes(n.title)&&n.title.length>=2?3:0)
  const phrases=[]
  for(const term of hit){
   const tail=phrases.at(-1),merged=tail?.slice(-1)===term[0]?tail+term.slice(1):''
   if(merged&&content.includes(merged)&&n.title.includes(merged))phrases[phrases.length-1]=merged
   else phrases.push(term)
  }
  return {id:n.id,score,reason:'材料中出现「'+phrases.slice(0,3).join('、')+'」',kind:n.kind}
 }).filter(x=>x.score>.41).sort((a,b)=>b.score-a.score).slice(0,5)
}
function rank(lines,focus='',max=4){
 const counts=new Map(),q=new Set(units(focus))
 const candidates=lines.map((x,i)=>{
  const terms=units(x.text)
  for(const term of terms)counts.set(term,(counts.get(term)||0)+1)
  return {terms,x,i}
 })
 const seen=new Set(),selected=[]
 for(const o of candidates){
  const {x,terms}=o,score=terms.reduce((n,t)=>n+(q.has(t)?9:0)+Math.min(3,(counts.get(t)-1)*.65),0)
  o.score=score/Math.sqrt(terms.length||1)+(/原理|方法|关键|应当|注意|区别|需要|避免|因此|首先|确认|检查|判断|原因|因为|如果|步骤|表示|结论/.test(x.text)?2.1:0)
    +(x.text.length>9?.65:0)-(x.text.length<5?2:0)-(/登录|下载客户端|版权所有|隐私政策|广告|订阅|点击关注|扫码|Cookie|下一篇/i.test(x.text)?8:0)
 }
 for(const {i,x,terms} of candidates.sort((a,b)=>b.score-a.score||a.i-b.i)){
  if(!x.text||seen.has(x.text)||selected.some(k=>terms.length&&terms.filter(t=>k.terms.includes(t)).length/terms.length>.86))continue
  seen.add(x.text)
  selected.push({index:i,terms,point:space(x.text,240)})
  if(selected.length>=max)break
 }
 return selected.sort((a,b)=>a.index-b.index).map(({index,point})=>({index,point}))
}
function validatePoints(raw,allowed){
 const v=typeof raw==='string'?JSON.parse(raw.replace(/^\s*\x60{3}(?:json)?|\x60{3}\s*$/gi,'')):raw
 if(!Array.isArray(v?.points))throw Error('模型未返回知识点列表。')
 const points=v.points.filter(p=>p&&Number.isInteger(p.index)&&allowed.includes(p.index)&&space(p.point)).slice(0,8).map(p=>({index:p.index,point:space(p.point,240)}))
 if(!points.length)throw Error('模型的依据编号无效，请用本地摘录或重新整理。')
 return points
}
module.exports={hash,text,space,decode,plain,article,detect,readText,subtitles,rank,recommendations,validatePoints,core,units}
