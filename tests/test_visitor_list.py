"""The deploy's copy of what GitHub answers the talk list with (tools/visitor_list.py)."""

import json
import subprocess

import pytest

from tools import visitor_list


@pytest.fixture
def repo(tmp_path, monkeypatch):
    root = tmp_path / "repo"
    files = {
        "talks/2001-01-01_One/meta.yaml": "title: Перша\n",
        "talks/2001-01-01_One/v/final/uk.srt": "1\n",
        "talks/2002-01-01_Two/meta.yaml": "title: Two\n",
        "site/index.html": "<!doctype html>",
    }
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    for args in (
        ["init", "-q", "-b", "main"],
        ["add", "-A"],
        ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "x"],
    ):
        subprocess.run(["git", *args], cwd=root, check=True)
    monkeypatch.chdir(root)
    return root


def _git(root, *args):
    return subprocess.run(["git", *args], cwd=root, check=True, capture_output=True, text=True).stdout.strip()


def _built(root):
    visitor_list.build(root / "talks", root / "site")
    return {p.name: json.loads(p.read_text(encoding="utf-8")) for p in (root / "site" / "repo").iterdir()}


def test_every_meta_is_kept_under_the_sha_its_bytes_have_in_git(repo):
    one = _git(repo, "rev-parse", "HEAD:talks/2001-01-01_One/meta.yaml")
    two = _git(repo, "rev-parse", "HEAD:talks/2002-01-01_Two/meta.yaml")
    assert _built(repo)["metas.json"] == {one: "title: Перша\n", two: "title: Two\n"}


def test_the_tree_is_what_the_trees_api_says_of_the_talks(repo):
    tree = _built(repo)["tree.json"]
    assert tree["sha"] == _git(repo, "rev-parse", "HEAD")
    assert tree["date"] == _git(repo, "show", "-s", "--format=%cI", "HEAD")
    assert tree["tree"] == [
        {"path": path, "sha": _git(repo, "rev-parse", f"HEAD:{path}")}
        for path in (
            "talks/2001-01-01_One/meta.yaml",
            "talks/2001-01-01_One/v/final/uk.srt",
            "talks/2002-01-01_Two/meta.yaml",
        )
    ]


def test_a_name_git_would_quote_stays_as_it_is(repo):
    odd = repo / "talks/2002-01-01_Two/_for_Amruta/Свято.txt"
    odd.parent.mkdir()
    odd.write_text("x", encoding="utf-8")
    _git(repo, "add", "-A")
    _git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "y")
    paths = [entry["path"] for entry in _built(repo)["tree.json"]["tree"]]
    assert "talks/2002-01-01_Two/_for_Amruta/Свято.txt" in paths
