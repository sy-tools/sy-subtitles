"""E2E for the signed-in GitHub write actions: take-for-review (+'mine' chip,
filter, highlight), direct review-issue creation via the API, and the add-talk
PR. All GitHub endpoints are mocked with page.route; a signed-in session is
simulated by seeding sy_gh_token / sy_gh_user in localStorage (the app treats
those as the session — no network auth involved).

Note (edit-sync v2): the one-button "Create PR" flow from review/preview edits
was removed — background auto-sync (tests/test_spa_edit_sync_e2e.py) replaced
it. #btn-create-pr / #btn-preview-pr no longer exist, and the manual editor /
issue buttons are now signed-out-only (data-gh-hide). The signed-in issue API
path (SPA.createReviewIssue -> submitIssueViaApi) still exists and is exercised
here by calling it directly, since its button is hidden while signed in.
"""

import base64
import datetime
import http.server
import json
import re
import threading
from pathlib import Path

import pytest
import yaml

from tests.spa_sources import SERVED_SITE
from tools.serve_auth_local import SpaHTTPServer

pytestmark = pytest.mark.e2e

SPA_URL = "/index.html"
MOCK_PLAYER_JS = (Path(__file__).parent / "fixtures" / "mock_vimeo_player.js").read_text()

SAMPLE_META = """title: 'Test Talk: Subtitle Preview'
date: '2001-01-01'
location: Test Location
videos:
- slug: Test-Video
  title: Test Video
  video_ref: r1DBtMTl9VW1NC
"""

SAMPLE_UK_SRT = """1
00:00:01,000 --> 00:00:05,000
Перший субтитр

2
00:00:06,000 --> 00:00:10,000
Другий субтитр
"""

SAMPLE_EN = "Talk Language: English\n\nFirst paragraph.\n\nSecond paragraph.\n"
SAMPLE_UK = "Мова промови: англійська\n\nПерший абзац.\n\nДругий абзац.\n"

MOCK_TREE = {
    "sha": "test123",
    "tree": [
        {"path": "talks/2001-01-01_Test-Talk/Test-Video/final/uk.srt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/Test-Video/source/en.srt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/meta.yaml", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/review_report.md", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/transcript_en.txt", "type": "blob"},
        {"path": "talks/2001-01-01_Test-Talk/transcript_uk.txt", "type": "blob"},
    ],
}

SECOND_TALK = "2002-02-02_Second-Talk"
EXPERT_ALL = "localStorage.setItem('sy_expert_mode', '1');localStorage.setItem('sy_filter_expert', 'all');"

TWO_TALK_TREE = {
    "sha": "tree2",
    "tree": MOCK_TREE["tree"]
    + [
        {"path": f"talks/{SECOND_TALK}/Test-Video/final/uk.srt", "type": "blob"},
        {"path": f"talks/{SECOND_TALK}/Test-Video/source/en.srt", "type": "blob"},
        {"path": f"talks/{SECOND_TALK}/meta.yaml", "type": "blob"},
        {"path": f"talks/{SECOND_TALK}/transcript_en.txt", "type": "blob"},
        {"path": f"talks/{SECOND_TALK}/transcript_uk.txt", "type": "blob"},
    ],
}

REVIEW_STATUS_UNASSIGNED = {
    "version": 1,
    "updated_at": "2026-07-12T00:00:00Z",
    "talks": {
        "2001-01-01_Test-Talk": {
            "status": "pending",
            "reviewer": None,
            "issue_number": 42,
            "updated_at": "2026-07-12T00:00:00Z",
        },
    },
}


@pytest.fixture(scope="module")
def server():
    injected = (
        (SERVED_SITE / "index.html")
        .read_text()
        .replace(
            "<head>",
            "<head><script>window.__SY_REPO='sy-tools/sy-subtitles';"
            "window.__SY_GH_CLIENT_ID='Iv1.test';"
            "window.__SY_GH_EXCHANGE_URL='https://sy-subtitles-oauth.sy-tools.workers.dev/exchange';</script>",
            1,
        )
        .encode("utf-8")
    )
    directory = str(SERVED_SITE)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=directory, **k)

        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path.split("?", 1)[0] in ("/", "/index.html"):
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(injected)))
                self.end_headers()
                self.wfile.write(injected)
                return
            super().do_GET()

    httpd = SpaHTTPServer(("127.0.0.1", 0), Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{port}"
    httpd.shutdown()
    httpd.server_close()


def _record(calls):
    def handler_for(status, payload):
        def handle(route):
            req = route.request
            calls.append(
                {
                    "method": req.method,
                    "url": req.url,
                    "body": json.loads(req.post_data) if req.post_data else None,
                }
            )
            route.fulfill(
                status=status,
                content_type="application/json",
                body=json.dumps(payload),
            )

        return handle

    return handler_for


def _wire(pg, calls, review_status, tree=None):
    """Read mocks first, then write mocks (later-registered routes win)."""
    h = _record(calls)
    pg.route(
        "**/api.github.com/**",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            headers={"ETag": '"e2e"'},
            body=json.dumps(tree if tree is not None else MOCK_TREE),
        ),
    )
    # Repo root: the write-access probe — full access, so the signed-in write
    # UI (the subject of these tests) stays enabled.
    pg.route(
        "**/api.github.com/repos/sy-tools/sy-subtitles",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"permissions": {"push": True, "pull": True}}),
        ),
    )
    # "My work" creator query — empty by default so signed-in tests keep the
    # assigned-only behaviour unless a test overrides this route (a route
    # registered later wins in Playwright).
    pg.route(
        "**/api.github.com/repos/**/issues?creator=*",
        lambda r: r.fulfill(status=200, content_type="application/json", body="[]"),
    )
    # Duplicate guard: "take for review" lists the talk-review issues before it
    # creates one, so a talk that already has an issue is claimed rather than
    # given a second one. Empty by default; tests override to supply an issue.
    pg.route(
        "**/api.github.com/repos/**/issues?labels=talk-review*",
        lambda r: r.fulfill(status=200, content_type="application/json", body="[]"),
    )
    pg.route("**/raw.githubusercontent.com/**", lambda r: r.fulfill(status=404, body="not found"))
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/uk.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK_SRT),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_en.txt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_EN),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/review-status.json",
        lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(review_status)),
    )
    # Preview needs a player: serve the mock Vimeo SDK and a blank embed page
    # so nothing reaches the real network.
    pg.route(
        "**/player.vimeo.com/api/player.js",
        lambda r: r.fulfill(status=200, content_type="application/javascript", body=MOCK_PLAYER_JS),
    )
    pg.route(
        "**/player.vimeo.com/video/**",
        lambda r: r.fulfill(status=200, content_type="text/html", body="<html></html>"),
    )
    # Write endpoints — registered last so they shadow the generic API mock.
    pg.route(
        "**/api.github.com/repos/**/issues/42/assignees", h(201, {"number": 42, "assignees": [{"login": "tester"}]})
    )
    pg.route(
        "**/api.github.com/repos/**/issues",
        h(
            201,
            {
                "number": 77,
                "html_url": "https://github.com/sy-tools/sy-subtitles/issues/77",
                "assignees": [{"login": "tester"}],
            },
        ),
    )
    pg.route("**/api.github.com/repos/**/git/ref/heads/main", h(200, {"object": {"sha": "base1"}}))
    pg.route("**/api.github.com/repos/**/git/refs", h(201, {}))

    def contents(route):
        req = route.request
        if req.method == "GET":
            route.fulfill(status=200, content_type="application/json", body=json.dumps({"sha": "blob1"}))
            return
        calls.append(
            {"method": req.method, "url": req.url, "body": json.loads(req.post_data) if req.post_data else None}
        )
        route.fulfill(status=201, content_type="application/json", body=json.dumps({"content": {}}))

    pg.route("**/api.github.com/repos/**/contents/**", contents)
    pg.route(
        "**/api.github.com/repos/**/pulls",
        h(201, {"number": 9, "html_url": "https://github.com/sy-tools/sy-subtitles/pull/9", "node_id": "PR_9"}),
    )


