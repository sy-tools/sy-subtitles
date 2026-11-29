"""Two whisper runs for one talk queue, and the later one finds the work done.

Both the subtitle pipeline and the EN source check call whisper.yml for a
talk. Two runs at once would open two bot PRs adding the same file, and the
second conflicts. So a talk has one run at a time, and a run that waited
reads the branch tip, where the first run's whisper.json has landed.
"""

from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parents[1]
WORKFLOWS = REPO / ".github" / "workflows"


def _load(name: str) -> dict:
    return yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))


def test_whisper_runs_for_one_talk_queue_instead_of_running_together():
    concurrency = _load("whisper.yml").get("concurrency")
    assert isinstance(concurrency, dict), "whisper.yml must declare a workflow-level concurrency group"
    assert "inputs.talk_id" in concurrency["group"], "the group must be per talk"
    assert concurrency.get("cancel-in-progress") is False, "a running whisper must never be cut off"


def test_the_queue_is_not_shared_with_a_caller():
    """A called workflow sees its caller's github.workflow; a group built from
    it, or equal to a caller's, would make the call wait on its own caller."""
    group = _load("whisper.yml")["concurrency"]["group"]
    assert "github.workflow" not in group
    callers = {
        "subtitle-pipeline.yml": _load("subtitle-pipeline.yml"),
        "source-check.yml": _load("source-check.yml"),
    }
    for name, wf in callers.items():
        groups = [wf.get("concurrency", {}).get("group", "")]
        groups += [(job.get("concurrency") or {}).get("group", "") for job in wf["jobs"].values()]
        prefix = group.split("$", 1)[0]
        for other in groups:
            assert not other.startswith(prefix), f"{name} uses a group that collides with whisper.yml's: {other}"


def test_discover_reads_the_branch_tip_before_deciding_what_is_missing():
    steps = _load("whisper.yml")["jobs"]["discover"]["steps"]
    names = [s.get("uses", "") or s.get("name", "") or s.get("run", "") for s in steps]
    checkout = next(i for i, s in enumerate(steps) if str(s.get("uses", "")).startswith("actions/checkout"))
    build = next(i for i, s in enumerate(steps) if s.get("name") == "Build video matrix")
    pulls = [i for i, s in enumerate(steps) if "git pull" in str(s.get("run", ""))]
    assert pulls and checkout < pulls[0] < build, f"discover must pull between checkout and discovery: {names}"
