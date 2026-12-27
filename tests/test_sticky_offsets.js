const { describe, it } = require('node:test');
const assert = require('node:assert');
const { pageWithOwnCode, sourcesMentioning } = require('./spa_sources');

// The sticky stack's two measured heights (js/sticky_offsets.js). Everything
// pinned under the app bar or under a view's header reads them, so they have
// one writer: a second one answers for a view that is not showing and zeroes
// the offset of the one that is.

const MODULE = 'js/sticky_offsets.js';
const { createStickyOffsets } = require('../site/' + MODULE);

function fakePage(views) {
  const css = new Map();
  const observers = [];
  const bar = { id: 'freshness-bar', offsetHeight: 29 };
  const page = { bar, views, observers, withBar: true };
  page.document = {
    documentElement: { style: { setProperty: (name, value) => css.set(name, value) } },
    getElementById: (id) => (id === 'freshness-bar' && page.withBar ? bar : null),
    querySelector: (sel) => {
      assert.strictEqual(sel, '.view.active > .header');
      const shown = views.find((v) => v.active && v.header);
      return shown ? shown.header : null;
    },
    querySelectorAll: (sel) => {
      assert.strictEqual(sel, '.view > .header');
      return views.filter((v) => v.header).map((v) => v.header);
    },
  };
  page.window = {
    ResizeObserver: class {
      constructor(cb) { this.cb = cb; this.targets = []; observers.push(this); }
      observe(el) { this.targets.push(el); }
    },
  };
  page.css = (name) => css.get(name);
  return page;
}

function twoViews() {
  return [
    { active: true, header: { offsetHeight: 44 } },
    { active: false, header: { offsetHeight: 0 } },
  ];
}

describe('sticky offsets', () => {
  it('writes the app bar and the showing view header on start', () => {
    const page = fakePage(twoViews());
    createStickyOffsets(page).start();
    assert.strictEqual(page.css('--freshness-h'), '29px');
    assert.strictEqual(page.css('--view-header-h'), '44px');
  });

  it('watches the bar and every view header through one observer', () => {
    const page = fakePage(twoViews());
    createStickyOffsets(page).start();
    assert.strictEqual(page.observers.length, 1);
    assert.deepStrictEqual(page.observers[0].targets, [page.bar, page.views[0].header, page.views[1].header]);
  });

  it('follows the view that shows, not the header that changed size', () => {
    const page = fakePage(twoViews());
    createStickyOffsets(page).start();
    page.views[0].active = false;
    page.views[0].header.offsetHeight = 0;
    page.views[1].active = true;
    page.views[1].header.offsetHeight = 94;
    page.observers[0].cb();
    assert.strictEqual(page.css('--view-header-h'), '94px');
  });

  it('follows the app bar as it wraps', () => {
    const page = fakePage(twoViews());
    createStickyOffsets(page).start();
    page.bar.offsetHeight = 43;
    page.observers[0].cb();
    assert.strictEqual(page.css('--freshness-h'), '43px');
  });

  it('reads no header as no offset', () => {
    const page = fakePage([{ active: true, header: null }]);
    createStickyOffsets(page).start();
    assert.strictEqual(page.css('--view-header-h'), '0px');
  });

  it('reads no showing view as no offset', () => {
    const views = twoViews();
    views[0].active = false;
    const page = fakePage(views);
    createStickyOffsets(page).start();
    assert.strictEqual(page.css('--view-header-h'), '0px');
  });

  it('leaves the app bar default alone on a page without the bar', () => {
    const page = fakePage(twoViews());
    page.withBar = false;
    createStickyOffsets(page).start();
    assert.strictEqual(page.css('--freshness-h'), undefined);
    assert.deepStrictEqual(page.observers[0].targets, [page.views[0].header, page.views[1].header]);
  });
});

describe('sticky offsets: one writer', () => {
  for (const name of ['--freshness-h', '--view-header-h']) {
    it(`only ${MODULE} writes ${name}`, () => {
      const write = new RegExp('setProperty\\(\\s*[\'"]' + name + '[\'"]');
      assert.deepStrictEqual(sourcesMentioning(write, [MODULE]), []);
    });
  }

  it('is started by the page', () => {
    assert.match(pageWithOwnCode(), /createStickyOffsets\(\{[^}]*\}\)\.start\(\)/);
  });
});
