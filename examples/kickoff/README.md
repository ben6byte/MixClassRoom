# 弥帧上课 · 开发启动页

**AI微短剧创作 · 微专业**　｜　课程示例《微电影编导》　｜　[本轮范围 #8](https://github.com/ben6byte/MixClassRoom/issues/8)　·　[产品设计 #3](https://github.com/ben6byte/MixClassRoom/issues/3)　·　[进度 #7](https://github.com/ben6byte/MixClassRoom/issues/7)

当前任务采用单人开发、分阶段验证。此分支只新增 `examples/kickoff/`。原教师工作台、学生页及课堂演示继续可用。所有示例仅使用虚构数据。

## 打开弥帧上课

[下载当前分支 ZIP](https://github.com/ben6byte/MixClassRoom/archive/refs/heads/codex/8-kickoff.zip)，完整解压，在 `examples/kickoff/` 双击 [index.html](index.html) 可体验本机界面。不要单独复制 HTML。推荐用下方的本机服务体验多窗口联动。

GitHub 只展示源码和说明。启动预览后从 [一体化工作台](http://127.0.0.1:8765/examples/kickoff/) 进入，或分别打开 [王老师](http://127.0.0.1:8765/examples/kickoff/?as=teacher)、[李晨](http://127.0.0.1:8765/examples/kickoff/?as=li)、[林夏](http://127.0.0.1:8765/examples/kickoff/?as=lin)、[教务](http://127.0.0.1:8765/examples/kickoff/?as=admin) 和 [公共画面](http://127.0.0.1:8765/examples/kickoff/?as=screen)。使用同一浏览器和站点，数据保存在本机。

## 从仓库启动

在电脑终端运行，需要 Git、Python 3.9+ 和 Node.js 22+。使用有权访问本仓库的个人账号。

```sh
git clone --branch codex/8-kickoff --single-branch https://github.com/ben6byte/MixClassRoom.git MixClassRoom-v1
cd MixClassRoom-v1
node --test examples/kickoff/model.test.cjs examples/kickoff/server.test.cjs
python3 tools/preview.py
```

在本机打开 [教师三栏工作台](http://127.0.0.1:8765/prototype/)、[学生练习](http://127.0.0.1:8765/examples/student/) 或 [课堂控制与大屏](http://127.0.0.1:8765/docs/ui/lesson-043/#demo)。这些已有样例独立运行。按 Ctrl+C 关闭本机服务。已克隆本分支时仅需从仓库根执行最后两条命令。

## 在多窗口演练同一节课

在仓库根运行 `node examples/kickoff/server.cjs`，再打开 [本机联动示例](http://127.0.0.1:8766/)，可在同一台电脑的不同浏览器分别选择教师、学生与大屏。它使用独立的内存记录，不会加载其他示例中的笔记。按 Ctrl+C 即停止，课堂数据随后清空，采集项目仍保留在采集所用浏览器。

该模式仅监听 127.0.0.1。浏览器按身份获取不同的显示内容，但允许切换示例身份。仅限本机测试，不可作为正式账号权限系统。每次变更检查修订号，相同请求重试不重复发布。实测四个独立浏览器上下文完成 38 步教学流程。

## 阶段一 · 课程和学习记录

| 入口 | 可以核对的内容 |
| --- | --- |
| [模型](model.js) | 本体课、班级、草稿与课次发布快照、课堂、学生和公共画面投影 |
| [操作](workflow.js) | 资源审核、小组提交、独立验证、作业返修、个人笔记和授权投稿 |
| [场景测试](model.test.cjs) | 同版确认、越权拦截、提示层级、返修不覆盖、撤销后停止展示等 |
| [主原型的操作图](../../docs/ui/system-040/screens.md) | 已有 PC 原型、插件及独立演示 |
| [多端界面](../../docs/ui/lesson-043/ui/图号索引.md) | 手机、电脑、Pad 和大屏 |

## 阶段二 · 操作一节课

1. 用王老师在「课程」查看 11 章标准，打开「备课」修改本次任务，展开流程设置，可选全员确认同一版本。保存草稿，预览后发布到 2401 班，开始授课。
2. 点击「打开大屏」，按需揭示观察点。开放实践任务。右上角身份菜单可在新窗口打开李晨和林夏。手机使用左上菜单切换功能。
3. 学生在课堂写观察、提出私密问题。李晨创建小组，林夏加入。保存共同作品，按规则确认并由指定成员提交。两人可查看同一回执。
4. 学生单独完成独立总结与验证，提交个人作品。教师在「评价与复盘」展开学生记录，确认能力、发回修改。学生在「作业」说明修改并交 V2。
5. 学生从「个人知识库」新建笔记、选版本和用途、双视角核对。教师「共建审核」先通过，再入库，按授权决定是否展示。学生撤回后查看公共画面。
6. 教师从「录音拍页」打开摄像头并对齐四角。选择手拍或稳定检测自动拍页，开始录音，结束后可按原时长合成视频。相机和麦克风需浏览器授权。本机 IndexedDB 保存采集项目，浏览器清理站点数据会删除记录。

## 开发与复测

- 页面分工见 [入口](app.js)、[教师](teacher.js)、[课堂与批改](classroom.js)、[学生](student.js)、[资源与投稿](resources.js)、[录音拍页](capture.js)、[样式](ui.css)。修改规则同时更新业务测试。先核对 Issue 分配，不同时改同一文件。
- 本地 Node 业务 13 项、联动服务 4 项通过。Chrome 初次布局检查覆盖 24 种身份与页面组合、每种 5 个宽度。另实测教师、两名学生、大屏的 38 步流程。模拟摄像头与麦克风生成 1280×720 的双轨视频，真实教室光线和翻页效果待测。
- 使用已有 [多端图册](../../docs/ui/lesson-043/review-043.pdf) 对照设计。详细手册单独保存在产品负责人本机。
- 本地身份切换、设备切换与模型提示均为演示。未接入真实账号、云端同步或外部模型。不能放入真实教学材料。回退时切回主分支使用原有入口，示例未迁移原有数据。
