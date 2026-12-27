"""E2E for the operator's auto-start on the add-talk progress page: a pipeline start
chosen ahead, fired by the page once the EN check has its verdict. Every GitHub
endpoint is mocked."""

import base64
import datetime
import json
import re

import pytest

from tests.test_spa_add_progress_e2e import (  # noqa: F401
    EN_CHECK_RUNNING,
    SPA_URL,
    STOP_5,
    TALK,
    _en_check_finished,
    _four_stages_and_no_pipeline_request,
    _github,
    _json,
    _operator_view,
    _pipeline_run,
    _run,
    server,
)
from tests.test_spa_auth_actions_e2e import PIPELINE_YML, REVIEW_STATUS_UNASSIGNED, _page, _wire_pipeline
from tests.test_spa_operator_mode_e2e import OPERATOR, OPERATOR_ID
from tests.test_spa_operator_mode_e2e import _page as _operator_page

pytestmark = pytest.mark.e2e

PROGRESS = f"#/add/progress/{TALK}/9"
KEY = f"sy_autostart__{TALK}__9"
BOX = "#add-progress [data-progress-autostart]"
DISPATCHES = re.compile(r"/actions/workflows/subtitle-pipeline\.yml/dispatches$")
CHOSEN = {
    "talk_id": TALK,
    "whisper": True,
    "translate": True,
    "review": False,
    "build": True,
    "timing_source": "auto",
    "dry_run": False,
    "model": "claude-fable-5-2",
    "build_model": "same-as-model",
    "oauth_token": "default",
    "review_issue": True,
}
HIDE = """hidden => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
}"""


def _store(values=None, user=OPERATOR_ID):
    intent = json.dumps({"values": values or CHOSEN, "savedAt": 0, "user": user})
    return f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(intent)});"


def _stored_once(values=None, user=OPERATOR_ID):
    """An init script that puts the choice in this browser before the first load only, not again on a reload."""
    return (
        "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); " + _store(values, user) + " }"
    )


def _kept(pg):
    return pg.evaluate(f"localStorage.getItem({json.dumps(KEY)})")


def _dispatches(calls):
    return [c for c in calls if c["method"] == "POST" and c["url"].endswith("/dispatches")]


def _repolled(pg, times=2):
    for _ in range(times):
        pg.evaluate("addProgress.poller.repoll()")
        pg.wait_for_timeout(300)


def _poll_over(pg):
    pg.wait_for_function("() => !addProgress.poller.polling", polling=50)


def _next_poll(pg):
    """The poll the page has booked, begun and ended (or held, if the page may not ask). The clock that brings it on
    also times the page's requests: it moves only while none is on its way, and in one jump, because a clock run
    through that minute ends the poll it has just begun."""
    _poll_over(pg)
    pg.clock.fast_forward(65000)
    _poll_over(pg)


def _verdict_starts_the_run(pg):
    """The verdict comes between two polls: seen by one already on its way, it would have the clock moved on over the
    start's own requests."""
    _poll_over(pg)
    _en_check_finished(pg, "clean")
    _next_poll(pg)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running")


