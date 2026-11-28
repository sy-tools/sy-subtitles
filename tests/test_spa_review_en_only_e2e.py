"""E2E for the review screen of a talk that has only one side to review.

The Review action is offered for any talk with a transcript or subtitles; the
screen must then not pretend there is a Ukrainian transcript: no empty editable
column, and a talk with subtitles only opens on its subtitles.
"""

import pytest

from tests.test_spa_auth_actions_e2e import MOCK_TREE, SPA_URL, _page, server  # noqa: F401

pytestmark = pytest.mark.e2e

EN_TALK = "2001-02-03_English-Only-Talk"
EN_META = "title: English-only talk\ndate: '2001-02-03'\nlocation: London (England)\nlanguage: en\n"
SRT_TALK = "2003-03-03_Subtitles-Only-Talk"

TREE = {
    "sha": "onesided1",
    "tree": MOCK_TREE["tree"]
    + [
        {"path": f"talks/{EN_TALK}/meta.yaml", "type": "blob"},
        {"path": f"talks/{EN_TALK}/transcript_en.txt", "type": "blob"},
        {"path": f"talks/{SRT_TALK}/meta.yaml", "type": "blob"},
        {"path": f"talks/{SRT_TALK}/Test-Video/final/uk.srt", "type": "blob"},
        {"path": f"talks/{SRT_TALK}/Test-Video/source/en.srt", "type": "blob"},
    ],
}

STATUS = {"version": 1, "updated_at": "2026-11-28T00:00:00Z", "talks": {}}


def _page_for_one_sided_talks(browser):
    ctx, pg = _page(browser, [], STATUS, tree=TREE)
    pg.route(
        f"**/raw.githubusercontent.com/**/{EN_TALK}/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=EN_META),
    )
    for talk in (EN_TALK, SRT_TALK):
        pg.route(f"**/raw.githubusercontent.com/**/{talk}/transcript_uk.txt", lambda r: r.fulfill(status=404, body=""))
    pg.route(f"**/raw.githubusercontent.com/**/{SRT_TALK}/transcript_en.txt", lambda r: r.fulfill(status=404, body=""))
    return ctx, pg


def test_a_talk_with_only_an_english_transcript_shows_english_in_both_columns(server, browser):  # noqa: F811
    ctx, pg = _page_for_one_sided_talks(browser)
    pg.goto(f"{server}{SPA_URL}#/review/{EN_TALK}")
    pg.wait_for_selector("#view-review.active .cell.uk .cell-text", timeout=10000)
    assert pg.locator("#col-header-left").text_content().strip().startswith("English")
    assert pg.locator("#col-header-right").text_content().strip().startswith("English")
    editable = pg.locator(".cell.uk .cell-text")
    assert editable.all_text_contents() == ["First paragraph.", "Second paragraph."]
    ctx.close()


def test_a_talk_with_only_subtitles_opens_on_its_subtitles(server, browser):  # noqa: F811
    ctx, pg = _page_for_one_sided_talks(browser)
    pg.goto(f"{server}{SPA_URL}#/review/{SRT_TALK}")
    pg.wait_for_selector("#view-review.active .cell.uk .cell-text", timeout=10000)
    assert pg.locator("#review-mode-select").evaluate("s => s.options[s.selectedIndex].value") == "srt"
    assert pg.locator(".cell.uk .cell-text").all_text_contents() == ["Перший субтитр", "Другий субтитр"]
    ctx.close()
