"""What a change does to the look of every screen: each one shot before it and
after it, and the ones that differ laid side by side on a page.

    python -m tools.look_compare                 # the working tree against where its branch began
    python -m tools.look_compare --screen preview --engine firefox

Nothing is kept from run to run. Both sides are shot here and now, by one browser
on one machine and with the same talks in them, so what differs is the change's
own. A stored picture would also differ by the machine and by every talk added
since.

A difference is not an error: the exit code is 1 only for a screen that could not
be compared.
"""

import argparse
import base64
import contextlib
import functools
import html
import http.server
import io
import itertools
import json
import multiprocessing
import subprocess
import sys
import tarfile
import tempfile
import threading
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote, urlsplit

from PIL import Image, ImageChops
from playwright.sync_api import Browser, BrowserContext, Locator, Page, Request, Route, sync_playwright
from playwright.sync_api import Error as BrowserError
from playwright.sync_api import TimeoutError as NothingInTime

from tools.look_screens import SCREENS, SIZES, THEMES, Screen
from tools.serve_auth_local import SpaHTTPServer

ROOT = Path(__file__).resolve().parent.parent
PLAYER = ROOT / "tests" / "fixtures" / "mock_youtube_player.js"
ENGINES = ("chromium", "firefox", "webkit")
REACH_WITHIN_MS = 20_000

# Takes a picture, the same one each time it is called.
Shot = Callable[[], bytes]
Box = tuple[int, int, int, int]


class Unreachable(BrowserError):
    """This side has no way to the screen."""


class Restless(Exception):
    """A picture that is never the same twice."""


@dataclass(frozen=True)
class Change:
    screen: str
    size: str
    theme: str
    before: bytes | None
    after: bytes | None

    @property
    def where(self) -> str:
        return f"{self.size}, {self.theme}"

    @property
    def only_one(self) -> str:
        """Which side has it, if the other has not."""
        return "only after" if self.before is None else "only before" if self.after is None else ""


@dataclass
class Look:
    engine: str
    pictures: int = 0
    changes: list[Change] = field(default_factory=list)
    failures: list[str] = field(default_factory=list)

    @property
    def verdict(self) -> str:
        missed = f"{len(self.failures)} not compared, " if self.failures else ""
        return f"{missed}{len(self.changes)} of {self.pictures} pictures differ"

    def add(self, part: "Look") -> None:
        self.pictures += part.pictures
        self.changes += part.changes
        self.failures += part.failures

    def by_screen(self) -> dict[str, list[Change]]:
        screens: dict[str, list[Change]] = {}
        for change in self.changes:
            screens.setdefault(change.screen, []).append(change)
        return screens


# ----- What counts as a difference -----

# Chromium draws one and the same round corner now this way, now that: up to 2
# levels of 255 apart, in up to 43 pixels of a picture.
FAINT = 2
FEW = 100


def _pair(before: bytes, after: bytes) -> tuple[Image.Image, Image.Image]:
    """Both as wide and as high as the larger, the rest of each transparent."""
    images = [Image.open(io.BytesIO(png)).convert("RGBA") for png in (before, after)]
    size = (max(i.width for i in images), max(i.height for i in images))
    one, two = (Image.new("RGBA", size) for _ in images)
    one.paste(images[0])
    two.paste(images[1])
    return one, two


def _levels(one: Image.Image, two: Image.Image) -> Image.Image:
    """How far apart they are at every pixel, in the colour that is furthest."""
    return functools.reduce(ImageChops.lighter, ImageChops.difference(one, two).split())


def difference(before: bytes, after: bytes) -> tuple[int, Box] | None:
    """How many pixels differ and the box around them."""
    levels = _levels(*_pair(before, after))
    pixels = sum(levels.histogram()[1:])
    if pixels < FEW and levels.getextrema()[1] <= FAINT:
        return None
    return pixels, levels.getbbox()


# A picture is seldom taken more than once more. WebKit on a loaded machine needs it.
TRIES = 5


