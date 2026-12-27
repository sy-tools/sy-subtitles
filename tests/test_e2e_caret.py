"""Guard: a browser test must not press End (or Home) to move the caret.

Playwright sends a key the way the platform means it. On macOS End is "scroll
to the end of the document" and Home its opposite: Chromium scrolls the page,
and moves the caret only when the page has nowhere left to scroll. A test that
clicks into a field, presses End and types therefore passes while the field
sits at the very end of the page, and types into the middle of the text once
the click has scrolled the field itself — which Playwright does, with another
alignment, each time it retries a click on an element that was still moving.
On Linux the key always moves the caret, so CI never shows it.

`tests.e2e_caret.caret_to_end` puts the caret there through the selection.

The guard runs under the normal ``python -m pytest tests/`` step in ci.yml.
"""

import re
from pathlib import Path

import pytest

from tests.e2e_caret import caret_to_end

TESTS = Path(__file__).parent

CARET_KEY_PRESS = re.compile(r"""\.press\(\s*["'](?:End|Home)["']""")

FIELD_ABOVE_ROOM_TO_SCROLL = """<!doctype html>
<div id="field" contenteditable="true" style="width: 8em">Другий субтитр</div>
<div style="height: 300vh"></div>"""


def _lines_pressing_a_caret_key(source):
    return [source.count("\n", 0, match.start()) + 1 for match in CARET_KEY_PRESS.finditer(source)]


def test_no_browser_test_presses_end_or_home():
    offenders = [
        f"{path.name}:{line}"
        for path in sorted(TESTS.glob("*.py"))
        if path.name != Path(__file__).name
        for line in _lines_pressing_a_caret_key(path.read_text(encoding="utf-8"))
    ]
    assert offenders == [], (
        "on macOS End and Home scroll the page and may leave the caret where it was; "
        f"use tests.e2e_caret.caret_to_end instead: {offenders}"
    )


@pytest.mark.parametrize(
    ("source", "lines"),
    [
        ('cell.press("End")\n', [1]),
        ("cell.click()\ncell.press('End')\n", [2]),
        ('page.keyboard.press("Home")\n', [1]),
        ('cell.press(\n    "End"\n)\n', [1]),
        ('a.press("End")\nb.press("Home")\n', [1, 2]),
    ],
)
def test_the_guard_sees_the_key_however_it_is_pressed(source, lines):
    assert _lines_pressing_a_caret_key(source) == lines


@pytest.mark.parametrize("source", ['cell.press("Tab")\n', 'cell.press("Shift+End")\n', "caret_to_end(page)\n"])
def test_the_guard_lets_other_keys_through(source):
    assert _lines_pressing_a_caret_key(source) == []


@pytest.mark.e2e
def test_text_typed_after_caret_to_end_follows_the_last_character_while_the_page_can_scroll(browser):
    page = browser.new_page()
    try:
        page.set_content(FIELD_ABOVE_ROOM_TO_SCROLL)
        field = page.locator("#field")
        field.click()
        caret_to_end(page)
        field.type(" NEWEDIT")
        assert field.inner_text() == "Другий субтитр NEWEDIT"
    finally:
        page.close()


@pytest.mark.e2e
def test_caret_to_end_refuses_a_page_with_no_field_in_focus(browser):
    page = browser.new_page()
    try:
        page.set_content(FIELD_ABOVE_ROOM_TO_SCROLL)
        with pytest.raises(Exception, match="no editable field has focus"):
            caret_to_end(page)
    finally:
        page.close()
