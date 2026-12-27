"""Glossary bench runner: the real translator agent, isolated, via `claude -p`.

The model, effort, turn limit and setting sources come from the CI translate
step; every other flag is the bench's own, because that step is read from the
ref under test, which may be anyone's branch. Isolation:
- with ``CLAUDE_CODE_OAUTH_TOKEN`` set: a fresh, empty ``CLAUDE_CONFIG_DIR``,
  like a CI runner;
- without it: the owner's login, project settings only (no user hooks,
  plugins or MCP), and the report says so.

Instead of CI's sandbox the bench passes an allowlist
and a fixed toolset, so an agent on the owner's machine gets the file tools and
the shell commands translation needs, nothing that spawns agents, schedules or
reaches the network. See docs/glossary-bench-design.md.
"""

from __future__ import annotations

import json
import re
import shlex
import subprocess
import threading
from collections import Counter
from collections.abc import Callable, Iterable, Mapping
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Literal

import yaml

from tools.bench_cases import Case, compose_talk, split_output
from tools.bench_variant import TEMPLATE_REL, Variant
from tools.render_prompt import render

BENCH_TALK = "_bench_glossary"
JUDGE_PROMPT = Path(__file__).resolve().parents[1] / "bench" / "glossary" / "judge_prompt.md"
TRANSLATE_STEP = "Translate to Ukrainian"
SKIP = "--dangerously-skip-permissions"
SOURCES = "--setting-sources"
TRANSLATE_TOOLS = "Read,Write,Edit,Glob,Grep,Bash"
# The ref under test supplies these, by value. Any other flag of its translate step is
# either the bench's own to set or refused: --settings or --mcp-config from a ref would
# run that ref's commands on the owner's machine.
REF_FLAGS = {
    "--max-turns": re.compile(r"\d{1,4}"),
    "--effort": re.compile(r"low|medium|high|xhigh|max"),
    SOURCES: re.compile(r"(user|project)(,(user|project))*"),
}
CI_ONLY_FLAGS = ("--settings", "--permission-mode", "--tools")
Exec = Callable[..., subprocess.CompletedProcess]


@dataclass(frozen=True)
class CiSettings:
    model: str
    args: list[str]


@dataclass(frozen=True)
class RunMeta:
    ok: bool
    cost_usd: float | None = None
    usage: dict = field(default_factory=dict)
    num_turns: int | None = None
    duration_ms: int | None = None
    files_read: tuple[str, ...] = ()
    tool_counts: dict = field(default_factory=dict)
    bash_heads: tuple[str, ...] = ()
    denials: tuple[str, ...] = ()
    error: str | None = None


@dataclass(frozen=True)
class TranslateRun:
    meta: RunMeta
    paragraphs: list[str] | None
    raw_output: str


@dataclass(frozen=True)
class Finding:
    case_id: str
    term: str
    written: str
    required: str
    severity: Literal["minor", "major"]


def read_ci_settings(workflow: Path) -> CiSettings:
    return parse_ci_settings(Path(workflow).read_text(encoding="utf-8"))


def parse_ci_settings(text: str) -> CiSettings:
    wf = yaml.safe_load(text)
    default = re.search(r"'(claude-[^']+)'", str(wf.get("env", {}).get("MODEL_HEAVY", "")))
    if not default:
        raise ValueError("MODEL_HEAVY has no default model literal")
    for job in wf["jobs"].values():
        for step in job.get("steps", []):
            if step.get("name") == TRANSLATE_STEP:
                raw = re.sub(r"--model\s+\$\{\{[^}]*\}\}", "", step["with"]["claude_args"])
                return CiSettings(default.group(1), _ref_args(raw))
    raise ValueError(f"step {TRANSLATE_STEP!r} not found")


def _ref_args(raw: str) -> list[str]:
    # an expression holds spaces: left in place it would split into stray arguments
    args = iter(shlex.split(re.sub(r"\$\{\{[^}]*\}\}", "EXPR", raw)))
    kept = []
    for flag in args:
        if flag == SKIP:
            continue
        if flag not in REF_FLAGS and flag not in CI_ONLY_FLAGS:
            raise ValueError(f"claude_args of {TRANSLATE_STEP!r}: the bench does not take {flag!r} from a ref")
        value = next(args, "")
        if flag in CI_ONLY_FLAGS:
            continue
        if not REF_FLAGS[flag].fullmatch(value):
            raise ValueError(f"claude_args of {TRANSLATE_STEP!r}: bad value for {flag}: {value!r}")
        kept += [flag, value]
    return kept


