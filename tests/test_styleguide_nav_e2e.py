"""The catalog's own navigation, in a browser.

site/styleguide.html is tens of screens long and grows with every component.
It is found in through a contents column built from its sections, a filter, a
link to any section, and sections that fold — on a phone the contents wait in
a sheet behind a button. What is decided without a browser is in
tests/test_styleguide_nav.js; what only a browser shows is here: that a link
lands on its section, that a folded section still measures its phone frames
when it opens, that a folded page prints whole.
"""

import json
from contextlib import contextmanager

import pytest

from tests.test_preview_spa import server, spa_path  # noqa: F401 — re-exported fixtures

pytestmark = pytest.mark.e2e

DESKTOP = {"width": 1440, "height": 900}
CLOSED_KEY = "sg-closed"

READY = "() => document.readyState === 'complete' && document.querySelectorAll('#sg-toc a').length > 0"
SECTIONS = "[...document.querySelectorAll('.sg-section')].map((s) => s.id)"
OPEN = "[...document.querySelectorAll('.sg-section[open]')].map((s) => s.id)"
SHOWN = "[...document.querySelectorAll('.sg-section:not([hidden])')].map((s) => s.id)"
LISTED = "[...document.querySelectorAll('#sg-toc li:not([hidden]) a')].map((a) => a.hash.slice(1))"
SHEET_OPEN = "document.getElementById('sg-nav').matches(':popover-open')"
# The outermost boxes that reach past the screen's right edge, each with its section.
PAST_THE_EDGE = """(() => {
  const edge = document.documentElement.clientWidth + 0.5;
  const past = (e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right > edge;
  return [...document.querySelectorAll('.sg-main *')].filter((e) => past(e) && !past(e.parentElement)).map((e) =>
    ((e.closest('.sg-section') || {}).id || '-') + ' ' + e.tagName.toLowerCase() + '.' + e.className
      + ' to ' + Math.round(e.getBoundingClientRect().right) + ' of ' + Math.round(edge));
})()"""

# The section's heading sits just under the sticky toolbar, where a link to it
# should leave it: the toolbar's height plus the section's scroll margin.
LANDED = """(id) => {
  const top = document.getElementById(id).getBoundingClientRect().top;
  const bar = document.querySelector('.sg-toolbar').getBoundingClientRect().bottom;
  return top >= bar && top - bar <= 16;
}"""

# Once the page's own `load` handlers are through, the last of which follows the
# link, the sections in which an example's nodes were replaced. Asked for at
# DOMContentLoaded, to come after them. The script also reaches the phone frames
# and the tab's first, empty page, which hold no catalog.
WATCH_WHAT_IS_DRAWN_AFTER_LOAD = """
addEventListener('DOMContentLoaded', () => addEventListener('load', () => {
  const catalog = document.querySelector('.sg-main');
  if (!catalog) return;
  const sections = new Set();
  const note = (records) => records.forEach((r) => sections.add((r.target.closest('.sg-section') || {}).id || '-'));
  const seen = new MutationObserver(note);
  seen.observe(catalog, {childList: true, subtree: true});
  window.drawnAfterLoad = () => { note(seen.takeRecords()); return [...sections]; };
}, {once: true}), {once: true});
"""
FRAMES_IN = """() => [...document.querySelectorAll('iframe')]
  .every((f) => f.contentDocument && f.contentDocument.readyState === 'complete')"""
# Whatever waits on the fonts has run two frames after they are all in.
DRAWN_AFTER_LOAD = """async () => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  return window.drawnAfterLoad();
}"""


@pytest.fixture
def desktop(browser):
    ctx = browser.new_context(viewport=DESKTOP)
    yield ctx
    ctx.close()


@contextmanager
def _catalog(ctx, server, fragment=""):  # noqa: F811
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto(f"{server}/styleguide.html{fragment}")
    pg.wait_for_function(READY)
    yield pg
    assert not errors, "uncaught JS error(s) in the styleguide:\n  " + "\n  ".join(errors)


def _fold_everything_and_reload(pg):
    pg.click('[data-sg-fold="closed"]')
    pg.wait_for_function(f"() => {OPEN}.length === 0")
    pg.reload()
    pg.wait_for_function(READY)


