"""The LLM agent's shell runs in Claude Code's sandbox, with no network.

What holds the agent in, and why each piece is needed:

- The sandbox runs every Bash command (and what it starts, python included)
  with no network and with writes confined to the checkout. With it, any
  command may run, so the permission rules allow Bash outright instead of
  listing commands — a list that python would walk around anyway.
- The settings that turn the sandbox on also hold the rule that allows Bash.
  In -p mode Claude Code skips a settings file it cannot validate, silently;
  skipped together, the agent is left with no shell, not an unsandboxed one.
- CLAUDE_CODE_SUBPROCESS_ENV_SCRUB takes the OAuth and Actions tokens out of
  the agent's environment, so there is nothing to write into an output.
- The checkout itself is writable, and the steps after the agent run code from
  it outside the sandbox, with network and secrets. So the agent's changes
  outside talks/ are undone before any of them runs, and a symlink under
  talks/ — which an artifact upload would follow out of the checkout — fails
  the job.
"""

import json
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
SETTINGS = ROOT / ".github" / "claude" / "agent-settings.json"
ACTION = "anthropics/claude-code-action@"
RUNTIME_SETTINGS = "${{ runner.temp }}/agent-settings.json"
FENCE = "Fence the agent in"
UNDO = "Undo the agent's changes outside talks/"


def _jobs() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]


def _llm_steps() -> list[tuple[str, int, dict]]:
    found = []
    for job_name, job in _jobs().items():
        for i, step in enumerate(job.get("steps", [])):
            if str(step.get("uses", "")).startswith(ACTION):
                found.append((job_name, i, step))
    return found


def _settings() -> dict:
    return json.loads(SETTINGS.read_text(encoding="utf-8"))


LLM_STEPS = _llm_steps()
IDS = [f"{job}:{step['id']}" for job, _, step in LLM_STEPS]


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_asks_for_permission_instead_of_skipping_it(job_name, index, step):
    args = step["with"]["claude_args"]
    assert "--dangerously-skip-permissions" not in args
    assert "--permission-mode dontAsk" in args


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_has_only_file_and_shell_tools(job_name, index, step):
    # WebFetch and WebSearch reach the network outside the sandbox
    assert "--tools Read,Write,Edit,Glob,Grep,Bash" in step["with"]["claude_args"]


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_reads_its_settings_from_outside_the_checkout(job_name, index, step):
    args = step["with"]["claude_args"]
    assert f"--settings {RUNTIME_SETTINGS}" in args
    assert "--setting-sources user" in args


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_scrubs_tokens_from_the_agent_shell(job_name, index, step):
    assert step.get("env", {}).get("CLAUDE_CODE_SUBPROCESS_ENV_SCRUB") == "1"


def test_sandbox_refuses_to_run_commands_outside_it():
    sandbox = _settings()["sandbox"]
    assert sandbox["enabled"] is True
    assert sandbox["failIfUnavailable"] is True
    assert sandbox["allowUnsandboxedCommands"] is False


def test_sandbox_has_no_network():
    network = _settings()["sandbox"]["network"]
    assert network["allowedDomains"] == []
    assert network["strictAllowlist"] is True


def test_sandbox_hides_the_runner_sockets_that_lead_out_of_it():
    # allowAllUnixSockets: the seccomp socket filter cannot start on the
    # runner's Ubuntu (anthropics/sandbox-runtime#428, #429), so the sockets
    # that would let a command act outside the sandbox are hidden by path.
    sandbox = _settings()["sandbox"]
    assert sandbox["network"]["allowAllUnixSockets"] is True
    assert {
        "/var/run/docker.sock",
        "/run/docker.sock",
        "/run/containerd",
        "/run/user",
        "/run/dbus",
        "/run/systemd",
        "/tmp/dotnet-diagnostic-*",
    } <= set(sandbox["filesystem"]["denyRead"])


