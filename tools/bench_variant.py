"""Glossary bench variants: a ref's glossary in a throwaway worktree, and its size.

A variant is the bench checkout with ``glossary/`` (and the translator prompt
template, when the ref has one) taken from a git ref. Everything else stays the
bench's, so two variants differ only in what the glossary change touches.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import tempfile
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

import yaml

TEMPLATE_REL = "templates/translate_prompt.md"
HIDDEN = ("bench", "talks")
_GIT_LOCK = threading.Lock()  # variants are built in parallel; git worktree add/remove race


@dataclass(frozen=True)
class Variant:
    ref: str
    path: Path
    prompt_from: Literal["ref", "bench"]


@dataclass(frozen=True)
class FileSize:
    bytes: int
    chars: int
    lines: int
    entries: int | None


def _git(repo: Path, *args: str, check: bool = True) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", str(repo), *args], capture_output=True, text=True, check=check)


@contextmanager
def materialize(repo: Path, ref: str) -> Iterator[Variant]:
    tmp = Path(tempfile.mkdtemp(prefix="glossary-bench-"))
    path = tmp / "wt"
    with _GIT_LOCK:
        _git(repo, "worktree", "add", "--detach", str(path), "HEAD")
    try:
        # the expected answers and the reviewed translation of every test paragraph
        # are in the checkout; the agent could grep them
        for rel in HIDDEN:
            shutil.rmtree(path / rel, ignore_errors=True)
        shutil.rmtree(path / "glossary", ignore_errors=True)  # a file the ref deleted must not linger
        _git(path, "checkout", ref, "--", "glossary/")
        has_template = _git(repo, "cat-file", "-e", f"{ref}:{TEMPLATE_REL}", check=False).returncode == 0
        if has_template:
            _git(path, "checkout", ref, "--", TEMPLATE_REL)
        yield Variant(ref, path, "ref" if has_template else "bench")
    finally:
        with _GIT_LOCK:
            _git(repo, "worktree", "remove", "--force", str(path), check=False)
            shutil.rmtree(tmp, ignore_errors=True)
            _git(repo, "worktree", "prune", check=False)


def fingerprint(repo: Path, ref: str) -> dict[str, str]:
    """What a variant's agent reads: the ref's glossary tree and the prompt materialize() gives it.

    Blob and tree ids, not commit ids: a rebase that leaves both untouched is the same variant.
    """
    glossary = _git(repo, "rev-parse", f"{ref}:glossary").stdout.strip()
    own = _git(repo, "rev-parse", "--verify", "--quiet", f"{ref}:{TEMPLATE_REL}", check=False)
    prompt = (
        own.stdout.strip() if own.returncode == 0 else _git(repo, "rev-parse", f"HEAD:{TEMPLATE_REL}").stdout.strip()
    )
    return {"glossary": glossary, "prompt": prompt}


_PROMPT_FILE = re.compile(r"glossary/([\w.-]+\.(?:md|ya?ml))")


def prompt_files(prompt: str) -> set[str]:
    """The glossary files a translate prompt tells the agent to read."""
    return set(_PROMPT_FILE.findall(prompt))


def _entries(path: Path, text: str) -> int | None:
    if path.suffix not in (".yaml", ".yml"):
        return None
    data = yaml.safe_load(text)
    return len(data) if isinstance(data, list) else None


def glossary_size(glossary_dir: Path) -> dict[str, FileSize]:
    sizes = {}
    for path in sorted(Path(glossary_dir).iterdir()):
        if path.is_file():
            text = path.read_text(encoding="utf-8")
            sizes[path.name] = FileSize(len(text.encode("utf-8")), len(text), text.count("\n"), _entries(path, text))
    return sizes


def _minus(a: FileSize | None, b: FileSize | None) -> FileSize:
    zero = FileSize(0, 0, 0, None)
    a, b = a or zero, b or zero
    entries = (a.entries or 0) - (b.entries or 0) if a.entries is not None or b.entries is not None else None
    return FileSize(a.bytes - b.bytes, a.chars - b.chars, a.lines - b.lines, entries)


def _sum(sizes: dict[str, FileSize]) -> FileSize:
    return FileSize(
        sum(s.bytes for s in sizes.values()),
        sum(s.chars for s in sizes.values()),
        sum(s.lines for s in sizes.values()),
        None,
    )


def size_delta(base: dict[str, FileSize], cand: dict[str, FileSize]) -> dict[str, FileSize]:
    """Candidate minus base, per file and in total."""
    delta = {name: _minus(cand.get(name), base.get(name)) for name in sorted(set(base) | set(cand))}
    delta["total"] = _minus(_sum(cand), _sum(base))
    return delta
