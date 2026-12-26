const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadedScripts, loadedScriptPaths, sourcesMentioning } = require('./spa_sources');
const { fsScaleBand, fsBandLines, fsScaleForDrag } = require('../site/js/fs_subs_scale');
const BURN_GEOMETRY = require('../site/js/burn_geometry');
const LA = BURN_GEOMETRY.lineAdvance;

// The preview's resize handles (js/preview_resizers.js). The module defines
// createPreviewResizers(deps); js/preview_resizers_init.js makes the one
// instance at the top of <body> and exposes its maybeInstallResize, which
// showPreview() reaches only through `if (window.maybeInstallResize)` — so a
// page that stops making the instance loses every handle without an error.

const MODULE = 'js/preview_resizers.js';
const INSTANCE = 'js/preview_resizers_init.js';
const SITE = path.join(__dirname, '..', 'site');
const SRC = fs.readFileSync(path.join(SITE, MODULE), 'utf8');
const HTML = fs.readFileSync(path.join(SITE, 'index.html'), 'utf8');
const {
  createPreviewResizers, previewTalkKey, embeddedLetterPx, embeddedValueRange, embeddedValueForDrag,
} = require('../site/js/preview_resizers');
const { create: createI18n } = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const i18n = createI18n({ dict: I18N, plurals: PLURALS, lang: 'en', strict: true });

function fakeStyle() {
  const map = new Map();
  const priority = new Map();
  const writes = [];
  return {
    map,
    writes,
    setProperty(name, value, prio) { writes.push(name); map.set(name, String(value)); priority.set(name, prio || ''); },
    removeProperty(name) { map.delete(name); priority.delete(name); },
    getPropertyValue(name) { return map.has(name) ? map.get(name) : ''; },
    getPropertyPriority(name) { return priority.get(name) || ''; },
  };
}

function fakeListeners() {
  const byType = {};
  return {
    byType,
    addEventListener(type, fn) { (byType[type] = byType[type] || []).push(fn); },
    removeEventListener(type, fn) { byType[type] = (byType[type] || []).filter((f) => f !== fn); },
    dispatch(type, ev) { (byType[type] || []).slice().forEach((fn) => fn(ev || {})); },
    count(type) { return (byType[type] || []).length; },
  };
}

function fakeClassList() {
  const set = new Set();
  return {
    set,
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
  };
}

function fakeEl(page, props) {
  const attrs = new Map();
  const ev = fakeListeners();
  const el = Object.assign({
    id: '',
    className: '',
    title: '',
    tabIndex: -1,
    style: fakeStyle(),
    classList: fakeClassList(),
    offsetHeight: 0,
    clientWidth: 0,
    parentNode: null,
    nextSibling: null,
    children: [],
    computedFontSize: '',
    rect: { left: 0, top: 0, width: 0, height: 0 },
    captured: [],
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    hasAttribute(k) { return attrs.has(k); },
    removeAttribute(k) { attrs.delete(k); },
    addEventListener: ev.addEventListener,
    removeEventListener: ev.removeEventListener,
    dispatch: ev.dispatch,
    listenerCount: ev.count,
    setPointerCapture(id) { el.captured.push(id); },
    releasePointerCapture(id) { el.captured = el.captured.filter((c) => c !== id); },
    getBoundingClientRect() {
      const r = el.rect;
      return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.left + r.width, bottom: r.top + r.height };
    },
    insertBefore(node, ref) {
      const i = ref ? el.children.indexOf(ref) : -1;
      if (i === -1) el.children.push(node); else el.children.splice(i, 0, node);
      node.parentNode = el;
      page.attached.add(node);
      return node;
    },
  }, props);
  return el;
}

function fakePage(opts = {}) {
  const page = { attached: new Set(), timers: [], warnings: [], observers: { resize: [], mutation: [] } };
  const root = fakeEl(page, { tagName: 'HTML' });
  const body = fakeEl(page, { tagName: 'BODY' });
  const preview = opts.withPreview === false ? null : fakeEl(page, { id: 'view-preview' });
  const overlayWidth = opts.overlayWidth === undefined ? 960 : opts.overlayWidth;
  const container = fakeEl(page, {
    id: 'player-container',
    clientWidth: opts.containerWidth === undefined ? overlayWidth : opts.containerWidth,
  });
  const wrap = fakeEl(page, { className: 'video-wrap' });
  const speechMap = fakeEl(page, { id: 'preview-speech-map' });
  const overlay = fakeEl(page, {
    id: 'subtitle-overlay',
    clientWidth: overlayWidth,
    offsetHeight: opts.overlayHeight === undefined ? 100 : opts.overlayHeight,
    computedFontSize: '40px',
  });
  const fsHandle = opts.withFsHandle ? fakeEl(page, { id: 'fs-subs-resize' }) : null;
  const fresh = fakeEl(page, { id: 'freshness-bar', offsetHeight: 25 });
  const header = fakeEl(page, { className: 'header', offsetHeight: 48 });
  if (preview) {
    container.insertBefore(wrap, null);
    container.insertBefore(speechMap, null);
    if (fsHandle) container.insertBefore(fsHandle, null);
    container.insertBefore(overlay, null);
    if (opts.active !== false) preview.classList.add('active');
    if (opts.fsMode) preview.classList.add('fs-mode');
  }
  page.attached.add(fresh);
  if (preview) page.attached.add(preview);
  [wrap, speechMap, overlay, fsHandle].filter(Boolean).forEach((el) => {
    Object.defineProperty(el, 'nextSibling', {
      get() { const kids = el.parentNode ? el.parentNode.children : []; return kids[kids.indexOf(el) + 1] || null; },
    });
  });

  const docEv = fakeListeners();
  const document = {
    readyState: opts.readyState || 'complete',
    documentElement: root,
    body,
    addEventListener: docEv.addEventListener,
    createElement: (tag) => fakeEl(page, { tagName: tag.toUpperCase() }),
    getElementById: (id) => [...page.attached].find((el) => el.id === id) || null,
    querySelector: (sel) => {
      if (!preview) return null;
      if (sel === '#view-preview .video-wrap') return wrap;
      if (sel === '#view-preview .header') return header;
      return null;
    },
  };
  const winEv = fakeListeners();
  const window = {
    innerHeight: opts.innerHeight === undefined ? 800 : opts.innerHeight,
    addEventListener: winEv.addEventListener,
    removeEventListener: winEv.removeEventListener,
    setTimeout: (fn, ms) => { page.timers.push({ fn, ms }); return page.timers.length; },
    clearTimeout: (id) => { const t = page.timers[id - 1]; if (t) t.cleared = true; },
    getComputedStyle: (el) => ({
      getPropertyValue: (name) => el.style.getPropertyValue(name),
      fontSize: el.computedFontSize,
    }),
    ResizeObserver: class { constructor(cb) { this.cb = cb; page.observers.resize.push(this); } observe(el) { this.target = el; } },
    MutationObserver: class { constructor(cb) { this.cb = cb; page.observers.mutation.push(this); } observe(el, o) { this.target = el; this.options = o; } },
  };
  const storage = opts.storage === undefined ? fakeStorage() : opts.storage;
  const env = { hash: opts.hash === undefined ? '#/preview/1990-01-01_talk/main' : opts.hash };
  Object.assign(page, { root, body, preview, container, wrap, overlay, fsHandle, fresh, header, document, window, storage, env, docEv, winEv });
  page.deps = {
    document,
    window,
    storage,
    talkKey: () => previewTalkKey(env.hash),
    t: i18n.t,
    fsTalkBand: () => { page.fsTalkCalls++; return page.talkLines; },
  };
  if (opts.embeddedTalkLines) page.deps.embeddedTalkLines = opts.embeddedTalkLines;
  page.talkLines = opts.talkLines || 0;
  page.fsTalkCalls = 0;
  page.css = (name) => root.style.getPropertyValue(name);
  page.byId = (id) => document.getElementById(id);
  return page;
}

function fakeStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function throwingStorage() {
  const boom = () => { throw new Error('SecurityError'); };
  return { getItem: boom, setItem: boom, removeItem: boom };
}

const KEY = '1990-01-01_talk.main';

function buildFromFakes(page) {
  const realWarn = console.warn;
  const r = createPreviewResizers(page.deps);
  return Object.assign({}, r, {
    applySubsPx: (...args) => {
      console.warn = (...a) => page.warnings.push(a);
      try { return r.applySubsPx(...args); } finally { console.warn = realWarn; }
    },
  });
}

function installed(opts) {
  const page = fakePage(opts);
  const r = buildFromFakes(page);
  r.maybeInstallResize();
  return { page, r };
}

function runTimers(page, ms) {
  page.timers.filter((t) => t.ms === ms && !t.cleared && !t.ran).forEach((t) => { t.ran = true; t.fn(); });
}

function press(handle, clientY, extra = {}) {
  handle.dispatch('pointerdown', Object.assign({ button: 0, clientY, pointerId: 7, preventDefault() {} }, extra));
}
function key(handle, k, shiftKey = false) {
  let prevented = false;
  handle.dispatch('keydown', { key: k, shiftKey, preventDefault() { prevented = true; } });
  return prevented;
}

describe('embedded letters', () => {
  // components.css before the letters were a scale of the stored value.
  const today = (stored, w) => {
    const wf = Math.max(24, (w - 48) / 15.3);
    const h = Math.min(stored, Math.max(60, Math.min(Math.ceil(wf / 0.32) + 40, 720)));
    return Math.max(24, Math.min(Math.min(h * 0.32, (w - 48) / 15.3), 198));
  };
  it('equal today\'s 0.32 x value wherever today reached 32px (container 538..960)', () => {
    for (let w = 538; w <= 960; w += 0.5)
      for (let v = 60; v <= 720; v += 0.5)
        assert.ok(Math.abs(embeddedLetterPx(v, w) - today(v, w)) < 1e-9, `${v}@${w}`);
  });
  it('a phone narrower than today\'s reach gets 24..32px instead of 24px only', () => {
    assert.strictEqual(today(720, 390), 24);
    assert.strictEqual(embeddedLetterPx(75, 390), 24);
    assert.strictEqual(embeddedLetterPx(100, 390), 32);
    assert.strictEqual(embeddedLetterPx(720, 390), 32);
    for (let w = 0; w < 538; w++) for (let v = 60; v <= 720; v++)
      assert.ok(embeddedLetterPx(v, w) >= today(v, w));
  });
  it('an untouched block\'s 32px is value 100 at every width', () => {
    for (const w of [0, 390, 538, 960]) assert.strictEqual(embeddedLetterPx(100, w), 32);
  });
  it('the range is what moves the letters', () => {
    assert.deepStrictEqual(embeddedValueRange(960), { min: 75, max: 186.27450980392155 });
    assert.deepStrictEqual(embeddedValueRange(0), { min: 75, max: 100 });
    assert.deepStrictEqual(embeddedValueRange(1920), { min: 75, max: 382.35294117647055 });
    assert.deepStrictEqual(embeddedValueRange(4000), { min: 75, max: 480 });
  });
  it('a drag moves the value by dy over the block\'s lines', () => {
    const range = { min: 75, max: 400 };
    assert.strictEqual(embeddedValueForDrag({ startValue: 100, dy: 50, lines: 2, lineAdvance: 1.325, range }), 158.96226415094338);
    assert.strictEqual(embeddedValueForDrag({ startValue: 100, dy: -1000, lines: 2, lineAdvance: 1.325, range }), 75);
  });
});

