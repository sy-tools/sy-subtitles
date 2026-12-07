"""E2E for the add-talk progress view: the form turns into it on submit, and its
address rebuilds it from GitHub alone. Every GitHub endpoint is mocked."""

import base64
import json
import re

import pytest

from tests.test_spa_auth_actions_e2e import REVIEW_STATUS_UNASSIGNED, SPA_URL, _page, server  # noqa: F401

pytestmark = pytest.mark.e2e

TALK = "2002-02-02_Brand-New-Talk"
PR_URL = "https://github.com/sy-tools/sy-subtitles/pull/9"
RUNS = "https://github.com/sy-tools/sy-subtitles/actions/runs/"
META = "title: 'Brand New Talk'\ndate: '2002-02-02'\nlanguage: en\nvideos:\n- slug: A\n  title: 'A'\n- slug: B\n  title: 'B'\n"


def _json(route, payload, status=200):
    route.fulfill(status=status, content_type="application/json", body=json.dumps(payload))


def _run(run_id, sha, status="completed", conclusion="success"):
    return {
        "id": run_id,
        "html_url": RUNS + str(run_id),
        "status": status,
        "conclusion": conclusion,
        "created_at": "2026-12-06T10:00:05Z",
        "updated_at": "2026-12-06T10:00:50Z",
        "head_sha": sha,
    }


def _github(pg, merged, patches=None):
    pull = {
        "number": 9,
        "html_url": PR_URL,
        "title": "Add Brand New Talk",
        "state": "closed" if merged else "open",
        "merged": merged,
        "merged_at": "2026-12-06T10:06:00Z" if merged else None,
        "merge_commit_sha": "merge3" if merged else None,
        "auto_merge": {"merge_method": "squash"},
        "mergeable_state": "blocked",
        "head": {"ref": f"add-talk/{TALK}--tester--100000", "sha": "head2"},
        "created_at": "2026-12-06T10:00:00Z",
    }

    def pulls9(route):
        if route.request.method == "PATCH":
            if patches is not None:
                patches.append(json.loads(route.request.post_data))
            _json(route, {"number": 9})
        else:
            _json(route, pull)

    pg.route("**/repos/sy-tools/sy-subtitles/pulls/9", pulls9)
    pg.route("**/pulls/9/commits*", lambda r: _json(r, [{"sha": "raw1"}, {"sha": "head2"}]))
    pg.route("**/actions/workflows/new-talk.yml/runs*", lambda r: _json(r, {"workflow_runs": [_run(11, "raw1")]}))
    pg.route(
        "**/actions/workflows/ci.yml/runs*",
        lambda r: _json(
            r, {"workflow_runs": [_run(12, "head2", "in_progress", None)] if not merged else [_run(12, "head2")]}
        ),
    )
    whisper = "whisper (" + TALK + ") / whisper (" + TALK + ", {})"
    jobs = [
        {"name": "discover", "status": "completed", "conclusion": "success", "started_at": "2026-12-06T10:06:10Z"},
        {
            "name": whisper.format("A"),
            "status": "completed",
            "conclusion": "success",
            "started_at": "2026-12-06T10:07:00Z",
        },
        {
            "name": whisper.format("B"),
            "status": "in_progress",
            "conclusion": None,
            "started_at": "2026-12-06T10:07:00Z",
        },
    ]
    pg.route(
        "**/actions/workflows/source-check.yml/runs*",
        lambda r: _json(r, {"workflow_runs": [_run(13, "merge3", "in_progress", None)]}),
    )
    pg.route("**/actions/runs/13/jobs*", lambda r: _json(r, {"jobs": jobs}))
    pg.route("**/contents/source-check/*", lambda r: _json(r, {"message": "Not Found"}, 404))
    pg.route(
        "**/git/trees/main:talks/**", lambda r: _json(r, {"tree": [{"path": "meta.yaml", "sha": "m1", "type": "blob"}]})
    )
    pg.route(
        f"**/contents/talks/{TALK}/meta.yaml*",
        lambda r: _json(r, {"content": base64.b64encode(META.encode()).decode()}),
    )


def _progress(pg):
    pg.wait_for_selector("#add-progress .add-progress", timeout=10000)
    return pg.locator("#add-progress")


