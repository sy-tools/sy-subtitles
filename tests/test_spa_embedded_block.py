"""The embedded subtitle block under the video, outside fullscreen.

Once its handle has been used, the block holds the height of the talk's
tallest cue at the chosen letters, so the list under the video holds still
from cue to cue; untouched, it takes each cue's own height. The count comes
from the same probe the fullscreen layouts use, so only a real browser can
say whether what it counted is what the block draws.
"""

import pytest

from tests.test_spa_fs_subtitle_box import CUES, _settle, page, served_site  # noqa: F401 — fixtures

pytestmark = pytest.mark.e2e

# The longest word in the corpus: wider than a phone's line at any size.
OVERWIDE = "Слава Сахаджа-йоґа-Шрі-Матаджі-Нірмала"
TALK = [*CUES, OVERWIDE]
STORED_KEY = "sy.preview_subs_h.__default"


def _embedded(pg, vw, vh, stored, cues=TALK, wait_font=True):
    """Embedded preview of `cues`, the stored size applied by the real maybeInstallResize."""
    pg.set_viewport_size({"width": vw, "height": vh})
    pg.evaluate(
        """async ({cues, stored, key, waitFont}) => {
            const vp = document.getElementById('view-preview');
            previewState = {talkId: 't', videoSlug: 'v', subtitles: cues.map(text => ({text})),
                            srtLang: 'uk', edits: {}};
            vp.classList.add('active');
            vp.classList.remove('fs-mode');
            if (stored === null) localStorage.removeItem(key); else localStorage.setItem(key, stored);
            window.maybeInstallResize();
            if (waitFont) await document.fonts.load('32px "SY Subtitle Serif"', 'Яґ');
            layoutEmbeddedBlockIfStale();
        }""",
        {"cues": cues, "stored": stored, "key": STORED_KEY, "waitFont": wait_font},
    )
    _settle(pg)


def _block_h(pg):
    return pg.evaluate(
        "parseFloat(document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h'))"
    )


def _tallest_real(pg, cues=TALK):
    """Each cue drawn in the block itself with min-height lifted: the most it takes."""
    return pg.evaluate(
        """(cues) => {
            const ov = document.getElementById('subtitle-overlay');
            ov.style.removeProperty('height');
            ov.style.setProperty('min-height', '0', 'important');
            let most = 0;
            for (const text of cues) {
                fillFullscreenSubtitle(ov, text);
                most = Math.max(most, ov.offsetHeight);
            }
            ov.style.removeProperty('min-height');
            ov.textContent = '';
            return most;
        }""",
        cues,
    )


@pytest.mark.parametrize(
    ("vw", "vh", "stored"),
    [
        (1280, 800, "100"),
        (1280, 800, "186"),
        (1600, 900, "150"),
        (1600, 900, "75"),
        pytest.param(390, 844, "100", marks=pytest.mark.mobile),
        pytest.param(390, 844, "75", marks=pytest.mark.mobile),
    ],
)
def test_a_tuned_block_holds_the_tallest_cues_real_height(page, vw, vh, stored):  # noqa: F811
    _embedded(page, vw, vh, stored)
    block = _block_h(page)
    real = _tallest_real(page)
    assert real <= block <= real + 1, (block, real)


def test_an_overwide_word_breaks_inside_the_block_and_is_counted(page):  # noqa: F811
    _embedded(page, 390, 844, "100", cues=[OVERWIDE])
    r = page.evaluate(
        """(text) => {
            const ov = document.getElementById('subtitle-overlay');
            ov.style.removeProperty('height');
            fillFullscreenSubtitle(ov, text);
            const font = parseFloat(getComputedStyle(ov).fontSize);
            const word = ov.querySelectorAll('.fs-word')[1];
            return {scrollW: ov.scrollWidth, clientW: ov.clientWidth, h: ov.offsetHeight,
                    wordLines: Math.round(word.getBoundingClientRect().height / (font * BURN_GEOMETRY.lineAdvance))};
        }""",
        OVERWIDE,
    )
    assert r["wordLines"] > 1, r
    assert r["scrollW"] <= r["clientW"], r
    assert r["h"] <= _block_h(page), r


