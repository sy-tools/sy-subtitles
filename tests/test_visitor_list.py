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


def _srt(*cues):
    return "\n".join(f"{n}\n{start},000 --> {end},000\nТекст\n" for n, (start, end) in enumerate(cues, 1))


def _video(root, talk, slug, **tracks):
    for name, cues in tracks.items():
        folder, language = name.split("_")
        path = root / "talks" / talk / slug / folder / f"{language}.srt"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(_srt(*cues), encoding="utf-8")


def _minutes(root, meta, **videos):
    _talk(root, "2003-01-01_Three", meta)
    for slug, tracks in videos.items():
        _video(root, "2003-01-01_Three", slug, **tracks)
    return _built(root)["talks.json"].get("2003-01-01_Three", {}).get("minutes")


ONE_VIDEO = "title: Three\nvideos:\n- slug: Tape\n"


def test_a_talk_is_as_long_as_from_its_first_subtitle_to_its_last(repo):
    cues = [("00:10:00", "00:10:05"), ("00:30:00", "00:30:05"), ("01:17:20", "01:17:40")]
    assert _minutes(repo, ONE_VIDEO, Tape={"final_uk": cues}) == 68


def test_a_talk_not_subtitled_yet_is_as_long_as_its_english_track(repo):
    tracks = {"source_en": [("00:00:00", "00:20:00")], "final_en": [("00:00:00", "00:19:00")]}
    assert _minutes(repo, ONE_VIDEO, Tape=tracks) == 19


def test_another_recording_of_the_same_talk_adds_nothing(repo):
    meta = "title: Three\nvideos:\n- {slug: Tape, sync: primary}\n- {slug: Copy, sync: derived}\n- {slug: Film, sync: ignored}\n"
    hour = {"final_uk": [("00:00:00", "01:00:00")]}
    assert _minutes(repo, meta, Tape=hour, Copy=hour, Film=hour) == 60


def test_the_parts_of_a_talk_are_added_up(repo):
    meta = "title: Three\nvideos:\n- {slug: One, sync: independent}\n- {slug: Two, sync: independent}\n"
    parts = {"One": {"final_uk": [("00:00:00", "00:40:00")]}, "Two": {"final_uk": [("00:05:00", "00:35:00")]}}
    assert _minutes(repo, meta, **parts) == 70


def test_a_talk_with_a_part_not_subtitled_yet_has_no_length(repo):
    meta = "title: Three\nvideos:\n- {slug: One, sync: independent}\n- {slug: Two, sync: independent}\n"
    assert _minutes(repo, meta, One={"final_uk": [("00:00:00", "00:40:00")]}) is None


def test_a_track_that_is_not_utf_8_stops_no_deploy(repo):
    track = repo / "talks/2001-01-01_One/v/source/en.srt"
    track.parent.mkdir()
    track.write_bytes("1\n00:00:00,000 --> 00:40:00,000\nCafé\n".encode("latin-1"))
    (repo / "talks/2001-01-01_One/v/final/uk.srt").unlink()
    (repo / "talks/2001-01-01_One/meta.yaml").write_text("title: One\nvideos:\n- slug: v\n", encoding="utf-8")
    assert _built(repo)["talks.json"] == {}


@pytest.mark.parametrize(
    "meta",
    [
        "title: Letter\n",
        ONE_VIDEO,
        "title: Undeclared\nvideos:\n- slug: One\n- slug: Two\n",
        "title: Declared wrongly\nvideos:\n- {slug: One, sync: twin}\n",
    ],
    ids=["no video", "no subtitles", "no roles declared", "no such role"],
)
def test_a_length_nobody_can_tell_is_left_out(repo, meta):
    assert _minutes(repo, meta) is None
