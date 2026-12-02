const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const { indexHtml, loadedScripts, spaSources, sourcesMentioning } = require(path.join(ROOT, 'tests', 'spa_sources'));
const { createBurnDriver } = require(path.join(ROOT, 'site', 'js', 'burn_driver.js'));
const BURN_VIDEO = require(path.join(ROOT, 'site', 'js', 'burn_video.js'));
const ZIP_READER = require(path.join(ROOT, 'site', 'js', 'burn_artifact.js'));

// The page reaches the driver from handlers (a click, a key, a route change)
// and from translatePage(), so a page that stops making the instance throws
// only there: the export control goes dead with an error in the console, and
// no boot check sees it.

const MODULE = 'js/burn_driver.js';
const SRC = fs.readFileSync(path.join(ROOT, 'site', MODULE), 'utf8');
const TAG = '<script src="js/burn_driver.js"></script>';

const PAGE_ENTRY_POINTS = [
  'burnBelowChoice', 'burnBelowRenderFor', 'burnFullVideo', 'burnMakeHover',
  'clipPanelDragStart', 'closeClipPanel',
  'createClip', 'downloadSrt', 'keepBurnBelow', 'onBurnDocumentClick', 'onBurnKeydown',
  'onClipInput', 'openClipPanel', 'placeClipPanel', 'refreshBurnHistory',
  'resumeBurnWatch', 'retranslateBurnPanel', 'setBurnBelow', 'setBurnFollowing',
  'setClipFromPlayer', 'stopBurnTimer', 'syncBurnFollowing', 'toggleExportMenu',
  'updateExportUi', 'videoItemAction'];

// Reached by the Node suites only (here and tests/test_spa_cache.js).
const SUITE_STEPS = [
  'advanceBurnDownload', 'armBurnFollowing', 'burnElapsedMinutes',
  'closeExportMenu', 'downloadBurned', 'extractBurnedMp4', 'getWatch',
  'moveClipPanel', 'onBurnFinished', 'openExportMenu', 'renderBurnProgress',
  'saveMp4', 'showBurnError', 'startBurn'];

function appScriptAt(html) {
  return html.lastIndexOf('\n<script>\n', html.indexOf('\nvar SPA = {};\n'));
}
function instanceScript(html) {
  const start = html.indexOf(TAG) + TAG.length;
  return html.slice(start, html.indexOf('</script>', start));
}

function withoutComments(text) {
  const [head, ...rest] = text.split('<!--');
  const uncommented = head + rest.map((part) => {
    const end = part.indexOf('-->');
    return end === -1 ? '' : part.slice(end + 3);
  }).join('');
  return uncommented.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
}

const TEXT = {
  'burn.elapsed': '{min} min elapsed',
  'burn.estimate_soft': 'about {min} min to go',
  'burn.step_of': 'Step {n} of {total}: {step}',
  'burn.step.prepare': 'Preparing',
  'burn.step.fetch': 'Fetching',
  'burn.step.render': 'Burning',
  'burn.step.upload': 'Uploading',
  'burn.failed_step': 'Stopped while {step}',
  'burn.wrong_lang': 'Previewing {lang}',
  'burn.pending_title': '{n} {word}',
  'export.srt_failed': 'No subtitle file ({status})',
  'burn.download_failed': 'Download failed ({status})',
  'burn.saved': 'Saved {name}',
};

const IDS = ['btn-export', 'export-menu', 'export-video', 'btn-burn-video',
  'burn-item-label', 'burn-track', 'burn-step', 'burn-elapsed', 'burn-eta',
  'burn-run-link', 'burn-error', 'view-preview', 'burn-make', 'burn-make-menu',
  'btn-burn-full', 'btn-burn-clip', 'export-history', 'burn-history-spinner',
  'burn-history-note', 'burn-history-list', 'clip-panel', 'clip-start',
  'clip-end', 'clip-problem', 'btn-clip-create', 'prefs-menu', 'freshness-bar',
  'burn-below', 'burn-below-detail'];
const HIDDEN_AT_START = ['export-menu', 'burn-track', 'burn-run-link', 'burn-error',
  'burn-make-menu', 'burn-history-spinner', 'burn-history-note',
  'burn-history-list', 'clip-panel', 'clip-problem'];

function fakeElement(page, id) {
  let text = '';
  let markup = '';
  let hidden = false;
  const el = {
    id, tagName: 'DIV', className: '', style: {}, attrs: {}, children: [],
    value: '', disabled: false, title: '', href: '', download: '', type: '',
    clicks: 0, offsetWidth: 0, offsetHeight: 0, byCss: {}, owns: [],
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    appendChild(c) { this.children.push(c); return c; },
    querySelector(sel) { return this.byCss[sel] || null; },
    click() { this.clicks++; },
    focus() { page.document.activeElement = this; },
    contains(node) { return node === this || this.owns.includes(node); },
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
  };
  Object.defineProperty(el, 'textContent', { get: () => text, set: (v) => { text = String(v); } });
  Object.defineProperty(el, 'innerHTML', {
    get: () => markup,
    set: (v) => { markup = String(v); el.children.length = 0; if (markup) el.children.push({ html: markup }); },
  });
  Object.defineProperty(el, 'firstChild', { get: () => el.children[0] || null });
  Object.defineProperty(el, 'hidden', { get: () => hidden, set: (v) => { hidden = !!v; } });
  return el;
}

