"""E2E: a press leads from one screen to another in a view transition, and a
talk's title goes along where it can be read on both."""

import io
from itertools import product

import pytest
from PIL import Image, ImageChops, ImageStat

from tests.conftest import E2E_BROWSER
from tests.test_preview_spa import (  # noqa: F401
    _enable_gate,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)
from tests.test_spa_list_place_e2e import DEEP, _go_deep_into_the_list, _list_shown, listed  # noqa: F401

pytestmark = pytest.mark.e2e

RECORDED = """
    window.movements = [];
    const start = document.startViewTransition;
    document.startViewTransition = (update) => {
        const movement = { pictures: [], isOver: false };
        window.movements.push(movement);
        const transition = start.call(document, update);
        transition.ready.then(() => {
            const parts = document.getAnimations().filter((part) => (part.effect.pseudoElement || '').startsWith('::view-transition'));
            const goTo = (ms) => parts.forEach((part) => { part.currentTime = ms; });
            movement.pictures = parts.map((part) => part.effect.pseudoElement);
            goTo(100);
            movement.widthHalfway = ['old', 'new'].map((side) =>
                parseFloat(getComputedStyle(document.documentElement, `::view-transition-${side}(talk-title)`).width));
            goTo(window.isHeldAtItsEnd ? 199.9 : 0);
            if (window.isHeldAtItsEnd) parts.forEach((part) => part.pause());
            window.letGo = () => parts.forEach((part) => part.finish());
        });
        transition.finished.then(() => { movement.isOver = true; });
        return transition;
    };
"""
SCREENS_DISSOLVE, TITLE_TRAVELS = (
    {f"::view-transition-{part}({name})" for part in ("group", "old", "new")} for name in ("root", "talk-title")
)


@pytest.fixture
def desktop(listed, server):  # noqa: F811
    listed.add_init_script(RECORDED)
    listed.set_viewport_size({"width": 1280, "height": 800})
    goto_spa(listed, server)
    _list_shown(listed)
    return listed


def _pictures_of_press(pg, number):
    pg.wait_for_function("(n) => window.movements.length === n && window.movements[n - 1].isOver", arg=number)
    return set(pg.evaluate("() => window.movements.at(-1).pictures"))


def _named(pg):
    return pg.evaluate(
        "() => [...document.querySelectorAll('*')].filter((el) => getComputedStyle(el).viewTransitionName !== 'none').map((el) => el.tagName)"
    )


def test_a_title_travels_from_its_card_to_the_header_and_back(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".preview-link").click()
    assert _pictures_of_press(desktop, 1) == SCREENS_DISSOLVE | TITLE_TRAVELS
    assert desktop.locator("#view-preview.active").count() == 1
    assert _named(desktop) == ["HTML"]
    desktop.locator("#view-preview .nav-back").click()
    assert _pictures_of_press(desktop, 2) == SCREENS_DISSOLVE | TITLE_TRAVELS
    assert desktop.locator("#view-index.active").count() == 1
    assert _named(desktop) == ["HTML"]


