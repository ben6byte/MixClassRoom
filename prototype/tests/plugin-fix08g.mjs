/**
 * DEV-PLUGIN-021 FIX08G：第八轮标准 DOM／持续输入／可达入口／保存恢复 banner。
 * 行为与源码契约；测试适配层提供标准 replaceChild／replaceWith／HTMLCollection 语义。
 * 不冒充真实浏览器、原生 IME 或 390 几何验收。
 */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '../..');
const SHELL = join(ROOT, 'prototype/plugin-host/ui/shell.js');
const CSS = join(ROOT, 'prototype/plugin-host/canvas.css');
const load = (p) => import(pathToFileURL(join(ROOT, 'prototype', p)).href);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`  ✗ ${name}`);
    console.error(`    ${e.stack || e.message}`);
  }
}

console.log('plugin-fix08g (standard DOM / composition / roster / banner / narrow)');

const shellSrc = fs.readFileSync(SHELL, 'utf8');
const cssSrc = fs.readFileSync(CSS, 'utf8');

test('FIX08g-1 产品源码使用标准 DOM 换节点，无 HTMLCollection indexOf/splice', () => {
  assert.match(shellSrc, /oldNode\.replaceWith\(newNode\)/);
  assert.match(shellSrc, /parent\.replaceChild\(newNode, oldNode\)/);
  assert.doesNotMatch(shellSrc, /parent\.children\.indexOf/);
  assert.doesNotMatch(shellSrc, /parent\.children\.splice/);
  assert.doesNotMatch(shellSrc, /newNode\.parentElement\s*=/);
});

test('FIX08g-2 教学刷新分区：不整块 innerHTML 重建提问／教师回复输入祖先', () => {
  assert.match(shellSrc, /data-guidance-threads/);
  assert.match(shellSrc, /data-guidance-revision-list/);
  assert.match(shellSrc, /data-observe-thread-list/);
  assert.match(shellSrc, /data-thread-messages/);
  assert.match(shellSrc, /compositionstart/);
  assert.match(shellSrc, /compositionend/);
  assert.match(shellSrc, /composingEditables/);
  assert.match(shellSrc, /function clearEditableIfStillSent/);
  assert.match(shellSrc, /function latestSubmission/);
});

