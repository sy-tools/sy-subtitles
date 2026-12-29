// Browser detects changes by comparing sw.js byte-for-byte.
// CACHE_VERSION: bump when cache format changes or to force purge. A stamped file
// is taken over all the same, if it is the one its name says (addStamped).
var CACHE_VERSION = 32;
var CACHE_NAME = 'sy-subtitles-c' + CACHE_VERSION;

// The routing predicates live in js/sw_routing.js. Its path is relative to this
// script, so sw.js and js/ must stay siblings.
//
// The ?v= cache-buster matters because updateViaCache defaults to 'imports':
// imported scripts may be served from the HTTP cache during an SW update, unlike
// the top-level sw.js. Tying the query to CACHE_VERSION means a version bump
// re-fetches fresh routing logic — so routing changes must bump CACHE_VERSION.
importScripts('js/sw_routing.js?v=' + CACHE_VERSION);

// App shell, precached on install. Without this the FIRST visit cannot work
// offline: on the first load the page and its scripts ran before the worker
// was controlling, so nothing of them was cached. Kept in lockstep with
// index.html's tags and the stylesheets' fonts by tests/test_sw_precache.js.
// The deploy adds each font's stamp here too (tools/stamp_shell_assets.py).
// './' and 'index.html' are both precached so either navigation form resolves
// (PAGE_KEYS).
var SHELL_ASSETS = [
  './',
  'index.html',
  'icon.png',
  'manifest.webmanifest',
  'fonts/SYSubtitleSerif-Regular.ttf',
  'fonts/Fraunces-italic-latin-ext.woff2',
  'fonts/Fraunces-italic-latin.woff2',
  'fonts/Fraunces-normal-latin-ext.woff2',
  'fonts/Fraunces-normal-latin.woff2',
  'fonts/Inter-normal-cyrillic-ext.woff2',
  'fonts/Inter-normal-cyrillic.woff2',
  'fonts/Inter-normal-latin-ext.woff2',
  'fonts/Inter-normal-latin.woff2',
  'fonts/JetBrainsMono-normal-cyrillic-ext.woff2',
  'fonts/JetBrainsMono-normal-cyrillic.woff2',
  'fonts/JetBrainsMono-normal-latin-ext.woff2',
  'fonts/JetBrainsMono-normal-latin.woff2',
  'js/vendor/js-yaml.min.js',
  'css/tokens.css',
  'css/components.css',
  'js/preferences.js',
  'js/typo_hints.js',
  'js/preview_srt_parser.js',
  'js/preview_state.js',
  'js/edit_store.js',
  'js/load_token.js',
  'js/review_source_srt.js',
  'js/index_url_state.js',
  'js/talk_search.js',
  'js/manifest_fetch.js',
  'js/review_status_source.js',
  'js/early_reads.js',
  'js/source_check_view.js',
  'js/add_progress.js',
  'js/source_check_findings.js',
  'js/source_check_follow.js',
  'js/source_accept_yaml.js',
  'js/source_accept_state.js',
  'js/source_accept_pr.js',
  'js/offline_fallback.js',
  'js/talk_slug.js',
  'js/screen_motion.js',
  'js/text_sanitize.js',
  'js/vimeo_codec.js',
  'js/video_player.js',
  'js/end_freeze.js',
  'js/overlay_pace.js',
  'js/cursor_idle.js',
  'js/preview_keys.js',
  'js/touch_fs_chrome.js',
  'js/add_talk_data.js',
  'js/pipeline_stages.js',
  'js/shell_version.js',
  'js/update_check.js',
  'js/boot_loader.js',
  'js/talk_actions.js',
  'js/review_issue.js',
  'js/passphrase_gate.js',
  'js/help_videos.js',
  'js/help_sheet.js',
  'js/help_admin.js',
  'js/help_admin_view.js',
  'js/help_mini.js',
  'js/github_auth.js',
  'js/github_api.js',
  'js/review_status_live.js',
  'js/meta_batch.js',
  'js/file_merge.js',
  'js/edit_sync.js',
  'js/marker_sync.js',
  'js/sync_status_view.js',
  'js/my_work.js',
  'js/operator.js',
  'js/manifest_build.js',
  'js/burn_geometry.js',
  'js/burn_below.js',
  'js/burn_video.js',
  'js/pipeline_dispatch.js',
  'js/burn_artifact.js',
  'js/export_menu.js',
  'js/pending_action.js',
  'js/sticky_offsets.js',
  'js/view_header.js',
  'js/clip_time.js',
  'js/speech_map.js',
  'js/float_panel.js',
  'js/fs_subs_scale.js',
  'js/fs_below_layout.js',
  'js/talk_lines.js',
  'js/subtitle_advances.js',
  'js/balance_lines.js',
  'js/yt_watch.js',
  'js/share_link.js',
  'js/paragraph_timing.js',
  'js/html_escape.js',
  'js/srt_align.js',
  'js/transcript_text.js',
  'js/pipeline_view.js',
  'js/i18n_strings.js',
  'js/i18n_msg.js',
  'js/preview_resizers.js',
  'js/sync_player.js',
  'js/burn_driver.js',
  'js/ui_actions.js',
  'js/preview_resizers_init.js',
  'js/sync_player_init.js',
  'js/burn_driver_init.js',
  'js/app.js'
];

