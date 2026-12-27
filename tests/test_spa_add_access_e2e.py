"""E2E for who may add a talk: only a session with write access to the repo.

Without it there is no way through: a pull request from a fork cannot be set up
(its workflow token cannot push back to the fork), so the page offers none — no
header link, and the add page says who may add instead of showing the form.
Every GitHub endpoint is mocked."""

import json
from urllib.parse import quote

import pytest

from tests.test_spa_auth_actions_e2e import REVIEW_STATUS_UNASSIGNED, SPA_URL, _page, server  # noqa: F401

pytestmark = pytest.mark.e2e

ADD_DATA = {
    "t": "Access Probe Talk",
    "d": "2020-05-05",
    "u": "https://www.amruta.org/2020/05/05/access-probe-talk/",
    "v": [{"id": "1234", "h": "abcd"}],
    "tx": "Intro line.",
}
ADD_HASH = "#/add?data=" + quote(json.dumps(ADD_DATA), safe="")
ADD_LINK = '.view-header__link[href="#/add"]'


def _read_only(pg):
    pg.add_init_script("localStorage.setItem('sy_gh_no_write', '1');")
    pg.route(
        "**/api.github.com/repos/sy-tools/sy-subtitles",
        lambda r: r.fulfill(
            status=200, content_type="application/json", body=json.dumps({"permissions": {"push": False}})
        ),
    )


def _wait_index(pg):
    pg.wait_for_function("() => document.getElementById('view-index').classList.contains('active')", timeout=10000)
    pg.wait_for_selector(".talk-item", timeout=10000)


def test_the_header_offers_adding_only_with_write_access(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.goto(f"{server}{SPA_URL}")
    _wait_index(pg)
    assert not pg.locator(ADD_LINK).is_visible()
    ctx.close()

    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _read_only(pg)
    pg.goto(f"{server}{SPA_URL}")
    _wait_index(pg)
    assert not pg.locator(ADD_LINK).is_visible()
    ctx.close()

    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.goto(f"{server}{SPA_URL}")
    _wait_index(pg)
    assert pg.locator(ADD_LINK).is_visible()
    ctx.close()


@pytest.mark.parametrize("hash_", [ADD_HASH, "#/add"], ids=["bookmarklet-data", "setup"])
def test_signed_out_the_add_page_asks_to_sign_in(server, browser, hash_):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.goto(f"{server}{SPA_URL}{hash_}")
    pg.wait_for_selector("#add-state-access", state="visible", timeout=10000)
    assert pg.locator("#add-access-sign-in").is_visible()
    assert not pg.locator("#add-form").is_visible()
    assert not pg.locator("#add-state-setup").is_visible()
    assert pg.evaluate("SPA.submitAddTalk()") is False
    assert pg.evaluate("window.__opened") == []
    ctx.close()


def test_read_only_the_add_page_says_who_may_add(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _read_only(pg)
    pg.goto(f"{server}{SPA_URL}{ADD_HASH}")
    pg.wait_for_selector("#add-state-access", state="visible", timeout=10000)
    assert not pg.locator("#add-access-sign-in").is_visible()
    assert not pg.locator("#add-form").is_visible()
    ctx.close()


def test_signing_in_on_the_add_page_shows_the_form_it_was_handed(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.goto(f"{server}{SPA_URL}{ADD_HASH}")
    pg.wait_for_selector("#add-state-access", state="visible", timeout=10000)
    pg.evaluate(
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'}));"
        "updateAuthUI();"
    )
    pg.wait_for_selector("#add-form", state="visible", timeout=5000)
    assert not pg.locator("#add-state-access").is_visible()
    assert pg.input_value("#add-title") == "Access Probe Talk"
    ctx.close()


def test_a_writer_typing_is_not_reset_by_an_auth_repaint(server, browser):  # noqa: F811
    """updateAuthUI() runs on more than sign-in; while access is unchanged it
    must not rebuild the form from the address over what was typed."""
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.goto(f"{server}{SPA_URL}{ADD_HASH}")
    pg.wait_for_selector("#add-form", state="visible", timeout=10000)
    pg.fill("#add-title", "Typed Over")
    pg.evaluate("updateAuthUI()")
    assert pg.input_value("#add-title") == "Typed Over"
    ctx.close()


def test_a_writer_whose_link_holds_no_talk_is_told_its_data_could_not_be_read(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.goto(f"{server}{SPA_URL}#/add?data=null")
    pg.wait_for_selector("#add-state-parse-error", state="visible", timeout=10000)
    assert not pg.locator("#add-form").is_visible()
    assert not pg.locator("#add-state-error").is_visible()
    ctx.close()


def test_a_writer_whose_link_holds_a_malformed_talk_is_told_its_data_could_not_be_read(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    payload = quote(json.dumps({"u": "https://www.amruta.org/1978/10/02/x/", "v": "abc"}), safe="")
    pg.goto(f"{server}{SPA_URL}#/add?data={payload}")
    pg.wait_for_selector("#add-state-parse-error", state="visible", timeout=10000)
    assert not pg.locator("#add-form").is_visible()
    assert errors == []
    ctx.close()
