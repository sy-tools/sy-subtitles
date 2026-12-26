"""idle_probe.py <seconds>: open the styleguide in Firefox again and again as the picture tool does, and tell what was
still asked for whenever the network never went quiet."""

import collections
import functools
import http.server
import json
import sys
import tempfile
import threading
import time
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from tests import test_look_compare_e2e as t  # noqa: E402
from tools import look_compare, look_screens  # noqa: E402
from tools.serve_auth_local import SpaHTTPServer  # noqa: E402

SECONDS = float(sys.argv[1])
served = collections.deque(maxlen=400)
began = 0.0


def now():
    return round(time.monotonic() - began, 3)


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_GET(self):
        served.append((now(), "read", self.path))
        super().do_GET()
        served.append((now(), "answered", self.path))


server = SpaHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT / "site")))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{server.server_address[1]}"

root = Path(tempfile.mkdtemp())
for name, text in t.FILES.items():
    file = root / name
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(text, encoding="utf-8")
t.git(root, "init", "-q")
t.git(root, "config", "commit.gpgsign", "false")
t.commit(root)
github = look_compare.GitHub(root)

asked, seen = {}, []
real = look_compare._context


def watched(browser, github, size, theme):
    context = real(browser, github, size, theme)
    context.set_default_timeout(12000)

    def note(kind, r):
        seen.append((now(), kind, r.resource_type, r.url[len(base) :] if r.url.startswith(base) else r.url[:80]))

    context.on("request", lambda r: (asked.__setitem__(id(r), r), note("asked", r)))
    context.on("requestfinished", lambda r: (asked.pop(id(r), None), note("done", r)))
    context.on("requestfailed", lambda r: (asked.pop(id(r), None), note("failed", r)))
    context.on("page", lambda page: pages.append(page))
    return context


look_compare._context = watched
pages, opened_n, stuck = [], 0, []
screen = look_screens.Screen("page", "", lambda page: None)
until = time.monotonic() + SECONDS
with sync_playwright() as p:
    browser = p.firefox.launch()
    while time.monotonic() < until and len(stuck) < 6:
        asked.clear(), seen.clear(), served.clear(), pages.clear()
        began = time.monotonic()
        opened_n += 1
        try:
            with look_compare.opened(browser, github, base, screen, "phone" if opened_n % 2 else "desktop", "light"):
                pass
        except Error as error:
            left = [(r.resource_type, r.url[-50:]) for r in asked.values()]
            stuck.append(1)
            print("STUCK", error.message.splitlines()[0][:80], json.dumps({"left": left}), flush=True)
            for what in left:
                name = what[1].rsplit("/", 1)[-1]
                print("   page:", [s for s in seen if s[3].endswith(name)][:12], flush=True)
                print("   server:", [s for s in served if s[2].endswith(name)][:12], flush=True)
            print("   last on the page:", seen[-8:], flush=True)
            print("   last on the server:", list(served)[-8:], flush=True)
print("opened", opened_n, "stuck", len(stuck), flush=True)
