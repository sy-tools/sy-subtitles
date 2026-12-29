"""Check that a talk's English sources agree: transcript, EN subtitles, whisper.

A talk is translated from transcript_en.txt and timed from the EN SRT. When
those disagree with each other or with the recording, the defect is translated
and timed before anyone sees it. This tool reports the disagreement; it never
edits a source.

A source that is missing or unusable ends the check as `failed` rather than as
a finding: a verdict computed without it would read as an agreement nobody
checked. The one tolerated gap is a missing EN SRT, which leaves whisper as the
only witness and is said so in the report.

    python -m tools.source_check --talk-dir talks/1990-01-01_Some-Talk

source-check.yml runs it in two steps: --plan sorts the talks a push touched
into those that need whisper first and those that can be checked as they are,
and --state-dir --all publishes the report of every talk, whichever the push
touched.
"""

import argparse
import hashlib
import json
import re
import sys
from bisect import bisect_left, bisect_right
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from difflib import SequenceMatcher
from itertools import chain, groupby
from pathlib import Path

import yaml

from . import video_roles
from .source_align import (
    Timeline,
    drop_islands,
    locate,
    ngram_positions,
    out_of_order,
    spot,
    strip_markup,
    token_spans,
    tokens,
    uncovered,
)
from .srt_utils import parse_srt, timing_en_srt
from .text_segmentation import global_omit_phrases, load_transcript, strip_omitted_phrases, talk_omit_phrases
from .video_media import download_candidates

DECIDING = frozenset({"not_in_video", "not_in_transcript", "order", "not_in_subtitles"})
WORDING = "wording"

# Below this many words a whisper.json is a failed run, not a short recording —
# unless the subtitles are just as short.
MIN_WHISPER_WORDS = 50
SRT_TO_WHISPER_WORDS = 10

MIN_PASSAGE_WORDS = 8
# Whisper does not hear everything that is spoken. Where it is the only witness
# of a recording, an absence has to be this long before it is reported.
MIN_WHISPER_ONLY_PASSAGE_WORDS = 30
# A paragraph's first or last words reworded are a word or a few. A longer run
# of words added beside the ones left out is as likely a note or another
# speaker's remark in the subtitles as their replacement.
EDGE_REWORDING_MAX_WORDS = 3
ANCHOR_N = 4
MIN_ANCHORS = 2

# Whisper reproduces roughly four subtitle words in five, so "whisper carries
# this passage too" cannot ask for all of it.
WITNESS_SHARE = 0.5
SAME_PASSAGE_SHARE = 0.6
CLOCK_SLACK_MS = 3000
# Below this share of subtitle words heard at their times, the subtitles and
# whisper are not of the same recording, and neither can confirm the other.
MIN_SUBTITLES_HEARD = 0.2

# load_transcript looks for the end of the header within this many lines.
HEADER_MAX_LINES = 5
# A first body line is the header written once more when this share of its
# words is the header's own.
HEADER_REPEAT_SHARE = 0.75

MIN_DECLARED_WORDS = 3
TEXT_MAX_CHARS = 200

WHISPER_REL = "source/whisper.json"


@dataclass(frozen=True)
class Finding:
    """One difference between the sources.

    `line` is the transcript file's own line number. `video` and `at_ms` say
    where to look in a recording — for a passage no video carries, where it
    would have been. `witness` names what the finding stands on besides the
    transcript: "srt+whisper", "srt" or "whisper". `accepted` holds the reason
    of the declaration that accepts it and `accepted_by` who wrote it, as that
    declaration says (display only: git history is the proof).
    `accepted_declarations` names every declaration that accepts it, so that
    revoking the acceptance can remove them all.
    """

    kind: str
    video: str | None
    line: int | None
    line_end: int | None
    at_ms: int | None
    text: str
    witness: str
    accepted: str | None = None
    accepted_by: dict | None = None
    accepted_declarations: list = field(default_factory=list)


@dataclass(frozen=True)
class VideoSummary:
    slug: str
    srt: str | None
    whisper: bool


@dataclass
class Report:
    talk_id: str
    verdict: str
    reasons: list[str]
    videos: list[VideoSummary]
    findings: list[Finding]
    inputs: dict[str, str]


@dataclass
class _Video:
    slug: str
    srt_rel: str | None = None
    blocks: list[dict] = field(default_factory=list)
    whisper: dict | None = None
    unusable: str | None = None


@dataclass
class _Sources:
    talk_id: str
    language: str
    transcript_path: Path | None = None
    declared: object = None
    title: str = ""
    date: str = ""
    paragraphs: list[str] = field(default_factory=list)
    videos: list[_Video] = field(default_factory=list)
    inputs: dict[str, str] = field(default_factory=dict)
    reasons: list[str] = field(default_factory=list)


def git_blob_sha(data: bytes) -> str:
    """The sha git gives this content as a blob — what the Trees API lists."""
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def _whisper_word_count(whisper: dict) -> int:
    return sum(len(segment.get("words") or []) for segment in whisper.get("segments") or [])


def _srt_word_count(blocks: list[dict]) -> int:
    return sum(len(block["text"].split()) for block in blocks)


class _RecordedFiles:
    def __init__(self, talk_dir: Path):
        self.talk_dir = talk_dir
        self.shas: dict[str, str] = {}

    def open(self, rel: str) -> Path:
        path = self.talk_dir / rel
        self.shas[f"talks/{self.talk_dir.name}/{rel}"] = git_blob_sha(path.read_bytes())
        return path


