"""E2E coverage for the service worker (site/sw.js).

The SPA skips SW registration on localhost (index.html guards on hostname),
so the Playwright suite never exercised the worker. These tests register
sw.js directly and drive the real install / activate / fetch-handler chain in
each engine, covering the caching strategy (cache-first for immutable assets,
network-first for navigation — the branch where isApiOrRaw/isNavigation live)
and the activate-time purge of stale version caches.

Reuses the server fixtures from test_preview_spa; its pages allow a worker,
which every other e2e context blocks (tests/e2e_offline.py).
"""

from __future__ import annotations

import re
import time
from pathlib import Path

import pytest

from tests.conftest import E2E_BROWSER
from tests.test_preview_spa import (  # noqa: F401  — re-exported fixtures
    SAMPLE_META,
    SpaServer,
    mock_player_js,
    mock_youtube_js,
    server,
    spa_path,
    wire_spa_mocks,
)
from tools.stamp_shell_assets import fingerprint

# SW install/activate/claim and the fetch chain are timing-sensitive under
# `pytest -n auto` on a 2-core CI runner. The assertions are deterministic;
# only the scheduling is not — so retry rather than widen the timeout forever.
pytestmark = [pytest.mark.e2e, pytest.mark.flaky(reruns=2, reruns_delay=2)]

_SITE = Path(__file__).resolve().parent.parent / "site"
_SW = (_SITE / "sw.js").read_text(encoding="utf-8")
_PREFIX = re.search(r"var CACHE_NAME = '([^']+)' \+ CACHE_VERSION;", _SW).group(1)
_VERSION = int(re.search(r"var CACHE_VERSION = (\d+);", _SW).group(1))
CACHE = f"{_PREFIX}{_VERSION}"
STALE_CACHE = f"{_PREFIX}{_VERSION - 1}"
OPEN_CACHE = f"caches.open('{CACHE}')"
SW_WAIT_MS = 15000
CACHE_WAIT_MS = 10000
ANSWER_TIMEOUT_MS = int(re.search(r"var NETWORK_ANSWER_TIMEOUT_MS = (\d+);", _SW).group(1))
# What a request may take beyond the timeout: the cache read, and the worker's
# timer firing late on a loaded 2-core runner.
ANSWER_MARGIN_MS = 3000
# A reload: the document waits out the timer, then the scripts it names do, together.
BOOT_BUDGET_MS = 2 * ANSWER_TIMEOUT_MS + 2 * ANSWER_MARGIN_MS

CACHED = "async ([cache, path]) => !!(await (await caches.open(cache)).match(location.origin + path))"

HINTS_START = """() => new Promise((resolve) => {
    // Left running: it keeps the dictionary only after it has said it is ready.
    const worker = window.hints = new Worker('js/typo_worker.js');
    worker.onmessage = (e) => resolve(e.data);
    worker.onerror = (e) => resolve({ failed: e.message });
})"""


@pytest.fixture
def page(server, mock_player_js, mock_youtube_js, browser):  # noqa: F811
    ctx = browser.new_context(service_workers="allow")
    pg = ctx.new_page()
    wire_spa_mocks(pg, SAMPLE_META, mock_player_js, mock_youtube_js)
    yield pg
    ctx.close()


def _register_sw(page, server):  # noqa: F811
    """Register sw.js and wait until it controls the page (clients.claim())."""
    page.goto(f"{server}/index.html")
    page.evaluate("() => navigator.serviceWorker.register('sw.js')")
    page.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=SW_WAIT_MS)


def _wait_until(page, predicate, arg=None, *, timeout_ms=CACHE_WAIT_MS, poll_ms=100):  # noqa: F811
    """Poll an async page predicate until it resolves truthy, else raise.

    Not page.wait_for_function: it does not await what the predicate returns,
    and the Promise an async function returns is truthy, so that wait passes on
    its first poll whatever the condition. Cache Storage is async-only, so there
    is no synchronous state to hand it instead.
    """
    deadline = time.monotonic() + timeout_ms / 1000
    while not page.evaluate(predicate, arg):
        if time.monotonic() >= deadline:
            raise TimeoutError(f"not met within {timeout_ms} ms: {predicate} (arg={arg!r})")
        page.wait_for_timeout(poll_ms)


def _wait_until_cached(page, path):  # noqa: F811
    _wait_until(page, CACHED, [CACHE, path])