describe('preview resizers: wiring', () => {
  it(INSTANCE + ' hands the talk band to app.js, read when called', () => {
    assert.match(instanceScript(), /fsTalkBand:\s*function\(\)\s*\{\s*return layoutFsTalkBand\(\);\s*\}/);
  });

  it('the instance hands the embedded block\'s layout to the module', () => {
    assert.match(instanceScript(), /embeddedTalkLines:\s*function\(\)\s*\{\s*return layoutEmbeddedBlock\(\);/);
  });

  it('restoring a stored size lays the block out', () => {
    const seen = [];
    let page;
    const spy = () => { seen.push(page.css('--preview-subs-scale')); return 2; };
    page = fakePage({ storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: '150' }), embeddedTalkLines: spy });
    buildFromFakes(page).maybeInstallResize();
    assert.deepStrictEqual(seen, ['1.25']);
  });

  it('index.html loads the module as a classic script', () => {
    assert.ok(loadedScripts().some((s) => s.name === MODULE), 'index.html must load ' + MODULE);
    assert.match(HTML, /<script src="js\/preview_resizers\.js"><\/script>/,
      'a defer/async tag would run it after showPreview() may already have asked for the handles');
  });

  it('the module exports the factory and touches no page global itself', () => {
    assert.strictEqual(typeof createPreviewResizers, 'function');
    assert.doesNotMatch(SRC, /(^|[^.\w])(window|document|localStorage|location)\s*\./m);
    assert.doesNotMatch(SRC, /(^|[^.\w])(setTimeout|getComputedStyle|ResizeObserver|MutationObserver)\s*\(/m);
    assert.doesNotMatch(SRC, /window\.maybeInstallResize/);
  });

  it(INSTANCE + ' is the one source that defines window.maybeInstallResize', () => {
    assert.deepStrictEqual(sourcesMentioning(/window\.maybeInstallResize\s*=(?!=)/), [INSTANCE]);
  });

  it(INSTANCE + ' makes the one instance, loaded right after the module', () => {
    assert.deepStrictEqual(sourcesMentioning(/createPreviewResizers\(\{/), [INSTANCE]);
    assert.strictEqual(instanceScript().match(/createPreviewResizers\(\{/g).length, 1);
    const order = loadedScriptPaths(HTML);
    assert.strictEqual(order[order.indexOf(MODULE) + 1], INSTANCE, 'so it runs where the IIFE did');
  });
});

function instanceScript() {
  return fs.readFileSync(path.join(SITE, INSTANCE), 'utf8');
}

function loadAtTopOfBody(readyState = 'loading') {
  const listeners = { window: [], document: [] };
  const timers = [];
  const win = {
    addEventListener: (type) => listeners.window.push(type),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    innerHeight: 800,
  };
  const doc = {
    readyState,
    addEventListener: (type) => listeners.document.push(type),
    getElementById: () => null,
    querySelector: () => null,
  };
  const storage = fakeStorage();
  const ctx = {
    window: win,
    document: doc,
    location: { hash: '#/preview/a/b' },
    setTimeout: (fn, ms) => timers.push(ms),
    console,
  };
  win.setTimeout = ctx.setTimeout;
  Object.defineProperty(win, 'localStorage', { get: () => storage });
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  vm.runInContext(instanceScript(), ctx);
  return { win, listeners, timers };
}

describe('preview resizers: what the top of <body> does', () => {
  it('exposes maybeInstallResize for showPreview()', () => {
    assert.strictEqual(typeof loadAtTopOfBody().win.maybeInstallResize, 'function');
  });

  it('waits for the parsed document before adopting the fullscreen handle', () => {
    assert.deepStrictEqual(loadAtTopOfBody().listeners.document, ['DOMContentLoaded']);
  });

  it('re-installs on navigation and window resize, and once after load as a fallback', () => {
    const { listeners, timers } = loadAtTopOfBody();
    assert.deepStrictEqual(listeners.window, ['hashchange', 'resize']);
    assert.deepStrictEqual(timers, [400]);
  });

  it('does nothing while the preview view is not in the page', () => {
    const { win } = loadAtTopOfBody();
    assert.doesNotThrow(() => win.maybeInstallResize());
  });

  it('survives a browser that refuses localStorage', () => {
    const ctx = { window: {}, document: { readyState: 'complete', getElementById: () => null, addEventListener() {} } };
    ctx.window.addEventListener = () => {};
    ctx.window.setTimeout = () => {};
    Object.defineProperty(ctx.window, 'localStorage', { get: () => { throw new Error('SecurityError'); } });
    ctx.setTimeout = () => {};
    ctx.location = { hash: '' };
    vm.createContext(ctx);
    vm.runInContext(SRC, ctx);
    assert.doesNotThrow(() => vm.runInContext(instanceScript(), ctx));
    assert.strictEqual(typeof ctx.window.maybeInstallResize, 'function');
  });
});

describe('previewTalkKey', () => {
  it('is talk.video for a preview hash', () => {
    assert.strictEqual(previewTalkKey('#/preview/1990-01-01_talk/main'), '1990-01-01_talk.main');
    assert.strictEqual(previewTalkKey('#/preview/T/V/extra'), 'T.V');
    assert.strictEqual(previewTalkKey('#/preview/T/V?x=1'), 'T.V');
  });

  it('is __default for anything else', () => {
    for (const h of ['', undefined, null, '#/', '#/review/T/V', '#/preview/T', '#/preview//V']) {
      assert.strictEqual(previewTalkKey(h), '__default', String(h));
    }
  });
});

describe('start()', () => {
  it('adopts the fullscreen handle on DOMContentLoaded while the page is still loading', () => {
    const page = fakePage({ readyState: 'loading', withFsHandle: true });
    buildFromFakes(page).start();
    assert.strictEqual(page.docEv.count('DOMContentLoaded'), 1);
    assert.strictEqual(page.fsHandle.getAttribute('role'), null);
    page.docEv.dispatch('DOMContentLoaded');
    assert.strictEqual(page.fsHandle.getAttribute('role'), 'separator');
  });

  it('adopts it at once when the document is already parsed', () => {
    const page = fakePage({ readyState: 'interactive', withFsHandle: true });
    buildFromFakes(page).start();
    assert.strictEqual(page.docEv.count('DOMContentLoaded'), 0);
    assert.strictEqual(page.fsHandle.getAttribute('role'), 'separator');
  });

  it('re-installs 50ms after a hash change or a resize, and once 400ms after start', () => {
    const page = fakePage();
    buildFromFakes(page).start();
    assert.deepStrictEqual(page.timers.map((t) => t.ms), [400]);
    assert.strictEqual(page.byId('preview-player-resize'), null);
    page.timers[0].fn();
    assert.ok(page.byId('preview-player-resize'), 'the 400ms timer installs');
    page.winEv.dispatch('hashchange');
    page.winEv.dispatch('resize');
    assert.deepStrictEqual(page.timers.map((t) => t.ms), [400, 50, 50]);
  });

  it('a hash change re-keys the layout to the new talk', () => {
    const page = fakePage();
    page.storage.setItem('sy.preview_player.B.v', '30');
    buildFromFakes(page).start();
    page.timers[0].fn();
    assert.strictEqual(page.css('--preview-player-h'), '54vh');
    page.env.hash = '#/preview/B/v';
    page.winEv.dispatch('hashchange');
    page.timers[1].fn();
    assert.strictEqual(page.css('--preview-player-h'), '30vh');
  });
});

describe('maybeInstallResize', () => {
  it('does nothing unless the preview is the active view, out of fullscreen', () => {
    for (const opts of [{ active: false }, { fsMode: true }, { withPreview: false }]) {
      const { page } = installed(opts);
      assert.strictEqual(page.byId('preview-player-resize'), null, JSON.stringify(opts));
      assert.deepStrictEqual(page.root.style.writes, [], JSON.stringify(opts));
    }
  });

  it('puts the player handle after the video with its map, and the subtitle handle after the overlay', () => {
    const { page } = installed();
    assert.deepStrictEqual(page.container.children.map((el) => el.id || el.className),
      ['video-wrap', 'preview-speech-map', 'preview-player-resize', 'subtitle-overlay', 'preview-subs-resize']);
  });

  it('builds each handle as a labelled, focusable separator', () => {
    const { page } = installed();
    for (const [id, titleKey] of [['preview-player-resize', 'preview.resize_player'], ['preview-subs-resize', 'preview.resize_subs']]) {
      const h = page.byId(id);
      assert.strictEqual(h.className, id);
      assert.strictEqual(h.tagName, 'DIV');
      assert.strictEqual(h.getAttribute('role'), 'separator');
      assert.strictEqual(h.getAttribute('aria-orientation'), 'horizontal');
      assert.strictEqual(h.getAttribute('data-i18n-title'), titleKey);
      assert.strictEqual(h.getAttribute('data-i18n-aria-label'), titleKey);
      assert.strictEqual(h.getAttribute('aria-label'), i18n.t(titleKey).plainText());
      assert.strictEqual(h.getAttribute('title'), i18n.t(titleKey).plainText());
      assert.strictEqual(h.tabIndex, 0);
    }
  });

  it('installs each handle once however often it is asked', () => {
    const { page, r } = installed();
    r.maybeInstallResize();
    r.maybeInstallResize();
    assert.strictEqual(page.container.children.filter((el) => /-resize$/.test(el.id)).length, 2);
  });

  it('without a stored layout: default player height, auto subtitle height', () => {
    const { page } = installed();
    assert.strictEqual(page.css('--preview-player-h'), '54vh');
    assert.strictEqual(page.css('--preview-subs-h'), '');
    assert.strictEqual(page.css('--preview-subs-scale'), '');
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
  });

  it('clears a subtitle scale left by another talk', () => {
    const page = fakePage();
    page.root.style.setProperty('--preview-subs-scale', '2');
    page.preview.setAttribute('data-subs-tuned', '1');
    buildFromFakes(page).maybeInstallResize();
    assert.strictEqual(page.css('--preview-subs-scale'), '');
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
  });

  it('tracks the sticky player height for the list summary to pin under', () => {
    const page = fakePage();
    page.container.offsetHeight = 640;
    const r = buildFromFakes(page);
    r.maybeInstallResize();
    assert.strictEqual(page.css('--preview-chrome-h'), '640px');
    const obs = page.observers.resize.filter((o) => o.target === page.container);
    assert.strictEqual(obs.length, 1);
    page.container.offsetHeight = 500;
    obs[0].cb();
    assert.strictEqual(page.css('--preview-chrome-h'), '500px');
    r.maybeInstallResize();
    assert.strictEqual(page.observers.resize.filter((o) => o.target === page.container).length, 1,
      'one observer per page, not one per navigation');
  });

  it('judges the pin again as the view header grows, and only while the view shows', () => {
    const page = fakePage({ innerHeight: 800 });
    page.container.offsetHeight = 660;
    buildFromFakes(page).maybeInstallResize();
    assert.strictEqual(page.preview.getAttribute('data-chrome-pin'), null);
    const obs = page.observers.resize.filter((o) => o.target === page.header);
    assert.strictEqual(obs.length, 1);
    page.header.offsetHeight = 102;
    obs[0].cb();
    assert.strictEqual(page.preview.getAttribute('data-chrome-pin'), 'off');
    page.preview.classList.remove('active');
    page.header.offsetHeight = 0;
    obs[0].cb();
    assert.strictEqual(page.preview.getAttribute('data-chrome-pin'), 'off', 'a hidden preview is not measured');
  });

  it('leaves the sticky offsets to their one meter', () => {
    const { page } = installed();
    assert.strictEqual(page.css('--freshness-h'), '');
    assert.strictEqual(page.css('--view-header-h'), '');
  });

  it('unpins the player while it leaves the list under 64px of the window', () => {
    const page = fakePage({ innerHeight: 800 });
    page.container.offsetHeight = 670;
    buildFromFakes(page).maybeInstallResize();
    assert.strictEqual(page.preview.getAttribute('data-chrome-pin'), 'off');
    page.container.offsetHeight = 660;
    page.observers.resize.find((o) => o.target === page.container).cb();
    assert.strictEqual(page.preview.getAttribute('data-chrome-pin'), null);
  });
});

describe('stored player height', () => {
  const cases = [
    ['30', '30vh'],
    ['30.5', '30.5vh'],
    ['5', '18vh'],
    ['200', '88vh'],
    ['abc', '54vh'],
    ['', '54vh'],
    ['Infinity', '54vh'],
  ];
  for (const [stored, css] of cases) {
    it(`"${stored}" -> ${css}`, () => {
      const { page } = installed({ storage: fakeStorage({ ['sy.preview_player.' + KEY]: stored }) });
      assert.strictEqual(page.css('--preview-player-h'), css);
    });
  }

  it('is read per talk and video', () => {
    const storage = fakeStorage({ 'sy.preview_player.other.main': '30' });
    const { page } = installed({ storage });
    assert.strictEqual(page.css('--preview-player-h'), '54vh');
  });

  it('outside a preview hash it is the __default slot', () => {
    const { page } = installed({ hash: '#/', storage: fakeStorage({ 'sy.preview_player.__default': '40' }) });
    assert.strictEqual(page.css('--preview-player-h'), '40vh');
  });

  it('a storage that throws falls back to the defaults', () => {
    const { page } = installed({ storage: throwingStorage() });
    assert.strictEqual(page.css('--preview-player-h'), '54vh');
    assert.strictEqual(page.css('--preview-subs-h'), '');
  });

  it('no storage at all falls back to the defaults too', () => {
    const { page } = installed({ storage: null });
    assert.strictEqual(page.css('--preview-player-h'), '54vh');
  });
});

describe('stored subtitle size', () => {
  // Overlay 960px wide: past embeddedValueRange(960).max the letters stop moving.
  const MAX960 = embeddedValueRange(960).max;
  const cases = [
    ['240', MAX960 + 'px', '2'],
    ['150', '150px', '1.25'],
    ['10', '60px', '0.5'],
    ['1000', MAX960 + 'px', '4'],
    ['abc', '120px', '1'],
    ['', '120px', '1'],
  ];
  for (const [stored, h, scale] of cases) {
    it(`"${stored}" -> height ${h}, scale ${scale}`, () => {
      const { page } = installed({ storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: stored }) });
      assert.strictEqual(page.css('--preview-subs-h'), h);
      assert.strictEqual(page.css('--preview-subs-scale'), scale);
      assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    });
  }

  it('the value limit is where the letters stop moving', () => {
    const at = (w) => installed({ overlayWidth: w, storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: '1000' }) }).page.css('--preview-subs-h');
    assert.strictEqual(at(0), '100px');
    assert.strictEqual(at(1920), '382.35294117647055px');
    assert.strictEqual(at(4000), '480px');
  });

  it('the value limit is taken at the container width the CSS letters read, not the bordered overlay', () => {
    const { page } = installed({ overlayWidth: 958, containerWidth: 960, storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: '1000' }) });
    assert.strictEqual(page.css('--preview-subs-h'), embeddedValueRange(960).max + 'px');
  });
});

