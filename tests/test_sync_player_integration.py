"""Integration tests that hit real Vimeo and YouTube (no SDK mock).

These tests load the real player.vimeo.com SDK and embed a real Vimeo
video inside the test harness. They require outbound network access to
vimeo.com from the test runner.

Stability policy: if the video referenced by TEST_VIDEO_REF is removed
upstream, replace it with another project-public talk from talks/*/meta.yaml
(copy that talk's video_ref) and update this comment.

Current stable video: Mahashivaratri Puja 1979, from
talks/1979-02-25_Puja-In-Pune-Marathi/meta.yaml. The link is stored as an
obfuscated video_ref (no plaintext URL in the repo); decode_video_ref recovers
the real URL at runtime for the live network test.

The real YouTube IFrame API tests run by default too, against
TEST_YOUTUBE_REF: Krishna Puja as Yogeshwara 1982, from
talks/1982-08-15_Shri-Yogeshwara-Puja-God-of-Yoga/meta.yaml. Same stability
policy as Vimeo: if it stops embedding, copy another YouTube video_ref from
talks/. SY_E2E_REAL_YOUTUBE=<video_ref> runs them against another video;
SY_E2E_REAL_YOUTUBE=0 skips them.
"""

from __future__ import annotations

import json
import os

import pytest

from tests.test_preview_spa import (  # noqa: F401  — re-exported fixtures
    MOCK_REVIEW_STATUS,
    MOCK_TREE,
    SAMPLE_EN,
    SAMPLE_EN_SRT,
    SAMPLE_HI,
    SAMPLE_SRT,
    SAMPLE_UK,
    SPA_URL,
    goto_spa,
    server,
    spa_path,
)
from tools.vimeo_codec import decode_video_ref, decode_video_source

# Project-public video from the existing corpus, stored obfuscated so no
# plaintext Vimeo link lives in the repo. Decoded at runtime for the real test.
TEST_VIDEO_REF = "r1XF0WUUUDERUZAEhZTBpVU1BeUEo"
TEST_VIMEO_URL = decode_video_ref(TEST_VIDEO_REF)

# Gate: set SY_E2E_REAL_VIMEO=0 to skip real-network tests in environments
# where outbound Vimeo access is blocked (e.g. restricted corporate CI).
# GitHub Actions Ubuntu runners have unrestricted outbound HTTPS by default,
# so these run unconditionally unless explicitly opted out.
_SKIP_REAL = os.environ.get("SY_E2E_REAL_VIMEO", "1") == "0"
_SKIP_REASON = "SY_E2E_REAL_VIMEO=0 — real Vimeo network access disabled"

# Project-public YouTube video from the corpus, stored obfuscated like the
# Vimeo one above.
TEST_YOUTUBE_REF = "r2HjF1JV8EEmY5GQNSFQo"

# Gate, as for Vimeo: on by default; SY_E2E_REAL_YOUTUBE=0 skips, any other
# value names the video_ref to run against instead of the pinned one.
_YOUTUBE_ENV = os.environ.get("SY_E2E_REAL_YOUTUBE", "")
_SKIP_REAL_YOUTUBE = _YOUTUBE_ENV == "0"
_REAL_YOUTUBE_REF = _YOUTUBE_ENV if _YOUTUBE_ENV and not _SKIP_REAL_YOUTUBE else TEST_YOUTUBE_REF
_SKIP_REAL_YOUTUBE_REASON = "SY_E2E_REAL_YOUTUBE=0 — real YouTube network access disabled"

pytestmark = [pytest.mark.e2e, pytest.mark.real_network]


def _meta_for(ref):
    return f"""title: 'Test Talk: Subtitle Preview'
date: '2001-01-01'
location: Test Location
videos:
- slug: Test-Video
  title: Test Video
  video_ref: {ref}
- slug: Test-Video-2
  title: Test Video 2
  video_ref: {ref}
"""


REAL_VIMEO_META = f"""title: 'Test Talk: Subtitle Preview'
date: '2001-01-01'
location: Test Location
videos:
- slug: Test-Video
  title: Test Video
  video_ref: {TEST_VIDEO_REF}
- slug: Test-Video-2
  title: Test Video 2
  video_ref: {TEST_VIDEO_REF}
"""


def _real_page(browser, meta):
    ctx = browser.new_context()
    pg = ctx.new_page()

    # Mock GitHub Trees API (same shape as test_preview_spa)
    pg.route(
        "**/api.github.com/**",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            headers={"ETag": '"test-etag"'},
            body=json.dumps(MOCK_TREE),
        ),
    )

    # Mock meta.yaml — override with real Vimeo URL so the SPA embeds a real iframe.
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=meta,
        ),
    )

    # Mock SRTs
    pg.route(
        "**/raw.githubusercontent.com/**/uk.srt",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=SAMPLE_SRT,
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/en.srt",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=SAMPLE_EN_SRT,
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_en.txt",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=SAMPLE_EN,
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=SAMPLE_UK,
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_hi.txt",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=SAMPLE_HI,
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/review-status.json",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(MOCK_REVIEW_STATUS),
        ),
    )

    # NOTE: do NOT mock the player — the real SDK / IFrame API loads.
    pg.add_init_script("localStorage.removeItem('sy_tree_cache__main');")
    return ctx, pg


