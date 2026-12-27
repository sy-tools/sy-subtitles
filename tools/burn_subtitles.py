"""Burn Ukrainian subtitles into a video, matching the SPA's fullscreen look.

Converts an SRT into an ASS subtitle file and invokes ffmpeg with libass.

Sizing is driven by dimensionless ratios of the video frame, never by pixels:
fullscreen draws its subtitle band on the displayed video's own box, in
fractions of that box, so the same fractions reproduce it on the real frame
whatever screen the render was started from. The numbers themselves live in
site/js/burn_geometry.js, shared with the preview (tools/burn_geometry.py).

Two layouts, as fullscreen has two. `over` draws the text on the picture,
on a gradient band. `below` keeps the picture clear: the frame is extended
(tools/burn_below.py) and the text sits in a flat band under it, in the
interface theme's colours (tools/burn_theme.py).

A cue is wrapped here as the browser wraps it (wrap_text), and its breaks are
then moved by the very module fullscreen moves them with
(tools/balance_lines.py runs site/js/balance_lines.js), so libass is handed
the lines the preview showed and never wraps anything itself.
"""

import argparse
import contextlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from .balance_lines import balance_cues
from .burn_below import parse_frame, plan_frame, scale_for_font_ratio
from .burn_clip import ClipError, parse_clip, rebase_cues, seconds_text
from .burn_geometry import (
    BELOW_PAD_TOP_EM,
    FONT_RATIO_MAX,
    FONT_RATIO_MIN,
    LINE_ADVANCE,
    SIDE_INSET_RATIO,
    WRAP_SAFETY,
)
from .burn_theme import below_colors
from .srt_utils import parse_srt

# Vendored rather than apt-installed: a silent substitution would re-wrap the
# entire corpus. It lives under site/ because the fullscreen preview loads this
# very file (tokens.css, `--f-subtitle`), so both break lines in the same places.
# A system font would differ per device, and Georgia's licence forbids serving
# it as a web font.
# Source: Google Fonts PT Serif Web Regular v1.000W, OFL (LICENSE-PTSerif.txt).
# Its Win metrics (upm 1000, ascent 1039, descent 286) are what make
# LINE_ADVANCE correct and are pinned by tests.
# Not that file as published: tools/derive_subtitle_font.py derives it from the
# untouched original in fonts-src/, taking out the kerning WebKit cannot apply
# (so every engine sets the burn's widths), and renames it, as the OFL requires.
# Absolute: the CLI is run from wherever the caller stands, and a relative
# default would only resolve from the repo root.
DEFAULT_FONT_FILE = str(Path(__file__).resolve().parents[1] / "site" / "fonts" / "SYSubtitleSerif-Regular.ttf")
DEFAULT_FONT_NAME = "SY Subtitle Serif"

# ASS FontSize is mapped onto the font's Win cell height, not CSS pixels:
#   FontSize = css_px * (usWinAscent + usWinDescent) / unitsPerEm
# PT Serif: (1039 + 286) / 1000 = LINE_ADVANCE (burn_geometry's lineAdvance).
# Its hhea and Win metrics agree exactly (both 1325/1000), so libass's
# FT_SIZE_REQUEST_TYPE_REAL_DIM sizing lands on the arithmetic value —
# a face whose two metric sets disagree would not, and its rendered glyph height
# would have to be confirmed on a real frame.

_WS_RUN = re.compile(r"\s+")

# The CSS band: linear-gradient(rgba(0,0,0,0) 0%, .35 35%, .72 70%, .92 100%).
GRADIENT_STOPS = ((0.0, 0.0), (0.35, 0.35), (0.70, 0.72), (1.0, 0.92))

# 64 strips put the alpha step at ~3.7/255 — below visibility over moving
# video, and the CSS gradient is quantized to the same 8-bit levels anyway.
DEFAULT_GRADIENT_STEPS = 64


