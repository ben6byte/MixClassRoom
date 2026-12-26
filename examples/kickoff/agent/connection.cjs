'use strict'
// Stateless diagnostic. Use exactly the selected service, never persist a draft credential or a provider response.
const {performance}=require('node:perf_hooks')
const {credential,modelClient,permitsModel,requireModelKey}=require('./connect.cjs')
const {serviceURL}=require('./net.cjs')

function reason(e,status,list){
 if(e.proxyHost)return '域名指向代理保留地址。请先在「本机与网络」核对代理设置。'
 if(status===401)return '身份验证失败，请检查密钥是否正确或已过期。'
 if(status===403)return '服务拒绝访问，请核对密钥权限和模型访问范围。'
 if(status===402)return '服务要求付款或充值，请检查账户余额。'
 if(status===429)return '服务限流或额度用尽，请检查用量或稍后重试。'
 if(status===404||status===405)return list?'模型列表接口不可用，请核对根地址或填入模型 ID 后直接测试。':'未找到接口或模型，请核对根地址、版本路径、协议和模型 ID。'
 if(status>=300&&status<=399)return '服务要求跳转，请直接填写最终 API 根地址。'
 if(status>=500)return '服务端暂时不可用，请稍后重试。'
 if(status>=400)return '服务拒绝请求，请检查接口协议、路径和模型 ID。'
 if(status)return list?'服务已响应，但没有返回可选模型。请手动填写文字模型 ID 再试。':'服务已响应，但没有返回可用文字。请核对接口协议和模型类型。'
 if(e.public)return e.message
 return '未能连接，请检查网络、服务地址和证书。'
}
async function probe(p,cfg,saved,opts){
 const m=cfg.model
 if(typeof p.address!=='string'||!p.address.trim())throw Error('请填写 API 根地址。')
 const base=serviceURL(p.address).href.replace(/\/+$/,'')
 if(/\/(?:chat\/completions|responses|audio\/transcriptions|models)$/i.test(base))throw Error('请填写 API 根地址，移除末尾的具体接口路径。')
 const name=typeof p.name==='string'?p.name.trim():''
 if(name.length>96||/[\0-\x1f]/.test(name))throw Error('请核对模型 ID。')
 if(!['chat','responses'].includes(p.format))throw Error('请选择接口协议。')
 const local=new URL(base).hostname==='127.0.0.1'
 const model={base,name,format:p.format,policy:p.policy}
 if(!['local','ask'].includes(p.policy))throw Error('模型 API 已停用，请选择调用范围。')
 if(!permitsModel(model))throw Error('使用外部接口前，请把调用范围切换到「允许外部服务，每次确认」。')
 if(p.consented!==true||!local&&p.approved!==true)throw Error('请确认本次连接测试。')
 if(p.clear&&p.token)throw Error('请取消勾选清除密钥，或移除新输入的密钥。')
 if(local&&Number(new URL(base).port)===opts.guardPort)throw Error('请使用模型服务的端口，不能使用本应用的端口。')
 const token=credential(p.token||'')||(!p.clear&&base===m.base?saved:'')
 requireModelKey(!p.clear&&base===m.base?m:model,token)
 const list=!name,start=performance.now()
 let httpStatus=0
 const transport=async(url,options)=>{
  const r=await opts.transport(url,{...options,timeout:30000,limit:1024*1024})
  httpStatus=r.httpStatus||200
  return r
 }
 const finish=(passed,message,models=[])=>({passed,message,models,kind:list?'list':'text',httpStatus,ms:Math.round(performance.now()-start)})
 opts.signal.throwIfAborted()
 opts.spend()
 try{
  if(list){
   const r=await transport(base+'/models',{service:true,method:'GET',signal:opts.signal,guardPort:opts.guardPort,
    headers:token?{authorization:'Bearer '+token}:{}})
   const items=JSON.parse(r.data.toString()).data
   const names=Array.isArray(items)?items.map(x=>x?.id).filter(id=>typeof id==='string'&&id.length<=96&&id.trim()&&!/[\0-\x1f]/.test(id)&&(!token||!id.includes(token))):[]
   if(!names.length)throw Error('no models')
   return finish(true,'已读到模型列表。请选一个文字模型，再测试文字调用。',[...new Set(names)].slice(0,300))
  }
  const client=modelClient(model,token,{...opts,transport,spend:()=>{}})
  await client.complete(name,'This is a connection test. Reply only OK.','OK',[],128)
  return finish(true,'文字模型已返回有效内容。')
 }catch(e){
  opts.signal.throwIfAborted()
  httpStatus=e.httpStatus||httpStatus
  const failure=finish(false,reason(e,httpStatus,list))
  if(e.proxyHost&&e.proxyHost===new URL(base).hostname)failure.proxyHost=e.proxyHost
  return failure
 }
}
module.exports={probe}