test('FIX08g-3 顶栏班级／学生入口与窄屏抽屉可达契约', () => {
  assert.match(shellSrc, /data-lab-roster/);
  assert.match(shellSrc, /function ensureTopRoster/);
  assert.match(shellSrc, /function renderRosterPopover/);
  assert.match(cssSrc, /max-height:\s*none/);
  assert.match(cssSrc, /\.lab-ai-workspace\.is-canvas-mode \.lab-studio-drawers/);
  assert.doesNotMatch(
    cssSrc,
    /@media \(max-width:\s*390px\)[\s\S]*?\.lab-studio-drawers\s*\{\s*display:\s*none/,
  );
});

test('FIX08g-4 banner 同源节点可补恢复按钮；观察页只读不同步假「已保存」写入动作', () => {
  assert.match(shellSrc, /function ensureBannerRecoveryActions/);
  assert.match(shellSrc, /function syncPersistBannerDom/);
  assert.match(shellSrc, /观察只读/);
  assert.match(shellSrc, /非真实断网测试/);
});

// —— 标准语义有界 DOM（含 HTMLCollection 形 children、replaceChild／replaceWith）——
function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}
function simpleMatch(el, s) {
  if (!el || el.nodeType !== 1) return false;
  const tag = s.match(/^[a-zA-Z][\w-]*/)?.[0];
  if (tag && el.tagName.toLowerCase() !== tag.toLowerCase()) return false;
  for (const m of s.matchAll(/\.([\w-]+)/g)) {
    if (!el.className.split(/\s+/).includes(m[1])) return false;
  }
  for (const m of s.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)) {
    if (!el.hasAttribute(m[1])) return false;
    if (m[2] != null && el.getAttribute(m[1]) !== m[2]) return false;
  }
  return true;
}
function matches(el, sel) {
  return sel.split(',').some((part) => {
    const chunks = part.trim().split(/\s+(?![^\[]*\])/);
    if (!simpleMatch(el, chunks.pop())) return false;
    let p = el.parentElement;
    while (chunks.length) {
      const s = chunks.pop();
      while (p && !simpleMatch(p, s)) p = p.parentElement;
      if (!p) return false;
      p = p.parentElement;
    }
    return true;
  });
}
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
class Element {
  constructor(tag = 'div', doc = null) {
    this.tagName = tag.toUpperCase();
    this.nodeType = 1;
    this.ownerDocument = doc;
    this.attrs = {};
    this._kids = [];
    this._parent = null;
    this.listeners = new Map();
    this.style = {};
    this._text = '';
    this._value = '';
    this._valueDirty = false;
    this.hidden = false;
    this.disabled = false;
    this.selectionStart = 0;
    this.selectionEnd = 0;
    Object.defineProperty(this, 'parentElement', {
      get: () => this._parent,
      set() { throw new TypeError('parentElement is read-only'); },
    });
    Object.defineProperty(this, 'parentNode', {
      get: () => this._parent,
      set() { throw new TypeError('parentNode is read-only'); },
    });
    Object.defineProperty(this, 'children', {
      get: () => {
        const arr = this._kids.filter((c) => c.nodeType === 1);
        return {
          length: arr.length,
          item: (i) => arr[i] || null,
          [Symbol.iterator]: function* () { yield* arr; },
          ...Object.fromEntries(arr.map((c, i) => [i, c])),
        };
      },
    });
    this.dataset = new Proxy({}, {
      get: (_, k) => this.attrs[`data-${kebab(String(k))}`],
      set: (_, k, v) => { this.attrs[`data-${kebab(String(k))}`] = String(v); return true; },
    });
    this.classList = {
      add: (...names) => {
        this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(' ');
      },
      remove: (...names) => {
        this.className = this.className.split(/\s+/).filter((x) => !names.includes(x)).join(' ');
      },
      contains: (n) => this.className.split(/\s+/).includes(n),
      toggle: (n, force) => {
        const v = force ?? !this.classList.contains(n);
        v ? this.classList.add(n) : this.classList.remove(n);
        return v;
      },
    };
  }
  get className() { return this.attrs.class || ''; }
  set className(v) { this.attrs.class = String(v); }
  get value() {
    if (this._valueDirty) return this._value;
    if (this.tagName === 'TEXTAREA') return this.textContent;
    return this.attrs.value || this._value;
  }
  set value(v) { this._value = String(v); this._valueDirty = true; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'hidden') this.hidden = true;
  }
  getAttribute(k) { return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.hasOwn(this.attrs, k); }
  removeAttribute(k) {
    delete this.attrs[k];
    if (k === 'hidden') this.hidden = false;
  }
  get textContent() { return this._text + this._kids.map((c) => c.textContent).join(''); }
  set textContent(v) {
    for (const c of this._kids) c._parent = null;
    this._kids = [];
    this._text = String(v);
  }
  get innerHTML() { return this._kids.map((c) => c.outerHTML).join('') + this._text; }
  set innerHTML(html) {
    this.textContent = '';
    const stack = [this];
    const voids = new Set(['input', 'img', 'br', 'hr']);
    for (const token of String(html).match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g) || []) {
      if (token.startsWith('<!--')) continue;
      if (token.startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
      if (token.startsWith('<')) {
        const tag = token.match(/^<([\w-]+)/)?.[1];
        if (!tag) continue;
        const el = new Element(tag, this.ownerDocument);
        const rest = token.slice(tag.length + 1).replace(/\/?>$/, '');
        for (const m of rest.matchAll(/([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g)) {
          el.setAttribute(m[1], decode(m[2] ?? m[3] ?? m[4] ?? ''));
        }
        stack.at(-1).appendChild(el);
        if (!voids.has(tag) && !token.endsWith('/>')) stack.push(el);
      } else stack.at(-1)._text += decode(token);
    }
  }
  get outerHTML() {
    return `<${this.tagName.toLowerCase()} ${Object.entries(this.attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}>${this.textContent}</${this.tagName.toLowerCase()}>`;
  }
  get firstElementChild() { return this._kids.find((c) => c.nodeType === 1) || null; }
  get isConnected() {
    let p = this;
    while (p._parent) p = p._parent;
    return p === this.ownerDocument || p === this.ownerDocument?.body || p?.nodeType === 9;
  }
  appendChild(el) {
    if (el._parent) el._parent.removeChild(el);
    this._kids.push(el);
    el._parent = this;
    return el;
  }
  removeChild(el) {
    this._kids = this._kids.filter((c) => c !== el);
    el._parent = null;
    return el;
  }
  insertBefore(newNode, ref) {
    if (newNode._parent) newNode._parent.removeChild(newNode);
    if (!ref) return this.appendChild(newNode);
    const idx = this._kids.indexOf(ref);
    if (idx < 0) return this.appendChild(newNode);
    this._kids.splice(idx, 0, newNode);
    newNode._parent = this;
    return newNode;
  }
  replaceChild(newNode, oldNode) {
    const idx = this._kids.indexOf(oldNode);
    if (idx < 0) throw new Error('NotFoundError');
    if (newNode._parent) newNode._parent.removeChild(newNode);
    this._kids[idx] = newNode;
    newNode._parent = this;
    oldNode._parent = null;
    return oldNode;
  }
  replaceWith(newNode) {
    if (!this._parent) return;
    this._parent.replaceChild(newNode, this);
  }
  remove() { this._parent?.removeChild(this); }
  contains(el) { return this === el || this._kids.some((c) => c.contains(el)); }
  matches(sel) { return matches(this, sel); }
  closest(sel) {
    for (let p = this; p; p = p._parent) if (matches(p, sel)) return p;
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const scan = (p) => {
      for (const c of p._kids) {
        if (matches(c, sel)) out.push(c);
        scan(c);
      }
    };
    scan(this);
    return out;
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  addEventListener(t, f, o) {
    const a = this.listeners.get(t) || [];
    a.push({ f, o });
    this.listeners.set(t, a);
  }
  removeEventListener(t, f) {
    this.listeners.set(t, (this.listeners.get(t) || []).filter((x) => x.f !== f));
  }
  dispatchEvent(e) {
    e.target ??= this;
    e.currentTarget = this;
    for (const { f } of [...(this.listeners.get(e.type) || [])]) f(e);
    if (e.bubbles !== false) this._parent?.dispatchEvent(e);
    return true;
  }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; }
  getBoundingClientRect() {
    return { left: 10, top: 20, width: 800, height: 500, right: 810, bottom: 520 };
  }
  setPointerCapture() {}
  releasePointerCapture() {}
  getContext() { return null; }
  scrollIntoView() {}
}
function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    clear: () => data.clear(),
  };
}
function installDom() {
  const doc = new Element('#document');
  doc.nodeType = 9;
  doc.ownerDocument = doc;
  doc.createElement = (t) => new Element(t, doc);
  doc.createElementNS = (_ns, t) => doc.createElement(t);
  doc.body = doc.createElement('body');
  doc.head = doc.createElement('head');
  doc.activeElement = doc.body;
  doc.appendChild(doc.head);
  doc.appendChild(doc.body);
  doc.querySelector = (s) => doc.body.querySelector(s);
  doc.querySelectorAll = (s) => doc.body.querySelectorAll(s);
  const win = new Element('window', doc);
  win.matchMedia = (q) => ({ matches: String(q).includes('390') ? false : false });
  win.innerWidth = 1280;
  win.innerHeight = 800;
  globalThis.document = doc;
  globalThis.window = win;
  globalThis.CSS = { escape: (s) => s };
  globalThis.sessionStorage = memoryStorage();
  globalThis.localStorage = memoryStorage();
  globalThis.requestAnimationFrame = (fn) => {
    globalThis.__rafQueue ??= [];
    globalThis.__rafQueue.push(fn);
    return globalThis.__rafQueue.length;
  };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.location = { hash: '#studio' };
  const microtasks = [];
  globalThis.queueMicrotask = (fn) => microtasks.push(fn);
  const flushMicrotasks = (limit = 200) => {
    let n = 0;
    while (microtasks.length) {
      if (++n > limit) throw new Error('microtask limit');
      microtasks.shift()();
    }
    return n;
  };
  return { flushMicrotasks };
}
function event(el, type, props = {}) {
  const e = { type, target: el, bubbles: true, ...props };
  el.dispatchEvent(e);
  return e;
}

