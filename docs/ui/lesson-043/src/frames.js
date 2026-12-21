// 按镜头组织关键界面；同一画面可以同时用于多处讲解。
const shotUI={
 '01A':'M01-01 M01-02 D08','01B':'D01 M01-03','01C':'M01-04 D01',
 '02A':'M02-01 M02-02','02B':'M02-02 M02-03 D02','02C':'D02 M02-04',
 '03A':'D03 M03-01','03B':'M03-02 M03-03 D03','03C':'M03-04 B01 M05-01',
 '04A':'M04-01 M04-02 B01 P04','04B':'M04-03 S01 B02 S02 M04-04 M04-07','04C':'M04-05 M04-06 S03 B03 B04 B05 M04-08',
 '05A':'M05-01 M05-02 M05-03','05B':'M05-04 D05 M05-05 M04-07','05C':'M05-06 M05-07 M05-08',
 '06A':'M06-01 D06','06B':'M06-02 M06-03','06C':'D06 M06-04',
 '07A':'M07-01 M07-02 M07-03 M07-04','07B':'D07 M07-05','07C':'M07-06 M07-07 M07-08',
 '08A':'M08-01 M08-02','08B':'M08-03 M08-01','08C':'M08-04 D08',
 '09A':'M09-01 D09','09B':'M09-02 D09','09C':'M09-03 M09-04',
 '10A':'M10-01 M10-02','10B':'M10-03 D10','10C':'M10-04 D06'
}
const boards=[
 ['S01','reveal','自由揭示','先说视线，再说轴线。三块屏幕按相同顺序显示。'],
 ['S02','pulse','私密统计','教师读到前测结果，学生仍然看讨论要点。'],
 ['S03','cue','公开提问','老师确认问题之后，学生手机与大屏收到同一题面。'],
 ['B01','empty','课堂开题','未出现任何提示，先让学生观察。'],
 ['B02','reveal','讨论要点','第 7 条在前，第 2 条在后。'],
 ['B03','cue','助教提问','只公开已确认的题目和作答要求。'],
 ['B04','guide','小组实践','公开实践要求，保留独立求助空间。'],
 ['B05','broadcast','临时广播','课堂短暂集合，学生的练习草稿留在原位。']
].map(([code,id,name,note])=>({code,id,name,note,c:chapters[3],big:true,board:true,who:code[0]==='S'?'三端对照':'教室大屏'}))
const frames=allFrames.flatMap(f=>f.code==='M04-08'?[f,...boards]:[f])
const total=frames.length
function boardFrame(f){
 const state=demoState(f.id)
 if(f.id==='empty')state.pub.on=[]
 if(f.id==='broadcast')state.pub.mode=2
 return f.code[0]==='S'?showBoard(state):publicFrame(state.pub)
}
function frameMarkup(f){
 if(f.board)return screenShell('<div inert>'+boardFrame(f)+'</div>',1920,1080,'desktopFit panelStill')
 return f.big?wide(f.id):framed(f.id)
}
function sequence(id){return shotUI[id].split(' ').map(code=>frames.find(f=>f.code===code))}
let activeGroup,activeShot=''
function showSequence(id){activeGroup=sequence(id);activeShot=id;zoom(0)}
function showStill(i){activeGroup=frames;activeShot='';zoom(i)}
function reviewTile(f){
 const click='showStill('+frames.indexOf(f)+')'
 return '<article class="tile '+(f.board?'tileBoard':f.big?'tileBig':'')+'"><div class="tileLabel"><span>'+f.code+'</span>　'+f.who+'　/　'+f.name+'</div><div role="button" tabindex="0" class="enlarge" onkeydown="if(event.keyCode===13)this.click()" aria-label="查看 '+f.code+'" onclick="'+click+'">'+frameMarkup(f)+'</div><p>'+f.note+'</p></article>'
}
function groupIntro(i){
 return '<div class="boardTitle"><h2>课堂同一刻</h2><p>先对照老师和学生各自看到的内容，再检查五张 16:9 公开画面。</p></div><div class="boardSet">'+boards.map(reviewTile).join('')+'</div>'
}
function stampCount(){
 const notes=frames.filter(f=>comments['img'+f.code]?.trim())
 return notes.length?notes.map(f=>'<button onclick="showStill('+frames.indexOf(f)+')"><b>'+f.code+'　'+f.name+'</b><span>'+escapeNote(comments['img'+f.code])+'</span></button>').join(''):'<p>在界面大图右上角点「批注」，意见会和图号一起保存在这里。</p>'
}
function escapeNote(txt){const span=document.createElement('span');span.textContent=txt;return span.innerHTML}
function updateNote(){
 const f=activeGroup[zoomIndex],key='img'+f.code
 const field=byId('noteText')
 comments[key]=field.value
 try{localStorage.setItem(approvalKey,JSON.stringify(comments));byId('noteStatus').textContent='已保存在本机'}catch{byId('noteStatus').textContent='请从评审清单导出'}
 byId('openNote').textContent=comments[key]?.trim()?'已批注':'批注'
 if(byId('imageNotes'))byId('imageNotes').innerHTML=stampCount()
}
function toggleNote(){
 const panel=byId('notePanel'),f=activeGroup[zoomIndex]
 panel.hidden=!panel.hidden
 if(!panel.hidden){const field=byId('noteText');field.value=comments['img'+f.code]||'';field.focus()}
 else byId('openNote').focus()
}
function notesMarkdown(){
 const notes=frames.filter(f=>comments['img'+f.code]?.trim())
 if(!notes.length)return ''
 return '\n## 逐图批注\n\n'+notes.map(f=>'### '+f.code+'　'+f.who+' · '+f.name+'\n\n'+comments['img'+f.code].trim()+'\n').join('\n')
}
function zoom(i){
 zoomIndex=(i+activeGroup.length)%activeGroup.length
 const f=activeGroup[zoomIndex],dlg=byId('modal')
 const header=(activeShot?'分镜 '+activeShot+'　/　':'')+f.code+'　'+f.who+' · '+f.name
 dlg.innerHTML='<div class="modalHead"><div id="imageTitle">'+header+'</div><div class="modalTools"><button type="button" id="openNote" onclick="toggleNote()" class="ghost">'+(comments['img'+f.code]?.trim()?'已批注':'批注')+'</button>'+B(ic('cross')+' 关闭',"byId('modal').close()",'ghost')+'</div></div><div id="zoomPic" class="'+(f.board?'bPicture':f.big?'dPicture':'pPicture')+'">'+frameMarkup(f)+'</div><div class="modalBottom">'+B(ic('left')+' 上张','zoom(zoomIndex-1)','ghost')+'<p>'+f.note+' <small>'+(zoomIndex+1)+' / '+activeGroup.length+'</small></p>'+B('下张 '+ic('right'),'zoom(zoomIndex+1)','ghost')+'</div><aside id="notePanel" hidden><label for="noteText">'+f.code+'　'+f.name+'</label><textarea id="noteText" oninput="updateNote()" placeholder="写下这张图要改的地方，留空可清除批注。"></textarea><div><small id="noteStatus">仅保存在本机，可从评审清单导出</small>'+B('完成','toggleNote()','mainBtn')+'</div></aside>'
 dlg.setAttribute('aria-labelledby','imageTitle')
 if(!dlg.open)dlg.showModal()
 sizeFrames(dlg)
 bindSwipe(byId('zoomPic'),dx=>zoom(zoomIndex+dx))
}
