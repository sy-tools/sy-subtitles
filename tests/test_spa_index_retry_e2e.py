"""The index's load-failure screen names what failed and offers to try again."""

import json

import pytest

from tests.test_preview_spa import (  # noqa: F401 — fixtures
    MOCK_TREE,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)
from tests.test_spa_dropped_request_e2e import ANSWER_BUDGET_MS

pytestmark = pytest.mark.e2e

TREES = "**/api.github.com/**/git/trees/**"
RETRY = "#index-status .app-loader__retry"


def _fail_trees(pg):
    pg.route(TREES, lambda route: route.abort("failed"))


def _serve_trees(pg):
    pg.unroute(TREES)
    pg.route(
        TREES, lambda route: route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE))
    )


@pytest.mark.mobile
def test_a_failed_index_load_says_the_talk_list_failed_not_a_transcript(server, page):  # noqa: F811
    _fail_trees(page)
    goto_spa(page, server)
    page.wait_for_selector("#index-status.status-error", timeout=15000)
    text = page.locator("#index-status-text").text_content()
    assert text.startswith(page.evaluate("t('index.load_error').plainText().split('{err}')[0]"))
    assert not text.startswith(page.evaluate("t('review.load_error').plainText().split('{err}')[0]"))


@pytest.mark.mobile
def test_try_again_loads_the_index_once_the_network_answers(server, page):  # noqa: F811
    _fail_trees(page)
    goto_spa(page, server)
    page.wait_for_selector("#index-status.status-error", timeout=15000)
    assert page.locator(RETRY).is_visible()
    _serve_trees(page)
    page.locator(RETRY).click()
    page.wait_for_selector(".talk-item", timeout=15000)
    assert not page.locator(RETRY).is_visible()


@pytest.mark.mobile
def test_try_again_takes_the_error_away_at_once(server, page):  # noqa: F811
    """Left there until the mark or the list comes, it reads as a button that did nothing."""
    _fail_trees(page)
    goto_spa(page, server)
    page.wait_for_selector("#index-status.status-error", timeout=15000)
    page.unroute(TREES)
    page.route(TREES, lambda route: None)
    page.locator(RETRY).click()
    assert not page.locator("#index-status.status-error").is_visible()


def test_no_try_again_while_the_index_is_loading(server, page):  # noqa: F811
    page.route(TREES, lambda route: None)
    goto_spa(page, server)
    page.wait_for_selector("#index-status:not([hidden])", timeout=15000)
    assert not page.locator(RETRY).is_visible()


@pytest.mark.mobile
def test_a_tree_request_never_answered_ends_in_try_again(server, page):  # noqa: F811
    # With no manifest kept from before, the silence ends the way a dropped
    # request does: an error the reader can try again from, not a loader for good.
    page.route(TREES, lambda route: None)
    goto_spa(page, server)
    page.wait_for_selector("#index-status.status-error", timeout=ANSWER_BUDGET_MS)
    assert page.locator(RETRY).is_visible()
    _serve_trees(page)
    page.locator(RETRY).click()
    page.wait_for_selector(".talk-item", timeout=15000)
