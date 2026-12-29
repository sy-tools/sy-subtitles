const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { indexHtml, loadedScripts, loadedScriptPaths, sourcesMentioning } = require('./spa_sources');

// The review screen's docked player (js/sync_player.js). The module defines
// createSyncPlayer(deps); js/sync_player_init.js, loaded right after it, makes
// the one instance, the global SyncPlayer. Every caller reaches SyncPlayer from
// an event handler (hashchange, a review mode switch, a button), so a page that
// stops making the instance throws only there — into the console, never at
// boot, and no boot check sees it.

const MODULE = 'js/sync_player.js';
const SRC = fs.readFileSync(path.join(__dirname, '..', 'site', MODULE), 'utf8');
const TAG = '<script src="js/sync_player.js"></script>';
const INSTANCE = 'js/sync_player_init.js';
const APP = 'js/app.js';
const { createSyncPlayer } = require('../site/js/sync_player');
const { create: createI18n } = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const i18n = createI18n({ dict: I18N, plurals: PLURALS, lang: 'en', strict: true });

const API = ['init', 'destroy', 'toggle', 'show', 'hide', 'seek', 'invalidateHighlight',
  'isActive', 'isOpen', 'currentVideoSlug', 'currentTimeMs', 'lengthMs', '_binarySearchByMs', '_isFollowPaused'];

function fakeStyle() {
  const map = new Map();
  return {
    map,
    display: '',
    setProperty(name, value) { map.set(name, String(value)); },
    removeProperty(name) { map.delete(name); },
    getPropertyValue(name) { return map.has(name) ? map.get(name) : ''; },
  };
}

function fakeListeners() {
  const byType = {};
  return {
    byType,
    addEventListener(type, fn, opts) { (byType[type] = byType[type] || []).push({ fn, opts }); },
    removeEventListener(type, fn) { byType[type] = (byType[type] || []).filter((l) => l.fn !== fn); },
    dispatch(type, ev) {
      (byType[type] || []).slice().forEach((l) => {
        if (l.opts && l.opts.once) byType[type] = byType[type].filter((x) => x !== l);
        l.fn(ev || {});
      });
    },
    count(type) { return (byType[type] || []).length; },
    options(type) { return (byType[type] || []).map((l) => l.opts); },
  };
}

function fakeClassList(initial) {
  const set = new Set(initial || []);
  return {
    set,
    add(c) { set.add(c); },
    remove(c) { set.delete(c); },
    contains(c) { return set.has(c); },
  };
}

function matchesOne(el, sel) {
  if (sel.startsWith('.')) return el.classList.contains(sel.slice(1));
  if (sel.startsWith('[')) return el.hasAttribute(sel.slice(1, -1));
  return (el.tagName || '').toLowerCase() === sel;
}

function fakeEl(props) {
  const attrs = new Map();
  const ev = fakeListeners();
  const el = Object.assign({
    id: '',
    tagName: 'DIV',
    title: '',
    textContent: '',
    style: fakeStyle(),
    classList: fakeClassList(props && props.classes),
    dataset: {},
    children: [],
    parentNode: null,
    rect: { top: 0, height: 0 },
    captured: [],
    blurred: 0,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    hasAttribute(k) { return attrs.has(k); },
    addEventListener: ev.addEventListener,
    removeEventListener: ev.removeEventListener,
    dispatch: ev.dispatch,
    listenerCount: ev.count,
    listenerOptions: ev.options,
    appendChild(c) { el.children.push(c); c.parentNode = el; return c; },
    removeChild(c) { el.children = el.children.filter((x) => x !== c); c.parentNode = null; return c; },
    closest(sel) { for (let n = el; n; n = n.parentNode) if (n.matches && n.matches(sel)) return n; return null; },
    matches(sel) { return sel.split(',').some((s) => matchesOne(el, s.trim())); },
    contains(node) { for (let n = node; n; n = n.parentNode) if (n === el) return true; return false; },
    querySelector(sel) { return el.children.find((c) => c.matches(sel)) || null; },
    getBoundingClientRect() { return { top: el.rect.top, height: el.rect.height, bottom: el.rect.top + el.rect.height }; },
    setPointerCapture(id) { el.captured.push(id); },
    releasePointerCapture(id) { el.captured = el.captured.filter((c) => c !== id); },
    blur() { el.blurred++; },
  }, props);
  delete el.classes;
  Object.defineProperty(el, 'firstChild', { get() { return el.children[0] || null; } });
  return el;
}

