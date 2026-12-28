"""Three-branch permissions after the original product was merged. No network or credentials."""
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import mixsync as m

def ticket(n,name):
    files=m.lanes()[n]["scope"]
    ticks=chr(96)*3
    return dict(state="open",number=n,assignees=[dict(login=name)],
                body=ticks+"mix-scope\n"+"\n".join(files)+"\n"+ticks+"\n")

def pool():
    return [ticket(n,"teacher"+str(n)) for n in m.STREAMS]

class Streams(unittest.TestCase):
    def setUp(self):
        self.base="b"*40
        self.sha="a"*40
        self.tickets=pool()
        self.prepare(19)

    def prepare(self,n):
        row=m.lanes()[n]
        self.pr=dict(number=40,user=dict(login="teacher"+str(n)),state="open",draft=False,
                     head=dict(ref=row["branch"],repo=dict(full_name=m.REPO),sha=self.sha),
                     base=dict(ref="dev",sha=self.base),changed_files=1)
        self.files=[dict(status="modified",filename=row["scope"][0])]

    def read(self,key,many=False):
        if key=="":return dict(default_branch="main",full_name=m.REPO,has_issues=True)
        if key=="branches/dev":return dict(commit=dict(sha=self.base))
        if key=="pulls/40":return self.pr
        if key.startswith("compare/"):
            sha=key.split("/")[1].split("...")[0]
            return dict(merge_base_commit=dict(sha=sha),behind_by=0)
        if key.startswith("issues?"):return self.tickets+[dict(number=40,state="open",pull_request={})]
        if key=="pulls/40/files?per_page=100":return self.files
        raise AssertionError(key)

    def review(self):
        with patch.object(m,"api",side_effect=self.read):
            m.check_pr(40,self.sha)

    def test_three_separate_reviews(self):
        for number in m.STREAMS:
            with self.subTest(number=number):
                self.prepare(number)
                self.review()

    def test_branch_switched_to_main(self):
        self.pr["base"]["ref"]="main"
        with self.assertRaises(m.Stop):self.review()

    def test_wrong_branch_name(self):
        self.pr["head"]["ref"]="dev/19-any"
        with self.assertRaises(m.Stop):self.review()

    def test_other_numbers_keep_main_and_no_automatic_release(self):
        self.assertEqual(m.target(14,"codex/14-docs","main"),"main")
        self.assertIn("dev",m.PROTECTED)
        for branch in ("dev","main"):
            with self.assertRaises(m.Stop):
                m.validate_push([f"HEAD {self.sha} refs/heads/{branch} {self.base}"],branch,"main",self.sha)

    def test_wrong_or_missing_owner(self):
        for who in ([],[dict(login="other")],[dict(login="teacher19"),dict(login="other")]):
            self.tickets[0]["assignees"]=who
            with self.assertRaises(m.Stop):self.review()

    def test_scope_expansion_by_issue_edit(self):
        self.tickets[0]["body"]=self.tickets[0]["body"].replace("mix-scope\n","mix-scope\nexamples/kickoff/app.js\n")
        with self.assertRaises(m.Stop):self.review()

    def test_shared_or_other_lane_path(self):
        for file in ("app.js","model.js","index.html","MixClassRoom.html","studio-ui.js","registrar.js"):
            self.files[0]["filename"]="examples/kickoff/"+file
            with self.assertRaises(m.Stop):self.review()

    def test_overlapping_new_lease(self):
        duplicate=dict(self.tickets[0],number=42)
        self.tickets.append(duplicate)
        with self.assertRaises(m.Stop):self.review()

    def test_reopened_claim_is_not_exempt(self):
        self.tickets.append(dict(self.tickets[0],number=16))
        with self.assertRaises(m.Stop):self.review()

    def test_teacher_is_bound_to_b_only(self):
        self.prepare(20)
        self.assertEqual(self.pr["head"]["ref"],"teacher")
        self.review()
        self.pr["base"]["ref"]="main"
        with self.assertRaises(m.Stop):self.review()
        self.pr["base"]["ref"]="dev"
        for other in ("codex/20-smart-prep","dev/20-smart-prep","dev/42-later"):
            self.pr["head"]["ref"]=other
            with self.assertRaises(m.Stop):self.review()

    def test_promotion_needs_a_separate_release_issue(self):
        self.pr["head"]["ref"]="dev"
        self.pr["base"]["ref"]="main"
        orig=self.read
        def main_api(path,many=False):
            if path=="branches/main":return dict(commit=dict(sha=self.base))
            return orig(path,many)
        self.read=main_api
        for body in ("","Refs #19","Refs #20","Refs #21","Refs #23 and #24"):
            self.pr["body"]=body
            with self.assertRaises(m.Stop):self.review()
        self.pr["body"]="Refs #23\n\nAccepted version"
        with self.assertRaises(m.Stop):self.review()
        self.tickets=[dict(self.tickets[0],number=23)]
        self.review()
        self.files[0]["filename"]="examples/kickoff/agent/prepare.cjs"
        with self.assertRaises(m.Stop):self.review()

    def test_removal_and_rename_are_checked(self):
        self.files[0].update(status="renamed",previous_filename="examples/kickoff/registrar.js")
        with self.assertRaises(m.Stop):self.review()
        self.files[0].update(status="removed")
        with self.assertRaises(m.Stop):self.review()

    def test_api_base_stale_or_product_not_ancestor(self):
        self.pr["base"]["sha"]="c"*40
        with self.assertRaises(m.Stop):self.review()
        with patch.object(m,"git",return_value="c"*40),patch.object(m,"api",side_effect=self.read):
            with self.assertRaises(m.Stop):m.lane_pool(self.tickets,19,self.base)

    def test_pending_tasks_only_read(self):
        for task in self.tickets:task["assignees"]=[]
        with self.assertRaises(m.Stop):self.review()

if __name__=="__main__":
    unittest.main()
