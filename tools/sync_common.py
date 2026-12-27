"""Shared helpers for the sync_srt_to_transcript / sync_transcript_to_srt
pair and the sync_pr driver on top of them.

Keeps git-base lookups and transcript text-splicing primitives in one
place so no single sync tool owns logic that another needs to call.
"""

import difflib
import re
import subprocess
from pathlib import Path

from .text_segmentation import strip_omitted_phrases

MIN_FRAGMENT = 3  # shortest fragment worth trying to locate in a block


def joined_text(texts) -> str:
    """Block (or paragraph) texts as one whitespace-normalised string.

    The predicate that separates a re-cut from an edit: when two sides of a
    diff join to the same string, the words did not change — only the
    boundaries between them did. `sync_srt_to_transcript` uses it to keep a
    re-cut OUT of the transcript, and `sync_propagate` uses it to route that
    same re-cut onto the talk's other videos. One definition, because two
    copies of a normaliser drift.
    """
    return " ".join(" ".join(t.split()) for t in texts)


def load_base_from_git(sha: str, path: str, dest: Path) -> bool:
    """Write the `sha:path` version of a file to `dest`.

    Returns False ONLY when the file genuinely did not exist at that SHA
    (e.g. it was added in this PR). Uses `git show` with binary capture so
    content round-trips untouched.

    Any other git failure is raised: `git show` cannot say why it failed, and
    reading every failure as "the file is new" would turn an unresolvable
    baseline into an empty plan and a green check with no edit synced.
    """
    try:
        data = subprocess.run(
            ["git", "show", f"{sha}:{path}"],
            capture_output=True,
            check=True,
        ).stdout
    except subprocess.CalledProcessError as exc:
        commit_resolves = (
            subprocess.run(
                ["git", "rev-parse", "--verify", "--quiet", f"{sha}^{{commit}}"],
                capture_output=True,
            ).returncode
            == 0
        )
        path_is_there = (
            subprocess.run(
                ["git", "cat-file", "-e", f"{sha}:{path}"],
                capture_output=True,
            ).returncode
            == 0
        )
        if commit_resolves and not path_is_there:
            return False
        raise RuntimeError(f"git show {sha}:{path} failed: {exc.stderr.decode('utf-8', 'replace').strip()}") from exc
    dest.write_bytes(data)
    return True


def find_in_text(text: str, needle: str, cursor: int) -> int:
    """Return position of `needle` in `text` starting at `cursor`, or -1.

    Thin wrapper around str.find with a consistent signature across the
    sync tools.
    """
    return text.find(needle, cursor)


def _whitespace_tolerant(needle: str, flags: int = 0) -> re.Pattern:
    """`needle` as a pattern whose every gap matches any run of whitespace.

    A subtitle block joins its words with single spaces; the transcript may
    separate the same words with a newline (or a blank line) because blocks
    are cut from paragraphs and then merged across them. The words are the
    text — the gaps between them are layout.
    """
    return re.compile(r"\s+".join(re.escape(w) for w in needle.split()), flags)


def find_span(text: str, needle: str, cursor: int) -> tuple[int, int]:
    """Where `needle` sits in `text` at/after `cursor`, as (start, end).

    Returns (-1, -1) when absent. The gaps between words may be any
    whitespace, which is how a block that joins two transcript lines is
    found. The END is measured, never assumed to be `start + len(needle)`:
    a gap of "\n\n" makes the real span longer, and a span cut one character
    short leaves a broken tail in the transcript.

    The EARLIEST match wins, exact or not. Every caller reads this as "the
    next occurrence from the cursor", and trying the exact search first would
    invert that — skipping a copy that spans a line break in favour of a later
    verbatim one, which is a different sentence.
    """
    if not needle.strip():
        return (-1, -1)
    m = _whitespace_tolerant(needle).search(text, cursor)
    pos = text.find(needle, cursor)
    if pos != -1 and (m is None or pos <= m.start()):
        return (pos, pos + len(needle))
    return (m.start(), m.end()) if m else (-1, -1)


def find_span_lenient(text: str, needle: str, cursor: int) -> tuple[int, int]:
    """find_span, falling back to a case-insensitive search.

    Used for cursor tracking across blocks with benign case drift
    (manual capitalization edits) — a stalled cursor makes later
    duplicate-text operations pick the wrong occurrence.
    """
    span = find_span(text, needle, cursor)
    if span[0] != -1:
        return span
    if not needle.strip():
        return (-1, -1)
    # Matched case-insensitively against the ORIGINAL text, never a folded
    # copy: folding is not length-preserving in Unicode ("İ".lower() is two
    # characters), so offsets taken from `text.lower()` address the wrong
    # characters of the file every caller then splices.
    m = _whitespace_tolerant(needle, re.IGNORECASE).search(text, cursor)
    return (m.start(), m.end()) if m else (-1, -1)


def count_occurrences(text: str, needle: str) -> int:
    """How many times `needle` occurs in `text`, gaps being any whitespace.

    The ambiguity guard counts with this so a block found only as a
    whitespace variant is still weighed against its own duplicates.
    """
    if not needle.strip():
        return 0
    return len(_whitespace_tolerant(needle).findall(text))


