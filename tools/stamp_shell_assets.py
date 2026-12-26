"""Name the deployed site's own files by their bytes, and pin the page's scripts to the site.

Run by .github/workflows/deploy-pages.yml. GitHub Pages serves every file with
max-age=600 under a URL that never changes, so for ten minutes after a deploy a
browser could pair the new index.html with the css/ and js/ it cached before:
the page then renders with rules it does not match, or calls functions an old
script does not have. With ?shell=<fingerprint of the file> the new page names
files no cache holds, and a page still cached names the files it was built
with. A file a deploy leaves alone keeps its name, so a browser that has it
downloads nothing. Pages ignores the query; the service worker keeps each file
under it (site/sw.js).

The fonts are named by the stylesheets and by the worker's precache list, so
those are rewritten too, before the page: a stylesheet's fingerprint is that of
the text it is served with.

The page's script-src is pinned to the site's own path. Every Pages site of an
owner is served from one origin (<owner>.github.io), so the 'self' the page is
written with would admit a script from any of them; the source keeps 'self' so
that the page runs wherever it is served for development and tests.
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Callable
from pathlib import Path
from urllib.parse import urlsplit

PAGE = "index.html"
WORKER = "sw.js"
OWN_ASSET = re.compile(r'((?:href|src)=")((?:css|js)/[\w./-]+\.(css|js))(\?[^"]*)?"')
FONT = re.compile(r"""(fonts/[\w.-]+\.(?:ttf|woff2))(?=["')])""")
# One of the site's files named in a way the two above do not know.
BARE = re.compile(
    r"""(?:(?:href|src)\s*=|url\()\s*["']?((?:\.\.?/)?(?:css|js|fonts)/[\w./-]+)(?=[\s"')>])""", re.IGNORECASE
)
CSP_META = re.compile(r'<meta http-equiv="Content-Security-Policy" content="([^"]*)"')
SELF = re.compile(r"(?<=\s)'self'(?=\s|$)")


def fingerprint(data: bytes) -> str:
    # The worker computes the same of what it is served (stampOfDigest, site/js/sw_routing.js).
    return hashlib.sha256(data).hexdigest()[:12]


def stamped(read: Callable[[str], bytes]) -> dict[str, bytes]:
    """The files that name others, rewritten: {path in the site: bytes}. `read` gives a file of the site."""
    out: dict[str, bytes] = {}

    def as_served(path: str) -> bytes:
        return out[path] if path in out else read(path)

    def named(path: str) -> str:
        return f"{path}?shell={fingerprint(as_served(path))}"

    # What these patterns miss would ship unstamped, without a word: hence every refusal here.
    page = read(PAGE).decode("utf-8")
    own = list(OWN_ASSET.finditer(page))
    if (kinds := {m.group(3) for m in own}) != {"css", "js"}:
        raise ValueError(f"expected the page's own css/ and js/, found only: {sorted(kinds)}")
    if stamped_before := [m.group(2) + m.group(4) for m in own if m.group(4)]:
        raise ValueError(f"already carry a query: {stamped_before}")

    sheets = sorted({m.group(2) for m in own if m.group(3) == "css"})
    for path in [*sheets, WORKER]:
        out[path] = FONT.sub(lambda m: named(m.group(1)), read(path).decode("utf-8")).encode("utf-8")
    if out[WORKER] == read(WORKER) or all(out[path] == read(path) for path in sheets):
        raise ValueError(f"no font named in {WORKER}, or in none of {sheets}")

    out[PAGE] = OWN_ASSET.sub(lambda m: f'{m.group(1)}{named(m.group(2))}"', page).encode("utf-8")
    for path in [PAGE, *sheets]:
        if bare := BARE.findall(out[path].decode("utf-8")):
            raise ValueError(f"{path} names files in a way not known here: {bare}")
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
        description="Name a site's own files by their bytes (?shell=<fingerprint>) and pin its page's script-src to it."
    )
    parser.add_argument("site", type=Path, help="the site's directory, rewritten in place")
    parser.add_argument("--pages-url", required=True, help="the URL the site is served from (configure-pages base_url)")
    args = parser.parse_args(argv)
    files = stamped(lambda path: (args.site / path).read_bytes())
    files[PAGE] = pin_script_src(files[PAGE].decode("utf-8"), args.pages_url).encode("utf-8")
    for path, data in files.items():
        (args.site / path).write_bytes(data)


if __name__ == "__main__":
    main()
