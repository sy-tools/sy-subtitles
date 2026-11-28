"""The EN source check: which inputs it reads, when it applies, and what it reports.

Every talk here is synthetic — made-up sentences, a made-up video ref — and is
built in tmp_path by make_talk().
"""

import json
import random
import subprocess

import yaml

from tools.source_check import (
    MIN_WHISPER_WORDS,
    VideoSummary,
    check_talk,
    git_blob_sha,
)
from tools.srt_utils import ms_to_time

TALK_ID = "1990-01-01_Made-Up-Talk"
HEADER = [
    "1 January 1990",
    "Made-Up Talk",
    "Nowhere Hall, Nowhere",
    "Talk Language: English | Transcript (English)",
    "",
]
WORD_MS = 400
BLOCK_WORDS = 7

_STEMS = ("bal", "cor", "dun", "fel", "gim", "hol", "jar", "kes", "lom", "mur", "nav", "pil")
_ENDINGS = ("ta", "ren", "dis", "mo", "kel", "vu", "shan", "pit", "zor", "lea")
_VOCAB = [stem + ending for stem in _STEMS for ending in _ENDINGS]


def paragraph(seed, words=24):
    rng = random.Random(seed)
    picked = [rng.choice(_VOCAB) for _ in range(words)]
    half = words // 2
    first = " ".join(picked[:half]).capitalize() + "."
    second = " ".join(picked[half:]).capitalize() + "."
    return f"{first} {second}"


def paragraphs(count, start=0):
    return [paragraph(seed) for seed in range(start, start + count)]


def body_line(nth_paragraph):
    return len(HEADER) + nth_paragraph


def speak(texts, start_ms=1000) -> list[tuple[str, int]]:
    words = [word for text in texts for word in text.split()]
    return [(word, start_ms + index * WORD_MS) for index, word in enumerate(words)]


def srt_of(speech):
    blocks = []
    for number, first in enumerate(range(0, len(speech), BLOCK_WORDS), 1):
        chunk = speech[first : first + BLOCK_WORDS]
        start, end = chunk[0][1], chunk[-1][1] + WORD_MS
        text = " ".join(word for word, _ in chunk)
        blocks.append(f"{number}\n{ms_to_time(start)} --> {ms_to_time(end)}\n{text}\n")
    return "\n".join(blocks)


def whisper_of(speech, language="en"):
    segments = []
    for number, first in enumerate(range(0, len(speech), BLOCK_WORDS)):
        chunk = speech[first : first + BLOCK_WORDS]
        segments.append(
            {
                "id": number,
                "start": chunk[0][1] / 1000,
                "end": (chunk[-1][1] + WORD_MS) / 1000,
                "text": " ".join(word for word, _ in chunk),
                "words": [{"start": ms / 1000, "end": (ms + WORD_MS) / 1000, "word": word} for word, ms in chunk],
            }
        )
    return {"language": language, "segments": segments}


def video(slug="Talk", srt=None, final_srt=None, whisper=None, sync=None):
    return {"slug": slug, "srt": srt, "final_srt": final_srt, "whisper": whisper, "sync": sync}


def make_talk(tmp_path, transcript, videos, meta_extra=None):
    talk = tmp_path / "talks" / TALK_ID
    talk.mkdir(parents=True)
    meta = {"title": "Made-Up Talk", "date": "1990-01-01", "language": "en", "videos": []}
    for entry in videos:
        listed = {"slug": entry["slug"], "title": entry["slug"], "video_ref": "r2MadeUpRefForTests"}
        if entry.get("sync"):
            listed["sync"] = entry["sync"]
        meta["videos"].append(listed)
        for rel, content in (("source/en.srt", entry.get("srt")), ("final/en.srt", entry.get("final_srt"))):
            if content is not None:
                path = talk / entry["slug"] / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(content, encoding="utf-8")
        if entry.get("whisper") is not None:
            path = talk / entry["slug"] / "source" / "whisper.json"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(entry["whisper"]), encoding="utf-8")
    meta.update(meta_extra or {})
    (talk / "meta.yaml").write_text(yaml.safe_dump(meta, allow_unicode=True, sort_keys=False), encoding="utf-8")
    if transcript is not None:
        (talk / "transcript_en.txt").write_text("\n".join(HEADER + list(transcript)) + "\n", encoding="utf-8")
    return talk


def agreeing_talk(tmp_path, count=12, **video_overrides):
    texts = paragraphs(count)
    speech = speak(texts)
    sources = {"srt": srt_of(speech), "whisper": whisper_of(speech)} | video_overrides
    return make_talk(tmp_path, texts, [video(**sources)])


def input_path(rel):
    return f"talks/{TALK_ID}/{rel}"


def test_text_only_talk_has_no_report(tmp_path):
    talk = make_talk(tmp_path, paragraphs(3), [])
    assert check_talk(talk) is None


def test_talk_whose_only_video_is_ignored_has_no_report(tmp_path):
    talk = make_talk(tmp_path, paragraphs(3), [video(sync="ignored")])
    assert check_talk(talk) is None


def test_agreeing_sources_are_clean(tmp_path):
    report = check_talk(agreeing_talk(tmp_path))
    assert report.talk_id == TALK_ID
    assert (report.verdict, report.reasons, report.findings) == ("clean", [], [])
    assert report.videos == [VideoSummary(slug="Talk", srt="source/en.srt", whisper=True)]


