"""The add-talk bookmark, end to end, as a person uses it.

The SPA offers a javascript: link to drag to the bookmarks bar; pressed on an
amruta.org talk page it loads the app's bookmarklet.js, which scrapes the page
and opens the app's add form with the result. Both sites are public in
production, so here both are served under their real https origins (routed to
local content): a test page on localhost would not catch what a browser does
between two real sites, and a loopback app is refused by Chromium outright.
"""

import json
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

pytestmark = pytest.mark.e2e

SITE = Path(__file__).parent.parent / "site"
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


def _serve_app(route):
    file = SITE / (urlparse(route.request.url).path.removeprefix("/sy-subtitles/") or "index.html")
    if file.is_file():
        route.fulfill(path=file)
    else:
        route.fulfill(status=404)


@pytest.fixture
def context(browser):
    # Under its real origin the app registers its service worker, and only
    # Chromium routes what a worker requests. Firefox installs it from the
    # deployed site, past the offline guard, and the worker then takes the
    # page: no route answers its requests any more, the permission one included.
    ctx = browser.new_context(service_workers="block")
    ctx.route(f"{APP}**", _serve_app)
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


def test_the_app_under_its_real_origin_gets_no_service_worker(context):
    app = context.new_page()
    app.goto(f"{APP}index.html#/add")
    assert app.evaluate("() => navigator.serviceWorker.getRegistration().then(found => !!found)") is False
