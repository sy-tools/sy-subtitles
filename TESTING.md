# Testing Guide

How the test suite is organised and how to run the parts you need. The
project is **test-first** (see `CLAUDE.md` → Development) — every behaviour
change starts with a failing test.

## Layout

| Suite | Runner | Files | What it covers |
|-------|--------|-------|----------------|
| Python | `pytest` | `tests/test_*.py` | `tools/*` — pipeline logic, validation, sync, build |
| JavaScript | `node --test` | `tests/test_*.js` | `site/js/*` — SPA parsing/state, XSS guards, bookmarklet |

Shared Python fixtures live in `tests/conftest.py`; data fixtures in
`tests/fixtures/` (sample SRT/whisper/transcripts, parsed-HTML vectors,
`pipeline_snapshots/`).

## Running

```bash
# Everything (Python, parallel)
pytest tests/ -n auto

# JavaScript
node --test tests/test_*.js

# A single file / test
pytest tests/test_optimize.py
pytest tests/test_offset_srt.py -k detect
```

### Markers (run subsets)

Markers are registered in `pyproject.toml`. The big lever is `e2e`, which
tags the Playwright/browser tests (~410 of them):

```bash
# Fast lane — skip browser E2E (no chromium needed)
pytest tests/ -n auto -m "not e2e"

# Only the browser E2E
pytest tests/ -n auto -m e2e

# The phone tests as an iPhone (WebKit) or a Pixel (Chromium)
SY_E2E_DEVICE=iphone pytest tests/ -n auto -m mobile

# Boot smoke — the ~2s gate that proves the SPA actually boots+renders+styles
pytest -m smoke
```

| Marker | Meaning |
|--------|---------|
| `e2e` | Browser/Playwright tests — slow, need `playwright install chromium` (and `firefox`, `webkit`). CI runs them in all three engines (WebKit stands in for every browser on an iPhone); locally `SY_E2E_BROWSER=firefox` or `=webkit` picks the engine (default `chromium`). `webkit-macos.yml` also runs the set nightly in WebKit on macOS, advisory and outside `gate`. |
| `mobile` | Browser tests whose assertions hold on a phone (touch, a portrait or sideways screen, the phone header). CI's `test-e2e-mobile` lane runs them alone as an iPhone in WebKit (`webkit-mobile`) and a Pixel in Chromium (`chromium-mobile`), so the Chromium and WebKit desktop lanes leave them out (`-m "e2e and not mobile"`); Firefox has no phone lane, so its desktop lane runs them too. Locally `SY_E2E_DEVICE=iphone` or `=pixel` with `-m mobile` (the engine follows the phone; desktop tests are skipped). A defect a phone shows goes in `MOBILE_APP_DEFECTS` (`tests/conftest.py`), strict, like the WebKit ones. Mark only what a phone can do: no hover, no keyboard, no desktop-sized window. The same iPhone set also runs nightly on macOS in `webkit-macos.yml`, advisory and outside `gate`; dispatch it with `lanes`/`select`/`rounds` to measure a WebKit flake there. |
| `smoke` | Fast boot smoke (`tests/test_spa_boot_smoke.py`) — also tagged `e2e`. See below. |
| `integration` | Multi-component / subprocess tests (e.g. dry-run matrix). |
| `golden` | Regression over shipped talk corpora. |
| `slow` | Wall-clock heavy (>1s). |
| `flaky` | Retried via `pytest-rerunfailures` (browser timing under `-n auto`). |

### Boot smoke — "green tests" must mean "the site works"

The unit lanes (`node --test`, `pytest -m "not e2e"`) only grep strings out of
`index.html` / `*.js` / `*.css`; the ~320 render-level e2e tests are skipped by the
fast lane. So a change can leave the SPA a **blank page** (boot throws, or an
unlinked/404 stylesheet) while every test a developer runs still passes — this
actually happened during the CSS-externalization work.

