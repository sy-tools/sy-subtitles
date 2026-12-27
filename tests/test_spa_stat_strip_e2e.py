"""The index's stat strip (.stats-bar) on a phone, in both interface languages.

The strip is the filter of the index, and it sits above the list, so its
height is paid before the first talk shows. On a phone the chips are compact
and share a row while they fit — at 390px three for a visitor and four for a
reviewer, in either language — and wrap when they do not, as a reviewer's four
do in Ukrainian at 360px. They never scroll out of sight sideways: an operator
filters by all nine stages and has to see all nine. And each is a filter to
tap, so none is narrower than --touch-min.

The labels are the app's own strings; "Потребує перевірки" is half again as
wide as "Needs review", so a row that fits in one language says nothing about
the other.
"""

import pytest

from tests.conftest import TAB
from tests.test_spa_auth_actions_e2e import SPA_URL
from tests.test_spa_auth_actions_e2e import _page as _visitor_page
from tests.test_spa_operator_mode_e2e import OPERATOR, STATUS, TREE, _page, server  # noqa: F401

pytestmark = pytest.mark.e2e

PHONE = {"width": 390, "height": 844}
NARROWER_PHONE = {"width": 360, "height": 780}
DESKTOP = {"width": 1280, "height": 800}
LANGS = ["uk", "en"]
REVIEWER = {"login": "IrynaFilSY", "avatar_url": "icon.png", "id": 5}
# A row of compact chips, against the 81px of a desktop tile.
CHIP_ROW = 60
ROW_GAP = 6
TOUCH_MIN = 44

# The fixture repo holds four talks and the corpus over a hundred; a chip is as
# wide as its number wherever the label under it is short.
CORPUS_SIZED_NUMBERS = "document.querySelectorAll('#stats-bar .num').forEach((n) => { n.textContent = '136'; })"

STRIP = """async (touchMin) => {
  await document.fonts.ready;
  const bar = document.getElementById('stats-bar');
  // The index rises into place (.sy-enter), and WebKit reads a moving box
  // where it is at that instant, even within one task: chips of one row, read
  // one after another, would land on different pixels.
  const moving = () => document.getAnimations()
    .filter((a) => a.playState !== 'finished' && a.effect.target && a.effect.target.contains(bar));
  while (moving().length) await Promise.allSettled(moving().map((a) => a.finished));
  const cards = [...bar.children];
  const box = (e) => e.getBoundingClientRect();
  const style = getComputedStyle(cards[0]);
  const screen = document.documentElement.clientWidth;
  return {
    filters: cards.map((c) => c.dataset.filter),
    rows: new Set(cards.map((c) => Math.round(box(c).top))).size,
    height: bar.offsetHeight,
    cut_off: cards.filter((c) => box(c).left < 0 || box(c).right > screen + 0.5).map((c) => c.dataset.filter),
    hidden_sideways: bar.scrollWidth - bar.clientWidth,
    too_small: cards.filter((c) => box(c).width < touchMin - 0.5 || box(c).height < touchMin - 0.5)
      .map((c) => c.dataset.filter + ' ' + Math.round(box(c).width) + 'x' + Math.round(box(c).height)),
    wrapped_labels: cards.filter((c) => box(c.querySelector('.label')).height > 20).map((c) => c.dataset.filter),
    page_overflow: document.documentElement.scrollWidth - screen,
    padding: style.padding,
    number_size: getComputedStyle(cards[0].querySelector('.num')).fontSize,
  };
}"""


def _strip(pg, server, lang, viewport, wait_for):  # noqa: F811
    pg.set_viewport_size(viewport)
    pg.add_init_script(f"localStorage.setItem('sy_lang', '{lang}')")
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(f".stat-card[data-filter='{wait_for}']", timeout=10000)
    pg.evaluate(CORPUS_SIZED_NUMBERS)
    return pg.evaluate(STRIP, TOUCH_MIN)


def _visitor(browser, server, lang, viewport=PHONE, expert=False):  # noqa: F811
    ctx, pg = _visitor_page(browser, [], STATUS, signed_in=False, tree=TREE)
    try:
        if expert:
            pg.add_init_script("localStorage.setItem('sy_expert_mode', '1')")
        return _strip(pg, server, lang, viewport, "approved" if expert else "all")
    finally:
        ctx.close()


def _signed_in(browser, server, lang, user, wait_for, viewport=PHONE):  # noqa: F811
    ctx, pg = _page(browser, [], user)
    try:
        return _strip(pg, server, lang, viewport, wait_for)
    finally:
        ctx.close()


def _assert_all_in_reach(strip):
    assert not strip["cut_off"], f"chips off the screen: {strip}"
    assert not strip["too_small"], f"chips too small for a finger: {strip}"
    assert strip["hidden_sideways"] <= 0, f"chips scrolled out of sight: {strip}"
    assert strip["page_overflow"] <= 0, f"the strip pushes the page sideways: {strip}"
    assert not strip["wrapped_labels"], f"a label breaks inside its chip: {strip}"
    rows = strip["rows"]
    assert strip["height"] <= rows * CHIP_ROW + (rows - 1) * ROW_GAP, f"rows taller than a compact chip: {strip}"


