"""The deploy's copy of what GitHub answers the talk list with (tools/visitor_list.py)."""

import json
import subprocess

import pytest

from tools import visitor_list
from tools.vimeo_codec import encode_video_ref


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


def test_the_list_is_the_one_the_page_would_build_of_the_commit(repo):
    built = _built(repo)["list.json"]
    assert built["commitSha"] == _git(repo, "rev-parse", "HEAD")
    assert built["commitDate"] == _git(repo, "show", "-s", "--format=%cI", "HEAD")
    assert [(talk["id"], talk["title"], talk["_srtSlugs"]) for talk in built["talks"]] == [
        ("2001-01-01_One", "Перша", ["v"]),
        ("2002-01-01_Two", "Two", []),
    ]
    one = built["talks"][0]
    assert one["_metaSha"] == _git(repo, "rev-parse", "HEAD:talks/2001-01-01_One/meta.yaml")
    assert one["_srtSha"] == {"v/uk": _git(repo, "rev-parse", "HEAD:talks/2001-01-01_One/v/final/uk.srt")}


def test_no_video_is_named_in_the_clear(repo):
    ref = encode_video_ref("https://www.youtube.com/watch?v=abcdefghijk")
    meta = f"title: Two\nvideos:\n- slug: v\n  title: V\n  video_ref: {ref}\n"
    (repo / "talks/2002-01-01_Two/meta.yaml").write_text(meta, encoding="utf-8")
    _git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-qam", "y")
    (video,) = _built(repo)["list.json"]["talks"][1]["videos"]
    assert (video["slug"], video["source"]) == ("v", ref)


@pytest.mark.parametrize("texts", [{}, {"2" * 40: "- two: [\n"}], ids=["missing", "broken"])
def test_a_meta_that_cannot_be_read_leaves_its_talk_without_a_title(texts):
    tree = [{"path": f"talks/{talk}/meta.yaml", "sha": sha * 40} for talk, sha in (("one", "1"), ("two", "2"))]
    built = visitor_list.talk_list({"sha": "a" * 40, "date": "", "tree": tree}, {"1" * 40: "title: One\n", **texts})
    assert [talk["title"] for talk in built["talks"]] == ["One", ""]


def test_a_name_git_would_quote_stays_as_it_is(repo):
    odd = repo / "talks/2002-01-01_Two/_for_Amruta/Свято.txt"
    odd.parent.mkdir()
    odd.write_text("x", encoding="utf-8")
    _git(repo, "add", "-A")
    _git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "y")
    assert _built(repo)["list.json"]["talks"][1]["packageFiles"] == ["Свято.txt"]


def _talk(root, name, meta, transcript=None):
    folder = root / "talks" / name
    folder.mkdir()
    (folder / "meta.yaml").write_text(meta, encoding="utf-8")
    if transcript is not None:
        (folder / "transcript_uk.txt").write_text(transcript, encoding="utf-8")


def test_a_translated_talk_is_named_in_ukrainian(repo):
    header = (
        "19 липня 1992\nҐуру Пуджа\nКампус, Кабелла-Ліґуре (Італія)\nМова промови: англійська | Транскрипт (українська)"
    )
    _talk(
        repo, "2003-01-01_Three", "title: Guru Puja\nlocation: Campus, Cabella Ligure (Italy)\n", header + "\n\nТекст\n"
    )
    assert _built(repo)["talks.json"]["2003-01-01_Three"] == {
        "title_uk": "Ґуру Пуджа",
        "place_uk": "Кампус, Кабелла-Ліґуре (Італія)",
        "place_en": "Campus, Cabella Ligure (Italy)",
    }


@pytest.mark.parametrize(
    "transcript",
    [
        None,
        "",
        "Вітаю всіх.\n\nЦе знову ми.\n",
        "19 липня 1992 Ґуру Пуджа Мова промови: англійська\n\nТекст\n",
        "19 липня 1992\nҐуру Пуджа\nЛондон\nВечір\nМова промови: англійська\n",
        "Вітаю всіх.\n19 липня 1992\nҐуру Пуджа\nЛондон\nМова промови: англійська\n",
    ],
    ids=["no transcript", "an empty one", "no header", "a header run together", "a fifth line in it", "not at the top"],
)
def test_a_talk_without_a_ukrainian_header_has_its_english_place_alone(repo, transcript):
    _talk(repo, "2003-01-01_Three", "title: Three\nlocation: London (England)\n", transcript)
    assert _built(repo)["talks.json"]["2003-01-01_Three"] == {"place_en": "London (England)"}


def test_a_transcript_that_is_not_utf_8_stops_no_deploy(repo):
    one, two = (repo / "talks" / talk / "transcript_uk.txt" for talk in ("2001-01-01_One", "2002-01-01_Two"))
    header = "1 січня\nПуджа Ґуру\nЛондон (Англія)\nМова промови: англійська\n"
    one.write_bytes(header.encode("cp1251", errors="replace"))
    two.write_bytes(header.encode() + b"\n\xff\n")
    assert _built(repo)["talks.json"] == {
        "2002-01-01_Two": {"title_uk": "Пуджа Ґуру", "place_uk": "Лондон (Англія)"},
    }


def test_a_blank_place_is_none_and_a_name_has_no_blanks_around_it(repo):
    (repo / "talks/2002-01-01_Two/meta.yaml").write_text("title: Two\nlocation: '  '\n", encoding="utf-8")
    header = "1 січня\n Пуджа Ґуру \n \nМова промови: англійська\n"
    (repo / "talks/2002-01-01_Two/transcript_uk.txt").write_text(header, encoding="utf-8")
    assert _built(repo)["talks.json"] == {"2002-01-01_Two": {"title_uk": "Пуджа Ґуру"}}


def test_an_empty_meta_stops_no_deploy(repo):
    (repo / "talks/2002-01-01_Two/meta.yaml").write_text("", encoding="utf-8")
    assert _built(repo)["talks.json"] == {}


def test_a_talk_there_is_nothing_to_say_of_is_left_out(repo):
    assert _built(repo)["talks.json"] == {}
