"""Browser tests run offline: a request that leaves this machine is cut.

A test that reaches the network reads whatever production holds at that moment
(roles.yaml, the source-check index), so its outcome moves with the repo's
live state, not with the code under test. A test's own route still answers
first: Playwright runs the most recently registered route before older ones,
and this one is registered when the context is made.

A cut request to a service the app is built on is expected; one to any other
host means the page grew a third-party dependency, and fails the test.
"""

import re
from urllib.parse import urlparse

from tests.e2e_csp import CSP
from tests.e2e_i18n import I18N

REMOTE = re.compile(r"^https?://(?!(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?/)")

APP_SERVICES = frozenset(
    {
        "api.github.com",
        "github.com",
        "raw.githubusercontent.com",
        "sy-subtitles-oauth.sy-tools.workers.dev",
        "player.vimeo.com",
        "www.youtube.com",
        "i.ytimg.com",
        "player.mediadelivery.net",
        "iframe.mediadelivery.net",
    }
)


class Guard:
    def __init__(self):
        self.online = False
        self.strangers = []

    def handle(self, route):
        if self.online:
            route.fallback()
            return
        url = route.request.url
        if urlparse(url).hostname not in APP_SERVICES:
            self.strangers.append(url)
        route.abort("blockedbyclient")

    def attach(self, context):
        context.route(REMOTE, self.handle)


GUARD = Guard()


class OfflineBrowser:
    def __init__(self, browser, guard=GUARD, init_scripts=(), context_defaults=None, csp=CSP, i18n=I18N):
        self._browser = browser
        self._guard = guard
        self._csp = csp
        self._i18n = i18n
        self._init_scripts = tuple(init_scripts)
        # A device profile (conftest.E2E_DEVICE): every context starts as that
        # phone, and what a test asks for itself (a viewport, a locale) wins.
        # No service worker unless a test of the worker asks for one: only
        # Chromium routes what a worker requests, so elsewhere its requests pass
        # both the guard and the test's own routes (#2238 installed the deployed
        # worker that way).
        self._context_defaults = {"service_workers": "block", **(context_defaults or {})}

    def _prepare(self, context):
        self._guard.attach(context)
        self._csp.attach(context)
        self._i18n.attach(context)
        for script in self._init_scripts:
            context.add_init_script(script)

    def started_with(self, **settings):
        """The same browser once more, with what only its launch can set."""
        other = self._browser.browser_type.launch(**settings)
        return OfflineBrowser(other, self._guard, self._init_scripts, self._context_defaults, self._csp, self._i18n)

    def new_context(self, *args, **kwargs):
        context = self._browser.new_context(*args, **{**self._context_defaults, **kwargs})
        self._prepare(context)
        return context

    def new_page(self, *args, **kwargs):
        page = self._browser.new_page(*args, **{**self._context_defaults, **kwargs})
        self._prepare(page.context)
        return page

    def __getattr__(self, name):
        return getattr(self._browser, name)
