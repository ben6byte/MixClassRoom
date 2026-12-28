'use strict'
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const server=require('../server.cjs')
const {localAgent}=require('./service.cjs')
const {createKeychain,createViewer}=require('./model-keys.cjs')
process.umask(0o077)
const port=Number(process.argv[2]||8796)
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('请选用 1024 至 65535 范围内的端口。')
const root=path.resolve(process.argv[3]||path.join(os.homedir(),'.mixclassroom-local'))
fs.mkdirSync(root,{mode:0o700,recursive:true})
if((fs.realpathSync(root)+path.sep).startsWith(path.resolve(__dirname,'../../..')+path.sep))throw Error('本机数据目录必须放在项目仓库以外。')
// Acquire the port before opening SQLite. A second launch must not pause an active queue.
const lock=require('node:net').createServer()
const fail=()=>{console.error('本机端口不可用，请确认试用服务是否已经启动。');process.exitCode=1}
lock.once('error',fail)
lock.listen(port,'127.0.0.1',()=>{
 lock.close(()=>{
  const app=server(localAgent(root,{keychain:createKeychain(root),viewModelKey:createViewer(root)}))
  app.once('error',fail)
  app.listen(port,'127.0.0.1',()=>console.log('教师本机试用  http://127.0.0.1:'+port+'/examples/kickoff/index.html?shared=1&as=teacher&course=c1&classId=k1#brain'))
  const shutdown=()=>{app.close();app.closeAllConnections()}
  process.once('SIGINT',shutdown)
  process.once('SIGTERM',shutdown)
 })
})
