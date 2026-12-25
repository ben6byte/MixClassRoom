'use strict'
// Browser-only import and export of classroom standard text. Does not send files.
;(function(global){
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true})
const escape=v=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]))
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const word='http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const sheet='http://schemas.openxmlformats.org/spreadsheetml/2006/main'
function assert(ok,msg){if(!ok)throw Error(msg)}
function join(chunks){
 const data=new Uint8Array(chunks.reduce((n,q)=>n+q.length,0))
 let i=0
 for(const c of chunks){data.set(c,i);i+=c.length}
 return data
}
function fields(...pairs){
 const out=new Uint8Array(pairs.reduce((n,entry)=>n+entry[0],0)),v=new DataView(out.buffer)
 let i=0
 for(const [size,value] of pairs){if(size===2)v.setUint16(i,value,true);else v.setUint32(i,value,true);i+=size}
 return out
}
function checksum(data){
 let value=0xffffffff
 for(const byte of data){
  value^=byte
  for(let i=0;i<8;i++)value=(value>>>1)^((value&1)?0xedb88320:0)
 }
 return (value^0xffffffff)>>>0
}
// Office Open XML uses ZIP. Store the generated XML without compression.
function pack(files){
 const chunks=[],directory=[]
 let offset=0
 for(const [name,text] of Object.entries(files)){
  const path=enc.encode(name),content=text instanceof Uint8Array?text:enc.encode(text)
  const meta=[[2,20],[2,0x800],[2,0],[2,0],[2,33],[4,checksum(content)],[4,content.length],[4,content.length],[2,path.length],[2,0]]
  const header=fields([4,0x04034b50],...meta)
  chunks.push(header,path,content)
  directory.push(fields([4,0x02014b50],[2,20],...meta,[2,0],[2,0],[2,0],[4,0],[4,offset]),path)
  offset+=header.length+path.length+content.length
 }
 const end=join(directory),n=Object.keys(files).length
 return join([...chunks,end,fields([4,0x06054b50],[2,0],[2,0],[2,n],[2,n],[4,end.length],[4,offset],[2,0])])
}
async function documentBytes(data){
 const v=new DataView(data.buffer,data.byteOffset,data.byteLength)
 const u32=p=>v.getUint32(p,true),u16=p=>v.getUint16(p,true)
 let end=data.length-22
 while(end>=0&&end>=data.length-65557&&u32(end)!==0x06054b50)end--
 assert(end>=0&&end>=data.length-65557,'无法识别 Word 文档。')
 const count=u16(end+10),limit=4*1024*1024
 assert(count<4096,'文档包含过多部件，请改用文本。')
 let p=u32(end+16)
 for(let i=0;i<count;i++){
  assert(u32(p)===0x02014b50,'文档目录不完整。')
  const name=dec.decode(data.subarray(p+46,p+46+u16(p+28)))
  if(name==='word/document.xml'){
   const at=u32(p+42),length=u32(p+20),size=u32(p+24),method=u16(p+10)
   assert(!(u16(p+8)&1)&&u32(at)===0x04034b50,'请使用普通 Word 文档。')
   const start=at+30+u16(at+26)+u16(at+28)
   assert(length<=data.length-start&&size<=limit,'正文太长或文档不完整，请择段导入。')
   const raw=data.subarray(start,start+length)
   let out=raw
   if(method===8){
    const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
    const reader=stream.getReader(),parts=[]
    let total=0
    for(;;){
     const item=await reader.read()
     if(item.done)break
     total+=item.value.length
     if(total>limit||total>size){await reader.cancel();throw Error('正文超出本机处理范围。')}
     parts.push(item.value)
    }
    out=join(parts)
   }else assert(method===0,'暂不支持这种 Word 文件。')
   assert(out.length===size&&checksum(out)===u32(p+16),'文档正文不完整。')
   return dec.decode(out)
  }
  p+=46+u16(p+28)+u16(p+30)+u16(p+32)
 }
 throw Error('未找到正文，请选择 DOCX 文档。')
}
async function read(file){
 assert(file.size>0&&file.size<=6*1024*1024,'请选择 6 MB 以内的非空文件。')
 const suffix=file.name.split('.').at(-1).toLowerCase()
 assert(['docx','json','txt','md'].includes(suffix),'支持普通 DOCX、文本、Markdown 或本机导出的 JSON。')
 const bytes=new Uint8Array(await file.arrayBuffer())
 let text
 if(suffix==='docx'){
  const source=await documentBytes(bytes)
  assert(!/<!DOCTYPE|<!ENTITY/i.test(source),'请选择普通 Word 文档。')
  const doc=new DOMParser().parseFromString(source,'application/xml')
  assert(!doc.querySelector('parsererror'),'无法读取文档段落。')
  text=Array.from(doc.getElementsByTagNameNS(word,'p'),p=>Array.from(p.getElementsByTagNameNS(word,'t'),t=>t.textContent).join('')).join('\n')
 }else{
  try{text=dec.decode(bytes)}catch{throw Error('请使用 UTF-8 文字文件。')}
  if(suffix==='json'){
   let q
   try{q=JSON.parse(text)}catch{throw Error('请使用从本工具导出的标准 JSON。')}
   assert(Array.isArray(q?.rows)&&q.rows.every(r=>typeof r?.label==='string'&&typeof r.body==='string'),'没有找到有效的小节。')
   assert(q.rows.every(r=>!('modules' in r)||(Array.isArray(r.modules)&&r.modules.every(m=>typeof m?.title==='string'&&typeof m.mode==='string'))),'请检查教学模块格式。')
   text=q.rows.map((r,i)=>(i+1)+'. '+r.label+'\n'+printable(r)).join('\n')
  }
 }
 assert(text.trim()&&text.length<=24000,'请使用 1 至 24000 字的有效文字，过长时分节导入。')
 return text
}
function markup(q){
 const e=escape
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>'+e(q.course)+' · '+e(q.version)+'</title>'+
  '<style>@page{size:A4;margin:22mm}body{max-width:45em;margin:3em auto;font:16px/1.7 system-ui;color:#18233e;padding:0 1em}h1{font-size:26px}h2{break-after:avoid;font-size:19px;margin-top:1.6em}p{white-space:pre-wrap;overflow-wrap:anywhere}small{color:#556a88}@media print{body{margin:0}}</style><body><h1>'+e(q.course)+'</h1><small>'+e(q.version)+'</small>'+
  q.rows.map((r,i)=>'<h2>'+(i+1)+'. '+e(r.label)+'</h2><p>'+e(r.body)+'</p>').join('')+'</body></html>'
}
function baseFiles(path,parts){
 const types=Object.entries(parts).map(([part,type])=>'<Override PartName="/'+part+'" ContentType="application/vnd.openxmlformats-officedocument.'+type+'+xml"/>').join('')
 return {'[Content_Types].xml':xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+types+'</Types>',
  '_rels/.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+office+'/officeDocument" Target="'+path+'"/></Relationships>'}
}
function wordDocument(q){
 const line=(text,size,bold=false)=>'<w:p><w:pPr>'+(bold?'<w:keepNext/>':'')+'<w:spacing w:after="120" w:line="350" w:lineRule="auto"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:eastAsia="宋体"/><w:sz w:val="'+size+'"/>'+(bold?'<w:b/>':'')+'</w:rPr><w:t xml:space="preserve">'+escape(text)+'</w:t></w:r></w:p>'
 const body=line(q.course,36,true)+line(q.version,21)+q.rows.map((r,i)=>line((i+1)+'. '+r.label,28,true)+r.body.split(/\r?\n/).map(t=>line(t,23)).join('')).join('')
 const path='word/document.xml'
 return pack({...baseFiles(path,{[path]:'wordprocessingml.document.main'}),[path]:xml+'<w:document xmlns:w="'+word+'"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1230" w:right="1220" w:bottom="1230" w:left="1220" w:header="710" w:footer="710" w:gutter="0"/></w:sectPr></w:body></w:document>'})
}
function excelDocument(q){
 const table=[['课程',q.course,'版本',q.version],['序号','小节','目标节','正文'],...q.rows.map((r,i)=>[String(i+1),r.label,r.objective?'是':'',r.body])]
 // Inline text cells keep leading punctuation and numbers as written.
 const rows=table.map((cells,i)=>'<row r="'+(i+1)+'">'+cells.map((t,j)=>'<c r="'+String.fromCharCode(65+j)+(i+1)+'" t="inlineStr"><is><t xml:space="preserve">'+escape(t)+'</t></is></c>').join('')+'</row>').join('')
 const path='xl/workbook.xml',first='xl/worksheets/sheet1.xml'
 return pack({...baseFiles(path,{[path]:'spreadsheetml.sheet.main',[first]:'spreadsheetml.worksheet'}),
  [path]:xml+'<workbook xmlns="'+sheet+'" xmlns:r="'+office+'"><sheets><sheet name="课程标准" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  [first]:xml+'<worksheet xmlns="'+sheet+'"><cols><col min="1" max="1" width="10" customWidth="1"/><col min="2" max="2" width="34" customWidth="1"/><col min="3" max="3" width="10" customWidth="1"/><col min="4" max="4" width="94" customWidth="1"/></cols><sheetData>'+rows+'</sheetData></worksheet>'})
}
const publicModule=m=>Object.fromEntries(['title','mode','job','task','evidence','hours'].filter(k=>m[k]!==undefined).map(k=>[k,m[k]]))
function printable(row){
 return row.body+(row.modules?.length?'\n教学模块\n'+row.modules.map((q,i)=>(i+1)+'. '+q.title+' · '+[q.job,q.task,q.mode,q.hours?q.hours+' 学时':'',q.evidence].filter(Boolean).join(' · ')).join('\n'):'')
}
function make(source,format){
 const q={course:source.course,version:source.version,rows:source.rows.map(r=>({label:r.label,body:format==='json'?r.body:printable(r),objective:!!r.objective,...(format==='json'&&r.analysis?{analysis:true}:{}),...(format==='json'&&r.modules?{modules:r.modules.map(publicModule)}:{})}))}
 const types={md:'text/markdown;charset=utf-8',html:'text/html;charset=utf-8',json:'application/json;charset=utf-8',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}
 assert(Object.hasOwn(types,format),'请检查导出格式。')
 const md=v=>String(v).replace(/([\\#*_\[\]`!|])/g,'\\$1').replace(/</g,'&lt;').replace(/>/g,'&gt;')
 const content=format==='docx'?wordDocument(q):format==='xlsx'?excelDocument(q):format==='html'?markup(q):format==='json'?JSON.stringify(q,null,2):
  '# '+md(q.course)+'\n\n'+md(q.version)+'\n\n'+q.rows.map((r,i)=>'## '+(i+1)+'. '+md(r.label)+'\n\n'+md(r.body)).join('\n\n')+'\n'
 return new Blob([content],{type:types[format]})
}
const api={read,make,pack,baseFiles,xml,escape,word,sheet,office,html:q=>markup({...q,rows:q.rows.map(r=>({...r,body:printable(r)}))})}
if(typeof module==='object'&&module.exports)module.exports=api
else global.StandardFiles=api
})(globalThis)
