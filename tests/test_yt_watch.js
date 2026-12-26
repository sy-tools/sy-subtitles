const { describe, it } = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');

// YT_WATCH: test_shrink_site.js runs these tests on the file a deploy publishes.
const W = require(process.env.YT_WATCH || '../site/js/yt_watch');

describe('cuesFromRows', () => {
  it('turns [start, duration, text] rows into the preview\'s cues', () => {
    assert.deepStrictEqual(W.cuesFromRows([[1000, 2000, 'one'], [4000, 1000, 'two']]), [
      { startMs: 1000, endMs: 3000, text: 'one' },
      { startMs: 4000, endMs: 5000, text: 'two' },
    ]);
  });

  it('draws a cue on one line: its line breaks become spaces', () => {
    assert.strictEqual(W.cuesFromRows([[0, 1000, 'a  line\nand\n another ']])[0].text, 'a line and another');
  });

  it('drops rows with no text: YouTube\'s line-append events', () => {
    assert.deepStrictEqual(W.cuesFromRows([[0, 500, '\n'], [500, 500, ''], [1000, 500, 'x']]).map(c => c.text), ['x']);
  });

  it('ends a cue where the next begins, since the preview shows one cue at a time', () => {
    const cues = W.cuesFromRows([[0, 5000, 'a'], [3000, 4000, 'b']]);
    assert.deepStrictEqual(cues.map(c => [c.startMs, c.endMs]), [[0, 3000], [3000, 7000]]);
  });

  it('orders rows by start', () => {
    assert.deepStrictEqual(W.cuesFromRows([[3000, 500, 'b'], [0, 500, 'a']]).map(c => c.text), ['a', 'b']);
  });

  it('skips malformed rows instead of throwing', () => {
    assert.deepStrictEqual(W.cuesFromRows([null, [1, 'x'], ['a', 1, 'y'], [0, 10, 'ok'], [5, -1, 'neg']]).map(c => c.text), ['ok']);
    assert.deepStrictEqual(W.cuesFromRows('nope'), []);
  });
});

describe('watch hash', () => {
  const data = { title: 'A talk', lang: 'en', tlang: 'uk', rows: [[0, 1000, 'привіт & #/?']] };

  it('round-trips the bookmarklet\'s hand-over', () => {
    const hash = W.watchHash('abcDEF123_-', data);
    assert.ok(hash.startsWith('#/watch/abcDEF123_-&s='), hash);
    assert.deepStrictEqual(W.parseWatchHash(hash), { id: 'abcDEF123_-', data: Object.assign({ refusedTlang: '', t: 0 }, data) });
  });

  it('carries the playback time over, and no nonsense for it', () => {
    assert.strictEqual(W.parseWatchHash(W.watchHash('abcDEF123_-', Object.assign({}, data, { t: 923.4 }))).data.t, 923.4);
    for (const t of [-5, 'x', null, Infinity]) {
      assert.strictEqual(W.parseWatchHash(W.watchHash('abcDEF123_-', Object.assign({}, data, { t }))).data.t, 0, String(t));
    }
  });

  it('carries a refused translation over', () => {
    const d = Object.assign({}, data, { tlang: '', refusedTlang: 'uk' });
    assert.strictEqual(W.parseWatchHash(W.watchHash('abcDEF123_-', d)).data.refusedTlang, 'uk');
    assert.strictEqual(W.parseWatchHash(W.watchHash('abcDEF123_-', data)).data.refusedTlang, '');
  });

  it('reads a bare route', () => {
    assert.deepStrictEqual(W.parseWatchHash('#/watch'), { id: '', data: null });
    assert.deepStrictEqual(W.parseWatchHash('#/watch/abcDEF123_-'), { id: 'abcDEF123_-', data: null });
  });

  it('keeps the video when the hand-over is unreadable', () => {
    assert.deepStrictEqual(W.parseWatchHash('#/watch/abcDEF123_-&s=%7Bbroken'), { id: 'abcDEF123_-', data: null });
    assert.deepStrictEqual(W.parseWatchHash('#/watch/abcDEF123_-&s=' + encodeURIComponent('"str"')), { id: 'abcDEF123_-', data: null });
  });

  it('refuses an id that is not a YouTube id', () => {
    assert.deepStrictEqual(W.parseWatchHash('#/watch/<script>'), { id: '', data: null });
  });
});

