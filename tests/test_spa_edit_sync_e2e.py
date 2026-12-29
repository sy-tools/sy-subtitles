"""E2E for the SPA's edit auto-sync feature (site/js/edit_sync.js wired into
site/index.html).

For a signed-in user on a review/preview view, edits stored in localStorage
auto-sync to a file-scoped state file (.review-sync/<talkId>/<target>.json) on
a deterministic branch (sync/<login>/<talkId>--<target>) behind a draft PR,
where the target names the edited file (transcript-<lang> or <video>-<lang>).
This suite drives the real browser flow with all GitHub endpoints mocked via
page.route:

  1. first edit bootstraps the branch, state file, draft PR AND commits the
     real edited file (v2 pushes the transcript alongside the state file),
  2. cross-device pull adopts remote edits without pushing,
  3. a CAS 409 triggers a fetch + three-way merge + retry,
  4. the signed-in preview hides Copy-all + the issue button, and the removed
     one-button PR control (#btn-preview-pr) is absent (signed out keeps the
     affordances in marker mode),
  5. finalize (from the chip dropdown) deletes the state file and marks the
     draft PR ready via GraphQL — no re-commit, no new branch/PR,
  6. a NEW edit after finalize re-drafts the PR (GraphQL) and re-pushes state,
  7. the sync chip's dropdown opens the PR url,
  8. a preview subtitle edit syncs to the VIDEO-scoped target (its own branch/
     state/PR + final/uk.srt), distinct from the transcript target — v3's
     file-scoped PRs,
  9. an edit the loaded SRT already contains is retired from the device, and
     the edits of a MERGED sync PR are cleared instead of being proposed again
     — unless no file push carried them, or the row is a placeholder nobody has
     typed into yet.

The harness mirrors tests/test_spa_auth_actions_e2e.py: a local http.server
serves site/ with window.__SY_* injected in <head>, the signed-in session is
seeded via sy_gh_token / sy_gh_user, and window.open is stubbed. Generic
GitHub routes are registered first; specific routes after (later routes win).
"""

import base64
import http.server
import json
import re
import threading
from pathlib import Path
from urllib.parse import urlparse

import pytest
from playwright.sync_api import expect

from tests.e2e_caret import caret_to_end
from tests.spa_sources import SERVED_SITE
from tools.serve_auth_local import SpaHTTPServer

pytestmark = pytest.mark.e2e

SPA_URL = "/index.html"
MOCK_PLAYER_JS = (Path(__file__).parent / "fixtures" / "mock_vimeo_player.js").read_text()

# Session identity: the sync branch is derived from this login + the talk id +
# the file-scoped target. The review view here opens in transcript-default
# mode, so its target is transcript-<rightLang> (rightLang defaults to uk).
LOGIN = "tester"
TALK_ID = "2001-01-01_Test-Talk"
VIDEO_SLUG = "Test-Video"
SYNC_TARGET = "transcript-uk"
SYNC_BRANCH = f"sync/{LOGIN}/{TALK_ID}--{SYNC_TARGET}"
STATE_PATH = f".review-sync/{TALK_ID}/{SYNC_TARGET}.json"
REVIEW_KEY = f"review_transcript_{TALK_ID}_uk"
SYNC_BASE_KEY = f"sy_sync_base_{TALK_ID}__{SYNC_TARGET}"

PR_NUMBER = 88
PR_URL = "https://github.com/sy-tools/sy-subtitles/pull/88"
PR_NODE_ID = "PR_n88"

SAMPLE_META = """title: 'Test Talk: Subtitle Preview'
date: '2001-01-01'
location: Test Location
videos:
- slug: Test-Video
  title: Test Video
  video_ref: r1DBtMTl9VW1NC
"""

SAMPLE_UK_SRT = """1
00:00:01,000 --> 00:00:05,000
Перший субтитр

2
00:00:06,000 --> 00:00:10,000
Другий субтитр
"""

SAMPLE_EN_SRT = SAMPLE_UK_SRT.replace("Перший субтитр", "First subtitle").replace("Другий субтитр", "Second subtitle")
SAMPLE_EN = "Talk Language: English\n\nFirst paragraph.\n\nSecond paragraph.\n"
SAMPLE_UK = "Мова промови: англійська\n\nПерший абзац.\n\nДругий абзац.\n"
# rightParas[0] == "Перший абзац." after the header line is stripped.
PARA0 = "Перший абзац."

# A corrected file as the page reads it, and as it is once others have changed it.
READ_BLOB, CHANGED_BLOB = "blob1", "blob2"

MOCK_TREE = {
    "sha": "test123",
    "tree": [
        {"path": f"talks/{TALK_ID}/{VIDEO_SLUG}/final/uk.srt", "type": "blob", "sha": READ_BLOB},
        {"path": f"talks/{TALK_ID}/{VIDEO_SLUG}/source/en.srt", "type": "blob", "sha": READ_BLOB},
        {"path": f"talks/{TALK_ID}/meta.yaml", "type": "blob"},
        {"path": f"talks/{TALK_ID}/review_report.md", "type": "blob"},
        {"path": f"talks/{TALK_ID}/transcript_en.txt", "type": "blob", "sha": READ_BLOB},
        {"path": f"talks/{TALK_ID}/transcript_uk.txt", "type": "blob", "sha": READ_BLOB},
    ],
}

REVIEW_STATUS_UNASSIGNED = {
    "version": 1,
    "updated_at": "2026-07-12T00:00:00Z",
    "talks": {
        TALK_ID: {
            "status": "pending",
            "reviewer": None,
            "issue_number": 42,
            "updated_at": "2026-07-12T00:00:00Z",
        },
    },
}

# Chip / dropdown labels (English | Ukrainian) — both UI languages accepted.
SYNCED_LABEL_RE = "Synced|Синхронізовано"
READY_LABEL_RE = "In review|На ревʼю"
FINALIZE_LABEL_RE = "Finalize|Фіналізувати"
OPEN_PR_LABEL_RE = "View on GitHub|Переглянути на GitHub"


@pytest.fixture(scope="module")
def server():
    injected = (
        (SERVED_SITE / "index.html")
        .read_text()
        .replace(
            "<head>",
            "<head><script>window.__SY_REPO='sy-tools/sy-subtitles';"
            "window.__SY_GH_CLIENT_ID='Iv1.test';"
            "window.__SY_GH_EXCHANGE_URL='https://sy-subtitles-oauth.sy-tools.workers.dev/exchange';</script>",
            1,
        )
        .encode("utf-8")
    )
    directory = str(SERVED_SITE)

    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=directory, **k)

        def log_message(self, *a):
            pass

        def do_GET(self):
            if self.path.split("?", 1)[0] in ("/", "/index.html"):
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(injected)))
                self.end_headers()
                self.wfile.write(injected)
                return
            super().do_GET()

    httpd = SpaHTTPServer(("127.0.0.1", 0), Handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{port}"
    httpd.shutdown()
    httpd.server_close()


# --- doc / body helpers ----------------------------------------------------


def sync_doc(entries, revision=1):
    """A remote sync document as edit_sync.js models it."""
    return {
        "version": 1,
        "revision": revision,
        "updatedAt": "2026-07-13T00:00:00Z",
        "client": "remoteclient",
        "talkId": TALK_ID,
        "entries": entries,
    }


def sync_doc_b64(entries, revision=1):
    """base64 of the JSON document, as the Contents API `content` field."""
    return base64.b64encode(json.dumps(sync_doc(entries, revision)).encode("utf-8")).decode("ascii")


def review_entry(edits, marks=None):
    return {"marks": marks or {}, "edits": edits}


def decode_put_doc(call):
    """Parse the sync document out of a recorded PUT to the state file."""
    return json.loads(base64.b64decode(call["body"]["content"]).decode("utf-8"))


# --- routing ---------------------------------------------------------------


def _put_status(body):
    """GitHub answers 200 to an update of the version `sha` names, and 201 where the PUT made the file."""
    return 200 if (body or {}).get("sha") else 201


def _record(calls, status, payload):
    def handle(route):
        req = route.request
        calls.append(
            {
                "method": req.method,
                "url": req.url,
                "body": json.loads(req.post_data) if req.post_data else None,
            }
        )
        route.fulfill(status=status, content_type="application/json", body=json.dumps(payload))

    return handle


def _wire(pg, calls, review_status, sync_opts):
    """Register read mocks first, then write mocks (later-registered win).

    sync_opts controls the .review-sync/<talkId>.json contents endpoint:
      get_mode:          "404" (no state yet) or "doc" (return doc_entries)
      doc_entries:       entries returned for get_mode=="doc"
      doc_sha:           sha returned with the doc (default "shaR1")
      put_conflict_once: first PUT -> 409, then a GET returns conflict_entries
      conflict_entries:  the remote doc served after the 409 (CAS merge input)
      conflict_sha:      sha for the conflict doc (default "shaRemote")
      branch_gone:       the sync branch's head answers 404 (deleted, e.g. by a merge)
      open_pr:           the PR open from the sync branch (default: none)
      prs_by_head:       every PR ever opened from the sync branch, newest first
      state_commits:     the commits that touched the state file, newest first
      file_commits:      those of the sync branch that touched the corrected file, newest first
      main_file_commits: those of main
      pr_file_commits:   those of the merged PR, whose branch is gone
      files_at_commit:   {sha: {repo path: text}} — what the Contents API answers for
                         ?ref=<sha>; a path the commit lacks is a 404, and an int in
                         place of the text is the HTTP status of a failed read. Any
                         other commit has the corrected file as the page reads it

    and the markers issue endpoint:
      stale_issue_bodies: a list the test may append to at any time; each single-issue
                          GET consumes one entry and answers with THAT body instead of
                          the issue's current one (a read that lags our own write)
      issue_state:        set by the first _wire and reused by later ones, so that every
                          tab wired with the same sync_opts talks to ONE markers issue
    """
    state = {"conflicted": False}

    # 1) generic API + raw + vimeo (read side)
    pg.route(
        "**/api.github.com/**",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            headers={"ETag": '"e2e"'},
            body=json.dumps(MOCK_TREE),
        ),
    )
    pg.route("**/raw.githubusercontent.com/**", lambda r: r.fulfill(status=404, body="not found"))
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_META),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/uk.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK_SRT),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/source/en.srt*",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_EN_SRT),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_en.txt*",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_EN),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/review-status.json",
        lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(review_status)),
    )
    pg.route(
        "**/player.vimeo.com/api/player.js",
        lambda r: r.fulfill(status=200, content_type="application/javascript", body=MOCK_PLAYER_JS),
    )
    pg.route(
        "**/player.vimeo.com/video/**",
        lambda r: r.fulfill(status=200, content_type="text/html", body="<html></html>"),
    )

    # Repo root: the write-access probe (#753) GETs this on boot. The signed-in
    # test user HAS write access, so report push=true — else ghWriteUser() is null
    # and the sync engines never attach.
    pg.route(
        "**/api.github.com/repos/sy-tools/sy-subtitles",
        lambda r: r.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"permissions": {"push": True, "pull": True}}),
        ),
    )

    # 2) write endpoints — registered last so they shadow the generic API mock.
    pg.route("**/api.github.com/repos/**/git/ref/heads/main", _record(calls, 200, {"object": {"sha": "base1"}}))
    pg.route("**/api.github.com/repos/**/git/refs", _record(calls, 201, {}))

    def sync_branch_head(route):
        if sync_opts.get("branch_gone"):
            route.fulfill(status=404, content_type="application/json", body=json.dumps({"message": "Not Found"}))
        else:
            route.fulfill(status=200, content_type="application/json", body=json.dumps({"object": {"sha": "sync1"}}))

    pg.route("**/api.github.com/repos/**/git/ref/heads/sync/**", sync_branch_head)

    def state_history(route):
        commits = [{"sha": sha} for sha in sync_opts.get("state_commits", [])]
        route.fulfill(status=200, content_type="application/json", body=json.dumps(commits))

    pg.route(re.compile(r"api\.github\.com/repos/[^?]+/commits\?.*path=\.review-sync"), state_history)

    def file_history(route):
        ref = re.search(r"[?&]sha=([^&]+)", route.request.url)[1]
        kind = {"main": "main_file_commits", PR_HEAD: "pr_file_commits"}.get(ref, "file_commits")
        commits = [*sync_opts.get(kind, []), {"sha": "built", "parent": "root", "message": "Build"}]
        body = [
            {"sha": c["sha"], "commit": {"message": c["message"]}, "parents": [{"sha": c["parent"]}]} for c in commits
        ]
        route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

    pg.route(re.compile(r"api\.github\.com/repos/[^?]+/commits\?.*path=talks"), file_history)

    def merge_base(route):
        of_main = [c["sha"] for c in sync_opts.get("main_file_commits", [])]
        shared = [c["sha"] for c in sync_opts.get("file_commits", []) if c["sha"] in of_main]
        body = {"merge_base_commit": {"sha": [*shared, "built"][0]}, "commits": []}
        route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

    pg.route("**/api.github.com/repos/**/compare/**", merge_base)

    def commit_on_the_branch():
        written = sync_opts.setdefault("written", ["sync1"])
        written.append(f"put{len(written)}")
        return {"sha": written[-1], "parents": [{"sha": written[-2]}]}

    def delete_ref(route):
        # DELETE /git/refs/heads/<branch> — teardown drops the sync branch.
        req = route.request
        calls.append({"method": req.method, "url": req.url, "body": None})
        route.fulfill(status=204, body="")

    pg.route("**/api.github.com/repos/**/git/refs/heads/**", delete_ref)

    def pulls(route):
        req = route.request
        if req.method == "GET":
            # findOpenPrByHead, or with state=all listPrsByHead: what became of the sync PR.
            is_history = "state=all" in req.url
            prs = sync_opts.get("prs_by_head", []) if is_history else [pr for pr in [sync_opts.get("open_pr")] if pr]
            route.fulfill(status=200, content_type="application/json", body=json.dumps(prs))
            return
        calls.append(
            {"method": req.method, "url": req.url, "body": json.loads(req.post_data) if req.post_data else None}
        )
        route.fulfill(
            status=201,
            content_type="application/json",
            body=json.dumps({"number": PR_NUMBER, "html_url": PR_URL, "node_id": PR_NODE_ID, "draft": True}),
        )

    pg.route("**/api.github.com/repos/**/pulls**", pulls)

    def graphql(route):
        # Draft <-> ready are the only GraphQL mutations; dispatch by the query
        # text so a finalize (markPullRequestReadyForReview) and an
        # edit-after-finalize (convertPullRequestToDraft) each get a matching
        # reply. Always record for the assertions.
        req = route.request
        body = json.loads(req.post_data) if req.post_data else None
        query = (body or {}).get("query", "")
        if "object(expression" in query:
            # The index's meta.yaml batch (js/meta_batch.js) is a read, so it
            # stays out of `calls`, which the tests read as the write log.
            blobs = {
                alias: {"text": SAMPLE_META, "isTruncated": False}
                for alias in body["variables"]
                if alias not in ("owner", "name")
            }
            route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({"data": {"repository": blobs}}),
            )
            return
        calls.append({"method": req.method, "url": req.url, "body": body})
        if "convertPullRequestToDraft" in query:
            data = {"convertPullRequestToDraft": {"pullRequest": {"isDraft": True}}}
        else:
            data = {"markPullRequestReadyForReview": {"pullRequest": {"isDraft": False}}}
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"data": data}))

    pg.route("**/api.github.com/graphql", graphql)

    # Issue endpoints for marker-sync (create / list / get / patch) + labels.
    issue_state = sync_opts.setdefault("issue_state", {"issue": None, "next": 900})

    def labels(route):
        route.fulfill(status=201, content_type="application/json", body=json.dumps({}))

    pg.route("**/api.github.com/repos/**/labels", labels)

    def issues(route):
        req = route.request
        method = req.method
        url = req.url
        if method == "GET" and "/issues?" in url:  # list by label
            rows = [issue_state["issue"]] if issue_state["issue"] else []
            route.fulfill(status=200, content_type="application/json", body=json.dumps(rows))
            return
        if method == "GET":  # single issue
            served = issue_state["issue"] or {}
            stale_bodies = sync_opts.get("stale_issue_bodies")
            if stale_bodies:
                served = dict(served, body=stale_bodies.pop(0))
            route.fulfill(status=200, content_type="application/json", body=json.dumps(served))
            return
        body = json.loads(req.post_data) if req.post_data else {}
        calls.append({"method": method, "url": url, "body": body})
        if method == "POST":
            n = issue_state["next"]
            issue_state["next"] += 1
            issue_state["issue"] = {
                "number": n,
                "title": body.get("title"),
                "state": "open",
                "node_id": f"I_{n}",
                "html_url": f"https://github.com/x/issues/{n}",
                "body": body.get("body", ""),
            }
            route.fulfill(status=201, content_type="application/json", body=json.dumps(issue_state["issue"]))
            return
        if issue_state["issue"]:  # PATCH
            if "body" in body:
                issue_state["issue"]["body"] = body["body"]
            if "state" in body:
                issue_state["issue"]["state"] = body["state"]
        route.fulfill(status=200, content_type="application/json", body=json.dumps(issue_state["issue"] or {}))

    pg.route("**/api.github.com/repos/**/issues**", issues)

    def is_answered_from_a_commit(route):
        path, _, ref = route.request.url.split("/contents/", 1)[1].partition("?ref=")
        at_commit = sync_opts.get("files_at_commit", {}).get(ref)
        if at_commit is None and path.startswith(".review-sync/"):
            return False
        unchanged = {path: SAMPLE_UK_SRT if path.endswith(".srt") else SAMPLE_UK}
        text = (unchanged if at_commit is None else at_commit).get(path, 404)
        if isinstance(text, int):
            route.fulfill(status=text, content_type="application/json", body=json.dumps({"message": "failed"}))
            return True
        content = base64.b64encode(text.encode("utf-8")).decode("ascii")
        route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({"content": content, "sha": READ_BLOB if at_commit is None else CHANGED_BLOB}),
        )
        return True

    def talks_contents(route):
        req = route.request
        if req.method == "GET":
            is_answered_from_a_commit(route)
            return
        calls.append(
            {"method": req.method, "url": req.url, "body": json.loads(req.post_data) if req.post_data else None}
        )
        route.fulfill(
            status=_put_status(calls[-1]["body"]),
            content_type="application/json",
            body=json.dumps({"content": {"sha": "blobP"}, "commit": commit_on_the_branch()}),
        )

    pg.route("**/api.github.com/repos/**/contents/talks/**", talks_contents)

    def review_sync_contents(route):
        req = route.request
        method = req.method
        if method == "GET":
            if is_answered_from_a_commit(route):
                return
            serve_doc = state["conflicted"] or sync_opts.get("get_mode") == "doc"
            if serve_doc:
                if state["conflicted"]:
                    entries = sync_opts.get("conflict_entries", {})
                    sha = sync_opts.get("conflict_sha", "shaRemote")
                else:
                    entries = sync_opts.get("doc_entries", {})
                    sha = sync_opts.get("doc_sha", "shaR1")
                route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps({"content": sync_doc_b64(entries), "sha": sha}),
                )
            else:
                route.fulfill(status=404, content_type="application/json", body=json.dumps({"message": "Not Found"}))
            return
        # PUT / DELETE — record the write.
        calls.append({"method": method, "url": req.url, "body": json.loads(req.post_data) if req.post_data else None})
        if method == "PUT":
            if sync_opts.get("put_conflict_once") and not state["conflicted"]:
                state["conflicted"] = True
                route.fulfill(status=409, content_type="application/json", body=json.dumps({"message": "conflict"}))
                return
            route.fulfill(
                status=_put_status(calls[-1]["body"]),
                content_type="application/json",
                body=json.dumps({"content": {"sha": "shaP1"}, "commit": commit_on_the_branch()}),
            )
            return
        # DELETE
        route.fulfill(status=200, content_type="application/json", body=json.dumps({}))

    pg.route("**/api.github.com/repos/**/contents/.review-sync/**", review_sync_contents)


