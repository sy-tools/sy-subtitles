"""What a phone does that a desktop never does: taps, a portrait screen, and a
screen turned sideways. Run as each phone profile in ci.yml's mobile lane, and
on an emulated iPhone shape in every desktop lane (conftest `phone`)."""

import time
from pathlib import Path

import pytest
from playwright.sync_api import TimeoutError as PlaywrightTimeoutError

from tests.test_preview_spa import (  # noqa: F401 — re-exported fixtures
    SAMPLE_META,
    SAMPLE_META_YT,
    SPA_URL,
    TOUCH_FS_EVENT_LOG,
    focus_player_frame,
    mock_player_js,
    mock_youtube_js,
    server,
    spa_path,
    touch_fs_snapshot,
    wire_spa_mocks,
)
from tests.test_spa_share_link import TOKEN, _app_frame, _serve_static_page

pytestmark = [pytest.mark.e2e, pytest.mark.mobile]

TALK = "2001-01-01_Test-Talk"
YT_POLL_MS = 250  # site/js/video_player.js
PORTRAIT, LANDSCAPE = {"width": 390, "height": 844}, {"width": 844, "height": 390}
ORIENTATIONS = [pytest.param(PORTRAIT, id="portrait"), pytest.param(LANDSCAPE, id="landscape")]

BOX = "(sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }"
SIDEWAYS = "document.documentElement.scrollWidth - document.documentElement.clientWidth"


def _page(phone, meta, mock_player_js, mock_youtube_js):  # noqa: F811
    pg = phone.new_page()
    wire_spa_mocks(pg, meta, mock_player_js, mock_youtube_js)
    return pg


@pytest.fixture
def vimeo(phone, mock_player_js, mock_youtube_js):  # noqa: F811
    return _page(phone, SAMPLE_META, mock_player_js, mock_youtube_js)


@pytest.fixture
def youtube(phone, mock_player_js, mock_youtube_js):  # noqa: F811
    return _page(phone, SAMPLE_META_YT, mock_player_js, mock_youtube_js)


def _inside(pg, selector):
    left, top, right, bottom = pg.evaluate(BOX, selector)
    width, height = pg.evaluate("[document.documentElement.clientWidth, innerHeight]")
    return left >= -0.5 and top >= -0.5 and right <= width + 0.5 and bottom <= height + 0.5


def _cue_at(pg, sec, paused_clock=False):
    pg.evaluate("(s) => { previewState.lastSec = null; window._vimeoPlayer._setTime(s); }", sec)
    if paused_clock:
        # The player is polled for its time; two polls, so one surely lands.
        pg.clock.run_for(2 * YT_POLL_MS)
    pg.wait_for_function("(s) => previewState.lastSec === Math.floor(s)", arg=sec)
    return pg.text_content("#subtitle-overlay")


def test_the_phone_is_emulated(vimeo, server):  # noqa: F811
    vimeo.goto(f"{server}{SPA_URL}")
    assert vimeo.evaluate("matchMedia('(pointer: coarse)').matches && !matchMedia('(hover: hover)').matches")
    assert vimeo.evaluate("innerWidth") <= 430


@pytest.mark.parametrize("screen, link", [("preview", "a.preview-link"), ("review", "a[href*='/review/']")])
def test_a_tap_on_the_index_opens_the_talk(vimeo, server, screen, link):  # noqa: F811
    vimeo.goto(f"{server}{SPA_URL}")
    vimeo.wait_for_selector(".talk-item", timeout=10000)
    assert vimeo.evaluate(SIDEWAYS) <= 0, "the index scrolls sideways"
    assert _inside(vimeo, ".talk-item"), "the first talk is not on the screen"
    vimeo.locator(f".talk-item {link}").first.tap()
    vimeo.wait_for_function(f"location.hash.startsWith('#/{screen}/{TALK}')", timeout=10000)
    vimeo.wait_for_selector(f"#view-{screen}.active", timeout=10000)


def test_a_tap_on_the_poster_plays_and_takes_it_away(youtube, server):  # noqa: F811
    youtube.goto(f"{server}{SPA_URL}#/preview/{TALK}/Test-Video")
    youtube.wait_for_selector(".video-poster[data-shaped]", timeout=10000)
    assert youtube.evaluate("window._vimeoPlayer._paused")
    youtube.locator("#view-preview .video-poster").tap()
    youtube.wait_for_function("!document.querySelector('.video-poster')", timeout=3000)
    assert not youtube.evaluate("window._vimeoPlayer._paused")


