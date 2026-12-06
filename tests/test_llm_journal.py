"""The full journal of each LLM step, kept as an artifact.

claude-code-action truncates the LLM step's log (only the first tool calls are
visible), so the log cannot show what the agent did. The action also writes the
whole conversation to its `execution_file` – always the same path under
RUNNER_TEMP, so a second LLM step in the same job overwrites the first one's.
Each LLM step is therefore followed by a step that copies its journal out,
with secret values redacted (GitHub masks secrets in logs, not in artifacts,
and this repo is public), and uploads it.
"""

import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

from tools.llm_journal import redact

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
ACTION = "anthropics/claude-code-action@"


def test_redact_replaces_every_secret_value():
    text = '{"out": "token=sk-abcdef123456 and again sk-abcdef123456", "gh": "ghs_0123456789"}'
    out = redact(text, ["sk-abcdef123456", "ghs_0123456789"])
    assert "sk-abcdef123456" not in out and "ghs_0123456789" not in out
    assert out.count("***") == 3


def test_redact_ignores_empty_and_short_values():
    # an unset secret is "" – replacing it would corrupt every position of the text
    assert redact("abc", ["", "ab"]) == "abc"


def _run(*args: str, env: dict, tmp_path: Path) -> subprocess.CompletedProcess:
    # as the workflow runs it: a lone copy, isolated, away from the checkout
    copy = tmp_path / "runner_temp" / "llm_journal.py"
    copy.parent.mkdir(exist_ok=True)
    shutil.copy(ROOT / "tools" / "llm_journal.py", copy)
    return subprocess.run(
        [sys.executable, "-I", str(copy), *args],
        cwd=copy.parent,
        env={"PATH": "/usr/bin:/bin", **env},
        capture_output=True,
        text=True,
    )


def test_cli_copies_the_journal_redacted(tmp_path):
    src = tmp_path / "claude-execution-output.json"
    src.write_text('[{"tool_result": "SECRET_VALUE_123"}]', encoding="utf-8")
    dest = tmp_path / "out" / "translate.json"
    res = _run(str(src), str(dest), "--secret-env", "TOK", env={"TOK": "SECRET_VALUE_123"}, tmp_path=tmp_path)
    assert res.returncode == 0, res.stderr
    assert dest.read_text(encoding="utf-8") == '[{"tool_result": "***"}]'


def test_cli_fails_on_a_missing_journal(tmp_path):
    res = _run(str(tmp_path / "nope.json"), str(tmp_path / "d.json"), env={}, tmp_path=tmp_path)
    assert res.returncode != 0
    assert "nope.json" in res.stderr


def _jobs() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]


def _llm_steps() -> list[tuple[str, int, dict]]:
    found = []
    for job_name, job in _jobs().items():
        for i, step in enumerate(job.get("steps", [])):
            if str(step.get("uses", "")).startswith(ACTION):
                found.append((job_name, i, step))
    return found


def test_the_pipeline_has_llm_steps():
    assert len(_llm_steps()) == 3


@pytest.mark.parametrize("job_name,index,step", _llm_steps(), ids=lambda v: v if isinstance(v, str) else "")
def test_every_llm_step_keeps_its_journal(job_name, index, step):
    step_id = step.get("id")
    assert step_id, f"{job_name}: {step['name']!r} needs an id so its execution_file can be read"
    output = f"steps.{step_id}.outputs.execution_file"
    steps = _jobs()[job_name]["steps"]
    # index + 1 undoes the agent's changes to the checkout
    keep, upload = steps[index + 2], steps[index + 3]

    # copied before the next LLM step in the job overwrites the same file
    assert keep["env"]["JOURNAL"] == f"${{{{ {output} }}}}"
    # the copy taken before any agent ran, isolated from the checkout: the
    # journal is kept even when the undo failed, and then most of all
    assert keep["run"].startswith('python -I "$RUNNER_TEMP/llm_journal.py" ')
    assert "--secret-env OAUTH_TOKEN" in keep["run"] and "--secret-env GITHUB_TOKEN" in keep["run"]
    # kept when the agent failed too – that is when the journal matters most
    for s in (keep, upload):
        assert "!cancelled()" in s["if"] and output in s["if"]

    assert upload["uses"].startswith("actions/upload-artifact@")
    w = upload["with"]
    assert w["name"].startswith("journal__")
    assert w["overwrite"] is True
    assert int(w["retention-days"]) <= 14


def test_journal_artifact_names_are_unique_per_step():
    names = []
    for job_name, index, _ in _llm_steps():
        names.append(_jobs()[job_name]["steps"][index + 3]["with"]["name"])
    assert len(set(names)) == len(names)


def test_journal_artifacts_never_match_a_download_pattern():
    # the commit job downloads subtitles__…__video__*; a journal there would be
    # placed into the talk directory
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "pattern: journal__" not in text
    assert "pattern: subtitles__" in text
