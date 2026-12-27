#!/usr/bin/env python3
"""MixClassRoom. Read-only checks for assigned issues, file reservations and Git updates."""
import argparse
import json
from pathlib import Path
import re
import subprocess
import sys
import unicodedata
from urllib.parse import quote

REPO = "ben6byte/MixClassRoom"
BRANCH = re.compile(r"(?:codex|cursor|claude|copilot|dev|feat|fix|docs|chore|test)/([1-9][0-9]*)-[a-z0-9][a-z0-9-]*")
PROTECTED = {"main", "master", "develop", "release"}
FORBIDDEN_DIRS = {".obsidian", ".local", ".git", "node_modules", ".checks", "专业知识库", "教育教学理论知识库", "知识库工作台", ".secrets", ".ssh", ".aws", ".venv", "__pycache__"}
FORBIDDEN_FILES = {".ds_store", "thumbs.db", "id_rsa", "id_ed25519", "credentials.json", "secrets.json", "hosts.yml", ".npmrc", ".netrc", ".git-credentials", ".envrc"}
FORBIDDEN_EXT = (".pem", ".key", ".p12", ".pfx", ".jks", ".keystore", ".log", ".sqlite", ".db", ".zip", ".7z", ".rar", ".pyc")

class Stop(Exception):
    pass

def require(condition, message):
    if not condition:
        raise Stop(message)

def run(*cmd):
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        # No response bodies, credentials or command-line values in error messages.
        raise Stop(f"{cmd[0]} {cmd[1]} 失败，请检查网络、GitHub 登录、仓库权限和本地分支。")
    return result.stdout.decode('utf-8')

def git(*cmd):
    return run("git", *cmd).strip()

def api(endpoint, many=False):
    args = ["gh", "api", "--method", "GET", "repos/" + REPO + ("/" + endpoint if endpoint else "")]
    if many:
        args.extend(["--paginate", "--slurp"])
    data = json.loads(run(*args))
    return [item for page in data for item in page] if many else data

def normalize(p):
    return unicodedata.normalize("NFC", p).casefold()

def path_ok(path, claim=False, removal=False):
    require(isinstance(path,str) and path and len(path)<=512, "空路径或路径过长")
    require(path.strip()==path and not re.search(r'[\\:*?"<>|\[\]{}\x00-\x1f\x7f]',path), f"路径须为仓库内字面值，禁用通配符和控制字符 {path!r}")
    directory = path.endswith("/")
    parts = (path[:-1] if directory else path).split("/")
    require(not directory or (claim and not removal), "仅认领可使用以 / 结束的目录")
    require(all(p and p not in (".","..") and p.strip()==p and not p.endswith('.') for p in parts), f"非法路径 {path!r}")
    if claim and directory:
        require(len(parts)>1, f"请细分到二级目录或单个文件 {path}")
    lowered = [normalize(p) for p in parts]
    if not removal:
        require(not FORBIDDEN_DIRS.intersection(lowered), f"禁止同步个人库、缓存或本地配置 {path}")
        require(not FORBIDDEN_FILES.intersection(lowered) and not any((p=='.env' or p.startswith('.env.')) and p!='.env.example' for p in lowered), f"禁止同步本机配置 {path}")
        require(not lowered[-1].endswith(FORBIDDEN_EXT), f"禁止同步密钥、压缩包或本地数据 {path}")
    return path

def extract(body,kind="mix-scope"):
    body = (body or "").replace("\r\n","\n")
    blocks = re.findall(r"(?ms)^"+chr(96)*3+kind+r"[ \t]*\n(.*?)^"+chr(96)*3+r"[ \t]*$", body)
    markers=re.findall(r"(?m)^"+chr(96)*3+kind+r"\b",body)
    require(len(markers)==len(blocks) and len(blocks)<=1, f"{kind} 只能有一个完整的代码块")
    paths = [] if not blocks else [p.strip() for p in blocks[0].splitlines() if p.strip()]
    require(len(paths)<=100, "认领超过 100 项，请拆分任务")
    return [path_ok(p,claim=True,removal=kind=="mix-remove") for p in paths]

def covers(scope, path):
    return path.startswith(scope) if scope.endswith("/") else scope == path

def overlap(a,b):
    left,right=normalize(a).rstrip("/"),normalize(b).rstrip("/")
    return left==right or left.startswith(right+"/") or right.startswith(left+"/")

