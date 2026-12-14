"""Unit and property tests for tools/text_normalize.py.

Invisible characters are written as escapes on purpose: this repository bans
literal NBSP in source (tests/test_text_hygiene.py), and a literal here would
be silently repaired by the very tool under test.
"""

import os
import subprocess
import sys
from pathlib import Path

from hypothesis import given
from hypothesis import strategies as st

from tools.text_normalize import (
    ODD_SPACES,
    ZERO_WIDTH,
    ZW_JOINERS,
    check_text,
    fix_text,
    is_scanned_path,
    is_uk_content_path,
    normalize_uk_typography,
    sanitize_edited_text,
    sanitize_field_text,
    sanitize_file_text,
    sanitize_invisible,
    sanitize_live_text,
    sanitize_pasted_text,
)


class TestSanitizeInvisible:
    def test_nbsp_becomes_plain_space(self):
        assert sanitize_invisible("a\u00a0b") == "a b"

    def test_every_odd_space_becomes_plain_space(self):
        for ch in "\u00a0\u202f\u2002\u2003\u2007\u2009\u3000":
            assert sanitize_invisible(f"a{ch}b") == "a b", f"U+{ord(ch):04X} not normalized"

    def test_zero_width_characters_are_deleted(self):
        for ch in "\u200b\u200c\u200d\u00ad\ufeff":
            assert sanitize_invisible(f"a{ch}b") == "ab", f"U+{ord(ch):04X} not deleted"

    def test_joiners_between_devanagari_are_kept(self):
        """ZWJ/ZWNJ are orthographic in Devanagari (conjunct control) -- the
        repo carries Hindi content, and deleting them changes rendered glyphs."""
        shri = "\u0936\u094d\u200d\u0930\u0940"
        assert sanitize_invisible(shri) == shri
        knj = "\u0915\u200c\u0937"
        assert sanitize_invisible(knj) == knj

    def test_joiner_with_one_devanagari_neighbour_is_kept(self):
        assert sanitize_invisible("\u0915\u200d b") == "\u0915\u200d b"
        assert sanitize_invisible("a\u200d\u0915") == "a\u200d\u0915"

    def test_joiners_outside_devanagari_are_deleted(self):
        assert sanitize_invisible("a\u200cb") == "ab"
        assert sanitize_invisible("сло\u200dво") == "слово"

    def test_newlines_and_runs_are_preserved(self):
        """The file-safe variant must not touch line structure."""
        assert sanitize_invisible("a\n\nb  c\td") == "a\n\nb  c\td"

    def test_clean_text_is_unchanged(self):
        assert sanitize_invisible("Сьогодні ми тут") == "Сьогодні ми тут"


class TestSanitizeFieldText:
    def test_line_breaks_become_a_single_space(self):
        assert sanitize_field_text("a\nb") == "a b"
        assert sanitize_field_text("a\r\nb") == "a b"
        assert sanitize_field_text("a\u2028b") == "a b"
        assert sanitize_field_text("a\u2029b") == "a b"

    def test_tabs_become_a_space(self):
        assert sanitize_field_text("a\tb") == "a b"

    def test_space_runs_collapse_and_ends_are_trimmed(self):
        assert sanitize_field_text("  a   b  ") == "a b"

    def test_nbsp_run_collapses_with_neighbouring_spaces(self):
        """The classic contenteditable double-space artefact."""
        assert sanitize_field_text("a \u00a0 b") == "a b"


class TestSanitizeFileText:
    def test_leading_bom_is_preserved(self):
        assert sanitize_file_text("\ufeffhello") == "\ufeffhello"

    def test_bom_inside_the_file_is_deleted(self):
        assert sanitize_file_text("hello\ufeffworld") == "helloworld"

    def test_crlf_becomes_lf(self):
        assert sanitize_file_text("a\r\nb\rc") == "a\nb\nc"

    def test_srt_structure_survives(self):
        srt = "1\n00:00:01,000 --> 00:00:02,000\nПривіт світ\n\n"
        assert sanitize_file_text(srt) == "1\n00:00:01,000 --> 00:00:02,000\nПривіт світ\n\n"


