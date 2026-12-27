'use strict'
const get=id=>document.getElementById(id)
const put=(id,text)=>{if(get(id).textContent!==text)get(id).textContent=text}
let busy=false
async function refresh(){
 if(busy||document.hidden)return
 busy=true
 try{
  const res=await fetch('/phase/progress',{cache:'no-store'})
  if(!res.ok)throw Error()
  const s=await res.json()
  put('response',s.submitted+' / '+s.total+' 人')
  put('design',s.design?'V'+s.design:'待保存')
  put('unit',s.unit?'来自 V'+s.unit:'待转入')
  put('release',s.releases?s.releases+' 次':'未发布')
  put('receipt',s.jobs?s.submissions+' 份':'暂无作业')
  put('health','本机已连接')
  get('health').classList.remove('offline')
 }catch{
  put('health','已断开，保留上次读数')
  get('health').classList.add('offline')
 }finally{busy=false}
}
document.addEventListener('visibilitychange',refresh)
window.addEventListener('pageshow',refresh)
setInterval(refresh,5000)
