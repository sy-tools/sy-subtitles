"""The frame preview: fullscreen-below in a box, for choosing a render's frame.

A render with the subtitles below the picture can be ordered for another
screen than this one. The frame is chosen in a preview that is the real
fullscreen layout — the same player, band and size line — boxed to the chosen
shape over the dimmed page. It is a modal that borrows the layout, not a
fullscreen: nothing that means "the viewer is watching" may happen in it.
"""

import json

import pytest

from tests.conftest import TAB
from tests.test_spa_fs_below import _drag, _state
from tests.test_spa_fs_subtitle_box import CUES, _settle, page, served_site  # noqa: F401 — fixtures
from tools.burn_below import font_base
from tools.burn_geometry import BELOW_SCALE_MIN

pytestmark = pytest.mark.e2e


def _open(pg, vw=1280, vh=800, box="1728x1080", choice=None, device_scale=None):
    pg.set_viewport_size({"width": vw, "height": vh})
    pg.evaluate(
        """({cues, box, choice, deviceScale}) => {
            localStorage.removeItem('sy.burn_below');
            localStorage.removeItem('sy.fs_below_scale');
            document.documentElement.style.removeProperty('--fs-below-scale');
            if (box) localStorage.setItem('sy.fs_below_box', box); else localStorage.removeItem('sy.fs_below_box');
            if (choice) localStorage.setItem('sy.burn_below', JSON.stringify(choice));
            if (deviceScale) {
                localStorage.setItem('sy.fs_below_scale', String(deviceScale));
                document.documentElement.style.setProperty('--fs-below-scale', String(deviceScale));
            }
            const vp = document.getElementById('view-preview');
            document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
            vp.classList.add('active');
            const fr = document.getElementById('vimeo-player');
            fr.src = 'about:blank#loaded';
            fr.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;border:0;';
            previewState = {subtitles: cues.map(text => ({text})), srtLang: 'uk', edits: {}, markers: [],
                            mode: 'markers', currentTime: 0, lastText: ''};
            vp.style.setProperty('--preview-aspect', '4 / 3');
            SPA.openFramePreview();
        }""",
        {"cues": CUES, "box": box, "choice": choice, "deviceScale": device_scale},
    )
    _settle(pg)


def _frame(pg):
    return pg.evaluate(
        """() => {
            const rect = el => { const r = el.getBoundingClientRect();
                return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height}; };
            const vp = document.getElementById('view-preview');
            const layer = document.getElementById('fs-frame-layer');
            const bar = layer.querySelector('.fs-frame-bar');
            const chips = [...document.querySelectorAll('#fs-frame-chips .fs-frame-chip')];
            return {
                open: vp.hasAttribute('data-fs-frame'),
                fsMode: vp.classList.contains('fs-mode'),
                layout: vp.getAttribute('data-fs-layout'),
                layerHidden: layer.hidden,
                box: rect(vp),
                bar: rect(bar),
                container: rect(vp.querySelector('.player-container')),
                chips: chips.map(c => ({id: c.dataset.frame, checked: c.getAttribute('aria-pressed') === 'true',
                                        text: c.textContent.trim()})),
                native: !!document.fullscreenElement,
                shield: document.getElementById('fs-idle-shield').dataset.state || '',
                exitShown: getComputedStyle(document.getElementById('fs-exit')).display !== 'none',
                choice: JSON.parse(localStorage.getItem('sy.burn_below') || 'null'),
                deviceStored: localStorage.getItem('sy.fs_below_scale'),
                cssScale: document.documentElement.style.getPropertyValue('--fs-below-scale'),
                recordedBox: localStorage.getItem('sy.fs_below_box'),
                markers: (previewState.markers || []).length,
                focus: document.activeElement ? (document.activeElement.id || document.activeElement.dataset.frame || '') : '',
                bodyOverflow: getComputedStyle(document.body).overflow,
                viewport: [innerWidth, innerHeight],
            };
        }"""
    )


