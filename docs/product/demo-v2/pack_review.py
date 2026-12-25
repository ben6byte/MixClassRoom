"""Build the offline review from a closed inventory. No network or Git access."""
from pathlib import Path
from zipfile import ZIP_DEFLATED,ZipFile
import argparse
from os.path import abspath
import json
from urllib.parse import unquote

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
SHOTS=ROOT/'docs/ui/lesson-043/ui'
MOBILE=HERE/'mobile'
# Only these files from outside this review directory belong in the offline kit.
DEMOS={
    '../../ui/lesson-043/index.html':'demos/controls.html',
    '../../../examples/student/index.html':'demos/student.html',
    '../../../examples/lesson/index.html':'demos/lesson.html',
}

def checked(p):
    if not p.is_file() or p.resolve()!=p:
        raise ValueError(f'缺失或不允许的文件 {p.name}')
    return p

def inventory():
    index=checked(HERE/'gallery.html').read_text(encoding='utf-8')
    _,_,source=index.partition('const chapters=')
    chapters=json.JSONDecoder().raw_decode(source)[0]
    _,_,source=source.partition(',all=')
    cards=json.JSONDecoder().raw_decode(source)[0]
    allowed={**{'../../ui/lesson-043/ui/'+p.name:p for p in SHOTS.glob('*.png')},
             **{'mobile/'+p.name:p for p in MOBILE.glob('N[0-9][0-9]-*.png')}}
    if len(chapters)!=10 or len(allowed)!=78 or len(cards)!=78:
        raise ValueError('图册应包含 10 个章节与 78 张原图')
    if {unquote(row[5]) for row in cards}!=set(allowed):
        raise ValueError('图册路径与原图不一致')
    if {row[0] for row in cards}!=set(range(1,11)) or len({row[1] for row in cards})!=78:
        raise ValueError('图册章节或图号有缺失或重复')
    for section,key,role,title,note,url in cards:
        f=checked(allowed[unquote(url)])
        with f.open('rb') as stream:
            if not f.name.startswith(key+'-') or stream.read(8)!=b'\x89PNG\r\n\x1a\n':
                raise ValueError(f'图号或图像格式异常 {key}')
    story=checked(HERE/'index.html').read_text(encoding='utf-8').partition('const data=')[2]
    if chapters!=[row[:4] for row in json.JSONDecoder().raw_decode(story)[0]]:
        raise ValueError('图册与方案 02 的标题、时长或导语不一致')
    return index,allowed

def build(output):
    index,images=inventory()
    index=index.replace('../../ui/lesson-043/ui/','ui-043/')
    files={x:checked(HERE/x) for x in ('index.html','弥帧上课-功能界面演示.pdf')}
    for name,dest in DEMOS.items():
        if name not in index:
            raise ValueError(f'图册缺少跳转 {name}')
        index=index.replace(name,dest)
        files[dest]=checked(Path(abspath(HERE/name)))
    for ref,p in images.items():
        files[ref.replace('../../ui/lesson-043/ui/','ui-043/')]=p
    readme=checked(HERE/'README.md').read_text(encoding='utf-8').replace('(gallery.html)','(开始评审.html)')
    prefix='弥帧上课-功能界面演示/'
    with ZipFile(output,'x',compression=ZIP_DEFLATED) as archive:
        archive.writestr(prefix+'开始评审.html',index)
        archive.writestr(prefix+'README.md',readme)
        for dest,p in sorted(files.items()):
            archive.write(p,prefix+dest)
    with ZipFile(output) as archive:
        if len(archive.namelist())!=85 or archive.testzip() is not None:
            raise ValueError('打包完整性验证未通过')
    print('85 个文件验证通过。解压后打开“开始评审.html”。')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description='生成方案 02 离线评审包。目标必须是新文件。')
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    if args.output.suffix.lower()!='.zip':
        parser.error('请指定新的 .zip 路径')
    build(args.output)
