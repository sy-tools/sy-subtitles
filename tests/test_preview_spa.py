"""E2E tests for the dynamic SPA preview (v2.html / index.html)."""

import contextlib
import datetime
import http.server
import io
import json
import re
import socket
import threading
import time
from pathlib import Path
from urllib.parse import quote, unquote, urlparse

import pytest
import yaml
from PIL import Image
from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

from tests.conftest import ROUTE_FULFILS_REDIRECTS
from tests.e2e_caret import caret_to_end
from tools.serve_auth_local import SpaHTTPServer
from tools.stamp_shell_assets import stamped
from tools.vimeo_codec import decode_video_ref

pytestmark = pytest.mark.e2e

SAMPLE_META = """title: 'Test Talk: Subtitle Preview'
date: '2001-01-01'
location: Test Location
videos:
- slug: Test-Video
  title: Test Video
  video_ref: r1DBtMTl9VW1NC
- slug: Test-Video-2
  title: Test Video 2
  video_ref: r1CRxJTlpYUFZF
"""

# The same talk on YouTube (synthetic ids): the E2E core paths run over both
# players — mark a test or class with
# @pytest.mark.parametrize("page", PROVIDERS, indirect=True).
SAMPLE_META_YT = SAMPLE_META.replace("r1DBtMTl9VW1NC", "r2PhlkCSAJPEkiCCBSFQo").replace(
    "r1CRxJTlpYUFZF", "r2JQJ_EjMaL1o5EztSFQo"
)
PROVIDERS = ["vimeo", "youtube"]
YT_OEMBED = {"width": 1280, "height": 720}

# Hostile amruta_url values (the meta.yaml / scraping-bookmarklet attacker
# vector) that try to break out of the card's href="". Two distinct vectors,
# because esc() escapes < > independently of the quote fix:
#   - tag injection ("><img …>) — blocked by < > escaping + safeHref wiring
#   - attribute injection (" data-xss="…) — blocked only by the " -> &quot; fix
_XSS_AMRUTA_TAG = 'https://www.amruta.org/x"><img src=x onerror=window.__XSS_FIRED=true>'
_XSS_AMRUTA_ATTR = 'https://www.amruta.org/x" data-xss="pwned'
XSS_AMRUTA_TAG_META = SAMPLE_META + "amruta_url: '" + _XSS_AMRUTA_TAG + "'\n"
XSS_AMRUTA_ATTR_META = SAMPLE_META + "amruta_url: '" + _XSS_AMRUTA_ATTR + "'\n"

# Canonical pipeline shape (tools/srt_utils.py write_srt): a trailing blank line
# after EVERY block, so the file ends with "\n\n". Real repo files all end this
# way — the SPA rebuild must match byte-for-byte or reviewers see a spurious
# trailing-newline diff on every commit.
SAMPLE_SRT = """1
00:00:01,000 --> 00:00:05,000
Перший субтитр

2
00:00:06,000 --> 00:00:10,000
Другий субтитр

"""

SAMPLE_EN_SRT = """1
00:00:01,000 --> 00:00:04,000
First subtitle block

2
00:00:04,500 --> 00:00:08,000
Second subtitle block

3
00:00:08,500 --> 00:00:12,000
Third subtitle block
"""

SAMPLE_EN = "Talk Language: English\n\nFirst paragraph.\n\nSecond paragraph.\n"
SAMPLE_UK = "Мова промови: англійська\n\nПерший абзац.\n\nДругий абзац.\n"
SAMPLE_HI = "Talk Language: Hindi\n\nपहला पैराग्राफ।\n\nदूसरा पैराग्राफ।\n"

MOCK_REVIEW_STATUS = {
    "version": 1,
    "updated_at": "2026-04-01T00:00:00Z",
    "talks": {
        "2001-01-01_Test-Talk": {
            "status": "pending",
            "reviewer": None,
            "issue_number": 42,
            "updated_at": "2026-04-01T00:00:00Z",
        },
    },
}

# Simulated GitHub Trees API response — ALPHABETICAL ORDER like real API
# (final/uk.srt comes BEFORE meta.yaml — this is the order GitHub returns)
# Mock tree: Test-Talk is fully ready (both videos have uk.srt, transcript_uk exists, review_report exists)
# No-Uk is early stage (only meta.yaml + en transcript)
MOCK_TREE = {
    "sha": "test123",
    "tree": [
        {"path": "talks/2001-01-01_Test-Talk/Test-Video/final/uk.srt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/en.srt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/whisper.json", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/final/uk.srt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/source/en.srt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/source/whisper.json", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/meta.yaml", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/review_report.md", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/transcript_en.txt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/transcript_hi.txt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/transcript_uk.txt", "type": "blob"},
        {"path": "talks/2002-01-01_No-Uk/meta.yaml", "type": "blob"},
        {"path": "talks/2002-01-01_No-Uk/transcript_en.txt", "type": "blob"},
    ],
}


@pytest.fixture(scope="module")
def spa_path():
    return Path(__file__).parent.parent / "site" / "index.html"


class SpaServer:
    """The SPA served from site/ on a free local port, until `down()`.

    The SPA derives its owner/repo slug from the GitHub Pages host. The test
    server is 127.0.0.1, not <owner>.github.io, so it injects the
    window.__SY_REPO override the SPA falls back to off Pages — centralized
    here so every browser context and navigation gets it without per-test
    setup. Non-HTML requests fall through to the plain file handler.

    Besides going `down()`, it can stand for a network that accepts a request
    and then says nothing (`hang()` until `answer()`), and for one that answers
    a file at once but sends its body slowly (`slow_body()`). `deploy()` makes
    it the site as a deploy publishes it, each file of the shell named by its
    own bytes. `asked` is every request it has read."""

    def __init__(self, spa_path):
        directory = str(spa_path.parent)
        self._directory = spa_path.parent
        self._page = spa_path.read_text().replace(
            "<head>",
            "<head><script>window.__SY_REPO = 'sy-tools/sy-subtitles';</script>",
            1,
        )
        self._index = self._page.encode("utf-8")
        self._deployed = None
        self.asked = []

        served = self

        class Handler(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *args, **kwargs):
                super().__init__(*args, directory=directory, **kwargs)

            def setup(self):
                super().setup()
                with served._lock:
                    served._connections.add(self.connection)

            def finish(self):
                with served._lock:
                    served._connections.discard(self.connection)
                super().finish()

            def end_headers(self):
                if served._deployed is not None:
                    # A deploy changes the bytes under the same path, and a copy
                    # the browser kept by heuristic would answer for it.
                    self.send_header("Cache-Control", "no-cache")
                super().end_headers()

            def do_GET(self):
                served.asked.append(self.path)
                path = self.path.split("?", 1)[0]
                if served._holds(path):
                    served._answering.wait()
                    if not served._up:
                        # Held into an outage: the connection closes unanswered.
                        self.close_connection = True
                        return
                if not served._up:
                    # A request read just as the server went down.
                    self.close_connection = True
                    self.connection.shutdown(socket.SHUT_RDWR)
                    return
                if path in ("/", "/index.html"):
                    self._send(served._index, "text/html; charset=utf-8")
                    return
                deployed = (served._deployed or {}).get(path)
                delay = served._slow_bodies.get(path)
                if delay is not None:
                    self._send_body_after(delay, deployed)
                    return
                if deployed is not None:
                    self._send(deployed, self.guess_type(path))
                    return
                super().do_GET()

            def _send(self, body, content_type):
                self.send_response(200)
                self.send_header("Content-Type", content_type)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def _send_body_after(self, delay, body=None):
                if body is None:
                    body = Path(self.translate_path(self.path)).read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", self.guess_type(self.path))
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body[:1])
                time.sleep(delay)
                self.wfile.write(body[1:])

        self._up = True
        self._lock = threading.Lock()
        self._connections = set()
        self._answering = threading.Event()
        self._answering.set()
        self._hung_path = None
        self._slow_bodies = {}
        self._httpd = SpaHTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self._httpd.server_address[1]}"
        threading.Thread(target=self._httpd.serve_forever, daemon=True).start()

    def hang(self, path=None):
        """Read every request from now on and answer none, until `answer()`.

        With a `path`, only requests for that file are held."""
        self._hung_path = path
        self._answering.clear()

    def _holds(self, path):
        return not self._answering.is_set() and self._hung_path in (None, path)

    def deploy(self, files=None, answers=None):
        """Publish a deploy as deploy-pages.yml does, with `files` ({path:
        bytes}) as the bytes it has under those paths. `answers` are the bytes
        requests get instead: another deploy's, while this one is rolling out."""
        files = files or {}

        def read(path):
            if path == "index.html":
                return self._page.encode("utf-8")
            return files["/" + path] if "/" + path in files else (self._directory / path).read_bytes()

        published = {"/" + path: data for path, data in stamped(read).items()}
        self._index = published["/index.html"]
        self._deployed = {**files, **published, **(answers or {})}

    def address_of(self, path):
        """What the deployed page asks for `path` by."""
        return "/" + re.search(rf'"({re.escape(path[1:])}\?shell=\w+)"', self._index.decode("utf-8")).group(1)

    def answer(self):
        """Answer the requests held by `hang()`, and every one after them."""
        self._answering.set()

    def slow_body(self, path, seconds):
        """Answer `path` at once, then hold the rest of its body for `seconds`.

        The first byte goes with the headers: Firefox settles fetch() only once
        some of the body has come, so headers alone are not an answer there."""
        self._slow_bodies[path] = seconds

    def down(self):
        if self._up:
            self._up = False
            # A request held by hang() is let go into the outage, not answered.
            self._answering.set()
            self._httpd.shutdown()
            self._httpd.server_close()
            # The connections the browser keeps alive go down with the server,
            # as a dead server's do. Left open, a request sent down one is
            # dropped unanswered, and macOS WebKit (CFNetwork) never settles
            # most of a burst of those while new connections are refused: a
            # page then waits forever on a script nothing will answer or fail.
            with self._lock:
                kept = list(self._connections)
            for connection in kept:
                with contextlib.suppress(OSError):
                    connection.shutdown(socket.SHUT_RDWR)


@pytest.fixture(scope="module")
def server(spa_path):
    served = SpaServer(spa_path)
    yield served.url
    served.down()


@pytest.fixture(scope="module")
def mock_player_js():
    return Path(__file__).parent.joinpath("fixtures", "mock_vimeo_player.js").read_text()


@pytest.fixture(scope="module")
def mock_youtube_js():
    return Path(__file__).parent.joinpath("fixtures", "mock_youtube_player.js").read_text()


def route_youtube(pg, mock_youtube_js, oembed=None):
    """The YouTube IFrame API, its embed page and oEmbed, all local."""
    pg.route(
        "**/www.youtube.com/iframe_api",
        lambda route: route.fulfill(status=200, content_type="application/javascript", body=mock_youtube_js),
    )
    pg.route(
        "**/www.youtube.com/embed/**",
        lambda route: route.fulfill(status=200, content_type="text/html", body="<!doctype html>"),
    )
    pg.route(
        "**/www.youtube.com/oembed?**",
        lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(oembed or YT_OEMBED)),
    )


def wire_spa_mocks(pg, meta_text, mock_player_js, mock_youtube_js):
    """GitHub, the raw files and both players, answered locally for the fixture talk."""
    # Mock GitHub Trees API
    pg.route(
        "**/api.github.com/**",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            headers={"ETag": '"test-etag"'},
            body=json.dumps(MOCK_TREE),
        ),
    )

    # Mock meta.yaml fetches
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda route: route.fulfill(
            status=200,
            content_type="text/plain",
            body=meta_text,
        ),
    )

    # Mock SRT (UK and EN)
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

    # What whisper heard, asked for with a video open over the transcripts
    pg.route(
        "**/raw.githubusercontent.com/**/whisper.json",
        lambda route: route.fulfill(status=200, content_type="text/plain", body='{"segments": []}'),
    )

    # Mock transcripts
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

    # Mock Vimeo Player SDK
    pg.route(
        "**/player.vimeo.com/api/player.js",
        lambda route: route.fulfill(
            status=200,
            content_type="application/javascript",
            body=mock_player_js,
        ),
    )

    route_youtube(pg, mock_youtube_js)

    # Mock review-status.json
    pg.route(
        "**/raw.githubusercontent.com/**/review-status.json",
        lambda route: route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(MOCK_REVIEW_STATUS),
        ),
    )

    # Clear cache before each page load. An init script runs in every frame
    # too, and the preview's own frames would clear what the page just saved.
    pg.add_init_script("if (window === window.top) { localStorage.removeItem('sy_tree_cache__main'); }")
    # Auto-resolve SPA.confirm single-button info dialogs (e.g. the "copied
    # to clipboard — click Open GitHub" prompt after createIssue/openEditor).
    # Production keeps the blocking dialog; tests keep their direct
    # window.open / clipboard stub flow. Regression tests that need to
    # observe the dialog clear this flag before acting.
    pg.add_init_script("window.__spa_auto_info_confirm = true;")


@pytest.fixture
def page(request, server, mock_player_js, mock_youtube_js, browser):
    provider = getattr(request, "param", "vimeo")
    ctx = browser.new_context()
    pg = ctx.new_page()
    wire_spa_mocks(pg, SAMPLE_META_YT if provider == "youtube" else SAMPLE_META, mock_player_js, mock_youtube_js)
    yield pg
    pg.close()
    ctx.close()


SPA_URL = "/index.html"


def goto_spa(page, server, hash=""):
    """Navigate to SPA."""
    page.goto(f"{server}{SPA_URL}{hash}")


def focus_player_frame(page):
    # The mock player is a div; a click into the real one leaves focus on a
    # control inside its frame, which a same-origin frame can stand for.
    page.evaluate("""() => new Promise((resolve) => {
        var frame = document.createElement('iframe');
        // A frame with no src is hidden by the app's CSS, and Firefox
        // focuses nothing inside a hidden frame.
        frame.src = 'about:srcdoc';
        frame.srcdoc = '<button>play</button>';
        frame.onload = () => { frame.contentDocument.querySelector('button').focus(); resolve(); };
        document.querySelector('#view-preview .video-wrap').appendChild(frame);
    })""")
    page.wait_for_function("() => document.activeElement.tagName === 'IFRAME'")


def keys_away_ringed(page):
    # The ring is painted again a settling moment after the window's blur:
    # Firefox blurs the window before the frame is the active element. A test
    # with the page clock paused never gets that repaint, so only a test that
    # needs the ring waits for it.
    page.wait_for_selector("#fs-capture-dot[data-keys-away]", state="attached")


# The touch-fullscreen tests have failed rarely, and only in WebKit on CI. A
# failure names the page's state at that moment, so the next one says why
# instead of being retried away.
TOUCH_FS_EVENT_LOG = """window.__touchFsEvents = [];
['pointerdown', 'pointerup', 'click', 'touchstart', 'touchend'].forEach((type) =>
  window.addEventListener(type, (e) => {
    const view = document.getElementById('view-preview');
    window.__touchFsEvents.push([type, e.pointerType || '', e.target.id || String(e.target.className),
      Math.round(performance.now()), view && view.dataset.touchFs].join(':'));
  }, true));"""


def touch_fs_snapshot(page):
    return page.evaluate("""() => {
      const view = document.getElementById('view-preview');
      const grip = document.getElementById('fs-subs-resize');
      const exit = document.getElementById('fs-exit');
      const gripBefore = getComputedStyle(grip, '::before');
      return JSON.stringify({
        touchFs: view.dataset.touchFs, viewClass: view.className, layout: view.dataset.fsLayout || null,
        gripOpacity: gripBefore.opacity, gripTransition: gripBefore.transition, gripClass: grip.className,
        gripHover: grip.matches(':hover'), gripFocusVisible: grip.matches(':focus-visible'),
        exitOpacity: getComputedStyle(exit).opacity, exitHover: exit.matches(':hover'),
        animations: document.getAnimations().map((a) => [a.constructor.name, a.transitionProperty || a.animationName,
          a.playState, a.currentTime, a.effect && a.effect.pseudoElement].join(':')),
        visibility: document.visibilityState, hasFocus: document.hasFocus(), now: Math.round(performance.now()),
        events: window.__touchFsEvents || [],
      });
    }""")


def drawn_at(page, sec):
    """renderOverlayAt writes the subtitle and then records the whole second it
    drew; clearing that record first makes a second already drawn wait too. Not
    a fixed sleep: the overlay loop starts only once the player is ready, and a
    loaded runner can hold that past any margin."""
    page.evaluate("(s) => { previewState.lastSec = null; window._vimeoPlayer._setTime(s); }", sec)
    page.wait_for_function("(s) => previewState.lastSec === Math.floor(s)", arg=sec)


def overlay_at(page, sec):
    drawn_at(page, sec)
    return page.evaluate("document.getElementById('subtitle-overlay').textContent")


def subtitles_loaded(page):
    """The SRT is fetched after the player is built: #mock-player can be on
    screen before any cue is."""
    page.wait_for_function("() => window.previewState && previewState.subtitles && previewState.subtitles.length > 0")


def player_settled(page):
    """ready() brings the video's shape and length later, and either can move
    what a test set up before them."""
    page.wait_for_function(
        "() => previewState._duration !== undefined"
        " && document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') !== ''"
    )


def drawn_lines(page):
    """The cue as it stands on screen: its word boxes, read line by line."""
    return page.evaluate("""() => {
        const lines = [];
        let above = null;
        for (const word of document.querySelectorAll('#subtitle-overlay .fs-word')) {
            const box = word.getBoundingClientRect();
            const row = Math.min(box.height, above ? above.height : Infinity);
            if (!above || box.top - above.top > row / 2) { lines.push(word.textContent); above = box; }
            else lines[lines.length - 1] += ' ' + word.textContent;
        }
        return lines;
    }""")


def set_breaks(page):
    """How many breaks BalanceLines set in the cue on screen: none where the browser's own wrap stands."""
    return page.evaluate("document.querySelectorAll('#subtitle-overlay .fs-break').length")


def widest_line_past_its_box(page):
    """How far the cue's widest line runs past the text box it stands in, in px: negative while it is inside."""
    return page.evaluate("""() => {
        const ov = document.getElementById('subtitle-overlay');
        const cs = getComputedStyle(ov);
        const box = ov.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
            - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
        let widest = 0, top = null, left = 0;
        for (const word of ov.querySelectorAll('.fs-word')) {
            const r = word.getBoundingClientRect();
            if (top === null || r.top - top > r.height / 2) { top = r.top; left = r.left; }
            widest = Math.max(widest, r.right - left);
        }
        return widest - box;
    }""")


def set_subtitle_scale(page, scale):
    page.evaluate(
        """(scale) => {
            document.getElementById('view-preview').setAttribute('data-subs-tuned', '1');
            document.documentElement.style.setProperty('--preview-subs-scale', String(scale));
        }""",
        scale,
    )


def set_block_scale(page, scale):
    """The size of the block under the video, as its handle leaves it: stored,
    and applied by the app's own pass over the store. That pass comes again
    400 ms into a page and after every resize, and a size set past the store
    goes with it."""
    page.evaluate(
        """(value) => {
            localStorage.setItem('sy.preview_subs_h.' + previewTalkKey(location.hash), value);
            maybeInstallResize();
        }""",
        str(round(120 * scale)),
    )


def set_below_scale(page, scale):
    """The size of the band below the video, as the handle along its top edge writes it."""
    page.evaluate("(scale) => document.documentElement.style.setProperty('--fs-below-scale', String(scale))", scale)


def cue_in_its_face(page):
    """The cue's face can land after the cue: the render loop's next pass then
    sets its lines anew, before it writes the second it drew."""
    page.evaluate("""async () => {
        await document.fonts.load('16px "SY Subtitle Serif"', 'Перший субтитр');
        previewState.lastSec = null;
    }""")
    page.wait_for_function("() => previewState.lastSec !== null")


def review_loaded(page):
    """switchReviewMode and switchSrtLang show the status line while they fetch
    and hide it once the grid is drawn from what came back."""
    page.wait_for_function("() => document.getElementById('review-status').style.display === 'none'")


def spa_confirm_accept(page):
    """Accept the SPA custom confirm dialog (clicks primary/danger button).

    Returns the title+body text for assertions about what was shown.
    Replaces native confirm() handling via page.once("dialog", ...).
    """
    page.wait_for_selector(".sy-modal")
    title = page.locator(".sy-modal-title").text_content() or ""
    body_loc = page.locator(".sy-modal-body")
    body = body_loc.text_content() if body_loc.count() else ""
    page.locator(".sy-modal-btn.primary, .sy-modal-btn.danger").first.click()
    page.wait_for_selector(".sy-modal", state="detached")
    return f"{title}\n{body}".strip()


def spa_confirm_dismiss(page):
    """Cancel the SPA custom confirm dialog (clicks the non-primary button)."""
    page.wait_for_selector(".sy-modal")
    page.locator(".sy-modal-btn:not(.primary):not(.danger)").first.click()
    page.wait_for_selector(".sy-modal", state="detached")


@pytest.mark.mobile
class TestIndexView:
    def test_loads_talks(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        items = page.locator(".talk-item").count()
        assert items >= 1

    def test_shows_talk_title(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        text = page.locator(".talk-item").first.text_content()
        assert "Test Talk" in text

    def test_shows_review_link(self, server, page):
        """Talk with both EN and UK transcripts should have review link."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        review_links = page.locator("a[href*='review']").count()
        assert review_links >= 1

    def test_shows_video_preview_link(self, server, page):
        """Video with uk.srt should have preview link."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        preview_links = page.locator("a[href*='preview']").count()
        assert preview_links >= 1

    def test_single_preview_link_for_multi_video(self, server, page):
        """Multi-video talks get a single consolidated preview link — users switch
        videos from within the preview page via the video selector."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        links = page.locator(".talk-item").first.locator("a.preview-link").count()
        assert links == 1

    def test_talk_without_uk_no_review(self, server, page):
        """Talk without UK transcript should NOT have review link."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        html = page.content()
        # 2002-01-01_No-Uk should not have review link
        assert "2002-01-01_No-Uk/review" not in html


class TestPreviewView:
    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        subtitles_loaded(page)

    @pytest.mark.mobile
    def test_loads(self, server, page):
        self._goto_preview(server, page)
        assert "Preview" in page.title()

    @pytest.mark.mobile
    def test_has_back_link(self, server, page):
        self._goto_preview(server, page)
        assert page.locator("a[href='#/']").count() >= 1

    @pytest.mark.mobile
    def test_subtitle_sync(self, server, page):
        self._goto_preview(server, page)
        text = overlay_at(page, 2)
        assert text == "Перший субтитр"

    def test_overlay_tracks_playhead_into_gap_without_timeupdate(self, server, page):
        # The deliberate gap between subtitles (here 5.0s..6.0s) must show as a
        # blank overlay. The overlay is driven by polling the player position
        # (getCurrentTime) every animation frame, NOT by the ~4x/sec timeupdate
        # event — so a playhead resting in the gap blanks the overlay even though
        # no timeupdate sample landed there. Moving _currentTime WITHOUT firing a
        # timeupdate reproduces exactly that case; the old event-driven overlay
        # would stay stuck on the previous subtitle.
        self._goto_preview(server, page)
        # Precondition: block 1 (1.0s..5.0s) is showing, so a later blank is a
        # real transition, not the empty overlay the page starts with.
        page.evaluate("window._vimeoPlayer._setTime(2)")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === 'Перший субтитр'",
        )
        # Move the playhead into the gap without emitting a timeupdate.
        page.evaluate("window._vimeoPlayer._currentTime = 5.5")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === ''",
        )

    def test_overlay_height_held_through_gap(self, server, page):
        # During the brief 80ms gaps the overlay must not collapse its height —
        # a multi-line subtitle dropping to an empty (1-line) box and back is a
        # jarring vertical bounce. The overlay holds the prior subtitle's height
        # while blank, so the background stays put through the pause.
        self._goto_preview(server, page)
        # Force the (short) subtitle text to wrap to several lines so a collapse
        # to an empty 1-line box would be unmistakable.
        page.evaluate("document.getElementById('subtitle-overlay').style.maxWidth = '70px'")
        page.evaluate("window._vimeoPlayer._setTime(2)")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === 'Перший субтитр'",
        )
        page.wait_for_timeout(300)  # let the height settle
        h_text = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        # Into the gap (no timeupdate) — overlay blanks but must keep its height.
        page.evaluate("window._vimeoPlayer._currentTime = 5.5")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === ''",
        )
        page.wait_for_timeout(300)  # past any height transition
        h_gap = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        assert h_text > 90, f"expected a multi-line subtitle, got {h_text}px"
        assert h_gap >= h_text - 5, f"overlay collapsed in gap: {h_text} -> {h_gap}"

    @pytest.mark.mobile
    def test_a_turned_phone_leaves_the_fullscreen_band_as_tall_as_its_cue(self, server, page):
        # The fullscreen font and paddings are fractions of the displayed video,
        # so a turned phone sizes the text anew under a subtitle that is still
        # showing. A band left at the height it had for the old box covers most
        # of an upright phone's video.
        page.set_viewport_size({"width": 1280, "height": 720})
        self._goto_preview(server, page)
        player_settled(page)
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        assert overlay_at(page, 2) == "Перший субтитр"
        page.set_viewport_size({"width": 390, "height": 844})
        drawn, own = page.evaluate(self._DRAWN_AND_OWN_HEIGHT)
        assert drawn == own
        overlay_at(page, 2)
        assert self._backdrop(page)["backdrop"] == own

    # The block's height on screen, and the one it takes with nothing held.
    _DRAWN_AND_OWN_HEIGHT = """() => {
        const ov = document.getElementById('subtitle-overlay');
        const drawn = ov.offsetHeight;
        ov.style.removeProperty('height');
        return [drawn, ov.offsetHeight];
    }"""

    LONE_LAST_WORD = "ваш розум сам є творінням цих елементів, розумієте."
    EVEN = ["ваш розум сам є творінням", "цих елементів, розумієте."]

    def _fullscreen_cue(self, server, page, text, layout=None):
        page.set_viewport_size({"width": 1920, "height": 1080})
        self._goto_preview(server, page)
        player_settled(page)
        page.evaluate(
            """async ({text, layout}) => {
                const vp = document.getElementById('view-preview');
                vp.classList.add('fs-mode');
                if (layout) vp.setAttribute('data-fs-layout', layout);
                vp.style.setProperty('--preview-aspect', '16 / 9');
                previewState.subtitles[0].text = text;
                await document.fonts.load('16px "SY Subtitle Serif"', text);
            }""",
            {"text": text, "layout": layout},
        )
        drawn_at(page, 2)

    def test_overlay_fullscreen_sets_a_cues_lines_even(self, server, page):
        # The browser fills a line before it starts the next, which leaves the
        # last word of this cue alone on the second. The lines stay two and the
        # break moves (BalanceLines, js/balance_lines.js) — where the burned
        # video's moves too, since the burn runs the same file.
        self._fullscreen_cue(server, page, self.LONE_LAST_WORD)
        assert drawn_lines(page) == self.EVEN
        assert page.evaluate("document.getElementById('subtitle-overlay').textContent") == self.LONE_LAST_WORD
        drawn, own = page.evaluate(self._DRAWN_AND_OWN_HEIGHT)
        assert drawn == own

    def _hold_easings(self, page):
        """The app's own easing of the backdrop, all but stopped: a runner can
        take longer over a frame than it lasts."""
        page.evaluate("""() => {
            const hold = (rule) => {
                [...(rule.cssRules || [])].forEach(hold);
                if (/#subtitle-overlay.*::before/.test(rule.selectorText) && rule.style.transitionDuration) {
                    rule.style.transitionDuration = '9999s';
                }
            };
            [...document.styleSheets].forEach(hold);
        }""")

    def _end_easings(self, page):
        page.evaluate(
            "document.getElementById('subtitle-overlay').getAnimations({ subtree: true }).forEach((e) => e.finish())"
        )

    def _backdrop(self, page):
        # A frame later: its height comes from an observer, which hears of the
        # block's at the end of one.
        return page.evaluate("""async () => {
            await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
            const ov = document.getElementById('subtitle-overlay');
            const word = ov.querySelector('.fs-word');
            return {
                easings: ov.getAnimations({ subtree: true }).length,
                backdrop: Math.round(parseFloat(getComputedStyle(ov, '::before').height)),
                block: ov.offsetHeight,
                words: word && word.getBoundingClientRect().top,
            };
        }""")

    _BOTH_CLOCKS = pytest.mark.parametrize("late", [False, True], ids=["prompt clock", "late clock"])

    @_BOTH_CLOCKS
    @pytest.mark.parametrize(
        "texts",
        [("Перший субтитр", LONE_LAST_WORD), (LONE_LAST_WORD, "Другий субтитр")],
        ids=["to a taller cue", "to a lower cue"],
    )
    def test_from_cue_to_cue_the_fullscreen_backdrop_eases_and_the_words_stand(self, server, page, texts, late):
        self._fullscreen_cue(server, page, texts[0])
        page.evaluate("(late) => { window.__mockClockLate = late; }", late)
        self._hold_easings(page)
        self._end_easings(page)
        before = self._backdrop(page)
        page.evaluate("(text) => { previewState.subtitles[1].text = text; }", texts[1])
        drawn_at(page, 5.5)
        assert self._backdrop(page) == {**before, "words": None}, "the pause between them holds the first one's height"
        drawn_at(page, 7)
        start = self._backdrop(page)
        self._end_easings(page)
        end = self._backdrop(page)
        assert before["block"] != end["block"], "the two cues must differ in height, or this proves nothing"
        assert start == {"easings": 1, "backdrop": before["block"], "block": end["block"], "words": end["words"]}
        assert end["backdrop"] == end["block"]

    def test_a_backdrop_on_its_way_down_is_drawn_above_the_lower_cue_and_behind_its_words(self, server, page):
        self._fullscreen_cue(server, page, self.LONE_LAST_WORD)
        page.add_style_tag(
            content="#view-preview .video-wrap, #view-preview .video-wrap * { background: #fff !important; }"
        )
        self._hold_easings(page)
        self._end_easings(page)
        drawn_at(page, 7)
        above, word = page.evaluate("""() => {
            const block = document.getElementById('subtitle-overlay').getBoundingClientRect();
            const word = document.querySelector('#subtitle-overlay .fs-word').getBoundingClientRect();
            return [
                { x: block.x + block.width / 2, y: block.y - 20, width: 100, height: 10 },
                { x: word.x, y: word.y, width: word.width, height: word.height },
            ];
        }""")

        def shades(clip):
            return Image.open(io.BytesIO(page.screenshot(clip=clip))).convert("L").getextrema()

        assert shades(above)[1] < 250, "the backdrop is cut at the block"
        assert shades(word)[1] > 250, "the backdrop is drawn over the words"
        self._end_easings(page)
        assert shades(above) == (255, 255)

    def test_the_fullscreen_backdrop_does_not_ease_for_those_who_asked_for_less_motion(self, server, page):
        page.emulate_media(reduced_motion="reduce")
        self._fullscreen_cue(server, page, "Перший субтитр")
        self._hold_easings(page)
        before = self._backdrop(page)
        page.evaluate("(text) => { previewState.subtitles[1].text = text; }", self.LONE_LAST_WORD)
        drawn_at(page, 7)
        got = self._backdrop(page)
        assert before["block"] != got["block"], "the two cues must differ in height, or this proves nothing"
        assert (got["easings"], got["backdrop"]) == (0, got["block"])

    # YouTube's clock answers before the frame is laid out, Vimeo's after it.
    def _to_the_second_cue(self, page, late):
        """Past a change of cue, which the backdrop would ease to, so that a
        rule left over from it would tell on what comes next."""
        page.evaluate("(late) => { window.__mockClockLate = late; }", late)
        page.evaluate("(text) => { previewState.subtitles[1].text = text; }", self.LONE_LAST_WORD)
        self._hold_easings(page)
        drawn_at(page, 7)
        self._end_easings(page)

    @_BOTH_CLOCKS
    @pytest.mark.parametrize("sec", [7, 5.5], ids=["on a cue", "between two"])
    def test_the_backdrop_is_the_fullscreen_blocks_own_from_the_first_frame(self, server, page, sec, late):
        # Not the embedded block's, grown out of over the first fifth of a second.
        self._embedded_cue(server, page, "Перший субтитр", 1920)
        self._to_the_second_cue(page, late)
        drawn_at(page, sec)
        embedded = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        drawn_at(page, sec)
        got = self._backdrop(page)
        assert got["block"] != embedded, "the two blocks must differ in height, or this proves nothing"
        assert (got["easings"], got["backdrop"]) == (0, got["block"])

    @_BOTH_CLOCKS
    def test_the_fullscreen_backdrop_stays_with_the_words_as_the_window_is_resized(self, server, page, late):
        self._fullscreen_cue(server, page, "Перший субтитр")
        self._to_the_second_cue(page, late)
        before = self._backdrop(page)
        page.set_viewport_size({"width": 1280, "height": 720})
        drawn_at(page, 7)
        got = self._backdrop(page)
        assert got["block"] < before["block"]
        assert (got["easings"], got["backdrop"]) == (0, got["block"])

    def test_every_line_of_a_set_cue_is_centred_by_its_words(self, server, page):
        # Firefox counts a space before a break into the line; in this cue it
        # does, in a cue of two lines often not.
        cue = "Це перше попередження, яке Я хочу вам дати, бо тепер ми вирушаємо вглиб Махараштри."
        self._fullscreen_cue(server, page, cue)
        assert page.evaluate("document.querySelectorAll('#subtitle-overlay .fs-break').length") == 2
        off = page.evaluate("""() => {
            const block = document.getElementById('subtitle-overlay').getBoundingClientRect();
            const rows = new Map();
            for (const word of document.querySelectorAll('#subtitle-overlay .fs-word')) {
                const box = word.getBoundingClientRect();
                const row = rows.get(box.top) || [box.left, box.right];
                rows.set(box.top, [Math.min(row[0], box.left), Math.max(row[1], box.right)]);
            }
            return [...rows.values()].map(([left, right]) => (left + right - block.left - block.right) / 2);
        }""")
        assert len(off) == 3 and max(abs(px) for px in off) < 1, off

    def test_the_band_below_the_video_sets_a_cues_lines_even_too(self, server, page):
        self._fullscreen_cue(server, page, self.LONE_LAST_WORD, layout="below")
        assert drawn_lines(page) == self.EVEN
        band = page.evaluate("""() => {
            const ov = document.getElementById('subtitle-overlay');
            return {scrolls: ov.scrollHeight > ov.clientHeight + 1, inline: ov.style.getPropertyValue('height')};
        }""")
        assert band == {"scrolls": False, "inline": ""}

    def test_overlay_fullscreen_sets_the_lines_anew_when_the_text_box_changes(self, server, page):
        # A break set for one width is wrong for another: at 0.6 of the size
        # the cue fits one line, and back at full size it is two again.
        self._fullscreen_cue(server, page, self.LONE_LAST_WORD)
        set_subtitle_scale(page, 0.6)
        drawn_at(page, 2)
        assert drawn_lines(page) == [self.LONE_LAST_WORD]
        set_subtitle_scale(page, 1)
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN

    def test_the_band_below_the_video_sets_the_lines_anew_when_its_letters_are_sized(self, server, page):
        # The band has a size of its own, which is no part of the overlay
        # layout's box. Smaller, the cue fits one line; back at full size it is
        # two again, and even; larger, the two still stand inside the band.
        self._fullscreen_cue(server, page, self.LONE_LAST_WORD, layout="below")
        set_below_scale(page, 0.6)
        drawn_at(page, 2)
        assert drawn_lines(page) == [self.LONE_LAST_WORD]
        set_below_scale(page, 1)
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN
        set_below_scale(page, 1.6)
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN
        assert widest_line_past_its_box(page) <= 0.5

    def test_the_frame_preview_sets_the_lines_anew_for_each_frame(self, server, page):
        # A frame gives the band another shape with the window as it was: this
        # cue fits one line of the wide frame, takes three of the upright one,
        # and two of this screen's own.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 1280)
        page.evaluate("SPA.openFramePreview()")
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN
        for frame, lines in (
            ("20:9", [self.LONE_LAST_WORD]),
            ("9:16", ["ваш розум сам є", "творінням цих", "елементів, розумієте."]),
            ("screen", self.EVEN),
        ):
            page.locator(f'#fs-frame-chips .fs-frame-chip[data-frame="{frame}"]').click()
            drawn_at(page, 2)
            assert drawn_lines(page) == lines, frame
            assert widest_line_past_its_box(page) <= 0.5, frame

    def _embedded_cue(self, server, page, text, width):
        page.set_viewport_size({"width": width, "height": 800})
        self._goto_preview(server, page)
        player_settled(page)
        page.evaluate(
            """async (text) => {
                previewState.subtitles[0].text = text;
                await document.fonts.load('16px "SY Subtitle Serif"', text);
            }""",
            text,
        )
        drawn_at(page, 2)

    def test_the_block_under_the_video_sets_a_cues_lines_even(self, server, page):
        # Outside fullscreen too: at this width the browser's own wrap leaves
        # the last word alone on the second line.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 760)
        assert drawn_lines(page) == self.EVEN
        assert page.evaluate("document.getElementById('subtitle-overlay').textContent") == self.LONE_LAST_WORD

    @pytest.mark.mobile
    def test_the_block_under_the_video_sets_the_lines_anew_when_a_phone_is_turned(self, server, page):
        # Narrower than 768px both ways round. A turn across that breakpoint
        # changes more of the block than its width, and would pass without it.
        upright = ["ваш розум сам є", "творінням цих", "елементів, розумієте."]
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 360)
        assert drawn_lines(page) == upright
        page.set_viewport_size({"width": 740, "height": 360})
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN
        page.set_viewport_size({"width": 360, "height": 740})
        drawn_at(page, 2)
        assert drawn_lines(page) == upright

    @pytest.mark.mobile
    def test_a_turned_phone_shows_no_line_past_the_block_before_the_cue_is_drawn_anew(self, server, page):
        # That drawing waits for the player's answer. A line held to the breaks
        # of the longer side would stand past the block until it comes, and
        # nothing clips the block: the page would grow with the line, and
        # Chromium zoom out to show all of it.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 740)
        assert drawn_lines(page) == self.EVEN
        page.evaluate("() => { previewState.player.getCurrentTime = () => new Promise(() => {}); }")
        page.set_viewport_size({"width": 360, "height": 740})
        page.wait_for_function("() => document.getElementById('subtitle-overlay').offsetWidth <= 360")
        assert widest_line_past_its_box(page) <= 0.5
        assert page.evaluate("[document.documentElement.scrollWidth, innerWidth]") == [360, 360]

    def test_a_cue_copied_from_under_the_video_is_one_line_of_text(self, server, page):
        # The breaks are the screen's, and no part of what somebody quotes.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 760)
        assert drawn_lines(page) == self.EVEN
        copied = page.evaluate("""() => {
            getSelection().selectAllChildren(document.getElementById('subtitle-overlay'));
            return getSelection().toString();
        }""")
        # WebKit closes a block inside the selection with a newline.
        assert copied.rstrip("\n") == self.LONE_LAST_WORD

    def test_a_cue_dragged_into_a_letter_keeps_its_spaces_apart(self, server, page):
        # Chromium writes the styles into the copy it gives an editor, and the
        # words around a space of no size read there as one.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 760)
        assert drawn_lines(page) == self.EVEN
        page.evaluate("""() => {
            addEventListener('dragstart', (e) => { window.dragged = e.dataTransfer.getData('text/html'); e.preventDefault(); }, true);
            getSelection().selectAllChildren(document.getElementById('subtitle-overlay'));
        }""")
        word = page.locator("#subtitle-overlay .fs-word").nth(2).bounding_box()
        x, y = word["x"] + word["width"] / 2, word["y"] + word["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        # A press moved at once on a Mac selects anew, and drags nothing.
        page.wait_for_timeout(300)
        page.mouse.move(x + 40, y + 20, steps=8)
        page.wait_for_function("() => window.dragged !== undefined")
        page.mouse.up()
        spaces = page.evaluate("""() => {
            const editor = document.body.appendChild(document.createElement('div'));
            editor.innerHTML = window.dragged;
            // A letter has none of this page's classes.
            editor.querySelectorAll('[class]').forEach((el) => el.removeAttribute('class'));
            const texts = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
            const sizes = [];
            while (texts.nextNode())
                if (/^\\s+$/.test(texts.currentNode.data)) sizes.push(getComputedStyle(texts.currentNode.parentNode).fontSize);
            return { sizes, words: editor.textContent.replace(/\\s/g, '') };
        }""")
        # Not the spaces themselves: WebKit leaves out the one at the end of any
        # line, whether it was set there or wrapped.
        assert spaces["words"] == self.LONE_LAST_WORD.replace(" ", "")
        assert "0px" not in spaces["sizes"]

    def test_a_cue_is_drawn_once_while_nothing_about_it_changes(self, server, page):
        # Every frame reads the block; a frame that also rebuilt it would drop
        # a selection somebody is making and lay the page out sixty times a second.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 760)
        page.evaluate("document.querySelector('#subtitle-overlay .fs-text').dataset.drawn = 'once'")
        drawn_at(page, 3)
        drawn_at(page, 2)
        assert page.evaluate("document.querySelector('#subtitle-overlay .fs-text').dataset.drawn") == "once"

    def test_the_block_under_the_video_sets_the_lines_anew_when_its_own_width_changes(self, server, page):
        # With no window resize: a scrollbar coming or going narrows the block
        # as this does.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 1280)
        assert drawn_lines(page) == [self.LONE_LAST_WORD]
        page.evaluate("document.querySelector('#view-preview .player-container').style.maxWidth = '760px'")
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN

    def test_the_block_under_the_video_sets_the_lines_anew_when_its_letters_are_sized(self, server, page):
        # The handle under the block sizes its letters: at full size the cue
        # takes two lines of this block, smaller it takes one.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 1280)
        set_block_scale(page, 1)
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN
        set_block_scale(page, 0.7)
        drawn_at(page, 2)
        assert drawn_lines(page) == [self.LONE_LAST_WORD]
        set_block_scale(page, 1)
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN

    def test_the_block_under_the_video_keeps_its_height_once_the_lines_are_set(self, server, page):
        # The tuned block's height is counted from the browser's own wrap, and
        # setting the lines even must leave their number as it was.
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 1280)
        page.evaluate("document.getElementById('subtitle-overlay').style.setProperty('min-height', '0', 'important')")
        set_block_scale(page, 1)
        drawn_at(page, 2)
        assert drawn_lines(page) == self.EVEN
        got = page.evaluate("""() => {
            const ov = document.getElementById('subtitle-overlay');
            const even = ov.offsetHeight;
            fillFullscreenSubtitle(ov, ov.textContent);
            return {even, wrapped: ov.offsetHeight};
        }""")
        assert got["even"] == got["wrapped"]

    WIDE_WORD = "Сахаджа-йоґа-Шрі-Матаджі-Нірмала"

    @pytest.mark.mobile
    @pytest.mark.parametrize(
        "lines",
        [
            [WIDE_WORD, "ваш розум сам", "є творінням"],
            ["ваш розум сам", WIDE_WORD, "є творінням", "цих елементів"],
        ],
        ids=["first", "in the middle"],
    )
    def test_the_block_under_the_video_holds_a_word_wider_than_its_line(self, server, page, lines):
        # Outside fullscreen such a word breaks inside itself rather than run
        # past the block, and must go on doing so in a cue whose lines are set.
        self._embedded_cue(server, page, " ".join(lines), 390)
        got = page.evaluate("""() => {
            const ov = document.getElementById('subtitle-overlay');
            const font = parseFloat(getComputedStyle(ov).fontSize);
            const tallest = Math.max(...[...ov.querySelectorAll('.fs-word')].map((w) => w.offsetHeight));
            const box = ov.getBoundingClientRect();
            return {
                wordLines: Math.round(tallest / (font * BURN_GEOMETRY.lineAdvance)),
                spills: [...ov.querySelectorAll('.fs-word')].some((w) => {
                    const r = w.getBoundingClientRect();
                    return r.left < box.left - 0.5 || r.right > box.right + 0.5;
                }),
            };
        }""")
        assert got == {"wordLines": 2, "spills": False}
        assert drawn_lines(page) == lines
        assert set_breaks(page) == len(lines) - 1

    @pytest.mark.mobile
    @pytest.mark.parametrize(
        "text",
        ["Але не лише це: ви також все записуєте.", "Тепер це все, що нам треба зробити;"],
        ids=["past the block's edge", "into its padding"],
    )
    def test_the_block_under_the_video_holds_a_cue_drawn_in_a_fallback_wider_than_the_face(self, server, page, text):
        # The lines are counted in the subtitle face. Before it lands, or for
        # good where its fetch fails, the letters are a fallback's, and
        # Android's serif runs 8% wider.
        page.set_viewport_size({"width": 390, "height": 800})
        self._goto_preview(server, page)
        player_settled(page)
        page.evaluate(
            """async (text) => {
            previewState.subtitles[0].text = text;
            const wide = new FontFace('Wide Fallback', 'url(fonts/SYSubtitleSerif-Regular.ttf)', {sizeAdjust: '108%'});
            document.fonts.add(wide);
            await wide.load();
            await document.fonts.load('16px "SY Subtitle Serif"');
            document.getElementById('view-preview').style.setProperty('--f-subtitle', "'Face That Never Lands', 'Wide Fallback'");
        }""",
            text,
        )
        drawn_at(page, 2)
        assert set_breaks(page) == 0
        assert widest_line_past_its_box(page) <= 0.5
        page.evaluate("document.getElementById('view-preview').style.removeProperty('--f-subtitle')")
        page.evaluate("previewState.lastText = null")
        drawn_at(page, 2)
        assert set_breaks(page) == 1
        assert widest_line_past_its_box(page) <= 0.5

    def test_the_block_under_the_video_sets_the_lines_anew_when_the_subtitle_face_lands(self, server, page):
        # The lines are set by the face's own widths, so a cue drawn before the
        # face landed stands in breaks counted for letters it is not drawn in.
        page.set_viewport_size({"width": 760, "height": 800})
        # The list first: goto waits for the page's `load`, and `load` for a face
        # asked for before it.
        goto_spa(page, server)
        held = []
        page.route("**/fonts/SYSubtitleSerif-Regular.ttf", lambda route: held.append(route))
        self._goto_preview(server, page)
        player_settled(page)
        page.evaluate("(text) => { previewState.subtitles[0].text = text; }", self.LONE_LAST_WORD)
        drawn_at(page, 2)
        assert held, "the preview must have asked for the subtitle face"
        page.evaluate("document.querySelector('#subtitle-overlay .fs-text').dataset.drawn = 'in the fallback'")
        landed = page.evaluate("subtitleFaceLanded")
        for route in held:
            route.continue_()
        page.unroute("**/fonts/SYSubtitleSerif-Regular.ttf")
        page.evaluate("(text) => document.fonts.load('32px \"SY Subtitle Serif\"', text)", self.LONE_LAST_WORD)
        page.wait_for_function("(n) => subtitleFaceLanded > n", arg=landed)
        drawn_at(page, 2)
        assert page.evaluate("document.querySelector('#subtitle-overlay .fs-text').dataset.drawn") is None
        assert drawn_lines(page) == self.EVEN

    def _block_before_the_first_cue(self, server, page):
        page.set_viewport_size({"width": 1280, "height": 800})
        self._goto_preview(server, page)
        player_settled(page)
        drawn_at(page, 0)
        return self._block_height(page)

    @staticmethod
    def _block_height(page):
        return page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")

    def test_a_reset_with_no_cue_showing_gives_the_block_its_own_height_back(self, server, page):
        # The handle lets go of the height the render loop holds between cues.
        # Taking it back a frame later would leave the block as tall as it was
        # dragged until the next cue.
        own = self._block_before_the_first_cue(server, page)
        page.evaluate("""() => {
            const handle = document.getElementById('preview-subs-resize');
            const ptr = (type, clientY) => new PointerEvent(type, { button: 0, clientY, pointerId: 1, bubbles: true });
            handle.dispatchEvent(ptr('pointerdown', 500));
            window.dispatchEvent(ptr('pointermove', 560));
            window.dispatchEvent(ptr('pointerup', 560));
        }""")
        drawn_at(page, 0)
        assert self._block_height(page) > own
        page.locator("#preview-subs-resize").dispatch_event("dblclick")
        drawn_at(page, 0)
        assert self._block_height(page) == own

    def test_the_block_with_no_cue_showing_keeps_its_height_over_a_visit_to_the_index(self, server, page):
        # The render loop runs on while the preview is hidden, where the block
        # measures nothing.
        own = self._block_before_the_first_cue(server, page)
        page.evaluate("location.hash = '#/'")
        page.wait_for_selector(".talk-item")
        drawn_at(page, 0)
        page.evaluate("location.hash = '#/preview/2001-01-01_Test-Talk/Test-Video'")
        page.wait_for_selector("#mock-player", state="visible")
        drawn_at(page, 0)
        assert self._block_height(page) == own

    def test_leaving_fullscreen_between_cues_gives_the_block_its_own_height_back(self, server, page):
        own = self._block_before_the_first_cue(server, page)
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        drawn_at(page, 2)
        drawn_at(page, 5.5)
        assert self._block_height(page) > own, "fullscreen must hold another height, or this proves nothing"
        page.evaluate("document.getElementById('view-preview').classList.remove('fs-mode')")
        drawn_at(page, 5.5)
        assert self._block_height(page) == own

    def test_entering_the_band_below_between_cues_gives_it_the_bands_height(self, server, page):
        self._block_before_the_first_cue(server, page)
        page.evaluate("""() => {
            const view = document.getElementById('view-preview');
            view.setAttribute('data-fs-layout', 'below');
            view.classList.add('fs-mode');
        }""")
        drawn_at(page, 0)
        between = self._block_height(page)
        # Held in px, it would stay when the band changes with the window.
        assert page.evaluate("document.getElementById('subtitle-overlay').style.height") == ""
        drawn_at(page, 2)
        assert between == self._block_height(page)

    FAILED_FETCH = "Error loading subtitles"

    @pytest.mark.parametrize("change", ["a resized window", "fullscreen"])
    def test_the_note_of_a_failed_fetch_stays_in_the_block_over(self, server, page, change):
        self._block_before_the_first_cue(server, page)
        page.route("**/raw.githubusercontent.com/**/final/en.srt**", lambda route: route.fulfill(status=404, body=""))
        assert page.evaluate("loadSubtitleLang('en')") is False
        assert page.evaluate("document.getElementById('subtitle-overlay').textContent") == self.FAILED_FETCH
        if change == "fullscreen":
            page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        else:
            page.set_viewport_size({"width": 900, "height": 800})
        drawn_at(page, 0)
        assert page.evaluate("document.getElementById('subtitle-overlay').textContent") == self.FAILED_FETCH

    def test_the_note_of_a_failed_first_fetch_outlives_the_players_first_frame(self, server, page):
        page.route("**/raw.githubusercontent.com/**/final/uk.srt**", lambda route: route.fulfill(status=404, body=""))
        with page.expect_response("**/final/uk.srt**"):
            goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        player_settled(page)
        drawn_at(page, 0)
        assert page.evaluate("document.getElementById('subtitle-overlay').textContent") == self.FAILED_FETCH

    @pytest.mark.mobile
    def test_the_note_of_a_failed_fetch_stands_inside_the_block_of_a_turned_phone(self, server, page):
        page.set_viewport_size({"width": 740, "height": 360})
        page.route("**/raw.githubusercontent.com/**/final/uk.srt**", lambda route: route.fulfill(status=404, body=""))
        with page.expect_response("**/final/uk.srt**"):
            goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        player_settled(page)
        drawn_at(page, 0)
        note = "A note that is one line of a phone on its side, and of an upright one two or three."
        page.evaluate("(note) => { document.getElementById('subtitle-overlay').firstChild.textContent = note; }", note)
        page.set_viewport_size({"width": 360, "height": 740})
        drawn_at(page, 0)
        past = page.evaluate("""() => {
            const block = document.getElementById('subtitle-overlay');
            const note = document.createRange();
            note.selectNodeContents(block);
            return note.getBoundingClientRect().bottom - block.getBoundingClientRect().bottom;
        }""")
        assert past <= 0

    def test_a_video_with_no_subtitles_yet_has_no_failed_fetch_to_tell_of(self, server, page):
        # It is asked for all the same: the list of files may be an old one.
        tree = {**MOCK_TREE, "tree": [f for f in MOCK_TREE["tree"] if "Test-Video/final/" not in f["path"]]}
        page.unroute("**/api.github.com/**")
        page.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200, content_type="application/json", headers={"ETag": '"etag"'}, body=json.dumps(tree)
            ),
        )
        page.route(
            "**/raw.githubusercontent.com/**/Test-Video/final/uk.srt**", lambda r: r.fulfill(status=404, body="")
        )
        with page.expect_response("**/Test-Video/final/uk.srt**"):
            goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        player_settled(page)
        drawn_at(page, 0)
        assert page.evaluate("document.getElementById('subtitle-overlay').textContent") == ""

    def test_a_link_to_a_video_the_talk_does_not_have_says_the_subtitles_failed(self, server, page):
        page.route("**/raw.githubusercontent.com/**/Renamed-Since/final/**", lambda r: r.fulfill(status=404, body=""))
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Renamed-Since")
        page.wait_for_function(
            "(note) => document.getElementById('subtitle-overlay').textContent === note", arg=self.FAILED_FETCH
        )

    def test_the_note_of_a_failed_switch_stays_until_the_next_cue(self, server, page):
        page.set_viewport_size({"width": 1280, "height": 800})
        self._goto_preview(server, page)
        player_settled(page)
        assert overlay_at(page, 2) == "Перший субтитр"
        page.route("**/raw.githubusercontent.com/**/final/en.srt**", lambda route: route.fulfill(status=404, body=""))
        assert page.evaluate("loadSubtitleLang('en')") is False
        page.set_viewport_size({"width": 900, "height": 800})
        assert overlay_at(page, 3) == self.FAILED_FETCH
        assert overlay_at(page, 7) == "Другий субтитр"

    def test_a_cue_is_shown_as_it_wraps_where_the_module_that_sets_its_lines_is_missing(self, server, page):
        page.route("**/js/balance_lines.js*", lambda route: route.abort())
        self._embedded_cue(server, page, self.LONE_LAST_WORD, 760)
        assert drawn_lines(page) == ["ваш розум сам є творінням цих елементів,", "розумієте."]
        assert page.evaluate("document.getElementById('time-display').textContent") == "00:00:02"

    @pytest.mark.parametrize("window", [(1280, 720), (1000, 900)], ids=["narrows the video", "only heightens it"])
    def test_the_fullscreen_band_follows_the_video_shape_as_it_lands(self, server, page, window):
        # The video's aspect can arrive (or change) with the window untouched:
        # fullscreen entered before player.ready() resolves shows the SRT's
        # cues at the 16:9 fallback, then --preview-aspect lands. The text is
        # sized from that box, so the band must follow it too — in a window
        # taller than the video as well, where the block keeps its width and
        # its letters and only its padding grows.
        page.set_viewport_size({"width": window[0], "height": window[1]})
        self._goto_preview(server, page)
        player_settled(page)
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        assert overlay_at(page, 2) == "Перший субтитр"
        before = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        page.evaluate("document.getElementById('view-preview').style.setProperty('--preview-aspect', '4 / 3')")
        drawn, own = page.evaluate(self._DRAWN_AND_OWN_HEIGHT)
        assert drawn == own != before
        # The backdrop and the size handle ride on this one.
        page.wait_for_function(
            "(h) => document.querySelector('.player-container').style.getPropertyValue('--fs-band-h') === h + 'px'",
            arg=own,
        )

    def test_overlay_fullscreen_sets_the_lines_anew_when_the_subtitle_face_lands(self, server, page):
        # The subtitle face is a web font. A cue drawn while the fallback was
        # in its place (a cold cache, entering fullscreen early) stands in a
        # break set for the fallback's letters, which nothing but another
        # drawing takes away.
        page.set_viewport_size({"width": 1280, "height": 720})
        self._goto_preview(server, page)
        player_settled(page)
        # A fallback half again as wide as the face, from the same file: two
        # lines where the face fits one, on any platform.
        page.evaluate(
            """async (text) => {
                const wide = new FontFace('Wide Fallback', 'url(fonts/SYSubtitleSerif-Regular.ttf)', {sizeAdjust: '150%'});
                document.fonts.add(wide);
                await wide.load();
                previewState.subtitles[0].text = text;
                const vp = document.getElementById('view-preview');
                vp.classList.add('fs-mode');
                vp.style.setProperty('--preview-aspect', '16 / 9');
                vp.style.setProperty('--f-subtitle', "'Late Subtitle Face', 'Wide Fallback'");
                const ov = document.getElementById('subtitle-overlay');
                ov.style.width = '920px';
                ov.style.padding = '0';
            }""",
            self.LONE_LAST_WORD,
        )
        set_subtitle_scale(page, 0.6)
        drawn_at(page, 2)
        assert (set_breaks(page), drawn_lines(page)) == (1, self.EVEN)
        page.evaluate("""async () => {
            const face = new FontFace('Late Subtitle Face', 'url(fonts/SYSubtitleSerif-Regular.ttf)');
            document.fonts.add(face);
            await face.load();
        }""")
        drawn_at(page, 2)
        assert drawn_lines(page) == [self.LONE_LAST_WORD]
        got = self._backdrop(page)
        assert got["backdrop"] == got["block"]

    def test_overlay_embedded_does_not_pin_height(self, server, page):
        # Embedded keeps the default sizing (const + auto-expand, or the user's
        # resized height): no explicit height pinned for a shown subtitle.
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer._setTime(2)")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === 'Перший субтитр'",
        )
        h = page.evaluate("document.getElementById('subtitle-overlay').style.getPropertyValue('height')")
        assert h == "", f"embedded should not pin a height, got {h!r}"

    # NOTE: the fullscreen tests below simulate fs via the `.fs-mode` class —
    # they cover the CSS/JS behaviour, NOT the native requestFullscreen path.

    def test_overlay_height_held_through_gap_fullscreen(self, server, page):
        # The reported bug was the fullscreen gradient band collapsing on gaps.
        # The hold uses inline `height:!important` specifically because fs sets
        # `height: auto !important` and forces min-height to 0 — a "cleaner"
        # min-height refactor would pass the embedded hold test but silently
        # re-break fullscreen. This is the guard for that.
        self._goto_preview(server, page)
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        page.evaluate("document.getElementById('subtitle-overlay').style.maxWidth = '70px'")
        page.evaluate("window._vimeoPlayer._setTime(2)")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === 'Перший субтитр'",
        )
        cue_in_its_face(page)
        h_text = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        page.evaluate("window._vimeoPlayer._currentTime = 5.5")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === ''",
        )
        h_gap = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        assert h_text > 90, f"expected a multi-line subtitle, got {h_text}px"
        assert h_gap >= h_text - 5, f"fullscreen overlay collapsed in gap: {h_text} -> {h_gap}"

    @pytest.mark.mobile
    def test_overlay_follows_scrub_while_paused(self, server, page):
        # Polling getCurrentTime each frame means a scrub updates the overlay with
        # no play/seeked event — a behaviour gained by dropping the event handlers.
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer._setTime(2)")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent === 'Перший субтитр'",
        )
        # Scrub into block 2 (6..10s) by setting the raw field — no event fired.
        page.evaluate("window._vimeoPlayer._currentTime = 7")
        page.wait_for_function(
            "() => document.getElementById('subtitle-overlay').textContent !== 'Перший субтитр'"
            " && document.getElementById('subtitle-overlay').textContent !== ''",
        )

    def test_marker_add(self, server, page):
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        count = page.locator("#marker-count").text_content()
        assert count == "1"

    def test_vimeo_embed_handles_missing_url(self, server, page):
        # showPreview calls vimeoEmbed(video.vimeo_url) for a link-less video
        # reached by deep link; a falsy URL must return '' rather than throwing
        # on undefined.match() and aborting the whole preview render.
        self._goto_preview(server, page)
        res = page.evaluate(
            "() => { try { return {ok: true, v: vimeoEmbed(undefined)}; }"
            " catch (e) { return {ok: false, err: String(e)}; } }"
        )
        assert res["ok"], f"vimeoEmbed threw on undefined: {res.get('err')}"
        assert res["v"] == ""
        assert page.evaluate("vimeoEmbed(null)") == ""
        assert page.evaluate("vimeoEmbed('not a url')") == ""


@pytest.mark.mobile
class TestReviewView:
    def _goto_review(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)

    def test_loads(self, server, page):
        self._goto_review(server, page)
        assert "Review" in page.title()

    def test_shows_paragraphs(self, server, page):
        self._goto_review(server, page)
        en = page.locator(".cell.en").count()
        uk = page.locator(".cell.uk").count()
        assert en == 2
        assert uk == 2

    def test_en_content(self, server, page):
        self._goto_review(server, page)
        text = page.locator(".cell.en").first.text_content()
        assert "First paragraph" in text

    def test_uk_editable(self, server, page):
        self._goto_review(server, page)
        attr = page.locator(".cell.uk .cell-text").first.get_attribute("contenteditable")
        assert attr == "true"

    def test_has_back_link(self, server, page):
        self._goto_review(server, page)
        assert page.locator("a[href='#/']").count() >= 1


class TestDirectNavigation:
    """Tests for navigating directly to preview/review URLs (without index first)."""

    def test_direct_preview_loads_manifest(self, server, page):
        """Navigating directly to preview URL should load manifest automatically."""
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        # Manifest should have been loaded
        cache = page.evaluate("localStorage.getItem('sy_tree_cache__main')")
        assert cache is not None

    def test_direct_preview_shows_title(self, server, page):
        """Direct preview navigation should show talk title from manifest."""
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        title = page.locator("#p-title").text_content()
        assert "Test Talk" in title

    def test_direct_preview_subtitle_sync(self, server, page):
        """Subtitles should work when navigating directly to preview URL."""
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        subtitles_loaded(page)
        text = overlay_at(page, 2)
        assert text == "Перший субтитр"

    def test_direct_review_loads_manifest(self, server, page):
        """Navigating directly to review URL should load manifest automatically."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)
        cache = page.evaluate("localStorage.getItem('sy_tree_cache__main')")
        assert cache is not None

    def test_direct_review_shows_title(self, server, page):
        """Direct review navigation should show talk title."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)
        title = page.locator("#r-title").text_content()
        assert "Test Talk" in title

    def test_direct_review_shows_content(self, server, page):
        """Direct review navigation should display transcript paragraphs."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)
        en = page.locator(".cell.en").count()
        uk = page.locator(".cell.uk").count()
        assert en == 2
        assert uk == 2


@pytest.mark.parametrize("page", PROVIDERS, indirect=True)
@pytest.mark.mobile
class TestPreviewSubtitles:
    """Detailed subtitle behavior tests, on either player."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        subtitles_loaded(page)

    def test_subtitle_appears_at_correct_time(self, server, page):
        """Subtitle should appear when time is within its range."""
        self._goto_preview(server, page)
        text = overlay_at(page, 1.5)
        assert text == "Перший субтитр"

    def test_subtitle_disappears_between_blocks(self, server, page):
        """No subtitle when time is between blocks (5.0-6.0 gap)."""
        self._goto_preview(server, page)
        text = overlay_at(page, 5.5)
        assert text == ""

    def test_second_subtitle_block(self, server, page):
        """Second subtitle block should display correctly."""
        self._goto_preview(server, page)
        text = overlay_at(page, 7)
        assert text == "Другий субтитр"

    def test_no_subtitle_before_first_block(self, server, page):
        """No subtitle before the first block starts."""
        self._goto_preview(server, page)
        text = overlay_at(page, 0.5)
        assert text == ""

    def test_no_subtitle_after_last_block(self, server, page):
        """No subtitle after all blocks end."""
        self._goto_preview(server, page)
        text = overlay_at(page, 15)
        assert text == ""

    def test_time_display_updates(self, server, page):
        """Time display should update on timeupdate event."""
        self._goto_preview(server, page)
        drawn_at(page, 65)
        text = page.evaluate("document.getElementById('time-display').textContent")
        assert text == "00:01:05"


class TestMarkers:
    """Marker functionality tests."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        subtitles_loaded(page)
        # Edit is the default mode now; these tests exercise markers, so opt in.
        page.click('.preview-mode-toggle [data-mode="marker"]')
        page.wait_for_timeout(100)

    def test_marker_persists_in_localStorage(self, server, page):
        """Markers should be saved to localStorage."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        markers = page.evaluate(
            "JSON.parse(localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video') || '{}').markers || null"
        )
        assert markers is not None
        assert len(markers) == 1
        assert markers[0]["text"] == "Перший субтитр"
        # Time comes from the polled position (previewState.currentTime), so it
        # must match where we set the player, not stay at 0.
        assert abs(markers[0]["time"] - 2) < 0.5, f"marker time off: {markers[0]['time']}"

    def test_marker_count_increments(self, server, page):
        """Adding multiple markers updates the count."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        page.click("#btn-mark")
        count = page.locator("#marker-count").text_content()
        assert count == "2"

    def test_marker_remove(self, server, page):
        """Removing a marker updates count and list."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        assert page.locator("#marker-count").text_content() == "1"
        page.click(".marker-item .del")
        assert page.locator("#marker-count").text_content() == "0"

    def test_clear_markers_with_confirm(self, server, page):
        """Clear all markers after confirmation."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        page.click("#btn-mark")
        assert page.locator("#marker-count").text_content() == "2"
        page.click("#btn-clear-all")
        spa_confirm_accept(page)
        assert page.locator("#marker-count").text_content() == "0"
        assert page.locator(".marker-item").count() == 0

    def test_clear_markers_cancel_keeps_markers(self, server, page):
        """Cancelling clear confirmation keeps markers."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        assert page.locator("#marker-count").text_content() == "1"
        page.click("#btn-clear-all")
        spa_confirm_dismiss(page)
        assert page.locator("#marker-count").text_content() == "1"
        assert page.locator(".marker-item").count() == 1

    def test_clear_markers_updates_localStorage(self, server, page):
        """Clear all removes markers from localStorage."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        data = page.evaluate(
            "JSON.parse(localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video') || '{}').markers || []"
        )
        assert len(data) == 1
        page.click("#btn-clear-all")
        spa_confirm_accept(page)
        data = page.evaluate(
            "JSON.parse(localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video') || '{}').markers || []"
        )
        assert len(data) == 0

    def test_marker_comment_input(self, server, page):
        """Marker should have a comment input field."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        inputs = page.locator(".marker-item .comment")
        assert inputs.count() == 1

    def test_marker_no_subtitle_text(self, server, page):
        """Marker added when no subtitle shows '(no subtitle)' text."""
        self._goto_preview(server, page)
        drawn_at(page, 0.5)
        page.click("#btn-mark")
        data = page.evaluate(
            "JSON.parse(localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video') || '{}').markers || []"
        )
        assert data[0]["text"] == "(no subtitle)"

    def test_comment_enter_blurs_input(self, server, page):
        """Pressing Enter in comment field should blur input so arrow keys work."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        comment_input = page.locator(".marker-item .comment").first
        comment_input.fill("test comment")
        comment_input.press("Enter")
        page.wait_for_timeout(200)
        focused_tag = page.evaluate("document.activeElement.tagName")
        assert focused_tag != "INPUT"

    def test_arrow_right_seeks_forward(self, server, page):
        """Right arrow key should seek video forward 5 seconds."""
        self._goto_preview(server, page)
        drawn_at(page, 10)
        page.keyboard.press("ArrowRight")
        page.wait_for_timeout(200)
        time = page.evaluate("window._vimeoPlayer._currentTime")
        assert time == 15

    def test_arrow_left_seeks_backward(self, server, page):
        """Left arrow key should seek video backward 5 seconds."""
        self._goto_preview(server, page)
        drawn_at(page, 10)
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(200)
        time = page.evaluate("window._vimeoPlayer._currentTime")
        assert time == 5

    def test_arrow_left_clamps_to_zero(self, server, page):
        """Left arrow at start should not go below 0."""
        self._goto_preview(server, page)
        drawn_at(page, 2)
        page.keyboard.press("ArrowLeft")
        page.wait_for_timeout(200)
        time = page.evaluate("window._vimeoPlayer._currentTime")
        assert time == 0

    def test_space_toggles_play(self, server, page):
        """Space key should toggle play/pause."""
        self._goto_preview(server, page)
        page.wait_for_timeout(200)
        paused = page.evaluate("window._vimeoPlayer._paused")
        assert paused is not False
        page.keyboard.press("Space")
        page.wait_for_function("() => window._vimeoPlayer._paused === false")
        paused = page.evaluate("window._vimeoPlayer._paused")
        assert paused is False

    def test_subtitle_overlay_below_video(self, server, page):
        """Subtitle overlay should be a sibling of video-wrap (below video)."""
        self._goto_preview(server, page)
        parent_class = page.evaluate("""
            document.getElementById('subtitle-overlay').parentElement.className
        """)
        assert "player-container" in parent_class

    def test_subtitle_overlay_same_width_as_video(self, server, page):
        """Subtitle overlay width should match video container width."""
        self._goto_preview(server, page)
        widths = page.evaluate("""() => {
            var container = document.querySelector('.player-container');
            var overlay = document.getElementById('subtitle-overlay');
            return { container: container.offsetWidth, overlay: overlay.offsetWidth };
        }""")
        assert widths["overlay"] == widths["container"]

    def test_subtitle_overlay_always_visible(self, server, page):
        """Subtitle overlay should always be visible (even when empty)."""
        self._goto_preview(server, page)
        display = page.evaluate("""
            getComputedStyle(document.getElementById('subtitle-overlay')).display
        """)
        assert display != "none"


class TestPreviewMarkHotkeys:
    MARKERS_JS = "JSON.parse(localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video') || '{}').markers || []"

    def _goto(self, server, page, mode="marker"):
        _goto_preview_video(page, server)
        page.click(f'.preview-mode-toggle [data-mode="{mode}"]')
        page.wait_for_timeout(50)
        subtitles_loaded(page)
        drawn_at(page, 2)

    def _enter_fs(self, page):
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        page.wait_for_timeout(50)

    # Playwright's keyboard knows only the US layout; a Ukrainian-layout press
    # is dispatched as the event the browser would send for it.
    UK_LAYOUT_CODES = {"ь": "KeyM", "м": "KeyV", "а": "KeyF"}

    def _press(self, page, key):
        if key not in self.UK_LAYOUT_CODES:
            page.keyboard.press(key)
            return
        page.evaluate(
            "([key, code]) => (document.activeElement || document.body).dispatchEvent("
            "new KeyboardEvent('keydown', {key, code, bubbles: true, cancelable: true}))",
            [key, self.UK_LAYOUT_CODES[key]],
        )

    def test_mark_key_does_not_type_itself_into_the_comment(self, server, page):
        self._goto(server, page)
        page.keyboard.press("m")
        page.wait_for_timeout(100)
        assert page.evaluate("document.activeElement.className") == "comment"
        assert page.locator(".marker-item .comment").first.input_value() == ""

    @pytest.mark.parametrize("key", ["ь", "м", "v", "M"])
    def test_mark_key_in_either_layout_takes_a_mark(self, server, page, key):
        self._goto(server, page)
        self._press(page, key)
        page.wait_for_timeout(100)
        assert len(page.evaluate(self.MARKERS_JS)) == 1
        assert page.locator(".marker-item .comment").first.input_value() == ""

    def test_paste_shortcut_takes_no_mark(self, server, page):
        self._goto(server, page)
        page.keyboard.press("ControlOrMeta+v")
        page.wait_for_timeout(100)
        assert page.evaluate(self.MARKERS_JS) == []

    def test_edit_key_in_ukrainian_layout_opens_an_edit_without_typing(self, server, page):
        self._goto(server, page, mode="edit")
        self._press(page, "ь")
        page.wait_for_timeout(100)
        assert page.locator(".edit-item").count() == 1
        assert page.locator(".edit-item .edited").first.inner_text().strip() == "Перший субтитр"

    def test_marker_list_rerender_keeps_focus_and_typed_comment(self, server, page):
        # A sync round trip re-renders the list (setMarkers) while the comment
        # is still being typed.
        self._goto(server, page)
        page.keyboard.press("m")
        page.keyboard.type("abc")
        page.evaluate("renderMarkers()")
        assert page.evaluate("document.activeElement.className") == "comment"
        assert page.locator(".marker-item .comment").first.input_value() == "abc"
        page.keyboard.type("d")
        assert page.locator(".marker-item .comment").first.input_value() == "abcd"

    def test_marker_list_rerender_does_not_flush_the_sync_as_a_blur(self, server, page):
        self._goto(server, page)
        page.keyboard.press("m")
        page.keyboard.type("abc")
        page.evaluate(
            "window.__flushes = 0;"
            "window.markerSync = { flushSoon() { window.__flushes++; }, flush() {}, notifyEdit() {} };"
        )
        page.evaluate("renderMarkers()")
        flushes = page.evaluate("window.__flushes")
        page.evaluate("window.markerSync = null")
        assert flushes == 0

    def test_marker_list_rerender_refocuses_the_same_of_two_simultaneous_marks(self, server, page):
        self._goto(server, page)
        page.click("#btn-mark")
        page.click("#btn-mark")
        page.locator(".marker-item .comment").nth(1).click()
        page.keyboard.type("two")
        page.evaluate("renderMarkers()")
        page.keyboard.type("!")
        values = [c.input_value() for c in page.locator(".marker-item .comment").all()]
        assert values == ["", "two!"]

    def test_fullscreen_mark_records_without_pausing_or_focusing(self, server, page):
        self._goto(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        self._enter_fs(page)
        page.keyboard.press("m")
        page.wait_for_timeout(100)
        assert len(page.evaluate(self.MARKERS_JS)) == 1
        assert page.evaluate("window._vimeoPlayer._paused") is False
        assert page.evaluate("document.activeElement.tagName") != "INPUT"

    def test_fullscreen_edit_records_without_pausing_or_focusing(self, server, page):
        self._goto(server, page, mode="edit")
        page.evaluate("window._vimeoPlayer.play()")
        self._enter_fs(page)
        page.keyboard.press("m")
        page.wait_for_timeout(100)
        assert page.locator(".edit-item").count() == 1
        assert page.evaluate("window._vimeoPlayer._paused") is False
        assert page.evaluate("document.activeElement.isContentEditable") is False

    def test_fullscreen_capture_flashes_the_faint_dot(self, server, page):
        self._goto(server, page)
        self._enter_fs(page)
        dot = page.locator("#fs-capture-dot")
        assert dot.get_attribute("data-flash") is None
        page.keyboard.press("m")
        assert dot.get_attribute("data-flash") is not None
        assert dot.is_visible()
        opacity = float(page.evaluate("getComputedStyle(document.getElementById('fs-capture-dot')).opacity"))
        assert opacity <= 0.6

    @pytest.mark.parametrize("key", ["f", "а"])
    def test_fullscreen_key_in_either_layout_toggles_fullscreen(self, server, page, key):
        self._goto(server, page)
        self._press(page, key)
        page.wait_for_timeout(100)
        assert page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")

    def test_capture_dot_rings_while_the_keys_are_the_players(self, server, page):
        self._goto(server, page)
        self._enter_fs(page)
        dot = page.locator("#fs-capture-dot")
        assert dot.get_attribute("data-keys-away") is None
        focus_player_frame(page)
        keys_away_ringed(page)
        assert dot.is_visible()
        # Not by blurring the frame: WebKit leaves focus inside a frame whose
        # element is blurred.
        page.evaluate("window.focus()")
        page.wait_for_function("() => !document.getElementById('fs-capture-dot').hasAttribute('data-keys-away')")
        assert dot.get_attribute("data-keys-away") is None

    def test_capture_dot_ring_leaves_with_fullscreen(self, server, page):
        self._goto(server, page)
        self._enter_fs(page)
        focus_player_frame(page)
        page.evaluate("document.getElementById('view-preview').classList.remove('fs-mode')")
        page.wait_for_timeout(100)
        assert page.locator("#fs-capture-dot").get_attribute("data-keys-away") is None

    def test_capture_dot_stays_hidden_outside_fullscreen(self, server, page):
        self._goto(server, page)
        page.keyboard.press("m")
        assert page.locator("#fs-capture-dot").is_hidden()


class TestFullscreenMode:
    """Fullscreen preview mode tests.

    Playwright headless doesn't support real Fullscreen API,
    so we test by toggling .fs-mode class directly and verifying
    CSS/DOM behavior, plus check that JS wiring exists.
    """

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        subtitles_loaded(page)

    def _enter_fs(self, page):
        """Simulate entering fullscreen by adding .fs-mode class."""
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        page.wait_for_timeout(100)

    def _exit_fs(self, page):
        """Simulate exiting fullscreen by removing .fs-mode class."""
        page.evaluate("document.getElementById('view-preview').classList.remove('fs-mode')")
        page.wait_for_timeout(100)

    def test_leaving_before_the_browser_finished_entering_stays_left(self, server, page):
        """requestFullscreen settles later than the toggle that asked for it. A
        toggle back in that window must not be undone when the entry lands."""
        self._goto_preview(server, page)
        state = page.evaluate("""async () => {
          const el = document.getElementById('view-preview');
          SPA.toggleFullscreen();
          SPA.toggleFullscreen();
          await new Promise((r) => setTimeout(r, 1500));
          return { cls: el.classList.contains('fs-mode'), native: !!document.fullscreenElement };
        }""")
        assert state == {"cls": False, "native": False}

    def test_fullscreen_button_exists(self, server, page):
        """Preview should have a fullscreen toggle button."""
        self._goto_preview(server, page)
        btn = page.locator("#btn-fullscreen")
        assert btn.count() == 1

    def test_toggle_fullscreen_function_exists(self, server, page):
        """SPA.toggleFullscreen should be a function."""
        self._goto_preview(server, page)
        is_fn = page.evaluate("typeof SPA.toggleFullscreen === 'function'")
        assert is_fn

    @pytest.mark.mobile
    def test_fs_mode_hides_header(self, server, page):
        """In fullscreen, the preview header should be hidden."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        display = page.evaluate("""
            getComputedStyle(document.querySelector('#view-preview .header')).display
        """)
        assert display == "none"

    def test_fs_mode_hides_markers(self, server, page):
        """In fullscreen, markers section should be hidden."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        display = page.evaluate("""
            getComputedStyle(document.querySelector('#view-preview .preview-list')).display
        """)
        assert display == "none"

    def test_fs_mode_hides_mark_button(self, server, page):
        """In fullscreen, marker button should be hidden (not needed)."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        display = page.evaluate("""
            getComputedStyle(document.getElementById('btn-mark')).display
        """)
        assert display == "none"

    @pytest.mark.mobile
    def test_fs_mode_subtitle_overlay_sits_in_the_player(self, server, page):
        """In fullscreen the overlay is positioned in the player container (the
        box the video is letterboxed in), not in the viewport."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        position = page.evaluate("""
            getComputedStyle(document.getElementById('subtitle-overlay')).position
        """)
        assert position == "absolute"

    @pytest.mark.mobile
    def test_fs_mode_overlay_takes_the_shape_of_the_playing_video(self, server, page):
        """The fullscreen band is sized from the displayed video, so the video's
        own aspect must reach the overlay — a 4:3 talk is pillarboxed, and a
        band spanning the whole screen wraps wider than the burn will."""
        page.add_init_script("window.__mockVideoSize = [640, 480];")
        page.set_viewport_size({"width": 1280, "height": 720})
        self._goto_preview(server, page)
        player_settled(page)
        self._enter_fs(page)
        got = page.evaluate("""() => ({
            aspect: getComputedStyle(document.getElementById('view-preview'))
                .getPropertyValue('--preview-aspect').trim(),
            width: document.getElementById('subtitle-overlay').getBoundingClientRect().width,
        })""")
        assert got["aspect"] == "640 / 480"
        assert got["width"] == pytest.approx(720 * 4 / 3, abs=1)

    # --- The size line (#fs-subs-max) against the real render loop ---
    # Each drag runs inside one evaluate, as in
    # test_dragged_block_takes_the_talks_height_at_once_in_a_gap: a boot timer
    # landing between real mouse steps would otherwise move what is measured.

    _DRAG_AND_RELEASE = """() => {
        const vp = document.getElementById('view-preview');
        const handle = document.getElementById('fs-subs-resize');
        const ov = document.getElementById('subtitle-overlay');
        const layer = document.getElementById('fs-subs-max');
        const read = () => ({
          sizing: vp.getAttribute('data-subs-sizing'),
          layer: getComputedStyle(layer).display,
          backdrop: getComputedStyle(ov, '::before').content !== 'none',
        });
        const ptr = (type, clientY) => new PointerEvent(type, { button: 0, clientY, pointerId: 1, bubbles: true });
        handle.dispatchEvent(ptr('pointerdown', 500));
        for (let y = 490; y >= 440; y -= 10) window.dispatchEvent(ptr('pointermove', y));
        const held = read();
        window.dispatchEvent(ptr('pointerup', 440));
        return { held, after: read() };
    }"""

    def _sizing_attr(self, page):
        return page.evaluate("document.getElementById('view-preview').getAttribute('data-subs-sizing')")

    def test_release_while_paused_in_a_gap_leaves_the_ordinary_band(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        player_settled(page)
        drawn_at(page, 2)
        cue_in_its_face(page)
        drawn_at(page, 5.5)
        before = page.evaluate("document.getElementById('subtitle-overlay').offsetHeight")
        r = page.evaluate(self._DRAG_AND_RELEASE)
        assert r["held"] == {"sizing": "1", "layer": "block", "backdrop": False}
        assert r["after"] == {"sizing": None, "layer": "none", "backdrop": True}
        assert abs(page.evaluate("document.getElementById('subtitle-overlay').offsetHeight") - before) <= 1

    def test_release_while_paused_on_a_cue_leaves_the_ordinary_band(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        player_settled(page)
        drawn_at(page, 2)
        cue_in_its_face(page)
        r = page.evaluate(self._DRAG_AND_RELEASE)
        assert r["held"] == {"sizing": "1", "layer": "block", "backdrop": False}
        assert r["after"] == {"sizing": None, "layer": "none", "backdrop": True}

    def test_a_key_then_a_press_keeps_the_size_line_through_the_drag(self, server, page):
        """The key's hold runs out while the hand is still down: the drag owns
        the size line from the press, not the key's timer."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        r = page.evaluate("""async () => {
            const vp = document.getElementById('view-preview');
            const handle = document.getElementById('fs-subs-resize');
            const attr = () => vp.getAttribute('data-subs-sizing');
            handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
            const keyed = attr();
            handle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientY: 500, pointerId: 1, bubbles: true }));
            await new Promise((res) => setTimeout(res, 1300));
            const held = attr();
            window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientY: 500, pointerId: 1, bubbles: true }));
            return { keyed, held, after: attr() };
        }""")
        assert r == {"keyed": "1", "held": "1", "after": None}

    def test_arrow_keys_hold_the_size_line_for_a_second(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        # Both reads in the page: its timers run in deadline order, so the
        # 600 ms one lands before the hold's 1000 ms however slow the runner.
        r = page.evaluate("""async () => {
            const vp = document.getElementById('view-preview');
            const handle = document.getElementById('fs-subs-resize');
            handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
            const keyed = vp.getAttribute('data-subs-sizing');
            await new Promise((res) => setTimeout(res, 600));
            return { keyed, still: vp.getAttribute('data-subs-sizing') };
        }""")
        assert r == {"keyed": "1", "still": "1"}
        page.wait_for_function("() => !document.getElementById('view-preview').hasAttribute('data-subs-sizing')")

    def test_tab_and_space_on_the_handle_show_no_size_line(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        page.focus("#fs-subs-resize")
        page.keyboard.press("Space")
        page.focus("#fs-subs-resize")
        page.keyboard.press("Tab")
        assert self._sizing_attr(page) is None
        assert page.evaluate("document.querySelector('.player-container').style.getPropertyValue('--fs-max-h')") == ""

    def test_leaving_fullscreen_mid_drag_ends_the_size_line(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        attr = page.evaluate("""async () => {
            const vp = document.getElementById('view-preview');
            const handle = document.getElementById('fs-subs-resize');
            handle.dispatchEvent(new PointerEvent('pointerdown', { button: 0, clientY: 500, pointerId: 1, bubbles: true }));
            vp.classList.remove('fs-mode');
            await new Promise((res) => setTimeout(res));
            const attr = vp.getAttribute('data-subs-sizing');
            window.dispatchEvent(new PointerEvent('pointerup', { button: 0, clientY: 500, pointerId: 1, bubbles: true }));
            return attr;
        }""")
        assert attr is None

    # Shrinking, because a gap still holds the band at the previous font's
    # height. Both fixture cues take one line, so the one on screen is the
    # talk's tallest.

    _TALLEST_NATURAL = """() => {
        const ov = document.getElementById('subtitle-overlay');
        const keep = [...ov.childNodes];
        const held = ov.style.getPropertyValue('height');
        const priority = ov.style.getPropertyPriority('height');
        let max = 0;
        for (const text of talkCueTexts()) {
            fillFullscreenSubtitle(ov, text);
            ov.style.removeProperty('height');
            max = Math.max(max, ov.offsetHeight);
        }
        ov.replaceChildren(...keep);
        if (held) ov.style.setProperty('height', held, priority);
        return max;
    }"""

    _DRAG_DOWN_AND_READ = (
        """() => {
        const tallest = """
        + _TALLEST_NATURAL
        + """;
        const handle = document.getElementById('fs-subs-resize');
        const ov = document.getElementById('subtitle-overlay');
        const font = () => parseFloat(getComputedStyle(ov).fontSize);
        const ptr = (type, clientY) => new PointerEvent(type, { button: 0, clientY, pointerId: 1, bubbles: true });
        const before = font();
        handle.dispatchEvent(ptr('pointerdown', 500));
        for (let y = 510; y <= 560; y += 10) window.dispatchEvent(ptr('pointermove', y));
        const r = {
          before, after: font(), tallest: tallest(),
          maxH: parseFloat(document.querySelector('.player-container').style.getPropertyValue('--fs-max-h')),
        };
        window.dispatchEvent(ptr('pointerup', 560));
        return r;
    }"""
    )

    def test_dragging_down_on_a_cue_brings_the_size_line_down_with_the_font(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        player_settled(page)
        drawn_at(page, 2)
        cue_in_its_face(page)
        r = page.evaluate(self._DRAG_DOWN_AND_READ)
        assert r["after"] < r["before"], "the drag must shrink the font"
        assert r["maxH"] == pytest.approx(r["tallest"], abs=1.5)

    def test_dragging_down_in_a_gap_brings_the_size_line_down_with_the_font(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        player_settled(page)
        drawn_at(page, 2)
        cue_in_its_face(page)
        drawn_at(page, 5.5)
        r = page.evaluate(self._DRAG_DOWN_AND_READ)
        assert r["after"] < r["before"], "the drag must shrink the font"
        assert r["maxH"] == pytest.approx(r["tallest"], abs=1.5)

    def test_arrow_down_brings_the_size_line_down_with_the_font(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        player_settled(page)
        drawn_at(page, 2)
        cue_in_its_face(page)
        r = page.evaluate(
            """() => {
            const tallest = """
            + self._TALLEST_NATURAL
            + """;
            const handle = document.getElementById('fs-subs-resize');
            const ov = document.getElementById('subtitle-overlay');
            const font = () => parseFloat(getComputedStyle(ov).fontSize);
            const before = font();
            handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true }));
            return {
              before, after: font(), tallest: tallest(),
              maxH: parseFloat(document.querySelector('.player-container').style.getPropertyValue('--fs-max-h')),
            };
        }"""
        )
        assert r["after"] < r["before"], "the key must shrink the font"
        assert r["maxH"] == pytest.approx(r["tallest"], abs=1.5)

    def test_switching_videos_never_falls_back_to_16_9_in_between(self, server, page):
        """The embedded player is boxed in --preview-aspect too: dropping it
        while the next video's shape is still on its way snaps a 4:3 player to
        16:9 and back on every switch."""
        self._goto_preview(server, page)
        kept = page.evaluate("""() => {
            const vp = document.getElementById('view-preview');
            vp.style.setProperty('--preview-aspect', '640 / 480');
            const pending = new Promise(() => {});
            setPreviewAspect({getAspect: () => pending}, () => true);
            return vp.style.getPropertyValue('--preview-aspect');
        }""")
        assert kept == "640 / 480"

    @pytest.mark.parametrize("player", ["size-rejected", "size-unknown", "no-player"])
    def test_a_video_whose_shape_never_arrives_falls_back_to_16_9_as_the_burn_does(self, server, page, player):
        """burnGeometry dispatches a video of unknown size as 16:9, so the
        preview must not keep drawing the previous video's shape instead."""
        self._goto_preview(server, page)
        player_settled(page)
        left = page.evaluate(
            """async (kind) => {
            const players = {
                'size-rejected': {getAspect: () => Promise.reject(new Error('gone'))},
                'size-unknown': {getAspect: () => Promise.resolve(null)},
                'no-player': null,
            };
            const vp = document.getElementById('view-preview');
            vp.style.setProperty('--preview-aspect', '640 / 480');
            setPreviewAspect(players[kind], () => true);
            await new Promise(r => setTimeout(r, 50));
            return vp.style.getPropertyValue('--preview-aspect');
        }""",
            player,
        )
        assert left == ""

    def _switch_video(self, page, slug):
        """Navigate in-page, the way a reader moves between a talk's videos.

        The mock swaps the player's iframe for #mock-player, and showPreview
        builds the next player in place of that iframe, so it is put back first.
        """
        page.evaluate(
            "document.getElementById('mock-player').replaceWith(Object.assign(document.createElement('iframe'), {id: 'vimeo-player'}))"
        )
        page.evaluate(f"location.hash = '#/preview/2001-01-01_Test-Talk/{slug}'")
        page.wait_for_function(f"() => window.previewState && previewState.videoSlug === {slug!r}", timeout=10000)

    def _aspect(self, page):
        return page.evaluate("document.getElementById('view-preview').style.getPropertyValue('--preview-aspect')")

    def _wait_aspect(self, page, want):
        page.wait_for_function(
            f"() => document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') === {want!r}",
            timeout=5000,
        )

    def test_moving_to_a_video_without_a_link_drops_the_previous_shape(self, server, page):
        linkless = SAMPLE_META.replace("  video_ref: r1CRxJTlpYUFZF\n", "")
        page.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=linkless),
        )
        page.add_init_script("window.__mockVideoSize = [640, 480];")
        self._goto_preview(server, page)
        self._wait_aspect(page, "640 / 480")

        self._switch_video(page, "Test-Video-2")

        self._wait_aspect(page, "")

    def test_moving_to_a_video_whose_player_fails_drops_the_previous_shape(self, server, page):
        page.add_init_script("window.__mockVideoSize = [640, 480];")
        self._goto_preview(server, page)
        self._wait_aspect(page, "640 / 480")

        page.evaluate("window.__mockReadyReject = true")
        self._switch_video(page, "Test-Video-2")

        self._wait_aspect(page, "")

    def test_moving_to_a_video_whose_player_cannot_be_built_drops_the_previous_shape(self, server, page):
        page.add_init_script("window.__mockVideoSize = [640, 480];")
        self._goto_preview(server, page)
        self._wait_aspect(page, "640 / 480")

        page.evaluate("window.__mockPlayerThrows = true")
        self._switch_video(page, "Test-Video-2")

        self._wait_aspect(page, "")

    def test_a_late_failure_of_a_replaced_player_leaves_the_live_players_shape(self, server, page):
        page.add_init_script("window.__mockVideoSize = [640, 480]; window.__mockReadyHeld = true;")
        self._goto_preview(server, page)
        self._switch_video(page, "Test-Video-2")
        self._switch_video(page, "Test-Video")
        page.wait_for_function("() => window.__mockPlayers.length === 3 && window.__mockPlayers[2]._settle")
        page.evaluate("window.__mockPlayers[2]._settle.resolve()")
        self._wait_aspect(page, "640 / 480")

        page.evaluate("window.__mockPlayers[0]._settle.reject(new Error('late'))")
        page.wait_for_timeout(200)

        assert self._aspect(page) == "640 / 480"

    def test_the_subtitle_face_loads_with_the_preview(self, server, page):
        """Loaded when the preview opens, not when fullscreen first lays a cue
        out in it — else that cue is drawn in the fallback first."""
        self._goto_preview(server, page)
        page.wait_for_function("() => document.fonts.check('16px \"SY Subtitle Serif\"')", timeout=5000)

    @pytest.mark.mobile
    def test_fs_mode_subtitle_still_syncs(self, server, page):
        """Subtitles should still update in fullscreen mode."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        text = overlay_at(page, 2)
        assert text == "Перший субтитр"

    @pytest.mark.mobile
    def test_fs_mode_exit_restores_header(self, server, page):
        """Exiting fullscreen should restore the header."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        self._exit_fs(page)
        display = page.evaluate("""
            getComputedStyle(document.querySelector('#view-preview .header')).display
        """)
        assert display != "none"

    @pytest.mark.mobile
    def test_fs_mode_exit_restores_subtitle_position(self, server, page):
        """Exiting fullscreen should restore subtitle overlay to normal position."""
        self._goto_preview(server, page)
        self._enter_fs(page)
        self._exit_fs(page)
        position = page.evaluate("""
            getComputedStyle(document.getElementById('subtitle-overlay')).position
        """)
        assert position != "fixed"

    def test_f_key_calls_toggle_fullscreen(self, server, page):
        """Pressing F should call SPA.toggleFullscreen."""
        self._goto_preview(server, page)
        # Track if toggleFullscreen was called
        page.evaluate("window._fsCalled = false; SPA.toggleFullscreen = function() { window._fsCalled = true; }")
        page.keyboard.press("f")
        page.wait_for_timeout(200)
        assert page.evaluate("window._fsCalled") is True

    def test_f_typed_in_a_comment_does_not_toggle_fullscreen(self, server, page):
        self._goto_preview(server, page)
        page.click('.preview-mode-toggle [data-mode="marker"]')
        page.click("#btn-mark")
        comment = page.locator(".marker-item .comment").first
        comment.click()
        page.keyboard.type("fа")
        assert not page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")
        assert comment.input_value() == "fа"

    def test_fullscreen_button_has_title(self, server, page):
        """Fullscreen button should have a title/tooltip."""
        self._goto_preview(server, page)
        title = page.locator("#btn-fullscreen").get_attribute("title")
        assert title is not None and len(title) > 0

    def test_player_iframe_not_dark_color_scheme(self, server, page):
        """Regression: the Vimeo player iframe must not inherit color-scheme: dark.

        In dark theme the page sets `color-scheme: dark`, which a Vimeo
        <iframe> inherits. The Vimeo player reacts to a dark scheme by
        painting an opaque WHITE letterbox — so in fullscreen the surround
        turns white instead of black. The player iframe must override
        color-scheme so the player stays transparent and the letterbox shows
        the iframe's own (theme-coloured) background instead.
        """
        self._goto_preview(server, page)
        color_scheme = page.evaluate(
            """() => {
                document.documentElement.setAttribute('data-theme', 'dark');
                var wrap = document.querySelector('.video-wrap');
                var probe = document.createElement('iframe');
                wrap.appendChild(probe);
                var cs = getComputedStyle(probe)
                    .getPropertyValue('color-scheme').trim();
                probe.remove();
                return cs;
            }"""
        )
        assert color_scheme != "dark", (
            f"player iframe inherited color-scheme '{color_scheme}' — "
            "Vimeo paints a white letterbox in fullscreen when the scheme is dark"
        )

    def test_player_iframe_letterbox_tracks_theme(self, server, page):
        """The player iframe's letterbox follows the theme: black in dark,
        white in light. The Vimeo player is transparent, so the iframe's own
        background is what shows in the fullscreen letterbox.
        """
        self._goto_preview(server, page)
        colors = page.evaluate(
            """() => {
                var wrap = document.querySelector('.video-wrap');
                function bgFor(theme) {
                    document.documentElement.setAttribute('data-theme', theme);
                    var probe = document.createElement('iframe');
                    probe.src = 'https://player.vimeo.com/video/1';  // non-empty: avoid the transparent override
                    wrap.appendChild(probe);
                    var bg = getComputedStyle(probe).backgroundColor;
                    probe.remove();
                    return bg;
                }
                return { dark: bgFor('dark'), light: bgFor('light') };
            }"""
        )
        assert colors["dark"] == "rgb(0, 0, 0)", f"dark-theme letterbox should be black, got {colors['dark']}"
        assert colors["light"] == "rgb(255, 255, 255)", f"light-theme letterbox should be white, got {colors['light']}"


class TestReviewModeToggle:
    """Tests for transcript/subtitle mode toggle in review page (expert mode)."""

    def _goto_review_expert(self, server, page):
        """Navigate to review page with expert mode enabled."""
        goto_spa(page, server)
        page.evaluate("localStorage.setItem('sy_expert_mode', '1'); expertMode = true; applyExpertMode();")
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)

    def test_switch_review_mode_function_exists(self, server, page):
        """SPA.switchReviewMode should be defined."""
        self._goto_review_expert(server, page)
        assert page.evaluate("typeof SPA.switchReviewMode === 'function'")

    def test_default_mode_is_transcript(self, server, page):
        """Review page should default to transcript mode."""
        self._goto_review_expert(server, page)
        mode = page.evaluate("reviewState.mode || 'transcript'")
        assert mode == "transcript"

    def test_mode_toggle_visible_in_expert(self, server, page):
        """Mode toggle should be visible and have SRT options in expert mode."""
        self._goto_review_expert(server, page)
        sel = page.locator("#review-mode-select")
        assert sel.count() == 1
        # Must be actually visible (display != none)
        display = page.evaluate("getComputedStyle(document.getElementById('review-mode-select')).display")
        assert display != "none", f"Mode selector should be visible, got display={display}"
        # Must have at least 2 options (transcript + at least one SRT video)
        opts = page.evaluate("document.getElementById('review-mode-select').options.length")
        assert opts >= 2, f"Expected at least 2 options (transcript + srt), got {opts}"

    def test_select_srt_option_switches_mode(self, server, page):
        """Selecting SRT option from dropdown should switch to SRT mode."""
        self._goto_review_expert(server, page)
        sel = page.locator("#review-mode-select")
        # Select the SRT option (second option)
        sel.select_option(index=1)
        page.wait_for_timeout(500)
        mode = page.evaluate("reviewState.mode")
        assert mode == "srt", f"Expected srt mode after select, got {mode}"

    def test_mode_toggle_visible_without_expert(self, server, page):
        """Mode toggle is available to all users (not expert-only). When a
        talk has at least one SRT-capable video, the selector must be
        visible in non-expert mode too."""
        goto_spa(page, server)
        page.evaluate("localStorage.removeItem('sy_expert_mode')")
        page.goto(f"{server}{SPA_URL}#/review/2001-01-01_Test-Talk")
        page.wait_for_function(
            "() => reviewState && reviewState.rightParas && reviewState.rightParas.length > 0",
            timeout=10000,
        )
        visible = page.evaluate("""() => {
            var el = document.querySelector('#review-mode-select');
            return el ? getComputedStyle(el).display !== 'none' : false;
        }""")
        assert visible is True
        # And it must have the SRT options populated
        opts = page.evaluate("document.getElementById('review-mode-select').options.length")
        assert opts >= 2

    def test_mode_toggle_hidden_when_no_srt_videos(self, server, page):
        """If the talk has no SRT-capable video, there's nothing to toggle
        to — the selector should stay hidden."""
        goto_spa(page, server)
        # Navigate to No-Uk which is early-stage (no uk.srt)
        page.goto(f"{server}{SPA_URL}#/review/2001-01-01_No-Uk")
        page.wait_for_timeout(500)
        visible = page.evaluate("""() => {
            var el = document.querySelector('#review-mode-select');
            if (!el) return false;
            return getComputedStyle(el).display !== 'none';
        }""")
        assert visible is False

    def test_switch_to_srt_mode_loads_subtitles(self, server, page):
        """Switching to SRT mode should load SRT files and show time-aligned grid."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_timeout(500)
        mode = page.evaluate("reviewState.mode")
        assert mode == "srt"

    def test_srt_mode_shows_timecodes(self, server, page):
        """SRT mode should display timecodes in the grid cells."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        # Grid should contain timecode text (HH:MM:SS format)
        html = page.locator("#review-grid").inner_html()
        assert "00:0" in html, "Grid should show timecodes in SRT mode"

    def test_srt_mode_persists_in_localstorage(self, server, page):
        """Selected review mode should persist per-talk in localStorage."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_timeout(300)
        saved = page.evaluate("localStorage.getItem('sy_review_mode_2001-01-01_Test-Talk')")
        assert saved is not None
        assert "srt" in saved

    def test_switch_srt_lang_function_exists(self, server, page):
        """SPA.switchSrtLang should be defined."""
        self._goto_review_expert(server, page)
        assert page.evaluate("typeof SPA.switchSrtLang === 'function'")

    def test_switch_srt_lang_reloads_grid(self, server, page):
        """switchSrtLang should reload and re-render the SRT grid."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        assert page.evaluate("reviewState.mode") == "srt"
        page.evaluate("SPA.switchSrtLang('right', 'uk')")
        review_loaded(page)
        html = page.locator("#review-grid").inner_html()
        assert "00:0" in html, "Grid should still show timecodes after lang switch"

    def test_switch_srt_lang_updates_column_header(self, server, page):
        """switchSrtLang should update the column header text."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_timeout(500)
        # Store srtLeftLang and srtRightLang in reviewState
        assert page.evaluate("reviewState.srtLeftLang") == "en"
        assert page.evaluate("reviewState.srtRightLang") == "uk"
        # Column header should reflect current SRT language
        right_text = page.locator("#col-header-right").text_content()
        assert "Ukrainian" in right_text

    def test_issue_body_links_to_srt_in_srt_mode(self, server, page):
        """Create Issue body should reference SRT file, not transcript, in SRT mode."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_timeout(500)
        # Override window.open to capture URL
        page.evaluate("window._openedUrl = null; window.open = function(u) { window._openedUrl = u; }")
        page.evaluate("SPA.createReviewIssue()")
        page.wait_for_timeout(300)
        url = page.evaluate("window._openedUrl || ''")
        assert "uk.srt" in url, f"Issue URL should reference uk.srt in SRT mode, got: {url[:200]}"
        assert "Test-Video" in url, f"Issue URL should reference video slug, got: {url[:200]}"

    def test_editor_opens_srt_in_srt_mode(self, server, page):
        """Open Editor should link to SRT file in SRT mode."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_timeout(500)
        page.evaluate("window._openedUrl = null; window.open = function(u) { window._openedUrl = u; }")
        page.evaluate("SPA.openEditor()")
        page.wait_for_timeout(300)
        url = page.evaluate("window._openedUrl || ''")
        assert "uk.srt" in url, f"Editor URL should open uk.srt in SRT mode, got: {url}"
        assert "Test-Video" in url, f"Editor URL should reference video slug, got: {url}"

    def test_issue_body_links_to_transcript_in_transcript_mode(self, server, page):
        """Create Issue body should reference transcript in transcript mode."""
        self._goto_review_expert(server, page)
        page.evaluate("window._openedUrl = null; window.open = function(u) { window._openedUrl = u; }")
        page.evaluate("SPA.createReviewIssue()")
        page.wait_for_timeout(300)
        url = page.evaluate("window._openedUrl || ''")
        assert "transcript_uk.txt" in url, f"Issue URL should reference transcript in transcript mode, got: {url[:200]}"

    def test_issue_body_uses_timecodes_in_srt_mode(self, server, page):
        """Issue body should use timecodes instead of P-numbers in SRT mode."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        # Mark first block
        page.evaluate("reviewState.marks[0] = 'test'; saveReview()")
        page.evaluate("window._openedUrl = null; window.open = function(u) { window._openedUrl = u; }")
        page.evaluate("SPA.createReviewIssue()")
        page.wait_for_timeout(300)
        body = page.evaluate("decodeURIComponent(window._openedUrl || '')")
        assert "00:0" in body, f"Issue body should use timecodes in SRT mode, got: {body[:300]}"

    def test_srt_cell_shows_actual_block_timecode(self, server, page):
        """Each SRT cell must show its own block's timecode, not alignment slot boundaries.

        EN block 1: 00:00:01,000 --> 00:00:04,000
        UK block 1: 00:00:01,000 --> 00:00:05,000
        The UK cell's label must show 00:00:01 - 00:00:05 (the UK block's actual end),
        not 00:00:01 - 00:00:04 (slot boundary clipped by EN block 1 end).
        """
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        # First UK cell should show the UK block's real timecode (00:01 - 00:05)
        first_uk_label = page.evaluate("document.querySelector('.cell.uk .cell-label').textContent")
        assert "00:01" in first_uk_label, f"Expected UK block start, got: {first_uk_label}"
        assert "00:05" in first_uk_label, f"Expected UK block real end (00:05), got: {first_uk_label}"
        # First EN cell should show EN block's real timecode (00:01 - 00:04)
        first_en_label = page.evaluate("document.querySelector('.cell.en .cell-label').textContent")
        assert "00:01" in first_en_label, f"Expected EN block start, got: {first_en_label}"
        assert "00:04" in first_en_label, f"Expected EN block real end (00:04), got: {first_en_label}"

    def test_transcript_clipboard_is_original_with_edits_applied(self, server, page):
        """Open Editor in transcript mode: clipboard contains the full original file
        with only the edits substituted in place."""
        self._goto_review_expert(server, page)
        page.evaluate("""
            window._clipText = '';
            navigator.clipboard.writeText = function(t) { window._clipText = t; return Promise.resolve(); };
            window.alert = function() {};
            window.open = function() {};
        """)
        # Edit only paragraph 0; leave paragraph 1 untouched
        page.evaluate("reviewState.edits[0] = 'ВІДРЕДАГОВАНИЙ ПЕРШИЙ'; saveReview()")
        page.evaluate("SPA.openEditor()")
        page.wait_for_timeout(300)
        clip = page.evaluate("window._clipText || ''")
        # The header from SAMPLE_UK
        assert "Мова промови: англійська" in clip, f"Clipboard missing original header: {clip[:400]}"
        # The edited paragraph
        assert "ВІДРЕДАГОВАНИЙ ПЕРШИЙ" in clip, f"Clipboard missing edited text: {clip[:400]}"
        # The unedited paragraph (preserved verbatim)
        assert "Другий абзац." in clip, f"Clipboard missing unedited paragraph: {clip[:400]}"
        # The original text of paragraph 0 must be gone (replaced)
        assert "Перший абзац." not in clip, f"Clipboard still contains pre-edit text: {clip[:400]}"

    def test_transcript_issue_body_shows_edits_and_links_full_file(self, server, page):
        """Create Issue in transcript mode: body links to transcript file and the
        Suggested edits section shows Before/After only for edited rows."""
        self._goto_review_expert(server, page)
        page.evaluate("reviewState.edits[0] = 'EDITED_TRANSCRIPT'; saveReview()")
        page.evaluate("window._openedUrl = null; window.open = function(u) { window._openedUrl = u; }")
        page.evaluate("SPA.createReviewIssue()")
        page.wait_for_timeout(300)
        body = page.evaluate("decodeURIComponent(window._openedUrl || '')")
        assert "transcript_uk.txt" in body, "Body must reference transcript file"
        assert "Suggested edits" in body, "Body must contain edits section"
        assert "EDITED_TRANSCRIPT" in body, "Body must contain edited text"
        # Original (Before) for the edited row should still be present
        assert "Перший абзац." in body, "Body must include the Before text for the edited row"
        # Unedited row should NOT appear in the Suggested edits section
        assert "Другий абзац" not in body, f"Unedited paragraph leaked into body: {body[:400]}"

    def test_srt_clipboard_is_original_with_edits_applied(self, server, page):
        """Open Editor in SRT mode: clipboard contains the full original SRT
        with only the edited block's text substituted."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        page.evaluate("""
            window._clipText = '';
            navigator.clipboard.writeText = function(t) { window._clipText = t; return Promise.resolve(); };
            window.alert = function() {};
            window.open = function() {};
        """)
        # Edit the row whose UK text is "Перший субтитр"
        page.evaluate("""
            for (var i = 0; i < reviewState.rightParas.length; i++) {
              if (reviewState.rightParas[i] === 'Перший субтитр') {
                reviewState.edits[i] = 'ВІДРЕДАГОВАНИЙ СУБТИТР';
                break;
              }
            }
            saveReview();
        """)
        page.evaluate("SPA.openEditor()")
        page.wait_for_timeout(300)
        clip = page.evaluate("window._clipText || ''")
        # Original block numbering and timecodes preserved
        assert "00:00:01,000 --> 00:00:05,000" in clip, f"Clipboard missing block 1 timecode: {clip[:500]}"
        assert "00:00:06,000 --> 00:00:10,000" in clip, f"Clipboard missing block 2 timecode: {clip[:500]}"
        # Edited text appears
        assert "ВІДРЕДАГОВАНИЙ СУБТИТР" in clip, f"Clipboard missing edited text: {clip[:500]}"
        # Other (unedited) block text preserved verbatim
        assert "Другий субтитр" in clip, f"Clipboard missing unedited block: {clip[:500]}"
        # Original text of the edited block is replaced
        assert "Перший субтитр" not in clip, f"Clipboard still contains pre-edit text: {clip[:500]}"

    def test_srt_issue_body_shows_edits_and_links_srt_file(self, server, page):
        """Create Issue in SRT mode: body links to SRT file and Suggested edits
        section shows Before/After only for edited blocks."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        page.evaluate("""
            for (var i = 0; i < reviewState.rightParas.length; i++) {
              if (reviewState.rightParas[i] === 'Перший субтитр') {
                reviewState.edits[i] = 'EDITED_SUBTITLE';
                break;
              }
            }
            saveReview();
        """)
        page.evaluate("window._openedUrl = null; window.open = function(u) { window._openedUrl = u; }")
        page.evaluate("SPA.createReviewIssue()")
        page.wait_for_timeout(300)
        body = page.evaluate("decodeURIComponent(window._openedUrl || '')")
        assert "uk.srt" in body, "Body must reference the SRT file"
        assert "Test-Video" in body, "Body must reference video slug"
        assert "Suggested edits" in body, "Body must contain edits section"
        assert "EDITED_SUBTITLE" in body, "Body must contain edited text"
        # Before text of the edited block
        assert "Перший субтитр" in body, "Body must include Before text for edited block"
        # Other (unedited) block must NOT leak into Suggested edits
        assert "Другий субтитр" not in body, f"Unedited block leaked into body: {body[:500]}"

    def test_switch_back_to_transcript(self, server, page):
        """Switching back to transcript mode should show paragraphs."""
        self._goto_review_expert(server, page)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        review_loaded(page)
        page.evaluate("SPA.switchReviewMode('transcript')")
        review_loaded(page)
        mode = page.evaluate("reviewState.mode")
        assert mode == "transcript"
        # Should show paragraph content
        html = page.locator("#review-grid").inner_html()
        assert "P1" in html

    def test_select_follows_a_mode_switch_made_from_code(self, server, page):
        self._goto_review_expert(server, page)
        shown = "(() => { var s = document.getElementById('review-mode-select'); var o = s.options[s.selectedIndex]; return [o.value, o.dataset.video || '']; })()"
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video-2')")
        assert page.evaluate(shown) == ["srt", "Test-Video-2"]
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        assert page.evaluate(shown) == ["srt", "Test-Video"]
        page.evaluate("SPA.switchReviewMode('transcript')")
        assert page.evaluate(shown) == ["transcript", ""]


class TestReviewCellStructure:
    """Review cell label/text separation — labels must not be editable."""

    def _goto_review(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    def test_label_is_outside_editable_area(self, server, page):
        """Cell label (P1, timecode) should not be inside contentEditable element."""
        self._goto_review(server, page)
        # The contentEditable element should NOT contain the label
        has_label_inside = page.evaluate("""() => {
            var cell = document.querySelector('.cell.uk[contenteditable="true"], .cell.uk [contenteditable="true"]');
            if (!cell) return false;
            return /^P\\d/.test(cell.innerText);
        }""")
        assert has_label_inside is False, "Label P1 should not be inside contentEditable area"

    def test_label_is_not_contenteditable(self, server, page):
        """Cell label element must not be contentEditable."""
        self._goto_review(server, page)
        editable = page.evaluate("""() => {
            var label = document.querySelector('.cell.uk .cell-label');
            if (!label) return 'no .cell-label found';
            return label.isContentEditable;
        }""")
        assert editable is False

    def test_text_area_is_contenteditable(self, server, page):
        """Cell text area must be contentEditable."""
        self._goto_review(server, page)
        editable = page.evaluate("""() => {
            var text = document.querySelector('.cell.uk .cell-text');
            if (!text) return false;
            return text.isContentEditable;
        }""")
        assert editable is True

    def test_editing_text_does_not_affect_label(self, server, page):
        """Editing text should not change the label."""
        self._goto_review(server, page)
        # Get original label
        label_before = page.evaluate("""
            document.querySelector('.cell.uk .cell-label').textContent
        """)
        # Edit the text
        page.locator(".cell.uk .cell-text").first.click()
        page.keyboard.type(" test")
        page.wait_for_timeout(200)
        label_after = page.evaluate("""
            document.querySelector('.cell.uk .cell-label').textContent
        """)
        assert label_before == label_after


class TestReviewEditing:
    """Review page editing functionality tests."""

    def _goto_review(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    def test_edit_marks_cell(self, server, page):
        """Editing a UK cell should add 'edited' class."""
        self._goto_review(server, page)
        cell = page.locator(".cell.uk").first
        cell.click()
        caret_to_end(page)
        cell.type(" edited")
        cell.press("Tab")
        page.wait_for_timeout(200)
        assert "edited" in (cell.get_attribute("class") or "")

    def test_edit_persists_to_localStorage(self, server, page):
        """Edits should be saved to localStorage."""
        self._goto_review(server, page)
        cell = page.locator(".cell.uk").first
        cell.click()
        caret_to_end(page)
        cell.type(" edited")
        cell.press("Tab")
        page.wait_for_timeout(200)
        data = page.evaluate("localStorage.getItem('review_transcript_2001-01-01_Test-Talk_uk')")
        assert data is not None
        state = json.loads(data)
        assert "edits" in state

    def test_revert_btn_shows_count(self, server, page):
        """Revert-all button shows count suffix (N) after editing."""
        self._goto_review(server, page)
        cell = page.locator(".cell.uk").first
        cell.click()
        caret_to_end(page)
        cell.type(" edited")
        cell.press("Tab")
        page.wait_for_timeout(200)
        btn = page.locator("#btn-revert-all")
        assert btn.is_visible()
        assert "(1)" in (btn.text_content() or "")

    def test_uk_content(self, server, page):
        """UK cells should show translated content."""
        self._goto_review(server, page)
        text = page.locator(".cell.uk").first.text_content()
        assert "Перший абзац" in text

    def test_paragraph_numbers(self, server, page):
        """Cells should show paragraph numbers (P1, P2...)."""
        self._goto_review(server, page)
        text = page.locator(".cell.en").first.text_content()
        assert "P1" in text


class TestSearchFilter:
    """Tests for search, filter, and stats on index page."""

    def test_search_input_visible(self, server, page):
        """Search input should be visible after talks load."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        assert page.locator("#search-input").is_visible()

    def test_search_filters_talks(self, server, page):
        """Typing in search should filter visible talks."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        # Default filter: needs-review, Test-Talk visible
        before = page.locator(".talk-item").count()
        assert before >= 1
        # Search for something not matching
        page.fill("#search-input", "xyznonexistent")
        page.wait_for_function("() => document.querySelectorAll('.talk-item').length === 0")
        assert page.locator(".talk-item").count() == 0
        # Search matching Test Talk
        page.fill("#search-input", "Test Talk")
        page.wait_for_function("() => document.querySelectorAll('.talk-item').length >= 1")
        assert page.locator(".talk-item").count() >= 1

    def test_normal_all_shows_reviewable_only(self, server, page):
        """Normal mode 'All' = needs-review + in-review (not pending/approved)."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        # Click "All" stat card
        page.locator(".stat-card", has_text="All").click()
        page.wait_for_timeout(300)
        all_count = page.locator(".talk-item").count()
        # Test-Talk is ready-for-review → visible; No-Uk is in-progress → hidden
        assert all_count == 1, f"Normal 'All' should show 1 reviewable talk, got {all_count}"

    def test_stat_cards_exist(self, server, page):
        """Normal mode shows 3 filter cards: All, Needs review, In review."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        assert page.locator(".stat-card").count() == 3

    def test_stat_card_shows_all_count(self, server, page):
        """'All' stat card shows reviewable count (needs-review + in-review)."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        card = page.locator(".stat-card[data-filter='all']")
        # Test-Talk = ready-for-review (1), No-Uk = in-progress (0)
        assert "1" in card.text_content()

    def test_stat_card_click_filters(self, server, page):
        """Clicking needs-review filter shows only ready-for-review talks."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.click(".stat-card[data-filter='needs-review']")
        page.wait_for_timeout(200)
        badges = page.locator(".review-badge").all()
        for badge in badges:
            assert "ready-for-review" in (badge.get_attribute("class") or "")

    def test_stat_card_toggle_off(self, server, page):
        """Clicking same stat card again should reset to 'all'."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        all_count = page.locator(".talk-item").count()
        page.click(".stat-card[data-filter='needs-review']")
        page.wait_for_timeout(200)
        page.click(".stat-card[data-filter='needs-review']")
        page.wait_for_timeout(200)
        assert page.locator(".talk-item").count() == all_count

    def test_stat_card_active_class(self, server, page):
        """Clicked stat card should get 'active' class."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        # Default is 'needs-review'; click 'in-review' (different card) to test active toggling
        page.click(".stat-card[data-filter='in-review']")
        page.wait_for_timeout(200)
        cls = page.locator(".stat-card[data-filter='in-review']").get_attribute("class")
        assert "active" in cls

    def test_search_updates_stat_counts(self, server, page):
        """Searching should update stat card numbers (filtered/total)."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.fill("#search-input", "Test")
        page.wait_for_function(
            "() => document.querySelector(\".stat-card[data-filter='all']\").textContent.includes('/')"
        )
        # All card shows filtered/total with slash when search is active
        all_card = page.locator(".stat-card[data-filter='all']")
        text = all_card.text_content()
        assert "/" in text  # search mode shows "filtered/total"


@pytest.mark.mobile
class TestHashNavigation:
    """Tests for SPA hash-based routing."""

    def test_index_default(self, server, page):
        """Empty hash should show index view."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        assert page.locator("#view-index").get_attribute("class") == "view active"

    def test_navigate_index_to_preview(self, server, page):
        """Clicking preview link should navigate to preview view."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.click("a[href*='preview']")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        assert "active" in (page.locator("#view-preview").get_attribute("class") or "")

    def test_back_link_from_preview(self, server, page):
        """Back link from preview should return to index."""
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.click("#view-preview a[href='#/']")
        page.wait_for_selector(".talk-item", timeout=10000)
        assert "active" in (page.locator("#view-index").get_attribute("class") or "")

    def test_navigate_index_to_review(self, server, page):
        """Clicking review link should navigate to review view."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.click("a.review-link")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)
        assert "active" in (page.locator("#view-review").get_attribute("class") or "")

    def test_back_link_from_review(self, server, page):
        """Back link from review should return to index."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)
        page.click("#view-review a[href='#/']")
        page.wait_for_selector(".talk-item", timeout=10000)
        assert "active" in (page.locator("#view-index").get_attribute("class") or "")

    def test_page_title_updates_preview(self, server, page):
        """Page title should update for preview view."""
        page.add_init_script("localStorage.setItem('sy_lang', 'en')")
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        assert "Preview" in page.title()

    def test_page_title_updates_review(self, server, page):
        """Page title should update for review view."""
        page.add_init_script("localStorage.setItem('sy_lang', 'en')")
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.en').length > 0", timeout=10000)
        assert "Review" in page.title()

    def test_page_title_index(self, server, page):
        """Index page should have base title."""
        page.add_init_script("localStorage.setItem('sy_lang', 'en')")
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        assert page.title() == "SY Subtitles — Index"


class TestReviewStatus:
    """Tests for review status badges on the index page."""

    def test_status_badge_shown(self, server, page):
        """Talks should show status badges based on pipeline state."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        badges = page.locator(".review-badge")
        assert badges.count() >= 1

    def test_badge_links_to_issue(self, server, page):
        """Badge should link to the GitHub issue."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        badge = page.locator(".review-badge")
        href = badge.first.get_attribute("href")
        assert "/issues/42" in href

    def test_in_progress_badge(self, server, page, browser):
        """Talk with in-progress status should show reviewer name."""
        ctx = browser.new_context()
        pg = ctx.new_page()
        # Mock with in-progress status
        in_progress_status = {
            "version": 1,
            "updated_at": "2026-04-01T00:00:00Z",
            "talks": {
                "2001-01-01_Test-Talk": {
                    "status": "in-progress",
                    "reviewer": "YogiReviewer",
                    "issue_number": 42,
                    "updated_at": "2026-04-01T00:00:00Z",
                },
            },
        }
        pg.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"test-etag"'},
                body=json.dumps(MOCK_TREE),
            ),
        )
        pg.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
        )
        pg.route(
            "**/raw.githubusercontent.com/**/review-status.json",
            lambda route: route.fulfill(
                status=200, content_type="application/json", body=json.dumps(in_progress_status)
            ),
        )
        pg.route(
            "**/player.vimeo.com/api/player.js",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        pg.add_init_script("if (window === window.top) { localStorage.removeItem('sy_tree_cache__main'); }")
        pg.goto(f"{server}/index.html")
        # 'in-progress' review status maps to 'in-review' overall status,
        # visible under the 'in-review' filter (not the default 'needs-review')
        pg.wait_for_selector(".stat-card[data-filter='in-review']", timeout=10000)
        pg.click(".stat-card[data-filter='in-review']")
        pg.wait_for_selector(".talk-item", timeout=10000)
        badge = pg.locator(".review-badge.in-review")
        assert badge.count() >= 1
        assert "YogiReviewer" in badge.first.text_content()
        pg.close()
        ctx.close()

    @pytest.mark.parametrize(
        ("operator_stage", "chip", "badge_text"),
        [("delivered", "approved", "Sent to Amruta"), (None, "pending", "")],
    )
    def test_approved_badge(self, server, page, browser, operator_stage, chip, badge_text):
        """Expert mode: a delivered talk is under Sent to Amruta with the green
        badge; approved by the translator but not sent is still in progress."""
        ctx = browser.new_context()
        pg = ctx.new_page()
        approved_status = {
            "version": 1,
            "updated_at": "2026-04-01T00:00:00Z",
            "talks": {
                "2001-01-01_Test-Talk": {
                    "status": "approved",
                    "reviewer": "YogiReviewer",
                    "issue_number": 42,
                    "updated_at": "2026-04-01T00:00:00Z",
                    "operator_stage": operator_stage,
                },
            },
        }
        pg.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"test-etag"'},
                body=json.dumps(MOCK_TREE),
            ),
        )
        pg.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
        )
        pg.route(
            "**/raw.githubusercontent.com/**/review-status.json",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(approved_status)),
        )
        pg.route(
            "**/player.vimeo.com/api/player.js",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        # Approved talks only show in expert mode (not in normal mode filters)
        pg.add_init_script(
            "if (window === window.top) { localStorage.removeItem('sy_tree_cache__main'); localStorage.setItem('sy_expert_mode', '1'); }"
        )
        pg.goto(f"{server}/index.html")
        # Expert mode default filter is 'pending'; switch to 'approved' to see approved talks
        pg.wait_for_selector(f".stat-card[data-filter='{chip}']", timeout=10000)
        if chip != "pending":
            pg.click(f".stat-card[data-filter='{chip}']")
        pg.wait_for_selector(".talk-item", timeout=10000)
        if badge_text:
            badge = pg.locator(".review-badge.approved")
            assert badge.count() >= 1
            assert badge_text in badge.first.text_content()
        pg.close()
        ctx.close()

    def test_no_status_file_graceful(self, server, page, browser):
        """Missing review-status.json should not break the page."""
        ctx = browser.new_context()
        pg = ctx.new_page()
        pg.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"test-etag"'},
                body=json.dumps(MOCK_TREE),
            ),
        )
        pg.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
        )
        pg.route(
            "**/raw.githubusercontent.com/**/review-status.json",
            lambda route: route.fulfill(status=404, body="Not found"),
        )
        pg.route(
            "**/player.vimeo.com/api/player.js",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        # In expert mode (pending filter default) in-progress talks are visible
        pg.add_init_script(
            "if (window === window.top) { localStorage.removeItem('sy_tree_cache__main'); localStorage.setItem('sy_expert_mode', '1'); }"
        )
        pg.goto(f"{server}/index.html")
        # Without review status, talks are in-progress → visible in expert mode pending filter
        pg.wait_for_selector(".talk-item", timeout=10000)
        # Page loads fine; badges present even without review status (in-progress badge shown)
        assert pg.locator(".talk-item").count() >= 1
        assert pg.locator(".review-badge").count() >= 1
        pg.close()
        ctx.close()

    def test_default_filter_shows_only_ready(self, server, page):
        """Default filter (needs-review) shows only ready-for-review talks."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        items = page.locator(".talk-item").all()
        # Test-Talk is ready-for-review (srt+uk+issue), should be visible
        texts = [item.text_content() for item in items]
        assert any("Test Talk" in t for t in texts), f"Test Talk should be visible: {texts}"
        # No-Uk is in-progress, should NOT be visible in needs-review filter
        assert not any("No-Uk" in t or "2002" in t for t in texts), f"No-Uk should be hidden: {texts}"

    def test_ready_for_review_requires_only_srt_and_issue(self, server, page):
        """Per relaxed criteria: a talk with SRT + GitHub issue is
        ready-for-review even without transcript_uk.txt or review_report.md.
        Transcript and proofreading are optional quality-of-life artefacts,
        not gating requirements."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        # Call getOverallStatus directly with constructed stage flags.
        status = page.evaluate("""() => getOverallStatus(
            { srt: true, translated: false, reviewed: false, hasIssue: true },
            null
        )""")
        assert status == "ready-for-review"

    def test_srt_only_without_issue_still_in_progress(self, server, page):
        """SRT alone is not enough — without a review issue the talk stays
        in-progress. The issue is what tells reviewers where to report."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        status = page.evaluate("""() => getOverallStatus(
            { srt: true, translated: true, reviewed: true, hasIssue: false },
            null
        )""")
        assert status == "in-progress"

    def test_transcript_without_srt_stays_in_progress(self, server, page):
        """SRTs are required: transcript alone (with issue) is not enough."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        status = page.evaluate("""() => getOverallStatus(
            { srt: false, translated: true, reviewed: true, hasIssue: true },
            null
        )""")
        assert status == "in-progress"


class TestCaching:
    def test_cache_written_to_localStorage(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        cache = page.evaluate("localStorage.getItem('sy_tree_cache__main')")
        assert cache is not None
        data = json.loads(cache)
        assert "talks" in data

    def test_cache_schema_stored(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        cache = page.evaluate("localStorage.getItem('sy_tree_cache__main')")
        assert cache is not None
        import json

        data = json.loads(cache)
        assert "_schema" in data

    def test_cached_manifest_has_hasSrt(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        cache = json.loads(page.evaluate("localStorage.getItem('sy_tree_cache__main')"))
        talk = next(t for t in cache["talks"] if t["id"] == "2001-01-01_Test-Talk")
        video = next(v for v in talk["videos"] if v["slug"] == "Test-Video")
        assert video["hasSrt"] is True
        video2 = next(v for v in talk["videos"] if v["slug"] == "Test-Video-2")
        assert video2["hasSrt"] is True

    def test_cached_manifest_has_pipeline_fields(self, server, page):
        """Manifest should track whisper and review_report for pipeline."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        cache = json.loads(page.evaluate("localStorage.getItem('sy_tree_cache__main')"))
        talk = next(t for t in cache["talks"] if t["id"] == "2001-01-01_Test-Talk")
        assert talk["hasReviewReport"] is True
        assert "Test-Video" in talk["_whisperSlugs"]
        assert "Test-Video-2" in talk["_whisperSlugs"]
        # No-Uk talk has no pipeline data
        no_uk = next(t for t in cache["talks"] if t["id"] == "2002-01-01_No-Uk")
        assert no_uk["hasReviewReport"] is False
        assert no_uk["_whisperSlugs"] == []


MOCK_BRANCHES = [
    {"name": "main", "commit": {"sha": "abc123"}},
    {"name": "fix/review-edits", "commit": {"sha": "def456"}},
    {"name": "feature/new-talk", "commit": {"sha": "ghi789"}},
]


class TestBranchSelector:
    def test_default_branch_is_main(self, server, page):
        """Without ?branch= param, BRANCH should be 'main'."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        branch = page.evaluate("BRANCH")
        assert branch == "main"

    def test_branch_label_shows_current(self, server, page):
        """Branch button displays current branch name."""
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        text = page.locator("#branch-btn").text_content()
        assert "main" in text

    def test_no_branches_api_call_on_load(self, server, page):
        """No /branches API call should be made on initial page load."""
        api_calls = []
        page.on("request", lambda req: api_calls.append(req.url) if "/branches" in req.url else None)
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        assert not any("/branches" in url for url in api_calls)

    def test_click_fetches_branches(self, server, page):
        """Clicking branch button fetches branches from API."""
        page.route(
            "**/api.github.com/repos/**/branches*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(MOCK_BRANCHES),
            ),
        )
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        page.locator("#branch-btn").click()
        page.wait_for_selector("#branch-dropdown.open div.active", timeout=5000)
        items = page.locator("#branch-dropdown div").count()
        assert items == 3

    def test_dropdown_shows_branch_names(self, server, page):
        """Dropdown lists all branch names from API response."""
        page.route(
            "**/api.github.com/repos/**/branches*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(MOCK_BRANCHES),
            ),
        )
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        page.locator("#branch-btn").click()
        page.wait_for_selector("#branch-dropdown.open div.active", timeout=5000)
        texts = [el.text_content() for el in page.locator("#branch-dropdown div").all()]
        assert "main" in texts
        assert "fix/review-edits" in texts
        assert "feature/new-talk" in texts

    def test_dropdown_does_not_offer_the_data_branch(self, server, page):
        """`state` holds review-status.json and no talks: opened as a view it
        is an empty index."""
        page.route(
            "**/api.github.com/repos/**/branches*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([*MOCK_BRANCHES, {"name": "state"}]),
            ),
        )
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        page.locator("#branch-btn").click()
        page.wait_for_selector("#branch-dropdown.open div.active", timeout=5000)
        texts = [el.text_content() for el in page.locator("#branch-dropdown div").all()]
        assert "state" not in texts
        assert len(texts) == len(MOCK_BRANCHES)

    def test_current_branch_marked_active(self, server, page):
        """Current branch has .active class in dropdown."""
        page.route(
            "**/api.github.com/repos/**/branches*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(MOCK_BRANCHES),
            ),
        )
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        page.locator("#branch-btn").click()
        page.wait_for_selector("#branch-dropdown.open div.active", timeout=5000)
        active = page.locator("#branch-dropdown div.active")
        assert active.count() == 1
        assert active.text_content() == "main"

    def test_select_branch_changes_url(self, server, page):
        """Selecting a branch navigates to URL with ?branch= param."""
        page.route(
            "**/api.github.com/repos/**/branches*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(MOCK_BRANCHES),
            ),
        )
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        page.locator("#branch-btn").click()
        page.wait_for_selector("#branch-dropdown.open div.active", timeout=5000)
        # Click the second branch
        page.locator(".branch-dropdown div", has_text="fix/review-edits").click()
        # The page already loaded counts as loaded: wait for the new address itself.
        page.wait_for_url(re.compile(r"branch=fix(%2F|/)review-edits"), timeout=10000)

    def test_branch_from_url_param(self, server, page):
        """?branch=dev sets BRANCH variable to 'dev'."""
        goto_spa(page, server, hash="")
        # Navigate with branch param
        page.goto(f"{server}{SPA_URL}?branch=dev")
        page.wait_for_selector("#branch-btn", timeout=10000)
        branch = page.evaluate("BRANCH")
        assert branch == "dev"

    @pytest.mark.parametrize(
        "branch_param",
        [
            "../../../../other/repo/git/trees/main",
            "%2e%2e/%2e%2e/%2e%2e/%2e%2e/other/repo/git/trees/main",
            "%252e%252e/%252e%252e/%252e%252e/%252e%252e/other/repo/git/trees/main",
            "0123456789abcdef0123456789abcdef01234567",
            "refs/pull/1/head",
        ],
    )
    def test_a_branch_param_that_is_no_branch_of_this_repo_reads_main(self, server, page, branch_param):
        asked = []
        github_hosts = {"api.github.com", "raw.githubusercontent.com"}
        page.on("request", lambda r: asked.append(r.url) if urlparse(r.url).hostname in github_hosts else None)
        page.goto(f"{server}{SPA_URL}?branch={branch_param}")
        page.wait_for_selector(".talk-item", timeout=10000)
        assert page.evaluate("BRANCH") == "main"
        assert any(u.endswith("/git/trees/main?recursive=1") for u in asked), asked
        assert not any("other/repo" in u or "0123456789abcdef" in u or "/pull/" in u for u in asked), asked

    def test_branch_param_used_in_api_calls(self, server, page):
        """API calls use the branch from URL param."""
        tree_urls = []
        page.route(
            "**/api.github.com/**",
            lambda route: (
                tree_urls.append(route.request.url),
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    headers={"ETag": '"test-etag-dev"'},
                    body=json.dumps(MOCK_TREE),
                ),
            )[-1],
        )
        page.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
        )
        page.route(
            "**/raw.githubusercontent.com/**/review-status.json",
            lambda route: route.fulfill(
                status=200, content_type="application/json", body=json.dumps(MOCK_REVIEW_STATUS)
            ),
        )
        page.route(
            "**/player.vimeo.com/api/player.js",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        page.add_init_script("if (window === window.top) { localStorage.removeItem('sy_tree_cache__dev'); }")
        page.goto(f"{server}{SPA_URL}?branch=dev")
        page.wait_for_selector(".talk-item", timeout=10000)
        assert any("trees/dev" in url for url in tree_urls)

    def test_cache_key_includes_branch(self, server, page):
        """Cache uses branch-specific localStorage key."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        cache = page.evaluate("localStorage.getItem('sy_tree_cache__main')")
        assert cache is not None
        # Other branch key should be null
        other = page.evaluate("localStorage.getItem('sy_tree_cache__dev')")
        assert other is None

    def test_non_main_visual_indicator(self, server, page):
        """Branch button has .non-main class when not on main."""
        page.goto(f"{server}{SPA_URL}?branch=dev")
        page.wait_for_selector("#branch-btn", timeout=10000)
        cls = page.locator("#branch-btn").get_attribute("class")
        assert "non-main" in cls

    def test_main_no_non_main_class(self, server, page):
        """Branch button does NOT have .non-main on main."""
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        cls = page.locator("#branch-btn").get_attribute("class")
        assert "non-main" not in cls

    def test_close_dropdown_on_outside_click(self, server, page):
        """Clicking outside the dropdown closes it."""
        page.route(
            "**/api.github.com/repos/**/branches*",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps(MOCK_BRANCHES),
            ),
        )
        goto_spa(page, server)
        page.wait_for_selector("#branch-btn", timeout=10000)
        page.locator("#branch-btn").click()
        page.wait_for_selector("#branch-dropdown.open div.active", timeout=5000)
        # Click on the body
        page.locator("body").click(position={"x": 10, "y": 10})
        page.wait_for_timeout(300)
        assert not page.locator("#branch-dropdown.open").is_visible()

    def test_deep_link_with_branch(self, server, page):
        """Direct URL with ?branch= and hash route works."""
        page.route(
            "**/raw.githubusercontent.com/**/uk.srt",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_SRT),
        )
        page.route(
            "**/player.vimeo.com/api/player.js",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        page.goto(f"{server}{SPA_URL}?branch=dev#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#branch-btn", timeout=10000)
        assert page.evaluate("BRANCH") == "dev"
        # Preview view should be active
        assert page.locator("#view-preview.active").count() == 1

    def test_branch_preserved_in_preview_back_link(self, server, page):
        """Back link from preview preserves ?branch= param."""
        page.goto(f"{server}{SPA_URL}?branch=dev#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#branch-btn", timeout=10000)
        btn_text = page.locator("#branch-btn").text_content()
        assert "dev" in btn_text

    def test_branch_cache_isolated_between_branches(self, server, page, browser):
        """Different branches write to separate cache keys."""

        def make_page(ctx):
            pg = ctx.new_page()
            pg.route(
                "**/api.github.com/**",
                lambda route: route.fulfill(
                    status=200,
                    content_type="application/json",
                    headers={"ETag": '"etag-test"'},
                    body=json.dumps(MOCK_TREE),
                ),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/meta.yaml",
                lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/review-status.json",
                lambda route: route.fulfill(
                    status=200, content_type="application/json", body=json.dumps(MOCK_REVIEW_STATUS)
                ),
            )
            pg.route(
                "**/player.vimeo.com/api/player.js",
                lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
            )
            return pg

        ctx = browser.new_context()
        # Clear all caches
        pg = make_page(ctx)
        pg.add_init_script(
            "if (window === window.top) { localStorage.removeItem('sy_tree_cache__main'); localStorage.removeItem('sy_tree_cache__dev'); }"
        )
        pg.goto(f"{server}{SPA_URL}")
        pg.wait_for_selector(".talk-item", timeout=10000)
        assert pg.evaluate("localStorage.getItem('sy_tree_cache__main')") is not None
        assert pg.evaluate("localStorage.getItem('sy_tree_cache__dev')") is None
        pg.close()

        # Load dev branch in a fresh page (no init_script clearing main cache)
        pg2 = make_page(ctx)
        pg2.goto(f"{server}{SPA_URL}?branch=dev")
        pg2.wait_for_selector(".talk-item", timeout=10000)
        assert pg2.evaluate("localStorage.getItem('sy_tree_cache__dev')") is not None
        assert pg2.evaluate("localStorage.getItem('sy_tree_cache__main')") is not None
        pg2.close()
        ctx.close()

    def test_raw_urls_use_branch(self, server, page):
        """Fetch calls for SRT/transcripts use the correct branch in URL."""
        raw_urls = []
        # Register catch-all first; specific routes registered last take priority (LIFO)
        page.route(
            "**/raw.githubusercontent.com/**",
            lambda route: (
                raw_urls.append(route.request.url),
                route.fulfill(status=200, content_type="text/plain", body=SAMPLE_EN),
            )[-1],
        )
        page.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: (
                raw_urls.append(route.request.url),
                route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
            )[-1],
        )
        page.route(
            "**/raw.githubusercontent.com/**/review-status.json",
            lambda route: (
                raw_urls.append(route.request.url),
                route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_REVIEW_STATUS)),
            )[-1],
        )
        page.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"etag-feat"'},
                body=json.dumps(MOCK_TREE),
            ),
        )
        page.route(
            "**/player.vimeo.com/api/player.js",
            lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
        )
        page.add_init_script("if (window === window.top) { localStorage.removeItem('sy_tree_cache__feature/test'); }")
        page.goto(f"{server}{SPA_URL}?branch=feature/test")
        page.wait_for_selector(".talk-item", timeout=10000)
        assert any("feature/test" in url for url in raw_urls)

    def test_markers_persist_across_branch_switch(self, server, page, browser):
        """Preview markers survive branch switch (localStorage key is branch-independent)."""

        def make_page(ctx):
            pg = ctx.new_page()
            pg.route(
                "**/api.github.com/**",
                lambda route: route.fulfill(
                    status=200, content_type="application/json", headers={"ETag": '"etag"'}, body=json.dumps(MOCK_TREE)
                ),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/meta.yaml",
                lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/uk.srt",
                lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_SRT),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/review-status.json",
                lambda route: route.fulfill(
                    status=200, content_type="application/json", body=json.dumps(MOCK_REVIEW_STATUS)
                ),
            )
            pg.route(
                "**/player.vimeo.com/api/player.js",
                lambda route: route.fulfill(
                    status=200,
                    content_type="application/javascript",
                    body=(Path(__file__).parent / "fixtures" / "mock_vimeo_player.js").read_text(),
                ),
            )
            return pg

        ctx = browser.new_context()

        # Add a marker on main
        pg = make_page(ctx)
        pg.add_init_script("localStorage.clear();")
        pg.goto(f"{server}{SPA_URL}#/preview/2001-01-01_Test-Talk/Test-Video")
        pg.wait_for_selector("#subtitle-overlay", timeout=10000)
        pg.click('.preview-mode-toggle [data-mode="marker"]')
        pg.click("#btn-mark")
        pg.wait_for_selector(".marker-item", timeout=5000)
        assert pg.locator(".marker-item").count() == 1
        pg.close()

        # Switch to dev branch — marker should still be there
        pg2 = make_page(ctx)
        pg2.goto(f"{server}{SPA_URL}?branch=dev#/preview/2001-01-01_Test-Talk/Test-Video")
        pg2.wait_for_selector("#subtitle-overlay", timeout=10000)
        pg2.wait_for_selector(".marker-item", state="attached")
        assert pg2.locator(".marker-item").count() == 1
        pg2.close()
        ctx.close()

    def test_review_edits_persist_across_branch_switch(self, server, page, browser):
        """Review edits survive branch switch (localStorage key is branch-independent)."""

        def make_page(ctx):
            pg = ctx.new_page()
            pg.route(
                "**/api.github.com/**",
                lambda route: route.fulfill(
                    status=200, content_type="application/json", headers={"ETag": '"etag"'}, body=json.dumps(MOCK_TREE)
                ),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/meta.yaml",
                lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/transcript_en.txt",
                lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_EN),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/transcript_uk.txt",
                lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK),
            )
            pg.route(
                "**/raw.githubusercontent.com/**/review-status.json",
                lambda route: route.fulfill(
                    status=200, content_type="application/json", body=json.dumps(MOCK_REVIEW_STATUS)
                ),
            )
            pg.route(
                "**/player.vimeo.com/api/player.js",
                lambda route: route.fulfill(status=200, content_type="application/javascript", body=""),
            )
            return pg

        ctx = browser.new_context()

        # Make an edit on main
        pg = make_page(ctx)
        pg.add_init_script("localStorage.clear();")
        pg.goto(f"{server}{SPA_URL}#/review/2001-01-01_Test-Talk")
        pg.wait_for_selector(".cell.uk", timeout=10000)
        cell = pg.locator(".cell.uk").first
        cell.click()
        cell.press_sequentially(" edited", delay=20)
        cell.press("Tab")
        pg.wait_for_timeout(300)
        assert "(1)" in (pg.locator("#btn-revert-all").text_content() or "")
        pg.close()

        # Switch to dev — edit should persist
        pg2 = make_page(ctx)
        pg2.goto(f"{server}{SPA_URL}?branch=dev#/review/2001-01-01_Test-Talk")
        pg2.wait_for_selector(".cell.uk", timeout=10000)
        pg2.wait_for_timeout(500)
        assert "(1)" in (pg2.locator("#btn-revert-all").text_content() or "")
        pg2.close()
        ctx.close()


class TestTranscriptSelector:
    def _goto_review(self, server, page):
        goto_spa(page, server, hash="#/review/2001-01-01_Test-Talk")
        page.wait_for_selector(".cell.uk", timeout=10000)

    def test_default_languages_en_uk(self, server, page):
        """Default review uses en (left) and uk (right)."""
        self._goto_review(server, page)
        left = page.evaluate("reviewState.leftLang")
        right = page.evaluate("reviewState.rightLang")
        assert left == "en"
        assert right == "uk"

    def test_column_headers_clickable(self, server, page):
        """Column headers have click targets."""
        self._goto_review(server, page)
        assert page.locator("#col-header-left").count() == 1
        assert page.locator("#col-header-right").count() == 1

    def test_left_header_shows_language_name(self, server, page):
        """Left header displays language name."""
        self._goto_review(server, page)
        text = page.locator("#col-header-left").text_content()
        assert "English" in text

    def test_right_header_shows_language_name(self, server, page):
        """Right header displays language name."""
        self._goto_review(server, page)
        text = page.locator("#col-header-right").text_content()
        assert "Ukrainian" in text

    def test_click_header_shows_dropdown(self, server, page):
        """Clicking column header shows transcript dropdown."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        assert page.locator("#transcript-dropdown-left.open").is_visible()

    def test_dropdown_lists_available_transcripts(self, server, page):
        """Dropdown lists all transcripts from manifest (en, hi, uk)."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        texts = [el.text_content() for el in page.locator("#transcript-dropdown-left div").all()]
        assert any("English" in t for t in texts), f"Expected English in {texts}"
        assert any("Hindi" in t for t in texts), f"Expected Hindi in {texts}"
        assert any("Ukrainian" in t for t in texts), f"Expected Ukrainian in {texts}"

    def test_current_language_marked_active(self, server, page):
        """Current language has .active class in dropdown."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        active = page.locator("#transcript-dropdown-left div.active")
        assert active.count() == 1
        assert "English" in active.text_content()

    def test_select_language_changes_column(self, server, page):
        """Selecting a language reloads the transcript in that column."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        page.locator("#transcript-dropdown-left div", has_text="Hindi").click()
        page.wait_for_function(
            "() => document.querySelector('.cell.en') && document.querySelector('.cell.en').textContent.indexOf('पहला') !== -1",
            timeout=10000,
        )
        left_text = page.locator(".cell.en").first.text_content()
        assert "पहला" in left_text

    def test_language_from_url_params(self, server, page):
        """?left=hi&right=uk in hash sets correct languages."""
        goto_spa(page, server, hash="#/review/2001-01-01_Test-Talk?left=hi&right=uk")
        page.wait_for_function(
            "() => document.querySelector('.cell.en') && document.querySelector('.cell.en').textContent.indexOf('पहला') !== -1",
            timeout=10000,
        )
        assert page.evaluate("reviewState.leftLang") == "hi"
        assert page.evaluate("reviewState.rightLang") == "uk"

    def test_language_in_url_after_switch(self, server, page):
        """After switching language, URL hash contains language params."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        page.locator("#transcript-dropdown-left div", has_text="Hindi").click()
        page.wait_for_function(
            "() => document.querySelector('.cell.en') && document.querySelector('.cell.en').textContent.indexOf('पहला') !== -1",
            timeout=10000,
        )
        assert "left=hi" in page.url

    def test_language_switch_keeps_the_draft_without_asking(self, server, page):
        self._goto_review(server, page)
        cell = page.locator(".cell.uk").first
        cell.click()
        cell.press_sequentially(" test", delay=20)
        cell.press("Tab")
        page.wait_for_timeout(300)
        assert "(1)" in (page.locator("#btn-revert-all").text_content() or "")
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        page.locator("#transcript-dropdown-left div", has_text="Hindi").click()
        page.wait_for_function(
            "() => document.querySelector('.cell.en') && document.querySelector('.cell.en').textContent.indexOf('पहला') !== -1",
            timeout=10000,
        )
        assert page.locator(".sy-modal").count() == 0
        assert "(1)" in (page.locator("#btn-revert-all").text_content() or "")

    def test_no_warning_without_edits(self, server, page):
        """No confirm dialog when switching language without edits."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        page.locator("#transcript-dropdown-left div", has_text="Hindi").click()
        page.wait_for_function(
            "() => document.querySelector('.cell.en') && document.querySelector('.cell.en').textContent.indexOf('पहला') !== -1",
            timeout=10000,
        )
        # No SPA modal should have appeared during the switch.
        assert page.locator(".sy-modal").count() == 0

    def test_close_dropdown_on_outside_click(self, server, page):
        """Clicking outside closes dropdown."""
        self._goto_review(server, page)
        page.locator("#col-header-left").click()
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        page.locator(".cell.en").first.click()
        page.wait_for_timeout(300)
        assert not page.locator("#transcript-dropdown-left.open").is_visible()

    def test_deep_link_with_languages(self, server, page):
        """Direct URL with language params works."""
        goto_spa(page, server, hash="#/review/2001-01-01_Test-Talk?left=hi&right=en")
        page.wait_for_selector(".cell.uk", timeout=10000)
        assert page.evaluate("reviewState.leftLang") == "hi"
        assert page.evaluate("reviewState.rightLang") == "en"
        right_text = page.locator(".cell.uk").first.text_content()
        assert "First paragraph" in right_text

    def test_fallback_language_name(self, server, page):
        """Unknown language code displays capitalized code."""
        self._goto_review(server, page)
        result = page.evaluate("langName('xyz')")
        assert result == "Xyz"

    @pytest.mark.mobile
    def test_mobile_viewport_shows_both_en_and_uk(self, server, page):
        """On a narrow viewport the review page must still show EN cells —
        a translation review tool without the source text is broken. Before
        this fix .cell.en had display:none under the 768px breakpoint."""
        page.set_viewport_size({"width": 375, "height": 800})
        goto_spa(page, server)
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)
        # Both .cell.en and .cell.uk should be visible (non-zero box)
        en_visible = page.evaluate("""() => {
            var el = document.querySelector('.cell.en');
            if (!el) return false;
            var r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
        }""")
        uk_visible = page.evaluate("""() => {
            var el = document.querySelector('.cell.uk');
            if (!el) return false;
            var r = el.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none';
        }""")
        assert en_visible, "EN cell should be visible on mobile"
        assert uk_visible, "UK cell should be visible on mobile"
        # In 1-column layout EN should visually precede its UK partner
        relative = page.evaluate("""() => {
            var en = document.querySelector('.cell.en');
            var uk = document.querySelector('.cell.uk');
            if (!en || !uk) return 'missing';
            var enR = en.getBoundingClientRect();
            var ukR = uk.getBoundingClientRect();
            return enR.bottom <= ukR.top ? 'en-above-uk' : 'side-by-side';
        }""")
        assert relative == "en-above-uk", f"Expected EN above UK, got: {relative}"

    def test_per_cell_revert_button(self, server, page):
        """Edited cells expose a visible revert button wired to SPA.revertEdit.
        Clicking it should drop the edit and restore the original text."""
        goto_spa(page, server)
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        # Wait for real transcripts (not skeleton cells).
        page.wait_for_function(
            "() => reviewState && reviewState.rightParas && reviewState.rightParas.length > 0",
            timeout=10000,
        )
        orig = page.evaluate("reviewState.rightParas[0]")
        page.evaluate("reviewState.edits[0] = 'EDITED'; saveReview(); renderReview();")
        page.wait_for_timeout(100)
        btn_exists = page.evaluate("!!document.querySelector('.cell.uk.edited .cell-revert[data-idx=\"0\"]')")
        assert btn_exists, "revert button should exist on edited cell"
        page.click(".cell.uk.edited .cell-revert[data-idx='0']")
        page.wait_for_timeout(200)
        has_edit = page.evaluate("reviewState.edits[0] !== undefined")
        assert not has_edit, "edit should be cleared after revert click"
        text_after = page.evaluate("document.querySelector('.cell-text[data-idx=\"0\"]').textContent")
        assert text_after == orig

    def test_editable_cells_have_aria_label(self, server, page):
        """Contenteditable cells must have role=textbox and aria-labelledby
        pointing to the sibling .cell-label so screen readers announce
        P1/P2/timecode + 'editable' together."""
        goto_spa(page, server)
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        info = page.evaluate("""() => {
            var text = document.querySelector('.cell-text');
            if (!text) return null;
            var labelId = text.getAttribute('aria-labelledby');
            var label = labelId && document.getElementById(labelId);
            return {
                role: text.getAttribute('role'),
                labelId: labelId,
                labelText: label && label.textContent,
            };
        }""")
        assert info is not None
        assert info["role"] == "textbox"
        assert info["labelId"] and info["labelId"].startswith("cell-label-")
        assert info["labelText"] and info["labelText"].startswith("P")

    def test_col_header_keyboard_accessible(self, server, page):
        """Column header dropdowns must be reachable and activatable via
        keyboard: tabindex=0, role=button, and Enter/Space should toggle."""
        goto_spa(page, server)
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)
        # Both headers should have role=button and tabindex=0
        attrs = page.evaluate("""() => {
            var lh = document.getElementById('col-header-left');
            var rh = document.getElementById('col-header-right');
            return {
                lhRole: lh && lh.getAttribute('role'),
                lhTabindex: lh && lh.getAttribute('tabindex'),
                rhRole: rh && rh.getAttribute('role'),
                rhTabindex: rh && rh.getAttribute('tabindex'),
            };
        }""")
        assert attrs["lhRole"] == "button"
        assert attrs["lhTabindex"] == "0"
        assert attrs["rhRole"] == "button"
        assert attrs["rhTabindex"] == "0"
        # Focus and press Enter on the right header — dropdown should open
        page.evaluate("document.getElementById('col-header-right').focus()")
        page.keyboard.press("Enter")
        page.wait_for_timeout(200)
        is_open = page.evaluate("document.getElementById('transcript-dropdown-right').classList.contains('open')")
        assert is_open, "dropdown should open on Enter"
        # Press Space to close
        page.evaluate("document.getElementById('col-header-right').focus()")
        page.keyboard.press(" ")
        page.wait_for_timeout(200)
        is_open_after = page.evaluate("document.getElementById('transcript-dropdown-right').classList.contains('open')")
        assert not is_open_after, "dropdown should close on Space"

    def test_manifest_has_transcripts_array(self, server, page):
        """Manifest talks contain transcripts array with all languages."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        transcripts = page.evaluate(
            "manifest.talks.find(function(t) { return t.id === '2001-01-01_Test-Talk'; }).transcripts"
        )
        assert "en" in transcripts
        assert "hi" in transcripts
        assert "uk" in transcripts


REAL_TRANSCRIPT_FIXTURES = [
    "single_sep.txt",
    "single_sep_v2.txt",
    "double_sep.txt",
    "hindi_header.txt",
]


class TestRealTranscriptRoundTrip:
    """Round-trip real-world transcript files through the SPA review page.

    Loads each fixture as transcript_uk.txt, navigates to review (transcript
    mode), edits one paragraph programmatically, calls Open Editor, and
    asserts that the clipboard content equals the original file with only
    the targeted edit applied. Catches paragraph-split / separator /
    whitespace regressions in parseTranscript and openEditor reconstruction.
    """

    @staticmethod
    def _load_fixture(name: str) -> str:
        return Path(__file__).parent.joinpath("fixtures", "transcripts", name).read_text(encoding="utf-8")

    def _goto_review_with(self, server, page, transcript_text: str):
        """Override the transcript_uk.txt route to serve the given content,
        then navigate to the review page in transcript mode."""
        # Specific routes registered later take priority over the default
        # SAMPLE_UK route already registered by the page fixture.
        page.route(
            "**/raw.githubusercontent.com/**/transcript_uk.txt",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=transcript_text),
        )
        goto_spa(page, server)
        page.evaluate("localStorage.setItem('sy_expert_mode', '1'); expertMode = true; applyExpertMode();")
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    @pytest.mark.parametrize("fixture", REAL_TRANSCRIPT_FIXTURES)
    def test_no_edits_clipboard_byte_identical(self, server, page, fixture):
        """With zero edits, Open Editor's clipboard content must equal the
        original file byte-for-byte. Any difference means parseTranscript or
        the reconstruction in openEditor is silently mutating the file."""
        original = self._load_fixture(fixture)
        self._goto_review_with(server, page, original)
        page.evaluate(
            """
            window._clipText = '';
            navigator.clipboard.writeText = function(t) { window._clipText = t; return Promise.resolve(); };
            window.alert = function() {};
            window.open = function() {};
            // Force at least one edit so openEditor takes the clipboard branch.
            // Then immediately revert it so the diff is empty.
            var firstIdx = 0;
            reviewState.edits[firstIdx] = reviewState.rightParas[firstIdx];
            saveReview();
            """
        )
        page.evaluate("SPA.openEditor()")
        page.wait_for_timeout(300)
        clip = page.evaluate("window._clipText || ''")
        assert clip == original, (
            f"[{fixture}] clipboard content drifted from original\n"
            f"orig len: {len(original)}, clip len: {len(clip)}\n"
            f"first diff at: {next((i for i in range(min(len(original), len(clip))) if original[i] != clip[i]), 'tail')}\n"
            f"orig head: {original[:200]!r}\n"
            f"clip head: {clip[:200]!r}\n"
        )

    @pytest.mark.parametrize("fixture", REAL_TRANSCRIPT_FIXTURES)
    def test_single_edit_only_target_paragraph_changes(self, server, page, fixture):
        """A single paragraph edit must produce a clipboard that differs from
        the original ONLY in the edited paragraph. Header, separators, and all
        other paragraphs are byte-identical."""
        original = self._load_fixture(fixture)
        self._goto_review_with(server, page, original)

        # Pick a middle paragraph to edit (avoid first/last to also catch
        # boundary issues).
        para_count = page.evaluate("reviewState.rightParas.length")
        assert para_count >= 3, f"[{fixture}] need at least 3 paragraphs, got {para_count}"
        target_idx = para_count // 2
        original_para = page.evaluate(f"reviewState.rightParas[{target_idx}]")
        edited_para = original_para + " [TEST_EDIT]"

        page.evaluate(
            """
            window._clipText = '';
            navigator.clipboard.writeText = function(t) { window._clipText = t; return Promise.resolve(); };
            window.alert = function() {};
            window.open = function() {};
            """
        )
        page.evaluate(f"reviewState.edits[{target_idx}] = {json.dumps(edited_para)}; saveReview()")
        page.evaluate("SPA.openEditor()")
        page.wait_for_timeout(300)
        clip = page.evaluate("window._clipText || ''")

        # The edit must be present
        assert "[TEST_EDIT]" in clip, f"[{fixture}] edit marker not found in clipboard"

        # Replace the edit back to the original — the result must equal the
        # original file byte-for-byte. This proves the only diff is our edit.
        clip_reverted = clip.replace(" [TEST_EDIT]", "", 1)
        assert clip_reverted == original, (
            f"[{fixture}] clipboard differs from original beyond the edit\n"
            f"orig len: {len(original)}, reverted len: {len(clip_reverted)}\n"
            f"first diff: {next((i for i in range(min(len(original), len(clip_reverted))) if original[i] != clip_reverted[i]), 'tail')}\n"
        )

    @pytest.mark.parametrize("fixture", REAL_TRANSCRIPT_FIXTURES)
    def test_paragraph_count_preserved(self, server, page, fixture):
        """parseTranscript must split the body into the same number of
        paragraphs the file actually has, regardless of separator style."""
        original = self._load_fixture(fixture)
        self._goto_review_with(server, page, original)
        para_count = page.evaluate("reviewState.rightParas.length")

        # Count paragraphs by parsing the body the same way the SPA should:
        # everything after the language line, split by either \n\n+ or single \n.
        lines = original.split("\n")
        body_start = 0
        for i, line in enumerate(lines[:10]):
            if line.strip().startswith(("Talk Language:", "Language:", "Мова промови:", "Мова:", "भाषण भाषा:")):
                body_start = i + 1
                break
        body = "\n".join(lines[body_start:]).strip()
        import re as _re

        if _re.search(r"\n\s*\n", body):
            expected = len([p for p in _re.split(r"\n\s*\n", body) if p.strip()])
        else:
            expected = len([p for p in body.split("\n") if p.strip()])

        assert para_count == expected, (
            f"[{fixture}] paragraph count mismatch: SPA reports {para_count}, expected {expected}"
        )


# ============================================================
# Preview: marker ↔ edit mode toggle
# ============================================================

PREVIEW_KEY = "preview_2001-01-01_Test-Talk_Test-Video"
LEGACY_KEY = "markers_preview_2001-01-01_Test-Talk_Test-Video"
# Subtitle text edits now live in the canonical per-block store (js/edit_store.js),
# shared by the preview and review-SRT views; the preview key keeps only
# mode + markers. See the edit-store consolidation.
CANON_UK_KEY = "srt_edits_2001-01-01_Test-Talk_Test-Video_uk"


def _goto_preview_video(page, server, video_slug="Test-Video"):
    # Always do a full navigation so route() runs against a clean previewState.
    # page.goto with only a hash change would not reload when already on the
    # same path in Playwright, and hashchange alone can race with manifest load.
    page.goto(f"{server}{SPA_URL}?_r={video_slug}#/preview/2001-01-01_Test-Talk/{video_slug}")
    page.wait_for_selector("#mock-player", state="visible", timeout=10000)
    page.wait_for_function(
        f"() => window.previewState && window.previewState.videoSlug === {video_slug!r}",
        timeout=10000,
    )
    page.wait_for_timeout(300)


class TestPreviewModeDefaults:
    def test_default_mode_is_edit(self, server, page):
        _goto_preview_video(page, server)
        mode = page.evaluate(
            "document.querySelector('.preview-mode-toggle [data-mode=\"edit\"]').classList.contains('active')"
        )
        assert mode is True

    def test_marker_new_key_shape_on_first_mutation(self, server, page):
        # Marker mode is now opt-in (edit is the default); switch to it, then
        # the first mark writes the well-formed new-key shape.
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="marker"]')
        page.wait_for_timeout(100)
        drawn_at(page, 2)
        page.click("#btn-mark")
        stored = page.evaluate(f"JSON.parse(localStorage.getItem('{PREVIEW_KEY}') || 'null')")
        assert stored is not None
        assert stored["mode"] == "marker"
        assert isinstance(stored["markers"], list)
        assert isinstance(stored["edits"], dict)
        assert len(stored["markers"]) == 1

    def test_mode_persisted_across_reload(self, server, page):
        _goto_preview_video(page, server)
        # Switch away from the edit default so the reload actually proves the
        # choice was persisted (re-selecting the default would save nothing).
        page.click('.preview-mode-toggle [data-mode="marker"]')
        page.wait_for_timeout(100)
        _goto_preview_video(page, server)
        mode = page.evaluate(
            "document.querySelector('.preview-mode-toggle [data-mode=\"marker\"]').classList.contains('active')"
        )
        assert mode is True

    def test_mode_independent_per_video(self, server, page):
        _goto_preview_video(page, server, "Test-Video")
        # v1 → marker (non-default); v2 must still open on the edit default.
        page.click('.preview-mode-toggle [data-mode="marker"]')
        page.wait_for_timeout(100)
        _goto_preview_video(page, server, "Test-Video-2")
        debug = page.evaluate("""
          ({
            state_mode: (window.previewState || {}).mode,
            btn_marker_classes: document.querySelector('.preview-mode-toggle [data-mode=\"marker\"]').className,
            btn_edit_classes: document.querySelector('.preview-mode-toggle [data-mode=\"edit\"]').className,
            v2_key: localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video-2'),
            v1_key: localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video'),
          })
        """)
        mode2 = page.evaluate(
            "document.querySelector('.preview-mode-toggle [data-mode=\"edit\"]').classList.contains('active')"
        )
        assert mode2 is True, f"debug: {debug}"
        _goto_preview_video(page, server, "Test-Video")
        mode1 = page.evaluate(
            "document.querySelector('.preview-mode-toggle [data-mode=\"marker\"]').classList.contains('active')"
        )
        assert mode1 is True


def _top_frame_only(js):
    """An init script runs in every frame. The player's iframe, until the SDK
    swaps it out, starts as about:blank on the page's origin, and seeding there
    would put back a key the app has already migrated."""
    return f"if (window.top === window) {{ {js} }}"


class TestPreviewLegacyMigration:
    def test_legacy_markers_migrated_to_new_key(self, server, page):
        # Seed legacy key before navigation — use init script so it runs
        # before any SPA code sees localStorage.
        legacy = json.dumps([{"time": 2.0, "tc": "00:00:02", "text": "legacy one", "comment": ""}])
        page.add_init_script(_top_frame_only(f"localStorage.setItem({LEGACY_KEY!r}, {legacy!r});"))
        _goto_preview_video(page, server)
        new = page.evaluate(f"JSON.parse(localStorage.getItem('{PREVIEW_KEY}') || 'null')")
        assert new is not None
        assert new["mode"] == "marker"
        assert len(new["markers"]) == 1
        assert new["markers"][0]["text"] == "legacy one"
        legacy_after = page.evaluate(f"localStorage.getItem('{LEGACY_KEY}')")
        assert legacy_after is None

    def test_legacy_ignored_when_new_key_exists(self, server, page):
        new_payload = json.dumps({"mode": "edit", "markers": [], "edits": {"uk": {"0": "нове"}}})
        legacy_payload = json.dumps([{"time": 1, "tc": "00:00:01", "text": "stale", "comment": ""}])
        page.add_init_script(
            _top_frame_only(
                f"localStorage.setItem({PREVIEW_KEY!r}, {new_payload!r});"
                f"localStorage.setItem({LEGACY_KEY!r}, {legacy_payload!r});"
            )
        )
        _goto_preview_video(page, server)
        stored = page.evaluate(f"JSON.parse(localStorage.getItem('{PREVIEW_KEY}') || 'null')")
        assert stored["mode"] == "edit"
        legacy_after = page.evaluate(f"localStorage.getItem('{LEGACY_KEY}')")
        assert legacy_after is None

    def test_corrupt_legacy_json_falls_back_to_default(self, server, page):
        page.add_init_script(_top_frame_only(f"localStorage.setItem({LEGACY_KEY!r}, '{{not-json');"))
        _goto_preview_video(page, server)
        stored = page.evaluate(f"JSON.parse(localStorage.getItem('{PREVIEW_KEY}') || 'null')")
        assert stored is not None
        assert stored["mode"] == "marker"
        assert stored["markers"] == []
        assert stored["edits"] == {}
        # Legacy key is wiped regardless of parse outcome.
        assert page.evaluate(f"localStorage.getItem({LEGACY_KEY!r})") is None


class TestPreviewLayoutButtons:
    def test_action_buttons_live_in_header(self, server, page):
        _goto_preview_video(page, server)
        # Buttons that should be in the preview header.
        for sel in ["#btn-preview-issue", "#btn-clear-all"]:
            count = page.locator(f"#view-preview .header .header-actions {sel}").count()
            assert count == 1, f"{sel} not found in preview header-actions"

    def test_mark_button_stays_in_player_controls(self, server, page):
        _goto_preview_video(page, server)
        count = page.locator("#view-preview .player-container .controls #btn-mark").count()
        assert count == 1

    def test_segmented_control_in_header(self, server, page):
        _goto_preview_video(page, server)
        count = page.locator("#view-preview .header .preview-mode-toggle").count()
        assert count == 1
        btns = page.locator(".preview-mode-toggle button").count()
        assert btns == 2

    def test_edit_chip_comes_first(self, server, page):
        """Edit is the default mode, so its chip is the leftmost in the toggle."""
        _goto_preview_video(page, server)
        modes = page.evaluate(
            "Array.from(document.querySelectorAll('.preview-mode-toggle button'))"
            ".map(function(b){ return b.getAttribute('data-mode'); })"
        )
        assert modes == ["edit", "marker"]

    def test_clear_btn_hidden_when_empty(self, server, page):
        _goto_preview_video(page, server)
        visible = page.locator("#btn-clear-all").is_visible()
        assert visible is False

    def test_clear_btn_shown_after_adding_marker(self, server, page):
        _goto_preview_video(page, server)
        subtitles_loaded(page)
        drawn_at(page, 2)
        page.click("#btn-mark")
        visible = page.locator("#btn-clear-all").is_visible()
        assert visible is True

    def test_copy_btn_only_visible_in_marker_mode(self, server, page):
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="marker"]')
        assert page.locator("#btn-copy-all").is_visible() is True
        page.click('.preview-mode-toggle [data-mode="edit"]')
        assert page.locator("#btn-copy-all").is_visible() is False

    def test_open_editor_btn_only_visible_in_edit_mode(self, server, page):
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="marker"]')
        assert page.locator("#btn-preview-editor").is_visible() is False
        page.click('.preview-mode-toggle [data-mode="edit"]')
        assert page.locator("#btn-preview-editor").is_visible() is True


class TestPreviewEditMode:
    def _switch_to_edit(self, page):
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)

    def test_add_edit_creates_item_and_pauses(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")  # same button, label now "Edit"
        count = page.locator(".edit-item").count()
        assert count == 1
        paused = page.evaluate("window._vimeoPlayer._paused")
        assert paused is True

    def test_add_edit_initial_text_equals_original(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        text = page.locator(".edit-item .edited").first.inner_text().strip()
        assert text == "Перший субтитр"

    def test_add_edit_focuses_contenteditable(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        focused = page.evaluate("document.activeElement.classList.contains('edited')")
        assert focused is True

    def test_add_edit_existing_block_does_not_duplicate(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.keyboard.press("Escape")  # blur
        _seek_with_srt(page, 3)  # still inside block 0 (1000-5000)
        page.click("#btn-mark")
        count = page.locator(".edit-item").count()
        assert count == 1

    def test_add_edit_no_active_subtitle_does_nothing(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 5.5)  # gap between blocks
        page.click("#btn-mark")
        count = page.locator(".edit-item").count()
        assert count == 0

    def test_edit_text_persists_to_storage(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        # Type new text into focused contenteditable.
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'Змінений текст';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        canon = page.evaluate(f"JSON.parse(localStorage.getItem('{CANON_UK_KEY}') || 'null')")
        assert canon and canon["0"] == "Змінений текст"

    def test_edit_equal_to_original_removes_entry(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'Інакший';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'Перший субтитр';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        canon = page.evaluate(f"JSON.parse(localStorage.getItem('{CANON_UK_KEY}') || 'null') || {{}}")
        assert "0" not in canon and 0 not in canon

    def test_edit_enter_resumes_video(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        assert page.evaluate("window._vimeoPlayer._paused") is True
        # Send Enter to the focused contenteditable.
        page.keyboard.press("Enter")
        page.wait_for_timeout(100)
        assert page.evaluate("window._vimeoPlayer._paused") is False

    def test_delete_edit_row_removes_from_storage(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'Змінений';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.click(".edit-item .del")
        canon = page.evaluate(f"JSON.parse(localStorage.getItem('{CANON_UK_KEY}') || 'null') || {{}}")
        assert canon == {}

    def test_edit_list_rows_visible_when_navigating_from_index(self, server, page):
        # Seed an edit for block 0 in uk, then navigate to the preview from
        # scratch. The edit list must render a row once the SRT is fetched.
        page.add_init_script(
            "localStorage.setItem('preview_2001-01-01_Test-Talk_Test-Video',"
            " JSON.stringify({mode:'edit', markers:[], edits:{uk:{'0':'Мій правлений блок'}}}))"
        )
        _goto_preview_video(page, server)
        # Wait until the SRT-dependent re-render finishes.
        page.wait_for_function(
            "() => document.querySelectorAll('.edit-item').length > 0",
            timeout=5000,
        )
        rows = page.locator(".edit-item").count()
        assert rows == 1
        text = page.locator(".edit-item .edited").first.inner_text().strip()
        assert text == "Мій правлений блок"

    def test_create_issue_edit_mode_body_has_before_after(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'НОВА ВЕРСІЯ';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._openedUrl = null;"
            " window.open = function(u) { window._openedUrl = u; };"
            " navigator.clipboard.writeText = function() { return Promise.resolve(); };"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.createPreviewIssue()")
        page.wait_for_timeout(200)
        body = page.evaluate("decodeURIComponent(window._openedUrl || '')")
        assert "Suggested edits" in body, body[:400]
        assert "НОВА ВЕРСІЯ" in body, body[:400]
        assert "Перший субтитр" in body, body[:400]

    def test_open_preview_editor_clipboards_rebuilt_srt(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'ЗМІНА';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._clipText = '';"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.alert = function() {};"
            " window._openedUrl = null;"
            " window.open = function(u) { window._openedUrl = u; };"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        clip = page.evaluate("window._clipText || ''")
        opened = page.evaluate("window._openedUrl || ''")
        assert "ЗМІНА" in clip, clip[:400]
        assert "00:00:01,000 --> 00:00:05,000" in clip, clip[:400]
        assert "Другий субтитр" in clip, clip[:400]
        assert opened.startswith("https://github.com/") and "final/uk.srt" in opened

    def test_open_preview_editor_url_points_to_full_final_uk_path(self, server, page):
        """PR target must be the exact canonical path and branch, not just a suffix match.
        A bug that swapped the repo, branch, or directory would currently slip through
        the 'final/uk.srt in opened' substring check."""
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'НОВА';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._openedUrl = null;"
            " window.open = function(u) { window._openedUrl = u; };"
            " navigator.clipboard.writeText = function() { return Promise.resolve(); };"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        opened = page.evaluate("window._openedUrl || ''")
        expected = (
            "https://github.com/sy-tools/sy-subtitles/edit/main/talks/2001-01-01_Test-Talk/Test-Video/final/uk.srt"
        )
        assert opened == expected, f"expected exact editor URL, got: {opened}"

    def test_open_preview_editor_no_edits_opens_url_without_clipboard(self, server, page):
        """Zero-edit path: must open the editor URL directly and NOT touch the clipboard.
        A bug that always rebuilt/clipboarded would overwrite the user's buffer on a
        plain 'go edit this file' click."""
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        page.evaluate(
            "window._openedUrl = null;"
            " window._clipText = null;"
            " window.open = function(u) { window._openedUrl = u; };"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(150)
        opened = page.evaluate("window._openedUrl || ''")
        clip_written = page.evaluate("window._clipText")
        assert "final/uk.srt" in opened, opened[:300]
        assert clip_written is None, f"clipboard should not be touched, got: {clip_written!r}"

    def test_open_preview_editor_clipboard_byte_exact_with_edits_applied(self, server, page):
        """The clipboard must equal the SOURCE SRT byte-for-byte, with ONLY the edited
        blocks substituted. Any stray whitespace, reordering, or drift in timecodes/
        block numbers counts as a regression — reviewers would then see spurious diffs
        in their PR and lose trust in the tool."""
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        # Edit block 0 ("Перший субтитр") via UI, block 1 ("Другий субтитр") via state.
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'ПЕРШИЙ_НОВ';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate("previewState.edits.uk[1] = 'ДРУГИЙ_НОВ'; savePreviewState();")
        page.evaluate(
            "window._clipText = '';"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.alert = function() {};"
            " window.open = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        clip = page.evaluate("window._clipText || ''")
        expected = SAMPLE_SRT.replace("Перший субтитр", "ПЕРШИЙ_НОВ").replace("Другий субтитр", "ДРУГИЙ_НОВ")
        assert clip == expected, (
            "Clipboard does not match source with edits applied.\n"
            f"--- expected ({len(expected)} bytes) ---\n{expected!r}\n"
            f"--- got ({len(clip)} bytes) ---\n{clip!r}"
        )

    def test_open_preview_editor_clipboard_unedited_blocks_are_byte_identical(self, server, page):
        """When only ONE block is edited, every OTHER byte in the clipboard must be
        byte-identical to the source (block numbers, timecodes, untouched text,
        separator blank lines, trailing newline). This guards against the rebuilder
        subtly normalizing the source file."""
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 7)  # inside block 2 (6–10s)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'ТІЛЬКИ_ДРУГИЙ';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._clipText = '';"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.alert = function() {};"
            " window.open = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        clip = page.evaluate("window._clipText || ''")
        expected = SAMPLE_SRT.replace("Другий субтитр", "ТІЛЬКИ_ДРУГИЙ")
        assert clip == expected, (
            f"Unedited block drifted from source.\n--- expected ---\n{expected!r}\n--- got ---\n{clip!r}"
        )

    # ------------------------------------------------------------------
    # Canonicalization coverage for the preview PR button.
    #
    # Our pipeline produces SRTs in ONE canonical form (tools/srt_utils.py
    # write_srt): UTF-8 without BOM, LF line endings, blocks numbered from 1,
    # a single blank line between blocks, and a trailing blank line after the
    # last block too (the file ends with "\n\n"). If a human manually commits
    # an SRT in a different shape, `openPreviewEditor` MUST rewrite it back to
    # canonical form rather than faithfully preserve the source bytes — reviewers
    # should never see arbitrary formatting drift in their PRs.
    #
    # These tests codify that contract, so an accidental "preserve source"
    # refactor of parseSRT / applyEditsToSrt would fail loudly.
    # ------------------------------------------------------------------
    CANONICAL_SRT = (
        "1\n00:00:01,000 --> 00:00:05,000\nПЕРШИЙ_НОВ\n\n2\n00:00:06,000 --> 00:00:10,000\nДругий субтитр\n\n"
    )

    def _override_uk_srt(self, page, body):
        """Replace the UK SRT mock with `body`. MUST be called before navigation."""
        page.unroute("**/raw.githubusercontent.com/**/uk.srt")
        page.route(
            "**/raw.githubusercontent.com/**/uk.srt",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=body),
        )

    def _edit_block0_and_grab_clip(self, page):
        """Edit block 0 to 'ПЕРШИЙ_НОВ' via the UI, trigger openPreviewEditor,
        return the captured clipboard text."""
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'ПЕРШИЙ_НОВ';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._clipText = '';"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.alert = function() {};"
            " window.open = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        return page.evaluate("window._clipText || ''")

    def test_canonicalize_strips_utf8_bom(self, server, page):
        """Source with a leading BOM → clipboard must NOT carry the BOM."""
        source = "\ufeff" + (
            "1\n00:00:01,000 --> 00:00:05,000\nПерший субтитр\n\n2\n00:00:06,000 --> 00:00:10,000\nДругий субтитр\n"
        )
        self._override_uk_srt(page, source)
        _goto_preview_video(page, server)
        clip = self._edit_block0_and_grab_clip(page)
        assert not clip.startswith("\ufeff"), f"BOM leaked into clipboard: {clip[:10]!r}"
        assert clip == self.CANONICAL_SRT, (
            f"BOM source not canonicalized.\n--- expected ---\n{self.CANONICAL_SRT!r}\n--- got ---\n{clip!r}"
        )

    def test_canonicalize_renumbers_block_indices(self, server, page):
        """Source with non-sequential block numbers (5, 10) → clipboard renumbers from 1."""
        source = (
            "5\n00:00:01,000 --> 00:00:05,000\nПерший субтитр\n\n10\n00:00:06,000 --> 00:00:10,000\nДругий субтитр\n"
        )
        self._override_uk_srt(page, source)
        _goto_preview_video(page, server)
        clip = self._edit_block0_and_grab_clip(page)
        assert clip == self.CANONICAL_SRT, (
            f"Block numbers not renumbered.\n--- expected ---\n{self.CANONICAL_SRT!r}\n--- got ---\n{clip!r}"
        )

    def test_canonicalize_collapses_extra_blank_lines(self, server, page):
        """Source with triple blank lines between blocks → clipboard has a single blank line."""
        source = (
            "1\n00:00:01,000 --> 00:00:05,000\nПерший субтитр\n\n\n\n2\n00:00:06,000 --> 00:00:10,000\nДругий субтитр\n"
        )
        self._override_uk_srt(page, source)
        _goto_preview_video(page, server)
        clip = self._edit_block0_and_grab_clip(page)
        assert clip == self.CANONICAL_SRT, (
            f"Extra blank lines not collapsed.\n--- expected ---\n{self.CANONICAL_SRT!r}\n--- got ---\n{clip!r}"
        )

    def test_canonicalize_adds_trailing_newline_when_missing(self, server, page):
        """Source without a trailing newline → clipboard is canonicalized to the
        write_srt shape, ending with a trailing blank line (`\\n\\n`)."""
        source = "1\n00:00:01,000 --> 00:00:05,000\nПерший субтитр\n\n2\n00:00:06,000 --> 00:00:10,000\nДругий субтитр"
        assert not source.endswith("\n")
        self._override_uk_srt(page, source)
        _goto_preview_video(page, server)
        clip = self._edit_block0_and_grab_clip(page)
        assert clip.endswith("\n\n"), f"canonical form must end with a trailing blank line: {clip[-20:]!r}"
        assert not clip.endswith("\n\n\n"), f"no doubled trailing blank line: {clip[-20:]!r}"
        assert clip == self.CANONICAL_SRT, (
            f"Trailing newline not canonicalized.\n--- expected ---\n{self.CANONICAL_SRT!r}\n--- got ---\n{clip!r}"
        )

    def test_canonicalize_converts_crlf_to_lf(self, server, page):
        """Source with CRLF line endings → clipboard has pure LF."""
        source = (
            "1\r\n00:00:01,000 --> 00:00:05,000\r\nПерший субтитр\r\n\r\n"
            "2\r\n00:00:06,000 --> 00:00:10,000\r\nДругий субтитр\r\n"
        )
        self._override_uk_srt(page, source)
        _goto_preview_video(page, server)
        clip = self._edit_block0_and_grab_clip(page)
        assert "\r" not in clip, f"CR leaked into clipboard: {clip!r}"
        assert clip == self.CANONICAL_SRT, (
            f"CRLF source not canonicalized.\n--- expected ---\n{self.CANONICAL_SRT!r}\n--- got ---\n{clip!r}"
        )

    # ------------------------------------------------------------------
    # Multi-language coverage for the preview PR button.
    #
    # Preview supports switching `previewState.srtLang` between whatever
    # languages are present under `final/` for a video. The PR target
    # path, the clipboard body, and the byte-for-byte canonicalization
    # contract must all track the current language — NOT hardcode `uk`.
    #
    # We also verify that `previewState.edits` is scoped per-language:
    # an edit made while viewing UK must not leak into the EN clipboard.
    # ------------------------------------------------------------------
    MULTI_LANG_TREE = {
        "sha": "test-multi-lang",
        "tree": [
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/final/uk.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/final/en.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/en.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/whisper.json", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/final/uk.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/meta.yaml", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/review_report.md", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/transcript_en.txt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/transcript_uk.txt", "type": "blob"},
        ],
    }

    EN_SRT_TIGHT = (
        "1\n00:00:01,000 --> 00:00:05,000\nFirst EN block\n\n2\n00:00:06,000 --> 00:00:10,000\nSecond EN block\n\n"
    )

    def _install_multi_lang_tree(self, page, en_body=None):
        """Replace the Trees API mock with one that exposes both uk.srt and
        en.srt under final/, and narrow the en.srt content mock. MUST be
        called before navigation."""
        page.unroute("**/api.github.com/**")
        page.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"test-etag-multi"'},
                body=json.dumps(self.MULTI_LANG_TREE),
            ),
        )
        page.unroute("**/raw.githubusercontent.com/**/en.srt")
        body = en_body if en_body is not None else self.EN_SRT_TIGHT
        page.route(
            "**/raw.githubusercontent.com/**/en.srt",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=body),
        )

    def test_en_language_selector_becomes_visible(self, server, page):
        """Sanity check: with two languages in the tree, the #srt-lang-select
        chip is shown. Without this, the following tests could pass trivially
        against a SPA that silently ignored our tree override."""
        self._install_multi_lang_tree(page)
        _goto_preview_video(page, server)
        assert page.locator("#srt-lang-select").is_visible() is True
        options = page.evaluate("Array.from(document.querySelectorAll('#srt-lang-select option')).map(o => o.value)")
        assert set(options) == {"uk", "en"}, options

    def test_open_preview_editor_en_url_and_clipboard_byte_exact(self, server, page):
        """After SPA.switchSubLang('en'):
        * openPreviewEditor must open `.../final/en.srt` (NOT uk.srt);
        * the clipboard must be the EN source with the EN edit applied,
          byte-for-byte — proving canonicalization is language-agnostic
          and that no 'uk' value is hardcoded in the PR pipeline."""
        self._install_multi_lang_tree(page)
        _goto_preview_video(page, server)
        page.evaluate("SPA.switchSubLang('en')")
        page.wait_for_function("() => previewState.srtLang === 'en'", timeout=5000)

        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'EN_EDIT';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._clipText = '';"
            " window._openedUrl = null;"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.open = function(u) { window._openedUrl = u; };"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        opened = page.evaluate("window._openedUrl || ''")
        clip = page.evaluate("window._clipText || ''")

        expected_url = (
            "https://github.com/sy-tools/sy-subtitles/edit/main/talks/2001-01-01_Test-Talk/Test-Video/final/en.srt"
        )
        assert opened == expected_url, f"wrong PR target for EN: {opened}"
        expected_clip = self.EN_SRT_TIGHT.replace("First EN block", "EN_EDIT")
        assert clip == expected_clip, (
            f"EN clipboard mismatch.\n--- expected ---\n{expected_clip!r}\n--- got ---\n{clip!r}"
        )

    def test_canonicalize_en_srt_strips_bom(self, server, page):
        """Canonicalization must apply to any language — verify BOM is stripped
        from an EN source too. This catches a hypothetical regression where
        canonicalization was only wired up for the UK code path."""
        en_with_bom = "\ufeff" + self.EN_SRT_TIGHT
        self._install_multi_lang_tree(page, en_body=en_with_bom)
        _goto_preview_video(page, server)
        page.evaluate("SPA.switchSubLang('en')")
        page.wait_for_function("() => previewState.srtLang === 'en'", timeout=5000)

        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'EN_EDIT';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(
            "window._clipText = '';"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.open = function() {};"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        clip = page.evaluate("window._clipText || ''")
        assert not clip.startswith("\ufeff"), f"BOM leaked into EN clipboard: {clip[:10]!r}"
        expected = self.EN_SRT_TIGHT.replace("First EN block", "EN_EDIT")
        assert clip == expected, (
            f"EN BOM source not canonicalized.\n--- expected ---\n{expected!r}\n--- got ---\n{clip!r}"
        )

    def test_edits_are_scoped_by_language(self, server, page):
        """An edit made while viewing UK must NOT leak into the EN clipboard.
        After switching to EN with no EN edits, openPreviewEditor must take
        the no-clipboard branch (open URL only) — even though previewState.edits
        still holds UK edits. A regression that checked `Object.keys(edits).length`
        instead of `edits[lang]` would fail this test."""
        self._install_multi_lang_tree(page)
        _goto_preview_video(page, server)

        # Plant a UK edit through the real UI flow.
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'UK_ONLY_EDIT';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        assert page.evaluate("previewState.edits.uk && previewState.edits.uk[0]") == "UK_ONLY_EDIT"

        # Switch to EN — edits for EN should be empty.
        page.evaluate("SPA.switchSubLang('en')")
        page.wait_for_function("() => previewState.srtLang === 'en'", timeout=5000)

        page.evaluate(
            "window._clipText = null;"
            " window._openedUrl = null;"
            " navigator.clipboard.writeText = function(t) {"
            "   window._clipText = t; return Promise.resolve();"
            " };"
            " window.open = function(u) { window._openedUrl = u; };"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        opened = page.evaluate("window._openedUrl || ''")
        clip_written = page.evaluate("window._clipText")

        assert "final/en.srt" in opened, f"EN target expected: {opened}"
        assert "final/uk.srt" not in opened, f"UK leaked into EN URL: {opened}"
        assert clip_written is None, f"Clipboard must NOT be touched for EN (no EN edits), got: {clip_written!r}"
        # UK edit must survive the language switch untouched.
        assert page.evaluate("previewState.edits.uk[0]") == "UK_ONLY_EDIT"

    def test_overlay_reflects_edited_text_during_playback(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        # Overwrite the edit text.
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'Відредагований субтитр';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        # Drive the player timeupdate to re-render overlay.
        _seek_with_srt(page, 3)
        overlay = page.evaluate("document.getElementById('subtitle-overlay').textContent")
        assert overlay == "Відредагований субтитр"

    def test_overlay_falls_back_to_original_when_edit_reverted(self, server, page):
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'Перший субтитр';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        _seek_with_srt(page, 3)
        overlay = page.evaluate("document.getElementById('subtitle-overlay').textContent")
        assert overlay == "Перший субтитр"

    # Failed twice in a week, only in WebKit on CI, never locally: the dialog
    # did not show. A failure names the page's state, so the next one says
    # whether the click reached the button and what the store held.
    CLEAR_ALL_EVENT_LOG = """window.__clearAllEvents = ['load:' + Math.round(performance.now())];
    ['pointerdown', 'mousedown', 'focusout', 'mouseup', 'click'].forEach((type) =>
      document.addEventListener(type, (e) => {
        window.__clearAllEvents.push([type, e.target.id || String(e.target.className || e.target.tagName),
          Math.round(performance.now())].join(':'));
      }, true));"""

    def _clear_all_snapshot(self, page):
        return page.evaluate("""() => {
          const btn = document.getElementById('btn-clear-all');
          const r = btn.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          const active = document.activeElement;
          return JSON.stringify({
            mode: previewState.mode, lang: previewState.srtLang, edits: previewState.edits,
            button: {display: btn.style.display, text: btn.textContent, rect: [r.x, r.y, r.width, r.height].map(Math.round)},
            hit: hit && (hit.id || String(hit.className)),
            active: active && (active.id || String(active.className)),
            modals: document.querySelectorAll('.sy-modal').length,
            toasts: [...document.querySelectorAll('.sy-toast')].map((t) => t.textContent),
            visibility: document.visibilityState, hasFocus: document.hasFocus(), now: Math.round(performance.now()),
            events: window.__clearAllEvents || [],
          });
        }""")

    def test_clear_all_edit_mode(self, server, page):
        page.add_init_script(self.CLEAR_ALL_EVENT_LOG)
        _goto_preview_video(page, server)
        self._switch_to_edit(page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'X';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        before_click = self._clear_all_snapshot(page)
        page.click("#btn-clear-all")
        try:
            spa_confirm_accept(page)
        except PlaywrightTimeoutError:
            pytest.fail(
                f"clear all showed no dialog; before the click: {before_click}; after: {self._clear_all_snapshot(page)}"
            )
        count = page.locator(".edit-item").count()
        assert count == 0
        canon = page.evaluate(f"JSON.parse(localStorage.getItem('{CANON_UK_KEY}') || 'null') || {{}}")
        assert canon == {}


def _seek_with_srt(page, sec):
    """Mark and Edit act on the loaded SRT and on the time the overlay loop
    last read; both land after the player shows, later still on a loaded runner."""
    page.wait_for_function("() => previewState.subtitles.length > 0")
    drawn_at(page, sec)


class TestIndexSingleLink:
    def test_single_preview_link_per_talk(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        # Test-Talk has 2 videos but we want a single preview entry.
        links = page.locator(".talk-item").first.locator(".preview-link").count()
        assert links == 1, f"expected 1 preview link, got {links}"

    def test_preview_link_points_to_first_video(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        href = page.locator(".talk-item").first.locator(".preview-link").get_attribute("href")
        assert href == "#/preview/2001-01-01_Test-Talk/Test-Video"


class TestSubtitleLangPerTalk:
    """Subtitle language choice is persisted per-talk, not per-video."""

    def test_lang_choice_saved_per_talk(self, server, page):
        # Seed availability of both uk and en for Test-Talk via manifest — the
        # default Test-Video only advertises uk in the fixture, so we flip via
        # the setter directly and then assert the new per-talk key.
        page.goto(f"{server}/index.html?_=1#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function(
            "() => window.previewState && window.previewState.videoSlug === 'Test-Video'",
            timeout=10000,
        )
        page.evaluate("localStorage.setItem('sy_srt_lang_2001-01-01_Test-Talk', 'uk')")
        # Navigate to second video of the same talk — it should pick up the
        # per-talk saved lang without needing a video-specific entry.
        page.goto(f"{server}/index.html?_=2#/preview/2001-01-01_Test-Talk/Test-Video-2")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function(
            "() => window.previewState && window.previewState.videoSlug === 'Test-Video-2'",
            timeout=10000,
        )
        lang = page.evaluate("window.previewState && window.previewState.srtLang")
        assert lang == "uk"

    def test_legacy_per_video_key_ignored(self, server, page):
        # Legacy per-video keys from before the per-talk change should not
        # leak into the new per-talk default behavior. We seed a legacy key
        # and expect it to be ignored (no crash, no false positive).
        page.add_init_script("localStorage.setItem('sy_srt_lang_2001-01-01_Test-Talk_Test-Video', 'xx')")
        page.goto(f"{server}/index.html?_=3#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function(
            "() => window.previewState && window.previewState.videoSlug === 'Test-Video'",
            timeout=10000,
        )
        lang = page.evaluate("window.previewState && window.previewState.srtLang")
        # Only uk is available in the fixture — defaults to uk, legacy ignored.
        assert lang == "uk"


class TestReviewSrtLangDropdowns:
    """Review SRT mode: left dropdown shows the source languages,
    right dropdown shows final/ languages, choices are persisted."""

    MULTI_SRC_TREE = {
        "sha": "test-multi-src",
        "tree": [
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/final/uk.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/final/en.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/en.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/hi.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/whisper.json", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/final/uk.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/source/en.srt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/Test-Video-2/source/whisper.json", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/meta.yaml", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/review_report.md", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/transcript_en.txt", "type": "blob"},
            {"path": "talks/2001-01-01_Test-Talk/transcript_uk.txt", "type": "blob"},
        ],
    }

    def _install_tree(self, page):
        page.unroute("**/api.github.com/**")
        page.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"test-etag-multi-src"'},
                body=json.dumps(self.MULTI_SRC_TREE),
            ),
        )

    def _goto_review_srt(self, server, page):
        self._install_tree(page)
        goto_spa(page, server)
        page.evaluate("localStorage.setItem('sy_expert_mode', '1'); expertMode = true; applyExpertMode();")
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_function("() => document.getElementById('review-status').style.display === 'none'")

    def test_manifest_has_src_srt_langs(self, server, page):
        """buildManifest should populate _srcSrtLangs from source/*.srt."""
        self._install_tree(page)
        goto_spa(page, server)
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)
        src_langs = page.evaluate(
            "manifest.talks.find(t => t.id === '2001-01-01_Test-Talk')._srcSrtLangs['Test-Video']"
        )
        assert sorted(src_langs) == ["en", "hi"]

    def test_manifest_has_final_srt_langs(self, server, page):
        """buildManifest should populate _srtLangs from final/*.srt."""
        self._install_tree(page)
        goto_spa(page, server)
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)
        final_langs = page.evaluate("manifest.talks.find(t => t.id === '2001-01-01_Test-Talk')._srtLangs['Test-Video']")
        assert sorted(final_langs) == ["en", "uk"]

    def test_left_dropdown_shows_source_langs(self, server, page):
        """Left column dropdown should list source/ languages."""
        self._goto_review_srt(server, page)
        page.evaluate("SPA.toggleTranscriptDropdown('left')")
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        texts = [el.text_content() for el in page.locator("#transcript-dropdown-left div").all()]
        assert len(texts) == 2
        assert "English" in texts
        assert "Hindi" in texts

    def test_right_dropdown_shows_final_langs(self, server, page):
        """Right column dropdown should list final/ languages."""
        self._goto_review_srt(server, page)
        page.evaluate("SPA.toggleTranscriptDropdown('right')")
        page.wait_for_selector("#transcript-dropdown-right.open", timeout=5000)
        texts = [el.text_content() for el in page.locator("#transcript-dropdown-right div").all()]
        assert len(texts) == 2
        assert "English" in texts
        assert "Ukrainian" in texts

    def test_srt_lang_choice_persisted(self, server, page):
        """switchSrtLang should save choice to localStorage."""
        self._goto_review_srt(server, page)
        page.evaluate("SPA.switchSrtLang('right', 'en')")
        page.wait_for_function("() => document.getElementById('review-status').style.display === 'none'")
        saved = page.evaluate("localStorage.getItem('sy_review_srt_right_2001-01-01_Test-Talk')")
        assert saved == "en"

    def test_srt_lang_choice_restored(self, server, page):
        """Saved SRT lang should be restored on re-entering SRT mode."""
        self._goto_review_srt(server, page)
        page.evaluate("localStorage.setItem('sy_review_srt_right_2001-01-01_Test-Talk', 'en')")
        # Re-enter SRT mode
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_timeout(500)
        lang = page.evaluate("reviewState.srtRightLang")
        assert lang == "en"

    def test_default_langs_without_saved(self, server, page):
        """Without saved choice, left defaults to en, right to uk."""
        self._goto_review_srt(server, page)
        assert page.evaluate("reviewState.srtLeftLang") == "en"
        assert page.evaluate("reviewState.srtRightLang") == "uk"


class TestReviewSrtLeftColumnPrefersFinal:
    """The left column reads the corrected final/<lang>.srt when the video has
    one, else the downloaded source/<lang>.srt — the same choice
    tools/srt_utils.timing_en_srt makes for the build."""

    TALK = "2001-01-01_Test-Talk"
    COMMIT = "c" * 40
    FINAL_EN_SHA = "f" * 40
    SOURCE_EN_SHA = "5" * 40

    BOTH = "Both"
    FINAL_ONLY = "Final-Only"
    SOURCE_ONLY = "Source-Only"
    HINDI_FINAL_ONLY = "Hindi-Final-Only"
    HINDI_FINAL_ENGLISH_SOURCE = "Hindi-Final-English-Source"

    CORRECTED_EN_SRT = "1\n00:00:01,000 --> 00:00:04,000\nCorrected English block\n"
    CORRECTED_HI_SRT = "1\n00:00:01,000 --> 00:00:04,000\nCorrected Hindi block\n"

    @classmethod
    def _tree(cls):
        def blob(path, sha=None):
            entry = {"path": f"talks/{cls.TALK}/{path}", "type": "blob"}
            if sha:
                entry["sha"] = sha
            return entry

        return {
            "sha": cls.COMMIT,
            "tree": [
                blob(f"{cls.BOTH}/final/en.srt", cls.FINAL_EN_SHA),
                blob(f"{cls.BOTH}/final/uk.srt"),
                blob(f"{cls.BOTH}/source/en.srt", cls.SOURCE_EN_SHA),
                blob(f"{cls.FINAL_ONLY}/final/en.srt", cls.FINAL_EN_SHA),
                blob(f"{cls.FINAL_ONLY}/final/uk.srt"),
                blob(f"{cls.SOURCE_ONLY}/final/uk.srt"),
                blob(f"{cls.SOURCE_ONLY}/source/en.srt", cls.SOURCE_EN_SHA),
                blob(f"{cls.HINDI_FINAL_ONLY}/final/hi.srt"),
                blob(f"{cls.HINDI_FINAL_ONLY}/final/uk.srt"),
                blob(f"{cls.HINDI_FINAL_ENGLISH_SOURCE}/final/hi.srt"),
                blob(f"{cls.HINDI_FINAL_ENGLISH_SOURCE}/final/uk.srt"),
                blob(f"{cls.HINDI_FINAL_ENGLISH_SOURCE}/source/en.srt"),
                blob("meta.yaml"),
                blob("transcript_en.txt"),
                blob("transcript_uk.txt"),
            ],
        }

    def _open_srt_review(self, server, page, video):
        en_requests = []

        def serve_en(route):
            url = route.request.url
            en_requests.append(url)
            body = self.CORRECTED_EN_SRT if "/final/en.srt" in url else SAMPLE_EN_SRT
            route.fulfill(status=200, content_type="text/plain", body=body)

        page.unroute("**/api.github.com/**")
        page.route(
            "**/api.github.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="application/json",
                headers={"ETag": '"test-etag-left-final"'},
                body=json.dumps(self._tree()),
            ),
        )
        page.route("**/raw.githubusercontent.com/**/en.srt*", serve_en)
        page.route(
            "**/raw.githubusercontent.com/**/hi.srt*",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=self.CORRECTED_HI_SRT),
        )
        page.route(
            "**/raw.githubusercontent.com/**/uk.srt*",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_SRT),
        )
        goto_spa(page, server)
        page.evaluate("localStorage.setItem('sy_expert_mode', '1'); expertMode = true; applyExpertMode();")
        page.evaluate(f"location.hash = '#/review/{self.TALK}'")
        page.wait_for_function("() => document.querySelectorAll('.cell').length > 0", timeout=10000)
        page.evaluate(f"SPA.switchReviewMode('srt', '{video}')")
        page.wait_for_function(
            "() => reviewState.mode === 'srt' && reviewState.alignedRows && reviewState.alignedRows.length > 0",
            timeout=10000,
        )
        return en_requests

    def _left_text(self, page):
        return " ".join(page.evaluate("reviewState.leftParas"))

    def _left_header(self, page):
        return page.evaluate("document.getElementById('col-header-left').firstChild.textContent")

    def test_left_header_names_final_when_the_corrected_file_is_shown(self, server, page):
        self._open_srt_review(server, page, self.BOTH)
        assert self._left_header(page) == "English (final) \u25be"

    def test_left_header_names_final_for_a_video_with_only_a_corrected_file(self, server, page):
        self._open_srt_review(server, page, self.FINAL_ONLY)
        assert self._left_header(page) == "English (final) \u25be"

    def test_left_header_names_source_when_the_download_is_shown(self, server, page):
        self._open_srt_review(server, page, self.SOURCE_ONLY)
        assert self._left_header(page) == "English (source) \u25be"

    def test_left_header_follows_the_folder_across_a_language_switch(self, server, page):
        self._open_srt_review(server, page, self.HINDI_FINAL_ENGLISH_SOURCE)
        assert self._left_header(page) == "English (source) \u25be"
        page.evaluate("SPA.switchSrtLang('left', 'hi')")
        page.wait_for_function("() => reviewState.srtLeftLang === 'hi'", timeout=10000)
        assert self._left_header(page) == "Hindi (final) \u25be"
        page.evaluate("SPA.switchSrtLang('left', 'en')")
        page.wait_for_function("() => reviewState.srtLeftLang === 'en'", timeout=10000)
        assert self._left_header(page) == "English (source) \u25be"

    def test_corrected_file_is_shown_instead_of_the_download(self, server, page):
        requests = self._open_srt_review(server, page, self.BOTH)
        assert "Corrected English block" in self._left_text(page)
        assert "First subtitle block" not in self._left_text(page)
        assert requests == [
            f"https://raw.githubusercontent.com/sy-tools/sy-subtitles/{self.COMMIT}"
            f"/talks/{self.TALK}/{self.BOTH}/final/en.srt?v={self.FINAL_EN_SHA}"
        ]

    def test_video_with_only_a_corrected_file_has_an_english_column(self, server, page):
        requests = self._open_srt_review(server, page, self.FINAL_ONLY)
        assert "Corrected English block" in self._left_text(page)
        assert len(requests) == 1 and f"/{self.FINAL_ONLY}/final/en.srt?v={self.FINAL_EN_SHA}" in requests[0]

    def test_video_without_a_corrected_file_still_reads_the_download(self, server, page):
        requests = self._open_srt_review(server, page, self.SOURCE_ONLY)
        assert "First subtitle block" in self._left_text(page)
        assert len(requests) == 1 and f"/{self.SOURCE_ONLY}/source/en.srt?v={self.SOURCE_EN_SHA}" in requests[0]

    def test_language_switch_reloads_the_corrected_file(self, server, page):
        requests = self._open_srt_review(server, page, self.BOTH)
        del requests[:]
        page.evaluate("SPA.switchSrtLang('left', 'en')")
        page.wait_for_function("() => document.getElementById('review-status').style.display === 'none'", timeout=10000)
        assert len(requests) == 1 and f"/{self.BOTH}/final/en.srt?v={self.FINAL_EN_SHA}" in requests[0]
        assert "Corrected English block" in self._left_text(page)

    def test_translation_in_final_is_not_offered_as_a_source_language(self, server, page):
        self._open_srt_review(server, page, self.BOTH)
        assert page.evaluate(f"reviewSourceSrtLangs(reviewState.talk, '{self.BOTH}')") == ["en"]
        assert page.evaluate("reviewState.srtLeftLang") == "en"
        assert page.evaluate("reviewState.srtRightLang") == "uk"

    def test_corrected_file_in_the_only_source_language_fills_the_left_column(self, server, page):
        self._open_srt_review(server, page, self.HINDI_FINAL_ONLY)
        assert page.evaluate("reviewState.srtLeftLang") == "hi"
        assert "Corrected Hindi block" in self._left_text(page)

    def test_left_dropdown_lists_a_language_found_only_in_final(self, server, page):
        self._open_srt_review(server, page, self.HINDI_FINAL_ENGLISH_SOURCE)
        page.evaluate("SPA.toggleTranscriptDropdown('left')")
        page.wait_for_selector("#transcript-dropdown-left.open", timeout=5000)
        offered = [el.text_content() for el in page.locator("#transcript-dropdown-left div").all()]
        assert offered == ["English", "Hindi"]


class TestIndexFilterPersistence:
    """Active filter on the index is persisted separately for normal and
    expert mode so each mode recalls its own last choice."""

    def test_normal_mode_filter_persisted(self, server, page):
        page.add_init_script("localStorage.setItem('sy_expert_mode', '0');")
        goto_spa(page, server)
        page.wait_for_selector(".stat-card", timeout=10000)
        # Click the "in-review" stat card to change the filter (valid in normal mode).
        page.click('.stat-card[data-filter="in-review"]')
        page.wait_for_timeout(50)
        saved = page.evaluate("localStorage.getItem('sy_filter_normal')")
        assert saved == "in-review"
        # Reload and verify — the active stat card should match on rehydration.
        goto_spa(page, server)
        page.wait_for_selector(".stat-card.active", timeout=10000)
        active = page.evaluate(
            "document.querySelector('.stat-card.active') && document.querySelector('.stat-card.active').dataset.filter"
        )
        assert active == "in-review"

    def test_expert_mode_filter_persisted_separately(self, server, page):
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.click('.stat-card[data-filter="in-review"]')
        page.wait_for_timeout(50)
        assert page.evaluate("localStorage.getItem('sy_filter_expert')") == "in-review"
        # Normal-mode filter key must be untouched by expert-mode clicks.
        assert page.evaluate("localStorage.getItem('sy_filter_normal')") in (None, "needs-review")

    def test_toggle_expert_switches_filter_to_saved(self, server, page):
        page.add_init_script(
            "localStorage.setItem('sy_expert_mode', '0');"
            "localStorage.setItem('sy_filter_normal', 'in-review');"
            "localStorage.setItem('sy_filter_expert', 'approved');"
        )
        goto_spa(page, server)
        page.wait_for_selector(".stat-card.active", timeout=10000)
        active = page.evaluate("document.querySelector('.stat-card.active').dataset.filter")
        assert active == "in-review"
        # Toggle to expert mode — filter should switch to the expert saved value.
        page.evaluate("SPA.toggleExpert()")
        page.wait_for_timeout(50)
        active = page.evaluate("document.querySelector('.stat-card.active').dataset.filter")
        assert active == "approved"


class TestIndexRemembersLastVideo:
    def test_last_viewed_video_saved_on_preview(self, server, page):
        _goto_preview_video(page, server, "Test-Video-2")
        saved = page.evaluate("localStorage.getItem('sy_last_video_2001-01-01_Test-Talk')")
        assert saved == "Test-Video-2"

    def test_index_link_targets_last_viewed_video(self, server, page):
        page.add_init_script("localStorage.setItem('sy_last_video_2001-01-01_Test-Talk', 'Test-Video-2')")
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        href = page.locator(".talk-item").first.locator(".preview-link").get_attribute("href")
        assert href == "#/preview/2001-01-01_Test-Talk/Test-Video-2"

    def test_index_link_falls_back_to_first_video_when_last_invalid(self, server, page):
        page.add_init_script("localStorage.setItem('sy_last_video_2001-01-01_Test-Talk', 'Nope-Does-Not-Exist')")
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        href = page.locator(".talk-item").first.locator(".preview-link").get_attribute("href")
        assert href == "#/preview/2001-01-01_Test-Talk/Test-Video"


class TestPreviewVideoSwitcher:
    def test_switcher_visible_for_multi_video(self, server, page):
        _goto_preview_video(page, server)
        visible = page.locator("#preview-video-select").is_visible()
        assert visible is True

    def test_switcher_changes_route(self, server, page):
        _goto_preview_video(page, server)
        page.select_option("#preview-video-select", "Test-Video-2")
        page.wait_for_url(re.compile("Test-Video-2"))
        assert "Test-Video-2" in page.url


class TestPreviewMarkerIssueAndCopy:
    """Coverage for the 'Copy all' and marker-mode 'Create issue' buttons.

    These verify that the *content* handed to clipboard/window.open is correct,
    not just that the buttons render. Gaps in this area previously let broken
    markdown tables or wrong file paths slip through silently."""

    def _seed_markers(self, page):
        # Markers live in marker mode; edit is the default now, so switch first.
        page.click('.preview-mode-toggle [data-mode="marker"]')
        page.wait_for_timeout(50)
        page.evaluate(
            """
            previewState.markers = [
              { time: 2, tc: '00:00:02', text: 'Перший субтитр', comment: 'timing off' },
              { time: 7, tc: '00:00:07', text: 'Другий субтитр', comment: '' }
            ];
            savePreviewState();
            renderMarkers();
            updateClearBtn();
            """
        )

    def test_copy_all_puts_markdown_markers_on_clipboard(self, server, page):
        """#btn-copy-all must copy a markdown bullet list: `- **{tc}** {text} — _{comment}_`.
        Empty comments must NOT produce a trailing em-dash."""
        _goto_preview_video(page, server)
        self._seed_markers(page)
        page.evaluate(
            """
            window._clipText = '';
            navigator.clipboard.writeText = function(t) {
              window._clipText = t; return Promise.resolve();
            };
            """
        )
        page.click("#btn-copy-all")
        page.wait_for_timeout(150)
        clip = page.evaluate("window._clipText || ''")
        assert clip.startswith("# "), f"expected title header, got: {clip[:200]}"
        # Both marker timestamps and texts present.
        assert "**00:00:02**" in clip and "Перший субтитр" in clip, clip[:500]
        assert "**00:00:07**" in clip and "Другий субтитр" in clip, clip[:500]
        # Commented marker → em-dash italic suffix.
        assert "— _timing off_" in clip, clip[:500]
        # Empty-comment marker must NOT carry an em-dash / italic block.
        second = next(line for line in clip.splitlines() if "Другий субтитр" in line)
        assert "—" not in second and "_" not in second, f"stray comment suffix: {second!r}"

    def test_create_issue_marker_mode_body_contains_markers_table(self, server, page):
        """SPA.createPreviewIssue() in marker mode must build a GitHub issues/new URL
        whose body has the SRT path, a `### Markers` table with `| Time | Subtitle | Comment |`
        header, and a row per marker — including an empty comment cell. It must NOT
        leak the edit-mode `Suggested edits` section."""
        _goto_preview_video(page, server)
        self._seed_markers(page)
        page.evaluate(
            "window._openedUrl = null;"
            " window.open = function(u) { window._openedUrl = u; };"
            " navigator.clipboard.writeText = function() { return Promise.resolve(); };"
            " window.alert = function() {};"
        )
        page.evaluate("SPA.createPreviewIssue()")
        page.wait_for_timeout(200)
        url = page.evaluate("window._openedUrl || ''")
        body = unquote(url)
        assert "/issues/new" in url, url[:300]
        assert "labels=review:pending" in url, url[:300]
        assert "Test-Video/final/uk.srt" in body, body[:500]
        assert "### Markers" in body, body[:600]
        assert "| Time | Subtitle | Comment |" in body, body[:600]
        assert "| 00:00:02 | Перший субтитр | timing off |" in body, body[:600]
        assert "| 00:00:07 | Другий субтитр |  |" in body, body[:600]
        assert "Suggested edits" not in body, f"marker body leaked edits section: {body[:500]}"


def sign_in_as_writer(page):
    """The add page shows its form only to a session with write access."""
    page.add_init_script(
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'}));"
    )
    page.route(
        "**/api.github.com/repos/*/*",
        lambda route: route.fulfill(
            status=200, content_type="application/json", body=json.dumps({"permissions": {"push": True}})
        ),
    )


# Records what the add form would commit, and never answers, so the page stays put.
CAPTURE_SUBMIT = (
    "window._submitted = [];"
    " window.submitFilesPr = function(api, token, opts) { window._submitted.push(opts); return new Promise(function() {}); };"
    " window.alert = function() {};"
)
CAPTURE_SUBMIT_JS = "() => { " + CAPTURE_SUBMIT + " }"


class TestAddTalkForm:
    """E2E coverage for the 'Create PR' (Add Talk) button: what the form
    commits, checked at runtime rather than through the yaml builder alone."""

    ADD_DATA = {
        "t": "My Test Talk",
        "d": "2020-05-05",
        "u": "https://www.amruta.org/2020/05/05/my-test-talk/",
        "loc": "Test City",
        "v": [{"id": "1234", "h": "abcd"}],
        "tx": "Intro line. Second line of transcript body.",
    }

    def _open_add_form(self, page, server, transcript=None):
        data = dict(self.ADD_DATA)
        if transcript is not None:
            data["tx"] = transcript
        encoded = quote(json.dumps(data), safe="")
        sign_in_as_writer(page)
        page.goto(
            f"{server}{SPA_URL}#/add?data={encoded}", referer="https://www.amruta.org/"
        )  # as the bookmark opens it
        page.wait_for_selector("#add-form", state="visible", timeout=5000)
        page.wait_for_function("() => addTalkIndexPending === false")

    def test_form_prefilled_from_bookmarklet_data(self, server, page):
        self._open_add_form(page, server)
        assert page.input_value("#add-title") == "My Test Talk"
        assert page.input_value("#add-date") == "2020-05-05"
        assert "amruta.org" in page.input_value("#add-url")
        assert page.input_value("#add-location") == "Test City"

    def test_preview_yaml_contains_expected_fields(self, server, page):
        self._open_add_form(page, server)
        yaml_text = page.locator("#add-preview").text_content()
        assert "title: 'My Test Talk'" in yaml_text
        assert "date: '2020-05-05'" in yaml_text
        # Free-text scalars are single-quoted so a colon can't corrupt the YAML.
        assert "location: 'Test City'" in yaml_text
        assert "amruta_url: 'https://www.amruta.org/" in yaml_text
        assert "language: en" in yaml_text
        assert "videos:" in yaml_text
        # Link stored obfuscated as video_ref — no plaintext vimeo in the preview.
        assert "vimeo_url" not in yaml_text
        ref = re.search(r"video_ref: (r1\S+)", yaml_text).group(1)
        assert decode_video_ref(ref) == "https://vimeo.com/1234/abcd"
        assert "transcript_en_base64: |" in yaml_text
        # The preview must be valid YAML — this is the exact path the pipeline's
        # yaml.safe_load takes; substring checks alone would miss a quoting bug.
        parsed = yaml.safe_load(yaml_text)
        assert parsed["location"] == "Test City"

    def test_preview_yaml_valid_when_fields_contain_colons(self, server, page):
        """Regression (sy-tools/sy-subtitles#293): a colon in a video title —
        e.g. "Guru Puja Talk: Gurus Who Belong To The Collective" — was emitted
        unquoted and produced YAML that failed yaml.safe_load ("mapping values
        are not allowed here"), breaking the new-talk `detect` job. Drive the
        real form with colons in the talk title, location, and a video title,
        then assert the preview parses and every value round-trips intact."""
        data = {
            "t": "Guru Puja: Gurus who belong to the collective",
            "d": "1993-07-04",
            "u": "https://www.amruta.org/1993/07/04/guru-puja-1993/",
            "loc": "Public Program: Cabella Ligure",
            "v": [
                {"id": "666666666", "h": "ffffffffff", "l": "Guru Puja"},
                {
                    "id": "555555555",
                    "h": "eeeeeeeeee",
                    "l": "Guru Puja Talk: Gurus Who Belong To The Collective",
                },
            ],
            "tx": "He said 100% & it's done.",
        }
        encoded = quote(json.dumps(data), safe="")
        sign_in_as_writer(page)
        page.goto(f"{server}{SPA_URL}#/add?data={encoded}")
        page.wait_for_selector("#add-form", state="visible", timeout=5000)
        page.wait_for_function("() => addTalkIndexPending === false")

        yaml_text = page.locator("#add-preview").text_content()
        # The colon-bearing video title must be quoted in the rendered preview.
        assert "title: 'Guru Puja Talk: Gurus Who Belong To The Collective'" in yaml_text, yaml_text

        # Parsing is the real contract — this is what the pipeline runs.
        parsed = yaml.safe_load(yaml_text)
        assert parsed["title"] == "Guru Puja: Gurus who belong to the collective"
        assert parsed["location"] == "Public Program: Cabella Ligure"
        assert [v["title"] for v in parsed["videos"]] == [
            "Guru Puja",
            "Guru Puja Talk: Gurus Who Belong To The Collective",
        ]

    def test_create_pr_commits_the_meta_yaml(self, server, page):
        self._open_add_form(page, server)
        page.evaluate(CAPTURE_SUBMIT_JS)
        page.evaluate("SPA.submitAddTalk()")
        opts = page.evaluate("window._submitted[0]")
        # Filename from slugify("My Test Talk") → "My-Test-Talk".
        [file] = opts["files"]
        assert file["path"] == "talks/2020-05-05_My-Test-Talk/meta.yaml"
        assert opts["commitMessage"] == "Add My Test Talk"
        meta = file["content"]
        assert "title: 'My Test Talk'" in meta, meta[:400]
        assert "date: '2020-05-05'" in meta, meta[:400]
        assert "vimeo_url" not in meta, meta[:400]
        ref = re.search(r"video_ref: (r1\S+)", meta).group(1)
        assert decode_video_ref(ref) == "https://vimeo.com/1234/abcd", meta[:400]
        assert "transcript_en_base64: |" in meta, meta[:400]
        assert "language: en" in meta, meta[:400]
        assert self.ADD_DATA["u"] in opts["prBody"]

    def test_create_pr_submit_via_real_form_submit(self, server, page):
        """Clicking the actual <button type="submit">Create PR</button> must
        submit the same (not just calling SPA.submitAddTalk() manually)."""
        self._open_add_form(page, server)
        page.evaluate(CAPTURE_SUBMIT_JS)
        page.click('#add-form button[type="submit"]')
        page.wait_for_function("() => window._submitted.length === 1")
        assert page.evaluate("window._submitted[0].files[0].path") == "talks/2020-05-05_My-Test-Talk/meta.yaml"


@pytest.mark.third_party_page
class TestBookmarkletExtraction:
    """E2E for the add-talk bookmarklet's page scraping.

    The scraping logic lives in site/js/bookmarklet.js. The saved bookmark is a
    thin loader that injects that file from the deployed site; on an amruta.org
    talk page it reads the DOM and opens the SPA with the extracted payload.
    The extraction had no test before (the 'real amruta parsing' suite asserts
    pre-parsed JSON, not the live code), so a selector that silently stopped
    matching a page shape would ship unnoticed — exactly what surfaced on the
    Christmas Puja 1998 talk (empty location / video titles / transcript).

    These tests load the exact shipped bookmarklet.js and run its
    extractAmrutaTalk against a saved fixture, locking in the DOM structures
    its selectors depend on."""

    FIXTURE = Path(__file__).parent / "fixtures" / "amruta_christmas_puja_1998.html"
    BOOKMARKLET_JS = Path(__file__).parent.parent / "site" / "js" / "bookmarklet.js"

    def _run_bookmarklet(self, page):
        """Load the shipped scraper (site/js/bookmarklet.js) into the page and
        return extractAmrutaTalk(document) — the exact payload the loader
        bookmarklet would hand to the SPA.

        eval() is intentional: it loads our own shipped source into a throwaway
        test page (no untrusted input). The file's auto-open branch is inert
        here — document.currentScript is null under eval — so we call
        extractAmrutaTalk directly and assert its payload."""
        js = self.BOOKMARKLET_JS.read_text()
        return page.evaluate(
            "(src) => { eval(src); return window.extractAmrutaTalk(document); }",
            js,
        )

    def test_fixture_exists(self):
        assert self.FIXTURE.exists(), f"missing fixture: {self.FIXTURE}"
        assert self.BOOKMARKLET_JS.exists(), f"missing scraper: {self.BOOKMARKLET_JS}"

    def test_loader_path_injects_scraper_and_opens_spa(self, browser, server):
        """Full production path: inject bookmarklet.js as a real <script> (as
        the loader bookmarklet does) and confirm it scrapes the page and opens
        the SPA add view. Exercises the auto-open branch + SPA-base derivation
        from document.currentScript.src — which the direct extractAmrutaTalk
        call cannot cover."""
        ctx = browser.new_context()
        try:
            pg = ctx.new_page()
            # A same-origin host for the injected <script>, and nothing more: the
            # SPA would boot here, and Firefox holds set_content's load behind
            # whatever it still has in flight, sometimes past the timeout.
            pg.goto(f"{server}/js/bookmarklet.js")
            pg.set_content(
                '<div class="entry-content"><p>A paragraph with plenty of words so it is kept by the scraper.</p></div>'
            )
            pg.evaluate("() => { window.__opened = null; window.open = (u) => { window.__opened = u; }; }")
            pg.add_script_tag(url=f"{server}/js/bookmarklet.js")
            opened = pg.evaluate("() => window.__opened")
        finally:
            ctx.close()

        assert opened, "bookmarklet.js did not call window.open when injected"
        assert "/index.html#/add?data=" in opened, opened
        data = json.loads(unquote(opened.split("#/add?data=", 1)[1]))
        assert data["tx"] == "A paragraph with plenty of words so it is kept by the scraper."

    def test_extracts_nonempty_fields_from_real_page(self, browser):
        ctx = browser.new_context()
        try:
            pg = ctx.new_page()
            pg.goto(self.FIXTURE.as_uri())
            data = self._run_bookmarklet(pg)
        finally:
            ctx.close()

        # Talk title (h1.entry-title).
        assert data["t"] == "Christmas Puja: Become Thoughtlessly Aware", data["t"]
        # Location — the line before "Talk Language:" in the .entry-content h4.
        # This was reported empty; guard it explicitly.
        assert data["loc"] == "Ganapatipule (India)", repr(data["loc"])
        # Both video titles (from .video-meta-info), each with a vimeo id+hash.
        assert [v["l"] for v in data["v"]] == [
            "Christmas Puja",
            "Christmas Puja Talk",
        ], data["v"]
        assert all(v["id"] and v["h"] for v in data["v"]), data["v"]
        # Transcript (.entry-content paragraphs) — non-empty and real content.
        assert len(data["tx"]) > 1000, len(data["tx"])
        assert "Christ was born" in data["tx"], data["tx"][:200]

    YT_FIXTURE = Path(__file__).parent / "fixtures" / "amruta_youtube_videos.html"

    def test_extracts_youtube_videos_with_drive_mirrors(self, browser):
        """amruta.org moved from Vimeo to YouTube. Video 1 of the (synthetic)
        fixture plays through a Bunny iframe and names its YouTube id only in
        the details block; video 2 plays through .youtube-player and has no
        Bunny copy. Both come out as YouTube videos with their two MP4 Drive
        mirrors — the MPG links are left behind — and video 1 with its Bunny
        id. Video 3 has no MP4 link, so its two MPG links are kept, the main
        server first though the page lists Server 2 first."""
        ctx = browser.new_context()
        try:
            pg = ctx.new_page()
            pg.goto(self.YT_FIXTURE.as_uri())
            data = self._run_bookmarklet(pg)
        finally:
            ctx.close()

        assert data["v"] == [
            {
                "p": "yt",
                "id": "AbCdEfGhIjK",
                "gd": ["1Syntheticdriveid00abcdefghijklmn", "1Syntheticdriveid01abcdefghijklmn"],
                "bn": "123456/0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
                "l": "Bhoomi Devi Puja Talk",
            },
            {
                "p": "yt",
                "id": "ZyXwVuTsRqP",
                "gd": ["1Syntheticdriveid04abcdefghijklmn", "1Syntheticdriveid05abcdefghijklmn"],
                "l": "Bhoomi Devi Puja",
            },
            {
                "p": "yt",
                "id": "QwErTyUiOpA",
                "gd": ["1Syntheticdriveid08abcdefghijklmn", "1Syntheticdriveid09abcdefghijklmn"],
                "l": "Bhoomi Devi Puja Aarti",
            },
        ], data["v"]
        assert "mediadelivery" not in json.dumps(data)
        assert data["t"] == "Shri Bhoomi Devi Puja"
        assert data["tx"].endswith("May God bless you."), data["tx"][-80:]

    def _videos_of(self, browser, body):
        ctx = browser.new_context()
        try:
            pg = ctx.new_page()
            pg.set_content('<div class="entry-content">' + body + "</div>")
            return self._run_bookmarklet(pg)["v"]
        finally:
            ctx.close()

    @staticmethod
    def _wrapper(inner, label="Some Puja"):
        return (
            '<div class="embedded-video-wrapper">'
            + inner
            + '<div class="video-meta-info">2001-01-01 '
            + label
            + ", Location, 60'</div></div>"
        )

    def test_youtube_id_source_order(self, browser):
        """.youtube-player[data-id], else the "Watch on YouTube" link, else the
        collapse-<id> suffix."""
        player = '<div class="youtube-player" data-id="AAAAAAAAAAA"></div>'
        link = '<a href="https://www.youtube.com/watch?v=BBBBBBBBBBB" title="Watch on YouTube">Watch</a>'
        collapse = '<div id="collapse-CCCCCCCCCCC"></div>'
        w = self._wrapper
        v = self._videos_of(browser, w(collapse + link + player) + w(collapse + link) + w(collapse))
        assert [x["id"] for x in v] == ["AAAAAAAAAAA", "BBBBBBBBBBB", "CCCCCCCCCCC"], v
        assert all(x["p"] == "yt" and x["gd"] == [] for x in v), v

    def test_vimeo_wrapper_keeps_the_vimeo_payload(self, browser):
        """A wrapper with a Vimeo iframe stays {id, h, l} — no provider tag —
        even next to YouTube and Drive links, and beside a YouTube video."""
        vimeo = (
            '<iframe src="https://player.vimeo.com/video/111?h=abc"></iframe>'
            '<a href="https://youtu.be/AbCdEfGhIjK" title="Watch on YouTube">Watch</a>'
            '<a href="https://drive.google.com/file/d/1Syntheticdriveid00abcdefghijklmn/view"'
            ' title="Download MP4 (streaming quality)">MP4</a>'
        )
        yt = '<div class="youtube-player" data-id="ZyXwVuTsRqP"></div>'
        v = self._videos_of(browser, self._wrapper(vimeo, "Old Cut") + self._wrapper(yt, "New Cut"))
        assert v == [
            {"id": "111", "h": "abc", "l": "Old Cut"},
            {"p": "yt", "id": "ZyXwVuTsRqP", "gd": [], "l": "New Cut"},
        ], v

    def test_mp4_link_it_cannot_store_does_not_count_as_an_mp4(self, browser):
        """Same reading as tools/download.py: the MPG fallback is decided by
        the MP4 links that can be stored, not by their titles."""
        body = self._wrapper(
            '<div class="youtube-player" data-id="AbCdEfGhIjK"></div>'
            '<a href="https://drive.google.com/file/d/1Syntheticdriveid00abcdefghijklmn!/view"'
            ' title="Download MP4 (streaming quality)">MP4</a>'
            '<a href="https://drive.google.com/file/d/1Syntheticdriveid02abcdefghijklmn/view"'
            ' title="Download MPG (full quality)">MPG</a>'
        )
        assert self._videos_of(browser, body)[0]["gd"] == ["1Syntheticdriveid02abcdefghijklmn"]

    def test_wrapper_without_any_id_is_a_linkless_video(self, browser):
        """Neither a Vimeo iframe nor a YouTube id: the video is still listed,
        with no link, so the form shows a row to fill in by hand."""
        inner = (
            '<iframe src="https://iframe.mediadelivery.net/embed/000000/00000000-0000"></iframe>'
            '<div id="collapse-tooshort"></div>'
            '<a href="https://drive.google.com/file/d/1Syntheticdriveid00abcdefghijklmn/view"'
            ' title="Download MP4 (streaming quality)">MP4</a>'
        )
        v = self._videos_of(browser, self._wrapper(inner, "Mystery Puja"))
        assert v == [{"id": "", "h": "", "l": "Mystery Puja"}], v

    def test_add_form_stores_youtube_and_vimeo_rows(self, server, page):
        """Mixed talk through the real form: the YouTube row becomes an r2
        video_ref with its two media_refs, the Vimeo row an r1 video_ref, and a
        YouTube link typed over a scraped one loses the mirrors it never had."""
        payload = {
            "t": "Mixed Talk",
            "d": "1982-07-12",
            "u": "https://www.amruta.org/1982/07/12/mixed/",
            "v": [
                {
                    "p": "yt",
                    "id": "AbCdEfGhIjK",
                    "gd": ["1Syntheticdriveid00abcdefghijklmn", "1Syntheticdriveid01abcdefghijklmn"],
                    "l": "Bhoomi Devi Puja",
                },
                {"id": "123456", "h": "abcd", "l": "Bhoomi Devi Puja Talk"},
            ],
            "tx": "Some transcript.",
        }
        sign_in_as_writer(page)
        page.goto(
            f"{server}{SPA_URL}#/add?data={quote(json.dumps(payload), safe='')}", referer="https://www.amruta.org/"
        )
        page.wait_for_selector("#add-form", state="visible", timeout=5000)
        page.wait_for_function("() => addTalkIndexPending === false")
        meta = yaml.safe_load(page.locator("#add-preview").text_content())
        yt, vimeo = meta["videos"]
        assert yt["video_ref"].startswith("r2") and vimeo["video_ref"].startswith("r1"), meta["videos"]
        assert len(yt["media_refs"]) == 2 and all(r.startswith("r2") for r in yt["media_refs"])
        assert "media_refs" not in vimeo
        urls = page.eval_on_selector_all(".add-video-url", "els => els.map(e => e.value)")
        assert urls == ["https://www.youtube.com/watch?v=AbCdEfGhIjK", "https://vimeo.com/123456/abcd"]

        page.fill(".add-video-url >> nth=0", "https://youtu.be/ZyXwVuTsRqP")
        retyped = yaml.safe_load(page.locator("#add-preview").text_content())["videos"][0]
        assert retyped["video_ref"].startswith("r2") and "media_refs" not in retyped, retyped

    def test_add_form_blocks_submit_on_a_link_it_cannot_store(self, server, page):
        """Retyping a scraped YouTube row to a link the codec refuses (a
        /live/ link) used to throw inside the input handler: the preview kept
        the previous YAML and submit committed it — the OLD video_ref and
        media_refs. Now the row says what is wrong, the preview holds no YAML,
        and submit is refused until the link is one that can be stored."""
        payload = {
            "t": "Blocked Talk",
            "d": "1982-07-12",
            "u": "https://www.amruta.org/1982/07/12/blocked/",
            "v": [
                {
                    "p": "yt",
                    "id": "AbCdEfGhIjK",
                    "gd": ["1Syntheticdriveid00abcdefghijklmn", "1Syntheticdriveid01abcdefghijklmn"],
                    "l": "Bhoomi Devi Puja",
                },
                {"id": "123456", "h": "abcd", "l": "Bhoomi Devi Puja Talk"},
            ],
            "tx": "Some transcript.",
        }
        sign_in_as_writer(page)
        page.goto(
            f"{server}{SPA_URL}#/add?data={quote(json.dumps(payload), safe='')}", referer="https://www.amruta.org/"
        )
        page.wait_for_selector("#add-form", state="visible", timeout=5000)
        page.wait_for_function("() => addTalkIndexPending === false")
        preview = page.locator("#add-preview")
        old_ref = yaml.safe_load(preview.text_content())["videos"][0]["video_ref"]
        errors = page.locator("#add-videos .add-video-url-error")
        assert errors.count() == 2 and not errors.nth(0).is_visible() and not errors.nth(1).is_visible()
        assert page.locator("#add-submit").is_enabled()

        page.evaluate(
            "() => { "
            + CAPTURE_SUBMIT
            + " window._alerts = []; window.alert = function(m) { window._alerts.push(m); }; }"
        )
        page.fill(".add-video-url >> nth=0", "https://www.youtube.com/live/ZyXwVuTsRqP")

        text = preview.text_content()
        assert old_ref not in text and "video_ref" not in text and "media_refs" not in text, text
        assert errors.nth(0).is_visible() and errors.nth(0).text_content().strip()
        assert not errors.nth(1).is_visible()
        assert page.get_attribute(".add-video-url >> nth=0", "aria-invalid") == "true"
        assert page.get_attribute(".add-video-url >> nth=1", "aria-invalid") is None
        assert page.locator("#add-submit").is_disabled()
        # Refused even when called past the disabled button.
        assert page.evaluate("SPA.submitAddTalk()") is False
        assert page.evaluate("window._submitted") == []
        assert len(page.evaluate("window._alerts")) == 1

        # A link that can be stored clears it — without the mirrors of the old one.
        page.fill(".add-video-url >> nth=0", "https://youtu.be/ZyXwVuTsRqP")
        video = yaml.safe_load(preview.text_content())["videos"][0]
        assert video["video_ref"].startswith("r2") and video["video_ref"] != old_ref
        assert "media_refs" not in video
        assert not errors.nth(0).is_visible()
        assert page.get_attribute(".add-video-url >> nth=0", "aria-invalid") is None
        assert page.locator("#add-submit").is_enabled()
        page.evaluate("SPA.submitAddTalk()")
        submitted = page.evaluate("window._submitted")
        assert len(submitted) == 1 and video["video_ref"] in submitted[0]["files"][0]["content"], submitted

    def test_add_form_names_a_long_video_title_as_the_workflows_accept(self, server, page):
        """The video slug of a long amruta title is written whole, not refused."""
        title = "What happens if our human awareness moves to the left or to the right? Munich"
        payload = {
            "t": "What happens if our human awareness moves to the left or to the right?",
            "d": "1986-07-12",
            "u": "https://www.amruta.org/1986/07/12/long-title/",
            "v": [{"id": "123456", "h": "abcd", "l": title}],
            "tx": "Some transcript.",
        }
        sign_in_as_writer(page)
        page.goto(
            f"{server}{SPA_URL}#/add?data={quote(json.dumps(payload), safe='')}", referer="https://www.amruta.org/"
        )
        page.wait_for_selector("#add-form", state="visible", timeout=5000)
        page.wait_for_timeout(200)  # let updateAddPreview run
        meta = yaml.safe_load(page.locator("#add-preview").text_content())
        slug = meta["videos"][0]["slug"]
        assert slug == "What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right-Munich"
        assert not page.locator("#add-videos .add-video-title-error").is_visible()
        assert page.locator("#add-submit").is_enabled()

    def test_add_form_blocks_submit_on_a_video_title_that_names_no_folder(self, server, page):
        """A title with no Latin letter or digit slugifies to nothing, and an
        empty video slug fails new-talk.yml: the row says so and submit is
        refused before the PR exists."""
        payload = {
            "t": "Slugless Talk",
            "d": "1982-07-12",
            "u": "https://www.amruta.org/1982/07/12/slugless/",
            "v": [{"id": "123456", "h": "abcd", "l": "Puja"}],
            "tx": "Some transcript.",
        }
        sign_in_as_writer(page)
        page.goto(
            f"{server}{SPA_URL}#/add?data={quote(json.dumps(payload), safe='')}", referer="https://www.amruta.org/"
        )
        page.wait_for_selector("#add-form", state="visible", timeout=5000)
        page.wait_for_timeout(200)  # let updateAddPreview run
        title_error = page.locator("#add-videos .add-video-title-error")
        assert not title_error.is_visible()
        page.evaluate(
            "() => { "
            + CAPTURE_SUBMIT
            + " window._alerts = []; window.alert = function(m) { window._alerts.push(m); }; }"
        )

        page.fill(".add-video-title", "Пуджа")

        assert title_error.is_visible() and title_error.text_content().strip()
        assert not page.locator("#add-videos .add-video-url-error").is_visible()
        assert page.get_attribute(".add-video-title", "aria-invalid") == "true"
        assert "slug" not in page.locator("#add-preview").text_content()
        assert page.locator("#add-submit").is_disabled()
        assert page.evaluate("SPA.submitAddTalk()") is False
        assert page.evaluate("window._submitted") == []
        assert page.evaluate("window._alerts") == [title_error.text_content().strip()]

        page.fill(".add-video-title", "Пуджа Puja")
        assert not title_error.is_visible()
        assert page.get_attribute(".add-video-title", "aria-invalid") is None
        assert yaml.safe_load(page.locator("#add-preview").text_content())["videos"][0]["slug"] == "Puja"
        assert page.locator("#add-submit").is_enabled()

    def test_transcript_collapses_hardwrapped_paragraphs_and_nbsp(self, browser):
        """Older amruta posts hard-wrap paragraph text with literal newlines,
        and stray non-breaking spaces sneak in. The bookmarklet must normalize
        each paragraph to a single line (so the transcript is one line per
        paragraph, joined by \\n) with no U+00A0.

        Regression: the 1983 Shri Saraswati Puja transcript came through
        bookmarklet→PR with every paragraph split across ~75-char lines and a
        non-breaking space mid-text."""
        ctx = browser.new_context()
        try:
            pg = ctx.new_page()
            pg.set_content(
                '<div class="entry-content">'
                "<p>This is the first paragraph that the source HTML\n"
                "hard-wrapped across several\nlines for readability.</p>"
                "<p>Second paragraph with a non-breaking\u00a0space sitting inside it.</p>"
                "</div>"
            )
            data = self._run_bookmarklet(pg)
        finally:
            ctx.close()

        assert data["tx"] == (
            "This is the first paragraph that the source HTML hard-wrapped "
            "across several lines for readability.\n"
            "Second paragraph with a non-breaking space sitting inside it."
        ), repr(data["tx"])
        assert "\u00a0" not in data["tx"]
        # Exactly two lines — one per <p>, no mid-paragraph breaks.
        assert len(data["tx"].split("\n")) == 2, data["tx"]

    def test_skips_header_p_and_spaces_br_separated_sentences(self, browser):
        """Some pages (e.g. 1997 Sahasrara Puja) separate sentences inside a
        paragraph with <br>, and duplicate the date/title/location/language
        header into a <p>. textContent drops <br> (merging "end.Start") and
        the header <p> would leak into the transcript body. The bookmarklet
        must turn <br> into a space and skip a header-like <p> so new-talk.yml
        synthesizes the clean header instead.

        Regression: 1997 Sahasrara Puja came through with a crushed run-on
        header line and merged sentences."""
        ctx = browser.new_context()
        try:
            pg = ctx.new_page()
            pg.set_content(
                '<div class="entry-content">'
                "<p>4 May 1997<br>Sahasrara Puja<br>Cabella (Italy)<br>"
                "Talk Language: English | Transcript (English)</p>"
                "<p>First sentence here.<br>Second sentence here.<br>Third sentence here.</p>"
                "<p>Another paragraph with a single sentence in it here.</p>"
                "</div>"
            )
            data = self._run_bookmarklet(pg)
        finally:
            ctx.close()

        # Header <p> (has "Talk Language:") is skipped — not in the transcript.
        assert "Talk Language:" not in data["tx"], data["tx"]
        # <br> between sentences becomes a space (not a merge, not a line break);
        # each <p> is one line.
        assert data["tx"] == (
            "First sentence here. Second sentence here. Third sentence here.\n"
            "Another paragraph with a single sentence in it here."
        ), repr(data["tx"])


class TestTranscriptVideoSync:
    """Review-page transcript mode: Show Video button, video picker,
    paragraph ↔ SRT-block wiring."""

    TALK_ID = "2001-01-01_Test-Talk"
    UK_TRANSCRIPT = "Мова промови: англійська\n\nПерший субтитр\n\nДругий субтитр\n"
    UK_SRT = "1\n00:00:01,000 --> 00:00:05,000\nПерший субтитр\n\n2\n00:00:06,000 --> 00:00:10,000\nДругий субтитр\n"

    def _patch_matching_fixtures(self, page):
        """Override UK transcript + UK SRT so paragraph text maps cleanly
        to SRT block times. Must be called BEFORE navigating."""
        page.route(
            "**/raw.githubusercontent.com/**/transcript_uk.txt",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=self.UK_TRANSCRIPT),
        )
        page.route(
            "**/raw.githubusercontent.com/**/final/uk.srt",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=self.UK_SRT),
        )

    def _goto_review(self, server, page):
        self._patch_matching_fixtures(page)
        goto_spa(page, server, f"#/review/{self.TALK_ID}")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    def test_show_video_btn_visible_in_transcript_mode(self, server, page):
        self._goto_review(server, page)
        assert page.locator("#btn-sync-player").is_visible()

    def test_multi_video_click_opens_picker(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        dd = page.locator("#video-picker-dropdown")
        assert dd.evaluate("el => el.classList.contains('open')")
        options = dd.locator("div[role='option']")
        assert options.count() == 2  # two videos in the fixture

    def test_picker_lists_video_titles(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        texts = page.locator("#video-picker-dropdown div[role='option']").all_text_contents()
        assert "Test Video" in texts
        assert "Test Video 2" in texts

    def test_picking_video_annotates_cells_with_ms(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        page.click('#video-picker-dropdown div[data-slug="Test-Video"]')
        page.wait_for_function("() => document.querySelector('.cell.uk[data-ms-start]') !== null", timeout=5000)
        # First paragraph maps to SRT block 1 → 1000ms start.
        first_uk_ms = page.locator(".cell.uk[data-ms-start]").first.get_attribute("data-ms-start")
        assert first_uk_ms == "1000"

    def test_picking_video_persists_selection(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        page.click('#video-picker-dropdown div[data-slug="Test-Video-2"]')
        page.wait_for_function("() => document.querySelector('.cell.uk[data-ms-start]') !== null", timeout=5000)
        stored = page.evaluate(f"localStorage.getItem('sy_review_transcript_video_{self.TALK_ID}')")
        assert stored == "Test-Video-2"

    def test_dropdown_closes_on_outside_click(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(50)
        assert page.evaluate("document.getElementById('video-picker-dropdown').classList.contains('open')")
        page.click("#review-grid", position={"x": 10, "y": 10})
        page.wait_for_timeout(50)
        assert not page.evaluate("document.getElementById('video-picker-dropdown').classList.contains('open')")

    def test_click_on_paragraph_seeks_player(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        page.click('#video-picker-dropdown div[data-slug="Test-Video"]')
        # Wait for SyncPlayer + mock-player to be wired up.
        page.wait_for_selector("#mock-player", state="visible", timeout=5000)
        # Reset any auto-set time, then click the SECOND EN paragraph
        # which should seek to 6000ms (block 2 start).
        page.evaluate("window._vimeoPlayer._setTime(0)")
        en_cells = page.locator("#view-review .cell.en[data-ms-start]")
        # Grab the second paragraph (index 1) so we seek past 0.
        en_cells.nth(1).click()
        page.wait_for_timeout(200)
        t = page.evaluate("window._vimeoPlayer._currentTime")
        assert t == pytest.approx(6.0, abs=0.05)

    def test_paragraph_label_includes_timecode_after_pick(self, server, page):
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        page.click('#video-picker-dropdown div[data-slug="Test-Video"]')
        page.wait_for_function("() => document.querySelector('.cell.uk[data-ms-start]') !== null", timeout=5000)
        first_label = page.locator(".cell.uk .cell-label").first.text_content()
        # Label should include the paragraph id AND a timecode derived from SRT.
        assert "P1" in first_label
        assert "00:01" in first_label  # 00:00:01 → compact msToTC formats as 00:01

    def test_reclick_show_btn_reopens_picker_when_hidden(self, server, page):
        """After picking a video and hiding the player, clicking Show again
        must reopen the picker so the user can switch videos."""
        self._goto_review(server, page)
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        page.click('#video-picker-dropdown div[data-slug="Test-Video"]')
        page.wait_for_selector("#mock-player", state="visible", timeout=5000)
        # Hide the player via the toggle (button now says "Hide video").
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        assert page.evaluate("!SyncPlayer.isOpen()")
        # Click again → dropdown should reopen.
        page.click("#btn-sync-player")
        page.wait_for_timeout(100)
        assert page.evaluate("document.getElementById('video-picker-dropdown').classList.contains('open')")

    def test_revisit_autoloads_saved_video(self, server, page):
        """Leaving and returning to the transcript review should auto-open
        the player for the last-chosen video — it's "remembered state"."""
        self._patch_matching_fixtures(page)
        page.add_init_script(f"localStorage.setItem('sy_review_transcript_video_{self.TALK_ID}', 'Test-Video');")
        goto_spa(page, server, f"#/review/{self.TALK_ID}")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        # And paragraph cells carry data-ms-start → mapping actually ran.
        page.wait_for_function("() => document.querySelector('.cell.uk[data-ms-start]') !== null", timeout=5000)

    def test_label_resets_to_plain_after_render_without_video(self, server, page):
        """Before any video is picked, labels stay plain P1/P2/... (no times)."""
        self._goto_review(server, page)
        labels = page.locator(".cell.uk .cell-label").all_text_contents()
        for text in labels:
            assert "00:" not in text


@pytest.mark.mobile
class TestStickyHeaders:
    """Headers must remain visible while scrolling so action buttons are
    always reachable."""

    def _goto_review(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function("() => previewState.subtitles.length > 0 && typeof previewState.lastSec === 'number'")

    def test_freshness_bar_is_sticky(self, server, page):
        self._goto_review(server, page)
        pos = page.evaluate("getComputedStyle(document.getElementById('freshness-bar')).position")
        assert pos == "sticky"

    def test_review_header_is_sticky(self, server, page):
        self._goto_review(server, page)
        pos = page.evaluate("getComputedStyle(document.querySelector('#view-review > .header')).position")
        assert pos == "sticky"

    def test_preview_header_is_sticky(self, server, page):
        self._goto_preview(server, page)
        pos = page.evaluate("getComputedStyle(document.querySelector('#view-preview > .header')).position")
        assert pos == "sticky"

    def test_review_header_visible_after_scroll(self, server, page):
        self._goto_review(server, page)
        # Inject enough cells to make the page actually scroll past the header,
        # otherwise sticky has no work to do and the test would falsely pass.
        page.evaluate("""
          const grid = document.getElementById('review-grid');
          for (let i = 0; i < 100; i++) {
            const en = document.createElement('div'); en.className = 'cell en'; en.textContent = 'EN ' + i;
            const uk = document.createElement('div'); uk.className = 'cell uk'; uk.textContent = 'UK ' + i;
            grid.appendChild(en); grid.appendChild(uk);
          }
        """)
        page.evaluate("window.scrollTo(0, 2000)")
        page.wait_for_timeout(100)
        sy = page.evaluate("window.scrollY")
        assert sy > 1500, f"page failed to scroll (scrollY={sy})"
        rect = page.evaluate(
            "(() => { const r = document.querySelector('#view-review > .header').getBoundingClientRect(); return {top: r.top, bottom: r.bottom}; })()"
        )
        # Header bottom edge should still be inside the viewport (sticky pinned).
        assert rect["bottom"] > 0
        assert rect["top"] < 100  # near the top of viewport

    def _list_summary_vs_player(self, page):
        page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
        page.wait_for_timeout(150)
        return page.evaluate("""(() => {
          const p = document.querySelector('#view-preview .player-container').getBoundingClientRect();
          const s = document.querySelector('#view-preview .preview-list summary').getBoundingClientRect();
          return {scroll_y: scrollY, player_bottom: p.bottom, summary_top: s.top,
                  summary_bottom: s.bottom, viewport: innerHeight};
        })()""")

    def test_preview_list_summary_clear_of_player_with_empty_list(self, server, page):
        self._goto_preview(server, page)
        info = self._list_summary_vs_player(page)
        assert info["summary_top"] >= info["player_bottom"] - 1, f"summary under the player: {info}"

    def test_preview_list_summary_pinned_under_player_with_long_list(self, server, page):
        self._goto_preview(server, page)
        page.evaluate("""
          const list = [...document.querySelectorAll('#marker-list, #edit-list')]
            .find((l) => getComputedStyle(l).display !== 'none');
          for (let i = 0; i < 100; i++) {
            const li = document.createElement('li'); li.textContent = 'Row ' + i; list.appendChild(li);
          }
        """)
        info = self._list_summary_vs_player(page)
        assert info["scroll_y"] > 500, f"page failed to scroll: {info}"
        assert info["summary_top"] >= info["player_bottom"] - 1, f"summary under the player: {info}"
        assert info["summary_bottom"] <= info["viewport"], f"summary scrolled off-screen: {info}"

    def test_preview_list_stays_centred_under_player_as_edits_arrive(self, server, page):
        self._goto_preview(server, page)
        info = page.evaluate("""(() => {
          const centre = (el) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
          const label = document.getElementById('preview-list-label');
          const player = centre(document.querySelector('#view-preview .player-container'));
          const empty = centre(label);
          const lang = previewState.srtLang || 'uk';
          previewState.edits = previewState.edits || {};
          previewState.edits[lang] = {0: 'A short edit', 1: 'A somewhat longer edit of the second block'};
          renderEditList();
          const list = document.getElementById('edit-list');
          return {player, empty, with_rows: centre(label), rows: list.children.length,
                  list: centre(list)};
        })()""")
        assert info["rows"] > 0, f"no edit rows rendered: {info}"
        assert abs(info["empty"] - info["player"]) < 10, f"summary off-centre: {info}"
        assert abs(info["with_rows"] - info["empty"]) < 1, f"summary moved with rows: {info}"
        assert abs(info["list"] - info["player"]) < 2, f"rows off-centre: {info}"

    def test_freshness_bar_above_view_header(self, server, page):
        """When both are pinned, freshness-bar must sit above the view header."""
        self._goto_review(server, page)
        page.evaluate("window.scrollTo(0, 1500)")
        page.wait_for_timeout(100)
        fb_bottom = page.evaluate("document.getElementById('freshness-bar').getBoundingClientRect().bottom")
        hdr_top = page.evaluate("document.querySelector('#view-review > .header').getBoundingClientRect().top")
        # Header should sit at or below the freshness-bar bottom (no overlap).
        assert hdr_top >= fb_bottom - 1


@pytest.mark.mobile
class TestPreviewOnPhone:
    """The list under the sticky player must stay reachable on a phone.

    The header's phone layout is held with every other view's, in
    tests/test_spa_phone_headers.py."""

    SUMMARY_SHOWN = """(() => {
      const s = document.querySelector('#view-preview .preview-list summary');
      const r = s.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {top: r.top, bottom: r.bottom, viewport: innerHeight, on_top: !!hit && s.contains(hit)};
    })()"""

    def _goto_preview(self, server, page, width, height):
        page.set_viewport_size({"width": width, "height": height})
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function("() => previewState.subtitles.length > 0 && typeof previewState.lastSec === 'number'")

    def test_video_box_is_no_taller_than_the_width_allows(self, server, page):
        self._goto_preview(server, page, 390, 844)
        box = page.evaluate("""(() => {
          const r = document.querySelector('#view-preview .video-wrap').getBoundingClientRect();
          const a = (document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') || '16 / 9')
            .split('/').map(Number);
          return {w: r.width, h: r.height, aspect: a[0] / a[1]};
        })()""")
        assert box["h"] <= box["w"] / box["aspect"] + 1, f"letterboxed video box: {box}"

    def test_list_summary_shows_under_the_player_held_upright(self, server, page):
        self._goto_preview(server, page, 390, 844)
        info = page.evaluate(self.SUMMARY_SHOWN)
        assert info["on_top"] and info["bottom"] <= info["viewport"], f"summary hidden: {info}"

    def test_list_rows_reachable_with_the_phone_sideways(self, server, page):
        self._goto_preview(server, page, 844, 390)
        info = page.evaluate("""(async () => {
          const list = [...document.querySelectorAll('#marker-list, #edit-list')]
            .find((l) => getComputedStyle(l).display !== 'none');
          for (let i = 0; i < 30; i++) {
            const li = document.createElement('li'); li.textContent = 'Row ' + i; list.appendChild(li);
          }
          const row = list.children[15];
          row.scrollIntoView({block: 'center'});
          await new Promise((r) => setTimeout(r, 150));
          const r = row.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + 10, r.top + r.height / 2);
          return {top: r.top, viewport: innerHeight, on_top: !!hit && row.contains(hit)};
        })()""")
        assert info["on_top"], f"row hidden under the player: {info}"

    def test_player_handle_takes_a_touch_beside_its_thin_strip(self, server, browser, mock_player_js, mock_youtube_js):
        ctx = browser.new_context(has_touch=True)
        page = ctx.new_page()
        wire_spa_mocks(page, SAMPLE_META, mock_player_js, mock_youtube_js)
        self._goto_preview(server, page, 390, 844)
        assert page.evaluate("matchMedia('(pointer: coarse)').matches"), "touch emulation did not take"
        hit = page.evaluate("""(() => {
          const h = document.getElementById('preview-player-resize');
          const r = h.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + r.width / 2, r.bottom + 12);
          return {strip: r.height, hit: at && (at.id || at.className)};
        })()""")
        ctx.close()
        assert hit["hit"] == "preview-player-resize", f"touch missed the handle: {hit}"


class TestStickyHeaderWithSyncPlayer:
    """Regression: when the SyncPlayer is open on the review page, the
    player bar must not overlap the view header."""

    def _goto_review(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    def test_view_header_visible_when_sync_player_open(self, server, page):
        self._goto_review(server, page)
        # Add scrollable content so sticky pinning kicks in.
        page.evaluate("""
          const grid = document.getElementById('review-grid');
          for (let i = 0; i < 100; i++) {
            const en = document.createElement('div'); en.className = 'cell en'; en.textContent = 'EN ' + i;
            const uk = document.createElement('div'); uk.className = 'cell uk'; uk.textContent = 'UK ' + i;
            grid.appendChild(en); grid.appendChild(uk);
          }
        """)
        # Force-show the sync player bar (avoids touching Vimeo player init).
        page.evaluate("document.getElementById('sync-player-bar').hidden = false;")
        page.evaluate("window.scrollTo(0, 2000)")
        page.wait_for_timeout(150)
        info = page.evaluate("""(() => {
          const h = document.querySelector('#view-review > .header').getBoundingClientRect();
          const p = document.getElementById('sync-player-bar').getBoundingClientRect();
          return {header_top: h.top, header_bottom: h.bottom, player_top: p.top};
        })()""")
        # View header must remain inside the viewport, and the player bar must
        # sit BELOW the header (no overlap).
        assert info["header_bottom"] > 0, f"header off-screen: {info}"
        assert info["header_top"] < 100, f"header not pinned: {info}"
        assert info["player_top"] >= info["header_bottom"] - 1, f"player overlaps header: {info}"


class TestUkrainianPlurals:
    """Clear/revert confirm dialogs must agree grammatically in Ukrainian:
    1 редагування, 2–4 редагування, 5+ редагувань; 1 маркер, 2–4 маркери,
    5+ маркерів."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_timeout(500)

    def _force_lang(self, page, lang):
        page.evaluate(f"i18n.setLang('{lang}')")

    def test_uk_plural_edits_shape(self, server, page):
        self._goto_preview(server, page)
        self._force_lang(page, "uk")
        # Spot-check the boundary cases defined by Ukrainian plural rules.
        cases = {
            1: "редагування",  # n%10==1 && n%100!=11 → one
            2: "редагування",  # few — same form for this neuter -ння word
            4: "редагування",
            5: "редагувань",  # many
            11: "редагувань",  # 11 is special (many, not one)
            21: "редагування",  # 21 back to one
            22: "редагування",
            25: "редагувань",
        }
        for n, expected in cases.items():
            actual = page.evaluate(f"t('fmt.value', {{ v: plural({n}, 'edits') }}).plainText()")
            assert actual == expected, f"n={n}: expected {expected!r}, got {actual!r}"

    def test_uk_plural_markers_shape(self, server, page):
        self._goto_preview(server, page)
        self._force_lang(page, "uk")
        cases = {
            1: "маркер",
            2: "маркери",
            4: "маркери",
            5: "маркерів",
            11: "маркерів",
            21: "маркер",
        }
        for n, expected in cases.items():
            actual = page.evaluate(f"t('fmt.value', {{ v: plural({n}, 'markers') }}).plainText()")
            assert actual == expected, f"n={n}: expected {expected!r}, got {actual!r}"

    def test_en_plural_default(self, server, page):
        self._goto_preview(server, page)
        self._force_lang(page, "en")
        assert page.evaluate("t('fmt.value', { v: plural(1, 'edits') }).plainText()") == "edit"
        assert page.evaluate("t('fmt.value', { v: plural(2, 'edits') }).plainText()") == "edits"
        assert page.evaluate("t('fmt.value', { v: plural(1, 'markers') }).plainText()") == "marker"
        assert page.evaluate("t('fmt.value', { v: plural(5, 'markers') }).plainText()") == "markers"

    def test_confirm_revert_all_uses_correct_form(self, server, page):
        """Single edit → confirm mentions 'редагування' (not 'редагувань')."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        self._force_lang(page, "uk")
        cell = page.locator(".cell.uk .cell-text").first
        cell.click()
        caret_to_end(page)
        cell.type(" edited")
        cell.press("Tab")
        page.wait_for_timeout(200)
        page.click("#btn-revert-all")
        message = spa_confirm_accept(page)
        assert "редагування" in message
        assert "редагувань" not in message
        # The plural quantifier "всі" never agrees with a singular noun —
        # make sure we don't print "Скасувати всі 1 редагування?" again.
        assert "всі 1" not in message
        assert "всі" not in message


class TestFullscreenCursorIdle:
    """Fullscreen cursor auto-hide (js/cursor_idle.js). A shield covers the
    player for as long as fullscreen lasts, because the page can hide the
    cursor only over an element of its own — over the cross-origin Vimeo
    iframe it cannot even see a move. It hides the cursor after three seconds
    without one, and steps aside when the pointer leaves it through the hole
    over Vimeo's control bar, whose menus open upwards over the video."""

    IDLE_MS = 3000
    VIMEO_MS = 10000
    FOCUS_SETTLE_MS = 300
    DOUBLE_PRESS_MS = 500

    def _goto_preview(self, server, page, paused=True):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.clock.install()
        # An installed clock still runs in real time, on top of every run_for;
        # a loaded runner spends enough of it between two steps to eat a 10 ms
        # margin. Paused, time moves only when a test says so.
        if paused:
            page.clock.pause_at(page.evaluate("Date.now()"))

    def _set_fs(self, page, on):
        page.evaluate(
            f"document.getElementById('view-preview').classList.toggle('fs-mode', {'true' if on else 'false'})"
        )

    def _state(self, page):
        return page.evaluate("document.getElementById('fs-idle-shield').dataset.state")

    def _cursor(self, page):
        return page.evaluate("getComputedStyle(document.getElementById('fs-idle-shield')).cursor")

    def _hit(self, page, x, y):
        return page.evaluate(f"document.elementFromPoint({x}, {y}).id")

    def _open_holes(self, page):
        """The shield opens its holes on the first move it sees."""
        w, h = self._size(page)
        page.mouse.move(w // 2, h // 2)
        page.mouse.move(w // 2 + 10, h // 2)

    def _dismiss_poster(self, page):
        """A YouTube player sits under its poster until it first plays."""
        page.evaluate("window._vimeoPlayer._fire('play', {})")
        assert page.locator(".video-poster").count() == 0

    def _size(self, page):
        return page.evaluate("[innerWidth, innerHeight]")

    def _paused(self, page):
        return page.evaluate("window._vimeoPlayer._paused")

    def _hide(self, page):
        page.clock.run_for(self.IDLE_MS + 100)
        assert self._state(page) == "hidden"
        assert self._cursor(page) == "none"

    def _double_click(self, page, x, y):
        # The shield tells a double click by Date.now() between the presses
        # (FS_DOUBLE_PRESS_MS); on the paused clock both land at one instant
        # whatever the driver latency.
        page.mouse.dblclick(x, y)

    def _playing_hidden(self, server, page, x=300, y=300):
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        page.mouse.move(x, y)
        self._set_fs(page, True)
        # Firefox hit-tests a move against the layout it last computed: until
        # something flushes it, the move still lands on the player, the shield
        # never sees where the pointer rests, and the next move only anchors.
        assert self._hit(page, x + 1, y) == "fs-idle-shield"
        page.mouse.move(x + 1, y)
        self._hide(page)

    def test_page_time_moves_only_when_a_test_runs_the_clock(self, server, page):
        self._goto_preview(server, page)
        before = page.evaluate("Date.now()")
        page.wait_for_timeout(300)
        assert page.evaluate("Date.now()") == before

    def test_shield_covers_the_player_from_the_start_of_fullscreen(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        w, h = self._size(page)
        assert self._state(page) == "visible"
        assert self._cursor(page) != "none"
        assert self._hit(page, w // 2, h // 2) == "fs-idle-shield"

    def test_cursor_hidden_after_three_seconds(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        page.clock.run_for(self.IDLE_MS - 100)
        assert self._state(page) == "visible"
        page.clock.run_for(200)
        assert self._state(page) == "hidden"
        assert self._cursor(page) == "none"

    def test_real_move_reveals_and_the_cursor_hides_again(self, server, page):
        self._playing_hidden(server, page)
        page.mouse.move(340, 320)
        assert self._state(page) == "visible"
        self._hide(page)

    def test_move_at_the_rest_position_keeps_the_cursor_hidden(self, server, page):
        self._playing_hidden(server, page)
        page.mouse.move(301, 300)
        page.mouse.move(301, 300)
        assert self._state(page) == "hidden"

    def test_no_shield_outside_fullscreen(self, server, page):
        self._goto_preview(server, page)
        page.clock.run_for(self.IDLE_MS * 3)
        assert self._state(page) == "off"
        assert page.evaluate("getComputedStyle(document.getElementById('fs-idle-shield')).display") == "none"

    def test_player_has_no_transcript_panel(self, server, page):
        # Vimeo's Transcript button opens a panel over the video, where the
        # shield is; a click on it there would play or pause instead.
        self._goto_preview(server, page)
        src = page.evaluate("window._vimeoPlayer._src")
        assert "transcript=0" in src.split("?", 1)[1].split("&")

    def test_hole_over_the_control_bar_reaches_the_player(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        w, h = self._size(page)
        self._open_holes(page)
        assert self._hit(page, w // 2, h - 20) == "mock-player"
        # Right above the 64px hole: the subtitle scale handle, at its lowest
        # with no cue showing, leaves these few pixels of shield under it.
        assert self._hit(page, w // 2, h - 68) == "fs-idle-shield"
        assert self._hit(page, w // 2, h - 200) == "fs-idle-shield"

    def _on_4_3_video(self, server, page, width, height):
        page.add_init_script("window.__mockVideoSize = [640, 480];")
        page.set_viewport_size({"width": width, "height": height})
        self._goto_preview(server, page)
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') === '640 / 480'",
        )
        self._set_fs(page, True)

    def test_hole_follows_the_letterboxed_video(self, server, page):
        """A 4:3 video on an 800x900 screen ends at y=750, and Vimeo's bar
        hangs off that edge, not the screen's."""
        self._on_4_3_video(server, page, 800, 900)
        self._open_holes(page)
        assert self._hit(page, 400, 730) == "mock-player"
        assert self._hit(page, 400, 800) == "fs-idle-shield"
        assert self._hit(page, 400, 660) == "fs-idle-shield"

    def test_hole_spans_only_the_pillarboxed_video(self, server, page):
        self._on_4_3_video(server, page, 1280, 720)
        self._open_holes(page)
        assert self._hit(page, 640, 700) == "mock-player"
        assert self._hit(page, 60, 700) == "fs-idle-shield"

    def test_vimeo_has_no_hole_along_the_top(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        w, _ = self._size(page)
        assert self._hit(page, w // 2, 20) == "fs-idle-shield"

    # YouTube's bars, measured 2026-11-23 (components.css): 126px along the
    # bottom of the player, 52px along its top.
    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_youtube_holes_are_its_taller_bar_and_its_top_row(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._dismiss_poster(page)
        w, h = self._size(page)
        self._open_holes(page)
        assert self._hit(page, w // 2, h - 120) == "mock-player"
        assert self._hit(page, w // 2, h - 140) == "fs-idle-shield"
        assert self._hit(page, w // 2, 20) == "mock-player"
        assert self._hit(page, w // 2, 70) == "fs-idle-shield"
        assert self._hit(page, w // 2, h // 2) == "fs-idle-shield"

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_youtube_player_is_boxed_to_the_pillarboxed_video(self, server, page, mock_youtube_js):
        """YouTube paints black bars of its own around the video and draws its
        controls on the player's edges: boxed to the video, the bars are the
        page's and the controls sit where the holes are."""
        route_youtube(page, mock_youtube_js, oembed={"width": 640, "height": 480})
        page.set_viewport_size({"width": 1280, "height": 720})
        self._goto_preview(server, page)
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') === '640 / 480'",
        )
        self._set_fs(page, True)
        r = page.evaluate(
            "(() => { const r = document.getElementById('mock-player').getBoundingClientRect();"
            " return [r.left, r.top, r.width, r.height]; })()"
        )
        assert r == pytest.approx([160, 0, 960, 720], abs=1)
        poster = page.evaluate(
            "(() => { const r = document.querySelector('.video-poster').getBoundingClientRect();"
            " return [r.left, r.top, r.width, r.height]; })()"
        )
        assert poster == pytest.approx(r, abs=1), "the poster covers the player's own box"
        self._dismiss_poster(page)
        self._open_holes(page)
        assert self._hit(page, 640, 700) == "mock-player"
        assert self._hit(page, 60, 700) == "fs-idle-shield"

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_youtube_player_is_boxed_to_the_letterboxed_video(self, server, page, mock_youtube_js):
        route_youtube(page, mock_youtube_js, oembed={"width": 640, "height": 480})
        page.set_viewport_size({"width": 800, "height": 900})
        self._goto_preview(server, page)
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') === '640 / 480'",
        )
        self._set_fs(page, True)
        r = page.evaluate(
            "(() => { const r = document.getElementById('mock-player').getBoundingClientRect();"
            " return [r.left, r.top, r.width, r.height]; })()"
        )
        assert r == pytest.approx([0, 150, 800, 600], abs=1)
        self._dismiss_poster(page)
        self._open_holes(page)
        assert self._hit(page, 400, 730) == "mock-player"
        assert self._hit(page, 400, 170) == "mock-player"
        assert self._hit(page, 400, 800) == "fs-idle-shield"
        assert self._hit(page, 400, 100) == "fs-idle-shield"

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_a_youtube_player_change_brings_the_shield_back(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        assert self._state(page) == "vimeo"
        page.evaluate("window._vimeoPlayer._fire('play', {})")
        assert self._state(page) == "visible"

    def _into_the_hole(self, page):
        self._open_holes(page)
        w, h = self._size(page)
        page.mouse.move(w // 2, h - 20)

    def test_leaving_through_the_hole_hands_the_pointer_to_vimeo(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        w, h = self._size(page)
        assert self._state(page) == "vimeo"
        assert self._hit(page, w // 2, h // 2) == "mock-player"
        page.clock.run_for(self.VIMEO_MS - 100)
        assert self._state(page) == "vimeo"
        page.clock.run_for(200)
        assert self._state(page) == "visible"
        assert self._hit(page, w // 2, h // 2) == "fs-idle-shield"

    @pytest.mark.parametrize(
        "event",
        ["play", "pause", "seeked", "texttrackchange", "qualitychange", "playbackratechange"],
    )
    def test_a_player_change_brings_the_shield_back(self, server, page, event):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        assert self._state(page) == "vimeo"
        page.evaluate(f"window._vimeoPlayer._fire('{event}', {{}})")
        assert self._state(page) == "visible"

    def test_a_volume_change_keeps_vimeo_mode(self, server, page):
        """Vimeo's volume slider stays open while it is dragged."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        page.evaluate("window._vimeoPlayer._fire('volumechange', {})")
        assert self._state(page) == "vimeo"

    def test_focus_going_into_the_player_hands_the_pointer_to_vimeo(self, server, page):
        """A click on the bar's menu button after the shield came back takes
        focus into the player; the menu then opens above the hole, under the
        shield, so the shield must step aside."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        page.evaluate("window._vimeoPlayer._fire('play', {})")
        assert self._state(page) == "visible"
        # The click that opens the menu comes after the play it answers; on the
        # paused clock the two would share one instant.
        page.clock.run_for(10)
        self._focus_probe(page)
        page.clock.run_for(self.FOCUS_SETTLE_MS - 50)
        assert self._state(page) == "visible"
        page.clock.run_for(100)
        assert self._state(page) == "vimeo"

    def test_a_menu_opened_late_in_vimeo_mode_gets_the_whole_spell(self, server, page):
        """The pointer rested on the bar a while before the click that opened
        a menu: the shield must not come back while a subtitle is being picked."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        page.clock.run_for(self.VIMEO_MS - 2000)
        self._focus_probe(page)
        page.clock.run_for(self.FOCUS_SETTLE_MS + self.VIMEO_MS - 100)
        assert self._state(page) == "vimeo"
        page.clock.run_for(200)
        assert self._state(page) == "visible"

    def test_focus_going_into_the_player_with_a_button_keeps_the_shield(self, server, page):
        """A click on play reports itself, up to a settle time after the focus."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._focus_probe(page)
        page.evaluate("window._vimeoPlayer._fire('play', {})")
        page.clock.run_for(self.FOCUS_SETTLE_MS + 50)
        assert self._state(page) == "visible"

    def test_focus_leaving_for_another_app_keeps_the_shield(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        page.clock.run_for(self.FOCUS_SETTLE_MS + 50)
        assert self._state(page) == "visible"

    def test_shield_back_under_a_pointer_resting_above_the_bar_keeps_it(self, server, page):
        """Right above the bar sit the subtitles and a menu's lowest items; the
        browser reports the shield appearing under a still pointer as an
        arrival from the player, which must not hand it straight back."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        w, h = self._size(page)
        page.mouse.move(w // 2, h - 100)
        page.clock.run_for(self.VIMEO_MS + 10)
        page.mouse.move(w // 2 + 10, h - 100)
        assert self._state(page) == "visible"
        self._hide(page)

    def test_shield_back_under_a_pointer_resting_on_the_video_keeps_it(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        w, h = self._size(page)
        page.mouse.move(w // 2, h // 2)
        page.evaluate("window._vimeoPlayer._fire('play', {})")
        page.mouse.move(w // 2 + 10, h // 2)
        assert self._state(page) == "visible"
        self._hide(page)

    def test_player_changes_do_not_reveal_a_hidden_cursor(self, server, page):
        self._playing_hidden(server, page)
        page.keyboard.press("Space")
        page.evaluate("window._vimeoPlayer._fire('seeked', {})")
        assert self._state(page) == "hidden"

    def test_blind_click_toggles_playback_and_shows_the_cursor(self, server, page):
        self._playing_hidden(server, page)
        page.mouse.click(301, 300)
        page.wait_for_function("() => window._vimeoPlayer._paused === true")
        assert self._state(page) == "visible"

    def test_double_click_leaves_fullscreen_and_keeps_playing(self, server, page):
        """The real player applies play/pause over postMessage, so the second
        press can land before the first toggle has: the mock defers them."""
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(
            """() => {
              const p = window._vimeoPlayer;
              const pause = p.pause.bind(p), play = p.play.bind(p);
              p.pause = () => { setTimeout(pause, 30); return Promise.resolve(); };
              p.play = () => { setTimeout(play, 30); return Promise.resolve(); };
            }"""
        )
        page.mouse.move(300, 300)
        page.evaluate("SPA.toggleFullscreen()")
        self._hide(page)
        self._double_click(page, 300, 300)
        page.clock.run_for(100)
        assert not page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")
        assert self._paused(page) is False
        assert self._state(page) == "off"

    def test_right_click_does_not_toggle_playback(self, server, page):
        self._playing_hidden(server, page)
        page.mouse.click(301, 300, button="right")
        page.clock.run_for(50)
        assert self._paused(page) is False
        assert self._state(page) == "visible"

    def test_ctrl_click_does_not_toggle_playback(self, server, page):
        self._playing_hidden(server, page)
        page.keyboard.down("Control")
        page.mouse.click(301, 300)
        page.keyboard.up("Control")
        page.clock.run_for(50)
        assert self._paused(page) is False

    def test_touch_press_hands_the_screen_to_the_touch_chrome_without_a_toggle(self, server, page):
        self._playing_hidden(server, page)
        page.evaluate(
            """() => document.getElementById('fs-idle-shield').dispatchEvent(
                 new PointerEvent('pointerdown', {pointerType: 'touch', button: 0, bubbles: true}))"""
        )
        page.clock.run_for(50)
        assert self._paused(page) is False
        assert self._state(page) == "off"
        assert page.evaluate("document.getElementById('view-preview').dataset.touchFs") == "visible"

    def test_click_on_the_pillarbox_bars_does_not_toggle_playback(self, server, page):
        self._on_4_3_video(server, page, 1280, 720)
        page.evaluate("window._vimeoPlayer.play()")
        page.mouse.click(60, 360)
        page.clock.run_for(50)
        assert self._paused(page) is False

    def test_click_on_a_dialog_above_does_not_toggle_playback(self, server, page):
        self._playing_hidden(server, page)
        page.evaluate(
            """() => {
              const b = document.createElement('button');
              b.id = 'above-fs';
              b.style.cssText = 'position:fixed;left:250px;top:250px;width:100px;height:100px;z-index:var(--z-modal)';
              document.body.appendChild(b);
            }"""
        )
        page.mouse.click(300, 300)
        page.clock.run_for(50)
        assert self._paused(page) is False

    def _focus_probe(self, page):
        page.evaluate(
            """() => {
              const f = document.createElement('iframe');
              f.id = 'focus-probe';
              f.style.visibility = 'visible';
              document.querySelector('#view-preview .video-wrap').appendChild(f);
              f.focus();
            }"""
        )
        assert page.evaluate("document.activeElement.id") == "focus-probe"

    def test_a_player_click_outside_fullscreen_does_not_hand_over(self, server, page):
        """Focus going into the player outside fullscreen is no menu over the
        shield; fullscreen must still start on the shield with the keys."""
        self._goto_preview(server, page)
        self._focus_probe(page)
        page.clock.run_for(self.FOCUS_SETTLE_MS + 10)
        self._set_fs(page, True)
        assert self._state(page) == "visible"
        assert page.evaluate("document.activeElement.id") != "focus-probe"

    def test_entering_fullscreen_takes_keyboard_focus_back_from_the_player(self, server, page):
        self._goto_preview(server, page)
        self._focus_probe(page)
        self._set_fs(page, True)
        assert page.evaluate("document.activeElement.id") != "focus-probe"

    def test_entering_fullscreen_takes_the_keys_back_from_inside_the_player(self, server, page):
        """A click in the player leaves focus on a control inside its document,
        not on the frame element; the keys must come back from there too."""
        self._goto_preview(server, page)
        page.evaluate(
            """() => new Promise((resolve) => {
              const f = document.createElement('iframe');
              f.id = 'focus-probe';
              f.style.visibility = 'visible';
              f.srcdoc = '<button>play</button>';
              f.onload = () => { f.contentDocument.querySelector('button').focus(); resolve(); };
              document.querySelector('#view-preview .video-wrap').appendChild(f);
            })"""
        )
        assert page.evaluate("document.activeElement.id") == "focus-probe"
        self._set_fs(page, True)
        # Read before the press, as a person's press comes well after entering:
        # WebKit routes a key by the frame its UI process last heard was
        # focused, and hears of the change only after a round trip.
        assert page.evaluate("document.activeElement.id") != "focus-probe"
        page.keyboard.press("ArrowRight")
        assert page.evaluate("window._vimeoPlayer._currentTime") == 5

    def test_shield_back_by_timeout_under_the_pointer_leaves_focus_in_the_player(self, server, page):
        """The pointer may rest on a Vimeo menu still open under the shield;
        taking focus from the iframe would close it."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        self._focus_probe(page)
        w, h = self._size(page)
        page.mouse.move(w // 2, h // 2)
        page.clock.run_for(self.FOCUS_SETTLE_MS + self.VIMEO_MS + 10)
        page.mouse.move(w // 2 + 10, h // 2)
        page.clock.run_for(200)
        assert self._state(page) == "visible"
        assert page.evaluate("document.activeElement.id") == "focus-probe"

    def test_shield_back_by_timeout_with_the_pointer_on_the_bar_takes_focus_back(self, server, page):
        """A menu above a pointer resting on the bar is out of reach under the
        shield anyway; with focus back, the next click on a menu button is
        seen, so that menu opens with the shield out of its way."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        self._focus_probe(page)
        page.clock.run_for(self.FOCUS_SETTLE_MS + self.VIMEO_MS + 10)
        assert page.evaluate("document.activeElement.id") == "focus-probe"
        page.clock.run_for(200)
        assert page.evaluate("document.activeElement.id") != "focus-probe"

    def test_leaving_fullscreen_right_after_a_timeout_return_leaves_focus_alone(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        self._focus_probe(page)
        page.clock.run_for(self.FOCUS_SETTLE_MS + self.VIMEO_MS + 10)
        self._set_fs(page, False)
        page.clock.run_for(200)
        assert page.evaluate("document.activeElement.id") == "focus-probe"

    def test_a_player_event_under_the_shield_takes_focus_back(self, server, page):
        """A second click on the bar (pause after play) leaves focus in the
        player with the shield already up; without taking it back, the next
        menu button's click would not be seen."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        page.evaluate("window._vimeoPlayer._fire('play', {})")
        self._focus_probe(page)
        page.evaluate("window._vimeoPlayer._fire('pause', {})")
        assert page.evaluate("document.activeElement.id") != "focus-probe"
        page.clock.run_for(self.FOCUS_SETTLE_MS + 50)
        assert self._state(page) == "visible"

    def test_shield_back_by_an_event_takes_focus_back(self, server, page):
        """The event was the choice, and the menu closed with it; with focus
        back, the next click on a menu button is seen again."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        self._focus_probe(page)
        page.evaluate("window._vimeoPlayer._fire('texttrackchange', {})")
        assert self._state(page) == "visible"
        assert page.evaluate("document.activeElement.id") != "focus-probe"

    def _back_with_player_focused(self, server, page, by):
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        self._set_fs(page, True)
        self._into_the_hole(page)
        page.clock.run_for(10)  # the menu click comes after the play, not with it
        self._focus_probe(page)
        if by == "timeout":
            page.clock.run_for(self.FOCUS_SETTLE_MS + self.VIMEO_MS + 10)
        else:
            page.evaluate("window._vimeoPlayer._fire('seeked', {})")
        assert self._state(page) == "visible"
        page.mouse.move(300, 300)

    def test_press_after_the_shield_came_back_by_an_event_is_an_ordinary_click(self, server, page):
        self._back_with_player_focused(server, page, "event")
        page.mouse.click(300, 300)
        page.wait_for_function("() => window._vimeoPlayer._paused === true")
        assert page.evaluate("document.activeElement.id") != "focus-probe"

    def test_first_press_after_the_shield_came_back_by_timeout_only_closes_menus(self, server, page):
        """A Vimeo menu may still be open under the shield: like a click beside
        a menu, the press closes it (taking focus from the player) and does
        nothing more."""
        self._back_with_player_focused(server, page, "timeout")
        page.mouse.click(300, 300)
        page.clock.run_for(50)
        assert self._paused(page) is False
        assert page.evaluate("document.activeElement.id") != "focus-probe"
        page.clock.run_for(600)
        page.mouse.click(300, 300)
        page.clock.run_for(self.DOUBLE_PRESS_MS + 100)
        assert self._paused(page) is True

    def test_double_click_after_the_shield_came_back_by_timeout_leaves_fullscreen(self, server, page):
        self._back_with_player_focused(server, page, "timeout")
        self._double_click(page, 300, 300)
        page.clock.run_for(100)
        assert not page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")
        assert self._paused(page) is False

    def test_hiding_over_the_shield_hands_the_keys_back_to_the_page(self, server, page):
        """Back by timeout the shield leaves focus in the player; once the
        pointer idles over the shield, nobody is using the player."""
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        self._focus_probe(page)
        w, h = self._size(page)
        page.mouse.move(w // 2, h // 2)
        page.clock.run_for(self.FOCUS_SETTLE_MS + self.VIMEO_MS + 10)
        page.mouse.move(w // 2 + 10, h // 2)
        assert page.evaluate("document.activeElement.id") == "focus-probe"
        self._hide(page)
        assert page.evaluate("document.activeElement.id") != "focus-probe"

    def test_leaving_fullscreen_puts_the_shield_away(self, server, page):
        self._playing_hidden(server, page)
        self._set_fs(page, False)
        assert self._state(page) == "off"

    def test_toggling_fullscreen_drives_the_shield(self, server, page):
        self._goto_preview(server, page)
        page.evaluate("SPA.toggleFullscreen()")
        assert self._state(page) == "visible"
        # Toggling back before requestFullscreen settles races syncFsMode.
        page.wait_for_function("() => !!document.fullscreenElement")
        page.evaluate("SPA.toggleFullscreen()")
        page.wait_for_function("() => !document.fullscreenElement")
        assert self._state(page) == "off"

    _HOVER_STUB = """
      (() => {
        const real = window.matchMedia.bind(window);
        const listeners = [];
        const mq = {
          media: '(hover: hover)', matches: false,
          addEventListener: (type, fn) => listeners.push(fn),
          removeEventListener() {},
        };
        window.__setHover = (on) => { mq.matches = on; listeners.forEach((fn) => fn({ matches: on })); };
        window.matchMedia = (q) => (q === '(hover: hover)' ? mq : real(q));
      })();
    """

    def test_no_shield_without_hover(self, server, page):
        page.add_init_script(self._HOVER_STUB)
        self._goto_preview(server, page)
        self._set_fs(page, True)
        assert self._state(page) == "off"

    def test_hover_arriving_later_brings_the_shield(self, server, page):
        page.add_init_script(self._HOVER_STUB)
        self._goto_preview(server, page)
        self._set_fs(page, True)
        page.evaluate("window.__setHover(true)")
        assert self._state(page) == "visible"
        page.evaluate("window.__setHover(false)")
        assert self._state(page) == "off"

    # Entering fullscreen moves the page under a pointer that stays put: the
    # button that was pressed is gone, and the spot can come to lie in the
    # hole over the player's bar. The browser reports that as the pointer
    # leaving the shield for the player, though nobody went there.

    def _grip_fades(self, page):
        # A CSS transition, which the page's clock does not drive.
        page.wait_for_function(
            "() => getComputedStyle(document.getElementById('fs-subs-resize'), '::before').opacity === '0'",
            polling=50,
        )

    def _enter(self, page, layout):
        page.evaluate(f"SPA.toggleFullscreen({json.dumps(layout)})")

    # The browser's own fullscreen settles asynchronously, and a toggle in the
    # middle of it reads as the opposite one; the page's class alone does not.
    _NO_NATIVE_FS = "Element.prototype.requestFullscreen = null; Element.prototype.webkitRequestFullscreen = null;"

    def _bar_spot(self, page, layout):
        """Where the player's bar lies in this layout's fullscreen: measured in
        it, then left again, so the pointer can be put there beforehand."""
        self._enter(page, layout)
        spot = page.evaluate(
            "(() => { const r = document.getElementById('mock-player').getBoundingClientRect();"
            " return [Math.round(r.left + r.width / 2), Math.round(r.bottom - 20)]; })()"
        )
        self._enter(page, layout)
        assert self._state(page) == "off"
        return spot

    @pytest.mark.parametrize("layout", ["overlay", "below"])
    def test_entering_under_a_still_pointer_over_the_bar_hides_it_all_the_same(self, server, page, layout):
        # A paused clock also stops the browser hit-testing a still pointer
        # again after the layout changes, the very thing tested here.
        page.add_init_script(self._NO_NATIVE_FS)
        self._goto_preview(server, page, paused=False)
        x, y = self._bar_spot(page, layout)
        page.mouse.move(x, y)
        self._enter(page, layout)
        page.wait_for_timeout(300)
        assert self._state(page) == "visible", "a still pointer has not gone to the player"
        assert self._hit(page, x, y) == "fs-idle-shield", "the shield covers it, so it can hide"
        self._hide(page)
        self._grip_fades(page)

    @pytest.mark.parametrize("layout", ["overlay", "below"])
    def test_a_move_after_entering_over_the_bar_hands_it_to_the_player(self, server, page, layout):
        page.add_init_script(self._NO_NATIVE_FS)
        self._goto_preview(server, page, paused=False)
        x, y = self._bar_spot(page, layout)
        page.mouse.move(x, y)
        self._enter(page, layout)
        page.wait_for_timeout(300)
        # The first move anchors, the next opens the hole, and the browser
        # finds the player under the pointer only on the one after.
        page.mouse.move(x + 10, y)
        page.mouse.move(x + 20, y)
        page.mouse.move(x + 30, y)
        assert self._state(page) == "vimeo"
        assert self._hit(page, x + 30, y) == "mock-player"

    # While the player has the pointer the shield is away, but the page still
    # sees the pointer wherever the player is not: a YouTube player's own
    # margins and the band below the video. Moved there, it is the page's
    # again, and hides like anywhere else on it.

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_from_the_bar_to_the_pillarbox_the_shield_comes_back(self, server, page, mock_youtube_js):
        route_youtube(page, mock_youtube_js, oembed={"width": 640, "height": 480})
        page.set_viewport_size({"width": 1280, "height": 720})
        self._goto_preview(server, page)
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') === '640 / 480'",
        )
        self._set_fs(page, True)
        self._dismiss_poster(page)
        self._open_holes(page)
        page.mouse.move(640, 700)
        assert self._state(page) == "vimeo"
        page.mouse.move(60, 700, steps=4)
        assert self._state(page) == "visible"
        assert self._hit(page, 60, 700) == "fs-idle-shield"
        self._hide(page)

    def test_from_the_bar_down_to_the_band_below_the_shield_comes_back(self, server, page):
        page.add_init_script(self._NO_NATIVE_FS)
        self._goto_preview(server, page)
        self._enter(page, "below")
        x, mid, bottom = page.evaluate(
            "(() => { const r = document.getElementById('mock-player').getBoundingClientRect();"
            " return [r.left + r.width / 2, r.top + r.height / 2, r.bottom]; })()"
        )
        page.mouse.move(x, mid)
        page.mouse.move(x + 10, mid)
        page.mouse.move(x, bottom - 20)
        assert self._state(page) == "vimeo"
        _, h = self._size(page)
        page.mouse.move(x, (bottom + h) / 2, steps=4)
        assert self._state(page) == "visible"
        self._hide(page)
        self._grip_fades(page)

    def test_moves_over_the_player_keep_it_the_players(self, server, page):
        self._goto_preview(server, page)
        self._set_fs(page, True)
        self._into_the_hole(page)
        w, h = self._size(page)
        page.mouse.move(w // 2 + 40, h - 30)
        page.mouse.move(w // 2, h // 2)
        assert self._state(page) == "vimeo"


class TestTouchFullscreenChrome:
    """Fullscreen on a touch screen (js/touch_fs_chrome.js): no cursor shield,
    so the scale grip and the exit button show after something the page can
    see and fade after three seconds; a faded exit button only comes back on
    the first tap."""

    IDLE_MS = 3000
    _HOVER_STUB = TestFullscreenCursorIdle._HOVER_STUB

    def _fs_on_touch(self, server, page):
        page.add_init_script(TOUCH_FS_EVENT_LOG)
        page.add_init_script(self._HOVER_STUB)
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.clock.install()
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")

    def _state(self, page):
        return page.evaluate("document.getElementById('view-preview').dataset.touchFs || 'off'")

    def _wait_opacity(self, page, selector, pseudo, value):
        # The fade is judged where it ends. WebKit under Playwright can draw no
        # frame for seconds, and a transition then sits at its start however
        # long the wait; finished, it lands on what the CSS says.
        page.evaluate(
            "(s) => document.querySelector(s).getAnimations({subtree: true}).forEach((a) => a.finish())",
            selector,
        )
        try:
            page.wait_for_function(
                f"() => getComputedStyle(document.querySelector('{selector}'), {pseudo}).opacity === '{value}'",
            )
        except PlaywrightTimeoutError:
            pytest.fail(f"{selector} {pseudo} opacity never reached {value}: {touch_fs_snapshot(page)}")

    def _in_fs(self, page):
        return page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")

    def _opacity_fade_seconds(self, page, selector, pseudo):
        # What the CSS declares for the opacity change, read the way the
        # browser pairs the lists: durations and delays repeat when shorter
        # than the property list. Declared, not timed, so no frame is needed.
        return page.evaluate(
            """([s, pseudo]) => {
                const cs = getComputedStyle(document.querySelector(s), pseudo);
                const props = cs.transitionProperty.split(',').map((p) => p.trim());
                const secs = (list) => list.split(',').map((v) => parseFloat(v) * (v.trim().endsWith('ms') ? 0.001 : 1));
                const durations = secs(cs.transitionDuration);
                const delays = secs(cs.transitionDelay);
                const i = props.findLastIndex((p) => p === 'opacity' || p === 'all');
                if (i < 0) return null;
                return {duration: durations[i % durations.length], delay: delays[i % delays.length]};
            }""",
            [selector, pseudo],
        )

    @pytest.mark.mobile
    def test_entering_shows_grip_and_exit_button(self, server, page):
        self._fs_on_touch(server, page)
        assert self._state(page) == "visible"
        assert page.is_visible("#fs-exit")
        self._wait_opacity(page, "#fs-exit", "null", "1")
        assert page.evaluate("getComputedStyle(document.getElementById('fs-subs-resize'), '::before').opacity") != "0"

    @pytest.mark.mobile
    def test_grip_and_exit_button_fade_after_idle(self, server, page):
        self._fs_on_touch(server, page)
        page.clock.run_for(self.IDLE_MS + 100)
        assert self._state(page) == "hidden"
        self._wait_opacity(page, "#fs-subs-resize", "'::before'", "0")
        self._wait_opacity(page, "#fs-exit", "null", "0")
        # _wait_opacity finishes the fade to see where it lands; that it is a
        # fade at all, and a quick one, is what the CSS declares.
        for selector, pseudo in (("#fs-subs-resize", "::before"), ("#fs-exit", None)):
            fade = self._opacity_fade_seconds(page, selector, pseudo)
            assert fade is not None, f"{selector} {pseudo or ''} has no opacity transition: it jumps, it does not fade"
            assert fade["duration"] > 0 and fade["duration"] + fade["delay"] <= 0.3, (
                f"{selector} {pseudo or ''} fade is not quick: {fade}"
            )

    @pytest.mark.mobile
    def test_the_fade_is_judged_where_it_ends_though_no_frame_is_drawn(self, server, page):
        self._fs_on_touch(server, page)
        page.clock.run_for(self.IDLE_MS + 100)
        page.evaluate("document.getAnimations().forEach((a) => a.pause())")
        self._wait_opacity(page, "#fs-subs-resize", "'::before'", "0")
        self._wait_opacity(page, "#fs-exit", "null", "0")

    @pytest.mark.mobile
    def test_tap_on_faded_exit_only_reveals_then_second_tap_leaves(self, server, page):
        self._fs_on_touch(server, page)
        page.clock.run_for(self.IDLE_MS + 100)
        page.evaluate("document.getElementById('fs-exit').click()")
        assert self._in_fs(page)
        assert self._state(page) == "visible"
        page.evaluate("document.getElementById('fs-exit').click()")
        assert not self._in_fs(page)
        assert self._state(page) == "off"

    @pytest.mark.mobile
    def test_player_event_brings_the_controls_back(self, server, page):
        self._fs_on_touch(server, page)
        page.clock.run_for(self.IDLE_MS + 100)
        page.evaluate("window._vimeoPlayer.play()")
        assert self._state(page) == "visible"

    _TAP_AT = """([x, y]) => {
      const el = document.elementFromPoint(x, y);
      el.dispatchEvent(new PointerEvent('pointerdown', {pointerType: 'touch', bubbles: true, clientX: x, clientY: y}));
      el.dispatchEvent(new PointerEvent('pointerup', {pointerType: 'touch', bubbles: true, clientX: x, clientY: y}));
      el.dispatchEvent(new MouseEvent('click', {bubbles: true, clientX: x, clientY: y}));
      return el.id || String(el.className);
    }"""

    @pytest.mark.mobile
    @pytest.mark.parametrize(("provider", "layout"), [("yt", "over"), ("vimeo", "below")])
    def test_a_tap_beside_the_video_brings_the_controls_back(self, server, page, provider, layout):
        page.set_viewport_size({"width": 390, "height": 844})
        self._fs_on_touch(server, page)
        page.evaluate(
            """([provider, layout]) => {
              const vp = document.getElementById('view-preview');
              vp.dataset.provider = provider;
              vp.setAttribute('data-fs-layout', layout);
              if (layout === 'below') layoutBelowBand();
            }""",
            [provider, layout],
        )
        page.clock.run_for(self.IDLE_MS + 100)
        assert self._state(page) == "hidden"
        player = page.evaluate(self._BOX, "#mock-player")
        width, height = page.evaluate("[innerWidth, innerHeight]")
        assert height - player[3] > 40, f"no room under the video: {player}"
        hit = page.evaluate(self._TAP_AT, [width * 0.8, height - 10])
        assert hit not in ("mock-player", "fs-exit", "fs-subs-resize"), f"the tap landed on {hit}"
        assert self._state(page) == "visible"
        assert self._in_fs(page)

    @pytest.mark.mobile
    def test_a_finger_on_the_faded_exit_button_only_reveals_it(self, server, page):
        self._fs_on_touch(server, page)
        page.clock.run_for(self.IDLE_MS + 100)
        page.evaluate(
            self._TAP_AT,
            page.evaluate(
                "(() => { const r = document.getElementById('fs-exit').getBoundingClientRect();"
                " return [r.left + r.width / 2, r.top + r.height / 2]; })()"
            ),
        )
        assert self._in_fs(page)
        assert self._state(page) == "visible"

    @pytest.mark.mobile
    def test_exit_button_sits_top_right_inside_the_safe_area(self, server, page):
        self._fs_on_touch(server, page)
        box = page.evaluate(
            "(() => { const b = document.getElementById('fs-exit').getBoundingClientRect();"
            " return [b.left, b.top, b.right, innerWidth]; })()"
        )
        left, top, right, width = box
        assert top < 40 and right > width - 40 and left > width / 2

    def test_no_exit_button_with_a_mouse(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        assert self._state(page) == "off"
        assert not page.is_visible("#fs-exit")

    _FINGER_PRESS = (
        "document.body.dispatchEvent(new PointerEvent('pointerdown', {pointerType: 'touch', bubbles: true}))"
    )
    _PICTURE = """() => {
      const [w, h] = getComputedStyle(document.getElementById('view-preview'))
        .getPropertyValue('--preview-aspect').split('/').map(Number);
      const width = Math.min(innerWidth, innerHeight * (w && h ? w / h : 16 / 9));
      return [(innerWidth - width) / 2, width];
    }"""
    _BOX = "(sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }"

    def _fs_after_a_finger_on_a_hovering_screen(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        assert page.evaluate("matchMedia('(hover: hover)').matches")
        page.evaluate(self._FINGER_PRESS)
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")

    def test_a_finger_gets_the_touch_chrome_though_the_screen_says_it_hovers(self, server, page):
        self._fs_after_a_finger_on_a_hovering_screen(server, page)
        assert self._state(page) == "visible"
        assert page.is_visible("#fs-exit")
        assert page.evaluate("document.getElementById('fs-idle-shield').dataset.state") == "off"
        assert page.locator("#fs-capture-dot").is_hidden()

    def test_a_finger_gets_the_touch_grip_off_the_player_s_menus(self, server, page):
        self._fs_after_a_finger_on_a_hovering_screen(server, page)
        left, width = page.evaluate(self._PICTURE)
        grip = page.evaluate(self._BOX, "#fs-subs-resize")
        assert grip[2] <= left + width / 3 + 0.5, f"the grip reaches past the picture's left third: {grip}"
        assert grip[3] - grip[1] >= 36, f"the grip is no finger's height: {grip}"

    def test_a_mouse_press_after_a_finger_brings_the_shield_back(self, server, page):
        self._fs_after_a_finger_on_a_hovering_screen(server, page)
        page.mouse.click(5, 5)
        assert self._state(page) == "off"
        assert not page.is_visible("#fs-exit")
        assert page.evaluate("document.getElementById('fs-idle-shield').dataset.state") != "off"


class TestEndFreeze:
    """End-freeze, embedded and fullscreen alike: the player pauses just before
    the video ends so its end screen (Vimeo's 'more from this user', YouTube's
    replay screen) never fires (js/end_freeze.js).
    The mock player reports a 3600s duration; 3599.8 is inside the 0.3s
    epsilon window before the end."""

    END_SEC = 3599.8

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function("() => previewState._duration > 0")

    def _enter_fs(self, page):
        page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
        page.wait_for_timeout(100)

    @pytest.mark.parametrize("page", PROVIDERS, indirect=True)
    def test_freezes_on_last_frame_in_fullscreen(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(f"window._vimeoPlayer._setTime({self.END_SEC})")
        page.wait_for_function("() => window._vimeoPlayer._paused === true", timeout=5000)

    @pytest.mark.parametrize("page", PROVIDERS, indirect=True)
    def test_freezes_on_last_frame_embedded(self, server, page):
        # The end screen shows in the embedded player too: no mode is exempt.
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(f"window._vimeoPlayer._setTime({self.END_SEC})")
        page.wait_for_function("() => window._vimeoPlayer._paused === true", timeout=5000)

    @pytest.mark.parametrize("page", PROVIDERS, indirect=True)
    def test_frozen_latch_lets_viewer_play_the_tail(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(f"window._vimeoPlayer._setTime({self.END_SEC})")
        page.wait_for_function("() => window._vimeoPlayer._paused === true", timeout=5000)
        # A viewer who presses play at the freeze point must be able to watch
        # the tail — the frozen latch must not re-pause.
        page.evaluate("window._vimeoPlayer.play()")
        page.wait_for_timeout(300)
        assert page.evaluate("window._vimeoPlayer._paused") is False

    @pytest.mark.parametrize("page", PROVIDERS, indirect=True)
    def test_rewind_after_freeze_saves_the_resume_position_again(self, server, page):
        # A paused seek into the last 0.3s freezes (and resets the saved
        # position, as the end does). Rewinding below the threshold leaves the
        # end, so the position the reviewer went back to must persist again.
        self._goto_preview(server, page)
        # The freeze and its release come from the per-frame position poll,
        # which a busy runner can delay past any fixed wait.
        page.evaluate(f"window._vimeoPlayer._setTime({self.END_SEC})")
        page.wait_for_function("() => previewState._frozen === true", timeout=5000)
        page.evaluate("window._vimeoPlayer._setTime(1500)")
        page.wait_for_function("() => previewState._frozen === false", timeout=5000)
        page.evaluate("flushPreviewPos()")
        pos = page.evaluate("localStorage.getItem('sy.preview_pos.2001-01-01_Test-Talk.Test-Video')")
        assert pos == "1500", f"the position rewound to must be saved, got {pos}"

    @pytest.mark.parametrize("page", PROVIDERS, indirect=True)
    def test_freeze_clears_saved_resume_position(self, server, page):
        self._goto_preview(server, page)
        self._enter_fs(page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(f"window._vimeoPlayer._setTime({self.END_SEC})")
        page.wait_for_function("() => previewState._frozen === true")
        # The position write is throttled; flushing it now is what would land
        # the end position if the freeze had not cancelled it.
        page.evaluate("flushPreviewPos()")
        pos = page.evaluate("localStorage.getItem('sy.preview_pos.2001-01-01_Test-Talk.Test-Video')")
        assert pos == "0", f"freeze must not persist the end position, got {pos}"

    # Vimeo's getDuration() asked at ready answers with the metadata length, a
    # whole number of seconds (1591), while the media really ends earlier
    # (1590.741) — told by 'durationchange' once playback loads the media. A
    # threshold taken from the metadata leaves the
    # freeze a 41ms window, or none at all, and the end screen wins.
    MEDIA_END_SEC = 3599.6
    INSIDE_MEDIA_WINDOW_SEC = 3599.35

    @pytest.mark.parametrize("page", PROVIDERS, indirect=True)
    def test_freezes_before_the_media_end_not_the_metadata_end(self, server, page):
        self._goto_preview(server, page)
        page.evaluate(f"window._vimeoPlayer._setMediaDuration({self.MEDIA_END_SEC})")
        self._enter_fs(page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(f"window._vimeoPlayer._setTime({self.INSIDE_MEDIA_WINDOW_SEC})")
        page.wait_for_function("() => window._vimeoPlayer._paused === true", timeout=5000)

    def test_late_metadata_length_does_not_override_the_media_length(self, server, page):
        # The media length can land before getDuration() answers; the rounded
        # metadata arriving second must not move the threshold back.
        page.add_init_script("window.__mockDurationHeld = true")
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_function(
            "() => window._vimeoPlayer && window._vimeoPlayer._callbacks.durationchange && typeof window.__releaseMockDuration === 'function'",
            timeout=10000,
        )
        page.evaluate(f"window._vimeoPlayer._setMediaDuration({self.MEDIA_END_SEC})")
        assert page.evaluate("!window.__mockDurationAnswered"), "the metadata must land second"
        page.evaluate("window.__releaseMockDuration()")
        page.wait_for_function("() => window.__mockDurationAnswered === true", timeout=10000)
        self._enter_fs(page)
        page.evaluate("window._vimeoPlayer.play()")
        page.evaluate(f"window._vimeoPlayer._setTime({self.INSIDE_MEDIA_WINDOW_SEC})")
        page.wait_for_function("() => window._vimeoPlayer._paused === true", timeout=5000)


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
class TestYouTubePreview:
    """A talk whose video is on YouTube plays through the YouTube IFrame API
    (js/video_player.js), behind the same preview as a Vimeo one."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_function("() => !!(window.YT && window._vimeoPlayer && window._vimeoPlayer._events.onReady)")

    def test_embeds_the_youtube_player_with_its_api_on_and_captions_off(self, server, page):
        self._goto_preview(server, page)
        src = page.evaluate("window._vimeoPlayer._src")
        assert src.startswith("https://www.youtube.com/embed/AbCdEfGhIjK?"), src
        params = src.split("?", 1)[1].split("&")
        for p in ["enablejsapi=1", "cc_load_policy=0", "rel=0", "iv_load_policy=3", "playsinline=1"]:
            assert p in params, src
        assert "origin=" + quote(server, safe="") in params, src

    def test_marks_the_view_with_its_provider(self, server, page):
        self._goto_preview(server, page)
        assert page.evaluate("document.getElementById('view-preview').dataset.provider") == "yt"

    def test_takes_the_shape_from_oembed(self, server, page):
        self._goto_preview(server, page)
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-aspect') === '1280 / 720'",
            timeout=5000,
        )

    def test_unloads_youtube_captions_once_playing(self, server, page):
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        assert "captions" in page.evaluate("window._vimeoPlayer._unloaded")

    def test_default_youtube_captions_stay_off_when_space_plays_again_in_fullscreen_below(self, server, page):
        page.add_init_script("window.__ccDefaultOn = true")
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer.play()")
        page.wait_for_timeout(100)
        page.evaluate("window._vimeoPlayer.pause()")
        page.click("#btn-fullscreen-below")
        page.keyboard.press(" ")
        page.wait_for_function("() => window._vimeoPlayer._paused === false", timeout=5000)
        page.wait_for_timeout(100)
        assert page.evaluate("window._vimeoPlayer._captionsOn") is False

    def test_resumes_where_the_viewer_left_off(self, server, page):
        page.add_init_script("localStorage.setItem('sy.preview_pos.2001-01-01_Test-Talk.Test-Video', '1500')")
        self._goto_preview(server, page)
        page.wait_for_function("() => window._vimeoPlayer._currentTime === 1500", timeout=5000)

    def test_ending_clears_the_saved_position(self, server, page):
        self._goto_preview(server, page)
        page.evaluate("window._vimeoPlayer._setTime(1500); window._vimeoPlayer._fire('ended')")
        page.evaluate("flushPreviewPos()")
        pos = page.evaluate("localStorage.getItem('sy.preview_pos.2001-01-01_Test-Talk.Test-Video')")
        assert pos in (None, "0"), pos

    def test_switching_videos_builds_the_next_youtube_player(self, server, page):
        self._goto_preview(server, page)
        page.evaluate(
            "document.getElementById('mock-player').replaceWith(Object.assign(document.createElement('iframe'), {id: 'vimeo-player'}))"
        )
        page.evaluate("location.hash = '#/preview/2001-01-01_Test-Talk/Test-Video-2'")
        page.wait_for_function("() => window.__mockPlayers.length === 2", timeout=5000)
        assert page.evaluate("window._vimeoPlayer._src").startswith("https://www.youtube.com/embed/ZyXwVuTsRqP?")


class TestClearAllCount:
    """Preview's Clear-all button must show (N) suffix, matching Revert-all."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_timeout(500)

    def test_clear_all_btn_shows_count(self, server, page):
        self._goto_preview(server, page)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        btn = page.locator("#btn-clear-all")
        assert btn.is_visible()
        assert "(1)" in (btn.text_content() or "")
        _seek_with_srt(page, 7)
        page.click("#btn-mark")
        assert "(2)" in (btn.text_content() or "")


class TestEditItemLayout:
    """The × delete button on the preview edit list must be the last column
    (to the right of the edit field), not between tc and orig."""

    def _open_edit_mode(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_selector(".edit-item")

    def test_delete_button_is_rightmost(self, server, page):
        self._open_edit_mode(server, page)
        rects = page.evaluate(
            "(() => { const it = document.querySelector('.edit-item'); "
            "const q = s => it.querySelector(s).getBoundingClientRect(); "
            "return {tc: q('.tc'), orig: q('.orig'), edited: q('.edited'), del: q('.del')}; })()"
        )
        # × must sit to the right of the edit field (grid col 3, after col 2).
        assert rects["del"]["left"] >= rects["edited"]["right"] - 1, rects
        # × must not sit between tc and orig (the old broken layout).
        assert rects["del"]["left"] > rects["orig"]["left"], rects

    def test_delete_still_removes(self, server, page):
        self._open_edit_mode(server, page)
        assert page.locator(".edit-item").count() == 1
        page.locator(".edit-item .del").click()
        page.wait_for_timeout(100)
        assert page.locator(".edit-item").count() == 0


class TestDestructiveButtonsInSync:
    """Clear-all (preview) and Revert-all (review) are the same kind of
    'blow away my local changes' button; make sure they stay aligned in
    layout, color, and visibility so the UI reads consistently."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_timeout(500)

    def _goto_review_with_edit(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        cell = page.locator(".cell.uk .cell-text").first
        cell.click()
        caret_to_end(page)
        cell.type(" edited")
        cell.press("Tab")
        page.wait_for_timeout(200)

    def test_both_buttons_have_danger_class(self, server, page):
        self._goto_preview(server, page)
        assert "danger" in (page.locator("#btn-clear-all").get_attribute("class") or "")
        self._goto_review_with_edit(server, page)
        assert "danger" in (page.locator("#btn-revert-all").get_attribute("class") or "")

    def test_both_buttons_use_danger_background(self, server, page):
        """Clear-all and Revert-all must share the same red danger-bg so
        the UI communicates 'destructive action' consistently."""
        self._goto_preview(server, page)
        # Make clear-all visible by adding a marker.
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        clear_bg = page.evaluate("getComputedStyle(document.getElementById('btn-clear-all')).backgroundColor")
        self._goto_review_with_edit(server, page)
        revert_bg = page.evaluate("getComputedStyle(document.getElementById('btn-revert-all')).backgroundColor")
        assert clear_bg == revert_bg

    def test_both_buttons_sit_last_in_header_actions(self, server, page):
        """Destructive action should be the rightmost button in both
        headers, so destructive and primary are never adjacent by accident."""
        self._goto_preview(server, page)
        last_preview = page.evaluate("document.querySelector('#view-preview .header-actions').lastElementChild.id")
        assert last_preview == "btn-clear-all"
        self._goto_review_with_edit(server, page)
        last_review = page.evaluate("document.querySelector('#view-review .header-actions').lastElementChild.id")
        assert last_review == "btn-revert-all"


class TestRevertAllConfirmation:
    """Revert all on the review page must ask for confirmation, mirroring
    the preview's Clear all button."""

    def _goto_review_with_edit(self, server, page):
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        cell = page.locator(".cell.uk .cell-text").first
        cell.click()
        caret_to_end(page)
        cell.type(" edited")
        cell.press("Tab")
        page.wait_for_timeout(200)
        return cell

    def test_revert_all_button_visible_after_edit(self, server, page):
        self._goto_review_with_edit(server, page)
        assert page.locator("#btn-revert-all").is_visible()

    def test_revert_all_prompts_confirmation(self, server, page):
        self._goto_review_with_edit(server, page)
        page.click("#btn-revert-all")
        # If the dialog never opens, the helper raises — fail with a clear
        # assertion message instead of a timeout.
        assert page.wait_for_selector(".sy-modal") is not None, "Expected a confirm dialog before reverting"
        spa_confirm_accept(page)

    def test_revert_all_cancel_keeps_edits(self, server, page):
        self._goto_review_with_edit(server, page)
        page.click("#btn-revert-all")
        spa_confirm_dismiss(page)
        edits = page.evaluate(
            "JSON.parse(localStorage.getItem('review_transcript_2001-01-01_Test-Talk_uk') || '{}').edits || {}"
        )
        assert len(edits) == 1, "Cancelling confirm must keep edits intact"
        assert page.locator("#btn-revert-all").is_visible()

    def test_revert_all_confirm_clears_edits(self, server, page):
        self._goto_review_with_edit(server, page)
        page.click("#btn-revert-all")
        spa_confirm_accept(page)
        edits = page.evaluate(
            "JSON.parse(localStorage.getItem('review_transcript_2001-01-01_Test-Talk_uk') || '{}').edits || {}"
        )
        assert edits == {}
        assert page.locator("#btn-revert-all").is_visible() is False


class TestClipboardCopyDialog:
    """Regression: the clipboard-copy branch of createIssue / openEditor /
    createPreviewIssue / openPreviewEditor / addTalk MUST block on a confirm
    dialog before calling window.open — otherwise the new tab steals focus
    and the user never sees the "paste Ctrl+V" instruction. A prior PR
    downgraded these five alert() calls to showToast(), silently dropping
    the notification. These tests fail the moment window.open fires before
    the user clicks through the dialog.
    """

    # Stubs mirror the ones used throughout this module: capture the URL
    # window.open was called with, and pretend the clipboard write
    # succeeded. `__spa_auto_info_confirm = false` turns OFF the fixture's
    # fast-path so the real DOM dialog renders and the test can assert on
    # it.
    _STUBS = (
        "window.__spa_auto_info_confirm = false;"
        " window._openedUrl = null;"
        " window._openCount = 0;"
        " window.open = function(u) { window._openCount++; window._openedUrl = u; };"
        " window._clipText = '';"
        " navigator.clipboard.writeText = function(t) {"
        "   window._clipText = t; return Promise.resolve();"
        " };"
    )

    def _expect_dialog_then_opens(self, page, expected_url_substr):
        """Assert: (1) dialog appears, (2) window.open has NOT been called,
        (3) clicking the primary button fires window.open with the expected
        URL. Guarantees the dialog actually blocks the tab-open."""
        page.wait_for_selector(".sy-modal")
        assert page.evaluate("window._openCount") == 0, "window.open must NOT be called until the dialog is accepted"
        body = page.locator(".sy-modal-body").text_content() or ""
        # Dialog body must tell user what to do next (paste / select-all).
        assert ("Ctrl+V" in body) or ("paste" in body.lower()), (
            f"Dialog body must contain next-step instructions, got: {body!r}"
        )
        page.locator(".sy-modal-btn.primary").first.click()
        page.wait_for_selector(".sy-modal", state="detached")
        url = page.evaluate("window._openedUrl || ''")
        assert expected_url_substr in url, (
            f"window.open not called with expected URL after dialog accept.\n"
            f"expected substr: {expected_url_substr!r}\ngot: {url!r}"
        )

    def test_open_preview_editor_blocks_on_dialog_before_open(self, server, page):
        """openPreviewEditor with edits → clipboard copy → dialog → open."""
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'DIALOG_REGRESSION_EDIT';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(self._STUBS)
        page.evaluate("SPA.openPreviewEditor()")
        self._expect_dialog_then_opens(page, "final/uk.srt")

    def test_open_preview_editor_no_edits_skips_dialog(self, server, page):
        """Zero-edit path must NOT show the dialog — it opens GitHub directly."""
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)
        page.evaluate(self._STUBS)
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_timeout(200)
        assert page.locator(".sy-modal").count() == 0, "No dialog should appear when there are no edits"
        assert page.evaluate("window._openCount") == 1
        assert "final/uk.srt" in page.evaluate("window._openedUrl || ''")

    def test_open_editor_transcript_mode_blocks_on_dialog_before_open(self, server, page):
        """Review-page openEditor (transcript mode) with edits → dialog before open."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        page.evaluate("reviewState.edits[0] = 'REGRESSION_DIALOG'; saveReview()")
        page.evaluate(self._STUBS)
        page.evaluate("SPA.openEditor()")
        self._expect_dialog_then_opens(page, "transcript_uk.txt")

    def test_create_review_issue_long_body_blocks_on_dialog_before_open(self, server, page):
        """createReviewIssue with an oversize body must copy to clipboard
        AND show the dialog before opening GitHub (URL > 8000 chars)."""
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        # Inflate the body over the 8000-char threshold: one big edit is
        # enough since edits are URL-encoded into the body.
        page.evaluate("reviewState.edits[0] = 'X'.repeat(9000); saveReview();")
        page.evaluate(self._STUBS)
        page.evaluate("SPA.createReviewIssue()")
        self._expect_dialog_then_opens(page, "/issues/new")
        # And the clipboard got the body (not the URL) so the user can paste.
        clip = page.evaluate("window._clipText || ''")
        assert "XXXXX" in clip, "Clipboard should hold the issue body text"

    def test_create_preview_issue_long_body_blocks_on_dialog_before_open(self, server, page):
        """createPreviewIssue in edit mode with an oversize body must show
        the dialog before opening GitHub."""
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)
        # Inflate a single edit so the URL crosses 8000 chars.
        page.evaluate(
            "previewState.edits = previewState.edits || {};"
            " previewState.edits.uk = previewState.edits.uk || {};"
            " previewState.edits.uk[0] = 'X'.repeat(9000);"
        )
        page.evaluate(self._STUBS)
        page.evaluate("SPA.createPreviewIssue()")
        self._expect_dialog_then_opens(page, "/issues/new")
        clip = page.evaluate("window._clipText || ''")
        assert "XXXXX" in clip, "Clipboard should hold the issue body text"

    def test_fixture_auto_confirm_flag_is_default(self, server, page):
        """Sanity check: by default the fixture's fast-path flag is ON, so
        tests that don't care about the dialog don't see it. If this test
        fails, the fast-path stopped working and every other test in this
        module will silently leak modals into page teardown."""
        _goto_preview_video(page, server)
        val = page.evaluate("window.__spa_auto_info_confirm")
        assert val is True, (
            "Fixture must set window.__spa_auto_info_confirm = true so tests that "
            "don't explicitly clear it get the direct window.open path."
        )

    # --- Dismiss affordance: a corner close (X) + Escape/backdrop must NOT
    # open a GitHub tab. The primary "Open GitHub" button is the ONLY path
    # that opens. Regression for: Escape (and a missing cancel button) still
    # firing window.open because the .then() callback ignored the resolved
    # value.
    def _open_preview_editor_dialog(self, page, server):
        """Drive openPreviewEditor with one edit so the clipboard-copy
        confirm dialog renders, and wait for it."""
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.evaluate("""
          var el = document.activeElement;
          el.innerText = 'DIALOG_DISMISS_EDIT';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        """)
        page.wait_for_timeout(50)
        page.evaluate(self._STUBS)
        page.evaluate("SPA.openPreviewEditor()")
        page.wait_for_selector(".sy-modal")

    def test_info_dialog_has_corner_close_button(self, server, page):
        """The info dialog must offer a corner close (X) so the user can
        dismiss it without triggering the primary Open-GitHub action."""
        self._open_preview_editor_dialog(page, server)
        assert page.locator(".sy-modal-close").count() == 1, "Info dialog must render a corner close (X) button."

    def test_escape_dismisses_without_opening_tab(self, server, page):
        """Escape closes the dialog and must NOT open a GitHub tab."""
        self._open_preview_editor_dialog(page, server)
        page.keyboard.press("Escape")
        page.wait_for_selector(".sy-modal", state="detached")
        assert page.evaluate("window._openCount") == 0, "Escape must dismiss the dialog WITHOUT opening a GitHub tab."

    def test_corner_close_dismisses_without_opening_tab(self, server, page):
        """Clicking the corner close (X) closes the dialog and must NOT open
        a GitHub tab."""
        self._open_preview_editor_dialog(page, server)
        page.locator(".sy-modal-close").click()
        page.wait_for_selector(".sy-modal", state="detached")
        assert page.evaluate("window._openCount") == 0, (
            "Clicking the corner close (X) must dismiss the dialog WITHOUT opening a GitHub tab."
        )


class TestPreviewResizeHandleI18n:
    """The preview resize handles are built imperatively (makeDragHandle), so
    their title/aria-label must carry data-i18n* keys — otherwise a UI language
    toggle leaves the tooltip stuck in the previous language."""

    def test_resize_handle_tooltip_refreshes_on_language_toggle(self, server, page):
        page.add_init_script("localStorage.setItem('sy_lang', 'en');")
        page.set_viewport_size({"width": 1600, "height": 900})
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_selector("#preview-player-resize", timeout=10000)
        before = page.evaluate("document.getElementById('preview-player-resize').title")
        assert before == "Drag to resize the player"
        page.click("#prefs-btn")
        page.click("#prefs-lang button[aria-pressed='false']")
        handle = "document.getElementById('preview-player-resize')"
        after_title = page.evaluate(f"{handle}.title")
        after_aria = page.evaluate(f"{handle}.getAttribute('aria-label')")
        assert after_title != before, "resize-handle tooltip must refresh on language toggle"
        expected = page.evaluate("t('preview.resize_player').plainText()")
        assert after_title == expected
        assert after_aria == expected


class TestSubtitleOverlaySize:
    """Subtitle overlay font sizing: width-bound formula, fs-mode baseline,
    and the bidirectional handle→fs-mode mirror."""

    def _goto_preview(self, server, page):
        page.set_viewport_size({"width": 1600, "height": 900})
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        # ensurePreviewResizers fires from a 400ms setTimeout AND from
        # hashchange/resize listeners. Until it has run the no-saved-subs
        # branch will wipe data-subs-tuned and the scale var, racing with
        # anything the test sets. Wait for the handle to appear — that's
        # the deterministic signal that ensurePreviewResizers finished.
        page.wait_for_selector("#preview-subs-resize", timeout=10000)

    def test_an_untouched_block_draws_the_cue_in_the_subtitle_face_with_word_boxes(self, server, page):
        self._goto_preview(server, page)
        _seek_with_srt(page, 2)
        r = page.evaluate(
            """() => { const o = document.getElementById('subtitle-overlay'); const cs = getComputedStyle(o);
            return {words: [...o.querySelectorAll('.fs-word')].map(w => w.textContent), family: cs.fontFamily,
                    font: parseFloat(cs.fontSize), lh: parseFloat(cs.lineHeight), pad: [cs.paddingTop, cs.paddingLeft],
                    tracking: cs.letterSpacing, text: o.textContent}; }"""
        )
        assert r["words"] == ["Перший", "субтитр"]
        assert r["text"] == "Перший субтитр"
        # Chromium quotes the family name, Firefox and WebKit do not.
        assert r["family"].split(",")[0].strip().strip('"') == "SY Subtitle Serif"
        assert r["font"] == 32
        assert r["lh"] == pytest.approx(32 * 1.325, abs=0.1)
        assert r["pad"] == ["12px", "16px"]
        assert r["tracking"] == "normal"

    def test_width_bound_uses_15_3_divisor(self, server, page):
        """The width-bound font is `(cqw - 48px) / 15.3`. On a wide enough
        container the realized font must hit that bound (within rounding)."""
        self._goto_preview(server, page)
        result = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              overlay.textContent = 'Перший субтитр';
              document.documentElement.style.setProperty('--preview-subs-scale', '4');
              const vp = document.getElementById('view-preview');
              vp.setAttribute('data-subs-tuned', '1');
              const cqw = overlay.parentElement.clientWidth;
              return {
                font: parseFloat(getComputedStyle(overlay).fontSize),
                cqw,
              };
            }"""
        )
        width_bound = (result["cqw"] - 48) / 15.3
        assert result["font"] >= width_bound - 1, (
            f"Font {result['font']}px should reach the /15.3 width-bound ≈{width_bound:.1f}px (cqw={result['cqw']}px)"
        )

    def test_min_handle_height_keeps_floor(self, server, page):
        """Floor should still be the 24px lower bound from the clamp."""
        self._goto_preview(server, page)
        font_px = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              document.documentElement.style.setProperty('--preview-subs-scale', '0.5');
              const vp = document.getElementById('view-preview');
              vp.setAttribute('data-subs-tuned', '1');
              return parseFloat(getComputedStyle(overlay).fontSize);
            }"""
        )
        assert font_px == 24, f"Subtitle font should sit on the 24px floor: {font_px}px"

    def test_a_tuned_block_is_as_tall_as_the_block_height_property(self, server, page):
        self._goto_preview(server, page)
        r = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              const vp = document.getElementById('view-preview');
              document.documentElement.style.setProperty('--preview-subs-scale', '1');
              vp.setAttribute('data-subs-tuned', '1');
              vp.style.setProperty('--preview-subs-block-h', '300px');
              overlay.style.removeProperty('height');
              fillFullscreenSubtitle(overlay, 'Так.');
              return {h: overlay.offsetHeight, scroll: overlay.scrollHeight, client: overlay.clientHeight};
            }"""
        )
        assert r["h"] == 300, r
        assert r["scroll"] <= r["client"], r

    def test_fs_mode_font_follows_subs_handle(self, server, page):
        """Fullscreen overlay must scale with the embedded resize handle:
        larger letters in preview should also enlarge fullscreen subtitles.
        The scale is written by JS (applySubsPx) next to the value, not
        derived from it in CSS — so the test must set both vars."""
        self._goto_preview(server, page)
        result = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              const vp = document.getElementById('view-preview');
              vp.classList.add('fs-mode');
              vp.setAttribute('data-subs-tuned', '1');
              const setHandle = (h) => {
                const scale = Math.max(0.5, Math.min(4, h / 120));
                document.documentElement.style.setProperty('--preview-subs-h', h + 'px');
                document.documentElement.style.setProperty('--preview-subs-scale', String(scale));
              };
              setHandle(120);
              const small = parseFloat(getComputedStyle(overlay).fontSize);
              setHandle(720);
              const big = parseFloat(getComputedStyle(overlay).fontSize);
              vp.classList.remove('fs-mode');
              return { small, big };
            }"""
        )
        assert result["big"] > result["small"], (
            f"Fullscreen font should grow with subs handle, got small={result['small']}px big={result['big']}px"
        )

    # fs-mode no-drag baseline = 4% of the displayed video's width (64px for a
    # 16:9 video filling 1600x900); the floor leaves ~12% rounding slack.
    # TINY_PX catches regressions to the embedded base 32px font.
    FS_MODE_BASELINE_RATIO = 0.04
    FS_MODE_BASELINE_FLOOR = 0.875
    FS_MODE_TINY_PX = 30
    FS_MODE_FLOOR_PX = 20  # drag-down must stay readable.

    # Single source of truth for the test-side mirror of applySubsPx — used
    # by every "set the handle to h, read the resulting font" probe so a
    # constant change in the production formula doesn't silently leave the
    # tests asserting against stale numbers.
    #
    # It must also PERSIST the height (localStorage keySubs), exactly as a real
    # drag's onCommit does. Without that, the tuned state is unsaved: the resize
    # that fires when this probe toggles native fullscreen re-runs
    # ensurePreviewResizers, which — seeing no saved subs — wipes data-subs-tuned
    # and --preview-subs-scale, dropping the fs-mode font back to the un-tuned
    # baseline. That race is the long-standing `big == baseline` flake. Saving
    # makes ensurePreviewResizers RE-APPLY the height (the real-usage path) so the
    # scale survives the toggle deterministically. Key mirrors production:
    # 'sy.preview_subs_h.' + previewTalkKey() where previewTalkKey = talk '.' video
    # parsed from the #/preview/<talk>/<video> hash.
    _SET_HANDLE_JS = """
      (h) => {
        const scale = Math.max(0.5, Math.min(4, h / 120));
        document.documentElement.style.setProperty('--preview-subs-h', h + 'px');
        document.documentElement.style.setProperty('--preview-subs-scale', String(scale));
        document.getElementById('view-preview').setAttribute('data-subs-tuned', '1');
        const m = (location.hash || '').match(/^#\\/preview\\/([^/]+)\\/([^/?#]+)/);
        if (m) localStorage.setItem('sy.preview_subs_h.' + m[1] + '.' + m[2], String(h));
      }
    """

    def _wait_for_handle(self, page):
        """The resize handle is installed asynchronously via a setTimeout
        chain after hashchange — a fixed sleep is unreliable across machines."""
        page.wait_for_selector("#preview-subs-resize", timeout=10000)

    def _wait_fs_engaged(self, page):
        """Wait until requestFullscreen has actually engaged. Best-effort:
        some headless environments never grant native fullscreen, in which
        case there is no pending request to race and the synchronous .fs-mode
        class (added by toggleFullscreen itself) is already in effect, so a
        timeout here is benign."""
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

        with contextlib.suppress(PlaywrightTimeoutError):
            page.wait_for_function(
                "() => document.fullscreenElement === document.getElementById('view-preview')",
                timeout=2000,
            )

    def _enter_fs(self, page):
        """Enter REAL native fullscreen and wait until requestFullscreen has
        actually engaged. requestFullscreen is async: without this wait a
        following exit toggle can fire while the request is still pending,
        leaving document.fullscreenElement set after .fs-mode is removed — the
        next enter is then misread as an exit and the font is measured in the
        embedded (non-fs) state. Waiting for the native state to settle keeps
        the enter/exit probe sequence deterministic while still exercising the
        real Fullscreen API."""
        page.evaluate("SPA.toggleFullscreen()")
        self._wait_fs_engaged(page)

    def _exit_fs(self, page):
        """Exit native fullscreen and wait until it has fully released, so the
        next _enter_fs starts from a clean state. Best-effort like _enter_fs:
        if native FS never engaged there is nothing to release."""
        from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

        page.evaluate("SPA.toggleFullscreen()")
        with contextlib.suppress(PlaywrightTimeoutError):
            page.wait_for_function("() => document.fullscreenElement === null", timeout=2000)

    def _read_fs_font_px_via_toggle(self, page, drag_to_h=None):
        """Enter real fullscreen (optionally after dragging the embedded handle,
        which sets --preview-subs-scale via JS) and read the resulting subtitle
        overlay font size.

        The tune and the fullscreen toggle run in ONE evaluate, so the preview
        boot's pending `setTimeout(maybeInstallResize, 50)` chain cannot fire
        between them in EMBEDDED mode. It once re-applied the just-persisted
        value through the embedded width limit and shrank the scale with it,
        the `big=59.6 < baseline=64` flake. The restore now reads the scale
        from the stored value (applySubsPx's second argument); with no gap the
        probe does not depend on that either, as maybeInstallResize is gated
        on `!fs-mode`."""
        if drag_to_h is not None:
            page.evaluate(
                f"(h) => {{ const setHandle = {self._SET_HANDLE_JS}; setHandle(h); SPA.toggleFullscreen(); }}",
                drag_to_h,
            )
            self._wait_fs_engaged(page)
        else:
            self._enter_fs(page)
        return page.evaluate("parseFloat(getComputedStyle(document.getElementById('subtitle-overlay')).fontSize)")

    def _fs_video_box(self, page):
        """The 16:9 video's displayed (width, height) in fullscreen. Read, not
        assumed from the viewport: headless Firefox lays a native fullscreen
        out on a screen of its own size, whatever the viewport."""
        return page.evaluate("[Math.min(innerWidth, innerHeight * 16 / 9), Math.min(innerHeight, innerWidth * 9 / 16)]")

    def test_fs_mode_default_matches_baseline(self, server, page):
        """Entering fullscreen WITHOUT having dragged must give the
        un-tuned baseline, 4% of the video width — not tiny
        (cascade-fallback bug) and not oversize."""
        self._goto_preview(server, page)
        font_px = self._read_fs_font_px_via_toggle(page, drag_to_h=None)
        baseline = self.FS_MODE_BASELINE_RATIO * self._fs_video_box(page)[0]
        assert font_px >= baseline * self.FS_MODE_BASELINE_FLOOR, (
            f"fs-mode default font shrank to {font_px}px — expected ≈ {baseline}px (4% of the video width)"
        )
        # Unscaled, nothing may push it past 4% of the width; allow slack for
        # rounding/scrollbars.
        assert font_px <= baseline * 1.1, f"fs-mode default {font_px}px exceeds 4% of the video width"

    def test_fs_mode_smaller_block_shrinks_proportionally(self, server, page):
        """A smaller embedded subtitle block (handle dragged UP — the handle
        sits below the overlay, so handle-up = block shrinks) must mirror
        into a smaller fullscreen font. This is the new bidirectional
        behavior."""
        self._goto_preview(server, page)
        baseline = self._read_fs_font_px_via_toggle(page, drag_to_h=None)
        self._exit_fs(page)
        small = self._read_fs_font_px_via_toggle(page, drag_to_h=60)
        assert small < baseline, f"Smaller block did NOT shrink fs-mode font: baseline={baseline}px, small={small}px"
        assert small >= self.FS_MODE_FLOOR_PX, (
            f"fs-mode shrank past the readable floor: {small}px < {self.FS_MODE_FLOOR_PX}px"
        )

    def test_fs_mode_taller_block_enlarges_proportionally(self, server, page):
        """A taller embedded subtitle block (handle dragged DOWN — handle
        sits below the overlay, dy>0 grows the block) must mirror into a
        bigger fullscreen font."""
        self._goto_preview(server, page)
        baseline = self._read_fs_font_px_via_toggle(page, drag_to_h=None)
        self._exit_fs(page)
        big = self._read_fs_font_px_via_toggle(page, drag_to_h=600)
        assert big > baseline, f"Taller block did NOT enlarge fs-mode font: baseline={baseline}px, big={big}px"

    def test_fs_mode_drag_to_default_keeps_baseline(self, server, page):
        """Setting handle exactly at the embedded default (120px → scale 1)
        must give exactly the un-tuned baseline."""
        self._goto_preview(server, page)
        font_px = self._read_fs_font_px_via_toggle(page, drag_to_h=120)
        floor = self.FS_MODE_BASELINE_RATIO * self._fs_video_box(page)[0] * self.FS_MODE_BASELINE_FLOOR
        assert font_px >= floor, f"fs-mode at scale 1.0 disagreed with baseline: {font_px}px < {floor}px"

    def test_toggleFullscreen_applies_class_synchronously(self, server, page):
        """The bug: when toggleFullscreen relied on the fullscreenchange
        event to add the .fs-mode class, browsers that delay or never fire
        the event (Safari → webkitfullscreenchange; headless chromium can
        skip it) showed the embedded base 32px font instead of fs-mode.
        Reading getComputedStyle synchronously, before any RAF, must already
        see the fs-mode font."""
        self._goto_preview(server, page)
        result = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              const vp = document.getElementById('view-preview');
              SPA.toggleFullscreen();
              // No await, no rAF: we MUST already be in fs-mode now.
              return {
                hasFsClass: vp.classList.contains('fs-mode'),
                font: parseFloat(getComputedStyle(overlay).fontSize),
              };
            }"""
        )
        assert result["hasFsClass"], "SPA.toggleFullscreen() did not add .fs-mode synchronously"
        assert result["font"] > self.FS_MODE_TINY_PX, (
            f"Synchronous fs-mode font is {result['font']}px — falling back "
            f"to the embedded base 32px means .fs-mode CSS isn't applying yet"
        )

    def test_toggleFullscreen_survives_missing_fullscreenchange(self, server, page):
        """Simulate a browser that dispatches no fullscreenchange event
        (Safari without the webkit listener wired, sandboxed iframe, etc).
        The class must still come from toggleFullscreen itself."""
        self._goto_preview(server, page)
        font = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              const vp = document.getElementById('view-preview');
              // Block the standard event from firing — a stand-in for
              // browsers that only emit a vendor-prefixed variant.
              document.addEventListener('fullscreenchange',
                e => e.stopImmediatePropagation(), true);
              SPA.toggleFullscreen();
              return parseFloat(getComputedStyle(overlay).fontSize);
            }"""
        )
        assert font > self.FS_MODE_TINY_PX, (
            f"Without a fullscreenchange event, fs-mode font fell back to "
            f"{font}px — toggleFullscreen must add the class itself"
        )

    def test_drag_handle_mirrors_into_fs_mode(self, server, page):
        """Once in fs-mode, the embedded resize state must mirror
        bidirectionally — taller block → bigger fs font; shorter block →
        smaller fs font (down to the readable floor)."""
        self._goto_preview(server, page)
        result = page.evaluate(
            f"""() => {{
              const overlay = document.getElementById('subtitle-overlay');
              SPA.toggleFullscreen();
              const setHandle = {self._SET_HANDLE_JS};
              const fontAt = (h) => {{
                setHandle(h);
                return parseFloat(getComputedStyle(overlay).fontSize);
              }};
              return {{
                baseline: fontAt(120),
                enlarged: fontAt(600),
                shrunk:   fontAt(60),
              }};
            }}"""
        )
        assert result["enlarged"] > result["baseline"], (
            f"Taller block did not grow fs-mode font: baseline={result['baseline']}px enlarged={result['enlarged']}px"
        )
        assert result["shrunk"] < result["baseline"], (
            f"Shorter block did not shrink fs-mode font: baseline={result['baseline']}px shrunk={result['shrunk']}px"
        )

    # === Tests that exercise the actual JS code path (applySubsPx, reset,
    # persistence, hard caps) so a refactor of those code paths can't slip
    # past with a green suite. ===

    def test_handle_arrow_keys_set_scale_var_via_real_apply(self, server, page):
        """ArrowDown on the focused resize handle calls onMove.apply, which
        IS the production applySubsPx. This exercises the real JS path
        instead of the test re-implementing the formula."""
        self._goto_preview(server, page)
        self._wait_for_handle(page)
        page.locator("#preview-subs-resize").focus()
        for _ in range(5):
            page.keyboard.press("ArrowDown")
        result = page.evaluate(
            """() => ({
              scale: getComputedStyle(document.documentElement)
                .getPropertyValue('--preview-subs-scale').trim(),
              tuned: document.getElementById('view-preview')
                .getAttribute('data-subs-tuned'),
            })"""
        )
        assert result["tuned"] == "1", "applySubsPx didn't set data-subs-tuned"
        assert result["scale"] != "", "applySubsPx didn't set --preview-subs-scale"
        # Must be a valid finite number string, never 'NaN'.
        scale_val = float(result["scale"])
        assert 0.5 <= scale_val <= 4, f"scale {scale_val} outside [0.5, 4] clamp"

    # Before the first cue the block stands at its own height; between two the
    # render loop holds the last one's (inline `height`, `important`).
    in_a_gap = pytest.mark.parametrize(
        "times, held", [pytest.param((0.5,), False, id="before-the-first"), pytest.param((2, 5.5), True, id="between")]
    )

    def _rest_in_a_gap(self, server, page, times, held):
        self._goto_preview(server, page)
        for sec in times:
            _seek_with_srt(page, sec)
        block = page.evaluate(
            "() => { const o = document.getElementById('subtitle-overlay'); return [o.textContent, !!o.style.height]; }"
        )
        assert block == ["", held]

    @in_a_gap
    def test_dragged_block_takes_the_talks_height_at_once_in_a_gap(self, server, page, times, held):
        """Dragging the handle must show the talk's height right away, not at
        the next cue. Dragged up, to a block lower than the gap's hold: one that
        grows outranks the hold by its min-height.

        The drag runs in ONE evaluate: the boot's 400ms maybeInstallResize
        fallback no longer untunes a held drag (it skips the restore while a
        grip is held), but one evaluate keeps what is measured free of it."""
        self._rest_in_a_gap(server, page, times, held)
        result = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              const handle = document.getElementById('preview-subs-resize');
              const before = overlay.offsetHeight;
              const ptr = (type, clientY) => new PointerEvent(type, { button: 0, clientY, pointerId: 1, bubbles: true });
              handle.dispatchEvent(ptr('pointerdown', 500));
              for (let dy = 10; dy <= 120; dy += 10) window.dispatchEvent(ptr('pointermove', 500 - dy));
              window.dispatchEvent(ptr('pointerup', 380));
              return {
                before,
                h: overlay.offsetHeight,
                block: parseFloat(document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h')),
              };
            }"""
        )
        assert result["h"] < result["before"], f"drag did not lower the block: {result}"
        assert abs(result["h"] - result["block"]) <= 1, (
            f"box stayed {result['h']}px after the drag laid the block out at {result['block']}px"
        )

    @in_a_gap
    def test_a_bare_press_keeps_the_gap_hold_of_an_untouched_block(self, server, page, times, held):
        """The press measures what the block would take once tuned, and that
        layout releases the gap's inline height. A press that never moves (a
        click, a tap, half a double click) must leave the box as it was, or
        the list under it jumps until the next cue."""
        self._rest_in_a_gap(server, page, times, held)
        result = page.evaluate(
            """() => {
              const overlay = document.getElementById('subtitle-overlay');
              const handle = document.getElementById('preview-subs-resize');
              const state = () => ({
                pin: overlay.style.getPropertyValue('height'),
                prio: overlay.style.getPropertyPriority('height'),
                h: overlay.offsetHeight,
              });
              const before = state();
              const ptr = (type) => new PointerEvent(type, { button: 0, clientY: 500, pointerId: 1, bubbles: true });
              handle.dispatchEvent(ptr('pointerdown'));
              window.dispatchEvent(ptr('pointerup'));
              return {
                before,
                after: state(),
                tuned: document.getElementById('view-preview').getAttribute('data-subs-tuned'),
              };
            }"""
        )
        assert result["tuned"] is None, f"a bare press tuned the block: {result}"
        assert result["after"] == result["before"], f"a bare press moved the gap hold: {result}"

    def test_handle_double_click_resets_scale_and_tuned(self, server, page):
        """Double-clicking the handle triggers onReset, which must wipe
        --preview-subs-scale and data-subs-tuned. A future refactor that
        forgets one of those would silently leave fs scaled after reset."""
        self._goto_preview(server, page)
        self._wait_for_handle(page)
        handle = page.locator("#preview-subs-resize")
        handle.focus()
        for _ in range(5):
            page.keyboard.press("ArrowDown")
        before = page.evaluate(
            """() => ({
              tuned: document.getElementById('view-preview').getAttribute('data-subs-tuned'),
              scale: getComputedStyle(document.documentElement)
                .getPropertyValue('--preview-subs-scale').trim(),
            })"""
        )
        assert before["tuned"] == "1" and before["scale"] != "", (
            f"Test setup failed — drag didn't tune the overlay: {before}"
        )
        handle.dblclick()
        # --preview-subs-h has no default: no CSS reads it, it only records the
        # applied value. data-subs-tuned and the scale var are the user-set
        # state a reset must wipe.
        after = page.evaluate(
            """() => ({
              tuned: document.getElementById('view-preview').getAttribute('data-subs-tuned'),
              scale: getComputedStyle(document.documentElement)
                .getPropertyValue('--preview-subs-scale').trim(),
              hInline: document.documentElement.style.getPropertyValue('--preview-subs-h'),
            })"""
        )
        assert after["tuned"] is None, f"Reset didn't clear data-subs-tuned (got {after['tuned']!r})"
        assert after["scale"] == "", f"Reset didn't clear --preview-subs-scale (got {after['scale']!r})"
        assert after["hInline"] == "", f"Reset didn't clear inline --preview-subs-h (got {after['hInline']!r})"

    def test_localstorage_subs_height_round_trips_on_load(self, server, page):
        """A persisted subs-h value must be re-applied on the next page
        load by applySubsPx (which sets the scale var). Persistence
        silently breaking is the most common subtle bug for handle features."""
        self._goto_preview(server, page)
        self._wait_for_handle(page)
        page.locator("#preview-subs-resize").focus()
        for _ in range(8):
            page.keyboard.press("ArrowDown")
        # Reload the same talk and check persistence ran applySubsPx.
        self._goto_preview(server, page)
        self._wait_for_handle(page)
        result = page.evaluate(
            """() => ({
              tuned: document.getElementById('view-preview').getAttribute('data-subs-tuned'),
              scale: getComputedStyle(document.documentElement)
                .getPropertyValue('--preview-subs-scale').trim(),
              h: getComputedStyle(document.documentElement)
                .getPropertyValue('--preview-subs-h').trim(),
            })"""
        )
        assert result["tuned"] == "1", f"Reload didn't re-tune the overlay from localStorage: {result}"
        assert result["h"] != "", f"Reload didn't re-apply --preview-subs-h: {result}"
        assert result["scale"] != "", f"Reload didn't re-apply --preview-subs-scale via applySubsPx: {result}"
        scale_val = float(result["scale"])
        assert 0.5 <= scale_val <= 4, f"scale {scale_val} outside [0.5, 4]"
        # Any path may have laid it out first: the restore, the font or the cues.
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h') !== ''"
        )
        block = page.evaluate(
            """() => ({
              prop: parseFloat(document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h')),
              drawn: document.getElementById('subtitle-overlay').offsetHeight,
            })"""
        )
        assert block["prop"] == pytest.approx(block["drawn"], abs=1), block

    @pytest.mark.parametrize("mode", ["edit", "marker"])
    def test_cues_landing_after_the_restore_lay_the_tuned_block_out(self, server, page, mode):
        """On a slow connection the SRT lands after the restore, the resizer
        timer and the font have all run on no cues: the render loop never
        writes the block's height, so the cues' arrival is what must."""
        page.add_init_script("localStorage.setItem('sy.preview_subs_h.2001-01-01_Test-Talk.Test-Video', '150')")
        held = []
        page.route("**/raw.githubusercontent.com/**/uk.srt", lambda route: held.append(route))
        self._goto_preview(server, page)
        if mode == "marker":
            page.click('.preview-mode-toggle [data-mode="marker"]')
        page.evaluate("() => document.fonts.load('32px \"SY Subtitle Serif\"', 'Яґ').then(() => document.fonts.ready)")
        # Past the resizers' 400 ms timer, so nothing but the cues is left.
        page.wait_for_timeout(600)
        before = page.evaluate(
            """() => ({tuned: document.getElementById('view-preview').getAttribute('data-subs-tuned'),
                      prop: document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h'),
                      cues: (previewState.subtitles || []).length})"""
        )
        assert held, "the SRT request was never made"
        assert before == {"tuned": "1", "prop": "", "cues": 0}, before
        for route in held:
            route.fulfill(status=200, content_type="text/plain", body=SAMPLE_SRT)
        subtitles_loaded(page)
        page.wait_for_function(
            "() => document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h') !== ''"
        )

    def test_a_block_layout_that_throws_is_not_an_srt_failure(self, server, page):
        """The cues landed; a fault in laying out the block under them must not
        report the SRT as failed, nor keep the edit list from rendering."""
        self._goto_preview(server, page)
        self._wait_for_handle(page)
        result = page.evaluate(
            """async () => {
              window.layoutEmbeddedBlockIfStale = () => { throw new Error('layout'); };
              const ok = await loadSubtitleLang(previewState.srtLang || 'uk');
              return {ok, overlay: document.getElementById('subtitle-overlay').textContent};
            }"""
        )
        assert result["ok"] is True, result
        assert "error" not in result["overlay"].lower() and "could not" not in result["overlay"].lower(), result

    def test_fs_mode_font_cap_holds_on_short_viewport(self, server, page):
        """The burn's ceiling (FONT_RATIO_MAX of the video height) must pin
        the fs-mode font even with the handle dragged to its largest
        position — the preview must not grow past what the burn will draw,
        and without a cap two-line subtitles get pushed off the frame."""
        # A short viewport: the 16:9 video is 400px tall (711px wide), so
        # 0.12 x 400 = 48px sits well under 4% of the width x the scale.
        page.set_viewport_size({"width": 1600, "height": 400})
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.wait_for_selector("#preview-subs-resize", timeout=10000)
        font_px = self._read_fs_font_px_via_toggle(page, drag_to_h=720)
        cap = 0.12 * self._fs_video_box(page)[1]
        # Allow 1px rounding slack.
        assert font_px <= cap + 1, f"font cap not enforced: font {font_px}px > {cap}px"


class TestRepoAutoDetect:
    """deriveRepo() makes the SPA org-agnostic: the repo owner/name comes from
    the GitHub Pages host in production, with explicit overrides (?repo= /
    window.__SY_REPO) off Pages and a loud error when unresolvable.
    """

    def test_derive_repo_from_github_pages_host(self, server, page):
        goto_spa(page, server)
        result = page.evaluate(
            """() => ({
                project: deriveRepo('sy-tools.github.io', '/sy-subtitles/', ''),
                nested: deriveRepo('sy-tools.github.io', '/sy-subtitles/index.html', ''),
                old_owner: deriveRepo('slavasubotskiy.github.io', '/sy-subtitles/', ''),
                user_page: deriveRepo('acme.github.io', '/', ''),
            })"""
        )
        assert result["project"] == "sy-tools/sy-subtitles"
        assert result["nested"] == "sy-tools/sy-subtitles"
        assert result["old_owner"] == "slavasubotskiy/sy-subtitles"
        # User/org root page (no path segment): repo is <owner>.github.io.
        assert result["user_page"] == "acme/acme.github.io"

    def test_derive_repo_explicit_overrides_off_pages(self, server, page):
        goto_spa(page, server)
        result = page.evaluate(
            """() => ({
                query: deriveRepo('localhost', '/', '?repo=acme/widgets'),
                injected: deriveRepo('localhost', '/', ''),
            })"""
        )
        # ?repo= wins; otherwise fall back to the test-injected window.__SY_REPO.
        assert result["query"] == "acme/widgets"
        assert result["injected"] == "sy-tools/sy-subtitles"

    def test_derive_repo_throws_when_unresolvable(self, server, page):
        goto_spa(page, server)
        threw = page.evaluate(
            """() => {
                var saved = window.__SY_REPO;
                try { delete window.__SY_REPO; } catch (e) { window.__SY_REPO = undefined; }
                var threw = false;
                try { deriveRepo('example.com', '/', ''); }
                catch (e) { threw = true; }
                window.__SY_REPO = saved;
                return threw;
            }"""
        )
        assert threw, "deriveRepo must throw (loud error) when the repo cannot be resolved"


class TestLocalEditsSurviveReload:
    """Regression: local review/preview edits must persist across a tab reload
    (close-reopen). localStorage is per-origin and the SPA keys edits by talk;
    a reload must restore them.
    """

    def test_review_edits_survive_reload(self, server, page):
        goto_spa(page, server)
        page.evaluate("localStorage.setItem('sy_expert_mode','1'); expertMode=true; applyExpertMode();")
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        page.evaluate("reviewState.edits[0] = 'PERSIST_ME'; reviewState.marks[1] = 'note'; saveReview()")
        raw = page.evaluate("localStorage.getItem('review_transcript_2001-01-01_Test-Talk_uk')")
        assert raw and "PERSIST_ME" in raw, f"edit not written to localStorage: {raw!r}"
        page.reload()
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
        state = page.evaluate("({edits: reviewState.edits, marks: reviewState.marks})")
        assert state["edits"].get("0") == "PERSIST_ME", f"review edit lost after reload: {state}"
        assert state["marks"].get("1") == "note", f"review mark lost after reload: {state}"

    def test_preview_edits_markers_and_mode_survive_reload(self, server, page):
        """All preview-view local changes survive a reload: text edits, markers
        (with their comment), and the marker/edit mode."""
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.evaluate(
            "previewState.mode = 'edit';"
            "previewState.edits.uk = {0: 'PREVIEW_EDIT'};"
            "previewState.markers.push({time: 12, tc: '00:00:12', text: 'blk', comment: 'note'});"
            "savePreviewState()"
        )
        # Text edits go to the canonical per-block store; the preview key keeps
        # only mode + markers.
        canon = page.evaluate(f"localStorage.getItem('{CANON_UK_KEY}')")
        assert canon and "PREVIEW_EDIT" in canon, f"preview edit not written to canonical store: {canon!r}"
        raw = page.evaluate("localStorage.getItem('preview_2001-01-01_Test-Talk_Test-Video')")
        assert raw and "00:00:12" in raw and '"edit"' in raw, f"preview markers/mode not written: {raw!r}"
        page.reload()
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        state = page.evaluate(
            "({edits: (previewState.edits && previewState.edits.uk) || {},"
            " markers: previewState.markers, mode: previewState.mode})"
        )
        assert state["edits"].get("0") == "PREVIEW_EDIT", f"preview edit lost after reload: {state}"
        assert len(state["markers"]) == 1 and state["markers"][0]["comment"] == "note", (
            f"preview marker lost after reload: {state}"
        )
        assert state["mode"] == "edit", f"preview mode lost after reload: {state}"


class TestSrtReviewEditsPersist:
    """Regression: edits made in SRT (subtitles) review mode must persist
    across a reload AND across switching between transcript and SRT modes.

    Transcript-mode edits already persisted; SRT-mode edits were wiped because
    switchReviewMode / switchSrtLang reset reviewState.edits to {} after load,
    and SRT shared the transcript storage key.
    """

    def _goto_review(self, server, page):
        goto_spa(page, server)
        page.evaluate("localStorage.setItem('sy_expert_mode','1'); expertMode=true; applyExpertMode();")
        page.evaluate("location.hash = '#/review/2001-01-01_Test-Talk'")
        page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)

    def _enter_srt(self, page):
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
        page.wait_for_function(
            "() => typeof reviewState !== 'undefined' && reviewState.mode === 'srt'"
            " && document.querySelectorAll('.cell.uk').length > 0",
            timeout=10000,
        )

    def test_srt_edits_survive_reload(self, server, page):
        self._goto_review(server, page)
        self._enter_srt(page)
        page.evaluate("reviewState.edits[0] = 'SRT_PERSIST'; reviewState.marks[1] = 'm'; saveReview()")
        page.reload()
        page.wait_for_function(
            "() => typeof reviewState !== 'undefined' && reviewState.mode === 'srt'"
            " && document.querySelectorAll('.cell.uk').length > 0",
            timeout=10000,
        )
        state = page.evaluate("({edits: reviewState.edits, marks: reviewState.marks})")
        assert state["edits"].get("0") == "SRT_PERSIST", f"SRT edit lost after reload: {state}"
        assert state["marks"].get("1") == "m", f"SRT mark lost after reload: {state}"

    def test_srt_edits_and_marks_survive_mode_switch(self, server, page):
        """A full transcript→SRT→transcript→SRT round-trip keeps each mode's
        own edits AND marks intact."""
        self._goto_review(server, page)
        page.evaluate("reviewState.edits[0] = 'TRANSCRIPT_EDIT'; reviewState.marks[2] = 'T_MARK'; saveReview()")
        self._enter_srt(page)
        page.evaluate("reviewState.edits[0] = 'SRT_EDIT'; reviewState.marks[1] = 'SRT_MARK'; saveReview()")
        # SRT → transcript: transcript edits/marks must come back
        page.evaluate("SPA.switchReviewMode('transcript')")
        page.wait_for_function(
            "() => reviewState.mode === 'transcript' && document.querySelectorAll('.cell.uk').length > 0",
            timeout=10000,
        )
        tr = page.evaluate("({edits: reviewState.edits, marks: reviewState.marks})")
        assert tr["edits"].get("0") == "TRANSCRIPT_EDIT", f"transcript edit lost on switch: {tr}"
        assert tr["marks"].get("2") == "T_MARK", f"transcript mark lost on switch: {tr}"
        # transcript → SRT: SRT edits/marks must come back
        self._enter_srt(page)
        sr = page.evaluate("({edits: reviewState.edits, marks: reviewState.marks})")
        assert sr["edits"].get("0") == "SRT_EDIT", f"SRT edit lost after round-trip: {sr}"
        assert sr["marks"].get("1") == "SRT_MARK", f"SRT mark lost after round-trip: {sr}"

    def test_srt_edits_stored_under_separate_video_lang_key(self, server, page):
        """SRT edits live under their own canonical video+language block store
        (srt_edits_<talk>_<video>_<lang>), not the transcript key — which is
        what keeps them isolated across language switches and shared with the
        preview view of the same video+lang."""
        self._goto_review(server, page)
        page.evaluate("reviewState.edits[0] = 'TRANSCRIPT_EDIT'; saveReview()")
        self._enter_srt(page)
        page.evaluate("reviewState.edits[0] = 'SRT_EDIT'; saveReview()")
        keys = page.evaluate(
            """() => {
                var transcript = localStorage.getItem('review_transcript_2001-01-01_Test-Talk_uk') || '';
                var srtKey = Object.keys(localStorage).find(
                    k => k.indexOf('srt_edits_2001-01-01_Test-Talk_Test-Video') === 0);
                return { transcript, srtKey, srtVal: srtKey ? localStorage.getItem(srtKey) : null };
            }"""
        )
        assert "TRANSCRIPT_EDIT" in keys["transcript"], f"transcript key missing its edit: {keys}"
        assert "SRT_EDIT" not in keys["transcript"], f"SRT edit leaked into transcript key: {keys}"
        assert keys["srtKey"] and "SRT_EDIT" in (keys["srtVal"] or ""), (
            f"SRT edit not stored under the canonical video+lang block key: {keys}"
        )

    def test_transcript_and_srt_edits_are_independent(self, server, page):
        self._goto_review(server, page)
        page.evaluate("reviewState.edits[0] = 'TRANSCRIPT_EDIT'; saveReview()")
        self._enter_srt(page)
        page.evaluate("reviewState.edits[0] = 'SRT_EDIT'; saveReview()")
        page.evaluate("SPA.switchReviewMode('transcript')")
        page.wait_for_function(
            "() => reviewState.mode === 'transcript' && document.querySelectorAll('.cell.uk').length > 0",
            timeout=10000,
        )
        assert page.evaluate("reviewState.edits['0']") == "TRANSCRIPT_EDIT", "transcript edit clobbered by SRT edit"


class TestExpertPipelineButton:
    """The expert-mode pipeline button copies the talk id to the clipboard.

    The copy was reworked from an inline onclick that concatenated the raw
    talk id into an HTML attribute (an XSS sink — CodeQL js/xss #18) to a
    dataset-free addEventListener that reads the id from the render closure.
    This guards that the copy behaviour survived the rework.
    """

    def test_expert_button_copies_talk_id(self, server, page):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.evaluate(
            "window._clipText = '';"
            "navigator.clipboard.writeText = function(t){ window._clipText = t; return Promise.resolve(); };"
        )
        page.evaluate("localStorage.setItem('sy_expert_mode','1'); expertMode=true; applyExpertMode();")
        # Drop the href so the anchor's default new-tab navigation doesn't open
        # a popup during the test; the copy listener fires regardless.
        page.evaluate("document.querySelector('.talk-item .expert-btn').removeAttribute('href')")
        page.click(".talk-item .expert-btn")
        clip = page.evaluate("window._clipText || ''")
        assert clip == "2001-01-01_Test-Talk", f"expert button copied wrong id: {clip!r}"

    def test_talk_id_never_appears_inside_an_inline_onclick(self, server, page):
        """Defense-in-depth: no rendered card carries an inline onclick at all,
        so a talk id (a directory name a malicious PR could craft with quotes)
        can never break out of an attribute into script."""
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.evaluate("localStorage.setItem('sy_expert_mode','1'); expertMode=true; applyExpertMode();")
        onclick_count = page.evaluate("document.querySelectorAll('.talk-item [onclick]').length")
        assert onclick_count == 0, f"a card still uses an inline onclick handler: {onclick_count}"


class TestIndexCardXssDefenses:
    """A hostile amruta_url from meta.yaml (the PR / scraping-bookmarklet vector)
    must not break out of the card's href="". esc()/safeHref() are the only
    defense — there is no CSP — so this renders a card from a real breakout
    payload and asserts the DOM stays clean. Complements the source-regex guards
    in test_spa_xss.js with a behavioural, refactor-resilient check."""

    def test_hostile_amruta_url_cannot_inject_a_tag(self, server, page):
        # Override the default meta.yaml mock with a tag-injection payload.
        page.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=XSS_AMRUTA_TAG_META),
        )
        page.add_init_script("window.__XSS_FIRED = false;")
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.wait_for_timeout(200)
        assert page.evaluate("window.__XSS_FIRED === true") is False, (
            "amruta_url payload broke out of href= and fired onerror"
        )
        assert page.evaluate("document.querySelectorAll('.talk-item img').length") == 0, (
            "an <img> element was injected from the amruta_url payload"
        )

    def test_hostile_amruta_url_cannot_inject_an_attribute(self, server, page):
        # Quote-only breakout: " data-xss="pwned attempts to add a NEW attribute
        # to the anchor. Only the esc() " -> &quot; fix blocks this (< > escaping
        # does not), so this is the test with teeth for the attribute-sanitization
        # alerts (#11-#17).
        page.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=XSS_AMRUTA_ATTR_META),
        )
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        injected = page.evaluate("document.querySelectorAll('.talk-item [data-xss]').length")
        assert injected == 0, "amruta_url broke out of href= and injected a data-xss attribute"

    def test_javascript_scheme_amruta_url_is_dropped(self, server, page):
        js_meta = SAMPLE_META + "amruta_url: 'javascript:window.__XSS_FIRED=true'\n"
        page.route(
            "**/raw.githubusercontent.com/**/meta.yaml",
            lambda route: route.fulfill(status=200, content_type="text/plain", body=js_meta),
        )
        page.add_init_script("window.__XSS_FIRED = false;")
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        bad = page.evaluate(
            "Array.from(document.querySelectorAll('.talk-item a')).filter("
            "a => (a.getAttribute('href') || '').toLowerCase().startsWith('javascript:')).length"
        )
        assert bad == 0, "a javascript: amruta_url survived into an anchor href"


GATE_TEST_PHRASE = "test-passphrase"
GATE_TEST_HASH = "289fa9ee16cb75d517736c68cd7d9a646fde31efead2e17b59c3219bd1548f5f"


def _enable_gate(pg):
    """Inject the expected hash so the gate is active (set BEFORE goto)."""
    pg.add_init_script(f"window.__SY_GATE_HASH = '{GATE_TEST_HASH}';")


class TestPassphraseGate:
    def test_clicking_preview_link_prompts_on_index(self, server, page):
        _enable_gate(page)
        goto_spa(page, server)
        page.wait_for_selector("a.preview-link", timeout=10000)
        page.click("a.preview-link")
        page.wait_for_selector("#sy-gate-input")
        # Still on the index; preview NOT rendered.
        assert "active" in page.locator("#view-index").get_attribute("class")
        assert "active" not in page.locator("#view-preview").get_attribute("class")

    def test_wrong_passphrase_shows_error_no_nav(self, server, page):
        _enable_gate(page)
        goto_spa(page, server)
        page.wait_for_selector("a.preview-link", timeout=10000)
        page.click("a.preview-link")
        page.fill("#sy-gate-input", "wrong-phrase")
        page.click(".sy-modal-btn.primary")
        page.wait_for_selector(".sy-modal-error", state="visible")
        assert "active" not in page.locator("#view-preview").get_attribute("class")
        assert page.locator("#sy-gate-input").count() == 1  # modal still open

    def test_correct_passphrase_navigates_to_preview(self, server, page):
        _enable_gate(page)
        goto_spa(page, server)
        page.wait_for_selector("a.preview-link", timeout=10000)
        page.click("a.preview-link")
        page.fill("#sy-gate-input", GATE_TEST_PHRASE)
        page.press("#sy-gate-input", "Enter")
        # 6000ms: PBKDF2(200k) verify + preview render can be slow on CI.
        page.wait_for_selector("#view-preview.active", timeout=6000)
        # close() removes the backdrop on a 120ms animation timer; wait it out
        # before asserting (same pattern as test_cancel_stays_on_index).
        page.wait_for_selector(".sy-modal", state="detached")
        assert page.locator(".sy-modal").count() == 0

    def test_cancel_stays_on_index(self, server, page):
        _enable_gate(page)
        goto_spa(page, server)
        page.wait_for_selector("a.preview-link", timeout=10000)
        page.click("a.preview-link")
        page.wait_for_selector("#sy-gate-input")
        page.click(".sy-modal-btn:not(.primary)")
        page.wait_for_selector(".sy-modal", state="detached")
        assert "active" in page.locator("#view-index").get_attribute("class")

    def test_deep_link_to_review_while_locked_redirects_and_prompts(self, server, page):
        _enable_gate(page)
        goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
        page.wait_for_selector("#sy-gate-input")
        # Redirected to the index; review NOT rendered.
        assert "active" in page.locator("#view-index").get_attribute("class")
        assert "active" not in page.locator("#view-review").get_attribute("class")
        # Correct phrase -> proceeds to the originally-requested review.
        page.fill("#sy-gate-input", GATE_TEST_PHRASE)
        page.press("#sy-gate-input", "Enter")
        page.wait_for_selector("#view-review.active", timeout=6000)

    def test_already_unlocked_browser_skips_prompt(self, server, page):
        _enable_gate(page)
        page.add_init_script(f"localStorage.setItem('sy_gate', '{GATE_TEST_HASH}');")
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#view-preview.active", timeout=6000)
        assert page.locator("#sy-gate-input").count() == 0

    def test_gate_disabled_opens_without_prompt(self, server, page):
        # No _enable_gate(): APP_GATE_HASH is empty -> fail-open.
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#view-preview.active", timeout=6000)
        assert page.locator("#sy-gate-input").count() == 0

    def test_gate_modal_buttons_do_not_overlap_input(self, server, page):
        _enable_gate(page)
        goto_spa(page, server)
        page.wait_for_selector("a.preview-link", timeout=10000)
        page.click("a.preview-link")
        page.wait_for_selector("#sy-gate-input")
        # The modal slides in with a transform (sy-modal-in). Two separate
        # bounding_box() round trips can straddle that animation and read the
        # input still shifted down by up to 8px while the button has settled,
        # so both are read in one frame, after the animation has finished.
        gap = page.evaluate(
            """async () => {
              const modal = document.querySelector('.sy-modal');
              await Promise.all(modal.getAnimations().map((a) => a.finished));
              const inp = document.getElementById('sy-gate-input').getBoundingClientRect();
              const okb = modal.querySelector('.sy-modal-btn.primary').getBoundingClientRect();
              return okb.top - inp.bottom;
            }"""
        )
        # The buttons must sit clearly BELOW the input — a flush/zero gap renders
        # as the buttons crowding (and visually overlapping) the field.
        assert gap >= 10, f"buttons crowd the input: gap={gap:.1f}px (want >= 10)"

    def test_gate_password_reveal_toggle(self, server, page):
        _enable_gate(page)
        goto_spa(page, server)
        page.wait_for_selector("a.preview-link", timeout=10000)
        page.click("a.preview-link")
        page.wait_for_selector("#sy-gate-input")
        inp = page.locator("#sy-gate-input")
        page.fill("#sy-gate-input", "secret123")
        assert inp.get_attribute("type") == "password"  # masked by default
        # The reveal toggle sits inside the field, on the right.
        reveal = page.locator(".sy-gate-reveal")
        rb = reveal.bounding_box()
        ib = inp.bounding_box()
        assert rb["x"] > ib["x"] + ib["width"] / 2  # right half of the field
        # An <svg> icon (not an emoji glyph), and a state that flips on click.
        assert reveal.locator("svg").count() == 1
        assert reveal.get_attribute("aria-pressed") == "false"
        reveal.click()
        assert inp.get_attribute("type") == "text"  # revealed
        assert inp.input_value() == "secret123"  # value preserved
        assert reveal.get_attribute("aria-pressed") == "true"  # state visibly flips
        reveal.click()
        assert inp.get_attribute("type") == "password"  # masked again
        assert reveal.get_attribute("aria-pressed") == "false"


class TestEditFieldHygiene:
    """The document-level edit-field guards (site/index.html): language
    routing, paste interception, Enter commit, focusout reconciliation.

    The review grid's editable column is NOT always Ukrainian -- it follows
    ?right=<lang> and falls back to the first available final SRT language --
    so typography must follow the column, not a hardcoded 'uk'."""

    REVIEW_UK = "#/review/2001-01-01_Test-Talk"
    REVIEW_EN = "#/review/2001-01-01_Test-Talk?left=uk&right=en"

    def _goto_review(self, page, server, hash):
        goto_spa(page, server, hash)
        page.wait_for_selector(".cell.uk .cell-text", timeout=10000)

    def _focus_empty_cell(self, page):
        """Focus the first editable cell with an empty value and the caret in
        it. Not Control+A: on macOS that is 'move to line start', so the typed
        text would be prepended to the existing content instead of replacing it.
        """
        page.evaluate(
            """() => {
              var el = document.querySelector('.cell.uk .cell-text');
              el.focus();
              el.textContent = '';
              var r = document.createRange();
              r.selectNodeContents(el);
              r.collapse(true);
              var s = window.getSelection();
              s.removeAllRanges();
              s.addRange(r);
            }"""
        )

    def _first_cell_edit(self, page, text):
        page.evaluate(
            """(text) => {
              var el = document.querySelector('.cell.uk .cell-text');
              el.focus();
              el.innerText = text;
              el.dispatchEvent(new Event('input', { bubbles: true }));
            }""",
            text,
        )
        page.wait_for_timeout(100)

    def test_english_column_keeps_english_typography(self, server, page):
        """Ukrainian quotes/dashes must NOT be forced onto an English column;
        edit_sync would commit the corrupted English upstream."""
        self._goto_review(page, server, self.REVIEW_EN)
        self._first_cell_edit(page, 'He said "Yes" \u2014 really')
        stored = page.evaluate("reviewState.edits[0]")
        assert '"Yes"' in stored, f"straight quotes were rewritten: {stored!r}"
        assert "\u2014" in stored, f"the em dash was rewritten: {stored!r}"

    def test_ukrainian_column_still_gets_typography(self, server, page):
        self._goto_review(page, server, self.REVIEW_UK)
        self._first_cell_edit(page, 'Він сказав "так"')
        stored = page.evaluate("reviewState.edits[0]")
        assert stored.endswith("«так»"), f"UK typography not applied: {stored!r}"

    def test_paste_keeps_whitespace_but_gets_field_wide_typography(self, server, page):
        """The paste handler itself only cleans invisibles and flattens breaks
        -- no trim, because a leading space may be intended, and no quote
        resolution, because a fragment has no caret context. Typography then
        arrives from the live pass on the input event the insert fires, which
        sees the WHOLE field and therefore resolves quotes correctly."""
        self._goto_review(page, server, self.REVIEW_UK)
        # Paste AFTER existing text: pasting a leading space into an EMPTY
        # contenteditable makes the browser itself render it as &nbsp; (the
        # very injection this PR fights), and the store trims a leading space
        # anyway. Mid-text is where the fragment's leading space is real.
        page.evaluate(
            """() => {
              var el = document.querySelector('.cell.uk .cell-text');
              el.innerText = 'слово';
              el.focus();
              var r = document.createRange();
              r.selectNodeContents(el);
              r.collapse(false);
              var s = window.getSelection();
              s.removeAllRanges();
              s.addRange(r);
              var dt = new DataTransfer();
              dt.setData('text/plain', ' "х"\\u00a0і\\nдалі');
              // Firefox reads nothing from clipboardData passed to a script-made
              // event's constructor; set on the event, it is read.
              var ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
              Object.defineProperty(ev, 'clipboardData', { value: dt });
              el.dispatchEvent(ev);
            }"""
        )
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').innerText")
        assert "слово «х» і далі" in cell, f"fragment was trimmed or mis-resolved: {cell!r}"
        assert "\n" not in cell and "\u00a0" not in cell, f"breaks/NBSP survived paste: {cell!r}"
        stored = page.evaluate("reviewState.edits[0]")
        assert "«х»" in stored, f"store missed the input-event sanitize: {stored!r}"

    def test_enter_commits_without_a_line_break(self, server, page):
        self._goto_review(page, server, self.REVIEW_UK)
        page.evaluate("document.querySelector('.cell.uk .cell-text').focus()")
        page.keyboard.type("абв")
        page.keyboard.press("Enter")
        page.wait_for_timeout(100)
        focused = page.evaluate("document.activeElement.classList.contains('cell-text')")
        assert focused is False, "Enter did not commit (blur) the cell"
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').innerText")
        assert "\n" not in cell, f"Enter inserted a line break: {cell!r}"

    def test_focusout_reconciles_the_visible_text(self, server, page):
        self._goto_review(page, server, self.REVIEW_UK)
        self._first_cell_edit(page, 'слово "х"')
        page.evaluate("document.querySelector('.cell.uk .cell-text').blur()")
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').innerText")
        assert "«х»" in cell, f"focusout did not reconcile the display: {cell!r}"

    def test_quote_converts_while_typing(self, server, page):
        """The conversion must happen under the caret, not at blur: waiting
        until focus leaves reads as the field ignoring you."""
        self._goto_review(page, server, self.REVIEW_UK)
        self._focus_empty_cell(page)
        page.keyboard.type('Він сказав "так')
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert cell == "Він сказав «так", f"live typography did not run: {cell!r}"
        focused = page.evaluate("document.activeElement.classList.contains('cell-text')")
        assert focused is True, "the field lost focus, so this proved nothing"

    def test_typing_continues_after_a_live_conversion(self, server, page):
        """If the caret jumped on conversion, the tail would land in the wrong
        place and the text would come out scrambled."""
        self._goto_review(page, server, self.REVIEW_UK)
        self._focus_empty_cell(page)
        page.keyboard.type('Він сказав "так" — і пішов')
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert cell == "Він сказав «так» – і пішов", f"caret drifted: {cell!r}"

    def test_word_hyphen_survives_typing(self, server, page):
        """`будь-` must not become an en dash between keystrokes: mid-typing
        the end of the text is only where the caret happens to be."""
        self._goto_review(page, server, self.REVIEW_UK)
        self._focus_empty_cell(page)
        page.keyboard.type("будь-хто")
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert cell == "будь-хто", f"a word hyphen was eaten mid-typing: {cell!r}"

    def test_quote_after_a_typed_space_opens(self, server, page):
        """contenteditable turns the typed space into NBSP; the quote rule must
        read through it or the quote resolves as closing."""
        self._goto_review(page, server, self.REVIEW_UK)
        self._focus_empty_cell(page)
        page.keyboard.type('слово "')
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert cell.endswith("«"), f"quote after a typed space closed instead of opening: {cell!r}"

    def test_english_column_is_not_converted_while_typing(self, server, page):
        self._goto_review(page, server, self.REVIEW_EN)
        self._focus_empty_cell(page)
        page.keyboard.type('He said "yes"')
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert cell == 'He said "yes"', f"English text was converted live: {cell!r}"

    def test_undo_survives_a_live_conversion(self, server, page):
        """The replacement goes through execCommand precisely so the browser's
        undo stack stays intact; a textContent rewrite would flatten it."""
        self._goto_review(page, server, self.REVIEW_UK)
        self._focus_empty_cell(page)
        page.keyboard.type('слово "х')
        page.wait_for_timeout(100)
        before = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert "«х" in before, before
        page.evaluate("document.execCommand('undo')")
        page.wait_for_timeout(100)
        after = page.evaluate("document.querySelector('.cell.uk .cell-text').textContent")
        assert after != before, "undo did nothing -- the undo stack was reset by the live rewrite"

    def test_preview_shift_enter_also_commits(self, server, page):
        """The old preview handler let Shift+Enter insert a line break into a
        single-line subtitle cue; now every Enter commits."""
        _goto_preview_video(page, server)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.wait_for_timeout(50)
        _seek_with_srt(page, 2)
        page.click("#btn-mark")
        page.wait_for_timeout(100)
        page.keyboard.type("Перший рядок")
        page.keyboard.press("Shift+Enter")
        page.wait_for_timeout(100)
        cell = page.evaluate("document.querySelector('.edited').innerText")
        assert "\n" not in cell, f"Shift+Enter inserted a break: {cell!r}"
        focused = page.evaluate("document.activeElement.classList.contains('edited')")
        assert focused is False, "Shift+Enter did not commit (blur) the cue"


class TestPreferencesMenu:
    """The gear menu is the only way into language, theme and expert mode.

    These preferences follow the user across every view, so their controls live
    in one panel rather than as separate header buttons — and each one has to
    keep driving the same stored value the rest of the app reads.
    """

    def test_menu_is_closed_until_the_gear_is_clicked(self, server, page):
        goto_spa(page, server)
        assert page.locator("#prefs-menu").is_visible() is False
        page.click("#prefs-btn")
        assert page.locator("#prefs-menu").is_visible() is True

    def test_escape_closes_the_menu_and_returns_focus_to_the_gear(self, server, page):
        goto_spa(page, server)
        # Opened from the keyboard: WebKit, like Safari, gives a clicked button
        # no focus, so a click leaves none to return.
        page.focus("#prefs-btn")
        page.keyboard.press("Enter")
        assert page.locator("#prefs-menu").is_visible() is True
        page.keyboard.press("Escape")
        assert page.locator("#prefs-menu").is_visible() is False
        # Focus must come back, or a keyboard user is dropped at the top of the
        # document with no idea where the menu went.
        assert page.evaluate("document.activeElement.id") == "prefs-btn"

    def test_clicking_outside_closes_the_menu(self, server, page):
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("h1")
        assert page.locator("#prefs-menu").is_visible() is False

    def test_choosing_a_theme_applies_and_stores_it(self, server, page):
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-theme button:has-text('Dark')")
        assert page.evaluate("document.documentElement.getAttribute('data-theme')") == "dark"
        assert page.evaluate("localStorage.getItem('sy_theme')") == "dark"

    def test_auto_clears_the_theme_so_the_os_decides_again(self, server, page):
        """'auto' is the ABSENCE of a choice: leaving the key set would pin the
        page to whatever theme was current when the user picked auto."""
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-theme button:has-text('Dark')")
        page.click("#prefs-theme button:has-text('Auto')")
        assert page.evaluate("document.documentElement.getAttribute('data-theme')") is None
        assert page.evaluate("localStorage.getItem('sy_theme')") is None

    def test_the_chosen_theme_is_marked_pressed(self, server, page):
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-theme button:has-text('Light')")
        pressed = page.evaluate(
            "Array.from(document.querySelectorAll('#prefs-theme button'))"
            ".filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.textContent)"
        )
        assert pressed == ["Light"]

    def test_switching_language_translates_the_page(self, server, page):
        page.add_init_script("localStorage.setItem('sy_lang', 'en');")
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-lang button:has-text('UK')")
        assert page.evaluate("localStorage.getItem('sy_lang')") == "uk"
        assert page.evaluate("document.documentElement.lang") == "uk"

    def test_the_menu_relabels_itself_on_a_language_switch(self, server, page):
        """The option labels are painted from code, not written in the markup:
        each has to carry its key, or it sticks in the old language."""
        page.add_init_script("localStorage.setItem('sy_lang', 'en');")
        goto_spa(page, server)
        page.click("#prefs-btn")
        assert "Theme" in page.locator("#prefs-menu").inner_text()
        page.click("#prefs-lang button:has-text('UK')")
        assert "Авто" in page.locator("#prefs-theme").inner_text()

    def test_expert_switch_reflects_the_stored_value_on_load(self, server, page):
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        goto_spa(page, server)
        page.click("#prefs-btn")
        assert page.locator("#prefs-expert").is_checked() is True

    def test_expert_switch_reads_a_stored_zero_as_off(self, server, page):
        """Expert mode shipped as `=== '1'`, so users who turned it off carry a
        literal "0" — treating that as truthy would switch it on for them."""
        page.add_init_script("localStorage.setItem('sy_expert_mode', '0');")
        goto_spa(page, server)
        page.click("#prefs-btn")
        assert page.locator("#prefs-expert").is_checked() is False

    def test_toggling_the_expert_switch_stores_and_applies_it(self, server, page):
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-expert")
        assert page.evaluate("localStorage.getItem('sy_expert_mode')") == "1"
        assert page.evaluate("expertMode") is True

    def test_the_gear_is_reachable_from_the_keyboard(self, server, page):
        goto_spa(page, server)
        page.evaluate("document.getElementById('prefs-btn').focus()")
        page.keyboard.press("Enter")
        assert page.locator("#prefs-menu").is_visible() is True

    def test_the_menu_stays_open_while_choosing(self, server, page):
        """Regression: the rows used to be rebuilt on every change, which
        detached the clicked button before the event reached the document —
        the outside-click handler then saw no .prefs ancestor and closed the
        menu on every single choice."""
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-theme button:has-text('Dark')")
        assert page.locator("#prefs-menu").is_visible() is True

    def test_the_menu_is_not_dressed_by_whatever_it_sits_in(self, server, page):
        """The gear lives inside #freshness-bar, which is monospaced with wide
        letter-spacing for dates and branch names. A settings panel full of
        sentence labels must not inherit that — the component sets its own type,
        which is also what makes the styleguide's rendering honest."""
        goto_spa(page, server)
        page.click("#prefs-btn")
        font = page.evaluate("getComputedStyle(document.querySelector('.prefs-row__label')).fontFamily")
        assert "mono" not in font.lower(), f"menu inherited the freshness bar's mono type: {font!r}"
        spacing = page.evaluate("getComputedStyle(document.querySelector('.prefs-row__label')).letterSpacing")
        assert spacing == "normal", f"menu inherited tracking meant for codes: {spacing!r}"

    def test_space_chooses_an_option_instead_of_playing_the_video(self, server, page):
        """In the preview view a bare Space toggles playback. The menu's options
        are buttons, which the shortcut handler did not exempt — so Space on
        "Dark" preventDefault()ed the button's own click and played the video
        instead. The menu is the only way to these settings, so a keyboard user
        had no way in at all."""
        _goto_preview_video(page, server)
        page.click("#prefs-btn")
        page.focus("#prefs-theme button:has-text('Dark')")
        page.keyboard.press(" ")
        assert page.evaluate("localStorage.getItem('sy_theme')") == "dark"

    def test_expert_mode_says_so_next_to_the_gear(self, server, page):
        """Expert mode changes what the index shows — extra badges, pipeline
        links. Left unsaid, someone who switched it on last session has no cue
        why their screen looks different, and the gear looks identical either
        way."""
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        page.add_init_script("localStorage.setItem('sy_lang', 'uk');")
        goto_spa(page, server)
        flag = page.locator("#expert-flag")
        assert flag.is_visible() is True
        assert flag.inner_text().strip() == "Експертний режим"

    def test_nothing_is_said_when_expert_mode_is_off(self, server, page):
        goto_spa(page, server)
        assert page.locator("#expert-flag").is_visible() is False

    def test_the_flag_appears_the_moment_the_switch_is_thrown(self, server, page):
        goto_spa(page, server)
        page.click("#prefs-btn")
        page.click("#prefs-expert")
        assert page.locator("#expert-flag").is_visible() is True
        page.click("#prefs-expert")
        assert page.locator("#expert-flag").is_visible() is False

    def test_the_flag_follows_a_language_switch(self, server, page):
        """Asserting the English text alone proved nothing: "Expert mode" is the
        static fallback in the markup, so that assertion held even with the
        data-i18n attribute deleted and translatePage() never reaching the flag.
        Watching it cross from one language to the other is what needs the
        translation to actually run."""
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        page.add_init_script("localStorage.setItem('sy_lang', 'uk');")
        goto_spa(page, server)
        flag = page.locator("#expert-flag")
        assert flag.inner_text().strip() == "Експертний режим"
        page.click("#prefs-btn")
        page.click("#prefs-lang button:has-text('EN')")
        assert flag.inner_text().strip() == "Expert mode"

    def test_the_switch_and_the_flag_never_contradict_each_other(self, server, page):
        """Two painters, one state: the flag was painted from the `expertMode`
        variable while the menu painted the switch from storage, and nothing
        reconciled them. A change made in another tab left one saying on and the
        other off, in the same panel, at the same moment."""
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        goto_spa(page, server)
        # Another tab turns expert off. This tab is told nothing.
        page.evaluate("localStorage.removeItem('sy_expert_mode')")
        page.click("#prefs-btn")
        checked = page.evaluate("document.getElementById('prefs-expert').checked")
        flagged = page.locator("#expert-flag").is_visible()
        assert checked == flagged, f"switch says {checked}, flag says {flagged}"

    def test_the_switch_does_what_it_shows(self, server, page):
        """Whatever it is showing, throwing it must move expert mode to the other
        state. Painted from storage but toggled through a stale variable, an
        unchecked box turned expert OFF — the opposite of what checking it
        promises — and then snapped straight back to unchecked."""
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        goto_spa(page, server)
        page.evaluate("localStorage.removeItem('sy_expert_mode')")
        page.click("#prefs-btn")
        was_checked = page.evaluate("document.getElementById('prefs-expert').checked")
        page.click("#prefs-expert")
        now_on = page.evaluate("localStorage.getItem('sy_expert_mode') === '1'")
        assert now_on is not was_checked, "the switch moved expert mode the way it was already set"

    def test_the_flag_is_not_dressed_by_whatever_it_sits_in(self, server, page):
        """The same trap the menu itself fell into: the flag sits in
        #freshness-bar, which sets the mono family and the tracking meant for
        codes and dates. The styleguide renders the component outside that bar,
        so left inheriting, the catalog and the app disagree about what
        .expert-flag looks like."""
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        goto_spa(page, server)
        font = page.evaluate("getComputedStyle(document.getElementById('expert-flag')).fontFamily")
        assert "mono" not in font.lower(), f"flag inherited the freshness bar's mono type: {font!r}"
        spacing = page.evaluate("getComputedStyle(document.getElementById('expert-flag')).letterSpacing")
        assert spacing == "normal", f"flag inherited tracking meant for codes: {spacing!r}"

    def test_escape_elsewhere_does_not_yank_focus_to_the_gear(self, server, page):
        """The menu closes on an outside click but not on focus leaving it, so it
        can still be open while the user works elsewhere. Escape then belongs to
        whatever they are doing — leaving fullscreen, cancelling a dialog — and
        must not drag the caret across the page to the gear."""
        goto_spa(page, server)
        page.click("#prefs-btn")
        # The toolbar is hidden until the talks load, and page.focus does not wait
        # for that: on a hidden input it does nothing.
        page.wait_for_selector("#search-input")
        # A click focuses the gear everywhere but in WebKit on macOS, so a focus
        # call that did nothing would leave the gear compared with itself.
        page.focus("#search-input")
        assert page.evaluate("document.activeElement.id") == "search-input"
        assert page.locator("#prefs-menu").is_visible(), "the menu must still be open for Escape to close"
        page.keyboard.press("Escape")
        assert page.locator("#prefs-menu").is_hidden()
        assert page.evaluate("document.activeElement.id") == "search-input"

    def test_the_flag_sits_before_the_gear(self, server, page):
        page.add_init_script("localStorage.setItem('sy_expert_mode', '1');")
        goto_spa(page, server)
        order = page.evaluate(
            "document.getElementById('expert-flag').compareDocumentPosition(document.getElementById('prefs-btn'))"
        )
        # Node.DOCUMENT_POSITION_FOLLOWING — the gear comes after the flag.
        assert order & 4, "the flag must read as a label for the control it sits beside"


@pytest.mark.e2e
class TestTypoHints:
    """Words neither a Ukrainian dictionary nor this project's own vocabulary
    knows get a wavy underline while the translator types.

    The whole chain is real: the shipped dictionary, the worker, the message
    round trip and the painting. Only the wordlist is a small one of their own:
    the real one grows with every talk, in pull requests that carry it alone and
    run no browser test.
    """

    REVIEW_UK = "#/review/2001-01-01_Test-Talk"

    def _requests_for_the_dictionary(self, page):
        """What the page fetches of it from here on, filled as it goes."""
        asked = []

        def note(route):
            asked.append(route.request.url)
            route.fallback()

        page.route("**/dict/**", note)
        return asked

    @pytest.fixture(autouse=True)
    def own_words(self, page):
        page.route("**/dict/words_uk.txt", lambda r: r.fulfill(status=200, content_type="text/plain", body="ґрантхі\n"))

    def _open_editor_with_hints_on(self, page, server, lang=None):
        if lang:
            page.add_init_script(f"localStorage.setItem('sy_lang', '{lang}');")
        goto_spa(page, server, self.REVIEW_UK)
        page.wait_for_selector(".cell.uk .cell-text", timeout=10000)

    def _hover_the_mixed_word(self, page):
        """Put the pointer in the middle of whatever sy-typo-script covers."""
        box = page.evaluate(
            """() => {
              const marks = CSS.highlights.get('sy-typo-script');
              if (!marks) return null;
              const r = [...marks][0].getBoundingClientRect();
              return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            }"""
        )
        assert box, "nothing is marked as mixed-script"
        page.mouse.move(box["x"], box["y"])

    def _type_into_first_cell(self, page, text, wait_for_paint=True):
        """Replace the first cell's text and wait for the hints to catch up.

        `wait_for_paint=False` is for the one case where no paint is coming
        because the preference is off and nothing is scanning.
        """
        edit = """(text) => {
          var el = document.querySelector('.cell.uk .cell-text');
          el.focus();
          el.innerText = text;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }"""
        if wait_for_paint:
            self._edit_then_wait_for_repaint(page, edit, text)
        else:
            page.evaluate(edit, text)

    def _edit_then_wait_for_repaint(self, page, edit, arg=None):
        """Run `edit` in the page, then wait for the paint of a scan sent after it.

        The wait belongs with the edit, not with whatever reads the result: a
        scan is debounced, so right after the edit `typoPaintedSeq === typoSeq`
        still holds for the paint that came BEFORE it. `typoSeq` is read in the
        same task as the edit, because a reply whose sequence number is not later
        than that one may have been measured before the edit; only a later one
        cannot have been. A separate read would let a paint landing between it
        and the edit pass for the edit's own.
        """
        sent = page.evaluate(f"(arg) => {{ ({edit})(arg); return typoSeq; }}", arg)
        page.wait_for_function(
            "(sent) => typoPaintedSeq > sent && typoPaintedSeq === typoSeq",
            arg=sent,
            timeout=15000,
        )

    def _painted_words(self, page):
        """What the highlight registry covers. A read, nothing more — whatever
        caused the paint is what waited for it."""
        return page.evaluate("() => [...CSS.highlights.get('sy-typo')].map(r => r.toString())")

    def test_underlines_a_word_no_source_knows(self, server, page):
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")

        assert self._painted_words(page) == ["відрації"]

    def test_leaves_the_project_vocabulary_alone(self, server, page):
        """`ґрантхі` is in no Ukrainian dictionary — the project's own wordlist
        is the whole reason the hints are usable on this material."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші ґрантхі слабшають")

        assert self._painted_words(page) == []

    def test_paints_without_touching_the_text(self, server, page):
        """The whole point of the Highlight API: the cell the edit store reads
        must be byte-identical to what the user typed, with no wrapper element
        inserted around the underlined word."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")

        assert page.evaluate("document.querySelector('.cell.uk .cell-text').innerText") == "ваші відрації слабшають"
        assert page.evaluate("document.querySelectorAll('.cell.uk .cell-text *').length") == 0

    def test_keeps_the_caret_where_the_user_left_it(self, server, page):
        """A repaint must not move the caret: this runs on every keystroke, and
        a caret that jumps makes the editor unusable."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")
        page.evaluate(
            """() => {
              var el = document.querySelector('.cell.uk .cell-text');
              var r = document.createRange();
              r.setStart(el.firstChild, 7);
              r.collapse(true);
              var s = getSelection(); s.removeAllRanges(); s.addRange(r);
            }"""
        )
        before = page.evaluate("getSelection().getRangeAt(0).startOffset")
        page.evaluate("scheduleTypoScan()")
        page.wait_for_timeout(600)

        assert page.evaluate("getSelection().getRangeAt(0).startOffset") == before

    def test_the_hints_go_when_the_preference_does(self, server, page):
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")
        assert self._painted_words(page) == ["відрації"]

        page.evaluate("SPA.toggleTypoHints()")

        assert page.evaluate("CSS.highlights.has('sy-typo')") is False
        assert page.evaluate("localStorage.getItem('sy_typo_hints')") == "0"

        page.evaluate("SPA.toggleTypoHints()")
        page.wait_for_function("() => CSS.highlights.has('sy-typo')", timeout=15000)
        assert self._painted_words(page) == ["відрації"]

    def test_switched_off_right_after_a_key_they_leave_no_worker_behind(self, server, page):
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")
        assert len(page.workers) == 1

        self._type_into_first_cell(page, "ваші вібрації слабшають", wait_for_paint=False)
        page.evaluate("SPA.toggleTypoHints()")
        page.wait_for_timeout(600)

        assert page.workers == []

    def test_switched_off_in_another_tab_they_go_here_too(self, server, page):
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")
        page.click("#prefs-btn")
        other = page.context.new_page()
        goto_spa(other, server, "#/")

        other.evaluate("SPA.toggleTypoHints()")
        page.wait_for_function("() => !CSS.highlights.has('sy-typo')", timeout=5000)
        assert not page.locator("#prefs-typo").is_checked()

        other.evaluate("SPA.toggleTypoHints()")
        page.wait_for_function("() => CSS.highlights.has('sy-typo')", timeout=15000)
        assert page.locator("#prefs-typo").is_checked()

    def test_they_can_be_switched_off_where_nothing_more_can_be_stored(self, server, page):
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")
        page.evaluate(
            "() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; }"
        )

        page.click("#prefs-btn")
        page.click("#prefs-menu label:has(#prefs-typo)")
        assert page.evaluate("CSS.highlights.has('sy-typo')") is False
        assert not page.locator("#prefs-typo").is_checked()

        page.keyboard.press("Escape")
        page.click("#prefs-btn")
        assert not page.locator("#prefs-typo").is_checked()

    def test_switched_off_the_hints_paint_nothing_and_fetch_nothing(self, server, page):
        asked = self._requests_for_the_dictionary(page)
        page.add_init_script("localStorage.setItem('sy_typo_hints', '0');")
        goto_spa(page, server, self.REVIEW_UK)
        page.wait_for_selector(".cell.uk .cell-text", timeout=10000)
        self._type_into_first_cell(page, "ваші відрації слабшають", wait_for_paint=False)
        page.wait_for_timeout(600)

        assert page.evaluate("CSS.highlights.has('sy-typo')") is False
        assert asked == []

    def test_a_viewer_fetches_no_dictionary_until_a_line_is_opened_for_editing(self, server, page):
        """The hints are on for everyone, and most people never edit: the
        megabyte and a half is for the first text there is to judge."""
        asked = self._requests_for_the_dictionary(page)
        goto_spa(page, server, "#/")
        page.wait_for_selector(".talk-item", timeout=10000)
        page.wait_for_timeout(600)
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        _seek_with_srt(page, 2)
        page.wait_for_timeout(600)
        assert asked == []

        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.click("#btn-mark")
        page.wait_for_selector(".edit-item .edited")
        page.wait_for_function("() => typoPaintedSeq > 0", timeout=15000)
        self._edit_then_wait_for_repaint(
            page,
            """() => {
              const el = document.querySelector('.edit-item .edited');
              el.textContent = 'ваші відрації слабшають';
              el.dispatchEvent(new Event('input', { bubbles: true }));
            }""",
        )

        assert self._painted_words(page) == ["відрації"]
        assert sorted(urlparse(url).path for url in asked) == ["/dict/uk_UA.dawg", "/dict/words_uk.txt"]

    @pytest.mark.parametrize("lang", ["en", "hi"])
    def test_a_column_in_another_language_is_not_judged(self, server, page, lang):
        """The review's right column can be English or Hindi. The dictionary is
        Ukrainian: nothing there is its business, so it is not fetched either."""
        asked = self._requests_for_the_dictionary(page)
        goto_spa(page, server, f"{self.REVIEW_UK}?left=uk&right={lang}")
        page.wait_for_selector(".cell.uk .cell-text", timeout=10000)
        self._type_into_first_cell(page, "ваші відрації слабшають", wait_for_paint=False)
        page.wait_for_timeout(600)

        assert asked == []
        assert page.evaluate("(CSS.highlights.get('sy-typo') || new Set()).size") == 0

    def test_nor_is_a_line_of_the_preview_in_another_language(self, server, page):
        asked = self._requests_for_the_dictionary(page)
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        page.evaluate("previewState.srtLang = 'en'")
        _seek_with_srt(page, 2)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.click("#btn-mark")
        page.wait_for_selector(".edit-item .edited")
        page.wait_for_timeout(600)

        assert asked == []

    def test_a_browser_that_cannot_paint_the_hints_shows_them_off(self, server, page):
        page.add_init_script("window.Highlight = undefined;")
        self._open_editor_with_hints_on(page, server)
        page.click("#prefs-btn")

        switch = page.locator("#prefs-typo")
        assert switch.is_disabled()
        assert not switch.is_checked()

    def test_a_mixed_script_word_is_marked_apart_from_an_unknown_one(self, server, page):
        """The two hints mean different things. An unknown word is a suggestion
        to look again; a word carrying a Latin letter is a defect the checker is
        certain of and can explain. Painted alike, the certain one reads as
        another guess."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації Mати слабшають")

        marks = page.evaluate(
            """() => ({
              unknown: [...(CSS.highlights.get('sy-typo') || [])].map(r => r.toString()),
              script: [...(CSS.highlights.get('sy-typo-script') || [])].map(r => r.toString()),
            })"""
        )

        assert marks["unknown"] == ["відрації"]
        assert marks["script"] == ["Mати"]

    def test_the_offending_letter_itself_is_marked(self, server, page):
        """Naming the letter in words cannot work here: «T» and «Т» are the same
        shape, so a tip reading "Latin «T» where «Т» belongs" shows the reader
        two glyphs they cannot tell apart. The mark has to be ON the letter, in
        the word, where the eye can go straight to it."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші Toм слабшають")

        letters = page.evaluate("() => [...(CSS.highlights.get('sy-typo-letter') || [])].map(r => r.toString())")

        assert letters == ["T", "o"], "the Latin letters of `Toм` are not marked"

    def test_a_word_the_checker_merely_does_not_know_has_no_letter_marked(self, server, page):
        """There is no offending letter to point at — the checker knows only
        that neither source has the word."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")

        letters = page.evaluate("() => [...(CSS.highlights.get('sy-typo-letter') || [])].map(r => r.toString())")

        assert letters == []

    def test_hovering_a_mixed_script_word_names_the_letter(self, server, page):
        """The whole difficulty of this typo is that there is nothing to see: the
        word reads as correct. An underline alone sends the writer to stare at
        it; the hint has to say which letter, and what belonged there."""
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")

        self._hover_the_mixed_word(page)

        tip = page.locator("#typo-tip")
        tip.wait_for(state="visible", timeout=5000)
        assert tip.inner_text().strip() == "Різні розкладки в одному слові: латинська «M» замість «М»"

    def test_a_latin_letter_standing_as_a_word_is_marked_and_named(self, server, page):
        """`ваші, a слабшають` with a Latin a. The word is one letter long, so it
        is no mix of two layouts and the tip must not call it one."""
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші, a слабшають")

        marks = page.evaluate(
            """() => ({
              script: [...(CSS.highlights.get('sy-typo-script') || [])].map(r => r.toString()),
              letters: [...(CSS.highlights.get('sy-typo-letter') || [])].map(r => r.toString()),
            })"""
        )
        self._hover_the_mixed_word(page)
        tip = page.locator("#typo-tip")
        tip.wait_for(state="visible", timeout=5000)

        assert marks == {"script": ["a"], "letters": ["a"]}
        assert tip.inner_text().strip() == "Латинська «a» замість українського слова «а»"

    def test_the_tip_goes_when_the_pointer_leaves(self, server, page):
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        page.mouse.move(2, 2)

        assert page.locator("#typo-tip").is_visible() is False

    def test_the_tip_goes_when_the_last_flagged_word_is_fixed(self, server, page):
        """Fixing the word the tip is about, with the pointer still on it.

        The hands are on the keyboard, so no mousemove follows the keystroke —
        and once the last flag is gone there is no mark left for a later
        mousemove to land on either. The tip has to be settled by the repaint,
        or it outlives the mistake it describes and cannot be dismissed at all.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        self._type_into_first_cell(page, "ваші слабшають")

        assert page.locator("#typo-tip").is_visible() is False

    def test_the_tip_goes_when_its_word_is_fixed_and_others_remain(self, server, page):
        """The same keystroke, with another mixed word still on screen.

        Marks remain, so nothing stops a mousemove here — but the pointer does
        not move, and the Range the tip was placed from is replaced by the
        repaint. Left alone, the tip keeps describing a letter that is no longer
        under it.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати Toм")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        self._type_into_first_cell(page, "ваші слабшають Toм")

        assert page.locator("#typo-tip").is_visible() is False

    def test_the_tip_stays_when_a_different_word_is_fixed(self, server, page):
        """The pointer rests on `Mати` while the OTHER mixed word is corrected.

        The repaint replaces every Range, including the one the tip was placed
        from — so it has to be re-placed, not blanked. Hiding on every repaint
        would satisfy the tests about a tip going away and quietly take the tip
        away from a mistake that is still there, still under the pointer.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати Toм")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        self._type_into_first_cell(page, "ваші Mати слабшають")

        tip = page.locator("#typo-tip")
        assert tip.is_visible() is True, "the tip was blanked while its word was still under the pointer"
        assert "«M»" in tip.inner_text()

    def test_the_tip_redescribes_the_letter_now_under_the_pointer(self, server, page):
        """Same spot, different mistake: `Mати` becomes `Tати` without the
        pointer moving. A tip that only survives is not enough — it has to be
        about the word that is there now."""
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)
        assert "«M»" in page.locator("#typo-tip").inner_text()

        self._type_into_first_cell(page, "ваші Tати слабшають")

        tip = page.locator("#typo-tip")
        assert tip.is_visible() is True
        assert "«T»" in tip.inner_text(), tip.inner_text()

    def test_the_tip_goes_when_the_preference_does(self, server, page):
        """Switching the hints off with a tip open. The underlines go by
        themselves — the tip is a separate element and needs saying."""
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        page.evaluate("() => SPA.toggleTypoHints()")

        assert page.locator("#typo-tip").is_visible() is False

    def test_the_tip_goes_when_the_pointer_leaves_the_window(self, server, page):
        """Leaving the window fires mouseout, never mousemove.

        Nothing else reports it, so a tip left standing here has no event coming
        that could take it down — and the pointer it was placed from is no
        longer anywhere on the page.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        # relatedTarget null is how the browser says "gone from the window".
        page.evaluate(
            """() => document.querySelector('.cell.uk .cell-text').dispatchEvent(
                 new MouseEvent('mouseout', { bubbles: true, relatedTarget: null })
               )"""
        )

        assert page.locator("#typo-tip").is_visible() is False

    def test_a_pointer_crossing_the_page_never_touches_the_tip(self, server, page):
        """The guards are the cheap path, and cheap has to mean untouched.

        Writing `hidden = true` onto an already-hidden element is an attribute
        write like any other: the browser recalculates style for it. On a
        mousemove — which fires for every pixel across the whole page, whether
        or not anything is marked — that is a cost paid for nothing.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")

        writes = page.evaluate(
            """() => {
              const tip = document.getElementById('typo-tip');
              let n = 0;
              const obs = new MutationObserver(records => { n += records.length; });
              obs.observe(tip, { attributes: true });
              const outside = document.body;
              for (let i = 0; i < 50; i++) {
                outside.dispatchEvent(new MouseEvent('mousemove', {
                  bubbles: true, clientX: 10 + i, clientY: 10,
                }));
              }
              return new Promise(done => setTimeout(() => {
                obs.disconnect();
                done(n);
              }, 50));
            }"""
        )

        assert writes == 0, f"{writes} attribute writes onto a tip that was already hidden"

    def test_the_tip_goes_when_the_cells_it_pointed_into_are_gone(self, server, page):
        """A talk loading replaces the grid with a skeleton: no cells to judge.

        The scan gives up on an empty screen, which is right — but giving up
        left the marks and the tip describing text that is no longer there.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        page.evaluate("() => document.getElementById('review-grid').replaceChildren()")

        page.wait_for_function("() => !CSS.highlights.has('sy-typo')", timeout=5000)
        assert page.locator("#typo-tip").is_visible() is False

    def test_the_tip_survives_the_text_being_wrapped(self, server, page):
        """Cmd+B is not blocked, and it leaves the cell's text inside a <b>.

        The pointer is then over that wrapper rather than over the cell itself,
        and a hint that asks only what the event's target is loses the word for
        good — the underline stays, and no tip ever explains it again.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")

        self._edit_then_wait_for_repaint(
            page,
            """() => {
              const el = document.querySelector('.cell.uk .cell-text');
              const b = document.createElement('b');
              b.textContent = el.textContent;
              el.replaceChildren(b);
            }""",
        )
        self._hover_the_mixed_word(page)

        tip = page.locator("#typo-tip")
        tip.wait_for(state="visible", timeout=5000)
        assert "«M»" in tip.inner_text()

    def test_the_tip_goes_when_the_view_does(self, server, page):
        """Leaving the review for the index hides the grid without emptying it.

        Nothing mutates, so no scan runs and every mark stays valid — while the
        cells they describe are off screen and the tip floats over the index.
        """
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші Mати слабшають")
        self._hover_the_mixed_word(page)
        page.locator("#typo-tip").wait_for(state="visible", timeout=5000)

        page.evaluate("() => { location.hash = '#/'; }")

        page.locator("#typo-tip").wait_for(state="hidden", timeout=5000)

    def test_an_unknown_word_gets_no_tip_because_there_is_nothing_to_say(self, server, page):
        """`відрації` is flagged because neither source has it — which is all the
        checker knows. A tip there could only repeat the underline."""
        self._open_editor_with_hints_on(page, server, lang="uk")
        self._type_into_first_cell(page, "ваші відрації слабшають")

        box = page.evaluate(
            """() => {
              const r = [...CSS.highlights.get('sy-typo')][0].getBoundingClientRect();
              return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            }"""
        )
        page.mouse.move(box["x"], box["y"])
        page.wait_for_timeout(300)

        assert page.locator("#typo-tip").is_visible() is False

    def test_the_tip_speaks_the_chosen_language(self, server, page):
        self._open_editor_with_hints_on(page, server, lang="en")
        self._type_into_first_cell(page, "ваші Mати слабшають")

        self._hover_the_mixed_word(page)

        tip = page.locator("#typo-tip")
        tip.wait_for(state="visible", timeout=5000)
        assert tip.inner_text().strip() == "Two keyboard layouts in one word: Latin «M» where «М» belongs"

    def test_refuses_a_reply_measured_before_the_last_keystroke(self, server, page):
        """`seq` advances when a request is SENT, so an edit made between the
        send and the reply left the two counters equal and the stale offsets
        were painted onto the new text — underlining the wrong letters until the
        next scan landed. Offsets only describe the string they were measured
        on, so that string is what has to still be on screen."""
        self._open_editor_with_hints_on(page, server)
        self._type_into_first_cell(page, "ваші відрації слабшають")
        assert self._painted_words(page) == ["відрації"]

        # The user types on, then the reply for the previous text arrives. Read
        # back in the same evaluate, before the rescan this edit schedules.
        # Offsets 5-13 covered `відрації` in the old text; in the new one they
        # cover `ваші від`.
        result = page.evaluate(
            """() => {
              const el = document.querySelector('.cell.uk .cell-text');
              const before = typoPaintedSeq;
              el.innerText = 'ЗЗЗЗ ваші відрації слабшають';
              typoWorker.onmessage({ data: { seq: typoSeq, spans: [[{ start: 5, end: 13 }]] } });
              return {
                seq_before: before,
                seq_after: typoPaintedSeq,
                painted: [...CSS.highlights.get('sy-typo')].map(r => r.toString()),
              };
            }"""
        )

        # Replacing the text detaches the ranges already painted, so what
        # survives reads as empty. What must never appear is the slice those
        # stale offsets describe in the NEW text.
        assert "ваші від" not in result["painted"], f"stale offsets landed on the new text: {result}"

    @pytest.mark.parametrize("name", ["dict/uk_UA.dawg", "dict/words_uk.txt", "js/typo_worker.js"])
    def test_a_dictionary_that_never_loads_turns_the_switch_off_but_not_the_preference(self, server, page, name):
        """The switch says what is true: nothing is judging, and a click on it
        is a click to try again. The preference is another matter: stored as
        off, one failed request would end the hints for good."""
        held = []

        def hold(route):
            held.append(route)

        page.route(f"**/{name}*", hold)
        with page.expect_request(f"**/{name}*"):
            self._open_editor_with_hints_on(page, server)
        page.click("#prefs-btn")
        assert page.locator("#prefs-typo").is_checked()

        held.pop().fulfill(status=503, body="Service unavailable")
        page.wait_for_function("() => typoFailed", timeout=15000)
        assert not page.locator("#prefs-typo").is_checked()
        assert page.evaluate("localStorage.getItem('sy_typo_hints')") is None

        page.unroute(f"**/{name}*", hold)
        page.click("#prefs-menu label:has(#prefs-typo)")
        assert page.locator("#prefs-typo").is_checked()
        self._type_into_first_cell(page, "ваші відрації слабшають")
        assert self._painted_words(page) == ["відрації"]
        assert page.evaluate("localStorage.getItem('sy_typo_hints')") is None

    def test_a_dictionary_that_failed_is_asked_for_again_on_the_next_screen(self, server, page):
        page.route("**/dict/uk_UA.dawg*", lambda r: r.fulfill(status=503, body="Service unavailable"), times=1)
        self._open_editor_with_hints_on(page, server)
        page.wait_for_function("() => typoFailed", timeout=15000)
        page.click("#prefs-btn")
        assert not page.locator("#prefs-typo").is_checked()

        # The list holds no text to judge, though the review stays in the page.
        asked = self._requests_for_the_dictionary(page)
        page.evaluate("location.hash = '#/'")
        page.wait_for_selector(".talk-item", timeout=10000)
        assert page.locator("#prefs-typo").is_checked()
        page.wait_for_timeout(600)
        assert asked == []

        page.evaluate("(hash) => { location.hash = hash; }", self.REVIEW_UK)
        page.wait_for_selector(".cell.uk .cell-text", timeout=10000)
        self._type_into_first_cell(page, "ваші відрації слабшають")

        assert self._painted_words(page) == ["відрації"]

    def test_a_line_captured_in_fullscreen_is_judged(self, server, page):
        # Its list is hidden there, and nothing is drawn anew on the way out.
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)
        _seek_with_srt(page, 2)
        page.click('.preview-mode-toggle [data-mode="edit"]')
        page.keyboard.press("f")
        page.wait_for_selector("#view-preview.fs-mode")
        page.keyboard.press("m")
        page.wait_for_selector(".edit-item .edited", state="attached")
        page.wait_for_timeout(600)
        page.keyboard.press("f")
        page.wait_for_selector(".edit-item .edited")

        page.wait_for_function("() => typoPaintedSeq > 0", timeout=15000)

    def test_a_worker_already_stopped_cannot_stop_the_next_one(self, server, page):
        """Its script may be refused after it was stopped, and the event still comes."""
        self._open_editor_with_hints_on(page, server)
        page.wait_for_function("() => typoWorker")
        page.evaluate("""() => {
          const stopped = typoWorker;
          SPA.toggleTypoHints();
          SPA.toggleTypoHints();
          stopped.dispatchEvent(new ErrorEvent('error', { message: 'its script did not arrive' }));
        }""")

        assert page.evaluate("typoHintsOn()")


class TestFooterBuildStamp:
    """The footer names the deploy a person can look up: its date and the short
    commit it was built from, linked to that commit on GitHub."""

    COMMIT = "0a5ef9ae9a2a8f5f33c694ae1a5dabd7ac656ade"

    def _open_preview(self, server, page):
        page.set_viewport_size({"width": 1280, "height": 800})
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="visible", timeout=10000)

    def test_shows_date_and_short_commit_linked_to_github(self, server, page):
        self._open_preview(server, page)
        page.evaluate(
            "c => { APP_DEPLOY_COMMIT = c; APP_DEPLOY_DATE = '2026-11-08'; updateFooter(); }",
            self.COMMIT,
        )
        stamp = page.evaluate("""() => {
            const el = document.getElementById('footer-version');
            const a = el.querySelector('a');
            return {text: el.textContent, href: a && a.getAttribute('href'), title: a && a.title};
        }""")
        assert stamp["text"] == "2026-11-08 \u00b7 0a5ef9a"
        assert stamp["href"] == "https://github.com/sy-tools/sy-subtitles/commit/" + self.COMMIT
        assert stamp["title"] == self.COMMIT

    def test_local_build_without_a_deploy_stamp_says_dev(self, server, page):
        self._open_preview(server, page)
        page.evaluate("() => updateFooter()")
        assert page.locator("#footer-version").text_content() == "dev"

    @pytest.mark.mobile
    def test_long_footer_text_never_widens_the_page(self, server, page):
        self._open_preview(server, page)
        page.evaluate("() => { document.getElementById('footer-version').textContent = 'x'.repeat(500); }")
        sw, cw = page.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        assert sw <= cw, f"document is {sw}px wide in a {cw}px window"


class TestUpdatedLabelIsTheCommitDate:
    """GitHub's Last-Modified on the Trees API does not follow the tree: it
    stayed on one date across every commit after it."""

    COMMIT = "3" * 40
    COMMITS_API = f"**/api.github.com/**/git/commits/{COMMIT}"
    LABEL = "document.getElementById('last-updated').textContent"

    def _tree(self, page):
        # Where a route cannot answer 304, the full answer stands in for it.
        page.route(
            "**/api.github.com/**/git/trees/**",
            lambda route: route.fulfill(
                status=304 if route.request.headers.get("if-none-match") and ROUTE_FULFILS_REDIRECTS else 200,
                content_type="application/json",
                headers={
                    "ETag": '"commit-date"',
                    "Last-Modified": "Thu, 12 Nov 2026 16:39:27 GMT",
                    "Access-Control-Expose-Headers": "ETag",
                },
                body=json.dumps({**MOCK_TREE, "sha": self.COMMIT}),
            ),
        )

    def _commit(self, route):
        committed = datetime.datetime.now(datetime.UTC) - datetime.timedelta(minutes=5, seconds=10)
        route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"sha": self.COMMIT, "committer": {"date": committed.strftime("%Y-%m-%dT%H:%M:%SZ")}}),
        )

    def test_label_counts_from_the_head_commit_not_last_modified(self, server, page):
        self._tree(page)
        page.route(self.COMMITS_API, self._commit)
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.wait_for_function("() => /\\d/.test(document.getElementById('last-updated').textContent)", timeout=5000)
        assert page.locator("#last-updated").text_content() == "Updated: 5 min ago"

    def test_the_list_is_there_before_its_label(self, server, page):
        held = []
        self._tree(page)
        page.route(self.COMMITS_API, lambda route: held.append(route))
        goto_spa(page, server)
        page.wait_for_selector(".talk-item")
        assert page.evaluate(self.LABEL) == ""
        self._commit(held[0])
        page.wait_for_function(f"() => {self.LABEL} === 'Updated: 5 min ago'")
        # The next visit is answered 304, which says nothing of the date.
        assert page.evaluate("!!JSON.parse(localStorage.getItem('sy_tree_cache__main')).commitDate") is True

    def test_a_date_missed_the_last_time_is_asked_for_again(self, server, page):
        self._tree(page)
        page.route(self.COMMITS_API, lambda route: route.abort())
        goto_spa(page, server)
        page.wait_for_selector(".talk-item")
        page.route(self.COMMITS_API, self._commit)
        page.evaluate("SPA.refreshManifest()")
        page.wait_for_function(f"() => {self.LABEL} === 'Updated: 5 min ago'")

    def test_the_label_leaves_a_refresh_its_answer(self, server, page):
        held = []
        self._tree(page)
        page.route(self.COMMITS_API, self._commit)
        goto_spa(page, server)
        page.wait_for_function(f"() => {self.LABEL} === 'Updated: 5 min ago'")
        page.evaluate("localStorage.removeItem('sy_tree_cache__main')")
        page.route(self.COMMITS_API, lambda route: held.append(route))
        page.evaluate("() => { SPA.refreshManifest(); }")
        page.wait_for_function(f"() => {self.LABEL}.startsWith('✓')")
        self._commit(held[0])
        page.wait_for_function("() => manifest.commitDate")
        assert page.evaluate(self.LABEL).startswith("✓")


class TestShellUpdateDetection:
    """Refresh (↻) compares the page's stamped shell with the deploy the site
    serves now (version.json) and reloads toward a newer one."""

    OLD = {"shell": "aaaaaaaaaaaa", "at": 100}
    NEW = {"shell": "bbbbbbbbbbbb", "at": 200}

    def _serve_deployed(self, page, deployed):
        page.route(
            "**/version.json*",
            lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(deployed)),
        )

    def _boot_running(self, server, page, running):
        goto_spa(page, server)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.evaluate("r => { APP_SHELL_VERSION = r.shell; APP_DEPLOY_AT = String(r.at); }", running)

    def _refresh_reloads(self, page):
        with page.expect_navigation(wait_until="load", timeout=10000):
            page.evaluate("() => { SPA.refreshManifest(); }")

    def _refresh_without_reload(self, page):
        page.evaluate("() => { window.__sameDocument = true; }")
        page.evaluate("() => SPA.refreshManifest()")
        page.wait_for_function("() => /^✓/.test(document.getElementById('last-updated').textContent)", timeout=5000)
        page.wait_for_timeout(300)
        assert page.evaluate("() => window.__sameDocument === true")

    def test_a_newer_deploy_reloads_toward_it(self, server, page):
        self._serve_deployed(page, self.NEW)
        self._boot_running(server, page, self.OLD)
        self._refresh_reloads(page)
        assert (
            json.loads(page.evaluate("() => sessionStorage.getItem('sy_reload_target')"))["shell"] == self.NEW["shell"]
        )

    def test_the_running_deploy_does_not_reload(self, server, page):
        self._serve_deployed(page, self.OLD)
        self._boot_running(server, page, self.OLD)
        self._refresh_without_reload(page)

    def test_an_older_deploy_does_not_reload(self, server, page):
        self._serve_deployed(page, {"shell": "cccccccccccc", "at": 50})
        self._boot_running(server, page, self.OLD)
        self._refresh_without_reload(page)

    def test_a_repo_tree_ahead_of_the_deploy_does_not_reload(self, server, page):
        tree = {
            **MOCK_TREE,
            "tree": MOCK_TREE["tree"] + [{"path": "site/js/app.js", "type": "blob", "sha": "f" * 40}],
        }
        page.route(
            "**/api.github.com/**/git/trees/**",
            lambda route: route.fulfill(
                status=200, content_type="application/json", headers={"ETag": '"ahead"'}, body=json.dumps(tree)
            ),
        )
        self._serve_deployed(page, self.OLD)
        self._boot_running(server, page, self.OLD)
        self._refresh_without_reload(page)

    def test_no_deployed_version_does_not_reload(self, server, page):
        page.route("**/version.json*", lambda route: route.fulfill(status=404, body="not found"))
        self._boot_running(server, page, self.OLD)
        self._refresh_without_reload(page)

    def test_a_reload_that_landed_on_the_old_page_is_not_repeated_at_once(self, server, page):
        self._serve_deployed(page, self.NEW)
        self._boot_running(server, page, self.OLD)
        self._refresh_reloads(page)
        page.wait_for_selector(".talk-item", timeout=10000)
        page.evaluate("r => { APP_SHELL_VERSION = r.shell; APP_DEPLOY_AT = String(r.at); }", self.OLD)
        self._refresh_without_reload(page)

    def test_the_reload_is_tried_again_once_the_old_page_has_left_the_caches(self, server, page):
        self._serve_deployed(page, self.NEW)
        self._boot_running(server, page, self.OLD)
        page.evaluate(
            "s => sessionStorage.setItem('sy_reload_target', JSON.stringify({ shell: s, when: Date.now() - 600000 }))",
            self.NEW["shell"],
        )
        self._refresh_reloads(page)

    def test_a_newer_deploy_reloads_even_when_the_data_cannot_be_read(self, server, page):
        self._serve_deployed(page, self.NEW)
        self._boot_running(server, page, self.OLD)
        page.route("**/api.github.com/**/git/trees/**", lambda route: route.fulfill(status=500, body="{}"))
        page.evaluate("() => localStorage.clear()")
        self._refresh_reloads(page)


class TestVideoPoster:
    """A YouTube player shows its still with a small play button in the
    bottom-left corner until it first plays (js/video_player.js attachPoster);
    a Vimeo player shows none."""

    def _goto_preview(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector("#mock-player", state="attached", timeout=10000)
        page.wait_for_function("() => !!window._vimeoPlayer", timeout=5000)

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    @pytest.mark.mobile
    def test_a_click_on_the_poster_plays_and_takes_it_away(self, server, page):
        self._goto_preview(server, page)
        poster = page.locator("#view-preview .video-wrap > .video-poster")
        assert poster.count() == 1
        # The still and its button show once the box has the video's shape.
        page.wait_for_selector(".video-poster[data-shaped]")
        page.wait_for_function(
            "() => getComputedStyle(document.querySelector('.video-poster__play')).opacity === '1'", timeout=5000
        )
        assert poster.get_attribute("aria-label")
        play = page.evaluate(
            "(() => { const w = document.querySelector('#view-preview .video-wrap').getBoundingClientRect();"
            " const b = document.querySelector('.video-poster__play').getBoundingClientRect();"
            " return [b.left - w.left, w.bottom - b.bottom, b.width < w.width / 4]; })()"
        )
        assert play[0] < 40 and play[1] < 40 and play[2], "a small button at the bottom-left corner"
        assert page.evaluate("window._vimeoPlayer._paused")
        poster.click()
        page.wait_for_function("() => !document.querySelector('.video-poster')")
        assert not page.evaluate("window._vimeoPlayer._paused")

    @pytest.mark.parametrize("page", ["vimeo"], indirect=True)
    def test_a_vimeo_player_has_no_poster(self, server, page):
        self._goto_preview(server, page)
        assert page.locator(".video-poster").count() == 0


@pytest.mark.mobile
class TestVideoPosterStill:
    """hqdefault is always 4:3: a wide (16:9) thumbnail comes letterboxed in it,
    black above and below. The poster shows only that middle 16:9 band, cut to
    the player's own shape, so neither those bars nor a 4:3 video's pillarbox
    inside a wide thumbnail reach the screen."""

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_the_still_hides_hqdefaults_letterbox(self, server, page):
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector(".video-poster img", state="attached", timeout=10000)
        box = page.evaluate(
            "(() => { const p = document.querySelector('.video-poster').getBoundingClientRect();"
            " const i = document.querySelector('.video-poster img').getBoundingClientRect();"
            " return [p.top, p.height, p.left, p.width, i.top, i.height, i.left, i.width,"
            " getComputedStyle(document.querySelector('.video-poster img')).objectFit]; })()"
        )
        p_top, p_h, p_left, p_w, i_top, i_h, i_left, i_w, fit = box
        assert i_h == pytest.approx(p_h * 4 / 3, abs=1), "the 16:9 band (3/4 of hqdefault) is the poster's height"
        assert i_top == pytest.approx(p_top - p_h / 6, abs=1), "the band is the middle one"
        assert (i_left, i_w) == pytest.approx((p_left, p_w), abs=1)
        assert fit == "cover"


def _still_jpeg():
    out = io.BytesIO()
    Image.new("RGB", (480, 360), (200, 90, 60)).save(out, "JPEG")
    return out.getvalue()


@pytest.mark.mobile
class TestVideoPosterStillArrivesWhole:
    """A phone on a cellular link drops or stalls the still's download midway,
    and the browser paints whatever rows of the JPEG have arrived: a band of
    picture over black. The poster shows its still only once it is whole, and
    asks for it again when the download fails."""

    def _goto(self, server, page):
        # The list first: goto waits for the page's `load`, and `load` for a
        # still asked for before it.
        goto_spa(page, server)
        goto_spa(page, server, "#/preview/2001-01-01_Test-Talk/Test-Video")
        page.wait_for_selector(".video-poster[data-shaped]", timeout=10000)

    def _still_opacity(self, page):
        return page.evaluate("getComputedStyle(document.querySelector('.video-poster img')).opacity")

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_a_still_still_downloading_is_not_shown(self, server, page):
        held = []
        page.route("**/i.ytimg.com/**", lambda route: held.append(route))
        self._goto(server, page)
        # The mark fades in (.2s) once the poster is shaped, on animation frames
        # that Linux WebKit as an iPhone has held back for most of a second.
        page.wait_for_function(
            "() => getComputedStyle(document.querySelector('.video-poster__play')).opacity === '1'", timeout=5000
        )
        assert held, "the still was asked for"
        assert self._still_opacity(page) == "0", "the still shows before it has arrived"

    @pytest.mark.parametrize("page", ["youtube"], indirect=True)
    def test_a_still_that_failed_is_asked_for_again_and_shows(self, server, page):
        asked = []
        jpeg = _still_jpeg()

        def answer(route):
            asked.append(route.request.url)
            if len(asked) == 1:
                route.abort("connectionreset")
            else:
                route.fulfill(status=200, content_type="image/jpeg", body=jpeg)

        page.route("**/i.ytimg.com/**", answer)
        self._goto(server, page)
        page.wait_for_selector(".video-poster[data-still]", timeout=5000)
        page.wait_for_function(
            "() => getComputedStyle(document.querySelector('.video-poster img')).opacity === '1'", timeout=5000
        )
        assert len(asked) == 2
        assert asked[1] == asked[0] + "?retry=1"