function fakePage() {
  const page = {
    els: {}, created: [], timers: [], toasts: [], confirms: [], fetches: [],
    listeners: [], store: new Map(), confirmAnswer: true, subsScale: '1',
    themeAttr: null, prefersDark: false, screen: { width: 1728, height: 1117 },
    preview: { talkId: 't', videoSlug: 'v', player: null, srtLang: 'uk', edits: {} },
    editSync: null,
    manifest: { talks: [{ id: 't', title: 'Ganesha Puja', videos: [{ slug: 'v', title: 'Talk, Cabella' }] }] },
    lang: 'en',
    user: { login: 'me' },
    token: 'tok',
    api: 'https://api.example/repos/o/r',
    repo: 'o/r',
    dispatchResult: () => Promise.resolve(),
    runs: [],
    job: {},
    artifacts: [],
    history: [],
    historyResult: null,
    respond: () => Promise.reject(new Error('no network in tests')),
    calls: { dispatch: [], listRuns: [], jobs: [], artifacts: [], history: [] },
    reads: [],
  };
  let nextTimer = 1;
  page.document = {
    activeElement: null,
    documentElement: { style: {}, getAttribute: (k) => (k === 'data-theme' ? page.themeAttr : null) },
    getElementById: (id) => page.els[id] || null,
    querySelector: () => null,
    createElement: (tag) => {
      const el = fakeElement(page, 'created');
      el.tagName = String(tag).toUpperCase();
      page.created.push(el);
      return el;
    },
  };
  page.window = {
    innerWidth: 1280,
    innerHeight: 720,
    setTimeout: (fn, ms) => { const id = nextTimer++; page.timers.push({ id, fn, ms }); return id; },
    clearTimeout: (id) => { page.timers = page.timers.filter((tm) => tm.id !== id); },
    getComputedStyle: () => ({ getPropertyValue: (p) => (p === '--preview-subs-scale' ? page.subsScale : '') }),
    matchMedia: (q) => ({ matches: /dark/.test(q) && page.prefersDark }),
    get screen() { return page.screen; },
    addEventListener: (type, fn) => page.listeners.push({ type, fn }),
    removeEventListener: (type, fn) => { page.listeners = page.listeners.filter((l) => l.type !== type || l.fn !== fn); },
  };
  page.storage = {
    getItem: (k) => (page.store.has(k) ? page.store.get(k) : null),
    setItem: (k, v) => { page.store.set(k, String(v)); },
    removeItem: (k) => { page.store.delete(k); },
  };
  IDS.forEach((id) => { page.els[id] = fakeElement(page, id); });
  HIDDEN_AT_START.forEach((id) => { page.els[id].hidden = true; });
  page.els['clip-panel'].owns = [page.els['clip-start'], page.els['clip-end'],
    page.els['clip-problem'], page.els['btn-clip-create']];
  page.meta = fakeElement(page, 'meta');
  page.els['export-video'].byCss['.export-item__meta'] = page.meta;

  const read = (name, value) => { page.reads.push(name); return value; };
  page.deps = {
    document: page.document,
    window: page.window,
    storage: page.storage,
    fetch: (url, opts) => { page.fetches.push({ url, opts }); return page.respond(url, opts); },
    previewState: () => read('previewState', page.preview),
    editSync: () => read('editSync', page.editSync),
    manifest: () => read('manifest', page.manifest),
    currentLang: () => read('currentLang', page.lang),
    t: (k) => read('t', k in TEXT ? TEXT[k] : 'T:' + k),
    pluralFor: (n, key) => read('pluralFor', key + '/' + n),
    showToast: (m) => { read('showToast'); page.toasts.push(m); },
    confirm: (o) => { read('confirm'); page.confirms.push(o); return Promise.resolve(page.confirmAnswer); },
    ghWriteUser: () => read('ghWriteUser', page.user),
    getAuthToken: () => read('getAuthToken', page.token),
    github: {
      api: () => read('api', page.api),
      repo: () => read('repo', page.repo),
      dispatchWorkflow: (api, token, workflow, ref, inputs) => {
        page.calls.dispatch.push({ api, token, workflow, ref, inputs });
        return page.dispatchResult();
      },
      listWorkflowRuns: (api, token, workflow) => {
        page.calls.listRuns.push({ api, token, workflow });
        return Promise.resolve(typeof page.runs === 'function' ? page.runs() : page.runs);
      },
      getRunJobs: (api, token, runId) => {
        page.calls.jobs.push({ api, token, runId });
        return Promise.resolve([typeof page.job === 'function' ? page.job() : page.job]);
      },
      listRunArtifacts: (api, token, runId) => {
        page.calls.artifacts.push({ api, token, runId });
        return Promise.resolve(page.artifacts);
      },
      listBurnRuns: (api, token, workflow, since) => {
        page.calls.history.push({ api, token, workflow, since });
        return page.historyResult ? page.historyResult() : Promise.resolve(page.history);
      },
    },
  };
  page.armed = () => page.timers.map((tm) => tm.ms);
  page.fire = (ms) => {
    const due = page.timers.filter((tm) => tm.ms === ms);
    page.timers = page.timers.filter((tm) => tm.ms !== ms);
    due.forEach((tm) => tm.fn());
  };
  page.lastDispatch = () => page.calls.dispatch[page.calls.dispatch.length - 1];
  return page;
}

function driverOn(page) {
  page.driver = createBurnDriver(page.deps);
  return page.driver;
}

function settle() {
  return new Promise((r) => setImmediate(r)).then(() => new Promise((r) => setImmediate(r)));
}

const STEPS = BURN_VIDEO.BURN_STEP_WEIGHTS.map((s) => s.name);
const iso = (ms) => new Date(ms).toISOString();

// Steps up to and including `through` completed, `running` in progress, the
// rest queued. `startedAgo` names when our first step began.
function jobAt(o) {
  const now = Date.now();
  const last = STEPS.indexOf(o.through);
  const steps = STEPS.map((name, i) => {
    if (i <= last) return { name, status: 'completed', conclusion: 'success', started_at: '' };
    if (name === o.running) return { name, status: 'in_progress', conclusion: null, started_at: '' };
    return { name, status: 'queued', conclusion: null, started_at: '' };
  });
  steps[0].started_at = iso(now - o.startedAgo);
  if (o.renderStartedAgo != null) steps[STEPS.indexOf('Start render')].started_at = iso(now - o.renderStartedAgo);
  if (o.failed) Object.assign(steps[STEPS.indexOf(o.failed)], { status: 'completed', conclusion: 'failure' });
  return Object.assign({ status: 'in_progress', conclusion: null, steps }, o.job || {});
}

// The run the dispatch is waiting for, named the way the workflow names it.
function runFor(page, id) {
  return { id, html_url: 'https://github.com/o/r/actions/runs/' + id,
           display_title: 'Ganesha Puja · ' + page.lastDispatch().inputs.request_id };
}

function savedWatch(over) {
  return JSON.stringify(Object.assign({ requestId: 'req-old-1', runId: 42,
    runUrl: 'https://github.com/o/r/actions/runs/42', startedAt: Date.now(),
    talkId: 't', videoSlug: 'v' }, over || {}));
}

// A successful run as the runs search returns it, its title the way the
// workflow's run-name builds it.
const TALK = '1993-09-19_Ganesha-Puja';
const SLUG = 'Talk';
function historyRun(id, over) {
  const o = Object.assign({ actor: 'me', scale: 100, clip: 'full', ageMs: 3600000 }, over || {});
  return {
    id, conclusion: 'success', created_at: iso(Date.now() - o.ageMs),
    html_url: 'https://github.com/o/r/actions/runs/' + id,
    display_title: ['Ganesha Puja — Talk', TALK + '/' + SLUG, o.actor, o.scale + '%', o.clip]
      .concat(o.below ? [o.below] : [], ['req-' + id.toString(36) + '-a']).join(' · '),
  };
}
function historyPage(runs) {
  const page = fakePage();
  page.preview = { talkId: TALK, videoSlug: SLUG, player: null, srtLang: 'uk', edits: {} };
  page.history = runs;
  return page;
}
function row(page, runId) {
  return page.els['burn-history-list'].children.find((li) => li.attrs['data-run'] === String(runId));
}
function rowPart(page, runId, cls) {
  const find = (el) => {
    if (!el || typeof el !== 'object') return null;
    if (String(el.className || '').split(/\s+/).includes(cls)) return el;
    for (const child of el.children || []) { const hit = find(child); if (hit) return hit; }
    return null;
  };
  return find(row(page, runId));
}