def test_final_en_srt_is_read_before_source(tmp_path):
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [video(srt=srt_of(speak(paragraphs(12, start=500))), final_srt=srt_of(speech), whisper=whisper_of(speech))],
    )
    report = check_talk(talk)
    assert report.videos[0].srt == "final/en.srt"
    assert input_path("Talk/final/en.srt") in report.inputs
    assert input_path("Talk/source/en.srt") not in report.inputs


def test_ignored_video_is_not_read(tmp_path):
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [
            video(slug="Talk", srt=srt_of(speech), whisper=whisper_of(speech), sync="primary"),
            video(slug="Trailer", srt="", whisper=whisper_of(speech, language="uk"), sync="ignored"),
        ],
    )
    report = check_talk(talk)
    assert report.verdict == "clean"
    assert [summary.slug for summary in report.videos] == ["Talk"]
    assert not [path for path in report.inputs if "/Trailer/" in path]


def test_empty_final_en_srt_fails_the_talk(tmp_path):
    report = check_talk(agreeing_talk(tmp_path, final_srt=""))
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: final/en.srt has no subtitle block"]
    assert report.findings == []


def test_unparsable_en_srt_fails_the_talk(tmp_path):
    report = check_talk(agreeing_talk(tmp_path, srt="not a subtitle file\njust two lines\n"))
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: source/en.srt has no subtitle block"]


def test_whisper_in_another_language_fails_an_english_talk(tmp_path):
    speech = speak(paragraphs(12))
    report = check_talk(agreeing_talk(tmp_path, whisper=whisper_of(speech, language="uk")))
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: whisper is in 'uk', the talk is in 'en'"]


def test_a_non_english_talk_does_not_read_whisper(tmp_path):
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [video(srt=srt_of(speech), whisper=whisper_of(speak(paragraphs(12, start=500)), language="hi"))],
        meta_extra={"language": "hi"},
    )
    report = check_talk(talk)
    assert report.verdict == "clean"
    assert report.videos == [VideoSummary(slug="Talk", srt="source/en.srt", whisper=False)]
    assert not [path for path in report.inputs if path.endswith("whisper.json")]


def test_no_srt_and_no_whisper_fails(tmp_path):
    talk = make_talk(tmp_path, paragraphs(12), [video()])
    report = check_talk(talk)
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: no EN subtitles and no whisper"]
    assert report.videos == [VideoSummary(slug="Talk", srt=None, whisper=False)]


def test_an_english_video_without_whisper_fails_and_is_named(tmp_path):
    report = check_talk(agreeing_talk(tmp_path, whisper=None))
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: no whisper"]


def test_a_non_english_video_without_subtitles_fails(tmp_path):
    speech = speak(paragraphs(12))
    talk = make_talk(
        tmp_path, paragraphs(12), [video(whisper=whisper_of(speech, language="hi"))], meta_extra={"language": "hi"}
    )
    report = check_talk(talk)
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: no EN subtitles, and whisper cannot witness a talk in 'hi'"]


def test_nearly_empty_whisper_against_the_subtitles_fails(tmp_path):
    texts = paragraphs(40)
    heard = speak(texts)[: MIN_WHISPER_WORDS - 1]
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speak(texts)), whisper=whisper_of(heard))])
    report = check_talk(talk)
    assert report.verdict == "failed"
    assert report.reasons == [f"Talk: whisper has {MIN_WHISPER_WORDS - 1} words against 960 in the subtitles"]


def test_a_short_recording_with_short_whisper_is_not_failed(tmp_path):
    texts = paragraphs(1)
    speech = speak(texts)
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speech), whisper=whisper_of(speech))])
    assert check_talk(talk).verdict == "clean"


def test_missing_transcript_fails(tmp_path):
    speech = speak(paragraphs(12))
    talk = make_talk(tmp_path, None, [video(srt=srt_of(speech), whisper=whisper_of(speech))])
    report = check_talk(talk)
    assert report.verdict == "failed"
    assert report.reasons == ["no transcript_en.txt"]


def test_one_unusable_video_fails_the_whole_talk(tmp_path):
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [
            video(slug="Talk", srt=srt_of(speech), whisper=whisper_of(speech), sync="primary"),
            video(slug="Puja", srt=srt_of(speech), sync="derived"),
        ],
    )
    report = check_talk(talk)
    assert report.verdict == "failed"
    assert report.reasons == ["Puja: no whisper"]


def test_inputs_carry_git_blob_shas(tmp_path):
    talk = agreeing_talk(tmp_path)
    report = check_talk(talk)
    expected = {}
    for rel in ("transcript_en.txt", "meta.yaml", "Talk/source/en.srt", "Talk/source/whisper.json"):
        hashed = subprocess.run(
            ["git", "hash-object", str(talk / rel)], capture_output=True, text=True, check=True
        ).stdout.strip()
        expected[input_path(rel)] = hashed
    assert report.inputs == expected


def test_a_failed_report_still_records_what_it_read(tmp_path):
    report = check_talk(agreeing_talk(tmp_path, whisper=None))
    assert sorted(report.inputs) == [
        input_path("Talk/source/en.srt"),
        input_path("meta.yaml"),
        input_path("transcript_en.txt"),
    ]


def test_git_blob_sha_of_empty_content():
    assert git_blob_sha(b"") == "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