describe('applySubsPx', () => {
  it('writes the height and the scale (height / 120, within 0.5..4)', () => {
    const { page, r } = installed();
    r.applySubsPx(240);
    assert.strictEqual(page.css('--preview-subs-h'), '240px');
    assert.strictEqual(page.css('--preview-subs-scale'), '2');
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    r.applySubsPx(30);
    assert.strictEqual(page.css('--preview-subs-scale'), '0.5');
    r.applySubsPx(900);
    assert.strictEqual(page.css('--preview-subs-scale'), '4');
  });

  it('reads the scale from a second value when one is given', () => {
    const { page, r } = installed();
    r.applySubsPx(200, 300);
    assert.strictEqual(page.css('--preview-subs-h'), '200px');
    assert.strictEqual(page.css('--preview-subs-scale'), '2.5');
    r.applySubsPx(200, NaN);
    assert.strictEqual(page.css('--preview-subs-scale'), String(200 / 120));
  });

  it('refuses a non-finite height and says so', () => {
    for (const bad of [NaN, Infinity, -Infinity, undefined, '120']) {
      const { page, r } = installed();
      const before = page.root.style.writes.length;
      r.applySubsPx(bad);
      assert.strictEqual(page.root.style.writes.length, before, String(bad));
      assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
      assert.deepStrictEqual(page.warnings, [['[preview] applySubsPx ignored non-finite value:', bad]]);
    }
  });

  it('skips rewriting a value that did not change', () => {
    const { page, r } = installed();
    r.applySubsPx(600);
    const n = page.root.style.writes.length;
    r.applySubsPx(600);
    assert.strictEqual(page.root.style.writes.length, n);
    r.applySubsPx(700); // same clamped scale 4: only the height is written
    assert.deepStrictEqual(page.root.style.writes.slice(n), ['--preview-subs-h']);
  });
});

