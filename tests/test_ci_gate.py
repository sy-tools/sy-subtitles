"""Guards for the single required check on `main`.

A required status check has to be a check that is ALWAYS reported, whatever
the pull request touched. The lanes in ci.yml are not: they were gated by a
workflow-level `paths` filter, so a pull request outside those paths produced
no run at all — requiring any of them by name would leave such a PR waiting
forever on a check that is never going to arrive.

Worse, without a required check nothing notices when a run simply fails to
appear. That is how #1069 merged: its CI run was never dispatched (a
transient Actions failure — two probes later confirmed the path filter itself
was fine), no lane reported, and the PR was mergeable anyway.

So ci.yml now runs on every pull request and decides INSIDE the workflow which
lanes are needed, and `gate` — which depends on all of them and always runs —
is the one check to require.
"""

import re
import subprocess
from pathlib import Path

import pytest
import yaml

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "ci.yml"

GATE = "gate"


def _load() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def _triggers() -> dict:
    # PyYAML parses the bare `on:` key as boolean True.
    return _load()[True]


def _gate() -> dict:
    return _load()["jobs"][GATE]


def test_ci_runs_on_every_pull_request() -> None:
    """A path-filtered workflow cannot supply an always-present check."""
    pr = _triggers()["pull_request"] or {}
    assert "paths" not in pr and "paths-ignore" not in pr, (
        "a filtered trigger means no run — and therefore no gate — on PRs outside it"
    )


def test_marking_a_draft_ready_does_not_run_the_same_commit_again() -> None:
    """Flipping a draft to ready pushes no commit, and the commit it points at
    already has its run: the trigger has no path filter, so every push to a
    draft — the SPA's edit auto-sync included — gets one. A run on the flip
    would test the same code a second time, in every lane."""
    pr = _triggers()["pull_request"] or {}
    assert "paths" not in pr, "a filtered push can go without a run, and then the flip is the only one left"
    assert set(pr.get("types") or []) == {"opened", "synchronize", "reopened"}


def test_the_path_list_lives_in_exactly_one_place() -> None:
    """Two copies of the list drift, and the drift is invisible until it bites."""
    push = _triggers()["push"] or {}
    assert "paths" not in push, "the change detector owns the path list; a second copy on the trigger drifts from it"


def test_gate_depends_on_every_other_job() -> None:
    """A lane the gate does not watch is a lane that can fail unnoticed."""
    jobs = _load()["jobs"]
    watched = set(_gate()["needs"])
    assert watched == set(jobs) - {GATE}, f"gate must depend on every other job; missing {set(jobs) - {GATE} - watched}"


def test_gate_reports_even_when_a_lane_fails() -> None:
    """`always()` is what makes it a check rather than a casualty."""
    assert "always()" in str(_gate().get("if", "")), (
        "without always() the gate is skipped by a failing lane and never reports"
    )


def _gate_script() -> str:
    steps = _gate()["steps"]
    script = next(s["run"] for s in steps if "run" in s)
    # The step reads only $RESULTS, so it runs standalone.
    assert "RESULTS" in script
    return script


def _run_gate(results: str) -> int:
    return subprocess.run(
        ["bash", "-c", _gate_script()],
        env={"RESULTS": results, "PATH": "/usr/bin:/bin"},
        capture_output=True,
        text=True,
    ).returncode


def test_gate_passes_when_every_lane_succeeded() -> None:
    assert _run_gate("success success success success") == 0


def test_gate_passes_when_a_lane_was_not_needed() -> None:
    """Skipped is the detector saying the lane had nothing to check."""
    assert _run_gate("success skipped skipped skipped") == 0


def test_gate_fails_on_a_failed_lane() -> None:
    assert _run_gate("success failure success success") != 0


def test_gate_fails_on_a_cancelled_lane() -> None:
    """A cancelled lane proved nothing; passing it off as green is the bug."""
    assert _run_gate("success cancelled success success") != 0


def test_gate_fails_on_no_results_at_all() -> None:
    """An empty expansion must not read as unanimous success."""
    assert _run_gate("") != 0


