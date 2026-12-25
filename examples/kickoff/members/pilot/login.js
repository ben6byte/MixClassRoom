'use strict'
const code=document.querySelector('#code'),eye=document.querySelector('#reveal')
const form=document.querySelector('#entry'),message=document.querySelector('#error'),button=form.querySelector('button[type=submit]')
function hide(){code.type='password';eye.setAttribute('aria-pressed','false');eye.setAttribute('aria-label','显示邀请码')}
eye.onclick=()=>{
 if(code.type==='text')return hide()
 code.type='text';eye.setAttribute('aria-pressed','true');eye.setAttribute('aria-label','隐藏邀请码')
}
code.oninput=()=>{code.removeAttribute('aria-invalid');message.textContent=''}
form.onsubmit=async e=>{
 e.preventDefault()
 if(button.disabled)return
 hide()
 const value=code.value.trim()
 if(!value){message.textContent='请先输入邀请码。';code.focus();return}
 button.disabled=true;button.textContent='正在验证…';message.textContent=''
 let ok=false
 try{
  const r=await fetch('/access/sign-in',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:value,remember:document.querySelector('#remember').checked}),signal:AbortSignal.timeout(15000)})
  const data=await r.json()
  if(!r.ok||!data.ok){message.textContent=data.error||'请核对邀请码后重试。';code.setAttribute('aria-invalid','true');code.select();return}
  ok=true;code.value='';location.replace('/')
 }catch{message.textContent='连接未完成，请检查网络后重试。'}finally{
  if(!ok){button.disabled=false;button.textContent='进入课堂'}
 }
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()})
