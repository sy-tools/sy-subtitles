"""Every yt-dlp the tools start runs with --ignore-config.

yt-dlp reads yt-dlp.conf from the current directory, and a config file can
carry --exec: a branch that adds one at the repo root would run commands on
the machine of whoever runs tools.download or tools.local_whisper from that
checkout.
"""

import ast
from pathlib import Path

TOOLS = Path(__file__).resolve().parents[1] / "tools"
YT_DLP = {"yt-dlp", "yt_dlp"}


def _yt_dlp_argvs(source: str) -> list[ast.List]:
    return [
        node
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.List) and any(isinstance(e, ast.Constant) and e.value in YT_DLP for e in node.elts)
    ]


def _ignores_config(argv: ast.List) -> bool:
    return any(isinstance(e, ast.Constant) and e.value == "--ignore-config" for e in argv.elts)


def test_every_yt_dlp_argv_in_tools_ignores_config_files() -> None:
    missing = [
        f"{path.name}:{argv.lineno}"
        for path in sorted(TOOLS.glob("*.py"))
        for argv in _yt_dlp_argvs(path.read_text(encoding="utf-8"))
        if not _ignores_config(argv)
    ]
    assert missing == [], "add --ignore-config to: " + ", ".join(missing)


def test_the_guard_finds_both_ways_of_starting_yt_dlp() -> None:
    src = 'a = ["yt-dlp", "-o", "x"]\nb = [sys.executable, "-m", "yt_dlp", "--ignore-config", "u"]\n'
    found = _yt_dlp_argvs(src)
    assert [_ignores_config(a) for a in found] == [False, True]
