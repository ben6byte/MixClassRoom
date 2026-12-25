'use strict'
;(function(K){
const {M,$,esc,day,fields,input,area,opts,select,check,btn,go,submit,form,card,tag,para,sub,row,h,blank,grid,duo,link,pages,handlers,after,enhance,note,show,send,jump,teacher,student,who,routeURL,ctx,refresh,discard,fail}=K

K.appealCard=(q,user)=>{
 const review=q.appeal
 if(!q.feedback||q.feedback.revise)return ''
 let content=''
 if(review){
  content=row('复核申请 · '+day(review.at),review.reason,tag(review.decision?'已答复':'待复核'))
  if(review.decision){
   const d=review.decision
   content+=row('复核后 '+d.score+' 分',d.note,tag('原评 '+q.feedback.score+' 分','green'))
  }else if(teacher())content+=btn('核对评分','reviewGrade',{user,id:q.id},'soft')
 }else if(student())content=btn('申请复核','questionGrade',{id:q.id},'text')
 return content
}
handlers.questionGrade=({id})=>show('申请作品复核',form('appeal',area('reason','请说明需要复核的具体批注、量规或分数','',760)+sub('原评分会保留，申请不会自动改变分数。'),'提交复核申请',{id}))
handlers.reviewGrade=({id,user})=>{
 const work=K.view.room.work[user].versions.find(q=>q.id===id)
 show('复核评分 · V'+work.n,para(work.work)+row('原评 '+work.feedback.score+' 分',work.feedback.note)+row('申请理由',work.appeal.reason)+form('decideAppeal',input('score','复核后的分数（0 至 100）',work.feedback.score,'number')+area('note','说明依据和处理结果','',900),'确认复核结果',{user,id,confirmText:'确认保留原始评价并追加本次复核记录？'}))
}
K.reviseFields=last=>{
 if(!last?.feedback?.revise)return ''
 return '<details><summary>对照上版作品与批注</summary>'+row('V'+last.n,last.work)+row('教师意见',last.feedback.note)+
 (last.marks||[]).map((m,i)=>area('response'+i,'回应 '+(i+1)+' · '+m.note,'',360,false,2)).join('')+'</details>'
}
K.answerHistory=q=>(q.responses||[]).map((answer,i)=>answer?row('回应上版批注 '+(i+1),answer):'').join('')
K.submitPreview=()=>btn('预览本次交稿','previewWork',{},'soft','eye')
handlers.previewWork=(_,b)=>{
 const form=b.closest('form'),current=K.view.work.versions.at(-1)
 const data=Object.fromEntries(new FormData(form))
 show('交稿预览 · V'+((current?.n||0)+1),row('接收人','任课教师 · 王老师')+row('作品内容',data.text||'尚未填写')+
 row('创作或返修说明',data.why||'未填写')+Object.keys(data).filter(x=>x.startsWith('response')&&data[x]).map(x=>row('逐条回应',data[x])).join('')+sub('仅提交所示文字。不会附带其他聊天、机位练习、视频或私人笔记。')+btn('继续编辑','close',{},'primary'))
}
K.audioBtn=()=>btn('录音与回听','voiceDraft',{},'soft','mic')
handlers.voiceDraft=()=>{
 const modal=$('#modal')
 show('口述练习 · 本机录音',para('本次录音用于自己回听。不会上传或随验证自动发送，关闭窗口后释放录音。若不便录音，可直接填写独立总结。')+
 '<div class="actions"><button type="button" id="micStart" class="primary">同意并开始录音</button><button type="button" id="micStop" disabled>停止录音</button></div><p id="micStatus" role="status"></p><div id="micSample"></div>')
 const start=$('#micStart'),stop=$('#micStop'),status=$('#micStatus'),sample=$('#micSample')
 let stream,recorder,url,closed=false,elapsed,started
 const finish=()=>{clearInterval(elapsed);stream?.getTracks().forEach(t=>t.stop());K.busy=false}
 const prevent=e=>{if(K.busy)e.preventDefault()}
 modal.addEventListener('cancel',prevent)
 modal.addEventListener('close',()=>{closed=true;modal.removeEventListener('cancel',prevent);finish();if(url)URL.revokeObjectURL(url)},{once:true})
 stop.onclick=()=>{if(recorder?.state==='recording'){stop.disabled=true;recorder.stop()}}
 start.onclick=async()=>{
  start.disabled=K.busy=true
  try{
   if(!navigator.mediaDevices||!window.MediaRecorder)throw Error('浏览器不支持录音，请采用文字总结。')
   stream=await navigator.mediaDevices.getUserMedia({audio:true})
   if(closed){finish();return}
   const chunks=[]
   recorder=new MediaRecorder(stream)
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
   recorder.onstop=()=>{
    finish();if(closed)return
    if(url)URL.revokeObjectURL(url)
    url=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType}))
    sample.innerHTML='<audio controls></audio><a class="btn" download="个人口述.'+(recorder.mimeType.includes('mp4')?'m4a':'webm')+'">下载这次录音</a>'
    sample.querySelector('audio').src=url;sample.querySelector('a').href=url
    start.textContent='重新录音';start.disabled=false;status.textContent='已停止，可回听或重录。'
   }
   recorder.start();started=Date.now();stop.disabled=false
   elapsed=setInterval(()=>{const t=Math.floor((Date.now()-started)/1000);status.textContent='录音中 · '+t+' 秒';if(t>=180)stop.click()},300)
  }catch(e){finish();start.disabled=false;fail(e.message)}
 }
}
K.selfEval=w=>card('理解自评',sub('自评只说明自己的感受。独立验证由教师另行核对。')+row(w.understanding||'尚未自评',w.verification?(w.assessment?.status||'已提交 · 待评价'):'待独立验证')+
 btn('我明白了','understanding',{value:'自评已理解'},'soft')+btn('还有疑问','understanding',{value:'需要再练习'},'text')+go('追问老师','help','text'))
})(globalThis.Kickoff)
