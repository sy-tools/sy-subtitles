// Browser detects changes by comparing sw.js byte-for-byte.
// CACHE_VERSION: bump when cache format changes or to force purge.
var CACHE_VERSION = 26;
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
// './' and 'index.html' are both precached so either navigation form resolves.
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
  'js/manifest_fetch.js',
  'js/review_status_source.js',
  'js/source_check_view.js',
  'js/source_check_findings.js',
  'js/offline_fallback.js',
  'js/talk_slug.js',
  'js/text_sanitize.js',
  'js/vimeo_codec.js',
  'js/video_player.js',
  'js/end_freeze.js',
  'js/cursor_idle.js',
  'js/preview_keys.js',
  'js/touch_fs_chrome.js',
  'js/add_talk_data.js',
  'js/pipeline_stages.js',
  'js/shell_version.js',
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
  'js/edit_sync.js',
  'js/marker_sync.js',
  'js/sync_status_view.js',
  'js/my_work.js',
  'js/operator.js',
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
  'js/float_panel.js',
  'js/fs_subs_scale.js',
  'js/fs_below_layout.js',
  'js/yt_watch.js',
  'js/share_link.js',
  'js/paragraph_timing.js',
  'js/html_escape.js',
  'js/srt_align.js',
  'js/transcript_text.js',
  'js/pipeline_view.js',
  'js/i18n_strings.js',
  'js/preview_resizers.js',
  'js/sync_player.js',
  'js/burn_driver.js'
];

// Scripts that load inside the typo-hints Worker rather than through a <script>
// tag, so the shell lockstep above cannot see them. Left uncached, switching the
// hints on while offline starts a worker whose script 404s and dies quietly.
// The 9 MB dictionary is deliberately absent: the hints are opt-in, not boot.
var WORKER_ASSETS = ['js/typo_worker.js', 'js/vendor/typo.js'];

self.addEventListener('install', function(e) {
  // Not gated on the precache: a single failed asset (a 404, a quota error, a
  // Cache-API-restricted private window) would leave the user stuck on the old
  // controller with the new routing never shipping.
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(c) {
      return c.addAll(SHELL_ASSETS.concat(WORKER_ASSETS));
    }).catch(function(err) {
      // Swallowed so the worker still activates with live network routing:
      // only offline boot is degraded.
      console.error('[SW] shell precache failed — offline boot degraded:', err);
    })
  );
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k) { return k !== CACHE_NAME; })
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
  var stored = null;
  var network = fetch(request).then(function(response) {
    if (response.ok) {
      var clone = response.clone();
      var key = shellCacheKey(request.url);
      stored = caches.open(CACHE_NAME).then(function(c) { return c.put(key === request.url ? request : key, clone); });
    }
    return response;
  });
  // Answered from the cache, the page no longer holds the worker alive while
  // the network answers late — and that late answer is the cache's refresh.
  event.waitUntil(network.then(function() { return stored; }).catch(function() {}));
  return answerInTime(network, function() { return cachedCopy(request); }, NETWORK_ANSWER_TIMEOUT_MS)
    .then(function(response) {
      // Explicit, rather than letting respondWith synthesize it from undefined.
      return response || Response.error();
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
  if (bypassesWorker(e.request.destination, e.request.headers.get('Range'))) return;
  var strategy = pickStrategy(e.request.url);
  if (strategy === 'cache-first') {
    e.respondWith(cacheFirst(e.request));
  } else if (strategy === 'network-only') {
    e.respondWith(fetch(e.request));
  } else {
    e.respondWith(networkFirst(e));
  }
});
