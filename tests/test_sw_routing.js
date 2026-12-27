// Unit coverage for the service-worker routing decision (site/js/sw_routing.js).
//
// The predicates that decide which caching strategy a request gets used to live
// inline in sw.js, where only the slow, flaky Playwright E2E could reach them —
// yet that decision is exactly where the real bugs hide (the host-vs-substring
// guard in isApiOrRaw, the navigation URL forms). Extracting them into a single-
// source module lets the fast Node suite pin every branch deterministically;
// sw.js loads the SAME file via importScripts.

const { describe, it } = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  isImmutable,
  isApiOrRaw,
  isApiHost,
  isNavigation,
  hasImmutableVersion,
  pickStrategy,
  cacheKeyFor,
  stampOf,
  stampOfDigest,
  shellStampsIn,
  copyAnswering,
  isPageUrl,
  outlivedShellFile,
  arrivalOf,
  answerInTime,
} = require('../site/js/sw_routing');

const C1 = 'a'.repeat(40);
const C2 = '0123456789abcdef0123456789abcdef01234567';
const pinned = (c, path, v) => 'https://raw.githubusercontent.com/o/r/' + c + '/' + path + (v ? '?v=' + v : '');

describe('isImmutable — versioned/static assets safe to cache-first', () => {
  it('matches every immutable pattern', () => {
    assert.strictEqual(isImmutable('https://player.vimeo.com/api/player.js'), true);
    assert.strictEqual(isImmutable('https://sy-tools.github.io/sy-subtitles/icon.png'), true);
  });
  it('does NOT match Vimeo player iframe/video URLs (only /api is immutable)', () => {
    assert.strictEqual(isImmutable('https://player.vimeo.com/video/123456'), false);
  });
  it('does NOT match the app shell or app assets', () => {
    assert.strictEqual(isImmutable('https://sy-tools.github.io/sy-subtitles/js/app.js'), false);
    assert.strictEqual(isImmutable('https://sy-tools.github.io/sy-subtitles/index.html'), false);
  });
});

describe('isApiOrRaw — exact host match, never a substring', () => {
  it('matches the GitHub API and raw hosts', () => {
    assert.strictEqual(isApiOrRaw('https://api.github.com/git/trees/main?recursive=1'), true);
    assert.strictEqual(isApiOrRaw('https://raw.githubusercontent.com/sy-tools/sy-subtitles/state/review-status.json'), true);
  });
  it('does NOT match github.com or other github subdomains', () => {
    assert.strictEqual(isApiOrRaw('https://github.com/sy-tools/sy-subtitles'), false);
    assert.strictEqual(isApiOrRaw('https://sub.api.github.com/x'), false);
  });
  it('SECURITY: a foreign host with the API host in its path/query is NOT matched', () => {
    assert.strictEqual(isApiOrRaw('https://evil.com/?x=api.github.com'), false);
    assert.strictEqual(isApiOrRaw('https://api.github.com.evil.com/git/trees'), false);
  });
  it('returns false for a malformed or empty URL without throwing', () => {
    assert.strictEqual(isApiOrRaw('not a url'), false);
    assert.strictEqual(isApiOrRaw(''), false);
  });
});

describe('isNavigation — the app shell / HTML document', () => {
  it('matches the directory root, index.html, and a hash deep-link', () => {
    assert.strictEqual(isNavigation('https://sy-tools.github.io/sy-subtitles/'), true);
    assert.strictEqual(isNavigation('https://sy-tools.github.io/sy-subtitles/index.html'), true);
    assert.strictEqual(isNavigation('https://sy-tools.github.io/sy-subtitles/#/preview/1979-09-27_foo'), true);
  });
  it('does NOT match a plain asset path', () => {
    assert.strictEqual(isNavigation('https://sy-tools.github.io/sy-subtitles/js/app.js'), false);
  });
  it('documents the current quirk: a root with a query string is not detected', () => {
    // endsWith('/') is false once a ?query is appended; it still routes to
    // network-first via the fallthrough, so behaviour is unaffected — pinned so
    // a future change to isNavigation is a deliberate one.
    assert.strictEqual(isNavigation('https://sy-tools.github.io/sy-subtitles/?branch=main'), false);
  });
});

