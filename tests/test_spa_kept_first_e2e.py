"""A later visit opens on the list this browser kept, and asks GitHub behind it.

The review screen is the exception: a text that is edited there is never an
old one, so it waits for GitHub's list."""

import json

import pytest

from tests.conftest import ROUTE_FULFILS_REDIRECTS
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
        self.garbles = False
        self._waiting = []
        self.read = []
        pg.on("request", lambda r: self.read.append(r.url))
        pg.route("**/api.github.com/**/git/trees/**", lambda r: self._later(r, self._answer_tree))
        pg.route("**/raw.githubusercontent.com/**/review-status.json*", lambda r: self._later(r, self._answer_status))
        pg.route("**/raw.githubusercontent.com/**/meta.yaml*", self._answer_meta)
        pg.route("**/raw.githubusercontent.com/**/final/uk.srt*", self._answer_srt)
        pg.route("**/raw.githubusercontent.com/**/transcript_*.txt*", self._answer_transcript)
        pg.route(
            "**/raw.githubusercontent.com/**/source-check/index.json*", lambda r: self._later(r, self._answer_check)
        )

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
        etag = f'"{self.commit}"'
        if self.refuses:
            route.fulfill(status=500, headers=CORS, body="{}")
        elif self.garbles:
            route.fulfill(headers=CORS, body="{ cut")
        elif ROUTE_FULFILS_REDIRECTS and route.request.headers.get("if-none-match") == etag:
            route.fulfill(status=304, headers=CORS)
        else:
            route.fulfill(
                content_type="application/json",
                headers={**CORS, "ETag": etag},
                body=json.dumps({"sha": self.commit, "tree": self.tree}),
            )

    def _answer_status(self, route):
        route.fulfill(content_type="application/json", body=json.dumps(self.statuses))

    def _answer_check(self, route):
        body = json.dumps({"updated_at": "2026-04-01T00:00:00Z", "talks": {}})
        route.fulfill(content_type="application/json", headers=CORS, body=body)

    def _answer_meta(self, route):
        sha = route.request.url.rsplit("?v=", 1)[-1]
        route.fulfill(content_type="text/plain", body=self.meta.get(sha, SAMPLE_META))

    def _answer_srt(self, route):
        commit = route.request.url.split("/sy-subtitles/")[1].split("/")[0]
        found = commit in self.srt
        route.fulfill(status=200 if found else 404, content_type="text/plain", body=self.srt.get(commit, ""))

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


def _wait_until_told_the_list_failed(pg):
    pg.locator("#toast.show").filter(has_text="Failed to load the talk list").wait_for()


def _keep_edit(pg, text):
    """An edit of the first block, made on an earlier visit."""
    pg.evaluate(
        "([talk, text]) => localStorage.setItem('srt_edits_' + talk + '_Test-Video_uk', JSON.stringify({ 0: text }))",
        [TALK, text],
    )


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
    github.garbles = True
    _next_visit(page)
    _wait_until_told_the_list_failed(page)
    assert page.locator(".talk-item").count() > 0
    assert page.locator("#index-status").is_hidden()