def _page(browser, calls, review_status, sync_opts=None, signed_in=True):
    ctx = browser.new_context()
    return ctx, _tab(ctx, calls, review_status, sync_opts, signed_in)


def _tab(ctx, calls, review_status, sync_opts=None, signed_in=True):
    pg = ctx.new_page()
    _wire(pg, calls, review_status, sync_opts or {})
    pg.add_init_script(
        "localStorage.removeItem('sy_tree_cache__main');localStorage.removeItem('sy_review_status__main');"
    )
    if signed_in:
        pg.add_init_script(
            "localStorage.setItem('sy_gh_token', 'gho_e2e');"
            "localStorage.setItem('sy_gh_user',"
            f" JSON.stringify({{login: '{LOGIN}', avatar_url: 'icon.png'}}));"
        )
    pg.add_init_script(
        "window.__spa_auto_info_confirm = true;"
        "window.__opened = []; window.open = function(u){ window.__opened.push(u); };"
    )
    return pg


# --- helpers on the running page ------------------------------------------


def _open_review(pg, server):
    pg.goto(f"{server}{SPA_URL}#/review/{TALK_ID}")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk .cell-text').length > 0", timeout=10000)


def _wait_chip(pg, label_re, timeout=10000):
    pg.wait_for_function(
        "() => {"
        "  const chip = document.getElementById('sync-chip');"
        "  const txt = document.getElementById('sync-chip-text');"
        f"  return chip && chip.style.display !== 'none' && txt && /{label_re}/.test(txt.textContent);"
        "}",
        timeout=timeout,
    )


def _wait_chip_synced(pg, timeout=10000):
    _wait_chip(pg, SYNCED_LABEL_RE, timeout)


def _edit_first_review_cell(pg, appended):
    cell = pg.locator(".cell.uk .cell-text").first
    cell.click()
    caret_to_end(pg)
    cell.type(appended)
    # -> engine.flushSoon() (1.5s coalesce). Not by Tab: in WebKit that puts the caret into the next cell.
    cell.blur()


def _open_chip_dropdown(pg):
    """Click the chip button and wait until its dropdown is open and populated.

    The chip button ALWAYS toggles the dropdown in v2; items are plain <div>s
    appended when it opens.
    """
    pg.click("#sync-chip-btn")
    pg.wait_for_function(
        "() => { const dd = document.getElementById('sync-chip-dropdown');"
        " return dd && dd.classList.contains('open') && dd.children.length > 0; }",
        timeout=5000,
    )


def _click_dropdown_item(pg, label_re):
    """Open the dropdown and click the item whose text matches label_re."""
    _open_chip_dropdown(pg)
    pg.locator("#sync-chip-dropdown div", has_text=re.compile(label_re)).first.click()


def _review_sync_puts(calls):
    return [c for c in calls if c["method"] == "PUT" and "/contents/.review-sync/" in c["url"].split("?")[0]]


def _methods_urls(calls):
    return [(c["method"], c["url"].split("/repos/")[-1].split("?")[0]) for c in calls]


# ---------------------------------------------------------------------------
# 1. First edit bootstraps branch + state file + draft PR.
# ---------------------------------------------------------------------------


def test_first_edit_bootstraps_branch_state_and_draft_pr(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)

    _edit_first_review_cell(pg, " SYNCED123")
    _wait_chip_synced(pg)

    seq = _methods_urls(calls)
    assert ("POST", "sy-tools/sy-subtitles/git/refs") in seq
    assert ("POST", "sy-tools/sy-subtitles/pulls") in seq

    refs = next(c for c in calls if c["url"].endswith("/git/refs"))
    assert refs["body"]["ref"] == "refs/heads/" + SYNC_BRANCH

    puts = _review_sync_puts(calls)
    assert len(puts) == 1
    put = puts[0]
    assert put["url"].split("?")[0].endswith("/contents/" + STATE_PATH)
    assert put["body"]["branch"] == SYNC_BRANCH
    doc = decode_put_doc(put)
    assert REVIEW_KEY in doc["entries"]
    edits = doc["entries"][REVIEW_KEY]["edits"]
    assert any("SYNCED123" in str(v) for v in edits.values())

    # v2 also commits the real edited file to the sync branch so the draft PR
    # diff is human-readable (a PUT to transcript_uk.txt, not just the state).
    real_put = next(
        c
        for c in calls
        if c["method"] == "PUT" and f"/contents/talks/{TALK_ID}/transcript_uk.txt" in c["url"].split("?")[0]
    )
    assert real_put["body"]["branch"] == SYNC_BRANCH
    committed = base64.b64decode(real_put["body"]["content"]).decode("utf-8")
    assert "SYNCED123" in committed

    pull = next(c for c in calls if c["method"] == "POST" and c["url"].endswith("/pulls"))
    assert pull["body"]["draft"] is True
    assert pull["body"]["head"] == SYNC_BRANCH
    assert pull["body"]["base"] == "main"

    assert pg.locator("#sync-chip").is_visible()
    assert re.search(SYNCED_LABEL_RE, pg.locator("#sync-chip-text").text_content())
    ctx.close()


# ---------------------------------------------------------------------------
# 2. Cross-device pull adopts remote edits without pushing.
# ---------------------------------------------------------------------------


def test_cross_device_pull_adopts_remote_edits_without_push(server, browser):
    calls = []
    remote_entries = {REVIEW_KEY: review_entry({"0": "REMOTE TEXT"})}
    ctx, pg = _page(
        browser,
        calls,
        REVIEW_STATUS_UNASSIGNED,
        {"get_mode": "doc", "doc_entries": remote_entries, "doc_sha": "shaR1"},
    )
    _open_review(pg, server)

    # The remote edit lands in the first cell without any local edit.
    pg.wait_for_function(
        "() => { const c = document.querySelector('.cell.uk .cell-text');"
        " return c && c.innerText.includes('REMOTE TEXT'); }",
        timeout=10000,
    )

    _no_push_coming(pg)
    assert not _review_sync_puts(calls), "clean local state must not push"
    assert not [c for c in calls if c["method"] == "POST" and c["url"].endswith("/pulls")]
    assert not [c for c in calls if c["url"].endswith("/git/refs")]
    ctx.close()


# ---------------------------------------------------------------------------
# 3. CAS 409 -> fetch, three-way merge, retry.
# ---------------------------------------------------------------------------


def test_cas_conflict_merges_and_retries(server, browser):
    calls = []
    # The concurrent writer touched a DIFFERENT index (1); our local edit is 0.
    conflict_entries = {REVIEW_KEY: review_entry({"1": "REMOTE_CAS"})}
    ctx, pg = _page(
        browser,
        calls,
        REVIEW_STATUS_UNASSIGNED,
        {
            "get_mode": "404",
            "put_conflict_once": True,
            "conflict_entries": conflict_entries,
            "conflict_sha": "shaRemote",
        },
    )
    _open_review(pg, server)

    _edit_first_review_cell(pg, " LOCAL_CAS")
    _wait_chip_synced(pg)

    puts = _review_sync_puts(calls)
    assert len(puts) == 2, "409 must be followed by a retry PUT"
    merged = decode_put_doc(puts[1])["entries"][REVIEW_KEY]["edits"]
    assert any("LOCAL_CAS" in str(v) for v in merged.values()), "local edit preserved"
    assert merged.get("1") == "REMOTE_CAS", "remote edit merged in"

    assert re.search(SYNCED_LABEL_RE, pg.locator("#sync-chip-text").text_content())
    ctx.close()


# ---------------------------------------------------------------------------
# 4. Signed in hides Copy-all; signed out shows it in marker mode.
# ---------------------------------------------------------------------------


def _open_preview_marker(pg, server):
    pg.goto(f"{server}{SPA_URL}#/preview/{TALK_ID}/{VIDEO_SLUG}")
    pg.wait_for_selector("#mock-player", state="visible", timeout=10000)


def test_signed_in_hides_copy_all_signed_out_shows(server, browser):
    ctx1, pg1 = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=True)
    _open_preview_marker(pg1, server)
    pg1.evaluate("SPA.setPreviewMode('marker')")  # default is edit since #748
    # Signed in, the auto-sync chip replaces the manual affordances: Copy-all
    # and the issue button are hidden (data-gh-hide), and the removed one-button
    # PR control is not in the DOM at all.
    assert not pg1.locator("#btn-copy-all").is_visible()
    assert not pg1.locator("#btn-preview-issue").is_visible()
    assert pg1.locator("#btn-preview-pr").count() == 0
    ctx1.close()

    ctx2, pg2 = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=False)
    _open_preview_marker(pg2, server)
    pg2.evaluate("SPA.setPreviewMode('marker')")  # opt into marker mode explicitly
    # In marker mode the signed-out Copy-all affordance shows.
    assert pg2.locator("#btn-copy-all").is_visible()
    # #btn-preview-pr never existed — absent regardless of auth state.
    assert pg2.locator("#btn-preview-pr").count() == 0
    ctx2.close()


# ---------------------------------------------------------------------------
# 5. Finalize (from the chip dropdown): delete state file, mark PR ready via
#    GraphQL. No re-commit, no new branch/PR.
# ---------------------------------------------------------------------------


def test_finalize_deletes_state_and_marks_ready(server, browser):
    calls = []
    local_edit = review_entry({"0": "LOCAL EDIT TEXT"})
    entries = {REVIEW_KEY: local_edit}
    ctx, pg = _page(
        browser,
        calls,
        REVIEW_STATUS_UNASSIGNED,
        {
            "get_mode": "doc",
            "doc_entries": entries,
            "doc_sha": "shaR1",
            "file_commits": [{"sha": "theirs", "parent": "built", "message": f"sync: {TALK_ID} edits"}],
        },
    )
    # Seed an attached DRAFT sync PR + a matching local edit + matching remote
    # doc, all of which survive the reload. Nothing is dirty on open, so
    # finalize takes the no-flush path (no re-commit).
    base_meta = {
        "doc": entries,
        "sha": "shaR1",
        "revision": 1,
        "prNumber": PR_NUMBER,
        "prUrl": PR_URL,
        "nodeId": PR_NODE_ID,
        "prDraft": True,
        "branch": SYNC_BRANCH,
    }
    pg.add_init_script(
        f"localStorage.setItem({json.dumps(SYNC_BASE_KEY)}, {json.dumps(json.dumps(base_meta))});"
        f"localStorage.setItem({json.dumps(REVIEW_KEY)}, {json.dumps(json.dumps(local_edit))});"
    )
    _open_review(pg, server)

    # The attached PR surfaces as a synced chip; finalize lives in its dropdown.
    _wait_chip_synced(pg)
    _click_dropdown_item(pg, FINALIZE_LABEL_RE)
    # finalize resolves -> success dialog (auto-confirmed) -> window.open(prUrl).
    pg.wait_for_function("() => window.__opened.length > 0", timeout=10000)
    assert pg.evaluate("window.__opened[0]") == PR_URL

    # State file removed on the sync branch.
    delete = next(
        c for c in calls if c["method"] == "DELETE" and c["url"].split("?")[0].endswith("/contents/" + STATE_PATH)
    )
    assert delete["body"]["branch"] == SYNC_BRANCH

    # Draft flipped to ready via GraphQL, keyed on the PR node id.
    graphql = next(c for c in calls if c["method"] == "POST" and c["url"].endswith("/graphql"))
    assert "markPullRequestReadyForReview" in graphql["body"]["query"]
    assert graphql["body"]["variables"]["id"] == PR_NODE_ID

    # No re-commit of the real file, no second branch, no second PR.
    assert not [
        c
        for c in calls
        if c["method"] == "PUT" and f"/contents/talks/{TALK_ID}/transcript_uk.txt" in c["url"].split("?")[0]
    ]
    assert not [c for c in calls if c["method"] == "POST" and c["url"].endswith("/git/refs")]
    assert not [c for c in calls if c["method"] == "POST" and c["url"].endswith("/pulls")]

    # Chip now shows the ready ("In review") state.
    pg.wait_for_function(
        "() => { const txt = document.getElementById('sync-chip-text');"
        f"  return txt && /{READY_LABEL_RE}/.test(txt.textContent); }}",
        timeout=10000,
    )
    assert re.search(READY_LABEL_RE, pg.locator("#sync-chip-text").text_content())
    ctx.close()


# ---------------------------------------------------------------------------
# 6. Edit after finalize re-drafts the PR (GraphQL) and re-pushes state.
# ---------------------------------------------------------------------------


def test_edit_after_finalize_redrafts(server, browser):
    calls = []
    # Seed an attached READY (non-draft) PR with no cached state (sha null) and
    # a clean local store; the remote state file is 404 (finalize removed it).
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    base_meta = {
        "doc": {},
        "sha": None,
        "revision": 1,
        "prNumber": PR_NUMBER,
        "prUrl": PR_URL,
        "nodeId": PR_NODE_ID,
        "prDraft": False,
        "branch": SYNC_BRANCH,
    }
    pg.add_init_script(f"localStorage.setItem({json.dumps(SYNC_BASE_KEY)}, {json.dumps(json.dumps(base_meta))});")
    _open_review(pg, server)

    # Attach surfaces the ready PR as the 'ready' chip state.
    _wait_chip(pg, READY_LABEL_RE)

    # A fresh edit must silently re-draft the PR and re-create the state file.
    _edit_first_review_cell(pg, " AFTER_FINAL")
    _wait_chip_synced(pg)

    graphql = next(c for c in calls if c["method"] == "POST" and c["url"].endswith("/graphql"))
    assert "convertPullRequestToDraft" in graphql["body"]["query"]
    assert graphql["body"]["variables"]["id"] == PR_NODE_ID

    puts = _review_sync_puts(calls)
    assert puts, "the re-drafted PR must get a fresh state-file PUT"
    assert decode_put_doc(puts[-1])["entries"][REVIEW_KEY]["edits"]

    # No new branch/PR — the finalized PR is reused.
    assert not [c for c in calls if c["method"] == "POST" and c["url"].endswith("/git/refs")]
    assert not [c for c in calls if c["method"] == "POST" and c["url"].endswith("/pulls")]
    ctx.close()


def test_a_correction_joins_the_pr_that_was_submitted_from_another_device(server, browser):
    submitted = sync_doc({REVIEW_KEY: review_entry({"1": "Другий абзац, подано."})}, revision=3)
    sync_opts = {
        "get_mode": "404",
        "open_pr": {"number": PR_NUMBER, "html_url": PR_URL, "node_id": PR_NODE_ID, "draft": False},
        "state_commits": ["submission", "correction"],
        "files_at_commit": {"submission": {}, "correction": {STATE_PATH: json.dumps(submitted)}},
    }
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _wait_chip(pg, READY_LABEL_RE)

    _edit_first_review_cell(pg, " Правка")
    # WebKit's Tab goes on to the next cell, and nothing is redrawn around a cell that is being typed into.
    pg.evaluate("document.activeElement.blur()")
    _wait_chip_synced(pg)

    both = {"0": "Перший абзац. Правка", "1": "Другий абзац, подано."}
    assert decode_put_doc(_review_sync_puts(calls)[-1])["entries"][REVIEW_KEY]["edits"] == both
    assert _committed(calls, TRANSCRIPT_PATH) == [
        SAMPLE_UK.replace("Перший абзац.", both["0"]).replace("Другий абзац.", both["1"])
    ]
    assert pg.locator(".cell.uk.edited .cell-text").all_inner_texts() == list(both.values())
    drafted = [c for c in calls if "convertPullRequestToDraft" in ((c["body"] or {}).get("query") or "")]
    assert [c["body"]["variables"]["id"] for c in drafted] == [PR_NODE_ID]
    assert not [c for c in calls if c["method"] == "POST" and c["url"].endswith(("/git/refs", "/pulls"))]
    ctx.close()


def test_a_pr_submitted_here_can_be_submitted_again_once_another_device_has_gone_on(server, browser):
    known = {"0": "Перший абзац, подано."}
    calls = []
    sync_opts = {
        "get_mode": "doc",
        "doc_entries": {REVIEW_KEY: review_entry({**known, "1": "Другий абзац, звідти."})},
        "doc_sha": "shaR3",
    }
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    entry = review_entry(known)
    _seed_once(pg, {REVIEW_KEY: entry, SYNC_BASE_KEY: _finalized_base({REVIEW_KEY: entry}, SYNC_BRANCH)})
    _open_review(pg, server)
    for is_reloaded in (False, True):
        if is_reloaded:
            pg.reload()
            pg.wait_for_selector(REVIEW_CELL)
        _wait_chip_synced(pg)
        _open_chip_dropdown(pg)
        expect(pg.locator("#sync-chip-dropdown div", has_text=re.compile(FINALIZE_LABEL_RE))).to_be_visible()
        pg.click("#sync-chip-btn")
    _click_dropdown_item(pg, FINALIZE_LABEL_RE)
    _wait_chip(pg, READY_LABEL_RE)
    assert [c["url"].split("/contents/")[-1] for c in calls if c["method"] == "DELETE"] == [STATE_PATH]
    _open_chip_dropdown(pg)
    expect(pg.locator("#sync-chip-dropdown div", has_text=re.compile(FINALIZE_LABEL_RE))).to_have_count(0)
    ctx.close()


# ---------------------------------------------------------------------------
# 7. The sync chip's dropdown opens the PR url.
# ---------------------------------------------------------------------------


def test_sync_chip_dropdown_opens_pr(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)

    _edit_first_review_cell(pg, " SYNCED123")
    _wait_chip_synced(pg)

    _click_dropdown_item(pg, OPEN_PR_LABEL_RE)
    pg.wait_for_function("() => window.__opened.length > 0", timeout=5000)
    assert pg.evaluate("window.__opened[0]") == PR_URL
    ctx.close()


# ---------------------------------------------------------------------------
# 8. A PREVIEW subtitle edit syncs to the VIDEO-scoped target (its own branch,
#    state file and PR), distinct from the transcript target — proving v3's
#    file-scoped PRs. The edit lands in the canonical block store and the
#    committed real file is final/uk.srt.
# ---------------------------------------------------------------------------


