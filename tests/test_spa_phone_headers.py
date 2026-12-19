"""Every route's header on a phone, in both interface languages.

A phone has about 800px of height and a header is sticky, so each row it grows
is taken from the page for good. The rows a header may take are declared per
route (tests/test_view_header_contract.py ROUTES) and measured here, with the
longest title the corpus has and in Ukrainian as well as English — the same
button is a quarter wider in one than in the other, and a layout that fits one
language wraps in the other.
"""

import json
from urllib.parse import quote

import pytest

from tests.conftest import E2E_DEVICE
from tests.test_preview_spa import (  # noqa: F401 — re-exported fixtures
    MOCK_TREE,
    SAMPLE_META,
    SPA_URL,
    mock_player_js,
    mock_youtube_js,
    server,
    spa_path,
    wire_spa_mocks,
)
from tests.test_view_header_contract import INDEX_ROUTE, ROUTES, Route, Rows

pytestmark = pytest.mark.e2e

DEVICES = {
    # Under a phone profile (conftest.E2E_DEVICE) the phone is that one, at its own size.
    "phone": {}
    if E2E_DEVICE
    else {
        "viewport": {"width": 390, "height": 844},
        "is_mobile": True,
        "has_touch": True,
        "device_scale_factor": 2,
    },
    "desktop": {"viewport": {"width": 1280, "height": 800}},
}
LOCALES = ["uk-UA", "en-US"]
BACK_NAMES = ("← Home", "← Головна")

# --touch-min, and the room a row of buttons keeps under it (--space-2).
ROW, ROW_GAP = 44, 6
# A tap this far above and below a control's centre must still land on it.
REACH = ROW // 2 - 1

# 1988-12-11, the longest title in talks/.
LONGEST_TITLE = "Adi Shakti Puja: The steadiness of the mind is very important for the marriages"
LONG_TITLE_META = SAMPLE_META.replace("Test Talk: Subtitle Preview", LONGEST_TITLE)
ONE_VIDEO_META = LONG_TITLE_META.split("- slug: Test-Video-2")[0]

TOUCH_EXCEPTIONS = {
    "select.view-header__pick": "a native select: a 30px chip alone in a 44px row, nothing beside it to hit instead",
    ".view-header__mode button": "the two-state toggle keeps its 33px segments beside the 44px actions",
}

# The watch route as the bookmark leaves it, with a video handed over: the
# title is then the video's own, as long as whoever posted it made it.
WATCH, WATCH_VIDEO = "/watch", "/watch/{id}"
HANDED_OVER = {"title": LONGEST_TITLE, "lang": "en", "tlang": "", "rows": [[1000, 3000, "and so"]]}
PAGES = {
    **ROUTES,
    WATCH_VIDEO: Route(
        "#/watch/AbCdEfGhIjK&s=" + quote(json.dumps(HANDED_OVER), safe=""),
        ROUTES[WATCH].view,
        "() => document.getElementById('view-preview').dataset.watch === 'video' && !!window._vimeoPlayer",
        ROUTES[WATCH].phone_rows,
    ),
}

ALL_PAGES = sorted(PAGES)
WITH_BACK = [prefix for prefix in ALL_PAGES if prefix != INDEX_ROUTE]
AUTH = [pytest.param(False, id="signed-out"), pytest.param(True, id="signed-in")]

# What a write-access session hides, without a session: the signed-out twins.
# The preview's editor button is one the page shows by mode, not by attribute.
SIGNED_IN_LOOK = (
    "document.querySelectorAll('[data-gh-hide], #btn-preview-editor').forEach((b) => { b.style.display = 'none'; })"
)

