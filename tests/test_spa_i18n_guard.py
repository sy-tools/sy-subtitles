"""A translated message reaches the page only through the i18n layer.

A message (site/js/i18n_msg.js) carries its key onto the node it is painted
on, and that is what lets a language switch redraw it in place. Turned into a
string first — escaped, concatenated, `.replace`d, assigned to `textContent` —
it loses the key, and the text stays in the old language after a switch.

The browser suites hear every leak on a path they run (tests/e2e_i18n.py);
this reads the source for the forms a leak usually takes, so one on a path no
test runs is caught too. It is a net of patterns, not a proof: the runtime
guard is the one that cannot be talked round.
"""

import re

from tests.spa_sources import spa_sources

LAYER = "js/i18n_msg.js"
PLAIN_MARK = "i18n-plain:"
LOCALE_MARK = "i18n-locale:"

# `t(` as the app spells a message: t(...), o.t(...), deps.t(...), v.t(...).
_T = r"(?<![\w$])(?:[A-Za-z_$][\w$]*\.)?t\("
_SINK_METHODS = ("html", "attr", "paint", "paintAttr", "plainText")
_NOT_A_SINK = r"(?!\s*\.(?:" + "|".join(_SINK_METHODS) + r")\()"

LEAK_PATTERNS = {
    "escaped": re.compile(r"\besc\(\s*" + _T),
    "assigned as text": re.compile(
        r"\.(?:textContent|innerText|innerHTML|title|placeholder|value|label)\s*=\s*(?:[^;]*\?\s*)?" + _T
    ),
    "set as an attribute": re.compile(r"setAttribute\(\s*'[^']+'\s*,\s*" + _T),
    "used as a string": re.compile(_T + r"'[^']*'\)\s*\.(?!(?:" + "|".join(_SINK_METHODS) + r")\()[A-Za-z]+\("),
    "concatenated": re.compile(r"(?:\+\s*" + _T + r"'[^']*'\)" + _NOT_A_SINK + r")|(?:" + _T + r"'[^']*'\)\s*\+)"),
}

# The language and its locale belong to the layer: a date or a word read off
# them anywhere else is fixed in the language it was drawn in.
OWNED_BY_LAYER = {
    "the current language read outside the layer": re.compile(r"\bcurrentLang\b"),
    "a plural word picked outside the layer": re.compile(r"\bplural(?:For|Word)\("),
    "the tab title set outside setTitle()": re.compile(r"\bdocument\.title\s*="),
}
LOCALE_FORMAT = re.compile(r"\.toLocale(?:Date|Time)?String\(|\bIntl\.DateTimeFormat\(")
PLAIN_TEXT = re.compile(r"\.plainText\(\)")


def _sources():
    return [(name, text) for name, text in spa_sources() if not name.endswith(LAYER)]


def _marked(lines, i, mark):
    return mark in lines[i] or (i > 0 and mark in lines[i - 1])


def _scan(check):
    out = []
    for name, text in _sources():
        lines = text.splitlines()
        for i, line in enumerate(lines):
            if line.lstrip().startswith("//"):
                continue
            why = check(lines, i, line)
            if why:
                out.append(f"  {name}:{i + 1}: {why}: {line.strip()}")
    return out


def test_no_message_is_turned_into_a_string():
    def check(_lines, _i, line):
        return next((why for why, rx in LEAK_PATTERNS.items() if rx.search(line)), None)

    leaks = _scan(check)
    assert not leaks, (
        "A message turned into a string loses its key and stays in the old language "
        "after a switch. Paint it with .html()/.attr()/.paint()/.paintAttr()/setTitle(), "
        "with any values as its args:\n" + "\n".join(leaks)
    )


def test_language_state_stays_in_the_layer():
    def check(_lines, _i, line):
        return next((why for why, rx in OWNED_BY_LAYER.items() if rx.search(line)), None)

    found = _scan(check)
    assert not found, "Use i18n.lang(), plural(n, key), i18n.setTitle(msg):\n" + "\n".join(found)


def test_a_date_is_formatted_in_the_layer_or_says_why_not():
    def check(lines, i, line):
        if LOCALE_FORMAT.search(line) and not _marked(lines, i, LOCALE_MARK):
            return "a date formatted outside the layer"
        return None

    found = _scan(check)
    assert not found, (
        "A date drawn on the page is an argument, i18n.date(ms, options), so a switch "
        f"redraws it in the new locale. A format that is not shown to the user says so "
        f"in a `// {LOCALE_MARK} <why>` comment on its line or the one above:\n" + "\n".join(found)
    )


def test_every_plain_text_says_why_it_leaves_the_layer():
    def check(lines, i, line):
        if PLAIN_TEXT.search(line) and not _marked(lines, i, PLAIN_MARK):
            return "plainText() without a reason"
        return None

    found = _scan(check)
    assert not found, (
        "plainText() gives up the key on purpose — for the clipboard, an issue body, an "
        f"Error. Say why in a `// {PLAIN_MARK} <why>` comment on its line or the one above:\n" + "\n".join(found)
    )