# Text drawn from the characters this module actually reasons about, so the
# generator spends its budget on the interesting cases rather than on random
# astral-plane codepoints.
_HYGIENE_ALPHABET = st.sampled_from(
    # Every character class the rules rewrite must appear here, or the
    # check/fix agreement property silently stops guarding it.
    list("abcя0 .,!?\"'«»-–—…([\n\r\t")
    + list("‘ʼ“”„‒−―")
    + list("\u0915")  # Devanagari, for the conditional ZWJ/ZWNJ rule
    + list("\u00a0\u202f\u2002\u2003\u2007\u2009\u3000")
    + list("\u200b\u200c\u200d\u00ad\ufeff\u2028\u2029")
)
_HYGIENE_TEXT = st.text(alphabet=_HYGIENE_ALPHABET, max_size=60)


class TestInvariants:
    @given(_HYGIENE_TEXT)
    def test_sanitize_invisible_is_idempotent(self, text):
        once = sanitize_invisible(text)
        assert sanitize_invisible(once) == once

    @given(_HYGIENE_TEXT)
    def test_sanitize_field_text_is_idempotent(self, text):
        once = sanitize_field_text(text)
        assert sanitize_field_text(once) == once

    @given(_HYGIENE_TEXT)
    def test_sanitize_file_text_is_idempotent(self, text):
        once = sanitize_file_text(text)
        assert sanitize_file_text(once) == once

    @given(_HYGIENE_TEXT)
    def test_sanitize_invisible_only_touches_listed_characters(self, text):
        """Any character outside the tables must survive untouched. ZWJ/ZWNJ
        are conditional (kept next to Devanagari), so they are excluded from
        the exact comparison and pinned by their own tests instead."""
        kept = [c for c in text if c not in ODD_SPACES and c not in ZERO_WIDTH and c not in ZW_JOINERS]
        got = [c for c in sanitize_invisible(text) if c != " " and c not in ZW_JOINERS]
        assert got == [c for c in kept if c != " "]

    @given(_HYGIENE_TEXT)
    def test_field_text_output_is_single_line(self, text):
        result = sanitize_field_text(text)
        assert "\n" not in result and "\r" not in result and "\t" not in result
        assert "  " not in result
        assert result == result.strip()


