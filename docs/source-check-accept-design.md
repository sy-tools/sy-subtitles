# Accepting EN source check findings from the SPA — design

Status: approved by the owner 2026-12-07. Builds on `docs/en-source-check-design.md`.

## Intent

The EN source check (`tools/source_check.py`) flags passages where a talk's
English sources disagree. Some findings are legitimate differences, not
errors — e.g. 1986-07-12 Munich, line 6, `Public Porgram, day 2, Munich,
Germany, 12-07-1986`: an editorial heading from amruta that nobody speaks.
Today the only way to close such a finding is to hand-edit the talk's
`meta.yaml` (`source_check: accept:`) and open a PR. The owner wants to do it
from the findings pane of the review screen
(`#/review/{talk_id}/findings`): accept a finding with a comment, see who
accepted it, revoke it, and do many at once.

## Goals

- On the findings pane, a signed-in writer can **select** findings, give each a
  **comment**, and **send** the selection as **one package**.
- A package may hold **acceptances** (open findings) and **revocations**
  (accepted findings) together.
- Accepted findings are shown in their own section (already exists:
  "Оголошені відмінності (n)") with the **comment** and **who accepted**.
- While a package is processing, the user can keep selecting and commenting on
  other findings; the findings in the in-flight package are locked; a second
  package cannot be sent until the first finishes.

## Non-goals

- Editing an existing acceptance's comment in place (revoke + accept again).
- Accepting `wording` findings (not deciding; the checker refuses them).
- Cleaning up stale declarations (they keep appearing under "Notes" as today).
- Any change to what the checker considers a match, or to its verdict rules.

## Anti-goals

- **A blanket switch** (from the source-check design): every acceptance still
  names the content it accepts and carries a non-empty reason.
- **Two packages racing on one `meta.yaml`**: never two open packages for one
  talk.
- **A finding that looks accepted before it is**: the accepted section shows
  only what the published report says; an in-flight package is shown as
  in-flight, not as done.
- **Losing typed comments** to a reload, a failed PR, or a closed PR.
- **Damaging `meta.yaml`**: the edit touches only the `source_check:` block;
  every other byte of the file stays as it was.

## Constraints (decided earlier, not reopened here)

- Declarations live in the talk's `meta.yaml` and go through a PR
  (owner decision in `docs/en-source-check-design.md`).
- The owner chose **auto-merge**: one click → branch + commit + PR with
  auto-merge `SQUASH`, the same chain "Add talk" uses (`submitFilesPr` in
  `site/js/github_api.js`, `autoMerge: 'SQUASH'`). The commit is made with the
  user's own token, so `gate` and `source-check.yml` start by themselves (a
  `GITHUB_TOKEN` PR would start neither).
- The verdict is recomputed only by `source-check.yml` and published to the
  `state` branch; the SPA reads it from there (`state/source-check/{talk}.json`).
- Identity is the numeric GitHub id, never the login alone (`tools/roles.py`
  rule): logins can be renamed and re-registered.
- SPA rules from `CLAUDE.md`: logic in `site/js/*.js` modules tested by
  `node --test`; new UI from the design system with a styleguide entry; `site/`
  changes pass `pytest -m smoke` and are opened in a browser.

## Approaches considered

1. **SPA edits `meta.yaml` and opens the PR with the user's token** — chosen.
   Reuses the "Add talk" chain; author of the commit is the person, so "who
   accepted" is backed by GitHub; `gate` and `source-check` start on their
   own. Cost: a YAML edit in JS, contained by rewriting only the
   `source_check:` block and testing the result against PyYAML.
2. **SPA dispatches a workflow; Python edits the YAML; bot PR.** Safer YAML
   edit, but a `GITHUB_TOKEN` PR starts no `gate`/`source-check` (seen before:
   the dispatched-gate problem), so it would need the bot App. Longer, more
   fragile. Rejected.
3. **Keep acceptances on the `state` branch.** Contradicts the owner's
   "through git, in `meta.yaml`". Rejected.

