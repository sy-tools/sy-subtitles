// A rate-limit or offline failure degrades to the cached manifest (flagged
// stale) instead of a blank index. Unauthenticated REST is ~60 req/h, so a
// 403 with remaining=0 is common; GitHub exposes X-RateLimit-* cross-origin.

// rlReset: epoch seconds, or null.
function rateLimitInfo(status, headerGet) {
  var get = typeof headerGet === 'function' ? headerGet : function () { return null; };
  var remaining = get('X-RateLimit-Remaining');
  // PRIMARY limit only: secondary limits send 403 with Retry-After and no
  // remaining=0, and fall through to the generic 'http' path.
  var limited = (status === 403 || status === 429) && remaining === '0';
  var rlReset = null;
  if (limited) {
    var raw = get('X-RateLimit-Reset');
    var n = raw != null ? parseInt(raw, 10) : NaN;
    if (isFinite(n) && n > 0) rlReset = n;
  }
  return { rateLimited: limited, rlReset: rlReset };
}

// Thrown when there is NO cache to fall back on.
function makeManifestError(status, info) {
  var e = new Error('API ' + status);
  e.status = status;
  e.rateLimited = !!(info && info.rateLimited);
  e.rlReset = (info && info.rlReset) || null;
  return e;
}

// A failed refetch must NOT replace good statuses with an empty set: that
// zeros every filter and stat count on the index.
function reviewStatusFallback(current, cached) {
  if (current && current.talks && Object.keys(current.talks).length) return current;
  if (cached && cached.talks) return cached;
  return { talks: {} };
}

// Whether an answer says anything the kept copy did not. Key order says nothing:
// a talk taken over from the kept list and one just parsed differ in it. Nor
// does a field with no value: the stored copy leaves it out.
function sameData(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  return Object.keys(a).every(function (k) { return sameData(a[k], b[k]); })
    && Object.keys(b).every(function (k) { return b[k] === undefined || Object.prototype.hasOwnProperty.call(a, k); });
}

// A rate limit with no known future reset shows the generic offline message.
function staleNotice(manifest, nowMs) {
  if (!manifest || !manifest._stale) return null;
  if (manifest._staleReason === 'rate_limit') {
    var min = minutesUntilReset(manifest._rlReset, nowMs);
    if (min) return { key: 'stale.rate_limit', min: min };
  }
  return { key: 'stale.offline', min: null };
}

function minutesUntilReset(rlReset, nowMs) {
  if (!rlReset) return null;
  var ms = rlReset * 1000 - nowMs;
  if (ms <= 0) return 0;
  return Math.ceil(ms / 60000);
}

// Only a full commit sha gives a raw path that is new with every commit; a
// branch read must never be recorded as the content of a blob sha.
function isCommitSha(commit) {
  return /^[0-9a-f]{40}$/.test(commit || '');
}

// At a commit, the path is new per commit, so the raw CDN cannot serve a copy
// from before the push, and ?v=<full blob sha> lets the service worker cache
// it once per content (a short prefix is unsafe across commits). A branch read
// carries no version: its CDN copy may lag a push by minutes.
//
// The path is encoded by segment and may not climb: the service worker keeps the
// answer under the blob sha without checking the bytes, so a path that left the
// commit would put another file's text under a real file's key.
function rawFileUrl(rawRoot, commit, branch, path, blobSha) {
  var segments = path.split('/');
  segments.forEach(function (s) {
    if (s === '.' || s === '..') throw new Error('Refusing a "' + s + '" segment in a repository path: ' + path);
  });
  var encoded = segments.map(encodeURIComponent).join('/');
  if (!isCommitSha(commit)) return rawRoot + '/' + branch.split('/').map(encodeURIComponent).join('/') + '/' + encoded;
  return rawRoot + '/' + commit + '/' + encoded + (blobSha ? '?v=' + blobSha : '');
}