class TestServiceWorker:
    def test_registers_activates_and_controls_page(self, server, page):  # noqa: F811
        _register_sw(page, server)
        script_url = page.evaluate("() => navigator.serviceWorker.controller.scriptURL")
        assert script_url.endswith("/sw.js"), script_url

    def test_immutable_asset_populates_versioned_cache(self, server, page):  # noqa: F811
        # The install precache already holds icon.png in CACHE, so a cached
        # entry after the fetch proves nothing unless the precached one is gone.
        _register_sw(page, server)
        page.evaluate(
            "async ([cache, path]) => (await caches.open(cache)).delete(location.origin + path)",
            [CACHE, "/icon.png"],
        )
        assert page.evaluate(CACHED, [CACHE, "/icon.png"]) is False, "precondition: icon.png must not be cached yet"
        page.evaluate("() => fetch('icon.png')")
        _wait_until_cached(page, "/icon.png")

    def test_immutable_asset_is_served_cache_first(self, server, page):  # noqa: F811
        _register_sw(page, server)
        # Seed a sentinel under the icon.png key; cache-first must return it
        # without going to the network.
        page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " await c.put(location.origin + '/icon.png',"
            " new Response('SENTINEL', {headers: {'content-type': 'text/plain'}})); }"
        )
        body = page.evaluate("async () => (await (await fetch('icon.png')).text())")
        assert body == "SENTINEL", f"icon.png was not served cache-first: {body[:80]!r}"

    def test_navigation_is_network_first_over_stale_cache(self, server, page):  # noqa: F811
        _register_sw(page, server)
        # Seed a stale sentinel for index.html; network-first must prefer the
        # live response when the network is reachable.
        page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " await c.put(location.origin + '/index.html',"
            " new Response('STALE', {headers: {'content-type': 'text/html'}})); }"
        )
        body = page.evaluate("async () => (await (await fetch('index.html')).text())")
        assert "STALE" not in body, "index.html was served from stale cache (should be network-first)"
        assert "<" in body, f"expected the real index.html, got: {body[:80]!r}"

    def test_a_read_past_the_http_cache_is_still_kept_for_offline(self, server, page):  # noqa: F811
        """The review statuses are fetched with `cache: 'no-store'` (the raw CDN
        answers max-age=300). That mode is about the HTTP cache; the worker's
        own copy is the only one an offline reload can be answered from."""
        _register_sw(page, server)
        page.evaluate("() => fetch('styleguide.html', {cache: 'no-store'}).then(r => r.text())")
        kept = page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " for (let i = 0; i < 50; i++) {"
            "   if (await c.match(location.origin + '/styleguide.html')) return true;"
            "   await new Promise(r => setTimeout(r, 100)); }"
            " return false; }"
        )
        assert kept, "the worker kept no copy of a response fetched with cache: 'no-store'"

    def test_activate_purges_stale_version_caches(self, server, page):  # noqa: F811
        page.goto(f"{server}/index.html")
        # Seed an OLD version cache before the worker activates.
        page.evaluate(
            "async (stale) => { const c = await caches.open(stale);"
            " await c.put(location.origin + '/old', new Response('x')); }",
            STALE_CACHE,
        )
        page.evaluate("() => navigator.serviceWorker.register('sw.js')")
        page.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=SW_WAIT_MS)
        # The activate handler deletes every cache whose name != CACHE_NAME.
        _wait_until(page, "async (stale) => !(await caches.keys()).includes(stale)", STALE_CACHE)

    def test_activate_keeps_the_typo_dictionary(self, server, page):  # noqa: F811
        # A new version comes several times a month, and another dictionary once in
        # years: purged with the old versions, its 1.5 MB would be sent again after
        # every one of them.
        page.goto(f"{server}/index.html")
        assert page.evaluate(HINTS_START) == {"ready": True}
        kept = (
            "async () => (await (await caches.open('sy-typo-dictionary')).keys()).map((r) => new URL(r.url).pathname)"
        )
        _wait_until(page, f"async () => (await ({kept})()).length === 1")
        page.evaluate("async (stale) => { await caches.open(stale); }", STALE_CACHE)
        page.evaluate("() => navigator.serviceWorker.register('sw.js')")
        page.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=SW_WAIT_MS)
        _wait_until(page, "async (stale) => !(await caches.keys()).includes(stale)", STALE_CACHE)
        assert page.evaluate(kept) == ["/dict/uk_UA.dawg"]

    def test_activate_keeps_current_version_cache(self, server, page):  # noqa: F811
        # The purge must delete OTHER versions, never the current one. Seed the
        # current cache before activation; it (and its entry) must survive.
        page.goto(f"{server}/index.html")
        page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " await c.put(location.origin + '/keep', new Response('KEEP')); }"
        )
        page.evaluate("() => navigator.serviceWorker.register('sw.js')")
        page.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=SW_WAIT_MS)
        assert CACHE in page.evaluate("() => caches.keys()")
        survived = page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " const r = await c.match(location.origin + '/keep'); return r ? await r.text() : null; }"
        )
        assert survived == "KEEP", "activate wrongly purged the current-version cache"

    def test_claims_a_preexisting_uncontrolled_client(self, server, page):  # noqa: F811
        # The page loads with no controller (registration happens after load);
        # clients.claim() must take control of this already-open client without
        # a reload — that is what lets the SW serve the current session offline.
        page.goto(f"{server}/index.html")
        assert page.evaluate("() => navigator.serviceWorker.controller") is None
        page.evaluate("() => navigator.serviceWorker.register('sw.js')")
        page.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=SW_WAIT_MS)
        assert page.evaluate("() => !!navigator.serviceWorker.controller") is True

    def test_install_precaches_app_shell(self, server, page):  # noqa: F811
        # The install handler precaches the shell, so it is present WITHOUT any
        # navigation beyond the first load — this is what lets the very first
        # offline reload boot (the page + js loaded before the worker controlled,
        # so they would not otherwise be cached).
        _register_sw(page, server)
        _wait_until(
            page,
            "async () => { const c = await " + OPEN_CACHE + ";"
            " const us = (await c.keys()).map(r => r.url);"
            " return us.some(u => u.split('?')[0].endsWith('/index.html'))"
            " && us.filter(u => u.includes('/js/')).length >= 11"
            " && us.some(u => u.endsWith('/icon.png')); }",
        )
        shell = page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " const us = (await c.keys()).map(r => r.url);"
            " return { index: us.some(u => u.split('?')[0].endsWith('/index.html')),"
            " js: us.filter(u => u.includes('/js/')).length,"
            " icon: us.some(u => u.endsWith('/icon.png')),"
            " root: us.some(u => u.split('?')[0].endsWith('/')) }; }"
        )
        assert shell["index"], "index.html not precached on install"
        assert shell["js"] >= 11, f"expected all shell js precached, got {shell['js']}"
        assert shell["icon"], "icon.png not precached on install"
        assert shell["root"], "directory root ('./') not precached on install"