def translate_span(needle: str, variant: str, lo: int, hi: int) -> tuple[int, int]:
    """Carry a [lo, hi) span of `needle` onto `variant`.

    `variant` is what find_span matched: the same characters as `needle` save
    for the whitespace runs between words. The map is per character, not per
    word — find_diff_islands trims a shared suffix, so an island can end
    mid-word ("Початок наступного" of "…наступного."), and rounding the end
    up to the token boundary would overwrite the punctuation that never
    changed.
    """
    imap = [0] * (len(needle) + 1)
    i = j = 0
    while i < len(needle):
        if needle[i].isspace():
            gap_i, gap_j = i, j
            while i < len(needle) and needle[i].isspace():
                i += 1
            while j < len(variant) and variant[j].isspace():
                j += 1
            for k in range(gap_i, i):
                imap[k] = gap_j
        else:
            imap[i] = j
            i += 1
            j += 1
    imap[len(needle)] = j
    return imap[lo], imap[hi]


def restore_gaps(replacement: str, model: str) -> str | None:
    """`replacement` respaced to reuse the whitespace runs of `model`.

    The transcript keeps its own layout: where a block says «A. B» the file
    may say «A.\nB», and a paragraph boundary decides the block cut. Writing
    the replacement back verbatim would put a plain space there and glue two
    paragraphs into one, re-cutting the talk on the next rebuild.

    Returns None when the two cannot be paired — the replacement has a
    different number of gaps, so which one is the line break is a guess.
    """
    gaps = re.findall(r"\s+", model)
    words = replacement.split()
    if not words or len(words) - 1 != len(gaps):
        return None
    out = [words[0]]
    for gap, word in zip(gaps, words[1:], strict=True):
        out += [gap, word]
    return "".join(out)


def delete_from_text(text: str, cursor: int, needle: str) -> dict:
    """Remove the first occurrence of `needle` in `text` at/after `cursor`.

    Trims one adjacent space (if present) to avoid double-spaces. Returns
    a dict with `action` ("removed" or "skipped"), plus `text` and
    `cursor` when removed. Skipped means the text wasn't found — caller
    decides how to handle it.
    """
    pos = find_in_text(text, needle, cursor)
    if pos == -1:
        return {"action": "skipped"}
    end = pos + len(needle)
    if pos > 0 and text[pos - 1] == " ":
        pos -= 1
    elif end < len(text) and text[end] == " ":
        end += 1
    return {"action": "removed", "text": text[:pos] + text[end:], "cursor": pos}


def _tighten(old_f: str, new_f: str, offset: int, min_len: int) -> tuple[str, str, int]:
    """Drop the characters an island shares on both sides.

    Word alignment is robust but coarse: an SRT that drifted from the
    transcript by a single punctuation mark would fail to match a whole word
    («щось.» against «щось!»). Trimming the island's shared edges describes
    the same edit with a smaller fragment, which survives that drift. The
    fragment never begins or ends on whitespace — that is exactly where one
    subtitle block ends and the next begins.
    """
    lo, limit = 0, min(len(old_f), len(new_f))
    while lo < limit and old_f[lo] == new_f[lo] and len(old_f) - lo > min_len:
        lo += 1
    hi_o, hi_n = len(old_f), len(new_f)
    while hi_o > lo and hi_n > lo and old_f[hi_o - 1] == new_f[hi_n - 1] and hi_o - lo > min_len:
        hi_o -= 1
        hi_n -= 1
    while lo > 0 and old_f[lo].isspace():
        lo -= 1
    while hi_o < len(old_f) and old_f[hi_o - 1].isspace():
        hi_o += 1
        hi_n += 1
    return old_f[lo:hi_o], new_f[lo:hi_n], offset + lo