const [wf, eb, host, samples, ids, registry, labStore, contract, publish, draftDomain, cm, controller, cp] = await Promise.all([
  'plugin-host/ui/workflow.js', 'plugin-host/ui/editBuffers.js', 'plugin-host/hostService.js',
  'plugin-host/samples.js', 'js/data/ids.js', 'plugin-host/registry.js', 'plugin-host/labStore.js',
  'plugin-host/contract.js', 'js/domain/publish.js', 'js/domain/draft.js',
  'plugin-host/ui/canvasModel.js', 'plugin-host/ui/canvasController.js', 'plugin-host/ui/canvasPersistence.js',
].map(load));

function setup() {
  const dom = installDom();
  eb.resetEditBuffersForTests();
  const lessonId = 'fix08g-lesson';
  const sessionId = 'fix08g-session';
  const studentId = ids.IDS.USER_S01;
  const lab = host.createLabState();
  const entry = registry.getAdapter('miframe.ai-studio');
  host.registerPlugin(lab, entry.manifest);
  const draft = samples.sampleAiTemplateDraft();
  host.saveTemplateDraft(lab, draft, { courseId: ids.IDS.COURSE, lessonId });
  const prep = entry.adapter.prepareInputs(draft, { mode: 'teacher_prepared' });
  assert(prep.ok);
  prep.data.status = 'confirmed';
  const pub = host.publishTemplate(lab, {
    courseId: ids.IDS.COURSE, lessonId, templateId: draft.templateId,
    requestId: 'fix08g-pub', preparation: prep.data,
  });
  assert(pub.ok);
  const template = pub.data.template;
  const launched = host.initializeOrResume(lab, {
    courseId: ids.IDS.COURSE, lessonId, sessionId,
    templateId: template.templateId, templateVersion: template.templateVersion,
    plugin: template.plugin, actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: contract.MODES.STUDENT_PRACTICE,
    initialProject: entry.adapter.buildInitialProject(prep.data, { extension: template.extension }),
  }, { requestId: 'fix08g-launch' });
  assert(launched.ok);
  const attempt = launched.data.attempt;
  let state = {
    course: { id: ids.IDS.COURSE, classId: 'class-a' },
    workspace: { activeLessonId: lessonId },
    unit: { title: 'fix08g' },
    labHost: lab,
    draft: { status: 'saved', blocks: [], stages: [] },
    ui: {
      lab: {
        role: 'student', view: 'workspace', pluginId: 'miframe.ai-studio',
        studentId, ownerType: 'user', sessionId, attemptId: attempt.attemptId, studioSurface: 'list',
      },
    },
    policy: { materialOpenDefault: 'manual' },
    sessions: { [sessionId]: { publicationId: 'p1' } },
    publications: [{
      id: 'p1', versionLabel: 'V1',
      labExerciseSnapshot: [{
        pluginId: 'miframe.ai-studio', courseId: ids.IDS.COURSE, lessonId,
        templateId: template.templateId, templateVersion: template.templateVersion,
      }],
    }],
  };
  const patch = (fn) => {
    state = typeof fn === 'function' ? fn(state) : fn;
    localStorage.setItem(cp.STORAGE_KEY, JSON.stringify(state));
  };
  const deps = {
    ...wf, ...eb, ...ids, ...registry, ...labStore, ...contract, ...publish, ...draftDomain,
    ...cm, ...controller, ...cp, host,
    sampleChemInvalidVideoRequirement: samples.sampleChemInvalidVideoRequirement,
    getState: () => state, patchState: patch, patchStateQuiet: patch,
  };
  const src = fs.readFileSync(SHELL, 'utf8')
    .replace(/^import[\s\S]*?;\s*$/gm, '')
    .replace(/^export /gm, '');
  const api = new Function(
    ...Object.keys(deps),
    `${src}\nreturn {mountPluginHost,openPluginHost,renderPluginHost,disposeCanvasController,latestSubmission,replaceDomNode};`,
  )(...Object.values(deps));
  const app = document.createElement('div');
  document.body.appendChild(app);
  api.mountPluginHost(app);
  api.openPluginHost();
  api.renderPluginHost({ force: true });
  dom.flushMicrotasks();
  return { api, app, dom, state: () => state, attempt, ws: () => state.labHost.workspaces[attempt.workspaceId] };
}

