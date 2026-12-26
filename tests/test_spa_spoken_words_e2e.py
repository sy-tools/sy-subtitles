"""The words being said, marked in both columns of the transcript review.

With a video open over the transcripts, the subtitle block on screen is marked
where it stands in the text (site/js/app.js markSpoken, over
site/js/paragraph_timing.js), and Follow keeps it in sight. Only a browser can
tell what is painted: no element carries the mark. Nor can anything else tell
which word a point on the page is on, and a click on an English word plays from
it.
"""

from __future__ import annotations

import io
import json
import time

import pytest
from PIL import Image

from tests.test_preview_spa import (  # noqa: F401  — re-exported fixtures
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
VIDEO = "Test-Video"
UK = ["Перше речення, «тут». Друге речення саме тут, у нас.", "Третє речення – останнє."]
EN = ["The first sentence, “here”. The second one is right here, with us.", "The third is the last."]
UK_BLOCKS = [(1, 5, "Перше речення, «тут»."), (6, 10, "Друге речення саме тут, у нас."), (20, 24, UK[1])]
EN_BLOCKS = [(1, 5, "The first sentence, “here”."), (6, 10, "The second one is right here, with us."), (20, 24, EN[1])]


def _srt(blocks):
    return "\n".join(
        f"{i}\n00:00:{start:02d},000 --> 00:00:{end:02d},000\n{text}\n"
        for i, (start, end, text) in enumerate(blocks, 1)
    )


def _serve(page, path, body):  # noqa: F811
    asked = []

    def answer(route):
        asked.append(route.request.url)
        route.fulfill(status=200, content_type="text/plain; charset=utf-8", body=body)

    page.route(f"**/raw.githubusercontent.com/**/{path}", answer)
    return asked


def _open_review(page, server, uk=UK, en=EN, uk_blocks=UK_BLOCKS, en_blocks=EN_BLOCKS, query=""):  # noqa: F811
    _serve(page, "transcript_uk.txt", "Мова промови: англійська\n\n" + "\n\n".join(uk) + "\n")
    _serve(page, "transcript_en.txt", "Language: English\n\n" + "\n\n".join(en) + "\n")
    _serve(page, "final/uk.srt", _srt(uk_blocks))
    asked = _serve(page, "source/en.srt", _srt(en_blocks))
    goto_spa(page, server, f"#/review/{TALK}{query}")
    page.wait_for_selector(".cell.uk .cell-text", timeout=10000)
    return asked


def _open_video(page):  # noqa: F811
    page.evaluate("(slug) => SPA.openTranscriptVideo(slug)", VIDEO)
    page.wait_for_selector("#mock-player", state="visible", timeout=10000)


def _hear(page, seconds):  # noqa: F811
    page.evaluate("(s) => window._vimeoPlayer._setTime(s)", seconds)
    page.wait_for_function("(ms) => SyncPlayer.currentTimeMs() === ms", arg=round(seconds * 1000), timeout=10000)


MARKED = """() => {
  const out = { uk: [], en: [] };
  for (const range of CSS.highlights.get('sy-spoken') || []) {
    const cell = range.startContainer.parentElement.closest('.cell');
    if (cell && !range.collapsed) out[cell.classList.contains('uk') ? 'uk' : 'en'].push(String(range));
  }
  return out;
}"""


def _marked(page):  # noqa: F811
    return page.evaluate(MARKED)


def test_the_words_being_said_are_marked_in_both_columns(server, page):  # noqa: F811
    _open_review(page, server)
    _open_video(page)
    page.wait_for_function("() => reviewState.spoken && reviewState.spoken.en", timeout=10000)

    _hear(page, 2)
    assert _marked(page) == {"uk": ["Перше речення, «тут»."], "en": ["The first sentence, “here”."]}
    _hear(page, 7)
    assert _marked(page) == {"uk": ["Друге речення саме тут, у нас."], "en": ["The second one is right here, with us."]}
    _hear(page, 21)
    assert _marked(page) == {"uk": [UK[1]], "en": [EN[1]]}


def test_the_mark_goes_when_nothing_is_being_said(server, page):  # noqa: F811
    _open_review(page, server)
    _open_video(page)
    page.wait_for_function("() => reviewState.spoken && reviewState.spoken.en", timeout=10000)
    nothing = {"uk": [], "en": []}

    _hear(page, 0.5)
    assert _marked(page) == nothing, "before the first subtitle"
    _hear(page, 11)
    assert _marked(page)["uk"] == ["Друге речення саме тут, у нас."], "the last words trail their subtitle"
    _hear(page, 14)
    assert _marked(page) == nothing, "in the silence before the next"

    _hear(page, 21)
    page.click("#btn-sync-player")
    assert _marked(page) == nothing, "with the video closed"


def test_an_edit_moves_the_marks_after_it_and_keeps_its_own(server, page):  # noqa: F811
    _open_review(page, server)
    _open_video(page)
    _hear(page, 2)
    page.evaluate("""() => {
      const el = document.querySelector('.cell.uk .cell-text');
      el.textContent = 'Отже, ось перше речення, «тут». Друге речення таки саме тут, у нас.';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }""")

    _hear(page, 2.25)
    assert _marked(page)["uk"] == ["перше речення, «тут»."]
    _hear(page, 7)
    assert _marked(page)["uk"] == ["Друге речення таки саме тут, у нас."]


def test_the_mark_comes_back_after_the_grid_is_redrawn(server, page):  # noqa: F811
    _open_review(page, server)
    _open_video(page)
    _hear(page, 2)
    page.evaluate("renderReview()")
    _hear(page, 2.25)
    assert _marked(page)["uk"] == ["Перше речення, «тут»."]


def test_the_text_and_the_caret_are_left_alone(server, page):  # noqa: F811
    """What is saved is the cell's own text, so a mark made of elements would
    end up in it, and would throw the caret out of the word being typed."""
    _open_review(page, server)
    _open_video(page)
    before = page.evaluate("document.getElementById('review-grid').querySelector('.cell-text').innerHTML")
    page.evaluate("""() => {
      const text = document.querySelector('.cell.uk .cell-text').firstChild;
      getSelection().collapse(text, 9);
    }""")
    _hear(page, 2)

    assert page.evaluate("document.getElementById('review-grid').querySelector('.cell-text').innerHTML") == before
    assert page.evaluate("[getSelection().anchorOffset, getSelection().isCollapsed]") == [9, True]


def test_the_left_subtitles_of_a_video_left_behind_are_not_used(server, page):  # noqa: F811
    held = []
    _open_review(page, server)
    page.route("**/raw.githubusercontent.com/**/Test-Video/source/en.srt", lambda route: held.append(route))
    _serve(page, "Test-Video-2/source/en.srt", _srt([(1, 5, EN[1])]))
    with page.expect_request("**/Test-Video/source/en.srt"):
        _open_video(page)
    page.evaluate("SPA.openTranscriptVideo('Test-Video-2')")
    page.wait_for_function("() => reviewState.videoSlug === 'Test-Video-2' && reviewState.spoken.en", timeout=10000)
    held[0].fulfill(status=200, content_type="text/plain; charset=utf-8", body=_srt(EN_BLOCKS))
    page.evaluate("fetch('index.html').then((r) => r.text())")

    _hear(page, 2)
    assert _marked(page)["en"] == [EN[1]]


def test_a_video_with_no_subtitles_in_the_left_language_asks_for_none(server, page):  # noqa: F811
    asked = _open_review(page, server)
    page.evaluate("(slug) => { reviewState.talk._srcSrtLangs[slug] = []; }", VIDEO)
    _open_video(page)

    _hear(page, 2)
    assert _marked(page) == {"uk": ["Перше речення, «тут»."], "en": []}
    assert asked == []


def test_the_left_column_is_marked_by_the_subtitles_of_its_own_language(server, page):  # noqa: F811
    hindi = ["पहला वाक्य यहाँ है। दूसरा वाक्य भी यहाँ है।", "तीसरा वाक्य अंतिम है।"]
    _serve(page, "transcript_hi.txt", "Language: Hindi\n\n" + "\n\n".join(hindi) + "\n")
    _serve(page, "source/hi.srt", _srt([(1, 5, "पहला वाक्य यहाँ है।"), (6, 10, "दूसरा वाक्य भी यहाँ है।")]))
    _open_review(page, server, query="?left=hi")
    page.evaluate("(slug) => { reviewState.talk._srcSrtLangs[slug] = ['en', 'hi']; }", VIDEO)
    _open_video(page)
    page.wait_for_function("() => reviewState.spoken && reviewState.spoken.en", timeout=10000)

    _hear(page, 7)
    assert _marked(page)["en"] == ["दूसरा वाक्य भी यहाँ है।"]


def test_the_corrected_english_subtitles_are_used_where_there_are_some(server, page):  # noqa: F811
    asked = _open_review(page, server)
    _serve(page, "final/en.srt", _srt([(1, 5, "The second one is right here, with us.")]))
    page.evaluate("(slug) => { reviewState.talk._srtLangs[slug] = ['en', 'uk']; }", VIDEO)
    _open_video(page)
    page.wait_for_function("() => reviewState.spoken && reviewState.spoken.en", timeout=10000)

    _hear(page, 2)
    assert _marked(page)["en"] == ["The second one is right here, with us."]
    assert asked == []


@pytest.mark.parametrize("theme", ["light", "dark"])
def test_the_mark_is_drawn_in_its_colours(server, page, theme):  # noqa: F811
    _open_review(page, server)
    painted, tokens = page.evaluate(
        """(theme) => {
          document.documentElement.dataset.theme = theme;
          const probe = document.body.appendChild(document.createElement('i'));
          probe.style.cssText = 'background-color: var(--spoken-bg); color: var(--fg2)';
          const colours = (style) => [style.backgroundColor, style.color];
          const cell = document.querySelector('.cell.en .cell-source');
          return [colours(getComputedStyle(cell, '::highlight(sy-spoken)')), colours(getComputedStyle(probe))];
        }""",
        theme,
    )
    assert painted == tokens


def test_a_typo_hint_lies_over_the_mark(server, page):  # noqa: F811
    """The letter it fills must keep its own colour inside a sentence being said."""
    said = "Tут перше речення."
    assert said[0].isascii(), "a Latin T"
    _open_review(page, server, uk=[f"{said} {UK_BLOCKS[1][2]}", UK[1]], uk_blocks=[(1, 5, said), *UK_BLOCKS[1:]])
    _open_video(page)
    _hear(page, 2)
    page.wait_for_function("() => [...(CSS.highlights.get('sy-typo-letter') || [])].map(String).join() === 'T'")
    assert _marked(page)["uk"] == [said]
    colour = page.evaluate("""() => {
      const probe = document.body.appendChild(document.createElement('i'));
      probe.style.backgroundColor = 'var(--danger-bg)';
      return getComputedStyle(probe).backgroundColor.match(/\\d+/g).map(Number);
    }""")
    # WebKit paints a highlight some frames after it is set.
    deadline = time.monotonic() + 10
    drawn = None
    while drawn is None or max(abs(a - b) for a, b in zip(drawn, colour, strict=True)) > 3:
        assert time.monotonic() < deadline, (drawn, colour)
        box = page.evaluate("""() => {
          const [letter] = CSS.highlights.get('sy-typo-letter');
          const { x, y, width, height } = letter.getBoundingClientRect();
          return { x, y, width, height };
        }""")
        shot = Image.open(io.BytesIO(page.screenshot(clip=box))).convert("RGB")
        _, drawn = max(shot.getcolors(shot.width * shot.height))


def test_the_subtitles_view_marks_nothing_inside_its_cells(server, page):  # noqa: F811
    """There every cell is one subtitle already, and the current one has its edge."""
    _open_review(page, server)
    _open_video(page)
    _hear(page, 2)
    page.evaluate("(slug) => SPA.switchReviewMode('srt', slug)", VIDEO)
    page.wait_for_function("() => reviewState.mode === 'srt' && document.querySelector('.cell.uk[data-ms-start]')")
    page.evaluate("SyncPlayer.show()")
    page.wait_for_selector("#mock-player", state="visible", timeout=10000)
    _hear(page, 7)

    assert page.evaluate("document.querySelector('.cell.uk.current') !== null")
    assert _marked(page) == {"uk": [], "en": []}


SENTENCES = [f"Це речення номер {n} дуже довгого абзацу, який не вміщається на екрані телефона." for n in range(1, 41)]
IN_SIGHT = """(words) => {
  for (const field of document.querySelectorAll('.cell.uk .cell-text')) {
    const at = field.textContent.indexOf(words);
    if (at === -1) continue;
    const range = document.createRange();
    range.setStart(field.firstChild, at);
    range.setEnd(field.firstChild, at + words.length);
    const box = range.getBoundingClientRect();
    const bar = document.getElementById('sync-player-bar').getBoundingClientRect();
    return box.top >= bar.bottom && box.bottom <= innerHeight;
  }
  return null;
}"""


def _scroll_at_once(page):  # noqa: F811
    """Follow's own scrolls land before the call returns: where they go is then
    the page's place, with no animation to wait for."""
    page.evaluate("""() => {
      const real = window.scrollTo.bind(window);
      window.scrollTo = (to) => real({ top: to.top, behavior: 'instant' });
    }""")


def _where_the_page_stops(page):  # noqa: F811
    return page.evaluate("""() => new Promise((done) => {
      let last = scrollY, still = 0;
      (function look() {
        still = scrollY === last ? still + 1 : 0;
        last = scrollY;
        if (still < 20) requestAnimationFrame(look); else done(last);
      })();
    })""")


@pytest.mark.mobile
@pytest.mark.parametrize("paints", [True, False], ids=["marked", "in a browser that cannot mark"])
def test_in_a_paragraph_taller_than_the_screen_the_words_being_said_stay_in_sight(server, page, paints):  # noqa: F811
    if not paints:
        page.add_init_script("delete window.Highlight")
    blocks = [(n, n + 1, text) for n, text in enumerate(SENTENCES, 1)]
    _open_review(page, server, uk=[" ".join(SENTENCES)], uk_blocks=blocks)
    page.set_viewport_size({"width": 390, "height": 700})
    _open_video(page)

    for second in (3, 20, 21, 38):
        # A playing video says its time several times a second, and the first of
        # those can come while the scroll to the last words is still running.
        page.wait_for_function(
            f"""([seconds, words]) => {{
              window._vimeoPlayer._setTime(seconds);
              return ({IN_SIGHT})(words);
            }}""",
            arg=[second + 0.5, SENTENCES[second - 1]],
            polling=100,
            timeout=10000,
        )


@pytest.mark.mobile
def test_play_in_a_silence_stays_where_the_voice_fell_silent(server, page):  # noqa: F811
    blocks = [(n if n <= 5 else n + 15, n + 1 if n <= 5 else n + 16, text) for n, text in enumerate(SENTENCES, 1)]
    _open_review(page, server, uk=[" ".join(SENTENCES)], uk_blocks=blocks)
    page.set_viewport_size({"width": 390, "height": 700})
    _open_video(page)
    _scroll_at_once(page)
    page.evaluate("window._vimeoPlayer.play()")
    _hear(page, 5.5)
    assert page.evaluate(IN_SIGHT, SENTENCES[4])

    _hear(page, 12)
    assert _marked(page)["uk"] == [], "nobody is speaking"
    page.evaluate("window._vimeoPlayer.pause()")
    page.evaluate("window._vimeoPlayer.play()")
    assert page.evaluate("SyncPlayer._isFollowPaused()") is False
    assert page.evaluate(IN_SIGHT, SENTENCES[4])


@pytest.mark.mobile
def test_a_subtitle_over_two_paragraphs_is_followed_into_the_second(server, page):  # noqa: F811
    first, second = " ".join(SENTENCES[:20]), " ".join(SENTENCES[20:])
    blocks = [(1, 2, SENTENCES[18]), (3, 5, f"{SENTENCES[19]} {SENTENCES[20]}"), (6, 7, SENTENCES[21])]
    _open_review(page, server, uk=[first, second], en=[EN[0], " ".join([EN[1]] * 60)], uk_blocks=blocks)
    page.set_viewport_size({"width": 390, "height": 700})
    _open_video(page)
    _scroll_at_once(page)

    _hear(page, 3)
    assert _marked(page)["uk"] == [SENTENCES[19], SENTENCES[20]]
    assert page.evaluate(IN_SIGHT, SENTENCES[20])


@pytest.mark.mobile
def test_a_reworded_first_subtitle_does_not_send_the_page_to_the_paragraph_above(server, page):  # noqa: F811
    blocks = [(n, n + 1, text) for n, text in enumerate(SENTENCES, 1)]
    paragraphs = [" ".join(SENTENCES[:20]), " ".join(SENTENCES[20:])]
    # A phone shows the original of a paragraph between it and the one above.
    _open_review(page, server, uk=paragraphs, en=[EN[0], " ".join([EN[1]] * 60)], uk_blocks=blocks)
    page.set_viewport_size({"width": 390, "height": 700})
    _open_video(page)
    _scroll_at_once(page)
    reworded = "Зовсім інші слова, яких немає в субтитрах."
    page.evaluate(
        """([was, now]) => {
          const el = document.querySelectorAll('.cell.uk .cell-text')[1];
          el.textContent = el.textContent.replace(was, now);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }""",
        [SENTENCES[20], reworded],
    )

    for seconds in (21, 21.25, 21.75):
        _hear(page, seconds)
        assert page.evaluate(IN_SIGHT, reworded), seconds
    _hear(page, 23.5)
    assert page.evaluate(IN_SIGHT, SENTENCES[22]), "and the next ones are followed"


def _open_thirty_long_paragraphs(page, server):  # noqa: F811
    paragraphs = [" ".join(f"Абзац {p}, його речення {n}." for n in range(1, 61)) for p in range(1, 31)]
    _open_review(page, server, uk=paragraphs, uk_blocks=[(p, p + 1, text) for p, text in enumerate(paragraphs, 1)])
    _open_video(page)


@pytest.mark.parametrize("tells", [True, False], ids=["scrollend told", "an older Safari"])
def test_a_long_scroll_of_the_viewers_is_not_pulled_back_by_the_next_paragraph(server, page, tells):  # noqa: F811
    if not tells:
        page.add_init_script("addEventListener('scrollend', (e) => e.stopImmediatePropagation(), true)")
    _open_thirty_long_paragraphs(page, server)
    page.mouse.move(600, 600)
    _hear(page, 20)
    page.evaluate("""() => {
      const real = window.scrollTo.bind(window);
      window.sentTo = [];
      window.scrollTo = (to) => { sentTo.push(to.top); real(to); };
    }""")
    # On through the second the guard lasts, and past it.
    for step in range(45):
        page.mouse.wheel(0, -30)
        page.wait_for_timeout(40)
        if step in (15, 40):
            _hear(page, 21 + step / 40)
    assert page.evaluate("sentTo") == []


def test_the_viewers_scroll_during_one_of_its_own_is_not_undone(server, page):  # noqa: F811
    _open_thirty_long_paragraphs(page, server)
    _hear(page, 30)
    page.mouse.move(600, 600)
    page.mouse.wheel(0, -300)

    left_at = _where_the_page_stops(page)
    _hear(page, 30.25)
    assert _where_the_page_stops(page) == left_at


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_a_scroll_begun_while_the_video_buffers_is_not_undone_by_the_play(server, page):  # noqa: F811
    """YouTube tells of a play once it has something to play, not at the press."""
    _open_thirty_long_paragraphs(page, server)
    _hear(page, 30)
    home = _where_the_page_stops(page)
    page.evaluate("_vimeoPlayer._stateTo(3)")
    page.mouse.move(600, 600)
    page.mouse.wheel(0, -600)
    page.wait_for_function("(home) => scrollY < home", arg=home)
    page.evaluate("_vimeoPlayer._stateTo(1)")

    _where_the_page_stops(page)
    _hear(page, 30.25)
    assert _where_the_page_stops(page) < home - 300


# Whisper's words, half a second each from the start of their subtitle: the
# second sentence's "right" is heard at 8.0.
HEARD = [
    {"word": f" {word}", "start": start + n * 0.5, "end": start + n * 0.5 + 0.4}
    for start, _, text in EN_BLOCKS
    for n, word in enumerate(text.split())
]


def _open_with_words(page, server, heard=HEARD, **talk):  # noqa: F811
    _open_review(page, server, **talk)
    _serve(page, "source/whisper.json", json.dumps({"segments": [{"words": heard}]}))
    _open_video(page)
    page.wait_for_function("() => reviewState.spoken.en && reviewState.spoken.heard.length", timeout=10000)
    _note_what_the_player_is_asked(page)


def _note_what_the_player_is_asked(page):  # noqa: F811
    page.evaluate("""() => {
      const player = window._vimeoPlayer, seek = player.setCurrentTime, play = player.play;
      window.asked = [];
      player.setCurrentTime = function (s) { window.asked.push(s); return seek.call(this, s); };
      player.play = function () { window.asked.push('play'); return play.call(this); };
    }""")


def _word(page, word, nth=0):  # noqa: F811
    """Where the word is drawn in the English column."""
    return page.evaluate(
        """([word, nth]) => {
          const range = document.createRange();
          for (const el of document.querySelectorAll('.cell.en .cell-source')) {
            const text = el.firstChild;
            for (let at = text.data.indexOf(word); at !== -1; at = text.data.indexOf(word, at + 1)) {
              if (nth--) continue;
              range.setStart(text, at);
              range.setEnd(text, at + word.length);
              const box = range.getBoundingClientRect();
              return { x: box.x, y: box.y, width: box.width, height: box.height };
            }
          }
        }""",
        [word, nth],
    )


def _click_word(page, word, nth=0, **kwargs):  # noqa: F811
    box = _word(page, word, nth)
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, **kwargs)


