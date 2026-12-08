"""E2E: the Preview · Review switcher and the amruta.org link, centred in the
thin app bar on a talk's preview and review screens (and nowhere else).

The switcher carries the playback position across: the review's docked player
opens the preview at its video and time, and the preview opens the review's
docked player at its own.
"""

import pytest

from tests.test_preview_spa import (  # noqa: F401  — re-exported fixtures
    SAMPLE_META,
    SPA_URL,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
AMRUTA_URL = "https://www.amruta.org/2001/01/01/test-talk/?lang=en&x=1"
AMRUTA_META = SAMPLE_META + f"amruta_url: '{AMRUTA_URL}'\n"


def _with_amruta(pg):
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda route: route.fulfill(status=200, content_type="text/plain", body=AMRUTA_META),
    )


def _open_review(pg, server):  # noqa: F811
    pg.goto(f"{server}{SPA_URL}#/review/{TALK}")
    pg.wait_for_selector("#view-review.active .cell.uk .cell-text", timeout=10000)
    pg.wait_for_function("() => document.getElementById('review-status').style.display === 'none'", timeout=10000)


def _open_preview(pg, server, video="Test-Video"):  # noqa: F811
    pg.goto(f"{server}{SPA_URL}#/preview/{TALK}/{video}")
    pg.wait_for_function(f"() => window.previewState && previewState.videoSlug === {video!r} && previewState.player")
    # The SDK is fetched when the video opens: the player is built after it.
    pg.wait_for_function("() => window._vimeoPlayer")


def _dock_review_player(pg, video_title):
    pg.click("#btn-sync-player")
    pg.locator("#video-picker-dropdown [role=option]", has_text=video_title).click()
    pg.wait_for_function("() => SyncPlayer.isOpen() && window._vimeoPlayer")


def _switch(pg, screen, to):
    pg.wait_for_function(f"() => document.querySelector('#talk-nav [aria-current]').dataset.screen === {screen!r}")
    pg.click(f"#talk-nav [data-screen='{to}']")


def test_review_opens_the_preview_of_its_docked_video_at_the_players_time(server, page):  # noqa: F811
    _open_review(page, server)
    _dock_review_player(page, "Test Video 2")
    page.evaluate("window._vimeoPlayer._setTime(42)")

    _switch(page, "review", "preview")

    page.wait_for_function(f"() => location.hash === '#/preview/{TALK}/Test-Video-2'")
    page.wait_for_function("() => window.previewState && previewState.videoSlug === 'Test-Video-2'")
    page.wait_for_function("() => Math.abs(window._vimeoPlayer._currentTime - 42) < 0.5")


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_leaving_a_docked_youtube_player_for_the_preview_raises_no_page_error(server, page):  # noqa: F811
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    _open_review(page, server)
    _dock_review_player(page, "Test Video 2")

    _switch(page, "review", "preview")

    page.wait_for_function("() => window.previewState && previewState.player")
    page.wait_for_timeout(300)
    assert errors == []


def test_review_without_a_player_opens_the_talks_default_preview(server, page):  # noqa: F811
    _open_review(page, server)

    _switch(page, "review", "preview")

    page.wait_for_function(f"() => location.hash === '#/preview/{TALK}/Test-Video'")


def test_preview_opens_the_review_player_at_the_previews_time(server, page):  # noqa: F811
    _open_preview(page, server, "Test-Video-2")
    page.evaluate("window._vimeoPlayer._setTime(30)")
    page.wait_for_function("() => Math.abs(previewState.currentTime - 30) < 0.5")

    _switch(page, "preview", "review")

    page.wait_for_function(f"() => location.hash === '#/review/{TALK}'")
    page.wait_for_function("() => SyncPlayer.isOpen() && SyncPlayer.currentVideoSlug() === 'Test-Video-2'")
    page.wait_for_function("() => Math.abs(window._vimeoPlayer._currentTime - 30) < 0.5")
    assert page.evaluate("SyncPlayer.currentTimeMs()") == 30000


def test_a_round_trip_brings_the_review_players_time_back_to_the_live_preview(server, page):  # noqa: F811
    _open_preview(page, server)
    # The real SDKs keep the iframe a player is built on, and the preview finds
    # its live player again by that iframe; the mock swaps it for a div.
    page.evaluate("document.getElementById('mock-player').id = 'vimeo-player'")
    preview_player = "window.__mockPlayers[0]"
    page.evaluate(f"{preview_player}._setTime(20)")
    page.wait_for_function("() => Math.abs(previewState.currentTime - 20) < 0.5")
    _switch(page, "preview", "review")
    page.wait_for_function("() => SyncPlayer.isOpen() && window.__mockPlayers.length === 2")
    page.evaluate("window.__mockPlayers[1]._setTime(55)")

    _switch(page, "review", "preview")

    page.wait_for_function(f"() => Math.abs({preview_player}._currentTime - 55) < 0.5")
    assert page.evaluate("window.__mockPlayers.length") == 2, "the preview keeps its live player"