def _page(browser, calls, review_status, signed_in=True, tree=None):
    ctx = browser.new_context()
    pg = ctx.new_page()
    _wire(pg, calls, review_status, tree=tree)
    pg.add_init_script(
        "localStorage.removeItem('sy_tree_cache__main');localStorage.removeItem('sy_review_status__main');"
    )
    if signed_in:
        pg.add_init_script(
            "localStorage.setItem('sy_gh_token', 'gho_e2e');"
            "localStorage.setItem('sy_gh_user',"
            " JSON.stringify({login: 'tester', avatar_url: 'icon.png'}));"
        )
    # Auto-resolve single-button info dialogs; record window.open targets.
    pg.add_init_script(
        "window.__spa_auto_info_confirm = true;"
        "window.__opened = []; window.open = function(u){ window.__opened.push(u); };"
    )
    return ctx, pg


def test_take_for_review_assigns_existing_issue(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")
    # Optimistic update: the talk moves out of the default needs-review filter
    # and into the 'mine' chip; following the chip shows the highlighted card.
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\")"
        " && document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent.includes('1')",
        timeout=5000,
    )
    posts = [c for c in calls if c["method"] == "POST"]
    assert posts and posts[0]["url"].endswith("/issues/42/assignees")
    assert posts[0]["body"] == {"assignees": ["tester"]}
    pg.click(".stat-card[data-filter='mine']")
    pg.wait_for_selector(".talk-item--mine", timeout=5000)
    assert "tester" in pg.locator(".review-badge, .status-badge").first.text_content()
    ctx.close()


def test_take_for_review_creates_issue_when_none_exists(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, {"version": 1, "talks": {}})
    # A talk with no review issue is 'in-progress' — visible only in expert
    # mode's 'all' filter, so claim-from-scratch is an expert-mode action.
    pg.add_init_script("localStorage.setItem('sy_expert_mode', '1');localStorage.setItem('sy_filter_expert', 'all');")
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\")"
        " && document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent.includes('1')",
        timeout=5000,
    )
    posts = [c for c in calls if c["method"] == "POST"]
    assert posts and posts[0]["url"].endswith("/issues")
    body = posts[0]["body"]
    assert body["title"] == "Review: 2001-01-01_Test-Talk"
    assert "talk-review" in body["labels"]
    assert body["assignees"] == ["tester"]
    ctx.close()


def test_take_for_review_reattaches_to_an_issue_missing_from_the_cache(server, browser):
    """A talk whose issue is absent from the cached review-status must be
    claimed on its EXISTING issue, not given a second one.

    review-status.json is a snapshot: a tab opened before the pipeline filed the
    issue (or holding a stale copy) shows no issue number for the talk. Creating
    one then is not a harmless extra — sync-review-status.py keeps a single entry
    per talk, so the pair fights and the loser's label and assignee vanish. That
    is how an approved, claimed talk fell back to "needs review" with no
    reviewer (#957 lost to the older #954).
    """
    calls = []
    ctx, pg = _page(browser, calls, {"version": 1, "talks": {}})
    pg.add_init_script("localStorage.setItem('sy_expert_mode', '1');localStorage.setItem('sy_filter_expert', 'all');")
    # The cache knows nothing, but GitHub already has the talk's issue.
    pg.route(
        "**/api.github.com/repos/**/issues?labels=talk-review*",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(
                [
                    {
                        "number": 42,
                        "title": "Review: 2001-01-01_Test-Talk",
                        "state": "open",
                        "updated_at": "2026-08-12T07:08:06Z",
                    }
                ]
            ),
        ),
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\")"
        " && document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent.includes('1')",
        timeout=5000,
    )
    posts = [c for c in calls if c["method"] == "POST"]
    assert posts and posts[0]["url"].endswith("/issues/42/assignees"), (
        f"the existing issue #42 must be claimed, not duplicated; got {[p['url'] for p in posts]}"
    )
    assert not [p for p in posts if p["url"].endswith("/issues")], "no second review issue may be created"
    ctx.close()


