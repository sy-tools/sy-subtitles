"""Sync transcript_uk.txt text edits into existing uk.srt.

Applies text changes from a transcript diff directly to SRT blocks
via difflib fragment matching.  This approach works regardless of
whether the SRT block structure matches prepare_blocks output (e.g.
whisper-built SRTs that combine sentences differently).

When a replacement pushes a block over MAX_CPL, returns an error —
the caller should fall back to the full pipeline, which rebuilds
timing from whisper.

Usage:
    python -m tools.sync_transcript_to_srt \
        --talk-dir talks/TALK --video-slug VIDEO \
        --old-transcript OLD --new-transcript NEW
"""

import argparse
import difflib
import re
import sys
import unicodedata
from pathlib import Path

from .slice_paragraphs import SliceMapMissing, own_paragraphs, recorded_paragraph_count
from .srt_utils import parse_srt, write_srt
from .sync_common import find_diff_islands
from .text_segmentation import (
    MAX_CPL,
    build_blocks_from_paragraphs,
    global_omit_phrases,
    load_transcript,
    talk_omit_phrases,
)


def prepare_blocks(paragraphs: list) -> list:
    """Split paragraphs into subtitle-sized blocks (<=84 CPL).

    Thin wrapper around text_segmentation.build_blocks_from_paragraphs — the
    canonical implementation shared with build_map.prepare_uk_blocks.
    """
    return build_blocks_from_paragraphs(paragraphs)


def find_paragraph_blocks(srt_blocks: list, para_blocks: list) -> list | None:
    """Find SRT block indices matching paragraph blocks by sequential text."""
    if not para_blocks or not srt_blocks:
        return None
    target = [b["text"] for b in para_blocks]
    for start in range(len(srt_blocks) - len(target) + 1):
        if all(srt_blocks[start + j]["text"] == target[j] for j in range(len(target))):
            return list(range(start, start + len(target)))
    return None


_AMBIGUOUS = -2


def _locate_fragment(old_paras: list, p_idx: int, frag_lo: int, frag_hi: int, srt_blocks: list) -> tuple | None:
    """(block_index, char_offset) of paragraph p_idx's fragment [frag_lo, frag_hi).

    Maps by word-stream position: transcript paragraphs and SRT blocks carry
    the same words in the same order even when segmented differently
    (whisper-built SRTs combine sentences prepare_blocks would split).
    Returns None when the streams have drifted or the fragment straddles a
    block boundary — the caller must then fall back to a stricter search.
    """
    para_words = [list(re.finditer(r"\S+", p)) for p in old_paras]
    block_words = [list(re.finditer(r"\S+", b["text"])) for b in srt_blocks]
    if [m.group() for ms in para_words for m in ms] != [m.group() for ms in block_words for m in ms]:
        return None

    words = para_words[p_idx]
    if not words:
        return None
    touched = [k for k, m in enumerate(words) if m.start() < frag_hi and m.end() > frag_lo]
    if not touched:  # whitespace-only fragment: anchor to the next word
        touched = [k for k, m in enumerate(words) if m.start() >= frag_lo][:1] or [len(words) - 1]

    w0 = sum(len(ms) for ms in para_words[:p_idx])
    g_lo, g_hi = w0 + touched[0], w0 + touched[-1]

    pos = 0
    for ms, block in zip(block_words, srt_blocks, strict=True):
        if pos <= g_lo and g_hi < pos + len(ms):
            anchor = ms[g_lo - pos]
            offset = anchor.start() + (frag_lo - words[touched[0]].start())
            return block, offset
        pos += len(ms)
    return None  # fragment straddles a block boundary


