const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  rateLimitInfo,
  makeManifestError,
  minutesUntilReset,
  reviewStatusFallback,
  staleNotice,
  rawFileUrl,
  isCommitSha,
  sameData,
} = require('../site/js/manifest_fetch');

// header getter double — case-sensitive exact map (production passes a
// case-insensitive r.headers.get, but we query the canonical casing).
function hdr(map) {
  return function (name) {
    return Object.prototype.hasOwnProperty.call(map, name) ? map[name] : null;
  };
}

describe('rateLimitInfo', () => {
  it('flags a 403 with remaining=0 as rate-limited and parses the reset epoch', () => {
    const info = rateLimitInfo(403, hdr({ 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '1700000000' }));
    assert.strictEqual(info.rateLimited, true);
    assert.strictEqual(info.rlReset, 1700000000);
  });
  it('flags a 429 with remaining=0 as rate-limited', () => {
    const info = rateLimitInfo(429, hdr({ 'X-RateLimit-Remaining': '0' }));
    assert.strictEqual(info.rateLimited, true);
    assert.strictEqual(info.rlReset, null);
  });
  it('a 403 with remaining>0 is NOT rate-limited (auth/abuse, not quota)', () => {
    const info = rateLimitInfo(403, hdr({ 'X-RateLimit-Remaining': '12' }));
    assert.strictEqual(info.rateLimited, false);
    assert.strictEqual(info.rlReset, null);
  });
  it('a 500 is never rate-limited regardless of headers', () => {
    const info = rateLimitInfo(500, hdr({ 'X-RateLimit-Remaining': '0' }));
    assert.strictEqual(info.rateLimited, false);
  });
  it('ignores a malformed / non-positive reset header', () => {
    assert.strictEqual(rateLimitInfo(403, hdr({ 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': 'nope' })).rlReset, null);
    assert.strictEqual(rateLimitInfo(403, hdr({ 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '0' })).rlReset, null);
  });
  it('tolerates missing headers and a missing getter', () => {
    assert.strictEqual(rateLimitInfo(403, hdr({})).rateLimited, false);
    assert.strictEqual(rateLimitInfo(403, null).rateLimited, false);
  });
});

describe('makeManifestError', () => {
  it('is an Error carrying status + rate-limit fields and a readable message', () => {
    const e = makeManifestError(403, { rateLimited: true, rlReset: 1700000000 });
    assert.ok(e instanceof Error);
    assert.match(e.message, /403/);
    assert.strictEqual(e.status, 403);
    assert.strictEqual(e.rateLimited, true);
    assert.strictEqual(e.rlReset, 1700000000);
  });
  it('defaults the rate fields when info is missing', () => {
    const e = makeManifestError(500);
    assert.strictEqual(e.status, 500);
    assert.strictEqual(e.rateLimited, false);
    assert.strictEqual(e.rlReset, null);
  });
});

describe('reviewStatusFallback — never clobber good statuses with empties', () => {
  const good = { talks: { a: { status: 'approved' }, b: { status: 'in-progress' } } };
  const cached = { talks: { a: { status: 'approved' } } };
  const empty = { talks: {} };

  it('keeps the current in-memory status when it has entries (ignores cache)', () => {
    assert.strictEqual(reviewStatusFallback(good, cached), good);
  });
  it('falls back to the cached copy when current is empty', () => {
    assert.strictEqual(reviewStatusFallback(empty, cached), cached);
  });
  it('falls back to the cached copy when current is null', () => {
    assert.strictEqual(reviewStatusFallback(null, cached), cached);
  });
  it('returns an empty status set when neither current nor cache has data', () => {
    assert.deepStrictEqual(reviewStatusFallback(empty, empty), { talks: {} });
    assert.deepStrictEqual(reviewStatusFallback(null, null), { talks: {} });
  });
  it('treats a current without a talks map as empty', () => {
    assert.strictEqual(reviewStatusFallback({}, cached), cached);
  });
  it('ignores a cached object that lacks a talks map', () => {
    assert.deepStrictEqual(reviewStatusFallback(empty, {}), { talks: {} });
    assert.deepStrictEqual(reviewStatusFallback(null, {}), { talks: {} });
  });
});

describe('staleNotice — persistent stale-banner content', () => {
  const now = 1700000000 * 1000;
  it('returns null for a fresh (or missing) manifest', () => {
    assert.strictEqual(staleNotice(null, now), null);
    assert.strictEqual(staleNotice({ talks: [] }, now), null);
    assert.strictEqual(staleNotice({ _stale: false }, now), null);
  });
  it('reports offline for a network/http stale reason', () => {
    assert.deepStrictEqual(staleNotice({ _stale: true, _staleReason: 'network' }, now), { key: 'stale.offline', min: null });
    assert.deepStrictEqual(staleNotice({ _stale: true, _staleReason: 'http' }, now), { key: 'stale.offline', min: null });
  });
  it('reports a rate-limit with minutes when a future reset is known', () => {
    assert.deepStrictEqual(
      staleNotice({ _stale: true, _staleReason: 'rate_limit', _rlReset: 1700000000 + 600 }, now),
      { key: 'stale.rate_limit', min: 10 },
    );
  });
  it('falls back to offline when a rate-limit reset is absent or already past', () => {
    assert.deepStrictEqual(staleNotice({ _stale: true, _staleReason: 'rate_limit', _rlReset: null }, now), { key: 'stale.offline', min: null });
    assert.deepStrictEqual(staleNotice({ _stale: true, _staleReason: 'rate_limit', _rlReset: 1700000000 - 100 }, now), { key: 'stale.offline', min: null });
  });
});

describe('sameData — whether an answer says anything the kept copy did not', () => {
  const talk = { id: 'a', title: 'A', videos: [{ slug: 'v', source: { provider: 'vimeo', id: '1' } }], _srtSha: { 'v/uk': '1' } };
  const copy = (value) => JSON.parse(JSON.stringify(value));

  it('holds for two readings of one document', () => {
    assert.strictEqual(sameData(talk, copy(talk)), true);
    assert.strictEqual(sameData([talk], [copy(talk)]), true);
  });
  it('does not hold for a value changed, added or dropped at any depth', () => {
    const changed = copy(talk);
    changed.videos[0].source.id = '2';
    assert.strictEqual(sameData(talk, changed), false);
    assert.strictEqual(sameData(talk, Object.assign(copy(talk), { hasUk: true })), false);
    const dropped = copy(talk);
    delete dropped._srtSha['v/uk'];
    assert.strictEqual(sameData(talk, dropped), false);
    assert.strictEqual(sameData([talk], [talk, talk]), false);
  });
  it('does not mind the order of keys: a talk taken over from the kept list and one just parsed differ in it', () => {
    assert.strictEqual(sameData({ a: 1, b: 2 }, { b: 2, a: 1 }), true);
    assert.strictEqual(sameData([1, 2], [2, 1]), false);
  });
  it('takes a field with no value for an absent one, as the stored copy does', () => {
    assert.strictEqual(sameData({ a: 1, b: undefined }, { a: 1 }), true);
    assert.strictEqual(sameData({ a: 1 }, { a: 1, b: undefined }), true);
    assert.strictEqual(sameData({ a: null }, {}), false);
    assert.strictEqual(sameData({ a: '' }, { a: null }), false);
  });
  it('compares a map keyed by folder names with its stored copy', () => {
    const bySlug = Object.create(null);
    bySlug.v = ['uk'];
    assert.strictEqual(sameData(bySlug, { v: ['uk'] }), true);
  });
  it('tells a list from a map and anything from nothing', () => {
    assert.strictEqual(sameData([], {}), false);
    assert.strictEqual(sameData(null, {}), false);
    assert.strictEqual(sameData({}, null), false);
    assert.strictEqual(sameData(null, null), true);
    assert.strictEqual(sameData(1, '1'), false);
  });
});

describe('minutesUntilReset', () => {
  const now = 1700000000 * 1000;
  it('rounds the minutes until reset up', () => {
    assert.strictEqual(minutesUntilReset(1700000000 + 60, now), 1);
    assert.strictEqual(minutesUntilReset(1700000000 + 61, now), 2);
  });
  it('returns 0 when the reset is already in the past', () => {
    assert.strictEqual(minutesUntilReset(1700000000 - 100, now), 0);
  });
  it('returns null when there is no reset', () => {
    assert.strictEqual(minutesUntilReset(null, now), null);
    assert.strictEqual(minutesUntilReset(0, now), null);
  });
});

describe('rawFileUrl — content is read at the manifest commit, never at the branch', () => {
  const ROOT = 'https://raw.githubusercontent.com/o/r';
  const C = '0123456789abcdef0123456789abcdef01234567';
  it('pins the commit and tags the FULL blob sha, so the tag names the bytes', () => {
    // The service worker shares this key across commits; a short prefix could be
    // matched by a crafted blob in another commit (see sw_routing cacheKeyFor).
    const BLOB = 'ab12cd34ef' + '0'.repeat(30);
    assert.strictEqual(
      rawFileUrl(ROOT, C, 'main', 'talks/x/final/uk.srt', BLOB),
      ROOT + '/' + C + '/talks/x/final/uk.srt?v=' + BLOB,
    );
  });
  it('without a known commit reads the branch and claims no version', () => {
    // A ?v= on a branch URL would be cached as immutable while the CDN may
    // still hold the previous bytes under that path.
    assert.strictEqual(rawFileUrl(ROOT, '', 'main', 'talks/x/meta.yaml', 'ab12cd34'), ROOT + '/main/talks/x/meta.yaml');
    assert.strictEqual(rawFileUrl(ROOT, 'abc1234', 'main', 'talks/x/meta.yaml', 'ab12cd34'), ROOT + '/main/talks/x/meta.yaml');
  });
  it('pins the commit even when the blob sha is unknown', () => {
    assert.strictEqual(rawFileUrl(ROOT, C, 'main', 'talks/x/transcript_uk.txt', ''), ROOT + '/' + C + '/talks/x/transcript_uk.txt');
  });
  it('encodes each segment of the branch it reads at, keeping its slashes', () => {
    assert.strictEqual(rawFileUrl(ROOT, '', 'feat/a b', 'talks/x/meta.yaml'), ROOT + '/feat/a%20b/talks/x/meta.yaml');
    assert.strictEqual(rawFileUrl(ROOT, '', 'a?b', 'p'), ROOT + '/a%3Fb/p');
  });
  it('encodes each segment of the path, so none can end it or climb out of the commit', () => {
    [C, ''].forEach(function (commit) {
      const base = ROOT + '/' + (commit || 'main') + '/';
      const url = rawFileUrl(ROOT, commit, 'main', 'talks/..\\..\\evil/a?v=1#/uk.srt', '');
      assert.strictEqual(url, base + 'talks/..%5C..%5Cevil/a%3Fv%3D1%23/uk.srt');
      assert.strictEqual(new URL(url).href, url);
    });
  });
  it('refuses a path with a "." or ".." segment', () => {
    ['talks/../x', './x', 'talks/x/..'].forEach(function (path) {
      assert.throws(function () { rawFileUrl(ROOT, C, 'main', path, ''); }, /segment/);
      assert.throws(function () { rawFileUrl(ROOT, '', 'main', path, ''); }, /segment/);
    });
  });
});

describe('isCommitSha — whether a read can be pinned', () => {
  const C = '0123456789abcdef0123456789abcdef01234567';
  it('accepts a full lowercase sha only', () => {
    assert.strictEqual(isCommitSha(C), true);
    ['', null, undefined, 'main', 'abc1234', C.toUpperCase(), C + '0'].forEach(function (c) {
      assert.strictEqual(isCommitSha(c), false, String(c));
    });
  });
  it('agrees with rawFileUrl about which reads are pinned', () => {
    ['', 'main', 'abc1234', C].forEach(function (c) {
      const url = rawFileUrl('https://raw.githubusercontent.com/o/r', c, 'main', 'x.txt', 'b'.repeat(40));
      assert.strictEqual(url.indexOf('/main/') === -1, isCommitSha(c), String(c));
    });
  });
});

describe('fetchRetrying', () => {
  const { fetchRetrying } = require('../site/js/manifest_fetch');
  const networkError = () => new TypeError('Load failed');
  const noWait = () => Promise.resolve();

  function scripted(outcomes) {
    const calls = [];
    const fetchImpl = (url, init) => {
      calls.push({ url, init });
      const next = outcomes[calls.length - 1];
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
    };
    return { fetchImpl, calls };
  }

  it('answers with the response once a dropped request goes through on a later try', async () => {
    const ok = { ok: true, status: 200 };
    const { fetchImpl, calls } = scripted([networkError(), networkError(), ok]);
    const r = await fetchRetrying(fetchImpl, 'u', { headers: { a: 1 } }, { delays: [1, 1], wait: noWait });
    assert.strictEqual(r, ok);
    assert.strictEqual(calls.length, 3);
    assert.deepStrictEqual(calls.map((c) => c.init), [{ headers: { a: 1 } }, { headers: { a: 1 } }, { headers: { a: 1 } }]);
  });

  it('rejects with the last network error once every try has failed', async () => {
    const last = networkError();
    const { fetchImpl, calls } = scripted([networkError(), networkError(), last]);
    await assert.rejects(fetchRetrying(fetchImpl, 'u', {}, { delays: [1, 1], wait: noWait }), (e) => e === last);
    assert.strictEqual(calls.length, 3);
  });

  it('waits the given delays between tries', async () => {
    const waited = [];
    const { fetchImpl } = scripted([networkError(), networkError(), { ok: true }]);
    await fetchRetrying(fetchImpl, 'u', {}, { delays: [1000, 3000], wait: (ms) => { waited.push(ms); return Promise.resolve(); } });
    assert.deepStrictEqual(waited, [1000, 3000]);
  });

  it('hands an HTTP error response back without retrying it', async () => {
    const notFound = { ok: false, status: 404 };
    const { fetchImpl, calls } = scripted([notFound]);
    assert.strictEqual(await fetchRetrying(fetchImpl, 'u', {}, { delays: [1, 1], wait: noWait }), notFound);
    assert.strictEqual(calls.length, 1);
  });

  it('does not retry an aborted request', async () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    const { fetchImpl, calls } = scripted([abort, { ok: true }]);
    await assert.rejects(fetchRetrying(fetchImpl, 'u', {}, { delays: [1], wait: noWait }), (e) => e === abort);
    assert.strictEqual(calls.length, 1);
  });

  it('fails at once when the device says it is offline, so the offline fallback is not delayed', async () => {
    const { fetchImpl, calls } = scripted([networkError(), { ok: true }]);
    await assert.rejects(fetchRetrying(fetchImpl, 'u', {}, { delays: [1], wait: noWait, online: () => false }));
    assert.strictEqual(calls.length, 1);
  });

  it('does not retry a request the network never answered: the silence would only be waited out again', async () => {
    const silent = new TypeError('No answer in 8000 ms');
    silent.timedOut = true;
    const { fetchImpl, calls } = scripted([silent, { ok: true }]);
    await assert.rejects(fetchRetrying(fetchImpl, 'u', {}, { delays: [1], wait: noWait }), (e) => e === silent);
    assert.strictEqual(calls.length, 1);
  });
});

describe('fetchAnsweredWithin — a network that takes the request and says nothing', () => {
  const { fetchAnsweredWithin, FETCH_ANSWER_TIMEOUT_MS } = require('../site/js/manifest_fetch');
  const { isOfflineError } = require('../site/js/offline_fallback');

  function manualTimer() {
    const t = { pending: null, ms: null, cleared: false };
    t.set = (fn, ms) => { t.pending = fn; t.ms = ms; return 1; };
    t.clear = () => { t.cleared = true; t.pending = null; };
    t.fire = () => { const fn = t.pending; t.pending = null; if (fn) fn(); };
    return t;
  }
  // A fetch that honours its signal the way the real one does.
  function silentFetch() {
    const seen = {};
    const fetchImpl = (url, init) => {
      seen.init = init;
      return new Promise((resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const e = new Error('The operation was aborted.');
          e.name = 'AbortError';
          reject(e);
        });
      });
    };
    return { fetchImpl, seen };
  }

  it('waits a while for an answer, not forever', () => {
    assert.ok(FETCH_ANSWER_TIMEOUT_MS >= 5000 && FETCH_ANSWER_TIMEOUT_MS <= 15000, String(FETCH_ANSWER_TIMEOUT_MS));
  });

  it('hands back an answer that comes in time, and stops the timer', async () => {
    const timer = manualTimer();
    const ok = { ok: true, status: 200 };
    const r = await fetchAnsweredWithin(() => Promise.resolve(ok), 'u', {}, 8000, { timer });
    assert.strictEqual(r, ok);
    assert.ok(timer.cleared);
    assert.strictEqual(timer.ms, 8000);
  });

  it('passes the caller\'s init on, with a signal of its own', async () => {
    const timer = manualTimer();
    let seen;
    await fetchAnsweredWithin((u, init) => { seen = init; return Promise.resolve({ ok: true }); }, 'u', { headers: { a: 1 } }, 8000, { timer });
    assert.deepStrictEqual(seen.headers, { a: 1 });
    assert.ok(seen.signal, 'no signal to abort the silent request with');
  });

  it('gives up past the timeout with an offline-shaped error, and aborts the request', async () => {
    const timer = manualTimer();
    const { fetchImpl, seen } = silentFetch();
    const got = fetchAnsweredWithin(fetchImpl, 'u', {}, 8000, { timer });
    timer.fire();
    await assert.rejects(got, (e) => e.timedOut === true && isOfflineError(e, true));
    assert.strictEqual(seen.init.signal.aborted, true, 'the silent request was left open');
  });

  it('gives up even on a fetch that ignores its signal', async () => {
    const timer = manualTimer();
    const got = fetchAnsweredWithin(() => new Promise(() => {}), 'u', {}, 8000, { timer });
    timer.fire();
    await assert.rejects(got, (e) => e.timedOut === true);
  });

  it('hands a network error back as it is', async () => {
    const timer = manualTimer();
    const err = new TypeError('Load failed');
    await assert.rejects(fetchAnsweredWithin(() => Promise.reject(err), 'u', {}, 8000, { timer }), (e) => e === err);
    assert.ok(timer.cleared);
  });

  it('leaves a request the caller can abort itself to the caller', async () => {
    const timer = manualTimer();
    const signal = new AbortController().signal;
    let seen;
    await fetchAnsweredWithin((u, init) => { seen = init; return Promise.resolve({ ok: true }); }, 'u', { signal }, 8000, { timer });
    assert.strictEqual(seen.signal, signal);
    assert.strictEqual(timer.ms, null, 'a timer was set over the caller\'s own signal');
  });

  it('defaults to the real setTimeout and AbortController', async () => {
    const { fetchImpl } = silentFetch();
    await assert.rejects(fetchAnsweredWithin(fetchImpl, 'u', {}, 5), (e) => e.timedOut === true);
  });
});
