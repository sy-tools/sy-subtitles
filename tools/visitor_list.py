"""What GitHub would answer the talk list with, written into the site at deploy.

Without a sign-in the list costs a visitor two calls to GitHub's API and one
read per talk, and the API answers an address 60 times an hour: a phone carrier
puts many people behind one address, and a refused first visit had no list at
all. The page reads these instead (`loadManifest` in site/js/app.js):

- `repo/metas.json`: every talk's meta.yaml under the git sha of its bytes. The
  page asks for the sha the tree names, so an old copy can lack a talk's text
  but never give a wrong one.
- `repo/tree.json`: the talks' files as the Trees API lists them. Read only when
  the API refuses the page and no newer list is kept from an earlier visit.
"""

import argparse
import hashlib
import json
import subprocess
from pathlib import Path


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


def build(talks: Path, site: Path) -> None:
    out = site / "repo"
    out.mkdir(exist_ok=True)
    for name, content in {"metas": metas(talks), "tree": tree(talks)}.items():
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
