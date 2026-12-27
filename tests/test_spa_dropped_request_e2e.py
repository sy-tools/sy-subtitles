"""A read the view cannot do without survives one dropped request
(js/manifest_fetch.js fetchRetrying), and one that is refused is said."""

import json
import re
from pathlib import Path

import pytest

from tests.test_preview_spa import (  # noqa: F401 — fixtures
    MOCK_TREE,
    SAMPLE_SRT,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)
from tests.test_spa_share_link import TOKEN

pytestmark = pytest.mark.e2e

_MF = (Path(__file__).resolve().parent.parent / "site" / "js" / "manifest_fetch.js").read_text(encoding="utf-8")
# The read gives up once, unretried, and then the cached index is drawn.
ANSWER_BUDGET_MS = int(re.search(r"var FETCH_ANSWER_TIMEOUT_MS = (\d+);", _MF).group(1)) + 5000


def _drop_first(pg, pattern, fulfill):
    asked = []

    def handle(route):
        asked.append(route.request.url)
        if len(asked) == 1:
            route.abort("failed")
        else:
            fulfill(route)

    pg.route(pattern, handle)
    return asked


def _open_review(pg, server):  # noqa: F811
    goto_spa(pg, server, "#/review/2001-01-01_Test-Talk")
    pg.wait_for_selector("#review-grid .cell")


def test_the_index_opens_when_the_first_tree_request_is_dropped(server, page):  # noqa: F811
    asked = _drop_first(
        page,
        "**/api.github.com/**/git/trees/**",
        lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE)),
    )
    goto_spa(page, server)
    page.wait_for_selector(".talk-item", timeout=15000)
    assert len(asked) == 2
    assert page.locator("#index-status.status-error").count() == 0


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_a_share_link_shows_its_subtitles_when_the_first_srt_request_is_dropped(server, page):  # noqa: F811
    asked = _drop_first(
        page,
        "**/raw.githubusercontent.com/**/uk.srt",
        lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_SRT),
    )
    page.goto(f"{server}/index.html#/s/{TOKEN}")
    page.wait_for_function(
        "() => !!(window.previewState && previewState.subtitles && previewState.subtitles.length)", timeout=15000
    )
    assert len(asked) == 2


def test_the_review_opens_when_the_first_transcript_request_is_dropped(server, page):  # noqa: F811
    uk = "Перший абзац.\n\nДругий абзац.\n"
    asked = _drop_first(
        page,
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda route: route.fulfill(status=200, content_type="text/plain", body=uk),
    )
    goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
    page.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=15000)
    assert len(asked) == 2


@pytest.mark.parametrize("file", ["en.srt", "uk.srt"])
def test_the_review_shows_its_subtitles_when_the_first_request_for_them_is_dropped(server, page, file):  # noqa: F811
    _open_review(page, server)
    asked = _drop_first(page, f"**/raw.githubusercontent.com/**/{file}", lambda route: route.fallback())
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    assert _the_answered_review(page)["line"] is None
    assert len(asked) == 2


def test_a_transcript_s_video_opens_when_the_first_srt_request_is_dropped(server, page):  # noqa: F811
    asked = _drop_first(
        page,
        "**/raw.githubusercontent.com/**/uk.srt",
        lambda route: route.fulfill(status=200, content_type="text/plain", body=SAMPLE_SRT),
    )
    _open_review(page, server)
    page.evaluate("SPA.openTranscriptVideo('Test-Video')")
    page.wait_for_function("() => SyncPlayer.isActive()", timeout=15000)
    assert len(asked) == 2


# GitHub answers 429 to an address that has asked for too much, and 5xx on a bad day.
def _refuse(pg, file, status=503):
    pg.route(f"**/raw.githubusercontent.com/**/{file}", lambda route: route.fulfill(status=status, body="busy"))


def _list(pg, files):
    body = json.dumps({**MOCK_TREE, "tree": files})
    pg.route(
        "**/api.github.com/**/git/trees/**",
        lambda route: route.fulfill(status=200, content_type="application/json", body=body),
    )