const ZIP = new Uint8Array(fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'streaming_artifact.zip')));

function bodyOf(bytes) {
  let sent = false;
  return {
    getReader: () => ({ read: () => {
      if (sent) return Promise.resolve({ done: true });
      sent = true;
      return Promise.resolve({ done: false, value: bytes });
    } }),
    cancel: () => Promise.resolve(),
  };
}

// ============================================================

describe('burn driver: wiring', () => {
  it('index.html loads the module as a classic script', () => {
    assert.ok(loadedScripts().some((s) => s.name === MODULE), 'index.html must load ' + MODULE);
    assert.ok(indexHtml().includes(TAG), 'a defer/async tag would change when the driver is defined');
  });

  it('makes the one instance right after the module, before the inline script whose handlers call it', () => {
    const html = indexHtml();
    const appScript = appScriptAt(html);
    assert.ok(appScript > -1, 'found the inline script that creates SPA');
    const made = html.indexOf('createBurnDriver(');
    assert.ok(html.indexOf(TAG) < made && made < appScript,
      'the instance has to exist before the inline script registers handlers that call it');
    assert.strictEqual(html.indexOf('createBurnDriver(', made + 1), -1, 'one instance, not two');
    assert.ok(instanceScript(html).includes('createBurnDriver('), 'the instance is made in the script right after the tag');
  });

  it('is the one source that declares the driver', () => {
    assert.deepStrictEqual(sourcesMentioning(/^function createBurnDriver\b/m), [MODULE]);
    assert.deepStrictEqual(sourcesMentioning(/\bfunction startBurn\b/), [MODULE]);
    assert.deepStrictEqual(sourcesMentioning(/\bvar burnWatch\b/), [MODULE]);
  });

  it('leaves SPA.* and the document listeners to the inline script, which creates SPA', () => {
    const html = indexHtml();
    const spaAt = html.indexOf('\nvar SPA = {};\n');
    assert.ok(spaAt > -1, 'the inline script creates SPA');
    assert.ok(html.indexOf('\nSPA.toggleExportMenu = toggleExportMenu;\n') > spaAt,
      'an entry point set before SPA exists is wiped by `var SPA = {}`');
    assert.ok(html.includes("\ndocument.addEventListener('keydown', onBurnKeydown);\n"));
    assert.ok(html.includes("\ndocument.addEventListener('click', onBurnDocumentClick);\n"));
    assert.ok(!/\bSPA\./.test(withoutComments(SRC)) && !/^\s*(window|document)\.addEventListener/m.test(SRC),
      'the module only declares, and reads the house dialog through deps.confirm');
  });

  it('asks the house dialog for confirmation, through SPA.confirm', () => {
    assert.ok(instanceScript(indexHtml()).includes('confirm: function(opts) { return SPA.confirm(opts); }'));
  });

  it('gives the page, as globals, exactly the entry points the rest of the app calls', () => {
    const html = indexHtml();
    const block = instanceScript(html);
    const aliased = [...block.matchAll(/^var (\w+) = burnDriver\.(\w+);$/gm)]
      .map((m) => { assert.strictEqual(m[1], m[2], 'an alias keeps its name'); return m[1]; }).sort();
    assert.deepStrictEqual(aliased, PAGE_ENTRY_POINTS);
    const others = spaSources().filter((s) => s.name !== MODULE)
      .map((s) => withoutComments(s.name === 'index.html' ? s.text.replace(block, '') : s.text)).join('\n');
    const exposed = Object.keys(createBurnDriver(fakePage().deps));
    const called = exposed.filter((n) => new RegExp('\\b' + n + '\\b').test(others)).sort();
    assert.deepStrictEqual(called, PAGE_ENTRY_POINTS);
  });
});

describe('burn driver: loading the module', () => {
  it('touches nothing of the page and declares only the factory', () => {
    const ctx = {};
    vm.runInNewContext(SRC, ctx);
    assert.deepStrictEqual(Object.keys(ctx).filter((k) => typeof ctx[k] === 'function').sort(),
      ['burnDriverLib', 'createBurnDriver']);
  });
});

describe('burn driver factory: the instance', () => {
  it('reads no dependency and touches no element while it is created', () => {
    const page = fakePage();
    const looked = [];
    page.document.getElementById = (id) => { looked.push(id); return page.els[id] || null; };
    driverOn(page);
    assert.deepStrictEqual(page.reads, []);
    assert.deepStrictEqual(looked, []);
    assert.deepStrictEqual(page.armed(), []);
  });

  it('exposes the page entry points and the steps the Node suites drive', () => {
    const driver = driverOn(fakePage());
    assert.deepStrictEqual(Object.keys(driver).sort(), PAGE_ENTRY_POINTS.concat(SUITE_STEPS).sort());
    for (const name of Object.keys(driver)) assert.strictEqual(typeof driver[name], 'function', name);
  });

  it('starts with no run followed, nothing busy and nothing listed', () => {
    const page = fakePage();
    const driver = driverOn(page);
    assert.strictEqual(driver.getWatch(), null);
    driver.updateExportUi();
    assert.strictEqual(page.els['burn-item-label'].textContent, 'T:export.video_make');
    assert.strictEqual(page.els['btn-burn-video'].disabled, false);
    assert.strictEqual(page.els['burn-history-list'].hidden, true);
  });

  it('keeps its state per instance', async () => {
    const a = fakePage();
    const b = fakePage();
    driverOn(a);
    driverOn(b);
    await a.driver.startBurn();
    await settle();
    assert.ok(a.driver.getWatch(), 'the first page follows its render');
    assert.strictEqual(b.driver.getWatch(), null, 'the second page has no run of its own');
    await b.driver.startBurn();
    assert.strictEqual(b.calls.dispatch.length, 1, 'a run on another instance does not make this one busy');
  });

  it('reads the app state when a handler runs, not when it was created', async () => {
    const page = fakePage();
    driverOn(page);
    page.preview = { talkId: 't2', videoSlug: 'v2', player: null, srtLang: 'uk', edits: {} };
    page.api = 'https://api.example/repos/o/other';
    page.token = 'later';
    await page.driver.startBurn();
    const d = page.lastDispatch();
    assert.deepStrictEqual([d.inputs.talk_id, d.inputs.video_slug, d.api, d.token],
      ['t2', 'v2', 'https://api.example/repos/o/other', 'later']);
  });

  it('renders and resumes with no storage at all', async () => {
    const page = fakePage();
    page.deps.storage = null;
    driverOn(page);
    await page.driver.startBurn();
    await settle();
    assert.strictEqual(page.calls.dispatch.length, 1, 'a refused storage costs the reload, not the render');
    assert.ok(page.driver.getWatch(), 'the run is followed in memory');
    assert.doesNotThrow(() => page.driver.resumeBurnWatch('t', 'v'));
    assert.strictEqual(page.driver.getWatch(), null, 'nothing recorded, nothing resumed');
  });
});

