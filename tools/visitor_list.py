"""What the talk list reads beside the page, written into the site at deploy.

Without a sign-in the list costs a visitor two calls to GitHub's API and one
read per talk, and the API answers an address 60 times an hour: a phone carrier
puts many people behind one address, and a refused first visit had no list at
all. So the deploy leaves two files (site/js/app.js reads them):

- `repo/list.json`: the list itself, as the page would build it of the deploy's
  commit. A first visit opens on it while GitHub is still to answer, and any
  visit GitHub refuses that keeps none newer. The page takes a talk over from it
  only where GitHub names the same meta.yaml, so an old copy can lack a talk but
  never give a wrong one.
- `repo/talks.json`: a talk's title and place in Ukrainian, which only its
  transcript has, and its place in English: what the list's search finds it by
  besides the title on its card (site/js/talk_search.js).
"""

import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

import yaml


def blob_sha(data: bytes) -> str:
    """The name git gives a file with these bytes."""
    return hashlib.sha1(b"blob %d\0" % len(data) + data, usedforsecurity=False).hexdigest()


def _git(root: Path, *args: str) -> str:
    return subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True, text=True).stdout


LIST_BUILDER = Path(__file__).with_name("talk_list.js")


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


def talk_list(tree: dict, metas: dict[str, str]) -> dict:
    """Built by the page's own code, under node: there is no second one to keep in step with it."""
    answer = json.dumps({**tree, "metas": metas}, ensure_ascii=False)
    done = subprocess.run(["node", LIST_BUILDER], input=answer, check=True, stdout=subprocess.PIPE, encoding="utf-8")
    return json.loads(done.stdout)


# Date, title, place, language: the four lines a transcript begins with.
_HEADER = re.compile(r"[^\n]*\n(?P<title_uk>[^\n]*)\n(?P<place_uk>[^\n]*)\nМова промови:")


def _header(transcript: Path) -> dict[str, str]:
    found = transcript.exists() and _HEADER.match(transcript.read_text(encoding="utf-8", errors="replace"))
    return found.groupdict() if found else {}


def details(talks: Path) -> dict[str, dict[str, str]]:
    known = {}
    for meta in sorted(talks.glob("*/meta.yaml")):
        place_en = (yaml.safe_load(meta.read_text(encoding="utf-8")) or {}).get("location")
        said = {**_header(meta.parent / "transcript_uk.txt"), "place_en": str(place_en or "")}
        known[meta.parent.name] = {field: text.strip() for field, text in said.items() if text.strip()}
    return {talk: said for talk, said in known.items() if said}


def build(talks: Path, site: Path) -> None:
    out = site / "repo"
    out.mkdir(exist_ok=True)
    for name, content in {"list": talk_list(tree(talks), metas(talks)), "talks": details(talks)}.items():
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
