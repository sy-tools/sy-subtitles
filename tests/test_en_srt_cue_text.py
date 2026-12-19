"""No cue in a video's English SRT carries another cue's timing as its text.

A published track can hold a cue that lost its own block: its timing line,
in frames and with the arrow HTML-escaped (`01:02:06:20 --&gt;01:02:10:03`),
sits inside the previous cue's text. The timing tools then see one cue where
the speech has two, and the EN check compares a timecode as if it were words.
The track a video is timed from is checked: `final/en.srt` when the talk has
one (where a correction goes), else `source/en.srt` as published.
"""

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

# A timecode in seconds or in frames; every arrow found so far came with one.
TIMECODE_IN_TEXT = re.compile(r"\d\d:\d\d:\d\d[:,.]\d+")


def timing_srt(video_dir: Path) -> Path | None:
    for path in (video_dir / "final" / "en.srt", video_dir / "source" / "en.srt"):
        if path.is_file():
            return path
    return None


def cue_text_with_timing(srt: Path) -> list[str]:
    found = []
    for block in re.split(r"\n\s*\n", srt.read_text(encoding="utf-8-sig").replace("\r\n", "\n")):
        lines = block.strip("\n").split("\n")
        found += [f"{srt}: {line}" for line in lines[2:] if TIMECODE_IN_TEXT.search(line)]
    return found


def test_no_cue_text_holds_a_timing_line():
    found = []
    for video_dir in sorted(p.parent for p in (REPO_ROOT / "talks").glob("*/*/source")):
        srt = timing_srt(video_dir)
        if srt:
            found += cue_text_with_timing(srt)
    assert found == [], "\n".join(found)


def test_a_timing_line_inside_cue_text_is_caught(tmp_path):
    srt = tmp_path / "en.srt"
    srt.write_text(
        "1\n00:00:01,000 --> 00:00:02,000\nFirst,\n00:00:02:20 --&gt;00:00:04:03 s\no the second.\n",
        encoding="utf-8",
    )
    assert len(cue_text_with_timing(srt)) == 1


def test_final_en_srt_is_the_one_timed_from(tmp_path):
    for sub in ("source", "final"):
        (tmp_path / sub).mkdir()
        (tmp_path / sub / "en.srt").write_text("", encoding="utf-8")
    assert timing_srt(tmp_path) == tmp_path / "final" / "en.srt"
