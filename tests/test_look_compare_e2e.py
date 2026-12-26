"""tools/look_compare.py with a browser, over a made-up repository: the site is the
real one, the talk in it is not."""

import functools
import http.server
import io
import shutil
import time
from contextlib import closing
from datetime import datetime
from pathlib import Path

import pytest
from PIL import Image
from playwright.sync_api import Error as BrowserError

from tests.conftest import E2E_BROWSER
from tests.test_look_compare import commit, git
from tools import look_compare, look_screens
from tools.vimeo_codec import encode_video_ref

pytestmark = pytest.mark.e2e

SITE = Path(__file__).resolve().parents[1] / "site"

META = f"""title: 'Test Talk'
date: '1992-07-19'
videos:
- slug: {look_screens.VIDEO}
  title: 'The Talk'
  video_ref: {encode_video_ref("https://www.youtube.com/watch?v=AAAAAAAAAAA")}
"""
TALK = f"talks/{look_screens.TALK}"
FILES = {
    f"{TALK}/meta.yaml": META,
    f"{TALK}/transcript_en.txt": "Talk\n19 July 1992\nPlace\nEnglish\n\nThe first paragraph.\n\nThe second one.\n",
    f"{TALK}/transcript_uk.txt": "Промова\n19 липня 1992\nМісце\nУкраїнська\n\nПерший абзац.\n\nДругий.\n",
    f"{TALK}/{look_screens.VIDEO}/final/uk.srt": "1\n00:00:01,000 --> 00:10:00,000\nПерший абзац.\n",
}


@pytest.fixture(scope="module")
def content(tmp_path_factory):
    root = tmp_path_factory.mktemp("repository")
    for name, text in FILES.items():
        file = root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")
    git(root, "init", "-q")
    commit(root)
    return root


@pytest.fixture
def copied_site(tmp_path):
    return Path(shutil.copytree(SITE, tmp_path / "site"))


def shoot(browser, content, base, screen, size="desktop", theme="light"):
    with look_compare.opened(browser, look_compare.GitHub(content), base, screen, size, theme) as shots:
        return {name: shot() for name, shot in shots.items()}


def differ(one, two):
    """What two rounds of pictures of the same screen do not agree on."""
    assert list(one) == list(two)
    return [name for name in one if look_compare.difference(one[name], two[name])]


def add_to(file, text):
    with file.open("a", encoding="utf-8") as page:
        page.write(text)


def compare_screen(browser, content, before, after, screen):
    with look_compare.served(before) as was, look_compare.served(after) as now:
        return look_compare.compare_screen(
            browser, look_compare.GitHub(content), was, now, screen, size="desktop", theme="dark"
        )


def compare(before, after, content, *screens):
    """As the command does it, each combination in a process of its own."""
    return look_compare.compare(before, after, content, E2E_BROWSER, screens, 1, sizes=["desktop"], themes=["dark"])


@pytest.mark.parametrize("screen", look_screens.SCREENS, ids=lambda screen: screen.name)
def test_the_screen_is_reached(browser, content, screen):
    with look_compare.served(SITE) as base:
        pictures = shoot(browser, content, base, screen)
    assert all(png.startswith(b"\x89PNG") for png in pictures.values())
    # The catalog a section at a time, so that a change names the one it is in.
    assert {"styleguide": "styleguide: buttons"}.get(screen.name, screen.name) in pictures


def test_the_size_and_the_theme_are_the_ones_asked_for(browser, content):
    listed, *_ = look_screens.SCREENS
    shot = {}
    with look_compare.served(SITE) as base:
        for size, theme in (("desktop", "light"), ("phone", "dark")):
            png = shoot(browser, content, base, listed, size, theme)["list"]
            image = Image.open(io.BytesIO(png)).convert("L")
            shot[size] = (image.size, image.getpixel((2, 2)) > 128)
    assert shot == {"desktop": ((1440, 900), True), "phone": ((780, 1688), False)}


@pytest.mark.parametrize("name", ["preferences", "dialog"])
def test_what_opens_over_the_list_waits_for_the_list(browser, content, name):
    screen = next(screen for screen in look_screens.SCREENS if screen.name == name)
    github = look_compare.GitHub(content)
    with look_compare.served(SITE) as base, closing(look_compare._context(browser, github, "desktop", "light")) as tab:
        page = tab.new_page()
        page.add_init_script("""const real = fetch;
          window.fetch = (url, ...rest) => String(url).includes('/git/trees/')
            ? new Promise((go) => setTimeout(go, 1000)).then(() => real(url, ...rest)) : real(url, ...rest);""")
        page.goto(f"{base}/index.html?repo=owner/name{screen.address}")
        screen.reach(page)
        assert page.locator(".talk-item").count() == 1