def _open_choice(pg):
    pg.click(BOX)
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("() => document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)


def _choose(pg):
    _open_choice(pg)
    assert pg.locator(".sy-modal-btn.primary").inner_text() in ("Зберегти для автозапуску", "Save for auto-start")
    assert pg.is_checked(".sy-modal [data-pipe-input='whisper']"), "no whisper on main yet: the dialog's own default"
    pg.select_option(".sy-modal [data-pipe-input='model']", "claude-fable-5-2")
    pg.uncheck(".sy-modal [data-pipe-input='review']")
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(BOX + ":checked", timeout=5000)


def _early(browser, origin, calls, init=None, runs=None):
    ctx, pg = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[] if runs is None else runs)
    if init:
        pg.add_init_script(init)
    pg.goto(f"{origin}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    return ctx, pg


def test_a_choice_made_before_the_verdict_starts_the_run_when_it_comes(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _early(browser, server, calls)
    assert not pg.is_checked(BOX)
    _choose(pg)
    assert "claude-fable-5-2" in pg.locator("#add-progress .add-autostart__chosen").inner_text()
    note = pg.locator("#add-progress .add-progress__note").inner_text()
    assert "Вкладку можна закрити" not in note and "You can close this tab" not in note
    stored = json.loads(_kept(pg))
    assert stored["values"]["model"] == "claude-fable-5-2"
    assert stored["user"] == OPERATOR_ID
    assert not _dispatches(calls), "nothing before the verdict"
    _en_check_finished(pg, "clean")
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    posts = _dispatches(calls)
    assert len(posts) == 1
    sent = posts[0]["body"]["inputs"]
    assert sent["talk_id"] == TALK
    assert sent["model"] == "claude-fable-5-2"
    assert sent["review"] == "false"
    assert sent["whisper"] == "true" and sent["translate"] == "true" and sent["build"] == "true"
    assert _kept(pg) is None
    assert pg.locator(BOX).count() == 0
    _repolled(pg)
    assert len(_dispatches(calls)) == 1
    ctx.close()


def test_a_hidden_tab_fires_at_the_verdict_without_being_shown(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[])
    pg.clock.install()
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _choose(pg)
    pg.evaluate(HIDE, True)
    _verdict_starts_the_run(pg)
    assert pg.evaluate("document.hidden")
    assert len(_dispatches(calls)) == 1
    ctx.close()


@pytest.mark.parametrize("verdict", ["clean", "failed"])
def test_a_page_opened_after_the_verdict_fires_a_stored_choice_once(server, browser, verdict):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, verdict, runs=[])
    pg.add_init_script(_stored_once())
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=10000)
    _repolled(pg)
    posts = _dispatches(calls)
    assert len(posts) == 1
    assert posts[0]["body"]["inputs"]["model"] == "claude-fable-5-2"
    ctx.close()


def test_a_choice_stays_through_a_reload(server, browser):  # noqa: F811
    ctx, pg = _early(browser, server, [])
    _choose(pg)
    pg.reload()
    pg.wait_for_selector(BOX + ":checked", timeout=10000)
    assert "claude-fable-5-2" in pg.locator("#add-progress .add-autostart__chosen").inner_text()
    ctx.close()


def test_unticking_cancels_the_choice(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _early(browser, server, calls)
    _choose(pg)
    pg.click(BOX)
    pg.wait_for_selector(BOX + ":not(:checked)", timeout=5000)
    assert pg.locator(".sy-modal").count() == 0, "no dialog to cancel"
    assert _kept(pg) is None
    _en_check_finished(pg, "clean")
    _repolled(pg)
    assert not _dispatches(calls)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=5000)
    ctx.close()


def test_a_dismissed_dialog_leaves_the_box_unticked_and_nothing_stored(server, browser):  # noqa: F811
    ctx, pg = _early(browser, server, [])
    _open_choice(pg)
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_timeout(300)
    assert not pg.is_checked(BOX)
    assert _kept(pg) is None
    ctx.close()


def test_a_choice_the_workflow_refuses_at_save_is_not_stored(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], EN_CHECK_RUNNING, runs=[])
    required = PIPELINE_YML.replace(
        "    inputs:\n",
        "    inputs:\n      reviewer:\n        description: 'Who reviews'\n        required: true\n        type: string\n",
        1,
    )
    pg.route(
        "**/api.github.com/repos/**/contents/.github/workflows/subtitle-pipeline.yml*",
        lambda r: _json(r, {"encoding": "base64", "content": base64.b64encode(required.encode()).decode()}),
    )
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _open_choice(pg)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_function(
        "() => document.getElementById('toast').textContent.includes('reviewer is required')", timeout=5000
    )
    assert not pg.is_checked(BOX)
    assert _kept(pg) is None
    ctx.close()


