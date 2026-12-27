"""Glossary bench scoring: per-case checks, run scores, noise and flips.

A difference between two glossary variants counts only when the runs say so:
one run has no noise estimate ("single run – unverified"), overlapping ranges
are "within noise". See docs/glossary-bench-design.md.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass
from typing import Literal

from tools.bench_cases import Case, Check
from tools.text_normalize import normalize_uk_typography, sanitize_file_text

UNVERIFIED = "single run – unverified"


@dataclass(frozen=True)
class CaseResult:
    case_id: str
    passed: bool
    failures: tuple[Check, ...]
    output: str


@dataclass(frozen=True)
class RunScore:
    valid: bool
    results: dict[str, CaseResult]
    pass_rate: float | None
    per_tag: dict[str, float]


@dataclass(frozen=True)
class Spread:
    mean: float
    lo: float
    hi: float
    n: int


@dataclass(frozen=True)
class Flip:
    case_id: str
    base_pass: float
    cand_pass: float
    base_output: str
    cand_output: str
    failing_whys: tuple[str, ...]


def normalize_output(text: str) -> str:
    """What the text would be once it lands in the repo (pre-commit hygiene)."""
    return normalize_uk_typography(sanitize_file_text(text))


_SENTENCE_START = re.compile(r"(?:^|[.!?…]\s+|[:.!?…]?\s*«)$")


def _found(check: Check, text: str) -> bool:
    for m in re.finditer(check.pattern, text):
        # a forbidden capital is only the agent's choice mid-sentence; at a
        # sentence start Ukrainian orthography forces it
        if check.kind == "must_not" and m.group(0)[:1].isupper() and _SENTENCE_START.search(text[: m.start()]):
            continue
        return True
    return False


def _failures(case: Case, text: str) -> tuple[Check, ...]:
    return tuple(c for c in case.checks if _found(c, text) != (c.kind == "must"))


def score_run(cases: list[Case], paragraphs: list[str] | None) -> RunScore:
    if paragraphs is None:
        return RunScore(False, {}, None, {})
    results: dict[str, CaseResult] = {}
    tag_hits: dict[str, list[bool]] = defaultdict(list)
    for case, raw in zip(cases, paragraphs, strict=True):
        text = normalize_output(raw)
        failures = _failures(case, text)
        results[case.id] = CaseResult(case.id, not failures, failures, text)
        for tag in case.tags:
            tag_hits[tag].append(not failures)
    rate = sum(r.passed for r in results.values()) / len(results) if results else None
    per_tag = {tag: sum(hits) / len(hits) for tag, hits in tag_hits.items()}
    return RunScore(True, results, rate, per_tag)


def classify(cases: list[Case], base_ids: set[str]) -> dict[str, Literal["new", "control"]]:
    """A case the base already had, or tagged ``control``, guards against regressions."""
    return {c.id: "control" if c.id in base_ids or "control" in c.tags else "new" for c in cases}


def spread(values: list[float]) -> Spread:
    return Spread(sum(values) / len(values), min(values), max(values), len(values))


def label(base: Spread, cand: Spread) -> str:
    if base.n < 2 or cand.n < 2:
        return UNVERIFIED
    if cand.lo > base.hi:
        return "better"
    if cand.hi < base.lo:
        return "worse"
    return "within noise"


def _pass_fraction(case_id: str, runs: list[RunScore]) -> tuple[float, CaseResult | None, CaseResult | None]:
    results = [r.results[case_id] for r in runs if r.valid and case_id in r.results]
    if not results:
        return 0.0, None, None
    first_fail = next((r for r in results if not r.passed), None)
    return sum(r.passed for r in results) / len(results), results[0], first_fail


def flips(cases: list[Case], base_runs: list[RunScore], cand_runs: list[RunScore]) -> list[Flip]:
    """Cases whose majority result differs between the variants."""
    out = []
    for case in cases:
        b_pass, b_first, b_fail = _pass_fraction(case.id, base_runs)
        c_pass, c_first, c_fail = _pass_fraction(case.id, cand_runs)
        if b_first is None or c_first is None or (b_pass > 0.5) == (c_pass > 0.5):
            continue
        failing = b_fail if b_pass <= 0.5 else c_fail
        whys = tuple(c.why for c in failing.failures) if failing else ()
        out.append(Flip(case.id, b_pass, c_pass, b_first.output, c_first.output, whys))
    return out