def test_fullscreen_shows_no_capture_dot_where_there_is_no_keyboard(vimeo, server):  # noqa: F811
    vimeo.goto(f"{server}{SPA_URL}#/preview/{TALK}/Test-Video")
    vimeo.wait_for_function("window._vimeoPlayer && previewState.subtitles && previewState.subtitles.length")
    assert _cue_at(vimeo, 2) == "Перший субтитр"
    vimeo.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
    vimeo.wait_for_function("document.getElementById('view-preview').dataset.touchFs === 'visible'")
    dot = vimeo.locator("#fs-capture-dot")
    vimeo.keyboard.press("m")
    assert dot.get_attribute("data-flash") is not None
    assert dot.is_hidden()
    focus_player_frame(vimeo)
    assert dot.get_attribute("data-keys-away") is not None
    assert dot.is_hidden()


# Chrome on Android takes `hover` from the input devices a phone lists, and a
# phone listing one that hovers answers `(hover: hover)` though a finger is all
# it has (Samsung's are known to).
PHONE_SAYING_IT_HOVERS = """
(() => {
  const real = window.matchMedia.bind(window);
  const hovers = { media: '(hover: hover)', matches: true, addEventListener() {}, removeEventListener() {} };
  window.matchMedia = (q) => (q === '(hover: hover)' ? hovers : real(q));
})();
"""
HOVER_SAYS = [pytest.param(False, id="hover-none"), pytest.param(True, id="says-it-hovers")]
LAYOUTS = [pytest.param("#btn-fullscreen", id="over"), pytest.param("#btn-fullscreen-below", id="below")]
IN_FULLSCREEN = "document.getElementById('view-preview').classList.contains('fs-mode')"