def _align_transcript_to_blocks(old_paras: list[str], srt_blocks: list) -> dict:
    """Map the transcript's words onto the SRT's, tolerating drift.

    _locate_fragment needs the two word streams to be equal, and in most talks
    they are not: an en-srt build legitimately leaves transcript-only content
    off the screen, and older talks carry punctuation edits made on one side
    only. Aligning the streams with difflib keeps every word the two still
    share, which is enough to say which block a transcript word ended up in.

    Returns a dict with `starts` (global word index where each paragraph
    begins), `words` (each paragraph's word matches), `word_block` (global
    word index -> block index, for matched words only) and `word_char`
    (global word index -> that word's start offset inside its block).
    """
    para_words = [list(re.finditer(r"\S+", para)) for para in old_paras]
    starts, total = [], 0
    for words in para_words:
        starts.append(total)
        total += len(words)

    block_of: list[int] = []
    char_of: list[int] = []
    block_words: list[str] = []
    for bi, block in enumerate(srt_blocks):
        for m in re.finditer(r"\S+", block["text"]):
            block_words.append(m.group())
            block_of.append(bi)
            char_of.append(m.start())

    flat = [m.group() for words in para_words for m in words]
    word_block: dict[int, int] = {}
    word_char: dict[int, int] = {}
    if flat and block_words:
        matcher = difflib.SequenceMatcher(None, flat, block_words, autojunk=False)
        for a, b, size in matcher.get_matching_blocks():
            for k in range(size):
                word_block[a + k] = block_of[b + k]
                word_char[a + k] = char_of[b + k]
    return {"starts": starts, "words": para_words, "word_block": word_block, "word_char": word_char}


def _offset_by_alignment(align: dict, p_idx: int, frag_lo: int, frag_hi: int, block_index: int) -> int | None:
    """Where in block `block_index` the fragment should start, or None.

    Measured from the nearest word the alignment matched into that block, so
    a fragment the block holds more than once — a common stem, « і » — lands
    on the occurrence that was edited, not on the first one. The caller must
    still check the text actually sits there.
    """
    words = align["words"][p_idx]
    if not words:
        return None
    touched = [k for k, m in enumerate(words) if m.start() < frag_hi and m.end() > frag_lo]
    centre = touched[0] if touched else 0
    start = align["starts"][p_idx]
    for step in range(len(words)):
        for k in (centre - step, centre + step):
            g = start + k
            if 0 <= k < len(words) and align["word_block"].get(g) == block_index:
                return align["word_char"][g] + (frag_lo - words[k].start())
    return None


def _locate_by_alignment(align: dict, p_idx: int, frag_lo: int, frag_hi: int) -> int | None:
    """Block index the fragment most likely sits in, or None.

    The fragment's own words are usually the ones that changed, so they are
    exactly the words difflib could not match. The nearest matched word on
    either side — searched within the paragraph, never across it — is the
    anchor.
    """
    words = align["words"][p_idx]
    if not words:
        return None
    touched = [k for k, m in enumerate(words) if m.start() < frag_hi and m.end() > frag_lo]
    centre = touched[0] if touched else 0
    start = align["starts"][p_idx]
    for step in range(len(words)):
        for k in (centre - step, centre + step):
            if 0 <= k < len(words) and (start + k) in align["word_block"]:
                return align["word_block"][start + k]
    return None


# Typographic variants that mean the same character: the transcript and the
# subtitles are edited separately, so one side may carry the plain form.
_TYPO_VARIANTS = str.maketrans(
    {
        "\u2019": "'",
        "\u2018": "'",
        "\u201c": '"',
        "\u201d": '"',
        "\u00ab": '"',
        "\u00bb": '"',
        "\u2014": "-",
        "\u2013": "-",
        "\u2011": "-",
        "\u2026": ".",
        "\u00a0": " ",
    }
)


def _fold(text: str) -> str:
    """Case-, punctuation- and spacing-insensitive form of `text`."""
    out: list[str] = []
    for ch in text.translate(_TYPO_VARIANTS):
        if unicodedata.category(ch).startswith("P"):
            continue
        if ch.isspace():
            if out and out[-1] != " ":
                out.append(" ")
            continue
        out.append(ch.casefold())
    return "".join(out).strip()


def _fold_blocks(srt_blocks: list) -> tuple[str, list[int]]:
    """The blocks as one folded stream, plus the owning block of each char."""
    chars: list[str] = []
    owner: list[int] = []
    for bi, block in enumerate(srt_blocks):
        for ch in block["text"].translate(_TYPO_VARIANTS):
            if unicodedata.category(ch).startswith("P"):
                continue
            if ch.isspace():
                if chars and chars[-1] != " ":
                    chars.append(" ")
                    owner.append(bi)
                continue
            for folded in ch.casefold():
                chars.append(folded)
                owner.append(bi)
        # A block boundary is a word boundary on screen.
        if chars and chars[-1] != " ":
            chars.append(" ")
            owner.append(bi)
    return "".join(chars), owner


