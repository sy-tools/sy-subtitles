"""Fullscreen subtitle box — the preview must draw what the burn will render.

The burned video (`tools/burn_subtitles.py`) sizes everything from the video
frame: font and vertical paddings as fractions of its height (the ratios
`measureBurnRatios` in `site/js/burn_video.js` sends), side insets as
`SIDE_INSET_RATIO` of its width, and wraps inside what is left. Fullscreen used
to size from the screen instead — a gradient and text spanning the whole
viewport, a font of `clamp(28px, 4vw, 80px)`, paddings in fixed px — so:

- a pillarboxed video (4:3 on a 16:9 screen) wrapped wider in the preview than
  in the burn, and the burn came out with more lines;
- a phone measured 28px over a 219px-tall video, and its burn came out with a
  font at the 0.12 ceiling and a band covering most of the frame.

So these tests hold fullscreen to the displayed video's own box: they compute
where the video sits (letterboxed in the player), then check the overlay's
position, width, paddings and font against the numbers the burn uses — read
from the burn's own code, not re-typed here, so the three cannot drift.

Only a computed style catches this (a CSS rule can be present and still lose
the cascade), so the tests drive a real browser. Harness copied from
`tests/test_spa_theme_tokens.py` (server, `__SY_REPO` injection, GitHub API
route stubs so the SPA never hits the real network).
"""

import http.server
import json
import threading
from pathlib import Path

import pytest

from tests.spa_sources import SERVED_SITE
from tools.balance_lines import balance_cues
from tools.burn_subtitles import (
    DEFAULT_FONT_FILE,
    LINE_ADVANCE,
    SIDE_INSET_RATIO,
    WRAP_SAFETY,
    css_font_px,
    text_measurer,
    wrap_text,
    wrap_width_for,
)
from tools.serve_auth_local import SpaHTTPServer

pytestmark = pytest.mark.e2e

SUBTITLE_FAMILY = "SY Subtitle Serif"

# Every cue of the talk the mismatch was first seen on (2000 Guru Puja) —
# 503 real lines, hyphenated names and all. Frozen: a review of that talk's SRT
# must not quietly change what this test measures.
CUES = sorted(
    (Path(__file__).parent / "fixtures/guru_puja_2000_cues.txt").read_text(encoding="utf-8").splitlines(),
    key=len,
    reverse=True,
)


@pytest.fixture
def served_site():
    index_html = (
        (SERVED_SITE / "index.html")
        .read_text()
        .replace("<head>", "<head><script>window.__SY_REPO='sy-tools/sy-subtitles';</script>", 1)
        .encode()
    )
    directory = str(SERVED_SITE)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=directory, **k)

        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path.split("?", 1)[0] in ("/", "/index.html"):
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(index_html)))
                self.end_headers()
                self.wfile.write(index_html)
                return
            super().do_GET()

    httpd = SpaHTTPServer(("127.0.0.1", 0), Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{port}/index.html"
    httpd.shutdown()
    httpd.server_close()


@pytest.fixture
def page(served_site, browser):
    """A Playwright page loaded on the served SPA, with GitHub API calls
    stubbed locally (same routes as tests/test_spa_theme_tokens.py) so the
    test stays hermetic and isn't exposed to real network calls or GitHub
    rate limiting. Always closes its context, even on assertion failure.
    """
    ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    try:
        pg = ctx.new_page()
        pg.route(
            "**/api.github.com/**",
            lambda r: r.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({"sha": "x", "tree": [], "truncated": False}),
            ),
        )
        pg.route("**/raw.githubusercontent.com/**", lambda r: r.fulfill(status=404, body=""))
        pg.goto(served_site)
        yield pg
    finally:
        ctx.close()


def _box(vw, vh, ar):
    """Where a video of aspect `ar` sits when letterboxed in a vw x vh player."""
    w = min(vw, vh * ar)
    h = min(vh, vw / ar)
    return {"left": (vw - w) / 2, "top": (vh - h) / 2, "width": w, "height": h}


def _measure(page, vw, vh, aspect, fs_mode=True, tuned=False, scale=None, inset="", provider=None):
    """Lay the preview out at vw x vh for a video of `aspect` ("W / H") and read
    the overlay's box plus the ratios the burn would be dispatched with.
    `inset` (a CSS padding) pads the fullscreen view, pushing the player off
    the viewport's edges — as any visible strip beside it would."""
    page.set_viewport_size({"width": vw, "height": vh})
    m = page.evaluate(
        """({fsMode, tuned, aspect, scale, inset, provider}) => {
            const vp = document.getElementById('view-preview');
            const ov = document.getElementById('subtitle-overlay');
            if (provider) vp.dataset.provider = provider; else delete vp.dataset.provider;
            // A loaded player: the preview's iframe carries an inline full-size box.
            const fr = document.getElementById('vimeo-player');
            fr.src = 'about:blank#loaded';
            fr.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;border:0;';
            vp.classList.add('active');
            vp.classList.toggle('fs-mode', fsMode);
            vp.style.padding = inset;
            vp.style.setProperty('--preview-aspect', aspect);
            if (tuned) {
                vp.setAttribute('data-subs-tuned', '1');
            } else {
                vp.removeAttribute('data-subs-tuned');
            }
            if (scale === null) {
                document.documentElement.style.removeProperty('--preview-subs-scale');
            } else {
                document.documentElement.style.setProperty('--preview-subs-scale', String(scale));
            }
            ov.textContent = 'Від матерії ви переходите, скажімо, до живих рослин,';
            const cs = getComputedStyle(ov);
            const r = ov.getBoundingClientRect();
            const pc = document.querySelector('.player-container').getBoundingClientRect();
            const [w, h] = aspect.split('/').map(Number);
            return {
                left: parseFloat(cs.paddingLeft),
                right: parseFloat(cs.paddingRight),
                top: parseFloat(cs.paddingTop),
                bottom: parseFloat(cs.paddingBottom),
                font: parseFloat(cs.fontSize),
                rect: {left: r.left, bottom: r.bottom, width: r.width},
                player: {left: pc.left, top: pc.top, width: pc.width, height: pc.height},
                iframe: (() => { const f = fr.getBoundingClientRect(); return {left: f.left, top: f.top, width: f.width, height: f.height}; })(),
                ratios: measureBurnRatios({videoWidth: w, videoHeight: h, subsScale: scale || 1}),
            };
        }""",
        {"fsMode": fs_mode, "tuned": tuned, "aspect": aspect, "scale": scale, "inset": inset, "provider": provider},
    )
    # The scale handle follows the band through a ResizeObserver, a frame
    # later. Read before that frame, it still sits where --fs-band-h was 0px
    # (mid 716 at 1280x800 4:3, not 660), and a drag pressed there misses the
    # grip. Locally a frame always slipped in between two CDP calls; on a
    # loaded CI runner it did not, which made this file flaky on CI only.
    _settle(page)
    return m