def permission_args(args: list[str], allowed: list[str] | None) -> list[str]:
    """The ref's args with the bench's own permission flags."""
    if allowed is None:
        return [*args, SKIP]
    # acceptEdits lets the agent write inside its working tree (the prompt writes
    # the translation with a bash heredoc); everything off the list is denied.
    return [*args, "--permission-mode", "acceptEdits", "--allowedTools", ",".join(allowed)]


def load_allowlist(path: Path) -> list[str]:
    lines = Path(path).read_text(encoding="utf-8").splitlines()
    return [ln.strip() for ln in lines if ln.strip() and not ln.lstrip().startswith("#")]


def isolation(env: Mapping[str, str], config_dir: Path) -> tuple[Literal["token", "login"], dict[str, str], list[str]]:
    """How the agent is cut off from the owner's own Claude setup."""
    out = {k: v for k, v in env.items() if k != "ANTHROPIC_API_KEY"}
    if env.get("CLAUDE_CODE_OAUTH_TOKEN"):
        out["CLAUDE_CONFIG_DIR"] = str(config_dir)
        return "token", out, []
    out.pop("CLAUDE_CONFIG_DIR", None)
    return "login", out, [SOURCES, "project"]


def agent_args(ci_args: list[str], iso_mode: str) -> list[str]:
    """The CI translate args as this isolation can run them.

    In CI the user source is an empty runner home; with the owner's login it is the owner's
    own setup, so a CI source list keeps only its project source there.
    """
    if iso_mode != "login" or SOURCES not in ci_args:
        return list(ci_args)
    i = ci_args.index(SOURCES)
    kept = ",".join(s for s in ci_args[i + 1].split(",") if s == "project")
    return [*ci_args[:i], SOURCES, kept, *ci_args[i + 2 :]]


def claude_cmd(settings: CiSettings, prompt: str, extra: list[str], output: str = "stream-json") -> list[str]:
    cmd = ["claude", "-p", prompt, *settings.args, "--model", settings.model, "--output-format", output]
    if output == "stream-json":
        cmd.append("--verbose")
    return [*cmd, "--strict-mcp-config", "--no-session-persistence", *extra]


def _rel(path: str, cwd: Path) -> str:
    try:
        return str(Path(path).resolve().relative_to(Path(cwd).resolve()))
    except ValueError:
        return path


def parse_stream(lines: Iterable[str], cwd: Path) -> RunMeta:
    files, heads, tools, result = [], [], Counter(), None
    for line in lines:
        try:
            event = json.loads(line)
        except (json.JSONDecodeError, TypeError):
            continue
        if event.get("type") == "assistant":
            for item in event.get("message", {}).get("content", []):
                if item.get("type") != "tool_use":
                    continue
                tools[item["name"]] += 1
                inp = item.get("input", {})
                if item["name"] == "Read" and "file_path" in inp:
                    files.append(_rel(inp["file_path"], cwd))
                if item["name"] == "Bash":
                    first = inp.get("command", "").strip().split("\n")[0]
                    heads.append(" ".join(first.split()[:3]))
        elif event.get("type") == "result":
            result = event
    common = dict(files_read=tuple(dict.fromkeys(files)), tool_counts=dict(tools), bash_heads=tuple(heads))
    if result is None:
        return RunMeta(False, error="no result event in the stream", **common)
    denials = tuple(d.get("tool_name", "?") for d in result.get("permission_denials") or [])
    return RunMeta(
        ok=not result.get("is_error", False),
        cost_usd=result.get("total_cost_usd"),
        usage=result.get("usage") or {},
        num_turns=result.get("num_turns"),
        duration_ms=result.get("duration_ms"),
        denials=denials,
        error=str(result.get("result"))[:500] if result.get("is_error") else None,
        **common,
    )


