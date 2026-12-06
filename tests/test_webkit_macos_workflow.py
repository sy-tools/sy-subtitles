"""Guards for webkit-macos.yml, the phone tests in WebKit on a macOS runner.

The required WebKit lanes run on Linux, where Playwright's WebKit is a build
for a different OS than any iPhone's: it found real Safari defects there, and
it stays the one that gates. The macOS lane only adds a second reading on the
platform closer to Apple's, so it is advisory by construction: never a check
on a pull request, never something `gate` waits for. A free plan runs at most
five macOS jobs at once, and a pull request queued behind them would wait on
a lane that cannot block it anyway.
"""

import re
from pathlib import Path

import yaml

from tests.conftest import DEVICES

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"
WORKFLOW = WORKFLOWS / "webkit-macos.yml"


def _load(path: Path = WORKFLOW) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def _triggers() -> dict:
    # PyYAML parses the bare `on:` key as boolean True.
    return _load()[True]


def _jobs() -> dict:
    return _load()["jobs"]


def _runs_on_macos(job: dict) -> bool:
    return str(job.get("runs-on", "")).startswith("macos")


def test_it_runs_nightly_and_on_demand_only():
    """No pull_request or push: it must never become a check a PR waits on."""
    assert set(_triggers()) == {"schedule", "workflow_dispatch"}


def test_every_job_runs_on_a_pinned_macos_image():
    """A moving label (`macos-latest`) changes the OS under a series of nightly
    readings without a commit saying so; the image moves when someone bumps it."""
    for name, job in _jobs().items():
        assert re.fullmatch(r"macos-\d+", str(job["runs-on"])), f"{name}: runs-on {job['runs-on']!r} is not pinned"


def test_every_job_has_a_deadline():
    for name, job in _jobs().items():
        assert 0 < job.get("timeout-minutes", 0) <= 30, f"{name} needs a timeout-minutes of at most 30"


def test_it_runs_the_mobile_tests_as_an_iphone_in_webkit():
    (job,) = _jobs().values()
    test_steps = [s for s in job["steps"] if "pytest" in s.get("run", "")]
    assert test_steps, "no step runs pytest"
    for step in test_steps:
        assert "-m mobile" in step["run"]
        env = step.get("env", {})
        assert env.get("SY_E2E_DEVICE") == "iphone"
        assert env.get("SY_E2E_BROWSER") == DEVICES["iphone"][1] == "webkit"


def test_no_required_lane_runs_on_macos():
    """ci.yml is what `gate` waits on; a macOS job there would make it gating."""
    for name, job in _load(WORKFLOWS / "ci.yml")["jobs"].items():
        assert not _runs_on_macos(job), f"ci.yml job {name} runs on macOS"


def test_dispatch_inputs_reach_the_shell_through_env_only():
    """A dispatch input pasted into `run:` is a script injection; env is not."""
    (job,) = _jobs().values()
    for step in job["steps"]:
        assert "inputs." not in step.get("run", ""), f"step {step.get('name')!r} reads an input in its script"