def test_take_for_review_picks_the_freshest_of_duplicate_issues(server, browser):
    """With duplicates already on GitHub, claim the one sync-review-status.py
    will treat as authoritative — freshest activity — so the optimistic badge
    and the bot's commit agree instead of flipping against each other."""
    calls = []
    ctx, pg = _page(browser, calls, {"version": 1, "talks": {}})
    pg.add_init_script("localStorage.setItem('sy_expert_mode', '1');localStorage.setItem('sy_filter_expert', 'all');")
    pg.route(
        "**/api.github.com/repos/**/issues?labels=talk-review*",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(
                [
                    # Newest-created first, as the API returns them — the stale
                    # one trails, which is what used to win.
                    {
                        "number": 57,
                        "title": "Review: 2001-01-01_Test-Talk",
                        "state": "open",
                        "updated_at": "2026-08-12T21:57:55Z",
                    },
                    {
                        "number": 42,
                        "title": "Review: 2001-01-01_Test-Talk",
                        "state": "open",
                        "updated_at": "2026-08-12T07:08:06Z",
                    },
                ]
            ),
        ),
    )
    pg.route(
        "**/api.github.com/repos/**/issues/57/assignees",
        _record(calls)(201, {"number": 57, "assignees": [{"login": "tester"}]}),
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\")"
        " && document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent.includes('1')",
        timeout=5000,
    )
    posts = [c for c in calls if c["method"] == "POST"]
    assert posts and posts[0]["url"].endswith("/issues/57/assignees"), (
        f"the freshest duplicate #57 must win over the stale #42; got {[p['url'] for p in posts]}"
    )
    ctx.close()


def test_mine_chip_filters_and_highlights(server, browser):
    st = {
        "version": 1,
        "talks": {
            "2001-01-01_Test-Talk": {
                "status": "in-progress",
                "reviewer": "tester",
                "issue_number": 42,
                "updated_at": "2026-07-12T00:00:00Z",
            }
        },
    }
    ctx, pg = _page(browser, [], st)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='mine']", timeout=10000)
    assert "1" in pg.locator(".stat-card[data-filter='mine'] .num").text_content()
    pg.click(".stat-card[data-filter='mine']")
    pg.wait_for_timeout(200)
    assert pg.locator(".talk-item").count() == 1
    assert pg.locator(".talk-item--mine").count() == 1
    ctx.close()


def test_review_issue_posted_via_api_when_signed_in(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    pg.goto(f"{server}{SPA_URL}#/review/2001-01-01_Test-Talk")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
    # Edit-sync v2: the "Create Issue" button is data-gh-hide, so it is hidden
    # while signed in (auto-sync replaces the manual flows). The signed-in issue
    # API path still exists — invoke it directly rather than clicking the button.
    assert not pg.locator("#view-review .btn--issue").is_visible()
    pg.evaluate("SPA.createReviewIssue()")
    pg.wait_for_function("() => window.__opened.length > 0", timeout=10000)
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/issues")]
    assert posts and posts[0]["body"]["title"].startswith("Translation review:")
    assert posts[0]["body"]["labels"] == ["review:pending"]
    # The prefilled /issues/new page was NOT opened — the API path was taken.
    assert pg.evaluate("window.__opened[0]") == "https://github.com/sy-tools/sy-subtitles/issues/77"
    ctx.close()


def test_signed_out_shows_none_of_the_new_ui(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".talk-item", timeout=10000)
    assert pg.locator(".take-review-btn").count() == 0
    assert pg.locator(".stat-card[data-filter='mine']").count() == 0
    pg.goto(f"{server}{SPA_URL}#/review/2001-01-01_Test-Talk")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
    # The one-button Create-PR control was removed entirely (edit-sync v2).
    assert pg.locator("#btn-create-pr").count() == 0
    # The classic editor flow stays: signed-out users see the editor button.
    assert pg.locator("#btn-review-editor").is_visible()
    assert not calls, "no write API calls may happen signed out"
    ctx.close()


def test_take_for_review_failure_recovers_the_button(server, browser):
    """A failed write must not leave a dead disabled button: the card stays
    claimable and the toast names the actionable problem (app not installed)
    instead of echoing the opaque API message."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    pg.route(
        "**/api.github.com/repos/**/issues/42/assignees",
        lambda r: r.fulfill(
            status=403,
            content_type="application/json",
            body=json.dumps({"message": "Resource not accessible by integration"}),
        ),
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")
    pg.wait_for_function("() => document.getElementById('toast').classList.contains('show')", timeout=5000)
    assert "GitHub App" in pg.locator("#toast").text_content()
    pg.wait_for_function(
        "() => document.querySelector('.take-review-btn') && !document.querySelector('.take-review-btn').disabled",
        timeout=5000,
    )
    ctx.close()


def test_take_for_review_ignored_by_github_is_not_reported_as_taken(server, browser):
    """GitHub answers 201 Created to an assignment it dropped, with the
    reviewer missing from the issue's assignees: the claim did not happen."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    pg.route(
        "**/api.github.com/repos/**/issues/42/assignees",
        lambda r: r.fulfill(
            status=201, content_type="application/json", body=json.dumps({"number": 42, "assignees": []})
        ),
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")
    pg.wait_for_function("() => document.getElementById('toast').classList.contains('show')", timeout=5000)
    assert pg.locator("#toast").text_content() == pg.evaluate("t('review.take_ignored').plainText()")
    assert pg.evaluate("reviewStatus.talks['2001-01-01_Test-Talk'].reviewer") is None
    pg.wait_for_function(
        "() => document.querySelector('.take-review-btn') && !document.querySelector('.take-review-btn').disabled",
        timeout=5000,
    )
    ctx.close()


SHORT_CLAIM_DEADLINE = "window.__SY_CLAIM_TIMEOUT_MS = 400;"
TAKE_BUTTON_IS_FREE = (
    "() => document.querySelector('.take-review-btn') && !document.querySelector('.take-review-btn').disabled"
)
REVIEW_ISSUES_LIST = "**/api.github.com/repos/**/issues?labels=talk-review*"


def _wait_for_timeout_toast(pg):
    pg.wait_for_function(
        "() => document.getElementById('toast').classList.contains('show')"
        " && document.getElementById('toast').textContent === t('review.take_timeout').plainText()",
        timeout=5000,
    )


def _never_answer(seen):
    def hold(route):
        seen.append({"method": route.request.method, "url": route.request.url})

    return hold


def test_take_for_review_gives_up_on_an_assignment_github_never_answers(server, browser):
    posts = []
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.add_init_script(SHORT_CLAIM_DEADLINE)
    pg.route("**/api.github.com/repos/**/issues/42/assignees", _never_answer(posts))
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")

    _wait_for_timeout_toast(pg)
    pg.wait_for_function(TAKE_BUTTON_IS_FREE, timeout=5000)
    assert len(posts) == 1
    assert pg.evaluate("Object.keys(claimsInFlight)") == []
    assert (
        pg.evaluate("reviewStatus.talks['2001-01-01_Test-Talk']")
        == REVIEW_STATUS_UNASSIGNED["talks"]["2001-01-01_Test-Talk"]
    ), "an unanswered assignment is not a claim"
    assert pg.evaluate("Object.keys(reviewClaims)") == []
    ctx.close()


def test_take_for_review_gives_up_on_an_issue_list_github_never_answers(server, browser):
    calls, lists = [], []
    ctx, pg = _page(browser, calls, {"version": 1, "talks": {}})
    pg.add_init_script(EXPERT_ALL + SHORT_CLAIM_DEADLINE)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    assert pg.evaluate("refreshLiveReviewStatus()")["ok"], "the live-status reads of the same endpoint are over"
    pg.route(REVIEW_ISSUES_LIST, _never_answer(lists))
    pg.click(".take-review-btn")

    _wait_for_timeout_toast(pg)
    pg.wait_for_function(TAKE_BUTTON_IS_FREE, timeout=5000)
    assert pg.evaluate("Object.keys(claimsInFlight)") == []
    assert len(lists) == 1
    assert not [c for c in calls if c["method"] == "POST"], "nothing is created on an unanswered duplicate check"
    ctx.close()


def test_a_retry_after_a_create_that_timed_out_claims_the_issue_github_did_create(server, browser):
    """No answer to POST /issues says nothing about whether the issue exists.
    Here it does: the retry has to find it, not file the talk's second one."""
    github = {"issues": []}
    posts = []
    ctx, pg = _page(browser, [], {"version": 1, "talks": {}})
    pg.add_init_script(EXPERT_ALL + SHORT_CLAIM_DEADLINE)
    pg.route(
        REVIEW_ISSUES_LIST,
        lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(github["issues"])),
    )

    def create_but_never_answer(route):
        req = route.request
        posts.append({"url": req.url, "body": json.loads(req.post_data)})
        github["issues"] = [
            {
                "number": 77,
                "title": json.loads(req.post_data)["title"],
                "state": "open",
                "updated_at": "2026-11-19T10:00:00Z",
            }
        ]

    def assign(route):
        posts.append({"url": route.request.url, "body": json.loads(route.request.post_data)})
        route.fulfill(
            status=201,
            content_type="application/json",
            body=json.dumps({"number": 77, "assignees": [{"login": "tester"}]}),
        )

    pg.route("**/api.github.com/repos/**/issues", create_but_never_answer)
    pg.route("**/api.github.com/repos/**/issues/77/assignees", assign)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".take-review-btn", timeout=10000)
    pg.click(".take-review-btn")

    _wait_for_timeout_toast(pg)
    pg.wait_for_function(TAKE_BUTTON_IS_FREE, timeout=5000)
    assert [p["url"].rsplit("/repos/sy-tools/sy-subtitles", 1)[1] for p in posts] == ["/issues"]
    assert pg.evaluate("Object.keys(reviewClaims)") == []

    pg.click(".take-review-btn")
    pg.wait_for_function(
        "() => reviewStatus.talks['2001-01-01_Test-Talk'] && reviewStatus.talks['2001-01-01_Test-Talk'].reviewer === 'tester'",
        timeout=5000,
    )
    assert [p["url"].rsplit("/repos/sy-tools/sy-subtitles", 1)[1] for p in posts] == [
        "/issues",
        "/issues/77/assignees",
    ], "the retry claims the issue the timed-out request created; it does not create another"
    assert pg.evaluate("reviewStatus.talks['2001-01-01_Test-Talk'].issue_number") == 77
    ctx.close()