def _why_unusable(video: _Video, has_srt: bool, language: str) -> str | None:
    slug = video.slug
    if has_srt and not video.blocks:
        return f"{slug}: {video.srt_rel} has no subtitle block"
    if language != "en":
        return None if has_srt else f"{slug}: no EN subtitles, and whisper cannot witness a talk in {language!r}"
    if video.whisper is None:
        return f"{slug}: no whisper" if has_srt else f"{slug}: no EN subtitles and no whisper"
    heard_language = video.whisper.get("language")
    if heard_language != "en":
        return f"{slug}: whisper is in {heard_language!r}, the talk is in 'en'"
    heard, written = _whisper_word_count(video.whisper), _srt_word_count(video.blocks)
    if heard < MIN_WHISPER_WORDS and written > SRT_TO_WHISPER_WORDS * heard:
        return f"{slug}: whisper has {heard} words against {written} in the subtitles"
    return None


def _language(meta: dict) -> str:
    return meta.get("language") or "en"


def _counted_videos(talk_dir: Path, meta: dict) -> list[dict]:
    """The videos the check reads: every one meta.yaml does not declare ignored."""
    ignored = video_roles.declared_ignored_slugs(talk_dir)
    return [entry for entry in meta.get("videos") or [] if entry.get("slug") and entry["slug"] not in ignored]


