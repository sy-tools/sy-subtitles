"""E2E: every 15 minutes the page asks whether ↻ would bring anything new, and
says so only on the button: greener, with the news on hover."""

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

TREE_COMMIT = "c" * 40
NEWER_COMMIT = "d" * 40
RUNNING = {"shell": "aaaaaaaaaaaa", "at": 100}
NEWER_DEPLOY = {"shell": "bbbbbbbbbbbb", "at": 200}
FRESH = "refresh-btn--fresh"
REST_NAME = "Check for updates"
FRESH_TITLE = "A fresh update is available"
FRESH_NAME = "Check for updates — a fresh update is available"


def _serve(pg, state):
    def tree(route):
        route.fulfill(
            status=200,
            content_type="application/json",
            headers={
                "ETag": f'"{state["tree"]}"',
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Expose-Headers": "ETag",
            },
            body=json.dumps({**MOCK_TREE, "sha": state["tree"]}),
        )

    def head(route):
        if state.get("down"):
            route.fulfill(status=403, headers={"Access-Control-Allow-Origin": "*"}, body='{"message":"rate limit"}')
        else:
            route.fulfill(status=200, headers={"Access-Control-Allow-Origin": "*"}, body=state["head"])

    def deployed(route):
        if state.get("down"):
            route.abort()
        else:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(state["deployed"]))

    pg.route("**/api.github.com/**/git/trees/**", tree)
    pg.route("**/api.github.com/repos/*/*/commits/*", head)
    pg.route("**/version.json*", deployed)


def _boot(spa, pg, state):
    _serve(pg, state)
    goto_spa(pg, spa)
    pg.wait_for_selector(".talk-item", timeout=10000)
    pg.evaluate("r => { APP_SHELL_VERSION = r.shell; APP_DEPLOY_AT = String(r.at); }", RUNNING)


def _is_fresh(pg):
    return pg.evaluate(f"() => document.getElementById('refresh-btn').classList.contains('{FRESH}')")


def _attr(pg, name):
    return pg.locator("#refresh-btn").get_attribute(name)


def _state(head=TREE_COMMIT, deployed=RUNNING):
    return {"tree": TREE_COMMIT, "head": head, "deployed": deployed}


def test_nothing_new_leaves_the_button_as_it_is(server, page):  # noqa: F811
    _boot(server, page, _state())
    page.evaluate("() => SPA.checkForUpdate()")
    assert not _is_fresh(page)
    assert _attr(page, "title") == REST_NAME
    assert _attr(page, "aria-label") == REST_NAME


def test_a_newer_commit_turns_the_button_green_with_the_news_on_hover(server, page):  # noqa: F811
    _boot(server, page, _state(head=NEWER_COMMIT))
    page.evaluate("() => SPA.checkForUpdate()")
    assert _is_fresh(page)
    assert _attr(page, "title") == FRESH_TITLE
    assert _attr(page, "aria-label") == FRESH_NAME


def test_a_newer_deploy_turns_the_button_green(server, page):  # noqa: F811
    _boot(server, page, _state(deployed=NEWER_DEPLOY))
    page.evaluate("() => SPA.checkForUpdate()")
    assert _is_fresh(page)


def test_an_older_deploy_is_no_news(server, page):  # noqa: F811
    _boot(server, page, _state(deployed={"shell": "cccccccccccc", "at": 50}))
    page.evaluate("() => SPA.checkForUpdate()")
    assert not _is_fresh(page)


def test_a_check_that_cannot_reach_anything_keeps_the_mark(server, page):  # noqa: F811
    state = _state(head=NEWER_COMMIT)
    _boot(server, page, state)
    page.evaluate("() => SPA.checkForUpdate()")
    assert _is_fresh(page)
    state["down"] = True
    page.evaluate("() => SPA.checkForUpdate()")
    assert _is_fresh(page)


def test_the_hint_follows_a_language_switch(server, page):  # noqa: F811
    _boot(server, page, _state(head=NEWER_COMMIT))
    page.evaluate("() => SPA.checkForUpdate()")
    page.evaluate("() => { if (currentLang !== 'uk') SPA.toggleLang(); }")
    assert _attr(page, "title") == "Доступне свіже оновлення"
    assert _attr(page, "aria-label") == "Перевірити оновлення — доступне свіже оновлення"


def test_the_refresh_brings_the_news_and_takes_the_mark_away(server, page):  # noqa: F811
    state = _state(head=NEWER_COMMIT)
    _boot(server, page, state)
    page.evaluate("() => SPA.checkForUpdate()")
    assert _is_fresh(page)
    state["tree"] = NEWER_COMMIT
    page.evaluate("() => SPA.refreshManifest()")
    assert not _is_fresh(page)
    assert page.evaluate("() => manifest.commitSha") == NEWER_COMMIT
    page.evaluate("() => SPA.checkForUpdate()")
    assert not _is_fresh(page)
    assert _attr(page, "title") == REST_NAME


def test_the_check_runs_by_itself_after_15_minutes(server, page):  # noqa: F811
    page.clock.install()
    _boot(server, page, _state(head=NEWER_COMMIT))
    page.clock.run_for("14:00")
    assert not _is_fresh(page)
    page.clock.run_for("01:01")
    page.wait_for_function(f"() => document.getElementById('refresh-btn').classList.contains('{FRESH}')", timeout=5000)


def test_a_hidden_page_is_not_checked_until_it_is_shown(server, page):  # noqa: F811
    page.clock.install()
    _boot(server, page, _state(head=NEWER_COMMIT))
    page.evaluate(
        "() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })"
    )
    page.clock.run_for("30:00")
    page.wait_for_timeout(300)
    assert not _is_fresh(page)
    page.evaluate(
        "() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })"
    )
    page.clock.run_for("01:00")
    page.wait_for_function(f"() => document.getElementById('refresh-btn').classList.contains('{FRESH}')", timeout=5000)