def test_the_clock_stands_at_the_commit_or_the_page_would_say_another_minute(browser, content):
    github, told = look_compare.GitHub(content), []
    clock = look_screens.Screen("clock", "#/", lambda page: told.append(page.evaluate("Date.now()")))
    with look_compare.served(SITE) as base:
        shoot(browser, content, base, clock)
    assert told == [datetime.fromisoformat(github.date).timestamp() * 1000]


def test_what_moves_is_waited_for_unless_it_never_stops(browser, content):
    context = look_compare._context(browser, look_compare.GitHub(content), "desktop", "light")
    with closing(context):
        page = context.new_page()
        page.evaluate("""() => {
          const move = (options) => document.body.animate({ opacity: [0, 1] }, { duration: 300, ...options });
          window.moves = [move(), move({ iterations: Infinity }), move()];
          moves[2].pause();
        }""")
        page.wait_for_function(look_compare.SETTLED)
        assert page.evaluate("moves.map((move) => move.playState)") == ["finished", "running", "paused"]


def test_a_page_a_script_is_still_at_work_on_is_waited_for(browser, content):
    with closing(look_compare._context(browser, look_compare.GitHub(content), "desktop", "light")) as context:
        page = context.new_page()
        page.evaluate("""() => {
          let left = 20;
          const step = () => { document.body.style.width = `${left}px`; if (left--) setTimeout(step, 50); };
          step();
        }""")
        page.wait_for_function(look_compare.SETTLED)
        assert page.evaluate("document.body.style.width") == "0px"


def with_a_late_font(page):
    """The page's `added` brings one that is 300 ms on its way."""

    def answer(route):
        page.wait_for_timeout(300)
        route.fulfill(path=SITE / "fonts" / "Inter-normal-latin.woff2")

    page.route("**/own.woff2", answer)
    page.evaluate("""() => {
      window.added = (font) => { document.fonts.add(font); return font.load(); };
      window.own = new FontFace('Own', 'url(own.woff2)');
      // As it is in WebKit on a loaded machine, with a font still on its way.
      Object.defineProperty(document.fonts, 'ready', { value: Promise.resolve() });
    }""")


def test_a_font_on_its_way_is_waited_for_and_what_a_script_does_once_it_came(browser, content):
    context = look_compare._context(browser, look_compare.GitHub(content), "desktop", "light")
    with look_compare.served(SITE) as base, closing(context):
        page = context.new_page()
        page.goto(f"{base}/styleguide.html")
        with_a_late_font(page)
        page.evaluate("""() => {
          let frames = 5;
          const step = () => { if (frames--) requestAnimationFrame(step); else document.body.style.width = '10px'; };
          added(own).then(step);
        }""")
        page.wait_for_function(look_compare.SETTLED)
        assert page.evaluate("[own.status, document.body.style.width]") == ["loaded", "10px"]


def test_a_select_looks_the_same_whenever_its_font_comes(browser, content):
    """Laid out in other letters first, one in Chromium keeps their place for its text."""

    def reach(page, is_late):
        with_a_late_font(page)
        page.evaluate(
            """async (isLate) => {
              await added(new FontFace('Tall', 'url(fonts/Inter-normal-latin.woff2)', { ascentOverride: '130%' }));
              if (!isLate) await added(own);
              document.body.innerHTML = '<select style="font: 14px Own, Tall"><option>Text</option></select>';
              document.body.offsetHeight;
              if (isLate) added(own);
            }""",
            is_late,
        )

    with look_compare.served(SITE) as base:
        shots = [
            shoot(browser, content, base, look_screens.Screen("select", "", functools.partial(reach, is_late=is_late)))
            for is_late in (False, True)
        ]
    assert differ(*shots) == []


@pytest.mark.parametrize("size", ["desktop", "phone"])
def test_fullscreen_does_not_fade_while_it_is_looked_at(browser, content, size):
    fullscreen = next(screen for screen in look_screens.SCREENS if screen.name == "fullscreen")
    # Asked of the page: on a slow machine WebKit draws up to a second behind it,
    # and a picture taken at once lacks what is there.
    opacities = """() => [...document.querySelectorAll('*')].flatMap((el) =>
        [null, '::before', '::after'].map((part) => getComputedStyle(el, part).opacity))"""
    with (
        look_compare.served(SITE) as base,
        look_compare.opened(browser, look_compare.GitHub(content), base, fullscreen, size, "light"),
    ):
        # The last one: a test that broke may have left its own open.
        page = browser.contexts[-1].pages[0]
        at_once = page.evaluate(opacities)
        time.sleep(4)
        assert page.evaluate(opacities) == at_once