def test_a_browser_that_refuses_to_keep_the_choice_says_so(server, browser):  # noqa: F811
    blocked = (
        "const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) {"
        " if (String(k).indexOf('sy_autostart__') === 0) throw new DOMException('denied', 'SecurityError');"
        " return set.call(this, k, v); };"
    )
    ctx, pg = _early(browser, server, [], init=blocked)
    _open_choice(pg)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_function(
        "() => ['Автозапуск не збережено', 'Auto-start was not saved']"
        ".some(t => document.getElementById('toast').textContent.includes(t))",
        timeout=5000,
    )
    assert not pg.is_checked(BOX)
    ctx.close()


def test_a_verdict_that_comes_while_the_dialog_is_open_fires_on_save(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _early(browser, server, calls)
    _open_choice(pg)
    _en_check_finished(pg, "clean")
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=5000)
    assert not _dispatches(calls)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert len(_dispatches(calls)) == 1
    ctx.close()


def test_a_start_by_hand_under_way_at_the_verdict_keeps_the_choice_and_it_fires_when_that_is_dismissed(
    server,  # noqa: F811
    browser,
):
    calls = []
    ctx, pg = _early(browser, server, calls, init=_stored_once())
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    _en_check_finished(pg, "clean")
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=5000)
    pg.wait_for_timeout(300)
    assert not _dispatches(calls)
    assert _kept(pg) is not None, "the choice outlives the start by hand while that is under way"
    pg.keyboard.press("Escape")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    posts = _dispatches(calls)
    assert len(posts) == 1
    assert posts[0]["body"]["inputs"]["model"] == "claude-fable-5-2"
    ctx.close()


def test_a_page_signed_out_meanwhile_keeps_the_choice_and_starts_nothing(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _early(browser, server, calls, init=_stored_once())
    pg.evaluate("localStorage.removeItem('sy_gh_token')")
    _en_check_finished(pg, "clean")
    _repolled(pg)
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(4).add-thread__stop--done", timeout=5000)
    assert not _dispatches(calls)
    assert _kept(pg) is not None
    ctx.close()


def test_a_run_that_already_exists_spends_the_choice_without_a_start(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[_pipeline_run("completed", "failure")])
    pg.add_init_script(_stored_once())
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    pg.wait_for_function(f"() => localStorage.getItem({json.dumps(KEY)}) === null", timeout=5000)
    _repolled(pg)
    assert not _dispatches(calls)
    ctx.close()


def test_another_operators_choice_in_this_browser_is_neither_shown_fired_nor_spent(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _early(browser, server, calls, init=_stored_once(user=42))
    assert not pg.is_checked(BOX)
    _en_check_finished(pg, "clean")
    _repolled(pg)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=5000)
    assert not _dispatches(calls)
    assert json.loads(_kept(pg))["user"] == 42
    ctx.close()


class _SameContext:
    """Stands in for the browser so that a helper opens its page in a context that is already open."""

    def __init__(self, ctx):
        self.ctx = ctx

    def new_context(self, **_):
        return self.ctx


def test_two_tabs_on_the_talk_start_it_once(server, browser):  # noqa: F811
    """Both tabs reach the decision before either dispatch is answered: only taking the choice stops the second."""
    calls = []
    ctx, first = _operator_view(browser, calls, "clean", runs=[])
    _, second = _operator_view(_SameContext(ctx), calls, "clean", runs=[])
    held = []
    for pg in (first, second):
        pg.route(DISPATCHES, lambda route: held.append(route))
    first.goto(f"{server}{SPA_URL}")
    first.evaluate(_store())
    first.evaluate(f"location.hash = {json.dumps(PROGRESS)}")
    second.goto(f"{server}{SPA_URL}{PROGRESS}")
    for pg in (first, second):
        pg.wait_for_selector("#add-progress .add-thread", timeout=10000)
    for pg in (first, second):
        _repolled(pg)
    first.wait_for_timeout(500)
    assert len(held) == 1
    for route in held:
        route.fulfill(status=204, body="")
    ctx.close()


def test_a_choice_changed_in_another_tab_shows_here(server, browser):  # noqa: F811
    ctx, first = _early(browser, server, [])
    _, second = _operator_view(_SameContext(ctx), [], EN_CHECK_RUNNING, runs=[])
    second.goto(f"{server}{SPA_URL}{PROGRESS}")
    second.wait_for_selector(BOX, timeout=10000)
    _choose(first)
    second.wait_for_selector(BOX + ":checked", timeout=5000)
    first.click(BOX)
    second.wait_for_selector(BOX + ":not(:checked)", timeout=5000)
    ctx.close()


def test_a_choice_stored_behind_the_pages_back_shows_at_its_next_poll(server, browser):  # noqa: F811
    ctx, pg = _early(browser, server, [])
    pg.evaluate(_store())
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(BOX + ":checked", timeout=5000)
    ctx.close()


@pytest.mark.parametrize("cause", ["dispatch_failed", "choice_refused"])
def test_a_problem_goes_once_a_run_comes_after_all(server, browser, cause):  # noqa: F811
    """A dispatch that failed may yet have started one; a start from the card elsewhere is one too."""
    calls = []
    runs = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=runs)
    if cause == "dispatch_failed":
        pg.route(DISPATCHES, lambda r: _json(r, {"message": "Server Error"}, 502))
    choice = dict(CHOSEN, model="claude-retired-1") if cause == "choice_refused" else None
    pg.add_init_script(_stored_once(choice))
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector("#add-progress .add-autostart__problem", timeout=10000)
    runs.append(_pipeline_run("in_progress"))
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert pg.locator("#add-progress .add-autostart__problem").count() == 0
    ctx.close()