MEASURE = """async ([reach, exceptions]) => {
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const header = document.querySelector('.view.active > .header');
  const shown = (e) => !!e && !!e.offsetParent;
  const box = (e) => e.getBoundingClientRect();
  const width = (e) => (e ? box(e).width : 0);
  const takesAFinger = (e) => {
    const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    return [-reach, reach].every((dy) => { const at = document.elementFromPoint(x, y + dy); return !!at && e.contains(at); });
  };
  const title = header.querySelector('.view-header__title');
  const back = header.querySelector('.nav-back');
  const name = header.querySelector('.view-header__name');
  const pick = header.querySelector('.view-header__pick');
  const picked = header.querySelector('.view-header__picked');
  const mode = header.querySelector(':scope > .view-header__mode');
  const rowTwo = [...header.querySelectorAll(':scope > .view-header__mode, :scope > .header-actions button, :scope > .header-actions a')].filter(shown);
  const padding = getComputedStyle(header);
  return {
    height: header.offsetHeight,
    title_height: title ? title.getBoundingClientRect().height : null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    offset: getComputedStyle(document.documentElement).getPropertyValue('--view-header-h').trim(),
    too_small: [...header.querySelectorAll('a, button, select, [role="button"]')].filter(shown)
      .filter((e) => !exceptions.some((s) => e.matches(s)) && !takesAFinger(e))
      .map((e) => (e.id || e.className || e.tagName) + ' ' + Math.round(width(e)) + 'x' + Math.round(e.getBoundingClientRect().height)),
    back: back && {
      label_width: width(back.querySelector('.nav-back__label')),
      name: back.textContent.replace(/\\s+/g, ' ').trim(),
      width: width(back),
      height: box(back).height,
    },
    title_marks: title ? ['has-pick', 'named-by-pick'].filter((mark) => title.classList.contains(mark)) : [],
    name_width: width(name),
    name_right: shown(name) ? box(name).right : null,
    name_limit: shown(pick) ? box(pick).left : title && box(title).right,
    pick_width: shown(pick) ? width(pick) : 0,
    picked_width: shown(picked) ? width(picked) : 0,
    mode_height: shown(mode) ? box(mode).height : 0,
    mode_off_centre: shown(mode) ? (box(mode).left + box(mode).right - box(header).left - box(header).right) / 2 : null,
    bar_width: header.clientWidth - parseFloat(padding.paddingLeft) - parseFloat(padding.paddingRight),
    title_bottom: title && box(title).bottom,
    row_two_top: rowTwo.length ? Math.min(...rowTwo.map((e) => box(e).top)) : null,
    actions: [...header.querySelectorAll(':scope > .header-actions button')].filter(shown).map((e) => e.id),
  };
}"""


@pytest.fixture(scope="module")
def measured(browser, server, mock_player_js, mock_youtube_js):  # noqa: F811
    """measure(device, locale, prefix, signed_in, first, meta) — each combination is loaded once per worker.

    `first` is JS run on the page before it is measured; `meta` is the fixture talk's meta.yaml."""
    seen = {}

    def measure(device, locale, prefix, signed_in=False, first=None, meta=LONG_TITLE_META):
        key = (device, locale, prefix, signed_in, first, meta)
        if key not in seen:
            ctx = browser.new_context(locale=locale, **DEVICES[device])
            try:
                pg = ctx.new_page()
                wire_spa_mocks(pg, meta, mock_player_js, mock_youtube_js)
                pg.goto(f"{server}{SPA_URL}{PAGES[prefix].hash}")
                pg.wait_for_function(PAGES[prefix].drawn_js, timeout=10000)
                if signed_in:
                    pg.evaluate(SIGNED_IN_LOOK)
                if first:
                    pg.evaluate(first)
                seen[key] = pg.evaluate(MEASURE, [REACH, list(TOUCH_EXCEPTIONS)])
            finally:
                ctx.close()
        return seen[key]

    return measure


@pytest.fixture
def opened(browser, server, mock_player_js, mock_youtube_js):  # noqa: F811
    """opened(device, prefix, locale) — a page of its own on that route, for a test that acts on it."""
    contexts = []

    def open_route(device, prefix, locale="en-US"):
        contexts.append(browser.new_context(locale=locale, **DEVICES[device]))
        pg = contexts[-1].new_page()
        wire_spa_mocks(pg, LONG_TITLE_META, mock_player_js, mock_youtube_js)
        pg.goto(f"{server}{SPA_URL}{PAGES[prefix].hash}")
        pg.wait_for_function(PAGES[prefix].drawn_js, timeout=10000)
        return pg

    yield open_route
    for ctx in contexts:
        ctx.close()


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", ALL_PAGES)
@pytest.mark.mobile
def test_header_keeps_to_its_rows_on_a_phone(measured, prefix, signed_in, locale):
    rows = PAGES[prefix].phone_rows.signed_in if signed_in else PAGES[prefix].phone_rows.signed_out
    header = measured("phone", locale, prefix, signed_in)
    assert header["height"] <= ROW + (rows - 1) * (ROW + ROW_GAP), f"taller than {rows} row(s): {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", ALL_PAGES)
