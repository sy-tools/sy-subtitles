"""Fullscreen with the subtitles below the video (Shift+F, the second button).

The band must leave the picture alone (the speaker's face), span the screen
rather than the video, and hold one height for the whole talk — a band that
followed each cue would bounce the video above it. The overlay layout (F) keeps
drawing what the burn renders; tests/test_spa_fs_subtitle_box.py holds that.
"""

import pytest

from tests.test_spa_fs_subtitle_box import CUES, _settle, page, served_site  # noqa: F401 — fixtures

pytestmark = pytest.mark.e2e

SHORT = "Так."


def _enter_below(pg, vw, vh, cues=CUES, aspect="16 / 9", provider=None):
    pg.set_viewport_size({"width": vw, "height": vh})
    pg.evaluate(
        """({cues, aspect, provider}) => {
            const vp = document.getElementById('view-preview');
            if (provider) vp.dataset.provider = provider; else delete vp.dataset.provider;
            const fr = document.getElementById('vimeo-player');
            fr.src = 'about:blank#loaded';
            fr.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;border:0;';
            previewState = {subtitles: cues.map(text => ({text})), srtLang: 'uk', edits: {}};
            vp.classList.add('active', 'fs-mode');
            vp.setAttribute('data-fs-layout', 'below');
            vp.style.setProperty('--preview-aspect', aspect);
            layoutBelowBand();
        }""",
        {"cues": cues, "aspect": aspect, "provider": provider},
    )
    _settle(pg)


def _show(pg, text):
    """A cue in the band as the render loop puts it there: filled, then set even."""
    pg.evaluate(
        """(text) => {
            const ov = document.getElementById('subtitle-overlay');
            if (!text) { ov.textContent = ''; return; }
            fillFullscreenSubtitle(ov, text);
            BalanceLines.balanceSubtitle(ov);
        }""",
        text,
    )


def _state(pg):
    return pg.evaluate(
        """() => {
            const rect = el => { const r = el.getBoundingClientRect();
                return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height}; };
            const ov = document.getElementById('subtitle-overlay');
            const cs = getComputedStyle(ov);
            const h = document.getElementById('fs-subs-resize');
            return {
                band: rect(ov),
                wrap: rect(document.querySelector('#view-preview .video-wrap')),
                iframe: rect(document.getElementById('vimeo-player')),
                handle: Object.assign(rect(h), {display: getComputedStyle(h).display}),
                font: parseFloat(cs.fontSize),
                bg: cs.backgroundImage,
                bgColor: cs.backgroundColor,
                color: cs.color,
                textShadow: cs.textShadow,
                overflows: ov.scrollHeight > ov.clientHeight + 1,
                scale: document.documentElement.style.getPropertyValue('--fs-below-scale'),
                stored: localStorage.getItem('sy.fs_below_scale'),
                burnScale: document.documentElement.style.getPropertyValue('--preview-subs-scale'),
                burnStored: localStorage.getItem('sy.preview_subs_h.__default'),
            };
        }"""
    )


@pytest.mark.parametrize(("vw", "vh"), [(1280, 800), (2560, 1080), pytest.param(844, 390, marks=pytest.mark.mobile)])
@pytest.mark.parametrize("provider", ["vimeo", "yt"])
def test_the_band_spans_the_screen_under_the_video(page, vw, vh, provider):  # noqa: F811
    _enter_below(page, vw, vh, provider=provider)
    _show(page, CUES[0])
    s = _state(page)
    assert s["band"]["left"] == pytest.approx(0, abs=0.6)
    assert s["band"]["width"] == pytest.approx(vw, abs=0.6)
    assert s["band"]["bottom"] == pytest.approx(vh, abs=0.6)
    assert s["iframe"]["bottom"] <= s["band"]["top"] + 0.6, "the video must end where the band begins"
    assert s["wrap"]["height"] == pytest.approx(vh - s["band"]["height"], abs=0.6)


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_the_band_is_one_plane_with_the_letterbox_in_the_themes_text_colour(page, theme):  # noqa: F811
    page.evaluate("(t) => document.documentElement.setAttribute('data-theme', t)", theme)
    _enter_below(page, 1280, 800)
    _show(page, CUES[0])
    s = _state(page)
    assert s["bg"] == "none"
    letterbox = page.evaluate(
        "() => { const d = document.createElement('div');"
        " d.style.background = 'var(--player-letterbox, transparent)';"
        " document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; }"
    )
    assert s["bgColor"] == letterbox
    assert s["textShadow"] == "none"
    assert s["color"] == page.evaluate(
        "() => { const d = document.createElement('div'); d.style.color = 'var(--fg)';"
        " document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove(); return c; }"
    )


