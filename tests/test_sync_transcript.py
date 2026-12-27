"""Tests for sync_transcript_to_srt.py."""

import difflib
import sys
from itertools import pairwise

import pytest
from hypothesis import assume, given, settings
from hypothesis import strategies as st

from tools.srt_utils import parse_srt
from tools.sync_transcript_to_srt import (
    _apply_edits,
    _resolve_edits,
    find_diff_islands,
    find_paragraph_blocks,
    prepare_blocks,
    sync_transcript,
)

HEADER = "Мова промови: англійська | Транскрипт (українська)\n\n"


@pytest.fixture
def talk_dir(tmp_path):
    """Create a minimal talk with SRT."""
    talk = tmp_path / "talks" / "test"
    video = talk / "Video" / "final"
    video.mkdir(parents=True)

    srt_content = """1
00:00:01,000 --> 00:00:05,000
Перше речення першого абзацу.

2
00:00:05,100 --> 00:00:10,000
Друге речення першого абзацу.

3
00:00:12,000 --> 00:00:18,000
Єдине речення другого абзацу.
"""
    (video / "uk.srt").write_text(srt_content, encoding="utf-8")

    old_transcript = (
        HEADER + "Перше речення першого абзацу. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
    )
    (talk / "transcript_uk_old.txt").write_text(old_transcript, encoding="utf-8")
    (talk / "transcript_uk.txt").write_text(old_transcript, encoding="utf-8")

    return talk


class TestPrepareBlocks:
    def test_single_paragraph(self):
        blocks = prepare_blocks(["Перше речення. Друге речення."])
        assert len(blocks) == 2
        assert blocks[0]["text"] == "Перше речення."
        assert blocks[1]["text"] == "Друге речення."

    def test_preserves_para_idx(self):
        blocks = prepare_blocks(["Абзац один.", "Абзац два."])
        assert blocks[0]["para_idx"] == 0
        assert blocks[1]["para_idx"] == 1

    def test_long_sentence_split(self):
        long = "Це дуже довге речення яке має бути розбите на кілька рядків щоб вміститися в обмеження вісімдесят чотири символи на рядок."
        blocks = prepare_blocks([long])
        assert len(blocks) >= 2
        for b in blocks:
            assert len(b["text"]) <= 84


class TestFindParagraphBlocks:
    def test_finds_match(self):
        srt = [{"text": "A"}, {"text": "B"}, {"text": "C"}]
        assert find_paragraph_blocks(srt, [{"text": "B"}, {"text": "C"}]) == [1, 2]

    def test_finds_at_start(self):
        srt = [{"text": "A"}, {"text": "B"}]
        assert find_paragraph_blocks(srt, [{"text": "A"}]) == [0]

    def test_not_found(self):
        assert find_paragraph_blocks([{"text": "A"}], [{"text": "X"}]) is None

    def test_empty(self):
        assert find_paragraph_blocks([], [{"text": "A"}]) is None
        assert find_paragraph_blocks([{"text": "A"}], []) is None