def find_diff_islands(
    old_para: str,
    new_para: str,
    min_len: int = MIN_FRAGMENT,
    merge_gap_words: int = 1,
    word_blocks: list[int | None] | None = None,
) -> list[tuple[str, str, int]]:
    """Every changed region between old and new paragraph text.

    Returns (old_fragment, new_fragment, offset_in_old) per island, in order.
    Not one common-prefix/suffix trim: that calls everything between the first
    and last change "the change", a fragment that exists in no single block.

    The diff runs over WORDS, not characters. A character diff of Ukrainian
    prose aligns on repeated function words and produces islands that start
    mid-word or on a space — and a space is exactly where one subtitle block
    ends and the next begins. Words are also the unit _locate_fragment maps
    in, so an island lands on a block boundary by construction or not at all.

    Changes separated by at most `merge_gap_words` unchanged words become one
    island: splitting on every micro-gap yields fragments too short to place
    unambiguously, and adjacent changes are one edit anyway. Each island then
    grows whole words of context until its old fragment reaches `min_len`.

    `word_blocks` names the subtitle block each word of `old_para` sits in,
    None where that is not known. Context is taken from the word before, and
    for a short word that opens a block that word is the previous block's
    last: the fragment would lie across the boundary and exist in no block.
    So when both sides are known — the word before sits in another block, the
    word after in this one — the context is the word after. Anything less
    than known grows as it would without `word_blocks`.
    """
    if old_para == new_para:
        return []

    old_toks = list(re.finditer(r"\S+", old_para))
    new_toks = list(re.finditer(r"\S+", new_para))
    ops = [
        (i1, i2, j1, j2)
        for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(
            None, [m.group() for m in old_toks], [m.group() for m in new_toks], autojunk=False
        ).get_opcodes()
        if tag != "equal"
    ]
    if not ops:
        # Whitespace-only change: nothing a subtitle block would show.
        return []

    groups: list[list[int]] = []
    for i1, i2, j1, j2 in ops:
        if groups and i1 - groups[-1][1] <= merge_gap_words:
            groups[-1][1], groups[-1][3] = i2, j2
        else:
            groups.append([i1, i2, j1, j2])

    def span(toks, lo, hi, para):
        """Character slice covering words [lo, hi), or an empty anchor."""
        if hi > lo:
            return toks[lo].start(), toks[hi - 1].end()
        anchor = toks[lo].start() if lo < len(toks) else len(para)
        return anchor, anchor

    def opens_its_block(first: int, after: int) -> bool:
        """Words [first, after) are known to open a block that also holds the
        word at `after`."""
        if word_blocks is None or first == after:
            return False
        before, here, last, following = (word_blocks[k] for k in (first - 1, first, after - 1, after))
        return None not in (before, here, last, following) and before != here and last == following

    islands = []
    for i1, i2, j1, j2 in groups:
        # Words outside a group are equal in both texts, so the two windows
        # widen in lockstep.
        while True:
            o_lo, o_hi = span(old_toks, i1, i2, old_para)
            if o_hi - o_lo >= min_len:
                break
            backwards = i1 > 0 and j1 > 0
            forwards = i2 < len(old_toks) and j2 < len(new_toks)
            if backwards and not (forwards and opens_its_block(i1, i2)):
                i1, j1 = i1 - 1, j1 - 1
            elif forwards:
                i2, j2 = i2 + 1, j2 + 1
            else:
                break
        o_lo, o_hi = span(old_toks, i1, i2, old_para)
        n_lo, n_hi = span(new_toks, j1, j2, new_para)
        islands.append(_tighten(old_para[o_lo:o_hi], new_para[n_lo:n_hi], o_lo, min_len))
    return islands


# The cleanups strip_omitted_phrases runs after removing a remark, expressed
# as the character spans they delete — the same edits, but traceable back to
# the raw text.
_OMIT_CLEANUP_DELETIONS = (
    (re.compile(r"[^\S\n]{2,}"), lambda m: (m.start() + 1, m.end())),
    (re.compile(r"[^\S\n]+([.,;:!?])"), lambda m: (m.start(), m.start(1))),
    (re.compile(r"([!?])\."), lambda m: (m.end(1), m.end())),
)


def strip_with_map(text: str, phrases) -> tuple[str, list[int]] | None:
    """The omit-stripped view of `text`, plus each kept character's raw index.

    Subtitle blocks are built from stripped text, so a block reading «A B»
    does not occur at all in a transcript reading «A (сміх) B». Searching the
    view finds it, and the map turns any position in the view back into a span
    of the real file.

    Returns None when the reconstruction does not match strip_omitted_phrases
    byte for byte: that function stays the single source of truth, and a
    caller must fall back to the raw text rather than act on a view which
    disagrees with it.
    """
    identity = (text, list(range(len(text))))
    if not phrases:
        return identity

    kept = list(range(len(text)))

    def current() -> str:
        return "".join(text[i] for i in kept)

    def drop(spans) -> None:
        nonlocal kept
        gone = {i for lo, hi in spans for i in range(lo, hi)}
        if gone:
            kept = [raw for pos, raw in enumerate(kept) if pos not in gone]

    for phrase in sorted(phrases, key=len, reverse=True):
        view = current()
        drop([(m.start(), m.end()) for m in re.finditer(re.escape(phrase), view, re.IGNORECASE)])

    if len(kept) == len(text):  # nothing was removed: byte-identical passthrough
        return identity

    for pattern, span_of in _OMIT_CLEANUP_DELETIONS:
        view = current()
        drop([span_of(m) for m in pattern.finditer(view)])

    view = current()
    lead = len(view) - len(view.lstrip())
    trail = len(view) - len(view.rstrip())
    drop([(0, lead), (len(view) - trail, len(view))])

    view = current()
    return (view, kept) if view == strip_omitted_phrases(text, phrases) else None


def raw_span(offsets: list[int], lo: int, hi: int) -> tuple[int, int]:
    """Raw character span covering view positions [lo, hi)."""
    return (offsets[lo], offsets[hi - 1] + 1) if hi > lo else (offsets[lo], offsets[lo])


def span_drops_text(offsets: list[int], lo: int, hi: int) -> bool:
    """True when the raw span behind view positions [lo, hi) holds characters
    the view does not — a declared remark sitting inside the sentence."""
    if hi <= lo:
        return False
    raw_lo, raw_hi = raw_span(offsets, lo, hi)
    return raw_hi - raw_lo != hi - lo
