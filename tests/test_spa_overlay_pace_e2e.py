"""A preview whose video stands still rests, and wakes for whatever changes it.

The clock is the tests' own: a frame comes only when a test lets time pass, so
what is drawn at once and what is drawn at the next slow look are told apart by
milliseconds that a loaded machine cannot stretch."""

import pytest

from tests.test_preview_spa import mock_player_js, mock_youtube_js, page, server, spa_path  # noqa: F401 — fixtures

pytestmark = pytest.mark.e2e

PREVIEW = "#/preview/2001-01-01_Test-Talk/Test-Video"
AT_ONCE_MS = 50  # three frames
SETTLED_MS = 3000


@pytest.fixture
def still(server, page):  # noqa: F811
    """A preview that nobody has touched for a while, at its first subtitle."""
    # Before the page is there: a frame asked of the real clock would come in its own time.
    page.clock.install()
    page.goto(f"{server}/index.html{PREVIEW}")
    page.wait_for_selector("#mock-player")
    page.wait_for_function("() => previewState.subtitles.length")
    page.clock.pause_at(page.evaluate("Date.now()"))
    page.evaluate("""() => {
        const player = _vimeoPlayer, ask = player.getCurrentTime.bind(player);
        window._looks = 0;
        player.getCurrentTime = () => { _looks++; return ask(); };
        player._setTime(2);
    }""")
    page.clock.run_for(SETTLED_MS)
    assert _subtitle(page) == "Перший субтитр"
    return page


def _subtitle(pg):
    return pg.locator("#subtitle-overlay").text_content()


def _looks(pg, ms):
    """How many times the page asks its player where it stands, in so long."""
    pg.evaluate("window._looks = 0")
    pg.clock.run_for(ms)
    return pg.evaluate("_looks")


@pytest.mark.mobile
def test_a_still_preview_is_looked_at_four_times_a_second(still):
    assert 3 <= _looks(still, 1000) <= 4


def test_a_playing_one_at_every_frame(still):
    still.evaluate("_vimeoPlayer.play()")
    # Its position stands, as while it loads: still no reason to be late.
    still.clock.run_for(SETTLED_MS)
    assert _looks(still, 1000) >= 55

    still.evaluate("_vimeoPlayer.pause()")
    still.clock.run_for(SETTLED_MS)
    assert _looks(still, 1000) <= 4


def test_an_end_is_a_stop_too(still):
    still.evaluate("_vimeoPlayer.play()")
    still.evaluate("_vimeoPlayer._fire('ended', {})")
    still.clock.run_for(SETTLED_MS)
    assert _looks(still, 1000) <= 4


def test_a_seek_is_drawn_at_once(still):
    # All that the real Vimeo player sends of a seek made while it stands still.
    still.evaluate("""() => {
        _vimeoPlayer._currentTime = 7;
        for (const told of ['seeking', 'seeked']) _vimeoPlayer._fire(told, { seconds: 7 });
    }""")
    still.clock.run_for(AT_ONCE_MS)
    assert _subtitle(still) == "Другий субтитр"


def test_a_video_that_moves_without_a_word_is_followed_at_every_frame(still):
    # Started or scrubbed in the player's own frame, which told the page nothing.
    for step in range(4):
        still.evaluate(f"_vimeoPlayer._currentTime = {step / 4 + 2.1}")
        still.clock.run_for(300)
    assert _looks(still, 200) >= 10


def test_what_is_typed_is_drawn_at_once(still):
    still.evaluate("previewState.currentTime = 2; SPA.addEdit()")
    still.clock.run_for(SETTLED_MS)
    row = still.locator(".edit-item .edited")
    row.evaluate(
        "(el) => { el.textContent = 'Інші слова'; el.dispatchEvent(new InputEvent('input', { bubbles: true })); }"
    )
    still.clock.run_for(AT_ONCE_MS)
    assert _subtitle(still) == "Інші слова"


def _resize_window(pg):
    told = pg.evaluate_handle("() => ({ resize: new Promise((r) => addEventListener('resize', r, { once: true })) })")
    pg.set_viewport_size({"width": 900, "height": 700})
    told.evaluate("(t) => t.resize.then(() => null)")


@pytest.mark.parametrize(
    "touch",
    [lambda pg: pg.keyboard.press("Shift"), lambda pg: pg.locator("#p-title").click(), _resize_window],
    ids=["a key", "a press", "the window's size"],
)
def test_a_visitors_hand_wakes_it(still, touch):
    touch(still)
    assert _looks(still, 200) >= 10


def test_a_drag_keeps_it_awake_and_a_passing_pointer_does_not(still):
    still.mouse.move(300, 300)
    still.mouse.move(320, 320)
    assert _looks(still, 200) <= 1

    still.mouse.down()
    still.clock.run_for(SETTLED_MS)
    still.mouse.move(340, 340)
    assert _looks(still, 200) >= 10


def test_what_is_done_on_another_screen_does_not_wake_it(still):
    still.evaluate("location.hash = '#/'")
    still.wait_for_selector("#view-index.active", state="attached")
    still.clock.run_for(SETTLED_MS)
    still.keyboard.press("Shift")
    assert _looks(still, 200) <= 1


def test_subtitles_that_land_are_drawn_at_once(still):
    still.route("**/final/uk.srt*", lambda r: r.fulfill(body="1\n00:00:01,000 --> 00:00:05,000\nНовий файл\n\n"))
    still.evaluate("() => loadSubtitleLang('uk')")
    still.clock.run_for(AT_ONCE_MS)
    assert _subtitle(still) == "Новий файл"


def test_a_face_that_lands_sets_the_subtitle_anew_at_once(still):
    still.evaluate("""async () => {
        const file = await (await fetch('fonts/SYSubtitleSerif-Regular.ttf')).arrayBuffer();
        window._setAnew = 0;
        const set = BalanceLines.balanceSubtitle;
        BalanceLines.balanceSubtitle = (el) => { _setAnew++; return set(el); };
        const face = new FontFace('SY Subtitle Serif', file, { weight: '700' });
        document.fonts.add(face);
        watchFontFaces();
        await face.load();
    }""")
    still.clock.run_for(AT_ONCE_MS)
    assert still.evaluate("_setAnew") >= 1


def _open_again(pg, video):
    # The mock stands where the iframe was, which a real player leaves in place.
    pg.evaluate(
        "document.getElementById('mock-player').replaceWith(Object.assign(document.createElement('iframe'), {id: 'vimeo-player'}))"
    )
    pg.evaluate(f"showPreview(previewState.talkId, '{video}')")


def test_a_preview_opened_again_shows_its_subtitle_at_once(still):
    still.route("**/final/uk.srt*", lambda _: None)  # a slow link: the file is still on its way
    _open_again(still, "Test-Video")
    still.clock.run_for(AT_ONCE_MS)
    assert _subtitle(still) == "Перший субтитр"


def test_a_video_left_for_another_is_no_longer_looked_at(still):
    _open_again(still, "Test-Video-2")
    still.wait_for_function("() => __mockPlayers.length === 2")
    still.evaluate("""() => {
        const ask = requestAnimationFrame;
        window._frames = 0;
        window.requestAnimationFrame = (look) => { _frames++; return ask(look); };
    }""")
    still.clock.run_for(SETTLED_MS)
    still.evaluate("window._frames = 0")
    still.clock.run_for(1000)
    assert 3 <= still.evaluate("_frames") <= 4
