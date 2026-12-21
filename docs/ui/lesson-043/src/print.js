const slateTitle='弥帧上课　/　多端教学演示策划'
const direction=['从“本体课”向下推到“书店任务”，只放大一条能力关系。','先拍学生怎么选，再切老师看到的证据。对照两份作业时保留完成条件。','语音改课后停在前后差异上。右侧对话和学生投屏分开取景。','手机按键与公开内容并列。保持同一机位，切学情时证明大屏没变。','先完整展示任务，再切一名学生的双手操作和原始口述。','对齐两版第 2、3 镜，留两秒看橙衣人物，最后再出现教师结论。','用同一条未完成任务接手机与电脑。让学生选择一次“暂时不要提示”。','用时间码从手机收件箱切到电脑端原片；演示一条待补件。','用同一声教师原话对应授课回放与自学页，区分 AI 配音。','从匿名统计进入单组任务，最后回到学生修正后的两镜。']
const deliverGates=[
['01  方案与界面','确认案例、时长、章节、角色权限和移动布局。对照画面编号提出改动。','当前阶段'],
['02  操作走查','获准后逐章运行。每段先验证入口、手势、实际结果和失败恢复，再决定能否实录。','等待评审'],
['03  录制与讲解','所有方案和拟拍界面确认后，按镜头表录制。提案动画或脚本演示显著标明“设计示意”。','未开始'],
['04  字幕与交付','对齐鼠标、触点、讲解和字幕，按章验片。拟交横版主片、分章版及字幕、旁白文稿。','未开始']
]
function planPages(){
let out=[]
const push=(heading,title,body,cl='')=>out.push('<section class="sheet '+cl+'"><div class="sheetTop">'+brand+'<span>'+heading+'</span><span>方案 01　 ·　 待评审</span></div><div class="sheetBody"><h1>'+title+'</h1>'+body+'</div><div class="sheetFoot"><span>微电影编导　/　转角书屋　　　界面提案 · 虚构样例</span><b>'+pad(out.length+1)+'</b></div></section>')
out.push('<section class="sheet cover"><div class="sheetTop">'+brand+'<span>演示方案与 UI 界面评审</span><span>方案 01　/　待评审</span></div><div class="coverArt">'+film()+'</div><div class="coverText"><small>微电影编导　 /　 转角书屋</small><h1>演员没动，<br>怎么换了位置？</h1><p>跟着一份分镜走进课堂。<br>从第一次摆错机位，到学生能自己改好。</p><div>教师手机主控　 /　 大屏公开展示　 /　 学生跟课与自学</div></div><div class="sheetFoot"><span>14 分钟拟拍主片　＋　10 个独立章节　 /　 52 张手机稿，10 张电脑与 Pad 稿</span><span>本轮无视频、无配音</span></div></section>')
let pg=5
push('01　内容编排','一堂 90 分钟的课，怎样用 14 分钟讲清楚？','<p class="deck">开头 15 秒，把错误分镜剪在一起。请观众先找问题。每章用一个操作回答一个问题，最后回看修正后的镜头。</p><div class="toc">'+chapters.map((c,i)=>{let p=pg;pg+=1+c.phones.length/4;return '<div><b>'+c.num+'</b><strong>'+c.title+'</strong><span>'+c.focus+'</span><code>'+c.span+'</code><i>P'+pad(p)+' – '+pad(pg-1)+'</i></div>'}).join('')+'</div><div class="smallPrint">每章先看电脑或 Pad 全景与三个拟拍段落，再看手机动作。旁白为口吻样例，时间已包含点击、等待与结果停留。</div>')
push('02　核心机位','同一秒，老师和全班看到的内容不同','<div class="keyVisual"><div>'+framed('reveal')+'</div><div class="keyDisplay">'+publicFrame(demoState('reveal').pub)+'<h3>先选第 7 条，再选第 2 条</h3><p>李晨先说到视线，林夏再补充轴线。教师按发言顺序点亮两个要点，切到私密学情区时大屏保持不动。</p></div><div class="sideKey">'+txt('01　手机 / Pad','上方回看大屏，下方左右滑动切换播放、揭示、学情、助教和指导。')+txt('02　教室大屏','默认只展示公共内容。触控按活动临时开放，教师私信不投送。')+txt('03　学生设备','跟随时静音，实践时独立操作。广播结束回到自己的草稿。')+txt('04　教师电脑','处理复杂编辑或临时接管。复制屏教室只保留公开页。')+'</div></div>')
push('03　案例连续性','让观众自己发现换边','<div class="beforeAfter"><div>'+tag('片头　00:00–00:15')+'<h2>第 3 镜，橙衣人物突然到了右边</h2>'+shots(true)+axis()+'<p>先连放，再定格。旁白只问一句：“演员没有动，怎么剪完就换了座位？”</p></div><div>'+tag('片尾　13:45–14:00','green')+'<h2>把 C 调回同一侧，再放一次</h2>'+shots(false)+axis(true)+'<p>学生交代修改意图。这里为了保持空间方向选择同侧拍摄，有意越轴另看表达依据。</p></div></div><div class="smallPrint">同一项目、同一任务。场景和人物为原创示意。后续若使用真实师生作品及声音，须先确认使用范围。</div>')
for(let [i,c] of chapters.entries()){
push('第 '+c.num+' 章　/　'+c.span+'　·　'+c.time+' 秒',c.title+'　<span>'+c.focus+'</span>','<div class="deskPage"><div><div class="deskTag">'+dkey(c)+'　 /　 '+dname(c)+'　 ·　 '+desks[c.desk].title+'</div>'+wide(c.desk)+'<div class="smallPrint">'+direction[i]+'</div></div><div class="shotColumn">'+c.shots.map(q=>'<div><code>'+q.id+'　'+q.span+'</code><h3>'+q.shot+'</h3><p>'+q.action+'</p><div class="say">“'+q.voice+'”</div></div>').join('')+'</div></div>')
for(let k=0;k<c.phones.length;k+=4)push('第 '+c.num+' 章　/　'+c.title,'手机分镜　'+(c.phones.length>4?(k?'02':'01'):'')+'<span>'+c.end+'</span>','<div class="phonePage">'+c.phones.slice(k,k+4).map((id,j)=>'<div class="phoneSlot"><h3>'+fkey(c,k+j)+'　'+ph[id].role+' · '+ph[id].title+'</h3>'+framed(id)+'<p>'+ph[id].cap+'</p></div>').join('')+'</div>','mobileSheet')
}
push('04　成片规格与边界','哪些画面可以进入正式演示？','<p class="deck">建议主片采用 16:9 横版，交付 1080p。教师手机竖屏单独取景，重点操作和结果分两步展示。每条短片保留角色、起点和结果。</p><div class="gates">'+deliverGates.map(([h,t,a])=>'<div><h3>'+h+'</h3><p>'+t+'</p>'+tag(a)+'</div>').join('')+'</div><div class="boundaries"><div><h3>本轮可操作</h3><p>评审页可切章节、放大画面、导出意见。手机控屏页支持局部联动，展示和操作在同一浏览器完成。</p></div><div><h3>录制前必须复核</h3><p>建课、发布、作业与学习进度逐步核对。讲解不可把模拟结果说成生产能力。保留临时广播、素材缺件和断连恢复镜头。</p></div><div><h3>单独标识为设计预演</h3><p>多端通信、模型与语音、第三方订阅、设备管控、三维插件和毕业后服务均须另验。没有证据时不演成已接通。</p></div></div><p class="smallPrint">声音建议　普通话教师视角讲解，适当插入师生对白。无音乐遮声，关键页面停 2–3 秒，字幕不覆盖操作区。</p>')
push('05　决策页','确认这些内容后，再进入下一阶段','<p class="deck">按页码或图号反馈即可。例如“第 04 章 M04-03，把撤回移到右侧”。这里保留空白，便于批注。</p><div class="checkPrint">'+choices.map(([name,n],i)=>'<div><h3>'+pad(i+1)+'　'+name+'</h3><p>'+n+'</p><span>□ 保留　　□ 调整　　□ 继续讨论</span></div>').join('')+'</div><p class="smallPrint">当前为评审提案，所有时间、示例数据及文案均可调整。本页不会自动触发拍摄。</p>')
return out.join('')
}
if(location.search.includes('print')){document.body.classList.add('printing');root.innerHTML=planPages();sizeFrames(root)}
