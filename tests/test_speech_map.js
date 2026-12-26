const { describe, it } = require('node:test');
const assert = require('node:assert');
const SpeechMap = require('../site/js/speech_map');

const heard = (...words) => ({ segments: [{ words: words.map(([start, end]) => ({ word: ' word', start, end })) }] });

describe('speechRuns — what whisper heard, as stretches of speech', () => {
  it('joins words with a short pause between them and counts them', () => {
    assert.deepStrictEqual(SpeechMap.speechRuns(heard([1, 1.4], [1.5, 2], [2.2, 2.9])), [{ start: 1, end: 2.9, words: 3 }]);
  });

  it('ends a run at a pause longer than four seconds', () => {
    assert.deepStrictEqual(SpeechMap.speechRuns(heard([0, 1], [5, 6], [10.1, 11])), [
      { start: 0, end: 6, words: 2 },
      { start: 10.1, end: 11, words: 1 },
    ]);
  });

  it('counts two seconds at most of a word held for half a minute', () => {
    assert.deepStrictEqual(SpeechMap.speechRuns(heard([10, 40], [41, 41.5])), [
      { start: 10, end: 12, words: 1 },
      { start: 41, end: 41.5, words: 1 },
    ]);
  });

  it('keeps a run\'s end where a word inside another ends sooner', () => {
    assert.deepStrictEqual(SpeechMap.speechRuns(heard([1, 2], [1.2, 1.5])), [{ start: 1, end: 2, words: 2 }]);
  });

  it('goes on across whisper\'s own segments, one of them with no words', () => {
    const whisper = { segments: [{ words: [{ word: ' a', start: 1, end: 2 }] }, {}, { words: [{ word: ' b', start: 3, end: 4 }] }] };
    assert.deepStrictEqual(SpeechMap.speechRuns(whisper), [{ start: 1, end: 4, words: 2 }]);
  });

  it('is empty for a recording with nothing heard', () => {
    assert.deepStrictEqual(SpeechMap.speechRuns({ segments: [] }), []);
  });
});

describe('cueSpans — where a subtitle is on screen', () => {
  it('joins cues up to a quarter of a second apart, the gap the pipeline leaves', () => {
    const cues = [
      { startMs: 1000, endMs: 3000 }, { startMs: 3080, endMs: 5000 },
      { startMs: 5250, endMs: 6000 }, { startMs: 6251, endMs: 7000 },
    ];
    assert.deepStrictEqual(SpeechMap.cueSpans(cues), [{ start: 1, end: 6 }, { start: 6.251, end: 7 }]);
  });

  it('is empty where there are no cues', () => {
    assert.deepStrictEqual(SpeechMap.cueSpans([]), []);
  });
});

describe('what is drawn', () => {
  it('draws a band as one closed box per stretch, in seconds', () => {
    assert.strictEqual(SpeechMap.bandPath([{ start: 1, end: 6 }, { start: 6.3, end: 7 }], 9, 12), 'M1 9H6V12H1ZM6.3 9H7V12H6.3Z');
  });

  it('draws speech in three weights, by how dense its words are', () => {
    const slow = { start: 0, end: 10, words: 9 };
    const steady = { start: 20, end: 30, words: 12 };
    const quick = { start: 40, end: 50, words: 15 };
    assert.deepStrictEqual(SpeechMap.speechBands([slow, steady, quick], 1, 8), {
      sparse: 'M0 1H10V8H0Z',
      medium: 'M20 1H30V8H20Z',
      dense: 'M40 1H50V8H40Z',
    });
  });

  it('takes a lone word for sparse, however short it is', () => {
    assert.strictEqual(SpeechMap.speechBands([{ start: 0, end: 0.4, words: 1 }], 1, 8).sparse, 'M0 1H0.4V8H0Z');
  });

  it('draws a tick at the start of each paragraph the recording has', () => {
    const timings = [null, { startMs: 5000, endMs: 9000 }, null, { startMs: 61500, endMs: 70000 }];
    assert.strictEqual(SpeechMap.tickPath(timings, 12, 14), 'M5 12V14M61.5 12V14');
  });
});

describe('extent — how long the map is', () => {
  it('is the length the player gives, though speech was heard past it', () => {
    assert.strictEqual(SpeechMap.extent(1600.7, [{ start: 0, end: 1700 }], [{ start: 1, end: 1590 }]), 1600.7);
  });

  it('is that of what is drawn until the player gives one', () => {
    for (const unknown of [undefined, 0, NaN]) {
      assert.strictEqual(SpeechMap.extent(unknown, [{ start: 0, end: 1500 }], [{ start: 1, end: 1590.4 }]), 1590.4);
      assert.strictEqual(SpeechMap.extent(unknown, [{ start: 0, end: 1700 }], []), 1700);
    }
  });

  it('is nothing while nothing is known', () => {
    assert.strictEqual(SpeechMap.extent(undefined, [], []), 0);
  });
});