// Scripts that load inside the typo-hints Worker rather than through a <script>
// tag, so the shell lockstep above cannot see them. Left uncached, text opened for
// editing while offline starts a worker whose script 404s and dies quietly.
// The 2 MB dictionary is deliberately absent: only text to edit needs it, and most
// visits open none.
var WORKER_ASSETS = ['js/typo_worker.js', 'js/typo_dictionary.js'];

self.addEventListener('install', function(e) {
  // Not gated on the precache: a single failed asset (a 404, a quota error, a
  // Cache-API-restricted private window) would leave the user stuck on the old
  // controller with the new routing never shipping.
  self.skipWaiting();
  e.waitUntil(
    precache(SHELL_ASSETS.concat(WORKER_ASSETS)).catch(function(err) {
      // Swallowed so the worker still activates with live network routing:
      // only offline boot is degraded.
      console.error('[SW] shell precache failed — offline boot degraded:', err);
    })
  );
});

// The app page's two names. They are one file, and so is the page under any
// query (isPageUrl): it is kept under these two keys and no other.
var PAGE_KEYS = ['./', 'index.html'];
var PAGE_URLS = PAGE_KEYS.map(urlOf);

function urlOf(file) {
  return new URL(file, self.location.href).href;
}

// The stamped files a page names, as the URLs it asks for them by.
function pageFilesOf(html) {
  var stamps = shellStampsIn(html);
  return Object.keys(stamps).map(function(file) { return urlOf(file + '?shell=' + stamps[file]); });
}

// The fonts, which no page names: the stylesheets do. A page boots without
// them, so it is never kept waiting for one.
var FONT_FILES = SHELL_ASSETS.map(urlOf).filter(function(url) { return stampOf(url); });

// The cache holds a page only together with every stamped file that page
// names, so both callers write it once those files are in. The page kept until
// then boots whole, off a silent network or none, where a newer page short of
// one script would not boot at all.
function writePage(cache, page) {
  return Promise.all(PAGE_KEYS.map(function(key) { return cache.put(key, page.clone()); }));
}

// Stamped files are kept under their stamps, so each deploy leaves those it
// changed behind. `named` are the ones still wanted. A page that began arriving
// while the cache was being listed is spared too: its files may be in that
// listing.
function dropStampedFilesBut(cache, named) {
  return cache.keys().then(function(keys) {
    var wanted = named.concat(FONT_FILES, arriving ? arriving.arrival.files : []);
    return Promise.all(keys.filter(function(kept) {
      return outlivedShellFile(kept.url, wanted);
    }).map(function(kept) { return cache.delete(kept); }));
  });
}

