"""Validators for values that flow from PR-controlled inputs into workflow shell/Python.

Used by workflows that build matrices from meta.yaml or accept free-form inputs.
Reject anything outside a strict allowlist — fail loud before values reach `run:`.
"""

from __future__ import annotations

import re
import sys

from tools.burn_clip import ClipError, parse_clip
from tools.talk_slug import SLUG_MAX_LEN

# [0-9], not \d, which matches every Unicode digit. Also a contract: the SPA reads
# this id back out of the run name with the same pattern, and a browser's \d is ASCII.
TALK_ID_RE = re.compile(rf"^[0-9]{{4}}-[0-9]{{2}}-[0-9]{{2}}_[A-Za-z0-9_.-]{{1,{SLUG_MAX_LEN}}}$")
# First char alphanumeric/underscore: rejects dot-only values (".", "..")
# and option-like values ("-rf", "--help") that defeat path safety. A video is
# named by the same slugify as a talk, so it shares the talk's length limit:
# any slug slugify makes is a valid video slug.
VIDEO_SLUG_RE = re.compile(rf"^[A-Za-z0-9_][A-Za-z0-9_.-]{{0,{SLUG_MAX_LEN - 1}}}$")
VIMEO_URL_RE = re.compile(r"^https://(?:www\.)?(?:vimeo\.com|player\.vimeo\.com/video)/\d+(?:/[0-9a-f]+)?/?$")
# Provider ids carried by an r2 video_ref (tools/vimeo_codec.py). ASCII classes,
# so a decoded id is safe in a URL or on a command line as is. A YouTube id is
# exactly 11 characters; Google publishes no length for a Drive file id, so
# that one is a band around the lengths seen in practice.
YOUTUBE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
DRIVE_ID_RE = re.compile(r"^[A-Za-z0-9_-]{25,64}$")
# A Bunny Stream video is "<library>/<guid>": a numeric library id and a
# lower-case UUID. The codec lower-cases the guid on encode, so a stored id
# has exactly one spelling.
BUNNY_ID_RE = re.compile(r"^[0-9]{1,12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
# A branch or tag name. Slashes are allowed because that is the shape edit-sync
# produces ("sync/<user>/<talk>--<slug>-uk"); a leading dash is not, so the value
# can never be read as an option by whatever consumes it. Everything git itself
# forbids in a ref (space, ~, ^, :, ?, *, [, \, @{) is outside the class.
GIT_REF_RE = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._/-]{0,254}$")
# [0-9], not \d, which matches every Unicode digit. Four digits at most: the
# band tops out at 1000, and a bounded pattern never feeds int() a huge string.
SUBS_SCALE_RE = re.compile(r"[1-9][0-9]{0,3}")
SUBS_SCALE_MIN = 10
SUBS_SCALE_MAX = 1000
# What makeRequestId in site/js/burn_video.js produces: "req-", a millisecond
# stamp, "-", a 16-bit noise, both in lowercase base36. Eleven characters is the
# widest stamp a safe integer spells; four is 0xffff ("1ekf"). The SPA's run-name
# parser holds the same pattern (BURN_RUN_REQUEST_RE), pinned by a test.
REQUEST_ID_RE = re.compile(r"req-[a-z0-9]{1,11}-[a-z0-9]{1,4}")
BURN_LAYOUTS = ("over", "below")
BURN_THEMES = ("light", "dark")


class InvalidWorkflowInput(ValueError):
    pass


def validate_talk_id(value: str) -> str:
    if not TALK_ID_RE.fullmatch(value):
        raise InvalidWorkflowInput(f"invalid talk_id: {value!r}")
    return value


def validate_video_slug(value: str) -> str:
    if not VIDEO_SLUG_RE.fullmatch(value):
        raise InvalidWorkflowInput(f"invalid video slug: {value!r}")
    return value


def validate_git_ref(value: str) -> str:
    """Validate a branch/tag name that a workflow will check out.

    The burn workflow takes the ref holding the subtitles as an input, so that
    the RENDERER is always the dispatched version while the CONTENT can come
    from a reviewer's long-lived edit branch. That input reaches a checkout and
    a `run:` block, hence this guard.
    """
    if not GIT_REF_RE.fullmatch(value) or ".." in value or "//" in value or value.endswith("/"):
        raise InvalidWorkflowInput(f"invalid git ref: {value!r}")
    return value