describe('burn driver factory: dispatch', () => {
  it('dispatches burn-subtitles.yml at the build ref, with the inputs the workflow takes', async () => {
    const page = fakePage();
    driverOn(page);
    await page.driver.startBurn();
    const d = page.lastDispatch();
    assert.strictEqual(d.api, 'https://api.example/repos/o/r');
    assert.strictEqual(d.token, 'tok');
    assert.strictEqual(d.workflow, 'burn-subtitles.yml');
    assert.strictEqual(d.ref, 'main');
    const ratios = BURN_VIDEO.measureBurnRatios({ videoWidth: 16, videoHeight: 9, subsScale: 1 });
    assert.match(d.inputs.request_id, /^req-[a-z0-9]+-[a-z0-9]+$/);
    assert.deepStrictEqual(d.inputs, {
      talk_id: 't', video_slug: 'v', request_id: d.inputs.request_id, source_ref: 'main',
      run_label: 'Ganesha Puja — Talk, Cabella', subs_scale: '100', clip: '',
      font_ratio: String(ratios.font_ratio), padtop_ratio: String(ratios.padtop_ratio),
      padbot_ratio: String(ratios.padbot_ratio),
    });
  });

  it("sizes the subtitles from the preview's scale and the player's shape", async () => {
    const page = fakePage();
    page.subsScale = '1.5';
    page.preview.player = { getAspect: () => Promise.resolve('4 / 3') };
    driverOn(page);
    await page.driver.startBurn();
    const ratios = BURN_VIDEO.measureBurnRatios({ videoWidth: 4, videoHeight: 3, subsScale: 1.5 });
    assert.strictEqual(page.lastDispatch().inputs.subs_scale, '150');
    assert.strictEqual(page.lastDispatch().inputs.font_ratio, String(ratios.font_ratio));
  });

  it('falls back to 16:9 when the player cannot say its shape', async () => {
    const page = fakePage();
    page.preview.player = { getAspect: () => Promise.reject(new Error('gone')) };
    driverOn(page);
    await page.driver.startBurn();
    const ratios = BURN_VIDEO.measureBurnRatios({ videoWidth: 16, videoHeight: 9, subsScale: 1 });
    assert.strictEqual(page.lastDispatch().inputs.font_ratio, String(ratios.font_ratio));
  });

  it('names a talk missing from the manifest with an empty label', async () => {
    const page = fakePage();
    page.manifest = { talks: [] };
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.lastDispatch().inputs.run_label, '');
  });

  it('dispatches a fragment with its span', async () => {
    const page = fakePage();
    driverOn(page);
    await page.driver.startBurn({ clip: { startMs: 1000, endMs: 5000 } });
    assert.strictEqual(page.lastDispatch().inputs.clip, '1000-5000');
    assert.deepStrictEqual(JSON.parse(page.store.get('sy.burn.t.v')).clip, { startMs: 1000, endMs: 5000 });
  });

  it('reads the subtitles from the autosync branch once it is synced, and the workflow from the build ref', async () => {
    const page = fakePage();
    page.editSync = { talkId: 't', getInfo: () => ({ branch: 'autosync/t', status: 'synced' }) };
    page.preview.edits = { uk: { 3: 'edited' } };
    page.window.__SY_BURN_REF = 'feature/x';
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.lastDispatch().inputs.source_ref, 'autosync/t');
    assert.strictEqual(page.lastDispatch().ref, 'feature/x');
    assert.deepStrictEqual(page.confirms, [], 'a synced branch carries the edits, so nothing is asked');
  });

  it('records the run it dispatched under the video\'s storage key', async () => {
    const page = fakePage();
    driverOn(page);
    const before = Date.now();
    await page.driver.startBurn();
    const saved = JSON.parse(page.store.get('sy.burn.t.v'));
    assert.ok(saved.startedAt >= before && saved.startedAt <= Date.now());
    assert.deepStrictEqual(saved, { requestId: page.lastDispatch().inputs.request_id, runId: 0,
      runUrl: '', startedAt: saved.startedAt, talkId: 't', videoSlug: 'v', clip: null });
  });

  it('asks before rendering without the pending edits, and dispatches nothing when declined', async () => {
    const page = fakePage();
    page.preview.edits = { uk: { 1: 'a', 2: 'b' }, en: { 5: 'c' } };
    page.confirmAnswer = false;
    driverOn(page);
    await page.driver.startBurn();
    assert.deepStrictEqual(page.confirms, [{ title: '2 edits/2', body: 'T:burn.pending_body',
      confirmLabel: 'T:export.video_make', cancelLabel: 'T:modal.cancel' }]);
    assert.strictEqual(page.calls.dispatch.length, 0);
    page.confirmAnswer = true;
    await page.driver.startBurn({ clip: { startMs: 0, endMs: 2000 } });
    assert.strictEqual(page.confirms[1].confirmLabel, 'T:clip.create');
    assert.strictEqual(page.calls.dispatch.length, 1, 'accepted, it renders');
  });

  it('dispatches one render at a time', async () => {
    const page = fakePage();
    driverOn(page);
    await page.driver.startBurn();
    await page.driver.startBurn();
    assert.strictEqual(page.calls.dispatch.length, 1);
  });

  it('refuses while the edits are still syncing, and says why', async () => {
    const page = fakePage();
    page.editSync = { talkId: 't', getInfo: () => ({ branch: 'autosync/t', status: 'pushing' }) };
    page.preview.edits = { uk: { 1: 'a' } };
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.calls.dispatch.length, 0);
    assert.deepStrictEqual(page.toasts, ['T:burn.wait_for_sync']);
    assert.strictEqual(page.els['btn-export'].disabled, true);
    assert.strictEqual(page.els['btn-export'].title, 'T:burn.wait_for_sync');
  });

  it('refuses while a language other than Ukrainian is previewed', async () => {
    const page = fakePage();
    page.preview.srtLang = 'en';
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.calls.dispatch.length, 0);
    assert.deepStrictEqual(page.toasts, ['Previewing EN']);
  });

  it('says the token lacks the Actions grant when the dispatch is refused with 403', async () => {
    const page = fakePage();
    page.dispatchResult = () => Promise.reject(Object.assign(new Error('Resource not accessible'), { status: 403 }));
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.els['burn-error'].textContent, 'T:burn.no_actions_permission');
    assert.strictEqual(page.els['burn-error'].hidden, false);
    assert.strictEqual(page.driver.getWatch(), null);
    assert.strictEqual(page.els['btn-burn-video'].disabled, false, 'the item offers a render again');
  });

  it('reports any other dispatch failure by its message', async () => {
    const page = fakePage();
    page.dispatchResult = () => Promise.reject(new Error('Bad gateway'));
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.els['burn-error'].textContent, 'Bad gateway');
  });
});

