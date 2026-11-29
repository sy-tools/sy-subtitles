const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { loadedScripts, sourcesMentioning } = require('./spa_sources');

// showPreview() reaches the handles only through `if (window.maybeInstallResize)`,
// so a page that stops loading the module loses every handle without an error.

const MODULE = 'js/preview_resizers.js';
const SRC = fs.readFileSync(path.join(__dirname, '..', 'site', MODULE), 'utf8');

function loadAtTopOfBody() {
  const listeners = { window: [], document: [] };
  const timers = [];
  const win = { addEventListener: (type) => listeners.window.push(type) };
  const doc = {
    readyState: 'loading',
    addEventListener: (type) => listeners.document.push(type),
    getElementById: () => null,
  };
  vm.runInNewContext(SRC, { window: win, document: doc, setTimeout: (fn, ms) => timers.push(ms) });
  return { win, listeners, timers };
}

describe('preview resizers: wiring', () => {
  it('index.html loads the module as a classic script', () => {
    assert.ok(loadedScripts().some((s) => s.name === MODULE), 'index.html must load ' + MODULE);
    const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
    assert.match(html, /<script src="js\/preview_resizers\.js"><\/script>/,
      'a defer/async tag would run it after showPreview() may already have asked for the handles');
  });

  it('is the one source that defines window.maybeInstallResize', () => {
    assert.deepStrictEqual(sourcesMentioning(/window\.maybeInstallResize\s*=(?!=)/), [MODULE]);
  });
});

describe('preview resizers: what loading the module does', () => {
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
});