// Pages has only its latest deploy and answers any stamp with that one's bytes,
// so while a deploy is rolling out the answer can be another file than the one
// asked for. The page is given it all the same, there being no better; kept, it
// would stand for the file its stamp names until that file next changes.
// Resolves with whether it was kept.
function putUnlessMisnamed(cache, request, response) {
  var stamp = stampOf(request.url);
  var isTheOneNamed = !stamp ? Promise.resolve(true) : response.clone().arrayBuffer().then(function(bytes) {
    return crypto.subtle.digest('SHA-256', bytes);
  }).then(function(digest) { return stampOfDigest(digest) === stamp; });
  return isTheOneNamed.then(function(yes) {
    return yes && cache.put(request, response).then(function() { return true; });
  });
}

// A stamp names one set of bytes for good, so what is kept under it is never
// downloaded again, nor when CACHE_VERSION moves: the cache of the worker before
// stands until this one activates. That one may not have checked what it kept
// (up to c31 none did).
function addStamped(cache, url) {
  var request = new Request(url);
  return cache.match(url).then(function(kept) {
    return kept || caches.match(url).then(function(before) {
      return before && putUnlessMisnamed(cache, request, before);
    });
  }).then(function(isIn) {
    return isIn || fetch(request).then(function(response) {
      if (!response.ok) throw new Error(url + ' answered ' + response.status);
      return putUnlessMisnamed(cache, request, response);
    }).then(function(isKept) {
      if (!isKept) throw new Error(url + ' was answered with another file');
    });
  });
}