HYPHENATED_CUE = "Тоді вони прийшли до Сахаджа-йоґи-Шрі-Матаджі і сказали так"


def test_a_hyphenated_word_that_fits_is_never_broken_after_its_hyphen(page):  # noqa: F811
    # The burn breaks only at spaces; a browser left to itself also breaks
    # after a hyphen, which would put a line on screen the burn never draws.
    _embedded(page, 1280, 800, "100", cues=[HYPHENATED_CUE])
    r = page.evaluate(
        """(text) => {
            const ov = document.getElementById('subtitle-overlay');
            ov.style.removeProperty('height');
            const font = parseFloat(getComputedStyle(ov).fontSize);
            const probe = document.createElement('span');
            probe.style.cssText = 'white-space: nowrap; position: absolute; visibility: hidden';
            probe.textContent = text.split(' ').find(x => x.includes('-'));
            ov.appendChild(probe);
            const natural = probe.getBoundingClientRect().width;
            probe.remove();
            const broken = [];
            let wrappedAtLineStart = 0;
            for (let w = 700; w >= 200; w -= 7) {
                ov.style.width = w + 'px';
                fillFullscreenSubtitle(ov, text);
                const words = [...ov.querySelectorAll('.fs-word')];
                const word = words.find(x => x.textContent.includes('-'));
                const cs = getComputedStyle(ov);
                const textW = ov.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
                const lines = Math.round(word.getBoundingClientRect().height / (font * BURN_GEOMETRY.lineAdvance));
                if (word.getBoundingClientRect().top > words[0].getBoundingClientRect().top) wrappedAtLineStart++;
                if (lines > 1 && natural <= textW) broken.push({w, lines, natural, textW});
            }
            ov.style.removeProperty('width');
            return {broken, wrappedAtLineStart};
        }""",
        HYPHENATED_CUE,
    )
    assert r["wrappedAtLineStart"] > 0, r
    assert r["broken"] == [], r


def test_the_list_under_the_video_holds_still_between_cues(page):  # noqa: F811
    _embedded(page, 1280, 800, "150")
    tops = page.evaluate(
        """(texts) => {
            const ov = document.getElementById('subtitle-overlay');
            const list = document.querySelector('#view-preview .preview-list');
            return texts.map(text => {
                if (text) fillFullscreenSubtitle(ov, text); else ov.textContent = '';
                return list.getBoundingClientRect().top;
            });
        }""",
        [CUES[0], "Так.", "", CUES[-1]],
    )
    assert max(tops) - min(tops) < 0.6, tops


def test_an_untouched_block_has_no_height_of_its_own(page):  # noqa: F811
    _embedded(page, 1280, 800, None)
    r = page.evaluate(
        """(long) => {
            const vp = document.getElementById('view-preview');
            const ov = document.getElementById('subtitle-overlay');
            fillFullscreenSubtitle(ov, 'Так.');
            const short = ov.offsetHeight;
            fillFullscreenSubtitle(ov, long);
            return {prop: vp.style.getPropertyValue('--preview-subs-block-h'), short, long: ov.offsetHeight};
        }""",
        CUES[0],
    )
    assert r["prop"] == ""
    assert r["short"] < r["long"], r


def test_an_edit_that_lengthens_a_cue_grows_the_block(page):  # noqa: F811
    _embedded(page, 1280, 800, "150", cues=["Так."])
    before = _block_h(page)
    page.evaluate("(text) => { previewState.edits = {uk: {0: text}}; updateClearBtn(); }", CUES[0])
    assert _block_h(page) > before