def branch_number(name):
    match = BRANCH.fullmatch(name)
    require(match is not None, "请使用 codex/123-name、dev/123-name 等任务分支，数字为 Issue 编号。")
    return int(match[1])


# Phase 18 isolates the three approved streams without changing the main policy.
# CI runs this copy from the PR base, including the manifest in that same tree.
STREAMS = (19, 20, 21)
INTEGRATION = "develop"
FROZEN = "62d8eacaf42a5c995b923eedaed6f3f3675f8899"
HANDOFF = f"<!-- mix-frozen #17 {FROZEN} -->"
MANIFEST = Path(__file__).resolve().parents[1] / "docs/team/parallel/lanes.json"

def lanes():
    try:
        manifest=json.loads(MANIFEST.read_text(encoding="utf-8"))
        rows=manifest["lines"]
        require(manifest["integration"]==INTEGRATION and
                tuple(r["issue"] for r in rows)==STREAMS and
                [r["id"] for r in rows]==list("ABC"),"三路任务清单不完整")
        seen=[]
        for row in rows:
            require(branch_number(row["branch"])==row["issue"] and row["scope"],
                    "分支名、任务号或文件范围有误")
            for path in row["scope"]:
                path_ok(path,claim=True)
                require(path.startswith("examples/kickoff/") and not any(overlap(path,p) for p in seen),
                        f"三路配置路径越界或重叠 {path}")
                seen.append(path)
        return {r["issue"]:r for r in rows}
    except (OSError, ValueError, KeyError, TypeError) as err:
        raise Stop("无法读取三路任务清单，请恢复经过审核的 develop 基线") from err

def target(number,branch,default):
    if number not in STREAMS:
        return default
    lane=lanes()[number]
    require(branch is None or branch==lane["branch"],f"#{number} 仅允许 {lane['branch']}")
    return INTEGRATION

def lane_pool(pool,number,base,remote=False):
    """Release only the pinned draft's historical claim, and only for its named successors."""
    if number not in STREAMS:
        return pool
    by_number={i["number"]:i for i in pool if i["state"]=="open"}
    parent=by_number.get(16,{})
    require(HANDOFF in (parent.get("body") or "") and
            [a["login"].lower() for a in parent.get("assignees",[])]==["ben6byte"] and
            "pull_request" in by_number.get(17,{}),
            "旧任务 #16 或草稿 #17 的交接已变化，先核对基线")
    frozen=api("pulls/17")
    require(frozen["state"]=="open" and frozen["draft"] and frozen["base"]["ref"]=="main"
            and frozen["head"]["ref"]=="codex/16-teacher-navigation"
            and frozen["head"]["sha"]==FROZEN and
            (frozen["head"].get("repo") or {}).get("full_name")==REPO,
            "旧稿 #17 已变更，三路暂停写入，重新核对交接")
    if remote:
        original=api(f"compare/{FROZEN}...{base}?per_page=1")["merge_base_commit"]["sha"]
    else:
        original=git("merge-base",FROZEN,base)
    require(original==FROZEN,"develop 未包含已交接的产品基线")
    ticket=by_number.get(number,{})
    paths=extract(ticket.get("body"))
    require(paths and set(paths)==set(lanes()[number]["scope"]) and len(paths)==len(set(paths)),
            f"#{number} 的文件范围与审核过的三路清单不一致")
    return [i for i in pool if i["number"] not in (16,17)]

def check_reservation(tasks, number, actor, changes):
    ticket = next((i for i in tasks if i['number']==number and 'pull_request' not in i),None)
    require(ticket is not None and ticket.get('state')=='open',f"找不到开放的任务 #{number}")
    assignees=ticket.get('assignees',[])
    require(len(assignees)==1 and normalize(assignees[0]['login'])==normalize(actor),f"#{number} 必须且只能指派给当前提交人")
    scopes=extract(ticket.get('body'))
    require(scopes, f"#{number} 缺少有效的 mix-scope")
    deletes=extract(ticket.get('body'),"mix-remove")
    for d in deletes:
        require(any(covers(s,d) for s in scopes),f"移除路径也要先认领 {d}")
    for other in tasks:
        if other.get('state')!='open' or 'pull_request' in other or other['number']==number or not other.get('assignees'):
            continue
        try:
            theirs=extract(other.get('body'))
        except Stop as err:
            raise Stop(f"请先修正已指派任务 #{other['number']} 的认领格式。") from err
        for ours in scopes:
            for path in theirs:
                require(not overlap(ours,path),f"路径与已指派任务 #{other['number']} 重叠，请先完成交接 {ours} ↔ {path}")
    for path,removed in changes:
        path_ok(path,removal=removed)
        require(any(covers(s,path) for s in scopes),f"超出任务 #{number} 的认领范围 {path}")
        if removed:
            require(path in deletes, f"删除或重命名的原路径未列入 mix-remove {path}")
    return scopes

