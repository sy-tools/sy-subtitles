"""Shared test fixtures."""

import json
import os
import sys
from pathlib import Path

import pytest

from tests.e2e_offline import GUARD, OfflineBrowser
from tools.config import OptimizeConfig
from tools.srt_utils import parse_srt

# Seconds a browser test may run (tests/test_e2e_deadline.py says why); a test
# that needs longer carries its own @pytest.mark.timeout. The deadline ends it by
# the "thread" method (pyproject.toml): it dumps the stacks and ends the process
# — under xdist just the worker, so the test fails and the rest of the shard runs on.
E2E_TEST_TIMEOUT_S = 120

# The phone the browser tests run as, if any: ci.yml's mobile lane runs the
# `mobile` tests once per profile. Each is a Playwright device descriptor (a
# phone's viewport, scale, touch and user agent) in the engine that phone runs:
# every iPhone browser is WebKit, Android's Chrome, Samsung and Edge are Blink.
# Firefox has no mobile emulation in Playwright, so it has no profile.
DEVICES = {"iphone": ("iPhone 13", "webkit"), "pixel": ("Pixel 7", "chromium")}
E2E_DEVICE = os.environ.get("SY_E2E_DEVICE", "")
if E2E_DEVICE and E2E_DEVICE not in DEVICES:
    raise pytest.UsageError(f"SY_E2E_DEVICE={E2E_DEVICE!r}: expected one of {sorted(DEVICES)}")
_PHONE_ENGINE = DEVICES[E2E_DEVICE][1] if E2E_DEVICE else None

# The engine the browser tests run in: ci.yml runs the e2e lane once per engine.
E2E_BROWSER = os.environ.get("SY_E2E_BROWSER") or _PHONE_ENGINE or "chromium"
if _PHONE_ENGINE not in (None, E2E_BROWSER):
    raise pytest.UsageError(f"SY_E2E_DEVICE={E2E_DEVICE} runs in {_PHONE_ENGINE}, not {E2E_BROWSER}")
# The lane's name, as the mobile defects below are filed under.
E2E_PROFILE = f"{E2E_BROWSER}-mobile" if E2E_DEVICE else E2E_BROWSER

# A phone for a `mobile` test that makes its own context where no profile is
# set (the desktop lanes run every `mobile` test too): the iPhone's shape.
PHONE = {
    "viewport": {"width": 390, "height": 664},
    "screen": {"width": 390, "height": 844},
    "device_scale_factor": 3,
    "has_touch": True,
    # Firefox ignores is_mobile, and then never returns from a set_viewport_size.
    **({} if E2E_BROWSER == "firefox" else {"is_mobile": True}),
}

# WebKit on macOS follows Safari's default: Tab skips buttons and links, and
# Option+Tab reaches every focusable element. Its Linux build tabs to everything.
TAB = "Alt+Tab" if E2E_BROWSER == "webkit" and sys.platform == "darwin" else "Tab"

# Playwright's WebKit refuses a route fulfilled with a 3xx status ("Cannot
# fulfill with redirect status"), a 304 included.
ROUTE_FULFILS_REDIRECTS = E2E_BROWSER != "webkit"

# Playwright's Linux WebKit dispatches a mouse move with screenX/screenY left at
# 0, and the fullscreen shield tells a real move by its screen coordinates, so
# every move there would read as none. A real pointer always has them; here
# they are taken from the client ones, as for a window at the screen's origin.
SCREEN_COORDS_FROM_CLIENT = """
for (const [screen, client] of [['screenX', 'clientX'], ['screenY', 'clientY']]) {
  const own = Object.getOwnPropertyDescriptor(MouseEvent.prototype, screen).get;
  Object.defineProperty(MouseEvent.prototype, screen, {
    configurable: true,
    get() { return own.call(this) || this[client]; },
  });
}
"""
INIT_SCRIPTS = (SCREEN_COORDS_FROM_CLIENT,) if E2E_BROWSER == "webkit" and sys.platform.startswith("linux") else ()