@pytest.mark.mobile
def test_title_stays_on_one_line_on_a_phone(measured, prefix, signed_in, locale):
    header = measured("phone", locale, prefix, signed_in)
    assert header["title_height"] <= ROW, f"title row wraps: {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", ALL_PAGES)
@pytest.mark.mobile
def test_header_controls_take_a_finger(measured, prefix, signed_in, locale):
    header = measured("phone", locale, prefix, signed_in)
    assert not header["too_small"], (
        f"a tap {REACH}px off centre misses {header['too_small']} — "
        "give it --touch-min of reach or name it in TOUCH_EXCEPTIONS with the reason"
    )


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", ALL_PAGES)
@pytest.mark.mobile
def test_header_does_not_push_the_page_sideways_on_a_phone(measured, prefix, signed_in, locale):
    header = measured("phone", locale, prefix, signed_in)
    assert header["overflow"] <= 0, f"the page scrolls sideways: {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", ALL_PAGES)
@pytest.mark.mobile
def test_name_ends_where_its_row_or_its_pick_does_on_a_phone(measured, prefix, signed_in, locale):
    header = measured("phone", locale, prefix, signed_in)
    assert header["name_right"] is None or header["name_right"] <= header["name_limit"] + 0.5, (
        f"the name runs past its slot instead of being cut: {header}"
    )


TWO_ROWS = [
    pytest.param(prefix, signed_in, id=f"{prefix}-{'signed-in' if signed_in else 'signed-out'}")
    for prefix in ALL_PAGES
    for signed_in in (False, True)
    if (PAGES[prefix].phone_rows.signed_in if signed_in else PAGES[prefix].phone_rows.signed_out) > 1
]


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("prefix, signed_in", TWO_ROWS)
@pytest.mark.mobile
def test_actions_start_under_the_title_row_on_a_phone(measured, prefix, signed_in, locale):
    header = measured("phone", locale, prefix, signed_in)
    assert header["row_two_top"] is not None, f"a header declared with two rows shows no action: {header}"
    assert header["row_two_top"] >= header["title_bottom"] - 0.5, f"an action sits in the title row: {header}"


WIDER_THAN_THE_SCREEN = "document.querySelector('.view.active > .header').style.minWidth = '700px'"


def test_the_sideways_measure_sees_a_header_wider_than_the_screen(measured):
    # A phone's window.innerWidth grows with the page it has to fit, so a measure
    # taken against it reads 0 for any overflow. This holds the instrument itself.
    header = measured("phone", "en-US", "/add", first=WIDER_THAN_THE_SCREEN)
    assert header["overflow"] >= 300, f"a 700px header on a 390px phone reads as fitting: {header}"


@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", ALL_PAGES)
@pytest.mark.mobile
def test_sticky_offset_is_the_height_of_the_showing_header(measured, prefix, signed_in):
    header = measured("phone", "en-US", prefix, signed_in)
    assert header["offset"] == f"{header['height']}px", f"--view-header-h is not this header's: {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("prefix", WITH_BACK)
@pytest.mark.mobile
def test_back_link_is_an_arrow_that_keeps_its_name_on_a_phone(measured, prefix, locale):
    back = measured("phone", locale, prefix)["back"]
    assert back["label_width"] <= 1, f"the way home shows more than its arrow: {back}"
    assert back["name"] in BACK_NAMES, f"the way home lost its name: {back}"
    # The reach test above taps above and below a control's centre, and an
    # arrow is a narrow glyph: its box is held to a finger both ways here.
    assert back["width"] >= ROW and back["height"] >= ROW, f"the arrow alone is no target for a finger: {back}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("prefix", WITH_BACK)
def test_back_link_keeps_its_word_on_a_desktop(measured, prefix, locale):
    back = measured("desktop", locale, prefix)["back"]
    assert back["label_width"] > 20 and back["name"] in BACK_NAMES, f"desktop back link changed: {back}"