`tests/test_spa_boot_smoke.py` closes that gap: it loads the app the way it runs
(mocked GitHub, empty repo tree — deterministic, offline) and asserts it **boots**
(index view renders), is **styled** (the stylesheet applied), and threw **nothing**
uncaught. It is tagged both `e2e` (so `-m "not e2e"` stays chromium-free) and
`smoke` (so `pytest -m smoke` is a ~2s gate). **Run `pytest -m smoke` for any
change under `site/` — and actually open the page** (`?repo=owner/name` off
GitHub Pages, e.g. `localhost:8000/?repo=sy-tools/sy-subtitles`); a green unit
suite alone does not prove the app renders. Open it with
`python -m tools.serve_auth_local`, never a bare `http.server`: only the former
injects the auth hooks, and only port 8000 can complete a sign-in (see
CLAUDE.md "Local Setup").

### CI's browsers get the shrunk site

A deploy publishes the site with its code shrunk (`tools/shrink_site`), and the
browser lanes of `ci.yml` test that copy: `SY_E2E_SITE` names the folder the tests
serve. Without it, so locally and in the nightly `webkit-macos.yml`, they serve
`site/` itself. To run a test on a copy like CI's:

```bash
npm ci --ignore-scripts --prefix tools/shrink_site
cp -R site /tmp/shrunk && node tools/shrink_site/shrink.js /tmp/shrunk
SY_E2E_SITE=/tmp/shrunk pytest -m smoke
```

A new browser test serves `SERVED_SITE` (`tests/spa_sources.py`), which the
`server` fixture does already. One that reads the app's code as text reads `SITE`,
the source: nothing in a shrunk file is spelled as it was written.

### Did the look change?

`python -m tools.look_compare` shoots every screen of the SPA before your change
and after it and prints which pictures differ; `look-compare.yml` does the same
on a pull request, in all three engines. Not a test: whatever differs, it passes
and only says where to look. It fails for a screen it could not compare.