def _overlaps(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def _exit_button_is_offered(pg):
    pg.wait_for_selector("#fs-exit", state="visible", timeout=2000)
    left, top, right, bottom = pg.evaluate(BOX, "#fs-exit")
    assert right - left >= 44 and bottom - top >= 44, (
        f"the exit button is no finger's size: {right - left}x{bottom - top}"
    )
    assert _inside(pg, "#fs-exit"), "the exit button is off the screen"
    subtitle = pg.evaluate(BOX, "#subtitle-overlay")
    assert not _overlaps([left, top, right, bottom], subtitle), f"the exit button covers the subtitle: {subtitle}"


@pytest.mark.parametrize("hovers", HOVER_SAYS)
@pytest.mark.parametrize("layout", LAYOUTS)
def test_a_touch_fullscreen_offers_its_exit_button_and_no_keyboard_dot(youtube, server, layout, hovers):  # noqa: F811
    youtube.add_init_script(TOUCH_FS_EVENT_LOG)
    if hovers:
        youtube.add_init_script(PHONE_SAYING_IT_HOVERS)
    youtube.set_viewport_size(LANDSCAPE)
    youtube.goto(f"{server}{SPA_URL}#/preview/{TALK}/Test-Video")
    youtube.wait_for_function("window._vimeoPlayer && previewState.subtitles && previewState.subtitles.length")
    # The exit button fades after three idle seconds, and a tap on a faded one
    # only brings it back. Real time is not the test's to spend: WebKit has
    # taken over two seconds to deliver a single tap, so the clock is paused.
    youtube.clock.install()
    youtube.clock.pause_at(youtube.evaluate("Date.now()"))
    youtube.locator(layout).tap()
    youtube.wait_for_function(IN_FULLSCREEN)
    entered = time.monotonic()
    assert _cue_at(youtube, 2, paused_clock=True) == "Перший субтитр"
    _exit_button_is_offered(youtube)
    assert youtube.evaluate("document.getElementById('fs-idle-shield').dataset.state || 'off'") == "off", (
        "a shield lies over the player, taking the finger's taps meant for it"
    )
    focus_player_frame(youtube)
    assert youtube.locator("#fs-capture-dot").is_hidden(), "the keyboard's dot shows where there is no keyboard"
    before_tap = touch_fs_snapshot(youtube)
    tapped_after = time.monotonic() - entered
    youtube.locator("#fs-exit").tap()
    try:
        youtube.wait_for_function(f"!({IN_FULLSCREEN})", timeout=2000)
    except PlaywrightTimeoutError:
        pytest.fail(
            f"the exit tap {tapped_after:.2f}s into fullscreen did not leave it; "
            f"before the tap: {before_tap}; after: {touch_fs_snapshot(youtube)}"
        )


@pytest.mark.parametrize("hovers", HOVER_SAYS)
@pytest.mark.parametrize("query", [pytest.param("", id="over"), pytest.param("u=1", id="below")])
def test_a_share_link_in_the_browser_s_fullscreen_offers_its_exit_button(youtube, server, query, hovers):  # noqa: F811
    if hovers:
        youtube.add_init_script(PHONE_SAYING_IT_HOVERS)
    _open_share(youtube, server, LANDSCAPE, query)
    if youtube.evaluate(SHARE_NATIVE) != "off":
        pytest.skip("this browser offers no fullscreen to a page: the share link's tip stands in for it")
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_function(f"{SHARE_NATIVE} === 'on'", timeout=2000)
    assert _cue_at(youtube, 2) == "Перший субтитр"
    _exit_button_is_offered(youtube)
    youtube.locator("#fs-exit").tap()
    youtube.wait_for_function(f"{SHARE_NATIVE} === 'off'", timeout=2000)


def _open_share(pg, server, size, query=""):  # noqa: F811
    pg.set_viewport_size(size)
    pg.goto(f"{server}{SPA_URL}#/s/{TOKEN}" + (f"?{query}" if query else ""))
    pg.wait_for_function("window._vimeoPlayer && document.querySelector('#view-preview.active[data-share]')")
    pg.wait_for_function("!!(window.previewState && previewState.subtitles && previewState.subtitles.length)")


@pytest.mark.parametrize("size", ORIENTATIONS)
def test_a_share_link_shows_the_video_and_its_subtitles_on_the_screen(youtube, server, size):  # noqa: F811
    _open_share(youtube, server, size)
    assert _cue_at(youtube, 2) == "Перший субтитр"
    assert youtube.evaluate(SIDEWAYS) <= 0, "the shared video scrolls sideways"
    assert _inside(youtube, "#view-preview .video-wrap"), "the video runs off the screen"
    assert _inside(youtube, "#subtitle-overlay"), "the subtitle runs off the screen"


@pytest.mark.parametrize("size", ORIENTATIONS)
def test_a_share_link_with_subtitles_below_keeps_the_band_on_the_screen(youtube, server, size):  # noqa: F811
    _open_share(youtube, server, size, "u=1")
    assert youtube.evaluate("document.getElementById('view-preview').getAttribute('data-fs-layout')") == "below"
    assert _cue_at(youtube, 2) == "Перший субтитр"
    assert youtube.evaluate(SIDEWAYS) <= 0, "the shared video scrolls sideways"
    video, band = (youtube.evaluate(BOX, s) for s in ("#view-preview .video-wrap", "#subtitle-overlay"))
    assert _inside(youtube, "#subtitle-overlay"), "the band runs off the screen"
    assert band[1] >= video[3] - 0.5, f"the band is not under the video: video {video}, band {band}"


def test_the_share_corner_offers_fullscreen_or_else_the_tip(youtube, server):  # noqa: F811
    _open_share(youtube, server, PORTRAIT)
    native = youtube.evaluate("!!(document.fullscreenEnabled || document.webkitFullscreenEnabled)")
    offered = youtube.evaluate("document.getElementById('view-preview').dataset.shareNative")
    shown = youtube.evaluate("getComputedStyle(document.getElementById('fs-enter')).display")
    assert (offered, shown != "none") == ("off" if native else "tip", True)


# An iPhone's browsers give a page no Fullscreen API; Playwright's WebKit has
# one, so it is taken away to reach the iPhone's path.
NO_FULLSCREEN = """
for (const name of ['fullscreenEnabled', 'webkitFullscreenEnabled']) {
  Object.defineProperty(Document.prototype, name, { configurable: true, get: () => false });
}
"""
HOME_SCREEN_APP = "Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, get: () => true });"
SHARE_NATIVE = "document.getElementById('view-preview').dataset.shareNative"


@pytest.mark.parametrize("size", ORIENTATIONS)
def test_without_fullscreen_the_corner_opens_a_tip_on_filling_the_screen(youtube, server, size):  # noqa: F811
    youtube.add_init_script("localStorage.setItem('sy_lang', 'uk')")
    youtube.add_init_script(NO_FULLSCREEN)
    _open_share(youtube, server, size)
    assert youtube.evaluate(SHARE_NATIVE) == "tip"
    assert not youtube.is_visible("#share-tip")
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="visible", timeout=2000)
    assert youtube.get_attribute("#fs-enter", "aria-expanded") == "true"
    assert _inside(youtube, "#share-tip"), "the tip runs off the screen"
    text = youtube.text_content("#share-tip").replace("\u00a0", " ")
    # Safari's own menu items, as they are named on the phone: a swipe on the
    # page never reaches Safari, the player takes it as a seek and the band
    # below as a resize of the subtitles.
    for item in ("«Сховати панель інструментів»", "«Поширити»", "«На Початковий екран»"):
        assert item in text, text
    assert "проведіть" not in text, text
    assert "Відкрийте посилання в Safari" in text, text
    assert text.count("Safari") == 1, text
    youtube.locator("#share-tip-close").tap()
    youtube.wait_for_selector("#share-tip", state="hidden", timeout=2000)
    assert youtube.get_attribute("#fs-enter", "aria-expanded") == "false"


