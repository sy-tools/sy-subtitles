"""A later visit opens on the list this browser kept, and asks GitHub behind it.

The review screen is the exception: a text that is edited there is never an
old one, so it waits for GitHub's list."""

import json

import pytest

from tests.test_preview_spa import (  # noqa: F401 — fixtures
    MOCK_TREE,
    SAMPLE_META,
    SAMPLE_SRT,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    sign_in_as_writer,
    spa_path,
)
from tests.test_spa_live_review_status_e2e import CLAIMED_ON_GITHUB, _serve_issues, _wait_in_review
from tools.visitor_list import blob_sha

pytestmark = pytest.mark.e2e

THEN = "1" * 40
NOW = "2" * 40
TALK = "2001-01-01_Test-Talk"
ADDED = "2001-06-06_Added-Since"
PREVIEW = f"#/preview/{TALK}/Test-Video"
REVIEW = f"#/review/{TALK}"
SRT = f"talks/{TALK}/Test-Video/final/uk.srt"
META_SHA = blob_sha(SAMPLE_META.encode())
TREE = [dict(entry, sha=META_SHA if entry["path"].endswith("meta.yaml") else "5" * 40) for entry in MOCK_TREE["tree"]]
CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Expose-Headers": "ETag"}


def _statuses(updated_at, **by_talk):
    talks = {
        talk: {"status": status, "reviewer": None, "issue_number": 42 + n}
        for n, (talk, status) in enumerate(by_talk.items())
    }
    return {"version": 1, "updated_at": updated_at, "talks": talks}


class GitHub:
    """The repository between two visits, and a link that can keep its answers."""

    def __init__(self, pg):
        self.commit = THEN
        self.tree = TREE
        self.statuses = _statuses("2026-04-01T00:00:00Z", **{TALK: "pending"})
        self.meta = {META_SHA: SAMPLE_META}
        self.srt = {THEN: SAMPLE_SRT, NOW: SAMPLE_SRT}
        self.is_slow = False
        self.refuses = False
        self._waiting = []
        self.read = []
        pg.on("request", lambda r: self.read.append(r.url))
        pg.route("**/api.github.com/**/git/trees/**", lambda r: self._later(r, self._answer_tree))
        pg.route("**/raw.githubusercontent.com/**/review-status.json*", lambda r: self._later(r, self._answer_status))
        pg.route("**/raw.githubusercontent.com/**/meta.yaml*", self._answer_meta)
        pg.route("**/raw.githubusercontent.com/**/final/uk.srt*", self._answer_srt)
        pg.route("**/raw.githubusercontent.com/**/transcript_*.txt*", self._answer_transcript)

    def _later(self, route, answer):
        if self.is_slow:
            self._waiting.append((route, answer))
        else:
            answer(route)

    def answer(self):
        self.is_slow = False
        waiting, self._waiting = self._waiting, []
        for route, answer in waiting:
            answer(route)

    def _answer_tree(self, route):
        if self.refuses:
            route.fulfill(status=500, headers=CORS, body="{}")
            return
        route.fulfill(
            content_type="application/json",
            headers={**CORS, "ETag": f'"{self.commit}"'},
            body=json.dumps({"sha": self.commit, "tree": self.tree}),
        )

    def _answer_status(self, route):
        route.fulfill(content_type="application/json", body=json.dumps(self.statuses))

    def _answer_meta(self, route):
        sha = route.request.url.rsplit("?v=", 1)[-1]
        route.fulfill(content_type="text/plain", body=self.meta.get(sha, SAMPLE_META))

    def _answer_srt(self, route):
        commit = route.request.url.split("/sy-subtitles/")[1].split("/")[0]
        route.fulfill(content_type="text/plain", body=self.srt[commit])

    def _answer_transcript(self, route):
        commit = route.request.url.split("/sy-subtitles/")[1].split("/")[0]
        route.fulfill(content_type="text/plain", body=f"Talk Language: English\n\nAs of {commit}.\n")

    def change(self, path, sha="6" * 40):
        """A commit since the last visit that touches one file."""
        self.commit = NOW
        self.tree = [dict(e, sha=sha) if e["path"] == path else e for e in self.tree]

    def add_talk(self, talk_id):
        self.commit = NOW
        self.tree = [*self.tree, *(dict(e, path=e["path"].replace(TALK, talk_id)) for e in TREE if TALK in e["path"])]