@pytest.fixture
def real_vimeo_page(browser, server):  # noqa: F811
    """Page fixture like `page` but WITHOUT mocking player.vimeo.com.

    Uses the real Vimeo SDK from CDN.  All GitHub API calls are still mocked
    so we only need outbound access to *.vimeo.com.
    """
    ctx, pg = _real_page(browser, REAL_VIMEO_META)
    yield pg
    pg.close()
    ctx.close()


@pytest.fixture
def real_youtube_page(browser, server):  # noqa: F811
    """Like real_vimeo_page, with the real YouTube IFrame API and embed."""
    ctx, pg = _real_page(browser, _meta_for(_REAL_YOUTUBE_REF))
    yield pg
    pg.close()
    ctx.close()


def _goto_review_srt_real(page, server):  # noqa: F811
    """Navigate to the review view and switch to SRT mode (real-Vimeo variant)."""
    goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
    # Not #review-grid: the router shows the view at once, and the talk opens in
    # it only when the manifest has loaded (same race as test_sync_player.py).
    page.wait_for_selector(
        "#view-review.active #review-mode-select option[value='srt'][data-video='Test-Video']",
        state="attached",
        timeout=15000,
    )
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    page.wait_for_selector(".cell.uk", timeout=15000)


def _wait_vimeo_sdk(page):
    """The SDK is fetched when the player mounts, so it lands after the iframe."""
    page.wait_for_function("() => typeof Vimeo !== 'undefined' && typeof Vimeo.Player === 'function'", timeout=15000)


# These run live in CI (Vimeo is a stable platform). reruns absorbs a rare
# transient network blip so it cannot red-fail an unrelated PR — a genuine
# Vimeo SDK/embed breakage still fails all attempts.
@pytest.mark.flaky(reruns=2, reruns_delay=2)
@pytest.mark.skipif(_SKIP_REAL, reason=_SKIP_REASON)
class TestRealVimeoIntegration:
    def test_real_vimeo_sdk_loads(self, server, real_vimeo_page):  # noqa: F811
        """Real player.vimeo.com/api/player.js loads when a Vimeo video is opened,
        and only then."""
        _goto_review_srt_real(real_vimeo_page, server)
        assert real_vimeo_page.evaluate("typeof Vimeo === 'undefined'"), "the page must not load the SDK up front"
        real_vimeo_page.click("#btn-sync-player")
        _wait_vimeo_sdk(real_vimeo_page)

    def test_real_vimeo_iframe_mounts_on_show(self, server, real_vimeo_page):  # noqa: F811
        """Clicking Show video must create a real iframe pointing at player.vimeo.com."""
        _goto_review_srt_real(real_vimeo_page, server)
        real_vimeo_page.click("#btn-sync-player")
        # Wait for the real iframe to be appended (no #mock-player in real mode).
        real_vimeo_page.wait_for_selector("#sync-player-mount iframe", state="attached", timeout=15000)
        src = real_vimeo_page.evaluate("document.querySelector('#sync-player-mount iframe').src")
        assert "player.vimeo.com/video/" in src, f"Expected player.vimeo.com URL, got {src!r}"
        expected_id = TEST_VIMEO_URL.split("/")[-2]
        assert expected_id in src, f"Expected video ID in iframe src, got {src!r}"

    def test_real_vimeo_player_becomes_ready(self, server, real_vimeo_page):  # noqa: F811
        """Vimeo.Player.ready() must resolve on a real embed (SDK handshake)."""
        _goto_review_srt_real(real_vimeo_page, server)
        real_vimeo_page.click("#btn-sync-player")
        real_vimeo_page.wait_for_selector("#sync-player-mount iframe", state="attached", timeout=15000)
        _wait_vimeo_sdk(real_vimeo_page)
        # Create a second Vimeo.Player handle against the same iframe and await ready().
        # The production code's own player instance is separate; both work against the
        # same iframe and the Vimeo SDK handles the multiplexing.
        # Wrap the async promise in a JS-level timeout to avoid hanging indefinitely.
        ready = real_vimeo_page.evaluate("""
          async () => {
            var iframe = document.querySelector('#sync-player-mount iframe');
            if (!iframe) return 'no-iframe';
            var player = new Vimeo.Player(iframe);
            var timeout = new Promise(function(_, rej) {
              setTimeout(function() { rej(new Error('timeout')); }, 28000);
            });
            try {
              await Promise.race([player.ready(), timeout]);
              return true;
            } catch (e) {
              return String(e);
            }
          }
        """)
        assert ready is True, f"Real Vimeo player.ready() did not resolve: {ready!r}"

    def test_real_vimeo_setCurrentTime_moves_playhead(self, server, real_vimeo_page):  # noqa: F811
        """setCurrentTime on a ready real player must move the playhead."""
        _goto_review_srt_real(real_vimeo_page, server)
        real_vimeo_page.click("#btn-sync-player")
        real_vimeo_page.wait_for_selector("#sync-player-mount iframe", state="attached", timeout=15000)
        _wait_vimeo_sdk(real_vimeo_page)
        # Every await here is bounded: page.evaluate has no timeout of its own,
        # and a promise the player never settles held a CI shard for hours.
        # Vimeo moves the playhead but (since 2026-09) leaves the promise
        # setCurrentTime returns unsettled, so the test watches the playhead —
        # what the app relies on — rather than that promise.
        result = real_vimeo_page.evaluate("""
          async () => {
            var iframe = document.querySelector('#sync-player-mount iframe');
            var player = new Vimeo.Player(iframe);
            var wait = function(ms, value) {
              return new Promise(function(resolve) { setTimeout(function() { resolve(value); }, ms); });
            };
            var ready = await Promise.race([player.ready().then(function() { return true; }), wait(28000, false)]);
            if (!ready) return 'player never became ready';
            player.setCurrentTime(5).catch(function() {});
            var time = null;
            for (var deadline = Date.now() + 15000; Date.now() < deadline; ) {
              time = await Promise.race([player.getCurrentTime(), wait(2000, null)]);
              if (typeof time === 'number' && Math.abs(time - 5) < 1) break;
              await wait(250);
            }
            return time;
          }
        """)
        assert isinstance(result, int | float), f"Expected numeric time, got {result!r}"
        assert abs(result - 5) < 1.0, f"Expected ~5s after setCurrentTime(5), got {result}"

    def test_real_vimeo_iframe_fills_bar(self, server, real_vimeo_page):  # noqa: F811
        """Real Vimeo iframe must fill the sticky bar vertically, not collapse to 150px.

        The iframe is now aspect-ratio constrained (so Vimeo's internal black
        letterbox gives way to page-colored pillarboxes) — so only height
        needs to hit the bar, width tracks the video's native aspect ratio.
        """
        real_vimeo_page.set_viewport_size({"width": 1280, "height": 800})
        _goto_review_srt_real(real_vimeo_page, server)
        real_vimeo_page.click("#btn-sync-player")
        real_vimeo_page.wait_for_selector("#sync-player-mount iframe", state="attached", timeout=15000)
        dims = real_vimeo_page.evaluate(
            """() => {
              var ifr = document.querySelector('#sync-player-mount iframe').getBoundingClientRect();
              var bar = document.getElementById('sync-player-bar').getBoundingClientRect();
              return { ifrH: ifr.height, ifrW: ifr.width, barH: bar.height, barW: bar.width };
            }"""
        )
        # Default 25vh of 800 = 200px. Minus 8px handle → ~192px content.
        assert dims["ifrH"] > 180, f"Real iframe collapsed (layout bug): {dims!r}"
        # Aspect-ratio keeps width ≥ height for landscape video and never
        # wider than the bar.
        assert dims["ifrW"] >= dims["ifrH"], f"Iframe unexpectedly portrait: {dims!r}"
        assert dims["ifrW"] <= dims["barW"] + 1, f"Iframe overflows bar: {dims!r}"


