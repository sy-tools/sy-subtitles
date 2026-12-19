"""Serve the SPA locally with the GitHub-auth runtime hooks already injected.

Signing in locally needs `window.__SY_GH_EXCHANGE_URL` pointed at a
`wrangler dev` Worker. Typing it into the console does not work for the full
round trip: the OAuth callback handler in index.html runs during page load, so
by the time a human can retype the hook the callback has already been consumed.
This server injects the hooks as the first thing in <head>, so they exist
before any app code runs.

Usage:
    cd workers/oauth-exchange && npx wrangler dev     # Worker on :8787
    python -m tools.serve_auth_local                  # SPA on :8000
    open 'http://localhost:8000/?repo=sy-tools/sy-subtitles'

`http://localhost:8000` must be in the App's callback URLs and in the Worker's
ALLOWED_ORIGINS (workers/oauth-exchange/.dev.vars). See docs/github-app-setup.md.

Local development only — the injected hooks never ship; the deployed app uses
the constants in site/index.html. Its Content-Security-Policy is widened the
same way: the served page also lets the local Worker (and the Pages site of a
--help-repo under another owner) through, which the shipped policy names
neither of.
"""

import argparse
import contextlib
import functools
import http.server
import os
import re
from pathlib import Path
from urllib.parse import urlsplit

SITE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "site")

DEFAULT_EXCHANGE_URL = "http://localhost:8787/exchange"

