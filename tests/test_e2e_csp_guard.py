import functools
import http.server
import threading

import pytest

from tests.e2e_csp import CSP, CspGuard
from tools.serve_auth_local import SpaHTTPServer

pytestmark = pytest.mark.e2e

FOREIGN_PAGE = "https://www.youtube.com/embed/csp"

# Resolves once the page has seen a violation, so the guard's own listener
# (registered first, by the init script) has already reported it.
VIOLATION_SEEN = """new Promise(done => {
  if (window.__violated) return done();
  document.addEventListener('securitypolicyviolation', () => done(), {once: true});
})"""


def _page_html(policy, body):
    return (
        f'<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="{policy}">'
        "<script>document.addEventListener('securitypolicyviolation', () => { window.__violated = true; });</script>"
        f"{body}"
    )


@pytest.fixture
def site(tmp_path):
    (tmp_path / "pixel.png").write_bytes(b"")
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=tmp_path)
    httpd = SpaHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    def serve(policy, body=""):
        (tmp_path / "csp.html").write_text(_page_html(policy, body), encoding="utf-8")
        return f"http://127.0.0.1:{httpd.server_address[1]}/csp.html"

    yield serve
    httpd.shutdown()
    httpd.server_close()


@pytest.fixture
def page(browser):
    ctx = browser.new_context()
    yield ctx.new_page()
    ctx.close()


def _taken(page):
    page.evaluate(VIOLATION_SEEN)
    page.close()
    violations, CSP.violations = CSP.violations, []
    return violations


def test_a_blocked_image_is_reported(page, site):
    page.goto(site("img-src 'none'", '<img src="pixel.png">'))
    violations = _taken(page)
    assert any("img-src" in v for v in violations), violations


def test_a_blocked_connection_is_reported(page, site):
    page.goto(site("connect-src 'self'"))
    page.evaluate("fetch('https://api.github.com/user').then(() => 0, () => 0)")
    violations = _taken(page)
    assert any("connect-src" in v for v in violations), violations


def test_a_blocked_script_is_reported(page, site):
    page.goto(site("script-src 'self' 'unsafe-inline'"))
    page.evaluate(
        """new Promise(done => {
             const s = document.createElement('script');
             s.src = 'https://www.youtube.com/iframe_api';
             s.onerror = done;
             s.onload = done;
             document.head.appendChild(s);
           })"""
    )
    violations = _taken(page)
    assert any("script-src" in v for v in violations), violations


def test_a_foreign_documents_own_policy_is_not_the_apps(page):
    page.route(
        FOREIGN_PAGE,
        lambda r: r.fulfill(status=200, content_type="text/html", body=_page_html("connect-src 'none'", "")),
    )
    page.goto(FOREIGN_PAGE)
    page.evaluate("fetch('https://api.github.com/user').then(() => 0, () => 0)")
    assert _taken(page) == []


APP_URL = "http://127.0.0.1:8000/"


class FakeMessage:
    def __init__(self, text, url="", page_url=APP_URL):
        self.text = text
        self.location = {"url": url, "lineNumber": 0, "columnNumber": 0}
        self.page = type("Page", (), {"url": page_url})()


# As Chromium, WebKit and Firefox log them (Playwright 1.65).
ENGINE_LINES = [
    (
        "Loading the image 'http://127.0.0.1:8000/pixel.png' violates the following Content Security Policy "
        "directive: \"img-src 'none'\". The action has been blocked."
    ),
    (
        "Fetch API cannot load https://cdn.example.org/x. Refused to connect because it violates the "
        "document's Content Security Policy."
    ),
    (
        "Refused to connect to https://cdn.example.org/x because it does not appear in the connect-src "
        "directive of the Content Security Policy."
    ),
    (
        '[JavaScript Error: "Content-Security-Policy: The page\u2019s settings blocked the loading of a resource '
        "(connect-src) at https://cdn.example.org/x because it violates the following directive: "
        "\u201cconnect-src 'self'\u201d\"]"
    ),
]


@pytest.mark.parametrize("text", ENGINE_LINES)
def test_each_engines_console_line_for_a_violation_is_heard(text):
    guard = CspGuard()
    guard._on_console(FakeMessage(text, url=APP_URL))
    guard._on_console(FakeMessage(text, url=FOREIGN_PAGE))
    guard._on_console(FakeMessage("Failed to load resource: net::ERR_FAILED", url=APP_URL))
    assert guard.violations == [text]


def test_a_console_line_without_a_location_is_the_pages():
    guard = CspGuard()
    guard._on_console(FakeMessage(ENGINE_LINES[2]))
    guard._on_console(FakeMessage(ENGINE_LINES[2], page_url=FOREIGN_PAGE))
    assert guard.violations == [ENGINE_LINES[2]]