function fakeStorage(entries = {}) {
  const map = new Map(Object.entries(entries));
  const writes = [];
  return {
    map,
    writes,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { writes.push(k); map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function throwingStorage() {
  const boom = () => { throw new Error('SecurityError'); };
  return { getItem: boom, setItem: boom, removeItem: boom };
}

const VIMEO = { provider: 'vimeo', id: '123', watchUrl: 'https://vimeo.com/123/abcdef' };
const YT = { provider: 'yt', id: 'abcdefghijk', watchUrl: 'https://www.youtube.com/watch?v=abcdefghijk' };
const DRIVE = { provider: 'gd', id: 'x' };
function talk(id = 'T') {
  return { id, videos: [{ slug: 'main', source: VIMEO }, { slug: 'yt', source: YT }, { slug: 'drive', source: DRIVE }] };
}

const ROWS = [
  { uk: { startMs: 1000 }, en: { startMs: 1000 } },
  { uk: { startMs: 3000 }, en: null },
  { uk: null, en: { startMs: 4000 } },
  { uk: { startMs: 6000 }, en: { startMs: 6500 } },
];

function fakePlayer(opts = {}) {
  const handlers = {};
  const p = {
    provider: opts.provider || 'vimeo',
    calls: [],
    paused: true,
    on(event, fn) { (handlers[event] = handlers[event] || []).push(fn); },
    emit(event, data) { (handlers[event] || []).slice().forEach((fn) => fn(data)); },
    setCurrentTime(s) { p.calls.push(['setCurrentTime', s]); return opts.seekRejects ? Promise.reject(new Error('seek')) : Promise.resolve(s); },
    play() { p.calls.push(['play']); return opts.playRejects ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve(); },
    pause() { p.calls.push(['pause']); return Promise.resolve(); },
    destroy() { p.calls.push(['destroy']); },
    getPaused() { return opts.getPausedRejects ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve(p.paused); },
    getAspect() { return Promise.resolve(opts.aspect === undefined ? null : opts.aspect); },
    getDuration() { return opts.durationRejects ? Promise.reject(new Error('no media')) : Promise.resolve(opts.duration || 0); },
    ready() {
      if (!opts.readyRejects) return Promise.resolve();
      const e = new Error('not ready');
      if (opts.readyRejects === 'api') e.noPlayer = true;
      return Promise.reject(e);
    },
  };
  return p;
}

// Where the fake page stands at first. A `rect` in it is the place on the screen
// from there, and moves as the page scrolls.
const SCROLLED = 100;

function fakePage(opts = {}) {
  const page = { now: 5000, timers: [], rafs: [], scrolls: [], toasts: [], warnings: [], players: [], made: [], posters: [], marked: [], changes: 0 };
  const root = fakeEl({ tagName: 'HTML', scrollHeight: 20000 });
  const body = fakeEl({ tagName: 'BODY' });
  const btn = fakeEl({ id: 'btn-sync-player', tagName: 'BUTTON' });
  btn.style.display = 'none';
  const bar = fakeEl({ id: 'sync-player-bar', rect: { top: 80, height: 200 } });
  bar.setAttribute('hidden', '');
  const mount = fakeEl({ id: 'sync-player-mount' });
  const handle = fakeEl({ id: 'sync-player-resize' });
  const grid = opts.withGrid === false ? null : fakeEl({ id: 'review-grid' });
  const cells = { uk: {}, en: {} };
  if (grid) {
    const rows = opts.rows === undefined ? ROWS : (opts.rows || []);
    rows.forEach((row, i) => {
      for (const side of ['uk', 'en']) {
        if (!row || !row[side]) continue;
        const cell = fakeEl({ classes: ['cell', side], rect: { top: 500 + i * 50, height: 40 } });
        cell.getBoundingClientRect = () => page.onScreen(cell.rect.top, cell.rect.height);
        cell.dataset.msStart = String(row[side].startMs);
        cell.label = cell.appendChild(fakeEl({ classes: ['cell-label'] }));
        cell.label.getBoundingClientRect = () => page.onScreen(cell.rect.top, 20);
        cell.text = cell.appendChild(fakeEl({ classes: ['cell-text'] }));
        grid.appendChild(cell);
        cells[side][row[side].startMs] = cell;
      }
    });
  }
  const byId = { 'btn-sync-player': btn, 'sync-player-bar': bar, 'sync-player-mount': mount, 'sync-player-resize': handle };
  if (grid) byId['review-grid'] = grid;
  if (opts.withButton === false) delete byId['btn-sync-player'];

  const allCells = () => (grid ? grid.children : []);
  const docEv = fakeListeners();
  const document = {
    documentElement: root,
    body,
    hidden: false,
    activeElement: body,
    addEventListener: docEv.addEventListener,
    removeEventListener: docEv.removeEventListener,
    getElementById: (id) => byId[id] || null,
    createElement: (tag) => fakeEl({ tagName: tag.toUpperCase() }),
    querySelector: (sel) => document.querySelectorAll(sel)[0] || null,
    querySelectorAll: (sel) => {
      const m = /^#review-grid \.cell\.(uk|en)(?:\.(current)|\[data-ms-start="([^"]*)"\])$/.exec(sel);
      if (!m) throw new Error('unexpected selector ' + sel);
      return allCells().filter((c) => c.classList.contains(m[1])
        && (m[2] ? c.classList.contains('current') : c.dataset.msStart === m[3]));
    },
  };
  const winEv = fakeListeners();
  let timerId = 0;
  const window = {
    innerWidth: opts.innerWidth === undefined ? 1280 : opts.innerWidth,
    innerHeight: opts.innerHeight === undefined ? 800 : opts.innerHeight,
    scrollY: SCROLLED,
    performance: { now: () => ++page.now },
    addEventListener: winEv.addEventListener,
    removeEventListener: winEv.removeEventListener,
    setTimeout: (fn, ms) => { const t = { id: ++timerId, fn, ms, cleared: false }; page.timers.push(t); return t.id; },
    clearTimeout: (id) => { const t = page.timers.find((x) => x.id === id); if (t) t.cleared = true; },
    requestAnimationFrame: (fn) => { page.rafs.push(fn); return page.rafs.length; },
    scrollTo: (...args) => {
      if (opts.scrollToRefusesOptions && typeof args[0] === 'object') throw new TypeError('no options');
      page.scrolls.push(args);
    },
    getSelection: () => ({ toString: () => env.selected }),
  };
  const storage = opts.storage === undefined ? fakeStorage() : opts.storage;
  const env = {
    talk: opts.talk === undefined ? talk() : opts.talk,
    rows: opts.rows === undefined ? ROWS : opts.rows,
    manifestTalks: opts.manifestTalks === undefined ? null : opts.manifestTalks,
    // The words the voice is at: the translation's, and the original's.
    said: [],
    saidEn: [],
    wordMs: null,
    selected: '',
  };
  Object.assign(page, { root, body, btn, bar, mount, handle, grid, cells, document, window, storage, env, docEv, winEv });
  page.deps = {
    document,
    window,
    storage,
    reviewTalk: () => env.talk,
    alignedRows: () => env.rows,
    manifestTalks: () => env.manifestTalks,
    markSpoken: (ms) => { page.marked.push(ms); return { uk: ms === null ? [] : [].concat(env.said), en: ms === null ? [] : [].concat(env.saidEn) }; },
    wordStartMs: () => env.wordMs,
    changed: () => { page.changes++; },
    t: i18n.t,
    // What a toast says is its message: the key is what the test names.
    showToast: (msg) => page.toasts.push(msg.key),
    createVideoPlayer: (iframe, source) => {
      page.made.push({ iframe, source });
      if (opts.createThrows) throw new Error('Vimeo SDK unavailable');
      const p = fakePlayer(Object.assign({ provider: source.provider }, opts.player));
      page.players.push(p);
      return p;
    },
    attachPoster: (container, player, source, env2) => { page.posters.push({ container, player, source, env: env2 }); return null; },
  };
  page.onScreen = (top, height) => {
    const at = top + SCROLLED - window.scrollY;
    return { top: at, height, bottom: at + height };
  };
  // Like a browser's, it stops at the page's ends, and tells of no scroll that
  // moved nothing.
  page.scrollTo = (y) => {
    const end = Math.max(0, Math.min(y, root.scrollHeight - window.innerHeight));
    if (end === window.scrollY) return;
    window.scrollY = end;
    winEv.dispatch('scroll');
    winEv.dispatch('scrollend');
  };
  // As many frames as anybody asks for, with the page standing still.
  page.rest = () => { for (let n = 0; n < 60 && page.rafs.length; n++) page.runRafs(); };
  // The last scroll the module asked for gets where it was sent.
  page.arrive = () => {
    const [to, y] = page.scrolls[page.scrolls.length - 1];
    page.scrollTo(typeof to === 'object' ? to.top : y);
  };
  page.css = (name) => root.style.getPropertyValue(name);
  page.saved = (talkId = 'T', slug = 'main') => {
    const raw = storage && storage.getItem ? storage.getItem('sy.sync_player.' + talkId + '.' + slug) : null;
    return raw ? JSON.parse(raw) : null;
  };
  page.pending = (ms) => page.timers.filter((t) => !t.cleared && !t.ran && (ms === undefined || t.ms === ms));
  page.runTimers = (ms) => { page.pending(ms).forEach((t) => { t.ran = true; t.fn(); }); };
  page.runRafs = () => { const fns = page.rafs.splice(0); fns.forEach((fn) => fn()); };
  page.player = () => page.players[page.players.length - 1];
  return page;
}

function build(page) {
  return createSyncPlayer(page.deps);
}

function withWarnings(page, fn) {
  const realWarn = console.warn;
  console.warn = (...a) => page.warnings.push(a);
  let result;
  try { result = fn(); } catch (e) { console.warn = realWarn; throw e; }
  if (result && typeof result.then === 'function') {
    return result.finally(() => { console.warn = realWarn; });
  }
  console.warn = realWarn;
  return result;
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

function started(opts, talkId = 'T', slug = 'main', startMs) {
  const page = fakePage(opts);
  const sp = build(page);
  withWarnings(page, () => sp.init(talkId, slug, startMs));
  return { page, sp };
}

function opened(opts, slug = 'main') {
  const { page, sp } = started(opts, 'T', slug);
  withWarnings(page, () => sp.show());
  page.runRafs();
  page.runRafs();
  return { page, sp };
}

function keydown(target, key, extra = {}) {
  let prevented = false;
  target.dispatch('keydown', Object.assign({ key, target, preventDefault() { prevented = true; } }, extra));
  return prevented;
}

function timeupdate(page, seconds) {
  page.player().emit('timeupdate', { seconds });
}

// Words in the page, as a Range of them answers.
function words(page, top, height = 20, cell = page.cells.uk[1000]) {
  return { startContainer: cell.text, getBoundingClientRect: () => page.onScreen(top, height) };
}

function currentCell(page, side) {
  return page.grid.children.find((c) => c.classList.contains(side) && c.classList.contains('current')) || null;
}

function press(page, clientY, extra = {}) {
  let prevented = false;
  page.handle.dispatch('pointerdown', Object.assign({ button: 0, clientY, pointerId: 7, preventDefault() { prevented = true; } }, extra));
  return prevented;
}

// The page moving with no wheel told of, as it does under the player's frame.
function glide(page, frames, by = 5) {
  for (let n = 0; n < frames; n++) {
    page.now += 16;
    page.window.scrollY += by;
    page.winEv.dispatch('scroll');
  }
}

// Nobody touches the page for a while.
function standStill(page) { page.now += 250; }

// A trackpad goes on turning the wheel after the fingers have left it.
function flick(page, turns, deltaY = 2) {
  for (let n = 0; n < turns; n++) {
    page.now += 16;
    page.winEv.dispatch('wheel', { deltaY });
    if (deltaY === 0) continue;
    page.window.scrollY += deltaY;
    page.winEv.dispatch('scroll');
  }
}

describe('sync player: wiring', () => {
  it('index.html loads the module as a classic script', () => {
    assert.ok(loadedScripts().some((s) => s.name === MODULE), 'index.html must load ' + MODULE);
    assert.ok(indexHtml().includes(TAG), 'a defer/async tag would change when SyncPlayer is defined');
  });

  it('is loaded before the app script, whose handlers call it', () => {
    const order = loadedScriptPaths(indexHtml());
    assert.ok(order.indexOf(MODULE) < order.indexOf(APP), 'js/app.js registers handlers that call SyncPlayer');
    assert.ok(order.indexOf(INSTANCE) < order.indexOf(APP), 'and so is the instance');
  });

  it('the module exports the factory and touches no page global itself', () => {
    assert.strictEqual(typeof createSyncPlayer, 'function');
    const code = SRC.replace(/\/\/.*$/gm, '').replace(/'[^'\n]*'/g, "''");
    assert.doesNotMatch(code, /(^|[^.\w])(window|document|localStorage|location)\s*\./m);
    assert.doesNotMatch(code, /(^|[^.\w])(setTimeout|clearTimeout|requestAnimationFrame)\s*\(/m);
    assert.doesNotMatch(code, /(^|[^.\w])(reviewState|manifest|showToast|createVideoPlayer|attachPoster)\b/m);
    assert.doesNotMatch(code, /^var SyncPlayer\b/m);
  });

  it(INSTANCE + ' is the one source that declares SyncPlayer', () => {
    assert.deepStrictEqual(sourcesMentioning(/^var SyncPlayer\b/m), [INSTANCE]);
  });

  it(INSTANCE + ' makes the one instance, loaded right after the module', () => {
    assert.deepStrictEqual(sourcesMentioning(/createSyncPlayer\(\{/), [INSTANCE]);
    assert.strictEqual(instanceScript().match(/createSyncPlayer\(\{/g).length, 1);
    const order = loadedScriptPaths(indexHtml());
    assert.strictEqual(order[order.indexOf(MODULE) + 1], INSTANCE, 'so it runs where the IIFE did');
  });
});

function instanceScript() {
  return fs.readFileSync(path.join(__dirname, '..', 'site', INSTANCE), 'utf8');
}

// No reviewState, manifest, t or showToast: the page defines them further down.
function loadWhereThePageDoes(win = {}) {
  const ctx = { window: win, document: {}, console };
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  vm.runInContext(instanceScript(), ctx);
  return ctx;
}

describe('sync player: what loading the module does', () => {
  it('defines the factory and nothing else', () => {
    const ctx = {};
    vm.runInNewContext(SRC, ctx);
    assert.deepStrictEqual(Object.keys(ctx), ['createSyncPlayer']);
  });

  it('the instance script exposes SyncPlayer with the API its callers use', () => {
    assert.deepStrictEqual(Object.keys(loadWhereThePageDoes().SyncPlayer), API);
  });

  it('reads none of the app before a caller runs init()', () => {
    const { SyncPlayer } = loadWhereThePageDoes();
    assert.strictEqual(SyncPlayer.isActive(), false);
    assert.strictEqual(SyncPlayer.isOpen(), false);
    assert.strictEqual(SyncPlayer.currentVideoSlug(), null);
    assert.strictEqual(SyncPlayer.currentTimeMs(), null);
    assert.strictEqual(SyncPlayer.lengthMs(), null);
    assert.strictEqual(SyncPlayer._isFollowPaused(), false);
    assert.doesNotThrow(() => SyncPlayer.destroy(), 'destroy() runs on every route away from review');
    assert.doesNotThrow(() => { SyncPlayer.show(); SyncPlayer.hide(); SyncPlayer.toggle(); SyncPlayer.seek(5); SyncPlayer.invalidateHighlight(); });
  });

  it('survives a browser that refuses localStorage', () => {
    const win = {};
    Object.defineProperty(win, 'localStorage', { get: () => { throw new Error('SecurityError'); } });
    assert.strictEqual(typeof loadWhereThePageDoes(win).SyncPlayer.init, 'function');
  });
});

describe('_binarySearchByMs', () => {
  const sp = build(fakePage());
  const rows = [{ uk: { startMs: 1000 } }, { uk: { startMs: 3000 } }, { uk: { startMs: 6000 } }];

  it('is the last row starting at or before the time', () => {
    assert.strictEqual(sp._binarySearchByMs(rows, 1000), 0);
    assert.strictEqual(sp._binarySearchByMs(rows, 2999), 0);
    assert.strictEqual(sp._binarySearchByMs(rows, 3000), 1);
    assert.strictEqual(sp._binarySearchByMs(rows, 5999, 'uk'), 1);
    assert.strictEqual(sp._binarySearchByMs(rows, 6000), 2);
    assert.strictEqual(sp._binarySearchByMs(rows, 1e9), 2);
  });

  it('is -1 before the first row and for no rows', () => {
    assert.strictEqual(sp._binarySearchByMs(rows, 999), -1);
    assert.strictEqual(sp._binarySearchByMs([], 5000), -1);
    assert.strictEqual(sp._binarySearchByMs(null, 5000), -1);
    assert.strictEqual(sp._binarySearchByMs(undefined, 5000), -1);
  });

  it('reads the side it is asked for, uk by default', () => {
    const both = [{ uk: { startMs: 0 }, en: { startMs: 5000 } }, { uk: { startMs: 2000 }, en: { startMs: 9000 } }];
    assert.strictEqual(sp._binarySearchByMs(both, 3000), 1);
    assert.strictEqual(sp._binarySearchByMs(both, 3000, 'en'), -1);
    assert.strictEqual(sp._binarySearchByMs(both, 9000, 'en'), 1);
  });

  it('is -1 when the first row lacks the side, and treats a hole as later', () => {
    assert.strictEqual(sp._binarySearchByMs([{ en: { startMs: 0 } }, { uk: { startMs: 10 } }], 50), -1);
    const holed = [{ uk: { startMs: 0 } }, { uk: null }, { uk: { startMs: 20 } }];
    assert.strictEqual(sp._binarySearchByMs(holed, 50), 0);
  });
});

describe('init', () => {
  it('starts closed at 0 on a video with nothing saved', () => {
    const { page, sp } = started();
    assert.strictEqual(sp.isActive(), true);
    assert.strictEqual(sp.isOpen(), false);
    assert.strictEqual(sp.currentVideoSlug(), 'main');
    assert.strictEqual(sp.currentTimeMs(), 0);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.deepStrictEqual(page.pending(), [], 'nothing opens on its own');
    assert.strictEqual(page.made.length, 0, 'no player until shown');
    assert.strictEqual(page.css('--sync-player-h'), '');
  });

  it('shows the toggle, labelled to show the video', () => {
    const { page } = started();
    assert.strictEqual(page.btn.style.display, '');
    assert.strictEqual(page.btn.textContent, '▶ Show video');
    assert.strictEqual(page.btn.getAttribute('title'), 'Open player for synced editing');
    assert.strictEqual(page.btn.getAttribute('data-i18n'), 'btn.show_video');
    assert.strictEqual(page.btn.getAttribute('data-i18n-title'), 'title.show_video');
  });

  it('hides the toggle for a video with no playable source, or none at all', () => {
    for (const slug of ['drive', 'missing']) {
      const { page } = started({}, 'T', slug);
      assert.strictEqual(page.btn.style.display, 'none', slug);
    }
    const { page } = started({ talk: { id: 'T' } });
    assert.strictEqual(page.btn.style.display, 'none', 'a talk without videos');
  });

  it("looks the talk up in the manifest when the review screen holds another one", () => {
    const { page } = started({ talk: talk('OTHER'), manifestTalks: [talk('X'), talk('T')] });
    assert.strictEqual(page.btn.style.display, '');
    const none = started({ talk: talk('OTHER'), manifestTalks: null }).page;
    assert.strictEqual(none.btn.style.display, 'none');
    const absent = started({ talk: null, manifestTalks: [talk('X')] }).page;
    assert.strictEqual(absent.btn.style.display, 'none');
  });

  it('prefers the review screen talk over the manifest entry of the same id', () => {
    const reviewTalk = { id: 'T', videos: [{ slug: 'main', source: DRIVE }] };
    const { page } = started({ talk: reviewTalk, manifestTalks: [talk('T')] });
    assert.strictEqual(page.btn.style.display, 'none');
  });

  it('restores the position and splitter size saved for this talk and video', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ open: false, lastTime: 42000, barHeightVh: 50 }) });
    const { page, sp } = started({ storage });
    assert.strictEqual(sp.currentTimeMs(), 42000);
    assert.strictEqual(page.css('--sync-player-h'), '50vh');
    assert.deepStrictEqual(page.pending(), [], 'saved closed stays closed');
  });

  it('reads only its own key: sy.sync_player.{talk}.{video}', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.yt': JSON.stringify({ lastTime: 9000 }) });
    assert.strictEqual(started({ storage }).sp.currentTimeMs(), 0);
    assert.strictEqual(started({ storage }, 'T', 'yt').sp.currentTimeMs(), 9000);
  });

  it('clamps a saved splitter size to 25..75vh, 22vh on a narrow window', () => {
    const at = (vh, innerWidth) => started({
      innerWidth,
      storage: fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ barHeightVh: vh }) }),
    }).page.css('--sync-player-h');
    assert.strictEqual(at(10), '25vh');
    assert.strictEqual(at(10, 768), '22vh');
    assert.strictEqual(at(10, 769), '25vh');
    assert.strictEqual(at(100), '75vh');
    assert.strictEqual(at(33.5), '33.5vh');
    assert.strictEqual(at('40'), '', 'a non-number is not applied');
  });

  it('ignores a saved position that is not a non-negative number', () => {
    for (const lastTime of [-1, '5000', null]) {
      const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ lastTime }) });
      assert.strictEqual(started({ storage }).sp.currentTimeMs(), 0, String(lastTime));
    }
  });

  it('treats unreadable saved state as none', () => {
    for (const storage of [fakeStorage({ 'sy.sync_player.T.main': '{nope' }), fakeStorage({ 'sy.sync_player.T.main': '7' }), throwingStorage(), null]) {
      const { page, sp } = started({ storage });
      assert.strictEqual(sp.isActive(), true);
      assert.strictEqual(sp.currentTimeMs(), 0);
      assert.deepStrictEqual(page.pending(), []);
    }
  });

  it('reopens a player saved open one tick later, so the caller can finish first', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ open: true, lastTime: 12000 }) });
    const { page, sp } = started({ storage });
    assert.strictEqual(sp.isOpen(), false);
    assert.deepStrictEqual(page.pending().map((t) => t.ms), [0]);
    page.runTimers(0);
    assert.strictEqual(sp.isOpen(), true);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 12]], 'resumes where it was left');
  });

  it('does not reopen a saved-open player on a video with no playable source', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.drive': JSON.stringify({ open: true }) });
    assert.deepStrictEqual(started({ storage }, 'T', 'drive').page.pending(), []);
  });

  it('startMs opens the player there, over the saved position and a saved close', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ open: false, lastTime: 42000, barHeightVh: 40 }) });
    const { page, sp } = started({ storage }, 'T', 'main', 30000);
    assert.strictEqual(sp.currentTimeMs(), 30000);
    assert.strictEqual(page.css('--sync-player-h'), '40vh', 'the splitter size still comes from storage');
    page.runTimers(0);
    assert.strictEqual(sp.isOpen(), true);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 30]]);
  });

  it('startMs 0 opens at the start without a seek; a non-number startMs is no start', () => {
    const zero = started({}, 'T', 'main', 0);
    assert.strictEqual(zero.sp.currentTimeMs(), 0);
    zero.page.runTimers(0);
    assert.strictEqual(zero.sp.isOpen(), true);
    assert.deepStrictEqual(zero.page.player().calls, []);
    for (const startMs of [undefined, null, '30000']) {
      const { page } = started({}, 'T', 'main', startMs);
      assert.deepStrictEqual(page.pending(), [], String(startMs));
    }
  });

  it('startMs on a video with no playable source opens nothing', () => {
    assert.deepStrictEqual(started({}, 'T', 'drive', 30000).page.pending(), []);
  });

  it('listens on the grid, the splitter, the document and the window', () => {
    const { page } = started();
    for (const type of ['mousedown', 'click', 'focusin', 'keydown']) assert.strictEqual(page.grid.listenerCount(type), 1, type);
    assert.strictEqual(page.handle.listenerCount('pointerdown'), 1);
    assert.strictEqual(page.docEv.count('keydown'), 1);
    assert.strictEqual(page.winEv.count('scroll'), 1);
    assert.deepStrictEqual(page.winEv.options('scroll'), [{ passive: true }]);
  });

  it('works without a grid in the page', () => {
    const { page, sp } = started({ withGrid: false });
    assert.strictEqual(sp.isActive(), true);
    assert.doesNotThrow(() => sp.destroy());
    assert.strictEqual(page.docEv.count('keydown'), 0);
  });
});