describe('burn driver factory: the subtitles below the picture', () => {
  const BELOW = require(path.join(ROOT, 'site', 'js', 'burn_below.js'));
  const GEOMETRY = require(path.join(ROOT, 'site', 'js', 'burn_geometry.js'));
  const choose = (page, choice) => page.store.set(BELOW.BELOW_CHOICE_KEY, JSON.stringify(choice));

  it('is off until asked for: the dispatch is the overlay render\'s, input for input', async () => {
    const page = fakePage();
    // Everything a below render would read is set, and none of it may leak in.
    page.store.set(BELOW.BELOW_BOX_KEY, '1728x1080');
    page.store.set(BELOW.BELOW_SCALE_KEY, '1.3');
    page.themeAttr = 'dark';
    driverOn(page);
    await page.driver.startBurn();
    const d = page.lastDispatch();
    const ratios = BURN_VIDEO.measureBurnRatios({ videoWidth: 16, videoHeight: 9, subsScale: 1 });
    assert.deepStrictEqual(d.inputs, {
      talk_id: 't', video_slug: 'v', request_id: d.inputs.request_id, source_ref: 'main',
      run_label: 'Ganesha Puja — Talk, Cabella', subs_scale: '100', clip: '',
      font_ratio: String(ratios.font_ratio), padtop_ratio: String(ratios.padtop_ratio),
      padbot_ratio: String(ratios.padbot_ratio),
    });
  });

  it('ticked, the next render is ordered below the picture and stays so across a reload', async () => {
    const page = fakePage();
    driverOn(page);
    page.driver.setBurnBelow(true);
    const reloaded = fakePage();
    reloaded.store = page.store;
    driverOn(reloaded);
    await reloaded.driver.startBurn();
    assert.strictEqual(reloaded.lastDispatch().inputs.layout, 'below');
  });

  it('unticked again, the next render is the overlay one', async () => {
    const page = fakePage();
    choose(page, { on: true, frame: '4:3', scale: 1.5 });
    driverOn(page);
    page.driver.setBurnBelow(false);
    assert.deepStrictEqual(BELOW.readBelowChoice(page.storage), { on: false, frame: '4:3', scale: 1.5 },
      'the frame and the size chosen for renders outlive the tick');
    await page.driver.startBurn();
    assert.ok(!('layout' in page.lastDispatch().inputs));
  });

  it('orders the frame fullscreen last filled here, in the theme on screen', async () => {
    const page = fakePage();
    choose(page, { on: true, frame: 'screen', scale: null });
    page.store.set(BELOW.BELOW_BOX_KEY, '1728x1080');
    page.themeAttr = 'dark';
    driverOn(page);
    await page.driver.startBurn();
    const inputs = page.lastDispatch().inputs;
    assert.strictEqual(inputs.frame, '1728:1080');
    assert.strictEqual(inputs.theme, 'dark');
  });

  it('falls back to the screen itself before fullscreen was ever opened here', async () => {
    const page = fakePage();
    page.els['view-preview'].requestFullscreen = () => {};
    choose(page, { on: true, frame: 'screen', scale: null });
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.lastDispatch().inputs.frame, '1728:1117');
  });

  it('falls back to the window where the browser has no fullscreen to give', async () => {
    // A phone without the Fullscreen API fills the viewport, and its
    // screen.width x height stays upright however the phone is held.
    const page = fakePage();
    page.screen = { width: 390, height: 844 };
    page.window.innerWidth = 844;
    page.window.innerHeight = 390;
    choose(page, { on: true, frame: 'screen', scale: null });
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.lastDispatch().inputs.frame, '844:390');
  });

  it('follows the system theme while the interface does', async () => {
    const page = fakePage();
    choose(page, { on: true, frame: 'screen', scale: null });
    page.prefersDark = true;
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.lastDispatch().inputs.theme, 'dark');
  });

  it('keeps to a theme the interface is pinned to, whatever the system says', async () => {
    const page = fakePage();
    choose(page, { on: true, frame: 'screen', scale: null });
    page.prefersDark = true;
    page.themeAttr = 'light';
    driverOn(page);
    await page.driver.startBurn();
    assert.strictEqual(page.lastDispatch().inputs.theme, 'light');
  });

  it('sizes the text from this device\'s fullscreen size, not the overlay preview\'s', async () => {
    const page = fakePage();
    choose(page, { on: true, frame: '16:9', scale: null });
    page.store.set(BELOW.BELOW_SCALE_KEY, '1.3');
    page.subsScale = '2';
    driverOn(page);
    await page.driver.startBurn();
    const inputs = page.lastDispatch().inputs;
    assert.strictEqual(inputs.subs_scale, '130');
    assert.strictEqual(inputs.font_ratio, String((16 / 9) * GEOMETRY.fontWidthRatio * 1.3));
  });

  it('orders a fragment the same way', async () => {
    const page = fakePage();
    choose(page, { on: true, frame: '4:3', scale: null });
    driverOn(page);
    await page.driver.startBurn({ clip: { startMs: 1000, endMs: 5000 } });
    const inputs = page.lastDispatch().inputs;
    assert.strictEqual(inputs.clip, '1000-5000');
    assert.strictEqual(inputs.layout, 'below');
    assert.strictEqual(inputs.frame, '4:3');
  });

  it('shows the box as it is stored, and beside it the frame and the size a render would get', () => {
    const page = fakePage();
    choose(page, { on: true, frame: 'screen', scale: null });
    page.store.set(BELOW.BELOW_BOX_KEY, '1728x1080');
    page.store.set(BELOW.BELOW_SCALE_KEY, '1.3');
    driverOn(page);
    page.driver.updateExportUi();
    assert.strictEqual(page.els['burn-below'].checked, true);
    assert.strictEqual(page.els['burn-below-detail'].textContent, 'T:export.below_screen · 16:10 · T:history.scale');
  });

  it('puts the frame\'s name and the size in percent into the line, not their placeholders', () => {
    const page = fakePage();
    choose(page, { on: true, frame: 'screen', scale: null });
    page.store.set(BELOW.BELOW_BOX_KEY, '1728x1080');
    page.store.set(BELOW.BELOW_SCALE_KEY, '1.3');
    page.deps.t = (k) => ({ 'history.scale': '{n}%', 'export.below_screen': 'this screen' }[k] || 'T:' + k);
    driverOn(page);
    page.driver.updateExportUi();
    assert.strictEqual(page.els['burn-below-detail'].textContent, 'this screen · 16:10 · 130%');
  });

  it('tells the frame preview what a draft would be rendered with, without keeping it', () => {
    const page = fakePage();
    choose(page, { on: false, frame: 'screen', scale: null });
    page.store.set(BELOW.BELOW_SCALE_KEY, '1.3');
    driverOn(page);
    const followed = page.driver.burnBelowRenderFor({ frame: '9:16', scale: null });
    assert.strictEqual(followed.frame, '9:16');
    assert.strictEqual(followed.scale, 1.3, 'no size of its own: the device\'s');
    assert.strictEqual(page.driver.burnBelowRenderFor({ frame: '9:16', scale: 2 }).scale, 2);
    assert.deepStrictEqual(page.driver.burnBelowChoice(), { on: false, frame: 'screen', scale: null });
  });

  it('keeps what the preview settled on, ticks the box, and says so in the row', () => {
    const page = fakePage();
    driverOn(page);
    page.driver.keepBurnBelow({ frame: '4:3', scale: 1.5 });
    assert.deepStrictEqual(BELOW.readBelowChoice(page.storage), { on: true, frame: '4:3', scale: 1.5 });
    assert.strictEqual(page.els['burn-below'].checked, true);
    assert.strictEqual(page.els['burn-below-detail'].textContent, '4:3 · T:history.scale');
  });

  it('names a chosen frame without calling it this screen', () => {
    const page = fakePage();
    choose(page, { on: false, frame: '9:16', scale: null });
    driverOn(page);
    page.driver.updateExportUi();
    assert.strictEqual(page.els['burn-below'].checked, false);
    assert.strictEqual(page.els['burn-below-detail'].textContent, '9:16 · T:history.scale');
  });
});

