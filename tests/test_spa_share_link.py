"""A share link (#/s/<token>): one video, fullscreen, nothing else — opened by
anyone who has the link (js/share_link.js, tools/share_pages.py)."""

import json
import re
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from tests.test_preview_spa import (  # noqa: F401 — fixtures
    GATE_TEST_HASH,
    MOCK_TREE,
    focus_player_frame,
    keys_away_ringed,
    mock_player_js,
    mock_youtube_js,
    overlay_at,
    page,
    server,
    spa_path,
)
from tools import share_pages
from tools.vimeo_codec import encode_video_ref

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
VIDEO = "Test-Video"
TOKEN = share_pages.share_token(TALK, VIDEO)
YT = pytest.mark.parametrize("page", ["youtube"], indirect=True)
TREE_EN = dict(MOCK_TREE, tree=MOCK_TREE["tree"] + [{"path": f"talks/{TALK}/{VIDEO}/final/en.srt", "type": "blob"}])


def _open(pg, base, query="", wait_subs=True):
    pg.goto(f"{base}/index.html#/s/{TOKEN}" + (f"?{query}" if query else ""))
    pg.wait_for_function("() => window._vimeoPlayer && document.querySelector('#view-preview.active[data-share]')")
    if wait_subs:
        pg.wait_for_function("() => !!(window.previewState && previewState.subtitles && previewState.subtitles.length)")


def _app_frame(pg):
    pg.wait_for_selector("iframe")
    pg.wait_for_function("() => document.querySelector('iframe').contentWindow.location.hash.startsWith('#/s/')")
    return next(f for f in pg.frames if f != pg.main_frame and "#/s/" in f.url)


def _fills_the_window(pg):
    return pg.evaluate(
        "(() => { const r = document.querySelector('iframe').getBoundingClientRect();"
        " return r.left === 0 && r.top === 0 && r.width === innerWidth && r.height === innerHeight; })()"
    )


def _shown(pg, selector):
    return pg.evaluate(
        "(sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; }",
        selector,
    )


def _enc_branch(pg, name):
    return pg.evaluate("(n) => ShareLink.encodeBranch(n)", name)


def _route_trees(pg, by_ref):
    asked = []

    def handle(route):
        m = re.search(r"/git/trees/(.+)\?recursive=1$", route.request.url)
        ref = m.group(1) if m else ""
        asked.append(ref)
        body = by_ref.get(ref)
        if body is None:
            route.fulfill(status=404, content_type="application/json", body='{"message":"Not Found"}')
        else:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

    pg.route("**/api.github.com/**/git/trees/**", handle)
    return asked


@YT
@pytest.mark.mobile
def test_the_link_opens_the_video_fullscreen_with_its_subtitles(server, page):  # noqa: F811
    _open(page, server)
    assert page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")
    assert page.evaluate("document.getElementById('view-preview').getAttribute('data-fs-layout')") is None
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
@pytest.mark.mobile
def test_nothing_but_the_player_is_on_the_page(server, page):  # noqa: F811
    _open(page, server)
    for sel in ("#freshness-bar", "#view-preview .header", ".preview-list", "#talk-nav", ".controls"):
        assert not _shown(page, sel), sel


@YT
def test_the_link_needs_no_passphrase(server, page):  # noqa: F811
    page.add_init_script(f"window.__SY_GATE_HASH = '{GATE_TEST_HASH}';")
    _open(page, server)
    assert not _shown(page, "#sy-gate-input")
    assert page.evaluate("location.hash") == f"#/s/{TOKEN}"


@YT
@pytest.mark.mobile
def test_subtitles_below_the_video(server, page):  # noqa: F811
    _open(page, server, "u=1")
    assert page.evaluate("document.getElementById('view-preview').getAttribute('data-fs-layout')") == "below"
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
@pytest.mark.mobile
def test_the_language_the_link_names(server, page):  # noqa: F811
    _route_trees(page, {"main": TREE_EN})
    _open(page, server, "l=en")
    assert overlay_at(page, 2) == "First subtitle block"


