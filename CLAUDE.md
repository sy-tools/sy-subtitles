# SY Subtitles – Claude Code Instructions

> **What belongs in this file.** It is read at the start of every session, which
> makes a stale line here worse than a stale line anywhere else: it arrives as an
> instruction, and nobody thinks to check an instruction against a source.
>
> So it carries only what the code does **not** own — rules, decisions, and the
> reason a mechanism has the shape it has — plus a bare index of what exists, so
> a session knows what to reach for. It does **not** carry CLI signatures, flag
> lists, token names or measurements: those have a source (`--help`, `tokens.css`,
> the styleguide, the workflow files) that cannot go stale, and a second copy here
> only drifts from it. Both indexes are held in lockstep with the repo by
> `tests/test_claude_md_lockstep.py`, which also refuses a flag list.
>
> Adding detail that the code already owns is not an improvement — it is the
> thing this file was rewritten to stop doing.

## Role

You are an experienced, devoted, practicing Sahaja Yogi and a professional translator.
You have deep knowledge of the subtle system, Sahaja Yoga terminology, and Shri Mataji's teachings.
You translate with devotion, precision, and respect for the sacred meaning of the words.

## Project

Ukrainian subtitle translation for Sahaja Yoga lectures from amruta.org.
Source language: English. Target language: Ukrainian.

## Workflow

### Full Pipeline (transcript-based, via `subtitle-pipeline.yml`)

1. Download talk: `python -m tools.download --url "https://www.amruta.org/..."`
2. Push source files (`meta.yaml`, `transcript_en.txt`, `en.srt`)
3. Trigger pipeline: `gh workflow run subtitle-pipeline.yml -f talk_id={date}_{slug}`
   Optional inputs: `model=claude-opus-5-6|claude-opus-5-5|claude-fable-5-2|claude-sonnet-5`
   (default `claude-opus-5-6`), `build_model=...` (build-step-only override,
   default `same-as-model`), `oauth_token=default|EXTRA` (Claude account:
   value `X` → secret `CLAUDE_CODE_OAUTH_TOKEN_X`; missing/empty named secret
   FAILS the run — no silent fallback to the default account),
   `timing_source=auto|whisper|en-srt` (default `auto` — en-srt if present,
   else whisper), `dry_run=true` (replay snapshots via `tools.fake_llm`,
   no commit).
4. Pipeline runs automatically:
   - **Whisper**: speech detection → `whisper.json` (word-level timestamps)
   - **Translate**: Claude agent translates EN → UK → `transcript_uk.txt`
   - **Review**: 2+1 review (Reviewer L + Reviewer S + Critic)
   - **Build**: single-pass Claude builder agent writes `timecodes.txt` (`#N | start | end`
     per block); Python merges with `uk_blocks.json` in memory → `final/uk.srt`
   - **Validate**: structural checks (text, CPL, CPS, overlaps, gaps)
   - **Commit**: pushes all results back to repo

### Other Workflows

`ARCHITECTURE.md` describes each one; this is only the index of what exists,
kept in lockstep with `.github/workflows/` by `tests/test_claude_md_lockstep.py`.

<!-- workflow-index:start -->
- `subtitle-pipeline.yml` — the full talk pipeline (above)
- `sync-subtitles.yml` — sync edits across transcript and SRTs on a PR
- `whisper.yml` — reusable speech detection
- `ci.yml` — lint + tests + `gate`
- `burn-subtitles.yml` — burn subtitles into a video, dispatched from the SPA
- `deploy-pages.yml` — publish the SPA
- `deploy-worker.yml` — publish the OAuth worker to Cloudflare
- `glossary-release.yml` — cut a glossary release
- `sync-review-status.yml` — GitHub issue labels → `review-status.json` on the `state` branch
- `source-check.yml` — EN source check on every change of its inputs → `source-check/` on the `state` branch
- `new-talk.yml` — bootstrap a talk from an add-talk PR
- `pipeline-matrix-dryrun.yml` — replay the pipeline against snapshots
- `golden-talks.yml` — full-corpus pytest, on demand
- `talk-operator.yml` — operator issue lifecycle: QA, Amruta package, delivery record
- `wordlist-refresh.yml` — rebuild the typo-hint wordlist on `main` after talks land
- `webkit-macos.yml` — the phone and desktop browser tests in WebKit on macOS, nightly and advisory (never a PR check)
- `look-compare.yml` — every SPA screen before and after a pull request, side by side; advisory
<!-- workflow-index:end -->