# Real app defects WebKit shows and the other engines do not. Each is expected
# to fail in WebKit, strictly: the fix turns the lane red until its entries go.
# Parametrized cases are listed one by one, as WebKit fails them.
_FONT_LANDS_UNSEEN = (
    "WebKit: no FontFaceSet loadingdone and fonts.check() true before the face loads,"
    " so nothing is laid out again once the subtitle face lands"
)
_SPACE_KERNING = (
    "WebKit: subtitle lines run wider than the burn lays them out"
    " (part of PT Serif's space kerning dropped), so cues wrap differently"
)
_FRAME_BLUR = "WebKit: blur() on the player's frame leaves focus inside it, so the keys are never taken back"
_BURN_BELOW = "tests/test_burn_below_fidelity.py::test_the_burned_band_draws_the_lines_the_screen_shows"
_BURN_FRAME = "tests/test_burn_preview_fidelity.py::test_the_burned_frame_draws_the_lines_the_preview_shows"
_FS_BREAKS = "tests/test_spa_fs_subtitle_box.py::test_fullscreen_breaks_lines_where_the_burn_does"
_BAND_COUNTS = "tests/test_spa_fs_below.py::test_the_band_counts_the_lines_every_cue_laid_out_would"
WEBKIT_APP_DEFECTS = {
    "tests/test_preview_spa.py::TestPreviewView::test_overlay_fullscreen_repins_when_the_subtitle_face_lands": (
        _FONT_LANDS_UNSEEN
    ),
    "tests/test_spa_fs_below.py::test_the_band_recounts_once_its_own_font_has_landed": _FONT_LANDS_UNSEEN,
    **{f"{_BAND_COUNTS}[{size}]": _FONT_LANDS_UNSEEN for size in ("1280-800", "1600-900", "844-390")},
    **{f"{_BURN_FRAME}[{case}]": _SPACE_KERNING for case in ("None-854-480", "1.5-640-480")},
    **{
        f"{_BURN_BELOW}[{case}]": _SPACE_KERNING
        for case in ("1-1280-720", "1-1024-768", "1.7-1280-720", "1.7-1024-768")
    },
    **{
        f"{_BURN_FRAME}[{case}]": _SPACE_KERNING
        for case in ("None-1920-1080", "0.6-1920-1080", "1.5-854-480", "1.5-1920-1080")
    },
    **{
        f"{_FS_BREAKS}[{scale}-{frame}]": _SPACE_KERNING
        for scale in ("None", "0.6", "1.5")
        for frame in ("1440-1080-4 / 3-1.3333333333333333", "1920-1080-16 / 9-1.7777777777777777")
    },
    "tests/test_preview_spa.py::TestFullscreenCursorIdle::"
    "test_entering_fullscreen_takes_the_keys_back_from_inside_the_player": _FRAME_BLUR,
}
# The cases a defect fails on one platform's WebKit only. The fallback face on
# macOS (Georgia) is near enough to the subtitle face that the stale counts
# still agree there; the line widths round differently on each platform.
WEBKIT_DEFECT_PLATFORM = {
    **{f"{_BAND_COUNTS}[{size}]": "linux" for size in ("1280-800", "1600-900", "844-390")},
    **{f"{_BURN_FRAME}[{case}]": "darwin" for case in ("None-854-480", "1.5-640-480")},
}


def _webkit_app_defect(nodeid):
    if nodeid not in WEBKIT_APP_DEFECTS or not sys.platform.startswith(WEBKIT_DEFECT_PLATFORM.get(nodeid, "")):
        return None
    return WEBKIT_APP_DEFECTS[nodeid]


# Real app defects a phone profile shows. Each is expected to fail under that
# profile, strictly, as the WebKit ones are; webkit-mobile is WebKit, so
# WEBKIT_APP_DEFECTS stand there as well.
_MENU_OFF_SCREEN = (
    "chromium-mobile: at 412px the preview's download and share menus hang left from icons"
    " that no longer end their row, so they open past the screen's left edge"
)
_HEADER_MENU = "tests/test_spa_mobile_e2e.py::test_a_header_menu_opens_inside_the_screen"
MOBILE_APP_DEFECTS = {
    "webkit-mobile": {},
    "chromium-mobile": {
        f"{_HEADER_MENU}[export]": _MENU_OFF_SCREEN,
        f"{_HEADER_MENU}[share]": _MENU_OFF_SCREEN,
        "tests/test_spa_share_link.py::test_copying_the_link_with_subtitles_below_from_the_moment_shown[youtube]": (
            _MENU_OFF_SCREEN
        ),
    },
}