@YT
@pytest.mark.mobile
def test_the_link_starts_at_its_moment(server, page):  # noqa: F811
    _open(page, server, "t=7")
    page.wait_for_function("() => window._vimeoPlayer._currentTime === 7")


@YT
@pytest.mark.mobile
def test_the_subtitle_size_the_link_names(server, page):  # noqa: F811
    _open(page, server, "z=1.5")
    assert page.evaluate("document.documentElement.style.getPropertyValue('--preview-subs-scale')") == "1.5"


@YT
@pytest.mark.mobile
def test_the_size_below_the_video_is_not_kept_as_this_device_s(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy.fs_below_scale', '1.2')")
    _open(page, server, "u=1&z=0.8")
    assert page.evaluate("document.documentElement.style.getPropertyValue('--fs-below-scale')") == "0.8"
    assert page.evaluate("localStorage.getItem('sy.fs_below_scale')") == "1.2"


@YT
def test_the_size_can_still_be_changed_by_dragging(server, page):  # noqa: F811
    _open(page, server, "z=1.5")
    overlay_at(page, 2)
    box = page.locator("#fs-subs-resize").bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, y - 40)
    page.mouse.move(x, y - 80)
    page.mouse.up()
    scale = float(page.evaluate("document.documentElement.style.getPropertyValue('--preview-subs-scale')"))
    assert scale > 1.5


def _deployed_copy(pg, body, lang="uk"):
    """What tools/share_pages.py writes for the app."""
    pg.route(f"**/shared/{TOKEN}.{lang}.json", lambda route: route.fulfill(content_type="application/json", body=body))


def _api_calls(pg):
    asked = []
    pg.on("request", lambda r: asked.append(r.url) if urlsplit(r.url).hostname == "api.github.com" else None)
    return asked


COPY = {
    "talk": TALK,
    "video": VIDEO,
    "title": "Test Talk",
    "ref": encode_video_ref("https://www.youtube.com/watch?v=AbCdEfGhIjK"),
    "srt": "1\n00:00:01,000 --> 00:00:04,000\nСубтитр із деплою\n",
}


@YT
@pytest.mark.mobile
def test_the_link_opens_without_asking_github_s_api(server, page):  # noqa: F811
    # An address gets 60 answers an hour from it without a sign-in, and a phone
    # carrier puts many people behind one address.
    api = _api_calls(page)
    _deployed_copy(page, json.dumps(COPY))
    _open(page, server)
    assert overlay_at(page, 2) == "Субтитр із деплою"
    assert page.evaluate("[previewState.talkId, previewState.videoSlug]") == [f"share:{TALK}", VIDEO]
    assert api == []


@YT
def test_a_corrected_copy_is_not_held_back_by_the_browser_s_cache(server, page):  # noqa: F811
    # Pages lets a browser keep any file for ten minutes without asking.
    page.add_init_script("""const real = window.fetch;
        window.__asked = [];
        window.fetch = (url, init) => { __asked.push([String(url), init && init.cache]); return real(url, init); };""")
    _deployed_copy(page, json.dumps(COPY))
    _open(page, server)
    assert overlay_at(page, 2) == "Субтитр із деплою"
    assert page.evaluate("__asked.filter(([url]) => url.startsWith('shared/'))") == [
        [f"shared/{TOKEN}.uk.json", "no-cache"]
    ]


@YT
@pytest.mark.parametrize(
    "body",
    ["<!DOCTYPE html>", json.dumps(dict(COPY, ref="yt1.damaged")), json.dumps({"talk": TALK})],
    ids=["not-json", "bad-ref", "half-a-file"],
)
def test_a_copy_that_cannot_be_read_is_passed_over(server, page, body):  # noqa: F811
    _deployed_copy(page, body)
    _open(page, server)
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
def test_a_copy_lost_once_on_the_way_is_asked_for_again(server, page):  # noqa: F811
    lost = []
    api = _api_calls(page)

    def lose_the_first(route):
        if lost:
            route.fulfill(json=COPY)
        else:
            lost.append(route.request.url)
            route.abort()

    page.route(f"**/shared/{TOKEN}.uk.json", lose_the_first)
    _open(page, server)
    assert overlay_at(page, 2) == "Субтитр із деплою"
    assert len(lost) == 1 and api == []


