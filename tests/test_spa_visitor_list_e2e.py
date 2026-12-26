"""The talk list of a visitor who is not signed in, from the files a deploy
leaves beside the page (tools/visitor_list.py)."""

import json
import re
import time
from urllib.request import urlopen

import pytest

from tests.conftest import E2E_BROWSER, ROUTE_FULFILS_REDIRECTS
from tests.test_preview_spa import (  # noqa: F401 — fixtures
    MOCK_TREE,
    SAMPLE_META,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    sign_in_as_writer,
    spa_path,
)
from tools.visitor_list import blob_sha

pytestmark = pytest.mark.e2e

EARLIER = "1" * 40
COMMIT = "4" * 40
LATER = "7" * 40
TALK = "2001-01-01_Test-Talk"
SHA = blob_sha(SAMPLE_META.encode())
TREE = [dict(entry, sha=SHA if entry["path"].endswith("meta.yaml") else "5" * 40) for entry in MOCK_TREE["tree"]]
DEPLOYED = {
    "metas.json": {SHA: SAMPLE_META},
    "tree.json": {"sha": COMMIT, "date": "2026-12-24T23:53:58+02:00", "tree": TREE},
}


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


def _next_visit(pg, what):
    """`what` of the list another visit would show."""
    return pg.evaluate(f"loadManifest().then((list) => {what})")


@pytest.mark.mobile
def test_the_list_of_a_first_visit_reads_no_talk_on_its_own(server, page):  # noqa: F811
    read = _metas_read(page)
    _deployed(page, DEPLOYED)
    _answered(page)
    _open_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => [t.id, t.title, t.videos.length])") == [
        [TALK, "Test Talk: Subtitle Preview", 2],
        ["2002-01-01_No-Uk", "Test Talk: Subtitle Preview", 2],
    ]
    assert read == []


def test_a_talk_changed_since_the_deploy_is_read_from_github(server, page):  # noqa: F811
    read = _metas_read(page)
    _deployed(page, {"metas.json": {SHA: SAMPLE_META.replace("Test Talk", "As deployed")}})
    changed = [dict(e, sha="6" * 40) if e["path"] == f"talks/{TALK}/meta.yaml" else e for e in TREE]
    _answered(page, changed)
    _open_list(page, server)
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
    _open_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2
    assert "25 min" in page.locator("#stale-indicator").inner_text()
    # What it opens is read at the deploy's commit.
    assert page.evaluate("[manifest.commitSha, manifest.commitDate]") == [COMMIT, "2026-12-24T23:53:58+02:00"]
    assert read == []


def test_an_address_always_refused_gets_the_list_of_every_deploy(server, page):  # noqa: F811
    files = dict(DEPLOYED)
    _deployed(page, files)
    _refused(page)
    _open_list(page, server)
    files["tree.json"] = dict(DEPLOYED["tree.json"], sha=LATER)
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
    _deployed(page, {"tree.json": dict(DEPLOYED["tree.json"], sha=LATER)} if left == "a list" else {})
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
    _deployed(page, {"tree.json": dict(DEPLOYED["tree.json"], sha=EARLIER)})
    _answered(page)
    page.route("**/git/commits/*", lambda r: r.fulfill(json={"committer": {"date": "2026-12-24T22:10:00Z"}}))
    _open_list(page, server)
    page.wait_for_function("() => manifest.commitDate")
    page.evaluate("APP_DEPLOY_AT = String(Date.now() / 1000 + 600)")
    _refused(page)
    assert _next_visit(page, "list.commitSha") == COMMIT


def test_the_deployed_list_is_not_held_back_by_the_browser_s_cache(server, page):  # noqa: F811
    # Pages lets a browser keep any file for ten minutes without asking.
    page.add_init_script("""const real = window.fetch;
        window.__asked = [];
        window.fetch = (url, init) => { __asked.push([String(url), init && init.cache]); return real(url, init); };""")
    _deployed(page, DEPLOYED)
    _refused(page)
    _open_list(page, server)
    assert page.evaluate("__asked.filter(([url]) => url === 'repo/tree.json')") == [["repo/tree.json", "no-cache"]]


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
    _open_list(page, server)
    assert page.evaluate("[manifest._stale, manifest._staleReason]") == [True, "network"]


def test_a_refused_list_is_fresh_again_once_the_api_answers(server, page):  # noqa: F811
    _deployed(page, DEPLOYED)
    _refused(page)
    _open_list(page, server)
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
    _open_list(page, server)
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