def test_the_tip_closes_at_a_touch_elsewhere_and_a_second_press(youtube, server):  # noqa: F811
    youtube.add_init_script(NO_FULLSCREEN)
    _open_share(youtube, server, LANDSCAPE)
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="visible", timeout=2000)
    youtube.locator("#share-tip").tap()
    assert youtube.is_visible("#share-tip"), "a touch on the tip itself closed it"
    youtube.touchscreen.tap(60, 300)
    youtube.wait_for_selector("#share-tip", state="hidden", timeout=2000)
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="visible", timeout=2000)
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="hidden", timeout=2000)


def test_the_tip_speaks_english_too(youtube, server):  # noqa: F811
    youtube.add_init_script("localStorage.setItem('sy_lang', 'en')")
    youtube.add_init_script(NO_FULLSCREEN)
    _open_share(youtube, server, LANDSCAPE)
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="visible", timeout=2000)
    text = youtube.text_content("#share-tip").replace("\u00a0", " ")
    for item in ("\u201cHide Toolbar\u201d", "\u201cShare\u201d", "\u201cAdd to Home Screen\u201d"):
        assert item in text, text
    assert text.count("Safari") == 1, text


# Longer than the page waits for a resize to settle before it judges it.
SETTLED_MS = 700


def _open_tip(pg, server, size):  # noqa: F811
    pg.add_init_script(NO_FULLSCREEN)
    _open_share(pg, server, size)
    pg.locator("#fs-enter").tap()
    pg.wait_for_selector("#share-tip", state="visible", timeout=2000)


def test_the_tip_closes_once_safari_hides_its_bars(youtube, server):  # noqa: F811
    _open_tip(youtube, server, {"width": 390, "height": 699})
    youtube.set_viewport_size({"width": 390, "height": 739})
    youtube.wait_for_selector("#share-tip", state="hidden", timeout=2000)
    assert youtube.get_attribute("#fs-enter", "aria-expanded") == "false"


@pytest.mark.parametrize(
    "before, after",
    [
        pytest.param({"width": 390, "height": 699}, {"width": 844, "height": 340}, id="turned-sideways"),
        pytest.param({"width": 844, "height": 340}, {"width": 390, "height": 699}, id="turned-upright"),
        pytest.param({"width": 390, "height": 739}, {"width": 390, "height": 699}, id="bars-back"),
    ],
)
def test_the_tip_stays_when_the_phone_turns_or_the_bars_come_back(youtube, server, before, after):  # noqa: F811
    _open_tip(youtube, server, before)
    youtube.set_viewport_size(after)
    youtube.wait_for_timeout(SETTLED_MS)
    assert youtube.is_visible("#share-tip")


GLYPHS = """() => [...document.querySelectorAll('#share-tip .share-tip__glyph')].map((g) => {
  const line = parseFloat(getComputedStyle(g.parentElement).lineHeight);
  return {hidden: g.getAttribute('aria-hidden'), svg: !!g.querySelector('svg'),
          height: g.getBoundingClientRect().height, line};
})"""


