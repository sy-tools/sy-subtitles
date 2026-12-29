"""The EN source check: which inputs it reads, when it applies, and what it reports.

Every talk here is synthetic — made-up sentences, a made-up video ref — and is
built in tmp_path by make_talk().
"""

import json
import random
import shutil
import subprocess

import yaml

from tests.test_video_media import BN, VIMEO, YT
from tools.source_check import (
    DECIDING,
    MIN_WHISPER_WORDS,
    VideoSummary,
    check_talk,
    git_blob_sha,
    main,
    plan,
)
from tools.srt_utils import ms_to_time
from tools.vimeo_codec import encode_video_ref

TALK_ID = "1990-01-01_Made-Up-Talk"
OTHER_TALK_ID = "1980-01-01_Another-Talk"
GONE_TALK_ID = "1970-01-01_Removed-Talk"
# A ref nothing can decode: the check itself never reads one.
MADE_UP_REF = "r2MadeUpRefForTests"
# Made-up links. A runner can always try a Vimeo video; a YouTube one only
# through a mirror, because YouTube refuses the runners.
VIMEO_REF = encode_video_ref(VIMEO)
YOUTUBE_REF = encode_video_ref(YT)
MIRROR_REF = encode_video_ref(BN)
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


def paragraph(seed, words=3 * BLOCK_WORDS):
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


def _blocks(speech):
    block = []
    for word, ms in speech:
        if block and (len(block) == BLOCK_WORDS or ms - block[-1][1] > WORD_MS):
            yield block
            block = []
        block.append((word, ms))
    if block:
        yield block


def srt_of(speech):
    return "\n".join(
        f"{number}\n{ms_to_time(block[0][1])} --> {ms_to_time(block[-1][1] + WORD_MS)}\n"
        f"{' '.join(word for word, _ in block)}\n"
        for number, block in enumerate(_blocks(speech), 1)
    )


def whisper_of(speech, language="en"):
    segments = [
        {
            "id": number,
            "start": block[0][1] / 1000,
            "end": (block[-1][1] + WORD_MS) / 1000,
            "text": " ".join(word for word, _ in block),
            "words": [{"start": ms / 1000, "end": (ms + WORD_MS) / 1000, "word": word} for word, ms in block],
        }
        for number, block in enumerate(_blocks(speech))
    ]
    return {"language": language, "segments": segments}


def word_count(texts):
    return sum(len(text.split()) for text in texts)


def spoken_ms(spoken, nth, start_ms=1000):
    return start_ms + word_count(spoken[:nth]) * WORD_MS


def without_text(speech, spoken, nth):
    first = word_count(spoken[:nth])
    return speech[:first] + speech[first + word_count(spoken[nth : nth + 1]) :]


def video(slug="Talk", srt=None, final_srt=None, whisper=None, sync=None, ref=MADE_UP_REF, mirrors=()):
    return {
        "slug": slug,
        "srt": srt,
        "final_srt": final_srt,
        "whisper": whisper,
        "sync": sync,
        "ref": ref,
        "mirrors": mirrors,
    }


def make_talk(tmp_path, transcript, videos, meta_extra=None, talk_id=TALK_ID):
    talk = tmp_path / "talks" / talk_id
    talk.mkdir(parents=True)
    meta = {"title": "Made-Up Talk", "date": "1990-01-01", "language": "en", "videos": []}
    for entry in videos:
        listed = {"slug": entry["slug"], "title": entry["slug"]}
        if entry.get("ref"):
            listed["video_ref"] = entry["ref"]
        if entry.get("mirrors"):
            listed["media_refs"] = list(entry["mirrors"])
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


def agreeing_talk(tmp_path, count=12, talk_id=TALK_ID, **video_overrides):
    texts = paragraphs(count)
    speech = speak(texts)
    sources = {"srt": srt_of(speech), "whisper": whisper_of(speech)} | video_overrides
    return make_talk(tmp_path, texts, [video(**sources)], talk_id=talk_id)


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
    assert report.reasons == [
        f"Talk: whisper has {MIN_WHISPER_WORDS - 1} words against {word_count(texts)} in the subtitles"
    ]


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


def one_video_talk(tmp_path, written, spoken, **overrides):
    speech = speak(spoken)
    sources = {"srt": srt_of(speech), "whisper": whisper_of(speech)} | overrides
    return make_talk(tmp_path, written, [video(**sources)])


def paragraphs_5_to_7_spoken_after_20(texts):
    return texts[:4] + texts[7:20] + texts[4:7] + texts[20:]


def test_moved_paragraph_is_one_order_finding(tmp_path):
    texts = paragraphs(30)
    spoken = paragraphs_5_to_7_spoken_after_20(texts)
    report = check_talk(one_video_talk(tmp_path, texts, spoken))
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.video, finding.witness) == ("order", "Talk", "srt+whisper")
    assert (finding.line, finding.line_end) == (body_line(5), body_line(7))
    assert finding.at_ms == spoken_ms(spoken, 17)
    assert finding.text.startswith(f"spoken after lines {body_line(8)}-{body_line(20)}: {texts[4][:40]}")


def test_a_paragraph_spoken_earlier_than_written_names_the_lines_it_precedes(tmp_path):
    texts = paragraphs(30)
    spoken = texts[:4] + [texts[20]] + texts[4:20] + texts[21:]
    [finding] = check_talk(one_video_talk(tmp_path, texts, spoken)).findings
    assert (finding.kind, finding.line, finding.line_end) == ("order", body_line(21), None)
    assert finding.at_ms == spoken_ms(spoken, 4)
    assert finding.text.startswith(f"spoken before lines {body_line(5)}-{body_line(20)}: ")


def test_passage_missing_from_the_recording_is_not_in_video(tmp_path):
    texts = paragraphs(30)
    spoken = texts[:11] + texts[12:]
    report = check_talk(one_video_talk(tmp_path, texts, spoken))
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.line, finding.line_end) == ("not_in_video", body_line(12), None)
    assert finding.witness == "srt+whisper"
    assert finding.text == texts[11]
    last_block_before_the_gap = spoken_ms(spoken, 11) - BLOCK_WORDS * WORD_MS
    assert (finding.video, finding.at_ms) == ("Talk", last_block_before_the_gap)


def test_speech_both_witnesses_carry_is_not_in_transcript(tmp_path):
    texts = paragraphs(30)
    written = texts[:11] + texts[12:]
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.video, finding.witness) == ("not_in_transcript", "Talk", "srt+whisper")
    assert finding.at_ms == spoken_ms(texts, 11)
    assert (finding.line, finding.line_end) == (body_line(11), None)
    assert finding.text == texts[11]


def test_speech_the_subtitles_carry_but_whisper_does_not_raises_nothing(tmp_path):
    texts = paragraphs(30)
    written = texts[:11] + texts[12:]
    speech = speak(texts)
    talk = one_video_talk(tmp_path, written, texts, whisper=whisper_of(without_text(speech, texts, 11)))
    assert check_talk(talk).findings == []