@pytest.mark.parametrize("lang", LANGS)
def test_a_visitor_s_three_chips_share_one_row_at_390px(browser, server, lang):  # noqa: F811
    strip = _visitor(browser, server, lang)
    assert strip["filters"] == ["all", "needs-review", "in-review"]
    assert strip["rows"] == 1, f"three chips wrap: {strip}"
    _assert_all_in_reach(strip)


@pytest.mark.parametrize("lang", LANGS)
def test_a_reviewer_s_four_chips_share_one_row_at_390px(browser, server, lang):  # noqa: F811
    strip = _signed_in(browser, server, lang, REVIEWER, "mine")
    assert strip["filters"] == ["all", "needs-review", "in-review", "mine"]
    assert strip["rows"] == 1, f"four chips wrap: {strip}"
    _assert_all_in_reach(strip)


@pytest.mark.parametrize("lang", LANGS)
def test_a_reviewer_s_four_chips_wrap_and_stay_in_reach_at_360px(browser, server, lang):  # noqa: F811
    strip = _signed_in(browser, server, lang, REVIEWER, "mine", viewport=NARROWER_PHONE)
    assert strip["rows"] <= 2, f"four chips take more than two rows: {strip}"
    _assert_all_in_reach(strip)


@pytest.mark.parametrize("lang", LANGS)
def test_expert_chips_wrap_and_stay_in_reach_at_390px(browser, server, lang):  # noqa: F811
    strip = _visitor(browser, server, lang, expert=True)
    assert len(strip["filters"]) == 5
    assert strip["rows"] <= 2, f"five chips take more than two rows: {strip}"
    _assert_all_in_reach(strip)


@pytest.mark.parametrize("lang", LANGS)
def test_an_operator_sees_all_nine_stage_chips_at_390px(browser, server, lang):  # noqa: F811
    strip = _signed_in(browser, server, lang, OPERATOR, "op-all")
    assert len(strip["filters"]) == 9
    assert strip["rows"] <= 3, f"nine chips take more than three rows: {strip}"
    _assert_all_in_reach(strip)


def test_the_strip_measure_sees_a_chip_pushed_off_the_screen(browser, server):  # noqa: F811
    ctx, pg = _visitor_page(browser, [], STATUS, signed_in=False, tree=TREE)
    try:
        _strip(pg, server, "uk", PHONE, "all")
        pg.evaluate("document.getElementById('stats-bar').style.flexWrap = 'nowrap'")
        pg.evaluate("document.querySelector('#stats-bar .stat-card').style.minWidth = '500px'")
        strip = pg.evaluate(STRIP, TOUCH_MIN)
    finally:
        ctx.close()
    assert strip["cut_off"] and strip["page_overflow"] > 0, f"chips past the edge read as on screen: {strip}"


# A loaded runner reads one chip some time after the one before it.
CHIPS_READ_FAR_APART = """
const read = Element.prototype.getBoundingClientRect;
Element.prototype.getBoundingClientRect = function () {
  if (this.matches('.stat-card')) { const until = performance.now() + 40; while (performance.now() < until); }
  return read.call(this);
};
"""


def test_the_strip_is_measured_once_its_entrance_has_played(browser, server):  # noqa: F811
    ctx, pg = _visitor_page(browser, [], STATUS, signed_in=False, tree=TREE)
    try:
        pg.add_init_script(CHIPS_READ_FAR_APART)
        strip = _strip(pg, server, "uk", PHONE, "all")
    finally:
        ctx.close()
    assert strip["rows"] == 1, f"one row read while it was still sliding into place: {strip}"


LAST_ROW_OF_ONE = """() => {
  const bar = document.getElementById('stats-bar');
  [...bar.children].slice(0, -1).forEach((card) => { card.style.flexBasis = '100%'; });
  const last = bar.lastElementChild.getBoundingClientRect();
  return {last_width: last.width, strip_width: bar.clientWidth, rows: new Set([...bar.children].map((c) => Math.round(c.getBoundingClientRect().top))).size};
}"""


def test_a_chip_left_alone_on_the_last_row_keeps_its_own_width(browser, server):  # noqa: F811
    ctx, pg = _visitor_page(browser, [], STATUS, signed_in=False, tree=TREE)
    try:
        _strip(pg, server, "uk", PHONE, "all")
        strip = pg.evaluate(LAST_ROW_OF_ONE)
    finally:
        ctx.close()
    assert strip["rows"] == 3, f"each chip should have been pushed onto its own row: {strip}"
    assert strip["last_width"] < strip["strip_width"] / 2, f"a lone chip stretched across the row: {strip}"


