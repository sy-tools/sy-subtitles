"""The EN source check's report: its two renderings and the records published to the state branch."""

import json
import re
from datetime import UTC, datetime

import yaml

from tests.test_no_plaintext_vimeo import _scan, _scan_other_providers
from tests.test_source_check import (
    TALK_ID,
    agreeing_talk,
    body_line,
    make_talk,
    one_video_talk,
    paragraphs,
    paragraphs_5_to_7_spoken_after_20,
    reworded,
    speak,
    spoken_ms,
    srt_of,
    talk_with_an_unspoken_line,
    unspoken_words,
    video,
    whisper_of,
)
from tools.source_check import check_talk
from tools.source_report import publish, report_json, report_markdown

NOON = datetime(2026, 11, 28, 12, 0, 0, tzinfo=UTC)


def declaration_fragments(markdown):
    return [yaml.safe_load(block) for block in re.findall(r"```yaml\n(.*?)```", markdown, flags=re.DOTALL)]


def test_json_carries_the_report_and_counts_per_kind(tmp_path):
    texts = paragraphs(30)
    written = reworded(texts[:11] + texts[12:], 3, 5, ["quite", "otherwise"])
    report = check_talk(one_video_talk(tmp_path, written, texts))
    data = report_json(report)
    assert data["talk_id"] == TALK_ID
    assert data["verdict"] == "attention"
    assert data["reasons"] == []
    assert data["videos"] == [{"slug": "Talk", "srt": "source/en.srt", "whisper": True}]
    assert data["counts"] == {
        "not_in_video": 0,
        "not_in_transcript": 1,
        "order": 0,
        "not_in_subtitles": 0,
        "wording": 1,
    }
    assert [finding["kind"] for finding in data["findings"]] == ["not_in_transcript", "wording"]
    assert data["findings"][0] == {
        "kind": "not_in_transcript",
        "video": "Talk",
        "line": body_line(11),
        "line_end": None,
        "at_ms": spoken_ms(texts, 11),
        "text": texts[11],
        "witness": "srt+whisper",
        "accepted": None,
        "accepted_by": None,
        "accepted_declarations": [],
    }
    assert data["inputs"] == report.inputs


def test_json_counts_exclude_accepted_findings(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note, not spoken"}
    data = report_json(check_talk(talk_with_an_unspoken_line(tmp_path, [entry])))
    assert data["counts"]["not_in_video"] == 0
    assert data["findings"][0]["accepted"] == "tape note, not spoken"


def test_markdown_opens_with_the_talk_and_its_verdict(tmp_path):
    markdown = report_markdown(check_talk(talk_with_an_unspoken_line(tmp_path, [])))
    assert markdown.startswith(
        f"# EN source check: {TALK_ID}\n\n**attention** — 1 finding needs a person: 1 not in video.\n"
    )


def test_markdown_of_a_clean_talk_says_so(tmp_path):
    markdown = report_markdown(check_talk(agreeing_talk(tmp_path)))
    assert "**clean** — the transcript, the subtitles and whisper agree.\n" in markdown


def test_markdown_of_a_clean_talk_without_subtitles_does_not_read_as_a_full_check(tmp_path):
    texts = paragraphs(12)
    talk = make_talk(tmp_path, texts, [video(whisper=whisper_of(speak(texts)))])
    markdown = report_markdown(check_talk(talk))
    assert "**clean** — the transcript and whisper agree; not a full check, `Talk` has no EN subtitles.\n" in markdown


def test_markdown_of_a_clean_non_english_talk_says_whisper_took_no_part(tmp_path):
    texts = paragraphs(12)
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speak(texts)))], meta_extra={"language": "hi"})
    markdown = report_markdown(check_talk(talk))
    assert "**clean** — the transcript and the subtitles agree; whisper was not read.\n" in markdown


def test_markdown_of_a_failed_check_gives_the_reasons(tmp_path):
    markdown = report_markdown(check_talk(agreeing_talk(tmp_path, whisper=None)))
    assert "**failed** — the check could not be made:\n\n- Talk: no whisper\n" in markdown


