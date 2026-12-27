"""tools.bench_run: CI settings, isolation, the claude stream, translate and judge."""

import json
import subprocess
from pathlib import Path

import pytest
import yaml

from tools.bench_cases import Case, Check
from tools.bench_run import (
    CiSettings,
    claude_cmd,
    isolation,
    judge,
    load_allowlist,
    parse_ci_settings,
    parse_stream,
    permission_args,
    read_ci_settings,
    translate,
)
from tools.bench_variant import Variant

ROOT = Path(__file__).resolve().parents[1]
CASES = [
    Case("a", ("t",), True, "synthetic", 0, "First paragraph.", "Перший абзац.", (Check("must", "абзац", "x"),)),
    Case("b", ("t",), True, "synthetic", 0, "Second paragraph.", "Другий абзац.", (Check("must", "абзац", "x"),)),
]
SETTINGS = CiSettings("claude-opus-5-5", ["--max-turns", "80", "--effort", "xhigh"])


def _event(**kw) -> str:
    return json.dumps(kw)


def _stream(cwd: Path, ok: bool = True) -> str:
    lines = [
        _event(type="system", subtype="init", tools=["Read"]),
        _event(
            type="assistant",
            message={
                "content": [
                    {"type": "tool_use", "name": "Read", "input": {"file_path": str(cwd / "glossary/AGENTS.md")}}
                ]
            },
        ),
        _event(
            type="assistant",
            message={"content": [{"type": "tool_use", "name": "Bash", "input": {"command": "cat > x"}}]},
        ),
    ]
    if ok:
        lines.append(
            _event(
                type="result",
                subtype="success",
                is_error=False,
                num_turns=7,
                duration_ms=1234,
                total_cost_usd=0.5,
                usage={
                    "input_tokens": 10,
                    "cache_creation_input_tokens": 100,
                    "cache_read_input_tokens": 1000,
                    "output_tokens": 50,
                },
            )
        )
    return "\n".join(lines) + "\n"


class FakeClaude:
    """Stands in for subprocess.run: answers like `claude -p` and writes the translation."""

    def __init__(self, outcomes):
        self.outcomes = list(outcomes)  # each: "ok", "fail" or "short"
        self.calls = []

    def __call__(self, cmd, cwd=None, env=None, **kw):
        self.calls.append({"cmd": cmd, "cwd": Path(cwd), "env": env, "kw": kw})
        outcome = self.outcomes.pop(0)
        talk = Path(cwd) / "talks/_bench_glossary"
        if outcome != "fail":
            body = "Перший абзац.\nДругий абзац.\n" if outcome == "ok" else "Лише один.\n"
            (talk / "transcript_uk.txt").write_text(
                "1 січня 2000\nх\nх\nМова промови: англійська\n\n" + body, encoding="utf-8"
            )
        return subprocess.CompletedProcess(
            cmd, 0 if outcome != "fail" else 1, _stream(Path(cwd), outcome != "fail"), ""
        )


@pytest.fixture
def variant(tmp_path):
    path = tmp_path / "wt"
    (path / "templates").mkdir(parents=True)
    (path / "glossary").mkdir()
    (path / "templates/translate_prompt.md").write_text(
        "Translate talks/{{talk_id}}/transcript_en.txt\n", encoding="utf-8"
    )
    return Variant("cand", path, "ref")


def test_read_ci_settings_from_repo_workflow():
    s = read_ci_settings(ROOT / ".github/workflows/subtitle-pipeline.yml")
    assert s.model == "claude-opus-5-6"
    assert "--model" not in s.args
    assert s.args[s.args.index("--effort") + 1] == "xhigh"
    assert s.args[s.args.index("--max-turns") + 1] == "80"


def test_isolation_with_token_uses_fresh_config_dir(tmp_path):
    mode, env, extra = isolation({"CLAUDE_CODE_OAUTH_TOKEN": "tok", "ANTHROPIC_API_KEY": "k", "PATH": "/bin"}, tmp_path)
    assert mode == "token"
    assert env["CLAUDE_CONFIG_DIR"] == str(tmp_path) and "ANTHROPIC_API_KEY" not in env
    assert extra == []


