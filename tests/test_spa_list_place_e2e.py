"""E2E: every screen scrolls the one page. The list is found where it was left,
a screen opened by a press starts at its own top, and Back and Forward into a
talk are the browser's to place."""

import json

import pytest

from tests.conftest import E2E_BROWSER
from tests.test_preview_spa import (  # noqa: F401
    SPA_URL,
    _enable_gate,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

FILES = [
    "Test-Video/final/uk.srt",
    "Test-Video-2/final/uk.srt",
    "meta.yaml",
    "transcript_en.txt",
    "transcript_uk.txt",
]
LISTED = [f"19{n}-01-01_Talk-{n}" for n in range(60, 100)]
DEEP, DEEPER = LISTED[25], LISTED[35]
STARTED = LISTED[:3]
LONG_TRANSCRIPT = "Talk Language: English\n\n" + "One of many paragraphs.\n\n" * 150


@pytest.fixture
def listed(page, server):  # noqa: F811
    tree = [{"path": f"talks/{talk}/{name}", "type": "blob"} for talk in LISTED for name in FILES]
    status = {
        talk: {"status": "in-progress" if talk in STARTED else "pending", "reviewer": None, "issue_number": n}
        for n, talk in enumerate(LISTED, 1)
    }
    page.route("**/api.github.com/**", lambda route: route.fulfill(json={"sha": "long", "tree": tree}))
    page.route(
        "**/raw.githubusercontent.com/**/review-status.json",
        lambda route: route.fulfill(content_type="application/json", body=json.dumps({"version": 1, "talks": status})),
    )
    page.route(
        "**/raw.githubusercontent.com/**/transcript_*.txt",
        lambda route: route.fulfill(content_type="text/plain", body=LONG_TRANSCRIPT),
    )
    page.set_viewport_size({"width": 390, "height": 700})
    return page


def _list_shown(pg):
    pg.wait_for_function("() => document.querySelectorAll('#view-index.active .talk-item').length > 0")
    # Slid into place: until then a card is not where it will stay.
    pg.wait_for_function("() => !document.querySelector('.sy-enter')")
    _at_rest(pg)


def _at_rest(pg):
    # The pictures of screens on the move take the presses meant for the page.
    pg.wait_for_function("() => !document.documentElement.matches(':active-view-transition')")


def _go_deep_into_the_list(pg, talk=DEEP, by_key=False):
    _filter(pg, "all", by_key)
    card = pg.locator(f'.talk-item[data-talk-id="{talk}"]')
    card.evaluate("(el) => el.scrollIntoView({ block: 'center' })")
    place = _place(pg)
    assert place["scrolled"] > 1000, "the card must be deep in the list, or this proves nothing"
    return card, place


def _open_from_deep_in_the_list(pg, screen, talk=DEEP):
    card, place = _go_deep_into_the_list(pg, talk)
    if screen == "add":
        # Its link is for those who signed in.
        pg.evaluate("location.hash = '#/add'")
    else:
        card.locator(f".{screen}-link").click()
    _screen_drawn(pg, screen)
    return place


def _screen_drawn(pg, screen):
    pg.wait_for_selector(f"#view-{screen}.active")
    drawn = {
        "preview": "() => previewState.subtitles && previewState.subtitles.length",
        "review": "() => document.querySelectorAll('.cell.en').length > 0",
    }
    if screen in drawn:
        pg.wait_for_function(drawn[screen])
    _at_rest(pg)


ADDRESSES = {"preview": f"#/preview/{DEEP}/Test-Video", "review": f"#/review/{DEEP}"}


def _open_scrolled(pg, server, screen, to):  # noqa: F811
    pg.set_viewport_size({"width": 390, "height": 400})
    goto_spa(pg, server, ADDRESSES[screen])
    _screen_drawn(pg, screen)
    pg.evaluate("(to) => window.scrollTo(0, to)", to)
    assert _place(pg)["scrolled"] == to, "the screen must be scrolled, or this proves nothing"


def _go_back_to_the_list(pg, screen, way):
    if way == "Back":
        pg.go_back()
    else:
        pg.locator(f"#view-{screen} a[href='#/']").first.click()
    _list_shown(pg)


def _press_the_switch(pg, screen):
    # Playwright's own click scrolls the page first.
    pg.locator(f".talk-nav__item[data-screen='{screen}']").evaluate("(el) => el.click()")
    _screen_drawn(pg, screen)


def _starts_at_its_top(pg):
    could_stand_elsewhere = pg.evaluate("document.documentElement.scrollHeight - innerHeight") > 0
    assert could_stand_elsewhere, "or this proves nothing"
    return _place(pg)["scrolled"] == 0


def _filter(pg, name, by_key=False):
    chip = pg.locator(f'.stat-card[data-filter="{name}"]')
    chip.press("Enter") if by_key else chip.click()
    pg.wait_for_selector(f'.stat-card[data-filter="{name}"][aria-pressed="true"]')


def _place(pg):
    # A frame later: a browser that moves the page by itself does it with one.
    return pg.evaluate(
        """async (talk) => {
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            const card = document.querySelector(`#view-index .talk-item[data-talk-id="${talk}"]`);
            return { scrolled: Math.round(scrollY), card: card && Math.round(card.getBoundingClientRect().top) };
        }""",
        DEEP,
    )


@pytest.mark.mobile
@pytest.mark.parametrize("screen", ["preview", "review", "add"])
@pytest.mark.parametrize("way", ["the header's link", "Back"])
def test_every_frame_of_the_list_come_back_to_shows_it_where_it_was_left(listed, server, screen, way):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    left = _open_from_deep_in_the_list(listed, screen)
    listed.evaluate("""() => {
        window.frames_of_the_list = [];
        requestAnimationFrame(function look() {
            if (document.querySelector('#view-index.active')) window.frames_of_the_list.push(Math.round(scrollY));
            requestAnimationFrame(look);
        });
    }""")
    _go_back_to_the_list(listed, screen, way)
    assert _place(listed) == left
    assert set(listed.evaluate("window.frames_of_the_list")) == {left["scrolled"]}


@pytest.mark.parametrize("way", ["the header's link", "Back"])
def test_a_list_left_in_the_moment_it_was_scrolled_is_found_there(listed, server, way):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    card, _ = _go_deep_into_the_list(listed)
    card.locator(".review-link").evaluate("(link) => { window.scrollTo(0, 2500); link.click(); }")
    _screen_drawn(listed, "review")
    _go_back_to_the_list(listed, "review", way)
    assert _place(listed)["scrolled"] == 2500


@pytest.mark.parametrize("way", ["the header's link", "Back"])
def test_a_searched_list_is_found_where_it_was_left(listed, server, way):  # noqa: F811
    listed.set_viewport_size({"width": 390, "height": 400})
    goto_spa(listed, server)
    _list_shown(listed)
    _filter(listed, "all")
    listed.fill("#search-input", "198")
    listed.wait_for_function("() => document.querySelectorAll('.talk-item').length === 10")
    listed.evaluate("window.scrollTo(0, 700)")
    left = _place(listed)
    assert left["card"] is not None and left["scrolled"] == 700, "or this proves nothing"
    listed.locator(f'.talk-item[data-talk-id="{DEEP}"] .review-link').evaluate("(link) => link.click()")
    _screen_drawn(listed, "review")
    _go_back_to_the_list(listed, "review", way)
    assert _place(listed) == left


def test_a_list_drawn_anew_stays_where_the_reader_has_just_scrolled_it(listed, server):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    _go_deep_into_the_list(listed)
    listed.evaluate("window.scrollTo(0, 1500)")
    listed.evaluate("() => { window.scrollTo(0, 2500); SPA.retryIndex(); }")
    assert _place(listed)["scrolled"] == 2500


@pytest.mark.mobile
def test_the_list_keeps_every_new_place_and_not_the_first_alone(listed, server):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    places = []
    for talk in (DEEP, DEEPER):
        places.append(_open_from_deep_in_the_list(listed, "review", talk))
        listed.locator("#view-review a[href='#/']").first.click()
        _list_shown(listed)
    assert places[0] != places[1]
    assert _place(listed) == places[1]


@pytest.mark.mobile
def test_going_forward_to_a_talk_leaves_the_list_its_place(listed, server):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    left = _open_from_deep_in_the_list(listed, "review")
    listed.go_back()
    _list_shown(listed)
    listed.go_forward()
    listed.wait_for_selector("#view-review.active")
    listed.go_back()
    _list_shown(listed)
    assert _place(listed) == left


def test_a_frame_drawn_between_an_address_and_its_screen_costs_the_list_nothing(listed, server):  # noqa: F811
    # On Back and Forward the browser changes the address and scrolls first, and
    # tells the page of it in a task of its own.
    change_slowly = """async (address) => {
        history.pushState(null, '', address);
        window.scrollTo(0, 10);
        await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        window.dispatchEvent(new HashChangeEvent('hashchange'));
    }"""
    goto_spa(listed, server)
    _list_shown(listed)
    left = _open_from_deep_in_the_list(listed, "preview")
    listed.go_back()
    _list_shown(listed)
    listed.evaluate(change_slowly, f"#/preview/{DEEP}/Test-Video")
    listed.wait_for_selector("#view-preview.active")
    listed.evaluate(change_slowly, SPA_URL)
    _list_shown(listed)
    assert _place(listed) == left


@pytest.mark.parametrize("asked_from", ["the list", "the list, on the keyboard", "the form for a new talk"])
def test_the_phrase_asked_for_over_the_list_leaves_it_in_place(listed, server, asked_from):  # noqa: F811
    _enable_gate(listed)
    goto_spa(listed, server)
    _list_shown(listed)
    if asked_from == "the form for a new talk":
        left = _open_from_deep_in_the_list(listed, "add")
    else:
        _, left = _go_deep_into_the_list(listed, by_key=asked_from == "the list, on the keyboard")
    # By address: a click on a card is asked about before it goes anywhere.
    listed.evaluate("(address) => { location.hash = address; }", f"#/preview/{DEEP}/Test-Video")
    listed.wait_for_selector("#sy-gate-input:focus")
    assert _place(listed) == left
    listed.keyboard.press("Escape")
    listed.wait_for_selector("#sy-gate-input", state="detached")
    assert _place(listed) == left


def test_a_help_link_followed_from_the_list_leaves_it_in_place(listed, server):  # noqa: F811
    listed.route("**/sy-help/catalog.json", lambda route: route.fulfill(json={"sections": []}))
    goto_spa(listed, server)
    _list_shown(listed)
    _, left = _go_deep_into_the_list(listed)
    listed.evaluate("location.hash = '#/help/intro'")
    listed.wait_for_selector("#help-sheet:not([hidden])")
    assert _place(listed) == left


@pytest.mark.mobile
@pytest.mark.parametrize("screen", ["preview", "review", "add"])
def test_a_screen_opened_from_deep_in_the_list_starts_at_its_top(listed, server, screen):  # noqa: F811
    listed.set_viewport_size({"width": 390, "height": 240})
    goto_spa(listed, server)
    _list_shown(listed)
    _open_from_deep_in_the_list(listed, screen)
    assert _starts_at_its_top(listed)


@pytest.mark.mobile
def test_a_talk_opened_after_a_step_back_starts_at_its_top_too(listed, server):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    _open_from_deep_in_the_list(listed, "preview")
    listed.go_back()
    _list_shown(listed)
    _open_from_deep_in_the_list(listed, "review")
    assert _starts_at_its_top(listed)


@pytest.mark.mobile
@pytest.mark.parametrize("left, to, opened", [("preview", 40, "review"), ("review", 1500, "preview")])
def test_the_other_screen_of_a_scrolled_talk_starts_at_its_top(listed, server, left, to, opened):  # noqa: F811
    _open_scrolled(listed, server, left, to)
    _press_the_switch(listed, opened)
    assert _starts_at_its_top(listed)


@pytest.mark.mobile
def test_another_video_of_the_talk_leaves_the_page_where_it_is(listed, server):  # noqa: F811
    _open_scrolled(listed, server, "preview", 40)
    listed.evaluate("document.getElementById('mock-player').id = 'vimeo-player'")
    listed.select_option("#preview-video-select", "Test-Video-2")
    listed.wait_for_function("() => previewState.videoSlug === 'Test-Video-2'")
    _screen_drawn(listed, "preview")
    assert _place(listed)["scrolled"] == 40


@pytest.mark.skipif(
    E2E_BROWSER != "chromium", reason="the others give up on a place the screen is not yet long enough for"
)
@pytest.mark.parametrize("way", ["Back", "Forward"])
def test_the_browser_may_put_a_review_back_where_it_was_left(listed, server, way):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    _open_from_deep_in_the_list(listed, "review")
    listed.evaluate("window.scrollTo(0, 1500)")
    assert _place(listed)["scrolled"] == 1500
    if way == "Back":
        listed.locator("#view-review a[href='#/']").first.click()
    else:
        listed.go_back()
    _list_shown(listed)
    if way == "Back":
        listed.go_back()
    else:
        listed.go_forward()
    _screen_drawn(listed, "review")
    assert _place(listed)["scrolled"] == 1500


@pytest.mark.mobile
def test_a_review_come_back_to_from_its_preview_is_not_thrown_to_its_end(listed, server):  # noqa: F811
    _open_scrolled(listed, server, "review", 1500)
    _press_the_switch(listed, "preview")
    listed.go_back()
    _screen_drawn(listed, "review")
    assert listed.evaluate("document.documentElement.scrollHeight - innerHeight") > 5000
    assert _place(listed)["scrolled"] < 2000


@pytest.mark.mobile
def test_a_list_never_scrolled_is_found_at_its_top_from_a_scrolled_talk(listed, server):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    listed.locator(".talk-item .review-link").first.click()
    _screen_drawn(listed, "review")
    listed.evaluate("window.scrollTo(0, 1500)")
    assert _place(listed)["scrolled"] == 1500
    listed.go_back()
    _list_shown(listed)
    assert _place(listed)["scrolled"] == 0


def test_a_list_reached_from_a_talks_own_address_starts_at_its_top(listed, server):  # noqa: F811
    listed.set_viewport_size({"width": 390, "height": 400})
    goto_spa(listed, server, f"#/preview/{DEEP}/Test-Video")
    listed.wait_for_function("() => previewState.subtitles && previewState.subtitles.length")
    listed.evaluate("window.scrollTo(0, 1000)")
    assert listed.evaluate("scrollY") > 0, "the talk's page must be scrolled, or this proves nothing"
    listed.evaluate("location.hash = '#/'")
    _list_shown(listed)
    assert _place(listed)["scrolled"] == 0


@pytest.mark.parametrize("way", ["the header's link", "Back"])
def test_a_browser_that_cannot_tell_back_from_a_press_finds_the_list_too(listed, server, way):  # noqa: F811
    listed.add_init_script("Object.defineProperty(window, 'navigation', { value: undefined })")
    goto_spa(listed, server)
    assert listed.evaluate("window.navigation === undefined")
    _list_shown(listed)
    left = _open_from_deep_in_the_list(listed, "review")
    assert _place(listed)["scrolled"] == 0
    _go_back_to_the_list(listed, "review", way)
    assert _place(listed) == left


@pytest.mark.parametrize("reached", ["at once", "from a talk loaded anew"])
def test_a_list_not_seen_since_the_page_was_loaded_is_left_for_the_browser_to_scroll(listed, server, reached):  # noqa: F811
    listed.add_init_script("""
        window.__scrolled = [];
        const scrollTo = window.scrollTo.bind(window);
        window.scrollTo = (...to) => { window.__scrolled.push(to); scrollTo(...to); };
    """)
    goto_spa(listed, server)
    _list_shown(listed)
    if reached == "from a talk loaded anew":
        _open_from_deep_in_the_list(listed, "review")
        assert listed.evaluate("window.__scrolled") == [[0, 0]]
        listed.reload()
        _screen_drawn(listed, "review")
        listed.go_back()
        _list_shown(listed)
    assert listed.evaluate("window.__scrolled") == []
