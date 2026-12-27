"""The render with the subtitles in a band under the picture.

The band is the one fullscreen draws (site/js/fs_below_layout.js): a fraction
of the frame, never of the video. `tools/burn_below.py` makes the same
decision for an output frame and then builds that frame around the picture.
"""

import itertools
import json
import math

import pytest

from tools import burn_below
from tools.burn_geometry import (
    BELOW_DEFAULT_LINES,
    BELOW_MAX_SHARE,
    BELOW_PAD_BOTTOM_EM,
    BELOW_PAD_TOP_EM,
    BELOW_SCALE_MAX,
    BELOW_SCALE_MIN,
    FONT_WIDTH_RATIO,
    LINE_ADVANCE,
    SIDE_INSET_RATIO,
)

FIXTURE = "tests/fixtures/below_layout_cases.json"


def always(lines):
    return lambda _font_px, _text_width: lines


def linear(k):
    """A cue whose line count depends only on font / frame width, as real text does."""
    return lambda font_px, text_width: math.ceil(k * font_px / (text_width / (1 - 2 * SIDE_INSET_RATIO)))


class TestBandHeight:
    def test_is_the_lines_at_the_line_advance_plus_both_pads(self):
        want = 2 * LINE_ADVANCE * 60 + 60 * (BELOW_PAD_TOP_EM + BELOW_PAD_BOTTOM_EM)
        assert burn_below.band_height(2, 60) == pytest.approx(want)


class TestBelowLayout:
    def test_keeps_the_asked_for_size_while_the_band_fits_its_share(self):
        assert burn_below.below_layout(1920, 1080, 1, always(2)) == (pytest.approx(76.8), 2)

    def test_assumes_the_default_lines_with_no_cue_to_measure(self):
        font, lines = burn_below.below_layout(1920, 1080, 1, always(None))
        assert (font, lines) == (pytest.approx(76.8), BELOW_DEFAULT_LINES)

    def test_shrinks_when_the_cues_take_more_lines_than_assumed_and_recounts(self):
        seen = []

        def count(font_px, text_width):
            seen.append((font_px, text_width))
            return 3 if len(seen) == 1 else 2

        font, lines = burn_below.below_layout(1920, 1080, 3, count)
        assert font == pytest.approx(BELOW_MAX_SHARE * 1080 / (3 * LINE_ADVANCE + 0.85))
        assert lines == 2
        assert len(seen) == 2

    def test_never_goes_under_the_smallest_size(self):
        font, _ = burn_below.below_layout(1920, 1080, 1, always(12))
        assert font == pytest.approx(1920 * FONT_WIDTH_RATIO * BELOW_SCALE_MIN)

    def test_a_frame_narrower_than_16_9_keeps_the_font_of_its_width(self):
        font, _ = burn_below.below_layout(1440, 1080, 1, always(2))
        assert font == pytest.approx(1440 * FONT_WIDTH_RATIO)

    def test_a_frame_wider_than_16_9_keeps_the_font_of_a_16_9_one_as_tall(self):
        font, _ = burn_below.below_layout(2520, 1080, 1, always(2))
        assert font == pytest.approx(1920 * FONT_WIDTH_RATIO)

    def test_an_upright_frame_keeps_the_font_it_has_turned_on_its_side(self):
        assert burn_below.font_base(390, 844) == pytest.approx(burn_below.font_base(844, 390))
        assert burn_below.font_base(9 / 16, 1) == pytest.approx(FONT_WIDTH_RATIO)
        font, _ = burn_below.below_layout(1080, 1920, 1, always(2))
        assert font == pytest.approx(1920 * FONT_WIDTH_RATIO)

    def test_measures_within_the_frame_less_both_side_insets(self):
        widths = []
        burn_below.below_layout(2000, 1000, 1, lambda _f, w: widths.append(w) or 1)
        assert widths == [pytest.approx(2000 * (1 - 2 * SIDE_INSET_RATIO))]

    def test_lands_where_the_page_lands_case_by_case(self):
        """The fixture is replayed by tests/test_fs_below_layout.js as well."""
        with open(FIXTURE, encoding="utf-8") as f:
            cases = json.load(f)
        assert len(cases) >= 8
        for c in cases:
            count = always(None) if c["k"] is None else (lambda font, _w, c=c: math.ceil(c["k"] * font / c["W"]))
            font, lines = burn_below.below_layout(c["W"], c["H"], c["scale"], count)
            assert font == pytest.approx(c["font"], abs=1e-6), c
            assert lines == c["lines"], c
            assert burn_below.band_height(lines, font) == pytest.approx(c["band"], abs=1e-6), c


