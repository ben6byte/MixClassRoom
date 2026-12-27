# B 线 · 智能备课与教学流程

[任务 #20](https://github.com/ben6byte/MixClassRoom/issues/20) · [专属分支](https://github.com/ben6byte/MixClassRoom/tree/dev/20-smart-prep) · [集成说明](README.md) · [联测步骤](https://github.com/ben6byte/MixClassRoom/blob/develop/examples/kickoff/agent/PHASE-TEST.md)

**首次开工先核对自己的 GitHub 用户名是 #20 的唯一 Assignee。** 未指派时可阅读、启动虚构班级和反馈，等待指派后再写代码。你的提交只走 `dev/20-smart-prep` → `develop`。产品负责人只测试 8798 的集成版。

## 1　准备独立工作目录

准备 Git 2.38 或更高版本、Python 3.9+、Node.js 24、支持分页合并的 GitHub CLI。使用你自己的私库成员账号。以下以 macOS 或 Linux 为例。首次在自己的电脑执行，已有专用工作区则直接进入目录并跳过克隆和首次配置。不要在共享工作区重复初始化。

```sh
gh api user --jq .login
gh issue view 20 --repo ben6byte/MixClassRoom --json assignees,state,url
git clone --branch develop https://github.com/ben6byte/MixClassRoom.git MixClassRoom-B
cd MixClassRoom-B
git status --short --branch
git config --show-origin --get core.hooksPath
```

阅读 [AGENTS](../../../AGENTS.md)、[贡献指南](../../../CONTRIBUTING.md) 和 [.githooks/pre-push](../../../.githooks/pre-push)。确认没有其他钩子后再执行下面的本仓库配置。若已存在钩子，请先请集成人整合，保留原设置。

```sh
git config --local core.hooksPath .githooks
git config --local pull.ff only
git config --local push.default simple
git fetch origin --prune
python3 tools/mixsync.py plan 20
git switch --track origin/dev/20-smart-prep
python3 tools/mixsync.py check
```

逐条执行，遇到检查失败即停。若账号不符或没有私库访问权限，先请维护人核对权限，不借用其他人的登录。分支已存在时切换到本地同名分支，进入下一节，勿重复创建。

## 2　每天接续

检查当前分支为 `dev/20-smart-prep` 且工作区干净。自己的未提交修改先逐路径核查保存。任务分支如果有不了解的远端提交，停止写入并交接。确认来源后再快进本人分支，合入最新 develop。

```sh
git status -sb
git fetch origin --prune
git log --oneline --left-right HEAD...origin/dev/20-smart-prep
git merge --ff-only origin/dev/20-smart-prep
git merge --no-edit origin/develop
python3 tools/mixsync.py check
```

出现冲突就记录双方提交和文件名。先核对产品意图，再逐段处理。不要整文件覆盖、不强推。职责之外的冲突交给集成人。

## 3　负责范围与联调

下列路径均位于 `examples/kickoff/`。尾斜杠表示本组可按需增加文件的子目录。新模块接进入口、公共数据、样式框架和生成的单文件需要集成人协同。不要擅自扩大 Issue 写入范围。

```text
studio-core.js
studio-editor.js
studio-example.js
studio-jobs.js
studio-room.js
studio-ui.js
studio.css
studio.test.cjs
lesson-flow.js
lesson-flow.test.cjs
lesson-ui.js
lesson.css
teach-assist.js
teach-assist.test.cjs
agent/prepare.cjs
smart-prep/
```

```sh
node examples/kickoff/agent/phase-demo.cjs 8802
```

打开 [本组虚构班级](http://127.0.0.1:8802/phase)。本进程仅监听回环地址，关闭后内存样例清空。不要将个人版、其他组数据库或真实 API 凭据接入。端口被占用时确认进程归属，不要结束他人的服务。

### 先试一次从设计到发布

1. 从 2401 班课程设计打开第 6 次课，转入新备课草稿，核对标题、适用班、依据版本与总时长。先编辑授课流程，再切换各环节。拆分 P2 后检查已有内容和每段时间。桌面试拖动两条分隔线，窄屏试「选材、编辑、教序」切换。
2. 输入「请先分步示范，再结对互评，后测独立完成」，选择本机规则。先核对建议，单独采用一项再撤销，原文须恢复。将任务单设为「等教师开放」，独立验证保留 L0。检查私注和答案不会出现在学生端与投屏。
3. 试把来自 2401 的设计发布到 2402，应被拦截。向 2401 发布，先确认学生在等待，再开放交稿。用李晨交稿后核对教师记录。改动草稿不能更新已发布内容。

### 和另外两人的约定

- A 负责设计版本。B 创建新教学任务时保留出处与班级，发现课时矛盾先交回 A 核对，不能改写原授课计划。
- C 负责班级、入班和分组。发布前重新检查所选班，不从当前显示的班名推断收件人。
- 调整服务端模型接口、材料外发、公开画面或发布模型前先找集成人。独立回归使用本机规则或模拟服务，不需要真实密钥。

## 4　验证并交付

在仓库根目录用另一个终端运行以下检查。行为变化要增加能体现实际结果的测试。记录通过与未测项目，确认未出现无关文件。

```sh
node --test examples/kickoff/studio.test.cjs examples/kickoff/lesson-flow.test.cjs examples/kickoff/teach-assist.test.cjs examples/kickoff/phase-flow.test.cjs
python3 -B -m unittest discover -s tools/tests -q
python3 tools/check_materials.py
node prototype/tools/check-studio.mjs --jobs 2
git diff --check
python3 tools/mixsync.py check
```

下面用 `studio-editor.js` 举例。把文件名替换为本次实际修改过的受领文件和相应测试，改写提交说明。不要暂存整个目录，也不要提交测试数据。

```sh
git add -- examples/kickoff/studio-editor.js
git diff --cached --stat
git diff --cached --check
git diff --cached
git commit -m "B 线 · 填写本次具体改动 (#20)"
git fetch origin --prune
python3 tools/mixsync.py check
git push origin HEAD
gh pr list --repo ben6byte/MixClassRoom --head dev/20-smart-prep --state open
```

仅在没有同一分支开放 PR 时执行创建。已有 PR 会随推送更新。正文用 Refs 保留多日任务，目标分支必须明确指定。

```sh
gh pr create --repo ben6byte/MixClassRoom --base develop --head dev/20-smart-prep --draft --title "B 线 · 填写本次可验收行为" --body "Refs #20 · 待补充验证与交接记录"
```

在 PR 中补下列记录后，请另一位成员独立复核。准备妥当再转为待审，保持分支停写。提交有更新需重新审核。合入 develop 后保留远端分支，次日将 develop 合回自己的分支再工作。

```text
任务 #20 / 分支 dev/20-smart-prep / 负责人 / 基线和最新提交
用户可见变化、复现步骤和预期结果
变更文件、依赖其他组的接口、是否涉及旧版本
实测命令、结果、未测项、截图中的数据是否为虚构
有无冲突、回退计划、已停写或还在起草
```