def _assert_matches_burn(m, box):
    approx = lambda v: pytest.approx(v, abs=0.6)  # noqa: E731
    # The overlay IS the video's bottom band: same width, same bottom edge.
    assert m["rect"]["width"] == approx(box["width"]), "overlay must span the video, not the screen"
    assert m["rect"]["left"] == approx(box["left"])
    assert m["rect"]["bottom"] == approx(box["top"] + box["height"])
    # ...sized exactly as the burn will size it on the real frame.
    assert m["font"] == approx(m["ratios"]["font_ratio"] * box["height"])
    assert m["top"] == approx(m["ratios"]["padtop_ratio"] * box["height"])
    assert m["bottom"] == approx(m["ratios"]["padbot_ratio"] * box["height"])
    # The text box is the burn's wrap limit: the side insets, then its safety
    # headroom — so a line breaks here exactly where the burn breaks it.
    inset = (box["width"] - WRAP_SAFETY * box["width"] * (1 - 2 * SIDE_INSET_RATIO)) / 2
    assert m["left"] == approx(inset)
    assert m["right"] == approx(inset)


@pytest.mark.parametrize(
    ("vw", "vh", "aspect", "ar"),
    [
        (1920, 1080, "16 / 9", 16 / 9),  # the approved baseline: fills the screen
        (1280, 800, "16 / 9", 16 / 9),  # letterboxed top and bottom
        (1280, 800, "4 / 3", 4 / 3),  # pillarboxed: used to wrap wider than the burn
        (390, 844, "16 / 9", 16 / 9),  # phone held upright: used to burn huge
        (844, 390, "16 / 9", 16 / 9),  # phone on its side
    ],
)
@pytest.mark.parametrize("scale", [None, 0.6, 1.5, 3])
@pytest.mark.parametrize("provider", ["vimeo", "yt"])
def test_fullscreen_overlay_is_the_burned_band(page, vw, vh, aspect, ar, scale, provider):
    m = _measure(page, vw, vh, aspect, tuned=scale is not None, scale=scale, provider=provider)
    _assert_matches_burn(m, _box(vw, vh, ar))


@pytest.mark.parametrize(
    ("vw", "vh", "aspect", "ar"),
    [(1280, 800, "16 / 9", 16 / 9), (1280, 800, "4 / 3", 4 / 3), (390, 844, "16 / 9", 16 / 9)],
)
def test_the_youtube_player_is_the_video_box_the_band_sits_on(page, vw, vh, aspect, ar):
    """YouTube draws its controls on the player's edges and its own black bars
    around the video: boxed to the video, the band sits on the player's bottom
    edge, as it sits on Vimeo's video."""
    m = _measure(page, vw, vh, aspect, provider="yt")
    box = _box(vw, vh, ar)
    approx = lambda v: pytest.approx(v, abs=0.6)  # noqa: E731
    assert m["iframe"]["left"] == approx(box["left"])
    assert m["iframe"]["top"] == approx(box["top"])
    assert m["iframe"]["width"] == approx(box["width"])
    assert m["iframe"]["height"] == approx(box["height"])


def test_the_band_follows_the_player_not_the_viewport(page):
    """The video is letterboxed inside the player container, which in
    fullscreen happens to fill the viewport. Push the container off the
    viewport's edges and the band must move with the video — its size already comes from
    the container, so its position must come from the same box."""
    m = _measure(page, 1280, 800, "16 / 9", inset="60px 0 120px 200px")
    p = m["player"]
    assert (p["left"], p["top"]) == pytest.approx((200, 60), abs=0.6), "the inset must move the player"
    box = _box(p["width"], p["height"], 16 / 9)
    box["left"] += p["left"]
    box["top"] += p["top"]
    _assert_matches_burn(m, box)


def test_a_tiny_font_stops_at_the_burn_floor(page):
    """The other end of the band: a portrait video with the subtitles shrunk to
    0.5x measures 0.0113 of its height, under FONT_RATIO_MIN. The preview must
    stop at the floor the burn clamps to, as it stops at the ceiling."""
    m = _measure(page, 1280, 800, "9 / 16", tuned=True, scale=0.5)
    _assert_matches_burn(m, _box(1280, 800, 9 / 16))
    assert m["ratios"]["font_ratio"] == pytest.approx(0.02)


def test_the_1080p_baseline_keeps_its_approved_pixels(page):
    """The box change must not move today's look on a 1080p screen: 76.8px
    text, 80px of gradient over it and 36px under it. Only the side insets
    shrink, 10% -> 7% (plus the burn's 2% wrap headroom)."""
    m = _measure(page, 1920, 1080, "16 / 9")
    assert m["font"] == pytest.approx(76.8, abs=0.1)
    assert m["top"] == pytest.approx(80.0, abs=0.1)
    assert m["bottom"] == pytest.approx(36.0, abs=0.1)
    assert m["left"] == pytest.approx((1920 - 0.98 * 0.86 * 1920) / 2, abs=0.1)


def test_tuned_subtitles_scale_with_the_handle_and_keep_the_side_inset(page):
    """Once the handle has been dragged, the embedded `[data-subs-tuned]` rule
    (`padding: 16px 24px`) must not reach fullscreen — it once turned the side
    inset into 24px — and the scale must reach the font as it reaches the burn."""
    m = _measure(page, 1280, 800, "16 / 9", tuned=True, scale=1.5)
    _assert_matches_burn(m, _box(1280, 800, 16 / 9))
    assert m["font"] == pytest.approx(0.04 * 1280 * 1.5, abs=0.6)