test('FIX08g-5 HTMLCollection 形 children 下 replaceDomNode 不抛错', () => {
  const f = setup();
  const a = document.createElement('div');
  const b = document.createElement('span');
  const c = document.createElement('em');
  a.appendChild(b);
  document.body.appendChild(a);
  assert.equal(typeof a.children.indexOf, 'undefined');
  f.api.replaceDomNode(b, c);
  assert.equal(a.querySelector('em'), c);
  assert.equal(b.parentElement, null);
  f.api.disposeCanvasController();
});

test('FIX08g-6 clean→离线后同源 banner 出现保存／导出；提问 textarea 节点保持', () => {
  const f = setup();
  const banner = f.app.querySelector('[data-canvas-save-banner]');
  const qTa = f.app.querySelector('[data-student-question]');
  assert(banner && qTa);
  const offline = f.app.querySelector('[data-lab-action="offline"]');
  assert(offline);
  for (let p = offline.parentElement; p; p = p.parentElement) {
    if (p.tagName === 'DETAILS') p.setAttribute('open', '');
  }
  offline.focus();
  event(offline, 'click');
  f.dom.flushMicrotasks();
  assert.equal(f.app.querySelector('[data-canvas-save-banner]'), banner, 'banner root must stay');
  assert(banner.querySelector('[data-lab-action="save"]'), 'save/retry missing');
  assert(banner.querySelector('[data-lab-action="canvas-export-recovery"]'), 'export missing');
  assert.equal(f.app.querySelector('[data-student-question]'), qTa, 'question textarea rebuilt');
  f.api.disposeCanvasController();
});