def _asked(page):  # noqa: F811
    return page.evaluate("window.asked.splice(0)")


@pytest.mark.parametrize("newer", [True, False], ids=["", "before caretPositionFromPoint"])
def test_a_click_on_an_english_word_plays_from_it(server, page, newer):  # noqa: F811
    if not newer:
        page.add_init_script("delete Document.prototype.caretPositionFromPoint")
    _open_with_words(page, server)
    if not page.evaluate("Boolean(document.caretPositionFromPoint || document.caretRangeFromPoint)"):
        pytest.skip("this engine has never had caretRangeFromPoint")
    _click_word(page, "right")
    assert _asked(page) == [7.85, "play"], "a moment before whisper heard it"
    _click_word(page, "third")
    assert _asked(page) == [20.35, "play"]


def test_every_part_of_a_word_is_that_word_down_to_the_gap_between_lines(server, page):  # noqa: F811
    _open_with_words(page, server)
    page.set_viewport_size({"width": 500, "height": 900})
    box = _word(page, "right")
    line = page.evaluate("parseFloat(getComputedStyle(document.querySelector('.cell-source')).lineHeight)")
    middle = box["y"] + box["height"] / 2
    for x in (box["x"] + 1, box["x"] + box["width"] - 1):
        for y in (middle - line / 2 + 1, middle, middle + line / 2 - 1):
            page.mouse.click(x, y)
            assert _asked(page) == [7.85, "play"], (x, y, box)


