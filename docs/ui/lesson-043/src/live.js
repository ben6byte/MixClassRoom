// 公开投影只读 P。手机的 tab、教师提示、点名、求助内容从不传给 publicFrame。
function initial(){return {pub:{mode:0,on:[],playing:false,free:false},tab:1,compact:false,lost:false,privateNote:'尚未发送指导',draft:false,af:0,last:'先点 07 人物视线，再点 02 轴线规则。'}}
let live=initial()
const tabs=['播放','揭示','学情','助教','指导'],icons=['play','layers','stats','ai','chat']
function publicFrame(p){
let names=p.on.map(i=>'<b><span>'+pad(i+1)+'</span>'+points[i]+'</b>').join('')
return '<div class="project"><div class="projInner">'+(p.mode===1?'<div class="pubQuestion"><i>课堂提问　/　AI 助教</i><h2>人物走到另一侧，<br>原来的机位还能用吗？</h2><p>和同伴画出两人现在的位置，再说说你的理由。</p></div>':p.mode===2?'<div class="pubQuestion"><i>临时广播　/　暂停实践</i><h2>先找人物的新位置，<br>再画一次关系轴线。</h2><p>听完提示后，回到刚才的场景继续。</p></div>':p.mode===3?'<div class="clipart">'+film(p.playing,true)+'<span>书店对话　 /　 '+(p.playing?'片段放映 · 示意帧 02':'暂停 · 示意帧 01')+'</span></div>':p.free?'<div class="pubQuestion"><i>小组实践　/　两人一组</i><h2>在书店摆好三个机位</h2><p>交一份四镜分镜，并说明你选择拍摄侧的理由。</p></div>':'<div class="publicArt">'+film()+'</div><div class="pubWords"><i>微电影编导　/　转角书屋</i><h2>拍对话时，<br>要注意什么？</h2><div class="answers '+(p.on.length>6?'many':'')+'">'+(names||'<em>先听听大家的发现</em>')+'</div></div>')+'</div></div>'
}
function tap(txt,action,css='',label=''){return '<button type="button" '+(label?'aria-label="'+label+'" ':'')+'data-act="'+action+'" class="'+css+'">'+txt+'</button>'}
function teacherPhone(l){
const p=l.pub,t=l.tab
let body=[
'<div class="ctrlHead">案例片段 <small>02:15 – 02:48</small></div><div class="movieStrip">'+list(6,i=>film(i>3,i%2))+'</div><div class="cueBar"></div><div class="controls">'+tap(ic('undo'),'clip0','','从头播放')+tap(ic(p.playing?'pause':'play')+(p.playing?'暂停':'播放片段'),'play','mainBtn')+tap(ic('screen'),'main','','回到讨论')+'</div>'+tap(p.free?'恢复教师跟随':'开放自由实践','free','lightBtn')+tap(p.mode===2?'结束广播，恢复现场':'发起临时广播','broadcast','lightBtn')+'<p class="micro">片段只切换示意帧。广播结束后恢复原环节。</p>',
'<div class="ctrlHead">选择要点 <small>已亮 '+p.on.length+' / 10</small></div><div class="choiceGrid">'+points.map((name,i)=>tap('<small>'+pad(i+1)+'</small>'+name+(p.on.includes(i)?ic('tick'):''),'point'+i,p.on.includes(i)?'active':'')).join('')+'</div><div class="ctrlfoot">'+tap(ic('undo')+' 撤回末条','undo')+tap('全部收起','clear')+tap('全亮','all')+'</div>',
'<div class="ctrlHead">本班前测 <small>36 人 · 样例</small></div><div class="bigStat">33 <small>/ 36 已作答</small></div>'+bars([['能解释原因',12,36],['能判断现象',14,36],['还需引导',7,36],['暂未作答',3,36]])+'<div class="coach">14 人能看出换边却说不清原因。下一步可试摆机位。</div>'+tap('查看小组求助　→','tab4','lightBtn'),
'<div class="ctrlHead">课堂助教 <small>教师先审阅</small></div><div class="bubble mine">给大家出一道动态轴线题。</div><div class="bubble bot">'+ic('ai')+' 人物走到另一侧，原来的机位还能用吗？<br><span>建议先请同伴画出新位置。</span></div>'+(p.mode===1?tap('收回问题，回到原环节','main','mainBtn'):l.draft?tap('确认公开这个问题','air','mainBtn')+tap('取消预览','cancel','lightBtn'):tap('预览提问','check','mainBtn'))+'<p class="micro">'+(l.draft?'投屏提示为「和同伴画出两人现在的位置，再说说你的理由。」':'私下讨论和未采纳建议均留在教师端。')+'</p>',
'<div class="ctrlHead">私密求助 <small>3 组待指导</small></div><div class="bubble bot"><b>第 3 组　·　摄影</b><br>第 3 镜怎么突然换边了？</div>'+axis()+'<div class="micro">'+l.privateNote+'</div>'+tap('私下提示第 3 组','private','mainBtn')+tap(p.mode===2?'结束广播，恢复现场':'去掉组名，广播共性提示','broadcast','lightBtn')
][t]
if(l.lost)body=body.replaceAll('<button type="button"','<button type="button" aria-disabled="true"')
return '<div class="device livePhone '+(l.compact?'compact':'')+(l.lost?' lost':'')+'">'+status().replace('09:41','08:22')+'<div class="remoteHead"><b>微电影编导</b>'+tap('<i></i>'+(l.lost?'重连校对':'大屏已连'),'lost','connected')+'</div><div class="monitor">'+publicFrame(p)+'</div><div class="privacy">'+ic('lock')+(l.lost?'已断开 · 禁止投送':'以下仅教师可见')+tap(l.compact?'展开回看':'收起回看','fold')+'</div><div class="tabs">'+tabs.map((n,i)=>tap(ic(icons[i])+n,'tab'+i,t===i?'activeTab':'')).join('')+'</div><div class="controlBody">'+body+'</div><div class="livefoot"><b>2401 班</b>　·　'+(p.mode===2?'广播中':p.free?'自由实践':'跟随讲解')+'<span>04 / 09</span></div></div>'
}
function status(){return '<div class="status"><b>09:41</b><span><svg viewBox="0 0 64 14" width="58" height="14" fill="currentColor"><path d="M0 12V9h3v3zm5 0V7h3v5zm5 0V5h3v7zm5 0V2h3v10zM22 5q7-7 15 0l-2 2q-5-5-11 0zm3 3q5-4 9 0l-2 2q-2-2-5 0zm3 3q2-2 3 0l-1.5 2z"/><rect x="41" y="2" rx="2" width="20" height="10" stroke="currentColor" fill="none"/><rect x="43" y="4" width="15" height="6" rx="1"/><path d="M63 5v4" stroke="currentColor"/></svg></span></div>'}
function bars(data){return data.map(([name,v,max])=>'<div class="meter"><span>'+name+'</span><div><i style="width:'+v/max*100+'%"></i></div><b>'+v+'</b></div>').join('')}
function demoState(id){let l=initial();l.tab=({remote:0,reveal:1,pulse:2,assistant:3,cue:3,guide:4,offline:0}[id]??1);l.pub.on=[6,1];if(id==='cue')l.pub.mode=1;if(id==='remote')l.pub.mode=3;if(id==='guide')l.pub.free=true;if(id==='offline')l.lost=true;return l}
function command(a){
let l=live,p=l.pub
if(a==='reset'){live=initial();live.pub.on=[];live.last='已复位。点 07 人物视线，再点 02 轴线规则。'}
else if(a.startsWith('tab')){l.tab=Number(a[3]);l.last='下半屏切到「'+tabs[l.tab]+'」，大屏保持不变。'}
else if(a==='fold'){l.compact=!l.compact;l.last=l.compact?'回看已缩小，给下方操作更多空间。':'恢复完整的 16:9 画面。'}
else if(a==='lost'){l.lost=!l.lost;l.last=l.lost?'模拟断连，保留最后一帧，点击手机顶部重连。':'已校对当前环节，不重放断连时的指令。'}
else if(l.lost)l.last='模拟断连，未执行操作。点击手机顶部「重连校对」。'
else if(a==='private'){l.privateNote='仅本组收到「检查 C 机位在哪一侧」';l.last='仅第 3 组收到提示。教师统计和私信不会进入大屏。'}
else if(a==='check'||a==='cancel'){l.draft=a==='check';l.last=l.draft?'确认前请核对题面，学生暂时看不到。':'已取消，公开页面不变。'}
else if(a==='air'&&l.draft){p.mode=1;l.draft=false;l.last='投送成功。公开屏只展示已确认的问题与作答提示。'}
else if(a==='main'){p.mode=0;p.playing=false;l.last='已恢复教学画面。'}
else if(a==='free'){p.free=!p.free;p.mode=0;p.playing=false;l.last=p.free?'学生进入实践，原先的要点继续保留。':'回到教师讲解。'}
else if(a==='broadcast'){if(p.mode===2){p.mode=l.af;l.last='广播已结束，恢复原环节。'}else{l.af=p.mode;p.mode=2;l.last='临时集合。各组草稿保留，不显示求助者。'}}
else if(a==='clip0'||a==='play'){p.mode=3;p.playing=a==='play'&&!p.playing;l.last='播放控件演示，切换两张分镜示意帧，未生成媒体。'}
else {p.mode=0;p.free=false;p.playing=false;if(a.startsWith('point')){let i=+a.slice(5),has=p.on.includes(i);p.on=has?p.on.filter(x=>x!==i):[...p.on,i];l.last=(has?'已收起「':'已公开「')+points[i]+'」。点选顺序决定展示顺序。'}
else if(a==='clear'){p.on=[];l.last='所有要点已收起。'}
else if(a==='undo'){p.on.pop();l.last='已撤回最后一个要点。'}
else if(a==='all'){p.on=[...new Set(p.on.concat(points.map((_,i)=>i)))];l.last='已补全剩余要点，原先的顺序保留。'}}
renderDemo()
}
function bindSwipe(node,fn){
let first=null
node.addEventListener('touchstart',e=>{let t=e.touches[0];first=[t.clientX,t.clientY]},{passive:true})
node.addEventListener('touchend',e=>{if(!first)return;let t=e.changedTouches[0],x=t.clientX-first[0],y=t.clientY-first[1];first=null;if(Math.abs(x)>45&&Math.abs(x)>Math.abs(y)*1.4)fn(x<0?1:-1)},{passive:true})
}
