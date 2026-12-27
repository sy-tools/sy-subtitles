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
CALL_END = "--end-of-call--"
# Room the steps before the tests take, out of the job's timeout.
SETUP_ALLOWANCE_S = 5 * 60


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
    for values in matrix.values():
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
    for name, job in _jobs().items():
        matrix = job.get("strategy", {}).get("matrix", {})
        assert not {"include", "exclude"} & set(matrix), f"{name}: include/exclude would hide jobs from this count"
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
    # strategy.job-total counts every combination: a second dimension would
    # make the shard count wrong and drop tests.
    assert set(job["strategy"]["matrix"]) == {"shard"}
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
    # libass and Pillow's libfribidi load by bare name; neither searches
    # Homebrew's prefix on macOS. Without it 33 desktop tests failed.
    assert "/opt/homebrew/lib" in env.get("DYLD_FALLBACK_LIBRARY_PATH", "")


def test_every_job_gets_the_site_as_the_deploy_publishes_it():
    """As ci.yml's browser lanes do (tests/test_ci_gate.py says why)."""
    for name, job in _jobs().items():
        runs = [step.get("run", "") for step in job["steps"]]
        tests = _test_step(job)
        assert ".github/scripts/shrunk-site.sh" in runs[: job["steps"].index(tests)], name
        assert tests["env"].get("REQUIRE_SHRUNK_SITE") == "1", name


@pytest.mark.parametrize(("job", "skipped_for"), [(MOBILE_JOB, "desktop"), (DESKTOP_JOB, "mobile")])
def test_a_dispatch_can_run_one_lane_alone(job, skipped_for):
    """Measuring one flake should not take every macOS slot the plan has."""
    assert set(_triggers()["workflow_dispatch"]["inputs"]["lanes"]["options"]) == {"all", "mobile", "desktop"}
    assert _jobs()[job]["if"] == f"inputs.lanes != '{skipped_for}'"


def test_every_test_step_stops_its_rounds_before_the_job_timeout():
    """A cancelled job never prints how many rounds failed, which is the result."""
    for name, job in _jobs().items():
        budget = int(_test_step(job)["env"]["ROUNDS_BUDGET_SECONDS"])
        assert 0 < budget <= job["timeout-minutes"] * 60 - SETUP_ALLOWANCE_S, f"{name}: budget {budget}s"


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
    count = tmp_path / "count"
    script = tmp_path / "bin" / "pytest"
    script.parent.mkdir()
    script.write_text(
        "#!/usr/bin/env bash\n"
        f'n=$(( $(cat "{count}" 2>/dev/null || echo 0) + 1 )); echo "$n" > "{count}"\n'
        f'printf "%s\\n" "$@" "{CALL_END}" >> "{calls}"\n'
        'sleep "${PYTEST_SLEEP:-0}"\n'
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
        argvs, argv = [], []
        for line in lines:
            if line == CALL_END:
                argvs.append(argv)
                argv = []
            else:
                argv.append(line)
        return result, argvs

    return run


def test_rounds_run_the_set_that_many_times(fake_pytest):
    result, calls = fake_pytest("tests/", "-m", "mobile", ROUNDS="3", SELECT="")
    assert result.returncode == 0, result.stdout + result.stderr
    assert calls == [["tests/", "-m", "mobile"]] * 3


def test_a_failed_round_does_not_stop_the_others_and_fails_the_step(fake_pytest):
    """A flake is measured by how many rounds fail, not by the first."""
    result, calls = fake_pytest("tests/", ROUNDS="3", SELECT="", FAIL_ROUNDS="1")
    assert len(calls) == 3
    assert result.returncode != 0
    assert "failed rounds: 1 of 3" in result.stdout


def test_a_selection_is_passed_as_one_k_expression(fake_pytest):
    result, calls = fake_pytest("tests/", "-m", "e2e and not slow", ROUNDS="1", SELECT="fade and not tap")
    assert result.returncode == 0
    assert calls == [["tests/", "-m", "e2e and not slow", "-k", "fade and not tap"]]


@pytest.mark.parametrize("rounds", [None, ""], ids=["unset", "empty-as-on-a-schedule"])
def test_no_rounds_given_means_one(fake_pytest, rounds):
    env = {"SELECT": ""} if rounds is None else {"SELECT": "", "ROUNDS": rounds}
    result, calls = fake_pytest("tests/", **env)
    assert result.returncode == 0, result.stdout
    assert len(calls) == 1


@pytest.mark.parametrize("rounds", ["0", "6", "two", "1; true"])
def test_rounds_outside_one_to_five_are_refused(fake_pytest, rounds):
    result, calls = fake_pytest("tests/", ROUNDS=rounds, SELECT="")
    assert result.returncode != 0
    assert calls == []


def test_a_round_that_would_overrun_the_budget_is_not_started(fake_pytest):
    result, calls = fake_pytest("tests/", ROUNDS="3", SELECT="", PYTEST_SLEEP="1", ROUNDS_BUDGET_SECONDS="1")
    assert len(calls) == 1
    assert result.returncode == 0, result.stdout
    assert "stopped after 1 of 3 rounds" in result.stdout
    assert "failed rounds: 0 of 1" in result.stdout


def test_a_failure_before_the_budget_ran_out_still_fails_the_step(fake_pytest):
    result, calls = fake_pytest(
        "tests/", ROUNDS="3", SELECT="", PYTEST_SLEEP="1", ROUNDS_BUDGET_SECONDS="1", FAIL_ROUNDS="1"
    )
    assert len(calls) == 1
    assert result.returncode != 0
    assert "failed rounds: 1 of 1" in result.stdout


def test_rounds_inside_the_budget_all_run(fake_pytest):
    result, calls = fake_pytest("tests/", ROUNDS="3", SELECT="", ROUNDS_BUDGET_SECONDS="600")
    assert len(calls) == 3
    assert result.returncode == 0


@pytest.mark.parametrize("budget", ["ten", "-5", "1.5"])
def test_a_budget_that_is_not_whole_seconds_is_refused(fake_pytest, budget):
    result, calls = fake_pytest("tests/", SELECT="", ROUNDS_BUDGET_SECONDS=budget)
    assert result.returncode != 0
    assert calls == []
