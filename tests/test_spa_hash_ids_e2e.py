"""A talk link is written by anyone: its ids must not steer a raw read elsewhere.

A backslash in a URL path is a slash to the browser, so an id like ``..\\..\\evil``
climbed out of the commit the app reads at, into another repository or a fork's
commit, whose text the service worker then kept under the real file's key.
"""

import pytest

from tests.test_preview_spa import (  # noqa: F401 — fixtures
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

LINKS = [
    r"#/review/..\..\..\..\evil\repo\main\x",
    r"#/preview/x/..\..\..\ffffffffffffffffffffffffffffffffffffffff\talks\T\V\final\uk.srt?v=1#",
]


@pytest.mark.parametrize("link", LINKS, ids=["review", "preview"])
def test_a_link_with_a_path_for_an_id_opens_the_index_and_reads_nothing_by_it(server, page, link):  # noqa: F811
    asked = []
    page.on("request", lambda r: asked.append(r.url))
    goto_spa(page, server)
    page.wait_for_selector(".talk-item", timeout=15000)
    page.evaluate("(h) => { location.hash = h; }", link)
    page.wait_for_function("() => location.hash === ''", timeout=15000)
    page.wait_for_selector(".talk-item", timeout=15000)
    assert page.locator("#view-review.active, #view-preview.active").count() == 0
    assert not [u for u in asked if "evil" in u or "ffffffff" in u]