def test_shell_is_allowed_only_in_the_file_that_sandboxes_it():
    settings = _settings()
    assert "sandbox" in settings
    assert settings["permissions"]["allow"] == [
        "Bash",
        "Edit(talks/*/transcript_uk.txt)",
        "Edit(talks/*/review_report.md)",
        "Edit(talks/*/*/work/timecodes.txt)",
    ]


@pytest.mark.parametrize("job_name", sorted({job for job, _, _ in LLM_STEPS}))
def test_llm_job_fences_the_agent_in_before_its_first_llm_step(job_name):
    steps = _jobs()[job_name]["steps"]
    first_llm = min(i for job, i, _ in LLM_STEPS if job == job_name)
    fences = [i for i, s in enumerate(steps) if s.get("name") == FENCE]
    assert len(fences) == 1 and fences[0] < first_llm
    run = steps[fences[0]]["run"]
    assert "bubblewrap socat" in run
    assert "systemctl stop docker.socket docker.service containerd.service" in run
    assert 'cp .github/claude/agent-settings.json "$RUNNER_TEMP/agent-settings.json"' in run


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_is_followed_by_undoing_its_changes(job_name, index, step):
    undo = _jobs()[job_name]["steps"][index + 1]
    assert undo["name"] == UNDO
    assert undo["if"] == f"!cancelled() && steps.{step['id']}.outcome != 'skipped'"


def _undo_script() -> str:
    scripts = {_jobs()[job]["steps"][i + 1]["run"] for job, i, _ in LLM_STEPS}
    assert len(scripts) == 1, "every copy of the undo step must be the same script"
    return scripts.pop()


def _git(repo: Path, *args: str) -> None:
    subprocess.run(["git", *args], cwd=repo, check=True, capture_output=True)


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    (tmp_path / "tools").mkdir()
    (tmp_path / "tools" / "llm_journal.py").write_text("print('journal')\n")
    (tmp_path / "talks" / "t").mkdir(parents=True)
    (tmp_path / "talks" / "t" / "transcript_uk.txt").write_text("old\n")
    (tmp_path / ".gitignore").write_text("__pycache__/\n")
    _git(tmp_path, "init", "-q")
    _git(tmp_path, "add", ".")
    _git(tmp_path, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "init")
    return tmp_path


def _undo(repo: Path) -> subprocess.CompletedProcess:
    return subprocess.run(["bash", "-c", _undo_script()], cwd=repo, capture_output=True, text=True)


def test_undo_restores_code_the_agent_rewrote_and_removes_what_it_added(repo):
    (repo / "tools" / "llm_journal.py").write_text("steal()\n")
    (repo / "tools" / "evil.py").write_text("steal()\n")
    (repo / "tools" / "__pycache__").mkdir()
    (repo / "tools" / "__pycache__" / "llm_journal.cpython-314.pyc").write_bytes(b"\0")
    (repo / ".gitignore").unlink()

    res = _undo(repo)

    assert res.returncode == 0, res.stderr
    assert (repo / "tools" / "llm_journal.py").read_text() == "print('journal')\n"
    assert not (repo / "tools" / "evil.py").exists()
    assert not (repo / "tools" / "__pycache__").exists()
    assert (repo / ".gitignore").exists()
    assert "::warning::" in res.stdout


def test_undo_keeps_the_agent_outputs(repo):
    (repo / "talks" / "t" / "transcript_uk.txt").write_text("new\n")
    (repo / "talks" / "t" / "review_report.md").write_text("report\n")

    res = _undo(repo)

    assert res.returncode == 0, res.stderr
    assert (repo / "talks" / "t" / "transcript_uk.txt").read_text() == "new\n"
    assert (repo / "talks" / "t" / "review_report.md").read_text() == "report\n"
    assert "::warning::" not in res.stdout


def test_undo_fails_on_a_symlink_under_talks(repo):
    target = repo / "talks" / "t" / "transcript_uk.txt"
    target.unlink()
    target.symlink_to("/proc/self/environ")

    res = _undo(repo)

    assert res.returncode != 0
    assert "::error::" in res.stdout
    assert not target.is_symlink()