describe('hasImmutableVersion — sha-pinned (?v=) content is immutable by URL', () => {
  it('detects a non-empty v query param', () => {
    assert.strictEqual(hasImmutableVersion('https://raw.githubusercontent.com/o/r/main/talks/x/uk/final/uk.srt?v=ab12cd34'), true);
    assert.strictEqual(hasImmutableVersion('https://raw.githubusercontent.com/o/r/main/talks/x/transcript_uk.txt?v=deadbee'), true);
  });
  it('detects the full blob sha the app tags a commit-pinned meta.yaml with', () => {
    assert.strictEqual(hasImmutableVersion(pinned(C1, 'talks/x/meta.yaml', 'b'.repeat(40))), true);
  });
  it('is false when there is no v param (a branch-read meta.yaml, the Trees API, the shell)', () => {
    // meta.yaml carries no ?v= only when the manifest commit is unknown and the
    // branch is read (js/manifest_fetch.js rawFileUrl), or its blob sha is.
    assert.strictEqual(hasImmutableVersion('https://raw.githubusercontent.com/o/r/main/talks/x/meta.yaml'), false);
    assert.strictEqual(hasImmutableVersion(pinned(C1, 'talks/x/meta.yaml')), false);
    // the Trees API uses ?recursive=1, never ?v= — must stay network-first
    assert.strictEqual(hasImmutableVersion('https://api.github.com/git/trees/main?recursive=1'), false);
    assert.strictEqual(hasImmutableVersion('https://sy-tools.github.io/sy-subtitles/index.html'), false);
  });
  it('is false for an empty v param and tolerates a malformed URL', () => {
    assert.strictEqual(hasImmutableVersion('https://raw.githubusercontent.com/o/r/main/x.srt?v='), false);
    assert.strictEqual(hasImmutableVersion('not a url'), false);
  });
});

describe('isApiHost — the GitHub Trees API, routed network-only', () => {
  it('matches api.github.com only (not raw, not other hosts)', () => {
    assert.strictEqual(isApiHost('https://api.github.com/git/trees/main?recursive=1'), true);
    assert.strictEqual(isApiHost('https://raw.githubusercontent.com/o/r/main/x.srt'), false);
    assert.strictEqual(isApiHost('https://github.com/o/r'), false);
    assert.strictEqual(isApiHost('https://api.github.com.evil.com/x'), false);
    assert.strictEqual(isApiHost('not a url'), false);
  });
});

describe('pickStrategy — the routing the fetch handler applies', () => {
  it('the Trees API is network-only (never cached, so offline is detectable)', () => {
    assert.strictEqual(pickStrategy('https://api.github.com/git/trees/main?recursive=1'), 'network-only');
  });
  it('the deployed version is network-only: a cached copy would name a deploy the page may have outlived', () => {
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/version.json?t=1'), 'network-only');
    assert.strictEqual(pickStrategy('http://localhost:8000/version.json?t=1'), 'network-only');
    assert.strictEqual(pickStrategy('https://raw.githubusercontent.com/o/r/main/version.json'), 'network-first');
  });
  it('navigation and unversioned raw are network-first', () => {
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/'), 'network-first');
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/index.html'), 'network-first');
    // The branch form: what meta.yaml is read from when the manifest commit is
    // unknown. Its CDN copy may lag a push, so it must keep revalidating.
    assert.strictEqual(pickStrategy('https://raw.githubusercontent.com/o/r/main/talks/x/meta.yaml'), 'network-first');
    // Pinned to a commit but with no blob sha to name the bytes: no ?v=.
    assert.strictEqual(pickStrategy(pinned(C1, 'talks/x/meta.yaml')), 'network-first');
  });
  it('meta.yaml as the app reads it — commit-pinned, ?v=<full blob sha> — is cache-first', () => {
    const blob = 'b'.repeat(40);
    assert.strictEqual(pickStrategy(pinned(C1, 'talks/x/meta.yaml', blob)), 'cache-first');
    // ...and cached once per content, not once per commit.
    assert.strictEqual(cacheKeyFor(pinned(C1, 'talks/x/meta.yaml', blob)), cacheKeyFor(pinned(C2, 'talks/x/meta.yaml', blob)));
  });
  it('commit-pinned (?v=) raw content is cache-first — instant offline, no redundant refetch', () => {
    assert.strictEqual(pickStrategy(pinned(C1, 'talks/x/uk/final/uk.srt', 'ab12cd34')), 'cache-first');
    assert.strictEqual(pickStrategy(pinned(C1, 'talks/x/transcript_uk.txt', 'deadbee')), 'cache-first');
  });
  it('a ?v= on a BRANCH raw URL is not trusted: the CDN ignores the query', () => {
    // raw.githubusercontent keys its cache on the path alone, so right after a
    // push main/x.srt?v=<new blob> still returns the OLD bytes (measured).
    // Cached as immutable, that old copy would be served for good.
    assert.strictEqual(pickStrategy('https://raw.githubusercontent.com/o/r/main/talks/x/uk/final/uk.srt?v=ab12cd34'), 'network-first');
    // a 40-hex segment that is not the ref position does not count
    assert.strictEqual(pickStrategy('https://raw.githubusercontent.com/o/r/main/' + C1 + '/x.srt?v=ab'), 'network-first');
  });
  it('the statuses on the data branch keep revalidating, with the last answer kept for offline', () => {
    // Read by branch name, so the same URL holds every later publication:
    // cache-first would pin the first one this browser ever saw.
    assert.strictEqual(pickStrategy('https://raw.githubusercontent.com/o/r/state/review-status.json'), 'network-first');
  });
  it('immutable assets are cache-first', () => {
    assert.strictEqual(pickStrategy('https://player.vimeo.com/api/player.js'), 'cache-first');
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/icon.png'), 'cache-first');
  });
  it("the typo hints' wordlist is network-first", () => {
    // It grows with every talk added, so it must keep revalidating or a
    // translator is underlined for accepted vocabulary.
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/dict/words_uk.txt'), 'network-first');
  });
  it('everything else (app js/css, vimeo iframe) is network-first', () => {
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/js/app.js'), 'network-first');
    assert.strictEqual(pickStrategy('https://player.vimeo.com/video/123456'), 'network-first');
  });
  it('navigation precedence holds even for an icon under a hash route', () => {
    // isNavigation wins before isImmutable: a hash deep-link is the shell, not an
    // asset, so it must stay network-first.
    assert.strictEqual(pickStrategy('https://sy-tools.github.io/sy-subtitles/#/icon.png'), 'network-first');
  });
});

