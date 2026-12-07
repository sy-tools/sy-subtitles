# Accepting EN source check findings from the SPA — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On the review screen's findings pane, a signed-in writer selects findings, comments them, and sends acceptances and revocations as one auto-merged PR into the talk's `meta.yaml`; accepted findings show the comment and who accepted.

**Architecture:** The checker gains the declaration's author and the full list of accepting declarations in its JSON report. Three new SPA modules hold the pure logic (YAML block edit; selection/drafts/lock state; GitHub calls), tested under `node --test`; `source_check_findings.js` renders the controls; `index.html` wires events, polling and drafts. The PR goes through the existing `submitFilesPr` with `autoMerge: 'SQUASH'`.

**Tech Stack:** Python 3 (PyYAML), vanilla JS (ES5 style, UMD-ish `module.exports` guard as in `site/js/*.js`), vendored js-yaml, Playwright e2e via pytest.

**Spec:** `docs/source-check-accept-design.md`

## Global Constraints

- TDD: every behaviour lands with a test that failed first (`CLAUDE.md`).
- All code, comments, test names, commit messages in English; UI strings in `site/js/i18n_strings.js` for both `uk` and `en`.
- Comments explain *why* only.
- Style via `var(--token)` only; no palette in `components.css`; every new component gets a live `site/styleguide.html` section in the same change.
- Every new `site/js/*.js` file: a `<script src>` tag in `site/index.html` (before its first user) and an entry in `site/sw.js` precache.
- Branch prefix: `source-accept/{talkId}--` (built with `makeBranchName('source-accept/' + talkId, login)`).
- Accept is offered only for kinds `not_in_video`, `not_in_transcript`, `not_in_subtitles`, and only when `tokens(text)` has ≥ 3 words (`MIN_DECLARED_WORDS`); never for `order` or `wording`.
- A declaration written by the SPA: `kind`, `video` (omitted for `not_in_video` and when the finding has none), `text` (verbatim), `reason` (trimmed, non-empty), `by` (login), `by_id` (numeric id).
- Lock poll interval 30 s, stop after 15 min of no change (same as `OPERATOR_POLL_MS` / `OPERATOR_WAIT_MAX_MS`).
- No real video/Drive ids in fixtures.
- `site/` changes: `pytest -m smoke` passes and the pane is opened in a browser (`python -m tools.serve_auth_local`) before done.

## Review Focus

1. A `meta.yaml` with a `subtitle_omit:` or other block *after* a `source_check:` block — the edit must stop at the next top-level key, leaving it byte-identical. → Task 2 test `keeps_a_following_top_level_block`.
2. A finding text with YAML-hostile characters (`: `, `#`, quotes, `…`, leading `-`, Cyrillic) — must round-trip through PyYAML to the same string. → Task 2 cross-check fixture set.
3. The user types a comment, then the report refreshes (poll) — the typed comment and selection must survive the re-render. → Task 5 e2e `comment_survives_repaint`.
4. Reload while a PR is open, on a device that never sent it — the talk is locked and the package's findings are marked, recovered from the PR's diff. → Task 4 test `inflight_findings_from_pr_meta` + Task 5 e2e `locked_after_reload`.
5. Clicking into the checkbox or comment field must not seek the player. → Task 5 e2e `typing_does_not_seek`.

---

### Task 1: Checker reports who accepted and every accepting declaration

**Files:**
- Modify: `tools/source_check.py` (`Finding`, `_Declaration`, `_declarations`, `_accept_declared`)
- Modify: `tools/source_report.py` (Markdown line for a declared finding, ~line 192)
- Test: `tests/test_source_check.py`, `tests/test_source_report.py`

**Interfaces:**
- Produces (JSON per finding, via `dataclasses.asdict`): `accepted: str|null` (unchanged), `accepted_by: {"login": str|null, "id": int|null} | null`, `accepted_declarations: [{"kind": str, "video": str|null, "text": str}]` (empty list when not accepted).