def test_an_oversized_scale_stops_where_the_burn_stops(page):
    """The handle reaches 4x; the burn clamps the font at FONT_RATIO_MAX of the
    frame height. The preview must stop at the same size, not keep growing."""
    m = _measure(page, 1280, 800, "16 / 9", tuned=True, scale=4)
    _assert_matches_burn(m, _box(1280, 800, 16 / 9))
    assert m["ratios"]["font_ratio"] == pytest.approx(0.12)


def test_embedded_tuned_subtitles_keep_their_own_padding(page):
    """Guard against over-correcting: only fullscreen changed."""
    embedded = _measure(page, 1280, 800, "16 / 9", fs_mode=False, tuned=True)
    assert embedded["left"] == pytest.approx(24.0, abs=0.5)
    assert embedded["right"] == pytest.approx(24.0, abs=0.5)


def _browser_lines(page, vw, vh, aspect, texts, scale=None):
    """Lay each text out in the fullscreen band and read back its lines."""
    return _lay_out(page, vw, vh, aspect, texts, scale)["wrapped"]


def _lay_out(page, vw, vh, aspect, texts, scale=None):
    """Each text in the fullscreen band, as the render loop puts it there: its
    lines as the browser wrapped them, then as they stand once set even, with
    how far the widest of those runs past the text box and the box itself."""
    page.set_viewport_size({"width": vw, "height": vh})
    return page.evaluate(
        """async ({aspect, texts, family, scale}) => {
            const vp = document.getElementById('view-preview');
            const ov = document.getElementById('subtitle-overlay');
            vp.classList.add('active', 'fs-mode');
            vp.style.setProperty('--preview-aspect', aspect);
            if (scale === null) {
                vp.removeAttribute('data-subs-tuned');
                document.documentElement.style.removeProperty('--preview-subs-scale');
            } else {
                vp.setAttribute('data-subs-tuned', '1');
                document.documentElement.style.setProperty('--preview-subs-scale', String(scale));
            }
            ov.textContent = 'x';
            await document.fonts.load(getComputedStyle(ov).fontSize + ' "' + family + '"');
            const cs = getComputedStyle(ov);
            const textWidth = ov.getBoundingClientRect().width
                - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
            const drawn = () => {
                const lines = [];
                let top = null, left = 0, widest = 0;
                for (const w of ov.querySelectorAll('.fs-word')) {
                    const box = w.getBoundingClientRect();
                    const t = Math.round(box.top);
                    if (top === null || Math.abs(t - top) > 2) { lines.push(w.textContent); top = t; left = box.left; }
                    else lines[lines.length - 1] += ' ' + w.textContent;
                    widest = Math.max(widest, box.right - left);
                }
                return {lines, widest};
            };
            const out = {wrapped: [], even: [], spill: [], textWidth, fontPx: parseFloat(cs.fontSize)};
            for (const text of texts) {
                ov.style.removeProperty('height');
                // The app's own fill and set (the render loop calls the same two).
                fillFullscreenSubtitle(ov, text);
                out.wrapped.push(drawn().lines);
                const moved = BalanceLines.balanceSubtitle(ov);
                const set = drawn();
                out.even.push(set.lines);
                out.spill.push(moved ? set.widest - textWidth : 0);
            }
            return out;
        }""",
        {"aspect": aspect, "texts": texts, "family": SUBTITLE_FAMILY, "scale": scale},
    )


# Chromium places glyphs on a 1/64 px grid, so a line's width drifts from the
# design width by up to ~1/128 px a glyph — half a pixel over a long line. A
# cue whose deciding line lands that close to the wrap limit can break either
# way, and which way differs by platform (it did between macOS and Linux).
TIE_PX = 0.5


def _tie_slack(burned, shown, measure, limit):
    """How far from the wrap limit is the line one side took and the other refused.

    That is the side that broke first's line plus the next word, measured as
    `wrap_text` measures a candidate.
    """
    i = next(i for i, (b, s) in enumerate(zip(burned, shown, strict=False)) if b != s)
    rest = " ".join(burned[i:]).split()
    taken = min(len(burned[i].split()), len(shown[i].split())) + 1
    refused = " ".join(rest[:taken])
    width = measure(refused + " ") - measure(" ") if taken < len(rest) else measure(refused)
    return limit - width


def _per_char(text):
    return float(len(text))


@pytest.mark.parametrize(
    ("burned", "shown", "slack"),
    [
        (["aaa bb ccc", "d"], ["aaa", "bb ccc d"], 4.0),  # the browser broke two words early
        (["aaa", "bb ccc d"], ["aaa bb ccc", "d"], 4.0),  # the burner did
        (["aaa bb", "ccc d"], ["aaa bb ccc", "d"], 0.0),  # "aaa bb ccc" sits on the limit
        (["aaa bb cc", "d"], ["aaa bb", "cc d"], 1.0),
    ],
)
def test_the_tie_is_judged_on_the_line_one_side_refused(burned, shown, slack):
    assert _tie_slack(burned, shown, _per_char, 10) == slack


@pytest.mark.parametrize(
    ("vw", "vh", "aspect", "ar"),
    [
        (1440, 1080, "4 / 3", 4 / 3),  # the talk the mismatch was reported on
        (1920, 1080, "16 / 9", 16 / 9),
    ],
)
@pytest.mark.parametrize("scale", [None, 0.6, 1.5])
def test_fullscreen_breaks_lines_where_the_burn_does(page, vw, vh, aspect, ar, scale):
    """The whole point: the burned video must show the lines the preview showed.
    Same file, same size, same wrap limit — so the browser's line breaks must be
    the burner's own `wrap_text`, measured by Pillow on the TTF libass renders."""
    box = _box(vw, vh, ar)
    width, height = box["width"], box["height"]
    ratio = page.evaluate(
        "(g) => measureBurnRatios(g).font_ratio",
        {"videoWidth": width, "videoHeight": height, "subsScale": scale or 1},
    )
    measure = text_measurer(DEFAULT_FONT_FILE, css_font_px(ratio, height))
    burned = [wrap_text(t, measure, wrap_width_for(width)) for t in CUES]
    shown = _browser_lines(page, vw, vh, aspect, CUES, scale)
    limit = wrap_width_for(width) * WRAP_SAFETY
    judged = [(b, s, _tie_slack(b, s, measure, limit)) for b, s in zip(burned, shown, strict=True) if b != s]
    mismatched = [(b, s, round(slack, 3)) for b, s, slack in judged if abs(slack) >= TIE_PX]
    assert not mismatched, f"{len(mismatched)} of {len(CUES)} cues break differently: {mismatched[:3]}"


