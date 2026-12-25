"""tools/look_compare.py with a browser, over a made-up repository: the site is the
real one, the talk in it is not."""

import functools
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


def compare(before, after, content, *screens):
    return look_compare.compare(before, after, content, E2E_BROWSER, screens, 1, sizes=["desktop"], themes=["dark"])


@pytest.mark.parametrize("screen", look_screens.SCREENS, ids=lambda screen: screen.name)
def test_the_screen_is_reached(browser, content, screen):
    with look_compare.served(SITE) as base:
        pictures = shoot(browser, content, base, screen)
    assert all(png.startswith(b"\x89PNG") for png in pictures.values())
    assert len(pictures) > 1 if screen.each else next(iter(pictures)) == screen.name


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


def test_a_select_looks_the_same_whenever_its_font_comes(browser, content):
    """Laid out in other letters first, one in Chromium keeps their place for its text."""

    def reach(page, is_late):
        page.evaluate(
            """async (isLate) => {
              const font = new FontFace('Own', 'url(fonts/Inter-normal-latin.woff2)');
              const comes = () => { document.fonts.add(font); return font.load(); };
              if (!isLate) await comes();
              document.body.innerHTML = `<style>@font-face { font-family: Tall; ascent-override: 130%;
                  src: local('Arial'), local('Liberation Sans'); }</style>
                <select style="font: 14px Own, Tall"><option>Text</option></select>`;
              document.body.offsetHeight;
              if (isLate) await comes();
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
    with (
        look_compare.served(SITE) as base,
        look_compare.opened(browser, look_compare.GitHub(content), base, fullscreen, size, "light") as shots,
    ):
        at_once = shots["fullscreen"]()
        time.sleep(4)
        assert look_compare.difference(at_once, shots["fullscreen"]()) is None


def test_a_screen_that_never_comes_to_rest_is_given_up(browser, content):
    def reach(page):
        page.set_default_timeout(500)
        page.evaluate("document.body.animate({ opacity: [0, 1] }, 100).updatePlaybackRate(0)")

    stuck = look_screens.Screen("stuck", "", reach)
    with look_compare.served(SITE) as base, pytest.raises(BrowserError, match="Timeout 500ms"):
        shoot(browser, content, base, stuck)


def test_a_changed_rule_is_seen_where_it_shows_and_nowhere_else(content, copied_site):
    with (copied_site / "css" / "components.css").open("a", encoding="utf-8") as sheet:
        sheet.write("#view-preview.fs-mode #subtitle-overlay { color: rgb(1, 2, 3); }")
    look = compare(SITE, copied_site, content, "list", "fullscreen")
    (change,) = look.changes
    assert (look.pictures, change.screen, change.where) == (2, "fullscreen", "desktop, dark")
    colours = Image.open(io.BytesIO(change.after)).convert("RGB").getcolors(1 << 24)
    assert (1, 2, 3) in {colour for _, colour in colours}


def test_a_section_is_shot_alone_and_the_same_whatever_else_is_on_the_page(browser, content, copied_site):
    each = "#buttons, #view-header, #help-admin"
    with (copied_site / "styleguide.html").open("a", encoding="utf-8") as page:
        page.write(f"<style>.sg-section:not({each}) {{ display: none; }}")
        page.write(".sg-layout { margin-top: 100.5px !important; }")
        page.write("body::before, .sg-toolbar, .sg-nav { background: red !important; opacity: 1 !important; }</style>")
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


@pytest.mark.parametrize(("windows", "pictures"), [(1, 1), (2.2, 3), (3, 3), (3.1, 1)])
def test_a_page_a_little_longer_than_the_window_is_shot_to_its_end(browser, content, windows, pictures):
    def reach(page):
        page.evaluate(
            """(windows) => {
              document.body.style.cssText = 'margin: 0; padding: 0; background: none';
              document.body.innerHTML = `<div style="height: ${windows * 100 - 10}vh; background: black"></div>
                <div id="foot" style="height: 10vh; background: ${windows > 1 ? 'red' : 'white'}"></div>`;
              // As an app does that draws what comes into sight a moment later.
              addEventListener('scroll', () => {
                let frames = 8;
                (function step() {
                  if (frames--) requestAnimationFrame(step);
                  else foot.style.background = scrollY ? 'white' : 'red';
                })();
              }); }""",
            windows,
        )

    once, again = shoot_twice(browser, content, look_screens.Screen("page", "", reach))
    assert list(once) == ["page", "page, window 2", "page, window 3"][:pictures]
    assert differ(once, again) == []
    foot = Image.open(io.BytesIO([*once.values()][-1])).convert("L").getpixel((700, 890))
    assert foot == (255 if windows <= 3 else 0), "the last one shows the end of the page"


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
    (copied_site / "index.html").write_text("<p>nothing here", encoding="utf-8")
    look = compare(SITE, copied_site, content, "dialog", "styleguide")
    assert [failure.split(":")[0] for failure in look.failures] == ["dialog, desktop, dark"]
    assert look.pictures > 1 and look.changes == []


def test_a_section_the_change_takes_away_is_told(content, copied_site):
    page = copied_site / "styleguide.html"
    page.write_text(page.read_text(encoding="utf-8").replace('id="spacing"', 'id="spaces"'), encoding="utf-8")
    look = compare(SITE, copied_site, content, "styleguide")
    assert {(change.screen, change.only_one) for change in look.changes} == {
        ("styleguide: spacing", "only before"),
        ("styleguide: spaces", "only after"),
    }


def test_a_screen_the_change_brings_is_new(content, copied_site):
    (copied_site / "index.html").write_text("<p>nothing here", encoding="utf-8")
    look = compare(copied_site, SITE, content, "dialog")
    assert [(change.screen, change.before) for change in look.changes] == [("dialog", None)]
    assert look.failures == []