def _the_review(pg):
    return pg.evaluate("""() => {
        const line = document.getElementById('review-status');
        return {
            line: line.style.display === 'none' ? null : line.textContent,
            failed: line.classList.contains('status-error'),
            cells: document.querySelectorAll('#review-grid .cell').length,
            waiting: [...document.querySelectorAll('.skeleton-cell')].filter((block) => block.offsetParent).length,
        };
    }""")


def _the_answered_review(pg):
    pg.wait_for_function("""() => {
        const line = document.getElementById('review-status');
        return line.style.display === 'none' || line.classList.contains('status-error');
    }""")
    return _the_review(pg)


def _failed(what, cells=0):
    return {"line": f"Failed to load {what}: Error: HTTP 503", "failed": True, "cells": cells, "waiting": 0}


@pytest.mark.parametrize("file", ["transcript_en.txt", "transcript_uk.txt"])
def test_the_review_says_that_a_transcript_was_refused(server, page, file):  # noqa: F811
    # An empty column looks like a talk nobody has translated yet, and what is
    # typed into it is sent in place of the paragraph that did not come.
    _refuse(page, file)
    goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
    assert _the_answered_review(page) == _failed("transcript")


@pytest.mark.parametrize("file", ["transcript_en.txt", "transcript_uk.txt"])
def test_the_review_says_so_on_the_way_back_to_the_transcript(server, page, file):  # noqa: F811
    _open_review(page, server)
    _refuse(page, file)
    page.evaluate("SPA.switchReviewMode('transcript')")
    assert _the_answered_review(page) == _failed("transcript")


@pytest.mark.parametrize("file", ["en.srt", "uk.srt"])
def test_the_review_says_that_its_subtitles_were_refused(server, page, file):  # noqa: F811
    _open_review(page, server)
    _refuse(page, file)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    assert _the_answered_review(page) == _failed("subtitles")


@pytest.mark.parametrize(
    "load",
    [
        "showReview('2001-01-01_Test-Talk')",
        "SPA.switchReviewMode('transcript')",
        "SPA.switchReviewMode('srt', 'Test-Video')",
    ],
)
def test_the_load_after_a_refused_one_is_seen_to_be_on_its_way(server, page, load):  # noqa: F811
    _open_review(page, server)
    _refuse(page, "*")
    page.evaluate(load)
    assert _the_answered_review(page)["failed"]
    page.route("**/raw.githubusercontent.com/**", lambda route: None)
    page.evaluate(load)
    assert _the_review(page) == {"line": "Loading transcripts...", "failed": False, "cells": 0, "waiting": 12}


def test_a_refusal_of_a_load_already_left_says_nothing(server, page):  # noqa: F811
    _open_review(page, server)
    held = []
    page.route("**/raw.githubusercontent.com/**/en.srt", lambda route: held.append(route))
    with page.expect_request("**/en.srt"):
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    page.evaluate("SPA.switchReviewMode('transcript')")
    transcript = _the_answered_review(page)
    assert transcript["cells"]
    with page.expect_event("requestfinished", lambda request: request.url.endswith("/en.srt")):
        held[0].fulfill(status=503, body="busy")
    page.evaluate("() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))")
    assert _the_review(page) == transcript


def test_subtitles_the_list_names_but_github_has_not_leave_their_column_empty(server, page):  # noqa: F811
    _open_review(page, server)
    _refuse(page, "en.srt", status=404)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    shown = _the_answered_review(page)
    assert shown["line"] is None
    assert shown["cells"] == page.locator("#review-grid .cell.uk").count() * 2 > 0


def test_a_video_without_english_subtitles_needs_no_answer_about_them(server, page):  # noqa: F811
    _list(page, [file for file in MOCK_TREE["tree"] if not file["path"].endswith("/Test-Video/source/en.srt")])
    _refuse(page, "en.srt")
    asked = []
    page.on("request", lambda request: asked.append(request.url))
    _open_review(page, server)
    for load in ("SPA.switchReviewMode('srt', 'Test-Video')", "SPA.switchSrtLang('right', 'uk')"):
        page.evaluate(load)
        assert _the_answered_review(page)["line"] is None
        assert "Перший субтитр" in page.text_content("#review-grid")
    # Without a network even the question fails, whatever its answer would mean.
    assert [url for url in asked if "/en.srt" in url] == []


