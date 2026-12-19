"""The burned band against fullscreen's "subtitles below", line by line, in pixels.

The overlay layout has tests/test_burn_preview_fidelity.py; this is the same
loop for the layout with the text under the picture. A viewport stands for the
frame: Chromium lays the band out in it, the burner plans the same frame and
libass draws its text, and the ink of each line must land in the same place.
"""

import io
import os

import pytest
from PIL import Image

from tests import libass_frame
from tests.test_spa_fs_below import _enter_below, _show
from tests.test_spa_fs_subtitle_box import page, served_site  # noqa: F401 — fixtures
from tools.burn_below import FramePlan, band_height, below_layout
from tools.burn_subtitles import DEFAULT_FONT_FILE, build_below_ass_document, cue_line_counter, text_measurer

pytestmark = [
    pytest.mark.e2e,
    pytest.mark.skipif(
        not libass_frame.available() and not os.environ.get("REQUIRE_LIBASS"),
        reason="libass is not installed (set REQUIRE_LIBASS to make this a failure)",
    ),
]

CUES = [
    "Але коли ви на півдорозі, коли ваша необізнаність стосується вас самих,",
    "літак, що летів до Вашингтона, а не до Нью-Йорка,",
    "Це перше попередження, яке Я хочу вам дати, бо тепер ми вирушаємо вглиб Махараштри.",
    "Тоді починається інтроспекція.",
]

# Light ink on the dark theme's black band: only glyph ink is this bright.
INK_THRESHOLD = 160


# Side to side the two agree to about 3% of the em, as the overlay burn's
# fidelity test holds them: a line broken elsewhere is off by a word.
def _tolerance_px(font_px):
    return max(2, 0.03 * font_px)


# Up and down they are given twice that. The text hangs from the band's top
# pad in both, but each rasteriser settles the baseline on its own pixel:
# measured, Chromium draws 0-1 px higher than libass on macOS and 2-3 px
# higher on Linux at 50-70 px type. A cue in the wrong place is off by the
# pad (a third of an em) or by a line — far past this.
def _vertical_tolerance_px(font_px):
    return max(3, 0.06 * font_px)


def _cue(index, text):
    return {"idx": index + 1, "start_ms": index * 1000, "end_ms": index * 1000 + 900, "text": text}


def _planned(width, height, scale):
    cues = [_cue(i, t) for i, t in enumerate(CUES)]
    font, lines = below_layout(width, height, scale, cue_line_counter(cues, DEFAULT_FONT_FILE))
    plan = FramePlan(
        width=width,
        height=height,
        band_height=round(band_height(lines, font)),
        font_px=font,
        lines=lines,
        pic_w=width,
        pic_h=height,
        pic_x=0,
        pic_y=0,
    )
    return cues, plan


# libass_frame isolates the glyphs by the overlay burn's white fill. Where the
# ink lands does not depend on its colour, so the band is drawn in white here.
LIBASS_FRAME_INK = "#FFFFFF"


def _burned_lines(cues, plan, index):
    doc = build_below_ass_document(cues, plan, text_measurer(DEFAULT_FONT_FILE, plan.font_px), LIBASS_FRAME_INK)
    mask = libass_frame.text_mask(doc, plan.width, plan.height, index * 1000 + 450, os.path.dirname(DEFAULT_FONT_FILE))
    return libass_frame.line_boxes(mask)


def _shown_lines(pg, width, height, text):
    _show(pg, text)
    box = pg.evaluate(
        """async () => {
            const ov = document.getElementById('subtitle-overlay');
            await document.fonts.load(getComputedStyle(ov).fontSize + ' "SY Subtitle Serif"');
            await document.fonts.ready;
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const r = ov.getBoundingClientRect();
            return {x: Math.floor(r.left), y: Math.floor(r.top), w: Math.ceil(r.width), h: Math.ceil(r.height)};
        }"""
    )
    shot = Image.open(
        io.BytesIO(pg.screenshot(clip={"x": box["x"], "y": box["y"], "width": box["w"], "height": box["h"]}))
    )
    frame = Image.new("L", (width, height))
    frame.paste(shot.convert("L"), (box["x"], box["y"]))
    return libass_frame.line_boxes(frame, threshold=INK_THRESHOLD)


def _open(pg, width, height, scale):
    # The face first, and the page told of it: the band counts its lines when
    # it is laid out, and before the font lands it would count them in a
    # fallback's widths — one line more or less than the burner counts.
    loaded = pg.evaluate(
        """async (scale) => {
            document.documentElement.setAttribute('data-theme', 'dark');
            document.documentElement.style.setProperty('--fs-below-scale', String(scale));
            await document.fonts.load('40px "SY Subtitle Serif"', 'Яґ');
            await document.fonts.ready;
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            return document.fonts.check('40px "SY Subtitle Serif"', 'Яґ');
        }""",
        scale,
    )
    assert loaded, "the subtitle face did not load: every measurement below would be a fallback's"
    _enter_below(pg, width, height, cues=CUES)


@pytest.mark.parametrize(("width", "height"), [(1280, 720), (1024, 768), (1568, 757), (720, 1280)])
@pytest.mark.parametrize("scale", [1, 0.6, 1.7])
def test_the_band_is_as_tall_in_the_render_as_on_screen(page, width, height, scale):  # noqa: F811
    _open(page, width, height, scale)
    _, plan = _planned(width, height, scale)
    shown = page.evaluate(
        """() => {
            const ov = document.getElementById('subtitle-overlay');
            return {band: ov.getBoundingClientRect().height, font: parseFloat(getComputedStyle(ov).fontSize),
                    lines: parseInt(document.getElementById('view-preview').dataset.belowLines, 10)};
        }"""
    )
    assert shown["lines"] == plan.lines
    assert shown["font"] == pytest.approx(plan.font_px, abs=0.05)
    assert shown["band"] == pytest.approx(plan.band_height, abs=1)


@pytest.mark.parametrize(("width", "height"), [(1280, 720), (1024, 768), (720, 1280)])
@pytest.mark.parametrize("scale", [1, 1.7])
def test_the_burned_band_draws_the_lines_the_screen_shows(page, width, height, scale):  # noqa: F811
    _open(page, width, height, scale)
    cues, plan = _planned(width, height, scale)
    across, down = _tolerance_px(plan.font_px), _vertical_tolerance_px(plan.font_px)
    for index, text in enumerate(CUES):
        burned = _burned_lines(cues, plan, index)
        shown = _shown_lines(page, width, height, text)
        assert len(burned) == len(shown), (text, burned, shown)
        for (b_left, b_top, b_right, b_bottom), (s_left, s_top, s_right, s_bottom) in zip(burned, shown, strict=True):
            assert abs(b_left - s_left) <= across and abs(b_right - s_right) <= across, (text, burned, shown)
            assert abs(b_top - s_top) <= down and abs(b_bottom - s_bottom) <= down, (text, burned, shown)
