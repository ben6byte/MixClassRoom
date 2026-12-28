// Export only the invited UI and the runtime. No database, roster or credential
// is ever read by the build. Mounted at / on its own hostname.
import {readFile,writeFile,copyFile,mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {files} from '../build.mjs'
const read=name=>readFile(new URL(name,import.meta.url),'utf8')
const entry='/examples/kickoff/'
const code=s=>s.replace(/<\/script/gi,'<\\/script')
const additions=[
 'for(let i=4;i<=20;i++){const id="p"+String(i).padStart(2,"0");globalThis.MixModel.actors[id]="学员 "+String(i).padStart(2,"0");globalThis.MixModel.students.push(id)}'
].join('\n')
export async function pilotSource(){
 const a=await files()
 a[entry+'model.js']+='\n;\n'+additions+'\n'
 a[entry+'member-ui.js']=await read('portal.js')
 const css='.mp-code{font:600 1rem ui-monospace,monospace;color:var(--accent,#1255b0)}.mp-seats .row{flex-wrap:wrap}.mp-seats .row .grow{min-width:108px}.mp-seats .actions{flex-wrap:wrap}.mp-seats button{min-height:40px}body.page-profile .card:last-child{margin-bottom:32px}'
 const login=(await read('login.html')).replace('/*LOGIN_JS*/',()=>code(gate))
 function missing(p){if(!Object.hasOwn(a,p))throw Error('未收录的联测资源 '+p);return a[p]}
 const doc=a[entry+'index.html']
  .replace(/<link rel="stylesheet" href="\.\/([a-z-]+\.css)">/g,(_,src)=>'<style>'+missing(entry+src)+'</style>')
  .replace('</head>','<style>'+css+'</style></head>')
  .replace(/<script src="([^"]+)"><\/script>/g,(_,src)=>'<script nonce="%%NONCE%%">\n'+code(missing(new URL(src,'https://internal.invalid'+entry).pathname))+'\n</script>')
 if(!doc.includes('<!--member-access-->')||!doc.includes('%%NONCE%%')||/<script\s+src=|<link rel="stylesheet"|<a [^>]* onclick=/.test(doc))throw Error('请核对本次客户端清单')
 const gateway=(await read('access.mjs')).replace("import {api as classroom} from '../worker.mjs'",'const classroom=api')
 const model=['vocational.js','atlas.js','library-core.js','lesson-flow.js','questionnaire.js','insights.js','blueprint.js','registrar.js','studio-core.js','studio-jobs.js','model.js','workflow.js'].filter(name=>a[entry+name]).map(name=>a[entry+name])
 return [...model,await read('../worker.mjs'),gateway,
  'export default makePilot(globalThis.MixModel,'+JSON.stringify(login)+','+JSON.stringify(doc)+')'
 ].join('\n;\n')
}
const gate=await read('login.js')
export async function buildPilot(dst){
 if(!dst)throw Error('请提供独立的 Worker 工程路径')
 await mkdir(resolve(dst,'drizzle'),{recursive:true})
 await mkdir(resolve(dst,'worker'),{recursive:true})
 await writeFile(resolve(dst,'worker/index.js'),await pilotSource())
 for(const sql of ['0000_trials.sql','0001_access.sql']){
  await copyFile(new URL(sql.startsWith('0000')?'../'+sql:sql,import.meta.url),resolve(dst,'drizzle',sql))
 }
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))await buildPilot(process.argv[2])
