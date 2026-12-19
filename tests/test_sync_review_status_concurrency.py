"""Structural guard: review-status syncs run one at a time, and each one runs.

Claiming two talks seconds apart fires two `issues` events. Parallel sync runs
would still publish the right statuses — push-state.sh regenerates a push the
remote refuses — but they would spend their attempts on each other, and a
burst could use them all up. A concurrency group makes every later run wait
for the one in flight.

Three properties matter:

* The group must be on the JOB, not the workflow. A group on the workflow
  holds every job of it, under ``workflow_call`` too, and the label edits must
  not wait: tests/test_bot_pr_app_token.py says why.
* ``cancel-in-progress`` must stay off: the group is shared with the syncs
  that subtitle-pipeline.yml and talk-operator.yml call, so an unrelated label
  change would cancel their job mid-run and leave that whole run cancelled.
* Every waiting run keeps its place (``queue: max``), for the same callers.
  The statuses would not miss a replaced sync, since the one that replaced it
  reads every issue. But the replaced job ends ``cancelled``, and the run it
  closes with it: a subtitle pipeline that translated, built and committed a
  talk is then reported as cancelled, and its operator is told to start it
  again.
"""

from pathlib import Path

import yaml

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"
SYNC = "sync-review-status.yml"


def _workflow(name: str) -> dict:
    return yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))


def _sync_job() -> dict:
    return _workflow(SYNC)["jobs"]["sync"]


def _jobs_that_call_the_sync() -> list[str]:
    return [
        f"{path.name}:{job_id}"
        for path in sorted(WORKFLOWS.glob("*.yml"))
        for job_id, job in _workflow(path.name)["jobs"].items()
        if str(job.get("uses", "")).endswith(f"/{SYNC}")
    ]


def test_sync_job_has_concurrency_group() -> None:
    conc = _sync_job().get("concurrency")
    assert conc, "sync job must declare a job-level concurrency group"
    assert isinstance(conc, dict) and conc.get("group"), f"concurrency must name a group, got: {conc!r}"
    assert "concurrency" not in _workflow(SYNC), "a group on the workflow would make the label edits wait too"


def test_sync_concurrency_never_cancels_in_progress() -> None:
    conc = _sync_job().get("concurrency") or {}
    cancel = conc.get("cancel-in-progress", False)
    assert cancel is False, (
        "cancel-in-progress must be false: a newer run must queue behind the "
        f"one in flight, not cancel it. Got: {cancel!r}"
    )


def test_a_waiting_sync_is_never_replaced_by_a_newer_one() -> None:
    assert _jobs_that_call_the_sync(), "the reason for the queue is the runs that end with this job"
    conc = _sync_job().get("concurrency") or {}
    assert conc.get("queue") == "max", (
        "the sync must keep every waiting run: one replaced by a newer arrival ends cancelled, "
        f"and so does the run that called it ({', '.join(_jobs_that_call_the_sync())}). Got: {conc!r}"
    )