- [ ] **Step 1: Failing tests** in `tests/test_source_check.py`, built like the existing declaration tests there:
  - `test_declaration_author_reaches_the_finding`: declaration with `by: tester`, `by_id: 42` → finding `.accepted_by == {"login": "tester", "id": 42}`.
  - `test_declaration_without_author_is_still_honoured`: no `by`/`by_id` → `.accepted == reason`, `.accepted_by is None`.
  - `test_every_accepting_declaration_is_listed`: two declarations whose texts are both contained in one finding's text → `.accepted_declarations` has both, in declaration order, each `{"kind", "video", "text"}`; `.accepted` is the first one's reason.
  - `test_unaccepted_finding_lists_no_declarations`: `.accepted_declarations == []`.
  In `tests/test_source_report.py`: `test_declared_finding_names_its_author` — Markdown line ends with `declared: {reason} (by tester)`; without author unchanged.
- [ ] **Step 2:** `pytest tests/test_source_check.py tests/test_source_report.py -q` → the new tests FAIL (attribute/key missing).
- [ ] **Step 3:** Add `accepted_by: dict | None = None` and `accepted_declarations: list = field(default_factory=list)` to `Finding` (keep it frozen; use a tuple of dicts if `replace` with a list trips hashing — JSON output must still be a list). `_Declaration` gains `by: str | None`, `by_id: int | None` (non-int `by_id` → None). `_accept_declared` fills all three from the accepting declarations. Report Markdown appends ` (by {login})` when known.
- [ ] **Step 4:** Same pytest command → PASS; also `pytest tests/test_source_check_workflow.py -q` (schema consumers) → PASS.
- [ ] **Step 5:** Commit `Source check: carry who accepted a finding and every accepting declaration`.

### Task 2: `meta.yaml` package edit (`site/js/source_accept_yaml.js`)

**Files:**
- Create: `site/js/source_accept_yaml.js`
- Test: `tests/test_source_accept_yaml.js`, `tests/test_source_accept_yaml_pyyaml.py`

**Interfaces:**
- Produces:
  - `sourceAcceptDeclaration(row, comment, user) -> {kind, video?, text, reason, by, by_id}` — `row` is a `_findingRow` object (Task 3/5 pass it); omits `video` for `not_in_video` or null video.
  - `applySourceAcceptPackage(metaText: string, pkg: {accept: Declaration[], revoke: {kind, video|null, text}[]}) -> string` — throws `Error` with `.code = 'source_accept_yaml'` when the existing `source_check:` block is not a mapping whose only key is `accept` holding a list of mappings.
  - `SOURCE_ACCEPT_KEYS = ['kind', 'video', 'text', 'reason', 'by', 'by_id']` (write order).

- [ ] **Step 1: Failing node tests** (`node --test tests/test_source_accept_yaml.js`):
  - `adds_a_block_to_a_file_without_one`: output = input (with exactly one trailing `\n` ensured) + `source_check:\n  accept:\n  - kind: not_in_video\n    text: "…"\n    reason: "…"\n    by: "tester"\n    by_id: 42\n`.
  - `appends_to_an_existing_list` and `keeps_hand_written_entries_as_they_were` (a hand entry without `by` stays; its formatting may be re-serialized — assert parsed equality via vendored js-yaml, `require('../site/js/vendor/js-yaml.min.js')`).
  - `removes_a_revoked_entry_matched_by_kind_video_text` (video null matches an entry without `video`).
  - `removing_the_last_entry_removes_the_block`.
  - `keeps_a_following_top_level_block` and `bytes_outside_the_block_are_identical`.
  - `refuses_an_unknown_block_shape` (`source_check: {accept: [...], other: 1}` and `source_check: []`) → throws with `.code === 'source_accept_yaml'`.
  - `strings_are_double_quoted_json` for `text`/`reason`/`by`.
  - `declaration_omits_video_for_not_in_video` / `declaration_keeps_video_for_not_in_subtitles` / `declaration_trims_reason`.