def _transcript_puts(calls):
    return [
        c
        for c in calls
        if c["method"] == "PUT" and f"/contents/talks/{TALK_ID}/transcript_uk.txt" in c["url"].split("?")[0]
    ]


def test_reverting_the_last_edit_tears_down_the_pr(server, browser):
    """ "No edits = no PR": reverting the last edit closes the sync PR, deletes
    its branch and hides the chip — instead of committing an empty file."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)

    _edit_first_review_cell(pg, " SYNCED123")
    _wait_chip_synced(pg)
    assert _transcript_puts(calls), "the edit must have committed the transcript"

    # Revert the only edit via the real handler (no forced flush): it must sync
    # on the fast 1.5s cadence (syncRevertSoon -> flushSoon) and, being empty,
    # tear the PR down.
    pg.evaluate("SPA.revertEdit(0)")

    def _closed_pull():
        return [
            c
            for c in calls
            if c["method"] == "PATCH" and "/pulls/" in c["url"] and (c["body"] or {}).get("state") == "closed"
        ]

    def _deleted_branch():
        return [c for c in calls if c["method"] == "DELETE" and f"/git/refs/heads/{SYNC_BRANCH}" in c["url"]]

    for _ in range(60):
        if _closed_pull() and _deleted_branch():
            break
        pg.wait_for_timeout(100)

    assert _closed_pull(), "revert-all must close the sync PR"
    assert _deleted_branch(), "revert-all must delete the sync branch"
    assert _closed_pull()[-1]["url"].split("?")[0].endswith(f"/pulls/{PR_NUMBER}")
    pg.wait_for_selector("#sync-chip", state="hidden", timeout=5000)
    ctx.close()


def test_torn_down_edits_stay_gone_when_github_still_serves_the_old_state_file(server, browser):
    calls = []
    sync_opts = {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " SYNCED123")
    _wait_chip_synced(pg)
    state_file_before_teardown = decode_put_doc(_review_sync_puts(calls)[-1])

    pg.evaluate("SPA.revertEdit(0)")
    for _ in range(60):
        if [c for c in calls if c["method"] == "DELETE" and f"/git/refs/heads/{SYNC_BRANCH}" in c["url"]]:
            break
        pg.wait_for_timeout(100)
    pg.wait_for_selector("#sync-chip", state="hidden", timeout=5000)

    sync_opts.update(get_mode="doc", doc_entries=state_file_before_teardown["entries"], doc_sha="shaP1")

    def _is_state_file_read(response):
        return response.request.method == "GET" and "/contents/.review-sync/" in response.url

    with pg.expect_response(_is_state_file_read, timeout=10000):
        pg.reload()
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk .cell-text').length > 0", timeout=10000)
    pg.wait_for_timeout(500)

    assert "SYNCED123" not in pg.locator(".cell.uk .cell-text").first.inner_text()
    assert pg.locator("#sync-chip").is_hidden(), "nothing is on GitHub, so nothing may read as synced"
    assert len(_review_sync_puts(calls)) == 1, "the torn-down state must not be pushed back"
    ctx.close()


def test_preview_edit_syncs_to_video_scoped_target(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    pg.goto(f"{server}{SPA_URL}#/preview/{TALK_ID}/{VIDEO_SLUG}")
    pg.wait_for_selector("#mock-player", state="visible", timeout=10000)
    pg.wait_for_function(
        "() => window.previewState && (window.previewState.subtitles || []).length > 0",
        timeout=10000,
    )

    # Enter edit mode, position inside block 1 (1-5s) and add an edit.
    pg.evaluate("SPA.setPreviewMode('edit')")
    pg.evaluate("window._vimeoPlayer._currentTime = 3; window.previewState.currentTime = 3;")
    pg.evaluate("SPA.addEdit()")
    cell = pg.locator(".edit-item .edited").first
    cell.click()
    caret_to_end(pg)
    cell.type(" PREVIEWSYNC")
    cell.press("Tab")  # blur -> flushSoon

    _wait_chip_synced(pg)

    video_target = f"{VIDEO_SLUG}-uk"
    video_branch = f"sync/{LOGIN}/{TALK_ID}--{video_target}"
    video_state = f".review-sync/{TALK_ID}/{video_target}.json"
    canon_key = f"srt_edits_{TALK_ID}_{VIDEO_SLUG}_uk"

    # The state PUT went to the VIDEO target's own path + branch — NOT the
    # transcript target used by the review tests above.
    put = next(c for c in _review_sync_puts(calls) if c["url"].split("?")[0].endswith("/contents/" + video_state))
    assert put["body"]["branch"] == video_branch
    doc = decode_put_doc(put)
    assert canon_key in doc["entries"], "edit stored in the canonical block map"
    assert any("PREVIEWSYNC" in str(v) for v in doc["entries"][canon_key].values())

    # A branch ref was created for the video target specifically.
    refs = next(c for c in calls if c["url"].endswith("/git/refs"))
    assert refs["body"]["ref"] == "refs/heads/" + video_branch

    # The real committed file is the video's final/uk.srt with the edit applied.
    real = next(
        c
        for c in calls
        if c["method"] == "PUT" and f"/contents/talks/{TALK_ID}/{VIDEO_SLUG}/final/uk.srt" in c["url"].split("?")[0]
    )
    assert real["body"]["branch"] == video_branch
    committed = base64.b64decode(real["body"]["content"]).decode("utf-8")
    assert "PREVIEWSYNC" in committed
    ctx.close()


# ---------------------------------------------------------------------------
# 8b. Edits that have landed on main are retired from the device.
# ---------------------------------------------------------------------------

VIDEO_TARGET = f"{VIDEO_SLUG}-uk"
VIDEO_BRANCH = f"sync/{LOGIN}/{TALK_ID}--{VIDEO_TARGET}"
VIDEO_STATE = f".review-sync/{TALK_ID}/{VIDEO_TARGET}.json"
VIDEO_BASE_KEY = f"sy_sync_base_{TALK_ID}__{VIDEO_TARGET}"
CANON_KEY = f"srt_edits_{TALK_ID}_{VIDEO_SLUG}_uk"
HELD_KEY = f"srt_placeholders_{TALK_ID}_{VIDEO_SLUG}_uk"
BLOCK0 = "Перший субтитр"
BLOCK1 = "Другий субтитр"


def _seed_once(pg, items):
    """Seed localStorage on the first load only, so a later write by the app is not undone."""
    pg.add_init_script(
        "if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1');"
        + "".join(f"localStorage.setItem({json.dumps(k)}, {json.dumps(json.dumps(v))});" for k, v in items.items())
        + "}"
    )


def _open_preview_in_edit_mode(pg, server):
    pg.goto(f"{server}{SPA_URL}#/preview/{TALK_ID}/{VIDEO_SLUG}")
    pg.wait_for_selector("#mock-player", state="visible", timeout=10000)
    pg.wait_for_function(
        "() => window.previewState && (window.previewState.subtitles || []).length > 0",
        timeout=10000,
    )
    pg.evaluate("SPA.setPreviewMode('edit')")


def _stored(pg, key):
    raw = pg.evaluate("k => localStorage.getItem(k)", key)
    return json.loads(raw) if raw else None


def _edit_preview_block_at(pg, seconds, appended):
    pg.evaluate(f"window._vimeoPlayer._currentTime = {seconds}; window.previewState.currentTime = {seconds};")
    pg.evaluate("SPA.addEdit()")
    cell = pg.locator(".edit-item .edited").last
    cell.click()
    caret_to_end(pg)
    cell.type(appended)
    cell.press("Tab")


MERGE_SHA = "mergecommit88"
PR_HEAD = "headcommit88"
VIDEO_SRT_PATH = f"talks/{TALK_ID}/{VIDEO_SLUG}/final/uk.srt"
TRANSCRIPT_PATH = f"talks/{TALK_ID}/transcript_uk.txt"


def _finalized_base(doc, branch):
    """The sync base of a device whose PR was finalized."""
    return {
        "doc": doc,
        "sha": None,
        "revision": 2,
        "prNumber": PR_NUMBER,
        "prUrl": PR_URL,
        "nodeId": PR_NODE_ID,
        "prDraft": False,
        "branch": branch,
    }


def _pr_merged_with(files):
    """The sync PR merged and GitHub deleted its branch; `files` is the merge commit."""
    merge = [{"sha": MERGE_SHA, "parent": "built", "message": f"Edit sync (#{PR_NUMBER})"}]
    return {
        "get_mode": "404",
        "branch_gone": True,
        "main_file_commits": merge,
        "file_commits": merge,  # of the next branch, made from main
        "prs_by_head": [
            {
                "number": PR_NUMBER,
                "state": "closed",
                "merged_at": "2026-11-01T10:00:00Z",
                "merge_commit_sha": MERGE_SHA,
                "head": {"sha": PR_HEAD},
                "html_url": PR_URL,
            }
        ],
        "files_at_commit": {MERGE_SHA: files},
    }


def _wait_for_video_state_push(pg, calls, count, timeout=10000):
    waited = 0
    while len(_video_state_docs(calls)) < count and waited < timeout:
        pg.wait_for_timeout(100)
        waited += 100
    assert len(_video_state_docs(calls)) >= count


def _video_state_docs(calls):
    return [
        decode_put_doc(c)
        for c in _review_sync_puts(calls)
        if c["url"].split("?")[0].endswith("/contents/" + VIDEO_STATE)
    ]


def _committed_srts(calls):
    return [
        base64.b64decode(c["body"]["content"]).decode("utf-8")
        for c in calls
        if c["method"] == "PUT" and f"/contents/talks/{TALK_ID}/{VIDEO_SLUG}/final/uk.srt" in c["url"].split("?")[0]
    ]


def test_preview_edit_equal_to_the_loaded_srt_is_retired_and_not_proposed_again(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _seed_once(pg, {CANON_KEY: {"0": BLOCK0}})
    _open_preview_in_edit_mode(pg, server)

    assert _stored(pg, CANON_KEY) is None, "main already reads this way: the edit has landed"
    assert pg.locator(".edit-item").count() == 0

    _edit_preview_block_at(pg, 7, " NEWEDIT")
    _wait_chip_synced(pg)

    assert _video_state_docs(calls)[-1]["entries"] == {CANON_KEY: {"1": BLOCK1 + " NEWEDIT"}}
    assert len([c for c in calls if c["method"] == "POST" and c["url"].split("?")[0].endswith("/pulls")]) == 1
    ctx.close()


def test_review_srt_edit_equal_to_the_loaded_srt_is_retired(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _seed_once(pg, {CANON_KEY: {"0": BLOCK0, "1": BLOCK1 + " ПРАВКА"}})
    _open_review(pg, server)
    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk.edited').length > 0", timeout=10000)

    assert _stored(pg, CANON_KEY) == {"1": BLOCK1 + " ПРАВКА"}
    assert pg.locator(".cell.uk.edited").count() == 1
    ctx.close()


def test_a_correction_taken_back_after_a_reload_stays_gone_beside_two_english_subtitles(server, browser):
    """The Ukrainian subtitle stands over two rows then, and only the first of them has a cell."""
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    two = "1\n00:00:01,000 --> 00:00:03,000\nThe first\n\n2\n00:00:03,000 --> 00:00:05,000\nsubtitle\n"
    pg.route(
        "**/raw.githubusercontent.com/**/en.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=two),
    )
    _seed_once(pg, {CANON_KEY: {"0": BLOCK0 + " ПРАВКА"}})
    _open_review(pg, server)
    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    expect(pg.locator(".cell.uk.edited")).to_have_count(1)
    assert pg.evaluate("reviewState.rowToBlock") == [0, 0, 1]
    expect(pg.locator("#btn-revert-all")).to_contain_text("(1)")

    pg.locator(".cell.uk.edited .cell-revert").click()

    assert _stored(pg, CANON_KEY) is None
    ctx.close()


def _main_now_reads_as_the_synced_edit(pg, sync_opts, calls, block_text):
    (edit_text,) = _stored(pg, CANON_KEY).values()
    sync_opts.update(get_mode="doc", doc_entries=_video_state_docs(calls)[-1]["entries"], doc_sha="shaP1")
    pg.route(
        "**/raw.githubusercontent.com/**/uk.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK_SRT.replace(block_text, edit_text)),
    )


def _wait_for_an_armed_push(pg):
    pg.wait_for_function("() => window.editSync && window.editSync.getInfo().dirty === true", timeout=5000)


def test_preview_rereading_an_srt_that_now_holds_a_synced_edit_arms_its_withdrawal_from_the_pr(server, browser):
    """No focus or visibility event follows, so nothing else would start the push
    that takes the retired edit off the draft PR."""
    calls = []
    sync_opts = {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_preview_in_edit_mode(pg, server)
    _edit_preview_block_at(pg, 7, " NEWEDIT")
    _wait_chip_synced(pg)
    _main_now_reads_as_the_synced_edit(pg, sync_opts, calls, BLOCK1)

    assert pg.evaluate("loadSubtitleLang('uk')") is True

    assert _stored(pg, CANON_KEY) is None
    _wait_for_an_armed_push(pg)
    ctx.close()


def test_review_srt_rereading_an_srt_that_now_holds_a_synced_edit_arms_its_withdrawal_from_the_pr(server, browser):
    calls = []
    sync_opts = {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    pg.wait_for_function("() => (window.reviewState.ukBlocks || []).length > 0", timeout=10000)
    _edit_first_review_cell(pg, " NEWEDIT")
    _wait_chip_synced(pg)
    _main_now_reads_as_the_synced_edit(pg, sync_opts, calls, BLOCK0)

    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")

    pg.wait_for_function("k => localStorage.getItem(k) === null", arg=CANON_KEY, timeout=10000)
    _wait_for_an_armed_push(pg)
    ctx.close()


def test_an_edit_row_just_opened_survives_the_preview_reloading_the_same_srt(server, browser):
    """SPA.addEdit opens a row holding the block's own text. The preview re-reads
    the SRT on a route() re-entry (a manifest refresh) — here by the same loader,
    because the mock player leaves no iframe for a re-entry to reuse."""
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=False)
    _open_preview_in_edit_mode(pg, server)
    pg.evaluate("window._vimeoPlayer._currentTime = 3; window.previewState.currentTime = 3;")
    pg.evaluate("SPA.addEdit()")
    assert _stored(pg, CANON_KEY) == {"0": BLOCK0}

    assert pg.evaluate("loadSubtitleLang('uk')") is True

    assert _stored(pg, CANON_KEY) == {"0": BLOCK0}
    assert pg.locator(".edit-item").count() == 1
    ctx.close()


def test_edits_of_a_merged_pr_are_cleared_and_never_overwrite_what_main_has_now(server, browser):
    """The device finalized its PR; the PR merged (GitHub deleted the branch) and
    another reviewer has since rewritten the same block on main — so the SRT the
    page loads no longer holds the edit, and only the merge commit says it landed."""
    calls = []
    landed_then_rewritten = "Перший, правка з цього пристрою"
    sync_opts = _pr_merged_with({VIDEO_SRT_PATH: SAMPLE_UK_SRT.replace(BLOCK0, landed_then_rewritten)})
    on_main = [{"sha": "rewritten", "parent": MERGE_SHA, "message": "Another PR"}, *sync_opts["main_file_commits"]]
    sync_opts.update(main_file_commits=on_main, file_commits=on_main)
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _seed_once(
        pg,
        {
            CANON_KEY: {"0": landed_then_rewritten},
            VIDEO_BASE_KEY: _finalized_base({CANON_KEY: {"0": landed_then_rewritten}}, VIDEO_BRANCH),
        },
    )
    _open_preview_in_edit_mode(pg, server)

    pg.wait_for_function("k => localStorage.getItem(k) === null", arg=CANON_KEY, timeout=10000)
    pg.wait_for_function("() => document.querySelectorAll('.edit-item').length === 0", timeout=5000)
    assert pg.locator("#sync-chip").is_hidden(), "a merged PR is not one 'in review'"
    assert calls == [], "opening the page writes nothing"

    _edit_preview_block_at(pg, 7, " NEWEDIT")
    _wait_chip_synced(pg)

    assert _video_state_docs(calls)[-1]["entries"] == {CANON_KEY: {"1": BLOCK1 + " NEWEDIT"}}
    committed = _committed_srts(calls)[-1]
    assert BLOCK0 in committed and landed_then_rewritten not in committed
    assert not [c for c in calls if "convertPullRequestToDraft" in json.dumps(c["body"] or {})]
    ctx.close()


def test_an_edit_holding_invisible_characters_is_cleared_once_its_cleaned_text_has_merged(server, browser):
    """The push strips \u00a0 and zero-width characters from the file it commits,
    so the merge commit holds the cleaned text while the device still stores
    the edit as it was typed."""
    calls = []
    as_stored = "Перший,\u00a0правка з цього\u200b пристрою"
    as_merged = "Перший, правка з цього пристрою"
    sync_opts = _pr_merged_with({VIDEO_SRT_PATH: SAMPLE_UK_SRT.replace(BLOCK0, as_merged)})
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _seed_once(
        pg,
        {
            CANON_KEY: {"0": as_stored},
            VIDEO_BASE_KEY: _finalized_base({CANON_KEY: {"0": as_stored}}, VIDEO_BRANCH),
        },
    )
    _open_preview_in_edit_mode(pg, server)

    pg.wait_for_function("k => localStorage.getItem(k) === null", arg=CANON_KEY, timeout=10000)
    assert calls == [], "opening the page writes nothing"
    ctx.close()


def _assert_the_edit_is_kept_and_shown_as_not_synced(pg, calls, edit_text):
    assert _stored(pg, CANON_KEY) == {"0": edit_text}
    assert pg.locator(".edit-item").count() == 1
    assert pg.locator("#sync-chip").is_visible(), "an edit on no branch is shown as not synced"
    assert calls == [], "opening the page writes nothing"


def test_edits_of_a_merged_pr_stay_when_the_merged_file_does_not_hold_them(server, browser):
    """The base says the edit was synced, and it was — as a state file. The SRT
    that merged reads as before, so the merge took nothing of this edit."""
    calls = []
    never_committed = "Перший, правка без файлу"
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, _pr_merged_with({VIDEO_SRT_PATH: SAMPLE_UK_SRT}))
    _seed_once(
        pg,
        {
            CANON_KEY: {"0": never_committed},
            VIDEO_BASE_KEY: _finalized_base({CANON_KEY: {"0": never_committed}}, VIDEO_BRANCH),
        },
    )
    _open_preview_in_edit_mode(pg, server)

    pg.wait_for_function(
        "k => JSON.parse(localStorage.getItem(k)).orphaned === true", arg=VIDEO_BASE_KEY, timeout=10000
    )
    _assert_the_edit_is_kept_and_shown_as_not_synced(pg, calls, never_committed)
    ctx.close()


def test_edits_of_a_merged_pr_stay_while_the_merged_file_cannot_be_read(server, browser):
    calls = []
    landed = "Перший, правка з цього пристрою"
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, _pr_merged_with({VIDEO_SRT_PATH: 502}))
    _seed_once(
        pg,
        {
            CANON_KEY: {"0": landed},
            VIDEO_BASE_KEY: _finalized_base({CANON_KEY: {"0": landed}}, VIDEO_BRANCH),
        },
    )
    _open_preview_in_edit_mode(pg, server)

    pg.wait_for_function("() => window.editSync && window.editSync.getInfo().status === 'pending'", timeout=10000)
    _assert_the_edit_is_kept_and_shown_as_not_synced(pg, calls, landed)
    assert _stored(pg, VIDEO_BASE_KEY)["prNumber"] == PR_NUMBER, "the next pull can still find the merge"
    ctx.close()


def test_transcript_edits_of_a_merged_pr_are_cleared_paragraph_by_paragraph(server, browser):
    calls = []
    landed, not_landed = "Перший абзац, правка.", "Другий абзац, правка без файлу."
    merged_transcript = SAMPLE_UK.replace(PARA0, landed)
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, _pr_merged_with({TRANSCRIPT_PATH: merged_transcript}))
    entry = review_entry({"0": landed, "1": not_landed})
    _seed_once(pg, {REVIEW_KEY: entry, SYNC_BASE_KEY: _finalized_base({REVIEW_KEY: entry}, SYNC_BRANCH)})
    _open_review(pg, server)

    pg.wait_for_function(
        "k => Object.keys(JSON.parse(localStorage.getItem(k)).edits).length === 1", arg=REVIEW_KEY, timeout=10000
    )
    assert _stored(pg, REVIEW_KEY)["edits"] == {"1": not_landed}
    assert calls == [], "opening the page writes nothing"
    ctx.close()


@pytest.mark.parametrize("base", ["knows the PR", "held back at an earlier visit"])
def test_a_correction_somebody_changed_before_the_merge_does_not_go_out_with_the_next(server, browser, base):
    corrected, changed = "Перший абзац, правка.", "Перший абзац, виправлена правка."
    on_main = SAMPLE_UK.replace(PARA0, changed)
    sync_opts = _pr_merged_with({TRANSCRIPT_PATH: on_main})
    sync_opts["pr_file_commits"] = [
        {"sha": "repair", "parent": "own", "message": "Fix the wording"},
        {"sha": "own", "parent": "built", "message": f"sync: {TALK_ID} edits"},
    ]
    entry = review_entry({"0": corrected})
    own = {TRANSCRIPT_PATH: SAMPLE_UK.replace(PARA0, corrected), STATE_PATH: json.dumps(sync_doc({REVIEW_KEY: entry}))}
    sync_opts["files_at_commit"]["own"] = own
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=on_main),
    )
    known = _finalized_base({REVIEW_KEY: entry}, SYNC_BRANCH)
    held = {"doc": {}, "sha": None, "revision": 0, "prNumber": None, "orphaned": True, "branch": SYNC_BRANCH}
    _seed_once(pg, {REVIEW_KEY: entry, SYNC_BASE_KEY: known if base == "knows the PR" else held})
    _open_review(pg, server)

    pg.wait_for_function("k => localStorage.getItem(k) === null", arg=REVIEW_KEY, timeout=10000)
    pg.wait_for_function("() => !document.querySelector('.cell.uk.edited')", timeout=5000)
    assert pg.locator(".cell.uk .cell-text").first.inner_text() == changed
    pg.wait_for_function("() => window.editSync.getInfo().status === 'idle'", timeout=5000)
    assert calls == [], "opening the page writes nothing"

    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [on_main.replace(changed, changed + " Ще")]
    ctx.close()


@pytest.mark.parametrize("is_review", [True, False], ids=["review", "preview"])
def test_the_file_goes_with_the_version_it_is_made_of(server, browser, is_review):
    # Nothing is put into it where the branch has that very version.
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    (_open_review if is_review else _open_preview_in_edit_mode)(pg, server)
    assert pg.evaluate("() => editSync.makeFile().sha") == READ_BLOB
    ctx.close()


@pytest.mark.parametrize(
    "read_again",
    [
        pytest.param("SPA.switchReviewMode('srt', video)", id="another mode"),
        pytest.param("SPA.switchSrtLang('left', 'en')", id="another language"),
    ],
)
def test_the_file_goes_with_the_version_it_is_made_of_under_a_newer_list(server, browser, read_again):
    # The operator poll replaces the list under an open review, which reads its next rows as of the new one.
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _give_the_talk_another_video(pg)
    _open_the_subtitles_in_the_review(pg, server)
    _give_the_talk_another_video(pg, VIDEO_SRT_PATH)
    pg.evaluate("() => loadManifest().then(useManifest)")
    assert pg.evaluate("() => editSync.makeFile().sha") == READ_BLOB, "the rows on the screen are the old ones"

    release = _hold(pg, "**/raw.githubusercontent.com/**/uk.srt")
    pg.evaluate(f"(video) => {{ {read_again}; }}", VIDEO_SLUG)
    if pg.locator(REVIEW_CELL).count():
        pg.evaluate("() => onSyncRemoteApplied()")
        assert pg.evaluate("() => editSync.makeFile().sha") == READ_BLOB, "and still are, whatever comes in meanwhile"
    release()
    pg.wait_for_selector("#review-status", state="hidden")
    assert pg.evaluate("() => editSync.makeFile().sha") == CHANGED_BLOB
    ctx.close()


def test_a_correction_typed_after_the_merge_goes_into_the_merged_file(server, browser):
    # The page is still open, with the file as it was before its first correction.
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Перша")
    _wait_chip_synced(pg)
    merged = SAMPLE_UK.replace(PARA0, PARA0 + " Перша")
    assert _committed(calls, TRANSCRIPT_PATH) == [merged]
    calls.clear()

    sync_opts.update(_pr_merged_with({TRANSCRIPT_PATH: merged}))
    pg.evaluate("() => editSync.pull(true)")
    pg.wait_for_function("k => localStorage.getItem(k) === null", arg=REVIEW_KEY, timeout=10000)

    _type(pg, ".cell.uk .cell-text", " Друга", nth=1)
    pg.keyboard.press("Tab")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [merged.replace("Другий абзац.", "Другий абзац. Друга")]
    ctx.close()


MERGED_COMMIT = "c" * 40


def _put_on_main(pg, commit, path, blob, text):
    tree = [entry | {"sha": blob} if entry["path"] == path else entry for entry in MOCK_TREE["tree"]]
    pg.route(
        "**/api.github.com/repos/**/git/trees/**",
        lambda r: r.fulfill(
            status=200, content_type="application/json", body=json.dumps({"sha": commit, "tree": tree})
        ),
    )
    pg.route(
        f"**/raw.githubusercontent.com/**/{commit}/{path}*",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=text),
    )


def _merge(pg, calls, sync_opts, path, change):
    """The PR this page has made merges as `change` makes its file, and `main` reads so from that commit on.
    Returns that text."""
    state = {TRANSCRIPT_PATH: STATE_PATH, VIDEO_SRT_PATH: VIDEO_STATE}[path]
    own = {p: _committed(calls, p)[-1] for p in (path, state)}
    merged = change(own[path])
    calls.clear()
    sync_opts.update(_pr_merged_with({path: merged}))
    sync_opts["pr_file_commits"] = [
        {"sha": "repair", "parent": "own", "message": "By hand"},
        {"sha": "own", "parent": "built", "message": f"sync: {TALK_ID} edits"},
    ]
    sync_opts["files_at_commit"]["own"] = own
    _put_on_main(pg, MERGED_COMMIT, path, CHANGED_BLOB, merged)
    return merged


def _correct_and_merge(browser, server):
    """A sentence added here has merged, with one more that somebody has put behind it."""
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Перша.")
    _wait_chip_synced(pg)
    pg.evaluate("() => document.activeElement.blur()")
    merged = _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace("Перша.", "Перша. Ремонт."))
    return ctx, pg, calls, merged


@pytest.mark.parametrize(
    "is_heard_of", [False, True], ids=["before-the-page-hears-of-it", "in-the-row-that-has-the-caret"]
)
def test_a_sentence_that_has_merged_and_is_changed_again_is_there_once(server, browser, is_heard_of):
    ctx, pg, calls, merged = _correct_and_merge(browser, server)
    _type(pg, REVIEW_CELL, "" if is_heard_of else " Друга.")
    pg.evaluate("() => editSync.pull(true)")
    if is_heard_of:
        assert _stored(pg, REVIEW_KEY) is None
        pg.keyboard.type(" Друга.")
    pg.evaluate("() => document.activeElement.blur()")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [merged.replace("Перша.", "Перша. Друга.")]
    ctx.close()


def test_a_row_drawn_anew_since_its_correction_has_merged_is_typed_over_as_it_is_by_then(server, browser):
    ctx, pg, _, _ = _correct_and_merge(browser, server)
    pg.evaluate("() => editSync.pull(true)")
    expect(pg.locator(REVIEW_CELL).first).to_have_text(PARA0 + " Перша. Ремонт.")
    _type(pg, REVIEW_CELL, " Нова.")
    assert pg.evaluate("() => editSync.typedOver()") == {}
    ctx.close()


def _look_again(pg):
    """What the page does once it is looked at, however little time has passed."""
    pg.evaluate("() => { editSync.pull(true); }")


def _wait_until_the_merge_is_heard_of(pg, path):
    key = {TRANSCRIPT_PATH: REVIEW_KEY, VIDEO_SRT_PATH: CANON_KEY}[path]
    pg.wait_for_function("(key) => !localStorage.getItem(key)", arg=key)
    _wait_until_the_page_rests(pg)


def _correct_the_first_and_merge(pg, server, calls, sync_opts, path):
    """The PR goes in with the second one mended by somebody else."""
    is_transcript = path == TRANSCRIPT_PATH
    (_open_review if is_transcript else _open_the_subtitles_in_the_review)(pg, server)
    second = pg.locator(REVIEW_CELL).nth(1).inner_text()
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    _merge(pg, calls, sync_opts, path, lambda sent: sent.replace(second, "Ремонт"))


def _hold_the_merged(pg, path):
    """The page looks again, and is still to be given the merged text it asks for; the answer lets it have that."""
    url = f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/{path}*"
    release = _hold(pg, url)
    with pg.expect_request(url):
        _look_again(pg)
    return release


def _wait_until_the_page_rests(pg):
    """The scroll of Follow is a smooth one."""
    pg.evaluate("""() => new Promise((rest) => {
      let last = null, same = 0;
      (function look() {
        same = scrollY === last ? same + 1 : 0;
        last = scrollY;
        if (same === 20) rest(); else requestAnimationFrame(look);
      })();
    })""")


def _let_the_video_say(pg, paragraphs):
    """Each for five seconds."""
    said = "\n".join(
        f"{i + 1}\n00:{i * 5 // 60:02}:{i * 5 % 60:02},000 --> 00:{i * 5 // 60:02}:{i * 5 % 60 + 4:02},000\n{text}\n"
        for i, text in enumerate(paragraphs)
    )
    pg.route(
        "**/raw.githubusercontent.com/**/final/uk.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=said),
    )


def _open_a_video_that_says(pg, paragraphs):
    _let_the_video_say(pg, paragraphs)
    pg.evaluate("(video) => SPA.openTranscriptVideo(video)", VIDEO_SLUG)
    expect(pg.locator(".cell.uk").nth(1)).to_have_attribute("data-ms-start", "5000")


@pytest.mark.parametrize("is_transcript", [True, False], ids=["transcript", "subtitles"])
def test_a_review_left_open_shows_what_has_merged(server, browser, is_transcript):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    (_open_review if is_transcript else _open_the_subtitles_in_the_review)(pg, server)
    cells = pg.locator(REVIEW_CELL)
    corrected, second = cells.nth(0).inner_text() + " Ще", cells.nth(1).inner_text()
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)

    path = TRANSCRIPT_PATH if is_transcript else VIDEO_SRT_PATH
    _merge(pg, calls, sync_opts, path, lambda sent: sent.replace(second, second + " Ремонт"))
    source, text = (
        ("transcript_en.txt", SAMPLE_EN.replace("First paragraph.", "Mended."))
        if is_transcript
        else ("source/en.srt", SAMPLE_EN_SRT.replace("First subtitle", "Mended."))
    )
    pg.route(
        f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/**/{source}*",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=text),
    )
    _look_again(pg)
    expect(cells).to_have_text([corrected, second + " Ремонт"])
    expect(pg.locator(".cell.en").first).to_contain_text("Mended.")
    assert pg.locator(".cell.uk.edited").count() == 0
    assert pg.evaluate("() => editSync.makeFile().sha") == CHANGED_BLOB
    ctx.close()


def test_the_bar_is_of_the_list_that_what_has_merged_came_with(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    pg.evaluate("() => { manifest.commitDate = '2026-01-01'; updateLastModifiedUI(); setRefreshFresh(true); }")
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace(PARA0, "Ремонт."))
    _look_again(pg)
    expect(pg.locator(REVIEW_CELL).first).to_have_text("Ремонт. Ще")
    # The stand-in knows no date of any commit.
    expect(pg.locator("#last-updated")).to_have_text("")
    assert pg.locator(".refresh-btn--fresh").count() == 0
    ctx.close()


@pytest.mark.parametrize("opens", ["the transcript", "the subtitles", "the preview"])
def test_what_has_merged_waits_until_the_en_check_is_left(server, browser, opens):
    """Its player would follow the rows, and move the page to those that nobody sees."""
    calls, sync_opts, lists = [], {"get_mode": "404"}, []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    path = TRANSCRIPT_PATH if opens == "the transcript" else VIDEO_SRT_PATH
    _correct_the_first_and_merge(pg, server, calls, sync_opts, path)
    # The EN check looks at its talk's folder by itself (js/source_check_follow.js). Showing the merge asks
    # for the list of the whole repository.
    pg.on("request", lambda r: lists.append(r.url) if "/git/trees/main?" in r.url else None)
    pg.evaluate("SPA.switchReviewMode('findings')")
    _look_again(pg)
    _wait_until_the_merge_is_heard_of(pg, path)
    assert lists == []
    if opens == "the preview":
        release = _hold(pg, f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/{path}*")
        pg.evaluate("(hash) => { location.hash = hash; }", f"#/preview/{TALK_ID}/{VIDEO_SLUG}")
        pg.wait_for_function("() => (previewState && previewState.subtitles || []).length")
        _put_the_frame_back(pg)
        release()
        pg.wait_for_function("() => previewState.subtitles.map((b) => b.text).includes('Ремонт')")
    else:
        mode = "transcript" if path == TRANSCRIPT_PATH else "srt"
        pg.evaluate("([mode, video]) => SPA.switchReviewMode(mode, video)", [mode, VIDEO_SLUG])
        expect(pg.locator(REVIEW_CELL).nth(1)).to_have_text("Ремонт")
    ctx.close()


def test_a_preview_left_open_shows_what_has_merged(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_preview_in_edit_mode(pg, server)
    _put_the_frame_back(pg)
    _edit_preview_block_at(pg, 2, " Ще")
    _wait_chip_synced(pg)

    _merge(pg, calls, sync_opts, VIDEO_SRT_PATH, lambda sent: sent.replace(BLOCK1, "Ремонт"))
    said, asked = [], []
    pg.on("console", lambda m: said.append(m.text) if "merged" in m.text else None)
    pg.on("request", lambda r: asked.append(r.url) if "transcript_en.txt" in r.url else None)
    _look_again(pg)
    pg.wait_for_function("() => previewState.subtitles.map((b) => b.text).includes('Ремонт')")
    expect(pg.locator("#subtitle-overlay")).to_have_text(BLOCK0 + " Ще")
    assert pg.locator(".edit-item").count() == 0
    assert (said, asked) == ([], []), "nothing is done for a review that is not open"
    ctx.close()


def test_the_page_stays_where_it_is_as_the_cloud_of_the_sync_comes_and_goes(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)
    first = pg.locator(".cell.uk").first
    place = first.bounding_box()["y"]
    for kind in ("sync", "marker"):
        pg.evaluate("(kind) => paintSyncChip(kind, 'synced')", kind)
        expect(pg.locator(f"#{kind}-chip")).to_be_visible()
        assert first.bounding_box()["y"] == place, kind
    ctx.close()


@pytest.mark.parametrize("what", ["transcript that is read", "transcript that is listened to", "subtitles"])
def test_what_has_merged_comes_in_without_moving_the_row_that_is(server, browser, what):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    is_listened_to, is_transcript = "listened" in what, what != "subtitles"
    # Those in the middle of the screen say all the same.
    paragraphs = ["Так." if 38 <= i <= 42 else f"Абзац {i}." for i in range(80)]
    if is_transcript:
        text = "\n\n".join(["Мова промови: англійська", *paragraphs]) + "\n"
        pg.route(
            "**/raw.githubusercontent.com/**/transcript_uk.txt",
            lambda r: r.fulfill(status=200, content_type="text/plain", body=text),
        )
        _open_review(pg, server)
    else:
        _let_the_video_say(pg, paragraphs)
        _open_the_subtitles_in_the_review(pg, server)
    row = pg.locator(".cell.uk", has_text="Абзац 43.")
    if is_listened_to:
        _open_a_video_that_says(pg, paragraphs)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    if is_listened_to:
        pg.evaluate("() => { _vimeoPlayer.play(); _vimeoPlayer._setTime(201); }")
        expect(row).to_be_in_viewport()
    else:
        pg.locator(".cell.uk").nth(40).evaluate("(cell) => cell.scrollIntoView({ block: 'center' })")
    _wait_until_the_page_rests(pg)
    place = row.bounding_box()["y"]

    longer = "Довгий ремонт. " * 40

    def change(sent):
        one_more = "\n\nЩе один." if is_transcript else ""
        return sent.replace("Абзац 3.", longer + one_more).replace("Абзац 37.", longer)

    path = TRANSCRIPT_PATH if is_transcript else VIDEO_SRT_PATH
    _merge(pg, calls, sync_opts, path, change)
    # GitHub is never as quick as this stand-in: the cloud of the sync goes before the merged text comes.
    release = _hold_the_merged(pg, path)
    expect(pg.locator("#sync-chip")).to_be_hidden()
    release()
    expect(pg.locator(REVIEW_CELL).nth(3)).to_contain_text("ремонт")
    _wait_until_the_page_rests(pg)
    assert row.bounding_box()["y"] == pytest.approx(place, abs=1)
    assert not pg.evaluate("() => SyncPlayer._isFollowPaused()")
    ctx.close()


@pytest.mark.parametrize("is_being_read", [False, True], ids=["before it is read", "while it is read"])
def test_what_has_merged_waits_for_the_cell_that_is_typed_in(server, browser, is_being_read):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace(PARA0, "Ремонт."))
    lists = []
    pg.on("request", lambda r: lists.append(r.url) if "/git/trees/" in r.url else None)
    cells = pg.locator(REVIEW_CELL)
    if is_being_read:
        release = _hold_the_merged(pg, TRANSCRIPT_PATH)
        _type(pg, REVIEW_CELL, " Дру", nth=1)
        release()
    else:
        _type(pg, REVIEW_CELL, " Дру", nth=1)
        _look_again(pg)
    _wait_until_the_page_rests(pg)
    pg.keyboard.type("га")
    expect(cells).to_have_text([PARA0 + " Ще", "Другий абзац. Друга"])
    cells.first.click()
    _wait_until_the_page_rests(pg)
    assert len(lists) == is_being_read, "GitHub is not asked over and over while somebody goes from cell to cell"
    pg.evaluate("() => document.activeElement.blur()")
    expect(cells).to_have_text(["Ремонт. Ще", "Другий абзац. Друга"])
    ctx.close()


def test_the_text_of_before_the_merge_stays_where_a_correction_would_come_to_stand_elsewhere(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    merged = _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace(PARA0, "Вступ.\n\n" + PARA0))
    _type(pg, REVIEW_CELL, " Друга", nth=1)
    pg.evaluate("() => editSync.pull(true)")
    with pg.expect_response(f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/{TRANSCRIPT_PATH}*"):
        pg.evaluate("() => document.activeElement.blur()")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [merged.replace("Другий абзац.", "Другий абзац. Друга")]
    expect(pg.locator(REVIEW_CELL)).to_have_text([PARA0, "Другий абзац. Друга"])
    ctx.close()


def test_paragraphs_that_have_merged_are_timed_by_the_video_that_is_open(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _open_a_video_that_says(pg, [PARA0, "Другий абзац."])
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace(PARA0, "Вступ.\n\n" + PARA0))
    _look_again(pg)
    expect(pg.locator(REVIEW_CELL)).to_have_text(["Вступ.", PARA0 + " Ще", "Другий абзац."])
    assert pg.locator(".cell.uk").nth(2).get_attribute("data-ms-start") == "5000"
    ctx.close()


@pytest.mark.parametrize("goes_to", ["a video", "another source language", "the preview"])
def test_what_has_merged_is_shown_whatever_is_opened_while_it_is_read(server, browser, goes_to):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    path = TRANSCRIPT_PATH if goes_to == "a video" else VIDEO_SRT_PATH
    _correct_the_first_and_merge(pg, server, calls, sync_opts, path)
    release = _hold_the_merged(pg, path)
    if goes_to == "a video":
        _open_a_video_that_says(pg, [PARA0, "Другий абзац."])
        release()
        expect(pg.locator(REVIEW_CELL).nth(1)).to_have_text("Ремонт")
    elif goes_to == "another source language":
        left = pg.locator(".cell.en", has_text="First subtitle")
        expect(left).to_have_count(1)
        # There is no file of it, so the column comes empty.
        pg.evaluate("() => SPA.switchSrtLang('left', 'hi')")
        expect(left).to_have_count(0)
        release()
        expect(pg.locator(REVIEW_CELL).nth(1)).to_have_text("Ремонт")
        assert left.count() == 0
    else:
        pg.evaluate("(hash) => { location.hash = hash; }", f"#/preview/{TALK_ID}/{VIDEO_SLUG}")
        pg.wait_for_function("() => (previewState && previewState.subtitles || []).length")
        _put_the_frame_back(pg)
        release()
        pg.wait_for_function("() => previewState.subtitles.map((b) => b.text).includes('Ремонт')")
    ctx.close()


@pytest.mark.parametrize(
    ("file", "status"),
    [("transcript_uk.txt", 503), ("transcript_uk.txt", 404), ("transcript_en.txt", 404)],
    ids=["refused", "not there yet", "its source not there yet"],
)
def test_corrections_that_have_merged_leave_the_screen_though_the_merged_text_cannot_be_read(
    server, browser, file, status
):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent)
    pg.route(f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/**/{file}*", lambda r: r.fulfill(status=status))
    _look_again(pg)
    expect(pg.locator(REVIEW_CELL)).to_have_text([PARA0, "Другий абзац."])
    expect(pg.locator(".cell.en").first).to_contain_text("First paragraph.")
    assert pg.evaluate("() => editSync.makeFile().sha") == READ_BLOB
    ctx.close()


@pytest.mark.parametrize(
    ("path", "read_again"),
    [
        pytest.param(VIDEO_SRT_PATH, "SPA.switchSrtLang('left', 'hi')", id="in another language"),
        pytest.param(VIDEO_SRT_PATH, "SPA.switchReviewMode('srt', video)", id="as subtitles"),
        pytest.param(TRANSCRIPT_PATH, "SPA.switchReviewMode('transcript')", id="as a transcript"),
        pytest.param(TRANSCRIPT_PATH, "route()", id="as the review is opened"),
    ],
)
def test_what_has_merged_comes_after_the_rows_that_are_still_read(server, browser, path, read_again):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _correct_the_first_and_merge(pg, server, calls, sync_opts, path)
    release = _hold(pg, f"**/raw.githubusercontent.com/**/main/{path}")
    pg.evaluate(f"(video) => {{ {read_again}; }}", VIDEO_SLUG)
    _look_again(pg)
    _wait_until_the_page_rests(pg)
    release()
    pg.wait_for_selector("#review-status", state="hidden")
    expect(pg.locator(REVIEW_CELL).nth(1)).to_have_text("Ремонт")
    ctx.close()


def test_a_merge_that_a_view_left_since_has_learned_of_is_shown_as_it_is_opened_again(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent)
    refused = []

    def refuse_the_first(route):
        if route.request.method != "PUT" or refused:
            route.fallback()
            return
        refused.append(route)
        gone = {"message": f"Branch {SYNC_BRANCH} not found"}
        route.fulfill(status=404, content_type="application/json", body=json.dumps(gone))

    pg.route(f"**/contents/{STATE_PATH}", refuse_the_first)
    _type(pg, REVIEW_CELL, " Далі", nth=1)
    pg.evaluate("(slug) => SPA.switchReviewMode('srt', slug)", VIDEO_SLUG)
    expect(pg.locator(REVIEW_CELL).first).to_have_text(BLOCK0)
    pg.wait_for_function("(key) => !JSON.parse(localStorage.getItem(key)).edits[0]", arg=REVIEW_KEY)

    pg.evaluate("() => SPA.switchReviewMode('transcript')")
    expect(pg.locator(REVIEW_CELL)).to_have_text([PARA0 + " Ще", "Другий абзац. Далі"])
    assert refused
    ctx.close()


@pytest.mark.parametrize("goes_to", ["the subtitles", "the list"])
def test_what_has_merged_is_shown_in_a_view_left_while_it_was_read_as_it_is_opened_again(server, browser, goes_to):
    calls, sync_opts, warnings = [], {"get_mode": "404"}, []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _correct_the_first_and_merge(pg, server, calls, sync_opts, TRANSCRIPT_PATH)
    pg.on("console", lambda m: warnings.append(m.text) if m.text.startswith("[SPA]") else None)
    release = _hold_the_merged(pg, TRANSCRIPT_PATH)
    if goes_to == "the subtitles":
        pg.evaluate("(slug) => SPA.switchReviewMode('srt', slug)", VIDEO_SLUG)
        expect(pg.locator(REVIEW_CELL).first).to_have_text(BLOCK0)
    else:
        pg.evaluate("() => { location.hash = '#/'; }")
        pg.wait_for_selector("#view-index.active")
    known = pg.evaluate("() => manifest.commitSha")
    with pg.expect_response(f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/{TRANSCRIPT_PATH}*"):
        release()
    _wait_until_the_page_rests(pg)
    assert pg.evaluate("() => manifest.commitSha") == known, "a newer list is the reader's to ask for"

    lists = []
    pg.on("request", lambda r: lists.append(r.url) if "/git/trees/" in r.url else None)
    if goes_to == "the subtitles":
        pg.evaluate("() => SPA.switchReviewMode('transcript')")
    else:
        pg.go_back()
    expect(pg.locator(REVIEW_CELL)).to_have_text([PARA0 + " Ще", "Ремонт"])
    _wait_until_the_page_rests(pg)
    assert len(lists) <= 2, "GitHub is not asked over and over"
    assert not warnings
    ctx.close()


def test_a_merge_heard_of_in_a_view_left_since_asks_for_nothing_in_the_next(server, browser):
    calls, sync_opts, lists = [], {"get_mode": "404"}, []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _correct_the_first_and_merge(pg, server, calls, sync_opts, TRANSCRIPT_PATH)
    pg.on("request", lambda r: lists.append(r.url) if "/git/trees/" in r.url else None)
    # Its rows are still read as the page hears of the merge, and they come once the next view has its own.
    release = _hold(pg, f"**/raw.githubusercontent.com/**/main/{TRANSCRIPT_PATH}")
    pg.evaluate("() => { SPA.switchReviewMode('transcript'); }")
    _look_again(pg)
    pg.wait_for_function("(key) => !localStorage.getItem(key)", arg=REVIEW_KEY)
    pg.evaluate("(slug) => SPA.switchReviewMode('srt', slug)", VIDEO_SLUG)
    expect(pg.locator(REVIEW_CELL).first).to_have_text(BLOCK0)
    release()
    _wait_until_the_page_rests(pg)
    assert lists == []
    pg.evaluate("() => SPA.switchReviewMode('transcript')")
    expect(pg.locator(REVIEW_CELL)).to_have_text([PARA0 + " Ще", "Ремонт"])
    ctx.close()


def test_what_has_merged_comes_in_place_of_rows_that_could_not_be_read(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _correct_the_first_and_merge(pg, server, calls, sync_opts, VIDEO_SRT_PATH)
    pg.route(f"**/raw.githubusercontent.com/**/main/{VIDEO_SRT_PATH}", lambda r: r.fulfill(status=503))
    pg.evaluate("(video) => SPA.switchReviewMode('srt', video)", VIDEO_SLUG)
    expect(pg.locator("#review-status.status-error")).to_be_visible()
    _look_again(pg)
    expect(pg.locator(REVIEW_CELL).nth(1)).to_have_text("Ремонт")
    expect(pg.locator("#review-status")).to_be_hidden()
    ctx.close()


def test_a_merge_heard_of_while_the_next_view_of_the_talk_waits_for_its_list_breaks_nothing(server, browser):
    """The review was opened with no list to be had. The preview asks for one, and until it comes the page has
    no view for the merged text to be put in."""
    calls, sync_opts, said = [], {"get_mode": "404"}, []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    lists = "**/api.github.com/repos/**/git/trees/**"
    pg.route(lists, lambda r: r.fulfill(status=503))
    _correct_the_first_and_merge(pg, server, calls, sync_opts, TRANSCRIPT_PATH)
    pg.on("console", lambda m: said.append(m.text) if "merged" in m.text else None)
    pg.route(
        f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/{VIDEO_SRT_PATH}*",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_UK_SRT),
    )
    release = _hold(pg, lists)
    pg.evaluate("(hash) => { location.hash = hash; }", f"#/preview/{TALK_ID}/{VIDEO_SLUG}")
    _look_again(pg)
    _wait_until_the_merge_is_heard_of(pg, TRANSCRIPT_PATH)
    release()
    pg.wait_for_function("() => (previewState && previewState.subtitles || []).length")
    _wait_until_the_page_rests(pg)
    assert said == []
    pg.go_back()
    expect(pg.locator(REVIEW_CELL)).to_have_text([PARA0 + " Ще", "Ремонт"])
    ctx.close()


def test_a_merge_heard_of_before_the_subtitles_have_come_is_shown_in_the_preview(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _correct_the_first_and_merge(pg, server, calls, sync_opts, VIDEO_SRT_PATH)
    pg.evaluate("() => { location.hash = '#/'; }")
    pg.wait_for_selector("#view-index.active")
    release = _hold(pg, f"**/raw.githubusercontent.com/**/main/{VIDEO_SRT_PATH}")
    pg.evaluate("(hash) => { location.hash = hash; }", f"#/preview/{TALK_ID}/{VIDEO_SLUG}")
    _wait_until_the_merge_is_heard_of(pg, VIDEO_SRT_PATH)
    _put_the_frame_back(pg)
    release()
    pg.wait_for_function("() => previewState.subtitles.map((b) => b.text).includes('Ремонт')")
    ctx.close()


def test_a_merge_heard_of_where_the_rows_could_not_be_read_is_shown_as_the_talk_is_opened_again(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    # Of rows that were read in another view the page would know which file they are of.
    pg.evaluate("() => { location.hash = '#/'; }")
    pg.reload()
    pg.wait_for_function("() => manifest && !isOnKeptList()")
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace(PARA0, "Ремонт."))
    of_before = f"**/raw.githubusercontent.com/**/main/{TRANSCRIPT_PATH}"
    pg.route(of_before, lambda r: r.fulfill(status=503))
    pg.go_back()
    expect(pg.locator("#review-status.status-error")).to_be_visible()
    _wait_until_the_merge_is_heard_of(pg, TRANSCRIPT_PATH)
    pg.unroute(of_before)
    pg.go_forward()
    pg.wait_for_selector("#view-index.active")
    pg.go_back()
    expect(pg.locator(REVIEW_CELL).first).to_have_text("Ремонт. Ще")
    ctx.close()


def test_a_caret_that_was_in_a_view_left_since_holds_back_nothing_that_has_merged(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    _merge(pg, calls, sync_opts, TRANSCRIPT_PATH, lambda sent: sent.replace(PARA0, "Ремонт."))
    _type(pg, REVIEW_CELL, " Друга", nth=1)
    _look_again(pg)
    pg.wait_for_function("(key) => !JSON.parse(localStorage.getItem(key)).edits[0]", arg=REVIEW_KEY)
    # As it hides the cell, Firefox does not always tell that the caret has gone.
    pg.evaluate("() => { window.addEventListener('blur', (e) => e.stopImmediatePropagation(), true); }")
    pg.evaluate("() => { location.hash = '#/'; }")
    pg.wait_for_selector("#view-index.active")
    pg.go_back()
    expect(pg.locator(REVIEW_CELL)).to_have_text(["Ремонт. Ще", "Другий абзац. Друга"])
    ctx.close()


def test_what_has_merged_does_not_come_over_what_the_viewer_has_refreshed_meanwhile(server, browser):
    calls, sync_opts = [], {"get_mode": "404"}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _open_preview_in_edit_mode(pg, server)
    _put_the_frame_back(pg)
    _edit_preview_block_at(pg, 2, " Ще")
    _wait_chip_synced(pg)
    merged = _merge(pg, calls, sync_opts, VIDEO_SRT_PATH, lambda sent: sent.replace(BLOCK1, "Ремонт"))
    release = _hold_the_merged(pg, VIDEO_SRT_PATH)
    newer = "d" * 40
    _put_on_main(pg, newer, VIDEO_SRT_PATH, "blob3", merged.replace("Ремонт", "Новіше"))
    is_newer = "() => previewState.subtitles.map((b) => b.text).includes('Новіше')"
    pg.evaluate("() => SPA.refreshManifest()")
    pg.wait_for_function(is_newer)
    with pg.expect_response(f"**/raw.githubusercontent.com/**/{MERGED_COMMIT}/{VIDEO_SRT_PATH}*"):
        release()
    _wait_until_the_page_rests(pg)
    assert pg.evaluate(is_newer)
    assert pg.evaluate("() => manifest.commitSha") == newer
    ctx.close()


# ---------------------------------------------------------------------------
# 8c. A placeholder — an edit row opened and not typed into yet — is not a
#     landed edit, on this device or on any other.
# ---------------------------------------------------------------------------


def _no_push_coming(pg):
    """Every push waits on `dirty`, and only a pull's reconcile sets it with no
    edit behind it: once a pull has run to the end with `dirty` still false, no
    push is coming. Waiting instead would have to outlast the 15 s debounce."""
    info = pg.evaluate("async () => { await window.editSync.pull(true); return window.editSync.getInfo(); }")
    assert info["dirty"] is False and info["status"] != "pending", info


def _capture_in_fullscreen_at(pg, seconds):
    pg.evaluate(f"window._vimeoPlayer._currentTime = {seconds}; window.previewState.currentTime = {seconds};")
    pg.evaluate(
        "(() => { const view = document.getElementById('view-preview');"
        " view.classList.add('fs-mode'); SPA.addMarkOrEdit(); view.classList.remove('fs-mode'); })()"
    )
    pg.evaluate("editSync && editSync.flushSoon()")  # no field loses focus here to cut the 15 s debounce short


def _reload_preview_in_edit_mode(pg):
    pg.reload()
    pg.wait_for_function(
        "() => window.previewState && (window.previewState.subtitles || []).length > 0",
        timeout=10000,
    )
    pg.evaluate("SPA.setPreviewMode('edit')")


def test_a_row_captured_in_fullscreen_survives_a_reload_until_it_is_typed_into(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_preview_in_edit_mode(pg, server)
    _capture_in_fullscreen_at(pg, 3)
    _wait_chip_synced(pg)
    captured = {CANON_KEY: {"0": BLOCK0}, HELD_KEY: {"0": BLOCK0}}
    assert _video_state_docs(calls)[-1]["entries"] == captured, "the marker travels with the edit"
    pushes = len(_video_state_docs(calls))

    _reload_preview_in_edit_mode(pg)

    assert _stored(pg, CANON_KEY) == {"0": BLOCK0}
    assert pg.locator(".edit-item").count() == 1
    _no_push_coming(pg)
    assert len(_video_state_docs(calls)) == pushes, "nothing was retired, so nothing is pushed"

    _edit_preview_block_at(pg, 3, " ДОПИСАНО")
    pg.wait_for_function("k => localStorage.getItem(k) === null", arg=HELD_KEY, timeout=5000)
    _wait_for_video_state_push(pg, calls, pushes + 1)
    assert _video_state_docs(calls)[-1]["entries"] == {CANON_KEY: {"0": BLOCK0 + " ДОПИСАНО"}}
    ctx.close()


def test_a_placeholder_row_is_not_retired_by_the_review_srt_view(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=False)
    _seed_once(pg, {CANON_KEY: {"0": BLOCK0, "1": BLOCK1}, HELD_KEY: {"0": BLOCK0}})
    _open_review(pg, server)
    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk.edited').length === 1", timeout=10000)

    assert _stored(pg, CANON_KEY) == {"0": BLOCK0}, "block 1 has landed, block 0 is waiting to be typed into"
    assert _stored(pg, HELD_KEY) == {"0": BLOCK0}
    ctx.close()


def test_a_row_captured_on_another_device_is_not_swept_from_this_one(server, browser):
    calls = []
    captured_elsewhere = {CANON_KEY: {"0": BLOCK0}, HELD_KEY: {"0": BLOCK0}}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "doc", "doc_entries": captured_elsewhere})
    _open_preview_in_edit_mode(pg, server)
    pg.wait_for_function("() => document.querySelectorAll('.edit-item').length === 1", timeout=10000)

    assert pg.evaluate("loadSubtitleLang('uk')") is True

    assert _stored(pg, CANON_KEY) == {"0": BLOCK0}
    assert _stored(pg, HELD_KEY) == {"0": BLOCK0}
    assert pg.locator(".edit-item").count() == 1
    _no_push_coming(pg)
    assert not _review_sync_puts(calls), "the capture must not be taken off the other device's PR"
    ctx.close()


# ---------------------------------------------------------------------------
# 8d. Where the retiring is wired, and where it must hold back.
# ---------------------------------------------------------------------------

HI_CANON_KEY = f"srt_edits_{TALK_ID}_{VIDEO_SLUG}_hi"
SAMPLE_HI_SRT = SAMPLE_UK_SRT.replace("Перший субтитр", "पहला उपशीर्षक").replace("Другий субтитр", "दूसरा उपशीर्षक")
LEGACY_REVIEW_SRT_KEY = f"review_srt_{TALK_ID}_{VIDEO_SLUG}_en_uk"
LEGACY_PREVIEW_KEY = f"preview_{TALK_ID}_{VIDEO_SLUG}"


def _refuse_canonical_store_writes(pg):
    """What a full localStorage does to the edit-store migration: it fails, and the session stays on the legacy store."""
    pg.add_init_script(
        "(() => { const real = Storage.prototype.setItem;"
        " Storage.prototype.setItem = function (k, v) {"
        "   if (String(k).indexOf('srt_edits_') === 0) throw new Error('QuotaExceededError');"
        "   return real.call(this, k, v); }; })();"
    )


def test_switching_the_review_srt_language_retires_the_landed_edits_of_that_language(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=False)
    pg.route(
        "**/raw.githubusercontent.com/**/final/hi.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_HI_SRT),
    )
    _seed_once(pg, {HI_CANON_KEY: {"0": "पहला उपशीर्षक", "1": "दूसरा, संपादित"}})
    _open_review(pg, server)
    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    pg.wait_for_function("() => (window.reviewState.ukBlocks || []).length > 0", timeout=10000)
    assert _stored(pg, HI_CANON_KEY) == {"0": "पहला उपशीर्षक", "1": "दूसरा, संपादित"}, "uk is open, hi is untouched"

    pg.evaluate("SPA.switchSrtLang('right', 'hi')")

    pg.wait_for_function("() => document.querySelectorAll('.cell.uk.edited').length === 1", timeout=10000)
    assert _stored(pg, HI_CANON_KEY) == {"1": "दूसरा, संपादित"}
    ctx.close()


def test_review_srt_on_the_legacy_store_retires_nothing(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=False)
    _seed_once(
        pg,
        {
            CANON_KEY: {"1": BLOCK1},
            LEGACY_REVIEW_SRT_KEY: {"marks": {}, "edits": {"0": "Перший, рядкова правка"}},
        },
    )
    _refuse_canonical_store_writes(pg)
    _open_review(pg, server)
    pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    pg.wait_for_function("() => document.querySelectorAll('.cell.uk.edited').length === 1", timeout=10000)

    assert pg.evaluate("window.reviewState._legacyEdits") is True
    assert _stored(pg, CANON_KEY) == {"1": BLOCK1}
    assert _stored(pg, LEGACY_REVIEW_SRT_KEY)["edits"] == {"0": "Перший, рядкова правка"}
    ctx.close()


def test_preview_on_the_legacy_store_retires_nothing(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=False)
    _seed_once(pg, {LEGACY_PREVIEW_KEY: {"mode": "edit", "markers": [], "edits": {"uk": {"0": BLOCK0}}}})
    _refuse_canonical_store_writes(pg)
    _open_preview_in_edit_mode(pg, server)

    assert pg.evaluate("window.previewState._legacyEdits") is True
    assert _stored(pg, LEGACY_PREVIEW_KEY)["edits"] == {"uk": {"0": BLOCK0}}
    assert pg.locator(".edit-item").count() == 1
    ctx.close()


# ---------------------------------------------------------------------------
# 9. Signed-in preview markers auto-sync to a GitHub issue (create + teardown).
# ---------------------------------------------------------------------------


def test_signed_in_marker_creates_issue_then_closes_when_emptied(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=True)
    _open_preview_marker(pg, server)
    pg.evaluate("SPA.setPreviewMode('marker')")  # default is edit since #748
    pg.wait_for_function("() => window.markerSync", timeout=10000)

    # Add a marker -> creates the markers issue on the fast cadence.
    pg.evaluate("window.previewState.currentTime = 3; window.previewState.lastText = 'Sub one';")
    pg.evaluate("SPA.addMarker()")

    def _created():
        return [c for c in calls if c["method"] == "POST" and c["url"].split("?")[0].endswith("/issues")]

    for _ in range(60):
        if _created():
            break
        pg.wait_for_timeout(100)
    created = _created()
    assert created, "adding a marker must create the markers issue"
    body = created[-1]["body"]
    assert body["title"] == f"Markers: {TALK_ID} / {VIDEO_SLUG}"
    assert body["labels"] == ["markers"]
    assert "<!-- sy-markers:" in body["body"], "issue body must carry the structured block"
    pg.wait_for_selector("#marker-chip", state="visible", timeout=5000)
    number = pg.evaluate("window.markerSync.getInfo().issueNumber")

    # Remove the only marker -> teardown closes the same issue.
    pg.evaluate("SPA.removeMarker(0)")

    def _closed():
        return [
            c
            for c in calls
            if c["method"] == "PATCH"
            and c["url"].split("?")[0].endswith(f"/issues/{number}")
            and (c["body"] or {}).get("state") == "closed"
        ]

    for _ in range(60):
        if _closed():
            break
        pg.wait_for_timeout(100)
    assert _closed(), "emptying the markers must close the issue"
    pg.wait_for_selector("#marker-chip", state="hidden", timeout=5000)
    ctx.close()


def test_deleted_markers_stay_deleted_when_github_answers_with_an_old_body(server, browser):
    calls = []
    stale_issue_bodies = []
    ctx, pg = _page(
        browser,
        calls,
        REVIEW_STATUS_UNASSIGNED,
        {"get_mode": "404", "stale_issue_bodies": stale_issue_bodies},
        signed_in=True,
    )
    _open_preview_marker(pg, server)
    pg.evaluate("SPA.setPreviewMode('marker')")
    pg.wait_for_function("() => window.markerSync", timeout=10000)

    def _sync():
        pg.evaluate("window.markerSync.flush({ force: true })")

    def _issue_writes():
        return [c for c in calls if "/issues" in c["url"] and c["method"] in ("POST", "PATCH")]

    def _written_marker_texts():
        return pg.evaluate("(body) => parseMarkersBlock(body).map((m) => m.text)", _issue_writes()[-1]["body"]["body"])

    for seconds, text in ((3, "Sub one"), (6, "Sub two"), (9, "Sub three")):
        # One evaluate: the preview's own tick rewrites lastText between two.
        pg.evaluate(
            """([time, text]) => {
                window.previewState.currentTime = time;
                window.previewState.lastText = text;
                SPA.addMarker();
            }""",
            [seconds, text],
        )
    _sync()
    assert _written_marker_texts() == ["Sub one", "Sub two", "Sub three"]
    body_with_all_three = _issue_writes()[-1]["body"]["body"]

    pg.evaluate("SPA.removeMarker(0)")
    _sync()
    assert _written_marker_texts() == ["Sub two", "Sub three"]

    stale_issue_bodies.append(body_with_all_three)
    pg.evaluate("SPA.removeMarker(0)")
    _sync()

    assert not stale_issue_bodies, "the flush must have consumed the lagging read"
    assert pg.evaluate("window.previewState.markers.map((m) => m.text)") == ["Sub three"]
    assert pg.locator(".marker-item").count() == 1
    assert _written_marker_texts() == ["Sub three"]
    ctx.close()


def test_marker_deleted_in_one_tab_leaves_the_other_tab_and_is_not_written_back(server, browser):
    calls = []
    sync_opts = {"get_mode": "404"}
    ctx, first_tab = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts, signed_in=True)

    def _open_marker_mode(pg):
        _open_preview_marker(pg, server)
        pg.evaluate("SPA.setPreviewMode('marker')")
        pg.wait_for_function("() => window.markerSync", timeout=10000)

    def _sync(pg):
        pg.evaluate("window.markerSync.flush({ force: true })")

    def _marker_texts(pg):
        return pg.evaluate("window.previewState.markers.map((m) => m.text)")

    def _last_written_marker_texts():
        writes = [c for c in calls if "/issues" in c["url"] and c["method"] in ("POST", "PATCH")]
        return first_tab.evaluate("(body) => parseMarkersBlock(body).map((m) => m.text)", writes[-1]["body"]["body"])

    _open_marker_mode(first_tab)
    for seconds, text in ((3, "Sub one"), (6, "Sub two"), (9, "Sub three")):
        first_tab.evaluate(
            """([time, text]) => {
                window.previewState.currentTime = time;
                window.previewState.lastText = text;
                SPA.addMarker();
            }""",
            [seconds, text],
        )
    _sync(first_tab)

    second_tab = _tab(ctx, calls, REVIEW_STATUS_UNASSIGNED, sync_opts, signed_in=True)
    _open_marker_mode(second_tab)
    second_tab.wait_for_function("() => window.markerSync.getInfo().status === 'synced'", timeout=10000)
    assert _marker_texts(second_tab) == ["Sub one", "Sub two", "Sub three"]

    first_tab.evaluate("SPA.removeMarker(0)")
    _sync(first_tab)
    assert _last_written_marker_texts() == ["Sub two", "Sub three"]

    second_tab.wait_for_function("() => window.previewState.markers.length === 2", timeout=5000)
    assert _marker_texts(second_tab) == ["Sub two", "Sub three"]
    assert second_tab.locator(".marker-item").count() == 2
    _sync(second_tab)
    assert _last_written_marker_texts() == ["Sub two", "Sub three"]
    ctx.close()


def test_two_tabs_stop_exchanging_storage_events(server, browser):
    """Two tabs of one talk must not answer each other's `storage` events for ever.

    Each tab keeps its own base of merged markers, so the tabs differ as soon as one
    of them syncs something the other has not pulled. A `storage` listener that
    answers such an event with a write of its own turns that difference into a loop
    of thousands of events a second. Whatever the tabs hold, the events have to stop.
    """
    calls = []
    sync_opts = {"get_mode": "404"}
    count_marker_storage_events = """
        window.__markerStorageEvents = 0;
        window.addEventListener('storage', function (e) {
            if (e.key && e.key.indexOf('sy_marker_') === 0) window.__markerStorageEvents += 1;
        });
    """
    ctx, first_tab = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts, signed_in=True)
    first_tab.add_init_script(count_marker_storage_events)

    def _open_marker_mode(pg):
        _open_preview_marker(pg, server)
        pg.evaluate("SPA.setPreviewMode('marker')")
        pg.wait_for_function("() => window.markerSync", timeout=10000)

    def _add(pg, seconds, text):
        pg.evaluate(
            """([time, text]) => {
                window.previewState.currentTime = time;
                window.previewState.lastText = text;
                SPA.addMarker();
            }""",
            [seconds, text],
        )

    def _sync(pg):
        pg.evaluate("window.markerSync.flush({ force: true })")
        pg.wait_for_function("() => window.markerSync.getInfo().status === 'synced'", timeout=10000)

    def _events():
        return [pg.evaluate("window.__markerStorageEvents") for pg in (first_tab, second_tab)]

    def _assert_quiet(after):
        # A loop runs at thousands of events a second; half a second tells them apart.
        first_tab.wait_for_timeout(300)
        seen = _events()
        first_tab.wait_for_timeout(500)
        assert _events() == seen, f"the tabs are still exchanging storage events {after}"
        assert sum(seen) < 40, f"{seen} storage events {after}: far more than the handful an action costs"

    _open_marker_mode(first_tab)
    _add(first_tab, 3, "Sub one")
    _add(first_tab, 6, "Sub two")
    _sync(first_tab)

    second_tab = _tab(ctx, calls, REVIEW_STATUS_UNASSIGNED, sync_opts, signed_in=True)
    second_tab.add_init_script(count_marker_storage_events)
    _open_marker_mode(second_tab)
    second_tab.wait_for_function("() => window.markerSync.getInfo().status === 'synced'", timeout=10000)
    _assert_quiet("after the second tab opened")

    # The first tab syncs a marker the second has not pulled: their bases differ now.
    _add(first_tab, 9, "Sub three")
    _sync(first_tab)
    _assert_quiet("after one tab synced a marker the other has not pulled")

    # The same marker with a different comment in each tab: a conflict neither gives up.
    first_tab.evaluate("window.previewState.markers[0].comment = 'from the first tab'; markerNotify();")
    second_tab.evaluate("window.previewState.markers[0].comment = 'from the second tab'; markerNotify();")
    _sync(first_tab)
    _sync(second_tab)
    _assert_quiet("after a comment conflict")

    first_tab.evaluate("SPA.removeMarker(1)")
    second_tab.wait_for_function("() => window.previewState.markers.every((m) => m.text !== 'Sub two')", timeout=5000)
    _assert_quiet("after a deletion")
    _sync(first_tab)
    _sync(second_tab)
    _assert_quiet("after both tabs synced the deletion")
    ctx.close()


def test_marker_comment_keeps_focus_through_the_sync_round_trip(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=True)
    _open_preview_marker(pg, server)
    pg.evaluate("SPA.setPreviewMode('marker')")
    pg.wait_for_function("() => window.markerSync", timeout=10000)
    pg.evaluate("window.previewState.currentTime = 3; window.previewState.lastText = 'Sub one';")
    pg.evaluate("SPA.addMarker()")
    pg.keyboard.type("before sync")
    pg.wait_for_function("() => window.markerSync.getInfo().status === 'synced'", timeout=10000)
    pg.evaluate("window.markerSync.flush({ force: true })")
    pg.wait_for_function("() => window.markerSync.getInfo().status === 'synced'", timeout=10000)
    pg.keyboard.type(", after")

    comment = pg.locator(".marker-item .comment").first
    assert pg.evaluate("document.activeElement.className") == "comment"
    assert comment.input_value() == "before sync, after"
    ctx.close()


# ---------------------------------------------------------------------------
# 10. Preview chip hygiene: one chip per mode, and marker actions never touch
#     the edit engine (regressions the user reported live).
# ---------------------------------------------------------------------------


def test_marker_action_does_not_dirty_the_edit_engine(server, browser):
    # Bug 2: savePreviewState no longer nudges editSync, so a marker add must not
    # mark the edit engine dirty (which would flash a spurious edit chip / draft
    # an edit PR with no edits).
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=True)
    _open_preview_marker(pg, server)
    pg.evaluate("SPA.setPreviewMode('marker')")
    pg.wait_for_function("() => window.markerSync", timeout=10000)
    # editSync attaches for the preview SRT target regardless of mode.
    pg.wait_for_function("() => window.editSync", timeout=10000)

    pg.evaluate("window.previewState.currentTime = 3; window.previewState.lastText = 'Sub one';")
    pg.evaluate("SPA.addMarker()")
    pg.wait_for_timeout(300)

    assert pg.evaluate("() => window.editSync.getInfo().dirty") is False, (
        "a marker action must not dirty the edit engine (Bug 2)"
    )
    assert not pg.locator("#sync-chip").is_visible(), "the edit chip must not appear for a marker action"
    ctx.close()


def test_edit_chip_is_hidden_in_marker_mode(server, browser):
    # Bug 1: the edit sync chip and the marker chip must not stack. In marker mode
    # the edit chip is suppressed even with pending edits; it returns in edit mode.
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=True)
    pg.goto(f"{server}{SPA_URL}#/preview/{TALK_ID}/{VIDEO_SLUG}")
    pg.wait_for_selector("#mock-player", state="visible", timeout=10000)
    pg.wait_for_function(
        "() => window.previewState && (window.previewState.subtitles || []).length > 0",
        timeout=10000,
    )

    # Make a real edit so the edit engine has a live chip.
    pg.evaluate("SPA.setPreviewMode('edit')")
    pg.evaluate("window._vimeoPlayer._currentTime = 3; window.previewState.currentTime = 3;")
    pg.evaluate("SPA.addEdit()")
    cell = pg.locator(".edit-item .edited").first
    cell.click()
    caret_to_end(pg)
    cell.type(" X")
    cell.press("Tab")  # blur -> flushSoon
    pg.wait_for_selector("#sync-chip", state="visible", timeout=5000)

    # Switch to marker mode -> the edit chip hides (one chip per mode).
    pg.evaluate("SPA.setPreviewMode('marker')")
    pg.wait_for_selector("#sync-chip", state="hidden", timeout=5000)

    # Back to edit mode -> the edit chip returns.
    pg.evaluate("SPA.setPreviewMode('edit')")
    pg.wait_for_selector("#sync-chip", state="visible", timeout=5000)
    ctx.close()


def test_cloud_chip_dom_contract(server, browser):
    # The status chip is one elegant cloud with three tones: blue progress
    # (pending folds in), green ok (ready folds in), red error. The state word
    # stays in the DOM as an sr-only accessible name (present but not shown).
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=True)
    pg.goto(f"{server}{SPA_URL}#/review/{TALK_ID}")
    pg.wait_for_function("() => typeof paintSyncChip === 'function'", timeout=10000)

    # Drive each status synchronously so an async engine re-render can't race us.
    result = pg.evaluate(
        """() => {
          const icon = document.getElementById('sync-chip-icon');
          const chip = document.getElementById('sync-chip');
          const txt = document.getElementById('sync-chip-text');
          const snap = (status) => {
            paintSyncChip('sync', status);
            return {
              cls: icon.className,
              svg: !!icon.querySelector('svg'),
              display: chip.style.display,
              label: txt.textContent,
              textW: txt.getBoundingClientRect().width,
            };
          };
          return { syncing: snap('syncing'), pending: snap('pending'),
                   synced: snap('synced'), ready: snap('ready'),
                   error: snap('error'), idle: snap('idle') };
        }"""
    )
    # The tone lives on the reusable .sync-cloud component (icon), not the button,
    # so styleguide.html can render the same component. pending folds into the
    # progress tone (no waiting glyph); ready folds into ok.
    for st in ("syncing", "pending"):
        assert "sync-cloud--progress" in result[st]["cls"], st
        assert result[st]["display"] != "none", st
    for st in ("synced", "ready"):
        assert "sync-cloud--ok" in result[st]["cls"], st
    assert "sync-cloud--error" in result["error"]["cls"]
    # A cloud svg is always painted for a visible tone.
    assert result["synced"]["svg"] is True
    # The label is present (accessible name) but visually hidden (sr-only).
    assert result["synced"]["label"]
    assert result["synced"]["textW"] < 2
    # idle hides the whole chip.
    assert result["idle"]["display"] == "none"
    ctx.close()


# ---------------------------------------------------------------------------
# Index meta.yaml hydration: one GraphQL batch signed in, raw fetches otherwise.
# ---------------------------------------------------------------------------


def _open_index_recording_meta_reads(browser, server, signed_in):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"}, signed_in=signed_in)
    reads = {"graphql": [], "raw": []}

    def on_request(req):
        if req.url.endswith("/graphql") and "object(expression" in (req.post_data or ""):
            reads["graphql"].append(req)
        elif urlparse(req.url).hostname == "raw.githubusercontent.com" and urlparse(req.url).path.endswith(
            "/meta.yaml"
        ):
            reads["raw"].append(req)

    pg.on("request", on_request)
    pg.goto(f"{server}{SPA_URL}")
    pg.wait_for_function(
        "() => document.body.innerText.indexOf('Test Talk: Subtitle Preview') !== -1",
        timeout=10000,
    )
    return ctx, reads


def test_signed_in_index_reads_meta_in_one_graphql_batch(server, browser):
    ctx, reads = _open_index_recording_meta_reads(browser, server, signed_in=True)
    assert len(reads["graphql"]) == 1
    batch = json.loads(reads["graphql"][0].post_data)
    assert batch["variables"]["m0"].endswith(f":talks/{TALK_ID}/meta.yaml")
    assert reads["graphql"][0].headers["authorization"] == "Bearer gho_e2e"
    assert reads["raw"] == []
    ctx.close()


def test_signed_out_index_reads_meta_over_raw_without_credentials(server, browser):
    ctx, reads = _open_index_recording_meta_reads(browser, server, signed_in=False)
    assert reads["graphql"] == []
    assert len(reads["raw"]) == 1
    assert "authorization" not in reads["raw"][0].headers
    ctx.close()


OTHER_VIDEO = "Other-Video"
OTHER_CANON_KEY = f"srt_edits_{TALK_ID}_{OTHER_VIDEO}_uk"
OTHER_SRT_PATH = f"talks/{TALK_ID}/{OTHER_VIDEO}/final/uk.srt"
OTHER_UK_SRT = """1
00:00:01,000 --> 00:00:05,000
Рядок другого відео
"""


def _committed(calls, path):
    return [
        base64.b64decode(c["body"]["content"]).decode("utf-8")
        for c in calls
        if c["method"] == "PUT" and c["url"].split("?")[0].endswith("/contents/" + path)
    ]


def test_a_paragraph_emptied_in_the_review_goes_out_of_the_file_with_its_line(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    transcript = "Мова промови: англійська\n\nПерший абзац.\nСередній абзац.\nДругий абзац.\n"
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=transcript),
    )
    _open_review(pg, server)
    cell = pg.locator(".cell.uk .cell-text").nth(1)
    cell.fill("")
    cell.press("Tab")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [transcript.replace("Середній абзац.\n", "")]
    ctx.close()


def _give_the_talk_another_video(pg, changed=None):
    meta = SAMPLE_META + f"- slug: {OTHER_VIDEO}\n  title: Other Video\n  video_ref: r1DBtMTl9VW1NC\n"
    tree = [entry | {"sha": CHANGED_BLOB} if entry["path"] == changed else entry for entry in MOCK_TREE["tree"]] + [
        {"path": OTHER_SRT_PATH, "type": "blob"},
        {"path": f"talks/{TALK_ID}/{OTHER_VIDEO}/source/en.srt", "type": "blob"},
    ]
    pg.route(
        "**/api.github.com/repos/**/git/trees/**",
        lambda r: r.fulfill(
            status=200, content_type="application/json", body=json.dumps({"sha": "test123", "tree": tree})
        ),
    )
    pg.route(
        "**/raw.githubusercontent.com/**/meta.yaml",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=meta),
    )
    pg.route(
        f"**/raw.githubusercontent.com/**/{OTHER_VIDEO}/final/uk.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=OTHER_UK_SRT),
    )

    def graphql(route):
        body = json.loads(route.request.post_data or "{}")
        if "object(expression" not in body.get("query", ""):
            route.fallback()
            return
        blobs = {a: {"text": meta, "isTruncated": False} for a in body["variables"] if a not in ("owner", "name")}
        route.fulfill(status=200, content_type="application/json", body=json.dumps({"data": {"repository": blobs}}))

    pg.route("**/api.github.com/graphql", graphql)


def _hold(pg, url):
    """Keep every request for `url` waiting, as a hanging CDN does; the answer lets them all go."""
    held = []

    def hold(route):
        held.append(route)

    pg.route(url, hold)

    def release():
        pg.unroute(url, hold)
        for route in held:
            route.fallback()

    return release


def _push_while_the_file_cannot_be_made(pg):
    """The PR is opened last of all, so a file that was to go has gone by then."""
    with pg.expect_response(lambda r: r.request.method == "POST" and r.url.endswith("/pulls")):
        pg.evaluate("window.dispatchEvent(new Event('online'))")
    pg.wait_for_function("() => window.editSync.getInfo().status !== 'syncing'")
    assert pg.evaluate("window.editSync.getInfo().status") == "pending"


@pytest.mark.parametrize(
    ("switch", "file_url", "path", "waiting", "landed"),
    [
        pytest.param(
            f"SPA.switchReviewMode('srt', '{OTHER_VIDEO}')",
            f"**/raw.githubusercontent.com/**/{OTHER_VIDEO}/final/uk.srt",
            OTHER_SRT_PATH,
            {OTHER_CANON_KEY: {"0": "Рядок другого відео, правка"}},
            OTHER_UK_SRT.replace("другого відео", "другого відео, правка Ще") + "\n",
            id="to-another-video",
        ),
        pytest.param(
            "SPA.switchReviewMode('transcript')",
            "**/raw.githubusercontent.com/**/transcript_uk.txt",
            TRANSCRIPT_PATH,
            {REVIEW_KEY: {"marks": {}, "edits": {"0": "Перший абзац, правка."}}},
            SAMPLE_UK.replace("Перший абзац.", "Перший абзац, правка. Ще"),
            id="to-the-transcript",
        ),
    ],
)
def test_waiting_edits_never_go_out_in_the_text_of_the_view_before(
    server, browser, switch, file_url, path, waiting, landed
):
    """Corrections left unsent last time go out by themselves, and the file they belong to may still be on its way."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _give_the_talk_another_video(pg)
    _seed_once(pg, {f"sy_review_mode_{TALK_ID}": {"mode": "srt", "video": VIDEO_SLUG}, **waiting})
    _open_review(pg, server)
    release = _hold(pg, file_url)

    pg.evaluate(switch)
    _wait_for_an_armed_push(pg)
    _push_while_the_file_cannot_be_made(pg)
    assert _committed(calls, path) == [], "the file is not here yet, so there is nothing right to commit"

    release()
    pg.wait_for_selector(".cell.uk.edited", timeout=10000)
    with pg.expect_response(lambda r: r.request.method == "PUT" and r.url.split("?")[0].endswith(path)):
        _edit_first_review_cell(pg, " Ще")
    assert _committed(calls, path) == [landed]
    ctx.close()


