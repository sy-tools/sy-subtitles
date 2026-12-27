"""E2E: the index takes review statuses from the `state` data branch.

The file is read from raw.githubusercontent by branch name, so a page load
spends no API request on it — and the raw CDN may answer with a copy up to
five minutes old. What follows is held here in a browser:

* the data branch is the only place the statuses are read from: no other ref
  is asked when it fails;
* a failed read keeps the statuses this browser already holds, and shows no
  error: an empty set would zero the whole index, and a toast on every load
  would only report an outage the visitor cannot act on;
* an answer older than the statuses this browser already holds — a lagging
  CDN — never replaces them.
"""

import base64
import json
from urllib.parse import urlparse

import pytest

from tests.test_spa_auth_actions_e2e import SPA_URL, _wire, server  # noqa: F401

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
STATE_FILE = "**/raw.githubusercontent.com/*/*/state/review-status.json"
STATUS_CONTENTS_API = "**/api.github.com/repos/**/contents/review-status.json*"


def _statuses(status, updated_at):
    return {
        "version": 1,
        "updated_at": updated_at,
        "talks": {
            TALK: {
                "status": status,
                "reviewer": "IrynaFilSY" if status != "pending" else None,
                "issue_number": 42,
                "updated_at": "2026-07-12T00:00:00Z",
            }
        },
    }


STATUS_ON_ANY_OTHER_REF = _statuses("pending", "2026-11-28T06:11:38.128059+00:00")
PUBLISHED_EARLIER = _statuses("in-progress", "2026-11-28T09:00:00.000000+00:00")
PUBLISHED_LATER = _statuses("approved", "2026-11-28T09:30:00.000000+00:00")


class DataBranch:
    def __init__(self, pg):
        self.http_status = 404
        self.document = None
        self.requests = 0
        pg.route(STATE_FILE, self._answer)

    def holds(self, document):
        self.http_status, self.document = 200, document

    def answers(self, http_status):
        self.http_status, self.document = http_status, None

    def _answer(self, route):
        self.requests += 1
        if self.http_status != 200:
            route.fulfill(status=self.http_status, body="nope")
            return
        route.fulfill(status=200, content_type="application/json", body=json.dumps(self.document))


@pytest.fixture
def anonymous_page(browser):
    ctx = browser.new_context()
    pg = ctx.new_page()
    _wire(pg, [], STATUS_ON_ANY_OTHER_REF)
    yield pg
    ctx.close()


def _open_index(pg, server):  # noqa: F811
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card", timeout=10000)


def _shown_status(pg):
    return pg.evaluate("t => reviewStatus.talks[t].status", TALK)


def _status_file_requests(pg):
    asked = []
    pg.on("request", lambda req: asked.append(req.url) if "review-status.json" in req.url else None)
    return asked


def _toast_shown(pg):
    return pg.evaluate("() => document.getElementById('toast').classList.contains('show')")


def test_index_shows_the_statuses_on_the_data_branch(server, anonymous_page):  # noqa: F811
    data_branch = DataBranch(anonymous_page)
    data_branch.holds(PUBLISHED_EARLIER)

    _open_index(anonymous_page, server)

    assert _shown_status(anonymous_page) == "in-progress"
    assert data_branch.requests == 1


def test_an_anonymous_load_spends_no_api_request_on_statuses(server, anonymous_page):  # noqa: F811
    """An anonymous visitor has 60 API requests an hour, and GitHub counts a
    conditional one answered 304 against them too."""
    api_requests = []
    anonymous_page.on(
        "request",
        lambda req: api_requests.append(req.url) if urlparse(req.url).hostname == "api.github.com" else None,
    )
    DataBranch(anonymous_page).holds(PUBLISHED_EARLIER)

    _open_index(anonymous_page, server)
    anonymous_page.wait_for_timeout(500)

    assert [u for u in api_requests if "review-status" in u or "/state" in u] == []
    assert [u for u in api_requests if "/git/trees/" in u], "the tree listing is the one request a load is allowed"


@pytest.mark.parametrize("http_status", [404, 503])
def test_a_failed_read_asks_no_other_ref(server, anonymous_page, http_status):  # noqa: F811
    asked = _status_file_requests(anonymous_page)
    DataBranch(anonymous_page).answers(http_status)

    _open_index(anonymous_page, server)
    anonymous_page.wait_for_timeout(500)

    assert asked, "the data branch was never read"
    assert all("/state/review-status.json" in url for url in asked), asked