describe('timeAtX — the moment under a pointer', () => {
  const box = { left: 100, width: 960 };

  it('is as far into the recording as the pointer is along the map', () => {
    assert.strictEqual(SpeechMap.timeAtX(580, box, 1600), 800);
  });

  it('stays inside the recording for a pointer dragged off either end', () => {
    assert.strictEqual(SpeechMap.timeAtX(50, box, 1600), 0);
    assert.strictEqual(SpeechMap.timeAtX(5000, box, 1600), 1600);
  });
});

describe('keyTarget — keys on the focused map', () => {
  const from = 100, length = 1600;

  it('steps five seconds with the arrows', () => {
    assert.strictEqual(SpeechMap.keyTarget('ArrowRight', from, length), 105);
    assert.strictEqual(SpeechMap.keyTarget('ArrowUp', from, length), 105);
    assert.strictEqual(SpeechMap.keyTarget('ArrowLeft', from, length), 95);
    assert.strictEqual(SpeechMap.keyTarget('ArrowDown', from, length), 95);
  });

  it('steps a minute with the page keys', () => {
    assert.strictEqual(SpeechMap.keyTarget('PageUp', from, length), 160);
    assert.strictEqual(SpeechMap.keyTarget('PageDown', from, length), 40);
  });

  it('goes to either end with Home and End', () => {
    assert.strictEqual(SpeechMap.keyTarget('Home', from, length), 0);
    assert.strictEqual(SpeechMap.keyTarget('End', from, length), 1600);
  });

  it('never steps out of the recording', () => {
    assert.strictEqual(SpeechMap.keyTarget('ArrowLeft', 2, length), 0);
    assert.strictEqual(SpeechMap.keyTarget('PageUp', 1590, length), 1600);
  });

  it('leaves the page its own keys', () => {
    for (const key of [' ', 'k', 'f', 'Enter', 'Tab', 'Escape']) {
      assert.strictEqual(SpeechMap.keyTarget(key, from, length), null, key);
    }
  });
});

describe('heldTime — the playhead after a seek', () => {
  const sent = { to: 800, at: 1000 };

  it('stays where it was sent while the player still tells the old time', () => {
    assert.strictEqual(SpeechMap.heldTime(120, sent, 1200), 800);
  });

  it('follows the player once it has got there', () => {
    assert.strictEqual(SpeechMap.heldTime(800.4, sent, 1200), 800.4);
  });

  it('follows the player if two seconds later it has still not', () => {
    assert.strictEqual(SpeechMap.heldTime(120, sent, 3001), 120);
  });

  it('follows the player where nothing was sent', () => {
    assert.strictEqual(SpeechMap.heldTime(120, null, 1200), 120);
  });
});

// ---- The strip itself, on a make-believe page ----

const { create: createI18n } = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');

function fakeEl(props) {
  const attrs = {};
  const handlers = {};
  const parts = {};
  return Object.assign({
    attrs, handlers, hidden: false, textContent: '', innerHTML: '', offsetWidth: 0,
    style: { setProperty(name, value) { this[name] = value; } },
    captured: new Set(),
    setAttribute(name, value) { attrs[name] = String(value); },
    removeAttribute(name) { delete attrs[name]; },
    querySelector(sel) { return (parts[sel] = parts[sel] || fakeEl()); },
    addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    setPointerCapture(id) { this.captured.add(id); },
    hasPointerCapture(id) { return this.captured.has(id); },
    releasePointerCapture(id) { this.captured.delete(id); },
  }, props);
}

