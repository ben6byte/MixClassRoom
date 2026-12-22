#!/usr/bin/env python3
"""Validate the lesson bundle and the reference inventory with the standard library."""
import json
import re
from pathlib import Path
import struct
import subprocess
import sys
import tempfile
from urllib.parse import unquote, urlsplit

root=Path(__file__).resolve().parents[1]
lesson=root/'docs/ui/lesson-043'
archive=root/'docs/ui/system-040'
failures=[]

def check(ok,error):
    if not ok:
        failures.append(error)

def check_demo(folder):
    """Cross-check the offline story, classroom timing and printable review."""
    body=(folder/'index.html').read_text(encoding='utf-8')
    doc=(folder/'README.md').read_text(encoding='utf-8')
    with (folder/'弥帧上课-功能界面演示.pdf').open('rb') as fp:
        check(fp.read(5)==b'%PDF-','方案 02 缺少评审册')
    def payload(name):
        marker='const '+name+'='
        return json.JSONDecoder().raw_decode(body.split(marker,1)[1].lstrip())[0]
    def stamp(text):
        m,s=map(int,text.split(':'))
        check(0<=s<60,'演示秒数无效 '+text)
        return 60*m+s
    story=payload('data')
    lesson_times=payload('timing')
    check(len(story)==10 and len(lesson_times)==9,'方案 02 章节或课堂环节数量变化')
    check(len(payload('rules'))==4,'方案 02 共建条款缺失')
    for rows,unit,convert,goal in [(story,1,stamp,14*60),(lesson_times,0,int,90)]:
        at=0
        for row in rows:
            start,end=map(convert,row[unit].split('–'))
            check(start==at and start<end,'时间段不连续 '+row[unit])
            check(row[unit] in doc and row[2] in doc,'流程文档与演示不一致 '+row[unit])
            at=end
        check(at==goal,f'总时长异常 {at}/{goal}')
    for i in range(1,9):
        label=f'N{i:02}'
        check(label in body and label in doc,'演示界面缺失 '+label)
    check('@@' not in body,'方案 02 未展开的占位符')
    check(not re.search(r'<(?:img|script|iframe|link)\b[^>]+(?:src|href)\s*=',body,re.I),
          '方案 02 应可单文件离线阅读')

def main():
    all_images=[]
    total=0
    for folder,expected,md in [(lesson/'ui',70,lesson/'ui/图号索引.md'),(archive/'screenshots',82,archive/'screens.md')]:
        images=list(folder.glob('*.png'))
        check(len(images)==expected,f'{folder.name} 预期 {expected} 张，实际 {len(images)}')
        index=unquote(md.read_text(encoding='utf-8'))
        for f in images:
            all_images.append(f)
            check(f.name in index,f'未索引图片 {f.name}')
            with f.open('rb') as fp: header=fp.read(24)
            check(header[:8]==b'\x89PNG\r\n\x1a\n' and len(header)==24,f'无效图片 {f.name}')
            if folder==lesson/'ui' and len(header)==24:
                expected_size={'M':(780,1688),'P':(2560,1600),'D':(2560,1600),'S':(1920,1080),'B':(1920,1080)}.get(f.name[0])
                check(struct.unpack('>II',header[16:24])==expected_size,f'画幅错误 {f.name}')
    plan=unquote((lesson/'演示策划与分镜.md').read_text(encoding='utf-8'))
    check(len(re.findall('^画面顺序',plan,re.M))==30,'分镜组数变化')
    check(all(f.name in plan for f in (lesson/'ui').glob('*.png')),'分镜未引用所有关键界面')
    demo=root/'docs/product/demo-v2'
    check_demo(demo)
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run([sys.executable,'-I',str(demo/'pack_review.py'),str(Path(folder)/'review.zip')],check=True)
    for f in [lesson/'index.html',demo/'index.html',demo/'gallery.html',root/'prototype/index.html',*(root/f'examples/{name}/index.html' for name in ['student','lesson','graphs','graphs-legacy'])]:
        check(f.exists() and '<title>' in f.read_text(encoding='utf-8'),f'缺少入口 {f.name}')
    with (lesson/'review-043.pdf').open('rb') as fp:check(fp.read(5)==b'%PDF-','缺少评审册')
    for doc in [root/'README.md',root/'CONTRIBUTING.md',root/'AGENTS.md',root/'prototype/README.md',root/'examples/graphs/README.md',*sorted((root/'docs').rglob('*.md'))]:
        body=doc.read_text(encoding='utf-8')
        for ref in re.findall(r'\]\(([^)\n]+)\)',body):
            link=urlsplit(ref.strip('<>'))
            if link.scheme or not link.path: continue
            rel=unquote(link.path)
            target=(doc.parent/rel).resolve()
            check(target.is_relative_to(root) and target.exists(),f'{doc.relative_to(root)} 本地链接失效 {rel}')
            total+=1
    subprocess.run([sys.executable,str(lesson/'src/build.py'),'--check'],check=True)
    if failures:
        print(*failures,sep='\n',file=sys.stderr)
        return 1
    print(f'通过 · {len(all_images)} 张原有界面图 + 8 张新增手机图 · 30 组分镜 · 8 个页面入口 · 方案 02 时间与 78 张图册原图 · {total} 个本地引用')
    return 0

if __name__=='__main__':
    sys.exit(main())
