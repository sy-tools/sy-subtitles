"""A language switch leaves no text in the language it switched away from.

``SPA.toggleLang()`` rewrites what carries a ``data-i18n*`` attribute and then
calls a hand-kept list of painters. Text a screen composed from ``t(...)`` at
render time — an ``innerHTML`` template, a ``<select>``'s options, the tab
title — is reached only when its painter is on that list, and nothing says
when one is missing: the screen just keeps the old language until it is
drawn again for some other reason.

So this does not trust the list. It opens every screen the router can show,
switches the language, and reads what the user can see: every visible text
node, the options of every visible ``<select>``, the ``title``/``aria-label``/
``placeholder`` of every visible element and ``document.title``. Any of it
that still holds a phrase of the old language's dictionary — one the new
language says differently — is a string the switch did not reach.

``test_every_route_is_audited`` holds the screen list to the router, so a new
screen cannot be added without being audited.
"""

import json
import re
from pathlib import Path

import pytest

from tests.test_preview_spa import (  # noqa: F401  — re-exported fixtures
    goto_spa,
    mock_player_js,
    mock_youtube_js,
    page,
    server,
    spa_path,
)
from tests.test_spa_add_progress_e2e import TALK as NEW_TALK
from tests.test_spa_add_progress_e2e import _github
from tests.test_spa_auth_actions_e2e import REVIEW_STATUS_UNASSIGNED, SPA_URL
from tests.test_spa_auth_actions_e2e import _page as _auth_page
from tests.test_spa_review_findings_e2e import _open_findings
from tests.test_spa_review_findings_e2e import _wire as _wire_findings

pytestmark = pytest.mark.e2e

TALK = "2001-01-01_Test-Talk"
APP_JS = Path(__file__).parent.parent / "site" / "js" / "app.js"

# Reads what the user can see and returns each place that still holds a phrase
# of `from`. A phrase is the longest literal run of a dictionary value between
# its {placeholders}; short ones ("OK", "EN") are skipped, as is any the other
# language spells the same or contains — those prove nothing either way. A
# phrase inside a longer one that also matched ("Cancel" in "Cancel the edit")
# is the same string seen twice, and is reported once.
AUDIT_JS = r"""
(from) => {
  const to = from === 'uk' ? 'en' : 'uk';
  const CYR = /[А-Яа-яІіЇїЄєҐґ]/;
  const phrase = (s) => String(s).split(/\{[^}]*\}/).map((x) => x.trim())
    .sort((a, b) => b.length - a.length)[0] || '';
  const probes = [];
  for (const [key, value] of Object.entries(I18N[from])) {
    const other = I18N[to][key];
    if (typeof value !== 'string' || typeof other !== 'string' || value === other) continue;
    const p = phrase(value);
    if (p.length < (from === 'uk' ? 5 : 8)) continue;
    if (from === 'uk' && !CYR.test(p)) continue;
    if (from === 'en' && (CYR.test(p) || !/\s/.test(p) || other.includes(p))) continue;
    probes.push([key, p]);
  }
  const shown = (el) => !!el && el.getClientRects().length > 0
    && getComputedStyle(el).visibility !== 'hidden';
  const where = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')
    + (typeof el.className === 'string' && el.className.trim()
      ? '.' + el.className.trim().split(/\s+/)[0] : '');
  const seen = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.nodeValue.trim()) continue;
    const host = el.closest('option') ? el.closest('select') : el;
    if (shown(host)) seen.push([where(el), n.nodeValue]);
  }
  for (const el of document.querySelectorAll('[title],[aria-label],[placeholder]')) {
    if (!shown(el)) continue;
    for (const a of ['title', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v) seen.push([where(el) + '@' + a, v]);
    }
  }
  seen.push(['document.title', document.title]);
  const out = new Set();
  for (const [at, text] of seen) {
    const hits = probes.filter(([, p]) => text.includes(p));
    for (const [key, p] of hits) {
      if (hits.some(([, q]) => q !== p && q.includes(p))) continue;
      out.add(key + '  @ ' + at + '  "' + text.trim().slice(0, 80) + '"');
    }
  }
  if (document.documentElement.lang !== to) out.add('<html lang="' + document.documentElement.lang + '">');
  return [...out].sort();
}
"""


def _start_in(pg, lang):
    # The stored preference, not navigator.language: the app reads it first.
    pg.add_init_script(f"localStorage.setItem('sy_lang', '{lang}')")


def _switch_leaves_nothing_behind(pg, lang):
    assert pg.evaluate("() => i18n.lang()") == lang, "the screen was not drawn in the starting language"
    pg.evaluate("() => SPA.toggleLang()")
    left = pg.evaluate(AUDIT_JS, lang)
    assert left == [], "still in the old language after the switch:\n" + "\n".join(left)


def _index(pg, srv):
    goto_spa(pg, srv)
    pg.wait_for_selector(".talk-item")
    return pg


def _preview(pg, srv):
    goto_spa(pg, srv, f"#/preview/{TALK}/Test-Video")
    pg.wait_for_selector("#mock-player", state="visible")
    return pg


def _review_transcript(pg, srv):
    goto_spa(pg, srv, f"#/review/{TALK}")
    pg.wait_for_selector("#view-review .cell.en")
    return pg


