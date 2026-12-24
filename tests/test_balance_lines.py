"""The burn sets a cue's lines with the page's own module, run under node.

What the module chooses is held by tests/test_balance_lines.js. Held here is
the crossing: the cues reach it, its answer comes back, and nothing other than
its answer is ever taken for one.
"""

import pytest

from tools import balance_lines
from tools.balance_lines import balance_cues
from tools.burn_geometry import FONT_WIDTH_RATIO, SIDE_INSET_RATIO, WRAP_SAFETY

FRAME = 1920
TEXT_WIDTH = FRAME * (1 - 2 * SIDE_INSET_RATIO) * WRAP_SAFETY
FONT_PX = FRAME * FONT_WIDTH_RATIO

LONE_LAST_WORD = ["ваш розум сам є творінням цих елементів,", "розумієте."]
EVEN = ["ваш розум сам є творінням", "цих елементів, розумієте."]
THREE_LINES = ["А найсуттєвіше у вашому житті – ця", "Божественна Сила, яка виглядає дуже", "легкою."]


def test_a_cue_comes_back_with_the_breaks_the_page_makes():
    assert balance_cues([LONE_LAST_WORD], TEXT_WIDTH, FONT_PX) == [EVEN]


def test_every_cue_comes_back_in_its_place_with_its_words_and_as_many_lines():
    cues = [LONE_LAST_WORD, ["Вона не знає."], [""], THREE_LINES]
    even = balance_cues(cues, TEXT_WIDTH, FONT_PX)
    assert [len(lines) for lines in even] == [len(lines) for lines in cues]
    assert [" ".join(lines) for lines in even] == [" ".join(lines) for lines in cues]
    assert even[0] == EVEN
    assert even[3] != THREE_LINES


def test_the_line_is_held_to_the_width_it_is_given():
    wrapped_at_60_percent = ["ваш розум сам є творінням", "цих елементів,", "розумієте."]
    even = balance_cues([wrapped_at_60_percent], TEXT_WIDTH * 0.6, FONT_PX)[0]
    assert len(even) == 3
    assert even != wrapped_at_60_percent


def test_cues_of_one_line_never_start_node(monkeypatch):
    monkeypatch.setattr(balance_lines.shutil, "which", lambda name: None)
    assert balance_cues([["Вона не знає."], [""]], TEXT_WIDTH, FONT_PX) == [["Вона не знає."], [""]]


def test_without_node_the_burn_stops_rather_than_break_lines_its_own_way(monkeypatch):
    monkeypatch.setattr(balance_lines.shutil, "which", lambda name: None)
    with pytest.raises(RuntimeError, match="node"):
        balance_cues([LONE_LAST_WORD], TEXT_WIDTH, FONT_PX)


def test_a_module_that_fails_is_an_error_carrying_what_it_said(monkeypatch, tmp_path):
    broken = tmp_path / "broken.js"
    broken.write_text("console.error('no such table'); process.exit(3);\n", encoding="utf-8")
    monkeypatch.setattr(balance_lines, "MODULE", broken)
    with pytest.raises(RuntimeError, match="no such table"):
        balance_cues([LONE_LAST_WORD], TEXT_WIDTH, FONT_PX)


@pytest.mark.parametrize(
    "answer",
    [
        '[["ваш розум сам є творінням", "цих елементів."]]',
        '[["ваш розум сам є творінням цих елементів, розумієте."]]',
        "[]",
        "not json",
    ],
    ids=["other words", "fewer lines", "a cue missing", "not an answer"],
)
def test_an_answer_that_is_not_the_cues_set_anew_is_refused(monkeypatch, tmp_path, answer):
    liar = tmp_path / "liar.js"
    liar.write_text(f"process.stdout.write({answer!r});\n", encoding="utf-8")
    monkeypatch.setattr(balance_lines, "MODULE", liar)
    with pytest.raises(RuntimeError, match="answer"):
        balance_cues([LONE_LAST_WORD], TEXT_WIDTH, FONT_PX)
