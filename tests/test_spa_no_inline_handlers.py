"""No page the site serves carries an inline event handler.

An `on*=` attribute is script compiled from a string, which the app's policy
refuses (`script-src-attr 'none'`); markup names its handler instead
(`data-action`, js/ui_actions.js). The browser tests hear a refusal only on a
surface they open, so a handler anywhere else would fail in production alone,
and silently.

Two places a handler can hide: the markup of a page, and HTML that a script
builds as a string, which an HTML parser reads as script text.
"""

import re
from html.parser import HTMLParser
from pathlib import Path

import pytest

from tools.share_pages import Frame, SharePage, page_html

SITE = Path(__file__).parent.parent / "site"
PAGES = ["index.html", "styleguide.html", "404.html"]


class _Scan(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.handlers = []
        self.scripts = []
        self._in_script = False

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if name.lower().startswith("on"):
                self.handlers.append(f"<{tag} {name}={value!r}> line {self.getpos()[0]}")
        self._in_script = tag == "script"

    def handle_endtag(self, tag):
        if tag == "script":
            self._in_script = False

    def handle_data(self, data):
        if self._in_script:
            self.scripts.append(data)


def _scan(text):
    scan = _Scan()
    scan.feed(text)
    scan.close()
    return scan


def _share_page():
    page = SharePage(
        token="0123456789",
        talk_id="2001-01-01_Test-Talk",
        slug="video",
        title="Test Talk",
        description="A test",
        video_ref="x",
        frame=Frame(b"", 16, 9),
        name="Test",
    )
    return page_html(page, "https://example.invalid/sy-subtitles/")


def _documents():
    docs = {name: (SITE / name).read_text(encoding="utf-8") for name in PAGES}
    docs["share page (tools/share_pages.py)"] = _share_page()
    return docs


@pytest.mark.parametrize("name", [*PAGES, "share page (tools/share_pages.py)"])
def test_no_markup_carries_an_inline_handler(name):
    assert _scan(_documents()[name]).handlers == []


# An attribute inside a string: whitespace, the name, `=`, then a quote (perhaps
# escaped). `el.onclick = function` never matches — a property set to a
# function is not compiled from a string, and the policy allows it.
_BUILT_HANDLER = re.compile(r"""\son[a-z]+=\\?["']""")
_SET_HANDLER = re.compile(r"""setAttribute\(\s*['"]on""", re.I)


def _scripts():
    out = {}
    for name, text in _documents().items():
        out[name] = "\n".join(_scan(text).scripts)
    for path in sorted((SITE / "js").rglob("*.js")):
        if "vendor" not in path.parts:
            out[str(path.relative_to(SITE))] = path.read_text(encoding="utf-8")
    return out


def test_no_script_builds_an_inline_handler():
    offenders = []
    for name, text in _scripts().items():
        for number, line in enumerate(text.splitlines(), 1):
            if _BUILT_HANDLER.search(line) or _SET_HANDLER.search(line):
                offenders.append(f"{name}:{number}: {line.strip()[:120]}")
    assert offenders == []


def test_the_script_scan_sees_a_built_handler():
    assert _BUILT_HANDLER.search("""'<button onclick="go()">'""")
    assert _BUILT_HANDLER.search("""' onclick=\\'go()\\''""")
    assert _SET_HANDLER.search("""el.setAttribute('onclick', 'go()')""")
    assert not _BUILT_HANDLER.search("d.onclick = function(e) {}")
    assert not _BUILT_HANDLER.search('<meta property="og:title" content="x">')
