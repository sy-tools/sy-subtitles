"""What a phone does that a desktop never does: taps, a portrait screen, and a
screen turned sideways. Run as each phone profile in ci.yml's mobile lane, and
on an emulated iPhone shape in every desktop lane (conftest `phone`)."""

import pytest

from tests.test_preview_spa import (  # noqa: F401 — re-exported fixtures
    SAMPLE_META,
    SAMPLE_META_YT,
    SPA_URL,
    mock_player_js,
    mock_youtube_js,
    server,
    spa_path,
    wire_spa_mocks,
)
from tests.test_spa_share_link import TOKEN

pytestmark = [pytest.mark.e2e, pytest.mark.mobile]

TALK = "2001-01-01_Test-Talk"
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


def _cue_at(pg, sec):
    pg.evaluate("(s) => { previewState.lastSec = null; window._vimeoPlayer._setTime(s); }", sec)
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


def test_the_share_corner_offers_fullscreen_only_where_the_phone_has_it(youtube, server):  # noqa: F811
    _open_share(youtube, server, PORTRAIT)
    native = youtube.evaluate("!!(document.fullscreenEnabled || document.webkitFullscreenEnabled)")
    offered = youtube.evaluate("document.getElementById('view-preview').dataset.shareNative")
    shown = youtube.evaluate("getComputedStyle(document.getElementById('fs-enter')).display")
    assert (offered, shown != "none") == (("off", True) if native else ("none", False))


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
