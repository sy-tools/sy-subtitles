"""E2E for the review screen's findings mode: the EN source check's findings
for a talk, and a click on one that moves the docked player to it."""

import hashlib
import json

import pytest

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


def test_a_findings_link_for_a_talk_without_a_record_opens_the_transcript(server, page):  # noqa: F811
    _wire(page, index={"updated_at": "2026-11-29T00:00:00Z", "talks": {}})
    goto_spa(page, server, "#/")
    page.wait_for_function("() => sourceCheckIndex !== null", timeout=WAIT_MS)
    page.evaluate(f"location.hash = '#/review/{TALK}/findings'")
    page.wait_for_selector(".cell.en", timeout=WAIT_MS)
    assert _mode(page) == "transcript"
    assert page.evaluate("location.hash") == f"#/review/{TALK}"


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


def test_the_switcher_opens_the_player_at_the_previews_time(server, page):  # noqa: F811
    _wire(page)
    _open_findings(page, server)
    page.evaluate(f"location.hash = '#/preview/{TALK}/Test-Video-2'")
    page.wait_for_function(
        "window.previewState && previewState.videoSlug === 'Test-Video-2' && previewState.player", timeout=WAIT_MS
    )
    # The SDK is fetched when the video opens: the player is built after it.
    page.wait_for_function("window._vimeoPlayer", timeout=WAIT_MS)
    page.evaluate("window._vimeoPlayer._setTime(30)")
    page.wait_for_function("Math.abs(previewState.currentTime - 30) < 0.5", timeout=WAIT_MS)

    page.click("#talk-nav [data-screen='review']")

    page.wait_for_selector("#review-findings .src-finding", timeout=WAIT_MS)
    _player_at(page, "Test-Video-2", 30)
    page.wait_for_function("SyncPlayer.isOpen()", timeout=WAIT_MS)
    assert page.is_visible("#sync-player-bar")
    assert page.is_visible("#btn-sync-player")