def validate_subs_scale(value: str) -> str:
    """Validate the subtitle size, in whole percent, a burn was requested at.

    It changes nothing in the render — sizing comes from the measured ratios —
    and exists to be recorded in the run name, where the SPA reads it back.
    Hence strict: a value that parses loosely would be listed as something else.
    """
    if not SUBS_SCALE_RE.fullmatch(value) or not SUBS_SCALE_MIN <= int(value) <= SUBS_SCALE_MAX:
        raise InvalidWorkflowInput(
            f"subs_scale must be a whole percent from {SUBS_SCALE_MIN} to {SUBS_SCALE_MAX}; got {value!r}"
        )
    return value


def validate_request_id(value: str) -> str:
    """Validate the token a burn's caller finds its run by.

    It is the last field of the run name, and the SPA lists created videos by
    reading those fields from the right. Unchecked, a request_id such as
    "1993-09-19_X/Talk · SomeoneElse · 150% · 0-5000 · req-x-y" would list the
    run as another talk, author, scale and clip; refused here, the run fails
    and never reaches that list, which reads successful runs only.
    """
    if not REQUEST_ID_RE.fullmatch(value):
        raise InvalidWorkflowInput(f"invalid request_id: {value!r}")
    return value


def validate_burn_layout(layout: str, frame: str, theme: str) -> None:
    """Validate which of the two layouts a burn renders, with what `below` needs.

    A below render writes its frame and theme into the run name, where the SPA
    reads them back from the right, so both are held to their exact shape: a
    frame such as "16:9 · req-a-1" would otherwise forge the fields after it.
    An overlay render takes neither, and one that carries them is refused
    rather than silently rendered as something its caller did not ask for.
    """
    if layout not in BURN_LAYOUTS:
        raise InvalidWorkflowInput(f"layout must be one of {', '.join(BURN_LAYOUTS)}; got {layout!r}")
    if layout == "over":
        if frame:
            raise InvalidWorkflowInput(f"frame is for layout=below only; got {frame!r}")
        if theme:
            raise InvalidWorkflowInput(f"theme is for layout=below only; got {theme!r}")
        return
    # Imported here, not at the top: it reads site/js/burn_geometry.js, and the
    # other workflows that import this module check out only what they need.
    from tools.burn_below import parse_frame

    try:
        parse_frame(frame)
    except ValueError as e:
        raise InvalidWorkflowInput(str(e)) from None
    if theme not in BURN_THEMES:
        raise InvalidWorkflowInput(f"theme must be one of {', '.join(BURN_THEMES)}; got {theme!r}")


def validate_clip(value: str) -> str:
    """Validate the fragment a burn renders; empty means the whole video.

    The grammar is tools/burn_clip.py's, not a copy of it: the burner parses the
    same string, and a guard that disagreed would pass a clip the render then
    refuses after the whole download.
    """
    if value == "":
        return value
    try:
        parse_clip(value)
    except ClipError as e:
        raise InvalidWorkflowInput(str(e)) from None
    return value


def validate_vimeo_url(value: str) -> str:
    if not VIMEO_URL_RE.fullmatch(value):
        raise InvalidWorkflowInput(f"invalid vimeo_url: {value!r}")
    return value


def validate_video_ref(value: str, allowed: tuple[str, ...] = ("vimeo",)) -> str:
    """Validate an obfuscated ``video_ref`` (see tools/vimeo_codec.py).

    Decodes the ref, so the injection protection survives the obfuscation
    layer: a Vimeo ref is re-checked against ``VIMEO_URL_RE``, and the codec
    itself refuses a YouTube or Drive id outside its pattern. Returns the ref
    unchanged on success.

    ``allowed`` names the providers the caller can handle. The default is
    Vimeo alone, so the check fails closed: a gate in front of code that only
    knows Vimeo keeps refusing every other provider until that code is taught
    it and the gate is widened in the same change.
    """
    # Imported lazily: the codec imports this module for the id patterns.
    from tools.vimeo_codec import decode_video_source

    try:
        source = decode_video_source(value)
    except ValueError as e:
        raise InvalidWorkflowInput(f"invalid video_ref: {value!r} ({e})") from None
    if source.provider not in allowed:
        raise InvalidWorkflowInput(
            f"video_ref {value!r} has provider {source.provider!r}, expected one of: {', '.join(allowed)}"
        )
    if source.provider == "vimeo" and not VIMEO_URL_RE.fullmatch(source.watch_url):
        raise InvalidWorkflowInput(f"video_ref {value!r} decodes to invalid vimeo_url: {source.watch_url!r}")
    return value


def die(msg: str) -> None:
    print(f"::error::{msg}", file=sys.stderr)
    sys.exit(1)
