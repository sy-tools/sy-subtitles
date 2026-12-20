"""The watch page (#/watch): any YouTube video, with the caption track the
viewer chose on YouTube drawn the way the preview draws ours.

The track reaches the page from the bookmarklet in the URL fragment
(js/yt_watch.js); the page keeps it, so the same video plays with it later.
"""

import json
from urllib.parse import quote, unquote

import pytest

from tests.test_preview_spa import (  # noqa: F401 — fixtures
    focus_player_frame,
    keys_away_ringed,
    mock_player_js,
    mock_youtube_js,
    overlay_at,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

VID = "AbCdEfGhIjK"
DATA = {
    "title": "1977-01-01 The Spirit",
    "lang": "en",
    "tlang": "uk",
    "rows": [[1000, 3000, "цінність вашого\nдуху незмірна,"], [5000, 2000, "і тому"]],
}


def _handover(base, pg, vid=VID, data=None):
    payload = quote(json.dumps(data or DATA, ensure_ascii=False), safe="")
    pg.goto(f"{base}/index.html#/watch/{vid}&s={payload}")
    # Until the first frame is drawn: once the player answers ready the page
    # seeks it to the hand-over's moment, winding back a clock a test set
    # before that.
    pg.wait_for_function(
        "() => window._vimeoPlayer && document.querySelector('#view-preview.active[data-watch]')"
        " && typeof previewState.lastSec === 'number'"
    )


def _shown(pg, selector):
    return pg.evaluate(
        "(sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; }",
        selector,
    )


def test_settings_menu_opens_the_watch_page_in_a_new_tab(server, page):  # noqa: F811
    page.goto(f"{server}/index.html")
    link = page.locator("#prefs-watch")
    assert link.get_attribute("href") == "#/watch"
    assert link.get_attribute("target") == "_blank"
    assert link.get_attribute("rel") == "noopener"


def test_the_bare_page_offers_the_bookmark_and_shows_no_player(server, page):  # noqa: F811
    page.goto(f"{server}/index.html#/watch")
    page.wait_for_selector("#view-preview.active[data-watch] #watch-intro", state="visible")
    assert not _shown(page, "#view-preview .player-container")
    assert page.locator("#watch-intro input").count() == 0
    assert page.locator("#watch-bookmarklet").get_attribute("href").startswith("javascript:")
    assert _shown(page, "#watch-bookmarklet") and _shown(page, "#watch-setup")
    assert not _shown(page, "#watch-note")


def test_the_bookmark_pressed_here_says_how_to_use_it_and_runs_nothing(server, page):  # noqa: F811
    page.goto(f"{server}/index.html#/watch")
    page.wait_for_selector("#watch-bookmarklet", state="visible")
    url = page.url
    page.click("#watch-bookmarklet")
    page.wait_for_selector("#toast.show", state="visible")
    assert page.locator("#toast").text_content() == page.evaluate("() => t('watch.bookmarklet_on_page').plainText()")
    assert page.url == url


def test_a_playing_video_leaves_only_the_track_line_above_it(server, page):  # noqa: F811
    _handover(server, page)
    assert _shown(page, "#watch-note")
    assert not _shown(page, "#watch-setup")


def test_a_video_whose_track_is_not_kept_says_where_to_get_it(server, page):  # noqa: F811
    page.goto(f"{server}/index.html#/watch/{VID}")
    page.wait_for_function("() => window._vimeoPlayer")
    assert f"/embed/{VID}" in page.evaluate("window._vimeoPlayer._src")
    assert page.locator("#watch-note").get_attribute("data-state") == "none"
    assert page.locator("#watch-youtube").get_attribute("href") == f"https://www.youtube.com/watch?v={VID}"


def test_the_talk_controls_are_not_on_the_watch_page(server, page):  # noqa: F811
    _handover(server, page)
    for sel in (".preview-mode-toggle", "#view-preview .header-actions", "#btn-mark", ".preview-list"):
        assert not _shown(page, sel), sel
    assert _shown(page, "#btn-fullscreen") and _shown(page, "#btn-fullscreen-below")


def test_the_handed_over_track_is_drawn_on_one_line(server, page):  # noqa: F811
    _handover(server, page)
    assert overlay_at(page, 2) == "цінність вашого духу незмірна,"
    assert overlay_at(page, 4.5) == ""
    assert overlay_at(page, 6) == "і тому"


# The real player answers ready some time after it exists; the mock in its
# next turn, which a loaded runner can stretch as far.
READY_A_WHILE_AFTER_THE_PLAYER_EXISTS = """
window.__mockReadyHeld = true;
let made;
Object.defineProperty(window, '_vimeoPlayer', {
  get: () => made,
  set: (player) => { made = player; setTimeout(() => player._settleReady(true), 300); },
});
"""


def test_the_track_is_drawn_for_a_player_that_answers_ready_late(server, page):  # noqa: F811
    page.add_init_script(READY_A_WHILE_AFTER_THE_PLAYER_EXISTS)
    page.set_default_timeout(5000)
    _handover(server, page)
    assert overlay_at(page, 2) == "цінність вашого духу незмірна,"


def test_the_hand_over_leaves_the_address_short_and_names_the_track(server, page):  # noqa: F811
    _handover(server, page)
    assert page.evaluate("location.hash") == f"#/watch/{VID}"
    assert page.locator("#watch-note").get_attribute("data-state") == "track"
    assert "EN → UK" in page.text_content("#watch-note")
    assert DATA["title"] in page.text_content("#p-title")
    assert page.text_content("#p-title-video") == ""


def test_the_same_video_later_plays_with_the_kept_track(server, page):  # noqa: F811
    _handover(server, page)
    # A hash-only goto returns before the page routes it, and the index's
    # route clears the hash: run late, it cleared the watch page's address
    # and the reload opened the index (30% of CI runs).
    page.goto(f"{server}/index.html#/")
    page.wait_for_function("() => document.querySelector('#view-index.active') && location.hash === ''")
    page.goto(f"{server}/index.html#/watch/{VID}")
    page.wait_for_function("() => document.querySelector('#view-preview.active[data-watch]')")
    page.reload()
    page.wait_for_function("() => window._vimeoPlayer")
    assert overlay_at(page, 6) == "і тому"


def test_both_fullscreen_layouts_work_on_the_watch_page(server, page):  # noqa: F811
    _handover(server, page)
    page.click("#btn-fullscreen-below")
    page.wait_for_function("() => document.getElementById('view-preview').classList.contains('fs-mode')")
    assert page.evaluate("document.getElementById('view-preview').getAttribute('data-fs-layout')") == "below"
    assert overlay_at(page, 6) == "і тому"
    assert not _shown(page, "#watch-intro")


def test_the_mark_key_does_nothing_on_the_watch_page(server, page):  # noqa: F811
    _handover(server, page)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    overlay_at(page, 2)
    page.keyboard.press("m")
    page.wait_for_timeout(100)
    assert errors == []
    assert not page.evaluate("!!document.querySelector('.cell-text, #marker-list li')")


def test_the_capture_dot_never_shows_on_the_watch_page(server, page):  # noqa: F811
    # The watch page takes no marks, so the ring that warns a mark key would be
    # lost has nothing to warn about.
    _handover(server, page)
    page.click("#btn-fullscreen")
    page.wait_for_function("() => document.getElementById('view-preview').classList.contains('fs-mode')")
    focus_player_frame(page)
    dot = page.locator("#fs-capture-dot")
    keys_away_ringed(page)
    assert dot.is_hidden()


def test_leaving_for_a_talk_brings_its_controls_back(server, page):  # noqa: F811
    _handover(server, page)
    page.goto(f"{server}/index.html#/preview/2001-01-01_Test-Talk/Test-Video")
    page.wait_for_selector(".preview-mode-toggle", state="visible")
    assert page.evaluate("document.getElementById('view-preview').hasAttribute('data-watch')") is False


def test_the_bookmark_returns_to_this_page_with_its_query(server, page):  # noqa: F811
    page.goto(f"{server}/index.html?repo=sy-tools/sy-subtitles#/watch")
    page.wait_for_selector("#watch-intro", state="visible")
    href = page.locator("#watch-bookmarklet").get_attribute("href")
    assert json.dumps(f"{server}/index.html?repo=sy-tools/sy-subtitles") in unquote(href)


def test_a_refused_translation_is_owned_up_to_over_the_original(server, page):  # noqa: F811
    _handover(server, page, data={**DATA, "lang": "zh-Hans", "tlang": "", "refusedTlang": "uk"})
    note = page.text_content("#watch-note")
    assert "ZH-HANS" in note
    assert page.locator("#watch-refused").count() == 1
    assert "UK" in page.text_content("#watch-refused")


def test_a_translation_that_came_says_nothing_about_refusal(server, page):  # noqa: F811
    _handover(server, page)
    assert page.locator("#watch-refused").count() == 0


def test_the_video_opens_where_the_viewer_was_on_youtube(server, page):  # noqa: F811
    _handover(server, page, data={**DATA, "t": 125.4})
    page.wait_for_function("() => Math.abs(window._vimeoPlayer._currentTime - 125.4) < 0.01")


def test_a_reload_resumes_where_it_was_left_not_where_youtube_was(server, page):  # noqa: F811
    _handover(server, page, data={**DATA, "t": 125.4})
    page.wait_for_function("() => Math.abs(window._vimeoPlayer._currentTime - 125.4) < 0.01")
    page.evaluate("window._vimeoPlayer._setTime(300)")
    page.wait_for_function(
        "() => localStorage.getItem(previewPosKey(previewState.talkId, previewState.videoSlug)) === '300'"
    )
    page.reload()
    page.wait_for_function("() => window._vimeoPlayer && window._vimeoPlayer._currentTime > 0")
    assert abs(page.evaluate("window._vimeoPlayer._currentTime") - 300) < 1


def test_a_stored_size_holds_the_watch_pages_block_at_its_tallest_cue(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy.preview_subs_h.__default', '150')")
    _handover(server, page)
    page.wait_for_function(
        "() => document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h') !== ''"
    )
    assert page.evaluate("document.getElementById('view-preview').getAttribute('data-subs-tuned')") == "1"
