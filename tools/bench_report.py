"""Glossary bench report: one markdown page per base-vs-candidate run.

The verdict never claims more than the runs support: one run per variant is
"single run – unverified", overlapping ranges are "within noise".
"""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import dataclass

from tools.bench_cases import Case
from tools.bench_run import Finding, RunMeta
from tools.bench_score import RunScore, flips, label, spread
from tools.bench_variant import FileSize, size_delta


@dataclass(frozen=True)
class VariantResult:
    ref: str
    prompt_from: str
    runs: list[RunScore]
    metas: list[RunMeta]
    sizes: dict[str, FileSize]
    findings: list[Finding]
    judge_cost: float | None
    loaded: frozenset[str] = frozenset()
    judge_errors: tuple[str, ...] = ()


@dataclass(frozen=True)
class ReportContext:
    base_ref: str
    cand_ref: str
    mode: str
    isolation: str
    allowlist: bool
    cases_from: str
    cases: list[Case]
    classes: dict[str, str]
    base: VariantResult
    cand: VariantResult
    base_reused_from: tuple[str, ...] = ()
    base_reused_cost: float = 0.0
    agents: tuple[str, ...] = ()  # each side's model and agent args, when recorded


def _rate(run: RunScore, ids: set[str]) -> float | None:
    hits = [r.passed for cid, r in run.results.items() if cid in ids]
    return sum(hits) / len(hits) if hits else None


def _rates(v: VariantResult, ids: set[str]) -> list[float]:
    return [r for r in (_rate(run, ids) for run in v.runs if run.valid) if r is not None]


def _pct(values: list[float]) -> str:
    if not values:
        return "–"
    s = spread(values)
    return f"{s.mean:.0%}" if s.n == 1 or s.lo == s.hi else f"{s.mean:.0%} ({s.lo:.0%}–{s.hi:.0%})"


def _tokens(meta: RunMeta) -> int:
    u = meta.usage
    return int(u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("cache_read_input_tokens", 0))


def _mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def _cost(v: VariantResult) -> float:
    return sum(m.cost_usd or 0 for m in v.metas) + (v.judge_cost or 0)


def _groups(ctx: ReportContext) -> dict[str, set[str]]:
    groups = {"all": {c.id for c in ctx.cases}}
    for name in ("new", "control"):
        ids = {cid for cid, cls in ctx.classes.items() if cls == name}
        if ids:
            groups["new rule" if name == "new" else "control"] = ids
    return groups


def _verdict(ctx: ReportContext) -> str:
    parts = []
    for name, ids in _groups(ctx).items():
        b, c = _rates(ctx.base, ids), _rates(ctx.cand, ids)
        if b and c:
            parts.append(f"{name}: {_pct(b)} → {_pct(c)} ({label(spread(b), spread(c))})")
        else:
            parts.append(f"{name}: no valid runs")
    cost = _cost(ctx.base) + _cost(ctx.cand) - ctx.base_reused_cost
    reused = f" (reused base runs: ${ctx.base_reused_cost:.2f}, paid earlier)" if ctx.base_reused_cost else ""
    return f"**Verdict ({ctx.mode}):** " + "; ".join(parts) + f". {_size_phrase(ctx)}. Cost ${cost:.2f}{reused}."


def _size_phrase(ctx: ReportContext) -> str:
    if not (ctx.base.loaded or ctx.cand.loaded):  # results saved before the prompt's files were recorded
        return f"Glossary size {size_delta(ctx.base.sizes, ctx.cand.sizes)['total'].bytes:+,} bytes"
    lb = sum(s.bytes for n, s in ctx.base.sizes.items() if n in ctx.base.loaded)
    lc = sum(s.bytes for n, s in ctx.cand.sizes.items() if n in ctx.cand.loaded)
    return f"Loaded glossary {lc - lb:+,} bytes"


def _variant_table(ctx: ReportContext) -> list[str]:
    rows = ["| | base | candidate |", "|---|---|---|"]
    for name, ids in _groups(ctx).items():
        rows.append(f"| {name} | {_pct(_rates(ctx.base, ids))} | {_pct(_rates(ctx.cand, ids))} |")
    tags = sorted({t for c in ctx.cases for t in c.tags})
    for tag in tags:
        ids = {c.id for c in ctx.cases if tag in c.tags}
        rows.append(f"| tag `{tag}` | {_pct(_rates(ctx.base, ids))} | {_pct(_rates(ctx.cand, ids))} |")

    rows += [
        f"| valid runs | {sum(r.valid for r in ctx.base.runs)}/{len(ctx.base.runs)} | {sum(r.valid for r in ctx.cand.runs)}/{len(ctx.cand.runs)} |",
        f"| tokens per run (mean) | {_fmt_int(_mean_tokens(ctx.base))} | {_fmt_int(_mean_tokens(ctx.cand))} |",
        f"| cost | ${_cost(ctx.base):.2f} | ${_cost(ctx.cand):.2f} |",
        f"| minutes per run (mean) | {_fmt_min(ctx.base)} | {_fmt_min(ctx.cand)} |",
        f"| prompt | {_prompt(ctx.base)} | {_prompt(ctx.cand)} |",
    ]
    return rows


def _mean_tokens(v: VariantResult) -> float | None:
    # a run that died before its result event reported no usage, not zero tokens
    return _mean([_tokens(m) for m in v.metas if m.usage])


def _fmt_int(value: float | None) -> str:
    return "–" if value is None else f"{value:,.0f}"


