# 教学插件宿主（DEV-PLUGIN-021 · C0/C1 · FIX08）

本地零依赖演示：`miframe.lab.v1` 通用合同 + AI 创作室无限画布基础版 + 最小化学接口样例。

## 入口

### 本机预览（推荐）

```bash
node prototype/tools/preview-studio.mjs
```

- 仅监听 `127.0.0.1`，默认端口 **8798**
- 仅服务 `prototype/`；拒绝目录逃逸与根外符号链接
- 端口占用时打印说明并退出，**不会**结束已有监听进程
- 启动后标准输出有一行**纯 URL**（便于复制）
- 浏览器打开该 URL，再进 `/#studio`：由宿主挂载逻辑打开原界面，**不重置数据／身份，不自动启动或提交**

```bash
node prototype/tools/preview-studio.mjs --port 8801
```

也可：`python3 -m http.server 8765 --bind 127.0.0.1 --directory prototype`

### 界面路径

1. 打开「插件与工具」→ **AI 创作室** 或 **虚拟化学接口样例** →「打开教学插件宿主」
2. 或授课桌面「观察／配置实验任务」
3. 或直接 `/#studio`

宿主挂在 `#plugin-host-root`，**不随主区 `#main` 重绘销毁**。

## 创作室检查

```bash
node prototype/tools/check-studio.mjs
node prototype/tools/check-studio.mjs --serial
node prototype/tools/check-studio.mjs --jobs 2 --json
```

- Node 内置模块；默认有限并发 `min(4, availableParallelism)`；`--serial` **只**改变并发度
- 固定跑齐 11 套既有回归（`run`／`prep-layout`／`workspace`／`plugin-contract`／`plugin-host`／`plugin-fix01`…`06`），并动态纳入后续 `plugin-fix*.mjs`
- 对 `prototype/` 内 JS/MJS 做 `--check` 语法检查（含若存在的独立验收工具文件，但**不执行**知识库行为验收）
- 列出任务与哈希、处理超时／信号／非零退出／不可解析计数、检测检查期间源码增删改
- **范围声明**：这不是完整知识库验收、浏览器验收或真实服务就绪检查

## FIX08 无限画布（第一阶段 · 含第三轮返修）

- AI 创作室默认大面积空间模式：收起左右宿主导航／策略，作业／问答／提交进抽屉；画布目标 ≥900×480、顶栏压缩；约 390px 宽优先列表。画布／列表切换立即改 DOM，同工程保留撤销历史。
- 世界坐标：平移、指针中心缩放（25–200%）、适配全部、定位选中、100%/50%/200%、可切换小地图；空格或「移动视角」；stage 失焦释放 Space；选择工具框选。深色控件覆盖全局按钮样式。
- 卡片：剧本、参考图、镜头、成果、便签；拖动／缩放／锁定／层级；Shift 多选、复制、删除、分组（预览带动全组成员）；关系连线。生成来源边不可删；参考绑定可解除且投影不复活。旧工程无布局时按镜头行数确定性分区。
- 内容权威 refs／shots／results；编辑经 **pendingDelta 增量**合入 live（未改字段无写回权）。删除／隐藏有持久 tombstone。个人视口含 actor／observer；选择不写 `selectedObjectId`。
- 保存／清单／提交：严格 `STORAGE_KEY` 读回 + 完整归属（attempt+workspace）+ 完整语义／媒体 hash；清单与提交核对完整实体内容。提交未确认可同幂等键重试。导出按**当前**工程捕获归属，不沿用全局旧 target。仍是本地读回兼容桥，**非** 024 整改。
- 教师观察／预览只读。生成仍为「本地模拟」。
- **本阶段不宣称**：真实 AI、多人协作、跨窗口事务、原生数据库、一键恢复导入或独立验收通过。

## 模拟边界

- 身份切换、生成、提交回执、计费均为本地模拟
- 不调用真实模型／后端，不产生真实费用
- 化学样例不宣称仿真或专业准确性
- 浏览器演示身份 ≠ 真实鉴权
- 沟通草稿落在 `sessionStorage`（不改共享 `store.js`）；字段级 `draftRev` 对齐清除标记，仅抑制已发送那一版
- 读失败不得写入／报成功；重试只合并真正触碰字段，未水合空桶不覆盖原稿
- 存储配额／损坏／不可用时界面明示「未保存到浏览器，刷新可能丢失」；损坏原载荷不偷偷覆盖，可导出／确认后重试
- 教师下一步依据草稿／候选／确认整包／课程发布／课堂绑定分阶段，不单看课堂是否已有模板
- 画布保存失败／未确认时离开页有 `beforeunload` 提醒（浏览器另验）

## 目录

- `contract.js` / `validate.js` — 合同与校验
- `hostService.js` — 任务／attempt／问答／返修／提交
- `ui/shell.js` — 持久界面（画布挂载／保存读回闸门）
- `ui/canvasModel.js` · `canvasView.js` · `canvasController.js` · `canvasPersistence.js` — 无限画布
- `canvas.css` — 画布空间样式（由 `styles.css` 引入）
- `ui/editBuffers.js` — 尝试／教师表单／沟通草稿缓冲
- `ui/workflow.js` — 阶段与提交闸门（只读派生）
- `../plugins/ai-studio` · `../plugins/chem-demo` — 专业适配器
- `../tools/check-studio.mjs` · `../tools/preview-studio.mjs` — 检查与预览
