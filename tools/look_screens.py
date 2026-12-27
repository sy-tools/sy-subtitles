"""The screens tools/look_compare.py shoots, and how each is reached. A screen the
app gains gets its line in SCREENS."""

import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass
from urllib.parse import quote

from playwright.sync_api import Page

TALK = "1992-07-19_Guru-Puja"
VIDEO = "Guru-Puja-Talk-Gravity"
TWO_LINE_CUE_AT = 62

PHONE = {"device_scale_factor": 2, "is_mobile": True, "has_touch": True}
SIZES = {
    "desktop": {"viewport": {"width": 1440, "height": 900}},
    "phone": {"viewport": {"width": 390, "height": 844}, **PHONE},
    "tablet": {"viewport": {"width": 820, "height": 1180}, **PHONE},
    "phone turned": {"viewport": {"width": 844, "height": 390}, **PHONE},
}
THEMES = ("light", "dark")


@dataclass(frozen=True)
class Screen:
    name: str
    address: str
    reach: Callable[[Page], None]
    view: str = ""
    signed_in: bool = False
    # Further down there is only more of the same: shot no further than its first
    # window, where the other screens are shot to their end.
    long: bool = False
    # The style catalog is shot a section at a time, so a change names the one it
    # is in and does not push all those below it.
    each: str = ""


def _shown(selector: str) -> Callable[[Page], None]:
    return lambda page: page.wait_for_selector(selector)


def _cue(page: Page) -> None:
    page.wait_for_function("() => previewState && previewState.subtitles?.length && window._vimeoPlayer")
    page.evaluate("(at) => _vimeoPlayer._setTime(at)", TWO_LINE_CUE_AT)
    page.wait_for_function("(at) => previewState.lastSec === at && previewState.lastText", arg=TWO_LINE_CUE_AT)


def _marker_mode(page: Page) -> None:
    _cue(page)
    page.evaluate("SPA.setPreviewMode('marker')")


def _fullscreen(layout: str) -> Callable[[Page], None]:
    def reach(page: Page) -> None:
        _cue(page)
        # The browser's own fullscreen is another window size in each engine.
        page.evaluate("Element.prototype.requestFullscreen = Element.prototype.webkitRequestFullscreen = undefined")
        page.evaluate("(layout) => SPA.toggleFullscreen(layout)", layout)

    return reach


def _preferences(page: Page) -> None:
    _shown(LIST)(page)
    page.click("#prefs-btn")


def _dialog(page: Page) -> None:
    _shown(LIST)(page)
    page.evaluate("""() => { SPA.confirm({
        title: 'Скинути всі правки?', body: 'Правки цієї промови зникнуть із цього браузера.',
        confirmLabel: 'Скинути', danger: true,
    }); }""")


def _by_subtitles(page: Page) -> None:
    _shown(UKRAINIAN)(page)
    page.select_option("#review-mode-select", "srt")
    page.wait_for_function("() => reviewState.mode === 'srt' && reviewState.alignedRows?.length")


def _with_video(page: Page) -> None:
    _shown(UKRAINIAN)(page)
    page.evaluate("(slug) => SPA.openTranscriptVideo(slug)", VIDEO)
    page.wait_for_selector("#sync-player-bar:not([hidden])")


LIST = ".talk-item"
UKRAINIAN = "#view-review.active .cell.uk .cell-text"
PREVIEW = f"#/preview/{TALK}/{VIDEO}"
REVIEW = f"#/review/{TALK}"
SHARE = "#/s/" + hashlib.sha256(f"{TALK}/{VIDEO}".encode()).hexdigest()[:10]
FORM = "#/add?data=" + quote(
    json.dumps(
        {
            "t": "Guru Puja: Gurus who belong to the collective",
            "d": "2001-07-08",
            "u": "https://www.amruta.org/2001/07/08/guru-puja/",
            "loc": "Campus, Cabella Ligure (Italy)",
            "v": [{"id": "1234", "h": "abcd"}],
            "tx": "Today we are here to do the Guru Puja.\nIt is a great day.",
        }
    ),
    safe="",
)

SCREENS = [
    Screen("list", "#/", _shown(LIST), view="index", long=True),
    Screen("list, signed in", "#/", _shown(".take-review-btn"), signed_in=True, long=True),
    Screen("preferences", "#/", _preferences, long=True),
    Screen("dialog", "#/", _dialog, long=True),
    Screen("preview", PREVIEW, _cue, view="preview"),
    Screen("preview, signed in", PREVIEW, _cue, signed_in=True),
    Screen("preview, markers", PREVIEW, _marker_mode),
    Screen("fullscreen", PREVIEW, _fullscreen("over")),
    Screen("fullscreen, subtitles below", PREVIEW, _fullscreen("below")),
    Screen("shared link", SHARE, _cue),
    Screen("review", REVIEW, _shown(UKRAINIAN), view="review", long=True),
    Screen("review, signed in", REVIEW, _shown(UKRAINIAN), signed_in=True, long=True),
    Screen("review, with the video", REVIEW, _with_video, long=True),
    Screen("review, by subtitles", REVIEW, _by_subtitles, long=True),
    Screen("add a talk", "#/add", _shown("#view-add.active"), view="add", signed_in=True),
    Screen("add a talk, the form", FORM, _shown("#add-form"), signed_in=True),
    Screen("styleguide", "", _shown(".sg-section"), each=".sg-section"),
]