## Design

### Data: the declaration gains who accepted

```yaml
source_check:
  accept:
  - kind: not_in_video
    video: What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right-Munich
    text: "Public Porgram, day 2, Munich, Germany, 12-07-1986"
    reason: "Editorial heading from amruta, not spoken"
    by: SlavaSubotskiy
    by_id: 12345678
```

- `by` (login, for display) and `by_id` (numeric id) are optional:
  hand-written declarations without them stay valid and show no author.
  **Display only, not verified** (owner, 2026-12-07): the proof of who
  accepted is the git history — the commit is made with the person's own
  token. No CI check compares `by_id` with the PR author.
- `video` follows the report's existing rule (`tools/source_report.py`
  `_declaration`): written when the finding names one, **except** for
  `not_in_video`, whose video is only where the passage was looked for (it can
  be null, and can move to another video when any video's sources change).
  The finding's `text` is written verbatim (a text cut at 200 chars with "…"
  still matches: matching is on words).
- `tools/source_check.py`: `_Declaration` reads `by`/`by_id`; `Finding`
  carries the accepting declarations alongside `accepted`. The JSON report
  gains `accepted_by` (`{login, id}` of the first accepting declaration, or
  null) and `accepted_declarations` (every declaration that accepts the
  finding, as `{kind, video, text}` — `video` null when the declaration names
  none). The Markdown report shows the author after the reason. Matching,
  minimum words, the reason requirement and the verdict are unchanged.

### Which findings can be selected

- **Accept:** open findings of kind `not_in_video`, `not_in_transcript`,
  `not_in_subtitles` whose text has at least `MIN_DECLARED_WORDS` (3) words —
  a shorter one cannot be named by a declaration, so its checkbox is disabled
  with a tooltip saying why. **`order` findings get no Accept** (owner,
  2026-12-07): an order finding is a transcript to put right, and its text
  starts with line numbers, so a declaration of it would go stale on the first
  edit above it.
- **Revoke:** accepted findings whose `accepted_declarations` is present.
  Revoking a finding removes **every** declaration that accepts it (a
  declaration matches by words contained in the finding's text, so one
  finding can be accepted by several, and one declaration can accept several
  findings). Before sending, the package summary lists any other finding of
  the report that would reopen because it shares a removed declaration.
- The comment is required for an acceptance (the checker ignores a
  declaration with no reason); a revocation needs no comment.

### The pane

```
Потребують уваги: 2
☐ [Немає у відео] Рядок 6 · 22:05
   Public Porgram, day 2, Munich, Germany, 12-07-1986
   Коментар: [шапка з amruta, не звучить______________]
☐ [Немає у відео] Рядок 41 · 1:02:10   …

Оголошені відмінності (1)
☐ [Немає у відео] Рядок 3 · …
   оголошено: тест · прийняв @login          ← revoke checkbox

──────────── sticky action bar (only when something is selected) ────────────
[Один коментар для вибраних…]  [Надіслати (2)]
⏳ Обробляється PR #2210 · 2 знахідки        ← while a package is in flight
```

- Selecting a finding reveals its comment field. The bar's "one comment for
  all selected" fills **empty** comment fields of selected acceptances only;
  typed comments are never overwritten.
- "Надіслати (N)" is disabled while any selected acceptance has an empty
  comment, or while a package is in flight for this talk.
- The finding row's existing seek-on-click stays; the checkbox and comment
  field must not trigger the seek.
- Only for a signed-in writer (`ghWriteUser()`); everyone else sees the pane as
  today.

### Sending a package

1. Read the talk's current `meta.yaml` from `main` (contents API, not the
   tree cache — the file may have changed since the page loaded).
