// Service-worker routing decision — which caching strategy a request gets, and
// when a network-first request stops waiting for the network. The strategy
// mechanics stay in sw.js; only the pure decisions live here.

// Vimeo's player API and static images — safe to serve cache-first.
var IMMUTABLE_PATTERNS = [
  'player.vimeo.com/api',
  '/icon.png',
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

// The deploy's version.json (js/shell_version.js) is never cached: offline it
// has nothing to say, and a cached copy could name an older deploy than the
// page that asks, which would then reload toward it.
function isDeployedVersion(url) {
  try {
    return /\/version\.json$/.test(new URL(url).pathname) && !isApiOrRaw(url);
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

// The deploy names the page's own css/ and js/ and the fonts with
// ?shell=<fingerprint of the file> (tools/stamp_shell_assets.py), so a fresh
// page never runs on files cached before it, and a file no deploy has changed
// is never downloaded again. A stamp names one set of bytes for good. Pages
// does not hold it to that: it has only its latest deploy, and answers any
// stamp with that one's bytes. So what the network gives for a stamp is held
// against it before it is kept (stampOfDigest).
var STAMP = /^[0-9a-f]{12}$/;

function stampOf(url) {
  try {
    var v = new URL(url).searchParams.get('shell') || '';
    return STAMP.test(v) ? v : '';
  } catch (e) {
    return '';
  }
}

// The stamp of a file with this SHA-256 (an ArrayBuffer): `fingerprint` in
// tools/stamp_shell_assets.py. tests/test_sw_routing.js holds the two together.
function stampOfDigest(digest) {
  return Array.from(new Uint8Array(digest, 0, 6), function (byte) {
    return byte.toString(16).padStart(2, '0');
  }).join('');
}

// Which cached copy may answer a network-first request. `asked` is the
// request's stamp ('' for none); `when` is where the request stands:
//   'first'  — before the network is asked,
//   'silent' — the network has taken the request and not answered in time,
//   'failed' — the request failed, which is all a worker sees of being offline.
// The answer is 'none', 'own' (the copy kept under the request's very URL) or
// 'any' (failing that, a copy of the same file under any query).
//
// An unstamped request is plain network-first. A stamped one is answered with
// the bytes its stamp names or by the network: another copy of the file, handed
// over merely because the link was slow, is a new page on an old script — what
// the stamp exists to prevent. Its own copy needs no network at all, and has to
// skip it: Pages serves only the latest deploy, so a page that came from the
// cache would otherwise be given newer scripts than itself. Once the request
// fails, any copy still beats none.
function copyAnswering(asked, when) {
  if (when === 'failed') return 'any';
  if (!asked) return when === 'silent' ? 'any' : 'none';
  return 'own';
}

// The app page is one file, whatever query or hash a navigation carries (a
// sign-in return, ?branch=): a static host ignores both. `pageUrls` are its
// names, './' and 'index.html', as absolute URLs.
function isPageUrl(url, pageUrls) {
  try {
    var u = new URL(url);
    u.search = '';
    u.hash = '';
    return pageUrls.indexOf(u.href) !== -1;
  } catch (e) {
    return false;
  }
}

// Stamped files are kept under their stamps, so a file and the one before it
// lie side by side while a newer deploy loads. Whether `url` is a stamped file
// that nobody asks for any more: it is not among the `wanted`.
function outlivedShellFile(url, wanted) {
  return !!stampOf(url) && wanted.indexOf(url) === -1;
}

// A page the network has answered with is kept only once every stamped file it
// names (`files`) is in the cache. Which are in is learnt by reading the cache
// (beginRead … endRead, given one boolean per file) and by counting files in
// as they are written (came).
//
// came() says when the count is complete; the cache is then read once more
// before the page is taken as whole, and that read has the last word: a file
// counted in may have been dropped since, by this worker clearing up after an
// earlier page or by one installing over the same cache. A file written while
// a read runs may have been looked for a moment too early, so it is taken as
// in whatever that read found.
function arrivalOf(files) {
  var missing = files.slice();
  var cameDuringRead = null;
  return {
    files: files,
    beginRead: function () { cameDuringRead = []; },
    endRead: function (present) {
      var came = cameDuringRead;
      cameDuringRead = null;
      missing = files.filter(function (url, i) { return !present[i] && came.indexOf(url) === -1; });
      return missing.length === 0;
    },
    came: function (url) {
      if (cameDuringRead) { cameDuringRead.push(url); return false; }
      var at = missing.indexOf(url);
      if (at === -1) return false;
      missing.splice(at, 1);
      return missing.length === 0;
    },
  };
}

// The stamps a deployed page carries, as { 'js/x.js': stamp }. Mirrors
// OWN_ASSET in tools/stamp_shell_assets.py; tests/test_sw_routing.js runs the
// two against each other.
var STAMPED_ASSET = /(?:href|src)="((?:css|js)\/[\w.\/-]+\.(?:css|js))\?shell=([0-9a-f]{12})"/g;

function shellStampsIn(html) {
  var stamps = {};
  var m;
  STAMPED_ASSET.lastIndex = 0;
  while ((m = STAMPED_ASSET.exec(html)) !== null) stamps[m[1]] = m[2];
  return stamps;
}

function pickStrategy(url) {
  // MUST stay ahead of the isApiOrRaw branch below, which matches
  // api.github.com too and would route the API network-first (see isApiHost).
  if (isApiHost(url) || isYouTubeHost(url) || isDeployedVersion(url)) return 'network-only';
  if (hasImmutableVersion(url) && (!isApiOrRaw(url) || isCommitPinnedRaw(url))) return 'cache-first';
  if (isNavigation(url) || isApiOrRaw(url)) return 'network-first';
  if (isImmutable(url)) return 'cache-first';
  return 'network-first';
}

// Media never goes through the worker: with a worker in the middle of a
// <video>'s range requests, Chrome's next seek after a few minutes paused dies
// with "data source error". The Cache API cannot store a 206 either.
var MEDIA_DESTINATIONS = ['video', 'audio'];

// Nor does the typo hints' dictionary: their own worker keeps it, and says why
// (js/typo_worker.js). Its companion words_uk.txt does: it grows with every talk
// added, and must keep revalidating or a translator is underlined for vocabulary
// the project has already accepted.
var TYPO_DICTIONARY = /\/dict\/uk_UA\.dawg$/;

function bypassesWorker(url, destination, rangeHeader) {
  return MEDIA_DESTINATIONS.indexOf(destination) !== -1 || !!rangeHeader || TYPO_DICTIONARY.test(new URL(url).pathname);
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
// network: the fetch() promise. cached(why): a promise of the cached copy or of
// undefined, asked with 'silent' when the timer runs out and with 'failed' when
// the network does — a copy may be fit for one and not the other (copyAnswering).
// Resolves to undefined when the network failed and nothing is cached.
function answerInTime(network, cached, timeoutMs, timer) {
  var t = timer || {
    set: function (fn, ms) { return setTimeout(fn, ms); },
    clear: function (h) { clearTimeout(h); },
  };
  function lookup(why) {
    return Promise.resolve(why).then(cached).catch(function () { return undefined; });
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
      lookup('silent').then(function (hit) { if (hit) answer(hit); });
    }, timeoutMs);
    network.then(answer, function () { lookup('failed').then(answer); });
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
    isDeployedVersion: isDeployedVersion,
    isNavigation: isNavigation,
    hasImmutableVersion: hasImmutableVersion,
    isCommitPinnedRaw: isCommitPinnedRaw,
    cacheKeyFor: cacheKeyFor,
    stampOf: stampOf,
    stampOfDigest: stampOfDigest,
    copyAnswering: copyAnswering,
    isPageUrl: isPageUrl,
    outlivedShellFile: outlivedShellFile,
    arrivalOf: arrivalOf,
    shellStampsIn: shellStampsIn,
    pickStrategy: pickStrategy,
    answerInTime: answerInTime,
  };
}