// The map 1000 px wide from x = 0, over a recording of 1000 s: a pixel is a second.
function fakeRecording(over) {
  const asked = [];
  const answers = {};
  const page = {
    asked, answers, timers: [], clock: 0, sought: [],
    recording: 'talk/video', cues: null, now: 0, length: 1000,
    host: fakeEl({ hidden: true, getBoundingClientRect: () => ({ left: 0, width: 1000 }) }),
  };
  Object.assign(page, over);
  const promised = (name) => new Promise((resolve, reject) => { (answers[name] = answers[name] || []).push({ resolve, reject }); });
  page.answer = async (name, value) => { answers[name].shift().resolve(value); await settled(); };
  page.fail = async (name) => { answers[name].shift().reject(new Error('offline')); await settled(); };
  page.map = SpeechMap.create({
    host: page.host,
    window: {
      setTimeout: (fn, ms) => page.timers.push({ fn, ms }),
      clearTimeout: (id) => { if (id) page.timers[id - 1].fn = () => {}; },
      performance: { now: () => page.clock },
    },
    t: createI18n({ dict: I18N, plurals: PLURALS, lang: 'en', strict: true }).t,
    recording: () => page.recording,
    heard: () => { asked.push(page.recording); return promised('heard'); },
    cues: () => page.cues,
    cueText: (i) => 'cue ' + i,
    paragraphs: () => promised('paragraphs'),
    now: () => page.now,
    length: () => page.length,
    seek: (sec) => page.sought.push(sec),
  });
  page.part = (name) => page.host.querySelector('.speech-map__' + name);
  page.drawn = (name) => page.part(name).attrs.d || '';
  page.fire = (type, event) => {
    const e = Object.assign({
      button: 0, pointerId: 1, pointerType: 'mouse', isKept: false, isPrevented: false,
      preventDefault() { e.isPrevented = true; }, stopPropagation() { e.isKept = true; },
    }, event);
    (page.host.handlers[type] || []).forEach((fn) => fn(e));
    return e;
  };
  return page;
}
const settled = () => new Promise((resolve) => setImmediate(resolve));

const WHISPER = heard([0, 1], [1.5, 2], [2, 2.5], [100, 101]);
const CUES = [{ startMs: 1000, endMs: 3000, text: 'a' }, { startMs: 100000, endMs: 101000, text: 'b' }];

async function drawnRecording(over) {
  const page = fakeRecording(Object.assign({ cues: CUES }, over));
  page.map.refresh();
  await page.answer('heard', WHISPER);
  return page;
}

function quietly(fn) {
  const { warn } = console;
  const said = [];
  console.warn = (...args) => said.push(args.join(' '));
  return Promise.resolve(fn()).finally(() => { console.warn = warn; }).then(() => said);
}

describe('the map opens for a recording', () => {
  it('stays away, and asks for nothing, while there is none to show', () => {
    const page = fakeRecording({ recording: '' });
    page.map.refresh();
    assert.strictEqual(page.host.hidden, true);
    assert.deepStrictEqual(page.asked, []);
  });

  it('takes its place at once and asks for the speech once', () => {
    const page = fakeRecording();
    page.map.refresh();
    page.map.refresh();
    assert.strictEqual(page.host.hidden, false);
    assert.deepStrictEqual(page.asked, ['talk/video']);
  });

  it('draws nothing until the speech and the subtitles are both known', async () => {
    const page = fakeRecording();
    page.map.refresh();
    await page.answer('heard', WHISPER);
    assert.strictEqual(page.drawn('speech[data-weight="medium"]'), '', 'speech alone would read as speech without subtitles');
    page.cues = CUES;
    page.map.refresh();
    assert.strictEqual(page.drawn('speech[data-weight="medium"]'), 'M0 2H2.5V8H0Z');
    assert.strictEqual(page.drawn('subs'), 'M1 9H3V12H1ZM100 9H101V12H100Z');
  });

  it('draws the speech of a video that has no subtitles', async () => {
    const page = await drawnRecording({ cues: [] });
    assert.strictEqual(page.drawn('speech[data-weight="medium"]'), 'M0 2H2.5V8H0Z');
    assert.strictEqual(page.drawn('subs'), '');
  });

  it('goes away with the recording and leaves nothing of it for the next', async () => {
    const page = await drawnRecording();
    page.recording = '';
    page.map.refresh();
    assert.strictEqual(page.host.hidden, true);
    page.recording = 'talk/other';
    page.map.refresh();
    assert.strictEqual(page.host.hidden, false);
    assert.strictEqual(page.drawn('subs') + page.drawn('speech[data-weight="medium"]'), '');
  });

  it('drops the speech of a recording left before it came', async () => {
    const page = fakeRecording({ cues: CUES });
    page.map.refresh();
    page.recording = 'talk/other';
    page.map.refresh();
    await page.answer('heard', WHISPER);
    assert.strictEqual(page.drawn('speech[data-weight="medium"]'), '');
    await page.answer('heard', heard([5, 6]));
    assert.strictEqual(page.drawn('speech[data-weight="sparse"]'), 'M5 2H6V8H5Z');
  });

  it('goes away where the page could not get the subtitles, until it has some', async () => {
    const page = fakeRecording();
    page.map.refresh();
    page.map.giveUp();
    await page.answer('heard', WHISPER);
    assert.strictEqual(page.host.hidden, true, 'an empty band would say that nobody speaks');
    page.cues = CUES;
    page.map.refresh();
    assert.strictEqual(page.host.hidden, false);
    assert.strictEqual(page.drawn('subs'), 'M1 9H3V12H1ZM100 9H101V12H100Z');
  });

  it('goes away where the speech cannot be had, until it is opened anew', async () => {
    const page = fakeRecording({ cues: CUES });
    const said = await quietly(async () => {
      page.map.refresh();
      await page.fail('heard');
      page.map.refresh();
    });
    assert.strictEqual(page.host.hidden, true, 'an empty band would say that nobody speaks');
    assert.strictEqual(page.asked.length, 1);
    assert.match(said.join(), /offline/);
    page.recording = '';
    page.map.refresh();
    page.recording = 'talk/video';
    page.map.refresh();
    assert.strictEqual(page.host.hidden, false);
    assert.strictEqual(page.asked.length, 2);
  });
});

