"""The add-talk bookmark, end to end, as a person uses it.

The SPA offers a javascript: link to drag to the bookmarks bar; pressed on an
amruta.org talk page it loads the app's bookmarklet.js, which scrapes the page
and opens the app's add form with the result. Both sites are public in
production, so here both are served under their real https origins (routed to
local content): a test page on localhost would not catch what a browser does
between two real sites, and a loopback app is refused by Chromium outright.
"""

import json
from urllib.parse import unquote, urlparse

import pytest

from tests.test_preview_spa import server, spa_path  # noqa: F401 — fixtures

pytestmark = pytest.mark.e2e

APP = "https://sy-tools.github.io/sy-subtitles/"
TALK_URL = "https://www.amruta.org/2020/05/05/my-test-talk/"
OTHER_URL = "https://example.org/some/page/"
TALK_TITLE = "My Test Talk"
TALK_PAGE = (
    "<!doctype html><html><head><title>talk</title></head><body>"
    f'<h1 class="entry-title">{TALK_TITLE}</h1>'
    '<div class="entry-content"><p>A paragraph with plenty of words so it is kept by the scraper.</p></div>'
    "</body></html>"
)
OTHER_PAGE = "<!doctype html><html><body><p>Not a talk page.</p></body></html>"


def _serve_page(context, url, html):
    context.route(url, lambda route: route.fulfill(status=200, content_type="text/html", body=html))


@pytest.fixture
def context(browser, server):  # noqa: F811
    ctx = browser.new_context()
    ctx.route(
        f"{APP}**",
        lambda route: route.fulfill(
            response=route.fetch(url=server + "/" + urlparse(route.request.url).path.removeprefix("/sy-subtitles/"))
        ),
    )
    ctx.add_init_script(
        "if (location.origin === 'https://sy-tools.github.io') {"
        " localStorage.setItem('sy_gh_token', 'gho_e2e');"
        " localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'})); }"
    )
    ctx.route(
        "**/api.github.com/repos/*/*",
        lambda route: route.fulfill(
            status=200, content_type="application/json", body=json.dumps({"permissions": {"push": True}})
        ),
    )
    _serve_page(ctx, TALK_URL, TALK_PAGE)
    _serve_page(ctx, OTHER_URL, OTHER_PAGE)
    yield ctx
    ctx.close()


def _bookmark_code(context):
    app = context.new_page()
    app.goto(f"{APP}index.html#/add")
    href = app.locator("#bookmarklet-link").get_attribute("href")
    app.close()
    assert href.startswith("javascript:"), href
    return unquote(href.removeprefix("javascript:"))


def _press_bookmark_on(context, url):
    code = _bookmark_code(context)
    site = context.new_page()
    site.goto(url)
    with context.expect_page() as opened:
        site.evaluate("(code) => { (0, eval)(code); }", code)
    app = opened.value
    app.wait_for_load_state()
    return app


def test_the_bookmark_on_a_talk_page_opens_the_add_form_filled_from_it(context):
    app = _press_bookmark_on(context, TALK_URL)
    assert app.url.startswith(f"{APP}index.html#/add?data=")
    app.wait_for_selector("#add-form", state="visible")
    assert app.input_value("#add-title") == TALK_TITLE
    assert app.input_value("#add-url") == TALK_URL


def test_the_bookmark_elsewhere_opens_the_app_saying_it_is_the_wrong_site(context):
    app = _press_bookmark_on(context, OTHER_URL)
    app.wait_for_selector("#add-state-error", state="visible")
    assert not app.locator("#add-form").is_visible()
