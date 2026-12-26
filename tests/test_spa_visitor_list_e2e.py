"""The talk list from the files a deploy leaves beside the page
(tools/visitor_list.py): what a first visit opens on, and what stands in for
GitHub where it refuses."""

import json
import re
import time
from urllib.request import urlopen

import pytest

from tests.conftest import ROUTE_FULFILS_REDIRECTS
from tests.test_preview_spa import (  # noqa: F401 — fixtures
    MOCK_REVIEW_STATUS,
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
from tests.test_spa_kept_first_e2e import PREVIEW
from tests.test_spa_kept_first_e2e import _next_visit as _open_next_visit
from tools.visitor_list import blob_sha, talk_list

pytestmark = pytest.mark.e2e

EARLIER = "1" * 40
COMMIT = "4" * 40
LATER = "7" * 40
TALK = "2001-01-01_Test-Talk"
SHA = blob_sha(SAMPLE_META.encode())
TREE = [dict(entry, sha=SHA if entry["path"].endswith("meta.yaml") else "5" * 40) for entry in MOCK_TREE["tree"]]
DEPLOYED_ON = "2026-12-24T23:53:58+02:00"


def _list_of(commit, meta=SAMPLE_META):
    return {"list.json": talk_list({"sha": commit, "date": DEPLOYED_ON, "tree": TREE}, {SHA: meta})}


DEPLOYED = _list_of(COMMIT)


def _deployed(pg, files):
    """The page as a deploy serves it: stamped with its commit, `files` in repo/."""

    def stamped(route):
        with urlopen(route.request.url) as served:
            html = served.read().decode()
        empty = '<meta name="sy-deploy-commit" content="">'
        assert empty in html
        body = html.replace(empty, empty.replace('""', f'"{COMMIT}"'))
        route.fulfill(content_type="text/html; charset=utf-8", body=body)

    pg.route("**/index.html*", stamped)
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml*",
        lambda route: route.fulfill(content_type="text/plain", body=SAMPLE_META),
    )
    pg.route(
        "**/repo/*.json",
        lambda route: (
            route.fulfill(content_type="application/json", body=json.dumps(files[_name(route)]))
            if _name(route) in files
            else route.fulfill(status=404, body="Not found")
        ),
    )


def _name(route):
    return route.request.url.rsplit("/", 1)[-1]


def _open_list_and_details(pg, base):
    _open_list(pg, base)
    pg.wait_for_function("() => talkDetails")


def _search(pg, query):
    pg.fill("#search-input", query)
    pg.wait_for_function("(q) => new URLSearchParams(location.search).get('q') === q", arg=query)


def _trees_api(pg, **answer):
    pg.route("**/api.github.com/**/git/trees/**", lambda route: route.fulfill(**answer))


def _answered(pg, tree=TREE):
    _trees_api(pg, content_type="application/json", body=json.dumps({"sha": COMMIT, "tree": tree}))


def _refused(pg):
    _trees_api(
        pg,
        status=403,
        content_type="application/json",
        headers={
            "X-RateLimit-Remaining": "0",
            "X-RateLimit-Reset": str(int(time.time()) + 1500),
            "Access-Control-Expose-Headers": "X-RateLimit-Remaining, X-RateLimit-Reset",
        },
        body='{"message":"API rate limit exceeded"}',
    )


def _metas_read(pg):
    read = []
    pg.on("request", lambda r: read.append(r.url) if re.search(r"raw\.github.*/meta\.yaml", r.url) else None)
    return read


def _open_list(pg, base):
    pg.goto(f"{base}/index.html")
    pg.wait_for_selector(".talk-item")


def _open_confirmed_list(pg, base):
    _open_list(pg, base)
    pg.wait_for_function("() => isConfirmed(manifest)")


def _held(pg, address):
    """The requests for `address`, each waiting for the test to answer it."""
    held = []
    pg.route(address, lambda route: held.append(route))
    return held


