"""E2E: a transcript draft on the review screen belongs to ONE language.

The review screen edits the right column's transcript, and the person picks
that language. An unsaved edit is kept in localStorage keyed by paragraph, so
a key that does not say the language lets an English draft surface over the
Ukrainian transcript (or the other way round) — and the edit sync would then
commit it into the other language's file.

Signed out on purpose: these are local drafts; the sync side is covered by
tests/test_edit_sync.js.
"""

import json

import pytest

from tests.test_spa_auth_actions_e2e import SPA_URL, _page, server  # noqa: F401

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
STATUS = {"version": 1, "updated_at": "2026-11-29T00:00:00Z", "talks": {}}
EN_DRAFT = "First paragraph, corrected."
UK_DRAFT = "Перший абзац, виправлений."
LEGACY_KEY = f"review_{TALK}"


def _open(pg, server, query=""):  # noqa: F811
    pg.goto(f"{server}{SPA_URL}#/review/{TALK}{query}")
    _wait_cells(pg)


def _wait_cells(pg):
    pg.wait_for_selector("#view-review.active .cell.uk .cell-text", timeout=10000)
    pg.wait_for_function("() => document.getElementById('review-status').style.display === 'none'", timeout=10000)


def _right_texts(pg):
    return pg.locator(".cell.uk .cell-text").all_text_contents()


def _type_into_first_right_cell(pg, text):
    pg.locator(".cell.uk .cell-text").first.evaluate(
        "(el, t) => { el.innerText = t; el.dispatchEvent(new Event('input', {bubbles: true})); }", text
    )


def _right_header(pg):
    return pg.locator("#col-header-right").text_content().strip()


def _switch_right_column(pg, language):
    pg.click("#col-header-right")
    pg.locator("#transcript-dropdown-right div", has_text=language).click()
    pg.wait_for_function(
        "name => document.querySelector('.sy-modal')"
        " || document.getElementById('col-header-right').firstChild.textContent.startsWith(name)",
        arg=language,
        timeout=10000,
    )
    assert pg.locator(".sy-modal").count() == 0, "switching must not offer to discard a draft"
    _wait_cells(pg)


def test_an_english_draft_does_not_surface_over_the_ukrainian_transcript(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], STATUS, signed_in=False)
    _open(pg, server, "?left=en&right=en")
    assert _right_header(pg).startswith("English")
    _type_into_first_right_cell(pg, EN_DRAFT)

    _open(pg, server)
    assert _right_header(pg).startswith("Ukrainian")
    assert _right_texts(pg) == ["Перший абзац.", "Другий абзац."]
    assert pg.locator(".cell.uk.edited").count() == 0

    _open(pg, server, "?left=en&right=en")
    assert _right_texts(pg) == [EN_DRAFT, "Second paragraph."]
    ctx.close()


def test_switching_the_edited_language_keeps_each_languages_draft(server, browser):  # noqa: F811
    ctx, pg = _page(browser, [], STATUS, signed_in=False)
    _open(pg, server)
    _type_into_first_right_cell(pg, UK_DRAFT)

    _switch_right_column(pg, "English")
    assert _right_texts(pg) == ["First paragraph.", "Second paragraph."]

    _switch_right_column(pg, "Ukrainian")
    assert _right_texts(pg) == [UK_DRAFT, "Другий абзац."]
    ctx.close()


@pytest.mark.parametrize(
    ("draft", "shown_on", "absent_from"),
    [(UK_DRAFT, "", "?left=en&right=en"), (EN_DRAFT, "?left=en&right=en", "")],
    ids=["ukrainian-text", "english-text"],
)
def test_a_draft_stored_before_the_fix_reopens_on_the_language_it_is_written_in(
    server,  # noqa: F811
    browser,
    draft,
    shown_on,
    absent_from,
):
    ctx, pg = _page(browser, [], STATUS, signed_in=False)
    legacy = json.dumps({"marks": {}, "edits": {"0": draft}})
    pg.add_init_script(
        f"if (!sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1');"
        f" localStorage.setItem({json.dumps(LEGACY_KEY)}, {json.dumps(legacy)}); }}"
    )
    _open(pg, server, absent_from)
    assert draft not in _right_texts(pg)
    _open(pg, server, shown_on)
    assert _right_texts(pg)[0] == draft
    ctx.close()


def test_a_draft_held_only_by_a_sync_base_from_before_the_fix_opens_on_that_bases_language(
    server,  # noqa: F811
    browser,
):
    synced = "Другий абзац, уже в чернетці PR."
    base = json.dumps({"doc": {LEGACY_KEY: {"marks": {}, "edits": {"1": synced}}}, "sha": "sha_base", "branch": "b"})
    ctx, pg = _page(browser, [], STATUS, signed_in=False)
    pg.add_init_script(
        f"if (!sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1');"
        f" localStorage.setItem({json.dumps(f'sy_sync_base_{TALK}__transcript-uk')}, {json.dumps(base)}); }}"
    )
    _open(pg, server)
    assert _right_texts(pg) == ["Перший абзац.", synced]
    ctx.close()