`ci.yml`'s **`gate`** job is the ONE required check on `main`. It is always
reported — hence no `paths:` filter on the trigger; the path list lives in the
`changes` job instead, and every lane reads it from there. A check that a
`paths:` filter can skip never reports, and a PR then waits forever on something
that will not come.

## Local Setup

```bash
pip install -r requirements.txt
pip install -r requirements-dev.txt                  # for tests
python -m pytest tests/                              # run Python tests
python -m pytest tests/ -m "not e2e"                 # fast lane (skip browser E2E)
python -m pytest tests/test_offset_srt.py -k detect  # run a single test
python -m pytest tests/ --cov=tools --cov-report=term-missing  # coverage
GOLDEN_TALKS_SCOPE=all pytest tests/test_golden_talks.py  # full-corpus golden
node --test tests/test_*.js                          # run JS (SPA) tests
pytest -m smoke                                      # SPA boot smoke (~8s, needs chromium)
```

**Any change under `site/` MUST pass `pytest -m smoke` AND be opened in a browser
before it's "done".** The unit lanes only grep strings out of `index.html`/`*.js`/
`*.css` — they go green even when the SPA renders a blank page (boot throws, or an
unlinked/404 stylesheet). The boot smoke (`tests/test_spa_boot_smoke.py`) loads the
app and asserts it boots, renders, and is styled. Off GitHub Pages the app needs
`?repo=owner/name` (e.g. `localhost:8000/?repo=sy-tools/sy-subtitles`) or it shows a
deliberate blank page.

**The SPA carries a Content-Security-Policy**, a `<meta>` in `site/index.html`
(Pages sets no headers). A host the page newly loads from or connects to goes
into it in the same change: production cannot report a violation, so a browser
test failing on one (`tests/e2e_csp.py`) is the only place it is heard. A new
script or stylesheet also gets its `<link rel="preload">` there, because a
policy `<meta>` switches Chromium's preload scanner off.

**To open it, use `python -m tools.serve_auth_local`**, not a bare
`http.server` — the latter serves the files but injects none of the runtime
hooks, so nothing behind sign-in can be exercised. Its `--burn-ref` points a
render at a branch's `burn-subtitles.yml`, which is how a workflow change is
tried out before it reaches the default branch.

**Sign-in also needs the Worker, and the port is not free to choose:**
`cd workers/oauth-exchange && npx wrangler dev` (:8787) alongside the SPA on
**:8000** — that exact origin is what the App's callback URLs and the Worker's
`ALLOWED_ORIGINS` allow, so any other port cannot complete the round trip.
`.dev.vars` holds the App secret and is gitignored, so a **worktree does not
have one**: run the Worker from the primary checkout rather than copying the
secret across.

See `TESTING.md` for the full guide: markers, golden corpus, property tests,
snapshots, and the real-network gates (`SY_E2E_REAL_VIMEO` and
`SY_E2E_REAL_YOUTUBE`, both on by default).

## Development (TDD required)

**Work test-first. No production code without a failing test first.**
This applies to every feature, bug fix, and behaviour change — Python tools
*and* the `site/index.html` SPA.

Red → Green → Refactor:
1. **RED** — write one minimal test for the desired behaviour, run it, and
   *watch it fail for the right reason* (feature missing / bug reproduced).
2. **GREEN** — write the minimal code to make it pass.
3. **REFACTOR** — clean up while keeping tests green.

For bug fixes: first write a test that reproduces the bug (it must fail), then
fix. The test proves the fix and guards against regression.

SPA logic lives in `site/js/*.js` modules (exercised by `node --test`) and is
loaded into `site/index.html` as plain `<script src="js/…">` tags — a **single
source, no inline copy**: the very same files are `require`d by the Node test
suite, so browser and tests can never drift (a deploy only strips them, see
`tools/shrink_site/` below). Add the testable logic to the module, test it
there, then wire it into the SPA — see
`site/js/preview_state.js` / `site/js/add_talk_data.js` for the pattern.

### Design System (SPA)

