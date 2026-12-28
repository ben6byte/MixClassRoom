'use strict'
// A public-domain teaching exercise, deliberately independent of the room, key store and file system.
// Uses a real, ephemeral loopback MCP listener so discovery, approval and calls use the same client.
const http=require('node:http')
const tool={name:'teaching_search',description:'从本机示例卡片检索教学材料。可试「轴线」「景别」「声音」。',
 annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false},
 inputSchema:{type:'object',properties:{keyword:{type:'string',description:'教学关键词'}},required:['keyword'],additionalProperties:false}}
const library=[
 '运动轴线与方向连续性。让同伴沿一条直线行走，从轴线同侧拍一个全景和一个近景，比较银幕运动方向。再到另一侧重拍，找出方向变化的剪切点。',
 '景别与情绪。用同一段表演分别拍全景和特写。全景呈现人物与环境的位置关系，特写保留眼神变化。请说出哪一个细节改变了你对人物的判断。',
 '声音与空间。先听脚步声判断距离，再看画面并检验判断。调整环境声和对白的响度，记录观众何时能稳定辨认台词。']
function demoServer(){
 const s=http.createServer(async(req,res)=>{
  if(req.method!=='POST'||req.headers.host!=='127.0.0.1:'+req.socket.localPort||req.url!=='/mcp'||req.headers.origin||req.headers.authorization){
   res.writeHead(403);return res.end()
  }
  try{
   let raw=''
   for await(const chunk of req){raw+=chunk.toString();if(raw.length>8192)throw Error()}
   const {jsonrpc,id,method,params}=JSON.parse(raw)
   if(jsonrpc!=='2.0')throw Error()
   const reply=result=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({jsonrpc,id,result}))}
   if(method==='initialize')return reply({protocolVersion:'2025-11-25',capabilities:{tools:{}},serverInfo:{name:'本机教学卡片',version:'1'}})
   if(method==='notifications/initialized'){res.writeHead(202);return res.end()}
   if(method==='tools/list')return reply({tools:[tool]})
   if(method==='tools/call'&&params.name===tool.name){
    const key=String(params.arguments.keyword||'').trim()
    const matches=library.filter(x=>key&&x.includes(key))
    return reply({isError:!matches.length,content:matches.map(text=>({type:'text',text}))})
   }
   throw Error()
  }catch{res.writeHead(400);res.end()}
 })
 return s
}
module.exports={demoServer}
