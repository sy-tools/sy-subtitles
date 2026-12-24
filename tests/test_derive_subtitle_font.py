"""The subtitle face is PT Serif with the kerning WebKit cannot apply taken out.

Compared by content, not bytes: fontTools may pack GPOS differently from one
release to the next, which changes no glyph position.
"""

import json
from pathlib import Path

import pytest
from fontTools.ttLib import TTFont

from tools.burn_subtitles import DEFAULT_FONT_FILE, DEFAULT_FONT_NAME
from tools.derive_subtitle_font import (
    ADVANCES_FILE,
    ORIGINAL_FONT_FILE,
    advance_table,
    advances_js,
    derive,
    kerning_pairs,
    main,
)

UNTOUCHED_TABLES = ("GSUB", "LTSH", "OS/2", "cvt ", "fpgm", "gasp", "glyf", "hdmx", "hhea", "hmtx", "loca")
SEAM_LEFT = {"space", "uni00A0", "hyphen", "endash", "emdash", "ellipsis"}
SEAM_RIGHT = {"space", "uni00A0", "emdash"}


@pytest.fixture(scope="module")
def original():
    return TTFont(ORIGINAL_FONT_FILE)


@pytest.fixture(scope="module")
def derived():
    return derive(TTFont(ORIGINAL_FONT_FILE))


@pytest.fixture(scope="module")
def shipped():
    return TTFont(DEFAULT_FONT_FILE)


def _names(font):
    return sorted((r.platformID, r.platEncID, r.langID, r.nameID, r.toUnicode()) for r in font["name"].names)


def test_the_shipped_face_is_what_the_tool_derives_from_the_vendored_original(derived, shipped):
    assert kerning_pairs(derived) == kerning_pairs(shipped)
    assert _names(derived) == _names(shipped)


def test_the_shipped_face_changes_nothing_but_kerning_names_and_the_signature(original, shipped):
    for tag in UNTOUCHED_TABLES:
        assert shipped.reader[tag] == original.reader[tag], tag
    assert shipped.getGlyphOrder() == original.getGlyphOrder()
    assert [s.cmap for s in shipped["cmap"].tables] == [s.cmap for s in original["cmap"].tables]
    assert "DSIG" in original
    assert "DSIG" not in shipped


def test_only_pairs_across_a_seam_are_removed(original, derived):
    removed = kerning_pairs(original) - kerning_pairs(derived)
    assert removed
    assert kerning_pairs(derived) <= kerning_pairs(original)
    assert all(left in SEAM_LEFT or right in SEAM_RIGHT for _, left, right, _ in removed)


def test_a_glyph_sharing_a_kerning_class_with_a_dash_keeps_its_pairs(original, derived):
    # The non-breaking hyphen is in one GPOS class with the hyphen and both
    # dashes, and WebKit never breaks after it.
    def kerns_of(font, glyph):
        return {
            (right, value) for _, left, right, value in kerning_pairs(font) if left == glyph and right not in SEAM_RIGHT
        }

    assert kerns_of(original, "uni2011")
    assert kerns_of(derived, "uni2011") == kerns_of(original, "uni2011")
    assert not kerns_of(derived, "hyphen")


def test_the_family_takes_the_name_the_stylesheet_already_uses(derived):
    assert derived["name"].getDebugName(1) == DEFAULT_FONT_NAME
    assert derived["name"].getDebugName(6) == "SYSubtitleSerif-Regular"


def test_the_cli_writes_the_derived_face(tmp_path, derived):
    out = tmp_path / "face.ttf"
    main(["--source", ORIGINAL_FONT_FILE, "--output", str(out), "--advances", str(tmp_path / "advances.js")])
    assert kerning_pairs(TTFont(out)) == kerning_pairs(derived)


# --- The advance table (site/js/subtitle_advances.js) ---
# Where a subtitle's lines break is chosen from these numbers on the page and
# in the burn alike (site/js/balance_lines.js), so they must be the face's own.


def test_the_shipped_advance_table_is_what_the_tool_writes_from_the_shipped_face(shipped):
    assert Path(ADVANCES_FILE).read_text(encoding="utf-8") == advances_js(advance_table(shipped))


def test_the_advance_table_is_the_faces_own_widths(shipped):
    table = advance_table(shipped)
    cmap, hmtx = shipped.getBestCmap(), shipped["hmtx"]
    assert table["unitsPerEm"] == shipped["head"].unitsPerEm
    assert table["space"] == hmtx[cmap[ord(" ")]][0]
    for ch in "аїґЯ,.–—«»’A1":
        assert table["glyphs"][ch] == hmtx[cmap[ord(ch)]][0], ch


def test_the_advance_table_holds_no_space():
    """A line is split into words on its spaces, so none is ever looked up;
    one in the table would only say the face has a width for it."""
    glyphs = advance_table(TTFont(DEFAULT_FONT_FILE))["glyphs"]
    assert not [ch for ch in glyphs if ch.isspace() or ord(ch) < 33]
    assert len(glyphs) > 600


def test_the_table_is_written_as_the_repo_writes_text():
    """A character a reader can see as itself, so the file can be read and
    searched; one nobody can see as an escape, which a text-hygiene pass would
    otherwise fold or delete (tests/test_spa_no_escaped_visible_text.py and
    tests/test_text_hygiene.py hold the whole app to the same two rules)."""
    soft_hyphen, acute = "\u00ad", "\u0301"
    text = advances_js({"unitsPerEm": 1000, "space": 243, "glyphs": {"я": 500, soft_hyphen: 0, acute: 0, '"': 380}})
    assert '"я":500' in text
    assert '"\\u00ad":0' in text and soft_hyphen not in text
    assert '"\\u0301":0' in text and acute not in text
    assert '"\\"":380' in text


def test_the_written_table_reads_back_as_the_table(shipped):
    table = advance_table(shipped)
    literal = advances_js(table).split("var SUBTITLE_ADVANCES = ", 1)[1].split(";\n", 1)[0]
    assert json.loads(literal) == table


def test_the_cli_writes_the_advance_table_of_the_face_it_derived(tmp_path, derived):
    table = tmp_path / "advances.js"
    main(["--source", ORIGINAL_FONT_FILE, "--output", str(tmp_path / "face.ttf"), "--advances", str(table)])
    assert table.read_text(encoding="utf-8") == advances_js(advance_table(derived))