- [ ] **Step 2:** Run → FAIL (module missing).
- [ ] **Step 3:** Implement. Locate the block as the line matching `/^source_check:\s*$/` up to the next line matching `/^\S/` (or EOF); parse that slice with js-yaml (`jsyaml` global in the browser, `require` in node) to validate shape and read existing entries; re-serialize the whole block by hand with `JSON.stringify` for strings and plain ints for `by_id`, keys in `SOURCE_ACCEPT_KEYS` order, unknown keys of hand entries kept after them (values via `JSON.stringify`). New block appended at EOF when absent.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5: PyYAML cross-check** `tests/test_source_accept_yaml_pyyaml.py`: runs `node -e` on fixtures (texts with `: `, `#`, `"`, `'`, `…`, leading `- `, Cyrillic, 200-char cut) through `applySourceAcceptPackage`, loads the output with `yaml.safe_load`, asserts the `source_check.accept` entries equal the intended dicts and the rest of the document equals the input's. Then feeds one output through `tools.source_check._declarations` → no notes. Run `pytest tests/test_source_accept_yaml_pyyaml.py -q` → PASS (skip with reason if `node` is absent, as other node-bridged tests do).
- [ ] **Step 6:** Add `<script src="js/source_accept_yaml.js">` after js-yaml in `site/index.html`, add to `site/sw.js` precache; `node --test tests/test_*.js` and `pytest tests/test_spa_cache* -q` → PASS. Commit `SPA: edit a talk's source_check declarations in meta.yaml`.

### Task 3: Selection, drafts and lock state (`site/js/source_accept_state.js`)

**Files:**
- Create: `site/js/source_accept_state.js`
- Test: `tests/test_source_accept_state.js`

**Interfaces:**
- Consumes: rows from `sourceFindingsView` (`site/js/source_check_findings.js` `_findingRow`, extended in Task 5 with `acceptedBy`, `acceptedDeclarations`).
- Produces:
  - `sourceFindingKey(row) -> string` = `kind + '|' + (video||'') + '|' + (line||'') + '|' + text`.
  - `canAccept(row) -> {ok: bool, why: 'kind'|'short'|null}`; `canRevoke(row) -> bool` (accepted and `acceptedDeclarations.length > 0`).
  - `createAcceptDrafts(storage, talkId)` → `{get(key) -> {selected, comment}, set(key, patch), fillEmpty(keys, comment) -> number filled, prune(view) , all()}`; storage key `sy_source_accept_' + talkId`; `prune` drops drafts whose finding is now accepted (for accepts) or no longer accepted (for revokes) or absent from the view.
  - `buildAcceptPackage(view, drafts, user, lockedKeys) -> {accept: Declaration[], revoke: Ref[], keys: string[], missingComment: string[], reopens: row[]}` — `reopens`: other accepted rows sharing any revoked declaration.
  - `acceptLockState(input) -> {state, pr?, run?}` with `input = {openPr, lastPr, reportMetaSha, mergedMetaSha, run}` and `state ∈ 'free'|'open'|'merged_waiting'|'check_fell'|'closed'`.

- [ ] **Step 1: Failing tests:**
  - `accept_offered_for_three_kinds_only` (`order`, `wording` → `why: 'kind'`); `accept_refused_under_three_words` (`why: 'short'`).
  - `fill_empty_never_overwrites_typed_comment`; `drafts_survive_a_new_instance_on_same_storage`; `prune_drops_a_draft_once_accepted`.
  - `package_needs_a_comment_per_acceptance` (→ `missingComment`), `revocation_needs_no_comment`, `locked_keys_are_left_out`, `package_lists_findings_that_would_reopen`.
  - lock: `open_pr_locks` → `'open'`; `merged_pr_waits_until_report_reads_its_meta` (`reportMetaSha !== mergedMetaSha` → `'merged_waiting'`; equal → `'free'`); `fallen_run_unlocks_while_waiting` (`run.state === 'failed'|'cancelled'` → `'check_fell'`); `closed_unmerged_unlocks` → `'closed'`; `no_pr_is_free`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement (pure; storage injected; `user = {login, id}`; declarations via `sourceAcceptDeclaration` from Task 2).
- [ ] **Step 4:** Run → PASS. Register script tag + sw precache. Commit `SPA: selection, comment drafts and lock state for accepting findings`.

### Task 4: GitHub calls (`site/js/source_accept_pr.js`)