describe('subtitle cache', () => {
  function memStore() {
    const m = new Map();
    return {
      getItem: k => (m.has(k) ? m.get(k) : null),
      setItem: (k, v) => { m.set(k, String(v)); },
      removeItem: k => { m.delete(k); },
      m,
    };
  }
  const data = n => ({ title: 't' + n, lang: 'en', tlang: '', refusedTlang: '', t: 0, rows: [[0, 1, 'x' + n]] });
  const id = n => ('video' + String(n).padStart(6, '0')).slice(0, 11);

  it('gives back what was saved for a video', () => {
    const s = memStore();
    W.saveWatchSubs(s, id(1), data(1), 1);
    assert.deepStrictEqual(W.loadWatchSubs(s, id(1)), data(1));
    assert.strictEqual(W.loadWatchSubs(s, id(2)), null);
  });

  it('keeps only the most recently saved videos', () => {
    const s = memStore();
    for (let n = 0; n < W.WATCH_CACHE_MAX + 2; n++) W.saveWatchSubs(s, id(n), data(n), n);
    assert.strictEqual(W.loadWatchSubs(s, id(0)), null);
    assert.strictEqual(W.loadWatchSubs(s, id(1)), null);
    assert.deepStrictEqual(W.loadWatchSubs(s, id(W.WATCH_CACHE_MAX + 1)), data(W.WATCH_CACHE_MAX + 1));
  });

  it('survives a full store and a corrupt entry', () => {
    const s = memStore();
    s.setItem = () => { throw new Error('QuotaExceededError'); };
    assert.doesNotThrow(() => W.saveWatchSubs(s, id(1), data(1), 1));
    const t = memStore();
    t.setItem(W.WATCH_CACHE_KEY, '{nope');
    assert.strictEqual(W.loadWatchSubs(t, id(1)), null);
    assert.doesNotThrow(() => W.saveWatchSubs(t, id(1), data(1), 1));
    assert.deepStrictEqual(W.loadWatchSubs(t, id(1)), data(1));
  });
});

describe('trackLabel', () => {
  it('names a track YouTube translates', () => {
    assert.strictEqual(W.trackLabel({ lang: 'en', tlang: 'uk' }), 'EN → UK');
  });
  it('names a track as it is', () => {
    assert.strictEqual(W.trackLabel({ lang: 'uk', tlang: '' }), 'UK');
    assert.strictEqual(W.trackLabel(null), '');
  });
});

