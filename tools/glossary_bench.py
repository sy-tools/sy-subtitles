"""Glossary bench: compare two glossary refs on term accuracy, context size and cost.

Runs the real translator agent (the CI translate step's prompt, model and
flags) locally on a curated set of paragraphs, once per glossary variant, and
writes a markdown report. LLM runs are local only – CI does not run LLM steps
from branches. See docs/glossary-bench-design.md and TESTING.md.

Usage:
    python -m tools.glossary_bench run --base main --candidate <ref> --mode cheap|full [--runs N] [--jobs N] [--reuse-base DIR] [--out DIR]
    python -m tools.glossary_bench report DIR
    python -m tools.glossary_bench size --base main --candidate <ref>
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

from tools.bench_cases import CASES_REL, compose_talk, load_case_ids_at, parse_cases, split_output
from tools.bench_report import ReportContext, VariantResult, render_report, size_rows
from tools.bench_run import (
    SOURCES,
    CiSettings,
    RunMeta,
    agent_args,
    isolation,
    judge,
    load_allowlist,
    parse_ci_settings,
    parse_findings,
    permission_args,
    translate,
)
from tools.bench_score import classify, score_run
from tools.bench_variant import TEMPLATE_REL, FileSize, fingerprint, glossary_size, materialize, prompt_files

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW_REL = ".github/workflows/subtitle-pipeline.yml"
ALLOWLIST_REL = "bench/glossary/allowed_tools.txt"
SIDES = ("base", "candidate")
EXEC = subprocess.run  # tests swap in a fake `claude`


def _cases_text(repo: Path, ref: str) -> tuple[str, str]:
    proc = subprocess.run(["git", "-C", str(repo), "show", f"{ref}:{CASES_REL}"], capture_output=True, text=True)
    if proc.returncode == 0:
        return proc.stdout, "ref"
    return (repo / CASES_REL).read_text(encoding="utf-8"), "bench"


def _ref_settings(repo: Path, ref: str, allowed: list[str] | None) -> CiSettings:
    # a pipeline change is a variant like a glossary change: the ref's own translate step,
    # as the prompt is the ref's own
    proc = subprocess.run(["git", "-C", str(repo), "show", f"{ref}:{WORKFLOW_REL}"], capture_output=True, text=True)
    text = proc.stdout if proc.returncode == 0 else (repo / WORKFLOW_REL).read_text(encoding="utf-8")
    s = parse_ci_settings(text)
    return CiSettings(s.model, permission_args(s.args, allowed))


def _run_one_task(repo, ref, side, n, cases, out, settings, judge_settings, env_base, mode, stop, publish) -> None:
    # each run owns its directory, temp worktree, config dir and info; only publish() touches shared state
    if stop.is_set():
        return
    run_dir = out / side / f"run-{n}"
    info: dict = {"ref": ref}
    try:
        _one_run(repo, ref, cases, run_dir, settings, judge_settings, env_base, mode, stop, info)
    except Exception as exc:  # one broken run must not throw away the paid ones
        _record_crash(run_dir, exc)
    publish(side, info)


def _one_run(repo, ref, cases, run_dir, settings, judge_settings, env_base, mode, stop, info) -> None:
    with tempfile.TemporaryDirectory(prefix="glossary-bench-config-") as cfg:
        iso_mode, env, extra = isolation(env_base, Path(cfg))
        info["isolation"] = iso_mode
        agent = CiSettings(settings.model, agent_args(settings.args, iso_mode))
        # the ref's own source list replaces the isolation's, never adds a second one
        agent_extra = _without(extra, SOURCES) if SOURCES in agent.args and SOURCES in extra else extra
        with materialize(repo, ref) as variant:
            info.update(
                prompt_from=variant.prompt_from,
                sizes={k: asdict(v) for k, v in glossary_size(variant.path / "glossary").items()},
                loaded=sorted(_loaded(variant)),
            )
            tr = translate(variant, cases, run_dir, agent, iso_mode, env, agent_extra, exec_fn=EXEC, stop=stop)
            if mode == "full" and tr.paragraphs is not None and not stop.is_set():
                try:
                    judge(
                        cases,
                        tr.paragraphs,
                        variant.path / "glossary",
                        run_dir,
                        judge_settings,
                        env,
                        extra,
                        exec_fn=EXEC,
                    )
                except Exception as exc:
                    (run_dir / "judge_error.txt").write_text(f"{type(exc).__name__}: {exc}", encoding="utf-8")


def _without(args: list[str], flag: str) -> list[str]:
    i = args.index(flag)
    return [*args[:i], *args[i + 2 :]]


def _record_crash(run_dir: Path, exc: Exception) -> None:
    run_dir.mkdir(parents=True, exist_ok=True)
    meta = {**asdict(RunMeta(False, error=f"{type(exc).__name__}: {exc}"[:500])), "valid": False}
    (run_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
    (run_dir / "transcript_uk.txt").write_text("", encoding="utf-8")


def _json_or_empty(path: Path) -> dict:
    try:
        data = json.loads(path.read_text(encoding="utf-8") or "{}")
    except json.JSONDecodeError:
        return {}
    return data if isinstance(data, dict) else {}


def _run_cost(run_dir: Path) -> float:
    meta, judge = run_dir / "meta.json", run_dir / "judge.json"
    cost = _json_or_empty(meta).get("cost_usd") or 0 if meta.exists() else 0
    return cost + (_json_or_empty(judge).get("total_cost_usd") or 0 if judge.exists() else 0)


def _load_variant(out: Path, side: str, info: dict, cases) -> VariantResult:
    runs, metas, findings, judge_errors, judge_cost = [], [], [], [], 0.0
    for run_dir in sorted((out / side).glob("run-*"), key=lambda p: int(p.name.split("-")[1])):
        meta_raw = json.loads((run_dir / "meta.json").read_text(encoding="utf-8"))
        fields = {k: meta_raw[k] for k in RunMeta.__dataclass_fields__ if k in meta_raw}
        for key in ("files_read", "bash_heads", "denials"):
            fields[key] = tuple(fields.get(key, ()))
        metas.append(RunMeta(**fields))
        text = (run_dir / "transcript_uk.txt").read_text(encoding="utf-8")
        runs.append(score_run(cases, split_output(text, len(cases)) if text else None))
        judge_error, judge_file = run_dir / "judge_error.txt", run_dir / "judge.json"
        if judge_file.exists():
            judge_cost += _json_or_empty(judge_file).get("total_cost_usd") or 0
        if judge_error.exists():
            judge_errors.append(f"{run_dir.name}: {judge_error.read_text(encoding='utf-8')}")
        elif judge_file.exists():
            try:
                reply = json.loads(judge_file.read_text(encoding="utf-8"))
                findings += parse_findings(str(reply.get("result", "")), {c.id for c in cases})
            except (ValueError, AttributeError) as exc:
                judge_errors.append(f"{run_dir.name}: {exc}")
    sizes = {k: FileSize(**v) for k, v in info.get("sizes", {}).items()}
    return VariantResult(
        info["ref"],
        info.get("prompt_from", "ref"),
        runs,
        metas,
        sizes,
        findings,
        judge_cost or None,
        frozenset(info.get("loaded", ())),
        tuple(judge_errors),
    )


def write_report(out: Path) -> Path:
    ctx_raw = json.loads((out / "context.json").read_text(encoding="utf-8"))
    cases = parse_cases((out / "cases.yaml").read_text(encoding="utf-8"))
    if ctx_raw["mode"] == "cheap":
        cases = [c for c in cases if c.core]
    base, cand = (_load_variant(out, side, ctx_raw["variants"][side], cases) for side in SIDES)
    ctx = ReportContext(
        ctx_raw["base_ref"],
        ctx_raw["cand_ref"],
        ctx_raw["mode"],
        ctx_raw["isolation"],
        ctx_raw["allowlist"],
        ctx_raw["cases_from"],
        cases,
        ctx_raw["classes"],
        base,
        cand,
        tuple(ctx_raw["variants"]["base"].get("reused_from", ())),
        sum(_run_cost(out / "base" / name) for name in ctx_raw["variants"]["base"].get("reused_runs", ())),
        tuple(_agent(ctx_raw["variants"][side]) for side in SIDES),
    )
    path = out / "report.md"
    path.write_text(render_report(ctx), encoding="utf-8")
    return path


def _unknown_refs(repo: Path, refs) -> list[str]:
    return [
        ref
        for ref in refs
        if subprocess.run(
            ["git", "-C", str(repo), "rev-parse", "--verify", "--quiet", f"{ref}^{{commit}}"], capture_output=True
        ).returncode
        != 0
    ]


def _write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def _run_fingerprint(cases, mode: str, settings, iso_mode: str) -> dict:
    # everything besides the variant that shapes what the agent does; the checks are not in it,
    # since saved translations are rescored by whatever the checks are now
    return {
        "talk": hashlib.sha256(compose_talk(cases).encode("utf-8")).hexdigest(),
        "mode": mode,
        "model": settings.model,
        "args": list(settings.args),
        "isolation": iso_mode,
    }


def _variant_entry(ref: str, variant_fp: dict, run_fp: dict) -> dict:
    return {"ref": ref, "fingerprint": variant_fp, "run_fingerprint": run_fp}


def _agent(variant: dict) -> str:
    fp = variant.get("run_fingerprint")
    return " ".join([fp["model"], *fp["args"]]) if fp else ""


def _reusable_runs(dirs, run_fp: dict, variant_fp: dict) -> tuple[list[Path], dict]:
    """Finished runs of an identical variant in earlier results dirs, and that variant's info."""
    found, info = [], {}
    for d in dirs:
        ctx = _json_or_empty(Path(d) / "context.json")
        for side in SIDES:
            v = ctx.get("variants", {}).get(side, {})
            if v.get("fingerprint") != variant_fp or v.get("run_fingerprint", ctx.get("fingerprint")) != run_fp:
                continue
            info = info or v
            runs = sorted((Path(d) / side).glob("run-*"), key=lambda p: int(p.name.split("-")[1]))
            found += [r for r in runs if _json_or_empty(r / "meta.json").get("ok")]
    return found, info