def _at_rest(picture: bytes, shot: Shot) -> bytes:
    """The screen's own picture: one that comes out the same twice running. The
    first may be of a page still on its way."""
    for _ in range(TRIES):
        last, picture = picture, shot()
        if not difference(last, picture):
            return picture
    raise Restless


def _by(side: str, do: Callable, *args):
    """Does it, and what fails says which side it was."""
    try:
        return do(*args)
    except (BrowserError, Restless) as error:
        error.add_note(f"{side} the change")
        raise


def apart(
    was: Shot | None, now: Shot | None, until_ready: Callable[[], None] = lambda: None
) -> tuple[bytes | None, bytes | None] | None:
    """One picture as each side takes it, or None where they agree."""
    before, after = was and _by("before", was), now and _by("after", now)
    if before is None or after is None:
        return before, after
    if not difference(before, after):
        return None
    until_ready()
    before, after = _by("before", _at_rest, before, was), _by("after", _at_rest, after, now)
    return (before, after) if difference(before, after) else None


# ----- The world outside the page -----


def _git(root: Path, *args: str) -> str:
    return subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True).stdout


def _json(value, status: int = 200) -> tuple[int, str, bytes]:
    return status, "application/json", json.dumps(value).encode()


class GitHub:
    """What GitHub would answer about the checkout's own commit."""

    STATUSES = ("pending", "ready-for-review", "in-progress", "in-review", "approved")

    def __init__(self, root: Path):
        self.root = root
        self.commit, self.date = _git(root, "show", "-s", "--format=%H %cI", "HEAD").split()
        self.tree = []
        for row in filter(None, _git(root, "ls-tree", "-r", "-z", "HEAD").split("\0")):
            about, path = row.split("\t", 1)
            mode, kind, sha = about.split()
            self.tree.append({"path": path, "mode": mode, "type": kind, "sha": sha})
        self.files = {entry["path"] for entry in self.tree}

    def _reviews(self) -> dict:
        talks = sorted(
            path.split("/")[1] for path in self.files if path.count("/") == 2 and path.endswith("/meta.yaml")
        )
        statuses = itertools.cycle(self.STATUSES)
        return {
            talk: {"status": status, "reviewer": "reviewer" if status.startswith("in-") else None, "issue_number": n}
            for n, (talk, status) in enumerate(zip(talks, statuses, strict=False), 1)
        }

    def _file(self, path: str) -> tuple[int, str, bytes]:
        if path == "review-status.json":
            return _json({"version": 1, "talks": self._reviews()})
        if path not in self.files:
            return 404, "text/plain", b"404: Not Found"
        return 200, "text/plain; charset=utf-8", (self.root / path).read_bytes()

    def answer(self, url: str, sent: dict | None = None) -> tuple[int, str, bytes]:
        parts = urlsplit(url)
        path = unquote(parts.path)
        if parts.hostname == "raw.githubusercontent.com":
            _, _owner, _name, _ref, file = path.split("/", 4)
            return self._file(file)
        if path == "/graphql":
            asked = {alias: str(value).partition(":")[2] for alias, value in (sent or {}).get("variables", {}).items()}
            blobs = {
                alias: {"text": (self.root / file).read_text(encoding="utf-8"), "isTruncated": False}
                for alias, file in asked.items()
                if file in self.files
            }
            return _json({"data": {"repository": blobs}})
        if path == "/user":
            return _json({"login": "tester", "id": 42, "avatar_url": "icon.png"})
        if path == "/repos/owner/name":
            return _json({"permissions": {"push": True, "pull": True}})
        if "/git/trees/" in path:
            return _json({"sha": self.commit, "tree": self.tree})
        if "/git/commits/" in path:
            return _json({"sha": self.commit, "committer": {"date": self.date}})
        if path.endswith(("/issues", "/pulls", "/branches")):
            return _json([])
        if path.endswith("/runs"):
            return _json({"workflow_runs": []})
        return _json({"message": "Not Found"}, 404)