class TestSyncTextSwap:
    def test_swap_first_paragraph(self, talk_dir):
        new = HEADER + "Виправлене перше речення. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert result["changed"] == 1

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Виправлене перше речення."
        assert srt[0]["start_ms"] == 1000  # timecode preserved
        assert srt[0]["end_ms"] == 5000

    def test_swap_second_paragraph(self, talk_dir):
        new = HEADER + "Перше речення першого абзацу. Друге речення першого абзацу.\n\nВиправлений другий абзац.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert result["changed"] == 1

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        assert srt[2]["text"] == "Виправлений другий абзац."
        assert srt[2]["start_ms"] == 12000  # preserved

    def test_no_changes(self, talk_dir):
        result = sync_transcript(
            str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(talk_dir / "transcript_uk.txt")
        )
        assert result["changed"] == 0

    def test_unchanged_blocks_preserved(self, talk_dir):
        new = HEADER + "Виправлено. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        assert srt[1]["text"] == "Друге речення першого абзацу."
        assert srt[1]["start_ms"] == 5100
        assert srt[2]["text"] == "Єдине речення другого абзацу."
        assert srt[2]["start_ms"] == 12000

    def test_one_word_change_minimal_diff(self, talk_dir):
        """Changing one word should only affect blocks in that paragraph, preserve everything else."""
        from tools.srt_utils import parse_srt

        srt_before = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        block_count_before = len(srt_before)
        timecodes_before = [(b["start_ms"], b["end_ms"]) for b in srt_before]

        # Change one word in first paragraph
        new = (
            HEADER + "Перше речення першого параграфу. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        )
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert result["changed"] == 1

        srt_after = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        # Block count must be identical
        assert len(srt_after) == block_count_before
        # All timecodes must be identical
        timecodes_after = [(b["start_ms"], b["end_ms"]) for b in srt_after]
        assert timecodes_after == timecodes_before
        # Changed block has new text
        assert "параграфу" in srt_after[0]["text"]
        # Unchanged blocks are untouched
        assert srt_after[1]["text"] == srt_before[1]["text"]
        assert srt_after[2]["text"] == srt_before[2]["text"]

    def test_multiple_paragraph_changes_preserve_structure(self, talk_dir):
        """Changing text in both paragraphs should still preserve block count and timecodes."""
        from tools.srt_utils import parse_srt

        srt_before = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        timecodes_before = [(b["start_ms"], b["end_ms"]) for b in srt_before]

        new = HEADER + "Виправлене перше. Друге речення першого абзацу.\n\nВиправлений другий абзац.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert result["changed"] == 2

        srt_after = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        assert len(srt_after) == len(srt_before)
        timecodes_after = [(b["start_ms"], b["end_ms"]) for b in srt_after]
        assert timecodes_after == timecodes_before


class TestSyncBlockCountChange:
    """Block-count-change edits (edits that cross CPL boundaries) must return
    an error — text-only sync can't fabricate timing without whisper. See
    feedback_no_proportional. Callers should fall back to the full pipeline."""

    def test_block_count_change_errors_out(self, talk_dir):
        """When an edit grows a sentence past the CPL limit so it splits into
        more blocks, sync_transcript must return an error instead of
        redistributing timecodes proportionally."""
        new = (
            HEADER
            + "Перше дуже довге речення першого абзацу яке тепер має набагато більше тексту і буде розбите інакше."
            + " Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        )
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert "error" in result
        assert "pipeline" in result["error"].lower()

    def test_block_count_change_leaves_srt_untouched(self, talk_dir):
        """On block-count error the SRT file must not be modified — partial
        rewrites are banned by feedback_no_proportional."""
        from tools.srt_utils import parse_srt

        srt_before = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        new = (
            HEADER
            + "Перше дуже довге речення першого абзацу яке тепер має набагато більше тексту і буде розбите інакше."
            + " Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        )
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))

        srt_after = parse_srt(str(talk_dir / "Video" / "final" / "uk.srt"))
        assert len(srt_after) == len(srt_before)
        for a, b in zip(srt_after, srt_before, strict=True):
            assert a == b

    def test_same_block_count_succeeds(self, talk_dir):
        """Unchanged block count is the happy path — result has no error,
        no legacy needs_optimize flag."""
        new = HEADER + "Виправлене перше речення. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert "error" not in result
        assert "needs_optimize" not in result

    def test_paragraph_count_mismatch_fails(self, talk_dir):
        new = HEADER + "Тільки один абзац.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert "error" in result

    def test_no_srt_fails(self, talk_dir):
        (talk_dir / "Video" / "final" / "uk.srt").unlink()
        result = sync_transcript(
            str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(talk_dir / "transcript_uk.txt")
        )
        assert "error" in result

    def test_blocks_not_found_fails(self, talk_dir):
        """SRT text doesn't match transcript — fail."""
        srt_path = talk_dir / "Video" / "final" / "uk.srt"
        srt_path.write_text("1\n00:00:01,000 --> 00:00:05,000\nЗовсім інший текст.\n", encoding="utf-8")

        new = HEADER + "Виправлено. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk_dir), "Video", str(talk_dir / "transcript_uk_old.txt"), str(new_path))
        assert "error" in result


class TestMismatchedBlockSplits:
    """SRT blocks built by whisper pipeline may combine sentences that
    prepare_blocks would split separately.  sync_transcript must still
    handle text replacements via difflib fragment matching."""

    @pytest.fixture
    def mismatched_talk(self, tmp_path):
        """SRT block 2 has TWO sentences combined (46 CPL).
        prepare_blocks would split them into separate blocks."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)

        srt = (
            "1\n00:00:01,000 --> 00:00:05,000\n"
            "Перше речення абзацу.\n\n"
            "2\n00:00:05,100 --> 00:00:10,000\n"
            "Друге речення абзацу. Третє коротке!\n\n"
            "3\n00:00:12,000 --> 00:00:18,000\n"
            "Другий абзац тут.\n"
        )
        (video / "uk.srt").write_text(srt, encoding="utf-8")

        old = HEADER + "Перше речення абзацу. Друге речення абзацу. Третє коротке!\n\n" + "Другий абзац тут.\n"
        (talk / "old.txt").write_text(old, encoding="utf-8")
        return talk

    def test_single_word_replacement(self, mismatched_talk):
        """Changing one word in a combined SRT block must succeed."""
        new = HEADER + "Перше речення абзацу. Змінене речення абзацу. Третє коротке!\n\n" + "Другий абзац тут.\n"
        new_path = mismatched_talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(
            str(mismatched_talk),
            "Video",
            str(mismatched_talk / "old.txt"),
            str(new_path),
        )

        assert "error" not in result
        assert result["changed"] == 1

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(mismatched_talk / "Video" / "final" / "uk.srt"))
        assert srt[1]["text"] == "Змінене речення абзацу. Третє коротке!"

    def test_multiple_fragments_same_block(self, mismatched_talk):
        """Two changes landing in the same combined SRT block."""
        new = HEADER + "Перше речення абзацу. Змінене речення абзацу. Третє довге!\n\n" + "Другий абзац тут.\n"
        new_path = mismatched_talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(
            str(mismatched_talk),
            "Video",
            str(mismatched_talk / "old.txt"),
            str(new_path),
        )

        assert "error" not in result

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(mismatched_talk / "Video" / "final" / "uk.srt"))
        assert srt[1]["text"] == "Змінене речення абзацу. Третє довге!"

    def test_preserves_timecodes(self, mismatched_talk):
        """All timecodes must remain intact — only text changes."""
        from tools.srt_utils import parse_srt

        before = [(b["start_ms"], b["end_ms"]) for b in parse_srt(str(mismatched_talk / "Video" / "final" / "uk.srt"))]

        new = HEADER + "Перше речення абзацу. Змінене речення абзацу. Третє коротке!\n\n" + "Другий абзац тут.\n"
        new_path = mismatched_talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        sync_transcript(
            str(mismatched_talk),
            "Video",
            str(mismatched_talk / "old.txt"),
            str(new_path),
        )

        after = [(b["start_ms"], b["end_ms"]) for b in parse_srt(str(mismatched_talk / "Video" / "final" / "uk.srt"))]
        assert after == before

    def test_unchanged_blocks_not_touched(self, mismatched_talk):
        """Blocks outside the changed paragraph must be untouched."""
        new = HEADER + "Перше речення абзацу. Змінене речення абзацу. Третє коротке!\n\n" + "Другий абзац тут.\n"
        new_path = mismatched_talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        sync_transcript(
            str(mismatched_talk),
            "Video",
            str(mismatched_talk / "old.txt"),
            str(new_path),
        )

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(mismatched_talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Перше речення абзацу."
        assert srt[2]["text"] == "Другий абзац тут."

    def test_cpl_exceeded_after_replacement(self, tmp_path):
        """Replacement that pushes a block over MAX_CPL must error."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)

        # Block 1 is 78 CPL — close to the 84 limit
        srt = (
            "1\n00:00:01,000 --> 00:00:05,000\n"
            "Дуже довге речення абзацу яке має сімдесят вісім символів для тесту ось тут.\n\n"
            "2\n00:00:12,000 --> 00:00:18,000\n"
            "Другий абзац.\n"
        )
        (video / "uk.srt").write_text(srt, encoding="utf-8")

        old = (
            HEADER
            + "Дуже довге речення абзацу яке має сімдесят вісім символів для тесту ось тут.\n\n"
            + "Другий абзац.\n"
        )
        (talk / "old.txt").write_text(old, encoding="utf-8")

        # Replace "тут" (3 chars) with longer text to exceed 84 CPL
        new = (
            HEADER
            + "Дуже довге речення абзацу яке має сімдесят вісім символів для тесту ось тут-тут-тут-тут.\n\n"
            + "Другий абзац.\n"
        )
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(
            str(talk),
            "Video",
            str(talk / "old.txt"),
            str(new_path),
        )

        assert "error" in result
        assert "CPL" in result["error"] or "cpl" in result["error"].lower()

    def test_real_world_pr84_scenario(self, tmp_path):
        """Reproduce PR #84: SRT combines two sentences into one block,
        prepare_blocks would split them. Two phrase replacements must work."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)

        srt = (
            "1\n00:00:01,000 --> 00:00:05,000\n"
            "Вона може створити майю.\n\n"
            "2\n00:00:05,100 --> 00:00:15,000\n"
            "І це створило велику майю в умах людей, що «Ми на вершині світу!». Ви – ні!\n\n"
            "3\n00:00:15,100 --> 00:00:20,000\n"
            "Другий абзац.\n"
        )
        (video / "uk.srt").write_text(srt, encoding="utf-8")

        old = (
            HEADER
            + "Вона може створити майю. "
            + "І це створило велику майю в умах людей, що «Ми на вершині світу!». Ви – ні!\n\n"
            + "Другий абзац.\n"
        )
        (talk / "old.txt").write_text(old, encoding="utf-8")

        new = (
            HEADER
            + "Вона може створити майю. "
            + "І це створило велику майю в свідомості людей, що «Ми на вершині світу!». Це не так!\n\n"
            + "Другий абзац.\n"
        )
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(
            str(talk),
            "Video",
            str(talk / "old.txt"),
            str(new_path),
        )

        assert "error" not in result
        assert result["changed"] == 1

        from tools.srt_utils import parse_srt

        srt_blocks = parse_srt(str(talk / "Video" / "final" / "uk.srt"))
        assert srt_blocks[1]["text"] == (
            "І це створило велику майю в свідомості людей, що «Ми на вершині світу!». Це не так!"
        )
        assert len(srt_blocks[1]["text"]) <= 84
        assert srt_blocks[1]["start_ms"] == 5100
        assert srt_blocks[1]["end_ms"] == 15000


class TestFragmentScoping:
    """The diff fragment must be applied inside the changed paragraph's own
    blocks — a short fragment (e.g. the euphony edit « і » → « й ») almost
    always occurs in other blocks too, and patching the first global match
    corrupts an unrelated block while dropping the intended edit."""

    @pytest.fixture
    def two_para_talk(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        srt_content = """1
00:00:01,000 --> 00:00:05,000
Мати дала нам силу і любов.

2
00:00:05,100 --> 00:00:10,000
Ми прийшли сюди і ми раді.
"""
        (video / "uk.srt").write_text(srt_content, encoding="utf-8")
        old = HEADER + "Мати дала нам силу і любов.\n\nМи прийшли сюди і ми раді.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        return talk

    def test_short_fragment_patches_the_edited_paragraph_not_the_first_match(self, two_para_talk):
        new = HEADER + "Мати дала нам силу і любов.\n\nМи прийшли сюди й ми раді.\n"
        new_path = two_para_talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(
            str(two_para_talk), "Video", str(two_para_talk / "transcript_uk_old.txt"), str(new_path)
        )
        assert not result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(two_para_talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Мати дала нам силу і любов."  # untouched
        assert srt[1]["text"] == "Ми прийшли сюди й ми раді."  # the actual edit

    def test_a_paragraph_repeating_itself_verbatim_edits_the_right_copy(self, tmp_path):
        """Both blocks carry the same sentence and both drifted from the
        transcript, so neither exact mapping nor uniqueness can separate them.
        The order-preserving alignment can: the first sentence is the first
        block."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        srt_content = """1
00:00:01,000 --> 00:00:05,000
Так само і тут!

2
00:00:05,100 --> 00:00:10,000
Так само і тут!
"""
        (video / "uk.srt").write_text(srt_content, encoding="utf-8")
        old = HEADER + "Так само і тут. Так само і тут.\n\nІнший абзац зовсім.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new = HEADER + "Так само й тут. Так само і тут.\n\nІнший абзац зовсім.\n"
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error"), result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk / "Video" / "final" / "uk.srt"))
        assert [b["text"] for b in srt] == ["Так само й тут!", "Так само і тут!"]

    def test_drifted_srt_still_places_an_edit_whose_fragment_is_unique(self, tmp_path):
        """Word-level islands are tightened character by character, so a block
        that drifted by one punctuation mark still matches: the fragment for
        « і » → « й » is «о і», which occurs in exactly one block here."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        srt_content = """1
00:00:01,000 --> 00:00:05,000
Так само і тут щось!

2
00:00:05,100 --> 00:00:10,000
І знову тут інше.
"""
        (video / "uk.srt").write_text(srt_content, encoding="utf-8")
        old = HEADER + "Так само і тут щось.\n\nІ знову тут інше.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new = HEADER + "Так само й тут щось.\n\nІ знову тут інше.\n"
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error"), result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Так само й тут щось!"
        assert srt[1]["text"] == "І знову тут інше."

    def test_drifted_srt_with_unique_fragment_still_applies(self, tmp_path):
        """Drifted SRT (whisper-shaped blocks) keeps working when the fragment
        is unambiguous across the whole file."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        srt_content = """1
00:00:01,000 --> 00:00:05,000
Так само і тут щось!

2
00:00:05,100 --> 00:00:10,000
І знову і тут інше.
"""
        (video / "uk.srt").write_text(srt_content, encoding="utf-8")
        old = HEADER + "Так само і тут щось.\n\nІ знову і тут інше.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new = HEADER + "Так само і тут дещо.\n\nІ знову і тут інше.\n"
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Так само і тут дещо!"
        assert srt[1]["text"] == "І знову і тут інше."


class TestResolveEditsEdgeCases:
    """Edge cases for _resolve_edits — nothing may be applied on a failure."""

    def test_empty_old_frag_errors(self):
        _edits, err = _resolve_edits([""], ["нове"], [0], [])
        assert err is not None
        assert "cannot determine" in err["error"]

    def test_frag_not_found_in_blocks(self):
        blocks = [{"text": "Зовсім інший текст."}]
        _edits, err = _resolve_edits(["Перше."], ["Друге."], [0], blocks)
        assert err is not None
        assert "cannot find" in err["error"]

    def test_an_unanchorable_fragment_appearing_twice_is_refused(self):
        """Last resort: nothing in the paragraph matches any subtitle word, so
        there is no anchor and no paragraph scope — only a search of the whole
        file. 51 of the corpus's 165 SRTs contain duplicate block texts, so a
        first-match guess there would silently rewrite the wrong subtitle.
        """
        blocks = [{"text": "ххх ВВВ ууу"}, {"text": "ххх ВВВ ууу"}]
        _edits, err = _resolve_edits(["ААА ВВВ."], ["ААА ССС."], [0], blocks)
        assert err is not None
        assert "ambiguous" in err["error"]

    def test_an_unanchorable_fragment_appearing_twice_in_one_block_is_refused(self):
        blocks = [{"text": "ххх ВВВ ууу ВВВ"}]
        edits, err = _resolve_edits(["ААА ВВВ."], ["ААА ССС."], [0], blocks)
        assert edits == []
        assert err is not None
        assert "more than once in its block" in err["error"]


class TestParagraphScopedFallback:
    """When the SRT's word stream has drifted from the transcript's — true of
    74 of the corpus's 94 talks, because an en-srt build legitimately drops
    transcript-only content — exact word-position mapping gives up on every
    edit. Searching the whole file then makes any short fragment ambiguous.
    The paragraph's own blocks are the right place to look.
    """

    @pytest.fixture
    def drifted_talk(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        # Block 2 is missing the transcript's second sentence entirely, so the
        # word streams differ. «, і» occurs in three blocks.
        (video / "uk.srt").write_text(
            """1
00:00:01,000 --> 00:00:05,000
Спокій, і радість, і любов.

2
00:00:05,100 --> 00:00:10,000
Другий абзац, і його слова.

3
00:00:10,100 --> 00:00:15,000
Третій абзац, і кінець.
""",
            encoding="utf-8",
        )
        old = (
            HEADER + "Спокій, і радість, і любов.\n\nДругий абзац, і його слова. Речення якого немає на екрані.\n\n"
            "Третій абзац, і кінець.\n"
        )
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        return talk

    def test_a_short_fragment_is_placed_in_its_own_paragraph(self, drifted_talk):
        new = (
            HEADER + "Спокій, і радість, і любов.\n\nДругий абзац, й його слова. Речення якого немає на екрані.\n\n"
            "Третій абзац, і кінець.\n"
        )
        new_path = drifted_talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(drifted_talk), "Video", str(drifted_talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error"), result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(drifted_talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Спокій, і радість, і любов.", "another paragraph's block must not move"
        assert srt[1]["text"] == "Другий абзац, й його слова."
        assert srt[2]["text"] == "Третій абзац, і кінець."

    def test_a_repeated_phrase_inside_the_paragraph_edits_the_right_block(self, drifted_talk):
        """Scoping alone cannot separate three copies of « і » inside one
        paragraph; the anchor word next to the edit can."""
        old = HEADER + "Так, і так. Ще, і ще. Знов, і знов.\n\nІнший абзац.\n"
        (drifted_talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        (drifted_talk / "Video" / "final" / "uk.srt").write_text(
            """1
00:00:01,000 --> 00:00:05,000
Так, і так!

2
00:00:05,100 --> 00:00:10,000
Ще, і ще!

3
00:00:10,100 --> 00:00:15,000
Знов, і знов!
""",
            encoding="utf-8",
        )
        new_path = drifted_talk / "new2.txt"
        new_path.write_text(HEADER + "Так, і так. Ще, й ще. Знов, і знов.\n\nІнший абзац.\n", encoding="utf-8")

        result = sync_transcript(str(drifted_talk), "Video", str(drifted_talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error"), result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(drifted_talk / "Video" / "final" / "uk.srt"))
        assert [b["text"] for b in srt] == ["Так, і так!", "Ще, й ще!", "Знов, і знов!"]


class TestMain:
    """CLI entry point coverage (in-process for coverage tracking)."""

    def test_main_success(self, talk_dir, monkeypatch):
        new = HEADER + "Виправлене перше речення. Друге речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        new_path = talk_dir / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        monkeypatch.setattr(
            sys,
            "argv",
            [
                "sync_transcript_to_srt",
                "--talk-dir",
                str(talk_dir),
                "--video-slug",
                "Video",
                "--old-transcript",
                str(talk_dir / "transcript_uk_old.txt"),
                "--new-transcript",
                str(new_path),
            ],
        )
        from tools.sync_transcript_to_srt import main

        main()  # should not raise

    def test_main_no_changes(self, talk_dir, monkeypatch, capsys):
        monkeypatch.setattr(
            sys,
            "argv",
            [
                "sync_transcript_to_srt",
                "--talk-dir",
                str(talk_dir),
                "--video-slug",
                "Video",
                "--old-transcript",
                str(talk_dir / "transcript_uk_old.txt"),
                "--new-transcript",
                str(talk_dir / "transcript_uk.txt"),
            ],
        )
        from tools.sync_transcript_to_srt import main

        main()
        assert "No changes" in capsys.readouterr().err

    def test_main_error(self, talk_dir, monkeypatch, capsys):
        (talk_dir / "Video" / "final" / "uk.srt").unlink()
        monkeypatch.setattr(
            sys,
            "argv",
            [
                "sync_transcript_to_srt",
                "--talk-dir",
                str(talk_dir),
                "--video-slug",
                "Video",
                "--old-transcript",
                str(talk_dir / "transcript_uk_old.txt"),
                "--new-transcript",
                str(talk_dir / "transcript_uk.txt"),
            ],
        )
        from tools.sync_transcript_to_srt import main

        with pytest.raises(SystemExit, match="1"):
            main()
        assert "FAIL" in capsys.readouterr().err


class TestOmitContext:
    """Declared omissions come from the TALK, not from wherever a transcript
    copy happens to sit.

    sync_pr stages the base transcript in a temp dir to build its
    effective-old baseline. talk_omit_phrases() looks for meta.yaml next to
    the file it is given, so that copy silently loads with no omissions while
    the working transcript loads with them — two different readings of
    identical bytes, reported as a changed paragraph that can never be found
    in the SRT (2000-07-23 Guru Puja, run 30655645861).
    """

    def _talk_with_omit(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:05,000\nПерше речення.\n\n2\n00:00:05,100 --> 00:00:10,000\nДруге речення.\n",
            encoding="utf-8",
        )
        (talk / "meta.yaml").write_text('title: Test\nsubtitle_omit:\n- "(легкий сміх)"\n', encoding="utf-8")
        (talk / "transcript_uk.txt").write_text(
            HEADER + "Перше речення. (легкий сміх) Друге речення.\n", encoding="utf-8"
        )
        return talk

    def test_old_transcript_staged_outside_the_talk_dir(self, tmp_path):
        talk = self._talk_with_omit(tmp_path)
        staged = tmp_path / "staging" / "effective_old.txt"
        staged.parent.mkdir()
        staged.write_text((talk / "transcript_uk.txt").read_text(encoding="utf-8"), encoding="utf-8")

        result = sync_transcript(
            talk_dir=str(talk),
            video_slug="Video",
            old_transcript=str(staged),
            new_transcript=str(talk / "transcript_uk.txt"),
        )

        assert "error" not in result, result.get("error")
        assert result["changed"] == 0


class TestAlignedLocation:
    """Pinning an edit when the streams have drifted.

    A paragraph usually repeats its own short phrases, so scoping to the
    paragraph is not enough: « і » can occur five times inside it. The words
    the paragraph and the subtitles still share pin the edit to one block.
    """

    def test_a_repeated_fragment_inside_one_paragraph_is_still_placed(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        # Every block drifted from the transcript by its final punctuation,
        # and «, і» occurs in all three.
        (video / "uk.srt").write_text(
            """1
00:00:01,000 --> 00:00:05,000
Спокій, і радість тут!

2
00:00:05,100 --> 00:00:10,000
Любов, і мудрість там!

3
00:00:10,100 --> 00:00:15,000
Сила, і терпіння скрізь!
""",
            encoding="utf-8",
        )
        old = HEADER + "Спокій, і радість тут. Любов, і мудрість там. Сила, і терпіння скрізь.\n\nДругий абзац.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        # Only the MIDDLE occurrence changes.
        new = HEADER + "Спокій, і радість тут. Любов, й мудрість там. Сила, і терпіння скрізь.\n\nДругий абзац.\n"
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error"), result.get("error")

        from tools.srt_utils import parse_srt

        srt = parse_srt(str(talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Спокій, і радість тут!", "the first occurrence must not move"
        assert srt[1]["text"] == "Любов, й мудрість там!"
        assert srt[2]["text"] == "Сила, і терпіння скрізь!", "the last occurrence must not move"

    def test_a_fragment_repeated_inside_its_own_block_is_spliced_at_the_edited_word(self, tmp_path):
        """The island is a stem («розумі») the block holds twice; validation
        cannot tell a splice into the wrong word from the right one."""
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(
            """1
00:00:01,000 --> 00:00:05,000
Але ми не розуміємо цінності розуміння цієї Матері Землі!
""",
            encoding="utf-8",
        )
        old = HEADER + "Але ми не розуміємо цінності розуміння цієї Матері Землі.\n\nДругий абзац.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new = HEADER + "Але ми не розуміємо цінності усвідомлення цієї Матері Землі.\n\nДругий абзац.\n"
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))
        assert not result.get("error"), result.get("error")

        srt = parse_srt(str(talk / "Video" / "final" / "uk.srt"))
        assert srt[0]["text"] == "Але ми не розуміємо цінності усвідомлення цієї Матері Землі!"


class TestFindDiffIslands:
    """One paragraph can carry several unrelated edits.

    Trimming a common prefix and suffix calls everything between the first
    and last change "the change" — in a long paragraph that is a fragment
    that exists in no single subtitle block, so the sync fails on text it
    could have placed exactly.
    """

    def test_two_distant_edits_are_two_islands(self):
        old = "AAAA. Текст посередині. BBBB!"
        new = "CCCC. Текст посередині. DDDD!"
        islands = find_diff_islands(old, new)
        assert len(islands) == 2
        (old1, new1, off1), (old2, new2, off2) = islands
        assert "AAAA" in old1 and "CCCC" in new1
        assert "BBBB" in old2 and "DDDD" in new2
        assert old[off1 : off1 + len(old1)] == old1
        assert old[off2 : off2 + len(old2)] == old2

    def test_a_single_edit_is_one_island(self):
        islands = find_diff_islands("Перше речення абзацу.", "Перше речення параграфу.")
        assert len(islands) == 1
        old_f, new_f, offset = islands[0]
        assert "абзац" in old_f
        assert "парагра" in new_f
        assert "Перше речення абзацу."[offset : offset + len(old_f)] == old_f

    def test_no_change_is_no_islands(self):
        assert find_diff_islands("однаково", "однаково") == []

    def test_adjacent_edits_stay_one_island(self):
        """Splitting on every micro-gap would produce fragments too short to
        locate; changes one word apart are one edit."""
        islands = find_diff_islands("кіт і пес", "лев і тигр")
        assert len(islands) == 1

    def test_many_edits_produce_many_locatable_fragments(self):
        old = " ".join(f"Речення номер {i} тут." for i in range(12))
        new = " ".join(f"Речення номер {i} там." for i in range(12))
        islands = find_diff_islands(old, new)
        assert len(islands) == 12
        assert all(len(o) < 40 for o, _, _ in islands), "no island may span the whole paragraph"
        for old_f, _new_f, offset in islands:
            assert old[offset : offset + len(old_f)] == old_f

    @pytest.mark.parametrize(
        ("old", "new"),
        [
            # Plain sentence rewrites: already word-aligned, nothing to trim.
            (
                "Перше речення першого абзацу. Друге речення першого абзацу.",
                "Змінене речення першого абзацу. Інше речення першого абзацу.",
            ),
            # A changed word shorter than MIN_FRAGMENT forces the island to
            # widen onto its neighbour — the case that actually reaches the
            # trim. Without it these yield (' ту', ' цю', 9) and (' та', ' то', 12).
            ("Вона мала ту силу.", "Вона мала цю силу."),
            ("Ми знаємо це та він прийшов.", "Ми знаємо це то він прийшов."),
        ],
    )
    def test_no_island_begins_or_ends_on_whitespace(self, old, new):
        """A space is exactly where one subtitle block ends and the next
        begins, so a fragment padded with one can never be found."""
        islands = find_diff_islands(old, new)
        assert islands
        for old_f, new_f, _ in islands:
            assert old_f == old_f.strip()
            assert new_f == new_f.strip()

    def test_an_empty_old_paragraph_yields_nothing_to_locate(self):
        assert find_diff_islands("", "нове") == [("", "нове", 0)]


class TestSeveralEditsInOneParagraph:
    def test_two_edits_in_one_paragraph_reach_both_blocks(self, talk_dir):
        """The paragraph spans two subtitle blocks and both sentences change.

        A single prefix/suffix-trimmed fragment would span both blocks, exist
        in neither, and fail the run.
        """
        new_transcript = (
            HEADER + "Змінене речення першого абзацу. Інше речення першого абзацу.\n\nЄдине речення другого абзацу.\n"
        )
        (talk_dir / "transcript_uk.txt").write_text(new_transcript, encoding="utf-8")

        result = sync_transcript(
            talk_dir=str(talk_dir),
            video_slug="Video",
            old_transcript=str(talk_dir / "transcript_uk_old.txt"),
            new_transcript=str(talk_dir / "transcript_uk.txt"),
        )

        assert "error" not in result, result.get("error")
        srt = (talk_dir / "Video" / "final" / "uk.srt").read_text(encoding="utf-8")
        assert "Змінене речення першого абзацу." in srt
        assert "Інше речення першого абзацу." in srt
        assert "Перше речення" not in srt
        assert "Друге речення" not in srt

    def test_two_edits_inside_one_block_both_apply(self, talk_dir):
        """Both islands land in block 3. Applying left to right would shift
        the second island's offset and corrupt the block."""
        new_transcript = (
            HEADER + "Перше речення першого абзацу. Друге речення першого абзацу.\n\nПерше слово другого тексту.\n"
        )
        (talk_dir / "transcript_uk.txt").write_text(new_transcript, encoding="utf-8")

        result = sync_transcript(
            talk_dir=str(talk_dir),
            video_slug="Video",
            old_transcript=str(talk_dir / "transcript_uk_old.txt"),
            new_transcript=str(talk_dir / "transcript_uk.txt"),
        )

        assert "error" not in result, result.get("error")
        srt = (talk_dir / "Video" / "final" / "uk.srt").read_text(encoding="utf-8")
        assert "Перше слово другого тексту." in srt


class TestRepeatedFragmentInOneBlock:
    """Two edits to the same repeated word must not collapse onto one offset.

    Tier 1 locates a fragment by arithmetic from its own paragraph offset, so
    it keeps the two apart. Tiers 2 and 3 re-derive the offset with `find`,
    which returns the FIRST occurrence for both islands: the first edit is
    overwritten by the second and the second sentence is left untouched,
    producing text that existed in neither version — with no error.

    17% of the corpus's 85k blocks contain a repeated word, and the drifted
    block cut that sends a lookup to tier 2 is the common case (the transcript
    word stream differs from the primary SRT in 74 of 94 talks).
    """

    def test_two_edits_to_a_repeated_word_do_not_collapse(self):
        old_para = "Вона сказала так і потім вона сказала так знову."
        new_para = "Вона сказала ТАК і потім вона сказала ІНАКШЕ знову."
        # The trailing word makes the block differ from the paragraph, so tier 1
        # declines and the lookup falls through to the re-searching tiers.
        blocks = [
            {"idx": 1, "text": "Вона сказала так і потім вона сказала так знову вже.", "start_ms": 0, "end_ms": 3000}
        ]

        edits, err = _resolve_edits([old_para], [new_para], [0], blocks)
        assert err is None, err
        assert _apply_edits(edits) is None

        assert blocks[0]["text"] == "Вона сказала ТАК і потім вона сказала ІНАКШЕ знову вже."

    def test_a_second_edit_does_not_overwrite_the_first(self):
        """The pre-fix failure wrote text that was in neither version: both
        islands landed on offset 13, so the second splice replaced the first."""
        old_para = "Вона сказала так і потім вона сказала так знову."
        new_para = "Вона сказала ТАК і потім вона сказала ІНАКШЕ знову."
        blocks = [
            {"idx": 1, "text": "Вона сказала так і потім вона сказала так знову вже.", "start_ms": 0, "end_ms": 3000}
        ]

        edits, err = _resolve_edits([old_para], [new_para], [0], blocks)

        assert err is None, err
        assert sorted(e["offset"] for e in edits) == [13, 38]


class TestAForeignParagraphIsNotThisVideos:
    """A talk's videos each carry a slice of one shared transcript.

    An `independent` video — a separate talk given the same day — has none of
    the primary's paragraphs. Falling back to a whole-file search for such a
    paragraph's edit finds whatever coincidentally matches: reproduced on
    2000-07-23_Guru-Puja-Shraddha, where editing «Сьогодні» in the primary's
    first paragraph rewrote «Однією» to «Однйєю» in a video that never
    contained the sentence at all.
    """

    def test_an_edit_to_a_paragraph_this_video_lacks_is_left_alone(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        # This video carries only the SECOND paragraph. «дні» appears in it by
        # coincidence, inside a different word.
        srt_content = """1
00:00:01,000 --> 00:00:05,000
Однією з особливостей є великодушність.

2
00:00:05,100 --> 00:00:10,000
Друге речення цього відео.
"""
        (video / "uk.srt").write_text(srt_content, encoding="utf-8")
        old = (
            HEADER
            + "Сьогодні ми тут, щоб пізнати Принцип.\n\nОднією з особливостей є великодушність. Друге речення цього відео.\n"
        )
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new = old.replace("Сьогодні ми тут", "Сьогоднй ми тут", 1)
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        before = [b["text"] for b in parse_srt(str(video / "uk.srt"))]
        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))

        assert "error" not in result, result.get("error")
        assert [b["text"] for b in parse_srt(str(video / "uk.srt"))] == before, (
            "an edit to a paragraph this video does not carry must not touch it"
        )