The SPA's look is a formal token/component system. **Build new UI from it; don't
re-invent values.** Open **`site/styleguide.html`** first — it's the live catalog
(rendered by the same CSS, so it can't drift).

- **Where it lives:** `site/css/tokens.css` = the contract (palette, type, scales);
  `site/css/components.css` = component rules built on those tokens (loaded after).
  Index links both; the boot smoke + shell-version + SW precache track them.
- **Idiom — style via `var(--token)`, never a raw hex or magic number.** A palette
  value belongs in `tokens.css` for *both* themes; `components.css` must define no
  palette (guarded by `test_spa_cache.js`).
- **What the tokens ARE: read `tokens.css`, or open the styleguide.** Both are
  short, both are the truth. This file used to copy the token names out, and the
  copy silently fell three tokens behind the app — which is the worst way for
  this particular list to be wrong, since the idiom above says a value not in the
  palette does not exist. So it is not copied here any more.
  The two exceptions worth knowing without looking: `--overlay-bg` and
  `--player-letterbox` are functional scrims, deliberately exempt from the
  styleguide swatch guard. Every other colour token needs a swatch.
- **Two themes:** warm-paper *light* (the default `:root`) and walnut *dark*
  (`@media (prefers-color-scheme: dark)` **and** `[data-theme="dark"]`), toggled via
  the `data-theme` attribute. They stay consistent across all six OS×toggle states —
  no cross-theme leaks — enforced by **`tests/test_spa_theme_tokens.py`** (computed
  styles). When you add or change a palette token, set it in the light `:root` AND
  both dark blocks, then update that guard's `LIGHT`/`DARK` maps.
- **Ship the catalog entry — same change, no exceptions.** Any NEW component
  (a reusable class/pattern) OR palette token MUST land in `site/styleguide.html`
  in the same change: a component → a live example section rendered by the real
  CSS (and, for icon components, generated from the real JS so it can't drift —
  see the `.sync-cloud` "Sync status" section); a colour token → a swatch. The
  catalog is the contract, not an afterthought — an undocumented colour token
  fails **`tests/test_styleguide_palette_coverage.py`**. If you catch yourself
  wiring UI straight into `index.html` without a styleguide entry, stop and add it.
- **Buttons:** `<button class="btn btn--primary btn--sm">` — variants
  `--primary/issue/danger/ghost`, sizes `--sm/--lg`, with hover/active/disabled/
  focus-visible built in. Use `.btn` for new actions.
- **A11y:** keep body/label text ≥ WCAG AA on `--bg`; the faint `--fg5/--fg6` are
  already tuned to pass. Every interactive element inherits the global focus ring.

## Language Rules

See `glossary/AGENTS.md` for the canonical deity-pronoun, orthography,
and transliteration rules.

### SRT Format
- Single-line mode (no manual line breaks in subtitle text)
- UTF-8 with optional BOM
- Block numbering sequential from 1

## Review Process

Use the 2+1 agent language review (see `templates/language_review_template.md`):
- **Reviewer L**: Language (Orthography + Grammar + Punctuation)
- **Reviewer S**: SY Domain (Capitalization + Terminology + Consistency)
- **Critic**: Filter corrections, remove false positives

## Adding a New Talk

End-to-end commands are in `README.md`. Quick reference:

```bash
python -m tools.download --url "https://www.amruta.org/..."
git add talks/{date}_{slug}/ && git commit -m "Add {title}" && git push
gh workflow run subtitle-pipeline.yml -f talk_id={date}_{slug}
```

If Vimeo returns 401: `--what text` first, then `--what srt`. That applies to
Vimeo videos only. A YouTube video gets no SRT from `tools.download` at all:
its EN captions are fetched by `new-talk.yml` and again by the pipeline (see
`amruta_captions` below), so their absence after a download is not a failure.

## Tools

Every CLI is `python -m tools.<name>`; **`--help` is the reference** for its
arguments, and it cannot go stale because argparse builds it from the parser the
command actually runs. `ls tools/` is the full inventory. What follows is not
that reference — it is the index of what exists and the handful of decisions
that live nowhere else.

<!-- tool-index:start -->
**Talks and media**
- `download` — fetch a talk from amruta.org. The folder is `{date}_{slug}` from
  `tools/talk_slug.py`, the same slug the SPA computes, so the two never
  disagree. Auth/cookie: `docs/amruta-auth.md`.
- `whisper_run` — speech detection, word-level timestamps.
- `video_media` — where a talk's video is downloaded from; whisper, burn and
  `local_whisper` all take their candidates from it (`download`'s own local
  fetch of a Vimeo video is the legacy exception). A YouTube video comes from its Drive
  mirrors (`media_refs`), the same file: YouTube refuses GitHub's runners, so
  CI never tries it and only a home machine falls back to YouTube itself.
- `local_whisper` — the whisper step on this machine, for videos Vimeo
  refuses to GitHub's runners (datacenter IPs) and YouTube videos with no
  Drive mirror that works. A committed `whisper.json` makes the pipeline skip
  whisper.
- `burn_subtitles` — burn subtitles into a video (SRT → ASS → ffmpeg+libass).
  Sizing is fractions of the video frame, the same fractions fullscreen draws
  on the displayed video's box — never pixels, never the screen. The font is
  one file, `site/fonts/`, which the fullscreen preview also loads: a system
  font would differ per device, and Georgia (what the preview used to fall
  back to) may not be served as a web font. Its second layout puts the text
  in a band BELOW the picture; there the fractions are of the output frame,
  as fullscreen's own below layout is laid out from the screen, and the
  picture is never upscaled to fill it.
- `derive_subtitle_font` — writes that font from the untouched PT Serif in
  `fonts-src/`. WebKit drops kerning across a space or a line-break point,
  which every other engine and the burn apply, so the derived face has none
  there; it is renamed because the OFL reserves the original's name. Rerun it
  after replacing the original — never edit the shipped file by hand. It also
  writes the face's advance widths for `balance_lines`, by the same rule.
- `balance_lines` — where a burned cue's lines break once wrapped. It has no
  logic of its own: it runs the page's `site/js/balance_lines.js` under node,
  so the burned video breaks a cue where fullscreen does because one file
  decides for both. **Do not write the Python twin**, and give it no fallback:
  a second implementation agrees only on the cases someone thought to pin,
  and a burn that quietly broke lines its own way is the defect this exists
  to prevent. So the burn needs node and stops without it.
- `text_export` — SRT → plain text.
- `amruta_captions` — `source/en.srt` for a YouTube video, from amruta's
  public `captions_zip` repository (a Vimeo video gets its own from Vimeo).
  That repository is filled daily, so "no captions yet" is an ordinary answer
  and never an error: `new-talk.yml` asks when the talk is added, the pipeline
  asks again before it resolves the timing source. The track is taken as
  published — it is amruta's curated one, and `final/en.srt` is where a
  correction goes.

**Building and timing subtitles**
- `build_map` — the deterministic build orchestrator: `prepare` → (LLM writes
  `timecodes.txt`) → `assemble`. The LLM never writes the SRT.
- `optimize_srt` — CPS/duration/gap optimisation.
- `align_uk` — align the Ukrainian transcript to English whisper timestamps.
- `snap_srt_to_whisper` — forced word-align an English SRT onto whisper.
- `offset_srt` — detect and apply a constant offset between two videos.
- `resync_srt` — carry a UK SRT from the primary timeline onto a secondary one.
- `build_secondary_srts` — build UK SRTs for a talk's DERIVED videos. Which
  videos those are comes from `meta.yaml` `sync:` via `video_roles`; independent
  and ignored videos are never built.
- `video_roles` — resolves a talk's sync roles. **The one interpreter of
  `meta.yaml` `sync:`** — read roles through it, never by parsing the file
  again. Roles and their meaning: `ARCHITECTURE.md` "Video sync roles".

**Syncing edits**
- `sync_transcript_to_srt` / `sync_srt_to_transcript` — one leg each, forward
  and reverse. The reverse leg needs the talk named (not just the transcript
  path) whenever the transcript is a copy staged away from its `meta.yaml`, or
  the talk's declared omissions cannot be found.
- `sync_pr` — the driver `sync-subtitles.yml` runs; leg order, baseline
  resolution and why a re-cut travels on its own leg: `ARCHITECTURE.md`
  "sync-subtitles.yml".

**Validation**
- `validate_subtitles` — structural checks. Timing source is whisper OR the EN
  SRT; **prefer the EN SRT** when the talk has one.
- `validate_artifacts` — artifact contracts at pipeline phase boundaries.
- `slice_coverage` — for a talk built as several slices of one transcript
  (independent parts, no single recording holding it all), which blocks no
  video claimed and which two did. Warn-only: the split is the builder's
  best effort and a person checks it.
- `slice_paragraphs` — which transcript paragraphs a slice speaks, recorded in
  its build manifest at build time. Edit-sync reads it instead of matching
  on-screen text, which short lines repeated across tapes defeat.
- `source_check` — whether a talk's English sources agree: the transcript, the
  EN SRT and whisper. It reports and never edits; a known difference is
  declared in the talk's `meta.yaml` under `source_check:`, naming the passage.
- `amruta_url` — one talk per amruta.org page. A page is its `YYYY/MM/DD/slug`,
  whatever dress the link wears (scheme, www, language segment, query, a
  sub-path after the slug). `new-talk.yml` fails an add-talk PR whose page
  already has a talk, and the add form refuses it first, through its JS twin
  `amrutaTalkKey` in `site/js/add_talk_data.js`. A talk is never added twice
  to get a different title or folder: the existing one is edited instead.
- `look_compare` — shoots every screen of the SPA before a change and after it
  and lays what differs side by side on one page: the check behind "this does
  not change the look". No picture is kept in the repo; both sides are shot on
  the spot. A new screen gets its line in `tools/look_screens.py`.

**Glossary and corpus**
- `glossary_check` — scan an EN transcript for glossary term candidates.
- `glossary_bench` — local stand for glossary PRs: runs the real translator
  agent (the CI prompt, model and flags) on curated cases under two glossary
  refs and reports term accuracy, context size and cost. LLM runs are local
  only; a rule-changing glossary PR carries its cases in
  `bench/glossary/cases.yaml`. Design: `docs/glossary-bench-design.md`.
- `fetch_transcripts` / `scrape_listing` — pull the EN+UK corpus and the talk
  listing from amruta.org.
- `extract_review` — pull SRT text out for language review.
- `text_normalize` — the repo's text-hygiene rules (invisible characters,
  line endings, Ukrainian typography), Python twin of
  `site/js/text_sanitize.js`. A pre-commit hook runs it, so it usually acts
  before you do.