def test_a_list_there_is_no_room_to_keep_is_shown_all_the_same(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.add_talk(ADDED)
    github.statuses = _statuses("2026-04-02T00:00:00Z", **{TALK: "pending", ADDED: "pending"})
    page.add_init_script("""if (window === window.top) addEventListener('DOMContentLoaded', () => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function(key) {
            if (key === 'sy_tree_cache__main') throw new DOMException('full', 'QuotaExceededError');
            return set.apply(this, arguments);
        };
    });""")
    _next_visit(page)
    page.wait_for_selector(f".talk-item[data-talk-id='{ADDED}']")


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


def test_the_source_check_is_read_when_it_came_to_show_on_another_screen(server, page, github):  # noqa: F811
    _first_visit(page, server)
    _wait_until_the_list_is_confirmed(page)
    page.evaluate("(to) => { location.hash = to; }", PREVIEW)
    page.wait_for_selector("#view-preview.active")
    page.evaluate("SPA.toggleExpert()")
    page.evaluate("location.hash = ''")
    page.wait_for_function("() => isConfirmed(sourceCheckIndex)")


def test_expert_mode_does_not_draw_an_unchanged_list_again(server, page, github):  # noqa: F811
    page.add_init_script("if (window === window.top) localStorage.setItem('sy_expert_mode', '1');")
    _first_visit(page, server)
    page.wait_for_function("() => localStorage.getItem('sy_source_check__main')")
    github.is_slow = True
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    assert page.evaluate("expertOn() && !isConfirmed(sourceCheckIndex)")
    page.evaluate("document.querySelector('.talk-item').dataset.first = 'yes'")

    github.answer()
    _wait_until_the_list_is_confirmed(page)
    page.wait_for_function("() => isConfirmed(sourceCheckIndex)")

    assert page.locator(".talk-item[data-first]").count() == 1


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


@pytest.mark.parametrize("since", ["nothing", "its package was made"])
def test_a_preview_nothing_changed_in_is_left_alone(server, page, github, since):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.commit = NOW
    if since != "nothing":
        package = {"path": f"talks/{TALK}/_for_Amruta/Talk_uk.txt", "type": "blob", "sha": "6" * 40}
        github.tree = [*github.tree, package]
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


def test_a_language_that_fails_to_load_leaves_the_one_still_loading(server, page, github):  # noqa: F811
    github.tree = [*TREE, {"path": SRT.replace("uk.srt", "en.srt"), "type": "blob", "sha": "8" * 40}]
    late = []
    page.route(f"**/{SRT}*", lambda route: late.append(route))
    page.route("**/final/en.srt*", lambda route: route.fulfill(status=500, body=""))
    with page.expect_request(f"**/{SRT}*"):
        page.goto(f"{server}/index.html{PREVIEW}")
    page.evaluate("SPA.switchSubLang('en')")
    page.locator("#subtitle-overlay").filter(has_text="Error loading subtitles").wait_for(state="attached")

    late[0].fulfill(content_type="text/plain", body=SAMPLE_SRT)

    page.wait_for_function("() => previewState.subtitles.length")
    assert page.evaluate("previewState.srtLang") == "uk"


def test_a_language_that_comes_late_does_not_replace_the_one_picked_since(server, page, github):  # noqa: F811
    github.tree = [*TREE, {"path": SRT.replace("uk.srt", "en.srt"), "type": "blob", "sha": "8" * 40}]
    late = []
    page.route(f"**/{SRT}*", lambda route: late.append(route))
    english = SAMPLE_SRT.replace("Перший субтитр", "First")
    page.route("**/final/en.srt*", lambda route: route.fulfill(content_type="text/plain", body=english))
    with page.expect_request(f"**/{SRT}*"):
        page.goto(f"{server}/index.html{PREVIEW}")
    page.evaluate("SPA.switchSubLang('en')")
    page.wait_for_function("() => previewState.subtitles.length")

    late[0].fulfill(content_type="text/plain", body=SAMPLE_SRT)
    page.evaluate("() => previewState.subtitlesRead")

    # An edit is sent as the language of the blocks, to the one picked.
    assert page.evaluate("[previewState.srtLang, previewState.subtitles[0].text]") == ["en", "First"]


def test_a_preview_stays_open_when_github_garbles_the_list(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.garbles = True
    _next_visit(page, PREVIEW)
    _wait_until_told_the_list_failed(page)
    assert _subtitle(page) == "Перший субтитр"


def _first_visit_before_the_video(pg, base, github):  # noqa: F811
    """Its talk was text only then."""
    github.meta[META_SHA] = SAMPLE_META.split("videos:")[0]
    github.tree = [e for e in TREE if "/Test-Video" not in e["path"]]
    pg.goto(f"{base}/index.html")
    pg.wait_for_function("() => localStorage.getItem('sy_tree_cache__main')")


def test_a_video_the_kept_list_does_not_know_is_waited_for(server, page, github):  # noqa: F811
    # Opened on that list, the preview would send the visitor on to the review.
    _first_visit_before_the_video(page, server, github)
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


def test_a_video_no_list_knows_is_read_off_the_branch(server, page, github):  # noqa: F811
    _first_visit_before_the_video(page, server, github)
    github.garbles = True
    github.srt = {"main": SAMPLE_SRT}
    _next_visit(page, PREVIEW)
    page.wait_for_function("() => previewState && previewState.subtitles.length")


@pytest.mark.parametrize("address, screen", [(PREVIEW, "preview"), (REVIEW, "review")], ids=["preview", "review"])
def test_a_screen_left_before_github_answers_is_not_opened_again(server, page, github, address, screen):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    _next_visit(page, address)
    page.wait_for_selector(f"#view-{screen}.active")
    page.evaluate("location.hash = ''")
    page.wait_for_selector("#view-index.active .talk-item")

    github.answer()
    _wait_until_the_list_is_confirmed(page)

    assert page.locator(".view.active").count() == 1
    assert page.locator("#view-index.active").count() == 1


# --- Edits ---


def _file_to_send(pg):
    return pg.evaluate("() => canMakeFile(editSync) ? editSync.makeFile() : null")


def test_no_edit_is_sent_or_retired_on_a_list_github_has_not_confirmed(server, page, github):  # noqa: F811
    # The engine commits the whole file as the page read it, and an edit is
    # retired once that file says the same: an old file would undo what others
    # have merged since, or take an edit back to its wording for a landed one.
    sign_in_as_writer(page)
    _first_visit(page, server)
    _keep_edit(page, "Перший субтитр")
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
    assert _file_to_send(page) is None

    files[0].fulfill(content_type="text/plain", body=SAMPLE_SRT.replace("Перший", "Новий").replace("Другий", "Інший"))
    page.wait_for_function("() => previewState.subtitles.length")
    sent = _file_to_send(page)
    assert "Перший субтитр" in sent and "Інший субтитр" in sent
    assert page.evaluate("previewState.edits.uk") == {"0": "Перший субтитр"}


def test_an_unchanged_talk_is_synced_once_github_has_answered(server, page, github):  # noqa: F811
    sign_in_as_writer(page)
    _first_visit(page, server)
    _keep_edit(page, "Моя правка")
    github.is_slow = True
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    assert page.evaluate("editSync") is None

    github.answer()

    page.wait_for_function("() => editSync")
    assert "Моя правка" in _file_to_send(page)


def test_an_edit_that_has_landed_goes_once_github_has_answered(server, page, github):  # noqa: F811
    _first_visit(page, server)
    _keep_edit(page, "Перший субтитр")
    github.is_slow = True
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("SPA.setPreviewMode('edit')")
    page.wait_for_selector(".edit-item")

    github.answer()

    page.wait_for_function("() => !previewState.edits.uk[0]")
    assert page.locator(".edit-item").count() == 0


def test_an_edit_typed_back_to_the_old_text_is_kept_until_github_answers(server, page, github):  # noqa: F811
    _first_visit(page, server)
    _keep_edit(page, "Моя правка")
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("SPA.setPreviewMode('edit')")
    page.locator(".edit-item .edited").fill("Перший субтитр")

    github.answer()

    page.wait_for_function(
        "() => previewState.subtitles.length && previewState.subtitles[0].text === 'Оновлений субтитр'"
    )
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


def _wait_for_review(pg):
    pg.wait_for_function("() => reviewState.rightParsed")


@pytest.mark.parametrize(
    ("address", "wait_for_it", "path"),
    [
        pytest.param(PREVIEW, _wait_for_preview, SRT, id="preview"),
        pytest.param(REVIEW, _wait_for_review, f"talks/{TALK}/transcript_uk.txt", id="review"),
    ],
)
def test_a_refresh_leaves_no_old_file_to_send(server, page, github, address, wait_for_it, path):  # noqa: F811
    sign_in_as_writer(page)
    page.goto(f"{server}/index.html{address}")
    wait_for_it(page)
    page.wait_for_function("() => editSync")
    assert _file_to_send(page)
    github.change(path)
    page.route(f"**/{NOW}/{path}*", lambda route: None)

    with page.expect_request(f"**/{NOW}/{path}*"):
        page.evaluate("() => { SPA.refreshManifest(); }")

    assert _file_to_send(page) is None


def test_an_old_file_that_comes_after_the_new_list_is_not_sent(server, page, github):  # noqa: F811
    path = f"talks/{TALK}/transcript_uk.txt"
    sign_in_as_writer(page)
    late = []
    page.route(f"**/{THEN}/{path}*", lambda route: late.append(route))
    with page.expect_request(f"**/{THEN}/{path}*"):
        page.goto(f"{server}/index.html{REVIEW}")
    github.change(path)
    # The list is here, and the refresh goes on to the statuses.
    page.route("**/raw.githubusercontent.com/**/review-status.json*", lambda route: None)
    page.evaluate("() => { SPA.refreshManifest(); }")
    page.wait_for_function("(now) => manifest.commitSha === now", arg=NOW)

    late[0].fulfill(content_type="text/plain", body=f"Talk Language: English\n\nAs of {THEN}.\n")

    _wait_for_review(page)
    page.wait_for_function("() => editSync")
    assert _file_to_send(page) is None


def test_a_refresh_moves_the_preview_to_the_new_file_before_an_edit(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    # The list is here, and the refresh goes on to the statuses.
    page.route("**/raw.githubusercontent.com/**/review-status.json*", lambda route: None)
    github.is_slow = False
    page.evaluate("() => { SPA.refreshManifest(); }")
    page.wait_for_function("() => isConfirmed(manifest)")

    page.wait_for_function("() => previewState.subtitles.length")
    page.evaluate("previewState.currentTime = 2; SPA.addEdit()")

    assert page.evaluate("previewState.edits.uk") == {"0": "Оновлений субтитр"}


def test_an_edit_asks_again_for_the_list_github_garbled(server, page, github):  # noqa: F811
    sign_in_as_writer(page)
    _first_visit(page, server)
    github.garbles = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    _wait_until_told_the_list_failed(page)

    page.evaluate(
        "previewState.currentTime = 2; document.getElementById('toast').classList.remove('show'); SPA.addEdit()"
    )
    _wait_until_told_the_list_failed(page)
    assert page.evaluate("previewState.edits.uk") == {}, "begun on the file of a list that may be old"

    github.garbles = False
    page.evaluate("previewState.currentTime = 2; SPA.addEdit()")

    page.wait_for_function("() => Object.keys(previewState.edits.uk).length")
    assert page.evaluate("previewState.edits.uk") == {"0": "Оновлений субтитр"}
    page.wait_for_function("() => editSync")
    assert "Оновлений субтитр" in _file_to_send(page)


@pytest.mark.parametrize("change", ["typed in", "deleted"])
def test_a_kept_edit_changed_after_a_garbled_list_asks_for_it_again(server, page, github, change):  # noqa: F811
    sign_in_as_writer(page)
    _first_visit(page, server)
    _keep_edit(page, "Моя правка")
    github.garbles = True
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    _wait_until_told_the_list_failed(page)
    github.garbles = False

    if change == "deleted":
        page.evaluate("SPA.deleteEdit(0)")
    else:
        page.locator(".edit-item .edited").press_sequentially("!")

    page.wait_for_function("() => isConfirmed(manifest) && editSync")


def test_typing_on_does_not_ask_for_a_garbled_list_at_every_key(server, page, github):  # noqa: F811
    _first_visit(page, server)
    _keep_edit(page, "Моя правка")
    github.garbles = True
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    _wait_until_told_the_list_failed(page)
    page.clock.install()
    page.clock.pause_at(page.evaluate("Date.now()"))
    github.read.clear()

    page.locator(".edit-item .edited").press_sequentially("ще два слова")
    page.evaluate("() => fetch('version.json').catch(() => null)")  # a request asked for since is heard of by now
    assert not [url for url in github.read if "/git/trees/" in url]

    with page.expect_request("**/git/trees/**"):
        page.clock.run_for(2000)


def test_a_file_copied_early_is_the_file_of_today(server, page, github):  # noqa: F811
    _first_visit(page, server)
    _keep_edit(page, "Моя правка")
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Другий", "Інший")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("""() => {
        window._copied = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text) => { _copied.push(text); return Promise.resolve(); } } });
        SPA.openPreviewEditor();
    }""")

    github.answer()

    page.wait_for_function("() => _copied.length")
    assert "Моя правка" in page.evaluate("_copied[0]") and "Інший субтитр" in page.evaluate("_copied[0]")


def test_an_edit_begun_early_waits_for_the_file_of_today(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    github.change(SRT)
    github.srt[NOW] = SAMPLE_SRT.replace("Перший", "Оновлений")
    _next_visit(page, PREVIEW)
    _wait_for_preview(page)
    page.evaluate("() => previewState.player.play()")
    page.evaluate("previewState.currentTime = 2; SPA.addEdit()")
    assert page.evaluate("previewState.edits.uk") == {}
    assert page.evaluate("previewState.player.getPaused()") is True, "the press shows no sign of being heard"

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


def test_a_review_github_garbles_the_list_for_reads_the_branch(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.garbles = True
    _next_visit(page)
    page.wait_for_selector(".talk-item")
    del github.read[:]
    page.evaluate("(to) => { location.hash = to; }", REVIEW)
    page.wait_for_function("() => reviewState.rightParas.join('').includes('As of main')")
    assert not [u for u in github.read if f"/{THEN}/" in u]


def test_a_garbled_answer_does_not_undo_a_refresh(server, page, github):  # noqa: F811
    _first_visit(page, server)
    github.is_slow = True
    _next_visit(page, REVIEW)
    page.wait_for_selector("#view-review.active")
    github.is_slow = False
    page.evaluate("() => SPA.refreshManifest().then(() => null)")
    page.wait_for_function("() => reviewState.rightParas.length")

    github.garbles = True
    with page.expect_console_message(lambda m: "loadManifest processing error" in m.text):
        github.answer()

    assert page.evaluate("isConfirmed(manifest)")