class TestClaimCursorCannotProduceANegativeOffset:
    """Tier 3 picks its block with a claim-UNAWARE test and then computes the
    offset with the claim-AWARE `place()`.

    When the block's only occurrence of the fragment lies before what an
    earlier island already claimed, `place()` returns -1. Tiers 1 and 2 check
    for that; tier 3 did not, so the edit was recorded at offset -1 and spliced
    with a negative index — text that existed in neither version, no error.
    Reachable on an en-srt build that legitimately dropped a sentence the
    transcript still carries.
    """

    def test_an_unplaceable_second_island_fails_instead_of_splicing_at_minus_one(self):
        old_para = "Це унікальне слово тут і знову унікальне слово там кінець"
        new_para = "Це особливе слово тут і знову дивовижне слово там кінець"
        blocks = [{"idx": 1, "text": "Це унікальне слово тут і кінець", "start_ms": 0, "end_ms": 3000}]

        edits, err = _resolve_edits([old_para], [new_para], [0], blocks)

        assert err is not None, "an island with nowhere left to go must not be placed"
        assert all(e["offset"] >= 0 for e in edits)


class TestADuplicatedParagraphIsStillThisVideos:
    """The foreign-paragraph skip keys on «no word of this paragraph anchored».

    difflib matches monotonically, so a short paragraph whose text repeats in
    the transcript gets its words anchored to the OTHER occurrence, leaving
    this one with zero — even though it is plainly on the screen. Twelve real
    paragraph/video pairs are in that state, among them the closing blessing
    of 1993-05-18_Shri-Fatima-Puja and 1999-11-07_Diwali-Puja. Skipping there
    drops a human's edit under a green check.
    """

    def test_a_zero_anchored_paragraph_that_is_on_screen_is_not_skipped(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        # The video is abridged: it ends after the first blessing. The
        # transcript carries the whole event, so the SAME closing line appears
        # twice in it and once on screen — difflib gives that block to the
        # earlier paragraph, leaving the later one with nothing anchored.
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:05,000\n"
            "Перша довга розповідь про подію яка тривала багато годин поспіль.\n\n"
            "2\n00:00:05,100 --> 00:00:09,000\nНехай Бог благословить вас.\n",
            encoding="utf-8",
        )
        old = (
            HEADER
            + "Перша довга розповідь про подію яка тривала багато годин поспіль.\n\n"
            + "Нехай Бог благословить вас.\n\n"
            + "Друга довга розповідь про зовсім іншу подію того самого дня.\n\n"
            + "Нехай Бог благословить вас.\n"
        )
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        # The reviewer edits the LAST paragraph — the zero-anchored twin.
        new = old[: old.rfind("Нехай Бог благословить вас.")] + "Нехай Бог благословить усіх вас.\n"
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))

        texts = [b["text"] for b in parse_srt(str(video / "uk.srt"))]
        assert "error" in result or "Нехай Бог благословить усіх вас." in texts, (
            f"an edit whose text is plainly on screen was silently dropped: {result} {texts}"
        )