def test_a_page_is_ready_once_it_has_asked_for_nothing_for_a_while(browser, content, copied_site, monkeypatch):
    answer = http.server.SimpleHTTPRequestHandler.do_GET

    def answer_some_late(request):
        time.sleep(1 if request.path.endswith("?late") else 0)
        answer(request)

    monkeypatch.setattr(http.server.SimpleHTTPRequestHandler, "do_GET", answer_some_late)
    # The frame is quiet for half a second and then asks for one thing more, as the phone frames of the
    # catalog do on a slow machine. Playwright's own "networkidle" never comes to such a page.
    (copied_site / "styleguide.html").write_text("""<!doctype html><script>
        var came = 0;
        const ask = (how) => fetch('styleguide.html' + how).then(() => { came++; });
        ask('?late').then(() => setTimeout(ask, 150, ''));
      </script>
      <iframe srcdoc="<script>setTimeout(() => fetch('?more').then(() => { parent.came++; }), 700)</script>"></iframe>""")
    told = []
    page = look_screens.Screen("page", "", lambda page: told.append(page.evaluate("came")))
    with look_compare.served(copied_site) as base:
        shoot(browser, content, base, page)
    assert told == [3]


def test_a_page_that_never_stops_asking_is_given_up(browser, content, copied_site, monkeypatch):
    monkeypatch.setattr(look_compare, "REACH_WITHIN_MS", 5000)
    (copied_site / "styleguide.html").write_text("<script>setInterval(() => fetch('icon.svg'), 200)</script>")
    page = look_screens.Screen("page", "", lambda page: None)
    with look_compare.served(copied_site) as base, pytest.raises(BrowserError, match="never went quiet"):
        shoot(browser, content, base, page)


def test_a_screen_that_never_comes_to_rest_is_given_up(browser, content):
    def reach(page):
        page.set_default_timeout(500)
        page.evaluate("document.body.animate({ opacity: [0, 1] }, 100).updatePlaybackRate(0)")

    stuck = look_screens.Screen("stuck", "", reach)
    with look_compare.served(SITE) as base, pytest.raises(BrowserError, match="Timeout 500ms") as told:
        shoot(browser, content, base, stuck)
    assert not isinstance(told.value, look_compare.Unreachable), "there was a way to it"


def test_a_changed_rule_is_seen_where_it_shows_and_nowhere_else(content, copied_site):
    add_to(copied_site / "css" / "components.css", "#view-preview.fs-mode #subtitle-overlay { color: rgb(1, 2, 3); }")
    look = compare(SITE, copied_site, content, "list", "fullscreen")
    (change,) = look.changes
    assert (look.pictures, change.screen, change.where) == (2, "fullscreen", "desktop, dark")
    colours = Image.open(io.BytesIO(change.after)).convert("RGB").getcolors(1 << 24)
    assert (1, 2, 3) in {colour for _, colour in colours}


def test_a_section_is_shot_alone_and_the_same_whatever_else_is_on_the_page(browser, content, copied_site):
    each = "#buttons, #view-header, #help-admin"
    add_to(
        copied_site / "styleguide.html",
        f"<style>.sg-section:not({each}) {{ display: none; }}"
        ".sg-layout { margin-top: 100.5px !important; }"
        "body::before, .sg-toolbar, .sg-nav { background: red !important; opacity: 1 !important; }</style>",
    )
    catalog = look_screens.Screen("styleguide", "", look_screens._shown(each), each=each)
    shots = []
    for site in (SITE, copied_site):
        with look_compare.served(site) as base:
            shots.append(shoot(browser, content, base, catalog, "phone turned"))
    assert list(shots[0]) == ["styleguide: buttons", "styleguide: view-header", "styleguide: help-admin"]
    assert differ(*shots) == []