def test_signed_in_review_hides_editor_and_has_no_create_pr(server, browser):
    """Edit-sync v2: signed in, background auto-sync replaces the manual flows.
    The Open-in-GitHub-Editor button is data-gh-hide (present but hidden), and
    there is no Create-PR button at all."""
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.goto(f"{server}{SPA_URL}#/review/2001-01-01_Test-Talk")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk').length > 0", timeout=10000)
    assert pg.locator("#btn-create-pr").count() == 0
    assert pg.locator("#btn-review-editor").count() == 1
    assert not pg.locator("#btn-review-editor").is_visible()
    ctx.close()


def _open_preview_in_edit_mode(pg, server):
    pg.goto(f"{server}{SPA_URL}#/preview/2001-01-01_Test-Talk/Test-Video")
    pg.wait_for_selector("#mock-player", state="visible", timeout=10000)
    pg.click(".preview-mode-toggle [data-mode='edit']")


def test_signed_in_preview_hides_editor_and_has_no_pr_button(server, browser):
    """Edit-sync v2: signed in, the preview's editor button is hidden (edit
    mode, signed in) and the removed Create-PR control is absent."""
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _open_preview_in_edit_mode(pg, server)
    assert pg.locator("#btn-preview-pr").count() == 0
    assert pg.locator("#btn-preview-editor").count() == 1
    assert not pg.locator("#btn-preview-editor").is_visible()
    # Marker mode also keeps the editor hidden; still no PR button.
    pg.click(".preview-mode-toggle [data-mode='marker']")
    assert pg.locator("#btn-preview-pr").count() == 0
    assert not pg.locator("#btn-preview-editor").is_visible()
    ctx.close()


def test_signed_out_preview_keeps_editor_button(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, signed_in=False)
    _open_preview_in_edit_mode(pg, server)
    assert pg.locator("#btn-preview-editor").is_visible()
    # The one-button preview PR control was removed entirely (edit-sync v2).
    assert pg.locator("#btn-preview-pr").count() == 0
    assert not calls, "no write API calls may happen signed out"
    ctx.close()