@YT
def test_a_copy_that_does_not_get_through_is_passed_over(server, page):  # noqa: F811
    # Offline by its own word, the page does not wait to ask again.
    page.add_init_script("Object.defineProperty(navigator, 'onLine', { value: false })")
    page.route(f"**/shared/{TOKEN}.uk.json", lambda route: route.abort())
    _open(page, server)
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
def test_a_copy_that_never_comes_is_given_up(server, page):  # noqa: F811
    page.route(f"**/shared/{TOKEN}.uk.json", lambda route: None)
    page.clock.install()
    with page.expect_request("**/shared/*.json"):
        page.goto(f"{server}/index.html#/s/{TOKEN}")
    page.clock.fast_forward(8_000)
    page.wait_for_function("() => ((previewState || {}).subtitles || []).length")
    assert page.evaluate("previewState.subtitles[0].text") == "Перший субтитр"


@YT
def test_a_branch_is_never_answered_with_the_deployed_copy(server, page):  # noqa: F811
    _deployed_copy(page, json.dumps(COPY))
    _route_trees(page, {"feat/x": dict(MOCK_TREE, sha="f" * 40), "main": MOCK_TREE})
    page.goto(f"{server}/index.html")
    _open(page, server, f"b={_enc_branch(page, 'feat/x')}")
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
def test_the_text_on_the_shared_branch(server, page):  # noqa: F811
    feat = dict(MOCK_TREE, sha="f" * 40)
    asked = _route_trees(page, {"feat/x": feat, "main": MOCK_TREE})
    srt_urls = []
    page.on("request", lambda r: srt_urls.append(r.url) if r.url.endswith(".srt") else None)
    page.goto(f"{server}/index.html")
    enc = _enc_branch(page, "feat/x")
    _open(page, server, f"b={enc}")
    assert asked[-1] == "feat/x"
    assert any(f"/{'f' * 40}/talks/{TALK}/{VIDEO}/final/uk.srt" in u for u in srt_urls), srt_urls


@YT
def test_a_branch_merged_and_gone_falls_back_to_main(server, page):  # noqa: F811
    asked = _route_trees(page, {"main": MOCK_TREE})
    page.goto(f"{server}/index.html")
    enc = _enc_branch(page, "feat/gone")
    _open(page, server, f"b={enc}")
    assert asked[-2:] == ["feat/gone", "main"]
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
@pytest.mark.parametrize("ref", ["f" * 40, "refs/pull/1/head"])
def test_a_link_naming_a_commit_or_a_pull_ref_shows_main(server, page, ref):  # noqa: F811
    asked = _route_trees(page, {ref: dict(MOCK_TREE, sha="f" * 40), "main": MOCK_TREE})
    page.goto(f"{server}/index.html")
    enc = _enc_branch(page, ref)
    _open(page, server, f"b={enc}")
    assert ref not in asked
    assert asked[-1] == "main"
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
def test_edits_kept_on_this_device_are_not_shown(server, page):  # noqa: F811
    page.add_init_script(
        f"localStorage.setItem('srt_edits_{TALK}_{VIDEO}_uk', JSON.stringify({{'0': 'Локальна правка'}}))"
    )
    _open(page, server)
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
@pytest.mark.mobile
def test_an_unknown_link_says_it_is_looking_then_that_it_is_missing(server, page):  # noqa: F811
    held = []
    page.route("**/api.github.com/**/git/trees/**", lambda route: held.append(route))
    page.goto(f"{server}/index.html#/s/0000000000")
    page.wait_for_selector('#share-note[data-state="loading"]', state="visible")

    page.unroute("**/api.github.com/**/git/trees/**")
    for route in held:
        route.fallback()
    page.wait_for_selector('#share-note[data-state="missing"]', state="visible")


