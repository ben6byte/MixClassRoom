const {start,path,tmp}=require('./check.cjs')
start(async p=>{
console.log(await p.evaluate(()=>{byId('app').innerHTML=Object.keys(desks).map(desktop).join('');return [...document.querySelectorAll('.desktop')].map(d=>[d.className,...[...d.querySelectorAll('.dSide,.dCenter,.dRight')].map(col=>[col.clientHeight,col.scrollHeight-col.clientHeight,col.scrollWidth-col.clientWidth])])}).then(JSON.stringify))
await p.locator('.desktop.prep').screenshot({path:path.join(tmp,'desk.png')})
})