Not shot, so "0 differ" says nothing of them:
- the interface in English, and the theme chosen by hand (the pictures take the
  system's);
- what the pointer or a toast brings up, and what comes only after some two seconds,
  as fullscreen's fading does;
- what the change takes away, if it came later than half a second or so: by then
  both sides may have been shot, and agreed;
- a list or a review below its first window, and any width between the sizes in
  `tools/look_screens.py`;
- a page whose fonts and pictures are still on their way, and the one a share
  link names before the app opens;
- where in the style catalog a bar sticks;
- on a pull request, a shift of less than a pixel: Chromium on Linux rounds what
  a Mac shows.

`tests/test_look_compare_e2e.py` holds that every screen can still be reached on
a desktop. A change that moves a button the tool presses fails there, and is
answered in `tools/look_screens.py`.

### Source guards read the page and its scripts

A guard that says something about the app's JavaScript as a whole — "no
hardcoded toast", "every `t()` key exists", "no top-level name declared twice" —
reads `site/index.html` **and every script it loads**, through
`tests/spa_sources.js` / `tests/spa_sources.py`. The scripts come from the
page's `<script src="js/…">` tags at test time (vendored code left out), so a
module is covered from the day the page loads it. A guard that reads
`index.html` alone keeps passing after the line it was written for moves into a
module, which is the one failure a guard must not have.

Two lists in those guards are not exemptions. `KNOWN_VIOLATIONS`
(`test_spa_i18n_guard.py`) and `KNOWN_CLASHES` (`test_review_status_live.js`)
record defects the guards found in existing modules; each is held to exactly
what the scan finds, so the only edit they accept is deleting an entry once its
defect is fixed.

### Golden corpus

```bash
# Curated set (CI default)
pytest tests/test_golden_talks.py
# Full corpus (has known-broken xfails — see KNOWN_BROKEN_VALIDATION)
GOLDEN_TALKS_SCOPE=all pytest tests/test_golden_talks.py
```

### Property-based tests (Hypothesis)

`tests/test_property_invariants.py` proves invariants that must hold for *any*
input (no overlaps, text preservation, monotonic timing, idempotent
`optimize()`, …). These catch the failure modes that only surface at playback.

### Coverage

```bash
pytest tests/ -n auto --cov=tools --cov-report=term-missing
```

CI runs the same flags **report-only** (no enforced floor yet); the trend
shows in the `test` job log. JS coverage is not wired up yet (Node's
`--experimental-test-coverage` is the intended path).

## Determinism

`tests/test_sync_player_integration.py` hits the **real** Vimeo SDK. It runs
by default (including in CI — Vimeo is stable, and the class retries twice to
absorb a transient blip). Opt out in offline/restricted environments with:

```bash
SY_E2E_REAL_VIMEO=0 pytest tests/test_sync_player_integration.py
```

The same file holds the real **YouTube** IFrame API tests, on by default the
same way, against a YouTube video pinned from `talks/` (`TEST_YOUTUBE_REF`).
Opt out with `SY_E2E_REAL_YOUTUBE=0`, or run them against another video by
naming its `video_ref` (an r2 `yt:` ref of a video that embeds on any origin):

```bash
SY_E2E_REAL_YOUTUBE=0 pytest tests/test_sync_player_integration.py
SY_E2E_REAL_YOUTUBE=<video_ref> pytest tests/test_sync_player_integration.py -k YouTube
```

Every other test runs against mocked fixtures (GitHub API, meta.yaml, SRTs,
and both players: `tests/fixtures/mock_vimeo_player.js`,
`tests/fixtures/mock_youtube_player.js`) and makes no outbound calls — the
`browser` fixture enforces it (`tests/e2e_offline.py`): a request that leaves
the machine is cut unless the test routed it, and one to a host outside the
app's services fails the test. `real_network` (the suite above) lets requests
through; `third_party_page` tolerates a captured foreign page's own. A
browser test also fails when the app's page breaks its Content-Security-Policy
(`tests/e2e_csp.py`) — production cannot report one, so this is where it is
heard. A host the app really uses goes into the policy in `site/index.html`; a
test never stands a made-up host in for it. The policy refuses `eval`, so a
`wait_for_function` predicate is written as a function (`"() => …"`): a bare
expression Playwright evaluates by `eval()` on every poll. The two
mocks share one test handle (`window._vimeoPlayer`, `_setTime`, `_fire`, …),
so a player suite runs over both providers by parametrizing its `page`
fixture: `@pytest.mark.parametrize("page", PROVIDERS, indirect=True)`
(`tests/test_preview_spa.py`). The YouTube mock, like the real API, reports
time only when polled — wait out the adapter's 250 ms poll after `_setTime`
where the test listens for `timeupdate`.

A wait for the page to get somewhere (a dialog, a drawn subtitle, a finished
fade) sets no deadline of its own: on a fresh CI runner WebKit can draw no
frame for seconds, and a short one fails a page that is right, only late.
Playwright's default and the per-test deadline bound it instead.
`tests/test_e2e_wait_deadlines.py` refuses a literal under 5 s; a deadline
that is the behaviour under test is a named constant (`BOOT_BUDGET_MS`).

A route is answered in one step, from a body or a file, never from a response
the handler fetched (`route.fetch()`). Closing a context first drops what was
fetched through it, so a request still in flight when a test ends fails in its
handler — and Playwright raises a handler's error in the next call on the
connection, which with one browser per worker is another test.
`tests/test_e2e_route_fetch_guard.py` refuses it.

Only Chromium routes what a service worker requests. The app registers its
worker everywhere but on localhost, so a test that serves the app under a real
origin makes its context with `service_workers="block"`: in Firefox the worker
would otherwise come from the deployed site, past the offline guard, and
answer for the page instead of the test's routes.

## Dry-run snapshots

`tests/test_dryrun_matrix.py` replays the full pipeline against canned LLM
responses in `tests/fixtures/pipeline_snapshots/`, then `tools.verify_snapshot`
checks the output (text preservation, block-count tolerance, CPS, validation).
`tests/test_dryrun_matrix_modes.py` replays every cell of
`pipeline-matrix-dryrun.yml` (full, build-only, en-srt) the way the pipeline
runs it, `validate_subtitles` included.

A dry run never builds from the talk's own `transcript_uk.txt`: without a
translate phase the pipeline pins the snapshot's `expected/transcript_uk.txt`
(`tools.fake_llm pin-transcript`), because the recorded builder answer only
fits the block cut of that transcript, and reviewers keep editing the talk's.

`work/timecodes.txt` is replayed for every timing source unless the snapshot
holds a `work/timecodes.<source>.txt` for it. A video whose EN SRT covers only
part of it needs one for `en-srt`: that mode validates the time range against
the EN SRT, so a whisper-mode answer that times the title over the opening
music fails there.

### Re-timing after a segmentation change

`work/timecodes.txt` is the builder agent's answer for **one specific cut** of
the transcript into blocks. Change how that cut is made — a new sentence
boundary in `tools/text_segmentation.py`, a newly declared remark in
`glossary/subtitle_omit.yaml` — and the ids stop lining up: `build_map
assemble` drops every block without a timecode and the replay fails text
preservation. Carry the recorded timings over to the new cut:

```bash
python -m tools.retime_snapshot \
  --snapshot tests/fixtures/pipeline_snapshots/TALK/VIDEO \
  --whisper  talks/TALK/VIDEO/source/whisper.json
```

Unchanged blocks keep their recorded span; a block that became several splits
its span at the widest **real whisper pauses** inside it (never at a character
ratio — a span with no usable pause is split evenly and reported as a
`WARNING`); a block whose text is no longer shipped is dropped. `--check`
reports the drift and exits non-zero without writing.

After re-timing, refresh `expected/final_uk.srt` and `manifest.baseline` by
replaying the matrix — they are reference artefacts, not inputs. The same goes
for a deliberate change to the optimizer or to the flags the pipeline passes
it: the baseline is the pipeline's output, so the replay must use the
pipeline's optimizer flags.

> ⚠️ **Known gap:** the *original* generator `tools/bootstrap_snapshot.py` was
> removed in `c72e1b53` ("drop uk.map … legacy cleanup"). `retime_snapshot`
> covers segmentation changes; creating a snapshot for a **new** talk from
> scratch still has no tool.

## Glossary bench

`python -m tools.glossary_bench` checks a glossary change before it merges:
it runs the real translator agent – the prompt in `templates/translate_prompt.md`,
the model and flags of the CI translate step – on the paragraphs in
`bench/glossary/cases.yaml`, once per glossary variant (two git refs), and
scores the output with each case's `must` / `must_not` checks.

- `size --base main --candidate <ref>` – glossary size per file, no LLM.
- `run … --mode cheap` – the `core` cases, one run per variant, no verdict
  beyond "single run – unverified": a smoke test.
- `run … --mode full [--runs 3]` – all cases, several runs, the run-to-run
  spread, and an informational LLM judge.
- `report DIR` – rescore saved runs.

Every run of both variants starts at once; `--jobs N` caps the agents in
flight if the account throttles. A base that an earlier comparison already ran
– the previous stage of a stacked glossary PR – need not be paid for again:
`--reuse-base DIR` takes its finished runs when the glossary, the prompt, the
talk and the agent settings are identical (checked by fingerprint, so changed
checks are fine: saved translations are rescored).

A variant is a ref's glossary, its translate prompt and the translate step of
its workflow – the model, `--effort`, `--max-turns` and `--setting-sources`. The
bench sets every other flag itself and refuses a ref that brings one it does not
know, since a flag can run commands on your machine. So a pipeline change (another
effort, a narrower `--setting-sources`) is compared the same way as a glossary
change: a branch that changes only the workflow, against the one it came from.
Such a change alters the request itself, so its base runs fresh, alongside the
candidate. The LLM judge keeps the bench's own settings for both sides.

Runs are isolated from your own Claude setup: with `CLAUDE_CODE_OAUTH_TOKEN`
set (`claude setup-token`) a fresh config dir, otherwise your login with
project settings only – a variant whose workflow names the user source drops it
there, since in CI that source is an empty runner home. Permissions come from
`bench/glossary/allowed_tools.txt`, in place of CI's sandbox. Results land in `bench/results/`
(gitignored). A rule-changing glossary PR adds its cases: cases the base ref
lacks are scored as "new rule", the rest as "control".
