# 同步与交接手册

**本期集成**　[每日融合与冲突检查](parallel/README.md) · [A 学情与设计](parallel/A.md) · [B 智能备课](parallel/B.md) · [C 教务与学生](parallel/C.md)。`main` 为验收版，`dev` 为融合版，`teacher` 为 #20 智能备课开发分支。三项开发任务向 `dev` 提交，#19 和 #21 未指派时保留范围、不开分支。[#17](https://github.com/ben6byte/MixClassRoom/pull/17) 保留历史交接。

## 协作入口

[开放任务](https://github.com/ben6byte/MixClassRoom/issues?q=is%3Aissue%20is%3Aopen) · [待合并 PR](https://github.com/ben6byte/MixClassRoom/pulls) · [运行记录](https://github.com/ben6byte/MixClassRoom/actions) · [开发步骤](../../CONTRIBUTING.md) · [AI 主规则](../../AGENTS.md)

## 每层实际能管什么

| 层次 | 作用 | 限制 |
| --- | --- | --- |
| Issue 与交接 | 已指派的开放任务用 `mix-scope` 声明唯一写入范围。一个负责人对应一个任务分支，其他人和 AI 只读 | 这是公开可见的分工约定，不能锁住本地编辑器。两人同时认领时都应暂停冲突路径 |
| AI 指令 | Codex 读根规则，Cursor、Copilot、Claude、Gemini 有对应入口。其他工具需由负责人将根规则附到会话 | 识别这些文件取决于客户端。无法只靠提示词强制执行 |
| 本地钩子 | 开启后拦截多引用、跨分支、删除分支、非快进、直推主线、未提交工作、失效基线、越界和重叠 | 每份克隆须启用。不阻止未用钩子的客户端，也不能替代服务器权限 |
| PR 检查 | `Mix sync` 从基线读取校验器，检查当前 PR 作者与唯一负责人、认领、其他任务及同库 PR、改名原路径和最新基线。`Mix tests` 检查材料与样例回归 | 需要启用 Actions。分支保护未配置为必需检查时，红灯本身无法阻止有权限者合入 |
| 服务端保护 | 默认分支要求 PR、独立复核、必需检查和最新基线，限制删除和非快进推送 | 由仓库管理员根据当前权限和套餐配置。以 GitHub Settings 中实时生效的规则为准 |

## 首次导入时的实测限制

2026 年 12 月 22 日，目标为私有仓库。初始 `main` 仅有一份项目说明。读取 GitHub 时该分支显示未保护，规则集接口提示当前套餐不支持此私库的规则集。仓库保持私有，不开通付费服务。在 GitHub 设置中确认之前，请按人工合入流程执行。检查结果与本地钩子均不能替代服务端强制保护。

首次导入作为团队规则生效之前的基线，只追加至原始提交并保留原说明。之后每项任务按 Issue 分配，从独立分支和 PR 接入。不要把首次导入当作日常直推的依据。

## 维护者启用与核验

1. 核对仓库的默认分支、已有保护、Issues、Actions、维护人及套餐。保持仓库原有可见性，不为启用检查而公开私有项目。合并保护改动前先确认团队至少有两名可审阅的人。
2. 在默认分支上保留 [检查流程](../../.github/workflows/mix-sync.yml) 和 [路径负责人](../../.github/CODEOWNERS)。首次引入流程时默认分支还没有校验器，先在隔离克隆复核本次引入。后续 PR 使用目标分支代码执行权限与路径检查。工作流只请求只读权限，不主动发布、发评语或自动合并。
3. 先用小型任务实际运行两项检查。确认检查名称后，在 Settings → Rules → Rulesets 为默认分支配置禁止删除与强推、必须通过 PR、解决讨论、推送新提交后撤销旧批准。具备两位以上独立审阅者时启用至少一次批准。共用文件由相应负责人审核，先安排替补，避免作者是唯一可批准者。
4. 将 `Mix sync` 和 `Mix tests` 配置为必需，要求分支为最新状态；保留更严格的现有设置。不要安装能够直接绕过保护的自动合并机器人。Actions 不可用时，由维护者在独立克隆运行相同命令并保留结果，仅维护者合并。
5. 回读保护与 PR 的检查状态。用测试任务覆盖跨路径改动、旧基线、文件改名与正常修改。禁止为了试验而直接破坏主分支。规则设置、提交成功、PR 通过、已合并分别记录。

平台参考见 [GitHub 保护分支](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)、[规则集](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets) 和 [CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners)。

## 重叠、切换和恢复

- 甲认领 `prototype/js/views/`，乙认领 `prototype/js/views/prep.js`，两者冲突。乙改为只写 `prototype/styles/main.css` 并完成协调后可并行。文件、父子路径、大小写与组合字符等价路径都要检查。
- 领取同一文件时，先核对已指派的 Issue 和开放 PR。两位负责人先停写重叠部分，确定保留者。另一人调整 Issue 范围或等待交接。重新执行 `plan` 或 `check`，发现重叠不能靠修改任务号绕过。
- 默认分支已更新时先 `git fetch origin --prune`，在任务分支核对 `git log --left-right --oneline HEAD...origin/HEAD`。保留自己的提交，确认干净后用 `git merge origin/HEAD`。出现冲突时记录 `git status`、冲突路径和双方提交。先就预期行为达成一致，再逐段合并并重新验证。不用整文件“全部取我的”或“全部取对方的”。
- 同一任务分支已被别人推进时暂停推送，先核对对方最后提交和停写确认。主线已合入的错误通过新任务提交反向更改，不修改共享历史。若混入秘密，立即限制传播并通知维护人进行凭据撤销与专门处理。普通反向提交无法清除历史副本。
- GitHub Issue 编辑与换人、其他 PR 变化不一定触发当前 PR 重跑。合入前重新查开放任务和最新 SHA，运行 `python3 tools/mixsync.py review PR编号`，检查冲突解决与测试。工具验证检查时点，无法保证检查后无人再改。权限不足、API 失败和清单截断时均先暂停。

## 交接范本

复制到相应 Issue 或 PR。每个任务单独记录，勿把所有人在做的事挤入同一份公共文件。

```text
任务号 / PR / 负责人 / 实际工具
基线提交 / 分支 / 最新提交
完成的用户行为 / 对应界面图号
实际新增、修改、删除和改名路径
测试命令、真实结果、人工复现方法
未通过、未覆盖、模拟部分
风险、回退范围和验证方法
是否停写 / 交接对象 / 还占用哪些路径
```

**给 AI 的开工指令**　先读 AGENTS.md 与本任务 Issue、PR 和交接。只读报告目标仓库、分支、基线、本人负责路径和其他任务重叠。检查通过且已分配后再写，只逐路径暂存。遇未知修改先停写。按测试证据交接，不强推、不替他人恢复文件、不自行合并。