@YT
def test_fullscreen_cannot_be_left(server, page):  # noqa: F811
    _open(page, server)
    page.keyboard.press("Escape")
    page.keyboard.press("f")
    page.wait_for_timeout(100)
    page.evaluate("document.getElementById('fs-enter').click()")
    page.wait_for_timeout(100)
    assert page.evaluate("document.getElementById('view-preview').classList.contains('fs-mode')")
    assert page.evaluate("document.getElementById('view-preview').getAttribute('data-fs-layout')") is None


@YT
def test_the_corner_offers_the_browser_s_own_fullscreen(server, page):  # noqa: F811
    _open(page, server)
    assert page.evaluate("document.getElementById('view-preview').dataset.shareNative") == "off"
    assert page.evaluate("getComputedStyle(document.getElementById('fs-enter')).display") == "flex"
    assert page.evaluate("getComputedStyle(document.getElementById('fs-exit')).display") == "none"


@YT
def test_the_note_hides_the_empty_player_s_glyph(server, page):  # noqa: F811
    page.goto(f"{server}/index.html#/s/0000000000")
    page.wait_for_selector("#share-note", state="visible")
    glyph = "getComputedStyle(document.querySelector('#view-preview .video-wrap'), '::after').content"
    assert page.evaluate(glyph) == "none"


@YT
def test_the_mark_key_does_nothing(server, page):  # noqa: F811
    _open(page, server)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    overlay_at(page, 2)
    page.keyboard.press("m")
    page.wait_for_timeout(100)
    assert errors == []
    assert not page.evaluate("!!document.querySelector('.cell-text, #marker-list li')")


@YT
def test_the_capture_dot_never_shows_even_while_the_player_holds_the_keys(server, page):  # noqa: F811
    _open(page, server)
    assert page.evaluate("matchMedia('(hover: hover)').matches")
    focus_player_frame(page)
    dot = page.locator("#fs-capture-dot")
    keys_away_ringed(page)
    assert dot.is_hidden()


@YT
@pytest.mark.mobile
def test_the_static_page_shows_the_app_with_its_choices_at_its_own_address(server, page):  # noqa: F811
    sp = share_pages.SharePage(TOKEN, TALK, VIDEO, "Test Talk", "01.01.2001", "")
    body = share_pages.page_html(sp, f"{server}/")
    page.route(
        f"{server}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=200, content_type="text/html; charset=utf-8", body=body),
    )
    page.goto(f"{server}/s/{TOKEN}/?l=en&u=1")
    app = _app_frame(page)
    app.wait_for_function("() => document.querySelector('#view-preview.active[data-share]')")
    assert app.evaluate("location.pathname + location.hash") == f"/#/s/{TOKEN}?l=en&u=1"
    # The address stays the one with a card, so passing it on from the
    # browser passes the card on too.
    assert page.evaluate("location.pathname + location.search") == f"/s/{TOKEN}/?l=en&u=1"
    assert _fills_the_window(page)


@YT
def test_the_app_inside_the_static_page_can_still_go_fullscreen(server, page):  # noqa: F811
    sp = share_pages.SharePage(TOKEN, TALK, VIDEO, "Test Talk", "01.01.2001", "")
    body = share_pages.page_html(sp, f"{server}/")
    page.route(
        f"{server}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=200, content_type="text/html; charset=utf-8", body=body),
    )
    page.goto(f"{server}/s/{TOKEN}/")
    app = _app_frame(page)
    app.wait_for_function("() => document.querySelector('#view-preview.active[data-share]')")
    assert app.evaluate("document.fullscreenEnabled")
    assert app.evaluate("document.getElementById('view-preview').dataset.shareNative") == "off"
    app.evaluate("document.getElementById('fs-enter').click()")
    app.wait_for_function("() => document.getElementById('view-preview').dataset.shareNative === 'on'")


def _serve_static_page(pg, base):
    sp = share_pages.SharePage(TOKEN, TALK, VIDEO, "Test Talk", "01.01.2001", "")
    body = share_pages.page_html(sp, f"{base}/")
    pg.route(
        f"{base}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=200, content_type="text/html; charset=utf-8", body=body),
    )