describe('burn driver factory: following a run', () => {
  it('looks for the dispatched run every five seconds until it appears, then follows its job', async () => {
    const page = fakePage();
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 5000 });
    driverOn(page);
    await page.driver.startBurn();
    await settle();
    assert.deepStrictEqual(page.calls.listRuns.map((c) => c.workflow), ['burn-subtitles.yml']);
    assert.strictEqual(page.calls.jobs.length, 0, 'no run yet, no job to ask about');
    assert.deepStrictEqual(page.armed(), [5000]);
    assert.strictEqual(page.els['burn-step'].textContent, 'T:burn.queued');
    page.runs = () => [runFor(page, 42)];
    page.fire(5000);
    await settle();
    assert.deepStrictEqual(page.calls.jobs.map((c) => [c.api, c.token, c.runId]),
      [['https://api.example/repos/o/r', 'tok', 42]]);
    assert.strictEqual(page.els['burn-run-link'].href, 'https://github.com/o/r/actions/runs/42');
    assert.strictEqual(page.els['burn-run-link'].hidden, false);
    assert.strictEqual(JSON.parse(page.store.get('sy.burn.t.v')).runId, 42);
    assert.deepStrictEqual(page.armed(), [5000], 'the job runs on, so the loop does');
    page.fire(5000);
    await settle();
    assert.strictEqual(page.calls.listRuns.length, 2, 'a found run is never looked for again');
    assert.strictEqual(page.calls.jobs.length, 2);
  });

  it('never links to a run URL that is not https', async () => {
    const page = fakePage();
    driverOn(page);
    await page.driver.startBurn();
    page.runs = () => [Object.assign(runFor(page, 42), { html_url: 'javascript:alert(1)' })];
    await settle();
    page.fire(5000);
    await settle();
    assert.strictEqual(page.els['burn-run-link'].href, '#');
    assert.strictEqual(page.els['burn-run-link'].hidden, true);
  });

  it('gives up once a minute has passed without the run appearing', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch({ runId: 0, runUrl: '', startedAt: Date.now() - 61000 }));
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.els['burn-error'].textContent, 'T:burn.run_not_found');
    assert.deepStrictEqual(page.armed(), []);
  });

  it('draws the phase, the minutes elapsed and the minutes left from the job', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Render 25%', running: 'Render 30%', startedAgo: 350000,
                       renderStartedAgo: 240000 });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.els['burn-step'].textContent, 'Step 3 of 4: Burning');
    assert.strictEqual(page.els['burn-elapsed'].textContent, '5 min elapsed', 'floored, never rounded up');
    // 0.2125 of the 0.70 render block took 240 s: 551 s, about 9 minutes, remain.
    assert.strictEqual(page.els['burn-eta'].textContent, 'about 9 min to go');
    assert.strictEqual(page.els['burn-track'].attrs['aria-valuenow'], '41');
    assert.strictEqual(page.els['burn-item-label'].textContent, 'T:export.video_working');
    assert.strictEqual(page.els['btn-burn-video'].disabled, true);
  });

  it('says a fragment is being built when the run is one', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch({ clip: { startMs: 0, endMs: 9000 } }));
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 5000 });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.els['burn-item-label'].textContent, 'T:export.clip_working');
  });

  it('says nothing of the time elapsed under one minute', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 59000 });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.els['burn-elapsed'].textContent, '');
    assert.strictEqual(page.els['burn-eta'].textContent, '', 'no render rate before the encode began');
  });

  it('measures a finished run to when it finished, a running one to now', () => {
    const driver = driverOn(fakePage());
    const now = Date.now();
    assert.strictEqual(driver.burnElapsedMinutes({ startedMs: now - 600000, finishedMs: now - 420000, done: true }), 3);
    assert.strictEqual(driver.burnElapsedMinutes({ startedMs: now - 600000, finishedMs: now - 420000, failed: true }), 3);
    assert.strictEqual(driver.burnElapsedMinutes({ startedMs: now - 600000, done: true }), null,
      'a finished run with no end time is not measured against now');
    assert.strictEqual(driver.burnElapsedMinutes({ startedMs: now - 600000, finishedMs: now - 420000 }), 10);
    assert.strictEqual(driver.burnElapsedMinutes({ startedMs: null }), null);
  });

  it('names the phase a run died in, forgets the run and stops polling', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Install dependencies', failed: 'Download video', startedAgo: 90000,
                       job: { status: 'completed', conclusion: 'failure' } });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.els['burn-error'].textContent, 'Stopped while Fetching');
    assert.strictEqual(page.store.has('sy.burn.t.v'), false);
    assert.deepStrictEqual(page.armed(), []);
    assert.deepStrictEqual(['burn-step', 'burn-elapsed', 'burn-eta'].map((id) => page.els[id].textContent), ['', '', '']);
    assert.strictEqual(page.els['btn-burn-video'].disabled, false, 'a new render may start');
  });

  it('says a run died somewhere it cannot name with the generic sentence', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = { status: 'completed', conclusion: 'failure', steps: [] };
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.els['burn-error'].textContent, 'T:burn.failed');
  });

  it('hands a finished run to the list, and offers a new render', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Upload result', startedAgo: 900000, job: { status: 'completed', conclusion: 'success' } });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    page.driver.toggleExportMenu();
    await settle();
    assert.strictEqual(page.driver.getWatch(), null);
    assert.strictEqual(page.store.has('sy.burn.t.v'), false);
    assert.strictEqual(page.els['burn-item-label'].textContent, 'T:export.video_make');
    assert.strictEqual(page.els['burn-run-link'].hidden, true);
    assert.ok(page.calls.history.length >= 2, 'the open menu looks at the list again for the new video');
    assert.deepStrictEqual(page.armed(), [3000], 'and looks once more until the list has it');
  });

  it('stops polling when the menu closes, keeps the run, and picks it back up on reopening', async () => {
    const page = fakePage();
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 5000 });
    driverOn(page);
    page.driver.toggleExportMenu();
    await page.driver.startBurn();
    page.runs = () => [runFor(page, 42)];
    await settle();
    assert.deepStrictEqual(page.armed(), [5000]);
    page.driver.toggleExportMenu();
    assert.deepStrictEqual(page.armed(), [], 'nobody is looking, so nothing polls');
    assert.ok(page.driver.getWatch(), 'the run itself survives being tidied away');
    page.driver.toggleExportMenu();
    await settle();
    assert.strictEqual(page.calls.jobs.length, 1, 'reopening follows the run again');
    assert.deepStrictEqual(page.armed(), [5000]);
  });

  it('runs one poll loop per run, however often the menu is reopened', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 5000 });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    page.driver.toggleExportMenu();
    page.driver.toggleExportMenu();
    page.driver.toggleExportMenu();
    await settle();
    assert.strictEqual(page.calls.jobs.length, 1);
    assert.deepStrictEqual(page.armed(), [5000]);
  });

  it('follows a recorded run on entering its video, with nothing open', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 5000 });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.deepStrictEqual(page.calls.jobs.map((c) => c.runId), [42]);
    assert.strictEqual(page.els['export-menu'].hidden, true, 'a resumed render opens no menu');
    assert.strictEqual(page.els['btn-burn-video'].disabled, true, 'and the item knows a render is in flight');
  });

  it('drops a recorded run past the artifact retention instead of following it', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch({ startedAt: Date.now() - 8 * 24 * 3600 * 1000 }));
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.store.has('sy.burn.t.v'), false);
    assert.strictEqual(page.driver.getWatch(), null);
    assert.strictEqual(page.calls.jobs.length, 0);
  });

  it('does not follow a recorded run in a session that cannot use the API', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.user = null;
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    assert.strictEqual(page.driver.getWatch(), null);
    assert.strictEqual(page.calls.jobs.length, 0);
    assert.strictEqual(page.store.has('sy.burn.t.v'), true, 'the run is kept for a session that can');
  });

  it('stops the loop by name when the route leaves the preview', async () => {
    const page = fakePage();
    page.store.set('sy.burn.t.v', savedWatch());
    page.job = jobAt({ through: 'Install dependencies', running: 'Download video', startedAgo: 5000 });
    driverOn(page);
    page.driver.resumeBurnWatch('t', 'v');
    await settle();
    page.driver.stopBurnTimer();
    page.driver.setBurnFollowing(false);
    assert.deepStrictEqual(page.armed(), []);
    assert.strictEqual(page.els['btn-burn-video'].disabled, false);
  });
});

