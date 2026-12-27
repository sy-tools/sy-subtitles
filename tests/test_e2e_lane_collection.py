"""A browser lane reads only the files that can hold its tests.

`pytest tests/ -m e2e` would import every test file in every xdist worker of
every shard, and then deselect the unit tests among them. tests/conftest.py
leaves a file unread when a browser lane is being collected and the file names
neither marker — and this holds it to the result of reading everything.
"""

import re
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).parent.parent
# Not one of the expressions conftest narrows, so the whole tree is read.
EVERY_FILE = "e2e or mobile"

pytestmark = pytest.mark.integration


def _collect(marker):
    out = subprocess.run(
        [sys.executable, "-m", "pytest", "tests/", "--collect-only", "-q", "-p", "no:cacheprovider", "-m", marker],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    read = re.search(r"(\d+)/(\d+) tests collected", out)
    assert read, out[-500:]
    return {line for line in out.splitlines() if "::" in line}, int(read.group(2))


@pytest.fixture(scope="module")
def whole():
    return _collect(EVERY_FILE)


@pytest.fixture(scope="module")
def lanes():
    return {marker: _collect(marker) for marker in ("e2e", "mobile", "e2e and not mobile")}


def test_a_browser_lane_runs_every_test_that_reading_every_file_finds(whole, lanes):
    """A marker reaching a test from another file (an imported `pytestmark`, an
    inherited class) would leave it in a file the lane does not read."""
    found = lanes["e2e"][0] | lanes["mobile"][0]
    assert found == whole[0], sorted(whole[0] - found)[:10]


def test_the_desktop_lane_without_the_phone_tests_runs_every_other_browser_test(lanes):
    assert lanes["e2e and not mobile"][0] == lanes["e2e"][0] - lanes["mobile"][0]


@pytest.mark.parametrize("marker", ["e2e", "mobile", "e2e and not mobile"])
def test_a_browser_lane_leaves_the_unit_tests_unread(whole, lanes, marker):
    assert lanes[marker][1] < whole[1] / 2
