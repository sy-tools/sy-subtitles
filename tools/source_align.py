"""Place transcript paragraphs on a timeline of spoken words.

One global diff cannot see a passage that moved: being monotonic, it reports
the passage twice — missing where the transcript has it, extra where it is
spoken. So each paragraph is placed by itself, from word sequences that occur
exactly once on both sides, and order, absence and extra speech are read off
where the paragraphs land.

A sequence that repeats is never an anchor. That is what keeps a whisper loop,
or a passage the speaker says twice, from pulling a paragraph out of its place.
"""

import re
import unicodedata
from bisect import bisect_left, bisect_right
from collections import Counter, defaultdict
from dataclasses import dataclass
from difflib import SequenceMatcher

# Neither kind holds its own opening character: a match allowed to run over one
# rescans the text from each of them when none is closed.
_MARKUP = re.compile(r"<[^<>]*>|\{\\[^{}]*\}")
_LETTER = r"[^\W_][̀-ͯ]*"
_WORD = re.compile(rf"(?:{_LETTER})+(?:['’](?:{_LETTER})+)*")

# Anchors agree when they fit a stretch of the timeline about as long as the
# paragraph; the allowance is for speech the transcript does not have.
_WINDOW_FACTOR = 2
_WINDOW_SLACK = 40

# Words found by a diff belong together while they stay this close; a lone
# match further off is a common word that happens to recur.
_MAX_GAP = 15

# A paragraph without anchors is taken as found between its neighbours when at
# least this share of its words is; the same share makes a moved one credible.
_FOUND_SHARE = 0.5

# difflib is quadratic; a stretch this large with no anchor in it holds nothing
# a diff could still pair up.
_MAX_CELLS = 4_000_000

_SPOT_MAX_PLACES = 20
_SPOT_MAX_BAND = 200


@dataclass(frozen=True)
class Timeline:
    words: list[str]
    ms: list[int]


@dataclass(frozen=True)
class _Core:
    """The part of a paragraph pinned by anchors: [head, tail) of its words on [start, end) of the timeline."""

    head: int
    tail: int
    start: int
    end: int


def _fold(word: str) -> str:
    decomposed = unicodedata.normalize("NFKD", word.replace("’", "'"))
    return "".join(char for char in decomposed if not unicodedata.combining(char)).lower()


def token_spans(text: str) -> list[tuple[str, int, int]]:
    """Each word token with the [start, end) it occupies in `text`."""
    plain = _MARKUP.sub(lambda markup: " " * len(markup.group()), text)
    spans = ((_fold(word.group()), word.start(), word.end()) for word in _WORD.finditer(plain))
    return [span for span in spans if span[0]]


def tokens(text: str) -> list[str]:
    return [token for token, _, _ in token_spans(text)]


def strip_markup(text: str) -> str:
    return " ".join(_MARKUP.sub(" ", text).split())


def _ngrams(words: list[str], n: int):
    return zip(*(words[offset:] for offset in range(n)), strict=False)


def ngram_positions(words: list[str], n: int) -> dict[tuple[str, ...], list[int]]:
    positions = defaultdict(list)
    for position, gram in enumerate(_ngrams(words, n)):
        positions[gram].append(position)
    return positions


def _longest_increasing(values: list[int]) -> list[int]:
    """Indices of one longest strictly increasing subsequence."""
    tails: list[int] = []
    tail_index: list[int] = []
    previous = [-1] * len(values)
    for index, value in enumerate(values):
        slot = bisect_left(tails, value)
        if slot == len(tails):
            tails.append(value)
            tail_index.append(index)
        else:
            tails[slot] = value
            tail_index[slot] = index
        previous[index] = tail_index[slot - 1] if slot else -1
    chain = []
    index = tail_index[-1] if tail_index else -1
    while index != -1:
        chain.append(index)
        index = previous[index]
    return chain[::-1]


def _core(anchors: list[tuple[int, int]], length: int, n: int, min_anchors: int) -> _Core | None:
    if len(anchors) < min_anchors:
        return None
    by_place = sorted(anchors, key=lambda anchor: anchor[1])
    width = _WINDOW_FACTOR * length + _WINDOW_SLACK
    most, most_first, first = 0, 0, 0
    for last, (_, place) in enumerate(by_place):
        while place - by_place[first][1] > width:
            first += 1
        if last - first + 1 > most:
            most, most_first = last - first + 1, first
    window = sorted(by_place[most_first : most_first + most])
    chain = [window[index] for index in _longest_increasing([place for _, place in window])]
    if len(chain) < min_anchors:
        return None
    return _Core(head=chain[0][0], tail=chain[-1][0] + n, start=chain[0][1], end=chain[-1][1] + n)


