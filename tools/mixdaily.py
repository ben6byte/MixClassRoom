#!/usr/bin/env python3
"""Review the daily dev snapshot. No push, PR mutation, login change or deployment."""
import argparse
import datetime
from itertools import combinations
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
sys.path.insert(0,str(Path(__file__).resolve().parent))
import mixsync as m

BASE=m.INTEGRATION
VERIFY=("Mix sync","Mix tests")

def clean_env():
    # Child regression processes need neither the owner's gh session nor API keys.
    allowed=("PATH","LANG","LC_ALL","TZ","SystemRoot","TMP","TEMP","TMPDIR","PATHEXT")
    return {k:os.environ[k] for k in allowed if k in os.environ}

def git_at(cwd,*args):
    p=subprocess.run(["git",*args],cwd=cwd,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    m.require(p.returncode==0,f"无法完成 Git {args[0]}，核对 Git 版本、历史和本地磁盘")
    return p.stdout.decode("utf-8").strip()

def snapshots(rows,online=True):
    # Optional A/C task branches exist only during an approved assignment.
    if online:
        refs=m.git("ls-remote","--heads","origin").splitlines()
        present={line.split("\t",1)[1].removeprefix("refs/heads/") for line in refs}
    else:
        refs=m.git("for-each-ref","--format=%(refname)","refs/remotes/origin").splitlines()
        present={ref.removeprefix("refs/remotes/origin/") for ref in refs}
    required={"main",BASE,"teacher"}
    m.require(required<=present,"缺少必要分支 "+", ".join(sorted(required-present)))
    branches=["main",BASE]+[r["branch"] for r in rows if r["branch"] in present]
    if online:
        # Only these tracking refs, no forced updates or pruning other owners' refs.
        refs=[f"refs/heads/{b}:refs/remotes/origin/{b}" for b in branches]
        m.git("fetch","--no-tags","--atomic","origin",*refs)
    return {b:m.git("rev-parse","--verify",f"refs/remotes/origin/{b}^{{commit}}") for b in branches}

def latest(refs):
    for branch,head in refs.items():
        m.require(m.head_of(branch)==head,f"{branch} 已推进，请重新取版")

def names(base,head):
    # The merge base leaves other devers' accepted work out of this diff.
    raw=m.run("git","diff","--no-renames","--name-status","-z",base+"..."+head,"--")
    parts=raw.split("\0")[:-1]
    m.require(len(parts)%2==0,"无法核对变更路径")
    return [(parts[i+1],parts[i]=="D") for i in range(0,len(parts),2)]

def trial(scratch,left,right):
    result=subprocess.run(["git","merge-tree","--write-tree","--name-only","-z",left,right],
                          cwd=scratch,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    m.require(result.returncode in (0,1),"试合失败。请使用支持 merge-tree --write-tree 的 Git 2.38+ 和完整历史")
    fields=result.stdout.decode("utf-8").split("\0")
    tree=fields.pop(0)
    m.require(re.fullmatch("[0-9a-f]{40}",tree),"无法读取试合结果")
    if result.returncode:
        conflicts=fields[:fields.index("")] if "" in fields else fields
        return None,conflicts or ["无可解析的冲突清单"]
    if left==right:
        return left,[]
    # Unreferenced commits live only in the disposable object store.
    commit=git_at(scratch,"-c","user.name=Mix trial","-c","user.email=trial@example.invalid",
                  "commit-tree",tree,"-p",left,"-p",right,"-m","Local trial only")
    return commit,[]

def changes(rows,refs):
    base=refs[BASE]
    info={}
    for row in rows:
        if row["branch"] not in refs:
            m.require(row["id"] in ("A","C"),"缺少 teacher 分支")
            print(f"{row['id']} · #{row['issue']} 未建立临时分支，无提交可检查")
            continue
        head=refs[row["branch"]]
        common=m.git("merge-base",base,head)
        info[row["id"]]={"entry":row,"head":head,"stale":base!=common,
                         "files":names(base,head),"combined":head==common}
    return info

def simulate(scratch,base,info):
    """Check all pairs as well as the cumulative candidate. Never run unreviewed code."""
    problems=[]
    pending={}
    for key,data in info.items():
        row=data["entry"]
        if data["combined"]:
            print(f"{key} · {data['head'][:9]} · 已在 dev，无新增提交")
            continue
        paths=data["files"]
        print(f"{key} · {data['head'][:9]} · {len(paths)} 处文件变更")
        if data["stale"]:
            problems.append(f"{key} 先在本人任务分支同步 origin/dev，再复测")
        if not paths:
            problems.append(f"{key} 只有历史差异，没有可提交的文件")
        for path,removed in paths:
            try:
                m.path_ok(path,removal=removed)
                m.require(any(m.covers(s,path) for s in row["scope"]),f"越界 {path}")
                if removed:
                    problems.append(f"{key} 涉及移除 {path}，须先在任务交接中重新核对")
            except m.Stop as err:
                problems.append(f"{key} {err}")
        pending[key]=data
    for (a,left),(b,right) in combinations(pending.items(),2):
        shared={x for x,_ in left["files"] for y,_ in right["files"] if m.overlap(x,y)}
        if shared:
            problems.append(f"{a} / {b} 重叠写入 "+", ".join(sorted(shared)))
        _,files=trial(scratch,left["head"],right["head"])
        if files:
            problems.append(f"{a} / {b} 合并冲突 "+", ".join(files))
    candidate=base
    for key,data in pending.items():
        result,files=trial(scratch,candidate,data["head"])
        if files:
            problems.append(f"累计试合至 {key} 冲突 "+", ".join(files))
        else:
            candidate=result
    if not problems:
        print("试合内容树",git_at(scratch,"rev-parse",candidate+"^{tree}")[:12],"· 未移动任何开发分支")
    return problems

def review_evidence(pr):
    """Require a human approval on the exact revision and two successful GitHub Actions jobs."""
    number=pr["number"]
    head=pr["head"]["sha"]
    author=pr["user"]["login"].casefold()
    m.require(not pr["draft"] and pr["base"]["ref"]==BASE and pr["state"]=="open",
              f"#{number} 仍在起草、已关闭或目标不是 dev")
    m.require(pr.get("mergeable") is True and pr.get("mergeable_state")=="clean",
              f"#{number} 合入状态未明确通过，先复核 GitHub")
    reviews=m.api(f"pulls/{number}/reviews?per_page=100",True)
    decisions={}
    for r in reviews:
        user=r.get("user") or {}
        who=(user.get("login") or "").casefold()
        if not who or who==author or user.get("type")!="User":
            continue
        if r.get("state") in ("APPROVED","DISMISSED","CHANGES_REQUESTED"):
            decisions[who]=r
    m.require(not any(r["state"]=="CHANGES_REQUESTED" for r in decisions.values()),
              f"#{number} 仍有修改请求")
    m.require(any(r["state"]=="APPROVED" and r.get("commit_id")==head and
                  r.get("author_association") in ("OWNER","MEMBER","COLLABORATOR")
                  for r in decisions.values()),f"#{number} 缺少其他成员对当前提交的独立通过记录")
    jobs=m.api(f"commits/{head}/check-runs?per_page=100&filter=latest")
    checks=jobs.get("check_runs",[])
    m.require(len(checks)==jobs.get("total_count"),f"#{number} 检查列表不完整")
    for name in VERIFY:
        matches=[j for j in checks if j["name"]==name and j.get("head_sha")==head and
                 (j.get("app") or {}).get("slug")=="github-actions"]
        m.require(len(matches)==1 and matches[0]["status"]=="completed" and
                  matches[0]["conclusion"]=="success",f"#{number} {name} 未通过或有重复记录")

def remote_review(info,base,review):
    pool=m.issues()
    tickets={i["number"]:i for i in pool}
    pulls=[m.api("pulls/"+str(i["number"])) for i in pool if "pull_request" in i]
    found=None
    problems=[]
    for key,data in info.items():
        row=data["entry"]
        branch=row["branch"]
        number=row["issue"]
        try:
            current=[p for p in pulls if p["head"]["ref"]==branch and
                     (p["head"].get("repo") or {}).get("full_name")==m.REPO]
            m.require(len(current)<=1,f"{branch} 多个开放 PR")
            if number not in tickets and data["combined"] and not current:
                print(f"{key} · #{number} 已结束，下一轮先分配新任务")
                continue
            filtered=m.lane_pool(pool,number,base)
            owners=tickets.get(number,{}).get("assignees",[])
            if data["combined"] and not current and not owners:
                print(f"{key} · #{number} 待指派，不允许写入")
                continue
            m.require(len(owners)==1,f"#{number} 必须指定唯一负责人")
            actor=owners[0]["login"]
            scopes=m.check_reservation(filtered,number,actor,data["files"])
            m.check_pulls(filtered,scopes,number,branch,actor=actor)
            if not current:
                if not data["combined"]:
                    problems.append(f"{key} 尚无面向 dev 的 PR，不能合入")
                else:
                    print(f"{key} · #{number} 已指派给 {actor}")
                continue
            p=current[0]
            m.require(p["base"]["ref"]==BASE and p["base"]["sha"]==base and
                      p["head"]["sha"]==data["head"],"PR 基线、目标或提交已变化")
            n=p["number"]
            m.check_pr(n,data["head"])
            if p["draft"]:
                print(f"{key} · 草稿 #{n} 只试合，不纳入验收")
            else:
                print(f"{key} · #{n} 可执行独立复核，尚未合并")
            if review==n:
                review_evidence(p)
                found=p
        except m.Stop as err:
            problems.append(f"{key} {err}")
    if review and not found:
        problems.append(f"#{review} 未满足本轮独立复核要求")
    return problems,found

def regressions(folder):
    """Run in a disposable checkout of dev or an independently reviewed candidate."""
    base=Path(folder)
    env=clean_env()
    env["HOME"]=str(base.parent/"test-home")
    Path(env["HOME"]).mkdir(exist_ok=True)
    files=[]
    for pattern in ("*.test.cjs","members/*.test.mjs","members/pilot/*.test.mjs"):
        tests=list((base/"examples/kickoff").glob(pattern))
        m.require(tests,f"缺少测试 {pattern}")
        files.extend(str(p.relative_to(base)) for p in sorted(tests))
    commands=[
        [sys.executable,"-B","-m","unittest","discover","-s","tools/tests","-q"],
        [sys.executable,"-B","tools/check_materials.py"],
        ["node","prototype/tools/check-studio.mjs","--jobs","2"],
        ["node","--test","--test-reporter=spec",*files,"docs/product/resource-center/review.test.cjs"],
        ["node","examples/kickoff/agent/roadmap/sync.cjs"]]
    for cmd in commands:
        print("回归 ·"," ".join(cmd[:3]),flush=True)
        subprocess.run(cmd,cwd=folder,env=env,check=True,timeout=600)
    m.require(not git_at(folder,"status","--porcelain"),"验收后发现测试改动了受控文件")

def verify_source(p,base):
    n=p["number"]
    latest_pr=m.api(f"pulls/{n}")
    m.require(latest_pr["head"]["sha"]==p["head"]["sha"] and
              latest_pr["base"]["sha"]==base and latest_pr["head"]["ref"]==p["head"]["ref"],
              "复测期间 PR 有变化")
    m.check_pr(n,p["head"]["sha"])
    review_evidence(latest_pr)

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--local",action="store_true",help="只用本地 origin/* 快照，不表示远端许可")
    cli.add_argument("--test",action="store_true",help="在临时目录完整回归已融合的 dev")
    cli.add_argument("--review",type=int,metavar="PR",help="检查一份已有独立审核的 PR 并试合回归，随后由维护人复核合并")
    args=cli.parse_args()
    if args.review is not None and (args.local or args.review<=0):
        cli.error("--review 只能在联网核查时指定一份正数 PR")
    try:
        root=Path(m.git("rev-parse","--show-toplevel")).resolve()
        m.require(root==Path.cwd().resolve(),"请在仓库根目录执行")
        m.validate_origin(m.git("remote","get-url","origin"))
        rows=list(m.lanes().values())
        if not args.local:
            m.require(m.info()=="main","仓库默认分支已变化，请先确认")
        refs=snapshots(rows,not args.local)
        base=refs[BASE]
        print(datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
              "本地快照，未核验远端权限" if args.local else "GitHub 当前分支","· dev",base,flush=True)
        m.require(m.git("merge-base",refs["main"],base)==refs["main"],"dev 尚未包含最新 main，请先核对主线交接")
        m.require(m.git("merge-base",m.PRODUCT_BASE,base)==m.PRODUCT_BASE,"产品基线不完整")
        m.require(m.git("rev-parse","HEAD")==base and m.git("branch","--show-current")==BASE,
                  "请先在干净的 dev 工作区核对和快进至 origin/dev。禁止复位开发者的目录")
        m.require(not m.git("status","--porcelain"),"dev 工作区存在改动，请先交接")
        info=changes(rows,refs)
        with tempfile.TemporaryDirectory(prefix="mix-daily-") as tmp:
            scratch=Path(tmp)/"trial"
            git_at(root,"clone","--shared","--no-checkout","--quiet",str(root),str(scratch))
            problems=simulate(scratch,base,info)
            approved=None
            if not args.local:
                latest(refs)
                issues,approved=remote_review(info,base,args.review)
                problems.extend(issues)
            if args.test or approved:
                commit=base
                if approved:
                    head=approved["head"]["sha"]
                    commit,conflicts=trial(scratch,base,head)
                    m.require(commit is not None and not conflicts,"本次候选有冲突")
                    m.require(git_at(scratch,"rev-parse",commit+"^{tree}")==git_at(scratch,"rev-parse",head+"^{tree}"),
                              "试合内容与已审核提交不一致")
                git_at(scratch,"switch","--detach","--quiet",commit)
                regressions(scratch)
            if not args.local:
                if approved:
                    verify_source(approved,base)
                latest(refs)
            m.require(snapshots(rows,False)==refs and m.git("rev-parse","HEAD")==base,
                      "本地提交在试合期间发生变化，请重新核对")
            for item in problems:
                print("暂停 ·",item,file=sys.stderr)
            if approved:
                print(f"独立复核通过 · #{args.review} · {approved['head']['sha']} → dev · {base}")
                print(f"https://github.com/{m.REPO}/pull/{args.review}")
                print("请核对未解决讨论、两端提交和目标 dev，维护者在 GitHub 逐项合并。合入后重新同步并复验。")
            if problems:
                print("存在待协调项。未发布新验收版。",file=sys.stderr)
                return 1
        print("未发现文件冲突。仅检查，没有推送、合入 main 或上线。")
        return 0
    except (m.Stop,OSError,subprocess.SubprocessError,ValueError,KeyError,TypeError) as error:
        print("停止 ·",str(error) if isinstance(error,m.Stop) else
              "接口、Git、依赖或测试异常，请核对上面的失败步骤。",file=sys.stderr)
        return 2

if __name__=="__main__":
    sys.exit(main())