def ass_timestamp(ms):
    """Format milliseconds as an ASS timestamp (H:MM:SS.cc, centiseconds)."""
    if ms < 0:
        raise ValueError(f"negative timestamp: {ms}")
    cs_total = ms // 10
    cs = cs_total % 100
    seconds = (cs_total // 100) % 60
    minutes = (cs_total // 6_000) % 60
    hours = cs_total // 360_000
    return f"{hours}:{minutes:02d}:{seconds:02d}.{cs:02d}"


def escape_ass_text(text):
    """Flatten a cue to a single escaped line.

    Braces would otherwise be read as an override block and disappear. Incoming
    line breaks are dropped because the generator re-wraps the text itself.
    """
    if "\\" in text:
        # ASS has no escape for a backslash. Passed through, a typed \N is a
        # hard line break the wrapper never counted — the band is sized for one
        # line while two are drawn. And escaping the braces around it makes it
        # worse: `a\{b}` becomes `a\\{b\}`, where libass reads \\ as a literal
        # backslash and {b\} as an override block that swallows the text.
        raise ValueError(f"subtitle text contains a backslash: {text!r}")
    return _flatten_and_escape_braces(text)


def _flatten_and_escape_braces(text):
    # Redundant with _WS_RUN on purpose: narrowing that regex to [ \t]+ must
    # not silently drop NBSP handling.
    flat = text.replace("\u00a0", " ")
    flat = _WS_RUN.sub(" ", flat).strip()
    return flat.replace("{", r"\{").replace("}", r"\}")


def css_font_px(font_ratio, height):
    """The em size in CSS pixels — what the overlay renders at on screen.

    This, not `font_size_for`, is what a text measurer wants: Pillow's
    `ImageFont.truetype(size=...)` takes the em size, so feeding it the ASS
    FontSize would inflate every width by LINE_ADVANCE (32.5% for PT Serif) and
    wrap cues a word early. The clamp lives here so both sizes share it.
    """
    if height <= 0:
        raise ValueError(f"height must be positive, got {height}")
    ratio = max(FONT_RATIO_MIN, min(FONT_RATIO_MAX, float(font_ratio)))
    return ratio * height


def font_size_for(font_ratio, height, line_advance=LINE_ADVANCE):
    """ASS FontSize for a font-height-to-frame-height ratio.

    Fractional: libass takes one, and a whole number drifts the text off the
    size the preview draws — by 1.7% on a 640x480 frame at the handle's 0.6x.
    """
    return round(css_font_px(font_ratio, height) * line_advance, 2)


def wrap_text(text, measure, max_width):
    """Wrap greedily, the way CSS does, using a caller-supplied measurer.

    `measure` takes a string and returns its rendered width. Injecting it keeps
    the wrapping logic testable without a font file.

    A word wider than the whole line is kept on a line of its own rather than
    dropped or split: overflowing by a few pixels beats losing the word.

    A line is measured as the browser measures it: a browser shapes the text
    before it breaks it, so a line's last glyph keeps its kern with the space
    that follows (a font may kern a comma into it; the vendored cut does not,
    see DEFAULT_FONT_FILE) even when the line breaks on that space. The fullscreen preview fits such a
    word; so must this, or the burn wraps a cue the preview showed on one line.
    The rendered line then runs that kern past the limit — into WRAP_SAFETY.
    """
    limit = max_width * WRAP_SAFETY
    words = text.split()
    if not words:
        # Callers count lines to size the band behind the text, so an empty
        # cue must still be one line, not zero.
        return [""]
    space = measure(" ")

    def width(line, followed):
        return measure(line + " ") - space if followed else measure(line)

    lines = []
    current = ""
    for i, word in enumerate(words):
        candidate = f"{current} {word}".strip()
        if not current or width(candidate, i < len(words) - 1) <= limit:
            current = candidate
        else:
            lines.append(current)
            current = word
    lines.append(current)
    return lines


def wrap_cues(texts, measure, max_width, font_px):
    """Every cue's lines as fullscreen draws them.

    Wrapped as the browser wraps (wrap_text), then the breaks are moved by the
    module the page moves its own with (tools.balance_lines), which keeps the
    number of lines: what is counted from the wrap alone stays true.
    `measure` must be the measurer at `font_px`.
    """
    wrapped = [wrap_text(text, measure, max_width) for text in texts]
    return balance_cues(wrapped, max_width * WRAP_SAFETY, font_px)


# The size the measurer lays text out at before scaling to the real one. Large
# enough that FreeType's hinting — which rounds every advance to a whole pixel
# at small sizes — is noise; libass (no hinting) and the browser use the design
# widths, and the preview's line breaks are held to this measurement.
MEASURE_PX = 1000


def text_measurer(font_file, font_px):
    """Width measurer backed by the very TTF libass will render with.

    Shaped with HarfBuzz (Pillow's RAQM layout), as the browser and libass
    shape: kerning and ligatures in. Pillow drops to its BASIC layout with no
    more than a warning when libraqm or libfribidi is missing, and every line
    would then be measured up to a few percent wide — so that is refused.
    """
    # Imported lazily so the pure-logic helpers stay usable without Pillow.
    from PIL import ImageFont, features

    if not features.check("raqm"):
        raise RuntimeError(
            "Pillow has no RAQM layout (libraqm/libfribidi missing): it would measure "
            "without kerning and wrap cues where the preview does not"
        )
    font = ImageFont.truetype(font_file, MEASURE_PX, layout_engine=ImageFont.Layout.RAQM)
    scale = font_px / MEASURE_PX
    return lambda text: font.getlength(text) * scale


def wrap_width_for(width):
    """The width a line may fill: the frame minus the side insets, unrounded.

    The ASS margins are whole pixels, but this must not be: the fullscreen
    preview wraps at the exact fraction, and 0.4px of rounding was enough to
    wrap a cue it showed on one line.
    """
    return width * (1 - 2 * SIDE_INSET_RATIO)


def build_ass_header(width, height, font_size, font_name, margin_h, margin_v):
    r"""Script/style header. PlayRes equals the real frame so units are pixels.

    Two styles. Default draws the text with a thin, near-opaque outline — the
    ASS counterpart of the SPA's `0 0 2px rgba(0,0,0,.9)` halo; the gradient
    band behind the text does the rest of the legibility work. Its Shadow field
    is 0 on purpose, not by oversight: the soft vertical drop shadow is applied
    per event (dialogue_event) through `{\blur...\xshad0\yshad...}` override
    tags, and a style-level offset here would draw a second, unblurred copy underneath.
    Band draws the gradient rectangles with no border or shadow of its own.
    """
    # The CSS halo is 0 0 2px at a ~77px font — ~2.5% of the font size, which
    # is 2 px at font_size 92. The max(1, ...) floor keeps a visible edge on
    # small frames, where the ratio alone would round to nothing.
    outline = max(1, round(font_size * 0.025))
    return "\n".join(
        [
            *_script_info(width, height),
            # OutlineColour alpha 1A ~ the CSS 0 0 2px rgba(0,0,0,.9) halo.
            # BackColour (alpha 26 ~ the 0 2px 8px rgba(0,0,0,.85) drop shadow)
            # is the shadow's colour. It draws nothing while the Shadow field
            # below is 0, and comes alive when dialogue_event's per-event \yshad
            # override gives the shadow a non-zero offset — it is not dead.
            f"Style: Default,{font_name},{font_size},&H00FFFFFF,&H00FFFFFF,"
            f"&H1A000000,&H26000000,0,0,0,0,100,100,0,0,1,{outline},0,"
            f"2,{margin_h},{margin_h},{margin_v},1",
            f"Style: Band,{font_name},{font_size},&H00FFFFFF,&H00FFFFFF,"
            "&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,"
            "7,0,0,0,1",
            *_EVENTS_OPENING,
        ]
    )


def _script_info(width, height):
    """The lines every script opens with, up to and including the style format."""
    return [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        # The generator emits explicit \N; libass must not re-wrap, or the band
        # height computed from the line count would no longer match.
        "WrapStyle: 2",
        # libass >= 0.15 defaults this to no, which would shrink border/shadow.
        "ScaledBorderAndShadow: yes",
        # Off unless asked for; the preview kerns (browsers do by default),
        # and unkerned every line ran 0.45% wider than the preview's.
        "Kerning: yes",
        "YCbCr Matrix: None",
        "",
        "[V4+ Styles]",
        # One ASS header line, split only for line length — parenthesized so
        # the concatenation is visibly deliberate, not a missing comma.
        (
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, "
            "OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, "
            "ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, "
            "Alignment, MarginL, MarginR, MarginV, Encoding"
        ),
    ]


_EVENTS_OPENING = (
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
)


def gradient_alpha_at(u):
    """CSS opacity at relative depth u (0 = band top, 1 = frame bottom)."""
    u = max(0.0, min(1.0, float(u)))
    for (u0, a0), (u1, a1) in zip(GRADIENT_STOPS, GRADIENT_STOPS[1:], strict=False):
        if u0 <= u <= u1:
            span = u1 - u0
            t = (u - u0) / span if span else 0.0
            return a0 + (a1 - a0) * t
    return GRADIENT_STOPS[-1][1]


def ass_alpha_byte(alpha):
    """ASS alpha is inverted: 00 fully opaque, FF fully transparent."""
    alpha = max(0.0, min(1.0, float(alpha)))
    return f"{round((1.0 - alpha) * 255):02X}"


def band_geometry(height, font_size, line_count, margin_v, padtop_px):
    """Return (band_top, band_height) in frame pixels.

    libass advances one FontSize per line, so text height is line_count *
    font_size — not the CSS line-height. Clamped into the frame so a cue that
    wrapped unusually wide cannot place the band off-screen.

    The top is an even row, the band a pixel taller where it has to be: see
    band_event for what an odd edge does to the colour under the band.
    """
    text_h = max(1, line_count) * font_size
    band_h = min(height, round(padtop_px + text_h + margin_v))
    band_top = (height - band_h) // 2 * 2
    return band_top, height - band_top


def band_event(start_ms, end_ms, width, band_top, band_height, steps=DEFAULT_GRADIENT_STEPS):
    """Return the LIST of Layer-0 events drawing the gradient band, one per strip.

    One event per strip, not one event holding every strip: libass lays each
    drawing out like a glyph and advances the pen by its bounding-box width, so
    strips packed into a single event render at x=0, W, 2W, ... and all but the
    first fall off the frame. Each strip therefore draws from its own origin and
    carries its absolute frame Y in \\pos.

    All strips share the given timings. The caller decides the span: the text's
    own cue timings, or a longer window that bridges the gap to the next cue —
    see build_ass_document.

    A strip ends on an even frame row. The encoded frame is 4:2:0 — one chroma
    row for two luma rows — and every strip is blended on its own, so an edge
    on an odd row leaves a chroma row half under each of two strips. Two
    half-strength blends darken less than one whole one (alpha a becomes
    a - a²/4), and the picture's colour then comes through the band in
    stripes while its brightness does not.
    """
    if steps < 1:
        raise ValueError(f"steps must be >= 1, got {steps}")
    start, end = ass_timestamp(start_ms), ass_timestamp(end_ms)
    events = []
    prev_bottom = 0
    for i in range(steps):
        # Edges shared between neighbours: no seams, no double-coverage. The
        # last one is the band's own, wherever the caller put it.
        edge = band_top + band_height * (i + 1) / steps
        bottom = band_height if i == steps - 1 else min(band_height, 2 * round(edge / 2) - band_top)
        if bottom <= prev_bottom:
            continue
        centre = (prev_bottom + bottom) / 2 / band_height
        alpha = ass_alpha_byte(gradient_alpha_at(centre))
        strip_h = bottom - prev_bottom
        events.append(
            f"Dialogue: 0,{start},{end},Band,,0,0,0,,"
            f"{{\\an7\\pos(0,{band_top + prev_bottom})\\bord0\\shad0\\1c&H000000&\\1a&H{alpha}&\\p1}}"
            f"m 0 0 l {width} 0 {width} {strip_h} 0 {strip_h}{{\\p0}}"
        )
        prev_bottom = bottom
    return events


def dialogue_event(start_ms, end_ms, lines, font_size):
    """The text event, with the CSS soft drop shadow expressed in ASS.

    The style Shadow field offsets diagonally, so a purely vertical CSS shadow
    needs an explicit \\xshad0 plus \\yshad override.
    """
    blur = max(1, round(font_size * 0.045))
    yshad = max(1, round(font_size * 0.033))
    text = "\\N".join(lines)
    return (
        f"Dialogue: 1,{ass_timestamp(start_ms)},{ass_timestamp(end_ms)},Default,,"
        f"0,0,0,,{{\\blur{blur}\\xshad0\\yshad{yshad}}}{text}"
    )


def build_ass_document(
    cues,
    width,
    height,
    font_ratio,
    padtop_ratio,
    padbot_ratio,
    measure,
    font_name=DEFAULT_FONT_NAME,
    steps=DEFAULT_GRADIENT_STEPS,
):
    """Assemble the full ASS document for a cue list.

    Each cue contributes its band — one Layer-0 event per gradient strip — and
    then a single Layer-1 text event. The text keeps the cue's exact timings;
    the band runs on until the next visible cue starts, holding the gradient
    through the deliberate 80ms gaps the way the SPA overlay pins its height —
    the band flashing off and on between cues reads as flicker. Cues whose
    text is blank are skipped entirely: a band with nothing on it would flash a
    dark strip across an otherwise clean frame.
    """
    font_size = font_size_for(font_ratio, height)
    margin_h = round(SIDE_INSET_RATIO * width)
    margin_v = round(padbot_ratio * height)
    padtop_px = round(padtop_ratio * height)
    wrap_width = wrap_width_for(width)

    # Escape first: wrapping then measures the escaped form, so the one
    # backslash each escaped brace adds is counted although libass will not
    # draw it. Braces are vanishingly rare here, and the 2% wrap safety
    # margin absorbs it; measuring the raw text would instead let a line
    # grow past the margin.
    visible = [(cue, text) for cue in cues if (text := escape_ass_text(cue["text"]))]

    lines = [build_ass_header(width, height, font_size, font_name, margin_h, margin_v)]
    cue_lines = wrap_cues([text for _, text in visible], measure, wrap_width, css_font_px(font_ratio, height))
    for i, ((cue, _), wrapped) in enumerate(zip(visible, cue_lines, strict=True)):
        band_top, band_height = band_geometry(height, font_size, len(wrapped), margin_v, padtop_px)
        # max(): a pathological overlapping SRT must not end the band before
        # its own text. The last band ends with its text — nothing to hold for.
        band_end = cue["end_ms"]
        if i + 1 < len(visible):
            band_end = max(band_end, visible[i + 1][0]["start_ms"])
        lines.extend(band_event(cue["start_ms"], band_end, width, band_top, band_height, steps))
        lines.append(dialogue_event(cue["start_ms"], cue["end_ms"], wrapped, font_size))
    return "\n".join(lines) + "\n"


_HEX_COLOUR = re.compile(r"#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})")


def ass_colour(hex_rgb):
    """`#RRGGBB` as an opaque ASS colour: blue first, alpha 00."""
    match = _HEX_COLOUR.fullmatch(hex_rgb or "")
    if not match:
        raise ValueError(f"colour must be #RRGGBB, got {hex_rgb!r}")
    red, green, blue = (part.upper() for part in match.groups())
    return f"&H00{blue}{green}{red}"


def cue_line_counter(cues, font_file):
    """`count_lines` for tools.burn_below: the most lines any of `cues` wraps into.

    Takes the whole talk's cues even when a fragment is rendered, as the page
    does, so a fragment's band is the one the full video has. A cue the burn
    would refuse for its backslash is therefore counted, not raised on: the
    refusal belongs to the cues that are drawn.
    """
    texts = [text for cue in cues if (text := _flatten_and_escape_braces(cue["text"]))]

    def count(font_px, text_width):
        if not texts:
            return None
        measure = text_measurer(font_file, font_px)
        return max(len(wrap_text(text, measure, text_width)) for text in texts)

    return count


def build_below_ass_document(cues, plan, measure, colour, font_name=DEFAULT_FONT_NAME):
    """The ASS document for a `burn_below.FramePlan`: text only, in the band.

    The band itself is not drawn here — the frame was padded out in its colour
    (below_prefilters) — so there is no gradient, and on a flat surface the
    text needs neither outline nor shadow. `measure` must be the measurer at
    `plan.font_px`, the size the plan's line count was taken at.
    """
    font_size = round(plan.font_px * LINE_ADVANCE, 2)
    margin_h = round(SIDE_INSET_RATIO * plan.width)
    # Alignment 8 hangs the text from the top margin: the band's top pad.
    margin_top = plan.band_top + round(BELOW_PAD_TOP_EM * plan.font_px)
    ink = ass_colour(colour)
    lines = [
        *_script_info(plan.width, plan.height),
        f"Style: Default,{font_name},{font_size},{ink},{ink},"
        f"&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,"
        f"8,{margin_h},{margin_h},{margin_top},1",
        *_EVENTS_OPENING,
    ]
    visible = [(cue, text) for cue in cues if (text := escape_ass_text(cue["text"]))]
    cue_lines = wrap_cues([text for _, text in visible], measure, wrap_width_for(plan.width), plan.font_px)
    for (cue, _), wrapped in zip(visible, cue_lines, strict=True):
        text = "\\N".join(wrapped)
        lines.append(
            f"Dialogue: 0,{ass_timestamp(cue['start_ms'])},{ass_timestamp(cue['end_ms'])},Default,,0,0,0,,{text}"
        )
    return "\n".join(lines) + "\n"


def below_prefilters(plan, source_size, surface):
    """The filters that turn the source picture into the plan's frame."""
    filters = []
    if (plan.pic_w, plan.pic_h) != tuple(source_size):
        filters.append(f"scale={plan.pic_w}:{plan.pic_h}")
    ass_colour(surface)  # the same shape check; ffmpeg's own error names no input
    filters.append(f"pad={plan.width}:{plan.height}:{plan.pic_x}:{plan.pic_y}:color=0x{surface[1:].upper()}")
    return filters


def build_ffmpeg_command(video, ass_path, output, fonts_dir, progress_file=None, clip=None, prefilters=None):
    """ffmpeg argv. Audio is copied for the whole video, re-encoded for a clip.

    `progress_file` turns on ffmpeg's own machine-readable `-progress` channel.
    The workflow points it at a file the render-gate steps poll, which is how the
    SPA learns the true encode percentage — see tools/render_gate.py for why that
    detour exists. `-nostats` rides along so the periodic human status line stops
    flooding the job log now that the same numbers go to the file.

    `clip` is a (start_ms, end_ms) pair from tools.burn_clip.parse_clip, and the
    ASS document must already be re-based onto it. An end past the source is
    left to ffmpeg, which simply stops at EOF.

    `prefilters` run before the subtitles are drawn: the below layout's frame
    has to exist before libass can write in its band.
    """
    cmd = ["ffmpeg", "-nostdin", "-y"]
    if progress_file:
        # -progress and -nostats are global options, so they belong with the
        # other globals and, crucially, ahead of the output path: after it
        # ffmpeg would parse them as options of a second output file.
        cmd += ["-progress", progress_file, "-nostats"]
    if clip:
        start_ms, end_ms = clip
        # Input options, before -i. ffmpeg then seeks rather than decoding and
        # discarding everything up to START — most of the encode, for a clip
        # late in a two-hour talk — and the frames reach the ass filter with
        # their clock reset to zero, the timeline the cues were re-based onto.
        cmd += ["-ss", seconds_text(start_ms), "-t", seconds_text(end_ms - start_ms)]
    cmd += [
        "-i",
        video,
        "-vf",
        ",".join([*(prefilters or []), f"ass={ass_path}:fontsdir={fonts_dir}"]),
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "20",
        "-pix_fmt",
        "yuv420p",
    ]
    # A copied audio stream can only start at one of the source's packets, not
    # at an input seek point, so a clip's sound would open out of step with its
    # picture. The whole video has no seek point and keeps its audio untouched.
    cmd += ["-c:a", "aac", "-b:a", "192k"] if clip else ["-c:a", "copy"]
    cmd += ["-movflags", "+faststart", output]
    return cmd


# libass logs the face it settled on as "fontselect: (<request>) -> <path>, <index>,
# <face>". ffmpeg prefixes the line with "[Parsed_ass_0 @ 0x...]".
_FONTSELECT_RESULT = re.compile(r"fontselect:\s*\([^)]*\)\s*->\s*(?P<result>.+)")

# ass_font.c logs this before re-running selection for a single missing glyph.
# Every resolution line after it names a fallback face, not the primary.
_GLYPH_FALLBACK_MARKER = "not found, selecting one more font"

# Supplementary to the positive check below, not a substitute for it: these are
# the three trouble messages libass 0.17.5 emits (ass_fontselect.c). The first
# two are also caught by the face comparison; the third is not, because the
# family resolves correctly and only a single glyph has nowhere to come from —
# which still puts a tofu box on screen.
_FONTSELECT_TROUBLE = (
    "Using default font family",
    "Using default font:",
    "failed to find any fallback with glyph",
)


def _normalized_face(name):
    """Fold a face name for comparison: 'PTSerif-Regular' ~ 'PT Serif Regular'."""
    return re.sub(r"[\s_-]+", "", name).casefold()


# Style words that name the plain cut of a family, so "PT Serif" and
# "PT Serif Regular" mean the same face. Deliberately short: "Bold" and
# "Caption" are *different* widths and must not be folded away.
_NEUTRAL_STYLE_WORDS = ("regular", "book", "roman", "normal")


def accepted_faces(font_name, font_file=None):
    """Folded names a font provider may legitimately report for our font.

    Read out of the TTF when we have it, because a name that merely *looks*
    related is not evidence: "PT Serif Caption" begins with "PT Serif" and sets
    12.6% wider (it is cut for small sizes) — the very corpus-wide re-wrap this
    module exists to prevent. Matching is exact over this set.

    Pillow reads the family, not fontTools: fontTools is a test-only dependency,
    and Pillow is already required at run time to measure with this same file.
    """
    if font_file:
        from PIL import ImageFont

        family, style = ImageFont.truetype(font_file, 16).getname()
        names = {family}
        if style:
            names.add(f"{family} {style}")
        return {_normalized_face(name) for name in names}
    # No file to read: accept the requested family and its plain cuts only.
    folded = _normalized_face(font_name)
    return {folded} | {folded + word for word in _NEUTRAL_STYLE_WORDS}


def font_selection_error(stderr, font_name, font_file=None, require_evidence=True):
    """Return a message if libass did not render with `font_name`, else None.

    Checked *positively* — the resolution line libass logs on success is stable
    across versions, whereas the wording it uses on a miss is not. Since a
    substituted face changes every
    measured width, and therefore every line break in every burned video, a
    result that cannot be proven correct is treated as a failure.

    `require_evidence` is the one deliberate exception, used after the encode:
    the pre-flight probe has already proven the font by then, so a log that
    happens to carry no fontselect line — a quieter build, a truncated capture —
    must not condemn a finished render. Proof is demanded where it is free.
    """
    # Sequential, because ORDER is what tells a substitution from a fallback.
    # libass selects the primary face first; only when a glyph is missing from
    # it does it log "Glyph 0x… not found, selecting one more font" and then a
    # second resolution line for the fallback face. Such fallbacks (Devanagari
    # mantras PT Serif lacks) are legitimate: the layout metrics still come from
    # the primary. A wrong face BEFORE any fallback marker is a substitution.
    faces = []
    fallback_engaged = False
    for line in stderr.splitlines():
        if _GLYPH_FALLBACK_MARKER in line:
            fallback_engaged = True
            continue
        m = _FONTSELECT_RESULT.search(line)
        if m and not fallback_engaged:
            faces.append(m.group("result").split(",")[-1].strip())
    trouble = [phrase for phrase in _FONTSELECT_TROUBLE if phrase in stderr]
    if trouble:
        used = ", ".join(sorted(set(faces))) or "an unknown face"
        return f"libass could not render with {font_name} ({'; '.join(trouble)}; resolved to {used})"
    if not faces:
        if require_evidence:
            return f"could not verify that libass selected {font_name}: no fontselect lines in the log"
        return None
    wanted = accepted_faces(font_name, font_file)
    unexpected = sorted({face for face in faces if _normalized_face(face) not in wanted})
    if unexpected:
        return f"libass resolved {font_name} to {', '.join(unexpected)}"
    return None


# A throwaway frame, sized so a capped probe text fits inside it: every probed
# glyph should be rasterized, not merely shaped.
FONT_PROBE_WIDTH = 640
FONT_PROBE_HEIGHT = 480
FONT_PROBE_FONT_SIZE = 24
FONT_PROBE_LINE_CHARS = 32

# The letters unique to Ukrainian, always probed even if the subtitles happen
# not to use them: if the font resolves but lacks them, libass reaches for
# another face and the probe sees it.
FONT_PROBE_FLOOR = "ҐґЄєІіЇїʼ"

# Purely a guard against a pathological file; a Ukrainian talk uses ~100 distinct
# characters, so this never bites in practice.
FONT_PROBE_MAX_CHARS = 400

# Braces and backslashes are ASS syntax rather than text, and every font has
# them; probing them would mean escaping them.
_PROBE_EXCLUDED = set("{}\\")


def probe_text_for(cues, floor=FONT_PROBE_FLOOR, limit=FONT_PROBE_MAX_CHARS):
    """The distinct characters to prove the font can draw, for these subtitles.

    Probing a fixed string would only prove the family plus a handful of letters;
    a stray № or ♪ in one cue out of four hundred would then surface only after
    a full encode. Sorted, so the probe document is deterministic.
    """
    chars = {ch for cue in cues for ch in cue.get("text", "")} | set(floor)
    usable = sorted(ch for ch in chars if not ch.isspace() and ch not in _PROBE_EXCLUDED)
    return "".join(usable[:limit])


def font_probe_document(font_name, probe_text=FONT_PROBE_FLOOR, font_size=FONT_PROBE_FONT_SIZE):
    """A one-cue ASS document whose only job is to make libass resolve a font.

    It starts at t=0 so the very first rendered frame draws it — the probe would
    otherwise have nothing to report on — and the text is broken into short
    lines so it stays on the probe frame.
    """
    lines = [probe_text[i : i + FONT_PROBE_LINE_CHARS] for i in range(0, len(probe_text), FONT_PROBE_LINE_CHARS)] or [
        ""
    ]
    header = build_ass_header(FONT_PROBE_WIDTH, FONT_PROBE_HEIGHT, font_size, font_name, 0, 0)
    return header + "\n" + dialogue_event(0, 1000, lines, font_size) + "\n"


def build_font_probe_command(ass_path, fonts_dir):
    """One frame rendered to the null muxer, purely to read the font selection.

    ffmpeg maps libass MSGL_INFO to AV_LOG_INFO (vf_subtitles.c), so the
    resolution line is already visible at the default level; `-v verbose` is
    belt and braces, so an inherited quieter default cannot turn the check into
    silence. Rendering to `-f null -` costs a moment and, unlike a post-encode
    check, cannot leave a wrongly wrapped file on disk.
    """
    return [
        "ffmpeg",
        "-nostdin",
        "-v",
        "verbose",
        "-f",
        "lavfi",
        "-i",
        f"color=c=black:s={FONT_PROBE_WIDTH}x{FONT_PROBE_HEIGHT}:d=0.1",
        "-vf",
        f"ass={ass_path}:fontsdir={fonts_dir}",
        "-frames:v",
        "1",
        "-f",
        "null",
        "-",
    ]


def verify_font_selection(font_name, fonts_dir, font_file=None, probe_text=FONT_PROBE_FLOOR):
    """Fail before encoding if libass will not draw `probe_text` in `font_name`."""
    with tempfile.TemporaryDirectory() as tmp:
        probe_ass = os.path.join(tmp, "probe.ass")
        with open(probe_ass, "w", encoding="utf-8") as f:
            f.write(font_probe_document(font_name, probe_text))
        proc = subprocess.run(
            build_font_probe_command(probe_ass, fonts_dir),
            capture_output=True,
            text=True,
        )
    if proc.returncode != 0:
        raise SystemExit(f"font probe failed:\n{proc.stderr[-2000:]}")
    error = font_selection_error(proc.stderr, font_name, font_file=font_file)
    if error:
        raise SystemExit(f"{error}\nA substituted font re-wraps every line; refusing to burn.")


def probe_dimensions(video):
    """Real pixel dimensions of the first video stream."""
    out = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height",
            "-of",
            "json",
            video,
        ],
        check=True,
        capture_output=True,
        text=True,
    ).stdout
    stream = json.loads(out)["streams"][0]
    return int(stream["width"]), int(stream["height"])