@YT
def test_keys_reach_the_app_inside_the_static_page(server, page):  # noqa: F811
    _serve_static_page(page, server)
    page.goto(f"{server}/s/{TOKEN}/")
    app = _app_frame(page)
    app.wait_for_function("() => window._vimeoPlayer && document.querySelector('#view-preview.active[data-share]')")
    # A seek steps from the time the overlay loop last read, which it reads only once the player is ready.
    app.wait_for_function("() => previewState.player && typeof previewState.lastSec === 'number'")
    page.keyboard.press("ArrowRight")
    app.wait_for_function("() => _vimeoPlayer.getCurrentTime() >= 5")


# The bands a phone leaves around the page (the notch, in landscape) are the
# page's own background: the colour of the player's surfaces, as in the app.
@YT
@pytest.mark.parametrize(
    "scheme, query, expected",
    [
        ("light", "", "rgb(240, 233, 215)"),
        ("dark", "", "rgb(30, 26, 20)"),
        ("light", "?c=d", "rgb(30, 26, 20)"),
        ("dark", "?c=l", "rgb(240, 233, 215)"),
    ],
)
def test_the_static_page_s_background_is_the_player_surface_of_the_link_s_theme(
    server,  # noqa: F811
    page,  # noqa: F811
    scheme,
    query,
    expected,
):
    page.emulate_media(color_scheme=scheme)
    _serve_static_page(page, server)
    page.goto(f"{server}/s/{TOKEN}/{query}")
    page.wait_for_function("() => getComputedStyle(document.documentElement).backgroundColor !== 'rgba(0, 0, 0, 0)'")
    assert page.evaluate("getComputedStyle(document.documentElement).backgroundColor") == expected
    if query:
        want = "dark" if query == "?c=d" else "light"
        _app_frame(page).wait_for_function(f"() => document.documentElement.getAttribute('data-theme') === '{want}'")


@YT
def test_the_not_found_page_s_frame_is_named_and_painted(server, page):  # noqa: F811
    page.emulate_media(color_scheme="light")
    body = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    page.route(
        f"{server}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=404, content_type="text/html; charset=utf-8", body=body),
    )
    page.goto(f"{server}/s/{TOKEN}/?c=d")
    _app_frame(page)
    assert page.evaluate("document.querySelector('iframe').title")
    page.wait_for_function("() => getComputedStyle(document.documentElement).backgroundColor === 'rgb(30, 26, 20)'")


@YT
def test_the_not_found_page_shows_a_link_with_no_static_page(server, page):  # noqa: F811
    body = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    page.route(
        f"{server}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=404, content_type="text/html; charset=utf-8", body=body),
    )
    page.goto(f"{server}/s/{TOKEN}/?t=7")
    app = _app_frame(page)
    app.wait_for_function("() => document.querySelector('#view-preview.active[data-share]')")
    assert app.evaluate("location.pathname + location.hash") == f"/#/s/{TOKEN}?t=7"
    assert page.evaluate("location.pathname + location.search") == f"/s/{TOKEN}/?t=7"
    assert _fills_the_window(page)


def _serve_wrapper(pg, base, wrapper):
    if wrapper == "static":
        _serve_static_page(pg, base)
        return
    body = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    pg.route(
        f"{base}/s/{TOKEN}/**",
        lambda route: route.fulfill(status=404, content_type="text/html; charset=utf-8", body=body),
    )


IOS_HOME_SCREEN_APP = "Object.defineProperty(navigator, 'standalone', {value: true, configurable: true});"


@YT
@pytest.mark.parametrize("wrapper", ["static", "not-found"])
@pytest.mark.parametrize(
    "app, later",
    [(True, f"#/s/{TOKEN}?l=en"), (False, f"#/s/{TOKEN}?t=7&l=en")],
    ids=["home-screen-app", "browser"],
)
def test_a_home_screen_icon_starts_at_the_link_s_moment_once_then_where_the_viewer_left_off(
    server,  # noqa: F811
    page,  # noqa: F811
    wrapper,
    app,
    later,
):
    if app:
        page.add_init_script(IOS_HOME_SCREEN_APP)
    _serve_wrapper(page, server, wrapper)
    page.goto(f"{server}/s/{TOKEN}/?t=7&l=en")
    assert _app_frame(page).evaluate("location.hash") == f"#/s/{TOKEN}?t=7&l=en"
    page.goto(f"{server}/s/{TOKEN}/?t=7&l=en")
    assert _app_frame(page).evaluate("location.hash") == later