FOCUS_RING = """() => {
  const link = document.querySelector('.view.active > .header .nav-back');
  link.focus();
  const style = getComputedStyle(link), box = link.getBoundingClientRect();
  const bar = link.closest('.header').getBoundingClientRect();
  const reach = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
  return {
    shown: link.matches(':focus-visible') && style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0,
    ring: {left: box.left - reach, top: box.top - reach, right: box.right + reach, bottom: box.bottom + reach},
    bar: {left: bar.left, top: bar.top, right: bar.right, bottom: bar.bottom},
  };
}"""


@pytest.mark.parametrize("prefix", WITH_BACK)
def test_back_link_focus_ring_is_drawn_inside_the_bar_on_a_phone(opened, prefix):
    pg = opened("phone", prefix)
    # A ring is drawn for keyboard focus only; a key press makes the next focus() one.
    pg.keyboard.press("Tab")
    focus = pg.evaluate(FOCUS_RING)
    ring, bar = focus["ring"], focus["bar"]
    assert focus["shown"], f"the way home shows no focus ring to a keyboard: {focus}"
    assert ring["left"] >= bar["left"] and ring["top"] >= bar["top"], (
        f"the ring is cut off by the screen or the app bar: {focus}"
    )
    assert ring["right"] <= bar["right"] and ring["bottom"] <= bar["bottom"], f"the ring leaves the bar: {focus}"


REVIEW = "/review/"
NOTHING_TO_PICK = "setHeaderPick(document.getElementById('review-mode-select'), false)"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.mobile
def test_review_title_gives_its_place_to_the_pick_that_repeats_it_on_a_phone(measured, signed_in, locale):
    header = measured("phone", locale, REVIEW, signed_in)
    assert header["pick_width"] > 0, f"the fixture talk should offer subtitles to review: {header}"
    assert header["name_width"] == 0, f"the talk is named twice, by the title and by the pick: {header}"
    assert header["pick_width"] > header["bar_width"] * 0.8, f"the pick does not take the row the title left: {header}"


NO_ACTION_TO_SHOW = "document.getElementById('btn-sync-player').style.display = 'none'"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.mobile
def test_a_header_with_every_action_hidden_ends_at_its_title_row_on_a_phone(measured, locale):
    header = measured("phone", locale, REVIEW, signed_in=True, first=NO_ACTION_TO_SHOW)
    assert header["row_two_top"] is None, f"an action still shows: {header}"
    assert header["height"] == ROW, f"an empty action row still takes room under the title: {header}"


VIDEO_MENU = """() => {
  SPA.toggleVideoPicker();
  const menu = document.getElementById('video-picker-dropdown').getBoundingClientRect();
  const button = document.getElementById('btn-sync-player').getBoundingClientRect();
  return {open: menu.height > 0, gap: menu.top - button.bottom};
}"""


def test_the_video_menu_hangs_as_close_to_its_button_on_a_phone(opened):
    desktop = opened("desktop", REVIEW).evaluate(VIDEO_MENU)
    phone = opened("phone", REVIEW).evaluate(VIDEO_MENU)
    assert desktop["open"] and phone["open"], f"the fixture talk has two videos to pick from: {desktop} {phone}"
    assert abs(phone["gap"] - desktop["gap"]) <= 1, (
        f"the menu hangs at a different distance from its button on a phone: {phone} vs desktop {desktop}"
    )


LONG_VIDEO_TITLES = (
    "reviewState.talk.videos.forEach((v) => {"
    " v.title = 'Evening Program, the second camera, restored from the tape of the whole evening'; })"
)
MENU_EDGES = """() => {
  SPA.toggleVideoPicker();
  const menu = document.getElementById('video-picker-dropdown').getBoundingClientRect();
  const button = document.getElementById('btn-sync-player').getBoundingClientRect();
  return {open: menu.height > 0, left: menu.left, right: menu.right, screen: document.documentElement.clientWidth,
          button_left: button.left, button_right: button.right};
}"""


