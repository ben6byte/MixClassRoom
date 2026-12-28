'use strict'
// The two Markdown files are the source of truth. Only replace the embedded, offline data block.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8')
const html=read('index.html'),tasks=read('TASKS.md'),decisions=read('DECISIONS.md'),overview=read('../ROADMAP.md')
const block=/<script type="application\/json" id="catalog">[\s\S]*?<\/script>/
assert.ok(block.test(html))
const section=(s,begin)=>s.split('\n').find(x=>x.startsWith(begin))?.slice(begin.length).trim()
const refs=src=>[...src.matchAll(/#t(\d\d)\)/g)].map(m=>m[1])
const actions=[],stages=[],sources=[]
for(const part of tasks.split(/<a id="phase\d+"><\/a>/g).slice(1)){
 const [head,...rest]=part.split(/<a id="t\d+"><\/a>/g)
 const stage=stages.length
 const m=head.match(/## (\d+)　([^\n]+)\n\n([^\n]+)/)
 assert.equal(Number(m[1]),stage)
 stages.push({name:m[2],goal:m[3]})
 for(const text of rest){
  const h=text.match(/### T(\d\d)　([^\n]+)\n\n\*\*([^*]+)\*\*　·　([^\n]+)/)
  const base=section(text,'- **基础**').match(/^\[([^\]]+)\]\(([^)]+)\)$/)
  const field=label=>section(text,'- **'+label+'**')
  const next={id:h[1],stage,name:h[2],state:h[3],where:h[4],basis:base[1],link:base[2],
   goal:field('教师与学生'),a:field('A'),b:field('B'),test:field('验收'),needs:refs(field('依赖'))}
  assert.ok(Object.values(next).every(v=>v===0||v))
  assert.equal(next.id,String(actions.length+1).padStart(2,'0'))
  assert.ok(['本机可测','部分可测','方案待审','需联测'].includes(next.state))
  for(const id of next.needs)assert.ok(actions.some(x=>x.id===id),'Unknown or cyclic dependency '+id)
  assert.ok(next.needs.length||field('依赖')==='无')
  assert.ok(tasks.includes('<a id="t'+next.id+'"></a>'))
  actions.push(next)
 }
}
for(const line of decisions.split('\n')){
 const m=line.match(/^\| (\d+) \| \[([^\]]+)\]\((https:\/\/github\.com\/ben6byte\/MixClassRoom\/issues\/3#issuecomment-\d+)\) \| ([^|]+) \| (.+)$/)
 if(!m)continue
 const ids=refs(m[5])
 assert.equal(Number(m[1]),sources.length+1)
 assert.ok(ids.length&&ids.every(id=>actions.some(a=>a.id===id)))
 sources.push({name:m[2],link:m[3],kind:m[4],ids})
}
assert.equal(actions.length,60)
assert.equal(stages.length,10)
assert.equal(sources.length,97)
assert.equal(new Set(sources.map(s=>s.link)).size,sources.length)
for(const [doc,base] of [[tasks,__dirname],[decisions,__dirname],[overview,path.dirname(__dirname)]]){
 for(const [,raw] of doc.matchAll(/\]\(([^)]+)\)/g)){
  if(raw.startsWith('https://github.com/ben6byte/MixClassRoom/'))continue
  const [file,id]=raw.split('#'),abs=path.resolve(base,file)
  if(file)assert.ok(fs.existsSync(abs),'Missing file '+file)
  if(id){
   const target=file?fs.readFileSync(abs,'utf8'):doc
   assert.ok(target.includes('id="'+id+'"')||target.includes('# '+id),'Missing anchor '+raw)
  }
 }
}
const data=JSON.stringify({stages,actions,sources}).replaceAll('<','\\u003c')
const out=html.replace(block,()=>'<script type="application/json" id="catalog">'+data+'</script>')
if(process.argv[2]==='--write')fs.writeFileSync(path.join(__dirname,'index.html'),out)
else assert.ok(out===html,'Run node examples/kickoff/agent/roadmap/sync.cjs --write')
console.log('Roadmap OK · '+stages.length+' stages · '+actions.length+' tasks · '+sources.length+' source links')
