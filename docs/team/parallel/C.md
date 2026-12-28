# C 线 · 教务、班级与学生管理

[任务 #21](https://github.com/ben6byte/MixClassRoom/issues/21) · [集成基线](https://github.com/ben6byte/MixClassRoom/tree/dev) · [集成说明](README.md) · [联测步骤](https://github.com/ben6byte/MixClassRoom/blob/dev/examples/kickoff/agent/PHASE-TEST.md)

**首次开工先核对自己的 GitHub 用户名是 #21 的唯一 Assignee。** 未指派时可阅读、启动虚构班级和反馈，等待指派后再写代码。本任务未启用时保持只读，无需建立分支。经明确分配并获准后，临时分支的提交只走 `codex/21-class-admin` → `dev`。产品负责人只测试 8798 的集成版。

## 1　准备独立工作目录

准备 Git 2.38 或更高版本、Python 3.9+、Node.js 24、支持分页合并的 GitHub CLI。使用你自己的私库成员账号。以下以 macOS 或 Linux 为例。首次在自己的电脑执行，已有专用工作区则直接进入目录并跳过克隆和首次配置。不要在共享工作区重复初始化。

```sh
gh api user --jq .login
gh issue view 21 --repo ben6byte/MixClassRoom --json assignees,state,url
git clone --branch dev https://github.com/ben6byte/MixClassRoom.git MixClassRoom-C
cd MixClassRoom-C
git status --short --branch
git config --show-origin --get core.hooksPath
```

阅读 [AGENTS](../../../AGENTS.md)、[贡献指南](../../../CONTRIBUTING.md) 和 [.githooks/pre-push](../../../.githooks/pre-push)。确认没有其他钩子后再执行下面的本仓库配置。若已存在钩子，请先请集成人整合，保留原设置。

```sh
git config --local core.hooksPath .githooks
git config --local pull.ff only
git config --local push.default simple
git fetch origin --prune
python3 tools/mixsync.py plan 21
# 仅首次获准且远端尚无此分支时创建。已有远端分支时改为 git switch --track origin/codex/21-class-admin
git switch --no-track -c codex/21-class-admin origin/dev
python3 tools/mixsync.py check
```

逐条执行，遇到检查失败即停。若账号不符或没有私库访问权限，先请维护人核对权限，不借用其他人的登录。分支已存在时切换到本地同名分支，进入下一节，勿重复创建。

## 2　每天接续

检查当前分支为 `codex/21-class-admin` 且工作区干净。自己的未提交修改先逐路径核查保存。任务分支如果有不了解的远端提交，停止写入并交接。确认来源后再快进本人分支，合入最新 dev。

```sh
git status -sb
git fetch origin --prune
git log --oneline --left-right HEAD...origin/codex/21-class-admin
git merge --ff-only origin/codex/21-class-admin
git merge --no-edit origin/dev
python3 tools/mixsync.py check
```

出现冲突就记录双方提交和文件名。先核对产品意图，再逐段处理。不要整文件覆盖、不强推。职责之外的冲突交给集成人。

## 3　负责范围与联调

下列路径均位于 `examples/kickoff/`。尾斜杠表示本组可按需增加文件的子目录。新模块接进入口、公共数据、样式框架和生成的单文件需要集成人协同。不要擅自扩大 Issue 写入范围。

```text
registrar.js
registrar.test.cjs
roster-ui.js
roster.css
class-admin/
```

```sh
node examples/kickoff/agent/phase-demo.cjs 8803
```

打开 [本组虚构班级](http://127.0.0.1:8803/phase)。本进程仅监听回环地址，关闭后内存样例清空。不要将个人版、其他组数据库或真实 API 凭据接入。端口被占用时确认进程归属，不要结束他人的服务。

### 先试一次名单与权限变化

1. 在 2402 班查找两位顾言，用 S24011 与 S24013 区分。试批量导入同号不同名，确认整批先预检并拒绝冲突，未确认不写入。再试同一学生重复加入，避免重复建档。
2. 双窗口分别用王老师和教务员登录示例。默认教务员只看汇总。教师只授予 2401 班一小时名单只读，打开学生档案再撤销，检查旧窗口也失效，且没有得到 2402 权限。
3. 检查转班前后的学习记录、去向班权限和历史提交。重修建立独立记录，抵免只保存授权意见。创建两套分组，只有学生接受当前课堂邀请才计入，旧任务提交组不改变。

### 和另外两人的约定

- A 需要本班名单和修读关系来解释问卷分母，反馈时区分学生身份、教学班和一次修读。避免把学生档案原文复制给 A。
- B 发布前需要当前班级、有效成员、允许的操作。角色过期或撤销立即重新判断，避免沿用之前窗口缓存。
- 共享身份模型、课程选择器、接口和数据库改动由集成人协调。在现有名册边界内复现和提交测试，不使用真实学籍。

## 4　验证并交付

在仓库根目录用另一个终端运行以下检查。行为变化要增加能体现实际结果的测试。记录通过与未测项目，确认未出现无关文件。

```sh
node --test examples/kickoff/registrar.test.cjs examples/kickoff/phase-flow.test.cjs
python3 -B -m unittest discover -s tools/tests -q
python3 tools/check_materials.py
node prototype/tools/check-studio.mjs --jobs 2
git diff --check
python3 tools/mixsync.py check
```

下面用 `registrar.js` 举例。把文件名替换为本次实际修改过的受领文件和相应测试，改写提交说明。不要暂存整个目录，也不要提交测试数据。

```sh
git add -- examples/kickoff/registrar.js
git diff --cached --stat
git diff --cached --check
git diff --cached
git commit -m "C 线 · 填写本次具体改动 (#21)"
git fetch origin --prune
python3 tools/mixsync.py check
git push -u origin HEAD
gh pr list --repo ben6byte/MixClassRoom --head codex/21-class-admin --state open
```

仅在没有同一分支开放 PR 时执行创建。已有 PR 会随推送更新。正文用 Refs 保留多日任务，目标分支必须明确指定。

```sh
gh pr create --repo ben6byte/MixClassRoom --base dev --head codex/21-class-admin --draft --title "C 线 · 填写本次可验收行为" --body "Refs #21 · 待补充验证与交接记录"
```

在 PR 中补下列记录后，请另一位成员独立复核。准备妥当再转为待审，保持分支停写。提交有更新需重新审核。合入 dev 并核实交接后，按授权清理临时分支。

```text
任务 #21 / 分支 codex/21-class-admin / 负责人 / 基线和最新提交
用户可见变化、复现步骤和预期结果
变更文件、依赖其他组的接口、是否涉及旧版本
实测命令、结果、未测项、截图中的数据是否为虚构
有无冲突、回退计划、已停写或还在起草
```
