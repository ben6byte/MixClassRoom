'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {warp,changedRatio,pageDetector,detectPage}=require('./capture.js')

function page(value=205,w=160,h=90){
 const data=new Uint8ClampedArray(w*h*4)
 for(let i=0;i<data.length;i+=4)data.set([value,value,value,255],i)
 return data
}
function title(rows=5){
 const data=page()
 for(let y=15;y<15+rows;y++)for(let x=18;x<69;x++)data.set([24,46,74,255],(y*160+x)*4)
 return data
}

test('同一底版仅改标题也能拍到，返回原页可再次记录',()=>{
 const d=pageDetector(),a=page(),b=title()
 const ratio=changedRatio(a,b)
 assert.ok(ratio>.01&&ratio<.03)
 d.remember(a,0)
 assert.equal(d.ready(b,2),false)
 assert.equal(d.ready(b,2.35),false)
 assert.equal(d.ready(b,2.70),true)
 assert.equal(d.since,2)
 d.remember(b,2.70)
 for(let i=1;i<=18;i++)assert.equal(d.ready(b,2.70+.35*i),false)
 assert.equal(d.ready(a,10),false)
 assert.equal(d.ready(a,10.35),false)
 assert.equal(d.ready(a,10.70),true)
})

test('快速过渡、手动补拍和镜头校正不会造成紧接着重复自动拍摄',()=>{
 const d=pageDetector(),a=page(),b=title()
 d.remember(a,0)
 for(let i=1;i<8;i++)assert.equal(d.ready(title(i),i*.35),false)
 d.reset()
 assert.equal(d.ready(b,3),false)
 assert.equal(d.ready(b,3.35),false)
 d.remember(b,3.4)
 for(let i=0;i<7;i++)assert.equal(d.ready(b,3.5+i*.35),false)
 d.remember(a,6)
 for(let i=1;i<=3;i++)assert.equal(d.ready(b,6+i*.35),false)
 assert.equal(d.ready(b,7.4),true)
})

test('屏幕亮度轻微漂移和零星噪点不算翻页',()=>{
 const a=page(165),d=pageDetector()
 d.remember(a,0)
 for(let i=1;i<=15;i++){
  const b=page(165+i*2)
  for(let j=0;j<12;j++)b.set([2,5,11,255],((j*161+i*13)*4))
  assert.equal(d.ready(b,i*.35),false)
 }
})

test('梯形投影的框外物体不影响自动拍页，导出页四角与选区相符',()=>{
 const w=321,h=181,a=page(75,w,h),b=a.slice()
 const q=[[.24,.1],[.76,.1],[.96,.9],[.04,.9]]
 for(let y=19;y<75;y++)for(const x0 of [15,285])for(let x=x0;x<x0+22;x++)b.set([251,250,248,255],(y*w+x)*4)
 const out=data=>warp(data,w,h,q,160,90,page(),.02)
 assert.equal(changedRatio(out(a),out(b)),0)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)a.set([x>>1,y,0,255],(y*w+x)*4)
 const n=warp(a,w,h,q,160,90,page())
 ;[0,159,160*90-1,160*89].forEach((idx,i)=>{
  const [x,y]=q[i]
  assert.equal(n[4*idx],Math.round(x*(w-1))>>1)
  assert.equal(n[4*idx+1],Math.round(y*(h-1)))
 })
 assert.throws(()=>warp(a,w,h,[[0,0],[0,0],[0,0],[0,0]],160,90,page()),/四角/)
})

test('深色和亮色整页均可在倾斜投影上找到边界，标题不会代替外框',()=>{
 const w=480,h=270,q=[[88,23],[390,37],[451,231],[46,246]]
 for(const dark of [false,true]){
  const pixels=page(dark?225:43,w,h)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(!q.every(([a,b],j)=>{
    const [u,v]=q[(j+1)%4]
    return (u-a)*(y-b)-(v-b)*(x-a)>=0
   }))continue
   const label=x>120&&x<336&&y>76&&y<100
   const level=(dark!==label?28:235)+((x+y)%7)
   pixels.set([level,level,level,255],(y*w+x)*4)
  }
  const edges=detectPage(pixels,w,h)
  assert.ok(edges)
  for(const [i,[u,v]] of edges.entries()){
   assert.ok(Math.abs(u*(w-1)-q[i][0])<=2)
   assert.ok(Math.abs(v*(h-1)-q[i][1])<=2)
  }
 }
})
test('无边界、只有小标题、缺少一边时不替换教师手动边框',()=>{
 assert.equal(detectPage(page(),160,90),null)
 assert.equal(detectPage(title(),160,90),null)
 const p=page()
 for(let y=12;y<=79;y++)for(let x=0;x<143;x++)p.set([30,37,43,255],(y*160+x)*4)
 assert.equal(detectPage(p,160,90),null)
})

