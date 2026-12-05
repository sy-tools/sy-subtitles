// Service-worker routing decision — which caching strategy a request gets, and
// when a network-first request stops waiting for the network. The strategy
// mechanics stay in sw.js; only the pure decisions live here.

// Vimeo's player API and static images — safe to serve cache-first.
//
// The two hunspell files are here for their size: 9 MB that changes only when
// the dictionary is re-vendored. Re-fetching them each session, for a feature
// the user has already switched on, is the one cost that would make the typo
// hints not worth having. Their companion words_uk.txt is deliberately absent —
// it grows with every talk added, and must keep revalidating or a translator is
// underlined for vocabulary the project has already accepted.
var IMMUTABLE_PATTERNS = [
  'player.vimeo.com/api',
  '/icon.png',
  '/dict/uk_UA.aff',
  '/dict/uk_UA.dic',
];

function isImmutable(url) {
  return IMMUTABLE_PATTERNS.some(function (p) { return url.indexOf(p) !== -1; });
}

function isApiOrRaw(url) {
  // The actual host, not a substring: "https://evil.com/?x=api.github.com"
  // must not match. Neither host has a subdomain form, so exact match is right.
  try {
    var h = new URL(url).hostname;
    return h === 'api.github.com' || h === 'raw.githubusercontent.com';
  } catch (e) {
    return false;
  }
}

function isApiHost(url) {
  // Routed network-only so the worker NEVER caches it: offline, the app's
  // fetch must genuinely fail so it falls back to its own manifest and shows
  // the "offline" badge. A cached 200 would make it believe it is online
  // (navigator.onLine is unreliable when the link is up but the internet is not).
  try {
    return new URL(url).hostname === 'api.github.com';
  } catch (e) {
    return false;
  }
}

// The YouTube player: the IFrame API is a loader for a versioned player
// script it names itself, so a cached copy pins an old player — and offline
// there is no video to play anyway. Never cached.
var YOUTUBE_HOSTS = ['www.youtube.com', 'youtube.com', 's.ytimg.com'];

function isYouTubeHost(url) {
  try {
    return YOUTUBE_HOSTS.indexOf(new URL(url).hostname) !== -1;
  } catch (e) {
    return false;
  }
}

function isNavigation(url) {
  return url.endsWith('/') || url.endsWith('/index.html') || url.indexOf('sy-subtitles/#') !== -1;
}

// Repo content is fetched with a ?v=<blob sha> tag, which marks the URL as
// content-addressed. On raw.githubusercontent that holds only for a
// commit-pinned path (see below). A file read from the branch because the
// manifest commit is unknown (js/manifest_fetch.js rawFileUrl) carries no v.
function hasImmutableVersion(url) {
  try {
    return !!new URL(url).searchParams.get('v');
  } catch (e) {
    return false;
  }
}

// raw.githubusercontent keys its CDN cache on the path alone: a query string
// does not bust it, and for minutes after a push main/<file>?v=<new blob> still
// returns the OLD bytes. Only a URL whose ref segment is a full commit sha is
// immutable for real, because the path itself changes with every commit.
var RAW_COMMIT_PATH = /^\/[^/]+\/[^/]+\/([0-9a-f]{40})\//;

function isCommitPinnedRaw(url) {
  try {
    var u = new URL(url);
    return u.hostname === 'raw.githubusercontent.com' && RAW_COMMIT_PATH.test(u.pathname);
  } catch (e) {
    return false;
  }
}

// The cache key of commit-pinned content drops the commit when ?v= is a FULL
// blob sha: that sha names the bytes, and keyed by commit every file would be
// downloaded again after any commit, a bot status update included. A short
// prefix keeps the commit: raw serves any commit of the repo's network (a
// fork's included), and a crafted blob matching 8 hex digits there must not
// answer for the real file under a shared key.
var FULL_BLOB_SHA = /^[0-9a-f]{40}$/;

function cacheKeyFor(url) {
  if (!isCommitPinnedRaw(url)) return url;
  var u = new URL(url);
  if (!FULL_BLOB_SHA.test(u.searchParams.get('v') || '')) return url;
  u.pathname = u.pathname.replace(RAW_COMMIT_PATH, function (m, sha) { return m.replace(sha, '@'); });
  return u.toString();
}

// The deploy stamps the page's own css/ and js/ with ?shell=<version>
// (tools/stamp_shell_assets.py) so a fresh page never runs on files cached
// before it. The bytes are those of the same path, one deploy later: keyed
// without the stamp, a file keeps one entry instead of one per deploy, and an
// offline page of any version finds it.
function shellCacheKey(url) {
  var u = new URL(url);
  if (!u.searchParams.has('shell')) return url;
  u.searchParams.delete('shell');
  return u.toString();
}

function pickStrategy(url) {
  // MUST stay ahead of the isApiOrRaw branch below, which matches
  // api.github.com too and would route the API network-first (see isApiHost).
  if (isApiHost(url) || isYouTubeHost(url)) return 'network-only';
  if (hasImmutableVersion(url) && (!isApiOrRaw(url) || isCommitPinnedRaw(url))) return 'cache-first';
  if (isNavigation(url) || isApiOrRaw(url)) return 'network-first';
  if (isImmutable(url)) return 'cache-first';
  return 'network-first';
}

// Media never goes through the worker: with a worker in the middle of a
// <video>'s range requests, Chrome's next seek after a few minutes paused dies
// with "data source error". The Cache API cannot store a 206 either.
var MEDIA_DESTINATIONS = ['video', 'audio'];

function bypassesWorker(destination, rangeHeader) {
  return MEDIA_DESTINATIONS.indexOf(destination) !== -1 || !!rangeHeader;
}

// A network can take a request and never answer it: a phone with signal and no
// data, a café Wi-Fi that has lost its uplink. Nothing fails, so fetch() never
// settles and a page waiting on a parser-blocking script never boots. Past
// `timeoutMs` without an answer the cached copy is given instead; with no copy
// there is nothing better to give, so the wait goes on. The timer stops at the
// answer — fetch() settles on the headers (in Firefox, on the body's first
// byte) — so a slow download is never cut.
// The network is not abandoned: whatever it answers later still reaches the
// caller's own .then, which is where the cache gets refreshed.
//
// network: the fetch() promise. cached(): a promise of the cached copy or of
// undefined. Resolves to undefined when the network failed and nothing is cached.
function answerInTime(network, cached, timeoutMs, timer) {
  var t = timer || {
    set: function (fn, ms) { return setTimeout(fn, ms); },
    clear: function (h) { clearTimeout(h); },
  };
  function lookup() {
    return Promise.resolve().then(cached).catch(function () { return undefined; });
  }
  return new Promise(function (resolve) {
    var answered = false;
    var handle;
    function answer(response) {
      if (answered) return;
      answered = true;
      t.clear(handle);
      resolve(response);
    }
    handle = t.set(function () {
      lookup().then(function (hit) { if (hit) answer(hit); });
    }, timeoutMs);
    network.then(answer, function () { lookup().then(answer); });
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    bypassesWorker: bypassesWorker,
    IMMUTABLE_PATTERNS: IMMUTABLE_PATTERNS,
    isImmutable: isImmutable,
    isApiOrRaw: isApiOrRaw,
    isApiHost: isApiHost,
    isYouTubeHost: isYouTubeHost,
    isNavigation: isNavigation,
    hasImmutableVersion: hasImmutableVersion,
    isCommitPinnedRaw: isCommitPinnedRaw,
    cacheKeyFor: cacheKeyFor,
    shellCacheKey: shellCacheKey,
    pickStrategy: pickStrategy,
    answerInTime: answerInTime,
  };
}