def test_markdown_names_the_srt_it_read(tmp_path):
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [
            video(slug="Talk", srt=srt_of(speech), whisper=whisper_of(speech), sync="primary"),
            video(
                slug="Puja", srt=srt_of(speech), final_srt=srt_of(speech), whisper=whisper_of(speech), sync="derived"
            ),
        ],
    )
    markdown = report_markdown(check_talk(talk))
    assert "- `Talk`: `source/en.srt` and whisper\n" in markdown
    assert "- `Puja`: `final/en.srt` and whisper\n" in markdown


def test_markdown_says_no_en_subtitles(tmp_path):
    texts = paragraphs(12)
    talk = make_talk(tmp_path, texts, [video(whisper=whisper_of(speak(texts)))])
    markdown = report_markdown(check_talk(talk))
    assert "- `Talk`: no EN subtitles — checked against whisper alone" in markdown


def test_markdown_of_a_non_english_talk_says_whisper_was_not_read(tmp_path):
    texts = paragraphs(12)
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speak(texts)))], meta_extra={"language": "hi"})
    markdown = report_markdown(check_talk(talk))
    assert "- `Talk`: `source/en.srt`, without whisper" in markdown


def test_markdown_locates_each_finding_by_line_and_by_video_time(tmp_path):
    texts = paragraphs(30)
    spoken = paragraphs_5_to_7_spoken_after_20(texts)
    markdown = report_markdown(check_talk(one_video_talk(tmp_path, texts, spoken)))
    assert "## Order (1)\n" in markdown
    assert f"**Lines {body_line(5)}–{body_line(7)}** · `Talk` at 2:23 · witness: srt+whisper\n" in markdown
    assert f"> spoken after lines {body_line(8)}-{body_line(20)}: {texts[4][:40]}" in markdown


def test_markdown_shows_hours_past_the_first(tmp_path):
    texts = paragraphs(30)
    spoken = texts[:11] + texts[12:]
    speech = speak(spoken, start_ms=3_600_000)
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speech), whisper=whisper_of(speech))])
    assert "`Talk` at 1:01:29" in report_markdown(check_talk(talk))


def test_markdown_gives_a_pasteable_declaration(tmp_path):
    talk = talk_with_an_unspoken_line(tmp_path, [])
    [fragment] = declaration_fragments(report_markdown(check_talk(talk)))
    [entry] = fragment["source_check"]["accept"]
    assert entry == {"kind": "not_in_video", "text": paragraphs(12)[11], "reason": ""}

    meta_path = talk / "meta.yaml"
    meta = yaml.safe_load(meta_path.read_text(encoding="utf-8"))
    meta["source_check"] = {"accept": [entry | {"reason": "tape note, not spoken"}]}
    meta_path.write_text(yaml.safe_dump(meta, allow_unicode=True, sort_keys=False), encoding="utf-8")
    report = check_talk(talk)
    assert (report.verdict, report.reasons) == ("clean", [])


def test_markdown_declaration_for_one_video_names_it(tmp_path):
    texts = paragraphs(30)
    written = texts[:11] + texts[12:]
    [fragment] = declaration_fragments(report_markdown(check_talk(one_video_talk(tmp_path, written, texts))))
    assert fragment["source_check"]["accept"] == [
        {"kind": "not_in_transcript", "text": texts[11], "video": "Talk", "reason": ""}
    ]


def test_markdown_offers_no_declaration_for_an_order_finding(tmp_path):
    texts = paragraphs(30)
    markdown = report_markdown(check_talk(one_video_talk(tmp_path, texts, paragraphs_5_to_7_spoken_after_20(texts))))
    assert declaration_fragments(markdown) == []
    assert "correct the order in `transcript_en.txt`" in markdown


