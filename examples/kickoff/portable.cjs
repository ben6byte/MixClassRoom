'use strict'
// Build only the same runtime shipped by the local demo. No install or server.
const {readFileSync,writeFileSync}=require('node:fs')
const {join}=require('node:path')
const read=name=>readFileSync(join(__dirname,name),'utf8')
function bundle(){
 const html=read('index.html')
  .replace('<link rel="stylesheet" href="./ui.css">',()=>'<meta name="mix-offline" content="1">\n<style>\n'+read('ui.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./atlas.css">',()=>'<style>\n'+read('atlas.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./library.css">',()=>'<style>\n'+read('library.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./forms.css">',()=>'<style>\n'+read('forms.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./design.css">',()=>'<style>\n'+read('design.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./teacher-nav.css">',()=>'<style>\n'+read('teacher-nav.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./brain.css">',()=>'<style>\n'+read('brain.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./lesson.css">',()=>'<style>\n'+read('lesson.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./roster.css">',()=>'<style>\n'+read('roster.css')+'\n</style>')
  .replace('<link rel="stylesheet" href="./studio.css">',()=>'<style>\n'+read('studio.css')+'\n</style>')
  .replace(/<script src="([^"]+)"><\/script>/g,(_,src)=>{
   if(!/^\.\/[a-z-]+\.js$/.test(src)&&src!=='../../docs/ui/lesson-043/src/art.js')throw Error('无法嵌入 '+src)
   return '<script>\n'+read(src).replace(/<\/script/gi,'<\\/script')+'\n</script>'
  })
 if(!html.includes('name="mix-offline"')||/<script src=|<link rel="stylesheet"/.test(html))throw Error('试用版引用了未打包的文件')
 return html
}
// The same HTML can be served to browsers that disallow file URLs. Listen
// only on loopback and never expose the surrounding folder or a file API.
function server(html=bundle()){
 return require('node:http').createServer((req,res)=>{
  const host='127.0.0.1:'+req.socket.localPort
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  if(req.headers.host!==host||(req.headers.origin&&req.headers.origin!=='http://'+host)){
   res.writeHead(403);return res.end()
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end()}
  if(!['/','/index.html'].includes(req.url)){res.writeHead(404);return res.end()}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
  res.end(req.method==='GET'?html:undefined)
 })
}
if(require.main===module){
 const target=process.argv[2]
 if(target==='--serve'){
  const port=Number(process.argv[3]??19089)
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('端口无效')
  const local=server()
  local.once('error',e=>{
   console.error(e.code==='EADDRINUSE'?'端口已占用。命令末尾加空格和 0 使用其他空闲端口。':'未能启动，请双击完整试用文件。')
   process.exitCode=1
  })
  local.listen(port,'127.0.0.1',()=>console.log('弥帧上课 · 本机单文件试用　http://127.0.0.1:'+local.address().port+'/　请保留本窗口。按 Ctrl+C 关闭。'))
 }else{
  if(!target?.endsWith('.html'))throw Error('请指定新的 .html 试用文件路径')
  writeFileSync(target,bundle(),{flag:'wx'})
 }
}
module.exports={bundle,server}