class TestUkTypography:
    def test_straight_apostrophe_becomes_right_single_quote(self):
        assert normalize_uk_typography("м'ясо") == "м’ясо"

    def test_other_apostrophe_variants_are_unified(self):
        assert normalize_uk_typography("м‘ясо") == "м’ясо"
        assert normalize_uk_typography("мʼясо") == "м’ясо"

    def test_em_dash_becomes_en_dash(self):
        assert normalize_uk_typography("слово — слово") == "слово – слово"

    def test_other_dash_variants_become_en_dash(self):
        for ch in "‒−―":
            assert normalize_uk_typography(f"a {ch} b") == "a – b", f"U+{ord(ch):04X}"

    def test_spaced_hyphen_becomes_en_dash(self):
        """A hyphen standing in for a dash — the corpus had 68 of these."""
        assert normalize_uk_typography("Тамаса - це те саме") == "Тамаса – це те саме"

    def test_line_start_and_line_end_hyphens_become_en_dash(self):
        assert normalize_uk_typography("- як індійці, іноді -\n- це...") == ("– як індійці, іноді –\n– це...")

    def test_hyphen_inside_a_word_is_kept(self):
        assert normalize_uk_typography("будь-хто де-факто") == "будь-хто де-факто"

    def test_hyphen_before_a_digit_is_kept(self):
        """A negative number is not a dash."""
        assert normalize_uk_typography("мінус -5 градусів") == "мінус -5 градусів"

    def test_quote_right_after_an_em_dash_opens(self):
        """Dashes must normalize before quote resolution: an unconverted em
        dash is not in the opens-after set and would flip the quote."""
        assert normalize_uk_typography('—"Слово"') == "–«Слово»"

    def test_ellipsis_character_becomes_three_dots(self):
        assert normalize_uk_typography("та…") == "та..."

    def test_space_before_ellipsis_is_removed_after_a_word(self):
        assert normalize_uk_typography("слово ...") == "слово..."
        assert normalize_uk_typography("слово …") == "слово..."

    def test_space_before_an_opening_ellipsis_is_kept(self):
        """An ellipsis glued to the NEXT word opens a fragment (`…Keshavaya…`
        in a transcript); gluing it to the previous word too would fuse two
        words: `намаха...Кешавая`."""
        assert normalize_uk_typography("намаха ...Кешавая...") == "намаха ...Кешавая..."
        assert check_text("намаха ...Кешавая...", uk=True) == []
        assert "space before an ellipsis" in check_text("слово ... далі", uk=True)

    def test_space_before_ellipsis_is_kept_after_a_dash(self):
        """Unrestricted stripping would produce the ugly en-dash-glued form."""
        assert normalize_uk_typography("– ...") == "– ..."

    def test_directional_double_quotes_map_by_their_own_direction(self):
        assert normalize_uk_typography("“Привіт”") == "«Привіт»"
        assert normalize_uk_typography("„Привіт”") == "«Привіт»"

    def test_straight_quote_opens_after_a_space(self):
        assert normalize_uk_typography('Він сказав: "Привіт"') == "Він сказав: «Привіт»"

    def test_straight_quote_opens_at_the_start_of_text(self):
        assert normalize_uk_typography('"Привіт", — сказав він') == "«Привіт», – сказав він"

    def test_nested_quotes_resolve_without_state(self):
        assert normalize_uk_typography('"Він сказав: "Привіт""') == "«Він сказав: «Привіт»»"

    def test_consecutive_openers_stay_openers(self):
        """After an opening guillemet the rule must open again, so nesting works."""
        assert normalize_uk_typography('""Привіт') == "««Привіт"

    def test_srt_timecode_line_is_untouched(self):
        line = "00:00:01,000 --> 00:00:02,000"
        assert normalize_uk_typography(line) == line

    def test_newlines_are_preserved(self):
        """Typography runs over whole files during cleanup; it must not join lines."""
        assert normalize_uk_typography("слово\n...") == "слово\n..."


class TestSanitizeEditedText:
    def test_uk_gets_both_treatments(self):
        assert sanitize_edited_text("м'ясо\u00a0смачне", "uk") == "м’ясо смачне"

    def test_non_uk_gets_invisible_cleanup_only(self):
        assert sanitize_edited_text('say "hi"\u00a0now', "en") == 'say "hi" now'

    def test_line_break_is_flattened_in_both_languages(self):
        assert sanitize_edited_text("a\nb", "uk") == "a b"
        assert sanitize_edited_text("a\nb", "en") == "a b"


class TestSanitizePastedText:
    """The paste-time variant: invisible cleanup + flattened breaks ONLY.

    No trim, no space-run collapse, no typography: a pasted FRAGMENT has no
    caret context (a leading space may be intended; a leading straight quote
    may need to close, not open). The store-level sanitize on the following
    input event and the focusout reconciliation finish the job.
    """

    def test_invisible_characters_are_cleaned(self):
        assert sanitize_pasted_text("a\u00a0b\u200bc") == "a bc"

    def test_line_breaks_flatten_to_a_single_space(self):
        assert sanitize_pasted_text("a\r\nb\n\nc") == "a b c"

    def test_leading_and_trailing_spaces_survive(self):
        assert sanitize_pasted_text(" і далі ") == " і далі "

    def test_no_typography_is_applied(self):
        assert sanitize_pasted_text('"х" — так') == '"х" — так'

    def test_space_runs_survive(self):
        assert sanitize_pasted_text("a  b") == "a  b"