describe('burn driver factory: downloads', () => {
  it('downloads the subtitle file on screen from the ref the render reads', async () => {
    const page = fakePage();
    page.preview.srtLang = 'en';
    page.respond = () => Promise.resolve({ ok: true, status: 200, blob: () => Promise.resolve(new Blob(['1\n'])) });
    driverOn(page);
    await page.driver.downloadSrt();
    assert.deepStrictEqual(page.fetches.map((f) => f.url),
      ['https://raw.githubusercontent.com/o/r/main/talks/t/v/final/en.srt']);
    const anchor = page.created[page.created.length - 1];
    assert.deepStrictEqual([anchor.tagName, anchor.download, anchor.clicks], ['A', 't__v__en.srt', 1]);
    assert.match(anchor.href, /^blob:/);
    assert.deepStrictEqual(page.armed(), [10000], 'the object URL is let go of late, not at once');
  });

  it('says why the subtitle file could not be fetched', async () => {
    const page = fakePage();
    page.respond = () => Promise.resolve({ ok: false, status: 404 });
    driverOn(page);
    await page.driver.downloadSrt();
    assert.deepStrictEqual(page.toasts, ['No subtitle file (404)']);
  });

  it('asks for this week\'s runs and lists this video\'s, naming only other people\'s', async () => {
    const page = historyPage([historyRun(7, { actor: 'ann', ageMs: 7200000 }), historyRun(8)]);
    driverOn(page);
    const before = Date.now();
    page.driver.toggleExportMenu();
    await settle();
    const c = page.calls.history[0];
    assert.deepStrictEqual([c.api, c.token, c.workflow], ['https://api.example/repos/o/r', 'tok', 'burn-subtitles.yml']);
    assert.ok(c.since <= BURN_VIDEO.burnHistorySince(Date.now()) && c.since >= BURN_VIDEO.burnHistorySince(before));
    const rows = page.els['burn-history-list'].children;
    assert.deepStrictEqual(rows.map((li) => li.attrs['data-run']), ['8', '7'], 'newest first');
    assert.ok(rowPart(page, 7, 'export-item__label').textContent.endsWith(' · ann'));
    assert.ok(!rowPart(page, 8, 'export-item__label').textContent.includes(' · '));
    assert.strictEqual(rowPart(page, 8, 'export-history__detail').textContent, 'T:history.scale · T:history.full');
  });

  it('says which videos have the subtitles below the picture, and in what frame', async () => {
    const page = historyPage([historyRun(9, { below: 'below-1728:1080-dark' }), historyRun(8)]);
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    assert.strictEqual(rowPart(page, 9, 'export-history__detail').textContent,
      'T:history.scale · T:history.full · T:history.below');
    assert.strictEqual(rowPart(page, 8, 'export-history__detail').textContent, 'T:history.scale · T:history.full');
  });

  it('names the frame of a below video as a screen would be named, at the size it was made', async () => {
    const page = historyPage([historyRun(9, { below: 'below-1728:1080-dark', scale: 130 })]);
    page.deps.t = (k) => ({ 'history.scale': '{n}%', 'history.below': 'below {frame}', 'history.full': 'full' }[k] || 'T:' + k);
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    assert.strictEqual(rowPart(page, 9, 'export-history__detail').textContent, '130% · full · below 16:10');
  });

  it('names a missing Actions permission when the list cannot be read', async () => {
    const page = historyPage([]);
    page.historyResult = () => Promise.reject(Object.assign(new Error('no'), { status: 403 }));
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    assert.strictEqual(page.els['burn-history-note'].textContent, 'T:burn.no_actions_permission');
    assert.strictEqual(page.els['burn-history-note'].hidden, false);
  });

  it('saves a below video under a name of its own, never over the overlay render\'s', async () => {
    const page = historyPage([historyRun(7, { below: 'below-9:16-dark' })]);
    page.artifacts = [{ id: 9, size_in_bytes: ZIP.length, expired: false }];
    page.respond = () => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, body: bodyOf(ZIP) });
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    await page.driver.downloadBurned(7);
    const anchor = page.created[page.created.length - 1];
    assert.strictEqual(anchor.download, TALK + '__' + SLUG + '__uk__below-9x16-dark.mp4');
  });

  it('downloads a listed video into memory where there is no save dialog', async () => {
    const page = historyPage([historyRun(7)]);
    page.artifacts = [{ id: 9, size_in_bytes: ZIP.length, expired: false }];
    page.respond = () => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, body: bodyOf(ZIP) });
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    await page.driver.downloadBurned(7);
    assert.deepStrictEqual(page.calls.artifacts.map((c) => c.runId), [7]);
    assert.deepStrictEqual(page.fetches.map((f) => [f.url, f.opts.headers.Authorization]),
      [['https://api.example/repos/o/r/actions/artifacts/9/zip', 'Bearer tok']]);
    const anchor = page.created[page.created.length - 1];
    assert.deepStrictEqual([anchor.download, anchor.clicks], [TALK + '__' + SLUG + '__uk.mp4', 1]);
    assert.deepStrictEqual(page.toasts, ['T:burn.memory_fallback']);
    assert.strictEqual(rowPart(page, 7, 'export-item__meta').textContent, 'T:export.video_downloaded');
  });

  it('streams a listed video into the file the save dialog chose', async () => {
    const page = historyPage([historyRun(7)]);
    page.artifacts = [{ id: 9, size_in_bytes: ZIP.length, expired: false }];
    const ranges = [];
    page.respond = (url, opts) => {
      const m = /^bytes=(\d+)-(\d+)$/.exec(opts.headers.Range);
      ranges.push(opts.headers.Range);
      const slice = ZIP.slice(Number(m[1]), Math.min(Number(m[2]), ZIP.length - 1) + 1);
      return Promise.resolve({ ok: true, status: 206, headers: { get: () => null },
        arrayBuffer: () => Promise.resolve(slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength)),
        body: bodyOf(slice) });
    };
    const written = [];
    let closed = false;
    page.window.showSaveFilePicker = (o) => Promise.resolve({
      suggested: o.suggestedName,
      createWritable: () => Promise.resolve({
        write: (chunk) => { written.push(...chunk); return Promise.resolve(); },
        close: () => { closed = true; return Promise.resolve(); },
      }),
    });
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    await page.driver.downloadBurned(7);
    assert.strictEqual(ranges.length, 3, 'the tail, the local header, then the data');
    assert.ok(ranges.every((r) => /^bytes=\d+-\d+$/.test(r)), 'every range is explicit');
    const cd = ZIP_READER.pickMp4Entry(ZIP_READER.readCentralDirectory(ZIP, ZIP_READER.findEocd(ZIP)));
    const at = ZIP_READER.localDataOffset(ZIP, cd.localHeaderOffset);
    assert.deepStrictEqual(written, Array.from(ZIP.slice(at, at + cd.compressedSize)));
    assert.ok(closed);
    assert.deepStrictEqual(page.toasts, ['Saved ' + TALK + '__' + SLUG + '__uk.mp4']);
  });

  it('says an expired video on its own row, and hands the row back', async () => {
    const page = historyPage([historyRun(7)]);
    page.artifacts = [{ id: 9, size_in_bytes: 100, expired: true }];
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    await page.driver.downloadBurned(7);
    assert.strictEqual(rowPart(page, 7, 'burn-panel__error').textContent, 'T:burn.expired');
    assert.strictEqual(rowPart(page, 7, 'export-history__item').disabled, false);
  });

  it('says a run with no artifact on its row', async () => {
    const page = historyPage([historyRun(7)]);
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    await page.driver.downloadBurned(7);
    assert.strictEqual(rowPart(page, 7, 'burn-panel__error').textContent, 'T:burn.no_artifact');
  });

  it('says a refused artifact download with its status', async () => {
    const page = historyPage([historyRun(7)]);
    page.artifacts = [{ id: 9, size_in_bytes: 100, expired: false }];
    page.respond = () => Promise.resolve({ ok: false, status: 500 });
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    await page.driver.downloadBurned(7);
    assert.strictEqual(rowPart(page, 7, 'burn-panel__error').textContent, 'Download failed (500)');
  });

  it('downloads a listed video when there is no preview state to read', async () => {
    const page = historyPage([historyRun(7)]);
    page.artifacts = [{ id: 9, size_in_bytes: ZIP.length, expired: false }];
    page.respond = () => Promise.resolve({ ok: true, status: 200, headers: { get: () => null }, body: bodyOf(ZIP) });
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    page.preview = null;
    await page.driver.downloadBurned(7);
    assert.deepStrictEqual(page.calls.artifacts.map((c) => c.runId), [7]);
    assert.deepStrictEqual(page.toasts, ['T:burn.memory_fallback']);
  });

  it('starts no second transfer while one is running', async () => {
    const page = historyPage([historyRun(7), historyRun(8)]);
    page.artifacts = [{ id: 9, size_in_bytes: 100, expired: false }];
    page.respond = () => new Promise(() => {});
    driverOn(page);
    page.driver.toggleExportMenu();
    await settle();
    page.driver.downloadBurned(7);
    await settle();
    await page.driver.downloadBurned(8);
    assert.deepStrictEqual(page.toasts, ['T:burn.one_at_a_time']);
    assert.deepStrictEqual(page.calls.artifacts.map((c) => c.runId), [7]);
    assert.strictEqual(rowPart(page, 7, 'export-history__item').disabled, true, 'the transfer\'s row is busy');
    assert.strictEqual(rowPart(page, 7, 'export-item__meta').textContent, 'T:export.video_downloading',
      'no length yet, so no counter: only that it runs');
  });
});