def test_pull_request_runs_supersede_rather_than_stack() -> None:
    """The SPA's edit auto-sync pushes to a draft PR every few seconds.

    Now that the workflow is unfiltered those pushes reach it, so each new one
    must cancel the run before it. `main` is deliberately left alone: cancelling
    there would drop the record for a commit that is already merged.
    """
    concurrency = _load()["concurrency"]
    assert "pull_request" in str(concurrency["cancel-in-progress"]), (
        "cancel PR runs only — a main run cancelled by the next merge leaves no record"
    )
    assert re.search(r"pull_request\.number", str(concurrency["group"])), (
        "the group must be per-PR, or one PR's push cancels another's run"
    )


def test_every_test_lane_has_a_deadline() -> None:
    """A hung test holds a runner for GitHub's default 360 minutes, and the PR
    waits on `gate` for all of it. A real-Vimeo await that never settled did
    exactly that to an e2e shard."""
    jobs = _load()["jobs"]
    lanes = {name: job for name, job in jobs.items() if name.startswith("test-")}
    assert lanes, "no test lanes found"
    for name, job in lanes.items():
        assert 0 < job.get("timeout-minutes", 0) <= 30, f"{name} needs a timeout-minutes of at most 30"


def test_the_e2e_lane_renders_with_libass_and_refuses_to_skip_without_it() -> None:
    """test_burn_preview_fidelity.py renders the burned frame with libass and
    skips where the library is missing — so the lane must install it AND set
    REQUIRE_LIBASS, or a runner without it would pass the burn check on nothing.
    """
    steps = _load()["jobs"]["test-e2e"]["steps"]
    runs = "\n".join(step.get("run", "") for step in steps)
    assert "libass9" in runs, "the e2e lane does not install libass"
    pytest_step = next(step for step in steps if step.get("run", "").startswith("pytest"))
    assert str(pytest_step.get("env", {}).get("REQUIRE_LIBASS")) == "1"


def _e2e_pytest_step() -> dict:
    steps = _load()["jobs"]["test-e2e"]["steps"]
    return next(step for step in steps if step.get("run", "").startswith("pytest"))


def test_the_e2e_lane_runs_in_chromium_firefox_and_webkit() -> None:
    """Users watch in all three (WebKit is every browser on an iPhone); an
    engine the lane skips is one a defect ships in."""
    job = _load()["jobs"]["test-e2e"]
    assert job["strategy"]["matrix"]["browser"] == ["chromium", "firefox", "webkit"]
    assert _e2e_pytest_step()["env"]["SY_E2E_BROWSER"] == "${{ matrix.browser }}"
    runs = "\n".join(step.get("run", "") for step in job["steps"])
    assert "playwright install ${{ matrix.browser }}" in runs.replace(" --only-shell", ""), (
        "each shard installs the engine it runs in"
    )


def _mobile_pytest_step() -> dict:
    steps = _load()["jobs"]["test-e2e-mobile"]["steps"]
    return next(step for step in steps if step.get("run", "").startswith("pytest"))


def test_the_mobile_lane_runs_as_an_iphone_in_webkit_and_as_a_pixel_in_chromium() -> None:
    """Every iPhone browser is WebKit and Android's are Blink: a phone the lane
    leaves out is one a layout that only breaks on a phone ships to."""
    job = _load()["jobs"]["test-e2e-mobile"]
    profiles = {p["profile"]: (p["browser"], p["device"]) for p in job["strategy"]["matrix"]["include"]}
    assert profiles == {"webkit-mobile": ("webkit", "iphone"), "chromium-mobile": ("chromium", "pixel")}
    assert profiles.keys() == {f"{browser}-mobile" for browser, _ in profiles.values()}, (
        "conftest files a mobile defect under the profile named after its engine"
    )
    env = _mobile_pytest_step()["env"]
    assert env["SY_E2E_BROWSER"] == "${{ matrix.browser }}"
    assert env["SY_E2E_DEVICE"] == "${{ matrix.device }}"
    runs = "\n".join(step.get("run", "") for step in job["steps"])
    assert "playwright install ${{ matrix.browser }}" in runs.replace(" --only-shell", "")


def test_the_mobile_lane_runs_the_mobile_tests_alone() -> None:
    """Desktop tests (a hover, a keyboard, a 1280px window) say nothing on a
    phone."""
    run = _mobile_pytest_step()["run"]
    assert re.search(r"-m mobile(\s|$)", run), run
    assert "--shard" not in run, "one shard per profile: a --shard here needs a shard list beside it"


