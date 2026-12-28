'use strict'
const fs=require('node:fs'),path=require('node:path')
const {DatabaseSync}=require('node:sqlite')
const {randomUUID}=require('node:crypto')
const {hash,detect}=require('./extract.cjs')
const {defaults}=require('./connect.cjs')
const keyRE=/^[a-f\d]{64}$/
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10)
function storage(root){
 fs.mkdirSync(root,{recursive:true,mode:0o700})
 const media=path.join(root,'media')
 fs.mkdirSync(media,{recursive:true,mode:0o700})
 const db=new DatabaseSync(path.join(root,'local.sqlite'))
 db.exec('PRAGMA journal_mode=WAL;PRAGMA synchronous=FULL;PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS store(k TEXT PRIMARY KEY,v TEXT NOT NULL); CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, k TEXT UNIQUE, v TEXT NOT NULL, stamp INTEGER);')
 const get=k=>JSON.parse(db.prepare('SELECT v FROM store WHERE k=?').get(k)?.v??'null')
 const set=(k,v)=>db.prepare('INSERT INTO store(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k,JSON.stringify(v))
 const runId=get('runId')||randomUUID()
 set('runId',runId)
 const config=()=>get('config')||defaults()
 const job=id=>JSON.parse(db.prepare('SELECT v FROM jobs WHERE id=?').get(id)?.v??'null')
 const find=k=>JSON.parse(db.prepare('SELECT v FROM jobs WHERE k=?').get(k)?.v??'null')
 function record(r){
  r.updated=new Date().toISOString()
  r.intakeAt??=r.updated
  if(r.assets?.length)r.storedAt??=r.updated
  db.prepare('INSERT INTO jobs(id,k,v,stamp) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET v=excluded.v,stamp=excluded.stamp').run(r.id,r.key,JSON.stringify(r),Date.now())
  return r
 }
 function jobs(){return db.prepare('SELECT v FROM jobs ORDER BY stamp DESC').all().map(r=>JSON.parse(r.v))}
 for(const r of jobs()){
  r.intakeAt??=r.updated
  if(r.assets?.length&&!r.storedAt){
   r.storedAt=r.updated
   // Backfill metadata without moving old jobs to the top of the inbox.
   db.prepare('UPDATE jobs SET v=? WHERE id=?').run(JSON.stringify(r),r.id)
  }
  if(['queued','running'].includes(r.status))record({...r,status:'paused',stage:'上次服务中断，请手动继续。'})
 }
 const fileOf=key=>{
  if(!keyRE.test(key))throw Error('文件标识无效。')
  return path.join(media,key)
 }
 function asset(data,type,name){
  const [kind,mime,ext]=detect(data,type,name)
  const key=hash(data),file=fileOf(key)
  if(!fs.existsSync(file)){
   const tmp=path.join(media,randomUUID()+'.part')
   try{fs.writeFileSync(tmp,data,{mode:0o600,flag:'wx'});fs.renameSync(tmp,file)}
   finally{fs.rmSync(tmp,{force:true})}
  }
  return {key,kind,mime,ext,size:data.length}
 }
 function release(keys){
  const pinned=new Set(jobs().flatMap(r=>[...r.assets,...r.savedInputs||[]].map(a=>a.key)))
  for(const key of keys)if(!pinned.has(key))fs.rmSync(fileOf(key),{force:true})
 }
 function forget(id){
  const r=job(id)
  if(!r)return
  db.prepare('DELETE FROM jobs WHERE id=?').run(id)
  release([...r.assets,...r.savedInputs||[]].map(x=>x.key))
 }
 const calls=()=>get('calls')?.date===today()?get('calls').used:0
 function spend(max){
  const n=calls()
  if(n>=max)throw Error('已达到今日模型调用上限，本次未继续。')
  set('calls',{date:today(),used:n+1})
 }
 return {get,set,runId,asset,fileOf,record,find,job,jobs,forget,release,config,spend,calls,close:()=>db.close()}
}
module.exports={storage}
