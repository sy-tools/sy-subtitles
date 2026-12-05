"""Shared test fixtures."""

import json
import os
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

# The engine the browser tests run in: ci.yml runs the e2e lane once per engine.
E2E_BROWSER = os.environ.get("SY_E2E_BROWSER", "chromium")


def pytest_collection_modifyitems(config, items):
    for item in items:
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
        yield OfflineBrowser(b)
        b.close()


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
