"""E2E for the operator's auto-start on the add-talk progress page: a pipeline start
chosen ahead, fired by the page once the EN check has its verdict. Every GitHub
endpoint is mocked."""

import json

import pytest

from tests.test_spa_add_progress_e2e import (  # noqa: F401
    EN_CHECK_RUNNING,
    SPA_URL,
    STOP_5,
    TALK,
    _en_check_finished,
    _four_stages_and_no_pipeline_request,
    _github,
    _operator_view,
    _pipeline_run,
    server,
)
from tests.test_spa_auth_actions_e2e import REVIEW_STATUS_UNASSIGNED, _page, _wire_pipeline

pytestmark = pytest.mark.e2e

PROGRESS = f"#/add/progress/{TALK}/9"
KEY = f"sy_autostart__{TALK}__9"
BOX = "#add-progress [data-progress-autostart]"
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


def _stored(values=None):
    """An init script: the choice is in this browser before the page loads."""
    intent = json.dumps({"values": values or CHOSEN, "savedAt": 0})
    return f"localStorage.setItem({json.dumps(KEY)}, {json.dumps(intent)});"


def _dispatches(calls):
    return [c for c in calls if c["method"] == "POST" and c["url"].endswith("/dispatches")]


def _repolled(pg, times=2):
    for _ in range(times):
        pg.evaluate("addProgress.poller.repoll()")
        pg.wait_for_timeout(300)


def _choose(pg):
    pg.click(BOX)
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    assert pg.locator(".sy-modal-btn.primary").inner_text() in ("Зберегти для автозапуску", "Save for auto-start")
    assert pg.is_checked(".sy-modal [data-pipe-input='whisper']"), "no whisper on main yet: the dialog's own default"
    pg.select_option(".sy-modal [data-pipe-input='model']", "claude-fable-5-2")
    pg.uncheck(".sy-modal [data-pipe-input='review']")
    pg.click(".sy-modal-btn.primary")
    pg.wait_for_selector(BOX + ":checked", timeout=5000)


def test_a_choice_made_before_the_verdict_starts_the_run_when_it_comes(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[])
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    assert not pg.is_checked(BOX)
    _choose(pg)
    assert "claude-fable-5-2" in pg.locator("#add-progress .add-autostart__chosen").inner_text()
    note = pg.locator("#add-progress .add-progress__note").inner_text()
    assert "Вкладку можна закрити" not in note and "You can close this tab" not in note
    stored = json.loads(pg.evaluate(f"localStorage.getItem({json.dumps(KEY)})"))
    assert stored["values"]["model"] == "claude-fable-5-2"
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
    assert pg.evaluate(f"localStorage.getItem({json.dumps(KEY)})") is None
    assert pg.locator(BOX).count() == 0
    _repolled(pg)
    assert len(_dispatches(calls)) == 1
    ctx.close()


@pytest.mark.parametrize("verdict", ["clean", "failed"])
def test_a_page_opened_after_the_verdict_fires_a_stored_choice_once(server, browser, verdict):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, verdict, runs=[])
    pg.add_init_script(
        f"if (!sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1'); {_stored()} }}"
    )
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--running", timeout=10000)
    _repolled(pg)
    posts = _dispatches(calls)
    assert len(posts) == 1
    assert posts[0]["body"]["inputs"]["model"] == "claude-fable-5-2"
    ctx.close()


def test_a_choice_stays_through_a_reload(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], EN_CHECK_RUNNING, runs=[])
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _choose(pg)
    pg.reload()
    pg.wait_for_selector(BOX + ":checked", timeout=10000)
    assert "claude-fable-5-2" in pg.locator("#add-progress .add-autostart__chosen").inner_text()
    ctx.close()


def test_unticking_cancels_the_choice(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, EN_CHECK_RUNNING, runs=[])
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    _choose(pg)
    pg.click(BOX)
    pg.wait_for_selector(BOX + ":not(:checked)", timeout=5000)
    assert pg.locator(".sy-modal").count() == 0, "no dialog to cancel"
    assert pg.evaluate(f"localStorage.getItem({json.dumps(KEY)})") is None
    _en_check_finished(pg, "clean")
    _repolled(pg)
    assert not _dispatches(calls)
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--offer", timeout=5000)
    ctx.close()


def test_a_run_that_already_exists_spends_the_choice_without_a_start(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[_pipeline_run("completed", "failure")])
    pg.add_init_script(_stored())
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(STOP_5 + ".add-thread__stop--failed", timeout=10000)
    pg.wait_for_function(f"localStorage.getItem({json.dumps(KEY)}) === null", timeout=5000)
    _repolled(pg)
    assert not _dispatches(calls)
    ctx.close()


class _SameContext:
    """Stands in for the browser so that a helper opens its page in a context that is already open."""

    def __init__(self, ctx):
        self.ctx = ctx

    def new_context(self, **_):
        return self.ctx


def test_two_tabs_on_the_talk_start_it_once(server, browser):  # noqa: F811
    calls = []
    ctx, first = _operator_view(browser, calls, "clean", runs=[])
    _, second = _operator_view(_SameContext(ctx), calls, "clean", runs=[])
    first.goto(f"{server}{SPA_URL}")
    first.evaluate(_stored())
    first.evaluate(f"location.hash = {json.dumps(PROGRESS)}")
    second.goto(f"{server}{SPA_URL}{PROGRESS}")
    for pg in (first, second):
        pg.wait_for_selector("#add-progress .add-thread", timeout=10000)
    for pg in (first, second):
        _repolled(pg)
    assert len(_dispatches(calls)) == 1
    ctx.close()


def test_a_choice_the_workflow_no_longer_takes_says_so_and_leaves_the_start(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _operator_view(browser, calls, "clean", runs=[])
    pg.add_init_script(
        "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); "
        + _stored(dict(CHOSEN, model="claude-retired-1"))
        + " }"
    )
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector("#add-progress .add-autostart__problem", timeout=10000)
    assert "claude-retired-1" in pg.locator("#add-progress .add-autostart__problem").inner_text()
    assert pg.locator("#add-progress [data-progress-run]").count() == 1
    assert pg.evaluate(f"localStorage.getItem({json.dumps(KEY)})") is None, "tried once, not again"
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
    pg.add_init_script(_stored())
    _four_stages_and_no_pipeline_request(pg, server)
    assert pg.locator(BOX).count() == 0
    assert not _dispatches(calls)
    ctx.close()


def test_a_choice_saved_from_the_keyboard_leaves_the_focus_on_the_checkbox(server, browser):  # noqa: F811
    ctx, pg = _operator_view(browser, [], EN_CHECK_RUNNING, runs=[])
    pg.goto(f"{server}{SPA_URL}{PROGRESS}")
    pg.wait_for_selector(BOX, timeout=10000)
    pg.focus(BOX)
    pg.keyboard.press("Space")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    pg.keyboard.press("Enter")
    pg.wait_for_selector(BOX + ":checked", timeout=5000)
    pg.wait_for_function(f"document.activeElement && document.activeElement.matches({json.dumps(BOX)})", timeout=5000)
    ctx.close()