def test_speech_only_whisper_hears_raises_nothing(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts, start_ms=60_000)
    during_the_intro = speak(paragraphs(2, start=900), start_ms=2_000)
    after_the_talk = speak(paragraphs(2, start=950), start_ms=speech[-1][1] + 5_000)
    talk = make_talk(
        tmp_path,
        texts,
        [video(srt=srt_of(speech), whisper=whisper_of(during_the_intro + speech + after_the_talk))],
    )
    report = check_talk(talk)
    assert (report.verdict, report.findings) == ("clean", [])


def with_a_whisper_loop(speech):
    phrase = speech[210:217]
    squeezed_into_the_pause = [(word, phrase[-1][1] + 10 * (index + 1)) for index, (word, _) in enumerate(phrase * 5)]
    return speech[:217] + squeezed_into_the_pause + speech[217:]


def test_whisper_loop_raises_nothing(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts)
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speech), whisper=whisper_of(with_a_whisper_loop(speech)))])
    report = check_talk(talk)
    assert (report.verdict, report.findings) == ("clean", [])


def test_whisper_loop_without_subtitles_raises_nothing(tmp_path):
    texts = paragraphs(30)
    talk = make_talk(tmp_path, texts, [video(whisper=whisper_of(with_a_whisper_loop(speak(texts))))])
    assert check_talk(talk).findings == []


def test_repeated_passage_in_the_recording_raises_nothing(tmp_path):
    texts = paragraphs(30)
    spoken = texts[:10] + [texts[9]] + texts[10:]
    report = check_talk(one_video_talk(tmp_path, texts, spoken))
    assert (report.verdict, report.findings) == ("clean", [])


def test_a_paragraph_written_twice_is_reported_once(tmp_path):
    texts = paragraphs(30)
    written = texts[:20] + [texts[9]] + texts[20:]
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.line, finding.line_end) == ("order", body_line(21), None)
    assert finding.at_ms == spoken_ms(texts, 9)
    assert finding.text.startswith(
        f"spoken before lines {body_line(11)}-{body_line(20)}, written again at line {body_line(10)}: {texts[9][:40]}"
    )
    assert len(finding.text) <= 200


def test_a_short_passage_that_only_resembles_speech_elsewhere_is_not_in_video(tmp_path):
    texts = paragraphs(30)
    echoed = texts[3].split()[:9]
    echoed[4], echoed[7] = "quite", "otherwise"
    written = texts[:20] + [" ".join(echoed)] + texts[20:]
    [finding] = check_talk(one_video_talk(tmp_path, written, texts)).findings
    assert (finding.kind, finding.line) == ("not_in_video", body_line(21))


def test_a_passage_moved_inside_one_paragraph_is_an_order_finding(tmp_path):
    texts = paragraphs(30)
    written_as_one_paragraph = [" ".join(texts)]
    spoken = paragraphs_5_to_7_spoken_after_20(texts)
    report = check_talk(one_video_talk(tmp_path, written_as_one_paragraph, spoken))
    [finding] = report.findings
    assert (finding.kind, finding.line, finding.line_end) == ("order", body_line(1), None)
    assert finding.at_ms == spoken_ms(spoken, 17)
    assert finding.text.startswith(f"spoken away from its place: {texts[4][:40]}")


def test_an_interjection_spoken_inside_the_next_paragraph_is_not_an_order_finding(tmp_path):
    texts = paragraphs(30)
    interjection = paragraph(900, words=10)
    written = texts[:10] + [interjection] + texts[10:]
    interrupted = texts[10].split()
    spoken = texts[:10] + [" ".join(interrupted[:5]), interjection, " ".join(interrupted[5:])] + texts[11:]
    report = check_talk(one_video_talk(tmp_path, written, spoken))
    assert (report.verdict, report.findings) == ("clean", [])


def test_a_stage_direction_in_brackets_is_not_expected_in_the_recording(tmp_path):
    texts = paragraphs(30)
    written = list(texts)
    written[5] = f"{texts[5]} [{paragraph(900, words=12)}]"
    written.insert(12, f"({paragraph(901)})")
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert (report.verdict, report.findings) == ("clean", [])


def test_an_aside_written_in_parentheses_and_spoken_is_not_missing_from_the_transcript(tmp_path):
    texts = paragraphs(30)
    written = texts[:11] + [f"({texts[11]})"] + texts[12:]
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert (report.verdict, report.findings) == ("clean", [])


def test_a_speakers_name_before_a_colon_is_not_expected_in_the_recording(tmp_path):
    texts = paragraphs(30)
    unheard_exchange = "Sahaja Yogi: Balta corren dunta. Shri Mataji: Felmo gimkel holvu. Another Sahaja Yogi: Jarpit."
    written = texts[:12] + [unheard_exchange] + [f"Shri Mataji: {text}" for text in texts[12:]]
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert (report.verdict, report.findings) == ("clean", [])


def test_an_unspoken_passage_is_reported_whole_around_a_stage_direction(tmp_path):
    texts = paragraphs(30)
    unspoken = f"{paragraph(900, words=9)} (laughter) {paragraph(901, words=9)}"
    written = texts[:12] + [unspoken] + texts[12:]
    [finding] = check_talk(one_video_talk(tmp_path, written, texts)).findings
    assert (finding.kind, finding.line, finding.text) == ("not_in_video", body_line(13), unspoken)


def test_a_passage_whisper_hears_only_a_snatch_of_is_one_finding(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts)
    first, last = word_count(texts[:12]), word_count(texts[:15])
    snatch = speech[first + 4 * BLOCK_WORDS : first + 5 * BLOCK_WORDS]
    talk = one_video_talk(
        tmp_path,
        texts,
        texts,
        srt=srt_of(speech[:first] + speech[last:]),
        whisper=whisper_of(speech[:first] + snatch + speech[last:]),
    )
    [finding] = check_talk(talk).findings
    assert (finding.kind, finding.line, finding.line_end) == ("not_in_video", body_line(13), body_line(15))
    assert finding.witness == "srt"


def test_transcript_passage_missing_from_subtitles(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts)
    talk = one_video_talk(tmp_path, texts, texts, srt=srt_of(without_text(speech, texts, 12)))
    report = check_talk(talk)
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.video, finding.witness) == ("not_in_subtitles", "Talk", "whisper")
    assert (finding.line, finding.line_end) == (body_line(13), None)
    assert finding.at_ms == spoken_ms(texts, 12)
    assert finding.text == texts[12]


def test_subtitles_that_stop_before_the_recording_does(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts)
    talk = one_video_talk(tmp_path, texts, texts, srt=srt_of(speech[: word_count(texts[:18])]))
    [finding] = check_talk(talk).findings
    assert (finding.kind, finding.line, finding.line_end) == ("not_in_subtitles", body_line(19), body_line(30))
    assert finding.at_ms == spoken_ms(texts, 18)
    assert len(finding.text) <= 200
    assert finding.text.startswith(texts[18])