describe('player handle', () => {
  it('drags in vh of the window height and stores the result on release', () => {
    const { page } = installed();
    const h = page.byId('preview-player-resize');
    press(h, 100);
    assert.ok(h.classList.contains('dragging'));
    assert.ok(page.body.classList.contains('preview-player-resize-active-body'));
    assert.deepStrictEqual(h.captured, [7]);
    page.winEv.dispatch('pointermove', { clientY: 180 });
    assert.strictEqual(page.css('--preview-player-h'), '64vh');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), null, 'not stored mid-drag');
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), '64');
    assert.ok(!h.classList.contains('dragging'));
    assert.ok(!page.body.classList.contains('preview-player-resize-active-body'));
    assert.deepStrictEqual(h.captured, []);
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) assert.strictEqual(page.winEv.count(type), 0, type);
  });

  it('starts from the live CSS height and clamps to 18..88vh', () => {
    const { page } = installed({ storage: fakeStorage({ ['sy.preview_player.' + KEY]: '80' }) });
    const h = page.byId('preview-player-resize');
    press(h, 0);
    page.winEv.dispatch('pointermove', { clientY: 400 });
    assert.strictEqual(page.css('--preview-player-h'), '88vh');
    page.winEv.dispatch('pointermove', { clientY: -2000 });
    assert.strictEqual(page.css('--preview-player-h'), '18vh');
    page.winEv.dispatch('pointercancel');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), '18');
  });

  it('starts from the rendered video height when the window width holds it below the stored one', () => {
    const page = fakePage({ innerHeight: 800 });
    page.wrap.offsetHeight = 240;
    buildFromFakes(page).maybeInstallResize();
    const h = page.byId('preview-player-resize');
    press(h, 0);
    page.winEv.dispatch('pointermove', { clientY: -80 });
    assert.strictEqual(page.css('--preview-player-h'), '20vh');
  });

  it('a press that never moved stores nothing', () => {
    const { page } = installed();
    const h = page.byId('preview-player-resize');
    press(h, 100);
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), null);
  });

  it('ignores any button but the primary one', () => {
    const { page } = installed();
    const h = page.byId('preview-player-resize');
    press(h, 100, { button: 2 });
    assert.strictEqual(page.winEv.count('pointermove'), 0);
    assert.ok(!h.classList.contains('dragging'));
  });

  it('arrow keys step 2vh (6vh with Shift) and store at once', () => {
    const { page } = installed();
    const h = page.byId('preview-player-resize');
    assert.strictEqual(key(h, 'ArrowDown'), true);
    assert.strictEqual(page.css('--preview-player-h'), '56vh');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), '56');
    key(h, 'ArrowUp', true);
    assert.strictEqual(page.css('--preview-player-h'), '50vh');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), '50');
    assert.strictEqual(key(h, 'Enter'), false);
  });

  it('a double click goes back to 54vh and stores it', () => {
    const { page } = installed({ storage: fakeStorage({ ['sy.preview_player.' + KEY]: '30' }) });
    page.byId('preview-player-resize').dispatch('dblclick');
    assert.strictEqual(page.css('--preview-player-h'), '54vh');
    assert.strictEqual(page.storage.getItem('sy.preview_player.' + KEY), '54');
  });
});

describe('subtitle handle', () => {
  const MAX960 = embeddedValueRange(960).max;
  const lines = (n) => () => n;
  const STORED = 'sy.preview_subs_h.' + KEY;

  it('an untouched block starts at 100 (32px) and is tuned by the first move', () => {
    const { page } = installed({ overlayHeight: 100, embeddedTalkLines: lines(2) });
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
    assert.strictEqual(page.css('--preview-subs-scale'), '');
    page.winEv.dispatch('pointermove', { clientY: 350 });
    assert.strictEqual(page.css('--preview-subs-h'), String(100 + 50 / (0.32 * LA * 2)) + 'px');
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.storage.getItem(STORED), String(158.96226415094338));
  });

  it('clamps to 75 and to the width-limited value', () => {
    const { page } = installed({ overlayHeight: 100, embeddedTalkLines: lines(2) });
    const h = page.byId('preview-subs-resize');
    press(h, 0);
    page.winEv.dispatch('pointermove', { clientY: 1000 });
    assert.strictEqual(page.css('--preview-subs-h'), MAX960 + 'px');
    page.winEv.dispatch('pointermove', { clientY: -1000 });
    assert.strictEqual(page.css('--preview-subs-h'), '75px');
  });

  it('a drag releases the height the gap between cues holds, so the box takes the new one at once', () => {
    const { page } = installed({ overlayHeight: 71, embeddedTalkLines: lines(3) });
    page.overlay.style.setProperty('height', '71px', 'important');
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    page.winEv.dispatch('pointermove', { clientY: 400 });
    assert.strictEqual(page.css('--preview-subs-h'), String(100 + 100 / (0.32 * LA * 3)) + 'px');
    assert.strictEqual(page.overlay.style.getPropertyValue('height'), '');
  });

  it('an arrow key releases the gap hold too', () => {
    const { page } = installed({ overlayHeight: 71 });
    page.overlay.style.setProperty('height', '71px', 'important');
    key(page.byId('preview-subs-resize'), 'ArrowDown');
    assert.strictEqual(page.overlay.style.getPropertyValue('height'), '');
  });

  it('a tuned block starts from its applied value', () => {
    const { page } = installed({ overlayHeight: 0, embeddedTalkLines: lines(2), storage: fakeStorage({ [STORED]: '150' }) });
    const h = page.byId('preview-subs-resize');
    press(h, 0);
    page.winEv.dispatch('pointermove', { clientY: 10 });
    assert.strictEqual(page.css('--preview-subs-h'), '161.79245283018867px');
  });

  it('arrow keys step 12 (32 with Shift) from the applied value', () => {
    const { page } = installed({ overlayHeight: 100 });
    const h = page.byId('preview-subs-resize');
    key(h, 'ArrowDown');
    assert.strictEqual(page.storage.getItem(STORED), '112');
    key(h, 'ArrowUp', true);
    assert.strictEqual(page.storage.getItem(STORED), '80');
  });

  it('the lines are held from the press', () => {
    let n = 2;
    const { page } = installed({ overlayHeight: 100, embeddedTalkLines: () => { const was = n; n = 5; return was; } });
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    page.winEv.dispatch('pointermove', { clientY: 350 });
    assert.strictEqual(page.css('--preview-subs-h'), String(100 + 50 / (0.32 * LA * 2)) + 'px');
  });

  it('the would-be tuned geometry is measured at the press and leaves no trace', () => {
    const seen = [];
    let page;
    ({ page } = installed({
      overlayHeight: 100,
      embeddedTalkLines: () => { seen.push([page.preview.getAttribute('data-subs-tuned'), page.css('--preview-subs-scale')]); return 2; },
    }));
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    assert.deepStrictEqual(seen, [['1', String(100 / 120)]]);
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
    assert.strictEqual(page.css('--preview-subs-scale'), '');
    page.winEv.dispatch('pointerup');
    assert.deepStrictEqual([...page.storage.map.keys()].filter((k) => k.startsWith('sy.preview_subs_h.')), []);
    assert.strictEqual(page.css('--preview-subs-h'), '');
  });

  it('a bare press keeps the height the gap between cues holds', () => {
    let page;
    ({ page } = installed({
      overlayHeight: 111,
      // The real layout ends by releasing the gap hold.
      embeddedTalkLines: () => { page.overlay.style.removeProperty('height'); return 2; },
    }));
    page.overlay.style.setProperty('height', '111px', 'important');
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.overlay.style.getPropertyValue('height'), '111px');
    assert.strictEqual(page.overlay.style.getPropertyPriority('height'), 'important');
  });

  it('every applied size change lays the block out', () => {
    let calls = 0;
    const { page } = installed({ overlayHeight: 100, embeddedTalkLines: () => { calls++; return 2; } });
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    assert.strictEqual(calls, 1);
    page.winEv.dispatch('pointermove', { clientY: 310 });
    page.winEv.dispatch('pointermove', { clientY: 320 });
    assert.strictEqual(calls, 3);
  });

  it('a resize mid-drag does not un-tune the block', () => {
    const { page, r } = installed({ overlayHeight: 100, embeddedTalkLines: lines(2) });
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    page.winEv.dispatch('pointermove', { clientY: 350 });
    const applied = page.css('--preview-subs-h');
    r.maybeInstallResize();
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    assert.strictEqual(page.css('--preview-subs-h'), applied);
    page.winEv.dispatch('pointerup');
    r.maybeInstallResize();
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    assert.strictEqual(page.css('--preview-subs-h'), applied);
  });

  it('a held grip is what keeps the restore off, not the sizing attribute', () => {
    const { page, r } = installed({ overlayHeight: 100, embeddedTalkLines: lines(2) });
    page.preview.setAttribute('data-subs-sizing', '1');
    page.storage.setItem(STORED, '90');
    r.maybeInstallResize();
    assert.strictEqual(page.css('--preview-subs-scale'), '0.75');
  });

  it('an arrow key, then another video within the hold, restores that video\'s own size', () => {
    const B = 'sy.preview_subs_h.1990-01-01_talk.other';
    const { page, r } = installed({ embeddedTalkLines: lines(2), storage: fakeStorage({ [STORED]: '150', [B]: '90' }) });
    key(page.byId('preview-subs-resize'), 'ArrowDown');
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), '1');
    page.env.hash = '#/preview/1990-01-01_talk/other';
    r.maybeInstallResize();
    assert.strictEqual(page.css('--preview-subs-scale'), '0.75');
    assert.strictEqual(page.css('--preview-subs-h'), '90px');
    runTimers(page, 1000);
    assert.strictEqual(page.css('--preview-subs-scale'), '0.75');
  });

  it('a key on a block with nothing stored before it keeps what the key stored', () => {
    const { page, r } = installed({ overlayHeight: 100, embeddedTalkLines: lines(2) });
    key(page.byId('preview-subs-resize'), 'ArrowDown');
    r.maybeInstallResize();
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    assert.strictEqual(page.css('--preview-subs-h'), '112px');
  });

  it('the press-time measure takes back the block height it wrote', () => {
    let page;
    ({ page } = installed({
      overlayHeight: 100,
      embeddedTalkLines: () => { page.preview.style.setProperty('--preview-subs-block-h', '99px'); return 2; },
    }));
    press(page.byId('preview-subs-resize'), 300);
    assert.strictEqual(page.preview.style.getPropertyValue('--preview-subs-block-h'), '');
    page.preview.style.setProperty('--preview-subs-block-h', '70px');
    page.winEv.dispatch('pointerup');
    press(page.byId('preview-subs-resize'), 300);
    assert.strictEqual(page.preview.style.getPropertyValue('--preview-subs-block-h'), '70px');
  });

  it('the embedded handle is a sizing handle', () => {
    const { page } = installed({ overlayHeight: 100, embeddedTalkLines: lines(2) });
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), '1');
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), null);
  });

  it('a stored value past the range starts the drag at the range edge and stores only on a move', () => {
    const { page } = installed({ embeddedTalkLines: lines(2), storage: fakeStorage({ [STORED]: '300' }) });
    assert.strictEqual(page.css('--preview-subs-h'), MAX960 + 'px');
    assert.strictEqual(page.css('--preview-subs-scale'), '2.5');
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    page.winEv.dispatch('pointermove', { clientY: 310 });
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.storage.getItem(STORED), '300');
    assert.strictEqual(page.css('--preview-subs-scale'), '2.5');
    press(h, 300);
    page.winEv.dispatch('pointermove', { clientY: 250 });
    page.winEv.dispatch('pointerup');
    const want = MAX960 - 50 / (0.32 * LA * 2);
    assert.strictEqual(page.storage.getItem(STORED), String(want));
    assert.strictEqual(page.css('--preview-subs-h'), want + 'px');
  });

  it('a double click forgets the subtitle layout', () => {
    const { page } = installed({ storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: '200' }) });
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
    page.byId('preview-subs-resize').dispatch('dblclick');
    assert.strictEqual(page.css('--preview-subs-h'), '');
    assert.strictEqual(page.css('--preview-subs-scale'), '');
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
    assert.strictEqual(page.storage.getItem('sy.preview_subs_h.' + KEY), null);
  });
});

