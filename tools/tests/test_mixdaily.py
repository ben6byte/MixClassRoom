"""Exercise the daily rehearsal in a throwaway real Git repository."""
from contextlib import redirect_stdout
import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import mixdaily as d
import mixsync as m
from test_develop import pool,origin

class Trial(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name).resolve()
        self.cwd=Path.cwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir,self.cwd)
        env=d.clean_env()
        env.update(GIT_CONFIG_NOSYSTEM="1",GIT_CONFIG_GLOBAL=os.devnull,
                   GIT_AUTHOR_NAME="Test",GIT_AUTHOR_EMAIL="test@example.invalid",
                   GIT_COMMITTER_NAME="Test",GIT_COMMITTER_EMAIL="test@example.invalid")
        clean=patch.dict(os.environ,env,clear=True)
        clean.start()
        self.addCleanup(clean.stop)
        self.repo=self.root/"repo"
        self.tmp=self.root/"trial"
        self.repo.mkdir()
        self.git("init","-q","-b","develop")
        self.rows=list(m.lanes().values())
        self.paths=[r["scope"][0] for r in self.rows]
        for name in self.paths:
            path=self.repo/name
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_text("original\nmiddle\nlast\n")
        self.git("add","--",*self.paths)
        self.git("commit","-qm","base")
        self.base=self.git("rev-parse","HEAD")
        self.refs={b:self.base for b in ["develop"]+[r["branch"] for r in self.rows]}
        os.chdir(self.repo)

    def git(self,*args):
        return d.git_at(self.repo,*args)

    def change(self,index,path=None,body=None):
        row=self.rows[index]
        self.git("switch","-qc",row["branch"],self.base)
        name=path or self.paths[index]
        (self.repo/name).write_text(body or row["id"]+"\nmiddle\nlast\n")
        self.git("add","--",name)
        self.git("commit","-qm",row["id"])
        self.refs[row["branch"]]=self.git("rev-parse","HEAD")
        self.git("switch","-q","develop")

    def exercise(self):
        before=self.git("show-ref")
        self.git("clone","--shared","--no-checkout","--quiet",str(self.repo),str(self.tmp))
        with redirect_stdout(io.StringIO()):
            errors=d.simulate(self.tmp,self.refs["develop"],d.changes(self.rows,self.refs))
        self.assertEqual(before,self.git("show-ref"))
        self.assertEqual(self.git("status","--porcelain"),"")
        return "\n".join(errors)

    def test_all_idle(self):
        self.assertEqual(self.exercise(),"")

    def test_three_independent_changes(self):
        for index in range(3):self.change(index)
        self.assertEqual(self.exercise(),"")

    def test_git_conflict_and_out_of_scope(self):
        self.change(0)
        self.change(1,self.paths[0])
        errors=self.exercise()
        for phrase in ("A / B 合并冲突","累计试合至 B 冲突","B 越界",self.paths[0]):
            self.assertIn(phrase,errors)

    def test_same_file_even_when_git_can_merge(self):
        self.change(0)
        self.change(2,self.paths[0],"original\nmiddle\nother\n")
        errors=self.exercise()
        self.assertIn("A / C 重叠写入",errors)
        self.assertNotIn("合并冲突",errors)

    def test_integrated_branch_with_stale_pending(self):
        self.change(0)
        self.change(1)
        self.git("merge","--ff-only",self.rows[0]["branch"])
        self.refs["develop"]=self.git("rev-parse","HEAD")
        errors=self.exercise()
        self.assertIn("B 先在本人任务分支同步",errors)
        self.assertNotIn("A 先在",errors)

class Review(unittest.TestCase):
    def setUp(self):
        self.sha="1"*40
        self.pr=dict(number=56,base=dict(ref="develop"),head=dict(sha=self.sha),
                     user=dict(login="author"),draft=False,mergeable=True,mergeable_state="clean",state="open")
        self.approval=dict(user=dict(login="someone",type="User"),state="APPROVED",
                           author_association="COLLABORATOR",commit_id=self.sha)
        self.jobs=[dict(name=name,head_sha=self.sha,status="completed",conclusion="success",
                        app=dict(slug="github-actions")) for name in d.VERIFY]
        self.reviews=[self.approval]

    def check(self):
        with patch.object(m,"api",side_effect=[self.reviews,dict(check_runs=self.jobs,total_count=len(self.jobs))]):
            d.review_evidence(self.pr)

    def test_independent_and_green(self):self.check()

    def test_own_approval_or_old_approval(self):
        self.approval["user"]["login"]="Author"
        with self.assertRaises(m.Stop):self.check()
        self.approval["user"]["login"]="another"
        self.approval["commit_id"]="2"*40
        with self.assertRaises(m.Stop):self.check()

    def test_draft_or_main_or_unmergeable(self):
        for field,value in (("draft",True),("mergeable",None),("base",dict(ref="main"))):
            with patch.dict(self.pr,{field:value}),self.assertRaises(m.Stop):self.check()

    def test_missing_checks_or_change_request(self):
        self.reviews.append(dict(self.approval,state="CHANGES_REQUESTED"))
        with self.assertRaises(m.Stop):self.check()
        self.reviews.pop()
        self.jobs[0]["conclusion"]="failure"
        with self.assertRaises(m.Stop):self.check()
        self.jobs.pop(0)
        with self.assertRaises(m.Stop):self.check()

    def test_version_changes_during_review(self):
        with patch.object(m,"head_of",return_value="2"*40):
            with self.assertRaises(m.Stop):d.latest({"develop":self.sha})

    def test_no_owners_idle_and_changes_blocked(self):
        tasks=pool()
        rows=list(m.lanes().values())
        info={r["id"]:dict(entry=r,combined=True,files=[]) for r in rows}
        for task in tasks[2:]:task["assignees"]=[]
        with patch.object(m,"api",return_value=origin()),patch.object(m,"git",return_value=m.FROZEN),\
             patch.object(m,"issues",return_value=tasks),redirect_stdout(io.StringIO()):
            self.assertEqual(d.remote_review(info,self.sha,None),([],None))
            info["B"]["combined"]=False
            errors,_=d.remote_review(info,self.sha,None)
            self.assertIn("必须指定唯一负责人",errors[0])

if __name__=="__main__":
    unittest.main()