def test_without_srt_a_missing_passage_is_witnessed_by_whisper_only(tmp_path):
    texts = paragraphs(30)
    spoken = texts[:11] + texts[13:]
    talk = make_talk(tmp_path, texts, [video(whisper=whisper_of(speak(spoken)))])
    report = check_talk(talk)
    assert report.verdict == "attention"
    assert report.videos == [VideoSummary(slug="Talk", srt=None, whisper=True)]
    [finding] = report.findings
    assert (finding.kind, finding.witness) == ("not_in_video", "whisper")
    assert (finding.line, finding.line_end) == (body_line(12), body_line(13))


def with_an_unspoken_paragraph(texts, words):
    return texts[:12] + [paragraph(900, words=words)] + texts[12:]


def test_a_passage_counts_from_eight_words(tmp_path):
    texts = paragraphs(30)
    seven = check_talk(one_video_talk(tmp_path / "seven", with_an_unspoken_paragraph(texts, 7), texts))
    eight = check_talk(one_video_talk(tmp_path / "eight", with_an_unspoken_paragraph(texts, 8), texts))
    assert (seven.verdict, seven.findings) == ("clean", [])
    assert [(finding.kind, finding.witness) for finding in eight.findings] == [("not_in_video", "srt+whisper")]


def test_without_srt_an_absence_counts_from_thirty_words(tmp_path):
    texts = paragraphs(30)
    heard = whisper_of(speak(texts))
    just_under = make_talk(tmp_path / "under", with_an_unspoken_paragraph(texts, 29), [video(whisper=heard)])
    just_over = make_talk(tmp_path / "over", with_an_unspoken_paragraph(texts, 30), [video(whisper=heard)])
    assert (check_talk(just_under).verdict, check_talk(just_under).findings) == ("clean", [])
    assert [(finding.kind, finding.witness) for finding in check_talk(just_over).findings] == [
        ("not_in_video", "whisper")
    ]


HEADER_REPEATED = "Made-Up Talk. Nowhere Hall, Nowhere, 1 January 1990."


def test_a_first_body_line_that_repeats_the_header_is_not_expected_in_the_recording(tmp_path):
    texts = paragraphs(30)
    report = check_talk(one_video_talk(tmp_path, [HEADER_REPEATED, *texts], texts))
    assert (report.verdict, report.findings) == ("clean", [])


def test_a_first_body_line_three_quarters_made_of_the_header_repeats_it(tmp_path):
    texts = paragraphs(30)
    two_words_of_eight_are_new = "Made-Up Talk. Old Borough, Nowhere Hall, 1990."
    report = check_talk(one_video_talk(tmp_path, [two_words_of_eight_are_new, *texts], texts))
    assert (report.verdict, report.findings) == ("clean", [])


def test_a_first_body_line_with_more_words_of_its_own_is_still_expected(tmp_path):
    texts = paragraphs(30)
    three_words_of_eight_are_new = "Made-Up Talk in Old Borough, Nowhere, 1990."
    [finding] = check_talk(one_video_talk(tmp_path, [three_words_of_eight_are_new, *texts], texts)).findings
    assert (finding.kind, finding.line, finding.text) == ("not_in_video", body_line(1), three_words_of_eight_are_new)


def test_real_speech_that_names_the_talk_is_still_expected(tmp_path):
    texts = paragraphs(30)
    opening = "Today we celebrate the Made-Up Talk here in Nowhere Hall with great joy."
    [finding] = check_talk(one_video_talk(tmp_path, [opening, *texts], texts)).findings
    assert (finding.kind, finding.line, finding.text) == ("not_in_video", body_line(1), opening)


def test_the_header_is_also_the_title_and_date_in_meta_yaml(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts)
    line = "“Balta corren dunta”, Made-Up Talk, Nowhere Hall, 01 January 1990."
    sources = [video(srt=srt_of(speech), whisper=whisper_of(speech))]
    named_in_meta = make_talk(
        tmp_path / "named", [line, *texts], sources, meta_extra={"title": "Made-Up Talk: Balta Corren Dunta"}
    )
    not_named = make_talk(tmp_path / "not-named", [line, *texts], sources)
    assert check_talk(named_in_meta).findings == []
    assert [finding.kind for finding in check_talk(not_named).findings] == ["not_in_video"]


def test_a_date_written_another_way_is_still_the_headers_date(tmp_path):
    texts = paragraphs(30)
    line = "Made-Up Talk. Nowhere Hall, Nowhere, January 1st, 1990."
    report = check_talk(one_video_talk(tmp_path, [line, *texts], texts))
    assert (report.verdict, report.findings) == ("clean", [])


def test_only_the_first_body_line_can_repeat_the_header(tmp_path):
    texts = paragraphs(30)
    written = [texts[0], HEADER_REPEATED, *texts[1:]]
    [finding] = check_talk(one_video_talk(tmp_path, written, texts)).findings
    assert (finding.kind, finding.line, finding.text) == ("not_in_video", body_line(2), HEADER_REPEATED)


def test_an_unspoken_line_after_the_repeated_header_is_still_reported(tmp_path):
    texts = paragraphs(30)
    aside = paragraph(900, words=10)
    [finding] = check_talk(one_video_talk(tmp_path, [HEADER_REPEATED, aside, *texts], texts)).findings
    assert (finding.kind, finding.line, finding.line_end, finding.text) == ("not_in_video", body_line(2), None, aside)


def test_without_srt_a_whisper_that_heard_nothing_is_never_clean(tmp_path):
    texts = paragraphs(12)
    talk = make_talk(tmp_path, texts, [video(whisper={"language": "en", "segments": []})])
    report = check_talk(talk)
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.witness) == ("not_in_video", "whisper")
    assert (finding.line, finding.line_end) == (body_line(1), body_line(12))
    assert (finding.video, finding.at_ms) == (None, None)


def test_without_srt_a_moved_paragraph_is_order_witnessed_by_whisper(tmp_path):
    texts = paragraphs(30)
    spoken = paragraphs_5_to_7_spoken_after_20(texts)
    talk = make_talk(tmp_path, texts, [video(whisper=whisper_of(speak(spoken)))])
    [finding] = check_talk(talk).findings
    assert (finding.kind, finding.witness) == ("order", "whisper")
    assert (finding.line, finding.line_end) == (body_line(5), body_line(7))


def test_slices_share_one_transcript(tmp_path):
    texts = paragraphs(30)
    first, second = speak(texts[:15]), speak(texts[15:22] + texts[23:])
    talk = make_talk(
        tmp_path,
        texts,
        [
            video(slug="Part-1", srt=srt_of(first), whisper=whisper_of(first), sync="independent"),
            video(slug="Part-2", srt=srt_of(second), whisper=whisper_of(second), sync="independent"),
        ],
    )
    [finding] = check_talk(talk).findings
    assert (finding.kind, finding.line, finding.line_end) == ("not_in_video", body_line(23), None)
    assert finding.video == "Part-2"