def test_every_e2e_test_runs_once_per_browser() -> None:
    """--shard=INDEX/COUNT (tests/conftest.py) deals the tests by COUNT: a
    count that drifts from the shard list either drops tests or runs some
    twice, silently."""
    matrix = _load()["jobs"]["test-e2e"]["strategy"]["matrix"]
    shards = {browser: list(matrix["shard"]) for browser in matrix["browser"]}
    for extra in matrix.get("include", []):
        shards[extra["browser"]].append(extra["shard"])
    m = re.search(
        r"--shard=\$\{\{ matrix\.shard \}\}/\$\{\{ matrix\.browser == 'firefox' && (\d+) \|\| (\d+) \}\}",
        _e2e_pytest_step()["run"],
    )
    assert m, "the e2e lane does not run one shard of its engine's list per job"
    counts = {browser: int(m.group(1) if browser == "firefox" else m.group(2)) for browser in shards}
    for browser, ids in shards.items():
        assert sorted(ids) == list(range(counts[browser])), f"{browser}: shards {ids} for a count of {counts[browser]}"


def test_firefox_gets_one_more_shard_than_the_other_engines() -> None:
    """The same tests cost Firefox the most CPU, and a pull request waits for
    the longest job: with the shard count of the others, Firefox's shards
    were the ones every run waited for."""
    matrix = _load()["jobs"]["test-e2e"]["strategy"]["matrix"]
    extra = [row for row in matrix.get("include", []) if row["browser"] == "firefox"]
    assert [row["shard"] for row in extra] == [len(matrix["shard"])]


def _e2e_marker_by_engine() -> dict:
    """The -m expression each engine's desktop lane runs, read off its step."""
    run = _e2e_pytest_step()["run"]
    m = re.search(r"-m \"\$\{\{ matrix\.browser == 'firefox' && '([^']+)' \|\| '([^']+)' \}\}\"", run)
    assert m, f"the e2e lane does not pick its marker by engine: {run}"
    engines = _load()["jobs"]["test-e2e"]["strategy"]["matrix"]["browser"]
    return {engine: m.group(1) if engine == "firefox" else m.group(2) for engine in engines}


def test_a_desktop_lane_leaves_the_mobile_tests_to_its_engines_phone() -> None:
    """A `mobile` test runs again as a phone in the mobile lane of the same
    engine, where it is the iPhone or Pixel itself rather than a shape of
    one: in that engine's desktop lane it would run a second time."""
    phones = {p["browser"] for p in _load()["jobs"]["test-e2e-mobile"]["strategy"]["matrix"]["include"]}
    markers = _e2e_marker_by_engine()
    for engine in phones:
        assert markers[engine] == "e2e and not mobile", engine


def test_firefox_still_runs_the_mobile_tests() -> None:
    """Playwright emulates no mobile Firefox, so its desktop lane is the only
    place the `mobile` tests ever run in Gecko."""
    phones = {p["browser"] for p in _load()["jobs"]["test-e2e-mobile"]["strategy"]["matrix"]["include"]}
    assert "firefox" not in phones
    assert _e2e_marker_by_engine()["firefox"] == "e2e"


SYNC_WORKFLOW = WORKFLOW.parent / "sync-subtitles.yml"


def test_ci_can_be_dispatched_onto_a_branch() -> None:
    """The one way a bot push can still earn a `gate` without a human.

    A push made with GITHUB_TOKEN no longer starts a pull_request run on its
    own: GitHub either skips it or — as on #1216 — creates the run held at
    "Approve and run", waiting for a maintainer. The only events that token
    may trigger outright are `workflow_dispatch` and `repository_dispatch`. A
    run dispatched onto a branch reports its checks on that branch's head
    commit, which is exactly where the PR looks for `gate`.
    """
    assert "workflow_dispatch" in _triggers(), (
        "without a dispatch trigger a GITHUB_TOKEN push can never be given a gate run"
    )


