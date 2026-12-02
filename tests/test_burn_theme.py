"""A below-layout render is painted in the interface theme it was ordered in.

The band and the margins beside the picture take the colours fullscreen shows
them in. Those colours are palette tokens, and the palette has one copy:
site/css/tokens.css.
"""

import re

import pytest

from tools import burn_theme

COMPONENTS = "site/css/components.css"


def _rule(selector):
    with open(COMPONENTS, encoding="utf-8") as f:
        css = f.read()
    match = re.search(re.escape(selector) + r"\s*\{(.*?)\}", css, re.S)
    assert match, f"{COMPONENTS} has no rule for {selector}"
    return match.group(1)


def test_light_is_the_fullscreen_surface_in_the_themes_ink():
    assert burn_theme.below_colors("light") == {"bg": "#F0E9D7", "fg": "#221E18"}


def test_dark_is_the_players_letterbox_in_the_themes_ink():
    assert burn_theme.below_colors("dark") == {"bg": "#000000", "fg": "#F0E8D6"}


def test_an_unknown_theme_is_refused():
    with pytest.raises(ValueError, match="theme"):
        burn_theme.below_colors("sepia")


def test_a_token_that_moved_fails_loudly(tmp_path, monkeypatch):
    css = tmp_path / "tokens.css"
    css.write_text(':root {\n  --fg: #221E18;\n}\n[data-theme="dark"] {\n  --fg: #F0E8D6;\n}\n', encoding="utf-8")
    monkeypatch.setattr(burn_theme, "SOURCE", css)
    with pytest.raises(RuntimeError, match="--bg3"):
        burn_theme.below_colors("light")
    with pytest.raises(RuntimeError, match="--player-letterbox"):
        burn_theme.below_colors("dark")


def test_a_missing_theme_block_fails_loudly(tmp_path, monkeypatch):
    css = tmp_path / "tokens.css"
    css.write_text(":root {\n  --bg3: #F0E9D7;\n  --fg: #221E18;\n}\n", encoding="utf-8")
    monkeypatch.setattr(burn_theme, "SOURCE", css)
    with pytest.raises(RuntimeError, match="dark"):
        burn_theme.below_colors("dark")


def test_the_tokens_are_the_ones_the_page_paints_the_band_with():
    """The mapping below is the page's CSS, read: change one and this fails.

    Light has no --player-letterbox, so the band is transparent over the
    fullscreen surface; dark paints the letterbox itself.
    """
    assert "background: var(--bg3)" in _rule("#view-preview.fs-mode")
    band = _rule('#view-preview.fs-mode[data-fs-layout="below"] #subtitle-overlay')
    assert "background: var(--player-letterbox, transparent)" in band
    assert "color: var(--fg)" in band
    assert burn_theme.SURFACE_TOKEN == {"light": "--bg3", "dark": "--player-letterbox"}
    assert burn_theme.TEXT_TOKEN == "--fg"


def test_light_defines_no_letterbox_of_its_own():
    """Were it to gain one, the band would take it and the mapping above would lie."""
    with open(burn_theme.SOURCE, encoding="utf-8") as f:
        light = re.search(r"^:root \{(.*?)^\}", f.read(), re.M | re.S).group(1)
    assert "--player-letterbox" not in light


def test_the_reader_is_stdlib_only():
    with open("tools/burn_theme.py", encoding="utf-8") as f:
        imports = re.findall(r"^(?:import|from) (\S+)", f.read(), re.M)
    assert set(imports) <= {"re", "pathlib"}, imports