def test_the_room_around_the_lines_moves_none_of_them(server, page):  # noqa: F811
    _open_review(page, server, en=[" ".join(EN * 12)] * 3)

    def drawn():
        return [Image.open(io.BytesIO(cell.screenshot())).tobytes() for cell in page.locator(".cell.en").all()]

    with_it = drawn()
    page.evaluate("document.querySelectorAll('.cell-source').forEach((el) => { el.style.paddingBlock = 0; })")
    assert [a == b for a, b in zip(with_it, drawn(), strict=True)] == [True] * 3


def test_a_click_beside_the_words_goes_to_the_paragraph_and_plays_nothing(server, page):  # noqa: F811
    _open_with_words(page, server)
    cell = page.locator(".cell.en").nth(1).bounding_box()
    page.mouse.click(cell["x"] + cell["width"] - 5, cell["y"] + cell["height"] - 5)
    assert _asked(page) == [20]
    page.locator(".cell.en .cell-label").nth(1).click()
    assert _asked(page) == [20]


def test_selecting_the_text_with_the_mouse_moves_nothing(server, page):  # noqa: F811
    _open_with_words(page, server)
    start, end = _word(page, "second"), _word(page, "right")
    page.mouse.move(start["x"] + 1, start["y"] + start["height"] / 2)
    page.mouse.down()
    page.mouse.move(end["x"] + end["width"], end["y"] + end["height"] / 2, steps=5)
    page.mouse.up()
    assert "second one is" in page.evaluate("String(getSelection())")
    assert _asked(page) == []

    _click_word(page, "third")
    assert _asked(page) == [20.35, "play"], "the click that drops the selection is a click"
    _click_word(page, "last", click_count=2)
    assert _asked(page) == [21.85, "play"], "once: the second click of a double one selects the word"
    _click_word(page, "last")
    assert _asked(page) == [21.85, "play"], "a click on a word selected before is a click"