def test_the_block_bails_in_fullscreen_and_at_zero_width(page):  # noqa: F811
    _embedded(page, 1280, 800, "150")
    before = page.evaluate("document.getElementById('view-preview').style.getPropertyValue('--preview-subs-block-h')")
    assert before != ""
    r = page.evaluate(
        """() => {
            const vp = document.getElementById('view-preview');
            const read = () => vp.style.getPropertyValue('--preview-subs-block-h');
            vp.classList.add('fs-mode');
            const inFs = [layoutEmbeddedBlock(), read()];
            vp.classList.remove('fs-mode');
            const container = vp.querySelector('.player-container');
            container.style.display = 'none';
            const hidden = [layoutEmbeddedBlock(), read()];
            container.style.removeProperty('display');
            return {inFs, hidden};
        }"""
    )
    assert r["inFs"] == [0, before]
    assert r["hidden"] == [0, before]


def test_the_block_relays_out_when_the_subtitle_face_lands(page):  # noqa: F811
    held = []
    page.route("**/fonts/SYSubtitleSerif-Regular.ttf", lambda route: held.append(route))
    _embedded(page, 1280, 800, "150", wait_font=False)
    assert held, "the block's first layout must have asked for the subtitle face"
    page.evaluate(
        """() => {
            window.__laidOutAt = [];
            // Not layoutEmbeddedBlock: the resizers' 400ms fallback calls that
            // anyway, and would hide a font path that never fires.
            const real = layoutEmbeddedBlockIfStale;
            window.layoutEmbeddedBlockIfStale = function() {
                window.__laidOutAt.push(subtitleFaceLanded);
                return real.apply(this, arguments);
            };
        }"""
    )
    landed_before = page.evaluate("subtitleFaceLanded")
    for route in held:
        route.continue_()
    page.unroute("**/fonts/SYSubtitleSerif-Regular.ttf")
    page.evaluate("() => document.fonts.load('32px \"SY Subtitle Serif\"', 'Яґ')")
    page.wait_for_function("(n) => window.__laidOutAt.some(f => f > n)", arg=landed_before)
    block = _block_h(page)
    real = _tallest_real(page)
    assert real <= block <= real + 1, (block, real)


def test_a_face_the_block_is_not_drawn_in_leaves_the_count_as_it_is(page):  # noqa: F811
    # Half a dozen faces land while a page opens, and a phone takes tens of
    # milliseconds to lay out a talk's words.
    _embedded(page, 1280, 800, "150")
    laid_out = page.evaluate(
        """async () => {
            let added = 0;
            const count = (list) => list.forEach(m => { if (m.target.id === 'talk-metrics') added += m.addedNodes.length; });
            const watch = new MutationObserver(count);
            watch.observe(document.getElementById('view-preview'), {childList: true, subtree: true});
            const load = async (face) => {
                document.fonts.add(face);
                // The page's own faces are there from the start; of one added later
                // an engine does not always tell it.
                watchFontFaces();
                await face.load();
                await new Promise(r => setTimeout(r));
                count(watch.takeRecords());
                const n = added;
                added = 0;
                return n;
            };
            const file = 'url(fonts/SYSubtitleSerif-Regular.ttf)';
            return [await load(new FontFace('Another Face', file)), await load(new FontFace('SY Subtitle Serif', file))];
        }"""
    )
    assert laid_out == [0, len(set(TALK))]


@pytest.mark.mobile
def test_a_turned_phone_keeps_the_faces_it_has(page):  # noqa: F811
    """Chromium makes every face of a stylesheet anew when a media query in that sheet flips.

    The subtitle's own then lands again, and the whole talk's lines are counted
    again. And one that lands while another font is on its way is not noticed at
    all, so the block stays as the fallback had it.
    """
    page.set_viewport_size({"width": 390, "height": 844})
    faces = page.evaluate_handle("[...document.fonts]")
    for width, height in ((844, 390), (390, 844)):
        page.set_viewport_size({"width": width, "height": height})
        _settle(page)
        kept = page.evaluate("(was) => [...document.fonts].filter((face) => was.includes(face)).length", faces)
        assert kept == page.evaluate("(was) => was.length", faces) > 0, f"turned to {width}x{height}"


