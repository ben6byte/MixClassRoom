const {start,path,tmp,fs,base}=require('./check.cjs')
start(async(p,b)=>{
 const view=await b.newPage({viewport:{width:1920,height:1080}});await view.goto(require('./check.cjs').url)
 for(let [i,name] of ['reveal','pulse','cue'].entries()){
 await view.evaluate(k=>{byId('app').innerHTML=showBoard(demoState(k));sizeFrames()},name)
 await view.screenshot({path:path.join(base,'ui','S0'+(i+1)+'-'+['自由揭示','私密统计','公开提问'][i]+'.png')})
 }
 if(process.argv.includes('--board'))return
 let frames=await p.evaluate(()=>allFrames.map(({code,id,who,big,name,note})=>({code,id,who,big,name,note})))
 fs.writeFileSync(path.join(base,'ui','图号索引.md'),'# 界面图索引\n\n供方案评审。S01–03 为教师手机、大屏和学生手机的同一时刻，B01–05 为 16:9 公共画面。所有人物、成绩和操作结果都是示例。\n\n'+frames.map(f=>'• '+f.code+'  '+f.who+'  '+f.name+'　'+f.note+'\n').join('\n'))
 let screen=await b.newPage({viewport:{width:1280,height:800},deviceScaleFactor:2});await screen.goto(require('./check.cjs').url)
 let warns=[];
 for(let f of frames){
 await screen.setViewportSize(f.big?{width:1280,height:800}:{width:390,height:844})
 let qa=await screen.evaluate(({big,id})=>{byId('app').innerHTML=big?desktop(id):phone(id);let nodes=[...document.querySelectorAll('.phoneBody,.device,.controlBody,.dCenter,.dRight,.dSide,.dColumns,.desktop')];return nodes.filter(n=>n.scrollHeight>n.clientHeight+1||n.scrollWidth>n.clientWidth+1).map(n=>n.className)},f)
 if(qa.length)warns.push([f.id,qa])
 await screen.screenshot({path:path.join(base,'ui',f.code+'-'+f.who+'-'+f.name.replaceAll('/','-')+'.png')})
 }
 for(let [i,k] of ['empty','reveal','cue','guide','broadcast'].entries()){
 await view.evaluate(k=>{let l=demoState(k);if(k==='empty')l.pub.on=[];if(k==='broadcast')l.pub.mode=2;byId('app').innerHTML=publicFrame(l.pub)},k)
 await view.screenshot({path:path.join(base,'ui','B0'+(i+1)+'-'+['课堂开题','讨论要点','助教提问','小组实践','临时广播'][i]+'.png')})}
 console.log(frames.length+' UI＋3 张同屏稿、5 张公开屏','溢出',JSON.stringify(warns))
},{width:1280,height:800})