_CSP_META = re.compile(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"')

# A file rather than an inline <script>, which a script-src without
# 'unsafe-inline' would refuse; outside site/, so no app file can shadow it.
HOOKS_PATH = "/__local_hooks.js"
HOOKS_TAG = f'<script src="{HOOKS_PATH}"></script>'


class SpaHTTPServer(http.server.ThreadingHTTPServer):
    """The server the SPA is served from here and in the browser tests.

    The page requests its ~40 scripts at once. http.server's defaults — one
    thread, a listen backlog of 5 — reset the excess connections (macOS) or
    leave them in SYN retransmits (Linux): a module silently fails to load, or
    the load crawls.

    Whatever handler it is given answers in HTTP/1.1, so the browser keeps its
    connections for the whole page. http.server's own HTTP/1.0 closes after
    every response: a page load is then some 70 connections, and each closed
    one holds its local port for 30 s (TIME_WAIT). macOS has 16 384 such ports;
    a parallel browser run takes them all, and connect() fails with
    EADDRNOTAVAIL — a navigation dies with net::ERR_ADDRESS_INVALID, or one
    script silently fails to load. A response therefore has to say its
    Content-Length: the connection no longer closes to end the body.

    A kept connection also needs TCP_NODELAY. http.server sends headers and
    body as two writes, and Nagle's algorithm holds the second until the
    browser acknowledges the first — which Linux delays by 40 ms when the
    browser has nothing to send, for every file of every page load.
    """

    allow_reuse_address = True
    request_queue_size = 128
    daemon_threads = True

    def __init__(self, server_address, handler, *args, **kwargs):
        super().__init__(server_address, _keeping_connections(handler), *args, **kwargs)

    def serve_forever(self, poll_interval=0.01):
        # shutdown() returns only when this loop next looks for it. At the
        # standard 0.5 s a browser test that serves the page for itself spent
        # a quarter of a second of every run waiting for its server to stop.
        super().serve_forever(poll_interval)


def _keeping_connections(handler):
    if isinstance(handler, functools.partial):
        return functools.partial(_keeping_connections(handler.func), *handler.args, **handler.keywords)
    return type(handler.__name__, (handler,), {"protocol_version": "HTTP/1.1", "disable_nagle_algorithm": True})


def injection(exchange_url, client_id, burn_ref="", help_repo="", gate_phrase=""):
    """The script that overrides the shipped auth constants, served at HOOKS_PATH.

    Only the exchange URL is required: the client id in index.html is public
    and correct for this App, so it is overridden only when explicitly given
    (e.g. to test against a second App).
    """
    lines = [f"window.__SY_GH_EXCHANGE_URL={_js_string(exchange_url)};"]
    if client_id:
        lines.append(f"window.__SY_GH_CLIENT_ID={_js_string(client_id)};")
    if burn_ref:
        lines.append(f"window.__SY_BURN_REF={_js_string(burn_ref)};")
    if help_repo:
        lines.append(f"window.__SY_HELP_REPO={_js_string(help_repo)};")
    if gate_phrase:
        lines.append(f"window.__SY_GATE_HASH={_js_string(_gate_hash(gate_phrase))};")
    return "".join(lines)


def _gate_hash(phrase):
    """The gate hash for `phrase`, with the KDF parameters read from
    site/js/passphrase_gate.js exactly as deploy-pages.yml reads them."""
    from tools.passphrase_gate import derive_hash

    js = (Path(SITE_DIR) / "js" / "passphrase_gate.js").read_text(encoding="utf-8")
    salt = re.search(r"GATE_SALT = '([0-9a-f]+)'", js).group(1)
    iterations = int(re.search(r"GATE_ITERATIONS = (\d+)", js).group(1))
    return derive_hash(phrase, salt, iterations)


def _js_string(value):
    """Quote a value as a one-line JavaScript string literal.

    These values come from a developer's own command line rather than a
    network peer, but a server that breaks its own script on an odd argument
    is a bad way to spend an afternoon.
    """
    escaped = (
        str(value).replace("\\", "\\\\").replace("'", "\\'").replace("<", "\\x3c").replace("\n", "").replace("\r", "")
    )
    return "'" + escaped + "'"


def _origin(url):
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


def local_csp_sources(exchange_url, help_repo=""):
    """What the served page's policy must allow on top of the shipped one:
    {directive: [source, ...]}."""
    sources = {"connect-src": [_origin(exchange_url)]}
    if help_repo:
        pages = "https://" + help_repo.split("/", 1)[0].lower() + ".github.io"
        sources["connect-src"].append(pages)
        sources["media-src"] = [pages]
    return sources


def widen_csp(html, sources):
    """`html` with its Content-Security-Policy <meta> also allowing `sources`.

    Widened in place rather than by a second policy: the browser enforces
    every policy a page carries, so another <meta> could only narrow it.
    A directive the policy lacks starts from 'self', as default-src does.
    """
    match = _CSP_META.search(html)
    if not match:
        raise SystemExit("site/index.html has no Content-Security-Policy <meta> to widen")
    directives = [part.split() for part in match.group(1).split(";") if part.split()]
    for name, extra in sources.items():
        directive = next((d for d in directives if d[0] == name), None)
        if directive is None:
            directive = [name, "'self'"]
            directives.append(directive)
        directive.extend([s for s in extra if s not in directive])
    policy = "; ".join(" ".join(d) for d in directives)
    return html[: match.start(1)] + policy + html[match.end(1) :]


def inject_into_head(html, tag):
    """Put `tag` first inside <head> so it runs before any app code."""
    marker = "<head>"
    at = html.find(marker)
    if at < 0:
        raise SystemExit("site/index.html has no <head> to inject into")
    at += len(marker)
    return html[:at] + tag + html[at:]


class Handler(http.server.SimpleHTTPRequestHandler):
    """Serves site/ verbatim, except index.html, which loads the hooks, and the hooks."""

    script = ""
    csp_sources = {}

    def end_headers(self):
        # NOTHING here may be cached, css/ and js/ included: otherwise Chrome
        # keeps an edited stylesheet's previous version and the stand no longer
        # shows the working tree.
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):  # noqa: N802 - BaseHTTPRequestHandler's spelling
        path = self.path.split("?", 1)[0].split("#", 1)[0]
        if path in ("/", "/index.html"):
            self._send_injected_index()
            return
        if path == HOOKS_PATH:
            self._send(self.script.encode("utf-8"), "text/javascript; charset=utf-8")
            return
        # SimpleHTTPRequestHandler answers 304 straight from If-Modified-Since,
        # which would hand the browser its cached copy back despite the header
        # above. Drop the condition so every request is answered in full.
        if "If-Modified-Since" in self.headers:
            del self.headers["If-Modified-Since"]
        super().do_GET()

    def _send_injected_index(self):
        with open(os.path.join(SITE_DIR, "index.html"), encoding="utf-8") as f:
            html = f.read()
            if self.csp_sources:
                html = widen_csp(html, self.csp_sources)
            body = inject_into_head(html, HOOKS_TAG).encode("utf-8")
        self._send(body, "text/html; charset=utf-8")

    def _send(self, body, content_type):
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        # Cache-Control: no-store comes from end_headers(), which puts it on
        # every response — a stale index or hooks file would silently send a
        # later session to the deployed Worker, which rejects localhost.
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} - {fmt % args}")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--exchange-url", default=DEFAULT_EXCHANGE_URL)
    parser.add_argument(
        "--client-id",
        default="",
        help="override the App client id (defaults to the one in index.html)",
    )
    parser.add_argument(
        "--burn-ref",
        default="",
        help="branch whose burn-subtitles.yml the render should run "
        "(defaults to the shipped 'main'); set this to exercise a workflow "
        "change before it is on the default branch",
    )
    parser.add_argument(
        "--help-repo",
        default="",
        help="repository whose catalog the video tutorials sheet reads and its "
        "admin writes (defaults to sy-tools/sy-help); sy-tools/sy-help-staging "
        "for trying the admin without touching the live tutorials",
    )
    parser.add_argument(
        "--gate-phrase",
        default="",
        help="turn the passphrase gate on with this phrase (deploys inject the real "
        "one; locally the gate is off unless this is given)",
    )
    args = parser.parse_args(argv)

    Handler.script = injection(args.exchange_url, args.client_id, args.burn_ref, args.help_repo, args.gate_phrase)
    Handler.csp_sources = local_csp_sources(args.exchange_url, args.help_repo)
    handler = functools.partial(Handler, directory=SITE_DIR)
    with SpaHTTPServer(("127.0.0.1", args.port), handler) as httpd:
        print(f"SPA        http://localhost:{args.port}/?repo=sy-tools/sy-subtitles")
        print(f"exchange   {args.exchange_url}")
        if args.burn_ref:
            print(f"burn ref   {args.burn_ref}")
        print("Ctrl-C to stop.")
        with contextlib.suppress(KeyboardInterrupt):
            httpd.serve_forever()


if __name__ == "__main__":
    main()
