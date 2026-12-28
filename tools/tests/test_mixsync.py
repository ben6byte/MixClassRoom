import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import mixsync as m

ticks=chr(96)*3
def block(paths,kind="mix-scope"):
    return ticks+kind+"\n"+"\n".join(paths)+"\n"+ticks+"\n"

def task(n=15,user='teacher',scope=('prototype/js/views/',),remove=()):
    return dict(number=n,state='open',body=block(scope)+block(remove,'mix-remove'),
                assignees=[{'login':user}] if user else [])

def request(n=20,branch='codex/15-views',count=1):
    return dict(number=n,head={'repo':{'full_name':m.REPO},'ref':branch,'sha':'f'*40},
        base={'ref':'main'},changed_files=count,state='open',user={'login':'teacher'})

class Scopes(unittest.TestCase):
    view="prototype/js/views/备课.js"
    def check(self,pool,changes=(),actor='teacher'):
        return m.check_reservation(pool,15,actor,changes)
    def test_one_writer(self):
        self.assertEqual(self.check([task()],[(self.view,False)]),['prototype/js/views/'])
    def test_sibling(self):
        self.check([task(),task(18,'other',['prototype/js/views-old/','prototype/styles/'])])
    def test_ancestor_or_child(self):
        for path in ('prototype/js/','prototype/js/views/','prototype/js/views/a','Prototype/JS/Views/a'):
            with self.subTest(path=path), self.assertRaises(m.Stop):
                self.check([task(),task(18,'other',[path])])
    def test_unicode_path_equivalence(self):
        self.assertTrue(m.overlap('docs/a/café.md','docs/a/cafe\u0301.md'))
    def test_same_human_other_assignment(self):
        with self.assertRaises(m.Stop):self.check([task(),task(16)])
    def test_closed_or_unassigned_others(self):
        self.check([task(),task(16,None),dict(task(17),state="closed")])
    def test_owner(self):
        for t in [task(user=None),dict(task(),assignees=[{'login':'teacher'},{'login':'other'}]),task(user='different')]:
            with self.assertRaises(m.Stop):self.check([t])
    def test_closed_or_pr_does_not_allocate(self):
        for t in [dict(task(),state='closed'),dict(task(),pull_request={})]:
            with self.assertRaises(m.Stop):self.check([t])
    def test_illegal_paths(self):
        for path in ['../secret','./scope','a//b','/etc','a/../b','*','**/*','a\\b','prototype/','.git/info','a\tb','a.?','..','./','a:b','dir/xxx|a']:
            with self.subTest(path=path),self.assertRaises(m.Stop):m.path_ok(path,True)
    def test_sensitive(self):
        for path in ['.env','x/.env.prod','a/.obsidian/foo','a/.local/data','a/专业知识库/1','凭证.pem','x/DATA.ZIP','a/secrets.json','.ssh/config','id_rsa','a/node_modules/y','x/.checks/shot.png']:
            with self.subTest(path=path),self.assertRaises(m.Stop):m.path_ok(path)
    def test_format(self):
        self.assertEqual(m.extract(block(['docs/demo.md']).replace('\n','\r\n')),['docs/demo.md'])
        for body in [block(['a'])+block(['a']),ticks+'mix-scope\na\n', 'invalid',block([])]:
            with self.assertRaises(m.Stop):self.check([dict(task(),body=body)])
    def test_not_exact(self):
        with self.assertRaises(m.Stop):self.check([task(scope=['README.md'])],[('README.md.bak',False)])
    def test_remove_and_rename(self):
        old='prototype/js/views/a.js'
        changes=m.remote_changes([dict(filename=self.view,status='renamed',previous_filename=old)])
        self.assertEqual(changes,[(old,True),(self.view,False)])
        with self.assertRaises(m.Stop):self.check([task()],changes)
        self.check([task(remove=[old])],changes)
        with self.assertRaises(m.Stop):self.check([task(remove=['README.md'])],changes)
    def test_cross_directory_move(self):
        changes=m.remote_changes([dict(filename='other.js',status='renamed',previous_filename=self.view)])
        with self.assertRaises(m.Stop):self.check([task(remove=[self.view])],changes)
    def test_branch(self):
        for name in ['main','fix/0-x','codex/15-x/sub','dev/15','dev/7-sample','master','feat/new']:
            with self.assertRaises(m.Stop):m.branch_number(name)
        self.assertEqual(m.branch_number("codex/15-views"),15)
    def test_remote(self):
        m.validate_origin('git@github.com:ben6byte/MixClassRoom.git')
        m.validate_origin('https://github.com/ben6byte/MixClassRoom.git')
        for url in ('https://example.org/ben6byte/MixClassRoom','https://github.com/other/MixClassRoom.git','https://github.com/ben6byte/MixClassRoom-copy'):
            with self.assertRaises(m.Stop):m.validate_origin(url)