def test_a_full_recording_and_its_shorter_cut_agree_with_one_transcript(tmp_path):
    texts = paragraphs(30)
    talk_only = speak(texts)
    with_the_ceremony = speak(texts, start_ms=600_000)
    talk = make_talk(
        tmp_path,
        texts,
        [
            video(slug="Puja", srt=srt_of(with_the_ceremony), whisper=whisper_of(with_the_ceremony), sync="primary"),
            video(slug="Puja-Talk", srt=srt_of(talk_only), whisper=whisper_of(talk_only), sync="derived"),
        ],
    )
    report = check_talk(talk)
    assert (report.verdict, report.findings) == ("clean", [])


def replaced(texts, nth, first_word, count, replacement):
    words = texts[nth].split()
    words[first_word : first_word + count] = replacement
    return texts[:nth] + [" ".join(words)] + texts[nth + 1 :]


def reworded(texts, nth, first_word, replacement):
    return replaced(texts, nth, first_word, len(replacement), replacement)


def test_two_word_difference_is_wording_and_keeps_the_talk_clean(tmp_path):
    texts = paragraphs(30)
    written = reworded(texts, 7, 5, ["quite", "otherwise"])
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert report.verdict == "clean"
    [finding] = report.findings
    assert (finding.kind, finding.video, finding.witness) == ("wording", "Talk", "srt+whisper")
    assert (finding.line, finding.line_end) == (body_line(8), None)
    assert finding.at_ms == spoken_ms(texts, 7)
    spoken_words = " ".join(texts[7].split()[5:7])
    assert finding.text == f"quite otherwise -> {spoken_words}"


def without_words(texts, nth, first_word, count):
    return replaced(texts, nth, first_word, count, [])


def test_words_the_transcript_lacks_are_wording_quoted_with_their_neighbours(tmp_path):
    texts = paragraphs(30)
    written = without_words(texts, 7, 4, 2)
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert report.verdict == "clean"
    [finding] = report.findings
    assert (finding.kind, finding.video, finding.witness) == ("wording", "Talk", "srt+whisper")
    assert (finding.line, finding.line_end) == (body_line(8), None)
    assert finding.at_ms == spoken_ms(texts, 7)
    before, first, second, after = texts[7].split()[3:7]
    assert finding.text == f"{before} {after} -> {before} {first} {second} {after}"


def test_words_only_the_transcript_has_are_wording_quoted_with_their_neighbours(tmp_path):
    texts = paragraphs(30)
    spoken = without_words(texts, 7, 4, 2)
    report = check_talk(one_video_talk(tmp_path, texts, spoken))
    assert report.verdict == "clean"
    [finding] = report.findings
    assert (finding.kind, finding.line, finding.at_ms) == ("wording", body_line(8), spoken_ms(spoken, 7))
    before, first, second, after = texts[7].split()[3:7]
    assert finding.text == f"{before} {first} {second} {after} -> {before} {after}"


def test_a_last_word_the_transcript_lacks_is_quoted_with_the_word_before_it(tmp_path):
    texts = paragraphs(30)
    last = len(texts[29].split()) - 1
    written = without_words(texts, 29, last, 1)
    [finding] = check_talk(one_video_talk(tmp_path, written, texts)).findings
    before, word = texts[29].split()[-2:]
    assert (finding.kind, finding.line, finding.text) == ("wording", body_line(30), f"{before} -> {before} {word}")


def test_a_missing_word_whisper_does_not_hear_is_not_listed(tmp_path):
    texts = paragraphs(30)
    written = without_words(texts, 7, 4, 1)
    talk = one_video_talk(tmp_path, written, texts, whisper=whisper_of(speak(written)))
    assert check_talk(talk).findings == []


def test_an_extra_word_whisper_does_hear_is_not_listed(tmp_path):
    texts = paragraphs(30)
    subtitled = without_words(texts, 7, 4, 1)
    talk = one_video_talk(tmp_path, texts, texts, srt=srt_of(speak(subtitled)))
    assert check_talk(talk).findings == []


def test_an_aside_marked_as_unspoken_is_not_an_extra_word(tmp_path):
    texts = paragraphs(30)
    words = texts[7].split()
    written = texts[:7] + [" ".join([*words[:5], "[laughter]", *words[5:]])] + texts[8:]
    assert check_talk(one_video_talk(tmp_path, written, texts)).findings == []


def test_a_reworded_last_word_of_a_paragraph_is_one_finding(tmp_path):
    texts = paragraphs(30)
    last = len(texts[7].split()) - 1
    written = reworded(texts, 7, last, ["otherwise."])
    [finding] = check_talk(one_video_talk(tmp_path, written, texts)).findings
    assert (finding.kind, finding.line) == ("wording", body_line(8))
    assert finding.text == f"otherwise. -> {texts[7].split()[-1]}"


def test_words_spoken_where_the_transcript_has_a_note_are_quoted_with_the_note(tmp_path):
    texts = paragraphs(30)
    words = texts[7].split()
    written = texts[:7] + [" ".join([*words[:4], "[laughter]", *words[5:]])] + texts[8:]
    [finding] = check_talk(one_video_talk(tmp_path, written, texts)).findings
    before, word, after = words[3:6]
    assert (finding.kind, finding.text) == ("wording", f"{before} [laughter] {after} -> {before} {word} {after}")


def test_a_word_added_before_a_pause_is_heard_with_the_word_after_the_pause(tmp_path):
    texts = paragraphs(30)
    written = without_words(texts, 7, 4, 1)
    speech = speak(texts)
    resumes = word_count(texts[:7]) + 5
    paused = speech[:resumes] + [(word, ms + 10_000) for word, ms in speech[resumes:]]
    talk = make_talk(tmp_path, written, [video(srt=srt_of(paused), whisper=whisper_of(paused))])
    [finding] = check_talk(talk).findings
    before, word, after = texts[7].split()[3:6]
    assert (finding.kind, finding.text) == ("wording", f"{before} {after} -> {before} {word} {after}")


def test_a_difference_whisper_does_not_share_is_not_listed(tmp_path):
    texts = paragraphs(30)
    subtitled = reworded(texts, 7, 5, ["quite", "otherwise"])
    talk = one_video_talk(tmp_path, texts, texts, srt=srt_of(speak(subtitled)))
    report = check_talk(talk)
    assert (report.verdict, report.findings) == ("clean", [])


def kinds_and_texts(report):
    return [(finding.kind, finding.text) for finding in report.findings]


def kinds(report):
    return [finding.kind for finding in report.findings]


def test_four_word_difference_is_wording_and_keeps_the_talk_clean(tmp_path):
    texts = paragraphs(30)
    written = reworded(texts, 7, 5, ["quite", "otherwise", "than", "said"])
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert report.verdict == "clean"
    [finding] = report.findings
    assert (finding.kind, finding.video, finding.witness) == ("wording", "Talk", "srt+whisper")
    assert (finding.line, finding.at_ms) == (body_line(8), spoken_ms(texts, 7))
    spoken_words = " ".join(texts[7].split()[5:9])
    assert finding.text == f"quite otherwise than said -> {spoken_words}"