def _on_screen_spans(para: str, folded: str, owner: list[int]) -> list[tuple[int, int]]:
    """Block ranges [lo, hi) where this paragraph's text appears on screen.

    Empty when the video does not carry the paragraph at all — which is the
    difference between a paragraph another video carries and one whose
    alignment merely lost a coin toss to an identical twin.

    Compared with case, punctuation and typography folded away: an exact
    substring test misses paragraphs that differ on screen only by a comma, a
    capital or a transliteration variant, silently dropping their edits.
    """
    needle = _fold(para)
    if not needle:
        return []
    spans: list[tuple[int, int]] = []
    at = folded.find(needle)
    while at != -1:
        spans.append((owner[at], owner[at + len(needle) - 1] + 1))
        at = folded.find(needle, at + 1)
    return spans


def _paragraph_block_range(align: dict, p_idx: int) -> tuple[int, int] | None:
    """Block range [lo, hi) carrying paragraph `p_idx`'s matched words."""
    start, count = align["starts"][p_idx], len(align["words"][p_idx])
    hits = [align["word_block"][start + k] for k in range(count) if (start + k) in align["word_block"]]
    return (min(hits), max(hits) + 1) if hits else None


def _paragraph_word_blocks(align: dict, p_idx: int) -> list[int | None]:
    """The block each word of paragraph `p_idx` was matched into, None if unmatched."""
    start = align["starts"][p_idx]
    return [align["word_block"].get(start + k) for k in range(len(align["words"][p_idx]))]


def _locate_in_place(
    old_paras: list, align: dict, p_idx: int, frag_lo: int, old_frag: str, srt_blocks: list
) -> tuple | None:
    """(block, offset) where the fragment's own first word sits, or None
    unless the block reads exactly so there.

    The word's position decides alone — its count in the stream when the two
    streams agree, the subtitle word the alignment matched it to when they
    have drifted. The text is compared at that position and never searched
    for: three characters recur inside a block and in its neighbours.
    """
    loc = _locate_fragment(old_paras, p_idx, frag_lo, frag_lo + len(old_frag), srt_blocks)
    if loc is None:
        words = align["words"][p_idx]
        first = next(k for k, m in enumerate(words) if m.end() > frag_lo)
        g = align["starts"][p_idx] + first
        if g not in align["word_block"]:
            return None
        loc = srt_blocks[align["word_block"][g]], align["word_char"][g] + (frag_lo - words[first].start())
    block, offset = loc
    if offset < 0 or block["text"][offset : offset + len(old_frag)] != old_frag:
        return None
    return loc