class TestSanitizeLiveText:
    """The typing-time variant: typography only, and only for Ukrainian.

    Whitespace is deliberately untouched. The review grid's cells are not
    `white-space: pre-wrap`, so folding a just-typed trailing space would make
    it vanish on screen and the field would look unresponsive. Whitespace stays
    on the store-read and focusout paths.
    """

    def test_quote_converts_while_still_unclosed(self):
        assert sanitize_live_text('слово "х', "uk") == "слово «х"

    def test_em_dash_converts_immediately(self):
        assert sanitize_live_text("текст —", "uk") == "текст –"

    def test_apostrophe_and_ellipsis_convert(self):
        assert sanitize_live_text("м'ясо…", "uk") == "м’ясо..."

    def test_word_hyphen_is_never_touched_mid_typing(self):
        """`будь-` must stay a hyphen: the user has not typed `хто` yet, and
        the file-level rule's end-of-text boundary is only the caret here."""
        assert sanitize_live_text("будь-", "uk") == "будь-"

    def test_trailing_hyphen_waits_for_a_real_right_boundary(self):
        assert sanitize_live_text("слово -", "uk") == "слово -"
        assert sanitize_live_text("слово - ", "uk") == "слово – "

    def test_hyphen_at_the_start_converts_once_a_space_follows(self):
        assert sanitize_live_text("- слово", "uk") == "– слово"

    def test_whitespace_is_left_exactly_as_typed(self):
        assert sanitize_live_text("  два  пробіли  ", "uk") == "  два  пробіли  "

    def test_nbsp_is_not_folded_while_typing(self):
        """Folding it would collapse the just-typed space in a non-pre-wrap
        cell; the store sanitize and focusout still fold it."""
        assert sanitize_live_text("слово\u00a0", "uk") == "слово\u00a0"

    def test_non_ukrainian_is_a_no_op(self):
        assert sanitize_live_text('say "hi" — now', "en") == 'say "hi" — now'


class TestTypographyInvariants:
    @given(_HYGIENE_TEXT)
    def test_normalize_uk_typography_is_idempotent(self, text):
        once = normalize_uk_typography(text)
        assert normalize_uk_typography(once) == once

    @given(_HYGIENE_TEXT)
    def test_sanitize_edited_text_is_idempotent(self, text):
        once = sanitize_edited_text(text, "uk")
        assert sanitize_edited_text(once, "uk") == once

    @given(_HYGIENE_TEXT)
    def test_no_banned_character_survives_uk_normalization(self, text):
        result = normalize_uk_typography(text)
        for ch in "\"'‘ʼ“”„—‒−―…":
            assert ch not in result, f"U+{ord(ch):04X} survived normalization"

    @given(_HYGIENE_TEXT)
    def test_line_count_is_preserved(self, text):
        """Typography runs over whole files; it must never add or remove lines."""
        assert normalize_uk_typography(text).count("\n") == text.count("\n")


class TestPathClassification:
    def test_uk_content_paths(self):
        assert is_uk_content_path("talks/2000-07-23_Guru-Puja/transcript_uk.txt")
        assert is_uk_content_path("talks/2000-07-23_Guru-Puja/Talk/final/uk.srt")
        assert is_uk_content_path("talks/1992-07-19_Guru-Puja/Talk/work/uk_corrected.srt")
        assert is_uk_content_path("talks/1992-07-19_Guru-Puja/Talk/final/Talk_uk.srt")

    def test_non_uk_paths(self):
        assert not is_uk_content_path("talks/2000-07-23_Guru-Puja/transcript_en.txt")
        assert not is_uk_content_path("talks/2000-07-23_Guru-Puja/Talk/source/en.srt")
        assert not is_uk_content_path("talks/2000-07-23_Guru-Puja/meta.yaml")
        assert not is_uk_content_path("tools/text_normalize.py")

    def test_fixtures_are_not_scanned(self):
        """Fixtures hold deliberately dirty input; scanning them is nonsense."""
        assert not is_scanned_path("tests/fixtures/amruta_parsed.json")
        assert not is_scanned_path("tests/fixtures/pipeline_snapshots/x/work/uk_blocks.json")

    def test_vendored_third_party_code_is_not_scanned(self):
        assert not is_scanned_path("site/js/vendor/js-yaml.min.js")
        assert not is_scanned_path("site/js/vendor/typo.js")

    def test_ordinary_source_is_scanned(self):
        assert is_scanned_path("tools/text_normalize.py")
        assert is_scanned_path("talks/2000-07-23_Guru-Puja/transcript_uk.txt")

    def test_absolute_path_still_respects_the_fixture_exemption(self, tmp_path, monkeypatch):
        """`--fix $(pwd)/tests/fixtures/x` must not rewrite a fixture."""
        from tools.text_normalize import _iter_paths

        monkeypatch.chdir(tmp_path)
        fixture = tmp_path / "tests" / "fixtures" / "dirty.json"
        fixture.parent.mkdir(parents=True)
        fixture.write_text("a\u00a0b", encoding="utf-8")
        assert _iter_paths([str(fixture)]) == []