# The fewest rows a render has. The text is drawn into the frame's own pixels,
# so on a 320x240 source a letter is some 17px tall and a player enlarging the
# file to a screen blurs it, whatever the encoder did. Nearly every source is
# 480 rows; the few smaller ones are enlarged to that before anything is drawn.
MIN_RENDER_HEIGHT = 480


def render_size(width, height):
    """The size the picture is rendered at: `MIN_RENDER_HEIGHT` rows at the least, in proportion."""
    if height >= MIN_RENDER_HEIGHT:
        return width, height
    return 2 * round(width * MIN_RENDER_HEIGHT / height / 2), MIN_RENDER_HEIGHT


def main(argv=None):
    parser = argparse.ArgumentParser(description="Burn subtitles into a video.")
    parser.add_argument("--srt", required=True)
    parser.add_argument("--video", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--font-ratio", type=float, required=True)
    parser.add_argument("--padtop-ratio", type=float, required=True)
    parser.add_argument("--padbot-ratio", type=float, required=True)
    parser.add_argument("--font-file", default=DEFAULT_FONT_FILE)
    parser.add_argument("--font-name", default=DEFAULT_FONT_NAME)
    parser.add_argument("--gradient-steps", type=int, default=DEFAULT_GRADIENT_STEPS)
    parser.add_argument(
        "--layout",
        choices=("over", "below"),
        default="over",
        help=(
            "over: the text on the picture. below: the frame is extended and the text sits in a band "
            "under the picture; --font-ratio is then of the FRAME's height, and the pad ratios are unused"
        ),
    )
    parser.add_argument("--frame", default="", help="below only: the frame's aspect as W:H, e.g. 16:9")
    parser.add_argument("--theme", default="", help="below only: light or dark, the interface theme to paint in")
    parser.add_argument("--ass-out", help="keep the generated .ass for inspection")
    parser.add_argument(
        "--progress-file",
        help="write ffmpeg's machine-readable -progress stream here (polled by tools.render_gate)",
    )
    parser.add_argument(
        "--clip",
        default="",
        help=(
            "render only START_MS-END_MS of the video; empty renders all of it. "
            "Pass it as --clip=VALUE, or a value such as -5-3000 is read as an option"
        ),
    )
    args = parser.parse_args(argv)

    clip = None
    if args.clip:
        try:
            clip = parse_clip(args.clip)
        except ClipError as e:
            raise SystemExit(str(e)) from None

    # Everything below is laid out for the size that is rendered; only the
    # filter that does the enlarging needs to know what the file holds.
    source = probe_dimensions(args.video)
    width, height = render_size(*source)
    picture = f"{width}x{height}"
    if (width, height) != source:
        picture += f" (enlarged from {source[0]}x{source[1]})"
    all_cues = parse_srt(args.srt)
    total = len(all_cues)
    # First, so everything below sees only what this fragment draws, on its
    # own clock: band bridging runs on the cues as they will play, and the
    # backslash refusal and the font probe judge the frames being made —
    # not a cue from elsewhere in the talk that never reaches one.
    cues = rebase_cues(all_cues, *clip) if clip else all_cues
    # Refused here, before anything runs, so the message can name the cue — the
    # ValueError escape_ass_text would raise later names only the text, and the
    # reviewer is left grepping four hundred cues for it.
    for cue in cues:
        if "\\" in cue.get("text", ""):
            raise SystemExit(
                f"cue {cue.get('idx', '?')} contains a backslash: {cue['text']!r}\n"
                "ASS reads \\N as a line break the layout never counted; "
                "fix the subtitle text."
            )
    if clip:
        # Counted by the test build_ass_document draws by: a cue whose text
        # escapes to nothing puts nothing on screen. Only after the backslash
        # refusal, the one input escape_ass_text raises on.
        drawn = sum(1 for cue in cues if escape_ass_text(cue["text"]))
        print(f"[burn] clip {clip[0]}-{clip[1]} ms: {drawn} of {total} cues on screen")

    prefilters = None
    if args.layout == "below":
        try:
            frame = parse_frame(args.frame)
            colours = below_colors(args.theme)
            scale = scale_for_font_ratio(args.font_ratio, frame)
            plan = plan_frame(width, height, frame, scale, cue_line_counter(all_cues, args.font_file))
        except ValueError as e:
            raise SystemExit(f"below layout: {e}") from None
        measure = text_measurer(args.font_file, plan.font_px)
        doc = build_below_ass_document(cues, plan, measure, colours["fg"], args.font_name)
        prefilters = below_prefilters(plan, source, colours["bg"])
        summary = (
            f"{picture} in a {plan.width}x{plan.height} frame, "
            f"band {plan.band_height}px for {plan.lines} lines, font {plan.font_px:.2f}px"
        )
    else:
        # The measurer takes CSS pixels, not the ASS FontSize — see css_font_px.
        measure = text_measurer(args.font_file, css_font_px(args.font_ratio, height))
        doc = build_ass_document(
            cues,
            width,
            height,
            args.font_ratio,
            args.padtop_ratio,
            args.padbot_ratio,
            measure,
            args.font_name,
            args.gradient_steps,
        )
        if (width, height) != source:
            prefilters = [f"scale={width}:{height}"]
        summary = f"{picture}, FontSize {font_size_for(args.font_ratio, height)}"

    ass_path = args.ass_out or os.path.join(tempfile.mkdtemp(), "subs.ass")
    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(doc)
    print(f"[burn] {summary}, ASS at {ass_path}")

    fonts_dir = os.path.dirname(os.path.abspath(args.font_file))
    verify_font_selection(args.font_name, fonts_dir, args.font_file, probe_text_for(cues))

    cmd = build_ffmpeg_command(args.video, ass_path, args.output, fonts_dir, args.progress_file, clip, prefilters)
    print("[burn] " + " ".join(cmd))
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise SystemExit(f"ffmpeg failed:\n{proc.stderr[-4000:]}")
    # ffmpeg can truncate on a damaged source and still exit 0; its stderr is
    # then the only evidence. Tail-bounded so a chatty encode cannot flood the log.
    if proc.stderr:
        sys.stderr.write("[burn] ffmpeg stderr (tail):\n" + proc.stderr[-4000:] + "\n")
    # Second net after the pre-flight probe; silence is tolerated here — see
    # font_selection_error.
    error = font_selection_error(proc.stderr, args.font_name, font_file=args.font_file, require_evidence=False)
    if error:
        # Never leave a wrongly wrapped file behind: it looks like a finished burn.
        with contextlib.suppress(OSError):
            os.remove(args.output)
        raise SystemExit(f"{error}\nA substituted font re-wraps every line; removed {args.output}.")
    print(f"[burn] wrote {args.output}")


if __name__ == "__main__":
    main()