function fsPage(opts = {}) {
  const page = fakePage(Object.assign({ withFsHandle: true, overlayHeight: 120 }, opts));
  page.container.rect = { left: 0, top: 0, width: 1920, height: 1080 };
  page.preview.style.setProperty('--preview-aspect', '16 / 9');
  const r = buildFromFakes(page);
  r.start();
  return { page, r };
}

describe('drag handle: sizing state', () => {
  const sizing = (page) => page.preview.getAttribute('data-subs-sizing');

  it('a press turns sizing on and the release turns it off', () => {
    const { page } = fsPage();
    press(page.fsHandle, 500);
    assert.strictEqual(sizing(page), '1');
    page.winEv.dispatch('pointerup');
    assert.strictEqual(sizing(page), null);
  });

  it('a cancelled pointer ends sizing too', () => {
    const { page } = fsPage();
    press(page.fsHandle, 500);
    page.winEv.dispatch('pointercancel');
    assert.strictEqual(sizing(page), null);
  });

  it('a lost pointer capture ends sizing and the drag', () => {
    const { page } = fsPage();
    press(page.fsHandle, 500);
    page.fsHandle.dispatch('lostpointercapture');
    assert.strictEqual(sizing(page), null);
    assert.strictEqual(page.fsHandle.classList.contains('dragging'), false);
    assert.strictEqual(page.winEv.count('pointermove'), 0);
    assert.strictEqual(page.fsHandle.listenerCount('lostpointercapture'), 0);
  });

  it('a press whose measure throws ends sizing and lets the error through', () => {
    const { page } = fsPage();
    page.deps.fsTalkBand = () => { throw new Error('measure failed'); };
    assert.throws(() => press(page.fsHandle, 500), /measure failed/);
    assert.strictEqual(sizing(page), null);
    assert.strictEqual(page.winEv.count('pointermove'), 0);
  });

  it('ArrowUp and ArrowDown hold sizing for 1000ms after the last key', () => {
    const { page } = fsPage();
    page.root.style.setProperty('--preview-subs-scale', '1');
    key(page.fsHandle, 'ArrowUp');
    assert.strictEqual(sizing(page), '1');
    const first = page.timers.filter((t) => t.ms === 1000);
    assert.strictEqual(first.length, 1);
    key(page.fsHandle, 'ArrowDown');
    assert.strictEqual(first[0].cleared, true, 'a second key restarts the hold');
    runTimers(page, 1000);
    assert.strictEqual(sizing(page), null);
  });

  it('a press cancels a pending key timer, and one that fires anyway leaves the held drag sizing', () => {
    const { page } = fsPage();
    page.root.style.setProperty('--preview-subs-scale', '1');
    key(page.fsHandle, 'ArrowUp');
    const timer = page.timers.find((t) => t.ms === 1000);
    press(page.fsHandle, 500);
    assert.strictEqual(timer.cleared, true);
    timer.fn(); // a browser that ran it already
    assert.strictEqual(sizing(page), '1');
    page.winEv.dispatch('pointerup');
    assert.strictEqual(sizing(page), null);
  });

  it('a key pressed during a drag keeps sizing past the release until its own hold ends', () => {
    const { page } = fsPage();
    page.root.style.setProperty('--preview-subs-scale', '1');
    press(page.fsHandle, 500);
    key(page.fsHandle, 'ArrowUp');
    page.winEv.dispatch('pointerup');
    assert.strictEqual(sizing(page), '1');
    runTimers(page, 1000);
    assert.strictEqual(sizing(page), null);
  });

  it('a key whose measure throws still ends sizing after the hold, and lets the error through', () => {
    const { page } = fsPage();
    page.deps.fsTalkBand = () => { throw new Error('measure failed'); };
    page.root.style.setProperty('--preview-subs-scale', '1');
    assert.throws(() => key(page.fsHandle, 'ArrowUp'), /measure failed/);
    assert.strictEqual(page.timers.filter((t) => t.ms === 1000 && !t.cleared).length, 1);
    runTimers(page, 1000);
    assert.strictEqual(sizing(page), null);
  });

  it('entering fullscreen within an embedded key\'s hold drops sizing', () => {
    const { page, r } = fsPage({ embeddedTalkLines: () => 2 });
    r.maybeInstallResize();
    key(page.byId('preview-subs-resize'), 'ArrowDown');
    assert.strictEqual(sizing(page), '1');
    page.preview.classList.add('fs-mode'); page.observers.mutation[0].cb();
    assert.strictEqual(sizing(page), null);
    assert.strictEqual(page.timers.filter((t) => t.ms === 1000 && !t.cleared && !t.ran).length, 0,
      'no hold left to end a later sizing');
  });

  it('a fullscreen key\'s hold never ends an embedded drag begun after it', () => {
    const { page, r } = fsPage({ embeddedTalkLines: () => 2 });
    const mo = page.observers.mutation[0];
    page.root.style.setProperty('--preview-subs-scale', '1');
    page.preview.classList.add('fs-mode'); mo.cb();
    key(page.fsHandle, 'ArrowUp');
    page.preview.classList.remove('fs-mode'); mo.cb();
    const h = page.byId('preview-subs-resize');
    press(h, 300);
    page.winEv.dispatch('pointermove', { clientY: 350 });
    const applied = page.css('--preview-subs-h');
    page.timers.filter((t) => t.ms === 1000 && !t.ran).forEach((t) => { t.ran = true; t.fn(); });
    assert.strictEqual(sizing(page), '1');
    r.maybeInstallResize();
    assert.strictEqual(page.css('--preview-subs-h'), applied);
    page.winEv.dispatch('pointerup');
    assert.strictEqual(sizing(page), null);
  });

  it('Tab, Space, Enter and ArrowLeft neither size nor measure', () => {
    const { page } = fsPage();
    for (const k of ['Tab', ' ', 'Enter', 'ArrowLeft']) {
      assert.strictEqual(key(page.fsHandle, k), false, k + ' is left to the browser');
    }
    assert.strictEqual(sizing(page), null);
    assert.strictEqual(page.fsTalkCalls, 0);
    assert.deepStrictEqual(page.timers.filter((t) => t.ms === 1000), []);
  });

  it('the player handle never sizes', () => {
    const { page } = installed({ overlayHeight: 100 });
    const h = page.byId('preview-player-resize');
    press(h, 300);
    assert.strictEqual(sizing(page), null);
    page.winEv.dispatch('pointerup');
    key(h, 'ArrowDown');
    assert.strictEqual(sizing(page), null);
    assert.deepStrictEqual(page.timers.filter((t) => t.ms === 1000), []);
  });
});