def test_reworded_words_are_wording_up_to_seven_a_side_and_a_passage_from_eight(tmp_path):
    texts = paragraphs(30)
    seven = check_talk(one_video_talk(tmp_path / "seven", replaced(texts, 7, 5, 7, ["quite", "otherwise"]), texts))
    eight = check_talk(one_video_talk(tmp_path / "eight", replaced(texts, 7, 5, 8, ["quite", "otherwise"]), texts))
    spoken_words = " ".join(texts[7].split()[5:12])
    assert (seven.verdict, kinds_and_texts(seven)) == ("clean", [("wording", f"quite otherwise -> {spoken_words}")])
    assert (eight.verdict, kinds(eight)) == ("attention", ["not_in_transcript"])


def test_words_the_transcript_lacks_are_wording_up_to_seven_and_a_passage_from_eight(tmp_path):
    texts = paragraphs(30)
    seven = check_talk(one_video_talk(tmp_path / "seven", without_words(texts, 7, 4, 7), texts))
    eight = check_talk(one_video_talk(tmp_path / "eight", without_words(texts, 7, 4, 8), texts))
    before, *added, after = texts[7].split()[3:12]
    lacking_them = f"{before} {after} -> {before} {' '.join(added)} {after}"
    assert (seven.verdict, kinds_and_texts(seven)) == ("clean", [("wording", lacking_them)])
    assert (eight.verdict, kinds(eight)) == ("attention", ["not_in_transcript"])


def test_words_only_the_transcript_has_are_wording_up_to_seven_and_a_passage_from_eight(tmp_path):
    texts = paragraphs(30)
    seven = check_talk(one_video_talk(tmp_path / "seven", texts, without_words(texts, 7, 4, 7)))
    eight = check_talk(one_video_talk(tmp_path / "eight", texts, without_words(texts, 7, 4, 8)))
    before, *left_out, after = texts[7].split()[3:12]
    holding_them = f"{before} {' '.join(left_out)} {after} -> {before} {after}"
    assert (seven.verdict, kinds_and_texts(seven)) == ("clean", [("wording", holding_them)])
    assert (eight.verdict, kinds(eight)) == ("attention", ["not_in_video"])


def added_before(texts, nth, words):
    return replaced(texts, nth - 1, len(texts[nth - 1].split()), 0, words)


def test_a_first_word_left_out_beside_a_long_run_of_added_words_is_asked_for_alone(tmp_path):
    texts = paragraphs(30)
    without_it = without_words(texts, 7, 0, 1)
    first, second = texts[7].split()[:2]

    def found(added, as_whisper_has_them):
        subtitles = srt_of(speak(added_before(without_it, 7, added)))
        whisper = whisper_of(speak(added_before(without_it, 7, as_whisper_has_them)))
        talk = one_video_talk(tmp_path / str(len(added)), texts, texts, srt=subtitles, whisper=whisper)
        return kinds_and_texts(check_talk(talk))

    assert found(["quite", "otherwise", "said"], ["quite", "else", "said"]) == []
    assert found(["quite", "otherwise", "than", "said"], ["quite", "otherwise", "then", "said"]) == [
        ("wording", f"{first} {second} -> {second}")
    ]


def test_a_first_word_reworded_is_not_listed_as_left_out_when_whisper_does_not_carry_the_rewording(tmp_path):
    texts = paragraphs(30)
    subtitled = added_before(without_words(texts, 7, 0, 1), 7, ["otherwise"])
    last = len(texts[6].split()) - 1
    heard = reworded(subtitled, 6, last, ["misheard"])
    talk = one_video_talk(tmp_path, texts, texts, srt=srt_of(speak(subtitled)), whisper=whisper_of(speak(heard)))
    assert check_talk(talk).findings == []


def test_a_first_word_reworded_into_several_is_one_finding_when_whisper_carries_them(tmp_path):
    texts = paragraphs(30)
    spoken = added_before(without_words(texts, 7, 0, 1), 7, ["quite", "otherwise", "than", "said"])
    first = texts[7].split()[0]
    assert kinds_and_texts(check_talk(one_video_talk(tmp_path, texts, spoken))) == [
        ("wording", f"{first} -> quite otherwise than said")
    ]


def test_a_note_inside_a_difference_does_not_count_towards_its_length(tmp_path):
    texts = paragraphs(30)
    note = "(nobody said any of these eight words here)"
    written = replaced(texts, 7, 5, 2, [note, "quite", "otherwise"])
    report = check_talk(one_video_talk(tmp_path, written, texts))
    spoken_words = " ".join(texts[7].split()[5:7])
    assert (report.verdict, kinds_and_texts(report)) == (
        "clean",
        [("wording", f"{note} quite otherwise -> {spoken_words}")],
    )


def keeping_two_words_of_eight(texts, nth, first_word):
    kept = first_word + 3
    return without_words(without_words(texts, nth, kept + 2, 3), nth, first_word, 3)


def test_words_left_out_inside_a_passage_missing_from_the_recording_are_not_listed_again(tmp_path):
    texts = paragraphs(30)
    report = check_talk(one_video_talk(tmp_path, texts, keeping_two_words_of_eight(texts, 7, 4)))
    assert kinds_and_texts(report) == [("not_in_video", " ".join(texts[7].split()[4:12]))]


def test_words_added_inside_speech_the_transcript_lacks_are_not_listed_again(tmp_path):
    texts = paragraphs(30)
    report = check_talk(one_video_talk(tmp_path, keeping_two_words_of_eight(texts, 7, 4), texts))
    assert kinds_and_texts(report) == [("not_in_transcript", " ".join(texts[7].split()[4:12]))]


def test_a_rewording_inside_a_missing_passage_is_still_listed_for_the_words_spoken_instead(tmp_path):
    texts = paragraphs(30)
    spoken = replaced(keeping_two_words_of_eight(texts, 7, 4), 7, 4, 0, ["quite", "otherwise"])
    report = check_talk(one_video_talk(tmp_path, texts, spoken))
    missing = texts[7].split()[4:12]
    assert kinds_and_texts(report) == [
        ("not_in_video", " ".join(missing)),
        ("wording", f"{' '.join(missing[:3])} -> quite otherwise"),
    ]


def test_a_non_english_talk_is_compared_with_its_srt_only(tmp_path):
    texts = paragraphs(30)
    speech = speak(paragraphs_5_to_7_spoken_after_20(texts))
    unrelated_whisper = whisper_of(speak(paragraphs(30, start=500)), language="hi")
    talk = make_talk(
        tmp_path, texts, [video(srt=srt_of(speech), whisper=unrelated_whisper)], meta_extra={"language": "hi"}
    )
    report = check_talk(talk)
    assert report.verdict == "attention"
    [finding] = report.findings
    assert (finding.kind, finding.witness) == ("order", "srt")
    assert (finding.line, finding.line_end) == (body_line(5), body_line(7))