class TestCheckAndFix:
    def test_check_reports_nbsp(self):
        issues = check_text("a\u00a0b", uk=False)
        assert len(issues) == 1
        assert "U+00A0" in issues[0]

    def test_check_reports_crlf(self):
        assert any("CRLF" in i for i in check_text("a\r\nb", uk=False))

    def test_check_reports_uk_typography_only_when_uk(self):
        assert check_text("м'ясо", uk=False) == []
        assert check_text("м'ясо", uk=True) != []

    def test_check_passes_on_clean_text(self):
        assert check_text("Привіт – світ", uk=True) == []

    def test_check_reports_hyphen_standing_in_for_a_dash(self):
        issues = check_text("слово - слово\n", uk=True)
        assert any("hyphen" in i for i in issues)

    def test_check_ignores_hyphen_in_non_uk_text(self):
        assert check_text("word - word\n", uk=False) == []

    def test_fix_leaves_english_quotes_alone(self):
        text = 'He said "hello" — loudly.\n'
        assert fix_text(text, uk=False) == text

    def test_fix_repairs_a_uk_file(self):
        assert fix_text("м'ясо — смачне\n", uk=True) == "м’ясо – смачне\n"

    def test_fix_is_idempotent_on_a_uk_file(self):
        once = fix_text("м'ясо — смачне\n", uk=True)
        assert fix_text(once, uk=True) == once

    def test_check_ignores_joiners_inside_devanagari(self):
        assert check_text("\u0936\u094d\u200d\u0930\u0940\n", uk=False) == []

    def test_check_reports_joiners_outside_devanagari(self):
        assert any("U+200D" in i for i in check_text("сло\u200dво\n", uk=False))

    def test_fix_opens_a_quote_after_a_leading_bom(self):
        """The BOM must not act as the quote's left neighbour: the whole-file
        path strips it before typography and re-attaches it after."""
        assert fix_text('\ufeff"Привіт", – сказав\n', uk=True) == "\ufeff«Привіт», – сказав\n"


class TestQuoteAfterALineSeparator:
    """U+2028 and U+2029 are line breaks the field sanitizer folds to a space,
    so a quote right after one OPENS. The typing-time pass leaves whitespace
    alone and saw them as ordinary characters, so it closed the quote instead —
    typing produced «...» and saving produced the opposite.
    """

    def test_a_quote_after_a_line_separator_opens(self):
        assert sanitize_live_text('\u2028"Привіт', "uk") == "\u2028«Привіт"

    def test_a_quote_after_a_paragraph_separator_opens(self):
        assert sanitize_live_text('\u2029"Привіт', "uk") == "\u2029«Привіт"

    def test_live_and_stored_agree_on_it(self):
        for sep in ("\u2028", "\u2029"):
            text = sep + '"'
            assert sanitize_edited_text(sanitize_live_text(text, "uk"), "uk") == sanitize_edited_text(text, "uk")


class TestLiveMatchesStored:
    """Live normalization must be invisible to the store: whatever the field
    shows after a keystroke, blurring it must produce the same bytes as if no
    live pass had run. Otherwise typing and saving would disagree."""

    @given(_HYGIENE_TEXT)
    def test_live_does_not_change_the_stored_result(self, text):
        direct = sanitize_edited_text(text, "uk")
        via_live = sanitize_edited_text(sanitize_live_text(text, "uk"), "uk")
        assert via_live == direct

    @given(_HYGIENE_TEXT)
    def test_live_is_idempotent(self, text):
        once = sanitize_live_text(text, "uk")
        assert sanitize_live_text(once, "uk") == once


