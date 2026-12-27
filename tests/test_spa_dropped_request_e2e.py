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


def _what_the_review_says(pg):
    return pg.wait_for_function("""() => {
        const said = document.querySelector('#review-status.status-error');
        const cells = document.querySelectorAll('#review-grid .cell').length;
        const waiting = [...document.querySelectorAll('.skeleton-cell')].some((block) => block.offsetParent);
        return (said || cells) && { said: said && said.textContent, cells: cells, waiting: waiting };
    }""").json_value()


def _failed(what):
    return {"said": f"Failed to load {what}: Error: HTTP 503", "cells": 0, "waiting": False}


@pytest.mark.parametrize("file", ["transcript_en.txt", "transcript_uk.txt"])
def test_the_review_says_that_a_transcript_was_refused(server, page, file):  # noqa: F811
    # An empty column looks like a talk nobody has translated yet, and can be typed into.
    _refuse(page, file)
    goto_spa(page, server, "#/review/2001-01-01_Test-Talk")
    assert _what_the_review_says(page) == _failed("transcript")


@pytest.mark.parametrize("file", ["transcript_en.txt", "transcript_uk.txt"])
def test_the_review_says_so_on_the_way_back_to_the_transcript(server, page, file):  # noqa: F811
    _open_review(page, server)
    _refuse(page, file)
    page.evaluate("SPA.switchReviewMode('transcript')")
    assert _what_the_review_says(page) == _failed("transcript")


@pytest.mark.parametrize("file", ["en.srt", "uk.srt"])
def test_the_review_says_that_its_subtitles_were_refused(server, page, file):  # noqa: F811
    _open_review(page, server)
    _refuse(page, file)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    assert _what_the_review_says(page) == _failed("subtitles")


def test_a_video_without_english_subtitles_is_reviewed_without_them(server, page):  # noqa: F811
    _open_review(page, server)
    _refuse(page, "en.srt", status=404)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    shown = _what_the_review_says(page)
    assert shown["said"] is None
    assert shown["cells"] == page.locator("#review-grid .cell.uk").count() * 2 > 0


@pytest.mark.parametrize("file", ["en.srt", "uk.srt"])
def test_a_language_whose_subtitles_were_refused_leaves_the_review_as_it_was(server, page, file):  # noqa: F811
    _open_review(page, server)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video')")
    page.wait_for_selector("#review-grid .cell")
    before = page.text_content("#review-grid")
    _refuse(page, file)
    page.evaluate("SPA.switchSrtLang('right', 'uk')")
    page.wait_for_function("""() => {
        const line = document.getElementById('review-status');
        return line.style.display === 'none' || line.classList.contains('status-error');
    }""")
    assert page.text_content("#review-status") == "Failed to load subtitles: Error: HTTP 503"
    assert page.text_content("#review-grid") == before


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