_PAINTED_AT = """([x, y]) => {
    for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
        const c = getComputedStyle(el).backgroundColor;
        if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
    }
    return null;
}"""


# A video narrower than the screen leaves margins beside it. They are the
# video's letterbox, as YouTube's always were: Vimeo's showed the fullscreen
# surface instead, a grey frame between the picture and a black band.
@pytest.mark.parametrize("provider", [None, "yt"])
@pytest.mark.parametrize("layout", ["below", None])
@pytest.mark.parametrize("theme", ["light", "dark"])
def test_the_margins_beside_a_narrow_video_are_its_letterbox(page, theme, layout, provider):  # noqa: F811
    page.evaluate("(t) => document.documentElement.setAttribute('data-theme', t)", theme)
    _enter_below(page, 1280, 800, aspect="4 / 3", provider=provider)
    if layout is None:
        page.evaluate("document.getElementById('view-preview').removeAttribute('data-fs-layout'); layoutBelowBand()")
        _settle(page)
    s = _state(page)
    assert s["iframe"]["width"] < 1200, s["iframe"]
    letterbox = page.evaluate(
        "() => { const d = document.createElement('div');"
        " d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:var(--player-letterbox, transparent)';"
        " document.getElementById('view-preview').appendChild(d);"
        " const c = getComputedStyle(d).backgroundColor; d.remove(); return c; }"
    )
    expected = (
        letterbox
        if letterbox != "rgba(0, 0, 0, 0)"
        else page.evaluate("getComputedStyle(document.getElementById('view-preview')).backgroundColor")
    )
    page.evaluate("document.querySelectorAll('.fs-idle-shield').forEach(e => e.style.visibility = 'hidden')")
    assert page.evaluate(_PAINTED_AT, [8, 200]) == expected
    assert page.evaluate(_PAINTED_AT, [1272, 200]) == expected