class TestCheckFixAgreement:
    """check_text and fix_text must agree, or the corpus can never go green."""

    @given(_HYGIENE_TEXT, st.booleans())
    def test_clean_iff_unchanged(self, text, uk):
        assert (check_text(text, uk=uk) == []) == (fix_text(text, uk=uk) == text)

    def test_lone_hyphen_after_leading_bom_is_fixed_and_flagged(self):
        text = "\ufeff-"
        assert fix_text(text, uk=True) == "\ufeff–"
        assert check_text(text, uk=True) != []


class TestCli:
    def test_check_exits_1_and_names_the_file(self, tmp_path):
        target = tmp_path / "transcript_uk.txt"
        target.write_text("м'ясо тут\n", encoding="utf-8")
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--check", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 1
        assert "transcript_uk.txt" in result.stdout

    def test_fix_rewrites_the_file_and_exits_0(self, tmp_path):
        target = tmp_path / "transcript_uk.txt"
        target.write_text("м'ясо тут\n", encoding="utf-8")
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--fix", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0
        assert target.read_text(encoding="utf-8") == "м’ясо тут\n"

    def test_check_passes_on_clean_file(self, tmp_path):
        target = tmp_path / "transcript_uk.txt"
        target.write_text("Привіт – світ\n", encoding="utf-8")
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--check", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0

    def test_check_flags_a_utf16_text_file(self, tmp_path):
        """UTF-16 is the most common Windows mis-encoding; the NUL sniff must
        not silently classify it as binary."""
        target = tmp_path / "transcript_uk.txt"
        target.write_bytes("Привіт світ\n".encode("utf-16"))
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--check", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 1
        assert "UTF-16" in result.stdout

    def test_failing_check_prints_the_fix_remedy(self, tmp_path):
        target = tmp_path / "transcript_uk.txt"
        target.write_text("м'ясо тут\n", encoding="utf-8")
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--check", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 1
        assert "--fix" in result.stdout

    def test_fix_over_a_relative_list_spares_fixtures(self, tmp_path):
        """pre-commit passes explicit relative paths; the fixture exemption
        must hold for them exactly as for a whole-tree run."""
        (tmp_path / "tests" / "fixtures").mkdir(parents=True)
        dirty = tmp_path / "transcript_uk.txt"
        dirty.write_text("м'ясо\n", encoding="utf-8")
        fixture = tmp_path / "tests" / "fixtures" / "dirty.txt"
        fixture_bytes = "сирий\u00a0вхід\n".encode("utf-8")
        fixture.write_bytes(fixture_bytes)
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--fix", "transcript_uk.txt", "tests/fixtures/dirty.txt"],
            capture_output=True,
            text=True,
            cwd=tmp_path,
            env={**os.environ, "PYTHONPATH": str(Path(__file__).resolve().parent.parent)},
        )
        assert result.returncode == 0
        assert dirty.read_text(encoding="utf-8") == "м’ясо\n"
        assert fixture.read_bytes() == fixture_bytes

    def test_check_flags_a_non_utf8_text_file(self, tmp_path):
        """A mis-encoded file must fail the guard, not slip through silently."""
        target = tmp_path / "transcript_uk.txt"
        target.write_bytes("Привіт світ\n".encode("cp1251"))
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--check", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 1
        assert "not valid UTF-8" in result.stdout

    def test_fix_leaves_a_non_utf8_file_alone_and_warns(self, tmp_path):
        """The fixer cannot guess the encoding; it must warn, not corrupt."""
        target = tmp_path / "transcript_uk.txt"
        raw = "Привіт світ\n".encode("cp1251")
        target.write_bytes(raw)
        result = subprocess.run(
            [sys.executable, "-m", "tools.text_normalize", "--fix", str(target)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0
        assert target.read_bytes() == raw
        assert "not valid UTF-8" in result.stderr