def test_a_review_draft_survives_a_round_trip_through_the_preview(server, page):  # noqa: F811
    _open_review(page, server)
    page.locator(".cell.uk .cell-text").first.evaluate(
        "el => { el.innerText = 'Перший абзац, виправлений.'; el.dispatchEvent(new Event('input', {bubbles: true})); }"
    )

    _switch(page, "review", "preview")
    page.wait_for_function("() => window.previewState && previewState.player")
    _switch(page, "preview", "review")

    page.wait_for_selector("#view-review.active .cell.uk .cell-text", timeout=10000)
    page.wait_for_function(
        "() => document.querySelector('.cell.uk .cell-text').textContent === 'Перший абзац, виправлений.'"
    )


def test_the_preview_is_marked_current_and_links_the_review(server, page):  # noqa: F811
    _open_preview(page, server)
    assert page.locator("#talk-nav [aria-current='page']").get_attribute("data-screen") == "preview"
    assert page.locator("#talk-nav [data-screen='review']").get_attribute("href") == f"#/review/{TALK}"
    assert page.locator("#talk-nav [data-screen='preview']").get_attribute("href") is None


def _open(pg, server, screen):  # noqa: F811
    if screen == "preview":
        _open_preview(pg, server)
    else:
        _open_review(pg, server)


def _bar_groups(pg):
    return pg.evaluate(
        "Array.from(document.getElementById('freshness-bar').children)"
        ".filter(c => c.getClientRects().length).map(c => c.getBoundingClientRect().toJSON())"
    )


@pytest.mark.parametrize("screen", ["preview", "review"])
def test_the_switcher_sits_in_the_middle_of_the_app_bar(server, page, screen):  # noqa: F811
    _with_amruta(page)
    _open(page, server, screen)
    nav = page.locator("#freshness-bar > #talk-nav")
    assert nav.is_visible()
    bar = page.evaluate("document.getElementById('freshness-bar').getBoundingClientRect().toJSON()")
    box = nav.bounding_box()
    assert abs((box["x"] + box["width"] / 2) - (bar["x"] + bar["width"] / 2)) < 2
    assert page.locator(f"#view-{screen} .header a[href*='amruta.org']").count() == 0


@pytest.mark.parametrize("screen", ["preview", "review"])
def test_the_app_bar_keeps_its_height_on_a_talk_screen(server, page, screen):  # noqa: F811
    _with_amruta(page)
    page.goto(f"{server}{SPA_URL}")
    page.wait_for_selector(".talk-item", timeout=10000)
    index_height = page.evaluate("document.getElementById('freshness-bar').offsetHeight")
    _open(page, server, screen)
    assert page.locator("#talk-nav").is_visible()
    assert page.evaluate("document.getElementById('freshness-bar').offsetHeight") == index_height


def test_the_app_bar_has_no_switcher_on_the_index(server, page):  # noqa: F811
    _open_preview(page, server)
    assert page.locator("#talk-nav").is_visible()
    page.evaluate("location.hash = '#/'")
    page.wait_for_selector("#view-index.active .talk-item", timeout=10000)
    assert not page.locator("#talk-nav").is_visible()


@pytest.mark.parametrize("screen", ["preview", "review"])
def test_the_app_bar_links_the_talks_amruta_page(server, page, screen):  # noqa: F811
    _with_amruta(page)
    _open(page, server, screen)
    link = page.locator("#talk-nav-amruta")
    assert link.is_visible()
    assert link.get_attribute("href") == AMRUTA_URL
    assert link.get_attribute("target") == "_blank"
    assert link.get_attribute("title") == "Open on amruta.org"
    assert " ".join(link.text_content().split()) == "2001-01-01 ↗"


@pytest.mark.parametrize("screen", ["preview", "review"])
def test_no_amruta_link_without_an_amruta_url(server, page, screen):  # noqa: F811
    _open(page, server, screen)
    assert page.locator("#talk-nav-switch").is_visible()
    assert not page.locator("#talk-nav-amruta").is_visible()


def test_a_talk_with_nothing_to_preview_shows_no_switcher(server, page):  # noqa: F811
    page.goto(f"{server}{SPA_URL}#/review/2002-01-01_No-Uk")
    page.wait_for_selector("#view-review.active .cell .cell-text", timeout=10000)
    assert not page.locator("#talk-nav-switch").is_visible()


@pytest.mark.parametrize("screen", ["preview", "review"])
@pytest.mark.mobile
def test_on_a_phone_the_bar_keeps_the_switcher_and_shortens_the_amruta_link(server, page, screen):  # noqa: F811
    long_title_meta = AMRUTA_META.replace(
        "Test Talk: Subtitle Preview", "Shri Mahalakshmi Puja: A Talk With a Long Title"
    )
    page.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda route: route.fulfill(status=200, content_type="text/plain", body=long_title_meta),
    )
    page.set_viewport_size({"width": 390, "height": 844})
    _open(page, server, screen)
    page.evaluate("manifest.commitDate = new Date(Date.now() - 5 * 60000).toISOString(); updateLastModifiedUI();")
    assert page.locator("#talk-nav-switch").is_visible()
    assert page.locator("#talk-nav-amruta").is_visible()
    assert not page.locator("#talk-nav-amruta .talk-nav__date").is_visible()
    assert page.evaluate("document.documentElement.scrollWidth") == page.evaluate("innerWidth")
    groups = _bar_groups(page)
    assert len({round(g["top"]) for g in groups}) == 1, "the bar wraps onto a second row"
    for left, right in zip(groups, groups[1:], strict=False):
        assert left["right"] <= right["left"] + 0.5, "the bar's groups overlap"
