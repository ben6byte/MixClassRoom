'use strict'
// 只在虚构数据上核对这份评审包。前三项重放 64735f3 的行为，后续检查离线目标示例。
// 运行方式见 research.md。若产品流程已更新，应将历史复现与新产品验收分开维护。
const {test} = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const M = require('../../../examples/kickoff/model.js')
require('../../../examples/kickoff/workflow.js')
const L = require('../../../examples/kickoff/library-core.js')
const A = require('../../../examples/kickoff/atlas.js')
const at = '2026-12-26T00:00:00.000Z'

function demo(options) {
  let state = M.init(options)
  const ctx = {course:'c1',classId:'k1',roomId:''}
  function run(user,action,data={}) {
    const result = M.update(state,user,action,data,ctx,at)
    state = result.state
    if (result.result.roomId) ctx.roomId = result.result.roomId
    return result.result
  }
  const view = (user='teacher') => M.stateFor(state,user,ctx.course,ctx.classId,ctx.roomId,at)
  return {run,view,teacher:(action,data)=>run('teacher',action,data)}
}

test('L01 现状 | 私人归档增加教师检索命中，学生要等授权和发布，撤权后不可见',()=>{
  const {teacher,view} = demo({vocational:true,explore:true})
  const title = '评审用虚构资料甲'
  const {id} = teacher('kbCollect',{title,source:'教师自编',format:'文本',
    purpose:'知识讲解',content:'虚构材料',nodeIds:['knowledge1']})
  function inspect(count,indexed,visible) {
    const teacherView = view()
    assert.equal(L.query(teacherView,{all:true},at).list.length,count)
    assert.equal(L.query(teacherView,{kind:'knowledge',node:'knowledge1'},at)
      .list.some(item=>item.f.id===id),indexed)
    assert.equal(JSON.stringify(view('li')).includes(title),visible)
  }
  inspect(14,false,false)
  teacher('archive',{id,shelf:'个人知识库',scope:'private'})
  inspect(15,true,false)
  teacher('link',{id})
  assert.throws(()=>teacher('publish'),/授权/)
  inspect(15,true,false)
  teacher('archive',{id,shelf:'个人知识库',scope:'class'})
  inspect(15,true,false)
  teacher('publish')
  inspect(15,true,true)
  teacher('revokeResource',{id})
  inspect(15,true,false)
})

test('L02 现状 | 对比原有关联、单一最佳关联、四类及五类关联',()=>{
  const v = demo({vocational:true,explore:true}).view()
  const seed = v.resources.filter(f=>f.sample)
  const nodes = v.atlas.nodes
  assert.deepEqual([seed.length,nodes.length,seed.flatMap(f=>f.nodeIds).length],[14,35,43])
  function hits(f,nodeIds) {
    const isolated = {...v,resources:[{...f,nodeIds}]}
    return nodes.filter(n=>L.query(isolated,{kind:n.kind,node:n.id},at).list.length).length
  }
  const all = seed.map(f=>hits(f,f.nodeIds))
  function counts(series) {
    return [series.reduce((n,h)=>n+h,0),series.filter((h,i)=>h<all[i]).length]
  }
  const four = ['knowledge','skill','course','value']
  const keep = kinds=>seed.map(f=>hits(f,f.nodeIds.filter(id=>kinds.includes(A.get(v.atlas,id).kind))))
  assert.deepEqual(counts(all),[110,0])
  assert.deepEqual(counts(seed.map(f=>Math.max(...f.nodeIds.map(id=>hits(f,[id]))))),[88,12])
  assert.deepEqual(counts(keep(four)),[96,12])
  assert.deepEqual(counts(keep([...four,'quality'])),[100,8])
})

test('L03 历史基线 | 旧课堂只允许被指定者提交，不能把这项通过视为 D1 实现',()=>{
  const {view,teacher,run} = demo()
  teacher('draft',{team:'lead'})
  teacher('publish')
  teacher('start',{id:view().releases[0].id})
  teacher('control',{kind:'activity',value:true})
  run('li','groupCreate',{name:'演算组'})
  const id = view('li').room.groups[0].id
  run('lin','groupJoin',{id})
  run('li','groupWrite',{text:'模拟机位图',revision:1})
  teacher('designate',{id,user:'lin'})
  assert.throws(()=>run('li','groupSubmit',{revision:2}),/指定提交人/)
  run('lin','groupSubmit',{revision:2})
  assert.equal(view('li').room.groups[0].submitted.by,'lin')
  assert.throws(()=>run('lin','groupSubmit',{revision:2}),/已经提交/)
})