@pytest.mark.flaky(reruns=2, reruns_delay=2)
@pytest.mark.skipif(_SKIP_REAL_YOUTUBE, reason=_SKIP_REAL_YOUTUBE_REASON)
class TestRealYouTubeIntegration:
    def _open_preview(self, server, page):  # noqa: F811
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_function("() => !!(previewState && previewState.player)", timeout=15000)
        # Bounded: page.evaluate has no timeout of its own.
        ready = page.evaluate("""async () => Promise.race([
            previewState.player.ready().then(() => true, (e) => String(e)),
            new Promise((r) => setTimeout(() => r('timeout'), 28000))])""")
        assert ready is True, f"YouTube player never became ready: {ready!r}"

    def test_real_iframe_api_plays_the_embed(self, server, real_youtube_page):  # noqa: F811
        page = real_youtube_page
        self._open_preview(server, page)
        src = page.evaluate("document.getElementById('vimeo-player').src")
        assert src.startswith("https://www.youtube.com/embed/" + decode_video_source(_REAL_YOUTUBE_REF).id), src
        assert page.evaluate("previewState.player.provider") == "yt"

    def test_real_setCurrentTime_moves_the_playhead(self, server, real_youtube_page):  # noqa: F811
        page = real_youtube_page
        self._open_preview(server, page)
        page.evaluate("previewState.player.setCurrentTime(5)")
        page.wait_for_function(
            "() => previewState && Math.abs(previewState.currentTime - 5) < 1",
            timeout=15000,
        )

    def test_real_duration_and_shape(self, server, real_youtube_page):  # noqa: F811
        page = real_youtube_page
        self._open_preview(server, page)
        assert page.evaluate("previewState.player.getDuration()") > 0
        page.wait_for_function(
            "() => !!document.getElementById('view-preview').style.getPropertyValue('--preview-aspect')",
            timeout=15000,
        )


def test_real_youtube_runs_by_default():
    assert not _SKIP_REAL_YOUTUBE or os.environ.get("SY_E2E_REAL_YOUTUBE") == "0"