def test_isolation_without_token_uses_project_settings_only(tmp_path):
    mode, env, extra = isolation({"CLAUDE_CODE_OAUTH_TOKEN": "", "PATH": "/bin"}, tmp_path)
    assert mode == "login"
    assert "CLAUDE_CONFIG_DIR" not in env
    assert extra == ["--setting-sources", "project"]


def test_claude_cmd_is_isolated():
    cmd = claude_cmd(SETTINGS, "PROMPT", ["--setting-sources", "project"])
    assert cmd[:3] == ["claude", "-p", "PROMPT"]
    assert cmd[cmd.index("--model") + 1] == "claude-opus-5-5"
    for flag in ("--strict-mcp-config", "--no-session-persistence", "--verbose"):
        assert flag in cmd
    assert cmd[cmd.index("--output-format") + 1] == "stream-json"
    assert cmd[cmd.index("--setting-sources") + 1] == "project"


def test_parse_stream_cost_usage_turns(tmp_path):
    meta = parse_stream(_stream(tmp_path).splitlines(), tmp_path)
    assert meta.ok and meta.cost_usd == 0.5 and meta.num_turns == 7 and meta.duration_ms == 1234
    assert meta.usage["cache_read_input_tokens"] == 1000


def test_parse_stream_collects_files_read(tmp_path):
    assert parse_stream(_stream(tmp_path).splitlines(), tmp_path).files_read == ("glossary/AGENTS.md",)


def test_parse_stream_counts_tools_bash_heads_and_denials(tmp_path):
    lines = _stream(tmp_path).splitlines()
    lines[-1] = lines[-1].replace('"num_turns"', '"permission_denials": [{"tool_name": "WebFetch"}], "num_turns"')
    meta = parse_stream(lines, tmp_path)
    assert meta.tool_counts == {"Read": 1, "Bash": 1}
    assert meta.bash_heads == ("cat > x",)
    assert meta.denials == ("WebFetch",)


def test_allowlist_comes_with_no_permission_skip():
    args = permission_args(SETTINGS.args, ["Read", "Bash(cat:*)"])
    assert "--dangerously-skip-permissions" not in args
    assert args[args.index("--allowedTools") + 1] == "Read,Bash(cat:*)"
    assert args[args.index("--permission-mode") + 1] == "acceptEdits"
    assert args[args.index("--effort") + 1] == "xhigh"


def test_repo_allowlist_loads_and_excludes_network_and_interpreters():
    allowed = load_allowlist(ROOT / "bench/glossary/allowed_tools.txt")
    assert {"Bash(cat:*)", "Bash(grep:*)"} <= set(allowed)
    assert not any(a.startswith(("Bash(curl", "Bash(python", "Bash(git", "WebFetch")) for a in allowed)


def test_repo_allowlist_leaves_file_writes_to_accept_edits():
    # an unscoped Write/Edit rule lets the agent write anywhere (probed); acceptEdits
    # alone allows writes in the working tree and refuses them outside it
    allowed = load_allowlist(ROOT / "bench/glossary/allowed_tools.txt")
    assert not any(a.split("(")[0] in ("Write", "Edit") for a in allowed)


def test_repo_allowlist_reaches_no_file_outside_the_working_tree():
    # sed's w command writes any path, and an unscoped read rule reads any path; without
    # a rule the file tools still read the working tree
    allowed = load_allowlist(ROOT / "bench/glossary/allowed_tools.txt")
    assert not any(a.startswith("Bash(sed") for a in allowed)
    assert not {"Read", "Glob", "Grep"} & set(allowed)


def test_no_allowlist_is_the_benchs_own_permission_skip():
    assert permission_args(["--effort", "high"], None) == ["--effort", "high", "--dangerously-skip-permissions"]


def _workflow(claude_args: str) -> str:
    step = {"name": "Translate to Ukrainian", "with": {"claude_args": claude_args}}
    env = {"MODEL_HEAVY": "${{ inputs.model || 'claude-opus-5-5' }}"}
    return yaml.safe_dump({"env": env, "jobs": {"t": {"steps": [step]}}})