class TestAClaimedBlockIsNotTheWrongBlock:
    """Tier 2 probes the named block and its two neighbours with `place()`.

    `place()` is claim-aware, so it answers -1 both for «this block does not
    hold the fragment» and for «it does, but an earlier island already took
    every occurrence». Reading the second as the first steps to the neighbour
    and writes the edit into a different sentence — silently, under a green
    check. Reproduced: an edit to «Ми казали про це слово.» landed in the
    unrelated, unedited «Вони думали про це слово.»
    """

    def test_an_edit_whose_place_is_claimed_fails_instead_of_moving_next_door(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:05,000\nМи казали про це слово. Дельта епсилон омікрон.\n\n"
            "2\n00:00:05,100 --> 00:00:09,000\nВони думали про це слово.\n",
            encoding="utf-8",
        )
        # The transcript carries «Дельта епсилон омікрон.» twice; the video
        # shows it once, merged into the same block as «Ми казали…». The
        # zero-anchored copy resolves first and claims the tail of that block.
        old = (
            HEADER + "Дельта епсилон омікрон.\n\nМи казали про це слово.\n\nДельта епсилон омікрон.\n\n"
            "Вони думали про це слово.\n\nАбзац лише в транскрипті.\n"
        )
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new = old.replace(
            "Дельта епсилон омікрон.\n\nМи казали про це слово.", "Дельта епсилон тау.\n\nМи казали, що це слово.", 1
        )
        new_path = talk / "new.txt"
        new_path.write_text(new, encoding="utf-8")

        before = [b["text"] for b in parse_srt(str(video / "uk.srt"))]
        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))

        assert "error" in result, "a claimed place is not evidence that the alignment named the wrong block"
        assert [b["text"] for b in parse_srt(str(video / "uk.srt"))] == before, (
            "nothing may be written when an edit cannot be placed"
        )