def _pick(pg, frame_id):
    pg.locator(f'#fs-frame-chips .fs-frame-chip[data-frame="{frame_id}"]').click()
    _settle(pg)


def _aspect(box):
    return box["width"] / box["height"]


def test_it_opens_this_screens_shape_as_a_box_over_the_page(page):  # noqa: F811
    _open(page)
    f = _frame(page)
    assert f["open"] and f["fsMode"] and f["layout"] == "below"
    assert not f["layerHidden"]
    assert not f["native"], "a preview must not take the screen"
    assert _aspect(f["box"]) == pytest.approx(1728 / 1080, rel=0.005)
    vw, vh = f["viewport"]
    assert f["box"]["left"] >= 0 and f["box"]["right"] <= vw
    assert f["box"]["bottom"] <= vh
    assert f["box"]["top"] >= f["bar"]["bottom"], "the toolbar stays clear of the frame"
    assert f["box"]["left"] + f["box"]["width"] / 2 == pytest.approx(vw / 2, abs=1)
    # As large as fits: it touches the room it was given on one axis.
    assert f["box"]["width"] > 0.6 * vw or f["box"]["height"] > 0.6 * (vh - f["bar"]["bottom"])


def test_the_chips_are_this_screen_then_the_common_screens(page):  # noqa: F811
    _open(page)
    chips = _frame(page)["chips"]
    assert [c["id"] for c in chips] == ["screen", "16:9", "16:10", "4:3", "20:9", "9:16"]
    assert [c["checked"] for c in chips] == [True, False, False, False, False, False]
    assert "16:10" in chips[0]["text"], "this screen says what shape it is"


@pytest.mark.parametrize(("frame_id", "aspect"), [("16:9", 16 / 9), ("4:3", 4 / 3), ("20:9", 20 / 9), ("9:16", 9 / 16)])
def test_a_chip_reshapes_the_frame(page, frame_id, aspect):  # noqa: F811
    _open(page)
    _pick(page, frame_id)
    f = _frame(page)
    assert _aspect(f["box"]) == pytest.approx(aspect, rel=0.005)
    assert [c["id"] for c in f["chips"] if c["checked"]] == [frame_id]
    assert f["box"]["bottom"] <= f["viewport"][1] and f["box"]["top"] >= f["bar"]["bottom"]
    s = _state(page)
    # The band is laid out from the frame: across all of it, at its foot, in
    # the frame's own share of font.
    assert s["band"]["left"] == pytest.approx(f["box"]["left"], abs=1)
    assert s["band"]["width"] == pytest.approx(f["box"]["width"], abs=1)
    assert s["band"]["bottom"] == pytest.approx(f["box"]["bottom"], abs=1)
    base = font_base(f["container"]["width"], f["container"]["height"])
    assert s["font"] <= base + 0.05
    assert s["font"] >= base * BELOW_SCALE_MIN - 0.05


def test_done_keeps_the_frame_for_the_next_render_and_ticks_the_box(page):  # noqa: F811
    _open(page)
    _pick(page, "9:16")
    page.locator("#fs-frame-done").click()
    _settle(page)
    f = _frame(page)
    assert not f["open"] and not f["fsMode"] and f["layerHidden"]
    assert f["choice"] == {"on": True, "frame": "9:16", "scale": None}
    row = page.evaluate(
        "() => ({checked: document.getElementById('burn-below').checked,"
        " detail: document.getElementById('burn-below-detail').textContent})"
    )
    assert row["checked"] is True
    assert "9:16" in row["detail"]


