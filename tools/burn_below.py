"""The frame of a render with the subtitles in a band under the picture.

Fullscreen has a layout that keeps the text off the picture: the video on top,
a band across the whole screen under it (site/js/fs_below_layout.js). A render
of that layout has no screen, so the frame is built here: the band is decided
exactly as the page decides it, and the frame is then sized around the picture
so the picture is drawn 1:1.

Every number is a fraction of the FRAME and comes from site/js/burn_geometry.js.
Stdlib only: the workflow's input guard imports `parse_frame`.
"""

import math
import re
from dataclasses import dataclass

from .burn_geometry import (
    BELOW_DEFAULT_LINES,
    BELOW_FONT_ASPECT_MAX,
    BELOW_MAX_SHARE,
    BELOW_PAD_BOTTOM_EM,
    BELOW_PAD_TOP_EM,
    BELOW_SCALE_MAX,
    BELOW_SCALE_MIN,
    FONT_WIDTH_RATIO,
    LINE_ADVANCE,
    SIDE_INSET_RATIO,
)

# No screen is outside these: a phone held upright is 9:21 (0.43), an
# ultrawide monitor 21:9 (2.33). Past them the request is a typo.
FRAME_ASPECT_MIN = 0.4
FRAME_ASPECT_MAX = 3.0

# [0-9], not \d: Python's \d also matches other scripts' digits, and int()
# would then read a frame nothing can have sent.
_FRAME_RE = re.compile(r"([1-9][0-9]{0,4}):([1-9][0-9]{0,4})")

# The frame grows around the picture, so a 1080p source in a 16:9 frame would
# come out 2558x1438 and a 4K one would not encode inside the job's time limit.
# Past this the whole frame is scaled down, picture included.
MAX_FRAME_SIDE = 1920

# What --font-ratio may be for this layout: the font as a share of the frame's
# height BEFORE the band's cap, which does the real limiting. The smallest
# scale on the narrowest frame is 0.008 and the largest on any frame 16:9 or
# wider 0.284; the bounds sit just outside, so a float's last digit never
# refuses a render.
BELOW_FONT_RATIO_MIN = 0.005
BELOW_FONT_RATIO_MAX = 0.3

# The band's share of the frame's height past which a render is refused. The
# cap holds a band to belowMaxShare, but not under the smallest size: a cue
# that never ends (a broken SRT) then takes whatever it needs, and just short
# of the whole frame the picture left above it is a sliver — and the frame
# around a 1:1 picture grows without bound.
BAND_SHARE_LIMIT = 0.8

# Any size works: the layout is the same at every resolution. Large, so the
# share it yields carries no rounding of its own.
_UNIT = 1000.0


def parse_frame(text):
    """`W:H` -> (W, H), whole numbers, for a frame some screen could have."""
    match = _FRAME_RE.fullmatch(text or "")
    if not match:
        raise ValueError(f"frame must be W:H in whole numbers, e.g. 16:9, got {text!r}")
    width, height = int(match.group(1)), int(match.group(2))
    if not FRAME_ASPECT_MIN <= width / height <= FRAME_ASPECT_MAX:
        raise ValueError(f"frame {text} must be between {FRAME_ASPECT_MIN}:1 and {FRAME_ASPECT_MAX}:1")
    return width, height


def font_base(width, height):
    """The band's font at scale 1 — `belowFontPx` in the page, upright frames read turned on their side."""
    long_side, short_side = max(width, height), min(width, height)
    return min(long_side, short_side * BELOW_FONT_ASPECT_MAX) * FONT_WIDTH_RATIO


def scale_for_font_ratio(font_ratio, frame):
    """The size handle's scale a `--font-ratio` (of the frame's height) was sent for."""
    return font_ratio / font_base(frame[0] / frame[1], 1)


def band_height(lines, font_px):
    return lines * LINE_ADVANCE * font_px + font_px * (BELOW_PAD_TOP_EM + BELOW_PAD_BOTTOM_EM)


def _clamp(low, value, high):
    return max(low, min(high, value))