def _resolve_edits(
    old_paras: list[str],
    new_paras: list[str],
    changed_paras: list[int],
    srt_blocks: list,
) -> tuple[list[dict], dict | None]:
    """Pin every island of every changed paragraph to a block and offset.

    Pure: runs against the pristine blocks and mutates nothing. Resolving
    everything before applying anything is what makes several edits in one
    paragraph safe — an applied edit would desync the word streams and shift
    the offsets that later islands were measured against.

    Returns (edits, error). An island that cannot be placed, or that could go
    in more than one block, is an error — never a first-match guess: duplicate
    block texts are common in the corpus.
    """
    edits: list[dict] = []
    # Where the next lookup inside a given block may start: without this every
    # island searching for the same fragment resolves to the first occurrence.
    claimed: dict[int, int] = {}
    index_of = {id(b): i for i, b in enumerate(srt_blocks)}

    def place(block: dict) -> int:
        """Offset of this island inside `block`; -1 if absent, _AMBIGUOUS if
        the block holds it more than once and the alignment cannot say which."""
        text, lo = block["text"], claimed.get(id(block), 0)
        expected = _offset_by_alignment(align, p_idx, frag_lo, frag_lo + len(old_frag), index_of[id(block)])
        if expected is not None and expected >= lo and text[expected : expected + len(old_frag)] == old_frag:
            return expected
        first = text.find(old_frag, lo)
        if first != -1 and text.find(old_frag, first + 1) != -1:
            return _AMBIGUOUS
        return first

    def ambiguous() -> dict:
        return {
            "error": (
                f"P{p_idx + 1}: «{old_frag[:60]}» occurs more than once in its block and no anchor "
                "says which — run the full subtitle pipeline to rebuild"
            )
        }

    align = _align_transcript_to_blocks(old_paras, srt_blocks)
    folded_blocks: tuple[str, list[int]] | None = None
    for p_idx in changed_paras:
        grown_as_usual = find_diff_islands(old_paras[p_idx], new_paras[p_idx])
        islands = find_diff_islands(
            old_paras[p_idx], new_paras[p_idx], word_blocks=_paragraph_word_blocks(align, p_idx)
        )
        if any(not old_frag for old_frag, _, _ in islands):
            return [], {
                "error": f"P{p_idx + 1}: cannot determine changed text — run the full subtitle pipeline to rebuild"
            }
        for (old_frag, new_frag, frag_lo), as_usual in zip(islands, grown_as_usual, strict=True):
            if (old_frag, new_frag, frag_lo) != as_usual:
                # The two differ only for a short word that opens its block.
                # The tiers below go on to search the neighbouring blocks, and
                # three characters are found there by coincidence often enough
                # to take the edit.
                loc = _locate_in_place(old_paras, align, p_idx, frag_lo, old_frag, srt_blocks)
                if loc is None or loc[1] < claimed.get(id(loc[0]), 0):
                    return [], {
                        "error": (
                            f"P{p_idx + 1}: «{old_frag[:60]}» opens a subtitle block, and the block does not "
                            "read so at that word's own place — run the full subtitle pipeline to rebuild"
                        )
                    }
                block, offset = loc
                claimed[id(block)] = offset + len(old_frag)
                edits.append({"block": block, "offset": offset, "old": old_frag, "new": new_frag, "p_idx": p_idx})
                continue
            loc = _locate_fragment(old_paras, p_idx, frag_lo, frag_lo + len(old_frag), srt_blocks)
            block = offset = None
            if loc is not None:
                block, offset = loc
                if block["text"][offset : offset + len(old_frag)] != old_frag:
                    # Offset arithmetic thrown off by whitespace variance —
                    # still the right block.
                    offset = place(block)
                    if offset == _AMBIGUOUS:
                        return [], ambiguous()
                    if offset == -1:
                        block = None
            if block is None:
                # Second tier: the drift-tolerant alignment names one block.
                bi = _locate_by_alignment(align, p_idx, frag_lo, frag_lo + len(old_frag))
                if bi is not None:
                    for cand in (bi, bi - 1, bi + 1):
                        if not 0 <= cand < len(srt_blocks):
                            continue
                        offset = place(srt_blocks[cand])
                        if offset == _AMBIGUOUS:
                            return [], ambiguous()
                        if offset != -1:
                            block = srt_blocks[cand]
                            break
                        if old_frag in srt_blocks[cand]["text"]:
                            # Every occurrence is claimed by an earlier island;
                            # stepping to the neighbour would write this edit
                            # into a different sentence.
                            return [], {
                                "error": (
                                    f"P{p_idx + 1}: «{old_frag[:60]}» has no unclaimed place in the block "
                                    "the alignment names — run the full subtitle pipeline to rebuild"
                                )
                            }
                    else:
                        offset = None
            if block is None:
                # Third tier: the paragraph's own blocks, then the whole file.
                # Uniqueness is the only guard left, so anything that appears
                # twice is refused rather than guessed at. The on-screen span
                # is preferred; the anchored range covers only matched words,
                # so it is widened by a block on each side.
                anchored = _paragraph_block_range(align, p_idx)
                spans = []
                if align["word_block"]:
                    if folded_blocks is None:
                        folded_blocks = _fold_blocks(srt_blocks)
                    spans = _on_screen_spans(old_paras[p_idx], *folded_blocks)
                if len(spans) == 1:
                    scope = spans[0]
                elif anchored is not None:
                    scope = (max(0, anchored[0] - 1), min(len(srt_blocks), anchored[1] + 1))
                elif not align["word_block"]:
                    scope = None
                elif not spans:
                    # No word anchored AND the text is nowhere on screen: the
                    # video does not carry this paragraph (e.g. an `independent`
                    # video), and hunting the file would hit a coincidence.
                    # Zero anchors alone are not enough: difflib matches
                    # monotonically, so a repeated paragraph's words go to the
                    # earlier copy while this one is plainly on screen.
                    continue
                else:
                    return [], {
                        "error": (
                            f"P{p_idx + 1}: this paragraph appears {len(spans)} times on this video and "
                            "none of its words anchored, so which copy the edit belongs to is a guess — "
                            "run the full subtitle pipeline to rebuild"
                        )
                    }
                if scope is not None:
                    # Never widened to the file: an island straddling a block
                    # boundary would then become a unique hit in an unrelated
                    # sentence.
                    hits = [b for b in srt_blocks[scope[0] : scope[1]] if old_frag in b["text"]]
                    if not hits:
                        return [], {
                            "error": (
                                f"P{p_idx + 1}: «{old_frag[:60]}» is in no single block of this paragraph — "
                                "the change straddles a block boundary. Run the full subtitle pipeline to rebuild"
                            )
                        }
                else:
                    hits = [b for b in srt_blocks if old_frag in b["text"]]
                    if not hits:
                        return [], {"error": f"P{p_idx + 1}: cannot find «{old_frag[:60]}» in SRT blocks"}
                if len(hits) > 1:
                    return [], {
                        "error": (
                            f"P{p_idx + 1}: «{old_frag[:60]}» is ambiguous ({len(hits)} blocks) — "
                            "run the full subtitle pipeline to rebuild"
                        )
                    }
                block, offset = hits[0], place(hits[0])
                if offset == _AMBIGUOUS:
                    return [], ambiguous()
                if offset == -1:
                    # The fragment sits only before what an earlier island
                    # claimed; splicing at -1 would write garbage.
                    return [], {
                        "error": (
                            f"P{p_idx + 1}: «{old_frag[:60]}» has no unclaimed place in its block — "
                            "run the full subtitle pipeline to rebuild"
                        )
                    }
            claimed[id(block)] = offset + len(old_frag)
            edits.append({"block": block, "offset": offset, "old": old_frag, "new": new_frag, "p_idx": p_idx})
    places = {(id(e["block"]), e["offset"]) for e in edits}
    if len(places) != len(edits):
        return [], {
            "error": "two edits resolved to the same place in one block — run the full subtitle pipeline to rebuild"
        }
    return edits, None