@pytest.mark.parametrize("titles", [None, LONG_VIDEO_TITLES], ids=["short-titles", "long-titles"])
@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.mobile
def test_the_video_menu_opens_inside_the_screen_on_a_phone(opened, locale, titles):
    pg = opened("phone", REVIEW, locale)
    if titles:
        pg.evaluate(titles)
    menu = pg.evaluate(MENU_EDGES)
    assert menu["open"], f"the fixture talk has two videos to pick from: {menu}"
    assert menu["left"] >= 0 and menu["right"] <= menu["screen"], f"the menu runs off the screen: {menu}"
    assert abs(menu["left"] - menu["button_left"]) <= 1, f"the menu does not hang from its button's edge: {menu}"


@pytest.mark.parametrize("locale", LOCALES)
def test_the_video_menu_hangs_from_its_buttons_right_edge_on_a_desktop(opened, locale):
    menu = opened("desktop", REVIEW, locale).evaluate(MENU_EDGES)
    assert menu["open"], f"the fixture talk has two videos to pick from: {menu}"
    assert abs(menu["right"] - menu["button_right"]) <= 1, f"the menu left its button's right edge: {menu}"


SUBTITLES_OF_A_VIDEO = "SPA.switchReviewMode('srt', 'Test-Video')"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.mobile
def test_review_title_stays_beside_a_pick_that_names_a_video_on_a_phone(measured, signed_in, locale):
    rows = ROUTES[REVIEW].phone_rows.signed_in if signed_in else ROUTES[REVIEW].phone_rows.signed_out
    header = measured("phone", locale, REVIEW, signed_in, first=SUBTITLES_OF_A_VIDEO)
    assert header["name_width"] > 0, f"the pick names a video and the talk is named nowhere: {header}"
    assert header["name_right"] <= header["name_limit"] + 0.5, f"the title runs under the pick: {header}"
    assert 0.3 * header["bar_width"] <= header["pick_width"] <= 0.4 * header["bar_width"] + 1, (
        f"beside the title the pick keeps its own width, up to two fifths of the row: {header}"
    )
    assert header["title_height"] <= ROW, f"title row wraps: {header}"
    assert header["height"] <= ROW + (rows - 1) * (ROW + ROW_GAP), f"taller than {rows} row(s): {header}"
    assert header["overflow"] <= 0, f"the page scrolls sideways: {header}"


@pytest.mark.mobile
def test_an_unknown_talk_does_not_keep_the_last_review_pick(opened):
    unknown = "2099-01-01_No-Such-Talk"
    pg = opened("phone", REVIEW)
    known = pg.evaluate(MEASURE, [REACH, list(TOUCH_EXCEPTIONS)])
    pg.evaluate("(id) => { location.hash = '#/review/' + id; }", unknown)
    pg.wait_for_function(f"() => document.getElementById('r-title').textContent === '{unknown}'", timeout=10000)
    header = pg.evaluate(MEASURE, [REACH, list(TOUCH_EXCEPTIONS)])
    assert known["pick_width"] > 0, f"the fixture talk should open with a pick: {known}"
    assert header["pick_width"] == 0, f"the pick of the talk before is still offered: {header}"
    assert header["name_width"] > 0, f"a review header that names nothing: {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.mobile
def test_review_title_comes_back_where_there_is_nothing_to_pick_on_a_phone(measured, locale):
    header = measured("phone", locale, REVIEW, first=NOTHING_TO_PICK)
    assert header["pick_width"] == 0 and header["name_width"] > 0, f"a review header that names no talk: {header}"
    assert header["title_height"] <= ROW, f"title row wraps: {header}"
    assert header["name_right"] <= header["name_limit"] + 0.5, f"the longest title is not cut to its row: {header}"


@pytest.mark.parametrize("locale", LOCALES)
def test_review_title_stands_beside_its_pick_on_a_desktop(measured, locale):
    header = measured("desktop", locale, REVIEW)
    assert header["name_width"] > 0 and header["pick_width"] > 0, f"desktop review header changed: {header}"