def cmd_run(args) -> int:
    repo = Path(args.repo).resolve()
    unknown = _unknown_refs(repo, (args.base, args.candidate))
    if unknown:
        print(f"unknown ref: {', '.join(unknown)}", file=sys.stderr)
        return 2
    allowed = None if args.no_allowlist else load_allowlist(repo / ALLOWLIST_REL)
    # the judge is the bench's own, the same for both sides whatever each side's agent runs with
    refs = {"base": args.base, "candidate": args.candidate}
    try:
        head = parse_ci_settings((repo / WORKFLOW_REL).read_text(encoding="utf-8"))
        settings = {side: _ref_settings(repo, refs[side], allowed) for side in SIDES}
    except ValueError as exc:
        print(exc, file=sys.stderr)
        return 2
    text, cases_from = _cases_text(repo, args.candidate)
    cases = parse_cases(text)
    if args.mode == "cheap":
        cases = [c for c in cases if c.core]
        args.runs = 1
    if not cases:
        print("no cases to run", file=sys.stderr)
        return 1
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    out = Path(args.out) if args.out else repo / "bench" / "results" / f"{stamp}-{args.mode}"
    out.mkdir(parents=True, exist_ok=True)
    (out / "cases.yaml").write_text(text, encoding="utf-8")
    env_base = dict(os.environ)
    fps = {side: fingerprint(repo, refs[side]) for side in SIDES}
    iso_mode = isolation(env_base, out)[0]
    run_fps = {side: _run_fingerprint(cases, args.mode, settings[side], iso_mode) for side in SIDES}
    reused, reused_info = _reusable_runs(args.reuse_base or (), run_fps["base"], fps["base"])
    if args.reuse_base and not reused:
        print("no reusable base runs: glossary, prompt, talk or agent settings differ", file=sys.stderr)
        return 2
    reused = reused[: args.runs]
    # everything a rescore needs is on disk before the first paid call, and kept current after each run
    context = {
        "base_ref": args.base,
        "cand_ref": args.candidate,
        "mode": args.mode,
        "isolation": isolation(env_base, out)[0],
        "allowlist": allowed is not None,
        "cases_from": cases_from,
        "classes": classify(cases, load_case_ids_at(repo, args.base)),
        "model": head.model,
        "variants": {side: _variant_entry(refs[side], fps[side], run_fps[side]) for side in SIDES},
    }
    if reused:
        context["variants"]["base"] = {
            **{k: v for k, v in reused_info.items() if k in ("isolation", "prompt_from", "sizes", "loaded")},
            **_variant_entry(args.base, fps["base"], run_fps["base"]),
            "reused_from": [str(d) for d in args.reuse_base],
            "reused_runs": [f"run-{n}" for n in range(1, len(reused) + 1)],
        }
        for n, src in enumerate(reused, 1):
            shutil.copytree(src, out / "base" / f"run-{n}")
    _write_json(out / "context.json", context)
    lock, stop = threading.Lock(), threading.Event()

    def publish(side: str, info: dict) -> None:
        with lock:
            context["variants"][side].update(info)
            _write_json(out / "context.json", context)

    interrupted = False
    # every run starts at once unless --jobs caps it; base and candidate interleave so a cap or a stop
    # leaves both sides with the same number of runs
    tasks = [(side, n) for n in range(1, args.runs + 1) for side in SIDES if side != "base" or n > len(reused)]
    with ThreadPoolExecutor(max_workers=args.jobs or len(tasks)) as pool:
        futures = [
            pool.submit(
                _run_one_task,
                repo,
                refs[side],
                side,
                n,
                cases,
                out,
                settings[side],
                head,
                env_base,
                args.mode,
                stop,
                publish,
            )
            for side, n in tasks
        ]
        try:
            while wait(futures, timeout=0.5).not_done:
                pass
        except KeyboardInterrupt:
            # the agents got the same SIGINT; stop() keeps the threads from retrying or starting new runs
            stop.set()
            interrupted = True
            wait(futures)
    path = write_report(out)
    paid_earlier = {out / "base" / name for name in context["variants"]["base"].get("reused_runs", ())}
    cost = sum(_run_cost(d) for d in out.glob("*/run-*") if d not in paid_earlier)
    print(
        f"report: {path}\ncost: ${cost:.2f}"
        + ("\nstopped: the report covers the runs that finished" if interrupted else "")
    )
    return 130 if interrupted else 0