def test_the_tip_shows_safaris_buttons_in_its_sentences_hidden_from_a_screen_reader(youtube, server):  # noqa: F811
    youtube.add_init_script(NO_FULLSCREEN)
    _open_share(youtube, server, PORTRAIT)
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="visible", timeout=2000)
    glyphs = youtube.evaluate(GLYPHS)
    assert len(glyphs) == 3, glyphs
    for g in glyphs:
        assert g["hidden"] == "true" and g["svg"], g
        assert g["height"] <= g["line"] + 0.5, f"a glyph is taller than its line: {g}"


# An iPhone's screen, both ways up, the smallest turned sideways included: the
# whole tip is read without scrolling inside it.
TIP_SCREENS = [
    pytest.param({"width": 390, "height": 664}, id="portrait"),
    pytest.param({"width": 844, "height": 340}, id="landscape"),
    pytest.param({"width": 667, "height": 320}, id="landscape-small"),
]
TIP_SCROLLS = "(() => { const t = document.getElementById('share-tip'); return t.scrollHeight - t.clientHeight; })()"


@pytest.mark.parametrize("lang", ["uk", "en"])
@pytest.mark.parametrize("size", TIP_SCREENS)
def test_the_whole_tip_is_on_the_screen_without_scrolling(youtube, server, size, lang):  # noqa: F811
    youtube.add_init_script(f"localStorage.setItem('sy_lang', '{lang}')")
    youtube.add_init_script(NO_FULLSCREEN)
    _open_share(youtube, server, size)
    youtube.locator("#fs-enter").tap()
    youtube.wait_for_selector("#share-tip", state="visible", timeout=2000)
    assert _inside(youtube, "#share-tip"), "the tip runs off the screen"
    assert youtube.evaluate(TIP_SCROLLS) <= 0, "the tip scrolls within itself"
    tip, corner = (youtube.evaluate(BOX, s) for s in ("#share-tip", "#fs-enter"))
    overlap = min(tip[2], corner[2]) > max(tip[0], corner[0]) and min(tip[3], corner[3]) > max(tip[1], corner[1])
    assert not overlap, f"the tip covers the button it hangs from: tip {tip}, button {corner}"


def test_a_home_screen_app_is_offered_no_tip(youtube, server):  # noqa: F811
    youtube.add_init_script(NO_FULLSCREEN + HOME_SCREEN_APP)
    _open_share(youtube, server, LANDSCAPE)
    assert youtube.evaluate(SHARE_NATIVE) == "none"
    assert youtube.evaluate("getComputedStyle(document.getElementById('fs-enter')).display") == "none"


# Safari hides its bars only when the top page scrolls, so the top page is as
# tall as the screen with the bars away (100lvh: emulation has no bars, so here
# that is the window) and is free to scroll; the app inside the frame is not,
# so a swipe on it is the page's. The frame itself stays fixed over the window.
PAGE_SCROLLS = """() => {
  const root = getComputedStyle(document.documentElement), body = getComputedStyle(document.body);
  return {overflow: [root.overflowY, body.overflowY], height: document.documentElement.scrollHeight,
          window: innerHeight};
}"""
FRAME_PINNED = "getComputedStyle(document.querySelector('iframe')).position"


def _page_lets_the_bars_go(pg):
    got = pg.evaluate(PAGE_SCROLLS)
    assert "hidden" not in got["overflow"], got
    assert got["height"] == got["window"], got
    assert pg.evaluate(FRAME_PINNED) == "fixed"


def _frame_keeps_no_scroll_of_its_own(app):
    assert app.evaluate("getComputedStyle(document.documentElement).overflowY") == "hidden"
    assert app.evaluate("document.documentElement.scrollHeight <= innerHeight")


@pytest.mark.parametrize("size", ORIENTATIONS)
def test_the_share_page_lets_a_swipe_scroll_the_browser_s_bars_away(youtube, server, size):  # noqa: F811
    _serve_static_page(youtube, server)
    youtube.set_viewport_size(size)
    youtube.goto(f"{server}/s/{TOKEN}/")
    app = _app_frame(youtube)
    app.wait_for_function("document.querySelector('#view-preview.active[data-share]')")
    _page_lets_the_bars_go(youtube)
    _frame_keeps_no_scroll_of_its_own(app)