def remote_changes(items):
    paths=[]
    for item in items:
        if item["status"]=="renamed":
            paths.append((item["previous_filename"],True))
        paths.append((item["filename"],item["status"]=="removed"))
    return paths

def get_files(n, count=None):
    items=api(f"pulls/{n}/files?per_page=100",True)
    require(len(items)<3000 and (count is None or len(items)==count), f"PR #{n} 的变更清单不完整，请拆分或重新检查")
    return remote_changes(items)

def check_pulls(issues, scopes, number, branch=None, current=None, actor=None):
    for entry in issues:
        if 'pull_request' not in entry or entry.get('state')!='open' or entry['number']==current:
            continue
        n=entry['number']
        pr=api(f"pulls/{n}")
        if pr.get("state")=="closed":
            continue
        if (pr["head"].get("repo") or {}).get("full_name","").casefold()!=REPO.casefold():
            continue  # Outside forks cannot occupy an internal assignment.
        other=pr['head']['ref']
        if current is None and branch and branch==other:
            require(actor and normalize(pr["user"]["login"])==normalize(actor), f"任务分支已由另一位负责人提交 PR #{n}，请完成交接")
            continue
        match=BRANCH.fullmatch(other)
        require(not match or int(match[1])!=number,f"#{number} 已有 PR #{n}。请接续其分支或先完成交接。")
        for path,_ in get_files(n,pr['changed_files']):
            require(not any(overlap(s,path) for s in scopes), f"与未合并 PR #{n} 重叠，请核对 {path}")

def issues():
    return api("issues?state=open&per_page=100",True)

def info():
    repo=api("")
    require(repo["full_name"].casefold()==REPO.casefold() and repo["has_issues"], "核对目标仓库并确认已开启 Issues")
    return repo["default_branch"]

def head_of(default):
    return api("branches/"+quote(default,safe=""))["commit"]["sha"]

def check_pr(n,expected=None):
    default=info()
    pr=api(f"pulls/{n}")
    require(pr["state"]=="open","请核对开放的任务 PR")
    require((pr["head"].get("repo") or {}).get("full_name","").casefold()==REPO.casefold(), "请使用仓库内部任务分支，外部贡献需维护者接手复核")
    branch=pr["head"]["ref"]
    number=branch_number(branch)
    expected_base=target(number,branch,default)
    require(pr["base"]["ref"]==expected_base, f"#{number} 的 PR 必须指向 {expected_base}")
    sha=pr['head']['sha']
    require(not expected or sha==expected, "PR 头提交已更新，请查看最新一次检查")
    base=head_of(expected_base)
    require(pr["base"].get("sha",base)==base,"PR 目标已更新，请刷新检查")
    compare=api(f"compare/{base}...{sha}?per_page=1")
    require(compare["merge_base_commit"]["sha"]==base and compare["behind_by"]==0, f"基线已更新，请在任务分支合并 origin/{expected_base} 再复测。禁止强推。")
    changes=get_files(n,pr['changed_files'])
    require(changes, "PR 没有可核对的文件")
    pool=lane_pool(issues(),number,base,remote=True)
    scopes=check_reservation(pool,number,pr["user"]["login"],changes)
    check_pulls(pool,scopes,number,branch,n)
    current=api(f"pulls/{n}")
    require(current["state"]=="open" and current["head"]["sha"]==sha and current["base"]["ref"]==expected_base
            and head_of(expected_base)==base, "检查期间提交或目标发生变化，请重新检查")
    print(f"通过 · {expected_base} · 任务 #{number} · PR #{n} · 变更路径 {len(changes)} · {sha[:12]}")