def test_desktop_tiles_keep_their_size(browser, server):  # noqa: F811
    strip = _visitor(browser, server, "en", viewport=DESKTOP)
    assert (strip["padding"], strip["number_size"]) == ("14px 18px", "32px"), f"desktop tiles changed: {strip}"
    assert strip["rows"] == 1


CATALOG_STRIPS = """async () => {
  const frames = [...document.querySelectorAll('iframe.sg-phone')];
  await Promise.all(frames.map((f) => f.contentDocument.readyState === 'complete' ? null
    : new Promise((done) => f.addEventListener('load', done, {once: true}))));
  await Promise.all(frames.map((f) => f.contentDocument.fonts.ready));
  return frames.map((f) => f.contentDocument.querySelector('.stats-bar')).filter(Boolean).map((bar) => {
    const cards = [...bar.children], width = bar.ownerDocument.documentElement.clientWidth;
    return {
      chips: cards.length,
      rows: new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top))).size,
      cut_off: cards.filter((c) => c.getBoundingClientRect().right > width + 0.5).length,
    };
  });
}"""


def test_the_catalog_draws_the_strip_at_phone_width_with_few_chips_and_with_many(browser, server):  # noqa: F811
    ctx = browser.new_context(viewport=DESKTOP)
    try:
        pg = ctx.new_page()
        pg.goto(f"{server}/styleguide.html")
        pg.wait_for_selector("iframe.sg-phone", state="attached", timeout=10000)
        strips = pg.evaluate(CATALOG_STRIPS)
    finally:
        ctx.close()
    assert sorted(s["chips"] for s in strips) == [3, 9], (
        f"the catalog shows a visitor's strip and an operator's: {strips}"
    )
    assert all(s["cut_off"] == 0 for s in strips), f"a chip is cut off in the phone frame: {strips}"
    assert [s["rows"] for s in strips if s["chips"] == 3] == [1], f"three chips wrap in the phone frame: {strips}"


PRESSED = (
    "Object.fromEntries([...document.querySelectorAll('#stats-bar .stat-card')]"
    ".map((c) => [c.dataset.filter, c.getAttribute('aria-pressed')]))"
)


def _tab_to(pg, selector, limit=40):
    for _ in range(limit):
        pg.keyboard.press(TAB)
        if pg.evaluate(f"document.activeElement.matches({selector!r})"):
            return
    raise AssertionError(f"Tab never reached {selector}")


@pytest.mark.parametrize("key", ["Enter", " "], ids=["enter", "space"])
def test_a_stat_chip_is_reached_and_pressed_from_the_keyboard(browser, server, key):  # noqa: F811
    ctx, pg = _visitor_page(browser, [], STATUS, signed_in=False, tree=TREE)
    try:
        pg.set_viewport_size(DESKTOP)
        pg.goto(f"{server}{SPA_URL}")
        pg.wait_for_selector(".stat-card[data-filter='in-review']", timeout=10000)
        before = pg.evaluate(PRESSED)
        active_before = pg.evaluate("document.querySelector('.stat-card.active').dataset.filter")
        _tab_to(pg, ".stat-card[data-filter='in-review']")
        pg.keyboard.press(key)
        pg.wait_for_function("() => document.querySelector('.stat-card.active').dataset.filter === 'in-review'")
        after = pg.evaluate(PRESSED)
        focused = pg.evaluate("document.activeElement.dataset.filter")
    finally:
        ctx.close()
    assert before == {f: str(f == active_before).lower() for f in before}, (
        f"aria-pressed is not the active chip: {before}"
    )
    assert active_before != "in-review", "the chip under test was pressed already, so pressing it proves nothing"
    assert after == {"all": "false", "needs-review": "false", "in-review": "true"}, after
    assert focused == "in-review", f"pressing the chip moved focus away from it: {focused}"


TEXT_INSET = """() => [...document.querySelectorAll('#stats-bar .stat-card')].map((c) => {
  const s = getComputedStyle(c);
  const start = c.getBoundingClientRect().left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
  const text = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().left; };
  return {filter: c.dataset.filter, num: text(c.querySelector('.num')) - start, label: text(c.querySelector('.label')) - start};
})"""


@pytest.mark.parametrize("viewport", [DESKTOP, PHONE], ids=["desktop", "phone"])
def test_a_stat_chip_reads_from_its_left_edge(browser, server, viewport):  # noqa: F811
    ctx, pg = _visitor_page(browser, [], STATUS, signed_in=False, tree=TREE)
    try:
        pg.set_viewport_size(viewport)
        pg.goto(f"{server}{SPA_URL}")
        pg.wait_for_selector(".stat-card[data-filter='in-review']", timeout=10000)
        insets = pg.evaluate(TEXT_INSET)
    finally:
        ctx.close()
    off = [i for i in insets if abs(i["num"]) > 0.5 or abs(i["label"]) > 0.5]
    assert not off, f"a chip's number or label does not start at its left edge: {off}"