describe('the paragraphs\' ticks', () => {
  const at = (...starts) => starts.map((startMs) => ({ startMs, endMs: startMs + 1 }));

  it('come after the bands', async () => {
    const page = await drawnRecording();
    await page.answer('paragraphs', at(1000, 100000));
    assert.strictEqual(page.drawn('ticks'), 'M1 12V14M100 12V14');
  });

  it('are those of the subtitles shown now, whichever come first', async () => {
    const page = await drawnRecording();
    page.cues = CUES.slice(0, 1);
    page.map.refresh();
    assert.strictEqual(page.drawn('subs'), 'M1 9H3V12H1Z');
    await page.answer('paragraphs', at(1000, 100000));
    assert.strictEqual(page.drawn('ticks'), '');
    await page.answer('paragraphs', at(1000));
    assert.strictEqual(page.drawn('ticks'), 'M1 12V14');
  });

  it('are left out where the transcript cannot be had', async () => {
    const page = await drawnRecording();
    await quietly(() => page.fail('paragraphs'));
    assert.strictEqual(page.host.hidden, false);
    assert.strictEqual(page.drawn('ticks'), '');
  });
});

describe('the playhead', () => {
  const place = (page) => page.part('head').style['--at'];

  it('is as far along as the recording has played', async () => {
    const page = await drawnRecording({ now: 250 });
    assert.strictEqual(place(page), '25.00%');
    page.now = 251;
    page.map.refresh();
    assert.strictEqual(place(page), '25.10%');
  });

  it('is where it was sent until the player gets there, and follows it from then on', async () => {
    const page = await drawnRecording({ now: 100 });
    page.fire('keydown', { key: 'End' });
    assert.strictEqual(place(page), '100.00%');
    page.now = 101;
    page.map.refresh();
    assert.strictEqual(place(page), '100.00%', 'the player still tells the old time');
    page.now = 999;
    page.map.refresh();
    assert.strictEqual(place(page), '99.90%');
    page.now = 990;
    page.map.refresh();
    assert.strictEqual(place(page), '99.00%', 'the player went back by itself');
  });

  it('says its time once a second, in words', async () => {
    const page = await drawnRecording({ now: 61.2 });
    assert.strictEqual(page.host.attrs['aria-valuenow'], '61');
    assert.strictEqual(page.host.attrs['aria-valuemax'], '1000');
    assert.strictEqual(page.host.attrs['aria-valuetext'], '01:01 of 16:40');
    delete page.host.attrs['aria-valuetext'];
    page.now = 61.9;
    page.map.refresh();
    assert.strictEqual(page.host.attrs['aria-valuetext'], undefined);
  });

  it('says one length, in numbers and in words', async () => {
    const page = await drawnRecording({ length: 999.9 });
    assert.strictEqual(page.host.attrs['aria-valuemax'], '1000');
    assert.strictEqual(page.host.attrs['aria-valuetext'], '00:00 of 16:40');
  });
});

