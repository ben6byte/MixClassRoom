/**
 * DEV-PLUGIN-021 FIX08J：第十一轮 SVG 根命名空间／surface 实时读／清除 QA facade。
 * 实际执行 ensureCanvasDom／renderEdges，核对 namespaceURI；不冒充浏览器绘制。
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '../..');
const VIEW = join(ROOT, 'prototype/plugin-host/ui/canvasView.js');
const CTRL = join(ROOT, 'prototype/plugin-host/ui/canvasController.js');
const SHELL = join(ROOT, 'prototype/plugin-host/ui/shell.js');

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`  ✗ ${name}`);
    console.error(`    ${e.stack || e.message}`);
  }
}

console.log('plugin-fix08j (svg ns / live surface / no QA facade)');

const viewSrc = readFileSync(VIEW, 'utf8');
const ctrlSrc = readFileSync(CTRL, 'utf8');
const shellSrc = readFileSync(SHELL, 'utf8');

await test('FIX08j-1 源码：svg 根走 createElementNS；无 Node QA facade 改 main.innerHTML', () => {
  assert.match(viewSrc, /createElementNS\(SVG_NS,\s*tag\)|createElementNS\([^,]+,\s*tag\)/);
  assert.match(viewSrc, /function createSvgEl\(/);
  assert.match(viewSrc, /createSvgEl\('svg'/);
  assert.doesNotMatch(
    viewSrc,
    /const edges = createEl\('svg'/,
  );
  assert.match(ctrlSrc, /function currentSurface\(/);
  assert.match(ctrlSrc, /opts\.getSurface/);
  assert.match(shellSrc, /getSurface:\s*\(\)\s*=>\s*preferredStudioSurface/);
  assert.doesNotMatch(shellSrc, /Node QA facade/);
  assert.doesNotMatch(shellSrc, /listTitle 仅在 main\.innerHTML/);
});

/** 有界 DOM：记录 createElement／createElementNS 的命名空间。 */
function installNsAwareDom() {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const HTML_NS = 'http://www.w3.org/1999/xhtml';
  const created = [];

  class El {
    constructor(tag, ns) {
      this.tagName = String(tag).toUpperCase();
      this.namespaceURI = ns;
      this.children = [];
      this.attributes = Object.create(null);
      this.style = {};
      this.dataset = {};
      this.className = '';
      this.textContent = '';
      this.parentElement = null;
      this.parentNode = null;
      this.nodeType = 1;
      this._listeners = [];
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
      if (k === 'class') this.className = String(v);
      if (k.startsWith('data-')) {
        const camel = k.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        this.dataset[camel] = String(v);
      }
    }
    getAttribute(k) {
      return this.attributes[k] ?? null;
    }
    hasAttribute(k) {
      return k in this.attributes;
    }
    appendChild(c) {
      c.parentElement = this;
      c.parentNode = this;
      this.children.push(c);
      return c;
    }
    removeChild(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      c.parentElement = null;
      c.parentNode = null;
      return c;
    }
    get firstChild() {
      return this.children[0] || null;
    }
    get nextSibling() {
      if (!this.parentElement) return null;
      const sibs = this.parentElement.children;
      const i = sibs.indexOf(this);
      return i >= 0 ? sibs[i + 1] || null : null;
    }
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        if (match(n, sel)) out.push(n);
        for (const c of n.children) walk(c);
      };
      walk(this);
      return out;
    }
    remove() {
      this.parentElement?.removeChild?.(this);
    }
    getBoundingClientRect() {
      // 故意：仅当 svg 根为 SVG_NS 时 path 才有非零框（模拟浏览器有效 SVG 树）
      if (this.tagName === 'PATH') {
        let p = this.parentElement;
        while (p) {
          if (p.tagName === 'SVG') {
            if (p.namespaceURI === SVG_NS) {
              return { left: 10, top: 10, width: 40, height: 20, right: 50, bottom: 30 };
            }
            return { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
          }
          p = p.parentElement;
        }
      }
      return { left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 };
    }
  }

  function match(node, sel) {
    if (sel.startsWith('[') && sel.endsWith(']')) {
      const body = sel.slice(1, -1);
      if (body.includes('=')) {
        const [k, raw] = body.split('=');
        return node.getAttribute(k) === raw.replace(/^["']|["']$/g, '');
      }
      return node.hasAttribute(body);
    }
    if (sel.startsWith('.')) {
      return String(node.className || '').split(/\s+/).includes(sel.slice(1));
    }
    return String(node.tagName || '').toLowerCase() === sel.toLowerCase();
  }

  const doc = {
    createElement(tag) {
      const el = new El(tag, HTML_NS);
      created.push({ tag, ns: HTML_NS, via: 'createElement' });
      return el;
    },
    createElementNS(ns, tag) {
      const el = new El(tag, ns);
      created.push({ tag, ns, via: 'createElementNS' });
      return el;
    },
  };
  globalThis.document = doc;
  return { created, SVG_NS, HTML_NS, El };
}

await test('FIX08j-2 实际 ensureCanvasDom：svg 根为 SVG 命名空间，且 class 走 setAttribute', async () => {
  const { created, SVG_NS, HTML_NS } = installNsAwareDom();
  const { ensureCanvasDom, SVG_NS: exportedNs } = await import(
    pathToFileURL(VIEW).href + `?t=${Date.now()}`
  );
  assert.equal(exportedNs, SVG_NS);
  const root = document.createElement('div');
  const mark = created.length;
  const shell = ensureCanvasDom(root);
  assert.ok(shell);
  const svg = shell.querySelector('[data-canvas-edges]');
  assert.ok(svg, 'missing edges svg');
  assert.equal(svg.namespaceURI, SVG_NS, 'svg root must be SVG namespace, not HTML');
  assert.notEqual(svg.namespaceURI, HTML_NS);
  const svgCreates = created.slice(mark).filter((c) => String(c.tag).toLowerCase() === 'svg');
  assert.ok(
    svgCreates.length >= 1,
    `svg createElementNS calls=${svgCreates.length} log=${JSON.stringify(created.slice(mark))}`,
  );
  assert.ok(svgCreates.every((c) => c.via === 'createElementNS' && c.ns === SVG_NS));
  // class 不得写成会碰到 SVGAnimatedString 的 HTML className 赋值路径：属性表应有 class
  assert.equal(svg.getAttribute('class'), 'miframe-canvas-edges');
});

await test('FIX08j-3 实际 renderEdges：g/path 同 SVG 命名空间，且在正确根下 getBoundingClientRect 非零', async () => {
  const { SVG_NS } = installNsAwareDom();
  const { ensureCanvasDom, renderEdges } = await import(
    pathToFileURL(VIEW).href + `?t=${Date.now() + 1}`
  );
  const root = document.createElement('div');
  const shell = ensureCanvasDom(root);
  const svg = shell.querySelector('[data-canvas-edges]');
  const spatial = {
    objects: [
      { objectId: 'a', kind: 'note', x: 0, y: 0, w: 100, h: 80 },
      { objectId: 'b', kind: 'shot', x: 200, y: 0, w: 100, h: 80 },
    ],
    edges: [
      { edgeId: 'e1', from: 'a', to: 'b', relation: 'ref', label: '参考' },
    ],
  };
  renderEdges(svg, {
    spatial,
    viewport: { x: 0, y: 0, zoom: 1 },
    selectedEdgeId: 'e1',
  });
  const layer = svg.querySelector('[data-canvas-edges-layer]');
  assert.ok(layer);
  assert.equal(layer.namespaceURI, SVG_NS);
  const path = layer.querySelector('[data-edge-id="e1"]');
  assert.ok(path);
  assert.equal(path.namespaceURI, SVG_NS);
  assert.equal(String(path.tagName).toLowerCase(), 'path');
  const box = path.getBoundingClientRect();
  assert.ok(box.width > 0 && box.height > 0, 'path bbox must be non-zero under SVG-ns root');
  const label = layer.querySelector('[data-edge-label="e1"]');
  assert.ok(label);
  assert.equal(label.namespaceURI, SVG_NS);
});

await test('FIX08j-4 currentSurface／toggle 文案：画布态显示「列表」', () => {
  assert.match(
    readFileSync(VIEW, 'utf8'),
    /surface === 'canvas' \? '列表' : '画布'/,
  );
  assert.match(ctrlSrc, /currentSurface\(\) === 'canvas' \? 'list' : 'canvas'/);
  assert.match(ctrlSrc, /surface: currentSurface\(\)/);
});

console.log(`plugin-fix08j: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