class TestAStraddlingChangeIsNotHuntedAcrossTheFile:
    """The tier-3 hunt widened to the whole file whenever the paragraph's own
    blocks held no match.

    A change that straddles a block boundary is exactly that case: no single
    block holds the fragment. Widening then finds a lone coincidental match
    somewhere else and rewrites an unrelated sentence — and the uniqueness
    guard cannot help, because the right block was never a candidate.
    """

    def test_a_change_across_a_block_boundary_fails_instead_of_matching_elsewhere(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:04,000\nМи зібралися сьогодні разом.\n\n"
            "2\n00:00:04,100 --> 00:00:07,000\nНехай Бог благословить вас\n\n"
            "3\n00:00:07,100 --> 00:00:10,000\nі подарує вам радість.\n\n"
            "4\n00:00:10,100 --> 00:00:14,000\nЯ прошу вас і повторюю це щодня.\n",
            encoding="utf-8",
        )
        # The blessing is cut across blocks 2 and 3, so the island «вас і по»
        # sits in neither. Block 4 holds those characters by coincidence.
        blessing = "Нехай Бог благословить вас і подарує вам радість."
        old = (
            HEADER + "Ми зібралися сьогодні разом.\n\n" + blessing + "\n\n" + blessing + "\n\n"
            "Я прошу вас і повторюю це щодня.\n"
        )
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new_path = talk / "new.txt"
        new_path.write_text(
            old.replace(blessing + "\n\nЯ прошу", "Нехай Бог благословить усіх і дарує вам радість.\n\nЯ прошу", 1),
            encoding="utf-8",
        )

        before = [b["text"] for b in parse_srt(str(video / "uk.srt"))]
        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))

        assert "error" in result, "a fragment in none of the paragraph's own blocks must not be hunted file-wide"
        assert [b["text"] for b in parse_srt(str(video / "uk.srt"))] == before, (
            "«Я прошу вас і повторюю це щодня.» was never edited and must not change"
        )


