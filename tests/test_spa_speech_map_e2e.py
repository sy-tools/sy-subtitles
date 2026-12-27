"""E2E for the experimental features: the switch that offers them, under expert
mode, and the one there is, the speech map under a video's player."""

import io
import json

import pytest
from PIL import Image

from tests.conftest import E2E_DEVICE
from tests.test_preview_spa import (  # noqa: F401
    MOCK_TREE,
    _goto_preview_video,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)
from tests.test_spa_kept_first_e2e import NOW, THEN, GitHub, _first_visit, _next_visit, _wait_for_player
from tests.test_spa_spoken_words_e2e import _asked, _note_what_the_player_is_asked, _serve
from tests.test_spa_yt_watch import _handover
from tools import share_pages

pytestmark = pytest.mark.e2e

EXPERT = "localStorage.setItem('sy_expert_mode', '1');"
EXPERIMENTS = EXPERT + "localStorage.setItem('sy_experiments', '1');"
ROW = "#prefs-experiments-row"
SWITCH = "#prefs-experiments"

TALK = "2001-01-01_Test-Talk"
VIDEO = "Test-Video"
PREVIEW = "#preview-speech-map"
REVIEW = "#review-speech-map"

# The recording is as long as the players' of the tests: an hour. It is spoken
# in for the first ten minutes and for the last half hour, two words a second;
# the subtitles cover the first ten minutes from the second on.
HOUR = 3600
SPOKEN = [*range(0, 600), *range(1800, HOUR)]
WHISPER = json.dumps(
    {"segments": [{"words": [{"word": " a", "start": s + h, "end": s + h + 0.4} for s in SPOKEN for h in (0, 0.5)]}]}
)
PARAGRAPHS = ["Перший абзац цієї промови.", "Другий абзац тієї самої промови."]
SRT = f"""1
00:02:00,000 --> 00:06:00,000
{PARAGRAPHS[0]}

2
00:06:00,000 --> 00:10:00,000
{PARAGRAPHS[1]}

"""
SPEECH_ROW, SUBTITLE_ROW, TICK_ROW = 5, 10, 13
SPEECH = (
    "[...document.querySelectorAll('#preview-speech-map .speech-map__speech')].map((p) => p.getAttribute('d')).join('')"
)


def test_the_switch_is_offered_under_expert_mode_and_only_with_it_on(server, page):  # noqa: F811
    goto_spa(page, server)
    page.click("#prefs-btn")
    assert page.locator(ROW).is_hidden()

    page.click("#prefs-expert")
    assert page.locator(ROW).is_visible()
    assert not page.locator(SWITCH).is_checked(), "the features are off until asked for"
    assert page.evaluate("document.getElementById('prefs-expert').closest('.prefs-row').nextElementSibling.id") == (
        "prefs-experiments-row"
    )

    page.click("#prefs-expert")
    assert page.locator(ROW).is_hidden()


def test_the_choice_is_kept_and_comes_back_with_expert_mode(server, page):  # noqa: F811
    goto_spa(page, server)
    page.click("#prefs-btn")
    page.click("#prefs-expert")
    page.click(SWITCH)

    page.reload()
    page.click("#prefs-btn")
    assert page.locator(SWITCH).is_checked()
    assert page.evaluate("experimentsOn()")

    page.click("#prefs-expert")
    assert not page.evaluate("experimentsOn()"), "a feature nobody can see the switch of must not stay on"
    page.click("#prefs-expert")
    assert page.locator(SWITCH).is_checked()


def test_the_row_says_what_it_holds_in_both_languages(server, page):  # noqa: F811
    page.add_init_script(EXPERT + "localStorage.setItem('sy_lang', 'uk');")
    goto_spa(page, server)
    page.click("#prefs-btn")
    assert page.locator(ROW).inner_text().strip() == "Експериментальні можливості"
    assert "Карта мовлення" in page.locator(ROW).get_attribute("title")
    page.click("#prefs-lang button:has-text('EN')")
    assert page.locator(ROW).inner_text().strip() == "Experimental features"
    assert "speech map" in page.locator(ROW).get_attribute("title").lower()