def _read_video(files: _RecordedFiles, slug: str, language: str) -> _Video:
    video = _Video(slug=slug)
    video_dir = files.talk_dir / slug
    srt_path = timing_en_srt(video_dir)
    if srt_path is not None:
        video.srt_rel = srt_path.relative_to(video_dir).as_posix()
        video.blocks = parse_srt(files.open(f"{slug}/{video.srt_rel}"))

    whisper_rel = f"{slug}/{WHISPER_REL}"
    # Whisper transcribes the language spoken; the English sources of a talk in
    # another language are translations, which it cannot witness.
    if language == "en" and (files.talk_dir / whisper_rel).is_file():
        try:
            video.whisper = json.loads(files.open(whisper_rel).read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            video.unusable = f"{slug}: whisper.json cannot be read"
            return video
    video.unusable = _why_unusable(video, srt_path is not None, language)
    return video


def _read_sources(talk_dir: Path) -> _Sources:
    files = _RecordedFiles(talk_dir)
    meta = yaml.safe_load(files.open("meta.yaml").read_text(encoding="utf-8")) or {}
    sources = _Sources(
        talk_id=talk_dir.name,
        language=_language(meta),
        declared=meta.get("source_check"),
        title=str(meta.get("title") or ""),
        date=str(meta.get("date") or ""),
        inputs=files.shas,
    )

    if (talk_dir / "transcript_en.txt").is_file():
        sources.transcript_path = files.open("transcript_en.txt")
        sources.paragraphs = load_transcript(str(sources.transcript_path))
        if not sources.paragraphs:
            sources.reasons.append("transcript_en.txt has no text")
    else:
        sources.reasons.append("no transcript_en.txt")

    for entry in _counted_videos(talk_dir, meta):
        video = _read_video(files, entry["slug"], sources.language)
        sources.videos.append(video)
        if video.unusable:
            sources.reasons.append(video.unusable)
    return sources


_SPEAKER = re.compile(
    r"(?:^\W*|(?<=[.!?…”\"’)\]]\s))"
    r"[A-Z][\w’'.-]*(?:\s[\w’'.-]+){0,3}"
    r"(?:\s?(?:\([^()]*\)|\[[^\[\]]*\]))?"
    r":(?=\s|$)"
)
_OPENERS = {")": "(", "]": "["}


def _marked_unspoken(text: str) -> list[tuple[int, int]]:
    """The stretches a text itself marks as not speech.

    Brackets and parentheses hold what happens in the room, a translation or a
    note; a name before a colon says who speaks. Neither is expected in the
    recording, so their absence from it is not a difference between sources.
    Only closed pairs count: a stray opening bracket must not swallow the
    speech after it.
    """
    stretches = [(label.start(), label.end()) for label in _SPEAKER.finditer(text)]
    open_at: list[tuple[str, int]] = []
    for index, char in enumerate(text):
        if char in "([":
            open_at.append((char, index))
        elif char in _OPENERS and open_at and open_at[-1][0] == _OPENERS[char]:
            stretches.append((open_at.pop()[1], index + 1))
    return stretches


@dataclass
class _Text:
    """Words that remember where they were written, so a finding quotes its source as it reads."""

    units: list[str]
    words: list[str] = field(default_factory=list)
    origin: list[tuple[int, int, int]] = field(default_factory=list)
    unspoken: list[bool] = field(default_factory=list)

    def __post_init__(self):
        for unit_index, unit in enumerate(self.units):
            marked = _marked_unspoken(unit)
            for token, start, end in token_spans(unit):
                self.words.append(token)
                self.origin.append((unit_index, start, end))
                self.unspoken.append(any(low <= start < high for low, high in marked))

    def quote(self, start: int, end: int, limit: int) -> str:
        pieces = []
        for unit_index, group in groupby(self.origin[start:end], key=lambda origin: origin[0]):
            unit, spans = self.units[unit_index], list(group)
            first, last = spans[0][1], spans[-1][2]
            # Out to the surrounding spaces, to keep the punctuation attached to the words.
            while first > 0 and not unit[first - 1].isspace():
                first -= 1
            while last < len(unit) and not unit[last].isspace():
                last += 1
            pieces.append(strip_markup(unit[first:last]))
        text = " ".join(pieces)
        return text if len(text) <= limit else text[: limit - 1].rsplit(" ", 1)[0] + "…"


@dataclass
class _Transcript:
    text: _Text
    paragraphs: list[list[str]]
    starts: list[int]
    lines: list[tuple[int | None, int | None]]

    def paragraph_of(self, word: int) -> int:
        return bisect_right(self.starts, word) - 1

    def lines_of(self, start: int, end: int) -> tuple[int | None, int | None]:
        first = self.lines[self.paragraph_of(start)][0]
        last = self.lines[self.paragraph_of(end - 1)][1]
        return first, last if last != first else None


@dataclass
class _Subtitles:
    text: _Text
    timeline: Timeline
    ends: list[int]


@dataclass
class _Placement:
    """The transcript laid on one timeline."""

    timeline: Timeline
    spans: list[tuple[int, int] | None]
    at: list[int | None]
    carried: list[bool]
    rewordings: list[tuple[int, int, int, int]]
    left_out: dict[tuple[int, int, int, int], tuple[int, int, int, int]]
    positions: dict


@dataclass
class _View:
    slug: str
    subtitles: _Subtitles | None
    whisper: Timeline | None
    on_subtitles: _Placement | None = None
    on_whisper: _Placement | None = None

    @property
    def main(self) -> _Placement:
        """What findings are anchored on: the subtitles when the video has them."""
        return self.on_subtitles or self.on_whisper


def _line_numbers(path: Path, paragraphs: list[str]) -> list[tuple[int | None, int | None]]:
    """The file's own first and last line of each paragraph load_transcript returned."""
    file_lines = [line.strip() for line in path.read_text(encoding="utf-8").split("\n")]
    omitted = global_omit_phrases() + talk_omit_phrases(path)
    numbers: list[tuple[int | None, int | None]] = []
    cursor = 0
    for paragraph in paragraphs:
        first_line = paragraph.split("\n")[0]
        found = next(
            (
                index
                for index in range(cursor, len(file_lines))
                if first_line in (file_lines[index], strip_omitted_phrases(file_lines[index], omitted))
            ),
            None,
        )
        if found is None:
            numbers.append((None, None))
            continue
        cursor = found + 1 + paragraph.count("\n")
        numbers.append((found + 1, cursor))
    return numbers


_NUMBER = re.compile(r"0*(\d+)(?:st|nd|rd|th)?")


def _header_word(word: str) -> str:
    """A word as the header is compared: "07" and "7th" are both the day "7"."""
    number = _NUMBER.fullmatch(word)
    return number.group(1) if number else word


def _repeated_header(sources: _Sources, text: _Text, first_line: int | None) -> range:
    """The words of the first body line when it is the talk's header written once more.

    Many transcripts open their body with the title, place and date again, as
    in "Shri Fatima Puja. Istanbul (Turkey), 18 May 1993." Nobody says that
    line. Only the first body line can be it, and only when its words are the
    header's own: the lines load_transcript strips, and the title and date in
    meta.yaml. An opening sentence that merely names the talk brings too many
    words of its own to pass.
    """
    if first_line is None:
        return range(0)
    file_lines = sources.transcript_path.read_text(encoding="utf-8").split("\n")
    header = file_lines[: min(first_line - 1, HEADER_MAX_LINES)]
    known = {_header_word(word) for word in tokens(" ".join([*header, sources.title, sources.date]))}
    line_end = len(sources.paragraphs[0].split("\n")[0])
    in_line = [index for index, (unit, start, _) in enumerate(text.origin) if unit == 0 and start < line_end]
    speech = [index for index in in_line if not text.unspoken[index]]
    repeated = [index for index in speech if _header_word(text.words[index]) in known]
    repeats = speech and len(repeated) >= HEADER_REPEAT_SHARE * len(speech)
    return range(len(in_line)) if repeats else range(0)


def _transcript(sources: _Sources) -> _Transcript:
    text = _Text(sources.paragraphs)
    paragraphs = [tokens(paragraph) for paragraph in sources.paragraphs]
    starts = [0]
    for words in paragraphs[:-1]:
        starts.append(starts[-1] + len(words))
    lines = _line_numbers(sources.transcript_path, sources.paragraphs)
    for index in _repeated_header(sources, text, lines[0][0]):
        text.unspoken[index] = True
    return _Transcript(text, paragraphs, starts, lines)


def _subtitles(blocks: list[dict]) -> _Subtitles:
    text = _Text([block["text"].replace("\n", " ") for block in blocks])
    ms = [blocks[unit]["start_ms"] for unit, _, _ in text.origin]
    ends = [blocks[unit]["end_ms"] for unit, _, _ in text.origin]
    return _Subtitles(text, Timeline(text.words, ms), ends)


def _whisper_timeline(whisper: dict) -> Timeline:
    words, ms = [], []
    clock = 0
    for segment in whisper.get("segments") or []:
        for word in segment.get("words") or []:
            # Never backwards, so a time can be looked up by bisection.
            clock = max(clock, round(float(word.get("start") or 0) * 1000))
            for token in tokens(word.get("word") or ""):
                words.append(token)
                ms.append(clock)
    return Timeline(words, ms)


def _place(transcript: _Transcript, timeline: Timeline) -> _Placement:
    spans = locate(transcript.paragraphs, timeline, anchor_n=ANCHOR_N, min_anchors=MIN_ANCHORS)
    at: list[int | None] = [None] * len(transcript.text.words)
    carried = [False] * len(timeline.words)
    reworded = [False] * len(timeline.words)
    unspoken = transcript.text.unspoken
    rewordings = []
    for index, span in enumerate(spans):
        if span is None:
            continue
        base, (lo, hi) = transcript.starts[index], span
        matcher = SequenceMatcher(None, transcript.paragraphs[index], timeline.words[lo:hi], autojunk=False)
        for tag, i1, i2, j1, j2 in matcher.get_opcodes():
            if tag == "equal":
                for step in range(i2 - i1):
                    at[base + i1 + step] = lo + j1 + step
                    carried[lo + j1 + step] = True
            # A note in brackets stands for no speech: what is said at its
            # place was added, not reworded.
            elif not all(unspoken[base + i1 : base + i2]):
                reworded[lo + j1 : lo + j2] = [True] * (j2 - j1)
                # Wording ends where a passage begins: one threshold, so that
                # no length is too long for the one and too short for the
                # other. What is written is counted as a passage is, in words
                # meant as speech.
                written = unspoken[base + i1 : base + i2].count(False)
                if max(written, j2 - j1) < MIN_PASSAGE_WORDS:
                    rewordings.append((base + i1, base + i2, lo + j1, lo + j2))
    added = _added(at, [known or other for known, other in zip(carried, reworded, strict=True)])
    rewordings, left_out = _joined_at_edges(rewordings, added)
    return _Placement(timeline, spans, at, carried, rewordings, left_out, ngram_positions(timeline.words, ANCHOR_N))


def _added(at: list[int | None], accounted: list[bool]) -> list[tuple[int, int, int, int]]:
    """Words spoken right after a written one, too few for a passage, with nothing written for them.

    Read off the whole timeline, not off each paragraph's own diff: a paragraph
    is located up to its last word that matches, so what it lacks at its very
    end ("May God bless you all") lies outside of it.
    """
    written_at = {place: word for word, place in enumerate(at) if place is not None}
    return [
        (written_at[start - 1] + 1, written_at[start - 1] + 1, start, end)
        for start, end in uncovered(accounted, 1)
        if end - start < MIN_PASSAGE_WORDS and start - 1 in written_at
    ]


def _joined_at_edges(rewordings: list, added: list) -> tuple[list[tuple[int, int, int, int]], dict]:
    """Every small difference, in the order written, and what each one joined here left out.

    A paragraph's first or last word reworded reads as two: a word removed
    inside the paragraph and a word added outside it. They are one rewording.
    What was left out is kept beside it, for the case whisper does not carry
    the two as one (`_wording`).
    """
    added_at = {written: (start, end) for written, _, start, end in added}
    joined, left_out = [], {}
    for written_start, written_end, start, end in rewordings:
        beside = added_at.get(written_start) if start == end else None
        if beside and beside[0] <= start <= beside[1]:
            alone = (written_start, written_end, start, end)
            start, end = added_at.pop(written_start)
            left_out[(written_start, written_end, start, end)] = alone
        joined.append((written_start, written_end, start, end))
    joined += [(written, written, start, end) for written, (start, end) in added_at.items()]
    return sorted(joined), left_out


def _heard(whisper: Timeline, start_ms: int, end_ms: int) -> list[str]:
    lo = bisect_left(whisper.ms, start_ms - CLOCK_SLACK_MS)
    hi = bisect_right(whisper.ms, end_ms + CLOCK_SLACK_MS)
    return whisper.words[lo:hi]


def _heard_words(whisper: Timeline, words: list[str], start_ms: int, end_ms: int) -> int:
    """How many of `words` whisper has around the time the subtitles show them.

    Only words heard next to a neighbour count: a lone "the" or "and" is in
    any few seconds of speech, whatever is being said.
    """
    matcher = SequenceMatcher(None, words, _heard(whisper, start_ms, end_ms), autojunk=False)
    return sum(block.size for block in matcher.get_matching_blocks() if block.size > 1)


def _whisper_confirms(view: _View, start: int, end: int) -> bool:
    subtitles = view.subtitles
    heard = _heard_words(
        view.whisper, subtitles.timeline.words[start:end], subtitles.timeline.ms[start], subtitles.ends[end - 1]
    )
    return heard >= WITNESS_SHARE * (end - start)


def _subtitles_heard(view: _View) -> float:
    subtitles = view.subtitles
    heard = 0
    first = 0
    for _, group in groupby(subtitles.text.origin, key=lambda origin: origin[0]):
        size = len(list(group))
        heard += _heard_words(
            view.whisper,
            subtitles.timeline.words[first : first + size],
            subtitles.timeline.ms[first],
            subtitles.ends[first],
        )
        first += size
    return heard / max(1, len(subtitles.timeline.words))


def _views(sources: _Sources, transcript: _Transcript) -> list[_View]:
    views = []
    for video in sources.videos:
        view = _View(
            slug=video.slug,
            subtitles=_subtitles(video.blocks) if video.blocks else None,
            whisper=_whisper_timeline(video.whisper) if video.whisper is not None else None,
        )
        if view.subtitles:
            view.on_subtitles = _place(transcript, view.subtitles.timeline)
        if view.whisper:
            view.on_whisper = _place(transcript, view.whisper)
        views.append(view)
    return views


def _passages(text: _Text, covered: list[bool], min_words: int) -> list[tuple[int, int]]:
    """The stretches of `text` the other side does not carry, counted in words meant as speech."""
    speech = [index for index, unspoken in enumerate(text.unspoken) if not unspoken]
    runs = uncovered(drop_islands([covered[index] for index in speech]), min_words)
    return [(speech[start], speech[end - 1] + 1) for start, end in runs]


def _said_at(words: list[str], haystack: list[str], positions: dict) -> int | None:
    """Where the same passage is said in `haystack`, if it is.

    The same passage, not a similar sentence: most of its words in order, and a
    whole passage's length of them unbroken.
    """
    found = spot(words, haystack, positions=positions, n=ANCHOR_N)
    same = found and found.share >= SAME_PASSAGE_SHARE and found.longest >= MIN_PASSAGE_WORDS
    return found.place if same else None


def _stretch_witness(view: _View, start: int, end: int) -> str:
    if view.subtitles is None:
        return "whisper"
    if view.whisper is None:
        return "srt"
    return "srt+whisper" if _whisper_confirms(view, start, min(end, start + 60)) else "srt"


def _lines(transcript: _Transcript, first: int, last: int) -> str:
    low, high = transcript.lines[first][0], transcript.lines[last][1]
    return f"line {low}" if low == high else f"lines {low}-{high}"


def _jumped_over(transcript: _Transcript, placement: _Placement, paragraphs: tuple[int, int], stretch) -> str | None:
    """The lines a passage is spoken wholly after or before, against the order written.

    Wholly: a remark spoken inside the paragraph it is written next to overlaps
    that paragraph on the timeline, and is where the transcript says it is.
    """
    first, last = paragraphs
    lo, hi = stretch
    spans = placement.spans
    moved = {index for run in out_of_order(spans) for index in range(run[0], run[1] + 1)}
    in_place = [index for index, span in enumerate(spans) if span and index not in moved]
    for side, jumped in (
        ("after", [index for index in in_place if index > last and spans[index][1] <= lo]),
        ("before", [index for index in in_place if index < first and spans[index][0] >= hi]),
    ):
        if sum(len(transcript.paragraphs[index]) for index in jumped) >= MIN_PASSAGE_WORDS:
            return f"spoken {side} {_lines(transcript, jumped[0], jumped[-1])}"
    return None


def _written_again(transcript: _Transcript, placement: _Placement, paragraphs: tuple[int, int], stretch) -> str | None:
    """The lines that already hold a passage at the place it is spoken — the transcript has it twice."""
    first, last = paragraphs
    lo, hi = stretch
    holders = [
        index
        for index, span in enumerate(placement.spans)
        if span and not first <= index <= last and span[0] < hi and lo < span[1]
    ]
    if holders and sum(placement.carried[lo:hi]) >= SAME_PASSAGE_SHARE * (hi - lo):
        return f"written again at {_lines(transcript, holders[0], holders[-1])}"
    return None


def _order_finding(transcript: _Transcript, view: _View, placement: _Placement, words, stretch, said: list) -> Finding:
    start, end = words
    prefix = ", ".join(part for part in said if part) or "spoken away from its place"
    line, line_end = transcript.lines_of(start, end)
    return Finding(
        kind="order",
        video=view.slug,
        line=line,
        line_end=line_end,
        at_ms=placement.timeline.ms[stretch[0]],
        text=f"{prefix}: {transcript.text.quote(start, end, TEXT_MAX_CHARS - len(prefix) - 2)}",
        witness="whisper" if placement is view.on_whisper else _stretch_witness(view, *stretch),
    )


def _order_findings(transcript: _Transcript, view: _View) -> list[Finding]:
    placement = view.main
    findings = []
    for first, last in out_of_order(placement.spans):
        located = [placement.spans[index] for index in range(first, last + 1) if placement.spans[index]]
        stretch = (located[0][0], max(span[1] for span in located))
        words = (transcript.starts[first], transcript.starts[last] + len(transcript.paragraphs[last]))
        jumped = _jumped_over(transcript, placement, (first, last), stretch)
        if jumped and words[1] - words[0] >= MIN_PASSAGE_WORDS:
            findings.append(_order_finding(transcript, view, placement, words, stretch, [jumped]))
    return findings


def _not_in_subtitles(transcript: _Transcript, view: _View) -> list[tuple[int, int, Finding]]:
    """Passages the transcript and whisper carry and this video's subtitles do not."""
    if not (view.on_subtitles and view.on_whisper):
        return []
    found = []
    on_whisper = view.on_whisper.at
    in_subtitles = [place is not None for place in view.on_subtitles.at]
    for start, end in _passages(transcript.text, in_subtitles, MIN_PASSAGE_WORDS):
        speech = [index for index in range(start, end) if not transcript.text.unspoken[index]]
        heard = [index for index in speech if on_whisper[index] is not None]
        words = transcript.text.words[start:end]
        if len(heard) < WITNESS_SHARE * len(speech):
            continue
        if _said_at(words, view.subtitles.timeline.words, view.on_subtitles.positions) is not None:
            continue
        line, line_end = transcript.lines_of(start, end)
        finding = Finding(
            kind="not_in_subtitles",
            video=view.slug,
            line=line,
            line_end=line_end,
            at_ms=view.whisper.ms[on_whisper[heard[0]]],
            text=transcript.text.quote(start, end, TEXT_MAX_CHARS),
            witness="whisper",
        )
        found.append((start, end, finding))
    return found


def _expected_place(views: list[_View], start: int, end: int, length: int) -> tuple[str | None, int | None]:
    """Where a passage no video carries would be: at the nearest transcript word some video does carry."""
    for index in chain(range(start - 1, -1, -1), range(end, length)):
        for view in views:
            place = view.main.at[index]
            if place is not None:
                return view.slug, view.main.timeline.ms[place]
    return None, None


def _said_elsewhere(words: list[str], views: list[_View]) -> tuple[_View, _Placement, int] | None:
    for placement_of in (lambda view: view.main, lambda view: view.on_whisper):
        for view in views:
            placement = placement_of(view)
            if placement is None:
                continue
            place = _said_at(words, placement.timeline.words, placement.positions)
            if place is not None:
                return view, placement, place
    return None


def _absence_witness(views: list[_View], start: int, end: int) -> str:
    """Who says a passage is absent — as surely as the weakest video's evidence.

    Whisper joins the subtitles only when it has no solid trace of the passage
    either; where it hears part of one, the subtitles stand alone.
    """
    if any(view.subtitles is None for view in views):
        return "whisper"
    heard = [
        any(view.on_whisper and view.on_whisper.at[index] is not None for view in views) for index in range(start, end)
    ]
    unheard = all(view.whisper for view in views) and not any(drop_islands(heard))
    return "srt+whisper" if unheard else "srt"


def _not_in_video(
    transcript: _Transcript, views: list[_View], reported: list[tuple[int, int]]
) -> list[tuple[int, int, Finding]]:
    """Passages no video carries — or carries somewhere else, which is an order finding.

    A video is asked through its subtitles when it has them. Whisper's own
    reading of such a video is not added in: it hears a few words of almost any
    passage, and would cut one absent passage into many.
    """
    length = len(transcript.text.words)
    carried = [any(view.main.at[index] is not None for view in views) for index in range(length)]
    for start, end in reported:
        carried[start:end] = [True] * (end - start)
    whisper_only = any(view.subtitles is None for view in views)
    min_words = MIN_WHISPER_ONLY_PASSAGE_WORDS if whisper_only else MIN_PASSAGE_WORDS

    found = []
    for start, end in _passages(transcript.text, carried, min_words):
        line, line_end = transcript.lines_of(start, end)
        elsewhere = _said_elsewhere(transcript.text.words[start:end], views)
        if elsewhere:
            view, placement, place = elsewhere
            stretch = (place, min(place + end - start, len(placement.timeline.words)))
            paragraphs = (transcript.paragraph_of(start), transcript.paragraph_of(end - 1))
            said = [
                _jumped_over(transcript, placement, paragraphs, stretch),
                _written_again(transcript, placement, paragraphs, stretch),
            ]
            found.append((start, end, _order_finding(transcript, view, placement, (start, end), stretch, said)))
            continue
        video, at_ms = _expected_place(views, start, end, length)
        finding = Finding(
            kind="not_in_video",
            video=video,
            line=line,
            line_end=line_end,
            at_ms=at_ms,
            text=transcript.text.quote(start, end, TEXT_MAX_CHARS),
            witness=_absence_witness(views, start, end),
        )
        found.append((start, end, finding))
    return found


def _line_spoken_at(transcript: _Transcript, placement: _Placement, place: int) -> int | None:
    """The transcript line whose paragraph is spoken at, or last before, a place on the timeline."""
    located = [(span[0], index) for index, span in enumerate(placement.spans) if span]
    earlier = [index for start, index in located if start <= place]
    if earlier:
        return transcript.lines[max(earlier, key=lambda index: placement.spans[index][0])][0]
    return transcript.lines[min(located)[1]][0] if located else None


def _not_in_transcript(
    transcript: _Transcript, view: _View, transcript_positions: dict
) -> list[tuple[int, int, Finding]]:
    """Speech this video's subtitles and whisper both carry and the transcript lacks."""
    if not (view.on_subtitles and view.whisper):
        return []
    subtitles, placement = view.subtitles, view.on_subtitles
    found = []
    for start, end in _passages(subtitles.text, placement.carried, MIN_PASSAGE_WORDS):
        words = subtitles.timeline.words[start:end]
        if not _whisper_confirms(view, start, end):
            continue
        # Said once more than written: the transcript has it, in another place.
        if _said_at(words, transcript.text.words, transcript_positions) is not None:
            continue
        finding = Finding(
            kind="not_in_transcript",
            video=view.slug,
            line=_line_spoken_at(transcript, placement, start),
            line_end=None,
            at_ms=subtitles.timeline.ms[start],
            text=subtitles.text.quote(start, end, TEXT_MAX_CHARS),
            witness="srt+whisper",
        )
        found.append((start, end, finding))
    return found


def _contains(words: list[str], phrase: list[str]) -> bool:
    return any(words[index : index + len(phrase)] == phrase for index in range(len(words) - len(phrase) + 1))


def _with_neighbours(
    transcript: _Transcript, paragraph: int, written: tuple[int, int], spoken: tuple[int, int], limit: int
) -> tuple[tuple[int, int], tuple[int, int]]:
    """Both ranges widened by the word before and the word after, inside the paragraph.

    Where one side has no words there is nothing to quote but the place. A
    note in brackets is not a neighbour: it is passed over, and quoted along.
    """
    unspoken = transcript.text.unspoken
    low = transcript.starts[paragraph]
    high = low + len(transcript.paragraphs[paragraph])
    (written_start, written_end), (start, end) = written, spoken
    before = next((word for word in range(written_start - 1, low - 1, -1) if not unspoken[word]), None)
    after = next((word for word in range(written_end, high) if not unspoken[word]), None)
    if before is not None:
        written_start, start = before, max(0, start - 1)
    if after is not None:
        written_end, end = after + 1, min(limit, end + 1)
    return (written_start, written_end), (start, end)


def _inside(passages: list[tuple[int, int]], text: _Text, start: int, end: int) -> bool:
    """Whether one of the passages holds every word of [start, end) that is meant as speech."""
    speech = [word for word in range(start, end) if not text.unspoken[word]]
    return bool(speech) and any(low <= speech[0] and speech[-1] < high for low, high in passages)


def _wording(
    transcript: _Transcript, view: _View, missing: list[tuple[int, int]], extra: list[tuple[int, int]]
) -> list[Finding]:
    """Differences shorter than a passage where the subtitles and whisper agree against the transcript.

    `missing` and `extra` are the passages already reported for this video, in
    the transcript's words and in its subtitles'. A difference that lies inside
    one belongs to that finding, and is not listed a second time. A rewording
    has two sides: it stays listed while either tells what no finding does.
    """
    if not (view.on_subtitles and view.whisper):
        return []
    subtitles = view.subtitles
    spoken_words = subtitles.timeline.words

    def listed(written_start: int, written_end: int, start: int, end: int) -> Finding | None:
        if transcript.text.words[written_start:written_end] == spoken_words[start:end]:
            return None
        written_reported = written_start == written_end or _inside(missing, transcript.text, written_start, written_end)
        spoken_reported = start == end or _inside(extra, subtitles.text, start, end)
        if written_reported and spoken_reported:
            return None
        # One word of context on each side: alone, "the" is heard everywhere.
        # Listened for over the time all three are shown, since a pause can
        # put the word after into a subtitle well later.
        first, last = max(0, start - 1), min(len(spoken_words), end + 1)
        heard = _heard(view.whisper, subtitles.timeline.ms[first], subtitles.ends[last - 1])
        if not _contains(heard, spoken_words[first:last]):
            return None
        added = written_start == written_end
        paragraph = transcript.paragraph_of(written_start - added)
        written, spoken = (written_start, written_end), (start, end)
        if added or start == end:
            written, spoken = _with_neighbours(transcript, paragraph, written, spoken, len(spoken_words))
        return Finding(
            kind=WORDING,
            video=view.slug,
            line=transcript.lines[paragraph][0],
            line_end=None,
            at_ms=subtitles.timeline.ms[start if start < end else first],
            text=f"{transcript.text.quote(*written, TEXT_MAX_CHARS)} -> "
            f"{subtitles.text.quote(*spoken, TEXT_MAX_CHARS)}"[:TEXT_MAX_CHARS],
            witness="srt+whisper",
        )

    findings = []
    for rewording in view.on_subtitles.rewordings:
        found = listed(*rewording)
        left_out = view.on_subtitles.left_out.get(rewording)
        # Not carried by whisper as one rewording, and too long a run to be
        # taken for one: what was left out is asked for on its own.
        if not found and left_out and rewording[3] - rewording[2] > EDGE_REWORDING_MAX_WORDS:
            found = listed(*left_out)
        if found:
            findings.append(found)
    return findings


def _compare(sources: _Sources) -> tuple[list[Finding], list[str]]:
    """The findings, or the reasons the sources cannot be compared after all."""
    transcript = _transcript(sources)
    views = _views(sources, transcript)
    reasons = []
    for view in views:
        if view.subtitles and view.whisper:
            heard = _subtitles_heard(view)
            if heard < MIN_SUBTITLES_HEARD:
                reasons.append(f"{view.slug}: whisper hears {heard:.0%} of the subtitles' words at their times")
    if reasons:
        return [], reasons

    findings = [finding for view in views for finding in _order_findings(transcript, view)]
    lacking = [found for view in views for found in _not_in_subtitles(transcript, view)]
    absent = _not_in_video(transcript, views, [(start, end) for start, end, _ in lacking])
    findings += [finding for _, _, finding in lacking + absent]
    transcript_positions = ngram_positions(transcript.text.words, ANCHOR_N)
    unwritten = [_not_in_transcript(transcript, view, transcript_positions) for view in views]
    findings += [finding for found in unwritten for _, _, finding in found]
    for view, found in zip(views, unwritten, strict=True):
        missing = [(start, end) for start, end, finding in lacking if finding.video == view.slug]
        missing += [(start, end) for start, end, _ in absent]
        findings += _wording(transcript, view, missing, [(start, end) for start, end, _ in found])
    return findings, []


@dataclass(frozen=True)
class _Declaration:
    kind: str
    text: str
    video: str | None
    reason: str
    by: str | None = None
    by_id: int | None = None

    def __str__(self) -> str:
        return f'{self.kind} "{self.text}"'

    def accepts(self, finding: Finding) -> bool:
        if self.kind != finding.kind or self.video not in (None, finding.video):
            return False
        named, found = " ".join(tokens(self.text)), " ".join(tokens(finding.text))
        return f" {named} " in f" {found} "


def _declarations(declared) -> tuple[list[_Declaration], list[str]]:
    """The declarations that can accept a finding, and a note for each that cannot.

    A declaration names the content it accepts. One with too few words to name
    a passage, or with no reason, would work as a switch, and is not honoured.
    """
    entries = declared.get("accept") if isinstance(declared, dict) else None
    usable, notes = [], []
    for entry in entries if isinstance(entries, list) else []:
        entry = entry if isinstance(entry, dict) else {}
        declaration = _Declaration(
            kind=str(entry.get("kind") or ""),
            text=str(entry.get("text") or ""),
            video=entry.get("video"),
            reason=str(entry.get("reason") or "").strip(),
            by=str(entry["by"]) if entry.get("by") else None,
            by_id=entry.get("by_id") if type(entry.get("by_id")) is int else None,
        )
        if declaration.kind not in DECIDING:
            why = f"{declaration.kind or 'no kind'} is not a deciding kind"
        elif len(tokens(declaration.text)) < MIN_DECLARED_WORDS:
            why = f"it names fewer than {MIN_DECLARED_WORDS} words"
        elif not declaration.reason:
            why = "it gives no reason"
        else:
            usable.append(declaration)
            continue
        notes.append(f"declaration ignored, {why}: {declaration}")
    return usable, notes


def _accepted(finding: Finding, accepting: list[_Declaration]) -> Finding:
    first = accepting[0]
    by = {"login": first.by, "id": first.by_id} if first.by or first.by_id is not None else None
    named = [{"kind": d.kind, "video": d.video, "text": d.text} for d in accepting]
    return replace(finding, accepted=first.reason, accepted_by=by, accepted_declarations=named)


def _accept_declared(findings: list[Finding], declared) -> tuple[list[Finding], list[str]]:
    declarations, notes = _declarations(declared)
    used = set()
    judged = []
    for finding in findings:
        accepting = [declaration for declaration in declarations if declaration.accepts(finding)]
        used.update(accepting)
        judged.append(_accepted(finding, accepting) if accepting else finding)
    notes += [f"stale declaration: {declaration}" for declaration in declarations if declaration not in used]
    return judged, notes


def check_talk(talk_dir: Path) -> Report | None:
    """The talk's report, or None when it has no video to check against."""
    talk_dir = Path(talk_dir)
    if video_roles.text_only(talk_dir):
        return None
    sources = _read_sources(talk_dir)
    findings: list[Finding] = []
    failures = sources.reasons
    if not failures:
        findings, failures = _compare(sources)
    notes: list[str] = []
    if not failures:
        findings, notes = _accept_declared(findings, sources.declared)
    undecided = [finding for finding in findings if finding.kind in DECIDING and finding.accepted is None]
    return Report(
        talk_id=sources.talk_id,
        verdict="failed" if failures else "attention" if undecided else "clean",
        reasons=failures or notes,
        videos=[
            VideoSummary(slug=video.slug, srt=video.srt_rel, whisper=video.whisper is not None)
            for video in sources.videos
        ],
        findings=findings,
        inputs=sources.inputs,
    )


def _awaits_whisper(talk_dir: Path) -> bool:
    """Whether a runner can still produce a whisper.json this talk's check would read.

    The question whisper.yml's own discovery asks of each video, so a talk is
    sent there exactly when it would be given work. A video no runner can fetch
    is not waited for: its check fails with "no whisper" until a whisper.json
    made by tools.local_whisper is committed.
    """
    meta_path = talk_dir / "meta.yaml"
    if not meta_path.is_file():
        return False
    meta = yaml.safe_load(meta_path.read_text(encoding="utf-8")) or {}
    if _language(meta) != "en":
        return False
    for video in _counted_videos(talk_dir, meta):
        if (talk_dir / video["slug"] / WHISPER_REL).is_file():
            continue
        try:
            if download_candidates(video, ci=True):
                return True
        except ValueError:
            # A ref that does not decode names nothing to download.
            continue
    return False


def plan(talks_root: Path, talk_ids) -> dict[str, list[str]]:
    """Sort the talks into those to send to whisper first and those to check as they are.

    Every talk named lands in one of the two. A talk that is gone, or has no
    video, is checked: that is what removes its record.
    """
    planned: dict[str, list[str]] = {"whisper": [], "check": []}
    for talk_id in dict.fromkeys(talk_ids):
        planned["whisper" if _awaits_whisper(Path(talks_root) / talk_id) else "check"].append(talk_id)
    return planned


def _talk_ids(talks_root: Path) -> list[str]:
    return sorted(meta_path.parent.name for meta_path in Path(talks_root).glob("*/meta.yaml"))


def _verdict_line(talk_id: str, report: Report | None) -> str:
    if report is None:
        return f"{talk_id}: not checked (no video)"
    if report.verdict == "failed":
        return f"{talk_id}: failed ({'; '.join(report.reasons)})"
    open_kinds = [finding.kind for finding in report.findings if finding.kind in DECIDING and finding.accepted is None]
    counted = ", ".join(f"{open_kinds.count(kind)} {kind}" for kind in sorted(set(open_kinds)))
    return f"{talk_id}: {report.verdict}" + (f" ({counted})" if counted else "")


def main(argv: list[str] | None = None) -> int:
    # Imported here: the report module is built on this one's model.
    from . import source_report

    parser = argparse.ArgumentParser(description="Check that a talk's EN transcript, EN subtitles and whisper agree")
    parser.add_argument("--talk-dir", action="append", type=Path, help="talks/{id}; repeatable")
    parser.add_argument("--json", type=Path, help="write the report as JSON (one talk)")
    parser.add_argument("--md", type=Path, help="write the report as Markdown (one talk)")
    parser.add_argument(
        "--state-dir",
        type=Path,
        help="a checkout of the state branch: write every talk's report and merge the index under source-check/",
    )
    parser.add_argument(
        "--plan",
        action="store_true",
        help="check nothing: print as JSON which talks need whisper first and which can be checked as they are",
    )
    parser.add_argument("--talk-id", action="append", help="with --plan: a talk to sort; repeatable")
    parser.add_argument(
        "--all",
        action="store_true",
        help="with --plan or --state-dir: every talk under talks/, and with --state-dir every talk the index names",
    )
    parser.add_argument("--root", type=Path, help="with --all: the directory holding talks/ (default: current)")
    args = parser.parse_args(argv)
    if args.plan:
        if args.talk_dir or args.state_dir or args.json or args.md:
            parser.error("--plan checks nothing: it goes with --talk-id or --all, and with no report option")
        if bool(args.talk_id) == args.all:
            parser.error("--plan sorts either the talks named by --talk-id or --all of them")
        talks_root = (args.root or Path()) / "talks"
        print(json.dumps(plan(talks_root, _talk_ids(talks_root) if args.all else args.talk_id)))
        return 0
    if args.talk_id:
        parser.error("--talk-id goes with --plan")
    if args.root and not args.all:
        parser.error("--root goes with --all")
    if args.all:
        if not args.state_dir or args.talk_dir or args.json or args.md:
            parser.error("--all goes with --plan, or with --state-dir and no --talk-dir, --json or --md")
        talks_root = (args.root or Path()) / "talks"
        # A talk removed from main is named only by its record, which has to go.
        published = source_report.published_talk_ids(args.state_dir)
        args.talk_dir = [talks_root / talk_id for talk_id in sorted({*_talk_ids(talks_root), *published})]
    if not args.talk_dir:
        parser.error("the following arguments are required: --talk-dir")
    if (args.json or args.md) and (args.state_dir or len(args.talk_dir) > 1):
        parser.error("--json and --md write one talk's report; they go with a single --talk-dir and no --state-dir")
    # A talk removed from main is still named by the push that removed it, and
    # its record has to go; anywhere else a missing directory is a typo.
    missing = [talk_dir for talk_dir in args.talk_dir if not (talk_dir / "meta.yaml").is_file()]
    if missing and not args.state_dir:
        parser.error(f"not a talk directory: {missing[0]}")

    reports = {talk_dir.name: None if talk_dir in missing else check_talk(talk_dir) for talk_dir in args.talk_dir}
    for talk_id, report in reports.items():
        print(_verdict_line(talk_id, report))
    if args.state_dir:
        source_report.publish(args.state_dir, reports, datetime.now(UTC))
    for path, render in ((args.json, source_report.report_json), (args.md, source_report.report_markdown)):
        report = next(iter(reports.values()))
        if path and report is not None:
            rendered = render(report)
            text = rendered if isinstance(rendered, str) else json.dumps(rendered, ensure_ascii=False, indent=1) + "\n"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
