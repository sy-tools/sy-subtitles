"""A character you can see is written as itself in the app's JavaScript, never as `\\uXXXX`.

An escaped string cannot be found by a search for the words on screen, cannot be read in a diff,
and slips past `tools.text_normalize`, which sees `\\u0420` and not the letter.
The page is served and read as UTF-8 (`<meta charset="utf-8">`; the Node suite
reads with `encoding="utf-8"`), so nothing needs the escapes.

What stays an escape is what a reader could not see if it were written
literally: control and format characters, spaces of every width, combining
marks and variation selectors. test_text_hygiene.py demands exactly that for
the invisible ones, so the two guards agree. A regex range (`[\\u0900-\\u097f]`)
names a span of code points, not text, and stays as it is.
"""

import re
import unicodedata

from tests.spa_sources import spa_sources

_ESCAPE = re.compile(r"\\u\{([0-9A-Fa-f]+)\}|\\u([0-9A-Fa-f]{4})")
_RANGE = re.compile(r"\\u[0-9A-Fa-f]{4}-\\u[0-9A-Fa-f]{4}")
# Only inside a regex character class is `\\uXXXX-\\uXXXX` a range; in a string
# literal it is a hyphenated word.
_CHAR_CLASS = re.compile(r"\[[^\]'\"\n]*\]")

# Categories a reader cannot see on their own: controls, format characters,
# separators, and marks that only modify the character before them.
_INVISIBLE = ("Cc", "Cf", "Zs", "Zl", "Zp", "Mn", "Me")


def escaped_visible_chars(text: str) -> list[str]:
    found = []
    without_ranges = _CHAR_CLASS.sub(lambda cls: _RANGE.sub("", cls.group(0)), text)
    for m in _ESCAPE.finditer(without_ranges):
        cp = int(m.group(1) or m.group(2), 16)
        # A lone surrogate is half of an escaped astral character (an emoji).
        if 0xD800 <= cp <= 0xDFFF or unicodedata.category(chr(cp)) not in _INVISIBLE:
            found.append(m.group(0))
    return found


def test_detects_escaped_letters_and_typography():
    assert escaped_visible_chars(r"'\u041C\u0430\u0440\u043A\u0435\u0440'") == [
        r"\u041C",
        r"\u0430",
        r"\u0440",
        r"\u043A",
        r"\u0435",
        r"\u0440",
    ]
    assert escaped_visible_chars(r"' \u2014 ' + '\u{1F4CC}' + '\uD83D\uDCCC'") == [
        r"\u2014",
        r"\u{1F4CC}",
        r"\uD83D",
        r"\uDCCC",
    ]


def test_a_hyphenated_word_is_not_a_regex_range():
    assert escaped_visible_chars(r"'Віде\u043e-\u0456нструкції'") == [r"\u043e", r"\u0456"]


def test_allows_invisible_characters_and_regex_ranges():
    assert escaped_visible_chars(r"/[\u00a0\u200b\ufeff\u2028]/ '\u25B6\uFE0E' /[\u0900-\u097f]/") == [r"\u25B6"]


def test_app_writes_visible_characters_literally():
    offenders = {name: hits for name, text in spa_sources() if (hits := escaped_visible_chars(text))}
    assert not offenders, "write these characters literally, not as \\u escapes:\n" + "\n".join(
        f"{name}: {len(hits)} escapes, e.g. {' '.join(sorted(set(hits))[:8])}" for name, hits in offenders.items()
    )