class TestOnScreenIsJudgedOnWordsNotTypography:
    """Whether a video carries a paragraph is decided by comparing its text
    with the screen.

    An exact substring test answers «never heard of it» for 13 real corpus
    paragraphs that differ from the subtitles only by a comma, a capital or a
    transliteration variant — among them 1999-11-07_Diwali-Puja P115/P127/P130
    and the mantra lines of 1982-08-01_Adi-Shakti-puja. Every one of those is a
    human edit dropped under a green check. The comparison therefore folds
    case, punctuation and typography away, and joins the blocks, because the
    paragraph is cut across several of them.
    """

    def test_a_paragraph_the_subtitles_punctuate_differently_is_still_synced(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        # The blessing reached the screen without its comma and capitals, and
        # cut across two blocks. Not one of its words matches the transcript's
        # in the first block, so nothing anchors it.
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:05,000\n"
            "Перша довга розповідь про подію яка тривала багато годин поспіль.\n\n"
            "2\n00:00:05,100 --> 00:00:08,000\nнехай бог благословить вас\n\n"
            "3\n00:00:08,100 --> 00:00:11,000\nі подарує велику радість\n",
            encoding="utf-8",
        )
        blessing = "Нехай Бог благословить вас, і подарує велику радість."
        old = (
            HEADER
            + "Перша довга розповідь про подію яка тривала багато годин поспіль.\n\n"
            + blessing
            + "\n\nДруга довга розповідь про зовсім іншу подію того самого дня.\n\n"
            + blessing
            + "\n"
        )
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new_path = talk / "new.txt"
        # Edit the LAST copy — difflib gives the anchors to the earlier one.
        new_path.write_text(
            old[: old.rindex(blessing)] + "Нехай Бог благословить вас, і подарує велику радощі.\n",
            encoding="utf-8",
        )

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))

        assert "error" not in result, result.get("error")
        texts = [b["text"] for b in parse_srt(str(video / "uk.srt"))]
        assert texts[2] == "і подарує велику радощі", "the edit belongs to the block that carries the changed words"
        assert texts[0].startswith("Перша довга розповідь"), "no other block may change"
        assert texts[1] == "нехай бог благословить вас"


class TestADeletionLeavesNoStrayWhitespace:
    """Removing words from a paragraph must not leave their spaces on screen.

    An island covers the words that changed, never the whitespace around them
    — that is what keeps a fragment inside one block. A pure deletion then
    splices out the words and leaves the space that joined them to their
    neighbours: a blank at the block's edge, or two in a row in the middle.
    The paragraph the edit came from has neither, so the block and its own
    transcript disagree, and the derived videos inherit the blank too.

    Real shape: PR #962, «будь ласка, бо це…» → «бо це…» at a block's start and
    «Краще [потрібно] усвідомити» → «Краще усвідомити» in the middle of one.
    """

    @staticmethod
    def _sync(tmp_path, block_text, old_para, new_para):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(f"1\n00:00:01,000 --> 00:00:05,000\n{block_text}\n", encoding="utf-8")
        (talk / "transcript_uk_old.txt").write_text(HEADER + old_para + "\n", encoding="utf-8")
        (talk / "transcript_uk.txt").write_text(HEADER + old_para + "\n", encoding="utf-8")
        new_path = talk / "new.txt"
        new_path.write_text(HEADER + new_para + "\n", encoding="utf-8")
        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))
        assert "error" not in result, result.get("error")
        return parse_srt(str(video / "uk.srt"))[0]["text"]

    def test_a_deletion_at_the_start_of_a_block_leaves_no_leading_space(self, tmp_path):
        text = self._sync(
            tmp_path,
            "будь ласка, бо це дуже інтенсивний процес.",
            "Він не повинен фотографувати, будь ласка, бо це дуже інтенсивний процес.",
            "Він не повинен фотографувати, бо це дуже інтенсивний процес.",
        )
        assert text == "бо це дуже інтенсивний процес."

    def test_a_deletion_inside_a_block_leaves_one_space_not_two(self, tmp_path):
        text = self._sync(
            tmp_path,
            "Краще [потрібно] усвідомити і побачити.",
            "Тож навіщо критикувати? Краще [потрібно] усвідомити і побачити.",
            "Тож навіщо критикувати? Краще усвідомити і побачити.",
        )
        assert text == "Краще усвідомити і побачити."

    def test_a_deletion_at_the_end_of_a_block_leaves_no_trailing_space(self, tmp_path):
        text = self._sync(
            tmp_path,
            "Тож навіщо критикувати наших ближніх [потім]",
            "Тож навіщо критикувати наших ближніх [потім] і що з того?",
            "Тож навіщо критикувати наших ближніх і що з того?",
        )
        assert text == "Тож навіщо критикувати наших ближніх"

    def test_a_replacement_is_left_exactly_as_the_paragraph_has_it(self, tmp_path):
        text = self._sync(
            tmp_path,
            "Ви ж не судді, призначені судом.",
            "Не судіть інших. Ви ж не судді, призначені судом.",
            "Не судіть інших. Ви ж не судді, яких призначили.",
        )
        assert text == "Ви ж не судді, яких призначили."


