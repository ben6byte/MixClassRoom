# MixClassRoom 协作约束

开始前读取 [AGENTS.md](../AGENTS.md)、[CONTRIBUTING.md](../CONTRIBUTING.md) 与 [团队交接](../docs/team/README.md)，以仓库根规则为准。未核对指派给负责人的开放 Issue、`mix-scope`、最新远端和前任停写记录时，只做只读调查。

一项任务一位负责人，一个独立工作目录和分支，同一路径只允许一位写入者。先做 `python3 tools/mixsync.py plan 任务号`，推送前做 `python3 tools/mixsync.py check`。只暂存已授权路径。禁止直推主分支、强推、覆盖、硬重置、清空他人工作区、绕过检查和擅自合并。遇重叠或冲突先停写并协调。不得向仓库提交凭据、教学私库或真实身份资料。

交接写清提交、改动、真实测试与未验项，不把模拟称为上线。
