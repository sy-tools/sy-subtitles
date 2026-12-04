"""Glossary bench cases and the synthetic talk the translator agent works on.

A case is one English paragraph with checks on its Ukrainian translation:
``must`` / ``must_not`` regexes, each with a ``why``. The expected forms follow
the glossary rules, not the reference translation (which may itself be wrong).
See docs/glossary-bench-design.md.
"""

from __future__ import annotations

import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import yaml

CASES_REL = "bench/glossary/cases.yaml"
HEADER = (
    "1 January 2000",
    "Glossary bench",
    "Bench",
    "Talk Language: English | Transcript (English) – VERIFIED",
)
_KINDS = ("must", "must_not")


@dataclass(frozen=True)
class Check:
    kind: Literal["must", "must_not"]
    pattern: str
    why: str


@dataclass(frozen=True)
class Case:
    id: str
    tags: tuple[str, ...]
    core: bool
    source: str
    para: int
    en: str
    reference_uk: str
    checks: tuple[Check, ...]


def _check(case_id: str, raw: dict) -> Check:
    kinds = [k for k in _KINDS if k in raw]
    if len(kinds) != 1:
        raise ValueError(f"{case_id}: a check needs exactly one of must / must_not, got {sorted(raw)}")
    pattern = str(raw[kinds[0]])
    try:
        re.compile(pattern)
    except re.error as exc:
        raise ValueError(f"{case_id}: bad regex {pattern!r}: {exc}") from exc
    return Check(kinds[0], pattern, str(raw.get("why", "")))


def parse_cases(text: str) -> list[Case]:
    cases: list[Case] = []
    seen: set[str] = set()
    for raw in yaml.safe_load(text) or []:
        case_id = str(raw.get("id", ""))
        if not case_id or case_id in seen:
            raise ValueError(f"missing or duplicate case id: {case_id!r}")
        seen.add(case_id)
        en = str(raw.get("en", "")).strip()
        if not en or "\n" in en:
            raise ValueError(f"{case_id}: en must be one non-empty line")
        checks = tuple(_check(case_id, c) for c in raw.get("checks") or [])
        if not checks:
            raise ValueError(f"{case_id}: no checks")
        cases.append(
            Case(
                id=case_id,
                tags=tuple(raw.get("tags") or ()),
                core=bool(raw.get("core", False)),
                source=str(raw.get("source", "")),
                para=int(raw.get("para", 0)),
                en=en,
                reference_uk=str(raw.get("reference_uk", "")).strip(),
                checks=checks,
            )
        )
    return cases


def load_cases(path: Path) -> list[Case]:
    return parse_cases(Path(path).read_text(encoding="utf-8"))


def _show(repo: Path, ref: str, rel: str) -> str | None:
    proc = subprocess.run(["git", "-C", str(repo), "show", f"{ref}:{rel}"], capture_output=True, text=True)
    return proc.stdout if proc.returncode == 0 else None


def load_case_ids_at(repo: Path, ref: str, rel: str = CASES_REL) -> set[str]:
    """Ids of the cases ``ref`` already had; none when it has no case file."""
    text = _show(repo, ref, rel)
    return {c.id for c in parse_cases(text)} if text is not None else set()


def load_cases_at(
    repo: Path, ref: str, fallback: Path, rel: str = CASES_REL
) -> tuple[list[Case], Literal["ref", "bench"]]:
    """The candidate's cases; the bench checkout's when ``ref`` has none."""
    text = _show(repo, ref, rel)
    if text is None:
        return load_cases(fallback), "bench"
    return parse_cases(text), "ref"


def compose_talk(cases: list[Case]) -> str:
    return "\n".join([*HEADER, "", *(c.en for c in cases)]) + "\n"


def split_output(text: str, n: int) -> list[str] | None:
    """Body paragraphs of a translated synthetic talk, or None if the count is off."""
    _, sep, body = text.partition("\n\n")
    if not sep:
        return None
    paragraphs = [line.strip() for line in body.split("\n") if line.strip()]
    return paragraphs if len(paragraphs) == n else None
