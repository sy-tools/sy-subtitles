"""E2E for the add-talk progress view: the form turns into it on submit, and its
address rebuilds it from GitHub alone. Every GitHub endpoint is mocked."""

import base64
import datetime
import json
import re

import pytest
import yaml

from tests.test_spa_auth_actions_e2e import (  # noqa: F401
    PIPELINE_YML,
    REVIEW_STATUS_UNASSIGNED,
    RUN_URL,
    SPA_URL,
    _page,
    _wire_pipeline,
    server,
)
from tests.test_spa_operator_mode_e2e import OPERATOR, ROLES, TREE
from tests.test_spa_operator_mode_e2e import _page as _operator_page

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
    landing = [{"commit": {"committer": {"date": "2026-12-06T10:20:00Z"}}}]
    pg.route(re.compile(r"/commits\?sha=main&"), lambda r: _json(r, landing))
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
    pg.evaluate("window.__poller = addProgress.poller")
    pg.evaluate("location.hash = '#/'")
    # A poll already under way may still ask for the PR's commits after the route left.
    pg.wait_for_function("__poller.stopped && !__poller.polling")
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


def _en_check_finished(pg, verdict, writes=()):
    """`writes`: the dates the state branch wrote the talk's record at, newest first."""
    writes = [{"commit": {"committer": {"date": d}}} for d in writes]
    tree = [{"path": "meta.yaml", "sha": "m1", "type": "blob"}]
    inputs = {f"talks/{TALK}/meta.yaml": "m1"}
    for slug in ("A", "B"):
        tree.append({"path": f"{slug}/source/whisper.json", "sha": "w" + slug, "type": "blob"})
        inputs[f"talks/{TALK}/{slug}/source/whisper.json"] = "w" + slug
    record = base64.b64encode(json.dumps({"verdict": verdict, "inputs": inputs}).encode()).decode()
    pg.route("**/actions/workflows/source-check.yml/runs*", lambda r: _json(r, {"workflow_runs": [_run(13, "merge3")]}))
    pg.route("**/actions/runs/13/jobs*", lambda r: _json(r, {"jobs": []}))
    pg.route("**/contents/source-check/*", lambda r: _json(r, {"content": record}))
    pg.route("**/git/trees/main:talks/**", lambda r: _json(r, {"tree": tree}))
    pg.route(RECORD_WRITES, lambda r: _json(r, list(writes)))


RECORD_WRITES = re.compile(r"/commits\?sha=state&")


def _pipeline_run(status, conclusion=None):
    return {
        **_run(21, "main4", status, conclusion),
        "created_at": "2026-12-06T10:40:00Z",
        "display_title": TALK + " | translate review build",
    }


EN_CHECK_RUNNING = None


def _operator_view(browser, calls, verdict, runs, roles=ROLES, **page):
    ctx, pg = _operator_page(browser, calls, OPERATOR, roles=roles, **page)
    _github(pg, merged=True)
    if verdict is not EN_CHECK_RUNNING:
        _en_check_finished(pg, verdict)
    _wire_pipeline(pg, calls, runs=runs)
    return ctx, pg


STOP_5 = "#add-progress .add-thread__stop:nth-child(5)"


