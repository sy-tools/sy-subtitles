"""A read the view cannot do without survives one dropped request
(js/manifest_fetch.js fetchRetrying)."""

import json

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
        "!!(window.previewState && previewState.subtitles && previewState.subtitles.length)", timeout=15000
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
    page.wait_for_function("document.querySelectorAll('.cell.uk').length > 0", timeout=15000)
    assert len(asked) == 2


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_a_share_link_opens_when_the_first_tree_request_is_dropped(server, page):  # noqa: F811
    asked = _drop_first(
        page,
        "**/api.github.com/**/git/trees/**",
        lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE)),
    )
    page.goto(f"{server}/index.html#/s/{TOKEN}")
    page.wait_for_function(
        "!!(window.previewState && previewState.subtitles && previewState.subtitles.length)", timeout=15000
    )
    assert len(asked) == 2
