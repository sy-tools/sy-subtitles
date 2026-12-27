"""A browser lane of CI is served the site a deploy publishes, or does not start."""

import os
import subprocess
import sys

import pytest

from tests.spa_sources import SITE

pytestmark = pytest.mark.integration


def _start_a_lane(served):
    return subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q", "-p", "no:cacheprovider", "tests/test_e2e_shard.py"],
        cwd=SITE.parent,
        env={**os.environ, "REQUIRE_SHRUNK_SITE": "1", "SY_E2E_SITE": str(served)},
        capture_output=True,
        text=True,
    )


@pytest.mark.parametrize("served", ["", SITE])
def test_it_does_not_start_on_the_source(served):
    run = _start_a_lane(served)
    assert run.returncode == pytest.ExitCode.USAGE_ERROR, run.stdout + run.stderr
    assert "SY_E2E_SITE" in run.stderr


def test_it_starts_on_a_shrunk_copy(tmp_path):
    (tmp_path / "js").mkdir()
    (tmp_path / "js/app.js").write_text("")
    run = _start_a_lane(tmp_path)
    assert run.returncode == pytest.ExitCode.OK, run.stdout + run.stderr