class _OwnOrigin:
    """A test of its own server, which it may take down or leave hanging.

    Every other host sits behind a proxy that never answers. Playwright's
    set_offline cannot stand for a network that has gone: in Firefox it holds
    the page alone, the worker's own requests still reach the network, and
    with a route installed even the worker's cache goes unread (worker support
    is Chromium's: playwright.dev/docs/service-workers)."""

    @pytest.fixture
    def origin(self, spa_path):  # noqa: F811
        served = SpaServer(spa_path)
        yield served
        served.down()

    @pytest.fixture
    def server(self, origin):  # noqa: F811
        return origin.url

    @pytest.fixture
    def page(self, origin, browser, mock_player_js, mock_youtube_js):  # noqa: F811
        self._origin = origin
        # Port 9 (discard) is closed: a request through it fails at once.
        ctx = browser.new_context(
            proxy={"server": "http://127.0.0.1:9", "bypass": "127.0.0.1"}, service_workers="allow"
        )
        pg = ctx.new_page()
        wire_spa_mocks(pg, SAMPLE_META, mock_player_js, mock_youtube_js)
        yield pg
        ctx.close()


class TestServiceWorkerOffline(_OwnOrigin):
    """Offline fallback + the network-first/cache-first branches under a real
    dropped connection — only the worker scheduling is retried via the module
    mark. The connection drops the way an outage drops it, alike in every
    engine: the page's own server goes down."""

    def _go_offline(self, page):  # noqa: F811
        self._origin.down()

    def _go_online(self, page):  # noqa: F811
        """The outage lasts to the end of the test; nothing after it needs the network."""

    def test_cache_first_miss_goes_to_network_then_serves_offline(self, server, page):  # noqa: F811
        # icon.png is immutable → cache-first. First fetch is a MISS, so it must
        # fall through to the network and populate the cache; a later OFFLINE
        # fetch must then be served from that cache. (The install precache seeds
        # icon.png, so delete it first to exercise the genuine miss path.)
        _register_sw(page, server)
        page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + "; await c.delete(location.origin + '/icon.png'); }"
        )
        miss = page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " return !!(await c.match(location.origin + '/icon.png')); }"
        )
        assert miss is False, "precondition: icon.png must not be cached yet"
        page.evaluate("() => fetch('icon.png')")
        _wait_until_cached(page, "/icon.png")
        self._go_offline(page)
        try:
            ok = page.evaluate("async () => (await fetch('icon.png')).ok")
            assert ok is True, "icon.png not served from cache while offline"
        finally:
            self._go_online(page)

    def test_navigation_offline_falls_back_to_cached_shell(self, server, page):  # noqa: F811
        # The key offline-reload guarantee: index.html is network-first, so once
        # it has been fetched online (and cached) an OFFLINE request serves the
        # cached shell instead of failing. Without this the app cannot load at
        # all offline, and the localStorage degradation never gets a chance.
        _register_sw(page, server)
        page.evaluate("() => fetch('index.html')")
        _wait_until_cached(page, "/index.html")
        self._go_offline(page)
        try:
            body = page.evaluate("async () => (await (await fetch('index.html')).text())")
            assert "<" in body, f"offline shell not served from cache: {body[:80]!r}"
        finally:
            self._go_online(page)

    def test_network_first_miss_offline_rejects_gracefully(self, server, page):  # noqa: F811
        # A never-cached request while offline: networkFirst's caches.match
        # returns undefined → respondWith(undefined) → the page fetch rejects
        # (a clean network error), and the worker keeps serving other requests.
        _register_sw(page, server)
        # Seed a cached asset so we can prove the SW is still alive afterwards.
        page.evaluate("() => fetch('icon.png')")
        _wait_until_cached(page, "/icon.png")
        self._go_offline(page)
        try:
            outcome = page.evaluate(
                "async () => { try { await fetch('never-cached-' + 'xyz.js'); return 'resolved'; }"
                " catch (e) { return 'rejected'; } }"
            )
            assert outcome == "rejected", "uncached offline request should reject, not resolve"
            # Worker still healthy: the cached immutable asset is still served.
            still_ok = page.evaluate("async () => (await fetch('icon.png')).ok")
            assert still_ok is True, "worker stopped serving cached assets after an offline miss"
        finally:
            self._go_online(page)

    def test_non_ok_response_is_not_cached(self, server, page):  # noqa: F811
        # networkFirst caches only response.ok — a 404 must never be stored
        # (otherwise a transient miss would be served forever).
        _register_sw(page, server)
        status = page.evaluate("async () => (await fetch('definitely-missing-asset.js')).status")
        assert status == 404, f"expected a 404 from the test server, got {status}"
        cached = page.evaluate(
            "async () => { const c = await " + OPEN_CACHE + ";"
            " return !!(await c.match(location.origin + '/definitely-missing-asset.js')); }"
        )
        assert cached is False, "a 404 response was wrongly written to the cache"

    def test_the_typo_hints_start_offline_without_the_worker_keeping_their_dictionary(self, server, page):  # noqa: F811
        # Firefox stops a service worker 30 s into an answer, and the download it
        # was handing over with it: on a slow link that was every download.
        _register_sw(page, server)
        assert page.evaluate(HINTS_START) == {"ready": True}
        _wait_until_cached(page, "/dict/words_uk.txt")
        kept = page.evaluate("async (cache) => (await (await caches.open(cache)).keys()).map((r) => r.url)", CACHE)
        assert not [url for url in kept if "dawg" in url]
        _wait_until(page, "async () => (await (await caches.open('sy-typo-dictionary')).keys()).length === 1")
        self._go_offline(page)
        try:
            assert page.evaluate(HINTS_START) == {"ready": True}
        finally:
            self._go_online(page)

    def test_app_asset_is_network_first_with_offline_fallback(self, server, page):  # noqa: F811
        # Same-origin non-immutable assets (js/css) take the "everything else"
        # branch → network-first. Online caches them; offline serves the copy.
        _register_sw(page, server)
        page.evaluate("() => fetch('js/sw_routing.js')")
        _wait_until_cached(page, "/js/sw_routing.js")
        self._go_offline(page)
        try:
            body = page.evaluate("async () => (await (await fetch('js/sw_routing.js')).text())")
            assert "pickStrategy" in body, "app js not served from cache while offline"
        finally:
            self._go_online(page)

    def test_a_deploy_stamped_shell_file_is_served_offline_whatever_the_stamp(self, server, page):  # noqa: F811
        _register_sw(page, server)
        stamped = f"/js/sw_routing.js?shell={fingerprint((_SITE / 'js/sw_routing.js').read_bytes())}"
        page.evaluate("(path) => fetch(path.slice(1))", stamped)
        _wait_until_cached(page, stamped)
        self._go_offline(page)
        try:
            body = page.evaluate("async () => (await (await fetch('js/sw_routing.js?shell=fedcba987654')).text())")
            assert "pickStrategy" in body, "a stamped shell file is not served offline"
        finally:
            self._go_online(page)

    def test_sha_versioned_content_is_served_cache_first(self, server, page):  # noqa: F811
        # Subtitle/transcript URLs are read at a commit and carry ?v=<blob sha>,
        # so they are immutable by URL → cache-first, keyed without the commit.
        # Proof: seed a sentinel under the commit-free key and fetch the file at
        # some commit WHILE ONLINE — only a cache-first route with that key
        # returns the sentinel instead of going to the network.
        _register_sw(page, server)
        key = "https://raw.githubusercontent.com/o/r/@/talks/x/uk/final/uk.srt?v=" + "b" * 40
        srt_url = "https://raw.githubusercontent.com/o/r/" + "a" * 40 + "/talks/x/uk/final/uk.srt?v=" + "b" * 40
        page.evaluate(
            "async (u) => { const c = await " + OPEN_CACHE + ";"
            " await c.put(u, new Response('CACHED-SRT',"
            " {status: 200, headers: {'content-type': 'text/plain'}})); }",
            key,
        )
        # Online: cache-first must still serve the cached bytes.
        body = page.evaluate("async (u) => (await (await fetch(u)).text())", srt_url)
        assert body == "CACHED-SRT", f"sha-versioned content not served cache-first: {body[:60]!r}"

    def test_raw_is_network_first_with_offline_cache_fallback(self, server, page):  # noqa: F811
        # raw.githubusercontent.com (meta.yaml etc.) is network-first, so an
        # OFFLINE request falls back to whatever the SW previously cached — this is
        # what makes already-viewed content available offline.
        _register_sw(page, server)
        url = "https://raw.githubusercontent.com/o/r/main/talks/x/meta.yaml"
        page.evaluate(
            "async (u) => { const c = await " + OPEN_CACHE + ";"
            " await c.put(u, new Response('CACHED-META',"
            " {status: 200, headers: {'content-type': 'text/plain'}})); }",
            url,
        )
        self._go_offline(page)
        try:
            body = page.evaluate("async (u) => (await (await fetch(u)).text())", url)
            assert body == "CACHED-META", f"raw not served from SW cache offline: {body[:60]!r}"
        finally:
            self._go_online(page)

    def test_trees_api_is_network_only_and_not_cached(self, server, page):  # noqa: F811
        # The Trees API is network-only: the SW never caches it, so offline the
        # request genuinely FAILS (rejects). That is deliberate — it lets the app
        # detect offline and fall back to its localStorage manifest + show the
        # offline badge, instead of being fooled by a cached 200 (the shadowing the
        # earlier network-first behaviour caused). Even a pre-seeded cache entry is
        # bypassed: a network-only request never reaches the worker's cache.
        _register_sw(page, server)
        api = "https://api.github.com/git/trees/main?recursive=1"
        page.evaluate(
            "async (u) => { const c = await " + OPEN_CACHE + ";"
            " await c.put(u, new Response('SHOULD-NOT-BE-SERVED', {status: 200})); }",
            api,
        )
        # The worker leaves the request to the page, whose mock answers even
        # with the network gone.
        page.unroute("**/api.github.com/**")
        self._go_offline(page)
        try:
            outcome = page.evaluate(
                "async (u) => { try { await fetch(u); return 'resolved'; } catch (e) { return 'rejected'; } }",
                api,
            )
            assert outcome == "rejected", "Trees API offline should reject (network-only), not be served from cache"
        finally:
            self._go_online(page)

    def test_first_visit_offline_reload_boots_shell(self, server, page):  # noqa: F811
        # The whole point of the install precache: an offline reload right after
        # the FIRST visit must still boot the SPA. The first page + its <script
        # src> loaded before the worker controlled, so only the precache has the
        # shell; the navigation falls back to it via ignoreSearch / mode==navigate.
        _register_sw(page, server)
        self._go_offline(page)
        try:
            page.reload(wait_until="domcontentloaded", timeout=15000)
            # I18N is defined by a precached module and i18n by the page's own
            # script — the two together prove the precached shell
            # (html + js) booted with no network.
            page.wait_for_function("() => typeof I18N !== 'undefined' && typeof i18n !== 'undefined'", timeout=10000)
            assert page.evaluate("() => typeof t === 'function'") is True
            assert page.evaluate("() => typeof showIndex === 'function'") is True
        finally:
            self._go_online(page)