def test_a_non_english_passage_absent_from_the_subtitles_is_witnessed_by_the_srt(tmp_path):
    texts = paragraphs(30)
    speech = speak(texts[:11] + texts[12:])
    talk = make_talk(tmp_path, texts, [video(srt=srt_of(speech))], meta_extra={"language": "hi"})
    [finding] = check_talk(talk).findings
    assert (finding.kind, finding.line, finding.witness) == ("not_in_video", body_line(12), "srt")


def test_subtitles_and_whisper_of_different_recordings_fail(tmp_path):
    texts = paragraphs(30)
    talk = one_video_talk(tmp_path, texts, texts, whisper=whisper_of(speak(paragraphs(30, start=500))))
    report = check_talk(talk)
    assert report.verdict == "failed"
    assert report.reasons == ["Talk: whisper hears 0% of the subtitles' words at their times"]
    assert report.findings == []


def talk_with_an_unspoken_line(tmp_path, accept, slug="Talk"):
    texts = paragraphs(30)
    spoken = texts[:11] + texts[12:]
    speech = speak(spoken)
    return make_talk(
        tmp_path,
        texts,
        [video(slug=slug, srt=srt_of(speech), whisper=whisper_of(speech))],
        meta_extra={"source_check": {"accept": accept}},
    )


def unspoken_words(first=3, count=6):
    return " ".join(paragraph(11).split()[first : first + count])


def test_declaration_accepts_its_finding_and_the_talk_is_clean(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note, not spoken"}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [entry]))
    assert (report.verdict, report.reasons) == ("clean", [])
    [finding] = report.findings
    assert (finding.kind, finding.accepted) == ("not_in_video", "tape note, not spoken")


def test_declaration_author_reaches_the_finding(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note", "by": "tester", "by_id": 42}
    [finding] = check_talk(talk_with_an_unspoken_line(tmp_path, [entry])).findings
    assert finding.accepted_by == {"login": "tester", "id": 42}


def test_declaration_without_author_is_still_honoured(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note"}
    [finding] = check_talk(talk_with_an_unspoken_line(tmp_path, [entry])).findings
    assert (finding.accepted, finding.accepted_by) == ("tape note", None)


def test_a_declared_id_that_is_not_a_number_is_dropped(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "reason": "tape note", "by": "tester", "by_id": "42x"}
    [finding] = check_talk(talk_with_an_unspoken_line(tmp_path, [entry])).findings
    assert finding.accepted_by == {"login": "tester", "id": None}


def test_every_accepting_declaration_is_listed(tmp_path):
    first = {"kind": "not_in_video", "text": unspoken_words(first=0, count=4), "reason": "one"}
    second = {"kind": "not_in_video", "text": unspoken_words(first=2, count=4), "video": "Talk", "reason": "two"}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [first, second]))
    [finding] = report.findings
    assert finding.accepted == "one"
    assert finding.accepted_declarations == [
        {"kind": "not_in_video", "video": None, "text": first["text"]},
        {"kind": "not_in_video", "video": "Talk", "text": second["text"]},
    ]
    assert report.reasons == []


def test_unaccepted_finding_lists_no_declarations(tmp_path):
    [finding] = check_talk(talk_with_an_unspoken_line(tmp_path, [])).findings
    assert (finding.accepted_by, finding.accepted_declarations) == (None, [])


def test_declaration_is_matched_on_words_not_on_punctuation_or_case(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words().upper().replace(" ", ",  "), "reason": "tape note"}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [entry]))
    assert report.verdict == "clean"


def test_declaration_naming_its_video_accepts_the_finding_there(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "video": "Talk", "reason": "tape note"}
    assert check_talk(talk_with_an_unspoken_line(tmp_path, [entry])).verdict == "clean"


def test_declaration_for_another_video_accepts_nothing(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words(), "video": "Puja", "reason": "tape note"}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [entry]))
    assert report.verdict == "attention"
    assert report.findings[0].accepted is None
    assert report.reasons == [f'stale declaration: not_in_video "{unspoken_words()}"']


def test_declaration_of_another_kind_accepts_nothing(tmp_path):
    entry = {"kind": "order", "text": unspoken_words(), "reason": "tape note"}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [entry]))
    assert report.verdict == "attention"
    assert report.reasons == [f'stale declaration: order "{unspoken_words()}"']


def test_stale_declaration_is_reported_and_does_not_change_the_verdict(tmp_path):
    entry = {"kind": "not_in_video", "text": "end of side one of tape", "reason": "tape note"}
    texts = paragraphs(12)
    speech = speak(texts)
    talk = make_talk(
        tmp_path,
        texts,
        [video(srt=srt_of(speech), whisper=whisper_of(speech))],
        meta_extra={"source_check": {"accept": [entry]}},
    )
    report = check_talk(talk)
    assert report.verdict == "clean"
    assert report.reasons == ['stale declaration: not_in_video "end of side one of tape"']


def test_declaration_without_reason_is_ignored(tmp_path):
    entry = {"kind": "not_in_video", "text": unspoken_words()}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [entry]))
    assert report.verdict == "attention"
    assert report.findings[0].accepted is None
    assert report.reasons == [f'declaration ignored, it gives no reason: not_in_video "{unspoken_words()}"']


def test_declaration_that_names_no_passage_is_ignored(tmp_path):
    accept = [
        {"kind": "not_in_video", "text": "", "reason": "accept everything"},
        {"kind": "not_in_video", "text": unspoken_words(count=2), "reason": "two words could be anywhere"},
    ]
    report = check_talk(talk_with_an_unspoken_line(tmp_path, accept))
    assert report.verdict == "attention"
    assert report.reasons == [
        'declaration ignored, it names fewer than 3 words: not_in_video ""',
        f'declaration ignored, it names fewer than 3 words: not_in_video "{unspoken_words(count=2)}"',
    ]


def test_declaration_of_a_kind_that_does_not_decide_is_ignored(tmp_path):
    entry = {"kind": "wording", "text": unspoken_words(), "reason": "just in case"}
    report = check_talk(talk_with_an_unspoken_line(tmp_path, [entry]))
    assert report.verdict == "attention"
    assert report.reasons == [f'declaration ignored, wording is not a deciding kind: wording "{unspoken_words()}"']


def test_a_failed_check_says_nothing_about_declarations(tmp_path):
    entry = {"kind": "not_in_video", "text": "end of side one of tape", "reason": "tape note"}
    texts = paragraphs(12)
    talk = make_talk(
        tmp_path, texts, [video(srt=srt_of(speak(texts)))], meta_extra={"source_check": {"accept": [entry]}}
    )
    report = check_talk(talk)
    assert (report.verdict, report.reasons) == ("failed", ["Talk: no whisper"])