def test_a_bar_that_sticks_to_the_window_s_edge_is_shot_where_it_belongs(browser, content, copied_site):
    catalog = look_screens.Screen("styleguide", "", look_screens._shown("#bar"), each="#bar")
    page = copied_site / "styleguide.html"
    source = page.read_text(encoding="utf-8")
    shots = []
    for place in ("position: sticky; bottom: 10px", "position: relative"):
        bar = f'<p style="height: 1500px">Text</p><div style="{place}">Bar<b style="position: absolute; top: 0">x</b></div>'
        page.write_text(f'{source}<section id="bar">{bar}</section>', encoding="utf-8")
        with look_compare.served(copied_site) as base:
            shots.append(shoot(browser, content, base, catalog, "phone"))
    assert differ(*shots) == []


def shoot_twice(browser, content, screen, size="desktop"):
    with (
        look_compare.served(SITE) as base,
        look_compare.opened(browser, look_compare.GitHub(content), base, screen, size, "light") as shots,
    ):
        return [{name: shot() for name, shot in shots.items()} for _ in range(2)]


def test_a_section_can_be_shot_again_after_the_others(browser, content):
    each = "#spacing, #buttons, #fullscreen-lines-set-even"
    catalog = look_screens.Screen("styleguide", "", look_screens._shown(each), each=each)
    assert differ(*shoot_twice(browser, content, catalog, "phone")) == []


def tall_page(windows, bar, also=""):
    """So many windows of rows, each of its own green, and a bar as high as so many
    hundredths of a window that stays in it: at its top, or at its bottom if below
    nought. How many rows there are, and the way to the page."""
    rows = round(windows * 10) - 2 - abs(bar) // 10

    def reach(page):
        page.evaluate(
            """([rows, bar, also]) => {
              // A page made shorter for a moment, were it only by a select put away, leaves its
              // end. Browsers put it back by what it is anchored to, but not every time.
              document.documentElement.style.overflowAnchor = 'none';
              document.body.style.cssText = 'margin: 0; padding: 0; background: none';
              const row = (n) => `<div style="height: 10vh; background: rgb(0, ${n}, 0)"></div>`;
              const theBar = `<div style="height: ${Math.abs(bar)}vh; width: 100%; background: blue; z-index: 2;
                position: ${bar < 100 ? 'sticky' : 'fixed'}; ${bar < 0 ? 'bottom' : 'top'}: 0"></div>`;
              document.body.innerHTML = '<select style="display: block; height: 20vh"></select>'
                + `${also}${bar > 0 ? theBar : ''}<main>${Array.from({ length: rows }, (_, n) => row(n + 1)).join('')}</main>`
                + (bar < 0 ? theBar : '');
              // As an app does that draws what comes into sight a moment later.
              const last = document.querySelector('main').lastChild, { background } = last.style;
              if (document.body.scrollHeight > innerHeight) last.style.background = 'red';
              addEventListener('scroll', () => {
                let frames = 8;
                (function step() {
                  if (frames--) requestAnimationFrame(step);
                  else last.style.background = scrollY ? background : 'red';
                })();
              }); }""",
            [rows, bar, also],
        )

    return rows, reach


def rows_seen(shots):
    seen = set()
    for png in shots.values():
        image = Image.open(io.BytesIO(png)).convert("RGB")
        seen |= {green for red, green, blue in map(image.getpixel, ((700, y) for y in range(900))) if not red + blue}
    return seen


@pytest.mark.parametrize(
    ("windows", "bar", "is_long", "parts"),
    [
        (1, 40, False, 1),
        (3, 0, False, 3),
        (2.2, 40, False, 4),
        (3, 40, False, 5),
        (3, 40, True, 1),
        pytest.param(2.2, 80, False, 11, id="a bar over most of the window"),
        pytest.param(2.2, -40, False, 4, id="a bar at the bottom"),
        pytest.param(3, 100, False, 2, id="a layer over all of it, which takes no room"),
    ],
)
def test_a_page_is_shot_to_its_end_and_nothing_of_it_is_left_out(browser, content, windows, bar, is_long, parts):
    rows, reach = tall_page(windows, bar)
    once, again = shoot_twice(browser, content, look_screens.Screen("page", "", reach, long=is_long))
    assert list(once) == ["page", *(f"page, part {n}" for n in range(2, parts + 1))]
    assert differ(once, again) == []
    assert rows_seen(once) == set(range(1, 0 if bar == 100 else 5 if is_long else rows + 1))


