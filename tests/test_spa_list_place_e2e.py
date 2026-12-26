"""E2E: every screen scrolls the one page. The list is found where it was left,
and a talk opened from deep in it starts at its own top."""

import json

import pytest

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
    page.set_viewport_size({"width": 390, "height": 700})
    return page


def _list_shown(pg):
    pg.wait_for_function("() => document.querySelectorAll('#view-index.active .talk-item').length > 0")
    # Slid into place: until then a card is not where it will stay.
    pg.wait_for_function("() => !document.querySelector('.sy-enter')")


def _go_deep_into_the_list(pg, talk=DEEP):
    _filter(pg, "all")
    card = pg.locator(f'.talk-item[data-talk-id="{talk}"]')
    card.evaluate("(el) => el.scrollIntoView({ block: 'center' })")
    place = _place(pg)
    assert place["scrolled"] > 1000, "the card must be deep in the list, or this proves nothing"
    return card, place


def _open_from_deep_in_the_list(pg, screen, talk=DEEP):
    card, place = _go_deep_into_the_list(pg, talk)
    card.locator(f".{screen}-link").click()
    pg.wait_for_selector(f"#view-{screen}.active")
    pg.wait_for_function(
        "() => previewState.subtitles && previewState.subtitles.length"
        if screen == "preview"
        else "() => document.querySelectorAll('.cell.en').length > 0"
    )
    return place


def _filter(pg, name):
    pg.locator(f'.stat-card[data-filter="{name}"]').click()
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
@pytest.mark.parametrize("screen", ["preview", "review"])
@pytest.mark.parametrize("way", ["the header's link", "Back"])
def test_coming_back_from_a_talk_finds_the_list_where_it_was_left(listed, server, screen, way):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    left = _open_from_deep_in_the_list(listed, screen)
    if way == "Back":
        listed.go_back()
    else:
        listed.locator(f"#view-{screen} a[href='#/']").first.click()
    _list_shown(listed)
    assert _place(listed) == left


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


def test_the_phrase_asked_for_over_the_list_leaves_it_in_place(listed, server):  # noqa: F811
    _enable_gate(listed)
    goto_spa(listed, server)
    _list_shown(listed)
    _, left = _go_deep_into_the_list(listed)
    # By address: a click on a card is asked about before it goes anywhere.
    listed.evaluate("(address) => { location.hash = address; }", f"#/preview/{DEEP}/Test-Video")
    listed.wait_for_selector("#sy-gate-input")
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
@pytest.mark.parametrize("screen", ["preview", "review"])
def test_a_talk_opened_from_deep_in_the_list_starts_at_its_top(listed, server, screen):  # noqa: F811
    goto_spa(listed, server)
    _list_shown(listed)
    _open_from_deep_in_the_list(listed, screen)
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


def test_a_page_just_loaded_is_left_for_the_browser_to_scroll(listed, server):  # noqa: F811
    listed.add_init_script("""
        window.__scrolled = [];
        const scrollTo = window.scrollTo.bind(window);
        window.scrollTo = (...to) => { window.__scrolled.push(to); scrollTo(...to); };
    """)
    goto_spa(listed, server)
    _list_shown(listed)
    assert listed.evaluate("window.__scrolled") == []