def git_changes(base):
    data=run("git","diff","--no-renames","--name-status","-z",base,"--")
    fields=data.split("\x00")[:-1]
    require(len(fields)%2==0,"无法解析 Git 变更清单")
    require('U' not in fields[::2], "有未解决冲突")
    changes=[(fields[i+1],fields[i]=='D') for i in range(0,len(fields),2)]
    changes += [(p,False) for p in run("git","ls-files","--others","--exclude-standard","-z").split("\x00") if p]
    return changes

def validate_origin(url):
    valid={f"https://github.com/{REPO}",f"git@github.com:{REPO}",f"ssh://git@github.com/{REPO}"}
    require(url.removesuffix(".git").casefold() in {x.casefold() for x in valid}, "目标必须是 MixClassRoom 规范地址")

def validate_push(lines,branch,default,head):
    require(len(lines)==1, "每次只推送一个任务分支，不接受多引用或标签")
    parts=lines[0].split()
    require(len(parts)==4, "无法识别推送引用")
    src,sha,dest,old=parts
    require(branch not in PROTECTED|{default} and dest=="refs/heads/"+branch and src in ("HEAD","refs/heads/"+branch) and sha==head, "禁止直推主分支、改名推送、删除或推送其他分支")
    branch_number(branch)
    if old.strip("0"):
        require(subprocess.run(["git","merge-base","--is-ancestor",old,sha], capture_output=True).returncode==0,"远端分支已有新提交，禁止覆盖")

def local(args):
    validate_origin(git("remote","get-url","origin"))
    require(Path.cwd().resolve()==Path(git("rev-parse","--show-toplevel")).resolve(), "请在本仓库根目录运行")
    branch=git("branch","--show-current")
    default=info()
    n=args.issue if args.command=="plan" else branch_number(branch)
    baseline=target(n,None if args.command=="plan" else branch,default)
    base=head_of(baseline)
    head=git("rev-parse","HEAD")
    require(git("rev-parse","refs/remotes/origin/"+baseline)==base, "请先 git fetch origin --prune 后重试")
    if args.command=="push":
        require(args.remote=="origin", "仅允许推送 origin")
        validate_origin(args.url)
        validate_push(sys.stdin.read().splitlines(),branch,default,head)
        require(not git("status","--porcelain"), "有未提交文件，请整理并验证后再推送")
    if args.command=="plan":
        require(not git("status","--porcelain") and head==base, f"请先从最新 origin/{baseline} 建立干净工作区")
        checked=[]
        branch=None
    else:
        require(git("merge-base",base,head)==base,f"任务分支基线落后，请合并 origin/{baseline}，解决冲突并复测")
        require(not git("ls-files","-u"),"有未解决的合并冲突")
        checked=git_changes(base)
        if args.command=="push":
            require(checked, "没有可推送的变更")
    user=run("gh","api","user","--jq",".login").strip()
    pool=lane_pool(issues(),n,base)
    scopes=check_reservation(pool,n,user,checked)
    check_pulls(pool,scopes,n,branch,actor=user)
    if n in STREAMS:
        require(head_of(baseline)==base, "检查期间 develop 有更新，请同步后复测")
    print(f"通过 · #{n} · @{user} · 基线 {base[:12]} · 变更路径 {len(checked)}")
    print("允许写入",*scopes,sep="\n  ")

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    commands=cli.add_subparsers(dest="command",required=True)
    commands.add_parser("plan",help="开工前检查任务和当前认领").add_argument("issue",type=int)
    commands.add_parser("check",help="核对分支、变更和其他人的范围")
    pr=commands.add_parser("review",help="合并前重新核对 GitHub 上的 PR")
    pr.add_argument("number",type=int)
    pr.add_argument("--head",help="期望的完整提交 SHA")
    push=commands.add_parser("push",help="由 pre-push 调用")
    push.add_argument("remote")
    push.add_argument("url")
    args=cli.parse_args()
    try:
        if args.command=="review":
            require(args.number>0,"请提供 PR 编号")
            check_pr(args.number,args.head)
        else:
            local(args)
    except (Stop,ValueError,KeyError,OSError,TypeError) as error:
        print("停止 ·",str(error) if isinstance(error, Stop) else "检查依赖或 API 响应异常，未验证。",file=sys.stderr)
        return 1
    return 0

if __name__=="__main__":
    sys.exit(main())
