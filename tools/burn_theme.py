"""The colours of a below-layout render, read from the palette's one copy.

Fullscreen paints the band under the picture, and the margins beside it, in
the interface theme. A render ordered in that theme is painted the same, so
the two colours are looked up in site/css/tokens.css rather than kept here.
Stdlib only, like tools/burn_geometry.py.
"""

import re
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "site" / "css" / "tokens.css"

# The explicit blocks, not the `prefers-color-scheme` one: a render has no OS.
_BLOCK_OPENERS = {"light": ":root {", "dark": '[data-theme="dark"] {'}

# What components.css paints the band with: dark has a letterbox colour and
# the band takes it; light has none, so the fullscreen surface shows through.
# tests/test_burn_theme.py reads the CSS to hold this to it.
SURFACE_TOKEN = {"light": "--bg3", "dark": "--player-letterbox"}
TEXT_TOKEN = "--fg"

_HEX = r"#(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})"


def _block(theme):
    css = SOURCE.read_text(encoding="utf-8")
    match = re.search(r"^" + re.escape(_BLOCK_OPENERS[theme]) + r"\n(.*?)^\}", css, re.M | re.S)
    if not match:
        raise RuntimeError(f"{SOURCE} has no `{_BLOCK_OPENERS[theme]}` block for the {theme} theme")
    return match.group(1)


def _token(block, name, theme):
    match = re.search(rf"(?<![\w-]){re.escape(name)}:\s*({_HEX})\s*;", block)
    if not match:
        raise RuntimeError(f"{SOURCE}: the {theme} theme no longer sets {name} to a hex colour")
    value = match.group(1).upper()
    if len(value) == 4:
        value = "#" + "".join(ch * 2 for ch in value[1:])
    return value


def below_colors(theme):
    """{"bg", "fg"} as #RRGGBB: the band's surface and its text."""
    if theme not in _BLOCK_OPENERS:
        raise ValueError(f"theme must be one of {sorted(_BLOCK_OPENERS)}, got {theme!r}")
    block = _block(theme)
    return {
        "bg": _token(block, SURFACE_TOKEN[theme], theme),
        "fg": _token(block, TEXT_TOKEN, theme),
    }
