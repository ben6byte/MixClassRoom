function classMobile(p,note){
 let discuss=p.mode===0&&!p.free,pract=p.mode===0&&p.free,air=p.mode===1
 return '<div class="device standard">'+status().replace('09:41','08:22')+'<div class="phoneTop">'+ic('left')+'<b>课堂学习</b>'+ic('dot')+'</div><div class="phoneBody">'+tag(pract?'自由实践　/　草稿保留':p.mode===2?'临时广播　/　已暂存':'跟随老师　/　静音','green')+publicFrame(p)+(discuss?label('刚刚讨论到')+(p.on.length?'<div class="mobileTags">'+p.on.map(i=>tag(points[i])).join('')+'</div>':'<small>等待第一条发言</small>')+label('我的笔记')+card('切到另一台摄影机之前，先看两个人的视线方向。'):pract?label('光影组 · 我的机位图')+axis()+value('当前草稿','3 个机位'):air?label('说说你的想法')+card('我先重新画一次关系线，再看摄影机在哪一侧。'):p.mode===2?label('老师正在演示')+hint('你的操作已经暂存，广播结束后可以回到原来的位置。'):label('先看哪一侧？')+hint('播放设备默认静音。请观察橙衣人物。'))+act(pract?'继续摆机':air?'提交想法':'记到个人笔记','举手')+'</div><div class="homebar"></div></div>'
}
function showBoard(liveState){
 let p=liveState.pub,privateView=liveState.tab===2,preview=liveState.tab===3
 const concept=privateView?'老师查看前测，学生继续看原来的画面':preview?'AI 提的问题，老师确认以后才公开':'学生先说到视线，老师就先亮第 7 条'
 return '<div class="sceneBoard"><div class="sceneHead">'+brand+'<div>微电影编导　　/　　转角书屋　　/　　课堂联动</div><span>界面评审稿　·　示例数据</span></div><div class="sceneGrid"><div><h4>教师手机　<small>私有控制</small></h4>'+screenShell(teacherPhone(liveState),390,844,'rim')+'</div><div class="sceneMid"><h4>教室大屏　<small>全班可见</small></h4>'+publicFrame(p)+'<h2>'+concept+'</h2><p>'+(privateView?'大屏保持上一步。个人作答与小组求助只留在教师端。':preview?'确认前，学生只看见上一个环节。确认后，只同步问题和讨论提示。':'第 7 条「人物视线」→ 第 2 条「轴线规则」。学生回答的顺序决定画面。')+'</p><div class="sceneRule">'+ic('lock')+' 教师的讲稿、班级统计、私密求助和助教对话均留在控制端。</div></div><div><h4>学生手机　<small>课堂跟随</small></h4>'+screenShell(classMobile(p),390,844,'rim')+'</div></div></div>'
}
