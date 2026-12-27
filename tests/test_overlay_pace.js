// How often the preview looks at its player (site/js/overlay_pace.js).
const { test } = require('node:test');
const assert = require('node:assert');

const { createOverlayPace, PACE_REST_MS, PACE_AWAKE_MS } = require('../site/js/overlay_pace.js');

const FRAME_MS = 16;

// A page's clock, moved by hand. Hidden, it has timers and no frames.
function fakeWindow() {
  let now = 0;
  let nextId = 1;
  const timers = new Map();
  let frames = [];
  const win = {
    isHidden: false,
    performance: { now: () => now },
    setTimeout: (fn, ms) => { timers.set(nextId, { fn, at: now + ms }); return nextId++; },
    clearTimeout: (id) => { timers.delete(id); },
    requestAnimationFrame: (fn) => { frames.push(fn); },
    pass(ms) {
      for (const until = now + ms; now < until;) {
        now += FRAME_MS;
        for (const [id, t] of [...timers]) if (t.at <= now) { timers.delete(id); t.fn(); }
        if (win.isHidden) continue;
        const due = frames;
        frames = [];
        due.forEach((fn) => fn());
      }
    },
    pending: () => timers.size + frames.length,
  };
  return win;
}

function paced() {
  const win = fakeWindow();
  let looks = 0;
  let isOver = false;
  const pace = createOverlayPace(() => { looks++; return !isOver; }, win);
  pace.start();
  return {
    win,
    pace,
    looksIn(ms) { looks = 0; win.pass(ms); return looks; },
    end() { isOver = true; },
  };
}

const EVERY_FRAME = Math.floor(1000 / FRAME_MS);

test('at the start it looks at every frame for a moment', () => {
  const { looksIn } = paced();
  assert.ok(looksIn(PACE_AWAKE_MS / 2) >= Math.floor(PACE_AWAKE_MS / 2 / FRAME_MS));
});

test('a video standing still is looked at about four times a second', () => {
  const { looksIn } = paced();
  looksIn(PACE_AWAKE_MS + PACE_REST_MS);
  const looks = looksIn(1000);
  assert.ok(looks >= 3 && looks <= 4, `${looks} looks`);
});

test('a playing one at every frame, for as long as it plays', () => {
  const { pace, looksIn } = paced();
  looksIn(5000);
  pace.setPlaying(true);
  assert.strictEqual(looksIn(FRAME_MS), 1);
  looksIn(5000);
  assert.ok(looksIn(1000) >= EVERY_FRAME);
});

test('a pause is still looked at every frame for a moment, then it rests', () => {
  const { pace, looksIn } = paced();
  pace.setPlaying(true);
  looksIn(5000);
  pace.setPlaying(false);
  assert.ok(looksIn(PACE_AWAKE_MS / 2) >= Math.floor(PACE_AWAKE_MS / 2 / FRAME_MS));
  looksIn(PACE_AWAKE_MS);
  assert.ok(looksIn(1000) <= 4);
});

test('woken, it looks at the very next frame and at every one for a moment', () => {
  const { pace, looksIn } = paced();
  looksIn(5000);
  pace.wake();
  assert.strictEqual(looksIn(FRAME_MS), 1);
  assert.ok(looksIn(PACE_AWAKE_MS / 2) >= Math.floor(PACE_AWAKE_MS / 2 / FRAME_MS));
  looksIn(PACE_AWAKE_MS);
  assert.ok(looksIn(1000) <= 4);
});

test('however often it is woken, one look a frame', () => {
  const { pace, looksIn } = paced();
  looksIn(5000);
  for (let i = 0; i < 5; i++) { pace.wake(); pace.setPlaying(true); }
  assert.ok(looksIn(1000) <= EVERY_FRAME + 1);
});

test('a hidden page is not looked at, and the look it owes comes when it is shown', () => {
  const { win, looksIn } = paced();
  looksIn(5000);
  win.isHidden = true;
  assert.strictEqual(looksIn(60000), 0);
  win.isHidden = false;
  assert.strictEqual(looksIn(FRAME_MS), 1);
});

test('it ends for good once a look says so', () => {
  const { win, pace, looksIn, end } = paced();
  looksIn(5000);
  end();
  looksIn(PACE_REST_MS * 2);
  assert.strictEqual(win.pending(), 0);
  pace.wake();
  assert.strictEqual(win.pending(), 0);
});

test('woken before it has started, it still looks at nothing', () => {
  const win = fakeWindow();
  const pace = createOverlayPace(() => assert.fail('looked before the player was ready'), win);
  pace.wake();
  pace.setPlaying(true);
  win.pass(1000);
});