def test_an_operator_starts_the_pipeline_from_the_fifth_stage(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    assert pg.locator("#add-progress .add-thread__stop").count() == 5
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    names = pg.eval_on_selector_all(".sy-modal [data-pipe-input]", "els => els.map(e => e.dataset.pipeInput)")
    dispatch_inputs = yaml.safe_load(PIPELINE_YML)[True]["workflow_dispatch"]["inputs"]
    assert names == [name for name in dispatch_inputs if name != "talk_id"], "the talk card's form, not a second one"
    assert not pg.is_checked(".sy-modal [data-pipe-input='whisper']"), "both videos already have whisper on main"
    assert pg.is_checked(".sy-modal [data-pipe-input='translate']")
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/dispatches")]
    assert len(posts) == 1
    assert posts[0]["body"]["inputs"]["talk_id"] == TALK
    assert posts[0]["body"]["inputs"]["whisper"] == "false"
    assert pg.locator(f'#add-progress .add-focus a[href="{RUN_URL}"]').count() == 1
    assert pg.locator("#add-progress [data-progress-run]").count() == 0
    ctx.close()


def test_a_dismissed_dialog_starts_nothing_and_keeps_the_offer(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "attention", runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress [data-progress-run]", timeout=10000)
    assert pg.locator(f'#add-progress .add-focus a[href="#/review/{TALK}/findings"]').count() == 1
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    assert not [c for c in calls if c["url"].endswith("/dispatches")]
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=5000)
    ctx.close()


@pytest.mark.parametrize(
    ("run", "state"),
    [
        (_pipeline_run("in_progress"), "running"),
        (_pipeline_run("completed", "success"), "done"),
        (_pipeline_run("completed", "failure"), "failed"),
    ],
)
def test_a_run_started_elsewhere_is_rebuilt_from_github(server, browser, run, state):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[run])
    asked = []
    pg.on("request", lambda req: asked.append(req.url) if "subtitle-pipeline.yml/runs" in req.url else None)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + f".add-thread__stop--{state}", timeout=10000)
    assert pg.locator(f'#add-progress a[href="{RUNS}21"]').count() >= 1
    assert asked and "created=%3E%3D2026-12-06T10%3A06%3A00Z" in asked[0], asked
    ctx.close()


def test_a_failed_run_is_started_again_and_the_finished_view_comes_back_to_life(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[_pipeline_run("completed", "failure")])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert len([c for c in calls if c["url"].endswith("/dispatches")]) == 1
    elapsed = pg.locator("#add-progress .add-focus__elapsed")
    before = elapsed.inner_text()
    pg.wait_for_function(
        "t => document.querySelector('#add-progress .add-focus__elapsed').textContent !== t", arg=before, timeout=5000
    )
    ctx.close()


TAB_HIDDEN = """hidden => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}"""


def test_run_again_opens_after_this_tabs_own_run_failed_behind_a_hidden_tab(server, browser):  # noqa: F811
    """Opened by address there are no cards, and the cards' copy of the runs goes stale for good once a
    tick of its poll lands on a hidden tab. The start must not be refused on that copy's word."""
    calls = []
    runs = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=runs)
    pg.add_init_script("window.__SY_PIPELINE_POLL_MS = 200;")
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    pg.evaluate(TAB_HIDDEN, True)
    pg.wait_for_timeout(600)
    runs.append({**_pipeline_run("completed", "failure"), "id": 555})
    pg.evaluate(TAB_HIDDEN, False)
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=5000)
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    ctx.close()


def test_a_quick_run_again_shows_the_new_run_when_the_dispatch_names_none(server, browser):  # noqa: F811
    """GitHub may accept a dispatch with 204 and no run id; the failed run, seconds old, is then not the new one."""
    calls = []
    just_now = (datetime.datetime.now(datetime.UTC) - datetime.timedelta(seconds=30)).strftime("%Y-%m-%dT%H:%M:%SZ")
    failed = {**_pipeline_run("completed", "failure"), "created_at": just_now, "updated_at": just_now}
    ctx, pg = _operator_view(browser, calls, "clean", runs=[failed])

    def accept_without_a_run(route):
        calls.append({"method": "POST", "url": route.request.url})
        route.fulfill(status=204, body="")

    pg.route("**/api.github.com/repos/**/actions/workflows/subtitle-pipeline.yml/dispatches", accept_without_a_run)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    pg.wait_for_timeout(1500)
    assert "add-thread__stop--running" in pg.get_attribute(STOP_5, "class"), "the poll after the dispatch kept it"
    assert len([c for c in calls if c["url"].endswith("/dispatches")]) == 1
    ctx.close()


def test_run_again_takes_its_defaults_from_main_as_it_is_at_the_click(server, browser):  # noqa: F811
    """A failed run's bot PR lands its whisper after the view has ended; the retry must not run whisper again."""
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[_pipeline_run("completed", "failure")])
    tree = [{"path": "meta.yaml", "sha": "m1", "type": "blob"}]
    record = base64.b64encode(json.dumps({"verdict": "clean", "inputs": {f"talks/{TALK}/meta.yaml": "m1"}}).encode())
    pg.route("**/contents/source-check/*", lambda r: _json(r, {"content": record.decode()}))
    pg.route("**/git/trees/main:talks/**", lambda r: _json(r, {"tree": tree}))
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    tree.extend({"path": f"{slug}/source/whisper.json", "sha": "w" + slug, "type": "blob"} for slug in ("A", "B"))
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    assert not pg.is_checked(".sy-modal [data-pipe-input='whisper']"), "both videos have whisper on main now"
    ctx.close()


