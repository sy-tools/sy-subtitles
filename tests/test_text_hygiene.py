"""CI guard: no invisible characters anywhere, no typography drift in UK content.

Two vectors keep reintroducing non-breaking spaces. The SPA's `contenteditable`
fields inject them and commit straight to GitHub (stopped at the input layer in
site/js/text_sanitize.js); amruta downloads fetch .srt verbatim with CRLF, stray
BOMs and NBSP. This test is the backstop for every other path -- hand-integrated
translator documents, direct commits, GitHub's web editor.

Level A (invisible characters, CRLF) applies to every tracked text file.
Level B (Ukrainian typography per glossary/AGENTS.md) applies to UK content only
-- English prose legitimately uses a straight double quote and an em dash.

tests/fixtures/** is excluded: those files hold captured dirty input BY DESIGN.
Deliberate invisible characters elsewhere must be written as escapes.
"""

import subprocess
from pathlib import Path

import pytest

from tools.text_normalize import _read_text, check_text, is_scanned_path, is_uk_content_path

_ROOT = Path(__file__).resolve().parent.parent


def _tracked_text_files(root: Path = _ROOT) -> list[str]:
    out = subprocess.run(["git", "ls-files"], cwd=root, capture_output=True, text=True, check=True).stdout.splitlines()
    return [p for p in out if p and is_scanned_path(p)]


def _scan(root: Path) -> list[str]:
    """Every hygiene offence in the tree, `path: issue` per line.

    Shares tools.text_normalize._read_text with the CLI so a mis-encoded file
    is an offence in both places, not a silent skip in one of them.
    """
    offenders = []
    for path in _tracked_text_files(root):
        text, problem = _read_text(str(root / path))
        if problem:
            offenders.append(f"{path}: {problem}")
            continue
        if text is None:
            continue
        for issue in check_text(text, uk=is_uk_content_path(path)):
            offenders.append(f"{path}: {issue}")
    return offenders


def test_no_hygiene_violations_in_tracked_files():
    offenders = _scan(_ROOT)
    assert not offenders, (
        "text hygiene violations found -- run `python -m tools.text_normalize --fix`:\n"
        + "\n".join(offenders[:40])
        + (f"\n... and {len(offenders) - 40} more" if len(offenders) > 40 else "")
    )


def test_the_guard_actually_detects_dirt():
    """A guard that matches nothing passes silently forever."""
    assert check_text("a\u00a0b", uk=False), "NBSP not detected"
    assert check_text("a\u200bb", uk=False), "ZWSP not detected"
    assert check_text("a\r\nb", uk=False), "CRLF not detected"
    assert check_text("м'ясо", uk=True), "UK typography drift not detected"
    assert check_text("слово - слово", uk=True), "hyphen-as-dash not detected"
    assert not check_text("м’ясо", uk=True), "clean UK text falsely flagged"


def test_the_guard_flags_a_non_utf8_tracked_file(tmp_path):
    """A mis-encoded text file must be an offence, not a silent skip."""
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    bad = tmp_path / "transcript_uk.txt"
    bad.write_bytes("Привіт світ\n".encode("cp1251"))
    subprocess.run(["git", "-C", str(tmp_path), "add", "transcript_uk.txt"], check=True)
    assert _scan(tmp_path) == ["transcript_uk.txt: not valid UTF-8"]


def test_the_guard_flags_a_utf16_tracked_file(tmp_path):
    """The NUL sniff must not classify UTF-16 text as binary and skip it."""
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    bad = tmp_path / "transcript_uk.txt"
    bad.write_bytes("Привіт світ\n".encode("utf-16"))
    subprocess.run(["git", "-C", str(tmp_path), "add", "transcript_uk.txt"], check=True)
    offenders = _scan(tmp_path)
    assert len(offenders) == 1 and "UTF-16" in offenders[0]


def test_the_guard_scans_a_meaningful_number_of_files():
    """Guards against a path-classification bug silently emptying the scan."""
    assert len(_tracked_text_files()) > 500


def test_the_guard_covers_uk_content():
    """The level-B scan must actually reach Ukrainian files, not just level A."""
    uk = [p for p in _tracked_text_files() if is_uk_content_path(p)]
    assert len(uk) > 100, f"only {len(uk)} UK content files classified"


@pytest.mark.parametrize(
    "path,expected",
    [
        ("talks/x/transcript_uk.txt", True),
        ("talks/x/v/final/uk.srt", True),
        ("talks/x/transcript_en.txt", False),
        ("talks/x/v/source/en.srt", False),
        ("talks/x/meta.yaml", False),
    ],
)
def test_uk_classification(path, expected):
    assert is_uk_content_path(path) is expected


_NEW_TALK = _ROOT / ".github" / "workflows" / "new-talk.yml"


def _new_talk_steps() -> list[dict]:
    import yaml

    return yaml.safe_load(_NEW_TALK.read_text(encoding="utf-8"))["jobs"]["setup"]["steps"]


def _step_named(steps: list[dict], name: str) -> dict:
    return next(s for s in steps if s.get("name") == name)


def test_new_talk_setup_normalizes_what_it_commits(tmp_path: Path) -> None:
    """#2035: the add-talk setup commit bypasses the pre-commit hook.

    It writes amruta.org text (title, transcript, downloaded en.srt) and
    commits it as the bot, so a U+00A0 from the page reached main and turned
    this module's tracked-files test red for every PR after it. The setup job
    must run the same fixer between writing the files and committing them.
    """
    import os
    import sys

    steps = _new_talk_steps()
    step = _step_named(steps, "Normalize the talk text")
    names = [s.get("name") for s in steps]
    assert names.index("Process new talks") < names.index(step["name"]) < names.index("Commit")

    talk = tmp_path / "talks" / "2000-01-01_X"
    (talk / "v" / "source").mkdir(parents=True)
    (talk / "meta.yaml").write_text("title: 'A\u00a0B'\n", encoding="utf-8")
    (talk / "transcript_en.txt").write_text("one\u00a0two\r\n", encoding="utf-8")
    (talk / "v" / "source" / "en.srt").write_text("1\n00:00:01,000 --> 00:00:02,000\nhi\u00a0there\n", encoding="utf-8")

    env = {
        "NEW_METAS": '["talks/2000-01-01_X/meta.yaml"]',
        "PYTHONPATH": str(_ROOT),
        "PATH": f"{Path(sys.executable).parent}{os.pathsep}/usr/bin:/bin",
    }
    subprocess.run(["bash", "-euo", "pipefail", "-c", step["run"]], cwd=tmp_path, env=env, check=True)

    for path in talk.rglob("*"):
        if path.is_file():
            assert check_text(path.read_text(encoding="utf-8"), uk=False) == [], path