def _outside(github: GitHub, route: Route) -> None:
    """Nothing the page asks for leaves this machine."""
    request = route.request
    url = urlsplit(request.url)
    if url.hostname in ("api.github.com", "raw.githubusercontent.com"):
        status, kind, body = github.answer(request.url, request.post_data_json)
        route.fulfill(status=status, content_type=kind, body=body)
    elif url.hostname == "www.youtube.com" and url.path == "/iframe_api":
        route.fulfill(content_type="application/javascript", body=PLAYER.read_text(encoding="utf-8"))
    elif url.hostname == "www.youtube.com" and url.path == "/oembed":
        route.fulfill(content_type="application/json", body='{"width": 200, "height": 150, "title": "A talk"}')
    else:
        route.abort()


@contextlib.contextmanager
def served(site: Path) -> Iterator[str]:
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_args):
            pass

    class Server(SpaHTTPServer):
        def handle_error(self, *_request):
            """Not reported: a browser drops the connections it no longer needs."""

    server = Server(("127.0.0.1", 0), functools.partial(Quiet, directory=str(site)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f"http://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


# ----- Taking the pictures -----

STILL = {"animations": "disabled", "caret": "hide"}
# Half a pixel lower and all of a section's text is drawn another way, so a line
# added above it would change its picture. Each is shot in the page's corner, over
# all the rest, with the margin some of what it shows reaches into. The page is
# made to reach as far: past its end a picture is black. A bar that sticks to the
# window's edge is let go of: there it hides what is under it, and Chromium draws
# it half a pixel up or down, now this way, now that.
IN_THE_CORNER = """(part) => {
  const margin = 24;
  for (const el of part.querySelectorAll('*')) {
    if (getComputedStyle(el).position === 'sticky') Object.assign(el.style, { position: 'relative', inset: 'auto' });
  }
  const { width, height } = part.getBoundingClientRect();
  document.documentElement.style.minHeight = `${height + 2 * margin}px`;
  Object.assign(part.style, { position: 'absolute', top: 0, left: 0, width: `${width}px`,
    background: 'var(--bg)', boxShadow: `0 0 0 ${margin}px var(--bg)` });
  const { left, top } = part.getBoundingClientRect();
  Object.assign(part.style, { top: `${margin - top}px`, left: `${margin - left}px` });
  for (let at = part; at !== document.body; at = at.parentElement) at.style.zIndex = 2147483647;
  return { x: 0, y: 0, width: Math.floor(width) + 2 * margin, height: Math.floor(height) + 2 * margin };
}"""
# Without these waits two shots of one and the same screen differ: in WebKit by a
# font or a picture still on its way, or by what a script measures once the font
# is there; in Firefox by a pixel up or down in what lies under a dialog still
# fading in.
SETTLED = """() => Promise.all([...document.images].map((i) => i.decode().catch(() => {})))
  .then(() => Promise.all(document.getAnimations()
    .filter((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime !== Infinity)
    .map((a) => a.finished.catch(() => {}))))
  .then(() => new Promise((done) => {
    let still = 0;
    const changes = new MutationObserver(() => { still = 0; });
    changes.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    requestAnimationFrame(function look() {
      // Not `document.fonts.ready`: in WebKit it now and then comes before the last font.
      if ([...document.fonts].some((font) => font.status === 'loading')) still = 0;
      if (++still < 10) return requestAnimationFrame(look);
      changes.disconnect();
      done(true);
    });
  }))"""
# In Chromium the text of a select that was there before its font keeps the place it
# had in the fallback, until the select is laid out anew. Once, and before the page
# is scrolled: one that is shorter for a moment leaves its end.
SELECTS_IN_THEIR_FONT = """() => {
  for (const { style, parentElement } of document.querySelectorAll('select')) {
    const { display } = style;
    style.display = 'none';
    parentElement.offsetHeight;
    style.display = display;
  }
}"""
# Where to scroll to for every row of the page to be in some picture: a window at a
# time, or less where the bars that stay in it would hide a row both before and after.
# One that sticks hides nothing while it is where it belongs on the page, and beside
# one that takes less than half the width the row is read all the same. If they leave
# no line free anywhere, the tallest is no bar but a layer over the page, most often
# with nothing in it: no step brings a row out from under that.
PLACES = """(line) => {
  const kind = (el) => getComputedStyle(el).position;
  let bars = [...document.querySelectorAll('body *')].filter((el) => ['fixed', 'sticky'].includes(kind(el))
    && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }));
  const go = (top) => scrollTo({ top, behavior: 'instant' });
  go(0);
  const sticky = bars.filter((el) => kind(el) === 'sticky').map((el) => [el, el.style.position]);
  sticky.forEach(([el]) => { el.style.position = 'static'; });
  const homes = new Map(sticky.map(([el]) => [el, el.getBoundingClientRect().top]));
  sticky.forEach(([el, own]) => { el.style.position = own; });
  const shown = (at) => {
    go(at);
    const over = bars.map((el) => [el, el.getBoundingClientRect()])
      .filter(([el, { top }]) => !homes.has(el) || Math.abs(at + top - homes.get(el)) > 0.5)
      .map(([el, { width, top, bottom }]) => ({ el, width, top, bottom }))
      .filter(({ width, top }) => top < innerHeight && width >= innerWidth / 2)
      .sort((one, two) => one.top - two.top);
    const rows = [];
    let from = 0;
    for (const { top, bottom } of [...over, { top: innerHeight }]) {
      if (top - from >= line) rows.push([at + from, at + top]);
      from = Math.max(from, bottom);
    }
    if (!rows.length) {
      const tallest = Math.max(...over.map(({ top, bottom }) => bottom - top));
      const layers = over.filter(({ top, bottom }) => bottom - top === tallest).map(({ el }) => el);
      bars = bars.filter((el) => !layers.includes(el));
    }
    return rows;
  };
  const walk = () => {
    const last = document.documentElement.scrollHeight - innerHeight;
    const places = [0];
    let at = 0, step = innerHeight, rows = shown(0), seen = rows[0]?.[1];
    while (rows.length && at < last) {
      const next = Math.min(at + step, last);
      rows = shown(next);
      const reached = rows.reduce((to, [start, end]) => (start <= to ? Math.max(to, end) : to), seen);
      if (reached === seen && step > line) { step >>= 1; continue; }
      places.push(next);
      [at, seen] = [next, reached];
    }
    return rows.length ? places : walk();
  };
  return walk();
}"""
# Pixels. Through a smaller gap than this nobody reads a line.
LINE = 24
# Fullscreen fades three seconds after the last touch, whether it has been shot
# by then or not. So a timer of two or more never rings.
LATER_MS = 2000
NEVER_LATER = f"""const later = window.setTimeout;
  window.setTimeout = (ring, ms, ...rest) =>
    later(ring, ms < {LATER_MS} || ms === undefined ? ms : 2 ** 31 - 1, ...rest);"""
SIGNED_IN = """localStorage.setItem('sy_gh_token', 'token');
  localStorage.setItem('sy_gh_user', JSON.stringify({ login: 'tester', avatar_url: 'icon.png', id: 42 }));"""


def _context(browser: Browser, github: GitHub, size: str, theme: str) -> BrowserContext:
    options = dict(SIZES[size])
    if browser.browser_type.name == "firefox":
        # It has no phone to be; the size and the touch are what the styles ask about.
        options.pop("is_mobile", None)
    context = browser.new_context(
        service_workers="block", locale="uk-UA", timezone_id="UTC", color_scheme=theme, **options
    )
    context.set_default_timeout(REACH_WITHIN_MS)
    context.route(lambda url: urlsplit(url).hostname != "127.0.0.1", functools.partial(_outside, github))
    return context


@contextlib.contextmanager
def opened(
    browser: Browser, github: GitHub, base: str, screen: Screen, size: str, theme: str
) -> Iterator[dict[str, Shot]]:
    with contextlib.closing(_context(browser, github, size, theme)) as context:
        page = context.new_page()
        page.clock.set_fixed_time(github.date)
        page.add_init_script(NEVER_LATER)
        page.add_init_script("localStorage.setItem('sy_lang', 'uk');" + (SIGNED_IN if screen.signed_in else ""))
        address = f"index.html?repo=owner/name{screen.address}" if screen.address else "styleguide.html"
        _load(page, f"{base}/{address}")
        try:
            screen.reach(page)
        except BrowserError as error:
            raise Unreachable(error.message) from error
        page.wait_for_function(SETTLED)
        page.evaluate(SELECTS_IN_THEIR_FONT)
        yield _shots(page, screen)


def _load(page: Page, address: str) -> None:
    """Until the page has asked for nothing for half a second. Playwright has "networkidle"
    for that, but a frame that asks for one thing more after it was quiet for as long, as the
    phone frames of the catalog do on a slow machine, may never be idle to it again."""
    asked: set[Request] = set()
    page.on("request", lambda request: asked.add(request))
    page.on("requestfinished", lambda request: asked.discard(request))
    page.on("requestfailed", lambda request: asked.discard(request))
    # The add form asks before it takes data from a page that is not amruta's.
    page.goto(address, referer="https://www.amruta.org/")
    until = time.monotonic() + REACH_WITHIN_MS / 1000
    while asked or _asks_again(page):
        if time.monotonic() > until:
            raise BrowserError(f"{address} never went quiet, still asking for {[request.url for request in asked]}")
        page.wait_for_timeout(50)


def _asks_again(page: Page) -> bool:
    try:
        page.wait_for_event("request", timeout=500)
    except NothingInTime:
        return False
    return True


def _shots(page: Page, screen: Screen) -> dict[str, Shot]:
    if screen.each:
        parts = page.locator(screen.each).all()
        return {
            f"{screen.name}: {part.get_attribute('id')}": functools.partial(_in_the_corner, page, part)
            for part in parts
        }
    places = [0] if screen.long else page.evaluate(PLACES, LINE)
    names = [screen.name, *(f"{screen.name}, part {n}" for n in range(2, len(places) + 1))]
    return {name: functools.partial(_further_down, page, top) for name, top in zip(names, places, strict=True)}


def _further_down(page: Page, top: int) -> bytes:
    if page.evaluate(
        "(top) => { const at = scrollY; scrollTo({ top, behavior: 'instant' }); return scrollY !== at; }", top
    ):
        page.wait_for_function(SETTLED)
    return page.screenshot(**STILL)


def _in_the_corner(page: Page, part: Locator) -> bytes:
    picture = page.screenshot(**STILL, full_page=True, clip=part.evaluate(IN_THE_CORNER))
    # Left in the corner, it now and then shows through the next one: Chromium
    # takes the picture of a tall section before it has drawn all of it. Not
    # `display: none`: that takes the focus off a button and lays the lines anew.
    part.evaluate("(part) => { part.style.top = '-100000px'; }")
    return picture


@dataclass(frozen=True)
class Job:
    """One browser's share: every screen at one size in one theme."""

    engine: str
    size: str
    theme: str
    before: Path
    after: Path
    content: Path
    screens: tuple[str, ...]


def compare_screen(
    browser: Browser, github: GitHub, before: str, after: str, screen: Screen, size: str, theme: str
) -> Look:
    """Twice, if it fails: now and then a loaded machine does not answer in time."""
    once = functools.partial(_compare_once, browser, github, before, after, screen, size, theme)
    look = once(is_last=False)
    if not look.failures:
        return look
    # Or a machine that needs it every time would look like a sound one.
    print(*(f"Once more: {failure}" for failure in look.failures), sep="\n", file=sys.stderr, flush=True)
    return once(is_last=True)


def _compare_once(
    browser: Browser, github: GitHub, before: str, after: str, screen: Screen, size: str, theme: str, is_last: bool
) -> Look:
    look = Look(browser.browser_type.name)
    side = functools.partial(opened, browser, github, screen=screen, size=size, theme=theme)

    def failed(name: str, error: Exception, why: str) -> None:
        where = ", ".join([name, size, theme, *getattr(error, "__notes__", [])])
        look.failures.append(f"{where}: {why}")

    try:
        with contextlib.ExitStack() as tabs:
            now = _by("after", tabs.enter_context, side(base=after))
            try:
                was = _by("before", tabs.enter_context, side(base=before))
            except Unreachable:
                if not is_last:
                    raise
                # The screen is one the change brings, or has a new way to it.
                was = {}
            # The other side is older: a timer may have rung there and not yet here.
            # By then it has on both.
            ready = time.monotonic() + LATER_MS / 1000

            def until_ready() -> None:
                # Not a sleep: what a page asks for meanwhile is answered.
                browser.contexts[0].pages[0].wait_for_timeout(max(0, ready - time.monotonic()) * 1000)

            for name in dict.fromkeys([*was, *now]):
                look.pictures += 1
                try:
                    found = apart(was.get(name), now.get(name), until_ready)
                    look.changes += [Change(name, size, theme, *found)] if found else []
                except Restless as error:
                    failed(name, error, "never the same twice")
    except BrowserError as error:
        failed(screen.name, error, error.message.splitlines()[0])
    return look


def _run(job: Job) -> Look:
    look = Look(job.engine)
    github = GitHub(job.content)
    with served(job.before) as before, served(job.after) as after, sync_playwright() as playwright:
        browser = getattr(playwright, job.engine).launch()
        for screen in (screen for screen in SCREENS if screen.name in job.screens):
            look.add(compare_screen(browser, github, before, after, screen, job.size, job.theme))
        browser.close()
    return look


def compare(before: Path, after: Path, content: Path, engine: str, screens, workers: int, sizes=SIZES, themes=THEMES):
    jobs = [
        Job(engine, size, theme, before, after, content, tuple(screens))
        for theme, size in itertools.product(themes, sizes)
    ]
    whole = Look(engine)
    with ProcessPoolExecutor(max_workers=workers, mp_context=multiprocessing.get_context("spawn")) as pool:
        for part in pool.map(_run, jobs):
            whole.add(part)
    return whole


# ----- What a person reads -----

MARGIN = 48
# Pixels. Of a longer picture the page shows this much, which is more than anyone
# reads; WebP itself ends at 16383.
TALLEST = 4000
# With pictures of every change, one that touches all the screens made a page of
# 144 MB. The rest are named.
MOST_SHOWN = 100
CHANGED_COLOUR = (220, 0, 60)
STYLE = """
  body { font: 15px/1.5 system-ui, sans-serif; margin: 24px; background: #f4f4f2; color: #222; }
  h2 { margin: 32px 0 8px; }
  details { margin: 8px 0; background: #fff; border: 1px solid #ccc; border-radius: 6px; padding: 8px 12px; }
  div { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 8px; }
  figure { margin: 0; }
  img { max-width: 100%; border: 1px solid #ddd; }
  li { color: #a00; }
"""


def _figure(image: Image.Image, caption: str) -> str:
    if image.height > TALLEST:
        image = image.crop((0, 0, image.width, TALLEST))
        caption += f", its first {TALLEST} pixels"
    out = io.BytesIO()
    image.convert("RGB").save(out, "WEBP", quality=90)
    data = base64.b64encode(out.getvalue()).decode()
    return (
        f'<figure><img alt="{caption}" src="data:image/webp;base64,{data}"><figcaption>{caption}</figcaption></figure>'
    )


def _described(change: Change) -> tuple[str, str]:
    """What the change's line says, and its pictures."""
    if change.only_one:
        return change.only_one, _figure(Image.open(io.BytesIO(change.after or change.before)), change.only_one)
    pixels, (left, top, right, bottom) = difference(change.before, change.after)
    before, after = _pair(change.before, change.after)
    where = Image.blend(after.convert("RGB"), Image.new("RGB", after.size, "white"), 0.7)
    where.paste(CHANGED_COLOUR, mask=_levels(before, after).point(lambda level: 255 if level else 0))
    around = (
        max(0, left - MARGIN),
        max(0, top - MARGIN),
        min(after.width, right + MARGIN),
        min(after.height, bottom + MARGIN),
    )
    shown = ((before, "before"), (after, "after"), (where, "where"))
    return f"{pixels} pixels", "".join(_figure(image.crop(around), caption) for image, caption in shown)


def _shown(look: Look) -> set[Change]:
    """The first change of every screen, then the second of every one, and so on."""
    rounds = itertools.zip_longest(*look.by_screen().values())
    return set(itertools.islice(filter(None, itertools.chain.from_iterable(rounds)), MOST_SHOWN))


def write_report(look: Look, path: Path, before: str, after: str) -> None:
    parts = []
    shown = _shown(look)
    for screen, changes in look.by_screen().items():
        parts.append(f"<h2>{html.escape(screen)}</h2>")
        for change in changes:
            if change not in shown:
                parts.append(f"<p>{change.where}</p>")
                continue
            said, pictures = _described(change)
            opened = " open" if change is changes[0] else ""
            parts.append(f"<details{opened}><summary>{change.where}: {said}</summary><div>{pictures}</div></details>")
    failures = "".join(f"<li>{html.escape(failure)}</li>" for failure in look.failures)
    path.write_text(
        f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{look.verdict}</title><style>{STYLE}</style></head>
<body><h1>{look.verdict}</h1>
<p>In {look.engine}. Before: <code>{html.escape(before)}</code>. After: <code>{html.escape(after)}</code>.</p>
<ul>{failures}</ul>
{"".join(parts)}
</body></html>
""",
        encoding="utf-8",
    )


def summary(look: Look) -> str:
    """The same, as Markdown and without the pictures. The first line stands on
    its own: look-compare.yml puts it into the pull request's list of checks."""
    lines = [f"{look.engine}: {look.verdict}", "", *(f"- {failure}" for failure in look.failures)]
    if look.changes:
        lines += ["", "| Screen | Where |", "| --- | --- |"]
    for screen, changes in look.by_screen().items():
        places = (f"{change.where} ({change.only_one})" if change.only_one else change.where for change in changes)
        lines.append(f"| {screen} | {'; '.join(places)} |")
    return "\n".join(lines) + "\n"


# ----- The two sides -----


def site_at(root: Path, ref: str, into: Path) -> Path:
    archive = subprocess.run(["git", "archive", ref, "site"], cwd=root, check=True, capture_output=True).stdout
    with tarfile.open(fileobj=io.BytesIO(archive)) as files:
        files.extractall(into, filter="data")
    return into / "site"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--before", metavar="REF", help="default: where the branch left origin/main")
    parser.add_argument("--after", metavar="REF", help="default: the working tree")
    parser.add_argument("--engine", choices=ENGINES, default="chromium")
    parser.add_argument("--screen", metavar="TEXT", default="", help="only the screens with TEXT in their name")
    parser.add_argument("--page", type=Path, metavar="FILE", help="where the page goes (default: a temporary folder)")
    parser.add_argument("--workers", type=int, default=4, metavar="N")
    args = parser.parse_args(argv)
    screens = [screen.name for screen in SCREENS if args.screen in screen.name]
    if not screens:
        parser.error(f"no screen has {args.screen!r} in its name: {', '.join(screen.name for screen in SCREENS)}")

    page = args.page or Path(tempfile.gettempdir()) / f"look-{args.engine}.html"
    before = args.before or _git(ROOT, "merge-base", args.after or "HEAD", "origin/main").strip()
    with tempfile.TemporaryDirectory() as folder:
        was = site_at(ROOT, before, Path(folder, "before"))
        now = site_at(ROOT, args.after, Path(folder, "after")) if args.after else ROOT / "site"
        look = compare(was, now, ROOT, args.engine, screens, args.workers)
    write_report(look, page, before, args.after or "the working tree")
    print(summary(look))
    print(page)
    return 1 if look.failures else 0


if __name__ == "__main__":
    sys.exit(main())
