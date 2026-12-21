const rail=['全片方案','手机控屏','界面图册','评审清单'],pages=['plan','demo','gallery','check']
const choices=[
['叙事与时长','用一处换边错误串起 10 章，主片暂定 14 分钟，可拆为独立短片。'],
['手机控屏','上方固定 16:9 回看，下方五页可左右滑动，支持手动缩小回看。'],
['教师与学生的界面','电脑和 Pad 三栏，手机按任务切换。学生以 AI 对话进入，教师保留最终决定权。'],
['可见范围','个人成绩、求助与教师对话留在私有端。AI 公开提问先预览、再确认。'],
['解说与证据','第三人称中文旁白配少量师生原话。演示数据、待验证的服务和设计镜头均明确标识。']
]
const dname=c=>c.desk==='pad'?'教师 Pad':c.desk==='admin'?'教务电脑':['group','study'].includes(c.desk)?'学生电脑':'教师电脑'
const dkey=c=>c.desk==='pad'?'P'+c.num:'D'+c.num
const fkey=(c,j)=>'M'+c.num+'-'+pad(j+1)
const allFrames=chapters.flatMap(c=>[{id:c.desk,code:dkey(c),name:desks[c.desk].title,who:dname(c),note:c.focus,big:true,c},...c.phones.map((id,j)=>({id,code:fkey(c,j),who:ph[id].role+'手机',name:ph[id].title,note:ph[id].cap,c}))])
let current=0,zoomIndex=0,filter='全部',lastPath='',galleryPage=0
const root=byId('app')
const B=(t,click,cls='outline')=>'<button type="button" class="'+cls+'" onclick="'+click+'">'+t+'</button>'
const routeBtn=(n,t,cls='outline')=>B(t,"navigate("+n+")",cls)
const goGallery=(i,txt='查看本章界面')=>B(txt+' '+ic('arrow'),'catalog('+i+')','nextLink')
function logoHead(){return '<header class="webHead"><div>'+brand+'<span class="reviewID">演示策划　/　01</span><nav>'+rail.map((t,i)=>'<a href="#'+pages[i]+'" class="'+(current===i?'here':'')+'">'+t+'</a>').join('')+'</nav><span class="version">方案评审稿</span></div></header>'}
function screenShell(html,w=390,h=844,cl=''){return '<div class="fit '+cl+'" style="--w:'+w+';--h:'+h+';aspect-ratio:'+w+'/'+h+'"><div class="sizeObj" data-w="'+w+'" data-h="'+h+'">'+html+'</div></div>'}
function flatPhone(id){return phone(id).replaceAll('<button ','<span ').replaceAll('</button>','</span>')}
function framed(id){return screenShell('<div inert>'+phone(id)+'</div>',390,844,'rim')}
function wide(id){return screenShell(desktop(id),1280,800,'desktopFit')}
function sizeFrames(node=document){for(let item of node.querySelectorAll('.sizeObj')){let w=item.closest(".panelStill .sceneBoard")?item.parentElement.offsetWidth:item.parentElement.getBoundingClientRect().width;if(w>0)item.style.transform='scale('+w/(+item.dataset.w)+')'}}
function hero(){
return '<div class="hero"><div class="heroCopy"><div class="eyebrow"><i></i>微电影编导　 /　 转角书屋</div><h1>演员没动，<br>怎么换了位置？</h1><p>从学生分镜里的一个错误出发，看老师怎样备课、控屏和批改，再跟着学生把第三台摄影机摆回去。</p><div class="heroActions">'+routeBtn(1,'试试手机控屏 '+ic('arrow'),'bright')+routeBtn(2,'看 '+total+' 张界面图','ghost')+'</div><small>拟拍 14 分钟　 /　 10 章　 /　 本轮只评方案和界面</small></div><div class="heroDisplay"><div class="heroScreen">'+publicFrame(demoState('reveal').pub)+'</div><div class="heroPhone">'+framed('reveal')+'</div></div></div>'}
function roadmap(){return '<div class="routeHead"><div><h2>从开课到改进下一堂课</h2><p>点开章节，查看拟拍动作、旁白示例和对应画面。时间码为剪辑建议。</p></div>'+B(ic('layers')+' 展开全部','toggleRoad(this)')+'</div><div class="timeline"><div class="opening"><span>00</span><b>片头 · 两镜之间</b><p>并排放出第 2、3 镜，停在换边的一刻。结尾回到修正版。</p><code>00:00–00:15</code></div>'+chapters.map((c,i)=>'<details class="chapter" id="ch'+i+'"><summary><span>'+c.num+'</span><b>'+c.title+'</b><p>'+c.focus+'</p><code>'+c.span+'</code>'+ic('down')+'</summary><div class="part">'+c.shots.map(s=>'<div><small>'+s.id+'　'+s.span+'</small><h3>'+s.shot+'</h3><p>'+s.action+'</p><div class="quote">'+s.voice+'</div>'+B('查看这组界面 · '+sequence(s.id).length+' 张 '+ic('arrow'),"showSequence('"+s.id+"')",'nextLink openSeq')+'</div>').join('')+'</div><div class="chapterBottom"><b>'+c.end+'</b>'+goGallery(i,'界面 '+dkey(c)+'　/　'+c.phones.length+' 张手机图')+'</div></details>').join('')+'</div>'}
function toggleRoad(b){let all=[...root.querySelectorAll('.chapter')],yes=all.some(d=>!d.open);all.forEach(d=>d.open=yes);b.innerHTML=ic('layers')+(yes?' 收起全部':' 展开全部')}
function overview(){return hero()+roadmap()+'<div class="rules"><div>'+ic('camera')+'<h3>成片怎么拍</h3><p>16:9 横版。先给完整界面，再放大一次点击，停在结果上。手机和大屏并置，学生端变化单独切近景。</p></div><div>'+ic('mic')+'<h3>解说怎么讲</h3><p>旁白说清为什么做这一步。只让师生在关键处说原话。拟配中文字幕，问题和答案之间留观察时间。</p></div><div>'+ic('shield')+'<h3>什么可以实录</h3><p>交互评审页使用虚构数据和原创分镜。拍摄前逐项核验原型，未接通的功能单列为设计预演。</p></div></div><div class="reviewFoot">本轮无视频、无配音。拍摄需等所有评审项确认。'+routeBtn(3,'查看评审清单 '+ic('arrow'))+'</div>'}
function liveRender(){return '<div class="demoTitle"><div><h1>老师手里怎么点，学生抬头看什么？</h1><small>本页局部联动 · 同页模拟，不连接真实设备或 AI</small></div><div class="demoActions">'+B(ic('phone')+' 对照学生端',"byId('studentSide').scrollIntoView()")+B(ic('redo')+' 复位',"command('reset')")+'</div></div><div class="demoSplit"><div class="phoneDemo" id="driver"></div><div class="bigDemo"><div class="rowHead"><b>'+ic('screen')+' 教室大屏</b>'+tag('全班可见','green')+'</div><div id="projector"></div><div class="demoNotes"><div class="response" id="message" aria-live="polite"></div><div class="guideRow"><div><b>01　自由揭示</b><p>点 07、02，看顺序。再撤回一条。</p></div><div><b>02　私下操作</b><p>滑到学情、指导，检查大屏不变。</p></div><div><b>03　助教参与</b><p>预览问题，确认公开，再收回。</p></div></div></div></div></div><div class="studentMirror" id="studentSide"><div><h2>同一刻，学生手机看到什么？</h2><p>只跟随公开内容。学生的个人笔记留在自己的手机。课堂从讲解切到实践时，页面变为机位图。老师临时广播后，学生会回到这份草稿。</p><p>这是跟随当前操作更新的示意画面，不读取真实学生数据。</p><p><button class="outline" onclick="window.scrollTo(0,0)">返回手机控屏 ↑</button></p></div><div id="studentDisplay"></div></div><div class="reviewFoot">上方回看可缩小。下方直接点标签或左右滑动，投屏内容保持独立。'+goGallery(3,'对照 Pad 和手机界面')+'</div>'}
function renderDemo(){
const d=byId('driver');if(!d)return
d.innerHTML=screenShell(teacherPhone(live),390,844,'rim');byId('projector').innerHTML=publicFrame(live.pub);byId('message').innerHTML='<div>'+ic('phone')+' '+live.last+'</div><small>学生端　/　'+(live.pub.mode===2?'临时集合，保留实践草稿':live.pub.mode===1?'收到课堂提问':live.pub.free&&live.pub.mode===0?'自由练习，随时求助':'跟随公开画面 · 默认静音')+'</small>'
byId('studentDisplay').innerHTML=screenShell(classMobile(live.pub),390,844,'rim');sizeFrames(byId('studentDisplay'));sizeFrames(d);bindSwipe(d.querySelector('.controlBody'),moveTab);bindSwipe(d.querySelector('.tabs'),moveTab)
}
function moveTab(dx){let t=Math.min(4,Math.max(0,live.tab+dx));if(t!==live.tab)command('tab'+t)}
document.addEventListener('click',e=>{let b=e.target.closest('#driver [data-act]');if(b)command(b.dataset.act)})
function catalog(i){galleryPage=i;filter='全部';navigate(2)}
function catalogHTML(){const c=chapters[galleryPage];return '<div class="galleryTitle"><h1>多端界面图册</h1><p>52 张手机图、10 张电脑与 Pad 图、3 张三端对照、5 张大屏图。点画面放大或批注，左右滑动切图。图内按钮为设计示意。</p></div><div class="chapterPick">'+chapters.map((ch,i)=>B(ch.num+' '+ch.short,'catalog('+i+')',galleryPage===i?'picked':'')).join('')+'</div><div class="catalogTitle"><div><h2>'+c.num+'　'+c.title+'</h2><p>'+c.focus+'</p></div><div>'+B('本章分镜','openPlan('+galleryPage+')','nextLink')+(c.desk==='pad'?routeBtn(1,'操作控屏','outline'):'')+'</div></div><div class="spread">'+allFrames.filter(f=>f.c===c).map(reviewTile).join('')+'</div>'+(galleryPage===3?groupIntro():'')+'<div class="reviewFoot">'+B(ic('left')+' 上一章','catalog('+(galleryPage+9)%10+')')+B('下一章 '+ic('right'),'catalog('+(galleryPage+1)%10+')')+'</div>'}
document.addEventListener('keydown',e=>{if(byId('modal').open&&byId('notePanel')?.hidden&&['ArrowLeft','ArrowRight'].includes(e.key))zoom(zoomIndex+(e.key==='ArrowLeft'?-1:1))})
const approvalKey='miframe.review.043.v1';let comments={};try{comments=JSON.parse(localStorage.getItem(approvalKey)||'{}')}catch{}
function keepReview(){for(let t of document.querySelectorAll('[data-review]'))comments[t.dataset.review]=t.value;try{localStorage.setItem(approvalKey,JSON.stringify(comments));byId('stash').textContent='意见仅存本机，可导出后发回。'}catch{byId('stash').textContent='当前环境不能保存，请直接导出。'}}
function exportReview(){keepReview();let txt='# 弥帧上课 · 方案 01 评审意见\n\n'+choices.map(([t],i)=>'## '+t+'　'+comments['s'+i]+'\n\n'+(comments['t'+i]||'')+'\n').join('\n')+notesMarkdown()+'\n仅供评审记录，未触发拍摄。';let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([txt],{type:'text/markdown;charset=utf-8'}));link.download='弥帧上课_方案01_我的意见.md';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),3000)}
function approval(){return '<div class="checks"><div class="galleryTitle"><h1>先确认这五件事</h1><p>可直接在对话里告诉我，也可以在这里按画面编号写意见。选项只作记录，不会自动开始拍摄。</p></div>'+choices.map(([t,n],i)=>'<article><div><h3>'+pad(i+1)+'　'+t+'</h3><select data-review="s'+i+'" aria-label="'+t+'评审"><option>待讨论</option><option>保留</option><option>需要调整</option></select></div><p>'+n+'</p><textarea data-review="t'+i+'" aria-label="'+t+'意见" placeholder="可填写对应画面编号和改法"></textarea></article>').join('')+'<article class="noteIndex"><h3>逐图批注</h3><section id="imageNotes">'+stampCount()+'</section></article><div class="reviewFoot"><p id="stash">本地记录，不自动发送。</p>'+B(ic('save')+' 导出我的意见','exportReview()','mainBtn')+'</div></div>'}
function navigate(i){
if(i===current&&location.hash==='#'+pages[i]){render();return}
location.hash=pages[i]
}
function openPlan(i){history.pushState(null,'','#plan');render();let c=byId('ch'+i);c.open=true;c.scrollIntoView()}
function render(){
current=Math.max(0,pages.indexOf(location.hash.slice(1)));if(byId('modal').open)byId('modal').close()
root.innerHTML=logoHead()+'<main class="shell web'+current+'">'+[overview,liveRender,catalogHTML,approval][current]()+'</main>'
if(current===1)renderDemo()
if(current===3)for(let t of root.querySelectorAll('[data-review]')){if(comments[t.dataset.review]!=null)t.value=comments[t.dataset.review];t.addEventListener('input',keepReview)}
sizeFrames();window.scrollTo(0,0)
}
window.addEventListener('hashchange',render)
window.addEventListener('resize',()=>sizeFrames())
window.addEventListener('load',()=>{if(!location.search.includes('print'))render()})