@pytest.mark.parametrize(
    ("bar", "parts", "also"),
    [
        pytest.param(
            0, 3, '<div style="position: fixed; inset: 0 0 60%; opacity: 0"></div>', id="a sheet not faded in"
        ),
        pytest.param(40, 5, '<div style="position: fixed; inset: 0; z-index: 3"></div>', id="an empty layer over it"),
        pytest.param(40, 5, '<div style="position: fixed; inset: 15px"></div>', id="an empty layer short of the edges"),
        pytest.param(40, 5, '<div style="position: fixed; inset: 41% 0 0"></div>', id="an empty layer under the bar"),
        pytest.param(
            40,
            5,
            '<div style="position: fixed; inset: 0 0 50%"></div><div style="position: fixed; inset: 50% 0 0"></div>',
            id="two empty layers side by side",
        ),
        pytest.param(40, 5, '<div style="position: fixed; inset: 150vh 0 auto">later</div>', id="a sheet below it"),
        pytest.param(0, 5, '<div style="position: fixed; inset: 60vh 0 -60vh"></div>', id="a sheet half way in"),
        pytest.param(0, 3, '<button style="position: fixed; right: 16px; bottom: 40px">?</button>', id="a button"),
        pytest.param(
            0, 5, '<nav style="position: fixed; inset: auto 5% 40px; height: 56px"></nav>', id="a floating bar"
        ),
    ],
)
def test_what_else_stays_in_the_window_takes_only_as_many_pictures_as_it_must(browser, content, bar, parts, also):
    rows, reach = tall_page(3, bar, also)
    once, _ = shoot_twice(browser, content, look_screens.Screen("page", "", reach))
    assert len(once) == parts
    assert rows_seen(once) == set(range(1, rows + 1))


def test_a_page_under_a_bar_that_leaves_no_line_free_is_shot_a_window_at_a_time(browser, content):
    _, reach = tall_page(2.2, 99)
    once, _ = shoot_twice(browser, content, look_screens.Screen("page", "", reach))
    assert len(once) == 3


def test_and_as_wide_as_on_the_page(browser, content):
    catalog = look_screens.Screen("styleguide", "", look_screens._shown("#spacing"), each="#spacing, #buttons")
    widths = """() => ['spacing', 'buttons'].map((id) => document.getElementById(id).getBoundingClientRect().width)"""
    context = look_compare._context(browser, look_compare.GitHub(content), "desktop", "light")
    with look_compare.served(SITE) as base, closing(context):
        page = context.new_page()
        page.goto(f"{base}/styleguide.html")
        on_the_page = page.evaluate(widths)
        for shot in look_compare._shots(page, catalog).values():
            shot()
        assert page.evaluate(widths) == on_the_page


def test_a_screen_that_is_not_reached_is_named_and_the_others_are_still_compared(content, copied_site):
    add_to(copied_site / "js" / "app.js", "\nSPA.confirm = undefined;")
    look = compare(SITE, copied_site, content, "dialog", "fullscreen")
    assert [failure.split(":")[0] for failure in look.failures] == ["dialog, desktop, dark, after the change"]
    assert (look.pictures, look.changes) == (1, [])


def test_a_section_the_change_takes_away_is_told(browser, content, copied_site):
    each = "#spacing, #spaces, #buttons"
    catalog = look_screens.Screen("styleguide", "", look_screens._shown("#buttons"), each=each)
    add_to(copied_site / "styleguide.html", "<script>document.getElementById('spacing').id = 'spaces'</script>")
    look = compare_screen(browser, content, SITE, copied_site, catalog)
    assert [(change.screen, change.only_one) for change in look.changes] == [
        ("styleguide: spacing", "only before"),
        ("styleguide: spaces", "only after"),
    ]


def test_a_screen_the_change_brings_is_new(browser, content, copied_site):
    brought = look_screens.Screen("new", "#/", lambda page: page.evaluate("document.getElementById('new').click()"))
    add_to(copied_site / "index.html", '<p id="new">A new one</p>')
    look = compare_screen(browser, content, SITE, copied_site, brought)
    assert [(change.screen, change.only_one) for change in look.changes] == [("new", "only after")]
    assert look.failures == []


def test_a_side_opened_later_is_given_time_to_catch_up(browser, content):
    """What a page still does on a timer the older side may have done by the first shot."""

    def reach(page):
        page.wait_for_timeout(1000)
        page.evaluate("""() => { setTimeout(async () => {
          await fetch('https://api.github.com/user');
          setTimeout(() => { document.body.style.background = 'red'; }, 400);
        }, 1000); }""")

    look = compare_screen(browser, content, SITE, SITE, look_screens.Screen("page", "#/", reach))
    assert (look.pictures, look.changes, look.failures) == (1, [], [])