class TestParseFrame:
    @pytest.mark.parametrize(("text", "want"), [("16:9", (16, 9)), ("9:16", (9, 16)), ("1568:757", (1568, 757))])
    def test_reads_a_ratio_of_whole_numbers(self, text, want):
        assert burn_below.parse_frame(text) == want

    @pytest.mark.parametrize(
        "text",
        ["", "16", "16:", ":9", "16:9:1", "16x9", "1.5:1", "0:9", "16:0", "-16:9", "016:9", " 16:9", "100000:9", "٣:٢"],
    )
    def test_refuses_anything_else(self, text):
        with pytest.raises(ValueError, match="frame"):
            burn_below.parse_frame(text)

    @pytest.mark.parametrize("text", ["1:3", "39:100", "301:100", "4:1"])
    def test_refuses_a_frame_no_screen_has(self, text):
        with pytest.raises(ValueError, match="between"):
            burn_below.parse_frame(text)

    @pytest.mark.parametrize("text", ["2:5", "3:1"])
    def test_the_bounds_themselves_are_frames(self, text):
        assert burn_below.parse_frame(text)


def _check(plan, video, frame, capped):
    """What must hold for every plan, whatever the picture and the frame."""
    vw, vh = video
    area = plan.height - plan.band_height
    assert plan.width % 2 == 0 and plan.height % 2 == 0
    assert plan.pic_x % 2 == 0 and plan.pic_y % 2 == 0
    assert plan.pic_x >= 0 and plan.pic_y >= 0
    assert plan.pic_x + plan.pic_w <= plan.width, "the picture runs off the frame's side"
    assert plan.pic_y + plan.pic_h <= area, "the picture runs into the band"
    assert plan.band_height == round(burn_below.band_height(plan.lines, plan.font_px))
    assert plan.width / plan.height == pytest.approx(frame[0] / frame[1], rel=0.01)
    # Centred in the area above the band, to the even pixel the pad filter
    # keeps: an odd margin halves to .5, and the even floor takes one more.
    assert abs((plan.width - plan.pic_w) - 2 * plan.pic_x) <= 3
    assert abs((area - plan.pic_h) - 2 * plan.pic_y) <= 3
    # The picture touches the frame's sides or the area's top and bottom: the
    # frame is no bigger than the picture needs.
    assert plan.width - plan.pic_w <= 3 or area - plan.pic_h <= 3
    if capped:
        # Scaled down to the limit, not well past it.
        assert burn_below.MAX_FRAME_SIDE * 0.98 <= max(plan.width, plan.height) <= burn_below.MAX_FRAME_SIDE
        assert plan.pic_w % 2 == 0 and plan.pic_h % 2 == 0
        assert plan.pic_w / plan.pic_h == pytest.approx(vw / vh, rel=0.01)
        assert plan.pic_w < vw
    else:
        assert (plan.pic_w, plan.pic_h) == (vw, vh), "the picture is not drawn 1:1"