@pytest.fixture
def github(page):  # noqa: F811
    return GitHub(page)


def _first_visit(pg, base):
    pg.goto(f"{base}/index.html")
    pg.wait_for_selector(".talk-item")
    pg.wait_for_function("() => localStorage.getItem('sy_review_status__main')")


def _next_visit(pg, address=""):
    """The page opened anew with what the visit before it kept."""
    kept = pg.evaluate("localStorage.getItem('sy_tree_cache__main')")
    # The shared fixture's own init script drops the list on every load.
    pg.add_init_script(
        f"if (window === window.top) {{ localStorage.setItem('sy_tree_cache__main', {json.dumps(kept)}); }}"
    )
    pg.evaluate("(to) => history.replaceState(null, '', location.pathname + location.search + to)", address)
    pg.reload()


def _wait_until_the_list_is_confirmed(pg):
    pg.wait_for_function("() => isConfirmed(manifest) && isConfirmed(reviewStatus)")


def _listed(pg):
    return pg.eval_on_selector_all(".talk-item", "(els) => els.map((e) => e.dataset.talkId)")


# --- The list ---


@pytest.mark.mobile
def test_the_kept_list_is_on_screen_before_github_answers(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    assert page.locator("#index-status").is_hidden()
    assert page.locator("#index-toolbar").is_visible()


def test_what_changed_since_is_drawn_over_the_kept_list(server, page, github):  # noqa: F811
    _first_visit(page, server)
    assert _listed(page) == [TALK]
    github.is_slow = True
    github.add_talk(ADDED)
    github.statuses = _statuses("2026-04-02T00:00:00Z", **{TALK: "approved", ADDED: "pending"})
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    assert _listed(page) == [TALK]

    github.answer()

    page.wait_for_selector(f".talk-item[data-talk-id='{ADDED}']")
    assert _listed(page) == [ADDED], "the approved talk leaves the list of those to review"


def test_a_list_nothing_changed_in_is_not_drawn_again(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    # A commit that touches no talk still gives the tree a new name.
    github.commit = NOW
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    page.evaluate("document.querySelector('.talk-item').dataset.first = 'yes'")

    github.answer()
    _wait_until_the_list_is_confirmed(page)

    assert page.evaluate("manifest.commitSha") == NOW
    assert page.locator(".talk-item[data-first]").count() == 1


def test_the_kept_list_says_it_is_old_only_once_github_gives_none(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.refuses = True
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    assert page.locator("#stale-indicator").is_hidden()

    github.answer()

    page.locator("#stale-indicator").wait_for(state="visible")
    assert page.locator(".talk-item").count() > 0


def test_a_list_github_garbles_leaves_the_kept_one_and_says_so(server, page, github):  # noqa: F811
    _first_visit(page, server)
    page.route("**/api.github.com/**/git/trees/**", lambda r: r.fulfill(headers=CORS, body="{ cut"))
    _next_visit(page)
    page.locator("#toast.show").filter(has_text="Failed to load the talk list").wait_for()
    assert page.locator(".talk-item").count() > 0
    assert page.locator("#index-status").is_hidden()


def test_a_late_answer_does_not_replace_the_list_a_refresh_brought(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    github.is_slow = False
    github.add_talk(ADDED)
    page.evaluate("() => SPA.refreshManifest()")
    github.commit, github.tree = THEN, TREE

    github.answer()
    page.evaluate("() => askForManifest().then(() => null)")

    assert ADDED in page.evaluate("manifest.talks.map((tk) => tk.id)")


def test_live_statuses_are_laid_over_the_kept_list_too(server, page, github):  # noqa: F811
    sign_in_as_writer(page)
    _serve_issues(page, [], [])
    _first_visit(page, server)
    _serve_issues(page, [], CLAIMED_ON_GITHUB, etag='"live2"')
    _next_visit(page)
    _wait_in_review(page, 1)


# --- What the list does not draw, it does not ask for ---


def test_the_source_check_is_read_where_it_shows(server, page, github):  # noqa: F811
    _first_visit(page, server)
    assert not [u for u in github.read if "source-check" in u]
    assert not [u for u in github.read if "/actions/workflows/" in u]

    page.evaluate("SPA.toggleExpert()")

    page.wait_for_function("() => performance.getEntriesByType('resource').some((e) => /source-check/.test(e.name))")


# --- The preview ---


def _subtitle(pg):
    return pg.evaluate("previewState && previewState.subtitles[0] && previewState.subtitles[0].text")


def _wait_for_player(pg):
    pg.wait_for_function("() => previewState.player && document.getElementById('mock-player')")
    # The mock swaps the player's frame for #mock-player; the real players keep it.
    pg.evaluate("""() => document.getElementById('mock-player').replaceWith(
        Object.assign(document.createElement('iframe'), {id: 'vimeo-player'}))""")


def _wait_for_preview(pg):
    _wait_for_player(pg)
    pg.wait_for_function("() => previewState.subtitles.length")


@pytest.mark.mobile
def test_a_preview_opens_on_the_kept_list(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    assert _subtitle(page) == "Перший субтитр"
    assert page.locator("#p-title").inner_text() == "Test Talk: Subtitle Preview"


def test_a_preview_whose_subtitles_changed_since_plays_on_with_the_new_ones(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("previewState.player.play()")
    assert _subtitle(page) == "Перший субтитр"

    github.answer()

    page.wait_for_function(
        "() => previewState.subtitles.length && previewState.subtitles[0].text === 'Оновлений субтитр'"
    )
    assert page.evaluate("window.__mockPlayers.length") == 1
    assert page.evaluate("previewState.player.getPaused()") is False


def test_a_preview_whose_video_changed_since_gets_the_new_one(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    moved = SAMPLE_META.replace("r1DBtMTl9VW1NC", "r1CRxJTlpYUFZF")
    github.meta["7" * 40] = moved
    github.change(f"talks/{TALK}/meta.yaml", "7" * 40)
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)

    github.answer()

    page.wait_for_function("() => window.__mockPlayers.length === 2")
    assert page.evaluate("window.__mockPlayers[0]._src !== window.__mockPlayers[1]._src")


def test_a_preview_nothing_changed_in_is_left_alone(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.commit = NOW
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("""() => {
        window._opened = 0;
        const show = showPreview;
        showPreview = function() { window._opened++; show.apply(null, arguments); };
    }""")

    github.answer()
    page.wait_for_function("() => isConfirmed(manifest)")

    assert page.evaluate("_opened") == 0


def test_a_preview_stays_open_when_github_garbles_the_list(server, page, github):  # noqa: F811
    _first_visit(page, server)
    page.route("**/api.github.com/**/git/trees/**", lambda r: r.fulfill(headers=CORS, body="{ cut"))
    _next_visit(page, PREVIEW)
    page.locator("#toast.show").filter(has_text="Failed to load the talk list").wait_for()
    assert _subtitle(page) == "Перший субтитр"


def test_a_video_the_kept_list_does_not_know_is_waited_for(server, page, github):  # noqa: F811
    # Its talk was text only then: opened on that, the preview would send the
    # visitor on to the review.
    github.meta[META_SHA] = SAMPLE_META.split("videos:")[0]
    github.tree = [e for e in TREE if "/Test-Video" not in e["path"]]
    page.goto(f"{server}/index.html")
    page.wait_for_function("() => localStorage.getItem('sy_tree_cache__main')")
    github.is_slow = True
    github.tree = TREE
    github.meta["7" * 40] = SAMPLE_META
    github.change(f"talks/{TALK}/meta.yaml", "7" * 40)
    _next_visit(page, PREVIEW)
    page.wait_for_selector("#view-preview.active")
    assert page.evaluate("location.hash") == PREVIEW

    github.answer()

    _wait_for_preview(page)
    assert page.evaluate("location.hash") == PREVIEW


def test_a_screen_left_before_github_answers_is_not_opened_again(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("location.hash = ''")
    page.wait_for_selector("#view-index.active .talk-item")

    github.answer()
    _wait_until_the_list_is_confirmed(page)

    assert page.locator(".view.active").count() == 1
    assert page.locator("#view-index.active").count() == 1


# --- Edits ---


def test_no_edit_is_sent_or_retired_on_a_list_github_has_not_confirmed(server, page, github):  # noqa: F811
    # The engine commits the whole file as the page read it, and an edit is
    # retired once that file says the same: an old file would undo what others
    # have merged since, or take an edit back to its wording for a landed one.
    sign_in_as_writer(page)
    _first_visit(page, server)
    page.evaluate(
        "([talk]) => localStorage.setItem('srt_edits_' + talk + '_Test-Video_uk', JSON.stringify({ 0: 'Перший субтитр' }))",
        [TALK],
    )
    github.is_slow = True
    github.change(SRT)
    files = []
    page.route(f"**/{NOW}/{SRT}*", lambda route: files.append(route))
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    assert page.evaluate("editSync") is None
    assert page.evaluate("previewState.edits.uk") == {"0": "Перший субтитр"}

    with page.expect_request(f"**/{NOW}/{SRT}*"):
        github.answer()
    page.wait_for_function("() => editSync")
    assert page.evaluate("buildSyncFiles()") == []

    files[0].fulfill(content_type="text/plain", body=SAMPLE_SRT.replace("Перший", "Новий").replace("Другий", "Інший"))
    page.wait_for_function("() => previewState.subtitles.length")
    sent = page.evaluate("buildSyncFiles()[0].content")
    assert "Перший субтитр" in sent and "Інший субтитр" in sent
    assert page.evaluate("previewState.edits.uk") == {"0": "Перший субтитр"}


def test_an_old_file_that_comes_late_does_not_replace_the_new_one(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    late = []
    page.route(f"**/{THEN}/{SRT}*", lambda route: late.append(route))
    _next_visit(page, PREVIEW)
    _wait_for_player(page)
    page.evaluate("() => { window._oldFileRead = previewState.subtitlesRead; }")
    github.answer()
    page.wait_for_function("() => previewState.subtitles.length")

    late[0].fulfill(content_type="text/plain", body=SAMPLE_SRT)
    page.evaluate("() => _oldFileRead")

    assert _subtitle(page) == "Оновлений субтитр"


def test_a_refresh_leaves_no_old_file_to_send(server, page, github):  # noqa: F811
    sign_in_as_writer(page)
    page.goto(f"{server}/index.html{PREVIEW}")
    _wait_for_preview(page)
    page.wait_for_function("() => editSync")
    assert "Перший субтитр" in page.evaluate("buildSyncFiles()[0].content")
    github.change(SRT)
    page.route(f"**/{NOW}/{SRT}*", lambda route: None)

    with page.expect_request(f"**/{NOW}/{SRT}*"):
        page.evaluate("() => { SPA.refreshManifest(); }")

    assert page.evaluate("buildSyncFiles()") == []


def test_an_edit_begun_early_waits_for_the_file_of_today(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("previewState.currentTime = 2; SPA.addEdit()")
    assert page.evaluate("previewState.edits.uk") == {}

    github.answer()

    page.wait_for_function("() => Object.keys(previewState.edits.uk).length")
    assert page.evaluate("previewState.edits.uk") == {"0": "Оновлений субтитр"}


# --- The review ---


def test_the_review_waits_for_githubs_list(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(f"talks/{TALK}/transcript_uk.txt")
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    page.evaluate("(to) => { location.hash = to; }", REVIEW)
    page.wait_for_selector("#view-review.active")
    del github.read[:]

    github.answer()

    page.wait_for_function("(sha) => reviewState.rightParas.join('').includes(sha)", arg=NOW)
    assert not [u for u in github.read if f"/{THEN}/" in u]