@YT
def test_the_not_found_page_s_home_screen_icon_is_the_app_s(server, page):  # noqa: F811
    _serve_wrapper(page, server, "not-found")
    page.goto(f"{server}/s/{TOKEN}/")
    _app_frame(page)
    assert page.evaluate("document.querySelector('link[rel=apple-touch-icon]').href") == f"{server}/icon.png"


def _open_preview(pg, base):
    pg.add_init_script(
        "navigator.clipboard.writeText = function(t) { window._clipText = t; return Promise.resolve(); };"
    )
    pg.goto(f"{base}/index.html#/preview/{TALK}/{VIDEO}")
    pg.wait_for_function(
        "() => window._vimeoPlayer && window.previewState && previewState.subtitles && previewState.subtitles.length"
    )


@YT
def test_the_share_button_sits_right_of_the_download(server, page):  # noqa: F811
    _open_preview(page, server)
    assert _shown(page, "#btn-share")
    order = page.evaluate(
        "[...document.querySelectorAll('#view-preview .header-actions > *')]"
        ".filter(e => e.getClientRects().length).map(e => e.id || e.className)"
    )
    assert order.index("share-pop") == order.index("export-pop") + 1, order


@YT
@pytest.mark.mobile
def test_copying_the_link_with_subtitles_over_the_video(server, page):  # noqa: F811
    _open_preview(page, server)
    page.click("#btn-share")
    page.click("#share-over")
    page.wait_for_function("() => !!window._clipText")
    assert page.evaluate("window._clipText") == f"{server}/s/{TOKEN}/"


@YT
@pytest.mark.mobile
def test_copying_the_link_with_subtitles_below_from_the_moment_shown(server, page):  # noqa: F811
    _open_preview(page, server)
    page.evaluate("window._vimeoPlayer._setTime(125.6)")
    page.wait_for_function("() => previewState.currentTime === 125.6")
    page.click("#btn-share")
    assert "00:02:05" in page.text_content("#share-time-label")
    page.check("#share-time")
    page.click("#share-below")
    page.wait_for_function("() => !!window._clipText")
    assert page.evaluate("window._clipText") == f"{server}/s/{TOKEN}/?t=125&u=1"


@YT
@pytest.mark.mobile
def test_the_link_carries_the_language_and_size_on_screen(server, page):  # noqa: F811
    page.add_init_script(f"localStorage.setItem('sy.preview_subs_h.{TALK}.{VIDEO}', '180')")
    _route_trees(page, {"main": TREE_EN})
    _open_preview(page, server)
    page.select_option("#srt-lang-select", "en")
    page.wait_for_function("() => previewState.subtitles[0].text === 'First subtitle block'")
    page.click("#btn-share")
    page.click("#share-over")
    page.wait_for_function("() => !!window._clipText")
    assert page.evaluate("window._clipText") == f"{server}/s/{TOKEN}/?l=en&z=1.5"


@YT
def test_the_not_found_page_never_opens_another_host(server, page):  # noqa: F811
    body = (Path(__file__).parent.parent / "site" / "404.html").read_text(encoding="utf-8")
    page.route(
        "**/evil.example/**",
        lambda route: route.fulfill(status=200, content_type="text/html", body="<p>elsewhere</p>"),
    )
    page.route(
        f"{server}//evil.example/s/{TOKEN}/",
        lambda route: route.fulfill(status=404, content_type="text/html; charset=utf-8", body=body),
    )
    page.goto(f"{server}//evil.example/s/{TOKEN}/")
    page.wait_for_timeout(300)
    assert page.evaluate("location.origin") == server
    assert all(f.url == "about:blank" or f.url.startswith(server) for f in page.frames)