def test_cli_prints_the_verdict_and_exits_zero_for_attention(tmp_path, capsys):
    talk = talk_with_an_unspoken_line(tmp_path, [])
    assert main(["--talk-dir", str(talk)]) == 0
    assert capsys.readouterr().out == f"{TALK_ID}: attention (1 not_in_video)\n"


def test_cli_prints_why_a_check_failed(tmp_path, capsys):
    assert main(["--talk-dir", str(agreeing_talk(tmp_path, whisper=None))]) == 0
    assert capsys.readouterr().out == f"{TALK_ID}: failed (Talk: no whisper)\n"


def test_cli_says_a_text_only_talk_is_not_checked(tmp_path, capsys):
    assert main(["--talk-dir", str(make_talk(tmp_path, paragraphs(3), []))]) == 0
    assert capsys.readouterr().out == f"{TALK_ID}: not checked (no video)\n"


def test_cli_writes_the_report_in_both_forms(tmp_path, capsys):
    talk = talk_with_an_unspoken_line(tmp_path, [])
    as_json, as_markdown = tmp_path / "out" / "report.json", tmp_path / "out" / "report.md"
    assert main(["--talk-dir", str(talk), "--json", str(as_json), "--md", str(as_markdown)]) == 0
    assert json.loads(as_json.read_text(encoding="utf-8"))["verdict"] == "attention"
    assert as_markdown.read_text(encoding="utf-8").startswith(f"# EN source check: {TALK_ID}\n")


def test_cli_rejects_bad_arguments_with_exit_code_2(tmp_path, capsys):
    for argv in (
        [],
        ["--talk-dir", str(tmp_path / "talks" / "No-Such-Talk")],
        ["--talk-dir", "a", "--talk-dir", "b", "--json", "out.json"],
        ["--state-dir", str(tmp_path / "state")],
    ):
        try:
            code = main(argv)
        except SystemExit as exit_:
            code = exit_.code
        assert code == 2, argv


def test_only_deciding_findings_make_attention(tmp_path):
    texts = paragraphs(30)
    written = reworded(texts[:11] + texts[12:], 3, 5, ["quite", "otherwise"])
    report = check_talk(one_video_talk(tmp_path, written, texts))
    assert report.verdict == "attention"
    assert sorted(finding.kind for finding in report.findings) == ["not_in_transcript", "wording"]
    assert [finding.kind for finding in report.findings if finding.kind in DECIDING] == ["not_in_transcript"]


def state_index(state):
    return json.loads((state / "source-check" / "index.json").read_text(encoding="utf-8"))


def test_cli_state_dir_writes_no_record_for_a_text_only_talk(tmp_path):
    talk = make_talk(tmp_path, paragraphs(3), [])
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk)]) == 0
    assert [path for path in state.rglob("*") if path.is_file()] == []


def test_cli_state_dir_removes_the_record_of_a_talk_that_is_text_only_now(tmp_path):
    talk = agreeing_talk(tmp_path)
    other = agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID)
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk), "--talk-dir", str(other)]) == 0
    assert sorted(state_index(state)["talks"]) == [OTHER_TALK_ID, TALK_ID]

    meta = yaml.safe_load((talk / "meta.yaml").read_text(encoding="utf-8"))
    meta["videos"] = []
    (talk / "meta.yaml").write_text(yaml.safe_dump(meta), encoding="utf-8")
    shutil.rmtree(talk / "Talk")
    assert main(["--state-dir", str(state), "--talk-dir", str(talk)]) == 0

    assert sorted(state_index(state)["talks"]) == [OTHER_TALK_ID]
    assert not (state / "source-check" / f"{TALK_ID}.json").exists()
    assert not (state / "source-check" / f"{TALK_ID}.md").exists()


def test_cli_state_dir_removes_the_record_of_a_talk_whose_video_is_ignored_now(tmp_path):
    talk = agreeing_talk(tmp_path)
    other = agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID)
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk), "--talk-dir", str(other)]) == 0
    assert sorted(state_index(state)["talks"]) == [OTHER_TALK_ID, TALK_ID]

    meta = yaml.safe_load((talk / "meta.yaml").read_text(encoding="utf-8"))
    meta["videos"][0]["sync"] = "ignored"
    (talk / "meta.yaml").write_text(yaml.safe_dump(meta), encoding="utf-8")
    assert main(["--state-dir", str(state), "--talk-dir", str(talk)]) == 0

    assert sorted(state_index(state)["talks"]) == [OTHER_TALK_ID]
    assert sorted(path.name for path in (state / "source-check").iterdir()) == [
        f"{OTHER_TALK_ID}.json",
        f"{OTHER_TALK_ID}.md",
        "index.json",
    ]


def test_cli_state_dir_all_refreshes_every_talk_under_the_root(tmp_path):
    talk = agreeing_talk(tmp_path)
    other = agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID)
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk), "--talk-dir", str(other)]) == 0
    stale = state_index(state)["talks"][OTHER_TALK_ID]["inputs"]
    with (other / "transcript_en.txt").open("a", encoding="utf-8") as transcript:
        transcript.write("One more line.\n")

    assert main(["--state-dir", str(state), "--all", "--root", str(tmp_path)]) == 0

    assert state_index(state)["talks"][OTHER_TALK_ID]["inputs"] != stale


def test_cli_state_dir_all_drops_a_record_whose_talk_directory_is_gone(tmp_path):
    talk = agreeing_talk(tmp_path)
    other = agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID)
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk), "--talk-dir", str(other)]) == 0
    shutil.rmtree(other)

    assert main(["--state-dir", str(state), "--all", "--root", str(tmp_path)]) == 0

    assert sorted(state_index(state)["talks"]) == [TALK_ID]
    assert sorted(path.name for path in (state / "source-check").iterdir()) == [
        f"{TALK_ID}.json",
        f"{TALK_ID}.md",
        "index.json",
    ]


def test_cli_state_dir_all_drops_the_record_of_a_talk_that_is_text_only_now(tmp_path):
    talk = agreeing_talk(tmp_path)
    other = agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID)
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk), "--talk-dir", str(other)]) == 0
    meta = yaml.safe_load((other / "meta.yaml").read_text(encoding="utf-8"))
    meta["videos"] = []
    (other / "meta.yaml").write_text(yaml.safe_dump(meta), encoding="utf-8")

    assert main(["--state-dir", str(state), "--all", "--root", str(tmp_path)]) == 0

    assert sorted(state_index(state)["talks"]) == [TALK_ID]


def test_cli_state_dir_removes_the_record_of_a_talk_that_is_gone(tmp_path):
    talk = agreeing_talk(tmp_path)
    other = agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID)
    state = tmp_path / "state"
    assert main(["--state-dir", str(state), "--talk-dir", str(talk), "--talk-dir", str(other)]) == 0

    shutil.rmtree(talk)
    assert main(["--state-dir", str(state), "--talk-dir", str(talk)]) == 0

    assert sorted(state_index(state)["talks"]) == [OTHER_TALK_ID]
    assert not (state / "source-check" / f"{TALK_ID}.md").exists()