def _cores(paragraphs: list[list[str]], spoken: list[str], n: int, min_anchors: int) -> list[_Core | None]:
    written = Counter(gram for words in paragraphs for gram in _ngrams(words, n))
    heard = ngram_positions(spoken, n)
    cores = []
    for words in paragraphs:
        anchors = [
            (offset, heard[gram][0])
            for offset, gram in enumerate(_ngrams(words, n))
            if written[gram] == 1 and len(heard.get(gram, ())) == 1
        ]
        cores.append(_core(anchors, len(words), n, min_anchors))
    return cores


def _fit(pieces: list[list[str]], spoken: list[str], lo: int, hi: int) -> list[list[int]]:
    """Per piece, the timeline places its words take when the pieces are read in order inside [lo, hi)."""
    written = [word for piece in pieces for word in piece]
    places: list[list[int]] = [[] for _ in pieces]
    if not written or hi <= lo or len(written) * (hi - lo) > _MAX_CELLS:
        return places
    owner = [index for index, piece in enumerate(pieces) for _ in piece]
    matcher = SequenceMatcher(None, written, spoken[lo:hi], autojunk=False)
    for block in matcher.get_matching_blocks():
        for step in range(block.size):
            places[owner[block.a + step]].append(lo + block.b + step)
    return places


def _densest(places: list[int]) -> list[int]:
    """The longest stretch of places with no gap wider than _MAX_GAP."""
    best: list[int] = []
    stretch: list[int] = []
    for place in places:
        if stretch and place - stretch[-1] > _MAX_GAP:
            stretch = []
        stretch.append(place)
        if len(stretch) > len(best):
            best = stretch
    return best


def _reaching_from(edge: int, places: list[int]) -> list[int]:
    """The places that continue from `edge` without a gap wider than _MAX_GAP."""
    reached = []
    for place in places:
        if abs(place - edge) > _MAX_GAP:
            break
        reached.append(place)
        edge = place
    return reached


def _free_stretches(cores: list[_Core | None], timeline_length: int):
    starts = sorted(core.start for core in cores if core)
    ends = sorted(core.end for core in cores if core)

    def after(core: _Core) -> tuple[int, int]:
        following = bisect_left(starts, core.end)
        return core.end, starts[following] if following < len(starts) else timeline_length

    def before(core: _Core) -> tuple[int, int]:
        preceding = bisect_right(ends, core.start) - 1
        return ends[preceding] if preceding >= 0 else 0, core.start

    return after, before


def _spans(paragraphs: list[list[str]], spoken: list[str], cores: list[_Core | None]) -> list[tuple[int, int] | None]:
    """Stretch each core over the rest of its paragraph and find the paragraphs that have no anchor."""
    spans: list[tuple[int, int] | None] = [(core.start, core.end) if core else None for core in cores]
    anchored = [index for index, core in enumerate(cores) if core]
    free_after, free_before = _free_stretches(cores, len(spoken))

    def place_between(index: int, places: list[int]) -> None:
        found = _densest(places)
        if found and len(found) >= _FOUND_SHARE * len(paragraphs[index]):
            spans[index] = (found[0], found[-1] + 1)

    for left, right in zip([None, *anchored], [*anchored, None], strict=True):
        between = list(range(0 if left is None else left + 1, len(paragraphs) if right is None else right))
        loose = [paragraphs[index] for index in between]
        after = free_after(cores[left]) if left is not None else None
        before = free_before(cores[right]) if right is not None else None
        tail = paragraphs[left][cores[left].tail :] if left is not None else []
        head = paragraphs[right][: cores[right].head] if right is not None else []

        if after is not None and after == before:
            fitted = _fit([tail, *loose, head], spoken, *after)
            tail_places, head_places = fitted[0], fitted[-1]
            loose_places = fitted[1:-1]
        else:
            from_left = _fit([tail, *loose], spoken, *after) if after else [[] for _ in range(len(loose) + 1)]
            from_right = _fit([*loose, head], spoken, *before) if before else [[] for _ in range(len(loose) + 1)]
            tail_places, head_places = from_left[0], from_right[-1]
            loose_places = [max(pair, key=len) for pair in zip(from_left[1:], from_right[:-1], strict=True)]

        if left is not None and (reached := _reaching_from(after[0] - 1, tail_places)):
            spans[left] = (spans[left][0], max(spans[left][1], reached[-1] + 1))
        if right is not None and (reached := _reaching_from(before[1], head_places[::-1])):
            spans[right] = (min(spans[right][0], reached[-1]), spans[right][1])
        for index, places in zip(between, loose_places, strict=True):
            place_between(index, places)
    return spans


def _on_spine(spans: list[tuple[int, int] | None]) -> set[int]:
    located = [index for index, span in enumerate(spans) if span is not None]
    return {located[kept] for kept in _longest_increasing([spans[index][0] for index in located])}