def test_a_choice_the_workflow_no_longer_takes_says_so_and_leaves_the_start(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    pg.add_init_script(_stored_once(dict(CHOSEN, model="claude-retired-1")))
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector("#add-progress .add-autostart__problem", timeout=10000)
    assert "claude-retired-1" in pg.locator("#add-progress .add-autostart__problem").inner_text()
    assert pg.locator("#add-progress [data-progress-run]").count() == 1
    assert _kept(pg) is None, "tried once, not again"
    _repolled(pg)
    assert not _dispatches(calls)
    pg.click("#add-progress [data-progress-run]")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert len(_dispatches(calls)) == 1
    assert pg.locator("#add-progress .add-autostart__problem").count() == 0, "started by hand: nothing left to say"
    ctx.close()


def test_everyone_else_sees_no_auto_start_and_starts_nothing(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    _en_check_finished(pg, "clean")
    _wire_pipeline(pg, calls, runs=[])
    pg.add_init_script(_store())
    _four_stages_and_no_pipeline_request(pg, server)
    assert pg.locator(BOX).count() == 0
    assert not _dispatches(calls)
    ctx.close()


def test_a_choice_saved_from_the_keyboard_leaves_the_focus_on_the_checkbox(server, browser):  # noqa: F811
    ctx, pg = _early(browser, server, [])
    pg.focus(BOX)
    pg.keyboard.press("Space")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("() => document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    pg.keyboard.press("Enter")
    pg.wait_for_selector(BOX + ":checked", timeout=5000)
    pg.wait_for_function(
        f"() => document.activeElement && document.activeElement.matches({json.dumps(BOX)})", timeout=5000
    )
    ctx.close()


def test_the_checkbox_gets_the_focus_back_though_a_poll_redrew_it_under_the_dialog(server, browser):  # noqa: F811
    ctx, pg = _early(browser, server, [])
    pg.focus(BOX)
    pg.keyboard.press("Space")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("() => document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    pg.evaluate("document.querySelector('#add-progress .add-progress').__old = true")
    whisper = "whisper (" + TALK + ") / whisper (" + TALK + ", {})"
    both_heard = [
        {"name": "discover", "status": "completed", "conclusion": "success", "started_at": "2026-12-06T10:06:10Z"},
        {
            "name": whisper.format("A"),
            "status": "completed",
            "conclusion": "success",
            "started_at": "2026-12-06T10:07:00Z",
        },
        {
            "name": whisper.format("B"),
            "status": "completed",
            "conclusion": "success",
            "started_at": "2026-12-06T10:07:00Z",
        },
    ]
    pg.route("**/actions/runs/13/jobs*", lambda r: _json(r, {"jobs": both_heard}))
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_function("() => !document.querySelector('#add-progress .add-progress').__old", timeout=5000)
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_function(
        f"() => document.activeElement && document.activeElement.matches({json.dumps(BOX)})", timeout=5000
    )
    ctx.close()


def test_a_choice_is_checked_against_the_workflow_as_it_is_when_it_fires(server, browser):  # noqa: F811
    """The page read the workflow for the dialog; one changed since must not be dispatched from that copy."""
    calls = []
    ctx, pg = _early(browser, server, calls)
    _choose(pg)
    retired = PIPELINE_YML.replace("          - claude-fable-5-2\n", "")
    pg.route(
        "**/api.github.com/repos/**/contents/.github/workflows/subtitle-pipeline.yml*",
        lambda r: _json(r, {"encoding": "base64", "content": base64.b64encode(retired.encode()).decode()}),
    )
    _en_check_finished(pg, "clean")
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-autostart__problem", timeout=5000)
    assert "claude-fable-5-2" in pg.locator("#add-progress .add-autostart__problem").inner_text()
    assert not _dispatches(calls)
    ctx.close()


def _held_hidden(pg):
    pg.evaluate(HIDE, True)
    _next_poll(pg)
    assert pg.evaluate("addProgress.poller.waitingVisible"), "held for the tab to be shown"


def test_a_hidden_tab_on_hold_wakes_for_a_choice_saved_in_another_tab(server, browser):  # noqa: F811
    calls = []
    ctx, hidden = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[])
    hidden.clock.install()
    hidden.goto(f"{server}{SPA_URL}{PROGRESS}")
    hidden.wait_for_selector(BOX, timeout=10000)
    _held_hidden(hidden)
    _, other = _operator_view(_SameContext(ctx), calls, EN_CHECK_RUNNING, runs=[])
    other.goto(f"{server}{SPA_URL}{PROGRESS}")
    other.wait_for_selector(BOX, timeout=10000)
    other.evaluate(_store())
    other.close()
    hidden.wait_for_selector(BOX + ":checked", state="attached", timeout=5000)
    _verdict_starts_the_run(hidden)
    assert hidden.evaluate("document.hidden")
    assert len(_dispatches(calls)) == 1
    ctx.close()


def test_a_hidden_tab_whose_choice_cannot_fire_stops_asking(server, browser):  # noqa: F811
    """Operator mode switched off: the choice stays, but nothing here may fire it, so nothing is asked unseen."""
    ctx, pg = _operator_view(browser, [], EN_CHECK_RUNNING, runs=[])
    pg.add_init_script(_stored_once())
    pg.clock.install()
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    asked = []
    pg.on("request", lambda req: asked.append(req.url) if "source-check.yml/runs" in req.url else None)
    pg.evaluate(HIDE, True)
    _next_poll(pg)
    assert asked, "a hidden tab with a choice to fire goes on asking"
    pg.evaluate("localStorage.setItem('sy_operator_mode', '0')")
    _next_poll(pg)
    assert pg.evaluate("addProgress.poller.waitingVisible"), "held: nothing here may fire the choice"
    before = len(asked)
    for _ in range(3):
        _next_poll(pg)
    assert len(asked) == before
    assert _kept(pg) is not None
    ctx.close()


LOCK_SPY = """(() => {
  window.__lock = { held: 0, log: [] };
  const locks = Object.getPrototypeOf(navigator.locks);
  const request = locks.request;
  locks.request = function (name, ...rest) {
    const callback = rest.pop();
    return request.call(this, name, ...rest, async (lock) => {
      window.__lock.held++;
      window.__lock.log.push('in');
      try { return await callback(lock); } finally { window.__lock.held--; window.__lock.log.push('out'); }
    });
  };
  const fetch0 = window.fetch;
  window.fetch = function (url) {
    if (String(url).endsWith('/dispatches')) window.__lock.log.push('dispatch held=' + window.__lock.held);
    return fetch0.apply(this, arguments);
  };
})();"""


@pytest.mark.parametrize("answer", ["accepted", "failed"])
def test_the_choice_is_taken_and_dispatched_inside_one_held_lock(server, browser, answer):  # noqa: F811
    """localStorage removals reach other processes late: the lock is held until the run is sent, not just the take,
    and let go however the dispatch ends."""
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    if answer == "failed":
        pg.route(DISPATCHES, lambda r: _json(r, {"message": "Server Error"}, 502))
    pg.add_init_script(_stored_once())
    pg.add_init_script(LOCK_SPY)
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_function("() => window.__lock.log.includes('out')", timeout=10000)
    assert pg.evaluate("window.__lock.log") == ["in", "dispatch held=1", "out"]
    assert pg.evaluate("window.__lock.held") == 0
    ctx.close()


def test_a_hidden_tab_held_with_operator_mode_off_wakes_when_another_tab_turns_it_on(server, browser):  # noqa: F811
    calls = []
    ctx, hidden = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[])
    hidden.add_init_script(_stored_once())
    hidden.clock.install()
    hidden.goto(f"{server}{SPA_URL}{PROGRESS}")
    hidden.wait_for_selector(BOX + ":checked", timeout=10000)
    hidden.evaluate("localStorage.setItem('sy_operator_mode', '0')")
    _held_hidden(hidden)
    _en_check_finished(hidden, "clean")
    _, other = _operator_view(_SameContext(ctx), calls, EN_CHECK_RUNNING, runs=[])
    other.goto(f"{server}{SPA_URL}")
    other.evaluate("localStorage.setItem('sy_operator_mode', '0'); localStorage.setItem('sy_operator_mode', '1')")
    for _ in range(20):
        hidden.wait_for_timeout(250)
        if _dispatches(calls):
            break
    assert hidden.evaluate("document.hidden")
    assert len(_dispatches(calls)) == 1
    ctx.close()


UNHANDLED = (
    "window.__unhandled = []; addEventListener('unhandledrejection', e => window.__unhandled.push(String(e.reason)));"
)


@pytest.mark.parametrize("when", ["before_the_grant", "after_the_grant"])
def test_a_lock_that_rejects_is_neither_unhandled_nor_a_second_start(server, browser, when):  # noqa: F811
    """Refused before it is granted, the lock is no reason to drop the start: it goes as on a browser without the
    API. Rejected after the callback ran (the start was made), nothing is started again."""
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    warned = []
    pg.on("console", lambda m: warned.append(m.text) if "Auto-start" in m.text else None)
    pg.add_init_script(_stored_once())
    pg.add_init_script(UNHANDLED)
    stub = (
        "Object.getPrototypeOf(navigator.locks).request = () => Promise.reject(new DOMException('denied', 'SecurityError'));"
        if when == "before_the_grant"
        else "Object.getPrototypeOf(navigator.locks).request = (name, callback) => Promise.resolve(callback({ name }))"
        ".then(() => Promise.reject(new Error('lost after the grant')));"
    )
    pg.add_init_script(stub)
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=10000)
    _repolled(pg)
    assert len(_dispatches(calls)) == 1
    assert pg.evaluate("window.__unhandled") == []
    assert warned, "the rejection is logged"
    ctx.close()


def test_a_view_left_while_the_lock_was_awaited_takes_and_sends_nothing(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    pg.add_init_script(_stored_once())
    pg.add_init_script(
        "window.__granted = []; Object.getPrototypeOf(navigator.locks).request = (name, callback) =>"
        " new Promise((resolve, reject) =>"
        " window.__granted.push(() => Promise.resolve(callback({ name })).then(resolve, reject)));"
    )
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=10000)
    pg.wait_for_function("() => window.__granted.length > 0", timeout=5000)
    pg.evaluate("location.hash = '#/add/progress/2002-02-03_Another-Talk/10'")
    pg.wait_for_function("() => addProgress && addProgress.talkId === '2002-02-03_Another-Talk'", timeout=5000)
    pg.evaluate("window.__granted.splice(0).forEach((grant) => grant())")
    pg.wait_for_timeout(800)
    assert not _dispatches(calls)
    assert _kept(pg) is not None
    ctx.close()


def _before_the_merge(browser, calls, setup_running=False):
    """An operator's view of the PR, not merged yet: the setup still running, or done with the merge to come."""
    ctx, pg = _operator_page(browser, calls, OPERATOR)
    _github(pg, merged=False)
    _wire_pipeline(pg, calls, runs=[])
    pg.route("**/git/trees/head2:talks/**", lambda r: _json(r, {"message": "Not Found"}, 404))
    if setup_running:
        pg.route("**/pulls/9/commits*", lambda r: _json(r, [{"sha": "raw1"}]))
        pg.route(
            "**/actions/workflows/new-talk.yml/runs*",
            lambda r: _json(r, {"workflow_runs": [_run(11, "raw1", "in_progress", None)]}),
        )
    return ctx, pg


def test_a_choice_made_while_the_setup_runs_fires_after_the_merge_and_the_verdict(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _before_the_merge(browser, calls, setup_running=True)
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(2).add-thread__stop--running", timeout=10000)
    pg.wait_for_selector(BOX, timeout=5000)
    _choose(pg)
    _github(pg, merged=False)
    pg.route("**/git/trees/head2:talks/**", lambda r: _json(r, {"message": "Not Found"}, 404))
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-thread__stop:nth-child(3).add-thread__stop--running", timeout=5000)
    assert pg.is_checked(BOX), "the choice is there through the merge"
    assert not _dispatches(calls)
    _github(pg, merged=True)
    _en_check_finished(pg, "clean")
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    posts = _dispatches(calls)
    assert len(posts) == 1
    sent = posts[0]["body"]["inputs"]
    assert sent["model"] == "claude-fable-5-2" and sent["review"] == "false" and sent["whisper"] == "true"
    ctx.close()


def test_a_choice_made_before_the_merge_is_cancelled_when_the_pr_is_closed_unmerged(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _before_the_merge(browser, calls)
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _choose(pg)
    closed = {
        "number": 9,
        "html_url": "https://github.com/sy-tools/sy-subtitles/pull/9",
        "title": "Add Brand New Talk",
        "state": "closed",
        "merged": False,
        "merged_at": None,
        "merge_commit_sha": None,
        "auto_merge": None,
        "mergeable_state": "clean",
        "head": {"ref": f"add-talk/{TALK}--tester--100000", "sha": "head2"},
        "created_at": "2026-12-06T10:00:00Z",
    }
    pg.route("**/repos/sy-tools/sy-subtitles/pulls/9", lambda r: _json(r, closed))
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-autostart__problem", timeout=5000)
    assert pg.locator(BOX).count() == 0
    assert _kept(pg) is None
    _repolled(pg)
    assert not _dispatches(calls)
    ctx.close()


def test_before_the_merge_the_dialog_takes_its_defaults_from_the_pr_head(server, browser):  # noqa: F811
    ctx, pg = _before_the_merge(browser, [])
    head_tree = [{"path": "meta.yaml", "sha": "m1", "type": "blob"}] + [
        {"path": f"{slug}/source/whisper.json", "sha": "w" + slug, "type": "blob"} for slug in ("A", "B")
    ]
    pg.route("**/git/trees/head2:talks/**", lambda r: _json(r, {"tree": head_tree}))
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _open_choice(pg)
    assert not pg.is_checked(".sy-modal [data-pipe-input='whisper']"), "the PR head has whisper for both videos"
    ctx.close()


def test_a_choice_made_during_setup_is_cancelled_when_the_pr_turns_out_not_to_add_the_talk(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _before_the_merge(browser, calls, setup_running=True)
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _choose(pg)
    pg.route("**/actions/workflows/new-talk.yml/runs*", lambda r: _json(r, {"workflow_runs": [_run(11, "raw1")]}))
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector("#add-progress .add-autostart__problem", timeout=5000)
    problem = pg.locator("#add-progress .add-autostart__problem").inner_text()
    assert "не додає" in problem or "does not add" in problem, problem
    assert pg.locator(BOX).count() == 0
    assert _kept(pg) is None
    assert not _dispatches(calls)
    ctx.close()


TOAST = "document.getElementById('toast').textContent"


def test_a_settings_read_refused_says_what_could_not_be_read(server, browser):  # noqa: F811
    ctx, pg = _before_the_merge(browser, [])
    pg.route("**/git/trees/head2:talks/**", lambda r: _json(r, {"message": "Resource not accessible"}, 403))
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    pg.click(BOX)
    pg.wait_for_function(f"() => {TOAST}.includes('Resource not accessible')", timeout=5000)
    toast = pg.evaluate(TOAST)
    assert "файли промови" in toast or "talk’s files" in toast, toast
    assert "Actions" not in toast and "pipeline" not in toast.lower(), "nothing was being started: " + toast
    assert pg.locator(".sy-modal .pipe-form").count() == 0
    assert not pg.is_checked(BOX)
    ctx.close()


def test_a_settings_read_with_an_expired_session_signs_out_as_everywhere(server, browser):  # noqa: F811
    ctx, pg = _before_the_merge(browser, [])
    pg.route("**/git/trees/head2:talks/**", lambda r: _json(r, {"message": "Bad credentials"}, 401))
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    pg.click(BOX)
    pg.wait_for_function(
        f"() => ['Сесія GitHub недійсна', 'GitHub session invalid'].some((t) => {TOAST}.includes(t))", timeout=5000
    )
    pg.wait_for_selector('#add-progress a[href="https://github.com/sy-tools/sy-subtitles/pull/9"]', timeout=5000)
    assert pg.evaluate("localStorage.getItem('sy_gh_token')") is None
    assert pg.locator(BOX).count() == 0
    ctx.close()


CONNECTOR_STYLE = "sel => getComputedStyle(document.querySelector(sel), '::before').borderTopStyle"


def test_a_choice_made_ahead_draws_the_way_into_the_pipeline_and_its_start_has_no_wait(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _early(browser, server, calls)
    assert pg.evaluate(CONNECTOR_STYLE, STOP_5) == "dashed"
    _choose(pg)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--planned", timeout=5000)
    assert pg.evaluate(CONNECTOR_STYLE, STOP_5) == "solid"
    assert pg.locator(STOP_5 + ".add-thread__stop--lit").count() == 0, "neutral until the EN check is done"
    just_now = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    _en_check_finished(pg, "clean")
    pg.route(
        "**/actions/workflows/source-check.yml/runs*",
        lambda r: _json(r, {"workflow_runs": [{**_run(13, "merge3"), "updated_at": just_now}]}),
    )
    pg.evaluate("addProgress.poller.repoll()")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=5000)
    assert len(_dispatches(calls)) == 1
    assert pg.locator("#add-progress .add-progress__total").count() == 2
    _repolled(pg)
    assert pg.locator("#add-progress .add-thread__gap").count() == 0, "fired by the page open at the verdict"
    ctx.close()


def test_an_auto_start_fired_on_a_page_reopened_long_after_the_verdict_shows_the_wait(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    pg.add_init_script(_stored_once())
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=10000)
    assert len(_dispatches(calls)) == 1
    pg.wait_for_selector(STOP_5 + " .add-thread__gap", timeout=5000)
    assert pg.locator(STOP_5 + " .add-thread__gap [data-since]").count() == 0, "fixed at the start"
    ctx.close()


def test_unticking_the_choice_dashes_the_way_again(server, browser):  # noqa: F811
    ctx, pg = _early(browser, server, [])
    _choose(pg)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--planned", timeout=5000)
    pg.click(BOX)
    pg.wait_for_selector(BOX + ":not(:checked)", timeout=5000)
    assert pg.locator(STOP_5 + ".add-thread__stop--planned").count() == 0
    assert pg.evaluate(CONNECTOR_STYLE, STOP_5) == "dashed"
    ctx.close()
