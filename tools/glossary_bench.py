"""Glossary bench: compare two glossary refs on term accuracy, context size and cost.

Runs the real translator agent (the CI translate step's prompt, model and
flags) locally on a curated set of paragraphs, once per glossary variant, and
writes a markdown report. LLM runs are local only – CI does not run LLM steps
from branches. See docs/glossary-bench-design.md and TESTING.md.

Usage:
    python -m tools.glossary_bench run --base main --candidate <ref> --mode cheap|full [--runs N] [--out DIR]
    python -m tools.glossary_bench report DIR
    python -m tools.glossary_bench size --base main --candidate <ref>
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

from tools.bench_cases import CASES_REL, load_case_ids_at, parse_cases, split_output
from tools.bench_report import ReportContext, VariantResult, render_report
from tools.bench_run import (
    Finding,
    RunMeta,
    _json_array,
    isolation,
    judge,
    load_allowlist,
    permission_args,
    read_ci_settings,
    translate,
)
from tools.bench_score import classify, score_run
from tools.bench_variant import FileSize, glossary_size, materialize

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


def _run_variant(repo, ref, side, cases, out, args, settings, env_base, mode) -> dict:
    info: dict = {"ref": ref}
    for n in range(1, args.runs + 1):
        run_dir = out / side / f"run-{n}"
        with tempfile.TemporaryDirectory(prefix="glossary-bench-config-") as cfg:
            iso_mode, env, extra = isolation(env_base, Path(cfg))
            with materialize(repo, ref) as variant:
                info.update(
                    prompt_from=variant.prompt_from,
                    sizes={k: asdict(v) for k, v in glossary_size(variant.path / "glossary").items()},
                )
                tr = translate(variant, cases, run_dir, settings, iso_mode, env, extra, exec_fn=EXEC)
                if mode == "full" and tr.paragraphs is not None:
                    try:
                        judge(
                            cases, tr.paragraphs, variant.path / "glossary", run_dir, settings, env, extra, exec_fn=EXEC
                        )
                    except (ValueError, json.JSONDecodeError) as exc:
                        (run_dir / "judge_error.txt").write_text(str(exc), encoding="utf-8")
        info["isolation"] = iso_mode
    return info


def _load_variant(out: Path, side: str, info: dict, cases) -> VariantResult:
    runs, metas, findings, judge_cost = [], [], [], 0.0
    for run_dir in sorted((out / side).glob("run-*"), key=lambda p: int(p.name.split("-")[1])):
        meta_raw = json.loads((run_dir / "meta.json").read_text(encoding="utf-8"))
        fields = {k: meta_raw[k] for k in RunMeta.__dataclass_fields__ if k in meta_raw}
        for key in ("files_read", "bash_heads", "denials"):
            fields[key] = tuple(fields.get(key, ()))
        metas.append(RunMeta(**fields))
        text = (run_dir / "transcript_uk.txt").read_text(encoding="utf-8")
        runs.append(score_run(cases, split_output(text, len(cases)) if text else None))
        judge_file = run_dir / "judge.json"
        if judge_file.exists():
            try:
                reply = json.loads(judge_file.read_text(encoding="utf-8"))
                judge_cost += reply.get("total_cost_usd") or 0
                for f in _json_array(str(reply.get("result", ""))):
                    findings.append(
                        Finding(
                            str(f["case_id"]),
                            str(f.get("term", "")),
                            str(f.get("written", "")),
                            str(f.get("required", "")),
                            f.get("severity", "minor"),
                        )
                    )
            except (ValueError, json.JSONDecodeError, KeyError):
                pass
    sizes = {k: FileSize(**v) for k, v in info.get("sizes", {}).items()}
    return VariantResult(info["ref"], info.get("prompt_from", "ref"), runs, metas, sizes, findings, judge_cost or None)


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
    )
    path = out / "report.md"
    path.write_text(render_report(ctx), encoding="utf-8")
    return path


def cmd_run(args) -> int:
    repo = Path(args.repo).resolve()
    settings = read_ci_settings(repo / WORKFLOW_REL)
    allowed = None if args.no_allowlist else load_allowlist(repo / ALLOWLIST_REL)
    settings = type(settings)(settings.model, permission_args(settings.args, allowed))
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
    refs = {"base": args.base, "candidate": args.candidate}
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = {
            side: pool.submit(_run_variant, repo, refs[side], side, cases, out, args, settings, env_base, args.mode)
            for side in SIDES
        }
        variants = {side: f.result() for side, f in futures.items()}
    context = {
        "base_ref": args.base,
        "cand_ref": args.candidate,
        "mode": args.mode,
        "isolation": variants["candidate"].get("isolation", "?"),
        "allowlist": allowed is not None,
        "cases_from": cases_from,
        "classes": classify(cases, load_case_ids_at(repo, args.base)),
        "model": settings.model,
        "variants": variants,
    }
    (out / "context.json").write_text(json.dumps(context, ensure_ascii=False, indent=2), encoding="utf-8")
    path = write_report(out)
    cost = sum(json.loads(p.read_text()).get("cost_usd") or 0 for p in out.glob("*/run-*/meta.json"))
    cost += sum(json.loads(p.read_text() or "{}").get("total_cost_usd") or 0 for p in out.glob("*/run-*/judge.json"))
    print(f"report: {path}\ncost: ${cost:.2f}")
    return 0


def cmd_report(args) -> int:
    print(f"report: {write_report(Path(args.dir))}")
    return 0


def cmd_size(args) -> int:
    repo = Path(args.repo).resolve()
    sizes = {}
    for side, ref in (("base", args.base), ("candidate", args.candidate)):
        with materialize(repo, ref) as variant:
            sizes[side] = glossary_size(variant.path / "glossary")
    names = sorted(set(sizes["base"]) | set(sizes["candidate"]))
    print(
        "| file | base bytes | candidate bytes | delta | base entries | candidate entries |\n|---|---|---|---|---|---|"
    )
    for name in names:
        b, c = sizes["base"].get(name), sizes["candidate"].get(name)
        bb, cb = (b.bytes if b else 0), (c.bytes if c else 0)
        print(f"| {name} | {bb} | {cb} | {cb - bb:+} | {b.entries if b else '–'} | {c.entries if c else '–'} |")
    tb, tc = sum(s.bytes for s in sizes["base"].values()), sum(s.bytes for s in sizes["candidate"].values())
    print(f"| total | {tb} | {tc} | {tc - tb:+} | | |")
    return 0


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
    run.add_argument("--out", help="results dir (default: bench/results/<timestamp>-<mode>)")
    run.add_argument("--no-allowlist", action="store_true", help="use the CI permission flags as-is")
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