const B1 = 'b'.repeat(40);
const B2 = 'b'.repeat(8) + 'c'.repeat(32);

describe('cacheKeyFor — commit-pinned content is cached by blob, not by commit', () => {
  it('maps the same full blob sha under any commit to one key', () => {
    // Every commit (a bot status update included) changes the URL of every
    // file; keyed by commit, each would be downloaded again though unchanged.
    assert.strictEqual(
      cacheKeyFor(pinned(C1, 'talks/x/uk/final/uk.srt', B1)),
      cacheKeyFor(pinned(C2, 'talks/x/uk/final/uk.srt', B1)),
    );
  });
  it('keeps different blobs and different paths apart', () => {
    assert.notStrictEqual(cacheKeyFor(pinned(C1, 'a.srt', B1)), cacheKeyFor(pinned(C1, 'a.srt', B2)));
    assert.notStrictEqual(cacheKeyFor(pinned(C1, 'a.srt', B1)), cacheKeyFor(pinned(C1, 'b.srt', B1)));
  });
  it('shares a key across commits only for a full blob sha', () => {
    // A short prefix can be matched by a crafted blob (32 bits is brute-forceable)
    // in a commit raw serves for this repo (a fork's included); sharing the key
    // would let that commit's bytes answer for the real file later.
    assert.notStrictEqual(
      cacheKeyFor(pinned(C1, 'a.srt', 'ab12cd34')),
      cacheKeyFor(pinned(C2, 'a.srt', 'ab12cd34')),
    );
    assert.strictEqual(cacheKeyFor(pinned(C1, 'a.srt', 'ab12cd34')), pinned(C1, 'a.srt', 'ab12cd34'));
  });
  it('leaves every other URL as it is', () => {
    const urls = [
      'https://raw.githubusercontent.com/o/r/main/talks/x/meta.yaml',
      pinned(C1, 'talks/x/meta.yaml'),
      'https://player.vimeo.com/api/player.js',
      'not a url',
    ];
    urls.forEach((u) => assert.strictEqual(cacheKeyFor(u), u));
  });
});