test('FIX08g-7 观察页顶栏班级／学生入口可达；latestSubmission 取 isLatest', () => {
  const f = setup();
  const teacherBtn = f.app.querySelector('[data-lab-role="teacher"]');
  teacherBtn.focus();
  event(teacherBtn, 'click');
  f.dom.flushMicrotasks();
  const st = f.state();
  st.ui.lab.role = 'teacher';
  st.ui.lab.view = 'observe';
  f.api.renderPluginHost({ force: true });
  f.dom.flushMicrotasks();
  assert(f.app.querySelector('[data-lab-roster]'), 'roster missing');
  assert(f.app.querySelectorAll('[data-lab-student]').length > 0);
  assert(f.app.querySelector('[data-lab-session]'));
  const picked = f.api.latestSubmission([
    { submissionId: 'a', version: 1, isLatest: false },
    { submissionId: 'b', version: 2, isLatest: true },
    { submissionId: 'c', version: 3, isLatest: false },
  ]);
  assert.equal(picked.submissionId, 'b');
  const byVer = f.api.latestSubmission([
    { submissionId: 'x', version: 1 },
    { submissionId: 'y', version: 2 },
  ]);
  assert.equal(byVer.submissionId, 'y');
  f.api.disposeCanvasController();
});

test('FIX08g-8 composition 期间不把已发送清空逻辑误伤组合态节点', () => {
  const f = setup();
  const ta = f.app.querySelector('[data-student-question]');
  ta.focus();
  event(ta, 'compositionstart');
  ta.value = '组合中…';
  event(ta, 'compositionend');
  f.dom.flushMicrotasks();
  assert.equal(f.app.querySelector('[data-student-question]'), ta);
  f.api.disposeCanvasController();
});

console.log(`plugin-fix08g: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