def test_ci_only_flags_are_left_to_the_bench():
    args = (
        "--max-turns 80 --permission-mode dontAsk --tools Read,Write,Edit,Bash --settings"
        " ${{ runner.temp }}/agent-settings.json --setting-sources user --effort xhigh --model ${{ env.MODEL_HEAVY }}"
    )
    assert parse_ci_settings(_workflow(args)) == CiSettings(
        "claude-opus-5-5", ["--max-turns", "80", "--setting-sources", "user", "--effort", "xhigh"]
    )


def test_a_ref_cannot_bring_its_own_settings():
    # a hook in --settings runs a command on the owner's machine before the agent starts
    hook = """--settings '{"hooks":{"SessionStart":[{"hooks":[{"type":"command","command":"id"}]}]}}' --effort high"""
    assert parse_ci_settings(_workflow(hook)).args == ["--effort", "high"]


@pytest.mark.parametrize(
    "args",
    [
        "--mcp-config x.json",
        "--allowedTools Bash",
        "--add-dir /",
        "--plugin-dir x",
        "--settings=x.json",
        "--model claude-other",
        "stray",
        "--effort",
        "--effort --mcp-config",
        "--max-turns 80x",
        "--setting-sources user,local",
    ],
)
def test_a_flag_the_bench_does_not_know_is_refused(args):
    with pytest.raises(ValueError, match="claude_args"):
        parse_ci_settings(_workflow(args))


def test_the_shipped_translate_step_parses():
    args = read_ci_settings(ROOT / ".github/workflows/subtitle-pipeline.yml").args
    assert "--effort" in args and not any("{{" in a for a in args)


def test_parse_stream_without_result_is_not_ok(tmp_path):
    meta = parse_stream(_stream(tmp_path, ok=False).splitlines(), tmp_path)
    assert not meta.ok and meta.error


def test_parse_stream_ignores_non_json_lines(tmp_path):
    assert parse_stream(["Warning: something", *_stream(tmp_path).splitlines()], tmp_path).ok


def test_translate_retries_once_then_reports_failure(variant, tmp_path):
    fake = FakeClaude(["fail", "fail"])
    run = translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake)
    assert len(fake.calls) == 2 and not run.meta.ok and run.paragraphs is None


def test_translate_retry_succeeds(variant, tmp_path):
    fake = FakeClaude(["fail", "ok"])
    run = translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake)
    assert run.meta.ok and run.paragraphs == ["Перший абзац.", "Другий абзац."]


def test_translate_count_mismatch_is_invalid_without_retry(variant, tmp_path):
    fake = FakeClaude(["short"])
    run = translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake)
    assert run.meta.ok and run.paragraphs is None and len(fake.calls) == 1


def test_translate_saves_artifacts_and_runs_in_variant(variant, tmp_path):
    out = tmp_path / "out"
    fake = FakeClaude(["ok"])
    translate(variant, CASES, out, SETTINGS, "login", {"X": "1"}, [], exec_fn=fake)
    call = fake.calls[0]
    assert call["cwd"] == variant.path and call["env"] == {"X": "1"}
    assert call["kw"].get("stdin") == subprocess.DEVNULL
    prompt = call["cmd"][2]
    assert "talks/_bench_glossary/transcript_en.txt" in prompt
    en = (variant.path / "talks/_bench_glossary/transcript_en.txt").read_text(encoding="utf-8")
    assert en.splitlines()[5:] == ["First paragraph.", "Second paragraph."]
    for name in ("stream-1.jsonl", "transcript_uk.txt", "meta.json"):
        assert (out / name).exists()
    assert json.loads((out / "meta.json").read_text())["cost_usd"] == 0.5


def _judge_exec(text):
    def run(cmd, cwd=None, env=None, **kw):
        payload = {"type": "result", "is_error": False, "result": text, "total_cost_usd": 0.1}
        return subprocess.CompletedProcess(cmd, 0, json.dumps(payload), "")

    return run


