"""Derive the subtitle face (site/fonts/) from the vendored PT Serif (fonts-src/).

WebKit shapes a line in pieces and drops every kerning pair that reaches across
a seam between them, where Chromium, Firefox, Pillow and libass apply it — so
Safari set subtitle lines wider than the burn and wrapped cues apart. The seams:
every space is set at the font's own space width, shaping is split where a line
may break (after a hyphen, a dash or an ellipsis, before an em dash), and the
fullscreen band boxes each word on its own, which WebKit does not kern across.
No CSS setting moves any of it, so the pairs are taken out of the font, the one
file screen and burn share: then every engine sets the same widths.

The OFL reserves "PT Serif" for ParaType's own cut, so the result is renamed.

The face's advances are written beside it (site/js/subtitle_advances.js): the
page and the burn choose where a subtitle's lines break from those numbers
(site/js/balance_lines.js), so a face replaced without them would have its
lines set by the old one's widths.
"""

import argparse
import copy
import json
import unicodedata
from pathlib import Path

from fontTools.ttLib import TTFont

from .burn_subtitles import DEFAULT_FONT_FILE, DEFAULT_FONT_NAME

ORIGINAL_FONT_FILE = str(Path(__file__).resolve().parents[1] / "fonts-src" / "PT_Serif-Web-Regular.ttf")
ADVANCES_FILE = str(Path(__file__).resolve().parents[1] / "site" / "js" / "subtitle_advances.js")
POSTSCRIPT_NAME = "SYSubtitleSerif-Regular"

# A pair whose first glyph is one of these, or whose second is one of those,
# spans a seam. U+2011 is absent on purpose: no line breaks after it.
BEFORE_A_SEAM = " \u00a0-\u2013\u2014\u2026"
AFTER_A_SEAM = " \u00a0\u2014"


def derive(font):
    """Cut the pairs across a seam and rename the family, in place; returns `font`."""
    glyph = font.getBestCmap()
    lefts = {glyph[ord(c)] for c in BEFORE_A_SEAM}
    rights = {glyph[ord(c)] for c in AFTER_A_SEAM}
    if "kern" in font:
        table = font["kern"].kernTables[0].kernTable
        for left, right in [pair for pair in table if pair[0] in lefts or pair[1] in rights]:
            del table[left, right]
    for lookup in font["GPOS"].table.LookupList.Lookup:
        for sub in lookup.SubTable if lookup.LookupType == 2 else ():
            if sub.Format == 1:
                _cut_glyph_pairs(sub, lefts, rights)
            else:
                _cut_class_pairs(sub, lefts, rights)
    if "DSIG" in font:
        # It signs the original bytes.
        del font["DSIG"]
    _rename(font)
    return font


def _cut_glyph_pairs(sub, lefts, rights):
    kept = []
    for left, pair_set in zip(sub.Coverage.glyphs, sub.PairSet, strict=True):
        if left in lefts:
            continue
        pair_set.PairValueRecord = [r for r in pair_set.PairValueRecord if r.SecondGlyph not in rights]
        pair_set.PairValueCount = len(pair_set.PairValueRecord)
        if pair_set.PairValueRecord:
            kept.append((left, pair_set))
    sub.Coverage.glyphs = [left for left, _ in kept]
    sub.PairSet = [pair_set for _, pair_set in kept]
    sub.PairSetCount = len(sub.PairSet)


def _cut_class_pairs(sub, lefts, rights):
    # A class that also holds a glyph off the seam is split first, so that
    # glyph keeps every pair it had.
    first, second = sub.ClassDef1.classDefs, sub.ClassDef2.classDefs
    covered = sub.Coverage.glyphs
    for c in sorted({first.get(g, 0) for g in lefts if g in covered}):
        members = {g for g in covered if first.get(g, 0) == c}
        if members <= lefts:
            row = sub.Class1Record[c]
        else:
            row = copy.deepcopy(sub.Class1Record[c])
            sub.Class1Record.append(row)
            for g in members & lefts:
                first[g] = sub.Class1Count
            sub.Class1Count += 1
        for record in row.Class2Record:
            _zero(record)
    for c in sorted({second.get(g, 0) for g in rights}):
        members = {g for g, k in second.items() if k == c}
        if members <= rights:
            column = c
        else:
            column = sub.Class2Count
            for row in sub.Class1Record:
                row.Class2Record.append(copy.deepcopy(row.Class2Record[c]))
            for g in members & rights:
                second[g] = column
            sub.Class2Count += 1
        for row in sub.Class1Record:
            _zero(row.Class2Record[column])


def _zero(record):
    for value in (record.Value1, record.Value2):
        for field in vars(value) if value is not None else ():
            setattr(value, field, 0)


