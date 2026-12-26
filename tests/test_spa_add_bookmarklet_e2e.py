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
from urllib.parse import quote, unquote, urlparse

import pytest
import yaml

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
    ctx = browser.new_context()
    ctx.route(f"{APP}**", _serve_app)
    ctx.add_init_script(
        "if (location.origin === 'https://sy-tools.github.io') {"
        " localStorage.setItem('sy_gh_token', 'gho_e2e');"
        " localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'})); }"
    )
    # First, so the specific one below wins: the made-up token must not reach
    # GitHub, whose 401 signs the page out.
    ctx.route(
        "**/api.github.com/**",
        lambda route: route.fulfill(
            status=200, content_type="application/json", body=json.dumps({"sha": "x", "tree": [], "truncated": False})
        ),
    )
    ctx.route("**/raw.githubusercontent.com/**", lambda route: route.fulfill(status=404, body=""))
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


# Stands in for the GitHub writes: what submit would send.
CAPTURE = """() => {
  window._submitted = [];
  submitFilesPr = (api, token, opts) => { window._submitted.push(opts); return new Promise(() => {}); };
}"""
MIRROR = "1Syntheticdriveid00abcdefghijklmn"


def _ready_to_submit(app):
    app.wait_for_selector("#add-form", state="visible")
    app.wait_for_function("() => !document.getElementById('add-submit').disabled")
    app.evaluate(CAPTURE)


def _link(**extra):
    video = {"p": "yt", "id": "AbCdEfGhIjK", "gd": [MIRROR], "l": "A <b>Puja</b>"}
    data = {"t": TALK_TITLE, "d": "2020-05-05", "u": TALK_URL, "v": [video], "tx": "Text.", **extra}
    return f"{APP}index.html#/add?data={quote(json.dumps(data), safe='')}"


def _open_link(context, **extra):
    app = context.new_page()
    app.goto(_link(**extra))
    _ready_to_submit(app)
    return app


def test_a_form_the_bookmark_opened_is_sent_in_one_click(context):
    app = _press_bookmark_on(context, TALK_URL)
    app.wait_for_selector("#add-form", state="visible")
    app.fill("#add-date", "2020-05-05")
    _ready_to_submit(app)
    app.click("#add-submit")
    app.wait_for_function("() => window._submitted.length === 1")
    assert app.locator(".sy-modal").count() == 0


def test_a_form_any_other_link_opened_asks_first_and_shows_what_it_brings(context):
    app = _open_link(context)
    app.click("#add-submit")
    modal = app.locator(".sy-modal")
    modal.wait_for(state="visible")
    text = modal.inner_text()
    # The mirrors reach meta.yaml encoded, so nowhere else can a person read them.
    for link in (TALK_URL, "https://www.youtube.com/watch?v=AbCdEfGhIjK", MIRROR):
        assert link in text
    assert app.evaluate("window._submitted.length") == 0
    app.locator(".sy-modal-btn:not(.primary)").click()
    modal.wait_for(state="detached")
    assert app.evaluate("window._submitted.length") == 0

    app.click("#add-submit")
    app.locator(".sy-modal-btn.primary").click()  # waits until the button is enabled
    app.wait_for_function("() => window._submitted.length === 1")


@pytest.mark.parametrize("again", ["reload", "back"])
def test_a_link_followed_in_the_bookmarks_tab_still_asks_when_the_page_is_loaded_again(context, again):
    app = _press_bookmark_on(context, TALK_URL)
    app.wait_for_selector("#add-form", state="visible")
    # Not goto: Chromium takes the referrer away from an address that is typed.
    app.evaluate("(link) => { location.hash = new URL(link).hash; }", _link(t="Another talk"))
    # Leave only once the form shows this talk: on Back, Chromium fills a form's
    # fields as they stood when the page was left.
    app.wait_for_function("() => document.getElementById('add-title').value === 'Another talk'")
    if again == "reload":
        app.reload()
    else:
        app.goto(OTHER_URL)
        app.go_back()
    _ready_to_submit(app)
    assert app.input_value("#add-title") == "Another talk"
    assert urlparse(app.evaluate("document.referrer")).hostname == "www.amruta.org"
    app.click("#add-submit")
    app.locator(".sy-modal").wait_for(state="visible")
    assert app.evaluate("window._submitted.length") == 0


def test_the_question_cannot_be_answered_by_the_click_that_raised_it(context):
    """A page can sit over the app and collect a double click, or a held Enter."""
    app = _open_link(context)
    at_once = app.evaluate(
        """() => {
          document.getElementById('add-form').requestSubmit();
          const ok = document.querySelector('.sy-modal-btn.primary');
          ok.click();
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
          return { disabled: ok.disabled, open: !!document.querySelector('.sy-modal') };
        }"""
    )
    assert at_once == {"disabled": True, "open": True}
    app.wait_for_function("() => !document.querySelector('.sy-modal-btn.primary').disabled")
    assert app.evaluate("window._submitted.length") == 0
    assert app.evaluate("document.activeElement === document.querySelector('.sy-modal-btn.primary')")


def test_a_long_question_is_read_from_its_top(context):
    videos = [{"p": "yt", "id": "AbCdEfGhIjK", "gd": [MIRROR, MIRROR], "l": f"Puja {i}"} for i in range(6)]
    app = _open_link(context, v=videos)
    app.set_viewport_size({"width": 375, "height": 667})
    app.evaluate("document.getElementById('add-form').requestSubmit()")
    app.wait_for_function("() => !document.querySelector('.sy-modal-btn.primary').disabled")
    box = app.evaluate(
        "(({scrollTop, scrollHeight, clientHeight}) => [scrollTop, scrollHeight > clientHeight])"
        "(document.querySelector('.sy-modal'))"
    )
    assert box == [0, True]
    app.locator(".sy-modal-btn.primary").click()
    app.wait_for_function("() => window._submitted.length === 1")


def test_a_link_cannot_add_a_line_to_meta_yaml(context):
    app = _open_link(context, u=TALK_URL + "\u2028subtitle_omit: [a]")
    meta = yaml.safe_load(app.locator("#add-preview").text_content())
    assert "subtitle_omit" not in meta


def test_the_bookmark_elsewhere_opens_the_app_saying_it_is_the_wrong_site(context):
    app = _press_bookmark_on(context, OTHER_URL)
    app.wait_for_selector("#add-state-error", state="visible")
    assert not app.locator("#add-form").is_visible()


def test_the_app_under_its_real_origin_gets_no_service_worker(context):
    app = context.new_page()
    app.goto(f"{APP}index.html#/add")
    assert app.evaluate("() => navigator.serviceWorker.getRegistration().then(found => !!found)") is False