- `build_wordlist` — rebuild `site/dict/words_uk.txt`, the list the SPA's typo
  hints check against. It holds only what the vendored hunspell dictionary
  MISSES — the transliterated SY vocabulary — gathered from every
  `transcript_uk.txt`, every `final/uk.srt` and the glossary. It is one
  sorted file shared by every talk, so a talk's PR never carries it — parallel
  pipeline PRs would conflict on it. `wordlist-refresh.yml` rebuilds it on
  `main` once talk or glossary changes land.
- `build_typo_dictionary.js` (run with node) — rebuild
  `site/dict/uk_UA.dawg`, the other half of what the typo hints check against,
  from the vendored hunspell files. Rerun it after replacing those. It also
  writes the file's version into the address the page asks at: a browser keeps
  the dictionary for good, and only another address brings it a new one.

**Video links and access**
- `vimeo_codec` — the codec for every video link in `meta.yaml`, both
  providers; the name is from when Vimeo was the only one. `video_ref` is what
  a viewer watches (Vimeo or YouTube), `media_refs` are a YouTube video's
  Drive copies for downloads. Neither is ever plaintext. This is
  **obfuscation, not secrecy**: the decoder ships inside the public SPA. What
  it buys is no harvestable ids, so the rule reaches past `meta.yaml` — **no
  real video or Drive id in anything pushed**: fixtures, docs, commit
  messages, logs. Providers, the fail-closed validator, why CI downloads from
  Drive and why Bunny is not used: `ARCHITECTURE.md` "Video providers".