def test_add_talk_creates_pr_when_signed_in(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    graphql = []

    def automerge(route):
        body = json.loads(route.request.post_data)
        if "enablePullRequestAutoMerge" not in body["query"]:
            route.fallback()  # the index's own meta.yaml batch reads
            return
        graphql.append(body)
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"data": {}}))

    pg.route("**/api.github.com/graphql", automerge)
    payload = json.dumps({"t": "Brand New Talk", "d": "2002-02-02", "u": "https://www.amruta.org/talk/"})
    pg.goto(f"{server}{SPA_URL}#/add?data={payload}", referer="https://www.amruta.org/")
    pg.wait_for_selector("#add-form", state="visible", timeout=10000)
    pg.click("#add-form button[type='submit']")
    pg.wait_for_function("() => location.hash === '#/add/progress/2002-02-02_Brand-New-Talk/9'", timeout=10000)

    put = next(c for c in calls if c["method"] == "PUT")
    assert put["url"].split("?")[0].endswith("/contents/talks/2002-02-02_Brand-New-Talk/meta.yaml")
    committed = base64.b64decode(put["body"]["content"]).decode("utf-8")
    assert "Brand New Talk" in committed
    # Auto-merge is on from the start; the mark keeps the gate red until setup.
    assert "new_talk_setup: pending" in committed
    assert [g["variables"] for g in graphql] == [{"id": "PR_9", "method": "SQUASH"}]
    refs = next(c for c in calls if c["url"].endswith("/git/refs"))
    assert refs["body"]["ref"].startswith("refs/heads/add-talk/2002-02-02_Brand-New-Talk--tester--")
    pr = next(c for c in calls if c["method"] == "POST" and c["url"].endswith("/pulls"))
    assert f"({server}/?q=2002-02-02_Brand-New-Talk&f=all)" in pr["body"]["body"]
    ctx.close()


AMRUTA_PAGE = "https://www.amruta.org/2001/01/01/test-talk-london-2001/"


def test_add_talk_refuses_a_page_that_already_has_a_talk(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_META + f"amruta_url: {AMRUTA_PAGE}\n"),
    )
    same_page = "http://amruta.org/uk/2001/01/01/Test-Talk-London-2001/?lang=uk"
    payload = json.dumps({"t": "Another Title For It", "d": "2001-01-01", "u": same_page})
    pg.goto(f"{server}{SPA_URL}#/add?data={payload}", referer="https://www.amruta.org/")
    pg.wait_for_selector("#add-duplicate", state="visible", timeout=10000)

    link = pg.locator("#add-duplicate a")
    assert "Test Talk: Subtitle Preview" in link.text_content()
    assert link.get_attribute("href").endswith("?q=2001-01-01_Test-Talk&f=all")
    assert pg.locator("#add-submit").is_disabled()
    pg.evaluate("SPA.submitAddTalk()")
    assert not [c for c in calls if c["method"] == "PUT"]

    pg.fill("#add-url", "https://www.amruta.org/2002/02/02/a-page-with-no-talk/")
    pg.wait_for_selector("#add-duplicate", state="hidden", timeout=5000)
    assert pg.locator("#add-submit").is_enabled()
    ctx.close()


@pytest.mark.parametrize("index_answer", [200, 500])
def test_add_talk_waits_for_the_index_before_it_can_submit(server, browser, index_answer):
    calls, held = [], []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    pg.route("**/api.github.com/repos/**/git/trees/**", lambda r: held.append(r))
    payload = json.dumps({"t": "Brand New Talk", "d": "2002-02-02", "u": "https://www.amruta.org/2002/02/02/new/"})
    pg.goto(f"{server}{SPA_URL}#/add?data={payload}", referer="https://www.amruta.org/")
    pg.wait_for_selector("#add-form", state="visible", timeout=10000)
    pg.wait_for_function("() => document.getElementById('add-preview').textContent.includes('Brand New Talk')")

    assert pg.locator("#add-submit").is_disabled()
    assert held, "the add form must ask for the index"
    held[0].fulfill(status=index_answer, content_type="application/json", body=json.dumps(MOCK_TREE))
    pg.wait_for_function("() => !document.getElementById('add-submit').disabled", timeout=10000)
    ctx.close()


# ============================================================
# "My work" mine-filter extension (assigned + my PRs/issues)
# ============================================================


def _my_work_rows_route(pg, rows, calls=None):
    def handle(route):
        if calls is not None:
            calls.append(route.request.url)
        route.fulfill(status=200, content_type="application/json", body=json.dumps(rows))

    pg.route("**/api.github.com/repos/**/issues?creator=*", handle)


def _mine_chip_num(pg):
    return pg.locator(".stat-card[data-filter='mine'] .num").text_content()


def test_mine_filter_groups_started_work_with_separator(server, browser):
    # 2001 assigned to tester; 2002 has tester's open sync PR (not assigned).
    review_status = {
        "version": 1,
        "talks": {
            "2001-01-01_Test-Talk": {"status": "in-progress", "reviewer": "tester", "issue_number": 42},
        },
    }
    ctx, pg = _page(browser, [], review_status, tree=TWO_TALK_TREE)
    _my_work_rows_route(
        pg,
        [
            {
                "number": 101,
                "title": f"Edit sync: {SECOND_TALK} (tester)",
                "state": "open",
                "html_url": "https://github.com/sy-tools/sy-subtitles/pull/101",
                "pull_request": {"merged_at": None},
            },
            # Merged PR on the assigned talk: invisible in normal mode
            # (active-only), a --merged badge in expert mode.
            {
                "number": 90,
                "title": "Edit sync: 2001-01-01_Test-Talk (tester)",
                "state": "closed",
                "html_url": "https://github.com/sy-tools/sy-subtitles/pull/90",
                "pull_request": {"merged_at": "2026-07-01T00:00:00Z"},
            },
            # Draft PR on the assigned talk: a dashed --draft badge in expert.
            {
                "number": 102,
                "title": "Edit sync: 2001-01-01_Test-Talk (tester)",
                "state": "open",
                "draft": True,
                "html_url": "https://github.com/sy-tools/sy-subtitles/pull/102",
                "pull_request": {"merged_at": None},
            },
        ],
    )
    pg.goto(f"{server}{SPA_URL}")
    # The creator query resolves async after first render — wait for the union count.
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\")"
        " && document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent === '2'",
        timeout=10000,
    )
    pg.click(".stat-card[data-filter='mine']")
    pg.wait_for_selector(".talk-sep", timeout=5000)
    items = pg.locator("#index-content .talk-item, #index-content .talk-sep")
    # Order: assigned card, separator, started card.
    assert items.count() == 3
    assert "talk-sep" in items.nth(1).get_attribute("class")
    # Normal mode renders no badges.
    assert pg.locator(".work-badge").count() == 0
    # Expert mode: the separator still splits the mine list, and badges
    # carry state-specific classes + GitHub links (open and merged here;
    # the closed state is covered by the expert-badges test).
    pg.evaluate("SPA.toggleExpert()")
    pg.click(".stat-card[data-filter='mine']")
    pg.wait_for_selector(".talk-sep", timeout=5000)
    expert_items = pg.locator("#index-content .talk-item, #index-content .talk-sep")
    assert expert_items.count() == 3
    assert "talk-sep" in expert_items.nth(1).get_attribute("class")
    open_badge = pg.wait_for_selector(".work-badge--open", timeout=5000)
    assert open_badge.get_attribute("href").endswith("/pull/101")
    merged_badge = pg.locator(".work-badge--merged")
    assert merged_badge.get_attribute("href").endswith("/pull/90")
    assert merged_badge.text_content().strip() == "PR #90"
    draft_badge = pg.locator(".work-badge--draft")
    assert draft_badge.get_attribute("href").endswith("/pull/102")
    ctx.close()


