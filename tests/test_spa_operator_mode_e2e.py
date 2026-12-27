"""E2E for operator mode: who sees it, the stage chips, and the card actions
(QA passed, package files, Open e-mail, Sent — close). GitHub is mocked with
page.route on top of the signed-in wiring of test_spa_auth_actions_e2e."""

import base64
import hashlib
import json

import pytest

from tests.test_spa_auth_actions_e2e import (  # noqa: F401
    EXPERT_ALL,
    MOCK_TREE,
    SPA_URL,
    _hold_runs,
    _wire,
    _wire_pipeline,
    server,
)

pytestmark = pytest.mark.e2e

OPERATOR_ID = 11644864
QA_TALK = "2001-01-01_Test-Talk"
READY_TALK = "2002-02-02_Ready-Talk"
GMAIL = "https://mail.google.com/mail/?view=cm&fs=1&to=help%40amruta.org&su=Transcript"
ROLES = f"operators:\n- login: SlavaSubotskiy\n  id: {OPERATOR_ID}\n  llm: true\n"
NEW_TALK = "2003-03-03_New-Talk"
TRANSLATOR_TALK = "2004-04-04_Translator-Talk"

TREE = {
    "sha": "op1",
    "tree": MOCK_TREE["tree"]
    + [
        {"path": f"talks/{READY_TALK}/Test-Video/final/uk.srt", "type": "blob"},
        {"path": f"talks/{READY_TALK}/meta.yaml", "type": "blob"},
        {"path": f"talks/{READY_TALK}/transcript_en.txt", "type": "blob"},
        {"path": f"talks/{READY_TALK}/transcript_uk.txt", "type": "blob"},
        {"path": f"talks/{READY_TALK}/_for_Amruta/Test-Video_uk.srt", "type": "blob"},
        {"path": f"talks/{READY_TALK}/_for_Amruta/transcript_uk.txt", "type": "blob"},
        {"path": f"talks/{NEW_TALK}/meta.yaml", "type": "blob"},
        {"path": f"talks/{TRANSLATOR_TALK}/Test-Video/final/uk.srt", "type": "blob"},
        {"path": f"talks/{TRANSLATOR_TALK}/meta.yaml", "type": "blob"},
        {"path": f"talks/{TRANSLATOR_TALK}/transcript_en.txt", "type": "blob"},
        {"path": f"talks/{TRANSLATOR_TALK}/transcript_uk.txt", "type": "blob"},
    ],
}

STATUS = {
    "version": 1,
    "talks": {
        QA_TALK: {
            "status": "approved",
            "reviewer": "IrynaFilSY",
            "issue_number": None,
            "operator_stage": "qa",
            "operator": "SlavaSubotskiy",
            "operator_issue": 1279,
        },
        READY_TALK: {
            "status": "approved",
            "reviewer": "IrynaFilSY",
            "issue_number": None,
            "operator_stage": "ready",
            "operator": "SlavaSubotskiy",
            "operator_issue": 1300,
        },
        TRANSLATOR_TALK: {
            "status": "in-progress",
            "reviewer": "IrynaFilSY",
            "issue_number": 1290,
            "operator_stage": "translator",
            "operator": "SlavaSubotskiy",
            "operator_issue": 1301,
        },
    },
}

BOT_COMMENTS = [
    {"user": {"login": "IrynaFilSY"}, "body": "### Ready for Amruta\n[x](https://mail.google.com/mail/?evil)"},
    {
        "user": {"login": "github-actions[bot]"},
        "body": f"### Ready for Amruta\n\n**[Open the e-mail in Gmail]({GMAIL})**\n",
    },
]


def _json(route, status, payload):
    route.fulfill(status=status, content_type="application/json", body=json.dumps(payload))