describe('bypassesWorker — media is left to the browser', () => {
  const { bypassesWorker } = require('../site/js/sw_routing');
  const fs = require('fs');

  const SITE = 'https://sy-tools.github.io/sy-subtitles/';
  const bypasses = (destination, range, file = 'index.html') => bypassesWorker(SITE + file, destination, range);

  it('lets video and audio elements fetch on their own', () => {
    assert.strictEqual(bypasses('video', null), true);
    assert.strictEqual(bypasses('audio', null), true);
  });

  it('lets any range request through, whatever asked for it', () => {
    assert.strictEqual(bypasses('', 'bytes=0-'), true);
  });

  it("lets the typo hints' dictionary through: its own worker keeps it", () => {
    assert.strictEqual(bypasses('', null, 'dict/uk_UA.dawg?v=0123456789ab'), true);
    assert.strictEqual(bypasses('', null, 'dict/uk_UA.dawg'), true);
  });

  it('keeps everything else on the worker', () => {
    assert.strictEqual(bypasses('document', null), false);
    assert.strictEqual(bypasses('script', null), false);
    assert.strictEqual(bypasses('', null), false);
    assert.strictEqual(bypasses('', null, 'dict/words_uk.txt'), false);
    assert.strictEqual(bypasses('', null, 'index.html?for=/dict/uk_UA.dawg'), false);
  });

  it('is consulted before the worker answers a request', () => {
    const sw = fs.readFileSync(require('path').join(__dirname, '..', 'site', 'sw.js'), 'utf8');
    const handler = sw.slice(sw.indexOf("addEventListener('fetch'"));
    const check = handler.indexOf("bypassesWorker(e.request.url, e.request.destination, e.request.headers.get('Range'))");
    assert.ok(check !== -1, 'the fetch handler never asks bypassesWorker');
    assert.ok(check < handler.indexOf('e.respondWith('), 'bypassesWorker is asked after the worker has answered');
  });
});

describe('network-only requests never pass through the worker', () => {
  // Firefox stops an idle worker about 30 s after its last event, and a body
  // relayed by respondWith(fetch()) is cut with it: "Error in input stream" in
  // the middle of a video download.
  const vm = require('node:vm');

  function answeredByWorker(url) {
    const listeners = {};
    const pending = new Promise(() => {});
    const sandbox = {
      URL,
      console,
      setTimeout: () => 0,
      clearTimeout: () => {},
      fetch: () => pending,
      caches: { match: () => pending, open: () => pending },
      self: {
        location: { href: 'https://sy-tools.github.io/sy-subtitles/sw.js' },
        addEventListener: (type, fn) => { listeners[type] = fn; },
      },
    };
    vm.createContext(sandbox);
    const site = path.join(__dirname, '..', 'site');
    const run = (file) => vm.runInContext(fs.readFileSync(path.join(site, file), 'utf8'), sandbox);
    sandbox.importScripts = (file) => run(file.split('?')[0]);
    run('sw.js');
    let answered = false;
    listeners.fetch({
      request: { url, destination: '', mode: 'cors', headers: { get: () => null } },
      respondWith: () => { answered = true; },
      waitUntil: () => {},
    });
    return answered;
  }

  it('leaves the API, a render download included, to the browser', () => {
    assert.strictEqual(answeredByWorker('https://api.github.com/repos/o/r/actions/artifacts/1/zip'), false);
    assert.strictEqual(answeredByWorker('https://www.youtube.com/iframe_api'), false);
    assert.strictEqual(answeredByWorker('https://sy-tools.github.io/sy-subtitles/version.json?t=1'), false);
  });

  it('still answers what it may cache', () => {
    assert.strictEqual(answeredByWorker('https://sy-tools.github.io/sy-subtitles/js/app.js'), true);
    assert.strictEqual(answeredByWorker('https://sy-tools.github.io/sy-subtitles/icon.png'), true);
  });
});

describe('YouTube player hosts — network-only', () => {
  // The IFrame API is a loader that pulls a versioned player script it names
  // itself; a cached copy would pin an old one, and a stale API breaks
  // playback outright. Offline there is no video to play anyway.
  it('the IFrame API, its player scripts and oEmbed are network-only', () => {
    [
      'https://www.youtube.com/iframe_api',
      'https://www.youtube.com/s/player/abc123/www-widgetapi.vflset/www-widgetapi.js',
      'https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DAbCdEfGhIjK',
      'https://www.youtube.com/embed/AbCdEfGhIjK?enablejsapi=1',
      'https://youtube.com/iframe_api',
      'https://s.ytimg.com/yts/jsbin/www-widgetapi.js',
    ].forEach((u) => assert.strictEqual(pickStrategy(u), 'network-only', u));
  });
  it('matches the host, not a substring', () => {
    assert.strictEqual(pickStrategy('https://evil.com/?x=www.youtube.com'), 'network-first');
    assert.strictEqual(pickStrategy('https://www.youtube.com.evil.com/iframe_api'), 'network-first');
  });
});

