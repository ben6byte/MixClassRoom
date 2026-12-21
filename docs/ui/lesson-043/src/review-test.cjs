const {start,url,path,tmp,fs}=require('./check.cjs'),assert=require('node:assert/strict')
let count=0
const ok=(value,msg)=>{assert(value,msg);count++}
start(async p=>{
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const stats=await p.evaluate(()=>[frames.length,new Set(frames.map(f=>f.code)).size, new Set(Object.values(shotUI).flatMap(l=>l.split(' '))).size,chapters.every(c=>c.shots.every(s=>sequence(s.id).every(f=>f)))])
 console.log(stats)
 ok(stats.join(',')==='70,70,70,true','图号映射')
 await p.locator('.routeHead button').click()
 ok(await p.locator('.openSeq').count()===30,'分镜数')
 for (let i=0;i<30;i++){
  await p.locator('.openSeq').nth(i).click()
  ok(await p.evaluate(n=>{const shot=chapters[Math.floor(n/3)].shots[n%3];return byId('modal').open&&activeShot===shot.id&&byId('imageTitle').textContent.includes(sequence(shot.id)[0].code)},i),'分镜图册未打开')
  await p.keyboard.press('Escape')
 }
 await p.locator('.openSeq').nth(10).click()
 await p.locator('#openNote').click()
 await p.locator('#noteText').fill('07 先说。<test>\n再说 02。')
 await p.keyboard.press('ArrowLeft')
 ok((await p.locator('#imageTitle').innerText()).includes('M04-03'),'批注时意外切图')
 await p.locator('#notePanel button').click()
 await p.keyboard.press('ArrowRight')
 ok((await p.locator('#imageTitle').innerText()).includes('S01'),'同屏对照次序')
 await p.screenshot({path:path.join(tmp,'lightbox.png')})
 ok(await p.evaluate(()=>[...document.querySelectorAll('#modal .sceneGrid .rim')].every(q=>Math.abs(q.getBoundingClientRect().width/q.firstElementChild.getBoundingClientRect().width-1)<.002)),'三端套图缩放')
 await p.keyboard.press('Escape')
 await p.locator('[href="#check"]').click()
 await p.waitForSelector('#imageNotes button')
 await p.reload()
 ok((await p.locator('#imageNotes button').innerText()).includes('<test>'),'逐图意见没有保留')
 let download=p.waitForEvent('download')
 await p.locator('#stash+button').click()
 const result=fs.readFileSync(await (await download).path(),'utf8')
 ok(result.includes('M04-03')&&result.includes('<test>'),'批注未进入导出')
 await p.locator('#imageNotes button').click()
 await p.locator('#openNote').click()
 await p.locator('#noteText').fill('')
 await p.locator('#notePanel button').click()
 await p.keyboard.press('Escape')
 ok(!await p.locator('#imageNotes button').count(),'清除批注后仍显示')
 await p.evaluate(()=>localStorage.clear())
 for(const [width,height] of [[320,568],[390,844],[768,1024],[1280,720]]){
  await p.setViewportSize({width,height})
  await p.evaluate(()=>catalog(3))
  await p.waitForSelector('.boardSet')
  ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'图册超宽 '+width)
  let problems=await p.evaluate(()=>{
   const bugs=[]
   for(let i=0;i<frames.length;i++){
    showStill(i)
    const modal=byId('modal'),main=byId('zoomPic')
    if(modal.scrollWidth>innerWidth+1||modal.scrollHeight>innerHeight+1||main.getBoundingClientRect().height<50)bugs.push([frames[i].code,modal.scrollWidth,modal.scrollHeight,innerWidth,innerHeight])
   }
   byId('modal').close()
   return bugs
  })
  if(problems.length)console.log('溢出',problems.slice(0,12),problems.length)
  ok(!problems.length,'放大视图超出屏幕')
 }
 ok(!errors.length,errors.join(' · '))
 console.log('通过',count,'项 · 30 组 70 图，280 次画面尺寸检查，无脚本错误')
}).catch(e=>{console.error(e);process.exitCode=1})
