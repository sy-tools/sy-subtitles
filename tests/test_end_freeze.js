// End-freeze decision logic: pause the preview player, in any mode, just before
// the video ends so the Vimeo "more from this user" end screen never appears.
// Single source: site/js/end_freeze.js (loaded by the SPA, require'd here).
const { test } = require('node:test');
const assert = require('node:assert');
const { pageWithOwnCode } = require('./spa_sources');
const fs = require('fs');
const path = require('path');

const { endFreezeAction, END_FREEZE_EPSILON_SEC } = require('../site/js/end_freeze.js');

const DUR = 3600; // seconds, a typical talk

function state(over) {
  return Object.assign({ sec: 0, duration: DUR, frozen: false }, over);
}

test('freezes once inside the epsilon window before the end', () => {
  assert.strictEqual(endFreezeAction(state({ sec: DUR - 0.1 })), 'freeze');
});

test('freezes exactly at the threshold boundary', () => {
  assert.strictEqual(endFreezeAction(state({ sec: DUR - END_FREEZE_EPSILON_SEC })), 'freeze');
});

test('does nothing before the threshold', () => {
  assert.strictEqual(endFreezeAction(state({ sec: DUR - END_FREEZE_EPSILON_SEC - 0.01 })), null);
});

test('freezes in every view mode — the state carries no mode at all', () => {
  // The end screen shows in the embedded player as much as in fullscreen.
  assert.strictEqual(endFreezeAction({ sec: DUR - 0.1, duration: DUR, frozen: false }), 'freeze');
});

test('does not re-pause while frozen (viewer may play through the tail)', () => {
  assert.strictEqual(endFreezeAction(state({ sec: DUR - 0.1, frozen: true })), null);
});

test('unfreezes when the viewer rewinds below the threshold', () => {
  assert.strictEqual(endFreezeAction(state({ sec: DUR / 2, frozen: true })), 'unfreeze');
});

test('no unfreeze churn when not frozen below the threshold', () => {
  assert.strictEqual(endFreezeAction(state({ sec: DUR / 2 })), null);
});

test('inert without a usable duration', () => {
  for (const duration of [undefined, null, 0, -5, NaN, Infinity]) {
    assert.strictEqual(endFreezeAction(state({ sec: 10, duration })), null, 'duration=' + duration);
  }
});

test('inert on degenerate durations shorter than the epsilon window', () => {
  assert.strictEqual(endFreezeAction(state({ sec: 0, duration: END_FREEZE_EPSILON_SEC / 2 })), null);
});

test('inert on a missing or malformed state', () => {
  assert.strictEqual(endFreezeAction(null), null);
  assert.strictEqual(endFreezeAction({}), null);
  assert.strictEqual(endFreezeAction(state({ sec: NaN })), null);
});

// Wiring guards: the module must actually be loaded and used by the SPA.
test('index.html loads end_freeze.js and calls endFreezeAction', () => {
  const html = pageWithOwnCode();
  assert.ok(html.includes('<script src="js/end_freeze.js"></script>'),
    'index.html must load js/end_freeze.js');
  assert.ok(html.includes('endFreezeAction('),
    'index.html must call endFreezeAction from the overlay loop');
});

test('the threshold is the provider\'s: YouTube and Vimeo both freeze inside their own window', () => {
  const { END_FREEZE_EPSILON_BY_PROVIDER } = require('../site/js/end_freeze.js');
  ['vimeo', 'yt'].forEach((provider) => {
    const eps = END_FREEZE_EPSILON_BY_PROVIDER[provider];
    assert.ok(eps > 0, provider);
    assert.strictEqual(endFreezeAction(state({ provider, sec: DUR - eps })), 'freeze', provider);
    assert.strictEqual(endFreezeAction(state({ provider, sec: DUR - eps - 0.01 })), null, provider);
  });
});

test('an unknown provider keeps the default threshold', () => {
  assert.strictEqual(endFreezeAction(state({ provider: 'other', sec: DUR - END_FREEZE_EPSILON_SEC })), 'freeze');
});