**Files:**
- Create: `site/js/source_accept_pr.js`
- Test: `tests/test_source_accept_pr.js`

**Interfaces:**
- Consumes: `getFileContent`, `submitFilesPr`, `closePull`, `deleteRef`, `makeBranchName` (`site/js/github_api.js`); `applySourceAcceptPackage` (Task 2).
- Produces:
  - `findSourceAcceptPrs(api, token, talkId, fetchImpl) -> Promise<{openPr: Pr|null, lastPr: Pr|null}>` — `Pr = {number, html_url, branch, state, merged, mergeCommitSha}`; lists `GET /pulls?state=all&sort=created&direction=desc&per_page=50`, keeps `head.ref` starting `source-accept/{talkId}--`.
  - `mergedMetaSha(api, token, talkId, commitSha, fetchImpl) -> Promise<string|null>` — blob sha of `talks/{talkId}/meta.yaml` at the commit (`GET /contents/...?ref=`).
  - `inflightKeysFromPr(api, token, talkId, pr, view, fetchImpl) -> Promise<string[]>` — reads `meta.yaml` at `pr.branch` and at `main`, diffs their `source_check.accept` entries, maps added entries to open rows and removed entries to accepted rows (by the same word-containment rule as the checker: entry text tokens contained in row text tokens, kind equal, video null or equal).
  - `sendSourceAcceptPackage(api, token, {talkId, title, pkg, user, onStep}, fetchImpl) -> Promise<{number, html_url, branch, autoMerge}>` — reads `meta.yaml` from `main` via `getFileContent`, applies the package, checks with js-yaml that everything outside `source_check` parses equal, then `submitFilesPr` with `autoMerge: 'SQUASH'`, commit/PR title `Source check: accept {a}, revoke {r} in {talkId}`, PR body listing each finding (kind, line, text, comment) and the line `Sent from the findings pane by @{login}`, plus the attribution footer used by other SPA PRs.
  - `cancelSourceAcceptPackage(api, token, pr, fetchImpl) -> Promise<void>` — `closePull` then `deleteRef(pr.branch)`.

- [ ] **Step 1: Failing tests** with a fake `fetchImpl` recording calls: `finds_only_this_talks_branches`; `open_pr_wins_over_older_merged`; `send_reads_main_then_opens_auto_merge_pr` (asserts PUT content decodes to the applied YAML, PR created, auto-merge requested `SQUASH`); `send_refuses_when_yaml_cannot_be_edited` (no branch created); `cancel_closes_then_deletes_branch`; `inflight_findings_from_pr_meta`; `merged_meta_sha_reads_at_commit`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Register script tag + sw precache. Commit `SPA: send, find and cancel a source-accept package PR`.

### Task 5: Pane UI, wiring, styleguide, e2e

**Files:**
- Modify: `site/js/source_check_findings.js` (`_findingRow`, `_findingHtml`, `_bodyHtml`, `renderSourceFindings`)
- Modify: `site/index.html` (findings mode block near `paintSourceFindings`, ~line 5366)
- Modify: `site/css/components.css` (`.src-finding*` block ~line 286), `site/styleguide.html` (findings section ~line 591 and its script ~line 1129), `site/js/i18n_strings.js`
- Modify: `ARCHITECTURE.md` (`### source-check.yml`: one paragraph on accepting from the SPA, pointing to the design doc)
- Test: `tests/test_source_check_findings.js`, `tests/test_spa_review_findings_e2e.py`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces: `_findingRow` adds `acceptedBy: {login,id}|null`, `acceptedDeclarations: array`. `renderSourceFindings(view, o)` accepts optional `o.accept = {drafts, lock, lockedKeys, canWrite, sending}`; without it the HTML is byte-identical to today (non-writers see no change).

