import pytest

from tests.e2e_offline import GUARD, Guard

pytestmark = pytest.mark.e2e


class FakeRoute:
    def __init__(self, url):
        self.request = type("Request", (), {"url": url})()
        self.outcome = None

    def abort(self, error_code=None):
        self.outcome = "aborted"

    def fallback(self):
        self.outcome = "network"


def test_a_request_to_an_unknown_host_is_cut_and_reported():
    guard = Guard()
    route = FakeRoute("https://cdn.example.org/lib.js")
    guard.handle(route)
    assert route.outcome == "aborted"
    assert guard.strangers == ["https://cdn.example.org/lib.js"]


def test_a_request_to_a_service_the_app_is_built_on_is_cut_quietly():
    guard = Guard()
    for url in (
        "https://raw.githubusercontent.com/sy-tools/sy-subtitles/main/roles.yaml",
        "https://api.github.com/repos/o/r",
        "https://player.vimeo.com/api/player.js",
        "https://www.youtube.com/iframe_api",
        "https://i.ytimg.com/vi/x/hqdefault.jpg",
    ):
        route = FakeRoute(url)
        guard.handle(route)
        assert route.outcome == "aborted", url
    assert guard.strangers == []


def test_a_real_network_test_reaches_the_network():
    guard = Guard()
    guard.online = True
    route = FakeRoute("https://cdn.example.org/lib.js")
    guard.handle(route)
    assert route.outcome == "network"
    assert guard.strangers == []


def test_the_browser_cannot_reach_another_host(browser):
    ctx = browser.new_context()
    try:
        page = ctx.new_page()
        page.goto("about:blank")
        failed = page.evaluate("fetch('https://cdn.example.org/lib.js').then(() => false, () => true)")
        assert failed
        assert GUARD.strangers == ["https://cdn.example.org/lib.js"]
    finally:
        GUARD.strangers.clear()
        ctx.close()


def test_a_pages_own_route_still_wins_over_the_guard(browser):
    page = browser.new_page()
    try:
        page.route("https://raw.githubusercontent.com/**", lambda r: r.fulfill(status=200, body="ok"))
        page.goto("about:blank")
        body = page.evaluate("fetch('https://raw.githubusercontent.com/o/r/main/roles.yaml').then(r => r.text())")
        assert body == "ok"
    finally:
        page.close()