PREVIEW = "/preview/"
LONG_VIDEO_NAME = (
    "document.getElementById('preview-video-select').options[0].textContent = "
    "'Evening Program, the second camera, restored from the tape'"
)


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.mobile
def test_preview_title_stays_beside_the_pick_that_names_a_video_on_a_phone(measured, signed_in, locale):
    header = measured("phone", locale, PREVIEW, signed_in)
    assert header["pick_width"] > 0, f"the fixture talk should offer two videos to pick from: {header}"
    assert header["name_width"] > 0, f"the pick names a video and the talk is named nowhere: {header}"
    assert header["picked_width"] == 0, f"the video is named twice, by the title and by the pick: {header}"
    unsqueezed = measured("desktop", locale, PREVIEW, signed_in)["pick_width"]
    assert 0 < unsqueezed <= 0.4 * header["bar_width"], (
        f"the fixture's video names should fit the pick's share: {header}"
    )
    assert abs(header["pick_width"] - unsqueezed) <= 0.5, (
        f"the longest title squeezed the pick from the {unsqueezed}px its video names take: {header}"
    )


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.mobile
def test_preview_pick_takes_two_fifths_of_the_row_at_most_on_a_phone(measured, locale):
    header = measured("phone", locale, PREVIEW, first=LONG_VIDEO_NAME)
    assert abs(header["pick_width"] - 0.4 * header["bar_width"]) <= 1, (
        f"a long video name is cut at two fifths of the row, no sooner and no later: {header}"
    )
    assert header["name_right"] <= header["name_limit"] + 0.5, f"the title runs under the pick: {header}"
    assert header["title_height"] <= ROW, f"title row wraps: {header}"
    assert header["overflow"] <= 0, f"the page scrolls sideways: {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("device", [pytest.param("phone", marks=pytest.mark.mobile), "desktop"])
def test_preview_of_a_talk_with_one_video_offers_no_pick_and_names_the_video(measured, device, locale):
    header = measured(device, locale, PREVIEW, meta=ONE_VIDEO_META)
    assert header["pick_width"] == 0, f"a pick with nothing to pick from: {header}"
    assert header["title_marks"] == [], f"the title is marked for a pick that does not show: {header}"
    assert header["picked_width"] > 0, f"a talk with one video shows its name nowhere: {header}"
    if device == "phone":
        assert header["title_height"] <= ROW, f"title row wraps: {header}"


PICK_LEFT_SHOWING = "setHeaderPick(document.getElementById('preview-video-select'), true)"


@pytest.mark.mobile
def test_preview_of_a_talk_with_one_video_puts_away_the_pick_left_showing(
    browser,
    server,  # noqa: F811
    mock_player_js,  # noqa: F811
    mock_youtube_js,  # noqa: F811
):
    # The pick is one element for every talk, so a talk with two videos leaves
    # it showing for the next. The talk list is held back until the page is in
    # that state: the preview draws only once it has the list.
    held, listing = [], {"released": False}

    def talk_list(route):
        if listing["released"]:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE))
        else:
            held.append(route)

    ctx = browser.new_context(locale="en-US", **DEVICES["phone"])
    try:
        pg = ctx.new_page()
        wire_spa_mocks(pg, ONE_VIDEO_META, mock_player_js, mock_youtube_js)
        pg.route("**/api.github.com/**", talk_list)
        pg.goto(f"{server}{SPA_URL}{PAGES[PREVIEW].hash}")
        pg.wait_for_function(
            "() => typeof setHeaderPick === 'function' && !!document.getElementById('preview-video-select')"
        )
        pg.evaluate(PICK_LEFT_SHOWING)
        left_showing = pg.evaluate("getComputedStyle(document.getElementById('preview-video-select')).display")
        listing["released"] = True
        for route in held:
            route.fulfill(status=200, content_type="application/json", body=json.dumps(MOCK_TREE))
        pg.wait_for_function(PAGES[PREVIEW].drawn_js, timeout=10000)
        header = pg.evaluate(MEASURE, [REACH, list(TOUCH_EXCEPTIONS)])
    finally:
        ctx.close()
    assert left_showing != "none", "the pick was not showing before the talk drew, so nothing was put to the test"
    assert header["pick_width"] == 0, f"the pick of the talk before is still offered: {header}"
    assert header["title_marks"] == [], f"the title is still marked for it: {header}"
    assert header["picked_width"] > 0, f"a talk with one video shows its name nowhere: {header}"


@pytest.mark.parametrize("locale", LOCALES)
def test_preview_title_says_the_video_beside_its_pick_on_a_desktop(measured, locale):
    header = measured("desktop", locale, PREVIEW)
    assert header["pick_width"] > 0 and header["picked_width"] > 0, f"desktop preview header changed: {header}"


