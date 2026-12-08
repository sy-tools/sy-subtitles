"""A phone profile (SY_E2E_DEVICE) runs the `mobile` browser tests as that phone.

The mobile lane passes `-m mobile`; run by hand without it, a desktop test
would fail on a phone for being a desktop test, so it is skipped instead.
"""

import importlib

import pytest

import tests.conftest as conftest
from tests.e2e_offline import Guard, OfflineBrowser


class _Item:
    def __init__(self, nodeid, *markers):
        self.nodeid = nodeid
        self.markers = {m.name: m for m in markers}

    def get_closest_marker(self, name):
        return self.markers.get(name)

    def add_marker(self, marker):
        self.markers[marker.mark.name] = marker.mark


@pytest.fixture
def iphone(monkeypatch):
    monkeypatch.setattr(conftest, "E2E_DEVICE", "iphone")
    monkeypatch.setattr(conftest, "E2E_BROWSER", "webkit")
    monkeypatch.setattr(conftest, "E2E_PROFILE", "webkit-mobile")


def test_a_desktop_test_is_skipped_as_a_phone(iphone):
    item = _Item("tests/x.py::test_desktop", pytest.mark.e2e.mark)
    conftest.pytest_collection_modifyitems(None, [item])
    assert item.get_closest_marker("skip")


def test_a_mobile_test_runs_as_a_phone(iphone):
    item = _Item("tests/x.py::test_phone", pytest.mark.e2e.mark, pytest.mark.mobile.mark)
    conftest.pytest_collection_modifyitems(None, [item])
    assert not item.get_closest_marker("skip")
    assert item.get_closest_marker("timeout").args == (conftest.E2E_TEST_TIMEOUT_S,)


def test_a_mobile_defect_fails_strictly_under_its_own_profile_only(iphone, monkeypatch):
    nodeid = "tests/x.py::test_phone"
    monkeypatch.setitem(conftest.MOBILE_APP_DEFECTS, "chromium-mobile", {nodeid: "chromium-mobile: off screen"})
    item = _Item(nodeid, pytest.mark.e2e.mark, pytest.mark.mobile.mark)
    conftest.pytest_collection_modifyitems(None, [item])
    assert not item.get_closest_marker("xfail"), "an iPhone is not held to a Pixel's defect"

    monkeypatch.setattr(conftest, "E2E_DEVICE", "pixel")
    monkeypatch.setattr(conftest, "E2E_BROWSER", "chromium")
    monkeypatch.setattr(conftest, "E2E_PROFILE", "chromium-mobile")
    item = _Item(nodeid, pytest.mark.e2e.mark, pytest.mark.mobile.mark)
    conftest.pytest_collection_modifyitems(None, [item])
    xfail = item.get_closest_marker("xfail")
    assert xfail.kwargs == {"strict": True, "reason": "chromium-mobile: off screen"}


def test_without_a_profile_a_mobile_defect_is_not_expected(monkeypatch):
    nodeid = "tests/x.py::test_phone"
    monkeypatch.setattr(conftest, "E2E_DEVICE", "")
    monkeypatch.setattr(conftest, "E2E_BROWSER", "chromium")
    monkeypatch.setitem(conftest.MOBILE_APP_DEFECTS, "chromium-mobile", {nodeid: "chromium-mobile: off screen"})
    item = _Item(nodeid, pytest.mark.e2e.mark, pytest.mark.mobile.mark)
    conftest.pytest_collection_modifyitems(None, [item])
    assert not item.get_closest_marker("xfail")


class _Browser:
    def __init__(self):
        self.asked = []

    def new_context(self, **kwargs):
        self.asked.append(kwargs)
        ignore = lambda *a: None  # noqa: E731
        return type(
            "Context", (), {"route": ignore, "add_init_script": ignore, "expose_binding": ignore, "on": ignore}
        )()


def test_every_context_starts_as_the_phone_and_a_test_s_own_choice_wins():
    real = _Browser()
    phone = {"viewport": {"width": 412, "height": 839}, "is_mobile": True, "has_touch": True}
    OfflineBrowser(real, guard=Guard(), context_defaults=phone).new_context(viewport={"width": 844, "height": 390})
    assert real.asked == [
        {"service_workers": "block", "viewport": {"width": 844, "height": 390}, "is_mobile": True, "has_touch": True}
    ]


def test_each_profile_is_named_after_the_engine_its_phone_runs():
    assert {name: engine for name, (_, engine) in conftest.DEVICES.items()} == {"iphone": "webkit", "pixel": "chromium"}
    assert set(conftest.MOBILE_APP_DEFECTS) == {f"{engine}-mobile" for _, engine in conftest.DEVICES.values()}


def _marks(nodeid):
    path, _, name = nodeid.partition("::")
    module = importlib.import_module(path.removesuffix(".py").replace("/", "."))
    owner = module
    for part in name.split("[")[0].split("::"):
        owner = getattr(owner, part)
    module_marks = module.__dict__.get("pytestmark", [])
    module_marks = module_marks if isinstance(module_marks, list) else [module_marks]
    return {m.name for m in [*module_marks, *getattr(owner, "pytestmark", [])]}


@pytest.mark.parametrize(
    "nodeid", sorted(nodeid for defects in conftest.MOBILE_APP_DEFECTS.values() for nodeid in defects)
)
def test_every_mobile_defect_names_a_mobile_test(nodeid):
    """A defect filed under a test the mobile lane never runs is never checked."""
    assert "mobile" in _marks(nodeid), f"{nodeid} is not marked mobile"