# The coarsest grid a browser snaps a length to: Firefox's app unit. It rounds
# the font size to it as well, which Chromium and WebKit leave alone.
SUBPIXEL = 1 / 60


@pytest.mark.parametrize(
    ("vw", "vh", "aspect", "ar"),
    [
        (1440, 1080, "4 / 3", 4 / 3),
        (1920, 1080, "16 / 9", 16 / 9),
        (844, 390, "16 / 9", 16 / 9),  # a phone on its side: the smallest font, the coarsest snapping
    ],
)
@pytest.mark.parametrize("scale", [None, 0.6, 1.5])
def test_fullscreen_sets_lines_even_where_the_burn_does(page, vw, vh, aspect, ar, scale):
    """The breaks are moved on both sides by one module (site/js/balance_lines.js,
    which the burn runs under node), so all that can part them is what each
    hands it: the lines its own wrap made, and how wide a line may be. The
    wraps are held together by the test above. This holds the width — the page
    reads it off the box and the font it draws with, the burn computes it from
    the frame — and that the page then draws the very lines the module chose."""
    box = _box(vw, vh, ar)
    width, height = box["width"], box["height"]
    ratio = page.evaluate(
        "(g) => measureBurnRatios(g).font_ratio",
        {"videoWidth": width, "videoHeight": height, "subsScale": scale or 1},
    )
    font_px = css_font_px(ratio, height)
    measure = text_measurer(DEFAULT_FONT_FILE, font_px)
    wrapped = [wrap_text(t, measure, wrap_width_for(width)) for t in CUES]
    shown = _lay_out(page, vw, vh, aspect, CUES, scale)

    burn_limit, page_limit = page.evaluate(
        "(boxes) => boxes.map(([w, f]) => BalanceLines.limitUnits(w, f))",
        [[wrap_width_for(width) * WRAP_SAFETY, font_px], [shown["textWidth"], shown["fontPx"]]],
    )
    # A unit is a thousandth of the font's size. What the page draws with is
    # snapped to the browser's grid: the font by half a step at the most, the
    # box by half a step at each of the three lengths it is read from.
    snapped = burn_limit * (SUBPIXEL / 2 / font_px + 3 * SUBPIXEL / 2 / shown["textWidth"])
    assert abs(page_limit - burn_limit) <= snapped + 1, (page_limit, burn_limit, snapped)

    burned = balance_cues(wrapped, shown["textWidth"], shown["fontPx"])
    same_wrap = [i for i, lines in enumerate(wrapped) if lines == shown["wrapped"][i]]
    moved = [i for i in same_wrap if burned[i] != wrapped[i]]
    assert len(moved) > len(CUES) // 10, "the cues must be long enough for breaks to move, or this proves nothing"
    differ = [(burned[i], shown["even"][i]) for i in same_wrap if burned[i] != shown["even"][i]]
    assert not differ, f"{len(differ)} of {len(same_wrap)} cues are set differently: {differ[:3]}"
    spilled = [(round(s, 3), shown["even"][i]) for i, s in enumerate(shown["spill"]) if s > TIE_PX]
    assert not spilled, f"{len(spilled)} cues have a line wider than the text box: {spilled[:3]}"


# Each has a word wider than the text box of a 4:3 picture at the largest letters.
WIDER_THAN_THE_BOX = [
    "Учора Я казала вам, що коли ми робимо дх’яна-дхарана-самадхі",
    "Тож братерсько-сестринські стосунки мають бути в порядку.",
    "І людині, яка є реалізованою душею, не треба [присягатися/вклонятися?] заради цього.",
]


def test_a_word_wider_than_the_box_leaves_the_cues_other_lines_as_the_burn_sets_them(page):
    """The burn has no other way with such a word than to let it run out, and
    fullscreen lets it too. That is no reason to break the rest of the cue
    anywhere else than the burned video does."""
    width, height = 1440, 1080
    ratio = page.evaluate(
        "(g) => measureBurnRatios(g).font_ratio", {"videoWidth": width, "videoHeight": height, "subsScale": 2.25}
    )
    measure = text_measurer(DEFAULT_FONT_FILE, css_font_px(ratio, height))
    wrapped = [wrap_text(t, measure, wrap_width_for(width)) for t in WIDER_THAN_THE_BOX]
    assert all(max(map(measure, t.split())) > wrap_width_for(width) for t in WIDER_THAN_THE_BOX)
    shown = _lay_out(page, width, height, "4 / 3", WIDER_THAN_THE_BOX, 2.25)
    burned = balance_cues(wrapped, shown["textWidth"], shown["fontPx"])
    assert burned != wrapped, "no break of these cues moves, so this proves nothing"
    assert shown["even"] == burned


