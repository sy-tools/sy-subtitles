"""E2E: a menu eases in over the page, as a dialog does."""

import pytest

from tests.test_preview_spa import goto_spa, mock_player_js, mock_youtube_js, page, server, spa_path  # noqa: F401

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
PREVIEW, REVIEW = f"#/preview/{TALK}/Test-Video", f"#/review/{TALK}"
AS_FOR_A_REVIEWER = """() => ['export-menu', 'export-video', 'burn-make-menu'].forEach((id) => {
    const part = document.getElementById(id);
    part.hidden = false;
    part.style.display = 'flex';
})"""
MENUS = {
    "prefs-menu": ("", "#prefs-btn"),
    "branch-dropdown": ("", "#branch-btn"),
    "transcript-dropdown-left": (REVIEW, "#col-header-left"),
    "video-picker-dropdown": (REVIEW, "#btn-sync-player"),
    "export-menu": (PREVIEW, "#btn-export"),
    "burn-make-menu": (PREVIEW, AS_FOR_A_REVIEWER),
    "share-menu": (PREVIEW, "#btn-share"),
}
DRAWN = """() => document.querySelector('#view-index.active .talk-item, #view-review.active .cell')
    || (window.previewState && previewState.subtitles && previewState.subtitles.length)"""
EASED = """
    window.eased = [];
    document.addEventListener('animationstart', (e) => window.eased.push(e.target.id));
"""


@pytest.fixture(params=MENUS)
def opened(request, page, server):  # noqa: F811
    """Opens a menu and gives its name."""
    name = request.param
    address, way = MENUS[name]
    page.add_init_script(EASED)
    goto_spa(page, server, address)
    page.wait_for_function(DRAWN)

    def open_it():
        if way == AS_FOR_A_REVIEWER:
            page.evaluate(way)
        else:
            page.locator(way).click()
        page.locator(f"#{name}").wait_for()
        return name

    return open_it


def test_a_menu_eases_in_and_is_not_waited_for(page, opened):  # noqa: F811
    name = opened()
    page.wait_for_function("(name) => window.eased.includes(name)", arg=name)
    assert page.locator(f"#{name}").evaluate("(menu) => parseFloat(getComputedStyle(menu).animationDuration)") <= 0.15


def test_a_menu_is_there_at_once_for_a_reader_who_asked_for_less_motion(page, opened):  # noqa: F811
    page.emulate_media(reduced_motion="reduce")
    assert page.locator(f"#{opened()}").evaluate("(menu) => getComputedStyle(menu).animationName") == "none"