def test_without_what_whisper_heard_a_word_plays_from_its_subtitle(server, page):  # noqa: F811
    _open_review(page, server)
    page.evaluate("(slug) => { reviewState.talk._whisperSlugs = []; }", VIDEO)
    asked = _serve(page, "source/whisper.json", "{}")
    _open_video(page)
    page.wait_for_function("() => reviewState.spoken.en", timeout=10000)
    _note_what_the_player_is_asked(page)
    _click_word(page, "right")
    assert _asked(page) == [6, "play"]
    assert asked == []


def test_what_was_heard_in_a_video_left_behind_is_not_used(server, page):  # noqa: F811
    _open_with_words(page, server)
    page.evaluate("(slug) => { reviewState.talk._whisperSlugs = [slug]; }", VIDEO)
    page.evaluate("SPA.openTranscriptVideo('Test-Video-2')")
    page.wait_for_function("() => reviewState.videoSlug === 'Test-Video-2' && reviewState.spoken.en", timeout=10000)
    _note_what_the_player_is_asked(page)
    _click_word(page, "right")
    assert _asked(page) == [6, "play"]


def _open_forty_paragraphs(page, server, into=0):  # noqa: F811
    """One a second from the tenth on, its first word heard `into` it."""
    uk = [f"Абзац {n}. " + "Тут іде довгий український текст, рядок за рядком." for n in range(1, 41)]
    en = [f"Paragraph {n}. " + "Here goes a long English text, line after line. " * 3 for n in range(1, 41)]
    at = [(n, n + 1) for n in range(10, 50)]
    _open_with_words(
        page,
        server,
        uk=uk,
        en=en,
        uk_blocks=[(*span, text) for span, text in zip(at, uk, strict=True)],
        en_blocks=[(*span, text) for span, text in zip(at, en, strict=True)],
        heard=[{"word": " Paragraph", "start": start + into, "end": start + 0.5} for start, _ in at],
    )
    return uk