describe('burn driver factory: the fragment panel', () => {
  function opened(page) {
    return {
      shown: !page.els['clip-panel'].hidden,
      start: page.els['clip-start'].value,
      end: page.els['clip-end'].value,
    };
  }

  it('opens without a length when the preview has no player', async () => {
    const page = fakePage();
    driverOn(page);
    await page.driver.openClipPanel();
    assert.deepStrictEqual(opened(page), { shown: true, start: '00:00', end: '' });
  });

  it('opens under the view header, at the right edge of the window', async () => {
    const page = fakePage();
    const header = { getBoundingClientRect: () => ({ bottom: 131 }) };
    page.document.querySelector = (sel) => (sel === '#view-preview > .header' ? header : null);
    Object.assign(page.els['clip-panel'], { offsetWidth: 300, offsetHeight: 200 });
    driverOn(page);
    await page.driver.openClipPanel();
    assert.deepStrictEqual(
      { left: page.els['clip-panel'].style.left, top: page.els['clip-panel'].style.top },
      { left: '968px', top: '143px' });
  });

  it('opens the same way when the preview state is gone by the time the player is read', async () => {
    const page = fakePage();
    page.preview.player = { getDuration: () => Promise.resolve(90) };
    page.els['clip-start'].focus = () => { page.preview = null; };
    driverOn(page);
    await page.driver.openClipPanel();
    assert.deepStrictEqual(opened(page), { shown: true, start: '00:00', end: '' });
  });
});