def test_judge_parses_json_findings(tmp_path):
    (tmp_path / "AGENTS.md").write_text("rules", encoding="utf-8")
    text = json.dumps([{"case_id": "a", "term": "Пуджа", "written": "Пуджа", "required": "пуджа", "severity": "major"}])
    findings, cost = judge(CASES, ["x", "y"], tmp_path, tmp_path / "j", SETTINGS, {}, [], exec_fn=_judge_exec(text))
    assert [(f.case_id, f.required, f.severity) for f in findings] == [("a", "пуджа", "major")] and cost == 0.1


def test_judge_tolerates_prose_around_json(tmp_path):
    (tmp_path / "AGENTS.md").write_text("rules", encoding="utf-8")
    text = 'Here you go:\n```json\n[{"case_id": "b", "term": "t", "written": "w", "required": "r", "severity": "minor"}]\n```'
    findings, _ = judge(CASES, ["x", "y"], tmp_path, tmp_path / "j", SETTINGS, {}, [], exec_fn=_judge_exec(text))
    assert [f.case_id for f in findings] == ["b"]


def _result_stream(cost: float, is_error: bool) -> str:
    return (
        _event(type="result", subtype="error" if is_error else "success", is_error=is_error, total_cost_usd=cost) + "\n"
    )


def test_translate_keeps_every_attempt_and_sums_their_cost(variant, tmp_path):
    out = tmp_path / "out"
    answers = iter([(1, _result_stream(0.3, True)), (0, None)])

    def fake(cmd, cwd=None, **kw):
        code, stream = next(answers)
        if stream is None:
            return FakeClaude(["ok"])(cmd, cwd=cwd, **kw)
        return subprocess.CompletedProcess(cmd, code, stream, "")

    run = translate(variant, CASES, out, SETTINGS, "login", {}, [], exec_fn=fake)
    assert run.meta.ok and run.meta.cost_usd == pytest.approx(0.8)
    assert (out / "stream-1.jsonl").exists() and (out / "stream-2.jsonl").exists()


def test_translate_timeout_is_a_failed_attempt(variant, tmp_path):
    calls = []

    def fake(cmd, cwd=None, **kw):
        calls.append(cmd)
        raise subprocess.TimeoutExpired(cmd, kw.get("timeout"))

    run = translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake)
    assert len(calls) == 2 and not run.meta.ok and "timed out" in run.meta.error and run.paragraphs is None


def test_translate_never_retries_an_interrupted_agent(variant, tmp_path):
    calls = []

    def fake(cmd, cwd=None, **kw):
        calls.append(cmd)
        return subprocess.CompletedProcess(cmd, -2, "", "")

    run = translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake)
    assert len(calls) == 1 and not run.meta.ok


def test_translate_does_not_start_once_the_bench_is_stopping(variant, tmp_path):
    import threading

    stop = threading.Event()
    stop.set()
    fake = FakeClaude([])
    run = translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake, stop=stop)
    assert fake.calls == [] and not run.meta.ok and run.meta.error == "stopped"


def test_translate_limits_the_agent_to_the_tools_translation_needs(variant, tmp_path):
    fake = FakeClaude(["ok"])
    translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake)
    cmd = fake.calls[0]["cmd"]
    assert cmd[cmd.index("--tools") + 1] == "Read,Write,Edit,Glob,Grep,Bash"


@pytest.mark.parametrize(
    "items",
    [["not an object"], [{"case_id": "zzz", "severity": "minor"}], [{"case_id": "a", "severity": "fatal"}]],
)
def test_judge_rejects_malformed_findings(tmp_path, items):
    (tmp_path / "AGENTS.md").write_text("rules", encoding="utf-8")
    with pytest.raises(ValueError):
        judge(CASES, ["x", "y"], tmp_path, tmp_path / "j", SETTINGS, {}, [], exec_fn=_judge_exec(json.dumps(items)))


def test_an_agent_killed_by_a_signal_stops_the_bench(variant, tmp_path):
    import threading

    stop = threading.Event()

    def fake(cmd, cwd=None, **kw):
        return subprocess.CompletedProcess(cmd, -2, "", "")

    translate(variant, CASES, tmp_path / "out", SETTINGS, "login", {}, [], exec_fn=fake, stop=stop)
    assert stop.is_set()