def planned(tmp_path, *talk_ids):
    return plan(tmp_path / "talks", talk_ids or [TALK_ID])


def needs_whisper(talk_id=TALK_ID):
    return {"whisper": [talk_id], "check": []}


def ready_to_check(talk_id=TALK_ID):
    return {"whisper": [], "check": [talk_id]}


def test_plan_sends_a_talk_without_whisper_to_whisper(tmp_path):
    agreeing_talk(tmp_path, whisper=None, ref=VIMEO_REF)
    assert planned(tmp_path) == needs_whisper()


def test_plan_sends_a_talk_that_has_its_whisper_to_check(tmp_path):
    agreeing_talk(tmp_path, ref=VIMEO_REF)
    assert planned(tmp_path) == ready_to_check()


def test_plan_sends_a_hindi_talk_to_check(tmp_path):
    texts = paragraphs(3)
    make_talk(tmp_path, texts, [video(srt=srt_of(speak(texts)), ref=VIMEO_REF)], meta_extra={"language": "hi"})
    assert planned(tmp_path) == ready_to_check()


def test_plan_sends_a_talk_whose_video_has_no_candidate_to_check(tmp_path):
    agreeing_talk(tmp_path, whisper=None, ref=YOUTUBE_REF)
    assert planned(tmp_path) == ready_to_check()


def test_plan_sends_a_youtube_talk_with_a_mirror_to_whisper(tmp_path):
    agreeing_talk(tmp_path, whisper=None, ref=YOUTUBE_REF, mirrors=[MIRROR_REF])
    assert planned(tmp_path) == needs_whisper()


def test_plan_sends_a_talk_whose_video_has_no_link_to_check(tmp_path):
    agreeing_talk(tmp_path, whisper=None, ref=None)
    assert planned(tmp_path) == ready_to_check()


def test_plan_takes_a_ref_nothing_can_decode_for_a_video_no_runner_can_fetch(tmp_path):
    agreeing_talk(tmp_path, whisper=None, ref=MADE_UP_REF)
    assert planned(tmp_path) == ready_to_check()


def test_plan_asks_whisper_for_the_one_video_that_lacks_it(tmp_path):
    texts = paragraphs(6)
    heard = whisper_of(speak(texts))
    videos = [video(slug="Part-1", whisper=heard, ref=VIMEO_REF), video(slug="Part-2", ref=VIMEO_REF)]
    make_talk(tmp_path, texts, videos)
    assert planned(tmp_path) == needs_whisper()


def test_plan_judges_each_video_by_its_own_link(tmp_path):
    texts = paragraphs(6)
    heard = whisper_of(speak(texts))
    videos = [video(slug="Part-1", whisper=heard, ref=VIMEO_REF), video(slug="Part-2", ref=YOUTUBE_REF)]
    make_talk(tmp_path, texts, videos)
    assert planned(tmp_path) == ready_to_check()


def test_plan_does_not_ask_whisper_for_an_ignored_video(tmp_path):
    texts = paragraphs(6)
    speech = speak(texts)
    videos = [
        video(srt=srt_of(speech), whisper=whisper_of(speech), ref=VIMEO_REF),
        video(slug="Impressions", sync="ignored", ref=VIMEO_REF),
    ]
    make_talk(tmp_path, texts, videos)
    assert planned(tmp_path) == ready_to_check()


def test_plan_sends_a_text_only_talk_to_check(tmp_path):
    make_talk(tmp_path, paragraphs(3), [])
    assert planned(tmp_path) == ready_to_check()


def test_plan_sends_a_talk_that_is_gone_to_check(tmp_path):
    agreeing_talk(tmp_path)
    assert planned(tmp_path, GONE_TALK_ID) == ready_to_check(GONE_TALK_ID)


def test_plan_names_each_talk_once_in_the_order_asked(tmp_path):
    agreeing_talk(tmp_path, ref=VIMEO_REF)
    agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID, whisper=None, ref=VIMEO_REF)
    assert planned(tmp_path, TALK_ID, GONE_TALK_ID, OTHER_TALK_ID, TALK_ID) == {
        "whisper": [OTHER_TALK_ID],
        "check": [TALK_ID, GONE_TALK_ID],
    }


def test_cli_plan_prints_both_lists_as_one_line_of_json(tmp_path, capsys):
    agreeing_talk(tmp_path, ref=VIMEO_REF)
    agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID, whisper=None, ref=VIMEO_REF)
    argv = ["--plan", "--root", str(tmp_path), "--talk-id", TALK_ID, "--talk-id", OTHER_TALK_ID]
    assert main(argv) == 0
    printed = capsys.readouterr().out
    assert printed.count("\n") == 1
    assert json.loads(printed) == {"whisper": [OTHER_TALK_ID], "check": [TALK_ID]}


def test_cli_plan_all_covers_every_talk_directory_in_order(tmp_path, capsys):
    agreeing_talk(tmp_path, ref=VIMEO_REF)
    agreeing_talk(tmp_path, talk_id=OTHER_TALK_ID, ref=VIMEO_REF)
    make_talk(tmp_path, paragraphs(3), [], talk_id="1985-05-05_A-Letter")
    (tmp_path / "talks" / "not-a-talk").mkdir()
    assert main(["--plan", "--root", str(tmp_path), "--all"]) == 0
    assert json.loads(capsys.readouterr().out) == {
        "whisper": [],
        "check": [OTHER_TALK_ID, "1985-05-05_A-Letter", TALK_ID],
    }


def test_cli_plan_reads_talks_under_the_current_directory_by_default(tmp_path, capsys, monkeypatch):
    agreeing_talk(tmp_path, whisper=None, ref=VIMEO_REF)
    monkeypatch.chdir(tmp_path)
    assert main(["--plan", "--all"]) == 0
    assert json.loads(capsys.readouterr().out) == needs_whisper()


def test_cli_plan_rejects_bad_arguments_with_exit_code_2(tmp_path, capsys):
    talk = agreeing_talk(tmp_path)
    for argv in (
        ["--plan"],
        ["--plan", "--all", "--talk-id", TALK_ID],
        ["--plan", "--talk-id", TALK_ID, "--talk-dir", str(talk)],
        ["--plan", "--talk-id", TALK_ID, "--state-dir", str(tmp_path / "state")],
        ["--plan", "--talk-id", TALK_ID, "--json", str(tmp_path / "out.json")],
        ["--talk-id", TALK_ID],
        ["--all"],
        ["--talk-dir", str(talk), "--talk-id", TALK_ID],
        ["--talk-dir", str(talk), "--root", str(tmp_path)],
        ["--state-dir", str(tmp_path / "state"), "--all", "--talk-dir", str(talk)],
        ["--state-dir", str(tmp_path / "state"), "--talk-id", TALK_ID],
        ["--all", "--json", str(tmp_path / "out.json")],
    ):
        try:
            code = main(argv)
        except SystemExit as exit_:
            code = exit_.code
        assert code == 2, argv