describe('the mouse on the map', () => {
  it('reads the time and the subtitle under it', async () => {
    const page = await drawnRecording();
    page.fire('pointermove', { clientX: 2 });
    assert.strictEqual(page.part('tip').hidden, false);
    assert.strictEqual(page.part('time').textContent, '00:02');
    assert.strictEqual(page.part('cue').textContent, 'cue 0');
    page.fire('pointermove', { clientX: 50 });
    assert.strictEqual(page.part('time').textContent, '00:50');
    assert.strictEqual(page.part('cue').textContent, '');
    page.fire('pointerleave');
    assert.strictEqual(page.part('tip').hidden, true);
    assert.deepStrictEqual(page.sought, []);
  });

  it('takes the player where it is let go, once', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', { clientX: 100 });
    page.fire('pointermove', { clientX: 300 });
    page.fire('pointermove', { clientX: 420 });
    assert.deepStrictEqual(page.sought, []);
    page.fire('pointerup', { clientX: 420 });
    assert.deepStrictEqual(page.sought, [420]);
    page.fire('pointermove', { clientX: 500 });
    page.fire('pointerup', { clientX: 500 });
    assert.deepStrictEqual(page.sought, [420]);
  });

  it('takes the player nowhere after Escape, or a press the browser took back', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', { clientX: 100 });
    assert.ok(page.fire('keydown', { key: 'Escape' }).isKept, 'the page has uses of its own for Escape');
    assert.strictEqual(page.host.captured.size, 0);
    page.fire('pointerup', { clientX: 420 });
    page.fire('pointerdown', { clientX: 100 });
    page.fire('pointercancel');
    page.fire('pointerup', { clientX: 420 });
    assert.deepStrictEqual(page.sought, []);
  });

  it('has no use for the other buttons', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', { clientX: 100, button: 2 });
    page.fire('pointerup', { clientX: 100, button: 2 });
    assert.deepStrictEqual(page.sought, []);
  });

  it('drops the press as the recording is left', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', { clientX: 100 });
    page.recording = 'talk/other';
    page.map.refresh();
    page.fire('pointerup', { clientX: 420 });
    assert.deepStrictEqual(page.sought, []);
    assert.strictEqual(page.part('tip').hidden, true);
  });
});

describe('a finger on the map', () => {
  const finger = (x) => ({ clientX: x, pointerType: 'touch' });

  it('takes the player where it taps, with nothing flashing under it', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', finger(100));
    page.fire('pointermove', finger(103));
    assert.strictEqual(page.part('tip').hidden, true);
    page.fire('pointerup', finger(103));
    assert.deepStrictEqual(page.sought, [103]);
  });

  it('reads the map once it has slid along it, or rested on it', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', finger(100));
    page.fire('pointermove', finger(120));
    assert.strictEqual(page.part('time').textContent, '02:00');
    page.fire('pointerup', finger(120));
    assert.strictEqual(page.part('tip').hidden, true, 'no pointer is left to read under');
    page.fire('pointerdown', finger(300));
    page.timers[page.timers.length - 1].fn();
    assert.strictEqual(page.part('tip').hidden, false);
    assert.strictEqual(page.part('time').textContent, '05:00');
    assert.ok(page.fire('contextmenu').isPrevented, 'a long press opens a menu on Android');
  });

  it('chooses nothing where the browser took the touch for a scroll', async () => {
    const page = await drawnRecording();
    page.fire('pointerdown', finger(100));
    page.fire('pointercancel', finger(100));
    page.timers.forEach((timer) => timer.fn());
    assert.strictEqual(page.part('tip').hidden, true);
    assert.deepStrictEqual(page.sought, []);
  });
});

describe('the keyboard on the map', () => {
  it('steps, and keeps the arrows from the page, which steps on them too', async () => {
    const page = await drawnRecording({ now: 100 });
    const pressed = page.fire('keydown', { key: 'ArrowRight' });
    assert.deepStrictEqual(page.sought, [105]);
    assert.ok(pressed.isKept && pressed.isPrevented);
    page.fire('keydown', { key: 'ArrowRight' });
    assert.deepStrictEqual(page.sought, [105, 110], 'the second step starts from the first');
  });

  it('leaves the page its own keys, and the browser its shortcuts', async () => {
    const page = await drawnRecording({ now: 100 });
    assert.ok(!page.fire('keydown', { key: ' ' }).isKept);
    assert.ok(!page.fire('keydown', { key: 'Escape' }).isKept);
    assert.ok(!page.fire('keydown', { key: 'ArrowLeft', altKey: true }).isKept);
    assert.deepStrictEqual(page.sought, []);
  });
});

describe('before anything is known of the recording', () => {
  it('a press or a key leads nowhere', () => {
    const page = fakeRecording({ length: undefined });
    page.map.refresh();
    page.fire('pointermove', { clientX: 400 });
    page.fire('pointerdown', { clientX: 400 });
    page.fire('pointerup', { clientX: 400 });
    page.fire('keydown', { key: 'ArrowRight' });
    assert.deepStrictEqual(page.sought, []);
    assert.strictEqual(page.part('tip').hidden, true);
  });
});