describe('stampOf — the file a stamped shell request was made for', () => {
  const ORIGIN = 'https://sy-tools.github.io/sy-subtitles/';

  it('reads the stamp the deploy puts on the page\'s own css/ and js/', () => {
    assert.strictEqual(stampOf(ORIGIN + 'js/i18n.js?shell=0123456789ab'), '0123456789ab');
    assert.strictEqual(stampOf(ORIGIN + 'css/tokens.css?v=2&shell=ba9876543210'), 'ba9876543210');
  });

  it('is empty for a request that carries no stamp', () => {
    assert.strictEqual(stampOf(ORIGIN + 'js/i18n.js'), '');
    assert.strictEqual(stampOf(ORIGIN + 'index.html?sw=1'), '');
    assert.strictEqual(stampOf(ORIGIN + '?branch=x'), '');
  });

  it('a stamped shell file is still routed network-first, not cache-first by its query', () => {
    assert.strictEqual(pickStrategy(ORIGIN + 'css/components.css?shell=0123456789ab'), 'network-first');
    assert.strictEqual(pickStrategy(ORIGIN + 'js/i18n.js?shell=0123456789ab'), 'network-first');
  });

  it('is empty for a stamp of another shape', () => {
    assert.strictEqual(stampOf(ORIGIN + 'js/i18n.js?shell='), '');
    assert.strictEqual(stampOf(ORIGIN + 'js/i18n.js?shell=latest'), '');
    assert.strictEqual(stampOf(ORIGIN + 'js/i18n.js?shell=0123456789ab%0D%0AX-Evil:1'), '');
    assert.strictEqual(stampOf(ORIGIN + 'js/i18n.js?shell=0123456789AB'), '');
    assert.strictEqual(stampOf('not a url'), '');
  });
});

describe('copyAnswering — which cached copy may stand in for the network', () => {
  const V = '0123456789ab';

  it('an unstamped request is network-first: any copy of the file answers silence and failure, none goes first', () => {
    assert.strictEqual(copyAnswering('', 'first'), 'none');
    assert.strictEqual(copyAnswering('', 'silent'), 'any');
    assert.strictEqual(copyAnswering('', 'failed'), 'any');
  });

  it('a stamped request is answered by the copy kept under its own stamp, without the network', () => {
    assert.strictEqual(copyAnswering(V, 'first'), 'own');
  });

  it('a copy under another stamp never answers a stamped request because the network is slow', () => {
    assert.strictEqual(copyAnswering(V, 'silent'), 'own');
  });

  it('once the request fails any copy beats none, so offline boot survives a deploy', () => {
    assert.strictEqual(copyAnswering(V, 'failed'), 'any');
  });
});

describe('isPageUrl — the app page, under either of its names and any query', () => {
  const PAGES = ['https://sy-tools.github.io/sy-subtitles/', 'https://sy-tools.github.io/sy-subtitles/index.html'];

  it('matches both names of the page', () => {
    assert.strictEqual(isPageUrl(PAGES[0], PAGES), true);
    assert.strictEqual(isPageUrl(PAGES[1], PAGES), true);
  });

  it('matches whatever the query and the hash: a static host serves the one file', () => {
    assert.strictEqual(isPageUrl(PAGES[0] + '?code=abc&state=xyz', PAGES), true);
    assert.strictEqual(isPageUrl(PAGES[1] + '?branch=x#/talk/1', PAGES), true);
  });

  it('does not match another document or a file of the page', () => {
    assert.strictEqual(isPageUrl('https://sy-tools.github.io/sy-subtitles/styleguide.html', PAGES), false);
    assert.strictEqual(isPageUrl('https://sy-tools.github.io/sy-subtitles/js/i18n.js', PAGES), false);
    assert.strictEqual(isPageUrl('https://sy-tools.github.io/other/', PAGES), false);
    assert.strictEqual(isPageUrl('not a url', PAGES), false);
  });
});