def test_a_dispatched_run_reports_gate_as_a_commit_status() -> None:
    """#1218: a dispatched run's `gate` check is invisible to the pull request.

    GitHub leaves a `workflow_dispatch` check suite unassociated with any PR,
    so its `gate` check run sits on the head commit and the PR still waits —
    verified live. A commit status is attached to the SHA alone, which is what
    a PR reads. So on dispatch the gate job also posts its verdict as the
    `gate` status, including when it fails.
    """
    gate = _gate()
    assert gate.get("permissions", {}).get("statuses") == "write", "posting a commit status needs `statuses: write`"
    posting = [s for s in gate["steps"] if "/statuses/" in s.get("run", "")]
    assert len(posting) == 1, "the gate job must post exactly one commit status"
    step = posting[0]
    cond = step.get("if", "")
    assert "always()" in cond and "workflow_dispatch" in cond, (
        "the status must be posted on dispatch only, and also when the verdict is a failure"
    )
    assert "context=gate" in step["run"], "the status context must be the required check's name"
    assert gate["steps"].index(step) == len(gate["steps"]) - 1, "post the verdict after the check has run"


# Every workflow that commits back onto a PR's branch with GITHUB_TOKEN.
BOT_PUSH_WORKFLOWS = ("sync-subtitles.yml", "new-talk.yml")


@pytest.mark.parametrize("name", BOT_PUSH_WORKFLOWS)
def test_every_bot_push_onto_a_pr_branch_dispatches_ci(name: str) -> None:
    """#1132, #1216: a bot commit becomes the PR head and nothing tests it.

    Pushed with GITHUB_TOKEN, the commit's pull_request runs are either never
    created or held for a maintainer's approval — automation that needs a
    click. So the push carries `[skip ci]` (no held runs, and the workflow
    does not wake itself again) and the same step dispatches ci.yml onto the
    branch, which reports `gate` on the new head with no one in the loop.
    """
    workflow = yaml.safe_load((WORKFLOW.parent / name).read_text(encoding="utf-8"))
    pushing = [step for job in workflow["jobs"].values() for step in job["steps"] if "git push" in step.get("run", "")]
    assert pushing, f"{name} no longer pushes — revisit this guard"
    for step in pushing:
        run = step["run"]
        assert "[skip ci]" in run, (
            f"{name} step {step.get('name')!r} commits without [skip ci], "
            "so GitHub holds the commit's pull_request runs for approval"
        )
        assert re.search(r"gh workflow run ci\.yml --ref\b", run), (
            f"{name} step {step.get('name')!r} pushes but does not dispatch ci.yml, "
            "so `gate` never reports on its commit"
        )
        assert run.index("git push") < run.index("gh workflow run"), (
            "dispatch must follow the push, or CI runs the old head"
        )
        assert step.get("env", {}).get("GH_TOKEN"), f"{name} step {step.get('name')!r} dispatches without GH_TOKEN"
    assert workflow["permissions"].get("actions") == "write", f"{name}: dispatching a workflow needs `actions: write`"


def test_a_dispatched_run_marks_gate_pending_as_soon_as_it_starts() -> None:
    """#2035, #1893, #1493: bot-pushed PRs were force-merged mid-run.

    The verdict status above arrives only when the gate job ends, several
    minutes after the dispatch. Until then the PR shows `gate` as "Expected —
    waiting for status to be reported" with no run behind it (the dispatched
    suite is not associated with the PR), which reads as stuck — so the PR was
    merged past the required check while the real run was still going, and on
    #2035 that run then failed. A `pending` status posted by the very first
    job tells the PR a run is in progress and links to it, and auto-merge
    waits for the verdict instead of a human overriding it.
    """
    jobs = _load()["jobs"]
    first = jobs["changes"]
    assert "needs" not in first, "the pending status must come from a job that starts immediately"
    assert first.get("permissions", {}).get("statuses") == "write", "posting a commit status needs `statuses: write`"
    assert first.get("permissions", {}).get("contents") == "read", (
        "job permissions replace the workflow's: keep `contents: read`"
    )
    step = first["steps"][0]
    assert "workflow_dispatch" in step.get("if", ""), "only a dispatched run lacks a PR-visible check"
    run = step.get("run", "")
    assert "/statuses/" in run and "context=gate" in run and "state=pending" in run
    assert "target_url" in run, "link the status to the run, or the PR still shows nothing to follow"
