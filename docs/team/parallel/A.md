# A 线 · 学情调研、分析与课程设计

[任务 #19](https://github.com/ben6byte/MixClassRoom/issues/19) · [集成基线](https://github.com/ben6byte/MixClassRoom/tree/dev) · [集成说明](README.md) · [联测步骤](https://github.com/ben6byte/MixClassRoom/blob/dev/examples/kickoff/agent/PHASE-TEST.md)

**首次开工先核对自己的 GitHub 用户名是 #19 的唯一 Assignee。** 未指派时可阅读、启动虚构班级和反馈，等待指派后再写代码。本任务未启用时保持只读，无需建立分支。经明确分配并获准后，临时分支的提交只走 `codex/19-course-design` → `dev`。产品负责人只测试 8798 的集成版。

## 1　准备独立工作目录

准备 Git 2.38 或更高版本、Python 3.9+、Node.js 24、支持分页合并的 GitHub CLI。使用你自己的私库成员账号。以下以 macOS 或 Linux 为例。首次在自己的电脑执行，已有专用工作区则直接进入目录并跳过克隆和首次配置。不要在共享工作区重复初始化。

```sh
gh api user --jq .login
gh issue view 19 --repo ben6byte/MixClassRoom --json assignees,state,url
git clone --branch dev https://github.com/ben6byte/MixClassRoom.git MixClassRoom-A
cd MixClassRoom-A
git status --short --branch
git config --show-origin --get core.hooksPath
```

阅读 [AGENTS](../../../AGENTS.md)、[贡献指南](../../../CONTRIBUTING.md) 和 [.githooks/pre-push](../../../.githooks/pre-push)。确认没有其他钩子后再执行下面的本仓库配置。若已存在钩子，请先请集成人整合，保留原设置。

```sh
git config --local core.hooksPath .githooks
git config --local pull.ff only
git config --local push.default simple
git fetch origin --prune
python3 tools/mixsync.py plan 19
# 仅首次获准且远端尚无此分支时创建。已有远端分支时改为 git switch --track origin/codex/19-course-design
git switch --no-track -c codex/19-course-design origin/dev
python3 tools/mixsync.py check
```

逐条执行，遇到检查失败即停。若账号不符或没有私库访问权限，先请维护人核对权限，不借用其他人的登录。分支已存在时切换到本地同名分支，进入下一节，勿重复创建。

## 2　每天接续

检查当前分支为 `codex/19-course-design` 且工作区干净。自己的未提交修改先逐路径核查保存。任务分支如果有不了解的远端提交，停止写入并交接。确认来源后再快进本人分支，合入最新 dev。

```sh
git status -sb
git fetch origin --prune
git log --oneline --left-right HEAD...origin/codex/19-course-design
git merge --ff-only origin/codex/19-course-design
git merge --no-edit origin/dev
python3 tools/mixsync.py check
```

出现冲突就记录双方提交和文件名。先核对产品意图，再逐段处理。不要整文件覆盖、不强推。职责之外的冲突交给集成人。

## 3　负责范围与联调

下列路径均位于 `examples/kickoff/`。尾斜杠表示本组可按需增加文件的子目录。新模块接进入口、公共数据、样式框架和生成的单文件需要集成人协同。不要擅自扩大 Issue 写入范围。

```text
questionnaire.js
questionnaire.test.cjs
forms-ui.js
forms.css
survey-chat.js
agent/survey.cjs
agent/survey-convert.cjs
agent/survey-tasks.cjs
insights.js
insights-ui.js
insights.test.cjs
blueprint.js
blueprint.test.cjs
design-ui.js
design-files.js
design.css
course-design/
```

```sh
node examples/kickoff/agent/phase-demo.cjs 8801
```

打开 [本组虚构班级](http://127.0.0.1:8801/phase)。本进程仅监听回环地址，关闭后内存样例清空。不要将个人版、其他组数据库或真实 API 凭据接入。端口被占用时确认进程归属，不要结束他人的服务。

### 先试一次班级调整

1. 用李晨暂存答卷，王老师看到的 2401 班已交仍为 1/2。交卷后应为 2/2。单独暂停 2402 班，保持 2401 班可改答。逐题区分未交卷、跳题、有效样本、能力自评与教师核实。
2. 用本班统计填写课程整体设计的学生分析。在授课计划中从第 4 次向第 6 次调 2 个实践学时，说明越轴处理与复拍理由。全班保持 64 学时，理论 16、实践 48，第 6 次课为 270 分钟。检查其他班和课程通用稿无变化。
3. 分别查看课程整体设计、授课计划、课程单元设计的依据、课时和版本。导出 Word 及 Excel 核对，隐藏身份和答卷原文。生成备课草稿后再修订单元，旧草稿与发布快照必须保持不变。

### 和另外两人的约定

- C 提供在班名单、修读关系和权限。一次提交不能把同名学生合并。发现分母不一致时提供匿名复现步骤给 C。
- B 接收选定单元的目标、班级、课次、版本和分钟数。请在 PR 写清旧草稿能否继续打开、哪些变动需要教师重新选择转入。
- 问卷编辑与已发问卷分开。真实模型调用另行核准，本地演练不发送教学材料。

## 4　验证并交付

在仓库根目录用另一个终端运行以下检查。行为变化要增加能体现实际结果的测试。记录通过与未测项目，确认未出现无关文件。

```sh
node --test examples/kickoff/questionnaire.test.cjs examples/kickoff/insights.test.cjs examples/kickoff/blueprint.test.cjs examples/kickoff/phase-flow.test.cjs
python3 -B -m unittest discover -s tools/tests -q
python3 tools/check_materials.py
node prototype/tools/check-studio.mjs --jobs 2
git diff --check
python3 tools/mixsync.py check
```

下面用 `questionnaire.js` 举例。把文件名替换为本次实际修改过的受领文件和相应测试，改写提交说明。不要暂存整个目录，也不要提交测试数据。

```sh
git add -- examples/kickoff/questionnaire.js
git diff --cached --stat
git diff --cached --check
git diff --cached
git commit -m "A 线 · 填写本次具体改动 (#19)"
git fetch origin --prune
python3 tools/mixsync.py check
git push -u origin HEAD
gh pr list --repo ben6byte/MixClassRoom --head codex/19-course-design --state open
```

仅在没有同一分支开放 PR 时执行创建。已有 PR 会随推送更新。正文用 Refs 保留多日任务，目标分支必须明确指定。

```sh
gh pr create --repo ben6byte/MixClassRoom --base dev --head codex/19-course-design --draft --title "A 线 · 填写本次可验收行为" --body "Refs #19 · 待补充验证与交接记录"
```

在 PR 中补下列记录后，请另一位成员独立复核。准备妥当再转为待审，保持分支停写。提交有更新需重新审核。合入 dev 并核实交接后，按授权清理临时分支。

```text
任务 #19 / 分支 codex/19-course-design / 负责人 / 基线和最新提交
用户可见变化、复现步骤和预期结果
变更文件、依赖其他组的接口、是否涉及旧版本
实测命令、结果、未测项、截图中的数据是否为虚构
有无冲突、回退计划、已停写或还在起草
```