function fakeYouTube(opts) {
  opts = opts || {};
  const calls = { alerts: [], setTrack: [], fetched: [], cleared: 0, player: [], unloaded: [] };
  const youTubeWindow = {};
  const popup = { location: null, closed: false, opener: youTubeWindow, close() { this.closed = true; } };
  let entries = opts.entries || [];
  let track = opts.track || {};
  const player = {
    getVideoData: () => ({ video_id: 'abcDEF123_-', title: 'The Spirit' }),
    getPlayerResponse: () => ({ captions: { playerCaptionsTracklistRenderer: { captionTracks: opts.tracks || [] } } }),
    state: opts.state === undefined ? 1 : opts.state,
    muted: !!opts.muted,
    loadModule() { if (opts.remembered) track = opts.remembered; },
    unloadModule(name) { calls.unloaded.push(name); },
    getCurrentTime: () => (opts.at === undefined ? 0 : opts.at),
    getOption: () => track,
    getPlayerState() { return this.state; },
    isMuted() { return this.muted; },
    mute() { this.muted = true; calls.player.push('mute'); },
    unMute() { this.muted = false; calls.player.push('unMute'); },
    playVideo() { calls.player.push('play:' + (this.muted ? 'muted' : 'loud')); Promise.resolve().then(() => { this.state = 1; }); },
    pauseVideo() { this.state = 2; calls.player.push('pause'); },
    setOption(mod, key, value) {
      calls.setTrack.push(value);
      if (value && value.languageCode && !opts.neverLoads && this.state !== 5 && this.state !== -1) {
        const q = 'lang=' + value.languageCode + (value.translationLanguage ? '&tlang=' + value.translationLanguage.languageCode : '');
        const path = '/api/timedtext?v=abcDEF123_-&' + q + '&fmt=srv3';
        const url = (opts.relative ? '' : 'https://www.youtube.com') + path;
        if (opts.via === 'xhr') {
          const x = new g.XMLHttpRequest();
          x.open('GET', url, true);
          if (opts.playerXhrType === 'json') { x.responseType = 'json'; x.response = body(); }
          else x.responseText = JSON.stringify(body());
          x.status = opts.refuseTranslation && value.translationLanguage ? 429 : opts.playerStatus || 200;
          Promise.resolve().then(() => x._fire('load'));
        } else if (opts.via === 'fetch') g.fetch(url);
        else if (opts.via === 'request') g.fetch({ url: url });
        else entries = entries.concat([{ name: url }]);
      }
    },
  };
  function XMLHttpRequest() { this._on = {}; this.responseType = ''; }
  XMLHttpRequest.prototype.open = function () { calls.xhrOpened = (calls.xhrOpened || 0) + 1; };
  XMLHttpRequest.prototype.addEventListener = function (ev, fn) { (this._on[ev] = this._on[ev] || []).push(fn); };
  XMLHttpRequest.prototype._fire = function (ev) { (this._on[ev] || []).forEach(fn => fn.call(this)); };
  function body() {
    return opts.json || { events: [
      { tStartMs: 0, dDurationMs: 1000, segs: [{ utf8: 'Hello ' }, { utf8: 'world' }] },
      { tStartMs: 900, dDurationMs: 10, aAppend: 1, segs: [{ utf8: '\n' }] },
      { tStartMs: 1500, dDurationMs: 500 },
    ] };
  }
  const g = {
    location: { href: 'https://www.youtube.com/watch?v=abcDEF123_-' },
    XMLHttpRequest,
    document: { getElementById: id => (id === 'movie_player' && !opts.noPlayer ? player : null) },
    performance: {
      clearResourceTimings() { calls.cleared++; entries = []; },
      getEntriesByType: () => entries,
    },
    fetch(url) {
      calls.fetched.push(url);
      const status = opts.status || 200;
      const res = {
        ok: status === 200, status,
        json: () => Promise.resolve(body()),
        text: () => Promise.resolve(JSON.stringify(body())),
        clone: () => res,
      };
      return Promise.resolve(res);
    },
    open() { calls.opened = true; return opts.blocked ? null : popup; },
    alert(m) { calls.alerts.push(m); },
    setTimeout: (fn) => { Promise.resolve().then(fn); return 1; },
    URL,
  };
  return { g, calls, popup };
}

const MSG = { noPlayer: 'NOPLAYER', noTracks: 'NOTRACKS', failed: 'FAILED', blocked: 'BLOCKED' };
const BASE = 'https://example.test/app/';
const settle = () => new Promise(r => setTimeout(r, 20));

// Its text alone, as a browser runs a bookmark: a name it took from the module
// around it is not there.
function clickBookmark(page) {
  globalThis.window = page;
  try {
    vm.runInThisContext(decodeURIComponent(W.bookmarkletHref(BASE, MSG).slice('javascript:'.length)));
  } finally {
    delete globalThis.window;
  }
}

