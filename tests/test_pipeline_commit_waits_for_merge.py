"""The pipeline run ends only once its subtitles are on main.

The commit job lands the results through a bot PR. Ending the run the moment
auto-merge is enabled reports success for subtitles that may never arrive: the
add-talk progress page reads that success as done, and a PR held by a red
`gate` leaves the talk with nothing to show.
"""

from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "subtitle-pipeline.yml"


def _commit_job() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]["commit"]


def _step_index(steps: list[dict], name: str) -> int:
    for i, step in enumerate(steps):
        if step.get("name") == name:
            return i
    raise AssertionError(f"step {name!r} not found")


def test_pipeline_commit_waits_for_its_pr_to_merge() -> None:
    steps = _commit_job()["steps"]
    step = steps[_step_index(steps, "Commit via PR")]
    assert step["env"].get("BOT_PR_WAIT_MERGE_SECONDS") == "${{ steps.bot-token.outputs.token != '' && '3600' || '' }}"


def test_announcements_follow_the_merge_and_need_it() -> None:
    steps = _commit_job()["steps"]
    commit = _step_index(steps, "Commit via PR")
    for name in ("Create review tracking issue", "Move the Operator issue to the translator"):
        i = _step_index(steps, name)
        assert i > commit
        assert steps[i]["if"].startswith("success() &&")
