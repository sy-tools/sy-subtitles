"""The words being said, marked in both columns of the transcript review.

With a video open over the transcripts, the subtitle block on screen is marked
where it stands in the text (site/js/app.js markSpoken, over
site/js/paragraph_timing.js), and Follow keeps it in sight. Only a browser can
tell what is painted: no element carries the mark.
"""

from __future__ import annotations

import pytest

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


def _open_review(page, server, uk=UK, en=EN, uk_blocks=UK_BLOCKS, en_blocks=EN_BLOCKS):  # noqa: F811
    _serve(page, "transcript_uk.txt", "Мова промови: англійська\n\n" + "\n\n".join(uk) + "\n")
    _serve(page, "transcript_en.txt", "Language: English\n\n" + "\n\n".join(en) + "\n")
    _serve(page, "final/uk.srt", _srt(uk_blocks))
    asked = _serve(page, "source/en.srt", _srt(en_blocks))
    goto_spa(page, server, f"#/review/{TALK}")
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


@pytest.mark.mobile
def test_in_a_paragraph_taller_than_the_screen_the_words_being_said_stay_in_sight(server, page):  # noqa: F811
    sentences = [
        f"Це речення номер {n} дуже довгого абзацу, який не вміщається на екрані телефона." for n in range(1, 41)
    ]
    blocks = [(n, n + 1, text) for n, text in enumerate(sentences, 1)]
    _open_review(page, server, uk=[" ".join(sentences)], uk_blocks=blocks)
    page.set_viewport_size({"width": 390, "height": 700})
    _open_video(page)

    for second in (3, 20, 21, 38):
        # A playing video says its time several times a second, and the first of
        # those can come while the scroll to the last words is still running.
        page.wait_for_function(
            """([seconds, words]) => {
              window._vimeoPlayer._setTime(seconds);
              const [range] = CSS.highlights.get('sy-spoken');
              if (!range || String(range) !== words) return false;
              const box = range.getBoundingClientRect();
              const bar = document.getElementById('sync-player-bar').getBoundingClientRect();
              return box.top >= bar.bottom && box.bottom <= innerHeight;
            }""",
            arg=[second + 0.5, sentences[second - 1]],
            polling=100,
            timeout=10000,
        )