def _rename(font):
    for record in font["name"].names:
        text = record.toUnicode()
        if record.nameID in (1, 4, 16, 18, 21):
            text = text.replace("PT Serif", DEFAULT_FONT_NAME)
        elif record.nameID == 3:
            text = f"SY Subtitles: {DEFAULT_FONT_NAME}: 2026"
        elif record.nameID == 6:
            text = POSTSCRIPT_NAME
        elif record.nameID == 5:
            text += "; SY Subtitles: no kerning across a line-break opportunity"
        else:
            continue
        record.string = text


def kerning_pairs(font):
    """Every adjustment a pair of glyphs gets, as (source, left, right, values).

    A class-kerned pair is listed glyph by glyph, so two fonts that kern the
    same glyphs the same way compare equal however their classes are cut.
    """
    pairs = set()
    if "kern" in font:
        table = font["kern"].kernTables[0].kernTable
        pairs |= {("kern", left, right, (v,)) for (left, right), v in table.items() if v}
    order = font.getGlyphOrder()
    for i, lookup in enumerate(font["GPOS"].table.LookupList.Lookup):
        for j, sub in enumerate(lookup.SubTable if lookup.LookupType == 2 else ()):
            source = f"GPOS {i}.{j}"
            if sub.Format == 1:
                for left, pair_set in zip(sub.Coverage.glyphs, sub.PairSet, strict=True):
                    for record in pair_set.PairValueRecord:
                        if values := _values(record):
                            pairs.add((source, left, record.SecondGlyph, values))
                continue
            first, second = sub.ClassDef1.classDefs, sub.ClassDef2.classDefs
            members = {}
            for g in order:
                members.setdefault(second.get(g, 0), []).append(g)
            for left in sub.Coverage.glyphs:
                for column, record in enumerate(sub.Class1Record[first.get(left, 0)].Class2Record):
                    if values := _values(record):
                        pairs |= {(source, left, right, values) for right in members.get(column, ())}
    return pairs


def _values(record):
    return tuple(
        (n, field, getattr(value, field))
        for n, value in enumerate((record.Value1, record.Value2))
        if value is not None
        for field in sorted(vars(value))
        if getattr(value, field)
    )


def advance_table(font):
    """Each character's advance in `font`, in font units, and the space's.

    No space is listed: a line is split into words on its spaces, so none is
    ever looked up.
    """
    cmap, hmtx = font.getBestCmap(), font["hmtx"]
    return {
        "unitsPerEm": font["head"].unitsPerEm,
        "space": hmtx[cmap[ord(" ")]][0],
        "glyphs": {
            chr(code): hmtx[name][0] for code, name in sorted(cmap.items()) if code > 32 and not chr(code).isspace()
        },
    }


# What a reader cannot see on its own: controls, format characters, separators
# and the marks that only modify the character before them. The app's sources
# write these as escapes and everything else as itself
# (tests/test_spa_no_escaped_visible_text.py).
_UNSEEN = ("Cc", "Cf", "Zs", "Zl", "Zp", "Mn", "Me")


def _as_the_app_writes_text(literal):
    return "".join(f"\\u{ord(ch):04x}" if unicodedata.category(ch) in _UNSEEN else ch for ch in literal)


def advances_js(table):
    """The text of site/js/subtitle_advances.js for `table`.

    The face maps characters that draw nothing (a soft hyphen, combining
    marks). Those are written as escapes: raw, they are what a text-hygiene
    pass folds or deletes, and the table would lose them unnoticed.
    """
    literal = _as_the_app_writes_text(json.dumps(table, separators=(",", ":"), ensure_ascii=False))
    return (
        "// Each character's advance in the subtitle face (fonts/), in font units.\n"
        "// js/balance_lines.js chooses where a subtitle's lines break from these\n"
        "// numbers, on the page and in the burn alike, so neither measures text and\n"
        "// both choose the same break.\n"
        "// Written by tools/derive_subtitle_font.py; never edited by hand.\n"
        f"var SUBTITLE_ADVANCES = {literal};\n"
        "\n"
        "if (typeof module !== 'undefined' && module.exports) module.exports = SUBTITLE_ADVANCES;\n"
    )


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Derive the subtitle face from PT Serif: no kerning pair across a seam WebKit "
        "lays out apart, family renamed. Writes the face's advance table with it. Run it after "
        "replacing the vendored original."
    )
    parser.add_argument("--source", default=ORIGINAL_FONT_FILE, help="the untouched PT Serif TTF")
    parser.add_argument("--output", default=DEFAULT_FONT_FILE, help="where the subtitle face is written")
    parser.add_argument("--advances", default=ADVANCES_FILE, help="where the face's advance table is written")
    args = parser.parse_args(argv)
    # The timestamp is kept so that the same source derives the same file.
    font = derive(TTFont(args.source, recalcTimestamp=False))
    font.save(args.output)
    Path(args.advances).write_text(advances_js(advance_table(font)), encoding="utf-8")


if __name__ == "__main__":
    main()