def test_a_signed_in_session_has_a_call_of_its_own_for_them(server, page):  # noqa: F811
    asked = []
    sign_in_as_writer(page)
    _deployed(page, DEPLOYED)
    _answered(page)

    def metas(route):
        asked_for = set(route.request.post_data_json["variables"]) - {"owner", "name"}
        blobs = {alias: {"text": SAMPLE_META, "isTruncated": False} for alias in asked_for}
        route.fulfill(content_type="application/json", body=json.dumps({"data": {"repository": blobs}}))

    page.route("**/api.github.com/graphql", metas)
    page.on("request", lambda r: asked.append(r.url))
    _open_list(page, server)
    assert page.evaluate("manifest.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2
    assert [u for u in asked if u.endswith(tuple(DEPLOYED)) or "/meta.yaml" in u] == []


def test_and_the_deployed_texts_when_github_is_down(server, page):  # noqa: F811
    sign_in_as_writer(page)
    _deployed(page, DEPLOYED)
    page.route("**/api.github.com/**", lambda route: route.fulfill(status=502, body=""))
    page.route("**/raw.githubusercontent.com/**", lambda route: route.fulfill(status=502, body=""))
    page.goto(f"{server}/index.html")
    assert _next_visit(page, "list.talks.map((t) => t.title)") == ["Test Talk: Subtitle Preview"] * 2


@pytest.mark.parametrize("broken", ["<!doctype html>", '{"sha"'])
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
    with page.expect_request("**/repo/tree.json"):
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


@pytest.mark.mobile
def test_a_card_says_how_long_its_talk_is_and_the_list_does_not_move(server, page):  # noqa: F811
    held = []
    _deployed(page, DEPLOYED)
    page.route("**/repo/talks.json", lambda route: held.append(route))
    _answered(page)
    with page.expect_request("**/repo/talks.json"):
        _open_list(page, server)
    card = page.locator(".talk-item")
    # In the list, not on screen: the list itself is still sliding into place.
    place = """(el) => {
        const own = el.getBoundingClientRect(), list = el.parentElement.getBoundingClientRect();
        return [own.top - list.top, own.height, list.height].map((px) => Math.round(px * 10) / 10);
    }"""
    before = card.evaluate(place)
    assert "min" not in card.inner_text()
    card.locator(".review-link").focus()
    held.pop().fulfill(json={TALK: {"minutes": 203}})
    length = card.locator(".talk-length")
    length.get_by_text("203 min", exact=True).wait_for()
    assert card.evaluate(place) == before
    assert card.evaluate("() => document.activeElement.className") == "review-link"

    page.evaluate("SPA.toggleLang()")
    assert length.inner_text() == "203 хв"
    _search(page, "2001")
    assert length.inner_text() == "203 хв"


def test_a_talk_of_no_known_length_says_nothing_of_it(server, page):  # noqa: F811
    _deployed(page, NAMED)
    _answered(page)
    _open_list_and_details(page, server)
    assert page.locator(".talk-length").inner_text() == ""


@pytest.mark.skipif(E2E_BROWSER != "chromium", reason="only Chromium tells what it gives a screen reader")
def test_a_screen_reader_does_not_stop_at_a_line_with_nothing_in_it(server, page):  # noqa: F811
    _deployed(page, NAMED)
    _answered(page)
    _open_list_and_details(page, server)
    parts = page.context.new_cdp_session(page).send("Accessibility.getFullAXTree")["nodes"]
    read = [part["name"]["value"] for part in parts if not part["ignored"] and part["role"]["value"] == "StaticText"]
    assert "2001-01-01" in read
    assert "\u200b" not in read


EXPERT = "localStorage.setItem('sy_expert_mode', '1'); localStorage.setItem('sy_filter_expert', 'all');"
LENGTHS = {**DEPLOYED, "talks.json": {TALK: {"minutes": 203}, "2002-01-01_No-Uk": {"minutes": 6}}}


def test_every_card_says_the_length_of_its_own_talk(server, page):  # noqa: F811
    page.add_init_script(EXPERT)
    _deployed(page, LENGTHS)
    _answered(page)
    _open_list_and_details(page, server)
    lengths = page.locator(".talk-length")
    assert lengths.all_inner_texts() == ["203 min", "6 min"]
    page.click(".stat-card[data-filter='pending']")
    assert lengths.all_inner_texts() == ["6 min"]


def room_of_the_length(pg, card):
    """{width: [px the card grows by for the length, what does not end above it]}, where it is not [0, []].

    A focused button is as large as the ring around it.
    """
    card.locator(".talk-length").get_by_text("203").wait_for()
    taken = {}
    for width in [*range(320, 451, 10), 900]:
        pg.set_viewport_size({"width": width, "height": 900})
        room = card.evaluate(
            """(card) => {
                const length = card.querySelector('.talk-length'), top = Math.round(length.getBoundingClientRect().top);
                const all = [...card.querySelectorAll('.talk-date > *, .talk-title, a, button, .op-waiting, .pipe-detail')];
                const lower = all.filter((el) =>
                    Math.round(el.getBoundingClientRect().bottom) + (el.matches('a, button') ? 4 : 0) > top);
                const height = () => card.getBoundingClientRect().height, tall = height(), said = length.textContent;
                length.textContent = '';
                const grown = Math.round(tall - height());
                length.textContent = said;
                return [grown, lower.map((el) => el.className)];
            }"""
        )
        if room != [0, []]:
            taken[width] = room
    return taken


@pytest.mark.mobile
def test_the_length_takes_no_room_and_touches_nothing(server, page):  # noqa: F811
    _deployed(page, LENGTHS)
    _answered(page)
    _open_list_and_details(page, server)
    card = page.locator(".talk-item")
    assert room_of_the_length(page, card) == {}
    page.evaluate("SPA.toggleLang()")
    assert room_of_the_length(page, card) == {}


@pytest.mark.mobile
def test_nor_where_the_reader_has_the_lines_set_wider(server, page):  # noqa: F811
    _deployed(page, LENGTHS)
    _answered(page)
    _open_list_and_details(page, server)
    page.add_style_tag(content="* { line-height: 1.5 !important; }")
    assert room_of_the_length(page, page.locator(".talk-item")) == {}


SMALLEST_LETTERS = {
    "chromium": {"args": ["--blink-settings=minimumFontSize=24"]},
    "firefox": {"firefox_user_prefs": {f"font.minimum-size.x-{script}": 24 for script in ("western", "cyrillic")}},
}


@pytest.mark.skipif(E2E_BROWSER not in SMALLEST_LETTERS, reason="WebKit is not told of a smallest size from outside")
class TestWhereTheReaderHasSetASmallestSizeOfLetters:
    """The letters grow, while an `em` stays what it was: no style of a page can do that."""

    @pytest.fixture
    def browser(self, browser):
        enlarging = browser.started_with(**SMALLEST_LETTERS[E2E_BROWSER])
        yield enlarging
        enlarging.close()

    @pytest.mark.mobile
    def test_the_length_takes_no_room_and_touches_nothing(self, server, page):  # noqa: F811
        _deployed(page, LENGTHS)
        _answered(page)
        _open_list_and_details(page, server)
        length = page.locator(".talk-length")
        length.get_by_text("203").wait_for()
        assert length.bounding_box()["height"] >= 24
        assert room_of_the_length(page, page.locator(".talk-item")) == {}


@pytest.mark.mobile
def test_the_length_stands_in_the_corner_of_its_card_under_the_status(server, page):  # noqa: F811
    _deployed(page, LENGTHS)
    _answered(page)
    _open_list_and_details(page, server)
    text, status, actions, card = page.evaluate("""() => {
        const text = document.createRange();
        text.selectNodeContents(document.querySelector('.talk-length'));
        return [text, ...['.review-badge', '.talk-actions', '.talk-item'].map((part) => document.querySelector(part))]
            .map((what) => what.getBoundingClientRect().toJSON());
    }""")
    assert abs(text["right"] - status["right"]) < 1
    assert actions["bottom"] < (text["top"] + text["bottom"]) / 2 < card["bottom"]


def test_nor_in_expert_view_with_the_details_shut_or_open(server, page):  # noqa: F811
    page.add_init_script(EXPERT)
    _deployed(page, LENGTHS)
    _answered(page)
    _open_list_and_details(page, server)
    card = page.locator(f'.talk-item[data-talk-id="{TALK}"]')
    assert room_of_the_length(page, card) == {}
    card.locator(".talk-title").click()
    card.locator(".pipe-detail").wait_for()
    assert room_of_the_length(page, card) == {}
