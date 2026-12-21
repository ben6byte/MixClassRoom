const {start,path,base,fs}=require('./check.cjs')
start(async page=>{
const files=fs.readdirSync(path.join(base,'ui')).filter(n=>n.endsWith('.png'))
const [text,list]=await page.evaluate(files=>{
const lookup=f=>{const name=files.find(n=>n.startsWith(f.code+'-'));if(!name)throw Error(f.code);return '['+f.code+'](ui/'+name.replaceAll(' ','%20').replaceAll('　','%E3%80%80')+')'}
const text=chapters.map((c,i)=>{
let phones=c.phones.map((k,i)=>fkey(c,i)+' '+ph[k].title).join(' · ')
return '### '+c.num+'　'+c.title+'　'+c.span+'\n\n'+c.focus+'\n\n'+dkey(c)+' '+dname(c)+'　/　'+phones+'\n\n'+c.shots.map(q=>'**'+q.id+'　'+q.span+'　'+q.shot+'**\n\n'+q.action+'\n\n> '+q.voice+'\n\n画面顺序　'+sequence(q.id).map(lookup).join(' → ')).join('\n\n')+'\n\n取景建议　'+direction[i]+'\n\n本章结果　'+c.end
}).join('\n\n')
const list=chapters.map(ch=>'## '+ch.num+'　'+ch.title+'　'+ch.span+'\n\n'+frames.filter(f=>f.c===ch).map(f=>'- '+lookup(f).replace('](ui/','](')+'　'+f.who+'　'+f.name+'　'+f.note).join('\n')).join('\n\n')
return [text,list]
},files)
fs.writeFileSync(path.join(base,'演示策划与分镜.md'),fs.readFileSync(path.join(__dirname,'plan.md'),'utf8').replace('](../index.html)','](index.html)').replace('{{SHOTS}}',text))
fs.writeFileSync(path.join(base,'ui/图号索引.md'),'# 弥帧上课 · 70 张评审界面图\n\n点图号查看原图。M 为手机，D 为电脑，P 为 Pad，S 为三端对照，B 为教室大屏。人物、成绩和操作结果为样例。\n\n'+list+'\n')
})
