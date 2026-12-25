// Release artifacts only. Do not copy a state directory or login configuration.
import {mkdir,writeFile,copyFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {buildPilot} from '../build.mjs'
export async function buildHost(folder,sourceCommit){
 if(!folder||typeof sourceCommit!=='string'||!/^[0-9a-f]{40}$/.test(sourceCommit))throw Error('需要全新的输出目录和完整提交编号。')
 const dir=resolve(folder)
 await mkdir(dir,{mode:0o700})
 await buildPilot(dir)
 for(const file of ['server.mjs','store.mjs'])await copyFile(new URL(file,import.meta.url),resolve(dir,file))
 const manifest={private:true,type:'module',engines:{node:'>=24 <25'},sourceCommit}
 await writeFile(resolve(dir,'package.json'),JSON.stringify(manifest,null,2)+'\n')
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))await buildHost(process.argv[2],process.argv[3])