def _app_defect(nodeid):
    if E2E_DEVICE and nodeid in MOBILE_APP_DEFECTS[E2E_PROFILE]:
        return MOBILE_APP_DEFECTS[E2E_PROFILE][nodeid]
    return E2E_BROWSER == "webkit" and _webkit_app_defect(nodeid)


def pytest_collection_modifyitems(config, items):
    for item in items:
        if E2E_DEVICE and item.get_closest_marker("e2e") and not item.get_closest_marker("mobile"):
            item.add_marker(pytest.mark.skip(reason=f"SY_E2E_DEVICE={E2E_DEVICE}: not a `mobile` test"))
        defect = _app_defect(item.nodeid)
        if defect:
            item.add_marker(pytest.mark.xfail(strict=True, reason=defect))
        if item.get_closest_marker("e2e") and not item.get_closest_marker("timeout"):
            item.add_marker(pytest.mark.timeout(E2E_TEST_TIMEOUT_S))


FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def sample_srt_path():
    return FIXTURES / "sample.srt"


@pytest.fixture
def sample_whisper_path():
    return FIXTURES / "sample_whisper.json"


@pytest.fixture
def sample_transcript_en_path():
    return FIXTURES / "sample_transcript_en.txt"


@pytest.fixture
def sample_transcript_uk_path():
    return FIXTURES / "sample_transcript_uk.txt"


@pytest.fixture
def sample_blocks(sample_srt_path):
    return parse_srt(sample_srt_path)


@pytest.fixture
def sample_whisper_segments(sample_whisper_path):
    with open(sample_whisper_path) as f:
        data = json.load(f)
    return data["segments"]


@pytest.fixture
def default_config():
    return OptimizeConfig()


@pytest.fixture
def tmp_srt(tmp_path):
    return tmp_path / "output.srt"


@pytest.fixture
def tmp_json(tmp_path):
    return tmp_path / "output.json"


@pytest.fixture(scope="session")
def browser():
    """One browser (E2E_BROWSER) per xdist worker for the whole run.

    Session scope keeps the browser (and its driver process) alive across
    every e2e module a worker picks up; per-test isolation comes from the
    browser *contexts* the tests create, never from the browser itself.
    See test_e2e_browser_fixture_guard.py.
    """
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        pytest.skip("playwright not installed")
    with sync_playwright() as p:
        b = getattr(p, E2E_BROWSER).launch()
        device = {}
        if E2E_DEVICE:
            device = dict(p.devices[DEVICES[E2E_DEVICE][0]])
            device.pop("default_browser_type")
        yield OfflineBrowser(b, init_scripts=INIT_SCRIPTS, context_defaults=device)
        b.close()


@pytest.fixture
def phone(browser):
    """A context shaped as a phone: the profile's own where one is set, else PHONE."""
    ctx = browser.new_context(**({} if E2E_DEVICE else PHONE))
    yield ctx
    ctx.close()


@pytest.fixture(autouse=True)
def _offline(request):
    """Fail a test whose page reached for a host the app is not built on.

    `real_network` tests talk to the real services on purpose; a
    `third_party_page` test loads a captured foreign page, whose own
    requests are cut but say nothing about the app. See tests/e2e_offline.py.
    """
    GUARD.online = request.node.get_closest_marker("real_network") is not None
    GUARD.strangers.clear()
    yield
    strangers, GUARD.strangers = GUARD.strangers, []
    if strangers and not request.node.get_closest_marker("third_party_page"):
        pytest.fail("the page requested hosts outside the app's services:\n" + "\n".join(sorted(set(strangers))))