def _close_gap(text: str, at: int) -> str:
    """Remove the space a deletion orphaned at `at`.

    An island covers the words that changed and never the whitespace around
    them — that is what keeps a fragment inside one block. Splicing a pure
    deletion out therefore leaves behind the space that joined the removed
    words to their neighbours: a blank at the block's edge, or two in a row
    in the middle. The paragraph the edit came from has neither, so the block
    would disagree with its own transcript, and every derived video would
    inherit the blank.
    """
    if 0 < at < len(text) and text[at - 1] == " " and text[at] == " ":
        return text[: at - 1] + text[at:]
    if at == 0 and text.startswith(" "):
        return text[1:]
    if at == len(text) and text.endswith(" "):
        return text[:-1]
    return text


def _apply_edits(edits: list[dict]) -> dict | None:
    """Splice every resolved edit into its block, then check CPL.

    Applied by descending offset so that two islands landing in the same block
    cannot shift each other: edits in different blocks never interact, and
    within a block the later one is written first.
    """
    for edit in sorted(edits, key=lambda e: -e["offset"]):
        block, offset, old_frag, new_frag = edit["block"], edit["offset"], edit["old"], edit["new"]
        text = block["text"][:offset] + new_frag + block["text"][offset + len(old_frag) :]
        block["text"] = text if new_frag else _close_gap(text, offset)
        print(f"  P{edit['p_idx'] + 1}: «{old_frag[:60]}» → «{new_frag[:60]}»", file=sys.stderr)

    for edit in edits:
        if len(edit["block"]["text"]) > MAX_CPL:
            return {
                "error": (
                    f"P{edit['p_idx'] + 1}: block exceeds {MAX_CPL} CPL after edit — "
                    "run the full subtitle pipeline to re-split"
                )
            }
    return None