def test_leaving_by_a_click_lands_back_in_the_download_menu(page):  # noqa: F811
    """Where it was opened from: the row says what was chosen, "create" is one step away.

    The click that leaves the preview is also a click outside the menu, which
    closes the menu — so it must be reopened after that click has run its course.
    """
    _open(page)
    assert page.evaluate("() => !document.getElementById('btn-export').disabled"), "precondition: the menu can open"
    page.locator("#fs-frame-done").click()
    _settle(page)
    assert page.evaluate("() => !document.getElementById('export-menu').hidden")

    page.evaluate("() => { if (!document.getElementById('export-menu').hidden) SPA.toggleExportMenu(); }")
    _open(page)
    page.locator("#fs-frame-cancel").click()
    _settle(page)
    assert page.evaluate("() => !document.getElementById('export-menu').hidden")


def test_cancel_and_escape_leave_the_choice_as_it_was(page):  # noqa: F811
    before = {"on": False, "frame": "4:3", "scale": None}
    _open(page, choice=before)
    assert [c["id"] for c in _frame(page)["chips"] if c["checked"]] == ["4:3"]
    _pick(page, "9:16")
    page.locator("#fs-frame-cancel").click()
    _settle(page)
    assert not _frame(page)["open"]
    assert _frame(page)["choice"] == before

    _open(page, choice=before)
    _pick(page, "20:9")
    page.keyboard.press("Escape")
    _settle(page)
    assert not _frame(page)["open"]
    assert _frame(page)["choice"] == before


def test_the_size_set_here_is_the_renders_not_the_devices(page):  # noqa: F811
    _open(page, device_scale=0.7)
    start = _state(page)
    _drag(page, -30)
    grown = _state(page)
    assert grown["font"] > start["font"]
    assert _frame(page)["deviceStored"] == "0.7", "dragging in the preview must not move the device's own size"
    page.locator("#fs-frame-done").click()
    _settle(page)
    f = _frame(page)
    assert f["choice"]["scale"] == pytest.approx(float(grown["scale"]), abs=1e-6)
    assert f["choice"]["scale"] > 0.7
    assert f["deviceStored"] == "0.7"
    assert f["cssScale"] == "0.7", "fullscreen itself is back at the device's size"


def test_it_opens_at_the_size_a_render_would_get(page):  # noqa: F811
    _open(page, device_scale=1.2)
    following = _state(page)
    page.keyboard.press("Escape")
    _open(page, choice={"on": True, "frame": "screen", "scale": 0.8}, device_scale=1.2)
    own = _state(page)
    assert float(following["scale"]) == pytest.approx(1.2)
    assert float(own["scale"]) == pytest.approx(0.8)
    assert own["font"] < following["font"]


def test_resetting_the_size_line_sets_the_render_to_100_percent(page):  # noqa: F811
    _open(page, choice={"on": True, "frame": "16:9", "scale": 2}, device_scale=0.57)
    s = _state(page)
    page.mouse.dblclick(s["handle"]["left"] + s["handle"]["width"] / 2, s["handle"]["top"] + s["handle"]["height"] / 2)
    _settle(page)
    assert float(_state(page)["scale"]) == pytest.approx(1)
    assert _size_label(page).endswith("100%")
    page.locator("#fs-frame-done").click()
    _settle(page)
    f = _frame(page)
    assert f["choice"] == {"on": True, "frame": "16:9", "scale": 1}
    assert f["deviceStored"] == "0.57"


def _size_label(pg):
    return pg.evaluate("() => document.getElementById('fs-frame-size').textContent.trim()")


def _drawn_percent(pg):
    return pg.evaluate(
        """() => {
            const vp = document.getElementById('view-preview');
            const c = vp.querySelector('.player-container');
            const base = Math.min(c.clientWidth, c.clientHeight * 16 / 9) * BURN_GEOMETRY.fontWidthRatio;
            return Math.round(parseFloat(vp.style.getPropertyValue('--fs-below-font')) / base * 100);
        }"""
    )


def test_the_bar_says_the_subtitle_size_it_opened_at(page):  # noqa: F811
    _open(page, device_scale=0.57)
    assert _size_label(page).endswith("57%")
    assert _drawn_percent(page) == 57