def test_the_band_holds_its_height_across_cues_and_gaps(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    heights = []
    for text in (CUES[0], SHORT, "", CUES[-1]):
        _show(page, text)
        heights.append(_state(page)["band"]["height"])
    assert max(heights) - min(heights) < 0.6, heights


def test_the_longest_cue_fits_the_band(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    _show(page, CUES[0])
    assert not _state(page)["overflows"]


def test_a_talk_of_short_cues_gets_a_lower_band(page):  # noqa: F811
    _enter_below(page, 1280, 800, cues=[SHORT])
    short = _state(page)["band"]["height"]
    _enter_below(page, 1280, 800)
    assert _state(page)["band"]["height"] > short + 10


def test_a_16_9_screen_opens_at_the_overlay_layouts_font(page):  # noqa: F811
    _enter_below(page, 1920, 1080)
    assert _state(page)["font"] == pytest.approx(1920 * 0.04, abs=0.6)


@pytest.mark.parametrize(("vw", "vh"), [pytest.param(390, 844, marks=pytest.mark.mobile), (1280, 800)])
def test_the_band_never_takes_more_than_its_share_of_the_height(page, vw, vh):  # noqa: F811
    page.evaluate("() => document.documentElement.style.setProperty('--fs-below-scale', '4')")
    _enter_below(page, vw, vh)
    assert _state(page)["band"]["height"] <= 0.45 * vh + 1


def _drag(pg, dy):
    s = _state(pg)
    x = s["handle"]["left"] + s["handle"]["width"] / 2
    y = s["handle"]["top"] + s["handle"]["height"] / 2
    pg.mouse.move(x, y)
    pg.mouse.down()
    pg.mouse.move(x, y + dy / 2)
    pg.mouse.move(x, y + dy)
    pg.mouse.up()
    pg.evaluate("() => layoutBelowBand()")
    _settle(pg)


def test_the_handle_spans_the_bands_top_edge_and_stays_off_the_video(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    s = _state(page)
    assert s["handle"]["display"] == "block"
    assert s["handle"]["left"] == pytest.approx(0, abs=1)
    assert s["handle"]["width"] == pytest.approx(1280, abs=1)
    assert s["handle"]["top"] == pytest.approx(s["band"]["top"], abs=1)
    assert s["handle"]["top"] >= s["iframe"]["bottom"] - 0.6, "the strip must not take the player's clicks"


def test_the_grip_is_a_line_across_the_whole_edge(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    width = page.evaluate(
        "() => parseFloat(getComputedStyle(document.getElementById('fs-subs-resize'), '::before').width)"
    )
    assert width == pytest.approx(1280, abs=1)


def test_dragging_up_grows_the_font_and_stores_its_own_scale(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    before = _state(page)
    _drag(page, -40)
    after = _state(page)
    assert after["font"] > before["font"]
    assert after["band"]["top"] < before["band"]["top"]
    assert float(after["stored"]) == pytest.approx(float(after["scale"]), abs=1e-6)
    assert after["burnScale"] == "", "the burn's scale must not move"
    assert after["burnStored"] is None


def test_a_double_click_resets_the_below_scale(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    first = _state(page)
    _drag(page, -40)
    s = _state(page)
    page.mouse.dblclick(s["handle"]["left"] + s["handle"]["width"] / 2, s["handle"]["top"] + s["handle"]["height"] / 2)
    page.evaluate("() => layoutBelowBand()")
    _settle(page)
    after = _state(page)
    assert after["stored"] is None
    assert after["scale"] == ""
    assert after["font"] == pytest.approx(first["font"], abs=0.1)


def test_the_button_opens_the_below_layout(page):  # noqa: F811
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("() => { document.getElementById('view-preview').classList.add('active'); }")
    page.click("#btn-fullscreen-below")
    assert page.evaluate("() => document.getElementById('view-preview').getAttribute('data-fs-layout')") == "below"
    assert page.evaluate("() => document.getElementById('view-preview').classList.contains('fs-mode')")


def test_plain_fullscreen_after_below_is_the_overlay_layout(page):  # noqa: F811
    page.set_viewport_size({"width": 1280, "height": 800})
    page.evaluate("() => { document.getElementById('view-preview').classList.add('active'); }")
    page.evaluate("() => { SPA.toggleFullscreen('below'); SPA.toggleFullscreen(); SPA.toggleFullscreen('overlay'); }")
    assert page.evaluate("() => document.getElementById('view-preview').getAttribute('data-fs-layout')") is None


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_the_grip_is_drawn_in_the_themes_text_colour(page, theme):  # noqa: F811
    page.evaluate("(t) => document.documentElement.setAttribute('data-theme', t)", theme)
    _enter_below(page, 1280, 800)
    grip, fg = page.evaluate(
        """() => {
            const g = getComputedStyle(document.getElementById('fs-subs-resize'), '::before').backgroundColor;
            const d = document.createElement('div'); d.style.color = 'var(--fg)';
            document.body.appendChild(d); const c = getComputedStyle(d).color; d.remove();
            return [g, c];
        }"""
    )
    assert grip == fg, "a white grip vanishes on the light band"


def test_the_handle_stays_while_the_pointer_is_the_players(page):  # noqa: F811
    _enter_below(page, 1280, 800)
    page.evaluate("() => { document.getElementById('fs-idle-shield').dataset.state = 'vimeo'; }")
    assert _state(page)["handle"]["display"] == "block", "the player's menus open upwards, never over the band"


_FULL_COUNT = """(scale) => {
    document.documentElement.style.setProperty('--fs-below-scale', String(scale));
    layoutBelowBand();
    const view = document.getElementById('view-preview');
    const container = view.querySelector('.player-container');
    const font = parseFloat(view.style.getPropertyValue('--fs-below-font'));
    const textW = container.clientWidth - 2 * parseFloat(view.style.getPropertyValue('--fs-below-side'));
    const probe = document.createElement('div');
    probe.className = 'talk-probe';
    probe.style.width = textW + 'px';
    probe.style.fontSize = font + 'px';
    container.appendChild(probe);
    talkCueTexts().forEach(text => {
        const cue = document.createElement('div');
        fillFullscreenSubtitle(cue, text);
        probe.appendChild(cue);
    });
    const heights = Array.from(probe.children, c => c.getBoundingClientRect().height);
    probe.remove();
    return {band: Number(view.dataset.belowLines), full: linesFromHeights(heights, font, BURN_GEOMETRY)};
}"""


# Text is drawn in the face a moment before the page hears that it landed, and
# a count made between the two sets the fallback's words against cues laid out in
# the face. The page asked for this promise first, so it has heard by then.
_FACE_HEARD = """() => Promise.all(Array.from(document.fonts)
    .filter(face => face.family.includes('SY Subtitle Serif')).map(face => face.loaded))"""


@pytest.mark.parametrize(("vw", "vh"), [(1280, 800), (1600, 900), (844, 390)])
def test_the_band_counts_the_lines_every_cue_laid_out_would(page, vw, vh):  # noqa: F811
    _enter_below(page, vw, vh)
    page.evaluate(_FACE_HEARD)
    for scale in (0.5, 0.75, 0.9, 1, 1.1, 1.3, 1.7, 2.4, 3.2):
        got = page.evaluate(_FULL_COUNT, scale)
        assert got["band"] == got["full"], (scale, got)


def test_a_new_size_lays_out_only_the_cues_that_can_be_the_longest(page):  # noqa: F811
    # A drag of the size line asks for a new size every frame: laying the whole
    # talk out each time froze the page. Small steps near 1 leave no cue in
    # doubt, so the sweep ends on a size that does: the watch must see a few.
    _enter_below(page, 1280, 800)
    laid_out = page.evaluate(
        """() => {
            let added = 0;
            const watch = new MutationObserver(list => list.forEach(m => {
                if (m.target.id === 'talk-probe') added += m.addedNodes.length;
            }));
            watch.observe(document.querySelector('#view-preview .player-container'), {childList: true, subtree: true});
            for (const scale of [1.01, 1.02, 1.03, 1.04, 1.05, 0.5]) {
                document.documentElement.style.setProperty('--fs-below-scale', String(scale));
                layoutBelowBand();
            }
            const records = watch.takeRecords();
            records.forEach(m => { if (m.target.id === 'talk-probe') added += m.addedNodes.length; });
            watch.disconnect();
            return added;
        }"""
    )
    assert laid_out > 0, "the probe id the watch filters on must be the one measureTalkLines writes"
    assert laid_out < 5 * len(CUES) / 10, laid_out


def test_an_edited_cue_lays_out_only_its_own_words(page):  # noqa: F811
    # Every keystroke in the edit list recounts a tuned block's lines, and the
    # words of a whole talk cost tens of milliseconds a key on a laptop.
    _enter_below(page, 1280, 800)
    got = page.evaluate(
        """() => {
            const container = document.querySelector('#view-preview .player-container');
            const texts = talkCueTexts();
            talkCueMetrics(container, texts);
            let added = 0;
            const watch = new MutationObserver(list => list.forEach(m => {
                if (m.target.id === 'talk-metrics') added += m.addedNodes.length;
            }));
            watch.observe(container, {childList: true, subtree: true});
            const edited = texts.slice();
            edited[1] = edited[1] + ' так';
            const metrics = talkCueMetrics(container, edited);
            watch.takeRecords().forEach(m => { if (m.target.id === 'talk-metrics') added += m.addedNodes.length; });
            watch.disconnect();
            return {added, cues: metrics.length, words: metrics[1].words.length, was: talkCueMetrics(container, texts)[1].words.length};
        }"""
    )
    assert got["added"] == 1, got
    assert got["words"] == got["was"] + 1, got


def test_the_band_recounts_once_its_own_font_has_landed(page):  # noqa: F811
    # The page's other fonts can still be loading when the subtitle face lands,
    # so no "all fonts done" event says the words measured so far were the
    # fallback's: a font that never answers holds that event off here.
    held = []
    page.route("**/fonts/SYSubtitleSerif-Regular.ttf", lambda route: held.append(route))
    page.route("**/never-a-font.woff2", lambda route: None)
    page.evaluate(
        """() => {
            const face = new FontFace('Never A Font', 'url(never-a-font.woff2)');
            document.fonts.add(face);
            face.load().catch(() => {});
        }"""
    )
    _enter_below(page, 1280, 800)
    assert held, "the band's first layout must have asked for the subtitle face"
    for route in held:
        route.continue_()
    page.unroute("**/fonts/SYSubtitleSerif-Regular.ttf")
    assert page.evaluate(
        """async () => {
            await document.fonts.load('40px "SY Subtitle Serif"', 'Яґ');
            // The page counts a landing by the face's own promise, and WebKit
            // runs what waits on that one only after it has settled load().
            await [...document.fonts].find((f) => f.family.includes('SY Subtitle Serif')).loaded;
            return document.fonts.check('40px "SY Subtitle Serif"', 'Яґ');
        }"""
    )
    assert page.evaluate("() => document.fonts.status") == "loading", "the all-fonts signals must still be held off"
    for scale in (0.5, 0.75, 1, 1.3):
        got = page.evaluate(_FULL_COUNT, scale)
        assert got["band"] == got["full"], (scale, got)
    # The counts can agree by luck where the fallback is as wide as the face
    # (Georgia on a Mac); the words' widths cannot.
    kept, fresh = page.evaluate(
        """() => {
            const container = document.querySelector('#view-preview .player-container');
            const texts = talkCueTexts();
            const kept = talkCueMetrics(container, texts)[0].words;
            const probe = document.createElement('div');
            probe.className = 'talk-probe talk-probe--unbroken';
            probe.style.fontSize = TALK_METRICS_PX + 'px';
            container.appendChild(probe);
            const cue = document.createElement('div');
            fillFullscreenSubtitle(cue, texts[0]);
            probe.appendChild(cue);
            const fresh = Array.from(cue.querySelectorAll('.fs-word'), w => w.getBoundingClientRect().width);
            probe.remove();
            return [kept, fresh];
        }"""
    )
    assert kept == pytest.approx(fresh, abs=0.01)
