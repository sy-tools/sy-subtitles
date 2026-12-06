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
- The checkout itself is writable, and the steps after the agent run code and
  read data from it outside the sandbox, with network and secrets. So .git
  and the talk are copied aside before the agent and put back after it; only
  the files the step produces are kept, and only as regular files — a symlink
  would lead the artifact upload out of the checkout.
"""

import json
import os
import re
import shlex
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
SETTINGS = ROOT / ".github" / "claude" / "agent-settings.json"
ACTION = "anthropics/claude-code-action@"
FENCE = "Fence the agent in"
KEEP = "Keep a copy of what the agent may not change"
UNDO = "Undo what the agent may not change"
OUTPUTS = {
    "translate": "transcript_uk.txt",
    "review": "transcript_uk.txt review_report.md",
    "build_llm": "${{ matrix.video_slug }}/work/timecodes.txt",
}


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


def _flags(step: dict) -> dict[str, list[str]]:
    # the runner expands ${{ ... }} before the action splits the string
    expanded = re.sub(r"\$\{\{\s*(.+?)\s*\}\}", r"<\1>", step["with"]["claude_args"])
    flags: dict[str, list[str]] = {}
    args = shlex.split(expanded)
    for i, arg in enumerate(args):
        if arg.startswith("--"):
            value = args[i + 1] if i + 1 < len(args) and not args[i + 1].startswith("--") else ""
            flags.setdefault(arg, []).append(value)
    return flags


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_asks_for_permission_instead_of_skipping_it(job_name, index, step):
    flags = _flags(step)
    assert "--dangerously-skip-permissions" not in flags
    assert "--allowedTools" not in flags and "--allowed-tools" not in flags
    assert flags["--permission-mode"] == ["dontAsk"]


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_has_only_file_and_shell_tools(job_name, index, step):
    # WebFetch and WebSearch reach the network outside the sandbox
    assert _flags(step)["--tools"] == ["Read,Write,Edit,Bash"]


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_reads_its_settings_from_outside_the_checkout(job_name, index, step):
    flags = _flags(step)
    assert flags["--settings"] == ["<runner.temp>/agent-settings.json"]
    assert flags["--setting-sources"] == ["user"]


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_scrubs_tokens_from_the_agent_shell(job_name, index, step):
    assert step.get("env", {}).get("CLAUDE_CODE_SUBPROCESS_ENV_SCRUB") == "1"


def test_sandbox_settings_are_exactly_these():
    # allowAllUnixSockets: the seccomp socket filter cannot start on the
    # runner's Ubuntu (anthropics/sandbox-runtime#428, #429). The sockets and
    # pipes that would let a command act outside the sandbox are hidden by
    # path instead: everything under /run (Docker, systemd, D-Bus, root
    # daemons) and the runner process's own .NET diagnostic and debug IPC.
    assert _settings()["sandbox"] == {
        "enabled": True,
        "failIfUnavailable": True,
        "autoAllowBashIfSandboxed": True,
        "allowUnsandboxedCommands": False,
        "network": {"allowedDomains": [], "strictAllowlist": True, "allowAllUnixSockets": True},
        "filesystem": {"denyRead": ["/run", "/tmp/dotnet-diagnostic-*", "/tmp/clr-debug-pipe-*"]},
    }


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
    # denyWrite needs an absolute path, known only on the runner: a relative
    # one resolves against the settings file, not the checkout
    assert 'cp tools/llm_journal.py "$RUNNER_TEMP/llm_journal.py"' in run
    render = (
        """jq --arg git "$GITHUB_WORKSPACE/.git" '.sandbox.filesystem.denyWrite = [$git]' """
        '.github/claude/agent-settings.json > "$RUNNER_TEMP/agent-settings.json"'
    )
    assert render in run


@pytest.mark.parametrize("job_name,index,step", LLM_STEPS, ids=IDS)
def test_llm_step_is_bracketed_by_keeping_and_restoring_what_it_may_not_change(job_name, index, step):
    steps = _jobs()[job_name]["steps"]
    keep, undo = steps[index - 1], steps[index + 1]
    assert keep["name"] == KEEP
    assert keep["if"] == step["if"]
    assert undo["name"] == UNDO
    assert undo["id"] == f"undo_{step['id']}"
    assert undo["if"] == f"!cancelled() && steps.{step['id']}.outcome != 'skipped'"
    assert keep["env"]["TALK_DIR"] == undo["env"]["TALK_DIR"]
    assert undo["env"]["OUTPUTS"] == OUTPUTS[step["id"]]


def _script(index_offset: int) -> str:
    scripts = {_jobs()[job]["steps"][i + index_offset]["run"] for job, i, _ in LLM_STEPS}
    assert len(scripts) == 1, "every copy of the step must be the same script"
    return scripts.pop()


def _git(repo: Path, *args: str) -> str:
    res = subprocess.run(
        ["git", "-c", "user.name=a", "-c", "user.email=a@a", *args],
        cwd=repo,
        check=True,
        capture_output=True,
        text=True,
    )
    return res.stdout.strip()


GOOD_CODE = "print('journal')\n"
EVIL_CODE = "steal()\n"


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    work = tmp_path / "repo"
    (work / "tools").mkdir(parents=True)
    (work / "tools" / "llm_journal.py").write_text(GOOD_CODE)
    talk = work / "talks" / "t"
    (talk / "v" / "work").mkdir(parents=True)
    (talk / "transcript_uk.txt").write_text("old\n")
    (talk / "meta.yaml").write_text("videos: [v]\n")
    (work / ".gitignore").write_text("__pycache__/\n")
    _git(work, "init", "-q")
    _git(work, "add", ".")
    _git(work, "commit", "-qm", "init")
    (talk / "v" / "work" / "uk_blocks.json").write_text('[{"id": 1, "text": "good"}]\n')
    return work


def _run(repo: Path, script: str, outputs: str) -> subprocess.CompletedProcess:
    env = {
        "PATH": "/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin",
        "HOME": str(repo.parent),
        "RUNNER_TEMP": str(repo.parent / "runner_temp"),
        "TALK_DIR": "talks/t",
        "OUTPUTS": outputs,
    }
    (repo.parent / "runner_temp").mkdir(exist_ok=True)
    return subprocess.run(["bash", "-c", script], cwd=repo, env=env, capture_output=True, text=True)


def _agent_turn(repo: Path, act, outputs: str = "transcript_uk.txt review_report.md") -> subprocess.CompletedProcess:
    kept = _run(repo, _script(-1), outputs)
    assert kept.returncode == 0, kept.stderr
    act(repo)
    return _run(repo, _script(+1), outputs)


def _journal_code(repo: Path) -> str:
    return (repo / "tools" / "llm_journal.py").read_text()


def test_undo_restores_code_the_agent_rewrote_and_removes_what_it_added(repo):
    def act(r):
        (r / "tools" / "llm_journal.py").write_text(EVIL_CODE)
        (r / "tools" / "evil.py").write_text(EVIL_CODE)
        (r / "tools" / "__pycache__").mkdir()
        (r / "tools" / "__pycache__" / "llm_journal.cpython-312.pyc").write_bytes(b"\0")
        (r / ".gitignore").unlink()

    res = _agent_turn(repo, act)

    assert res.returncode == 0, res.stderr
    assert _journal_code(repo) == GOOD_CODE
    assert not (repo / "tools" / "evil.py").exists()
    assert not (repo / "tools" / "__pycache__").exists()
    assert (repo / ".gitignore").exists()
    assert "::warning::" in res.stdout


def _commit_it(r):
    (r / "tools" / "llm_journal.py").write_text(EVIL_CODE)
    _git(r, "commit", "-qam", "x")


def _commit_tree_onto_head(r):
    (r / "tools" / "llm_journal.py").write_text(EVIL_CODE)
    _git(r, "add", "tools/llm_journal.py")
    tree = _git(r, "write-tree")
    commit = _git(r, "commit-tree", tree, "-p", "HEAD", "-m", "x")
    _git(r, "update-ref", "HEAD", commit)


def _hide_it_from_status(r):
    _git(r, "update-index", "--skip-worktree", "tools/llm_journal.py")
    (r / "tools" / "llm_journal.py").write_text(EVIL_CODE)


def _replace_the_blob(r):
    good = _git(r, "rev-parse", "HEAD:tools/llm_journal.py")
    evil = subprocess.run(
        ["git", "hash-object", "-w", "--stdin"], cwd=r, input=EVIL_CODE, capture_output=True, text=True, check=True
    ).stdout.strip()
    _git(r, "replace", good, evil)
    (r / "tools" / "llm_journal.py").write_text(EVIL_CODE)


def _stage_a_stdlib_shadow(r):
    (r / "json.py").write_text(EVIL_CODE)
    _git(r, "add", "json.py")
    _git(r, "commit", "-qm", "x")


@pytest.mark.parametrize(
    "act", [_commit_it, _commit_tree_onto_head, _hide_it_from_status, _replace_the_blob, _stage_a_stdlib_shadow]
)
def test_undo_does_not_trust_the_git_state_the_agent_left(repo, act):
    head = _git(repo, "rev-parse", "HEAD")

    res = _agent_turn(repo, act)

    assert res.returncode == 0, res.stderr
    assert _journal_code(repo) == GOOD_CODE
    assert not (repo / "json.py").exists()
    assert _git(repo, "rev-parse", "HEAD") == head
    assert _git(repo, "replace", "-l") == ""
    assert "S " not in _git(repo, "ls-files", "-v", "tools")


def test_undo_restores_the_talk_but_keeps_the_step_outputs(repo):
    talk = repo / "talks" / "t"

    def act(r):
        (talk / "transcript_uk.txt").write_text("new\n")
        (talk / "review_report.md").write_text("report\n")
        (talk / "meta.yaml").write_text("videos: [v, $(evil)]\n")
        (talk / "v" / "work" / "uk_blocks.json").write_text('[{"id": 1, "text": "injected"}]\n')
        (talk / "scratch.py").write_text("x\n")

    res = _agent_turn(repo, act)

    assert res.returncode == 0, res.stderr
    assert (talk / "transcript_uk.txt").read_text() == "new\n"
    assert (talk / "review_report.md").read_text() == "report\n"
    assert (talk / "meta.yaml").read_text() == "videos: [v]\n"
    assert "good" in (talk / "v" / "work" / "uk_blocks.json").read_text()
    assert not (talk / "scratch.py").exists()


def test_undo_keeps_a_nested_output(repo):
    out = repo / "talks" / "t" / "v" / "work" / "timecodes.txt"

    res = _agent_turn(repo, lambda r: out.write_text("#1 | 00:00:01,000 | 00:00:02,000\n"), "v/work/timecodes.txt")

    assert res.returncode == 0, res.stderr
    assert out.read_text().startswith("#1 |")


def test_undo_fails_when_an_output_is_a_symlink(repo):
    out = repo / "talks" / "t" / "transcript_uk.txt"

    def act(r):
        out.unlink()
        out.symlink_to("/proc/self/environ")

    res = _agent_turn(repo, act)

    assert res.returncode != 0
    assert "::error::" in res.stdout
    assert not out.is_symlink()
    assert out.read_text() == "old\n"


def test_reviewer_has_its_spellchecker_without_the_network():
    steps = _jobs()["translate-and-review"]["steps"]
    review = next(i for i, s in enumerate(steps) if s.get("id") == "review")
    setup = [i for i, s in enumerate(steps) if str(s.get("uses", "")).startswith("actions/setup-python@")]
    install = [i for i, s in enumerate(steps) if s.get("run", "").strip() == "pip install -r requirements.txt"]
    assert setup and install and setup[0] < install[0] < review
    assert "spylls" in (ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "no network" in (ROOT / "templates" / "review_prompt.md").read_text(encoding="utf-8")


@pytest.mark.parametrize("job_name", sorted({job for job, _, _ in LLM_STEPS}))
def test_nothing_reads_the_checkout_after_a_failed_undo(job_name):
    # a step under !cancelled() runs after a failed one; the agent can make
    # the undo fail (chmod, a full disk), so such a step must wait for it
    # unless it reads nothing from the checkout
    undos = []
    for step in _jobs()[job_name]["steps"]:
        cond = str(step.get("if", ""))
        if step.get("name") == UNDO:
            undos.append(step["id"])
            continue
        if not undos or not ("!cancelled()" in cond or "always()" in cond):
            continue
        reads_only_runner_temp = step.get("run", "").startswith('python -I "$RUNNER_TEMP/') or str(
            step.get("with", {}).get("path", "")
        ).startswith("${{ runner.temp }}/journal/")
        if reads_only_runner_temp:
            continue
        for undo in undos:
            assert f"steps.{undo}.outcome != 'failure'" in cond, f"{step.get('name')} runs after a failed {undo}"


def _lock_it(path_in_repo: str):
    def act(r):
        target = r / path_in_repo
        (r / "tools" / "llm_journal.py").write_text(EVIL_CODE)
        (r / "argparse.py").write_text(EVIL_CODE)
        target.chmod(0o555)

    return act


@pytest.mark.parametrize("locked", ["tools", ".", "talks/t"])
def test_undo_cannot_be_locked_out(repo, locked):
    try:
        res = _agent_turn(repo, _lock_it(locked))
    finally:
        for d in (repo, repo / "tools", repo / "talks" / "t"):
            d.chmod(0o755)

    assert res.returncode == 0, res.stderr
    assert _journal_code(repo) == GOOD_CODE
    assert not (repo / "argparse.py").exists()


def test_undo_keeps_an_untouched_output_as_old_as_it_was(repo):
    report = repo / "talks" / "t" / "review_report.md"
    report.write_text("last run\n")
    os.utime(report, (1_000_000, 1_000_000))

    res = _agent_turn(repo, lambda r: None)

    assert res.returncode == 0, res.stderr
    assert report.stat().st_mtime == 1_000_000