2. Apply the package to the text (pure function in a new module, e.g.
   `site/js/source_accept.js`): append the acceptances to
   `source_check.accept`, remove the revoked entries (matched by `kind`,
   `video`, `text` from `accepted_declarations`), creating or removing the `source_check:` block as needed.
   The function locates the top-level `source_check:` block and rewrites only
   it; strings are written double-quoted (JSON escaping is valid YAML) so no
   text can break the file. A file whose `source_check:` block it cannot
   understand is refused with a message, never guessed at. The result is
   parsed with the vendored js-yaml before the PR is opened, and must equal
   the original structure with only the intended `source_check` change.
3. `submitFilesPr` with branch `makeBranchName('source-accept/' + talkId,
   login)`, commit/PR title naming the talk and counts, PR body listing each
   finding and comment, `autoMerge: 'SQUASH'`.

### In flight and done

The talk is **locked** (no second package can be sent) from the moment a
package is sent until it is finished or abandoned. Everything is derived from
GitHub on every pane load, so it survives a reload and another device.

- **PR open** — an open PR from a branch starting `source-accept/{talkId}--`.
  Locked, whatever the PR's checks say. The banner links the PR and offers
  **"Скасувати пакет"**: it closes the PR and deletes its branch
  (`closePull` + `deleteRef`), which unlocks the talk and returns the
  package's findings to editable with their comments. This is the way out of a
  PR that cannot merge (auto-merge refused, red `gate`, a conflict with
  another `meta.yaml` edit) — there is no automatic unlock while a PR is open,
  so two packages never race on one `meta.yaml` (owner, 2026-12-07).
- **Merged, waiting for the check** — the newest `source-accept/{talkId}--`
  PR has merged and the published report was not computed from the merged
  `meta.yaml` yet: the report's `inputs['talks/{id}/meta.yaml']` differs from
  the `meta.yaml` blob at the PR's merge commit (compare against the merge
  commit, not the tree cache, which can lag). Locked; banner "чекаємо
  перерахунку перевірки".
- **Check fell** — while waiting, the newest `source-check.yml` run failed or
  was cancelled (`sourceCheckRun` already tells this). Unlocked, with a
  message "перевірка не перерахувалась" linking the run (owner, 2026-12-07):
  a fallen run must not lock the talk forever.
- **Done** — the report was computed from the merged `meta.yaml`. Unlocked;
  the pane re-renders from the report: accepted findings now sit in the
  accepted section with comment and author. Nothing is shown as accepted on
  the client's word.
- **Closed without merge** (by anyone) — unlocked, findings editable with
  their comments, the PR linked.
- The findings of the in-flight package are locked (checkbox and comment
  disabled, marked "надсилається · PR #N"). They are recovered from the
  package recorded locally when sent, or, on another device, from the PR's
  `meta.yaml` diff.
- The pane polls while locked (30 s, as the operator stage does, with a cap).

### Comment drafts

Typed comments and selection are kept in `localStorage` per talk and finding
(key built from kind + video + line + text), restored on reload, and dropped
for a finding once the report shows it accepted.

### i18n, design system

All new strings in `site/js/i18n_strings.js` (uk + en). New components (row
checkbox + comment field, sticky action bar, in-flight banner) built from
`tokens.css`/`components.css` (`.btn`), each with a `site/styleguide.html`
entry in the same change.

### Tests

- Python: declaration with `by`/`by_id` passes through to JSON and Markdown;
  without them stays valid; `accepted_declarations` lists every accepting declaration.
- JS (`node --test`): the YAML block edit — add to a file with no block, add to
  an existing list, remove one, remove the last (block goes away), refuse an
  unknown block shape, byte-identical outside the block; selection/comment
  state machine (lock, send disabled, failure unlock, drafts survive).
- A cross-check that the JS output parses under PyYAML to the intended
  structure (run from pytest on fixtures the JS test writes, or the reverse).
- Boot smoke + e2e for select → fill → send (GitHub calls stubbed) → locked →
  done.

## Who can use it

Any signed-in writer (`ghWriteUser()`), as chosen with approach A — not
operator-only.

## Left to the builder

Module split, exact key for drafts, how the in-flight package's findings are
recovered (PR diff vs local record), PR title/body wording, polling details,
the exact place of the "who accepted" text in the row.