@pytest.mark.mobile
def test_a_phone_width_changes_the_letters(page):  # noqa: F811
    _embedded(page, 390, 844, None)
    font = "parseFloat(getComputedStyle(document.getElementById('subtitle-overlay')).fontSize)"
    page.locator("#preview-subs-resize").focus()
    page.keyboard.press("ArrowUp")
    page.keyboard.press("ArrowUp")
    assert page.evaluate(font) == pytest.approx(0.32 * 76, abs=0.05)
    page.keyboard.press("ArrowDown")
    assert page.evaluate(font) == pytest.approx(0.32 * 88, abs=0.05)


def test_the_first_drag_jumps_to_the_talks_height(page):  # noqa: F811
    _embedded(page, 1280, 800, None)
    tuned = page.evaluate(
        """() => {
            const handle = document.getElementById('preview-subs-resize');
            const ptr = (type, clientY) => new PointerEvent(type, { button: 0, clientY, pointerId: 1, bubbles: true });
            handle.dispatchEvent(ptr('pointerdown', 500));
            for (let dy = 10; dy <= 40; dy += 10) window.dispatchEvent(ptr('pointermove', 500 + dy));
            window.dispatchEvent(ptr('pointerup', 540));
            return document.getElementById('view-preview').getAttribute('data-subs-tuned');
        }"""
    )
    assert tuned == "1"
    block = _block_h(page)
    real = _tallest_real(page)
    assert real <= block <= real + 1, (block, real)


def test_a_layout_lets_go_of_a_gap_hold_taller_than_the_block(page):  # noqa: F811
    _embedded(page, 1280, 800, "150")
    r = page.evaluate(
        """() => {
            const ov = document.getElementById('subtitle-overlay');
            ov.textContent = '';
            ov.style.setProperty('height', '500px', 'important');
            layoutEmbeddedBlock();
            return {pin: ov.style.getPropertyValue('height'), h: ov.offsetHeight};
        }"""
    )
    assert r["pin"] == "", r
    assert abs(r["h"] - _block_h(page)) <= 1, r


def test_the_probe_is_as_wide_as_the_text_box_at_a_fractional_width(page):  # noqa: F811
    _embedded(page, 1280, 800, "150")
    r = page.evaluate(
        """() => {
            const ov = document.getElementById('subtitle-overlay');
            ov.style.width = '700.6px';
            const seen = [];
            const real = measureTalkLines;
            window.measureTalkLines = function(container, texts, textW) {
                seen.push(textW);
                return real.apply(this, arguments);
            };
            try { layoutEmbeddedBlock(); } finally { window.measureTalkLines = real; }
            const cs = getComputedStyle(ov);
            const box = ov.getBoundingClientRect().width
                - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
                - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth);
            return {seen, box};
        }"""
    )
    assert r["seen"] == [pytest.approx(r["box"], abs=1e-3)], r


def test_the_block_follows_its_own_width_without_a_window_resize(page):  # noqa: F811
    # A classic scrollbar appearing once the list renders narrows the block
    # and fires no window resize.
    _embedded(page, 1280, 800, "150")
    wide = _block_h(page)
    page.evaluate(
        """() => new Promise(resolve => {
            document.getElementById('subtitle-overlay').style.width = '420px';
            requestAnimationFrame(() => requestAnimationFrame(resolve));
        })"""
    )
    block = _block_h(page)
    real = _tallest_real(page)
    assert block > wide, (block, wide)
    assert real <= block <= real + 1, (block, real)


@pytest.mark.parametrize(
    ("vw", "stored"),
    [(1280, "75"), (1280, "100"), (1280, "186"), (1280, "300"), (960, "150"), (960, "400"), (390, "75"), (390, "200")],
)
def test_the_drawn_letters_are_what_the_js_twin_says(page, vw, stored):  # noqa: F811
    # The handle's range and slope are worked out from embeddedLetterPx, while
    # the block is drawn by the CSS rule it copies: the two must agree.
    _embedded(page, vw, 800, stored)
    got = page.evaluate(
        """(stored) => {
            const container = document.querySelector('#view-preview .player-container');
            const cqw = container.getBoundingClientRect().width;
            return {
                drawn: parseFloat(getComputedStyle(document.getElementById('subtitle-overlay')).fontSize),
                twin: embeddedLetterPx(Number(stored), cqw),
            };
        }""",
        stored,
    )
    assert got["drawn"] == pytest.approx(got["twin"], abs=0.02), got


