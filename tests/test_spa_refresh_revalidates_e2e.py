"""E2E: the refresh button (↻) revalidates the tree the page already has."""

import json

import pytest

from tests.conftest import ROUTE_FULFILS_REDIRECTS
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


@pytest.mark.skipif(not ROUTE_FULFILS_REDIRECTS, reason="this browser's route cannot answer 304")
def test_an_unchanged_tree_is_reported_up_to_date(server, page):  # noqa: F811
    def answer(route):
        headers = {"ETag": TREE_ETAG, "Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag"}
        if route.request.headers.get("if-none-match") == TREE_ETAG:
            route.fulfill(status=304, headers=headers)
        else:
            route.fulfill(status=200, content_type="application/json", headers=headers, body=json.dumps(MOCK_TREE))

    page.route("**/api.github.com/**/git/trees/**", answer)
    goto_spa(page, server)
    page.wait_for_selector(".talk-item", timeout=10000)

    page.evaluate("() => SPA.refreshManifest()")

    assert page.locator("#last-updated").text_content() == "✓ Up to date"
    assert page.locator(".talk-item").count() > 0
