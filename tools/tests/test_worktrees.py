"""Integration test: two clones, a real local bare remote, simulated GitHub metadata."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
import shutil
import sys
ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools'))
from test_mixsync import task

@unittest.skipIf(os.name=='nt','Temporary POSIX hook fixture')
class TwoClones(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.t=Path(temp.name).resolve()
        self.a=self.t/'a'
        self.b=self.t/'b'
        self.remote=self.t/'central.git'
        self.a.mkdir()
        self.b.mkdir()
        self.env=dict(os.environ,GIT_CONFIG_GLOBAL=os.devnull,GIT_CONFIG_NOSYSTEM='1',
                      GIT_AUTHOR_NAME='Example',GIT_AUTHOR_EMAIL='dev@example.invalid',
                      GIT_COMMITTER_NAME='Example',GIT_COMMITTER_EMAIL='dev@example.invalid')
        # Do not inherit real GitHub credentials in this local test.
        self.env={k:v for k,v in self.env.items() if k not in ('GH_TOKEN','GITHUB_TOKEN','GH_ENTERPRISE_TOKEN','GITHUB_ENTERPRISE_TOKEN')}
        self.cmd(self.t,'git','init','--bare','-b','main',str(self.remote))
        self.cmd(self.a,'git','init','-b','main')
        (self.a/'tools').mkdir()
        (self.a/'.githooks').mkdir()
        for file in ('tools/mixsync.py','.githooks/pre-push'):shutil.copy2(ROOT/file,self.a/file)
        (self.a/'shared.txt').write_text("base")
        self.cmd(self.a,'git','add','--','shared.txt','tools/mixsync.py','.githooks/pre-push')
        self.cmd(self.a,'git','commit','-qm','base')
        self.cmd(self.a,'git','remote','add','origin',str(self.remote))
        self.cmd(self.a,'git','push','origin','main')
        self.cmd(self.t,'git','clone',str(self.remote),str(self.b))
        self.base=self.cmd(self.a,'git','rev-parse','HEAD').stdout.strip()
        cli=self.t/'gh'
        cli.write_text("""#!/usr/bin/env python3
import sys,json,os
d=json.loads(open(os.environ['MOCK_DATA']).read())
if sys.argv[2]=='user': print(d['user'])
elif sys.argv[4].endswith('/branches/main'): print(json.dumps({'commit':{'sha':d['base']}}))
elif '/issues?' in sys.argv[4]: print(json.dumps([d['tasks']]))
else: print(json.dumps({'full_name':'ben6byte/MixClassRoom','has_issues':True,'default_branch':'main'}))
""")
        cli.chmod(0o755)
        self.env.update(PATH=str(self.t)+os.pathsep+self.env['PATH'],MOCK_DATA=str(self.t/'data.json'))
        self.url='https://github.com/ben6byte/MixClassRoom.git'
        # Keep production code byte-for-byte. The shim supplies a canonical URL
        # to the hook, while git pushes only to the temporary bare repository.
        for d in (self.a,self.b):
            self.cmd(d,'git','remote','set-url','--push','origin',str(self.remote))
            self.cmd(d,'git','remote','set-url','origin',self.url)
            test_hook=d/'.git/hooks/pre-push'
            test_hook.write_text('#!/bin/sh\nexec .githooks/pre-push "$1" "' + self.url + '"\n')
            test_hook.chmod(0o755)
            self.cmd(d,'git','config','core.hooksPath',str(test_hook.parent))
        self.cmd(self.a,'git','checkout','-qb','codex/15-shared')
        self.cmd(self.b,'git','checkout','-qb','feat/16-second')
    def cmd(self,cwd,*args,ok=True):
        result=subprocess.run(args,cwd=cwd,capture_output=True,text=True,env=self.env)
        if ok:self.assertEqual(result.returncode,0,result.stderr)
        else:self.assertNotEqual(result.returncode,0)
        return result
    def live(self,user,other):
        rows=[task(15,'alice',['shared.txt']),task(16,'bob',[other])]
        Path(self.env['MOCK_DATA']).write_text(json.dumps(dict(user=user,base=self.base,tasks=rows)))
    def edit(self,folder,file,content):
        (folder/file).write_text(content)
        self.cmd(folder,'git','add','--',file)
        self.cmd(folder,'git','commit','-qm','edit')
    def test_two_contributors(self):
        self.live('alice','shared.txt')
        self.edit(self.a,'shared.txt','alice')
        conflict=self.cmd(self.a,'git','push','origin','HEAD',ok=False)
        self.assertIn('重叠',conflict.stderr)
        self.live('alice','second.txt')
        self.cmd(self.a,'git','push','origin','HEAD')
        self.live('bob','second.txt')
        self.edit(self.b,'second.txt','bob')
        self.cmd(self.b,'git','push','origin','HEAD')
        direct=self.cmd(self.b,'git','push','origin','HEAD:main',ok=False)
        self.assertIn('禁止直推',direct.stderr)
        self.edit(self.b,'shared.txt','bob-overwrite')
        wrong=self.cmd(self.b,'git','push','origin','HEAD',ok=False)
        self.assertIn('超出任务',wrong.stderr)
        self.assertEqual(self.cmd(self.remote,'git','show','main:shared.txt').stdout,'base')
        self.assertEqual(self.cmd(self.remote,'git','show','codex/15-shared:shared.txt').stdout,'alice')
        self.assertEqual(self.cmd(self.remote,'git','show','feat/16-second:shared.txt').stdout,'base')
        self.assertEqual(self.cmd(self.remote,'git','show','feat/16-second:second.txt').stdout,'bob')

if __name__=='__main__':unittest.main()