_TIMED_FETCH = (
    "async ([url, limit]) => { const t0 = performance.now();"
    " const body = fetch(url).then((r) => r.text(), () => 'REJECTED');"
    " const hung = new Promise((r) => setTimeout(() => r('HUNG'), limit));"
    " return [await Promise.race([body, hung]), performance.now() - t0]; }"
)


def _seed(page, path, body):  # noqa: F811
    page.evaluate(
        "async ([path, body]) => { const c = await " + OPEN_CACHE + ";"
        " await c.put(location.origin + path, new Response(body, {headers: {'content-type': 'text/plain'}})); }",
        [path, body],
    )


def _cached_text(page, path):  # noqa: F811
    return page.evaluate(
        "async (path) => { const r = await (await " + OPEN_CACHE + ").match(location.origin + path);"
        " return r ? await r.text() : null; }",
        path,
    )


def _register_precached(page, server):  # noqa: F811
    _register_sw(page, server)
    # The page is written once its files are in.
    _wait_until_cached(page, "/index.html")


class TestServiceWorkerLieFi(_OwnOrigin):
    """A network that takes a request and never answers it: a phone with signal
    and no data, a café Wi-Fi that has lost its uplink. Nothing fails, so
    without a timer of its own the worker waits as long as the page does —
    and a page waiting on a parser-blocking script never boots."""

    def _register(self, page, server):  # noqa: F811
        _register_precached(page, server)

    def test_a_cached_file_is_answered_from_the_cache_when_the_network_says_nothing(self, server, page):  # noqa: F811
        self._register(page, server)
        _seed(page, "/js/sw_routing.js", "CACHED")
        self._origin.hang()
        body, took = page.evaluate(_TIMED_FETCH, ["js/sw_routing.js", ANSWER_TIMEOUT_MS + ANSWER_MARGIN_MS])
        assert body == "CACHED", f"not answered from the cache in time: {body[:60]!r} after {took:.0f} ms"
        assert took >= ANSWER_TIMEOUT_MS - 250, f"the cache answered before the network had its {ANSWER_TIMEOUT_MS} ms"

    def test_the_network_still_refreshes_the_cache_once_it_answers(self, server, page):  # noqa: F811
        self._register(page, server)
        _seed(page, "/js/sw_routing.js", "CACHED")
        self._origin.hang()
        body, _ = page.evaluate(_TIMED_FETCH, ["js/sw_routing.js", ANSWER_TIMEOUT_MS + ANSWER_MARGIN_MS])
        assert body == "CACHED"
        self._origin.answer()
        _wait_until(
            page,
            "async (path) => { const r = await (await " + OPEN_CACHE + ").match(location.origin + path);"
            " return !!r && (await r.text()).includes('pickStrategy'); }",
            "/js/sw_routing.js",
        )

    def test_a_slow_body_is_not_cut_short_by_the_timer(self, server, page):  # noqa: F811
        # The timer is on the answer, not on the download: a network that has
        # answered is working, however slowly the file arrives.
        self._register(page, server)
        _seed(page, "/js/sw_routing.js", "CACHED")
        self._origin.slow_body("/js/sw_routing.js", (ANSWER_TIMEOUT_MS + 1500) / 1000)
        body, took = page.evaluate(_TIMED_FETCH, ["js/sw_routing.js", 3 * ANSWER_TIMEOUT_MS])
        assert "pickStrategy" in body, f"a slow download was answered from the cache: {body[:60]!r}"
        assert took >= ANSWER_TIMEOUT_MS, f"the body came in {took:.0f} ms, sooner than the slow server sends it"

    def test_with_nothing_cached_the_request_keeps_waiting_for_the_network(self, server, page):  # noqa: F811
        self._register(page, server)
        assert _cached_text(page, "/styleguide.html") is None, "precondition: styleguide.html must not be cached"
        self._origin.hang()
        page.evaluate(
            "() => { window.__outcome = null;"
            " fetch('styleguide.html').then((r) => { window.__outcome = r.status; },"
            " () => { window.__outcome = 'rejected'; }); }"
        )
        page.wait_for_timeout(ANSWER_TIMEOUT_MS + ANSWER_MARGIN_MS)
        assert page.evaluate("() => window.__outcome") is None, "a request with no cached copy gave up on the network"
        self._origin.answer()
        page.wait_for_function("() => window.__outcome !== null", timeout=CACHE_WAIT_MS)
        assert page.evaluate("() => window.__outcome") == 200

    def test_a_reload_boots_from_the_cache_when_the_network_says_nothing(self, server, page):  # noqa: F811
        self._register(page, server)
        self._origin.hang()
        started = time.monotonic()
        # The document, then the scripts it names, each wait out the timer once.
        page.reload(wait_until="domcontentloaded", timeout=BOOT_BUDGET_MS)
        page.wait_for_function(
            "() => typeof I18N !== 'undefined' && typeof i18n !== 'undefined'",
            timeout=max(1, BOOT_BUDGET_MS - int((time.monotonic() - started) * 1000)),
        )
        assert page.evaluate("() => typeof showIndex === 'function'") is True