FETCH_SPY = """(() => {
  const real = window.fetch;
  window.__fetches = [];
  window.fetch = function(url, init) {
    window.__fetches.push({ url: String(url), cache: init && init.cache });
    return real.apply(this, arguments);
  };
})();"""
# The start's own reads of the run list; the view's snapshot asks with `created=`.
START_RUNS = re.compile(r"/actions/workflows/subtitle-pipeline\.yml/runs\?event=workflow_dispatch&per_page=20$")


def test_the_start_reads_the_runs_past_the_http_cache(server, browser):  # noqa: F811
    """GitHub lets the run list be cached for a minute; a start decided on that copy refuses a run that has failed."""
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[_pipeline_run("completed", "failure")])
    pg.add_init_script(FETCH_SPY)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    fetches = pg.evaluate("window.__fetches")
    reads = [f for f in fetches if START_RUNS.search(f["url"])]
    assert [f["cache"] for f in reads] == ["no-store", "no-store"], reads
    workflow = [f for f in fetches if "/contents/.github/workflows/subtitle-pipeline.yml" in f["url"]]
    assert [f["cache"] for f in workflow] == ["no-store"], workflow
    ctx.close()


def _hold_the_start(pg):
    held = []
    pg.route(START_RUNS, lambda route: held.append(route))
    return held


def _let_go(held, runs):
    for route in held:
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"workflow_runs": runs}))
    held.clear()