// 只复用同目录自编样例中的纯状态函数，避免另写一份“正确”算法来替代被测逻辑。
const file = name=>fs.readFileSync(path.join(__dirname,name),'utf8')
const html = file('review.html')
const fixture = JSON.parse(html.match(/<script type="application\/json" id="fixtures">([\s\S]*?)<\/script>/)[1])
const logic = html.match(/<script id="logic">([\s\S]*?)<\/script>/)[1]
const review = vm.runInNewContext(logic+'\ncreateReview(fixture)',{fixture},{timeout:1000})
const {initial,change,scores,minutes} = review
const totals = state=>Array.from(scores(state),r=>r.total.toFixed(2))
const advance = state=>change(state,'advance-'+state.step)

test('P01 全景入口 | 十二个唯一入口，两张卡同指统一作业，考试独立',()=>{
  const cards = fixture.cards
  assert.equal(cards.length,12)
  assert.equal(new Set(cards.map(c=>c[0])).size,12)
  const byName = name=>cards.find(c=>c[0]===name)
  assert.match(byName('智能题库')[4],/^作业 → 题库与作业库 → 单题/)
  assert.match(byName('作业库')[4],/^作业 → 题库与作业库 → 整份作业/)
  assert.match(byName('考试库')[4],/^考试 → 试卷 → 考试场次/)
  assert.ok(cards.every(c=>c.length===9&&c[8]>=0&&c[8]<4))
})

test('P02 一次发放 | 入口不重复，重新练习与母稿更新不改发布对象',()=>{
  let s=initial()
  assert.equal(change(s,'again').again,false)
  for(const cmd of ['slides','chapter','chapter','slides']) s=change(s,cmd)
  assert.deepEqual([...s.places],['我的作业','课件第 5 页','课程章节'])
  assert.equal(s.again,false)
  s=change(change(s,'again'),'edit')
  assert.equal(s.revised,true)
  assert.equal(s.again,true)
  assert.equal(s.places.length,3)
  assert.deepEqual(totals(s),['35.06','33.70'])
})

test('P03 小组返修 | 上传失败和驳回保留原稿，复评并公布只替换一项',()=>{
  let s=initial()
  const old=totals(s)
  assert.deepEqual(old,['35.06','33.70'])
  assert.equal(fixture.weights.reduce((a,b)=>a+b),100)
  assert.deepEqual(Array.from(scores(s),r=>r.board.toFixed(2)),['10.56','10.20'])
  for(let i=1;i<=8;i++) {
    s=advance(s)
    assert.equal(s.step,i)
    assert.equal(s.version,i<3?1:i<8?2:3)
    assert.deepEqual(totals(s),old)
    if(i===6) {
      s=change(s,'deny')
      assert.equal(s.step,5)
      assert.equal(s.version,2)
      s=advance(s)
    }
  }
  const published=advance(s)
  const twice=change(published,'advance-8')
  assert.deepEqual(totals(published),['35.56','34.20'])
  assert.deepEqual(totals(twice),totals(published))
  assert.deepEqual(totals(change(twice,'retry')),old)
})

test('P04 下节课 | 样本分母、重复采纳、依据变化与撤销',()=>{
  assert.deepEqual([fixture.teams,fixture.known,fixture.issues],[8,6,4])
  const adopted=change(change(initial(),'adopt'),'adopt')
  assert.deepEqual([...minutes(adopted)],[7,3,5,20,10])
  const stale=change(adopted,'change')
  assert.equal(stale.evidenceChanged,true)
  assert.deepEqual([...minutes(stale)],[7,3,5,20,10])
  const undo=change(stale,'undo')
  assert.deepEqual([...minutes(undo)],[15,20,10])
  assert.equal(change(undo,'adopt').adopted,false)
  for(const state of [initial(),adopted,stale,undo]) assert.equal(minutes(state).reduce((a,b)=>a+b),45)
})

test('P05 四类工具 | 四种不同输出，切换不清空已走过的流程',()=>{
  const names=['活动库','AI 实践库','AI 课堂库','AI 智能体库']
  const outputs=new Set()
  let s=change(advance(initial()),'chapter')
  names.forEach((name,index)=>{
    s=change(s,'tool-'+index)
    const card=fixture.cards[8+s.mode]
    assert.equal(card[0],name)
    outputs.add(card[6])
    assert.equal(s.step,1)
    assert.equal(s.places.length,2)
  })
  assert.equal(outputs.size,4)
  assert.equal(change(s,'reset').places.length,1)
})

test('交付 | 相对链接全部可定位，离线展示页没有外部资源依赖',()=>{
  assert.doesNotMatch(html,/<(?:link|script|img|iframe|source|audio|video)\b[^>]*(?:src|href)\s*=|@import|https?:\/\/|\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/i)
  for(const doc of ['README.md','research.md','development.md']) {
    const md=file(doc)
    for(const [,href] of md.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      if(href.startsWith('https://'))continue
      const target=path.resolve(__dirname,href.split('#')[0])
      assert.ok(fs.existsSync(target),doc+' missing '+href)
    }
  }
  const cases=file('development.md').match(/^\| (?:[RABCDIX]\d\d) \|/gm)
  assert.equal(cases.length,23)
  assert.equal(new Set(cases).size,23)
})