@YT
@pytest.mark.mobile
def test_the_player_has_no_fullscreen_of_its_own(server, page):  # noqa: F811
    # Its own fullscreen would show the video alone, without the subtitles.
    _open(page, server)
    src, allow, allow_fs = page.evaluate("[_vimeoPlayer._src, _vimeoPlayer._allow, _vimeoPlayer._allowFullscreen]")
    assert "fs=0" in src
    assert "fullscreen" not in allow
    assert allow_fs is False


@YT
def test_the_preview_player_has_no_fullscreen_of_its_own_either(server, page):  # noqa: F811
    _open_preview(page, server)
    src, allow, allow_fs = page.evaluate("[_vimeoPlayer._src, _vimeoPlayer._allow, _vimeoPlayer._allowFullscreen]")
    assert "fs=0" in src
    assert "fullscreen" not in allow
    assert allow_fs is False


@YT
def test_a_sign_in_github_no_longer_accepts_still_opens_the_link(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy_gh_token', 'gho_stale')")

    def handle(route):
        if route.request.headers.get("authorization"):
            route.fulfill(status=401, content_type="application/json", body='{"message":"Bad credentials"}')
        else:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE))

    page.route("**/api.github.com/**/git/trees/**", handle)
    _open(page, server)
    assert overlay_at(page, 2) == "Перший субтитр"


@YT
def test_opening_the_share_menu_closes_the_download_one(server, page):  # noqa: F811
    _open_preview(page, server)
    page.click("#btn-export")
    page.wait_for_selector("#export-menu", state="visible")
    page.click("#btn-share")
    assert page.is_visible("#share-menu")
    assert not page.is_visible("#export-menu")


@YT
def test_the_link_is_written_within_the_click(server, page):  # noqa: F811
    _open_preview(page, server)
    page.click("#btn-share")
    page.wait_for_function("() => shareTokenCache.token !== ''")
    written = page.evaluate(
        """() => { window._clipText = null; document.getElementById('share-over').click(); return window._clipText; }"""
    )
    assert written == f"{server}/s/{TOKEN}/"


@YT
def test_edits_on_this_device_only_are_named_when_the_link_is_copied(server, page):  # noqa: F811
    page.add_init_script(f"localStorage.setItem('srt_edits_{TALK}_{VIDEO}_uk', JSON.stringify({{'0': 'Правка'}}))")
    _open_preview(page, server)
    page.click("#btn-share")
    page.click("#share-over")
    page.wait_for_function("() => !!window._clipText")
    toast = page.text_content("#toast")
    assert toast == page.evaluate("t('share.copied_without_edits').plainText()")


@YT
def test_leaving_the_preview_closes_the_share_menu(server, page):  # noqa: F811
    _open_preview(page, server)
    page.click("#btn-share")
    page.evaluate("location.hash = '#/'")
    page.wait_for_function("() => !document.getElementById('view-preview').classList.contains('active')")
    assert page.evaluate("document.getElementById('share-menu').hidden")


def _theme(pg):
    return pg.evaluate("document.documentElement.getAttribute('data-theme')")


@YT
def test_the_link_shows_the_sender_s_theme_and_keeps_the_viewer_s(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy_theme', 'light')")
    _open(page, server, "c=d")
    assert _theme(page) == "dark"
    assert page.evaluate("localStorage.getItem('sy_theme')") == "light"
    page.evaluate("location.hash = '#/'")
    page.wait_for_function("() => document.documentElement.getAttribute('data-theme') === 'light'")


@YT
def test_a_link_in_auto_follows_the_device(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy_theme', 'dark')")
    _open(page, server)
    assert _theme(page) is None


@YT
def test_the_copied_link_carries_the_portal_theme(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy_theme', 'light')")
    _open_preview(page, server)
    page.click("#btn-share")
    page.click("#share-over")
    page.wait_for_function("() => !!window._clipText")
    assert page.evaluate("window._clipText") == f"{server}/s/{TOKEN}/?c=l"