def test_a_start_waiting_on_github_is_busy_and_opens_one_dialog(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    held = _hold_the_start(pg)
    polls = []
    pg.on("request", lambda req: polls.append(req.url) if "/pulls/9" in req.url or "created=" in req.url else None)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.evaluate("document.querySelector('#add-progress [data-progress-run]').__mine = true")
    pg.click("#add-progress [data-progress-run]")
    busy = "#add-progress [data-progress-run].btn--busy[aria-disabled='true'][aria-busy='true']:not([disabled])"
    pg.wait_for_selector(busy, timeout=5000)
    before = len(polls)
    pg.locator(busy).dispatch_event("click")
    pg.wait_for_timeout(500)
    assert len(polls) == before, "a click on a busy start asks GitHub nothing"
    stamp = pg.locator("#add-progress .add-progress__stamp").inner_text()
    pg.wait_for_timeout(1100)
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_function(
        "t => document.querySelector('#add-progress .add-progress__stamp').textContent !== t", arg=stamp, timeout=5000
    )
    assert pg.locator(busy).count() == 1, "a poll keeps the start busy"
    assert pg.evaluate("document.querySelector('#add-progress [data-progress-run]').__mine === true"), (
        "busy is painted in place: neither the start nor the poll after it draws the view again"
    )
    _let_go(held, [])
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    assert pg.locator(".sy-modal").count() == 1
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_selector(
        "#add-progress [data-progress-run]:not(.btn--busy):not([aria-disabled]):not([aria-busy])", timeout=5000
    )
    ctx.close()


def test_a_start_answered_after_the_view_was_left_opens_no_dialog(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    held = _hold_the_start(pg)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.click("#add-progress [data-progress-run]")
    while not held:  # the route handler runs only while Playwright waits
        pg.wait_for_timeout(50)
    assert held, "the start is asking GitHub"
    pg.evaluate("location.hash = '#/'")
    pg.wait_for_function("addProgress === null")
    _let_go(held, [])
    pg.wait_for_timeout(1000)
    assert pg.locator(".sy-modal").count() == 0
    ctx.close()


TREE_WITH_TALK = {"sha": "op2", "tree": TREE["tree"] + [{"path": f"talks/{TALK}/meta.yaml", "type": "blob"}]}
CARD_RUN = f".talk-item[data-talk-id='{TALK}'] .op-run-btn"
BUSY = ".btn--busy[aria-disabled='true'][aria-busy='true']"
IDLE = ":not(.btn--busy):not([aria-disabled]):not([aria-busy]):not([disabled])"


@pytest.mark.parametrize("left", ["while_github_answers", "with_the_dialog_open"])
def test_a_start_from_the_progress_page_frees_the_talks_card_when_it_ends(server, browser, left):  # noqa: F811
    """The operator goes back to the index mid-start: the card drawn there is busy, and freed with the start."""
    ctx, pg = _operator_view(browser, [], "clean", runs=[], tree=TREE_WITH_TALK)
    held = _hold_the_start(pg) if left == "while_github_answers" else None
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.click("#add-progress [data-progress-run]")
    if held is None:
        pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    else:
        pg.wait_for_selector("#add-progress [data-progress-run]" + BUSY, timeout=5000)
    pg.evaluate("location.hash = '#/'")
    pg.wait_for_selector(CARD_RUN + BUSY, state="attached", timeout=10000)
    if held is None:
        pg.keyboard.press("Escape")
        pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    else:
        _let_go(held, [])
    pg.wait_for_selector(CARD_RUN + IDLE, state="attached", timeout=5000)
    ctx.close()


def test_the_progress_page_shows_a_start_begun_on_the_talks_card(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[], tree=TREE_WITH_TALK)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(CARD_RUN, timeout=10000)
    held = _hold_the_start(pg)
    pg.click(CARD_RUN)
    pg.wait_for_selector(CARD_RUN + BUSY, timeout=5000)
    pg.evaluate(f"location.hash = '#/add/progress/{TALK}/9'")
    pg.wait_for_selector("#add-progress [data-progress-run]" + BUSY, timeout=10000)
    _let_go(held, [])
    pg.wait_for_selector("#add-progress [data-progress-run]" + IDLE, timeout=5000)
    assert pg.locator(".sy-modal").count() == 0, "the card's start is not wanted on another page"
    ctx.close()


def test_a_start_opened_from_the_keyboard_gives_the_focus_back_when_the_dialog_closes(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.focus("#add-progress [data-progress-run]")
    pg.keyboard.press("Enter")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_function("!addProgress.poller.polling && !addProgress.poller.owed")
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_selector("#add-progress [data-progress-run]" + IDLE, timeout=5000)
    pg.wait_for_function(
        "document.activeElement && document.activeElement.matches('[data-progress-run]')", timeout=5000
    )
    ctx.close()


def _failed_run_view(browser, origin):
    """A finished view whose run GitHub can still answer differently: a poll can change what it shows."""
    run = _pipeline_run("completed", "failure")
    ctx, pg = _operator_view(browser, [], "clean", runs=[run])
    pg.goto(f"{origin}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    return ctx, pg, run


def _redrawn(pg, run):
    """Answers the next poll with a run that ended later than it said, and waits for the view to be drawn anew."""
    pg.evaluate("document.querySelector('#add-progress .add-progress').__old = true")
    run["updated_at"] = "2026-12-06T10:52:00Z"
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_function("!document.querySelector('#add-progress .add-progress').__old", timeout=5000)


def test_a_poll_that_changes_nothing_leaves_the_view_as_it_is(server, browser):  # noqa: F811
    """Not drawn again: the focused control keeps its node, and a screen reader is not told it again."""
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.focus("#add-progress [data-progress-run]")
    pg.evaluate("document.querySelector('#add-progress [data-progress-run]').__mine = true")
    stamp = pg.locator("#add-progress .add-progress__stamp").inner_text()
    pg.wait_for_timeout(1100)
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_function(
        "t => document.querySelector('#add-progress .add-progress__stamp').textContent !== t", arg=stamp, timeout=5000
    )
    assert pg.evaluate("document.querySelector('#add-progress [data-progress-run]').__mine === true")
    assert pg.evaluate("document.activeElement.matches('#add-progress [data-progress-run]')")
    ctx.close()


def test_a_poll_that_changes_nothing_while_a_clock_ticks_keeps_the_nodes(server, browser):  # noqa: F811
    """The clocks change every second: what is compared is the view at a fixed time."""
    ctx, pg = _operator_view(browser, [], "clean", runs=[_pipeline_run("in_progress")])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=10000)
    assert pg.locator("#add-progress [data-since]").count() > 0
    link = "#add-progress .add-focus a[data-focus-key='pipeline:run']"
    pg.focus(link)
    pg.evaluate("l => document.querySelector(l).__mine = true", link)
    stamp = pg.locator("#add-progress .add-progress__stamp").inner_text()
    pg.wait_for_timeout(1100)
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_function(
        "t => document.querySelector('#add-progress .add-progress__stamp').textContent !== t", arg=stamp, timeout=5000
    )
    assert pg.evaluate("l => document.querySelector(l).__mine === true", link), "redrawn though nothing changed"
    ctx.close()


def test_the_view_comes_back_over_the_loader_with_the_same_model(server, browser):  # noqa: F811
    """What was last drawn is the view's own node's to remember: the sign-in prompt drawn over it is not the view."""
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.evaluate(
        "talk => { stopAddProgress(); showAddProgressSignedOut({ talkId: talk, pr: 9 }); resumeAddProgressAfterSignIn(); }",
        TALK,
    )
    pg.wait_for_selector("#add-progress .add-thread", timeout=5000)
    ctx.close()


def test_a_redraw_keeps_the_focus_on_the_same_link_of_two_with_one_address(server, browser):  # noqa: F811
    ctx, pg, run = _failed_run_view(browser, server)
    pr_links = f'#add-progress .add-trail__link[href="{PR_URL}"]'
    assert pg.locator(pr_links).count() == 2
    pg.evaluate(f"document.querySelectorAll('{pr_links}')[1].focus()")
    _redrawn(pg, run)
    assert pg.evaluate(f"document.activeElement === document.querySelectorAll('{pr_links}')[1]")
    ctx.close()


def test_a_start_dialog_gives_the_focus_back_to_a_start_drawn_anew_under_it(server, browser):  # noqa: F811
    ctx, pg, run = _failed_run_view(browser, server)
    pg.focus("#add-progress [data-progress-run]")
    pg.keyboard.press("Enter")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    _redrawn(pg, run)
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_function(
        "document.activeElement && document.activeElement.matches('#add-progress [data-progress-run]')", timeout=5000
    )
    ctx.close()


def test_a_failed_en_verdict_still_offers_the_start_next_to_the_findings(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "failed", runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    assert pg.locator("#add-progress .add-focus .btn--primary[data-progress-run]").count() == 1
    assert pg.locator(f'#add-progress .add-focus a[href="#/review/{TALK}/findings"]').count() == 1
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert len([c for c in calls if c["url"].endswith("/dispatches")]) == 1
    ctx.close()


def test_the_pipeline_starts_while_the_en_check_is_still_running(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[])
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    en_running = "#add-progress .add-thread__stop:nth-child(4).add-thread__stop--running[aria-current='step']"
    pg.wait_for_selector(en_running, timeout=10000)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=5000)
    assert re.search(r"1 (з|of) 2", pg.locator("#add-progress .add-focus").inner_text()), (
        "the card is still the EN check's"
    )
    assert pg.locator("#add-progress .add-focus .btn--primary").count() == 1
    assert pg.locator("#add-progress .add-focus .btn--primary[data-progress-run]").count() == 0
    pg.click("#add-progress .add-focus .btn--ghost[data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    assert pg.is_checked(".sy-modal [data-pipe-input='whisper']"), "the talk has no whisper on main yet"
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/dispatches")]
    assert len(posts) == 1
    assert posts[0]["body"]["inputs"]["talk_id"] == TALK
    assert posts[0]["body"]["inputs"]["whisper"] == "true"
    pg.wait_for_selector(en_running, timeout=5000)
    assert pg.locator(f'#add-progress .add-focus a[href="{RUN_URL}"]').count() == 1
    assert pg.locator(f'#add-progress .add-focus a[href="{RUNS}13"]').count() == 1
    assert pg.locator("#add-progress [data-progress-run]").count() == 0
    ctx.close()


def _four_stages_and_no_pipeline_request(pg, origin):
    asked = []
    pg.on("request", lambda req: asked.append(req.url) if "subtitle-pipeline.yml" in req.url else None)
    pg.goto(f"{origin}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=10000)
    pg.wait_for_timeout(500)
    assert pg.locator("#add-progress .add-thread__stop").count() == 4
    assert pg.locator("#add-progress [data-progress-run]").count() == 0
    assert not asked, asked


def test_everyone_else_keeps_four_stages(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    _en_check_finished(pg, "clean")
    _four_stages_and_no_pipeline_request(pg, server)
    ctx.close()


def test_an_operator_who_may_not_spend_llm_keeps_four_stages(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[], roles=ROLES.replace("  llm: true\n", ""))
    _four_stages_and_no_pipeline_request(pg, server)
    ctx.close()


def test_operator_mode_switched_off_keeps_four_stages(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    pg.add_init_script("localStorage.setItem('sy_operator_mode', '0');")
    _four_stages_and_no_pipeline_request(pg, server)
    ctx.close()


def test_roles_landing_after_the_view_is_painted_add_the_stage(server, browser):  # noqa: F811
    held = []
    ctx, pg = _operator_view(browser, [], "clean", runs=[])
    pg.route("**/raw.githubusercontent.com/**/roles.yaml", lambda route: held.append(route))
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=10000)
    assert pg.locator("#add-progress .add-thread__stop").count() == 4
    assert held, "roles.yaml is still on its way"
    held[0].fulfill(status=200, content_type="text/plain", body=ROLES)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    ctx.close()


TOKEN_COLOUR = """([prop, token]) => {
  const probe = document.createElement('span');
  probe.style.setProperty(prop, 'var(' + token + ')');
  document.body.appendChild(probe);
  const value = getComputedStyle(probe).getPropertyValue(prop);
  probe.remove();
  return value;
}"""
STYLE_OF = "([sel, prop]) => getComputedStyle(document.querySelector(sel)).getPropertyValue(prop)"


@pytest.mark.parametrize(
    ("verdict", "family", "focus"), [("attention", "issue", "action"), ("failed", "danger", "failed")]
)
def test_the_en_verdict_shows_in_the_talk_cards_colours(server, browser, verdict, family, focus):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    _en_check_finished(pg, verdict)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    stop = "#add-progress .add-thread__stop:nth-child(4)"
    pg.wait_for_selector(stop + ".add-thread__stop--done", timeout=10000)
    node, name = stop + " .add-thread__node", stop + " .add-thread__name--full"
    assert pg.evaluate(STYLE_OF, [node, "border-top-color"]) == pg.evaluate(
        TOKEN_COLOUR, ["border-top-color", f"--{family}-border"]
    )
    assert pg.evaluate(STYLE_OF, [node, "background-color"]) == pg.evaluate(
        TOKEN_COLOUR, ["background-color", f"--{family}-bg"]
    )
    assert pg.evaluate(STYLE_OF, [name, "color"]) == pg.evaluate(TOKEN_COLOUR, ["color", f"--{family}-fg"])
    mark = "#add-progress .add-trail__row:last-child .add-trail__mark"
    assert pg.evaluate(STYLE_OF, [mark, "color"]) == pg.evaluate(TOKEN_COLOUR, ["color", f"--{family}-fg"])
    assert pg.locator(f"#add-progress .add-focus--{focus}").count() == 1
    assert pg.title().startswith("! ")
    ctx.close()


def test_a_clean_en_verdict_stays_green(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    _en_check_finished(pg, "clean")
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    node = "#add-progress .add-thread__stop:nth-child(4) .add-thread__node"
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=10000)
    assert pg.evaluate(STYLE_OF, [node, "background-color"]) == pg.evaluate(
        TOKEN_COLOUR, ["background-color", "--primary-bg"]
    )
    assert pg.locator("#add-progress .add-focus--done").count() == 1
    ctx.close()


TOTALS = "#add-progress .add-progress__totals"
GAP = STOP_5 + " .add-thread__gap"


def _text(pg, selector):
    return pg.locator(selector).inner_text().strip()


def test_the_time_to_add_the_talk_runs_until_the_en_verdict_and_stops_there(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(TOTALS + " [data-since]", timeout=10000)
    ticking = _text(pg, TOTALS)
    pg.wait_for_function(
        "([sel, t]) => document.querySelector(sel).innerText.trim() !== t", arg=[TOTALS, ticking], timeout=5000
    )
    _en_check_finished(pg, "clean")
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=5000)
    assert pg.locator(TOTALS + " [data-since]").count() == 0
    assert re.search(r"(Загалом|Total) 0:50$", _text(pg, TOTALS)), _text(pg, TOTALS)
    pg.wait_for_timeout(1100)
    assert re.search(r"(Загалом|Total) 0:50$", _text(pg, TOTALS)), "stopped at the verdict"
    assert pg.locator("#add-progress .add-progress__total").count() == 1, "no pipeline stage, no time with it"
    ctx.close()


def test_the_time_with_the_pipeline_and_the_wait_for_it_come_with_a_run_started_by_hand(server, browser):  # noqa: F811
    runs = []
    ctx, pg = _operator_view(browser, [], "clean", runs=runs)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    assert pg.locator("#add-progress .add-progress__total").count() == 1, "no run, no time with it"
    assert pg.locator(GAP + " [data-since]").count() == 1, "the wait ticks while the start is on offer"
    runs.append(_pipeline_run("in_progress"))
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert pg.locator("#add-progress .add-progress__total").count() == 2
    assert pg.locator("#add-progress .add-progress__total:nth-child(2) [data-since]").count() == 1, (
        "ticks while it runs"
    )
    assert pg.locator(GAP + " [data-since]").count() == 0
    assert _text(pg, GAP).endswith("39:10"), "from the verdict at 10:00:50 to the start at 10:40:00"
    gap_box = pg.locator(GAP).bounding_box()
    nodes = [
        pg.locator(f"#add-progress .add-thread__stop:nth-child({i}) .add-thread__node").bounding_box() for i in (4, 5)
    ]
    assert gap_box["y"] + gap_box["height"] <= nodes[0]["y"], "over the thread, clear of its nodes"
    middle = gap_box["x"] + gap_box["width"] / 2
    assert nodes[0]["x"] + nodes[0]["width"] < middle < nodes[1]["x"], "centred on the connector into the pipeline"
    route = pg.locator("#add-progress .add-progress__route").bounding_box()
    assert gap_box["y"] >= route["y"] - 0.5, "inside the thread's own box, not in the space between it and the header"
    ctx.close()


def test_the_wait_for_the_pipeline_fits_a_phone(server, browser):  # noqa: F811
    runs = [_pipeline_run("in_progress")]
    ctx, pg = _operator_view(browser, [], "clean", runs=runs)
    pg.set_viewport_size({"width": 320, "height": 640})
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector(GAP, timeout=10000)
    stop = pg.locator(STOP_5).bounding_box()
    gap_box = pg.locator(GAP).bounding_box()
    assert stop["x"] <= gap_box["x"] and gap_box["x"] + gap_box["width"] <= stop["x"] + stop["width"] + 0.5, (
        "within its own stop's column",
        stop,
        gap_box,
    )
    assert pg.evaluate("document.documentElement.scrollWidth") <= 320
    ctx.close()


def test_the_verdict_counts_from_the_record_a_later_check_run_wrote(server, browser):  # noqa: F811
    """A talk that needed whisper has its verdict from the first write once its whisper was on main (10:20), not
    from the merge's run (whose own write, at 10:00:40, still lacked it)."""
    asked = []
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    _en_check_finished(pg, "clean", writes=["2026-12-06T10:30:00Z", "2026-12-06T10:00:40Z"])
    landed = "whisper (" + TALK + ") / whisper (" + TALK + ", {})"
    jobs = [
        {
            "name": landed.format(slug),
            "status": "completed",
            "conclusion": "success",
            "started_at": "2026-12-06T10:07:00Z",
        }
        for slug in ("A", "B")
    ]
    pg.route("**/actions/runs/13/jobs*", lambda r: _json(r, {"jobs": jobs}))
    landing = [{"commit": {"committer": {"date": "2026-12-06T10:20:00Z"}}}]
    pg.route(re.compile(r"/commits\?sha=main&"), lambda r: _json(r, landing))
    pg.on("request", lambda req: asked.append(req.url) if RECORD_WRITES.search(req.url) else None)
    pg.goto(f"{server}{SPA_URL}#/add/progress/{TALK}/9")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=10000)
    assert re.search(r"(Загалом|Total) 30:00$", _text(pg, TOTALS)), _text(pg, TOTALS)
    assert asked and "since=2026-12-06T10%3A06%3A00Z" in asked[0], asked
    ctx.close()
