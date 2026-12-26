"""What the talk list reads beside the page, written into the site at deploy.

Without a sign-in the list costs a visitor two calls to GitHub's API and one
read per talk, and the API answers an address 60 times an hour: a phone carrier
puts many people behind one address, and a refused first visit had no list at
all. The page reads the first two instead (`loadManifest` in site/js/app.js):

- `repo/metas.json`: every talk's meta.yaml under the git sha of its bytes. The
  page asks for the sha the tree names, so an old copy can lack a talk's text
  but never give a wrong one.
- `repo/tree.json`: the talks' files as the Trees API lists them. Read only when
  the API refuses the page and no newer list is kept from an earlier visit.
- `repo/talks.json`: a talk's title and place in Ukrainian, which only its
  transcript has, and its place in English: what the list's search finds it by
  besides the title on its card (site/js/talk_search.js). And its length, which
  the card shows.
"""

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

import yaml

from tools.source_align import ngram_positions, tokens
from tools.srt_utils import parse_srt
from tools.video_roles import RoleError, build_slugs


def blob_sha(data: bytes) -> str:
    """The name git gives a file with these bytes."""
    return hashlib.sha1(b"blob %d\0" % len(data) + data, usedforsecurity=False).hexdigest()


def _git(root: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True, text=True).stdout


def metas(talks: Path) -> dict[str, str]:
    texts = (path.read_bytes() for path in sorted(talks.glob("*/meta.yaml")))
    return {blob_sha(data): data.decode("utf-8") for data in texts}


def tree(talks: Path) -> dict:
    listing = _git(talks.parent, "ls-tree", "-r", "-z", "HEAD", f"{talks.name}/").split("\0")
    files = []
    for line in filter(None, listing):
        about, path = line.split("\t", 1)
        files.append({"path": path, "sha": about.split()[2]})
    return {
        "sha": _git(talks.parent, "rev-parse", "HEAD").strip(),
        "date": _git(talks.parent, "show", "-s", "--format=%cI", "HEAD").strip(),
        "tree": files,
    }


# Date, title, place, language: the four lines a transcript begins with.
_HEADER = re.compile(r"[^\n]*\n(?P<title_uk>[^\n]*)\n(?P<place_uk>[^\n]*)\nМова промови:")


def _header(transcript: Path) -> dict[str, str]:
    found = transcript.exists() and _HEADER.match(transcript.read_text(encoding="utf-8", errors="replace"))
    return found.groupdict() if found else {}


# Until a video has Ukrainian subtitles, its English track says how long it is.
_TRACKS = ("final/uk.srt", "final/en.srt", "source/en.srt")

# After a longer one it is a puja that goes on, or singing. The last subtitle may
# be left on the screen meanwhile: one is there for 71 minutes.
_LONGEST_PAUSE_MS = 60_000


def _cues(video: Path) -> list[dict]:
    track = next((video / name for name in _TRACKS if (video / name).exists()), None)
    return parse_srt(track) if track else []


def _spoken_ms(cues: list[dict]) -> int:
    """How long one speaks, pauses of up to a minute included."""
    spoken, until = 0, float("-inf")
    for start, end in sorted((cue["start_ms"], cue["end_ms"]) for cue in cues):
        end = min(end, start + _LONGEST_PAUSE_MS)
        if start - until > _LONGEST_PAUSE_MS:
            until = start
        spoken += max(0, end - until)
        until = max(until, end)
    return spoken


def _phrases(cues: list[dict]) -> set[tuple[str, ...]]:
    return set(ngram_positions(tokens(" ".join(cue["text"] for cue in cues)), 4))


def _minutes(talk: Path) -> int:
    """How long one speaks in a talk, its parts added up; 0 where that cannot be told."""
    try:
        parts = [_cues(talk / part) for part in build_slugs(talk)]
    except (RoleError, TypeError, UnicodeDecodeError):  # TypeError: `videos:` with nothing after it
        return 0
    if not all(parts):
        return 0
    # Two recordings of one talk are not twice as long. The fullest goes first:
    # what the other says has all been said by then.
    said, spoken = set(), 0
    for phrases, ms in sorted(((_phrases(cues), _spoken_ms(cues)) for cues in parts), key=lambda part: -len(part[0])):
        if len(phrases & said) <= len(phrases) / 2:
            spoken += ms
        said |= phrases
    return round(spoken / 60_000)


def details(talks: Path) -> dict[str, dict[str, str | int]]:
    known = {}
    for meta in sorted(talks.glob("*/meta.yaml")):
        talk = meta.parent
        place_en = (yaml.safe_load(meta.read_text(encoding="utf-8")) or {}).get("location")
        said = {**_header(talk / "transcript_uk.txt"), "place_en": str(place_en or "")}
        known[talk.name] = {field: text.strip() for field, text in said.items() if text.strip()}
        if minutes := _minutes(talk):
            known[talk.name]["minutes"] = minutes
    return {talk: said for talk, said in known.items() if said}


def build(talks: Path, site: Path) -> None:
    out = site / "repo"
    out.mkdir(exist_ok=True)
    for name, content in {"metas": metas(talks), "tree": tree(talks), "talks": details(talks)}.items():
        (out / f"{name}.json").write_text(
            json.dumps(content, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
        )


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--talks", default="talks", help="the talks directory of a checkout")
    parser.add_argument("--site", default="site", help="the site being deployed; the files go to its repo/")
    args = parser.parse_args(argv)
    build(Path(args.talks).resolve(), Path(args.site))


if __name__ == "__main__":
    main()