def test_the_not_found_page_lets_a_swipe_scroll_the_browser_s_bars_away(youtube, server):  # noqa: F811
    body = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    youtube.route(
        f"{server}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=404, content_type="text/html; charset=utf-8", body=body),
    )
    youtube.set_viewport_size(LANDSCAPE)
    youtube.goto(f"{server}/s/{TOKEN}/")
    app = _app_frame(youtube)
    app.wait_for_function("document.querySelector('#view-preview.active[data-share]')")
    _page_lets_the_bars_go(youtube)
    _frame_keeps_no_scroll_of_its_own(app)


def test_the_app_opened_at_its_share_route_lets_a_swipe_scroll_the_bars_away(youtube, server):  # noqa: F811
    _open_share(youtube, server, LANDSCAPE)
    got = youtube.evaluate(PAGE_SCROLLS)
    assert "hidden" not in got["overflow"], got
    assert got["height"] == got["window"], got
    assert youtube.evaluate("getComputedStyle(document.getElementById('view-preview')).position") == "fixed"


@pytest.mark.parametrize("menu", ["export", "share"])
def test_a_header_menu_opens_inside_the_screen(youtube, server, menu):  # noqa: F811
    youtube.goto(f"{server}{SPA_URL}#/preview/{TALK}/Test-Video")
    youtube.wait_for_function("window._vimeoPlayer && previewState.subtitles && previewState.subtitles.length")
    youtube.locator(f"#btn-{menu}").tap()
    youtube.wait_for_selector(f"#{menu}-menu", state="visible", timeout=2000)
    box = youtube.evaluate(BOX, f"#{menu}-menu")
    assert _inside(youtube, f"#{menu}-menu"), f"the {menu} menu runs off the screen: {box}"


# The header's row wraps differently at each width, language and session, so a
# menu that fits one phone can run off another: every common size, upright and
# sideways.
PHONE_SIZES = [
    pytest.param({"width": w, "height": h}, id=f"{w}x{h}")
    for w, h in [(320, 568), (360, 800), (375, 667), (390, 844), (412, 915), (430, 932), (844, 390), (915, 412)]
]
# What a session with write access hides, without one: the signed-out twins.
SIGNED_IN_LOOK = (
    "document.querySelectorAll('[data-gh-hide], #btn-preview-editor').forEach((b) => { b.style.display = 'none'; })"
)
# Where the menu and its caret are, against the button it came out of. The
# caret is a square rotated in the menu's top border, `right` in from the
# menu's padding box.
MENU_AND_CARET = """(name) => {
  const el = document.getElementById(name + '-menu');
  const menu = el.getBoundingClientRect();
  const button = document.getElementById('btn-' + name).getBoundingClientRect();
  const caret = getComputedStyle(el, '::before');
  const centre = menu.right - parseFloat(getComputedStyle(el).borderRightWidth)
    - parseFloat(caret.right) - parseFloat(caret.width) / 2;
  return {left: menu.left, right: menu.right, screen: document.documentElement.clientWidth,
          caret: centre, button_left: button.left, button_right: button.right};
}"""


@pytest.mark.parametrize("signed_in", [False, True], ids=["signed-out", "signed-in"])
@pytest.mark.parametrize("lang", ["en", "uk"])
@pytest.mark.parametrize("size", PHONE_SIZES)
def test_the_header_menus_open_inside_the_screen_at_every_phone_size(youtube, server, size, lang, signed_in):  # noqa: F811
    youtube.add_init_script(f"localStorage.setItem('sy_lang', '{lang}')")
    youtube.set_viewport_size(size)
    youtube.goto(f"{server}{SPA_URL}#/preview/{TALK}/Test-Video")
    youtube.wait_for_function("window._vimeoPlayer && previewState.subtitles && previewState.subtitles.length")
    if signed_in:
        youtube.evaluate(SIGNED_IN_LOOK)
    for menu in ("export", "share"):
        youtube.locator(f"#btn-{menu}").tap()
        youtube.wait_for_selector(f"#{menu}-menu", state="visible", timeout=2000)
        at = youtube.evaluate(MENU_AND_CARET, menu)
        assert at["left"] >= -0.5 and at["right"] <= at["screen"] + 0.5, f"the {menu} menu runs off the screen: {at}"
        assert at["button_left"] <= at["caret"] <= at["button_right"], f"the {menu} menu's caret left its button: {at}"
        if menu == "export":
            # Where the icons wrap apart, the open menu lies over the share icon.
            youtube.locator("#btn-export").tap()
    youtube.locator("#share-time").tap()
    assert youtube.is_checked("#share-time")