class TestReParagraphingIsNotAnEdit:
    """A transcript whose paragraphs were re-cut, and nothing else.

    Two corpus transcripts reached the repo as a single crushed paragraph,
    from an extractor that dropped the source's line breaks. Restoring them
    changes the paragraph count and not one word — but the count guard fires
    first and calls it "need full rebuild", so a formatting repair could not
    be committed at all.

    The reverse direction already knows this shape: a `replace` group whose
    two sides join to the same text is pure re-blocking, and the transcript
    needs no change. Say the same thing here.
    """

    @staticmethod
    def _talk(tmp_path, paragraphs):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:05,000\nПерше речення першого абзацу.\n\n"
            "2\n00:00:05,100 --> 00:00:09,000\nДруге речення першого абзацу.\n\n"
            "3\n00:00:09,100 --> 00:00:13,000\nЄдине речення другого абзацу.\n",
            encoding="utf-8",
        )
        (talk / "transcript_uk.txt").write_text(HEADER + "\n\n".join(paragraphs) + "\n", encoding="utf-8")
        return talk

    CRUSHED = ["Перше речення першого абзацу. Друге речення першого абзацу. Єдине речення другого абзацу."]
    RESTORED = [
        "Перше речення першого абзацу. Друге речення першого абзацу.",
        "Єдине речення другого абзацу.",
    ]

    def test_restoring_the_paragraphs_is_a_no_op_not_a_failure(self, tmp_path):
        talk = self._talk(tmp_path, self.CRUSHED)
        old = talk / "old.txt"
        old.write_text((talk / "transcript_uk.txt").read_text(encoding="utf-8"), encoding="utf-8")
        new = talk / "new.txt"
        new.write_text(HEADER + "\n\n".join(self.RESTORED) + "\n", encoding="utf-8")
        before = (talk / "Video" / "final" / "uk.srt").read_text(encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(old), str(new))

        assert "error" not in result, result.get("error")
        assert result["changed"] == 0, "no word changed, so there is nothing to sync"
        assert (talk / "Video" / "final" / "uk.srt").read_text(encoding="utf-8") == before

    def test_a_paragraph_count_change_that_also_edits_text_still_fails(self, tmp_path):
        """The guard is still needed: a restructured transcript cannot be
        diffed paragraph by paragraph, and the block cut has to be rebuilt."""
        talk = self._talk(tmp_path, self.CRUSHED)
        old = talk / "old.txt"
        old.write_text((talk / "transcript_uk.txt").read_text(encoding="utf-8"), encoding="utf-8")
        edited = [self.RESTORED[0].replace("Перше", "Змінене"), self.RESTORED[1]]
        new = talk / "new.txt"
        new.write_text(HEADER + "\n\n".join(edited) + "\n", encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(old), str(new))

        assert "error" in result
        assert "Paragraph count changed" in result["error"]


LATIN_A, CYRILLIC_A = chr(0x61), chr(0x430)
LATIN_O, CYRILLIC_O = chr(0x4F), chr(0x41E)
LATIN_E, CYRILLIC_E = chr(0x65), chr(0x435)


