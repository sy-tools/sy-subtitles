"""Placing transcript paragraphs on a timeline of spoken words."""

import time

import pytest

from tests.test_source_check import paragraphs
from tools.source_align import Spotted, Timeline, drop_islands, locate, out_of_order, spot, tokens, uncovered


def words_of(texts):
    return [tokens(text) for text in texts]


def timeline_of(texts):
    words = [word for text in texts for word in tokens(text)]
    return Timeline(words=words, ms=[index * 400 for index in range(len(words))])


def start_of(nth, spoken):
    return sum(len(tokens(text)) for text in spoken[:nth])


def test_tokens_are_lowercase_words_without_punctuation():
    assert tokens("Hello, World! It is 1982.") == ["hello", "world", "it", "is", "1982"]


def test_tokens_fold_the_typographic_apostrophe():
    assert tokens("Don’t say Mother’s") == tokens("don't say mother's") == ["don't", "say", "mother's"]


def test_tokens_strip_subtitle_markup():
    assert tokens("<i>Hello</i> {\\an8}there") == ["hello", "there"]


def test_tokens_fold_diacritics():
    assert tokens("Sahasrāra Śrī") == ["sahasrara", "sri"]


def test_paragraphs_spoken_in_order_tile_the_timeline():
    texts = paragraphs(8)
    spans = locate(words_of(texts), timeline_of(texts))
    assert spans == [(start_of(nth, texts), start_of(nth + 1, texts)) for nth in range(8)]


def test_a_paragraph_never_spoken_is_not_located():
    texts = paragraphs(8)
    spoken = texts[:3] + texts[4:]
    spans = locate(words_of(texts), timeline_of(spoken))
    assert spans[3] is None
    assert spans[4] == (start_of(3, spoken), start_of(4, spoken))


def test_a_moved_paragraph_is_located_where_it_is_spoken():
    texts = paragraphs(10)
    spoken = texts[:2] + texts[3:8] + [texts[2]] + texts[8:]
    spans = locate(words_of(texts), timeline_of(spoken))
    assert spans[2] == (start_of(7, spoken), start_of(8, spoken))
    assert out_of_order(spans) == [(2, 2)]


def test_a_paragraph_spoken_twice_is_located_once():
    texts = paragraphs(8)
    spoken = texts[:4] + [texts[3]] + texts[4:]
    spans = locate(words_of(texts), timeline_of(spoken))
    start, end = spans[3]
    assert end - start == len(tokens(texts[3]))
    assert spans[2] == (start_of(2, spoken), start_of(3, spoken))
    assert spans[4] == (start_of(5, spoken), start_of(6, spoken))
    assert out_of_order(spans) == []


def test_a_paragraph_too_short_to_anchor_is_located_between_its_neighbours():
    texts = paragraphs(6)
    texts[3] = "Yes, Mother."
    spans = locate(words_of(texts), timeline_of(texts))
    assert spans[3] == (start_of(3, texts), start_of(4, texts))


def test_a_phrase_looping_on_the_timeline_does_not_move_its_paragraph():
    texts = paragraphs(8)
    looped = " ".join(texts[2].split()[:7])
    spoken = texts[:6] + [looped] * 6 + texts[6:]
    spans = locate(words_of(texts), timeline_of(spoken))
    assert spans[2] == (start_of(2, spoken), start_of(3, spoken))
    assert out_of_order(spans) == []


def test_a_paragraph_differing_in_a_few_words_is_still_located():
    texts = paragraphs(6)
    spoken = list(texts)
    changed = spoken[2].split()
    changed[5:7] = ["quite", "otherwise"]
    spoken[2] = " ".join(changed)
    spans = locate(words_of(texts), timeline_of(spoken))
    assert spans[2] == (start_of(2, spoken), start_of(3, spoken))


def test_out_of_order_is_empty_for_increasing_spans():
    assert out_of_order([(0, 5), (5, 9), None, (9, 12)]) == []


def test_out_of_order_names_the_smaller_side_of_a_swap():
    spans = [(0, 5), (50, 55), (60, 65), (10, 15), (20, 25), (30, 35), (70, 75)]
    assert out_of_order(spans) == [(1, 2)]


def test_an_unlocated_paragraph_inside_a_moved_run_does_not_split_it():
    spans = [(0, 5), (50, 55), None, (60, 65), (10, 15), (20, 25), (30, 35), (70, 75)]
    assert out_of_order(spans) == [(1, 3)]


def test_two_separate_moves_are_two_runs():
    spans = [(0, 5), (90, 95), (10, 15), (20, 25), (2, 4), (30, 35), (40, 45), (99, 105)]
    assert out_of_order(spans) == [(1, 1), (4, 4)]


def test_uncovered_returns_runs_of_at_least_min_len():
    covered = [True, False, False, False, True, False, False]
    assert uncovered(covered, 3) == [(1, 4)]
    assert uncovered(covered, 2) == [(1, 4), (5, 7)]
    assert uncovered(covered, 4) == []


def test_a_stray_match_inside_a_missing_passage_does_not_split_it():
    covered = [True] * 3 + [False] * 5 + [True] + [False] * 4 + [True] * 3
    assert uncovered(drop_islands(covered), 8) == [(3, 13)]


def test_a_matched_word_between_two_small_differences_stays_covered():
    covered = [True] * 3 + [False] * 2 + [True] + [False] * 2 + [True] * 3
    assert drop_islands(covered) == covered


def test_spot_finds_a_passage_anywhere_on_the_timeline():
    texts = paragraphs(10)
    passage = tokens(texts[6])
    found = spot(passage, timeline_of(texts).words)
    assert found == Spotted(place=start_of(6, texts), share=1.0, longest=len(passage))


def test_spot_finds_a_passage_spoken_twice():
    texts = paragraphs(6)
    spoken = texts + [texts[2]]
    found = spot(tokens(texts[2]), timeline_of(spoken).words)
    assert found.place in (start_of(2, spoken), start_of(6, spoken))
    assert found.share == 1.0


def test_spot_tells_how_long_the_longest_shared_stretch_is():
    texts = paragraphs(10)
    resembling = tokens(texts[6])
    resembling[4] = "quite"
    resembling[9] = "otherwise"
    found = spot(resembling, timeline_of(texts).words)
    assert (found.place, found.longest) == (start_of(6, texts), len(resembling) - 10)
    assert found.share == (len(resembling) - 2) / len(resembling)


def test_spot_does_not_find_a_passage_that_is_not_there():
    texts = paragraphs(10)
    assert spot(tokens(texts[9]), timeline_of(texts[:9]).words) is None


@pytest.mark.parametrize("piece", ["<", "<i ", "{\\", "{\\an8"])
def test_unclosed_markup_takes_no_longer_than_its_length(piece):
    """EN captions reach this unread by a person, and every source check reads every talk."""
    text = piece * (400_000 // len(piece))
    started = time.perf_counter()
    tokens(text)
    assert time.perf_counter() - started < 5


def test_markup_is_still_not_read_as_words():
    assert tokens("<i>So</i> {\\an8}you <c.yellow>see</c>") == ["so", "you", "see"]
