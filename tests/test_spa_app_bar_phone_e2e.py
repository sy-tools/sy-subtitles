"""E2E: the app bar (#freshness-bar) stays one row on the narrowest phones.

A squeezed control does not leave the row: its own text wraps, and the bar
grows a row that pushes every sticky header down. So the bar is held to the
index's height at the same width, every control to one line, none overlapping.
"""

import pytest

from tests.test_preview_spa import (  # noqa: F401 — re-exported fixtures
    SAMPLE_META,
    SPA_URL,
    mock_player_js,
    mock_youtube_js,
    server,
    spa_path,
    wire_spa_mocks,
)

pytestmark = [pytest.mark.e2e, pytest.mark.mobile]

TALK = "2001-01-01_Test-Talk"
META = SAMPLE_META + "amruta_url: 'https://www.amruta.org/2001/01/01/test-talk/'\n"
WIDTHS = [320, 360, 390]
LOCALES = ["uk-UA", "en-US"]
SCREENS = {
    "index": ("", "() => document.querySelectorAll('#index-content .talk-item').length > 0"),
    "preview": (f"#/preview/{TALK}/Test-Video", "() => !!document.getElementById('mock-player')"),
    "review": (f"#/review/{TALK}", "() => document.querySelectorAll('#review-grid .cell.uk').length > 0"),
}
# The avatar is an inline pixel so nothing is fetched.
SIGNED_IN = (
    "localStorage.setItem('sy_gh_token', 'gho_e2e');"
    "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'reviewer', id: 1,"
    " avatar_url: 'data:image/gif;base64,R0lGODlhAQABAAAAACw='}));"
)
EDITS_SYNCING = "document.getElementById('sync-chip').style.display = ''"
IN_EXPERT_MODE = "SPA.toggleExpert()"
EXPERT_MODE = {"uk-UA": "Експертний режим", "en-US": "Expert mode"}
OVER_THE_RATE_LIMIT = (
    "Object.assign(manifest, {_stale: true, _staleReason: 'rate_limit', _rlReset: Date.now() / 1000 + 2500});"
    "updateStaleIndicator()"
)
DISMISSED = "SPA.dismissStale()"
OFFLINE = "Object.defineProperty(navigator, 'onLine', {value: false, configurable: true}); updateStaleIndicator()"
ONLINE = "delete navigator.onLine; updateStaleIndicator()"

# --space-1: room a phone's own fonts may take before neighbours touch. The
# switcher's two halves are one segmented control and do touch.
CLEARANCE = 4
SEGMENT = "talk-nav__item"

MEASURE = """async () => {
  // The page learns of the bar's new height in the frame after the change (ResizeObserver).
  await new Promise((drawn) => requestAnimationFrame(() => setTimeout(drawn)));
  const bar = document.getElementById('freshness-bar');
  const box = bar.getBoundingClientRect();
  const padding = getComputedStyle(bar);
  const controls = [...bar.querySelectorAll('button, a, img')]
    .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
    .filter((e) => !e.closest('.branch-dropdown, .prefs-menu, [hidden]'))
    .map((e) => {
      const r = e.getBoundingClientRect();
      const line = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.4;
      return {id: e.id || e.className, left: r.left, right: r.right, height: r.height,
              lines: Math.round((e.clientHeight - parseFloat(getComputedStyle(e).paddingTop)
                                 - parseFloat(getComputedStyle(e).paddingBottom)) / line) || 1};
    })
    .filter((c) => c.right - c.left > 0)
    .sort((a, b) => a.left - b.left);
  const notice = document.getElementById('stale-indicator').getBoundingClientRect();
  const look = (e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).color];
  return {height: box.height, inner_right: box.right - parseFloat(padding.paddingRight),
          inner_left: box.left + parseFloat(padding.paddingLeft), controls, notice: notice.toJSON(),
          sticky: getComputedStyle(document.documentElement).getPropertyValue('--freshness-h'),
          gear: look(document.getElementById('prefs-btn')),
          chosen: look(document.querySelector('.prefs-seg [aria-pressed="true"]'))};
}"""


