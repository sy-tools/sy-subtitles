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
"""

import hashlib
import json
from dataclasses import dataclass, field
from pathlib import Path

import yaml

from . import video_roles
from .srt_utils import parse_srt, timing_en_srt
from .text_segmentation import load_transcript

DECIDING = frozenset({"not_in_video", "not_in_transcript", "order", "not_in_subtitles"})

# Below this many words a whisper.json is a failed run, not a short recording —
# unless the subtitles are just as short.
MIN_WHISPER_WORDS = 50
SRT_TO_WHISPER_WORDS = 10


@dataclass(frozen=True)
class Finding:
    kind: str
    video: str | None
    line: int | None
    line_end: int | None
    at_ms: int | None
    text: str
    witness: str
    accepted: str | None = None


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


def _read_video(files: _RecordedFiles, slug: str, language: str) -> _Video:
    video = _Video(slug=slug)
    video_dir = files.talk_dir / slug
    srt_path = timing_en_srt(video_dir)
    if srt_path is not None:
        video.srt_rel = srt_path.relative_to(video_dir).as_posix()
        video.blocks = parse_srt(files.open(f"{slug}/{video.srt_rel}"))

    whisper_rel = f"{slug}/source/whisper.json"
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
    sources = _Sources(talk_id=talk_dir.name, language=meta.get("language") or "en", inputs=files.shas)

    if (talk_dir / "transcript_en.txt").is_file():
        sources.paragraphs = load_transcript(str(files.open("transcript_en.txt")))
        if not sources.paragraphs:
            sources.reasons.append("transcript_en.txt has no text")
    else:
        sources.reasons.append("no transcript_en.txt")

    ignored = video_roles.declared_ignored_slugs(talk_dir)
    for entry in meta.get("videos") or []:
        slug = entry.get("slug")
        if not slug or slug in ignored:
            continue
        video = _read_video(files, slug, sources.language)
        sources.videos.append(video)
        if video.unusable:
            sources.reasons.append(video.unusable)
    return sources


def check_talk(talk_dir: Path) -> Report | None:
    """The talk's report, or None when it has no video to check against."""
    talk_dir = Path(talk_dir)
    if video_roles.text_only(talk_dir):
        return None
    sources = _read_sources(talk_dir)
    return Report(
        talk_id=sources.talk_id,
        verdict="failed" if sources.reasons else "clean",
        reasons=sources.reasons,
        videos=[
            VideoSummary(slug=video.slug, srt=video.srt_rel, whisper=video.whisper is not None)
            for video in sources.videos
        ],
        findings=[],
        inputs=sources.inputs,
    )