def _next_visit(pg, what):
    """`what` of the list another visit would show."""
    return pg.evaluate(f"loadManifest().then((list) => {what})")


TREES = "**/api.github.com/**/git/trees/**"
STATUSES = "**/raw.githubusercontent.com/**/review-status.json*"
ADDED = "2001-06-06_Added-Since"


ADDED_FILES = [dict(e, path=e["path"].replace(TALK, ADDED)) for e in TREE if TALK in e["path"]]


def _open_the_list_github_adds_to(pg, base):
    """The deployed list on screen; GitHub's, still to be answered, may add a talk."""
    pending = MOCK_REVIEW_STATUS["talks"][TALK]
    pg.route(STATUSES, lambda r: r.fulfill(json={**MOCK_REVIEW_STATUS, "talks": {TALK: pending, ADDED: pending}}))
    _deployed(pg, DEPLOYED)
    trees = _held(pg, TREES)
    _open_list(pg, base)
    return trees


@pytest.mark.mobile
def test_a_first_visit_opens_on_the_deployed_list_while_github_is_to_answer(server, page):  # noqa: F811
    trees = _open_the_list_github_adds_to(page, server)
    assert page.locator(".talk-title").all_inner_texts() == ["Test Talk: Subtitle Preview"]
    assert page.locator("#last-updated").inner_text() != ""
    assert page.evaluate("[isOnKeptList(), localStorage.getItem(CACHE_KEY)]") == [True, None]

    trees.pop().fulfill(json={"sha": LATER, "tree": [*TREE, *ADDED_FILES]})
    page.wait_for_function("() => document.querySelectorAll('.talk-item').length === 2")
    assert page.evaluate("[isConfirmed(manifest), keptManifest().commitSha]") == [True, LATER]
    assert trees == []


CARD = f'.talk-item[data-talk-id="{TALK}"]'


@pytest.mark.parametrize(
    "control", [f"{CARD} .preview-link", f"{CARD} .take-review-btn", '.stat-card[data-filter="needs-review"]']
)
def test_a_redraw_leaves_the_focus_where_it_was(server, page, control):  # noqa: F811
    sign_in_as_writer(page)
    trees = _open_the_list_github_adds_to(page, server)
    page.locator(control).focus()
    page.evaluate("document.body.style.paddingBottom = '4000px'; window.scrollTo(0, 2000)")
    trees.pop().fulfill(json={"sha": LATER, "tree": [*TREE, *ADDED_FILES]})
    page.wait_for_function("() => document.querySelectorAll('.talk-item').length === 2")
    assert page.evaluate("(control) => document.activeElement === document.querySelector(control)", control)
    assert page.evaluate("scrollY") == 2000


def test_a_redraw_lets_go_of_what_a_mouse_pressed(server, page):  # noqa: F811
    trees = _open_the_list_github_adds_to(page, server)
    page.locator('.stat-card[data-filter="all"]').click()
    trees.pop().fulfill(json={"sha": LATER, "tree": [*TREE, *ADDED_FILES]})
    page.wait_for_function("() => document.querySelectorAll('.talk-item').length === 2")
    assert page.evaluate("document.activeElement === document.body")


def test_a_redraw_gives_the_focus_to_no_other_talk(server, page):  # noqa: F811
    sign_in_as_writer(page)
    trees = _open_the_list_github_adds_to(page, server)
    page.locator(".take-review-btn").focus()
    trees.pop().fulfill(json={"sha": LATER, "tree": ADDED_FILES})
    page.wait_for_selector(f'.talk-item[data-talk-id="{ADDED}"] .take-review-btn')
    assert page.evaluate("document.activeElement === document.body")