describe('fullscreen subtitle handle', () => {

  it('adopts the markup element as a separator whose ArrowUp grows', () => {
    const { page } = fsPage();
    const h = page.fsHandle;
    assert.strictEqual(h.className, 'fs-subs-resize');
    assert.strictEqual(h.getAttribute('role'), 'separator');
    assert.strictEqual(h.getAttribute('data-i18n-title'), 'preview.resize_subs');
    assert.strictEqual(h.getAttribute('title'), 'Drag to resize the subtitles; double-click to reset');
    assert.strictEqual(h.getAttribute('data-i18n-title'), 'preview.resize_subs');
    assert.strictEqual(h.tabIndex, 0);
  });

  it('follows the band height into --fs-band-h on its container', () => {
    const { page } = fsPage();
    const ro = page.observers.resize[0];
    assert.strictEqual(ro.target, page.overlay);
    page.overlay.offsetHeight = 140;
    ro.cb();
    assert.strictEqual(page.container.style.getPropertyValue('--fs-band-h'), '140px');
  });

  it('re-installs the embedded layout when the view leaves fullscreen', () => {
    const { page } = fsPage();
    const mo = page.observers.mutation[0];
    assert.strictEqual(mo.target, page.preview);
    assert.strictEqual(JSON.stringify(mo.options), JSON.stringify({ attributes: true, attributeFilter: ['class', 'data-fs-layout'] }));
    page.preview.classList.add('fs-mode');
    mo.cb();
    assert.strictEqual(page.byId('preview-player-resize'), null);
    page.preview.classList.remove('fs-mode');
    mo.cb();
    assert.ok(page.byId('preview-player-resize'));
  });

  it('a press that never left its spot changes and stores nothing', () => {
    const { page } = fsPage();
    const before = page.root.style.writes.length;
    press(page.fsHandle, 500);
    page.winEv.dispatch('pointermove', { clientY: 500 });
    page.winEv.dispatch('pointerup');
    assert.strictEqual(page.root.style.writes.length, before);
    assert.strictEqual(page.storage.getItem('sy.preview_subs_h.' + KEY), null);
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), null);
  });

  it('dragging up grows the scale by the burn arithmetic and stores it as px', () => {
    const { page } = fsPage();
    page.root.style.setProperty('--preview-subs-scale', '1');
    press(page.fsHandle, 500);
    page.winEv.dispatch('pointermove', { clientY: 400 });
    page.winEv.dispatch('pointerup');
    const range = fsScaleBand(1920, 1080, BURN_GEOMETRY, 0.5, 4);
    const scale = fsScaleForDrag({
      startScale: 1, dyUp: 100, videoW: 1920, videoH: 1080, range, geometry: BURN_GEOMETRY,
      lines: fsBandLines(120, 40, 1080, BURN_GEOMETRY), scaleMin: 0.5, scaleMax: 4,
    });
    assert.ok(scale > 1, 'the drag grew the font');
    assert.strictEqual(page.css('--preview-subs-h'), scale * 120 + 'px');
    assert.strictEqual(page.storage.getItem('sy.preview_subs_h.' + KEY), String(scale * 120));
    assert.strictEqual(page.preview.getAttribute('data-subs-tuned'), '1');
  });

  it('ArrowUp grows and ArrowDown shrinks', () => {
    const { page } = fsPage();
    page.root.style.setProperty('--preview-subs-scale', '1');
    key(page.fsHandle, 'ArrowUp');
    const up = parseFloat(page.storage.getItem('sy.preview_subs_h.' + KEY));
    assert.strictEqual(up, 126);
    key(page.fsHandle, 'ArrowDown', true);
    assert.strictEqual(parseFloat(page.storage.getItem('sy.preview_subs_h.' + KEY)), 126 - 18);
  });

  it('a double click forgets the subtitle layout', () => {
    const { page } = fsPage({ storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: '200' }) });
    page.fsHandle.dispatch('dblclick');
    assert.strictEqual(page.storage.getItem('sy.preview_subs_h.' + KEY), null);
  });

  it('on a share link a drag changes the size and stores nothing', () => {
    const { page } = fsPage({ hash: '#/s/0123456789' });
    page.preview.setAttribute('data-share', '1');
    page.root.style.setProperty('--preview-subs-scale', '1.5');
    press(page.fsHandle, 500);
    page.winEv.dispatch('pointermove', { clientY: 400 });
    page.winEv.dispatch('pointerup');
    assert.ok(parseFloat(page.css('--preview-subs-scale')) > 1.5);
    assert.deepStrictEqual([...page.storage.map.keys()], []);
  });

  it('on a share link a double click sets 100% and forgets nothing of this device', () => {
    const storage = fakeStorage({ 'sy.fs_below_scale': '1.2', ['sy.preview_subs_h.__default']: '200' });
    const { page } = fsPage({ hash: '#/s/0123456789', storage });
    page.preview.setAttribute('data-share', '1');
    page.preview.classList.add('fs-mode');
    page.preview.setAttribute('data-fs-layout', 'below');
    page.root.style.setProperty('--fs-below-scale', '0.8');
    page.fsHandle.dispatch('dblclick');
    assert.strictEqual(page.css('--fs-below-scale'), '1');
    assert.strictEqual(storage.getItem('sy.fs_below_scale'), '1.2');
    page.preview.removeAttribute('data-fs-layout');
    page.fsHandle.dispatch('dblclick');
    assert.strictEqual(page.css('--preview-subs-scale'), '1');
    assert.strictEqual(storage.getItem('sy.preview_subs_h.__default'), '200');
  });

  it('a press measures the talk band once, every applied move again', () => {
    const { page } = fsPage();
    page.root.style.setProperty('--preview-subs-scale', '1');
    press(page.fsHandle, 500);
    assert.strictEqual(page.fsTalkCalls, 1);
    page.winEv.dispatch('pointermove', { clientY: 490 });
    page.winEv.dispatch('pointermove', { clientY: 480 });
    assert.strictEqual(page.fsTalkCalls, 3);
  });

  it('the slope is the talk\'s tallest block, held from the press', () => {
    const { page } = fsPage({ talkLines: 3 });
    page.root.style.setProperty('--preview-subs-scale', '1');
    press(page.fsHandle, 500);
    page.talkLines = 5; // a rewrap mid-drag must not change the slope
    page.winEv.dispatch('pointermove', { clientY: 400 });
    const range = fsScaleBand(1920, 1080, BURN_GEOMETRY, 0.5, 4);
    const at = (lines) => fsScaleForDrag({ startScale: 1, dyUp: 100, videoW: 1920, videoH: 1080, range,
      geometry: BURN_GEOMETRY, lines, scaleMin: 0.5, scaleMax: 4 });
    assert.notStrictEqual(at(3), at(1));
    assert.strictEqual(page.css('--preview-subs-h'), at(3) * 120 + 'px');
  });

  it('a band on screen taller than the count keeps its own slope', () => {
    const { page } = fsPage({ talkLines: 1, overlayHeight: 116 + 3 * 1.325 * 40 });
    page.root.style.setProperty('--preview-subs-scale', '1');
    press(page.fsHandle, 500);
    page.winEv.dispatch('pointermove', { clientY: 400 });
    const range = fsScaleBand(1920, 1080, BURN_GEOMETRY, 0.5, 4);
    const want = fsScaleForDrag({ startScale: 1, dyUp: 100, videoW: 1920, videoH: 1080, range,
      geometry: BURN_GEOMETRY, lines: 3, scaleMin: 0.5, scaleMax: 4 });
    assert.strictEqual(page.css('--preview-subs-h'), want * 120 + 'px');
  });

  it('in the below layout neither the press nor a move measures the talk band', () => {
    const { page } = fsPage();
    page.preview.classList.add('fs-mode');
    page.preview.setAttribute('data-fs-layout', 'below');
    page.preview.dataset = { belowLines: '2' };
    Object.assign(page.container, { clientWidth: 1920, clientHeight: 1080 });
    press(page.fsHandle, 500);
    page.winEv.dispatch('pointermove', { clientY: 400 });
    assert.ok(page.css('--fs-below-scale'), 'the below drag applied a scale');
    assert.strictEqual(page.fsTalkCalls, 0);
  });

  it('leaving fullscreen mid-drag ends sizing', () => {
    const { page } = fsPage();
    const mo = page.observers.mutation[0];
    page.preview.classList.add('fs-mode'); mo.cb();
    press(page.fsHandle, 500);
    page.preview.classList.remove('fs-mode'); mo.cb();
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), null);
  });

  it('leaving fullscreen mid-drag restores and lays out the embedded block', () => {
    let calls = 0;
    const { page } = fsPage({
      embeddedTalkLines: () => { calls++; return 2; },
      storage: fakeStorage({ ['sy.preview_subs_h.' + KEY]: '300' }),
    });
    const mo = page.observers.mutation[0];
    page.preview.classList.add('fs-mode'); mo.cb();
    press(page.fsHandle, 500);
    page.preview.classList.remove('fs-mode'); mo.cb();
    assert.ok(calls > 0, 'the embedded block was laid out');
    assert.strictEqual(page.css('--preview-subs-h'), embeddedValueRange(960).max + 'px');
  });

  it('a fullscreen drag carried on past the exit lays the embedded block out at each move', () => {
    let calls = 0;
    const { page } = fsPage({ embeddedTalkLines: () => { calls++; return 2; } });
    const mo = page.observers.mutation[0];
    page.root.style.setProperty('--preview-subs-scale', '1');
    page.preview.classList.add('fs-mode'); mo.cb();
    press(page.fsHandle, 500);
    page.preview.classList.remove('fs-mode'); mo.cb();
    const atExit = calls;
    page.winEv.dispatch('pointermove', { clientY: 450 });
    page.winEv.dispatch('pointermove', { clientY: 400 });
    assert.strictEqual(calls, atExit + 2);
  });

  it('leaving fullscreen drops sizing before the embedded layout is re-installed', () => {
    // The embedded restore must not run under a sizing that is already over.
    const { page } = fsPage();
    const mo = page.observers.mutation[0];
    page.preview.classList.add('fs-mode'); mo.cb();
    press(page.fsHandle, 500);
    let sizingAtInstall;
    const wrapCreate = page.document.createElement;
    page.document.createElement = (tag) => {
      if (sizingAtInstall === undefined) sizingAtInstall = page.preview.getAttribute('data-subs-sizing');
      return wrapCreate(tag);
    };
    page.preview.classList.remove('fs-mode'); mo.cb();
    assert.ok(page.byId('preview-player-resize'), 'the embedded handles were installed');
    assert.strictEqual(sizingAtInstall, null);
  });

  it('switching to the below layout ends sizing', () => {
    const { page } = fsPage();
    const mo = page.observers.mutation[0];
    page.preview.classList.add('fs-mode'); mo.cb();
    press(page.fsHandle, 500);
    page.preview.setAttribute('data-fs-layout', 'below'); mo.cb();
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), null);
  });

  it('switching from the below layout to the overlay ends sizing', () => {
    const { page } = fsPage();
    const mo = page.observers.mutation[0];
    page.preview.classList.add('fs-mode');
    page.preview.setAttribute('data-fs-layout', 'below'); mo.cb();
    page.preview.setAttribute('data-subs-sizing', '1');
    page.preview.removeAttribute('data-fs-layout'); mo.cb();
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), null);
  });

  it('a class change outside fullscreen leaves an embedded sizing alone', () => {
    // An embedded handle sizes outside fullscreen; this observer must not end it.
    const { page } = fsPage();
    page.preview.setAttribute('data-subs-sizing', '1');
    page.preview.classList.add('active'); page.observers.mutation[0].cb();
    assert.strictEqual(page.preview.getAttribute('data-subs-sizing'), '1');
  });

  it('without its markup, nothing is adopted or observed', () => {
    const page = fakePage({ withFsHandle: false });
    buildFromFakes(page).start();
    assert.deepStrictEqual(page.observers, { resize: [], mutation: [] });
  });
});