def cmd_report(args) -> int:
    print(f"report: {write_report(Path(args.dir))}")
    return 0


def _loaded(variant) -> set[str]:
    return prompt_files((variant.path / TEMPLATE_REL).read_text(encoding="utf-8"))


def cmd_size(args) -> int:
    repo = Path(args.repo).resolve()
    sizes, loaded = {}, {}
    for side, ref in (("base", args.base), ("candidate", args.candidate)):
        with materialize(repo, ref) as variant:
            sizes[side] = glossary_size(variant.path / "glossary")
            loaded[side] = _loaded(variant)
    print("\n".join(size_rows(sizes["base"], sizes["candidate"], loaded["base"], loaded["candidate"])))
    return 0


def _positive_int(text: str) -> int:
    value = int(text)
    if value < 1:
        raise argparse.ArgumentTypeError(f"must be at least 1, got {value}")
    return value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Compare two glossary refs with the real translator agent (local only)."
    )
    parser.add_argument("--repo", default=str(ROOT), help="repository the refs belong to (default: this checkout)")
    sub = parser.add_subparsers(dest="cmd", required=True)
    run = sub.add_parser("run", help="translate the cases under both glossary variants and report")
    run.add_argument("--base", required=True)
    run.add_argument("--candidate", required=True)
    run.add_argument("--mode", choices=("cheap", "full"), default="cheap")
    run.add_argument("--runs", type=int, default=3, help="runs per variant in full mode (cheap: always 1)")
    run.add_argument(
        "--jobs", type=_positive_int, help="agents in flight at once (default: every run of both variants at once)"
    )
    run.add_argument("--out", help="results dir (default: bench/results/<timestamp>-<mode>)")
    run.add_argument(
        "--no-allowlist",
        action="store_true",
        help="skip permission checks: the agent may run any command on this machine",
    )
    run.add_argument(
        "--reuse-base",
        action="append",
        metavar="DIR",
        help="take up to --runs finished base runs from an earlier results dir whose variant, talk and agent"
        " settings are identical (repeatable); the rest of the base runs are made as usual",
    )
    run.set_defaults(func=cmd_run)
    rep = sub.add_parser("report", help="rescore saved runs and rewrite report.md")
    rep.add_argument("dir")
    rep.set_defaults(func=cmd_report)
    size = sub.add_parser("size", help="glossary size per file for both refs (no LLM)")
    size.add_argument("--base", required=True)
    size.add_argument("--candidate", required=True)
    size.set_defaults(func=cmd_size)
    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