def sync_transcript(talk_dir: str, video_slug: str, old_transcript: str, new_transcript: str) -> dict:
    """Apply changed paragraph text to SRT via difflib fragment matching.

    For each changed paragraph, computes a character-level diff and applies
    the replacements directly to the SRT blocks that contain the old text.
    This works even when SRT block boundaries differ from what prepare_blocks
    would produce (e.g. whisper-built SRTs).
    """
    # Declared omissions belong to the TALK, not to the directory a transcript
    # copy sits in: sync_pr stages the base transcript in a temp dir with no
    # meta.yaml, which would make identical bytes compare unequal.
    omit_phrases = global_omit_phrases() + talk_omit_phrases(Path(talk_dir) / "transcript_uk.txt")
    old_paras = load_transcript(old_transcript, omit_phrases)
    new_paras = load_transcript(new_transcript, omit_phrases)
    srt_path = Path(talk_dir) / video_slug / "final" / "uk.srt"

    if not srt_path.exists():
        return {"error": f"No SRT: {srt_path}"}

    # A slice carries only its own recording's paragraphs, and short lines
    # repeat across slices, so another tape's edit would land here. The map
    # holds only for the paragraph count it was recorded against.
    try:
        own = own_paragraphs(Path(talk_dir) / video_slug)
        recorded = recorded_paragraph_count(Path(talk_dir) / video_slug) if own is not None else None
    except SliceMapMissing as exc:
        return {"error": str(exc)}
    if recorded is not None and recorded != len(old_paras):
        return {
            "error": (
                f"{video_slug}: its paragraph map was recorded for {recorded} paragraphs, the transcript has "
                f"{len(old_paras)} — the map is stale. Run the full subtitle pipeline to rebuild"
            )
        }
    if own is not None and len(old_paras) != len(new_paras):
        return {
            "error": (
                f"Paragraph count changed: {len(old_paras)} → {len(new_paras)}. {video_slug} is one slice of "
                "this transcript, and re-paragraphing would shift its paragraph map. Run the full subtitle "
                "pipeline to rebuild"
            )
        }

    if len(old_paras) != len(new_paras):
        # Pure re-paragraphing (same words, different paragraph count) needs
        # no sync — the subtitles already say exactly this. Twin of the
        # re-blocking case in sync_srt_to_transcript.
        if " ".join(" ".join(old_paras).split()) == " ".join(" ".join(new_paras).split()):
            print(
                f"Paragraphs re-cut {len(old_paras)} → {len(new_paras)}, text unchanged — nothing to sync",
                file=sys.stderr,
            )
            return {"changed": 0}
        return {"error": f"Paragraph count changed: {len(old_paras)} → {len(new_paras)} (need full rebuild)"}

    srt_blocks = parse_srt(str(srt_path))

    changed_paras = [i for i, (o, n) in enumerate(zip(old_paras, new_paras, strict=True)) if o != n]
    if not changed_paras:
        return {"changed": 0}

    if own is not None:
        foreign = [i for i in changed_paras if i not in own]
        if foreign:
            print(f"Not this slice's paragraphs, skipped: {[i + 1 for i in foreign]}", file=sys.stderr)
        changed_paras = [i for i in changed_paras if i in own]
        if not changed_paras:
            return {"changed": 0}

    print(f"Changed paragraphs: {len(changed_paras)}", file=sys.stderr)

    edits, err = _resolve_edits(old_paras, new_paras, changed_paras, srt_blocks)
    if err:
        return err
    err = _apply_edits(edits)
    if err:
        return err

    for i, b in enumerate(srt_blocks):
        b["idx"] = i + 1

    write_srt(srt_blocks, str(srt_path))
    print(f"Updated: {srt_path} ({len(changed_paras)} paragraphs, {len(edits)} edits)", file=sys.stderr)
    return {"changed": len(changed_paras), "updated_blocks": len(changed_paras), "edits": len(edits)}


def main():
    p = argparse.ArgumentParser(description="Sync transcript edits to subtitles")
    p.add_argument("--talk-dir", required=True)
    p.add_argument("--video-slug", required=True)
    p.add_argument("--old-transcript", required=True)
    p.add_argument("--new-transcript", required=True)
    args = p.parse_args()

    result = sync_transcript(args.talk_dir, args.video_slug, args.old_transcript, args.new_transcript)
    if result.get("error"):
        print(f"FAIL: {result['error']}", file=sys.stderr)
        sys.exit(1)
    if result["changed"] == 0:
        print("No changes", file=sys.stderr)


if __name__ == "__main__":
    main()