def test_the_letters_of_a_title_are_not_squeezed_on_the_way(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    width_of = "(title) => title.getBoundingClientRect().width"
    in_the_card = card.locator(".talk-title").evaluate(width_of)
    card.locator(".preview-link").click()
    _pictures_of_press(desktop, 1)
    in_the_header = desktop.locator("#p-title").evaluate(width_of)
    assert desktop.evaluate("window.movements[0].widthHalfway") == pytest.approx([in_the_card, in_the_header], abs=1)


def _step_between(one, other):
    """How far apart two pictures of a title stand, in pixels, by eighths of one.

    Not by their colours: on Linux letters on the move are smoothed another way.
    """
    one, other = (picture.resize((picture.width * 8, picture.height * 8), Image.BICUBIC) for picture in (one, other))

    def unlike(step):
        return ImageStat.Stat(ImageChops.difference(one, ImageChops.offset(other, *step))).sum

    return max(abs(eighths) / 8 for eighths in min(product(range(-8, 9), repeat=2), key=unlike))


@pytest.mark.skipif(E2E_BROWSER != "chromium", reason="only Chromium's screenshots show a movement on hold")
def test_a_title_ends_its_way_where_the_header_keeps_it(desktop):
    def title():
        return Image.open(io.BytesIO(desktop.screenshot(clip=desktop.locator("#p-title").bounding_box()))).convert("L")

    card, _ = _go_deep_into_the_list(desktop)
    desktop.evaluate("window.isHeldAtItsEnd = true")
    card.locator(".preview-link").click()
    desktop.wait_for_function("() => window.letGo")
    at_the_end_of_its_way = title()
    desktop.evaluate("() => window.letGo()")
    _pictures_of_press(desktop, 1)
    assert _step_between(at_the_end_of_its_way, title()) <= 1 / 8


def test_a_title_goes_over_from_one_screen_of_a_talk_to_the_other(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".review-link").click()
    assert _pictures_of_press(desktop, 1) >= TITLE_TRAVELS
    desktop.locator(".talk-nav__item[data-screen='preview']").click()
    assert _pictures_of_press(desktop, 2) >= TITLE_TRAVELS
    assert desktop.locator("#view-preview.active").count() == 1


@pytest.mark.mobile
def test_a_title_cut_short_in_the_header_does_not_travel(listed, server):  # noqa: F811
    listed.add_init_script(RECORDED)
    goto_spa(listed, server)
    _list_shown(listed)
    card, _ = _go_deep_into_the_list(listed)
    card.locator(".preview-link").click()
    pictures = _pictures_of_press(listed, 1)
    assert pictures >= SCREENS_DISSOLVE
    assert "::view-transition-new(talk-title)" not in pictures


def test_a_title_that_wraps_does_not_travel(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".talk-title").evaluate("(el) => { el.textContent = 'A title of many words '.repeat(9); }")
    card.locator(".preview-link").click()
    assert "::view-transition-old(talk-title)" not in _pictures_of_press(desktop, 1)


def test_a_title_under_the_bars_does_not_travel(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".talk-title").evaluate("""(el) => {
        const bars = document.querySelector('#view-index > .header').getBoundingClientRect().bottom;
        window.scrollBy(0, el.getBoundingClientRect().top - bars + 8);
    }""")
    card.locator(".preview-link").click()
    assert "::view-transition-old(talk-title)" not in _pictures_of_press(desktop, 1)


def test_a_title_beyond_the_window_does_not_travel(listed, server):  # noqa: F811
    listed.add_init_script(RECORDED)
    listed.set_viewport_size({"width": 1280, "height": 800})
    goto_spa(listed, server, f"#/preview/{DEEP}/Test-Video")
    listed.wait_for_function("() => previewState.subtitles && previewState.subtitles.length")
    listed.locator("#view-preview .nav-back").click()
    assert "::view-transition-new(talk-title)" not in _pictures_of_press(listed, 1)


def test_nothing_moves_for_a_reader_who_asked_for_less_motion(desktop):
    desktop.emulate_media(reduced_motion="reduce")
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".preview-link").click()
    desktop.wait_for_selector("#view-preview.active")
    assert desktop.evaluate("window.movements.length") == 0


def test_back_and_forward_are_left_to_the_browser(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".preview-link").click()
    _pictures_of_press(desktop, 1)
    desktop.go_back()
    _list_shown(desktop)
    desktop.go_forward()
    desktop.wait_for_selector("#view-preview.active")
    assert desktop.evaluate("window.movements.length") == 1


def test_two_presses_at_once_leave_no_title_named_for_later(desktop):
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".preview-link").evaluate("(link) => { link.click(); link.click(); }")
    _pictures_of_press(desktop, 2)
    desktop.go_back()
    _list_shown(desktop)
    assert _named(desktop) == ["HTML"]


@pytest.mark.parametrize("asked_by", ["a key held down", "the link itself"])
def test_a_press_that_asks_for_a_new_tab_is_left_to_the_browser(desktop, asked_by):
    desktop.evaluate("""() => window.addEventListener('click', (e) => {
        window.isLeftToTheBrowser = !e.defaultPrevented;
        e.preventDefault();
    })""")
    if asked_by == "the link itself":
        desktop.locator("#prefs-watch").evaluate("(link) => link.click()")
    else:
        card, _ = _go_deep_into_the_list(desktop)
        card.locator(".preview-link").click(modifiers=["ControlOrMeta"])
    assert desktop.evaluate("window.isLeftToTheBrowser")
    assert desktop.evaluate("window.movements.length") == 0


def test_a_locked_gate_asks_before_anything_moves(listed, server):  # noqa: F811
    _enable_gate(listed)
    listed.add_init_script(RECORDED)
    goto_spa(listed, server)
    _list_shown(listed)
    card, _ = _go_deep_into_the_list(listed)
    card.locator(".preview-link").click()
    listed.wait_for_selector("#sy-gate-input")
    assert listed.evaluate("window.movements.length") == 0
    assert listed.locator("#view-index.active").count() == 1


def test_a_talk_whose_files_never_come_is_not_left_under_a_picture(desktop):
    desktop.route("**/final/uk.srt", lambda route: None)
    card, _ = _go_deep_into_the_list(desktop)
    card.locator(".preview-link").click()
    assert _pictures_of_press(desktop, 1) >= SCREENS_DISSOLVE
    assert desktop.locator("#p-title").inner_text() == "Test Talk: Subtitle Preview"