const {trackOf,pageAt,setTime,movePage,validateTrack,stamp}=require('./capture.js')
test('换页校准按原始录音定位，三分钟示例在 45 秒和 130 秒切图',()=>{
 const p={shots:[{file:1,time:.0123},{file:2,time:46},{file:3,time:138}],duration:180}
 const track=trackOf(p)
 setTime(track,1,45,180);setTime(track,2,130,180);validateTrack(p,track)
 assert.deepEqual([0,44.99,45,129.999,130,179.99].map(t=>pageAt(track,t)),[0,0,1,1,2,2])
 assert.deepEqual(p.shots.map(s=>s.time),[.0123,46,138])
 assert.equal(stamp(130),'2:10.00')
 assert.equal(stamp(59.999),'1:00.00')
})
test('调整合成图片顺序不破坏原始文件与换页时间，编辑副本隔离',()=>{
 const p={shots:[{file:1,time:0},{file:2,time:9}],duration:12}
 p.timeline=trackOf(p)
 const track=trackOf(p)
 movePage(track,1,0)
 assert.deepEqual(track,[{source:1,time:0},{source:0,time:9}])
 assert.deepEqual(p.timeline,[{source:0,time:0},{source:1,time:9}])
 track[1]={time:8,file:'local.jpg'}
 validateTrack(p,track)
 assert.equal(p.shots[1].file,2)
 assert.equal(p.timeline[1].time,9)
})
test('阻止越界、重叠、缺失页面或未从起点开始的换页操作',()=>{
 const p={shots:[{file:1,time:0},{file:2,time:9},{file:3,time:12}],duration:18}
 const track=trackOf(p)
 for(const bad of [0,12,13,Infinity,NaN])assert.throws(()=>setTime(track,1,bad,p.duration),/时间/)
 assert.throws(()=>setTime(track,0,1,p.duration),/时间/)
 assert.throws(()=>setTime(track,2,18,p.duration),/时间/)
 assert.throws(()=>validateTrack(p,[{time:0,source:7}]),/找不到/)
 assert.throws(()=>validateTrack(p,[{time:1,source:0}]),/零开始/)
 assert.deepEqual(track,trackOf(p))
})

test('输出原比例、横屏和竖屏，片段可从任意已显示的页开始',()=>{
 const {moviePlan,audioSuffix}=require('./capture.js')
 assert.deepEqual(moviePlan(960,180),{width:960,height:720,start:0,end:180})
 assert.deepEqual(moviePlan(960,180,'wide','1080',42,48),{width:1920,height:1080,start:42,end:48})
 assert.deepEqual(moviePlan(1280,180,'tall','2160',50,180),{width:2160,height:3840,start:50,end:180})
 assert.equal(pageAt([{time:0},{time:45},{time:130}],127),1)
 assert.equal(audioSuffix('audio/mp4; codecs=mp4a'),'m4a')
 assert.equal(audioSuffix('audio/mpeg'),'mp3')
 assert.equal(audioSuffix('audio/wav'),'wav')
})
test('片段时长和画幅选项须明确有效',()=>{
 const {moviePlan}=require('./capture.js')
 for(const [a,b] of [[-1,2],[4,1],[2,2],[0,4],[NaN,3],[1,Infinity]]){
  assert.throws(()=>moviePlan(1280,3,'original','720',a,b),/秒数/)
 }
 assert.throws(()=>moviePlan(1280,3,'original','8000',0,2),/规格/)
 assert.throws(()=>moviePlan(1280,3,'zoom','720',0,2),/规格/)
})
