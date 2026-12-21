const desks={}
function deskInfo(id,title,space,tab,left,center,right,cta){desks[id]={id,title,space,tab,left,center,right,cta}}
function dList(title,items,idx=0){return '<small class="dCaption">'+title+'</small>'+items.map((n,i)=>'<div class="dNav '+(idx===i?'dSel':'')+'">'+ic(['layers','library','grid','time','note','file','stats','ai','group','lock'][i%10])+n+'</div>').join('')}
const dt=(title,note='',tagText='')=>'<div class="dTitle"><div><h2>'+title+'</h2><small>'+note+'</small></div>'+tagText+'</div>'
const dStack=(a)=>'<div class="dStack">'+a+'</div>'
const dPanel=(title,html,right='')=>'<div class="dPanel"><div class="dTitle"><h3>'+title+'</h3>'+right+'</div>'+html+'</div>'
const gridTab=(titles,data)=>'<table><thead><tr>'+titles.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+data.map(row=>'<tr>'+row.map(t=>'<td>'+t+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
const strip=(a,b,c)=>'<div class="strip">'+[a,b,c].map(([title,n])=>'<div><small>'+title+'</small><b>'+n+'</b></div>').join('')+'</div>'
function desktop(id){
let d=desks[id],admin=id==='admin',padView=id==='pad'
return '<div class="desktop '+id+'"><div class="desktopBar">'+brand+'<span class="crumb">'+d.space+'　/　'+d.title+'</span><div>'+tag(padView?'已连接　·　样例':admin?'教务视图':'演示数据','green')+'<span class="dAction">'+d.cta+'</span></div></div><div class="dColumns"><div class="dSide"><b>'+ic(admin?'group':'layers')+(admin?'艺术学院':'微电影编导')+'</b><div class="dMini">'+(admin?'教务管理':'影视编导　/　2401 班')+'</div>'+d.left()+'<div class="dUser">'+ic('person')+(admin?'教务人员':id==='study'||id==='group'?'李晨　·　学生':'王老师　·　教师')+'</div></div><div class="dCenter">'+d.center()+'</div><div class="dRight"><div class="dTitle"><h3>'+ic(d.tab.includes('AI')?'ai':'note')+' '+d.tab+'</h3>'+ic('dot')+'</div>'+d.right()+'</div></div></div>'
}
const courseNav=()=>dList('课程建设',['课程信息','课程知识库','十类图谱','课程标准','整体设计与大纲','授课计划'],2)+dList('我的资源',['教材与案例','行业项目','收件箱'],-1)
deskInfo('course','课程能力图谱','课程建设','AI 建课助手',courseNav,()=>dt('把一场对话拍清楚','本体课　·　项目一　/　书店对话',tag('64 学时'))+
'<div class="nodeMap"><div class="nodeRow">'+['行业','岗位','专业','能力'].map(t=>'<i>'+t+'图谱</i>').join('')+'</div><div class="treeLine"></div><b>课程能力图谱　·　空间连续性控制</b><div class="treeLine bottom"></div><div class="nodeRow">'+['技能','知识','素质','思政'].map(t=>'<i>'+t+'图谱</i>').join('')+'</div><small>接入问题图谱　/　为什么一剪辑就换了边？</small></div>'+
dPanel('课程标准 · 目标草案',rows([['能力','独立设计一段空间连续的双人对话'],['技能','确定轴线、选择机位、修正分镜'],['知识','轴线规则与视线匹配'],['素质','检查自己的方案，和同伴完成修正'],['思政','尊重合作者的表达与创作意图']]),tag('待核对')),()=>msg('有学校标准时，可以先上传原件。也可以用参考文件，或按图谱起草。')+msg('这次从课程能力开始，带入书店合作项目。',true)+card(pic('转角书屋','校企合作项目　·　教学样例')+value('先修课程','视听语言'))+msg('已列出目标草案。案例按课程引用，不重复建“轴线规则”。')+input('调整本课目标…'),'核对目标')
deskInfo('diagnosis','班级实施课','教学计划','调整依据',()=>dList('计划版本',['本体课 · 64 学时','2401 班 · 草稿','2402 班 · 沿用'],1)+dList('证据来源',['开课问卷','诊断任务','课堂练习','个人作品','修改记录'],3),
()=>dt('让学生多练一次摆机','只调整 2401 班　/　教师复核后生效',tag('混合组织'))+strip(['教学周期','16 周'],['每周','4 学时'],['调整后','64 学时'])+
dPanel('学时对照',gridTab(['教学内容','本体课','本班','差异'],[['景别基础',4,2,'−2'],['轴线与机位',4,6,'＋2'],['其余项目',56,56,'—'],['课时合计',64,64,'不变']]))+
dPanel('第 3 周　·　项目一  /  双人对话',rows([['任务','设计空间连续的分镜'],['子任务','看图判断 → 摆机 → 独立修正']]),tag('查看教案')),
()=>txt('先看同一个学生的两份作业','样例　/　已去名')+shots(true)+card(rows([['课堂判断','能识别换边'],['课后分镜','仍有机位错误']]))+msg('9 人出现相似差异。建议减少一次重复讲解，把时间留给实际操作。')+hint('变更理由和原始学时一并保留，另一个班不变。')+input('补充调整理由…'),'确认班级计划')
function lessonSteps(active=3){return '<small class="dCaption">本次课　·　90 分钟</small>'+['错误案例导入','看图前测','明确目标','讨论换边','示范讲解','单项练习','交流与修正','口述后测','总结与作业'].map((t,i)=>'<div class="stepNav '+(i===active?'dSel':'')+'"><small>'+pad(i+1)+'</small>'+t+'<small>'+[5,8,2,15,10,20,15,10,5][i]+'′</small></div>').join('')}
deskInfo('prep','第 3 次课','备课','AI 备课对话',()=>dList('教学依据',['课程标准','本班学情','上次作业'],2)+dList('本课资源',['轴线与视线','教材和案例','练习与作业','教学插件','最近收集'],-1),
()=>dt('双人对话的轴线与机位','BOPPPS 变式　·　两节连上，共 90 分钟',tag('缩略图 / 紧凑'))+
'<div class="flowList">'+['导入 · 对照两段影片','前测 · 找出哪里换了边','目标 · 交出四镜分镜','讨论 · 谁动了位置？','示范 · 确定拍摄侧','实践 · 调整三台摄影机','交流 · 修改方案','后测 · 个人口述与验证','总结 · 学生发言和作业'].map((n,i)=>'<div class="lessonRow '+(i===3?'hot':'')+'"><div><small>'+pad(i+1)+'</small>'+n+'<em>'+[5,8,2,15,10,20,15,10,5][i]+' 分钟</em></div>'+(i===3?'<div class="lessonDetail">'+film()+'<div><b>片段　02:15 – 02:48</b><p>先听学生怎么说，再任意点亮视线、轴线或机位。</p></div></div>':'')+'</div>').join('')+'</div>'+input('选中环节，向 AI 描述改动…'),
()=>msg('上次 9 人能看出换边，独立摆机时仍有困难。')+msg('先前测，再讲目标。示范少五分钟，让他们多练。',true)+msg('保留你常用的错误案例导入。两节连上共用一次总结。')+card(rows([['示范讲解','15 → 10 分'],['单项练习','15 → 20 分'],['总时长','90 分钟']]))+hint('独立摆机已加入检测。发布前核对学生可见内容。')+input('继续对话…'),'预览与发布')
deskInfo('pad','第 3 次课　/　V2','Pad 授课','AI 助教 · 仅教师',()=>lessonSteps(3),
()=>dt('跟随讲解','第 4 环节　/　大屏回看',tag('课堂进行中','green'))+publicFrame(demoState('reveal').pub)+
dPanel('按学生发言顺序揭示','<div class="padGrid">'+points.map((t,i)=>'<i class="'+([1,6].includes(i)?'dSel':'')+'">'+pad(i+1)+'　'+t+'</i>').join('')+'</div>',tag('撤回末条')),
()=>msg('14 人判断对了，但说不清原因。你可以邀请助教追问。')+msg('帮我设计一个人物走动的问题。',true)+card(txt('提问预览','人物走到另一侧，原来的机位还能用吗？')+tag('确认后才上屏'))+hint('第 3 组希望私下检查两镜。')+value('临时广播','保持关闭')+input('问助教，或私下指导…'),'开放实践')
deskInfo('group','光影组','课堂实践','小组讨论',()=>dList('当前任务',['任务要求','剧本与走位','导演三维台','提交作品'],2)+dList('组内工具',['共同文件','任务看板','组内互评','邀请老师'],-1),
()=>dt('书店场景　/　四镜练习','两人一组　·　摄影岗位　·　草稿已暂存',tag('示意插件'))+'<div class="assetBar">人物　　场景　　道具　　摄影机　　分镜　　预览</div>'+axis()+shots(true)+hint('第 2 → 3 镜　·　橙衣人物换边。选择 C，移动后重新检查。'),
()=>tag('组内交流 · 任课教师可见')+card(rows([['导演 / 分镜','林夏'],['摄影 / 机位','李晨']]))+card('<b>林夏</b>　我把前两镜排好啦。你能调一下第三镜吗？')+msg('我刚刚试过，换边之后画面看着不太对。',true)+msg('小组助教　·　先看虚线两侧。你能找到拍摄方向不同的机位吗？')+input('发组内消息，附上分镜…'),'提交小组版')
deskInfo('review','个人作业','教师评价','AI 初评 · 教师复核',()=>dList('作业筛选',['全部作业　36','待确认　5','已反馈　28','未提交　3'],1)+dList('待复核',['李晨　V2','林夏　V1','周晓　V2','陈岚　V1','赵宁　V1'],0),
()=>dt('李晨　/　书店对话','个人练习　·　对比第 2 → 3 镜',tag('返修对照'))+
dPanel('V1　·　方向发生变化',shots(true),tag('原批注','amber'))+dPanel('V2　·　橙衣人物保持在左',shots(false),tag('待确认','green')),
()=>msg('学生将 C 移回同一侧。静态镜头方向一致，动态走位还需要独立任务。')+label('学生修改说明')+card('我想保留平稳的交谈感，所以调整了机位。')+card(rows([['能力','静态对话有证据'],['技能','能修正机位'],['知识','能解释换边'],['素质','保留两次尝试'],['思政','证据待补']]))+input('给学生补充一条语音反馈…'),'确认并反馈')
deskInfo('study','自学接续','个人学习','AI 学习对话',()=>dList('学习路径',['自己的分镜','图解与原声','看图练习','独立摆机','口述与验证'],3)+dList('个人空间',['我的知识库','能力图谱','作品与版本','自学设计'],-1),
()=>dt('继续下午的机位练习','手机上的分镜已带到这里　·　新情境验证',tag('独立挑战'))+axis(true)+shots(false)+hint('请解释为什么 C 在这一侧。换个位置再做一次，新的尝试另行保存。'),
()=>msg('我只有 15 分钟，晚上可以用电脑。',true)+msg('手机练习已完成。现在换一个场景，试着不看提示，独立摆机。')+card(trail([['首次判断','识别换边'],['获得提示','重新画关系线'],['独立验证','等待本次作品']]))+input('对话或向老师求助…'),'交卷并解释')
deskInfo('library','课程知识库','资源中心','来源与引用',()=>dList('查找资料',['全文搜索','个人收件箱','教材和参考书','教学视频','企业项目'],3)+dList('关系视图',['课程知识','技能点','反向链接','待核对节点'],2),
()=>dt('轴线规则　/　书店对话','书店对话.md　·　提取稿　·　原件已补齐',tag('定位原片'))+pic('双人对话的拍摄侧','02:15 – 02:48　/　入课片段 33 秒')+
dPanel('逐字与定位',rows([['02:15','如果从另一个方向拍，左边的人会到哪里？'],['02:26','观察人物的视线，画出两个人之间的连线。'],['02:48','暂停，让观众指出画面发生了什么变化。']])),
()=>card(rows([['原件','书店对话.mp4'],['来源','自有授权样片'],['文件','原片 ＋ 提取稿']]))+label('匹配已有节点')+opts(['知识 · 轴线规则','知识 · 视线匹配','技能 · 选择机位'],[0,1,2])+label('两门课程在用')+card(rows([['视听语言','概念讲解'],['微电影编导','实践案例']]))+input('搜索引用或相关案例…'),'引用到备课')
deskInfo('recap','授课记录','教学复盘','版本建议',()=>lessonSteps(3),
()=>dt('找到老师临场的那句话','第 3 次课　·　V2　/　原课堂只读',tag('授权片段'))+publicFrame(demoState('reveal').pub)+card(wave()+value('08:22:28 – 08:22:46','教师原声 · 18 秒')+txt('“换到球场另一边，进攻的方向看起来就反了。”','已避开后续学生发言，待教师复核。')),
()=>msg('将这一句加入自学讲解。你可以保留原声，也可以校对文本后另配音。')+opts(['仅教师讲稿','公开自学文案','AI 合成语音'],1)+card(rows([['临时讲解','＋3 分钟'],['作品交流','−3 分钟'],['下次课','动态走位']]))+hint('生成新的候选稿，不修改旧课堂。')+input('对照两个版本…'),'生成候选稿')
deskInfo('admin','教学运行','校园管理','现场待办',()=>dList('基础信息',['院系与专业','师生与身份','行政班 / 教学班','分组与协作','教学运行','作品评价'],4)+dList('系统管理',['账号与权限','插件与设备','模型与额度'],-1),
()=>dt('2401 班　/　实践进度','方向判断　·　18 个小组　·　同一课堂',tag('教师私有'))+strip(['已提交','7 组'],['进行中','7 组'],['需处理','4 组'])+dPanel('小组看板','<div class="groupGrid">'+list(18,i=>{let n=[2,8,12].includes(i)?2:i===4?3:[0,3,5,6,9,11,15].includes(i)?0:1;return '<div class="group'+n+'">'+pad(i+1)+' 组　'+['已提交','操作中','求助','异常'][n]+'</div>'})+'</div>')+hint('3 组求助，1 组技术异常。班级公开统计去掉组名与详情。'),
()=>card(txt('第 3 组 · 私密求助','请求老师查看第 2、3 镜。')+tag('进入指导'))+card(txt('第 5 组 · 插件加载失败','可先使用平面机位图，保留原场景。')+tag('提供替代任务'))+label('公开汇总预览')+card(rows([['任务分组','18 组'],['已提交','7 组'],['进行中及待处理','11 组']]))+hint('仅展示任务进度，教师请在私有端处理异常。'),'预览公开汇总')