def test_a_correction_typed_just_before_the_en_check_goes_out_in_its_file(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    pg.evaluate("SPA.switchReviewMode('findings')")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [SAMPLE_UK.replace(PARA0, PARA0 + " Ще")]
    ctx.close()


def test_subtitles_never_go_out_as_the_transcript_under_the_en_check(server, browser):
    """The check has no file of its own, so a sync attached anew while it is open is the transcript's."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _seed_once(
        pg,
        {
            f"sy_review_mode_{TALK_ID}": {"mode": "srt", "video": VIDEO_SLUG},
            REVIEW_KEY: {"marks": {}, "edits": {"0": "Перший абзац, правка."}},
        },
    )
    _open_review(pg, server)
    pg.evaluate("SPA.switchReviewMode('findings')")
    pg.evaluate("updateAuthUI()")
    _wait_for_an_armed_push(pg)
    _push_while_the_file_cannot_be_made(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == []
    ctx.close()


def _the_last_visit_sent_only_the_state(pg, edits, seed=None):
    """The page was closed between the two writes of a push."""
    base = {**_finalized_base({REVIEW_KEY: edits}, SYNC_BRANCH), "sha": "shaR1", "prDraft": True, "client": "7"}
    _seed_once(pg, {REVIEW_KEY: edits, SYNC_BASE_KEY: base, "sy_sync_client": 7, **(seed or {})})


@pytest.mark.parametrize(
    "push",
    [
        pytest.param("window.dispatchEvent(new Event('online'))", id="once-back-online"),
        pytest.param("location.hash = '#/'", id="once-its-view-is-left"),
    ],
)
def test_a_file_the_last_visit_did_not_send_goes_out_by_itself(server, browser, push):
    calls = []
    edits = review_entry({"0": "Перший абзац, правка."})
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "doc", "doc_entries": {REVIEW_KEY: edits}})
    _the_last_visit_sent_only_the_state(pg, edits)
    _open_review(pg, server)
    pg.wait_for_function("() => window.editSync && window.editSync.getInfo().status === 'pending'", timeout=5000)
    pg.evaluate(push)
    pg.wait_for_function("() => Object.values(editSyncs).every((engine) => !engine.isToSend())")
    assert _committed(calls, TRANSCRIPT_PATH) == [SAMPLE_UK.replace("Перший абзац.", "Перший абзац, правка.")]
    assert _review_sync_puts(calls) == []
    ctx.close()


def test_a_pr_is_not_submitted_without_the_file_it_is_to_merge(server, browser):
    """The file is made from the rows of its own view, and the EN check has none of them."""
    calls = []
    edits = review_entry({"0": "Перший абзац, правка."})
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "doc", "doc_entries": {REVIEW_KEY: edits}})
    _the_last_visit_sent_only_the_state(pg, edits, {f"sy_review_mode_{TALK_ID}": {"mode": "srt", "video": VIDEO_SLUG}})
    _open_review(pg, server)
    pg.evaluate("SPA.switchReviewMode('findings')")
    pg.evaluate("updateAuthUI()")
    _click_dropdown_item(pg, FINALIZE_LABEL_RE)
    expect(pg.locator("#toast.show")).to_have_text(pg.evaluate("t('sync.file_due').plainText()"))
    assert [c for c in calls if c["method"] == "DELETE" or c["url"].endswith("/graphql")] == []
    ctx.close()


def test_a_correction_to_a_long_transcript_goes_out_when_the_page_is_being_closed(server, browser):
    """A browser refuses a request that is to outlive its page when it carries more than 64 KB, as most of these files do."""
    calls = []
    transcript = SAMPLE_UK + "".join(f"\n{'Слова промови. ' * 40}Абзац {n}.\n" for n in range(60))
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    pg.route(
        "**/raw.githubusercontent.com/**/transcript_uk.txt",
        lambda r: r.fulfill(status=200, content_type="text/plain; charset=utf-8", body=transcript),
    )
    _open_review(pg, server)
    cell = pg.locator(".cell.uk .cell-text").first
    cell.click()
    caret_to_end(pg)
    cell.type(" Ще")
    pg.evaluate("window.dispatchEvent(new Event('pagehide'))")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [transcript.replace(PARA0, PARA0 + " Ще")]
    ctx.close()


def _switch_to_the_other_video(pg):
    pg.evaluate(f"SPA.switchReviewMode('srt', '{OTHER_VIDEO}')")


def _open_the_review_anew(pg):
    pg.evaluate("location.hash = '#/'")
    pg.wait_for_selector("#view-index.active", timeout=10000)
    pg.evaluate(f"location.hash = '#/review/{TALK_ID}'")
    pg.wait_for_selector("#view-review.active", timeout=10000)


@pytest.mark.parametrize(
    ("before", "file_url", "go_on"),
    [
        pytest.param(
            {
                f"sy_review_mode_{TALK_ID}": {"mode": "srt", "video": VIDEO_SLUG},
                CANON_KEY: {"1": BLOCK1 + " правка"},
            },
            f"**/raw.githubusercontent.com/**/{OTHER_VIDEO}/final/uk.srt",
            _switch_to_the_other_video,
            id="another-video",
        ),
        pytest.param(
            {REVIEW_KEY: {"marks": {}, "edits": {"0": "Перший абзац, правка."}}},
            "**/raw.githubusercontent.com/**/transcript_uk.txt",
            _open_the_review_anew,
            id="another-visit",
        ),
    ],
)
def test_reverting_is_not_offered_before_there_is_anything_to_revert(server, browser, before, file_url, go_on):
    """The button counts the corrections on the screen, and none are while the next file is on its way."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _give_the_talk_another_video(pg)
    _seed_once(pg, before)
    _open_review(pg, server)
    revert = pg.locator("#btn-revert-all")
    expect(revert).to_be_visible()

    _hold(pg, file_url)
    go_on(pg)
    expect(revert).to_be_hidden()
    ctx.close()


@pytest.mark.parametrize("opened_on", ["transcript", "subtitles"])
def test_no_file_is_copied_for_pasting_until_the_transcript_is_here(server, browser, opened_on):
    """Corrections kept from last time are here at once, and a file made of them alone would be blank."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, signed_in=False)
    pg.add_init_script(
        "window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {"
        " writeText: function(text) { window.__copied.push(text); return Promise.resolve(); } } });"
    )
    waiting = {REVIEW_KEY: {"marks": {}, "edits": {"0": "Перший абзац, правка."}}}
    held = "**/raw.githubusercontent.com/**/transcript_uk.txt"
    if opened_on == "subtitles":
        _seed_once(pg, {f"sy_review_mode_{TALK_ID}": {"mode": "srt", "video": VIDEO_SLUG}, **waiting})
        _open_review(pg, server)
        release = _hold(pg, held)
        pg.evaluate("SPA.switchReviewMode('transcript')")
    else:
        _seed_once(pg, waiting)
        release = _hold(pg, held)
        pg.goto(f"{server}{SPA_URL}#/review/{TALK_ID}")
        pg.wait_for_selector("#review-grid .skeleton-cell", timeout=10000)

    pg.evaluate("SPA.openEditor()")
    assert pg.evaluate("window.__copied") == []

    release()
    pg.wait_for_selector(".cell.uk.edited", timeout=10000)
    pg.evaluate("SPA.openEditor()")
    assert pg.evaluate("window.__copied") == [SAMPLE_UK.replace("Перший абзац.", "Перший абзац, правка.")]
    ctx.close()


REVIEW_CELL = ".cell.uk .cell-text"
PREVIEW_CELL = ".edit-item .edited"


def _type(pg, cell, text, nth=0):
    field = pg.locator(cell).nth(nth)
    field.click()
    caret_to_end(pg)
    field.type(text)


def _open_the_subtitles_in_the_review(pg, server, **stored):
    _seed_once(pg, {f"sy_review_mode_{TALK_ID}": {"mode": "srt", "video": VIDEO_SLUG}, **stored})
    _open_review(pg, server)


def _put_the_frame_back(pg):
    """The mock player took its place, and a preview opened after this one looks for it."""
    pg.locator("#mock-player").evaluate("(player) => { player.id = 'vimeo-player'; }")


def _open_the_preview_on_a_correction(pg, server):
    _open_preview_in_edit_mode(pg, server)
    _put_the_frame_back(pg)
    pg.evaluate("window._vimeoPlayer._currentTime = 3; window.previewState.currentTime = 3;")
    pg.evaluate("SPA.addEdit()")


def _opens_the_pr(response):
    """The last request of a first push."""
    return response.request.method == "POST" and response.url.endswith("/pulls")


@pytest.mark.parametrize(
    ("open_here", "cell", "edits", "open_there", "path", "landed"),
    [
        pytest.param(
            _open_review,
            REVIEW_CELL,
            "reviewState.edits",
            _open_review,
            TRANSCRIPT_PATH,
            SAMPLE_UK.replace("Перший абзац.", "Перший абзац. тут!").replace("Другий абзац.", "Другий абзац. там"),
            id="the-transcript",
        ),
        *(
            pytest.param(
                open_here,
                cell,
                edits,
                _open_the_subtitles_in_the_review,
                VIDEO_SRT_PATH,
                SAMPLE_UK_SRT.replace(BLOCK0, BLOCK0 + " тут!").replace(BLOCK1, BLOCK1 + " там") + "\n",
                id=name,
            )
            for name, open_here, cell, edits in (
                ("the-subtitles", _open_the_subtitles_in_the_review, REVIEW_CELL, "reviewState.edits"),
                ("the-preview", _open_the_preview_on_a_correction, PREVIEW_CELL, "previewState.edits.uk"),
            )
        ),
    ],
)
def test_two_tabs_on_one_file_keep_the_corrections_of_each_other(
    server, browser, open_here, cell, edits, open_there, path, landed
):
    calls = []
    ctx, here = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    open_here(here, server)
    there = _tab(ctx, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    open_there(there, server)
    _type(here, cell, " тут")
    there.wait_for_function("() => Object.values(reviewState.edits).join().includes('тут')")
    _type(there, REVIEW_CELL, " там", nth=1)
    here.wait_for_function(f"() => Object.values({edits}).join().includes('там')")
    here.evaluate("() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))")
    here.keyboard.type("!")
    with here.expect_response(_opens_the_pr):
        here.evaluate("window.dispatchEvent(new Event('online'))")
    assert _committed(calls, path) == [landed]
    ctx.close()


def test_a_tab_does_not_take_back_what_another_has_corrected_in_another_language(server, browser):
    tree = [*MOCK_TREE["tree"], {"path": f"talks/{TALK_ID}/{VIDEO_SLUG}/final/en.srt", "type": "blob"}]
    ctx, here = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    there = _tab(ctx, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    for pg in (here, there):
        pg.route("**/git/trees/**", lambda r: r.fulfill(status=200, body=json.dumps({"sha": "test123", "tree": tree})))
        pg.route("**/final/en.srt*", lambda r: r.fulfill(status=200, body=SAMPLE_UK_SRT))
        _open_preview_in_edit_mode(pg, server)
    there.evaluate("SPA.switchSubLang('en')")
    there.wait_for_function("() => previewState.srtLang === 'en'")
    _edit_preview_block_at(there, 3, " there")
    here.wait_for_function("() => Object.values(previewState.edits.en).join().includes('there')")
    _edit_preview_block_at(here, 3, " тут")
    assert _stored(here, CANON_KEY.removesuffix("uk") + "en") == {"0": BLOCK0 + " there"}
    ctx.close()


def test_another_tab_changes_neither_the_mode_nor_the_markers_of_a_preview(server, browser):
    ctx, here = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    there = _tab(ctx, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    for pg in (here, there):
        _open_preview_in_edit_mode(pg, server)
    here.evaluate("() => { window.addEventListener('storage', (e) => { window.__heard = e.newValue; }); }")
    there.evaluate("SPA.setPreviewMode('marker')")
    there.evaluate("() => { previewState.currentTime = 3; previewState.lastText = 'Sub one'; SPA.addMarker(); }")
    here.wait_for_function("() => (window.__heard || '').includes('Sub one')")
    assert here.evaluate("[previewState.mode, previewState.markers]") == ["edit", []]
    ctx.close()


def test_what_another_tab_corrects_is_drawn_once_this_one_is_looked_at(server, browser):
    ctx, here = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(here, server)
    _type(here, REVIEW_CELL, " тут")
    there = _tab(ctx, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(there, server)
    # A browser takes the focus from a tab in the background and gives it no frames; a mocked one does neither.
    here.evaluate(
        "() => { document.hasFocus = () => false;"
        " window.__frames = []; window.requestAnimationFrame = (draw) => window.__frames.push(draw); }"
    )
    _type(there, REVIEW_CELL, " там", nth=1)
    here.wait_for_function("() => Object.values(reviewState.edits).join().includes(' там')", polling=50)
    cell = here.locator(REVIEW_CELL).nth(1)
    assert (cell.inner_text(), here.evaluate("window.__frames.length")) == ("Другий абзац.", 1)
    there.keyboard.type("!")
    here.wait_for_function("() => Object.values(reviewState.edits).join().includes(' там!')", polling=50)
    here.evaluate("() => { document.hasFocus = () => true; window.__frames[0](); }")
    assert (cell.inner_text(), here.evaluate("window.__frames.length")) == ("Другий абзац. там!", 1)
    here.evaluate("(cell) => { document.hasFocus = () => false; document.querySelector(cell).focus(); }", REVIEW_CELL)
    there.keyboard.type("!")
    here.wait_for_function("() => window.__frames.length === 2", polling=50)
    here.evaluate("() => { document.activeElement.blur(); window.__frames[1](); }")
    assert cell.inner_text() == "Другий абзац. там!!"
    ctx.close()


def test_a_cell_entered_before_what_another_tab_corrected_is_drawn_keeps_its_caret(server, browser):
    ctx, here = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(here, server)
    there = _tab(ctx, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(there, server)
    here.evaluate(
        "() => { window.__frames = []; window.requestAnimationFrame = (draw) => window.__frames.push(draw); }"
    )
    _type(there, REVIEW_CELL, " там", nth=1)
    here.wait_for_function("() => window.__frames.length", polling=50)
    _type(here, REVIEW_CELL, " ту")
    here.evaluate("window.__frames[0]()")
    here.keyboard.type("т")
    assert here.locator(REVIEW_CELL).first.inner_text() == "Перший абзац. тут"
    ctx.close()


def test_a_talk_corrected_in_another_tab_does_not_redraw_this_one(server, browser):
    ctx, here = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    there = _tab(ctx, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    for pg in (here, there):
        _open_review(pg, server)
    here.evaluate(
        "() => { window.__frames = []; window.requestAnimationFrame = (draw) => window.__frames.push(draw);"
        " window.addEventListener('storage', (e) => { window.__heard = e.key; }); }"
    )
    key = REVIEW_KEY.replace(TALK_ID, "1999-01-01_Another-Talk")
    there.evaluate("(key) => localStorage.setItem(key, '{}')", key)
    here.wait_for_function("(key) => window.__heard === key", arg=key, polling=50)
    assert here.evaluate("window.__frames.length") == 0
    ctx.close()


def _open_the_subtitles_on_the_legacy_store(pg, server):
    _refuse_canonical_store_writes(pg)
    row_edits = {LEGACY_REVIEW_SRT_KEY: review_entry({"1": "Другий, рядкова правка"})}
    _open_the_subtitles_in_the_review(pg, server, **row_edits)
    pg.wait_for_function("() => reviewState._legacyEdits")


TRANSCRIPT_CORRECTED = SAMPLE_UK.replace(PARA0, PARA0 + " Ще")
SRT_CORRECTED = SAMPLE_UK_SRT.replace(BLOCK0, BLOCK0 + " Ще") + "\n"


@pytest.mark.parametrize(
    ("open_view", "cell", "leave", "path", "landed"),
    [
        pytest.param(view, cell, leave, path, landed, id=f"{name}-for-{where}")
        for name, view, cell, path, landed, ways in (
            (
                "the-transcript",
                _open_review,
                REVIEW_CELL,
                TRANSCRIPT_PATH,
                TRANSCRIPT_CORRECTED,
                {
                    "the-list": "location.hash = '#/'",
                    "the-subtitles": f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')",
                    "the-preview": f"location.hash = '#/preview/{TALK_ID}/{VIDEO_SLUG}'",
                    "another-talk": "location.hash = '#/review/2002-02-02_Another-Talk'",
                },
            ),
            (
                "the-subtitles",
                _open_the_subtitles_in_the_review,
                REVIEW_CELL,
                VIDEO_SRT_PATH,
                SRT_CORRECTED,
                {
                    "the-list": "location.hash = '#/'",
                    "the-transcript": "SPA.switchReviewMode('transcript')",
                    "another-video": f"SPA.switchReviewMode('srt', '{OTHER_VIDEO}')",
                    "another-language": "SPA.switchSrtLang('right', 'hi')",
                },
            ),
            (
                "the-subtitles-on-the-legacy-store",
                _open_the_subtitles_on_the_legacy_store,
                REVIEW_CELL,
                VIDEO_SRT_PATH,
                SRT_CORRECTED.replace("Другий субтитр", "Другий, рядкова правка"),
                {"the-list": "location.hash = '#/'"},
            ),
            (
                "the-preview",
                _open_the_preview_on_a_correction,
                PREVIEW_CELL,
                VIDEO_SRT_PATH,
                SRT_CORRECTED,
                {
                    "the-list": "location.hash = '#/'",
                    "another-video": f"location.hash = '#/preview/{TALK_ID}/{OTHER_VIDEO}'",
                    "another-language": "SPA.switchSubLang('hi')",
                },
            ),
        )
        for where, leave in ways.items()
    ],
)
def test_a_correction_typed_just_before_its_view_is_left_goes_out_in_its_file(
    server, browser, open_view, cell, leave, path, landed
):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _give_the_talk_another_video(pg)
    pg.route(
        "**/raw.githubusercontent.com/**/final/hi.srt",
        lambda r: r.fulfill(status=200, content_type="text/plain", body=SAMPLE_HI_SRT),
    )
    pg.clock.install()
    open_view(pg, server)
    _type(pg, cell, " Ще")
    # The timers of the last letter and of the field left would send it too, a little later.
    pg.clock.pause_at(pg.evaluate("Date.now() / 1000 + 5"))
    with pg.expect_response(_opens_the_pr):
        pg.evaluate(leave)
    assert _committed(calls, path) == [landed]
    pg.clock.resume()
    pg.wait_for_function("() => Object.keys(editSyncs).every((branch) => editSyncs[branch] === editSync)")
    expect(pg.locator("#sync-chip")).to_be_hidden()
    ctx.close()


def _written(calls):
    return [method for method, url in _methods_urls(calls) if method != "GET" and "graphql" not in url]


A_FIRST_PUSH = ["POST", "PUT", "PUT", "POST"]  # the branch, the state, the file and the PR


def test_a_view_opened_again_goes_on_with_the_push_it_was_left_with(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)
    release = _hold(pg, "**/git/refs")
    _type(pg, REVIEW_CELL, " Ще")
    with pg.expect_request("**/git/refs"):
        pg.evaluate("location.hash = '#/'")
    pg.evaluate(f"location.hash = '#/review/{TALK_ID}'")
    pg.wait_for_selector(".cell.uk.edited")
    pg.wait_for_function("() => editSync")
    release()
    _wait_chip_synced(pg)
    assert _written(calls) == A_FIRST_PUSH
    ctx.close()


def _open_and_correct(pg, server):
    _open_review(pg, server)
    _type(pg, REVIEW_CELL, " Ще")
    return lambda: None


def _leave_a_correction_unsent(pg, server):
    """GitHub is lost to the push made on leaving and to the one the last letter armed. The answer brings it back."""

    def lost(route):
        route.abort("internetdisconnected")

    pg.clock.install()
    _open_review(pg, server)
    _type(pg, REVIEW_CELL, " Ще")
    pg.route("**/api.github.com/**", lost)
    leave = "() => { window._left = editSync; location.hash = '#/'; }"
    for push in (lambda: pg.evaluate(leave), lambda: pg.clock.run_for(15_000)):
        with pg.expect_event("requestfailed", lambda r: STATE_PATH in r.url):
            push()
        pg.wait_for_function("() => _left.getInfo().error")
    return lambda: pg.unroute("**/api.github.com/**", lost)


def _tell_the_page(pg, target, event, visibility="visible"):
    pg.evaluate(
        "([target, event, state]) => {"
        "  Object.defineProperty(document, 'visibilityState', { get: () => state, configurable: true });"
        "  window[target].dispatchEvent(new Event(event)); }",
        [target, event, visibility],
    )


@pytest.mark.parametrize(
    ("target", "event", "visibility"),
    [("window", "online", "visible"), ("window", "pagehide", "hidden"), ("document", "visibilitychange", "hidden")],
)
def test_what_could_not_go_out_as_its_view_was_left_goes_out_later(server, browser, target, event, visibility):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    find_github = _leave_a_correction_unsent(pg, server)
    find_github()
    with pg.expect_response(_opens_the_pr):
        _tell_the_page(pg, target, event, visibility)
    assert _committed(calls, TRANSCRIPT_PATH) == [TRANSCRIPT_CORRECTED]
    ctx.close()


@pytest.mark.parametrize(("target", "event"), [("window", "focus"), ("document", "visibilitychange")])
def test_a_push_is_made_again_once_the_page_is_looked_at(server, browser, target, event):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    find_github = _leave_a_correction_unsent(pg, server)
    find_github()
    _tell_the_page(pg, target, event)
    with pg.expect_response(_opens_the_pr):
        pg.clock.run_for(15_000)
    assert _committed(calls, TRANSCRIPT_PATH) == [TRANSCRIPT_CORRECTED]
    ctx.close()


@pytest.mark.parametrize("is_known", [False, True], ids=["the-page-does-not-know", "the-page-knows"])
@pytest.mark.parametrize("is_left", [False, True], ids=["open", "left"])
def test_a_correction_goes_out_in_the_file_as_others_have_changed_it(server, browser, is_left, is_known):
    calls = []
    changed = SAMPLE_UK.replace("Другий", "Наступний")
    theirs = [{"sha": "theirs", "parent": "built", "message": "Another PR"}]
    sync_opts = {"get_mode": "404", "main_file_commits": theirs, "file_commits": theirs}
    sync_opts["files_at_commit"] = {"theirs": {TRANSCRIPT_PATH: changed}}
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, sync_opts)
    _give_the_talk_another_video(pg)
    find_github = _leave_a_correction_unsent(pg, server) if is_left else _open_and_correct(pg, server)
    find_github()
    if is_known:
        _give_the_talk_another_video(pg, TRANSCRIPT_PATH)
        _hold(pg, "**/raw.githubusercontent.com/**/transcript_uk.txt")
        pg.evaluate("() => SPA.refreshManifest().then(() => null)")
    with pg.expect_response(_opens_the_pr):
        _tell_the_page(pg, "window", "online")
    assert _committed(calls, TRANSCRIPT_PATH) == [changed.replace(PARA0, PARA0 + " Ще")]
    ctx.close()


def _changed_by_hand(path, text, changed):
    """The sync branch of a PR that is open, on which somebody has changed the corrected file by a commit of their own."""
    return {
        "get_mode": "doc",
        "file_commits": [{"sha": "repair", "parent": "built", "message": "Fix a typo"}],
        "files_at_commit": {"built": {path: text}, "repair": {path: changed}},
    }


def test_a_correction_goes_beside_what_somebody_has_committed_to_the_transcript(server, browser):
    changed = SAMPLE_UK.replace("Другий", "Наступний")
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, _changed_by_hand(TRANSCRIPT_PATH, SAMPLE_UK, changed))
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Ще")
    _wait_chip_synced(pg)
    assert _committed(calls, TRANSCRIPT_PATH) == [changed.replace(PARA0, PARA0 + " Ще")]
    ctx.close()


def test_a_correction_goes_beside_what_somebody_has_committed_to_the_subtitles(server, browser):
    changed = SAMPLE_UK_SRT.replace(BLOCK1, "Наступний субтитр").replace("00:00:10,000", "00:00:09,000")
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, _changed_by_hand(VIDEO_SRT_PATH, SAMPLE_UK_SRT, changed))
    _open_preview_in_edit_mode(pg, server)
    _edit_preview_block_at(pg, 2, " Ще")
    _wait_chip_synced(pg)
    assert _committed_srts(calls) == [changed.replace(BLOCK0, BLOCK0 + " Ще") + "\n"]
    ctx.close()


def test_what_an_older_bug_left_among_the_edits_never_reaches_the_file(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _seed_once(pg, {CANON_KEY: {"0": None, "1": "Другий, правка"}})
    _open_preview_in_edit_mode(pg, server)
    assert pg.evaluate("() => editSync.makeFile().content") == SAMPLE_UK_SRT.replace(BLOCK1, "Другий, правка") + "\n"
    ctx.close()


def test_a_view_left_before_it_was_read_sends_nothing(server, browser):
    """Its corrected file cannot be made, and the state would go out alone."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _seed_once(pg, {REVIEW_KEY: review_entry({"0": "Перший абзац, правка."})})
    _hold(pg, "**/transcript_uk.txt")
    pg.goto(f"{server}{SPA_URL}#/review/{TALK_ID}")
    pg.wait_for_function("() => editSync && editSync.isToSend()")
    pg.evaluate("() => { window._left = editSync; location.hash = '#/'; }")
    pg.wait_for_function("() => !editSync")
    assert pg.evaluate("Object.keys(editSyncs)") == []
    pg.evaluate("() => _left.flush()")
    assert calls == []
    ctx.close()


def test_signing_out_ends_the_sync_of_a_view_left_before(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    find_github = _leave_a_correction_unsent(pg, server)
    assert pg.evaluate("Object.values(editSyncs).includes(_left)")
    pg.evaluate("clearAuth(); updateAuthUI();")
    find_github()
    assert pg.evaluate("Object.keys(editSyncs)") == []
    pg.evaluate("() => _left.flush()")
    assert calls == []
    ctx.close()


def test_an_answer_that_comes_after_its_view_was_left_breaks_nothing(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _seed_once(pg, {SYNC_BASE_KEY: _finalized_base({}, SYNC_BRANCH)})
    broken = []
    pg.on("pageerror", lambda error: broken.append(str(error)))
    release = _hold(pg, f"**/contents/{STATE_PATH}*")
    with pg.expect_request(f"**/contents/{STATE_PATH}*"):
        _open_review(pg, server)
    pg.evaluate("() => { window._left = editSync; location.hash = '#/'; }")
    pg.wait_for_function("() => !editSync")
    release()
    pg.wait_for_function("() => _left.getInfo().status === 'ready'")
    assert broken == []
    ctx.close()


def test_a_field_is_left_where_nothing_is_synced(server, browser):
    ctx, pg = _page(browser, [], REVIEW_STATUS_UNASSIGNED, signed_in=False)
    broken = []
    pg.on("pageerror", lambda error: broken.append(str(error)))
    _open_review(pg, server)
    _type(pg, REVIEW_CELL, " Ще")
    pg.evaluate("() => document.activeElement.blur()")
    _wait_until_the_page_rests(pg)
    assert broken == []
    ctx.close()


def test_the_sync_of_a_view_left_does_not_show_in_the_next(server, browser):
    calls = []
    from_elsewhere = {REVIEW_KEY: review_entry({"1": "Другий абзац, звідти."})}
    ctx, pg = _page(
        browser,
        calls,
        REVIEW_STATUS_UNASSIGNED,
        {"get_mode": "404", "put_conflict_once": True, "conflict_entries": from_elsewhere},
    )
    _open_review(pg, server)
    release = _hold(pg, "**/git/refs")
    _type(pg, REVIEW_CELL, " Ще")
    with pg.expect_request("**/git/refs"):
        pg.evaluate(f"SPA.switchReviewMode('srt', '{VIDEO_SLUG}')")
    expect(pg.locator(REVIEW_CELL).first).to_have_text(BLOCK0)
    pg.evaluate("(cell) => { document.querySelector(cell).id = 'drawn-once'; }", REVIEW_CELL)
    expect(pg.locator("#sync-chip")).to_be_hidden()
    with pg.expect_response(_opens_the_pr):
        release()
    pg.wait_for_function("() => Object.keys(editSyncs).length === 1")
    assert "Другий абзац, звідти." in _committed(calls, TRANSCRIPT_PATH)[-1]
    # What came from elsewhere is drawn in the next frame, and all these answers can fit into one.
    pg.evaluate("() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn)))")
    expect(pg.locator("#sync-chip")).to_be_hidden()
    expect(pg.locator("#drawn-once")).to_have_count(1)
    lists = []
    pg.on("request", lambda r: lists.append(r.url) if "/git/trees/" in r.url else None)
    pg.evaluate("() => SPA.switchReviewMode('transcript')")
    expect(pg.locator(REVIEW_CELL).nth(1)).to_have_text("Другий абзац, звідти.")
    _wait_until_the_page_rests(pg)
    assert lists == [], "nothing has merged"
    ctx.close()


def test_a_pr_submitted_as_its_view_is_left_holds_the_last_correction(server, browser):
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Раз")
    _wait_chip_synced(pg)
    _type(pg, REVIEW_CELL, " Ще")
    with pg.expect_response("**/graphql"):
        _click_dropdown_item(pg, FINALIZE_LABEL_RE)
        pg.evaluate("location.hash = '#/'")
    assert _committed(calls, TRANSCRIPT_PATH)[-1] == SAMPLE_UK.replace(PARA0, PARA0 + " Раз Ще")
    ctx.close()


def test_a_correction_typed_once_a_submission_has_begun_goes_out_after_it(server, browser):
    """Sent into the middle of one, it would leave its state file on a PR marked ready."""
    calls = []
    ctx, pg = _page(browser, calls, REVIEW_STATUS_UNASSIGNED, {"get_mode": "404"})
    pg.clock.install()
    _open_review(pg, server)
    _edit_first_review_cell(pg, " Раз")
    _wait_chip_synced(pg)
    release = _hold(pg, "**/graphql")
    with pg.expect_request("**/graphql"):
        _click_dropdown_item(pg, FINALIZE_LABEL_RE)
    _type(pg, REVIEW_CELL, " Ще")
    pg.evaluate("() => { window._left = editSync; location.hash = '#/'; }")
    pg.wait_for_function("() => !editSync")
    # A push begun on leaving would have read the PR as a draft by the time this is answered.
    pg.evaluate("() => _left.pull(true)")
    release()
    pg.wait_for_function("() => _left.getInfo().prDraft === false")
    with pg.expect_response(lambda r: r.request.method == "PUT" and r.url.endswith(TRANSCRIPT_PATH)):
        pg.clock.run_for(15_000)
    submitted = next(i for i, call in enumerate(calls) if "markPullRequestReadyForReview" in str(call["body"]))
    assert len(_review_sync_puts(calls[:submitted])) == 1
    assert "convertPullRequestToDraft" in str(calls[submitted + 1]["body"])
    assert _committed(calls[submitted:], TRANSCRIPT_PATH) == [SAMPLE_UK.replace(PARA0, PARA0 + " Раз Ще")]
    ctx.close()