- [ ] **Step 1: Failing node tests** in `tests/test_source_check_findings.js`:
  - `without_accept_options_html_is_unchanged` (snapshot of current output for the existing fixture).
  - `accepted_row_names_its_author` (`прийняв @tester` / `accepted by @tester`; nothing when `acceptedBy` null).
  - `writer_sees_a_checkbox_per_eligible_row_and_none_for_order_or_short` (disabled checkbox with title for `short`; no checkbox for `order`/`wording`).
  - `selected_row_shows_its_comment_field_with_the_draft`.
  - `checkbox_and_comment_live_outside_the_seek_button` (no `<input>`/`<textarea>` inside `<button>`).
  - `action_bar_counts_selection_and_disables_send_when_a_comment_is_missing_or_locked`.
  - `lock_banner_per_state` (`open` → PR link + cancel button; `merged_waiting`; `check_fell` → run link; `closed` → PR link).
  - `inflight_rows_are_disabled_and_marked`.
  - `reopen_warning_lists_other_findings`.
- [ ] **Step 2:** `node --test tests/test_source_check_findings.js` → FAIL.
- [ ] **Step 3:** Implement rendering. Row for a writer: `<li class="src-finding-item">` = checkbox label + the existing `.src-finding` (button or div, unchanged) + `<textarea class="src-finding__comment">` when selected. Action bar `.src-accept-bar` (sticky bottom, `.btn btn--primary btn--sm` for send, `.btn btn--ghost btn--sm` for cancel), banner `.src-accept-lock`. Tokens only. New i18n keys under `src_accept.*` (uk + en): select label, comment placeholder, fill-all placeholder, send `Надіслати ({n})`, sending steps (reuse pending-action step labels), lock texts per state, cancel, short/kind tooltips, accepted-by, reopen warning.
- [ ] **Step 4:** Node tests → PASS.
- [ ] **Step 5: Wire `site/index.html`:** `reviewState.accept`; on `openSourceFindings` for `ghWriteUser()` load drafts and `findSourceAcceptPrs` → `mergedMetaSha` (for `lastPr.merged`) → `acceptLockState` (run from `sourceCheckRunNow`) → `inflightKeysFromPr` when locked; delegated `change`/`input` handlers on `#review-findings` update drafts and repaint only the bar (never the textarea being typed in); the existing click→seek handler ignores clicks inside `.src-finding-item` inputs; send via `createActionLock().run('source-accept', …)` + `withBusyButton`; cancel via `cancelSourceAcceptPackage` behind a confirm-less two-click button (no `confirm()`); poll every `OPERATOR_POLL_MS` while state ∈ {open, merged_waiting}, refetching the report and PRs, stopping after `OPERATOR_WAIT_MAX_MS` without change; `prune` drafts after each report load.
- [ ] **Step 6: Failing e2e** in `tests/test_spa_review_findings_e2e.py` (sign in with `sign_in_as_writer` from `tests/test_preview_spa.py`, extended to set `id`; route GitHub API calls as `tests/test_spa_edit_sync_e2e.py` does): `non_writer_sees_no_controls`; `select_fill_send_opens_one_pr_and_locks`; `typing_does_not_seek`; `comment_survives_repaint`; `locked_after_reload` (open PR routed, no local record); `cancel_unlocks_and_keeps_comments`; `send_disabled_while_locked`. Run `pytest tests/test_spa_review_findings_e2e.py -q` → FAIL, then PASS after Step 5 fixes.
- [ ] **Step 7: Styleguide:** extend `#sg-src-findings` demo with `o.accept` (one selected row with comment, one accepted with author) plus a static `.src-accept-bar` and each `.src-accept-lock` state; `pytest tests/test_styleguide* tests/test_spa_theme_tokens.py -q` → PASS.
- [ ] **Step 8: Full local gates:** `node --test tests/test_*.js`; `pytest tests/ -m "not e2e" -q`; `pytest -m smoke`; `pytest tests/test_spa_review_findings_e2e.py -q`. All PASS.
- [ ] **Step 9: Browser check:** `python -m tools.serve_auth_local` on :8000 + worker from the primary checkout; open `?repo=sy-tools/sy-subtitles#/review/1986-07-12_What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right/findings`; screenshot light/dark, desktop/phone width: controls, bar, a typed comment. Do **not** press Send against the real repo without the owner's go-ahead.
- [ ] **Step 10:** ARCHITECTURE.md paragraph; commit `SPA: accept and revoke source check findings from the findings pane`.
