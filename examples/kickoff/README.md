# 弥帧上课 · 开发启动页

**AI微短剧创作 · 微专业**　｜　课程示例《微电影编导》　｜　[本轮范围 #8](https://github.com/ben6byte/MixClassRoom/issues/8)　·　[产品设计 #3](https://github.com/ben6byte/MixClassRoom/issues/3)　·　[进度 #7](https://github.com/ben6byte/MixClassRoom/issues/7)

当前任务采用单人开发、分阶段验证。此分支只新增 `examples/kickoff/`。原教师工作台、学生页及课堂演示继续可用。所有示例仅使用虚构数据。

## 先运行已交付的内容

在电脑终端运行，需要 Git、Python 3.9+ 和 Node.js 22+。使用有权访问本仓库的个人账号。

```sh
git clone --branch codex/8-kickoff --single-branch https://github.com/ben6byte/MixClassRoom.git MixClassRoom-v1
cd MixClassRoom-v1
node --test examples/kickoff/model.test.cjs
python3 tools/preview.py
```

在本机打开 [教师三栏工作台](http://127.0.0.1:8765/prototype/)、[学生练习](http://127.0.0.1:8765/examples/student/) 或 [课堂控制与大屏](http://127.0.0.1:8765/docs/ui/lesson-043/#demo)。这些已有样例独立运行。按 Ctrl+C 关闭本机服务。已克隆本分支时仅需从仓库根执行最后两条命令。

## 阶段一 · 课程和学习记录

| 入口 | 可以核对的内容 |
| --- | --- |
| [模型](model.js) | 本体课、班级、草稿与课次发布快照、课堂、学生和公共画面投影 |
| [操作](workflow.js) | 资源审核、小组提交、独立验证、作业返修、个人笔记和授权投稿 |
| [场景测试](model.test.cjs) | 同版确认、越权拦截、提示层级、返修不覆盖、撤销后停止展示等 |
| [主原型的操作图](../../docs/ui/system-040/screens.md) | 已有 PC 原型、插件及独立演示 |
| [多端界面](../../docs/ui/lesson-043/ui/图号索引.md) | 手机、电脑、Pad 和大屏 |

本阶段为可执行的业务规则与自测。正式登录、真实教学数据、远程多人和 AI 服务尚未接入。后续页面、服务和使用手册在核对后分批更新。