// A phone on a cellular link loses a request now and then, and WebKit reports
// it as a bare TypeError ("Load failed"). With nothing cached yet (a first
// visit, a private window) a read the view cannot do without would end the
// page on that one drop, so it is asked again before anyone sees an error.
// Only fetch()'s own rejection is retried: a response, even an error, is the
// server's answer; an abort was asked for; a device that says it is offline
// would only delay its offline fallback.
var FETCH_RETRY_DELAYS_MS = [1000, 3000];

// A request the network never answered (fetchAnsweredWithin) is not asked
// again either: the silence would only be waited out a second time.
//
// opts: { delays: [ms...], wait(ms) -> Promise, online() -> bool }
function fetchRetrying(fetchImpl, url, init, opts) {
  var o = opts || {};
  var delays = o.delays || FETCH_RETRY_DELAYS_MS;
  var wait = o.wait || function (ms) { return new Promise(function (res) { setTimeout(res, ms); }); };
  var online = o.online || function () { return true; };
  function attempt(n) {
    return fetchImpl(url, init).catch(function (err) {
      var retryable = err && err.name !== 'AbortError' && !err.timedOut && n < delays.length && online() !== false;
      if (!retryable) throw err;
      return wait(delays[n]).then(function () { return attempt(n + 1); });
    });
  }
  return attempt(0);
}

// A network can take a request and never answer it: a phone with signal and no
// data, a café Wi-Fi that has lost its uplink. Nothing fails, so fetch() never
// settles, and the index waits on the Trees API for good, with the manifest it
// would fall back to sitting in localStorage. Past this long without an answer
// the read is given up as a network error, which every caller already handles
// (the cached manifest, the offline message). It times the answer only — the
// timer stops when fetch() settles, so a slow body is never cut. The Trees API
// answers in about 0.5 s; the service worker gives its cached copies at 4 s
// (sw.js NETWORK_ANSWER_TIMEOUT_MS), so a read it can answer never gets here.
var FETCH_ANSWER_TIMEOUT_MS = 8000;

// deps: { timer: { set(fn, ms), clear(h) }, AbortController } — for tests.
function fetchAnsweredWithin(fetchImpl, url, init, ms, deps) {
  var d = deps || {};
  var t = d.timer || {
    set: function (fn, delay) { return setTimeout(fn, delay); },
    clear: function (h) { clearTimeout(h); },
  };
  var Ctl = d.AbortController || (typeof AbortController !== 'undefined' ? AbortController : null);
  // A caller that holds its own signal decides itself when to stop.
  if (!Ctl || (init && init.signal)) return fetchImpl(url, init);
  var ctl = new Ctl();
  var opts = {};
  Object.keys(init || {}).forEach(function (k) { opts[k] = init[k]; });
  opts.signal = ctl.signal;
  return new Promise(function (resolve, reject) {
    var settled = false;
    var handle = t.set(function () {
      if (settled) return;
      settled = true;
      ctl.abort();
      // Shaped as fetch()'s own network error, so isOfflineError and every
      // offline fallback take it for one.
      var e = new TypeError('No answer in ' + ms + ' ms');
      e.timedOut = true;
      reject(e);
    }, ms);
    fetchImpl(url, opts).then(function (r) {
      if (settled) return;
      settled = true;
      t.clear(handle);
      resolve(r);
    }, function (err) {
      if (settled) return;
      settled = true;
      t.clear(handle);
      reject(err);
    });
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    fetchRetrying: fetchRetrying,
    fetchAnsweredWithin: fetchAnsweredWithin,
    FETCH_ANSWER_TIMEOUT_MS: FETCH_ANSWER_TIMEOUT_MS,
    FETCH_RETRY_DELAYS_MS: FETCH_RETRY_DELAYS_MS,
    rateLimitInfo: rateLimitInfo,
    makeManifestError: makeManifestError,
    minutesUntilReset: minutesUntilReset,
    reviewStatusFallback: reviewStatusFallback,
    staleNotice: staleNotice,
    rawFileUrl: rawFileUrl,
    isCommitSha: isCommitSha,
    sameData: sameData,
  };
}