def test_a_first_visit_during_an_outage_lists_the_talks_without_statuses(server, anonymous_page):  # noqa: F811
    DataBranch(anonymous_page).answers(503)

    _open_index(anonymous_page, server)

    assert anonymous_page.evaluate("() => manifest.talks.map(t => t.id)") == [TALK]
    assert anonymous_page.evaluate("() => reviewStatus.talks") == {}
    assert not _toast_shown(anonymous_page)


def test_a_lagging_cdn_answer_does_not_roll_statuses_back(server, anonymous_page):  # noqa: F811
    data_branch = DataBranch(anonymous_page)
    data_branch.holds(PUBLISHED_LATER)
    _open_index(anonymous_page, server)
    assert _shown_status(anonymous_page) == "approved"

    data_branch.holds(PUBLISHED_EARLIER)
    anonymous_page.reload()
    anonymous_page.wait_for_selector(".stat-card", timeout=10000)

    assert _shown_status(anonymous_page) == "approved"


def test_an_outage_of_the_data_branch_keeps_the_statuses_already_read(server, anonymous_page):  # noqa: F811
    data_branch = DataBranch(anonymous_page)
    data_branch.holds(PUBLISHED_LATER)
    _open_index(anonymous_page, server)

    data_branch.answers(503)
    anonymous_page.reload()
    anonymous_page.wait_for_selector(".stat-card", timeout=10000)

    assert _shown_status(anonymous_page) == "approved"
    assert not _toast_shown(anonymous_page)


def test_a_later_publication_replaces_what_the_browser_holds(server, anonymous_page):  # noqa: F811
    data_branch = DataBranch(anonymous_page)
    data_branch.holds(PUBLISHED_EARLIER)
    _open_index(anonymous_page, server)

    data_branch.holds(PUBLISHED_LATER)
    anonymous_page.reload()
    anonymous_page.wait_for_selector(".stat-card", timeout=10000)

    assert _shown_status(anonymous_page) == "approved"


def test_refresh_button_rereads_the_data_branch(server, anonymous_page):  # noqa: F811
    data_branch = DataBranch(anonymous_page)
    data_branch.holds(PUBLISHED_EARLIER)
    _open_index(anonymous_page, server)

    data_branch.holds(PUBLISHED_LATER)
    anonymous_page.evaluate("() => SPA.refreshManifest()")
    anonymous_page.wait_for_function("t => reviewStatus.talks[t].status === 'approved'", arg=TALK, timeout=5000)


def test_operator_poll_reads_the_data_branch_through_the_api_when_signed_in(server, browser):  # noqa: F811
    """The poll waits on a bot that has just written: the raw CDN could keep
    its answer back for five minutes, the API cannot."""
    ctx = browser.new_context()
    pg = ctx.new_page()
    _wire(pg, [], STATUS_ON_ANY_OTHER_REF)
    pg.add_init_script(
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'}));"
    )
    DataBranch(pg).holds(PUBLISHED_EARLIER)
    asked_refs = []

    def contents(route):
        asked_refs.append(route.request.url.split("ref=")[1])
        encoded = base64.b64encode(json.dumps(PUBLISHED_LATER).encode()).decode()
        route.fulfill(
            status=200, content_type="application/json", body=json.dumps({"content": encoded, "sha": "blob1"})
        )

    pg.route(STATUS_CONTENTS_API, contents)
    _open_index(pg, server)

    fetched = pg.evaluate("t => fetchFreshReviewStatus().then(d => d.talks[t].status)", TALK)

    assert fetched == "approved"
    assert asked_refs == ["state"]
    ctx.close()


def test_operator_poll_asks_no_other_ref_when_the_data_branch_is_missing(server, browser):  # noqa: F811
    ctx = browser.new_context()
    pg = ctx.new_page()
    _wire(pg, [], STATUS_ON_ANY_OTHER_REF)
    pg.add_init_script(
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'}));"
    )
    DataBranch(pg).holds(PUBLISHED_EARLIER)
    asked_refs = []

    def contents(route):
        ref = route.request.url.split("ref=")[1]
        asked_refs.append(ref)
        if ref == "state":
            route.fulfill(status=404, content_type="application/json", body=json.dumps({"message": "Not Found"}))
            return
        encoded = base64.b64encode(json.dumps(STATUS_ON_ANY_OTHER_REF).encode()).decode()
        route.fulfill(
            status=200, content_type="application/json", body=json.dumps({"content": encoded, "sha": "blob0"})
        )

    pg.route(STATUS_CONTENTS_API, contents)
    _open_index(pg, server)

    outcome = pg.evaluate("() => fetchFreshReviewStatus().then(() => 'resolved', e => 'rejected: ' + e.message)")

    assert outcome.startswith("rejected"), outcome
    assert asked_refs == ["state"]
    ctx.close()
