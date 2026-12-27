// Local, editable Office documents. Build only from the selected scope,
// approved fields and available resource names. No class rosters or answers.
'use strict'
;(function(g){
const node=typeof module==='object'&&module.exports
const B=node?require('./blueprint.js'):g.CourseDesign
const F=node?require('./standard-files.js'):g.StandardFiles
const {pack,baseFiles,xml,escape:e,word,sheet,office}=F
const rel='http://schemas.openxmlformats.org/package/2006/relationships'
const safe=name=>String(name||'').replace(/[\x00-\x1f\\/:*?"<>|.]/g,' ').replace(/\s+/g,' ').trim().slice(0,32)||'课程'
const num=(n,len=2)=>String(n).padStart(len,'0')
const topic=(r,i)=>'第 '+num(i+1)+' 次课　'+(r.topic||'待定')+(r.variant?'（'+r.variant+'）':'')
const nHours=r=>r.hours+' 学时 · 理论 '+r.theory+' / 实践 '+(r.hours-r.theory)
const names={overall:'课程整体设计',schedule:'授课计划',unit:'课程单元设计',catalog:'单元设计目录',excel:'授课计划',all:'课程设计文件'}
const type={docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',zip:'application/zip'}
function header(src,plan,label){
 const sum=B.total(plan)
 return [
  [src.d.name,src.title,'标准 V'+src.edition,label].filter(Boolean).join('　·　'),
  '共 '+plan.rows.length+' 次课，已排 '+sum.hours+' / '+src.hours+' 学时（理论 '+sum.theory+'、实践 '+sum.practice+'），每学时 '+plan.minutes+' 分钟。',
  ...(src.survey?['学情依据　《'+src.survey.title+'》V'+src.survey.version+'　已交 '+src.survey.submitted+' / '+src.survey.total+' 份']:[])
 ]
}
function tasks(src,plan){
 const by=new Map()
 for(const r of plan.rows){
  const module=src.modules.find(x=>x.id===r.moduleId)?.title||'未关联模块'
  const key=JSON.stringify([module,r.project])
  if(!by.has(key))by.set(key,[module,r.project,[],0,0,0])
  const a=by.get(key)
  if(!a[2].includes(+r.week))a[2].push(+r.week)
  a[3]+=r.hours;a[4]+=r.theory;a[5]+=r.hours-r.theory
 }
 return [['参考模块','项目','周次','学时','理论','实践'],...Array.from(by.values(),([m,title,weeks,...nums])=>[m,title,weeks.join('、'),...nums])]
}
function summary(src,plan){
 const s=B.total(plan)
 return [...tasks(src,plan),['合计','共 '+plan.rows.length+' 次课',s.weeks+' 周',s.hours,s.theory,s.practice]]
}
function details(src,plan){
 return [['周次','课次','项目','任务主题','方案','学时','理论','实践','学习任务','预期成果','教学重点','教学难点','思政要素','课后任务','线上章节','参考模块','本班调课记录'],
  ...plan.rows.map((r,i)=>[r.week,i+1,r.project,r.topic,r.variant,r.hours,r.theory,r.hours-r.theory,r.task,r.outcome,r.focus,r.difficulty,r.civic,r.homework,r.chapter,src.modules.find(m=>m.id===r.moduleId)?.title||'',reasons(plan,r)[0]?.body||''])]
}
function reasons(plan,row){
 const list=(plan.moves||[]).filter(m=>!row||m.from===row.id||m.to===row.id)
 return list.length?[{title:'本班调课记录',body:list.map(m=>m.note+'\n'+m.reason+(m.batch?'　参考发放 '+m.batch+' · V'+m.version:'')).join('\n')}]:[]
}
function outline(src,plan){
 const items=B.outline.map(([k,title])=>({title,body:plan.outline[k]||'待补充'}))
 items[0].table=[['课程名称','专业','类型','适用范围'],[src.d.name,src.d.major,src.d.type,src.title]]
 items[2].body=(src.survey?'依据《'+src.survey.title+'》V'+src.survey.version+'，本班已交 '+src.survey.submitted+' / '+src.survey.total+' 份。\n':'')+items[2].body
 items[3].body='课程标准 V'+src.edition+'\n'+(src.target||'请先补全课标目标')+'\n目标达成证据\n'+items[3].body
 items[8].table=summary(src,plan)
 items[8].width=[23,27,20,10,10,10]
 return items.concat(reasons(plan))
}
function schedule(src,plan){
 return [...reasons(plan),{title:'教学项目与学时分配',table:summary(src,plan),width:[23,27,20,10,10,10]},
 {title:'周次、学习任务与评价',table:[['周次与学时','项目与学习任务','重点与难点','成果与思政要素','课后安排'],
  ...plan.rows.map((r,i)=>['第 '+r.week+' 周\n第 '+(i+1)+' 次课\n'+nHours(r),[r.project,r.topic,r.variant,r.task].filter(Boolean).join('\n'),
   '重点　'+r.focus+'\n难点　'+r.difficulty,'成果　'+r.outcome+'\n思政　'+r.civic,[r.homework,r.chapter].filter(Boolean).join('\n')])],width:[14,26,20,23,17]}]
}
function unit(src,plan,r,resources){
 const u=B.unitFor(src,plan,r),i=plan.rows.indexOf(r)
 const used=s=>resources.find(x=>x.id===s.resource)?.title||(s.resource?'授权已变更，待替换':'')
 const pairs=rows=>rows.map(([k,v])=>k+'　'+(v||'待填写')).join('\n')
 return [
  {title:'单元信息',body:topic(r,i)+'\n第 '+r.week+' 周 · '+nHours(r)+' · '+B.minutesOf(plan,r)+' 分钟\n项目　'+r.project+'\n参考模块　'+(src.modules.find(m=>m.id===r.moduleId)?.title||'暂未指定')+'\n'+u.professional},
  ...reasons(plan,r),{title:'学习任务与成果',body:pairs([['学习任务',r.task],['交付成果',r.outcome],['导入问题',u.question]])},
  {title:'单元目标与重难点',body:pairs([['单元目标',u.goal],['教学重点',r.focus],['教学难点',r.difficulty],['思政要素',r.civic]])},
  {title:'授课流程',body:'已排 '+u.flow.reduce((n,x)=>n+x.minutes,0)+' 分钟 · '+u.mode,table:[['环节与时间','教师活动','学生活动','设计意图','资源与活动'],...u.flow.map(s=>[s.title+'\n'+s.minutes+' 分钟',s.teacher,s.student,s.why,[s.kind,used(s)].filter(Boolean).join('\n')])],width:[15,25,25,18,17]},
  {title:'板书与呈现',body:u.board},
  {title:'教学资源与准备',body:[u.materials,...u.flow.filter(s=>s.resource).map(s=>s.title+'　'+used(s))].join('\n')},
  {title:'任务单与评价',body:pairs([['学习任务单',u.task],['评价依据',u.rubric],['练习设计',u.practice],['递进路径',u.progression],['反馈方式',u.feedback],['课后迁移',u.transfer]])},
  {title:'分层支持与调整',body:pairs([['基础支持',u.support],['拓展挑战',u.stretch],['课堂调整',u.adjustment]])},
  {title:'课后反思',body:u.reflection||'授课后填写实际完成情况、作品证据和下次调整。'},
  {title:'数字资源设计',body:pairs([['微课脚本',u.video],['动画分镜',u.storyboard],['线上章节',r.chapter],['线上学习',u.online]])},
  {title:'教学检查',body:quality(src,plan,r)}
 ]
}
function quality(src,plan,r){
 const flags=B.checks(src,plan).filter(x=>!r||!x.id||x.id===r.id)
 return (flags.length?flags.map(x=>'· '+x.msg).join('\n'):'本次学时、流程和任务检查通过。')+'\n□ 核对课标与目标　　□ 检查资源授权　　□ 预演课堂流程'
}
function catalog(src,plan){
 return [{title:'按课次查找',table:[['课次','周次','项目与主题','学时','文件名'],...plan.rows.map((r,i)=>[i+1,r.week,[r.project,r.topic,r.variant].filter(Boolean).join('\n'),r.hours,unitName(r,i)])],width:[9,9,34,9,39]},
  {title:'全课检查',body:quality(src,plan)}]
}
const unitName=(r,i)=>num(i+1,3)+'-第'+num(r.week)+'周-'+safe(r.topic)+'.docx'
// Small, self-contained Office Open XML writer. All values are ordinary
// text / numeric cells, including user input that begins with '='.
function run(text,sz,bold,color){
 return '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="微软雅黑"/>'+(bold?'<w:b/>':'')+'<w:color w:val="'+color+'"/><w:sz w:val="'+sz+'"/></w:rPr><w:t xml:space="preserve">'+e(text)+'</w:t></w:r>'
}
function paragraph(text,role='text'){
 const [sz,bold,col,before,after]={
  text:[22,false,'243752',0,92],title:[38,true,'102949',80,190],heading:[28,true,'1358AB',230,108],
  small:[19,false,'546783',0,65],column:[19,true,'FFFFFF',0,0],cell:[19,false,'243752',0,28],brand:[18,true,'175CA9',0,68]
 }[role]
 const line=role==='cell'||role==='column'?292:355
 return String(text??'').split(/\r?\n/).map(t=>'<w:p><w:pPr>'+(bold&&role!=='column'?'<w:keepNext/>':'')+'<w:spacing w:before="'+before+'" w:after="'+after+'" w:line="'+line+'" w:lineRule="auto"/>'+(role==='heading'?'<w:outlineLvl w:val="0"/>':'')+'</w:pPr>'+run(t,sz,bold,col)+'</w:p>').join('')
}
function grid(table,width,space){
 const cols=(width||table[0].map(()=>100/table[0].length)).map(w=>Math.floor(w/100*space))
 const borders=['top','left','bottom','right','insideH','insideV'].map(t=>'<w:'+t+' w:val="single" w:sz="5" w:color="C8D6E8"/>').join('')
 const margins=['top','left','bottom','right'].map(t=>'<w:'+t+' w:w="85" w:type="dxa"/>').join('')
 return '<w:tbl><w:tblPr><w:tblW w:w="'+space+'" w:type="dxa"/><w:tblBorders>'+borders+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>'+margins+'</w:tblCellMar></w:tblPr><w:tblGrid>'+
  cols.map(w=>'<w:gridCol w:w="'+w+'"/>').join('')+'</w:tblGrid>'+
  table.map((cells,i)=>'<w:tr><w:trPr>'+(i?'':'<w:tblHeader/>')+'</w:trPr>'+cells.map((v,j)=>'<w:tc><w:tcPr><w:tcW w:w="'+cols[j]+'" w:type="dxa"/><w:shd w:val="clear" w:fill="'+(i?i%2?'FFFFFF':'F1F6FC':'1A599A')+'"/><w:vAlign w:val="center"/></w:tcPr>'+paragraph(v,i?'cell':'column')+'</w:tc>').join('')+'</w:tr>').join('')+'</w:tbl>'
}
function documentBytes(title,meta,parts,wide=false){
 const main='word/document.xml',foot='word/footer1.xml'
 const body=paragraph('弥帧上课　 /　教师工作稿','brand')+paragraph(title,'title')+meta.map(t=>paragraph(t,'small')).join('')+
  parts.map((p,i)=>paragraph(num(i+1)+'　'+p.title,'heading')+(p.body?paragraph(p.body):'')+(p.table?grid(p.table,p.width,wide?14838:9906):'')).join('')
 const page=wide?'<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>':'<w:pgSz w:w="11906" w:h="16838"/>'
 return pack({...baseFiles(main,{[main]:'wordprocessingml.document.main',[foot]:'wordprocessingml.footer'}),
  'word/_rels/document.xml.rels':xml+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/footer" Target="footer1.xml"/></Relationships>',
  [foot]:xml+'<w:ftr xmlns:w="'+word+'"><w:p><w:pPr><w:jc w:val="right"/></w:pPr>'+run(title+'　 /　',18,false,'546783')+'<w:fldSimple w:instr="PAGE"><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>',
  [main]:xml+'<w:document xmlns:w="'+word+'" xmlns:r="'+office+'"><w:body>'+body+'<w:sectPr><w:footerReference w:type="default" r:id="rId1"/>'+page+'<w:pgMar w:top="1080" w:right="1000" w:bottom="1080" w:left="1000" w:header="520" w:footer="520" w:gutter="0"/></w:sectPr></w:body></w:document>'})
}
function worksheet(values,widths,title,meta){
 const col=n=>String.fromCharCode(65+n)
 const last=col(widths.length-1),size=values.length+2
 const cols=widths.map((width,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+width+'" customWidth="1"/>').join('')
 const rows=[[title],[meta],...values].map((cells,i)=>{
  const lineCount=(t,j)=>String(t??'').split('\n').reduce((n,x)=>n+Math.max(1,Math.ceil([...x].reduce((a,c)=>a+(c.charCodeAt(0)>255?2:1),0)/(widths[j]-2))),0)
  const h=i===0?31:i===1?Math.max(40,meta.split('\n').length*18+5):i===2?28:Math.min(405,Math.max(30,Math.max(...cells.map(lineCount))*17+9))
  const parts=cells.map((v,j)=>{
   const loc=col(j)+(i+1)
   const s=i===0?1:i===1?2:i===2?3:i%2?0:4
   return typeof v==='number'?'<c r="'+loc+'" s="'+s+'"><v>'+v+'</v></c>':'<c r="'+loc+'" s="'+s+'" t="inlineStr"><is><t xml:space="preserve">'+e(v)+'</t></is></c>'
  }).join('')
  return '<row r="'+(i+1)+'" ht="'+h+'" customHeight="1">'+parts+'</row>'
 }).join('')
 return xml+'<worksheet xmlns="'+sheet+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:'+last+size+'"/>'+
 '<sheetViews><sheetView workbookViewId="0"><pane xSplit="2" ySplit="3" topLeftCell="C4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>'+
 '<cols>'+cols+'</cols><sheetData>'+rows+'</sheetData><autoFilter ref="A3:'+last+size+'"/><mergeCells count="2"><mergeCell ref="A1:'+last+'1"/><mergeCell ref="A2:'+last+'2"/></mergeCells>'+
 '<pageMargins left="0.25" right="0.25" top="0.45" bottom="0.45" header="0.2" footer="0.2"/><pageSetup paperSize="'+(widths.length>8?'8':'9')+'" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>'
}
function excel(src,plan,meta){
 const main='xl/workbook.xml',s1='xl/worksheets/sheet1.xml',s2='xl/worksheets/sheet2.xml',sty='xl/styles.xml'
 const fonts=[['FF223651',11],['FF124A91',15],['FFFFFFFF',11]].map(([color,size],i)=>'<font>'+(i?'<b/>':'')+'<sz val="'+size+'"/><color rgb="'+color+'"/><name val="微软雅黑"/></font>').join('')
 const fills=['FF1A599A','FFF0F6FC'].map(color=>'<fill><patternFill patternType="solid"><fgColor rgb="'+color+'"/><bgColor indexed="64"/></patternFill></fill>').join('')
 const xf=[[0,0],[1,0],[0,3],[2,2],[0,3]].map(([f,b])=>'<xf numFmtId="0" fontId="'+f+'" fillId="'+b+'" borderId="0" xfId="0" applyAlignment="1" applyFill="1" applyFont="1"><alignment vertical="center" wrapText="1"/></xf>').join('')
 const styles=xml+'<styleSheet xmlns="'+sheet+'"><fonts count="3">'+fonts+'</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+fills+'</fills>'+
 '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5">'+xf+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
 return pack({...baseFiles(main,{[main]:'spreadsheetml.sheet.main',[s1]:'spreadsheetml.worksheet',[s2]:'spreadsheetml.worksheet',[sty]:'spreadsheetml.styles'}),
  [main]:xml+'<workbook xmlns="'+sheet+'" xmlns:r="'+office+'"><sheets><sheet name="项目与学时" sheetId="1" r:id="rId1"/><sheet name="周次授课计划" sheetId="2" r:id="rId2"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':xml+'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+office+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+office+'/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="'+office+'/styles" Target="styles.xml"/></Relationships>',
  [sty]:styles,[s1]:worksheet(summary(src,plan),[30,34,27,11,11,11],src.d.name+' · 项目与学时分配',meta.join('\n')),
  [s2]:worksheet(details(src,plan),[9,9,24,28,15,9,9,9,32,27,26,26,25,28,22,24,42],src.d.name+' · 周次授课计划',meta.join('\n'))})
}
function make(src,raw,kind,options={}){
 if(!Object.hasOwn(names,kind))throw Error('请先选择导出内容。')
 const plan=B.parsePlan(raw,src),meta=header(src,plan,options.label||'工作稿')
 const row=plan.rows.find(r=>r.id===options.unit),resources=options.resources||[]
 const doc=(key,item)=>{
  if(key==='excel')return excel(src,plan,meta)
  if(key==='unit'&&!item)throw Error('请先选择一个授课单元。')
  const contents=key==='unit'?unit(src,plan,item,resources):key==='schedule'?schedule(src,plan):key==='catalog'?catalog(src,plan):outline(src,plan)
  return documentBytes(names[key],meta,contents,key==='schedule')
 }
 const ext=kind==='excel'?'xlsx':kind==='all'?'zip':'docx'
 let bytes
 if(kind==='all'){
  const parts={'01-课程整体设计.docx':doc('overall'),'02-授课计划.docx':doc('schedule'),'02-授课计划.xlsx':doc('excel'),'03-课程单元设计/000-单元设计目录.docx':doc('catalog')}
  plan.rows.forEach((r,i)=>{parts['03-课程单元设计/'+unitName(r,i)]=doc('unit',r)})
  bytes=pack(parts)
 }else bytes=doc(kind,row)
 const name=[safe(src.d.name),safe(src.scopeName),names[kind]].join('-')+(kind==='unit'?'-'+unitName(row,plan.rows.indexOf(row)):'.'+ext)
 return {name,bytes,blob:new Blob([bytes],{type:type[ext]})}
}
const api={make,outline,schedule,unit,summary,details,names}
if(node)module.exports=api
else g.CourseDesignFiles=api
})(globalThis)
