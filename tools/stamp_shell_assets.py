"""Stamp the deployed page's own stylesheets and scripts with the shell version.

Run by .github/workflows/deploy-pages.yml on site/index.html. GitHub Pages
serves every file with max-age=600 under a URL that never changes, so for ten
minutes after a deploy a browser could pair the new index.html with the
css/ and js/ it cached before: the page then renders with rules it does not
match, or calls functions an old script does not have. With ?shell=<version>
the new page names files no cache holds, and a page still cached names the
files it was built with. Pages ignores the query; the service worker keeps
each file under it, and drops a deploy's files once the page of a later one is
cached with all of its own (site/sw.js adopt).
"""

from __future__ import annotations

import re
from pathlib import Path

# The fingerprint tools/compute_shell_version.sh prints.
VERSION = re.compile(r"[0-9a-f]{12}")
OWN_ASSET = re.compile(r'((?:href|src)="((?:css|js)/[\w.-]+\.(css|js)))(\?[^"]*)?"')


def stamp(html: str, version: str) -> str:
    if not VERSION.fullmatch(version):
        raise ValueError(f"not a shell version: {version!r}")
    kinds = set()

    def add(match: re.Match) -> str:
        if match.group(4):
            raise ValueError(f"already carries a query: {match.group(2)}{match.group(4)}")
        kinds.add(match.group(3))
        return f'{match.group(1)}?shell={version}"'

    out = OWN_ASSET.sub(add, html)
    # A page that loads none of its own css, or none of its own js, means the
    # markup moved away from this pattern, and the deploy would ship unstamped.
    if kinds != {"css", "js"}:
        raise ValueError(f"expected the page's own css/ and js/, found only: {sorted(kinds)}")
    return out


def main(argv: list[str] | None = None) -> None:
    import argparse

    parser = argparse.ArgumentParser(description="Stamp a page's own css/ and js/ URLs with ?shell=<version>.")
    parser.add_argument("page", type=Path)
    parser.add_argument("version", help="the shell fingerprint, 12 hex digits")
    args = parser.parse_args(argv)
    args.page.write_text(stamp(args.page.read_text(encoding="utf-8"), args.version), encoding="utf-8")


if __name__ == "__main__":
    main()