@pytest.mark.parametrize(
    ("layout", "size"),
    [("over the video", (844, 390)), ("below the video", (844, 390)), ("embedded", (390, 844))],
)
def test_a_cue_whose_set_lines_do_not_fit_keeps_the_browsers_wrap(page, layout, size):
    """The lines are counted in the subtitle face. Until it lands, or for good
    where its fetch fails, the letters are a fallback's, and Android's serif
    runs 8% wider: a line set full has no room. Whatever the letters, a cue
    takes as many lines as the browser gives it, and none past its box."""
    page.set_viewport_size({"width": size[0], "height": size[1]})
    got = page.evaluate(
        """async ({layout, texts, family}) => {
            const vp = document.getElementById('view-preview');
            const ov = document.getElementById('subtitle-overlay');
            vp.classList.add('active');
            vp.classList.toggle('fs-mode', layout !== 'embedded');
            vp.style.setProperty('--preview-aspect', '16 / 9');
            if (layout === 'below the video') { vp.setAttribute('data-fs-layout', 'below'); layoutBelowBand(); }
            ov.textContent = 'x';
            const cs = getComputedStyle(ov);
            await document.fonts.load(cs.fontSize + ' "' + family + '"');
            ov.style.letterSpacing = '0.04em';
            const box = ov.getBoundingClientRect();
            const right = box.right - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingRight);
            const width = right - box.left - parseFloat(cs.borderLeftWidth) - parseFloat(cs.paddingLeft);
            const limit = BalanceLines.limitUnits(width, parseFloat(cs.fontSize));
            const read = () => {
                const boxes = [...ov.querySelectorAll('.fs-word')].map((w) => w.getBoundingClientRect());
                const starts = boxes.map((_, i) => i).filter((i) => !i || boxes[i].top - boxes[i - 1].top > boxes[i].height / 2);
                return {starts, past: Math.max(...boxes.map((box) => box.right)) - right};
            };
            const out = {set: 0, refused: 0, moreLines: [], past: []};
            for (const text of texts) {
                fillFullscreenSubtitle(ov, text);
                const wrap = read();
                const words = [...ov.querySelectorAll('.fs-word')].map((w) => w.textContent);
                const moves = BalanceLines.balanceStarts(words, wrap.starts, limit).join() !== wrap.starts.join();
                if (BalanceLines.balanceSubtitle(ov)) out.set++;
                else if (moves) out.refused++;
                const drawn = read();
                if (drawn.starts.length !== wrap.starts.length) out.moreLines.push(text);
                if (drawn.past > 0.5) out.past.push([Math.round(drawn.past), text]);
            }
            return out;
        }""",
        {"layout": layout, "texts": CUES, "family": SUBTITLE_FAMILY},
    )
    assert got["set"] > 0 and got["refused"] > 0, f"both kinds of cue must be here, or this proves nothing: {got}"
    assert got["moreLines"] == []
    assert got["past"] == []


@pytest.mark.parametrize("vw", [1280, 390])
def test_the_styleguide_shows_one_cue_as_wrapped_and_as_set(served_site, browser, vw):
    ctx = browser.new_context(viewport={"width": vw, "height": 900})
    try:
        pg = ctx.new_page()
        pg.goto(served_site.replace("index.html", "styleguide.html"))
        pg.wait_for_load_state("load")
        r = pg.evaluate(
            """async () => {
                await document.fonts.ready;
                await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
                const read = (id) => {
                    const el = document.getElementById(id);
                    const lines = [];
                    let top = null;
                    for (const w of el.querySelectorAll('.fs-word')) {
                        const box = w.getBoundingClientRect();
                        if (top === null || box.top - top > box.height / 2) { lines.push(w.textContent); top = box.top; }
                        else lines[lines.length - 1] += ' ' + w.textContent;
                    }
                    return {lines, breaks: el.querySelectorAll('.fs-break').length,
                            spills: el.scrollWidth > el.clientWidth + 1,
                            face: getComputedStyle(el).fontFamily.split(',')[0].trim().replace(/"/g, '')};
                };
                return {wrapped: read('sg-lines-wrapped'), set: read('sg-lines-set'),
                        pageSpills: document.documentElement.scrollWidth > document.documentElement.clientWidth};
            }"""
        )
    finally:
        ctx.close()
    assert r["wrapped"]["lines"] == ["Не знаючи цього, ви не можете пізнати", "Бога."]
    assert r["set"]["lines"] == ["Не знаючи цього,", "ви не можете пізнати Бога."]
    assert (r["wrapped"]["breaks"], r["set"]["breaks"]) == (0, 1)
    assert r["set"]["face"] == r["wrapped"]["face"] == SUBTITLE_FAMILY
    assert not (r["wrapped"]["spills"] or r["set"]["spills"] or r["pageSpills"]), r


def test_fullscreen_draws_the_burn_font_with_its_line_advance(page):
    """PT Serif, from the very file libass renders with, advancing one ASS
    FontSize per line — LINE_ADVANCE em — as libass does (band_geometry).
    Georgia, the old fallback, is ~6% narrower and re-wrapped cues."""
    for tuned, scale in ((False, None), (True, 1.3)):
        page.set_viewport_size({"width": 1280, "height": 720})
        got = page.evaluate(
            """async ({tuned, scale, family}) => {
                const vp = document.getElementById('view-preview');
                const ov = document.getElementById('subtitle-overlay');
                vp.classList.add('active', 'fs-mode');
                if (tuned) vp.setAttribute('data-subs-tuned', '1'); else vp.removeAttribute('data-subs-tuned');
                if (scale) document.documentElement.style.setProperty('--preview-subs-scale', String(scale));
                ov.textContent = 'Але коли ви на півдорозі';
                const cs = getComputedStyle(ov);
                await document.fonts.load(cs.fontSize + ' "' + family + '"');
                return {
                    family: cs.fontFamily,
                    loaded: document.fonts.check(cs.fontSize + ' "' + family + '"'),
                    ratio: parseFloat(cs.lineHeight) / parseFloat(cs.fontSize),
                };
            }""",
            {"tuned": tuned, "scale": scale, "family": SUBTITLE_FAMILY},
        )
        assert got["family"].strip("'\" ").startswith(SUBTITLE_FAMILY), got
        assert got["loaded"], "the subtitle face did not load"
        assert got["ratio"] == pytest.approx(LINE_ADVANCE, abs=0.002), (tuned, got)


# --- The fullscreen scale handle: the band's top edge, dragged ---------------


def _handle_state(page):
    return page.evaluate(
        """() => {
            const ov = document.getElementById('subtitle-overlay');
            const h = document.getElementById('fs-subs-resize');
            const o = ov.getBoundingClientRect();
            const r = h.getBoundingClientRect();
            return {
                display: getComputedStyle(h).display,
                handle: {left: r.left, width: r.width, mid: r.top + r.height / 2},
                band: {left: o.left, width: o.width, top: o.top,
                       textTop: o.top + parseFloat(getComputedStyle(ov).paddingTop)},
                font: parseFloat(getComputedStyle(ov).fontSize),
                scale: document.documentElement.style.getPropertyValue('--preview-subs-scale'),
                stored: localStorage.getItem('sy.preview_subs_h.__default'),
            };
        }"""
    )


def _settle(page):
    """The handle follows the band through a ResizeObserver: one frame behind."""
    page.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")


def _drag_handle(page, dy):
    s = _handle_state(page)
    x = s["handle"]["left"] + s["handle"]["width"] / 2
    y = s["handle"]["mid"]
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y + dy / 2)
    page.mouse.move(x, y + dy)
    page.mouse.up()
    _settle(page)