def test_markdown_tells_how_to_get_out_of_each_kind(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts)
    talk = one_video_talk(tmp_path, texts, texts, srt=srt_of(speech[: len(speech) // 2]))
    markdown = report_markdown(check_talk(talk))
    assert "## Not in subtitles (1)\n" in markdown
    assert "The check read `source/en.srt`; a correction is a `final/en.srt` for that video" in markdown
    assert "timing_source=whisper" in markdown


def test_markdown_marks_an_accepted_finding_and_keeps_it_out_of_the_count(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note, not spoken"}
    markdown = report_markdown(check_talk(talk_with_an_unspoken_line(tmp_path, [entry])))
    assert "**clean** — the transcript, the subtitles and whisper agree, with 1 declared difference.\n" in markdown
    assert "## Declared (1)\n" in markdown
    assert "declared: tape note, not spoken" in markdown
    assert declaration_fragments(markdown) == []


def test_markdown_lists_wording_collapsed(tmp_path):
    texts = paragraphs(30)
    written = reworded(texts, 7, 5, ["quite", "otherwise"])
    markdown = report_markdown(check_talk(one_video_talk(tmp_path, written, texts)))
    assert "<details>\n<summary>Wording (1) — listed only, does not decide the verdict</summary>\n" in markdown
    spoken_words = " ".join(texts[7].split()[5:7])
    assert f"- line {body_line(8)} · `Talk` at 0:59 · quite otherwise -> {spoken_words}\n" in markdown


def test_markdown_notes_a_stale_declaration(tmp_path):
    entry = {"kind": "not_in_video", "text": "end of side one of tape", "reason": "tape note"}
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [video(srt=srt_of(speech), whisper=whisper_of(speech))],
        meta_extra={"source_check": {"accept": [entry]}},
    )
    assert '- stale declaration: not_in_video "end of side one of tape"\n' in report_markdown(check_talk(talk))


def state_files(state):
    return {path.name: path.read_bytes() for path in sorted((state / "source-check").iterdir())}


def test_publish_writes_the_report_and_the_index(tmp_path):
    report = check_talk(talk_with_an_unspoken_line(tmp_path, []))
    state = tmp_path / "state"
    publish(state, {TALK_ID: report}, now=NOON)
    assert sorted(state_files(state)) == [f"{TALK_ID}.json", f"{TALK_ID}.md", "index.json"]
    assert json.loads((state / "source-check" / f"{TALK_ID}.json").read_text(encoding="utf-8")) == report_json(report)
    assert (state / "source-check" / f"{TALK_ID}.md").read_text(encoding="utf-8") == report_markdown(report)
    index = json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))
    assert index == {
        "updated_at": "2026-11-28T12:00:00Z",
        "talks": {
            TALK_ID: {
                "verdict": "attention",
                "counts": report_json(report)["counts"],
                "no_srt": [],
                "inputs": report.inputs,
                "computed_at": "2026-11-28T12:00:00Z",
            }
        },
    }


def test_index_names_the_videos_checked_without_en_subtitles(tmp_path):
    texts = paragraphs(12)
    talk = make_talk(tmp_path, texts, [video(slug="Evening-Talk", whisper=whisper_of(speak(texts)))])
    state = tmp_path / "state"
    publish(state, {TALK_ID: check_talk(talk)}, now=NOON)
    index = json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))
    assert index["talks"][TALK_ID]["no_srt"] == ["Evening-Talk"]


def test_state_dir_keeps_other_talks(tmp_path):
    state = tmp_path / "state"
    report = check_talk(agreeing_talk(tmp_path))
    publish(state, {"1980-01-01_Another-Talk": report}, now=NOON)
    publish(state, {TALK_ID: report}, now=NOON.replace(hour=13))
    index = json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))
    assert sorted(index["talks"]) == ["1980-01-01_Another-Talk", TALK_ID]
    assert index["talks"]["1980-01-01_Another-Talk"]["computed_at"] == "2026-11-28T12:00:00Z"
    assert index["talks"][TALK_ID]["computed_at"] == "2026-11-28T13:00:00Z"
    assert index["updated_at"] == "2026-11-28T13:00:00Z"
    assert (state / "source-check" / "1980-01-01_Another-Talk.md").is_file()