# Where the paragraph clicked in is on the screen, as a page to scroll by.
AT_THE_TOP = "(word, bar) => word.top - 40 - bar"
ON_THE_LAST_LINE = "(word) => word.bottom + 2 - innerHeight"


@pytest.mark.mobile
@pytest.mark.parametrize(
    ("into", "where", "in_sight_until"),
    [(0, AT_THE_TOP, 40.5), (0.2, AT_THE_TOP, 40.5), (0.2, ON_THE_LAST_LINE, 39.5)],
    ids=["first-word", "later-word", "on-the-last-line-in-sight"],
)
def test_the_page_stays_under_the_word_and_follows_once_the_voice_is_out_of_sight(
    server,  # noqa: F811
    page,  # noqa: F811
    into,
    where,
    in_sight_until,
):
    uk = _open_forty_paragraphs(page, server, into)
    page.set_viewport_size({"width": 390, "height": 700})
    _hear(page, 10.5)
    _where_the_page_stops(page)
    # The reader has gone on by themselves, far from where the voice is.
    page.evaluate(f"""() => {{
      const word = document.createRange();
      word.setEnd(document.querySelectorAll('.cell.en .cell-source')[29].firstChild, 5);
      word.setStart(word.endContainer, 0);
      const bar = document.getElementById('sync-player-bar').getBoundingClientRect().bottom;
      scrollBy(0, ({where})(word.getBoundingClientRect(), bar));
    }}""")
    before = _where_the_page_stops(page)

    _click_word(page, "Paragraph 30")
    lead_in = round(38.85 + into, 2)
    assert _asked(page) == [lead_in, "play"]
    # The old time still, then the new one.
    for second in (10.75, lead_in, 39.5, in_sight_until):
        _hear(page, second)
    assert _where_the_page_stops(page) == before
    said = int(in_sight_until) - 10
    assert page.evaluate("document.querySelector('.cell.uk.current .cell-text').textContent") == uk[said]

    _hear(page, 49.5)
    page.wait_for_function(
        """() => {
          const row = document.querySelector('.cell.uk.current').getBoundingClientRect();
          const bar = document.getElementById('sync-player-bar').getBoundingClientRect();
          return row.top >= bar.bottom && row.bottom <= innerHeight;
        }""",
        timeout=10000,
    )