@pytest.mark.parametrize("frame", ["16:9", "20:9", "4:3"])
def test_the_bar_says_100_percent_on_every_frame_at_100_percent(page, frame):  # noqa: F811
    _open(page, choice={"on": True, "frame": frame, "scale": 1})
    assert _size_label(page).endswith("100%")
    assert _drawn_percent(page) == 100


def test_the_bar_follows_the_size_line_while_it_is_dragged(page):  # noqa: F811
    _open(page, device_scale=0.7)
    _drag(page, -30)
    shown = _drawn_percent(page)
    assert shown > 70
    assert _size_label(page).endswith(f"{shown}%")


def test_a_cancelled_drag_changes_nothing(page):  # noqa: F811
    _open(page, choice={"on": True, "frame": "16:9", "scale": None}, device_scale=1.2)
    _drag(page, -30)
    page.keyboard.press("Escape")
    _settle(page)
    f = _frame(page)
    assert f["choice"] == {"on": True, "frame": "16:9", "scale": None}
    assert f["cssScale"] == "1.2"


def test_it_is_a_modal_not_a_fullscreen(page):  # noqa: F811
    _open(page, box="1728x1080")
    page.evaluate(
        """() => {
            const view = document.getElementById('view-preview');
            Object.defineProperty(document, 'fullscreenElement', {configurable: true, get: () => view});
            layoutBelowBand();
            delete document.fullscreenElement;
        }"""
    )
    f = _frame(page)
    assert f["recordedBox"] == "1728x1080", "the frame is not the box fullscreen fills on this screen"
    assert f["shield"] in ("", "off"), "the cursor is never hidden over a preview"
    assert not f["exitShown"]

    page.locator("body").press("f")
    page.locator("body").press("Shift+F")
    _settle(page)
    f = _frame(page)
    assert f["open"], "F belongs to fullscreen, not to the preview"
    assert f["fsMode"] and not f["layerHidden"], "and must not take the layout out from under the scrim"

    page.keyboard.press("m")
    _settle(page)
    f = _frame(page)
    assert f["open"]
    assert f["markers"] == 0, "nobody is watching: a mark made here would be a mark on nothing"

    page.evaluate("() => SPA.toggleFullscreen('below')")
    _settle(page)
    f = _frame(page)
    assert f["open"] and f["fsMode"] and not f["layerHidden"]


def test_a_player_leaving_its_own_fullscreen_does_not_close_it(page):  # noqa: F811
    _open(page)
    page.evaluate("() => document.dispatchEvent(new Event('fullscreenchange'))")
    _settle(page)
    assert _frame(page)["open"]


@pytest.mark.parametrize(("vw", "vh"), [(390, 844), (844, 390), (1920, 1080)])
@pytest.mark.parametrize("frame_id", ["screen", "9:16", "20:9"])
def test_the_frame_fits_any_window_under_its_toolbar(page, vw, vh, frame_id):  # noqa: F811
    _open(page, vw, vh)
    _pick(page, frame_id)
    f = _frame(page)
    assert f["bar"]["left"] >= 0 and f["bar"]["right"] <= vw + 0.5
    assert f["box"]["top"] >= f["bar"]["bottom"] - 0.5
    assert f["box"]["left"] >= -0.5 and f["box"]["right"] <= vw + 0.5
    assert f["box"]["bottom"] <= vh + 0.5
    assert f["box"]["width"] >= 120 and f["box"]["height"] >= 60


def test_closing_gives_the_page_back_as_it_was(page):  # noqa: F811
    _open(page)
    page.locator("#fs-frame-cancel").click()
    _settle(page)
    left = page.evaluate(
        """() => {
            const vp = document.getElementById('view-preview');
            return {frameVar: vp.style.getPropertyValue('--fs-frame-aspect'), layout: vp.getAttribute('data-fs-layout'),
                    barVar: vp.style.getPropertyValue('--fs-frame-bar-h'),
                    inert: [...document.body.children].filter(el => el.inert).map(el => el.id || el.tagName),
                    bodyClass: document.body.className, transform: getComputedStyle(vp).transform};
        }"""
    )
    assert left["frameVar"] == ""
    assert left["layout"] is None, "the layout attribute would turn the next plain fullscreen into the below one"
    assert left["barVar"] == ""
    assert left["inert"] == [], "the page must be within reach again"
    assert "sy-fs-frame" not in left["bodyClass"]
    assert left["transform"] in ("none", "")
    assert json.dumps(left)


