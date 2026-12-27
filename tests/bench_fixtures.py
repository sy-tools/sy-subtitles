"""Shared helpers for the glossary bench tests: tiny git repos and case files."""

from __future__ import annotations

import subprocess
from pathlib import Path


def git(repo: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, text=True).stdout


def init_repo(path: Path, files: dict[str, str]) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    git(path, "init", "-q", "-b", "main")
    git(path, "config", "user.email", "bench@example.invalid")
    git(path, "config", "user.name", "bench")
    git(path, "config", "commit.gpgsign", "false")
    commit(path, files, "init")
    return path


def commit(repo: Path, files: dict[str, str | None], message: str) -> str:
    for rel, text in files.items():
        target = repo / rel
        if text is None:
            target.unlink()
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    git(repo, "add", "-A")
    git(repo, "commit", "-q", "-m", message)
    return git(repo, "rev-parse", "HEAD").strip()


CASES_YAML = """\
- id: puja-temple-01
  tags: [puja]
  core: true
  source: 2000-05-07_Sahasrara-puja
  para: 41
  en: "It is not some puja of a statue."
  reference_uk: "Це не якась там пуджа мурті."
  checks:
    - must: "пудж\\\\w*"
      why: "a temple puja – lowercase"
    - must_not: "Пудж\\\\w*"
      why: "not a Sahaja Yoga puja"
- id: ganesha-g-01
  tags: [control, translit]
  core: true
  source: 1991-09-15_Shri-Ganesha
  para: 3
  en: "Shri Ganesha is the first deity."
  reference_uk: "Шрі Ґанеша – перше Божество."
  checks:
    - must: "Ґанеш"
      why: "Sanskrit g → ґ"
"""
