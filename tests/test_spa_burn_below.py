"""The download menu's "subtitles below the video" row, and the box it renders.

Where the subtitles of the next render go is a tick box in the menu. A render
made with it copies fullscreen's below layout as THIS screen shows it, so the
page has to know the box fullscreen fills here — and that is recorded when the
layout is really on screen, not guessed from the screen's size.
"""

import pytest

from tests.test_spa_fs_below import _enter_below
from tests.test_spa_fs_subtitle_box import page, served_site  # noqa: F401 — fixtures
from tools.burn_geometry import SIDE_INSET_RATIO, WRAP_SAFETY

pytestmark = pytest.mark.e2e

# The browser's own fullscreen cannot be entered from a script, so the test
# says it is: the page reads this property to tell a settled fullscreen from
# the moment before the browser answers.
PRETEND_NATIVE_FULLSCREEN = """() => {
    const view = document.getElementById('view-preview');
    Object.defineProperty(document, 'fullscreenElement', {configurable: true, get: () => view});
}"""


def _row(pg):
    return pg.evaluate(
        """() => {
            const box = document.getElementById('burn-below');
            const row = box.closest('.export-option');
            const detail = document.getElementById('burn-below-detail');
            const cs = getComputedStyle(row);
            return {checked: box.checked, detail: detail.textContent, display: cs.display,
                    cursor: getComputedStyle(box.closest('label')).cursor,
                    label: row.querySelector('[data-i18n="export.below"]').textContent,
                    stored: localStorage.getItem('sy.burn_below'),
                    inVideoGroup: !!row.closest('#export-video'),
                    beforeHistory: !!(row.compareDocumentPosition(document.getElementById('export-history'))
                                      & Node.DOCUMENT_POSITION_FOLLOWING)};
        }"""
    )


def test_the_row_sits_under_the_video_item_and_above_the_created_videos(page):  # noqa: F811
    row = _row(page)
    assert row["inVideoGroup"], "the tick box is a setting of the render, so it lives with the video item"
    assert row["beforeHistory"]
    assert row["display"] == "flex"
    assert row["cursor"] == "pointer"
    assert row["label"]


def test_it_starts_unticked_and_says_what_a_render_would_get(page):  # noqa: F811
    page.evaluate("() => { localStorage.setItem('sy.fs_below_box', '1728x1080'); updateExportUi(); }")
    row = _row(page)
    assert row["checked"] is False
    # Ukrainian or English, whichever the page booted in: the frame's name and
    # the size are the same in both.
    assert "16:10" in row["detail"]
    assert "100" in row["detail"]


def test_ticking_it_is_remembered_on_this_device(page):  # noqa: F811
    page.evaluate("() => SPA.setBurnBelow(true)")
    row = _row(page)
    assert row["checked"] is True
    assert '"on":true' in row["stored"]
    page.reload()
    page.wait_for_function("() => typeof updateExportUi === 'function' && document.getElementById('burn-below')")
    page.evaluate("() => updateExportUi()")
    assert _row(page)["checked"] is True


def test_a_click_on_the_row_ticks_it(page):  # noqa: F811
    page.evaluate(
        """() => {
            document.getElementById('view-preview').classList.add('active');
            document.getElementById('export-menu').hidden = false;
            document.getElementById('export-video').hidden = false;
            document.getElementById('export-video').style.display = 'flex';
        }"""
    )
    page.locator("#burn-below").check(force=True)
    assert _row(page)["checked"] is True
    assert '"on":true' in _row(page)["stored"]


def test_the_box_is_recorded_once_fullscreen_below_is_really_on_screen(page):  # noqa: F811
    page.evaluate("() => localStorage.removeItem('sy.fs_below_box')")
    _enter_below(page, 1280, 720)
    assert page.evaluate("() => localStorage.getItem('sy.fs_below_box')") is None, (
        "the class is on but the browser's fullscreen has not answered: the container is still the window's"
    )
    page.evaluate(PRETEND_NATIVE_FULLSCREEN)
    page.evaluate("() => layoutBelowBand()")
    assert page.evaluate("() => localStorage.getItem('sy.fs_below_box')") == "1280x720"


def test_the_box_is_recorded_when_the_browser_answers_even_if_nothing_is_laid_out_again(page):  # noqa: F811
    """A window already as large as the screen is not laid out again on entering fullscreen.

    The band's own layout would then never see the settled box, so the answer
    itself (fullscreenchange) records it.
    """
    page.evaluate("() => localStorage.removeItem('sy.fs_below_box')")
    _enter_below(page, 1280, 720)
    assert page.evaluate("() => localStorage.getItem('sy.fs_below_box')") is None
    page.evaluate(PRETEND_NATIVE_FULLSCREEN)
    # As after a real toggle: an answer nobody asked for is a late entry the
    # page undoes instead of adopting.
    page.evaluate("() => { SY_FS_WANTED = true; document.dispatchEvent(new Event('fullscreenchange')); }")
    assert page.evaluate("() => localStorage.getItem('sy.fs_below_box')") == "1280x720"


def test_the_overlay_layouts_box_is_never_recorded(page):  # noqa: F811
    page.evaluate("() => localStorage.removeItem('sy.fs_below_box')")
    _enter_below(page, 1280, 720)
    page.evaluate(PRETEND_NATIVE_FULLSCREEN)
    page.evaluate(
        "() => { document.getElementById('view-preview').removeAttribute('data-fs-layout'); recordBelowBox(); }"
    )
    assert page.evaluate("() => localStorage.getItem('sy.fs_below_box')") is None


@pytest.mark.parametrize(("vw", "vh"), [(1280, 720), (390, 844)])
def test_the_band_wraps_where_the_render_wraps(page, vw, vh):  # noqa: F811
    _enter_below(page, vw, vh)
    pad = page.evaluate(
        """() => {
            const cs = getComputedStyle(document.getElementById('subtitle-overlay'));
            return [parseFloat(cs.paddingLeft), parseFloat(cs.paddingRight)];
        }"""
    )
    # The burner's limit: the side insets, then its safety headroom inside them.
    want = vw * (1 - WRAP_SAFETY * (1 - 2 * SIDE_INSET_RATIO)) / 2
    assert pad == [pytest.approx(want, abs=0.05)] * 2
