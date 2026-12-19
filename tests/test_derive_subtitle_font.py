"""The subtitle face is PT Serif with the kerning WebKit cannot apply taken out.

Compared by content, not bytes: fontTools may pack GPOS differently from one
release to the next, which changes no glyph position.
"""

import pytest
from fontTools.ttLib import TTFont

from tools.burn_subtitles import DEFAULT_FONT_FILE, DEFAULT_FONT_NAME
from tools.derive_subtitle_font import ORIGINAL_FONT_FILE, derive, kerning_pairs, main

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
    main(["--source", ORIGINAL_FONT_FILE, "--output", str(out)])
    assert kerning_pairs(TTFont(out)) == kerning_pairs(derived)