def _assert_grip_sits_over_the_text(s):
    """In the half of the top padding nearer the text, down to the text's own
    top: on the edge itself — where the gradient is still clear — the grip
    read as a mark adrift on the picture, not as the subtitles' own."""
    edge, text = s["band"]["top"], s["band"]["textTop"]
    assert edge + 0.5 * (text - edge) - 1 <= s["handle"]["mid"] <= text + 1


def test_the_scale_handle_sits_between_the_bands_edge_and_its_text(page):
    _measure(page, 1280, 800, "4 / 3")
    s = _handle_state(page)
    assert s["display"] != "none"
    _assert_grip_sits_over_the_text(s)


def test_the_handle_takes_presses_only_around_its_grip(page):
    """The grip is all the viewer can see of it. Stretched invisibly across
    the video, the strip ate the click that pauses the video along a whole
    line of the picture, and turned the double click that leaves fullscreen
    into one that wipes the stored scale."""
    _measure(page, 1280, 800, "16 / 9")
    s = _handle_state(page)
    band_right = s["band"]["left"] + s["band"]["width"]
    assert s["handle"]["left"] + s["handle"]["width"] == pytest.approx(band_right, abs=0.6)
    assert s["handle"]["width"] < s["band"]["width"] / 8
    hit = page.evaluate("([x, y]) => document.elementFromPoint(x, y).id", [640, s["handle"]["mid"]])
    assert hit != "fs-subs-resize"


def test_the_scale_handle_is_fullscreen_only(page):
    _measure(page, 1280, 800, "16 / 9", fs_mode=False)
    assert _handle_state(page)["display"] == "none"


@pytest.mark.parametrize("dy", [-40, 25])
def test_dragging_the_edge_moves_it_with_the_pointer(page, dy):
    """Held to a cue that stays on one line. A cue that rewraps under the drag
    gains or loses a whole line at once, and no font size puts the edge inside
    that jump — the handle then follows the font, not the pointer. No cues are
    loaded here, so the slope is the band's own; with a talk loaded the size
    line follows the hand instead
    (test_the_size_line_follows_the_hand_and_jumps_on_a_rewrap)."""
    _measure(page, 1280, 800, "16 / 9")
    page.evaluate("() => { document.getElementById('subtitle-overlay').textContent = 'Так.'; }")
    _settle(page)
    before = _handle_state(page)
    _drag_handle(page, dy)
    after = _handle_state(page)
    assert after["band"]["top"] - before["band"]["top"] == pytest.approx(dy, abs=1.5)
    assert (after["font"] > before["font"]) == (dy < 0)
    _assert_grip_sits_over_the_text(after)


def test_a_cue_taller_than_the_video_is_cut_at_its_edges(page):
    """The burned band is capped at the frame, and so is this one: nothing of it
    may be drawn in the margins above and under the picture."""
    _measure(page, 1280, 900, "16 / 9", scale=4)
    margins = [{"x": 0, "y": y, "width": 1280, "height": 90} for y in (0, 810)]
    page.evaluate("() => { document.getElementById('subtitle-overlay').textContent = ''; }")
    _settle(page)
    empty = [page.screenshot(clip=clip) for clip in margins]
    assert _natural_height(page, " ".join(CUES[:12])) == 720, "the cue must be taller than the video"
    page.evaluate(
        "(text) => fillFullscreenSubtitle(document.getElementById('subtitle-overlay'), text)", " ".join(CUES[:12])
    )
    _settle(page)
    words = page.evaluate("""() => {
        const lines = [...document.querySelectorAll('#subtitle-overlay .fs-word')].map((w) => w.getBoundingClientRect());
        return [lines[0].top, lines[lines.length - 1].bottom];
    }""")
    assert words[0] < 90 and words[1] > 810, ("no line reaches past the picture, so nothing is there to be cut", words)
    assert [page.screenshot(clip=clip) for clip in margins] == empty


# --- The size line: the talk's tallest block, shown while the band is sized ---


def _load_cues(page, texts):
    page.evaluate(
        "(t) => { previewState.subtitles = t.map((text) => ({ text })); previewState.srtLang = 'uk'; previewState.edits = {}; }",
        texts,
    )


def _size_line(page):
    return page.evaluate(
        """() => {
            const vp = document.getElementById('view-preview');
            const el = document.getElementById('fs-subs-max');
            const ov = document.getElementById('subtitle-overlay');
            const r = el ? el.getBoundingClientRect() : null;
            const cs = getComputedStyle(ov);
            return {
                sizing: vp.getAttribute('data-subs-sizing'),
                display: el ? getComputedStyle(el).display : null,
                top: r && r.top, height: r && r.height, left: r && r.left,
                width: r && r.width, bottom: r && r.bottom,
                font: parseFloat(cs.fontSize),
                padTop: parseFloat(cs.paddingTop), padBottom: parseFloat(cs.paddingBottom),
                backdrop: getComputedStyle(ov, '::before').content !== 'none',
                maxH: document.querySelector('.player-container').style.getPropertyValue('--fs-max-h'),
            };
        }"""
    )


def _natural_height(page, text):
    """The band's own height holding `text` at the font now drawn."""
    return page.evaluate(
        """(text) => {
            const ov = document.getElementById('subtitle-overlay');
            fillFullscreenSubtitle(ov, text);
            ov.style.removeProperty('height');
            const h = ov.offsetHeight;
            ov.textContent = 'Так.';
            return h;
        }""",
        text,
    )


def _press_grip_with_a_talk(page, cues):
    page.evaluate("() => { document.getElementById('subtitle-overlay').textContent = 'Так.'; }")
    _load_cues(page, cues)
    _settle(page)
    s = _handle_state(page)
    x, y = s["handle"]["left"] + s["handle"]["width"] / 2, s["handle"]["mid"]
    page.mouse.move(x, y)
    page.mouse.down()
    _settle(page)
    return s, x, y


