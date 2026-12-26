'use strict'
// The macOS helper handles only this installation's explicit opt-in. There is no credential read API.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFile,spawn,spawnSync}=require('node:child_process')
const {promisify}=require('node:util')
const {hash}=require('./extract.cjs')
const {credential}=require('./connect.cjs')
const {keyRequired}=require('./providers.js')
const run=promisify(execFile)
const refused=()=>Error('本机钥匙串暂不可用。请检查解锁和访问权限，或取消勾选后仅在本次使用。')
function nativeHelper(root,filename,prefix){
 if(process.platform!=='darwin'||!fs.existsSync('/usr/bin/swiftc'))return null
 const source=path.join(__dirname,filename+'.swift')
 const helper=path.join(root,prefix+'-'+hash(fs.readFileSync(source)).slice(0,20))
 const env={HOME:os.homedir(),PATH:'/usr/bin:/bin:/usr/sbin:/sbin',LANG:'en_US.UTF-8',TMPDIR:os.tmpdir()}
 const check=()=>{
  try{
   const st=fs.lstatSync(helper)
   return st.isFile()&&st.uid===process.getuid()&&(st.mode&0o077)===0&&(st.mode&0o100)!==0
  }catch{return false}
 }
 let building
 async function build(){
  if(check())return
  const temp=await fs.promises.mkdtemp(path.join(root,'model-build-'))
  const out=path.join(temp,filename)
  try{
   await run('/usr/bin/swiftc',['-module-cache-path',path.join(root,'swift-cache'),source,'-o',out],
    {env,timeout:120000,maxBuffer:65536})
   await fs.promises.chmod(out,0o700)
   await fs.promises.rename(out,helper)
  }finally{await fs.promises.rm(temp,{recursive:true,force:true})}
  if(!check())throw refused()
 }
 async function prepare(){
  try{await (building??=build())}catch{throw refused()}finally{building=null}
 }
 return {prepare,check,helper,env}
}
function createViewer(root){
 const kit=nativeHelper(root,'ModelViewer','model-viewer')
 if(!kit)return null
 const unavailable=()=>Error('未能打开本机查看窗口。请检查 Mac 的身份验证设置后重试。')
 return async function view(read,signal){
  await kit.prepare()
  signal.throwIfAborted()
  if(!kit.check())throw unavailable()
  await new Promise((resolve,reject)=>{
   const viewer=spawn(kit.helper,[],{env:kit.env,timeout:90000,signal,stdio:['pipe','pipe','ignore']})
   let ready=false,reply=''
   const stop=()=>{viewer.kill();reject(unavailable())}
   viewer.on('error',stop)
   viewer.stdin.on('error',stop)
   viewer.stdout.on('data',chunk=>{
    reply+=chunk.toString('ascii')
    if(ready||!'ready\n'.startsWith(reply))return stop()
    if(reply!=='ready\n')return
    ready=true
    try{
     signal.throwIfAborted()
     const bytes=Buffer.from(read(),'utf8')
     viewer.stdin.end(bytes,()=>bytes.fill(0))
    }catch{stop()}
   })
   viewer.once('close',code=>{
    if(ready&&code===0)resolve()
    else reject(code===3?Error('已取消查看密钥。'):unavailable())
   })
  })
 }
}
function createKeychain(root){
 const kit=nativeHelper(root,'ModelKeychain','model-keychain')
 if(!kit)return null
 const {prepare,check,helper,env}=kit
 function call(op,account,value){
  if(!check())throw refused()
  const input=Buffer.from(JSON.stringify({op,account,value}))
  try{
   const result=spawnSync(helper,[],{input,env,timeout:20000,maxBuffer:4096,stdio:['pipe','pipe','ignore']})
   if(result.status!==0)throw refused()
   if(op==='get'){
    try{return credential(result.stdout.toString())}finally{result.stdout.fill(0)}
   }
  }finally{input.fill(0)}
 }
 return {prepare,get:id=>call('get',id),put:(id,x)=>call('put',id,x),remove:id=>call('remove',id)}
}
function modelKeys(root,store,vault,secrets){
 // Neither a copied database nor a different address identifies the same Keychain item.
 const id=m=>hash(JSON.stringify(['mixclassroom-model-1',fs.realpathSync(root),store.runId,m.base]))
 const restore=()=>{
  const m=store.config().model
  if(!m.remembered||!m.base||!vault)throw refused()
  try{
   const value=credential(vault.get(id(m)))
   if(!value)throw refused()
   secrets.model=value
  }catch{throw refused()}
 }
 const initial=store.config().model
 if(initial.remembered&&initial.base&&vault){
  try{restore()}catch{/* keep the saved address and show a locked status */}
 }
 const status=()=>{
  const m=store.config().model
  return {available:!!vault,remembered:!!(m.remembered&&secrets.model),locked:!!(m.remembered&&!secrets.model),
   missing:!m.remembered&&!secrets.model&&keyRequired(m)}
 }
 const prepare=async p=>{
  if(p.part==='model'&&(p.remember===true||store.config().model.remembered)){
   if(!vault)throw refused()
   try{await vault.prepare?.()}catch{throw refused()}
  }
 }
 function save(prev,next,p,value){
  const old=prev.model,m=next.model,changed=old.base!==m.base
  const persist=!p.clear&&(p.remember===true||p.remember==null&&old.remembered&&!changed)
  if(persist&&!value)throw Error('要保存到钥匙串，请填写当前地址的密钥。')
  if(persist&&!vault)throw refused()
  if(persist)m.remembered=true
  if(value||(!p.clear&&!changed&&old.savedWithKey))m.savedWithKey=true
  m.savedAt=new Date().toISOString()
  const put=persist&&(!old.remembered||changed||value!==secrets.model)
  const remove=old.remembered&&(changed||!persist)
  let wrote=false,removed=false
  try{
   if(put){vault.put(id(m),value);wrote=true}
   if(remove){vault.remove(id(old));removed=true}
   store.set('config',next)
  }catch{
   // Never accept a partial settings change as successful or log the native error.
   try{
    if(wrote&&(changed||!old.remembered))vault.remove(id(m))
    if(old.remembered&&secrets.model&&(removed||wrote&&!changed))vault.put(id(old),secrets.model)
   }catch{/* locked or unavailable */}
   throw Error('未保存模型设置。请检查钥匙串和本机存储是否可用，重新核对原配置。')
  }
 }
 return {status,prepare,save,restore}
}
module.exports={createKeychain,createViewer,modelKeys}
