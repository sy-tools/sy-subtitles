"""Guards for webkit-macos.yml, the browser tests in WebKit on macOS runners.

The required WebKit lanes run on Linux, where Playwright's WebKit is a build
for a different OS than any Apple device's: it found real Safari defects there,
and it stays the one that gates. The macOS lanes only add a second reading on
the platform closer to Apple's: the phone set as an iPhone, and the desktop set
in the macOS port of WebKit that Safari on a Mac is. Advisory by construction:
never a check on a pull request, never something `gate` waits for. A free plan
runs at most five macOS jobs at once, and a pull request queued behind them
would wait on a lane that cannot block it anyway.
"""

import os
import re
import stat
import subprocess
from pathlib import Path

import pytest
import yaml

from tests.conftest import DEVICES

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
WORKFLOW = WORKFLOWS / "webkit-macos.yml"
ROUNDS_SCRIPT = ROOT / ".github" / "scripts" / "pytest-rounds.sh"
MOBILE_JOB = "test-webkit-mobile-macos"
DESKTOP_JOB = "test-webkit-desktop-macos"
MACOS_CONCURRENCY = 5


def _load(path: Path = WORKFLOW) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def _triggers() -> dict:
    # PyYAML parses the bare `on:` key as boolean True.
    return _load()[True]


def _jobs() -> dict:
    return _load()["jobs"]


def _runs_on_macos(job: dict) -> bool:
    return str(job.get("runs-on", "")).startswith("macos")


def _test_step(job: dict) -> dict:
    (step,) = [s for s in job["steps"] if "pytest" in s.get("run", "")]
    return step


def _job_count(job: dict) -> int:
    matrix = job.get("strategy", {}).get("matrix", {})
    count = 1
    for key, values in matrix.items():
        if key not in ("include", "exclude"):
            count *= len(values)
    return count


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


def test_a_night_fits_in_the_macos_jobs_a_free_plan_runs_at_once():
    """A sixth job would queue behind the other five every night."""
    total = sum(_job_count(job) for job in _jobs().values())
    assert total <= MACOS_CONCURRENCY, f"{total} macOS jobs a night; the free plan runs {MACOS_CONCURRENCY} at once"


def test_it_runs_the_mobile_tests_as_an_iphone_in_webkit():
    step = _test_step(_jobs()[MOBILE_JOB])
    assert "-m mobile" in step["run"]
    env = step.get("env", {})
    assert env.get("SY_E2E_DEVICE") == "iphone"
    assert env.get("SY_E2E_BROWSER") == DEVICES["iphone"][1] == "webkit"


def test_it_runs_every_desktop_e2e_test_in_webkit_once_across_its_shards():
    """The shard count is read from the matrix, so resizing it cannot drop tests."""
    job = _jobs()[DESKTOP_JOB]
    step = _test_step(job)
    assert "-m e2e" in step["run"]
    assert "--shard=${{ matrix.shard }}/${{ strategy.job-total }}" in step["run"]
    assert job["strategy"]["matrix"]["shard"] == list(range(len(job["strategy"]["matrix"]["shard"])))
    assert job["strategy"]["fail-fast"] is False
    env = step.get("env", {})
    assert env.get("SY_E2E_BROWSER") == "webkit"
    assert "SY_E2E_DEVICE" not in env


def test_the_desktop_lane_renders_with_libass_and_refuses_to_skip_without_it():
    job = _jobs()[DESKTOP_JOB]
    assert any("brew install libass" in s.get("run", "") for s in job["steps"])
    env = _test_step(job).get("env", {})
    assert env.get("REQUIRE_LIBASS") == "1"
    # ctypes' find_library does not search Homebrew's prefix on its own.
    assert "/opt/homebrew/lib" in env.get("DYLD_FALLBACK_LIBRARY_PATH", "")


@pytest.mark.parametrize(("job", "skipped_for"), [(MOBILE_JOB, "desktop"), (DESKTOP_JOB, "mobile")])
def test_a_dispatch_can_run_one_lane_alone(job, skipped_for):
    """Measuring one flake should not take every macOS slot the plan has."""
    assert set(_triggers()["workflow_dispatch"]["inputs"]["lanes"]["options"]) == {"all", "mobile", "desktop"}
    assert _jobs()[job]["if"] == f"inputs.lanes != '{skipped_for}'"


def test_no_required_lane_runs_on_macos():
    """ci.yml is what `gate` waits on; a macOS job there would make it gating."""
    for name, job in _load(WORKFLOWS / "ci.yml")["jobs"].items():
        assert not _runs_on_macos(job), f"ci.yml job {name} runs on macOS"


def test_dispatch_inputs_reach_the_shell_through_env_only():
    """A dispatch input pasted into `run:` is a script injection; env is not."""
    for name, job in _jobs().items():
        for step in job["steps"]:
            assert "inputs." not in step.get("run", ""), (
                f"{name}: step {step.get('name')!r} reads an input in its script"
            )


@pytest.fixture
def fake_pytest(tmp_path):
    calls = tmp_path / "calls"
    script = tmp_path / "bin" / "pytest"
    script.parent.mkdir()
    script.write_text(
        "#!/usr/bin/env bash\n"
        f'n=$(( $(wc -l < "{calls}" 2>/dev/null || echo 0) + 1 ))\n'
        f'printf "%s\\n" "$*" >> "{calls}"\n'
        'case " ${FAIL_ROUNDS:-} " in *" $n "*) exit 1;; esac\n'
    )
    script.chmod(script.stat().st_mode | stat.S_IXUSR)

    def run(*args, **env):
        result = subprocess.run(
            ["bash", str(ROUNDS_SCRIPT), *args],
            env={**os.environ, "PATH": f"{script.parent}:{os.environ['PATH']}", **env},
            capture_output=True,
            text=True,
        )
        lines = calls.read_text().splitlines() if calls.exists() else []
        return result, lines

    return run


def test_rounds_run_the_set_that_many_times(fake_pytest):
    result, calls = fake_pytest("tests/", "-m", "mobile", ROUNDS="3", SELECT="")
    assert result.returncode == 0, result.stdout + result.stderr
    assert calls == ["tests/ -m mobile"] * 3


def test_a_failed_round_does_not_stop_the_others_and_fails_the_step(fake_pytest):
    """A flake is measured by how many rounds fail, not by the first."""
    result, calls = fake_pytest("tests/", ROUNDS="3", SELECT="", FAIL_ROUNDS="1")
    assert len(calls) == 3
    assert result.returncode != 0
    assert "failed rounds: 1 of 3" in result.stdout


def test_a_selection_is_passed_as_one_k_expression(fake_pytest):
    result, calls = fake_pytest("tests/", ROUNDS="1", SELECT="fade and not tap")
    assert result.returncode == 0
    assert calls == ["tests/ -k fade and not tap"]


def test_no_rounds_given_means_one(fake_pytest):
    result, calls = fake_pytest("tests/", SELECT="")
    assert result.returncode == 0
    assert len(calls) == 1


@pytest.mark.parametrize("rounds", ["0", "6", "two", "1; true"])
def test_rounds_outside_one_to_five_are_refused(fake_pytest, rounds):
    result, calls = fake_pytest("tests/", ROUNDS=rounds, SELECT="")
    assert result.returncode != 0
    assert calls == []