def test_a_press_shows_the_size_line_at_the_talks_tallest_block_across_the_video(page):
    _measure(page, 1280, 800, "4 / 3")  # pillarboxed: the line stops at the picture
    s, _, _ = _press_grip_with_a_talk(page, ["Так.", CUES[0]])
    held = _size_line(page)
    natural = _natural_height(page, CUES[0])
    page.mouse.up()
    _settle(page)
    after = _size_line(page)
    assert held["sizing"] == "1" and held["display"] != "none"
    assert not held["backdrop"], "the two gradients must not stack"
    assert held["left"] == pytest.approx(s["band"]["left"], abs=0.6)
    assert held["width"] == pytest.approx(s["band"]["width"], abs=0.6)
    assert held["height"] == pytest.approx(natural, abs=1.5)
    assert after["sizing"] is None and after["display"] == "none"
    assert after["backdrop"]


def test_the_size_line_follows_the_hand_and_jumps_on_a_rewrap(page):
    """The slope is held from the press, so the line stays under the hand until
    the talk's tallest cue takes one more line, then jumps exactly that line."""
    _measure(page, 1280, 800, "16 / 9")
    ceiling = 0.12 * _box(1280, 800, 16 / 9)["height"]
    _, x, y = _press_grip_with_a_talk(page, ["Так.", CUES[0]])
    records = [(0, _size_line(page), _natural_height(page, CUES[0]))]
    for dy in range(-12, -361, -12):
        page.mouse.move(x, y + dy)
        _settle(page)
        line = _size_line(page)
        if line["font"] >= ceiling - 0.5:
            break
        records.append((dy, line, _natural_height(page, CUES[0])))
    page.mouse.up()
    _settle(page)
    assert _size_line(page)["display"] == "none"

    def lines(line):
        return round((line["height"] - line["padTop"] - line["padBottom"]) / (LINE_ADVANCE * line["font"]))

    for dy, line, natural in records:
        assert line["height"] == pytest.approx(natural, abs=1.5), dy
    n0 = lines(records[0][1])
    rewrapped = False
    for (dy0, a, _), (dy1, b, _) in zip(records, records[1:], strict=False):
        if lines(a) == n0 and lines(b) == n0:
            assert b["top"] - a["top"] == pytest.approx(dy1 - dy0, abs=1.5), (dy0, dy1)
        elif lines(a) == n0 and lines(b) == n0 + 1:
            jump = (b["top"] - a["top"]) - (dy1 - dy0)
            assert jump == pytest.approx(-LINE_ADVANCE * b["font"], abs=1.5), (dy0, dy1)
            rewrapped = True
            break
    assert rewrapped, "no rewrap seen: pick a longer cue"


def test_the_hit_strip_stays_its_size_while_sizing(page):
    _measure(page, 1280, 800, "16 / 9")
    _press_grip_with_a_talk(page, ["Так.", CUES[0]])
    s = _handle_state(page)
    line = _size_line(page)
    hit = page.evaluate("([x, y]) => document.elementFromPoint(x, y).id", [640, s["handle"]["mid"]])
    on_line = page.evaluate("([x, y]) => document.elementFromPoint(x, y).id", [640, line["top"] + 2])
    page.mouse.up()
    assert s["handle"]["width"] < s["band"]["width"] / 8
    assert hit != "fs-subs-resize"
    assert on_line != "fs-subs-max", "the line takes no presses"


def test_the_size_line_recounts_when_the_subtitle_face_lands_mid_drag(page):
    """A cold phone can press before the subtitle face is in: the count runs in
    the fallback face, and the line must move the moment the face lands."""
    _measure(page, 1280, 800, "16 / 9")
    _press_grip_with_a_talk(page, ["Так."])
    before = _size_line(page)["maxH"]
    # What the landed face would change, without the page re-measuring on its own.
    _load_cues(page, ["Так.", CUES[0]])
    page.evaluate(
        """() => {
            const face = new FontFace('SY Subtitle Serif', 'url(fonts/SYSubtitleSerif-Regular.ttf)');
            document.fonts.add(face);
            return face.load().then(() => new Promise(r => setTimeout(r)));
        }"""
    )
    after = _size_line(page)
    page.mouse.up()
    assert before and after["maxH"]
    assert float(after["maxH"].removesuffix("px")) > float(before.removesuffix("px")) + 10


def test_a_resize_while_held_re_lays_the_size_line_at_the_new_video(page):
    _measure(page, 1280, 800, "16 / 9")
    _press_grip_with_a_talk(page, ["Так.", CUES[0]])
    before = _size_line(page)
    page.set_viewport_size({"width": 900, "height": 800})
    _settle(page)
    after = _size_line(page)
    natural = _natural_height(page, CUES[0])
    page.mouse.up()
    assert after["font"] < before["font"] - 1, "the narrower video must draw a smaller font"
    assert float(after["maxH"].removesuffix("px")) == pytest.approx(natural, abs=1.5)


def test_with_no_cues_the_size_line_stands_at_the_band_not_a_previous_talks_block(page):
    _measure(page, 1280, 800, "16 / 9")
    _press_grip_with_a_talk(page, ["Так.", CUES[0]])
    assert _size_line(page)["maxH"], "the first talk wrote its block"
    page.mouse.up()
    _settle(page)
    _press_grip_with_a_talk(page, [])
    held = _size_line(page)
    band = page.evaluate("() => document.getElementById('subtitle-overlay').offsetHeight")
    page.mouse.up()
    assert held["display"] == "block"
    assert held["maxH"] == ""
    assert held["height"] == pytest.approx(band, abs=1.5)


def test_the_grip_hides_while_the_size_line_shows(page):
    _measure(page, 1280, 800, "16 / 9")
    _press_grip_with_a_talk(page, ["Так.", CUES[0]])
    # The grip eases its opacity, so the held value is waited for, not read.
    page.wait_for_function(
        "() => getComputedStyle(document.getElementById('fs-subs-resize'), '::before').opacity === '0'"
    )
    page.mouse.up()


def test_a_drag_is_stored_as_the_embedded_handles_own_value(page):
    """One scale, two handles: what fullscreen stores must be what the embedded
    handle reads back (a height in px, 120 px = 1x), or the next visit and the
    burn would each see a different size."""
    _measure(page, 1280, 800, "16 / 9")
    _drag_handle(page, -40)
    s = _handle_state(page)
    assert float(s["scale"]) > 1
    assert float(s["stored"]) == pytest.approx(float(s["scale"]) * 120, abs=0.01)