describe('outlivedShellFile — the stamped files a newly kept page no longer names', () => {
  const ORIGIN = 'https://sy-tools.github.io/sy-subtitles/';
  const NAMED = [ORIGIN + 'js/i18n.js?shell=ba9876543210', ORIGIN + 'css/tokens.css?shell=ba9876543210'];

  it('a file stamped for another deploy has outlived its page', () => {
    assert.strictEqual(outlivedShellFile(ORIGIN + 'js/i18n.js?shell=0123456789ab', NAMED), true);
    assert.strictEqual(outlivedShellFile(ORIGIN + 'js/gone.js?shell=ba9876543210', NAMED), true);
  });

  it('a file the page names stays', () => {
    assert.strictEqual(outlivedShellFile(NAMED[0], NAMED), false);
    assert.strictEqual(outlivedShellFile(NAMED[1], NAMED), false);
  });

  it('everything unstamped stays: it belongs to no deploy', () => {
    assert.strictEqual(outlivedShellFile(ORIGIN, NAMED), false);
    assert.strictEqual(outlivedShellFile(ORIGIN + 'js/typo_worker.js', NAMED), false);
    assert.strictEqual(outlivedShellFile(ORIGIN + 'fonts/Inter-normal-latin.woff2', NAMED), false);
    assert.strictEqual(outlivedShellFile('https://raw.githubusercontent.com/o/r/main/talks/x/meta.yaml?v=abc', NAMED), false);
  });
});

describe('arrivalOf — a page waiting for the stamped files it names', () => {
  const A = 'https://x/js/a.js?shell=ba9876543210';
  const B = 'https://x/js/b.js?shell=ba9876543210';
  const C = 'https://x/css/c.css?shell=ba9876543210';

  function read(arrival, present) {
    arrival.beginRead();
    return arrival.endRead(arrival.files.map((url) => present.includes(url)));
  }

  it('is whole when a read of the cache finds every file', () => {
    assert.strictEqual(read(arrivalOf([A, B, C]), [A, B, C]), true);
  });

  it('a page that names no files is whole at once', () => {
    assert.strictEqual(read(arrivalOf([]), []), true);
  });

  it('is not whole while a file is absent, and asks for a second read when the last one comes', () => {
    const arrival = arrivalOf([A, B, C]);
    assert.strictEqual(read(arrival, [A]), false);
    assert.strictEqual(arrival.came(B), false);
    assert.strictEqual(arrival.came(C), true, 'every file counted in, and no read asked for');
  });

  it('a file that comes in while the cache is being read is not waited for again', () => {
    const arrival = arrivalOf([A, B]);
    arrival.beginRead();
    assert.strictEqual(arrival.came(B), false, 'a read is already under way');
    assert.strictEqual(arrival.endRead([true, false]), true);
  });

  it('the second read has the last word: a file counted in and since dropped is waited for again', () => {
    const arrival = arrivalOf([A, B]);
    read(arrival, [A]);
    assert.strictEqual(arrival.came(B), true);
    assert.strictEqual(read(arrival, [B]), false, 'whole on the count alone, with a file gone from the cache');
    assert.strictEqual(arrival.came(A), true);
    assert.strictEqual(read(arrival, [A, B]), true);
  });

  it('a file the page does not name, or one already counted, changes nothing', () => {
    const arrival = arrivalOf([A, B]);
    read(arrival, [A]);
    assert.strictEqual(arrival.came('https://x/js/other.js?shell=ba9876543210'), false);
    assert.strictEqual(arrival.came(A), false);
    assert.strictEqual(arrival.came(B), true);
  });
});

describe('shellStampsIn — the stamps a deployed page carries, by file', () => {
  const V = '0123456789ab';

  it('maps each stamped css/ and js/ file to its own stamp', () => {
    const html = [
      '<link rel="stylesheet" href="css/tokens.css?shell=aaaaaaaaaaaa">',
      '<script src="js/preferences.js?shell=bbbbbbbbbbbb"></script>',
      '<script defer src="js/vendor/js-yaml.min.js?shell=cccccccccccc"></script>',
    ].join('\n');
    assert.deepStrictEqual(shellStampsIn(html), {
      'css/tokens.css': 'aaaaaaaaaaaa',
      'js/preferences.js': 'bbbbbbbbbbbb',
      'js/vendor/js-yaml.min.js': 'cccccccccccc',
    });
  });

  it('finds none in a page served unstamped, as off a deploy it always is', () => {
    assert.deepStrictEqual(shellStampsIn(fs.readFileSync('site/index.html', 'utf8')), {});
  });

  it('leaves out what the deploy does not stamp', () => {
    const html = [
      '<script src="https://player.vimeo.com/api/player.js?shell=' + V + '"></script>',
      '<script src="js/x.js?shell=nope"></script>',
      '<link rel="icon" href="icon.png?shell=' + V + '">',
    ].join('\n');
    assert.deepStrictEqual(shellStampsIn(html), {});
  });

});