def _page(browser, calls, user, roles=ROLES, tree=TREE):
    ctx = browser.new_context(accept_downloads=True)
    pg = ctx.new_page()
    _wire(pg, calls, STATUS, tree=tree)
    pg.route(
        "**/raw.githubusercontent.com/**/roles.yaml",
        lambda r: (
            r.fulfill(status=200, content_type="text/plain", body=roles)
            if roles is not None
            else r.fulfill(status=404, body="nf")
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/_for_Amruta/*",
        lambda r: r.fulfill(status=200, content_type="text/plain", body="1\n00:00:01,000 --> 00:00:02,000\nТекст\n"),
    )
    pg.route(
        "**/api.github.com/user",
        lambda r: _json(r, 200, {"login": "SlavaSubotskiy", "avatar_url": "icon.png", "id": OPERATOR_ID}),
    )

    def record(status, payload):
        def handle(route):
            req = route.request
            calls.append({"method": req.method, "url": req.url, "body": req.post_data and json.loads(req.post_data)})
            _json(route, status, payload)

        return handle

    def issue(route):
        req = route.request
        calls.append({"method": req.method, "url": req.url, "body": req.post_data and json.loads(req.post_data)})
        _json(route, 200, {"number": 1279, "state": "open", "labels": [{"name": "op:qa"}]})

    pg.route("**/api.github.com/repos/**/issues/1279", issue)
    pg.route("**/api.github.com/repos/**/issues/1279/labels", record(200, []))
    pg.route(
        "**/api.github.com/repos/**/issues/1301",
        lambda r: _json(r, 200, {"number": 1301, "state": "open", "labels": [{"name": "op:translator"}]}),
    )
    pg.route("**/api.github.com/repos/**/issues/1301/labels", record(200, []))
    pg.route("**/api.github.com/repos/**/issues/1300", record(200, {"number": 1300, "state": "closed"}))
    pg.route("**/api.github.com/repos/**/issues/1300/comments*", lambda r: _json(r, 200, BOT_COMMENTS))
    pg.add_init_script(
        "if (window === window.top) {"
        "localStorage.removeItem('sy_tree_cache__main');localStorage.removeItem('sy_review_status__main'); }"
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        f"localStorage.setItem('sy_gh_user', JSON.stringify({json.dumps(user)}));"
    )
    return ctx, pg


def _card(pg, talk_id):
    return pg.locator(f".talk-item[data-talk-id='{talk_id}']")


OPERATOR = {"login": "SlavaSubotskiy", "avatar_url": "icon.png", "id": OPERATOR_ID}


def test_operator_sees_stage_chips_and_the_switch(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-all']", timeout=10000)
    filters = pg.eval_on_selector_all(".stat-card", "els => els.map(e => e.dataset.filter)")
    assert filters == [
        "op-all",
        "op-new",
        "op-pipeline",
        "op-translator",
        "op-review",
        "op-qa",
        "op-ready",
        "op-delivered",
        "op-attention",
    ]
    assert pg.evaluate("!document.getElementById('prefs-operator-row').hidden")
    assert pg.evaluate("!document.getElementById('operator-flag').hidden")
    assert _card(pg, QA_TALK).count() == 1 and _card(pg, READY_TALK).count() == 1
    ctx.close()


def test_an_operators_later_visit_opens_in_operator_mode(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-all']")
    kept = {
        k: pg.evaluate("(k) => localStorage.getItem(k)", k) for k in ("sy_tree_cache__main", "sy_review_status__main")
    }
    pg.add_init_script(f"if (window === window.top) Object.assign(localStorage, {json.dumps(kept)});")
    for unanswered in ("**/api.github.com/**", "**/raw.githubusercontent.com/**"):
        pg.route(unanswered, lambda route: None)

    pg.reload()

    pg.wait_for_selector(".talk-item")
    assert pg.locator(".stat-card[data-filter='op-all']").count() == 1
    assert pg.evaluate("!document.getElementById('operator-flag').hidden")
    ctx.close()


def test_switching_operator_mode_off_brings_back_the_ordinary_view(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-all']", timeout=10000)
    pg.evaluate("SPA.toggleOperator()")
    pg.wait_for_selector(".stat-card[data-filter='needs-review']", timeout=5000)
    assert pg.locator(".stat-card[data-filter='op-all']").count() == 0
    assert pg.evaluate("localStorage.getItem('sy_operator_mode')") == "0"
    ctx.close()


def test_non_operator_sees_no_operator_ui(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], {"login": "IrynaFilSY", "avatar_url": "icon.png", "id": 5})
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card", timeout=10000)
    pg.wait_for_timeout(300)
    assert pg.locator(".stat-card[data-filter='op-all']").count() == 0
    assert pg.evaluate("document.getElementById('prefs-operator-row').hidden")
    assert pg.locator(".op-qa-btn").count() == 0
    assert pg.locator(".op-take-btn").count() == 0
    ctx.close()


def test_missing_roles_file_means_no_operator(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR, roles=None)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card", timeout=10000)
    pg.wait_for_timeout(300)
    assert pg.locator(".stat-card[data-filter='op-all']").count() == 0
    ctx.close()


def test_an_operator_stays_one_while_the_roles_file_is_refused(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-all']")
    pg.route("**/raw.githubusercontent.com/**/roles.yaml", lambda r: r.fulfill(status=503, body="busy"))

    pg.reload()

    pg.wait_for_selector(".talk-item")
    pg.evaluate("loadOperatorRoles()")
    assert pg.locator(".stat-card[data-filter='op-all']").count() == 1
    assert pg.evaluate("localStorage.getItem('sy_roles__main')"), "the next visit starts from the kept copy too"
    ctx.close()


def test_a_cached_session_without_id_is_refreshed_into_operator_mode(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], {"login": "SlavaSubotskiy", "avatar_url": "icon.png"})
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-all']", timeout=10000)
    assert json.loads(pg.evaluate("localStorage.getItem('sy_gh_user')"))["id"] == OPERATOR_ID
    ctx.close()


def test_qa_passed_adds_the_label_and_waits_for_the_bot(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _page(browser, calls, OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    btn = _card(pg, QA_TALK).locator(".op-qa-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    pg.wait_for_function(
        "() => document.querySelector(\".talk-item[data-talk-id='2001-01-01_Test-Talk'] .op-waiting\")", timeout=5000
    )
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/issues/1279/labels")]
    assert posts and posts[0]["body"] == {"labels": ["op:qa-passed"]}
    assert _card(pg, QA_TALK).locator(".op-qa-btn").count() == 0
    ctx.close()


def test_open_email_is_a_new_tab_link_to_the_bot_gmail_url(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    link = _card(pg, READY_TALK).locator("a.op-mail-btn[href]")
    link.wait_for(timeout=10000)
    assert link.get_attribute("href") == GMAIL
    assert link.get_attribute("target") == "_blank"
    assert "noopener" in link.get_attribute("rel")
    ctx.close()


def test_package_file_is_saved_under_its_own_name(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    btn = _card(pg, READY_TALK).locator(".op-file-btn", has_text="transcript_uk.txt")
    btn.wait_for(timeout=10000)
    with pg.expect_download() as dl:
        btn.click()
    assert dl.value.suggested_filename == "transcript_uk.txt"
    ctx.close()


def test_sent_close_asks_first_and_closes_only_on_confirm(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _page(browser, calls, OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    btn = _card(pg, READY_TALK).locator(".op-close-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    pg.wait_for_selector(".sy-modal")
    pg.click(".sy-modal-btn:not(.primary):not(.danger)")
    pg.wait_for_timeout(200)
    assert not [c for c in calls if c["method"] == "PATCH"]
    btn.click()
    pg.wait_for_selector(".sy-modal")
    pg.click(".sy-modal-btn.primary, .sy-modal-btn.danger")
    pg.wait_for_function(
        "() => document.querySelector(\".talk-item[data-talk-id='2002-02-02_Ready-Talk'] .op-waiting\")", timeout=5000
    )
    patches = [c for c in calls if c["method"] == "PATCH"]
    assert len(patches) == 1 and patches[0]["url"].endswith("/issues/1300")
    assert patches[0]["body"] == {"state": "closed", "state_reason": "completed"}
    ctx.close()


def test_sent_close_shows_a_hostile_title_as_text(server, browser):  # noqa: F811
    hostile = "$& <img src=x onerror=window.__pwned=1>"
    ctx, pg = _page(browser, [], OPERATOR)
    pg.route(
        f"**/raw.githubusercontent.com/**/{READY_TALK}/meta.yaml",
        lambda r: r.fulfill(
            status=200,
            content_type="text/plain",
            body=f"title: {json.dumps(hostile)}\ndate: '2002-02-02'\nvideos:\n- slug: Test-Video\n  title: V\n  video_ref: r1DBtMTl9VW1NC\n",
        ),
    )
    pg.goto(f"{server}{SPA_URL}")
    btn = _card(pg, READY_TALK).locator(".op-close-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    pg.wait_for_selector(".sy-modal-body")
    assert pg.locator(".sy-modal-body img").count() == 0
    assert hostile in pg.locator(".sy-modal-body").text_content()
    assert pg.evaluate("window.__pwned") is None
    ctx.close()


def test_operator_mode_is_there_when_the_index_is_reached_from_another_view(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}#/review/{QA_TALK}")
    pg.wait_for_function("() => typeof manifest !== 'undefined' && !!manifest", timeout=10000)
    pg.evaluate("loadReviewStatus()")
    pg.wait_for_function("() => !!reviewStatus", timeout=5000)
    pg.evaluate("location.hash = ''")
    pg.wait_for_selector(".stat-card[data-filter='op-all']", timeout=10000)
    ctx.close()


PACKAGED_TREE = {
    "sha": "op2",
    "tree": TREE["tree"] + [{"path": f"talks/{QA_TALK}/_for_Amruta/transcript_uk.txt", "type": "blob"}],
}
OPERATOR_ISSUES = "**/api.github.com/repos/**/issues?labels=talk-operator*"


def _wait_on_the_bot_after_qa_passed(pg, base_url):
    pg.clock.install()
    pg.goto(f"{base_url}{SPA_URL}")
    btn = _card(pg, QA_TALK).locator(".op-qa-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    _card(pg, QA_TALK).locator(".op-waiting").wait_for(timeout=5000)


def test_package_files_appear_once_the_bot_has_labelled_the_issue_ready(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    _wait_on_the_bot_after_qa_passed(pg, server)

    # review-status.json — raw and through the API alike — still says "qa":
    # the bot has only just put op:ready on the issue.
    ready_issue = {
        "number": 1279,
        "title": f"Operator: {QA_TALK}",
        "labels": [{"name": "talk-operator"}, {"name": "op:ready"}],
        "assignees": [{"login": "SlavaSubotskiy"}],
        "updated_at": "2026-11-18T10:00:00Z",
    }
    pg.route(OPERATOR_ISSUES, lambda r: _json(r, 200, [ready_issue]))
    pg.route("**/api.github.com/repos/**/git/trees/**", lambda r: _json(r, 200, PACKAGED_TREE))
    pg.clock.run_for(31000)
    _card(pg, QA_TALK).locator(".op-file-btn", has_text="transcript_uk.txt").wait_for(timeout=5000)
    ctx.close()


def test_package_files_appear_from_the_status_file_when_the_issues_api_fails(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.route(OPERATOR_ISSUES, lambda r: _json(r, 500, {"message": "boom"}))
    _wait_on_the_bot_after_qa_passed(pg, server)

    packaged = json.loads(json.dumps(STATUS))
    packaged["talks"][QA_TALK]["operator_stage"] = "ready"
    # raw.githubusercontent keeps serving the old file (its CDN ignores the
    # query string, so a cache buster does not help); only the API is fresh.
    pg.route("**/api.github.com/repos/**/contents/review-status.json*", lambda r: _json(r, 200, _contents(packaged)))
    pg.route("**/api.github.com/repos/**/git/trees/**", lambda r: _json(r, 200, PACKAGED_TREE))
    pg.clock.run_for(31000)
    _card(pg, QA_TALK).locator(".op-file-btn", has_text="transcript_uk.txt").wait_for(timeout=5000)
    ctx.close()


def _contents(payload):
    raw = json.dumps(payload).encode()
    return {"content": base64.b64encode(raw).decode(), "encoding": "base64", "sha": "rs2"}


def test_a_wait_on_the_bot_survives_a_reload(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    btn = _card(pg, QA_TALK).locator(".op-qa-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    _card(pg, QA_TALK).locator(".op-waiting").wait_for(timeout=5000)

    pg.reload()
    _card(pg, QA_TALK).locator(".op-waiting").wait_for(timeout=10000)
    assert _card(pg, QA_TALK).locator(".op-qa-btn").count() == 0
    ctx.close()


def _chip(pg, f):
    return pg.locator(f".stat-card[data-filter='{f}'] .num").text_content()


def test_a_talk_without_artifacts_is_new_and_offers_run_pipeline(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-new']", timeout=10000)
    assert _chip(pg, "op-new") == "1"
    assert _chip(pg, "op-all") == "3"
    _card(pg, NEW_TALK).locator(".op-run-btn").wait_for(timeout=5000)
    assert _card(pg, QA_TALK).locator(".op-run-btn").count() == 0
    ctx.close()


def test_every_chip_counts_what_the_search_finds(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    _card(pg, NEW_TALK).wait_for()
    pg.fill("#search-input", NEW_TALK)
    _card(pg, QA_TALK).wait_for(state="detached")
    assert [_chip(pg, f) for f in ("op-all", "op-new", "op-qa")] == ["1/3", "1/1", "0/1"]
    ctx.close()


def test_run_pipeline_on_a_card_is_busy_while_the_start_asks_github(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    _wire_pipeline(pg, [], runs=[])
    pg.goto(f"{server}{SPA_URL}")
    run = _card(pg, NEW_TALK).locator(".op-run-btn")
    run.wait_for(timeout=10000)
    _hold_runs(pg)
    run.click()
    _card(pg, NEW_TALK).locator(
        ".op-run-btn.btn--busy[aria-disabled='true'][aria-busy='true']:not([disabled])"
    ).wait_for(timeout=5000)
    ctx.close()


def _keyboard_start_redrawn_under_its_dialog(pg, button):
    pg.focus(button)
    pg.keyboard.press("Enter")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("() => document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    pg.evaluate("renderIndex(document.getElementById('index-content'))")


def test_a_closed_start_dialog_gives_the_focus_back_to_the_button_pressed(server, browser):  # noqa: F811
    """The card was drawn again under the dialog: its own button gets the focus, not the talk's first one."""
    ctx, pg = _page(browser, [], OPERATOR)
    _wire_pipeline(pg, [], runs=[])
    pg.add_init_script(EXPERT_ALL)
    pg.goto(f"{server}{SPA_URL}")
    op = f".talk-item[data-talk-id='{NEW_TALK}'] .op-run-btn"
    pg.wait_for_selector(op, timeout=10000)
    assert _card(pg, NEW_TALK).locator(".pipe-run-btn").count() == 1, "the expert button comes first on the card"
    _keyboard_start_redrawn_under_its_dialog(pg, op)
    pg.evaluate(
        "() => { const s = document.createElement('div'); s.style.height = '4000px'; document.body.appendChild(s);"
        " window.scrollTo(0, document.body.scrollHeight); }"
    )
    y = pg.evaluate("window.scrollY")
    assert y > 0
    pg.keyboard.press("Escape")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    pg.wait_for_function(
        f'() => document.activeElement && document.activeElement.matches("{op}") && document.activeElement.isConnected',
        timeout=5000,
    )
    assert pg.evaluate("window.scrollY") == y, "the focus comes back without scrolling the page to the button"
    ctx.close()


def test_a_closed_start_dialog_leaves_the_focus_in_a_dialog_still_open(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    _wire_pipeline(pg, [], runs=[])
    pg.goto(f"{server}{SPA_URL}")
    op = f".talk-item[data-talk-id='{NEW_TALK}'] .op-run-btn"
    pg.wait_for_selector(op, timeout=10000)
    _keyboard_start_redrawn_under_its_dialog(pg, op)
    pg.evaluate("() => { SPA.confirm({ title: 'other', body: '<input id=\"other-input\">' }); }")
    pg.wait_for_selector("#other-input", timeout=5000)
    # SPA.confirm focuses its own button on a timer; focusing the input before it fires loses the focus to it.
    pg.wait_for_function(
        "() => document.activeElement && document.activeElement.closest('.sy-modal')"
        " && document.activeElement.closest('.sy-modal').contains(document.getElementById('other-input'))"
    )
    pg.focus("#other-input")
    pg.evaluate(
        "document.querySelector('.sy-modal .pipe-form').closest('.sy-modal').querySelector('.sy-modal-close').click()"
    )
    pg.wait_for_timeout(400)
    assert pg.evaluate("document.activeElement.id") == "other-input"
    ctx.close()


def test_a_closed_start_dialog_moves_no_focus_the_start_did_not_take(server, browser):  # noqa: F811
    """Pressed without focusing it (WebKit and Firefox on macOS do not focus a clicked button)."""
    ctx, pg = _page(browser, [], OPERATOR)
    _wire_pipeline(pg, [], runs=[])
    pg.goto(f"{server}{SPA_URL}")
    op = f".talk-item[data-talk-id='{NEW_TALK}'] .op-run-btn"
    pg.wait_for_selector(op, timeout=10000)
    pg.locator(op).dispatch_event("click")
    pg.wait_for_selector(".sy-modal .pipe-form", timeout=5000)
    pg.wait_for_function("() => document.activeElement.matches('.sy-modal-btn.primary')", timeout=5000)
    pg.evaluate("renderIndex(document.getElementById('index-content'))")
    pg.evaluate("document.querySelector('.sy-modal-close').click()")
    pg.wait_for_selector(".sy-modal", state="detached", timeout=5000)
    assert pg.evaluate("document.activeElement === document.body")
    ctx.close()


def test_an_operator_without_the_llm_flag_gets_no_run_pipeline(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR, roles=ROLES.replace("  llm: true\n", ""))
    pg.goto(f"{server}{SPA_URL}")
    _card(pg, NEW_TALK).wait_for(timeout=10000)
    assert _card(pg, NEW_TALK).locator(".op-run-btn").count() == 0
    ctx.close()


def test_expert_chips_for_everyone_else(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], {"login": "IrynaFilSY", "avatar_url": "icon.png", "id": 5})
    pg.add_init_script(
        "localStorage.setItem('sy_expert_mode', '1'); localStorage.setItem('sy_filter_expert', 'pending');"
    )
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='approved']", timeout=10000)
    filters = pg.eval_on_selector_all(".stat-card", "els => els.map(e => e.dataset.filter)")
    assert filters[:5] == ["all", "pending", "needs-review", "in-review", "approved"]
    assert _chip(pg, "pending") == "3"
    assert _chip(pg, "approved") == "0"
    assert _card(pg, QA_TALK).count() == 1 and _card(pg, NEW_TALK).count() == 1
    assert _card(pg, QA_TALK).locator(".op-qa-btn").count() == 0
    ctx.close()


def test_operator_mode_makes_the_expert_switch_inactive(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_selector(".stat-card[data-filter='op-all']", timeout=10000)
    assert pg.evaluate("document.getElementById('prefs-expert').disabled")
    assert pg.evaluate("document.getElementById('prefs-expert').checked")
    assert not pg.evaluate("document.getElementById('prefs-experiments-row').hidden")
    pg.evaluate("SPA.toggleOperator()")
    pg.wait_for_selector(".stat-card[data-filter='needs-review']", timeout=5000)
    assert not pg.evaluate("document.getElementById('prefs-expert').disabled")
    assert not pg.evaluate("document.getElementById('prefs-expert').checked")
    assert pg.evaluate("document.getElementById('prefs-experiments-row').hidden")
    ctx.close()


def test_expert_card_of_an_approved_talk_without_operator_stage(server, browser):  # noqa: F811
    status = json.loads(json.dumps(STATUS))
    status["talks"][NEW_TALK] = {"status": "approved", "reviewer": None, "issue_number": 77}
    ctx, pg = _page(browser, [], {"login": "IrynaFilSY", "avatar_url": "icon.png", "id": 5})
    pg.route("**/raw.githubusercontent.com/**/review-status.json", lambda r: _json(r, 200, status))
    pg.add_init_script(
        "localStorage.setItem('sy_expert_mode', '1'); localStorage.setItem('sy_filter_expert', 'pending');"
    )
    pg.goto(f"{server}{SPA_URL}")
    card = _card(pg, NEW_TALK)
    card.wait_for(timeout=10000)
    assert card.locator(".review-badge").text_content().strip() != ""
    assert card.locator(".take-review-btn").count() == 0
    ctx.close()


def test_take_to_qa_confirms_adds_the_label_and_waits(server, browser):  # noqa: F811
    calls = []
    ctx, pg = _page(browser, calls, OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    # "All" is the operator's own work; the translator's talks sit behind their chip.
    pg.click(".stat-card[data-filter='op-translator']", timeout=10000)
    _card(pg, TRANSLATOR_TALK).wait_for(timeout=10000)
    btn = _card(pg, TRANSLATOR_TALK).locator(".op-take-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    pg.wait_for_selector(".sy-modal")
    pg.click(".sy-modal-btn:not(.primary):not(.danger)")
    pg.wait_for_timeout(200)
    assert not [c for c in calls if c["url"].endswith("/issues/1301/labels")]
    btn.click()
    pg.wait_for_selector(".sy-modal")
    pg.click(".sy-modal-btn.primary, .sy-modal-btn.danger")
    pg.wait_for_function(
        "() => document.querySelector(\".talk-item[data-talk-id='2004-04-04_Translator-Talk'] .op-waiting\")",
        timeout=5000,
    )
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/issues/1301/labels")]
    assert posts and posts[0]["body"] == {"labels": ["op:take"]}
    assert _card(pg, TRANSLATOR_TALK).locator(".op-take-btn").count() == 0
    ctx.close()


def test_back_to_qa_on_a_sent_talk_confirms_adds_the_label_and_waits(server, browser):  # noqa: F811
    calls = []
    status = json.loads(json.dumps(STATUS))
    status["talks"][READY_TALK]["operator_stage"] = "delivered"
    ctx, pg = _page(browser, calls, OPERATOR)
    pg.route("**/raw.githubusercontent.com/**/review-status.json", lambda r: _json(r, 200, status))

    def labels(route):
        req = route.request
        calls.append({"method": req.method, "url": req.url, "body": req.post_data and json.loads(req.post_data)})
        _json(route, 200, [])

    pg.route("**/api.github.com/repos/**/issues/1300/labels", labels)
    pg.goto(f"{server}{SPA_URL}")
    pg.click(".stat-card[data-filter='op-delivered']", timeout=10000)
    btn = _card(pg, READY_TALK).locator(".op-back-qa-btn")
    btn.wait_for(timeout=10000)
    btn.click()
    pg.wait_for_selector(".sy-modal")
    pg.click(".sy-modal-btn:not(.primary):not(.danger)")
    pg.wait_for_timeout(200)
    assert not [c for c in calls if c["url"].endswith("/issues/1300/labels")]
    btn.click()
    pg.wait_for_selector(".sy-modal")
    pg.click(".sy-modal-btn.primary, .sy-modal-btn.danger")
    pg.wait_for_function(
        "() => document.querySelector(\".talk-item[data-talk-id='2002-02-02_Ready-Talk'] .op-waiting\")", timeout=5000
    )
    posts = [c for c in calls if c["method"] == "POST" and c["url"].endswith("/issues/1300/labels")]
    assert posts and posts[0]["body"] == {"labels": ["op:back-to-qa"]}
    assert _card(pg, READY_TALK).locator(".op-back-qa-btn").count() == 0
    ctx.close()


def test_a_packaged_talk_offers_back_to_qa_beside_the_mail(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR)
    pg.goto(f"{server}{SPA_URL}")
    card = _card(pg, READY_TALK)
    card.locator(".op-close-btn").wait_for(timeout=10000)
    assert card.locator(".op-back-qa-btn").count() == 1
    assert _card(pg, QA_TALK).locator(".op-back-qa-btn").count() == 0
    ctx.close()


def _made_up_sha(path):
    return hashlib.sha1(path.encode()).hexdigest()


CHECK_TREE = {"sha": TREE["sha"], "tree": [dict(e, sha=_made_up_sha(e["path"])) for e in TREE["tree"]]}
CHECKED_INPUTS = ("meta.yaml", "transcript_en.txt", "Test-Video/source/en.srt")


def _inputs(talk_id, **override):
    paths = [f"talks/{talk_id}/{rel}" for rel in CHECKED_INPUTS]
    listed = {e["path"] for e in CHECK_TREE["tree"]}
    inputs = {path: _made_up_sha(path) for path in paths if path in listed}
    return inputs | {f"talks/{talk_id}/{rel}": sha for rel, sha in override.items()}


SOURCE_CHECK_INDEX = {
    "updated_at": "2026-11-29T00:00:00Z",
    "talks": {
        QA_TALK: {"verdict": "attention", "counts": {"order": 1}, "no_srt": [], "inputs": _inputs(QA_TALK)},
        TRANSLATOR_TALK: {"verdict": "clean", "counts": {}, "no_srt": [], "inputs": _inputs(TRANSLATOR_TALK)},
        READY_TALK: {
            "verdict": "attention",
            "counts": {"order": 1},
            "no_srt": [],
            "inputs": _inputs(READY_TALK, **{"meta.yaml": "0" * 40}),
        },
    },
}
FINDINGS = "#/review/{}/findings"


def _check_page(browser, index):
    ctx, pg = _page(browser, [], OPERATOR, tree=CHECK_TREE)
    pg.route("**/raw.githubusercontent.com/**/state/source-check/*.json", lambda r: _json(r, 404, {}))
    if index is not None:
        pg.route(
            "**/raw.githubusercontent.com/**/state/source-check/index.json",
            lambda r: _json(r, 200, index),
        )
    return ctx, pg


def _in_findings_mode(pg, talk_id):
    pg.wait_for_function(
        "id => location.hash === '#/review/' + id + '/findings'"
        " && document.getElementById('review-mode-select').value === 'findings'"
        " && !document.getElementById('review-findings').hidden",
        arg=talk_id,
        timeout=10000,
    )


def _mark(pg, talk_id):
    return _card(pg, talk_id).locator(".talk-date .src-check")


def test_operator_card_face_shows_the_check_and_the_filter_lists_attention_only(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    pg.goto(f"{server}{SPA_URL}")
    _mark(pg, QA_TALK).wait_for(timeout=10000)
    assert _mark(pg, QA_TALK).get_attribute("data-src-check") == "attention"
    assert _mark(pg, QA_TALK).get_attribute("href") == FINDINGS.format(QA_TALK)
    assert _mark(pg, QA_TALK).get_attribute("target") is None
    assert _mark(pg, NEW_TALK).get_attribute("data-src-check") == "pending"
    assert _mark(pg, NEW_TALK).get_attribute("href") is None
    assert _chip(pg, "op-attention") == "1"

    pg.click(".stat-card[data-filter='op-attention']")
    pg.wait_for_selector(".stat-card.active[data-filter='op-attention']", timeout=5000)
    shown = pg.eval_on_selector_all(".talk-item[data-talk-id]", "els => els.map(e => e.dataset.talkId)")
    assert shown == [QA_TALK]
    ctx.close()


def test_a_record_from_before_the_meta_changed_shows_pending_and_still_opens_its_findings(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    pg.goto(f"{server}{SPA_URL}")
    _mark(pg, READY_TALK).wait_for(timeout=10000)
    assert _mark(pg, READY_TALK).get_attribute("data-src-check") == "pending"
    assert _mark(pg, READY_TALK).get_attribute("href") == FINDINGS.format(READY_TALK)
    ctx.close()


def test_the_card_mark_opens_the_review_screen_in_findings_mode(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    pg.goto(f"{server}{SPA_URL}")
    _mark(pg, QA_TALK).wait_for(timeout=10000)
    _mark(pg, QA_TALK).locator(".src-check__part").first.click()
    _in_findings_mode(pg, QA_TALK)
    ctx.close()


def test_the_pipeline_node_opens_the_review_screen_in_findings_mode(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    pg.goto(f"{server}{SPA_URL}")
    _card(pg, QA_TALK).locator(".talk-title").click()
    node = _card(pg, QA_TALK).locator(".pipe-detail .pipe-node[data-src-check]")
    node.wait_for(timeout=10000)
    assert node.get_attribute("href") == FINDINGS.format(QA_TALK)
    node.click()
    _in_findings_mode(pg, QA_TALK)
    ctx.close()


RUN_URL = "https://github.com/sy-tools/sy-subtitles/actions/runs/4242"
SOURCE_CHECK_RUNS = {
    "workflow_runs": [
        {"html_url": RUN_URL, "status": "in_progress", "conclusion": None},
        {
            "html_url": "https://github.com/sy-tools/sy-subtitles/actions/runs/4241",
            "status": "completed",
            "conclusion": "failure",
        },
    ]
}


def _check_page_with_run(browser, index):
    ctx, pg = _check_page(browser, index)
    pg.route(
        "**/api.github.com/repos/**/actions/workflows/source-check.yml/runs*",
        lambda r: _json(r, 200, SOURCE_CHECK_RUNS),
    )
    return ctx, pg


def test_a_pending_mark_links_the_run_computing_it_and_a_verdict_does_not(server, browser):  # noqa: F811
    ctx, pg = _check_page_with_run(browser, SOURCE_CHECK_INDEX)
    pg.goto(f"{server}{SPA_URL}")
    for talk_id in (NEW_TALK, READY_TALK):
        mark = _mark(pg, talk_id).and_(pg.locator(f"[href='{RUN_URL}']"))
        mark.wait_for(timeout=10000)
        assert mark.get_attribute("data-src-check") == "pending"
        assert mark.get_attribute("target") == "_blank"
    assert _mark(pg, QA_TALK).get_attribute("href") == FINDINGS.format(QA_TALK)
    ctx.close()


def _finished_runs(newest_conclusion):
    conclusions = [newest_conclusion, "failure"]
    return {
        "workflow_runs": [
            dict(r, status="completed", conclusion=c)
            for r, c in zip(SOURCE_CHECK_RUNS["workflow_runs"], conclusions, strict=True)
        ]
    }


def test_a_pending_mark_says_its_run_failed_and_links_it(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    pg.route(
        "**/api.github.com/repos/**/actions/workflows/source-check.yml/runs*",
        lambda r: _json(r, 200, _finished_runs("failure")),
    )
    pg.goto(f"{server}{SPA_URL}")
    mark = _mark(pg, NEW_TALK).and_(pg.locator(f"[href='{RUN_URL}']"))
    mark.wait_for(timeout=10000)
    assert mark.get_attribute("data-src-check") == "pending"
    assert mark.get_attribute("target") == "_blank"
    assert pg.evaluate("t('src_check.run_failed').plainText()") in mark.inner_text()
    assert pg.evaluate("t('src_check.pending').plainText()") not in mark.inner_text()
    ctx.close()


def test_a_pending_mark_links_nothing_when_the_newest_run_succeeded(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    asked = []

    def finished(route):
        asked.append(route.request.url)
        _json(route, 200, _finished_runs("success"))

    pg.route("**/api.github.com/repos/**/actions/workflows/source-check.yml/runs*", finished)
    pg.goto(f"{server}{SPA_URL}")
    _mark(pg, NEW_TALK).wait_for(timeout=10000)
    pg.wait_for_function("() => document.readyState === 'complete'")
    while not asked:  # the route handler runs only while Playwright waits
        pg.wait_for_timeout(50)
    pg.wait_for_timeout(500)
    assert asked, "the runs were never asked for"
    assert _mark(pg, NEW_TALK).get_attribute("href") is None
    assert _mark(pg, READY_TALK).get_attribute("href") == FINDINGS.format(READY_TALK)
    ctx.close()


def test_a_pending_pipeline_node_links_the_run_computing_it(server, browser):  # noqa: F811
    ctx, pg = _check_page_with_run(browser, SOURCE_CHECK_INDEX)
    pg.goto(f"{server}{SPA_URL}")
    _mark(pg, NEW_TALK).and_(pg.locator(f"[href='{RUN_URL}']")).wait_for(timeout=10000)
    _card(pg, NEW_TALK).locator(".talk-title").click()
    node = _card(pg, NEW_TALK).locator(".pipe-detail .pipe-node[data-src-check]")
    node.wait_for(timeout=10000)
    assert node.get_attribute("href") == RUN_URL
    assert node.get_attribute("target") == "_blank"
    ctx.close()


def test_an_index_that_cannot_be_read_leaves_every_mark_pending_without_a_toast(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, None)
    pg.goto(f"{server}{SPA_URL}")
    _mark(pg, QA_TALK).wait_for(timeout=10000)
    states = pg.eval_on_selector_all(".talk-date .src-check", "els => els.map(e => e.dataset.srcCheck)")
    assert states and set(states) == {"pending"}
    assert _chip(pg, "op-attention") == "0"
    assert not pg.evaluate("document.getElementById('toast').classList.contains('show')")
    ctx.close()


TWO_VIDEO_META = (
    "title: 'Test Talk: Subtitle Preview'\ndate: '2001-01-01'\nlocation: Test Location\nvideos:\n"
    "- slug: Test-Video\n  title: Test Video\n- slug: Test-Video-2\n  title: Test Video 2\n"
)


def _lines_stack(locator):
    return locator.evaluate(
        "n => { const ls = [...n.querySelectorAll('.pipe-node__line')].map(l => l.getBoundingClientRect());"
        " return ls.length > 1 && ls.every((r, i) => i === 0 || r.top >= ls[i - 1].bottom - 1); }"
    )


def test_the_pipeline_row_stacks_the_check_and_the_subtitles_count_and_has_no_added_node(server, browser):  # noqa: F811
    ctx, pg = _check_page(browser, SOURCE_CHECK_INDEX)
    pg.route(
        f"**/raw.githubusercontent.com/**/{QA_TALK}/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=TWO_VIDEO_META),
    )
    pg.goto(f"{server}{SPA_URL}")
    _card(pg, QA_TALK).locator(".talk-title").click()
    dag = _card(pg, QA_TALK).locator(".pipe-dag")
    dag.wait_for(timeout=10000)
    assert _lines_stack(dag.locator(".pipe-node[data-src-check]"))
    subtitles = dag.locator(".pipe-node--lines:not([data-src-check])")
    assert subtitles.count() == 1
    assert subtitles.locator(".pipe-node__line").all_text_contents()[1] == "1/2"
    assert _lines_stack(subtitles)
    assert dag.locator(".pipe-node:not(.pipe-node--lines)", has_text="0/2").count() == 1
    labels = [s.strip().lower() for s in dag.locator(".pipe-node").all_text_contents()]
    assert "added" not in labels and "додано" not in labels
    ctx.close()


WHISPER_OF_BOTH = [f"talks/{QA_TALK}/{slug}/source/whisper.json" for slug in ("Test-Video", "Test-Video-2")]
ROW_TREE = {
    "sha": CHECK_TREE["sha"],
    "tree": CHECK_TREE["tree"] + [{"path": p, "type": "blob", "sha": _made_up_sha(p)} for p in WHISPER_OF_BOTH],
}
ROW_INDEX = {
    "updated_at": "2026-11-29T00:00:00Z",
    "talks": {
        QA_TALK: {
            "verdict": "clean",
            "counts": {},
            "no_srt": ["Test-Video-2"],
            "inputs": _inputs(QA_TALK, **{p.split(f"talks/{QA_TALK}/")[1]: _made_up_sha(p) for p in WHISPER_OF_BOTH}),
        },
    },
}


# One line is the requirement, not a pixel margin: the spare room depends on how
# each platform rasterises the font, and a margin would measure that, not the layout.
def test_a_two_video_row_fits_one_line_at_the_desktop_card_width(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], OPERATOR, tree=ROW_TREE)
    pg.route("**/raw.githubusercontent.com/**/state/source-check/index.json", lambda r: _json(r, 200, ROW_INDEX))
    pg.route(
        f"**/raw.githubusercontent.com/**/{QA_TALK}/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=TWO_VIDEO_META),
    )
    pg.add_init_script("localStorage.setItem('sy_lang', 'uk');")
    pg.set_viewport_size({"width": 1280, "height": 900})
    pg.goto(f"{server}{SPA_URL}")
    _card(pg, QA_TALK).locator(".talk-title").click()
    dag = _card(pg, QA_TALK).locator(".pipe-dag")
    dag.wait_for(timeout=10000)
    pg.evaluate("document.fonts.ready.then(() => true)")
    check = dag.locator(".pipe-node[data-src-check]")
    assert check.get_attribute("data-src-check") == "clean"
    assert check.locator(".pipe-node__line").count() == 3
    assert dag.locator(".pipe-node", has_text="2/2").count() == 1
    assert dag.locator(".pipe-node--lines:not([data-src-check])", has_text="1/2").count() == 1
    row = dag.evaluate(
        """d => { const rs = [...d.children].map(c => c.getBoundingClientRect()).sort((a, b) => a.top - b.top);
          let lines = 0, bottom = -Infinity;
          for (const r of rs) { if (r.top >= bottom - 1) { lines++; bottom = r.bottom; } else bottom = Math.max(bottom, r.bottom); }
          const last = d.lastElementChild;
          const right = last.getBoundingClientRect().right + parseFloat(getComputedStyle(last).marginRight);
          return { lines: lines, free: d.getBoundingClientRect().right - right }; }"""
    )
    assert row["lines"] == 1 and row["free"] >= 0, row
    ctx.close()