describe('switching videos', () => {
  it('destroy + init reads the next video afresh and keeps what the last one saved', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.yt': JSON.stringify({ open: false, lastTime: 7000 }) });
    const { page, sp } = opened({ storage });
    timeupdate(page, 20);
    assert.strictEqual(page.btn.textContent, '✕ Hide video');
    sp.destroy();
    sp.init('T', 'yt');
    assert.strictEqual(sp.currentVideoSlug(), 'yt');
    assert.strictEqual(sp.currentTimeMs(), 7000);
    assert.strictEqual(sp.isOpen(), false);
    assert.strictEqual(page.btn.textContent, '▶ Show video', 'no stale "Hide video" from the last video');
    assert.deepStrictEqual(page.saved('T', 'main'), { open: true, lastTime: 20000 });
    for (const type of ['mousedown', 'click', 'focusin', 'keydown']) assert.strictEqual(page.grid.listenerCount(type), 1, type);
    assert.strictEqual(page.docEv.count('keydown'), 1);
  });

  it('a reopen still pending for the last video does not open the next one', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ open: true }) });
    const { page, sp } = started({ storage });
    sp.destroy();
    sp.init('T', 'yt');
    page.runTimers(0);
    assert.strictEqual(sp.currentVideoSlug(), 'yt');
    assert.strictEqual(sp.isOpen(), false);
    assert.deepStrictEqual(page.players, []);
  });

  it('leaving before a saved-open player reopens keeps it saved open', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ open: true, lastTime: 12000 }) });
    const { page, sp } = started({ storage });
    sp.destroy();
    assert.deepStrictEqual(page.saved('T', 'main'), { open: true, lastTime: 12000 });
  });

  it('a second init without a destroy drops the first one\'s pending reopen', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ open: true }) });
    const { page, sp } = started({ storage });
    sp.init('T', 'yt');
    page.runTimers(0);
    assert.strictEqual(sp.isOpen(), false);
  });

  it('events from the player of the last video are ignored', () => {
    const { page, sp } = opened();
    const old = page.player();
    sp.destroy();
    sp.init('T', 'main');
    old.emit('timeupdate', { seconds: 99 });
    old.emit('pause');
    assert.strictEqual(sp.currentTimeMs(), 0);
    assert.strictEqual(sp._isFollowPaused(), false);
  });
});

describe('destroy', () => {
  it('is safe before init and when run twice', () => {
    const page = fakePage();
    const sp = build(page);
    assert.doesNotThrow(() => sp.destroy());
    sp.init('T', 'main');
    sp.destroy();
    const writes = page.storage.writes.length;
    assert.doesNotThrow(() => sp.destroy());
    assert.strictEqual(page.storage.writes.length, writes, 'a second destroy writes nothing');
    assert.strictEqual(sp.isActive(), false);
  });

  it('flushes the pending position write', () => {
    const { page, sp } = opened({ rows: null });
    timeupdate(page, 12.3456);
    assert.strictEqual(page.pending(1000).length, 1);
    sp.destroy();
    assert.strictEqual(page.pending(1000).length, 0, 'the throttle timer is cleared');
    assert.deepStrictEqual(page.saved(), { open: true, lastTime: 12346 });
  });

  it("drops a scroll's guard: its timer and its scrollend listener", () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    sp.destroy();
    assert.strictEqual(page.pending(1000).length, 0);
    assert.strictEqual(page.winEv.count('scrollend'), 0);
  });

  it('hides the bar but keeps it saved open, and tears the player down', () => {
    const { page, sp } = opened();
    const p = page.player();
    sp.destroy();
    assert.ok(page.bar.hasAttribute('hidden'));
    assert.strictEqual(page.saved().open, true, 'reopens on the way back');
    assert.deepStrictEqual(p.calls, [['pause'], ['destroy']]);
    assert.deepStrictEqual(page.mount.children, []);
    assert.strictEqual(page.btn.style.display, 'none');
    assert.strictEqual(sp.isActive(), false);
    assert.strictEqual(sp.isOpen(), false);
    assert.strictEqual(sp.currentVideoSlug(), null);
    assert.strictEqual(sp.currentTimeMs(), null);
  });

  it('survives a player that throws while being torn down', () => {
    const { page, sp } = opened();
    const p = page.player();
    p.pause = () => { throw new Error('gone'); };
    p.destroy = () => { throw new Error('gone'); };
    assert.doesNotThrow(() => sp.destroy());
  });

  it('removes every listener and the splitter size', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ barHeightVh: 50 }) });
    const { page, sp } = started({ storage });
    sp.destroy();
    for (const type of ['mousedown', 'click', 'focusin', 'keydown']) assert.strictEqual(page.grid.listenerCount(type), 0, type);
    assert.strictEqual(page.handle.listenerCount('pointerdown'), 0);
    assert.strictEqual(page.docEv.count('keydown'), 0);
    for (const type of ['scroll', 'wheel', 'touchmove', 'resize']) assert.strictEqual(page.winEv.count(type), 0, type);
    assert.strictEqual(page.css('--sync-player-h'), '', 'the next talk falls back to the CSS default');
  });

  it('mid-drag, ends the drag and its global styles', () => {
    const { page, sp } = opened();
    press(page, 300);
    assert.ok(page.body.classList.contains('sync-player-resizing'));
    sp.destroy();
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) assert.strictEqual(page.docEv.count(type), 0, type);
    assert.ok(!page.body.classList.contains('sync-player-resizing'));
    assert.ok(!page.handle.classList.contains('dragging'));
  });
});

describe('show, hide, toggle', () => {
  it('show mounts the video in an iframe through the adapter and opens the bar', () => {
    const { page, sp } = opened();
    assert.strictEqual(page.made.length, 1);
    const { iframe, source } = page.made[0];
    assert.strictEqual(source, VIMEO);
    assert.strictEqual(iframe.tagName, 'IFRAME');
    // No fullscreen of the player's own: it would show the video alone,
    // without the subtitles.
    assert.strictEqual(iframe.allow, 'autoplay');
    assert.strictEqual(iframe.getAttribute('allowfullscreen'), null);
    assert.strictEqual(iframe.src, 'https://player.vimeo.com/video/123?h=abcdef');
    assert.deepStrictEqual(page.mount.children, [iframe]);
    assert.strictEqual(page.posters.length, 1);
    assert.strictEqual(page.posters[0].container, page.mount);
    assert.strictEqual(page.posters[0].player, page.player());
    assert.strictEqual(page.posters[0].source, VIMEO);
    assert.deepStrictEqual(Object.keys(page.posters[0].env), ['label']);
    assert.strictEqual(page.posters[0].env.label.key, 'preview.play_video');
    assert.ok(!page.bar.hasAttribute('hidden'));
    assert.strictEqual(sp.isOpen(), true);
    assert.strictEqual(page.btn.textContent, '✕ Hide video');
    assert.strictEqual(page.btn.getAttribute('title'), 'Hide player');
    assert.strictEqual(page.btn.getAttribute('data-i18n'), 'btn.hide_video');
    assert.strictEqual(page.btn.getAttribute('data-i18n-title'), 'title.hide_video');
    assert.deepStrictEqual(page.saved(), { open: true, lastTime: 0 });
  });

  it('a YouTube video embeds through the YouTube API url', () => {
    const { page } = opened({}, 'yt');
    assert.match(page.made[0].iframe.src, /^https:\/\/www\.youtube\.com\/embed\/abcdefghijk\?enablejsapi=1&/);
  });

  it('boxes the player in the aspect the video reports', async () => {
    const { page } = opened({ player: { aspect: '4 / 3' } });
    await flush();
    assert.strictEqual(page.mount.style.getPropertyValue('--sync-aspect'), '4 / 3');
    const none = opened({ player: { aspect: null } }).page;
    await flush();
    assert.strictEqual(none.mount.style.getPropertyValue('--sync-aspect'), '');
  });

  it('ignores an aspect reported after its player was replaced', async () => {
    const { page, sp } = opened({ player: { aspect: '4 / 3' } });
    sp.destroy();
    await flush();
    assert.strictEqual(page.mount.style.getPropertyValue('--sync-aspect'), '');
  });

  it('a second show reuses the mounted player', () => {
    const { page, sp } = opened();
    sp.hide();
    sp.show();
    assert.strictEqual(page.made.length, 1);
    assert.strictEqual(sp.isOpen(), true);
  });

  it('hide closes the bar, pauses the player and saves it closed', () => {
    const { page, sp } = opened();
    sp.hide();
    assert.ok(page.bar.hasAttribute('hidden'));
    assert.strictEqual(sp.isOpen(), false);
    assert.deepStrictEqual(page.player().calls, [['pause']]);
    assert.strictEqual(page.btn.textContent, '▶ Show video');
    assert.deepStrictEqual(page.saved(), { open: false, lastTime: 0 });
  });

  it('toggle flips between the two', () => {
    const { sp } = started();
    sp.toggle();
    assert.strictEqual(sp.isOpen(), true);
    sp.toggle();
    assert.strictEqual(sp.isOpen(), false);
  });

  it('saves the splitter size with the open state once there is one', () => {
    const storage = fakeStorage({ 'sy.sync_player.T.main': JSON.stringify({ barHeightVh: 30 }) });
    const { page, sp } = started({ storage });
    sp.show();
    assert.deepStrictEqual(page.saved(), { open: true, lastTime: 0, barHeightVh: 30 });
  });

  it('a storage that refuses writes leaves the player working', () => {
    const { sp } = opened({ storage: throwingStorage() });
    assert.strictEqual(sp.isOpen(), true);
  });

  for (const [why, slug, opts] of [
    ['no videos on the talk', 'main', { talk: { id: 'T', videos: [] } }],
    ['no talk on the review screen', 'main', { talk: null }],
    ['no video of that slug', 'missing', {}],
    ['a source with no embed', 'drive', {}],
  ]) {
    it(`fails open with a toast: ${why}`, () => {
      const { page, sp } = opened(opts, slug);
      assert.strictEqual(sp.isOpen(), false);
      assert.strictEqual(page.made.length, 0);
      assert.deepStrictEqual(page.toasts, ['toast.player_unavailable']);
      assert.strictEqual(page.saved('T', slug).open, false);
      assert.ok(page.bar.hasAttribute('hidden'));
      assert.strictEqual(page.warnings.length, 1);
      assert.match(page.warnings[0][0], /^\[SyncPlayer\] mountPlayer: /);
    });
  }

  it('fails open when the adapter cannot build a player', () => {
    const { page, sp } = opened({ createThrows: true });
    assert.strictEqual(sp.isOpen(), false);
    assert.deepStrictEqual(page.mount.children, []);
    assert.deepStrictEqual(page.toasts, ['toast.player_unavailable']);
    assert.strictEqual(page.warnings[0][0], '[SyncPlayer] player init error:');
  });

  it('a YouTube player that fails to load closes the bar again', async () => {
    const { page, sp } = opened({ player: { readyRejects: true } }, 'yt');
    assert.strictEqual(sp.isOpen(), true);
    const p = page.player();
    await withWarnings(page, flush);
    assert.deepStrictEqual(p.calls, [['destroy']]);
    assert.deepStrictEqual(page.mount.children, []);
    assert.ok(page.bar.hasAttribute('hidden'));
    assert.strictEqual(sp.isOpen(), false);
    assert.deepStrictEqual(page.toasts, ['toast.player_unavailable']);
    assert.strictEqual(page.btn.textContent, '▶ Show video');
    assert.strictEqual(page.saved('T', 'yt').open, false);
    sp.show();
    assert.strictEqual(page.made.length, 2);
  });

  it('a Vimeo player whose SDK fails to load closes the bar again', async () => {
    const { page, sp } = opened({ player: { readyRejects: 'api' } });
    const p = page.player();
    await withWarnings(page, flush);
    assert.deepStrictEqual(p.calls, [['destroy']]);
    assert.ok(page.bar.hasAttribute('hidden'));
    assert.strictEqual(sp.isOpen(), false);
    assert.deepStrictEqual(page.toasts, ['toast.player_unavailable']);
  });

  it('a Vimeo player is not waited on: its own error shows in the iframe', async () => {
    const { page, sp } = opened({ player: { readyRejects: true } });
    await flush();
    assert.strictEqual(sp.isOpen(), true);
    assert.deepStrictEqual(page.toasts, []);
  });
});

