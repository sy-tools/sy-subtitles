"""Which concurrency groups keep every waiting run, and which keep the newest.

A group that does not cancel its running member holds one waiting run, and a
newer arrival replaces it — unless the group says `queue: max`, which makes
every arrival wait its turn. Which of the two a group wants depends on what a
replaced run costs.

Where no later run does its work, that work is lost without a word, so the
group queues. A replaced run also ends `cancelled`, and inside a called
workflow it takes the caller's run with it: where that run has other work to
answer for, the group queues for the sake of the conclusion alone. Where
neither holds, queueing would only run the same work again, so the newest
wins. Every group is listed here under one answer or the other: a new group
has to give its own.
"""

from pathlib import Path

import pytest
import yaml

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"

EVERY_RUN_WAITS = {
    "whisper.yml": "a caller whose whisper call was replaced ends cancelled and has to be started again",
    "talk-operator.yml:pr": "each pull request event is one move of the Operator issue",
    "talk-operator.yml:qa": "each label is one move of the Operator issue",
    "talk-operator.yml:take": "each label is one move of the Operator issue",
    "talk-operator.yml:back_to_qa": "each label is one move of the Operator issue",
    "talk-operator.yml:deliver": "a close is one move of the Operator issue",
    "webkit-macos.yml": "a dispatch names its own lane, selection and rounds",
    "sync-review-status.yml:sync": (
        "a pipeline or talk-operator run whose closing sync was replaced is reported cancelled with all its work done"
    ),
}

NEWEST_WINS = {
    "subtitle-pipeline.yml": "every run spends LLM tokens, and of two waiting for one talk only the newer is wanted",
    "deploy-worker.yml": "the newest commit's Worker is the one that must end up deployed",
    "wordlist-refresh.yml:refresh": "a refresh builds from the live main tip",
    "source-check.yml:check": "every publish checks every talk on the live main tip",
    "source-check.yml:check-after-whisper": "every publish checks every talk on the live main tip",
}


def _groups_by_file_and_job() -> dict[str, dict]:
    found = {}
    for path in sorted(WORKFLOWS.glob("*.yml")):
        workflow = yaml.safe_load(path.read_text(encoding="utf-8"))
        blocks = {path.name: workflow.get("concurrency")}
        blocks.update({f"{path.name}:{name}": job.get("concurrency") for name, job in workflow["jobs"].items()})
        for key, block in blocks.items():
            if block is not None:
                assert isinstance(block, dict), f"{key}: a bare group name cannot say whether it cancels or queues"
                found[key] = block
    return found


def _never_cancels(block: dict) -> bool:
    # An expression is a string, and may be true for some event.
    return block.get("cancel-in-progress", False) is False


def test_every_group_that_never_cancels_says_what_a_replaced_run_costs():
    waiting = {key for key, block in _groups_by_file_and_job().items() if _never_cancels(block)}
    assert waiting == set(EVERY_RUN_WAITS) | set(NEWEST_WINS), (
        "a group that lets runs wait is listed in this file under EVERY_RUN_WAITS or NEWEST_WINS, with the reason"
    )
    assert not set(EVERY_RUN_WAITS) & set(NEWEST_WINS)


@pytest.mark.parametrize("key", sorted(EVERY_RUN_WAITS))
def test_a_group_whose_replaced_run_is_lost_work_keeps_every_waiting_run(key):
    assert _groups_by_file_and_job()[key].get("queue") == "max", f"{key} must queue: {EVERY_RUN_WAITS[key]}"


@pytest.mark.parametrize("key", sorted(NEWEST_WINS))
def test_a_group_whose_newest_run_covers_the_rest_does_not_queue(key):
    assert "queue" not in _groups_by_file_and_job()[key], (
        f"{key} must keep only the newest waiting run: {NEWEST_WINS[key]}"
    )


def test_a_queue_is_never_combined_with_cancelling_the_running_run():
    """GitHub refuses the workflow file outright, and every run of it with it."""
    offenders = [
        key for key, block in _groups_by_file_and_job().items() if "queue" in block and not _never_cancels(block)
    ]
    assert offenders == [], "`queue` with `cancel-in-progress` anything but false is a workflow validation error"


def test_a_queue_is_spelled_the_one_way_that_changes_anything():
    """The workflow linter predates the key and is told to pass it over
    (tests/test_actionlint.py), so its value is checked here."""
    values = {key: block["queue"] for key, block in _groups_by_file_and_job().items() if "queue" in block}
    assert all(value == "max" for value in values.values()), f"`queue` takes `max` (or is left out): {values}"