describe('the site as tools/stamp_shell_assets.py publishes it', () => {
  // Without the dictionary, which nothing here names: 11 of the site's 14 MB.
  function published(read) {
    const site = fs.mkdtempSync(path.join(os.tmpdir(), 'sw-stamps-'));
    try {
      fs.cpSync('site', site, { recursive: true, filter: (from) => path.basename(from) !== 'dict' });
      execFileSync(process.env.PYTHON || 'python3', ['-m', 'tools.stamp_shell_assets', site, '--pages-url', 'https://sy-tools.github.io/sy-subtitles']);
      return read(site);
    } finally {
      fs.rmSync(site, { recursive: true, force: true });
    }
  }
  const stampOfFile = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest().subarray(0, 6).toString('hex');
  const listed = (site) => [...fs.readFileSync(path.join(site, 'sw.js'), 'utf8')
    .match(/var SHELL_ASSETS = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);

  it('each of the page\'s files is named by its own bytes, and the precache holds it', () => {
    // A file the deploy stamps and the worker misses would not count among the
    // page's: kept under no stamp, it leaves the page waiting on a silent
    // network. One the worker reads and the page never loads (the precache list
    // is the page's tags) would keep the page from ever being whole.
    published((site) => {
      const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
      const stamps = shellStampsIn(html);
      // A file is named twice, by its tag and by its preload link: counted once.
      const stamped = new Set([...html.matchAll(/"([^"]+)\?shell=/g)].map((m) => m[1]));
      assert.deepStrictEqual(Object.keys(stamps).sort(), [...stamped].sort());
      assert.ok(stamped.size > 80, 'the page names some ninety files of its own');
      for (const file of Object.keys(stamps)) {
        assert.strictEqual(stamps[file], stampOfFile(path.join(site, file)), file);
        assert.ok(listed(site).includes(file), file + ' is stamped by the deploy and absent from the precache');
      }
    });
  });

  it('each font is named by its own bytes, alike in the stylesheet and in the precache', () => {
    published((site) => {
      const css = fs.readFileSync(path.join(site, 'css/tokens.css'), 'utf8');
      const loaded = [...css.matchAll(/url\('\.\.\/([^']+)'\)/g)].map((m) => m[1]);
      assert.ok(loaded.length > 0, 'no font is loaded by css/tokens.css');
      for (const font of loaded) {
        const [file, stamp] = font.split('?shell=');
        assert.strictEqual(stamp, stampOfFile(path.join(site, file)), font);
      }
      assert.deepStrictEqual(listed(site).filter((a) => a.startsWith('fonts/')).sort(), loaded.sort());
    });
  });

  it('the worker reads a digest as the deploy writes a stamp', async () => {
    const bytes = fs.readFileSync('site/js/app.js');
    const digest = await crypto.webcrypto.subtle.digest('SHA-256', bytes);
    assert.strictEqual(stampOfDigest(digest), stampOfFile('site/js/app.js'));
  });
});