describe('what the page is told of the player', () => {
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  const told = (page, act) => { const before = page.changes; act(); return page.changes - before; };

  it('that the bar has opened, closed or gone', () => {
    const { page, sp } = opened();
    assert.ok(page.changes > 0);
    assert.strictEqual(told(page, () => sp.hide()), 1);
    assert.strictEqual(told(page, () => sp.show()), 1);
    assert.strictEqual(told(page, () => sp.destroy()), 1);
  });

  it('that a player which could not be made has closed the bar', async () => {
    const { page, sp } = opened({ player: { readyRejects: 'api' } });
    const before = page.changes;
    await settled();
    assert.strictEqual(sp.isOpen(), false);
    assert.strictEqual(page.changes, before + 1);
  });

  it('every time the player tells, with the time already taken', () => {
    const { page, sp } = opened();
    let seen = null;
    page.deps.changed = () => { seen = sp.currentTimeMs(); };
    timeupdate(page, 12.5);
    assert.strictEqual(seen, 12500);
  });

  it('the length the player has at first, then the one the media brings', async () => {
    const { page, sp } = opened({ player: { duration: 1591 } });
    assert.strictEqual(sp.lengthMs(), null);
    await settled();
    assert.strictEqual(sp.lengthMs(), 1591000);
    assert.strictEqual(told(page, () => page.player().emit('durationchange', { duration: 1590.741 })), 1);
    assert.strictEqual(sp.lengthMs(), 1590741);
  });

  it('the media\'s length, though the player answers with the first one later', async () => {
    const { page, sp } = opened({ player: { duration: 1591 } });
    page.player().emit('durationchange', { duration: 1590.741 });
    await settled();
    assert.strictEqual(sp.lengthMs(), 1590741);
  });

  it('no length where the player has none, and none of a player that is gone', async () => {
    const { page, sp } = opened({ player: { durationRejects: true } });
    await settled();
    assert.strictEqual(sp.lengthMs(), null);
    const gone = page.player();
    sp.destroy();
    sp.init('T', 'yt');
    gone.emit('durationchange', { duration: 60 });
    assert.strictEqual(sp.lengthMs(), null);
  });
});

describe('seek', () => {
  it('does nothing before init', () => {
    const page = fakePage();
    const sp = build(page);
    sp.seek(5000);
    assert.strictEqual(sp.currentTimeMs(), null);
    assert.strictEqual(page.made.length, 0);
  });

  it('with no player yet, opens one that starts there', () => {
    const { page, sp } = started();
    sp.seek(42000);
    assert.strictEqual(sp.isOpen(), true);
    assert.strictEqual(sp.currentTimeMs(), 42000);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 42]]);
  });

  it('seeks an open player, and re-engages Follow', () => {
    const { page, sp } = opened();
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true);
    sp.seek(8000);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 8]]);
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('follows nothing of the old time, which the player tells until it has got there', () => {
    const { page, sp } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    page.scrollTo(3000);
    standStill(page);
    sp.seek(4000);
    page.env.said = words(page, 540);
    timeupdate(page, 1.25);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('reopens a hidden player and seeks it once', () => {
    const { page, sp } = opened();
    sp.hide();
    sp.seek(8000);
    assert.strictEqual(sp.isOpen(), true);
    assert.deepStrictEqual(page.player().calls, [['pause'], ['setCurrentTime', 8]]);
  });

  it('a refused seek is logged, not thrown', async () => {
    const { page, sp } = opened({ player: { seekRejects: true } });
    await withWarnings(page, async () => { sp.seek(8000); await flush(); });
    assert.deepStrictEqual(page.warnings.map((w) => w.slice(0, 2)), [['[SyncPlayer] seekTo failed:', 8000]]);
  });

  it('a refused resume seek is logged, not thrown', async () => {
    const { page, sp } = started({ player: { seekRejects: true } });
    await withWarnings(page, async () => { sp.seek(8000); await flush(); });
    assert.strictEqual(page.warnings[0][0], '[SyncPlayer] resume setCurrentTime failed:');
  });
});

describe('playback and the grid highlight', () => {
  it('timeupdate tracks the position in ms', () => {
    const { page, sp } = opened();
    timeupdate(page, 3.2004);
    assert.strictEqual(sp.currentTimeMs(), 3200);
    page.player().emit('timeupdate', null);
    assert.strictEqual(sp.currentTimeMs(), 0);
  });

  it('marks the current UK and EN cells and scrolls the UK one under the bar', () => {
    const { page } = opened();
    timeupdate(page, 4.5);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[3000]);
    assert.strictEqual(currentCell(page, 'en'), page.cells.en[4000]);
    // UK 3000 is grid row 1: top 550, height 40 -> centre 570 + scrollY 100;
    // bar bottom 280, visible 520 -> centre 540 -> scroll to 130.
    assert.deepStrictEqual(page.scrolls, [[{ top: 130, behavior: 'smooth' }]]);
    timeupdate(page, 6.6);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[6000]);
    assert.strictEqual(currentCell(page, 'en'), page.cells.en[6500]);
    assert.ok(!page.cells.uk[3000].classList.contains('current'));
    assert.strictEqual(page.scrolls.length, 2);
  });

  it('scrolls once per row, not once per timeupdate', () => {
    const { page } = opened();
    timeupdate(page, 1.0);
    timeupdate(page, 1.5);
    timeupdate(page, 2.9);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('has the words being said marked at every timeupdate', () => {
    const { page } = opened();
    timeupdate(page, 1.0);
    timeupdate(page, 1.25);
    assert.deepStrictEqual(page.marked, [1000, 1250]);
  });

  it('has the mark taken off when the bar closes, and a timeupdate already under way does not bring it back', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    sp.hide();
    timeupdate(page, 1.25);
    assert.deepStrictEqual(page.marked, [1000, null, null]);
  });

  it('has the mark taken off when the grid is redrawn and when the screen is left', () => {
    const { page, sp } = opened();
    sp.invalidateHighlight();
    assert.deepStrictEqual(page.marked, [null]);
    sp.destroy();
    assert.deepStrictEqual(page.marked, [null, null]);
  });

  it('marks nothing before the first row', () => {
    const { page } = opened();
    timeupdate(page, 0.5);
    assert.strictEqual(currentCell(page, 'uk'), null);
    assert.strictEqual(currentCell(page, 'en'), null);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('a hidden bar counts for nothing in the scroll target', () => {
    const { page, sp } = opened();
    sp.hide();
    timeupdate(page, 1.0);
    // Row 0: centre 520 + 100; visible 800 -> centre 400 -> 220.
    assert.deepStrictEqual(page.scrolls, [[{ top: 220, behavior: 'smooth' }]]);
  });

  it('never scrolls above the top', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = { top: 0, height: 10 };
    timeupdate(page, 1.0);
    assert.deepStrictEqual(page.scrolls, [[{ top: 0, behavior: 'smooth' }]]);
  });

  it('falls back to scrollTo(x, y) where options are refused', () => {
    const { page } = opened({ scrollToRefusesOptions: true });
    timeupdate(page, 1.0);
    assert.deepStrictEqual(page.scrolls, [[0, 80]]);
  });

  it('a row without its cell in the grid marks nothing', () => {
    const { page } = opened({ rows: ROWS });
    page.env.rows = ROWS.concat([{ uk: { startMs: 9000 }, en: { startMs: 9000 } }]);
    timeupdate(page, 9.5);
    assert.strictEqual(currentCell(page, 'uk'), null);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('reads the rows anew when the app replaces them', () => {
    const { page } = opened();
    timeupdate(page, 3.5);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[3000]);
    page.env.rows = [ROWS[0]];
    timeupdate(page, 3.6);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[1000]);
  });

  it('no rows at all marks nothing', () => {
    const { page } = opened();
    page.env.rows = null;
    timeupdate(page, 3.5);
    assert.strictEqual(currentCell(page, 'uk'), null);
  });

  it('saves the position at most once a second', () => {
    const { page } = opened({ rows: null });
    timeupdate(page, 1);
    timeupdate(page, 2);
    assert.strictEqual(page.pending(1000).length, 1);
    assert.strictEqual(page.saved().lastTime, 0);
    page.runTimers(1000);
    assert.strictEqual(page.saved().lastTime, 2000);
    timeupdate(page, 3);
    assert.strictEqual(page.pending(1000).length, 1, 'a new window opens after the write');
  });

  it('invalidateHighlight clears the marks so the same row is marked again', () => {
    const { page, sp } = opened();
    timeupdate(page, 3.5);
    sp.invalidateHighlight();
    assert.strictEqual(currentCell(page, 'uk'), null);
    assert.strictEqual(currentCell(page, 'en'), null);
    timeupdate(page, 3.6);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[3000]);
    assert.strictEqual(page.scrolls.length, 2);
  });
});

// The centre of the room under the bar, 280..800, with the page where it
// stands at first.
const IN_THE_MIDDLE = { top: 520, height: 40 };

