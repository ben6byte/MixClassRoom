# MixClassRoom
通用的 AI 辅助教学平台，10 图谱辅助快速建立课程，教师备课、上课、学生自学一体化平台。

## 弥帧上课 · 团队入口

**[本机试用当前分支](examples/kickoff/MixClassRoom.html)**　·　[成员测试和反馈](examples/kickoff/members/README.md)　·　[开发入口](examples/kickoff/)

在 GitHub 核对左上角的分支名和最新提交，打开上方单文件，点「Download raw file」后双击下载的 HTML。在同一浏览器用「多端演练」打开学生窗口。仅用虚构数据，成员之间各自保存试用记录。

**本轮试用**　教师进入「学情调研 → 回收分析 → 用于课程设计」，也可以从左栏直接打开「课程设计」。依次核对整体设计、授课计划、课程单元设计，导出 Word 或 Excel。选定课次后确认「转入备课」，再从备课页选择教学班并发布。切到学生身份，在「我的学习」检查新课次与个人自学进度。参见[逐步试用清单](examples/kickoff/COURSE-DESIGN.md)。

**云站联测**　[打开已部署版本](https://47.98.34.27/)　·　[问卷与入班说明](examples/kickoff/members/pilot/)

异地师生使用各自的邀请码登录云站。推送到测试分支不会更新云站，浏览器中的试用记录独立保存。请使用虚构资料，勿将邀请码写入仓库或反馈。

以《微电影编导》的双人对话为例，在同一个任务里对照教师备课、学生跟课、实践、反馈和自主学习。仓库收录可运行的本地演示、界面评审稿与开发协作规则。

**弥帧上课-功能界面演示 · 待评审**　[14 分钟路线与拟解说](docs/product/demo-v2/) · [78 张界面图册](docs/product/demo-v2/gallery.html) · [弥帧上课-功能界面演示（PDF）](docs/product/demo-v2/弥帧上课-功能界面演示.pdf) · [离线交互页](docs/product/demo-v2/index.html)。从老师导入一段自摄片，到学生把一份修正过的错例贡献给下一班。

**先看界面**　[70 张多端设计图](docs/ui/lesson-043/ui/图号索引.md) · [29 页评审册](docs/ui/lesson-043/review-043.pdf) · [82 张已有原型截图与功能清单](docs/ui/system-040/screens.md)

**开始开发**　[贡献指南](CONTRIBUTING.md) · [AI 规则](AGENTS.md) · [功能、证据与边界](docs/product/FEATURES.md) · [分工与交接](docs/team/README.md)

[![教师先点亮第 7 条，再点亮第 2 条。学生只看到已公开内容。](docs/ui/lesson-043/ui/S01-自由揭示.png)](docs/ui/lesson-043/ui/S01-自由揭示.png)

## 本机体验

用 Git 克隆后在仓库根运行以下命令。只需 Python 3.9 或以上。无需下载 npm 依赖。GitHub 文件预览可查看图文，本地服务用于执行交互。

```sh
python3 tools/preview.py
```

打开 [本机导航页](http://127.0.0.1:8765/)，按 Ctrl+C 停止。端口占用时改用 `python3 tools/preview.py --port 8801`。只使用样例数据，各个演示独立保存状态。

| 想体验什么 | 本机入口 | 代码或材料 |
| --- | --- | --- |
| 从建课、选课和课前任务到完全自学、个人建库与投稿 | [按角色演示](http://127.0.0.1:8765/docs/product/demo-v2/) | [方案、界面与共建规则建议](docs/product/demo-v2/) |
| 手机控屏，切到学情时大屏保持原样 | [三端对照](http://127.0.0.1:8765/docs/ui/lesson-043/#demo) | [多端设计、分镜和源稿](docs/ui/lesson-043/) |
| 建课、三栏备课、发布检查、授课、课堂求助 | [教师工作台](http://127.0.0.1:8765/prototype/) | [教师原型](prototype/) |
| 编排教学环节、公开预览与自学朗读 | [课堂演示](http://127.0.0.1:8765/examples/lesson/) | [早期交互小样](examples/lesson/index.html) |
| 从对话进入练习、三机位实践、口述后测与个人学习档案 | [学生端](http://127.0.0.1:8765/examples/student/) | [学生单页](examples/student/index.html) |
| 从岗位与能力追溯课程依据 | [课程图谱](http://127.0.0.1:8765/examples/graphs/) | [十图关系与目标](examples/graphs/README.md) · [旧六图参考](examples/graphs-legacy/index.html) |
| 教学插件、画布与作品版本 | [教学插件](http://127.0.0.1:8765/prototype/#studio) | [插件说明](prototype/plugin-host/README.md) |

## 团队约定

1. 在 [Issues](https://github.com/ben6byte/MixClassRoom/issues) 领任务。一个负责人、一个任务分支、一个独立工作目录。程序员和自己的 AI 也要分开写入文件。
2. 写代码前跑 `python3 tools/mixsync.py plan 任务号`。推送前跑 `python3 tools/mixsync.py check`。工具依赖已登录本仓库账号的 GitHub CLI。第一次使用先看 [本地推送保护安装](CONTRIBUTING.md)。
3. 每完成一个可测试阶段，先在本机自测，再同步到私库任务分支。用草稿 PR 记录提交号、试用步骤、已知问题和回退方案。禁止强推、覆盖他人修改或绕过检查。
4. 成员在该分支试用并反馈，开发者在原分支优化。复测通过、产品负责人确认且独立复核完成后，再由维护者合入 `main`。合并和云站更新分开执行。
5. 教师提示、答案、私信和真实学情不得混入演示或 Git。草稿、发布快照与课堂会话分别处理。

[同步规则与维护者设置](docs/team/README.md) 区分文档约定、本机钩子和 GitHub 服务端要求。阅读代码不能证明已启用分支保护。

## 当前边界

043 属于待评审的产品设计，040 记录了较早的实际原型，二者可能使用不同布局与示例数值。图册中的课堂联动使用同页模拟。受邀联测站另有服务端会话、师生共享数据与定时查询，下载版只在当前浏览器演练。设计建议、学生助手和作品评价使用本机规则。真实模型、微信和视频号导入、校园身份、正式语音识别与外部教学系统仍需分别接入和验收。此处没有正式教学资料、真实学生数据、正式知识库或视频成片。