def test_expert_mode_shows_badges_and_counts_closed_items(server, browser):
    # Only work item = a CLOSED marker issue on 2002: invisible in normal
    # mode, counted + badged in expert mode.
    review_status = {"version": 1, "talks": {}}
    creator_calls = []
    ctx, pg = _page(browser, [], review_status, tree=TWO_TALK_TREE)
    _my_work_rows_route(
        pg,
        [
            {
                "number": 55,
                "title": f"Markers: {SECOND_TALK} / Test-Video",
                "state": "closed",
                "html_url": "https://github.com/sy-tools/sy-subtitles/issues/55",
            },
            # Closed-UNMERGED PR (teardown noise): excluded even in expert.
            {
                "number": 40,
                "title": f"Edit sync: {SECOND_TALK} (tester)",
                "state": "closed",
                "html_url": "https://github.com/sy-tools/sy-subtitles/pull/40",
                "pull_request": {"merged_at": None},
            },
        ],
        calls=creator_calls,
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='mine']", timeout=10000)
    assert _mine_chip_num(pg) == "0"
    pg.evaluate("SPA.toggleExpert()")
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent === '1'",
        timeout=5000,
    )
    # Badges show on any filter in expert mode — visible before entering 'mine'.
    pg.wait_for_selector(".work-badge--closed", timeout=5000)
    pg.click(".stat-card[data-filter='mine']")
    badge = pg.wait_for_selector(".work-badge--closed", timeout=5000)
    assert badge.get_attribute("href").endswith("/issues/55")
    assert badge.text_content().strip() == "#55"
    # The closed-unmerged PR #40 renders no badge at all (excluded as noise).
    assert pg.locator(".work-badge").count() == 1
    # The expert toggle filters cached data at read time — no refetch.
    assert len(creator_calls) == 1
    ctx.close()


def test_mine_excludes_approved_talks_in_normal_mode(server, browser):
    # 2002 is approved but has tester's OPEN PR: hidden in normal mode,
    # shown in expert mode (spec decision).
    review_status = {
        "version": 1,
        "talks": {
            SECOND_TALK: {"status": "approved", "reviewer": "someone-else", "issue_number": 43},
        },
    }
    ctx, pg = _page(browser, [], review_status, tree=TWO_TALK_TREE)
    _my_work_rows_route(
        pg,
        [
            {
                "number": 101,
                "title": f"Edit sync: {SECOND_TALK} (tester)",
                "state": "open",
                "html_url": "https://github.com/sy-tools/sy-subtitles/pull/101",
                "pull_request": {"merged_at": None},
            },
        ],
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='mine']", timeout=10000)
    # Give the async creator fetch time to land, then assert it stayed 0.
    pg.wait_for_timeout(1500)
    assert _mine_chip_num(pg) == "0"
    pg.evaluate("SPA.toggleExpert()")
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent === '1'",
        timeout=5000,
    )
    ctx.close()


def test_read_only_session_never_fires_the_creator_query(server, browser):
    # A signed-in session WITHOUT repo write access is functionally signed
    # out: no mine chip, and the my-work query must not fire at all.
    creator_calls = []
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _my_work_rows_route(pg, [], calls=creator_calls)
    # Degraded state: cached no-write flag + a probe that confirms it.
    pg.route(
        "**/api.github.com/repos/sy-tools/sy-subtitles",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"permissions": {"push": False, "pull": True}}),
        ),
    )
    pg.add_init_script("localStorage.setItem('sy_gh_no_write', '1');")
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card", timeout=10000)
    assert pg.locator(".stat-card[data-filter='mine']").count() == 0
    pg.wait_for_timeout(800)
    assert creator_calls == []
    ctx.close()


def test_my_work_fetch_failure_falls_back_to_assigned_only(server, browser):
    review_status = {
        "version": 1,
        "talks": {
            "2001-01-01_Test-Talk": {"status": "in-progress", "reviewer": "tester", "issue_number": 42},
        },
    }
    ctx, pg = _page(browser, [], review_status)
    pg.route(
        "**/api.github.com/repos/**/issues?creator=*",
        lambda r: r.fulfill(status=500, content_type="application/json", body="{}"),
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_function(
        "() => document.querySelector(\".stat-card[data-filter='mine'] .num\")"
        " && document.querySelector(\".stat-card[data-filter='mine'] .num\").textContent === '1'",
        timeout=10000,
    )
    ctx.close()


def test_review_issue_i_created_for_someone_elses_review_is_not_my_work(server, browser):
    # Live bug: the user CREATED "Review: <talk>" (take-for-review does that),
    # the review was then taken over by another person. The talk must NOT
    # land in "work I started" — creating the tracking issue is not doing
    # the work; assignment (the reviewer field) is the only review signal.
    review_status = {
        "version": 1,
        "talks": {
            SECOND_TALK: {"status": "in-progress", "reviewer": "someone-else", "issue_number": 2},
        },
    }
    ctx, pg = _page(browser, [], review_status, tree=TWO_TALK_TREE)
    _my_work_rows_route(
        pg,
        [
            {
                "number": 2,
                "title": f"Review: {SECOND_TALK}",
                "state": "open",
                "html_url": "https://github.com/sy-tools/sy-subtitles/issues/2",
            },
        ],
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='mine']", timeout=10000)
    pg.wait_for_timeout(1500)  # let the async creator fetch land
    assert _mine_chip_num(pg) == "0"
    ctx.close()


PIPELINE_YML = (Path(__file__).parent.parent / ".github" / "workflows" / "subtitle-pipeline.yml").read_text()
RUN_URL = "https://github.com/sy-tools/sy-subtitles/actions/runs/555"


def _wire_pipeline(pg, calls, runs):
    """The real workflow file behind the contents API, plus the Actions endpoints."""
    pg.route(
        "**/api.github.com/repos/**/contents/.github/workflows/subtitle-pipeline.yml*",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"encoding": "base64", "content": base64.b64encode(PIPELINE_YML.encode()).decode()}),
        ),
    )
    pg.route(
        "**/api.github.com/repos/**/actions/workflows/subtitle-pipeline.yml/runs*",
        lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"workflow_runs": runs})),
    )
    pg.route(
        "**/api.github.com/repos/**/actions/workflows/subtitle-pipeline.yml/dispatches",
        _record(calls)(200, {"workflow_run_id": 555, "html_url": RUN_URL, "run_url": "u"}),
    )


