"""The app's Content-Security-Policy, as site/index.html ships it.

What the policy must allow is held by the browser tests (tests/e2e_csp.py
fails any test whose page breaks it); this holds what it must never become.
"""

import ast
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlparse

import pytest

TESTS = Path(__file__).parent
SITE = TESTS.parent / "site"
INDEX = SITE / "index.html"

# A <meta> policy ignores these (Chromium says so in the console): kept out, so
# the policy never reads as stricter than it is.
META_IGNORED = {"frame-ancestors", "report-uri", "report-to", "sandbox"}
SCHEME_WIDE = {"*", "http:", "https:", "ws:", "wss:"}
LOCAL_HOSTS = {"localhost", "127.0.0.1", "[::1]", "::1"}


class _Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.policies = []
        self.loads_before_policy = []
        self.preloads = []
        self.preloads_after_a_script = []
        self.own_files = []
        self.inline_scripts = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and not attrs.get("src"):
            self.inline_scripts.append(self.getpos()[0])
        if tag == "meta" and (attrs.get("http-equiv") or "").lower() == "content-security-policy":
            self.policies.append(attrs.get("content") or "")
        elif tag in ("script", "link", "style", "img", "iframe") and not self.policies:
            self.loads_before_policy.append(tag)
        rel = attrs.get("rel")
        if tag == "link" and rel == "preload":
            self.preloads.append((attrs.get("as"), attrs.get("href")))
            if any(kind == "script" for kind, _ in self.own_files):
                self.preloads_after_a_script.append(attrs.get("href"))
        elif tag == "link" and rel == "stylesheet":
            self.own_files.append(("style", attrs.get("href")))
        elif tag == "script" and attrs.get("src"):
            self.own_files.append(("script", attrs.get("src")))


def _head():
    parser = _Head()
    parser.feed(INDEX.read_text(encoding="utf-8"))
    return parser


def parse_policy(policy):
    directives = {}
    for part in policy.split(";"):
        tokens = part.split()
        if not tokens:
            continue
        name = tokens[0].lower()
        assert name not in directives, f"{name} is given twice"
        directives[name] = tokens[1:]
    return directives


@pytest.fixture(scope="module")
def policy():
    head = _head()
    assert len(head.policies) == 1, head.policies
    return parse_policy(head.policies[0])


def _remote_sources(policy):
    return [s for sources in policy.values() for s in sources if "://" in s]


def test_the_policy_comes_before_anything_it_governs():
    assert _head().loads_before_policy == []


def test_every_script_and_stylesheet_is_fetched_from_the_start():
    head = _head()
    assert sorted(head.preloads) == sorted(head.own_files)
    assert head.preloads_after_a_script == []


def test_no_script_runs_inline():
    # script-src allows no inline code, so an inline block added back would be
    # refused in every browser, and only the e2e lanes would notice.
    assert _head().inline_scripts == [], "inline <script> on these lines: move it into a site/js file"


def test_inline_script_is_refused(policy):
    assert "'unsafe-inline'" not in policy["script-src"]
    assert not any(s.startswith(("'nonce-", "'sha")) for s in policy["script-src"])


def test_nothing_falls_back_to_anything_but_the_apps_own_origin(policy):
    assert policy["default-src"] == ["'self'"]


def test_plugins_and_base_rewrites_are_refused(policy):
    assert policy["object-src"] == ["'none'"]
    assert policy["base-uri"] == ["'none'"]


def test_no_directive_a_meta_policy_ignores(policy):
    assert META_IGNORED.isdisjoint(policy)


def test_no_source_allows_a_whole_scheme(policy):
    for name, sources in policy.items():
        assert SCHEME_WIDE.isdisjoint(sources), name


def test_eval_stays_refused(policy):
    assert all("'unsafe-eval'" not in sources for sources in policy.values())


def test_every_remote_source_is_a_named_https_host(policy):
    for source in _remote_sources(policy):
        url = urlparse(source)
        assert url.scheme == "https", source
        assert url.path in ("", "/"), source
        named = (url.hostname or "").removeprefix("*.")
        assert "*" not in named, source
        if named != url.hostname:
            # A wildcard under a registry or a shared host (*.github.io) is
            # anyone's site.
            assert named.count(".") >= 2, source


def test_the_shipped_page_names_no_local_host(policy):
    hosts = {urlparse(s).hostname for s in _remote_sources(policy)}
    assert LOCAL_HOSTS.isdisjoint(hosts)


def _js_constant(path, name):
    match = re.search(rf"var {name} = '([^']+)'", path.read_text(encoding="utf-8"))
    assert match, name
    return match.group(1)


def _origin(url):
    u = urlparse(url)
    return f"{u.scheme}://{u.netloc}"


def test_the_sign_in_worker_is_reachable(policy):
    worker = _js_constant(SITE / "js" / "app.js", "APP_GH_EXCHANGE_URL")
    assert _origin(worker) in policy["connect-src"]


@pytest.mark.parametrize("name", ["VIMEO_SDK_URL", "YT_API_URL"])
def test_each_players_api_script_may_load(policy, name):
    assert _origin(_js_constant(SITE / "js" / "video_player.js", name)) in policy["script-src"]


def test_the_help_videos_may_load(policy):
    help_videos = (SITE / "js" / "help_videos.js").read_text(encoding="utf-8")
    owner = re.search(r"DEFAULT_HELP_REPO = '([^/']+)/", help_videos).group(1)
    pages = f"https://{owner.lower()}.github.io"
    assert pages in policy["connect-src"]
    assert pages in policy["media-src"]


def test_no_browser_test_turns_the_policy_off():
    switch = "bypass_" + "csp"
    offenders = sorted(p.name for p in TESTS.glob("*.py") if switch in p.read_text(encoding="utf-8"))
    assert offenders == []


# What Playwright calls rather than evaluates: anything else it evaluates by
# eval() in the page on every poll, which the policy refuses.
FUNCTION_PREDICATE = re.compile(r"^\s*(?:async\b|function\b|\([^()]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)")


def _literal(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(v.value if isinstance(v, ast.Constant) else "x" for v in node.values)
    return None


def test_every_wait_for_function_predicate_is_a_function():
    offenders = []
    for path in sorted(TESTS.glob("test_*.py")):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.Call) and getattr(node.func, "attr", None) == "wait_for_function" and node.args:
                predicate = _literal(node.args[0])
                if predicate is not None and not FUNCTION_PREDICATE.match(predicate):
                    offenders.append(f"{path.name}:{node.lineno}")
    assert offenders == []


def test_no_inline_handler_attribute_may_run(policy):
    # Inline <script> blocks run under script-src; an on*= attribute answers to
    # this alone.
    assert policy["script-src-attr"] == ["'none'"]
