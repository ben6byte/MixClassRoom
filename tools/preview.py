#!/usr/bin/env python3
"""Show only the UI demos locally. No repository files outside the listed paths are served."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote,urlsplit
import argparse
import posixpath

ROOT=Path(__file__).resolve().parents[1]
FILES={
    '/':'docs/ui/start.html',
    '/docs/ui/lesson-043/':'docs/ui/lesson-043/index.html',
    '/docs/product/demo-v2/':'docs/product/demo-v2/index.html',
    '/docs/product/demo-v2/gallery.html':'docs/product/demo-v2/gallery.html',
    '/docs/product/demo-v2/弥帧上课-功能界面演示.pdf':'docs/product/demo-v2/弥帧上课-功能界面演示.pdf',
}
for shot in (ROOT/'docs/product/demo-v2/mobile').glob('N[0-9][0-9]-*.png'):
    rel=shot.relative_to(ROOT).as_posix()
    FILES['/'+rel]=rel
ALLOWED=('prototype/','examples/','docs/ui/lesson-043/','docs/ui/system-040/screenshots/')
TYPES={'.html','.css','.js','.png','.pdf','.svg','.woff2'}
class Preview(SimpleHTTPRequestHandler):
    def translate_path(self,path):
        url=unquote(urlsplit(path).path)
        rel=FILES.get(url,posixpath.normpath(url).lstrip('/'))
        if url.endswith('/') and url not in FILES:rel+='/index.html'
        if rel in FILES.values() or rel.startswith(ALLOWED):
            file=ROOT/rel
            if (not any(s.startswith('.') for s in file.parts[len(ROOT.parts):])
                and file.suffix in TYPES and file.is_file() and file.resolve()==file):
                return str(file)
        return str(ROOT/'__not_a_preview_target__')
    def list_directory(self,path):
        self.send_error(404)
    def end_headers(self):
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        super().end_headers()

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--port',type=int,default=8765)
    port=args.parse_args().port
    with ThreadingHTTPServer(('127.0.0.1',port),Preview) as httpd:
        print('http://127.0.0.1:'+str(httpd.server_port)+'/',flush=True)
        try:httpd.serve_forever()
        except KeyboardInterrupt:pass