def test_expert_pipeline_button_dispatches_from_a_form_drawn_from_the_workflow(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    _wire_pipeline(pg, calls, runs=[])
    pg.add_init_script(EXPERT_ALL)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".pipe-run-btn", timeout=10000)
    pg.click(".pipe-run-btn")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    names = pg.eval_on_selector_all(".sy-modal [data-pipe-input]", "els => els.map(e => e.dataset.pipeInput)")
    dispatch_inputs = yaml.safe_load(PIPELINE_YML)[True]["workflow_dispatch"]["inputs"]
    assert names == [name for name in dispatch_inputs if name != "talk_id"]
    other_model = dispatch_inputs["model"]["options"][1]
    pg.select_option(".sy-modal [data-pipe-input='model']", other_model)
    pg.uncheck(".sy-modal [data-pipe-input='translate']")
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(".pipe-run.pipe-run--queued", timeout=5000)
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/dispatches")]
    assert len(posts) == 1
    assert posts[0]["body"]["ref"] == "main"
    sent = posts[0]["body"]["inputs"]
    assert sent["talk_id"] == "2001-01-01_Test-Talk"
    assert sent["model"] == other_model
    assert sent["translate"] == "false" and sent["whisper"] == "true"
    assert sent["review_issue"] == "true"
    assert pg.get_attribute(".pipe-run", "href") == RUN_URL
    ctx.close()


def test_expert_pipeline_button_refuses_a_talk_that_is_already_running(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    running = {
        "id": 9,
        "status": "in_progress",
        "conclusion": None,
        "html_url": RUN_URL,
        "display_title": "2001-01-01_Test-Talk | whisper translate review build",
    }
    _wire_pipeline(pg, calls, runs=[running])
    pg.add_init_script(EXPERT_ALL)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".pipe-run.pipe-run--running", timeout=10000)
    pg.click(".pipe-run-btn")
    pg.wait_for_timeout(500)
    assert pg.locator(".sy-modal .pipe-form").count() == 0
    assert not [c for c in calls if c["url"].endswith("/dispatches")]
    ctx.close()