def test_a_click_without_a_drag_stores_nothing(page):
    """A stray press on the edge must not turn an untouched talk into a
    "tuned" one: the embedded overlay changes its look once a value is stored."""
    _measure(page, 1280, 800, "16 / 9")
    _drag_handle(page, 0)
    s = _handle_state(page)
    assert s["stored"] is None
    assert s["scale"] == ""


def test_the_drag_stops_at_the_burn_ceiling_and_comes_straight_back(page):
    m = _measure(page, 1280, 800, "16 / 9")
    box = _box(1280, 800, 16 / 9)
    _drag_handle(page, -600)
    top = _handle_state(page)
    assert top["font"] == pytest.approx(0.12 * box["height"], abs=0.6)
    _drag_handle(page, 20)
    assert _handle_state(page)["font"] < top["font"] - 1, "no dead travel past the ceiling"
    assert m["font"] < top["font"]


def test_a_double_click_on_the_edge_resets_the_scale(page):
    m = _measure(page, 1280, 800, "16 / 9")
    _drag_handle(page, -40)
    s = _handle_state(page)
    page.mouse.dblclick(s["handle"]["left"] + s["handle"]["width"] / 2, s["handle"]["mid"])
    after = _handle_state(page)
    assert after["scale"] == ""
    assert after["stored"] is None
    assert after["font"] == pytest.approx(m["font"], abs=0.1)


def test_the_grip_sits_in_the_right_margin_beside_the_text_column(page):
    """Not in the middle: that is where the speaker's face most often is.
    Out in the side margin, it is clear of the text's last word too."""
    m = _measure(page, 1280, 800, "4 / 3")
    grip = page.evaluate(
        """() => {
            const cs = getComputedStyle(document.getElementById('fs-subs-resize'), '::before');
            return {right: parseFloat(cs.right)};
        }"""
    )
    assert grip["right"] == pytest.approx(m["right"] / 4, abs=1)


@pytest.mark.parametrize(("vw", "vh", "scale"), [(1280, 720, None), (960, 540, None), (1280, 720, 0.5)])
@pytest.mark.parametrize("text", ["", "Так."])
def test_the_handle_stays_clear_of_the_players_control_bar(page, vw, vh, scale, text):
    """A short band — no cue showing, a small screen, a small scale — would
    carry the handle down into the strip where Vimeo draws its controls: the
    bar would stop taking clicks there, and the pointer would reach the player
    without ever leaving the shield, which is how the page learns it has."""
    _measure(page, vw, vh, "16 / 9", tuned=scale is not None, scale=scale)
    page.evaluate("t => { document.getElementById('subtitle-overlay').textContent = t; }", text)
    _settle(page)
    gap = page.evaluate(
        """() => {
            const h = document.getElementById('fs-subs-resize');
            const bar = parseFloat(getComputedStyle(h).getPropertyValue('--fs-vimeo-bar-h'));
            const videoBottom = document.getElementById('subtitle-overlay').getBoundingClientRect().bottom;
            return videoBottom - bar - h.getBoundingClientRect().bottom;
        }"""
    )
    assert gap >= 4, "a strip of the shield must remain between the handle and the bar"


def test_a_scale_set_in_fullscreen_survives_leaving_it(page):
    """The embedded overlay cannot grow past what its own width allows, but
    that limit is the embedded box's, not the scale's: cutting the scale with
    it on the way out shrank the fullscreen text and the burn behind the
    viewer's back, while the stored value still said otherwise."""
    _measure(page, 1280, 800, "4 / 3")
    _drag_handle(page, -600)
    in_fullscreen = float(_handle_state(page)["scale"])
    assert in_fullscreen == pytest.approx(0.12 * 800 / (0.04 * 800 * 4 / 3))
    embedded_h = page.evaluate(
        """() => {
            document.getElementById('view-preview').classList.remove('fs-mode');
            return new Promise(r => setTimeout(r, 150)).then(() =>
                parseFloat(document.documentElement.style.getPropertyValue('--preview-subs-h')));
        }"""
    )
    s = _handle_state(page)
    assert float(s["scale"]) == pytest.approx(in_fullscreen)
    # ...while the embedded overlay takes its own limit back at once, not at
    # the next window resize: leaving CSS-only fullscreen fires none.
    assert embedded_h < float(s["stored"]) - 10


def test_a_press_on_the_embedded_handle_stores_nothing(page):
    """It used to store the overlay's current height. With a scale set in
    fullscreen past what the embedded overlay can show, that height is the
    clamped one: the press alone would shrink fullscreen and the burn on the
    next visit."""
    _measure(page, 1280, 800, "16 / 9", fs_mode=False)
    page.evaluate("() => { window.maybeInstallResize(); }")
    r = page.evaluate(
        """() => {
            const h = document.getElementById('preview-subs-resize');
            h.scrollIntoView({block: 'center'});
            const b = h.getBoundingClientRect();
            return {x: b.left + b.width / 2, y: b.top + b.height / 2};
        }"""
    )
    page.mouse.move(r["x"], r["y"])
    page.mouse.down()
    page.mouse.up()
    assert _handle_state(page)["stored"] is None
    assert page.evaluate("document.getElementById('view-preview').getAttribute('data-subs-tuned')") is None


def test_both_subtitle_handles_say_a_double_click_resets(page):
    _measure(page, 1280, 800, "16 / 9", fs_mode=False)
    titles = page.evaluate(
        """() => {
            window.maybeInstallResize();
            return ['preview-subs-resize', 'fs-subs-resize'].map(id => document.getElementById(id).title);
        }"""
    )
    assert titles == ["Drag to resize the subtitles; double-click to reset"] * 2


def test_fullscreen_text_kerns_as_the_burn_does(page):
    """The burn kerns the whole line, pairs with a space included. Firefox
    applies those only when kerning is set explicitly; under `auto` its lines
    run wider and break early in a face that has them. The overlay and the
    talk's line counter both set it."""
    kerning = page.evaluate(
        """() => {
          document.getElementById('view-preview').classList.add('fs-mode');
          const probe = document.createElement('div');
          probe.className = 'talk-probe';
          document.body.appendChild(probe);
          const k = (el) => getComputedStyle(el).fontKerning;
          return [k(document.getElementById('subtitle-overlay')), k(probe)];
        }"""
    )
    assert kerning == ["normal", "normal"]
