/**
 * DEV-PLUGIN-021 FIX08F：第七轮同 scope 教学面板增量刷新。
 * 行为正例：提问／本地生成／固定清单／教师回复·返修／提交回执即时进 DOM，
 * 不整页重挂；发送成功仅清对应缓冲输入节点。
 */
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '../..');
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

console.log('plugin-fix08f (same-scope teaching panel refresh)');

const shellSrc = fs.readFileSync(join(ROOT, 'prototype/plugin-host/ui/shell.js'), 'utf8');

test('FIX08f-0 source：同 scope 刷新入口与观察／回执标记存在', () => {
  assert.match(shellSrc, /function refreshStudioTeachingPanels\(/);
  assert.match(shellSrc, /function replaceDomNode\(/);
  assert.match(shellSrc, /data-guidance-threads/);
  assert.match(shellSrc, /data-observe-panel="questions"/);
  assert.match(shellSrc, /data-observe-panel="guidance"/);
  assert.match(shellSrc, /data-submission-receipt/);
  assert.match(shellSrc, /updateCanvasChromeOnly[\s\S]*refreshStudioTeachingPanels/);
  assert.doesNotMatch(shellSrc, /parent\.children\.indexOf/);
  assert.doesNotMatch(shellSrc, /parent\.children\.splice/);
});

// —— 有界 DOM 替身（非浏览器；验证产品逻辑接线）——
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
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
class Element {
  constructor(tag = 'div', doc = null) {
    this.tagName = tag.toUpperCase();
    this.nodeType = 1;
    this.ownerDocument = doc;
    this.attrs = {};
    this.children = [];
    this.parentElement = null;
    this.listeners = new Map();
    this.style = {};
    this._text = '';
    this._value = '';
    this._valueDirty = false;
    this.hidden = false;
    this.disabled = false;
    this.selectionStart = 0;
    this.selectionEnd = 0;
    this.dataset = new Proxy({}, {
      get: (_, k) => this.attrs[`data-${kebab(String(k))}`],
      set: (_, k, v) => {
        this.attrs[`data-${kebab(String(k))}`] = String(v);
        return true;
      },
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
    if (this.tagName === 'INPUT') return this.attrs.value || '';
    return this._value;
  }
  set value(v) { this._value = String(v); this._valueDirty = true; }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
    if (k === 'hidden') this.hidden = true;
    if (k === 'disabled') this.disabled = true;
  }
  getAttribute(k) { return Object.hasOwn(this.attrs, k) ? this.attrs[k] : null; }
  hasAttribute(k) { return Object.hasOwn(this.attrs, k); }
  removeAttribute(k) {
    delete this.attrs[k];
    if (k === 'hidden') this.hidden = false;
  }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  set textContent(v) {
    if (this.ownerDocument?.activeElement && this.contains(this.ownerDocument.activeElement)) {
      this.ownerDocument.activeElement = this.ownerDocument.body;
    }
    for (const c of this.children) c.parentElement = null;
    this.children = [];
    this._text = String(v);
  }
  get innerHTML() { return this.children.map((c) => c.outerHTML).join('') + this._text; }
  set innerHTML(html) {
    this.textContent = '';
    const stack = [this];
    const voids = new Set(['input', 'img', 'br', 'hr', 'meta', 'link', 'source']);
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
  appendChild(el) {
    if (el.parentElement) el.parentElement.removeChild(el);
    this.children.push(el);
    el.parentElement = this;
    return el;
  }
  removeChild(el) {
    this.children = this.children.filter((c) => c !== el);
    el.parentElement = null;
    return el;
  }
  remove() { this.parentElement?.removeChild(this); }
  contains(el) { return this === el || this.children.some((c) => c.contains(el)); }
  matches(sel) { return matches(this, sel); }
  closest(sel) {
    for (let p = this; p; p = p.parentElement) if (matches(p, sel)) return p;
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const scan = (p) => {
      for (const c of p.children) {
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
  removeEventListener() {}
  dispatchEvent(e) {
    e.target ??= this;
    e.preventDefault ??= function () { this.defaultPrevented = true; };
    e.stopPropagation ??= function () { this.stopped = true; };
    e.currentTarget = this;
    for (const { f } of [...(this.listeners.get(e.type) || [])]) f(e);
    if (e.bubbles !== false && !e.stopped) this.parentElement?.dispatchEvent(e);
    return !e.defaultPrevented;
  }
  focus() { if (this.ownerDocument) this.ownerDocument.activeElement = this; }
  setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; }
  getBoundingClientRect() {
    return this.rect || { left: 10, top: 20, width: 800, height: 500, right: 810, bottom: 520 };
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
  doc.visibilityState = 'visible';
  doc.createElement = (t) => new Element(t, doc);
  doc.createElementNS = (_, t) => doc.createElement(t);
  doc.body = doc.createElement('body');
  doc.head = doc.createElement('head');
  doc.activeElement = doc.body;
  doc.appendChild(doc.head);
  doc.appendChild(doc.body);
  doc.querySelector = (s) => doc.body.querySelector(s);
  doc.querySelectorAll = (s) => doc.body.querySelectorAll(s);
  const win = new Element('window', doc);
  win.matchMedia = () => ({ matches: false });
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
    let count = 0;
    while (microtasks.length) {
      if (++count > limit) throw new Error('microtask limit');
      microtasks.shift()();
    }
    return count;
  };
  return { doc, flushMicrotasks };
}
function event(el, type, props = {}) {
  const e = { type, target: el, bubbles: true, clientX: 100, clientY: 100, button: 0, pointerId: 1, ...props };
  el.dispatchEvent(e);
  return e;
}

const [wf, eb, host, samples, ids, registry, labStore, contract, publish, draftDomain, cm, controller, cp] = await Promise.all([
  'plugin-host/ui/workflow.js',
  'plugin-host/ui/editBuffers.js',
  'plugin-host/hostService.js',
  'plugin-host/samples.js',
  'js/data/ids.js',
  'plugin-host/registry.js',
  'plugin-host/labStore.js',
  'plugin-host/contract.js',
  'js/domain/publish.js',
  'js/domain/draft.js',
  'plugin-host/ui/canvasModel.js',
  'plugin-host/ui/canvasController.js',
  'plugin-host/ui/canvasPersistence.js',
].map(load));

function setupShell() {
  const dom = installDom();
  eb.resetEditBuffersForTests();
  const lessonId = 'fix08f-lesson';
  const sessionId = 'fix08f-session';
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
    courseId: ids.IDS.COURSE,
    lessonId,
    templateId: draft.templateId,
    requestId: 'fix08f-pub',
    preparation: prep.data,
  });
  assert(pub.ok);
  const template = pub.data.template;
  const launched = host.initializeOrResume(lab, {
    courseId: ids.IDS.COURSE,
    lessonId,
    sessionId,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    plugin: template.plugin,
    actorId: studentId,
    owner: { type: 'user', id: studentId },
    mode: contract.MODES.STUDENT_PRACTICE,
    initialProject: entry.adapter.buildInitialProject(prep.data, { extension: template.extension }),
  }, { requestId: 'fix08f-launch' });
  assert(launched.ok);
  const attempt = launched.data.attempt;
  let state = {
    course: { id: ids.IDS.COURSE, classId: 'class-a' },
    workspace: { activeLessonId: lessonId },
    unit: { title: 'fix08f' },
    labHost: lab,
    draft: { status: 'saved', blocks: [], stages: [] },
    ui: {
      lab: {
        role: 'student',
        view: 'workspace',
        pluginId: 'miframe.ai-studio',
        studentId,
        ownerType: 'user',
        sessionId,
        attemptId: attempt.attemptId,
        studioSurface: 'list',
      },
    },
    policy: { materialOpenDefault: 'manual' },
    sessions: { [sessionId]: { publicationId: 'p1' } },
    publications: [{
      id: 'p1',
      versionLabel: 'V1',
      labExerciseSnapshot: [{
        pluginId: 'miframe.ai-studio',
        courseId: ids.IDS.COURSE,
        lessonId,
        templateId: template.templateId,
        templateVersion: template.templateVersion,
      }],
    }],
  };
  const patch = (fn) => {
    state = typeof fn === 'function' ? fn(state) : fn;
    localStorage.setItem(cp.STORAGE_KEY, JSON.stringify(state));
  };
  const deps = {
    ...wf, ...eb, ...ids, ...registry, ...labStore, ...contract, ...publish, ...draftDomain,
    ...cm, ...controller, ...cp,
    host,
    sampleChemInvalidVideoRequirement: samples.sampleChemInvalidVideoRequirement,
    getState: () => state,
    patchState: patch,
    patchStateQuiet: patch,
  };
  const src = fs.readFileSync(join(ROOT, 'prototype/plugin-host/ui/shell.js'), 'utf8')
    .replace(/^import[\s\S]*?;\s*$/gm, '')
    .replace(/^export /gm, '');
  const api = new Function(
    ...Object.keys(deps),
    `${src}\nreturn {mountPluginHost,openPluginHost,renderPluginHost,handleAction,disposeCanvasController,currentController:()=>canvasController};`,
  )(...Object.values(deps));
  const app = document.createElement('div');
  document.body.appendChild(app);
  api.mountPluginHost(app);
  api.openPluginHost();
  api.renderPluginHost({ force: true });
  dom.flushMicrotasks();
  return {
    api,
    app,
    dom,
    state: () => state,
    attempt,
    template,
    studentId,
    ws: () => state.labHost.workspaces[attempt.workspaceId],
  };
}

function clickAction(f, action) {
  const button = f.app.querySelector(`[data-lab-action="${action}"]`);
  assert(button, `missing ${action}`);
  button.focus();
  event(button, 'click');
  f.dom.flushMicrotasks();
}

test('FIX08f-1 学生提问后线程立即出现且输入节点清空', () => {
  const f = setupShell();
  const ta = f.app.querySelector('[data-student-question]');
  assert(ta);
  const msg = 'FIX08F_KEEP_QA_student';
  ta.focus();
  ta.value = msg;
  event(ta, 'input');
  clickAction(f, 'student-ask');
  const qs = host.listQuestions(f.state().labHost, { attemptId: f.attempt.attemptId });
  assert.equal(qs.length, 1);
  const guidance = f.app.querySelector('[data-studio-panel="guidance"] .lab-drawer-body');
  assert(guidance.textContent.includes(msg), 'guidance DOM stale after ask');
  assert.equal(ta.value, '', 'sent question input node not cleared');
  assert.equal(eb.getQuestionDraft(), '');
  f.api.disposeCanvasController();
});

test('FIX08f-2 本地生成后成果／历史抽屉即时刷新', () => {
  const f = setupShell();
  const before = (f.ws().project.generationHistory || []).length;
  const gen = f.app.querySelector('[data-lab-generate]');
  assert(gen, 'generate control missing');
  gen.focus();
  event(gen, 'click');
  f.dom.flushMicrotasks();
  assert((f.ws().project.generationHistory || []).length > before);
  const results = f.app.querySelector('[data-studio-panel="results"] .lab-drawer-body');
  const history = f.app.querySelector('[data-studio-panel="history"] .lab-drawer-body');
  assert(results.querySelector('img') || results.textContent.includes('模拟'), 'results still empty');
  assert(history.textContent.includes('succeeded') || history.textContent.includes('模拟'), 'history still empty');
  f.api.disposeCanvasController();
});

test('FIX08f-3 固定清单后 workflow 与提交回执路径可更新', () => {
  const f = setupShell();
  const gen = f.app.querySelector('[data-lab-generate]');
  gen.focus();
  event(gen, 'click');
  f.dom.flushMicrotasks();
  clickAction(f, 'save');
  clickAction(f, 'prepare-results');
  const wfEl = f.app.querySelector('[data-lab-workflow]');
  assert(wfEl.textContent.includes('可以提交') || wfEl.textContent.includes('清单'), 'workflow stale');
  clickAction(f, 'submit');
  const receipt = f.app.querySelector('[data-submission-receipt]');
  assert(receipt, 'receipt marker missing');
  assert(
    receipt.textContent.includes('最近提交') || receipt.textContent.includes('v'),
    `receipt not refreshed: ${receipt.textContent}`,
  );
  f.api.disposeCanvasController();
});

test('FIX08f-4 教师观察回复／返修即时入面板且输入清空', () => {
  const f = setupShell();
  const ta = f.app.querySelector('[data-student-question]');
  ta.focus();
  ta.value = 'FIX08F_teacher_sees_this';
  event(ta, 'input');
  clickAction(f, 'student-ask');

  // 切教师观察同一学生
  const teacherBtn = f.app.querySelector('[data-lab-role="teacher"]');
  assert(teacherBtn);
  teacherBtn.focus();
  event(teacherBtn, 'click');
  f.dom.flushMicrotasks();
  // 打开观察：侧栏／动作可能因布局不同；直接写 lab ui 再渲染
  const st = f.state();
  st.ui.lab.role = 'teacher';
  st.ui.lab.view = 'observe';
  st.ui.lab.studentId = f.studentId;
  f.api.renderPluginHost({ force: true });
  f.dom.flushMicrotasks();

  const qPanel = f.app.querySelector('[data-observe-panel="questions"]');
  assert(qPanel, 'observe questions panel missing');
  assert(qPanel.textContent.includes('FIX08F_teacher_sees_this'));

  const replyTa = qPanel.querySelector('[data-teacher-reply]');
  assert(replyTa, 'teacher reply textarea missing');
  const threadId = replyTa.getAttribute('data-teacher-reply');
  replyTa.focus();
  replyTa.value = 'FIX08F_KEEP_REPLY';
  event(replyTa, 'input');
  const replyBtn = qPanel.querySelector(`[data-lab-reply-thread="${threadId}"]`);
  assert(replyBtn);
  replyBtn.focus();
  event(replyBtn, 'click');
  f.dom.flushMicrotasks();
  assert.equal(replyTa.value, '', 'teacher reply input not cleared');
  assert(qPanel.textContent.includes('FIX08F_KEEP_REPLY'), 'reply missing from observe DOM');

  const gPanel = f.app.querySelector('[data-observe-panel="guidance"]');
  assert(gPanel);
  const revTa = gPanel.querySelector('[data-teacher-guidance="revision"]');
  assert(revTa);
  revTa.focus();
  revTa.value = 'FIX08F_KEEP_REVISION';
  event(revTa, 'input');
  const revBtn = gPanel.querySelector('[data-lab-action="add-revision"]');
  assert(revBtn);
  revBtn.focus();
  event(revBtn, 'click');
  f.dom.flushMicrotasks();
  assert.equal(revTa.value, '', 'revision draft input not cleared');
  assert(gPanel.textContent.includes('FIX08F_KEEP_REVISION'), 'revision missing from observe DOM');
  f.api.disposeCanvasController();
});

console.log(`plugin-fix08f: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
