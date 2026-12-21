from pathlib import Path
import sys
root=Path(__file__).resolve().parent.parent
src=root/'src'
js='\n'.join((src/(f+'.js')).read_text(encoding='utf-8') for f in ('chapters','art','live','phone','desktop','board','review','frames','print'))
css=(src/'style.css').read_text(encoding='utf-8')
result=('''<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>弥帧上课 · 演示方案与界面评审</title><style>'''+css+'''</style></head><body><div id="app"></div><dialog id="modal"></dialog><script>'''+js+'''</script></body></html>''')

target=root/'index.html'
if sys.argv[1:]==['--check']:
    if target.read_bytes()!=result.encode('utf-8'):
        raise SystemExit('源文件与离线页不一致，请重新构建后提交。')
elif not sys.argv[1:]:
    target.write_bytes(result.encode('utf-8'))
else:
    raise SystemExit('Usage: python3 src/build.py [--check]')
