"""Shared test fixtures."""

import json
import os
import re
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
WEBKIT_APP_DEFECTS = {}
# The cases a defect fails on one platform's WebKit only: {nodeid: sys.platform prefix}.
WEBKIT_DEFECT_PLATFORM = {}


def _webkit_app_defect(nodeid):
    if nodeid not in WEBKIT_APP_DEFECTS or not sys.platform.startswith(WEBKIT_DEFECT_PLATFORM.get(nodeid, "")):
        return None
    return WEBKIT_APP_DEFECTS[nodeid]


# Real app defects a phone profile shows. Each is expected to fail under that
# profile, strictly, as the WebKit ones are; webkit-mobile is WebKit, so
# WEBKIT_APP_DEFECTS stand there as well.
MOBILE_APP_DEFECTS = {
    "webkit-mobile": {},
    "chromium-mobile": {},
}


def _app_defect(nodeid):
    if E2E_DEVICE and nodeid in MOBILE_APP_DEFECTS[E2E_PROFILE]:
        return MOBILE_APP_DEFECTS[E2E_PROFILE][nodeid]
    return E2E_BROWSER == "webkit" and _webkit_app_defect(nodeid)


# The lanes ci.yml runs by one marker alone, and the text a file must hold to
# have a test in one of them (tests/test_e2e_lane_collection.py holds this to
# what reading every file finds).
BROWSER_LANES = frozenset({"e2e", "mobile"})
_BROWSER_MARK = re.compile(r"pytest\.mark\.(?:e2e|mobile)\b")


def pytest_ignore_collect(collection_path, config):
    """Leave the unit-test files unread in a browser lane: importing all of
    them in every worker, only for -m to drop their tests, was 8 to 13 s of
    each browser job before its first test."""
    if config.option.markexpr not in BROWSER_LANES:
        return None
    if collection_path.suffix != ".py" or not collection_path.name.startswith("test_"):
        return None
    return None if _BROWSER_MARK.search(collection_path.read_text(encoding="utf-8")) else True


def shard_of(items, shard):
    """The tests of shard "I/N": every Nth, from the Ith (tests/test_e2e_shard.py says why)."""
    try:
        index, count = (int(part) for part in shard.split("/"))
    except ValueError:
        raise pytest.UsageError(f"--shard={shard!r}: expected INDEX/COUNT, e.g. 0/4") from None
    if not 0 <= index < count:
        raise pytest.UsageError(f"--shard={shard!r}: the shards of {count} are 0..{count - 1}")
    return items[index::count]


def pytest_addoption(parser):
    parser.addoption("--shard", metavar="INDEX/COUNT", help="run one shard of the selected tests, e.g. 0/4")


class _Shard:
    # Last, so that the shards are dealt from what -m has kept.
    @pytest.hookimpl(trylast=True)
    def pytest_collection_modifyitems(self, config, items):
        kept = shard_of(items, config.getoption("shard"))
        mine = {id(item) for item in kept}
        config.hook.pytest_deselected(items=[item for item in items if id(item) not in mine])
        items[:] = kept


def pytest_configure(config):
    _prof_configure(config)
    if config.getoption("shard") is not None:
        # Refused here, before any xdist worker collects with it.
        shard_of([], config.getoption("shard"))
        config.pluginmanager.register(_Shard(), "sy-shard")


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


# --- Experiment only: where a worker's time goes, by outermost Playwright call. ---
import collections  # noqa: E402
import functools  # noqa: E402
import time  # noqa: E402

_PROF_T = collections.Counter()
_PROF_N = collections.Counter()
_PROF_DEPTH = [0]
_PROF_PHASE = collections.Counter()


def _prof_wrap(cls, name):
    orig = getattr(cls, name)

    @functools.wraps(orig)
    def timed(*args, **kwargs):
        if _PROF_DEPTH[0]:
            return orig(*args, **kwargs)
        _PROF_DEPTH[0] += 1
        start = time.perf_counter()
        try:
            return orig(*args, **kwargs)
        finally:
            _PROF_DEPTH[0] -= 1
            key = f"{cls.__name__}.{name}"
            _PROF_T[key] += time.perf_counter() - start
            _PROF_N[key] += 1

    setattr(cls, name, timed)


def _prof_configure(config):
    import socketserver

    _prof_wrap(socketserver.BaseServer, "shutdown")
    try:
        import playwright.sync_api as api
    except ImportError:
        return
    names = [
        "Page",
        "Locator",
        "BrowserContext",
        "Browser",
        "Frame",
        "FrameLocator",
        "ElementHandle",
        "JSHandle",
        "Keyboard",
        "Mouse",
        "Touchscreen",
        "LocatorAssertions",
        "PageAssertions",
        "Route",
        "Request",
        "Response",
        "CDPSession",
        "Worker",
    ]
    for cls_name in names:
        cls = getattr(api, cls_name)
        for name, attr in list(vars(cls).items()):
            if not name.startswith("_") and callable(attr) and not isinstance(attr, property):
                _prof_wrap(cls, name)


def pytest_runtest_logreport(report):
    _PROF_PHASE[report.when] += report.duration


def pytest_sessionfinish(session):
    worker = os.environ.get("PYTEST_XDIST_WORKER")
    if not worker:
        return
    Path(f"prof-{worker}.json").write_text(
        json.dumps({"t": dict(_PROF_T), "n": dict(_PROF_N), "phase": dict(_PROF_PHASE)})
    )