def test_a_first_visit_shows_every_section_open_and_listed_from_the_top(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        sections = pg.evaluate(SECTIONS)
        seen = pg.evaluate(
            f"""({{
              open: {OPEN}, listed: {LISTED}, scrolled: scrollY,
              groups: [...document.querySelectorAll('.sg-group')].map((g) => g.getAttribute('aria-label')),
              labels: [...document.querySelectorAll('#sg-toc .sg-nav__label')].map((l) => l.textContent),
              sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              focused: document.activeElement.id,
              ring: getComputedStyle(document.activeElement).outlineStyle,
            }})"""
        )
    assert len(sections) >= 30, f"the catalog lost its sections: {sections}"
    assert seen["open"] == sections, "a first visit shows every section open"
    assert seen["listed"] == sections, "the contents list every section, in page order"
    assert seen["labels"] == seen["groups"], "the contents name every group"
    assert seen["scrolled"] == 0, "the page opens at its top, not at the focus example"
    assert seen["sideways"] == 0, "the page scrolls sideways"
    assert seen["focused"] == "sg-focus-example" and seen["ring"] != "none", f"the focus example lost its ring: {seen}"


def test_a_link_to_a_section_lands_on_it_and_lights_its_entry(desktop, server):  # noqa: F811
    with _catalog(desktop, server, "#export-menu") as pg:
        pg.wait_for_function(LANDED, arg="export-menu")
        pg.wait_for_function("() => (document.querySelector('#sg-toc a[aria-current]') || {}).hash === '#export-menu'")


@pytest.mark.parametrize("face_comes_last", [False, True])
def test_no_example_is_drawn_again_once_the_page_has_loaded(desktop, server, face_comes_last):  # noqa: F811
    """A link is followed for the last time at `load`, so that is when every example has to be in.

    A promise of the subtitle face settles after `load` where the face is the
    last to come, and WebKit settles `document.fonts.ready` later still. An
    example that draws itself again from there replaces its nodes under a link
    already followed, and the linked section then ends up four pixels off about
    one visit in four: the phone frames are still being measured, and WebKit
    stops holding the page to them.
    """
    held = []
    desktop.add_init_script(WATCH_WHAT_IS_DRAWN_AFTER_LOAD)
    if face_comes_last:
        desktop.route("**/fonts/SYSubtitleSerif-Regular.ttf", lambda route: held.append(route))
    pg = desktop.new_page()
    pg.goto(f"{server}/styleguide.html", wait_until="domcontentloaded")
    if face_comes_last:
        pg.wait_for_function(FRAMES_IN)
        assert held, "the catalog's examples must have asked for the subtitle face"
        pg.evaluate(
            "document.querySelectorAll('.fs-text').forEach((cue) => { cue.dataset.drawn = 'in the fallback'; })"
        )
        for route in held:
            route.continue_()
    pg.wait_for_function(READY)
    drawn = pg.evaluate(DRAWN_AFTER_LOAD)
    assert drawn == [], f"drawn again after the page had loaded: {drawn}"
    assert pg.locator(".fs-text").count() == 3
    assert pg.locator(".fs-text[data-drawn]").count() == 0, "a cue still stands as the fallback drew it"


CUE_LINES = """() => {
  const lines = [];
  let top = null;
  for (const word of document.querySelectorAll('#subtitle-overlay .fs-word')) {
    const box = word.getBoundingClientRect();
    if (top === null || box.top - top > box.height / 2) { lines.push(word.textContent); top = box.top; }
    else lines[lines.length - 1] += ' ' + word.textContent;
  }
  return lines;
}"""


def test_the_embedded_examples_cue_is_set_for_the_width_it_is_shown_at(desktop, server):  # noqa: F811
    """As the render loop would have it: anew for each width the window comes
    to, and on unfolding, a folded section having had no width to set it for."""
    whole, even = ["Кундаліні піднімається сама"], ["Кундаліні", "піднімається сама"]
    # Here the browser's own wrap would leave the last word alone.
    narrow = {"width": 480, "height": 800}
    with _catalog(desktop, server) as pg:
        assert pg.evaluate(CUE_LINES) == whole
        pg.set_viewport_size(narrow)
        pg.wait_for_function(f"(even) => String(({CUE_LINES})()) === String(even)", arg=even)
        pg.set_viewport_size(DESKTOP)
        pg.wait_for_function(f"(whole) => String(({CUE_LINES})()) === String(whole)", arg=whole)
        pg.evaluate("document.getElementById('embedded-subtitle-block').open = false")
        pg.set_viewport_size(narrow)
        pg.wait_for_function("() => innerWidth === 480")
        pg.evaluate("document.getElementById('embedded-subtitle-block').open = true")
        pg.wait_for_function(f"(even) => String(({CUE_LINES})()) === String(even)", arg=even)


def test_folding_everything_is_remembered_and_the_examples_are_still_built(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        sections = pg.evaluate(SECTIONS)
        pg.click('[data-sg-fold="closed"]')
        pg.wait_for_function(f"() => {OPEN}.length === 0")
        pg.wait_for_function(
            "([key, n]) => JSON.parse(localStorage.getItem(key) || '[]').length === n", arg=[CLOSED_KEY, len(sections)]
        )
        height = pg.evaluate("document.documentElement.scrollHeight")
        pg.reload()
        pg.wait_for_function(READY)
        after = pg.evaluate(f"({{open: {OPEN}, built: document.querySelectorAll('.burn-seg').length}})")
    assert height < 4 * DESKTOP["height"], f"folded, the catalog is still {height}px tall"
    assert after["open"] == [], "the folding was forgotten on reload"
    assert after["built"] > 0, "the live examples of a folded section were never built"


def test_a_section_the_memory_does_not_know_shows_open(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        sections = pg.evaluate(SECTIONS)
        pg.evaluate("([key, ids]) => localStorage.setItem(key, JSON.stringify(ids))", [CLOSED_KEY, ["palette", "gone"]])
        pg.reload()
        pg.wait_for_function(READY)
        opened = pg.evaluate(OPEN)
    assert opened == [s for s in sections if s != "palette"]


def test_a_contents_link_unfolds_its_section_and_its_phone_frames_are_measured(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        _fold_everything_and_reload(pg)
        pg.click('#sg-toc a[href="#view-header"]')
        # Chromium gives a frame in a folded section no layout, so its height
        # reads 0 until the section opens and it is measured again.
        pg.wait_for_function(
            """() => {
              const frames = [...document.querySelectorAll('#view-header iframe.sg-phone')];
              return frames.length > 0 && frames.every((f) => f.getBoundingClientRect().height >= 40);
            }"""
        )
        pg.wait_for_function(LANDED, arg="view-header")
        opened = pg.evaluate(OPEN)
    assert opened == ["view-header"]


def test_a_link_to_an_example_inside_a_folded_section_unfolds_it(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        _fold_everything_and_reload(pg)
        pg.evaluate("location.hash = '#sg-burn-panels'")
        pg.wait_for_function(f"() => {OPEN}.includes('export-menu')")
        assert pg.evaluate(OPEN) == ["export-menu"]


def test_a_folded_page_prints_whole_and_without_the_page_chrome(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        _fold_everything_and_reload(pg)
        pg.emulate_media(media="print")
        printed = pg.evaluate(
            """({
              palette: document.getElementById('sw-neutral').getBoundingClientRect().height,
              nav: getComputedStyle(document.getElementById('sg-nav')).display,
              toolbar: getComputedStyle(document.querySelector('.sg-toolbar')).display,
            })"""
        )
    assert printed["palette"] > 0, "a folded section prints as its heading alone"
    assert printed["nav"] == "none" and printed["toolbar"] == "none", f"the page chrome is printed: {printed}"


def test_the_filter_narrows_the_page_and_the_contents_alike(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        sections = pg.evaluate(SECTIONS)
        pg.keyboard.press("/")
        assert pg.evaluate("document.activeElement.id") == "sg-filter", "the slash key did not reach the filter"
        pg.keyboard.type("btn--busy")
        pg.wait_for_function(f"() => {SHOWN}.length < {len(sections)}")
        narrowed = pg.evaluate(
            f"""({{
              shown: {SHOWN}, listed: {LISTED}, count: document.getElementById('sg-filter-count').textContent,
              empty_groups_shown: [...document.querySelectorAll('.sg-group:not([hidden])')]
                .filter((g) => !g.querySelector('.sg-section:not([hidden])')).length,
            }})"""
        )
        pg.keyboard.press("Escape")
        pg.wait_for_function(f"() => {SHOWN}.length === {len(sections)}")
        cleared = pg.evaluate(f"({{listed: {LISTED}, value: document.getElementById('sg-filter').value}})")
    assert "buttons" in narrowed["shown"] and len(narrowed["shown"]) <= 5, f"not narrowed to the class: {narrowed}"
    assert narrowed["listed"] == narrowed["shown"], "the contents and the page disagree on what the filter keeps"
    assert narrowed["count"] == f"{len(narrowed['shown'])} of {len(sections)} sections"
    assert narrowed["empty_groups_shown"] == 0, "a group with nothing left keeps its name on the page"
    assert cleared == {"listed": sections, "value": ""}, "Escape did not clear the filter"


def test_a_heading_folds_its_section_from_the_keyboard_with_a_focus_ring(desktop, server):  # noqa: F811
    with _catalog(desktop, server) as pg:
        pg.focus("#palette > summary")
        pg.keyboard.press("Enter")
        pg.wait_for_function("() => !document.getElementById('palette').open")
        ring = pg.evaluate("getComputedStyle(document.querySelector('#palette > summary')).outlineStyle")
        pg.keyboard.press("Enter")
        pg.wait_for_function("() => document.getElementById('palette').open")
    assert ring != "none", "a focused heading shows no focus ring"


@pytest.mark.mobile
def test_on_a_phone_the_contents_wait_behind_a_button_and_nothing_scrolls_sideways(phone, server):  # noqa: F811
    with _catalog(phone, server) as pg:
        pg.wait_for_selector("iframe.sg-phone", state="attached")
        seen = pg.evaluate(
            f"""({{
              sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              past_the_edge: {PAST_THE_EDGE},
              nav: getComputedStyle(document.getElementById('sg-nav')).display,
              button: getComputedStyle(document.querySelector('.sg-nav-open')).display,
            }})"""
        )
    assert seen["sideways"] == 0, (
        f"the catalog scrolls sideways by {seen['sideways']}px on a phone; past its right edge: {seen['past_the_edge']}"
    )
    assert seen["nav"] == "none" and seen["button"] != "none", f"the contents are not behind their button: {seen}"


@pytest.mark.mobile
def test_on_a_phone_the_contents_open_as_a_sheet_and_a_link_closes_it(phone, server):  # noqa: F811
    with _catalog(phone, server) as pg:
        pg.click(".sg-nav-open")
        pg.wait_for_function(f"() => {SHEET_OPEN}")
        sheet = pg.evaluate(
            """(() => {
              const box = document.getElementById('sg-nav').getBoundingClientRect();
              return {left: box.left, right: box.right, top: box.top, width: document.documentElement.clientWidth,
                      bar: document.querySelector('.sg-toolbar').getBoundingClientRect().bottom};
            })()"""
        )
        pg.click('#sg-toc a[href="#share-menu"]')
        pg.wait_for_function(f"() => !{SHEET_OPEN}")
        pg.wait_for_function(LANDED, arg="share-menu")
        address = pg.evaluate("location.hash")
    assert sheet["left"] == 0 and sheet["right"] == sheet["width"], f"the sheet is not the screen's width: {sheet}"
    assert abs(sheet["top"] - sheet["bar"]) <= 1, f"the sheet does not start under the toolbar: {sheet}"
    assert address == "#share-menu"


@pytest.mark.mobile
def test_on_a_phone_escape_closes_the_contents(phone, server):  # noqa: F811
    with _catalog(phone, server) as pg:
        pg.click(".sg-nav-open")
        pg.wait_for_function(f"() => {SHEET_OPEN}")
        pg.keyboard.press("Escape")
        pg.wait_for_function(f"() => !{SHEET_OPEN}")
        assert json.loads(pg.evaluate(f"JSON.stringify({OPEN})")) == pg.evaluate(SECTIONS), (
            "closing the sheet folded a section"
        )