def _review_srt(pg, srv):
    goto_spa(pg, srv, f"#/review/{TALK}")
    pg.wait_for_selector("#review-mode-select option[value='srt']", state="attached")
    pg.select_option("#review-mode-select", index=1)
    pg.wait_for_function("() => reviewState.mode === 'srt'")
    pg.wait_for_selector("#view-review .cell.en")
    return pg


def _review_findings(pg, srv):
    _wire_findings(pg)
    _open_findings(pg, srv)
    return pg


def _watch(pg, srv):
    goto_spa(pg, srv, "#/watch")
    pg.wait_for_function("() => document.getElementById('p-title').textContent.trim() !== ''")
    return pg


def _share_missing(pg, srv):
    goto_spa(pg, srv, "#/s/0000000000")
    pg.wait_for_selector('#share-note[data-state="missing"]', state="visible")
    return pg


TALK_SCREENS = {
    "index": _index,
    "preview": _preview,
    "review-transcript": _review_transcript,
    "review-srt": _review_srt,
    "review-findings": _review_findings,
    "watch": _watch,
    "share": _share_missing,
}


def _add_form(browser, srv, lang):
    ctx, pg = _auth_page(browser, [], REVIEW_STATUS_UNASSIGNED)
    pg.route("**/api.github.com/graphql", lambda r: r.fulfill(json={"data": {}}))
    _start_in(pg, lang)
    talk = json.dumps({"t": "Brand New Talk", "d": "2002-02-02", "u": "https://www.amruta.org/talk/"})
    pg.goto(f"{srv}{SPA_URL}#/add?data={talk}")
    pg.wait_for_selector("#add-form", state="visible")
    return ctx, pg


def _add_access(browser, srv, lang):
    ctx, pg = _auth_page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    _start_in(pg, lang)
    pg.goto(f"{srv}{SPA_URL}#/add")
    pg.wait_for_selector("#add-state-access", state="visible")
    return ctx, pg


def _add_progress_signed_out(browser, srv, lang):
    ctx, pg = _auth_page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    _start_in(pg, lang)
    pg.goto(f"{srv}{SPA_URL}#/add/progress/{NEW_TALK}/9")
    pg.wait_for_selector("#add-progress .add-progress")
    return ctx, pg


def _add_progress(browser, srv, lang):
    ctx, pg = _auth_page(browser, [], REVIEW_STATUS_UNASSIGNED)
    _github(pg, merged=True)
    _start_in(pg, lang)
    pg.goto(f"{srv}{SPA_URL}#/add/progress/{NEW_TALK}/9")
    pg.wait_for_selector("#add-progress .add-thread__stop--running")
    return ctx, pg


ADD_SCREENS = {
    "add-form": _add_form,
    "add-access": _add_access,
    "add-progress-signed-out": _add_progress_signed_out,
    "add-progress": _add_progress,
}

# Keyed by the condition route() tests; a branch left unaudited says why.
ROUTES = {
    "hash.startsWith('/preview/')": ["preview"],
    "hash.startsWith('/review/')": ["review-transcript", "review-srt", "review-findings"],
    "sharing": ["share"],
    "hash.startsWith('/watch')": ["watch"],
    "hash.startsWith('/add')": ["add-form", "add-access", "add-progress-signed-out", "add-progress"],
    # The help sheet is modal over whatever screen is under it: the preferences
    # menu, and so the switch, cannot be reached while it is open.
    "HelpVideos.linkedFile": [],
    "showIndex()": ["index"],
}


@pytest.mark.parametrize("lang", ["uk", "en"])
@pytest.mark.parametrize("screen", sorted(TALK_SCREENS))
def test_a_language_switch_reaches_every_string_on_a_talk_screen(screen, lang, page, server):  # noqa: F811
    _start_in(page, lang)
    TALK_SCREENS[screen](page, server)
    _switch_leaves_nothing_behind(page, lang)


@pytest.mark.parametrize("lang", ["uk", "en"])
@pytest.mark.parametrize("screen", sorted(ADD_SCREENS))
def test_a_language_switch_reaches_every_string_on_an_add_screen(screen, lang, browser, server):  # noqa: F811
    ctx, pg = ADD_SCREENS[screen](browser, server, lang)
    try:
        _switch_leaves_nothing_behind(pg, lang)
    finally:
        ctx.close()


def test_every_route_is_audited():
    src = APP_JS.read_text(encoding="utf-8")
    body = re.search(r"\nfunction route\(\) \{\n(.*?)\n\}\n", src, re.S)
    assert body, "route() not found in app.js"
    branches = re.findall(
        r"(?:if|else if) \((hash\.startsWith\('[^']+'\)|sharing|HelpVideos\.linkedFile)", body.group(1)
    )
    branches = [b for b in branches if b != "hash.startsWith('/preview/') || hash.startsWith('/review/')"]
    if "showIndex();\n  }" in body.group(1) or re.search(r"\} else \{[^}]*showIndex\(\)", body.group(1), re.S):
        branches.append("showIndex()")
    unknown = sorted(set(branches) - set(ROUTES))
    assert unknown == [], f"route() shows screens this audit does not know: {unknown}"
    audited = {s for screens in ROUTES.values() for s in screens}
    assert audited == set(TALK_SCREENS) | set(ADD_SCREENS)