def _fmt_min(v: VariantResult) -> str:
    mean = _mean([m.duration_ms / 60000 for m in v.metas if m.duration_ms])
    return "–" if mean is None else f"{mean:.1f}"


def _prompt(v: VariantResult) -> str:
    return "ref" if v.prompt_from == "ref" else "prompt: bench checkout (ref has no template)"


def size_rows(
    base: dict[str, FileSize], cand: dict[str, FileSize], base_loaded: Iterable[str], cand_loaded: Iterable[str]
) -> list[str]:
    """Bytes per glossary file, totalled twice: what the prompt loads is the context the change costs."""
    base_loaded, cand_loaded = set(base_loaded), set(cand_loaded)
    rows = ["| file | loaded | base bytes | candidate bytes | delta |", "|---|---|---|---|---|"]
    for name in sorted(set(base) | set(cand)):
        b = base[name].bytes if name in base else 0
        c = cand[name].bytes if name in cand else 0
        loaded = "yes" if name in base_loaded | cand_loaded else "no"
        rows.append(f"| {name} | {loaded} | {b} | {c} | {c - b:+} |")
    lb = sum(s.bytes for n, s in base.items() if n in base_loaded)
    lc = sum(s.bytes for n, s in cand.items() if n in cand_loaded)
    tb, tc = sum(s.bytes for s in base.values()), sum(s.bytes for s in cand.values())
    rows.append(f"| loaded by the prompt | | {lb} | {lc} | {lc - lb:+} |")
    rows.append(f"| all files | | {tb} | {tc} | {tc - tb:+} |")
    return rows


def _size_table(ctx: ReportContext) -> list[str]:
    return size_rows(ctx.base.sizes, ctx.cand.sizes, ctx.base.loaded, ctx.cand.loaded)


def _reading(ctx: ReportContext) -> list[str]:
    lines = []
    for side, v in (("base", ctx.base), ("candidate", ctx.cand)):
        read = {p.split("/")[-1] for m in v.metas for p in m.files_read if p.startswith("glossary/")}
        unread = sorted(set(v.sizes) - read)
        if unread and v.metas:
            lines.append(f"- {side}: glossary files never read: {', '.join(unread)}")
        tools: dict[str, int] = {}
        for m in v.metas:
            for name, n in m.tool_counts.items():
                tools[name] = tools.get(name, 0) + n
        denials = sorted({d for m in v.metas for d in m.denials})
        lines.append(f"- {side}: tools {tools or '–'}; denied: {', '.join(denials) or 'none'}")
        for n, m in enumerate(v.metas, 1):
            if not m.ok:
                lines.append(f"- {side} run-{n} failed: {m.error or 'unknown error'}")
    return lines


def _flips(ctx: ReportContext) -> list[str]:
    by_id = {c.id: c for c in ctx.cases}
    out = []
    for f in flips(ctx.cases, ctx.base.runs, ctx.cand.runs):
        case = by_id[f.case_id]
        out += [
            f"### {f.case_id} ({ctx.classes.get(f.case_id, '?')}): base {f.base_pass:.0%} → candidate {f.cand_pass:.0%}",
            f"- EN: {case.en}",
            f"- base: {f.base_output}",
            f"- candidate: {f.cand_output}",
            f"- failing: {'; '.join(f.failing_whys) or '–'}",
            "",
        ]
    return out or ["No case changed its result."]


def _judge(ctx: ReportContext) -> list[str]:
    out = [
        "Informational: each variant is judged against its own rules, so the numbers do not compare across a rule change.",
        "",
    ]
    for side, v in (("base", ctx.base), ("candidate", ctx.cand)):
        for err in v.judge_errors:
            out.append(f"- {side}: judge failed ({err})")
        if v.judge_errors and not v.findings:
            out.append("")
            continue
        out.append(f"**{side}** – {len(v.findings)} findings")
        for f in v.findings:
            out.append(f"- `{f.case_id}` {f.severity}: {f.written} → {f.required} ({f.term})")
        out.append("")
    return out


def render_report(ctx: ReportContext) -> str:
    sections = [
        f"# Glossary bench: `{ctx.base_ref}` vs `{ctx.cand_ref}`",
        _verdict(ctx),
        "\n".join(_variant_table(ctx)),
        "## Context size\n\n" + "\n".join(_size_table(ctx)),
        "## Agent behaviour\n\n" + "\n".join(_reading(ctx)),
        "## Flips\n\n" + "\n".join(_flips(ctx)),
    ]
    if ctx.mode == "full":
        sections.append("## Judge\n\n" + "\n".join(_judge(ctx)))
    allow = "allowlist (bench/glossary/allowed_tools.txt)" if ctx.allowlist else "none (permission checks skipped)"
    sections.append(
        "## Isolation\n\n"
        f"- mode: {ctx.isolation} ({'fresh config dir, OAuth token' if ctx.isolation == 'token' else 'owner login, project settings only; ~/.claude/CLAUDE.md still loads'})\n"
        f"- MCP: strict, none; permissions: {allow}\n"
        f"- cases from: {ctx.cases_from}"
        + (f"\n- base runs reused from: {', '.join(ctx.base_reused_from)}" if ctx.base_reused_from else "")
        + (
            f"\n- agent, base: `{ctx.agents[0]}`\n- agent, candidate: `{ctx.agents[1]}`"
            if len(set(ctx.agents)) == 2
            else ""
        )
    )
    return "\n\n".join(sections) + "\n"
