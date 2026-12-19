"""Browser tests fail on a Content-Security-Policy violation.

The app's policy is a <meta> in site/index.html: GitHub Pages sets no
headers, and a <meta> policy can name no report endpoint, so in production a
load the policy blocks is silent — a player that never appears, a sign-in
that hangs. These tests are the only place a violation is heard.

Two channels, as no single one is heard in every engine: the page's own
`securitypolicyviolation` event, reported out through a binding (so it
survives the page closing before the test ends), and the console line the
engine writes for a violation.

Only the app's documents count. A real player's iframe enforces its
provider's own policy, and what that blocks is the provider's business.
"""

import json
import re
from urllib.parse import urlparse

BINDING = "__syCspViolation"

# Where the tests serve the app, and where Pages does.
APP_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "sy-tools.github.io"})

INIT_SCRIPT = """
document.addEventListener('securitypolicyviolation', function (e) {
  var report = window.BINDING;
  if (typeof report !== 'function') return;
  report({
    document: e.documentURI,
    directive: e.effectiveDirective || e.violatedDirective,
    blocked: e.blockedURI,
    source: e.sourceFile,
    line: e.lineNumber,
  });
}, true);
""".replace("BINDING", BINDING)

# As each engine words it — Chromium: "Loading the image '…' violates the
# following Content Security Policy directive", "… Refused to connect because it
# violates the document's Content Security Policy"; WebKit: "Refused to load …
# because it does not appear in the img-src directive of the Content Security
# Policy"; Firefox: '[JavaScript Error: "Content-Security-Policy: The page’s
# settings blocked …'. Chromium's warning that a directive is ignored in a
# <meta> is matched too: it is a policy that does less than it says.
_CONSOLE_VIOLATION = re.compile(r"Content Security Policy|Content-Security-Policy: ")


def is_app_document(url):
    return urlparse(url or "").hostname in APP_HOSTS


def _console_document(message):
    # Chromium and WebKit leave the location empty for most violations; the
    # page they were logged on is then the best attribution there is.
    url = (message.location or {}).get("url")
    if url:
        return url
    return message.page.url if message.page else ""


class CspGuard:
    def __init__(self):
        self.violations = []

    def _on_event(self, _source, violation):
        if is_app_document(violation.get("document")):
            self.violations.append(json.dumps(violation, sort_keys=True))

    def _on_console(self, message):
        if not _CONSOLE_VIOLATION.search(message.text):
            return
        if is_app_document(_console_document(message)):
            self.violations.append(message.text)

    def attach(self, context):
        context.expose_binding(BINDING, self._on_event)
        context.add_init_script(INIT_SCRIPT)
        context.on("console", self._on_console)


CSP = CspGuard()
