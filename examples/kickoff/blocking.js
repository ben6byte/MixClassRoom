'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

const labels=['A','B','C'],colors=['#5649dd','#088578','#ce6732']
const empty=()=>[null,null,null]
function mapSVG(slots){
 const pins=slots.map((p,i)=>p?'<g transform="translate('+p.x+' '+p.y+')"><circle r="17" fill="'+colors[i]+'"/><text y="5" fill="white" font-weight="700">'+labels[i]+'</text><path d="M-8 -16L0 -24L8 -16" fill="'+colors[i]+'" transform="rotate('+(Math.atan2(110-p.y,210-p.x)*180/Math.PI+90)+')"/></g>':'').join('')
 return '<svg class="planmap" viewBox="0 0 420 220" role="img" aria-label="俯视机位图，画面中央为两位对话人物"><rect width="420" height="220" fill="#f0f3fa"/>'+
 Array.from({length:13},(_,i)=>'<path stroke="#dfe5ef" d="M'+(i+1)*30+' 0v220"/>').join('')+
 Array.from({length:7},(_,i)=>'<path stroke="#dfe5ef" d="M0 '+(i+1)*28+'h420"/>').join('')+
 '<line x1="35" y1="110" x2="385" y2="110" stroke="#71809a" stroke-dasharray="6 5"/><g text-anchor="middle" font-size="15"><circle cx="120" cy="110" r="20" fill="#f6c99c"/><circle cx="300" cy="110" r="20" fill="#85d0c8"/><text x="120" y="115">甲</text><text x="300" y="115">乙</text>'+pins+'</g></svg>'
}
K.positionCard=(g,write)=>{
 const slots=g.cameras||empty()
 return card('三机位练习',mapSVG(slots)+sub('已摆 '+slots.filter(Boolean).length+'/3 · '+(g.cameras?'草稿已保存':'尚未保存机位')+' · '+(g.submitted?'已提交':'尚未提交'))+
 (write?btn('摆放机位','placeCameras',{},'soft','camera'):''),tag('V'+g.revision))
}
K.teacherMap=g=>g.cameras?mapSVG(g.cameras):''
handlers.placeCameras=()=>{
 const g=K.view.room.groups.find(z=>z.members?.includes(K.user))
 if(!g||g.submitted)return
 const slots=M.copy(g.cameras||empty())
 let selected=Math.max(0,slots.findIndex(p=>!p))
 show('摆放机位 · '+g.name,sub('选择机位，再点俯视图放置。两人之间的虚线是轴线。也可用方向键微调。')+
 '<div class="actions" id="pickCam"></div><div id="positionStage" role="group" tabindex="0" aria-label="三机位位置，用方向键移动当前选中的机位"></div><div id="camStatus"></div><div class="actions"><button type="button" id="removeCam">移除当前机位</button><button type="button" id="writeCam" class="primary">保存机位草稿</button></div>'+
 sub('保存会建立新版本并清除旧版确认，检查画面不会提交。'))
 const stage=$('#positionStage')
 const paint=()=>{
  $('#pickCam').innerHTML=labels.map((l,i)=>'<button type="button" data-cam="'+i+'" class="'+(selected===i?'primary':'')+'">机位 '+l+'</button>').join('')
  stage.innerHTML=mapSVG(slots)
  $('#camStatus').innerHTML=row('已摆 '+slots.filter(Boolean).length+'/3','当前 · '+labels[selected]+(slots[selected]?'（'+slots[selected].x+'，'+slots[selected].y+'）':'，尚未摆放'))
 }
 const place=(x,y)=>{
  slots[selected]={x:Math.max(24,Math.min(396,Math.round(x))),y:Math.max(24,Math.min(196,Math.round(y)))}
  paint()
 }
 $('#pickCam').onclick=e=>{if(e.target.hasAttribute('data-cam')){selected=Number(e.target.dataset.cam);paint()}}
 stage.onclick=e=>{
  const b=stage.querySelector('svg').getBoundingClientRect()
  place((e.clientX-b.left)/b.width*420,(e.clientY-b.top)/b.height*220)
 }
 stage.onkeydown=e=>{
  if(!['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(e.key))return
  e.preventDefault()
  const {x,y}=slots[selected]||{x:210,y:165}
  place(x+(e.key==='ArrowRight'?5:e.key==='ArrowLeft'?-5:0),y+(e.key==='ArrowDown'?5:e.key==='ArrowUp'?-5:0))
 }
 $('#removeCam').onclick=()=>{slots[selected]=null;paint()}
 $('#writeCam').onclick=()=>send('groupMap',{revision:g.revision,cameras:slots},'','机位草稿已保存')
 paint()
}
K.inspectGroup=g=>{
 const count=g.cameras?.filter(Boolean).length||0
 return ['核对小组提交 V'+g.revision,g.name,g.members.map(id=>who(id)+' · '+g.roles[id]).join('、'),g.text,'已摆 '+count+'/3 个机位','确认以当前版本代表小组提交？'].join('\n')
}
})(globalThis.Kickoff)
