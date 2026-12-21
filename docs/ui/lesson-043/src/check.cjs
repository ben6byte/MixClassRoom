const fs=require('fs'),path=require('path'),base=path.join(__dirname,'..'),tmp=path.resolve(base,'.checks')
fs.mkdirSync(tmp,{recursive:true})
const {chromium}=require('playwright')
const url=require('url').pathToFileURL(path.join(base,'index.html')).href
async function start(test,dim={width:1450,height:960}){
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true})
 try{const page=await browser.newPage({viewport:dim,deviceScaleFactor:1});page.on('pageerror',e=>console.error(e));await page.goto(url);await test(page,browser)}finally{await browser.close()}
}
module.exports={start,url,base,tmp,fs,path}
if(require.main===module)start(async p=>{
console.log(await p.evaluate(()=>({duration:cursor,mobiles:Object.keys(ph).length,unused:Object.keys(ph).filter(v=>!chapters.flatMap(c=>c.phones).includes(v))})))
await p.evaluate(()=>{byId('app').innerHTML='<div style="display:flex;gap:25px;padding:24px;flex-wrap:wrap">'+Object.keys(ph).map(k=>'<div data-id="'+k+'">'+phone(k)+'</div>').join('')+'</div>'})
console.log('溢出',await p.evaluate(()=>[...document.querySelectorAll('.phoneBody,.controlBody,.device,.answers')].filter(n=>n.scrollHeight-n.clientHeight>1||n.scrollWidth-n.clientWidth>1).map(n=>[n.closest('[data-id]').dataset.id,n.className,n.scrollHeight-n.clientHeight,n.scrollWidth-n.clientWidth])))
await p.evaluate(()=>{byId('app').innerHTML='<div style="display:flex;gap:24px;padding:24px;background:#c8d1df">'+['prep','reveal','ask'].map(phone).join('')+'</div>'})
await p.screenshot({path:path.join(tmp,'test.png')})
},{width:1266,height:892})
