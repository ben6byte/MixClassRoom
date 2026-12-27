// Assemble exactly the runtime files, with no private project or Git metadata.
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
const read=path=>readFile(new URL(path,import.meta.url),'utf8')
const runtime=[
  'insights.js','insights-ui.js','registrar.js','roster-ui.js','roster.css','studio-core.js','studio-jobs.js','studio-ui.js','studio-room.js','studio-editor.js','teach-assist.js','studio.css',
  'index.html','ui.css','atlas.css','library.css','forms.css','design.css','teacher-nav.css','teacher-nav.js','brain.css','brain-store.js','brain.js','lesson.css','lesson-flow.js','lesson-ui.js','blueprint.js','design-files.js','design-ui.js','questionnaire.js','survey-chat.js','forms-ui.js','library-core.js','library-ui.js','inquiry.js','atlas.js','atlas-standard.js','atlas-assistant.js','atlas-ui.js','model.js','workflow.js','app.js','editing.js','desktop.js','vocational.js','course-flow.js','standard-chat.js','standard-whole.js','standard-fields.js','chat-ui.js','course-ui.js','standard-editor.js','release.js','workbench.js',
  'prelesson.js','teacher.js','standard-files.js','standards.js','classroom.js','devices.js',
  'blocking.js','review.js','student.js','operations.js','resources.js','critique.js','capture.js'
]
const entry='/examples/kickoff/',art='/docs/ui/lesson-043/src/art.js'
function replaceOnce(source,before,after) {
  if(!source.includes(before)||source.indexOf(before)!==source.lastIndexOf(before))
    throw Error('私密联测适配点已变化，请核对 '+before.slice(0,55))
  return source.replace(before,()=>after)
}
export async function files() {
  const out=Object.create(null)
  for(const name of runtime)out[entry+name]=await read('../'+name)
  out[art]=await read('../../..'+art)
  out[entry+'member-ui.js']=await read('member-ui.js')
  const html=out[entry+'index.html']
  out[entry+'index.html']=html.replace(/ onclick="[^"]*"/g,'')
    .replace('</head>','<!--member-access--></head>')
    .replace('</body>','<script src="./member-ui.js"></script></body>')
    .replace('再从本机打开示例','再用获邀账号登录')
  const assetRefs=out[entry+'index.html'].matchAll(/(?:src|href)="(\.[^"]+)"/g)
  for(const [,url] of assetRefs) {
    const path=new URL(url,'https://site.invalid'+entry).pathname
    if(!Object.hasOwn(out,path))throw Error('缺少联测资源 '+path)
  }
  // Keep changes to the hosted copy isolated. Never silently fall back to the
  // local role picker or localStorage on a private URL.
  let app=out[entry+'app.js']
  app=replaceOnce(app,"shared=params.get('shared')==='1'&&!portable","shared=true")
  app=replaceOnce(app,'K.invited=false','K.invited=true')
  app=replaceOnce(app,"const result=await response.json()",[
   "if(response.status===403||response.status===401||response.redirected){",
   "  K.dispose?.();if(modal.open)modal.close();modal.replaceChildren()",
   "  root.innerHTML='<main>'+blank('请重新核对试用身份','当前登录已失效或联测已结束。请用获邀账号重新打开。',link('返回联测入口','/'))+'</main>'",
   "  serviceState='newRun';painted++;throw Error('试用身份已变化')",
   "}",
   "const result=await response.json()"
  ].join('\n'))
  app=replaceOnce(app,"const recovered=errors||serviceState!=='ready';errors=0",[
    "if(student()&&view?.course===next.course&&view.classId===next.classId&&next.latest&&view.latest?.id!==next.latest.id)",
    "  note('收到新发布 V'+next.latest.n+' · '+next.latest.lesson)",
    "const recovered=errors||serviceState!=='ready';errors=0"
  ].join('\n'))
  out[entry+'app.js']=app.replaceAll('本机联动','私密联测').replaceAll('本机服务','联测服务')
  out[entry+'resources.js']=out[entry+'resources.js'].replaceAll('本机服务','私密联测').replace('仅限本机试用','仅限成员试用').replace('切换身份','试用身份')
  out[entry+'classroom.js']=out[entry+'classroom.js'].replace('身份切换','试用身份')
  out[entry+'teacher.js']=out[entry+'teacher.js'].replace('切换身份或打开独立窗口','核对角色和可用窗口')
  return out
}
export async function bundle() {
  const assets=await files()
  const model=assets[entry+'model.js'],flow=assets[entry+'workflow.js']
  return [assets[entry+'vocational.js'],assets[entry+'atlas.js'],assets[entry+'library-core.js'],assets[entry+'questionnaire.js'],assets[entry+'lesson-flow.js'],assets[entry+'insights.js'],assets[entry+'blueprint.js'],assets[entry+'registrar.js'],assets[entry+'studio-core.js'],assets[entry+'studio-jobs.js'],model,flow,await read('worker.mjs'),
    'export default createMemberWorker(globalThis.MixModel, '+JSON.stringify(assets)+')'].join('\n;\n')
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  if(!process.argv[2])throw Error('请指定独立联测项目中的 Worker 输出文件。')
  await writeFile(process.argv[2],await bundle())
}
