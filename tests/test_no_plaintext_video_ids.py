"""CI guard: no tracked file may carry a real video id in plaintext.

``test_no_plaintext_vimeo.py`` keeps links out of ``meta.yaml``; this one keeps
the ids themselves out of everything else — fixtures, tests, docs, code. The
real ids are known exactly: every ``video_ref`` and ``media_refs`` entry of
every ``talks/*/meta.yaml`` decodes to one, and so does every ref in
``tests/fixtures/retired_video_refs.txt``. So instead of guessing what an id
looks like, the guard looks for those ids, as whole tokens, in every file
``git ls-files`` lists. A hit is reported as file:line, provider and a short
hash — never the id, which would put it into a CI log.
"""

import hashlib
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

import yaml

from tools.vimeo_codec import decode_video_source

_ROOT = Path(__file__).resolve().parent.parent
_RETIRED_REFS = _ROOT / "tests" / "fixtures" / "retired_video_refs.txt"

# whisper.json is speech recognition output: timings plus the words heard on
# the audio (tools/whisper_run.py, checked by validate_whisper_json), so no
# field of it can carry a link. It is also two thirds of the tracked bytes.
_SKIPPED_NAMES = frozenset({"whisper.json"})
_SKIPPED_PREFIXES = ("site/js/vendor/",)

# amruta publishes its caption track with the video's own link in one cue, and
# source/en.srt is that track taken as published.
_AMRUTA_CAPTION_SRT_RE = re.compile(r"^talks/[^/]+/(?:[^/]+/)?source/en\.srt$")
_AMRUTA_SOURCE_VIDEO_LINE_RE = re.compile(rb"^Source video: https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}\r?$")
# A podcast talk's own episode link, not a video the pipeline plays; the
# meta.yaml guard exempts the same talk-level key.
_META_YAML_RE = re.compile(r"^talks/[^/]+/meta\.yaml$")
_TALK_LEVEL_YOUTUBE_URL_RE = re.compile(rb"^youtube_url:")

_ALNUM_RUN = re.compile(rb"[A-Za-z0-9]+")


@dataclass(frozen=True)
class Hit:
    path: str
    line: int
    provider: str
    digest: str

    def __str__(self) -> str:
        return f"{self.path}:{self.line} {self.provider} id sha256:{self.digest}"


def ids_of_refs(refs) -> dict[bytes, str]:
    """Map each provider id a ref decodes to onto its provider.

    A Vimeo path yields its id and its private hash; a Bunny id yields its
    guid, since the library number is shared by every video of the account.
    """
    ids: dict[bytes, str] = {}
    for ref in refs:
        source = decode_video_source(ref)
        parts = source.id.split("/")
        if source.provider == "bn":
            parts = parts[1:]
        for part in parts:
            ids[part.encode("ascii")] = source.provider
    return ids


def _corpus_refs() -> list[str]:
    refs = []
    for meta in sorted((_ROOT / "talks").glob("*/meta.yaml")):
        data = yaml.safe_load(meta.read_text(encoding="utf-8")) or {}
        for video in data.get("videos") or []:
            if video.get("video_ref"):
                refs.append(video["video_ref"])
            refs.extend(video.get("media_refs") or [])
    return refs


def _retired_refs() -> list[str]:
    lines = _RETIRED_REFS.read_text(encoding="utf-8").splitlines()
    return [line.strip() for line in lines if line.strip() and not line.startswith("#")]


class IdScanner:
    """Finds whole-token occurrences of known ids in file contents.

    A token boundary is any character outside ``[A-Za-z0-9]``: YouTube and
    Drive ids contain ``-`` and ``_`` themselves, and amruta's pages glue ids
    into names such as ``youtube-link-<id>``, so those two cannot end a token.
    Requiring the boundary is what keeps a short numeric Vimeo id from
    matching inside a longer number such as a float's fraction.
    """

    def __init__(self, ids: dict[bytes, str]) -> None:
        self._ids = ids
        # Each id is looked up by its longest alphanumeric run, so one
        # tokenisation pass per file finds every candidate before any
        # per-id search runs.
        self._by_key: dict[bytes, list[bytes]] = {}
        for video_id in ids:
            key = max(_ALNUM_RUN.findall(video_id), key=len)
            self._by_key.setdefault(key, []).append(video_id)
        shortest = min((len(key) for key in self._by_key), default=1)
        self._token = re.compile(rb"[A-Za-z0-9]{%d,}" % shortest)
        self._patterns: dict[bytes, re.Pattern[bytes]] = {}

    def _pattern(self, video_id: bytes) -> re.Pattern[bytes]:
        if video_id not in self._patterns:
            self._patterns[video_id] = re.compile(rb"(?<![A-Za-z0-9])" + re.escape(video_id) + rb"(?![A-Za-z0-9])")
        return self._patterns[video_id]

    def scan(self, path: str, data: bytes) -> list[Hit]:
        hits = []
        for key in self._by_key.keys() & set(self._token.findall(data)):
            for video_id in self._by_key[key]:
                for match in self._pattern(video_id).finditer(data):
                    start = data.rfind(b"\n", 0, match.start()) + 1
                    end = data.find(b"\n", match.end())
                    line = data[start : end if end != -1 else len(data)]
                    if _is_exempt(path, line):
                        continue
                    hits.append(
                        Hit(
                            path,
                            data.count(b"\n", 0, match.start()) + 1,
                            self._ids[video_id],
                            hashlib.sha256(video_id).hexdigest()[:12],
                        )
                    )
        return sorted(hits, key=lambda hit: (hit.path, hit.line))