def test_signed_out_expert_pipeline_button_still_opens_the_actions_page(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.add_init_script(EXPERT_ALL)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector("a.expert-btn", timeout=10000)
    assert pg.get_attribute("a.expert-btn", "href").endswith("/actions/workflows/subtitle-pipeline.yml")
    assert pg.locator(".pipe-run-btn").count() == 0
    ctx.close()


def test_pipeline_run_chip_leaves_with_expert_mode(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    running = {
        "id": 9,
        "status": "in_progress",
        "conclusion": None,
        "html_url": RUN_URL,
        "display_title": "2001-01-01_Test-Talk | build",
    }
    _wire_pipeline(pg, calls, runs=[running])
    pg.add_init_script(EXPERT_ALL)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".pipe-run--running", timeout=10000)
    pg.evaluate("SPA.toggleExpert()")
    pg.wait_for_timeout(300)
    assert pg.locator(".pipe-run:visible").count() == 0
    ctx.close()


def test_pipeline_run_polling_survives_a_failed_list(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    running = {
        "id": 9,
        "status": "in_progress",
        "conclusion": None,
        "html_url": RUN_URL,
        "display_title": "2001-01-01_Test-Talk | build",
    }
    done = {**running, "status": "completed", "conclusion": "success"}
    replies = iter([(200, [running]), (502, None)])

    def runs(route):
        status, body = next(replies, (200, [done]))
        route.fulfill(
            status=status,
            content_type="application/json",
            body=json.dumps({"workflow_runs": body} if body is not None else {"message": "bad gateway"}),
        )

    _wire_pipeline(pg, calls, runs=[])
    pg.route("**/api.github.com/repos/**/actions/workflows/subtitle-pipeline.yml/runs*", runs)
    pg.add_init_script(EXPERT_ALL + "window.__SY_PIPELINE_POLL_MS = 200;")
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".pipe-run--success", timeout=10000)
    ctx.close()


def test_a_card_start_answered_without_a_run_id_is_not_taken_for_the_talks_last_run(server, browser):
    """GitHub may answer a dispatch with 204 and no run; a run of the talk that failed seconds ago is not the new one."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    just_now = (datetime.datetime.now(datetime.UTC) - datetime.timedelta(seconds=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    failed = {
        "id": 9,
        "status": "completed",
        "conclusion": "failure",
        "html_url": RUN_URL,
        "created_at": just_now,
        "display_title": "2001-01-01_Test-Talk | build",
    }
    _wire_pipeline(pg, calls, runs=[failed])
    pg.route(
        "**/api.github.com/repos/**/actions/workflows/subtitle-pipeline.yml/dispatches",
        lambda r: (calls.append({"method": "POST", "url": r.request.url}), r.fulfill(status=204, body=""))[1],
    )
    pg.add_init_script(EXPERT_ALL + "window.__SY_PIPELINE_POLL_MS = 200;")
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".pipe-run.pipe-run--failure", timeout=10000)
    pg.click(".pipe-run-btn")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(".pipe-run.pipe-run--queued", timeout=5000)
    pg.wait_for_timeout(1000)
    assert pg.locator(".pipe-run.pipe-run--queued").count() == 1, "the cards' poll kept the new run"
    ctx.close()


CARD_RUNS = re.compile(r"/actions/workflows/subtitle-pipeline\.yml/runs")


def _card_view(browser, server, calls, runs, init=""):
    """The index in expert mode, its first read of the runs answered."""
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    _wire_pipeline(pg, calls, runs=runs)
    pg.add_init_script(EXPERT_ALL + init)
    with pg.expect_response(CARD_RUNS):
        pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".pipe-run-btn", timeout=10000)
    return ctx, pg


def _hold_runs(pg):
    held = []
    pg.route(CARD_RUNS, lambda route: held.append(route))
    return held


def _answer_runs(held, runs):
    for route in held:
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"workflow_runs": runs}))
    held.clear()


def test_a_card_start_stays_busy_through_a_re_render_and_opens_one_dialog(server, browser):
    ctx, pg = _card_view(browser, server, [], runs=[])
    held = _hold_runs(pg)
    pg.click(".pipe-run-btn")
    busy = ".pipe-run-btn.btn--busy[aria-disabled='true'][aria-busy='true']:not([disabled])"
    pg.wait_for_selector(busy, timeout=5000)
    pg.evaluate("document.querySelector('.pipe-run-btn').__old = true")
    pg.fill("#search-input", "Test")
    pg.wait_for_function(
        "() => !!document.querySelector('.pipe-run-btn') && !document.querySelector('.pipe-run-btn').__old"
    )
    assert pg.locator(".pipe-run-btn").count() == 1
    assert pg.locator(busy).count() == 1, "the card drawn by the keystroke shows the start under way"
    _answer_runs(held, [])
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    assert pg.locator(".sy-modal").count() == 1
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_selector(".pipe-run-btn:not(.btn--busy):not([aria-disabled]):not([aria-busy])", timeout=5000)
    ctx.close()


def test_a_card_start_answered_after_the_index_was_left_opens_no_dialog(server, browser):
    ctx, pg = _card_view(browser, server, [], runs=[])
    held = _hold_runs(pg)
    pg.click(".pipe-run-btn")
    pg.wait_for_selector(".pipe-run-btn[aria-busy='true']", timeout=5000)
    pg.evaluate("location.hash = '#/add'")
    pg.wait_for_timeout(300)
    _answer_runs(held, [])
    pg.wait_for_timeout(1000)
    assert pg.locator(".sy-modal").count() == 0
    ctx.close()


def test_a_card_start_refused_on_a_run_it_had_not_seen_shows_that_run(server, browser):
    ctx, pg = _card_view(browser, server, [], runs=[])
    assert pg.locator(".pipe-run").count() == 0
    held = _hold_runs(pg)
    pg.click(".pipe-run-btn")
    pg.wait_for_selector(".pipe-run-btn[aria-busy='true']", timeout=5000)
    running = {
        "id": 9,
        "status": "in_progress",
        "conclusion": None,
        "html_url": RUN_URL,
        "display_title": "2001-01-01_Test-Talk | build",
    }
    _answer_runs(held, [running])
    pg.wait_for_selector(".pipe-run.pipe-run--running", timeout=5000)
    assert pg.locator(".sy-modal").count() == 0
    ctx.close()


def test_a_card_chip_follows_the_run_it_started(server, browser):
    calls = []
    runs = []
    ctx, pg = _card_view(browser, server, calls, runs=runs, init="window.__SY_PIPELINE_POLL_MS = 200;")
    pg.click(".pipe-run-btn")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(".pipe-run.pipe-run--queued", timeout=5000)
    runs.append(
        {
            "id": 555,
            "status": "completed",
            "conclusion": "success",
            "html_url": RUN_URL,
            "created_at": "2099-01-01T00:00:00Z",
            "display_title": "2001-01-01_Test-Talk | build",
        }
    )
    pg.wait_for_selector(".pipe-run.pipe-run--success", timeout=5000)
    ctx.close()


def test_a_start_that_ends_leaves_the_focus_in_another_open_dialog(server, browser):
    ctx, pg = _card_view(browser, server, [], runs=[])
    held = _hold_runs(pg)
    pg.focus(".pipe-run-btn")
    pg.keyboard.press("Enter")
    pg.wait_for_selector(".pipe-run-btn.btn--busy", timeout=5000)
    pg.evaluate("() => { SPA.confirm({ title: 'other', body: '<input id=\"other-input\">' }); }")
    pg.wait_for_selector("#other-input", timeout=5000)
    # SPA.confirm focuses its own button on a timer; focusing the input before it fires loses the focus to it.
    pg.wait_for_function(
        "() => document.activeElement && document.activeElement.closest('.sy-modal')"
        " && document.activeElement.closest('.sy-modal').contains(document.getElementById('other-input'))"
    )
    pg.focus("#other-input")
    pg.keyboard.type("abc")
    for route in held:
        route.abort()
    held.clear()
    pg.wait_for_selector(".pipe-run-btn:not(.btn--busy)", timeout=5000)
    pg.wait_for_timeout(200)
    assert pg.evaluate("document.activeElement.id") == "other-input"
    ctx.close()


def test_a_start_that_ends_does_not_scroll_the_page_back_to_its_button(server, browser):
    ctx, pg = _card_view(browser, server, [], runs=[])
    pg.evaluate(
        "() => { const s = document.createElement('div'); s.id = 'spacer'; s.style.height = '4000px';"
        " s.textContent = 'x'; document.body.appendChild(s); }"
    )
    held = _hold_runs(pg)
    pg.click(".pipe-run-btn")
    pg.wait_for_selector(".pipe-run-btn.btn--busy", timeout=5000)
    pg.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    pg.click("#spacer")
    y_before = pg.evaluate("window.scrollY")
    for route in held:
        route.abort()
    held.clear()
    pg.wait_for_selector(".pipe-run-btn:not(.btn--busy)", timeout=5000)
    pg.wait_for_timeout(200)
    assert pg.evaluate("window.scrollY") == y_before
    assert pg.evaluate("document.activeElement === document.body")
    ctx.close()