- `mask_video_refs` — the one-time migration that replaced plaintext Vimeo
  links with `video_ref`. It knows Vimeo only; a new link is encoded with the
  codec.
- `passphrase_gate` — hashes the gate phrase for `deploy-pages.yml`. Twin of
  `site/js/passphrase_gate.js`; change one and you must change the other.
- `share_pages` — the static page a share link names, one per video with
  subtitles, written at deploy: a messenger's crawler reads its preview card
  from the page a URL names and runs no JavaScript. With it goes a copy of
  what the link shows, so a viewer waits for no answer of GitHub's API, which
  gives an address 60 an hour. Its token is `shareToken` in
  `site/js/share_link.js`; change one and you must change the other. What a
  link carries and why: `ARCHITECTURE.md` "Share links".
- `serve_auth_local` — serve the SPA locally with the auth hooks injected; see
  "Local Setup" above.

**Finalization (operator, delivery to Amruta)**
- `roles` — who the operator is, and who may spend Claude tokens (`llm:
  true`), from `roles.yaml`. Identity is the numeric GitHub id, never the
  login: a login can be renamed and re-registered.
- `amruta_package` — builds `talks/{id}/_for_Amruta/` (double-spaced
  transcripts, `{video_slug}_{lang}.srt`) and the Gmail compose link; also
  records a delivery in `meta.yaml`. Other languages ship only if edited
  after the talk's first subtitle build. E-mail addresses come from the
  `AMRUTA_EMAIL_TO` / `AMRUTA_EMAIL_CC` repo variables.