describe('ytGrab (the bookmarklet)', () => {
  it('hands the track the viewer has on over to the watch page', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en', translationLanguage: { languageCode: 'uk' } } });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, []);
    assert.deepStrictEqual(f.calls.setTrack.at(-1), { languageCode: 'en', translationLanguage: { languageCode: 'uk' } });
    assert.ok(/[?&]fmt=json3(&|$)/.test(f.calls.fetched.at(-1)), f.calls.fetched.at(-1));
    const got = W.parseWatchHash(f.popup.location.slice(BASE.length));
    assert.ok(f.popup.location.startsWith(BASE + '#/watch/'), f.popup.location);
    assert.deepStrictEqual(got, { id: 'abcDEF123_-', data: {
      title: 'The Spirit', lang: 'en', tlang: 'uk', refusedTlang: '', t: 0, rows: [[0, 1000, 'Hello world'], [900, 10, '\n']],
    } });
  });

  it('leaves the watch tab no handle back to the YouTube page', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' } });
    clickBookmark(f.g);
    await settle();
    assert.strictEqual(f.popup.opener, null);
    assert.ok(f.popup.location.startsWith(BASE + '#/watch/'), f.popup.location);
  });

  it('hands over the moment the viewer was at on YouTube', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, at: 923.4567 });
    clickBookmark(f.g);
    await settle();
    assert.strictEqual(W.parseWatchHash(f.popup.location.slice(BASE.length)).data.t, 923.4);
  });

  it('turns captions off again on YouTube when it turned them on there', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }] });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.unloaded, ['captions']);
  });

  it('turns them off again even when loading the module brought YouTube\'s remembered track on', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'zh-Hans', kind: '' }], remembered: { languageCode: 'zh-Hans', kind: '' } });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.unloaded, ['captions']);
  });

  it('picks Ukrainian for captions that were off, not the track YouTube remembers', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'zh-Hans', kind: '' }], remembered: { languageCode: 'zh-Hans', kind: '' } });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.setTrack.at(-1), { languageCode: 'zh-Hans', kind: '', translationLanguage: { languageCode: 'uk' } });
  });

  it('leaves YouTube\'s captions on when the viewer had them on', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' } });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.unloaded, []);
  });

  it('turns on a Ukrainian track when captions are off and one exists', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }, { languageCode: 'uk', kind: '' }] });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.setTrack.at(-1), { languageCode: 'uk', kind: '' });
  });

  it('otherwise has YouTube translate the English track into Ukrainian', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'de', kind: '' }, { languageCode: 'en', kind: 'asr' }, { languageCode: 'en', kind: '' }] });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.setTrack.at(-1), { languageCode: 'en', kind: '', translationLanguage: { languageCode: 'uk' } });
    assert.strictEqual(W.parseWatchHash(f.popup.location.slice(BASE.length)).data.tlang, 'uk');
  });

  it('reloads the track so its URL is among the timings, even a long-watched page\'s', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' } });
    clickBookmark(f.g);
    await settle();
    assert.strictEqual(f.calls.cleared, 1);
    assert.deepStrictEqual(f.calls.setTrack[0], {});
  });

  it('starts a video not yet played, silently, since YouTube loads no track before playback', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'zh-Hans', kind: '' }], state: 5 });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, []);
    assert.ok(f.popup.location, 'the watch page was opened');
    assert.deepStrictEqual(f.calls.player, ['mute', 'play:muted', 'pause', 'unMute']);
  });

  it('leaves a muted viewer muted after starting the video', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], state: -1, muted: true });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.player, ['mute', 'play:muted', 'pause']);
  });

  it('does not touch a video that is playing or paused', async () => {
    for (const state of [1, 2]) {
      const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], state });
      clickBookmark(f.g);
      await settle();
      assert.deepStrictEqual(f.calls.player, [], 'state ' + state);
    }
  });

  it('pauses the video it started even when the track never loads', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], state: 5, neverLoads: true });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, ['FAILED [track]']);
    assert.deepStrictEqual(f.calls.player, ['mute', 'play:muted', 'pause', 'unMute']);
  });

  for (const via of ['xhr', 'fetch', 'request']) {
    it('finds the track through the player\'s own ' + via + ' when the browser keeps no timings', async () => {
      const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, via });
      clickBookmark(f.g);
      await settle();
      assert.deepStrictEqual(f.calls.alerts, []);
      assert.ok(f.popup.location, 'the watch page was opened');
      assert.strictEqual(f.calls.fetched.length, via === 'xhr' ? 0 : 1, 'YouTube is asked once, by its player: ' + f.calls.fetched);
      assert.deepStrictEqual(W.parseWatchHash(f.popup.location.slice(BASE.length)).data.rows[0], [0, 1000, 'Hello world']);
    });
  }

  it('reads a player answer that came as parsed JSON', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, via: 'xhr', playerXhrType: 'json' });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, []);
    assert.strictEqual(f.calls.fetched.length, 0);
  });

  it('falls back to the original track when YouTube refuses its translation, and says so', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'zh-Hans', kind: '' }], track: { languageCode: 'zh-Hans', kind: '', translationLanguage: { languageCode: 'uk' } }, via: 'xhr', refuseTranslation: true });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, []);
    assert.deepStrictEqual(f.calls.setTrack.at(-1), { languageCode: 'zh-Hans', kind: '' });
    const data = W.parseWatchHash(f.popup.location.slice(BASE.length)).data;
    assert.strictEqual(data.lang, 'zh-Hans');
    assert.strictEqual(data.tlang, '');
    assert.strictEqual(data.refusedTlang, 'uk');
  });

  it('names the refusal when the original track is refused too', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], via: 'xhr', playerStatus: 429 });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, ['FAILED [player http 429]']);
  });

  it('names the refusal the player itself got', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, via: 'xhr', playerStatus: 429 });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, ['FAILED [player http 429]']);
  });

  it('asks again itself, by the URL the timings saw, when it could not read the player\'s answer', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, relative: true });
    clickBookmark(f.g);
    await settle();
    assert.ok(f.calls.fetched.at(-1).startsWith('https://www.youtube.com/api/timedtext?'), f.calls.fetched.at(-1));
    assert.ok(f.popup.location);
  });

  it('puts the page\'s fetch and XHR back as they were, after success and failure', async () => {
    for (const neverLoads of [false, true]) {
      const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, neverLoads });
      const fetchBefore = f.g.fetch, openBefore = f.g.XMLHttpRequest.prototype.open;
      clickBookmark(f.g);
      await settle();
      assert.strictEqual(f.g.fetch, fetchBefore, 'fetch, neverLoads=' + neverLoads);
      assert.strictEqual(f.g.XMLHttpRequest.prototype.open, openBefore, 'XHR open, neverLoads=' + neverLoads);
    }
  });

  it('names what failed: an error answer', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, status: 403 });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, ['FAILED [http 403]']);
    assert.ok(f.popup.closed);
  });

  it('names what failed: a track with no text, rather than an empty page', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], track: { languageCode: 'en' }, json: { events: [{ tStartMs: 0, dDurationMs: 1 }] } });
    clickBookmark(f.g);
    await settle();
    assert.deepStrictEqual(f.calls.alerts, ['FAILED [empty]']);
  });

  it('says so, and opens nothing, off a YouTube video page', () => {
    const f = fakeYouTube({ noPlayer: true });
    clickBookmark(f.g);
    assert.deepStrictEqual(f.calls.alerts, ['NOPLAYER']);
    assert.ok(!f.calls.opened);
  });

  it('says so, and opens nothing, for a video with no captions', () => {
    const f = fakeYouTube({ tracks: [] });
    clickBookmark(f.g);
    assert.deepStrictEqual(f.calls.alerts, ['NOTRACKS']);
    assert.ok(!f.calls.opened);
  });

  it('says so when the browser blocks the new tab', () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], blocked: true });
    clickBookmark(f.g);
    assert.deepStrictEqual(f.calls.alerts, ['BLOCKED']);
  });

  it('closes the tab and says so when the track never loads', async () => {
    const f = fakeYouTube({ tracks: [{ languageCode: 'en', kind: '' }], neverLoads: true });
    let ticks = 0;
    f.g.setTimeout = (fn) => { ticks++; Promise.resolve().then(fn); return ticks; };
    clickBookmark(f.g);
    await settle();
    assert.ok(f.popup.closed);
    assert.deepStrictEqual(f.calls.alerts, ['FAILED [track]']);
    assert.ok(ticks > 5 && ticks < 200, 'polls a bounded number of times: ' + ticks);
  });
});

describe('bookmarkletHref', () => {
  it('is a javascript: URL that carries the page base and messages', () => {
    const href = W.bookmarkletHref(BASE, MSG);
    const [scheme, body] = [href.slice(0, href.indexOf(':')), href.slice(href.indexOf(':') + 1)];
    assert.strictEqual(scheme, 'javascript');
    const code = decodeURIComponent(body);
    assert.match(code, /^void \(function \w+\(/);
    assert.ok(code.includes(JSON.stringify(BASE)) && code.includes('NOTRACKS'));
    assert.doesNotThrow(() => new Function(code.replace(/^void\s*/, '')), 'the bookmark must parse');
  });

  it('survives a browser stripping newlines from a dragged link', () => {
    assert.ok(!/[\n\r]/.test(W.bookmarkletHref(BASE, MSG)));
  });
});
