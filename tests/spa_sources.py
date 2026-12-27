"""The app's JavaScript as the browser gets it: index.html and every script it loads.

A guard that says "nowhere in the app" has to read all of it. One that reads
index.html alone stops seeing a line the day it moves into a module, and stays
green.

JS twin: tests/spa_sources.js.
"""

import os
import re
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"
# What a browser is given. In CI that is the site as the deploy publishes it, its
# code shrunk (tools/shrink_site); what a test reads as text stays the source.
SERVED_SITE = Path(os.environ.get("SY_E2E_SITE") or SITE)
INDEX = "index.html"
# Third-party code answers to none of the app's conventions.
VENDOR = "js/vendor/"

# Tolerant of other attributes (`defer`, `type="module"`), as the precache
# lockstep in test_sw_precache.js is.
_SCRIPT_TAG = re.compile(r'<script\b[^>]*\bsrc="(js/[^"]+\.js)"')
_SCRIPT_ELEMENT = re.compile(r'<script\b[^>]*\bsrc="(js/[^"]+\.js)"[^>]*></script>')


def index_html() -> str:
    return (SITE / INDEX).read_text(encoding="utf-8")


def loaded_script_paths(html: str) -> list[str]:
    """The local scripts a page loads, in tag order — read from the tags, never listed by hand."""
    return [src for src in _SCRIPT_TAG.findall(html) if not src.startswith(VENDOR)]


def own_script_paths(html: str) -> list[str]:
    """The loaded scripts no test can require (no module.exports): the page's own code.

    That is the app body, and the lines that build a module's one instance from
    the page's globals.
    """
    return [name for name in loaded_script_paths(html) if "module.exports" not in (SITE / name).read_text("utf-8")]


def page_with_own_code() -> str:
    """index.html with the page's own code written out after the tag that loads it.

    The markup and the code that drives it as one text, in the order the browser
    meets them, for a guard that reads the two together.
    """
    html = index_html()
    own = set(own_script_paths(html))

    def expand(match: re.Match) -> str:
        name = match.group(1)
        return match.group(0) + "\n" + (SITE / name).read_text("utf-8") if name in own else match.group(0)

    return _SCRIPT_ELEMENT.sub(expand, html)


def spa_sources() -> list[tuple[str, str]]:
    """(name, text) pairs: index.html first, then the scripts in load order."""
    html = index_html()
    scripts = [(name, (SITE / name).read_text(encoding="utf-8")) for name in loaded_script_paths(html)]
    return [(INDEX, html), *scripts]


def sources_mentioning(needle: str, except_: tuple[str, ...] = ()) -> list[str]:
    """The names of the sources `needle` occurs in.

    `except_` names the one module that owns the thing and so may spell it out.
    """
    return [name for name, text in spa_sources() if name not in except_ and needle in text]