def _serve_the_recording(page):  # noqa: F811
    _serve(page, "final/uk.srt", SRT)
    _serve(page, "transcript_uk.txt", "Мова промови: англійська\n\n" + "\n\n".join(PARAGRAPHS) + "\n")
    return _serve(page, f"{VIDEO}/source/whisper.json", WHISPER)


def _open_preview(page, server, experiments=True):  # noqa: F811
    asked = _serve_the_recording(page)
    page.add_init_script(EXPERIMENTS if experiments else EXPERT)
    _goto_preview_video(page, server)
    if experiments:
        _drawn(page, PREVIEW)
    return asked


def _drawn(page, where):  # noqa: F811
    # A closed map keeps its drawing.
    page.wait_for_function(
        """(sel) => !document.querySelector(sel).hidden
          && ['subs', 'ticks'].every((part) => document.querySelector(sel + ' .speech-map__' + part).getAttribute('d'))""",
        arg=where,
    )


def _open_review(page, server):  # noqa: F811
    asked = _serve_the_recording(page)
    page.add_init_script(EXPERIMENTS)
    goto_spa(page, server, f"#/review/{TALK}")
    page.wait_for_selector(".cell.uk .cell-text")
    return asked


def _open_the_video(page):  # noqa: F811
    page.evaluate("(slug) => SPA.openTranscriptVideo(slug)", VIDEO)
    _drawn(page, REVIEW)
    page.wait_for_function("() => window._vimeoPlayer")  # its script can come after the map is drawn


def _inked(page, where):  # noqa: F811
    """A function of a moment and a row: is the map drawn on there?"""
    shot = Image.open(io.BytesIO(page.locator(where).screenshot())).convert("RGB")
    box, drawing = page.locator(where).bounding_box(), page.locator(f"{where} svg").bounding_box()
    # By the width: a map that starts on a fraction of a pixel is shot a pixel taller than it is.
    scale = shot.width / box["width"]

    def pixel(second, row):
        y = (drawing["y"] - box["y"] + row + 0.5) * scale
        return shot.getpixel((min(shot.width - 1, int(second / HOUR * shot.width)), int(y)))

    return lambda second, row: pixel(second, row) != pixel(1200, SPEECH_ROW)


def _leave_for_the_list(page):  # noqa: F811
    # The mock player takes the frame's place, and by its name the page finds the video still open.
    page.evaluate("document.getElementById('mock-player').id = 'vimeo-player'")
    page.evaluate("location.hash = ''")
    # The map closes as the list is drawn, not as the screen changes.
    page.wait_for_selector("#view-index.active .talk-item")


def _press_at(page, where, second, length=HOUR):  # noqa: F811
    box = page.locator(where).bounding_box()
    return box["x"] + box["width"] * second / length, box["y"] + box["height"] / 2


def _head_at(page, where):  # noqa: F811
    """The second the playhead is drawn at."""
    drawn = page.locator(where).bounding_box()
    head = page.locator(f"{where} .speech-map__head").bounding_box()
    return (head["x"] + head["width"] / 2 - drawn["x"]) / drawn["width"] * HOUR


@pytest.mark.mobile
def test_the_map_comes_and_goes_with_the_switch(server, page):  # noqa: F811
    asked = _open_preview(page, server, experiments=False)
    assert page.locator(PREVIEW).is_hidden()
    assert asked == [], "nobody downloads what they have not asked for"

    page.click("#prefs-btn")
    page.click(SWITCH)
    page.locator(PREVIEW).wait_for(state="visible")
    assert len(asked) == 1
    page.click(SWITCH)
    assert page.locator(PREVIEW).is_hidden()


