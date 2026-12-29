"""E2E for the review screen's findings mode: the EN source check's findings
for a talk, and a click on one that moves the docked player to it."""

import base64
import hashlib
import json

import pytest
import yaml

from tests.test_preview_spa import (  # noqa: F401  — re-exported fixtures
    MOCK_TREE,
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
WAIT_MS = 20000


def _sha(path):
    return hashlib.sha1(path.encode()).hexdigest()


TREE = {"sha": MOCK_TREE["sha"], "tree": [dict(e, sha=_sha(e["path"])) for e in MOCK_TREE["tree"]]}
INPUTS = {
    f"talks/{TALK}/{rel}": _sha(f"talks/{TALK}/{rel}")
    for rel in (
        "meta.yaml",
        "transcript_en.txt",
        "Test-Video/source/en.srt",
        "Test-Video/source/whisper.json",
        "Test-Video-2/source/en.srt",
        "Test-Video-2/source/whisper.json",
    )
}


def _finding(kind, line, video, at_ms, text, witness="srt+whisper", accepted=None):
    return {
        "kind": kind,
        "video": video,
        "line": line,
        "line_end": None,
        "at_ms": at_ms,
        "text": text,
        "witness": witness,
        "accepted": accepted,
    }


REPORT = {
    "talk_id": TALK,
    "verdict": "attention",
    "reasons": [],
    "videos": [
        {"slug": "Test-Video", "srt": "source/en.srt", "whisper": True},
        {"slug": "Test-Video-2", "srt": "source/en.srt", "whisper": True},
    ],
    "findings": [
        _finding("not_in_subtitles", 40, "Test-Video-2", 125000, "A passage the subtitles lack"),
        _finding("not_in_video", 12, "Test-Video", 61000, "A passage no video carries"),
        _finding("not_in_transcript", 30, None, None, "Speech with nowhere to point"),
        _finding("wording", 20, "Test-Video", 5000, "itsel,f -> itself,"),
    ],
    "inputs": INPUTS,
    "counts": {"not_in_video": 1, "not_in_transcript": 1, "order": 0, "not_in_subtitles": 1, "wording": 1},
}
INDEX = {
    "updated_at": "2026-11-29T00:00:00Z",
    "talks": {TALK: {"verdict": "attention", "counts": REPORT["counts"], "no_srt": [], "inputs": INPUTS}},
}
MD = f"https://github.com/sy-tools/sy-subtitles/blob/state/source-check/{TALK}.md"


def _json(route, status, payload):
    route.fulfill(status=status, content_type="application/json", body=json.dumps(payload))


def _wire(pg, index=INDEX, report=REPORT, report_status=200):
    pg.route("**/api.github.com/**", lambda r: _json(r, 200, TREE))
    pg.route("**/raw.githubusercontent.com/**/state/source-check/index.json", lambda r: _json(r, 200, index))
    pg.route(
        f"**/raw.githubusercontent.com/**/state/source-check/{TALK}.json", lambda r: _json(r, report_status, report)
    )


def _open_findings(pg, server):  # noqa: F811
    goto_spa(pg, server, f"#/review/{TALK}")
    pg.wait_for_selector("#review-mode-select option[value='findings']", state="attached", timeout=WAIT_MS)
    pg.select_option("#review-mode-select", "findings")
    pg.wait_for_selector("#review-findings .src-findings__head", timeout=WAIT_MS)


def _player_at(pg, slug, seconds):
    pg.wait_for_function(
        "([slug, s]) => SyncPlayer.currentVideoSlug() === slug"
        " && window._vimeoPlayer && Math.abs(window._vimeoPlayer._currentTime - s) < 0.01",
        arg=[slug, seconds],
        timeout=WAIT_MS,
    )


def test_the_mode_is_offered_only_for_a_talk_with_a_record(server, page):  # noqa: F811
    _wire(page, index={"updated_at": "2026-11-29T00:00:00Z", "talks": {}})
    goto_spa(page, server, f"#/review/{TALK}")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    page.wait_for_function("() => sourceCheckIndex !== null", timeout=WAIT_MS)
    assert page.locator("#review-mode-select option[value='findings']").count() == 0


def test_the_review_screen_never_waits_on_the_index(server, page):  # noqa: F811
    _wire(page)
    page.route("**/raw.githubusercontent.com/**/state/source-check/index.json", lambda r: None)
    goto_spa(page, server, f"#/review/{TALK}")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert page.locator("#review-mode-select option[value='findings']").count() == 0


def test_an_index_that_arrives_late_offers_the_mode_without_switching_to_it(server, page):  # noqa: F811
    _wire(page)
    goto_spa(page, server, f"#/review/{TALK}")
    page.wait_for_selector("#review-mode-select option[value='findings']", state="attached", timeout=WAIT_MS)
    assert page.eval_on_selector("#review-mode-select", "s => s.value") == "transcript"
    assert page.is_visible("#review-grid")


def test_an_index_that_arrives_after_a_newer_list_offers_the_mode_too(server, page):  # noqa: F811
    _wire(page)
    late = []
    page.route("**/raw.githubusercontent.com/**/state/source-check/index.json", lambda r: late.append(r))
    goto_spa(page, server, f"#/review/{TALK}")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    page.evaluate("() => loadManifest().then(useManifest).then(() => SPA.switchReviewMode('transcript'))")
    _json(late[0], 200, INDEX)
    page.wait_for_selector("#review-mode-select option[value='findings']", state="attached", timeout=WAIT_MS)


def _mode(pg):
    return pg.eval_on_selector("#review-mode-select", "s => s.value")


def test_a_findings_link_opens_the_mode_in_a_browser_that_has_no_index_yet(server, page):  # noqa: F811
    _wire(page)
    goto_spa(page, server, f"#/review/{TALK}/findings")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert _mode(page) == "findings"
    assert page.is_hidden("#review-grid")


def test_the_address_follows_the_mode_and_survives_reload_and_history(server, page):  # noqa: F811
    _wire(page)
    goto_spa(page, server, "#/")
    page.evaluate(f"location.hash = '#/review/{TALK}/findings'")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    page.select_option("#review-mode-select", "transcript")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert page.evaluate("location.hash") == f"#/review/{TALK}"
    page.select_option("#review-mode-select", "findings")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert page.evaluate("location.hash") == f"#/review/{TALK}/findings"
    page.reload()
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert _mode(page) == "findings"
    page.go_back()
    page.wait_for_function("() => !location.hash || location.hash === '#/'", timeout=WAIT_MS)
    page.go_forward()
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert _mode(page) == "findings"


NO_RECORD = {"updated_at": "2026-11-29T00:00:00Z", "talks": {}}


def test_a_findings_link_for_a_talk_without_a_check_opens_the_transcript(server, page):  # noqa: F811
    _wire(page, index=NO_RECORD, report={"message": "Not Found"}, report_status=404)
    goto_spa(page, server, "#/")
    page.evaluate("() => loadSourceCheck()")
    page.evaluate(f"location.hash = '#/review/{TALK}/findings'")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert _mode(page) == "transcript"
    assert page.evaluate("location.hash") == f"#/review/{TALK}"
    assert page.locator("#review-mode-select option[value='findings']").count() == 0
    assert page.is_hidden("#review-findings")


# The page that adds a talk reads the check from GitHub itself, minutes ahead
# of the index a browser holds: its link names findings the index knows nothing of.
def test_a_findings_link_is_followed_when_the_index_at_hand_is_older_than_the_check(server, page):  # noqa: F811
    _wire(page, index=NO_RECORD)
    goto_spa(page, server, "#/")
    page.evaluate("() => loadSourceCheck()")
    page.evaluate(f"location.hash = '#/review/{TALK}/findings'")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert _mode(page) == "findings"
    assert page.evaluate("location.hash") == f"#/review/{TALK}/findings"
    assert page.is_hidden("#review-grid")


def test_findings_are_listed_by_transcript_line_with_a_link_to_the_report(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    assert page.is_hidden("#review-grid")
    rows = page.locator("#review-findings > .src-findings__list .src-finding")
    assert rows.count() == 3
    first = rows.nth(0)
    assert first.locator(".src-finding__line").inner_text().endswith(" 12")
    assert first.locator(".src-finding__quote").inner_text() == "A passage no video carries"
    assert first.locator(".src-finding__time").inner_text().endswith("Test-Video · 1:01")
    assert page.get_attribute("#review-findings .src-findings__report", "href") == MD
    assert page.locator("#review-findings .src-findings__wording .src-finding").count() == 1


def test_the_findings_of_each_video_stand_together_under_its_name(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    heads = page.locator("#review-findings > .src-findings__video")
    assert [h.strip() for h in heads.all_inner_texts()][:2] == ["Test-Video (1)", "Test-Video-2 (1)"]
    assert heads.count() == 3, "and one for the finding no video carries"
    lists = page.locator("#review-findings > .src-findings__list")
    assert lists.nth(0).locator(".src-finding__quote").all_inner_texts() == ["A passage no video carries"]
    assert lists.nth(1).locator(".src-finding__quote").all_inner_texts() == ["A passage the subtitles lack"]
    assert lists.nth(2).locator(".src-finding__quote").all_inner_texts() == ["Speech with nowhere to point"]
    # The heading belongs to the list under it, nearer than to the one above.
    gaps = page.evaluate("""() => {
        const head = document.querySelectorAll('#review-findings > .src-findings__video')[1].getBoundingClientRect();
        const lists = document.querySelectorAll('#review-findings > .src-findings__list');
        return [head.top - lists[0].getBoundingClientRect().bottom, lists[1].getBoundingClientRect().top - head.bottom];
    }""")
    assert gaps[0] > gaps[1] >= 0, gaps


def test_a_click_moves_the_player_to_the_finding_on_its_video(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.click("#review-findings [data-seek-video='Test-Video-2'][data-seek-ms='125000']")
    _player_at(page, "Test-Video-2", 125)
    assert page.is_visible("#sync-player-bar")
    page.click("#review-findings [data-seek-video='Test-Video'][data-seek-ms='61000']")
    _player_at(page, "Test-Video", 61)
    page.click("#review-findings .src-findings__wording > summary")
    page.click("#review-findings .src-findings__wording [data-seek-ms='5000']")
    _player_at(page, "Test-Video", 5)


def _paused_at(pg, slug, seconds):
    _player_at(pg, slug, seconds)
    # The start a stopped seek makes is over once the player stands paused.
    pg.wait_for_function("() => window._vimeoPlayer.getPlayerState() === 2", timeout=WAIT_MS)


@pytest.mark.parametrize("page", ["youtube"], indirect=True)
def test_captions_the_viewer_turned_on_stay_on_at_a_finding_on_another_video(server, page):  # noqa: F811
    page.add_init_script("window.__ccDefaultOn = true")
    _wire(page)
    _open_findings(page, server)
    page.click("#review-findings [data-seek-video='Test-Video'][data-seek-ms='61000']")
    _paused_at(page, "Test-Video", 61)
    page.evaluate("window._vimeoPlayer.play()")
    page.wait_for_timeout(100)
    assert page.evaluate("window._vimeoPlayer._captionsOn") is False
    page.evaluate("window._vimeoPlayer._toggleCaptions(true)")
    page.click("#review-findings [data-seek-video='Test-Video-2'][data-seek-ms='125000']")
    _paused_at(page, "Test-Video-2", 125)
    page.evaluate("window._vimeoPlayer.play()")
    page.wait_for_function("() => window._vimeoPlayer._captionsOn === true", timeout=WAIT_MS)


def test_space_after_a_click_on_a_finding_plays_it_and_does_not_press_the_row_again(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.click("#review-findings [data-seek-video='Test-Video'][data-seek-ms='61000']")
    _player_at(page, "Test-Video", 61)
    # Further on, so that a second press of the row would show as a jump back.
    page.evaluate("window._vimeoPlayer._setTime(70)")
    page.keyboard.press("Space")
    page.wait_for_function("() => window._vimeoPlayer._paused === false", timeout=WAIT_MS)
    page.keyboard.press("Space")
    page.wait_for_function("() => window._vimeoPlayer._paused === true", timeout=WAIT_MS)
    assert page.evaluate("window._vimeoPlayer._currentTime") == 70


def test_enter_on_a_finding_in_focus_still_moves_the_player_to_it(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.click("#review-findings [data-seek-video='Test-Video'][data-seek-ms='61000']")
    _player_at(page, "Test-Video", 61)
    page.evaluate("window._vimeoPlayer._setTime(70)")
    page.focus("#review-findings [data-seek-video='Test-Video'][data-seek-ms='61000']")
    page.keyboard.press("Enter")
    _player_at(page, "Test-Video", 61)


def test_no_dead_video_button_before_a_finding_picks_the_video(server, page):  # noqa: F811
    _wire(page)
    goto_spa(page, server, f"#/review/{TALK}")
    page.wait_for_function("() => document.getElementById('btn-sync-player').style.display !== 'none'", timeout=WAIT_MS)
    page.select_option("#review-mode-select", "findings")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert page.is_hidden("#btn-sync-player")
    page.click("#review-findings [data-seek-video='Test-Video'][data-seek-ms='61000']")
    _player_at(page, "Test-Video", 61)
    assert page.is_visible("#btn-sync-player")


def test_a_finding_without_a_time_is_shown_but_is_not_a_control(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    row = page.locator("#review-findings .src-finding", has_text="Speech with nowhere to point")
    assert row.count() == 1
    assert row.evaluate("el => el.tagName") == "DIV"


def test_a_report_from_other_inputs_says_it_is_being_recomputed(server, page):  # noqa: F811
    stale = dict(REPORT, inputs=dict(INPUTS, **{f"talks/{TALK}/meta.yaml": "0" * 40}))
    _wire(page, report=stale)
    _open_findings(page, server)
    assert page.get_attribute("#review-findings .src-check", "data-src-check") == "pending"
    assert page.locator("#review-findings .src-finding").count() == 0


def test_a_report_being_recomputed_links_the_run_computing_it(server, page):  # noqa: F811
    run = "https://github.com/sy-tools/sy-subtitles/actions/runs/4242"
    stale = dict(REPORT, inputs=dict(INPUTS, **{f"talks/{TALK}/meta.yaml": "0" * 40}))
    _wire(page, report=stale)
    page.route(
        "**/api.github.com/repos/**/actions/workflows/source-check.yml/runs*",
        lambda r: _json(r, 200, {"workflow_runs": [{"html_url": run, "status": "queued", "conclusion": None}]}),
    )
    goto_spa(page, server, f"#/review/{TALK}/findings")
    mark = page.locator(f"#review-findings .src-check[href='{run}']")
    mark.wait_for(timeout=WAIT_MS)
    assert mark.get_attribute("data-src-check") == "pending"
    assert mark.get_attribute("target") == "_blank"


def test_a_failed_check_shows_its_reason(server, page):  # noqa: F811
    failed = dict(REPORT, verdict="failed", reasons=["Test-Video: whisper has 0 words"], findings=[])
    _wire(page, report=failed)
    _open_findings(page, server)
    assert "Test-Video: whisper has 0 words" in page.inner_text("#review-findings")


def test_a_report_that_cannot_be_read_leaves_a_message_not_a_blank_pane(server, page):  # noqa: F811
    _wire(page, report={"error": "not found"}, report_status=404)
    _open_findings(page, server)
    page.wait_for_selector("#review-findings .src-findings__note", timeout=WAIT_MS)
    assert page.inner_text("#review-findings .src-findings__note").strip()
    assert page.get_attribute("#review-findings .src-findings__report", "href") == MD


def test_the_mode_is_restored_and_leaving_it_brings_the_transcript_back(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.reload()
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert page.eval_on_selector("#review-mode-select", "s => s.value") == "findings"
    page.select_option("#review-mode-select", "transcript")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert page.is_visible("#review-grid")
    assert page.is_hidden("#review-findings")


def _leave_and_come_back(pg):
    pg.evaluate("location.hash = '#/'")
    pg.wait_for_selector("#view-index.active", timeout=WAIT_MS)
    pg.evaluate(f"location.hash = '#/review/{TALK}'")


def test_the_screen_opens_on_the_text_after_the_findings_were_open_last(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)

    _leave_and_come_back(page)

    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert _mode(page) == "transcript"
    assert page.is_hidden("#review-findings")
    assert page.locator("#review-mode-select option[value='findings']").count() == 1


def test_a_look_at_the_findings_leaves_the_mode_last_worked_in(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.evaluate("SPA.switchReviewMode('srt', 'Test-Video-2')")
    page.wait_for_function("() => reviewState.alignedRows", timeout=WAIT_MS)
    page.select_option("#review-mode-select", "findings")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)

    _leave_and_come_back(page)

    page.wait_for_function("() => reviewState.alignedRows", timeout=WAIT_MS)
    assert page.evaluate("[reviewState.mode, reviewState.videoSlug]") == ["srt", "Test-Video-2"]


# What the versions before this one saved.
def test_findings_remembered_long_ago_do_not_open_the_screen(server, page):  # noqa: F811
    _wire(page)
    goto_spa(page, server, "#/")
    page.evaluate(f"localStorage.setItem('sy_review_mode_{TALK}', '{{\"mode\":\"findings\"}}')")
    page.evaluate("() => loadSourceCheck()")

    page.evaluate(f"location.hash = '#/review/{TALK}'")

    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert _mode(page) == "transcript"
    assert page.is_hidden("#review-findings")


def test_the_switcher_opens_the_text_too(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.evaluate(f"location.hash = '#/preview/{TALK}/Test-Video-2'")
    page.wait_for_selector("#view-preview.active", timeout=WAIT_MS)

    page.click("#talk-nav [data-screen='review']")

    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert _mode(page) == "transcript"
    assert page.is_hidden("#review-findings")


REPO_NAME = "sy-tools/sy-subtitles"
META = "title: Test Talk\ndate: '2001-01-01'\nvideos:\n- slug: Test-Video\n- slug: Test-Video-2\n"
META_SHA = INPUTS[f"talks/{TALK}/meta.yaml"]


class FakeGitHub:
    """GitHub as the accept flow sees it: pull requests, meta.yaml per ref, and every write."""

    def __init__(self, pulls=(), metas=None):
        self.pulls = list(pulls)
        self.metas = {"main": (META, META_SHA), **(metas or {})}
        self.writes = []
        self.fail_reads = False

    def handle(self, route):
        req = route.request
        url = req.url.split("api.github.com", 1)[1]
        path, _, query = url.partition("?")
        method = req.method
        body = json.loads(req.post_data) if req.post_data else None
        if method != "GET":
            self.writes.append((method, path, body))
        if method == "GET" and path == "/repos/sy-tools/sy-subtitles":
            return _json(route, 200, {"permissions": {"push": True}})
        if method == "GET" and "/git/matching-refs/heads/" in path:
            prefix = path.split("/git/matching-refs/heads/", 1)[1].replace("%2F", "/")
            refs = [
                pr["head"]["ref"] for pr in self.pulls if pr["state"] == "open" and pr["head"]["ref"].startswith(prefix)
            ]
            return _json(route, 200, [{"ref": "refs/heads/" + r} for r in refs])
        if method == "GET" and path.endswith("/pulls"):
            if self.fail_reads:
                return _json(route, 500, {"message": "Server Error"})
            params = dict(p.split("=", 1) for p in query.split("&") if "=" in p)
            pulls = self.pulls
            if "head" in params:
                branch = params["head"].replace("%3A", ":").replace("%2F", "/").split(":", 1)[1]
                pulls = [pr for pr in pulls if pr["head"]["ref"] == branch and pr["state"] == "open"]
            return _json(route, 200, pulls)
        if method == "GET" and path.endswith(f"/contents/talks/{TALK}/meta.yaml"):
            ref = dict(p.split("=", 1) for p in query.split("&") if "=" in p).get("ref", "main")
            ref = ref.replace("%2F", "/")
            if ref not in self.metas:
                return _json(route, 404, {"message": "Not Found"})
            text, sha = self.metas[ref]
            return _json(route, 200, {"content": base64.b64encode(text.encode()).decode(), "sha": sha})
        if method == "GET" and "/git/ref/heads/" in path:
            return _json(route, 200, {"object": {"sha": "base1"}})
        if method == "POST" and path.endswith("/git/refs"):
            return _json(route, 201, {})
        if method == "PUT" and "/contents/" in path:
            return _json(route, 201, {"content": {}})
        if method == "POST" and path.endswith("/pulls"):
            pr = {
                "number": 11,
                "html_url": "https://github.com/sy-tools/sy-subtitles/pull/11",
                "node_id": "PR_11",
                "state": "open",
                "merged_at": None,
                "merge_commit_sha": None,
                "head": {"ref": body["head"], "repo": {"full_name": REPO_NAME}},
                "base": {"repo": {"full_name": REPO_NAME}},
            }
            self.pulls.insert(0, pr)
            return _json(route, 201, pr)
        if method == "POST" and path == "/graphql":
            return _json(route, 200, {"data": {}})
        if method == "PATCH" and "/pulls/" in path:
            for pr in self.pulls:
                if path.endswith(f"/pulls/{pr['number']}"):
                    pr["state"] = "closed"
            return _json(route, 200, {})
        if method == "DELETE" and "/git/refs/heads/" in path:
            return route.fulfill(status=204, body="")
        if method == "GET" and "/commits/" in path:
            return _json(route, 200, {"parents": [{"sha": "parent-sha"}]})
        if "/actions/workflows/" in path:
            return _json(route, 200, {"workflow_runs": []})
        return _json(route, 200, TREE)

    def put_meta(self):
        [put] = [b for m, p, b in self.writes if m == "PUT"]
        return base64.b64decode(put["content"]).decode()


def _sign_in(pg):
    pg.add_init_script(
        "localStorage.setItem('sy_gh_token', 'gho_e2e');"
        "localStorage.setItem('sy_gh_user', JSON.stringify({login: 'tester', avatar_url: 'icon.png', id: 42}));"
    )


def _wire_writer(pg, github):
    _wire(pg)
    _sign_in(pg)
    pg.route("**/api.github.com/**", github.handle)


def _pick(pg, line):
    return pg.locator(f"#review-findings .src-finding-item:has(.src-finding__line:text-matches(' {line}$'))")


def test_non_writer_sees_no_controls(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert page.locator("#review-findings input[data-accept-key]").count() == 0


def test_select_fill_send_opens_one_pr_and_locks(server, page):  # noqa: F811
    github = FakeGitHub()
    _wire_writer(page, github)
    _open_findings(page, server)
    _pick(page, 12).locator("input[type=checkbox]").check()
    _pick(page, 12).locator("textarea").fill("tape note, not spoken")
    _pick(page, 40).locator("input[type=checkbox]").check()
    assert page.is_disabled("[data-accept-send]")
    page.fill("[data-accept-fill]", "subtitles cover the talk only")
    page.click("[data-accept-fill-apply]")
    assert _pick(page, 40).locator("textarea").input_value() == "subtitles cover the talk only"
    assert _pick(page, 12).locator("textarea").input_value() == "tape note, not spoken"
    page.click("[data-accept-send]")
    page.wait_for_selector(".src-accept-lock--open", timeout=WAIT_MS)
    assert [m for m, _, _ in github.writes].count("PUT") == 1
    assert [p for m, p, _ in github.writes if m == "POST" and p.endswith("/pulls")] != []
    written = yaml.safe_load(github.put_meta())["source_check"]["accept"]
    assert {(e["text"], e["reason"], e["by"], e["by_id"]) for e in written} == {
        ("A passage no video carries", "tape note, not spoken", "tester", 42),
        ("A passage the subtitles lack", "subtitles cover the talk only", "tester", 42),
    }
    assert _pick(page, 12).locator("input[type=checkbox]").is_disabled()
    assert "PR #11" in _pick(page, 12).inner_text()


def test_typing_does_not_seek(server, page):  # noqa: F811
    _wire_writer(page, FakeGitHub())
    _open_findings(page, server)
    _pick(page, 12).locator("input[type=checkbox]").check()
    _pick(page, 12).locator("textarea").click()
    page.keyboard.type("a reason")
    assert page.evaluate("() => SyncPlayer.currentVideoSlug()") in (None, "")
    assert page.locator("#review-findings .is-current").count() == 0


def test_comment_survives_repaint(server, page):  # noqa: F811
    _wire_writer(page, FakeGitHub())
    _open_findings(page, server)
    _pick(page, 12).locator("input[type=checkbox]").check()
    _pick(page, 12).locator("textarea").fill("kept")
    page.evaluate(
        "() => { const ta = document.querySelector('#review-findings textarea'); ta.focus(); ta.setSelectionRange(1, 3); }"
    )
    page.evaluate("() => paintSourceFindings()")
    assert _pick(page, 12).locator("textarea").input_value() == "kept"
    assert page.evaluate(
        "() => { const el = document.activeElement;"
        " return [el.tagName, el.value, el.selectionStart, el.selectionEnd]; }"
    ) == ["TEXTAREA", "kept", 1, 3]
    page.reload()
    page.wait_for_selector("#review-findings textarea", timeout=WAIT_MS)
    assert _pick(page, 12).locator("textarea").input_value() == "kept"


def _open_package(declared_text):
    branch = f"source-accept/{TALK}--other--101010"
    meta = META + f'source_check:\n  accept:\n  - kind: "not_in_video"\n    text: "{declared_text}"\n    reason: "r"\n'
    pr = {
        "number": 9,
        "html_url": "https://github.com/sy-tools/sy-subtitles/pull/9",
        "state": "open",
        "merged_at": None,
        "merge_commit_sha": None,
        "head": {"ref": branch, "repo": {"full_name": REPO_NAME}},
        "base": {"repo": {"full_name": REPO_NAME}},
    }
    return FakeGitHub(pulls=[pr], metas={branch: (meta, "branch-sha")})


def test_locked_after_reload(server, page):  # noqa: F811
    _wire_writer(page, _open_package("A passage no video carries"))
    _open_findings(page, server)
    page.wait_for_selector(".src-accept-lock--open", timeout=WAIT_MS)
    page.wait_for_selector("#review-findings .src-finding-item.is-locked", timeout=WAIT_MS)
    assert _pick(page, 12).locator("input[type=checkbox]").is_disabled()
    _pick(page, 40).locator("input[type=checkbox]").check()
    _pick(page, 40).locator("textarea").fill("x")
    assert page.is_disabled("[data-accept-send]")


def test_cancel_unlocks_and_keeps_comments(server, page):  # noqa: F811
    github = FakeGitHub()
    _wire_writer(page, github)
    _open_findings(page, server)
    _pick(page, 12).locator("input[type=checkbox]").check()
    _pick(page, 12).locator("textarea").fill("tape note")
    page.click("[data-accept-send]")
    page.wait_for_selector(".src-accept-lock--open", timeout=WAIT_MS)
    page.click("[data-accept-cancel]")
    page.click("[data-accept-cancel]")
    page.wait_for_selector(".src-accept-lock--closed", timeout=WAIT_MS)
    assert [m for m, p, _ in github.writes if "/pulls/11" in p or "/git/refs/heads/" in p] == ["PATCH", "DELETE"]
    assert not _pick(page, 12).locator("input[type=checkbox]").is_disabled()
    assert _pick(page, 12).locator("textarea").input_value() == "tape note"


def test_a_failed_read_keeps_send_off_and_says_so(server, page):  # noqa: F811
    github = FakeGitHub()
    github.fail_reads = True
    _wire_writer(page, github)
    _open_findings(page, server)
    _pick(page, 12).locator("input[type=checkbox]").check()
    _pick(page, 12).locator("textarea").fill("x")
    page.wait_for_selector(".src-accept-bar__error", timeout=WAIT_MS)
    assert page.is_disabled("[data-accept-send]")


def test_send_rechecks_github_and_refuses_when_another_package_opened(server, page):  # noqa: F811
    github = FakeGitHub()
    _wire_writer(page, github)
    _open_findings(page, server)
    _pick(page, 12).locator("input[type=checkbox]").check()
    _pick(page, 12).locator("textarea").fill("x")
    page.wait_for_function("() => !document.querySelector('[data-accept-send]').disabled", timeout=WAIT_MS)
    github.pulls.extend(_open_package("A passage the subtitles lack").pulls)
    github.metas.update(_open_package("A passage the subtitles lack").metas)
    page.click("[data-accept-send]")
    page.wait_for_selector(".src-accept-lock--open", timeout=WAIT_MS)
    assert "PR #9" in page.inner_text(".src-accept-lock--open")
    assert [(m, p) for m, p, _ in github.writes if m == "PUT" or p.endswith("/pulls")] == []


def test_a_merged_package_waits_for_the_check_then_shows_as_accepted(server, page):  # noqa: F811
    text = "A passage no video carries"
    branch = f"source-accept/{TALK}--other--101010"
    merged_meta = META + f'source_check:\n  accept:\n  - kind: "not_in_video"\n    text: "{text}"\n    reason: "r"\n'
    pr = {
        "number": 7,
        "html_url": "https://github.com/sy-tools/sy-subtitles/pull/7",
        "state": "closed",
        "merged_at": "2026-12-07T00:00:00Z",
        "merge_commit_sha": "merge-sha",
        "head": {"ref": branch, "repo": {"full_name": REPO_NAME}},
        "base": {"repo": {"full_name": REPO_NAME}},
    }
    github = FakeGitHub(
        pulls=[pr],
        metas={
            "main": (merged_meta, "new-meta"),
            "merge-sha": (merged_meta, "new-meta"),
            "parent-sha": (META, META_SHA),
        },
    )
    done = json.loads(json.dumps(REPORT))
    done["inputs"][f"talks/{TALK}/meta.yaml"] = "new-meta"
    for finding in done["findings"]:
        if finding["text"] == text:
            finding.update(
                accepted="r",
                accepted_by={"login": "other", "id": 7},
                accepted_declarations=[{"kind": "not_in_video", "video": None, "text": text}],
            )
    served = {"report": REPORT}
    _wire_writer(page, github)
    page.route(
        f"**/raw.githubusercontent.com/**/state/source-check/{TALK}.json", lambda r: _json(r, 200, served["report"])
    )
    _open_findings(page, server)
    page.wait_for_selector(".src-accept-lock--merged_waiting", timeout=WAIT_MS)
    assert "PR #7" in page.inner_text(".src-accept-lock--merged_waiting")
    served["report"] = done
    page.evaluate("() => reloadSourceFindingsReport()")
    page.wait_for_selector("#review-findings .src-finding-item input[data-accept-action='revoke']", timeout=WAIT_MS)
    assert page.locator(".src-accept-lock").count() == 0
    assert "accepted by @other" in page.inner_text("#review-findings")


# ── Following the check (js/source_check_follow.js) ──────────────────────────

FOLDER = f"talks/{TALK}/"
PENDING = "#review-findings .src-check[data-src-check='pending']"


class Branch:
    """What the pane asks GitHub for while it follows the check: the talk's
    folder on main, meta.yaml as that folder lists it, the report on `state`
    and the check's runs."""

    def __init__(self):
        self.shas = {e["path"][len(FOLDER) :]: e["sha"] for e in TREE["tree"] if e["path"].startswith(FOLDER)}
        self.report = REPORT
        self.meta = META
        self.revoked = False
        self.report_refused = False
        self.asked = []

    def looks(self):
        return len([path for path in self.asked if "/git/trees/main:talks/" in path])

    def inputs(self):
        return {path: self.shas[path[len(FOLDER) :]] for path in INPUTS}

    def answer(self, path):
        if f"/git/trees/main:talks/{TALK}" in path:
            if self.revoked:
                return 401, {"message": "Bad credentials"}
            return 200, {"tree": [{"path": p, "type": "blob", "sha": s} for p, s in self.shas.items()]}
        if "/git/blobs/" in path:
            return 200, {"content": base64.b64encode(self.meta.encode()).decode(), "encoding": "base64"}
        if f"/contents/source-check/{TALK}.json" in path:
            if self.report_refused:
                return 403, {"message": "API rate limit exceeded"}
            return 200, {"content": base64.b64encode(json.dumps(self.report).encode()).decode()}
        if "/actions/workflows/" in path:
            return 200, {"workflow_runs": []}
        return 200, TREE

    def handle(self, route):
        path = route.request.url.split("api.github.com", 1)[1]
        self.asked.append(path)
        _json(route, *self.answer(path))

    def move(self):
        """A change of the EN transcript lands on main; answers the report the check will compute for it."""
        self.shas["transcript_en.txt"] = "1" * 40
        return dict(
            REPORT, inputs=self.inputs(), findings=[_finding("order", 7, "Test-Video", 9000, "Said in another order")]
        )


def _wire_follower(pg, branch, cdn_report=REPORT):
    _wire(pg, report=cdn_report)
    _sign_in(pg)
    pg.route("**/api.github.com/**", branch.handle)


def _open_findings_looking_every(pg, server, ms):  # noqa: F811
    goto_spa(pg, server, f"#/review/{TALK}")
    pg.wait_for_selector("#review-mode-select option[value='findings']", state="attached", timeout=WAIT_MS)
    pg.evaluate("ms => { FOLLOW_MS = ms; }", ms)
    pg.select_option("#review-mode-select", "findings")


def _first_look_done(pg):
    pg.wait_for_function("() => findingsFollow && !findingsFollow.busy", timeout=WAIT_MS)


def _look(pg):
    _first_look_done(pg)
    pg.evaluate("() => followSourceCheck()")


def _quotes(pg):
    return pg.locator("#review-findings > .src-findings__list .src-finding__quote").all_inner_texts()


def test_the_pane_sees_main_move_and_brings_the_findings_of_the_new_check(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    after = branch.move()
    _look(page)
    page.wait_for_selector(PENDING, timeout=WAIT_MS)
    assert page.locator("#review-findings .src-finding").count() == 0
    branch.report = after
    _look(page)
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert _quotes(page) == ["Said in another order"]


def test_the_findings_arrive_by_themselves_once_the_check_is_done(server, page):  # noqa: F811
    branch = Branch()
    after = branch.move()
    _wire_follower(page, branch)
    _open_findings_looking_every(page, server, 100)
    page.wait_for_selector(PENDING, timeout=WAIT_MS)
    branch.report = after
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert _quotes(page) == ["Said in another order"]


def test_a_copy_the_cdn_still_holds_old_gives_way_to_the_report_github_has(server, page):  # noqa: F811
    old = dict(REPORT, inputs=dict(INPUTS, **{f"{FOLDER}transcript_en.txt": "0" * 40}))
    _wire_follower(page, Branch(), cdn_report=old)
    _open_findings(page, server)
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert len(_quotes(page)) == 3


def test_without_sign_in_the_pane_reads_the_cdn_copy_again_and_asks_the_api_no_more(server, page):  # noqa: F811
    old = dict(REPORT, inputs=dict(INPUTS, **{f"{FOLDER}transcript_en.txt": "0" * 40}))
    cdn = {"report": old}
    api = []

    def github(route):
        api.append(route.request.url)
        _json(route, 200, TREE)

    _wire(page)
    page.route("**/api.github.com/**", github)
    page.route(
        f"**/raw.githubusercontent.com/**/state/source-check/{TALK}.json", lambda r: _json(r, 200, cdn["report"])
    )
    _open_findings_looking_every(page, server, 100)
    page.wait_for_selector(PENDING, timeout=WAIT_MS)
    cdn["report"] = REPORT
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    assert not [u for u in api if "/git/trees/main:talks/" in u or "/contents/source-check/" in u]
    assert len([u for u in api if "/actions/workflows/source-check.yml/runs" in u]) <= 1, "the run is asked for once"


def test_coming_back_to_the_tab_looks_at_once(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    _first_look_done(page)
    branch.move()
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_selector(PENDING, timeout=WAIT_MS)


def test_a_tab_nobody_looks_at_asks_nothing(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    _first_look_done(page)
    looks = branch.looks()
    page.evaluate(
        "() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });"
        " return followSourceCheck(); }"
    )
    assert branch.looks() == looks


def test_a_look_that_finds_nothing_new_leaves_the_list_as_it_stands(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    page.click("#review-findings .src-finding--seek")
    page.evaluate("() => { document.querySelector('#review-findings .src-findings__wording').open = true; }")
    _first_look_done(page)
    looks = branch.looks()
    _look(page)
    assert branch.looks() == looks + 1
    assert page.locator("#review-findings .src-finding.is-current").count() == 1
    assert page.evaluate("() => document.querySelector('#review-findings .src-findings__wording').open")


def test_the_follow_ends_when_the_findings_are_left(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    _first_look_done(page)
    page.select_option("#review-mode-select", "transcript")
    asked = len([p for p in branch.asked if "/git/trees/main:talks/" in p])
    page.evaluate("() => followSourceCheck()")
    assert page.evaluate("() => findingsFollow") is None
    page.select_option("#review-mode-select", "findings")
    _first_look_done(page)
    page.evaluate("() => { location.hash = '#/'; }")
    page.wait_for_selector("#view-index.active", timeout=WAIT_MS)
    page.evaluate("() => followSourceCheck()")
    assert page.evaluate("() => findingsFollow") is None
    assert len([p for p in branch.asked if "/git/trees/main:talks/" in p]) == asked + 1, "one look, on coming back"


def test_a_signed_out_tab_stops_asking_after_a_while_and_asks_again_when_come_back_to(server, page):  # noqa: F811
    old = dict(REPORT, inputs=dict(INPUTS, **{f"{FOLDER}transcript_en.txt": "0" * 40}))
    cdn = {"report": old, "asked": 0}

    def copy(route):
        cdn["asked"] += 1
        _json(route, 200, cdn["report"])

    _wire(page)
    page.route(f"**/raw.githubusercontent.com/**/state/source-check/{TALK}.json", copy)
    _open_findings(page, server)
    page.wait_for_selector(PENDING, timeout=WAIT_MS)
    _first_look_done(page)
    page.evaluate("() => { findingsFollow.changedAt = Date.now() - 60 * 60 * 1000; }")
    asked = cdn["asked"]
    page.evaluate("() => followSourceCheck()")
    assert cdn["asked"] == asked, "nothing the CDN's copy will bring is waited for any longer"
    cdn["report"] = REPORT
    page.evaluate("() => document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)


def test_a_token_github_no_longer_knows_signs_the_page_out_and_the_findings_still_come(server, page):  # noqa: F811
    branch = Branch()
    cdn = {"report": REPORT}
    _wire_follower(page, branch)
    page.route(
        f"**/raw.githubusercontent.com/**/state/source-check/{TALK}.json", lambda r: _json(r, 200, cdn["report"])
    )
    _open_findings(page, server)
    after = branch.move()
    _look(page)
    page.wait_for_selector(PENDING, timeout=WAIT_MS)
    branch.revoked = True
    cdn["report"] = after
    _look(page)
    page.wait_for_function("() => !getAuthToken()", timeout=WAIT_MS)
    assert _quotes(page) == ["Said in another order"]


def test_two_looks_asked_for_at_once_are_one(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    _first_look_done(page)
    looks = branch.looks()
    page.evaluate("() => Promise.all([followSourceCheck(), followSourceCheck()])")
    assert branch.looks() == looks + 1


def test_an_older_copy_of_the_report_does_not_take_back_what_the_follow_brought(server, page):  # noqa: F811
    branch = Branch()
    _wire_follower(page, branch)
    _open_findings(page, server)
    branch.report = branch.move()
    _look(page)
    page.wait_for_selector("#review-findings .src-finding__quote:has-text('Said in another order')", timeout=WAIT_MS)
    branch.report_refused = True
    page.evaluate("() => reloadSourceFindingsReport()")
    assert _quotes(page) == ["Said in another order"]


class FollowedGitHub(FakeGitHub):
    """The accept flow's GitHub, answering what the follow asks as well."""

    def __init__(self, branch, **kwargs):
        super().__init__(**kwargs)
        self.branch = branch

    def handle(self, route):
        path = route.request.url.split("api.github.com", 1)[1]
        asked_by_the_follow = (f"/git/trees/main:talks/{TALK}", "/git/blobs/", f"/contents/source-check/{TALK}.json")
        if any(part in path for part in asked_by_the_follow):
            self.branch.handle(route)
        else:
            super().handle(route)


ACCEPTED_TEXT = "A passage no video carries"
MERGED_META = (
    META + f'source_check:\n  accept:\n  - kind: "not_in_video"\n    text: "{ACCEPTED_TEXT}"\n    reason: "r"\n'
)
METAS_ONCE_MERGED = {
    "main": (MERGED_META, "new-meta"),
    "merge-sha": (MERGED_META, "new-meta"),
    "parent-sha": (META, META_SHA),
}


def _package(merged):
    return {
        "number": 7,
        "html_url": "https://github.com/sy-tools/sy-subtitles/pull/7",
        "state": "closed" if merged else "open",
        "merged_at": "2026-12-07T00:00:00Z" if merged else None,
        "merge_commit_sha": "merge-sha" if merged else None,
        "head": {"ref": f"source-accept/{TALK}--other--101010", "repo": {"full_name": REPO_NAME}},
        "base": {"repo": {"full_name": REPO_NAME}},
    }


def _checked_with_the_package_in(inputs):
    done = json.loads(json.dumps(REPORT))
    done["inputs"] = dict(inputs, **{f"{FOLDER}meta.yaml": "new-meta"})
    for finding in done["findings"]:
        if finding["text"] == ACCEPTED_TEXT:
            finding.update(
                accepted="r",
                accepted_by={"login": "other", "id": 7},
                accepted_declarations=[{"kind": "not_in_video", "video": None, "text": ACCEPTED_TEXT}],
            )
    return done


ACCEPTED_ROW = "#review-findings .src-finding-item input[data-accept-action='revoke']"


def test_the_findings_the_follow_brings_release_a_merged_package(server, page):  # noqa: F811
    branch = Branch()
    branch.meta = MERGED_META
    branch.shas["meta.yaml"] = "new-meta"
    _wire_writer(page, FollowedGitHub(branch, pulls=[_package(merged=True)], metas=METAS_ONCE_MERGED))
    _open_findings(page, server)
    page.wait_for_selector(".src-accept-lock--merged_waiting", timeout=WAIT_MS)
    branch.report = _checked_with_the_package_in(branch.inputs())
    _look(page)
    page.wait_for_selector(ACCEPTED_ROW, timeout=WAIT_MS)
    page.wait_for_function("() => !document.querySelector('.src-accept-lock')", timeout=WAIT_MS)


def test_a_package_merged_after_the_follow_saw_main_move_still_shows_as_accepted(server, page):  # noqa: F811
    branch = Branch()
    github = FollowedGitHub(branch, pulls=[_package(merged=False)])
    _wire_writer(page, github)
    _open_findings(page, server)
    page.wait_for_selector(".src-accept-lock--open", timeout=WAIT_MS)
    branch.move()
    _look(page)
    page.wait_for_selector(PENDING, timeout=WAIT_MS)
    github.pulls = [_package(merged=True)]
    github.metas.update(METAS_ONCE_MERGED)
    branch.report = _checked_with_the_package_in(branch.inputs())
    page.evaluate("() => reloadSourceFindingsReport()")
    page.wait_for_selector(ACCEPTED_ROW, timeout=WAIT_MS)
    assert page.locator(".src-accept-lock").count() == 0