def test_submit_turns_the_form_into_progress(server, browser):  # noqa: F811
    patches = []
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.route("**/api.github.com/graphql", lambda r: _json(r, {"data": {}}))
    _github(pg, merged=False, patches=patches)
    payload = json.dumps({"t": "Brand New Talk", "d": "2002-02-02", "u": "https://www.amruta.org/talk/"})
    pg.goto(f"{server}{SPA_URL}#/add?data={payload}")
    pg.wait_for_selector("#add-form", state="visible", timeout=10000)
    pg.click("#add-form button[type='submit']")
    view = _progress(pg)
    pg.wait_for_function(f"location.hash === '#/add/progress/{TALK}/9'", timeout=10000)
    assert not pg.locator("#add-form").is_visible()
    assert view.is_visible()
    pg.wait_for_function("document.querySelector('#add-progress .add-thread__stop--running') !== null", timeout=10000)
    assert view.locator(".add-thread__stop--running .add-thread__name--full").inner_text().strip() != ""
    while not patches:  # the route handler runs only while Playwright waits
        pg.wait_for_timeout(50)
    assert patches and f"#/add/progress/{TALK}/9" in patches[0]["body"], patches
    ctx.close()


def test_progress_address_rebuilds_from_github(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    view = _progress(pg)
    pg.wait_for_function(
        "document.querySelector('#add-progress .add-thread__stop:nth-child(4).add-thread__stop--running') !== null",
        timeout=10000,
    )
    text = view.inner_text()
    assert re.search(r"1 (з|of) 2", text), text
    assert view.locator(f'a[href="?q={TALK}&f=all"]').count() >= 1
    assert view.locator(f'a[href="{RUNS}13"]').count() >= 1
    assert "Brand New Talk" in text
    ctx.close()


def test_progress_signed_out_shows_sign_in_and_pr_link(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress", state="visible", timeout=10000)
    view = pg.locator("#add-progress")
    assert view.locator(f'a[href="{PR_URL}"]').count() == 1
    assert view.inner_text().strip() != ""
    assert not pg.locator("#add-form").is_visible()
    ctx.close()


def test_tab_title_follows_the_state(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    _progress(pg)
    pg.wait_for_function("document.title.startsWith('… Brand New Talk')", timeout=10000)
    ctx.close()


def test_leaving_the_view_stops_asking_github(server, browser):  # noqa: F811
    asked = []
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=False)
    pg.on("request", lambda req: asked.append(req.url) if "/pulls/9" in req.url else None)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    _progress(pg)
    pg.evaluate("location.hash = '#/'")
    pg.wait_for_timeout(300)
    before = len(asked)
    pg.wait_for_timeout(6000)
    assert len(asked) == before, "the progress view kept polling after the route left it"
    ctx.close()


def test_progress_shows_it_is_loading_before_github_answers(server, browser):  # noqa: F811
    held = []
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.route("**/repos/sy-tools/sy-subtitles/pulls/9", lambda route: held.append(route))
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress .app-loader", state="visible", timeout=10000)
    assert held, "the first poll is still waiting for GitHub"
    ctx.close()


def test_signing_in_on_a_progress_address_starts_it(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    _github(pg, merged=True)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(f'#add-progress a[href="{PR_URL}"]', timeout=10000)
    pg.evaluate(
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png'}));"
        "updateAuthUI(); resumeAddProgressAfterSignIn();"
    )
    pg.wait_for_selector("#add-progress .add-thread", timeout=10000)
    ctx.close()


def test_a_401_mid_run_shows_the_sign_in_prompt(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.route("**/repos/sy-tools/sy-subtitles/pulls/9", lambda r: _json(r, {"message": "Bad credentials"}, 401))
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(f'#add-progress a[href="{PR_URL}"]', timeout=10000)
    assert pg.locator("#add-progress").is_visible()
    ctx.close()


def test_a_pr_that_does_not_exist_says_so(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.route("**/repos/sy-tools/sy-subtitles/pulls/9", lambda r: _json(r, {"message": "Not Found"}, 404))
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress .add-progress--mismatch", timeout=10000)
    assert pg.locator("#add-progress .app-loader").count() == 0
    ctx.close()


def test_a_failing_first_poll_says_it_is_retrying(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.route("**/repos/sy-tools/sy-subtitles/pulls/9", lambda r: _json(r, {"message": "boom"}, 502))
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_function(
        "document.querySelector('#add-progress .app-loader__caption')"
        " && /GitHub/.test(document.querySelector('#add-progress .app-loader__caption').textContent)",
        timeout=10000,
    )
    ctx.close()