// The files are fetched by the names the precached page gives them. Off a
// deploy the page is served unstamped and names them as SHELL_ASSETS does.
function precache(assets) {
  return fetch('index.html').then(function(page) {
    if (!page.ok) throw new Error('index.html answered ' + page.status);
    return page.clone().text().then(function(html) {
      var stamps = shellStampsIn(html);
      var pageFiles = pageFilesOf(html);
      var unstamped = assets.filter(function(a) {
        return PAGE_KEYS.indexOf(a) === -1 && !stamps[a] && !stampOf(urlOf(a));
      });
      return caches.open(CACHE_NAME).then(function(c) {
        var fonts = FONT_FILES.map(function(url) {
          return addStamped(c, url).catch(function(err) { console.error('[SW] font not precached:', err); });
        });
        var needed = pageFiles.map(function(url) { return addStamped(c, url); });
        return Promise.all(needed.concat(c.addAll(unstamped))).then(function() {
          return writePage(c, page);
        }).then(function() {
          return dropStampedFilesBut(c, pageFiles);
        }).then(function() { return Promise.all(fonts); });
      });
    });
  });
}

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        // The other one that stays is the typo hints' (js/typo_worker.js).
        keys.filter(function(k) { return k !== CACHE_NAME && k !== 'sy-typo-dictionary'; })
            .map(function(k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

// How long a network-first request waits for the network to ANSWER (for the
// response to begin, however long its body then takes) before a cached copy is
// given instead (answerInTime, js/sw_routing.js). A working link answers well
// inside it even on a poor cellular signal, where a cold connection is DNS +
// TCP + TLS + the request, some four round trips of up to 500 ms each. Past
// it the link has most likely gone quiet ("lie-fi"): a phone with signal and
// no data, which otherwise stalls the page for minutes.
var NETWORK_ANSWER_TIMEOUT_MS = 4000;

function networkFirst(event) {
  var request = event.request;
  var asked = stampOf(request.url);
  function copyFor(when) {
    var which = copyAnswering(asked, when);
    if (which === 'none') return Promise.resolve(undefined);
    // An unstamped request has no copy of its own to prefer.
    var own = asked ? caches.match(request) : Promise.resolve(undefined);
    return own.then(function(copy) {
      return copy || (which === 'any' ? cachedCopy(request) : undefined);
    }).catch(function() { return undefined; });
  }
  var refreshed;
  var answer = copyFor('first').then(function(own) {
    if (own) return own;
    var stored = null;
    var network = fetch(request).then(function(response) {
      if (response.ok) stored = keep(request, response.clone());
      return response;
    });
    refreshed = network.then(function() { return stored; }).catch(function() {});
    return answerInTime(network, copyFor, NETWORK_ANSWER_TIMEOUT_MS);
  });
  // Answered from the cache, the page no longer holds the worker alive while
  // the network answers late — and that late answer is the cache's refresh.
  event.waitUntil(answer.then(function() { return refreshed; }));
  return answer.then(function(response) {
    // Explicit, rather than letting respondWith synthesize it from undefined.
    return response || Response.error();
  });
}

function keep(request, response) {
  return caches.open(CACHE_NAME).then(function(c) {
    if (isPageUrl(request.url, PAGE_URLS)) return keepPage(c, response);
    return putUnlessMisnamed(c, request, response).then(function(isKept) {
      if (isKept && arriving && arriving.arrival.came(request.url)) return keepIfWhole(c, arriving, true);
    });
  });
}

// The page the network last answered with, until the stamped files it names
// are all in the cache: { page, arrival }. It waits in memory only. A page
// nobody goes on to load — one that arrived after the cache had answered the
// navigation, or whose tab was closed — is dropped with the worker, and the
// page already kept stays, with its files.
var arriving = null;

function keepPage(cache, page) {
  return page.clone().text().then(function(html) {
    var waiting = { page: page, arrival: arrivalOf(pageFilesOf(html)) };
    arriving = waiting;
    return keepIfWhole(cache, waiting, false).then(function() {
      if (arriving !== waiting) return;
      // A page that never gets whole (one of its files keeps failing) is
      // never the reason to clear up after the one before it, so each deploy
      // would leave its files for good. Cleared here, the cache holds the
      // kept page's files and this one's, and nobody else's.
      return cache.match(PAGE_KEYS[0]).then(function(kept) {
        return kept ? kept.text().then(pageFilesOf) : [];
      }).then(function(keptFiles) {
        return dropStampedFilesBut(cache, keptFiles);
      });
    });
  });
}

// `waited`: the page had to wait for its files, so the page before it has
// left its own behind. One that finds all its files at once is nearly always
// the page already kept, and listing the whole cache, talks included, on every
// navigation would find nothing to drop.
function keepIfWhole(cache, waiting, waited) {
  waiting.arrival.beginRead();
  return Promise.all(waiting.arrival.files.map(function(url) { return cache.match(url); })).then(function(hits) {
    if (arriving !== waiting || !waiting.arrival.endRead(hits.map(Boolean))) return;
    arriving = null;
    return writePage(cache, waiting.page).then(function() {
      if (waited) return dropStampedFilesBut(cache, waiting.arrival.files);
    });
  });
}

function cachedCopy(request) {
  // ignoreSearch so the fallback matches the precached copy even when the
  // request carries a query the cache key lacks (/index.html?sw=1, /?branch=x).
  return caches.match(request, { ignoreSearch: true }).then(function(hit) {
    if (hit) return hit;
    // Under hash routing the document URL is always '/' or '/index.html' (a
    // direct hit above), so only a non-hash deep link reaches this; it is
    // intentionally not E2E-covered for that reason.
    if (request.mode === 'navigate') {
      return caches.match('./', { ignoreSearch: true }).then(function(root) {
        return root || caches.match('index.html', { ignoreSearch: true });
      });
    }
    return undefined;
  });
}

function cacheFirst(request) {
  var key = cacheKeyFor(request.url);
  return caches.match(key).then(function(cached) {
    if (cached) return cached;
    return fetch(request).then(function(response) {
      if (response.ok) {
        var clone = response.clone();
        caches.open(CACHE_NAME).then(function(c) { c.put(key, clone); });
      }
      return response;
    });
  });
}

self.addEventListener('fetch', function(e) {
  // Not calling respondWith hands the request back to the browser untouched.
  if (bypassesWorker(e.request.url, e.request.destination, e.request.headers.get('Range'))) return;
  var strategy = pickStrategy(e.request.url);
  // Left to the browser too, never relayed as respondWith(fetch()): Firefox
  // stops an idle worker after 30 s and cuts whatever body it is relaying, so
  // a burned video's download died there with "Error in input stream".
  if (strategy === 'network-only') return;
  if (strategy === 'cache-first') {
    e.respondWith(cacheFirst(e.request));
  } else {
    e.respondWith(networkFirst(e));
  }
});