- `talk_operator` — drives a talk's `Operator:` issue (`op:*` labels) from
  talk adds, the pipeline's `Review:` step, translator sync-PR and issue
  events; run by `talk-operator.yml` and `subtitle-pipeline.yml`. Labels
  are the state; the bot sets `review:approved` itself when it closes
  `Review:`, because GITHUB_TOKEN changes fire no other workflow.

**Run by workflows, rarely by hand**
`builder_data`, `fake_llm`, `verify_snapshot`, `workflow_validation_cli`, and:
- `render_prompt` — fills an LLM step's prompt template for the workflow. Every
  LLM step's prompt is a file in `templates/`, not inline YAML, so a bench runs
  the exact prompt CI runs.
- `render_gate` — blocks until a detached burn encode passes a percentage. Each
  gate step in `burn-subtitles.yml` is one call, and a step *completing* is the
  only live progress channel the SPA has into a running job.
- `burn_clip` — the one reading of a burn's `clip` input: the input guard, the
  render and the span the gates measure all parse it here.
- `tools/shrink_site/` (run with node) — the site's code without what only its
  readers need, for the copy a deploy publishes; esbuild comes from the lock
  beside it. It rewrites in place: never run it on the `site/` you work in. CI's
  browser tests are served that copy too, so a script error there, as on the
  live site, points into a shrunk file; find it by running the test locally,
  where the source is served.
- `stamp_shell_assets` — deploy-time `?shell=<fingerprint of the file>` on the
  site's own css/, js/ and fonts. Pages caches every file for ten minutes under
  a URL that never changes, so without it a fresh index.html could run on the
  stylesheet and scripts a browser cached before the deploy. Per file, not per
  deploy, so that a browser downloads only what a deploy changed. It is the last
  step to touch the site: a file changed after it is not the one its name says.
- `visitor_list` — the talk list, written into the site at deploy: what a first
  visit opens on while GitHub is still to answer, and any visit when its API
  refuses (it answers an address 60 times an hour). Built by the page's own code
  under node, never by a second builder in Python. Also the names the list's
  search finds a talk by besides its card.
- `retime_snapshot` — carry a dry-run snapshot's timings onto a new block cut.
  Run it after changing `text_segmentation` or `subtitle_omit`, which move block
  boundaries; see `TESTING.md`.
- `llm_journal` — keeps each LLM step's full journal (`journal__*` artifacts).
  claude-code-action truncates the step log, so the journal is where to read
  what the agent did. Secrets are redacted: GitHub masks them in logs, never in
  artifacts.
<!-- tool-index:end -->

## Glossary

Sahaja Yoga term dictionaries live in `glossary/`:
- `terms_lookup.yaml` – EN → UK term dictionary; `context:` on the terms
  with variants or non-obvious translations
- `chakra_system.yaml` – full subtle system reference
- `subtitle_omit.yaml` – editorial remarks ("(сміх)") that stay in the
  transcript but never reach the screen. Talk-specific one-offs go in that
  talk's `meta.yaml` under `subtitle_omit:`. Applied in `load_transcript`, so
  the builder and `check_text_preservation` see the same text by construction.
  **Changing either list changes the block cut — re-time the dry-run snapshots
  (`tools.retime_snapshot`) and rebuild affected talks.**

See `glossary/AGENTS.md` for translator agent instructions (transliteration, capitalization rules).

## Architecture

See `ARCHITECTURE.md` at the project root for the full system architecture overview.

## Review Tracking

`review-status.json` tracks per-talk review state, rebuilt from GitHub issue
labels by `sync-review-status.yml`. **It lives only on the `state` branch** —
a data branch the workflow pushes to directly — and never on `main`: statuses
are derived data nobody reviews, and a bot PR plus a `gate` run per label
change was the price of keeping them next to the code. A checkout of `main`
has no copy; read a talk's status with
`git show origin/state:review-status.json`. Why the read and the push have the
shape they have: `ARCHITECTURE.md` "Where the statuses live".
