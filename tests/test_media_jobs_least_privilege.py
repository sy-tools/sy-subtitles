"""Only the jobs that write hold a token that can.

The other jobs download and parse media from Vimeo, Drive and Bunny (yt-dlp,
ffmpeg, faster-whisper) and unzip fetched captions: a flaw in any of those
runs with whatever the job's token may do, and actions/checkout leaves that
token in .git/config. The repository is public, so their git fetch and pull
need no credential at all.
"""

from pathlib import Path

import pytest
import yaml

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"

WRITERS = {
    "subtitle-pipeline.yml": {
        # bot-pr.sh falls back to the job token when no App token is minted.
        "commit": {"contents": "write", "issues": "write", "pull-requests": "write"},
        # Caps what the called whisper.yml's commit job gets.
        "whisper": {"contents": "write", "pull-requests": "write", "actions": "read"},
        "sync-status": {"contents": "write", "issues": "write"},
    },
    "whisper.yml": {
        # Resolves its artifacts' names through the Actions API.
        "commit": {"contents": "write", "pull-requests": "write", "actions": "read"},
    },
}


def _load(name: str) -> dict:
    return yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))


def _grants_write(perms) -> bool:
    return isinstance(perms, dict) and "write" in perms.values() or perms == "write-all"


@pytest.mark.parametrize("name", sorted(WRITERS))
def test_the_workflow_default_token_only_reads(name):
    assert _load(name)["permissions"] == {"contents": "read"}


@pytest.mark.parametrize("name", sorted(WRITERS))
def test_only_the_writing_jobs_may_write(name):
    jobs = _load(name)["jobs"]
    writers = {job_id: job.get("permissions") for job_id, job in jobs.items() if _grants_write(job.get("permissions"))}
    assert writers == WRITERS[name]


@pytest.mark.parametrize("name", sorted(WRITERS))
def test_a_job_that_does_not_write_keeps_no_credentials(name):
    jobs = _load(name)["jobs"]
    leaky = [
        job_id
        for job_id, job in jobs.items()
        if job_id not in WRITERS[name]
        for step in job.get("steps") or []
        if str(step.get("uses", "")).startswith("actions/checkout@")
        and (step.get("with") or {}).get("persist-credentials") is not False
    ]
    assert leaky == []


def _level(scope_grant: str | None) -> int:
    return {None: 0, "none": 0, "read": 1, "write": 2}[scope_grant]


def test_every_caller_grants_what_the_whisper_jobs_ask() -> None:
    # A called workflow gets at most its caller's permissions; a job asking
    # for more fails the whole run at startup.
    asked: dict[str, str] = {}
    for job in _load("whisper.yml")["jobs"].values():
        for scope, grant in (job.get("permissions") or {}).items():
            if _level(grant) > _level(asked.get(scope)):
                asked[scope] = grant
    short = []
    for wf in sorted(WORKFLOWS.glob("*.yml")):
        for job_id, job in (yaml.safe_load(wf.read_text(encoding="utf-8"))["jobs"] or {}).items():
            if job.get("uses") == "./.github/workflows/whisper.yml":
                granted = job.get("permissions") or {}
                short += [
                    f"{wf.name}:{job_id} {scope}"
                    for scope, grant in asked.items()
                    if _level(granted.get(scope)) < _level(grant)
                ]
    assert short == []
