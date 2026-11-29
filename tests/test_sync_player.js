const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { indexHtml, loadedScripts, sourcesMentioning } = require('./spa_sources');

// Every caller reaches SyncPlayer from an event handler (hashchange, a review
// mode switch, a button), so a page that stops loading the module throws only
// there — into the console, never at boot, and no boot check sees it.

const MODULE = 'js/sync_player.js';
const SRC = fs.readFileSync(path.join(__dirname, '..', 'site', MODULE), 'utf8');
const TAG = '<script src="js/sync_player.js"></script>';

const API = ['init', 'destroy', 'toggle', 'show', 'hide', 'seek', 'invalidateHighlight',
  'isActive', 'isOpen', 'currentVideoSlug', 'currentTimeMs', '_binarySearchByMs', '_isFollowPaused'];

function loadWithNothingAround() {
  const ctx = {};
  vm.runInNewContext(SRC, ctx);
  return ctx;
}

describe('sync player: wiring', () => {
  it('index.html loads the module as a classic script', () => {
    assert.ok(loadedScripts().some((s) => s.name === MODULE), 'index.html must load ' + MODULE);
    assert.ok(indexHtml().includes(TAG), 'a defer/async tag would change when SyncPlayer is defined');
  });

  it('is loaded before the inline script, whose handlers call it', () => {
    const html = indexHtml();
    const appScript = html.lastIndexOf('\n<script>\n', html.indexOf('\nvar SPA = {};\n'));
    assert.ok(appScript > -1, 'found the inline script that creates SPA');
    assert.ok(html.indexOf(TAG) < appScript,
      'the inline script registers handlers that call SyncPlayer');
  });

  it('is the one source that declares SyncPlayer', () => {
    assert.deepStrictEqual(sourcesMentioning(/^var SyncPlayer\b/m), [MODULE]);
  });
});

describe('sync player: what loading the module does', () => {
  it('touches nothing of the page while loading', () => {
    assert.doesNotThrow(loadWithNothingAround);
  });

  it('exposes SyncPlayer with the API its callers use', () => {
    assert.deepStrictEqual(Object.keys(loadWithNothingAround().SyncPlayer), API);
  });

  it('is inactive until a caller runs init()', () => {
    const { SyncPlayer } = loadWithNothingAround();
    assert.strictEqual(SyncPlayer.isActive(), false);
    assert.strictEqual(SyncPlayer.isOpen(), false);
    assert.strictEqual(SyncPlayer.currentVideoSlug(), null);
    assert.strictEqual(SyncPlayer.currentTimeMs(), null);
    assert.doesNotThrow(() => SyncPlayer.destroy(), 'destroy() runs on every route away from review');
  });
});