# The first of its own scripts the page runs, and one it cannot boot without.
MARKED = "/js/preferences.js"
# What each deploy here changes; the rest of the site stays as it is.
CHANGED = (MARKED, "/js/i18n_strings.js")
DEPLOY_RUN = "() => window.__deployOfPreferences"
BOOTED = "() => typeof I18N !== 'undefined' && typeof i18n !== 'undefined'"


class TestServiceWorkerDeploys(_OwnOrigin):
    """The site as a deploy publishes it: the page names each file of its own
    by the file's bytes (?shell=<fingerprint>), so that it never runs on
    another deploy's files, nor downloads one no deploy has changed. The
    worker's cache must not undo that when the network is slow, and must still
    have a whole page to boot when the network says nothing."""

    def _deploy(self, version, files=None, *, rolling_out_over=None):
        """Publish `version`; its preferences.js says which deploy it is. While
        it is `rolling_out_over` another, that one's preferences.js is served."""
        marked = {path: self._marked(path, version) for path in CHANGED}
        answers = {MARKED: self._marked(MARKED, rolling_out_over)} if rolling_out_over else None
        self._origin.deploy({**marked, **(files or {})}, answers)
        return [self._origin.address_of(path) for path in CHANGED]

    def _marked(self, path, version):
        mark = f"\nwindow.__deployOfPreferences = '{version}';\n" if path == MARKED else f"\n// {version}\n"
        return (_SITE / path[1:]).read_bytes() + mark.encode()

    def _given(self, page, address):  # noqa: F811
        """The text the worker gives for `address`, asked past the browser's own cache."""
        return page.evaluate(
            "async (file) => await (await fetch(file, { cache: 'no-store' })).text()",
            address[1:],
        )

    def _stamped_files_asked_for(self):
        return sorted(path for path in self._origin.asked if "?shell=" in path)

    def _wait_until_the_page_is_cached(self, page, cache=CACHE):  # noqa: F811
        """The page of the latest deploy, that is."""
        _wait_until(
            page,
            "async ([cache, address]) => {"
            " const r = await (await caches.open(cache)).match(location.origin + '/index.html');"
            " return !!r && (await r.text()).includes(address); }",
            [cache, self._origin.address_of(MARKED)[1:]],
        )

    def _wait_until_dropped(self, page, path, cache=CACHE):  # noqa: F811
        _wait_until(page, f"async (args) => !(await ({CACHED})(args))", [cache, path])

    def _visit(self, page, server, version):  # noqa: F811
        """Load the page online, under the worker, until the cache holds `version` whole."""
        page.goto(f"{server}/index.html")
        page.wait_for_function(BOOTED, timeout=CACHE_WAIT_MS)
        assert page.evaluate(DEPLOY_RUN) == version
        self._wait_until_the_page_is_cached(page)

    def _boot_on_a_silent_network(self, page, url):  # noqa: F811
        self._origin.hang()
        started = time.monotonic()
        page.goto(url, wait_until="domcontentloaded", timeout=BOOT_BUDGET_MS)
        page.wait_for_function(BOOTED, timeout=max(1, BOOT_BUDGET_MS - int((time.monotonic() - started) * 1000)))

    def test_a_visit_after_a_deploy_downloads_only_the_files_it_changed(self, server, page):  # noqa: F811
        self._deploy("one")
        _register_precached(page, server)
        self._visit(page, server, "one")
        changed = self._deploy("two")
        self._origin.asked.clear()
        self._visit(page, server, "two")
        page.evaluate("() => document.fonts.ready")
        assert self._stamped_files_asked_for() == sorted(changed)

    @pytest.mark.parametrize("cache_version", [_VERSION, _VERSION + 1], ids=["the same cache", "a new cache"])
    def test_a_new_worker_downloads_only_what_the_one_before_lacks(self, server, page, cache_version):  # noqa: F811
        before = self._deploy("one")
        _register_precached(page, server)
        worker = _SW.replace(f"CACHE_VERSION = {_VERSION};", f"CACHE_VERSION = {cache_version};") + "// Another.\n"
        changed = self._deploy("two", {"/sw.js": worker.encode()})
        self._origin.asked.clear()
        page.evaluate("""async () => {
            const claimed = new Promise((resolve) => { navigator.serviceWorker.oncontrollerchange = resolve; });
            await (await navigator.serviceWorker.ready).update();
            await claimed;
        }""")
        cache = f"{_PREFIX}{cache_version}"
        self._wait_until_the_page_is_cached(page, cache)
        assert self._stamped_files_asked_for() == sorted(changed)
        for path in before:
            self._wait_until_dropped(page, path, cache)

    def test_a_new_worker_takes_over_no_file_the_one_before_kept_unchecked(self, server, page):  # noqa: F811
        # The workers up to c31 kept whatever Pages answered, and one of them is
        # still there at a visitor's first page with files named by their bytes.
        marked, _ = self._deploy("two")
        page.goto(f"{server}/index.html")
        page.evaluate(
            "async ([cache, address]) => (await caches.open(cache)).put(address, new Response('of deploy one'))",
            [STALE_CACHE, marked],
        )
        _register_precached(page, server)
        assert "'two'" in self._given(page, marked)

    def test_a_file_that_is_not_the_one_asked_for_is_not_kept_as_it(self, server, page):  # noqa: F811
        # Pages, asked while a deploy is rolling out, can answer for the new
        # page's script with the old one. Kept, it would stay until the file's
        # next change.
        self._deploy("one")
        _register_precached(page, server)
        self._visit(page, server, "one")
        marked_two, last_of_two = self._deploy("two", rolling_out_over="one")
        page.goto(f"{server}/index.html")
        _wait_until_cached(page, last_of_two)
        assert page.evaluate(DEPLOY_RUN) == "one", "precondition: the new page was given the old script"
        self._deploy("two")
        assert "'two'" in self._given(page, marked_two)

    def test_a_precache_does_not_keep_a_file_that_is_not_the_one_asked_for(self, server, page):  # noqa: F811
        marked_two, _ = self._deploy("two", rolling_out_over="one")
        _register_sw(page, server)
        self._deploy("two")
        assert "'two'" in self._given(page, marked_two)

    def test_a_precache_does_not_keep_a_page_short_of_one_of_its_files(self, server, page):  # noqa: F811
        self._deploy("two", rolling_out_over="one")
        # A worker takes the page over once its precache has ended, either way.
        _register_sw(page, server)
        assert not page.evaluate(CACHED, [CACHE, "/index.html"])

    def test_a_precache_keeps_the_page_though_a_font_is_not_the_one_asked_for(self, server, page):  # noqa: F811
        font = "/fonts/Inter-normal-latin.woff2"
        self._origin.deploy({}, {font: b"the one before it"})
        _register_sw(page, server)
        assert page.evaluate(CACHED, [CACHE, "/index.html"])
        assert not page.evaluate(CACHED, [CACHE, f"{font}?shell={fingerprint((_SITE / font[1:]).read_bytes())}"])

    def test_a_fresh_page_waits_for_its_own_script_rather_than_run_an_older_deploys(self, server, page):  # noqa: F811
        self._deploy("one")
        _register_precached(page, server)
        self._visit(page, server, "one")
        self._deploy("two")
        self._origin.hang(MARKED)
        page.goto(f"{server}/index.html", wait_until="commit")
        page.wait_for_timeout(ANSWER_TIMEOUT_MS + ANSWER_MARGIN_MS)
        assert page.evaluate(DEPLOY_RUN) is None, "a slow network got the new page an older deploy's script"
        self._origin.answer()
        page.wait_for_function(BOOTED, timeout=CACHE_WAIT_MS)
        assert page.evaluate(DEPLOY_RUN) == "two"

    def test_a_page_from_the_cache_runs_on_the_scripts_cached_with_it(self, server, page):  # noqa: F811
        self._deploy("one")
        _register_precached(page, server)
        self._deploy("two")
        self._visit(page, server, "two")
        self._deploy("three")
        self._origin.hang("/index.html")
        page.reload(wait_until="domcontentloaded", timeout=BOOT_BUDGET_MS)
        page.wait_for_function(BOOTED, timeout=CACHE_WAIT_MS)
        assert page.evaluate(DEPLOY_RUN) == "two", "the cached page was given a newer deploy's script"

    def test_a_page_that_arrives_late_does_not_replace_the_one_whose_files_are_cached(self, server, page):  # noqa: F811
        self._deploy("one")
        _register_precached(page, server)
        self._visit(page, server, "one")
        self._deploy("two")
        self._origin.hang("/index.html")
        page.reload(wait_until="domcontentloaded", timeout=BOOT_BUDGET_MS)
        page.wait_for_function(BOOTED, timeout=CACHE_WAIT_MS)
        self._origin.answer()
        # For the late page to reach the worker: its not being kept is nothing a poll can see.
        page.wait_for_timeout(1000)
        self._boot_on_a_silent_network(page, f"{server}/index.html")
        assert page.evaluate(DEPLOY_RUN) == "one"

    def test_a_deploy_half_loaded_leaves_the_one_before_it_bootable(self, server, page):  # noqa: F811
        self._deploy("one")
        _register_precached(page, server)
        self._visit(page, server, "one")
        _, last_of_two = self._deploy("two")
        self._origin.hang(MARKED)
        page.goto(f"{server}/index.html", wait_until="commit")
        _wait_until_cached(page, last_of_two)
        self._boot_on_a_silent_network(page, f"{server}/index.html")
        assert page.evaluate(DEPLOY_RUN) == "one"

    def test_deploys_never_wholly_loaded_do_not_pile_up(self, server, page):  # noqa: F811
        marked_one, _ = self._deploy("one")
        _register_precached(page, server)
        self._visit(page, server, "one")
        half_loaded = []
        for version in ("two", "three"):
            _, last = self._deploy(version)
            # The page and one of its files reach the worker, and no more: a
            # load a browser gives up goes on writing files for a while, and
            # those written after the next page has cleared up outlast it.
            page.evaluate(
                "async (file) => { await (await fetch('index.html')).text(); await (await fetch(file)).text(); }",
                last[1:],
            )
            _wait_until_cached(page, last)
            half_loaded.append(last)
        self._wait_until_dropped(page, half_loaded[0])
        assert page.evaluate(CACHED, [CACHE, marked_one]), "the page still kept lost a file"

    def test_a_deploy_wholly_loaded_drops_the_files_it_replaced(self, server, page):  # noqa: F811
        ones = self._deploy("one")
        _register_precached(page, server)
        assert all(page.evaluate(CACHED, [CACHE, path]) for path in ones), "precondition: deploy one is cached"
        twos = self._deploy("two")
        self._visit(page, server, "two")
        for path in ones:
            self._wait_until_dropped(page, path)
        assert all(page.evaluate(CACHED, [CACHE, path]) for path in twos), "the deploy just loaded lost a file"

    def test_a_file_asked_for_by_its_stamp_is_answered_without_the_network(self, server, page):  # noqa: F811
        marked, _ = self._deploy("one")
        _register_precached(page, server)
        self._origin.hang()
        body, took = page.evaluate(_TIMED_FETCH, [marked[1:], ANSWER_TIMEOUT_MS])
        assert "'one'" in body, f"not answered with its own copy: {body[-60:]!r} after {took:.0f} ms"
        assert took < ANSWER_TIMEOUT_MS / 2, f"the copy waited {took:.0f} ms on a network it had no need of"

    def test_the_precache_boots_its_own_page_when_the_network_says_nothing(self, server, page):  # noqa: F811
        # Right after a worker install the precache is all the cache may hold.
        self._deploy("one")
        _register_precached(page, server)
        # By the page's other name: the two are one file, kept together.
        self._boot_on_a_silent_network(page, f"{server}/")
        assert page.evaluate(DEPLOY_RUN) == "one"

    def test_the_precache_holds_the_fonts_the_stylesheets_ask_for(self, server, page):  # noqa: F811
        self._deploy("one")
        _register_precached(page, server)
        self._boot_on_a_silent_network(page, f"{server}/index.html")
        faces = page.evaluate(
            """async (limit) => {
                const faces = [...document.fonts];
                const loads = Promise.allSettled(faces.map((face) => face.load()));
                await Promise.race([loads, new Promise((resolve) => setTimeout(resolve, limit))]);
                return faces.map((face) => [face.family, face.status]);
            }""",
            ANSWER_TIMEOUT_MS,
        )
        assert faces and [face for face in faces if face[1] != "loaded"] == []

    def test_a_page_asked_for_with_a_query_is_kept_as_the_page(self, server, page):  # noqa: F811
        # A static host serves the one file whatever the query. Kept apart, the
        # copy made for a sign-in return (/?code=…) would stay as it was while
        # deploys came and went, and still answer for the page.
        self._deploy("one")
        _register_precached(page, server)
        self._deploy("two")
        page.goto(f"{server}/?code=abc")
        page.wait_for_function(BOOTED, timeout=CACHE_WAIT_MS)
        self._wait_until_the_page_is_cached(page)
        pages = page.evaluate(
            "async () => (await (await " + OPEN_CACHE + ").keys()).map((r) => r.url)"
            ".filter((u) => /\\/(index\\.html)?(\\?.*)?$/.test(new URL(u).pathname + new URL(u).search))"
        )
        assert sorted(pages) == [f"{server}/", f"{server}/index.html"]


@pytest.mark.skipif(E2E_BROWSER != "firefox", reason="only Firefox cuts a relayed body when it stops the worker")
def test_a_download_outlives_the_idle_worker(spa_path, browser):  # noqa: F811
    # Firefox stops a worker 30 s after its last event, and what that worker
    # relays is cut with it; the prefs bring those 30 s down to one. The file is
    # network-only by its name, as a render's download is by its host.
    idle_ms = 1000
    body = b'{"shell": "0123456789ab"}'
    origin = SpaServer(spa_path)
    origin.deploy({"/version.json": body})
    origin.slow_body("/version.json", 4 * idle_ms / 1000)
    impatient = browser.browser_type.launch(
        firefox_user_prefs={
            "dom.serviceWorkers.idle_timeout": idle_ms,
            "dom.serviceWorkers.idle_extended_timeout": idle_ms,
        }
    )
    try:
        page = impatient.new_context(service_workers="allow").new_page()
        _register_sw(page, origin.url)
        got = page.evaluate("() => fetch('version.json').then((r) => r.text()).catch((e) => String(e))")
        assert got == body.decode(), f"the download was cut: {got}"
    finally:
        impatient.close()
        origin.down()
