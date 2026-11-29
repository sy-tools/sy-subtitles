const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { indexHtml, loadedScripts, spaSources, sourcesMentioning } = require('./spa_sources');

// The page reaches the driver from handlers (a click, a key, a route change)
// and from translatePage(), so a page that stops loading the module throws only
// there: the export control goes dead with an error in the console, and no
// boot check sees it.

const MODULE = 'js/burn_driver.js';
const SRC = fs.readFileSync(path.join(__dirname, '..', 'site', MODULE), 'utf8');
const TAG = '<script src="js/burn_driver.js"></script>';

const CALLED_FROM_THE_PAGE = [
  'burnFullVideo', 'burnMakeHover', 'clipPanelDragStart', 'closeClipPanel',
  'createClip', 'downloadSrt', 'onBurnDocumentClick', 'onBurnKeydown',
  'onClipInput', 'openClipPanel', 'placeClipPanel', 'refreshBurnHistory',
  'resumeBurnWatch', 'retranslateBurnPanel', 'setBurnFollowing',
  'setClipFromPlayer', 'stopBurnTimer', 'syncBurnFollowing', 'toggleExportMenu',
  'updateExportUi', 'videoItemAction'];

function loadWithNothingAround() {
  const ctx = {};
  vm.runInNewContext(SRC, ctx);
  return ctx;
}

function withoutComments(text) {
  const [head, ...rest] = text.split('<!--');
  const uncommented = head + rest.map((part) => {
    const end = part.indexOf('-->');
    return end === -1 ? '' : part.slice(end + 3);
  }).join('');
  return uncommented.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n');
}

describe('burn driver: wiring', () => {
  it('index.html loads the module as a classic script', () => {
    assert.ok(loadedScripts().some((s) => s.name === MODULE), 'index.html must load ' + MODULE);
    assert.ok(indexHtml().includes(TAG), 'a defer/async tag would change when the driver is defined');
  });

  it('is loaded before the inline script, whose handlers call it', () => {
    const html = indexHtml();
    const appScript = html.lastIndexOf('\n<script>\n', html.indexOf('\nvar SPA = {};\n'));
    assert.ok(appScript > -1, 'found the inline script that creates SPA');
    assert.ok(html.indexOf(TAG) < appScript,
      'the inline script registers handlers that call the driver');
  });

  it('is the one source that declares the driver', () => {
    assert.deepStrictEqual(sourcesMentioning(/^var burnWatch\b/m), [MODULE]);
    assert.deepStrictEqual(sourcesMentioning(/^function startBurn\b/m), [MODULE]);
  });

  it('leaves SPA.* and the document listeners to the inline script, which creates SPA', () => {
    const html = indexHtml();
    const spaAt = html.indexOf('\nvar SPA = {};\n');
    assert.ok(spaAt > -1, 'the inline script creates SPA');
    assert.ok(html.indexOf('\nSPA.toggleExportMenu = toggleExportMenu;\n') > spaAt,
      'an entry point set before SPA exists is wiped by `var SPA = {}`');
    assert.ok(html.includes("\ndocument.addEventListener('keydown', onBurnKeydown);\n"));
    assert.ok(html.includes("\ndocument.addEventListener('click', onBurnDocumentClick);\n"));
    assert.ok(!/^SPA\./m.test(SRC) && !/^(window|document)\.addEventListener/m.test(SRC),
      'the module only declares');
  });

  it('defines every driver function the rest of the app calls', () => {
    const ctx = loadWithNothingAround();
    const declared = Object.keys(ctx).filter((k) => typeof ctx[k] === 'function');
    const others = spaSources().filter((s) => s.name !== MODULE).map((s) => withoutComments(s.text)).join('\n');
    const called = declared.filter((n) => new RegExp('\\b' + n + '\\b').test(others)).sort();
    assert.deepStrictEqual(called, CALLED_FROM_THE_PAGE);
  });
});

describe('burn driver: what loading the module does', () => {
  it('touches nothing of the page while loading', () => {
    assert.doesNotThrow(loadWithNothingAround);
  });

  it('defines the functions the page calls', () => {
    const ctx = loadWithNothingAround();
    for (const name of CALLED_FROM_THE_PAGE) {
      assert.strictEqual(typeof ctx[name], 'function', name);
    }
  });

  it('starts with no run followed, no transfer and no list', () => {
    const ctx = loadWithNothingAround();
    assert.strictEqual(ctx.burnWatch, null);
    assert.strictEqual(ctx.burnFollowing, false);
    assert.strictEqual(ctx.burnConfirming, false);
    assert.strictEqual(ctx.burnDownload, null);
    assert.strictEqual(ctx.burnLastProgress, null);
    assert.deepStrictEqual(JSON.parse(JSON.stringify(ctx.burnHistory)),
      { status: 'idle', entries: [], errorKey: '' });
  });
});
