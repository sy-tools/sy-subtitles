// Lockstep guard for the service-worker shell precache (site/sw.js install).
// The SW precaches the app shell so the FIRST visit works offline. Its js list
// must stay in sync with the <script src="js/…"> tags in index.html — a new
// module added to the page but missing from the precache would silently break
// offline boot. This test fails loudly on any drift.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');

// Extract the local js modules index.html loads. Tolerant of attribute order so
// a future tag like <script defer src="js/x.js"> or <script type="module" …> is
// still seen — otherwise such a module could be omitted from the precache and the
// lockstep below would pass with the drift undetected (both lists missing it).
function extractPageJs(html) {
  const out = [];
  const re = /<script\b[^>]*\bsrc="(js\/[^"]+\.js)"/g;
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

function pageJs() {
  return extractPageJs(fs.readFileSync('site/index.html', 'utf8'));
}

// Extract the local stylesheets index.html links. Tolerant of attribute order so
// <link rel="stylesheet" href="css/x.css"> and <link href="css/x.css" rel=…> both
// match — a sheet on the page but missing from the precache would leave offline
// boot unstyled, exactly the failure the js lockstep below guards against.
// Only a stylesheet link counts: the page also preloads each sheet, by name.
function extractPageCss(html) {
  const out = [];
  const re = /<link\b[^>]*>/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const href = /\bhref="(css\/[^"]+\.css)"/.exec(m[0]);
    if (href && /\brel="stylesheet"/.test(m[0])) out.push(href[1]);
  }
  return out;
}

function pageCss() {
  return extractPageCss(fs.readFileSync('site/index.html', 'utf8'));
}

function swArray(name) {
  const sw = fs.readFileSync('site/sw.js', 'utf8');
  const m = sw.match(new RegExp('var ' + name + ' = \\[([\\s\\S]*?)\\];'));
  assert.ok(m, name + ' array not found in site/sw.js');
  return (m[1].match(/'([^']+)'/g) || []).map((s) => s.slice(1, -1));
}

// The fonts the stylesheets load, as page-relative paths: `url('../fonts/x.ttf')`
// in css/tokens.css is `fonts/x.ttf` from index.html.
function cssFonts() {
  const out = [];
  for (const sheet of pageCss()) {
    const css = fs.readFileSync('site/' + sheet, 'utf8');
    const re = /url\(['"]?\.\.\/(fonts\/[^'")]+)['"]?\)/g;
    let m;
    while ((m = re.exec(css)) !== null) out.push(m[1]);
  }
  return out;
}

const shellAssets = () => swArray('SHELL_ASSETS');

describe('SW shell precache', () => {
  it('precaches the app shell roots (./, index.html, icon.png)', () => {
    const assets = shellAssets();
    for (const root of ['./', 'index.html', 'icon.png']) {
      assert.ok(assets.includes(root), `SHELL_ASSETS must precache '${root}' so the SPA boots offline`);
    }
  });

  it('precaches exactly the js modules index.html loads (no drift)', () => {
    const page = pageJs().sort();
    const precached = shellAssets().filter((a) => a.startsWith('js/')).sort();
    assert.ok(page.length > 0, 'expected <script src="js/…"> tags in index.html');
    assert.deepStrictEqual(
      precached,
      page,
      'sw.js SHELL_ASSETS js list drifted from index.html <script src="js/…"> tags',
    );
  });

  it('precaches the fonts the stylesheets load', () => {
    // The subtitle face is what makes fullscreen wrap where the burn wraps. A
    // session that never fetched it online would draw the fallback offline for
    // good, and nothing on screen says the lines are now the wrong ones.
    const fonts = cssFonts();
    assert.ok(fonts.length > 0, 'expected a url(../fonts/…) in the stylesheets');
    const assets = shellAssets();
    for (const font of fonts) assert.ok(assets.includes(font), `SHELL_ASSETS must precache '${font}'`);
  });

  it('precaches the typo worker and exactly the scripts it imports', () => {
    // These load inside a Worker, so no <script src> tag names them and the
    // shell lockstep above cannot. Left uncached, text opened for editing while
    // offline starts a worker whose script 404s: it dies silently, and every
    // later scan is posted into a corpse. The dictionary itself is deliberately
    // NOT here — whoever never edits has no use for its 2 MB.
    const worker = fs.readFileSync('site/js/typo_worker.js', 'utf8');
    const imported = [...worker.matchAll(/importScripts\(([^)]*)\)/g)]
      .flatMap((call) => [...call[1].matchAll(/'([^']+)'/g)]).map((m) => 'js/' + m[1]);
    assert.ok(imported.includes('js/typo_hints.js'), 'read the import list');
    const notInShell = ['js/typo_worker.js', ...imported].filter((script) => !shellAssets().includes(script));
    assert.deepStrictEqual(swArray('WORKER_ASSETS').sort(), notInShell.sort());
  });

  it('precaches exactly the css index.html links (no drift)', () => {
    const page = pageCss().sort();
    const precached = shellAssets().filter((a) => a.startsWith('css/')).sort();
    assert.ok(page.length > 0, 'expected <link rel="stylesheet" href="css/…"> in index.html');
    assert.deepStrictEqual(
      precached,
      page,
      'sw.js SHELL_ASSETS css list drifted from index.html <link href="css/…"> tags',
    );
  });

  it('extracts stylesheets regardless of attribute order (rel before/after href)', () => {
    const html = [
      '<link rel="stylesheet" href="css/tokens.css">',
      '<link href="css/components.css" rel="stylesheet">',
      '<link rel="preload" as="style" href="css/tokens.css">',
    ].join('\n');
    assert.deepStrictEqual(extractPageCss(html).sort(), ['css/components.css', 'css/tokens.css']);
  });

  it('extracts js modules regardless of attribute order (defer/type before src)', () => {
    const html = [
      '<script src="js/a.js"></script>',
      '<script defer src="js/b.js"></script>',
      '<script type="module" src="js/c.js"></script>',
    ].join('\n');
    assert.deepStrictEqual(extractPageJs(html).sort(), ['js/a.js', 'js/b.js', 'js/c.js']);
  });
});

describe('SW precache of the vendored libraries', () => {
  it('precaches js-yaml (essential to parse meta.yaml offline)', () => {
    assert.ok(
      shellAssets().includes('js/vendor/js-yaml.min.js'),
      'js-yaml must stay in SHELL_ASSETS — without it, meta.yaml cannot be parsed on an offline first visit',
    );
  });
});

describe('CACHE_VERSION has one home', () => {
  // routing changes bump CACHE_VERSION in sw.js; a cache name written into
  // the Playwright E2E as well would have to move with it, and the run would
  // fail deep in a slow browser test when it did not.
  it('test_service_worker.py reads the cache name from sw.js instead of spelling it', () => {
    const py = fs.readFileSync('tests/test_service_worker.py', 'utf8');
    const spelled = [...py.matchAll(/sy-subtitles-c\d+/g)].map((m) => m[0]);
    assert.deepStrictEqual(spelled, [], 'a cache name is written out in test_service_worker.py');
    assert.ok(py.includes('var CACHE_VERSION = '), 'test_service_worker.py no longer reads CACHE_VERSION from sw.js');
  });
});