describe('Follow', () => {
  it('a scroll of the viewer pauses it; the cells are still marked, but not scrolled to', () => {
    const { page, sp } = opened();
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true);
    timeupdate(page, 3.5);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[3000]);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('the page scrolling under a bar just shown pauses nothing, until two frames after', () => {
    const { page, sp } = started();
    sp.show();
    page.winEv.dispatch('scroll');
    page.runRafs();
    page.winEv.dispatch('scroll');
    page.winEv.dispatch('scrollend');
    assert.strictEqual(sp._isFollowPaused(), false, 'the frame the bar is laid out in');
    page.runRafs();
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true, "after that, a scroll is the viewer's");
  });

  it('in a row taller than the room under the bar, centres the words being said', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = { top: 500, height: 900 };
    page.env.said = words(page, 560);
    timeupdate(page, 1.0);
    // The words' centre 570 + scrollY 100; the room's 540 -> scroll to 130.
    assert.deepStrictEqual(page.scrolls, [[{ top: 130, behavior: 'smooth' }]]);
  });

  it('in a row that fits, centres the row', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = { top: 500, height: 500 };
    page.env.said = words(page, 510);
    timeupdate(page, 1.0);
    // The row's centre 750 + 100 -> 310.
    assert.deepStrictEqual(page.scrolls, [[{ top: 310, behavior: 'smooth' }]]);
  });

  it('in a row that fits the window but not the room, centres the words too', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = { top: 500, height: 600 };
    page.env.said = words(page, 560);
    timeupdate(page, 1.0);
    assert.deepStrictEqual(page.scrolls, [[{ top: 130, behavior: 'smooth' }]]);
  });

  it('in a tall row none of whose words has been said yet, goes to its start', () => {
    // Its first subtitle, reworded, has no place in it any more.
    const { page } = opened();
    page.cells.uk[3000].rect = { top: 1500, height: 900 };
    timeupdate(page, 1.0);
    page.arrive();
    page.env.said = words(page, 700);
    timeupdate(page, 3.5);
    page.arrive();
    // The label's centre 1510 + scrollY 100 - the room's 540.
    assert.deepStrictEqual(page.scrolls[1], [{ top: 1070, behavior: 'smooth' }]);
    timeupdate(page, 3.75);
    assert.strictEqual(page.scrolls.length, 2, 'and not back to the last words of the row above');
    page.env.said = words(page, 2300, 20, page.cells.uk[3000]);
    timeupdate(page, 4.0);
    assert.strictEqual(page.scrolls.length, 3, 'its own are followed again');
  });

  it('in a tall row of a view that marks no words, centres the row', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = { top: 500, height: 900 };
    timeupdate(page, 1.0);
    assert.deepStrictEqual(page.scrolls, [[{ top: 510, behavior: 'smooth' }]]);
  });

  it('of two rows that begin with one subtitle, follows the second: the voice goes on in it', () => {
    const { page } = opened({ rows: [{ uk: { startMs: 1000 }, en: { startMs: 1000 } }, { uk: { startMs: 1000 }, en: { startMs: 1000 } }] });
    timeupdate(page, 1.5);
    const [first, firstEn, second, secondEn] = page.grid.children;
    assert.deepStrictEqual([first, firstEn, second, secondEn].map((c) => c.classList.contains('current')), [false, false, true, true]);
    // The second row's centre 570 + scrollY 100 - the room's 540.
    assert.deepStrictEqual(page.scrolls, [[{ top: 130, behavior: 'smooth' }]]);
  });

  it('of a subtitle that runs over two rows, the words in the current one count', () => {
    const { page } = opened();
    page.cells.uk[3000].rect = { top: 1500, height: 900 };
    page.env.said = [words(page, 1400), words(page, 1520, 20, page.cells.uk[3000])];
    timeupdate(page, 3.5);
    assert.deepStrictEqual(page.scrolls, [[{ top: 1090, behavior: 'smooth' }]]);
  });

  it('brings the words being said back into the room once they leave it, and not before', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    // The room is 280..800.
    page.env.said = words(page, 280);
    timeupdate(page, 1.25);
    page.env.said = words(page, 780);
    timeupdate(page, 1.5);
    assert.deepStrictEqual(page.scrolls, [], 'in the room, edge to edge');
    page.env.said = words(page, 790);
    timeupdate(page, 1.75);
    page.arrive();
    page.env.said = words(page, 270);
    timeupdate(page, 2);
    // Centres 800 and 280, + scrollY 100, - the room's 540.
    assert.deepStrictEqual(page.scrolls, [[{ top: 360, behavior: 'smooth' }], [{ top: 0, behavior: 'smooth' }]]);
  });

  it('does not chase them while its own scroll is still running', () => {
    const { page } = opened();
    page.env.said = words(page, 790);
    timeupdate(page, 1.0);
    timeupdate(page, 1.25);
    assert.strictEqual(page.scrolls.length, 1, 'the row, whose scroll has not ended');
  });

  it('nor while the viewer has scrolled away', () => {
    const { page } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.scrollTo(900);
    page.env.said = words(page, 2000);
    timeupdate(page, 1.25);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('asks for no scroll that would move nothing: it would hold on to the page until its guard ran out', () => {
    const { page, sp } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    page.env.said = words(page, 240, 600);
    timeupdate(page, 1.25);
    assert.deepStrictEqual(page.scrolls, [], 'the row, then words taller than the room');
    page.scrollTo(150);
    assert.strictEqual(sp._isFollowPaused(), true, "the viewer's scroll is still theirs");
  });

  it('but does send the page back to where it stands, from a scroll under way elsewhere', () => {
    const { page } = opened();
    page.cells.uk[3000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    timeupdate(page, 3.5);
    assert.deepStrictEqual(page.scrolls.map(([to]) => to.top), [80, 100]);
  });

  it('nor one past the end of the page', () => {
    const { page } = opened();
    page.root.scrollHeight = 900;
    timeupdate(page, 3.5);
    assert.deepStrictEqual(page.scrolls, [], 'the row wants 130, and the page ends at 100, where it stands');
  });

  it('scrolls nothing in a hidden tab, and goes to the row once it is looked at again', () => {
    const { page, sp } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    page.document.hidden = true;
    timeupdate(page, 3.5);
    timeupdate(page, 3.75);
    assert.deepStrictEqual(page.scrolls, [], 'a browser may put it off until its guard is long gone');
    page.document.hidden = false;
    timeupdate(page, 4.0);
    assert.deepStrictEqual(page.scrolls, [[{ top: 130, behavior: 'smooth' }]]);
    page.arrive();
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('play in a tall row goes back to the words being said', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = { top: 500, height: 900 };
    timeupdate(page, 1.0);
    page.arrive();
    page.scrollTo(3000);
    standStill(page);
    page.scrolls.length = 0;
    page.env.said = words(page, 1100);
    page.player().emit('play');
    assert.deepStrictEqual(page.scrolls, [[{ top: 670, behavior: 'smooth' }]]);
  });

  it('a scroll while closed changes nothing', () => {
    const { page, sp } = started();
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('its own smooth scroll does not pause it, until scrollend', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false);
    page.arrive();
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.winEv.count('scrollend'), 0, 'the guard drops its scrollend listener');
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('or until the 1s guard runs out', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    assert.strictEqual(page.pending(1000).length, 2, 'the scroll guard and the position write');
    page.window.scrollY = 80;
    page.runTimers(1000);
    page.rest();
    assert.strictEqual(page.winEv.count('scrollend'), 0, 'the guard drops its scrollend listener');
    assert.strictEqual(sp._isFollowPaused(), false);
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a scroll of the viewer during a scroll of its own lets go of the page', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.scrollTo(700);
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true, 'the page did not stop where it was sent');
    page.env.said = words(page, 540);
    timeupdate(page, 1.25);
    assert.strictEqual(page.scrolls.length, 1, 'and is not pulled back to the words');
  });

  it('the wheel, or a finger, during a scroll of its own lets go of the page at once', () => {
    for (const [type, ev] of [['wheel', { deltaY: -120 }], ['touchmove', {}]]) {
      const { page, sp } = opened();
      timeupdate(page, 1.0);
      page.winEv.dispatch(type, ev);
      assert.strictEqual(sp._isFollowPaused(), true, type);
      assert.strictEqual(page.winEv.count('scrollend'), 0, 'and its guard is gone');
      timeupdate(page, 3.5);
      assert.strictEqual(page.scrolls.length, 1, 'the next row does not pull the page back');
    }
  });

  it('also when they asked for Follow in the middle of that scroll', () => {
    const { page, sp } = opened();
    timeupdate(page, 6.0);
    glide(page, 5);
    keydown(page.docEv, 'ArrowRight');
    page.winEv.dispatch('wheel', { deltaY: -120 });
    glide(page, 5, -20);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a scroll of its own that stops short of its place was stopped by them', () => {
    // As by a press on the scroll bar.
    const { page, sp } = opened();
    page.player().emit('play');
    timeupdate(page, 6.0);
    glide(page, 5);
    page.winEv.dispatch('scrollend');
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('but not a zoom or a sideways turn: they scroll no page', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.winEv.dispatch('wheel', { deltaY: -120, ctrlKey: true });
    page.winEv.dispatch('wheel', { deltaY: 0, deltaX: 50 });
    assert.strictEqual(sp._isFollowPaused(), false);
    page.arrive();
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  for (const [turn, ev, covered] of [
    ['a sideways turn', { deltaY: 0, deltaX: 50 }],
    ['a pinch', { deltaY: -4, ctrlKey: true }],
    ['a turn over the open help sheet', { deltaY: 40 }, true],
  ]) {
    it(`${turn} while the video buffers does not undo the play they pressed`, () => {
      const { page, sp } = opened();
      timeupdate(page, 1.0);
      page.arrive();
      page.player().emit('pause');
      standStill(page);
      if (covered) page.root.classList.add('help-sheet-open');
      page.winEv.dispatch('wheel', ev);
      page.now += 100;
      page.player().emit('play', { waitedMs: 700 });
      assert.strictEqual(sp._isFollowPaused(), false);
    });
  }

  for (const [ask, by] of [
    ['play', (page) => page.player().emit('play')],
    ['a seek', (page) => keydown(page.docEv, 'ArrowRight')],
    ['the splitter let go', (page) => {
      press(page, 300);
      page.docEv.dispatch('pointerup', { pointerId: 7 });
      page.runRafs();
      page.runRafs();
    }],
  ]) {
    it(`${ask}, with the page still moving from before, is not undone where it stops`, () => {
      const { page, sp } = opened();
      timeupdate(page, 1.0);
      page.now += 1000;
      page.runTimers(1000);
      const scrolling = () => { page.window.scrollY += 30; page.winEv.dispatch('scroll'); page.runRafs(); };
      scrolling();
      by(page);
      scrolling();
      page.rest();
      assert.strictEqual(sp._isFollowPaused(), false);
      page.scrolls.length = 0;
      timeupdate(page, 6.0);
      assert.strictEqual(page.scrolls.length, 1, 'and the page goes to the voice');
      page.now += 1000;
      page.scrollTo(900);
      page.rest();
      assert.strictEqual(sp._isFollowPaused(), true, "a scroll of the viewer's lets go of it as ever");
    });
  }

  it('a seek during a scroll of its own leaves the rest of that scroll its own', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    glide(page, 9, -1);
    keydown(page.docEv, 'ArrowRight');
    glide(page, 5, -1);
    assert.strictEqual(sp._isFollowPaused(), false);
    page.arrive();
    timeupdate(page, 6.0);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 2);
  });

  it('play in the dying end of a flick is not undone by the rest of it', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    flick(page, 10, 60);
    assert.strictEqual(sp._isFollowPaused(), true, 'the flick itself');
    page.scrolls.length = 0;
    page.player().emit('play');
    flick(page, 20);
    // Its last turns are too small to move anything, all but a few.
    flick(page, 14, 0);
    timeupdate(page, 1.25);
    flick(page, 1, 1);
    page.winEv.dispatch('scrollend');
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.deepStrictEqual(page.scrolls, [], 'nothing pulls at the page meanwhile');
    standStill(page);
    timeupdate(page, 1.5);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('nor a seek, which scrolls nothing until it has landed', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    flick(page, 10, 60);
    keydown(page.docEv, 'ArrowRight');
    flick(page, 20);
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('but the wheel turned anew after it lets go at once', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    flick(page, 10, 60);
    page.player().emit('play');
    flick(page, 3);
    standStill(page);
    timeupdate(page, 1.25);
    assert.strictEqual(page.scrolls.length, 2, 'the page is on its way to the row');
    page.winEv.dispatch('wheel', { deltaY: -60 });
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a row that begins between a turn of the wheel and the move it makes leaves the page alone', () => {
    const { page, sp } = opened();
    page.winEv.dispatch('wheel', { deltaY: 60 });
    page.now += 16;
    timeupdate(page, 1.0);
    assert.deepStrictEqual(page.scrolls, []);
    page.window.scrollY += 60;
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('play in a glide over the player waits for the rest of it, and is not undone', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    glide(page, 10);
    page.scrolls.length = 0;
    page.player().emit('play');
    glide(page, 20);
    timeupdate(page, 1.25);
    page.now += 130; // a busy page tells of nothing meanwhile
    glide(page, 20);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.deepStrictEqual(page.scrolls, []);
    standStill(page);
    timeupdate(page, 1.5);
    assert.strictEqual(page.scrolls.length, 1);
    page.arrive();
    standStill(page);
    glide(page, 1);
    assert.strictEqual(sp._isFollowPaused(), true, 'a glide begun after it lets go');
  });

  it('nor when the page stood at the row just then', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    const there = page.window.scrollY;
    glide(page, 9);
    page.window.scrollY = there;
    page.winEv.dispatch('scroll');
    page.scrolls.length = 0;
    page.player().emit('play');
    glide(page, 60);
    assert.strictEqual(sp._isFollowPaused(), false);
    standStill(page);
    timeupdate(page, 1.25);
    assert.strictEqual(page.scrolls.length, 1, 'and it is brought back there');
  });

  it('but a scroll that goes on for longer than any glide after it is theirs', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    glide(page, 10);
    page.player().emit('play');
    glide(page, 110);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it("even when it began during one of Follow's own", () => {
    // The scroll bar, dragged: told apart from Follow's scroll only once the page stands.
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    glide(page, 5);
    keydown(page.docEv, 'ArrowRight');
    glide(page, 110);
    page.runTimers(1000);
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('play is told of only once the video has buffered: a scroll begun since the press is theirs', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    standStill(page);
    glide(page, 20);
    page.scrolls.length = 0;
    page.player().emit('play', { waitedMs: 700 });
    timeupdate(page, 1.25);
    glide(page, 10);
    standStill(page);
    timeupdate(page, 3.5);
    assert.strictEqual(sp._isFollowPaused(), true);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('also when it is over by then', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    standStill(page);
    glide(page, 10);
    standStill(page);
    page.scrolls.length = 0;
    page.player().emit('play', { waitedMs: 700 });
    assert.strictEqual(sp._isFollowPaused(), true);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('but one that was going on at the press is not', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    glide(page, 50);
    page.player().emit('play', { waitedMs: 700 });
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('nor does a play told late take back what they have asked for since', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    standStill(page);
    glide(page, 10);
    keydown(page.docEv, 'ArrowRight');
    page.player().emit('play', { waitedMs: 500 });
    glide(page, 3);
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  for (const [when, isToldFirst] of [['before that', true], ['once the page stands', false]]) {
    it(`where they go with a key while the page goes home after Enter is not undone by the play Enter asked for, told ${when}`, () => {
      const { page, sp } = opened();
      timeupdate(page, 1.0);
      page.arrive();
      const text = page.cells.uk[1000].text;
      page.grid.dispatch('focusin', { target: text });
      page.scrollTo(900);
      standStill(page);
      keydown(page.grid, 'Enter', { target: text });
      glide(page, 25, -5);
      if (isToldFirst) page.player().emit('play', { waitedMs: 400 });
      glide(page, 10, 45);
      page.winEv.dispatch('scrollend');
      page.rest();
      if (!isToldFirst) page.player().emit('play', { waitedMs: 560 });
      assert.strictEqual(sp._isFollowPaused(), true);
    });
  }

  it("where they go with a key is theirs also when they asked for Follow in the middle of its scroll", () => {
    const { page, sp } = opened();
    timeupdate(page, 6.0);
    glide(page, 10);
    // Stays in that paragraph, so the scroll goes on.
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 11.0);
    glide(page, 5);
    glide(page, 10, -45);
    page.winEv.dispatch('scrollend');
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('also when they leave only after the longest time a scroll of its own is given', () => {
    const { page, sp } = opened();
    timeupdate(page, 6.0);
    glide(page, 5);
    page.runTimers(1000);
    glide(page, 5);
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 11.0);
    glide(page, 10, -45);
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a paragraph that begins while they scroll with a key, in the middle of its scroll, does not take the page', () => {
    const { page, sp } = opened();
    timeupdate(page, 3.5);
    glide(page, 3);
    glide(page, 5, 45);
    timeupdate(page, 6.0);
    assert.strictEqual(page.scrolls.length, 1);
    glide(page, 5, 45);
    page.winEv.dispatch('scrollend');
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a scroll of its own that runs on the old way before it turns is its own', () => {
    // As Firefox does with a page sent elsewhere in the middle of a scroll.
    const { page, sp } = opened();
    timeupdate(page, 6.0);
    glide(page, 5);
    keydown(page.docEv, 'ArrowLeft');
    timeupdate(page, 1.0);
    glide(page, 4);
    page.arrive();
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
    timeupdate(page, 3.5);
    assert.strictEqual(page.scrolls.length, 3, 'and the next paragraph is followed as ever');
  });

  it('in a paused video the paragraph an arrow leads to is gone to once the page has come to rest', () => {
    // The player tells the new time once, and no more until the next play.
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    glide(page, 10);
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 6.0);
    page.scrolls.length = 0;
    glide(page, 5);
    assert.strictEqual(page.pending(200).length, 1);
    page.runTimers(200);
    assert.deepStrictEqual(page.scrolls, [], 'it still moves');
    standStill(page);
    page.runTimers(200);
    assert.strictEqual(page.scrolls.length, 1);
    page.arrive();
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.deepStrictEqual(page.pending(200), [], 'and nothing more is waited for');
  });

  it('also when the arrow is pressed just as they break off a scroll of its own', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    page.scrollTo(900);
    standStill(page);
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 6.0);
    glide(page, 20, -5);
    glide(page, 1, 45);
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 11.0);
    glide(page, 8, 45);
    page.winEv.dispatch('scrollend');
    page.scrolls.length = 0;
    page.rest();
    standStill(page);
    page.runTimers(200);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('but not when they have scrolled on meanwhile', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    glide(page, 10);
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 6.0);
    page.scrolls.length = 0;
    standStill(page);
    glide(page, 1);
    standStill(page);
    page.runTimers(200);
    assert.strictEqual(sp._isFollowPaused(), true);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('nor with the video closed', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    glide(page, 10);
    keydown(page.docEv, 'ArrowRight');
    timeupdate(page, 6.0);
    page.scrolls.length = 0;
    sp.hide();
    standStill(page);
    page.runTimers(200);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('the wait for a page at rest is one at a time, ends with the player, and is none in a hidden tab', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    glide(page, 10);
    page.player().emit('play');
    timeupdate(page, 1.25);
    glide(page, 10);
    timeupdate(page, 1.5);
    assert.strictEqual(page.pending(200).length, 1);
    sp.destroy();
    assert.deepStrictEqual(page.pending(200), []);

    const hidden = opened().page;
    hidden.document.hidden = true;
    timeupdate(hidden, 1.0);
    assert.deepStrictEqual(hidden.pending(200), []);
  });

  it('the splitter let go in a paused video brings the row back at once', () => {
    // With no more time told, nothing else would.
    const { page } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.player().emit('pause');
    press(page, 300);
    glide(page, 5);
    page.scrolls.length = 0;
    page.docEv.dispatch('pointerup', { pointerId: 7 });
    page.runRafs();
    page.runRafs();
    assert.strictEqual(page.scrolls.length, 1);
  });

  it("a seek within the row makes the scroll to it again, if the viewer had broken that off", () => {
    const { page, sp } = opened();
    timeupdate(page, 6.0);
    glide(page, 5);
    keydown(page.docEv, 'ArrowRight');
    page.runTimers(1000);
    page.rest();
    timeupdate(page, 11.0);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 2);
  });

  it("a phone turned in the middle of one of Follow's scrolls is sent to the row again", () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    // The page is laid out anew, and the scroll breaks off where it is.
    page.window.scrollY = 120;
    page.winEv.dispatch('resize');
    assert.strictEqual(page.scrolls.length, 2);
    page.winEv.dispatch('scroll');
    page.arrive();
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
    page.scrollTo(900);
    page.winEv.dispatch('resize');
    assert.strictEqual(sp._isFollowPaused(), true, 'but not one in the hands of the viewer');
    assert.strictEqual(page.scrolls.length, 2);
  });

  it("the page the browser moves as a phone is turned is not in the viewer's hands either", () => {
    const { page, sp } = opened();
    // The video is on its way there, so Follow has nowhere to scroll yet.
    page.grid.dispatch('click', { target: page.cells.uk[6000].label });
    page.winEv.dispatch('resize');
    page.runRafs();
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), false, 'the frame the text is laid out in');
    page.winEv.dispatch('resize');
    page.runRafs();
    page.scrollTo(700);
    assert.strictEqual(sp._isFollowPaused(), false, 'nor by another size a frame later');
    page.runRafs();
    page.scrollTo(500);
    assert.strictEqual(sp._isFollowPaused(), true, "after that, a scroll is the viewer's");
  });

  it('nor one with the video closed', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    sp.hide();
    page.scrollTo(900);
    standStill(page);
    page.winEv.dispatch('resize');
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('a wheel or a finger over the help sheet moves no page that Follow scrolls beneath it', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.root.classList.add('help-sheet-open');
    page.winEv.dispatch('wheel', { deltaY: 40 });
    page.winEv.dispatch('touchmove');
    assert.strictEqual(page.winEv.count('scrollend'), 1, 'the scroll is guarded as before');
    page.arrive();
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('asked for with the page at rest, the scroll to the row is the viewer\'s to break off', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.scrollTo(900);
    page.now += 300;
    page.player().emit('play');
    glide(page, 5);
    page.winEv.dispatch('scrollend');
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('with the page there, a finger lets go only once it moves the page', () => {
    // A tap is told as a move too, and an older Safari guards for a whole second.
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.window.scrollY = page.scrolls[0][0].top;
    page.winEv.dispatch('scroll');
    page.winEv.dispatch('touchmove');
    assert.strictEqual(sp._isFollowPaused(), false);
    page.window.scrollY -= 5;
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('with no scroll of its own under way, the wheel alone pauses nothing', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.winEv.dispatch('wheel', { deltaY: -120 });
    assert.strictEqual(sp._isFollowPaused(), false, 'over a list with a scroll of its own, say');
  });

  it('a row that begins while the page is still moving after the guard waits for it to stop', () => {
    // The scroll bar, dragged: nothing but the page's place tells of it.
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.runTimers(1000);
    const drag = () => { page.window.scrollY += 30; page.winEv.dispatch('scroll'); page.runRafs(); };
    for (let n = 0; n < 200; n++) drag();
    timeupdate(page, 3.5);
    assert.strictEqual(page.scrolls.length, 1);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[3000], 'the row is marked all the same');
    drag();
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('and is followed once a long scroll of its own is over', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.runTimers(1000);
    page.window.scrollY = 90;
    page.runRafs();
    timeupdate(page, 3.5);
    assert.strictEqual(page.scrolls.length, 1);
    page.arrive();
    timeupdate(page, 3.75);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 2);
  });

  it('a scroll of the viewer not told of yet is not undone', () => {
    // WebKit moves the page with the wheel, and tells of it with the next frame.
    const { page, sp } = opened();
    page.env.said = words(page, 540);
    timeupdate(page, 1.0);
    page.arrive();
    timeupdate(page, 1.25);
    page.window.scrollY = 900;
    timeupdate(page, 1.5);
    assert.strictEqual(page.scrolls.length, 1);
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a move of the page never told of holds it up for one step of the voice, not for good', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    page.window.scrollY = 120;
    page.env.said = words(page, 1200);
    timeupdate(page, 1.25);
    timeupdate(page, 1.5);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('the end of the scroll before it, told once its own has begun, is not its own', () => {
    // The viewer scrolls away, and plays: Firefox tells of that end before the
    // page has moved, WebKit under load once it has.
    for (const moved of [0, 4]) {
      const { page, sp } = opened();
      timeupdate(page, 1.0);
      page.window.scrollY -= moved;
      page.winEv.dispatch('scroll');
      page.winEv.dispatch('scrollend');
      page.runRafs();
      page.runRafs();
      page.window.scrollY -= 12;
      page.winEv.dispatch('scroll');
      page.runRafs();
      assert.strictEqual(sp._isFollowPaused(), false);
      page.arrive();
      assert.strictEqual(sp._isFollowPaused(), false);
      page.scrollTo(900);
      assert.strictEqual(sp._isFollowPaused(), true, 'and its own did end the guard');
    }
  });

  it('in a tab hidden with the page on its way, it waits to be looked at again', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.window.scrollY = 90;
    page.winEv.dispatch('scroll');
    // No frames are drawn there, and the scroll stands with them.
    page.runTimers(1000);
    assert.strictEqual(sp._isFollowPaused(), false);
    page.runRafs();
    page.arrive();
    assert.strictEqual(sp._isFollowPaused(), false);
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a page still being scrolled when the guard runs out is judged where it stops', () => {
    // Chromium takes 1.5s over a long scroll.
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.window.scrollY = page.scrolls[0][0].top + 90;
    page.runTimers(1000);
    for (let n = 0; n < 90; n++) {
      page.window.scrollY -= 1;
      page.winEv.dispatch('scroll');
      page.runRafs();
    }
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('sent back to where it stands, a page on its way elsewhere is there at once', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.cells.uk[3000].rect = IN_THE_MIDDLE;
    timeupdate(page, 3.5);
    page.winEv.dispatch('scrollend');
    page.window.scrollY = 110;
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true, "the viewer's scroll is theirs from its first step");
  });

  it('or once the guard runs out, where the end of a scroll is not told', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.window.scrollY = 700;
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false);
    page.runTimers(1000);
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('a page that stopped as near as the screen lets it is still its own', () => {
    // A position is rounded to the screen's own pixels.
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.scrollTo(page.scrolls[0][0].top - 0.67);
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('a page that ends before the row can stand in the middle did stop where it was sent', () => {
    const { page, sp } = opened();
    page.root.scrollHeight = 1000;
    page.cells.uk[1000].rect = { top: 800, height: 40 };
    timeupdate(page, 1.0);
    page.arrive();
    assert.strictEqual(page.window.scrollY, 200);
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it("a row reached within the guard keeps its scroll's guard: the earlier scroll's timer does not end it", () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    const earlier = page.pending(1000);
    timeupdate(page, 3.5);
    earlier.filter((t) => !t.cleared).forEach((t) => { t.ran = true; t.fn(); });
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false, 'the second smooth scroll is still its own');
    page.arrive();
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.winEv.count('scrollend'), 0, 'no listener of an earlier scroll is left behind');
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it("nor does a look at the page that the earlier scroll's end had begun", () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.winEv.dispatch('scrollend');
    timeupdate(page, 3.5);
    page.rest();
    assert.strictEqual(sp._isFollowPaused(), false);
    page.arrive();
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('play resumes it and scrolls back to the current row; pause pauses it', () => {
    const { page, sp } = opened();
    timeupdate(page, 3.5);
    page.arrive();
    page.scrollTo(900);
    standStill(page);
    page.player().emit('play');
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 2);
    page.player().emit('pause');
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it('play and pause while closed leave it alone', () => {
    const { page, sp } = opened();
    sp.hide();
    page.player().emit('pause');
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('focusing a cell text pauses it and the player', () => {
    const { page, sp } = opened();
    const text = page.cells.uk[1000].text;
    page.grid.dispatch('focusin', { target: text });
    assert.strictEqual(sp._isFollowPaused(), true);
    assert.deepStrictEqual(page.player().calls, [['pause']]);
  });

  it('focusing anything else, or while closed, does nothing', () => {
    const { page, sp } = opened();
    page.grid.dispatch('focusin', { target: page.cells.uk[1000].label });
    page.grid.dispatch('focusin', { target: {} });
    assert.strictEqual(sp._isFollowPaused(), false);
    sp.hide();
    page.grid.dispatch('focusin', { target: page.cells.uk[1000].text });
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('Enter in a cell text leaves it, resumes Follow and plays', () => {
    const { page, sp } = opened();
    const text = page.cells.uk[1000].text;
    page.grid.dispatch('focusin', { target: text });
    assert.strictEqual(keydown(page.grid, 'Enter', { target: text }), true);
    assert.strictEqual(text.blurred, 1);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.deepStrictEqual(page.player().calls, [['pause'], ['play']]);
  });

  it('Enter while composing, another key, or outside a cell text does nothing', () => {
    const { page } = opened();
    const text = page.cells.uk[1000].text;
    assert.strictEqual(keydown(page.grid, 'Enter', { target: text, isComposing: true }), false);
    assert.strictEqual(keydown(page.grid, 'Enter', { target: text, keyCode: 229 }), false);
    assert.strictEqual(keydown(page.grid, 'a', { target: text }), false);
    assert.strictEqual(keydown(page.grid, 'Enter', { target: page.cells.uk[1000].label }), false);
    assert.deepStrictEqual(page.player().calls, []);
  });
});

describe('a click in the grid', () => {
  const click = (page, target) => page.grid.dispatch('click', { target });

  it('on a timecode label seeks to its cell', () => {
    const { page } = opened();
    click(page, page.cells.uk[3000].label);
    click(page, page.cells.en[4000].label);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 3], ['setCurrentTime', 4]]);
  });

  it('anywhere on an EN cell but its text seeks; a UK cell needs its label', () => {
    const { page } = opened();
    click(page, page.cells.en[6500]);
    click(page, page.cells.uk[6000]);
    click(page, page.cells.en[6500].text);
    click(page, page.cells.uk[6000].text);
    click(page, page.grid);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 6.5]]);
  });

  it('a cell with no time, or no player, does nothing', () => {
    const { page } = opened();
    page.cells.en[1000].dataset.msStart = 'x';
    click(page, page.cells.en[1000]);
    assert.deepStrictEqual(page.player().calls, []);
    const closed = started().page;
    assert.doesNotThrow(() => click(closed, closed.cells.en[1000]));
  });

  it('re-engages Follow without scrolling to the old row', () => {
    const { page, sp } = opened();
    page.winEv.dispatch('scroll');
    click(page, page.cells.en[4000]);
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('nor to the words left behind, which the player tells of until the seek has landed', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    page.scrollTo(3000);
    standStill(page);
    click(page, page.cells.en[4000]);
    page.env.said = words(page, 540);
    timeupdate(page, 1.25);
    timeupdate(page, 1.5);
    assert.deepStrictEqual(page.scrolls, []);
    timeupdate(page, 4.0);
    assert.deepStrictEqual(page.scrolls, [[{ top: 130, behavior: 'smooth' }]], 'the row it lands in');
  });

  it('and within one row, words out of sight are followed as soon as it has landed', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 2.5);
    page.scrollTo(3000);
    standStill(page);
    click(page, page.cells.en[1000]);
    page.env.said = words(page, 540);
    timeupdate(page, 2.75);
    assert.deepStrictEqual(page.scrolls, []);
    timeupdate(page, 1.0);
    assert.deepStrictEqual(page.scrolls, [[{ top: 110, behavior: 'smooth' }]]);
  });

  it('nor to the row the old time goes on into, which is not marked either', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 2.9);
    page.marked.length = 0;
    click(page, page.cells.en[6500]);
    timeupdate(page, 3.1);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[1000]);
    assert.deepStrictEqual([page.marked, page.scrolls], [[], []]);
    timeupdate(page, 6.5);
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[6000]);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('nor to the row left behind, by a play before it has landed', () => {
    const { page, sp } = opened();
    timeupdate(page, 1.0);
    page.arrive();
    page.scrollTo(3000);
    standStill(page);
    click(page, page.cells.en[6500]);
    page.player().emit('play');
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 1, 'the one before the click');
    timeupdate(page, 6.5);
    assert.strictEqual(page.scrolls.length, 2);
  });

  it('a step back too small to tell from the old time going on is taken as made', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.1);
    page.scrollTo(3000);
    standStill(page);
    click(page, page.cells.en[1000]);
    page.env.said = words(page, 540);
    timeupdate(page, 1.2);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('a seek the player never makes holds Follow up for a second of the recording', () => {
    const { page } = opened();
    page.cells.uk[1000].rect = IN_THE_MIDDLE;
    timeupdate(page, 1.0);
    click(page, page.cells.en[6500]);
    page.env.said = words(page, 1200);
    timeupdate(page, 1.9);
    assert.strictEqual(page.scrolls.length, 0);
    timeupdate(page, 2.0);
    assert.strictEqual(page.scrolls.length, 1);
  });
});

describe('a click on a word of the original', () => {
  const click = (page, ms) => {
    page.env.wordMs = ms;
    page.grid.dispatch('click', { target: page.cells.en[1000] });
  };
  // The room under the bar is 280..800, and the words are 20 high.
  const IN_SIGHT = 300;
  const BELOW = 800;
  const ABOVE = 260;
  const TALL = { top: 500, height: 900 };
  const say = (page, seconds, { uk = IN_SIGHT, en }) => {
    page.env.said = words(page, uk);
    page.env.saidEn = words(page, en);
    timeupdate(page, seconds);
  };
  // The voice was in the last row, which stands in the middle of the room.
  function listening() {
    const { page, sp } = opened();
    page.cells.uk[6000].rect = IN_THE_MIDDLE;
    say(page, 6.6, { en: IN_SIGHT });
    assert.deepStrictEqual(page.scrolls, []);
    return { page, sp };
  }

  it('plays from the word', () => {
    const { page } = opened();
    click(page, 1700);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 1.7], ['play']]);
  });

  it('with the video hidden seeks to the cell, as a click beside the words does, and plays nothing', () => {
    const { page, sp } = opened();
    sp.hide();
    page.player().calls.length = 0;
    click(page, 1700);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 1]]);
  });

  it('that selected some of them, or ended a drag over them, does nothing', () => {
    const { page } = opened();
    for (const ms of [1700, null]) {
      page.env.selected = '';
      page.grid.dispatch('mousedown');
      page.env.selected = 'the state';
      click(page, ms);
    }
    assert.deepStrictEqual(page.player().calls, []);
    page.grid.dispatch('click', { target: page.cells.en[1000].label });
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 1]], 'a label cannot be selected');
  });

  it('that finds them selected already plays from the word: the browser drops a selection after the click', () => {
    const { page } = opened();
    page.env.selected = 'the state';
    page.grid.dispatch('mousedown');
    click(page, 1700);
    assert.deepStrictEqual(page.player().calls, [['setCurrentTime', 1.7], ['play']]);
  });

  it('leaves the page where the reader is, though the translation is out of sight', () => {
    const { page } = listening();
    click(page, 1700);
    page.player().emit('play');
    say(page, 1.7, { uk: 2000, en: IN_SIGHT });
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[1000]);
    say(page, 3.1, { uk: 2000, en: IN_SIGHT });
    assert.strictEqual(currentCell(page, 'uk'), page.cells.uk[3000]);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('until the voice goes out of sight: then Follow takes over', () => {
    const { page, sp } = listening();
    page.cells.uk[1000].rect = TALL;
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    assert.deepStrictEqual(page.scrolls, []);
    say(page, 2.2, { uk: 700, en: BELOW });
    assert.strictEqual(sp._isFollowPaused(), false);
    // The words' centre 710 + scrollY 100, less the room's 540.
    assert.deepStrictEqual(page.scrolls, [[{ top: 270, behavior: 'smooth' }]]);
    page.arrive();
    say(page, 2.4, { uk: 720, en: 2000 });
    assert.strictEqual(page.scrolls.length, 1, 'once: from here on it keeps the translation in sight');
  });

  it('which the end of the subtitle above is not, though heard in the moment before the word', () => {
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: ABOVE });
    assert.deepStrictEqual([page.scrolls, sp._isFollowPaused()], [[], true]);
    say(page, 1.9, { en: IN_SIGHT });
    say(page, 2.2, { en: BELOW });
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('nor is a subtitle with a line of it in the room, be it in one paragraph or over two', () => {
    const { page } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    [[BELOW - 1], [ABOVE + 1], [IN_SIGHT, 2000], [-900, IN_SIGHT]].forEach((tops, n) => {
      page.env.saidEn = tops.map((top) => words(page, top));
      timeupdate(page, 1.8 + n / 10);
      assert.deepStrictEqual(page.scrolls, [], String(tops));
    });
  });

  it('at once, where the voice is found below the room', () => {
    const { page } = listening();
    click(page, 1700);
    say(page, 1.7, { en: BELOW });
    assert.strictEqual(page.scrolls.length, 1);
  });

  it("and once it is taken back above by the player's own controls", () => {
    const { page } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    say(page, 1.1, { en: ABOVE });
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('while no words have a place there is nothing to look for', () => {
    const { page } = listening();
    click(page, 1700);
    page.env.said = page.env.saidEn = [];
    timeupdate(page, 1.7);
    timeupdate(page, 3.1);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('and once the words are gone from the page', () => {
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    page.env.said = page.env.saidEn = [];
    timeupdate(page, 1.9);
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('is not undone by the old time, which the player tells until the seek has landed', () => {
    const { page } = listening();
    click(page, 1700);
    say(page, 6.8, { uk: 2000, en: 2000 });
    say(page, 1.7, { en: IN_SIGHT });
    assert.deepStrictEqual(page.scrolls, []);
  });

  it('nor by the guard of a scroll the viewer had taken the page out of', () => {
    const { page } = opened();
    say(page, 1.0, { en: IN_SIGHT });
    page.window.scrollY = 700;
    page.winEv.dispatch('scroll');
    click(page, 3200);
    page.runTimers(1000);
    page.rest();
    say(page, 3.2, { uk: 900, en: 900 });
    say(page, 3.4, { uk: 1500, en: 1500 });
    assert.strictEqual(page.scrolls.length, 2, 'the voice went out of sight, and Follow took over');
  });

  it('nor by the rest of a flick, clicked with the page still gliding', () => {
    const { page } = listening();
    flick(page, 10, 4);
    click(page, 1700);
    flick(page, 20);
    say(page, 1.7, { en: 400 });
    assert.deepStrictEqual(page.scrolls, []);
    standStill(page);
    say(page, 2.2, { en: 2000 });
    assert.strictEqual(page.scrolls.length, 1, 'the voice went out of sight, and Follow took over');
  });

  it('but a page that goes on moving for longer than any glide is the reader\'s', () => {
    const { page, sp } = listening();
    glide(page, 10);
    click(page, 1700);
    glide(page, 60);
    say(page, 1.7, { uk: 3000, en: 3000 });
    glide(page, 40);
    standStill(page);
    say(page, 2.2, { uk: 3000, en: 3000 });
    assert.deepStrictEqual([page.scrolls, sp._isFollowPaused()], [[], true]);
  });

  it('nor by a time told late, once the video is hidden', () => {
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    sp.hide();
    page.env.said = page.env.saidEn = [];
    timeupdate(page, 1.9);
    assert.deepStrictEqual(page.scrolls, []);
  });

  it("gives way to the viewer's own scroll: Follow then waits to be asked", () => {
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    page.scrollTo(900);
    say(page, 2.2, { uk: 3000, en: 3000 });
    assert.deepStrictEqual(page.scrolls, []);
    standStill(page);
    page.player().emit('play');
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 1);
  });

  it('nor is its own play such an asking, told only once the video has buffered', () => {
    const { page, sp } = listening();
    click(page, 1700);
    page.now += 300;
    glide(page, 10);
    page.now += 300;
    page.player().emit('play', { waitedMs: 740 });
    say(page, 1.7, { uk: 3000, en: 3000 });
    assert.deepStrictEqual([page.scrolls, sp._isFollowPaused()], [[], true]);
  });

  it('which a frame too early looks like the voice gone out of sight', () => {
    // WebKit moves the page with the wheel, and tells of it with the next frame.
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    page.window.scrollY = 900;
    say(page, 2.2, { uk: 3000, en: 3000 });
    page.winEv.dispatch('scroll');
    assert.deepStrictEqual([page.scrolls, sp._isFollowPaused()], [[], true]);
  });

  it("gives way to a pause and play of the reader's own", () => {
    const { page, sp } = listening();
    click(page, 1700);
    page.player().emit('play');
    say(page, 1.7, { en: IN_SIGHT });
    assert.strictEqual(sp._isFollowPaused(), true, 'held');
    page.player().emit('pause');
    page.player().emit('play');
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('gives way to a phone turned, which takes the text from under the reader', () => {
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    page.winEv.dispatch('resize');
    assert.strictEqual(sp._isFollowPaused(), true, "a phone's toolbar tells of a resize as well");
    page.window.innerWidth = 844;
    page.winEv.dispatch('resize');
    assert.strictEqual(sp._isFollowPaused(), false);
    // The page stood past the end of the shorter text, and the browser moves it.
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('also before the video has got to the word', () => {
    const { page, sp } = listening();
    click(page, 6200);
    page.window.innerWidth = 844;
    page.winEv.dispatch('resize');
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), false);
  });

  it('but a page the reader has scrolled stays theirs with the phone turned', () => {
    const { page, sp } = listening();
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    page.scrollTo(900);
    page.window.innerWidth = 844;
    page.winEv.dispatch('resize');
    assert.strictEqual(sp._isFollowPaused(), true);
  });

  it("does not end in the middle of a scroll of Follow's own: that is no ask of the reader's", () => {
    // Away by a key in the middle of it, from a word clicked there.
    const { page, sp } = opened();
    say(page, 6.0, { uk: 2000, en: 2000 });
    glide(page, 5, 20);
    click(page, 1700);
    say(page, 1.7, { uk: 3000, en: 3000 });
    glide(page, 20, -20);
    page.runTimers(1000);
    page.rest();
    standStill(page);
    say(page, 2.2, { uk: 3000, en: 3000 });
    assert.deepStrictEqual([page.scrolls.length, sp._isFollowPaused()], [1, true]);
  });

  it('nor is the page held for good by a word such a scroll then takes out of sight', () => {
    const { page, sp } = opened();
    say(page, 6.0, { uk: 2000, en: 2000 });
    click(page, 1700);
    say(page, 1.7, { en: IN_SIGHT });
    page.arrive();
    say(page, 1.9, { uk: ABOVE, en: ABOVE });
    assert.deepStrictEqual([page.scrolls.length, sp._isFollowPaused()], [2, false]);
  });

  it('gives way to a seek of any other kind', () => {
    const { page } = listening();
    page.cells.uk[1000].rect = TALL;
    click(page, 1700);
    keydown(page.docEv, 'ArrowLeft');
    say(page, 1.6, { uk: 700, en: IN_SIGHT });
    assert.strictEqual(page.scrolls.length, 1, 'the new words are scrolled to, in sight or not');
    page.arrive();
    say(page, 1.8, { uk: 720, en: 2000 });
    assert.strictEqual(page.scrolls.length, 1, 'and it is the translation that is kept in sight');
  });

  it('a refused play is logged, not thrown', async () => {
    const { page } = opened({ player: { playRejects: true } });
    await withWarnings(page, async () => { click(page, 1700); await flush(); });
    assert.strictEqual(page.warnings.length, 1);
  });
});

describe('keyboard', () => {
  const press1 = (page, key) => keydown(page.docEv, key);

  it('Space and k play a paused player and pause a playing one', async () => {
    const { page } = opened();
    assert.strictEqual(press1(page, ' '), true);
    await flush();
    page.player().paused = false;
    press1(page, 'k');
    await flush();
    assert.deepStrictEqual(page.player().calls, [['play'], ['pause']]);
  });

  it('a refused play is logged, not toasted', async () => {
    const { page } = opened({ player: { getPausedRejects: true } });
    await withWarnings(page, async () => { press1(page, ' '); await flush(); });
    assert.strictEqual(page.warnings[0][0], '[SyncPlayer] togglePlayPause:');
    assert.deepStrictEqual(page.toasts, []);
  });

  it('arrows and j/l step 5s, never below 0', () => {
    const { page } = opened();
    timeupdate(page, 3);
    page.player().calls.length = 0;
    assert.strictEqual(press1(page, 'ArrowRight'), true);
    press1(page, 'l');
    press1(page, 'ArrowLeft');
    press1(page, 'j');
    assert.deepStrictEqual(page.player().calls.map((c) => c[1]), [8, 8, 0, 0],
      'steps from the last reported position, not the last seek');
  });

  it('Escape hides the player', () => {
    const { page, sp } = opened();
    assert.strictEqual(press1(page, 'Escape'), true);
    assert.strictEqual(sp.isOpen(), false);
  });

  it('other keys are left alone', () => {
    const { page } = opened();
    assert.strictEqual(press1(page, 'x'), false);
  });

  it('Space yields to any control in focus; arrows and Escape only to text entry', async () => {
    const { page, sp } = opened();
    page.document.activeElement = fakeEl({ tagName: 'BUTTON' });
    assert.strictEqual(press1(page, ' '), false);
    assert.strictEqual(press1(page, 'ArrowRight'), true);
    for (const el of [fakeEl({ tagName: 'INPUT' }), fakeEl({ tagName: 'TEXTAREA' }), (() => { const e = fakeEl(); e.setAttribute('contenteditable', ''); return e; })()]) {
      page.document.activeElement = el;
      assert.strictEqual(press1(page, 'ArrowRight'), false);
      assert.strictEqual(press1(page, 'Escape'), false);
    }
    page.document.activeElement = fakeEl({ tagName: 'SELECT' });
    assert.strictEqual(press1(page, 'k'), false);
    assert.strictEqual(press1(page, 'Escape'), true);
    assert.strictEqual(sp.isOpen(), false);
  });

  // A finding's row: pressed with Enter, so that Space after a click on it
  // plays what it points at instead of pressing it once more.
  it('Space and k play from a control that leaves them to the player', async () => {
    const { page } = opened();
    const row = fakeEl({ tagName: 'BUTTON' });
    row.setAttribute('data-player-keys', '');
    page.document.activeElement = row;
    assert.strictEqual(press1(page, ' '), true);
    await flush();
    page.player().paused = false;
    assert.strictEqual(press1(page, 'k'), true);
    await flush();
    assert.deepStrictEqual(page.player().calls, [['play'], ['pause']]);
  });

  it('does nothing while the player is closed', () => {
    const { page } = started();
    assert.strictEqual(press1(page, ' '), false);
    assert.strictEqual(press1(page, 'Escape'), false);
  });
});

describe('the splitter', () => {
  it('drags from the rendered height in vh of the window, one write per frame', () => {
    const { page, sp } = opened();
    assert.strictEqual(press(page, 300), true);
    assert.ok(page.handle.classList.contains('dragging'));
    assert.ok(page.body.classList.contains('sync-player-resizing'));
    assert.deepStrictEqual(page.handle.captured, [7]);
    // Bar 200px of 800 = 25vh; +80px = +10vh.
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 340 });
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    assert.strictEqual(page.css('--sync-player-h'), '', 'written on the next frame');
    assert.strictEqual(page.rafs.length, 1);
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '35vh');
    assert.strictEqual(sp.isOpen(), true);
  });

  it('clamps to 25..75vh, and to 22vh on a narrow window', () => {
    const { page } = opened();
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 5000 });
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '75vh');
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: -5000 });
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '25vh');
    const narrow = opened({ innerWidth: 700 }).page;
    press(narrow, 300);
    narrow.docEv.dispatch('pointermove', { pointerId: 7, clientY: -5000 });
    narrow.runRafs();
    assert.strictEqual(narrow.css('--sync-player-h'), '22vh');
  });

  it('release ends the drag, saves the size and re-engages Follow', () => {
    const { page, sp } = opened();
    timeupdate(page, 3.5);
    page.arrive();
    page.scrollTo(900);
    assert.strictEqual(sp._isFollowPaused(), true);
    standStill(page);
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    page.docEv.dispatch('pointerup', { pointerId: 7 });
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) assert.strictEqual(page.docEv.count(type), 0, type);
    assert.ok(!page.handle.classList.contains('dragging'));
    assert.ok(!page.body.classList.contains('sync-player-resizing'));
    assert.deepStrictEqual(page.handle.captured, []);
    assert.deepStrictEqual(page.saved(), { open: true, lastTime: 3500, barHeightVh: 35 });
    assert.strictEqual(sp._isFollowPaused(), false);
    assert.strictEqual(page.scrolls.length, 1, 'not before the new size is laid out');
    page.runRafs();
    page.runRafs();
    assert.strictEqual(page.scrolls.length, 2, 'snaps back to the current row');
  });

  it("the page's own scroll and scrollend around the release leave the snap guarded", () => {
    const { page, sp } = opened();
    timeupdate(page, 3.5);
    page.runTimers();
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    page.docEv.dispatch('pointerup', { pointerId: 7 });
    page.runRafs();
    page.winEv.dispatch('scroll');
    page.winEv.dispatch('scrollend');
    page.runRafs();
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false, 'the snap is still scrolling');
  });

  it('the page scrolling under a resized bar pauses nothing, until the frame after the release', () => {
    const { page, sp } = opened();
    press(page, 300);
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false, 'mid-drag');
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    page.docEv.dispatch('pointerup', { pointerId: 7 });
    assert.strictEqual(page.css('--sync-player-h'), '35vh', 'the last size is written on release');
    page.runRafs();
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), false, 'the frame the new size is laid out in');
    page.runRafs();
    page.now += 250;
    page.winEv.dispatch('scroll');
    assert.strictEqual(sp._isFollowPaused(), true, "after that, a scroll is the viewer's");
  });

  it('a press released without a move writes no size', () => {
    const { page } = opened();
    press(page, 300);
    page.docEv.dispatch('pointerup', { pointerId: 7 });
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '');
  });

  it('the saved size comes back on the next visit', () => {
    const { page, sp } = opened();
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    page.docEv.dispatch('pointercancel', { pointerId: 7 });
    sp.destroy();
    assert.strictEqual(page.css('--sync-player-h'), '');
    sp.init('T', 'main');
    assert.strictEqual(page.css('--sync-player-h'), '35vh');
    const reloaded = started({ storage: page.storage }).page;
    assert.strictEqual(reloaded.css('--sync-player-h'), '35vh');
  });

  it('a second drag starts from the size the first one left', () => {
    const { page } = opened();
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    page.docEv.dispatch('pointerup', { pointerId: 7 });
    press(page, 0);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 40 });
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '40vh');
  });

  it('ignores other pointers and buttons', () => {
    const { page } = opened();
    assert.strictEqual(press(page, 300, { button: 2 }), false);
    assert.strictEqual(page.docEv.count('pointermove'), 0);
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 8, clientY: 900 });
    assert.strictEqual(page.rafs.length, 0);
    page.docEv.dispatch('pointerup', { pointerId: 8 });
    assert.strictEqual(page.docEv.count('pointermove'), 1, 'still dragging');
  });

  it('a press while a lost drag is in flight replaces it', () => {
    const { page } = opened();
    press(page, 300);
    press(page, 300, { pointerId: 9 });
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) assert.strictEqual(page.docEv.count(type), 1, type);
    page.docEv.dispatch('pointermove', { pointerId: 9, clientY: 380 });
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '35vh');
  });

  it('does nothing before init, and a frame after destroy writes nothing', () => {
    const page = fakePage();
    const sp = build(page);
    sp.init('T', 'main');
    sp.show();
    press(page, 300);
    page.docEv.dispatch('pointermove', { pointerId: 7, clientY: 380 });
    sp.destroy();
    page.runRafs();
    assert.strictEqual(page.css('--sync-player-h'), '');
  });
});