def _is_exempt(path: str, line: bytes) -> bool:
    if _AMRUTA_CAPTION_SRT_RE.match(path):
        return bool(_AMRUTA_SOURCE_VIDEO_LINE_RE.match(line))
    if _META_YAML_RE.match(path):
        return bool(_TALK_LEVEL_YOUTUBE_URL_RE.match(line))
    return False


def _tracked_text_files():
    listed = subprocess.run(["git", "ls-files", "-z"], cwd=_ROOT, capture_output=True, check=True).stdout
    for name in listed.decode("utf-8").split("\0"):
        if not name or name.startswith(_SKIPPED_PREFIXES) or name.rsplit("/", 1)[-1] in _SKIPPED_NAMES:
            continue
        path = _ROOT / name
        if not path.is_file():
            continue
        data = path.read_bytes()
        if b"\0" in data[:8192]:
            continue
        yield name, data


_YT = b"Qz9-kL_mW3x"
_GD = b"1Qz9kLmW3xVb7Nt2Pr5Sd8Fg0Hj4Kc6Ya"
_VIMEO = b"918273645"
_VIMEO_HASH = b"0a9b8c7d6e"
_BN_GUID = b"0f1e2d3c-4b5a-4968-8776-655443322110"
_SCANNER = IdScanner({_YT: "yt", _GD: "gd", _VIMEO: "vimeo", _VIMEO_HASH: "vimeo", _BN_GUID: "bn"})


def _lines_hit(path: str, text: str) -> list[int]:
    return [hit.line for hit in _SCANNER.scan(path, text.encode("utf-8"))]


def test_finds_an_id_in_a_link():
    text = "\n".join(
        [
            "https://youtu.be/" + _YT.decode() + "?t=96",
            "https://drive.google.com/file/d/" + _GD.decode() + "/view",
            "https://vimeo.com/" + _VIMEO.decode() + "/" + _VIMEO_HASH.decode(),
            "https://player.mediadelivery.net/play/123456/" + _BN_GUID.decode(),
        ]
    )
    assert _lines_hit("docs/notes.md", text) == [1, 2, 3, 3, 4]


def test_finds_an_id_outside_a_link():
    text = "\n".join(
        [
            "    assert parsed.id == '" + _YT.decode() + "'",
            '<input id="youtube-link-' + _YT.decode() + '">',
            "parts = ['" + _VIMEO.decode() + "', 'en', 'vtt']",
        ]
    )
    assert _lines_hit("tests/test_example.py", text) == [1, 2, 3]


def test_ignores_an_id_inside_a_longer_alphanumeric_run():
    text = "\n".join(
        [
            '"band": 268.0' + _VIMEO.decode() + "4512",
            "x" + _YT.decode(),
            _GD.decode() + "Z",
            "r2" + _VIMEO_HASH.decode(),
        ]
    )
    assert _lines_hit("tests/fixtures/cases.json", text) == []


def test_exempts_only_the_source_video_line_of_an_amruta_caption_track():
    line = "Source video: https://www.youtube.com/watch?v=" + _YT.decode()
    srt = "1\n00:00:00,010 --> 00:00:00,020\n" + line + "\n\n2\n00:00:01,000 --> 00:00:02,000\n" + _YT.decode()
    assert _lines_hit("talks/2000-01-01_Talk/Video/source/en.srt", srt) == [7]
    assert _lines_hit("talks/2000-01-01_Talk/source/en.srt", line) == []
    assert _lines_hit("talks/2000-01-01_Talk/Video/final/en.srt", line) == [1]
    assert _lines_hit("tests/fixtures/en.srt", line) == [1]
    assert _lines_hit("talks/2000-01-01_Talk/Video/source/en.srt", line + " and more") == [1]


def test_exempts_only_the_talk_level_youtube_url_of_a_meta_yaml():
    line = "youtube_url: https://www.youtube.com/watch?v=" + _YT.decode()
    assert _lines_hit("talks/2000-01-01_Talk/meta.yaml", line) == []
    assert _lines_hit("talks/2000-01-01_Talk/meta.yaml", "  " + line) == [1]
    assert _lines_hit("tests/fixtures/meta.yaml", line) == [1]


def test_reports_a_hit_without_the_id():
    (hit,) = _SCANNER.scan("docs/notes.md", b"see " + _YT)
    assert _YT.decode() not in str(hit)
    assert str(hit).startswith("docs/notes.md:1 yt id sha256:")


def test_knows_the_ids_of_every_talk_and_every_retired_ref():
    corpus = ids_of_refs(_corpus_refs())
    retired = ids_of_refs(_retired_refs())
    assert {"yt", "gd", "bn", "vimeo"} <= set(corpus.values())
    assert len(corpus) > 1000
    assert {"vimeo", "gd"} <= set(retired.values())


def test_no_tracked_file_contains_a_real_video_id_in_plaintext():
    scanner = IdScanner(ids_of_refs(_corpus_refs() + _retired_refs()))
    hits = [hit for name, data in _tracked_text_files() for hit in scanner.scan(name, data)]
    assert not hits, (
        "Real video ids found in plaintext. Replace each with a synthetic id of the same shape "
        "(a test fixture) or drop it (a comment); a link in meta.yaml is stored as a video_ref:\n"
        + "\n".join(f"  {hit}" for hit in hits)
    )