@pytest.mark.mobile
def test_the_page_stays_under_a_word_whose_subtitle_ends_in_the_next_paragraph(server, page):  # noqa: F811
    en = ["One. It begins here,", "and ends there."]
    _open_with_words(
        page,
        server,
        # A phone shows it between the two.
        uk=[" ".join(SENTENCES), "Кінець."],
        en=en,
        uk_blocks=[(1, 5, SENTENCES[0]), (6, 10, "Кінець.")],
        en_blocks=[(1, 5, "One."), (6, 10, "It begins here, and ends there.")],
        heard=[{"word": " begins", "start": 7, "end": 7.4}],
    )
    page.set_viewport_size({"width": 390, "height": 700})
    before = _where_the_page_stops(page)
    _click_word(page, "begins")
    assert _asked(page) == [6.85, "play"]
    for seconds in (6.85, 8):
        _hear(page, seconds)
    assert _where_the_page_stops(page) == before


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_a_reader_who_scrolls_on_before_the_voice_comes_keeps_the_page(server, page):  # noqa: F811
    _open_forty_paragraphs(page, server)
    page.evaluate("""() => {
      for (const state of [1, 2]) _vimeoPlayer._stateTo(state);
      _vimeoPlayer.playVideo = () => _vimeoPlayer._stateTo(3);
    }""")
    _click_word(page, "Paragraph 2.")
    page.mouse.wheel(0, 900)
    page.wait_for_function("() => scrollY > 300")
    left_at = _where_the_page_stops(page)

    page.evaluate("_vimeoPlayer._stateTo(1)")
    _hear(page, 11.25)
    _hear(page, 12.25)
    assert _where_the_page_stops(page) == left_at