def test_the_keyboard_lands_on_the_chosen_frame_and_goes_back_where_it_came_from(page):  # noqa: F811
    _open(page, choice={"on": False, "frame": "4:3", "scale": None})
    assert _frame(page)["focus"] == "4:3", "opened, the toolbar has the keyboard, on the frame in use"
    page.keyboard.press(TAB)
    page.keyboard.press("Enter")
    _settle(page)
    f = _frame(page)
    assert [c["id"] for c in f["chips"] if c["checked"]] == ["20:9"], "the next chip, chosen from the keyboard"
    assert f["focus"] == "20:9", "repainting the chips must not drop the keyboard"
    # Signed out, as this page is, the render's controls are not displayed and
    # cannot take focus; a reviewer who opened the preview had them on screen.
    page.evaluate("() => document.querySelectorAll('[data-gh-only]').forEach(el => { el.style.display = ''; })")
    page.keyboard.press("Escape")
    _settle(page)
    page.wait_for_function("() => !document.getElementById('export-menu').hidden")
    assert page.evaluate("() => document.activeElement && document.activeElement.id") == "btn-burn-frame"


def test_the_page_behind_does_not_scroll(page):  # noqa: F811
    _open(page)
    assert _frame(page)["bodyOverflow"] == "hidden"
    page.keyboard.press("Escape")
    _settle(page)
    assert _frame(page)["bodyOverflow"] != "hidden"


def test_leaving_the_page_closes_it_and_keeps_nothing(page):  # noqa: F811
    before = {"on": False, "frame": "4:3", "scale": None}
    _open(page, choice=before)
    _pick(page, "9:16")
    page.evaluate("() => { location.hash = '#/'; }")
    page.wait_for_function("() => !document.getElementById('view-preview').hasAttribute('data-fs-frame')")
    _settle(page)
    f = _frame(page)
    assert f["layerHidden"] and not f["fsMode"]
    assert f["choice"] == before
    assert page.evaluate("() => document.getElementById('export-menu').hidden"), (
        "the menu belongs to the page that was left; it must not be opened over another"
    )


def test_space_presses_the_toolbars_buttons_instead_of_playing_the_video(page):  # noqa: F811
    """The preview's page-wide Space is play / pause; on a focused button it is that button's."""
    _open(page, choice={"on": False, "frame": "4:3", "scale": None})
    page.evaluate("() => { window.__plays = 0; SPA.togglePlay = () => { window.__plays++; }; }")
    page.keyboard.press(TAB)
    page.keyboard.press("Space")
    _settle(page)
    f = _frame(page)
    assert [c["id"] for c in f["chips"] if c["checked"]] == ["20:9"]
    page.locator("#fs-frame-done").focus()
    page.keyboard.press("Space")
    _settle(page)
    assert not _frame(page)["open"], "Space on Done is Done"
    assert page.evaluate("() => window.__plays") == 0


def test_escape_closes_the_preview_and_nothing_else(page):  # noqa: F811
    """One key, one surface: whatever else listens for Escape must see it already spent."""
    _open(page)
    page.evaluate(
        "() => document.addEventListener('keydown', e => { if (e.key === 'Escape') window.__spent = e.defaultPrevented; })"
    )
    page.keyboard.press("Escape")
    _settle(page)
    assert not _frame(page)["open"]
    assert page.evaluate("() => window.__spent") is True