@pytest.mark.parametrize("locale", LOCALES)
def test_preview_mode_switch_is_no_taller_on_a_phone_than_on_a_desktop(measured, locale):
    phone, desktop = measured("phone", locale, PREVIEW), measured("desktop", locale, PREVIEW)
    assert desktop["mode_height"] > 0, f"the preview header shows no mode switch: {desktop}"
    assert phone["mode_height"] == desktop["mode_height"], (
        f"the switch keeps its size beside the 44px actions (TOUCH_EXCEPTIONS): {phone} vs desktop {desktop}"
    )


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
def test_preview_mode_switch_stands_in_the_middle_of_the_bar_on_a_desktop(measured, signed_in, locale):
    # The title on its left and the buttons on its right are never one width,
    # and the buttons come and go with the session.
    header = measured("desktop", locale, PREVIEW, signed_in)
    assert header["mode_off_centre"] is not None, f"the preview header shows no mode switch: {header}"
    assert abs(header["mode_off_centre"]) <= 1, f"the switch moved with what stands beside it: {header}"


MARKERS = "SPA.setPreviewMode('marker')"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.mobile
def test_preview_actions_of_the_marker_mode_wrap_inside_the_screen_on_a_phone(measured, locale):
    # Signed out, the mode brings its own pair of buttons, and they are not the edit mode's.
    header = measured("phone", locale, PREVIEW, first=MARKERS)
    rows = PAGES[PREVIEW].phone_rows.signed_out
    assert header["height"] <= ROW + (rows - 1) * (ROW + ROW_GAP), f"taller than {rows} row(s): {header}"
    assert header["overflow"] <= 0, f"the page scrolls sideways: {header}"
    assert not header["too_small"], f"a tap {REACH}px off centre misses {header['too_small']}"
    assert header["title_height"] <= ROW, f"title row wraps: {header}"


# An edit waiting to be sent brings "Clear all (1)" into the actions, and the
# header may then take a row more than ROUTES allows a talk with nothing pending.
ONE_EDIT_PENDING = "previewState.edits[previewState.srtLang || 'uk'] = {0: 'An edit not sent yet'}; updateClearBtn()"
ROWS_WITH_CLEAR_ALL = Rows(signed_out=4, signed_in=3)


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.mobile
def test_preview_header_with_work_to_clear_takes_one_row_more_at_most_on_a_phone(measured, signed_in, locale):
    header = measured("phone", locale, PREVIEW, signed_in, first=ONE_EDIT_PENDING)
    rows = ROWS_WITH_CLEAR_ALL.signed_in if signed_in else ROWS_WITH_CLEAR_ALL.signed_out
    assert "btn-clear-all" in header["actions"], f"the pending edit should bring Clear all: {header}"
    assert header["height"] <= ROW + (rows - 1) * (ROW + ROW_GAP), f"taller than {rows} row(s): {header}"
    assert header["overflow"] <= 0, f"the page scrolls sideways: {header}"
    assert not header["too_small"], f"a tap {REACH}px off centre misses {header['too_small']}"
    assert header["title_height"] <= ROW, f"title row wraps: {header}"


@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("signed_in", AUTH)
@pytest.mark.parametrize("prefix", [WATCH, WATCH_VIDEO])
@pytest.mark.mobile
def test_watch_header_is_the_title_row_alone_on_a_phone(measured, prefix, signed_in, locale):
    header = measured("phone", locale, prefix, signed_in)
    assert header["row_two_top"] is None, f"a talk's switch or action shows on the watch page: {header}"
    assert header["pick_width"] == 0, f"a talk's video pick shows on the watch page: {header}"
    assert header["height"] == ROW, f"not one row: {header}"
    assert header["name_width"] > 0, f"a watch header that names nothing: {header}"


