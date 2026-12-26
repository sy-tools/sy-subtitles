const { describe, it } = require('node:test');
const assert = require('node:assert');
const { screenOf, createMover, LONGEST_MS } = require('../site/js/screen_motion');

const LIST = '';
const PREVIEW = '#/preview/1990-01-01_Talk/Video';
const REVIEW = '#/review/1990-01-01_Talk';

describe('the screen an address shows', () => {
  it('is known for the screens a press leads between', () => {
    ['', '#', '#/'].forEach((hash) => assert.strictEqual(screenOf(hash), 'index', JSON.stringify(hash)));
    assert.strictEqual(screenOf(PREVIEW), 'preview');
    assert.strictEqual(screenOf(REVIEW), 'review');
    assert.strictEqual(screenOf(REVIEW + '/findings'), 'review');
    ['#/add', '#/add?data=%7B%7D', '#/add/progress/1990-01-01_Talk/7'].forEach((hash) => assert.strictEqual(screenOf(hash), 'add', hash));
  });

  it('is none of these for a dialog, a shared video and an address of no talk', () => {
    ['#/help/adding.mp4', '#/watch/abc', '#/s/abc', '#/address', '#/preview/', '#/nothing'].forEach((hash) => {
      assert.strictEqual(screenOf(hash), null, hash);
    });
  });
});

function readableTitle() {
  const title = {
    isNamed: false,
    classList: { add: () => { title.isNamed = true; }, remove: () => { title.isNamed = false; } },
    parentNode: { getBoundingClientRect: () => ({ right: 500 }) },
  };
  return title;
}

function fakeBrowser({ at = LIST, reducedMotion = false, transition = true, title = null } = {}) {
  const listeners = new Set(), timers = [], seen = { addresses: [], started: 0, skipped: 0 };
  let hash = at, end, draw;
  const win = {
    location: { get hash() { return hash; }, set hash(next) { hash = next; seen.addresses.push(next); } },
    matchMedia: (query) => ({ matches: reducedMotion && query === '(prefers-reduced-motion: reduce)' }),
    addEventListener: (type, listener) => { assert.strictEqual(type, 'hashchange'); listeners.add(listener); },
    removeEventListener: (type, listener) => listeners.delete(listener),
    setTimeout: (act, ms) => timers.push({ act, ms }),
    clearTimeout: (id) => { delete timers[id - 1]; },
    document: {
      querySelector: (selector) => (selector.includes('.header') ? null : title),
      querySelectorAll: () => (title && title.isNamed ? [title] : []),
      createRange: () => ({ selectNodeContents() {}, getClientRects: () => [{ top: 100, right: 300 }] }),
    },
  };
  if (transition) {
    win.document.startViewTransition = (update) => {
      seen.started++;
      draw = update;
      let abort;
      return {
        ready: new Promise((resolve, reject) => { abort = reject; }),
        finished: new Promise((resolve) => { end = resolve; }),
        skipTransition: () => { seen.skipped++; abort(new DOMException('Transition was skipped', 'AbortError')); },
      };
    };
  }
  return {
    win, seen,
    takesTheOldPicture: async () => draw(),
    tellsOfTheNewAddress: () => [...listeners].forEach((listener) => { listeners.delete(listener); listener(); }),
    endsTheMovement: () => { end(); return new Promise(setImmediate); },
    waits: (ms) => timers.forEach((timer) => { if (timer.ms <= ms) timer.act(); }),
  };
}

describe('going to another screen', () => {
  it('changes the address once the old screen is in the picture, and lets the new one be seen once it is drawn', async () => {
    const b = fakeBrowser();
    createMover(b.win)(PREVIEW);
    assert.deepStrictEqual(b.seen.addresses, [], 'the old screen is still being taken');
    let isDrawn = false;
    b.takesTheOldPicture().then(() => { isDrawn = true; });
    assert.deepStrictEqual(b.seen.addresses, [PREVIEW]);
    await new Promise(setImmediate);
    assert.ok(!isDrawn, 'the router has not heard of the address yet');
    b.tellsOfTheNewAddress();
    await new Promise(setImmediate);
    assert.ok(isDrawn);
  });

  it('is a plain change of address where nothing is to move', () => {
    const plain = [
      [fakeBrowser({ transition: false }), PREVIEW, 'a browser without transitions'],
      [fakeBrowser({ reducedMotion: true }), PREVIEW, 'a reader who asked for less motion'],
      [fakeBrowser({ at: PREVIEW }), '#/preview/1990-01-01_Talk/Another', 'the same screen'],
      [fakeBrowser(), '#/help/adding.mp4', 'a dialog over the list'],
      [fakeBrowser({ at: '#/watch/abc' }), '#/', 'from a screen no press leads between'],
    ];
    plain.forEach(([b, hash, why]) => {
      createMover(b.win)(hash);
      assert.deepStrictEqual(b.seen.addresses, [hash], why);
      assert.strictEqual(b.seen.started, 0, why);
    });
  });

  it('happens all the same when the picture is never taken, and once only', () => {
    const b = fakeBrowser();
    createMover(b.win)(REVIEW);
    b.waits(LONGEST_MS - 1);
    assert.deepStrictEqual(b.seen.addresses, []);
    b.waits(LONGEST_MS);
    assert.deepStrictEqual(b.seen.addresses, [REVIEW]);
    assert.strictEqual(b.seen.skipped, 1);
    b.win.location.hash = LIST;
    b.takesTheOldPicture();
    assert.deepStrictEqual(b.seen.addresses, [REVIEW, LIST], 'the reader has gone on since');
  });

  it('leaves no title named for a later movement when it is given up', async () => {
    const title = readableTitle(), b = fakeBrowser({ title });
    createMover(b.win)(REVIEW);
    assert.ok(title.isNamed);
    b.waits(LONGEST_MS);
    await b.endsTheMovement();
    b.tellsOfTheNewAddress();
    assert.ok(!title.isNamed);
  });

  it('leaves no picture over the page for longer than that', () => {
    const b = fakeBrowser();
    createMover(b.win)(REVIEW);
    b.takesTheOldPicture();
    b.tellsOfTheNewAddress();
    b.waits(LONGEST_MS);
    assert.strictEqual(b.seen.skipped, 1);
    assert.deepStrictEqual(b.seen.addresses, [REVIEW]);
  });

  it('does not wait to hear of an address that stands already, as after a double press', async () => {
    const b = fakeBrowser();
    createMover(b.win)(REVIEW);
    b.win.location.hash = REVIEW;
    let isDrawn = false;
    b.takesTheOldPicture().then(() => { isDrawn = true; });
    await new Promise(setImmediate);
    assert.ok(isDrawn);
  });

  it('has nothing to cut short once it has ended', async () => {
    const b = fakeBrowser();
    createMover(b.win)(REVIEW);
    b.takesTheOldPicture();
    b.tellsOfTheNewAddress();
    await b.endsTheMovement();
    b.waits(LONGEST_MS);
    assert.strictEqual(b.seen.skipped, 0);
  });
});
