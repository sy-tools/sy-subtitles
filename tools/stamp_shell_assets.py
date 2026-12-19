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

It also pins the page's script-src to the site's own path. Every Pages site of
an owner is served from one origin (<owner>.github.io), so the 'self' the page
is written with would admit a script from any of them; the source keeps 'self'
so that the page runs wherever it is served for development and tests.
"""

from __future__ import annotations

import re
from pathlib import Path
from urllib.parse import urlsplit

# The fingerprint tools/compute_shell_version.sh prints.
VERSION = re.compile(r"[0-9a-f]{12}")
OWN_ASSET = re.compile(r'((?:href|src)="((?:css|js)/[\w.-]+\.(css|js)))(\?[^"]*)?"')
CSP_META = re.compile(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"')
SELF = re.compile(r"(?<=\s)'self'(?=\s|$)")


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


def pin_script_src(html: str, pages_url: str) -> str:
    url = urlsplit(pages_url)
    if url.scheme != "https" or not url.hostname:
        raise ValueError(f"not an https site URL: {pages_url!r}")
    # A source without the trailing slash matches that exact path only.
    source = f"https://{url.netloc}{url.path.rstrip('/')}/"
    match = CSP_META.search(html)
    if not match:
        raise ValueError("the page has no Content-Security-Policy <meta>")
    directives = match.group(1).split(";")
    for i, directive in enumerate(directives):
        tokens = directive.split()
        if tokens and tokens[0] == "script-src":
            # Refused rather than skipped: the deploy would ship unpinned without a word.
            if "'self'" not in tokens[1:]:
                raise ValueError("script-src does not name 'self', so there is nothing to pin")
            directives[i] = SELF.sub(source, directive, count=1)
            break
    else:
        raise ValueError("the policy has no script-src")
    return html[: match.start(1)] + ";".join(directives) + html[match.end(1) :]


def main(argv: list[str] | None = None) -> None:
    import argparse

    parser = argparse.ArgumentParser(
        description="Stamp a page's own css/ and js/ URLs with ?shell=<version> and pin its script-src to the site."
    )
    parser.add_argument("page", type=Path)
    parser.add_argument("version", help="the shell fingerprint, 12 hex digits")
    parser.add_argument("--pages-url", required=True, help="the URL the site is served from (configure-pages base_url)")
    args = parser.parse_args(argv)
    html = stamp(args.page.read_text(encoding="utf-8"), args.version)
    args.page.write_text(pin_script_src(html, args.pages_url), encoding="utf-8")


if __name__ == "__main__":
    main()