@pytest.fixture(scope="module")
def bar(browser, server, mock_player_js, mock_youtube_js):  # noqa: F811
    def measure(width, locale, screen, signed_in, *changes):
        ctx = browser.new_context(
            locale=locale,
            viewport={"width": width, "height": 740},
            is_mobile=True,
            has_touch=True,
            device_scale_factor=2,
        )
        try:
            pg = ctx.new_page()
            if signed_in:
                pg.add_init_script(SIGNED_IN)
            wire_spa_mocks(pg, META, mock_player_js, mock_youtube_js)
            hash_, drawn = SCREENS[screen]
            pg.goto(f"{server}{SPA_URL}{hash_}")
            pg.wait_for_function(drawn, timeout=10000)
            if signed_in:
                pg.evaluate(EDITS_SYNCING)
            pg.evaluate("document.fonts.ready")
            measured = [pg.evaluate(MEASURE)]
            for change in changes:
                pg.evaluate(f"() => {{ {change}; }}")
                measured.append({**pg.evaluate(MEASURE), "spoken": pg.locator("#freshness-bar").aria_snapshot()})
            return measured if changes else measured[0]
        finally:
            ctx.close()

    return measure


@pytest.mark.parametrize("signed_in", [False, True], ids=["signed-out", "signed-in"])
@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("width", WIDTHS)
@pytest.mark.parametrize("screen", ["preview", "review"])
def test_the_app_bar_stays_one_row_on_a_talk_screen_of_a_narrow_phone(bar, screen, width, locale, signed_in):
    index = bar(width, locale, "index", signed_in)
    talk = bar(width, locale, screen, signed_in)
    assert talk["height"] == index["height"], f"the bar grew a row on the {screen} screen: {talk} vs index {index}"
    wrapped = [c["id"] for c in talk["controls"] if c["lines"] > 1]
    assert not wrapped, f"a control's own text wraps: {wrapped} in {talk}"
    for left, right in zip(talk["controls"], talk["controls"][1:], strict=False):
        if left["id"] == right["id"] == SEGMENT:
            continue
        assert right["left"] - left["right"] >= CLEARANCE - 0.5, f"{left['id']} crowds {right['id']}: {talk}"
    assert talk["controls"][-1]["right"] <= talk["inner_right"] + 0.5, f"the bar's last control is cut off: {talk}"
    assert abs(talk["controls"][0]["left"] - talk["inner_left"]) <= 0.5, (
        f"the bar's first control does not start at its edge: {talk}"
    )


@pytest.mark.parametrize("signed_in", [False, True], ids=["signed-out", "signed-in"])
@pytest.mark.parametrize("locale", LOCALES)
def test_the_app_bar_on_a_narrow_phone_keeps_every_control_of_a_talk_screen(bar, locale, signed_in):
    ids = {c["id"] for c in bar(320, locale, "review", signed_in)["controls"]}
    kept = {"branch-btn", "talk-nav-amruta", "prefs-btn", "refresh-btn"}
    kept |= {"gh-avatar", "sync-chip-btn"} if signed_in else {"gh-login-btn"}
    assert kept <= ids, f"the narrow bar dropped {sorted(kept - ids)}: {sorted(ids)}"


@pytest.mark.parametrize("signed_in", [False, True], ids=["signed-out", "signed-in"])
@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("width", WIDTHS)
@pytest.mark.parametrize("screen", ["index", "preview"])
def test_expert_mode_marks_the_gear_and_takes_no_room_on_a_narrow_phone(bar, screen, width, locale, signed_in):
    plain, expert = bar(width, locale, screen, signed_in, IN_EXPERT_MODE)
    assert expert["controls"] == plain["controls"]
    assert expert["gear"] == expert["chosen"] != plain["gear"]
    assert EXPERT_MODE[locale] in expert["spoken"], f"a screen reader is not told of the mode: {expert['spoken']}"


@pytest.mark.parametrize("signed_in", [False, True], ids=["signed-out", "signed-in"])
@pytest.mark.parametrize("locale", LOCALES)
@pytest.mark.parametrize("width", WIDTHS)
@pytest.mark.parametrize("screen", ["index", "preview"])
def test_the_notice_of_a_cached_list_takes_a_row_of_its_own_on_a_narrow_phone(bar, screen, width, locale, signed_in):
    plain, limited, dismissed, offline, online = bar(
        width, locale, screen, signed_in, OVER_THE_RATE_LIMIT, DISMISSED, OFFLINE, ONLINE
    )
    for stale in limited, offline:
        assert [c for c in stale["controls"] if c["id"] != "stale-x"] == plain["controls"]
        notice = stale["notice"]
        assert notice["height"] < 24, f"the notice breaks its text: {notice}"
        assert notice["left"] >= stale["inner_left"] and notice["right"] <= stale["inner_right"], f"cut off: {notice}"
        assert plain["height"] <= notice["top"] + 4 and notice["bottom"] <= stale["height"], f"over the bar: {notice}"
        assert stale["height"] - plain["height"] <= 24
        assert stale["sticky"] == f"{round(stale['height'])}px"
    for gone in dismissed, online:
        assert (gone["height"], gone["sticky"]) == (plain["height"], plain["sticky"])