def test_the_page_under_the_scrim_is_out_of_the_keyboards_reach(page):  # noqa: F811
    _open(page)
    reach = page.evaluate(
        """() => {
            const layer = document.getElementById('fs-frame-layer');
            const view = document.getElementById('view-preview');
            const others = [...document.body.children].filter(el =>
                el !== layer && el !== view && !['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE'].includes(el.tagName));
            return {others: others.length, reachable: others.filter(el => !el.inert).map(el => el.id || el.tagName),
                    layer: layer.inert, view: view.inert};
        }"""
    )
    assert reach["others"] > 0
    assert reach["reachable"] == []
    assert reach["layer"] is False and reach["view"] is False


def test_the_line_that_opens_it_is_read_as_what_it_says(page):  # noqa: F811
    """Its text is the render's frame and size; a label of its own would replace that for a screen reader."""
    page.evaluate("() => { localStorage.setItem('sy.fs_below_box', '1728x1080'); updateExportUi(); }")
    opener = page.evaluate(
        """() => { const b = document.getElementById('btn-burn-frame');
                   return {label: b.getAttribute('aria-label'), title: b.title, text: b.textContent.trim()}; }"""
    )
    assert opener["label"] is None
    assert opener["title"]
    assert "16:10" in opener["text"]


def test_going_to_another_talk_does_not_open_its_menu(page):  # noqa: F811
    _open(page)
    page.evaluate("() => { location.hash = '#/preview/1993-09-19_Another-Talk/Talk'; }")
    page.wait_for_function("() => !document.getElementById('view-preview').hasAttribute('data-fs-frame')")
    _settle(page)
    page.wait_for_timeout(50)
    assert page.evaluate("() => document.getElementById('export-menu').hidden")


def test_a_narrower_window_refits_the_frame_under_a_taller_toolbar(page):  # noqa: F811
    _open(page, 1280, 800)
    wide = _frame(page)
    page.set_viewport_size({"width": 380, "height": 800})
    _settle(page)
    narrow = _frame(page)
    assert narrow["bar"]["height"] > wide["bar"]["height"], "precondition: the chips wrapped"
    assert narrow["box"]["top"] >= narrow["bar"]["bottom"] - 0.5
    assert narrow["box"]["right"] <= 380.5


def test_a_frame_that_changes_shape_is_laid_out_again_though_the_window_did_not(page):  # noqa: F811
    """The band is laid out from the player container; in the preview only that changes."""
    _open(page)
    # Once first, so the layout is on record as done for this frame: the
    # second call is then the one that has to notice the change by itself.
    page.evaluate("async () => { await document.fonts.ready; layoutBelowBandIfStale(); layoutBelowBandIfStale(); }")
    _settle(page)
    before = _state(page)["font"]
    page.evaluate(
        """() => {
            document.getElementById('view-preview').style.setProperty('--fs-frame-aspect', String(9 / 16));
            layoutBelowBandIfStale();
        }"""
    )
    _settle(page)
    assert _state(page)["font"] < before * 0.7


def test_a_touch_screen_gets_no_exit_button_to_fade(page):  # noqa: F811
    """With no hover, real fullscreen shows an exit button that fades; the preview has its own ways out."""
    page.add_init_script(
        """(() => { const real = window.matchMedia.bind(window);
            window.matchMedia = q => /hover: hover/.test(q)
                ? {matches: false, media: q, addEventListener() {}, removeEventListener() {}} : real(q); })()"""
    )
    page.reload()
    page.wait_for_function("() => window.SPA && SPA.openFramePreview")
    page.evaluate(
        "() => { const vp = document.getElementById('view-preview'); vp.classList.add('active', 'fs-mode'); }"
    )
    _settle(page)
    assert page.evaluate("() => document.getElementById('view-preview').dataset.touchFs") == "visible", (
        "precondition: on this page real fullscreen does bring the touch chrome"
    )
    page.evaluate("() => document.getElementById('view-preview').classList.remove('fs-mode')")
    _open(page)
    assert page.evaluate("() => document.getElementById('view-preview').dataset.touchFs") == "off"