describe('answerInTime — a network that says nothing is not waited on past a cached copy', () => {
  // A timer the test fires by hand, so no assertion races the clock.
  function manualTimer() {
    const t = { pending: null, cleared: false, ms: null };
    t.set = (fn, ms) => { t.pending = fn; t.ms = ms; return 1; };
    t.clear = () => { t.cleared = true; t.pending = null; };
    t.fire = () => { const fn = t.pending; t.pending = null; fn(); };
    return t;
  }
  function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
  }
  const settle = () => new Promise((r) => setImmediate(r));
  function track(p) {
    const state = { done: false, value: undefined };
    p.then((v) => { state.done = true; state.value = v; });
    return state;
  }

  it('an answer before the timer is the answer, and the cache is not read', async () => {
    const timer = manualTimer();
    let reads = 0;
    const got = answerInTime(Promise.resolve('NETWORK'), () => { reads++; return Promise.resolve('CACHED'); }, 4000, timer);
    assert.strictEqual(await got, 'NETWORK');
    assert.strictEqual(reads, 0);
    assert.ok(timer.cleared, 'the timer outlived the answer');
  });

  it('an error status is still an answer: the timer is about silence', async () => {
    const timer = manualTimer();
    const notFound = { ok: false, status: 404 };
    assert.strictEqual(await answerInTime(Promise.resolve(notFound), () => Promise.resolve('CACHED'), 4000, timer), notFound);
  });

  it('the timer runs for the time it is given', () => {
    const timer = manualTimer();
    answerInTime(new Promise(() => {}), () => Promise.resolve(undefined), 4000, timer);
    assert.strictEqual(timer.ms, 4000);
  });

  it('silence past the timer is answered from the cache, the network still pending', async () => {
    const timer = manualTimer();
    const network = deferred();
    const got = track(answerInTime(network.promise, () => Promise.resolve('CACHED'), 4000, timer));
    await settle();
    assert.strictEqual(got.done, false, 'answered before the timer');
    timer.fire();
    await settle();
    assert.deepStrictEqual(got, { done: true, value: 'CACHED' });
    network.resolve('NETWORK');
    await settle();
    assert.strictEqual(got.value, 'CACHED', 'a late network answer replaced the one given');
  });

  it('a late network failure after the cache answered is swallowed', async () => {
    const timer = manualTimer();
    const network = deferred();
    const got = answerInTime(network.promise, () => Promise.resolve('CACHED'), 4000, timer);
    timer.fire();
    assert.strictEqual(await got, 'CACHED');
    network.reject(new TypeError('Load failed'));
    await settle();
  });

  it('with nothing cached, silence keeps waiting for the network', async () => {
    const timer = manualTimer();
    const network = deferred();
    const got = track(answerInTime(network.promise, () => Promise.resolve(undefined), 4000, timer));
    timer.fire();
    await settle();
    assert.strictEqual(got.done, false, 'gave up on the network with no copy to give instead');
    network.resolve('NETWORK');
    await settle();
    assert.deepStrictEqual(got, { done: true, value: 'NETWORK' });
  });

  it('with nothing cached, a network that fails after the timer is looked up again', async () => {
    const timer = manualTimer();
    const network = deferred();
    let copy;
    const got = track(answerInTime(network.promise, () => Promise.resolve(copy), 4000, timer));
    timer.fire();
    await settle();
    copy = 'CACHED-SINCE';
    network.reject(new TypeError('Failed to fetch'));
    await settle();
    assert.deepStrictEqual(got, { done: true, value: 'CACHED-SINCE' });
  });

  it('a network error is answered from the cache at once, not after the timer', async () => {
    const timer = manualTimer();
    const got = answerInTime(Promise.reject(new TypeError('Failed to fetch')), () => Promise.resolve('CACHED'), 4000, timer);
    assert.strictEqual(await got, 'CACHED');
    assert.ok(timer.cleared, 'the timer outlived the answer');
  });

  it('a network error with nothing cached resolves to nothing, for the caller to fail', async () => {
    const timer = manualTimer();
    const got = answerInTime(Promise.reject(new TypeError('Failed to fetch')), () => Promise.resolve(undefined), 4000, timer);
    assert.strictEqual(await got, undefined);
  });

  it('a cache that cannot be read counts as nothing cached', async () => {
    const timer = manualTimer();
    const network = deferred();
    const got = track(answerInTime(network.promise, () => Promise.reject(new Error('quota')), 4000, timer));
    timer.fire();
    await settle();
    assert.strictEqual(got.done, false);
    network.resolve('NETWORK');
    await settle();
    assert.strictEqual(got.value, 'NETWORK');
  });

  it('tells the lookup why it is asked: the network is silent, or it failed', async () => {
    const timer = manualTimer();
    const network = deferred();
    const asked = [];
    const got = track(answerInTime(network.promise, (why) => { asked.push(why); return Promise.resolve(undefined); }, 4000, timer));
    timer.fire();
    await settle();
    assert.deepStrictEqual(asked, ['silent']);
    network.reject(new TypeError('Failed to fetch'));
    await settle();
    assert.deepStrictEqual(asked, ['silent', 'failed']);
    assert.deepStrictEqual(got, { done: true, value: undefined });
  });

  it('a copy held back from silence is still given once the network fails', async () => {
    // What networkFirst does with another deploy's copy of a stamped file.
    const timer = manualTimer();
    const network = deferred();
    const lookup = (why) => Promise.resolve(copyAnswering('ba9876543210', why) === 'any' ? 'OLDER' : undefined);
    const got = track(answerInTime(network.promise, lookup, 4000, timer));
    timer.fire();
    await settle();
    assert.strictEqual(got.done, false, 'an older deploy\'s copy answered a slow network');
    network.reject(new TypeError('Failed to fetch'));
    await settle();
    assert.deepStrictEqual(got, { done: true, value: 'OLDER' });
  });

  it('defaults to the real setTimeout', async () => {
    const got = await answerInTime(new Promise(() => {}), () => Promise.resolve('CACHED'), 5);
    assert.strictEqual(got, 'CACHED');
  });
});
