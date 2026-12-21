#!/usr/bin/env node
/**
 * FIX07 创作室本机预览（仅 Node 内置模块）。
 * - 仅监听 127.0.0.1（默认 8798）
 * - 仅服务 prototype/ 目录
 * - 拒绝目录逃逸与根外符号链接
 * - 端口占用时说明并退出，绝不强杀已有监听
 *
 * 用法：node prototype/tools/preview-studio.mjs [--port 8798]
 */
import http from 'node:http';
import {
  readFileSync,
  statSync,
  realpathSync,
  existsSync,
} from 'node:fs';
import {
  join,
  extname,
  resolve,
  sep,
} from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { networkInterfaces } from 'node:os';

const __filename = fileURLToPath(import.meta.url);
const PROTOTYPE_ROOT = resolve(__filename, '..', '..');
const DEFAULT_PORT = 8798;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      port: { type: 'string', default: String(DEFAULT_PORT) },
      help: { type: 'boolean', default: false },
    },
    allowPositionals: false,
    strict: true,
  });
  if (values.help) {
    console.log(`preview-studio — 仅本机预览 prototype/
  --port <n>   默认 ${DEFAULT_PORT}；占用时退出且不杀已有进程`);
    process.exit(0);
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error(`非法端口：${values.port}`);
    process.exit(1);
  }
  return { port };
}

function isLoopbackOnlyBind() {
  // 强制 127.0.0.1，不绑定 0.0.0.0
  return '127.0.0.1';
}

function safeResolveUnderRoot(urlPath) {
  const rootReal = realpathSync(PROTOTYPE_ROOT);
  let decoded;
  try {
    decoded = decodeURIComponent((urlPath || '/').split('?')[0].split('#')[0]);
  } catch {
    return { ok: false, status: 400, message: 'Bad request path' };
  }
  if (!decoded.startsWith('/')) decoded = `/${decoded}`;
  // 阻止 .. 逃逸（含未归一化片段）
  const rel = decoded.replace(/^\/+/, '');
  const segments = rel.split(/[/\\]/);
  if (segments.some((p) => p === '..')) {
    return { ok: false, status: 403, message: 'Path traversal rejected' };
  }
  const candidate = resolve(PROTOTYPE_ROOT, rel || '.');
  if (candidate !== rootReal && !candidate.startsWith(rootReal + sep)) {
    return { ok: false, status: 403, message: 'Outside prototype root' };
  }
  if (!existsSync(candidate)) {
    return { ok: false, status: 404, message: 'Not found' };
  }
  let st;
  try {
    st = statSync(candidate);
  } catch {
    return { ok: false, status: 404, message: 'Not found' };
  }
  // 目录：回落到 index.html
  let filePath = candidate;
  if (st.isDirectory()) {
    filePath = join(candidate, 'index.html');
    if (!existsSync(filePath)) {
      return { ok: false, status: 404, message: 'Directory index missing' };
    }
  }
  let realFile;
  try {
    realFile = realpathSync(filePath);
  } catch {
    return { ok: false, status: 404, message: 'Not found' };
  }
  if (realFile !== rootReal && !realFile.startsWith(rootReal + sep)) {
    return { ok: false, status: 403, message: 'Symlink escapes prototype root' };
  }
  let fileStat;
  try {
    fileStat = statSync(realFile);
  } catch {
    return { ok: false, status: 404, message: 'Not found' };
  }
  if (!fileStat.isFile()) {
    return { ok: false, status: 404, message: 'Not a file' };
  }
  return { ok: true, filePath: realFile };
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' ? body : String(body ?? '');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
    ...headers,
  });
  res.end(payload);
}

function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, 'Method Not Allowed');
      return;
    }
    const resolved = safeResolveUnderRoot(req.url || '/');
    if (!resolved.ok) {
      send(res, resolved.status, `${resolved.status} ${resolved.message}\n`);
      return;
    }
    try {
      const data = readFileSync(resolved.filePath);
      const type = MIME[extname(resolved.filePath).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'Content-Length': data.length,
      });
      if (req.method === 'HEAD') res.end();
      else res.end(data);
    } catch {
      send(res, 500, '500 Read error\n');
    }
  });
}

function main() {
  const { port } = parseCli(process.argv.slice(2));
  const host = isLoopbackOnlyBind();
  if (!existsSync(PROTOTYPE_ROOT)) {
    console.error(`prototype 根不存在：${PROTOTYPE_ROOT}`);
    process.exit(1);
  }
  const server = createServer();
  server.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      console.error(`端口 ${port} 已被占用。preview-studio 不会结束已有监听进程。`);
      console.error(`请改用 --port <其他端口>，或手动结束占用 ${port} 的进程后再试。`);
      process.exit(1);
      return;
    }
    console.error(err);
    process.exit(1);
  });
  server.listen(port, host, () => {
    const url = `http://${host}:${port}/`;
    // 纯 URL 独占一行，便于复制（非 TTY 也立即写出）
    process.stdout.write(`${url}\n`);
    console.error(`preview-studio serving ${PROTOTYPE_ROOT}`);
    console.error('仅 loopback；拒绝根外路径与符号链接；打开 /#studio 进入创作室宿主。');
    console.error('本地模拟 ≠ 真实 AI／多人后台／服务端权限。Ctrl+C 结束。');
    // 不打印非 loopback 网卡，避免误导对外可访问
    void networkInterfaces;
  });
}

main();