def _found_share(words: list[str], spoken: list[str], span: tuple[int, int]) -> float:
    matcher = SequenceMatcher(None, words, spoken[span[0] : span[1]], autojunk=False)
    return sum(block.size for block in matcher.get_matching_blocks()) / max(1, len(words))


def locate(
    paragraphs: list[list[str]], timeline: Timeline, *, anchor_n: int = 4, min_anchors: int = 2
) -> list[tuple[int, int] | None]:
    """Per paragraph, the [start, end) of timeline words it is spoken at, or None."""
    spoken = timeline.words
    cores = _cores(paragraphs, spoken, anchor_n, min_anchors)
    spans = _spans(paragraphs, spoken, cores)
    # Two stray anchors can place a paragraph far from its neighbours. Out of
    # order is a strong claim, so it needs the paragraph itself to be there.
    spine = _on_spine(spans)
    for index, core in enumerate(cores):
        if core and index not in spine and _found_share(paragraphs[index], spoken, spans[index]) < _FOUND_SHARE:
            spans[index] = None
    return spans


def out_of_order(spans: list[tuple[int, int] | None]) -> list[tuple[int, int]]:
    """Runs of paragraphs, first and last index, spoken away from the order written.

    The longest increasing subsequence of the located starts is the order both
    sides agree on; what is off it moved. An unlocated paragraph inside a run
    does not split it, and a run ends where the moved paragraphs stop following
    one another on the timeline.
    """
    located = [index for index, span in enumerate(spans) if span is not None]
    starts = [spans[index][0] for index in located]
    in_order = set(_longest_increasing(starts))
    runs: list[tuple[int, int]] = []
    previous_moved = None
    for position, index in enumerate(located):
        if position in in_order:
            continue
        if previous_moved == position - 1 and starts[position] > starts[position - 1]:
            runs[-1] = (runs[-1][0], index)
        else:
            runs.append((index, index))
        previous_moved = position
    return runs


def uncovered(covered: list[bool], min_len: int) -> list[tuple[int, int]]:
    """Every [start, end) run of False at least `min_len` long."""
    runs = []
    start = None
    for index, flag in enumerate([*covered, True]):
        if not flag and start is None:
            start = index
        elif flag and start is not None:
            if index - start >= min_len:
                runs.append((start, index))
            start = None
    return runs


def drop_islands(covered: list[bool], max_island: int = 2, min_flank: int = 3) -> list[bool]:
    """Uncover the short matches that sit inside a stretch of unmatched words.

    A diff pairs up common words wherever it can, so a passage that is absent
    still shows a matched "the" here and there, which would cut it into pieces
    too short to report.
    """
    stretches: list[tuple[bool, int, int]] = []
    for index, flag in enumerate(covered):
        if stretches and stretches[-1][0] == flag:
            stretches[-1] = (flag, stretches[-1][1], index + 1)
        else:
            stretches.append((flag, index, index + 1))
    solid = list(covered)
    for position in range(1, len(stretches) - 1):
        flag, start, end = stretches[position]
        left, right = stretches[position - 1], stretches[position + 1]
        if flag and end - start <= max_island and left[2] - left[1] >= min_flank and right[2] - right[1] >= min_flank:
            solid[start:end] = [False] * (end - start)
    return solid


@dataclass(frozen=True)
class Spotted:
    """A passage found in a haystack: where, how much of it, and its longest unbroken stretch there."""

    place: int
    share: float
    longest: int


def spot(words: list[str], haystack: list[str], *, positions: dict | None = None, n: int = 4) -> Spotted | None:
    """Where a passage is said in `haystack`, however often its words repeat there.

    None when no stretch of `n` words is shared at all. Unlike locate(), this
    accepts sequences that repeat: it answers "is this said anywhere", which is
    how a repeated or a moved passage is told from one that is absent.
    """
    if positions is None:
        positions = ngram_positions(haystack, n)
    band = max(2 * n, min(len(words), _SPOT_MAX_BAND))
    votes: Counter[int] = Counter()
    for offset, gram in enumerate(_ngrams(words, n)):
        for place in positions.get(gram, ())[:_SPOT_MAX_PLACES]:
            votes[(place - offset) // band] += 1
    if not votes:
        return None
    best = min(votes, key=lambda bucket: (-votes[bucket], bucket))
    lo = max(0, (best - 1) * band)
    hi = min(len(haystack), (best + 2) * band + len(words))
    matcher = SequenceMatcher(None, words, haystack[lo:hi], autojunk=False)
    blocks = [block for block in matcher.get_matching_blocks() if block.size]
    first = next((block for block in blocks if block.size >= n), blocks[0])
    return Spotted(
        place=lo + first.b,
        share=sum(block.size for block in blocks) / len(words),
        longest=max(block.size for block in blocks),
    )