@pytest.mark.parametrize("vw", [1280, pytest.param(390, marks=pytest.mark.mobile)])
def test_the_handle_tops_out_where_the_drawn_letters_stop_growing(page, vw):  # noqa: F811
    _embedded(page, vw, 800, "1000")
    got = page.evaluate(
        """() => {
            const container = document.querySelector('#view-preview .player-container');
            return {
                applied: parseFloat(document.documentElement.style.getPropertyValue('--preview-subs-h')),
                top: embeddedValueRange(container.getBoundingClientRect().width).max,
            };
        }"""
    )
    assert got["applied"] == pytest.approx(got["top"], abs=1e-6), got


@pytest.mark.parametrize("vw", [1280, 420, 390])
def test_the_styleguide_example_holds_its_cue_like_a_tuned_block(served_site, browser, vw):  # noqa: F811
    ctx = browser.new_context(viewport={"width": vw, "height": 900})
    try:
        pg = ctx.new_page()
        pg.goto(served_site.replace("index.html", "styleguide.html"))
        pg.wait_for_load_state("load")
        r = pg.evaluate(
            """async () => {
                await document.fonts.ready;
                const vp = document.getElementById('view-preview');
                const ov = document.getElementById('subtitle-overlay');
                const cs = getComputedStyle(ov);
                const box = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom)
                    + parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
                return {block: parseFloat(vp.style.getPropertyValue('--preview-subs-block-h')),
                        drawn: ov.offsetHeight,
                        content: ov.querySelector('.fs-text').getBoundingClientRect().height + box,
                        twoLines: box + 2 * BURN_GEOMETRY.lineAdvance * parseFloat(cs.fontSize)};
            }"""
        )
    finally:
        ctx.close()
    assert r["content"] <= r["block"] + 0.5, r
    assert r["block"] >= r["twoLines"] - 0.5, r
    assert r["drawn"] == pytest.approx(r["block"], abs=1), r


def test_a_line_count_made_in_one_mode_is_not_reused_in_the_other(page):  # noqa: F811
    # Same cues, width and letters: only the word box rules differ, and an
    # over-wide word breaks inside itself only outside fullscreen.
    _embedded(page, 1280, 800, "150", cues=[OVERWIDE])
    r = page.evaluate(
        """(texts) => {
            const vp = document.getElementById('view-preview');
            const container = document.getElementById('subtitle-overlay').parentNode;
            const fresh = () => { _talkLinesCache = {key: '', lines: 0}; return measureTalkLines(container, texts, 200, 32); };
            const embedded = fresh();
            vp.classList.add('fs-mode');
            const fsAfterEmbedded = measureTalkLines(container, texts, 200, 32);
            const fs = fresh();
            vp.classList.remove('fs-mode');
            const embeddedAfterFs = measureTalkLines(container, texts, 200, 32);
            return {embedded, fsAfterEmbedded, fs, embeddedAfterFs};
        }""",
        [OVERWIDE],
    )
    assert r["embedded"] != r["fs"], r
    assert r["fsAfterEmbedded"] == r["fs"], r
    assert r["embeddedAfterFs"] == r["embedded"], r


def test_an_untouched_block_is_not_laid_out_on_an_edit(page):  # noqa: F811
    # A keystroke in the edit list ends in updateClearBtn: an untouched viewer
    # must not pay for the talk's count on each one.
    _embedded(page, 1280, 800, None)
    calls = page.evaluate(
        """(text) => {
            let calls = 0;
            const real = layoutEmbeddedBlock;
            window.layoutEmbeddedBlock = function() { calls++; return real.apply(this, arguments); };
            previewState.edits = {uk: {0: text}};
            updateClearBtn();
            window.layoutEmbeddedBlock = real;
            return calls;
        }""",
        CUES[0] + " і ще",
    )
    assert calls == 0