def test_the_deployed_list_is_not_drawn_again_when_github_says_the_same(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    trees = _held(page, TREES)
    _open_list(page, server)
    page.evaluate("document.querySelector('.talk-item').dataset.kept = 'yes'")
    trees.pop().fulfill(json={"sha": COMMIT, "tree": TREE})
    page.wait_for_function("() => isConfirmed(manifest)")
    page.wait_for_function("() => myWork !== undefined")
    assert page.locator(".talk-item").get_attribute("data-kept") == "yes"


def test_the_date_the_deployed_list_tells_stays_when_github_says_the_same(server, page):  # noqa: F811
    asked = []
    page.on("request", lambda r: asked.append(r.url) if "/git/commits/" in r.url else None)
    _deployed(page, DEPLOYED)
    trees = _held(page, TREES)
    _open_list(page, server)
    page.evaluate("""() => {
        const label = document.getElementById('last-updated');
        window.__blank = false;
        new MutationObserver(() => { __blank = __blank || !label.textContent; }).observe(label, { childList: true });
    }""")
    trees.pop().fulfill(json={"sha": COMMIT, "tree": TREE})
    page.wait_for_function("() => isConfirmed(manifest)")
    assert not page.evaluate("__blank")
    assert page.evaluate("[manifest.commitDate, keptManifest().commitDate]") == [DEPLOYED_ON, DEPLOYED_ON]
    assert asked == []


def test_the_deployed_list_waits_for_the_statuses_of_today(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _held(page, TREES)
    statuses = _held(page, STATUSES)
    with page.expect_response("**/repo/list.json"):
        page.goto(f"{server}/index.html")
    page.wait_for_function("() => manifest")
    assert page.locator(".talk-item").count() == 0
    statuses.pop().fulfill(json=MOCK_REVIEW_STATUS)
    page.wait_for_selector(".talk-item")


def _list_reads(pg):
    """The files the list is drawn from, as they are asked for."""
    asked = []
    of = {"/repo/list.json", "/state/review-status.json"}
    pg.on("request", lambda r: asked.extend(end for end in of if r.url.endswith(end)))
    return asked


@pytest.mark.mobile
def test_the_list_is_asked_for_while_the_scripts_are_on_their_way(server, page):  # noqa: F811
    asked = _list_reads(page)
    _deployed(page, DEPLOYED)
    app = _held(page, "**/js/app.js*")
    with page.expect_response("**/repo/list.json"), page.expect_response(STATUSES):
        page.goto(f"{server}/index.html", wait_until="commit")
    page.unroute("**/js/app.js*")
    for route in app:
        route.continue_()
    page.wait_for_selector(".talk-item")
    page.wait_for_function("() => isConfirmed(manifest)")
    assert sorted(asked) == ["/repo/list.json", "/state/review-status.json"]


def test_a_browser_that_keeps_a_list_does_not_ask_for_the_deployed_one(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _open_confirmed_list(page, server)
    asked = _list_reads(page)
    _open_next_visit(page)
    page.wait_for_function("() => isConfirmed(manifest) && isConfirmed(reviewStatus)")
    assert asked == ["/state/review-status.json"]


def test_a_deployed_list_the_network_drops_is_asked_for_again(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _held(page, TREES)
    dropped = []

    def drop_once(route):
        if dropped:
            route.fallback()
        else:
            dropped.append(route.request.url)
            route.abort()

    page.route("**/repo/list.json", drop_once)
    _open_list(page, server)
    assert len(dropped) == 1


@pytest.mark.mobile
@pytest.mark.parametrize("opened", ["from the list", "by its address"])
def test_a_talk_opens_off_the_deployed_list(server, page, opened):  # noqa: F811
    _deployed(page, DEPLOYED)
    _held(page, TREES)
    page.route(
        f"**/{COMMIT}/talks/{TALK}/Test-Video/final/uk.srt*",
        lambda route: route.fulfill(content_type="text/plain", body=SAMPLE_SRT),
    )
    if opened == "from the list":
        _open_list(page, server)
        page.evaluate("(preview) => { location.hash = preview; }", PREVIEW)
    else:
        page.goto(f"{server}/index.html{PREVIEW}")
    page.wait_for_function("() => previewState && previewState.player && previewState.subtitles.length")
    assert page.evaluate("previewState.player.provider") == "vimeo"
    assert page.evaluate("isOnKeptList()") is True


def test_a_video_added_since_the_deploy_is_waited_for(server, page):  # noqa: F811
    # Opened on the deploy's list, the preview would send the visitor on to the review.
    _deployed(page, _list_of(COMMIT, SAMPLE_META.split("videos:")[0]))
    trees = _held(page, TREES)
    page.goto(f"{server}/index.html{PREVIEW}")
    page.wait_for_function("() => manifest")
    assert page.evaluate("location.hash") == PREVIEW

    since = [dict(e, sha="6" * 40) if e["path"] == f"talks/{TALK}/meta.yaml" else e for e in TREE]
    trees.pop().fulfill(json={"sha": LATER, "tree": since})

    page.wait_for_function("() => previewState && previewState.player")
    assert page.evaluate("location.hash") == PREVIEW


def test_a_list_github_garbles_leaves_the_deployed_one_and_says_so(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    trees = _held(page, TREES)
    _open_list(page, server)
    trees.pop().fulfill(content_type="application/json", body="{ cut")
    page.wait_for_selector("#toast.show")
    assert page.locator(".talk-item").count() == 1


def test_one_github_garbles_first_leaves_the_deployed_one_to_come(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    lists, trees = _held(page, "**/repo/list.json"), _held(page, TREES)
    with page.expect_request(TREES):
        page.goto(f"{server}/index.html")
    page.evaluate("void (window.__failed = ensureManifest().catch(() => {}))")
    trees.pop().fulfill(content_type="application/json", body="{ cut")
    page.evaluate("__failed")
    lists.pop().fulfill(json=DEPLOYED["list.json"])
    page.wait_for_selector(".talk-item")


def test_a_deployed_list_that_comes_after_github_s_is_let_go(server, page):  # noqa: F811
    _deployed(page, {})
    trees = _held(page, TREES)
    page.goto(f"{server}/index.html")
    assert page.evaluate("deployedManifest()") is None
    lists = _held(page, "**/repo/list.json")
    with page.expect_request("**/repo/list.json"):
        page.evaluate("(preview) => { location.hash = preview; }", PREVIEW)
    page.evaluate("void (window.__late = deployedManifest())")
    trees.pop().fulfill(json={"sha": LATER, "tree": TREE})
    page.wait_for_function("() => isConfirmed(manifest)")
    lists.pop().fulfill(json=DEPLOYED["list.json"])
    assert page.evaluate("__late.then((list) => [list.commitSha, manifest.commitSha])") == [COMMIT, LATER]


@pytest.mark.mobile
def test_the_list_of_a_first_visit_reads_no_talk_on_its_own(server, page):  # noqa: F811
    read = _metas_read(page)
    _deployed(page, DEPLOYED)
    _answered(page)
    _open_confirmed_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => [t.id, t.title, t.videos.length])") == [
        [TALK, "Test Talk: Subtitle Preview", 2],
        ["2002-01-01_No-Uk", "Test Talk: Subtitle Preview", 2],
    ]
    assert read == []


def test_a_talk_changed_since_the_deploy_is_read_from_github(server, page):  # noqa: F811
    read = _metas_read(page)
    _deployed(page, _list_of(COMMIT, SAMPLE_META.replace("Test Talk", "As deployed")))
    changed = [dict(e, sha="6" * 40) if e["path"] == f"talks/{TALK}/meta.yaml" else e for e in TREE]
    _answered(page, changed)
    _open_confirmed_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => t.title)") == [
        "Test Talk: Subtitle Preview",
        "As deployed: Subtitle Preview",
    ]
    assert len(read) == 1 and f"/{COMMIT}/talks/{TALK}/meta.yaml" in read[0]


@pytest.mark.mobile
def test_a_first_visit_the_api_refuses_gets_the_deployed_list(server, page):  # noqa: F811
    read = _metas_read(page)
    _deployed(page, DEPLOYED)
    _refused(page)
    _open_confirmed_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2
    assert "25 min" in page.locator("#stale-indicator").inner_text()
    # What it opens is read at the deploy's commit.
    assert page.evaluate("[manifest.commitSha, manifest.commitDate]") == [COMMIT, DEPLOYED_ON]
    assert read == []


def test_an_address_always_refused_gets_the_list_of_every_deploy(server, page):  # noqa: F811
    files = dict(DEPLOYED)
    _deployed(page, files)
    _refused(page)
    _open_list(page, server)
    files.update(_list_of(LATER))
    assert _next_visit(page, "list.commitSha") == LATER


@pytest.mark.parametrize(
    ("api", "deployed", "left", "shown"),
    [
        ("refuses", "after", "a list", LATER),
        ("refuses", "after", "none", COMMIT),
        ("refuses", "before", "a list", COMMIT),
        ("is out of reach", "after", "a list", COMMIT),
    ],
)
def test_a_list_kept_from_github_gives_way_to_a_later_deploy(server, page, api, deployed, left, shown):  # noqa: F811
    _deployed(page, _list_of(LATER) if left == "a list" else {})
    _answered(page)
    _open_list(page, server)
    page.evaluate(f"APP_DEPLOY_AT = String(Date.now() / 1000 {'+' if deployed == 'after' else '-'} 600)")
    if api == "refuses":
        _refused(page)
    else:
        page.route("**/api.github.com/**", lambda route: route.abort())
        page.evaluate("Object.defineProperty(navigator, 'onLine', { value: false })")
    read = _metas_read(page)
    assert _next_visit(page, "[list.commitSha, list.talks.every((t) => t.title), list._stale]") == [shown, True, True]
    assert read == []


def test_but_not_to_what_is_left_of_an_earlier_one(server, page):  # noqa: F811
    # With the server slow to answer, the worker gives the copy it has of the file.
    _deployed(page, _list_of(EARLIER))
    _answered(page)
    page.route("**/git/commits/*", lambda r: r.fulfill(json={"committer": {"date": "2026-12-24T22:10:00Z"}}))
    _open_list(page, server)
    page.wait_for_function("() => manifest.commitDate")
    page.evaluate("APP_DEPLOY_AT = String(Date.now() / 1000 + 600)")
    _refused(page)
    assert _next_visit(page, "list.commitSha") == COMMIT


def test_the_deployed_files_are_not_held_back_by_the_browser_s_cache(server, page):  # noqa: F811
    # Pages lets a browser keep any file for ten minutes without asking.
    page.add_init_script("""const real = window.fetch;
        window.__asked = [];
        window.fetch = (url, init) => { __asked.push([String(url), init && init.cache]); return real(url, init); };""")
    _deployed(page, DEPLOYED)
    _refused(page)
    _open_list(page, server)
    # The first is asked for by early_reads.js, the second by the app.
    page.wait_for_function("() => __asked.some(([url]) => url === 'repo/talks.json')")
    deployed = page.evaluate("__asked.filter(([url]) => url.startsWith('repo/'))")
    assert deployed == [["repo/list.json", "no-cache"], ["repo/talks.json", "no-cache"]]


def test_titles_read_for_a_list_that_has_not_changed_are_kept(server, page):  # noqa: F811
    _deployed(page, {})
    _answered(page)
    _open_list(page, server)
    page.evaluate("""() => {
        const kept = JSON.parse(localStorage.getItem(CACHE_KEY));
        kept.talks.forEach((t) => { t.title = ''; });
        localStorage.setItem(CACHE_KEY, JSON.stringify(kept));
    }""")
    if ROUTE_FULFILS_REDIRECTS:
        _trees_api(page, status=304, body="")
    assert _next_visit(page, "list.talks.every((t) => t.title)")
    assert page.evaluate("JSON.parse(localStorage.getItem(CACHE_KEY)).talks.every((t) => t.title)")


def test_only_a_list_with_its_titles_is_kept(server, page):  # noqa: F811
    _deployed(page, {})
    _answered(page)
    _open_list(page, server)
    asked = []
    page.route("**/raw.githubusercontent.com/**/meta.yaml*", lambda route: asked.append(route))
    page.route("**/git/commits/*", lambda r: r.fulfill(json={"committer": {"date": "2026-12-24T21:53:58Z"}}))
    kept = page.evaluate("""async () => {
        localStorage.removeItem(CACHE_KEY);
        const ask = fetchCommitDate;
        const dated = new Promise((done) => {
            fetchCommitDate = (...args) => ask(...args).then((date) => { setTimeout(done); return date; });
        });
        loadManifest();
        await dated;
        return localStorage.getItem(CACHE_KEY);
    }""")
    assert kept is None
    for route in asked:
        route.fulfill(content_type="text/plain", body=SAMPLE_META)
    page.wait_for_function("() => localStorage.getItem(CACHE_KEY)")
    assert page.evaluate("JSON.parse(localStorage.getItem(CACHE_KEY)).talks.every((t) => t.title)")


def test_so_does_one_the_api_does_not_reach(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    page.route("**/api.github.com/**", lambda route: route.abort())
    _open_confirmed_list(page, server)
    assert page.evaluate("[manifest._stale, manifest._staleReason]") == [True, "network"]


def test_a_refused_list_is_fresh_again_once_the_api_answers(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _refused(page)
    _open_confirmed_list(page, server)
    _answered(page, [dict(e, path=e["path"].replace("2002-01-01_No-Uk", "2003-01-01_New")) for e in TREE])
    page.evaluate("SPA.refreshManifest()")
    page.wait_for_function("() => manifest.talks.some((t) => t.id === '2003-01-01_New')")
    assert page.evaluate("!!manifest._stale") is False


def test_the_list_of_main_never_answers_for_a_branch(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _refused(page)
    page.goto(f"{server}/index.html?branch=draft")
    page.wait_for_selector("#index-status.status-error")
    assert page.evaluate("[APP_DEPLOY_COMMIT, BRANCH]") == [COMMIT, "draft"]
    assert page.locator(".talk-item").count() == 0


def test_a_kept_list_asks_only_for_the_talk_that_changed(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _answered(page)
    _open_confirmed_list(page, server)
    changed = [dict(e, sha="6" * 40) if e["path"] == f"talks/{TALK}/meta.yaml" else e for e in TREE]
    _answered(page, changed)
    asked = []
    page.on("request", lambda r: asked.append(r.url))
    page.evaluate("SPA.refreshManifest()")
    page.wait_for_function(
        "(sha) => manifest.talks.some((t) => t._metaSha === sha && t.title)", arg="6" * 40, polling=50
    )
    assert [u for u in asked if u.endswith(tuple(DEPLOYED))] == []
    assert len([u for u in asked if "/meta.yaml" in u]) == 1


def test_a_signed_in_session_reads_the_talks_changed_since_in_one_call(server, page):  # noqa: F811
    asked, asked_for = [], []
    sign_in_as_writer(page)
    _deployed(page, DEPLOYED)
    _answered(page, [dict(e, sha="6" * 40) if e["path"] == f"talks/{TALK}/meta.yaml" else e for e in TREE])

    def metas(route):
        variables = route.request.post_data_json["variables"]
        aliases = set(variables) - {"owner", "name"}
        asked_for.extend(variables[alias] for alias in aliases)
        blobs = {alias: {"text": SAMPLE_META, "isTruncated": False} for alias in aliases}
        route.fulfill(content_type="application/json", body=json.dumps({"data": {"repository": blobs}}))

    page.route("**/api.github.com/graphql", metas)
    page.on("request", lambda r: asked.append(r.url))
    _open_confirmed_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2
    assert asked_for == [f"{COMMIT}:talks/{TALK}/meta.yaml"]
    assert [u for u in asked if "/meta.yaml" in u] == []


def test_and_the_deployed_list_when_github_is_down(server, page):  # noqa: F811
    sign_in_as_writer(page)
    _deployed(page, DEPLOYED)
    page.route("**/api.github.com/**", lambda route: route.fulfill(status=502, body=""))
    page.route("**/raw.githubusercontent.com/**", lambda route: route.fulfill(status=502, body=""))
    page.goto(f"{server}/index.html")
    assert _next_visit(page, "list.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2


OF_ANOTHER_SHAPE = json.dumps({**DEPLOYED["list.json"], "_schema": DEPLOYED["list.json"]["_schema"] - 1})
WITHOUT_TALKS = json.dumps({"_schema": DEPLOYED["list.json"]["_schema"]})


@pytest.mark.parametrize(
    "broken",
    ["<!doctype html>", '{"sha"', "null", OF_ANOTHER_SHAPE, WITHOUT_TALKS],
    ids=["a page", "cut", "null", "of another shape", "without talks"],
)
def test_a_deployed_file_that_cannot_be_read_is_no_answer(server, page, broken):  # noqa: F811
    read = _metas_read(page)
    _deployed(page, {})
    page.route("**/repo/*.json", lambda route: route.fulfill(content_type="application/json", body=broken))
    _answered(page)
    _open_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2
    assert len(read) == 2


def test_a_deployed_file_that_never_comes_is_given_up(server, page):  # noqa: F811
    _deployed(page, {})
    page.route("**/repo/*.json", lambda route: None)
    _refused(page)
    page.clock.install()
    with page.expect_request("**/repo/list.json"):
        page.goto(f"{server}/index.html")
    page.clock.fast_forward(8_000)
    page.wait_for_selector("#index-status.status-error")


def test_a_refused_first_visit_without_the_deployed_list_says_so(server, page):  # noqa: F811
    _deployed(page, {})
    _refused(page)
    page.goto(f"{server}/index.html")
    page.wait_for_selector("#index-status.status-error")
    assert "25 min" in page.locator("#index-status-text").inner_text()


NAMED = {
    **DEPLOYED,
    "talks.json": {
        TALK: {"title_uk": "Пуджа Ґуру", "place_uk": "Лондон (Англія)", "place_en": "London (England)"},
    },
}


@pytest.mark.mobile
def test_a_talk_is_found_by_the_names_the_deploy_gives_it(server, page):  # noqa: F811
    _deployed(page, NAMED)
    _answered(page)
    _open_list_and_details(page, server)
    _search(page, "лондон гуру")
    found = page.locator(".talk-item .talk-found")
    assert found.text_content() == "Пуджа Ґуру · Лондон (Англія)"
    assert page.locator(".stat-card.active .num").inner_text() == "1/1"

    _search(page, "subtitle preview")
    assert (page.locator(".talk-item").count(), found.count()) == (1, 0)

    _search(page, "барселона")
    assert page.locator(".talk-item").count() == 0
    assert page.locator("#index-content").inner_text() == "Nothing found here"
    assert page.locator(".stat-card.active .num").inner_text() == "0/1"

    _search(page, " ")
    assert (page.locator(".talk-item").count(), page.locator(".stat-card.active .num").inner_text()) == (1, "1")
    page.locator('.stat-card[data-filter="in-review"]').click()
    assert page.locator("#index-content").inner_text() == "", "an empty filter is no search"


def test_the_names_are_text_and_never_markup(server, page):  # noqa: F811
    _deployed(page, {**DEPLOYED, "talks.json": {TALK: {"title_uk": "Пуджа <b id=x>Ґуру</b>"}}})
    _answered(page)
    _open_list(page, server)
    _search(page, "гуру")
    assert page.locator(".talk-found").inner_text() == "Пуджа <b id=x>Ґуру</b>"


def test_a_link_with_a_query_says_nothing_is_found_only_with_the_names_read(server, page):  # noqa: F811
    held = []
    _deployed(page, DEPLOYED)
    page.route("**/repo/talks.json", lambda route: held.append(route))
    _answered(page)
    with page.expect_request("**/repo/talks.json"):
        page.goto(f"{server}/index.html?q=лондон")
    assert page.locator(".stat-card.active .num").inner_text() == "0/1"
    assert page.locator("#index-content").inner_text() == ""
    page.wait_for_function("() => document.getElementById('index-content').innerText === 'Loading...'")
    held.pop().fulfill(json=NAMED["talks.json"])
    page.wait_for_selector(".talk-item .talk-found")
    assert page.locator(".stat-card.active .num").inner_text() == "1/1"


def test_names_nobody_asks_by_leave_the_list_as_it_stands(server, page):  # noqa: F811
    held = []
    _deployed(page, DEPLOYED)
    page.route("**/repo/talks.json", lambda route: held.append(route))
    _answered(page)
    with page.expect_request("**/repo/talks.json"):
        _open_list(page, server)
    page.evaluate("document.querySelector('.talk-item').dataset.kept = 'yes'")
    held.pop().fulfill(json=NAMED["talks.json"])
    page.wait_for_function("() => talkDetails")
    assert page.locator(".talk-item").get_attribute("data-kept") == "yes"


NO_NAMES = "Searching the English titles alone: the Ukrainian ones and the places did not load"


def test_without_the_names_a_talk_is_found_by_its_card(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _answered(page)
    _open_list(page, server)
    said = page.locator("#index-content > :first-child")
    _search(page, "preview test")
    page.get_by_text(NO_NAMES).wait_for()
    assert said.inner_text() == NO_NAMES, "said before what little was found, which may be long"
    assert page.locator(".talk-item").count() == 1
    _search(page, "лондон")
    page.wait_for_function("() => !document.querySelector('.talk-item')")
    assert page.locator("#index-content").inner_text() == NO_NAMES
    _search(page, " ")
    assert page.get_by_text(NO_NAMES).count() == 0, "no search, nothing to say of it"


def test_names_on_their_way_are_asked_for_once_and_said_nothing_of_over_what_is_found(server, page):  # noqa: F811
    held = []
    _deployed(page, DEPLOYED)
    page.route("**/repo/talks.json", lambda route: held.append(route))
    _answered(page)
    with page.expect_request("**/repo/talks.json"):
        _open_list(page, server)
    for typed in ("p", "pr", "pre"):
        _search(page, typed)
    assert page.locator("#index-content > *").count() == page.locator(".talk-item").count() == 1
    assert len(held) == 1


def test_names_that_did_not_come_are_asked_for_with_the_next_letter(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _answered(page)
    page.goto(f"{server}/index.html?q=лондо")
    page.get_by_text(NO_NAMES).wait_for()
    page.route("**/repo/talks.json", lambda route: route.fulfill(json=NAMED["talks.json"]))
    _search(page, "лондон")
    page.wait_for_selector(".talk-item .talk-found")


def test_a_page_no_deploy_wrote_asks_for_no_names_and_says_nothing_of_them(server, page):  # noqa: F811
    asked = []
    page.on("request", lambda r: asked.append(r.url) if "/repo/" in r.url else None)
    _open_list(page, server)
    _search(page, "лондон")
    assert page.locator("#index-content").inner_text() == "Nothing found here"
    assert asked == []


def test_names_that_did_not_come_are_asked_for_with_the_next_look_at_the_list(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _answered(page)
    asked = []
    page.on("request", lambda r: asked.append(r.url) if r.url.endswith("/talks.json") else None)

    def leave_and_return():
        page.evaluate("location.hash = '#/add'")
        page.wait_for_selector("#view-index", state="hidden")
        page.evaluate("location.hash = ''")
        page.wait_for_selector("#view-index")

    page.goto(f"{server}/index.html?q=лондон")
    page.get_by_text(NO_NAMES).wait_for()
    page.route("**/repo/talks.json", lambda route: route.fulfill(json=NAMED["talks.json"]))
    leave_and_return()
    page.wait_for_selector(".talk-item .talk-found")
    leave_and_return()
    assert len(asked) == 2