class TestPlanFrame:
    def test_a_4_3_picture_in_a_16_9_frame_gets_margins_beside_it(self):
        plan = burn_below.plan_frame(640, 480, (16, 9), 1, always(2))
        assert (plan.width, plan.height) == (1138, 640)
        assert plan.band_height == 159
        assert (plan.pic_x, plan.pic_y) == (248, 0)
        assert plan.font_px == pytest.approx(640 * 16 / 9 * FONT_WIDTH_RATIO), "1138:640 is a hair wider than 16:9"
        _check(plan, (640, 480), (16, 9), capped=False)

    def test_a_picture_wider_than_its_area_gets_margins_above_and_below(self):
        plan = burn_below.plan_frame(1280, 536, (4, 3), 1, always(2))
        assert (plan.width, plan.height) == (1280, 960)
        assert plan.pic_x == 0
        assert plan.pic_y == 122
        _check(plan, (1280, 536), (4, 3), capped=False)

    def test_an_upright_frame_keeps_the_picture_centred_over_the_band(self):
        plan = burn_below.plan_frame(640, 480, (9, 16), 1, always(4))
        assert (plan.width, plan.height) == (640, 1138)
        assert plan.band_height == 280
        assert plan.pic_y == 188
        _check(plan, (640, 480), (9, 16), capped=False)

    def test_a_frame_past_the_longest_side_is_scaled_down_picture_included(self):
        plan = burn_below.plan_frame(1920, 1080, (16, 9), 1, always(2))
        assert (plan.width, plan.height) == (1920, 1080)
        assert (plan.pic_w, plan.pic_h) == (1440, 810)
        _check(plan, (1920, 1080), (16, 9), capped=True)

    def test_a_4k_picture_is_scaled_down_too(self):
        plan = burn_below.plan_frame(3840, 2160, (9, 16), 1.5, linear(60))
        _check(plan, (3840, 2160), (9, 16), capped=True)

    def test_the_font_is_the_frames_not_the_pictures(self):
        narrow = burn_below.plan_frame(640, 480, (4, 3), 1, always(2))
        wide = burn_below.plan_frame(640, 480, (16, 9), 1, always(2))
        # Rounded to even pixels, a 16:9 frame comes out a hair wider or narrower.
        assert wide.font_px / wide.width == pytest.approx(narrow.font_px / narrow.width, rel=1e-3)
        assert wide.width > narrow.width

    def test_a_frame_wider_than_16_9_holds_a_longer_line(self):
        wide = burn_below.plan_frame(640, 480, (16, 9), 1, always(2))
        wider = burn_below.plan_frame(640, 480, (20, 9), 1, always(2))
        assert wider.font_px / wider.height == pytest.approx(wide.font_px / wide.height)
        assert wider.width / wider.font_px > wide.width / wide.font_px * 1.2

    @pytest.mark.parametrize(
        ("video", "frame", "scale", "k"),
        list(
            itertools.product(
                [(640, 480), (720, 576), (1280, 720), (854, 480), (1281, 721), (320, 240), (480, 848)],
                [(16, 9), (16, 10), (4, 3), (20, 9), (9, 16), (1568, 757), (2, 5), (3, 1)],
                [0.5, 1, 1.7, 4],
                [18, 44, 95],
            )
        ),
    )
    def test_every_plan_fits_the_picture_above_the_band(self, video, frame, scale, k):
        plan = burn_below.plan_frame(*video, frame, scale, linear(k))
        _check(plan, video, frame, capped=(plan.pic_w, plan.pic_h) != video)

    def test_refuses_a_band_that_leaves_no_picture(self):
        with pytest.raises(ValueError, match="no room"):
            burn_below.plan_frame(640, 480, (3, 1), 0.5, always(40))

    @pytest.mark.parametrize(
        ("frame", "lines"),
        [((298, 100), 17), ((3, 1), 17), ((3, 1), 18), ((2, 5), 80)],
    )
    def test_refuses_a_band_that_leaves_the_picture_a_sliver(self, frame, lines):
        """A cue that never ends (a broken SRT) cannot be shrunk past the smallest size.

        Just short of a full-frame band the frame grows without bound around
        the picture, and scaling it back under the longest side collapses the
        picture to nothing — once, without an end to the loop.
        """
        with pytest.raises(ValueError, match="no room"):
            burn_below.plan_frame(640, 480, frame, 0.5, always(lines))

    def test_the_share_a_band_may_take_is_past_anything_the_cap_allows(self):
        # The cap holds a band to belowMaxShare unless the smallest size
        # overrides it; the refusal must not fire on a band the cap accepted.
        assert burn_below.BAND_SHARE_LIMIT > BELOW_MAX_SHARE
        plan = burn_below.plan_frame(640, 480, (9, 16), 4, linear(95))
        assert plan.band_height / plan.height <= BELOW_MAX_SHARE + 0.01


class TestFontRatio:
    @pytest.mark.parametrize("frame", [(16, 9), (20, 9), (4, 3), (9, 16), (3, 1), (2, 5)])
    @pytest.mark.parametrize("scale", [BELOW_SCALE_MIN, 1, 2.5])
    def test_reads_back_the_scale_the_page_sent(self, frame, scale):
        sent = burn_below.font_base(frame[0] / frame[1], 1) * scale
        assert burn_below.scale_for_font_ratio(sent, frame) == pytest.approx(scale)

    @pytest.mark.parametrize("frame", [(2, 5), (9, 16), (4, 3), (16, 9), (20, 9), (3, 1)])
    @pytest.mark.parametrize("scale", [BELOW_SCALE_MIN, BELOW_SCALE_MAX])
    def test_every_frame_and_scale_is_inside_the_workflows_bounds(self, frame, scale):
        sent = burn_below.font_base(frame[0] / frame[1], 1) * scale
        assert burn_below.BELOW_FONT_RATIO_MIN < sent < burn_below.BELOW_FONT_RATIO_MAX

    def test_the_bounds_sit_just_outside_what_a_frame_can_ask(self):
        assert 2 * burn_below.font_base(16 / 9, 1) * BELOW_SCALE_MAX > burn_below.BELOW_FONT_RATIO_MAX
