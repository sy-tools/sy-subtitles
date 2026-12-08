"""E2E: the refresh button (↻) revalidates the tree the page already has."""

import json

import pytest

from tests.test_preview_spa import (  # noqa: F401 — re-exported fixtures
    MOCK_TREE,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

TREE_ETAG = '"tree-1"'


def test_the_refresh_asks_for_the_tree_with_the_etag_it_has(server, page):  # noqa: F811
    sent = []

    def answer(route):
        sent.append(route.request.headers.get("if-none-match"))
        route.fulfill(
            status=200,
            content_type="application/json",
            headers={
                "ETag": TREE_ETAG,
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Expose-Headers": "ETag",
            },
            body=json.dumps(MOCK_TREE),
        )

    page.route("**/api.github.com/**/git/trees/**", answer)
    goto_spa(page, server)
    page.wait_for_selector(".talk-item", timeout=10000)
    assert page.evaluate("() => manifest.etag") == TREE_ETAG
    del sent[:]

    page.evaluate("() => SPA.refreshManifest()")

    assert sent == [TREE_ETAG]