def test_the_switch_asks_for_nothing_with_no_video_on_the_screen(server, page):  # noqa: F811
    asked = _open_preview(page, server, experiments=False)
    _leave_for_the_list(page)
    page.click("#prefs-btn")
    page.click(SWITCH)
    page.evaluate("() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    assert asked == []

    page.go_back()
    _drawn(page, PREVIEW)


@pytest.mark.mobile
def test_it_draws_the_speech_the_subtitles_and_the_paragraphs(server, page):  # noqa: F811
    _open_preview(page, server)
    inked = _inked(page, PREVIEW)
    speech = {second: inked(second, SPEECH_ROW) for second in (300, 1000, 1700, 1900, 3500)}
    assert speech == {300: True, 1000: False, 1700: False, 1900: True, 3500: True}
    subtitles = {second: inked(second, SUBTITLE_ROW) for second in (60, 240, 500, 1000, 3000)}
    assert subtitles == {60: False, 240: True, 500: True, 1000: False, 3000: False}
    paragraphs = {second: inked(second, TICK_ROW) for second in (120, 240, 360, 480)}
    assert paragraphs == {120: True, 240: False, 360: True, 480: False}


@pytest.mark.mobile
def test_it_stands_between_the_video_and_its_handle_and_moves_only_what_is_below(server, page):  # noqa: F811
    _open_preview(page, server, experiments=False)
    page.wait_for_selector("#preview-player-resize")
    places = """() => Object.fromEntries(['.video-wrap', '#preview-player-resize', '#subtitle-overlay'].map((sel) => {
      const box = document.querySelector('#view-preview ' + sel).getBoundingClientRect();
      return [sel, { top: box.top + scrollY, height: box.height, width: box.width }];
    }))"""
    before = page.evaluate(places)
    page.evaluate("SPA.toggleExperiments()")
    _drawn(page, PREVIEW)
    after = page.evaluate(places)
    drawn = page.locator(PREVIEW).bounding_box()

    # Half a pixel: a pinned player stands on the header's height rounded up.
    assert after[".video-wrap"] == pytest.approx(before[".video-wrap"], abs=0.5)
    assert abs(drawn["y"] - (after[".video-wrap"]["top"] + after[".video-wrap"]["height"])) < 1
    assert 16 <= drawn["height"] <= 24
    for below in ("#preview-player-resize", "#subtitle-overlay"):
        assert after[below]["top"] - before[below]["top"] == pytest.approx(drawn["height"], abs=0.5), below
        assert after[below]["height"] == pytest.approx(before[below]["height"], abs=0.1), below


def test_a_press_takes_the_player_there(server, page):  # noqa: F811
    _open_preview(page, server)
    _note_what_the_player_is_asked(page)
    page.mouse.click(*_press_at(page, PREVIEW, 900))
    assert _asked(page) == [pytest.approx(900, abs=5)]


def test_a_drag_takes_the_player_once_to_where_it_ends(server, page):  # noqa: F811
    _open_preview(page, server)
    _note_what_the_player_is_asked(page)
    page.mouse.move(*_press_at(page, PREVIEW, 300))
    page.mouse.down()
    page.mouse.move(*_press_at(page, PREVIEW, 1500), steps=5)
    x, y = _press_at(page, PREVIEW, 2700)
    page.mouse.move(x, y - 200, steps=5)
    assert _asked(page) == []
    page.mouse.up()
    assert _asked(page) == [pytest.approx(2700, abs=5)], "off the map the press is still the map's"


@pytest.mark.mobile
@pytest.mark.skipif(not E2E_DEVICE, reason="a desktop's page takes no touch")
def test_a_tap_takes_the_player_there(server, page):  # noqa: F811
    _open_preview(page, server)
    _note_what_the_player_is_asked(page)
    page.touchscreen.tap(*_press_at(page, PREVIEW, 1800))
    page.wait_for_function("() => window.asked.length")
    assert _asked(page) == [pytest.approx(1800, abs=15)]
    assert page.locator(f"{PREVIEW} .speech-map__tip").is_hidden()


@pytest.mark.mobile
@pytest.mark.skipif(E2E_DEVICE != "pixel", reason="only Chromium lets a test slide a finger")
def test_a_finger_slid_along_the_map_seeks_once_and_one_slid_across_it_scrolls_the_page(server, page):  # noqa: F811
    _open_preview(page, server)
    page.evaluate("document.body.style.paddingBottom = '3000px'")
    _note_what_the_player_is_asked(page)
    finger = page.context.new_cdp_session(page)

    def touch(kind, *points):
        points = [{"x": x, "y": y} for x, y in points]
        finger.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": points})

    def slide(start, end):
        touch("touchStart", start)
        for step in range(1, 11):
            touch("touchMove", [a + (b - a) * step / 10 for a, b in zip(start, end, strict=True)])
        touch("touchEnd")

    slide(_press_at(page, PREVIEW, 300), _press_at(page, PREVIEW, 2700))
    page.wait_for_function("() => window.asked.length")
    assert _asked(page) == [pytest.approx(2700, abs=15)]
    assert page.evaluate("scrollY") == 0

    x, y = _press_at(page, PREVIEW, 300)
    slide((x, y), (x, y - 200))
    page.wait_for_function("() => scrollY > 0")
    assert _asked(page) == []


def test_the_pointer_reads_the_subtitle_under_it_as_the_page_shows_it(server, page):  # noqa: F811
    _open_preview(page, server)
    tip = page.locator(f"{PREVIEW} .speech-map__tip")
    page.mouse.move(*_press_at(page, PREVIEW, 240))
    assert tip.is_visible()
    assert tip.locator(".speech-map__time").inner_text() == "04:00"
    assert tip.locator(".speech-map__cue").inner_text() == PARAGRAPHS[0]
    page.evaluate("previewState.edits.uk = { 0: 'Виправлений рядок.' }")
    page.mouse.move(*_press_at(page, PREVIEW, 250))
    assert tip.locator(".speech-map__cue").inner_text() == "Виправлений рядок."
    page.mouse.move(*_press_at(page, PREVIEW, 1200))
    assert tip.locator(".speech-map__cue").is_hidden()


@pytest.mark.parametrize("second", [0, HOUR])
def test_the_readout_stays_inside_the_map_at_either_end(server, page, second):  # noqa: F811
    _open_preview(page, server)
    x, y = _press_at(page, PREVIEW, second)
    page.mouse.move(x - 1 if second else x + 1, y)
    drawn = page.locator(PREVIEW).bounding_box()
    tip = page.locator(f"{PREVIEW} .speech-map__tip").bounding_box()
    assert tip["x"] >= drawn["x"] - 0.5
    assert tip["x"] + tip["width"] <= drawn["x"] + drawn["width"] + 0.5
    assert tip["y"] + tip["height"] <= drawn["y"], "over the video, clear of the map it reads"


def test_the_arrows_step_the_player_once_and_space_still_plays(server, page):  # noqa: F811
    _open_preview(page, server)
    _note_what_the_player_is_asked(page)
    page.focus(PREVIEW)
    page.keyboard.press("ArrowRight")
    assert _asked(page) == [5]
    page.keyboard.press("PageUp")
    assert _asked(page) == [65]
    page.keyboard.press(" ")
    page.wait_for_function("() => window.asked.length")
    assert _asked(page) == ["play"]


def test_a_press_leaves_the_page_its_keys(server, page):  # noqa: F811
    _open_review(page, server)
    _open_the_video(page)
    page.evaluate("document.body.style.paddingBottom = '3000px'")
    _note_what_the_player_is_asked(page)
    page.mouse.click(*_press_at(page, REVIEW, 1800))
    assert _asked(page) == [pytest.approx(1800, abs=5)]
    page.keyboard.press("PageDown")
    page.wait_for_function("() => scrollY > 0")
    assert _asked(page) == []


def test_a_press_takes_no_focus_from_a_map_the_keyboard_is_on(server, page):  # noqa: F811
    _open_preview(page, server)
    page.focus(PREVIEW)
    page.mouse.click(*_press_at(page, PREVIEW, 900))
    _note_what_the_player_is_asked(page)
    page.keyboard.press("PageUp")
    assert _asked(page) == [pytest.approx(960, abs=5)]


def test_the_playhead_goes_with_the_player(server, page):  # noqa: F811
    _open_preview(page, server)
    page.evaluate("_vimeoPlayer._setTime(900)")
    page.wait_for_function(
        "() => document.querySelector('#preview-speech-map').getAttribute('aria-valuenow') === '900'"
    )
    drawn = page.locator(PREVIEW).bounding_box()
    head = page.locator(f"{PREVIEW} .speech-map__head").bounding_box()
    assert head["x"] + head["width"] / 2 - drawn["x"] == pytest.approx(drawn["width"] / 4, abs=1)
    for second, inside in ((0, "left"), (HOUR, "right")):
        page.evaluate("(s) => _vimeoPlayer._setTime(s)", second)
        page.wait_for_function(
            "(s) => document.querySelector('#preview-speech-map').getAttribute('aria-valuenow') === String(s)",
            arg=second,
        )
        head = page.locator(f"{PREVIEW} .speech-map__head").bounding_box()
        assert drawn["x"] - 0.5 <= head["x"], inside
        assert head["x"] + head["width"] <= drawn["x"] + drawn["width"] + 0.5, inside


def test_it_is_not_in_fullscreen(server, page):  # noqa: F811
    _open_preview(page, server)
    page.evaluate("document.getElementById('view-preview').classList.add('fs-mode')")
    assert page.locator(PREVIEW).is_hidden()
    page.evaluate("document.getElementById('view-preview').classList.remove('fs-mode')")
    assert page.locator(PREVIEW).is_visible()


def test_a_shared_video_has_none(server, page):  # noqa: F811
    asked = _serve_the_recording(page)
    page.add_init_script(EXPERIMENTS)
    page.goto(f"{server}/index.html#/s/{share_pages.share_token(TALK, VIDEO)}")
    page.wait_for_function(
        "() => previewState.subtitles && previewState.subtitles.length && previewState.lastSec === 0"
    )
    assert page.evaluate("(sel) => document.querySelector(sel).hidden", PREVIEW), (
        "not only out of the fullscreen's sight"
    )
    assert asked == []


def test_a_video_brought_from_youtube_has_none(server, page):  # noqa: F811
    page.add_init_script(EXPERIMENTS)
    _handover(server, page)
    assert page.evaluate("previewState.subtitles.length") > 0
    assert page.locator(PREVIEW).is_hidden()


def _serve_a_repo_of(page, files):  # noqa: F811
    page.route(
        "**/api.github.com/**",
        lambda route: route.fulfill(
            status=200, content_type="application/json", body=json.dumps({"sha": "t", "tree": files})
        ),
    )


def _serve_a_repo_without(page, name):  # noqa: F811
    _serve_a_repo_of(page, [entry for entry in MOCK_TREE["tree"] if not entry["path"].endswith(name)])


def _serve_english_too(page):  # noqa: F811
    """Subtitles in English as well: one, from the half hour on for ten minutes."""
    _serve_a_repo_of(page, [*MOCK_TREE["tree"], {"path": f"talks/{TALK}/{VIDEO}/final/en.srt", "type": "blob"}])
    _serve(page, "transcript_en.txt", "Language: English\n\nThe only paragraph.\n")
    _serve(page, f"{VIDEO}/final/en.srt", "1\n00:30:00,000 --> 00:40:00,000\nThe only paragraph.\n")


# The page draws no frames for a player that has not answered: whatever the map
# shows then, it was told of.
UNANSWERED = "window.__mockReadyHeld = true;"
ENGLISH = {"subs": "M1800 9H2400V12H1800Z", "ticks": "M1800 12V14"}


def _drawn_as(page, where, paths):  # noqa: F811
    page.wait_for_function(
        """([sel, paths]) => !document.querySelector(sel).hidden && Object.entries(paths).every(([part, d]) =>
          document.querySelector(`${sel} .speech-map__${part}`).getAttribute('d') === d)""",
        arg=[where, paths],
    )


def test_the_speech_waits_for_the_subtitles(server, page):  # noqa: F811
    _serve_the_recording(page)
    held = []
    page.route("**/raw.githubusercontent.com/**/final/uk.srt", lambda route: held.append(route))
    page.add_init_script(EXPERIMENTS + UNANSWERED)
    with page.expect_response("**/source/whisper.json") as heard:
        _goto_preview_video(page, server)
    heard.value.finished()
    page.evaluate("() => new Promise((resolve) => setTimeout(resolve, 100))")
    assert page.locator(PREVIEW).is_visible()
    assert page.evaluate(SPEECH) == "", "speech alone reads as speech without subtitles"

    held[0].fulfill(status=200, body=SRT)
    _drawn(page, PREVIEW)
    assert page.evaluate(SPEECH) != ""


def test_the_subtitles_of_another_language_are_drawn_at_once_with_their_paragraphs(server, page):  # noqa: F811
    _serve_english_too(page)
    page.add_init_script(UNANSWERED)
    _open_preview(page, server)
    page.select_option("#srt-lang-select", "en")
    _drawn_as(page, PREVIEW, ENGLISH)
    page.mouse.move(*_press_at(page, PREVIEW, 2000))
    assert page.locator(f"{PREVIEW} .speech-map__cue").inner_text() == "The only paragraph."


def test_the_map_goes_where_the_subtitles_cannot_be_had_and_is_back_only_with_others(server, page):  # noqa: F811
    _serve_english_too(page)
    _serve_the_recording(page)
    page.route("**/raw.githubusercontent.com/**/final/uk.srt", lambda route: route.fulfill(status=503, body=""))
    page.add_init_script(EXPERIMENTS)
    with page.expect_console_message(lambda message: "SRT error" in message.text):
        _goto_preview_video(page, server)
    assert page.locator(PREVIEW).is_hidden(), "an empty band says that nobody speaks"
    page.click("#prefs-btn")
    page.click(SWITCH)
    page.click(SWITCH)
    assert page.locator(PREVIEW).is_hidden()
    page.keyboard.press("Escape")
    page.select_option("#srt-lang-select", "en")
    _drawn_as(page, PREVIEW, ENGLISH)


def test_the_map_moves_to_the_subtitles_a_newer_list_names(server, page):  # noqa: F811
    github = GitHub(page)
    github.srt = {THEN: SRT, NOW: f"1\n00:30:00,000 --> 00:40:00,000\n{PARAGRAPHS[0]}\n"}
    _serve(page, "transcript_uk.txt*", "Мова промови: англійська\n\n" + "\n\n".join(PARAGRAPHS) + "\n")
    heard = _serve(page, f"{VIDEO}/source/whisper.json*", WHISPER)
    page.add_init_script(EXPERIMENTS)
    _first_visit(page, server)
    github.is_slow = True
    github.change(f"talks/{TALK}/{VIDEO}/final/uk.srt")
    _next_visit(page, f"#/preview/{TALK}/{VIDEO}")
    _drawn_as(page, PREVIEW, {"subs": "M120 9H600V12H120Z", "ticks": "M120 12V14M360 12V14"})
    _wait_for_player(page)

    github.answer()

    _drawn_as(page, PREVIEW, ENGLISH)
    assert len(heard) == 1, "the recording is the same"


def test_subtitles_that_could_not_be_switched_to_leave_the_map_of_those_shown(server, page):  # noqa: F811
    _serve_english_too(page)
    page.route("**/raw.githubusercontent.com/**/final/en.srt", lambda route: route.fulfill(status=503, body=""))
    _open_preview(page, server)
    with page.expect_console_message(lambda message: "SRT error" in message.text):
        page.select_option("#srt-lang-select", "en")
    assert page.locator(PREVIEW).is_visible()
    assert _inked(page, PREVIEW)(240, SUBTITLE_ROW)


def test_a_video_without_subtitles_shows_its_speech(server, page):  # noqa: F811
    _serve_a_repo_without(page, f"{VIDEO}/final/uk.srt")
    _serve_the_recording(page)
    page.route("**/raw.githubusercontent.com/**/final/uk.srt", lambda route: route.fulfill(status=404, body=""))
    page.add_init_script(EXPERIMENTS)
    _goto_preview_video(page, server)
    page.wait_for_function(f"() => {SPEECH}")
    assert page.locator(f"{PREVIEW} .speech-map__subs").get_attribute("d") == ""


def test_a_video_nothing_was_recognised_in_has_none(server, page):  # noqa: F811
    _serve_a_repo_without(page, "whisper.json")
    asked = _serve_the_recording(page)
    page.add_init_script(EXPERIMENTS)
    _goto_preview_video(page, server)
    page.wait_for_function("() => previewState.lastSec === 0")
    assert page.locator(PREVIEW).is_hidden()
    assert asked == []


def test_the_map_of_another_video_is_its_own(server, page):  # noqa: F811
    _open_preview(page, server)
    _serve(page, "Test-Video-2/final/uk.srt", "1\n00:00:00,000 --> 01:00:00,000\nІнше відео.\n")
    _serve(page, "Test-Video-2/source/whisper.json", json.dumps({"segments": []}))
    page.evaluate("document.getElementById('mock-player').id = 'vimeo-player'")
    page.select_option("#preview-video-select", "Test-Video-2")
    page.wait_for_function(
        "() => document.querySelector('#preview-speech-map .speech-map__subs').getAttribute('d') === 'M0 9H3600V12H0Z'"
    )
    assert page.evaluate(SPEECH) == ""


@pytest.mark.mobile
def test_the_review_s_video_has_the_map_too(server, page):  # noqa: F811
    asked = _open_review(page, server)
    assert page.locator(REVIEW).is_hidden() and asked == [], "no video is open yet"
    _open_the_video(page)
    assert len(asked) == 1, "the words of the review and the map are one file"
    inked = _inked(page, REVIEW)
    assert inked(300, SPEECH_ROW) and inked(3000, SPEECH_ROW) and not inked(1500, SPEECH_ROW)
    assert inked(240, SUBTITLE_ROW) and not inked(3000, SUBTITLE_ROW)

    drawn = page.locator(REVIEW).bounding_box()
    video = page.locator(".sync-player-video").bounding_box()
    splitter = page.locator("#sync-player-resize").bounding_box()
    assert abs(video["y"] + video["height"] - drawn["y"]) < 1 and abs(drawn["y"] + drawn["height"] - splitter["y"]) < 1

    page.click("#btn-sync-player")
    assert page.locator(REVIEW).is_hidden()


def test_a_press_on_the_review_s_map_takes_its_player_there(server, page):  # noqa: F811
    _open_review(page, server)
    _open_the_video(page)
    page.evaluate("_vimeoPlayer._setMediaDuration(4800)")
    assert page.locator(REVIEW).get_attribute("aria-valuemax") == "4800", "past the end of the speech"
    _note_what_the_player_is_asked(page)
    page.mouse.click(*_press_at(page, REVIEW, 2400, length=4800))
    assert _asked(page) == [pytest.approx(2400, abs=5)]
    page.evaluate("_vimeoPlayer._setTime(2400)")
    page.focus(REVIEW)
    page.keyboard.press("PageDown")
    assert _asked(page) == [pytest.approx(2340, abs=5)]


def test_the_review_s_playhead_goes_with_its_player_and_waits_where_it_was_sent(server, page):  # noqa: F811
    _open_review(page, server)
    _open_the_video(page)
    page.evaluate("_vimeoPlayer._setTime(900)")
    assert _head_at(page, REVIEW) == pytest.approx(900, abs=5)

    page.evaluate("() => { const now = performance.now(); performance.now = () => now; }")  # the wait has an end
    page.mouse.click(*_press_at(page, REVIEW, 2700))
    page.evaluate("_vimeoPlayer._setTime(900.25)")
    assert _head_at(page, REVIEW) == pytest.approx(2700, abs=5), "the player still tells the old time"
    page.evaluate("_vimeoPlayer._setTime(2701)")
    page.evaluate("_vimeoPlayer._setTime(2760)")
    assert _head_at(page, REVIEW) == pytest.approx(2760, abs=5)


def test_the_review_of_the_subtitles_has_the_map_of_their_video(server, page):  # noqa: F811
    _open_review(page, server)
    page.evaluate("(slug) => { SPA.switchReviewMode('srt', slug); SyncPlayer.show(); }", VIDEO)
    _drawn(page, REVIEW)
    page.evaluate("SPA.switchReviewMode('findings')")
    assert page.locator(REVIEW).is_hidden()
    page.evaluate("(slug) => SPA.seekSourceFinding(slug, 60000)", VIDEO)
    page.wait_for_function("() => SyncPlayer.isOpen()")
    assert page.locator(REVIEW).is_hidden(), "the subtitles of that video are not on this page"


def test_the_review_s_map_reads_a_corrected_line_as_corrected(server, page):  # noqa: F811
    _open_review(page, server)
    page.evaluate("(slug) => { SPA.switchReviewMode('srt', slug); SyncPlayer.show(); }", VIDEO)
    _drawn(page, REVIEW)
    page.locator(".cell.uk .cell-text").nth(1).fill("Виправлений рядок.")
    cue = page.locator(f"{REVIEW} .speech-map__cue")
    page.mouse.move(*_press_at(page, REVIEW, 240))
    assert cue.inner_text() == PARAGRAPHS[0]
    page.mouse.move(*_press_at(page, REVIEW, 480))
    assert cue.inner_text() == "Виправлений рядок."


def test_one_video_s_subtitles_are_never_on_another_s_map(server, page):  # noqa: F811
    _open_review(page, server)
    page.evaluate("(slug) => { SPA.switchReviewMode('srt', slug); SyncPlayer.show(); }", VIDEO)
    _drawn(page, REVIEW)

    held = []
    page.route("**/raw.githubusercontent.com/**/Test-Video-2/final/uk.srt", lambda route: held.append(route))
    _serve(page, "Test-Video-2/source/whisper.json", WHISPER)
    subtitles = "() => document.querySelector('#review-speech-map .speech-map__subs').getAttribute('d')"
    with page.expect_response("**/Test-Video-2/source/whisper.json") as heard:
        page.evaluate("SPA.switchReviewMode('srt', 'Test-Video-2'); SyncPlayer.show()")
    heard.value.finished()
    page.evaluate("() => new Promise((resolve) => setTimeout(resolve, 100))")
    assert page.evaluate(subtitles) == ""

    held[0].fulfill(status=200, body="1\n00:00:00,000 --> 01:00:00,000\nІнше відео.\n")
    page.wait_for_function(f"() => ({subtitles})() === 'M0 9H3600V12H0Z'")


def test_the_review_s_map_goes_where_the_subtitles_cannot_be_had(server, page):  # noqa: F811
    _open_review(page, server)
    page.route("**/raw.githubusercontent.com/**/final/uk.srt", lambda route: route.abort())
    page.evaluate("(slug) => { SPA.switchReviewMode('srt', slug); SyncPlayer.show(); }", VIDEO)
    page.wait_for_selector("#review-status.status-error")
    assert page.evaluate("SyncPlayer.isOpen()")
    assert page.locator(REVIEW).is_hidden()
    page.evaluate("SyncPlayer.hide(); SyncPlayer.show()")
    assert page.locator(REVIEW).is_hidden()


def test_the_switch_works_with_the_review_open(server, page):  # noqa: F811
    _open_review(page, server)
    _open_the_video(page)
    page.click("#prefs-btn")
    page.click(SWITCH)
    assert page.locator(REVIEW).is_hidden()
    page.click(SWITCH)
    _drawn(page, REVIEW)


def test_the_map_speaks_the_page_s_language(server, page):  # noqa: F811
    page.add_init_script("localStorage.setItem('sy_lang', 'uk');")
    _open_review(page, server)
    _open_the_video(page)
    drawn = page.locator(REVIEW)
    assert drawn.get_attribute("aria-label") == "Карта мовлення"
    assert drawn.get_attribute("aria-valuetext") == "00:00 з 1:00:00"
    page.click("#prefs-btn")
    page.click("#prefs-lang button:has-text('EN')")
    assert drawn.get_attribute("aria-label") == "Speech map"
    assert drawn.get_attribute("aria-valuetext") == "00:00 of 1:00:00", "with the video paused"


def test_the_map_goes_where_the_speech_cannot_be_had(server, page):  # noqa: F811
    _serve_the_recording(page)
    page.route("**/raw.githubusercontent.com/**/source/whisper.json", lambda route: route.fulfill(status=503, body=""))
    page.add_init_script(EXPERIMENTS)
    with page.expect_console_message(lambda message: "no speech map" in message.text):
        _goto_preview_video(page, server)
    assert page.locator(PREVIEW).is_hidden()
    assert page.evaluate("previewState.subtitles.length") == 2


def test_what_was_heard_is_not_kept_for_the_next_time(server, page):  # noqa: F811
    asked = _open_preview(page, server)
    _leave_for_the_list(page)
    page.go_back()
    _drawn(page, PREVIEW)
    assert len(asked) == 2, "a recording is megabytes when parsed"


def test_a_map_that_could_not_be_had_is_asked_for_when_the_video_is_opened_again(server, page):  # noqa: F811
    _serve_the_recording(page)
    page.route("**/raw.githubusercontent.com/**/source/whisper.json", lambda route: route.fulfill(status=503, body=""))
    page.add_init_script(EXPERIMENTS)
    with page.expect_console_message(lambda message: "no speech map" in message.text):
        _goto_preview_video(page, server)
    _leave_for_the_list(page)
    _serve(page, f"{VIDEO}/source/whisper.json", WHISPER)
    page.go_back()
    _drawn(page, PREVIEW)