class GitTests(unittest.TestCase):
    def setUp(self):
        original=Path.cwd()
        tmp=tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.addCleanup(os.chdir,original)
        os.chdir(tmp.name)
        self.g('init','-q','-b','main')
        self.g('config','user.name','Fixture')
        self.g('config','user.email','fixture@example.invalid')
        self.g('config','commit.gpgsign','false')
        self.g('config','core.hooksPath',str(Path(tmp.name)/'no-hooks'))
        Path('中文.txt').write_text('old')
        self.g('add','--','中文.txt')
        self.g('commit','-qm','base')
        self.base=self.g('rev-parse','HEAD')
        self.g('checkout','-qb','feat/7-sample')
        self.g('mv','中文.txt','改名.txt')
        self.g('commit','-qm','rename')
        self.head=self.g('rev-parse','HEAD')
    def g(self,*args):
        return subprocess.check_output(['git',*args],stderr=subprocess.PIPE).decode().strip()
    def test_renamed_and_untracked(self):
        Path('extra').write_text('n')
        self.assertEqual(set(m.git_changes(self.base)),{('改名.txt',False),('中文.txt',True),('extra',False)})
    def test_new_branch_and_forward(self):
        for old in ['0'*40,self.base]:
            m.validate_push([f'HEAD {self.head} refs/heads/feat/7-sample {old}'],'feat/7-sample','main',self.head)
    def test_stale_or_force(self):
        with self.assertRaises(m.Stop):
            m.validate_push([f'HEAD {self.base} refs/heads/feat/7-sample {self.head}'],'feat/7-sample','main',self.base)
    def test_default_delete_multi(self):
        for lines in [[f'HEAD {self.head} refs/heads/main {self.base}'],['(delete) '+'0'*40+' refs/heads/main '+self.head],['a','b'],[],['bad']]:
            with self.assertRaises(m.Stop):m.validate_push(lines,'feat/7-sample','main',self.head)

class Remote(unittest.TestCase):
    def fixture(self,behind=0,count=1,conflict=False,other_branch='feat/19-else',files=None):
        def fake(path,many=False):
            if path=='':return dict(full_name=m.REPO,default_branch='main',has_issues=True)
            if path=='branches/main':return dict(commit={'sha':'b'*40})
            if path=='pulls/20':return request(count=count)
            if path=='pulls/25':return request(n=25,branch=other_branch)
            if path.startswith('compare/'):return dict(merge_base_commit={'sha':'b'*40},behind_by=behind)
            if path.startswith('issues?'):
                records=[task(),dict(number=20,state='open',pull_request={})]
                if conflict:records.append(dict(number=25,state='open',pull_request={}))
                return records
            if path.startswith('pulls/') and '/files?' in path:
                return files or [dict(status='added',filename='prototype/js/views/x.js')]
            raise AssertionError(path)
        return patch.object(m,'api',side_effect=fake)
    def test_pr(self):
        with self.fixture():m.check_pr(20,'f'*40)
    def test_pr_overlap(self):
        with self.fixture(conflict=True),self.assertRaises(m.Stop):m.check_pr(20)
    def test_same_issue_two_prs(self):
        with self.fixture(conflict=True,other_branch='feat/15-different'),self.assertRaises(m.Stop):m.check_pr(20)
    def test_pr_changed(self):
        with self.fixture(),self.assertRaises(m.Stop):m.check_pr(20,'a'*40)
    def test_stale_base(self):
        with self.fixture(behind=1),self.assertRaises(m.Stop):m.check_pr(20)
    def test_truncated_list(self):
        with self.fixture(count=5),self.assertRaises(m.Stop):m.check_pr(20)
    def test_wrong_path(self):
        with self.fixture(files=[dict(status='added',filename='.env')]),self.assertRaises(m.Stop):m.check_pr(20)

if __name__=="__main__":
    unittest.main()