class TestAShortWordOpeningABlock:
    """A word of one or two characters is too short to locate by itself, so
    its island takes a neighbouring word as context — and the word BEFORE it
    sits in another block whenever the short word opens one. A third of the
    corpus's blocks open that way («і», «а», «в», «не»).

    A fragment lying across the boundary exists in no block, and searching
    the neighbours for it finds only coincidences: a lone «, і» in the
    previous block takes an edit meant for the next one. So the context comes
    from the word's own block, and such an edit is written only where the
    word itself was placed — it is never searched for.
    """

    @staticmethod
    def _carry(old_para: str, new_para: str, block_texts: list[str]) -> tuple[list[str], str | None]:
        blocks = [
            {"idx": i + 1, "text": text, "start_ms": i * 1000, "end_ms": i * 1000 + 900}
            for i, text in enumerate(block_texts)
        ]
        edits, err = _resolve_edits([old_para], [new_para], [0], blocks)
        if err is None:
            err = _apply_edits(edits)
        return [b["text"] for b in blocks], (err or {}).get("error")

    @pytest.mark.parametrize(
        ("old", "new", "before", "after"),
        [
            pytest.param(
                f"Вони прийшли додому, {LATIN_A} потім пішли далі до річки.",
                f"Вони прийшли додому, {CYRILLIC_A} потім пішли далі до річки.",
                ["Вони прийшли додому,", f"{LATIN_A} потім пішли далі до річки."],
                ["Вони прийшли додому,", f"{CYRILLIC_A} потім пішли далі до річки."],
                id="latin-a-conjunction",
            ),
            pytest.param(
                f"І вони сказали: «{LATIN_O} Мати, благослови нас».",
                f"І вони сказали: «{CYRILLIC_O} Мати, благослови нас».",
                ["І вони сказали:", f"«{LATIN_O} Мати, благослови нас»."],
                ["І вони сказали:", f"«{CYRILLIC_O} Мати, благослови нас»."],
                id="latin-o-opening-a-quotation",
            ),
            pytest.param(
                f"Ви кажете: «Так», н{LATIN_E} знаючи чому.",
                f"Ви кажете: «Так», н{CYRILLIC_E} знаючи чому.",
                ["Ви кажете: «Так»,", f"н{LATIN_E} знаючи чому."],
                ["Ви кажете: «Так»,", f"н{CYRILLIC_E} знаючи чому."],
                id="latin-e-inside-a-two-letter-word",
            ),
            pytest.param(
                f"Початок тут. Вони прийшли додому, {LATIN_A} потім пішли далі до річки.",
                f"Початок тут. Вони прийшли додому, {CYRILLIC_A} потім пішли далі до річки.",
                ["Початок тут!", "Вони прийшли додому,", f"{LATIN_A} потім пішли далі до річки."],
                ["Початок тут!", "Вони прийшли додому,", f"{CYRILLIC_A} потім пішли далі до річки."],
                id="subtitles-punctuated-differently-elsewhere",
            ),
            pytest.param(
                "Я хотіла б мати такого! І Вона безгрішна.",
                "Я хотіла б мати такого! Й Вона безгрішна.",
                ["Я хотіла б мати такого!", "(сміх) І Вона безгрішна."],
                ["Я хотіла б мати такого!", "(сміх) Й Вона безгрішна."],
                id="a-remark-only-the-screen-shows-stands-before-the-word",
            ),
        ],
    )
    def test_the_correction_lands_in_the_block_the_word_opens(self, old, new, before, after):
        texts, error = self._carry(old, new, before)

        assert error is None, error
        assert texts == after

    @given(data=st.data())
    @settings(max_examples=300, deadline=None)
    def test_one_changed_word_changes_the_block_that_holds_it_and_no_other(self, data):
        sizes = data.draw(st.lists(st.integers(2, 5), min_size=1, max_size=6), label="words per block")
        vocabulary = st.sampled_from(["і", "а", "в", "не", "це", "що", "він", "сів,", "пішов", "додому,", "потім"])
        words = data.draw(st.lists(vocabulary, min_size=sum(sizes), max_size=sum(sizes)), label="words")
        at = data.draw(st.integers(0, len(words) - 1), label="changed word")
        changed = [*words[:at], data.draw(st.sampled_from(["ґ", "ґанок"]), label="new word"), *words[at + 1 :]]
        # A run of one repeated word can be diffed as an insertion here and a
        # deletion there; only an edit that reads as one replacement has one
        # right block.
        differences = [
            op for op in difflib.SequenceMatcher(None, words, changed, autojunk=False).get_opcodes() if op[0] != "equal"
        ]
        assume(differences == [("replace", at, at + 1, at, at + 1)])
        cuts = [sum(sizes[:i]) for i in range(len(sizes) + 1)]

        texts, error = self._carry(
            " ".join(words), " ".join(changed), [" ".join(words[a:b]) for a, b in pairwise(cuts)]
        )

        assert error is None, error
        assert texts == [" ".join(changed[a:b]) for a, b in pairwise(cuts)]

    def test_a_short_word_removed_from_the_head_of_a_block_takes_its_space_with_it(self):
        texts, error = self._carry(
            "Вони прийшли додому, а потім пішли далі.",
            "Вони прийшли додому, потім пішли далі.",
            ["Вони прийшли додому,", "а потім пішли далі."],
        )

        assert error is None, error
        assert texts == ["Вони прийшли додому,", "потім пішли далі."]

    def test_a_twin_of_the_boundary_in_the_previous_block_does_not_take_the_edit(self):
        texts, error = self._carry(
            "Він прийшов, і сів, і пішов додому.",
            "Він прийшов, і сів, й пішов додому.",
            ["Він прийшов, і сів,", "і пішов додому."],
        )

        assert error is None, error
        assert texts == ["Він прийшов, і сів,", "й пішов додому."]

    def test_of_two_blocks_opening_alike_only_the_edited_one_changes(self):
        texts, error = self._carry(
            f"Спершу ви просите, {LATIN_A} потім чекаєте, {LATIN_A} потім кажете.",
            f"Спершу ви просите, {LATIN_A} потім чекаєте, {CYRILLIC_A} потім кажете.",
            ["Спершу ви просите,", f"{LATIN_A} потім чекаєте,", f"{LATIN_A} потім кажете."],
        )

        assert error is None, error
        assert texts == ["Спершу ви просите,", f"{LATIN_A} потім чекаєте,", f"{CYRILLIC_A} потім кажете."]

    def test_every_block_opening_word_of_a_paragraph_is_corrected(self):
        texts, error = self._carry(
            f"Спершу ви просите, {LATIN_A} потім чекаєте, {LATIN_A} потім кажете.",
            f"Спершу ви просите, {CYRILLIC_A} потім чекаєте, {CYRILLIC_A} потім кажете.",
            ["Спершу ви просите,", f"{LATIN_A} потім чекаєте,", f"{LATIN_A} потім кажете."],
        )

        assert error is None, error
        assert texts == ["Спершу ви просите,", f"{CYRILLIC_A} потім чекаєте,", f"{CYRILLIC_A} потім кажете."]

    def test_a_sentence_the_video_leaves_out_does_not_stop_the_correction(self, tmp_path):
        talk = tmp_path / "talks" / "test"
        video = talk / "Video" / "final"
        video.mkdir(parents=True)
        (video / "uk.srt").write_text(
            "1\n00:00:01,000 --> 00:00:04,000\nВони прийшли додому,\n\n"
            f"2\n00:00:04,100 --> 00:00:08,000\n{LATIN_A} потім пішли далі до річки.\n",
            encoding="utf-8",
        )
        old = HEADER + f"Цього речення на екрані немає. Вони прийшли додому, {LATIN_A} потім пішли далі до річки.\n"
        (talk / "transcript_uk_old.txt").write_text(old, encoding="utf-8")
        new_path = talk / "new.txt"
        new_path.write_text(old.replace(f", {LATIN_A} потім", f", {CYRILLIC_A} потім"), encoding="utf-8")

        result = sync_transcript(str(talk), "Video", str(talk / "transcript_uk_old.txt"), str(new_path))

        assert "error" not in result, result.get("error")
        blocks = parse_srt(str(video / "uk.srt"))
        assert [b["text"] for b in blocks] == ["Вони прийшли додому,", f"{CYRILLIC_A} потім пішли далі до річки."]
        assert [(b["start_ms"], b["end_ms"]) for b in blocks] == [(1000, 4000), (4100, 8000)]

    @pytest.mark.parametrize(
        ("old", "new", "blocks"),
        [
            pytest.param(
                f"Вони прийшли додому, {LATIN_A} потім пішли далі.",
                f"Вони прийшли додому; {CYRILLIC_A} потім пішли далі.",
                ["Вони прийшли додому,", f"{LATIN_A} потім пішли далі."],
                id="the-edit-itself-is-on-both-sides-of-the-boundary",
            ),
            pytest.param(
                f"Вони прийшли додому, {LATIN_A} потім пішли далі до річки.",
                f"Вони прийшли додому, {CYRILLIC_A} потім пішли далі до річки.",
                ["Вони прийшли додому,", LATIN_A, "потім пішли далі до річки."],
                id="the-word-is-a-block-by-itself",
            ),
            pytest.param(
                f"Слухайте уважно, {LATIN_A} потім кажіть.",
                f"Слухайте уважно, {CYRILLIC_A} потім кажіть.",
                ["Слухайте пильно,", f"{LATIN_A} потім мовчіть.", f"{LATIN_A} потім кажіть!"],
                id="two-blocks-open-alike-and-the-word-before-is-not-on-screen",
            ),
            pytest.param(
                f"Вони прийшли додому, {LATIN_A} потім пішли. Вони прийшли додому, {LATIN_A} потім пішли.",
                f"Вони прийшли додому, {LATIN_A} потім пішли. Вони прийшли додому, {CYRILLIC_A} потім пішли.",
                ["Вони прийшли додому,", f"{LATIN_A} потім пішли."],
                id="the-sentence-is-said-twice-and-shown-once",
            ),
            pytest.param(
                "Ми йшли і прийшли додому, і потім сіли.",
                "Ми йшли і прийшли додому, й потім сіли.",
                ["Ми йшли і прийшли додому,", "і – потім сіли."],
                id="the-block-reads-differently-after-the-word-and-a-neighbour-holds-a-twin",
            ),
        ],
    )
    def test_a_place_that_is_not_certain_is_refused_and_nothing_is_written(self, old, new, blocks):
        texts, error = self._carry(old, new, blocks)

        assert error is not None
        assert texts == blocks

    def test_the_island_takes_its_context_from_the_block_the_word_opens(self):
        old = f"Вони прийшли додому, {LATIN_A} потім пішли."
        new = f"Вони прийшли додому, {CYRILLIC_A} потім пішли."

        islands = find_diff_islands(old, new, word_blocks=[0, 0, 0, 1, 1, 1])

        assert islands == [(f"{LATIN_A} п", f"{CYRILLIC_A} п", old.index(f"{LATIN_A} потім"))]

    @pytest.mark.parametrize(
        "word_blocks",
        [
            pytest.param([0, 0, None, 1, 1, 1], id="the-word-before-is-in-no-known-block"),
            pytest.param([0, 0, 0, None, 1, 1], id="the-word-itself-is-in-no-known-block"),
            pytest.param([0, 0, 0, 1, None, 1], id="the-word-after-is-in-no-known-block"),
            pytest.param([0, 0, 0, 1, 2, 2], id="the-word-after-opens-another-block"),
            pytest.param([0, 0, 0, 0, 0, 0], id="the-word-does-not-open-a-block"),
        ],
    )
    def test_the_island_grows_as_usual_unless_both_neighbours_are_placed(self, word_blocks):
        old = f"Вони прийшли додому, {LATIN_A} потім пішли."
        new = f"Вони прийшли додому, {CYRILLIC_A} потім пішли."

        assert find_diff_islands(old, new, word_blocks=word_blocks) == find_diff_islands(old, new)