@pytest.mark.mobile
def test_watch_header_drops_the_controls_of_the_talk_left_behind(opened):
    pg = opened("phone", PREVIEW)
    talk = pg.evaluate(MEASURE, [REACH, list(TOUCH_EXCEPTIONS)])
    pg.evaluate("location.hash = '#/watch'")
    pg.wait_for_function(PAGES[WATCH].drawn_js, timeout=10000)
    header = pg.evaluate(MEASURE, [REACH, list(TOUCH_EXCEPTIONS)])
    assert talk["pick_width"] > 0 and talk["row_two_top"] is not None, f"the talk should open with its controls: {talk}"
    assert talk["title_marks"] == ["has-pick"], f"the talk's title should be marked for its pick: {talk}"
    assert header["pick_width"] == 0 and header["row_two_top"] is None, f"the talk's controls stayed: {header}"
    assert header["title_marks"] == [], f"the title is still marked for a pick the page does not show: {header}"
    assert header["height"] == ROW, f"not one row: {header}"
    assert header["offset"] == f"{ROW}px", f"--view-header-h kept the talk's header: {header}"


SHOWING = """async () => {
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const view = document.querySelector('.view.active');
  return {
    view: view.id,
    header: view.querySelector(':scope > .header').offsetHeight + 'px',
    offset: getComputedStyle(document.documentElement).getPropertyValue('--view-header-h').trim(),
  };
}"""


@pytest.mark.mobile
def test_sticky_offset_follows_navigation_inside_the_page(opened):
    pg = opened("phone", INDEX_ROUTE)
    seen = []
    for prefix in ("/review/", "/preview/", "/watch", "/add", INDEX_ROUTE):
        route = PAGES[prefix]
        pg.evaluate("(hash) => { location.hash = hash || '#/'; }", route.hash)
        pg.wait_for_function(f"() => document.querySelector('.view.active').id === '{route.view}'", timeout=10000)
        pg.wait_for_function(route.drawn_js, timeout=10000)
        seen.append(pg.evaluate(SHOWING))
    assert [s["view"] for s in seen] == ["view-review", "view-preview", "view-preview", "view-add", "view-index"]
    stale = [s for s in seen if s["offset"] != s["header"]]
    assert not stale, f"--view-header-h kept another view's header after a route change: {stale}"


PHONE_FRAMES = """async () => {
  const frames = [...document.querySelectorAll('iframe.sg-phone')];
  await Promise.all(frames.map((f) => f.contentDocument.readyState === 'complete' ? null
    : new Promise((done) => f.addEventListener('load', done, {once: true}))));
  await Promise.all(frames.map((f) => f.contentDocument.fonts.ready));
  return frames.map((f) => {
    const doc = f.contentDocument, header = doc.querySelector('.view-header');
    const label = doc.querySelector('.nav-back__label');
    return {
      width: doc.documentElement.clientWidth,
      is_header: !!header,
      rows: header && header.querySelectorAll(':scope > .view-header__mode, :scope > .header-actions').length ? 2 : 1,
      height: header && header.offsetHeight,
      label_width: label ? label.getBoundingClientRect().width : 0,
      theme: doc.documentElement.getAttribute('data-theme'),
    };
  });
}"""


def _catalog(browser, server):  # noqa: F811
    ctx = browser.new_context(**DEVICES["desktop"])
    pg = ctx.new_page()
    pg.goto(f"{server}/styleguide.html")
    pg.wait_for_selector("iframe.sg-phone", state="attached", timeout=10000)
    return ctx, pg


def test_the_catalog_draws_each_view_header_again_at_phone_width(browser, server):  # noqa: F811
    ctx, pg = _catalog(browser, server)
    try:
        examples = pg.locator(".view-header[data-sg-phone]").count()
        headers = [f for f in pg.evaluate(PHONE_FRAMES) if f["is_header"]]
    finally:
        ctx.close()
    assert examples and len(headers) == examples, f"{examples} examples, {len(headers)} phone frames"
    for frame in headers:
        assert frame["width"] == DEVICES["phone"]["viewport"]["width"], f"not a phone frame: {frame}"
        assert frame["height"] <= ROW + (frame["rows"] - 1) * (ROW + ROW_GAP), f"not the phone layout: {frame}"
        assert frame["label_width"] <= 1, f"the back word shows in the phone frame: {frame}"


def test_the_catalog_phone_frames_follow_the_theme_switch(browser, server):  # noqa: F811
    ctx, pg = _catalog(browser, server)
    try:
        pg.evaluate("setTheme('dark')")
        themes = {f["theme"] for f in pg.evaluate(PHONE_FRAMES)}
    finally:
        ctx.close()
    assert themes == {"dark"}, f"a frame kept another theme: {themes}"