def test_unchanged_run_rewrites_nothing(tmp_path):
    state = tmp_path / "state"
    talk = agreeing_talk(tmp_path)
    publish(state, {TALK_ID: check_talk(talk)}, now=NOON)
    before = state_files(state)
    stamps = {path.name: path.stat().st_mtime_ns for path in (state / "source-check").iterdir()}
    publish(state, {TALK_ID: check_talk(talk)}, now=NOON.replace(hour=18))
    assert state_files(state) == before
    assert {path.name: path.stat().st_mtime_ns for path in (state / "source-check").iterdir()} == stamps


def test_a_changed_talk_moves_its_stamp_and_the_index(tmp_path):
    state = tmp_path / "state"
    publish(state, {TALK_ID: check_talk(agreeing_talk(tmp_path / "before"))}, now=NOON)
    publish(state, {TALK_ID: check_talk(talk_with_an_unspoken_line(tmp_path / "after", []))}, now=NOON.replace(hour=13))
    index = json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))
    assert index["talks"][TALK_ID]["verdict"] == "attention"
    assert index["talks"][TALK_ID]["computed_at"] == index["updated_at"] == "2026-11-28T13:00:00Z"


def test_index_stamp_moves_forward_even_with_a_slow_clock(tmp_path):
    state = tmp_path / "state"
    publish(state, {TALK_ID: check_talk(agreeing_talk(tmp_path / "before"))}, now=NOON)
    an_hour_behind = NOON.replace(hour=11)
    publish(state, {TALK_ID: check_talk(talk_with_an_unspoken_line(tmp_path / "after", []))}, now=an_hour_behind)
    index = json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))
    assert index["updated_at"] == "2026-11-28T12:00:01Z"
    assert index["talks"][TALK_ID]["computed_at"] == "2026-11-28T12:00:01Z"


def test_a_talk_that_no_longer_has_a_video_leaves_the_state(tmp_path):
    state = tmp_path / "state"
    report = check_talk(agreeing_talk(tmp_path))
    publish(state, {TALK_ID: report, "1980-01-01_Another-Talk": report}, now=NOON)
    publish(state, {TALK_ID: None}, now=NOON.replace(hour=13))
    assert sorted(state_files(state)) == ["1980-01-01_Another-Talk.json", "1980-01-01_Another-Talk.md", "index.json"]
    index = json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))
    assert sorted(index["talks"]) == ["1980-01-01_Another-Talk"]
    assert index["updated_at"] == "2026-11-28T13:00:00Z"


def test_removing_a_talk_that_was_never_published_rewrites_nothing(tmp_path):
    state = tmp_path / "state"
    publish(state, {"1980-01-01_Another-Talk": check_talk(agreeing_talk(tmp_path))}, now=NOON)
    before = state_files(state)
    publish(state, {TALK_ID: None}, now=NOON.replace(hour=13))
    assert state_files(state) == before


def test_no_real_ids_in_the_report(tmp_path):
    talk = talk_with_an_unspoken_line(tmp_path, [])
    state = tmp_path / "state"
    publish(state, {TALK_ID: check_talk(talk)}, now=NOON)
    assert "r2MadeUpRefForTests" in (talk / "meta.yaml").read_text(encoding="utf-8")
    for name, content in state_files(state).items():
        text = content.decode("utf-8")
        assert "r2MadeUpRefForTests" not in text, name
        assert _scan(text) == [], name
        assert _scan_other_providers(text) == [], name


def test_declared_finding_names_its_author(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note", "by": "tester", "by_id": 42}
    markdown = report_markdown(check_talk(talk_with_an_unspoken_line(tmp_path, [entry])))
    assert "declared: tape note (by tester)\n" in markdown


def test_json_carries_who_accepted_and_the_declarations(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note", "by": "tester", "by_id": 42}
    [finding] = report_json(check_talk(talk_with_an_unspoken_line(tmp_path, [entry])))["findings"]
    assert finding["accepted_by"] == {"login": "tester", "id": 42}
    assert finding["accepted_declarations"] == [{"kind": "not_in_video", "video": None, "text": unspoken_words()}]
    json.dumps(finding)