@pytest.mark.parametrize("side, file", [("left", "source/hi.srt"), ("right", "final/hi.srt")])
def test_a_language_whose_subtitles_were_refused_leaves_the_review_as_it_was(server, page, side, file):  # noqa: F811
    _list(page, [*MOCK_TREE["tree"], {"path": f"talks/2001-01-01_Test-Talk/Test-Video/{file}", "type": "blob"}])
    _open_review(page, server)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    page.wait_for_selector("#review-grid .cell")
    grid = page.text_content("#review-grid")
    _refuse(page, file)
    page.evaluate(f"SPA.switchSrtLang('{side}', 'hi')")
    assert _the_answered_review(page) == _failed("subtitles", cells=page.locator("#review-grid .cell").count())
    assert page.text_content("#review-grid") == grid
    assert page.evaluate("[reviewState.srtLeftLang, reviewState.srtRightLang]") == ["en", "uk"]
    # What is typed now belongs to the language still on the screen, and the
    # next visit opens in it too.
    page.locator(".cell.uk .cell-text").first.press_sequentially("Так. ")
    kept = page.evaluate("Object.keys(localStorage).filter((key) => /^(srt_edits|sy_review_srt)_/.test(key))")
    assert kept == ["srt_edits_2001-01-01_Test-Talk_Test-Video_uk"]


def test_a_language_picked_after_a_refused_one_is_seen_to_be_on_its_way(server, page):  # noqa: F811
    _open_review(page, server)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    page.wait_for_selector("#review-grid .cell")
    _refuse(page, "uk.srt")
    page.evaluate("SPA.switchSrtLang('right', 'uk')")
    assert _the_answered_review(page)["failed"]
    page.route("**/raw.githubusercontent.com/**", lambda route: None)
    page.evaluate("SPA.switchSrtLang('right', 'uk')")
    now = _the_review(page)
    assert (now["line"], now["failed"]) == ("Loading transcripts...", False)


def test_a_transcript_s_video_says_that_its_subtitles_were_refused(server, page):  # noqa: F811
    _open_review(page, server)
    _refuse(page, "uk.srt")
    page.evaluate("SPA.openTranscriptVideo('Test-Video')")
    page.wait_for_selector("#toast.show")
    assert page.text_content("#toast") == "Failed to load subtitles: Error: HTTP 503"


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_a_share_link_opens_when_the_first_tree_request_is_dropped(server, page):  # noqa: F811
    asked = _drop_first(
        page,
        "**/api.github.com/**/git/trees/**",
        lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE)),
    )
    page.goto(f"{server}/index.html#/s/{TOKEN}")
    page.wait_for_function(
        "() => !!(window.previewState && previewState.subtitles && previewState.subtitles.length)", timeout=15000
    )
    assert len(asked) == 2


def test_the_index_opens_from_its_cache_when_the_tree_request_is_never_answered(server, page):  # noqa: F811
    # A phone with signal and no data takes the request and says nothing. The
    # Trees API is never cached by the service worker, so only the app can give
    # up on it and fall back to the manifest it keeps in localStorage.
    goto_spa(page, server)
    page.wait_for_selector(".talk-item", timeout=15000)
    cached = page.evaluate("localStorage.getItem('sy_tree_cache__main')")
    assert cached, "precondition: the first load keeps the manifest"
    # After the fixture's own init script, which clears it on every load.
    page.add_init_script(
        "if (window === window.top) { localStorage.setItem('sy_tree_cache__main', " + json.dumps(cached) + "); }"
    )
    page.unroute("**/api.github.com/**")
    page.route("**/api.github.com/**", lambda route: None)
    page.reload()
    page.wait_for_selector(".talk-item")
    page.locator("#stale-indicator").wait_for(state="visible", timeout=ANSWER_BUDGET_MS)