def _attempt(exec_fn: Exec, cmd: list[str], cwd: Path, env: Mapping[str, str], timeout: int):
    try:
        proc = exec_fn(
            cmd, cwd=cwd, env=dict(env), stdin=subprocess.DEVNULL, capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired as exc:
        out = exc.stdout.decode() if isinstance(exc.stdout, bytes) else exc.stdout or ""
        return out, RunMeta(False, error=f"timed out after {timeout} s"), None
    meta = parse_stream((proc.stdout or "").splitlines(), cwd)
    if proc.returncode != 0 and meta.ok:
        meta = RunMeta(
            **{**asdict(meta), "ok": False, "error": f"exit {proc.returncode}: {(proc.stderr or '')[-300:]}"}
        )
    return proc.stdout or "", meta, proc.returncode


def translate(
    variant: Variant,
    cases: list[Case],
    out_dir: Path,
    settings: CiSettings,
    mode: str,
    env: Mapping[str, str],
    extra: list[str],
    *,
    exec_fn: Exec = subprocess.run,
    retries: int = 1,
    timeout: int = 3600,
    stop: threading.Event | None = None,
) -> TranslateRun:
    talk = variant.path / "talks" / BENCH_TALK
    talk.mkdir(parents=True, exist_ok=True)
    (talk / "transcript_en.txt").write_text(compose_talk(cases), encoding="utf-8")
    prompt = render((variant.path / TEMPLATE_REL).read_text(encoding="utf-8"), BENCH_TALK)
    out_dir.mkdir(parents=True, exist_ok=True)
    uk = talk / "transcript_uk.txt"
    cmd = claude_cmd(settings, prompt, [*extra, "--tools", TRANSLATE_TOOLS])
    meta, cost = RunMeta(False, error="stopped"), 0.0
    for n in range(1, retries + 2):
        if stop is not None and stop.is_set():
            break
        uk.unlink(missing_ok=True)
        stream, meta, code = _attempt(exec_fn, cmd, variant.path, env, timeout)
        (out_dir / f"stream-{n}.jsonl").write_text(stream, encoding="utf-8")
        cost += meta.cost_usd or 0
        if meta.ok:
            break
        if code is not None and code < 0:
            # a signal: Ctrl-C reaches the agents before the bench's main thread sees it
            if stop is not None:
                stop.set()
            break
    meta = RunMeta(**{**asdict(meta), "cost_usd": cost or meta.cost_usd})
    raw = uk.read_text(encoding="utf-8") if meta.ok and uk.exists() else ""
    (out_dir / "transcript_uk.txt").write_text(raw, encoding="utf-8")
    paragraphs = split_output(raw, len(cases)) if raw else None
    (out_dir / "meta.json").write_text(
        json.dumps(
            {**asdict(meta), "mode": mode, "prompt_from": variant.prompt_from, "valid": paragraphs is not None},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    return TranslateRun(meta, paragraphs, raw)


def _judge_payload(cases: list[Case], paragraphs: list[str]) -> str:
    rows = [
        {"case_id": c.id, "en": c.en, "reference_uk": c.reference_uk, "output_uk": p}
        for c, p in zip(cases, paragraphs, strict=True)
    ]
    return json.dumps(rows, ensure_ascii=False, indent=1)


def _json_array(text: str) -> list:
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end <= start:
        raise ValueError("judge reply has no JSON array")
    return json.loads(text[start : end + 1])


def judge(
    cases: list[Case],
    paragraphs: list[str],
    glossary_dir: Path,
    out_dir: Path,
    settings: CiSettings,
    env: Mapping[str, str],
    extra: list[str],
    *,
    exec_fn: Exec = subprocess.run,
    timeout: int = 1800,
) -> tuple[list[Finding], float | None]:
    """Term errors in a variant's output, judged against that variant's own rules."""
    template = JUDGE_PROMPT.read_text(encoding="utf-8")
    prompt = template.replace("{{rules}}", (Path(glossary_dir) / "AGENTS.md").read_text(encoding="utf-8")).replace(
        "{{cases}}", _judge_payload(cases, paragraphs)
    )
    judge_settings = CiSettings(settings.model, ["--max-turns", "3", "--tools", ""])
    proc = exec_fn(
        claude_cmd(judge_settings, prompt, extra, output="json"),
        cwd=out_dir.parent if out_dir.parent.exists() else None,
        env=dict(env),
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "judge.json").write_text(proc.stdout or "", encoding="utf-8")
    reply = json.loads(proc.stdout)
    return parse_findings(str(reply.get("result", "")), {c.id for c in cases}), reply.get("total_cost_usd")


def parse_findings(text: str, case_ids: set[str]) -> list[Finding]:
    """The judge's JSON array; anything malformed fails loudly rather than reading as "no findings"."""
    findings = []
    for i, f in enumerate(_json_array(text)):
        if not isinstance(f, dict) or f.get("case_id") not in case_ids:
            raise ValueError(f"judge finding {i} names no known case: {f!r}"[:300])
        severity = f.get("severity", "minor")
        if severity not in ("minor", "major"):
            raise ValueError(f"judge finding {i} has severity {severity!r}")
        findings.append(
            Finding(
                str(f["case_id"]),
                str(f.get("term", "")),
                str(f.get("written", "")),
                str(f.get("required", "")),
                severity,
            )
        )
    return findings