def below_layout(width, height, scale, count_lines):
    """(font_px, lines) of the band for a frame — `belowLayout` in the page.

    `count_lines(font_px, text_width)` is the most lines any cue takes at that
    size, or None with no cue to measure. tests/fixtures/below_layout_cases.json
    holds this and the page's function to the same answers.
    """
    text_width = width * (1 - 2 * SIDE_INSET_RATIO)

    def font_for(lines):
        max_font = height * BELOW_MAX_SHARE / band_height(lines, 1)
        scale_max = _clamp(BELOW_SCALE_MIN, max_font / font_base(width, height), BELOW_SCALE_MAX)
        return font_base(width, height) * _clamp(BELOW_SCALE_MIN, scale, scale_max)

    font = font_for(BELOW_DEFAULT_LINES)
    counted = count_lines(font, text_width)
    measurable = counted is not None and counted >= 1
    lines = counted if measurable else BELOW_DEFAULT_LINES
    # More lines than first assumed can push the band past its share: shrink to
    # fit, and count again — a smaller font never wraps into more lines.
    capped = font_for(lines)
    if capped < font:
        font = capped
        if measurable:
            lines = count_lines(font, text_width)
    return font, lines


@dataclass(frozen=True)
class FramePlan:
    """An output frame: the picture on top, the band along the bottom."""

    width: int
    height: int
    band_height: int
    font_px: float
    lines: int
    pic_w: int
    pic_h: int
    pic_x: int
    pic_y: int

    @property
    def band_top(self):
        return self.height - self.band_height


def _even_up(value):
    return 2 * math.ceil(value / 2 - 1e-9)


def _even_down(value):
    return max(2, 2 * math.floor(value / 2 + 1e-9))


def _frame_around(pic_w, pic_h, aspect, scale, count_lines):
    """The smallest even frame of `aspect` whose area above the band holds the picture."""
    font, lines = below_layout(_UNIT * aspect, _UNIT, scale, count_lines)
    share = band_height(lines, font) / _UNIT
    if share > BAND_SHARE_LIMIT:
        raise ValueError(
            f"the band takes {share:.0%} of the frame ({lines} lines at the smallest size): no room for the picture"
        )
    if pic_w / pic_h >= aspect / (1 - share):
        width = _even_up(pic_w)
        height = _even_up(width / aspect)
    else:
        height = _even_up(pic_h / (1 - share))
        width = _even_up(height * aspect)
    # Whole pixels can leave the area a pixel short of the picture; grow the
    # frame, never squeeze the picture.
    while True:
        font, lines = below_layout(width, height, scale, count_lines)
        band = round(band_height(lines, font))
        if width < pic_w:
            width += 2
            height = _even_up(width / aspect)
        elif height - band < pic_h:
            height += 2
            width = _even_up(height * aspect)
        else:
            return width, height, band, font, lines


def plan_frame(video_w, video_h, frame, scale, count_lines, max_side=MAX_FRAME_SIDE):
    """The frame for a `video_w` x `video_h` picture in a `frame` = (W, H) ratio.

    `scale` is the size handle's value, as in `below_layout`. `count_lines`
    must not depend on the resolution: the same font-to-width ratio gives the
    same lines — true of real text, which wraps by proportion.
    """
    aspect = frame[0] / frame[1]
    pic_w, pic_h = video_w, video_h
    shrink = 1.0
    while True:
        width, height, band, font, lines = _frame_around(pic_w, pic_h, aspect, scale, count_lines)
        longest = max(width, height)
        if longest <= max_side:
            break
        # Rounding to even pixels can land a hair over, hence a loop: each
        # pass aims a little lower than the last.
        shrink *= max_side / longest
        pic_w, pic_h = _even_down(video_w * shrink), _even_down(video_h * shrink)
    area = height - band
    return FramePlan(
        width=width,
        height=height,
        band_height=band,
        font_px=font,
        lines=lines,
        pic_w=pic_w,
        pic_h=pic_h,
        # Even offsets: the pad filter rounds an odd one to the chroma grid on
        # its own, and the plan should say where the picture really is.
        pic_x=(width - pic_w) // 4 * 2,
        pic_y=(area - pic_h) // 4 * 2,
    )
