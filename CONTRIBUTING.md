# 从领任务到合并

> **三路开发入口**　接续 #19、#20、#21 时优先使用 [A 学情与设计](docs/team/parallel/A.md)、[B 智能备课](docs/team/parallel/B.md)、[C 教务](docs/team/parallel/C.md)。`main` 为验收版，`dev` 为集成版。#20 使用 `teacher`，#19、#21 按需授权临时分支。三项任务向 `dev` 提交 PR，使用 `Refs #任务号`。由维护人按[每日步骤](docs/team/parallel/README.md)逐项复核，用户只验收已融合的提交。其他任务仍适用下文默认流程。

所有开发者和 AI 都按同一流程操作。**Issue 是写入分配依据，分支保存改动，PR 留下检查与交接证据，默认分支承载已经合入的版本。** 以 GitHub 实际状态为准。不要让多人同时维护一张共享的任务清单。

## 1　第一次使用

需要 Git、Python 3.9+、支持 `gh api --paginate --slurp` 的 GitHub CLI。运行教师测试建议 Node.js 22+。每位开发者使用自己的 GitHub 账号。AI 由实际负责人管理，不共用个人令牌。

```sh
gh auth status --hostname github.com
gh api user --jq .login
gh repo view ben6byte/MixClassRoom --json nameWithOwner,defaultBranchRef,viewerPermission
git clone https://github.com/ben6byte/MixClassRoom.git
cd MixClassRoom
git remote -v
git status --short --branch
git fetch origin --prune
git symbolic-ref --short refs/remotes/origin/HEAD
git config --show-origin --get core.hooksPath
```

最后一条无输出通常表示没设置自定义钩子。检查 `.git/hooks/pre-push` 是否已存在，先阅读 [.githooks/pre-push](.githooks/pre-push) 和 [检查程序](tools/mixsync.py)。没有其他钩子时，可在这个克隆中启用推送保护。

```sh
git config --local core.hooksPath .githooks
git config --local pull.ff only
git config --local push.default simple
```

这会影响同一克隆的所有 worktree。已有钩子须先和维护者整合，不能替换。无需改全局配置。Git 克隆不会自动启用仓库内钩子。若专用客户端不支持本地钩子，仍需手工运行检查并通过远端评审。

## 2　先领范围，再写文件

1. 新建 [开发任务 Issue](https://github.com/ben6byte/MixClassRoom/issues/new?template=work.md)，写清目标、验收与依赖。Assignees 只选实际负责的一人，其 AI 在此账号授权下执行。
2. 在正文保留唯一的 `mix-scope` 代码块，逐行填写仓库相对路径。单个文件严格匹配，目录须有尾斜杠且至少两层。禁用通配符、路径回退、整库或一级目录认领。只读依赖不写在里面。未指派的任务不占用路径。
3. 删除或移动先取得明确同意。原路径同时放在 `mix-scope` 与 `mix-remove`，移动后的路径也要认领。修改范围只改 Issue 正文，在评论中说明理由，先确认旧写入者停写，再重新运行检查。
4. 由同一人开的两个 AI 也是两个写入者。不要让它们在同一工作目录写同一文件。共享目录负责人可以只认领其中具体文件。若多个任务都要更新 `index.html` 等生成物，先串行或拆成同一任务内的集成步骤。

下例只允许编辑学生页，未声明删除。无需把业务隐私数据、录音或凭据贴到 Issue。

```mix-scope
examples/student/index.html
```

```mix-remove
```

## 3　从最新基线建立任务分支

以下以 Issue 123 举例，替换任务号和短名。新克隆中在最新默认分支执行。老工作目录先确认无未提交内容，已有修改另建干净克隆，不能替别人清理。

```sh
git fetch origin --prune
git status --short --branch
git merge --ff-only origin/HEAD
python3 tools/mixsync.py plan 123
git worktree add --no-track -b codex/123-student-quiz ../mix-123 origin/HEAD
cd ../mix-123
git status --short --branch
```

首次推送时只跟踪自己的任务分支。允许的前缀为 `codex`、`cursor`、`claude`、`copilot`、`feat`、`fix`、`docs`、`chore`、`test`。后面跟 `/任务号-英文短名`。Codex 的临时任务用 `codex/`。`dev` 已是分支名，禁止再用 `dev/` 前缀。

接续已有任务时先查看开放 PR 与停写记录，使用原任务分支。变更负责人须在 Issue 交接后重新指派。若原 PR 作者与新负责人不同，先保留并关闭旧 PR，由新负责人接续原提交开新 PR，避免两个活跃 PR 同时写同一范围。

## 4　检查和提交

在任务根目录执行同步核对。已提交、已暂存、未暂存和未被忽略的新文件都要核对。若发现基线落后，先保存并检查自己的工作，清洁工作区后在任务分支上合并 `origin/HEAD`。不得在冲突时跳过检查，或为了更新分支而强推。

```sh
git fetch origin --prune
git status --short --branch
git diff --stat
python3 tools/mixsync.py check
python3 -B -m unittest discover -s tools/tests -q
python3 tools/check_materials.py
node prototype/tools/check-studio.mjs --jobs 2
```

行为变化还要补对应测试。教师端检查不代替知识库、真实学生端或浏览器验收。移动交互先走查 390 像素宽和桌面端。涉及公开内容时同时检查教师手机、教室大屏和学生端。

只暂存所认领路径。以下命令假设只改了上面的学生页。**提交、向远端推送和创建 PR 都须在自身任务授权内。**

```sh
git add -- examples/student/index.html
git diff --cached --name-status
git diff --cached --check
git diff --cached
git commit -m "feat(student): 补充判断练习的解释 (#123)"
git fetch origin --prune
python3 tools/mixsync.py check
git push --set-upstream origin HEAD
gh pr create --draft
```

PR 正文写 `Closes #123`，附实际检查结果、界面图号、风险和回退方法。远端的检查以分支名、Issue 的指派和路径、PR 文件清单为依据。不要只在 PR 正文补范围。

## 5　合并与交接

- 完成后停止改动，填写[交接要点](docs/team/README.md)。把草稿标为待评审。审阅者核对实际差异和最新提交，复现关键操作。禁止同一人或其 AI 代替独立复核。
- 合并人再次运行 `python3 tools/mixsync.py review 456`，456 替换成 **PR 编号**。核实默认分支没有推进、任务没有被修改、无未解决的讨论。合入新的提交后必须重新检查。
- 有权限的维护者通过 GitHub PR 合并并回读提交。关闭关联 Issue 释放认领。不要通过强推回退历史，需回滚时按新任务创建 revert PR。
- [保护设置、并发与故障处理](docs/team/README.md)说明哪些约束由平台执行，哪些需要开发者主动遵守。
