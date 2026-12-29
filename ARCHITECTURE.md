# Architecture

## Pipeline Flow

```
  amruta.org
      │
      ▼
  ┌─────────┐    git push    ┌──────────────────────────────────────┐
  │ download │ ──────────────►│        subtitle-pipeline.yml         │
  │ (local)  │               │                                      │
  └─────────┘               │  ┌─────────┐   ┌───────────────────┐ │
   meta.yaml                │  │ whisper  │──►│ translate+review  │ │
   transcript_en.txt        │  │ (.yml)   │   │ (Claude)          │ │
   en.srt                   │  └─────────┘   └───────────────────┘ │
                            │                        │              │
                            │                        ▼              │
                            │  ┌──────────────────────────────────┐ │
                            │  │ build (prepare → LLM → assemble)  │ │
                            │  │  Python splits ──► LLM timecodes  │ │
                            │  │  Python assembles ──► uk.srt      │ │
                            │  └──────────────────────────────────┘ │
                            │                        │              │
                            │                        ▼              │
                            │  ┌──────────┐   ┌──────────┐        │
                            │  │ validate  │   │  commit   │───►git │
                            │  └──────────┘   └──────────┘        │
                            └──────────────────────────────────────┘
                                             │
                            ┌────────────────┘
                            ▼
                     ┌─────────────┐
                     │ SPA (Pages) │  reads from raw.githubusercontent.com
                     │ site/       │  review-status.json (`state` branch) for badges
                     └─────────────┘
```

## Repository Structure

```
sy-subtitles/
├── talks/                          # Talk data (one dir per talk)
│   └── {date}_{slug}/
│       ├── meta.yaml               # Talk metadata (title, date, videos[]; links as obfuscated video_ref,
│                                  #   a YouTube video's downloadable copies as media_refs — see
│                                  #   "Video providers"; each video's `sync:` role — see "Video sync roles")
│       ├── transcript_en.txt       # English transcript
│       ├── transcript_uk.txt       # Ukrainian translation (pipeline output)
│       ├── review_report.md        # AI review report
│       └── {video_slug}/
│           ├── source/
│           │   ├── en.srt          # English subtitles as downloaded — never edited
│           │   └── whisper.json    # Word-level timestamps
│           ├── work/               # Build intermediates (gitignored + timecodes.txt)
│           │   ├── uk_blocks.json  # Split Ukrainian text blocks
│           │   ├── timing.json     # Compact whisper words / EN SRT blocks
│           │   └── timecodes.txt   # LLM output: #N | start | end per block
│           └── final/
│               ├── uk.srt          # Final Ukrainian subtitles
│               ├── en.srt          # Corrected English (optional); when present it,
│                                  #   not source/en.srt, times the build (srt_utils.timing_en_srt)
│               └── report.txt      # Validation report
├── glossary/                       # Translation knowledge base
│   ├── terms_lookup.yaml           # EN→UK terms, with disambiguation context
│   └── chakra_system.yaml          # Full subtle system reference
├── tools/                          # Python tooling (see tools/ for full listing)
│   ├── download.py                 # Fetch from amruta.org (local only)
│   ├── whisper_run.py              # Whisper speech detection wrapper
│   ├── vimeo_codec.py              # video_ref / media_refs codec, every provider (name is historical)
│   ├── video_media.py              # Resolver of where whisper and burn download a video's file from
│   ├── burn_subtitles.py           # SRT → ASS → ffmpeg+libass burned-in video
│   ├── render_gate.py              # Blocks a burn gate step until the encode passes N%
│   ├── burn_clip.py                # A burn's clip: the one parser, cue re-basing, rendered span
│   ├── burn_below.py               # The frame of a burn with the subtitles below the picture
│   ├── burn_theme.py               # That burn's two colours, read from site/css/tokens.css
│   ├── balance_lines.py            # Where a burn's lines break: runs site/js/balance_lines.js under node
│   ├── build_map.py / build_srt.py # Subtitle builder (prepare → LLM → assemble)
│   ├── builder_data.py             # Whisper / EN-SRT timing query interface
│   ├── validate_subtitles.py       # SRT validation (text, CPS, overlaps, gaps)
│   ├── validate_artifacts.py       # Phase-boundary contract enforcement
│   ├── source_check.py             # EN source check: transcript vs EN SRT vs whisper (source_align, source_report)
│   ├── optimize_srt.py             # Timing optimizer (splits/merges)
│   ├── sync_pr.py                  # Two-pass sync driver for sync-subtitles.yml
│   ├── sync_transcript_to_srt.py   # Forward sync (transcript → SRT)
│   ├── sync_srt_to_transcript.py   # Reverse sync (SRT edits → transcript)
│   ├── resync_srt.py               # Cross-video UK SRT resync
│   ├── offset_srt.py               # Multi-video offset detection
│   ├── align_uk.py                 # Ukrainian text alignment to whisper
│   ├── text_export.py              # SRT → plain text
│   ├── amruta_captions.py          # EN captions (VTT → SRT) for YouTube videos
│   ├── extract_review.py           # Extract SRT text for language review
│   ├── glossary_check.py           # Glossary candidate scanner
│   ├── fetch_transcripts.py        # amruta.org transcript corpus fetcher
│   ├── scrape_listing.py           # amruta.org UK index scraper
│   ├── schemas.py                  # Artifact schema validators
│   ├── workflow_validation*.py     # Workflow input guards
│   ├── fake_llm.py                 # Dry-run snapshot replay
│   ├── verify_snapshot.py          # Dry-run output verifier
│   ├── srt_utils.py                # Shared SRT parsing/writing
│   ├── text_segmentation.py        # Shared text segmentation helpers
│   ├── sync_common.py              # Shared sync helpers
│   └── config.py                   # Threshold constants
├── site/                           # GitHub Pages SPA
│   ├── index.html                  # Preview + Review app shell
│   ├── js/                         # Plain-JS modules (single source, shared with node --test)
│   ├── css/                        # Design tokens + components (tokens.css, components.css)
│   ├── fonts/                      # Subtitle face (derived PT Serif) + license — the fullscreen
│   │                               #   preview AND libass (via fontsdir) draw this one file, so
│   │                               #   lines break alike
│   ├── styleguide.html             # Live design-system catalog
│   ├── sw.js                       # Service worker (offline shell precache)
│   └── icon.png                    # Mahayantra favicon
├── fonts-src/                      # Untouched PT Serif (not served); tools/derive_subtitle_font.py
│                                   #   derives site/fonts/ from it
├── templates/                      # Prompt templates
│   └── language_review_template.md
└── .github/workflows/
    ├── subtitle-pipeline.yml       # Main pipeline (whisper→translate→review→build)
    ├── sync-subtitles.yml          # PR-based transcript ↔ SRT sync
    ├── sync-review-status.yml      # Issues → review-status.json on the `state` branch
    ├── talk-operator.yml           # Operator issue: talk added → QA → Amruta package → delivery
    ├── wordlist-refresh.yml        # Rebuild site/dict/words_uk.txt on main after talks land
    ├── whisper.yml                 # Reusable whisper workflow
    ├── ci.yml                      # Lint + tests + E2E
    ├── deploy-pages.yml            # Deploy site/ to GitHub Pages
    ├── glossary-release.yml        # Glossary releases
    ├── golden-talks.yml            # Full-corpus golden tests (manual)
    ├── webkit-macos.yml            # Phone + desktop tests in WebKit on macOS (nightly, advisory)
    ├── look-compare.yml            # Every SPA screen before and after a PR, side by side (advisory)
    ├── new-talk.yml                # PR-triggered setup for new talks
    ├── pipeline-matrix-dryrun.yml  # Matrix dry-run validation
    └── burn-subtitles.yml          # Render uk.srt into the video (SPA-dispatched)
```

### Video sync roles

A talk's videos are different recordings of the same event, so a subtitle
edit in one has to reach the others. How each video participates is declared
per video in `meta.yaml` under `sync:`, and read only through
`tools/video_roles.py` (`python -m tools.video_roles --talk-dir PATH [--role primary]`):

| Role | Meaning |
|---|---|
| `primary` | Authoritative subtitle text. Exactly one per talk — or none, see below. |
| `derived` | Mirrors the primary's text positionally; keeps its own timing. |
| `independent` | Its own slice of the transcript (a separate talk on the same day, or one part of an event recorded as several); built as its own slice and synced against the transcript, never against the primary. |
| `ignored` | Never read, never written — a yogi's introduction, a presents ceremony, a camera angle with no subtitles. Once declared, it is not sent to whisper either. |

A multi-video talk MUST declare once more than one of its videos carries a
`uk.srt`; there is no default, because a default in a resolver is seen by
nobody and fires in CI. Below that threshold the resolver still answers: the
one subtitled (or lone) video is `primary` and every other video is
`ignored`. Mind the consequence — a second video that simply has not been
built yet resolves to `ignored`, so it is never built and never synced.
Declare the roles as soon as a talk gains a second video. Rules of thumb: the full
recording is `primary` and the `Talk` cut is `derived`; a video without
an EN SRT (`final/en.srt` or `source/en.srt`) cannot be `primary`, since resyncing needs an EN bridge on
both sides.

**A talk with no primary.** Some events were recorded as equal parts — a
workshop on four tapes, each holding a stretch of the one transcript — and no
recording is the authoritative one the others mirror. Every part is then
`independent` and the talk has no primary. A `derived` video copies the
primary, so a talk without one carries none; that combination is refused.

**What the pipeline builds.** `video_roles.build_slugs` — the primary, if any,
then every `independent` video — and `build-timecodes` runs one leg per entry.
When a talk builds more than one video, each leg is a *slice*: its builder
receives the whole transcript, keeps only the blocks its own recording speaks,
and the leg's build manifest says `slice: true`. Text preservation against the
whole transcript cannot hold for a slice, so it is not checked per video
(`validate_subtitles.manifest_validate_flags` reads the flag back for every
re-validation). Instead the commit job runs `tools.slice_coverage` across all
the slices and warns about blocks no video claimed or two did. The manifest
also records which transcript paragraphs the slice speaks
(`tools.slice_paragraphs`), with the paragraph count it was recorded against.
Both edit-sync legs use it: transcript → SRT skips paragraphs the slice does
not carry, and SRT → transcript searches only the slice's own paragraphs.
Short lines («Не знаю.», «Як тебе звати?») recur across tapes, and locating an
edit by text alone writes it onto the wrong tape. A slice refuses a map made
for a different paragraph count, and refuses re-paragraphing, which would
shift the map; a count-preserving re-cut (one split plus one merge) is not
caught. It warns and
never fails: where one part ends and the next begins is the builder's best
effort, and a person checks it. A leg that fails does not hold back the others
— commit ships every leg that passed.

### Video providers

A talk's video lives on one of two providers, and nothing past the player
widget may depend on which: same timings, same subtitles, same fullscreen
look, same tools. Until 2026-11 every talk was on Vimeo; amruta.org then moved
its talk pages to YouTube, and new talks arrive with YouTube videos. Existing
talks are moved to YouTube video by video, and only a video whose YouTube copy
is the same cut as the Vimeo file its subtitles were timed to — the same audio
at the same moments, start to end — because a different cut would put every
subtitle at the wrong moment while looking fine. A video that is not the same
cut stays on Vimeo, whose links keep working.

**What `meta.yaml` stores, per video.**

| Field | What it is | Who reads it |
|---|---|---|
| `video_ref` | What a viewer watches: a Vimeo link or a YouTube video. | The SPA player; every tool that needs to know the provider. |
| `media_refs` | Downloadable copies of a YouTube video, all the same cut: amruta's Bunny Stream copy, and the Google Drive files in the order amruta's page lists them. Optional, YouTube videos only. | Media downloads only. Never played. |

Both are written by the codec (`tools/vimeo_codec.py`, JS twin
`site/js/vimeo_codec.js` — the name predates the second provider). A ref's
version prefix selects its payload (`r1`, untagged Vimeo; `r2`,
provider-tagged): `r1` is a Vimeo link and carries no provider tag, because it
predates the idea of one; it is left exactly as it was so every stored ref
keeps decoding. `r2` carries a provider tag and is the only form YouTube,
Drive and Bunny Stream ids are stored in. Decoding answers a typed source (provider, id, watch URL), not a bare URL,
so a caller branches on the provider instead of pattern-matching a link.

This is **obfuscation, not secrecy** — the decoder ships in the public SPA. It
exists to defeat plaintext harvesting, so the rule it implies is wider than
`meta.yaml`: no real video or file id appears in anything pushed — not in
fixtures, docs, commit messages, or an Actions log. The tools mask what they
try and name only the provider when they fail; tests use made-up ids.

**A link can fill the add form.** The bookmark hands its page over in the
address, so anyone can write a link that fills the form the same way, and the
PR it opens merges by itself. A form is sent in one click only when the
browser says an amruta.org page has just opened it (`document.referrer`, and
not by a reload or Back); any other one, a page reached again after signing in
included, first asks and lists the page, videos and mirrors it would add.
Auto-merge stays on for both.

**Ingest.** The add-talk bookmarklet, the SPA add form and `tools/download.py`
read both page eras: the Vimeo markup of older pages and the YouTube markup.
On a YouTube page a video block carries its Drive download links and,
mostly, a Bunny Stream player (with a "Watch on Bunny" link to the same
video); a block that plays through the YouTube player has no Bunny copy. What
is there is stored as that video's `media_refs`, Bunny first. Of the Drive
links only the "Download MP4" ones are taken; a block with none falls back to
its "Download MPG (full quality)" links, main server before "Server 2" — the
last resort for a video with no smaller copy at all (an MPEG-PS file several
times the size, which Drive's quota may still refuse; ffmpeg reads it whatever
the `.mp4` name it is saved under). A block's mirrors are
taken only from that block, next to the YouTube id that names the video, so a
mirror is never attached to the wrong one. The plaintext guard
(`tests/test_no_plaintext_vimeo.py`) refuses a YouTube, Drive or Bunny link in
a talk's files the same way it refuses a Vimeo one.

**Validation fails closed.** The input guard for a `video_ref`
(`tools/workflow_validation.py`) accepts Vimeo alone unless the caller names
the providers it can handle. A gate in front of code that only knows Vimeo
therefore keeps refusing everything else until that code is taught the new
provider and the gate is widened in the same change — a new provider can never
reach a consumer by default.

**Where the media file comes from.** GitHub's runners cannot download from
YouTube: a spike on 2026-11-23 got "confirm you're not a bot" from every
yt-dlp client, and the only way past it is account cookies in CI, which is
ruled out (ban risk, rotation, a personal account turned into
infrastructure). amruta publishes other copies of its YouTube videos, the
same cut, reachable without credentials:

- **Bunny Stream** — most video blocks on a talk page play through a Bunny
  player and link "Watch on Bunny" (273 of the 300 YouTube videos in this
  repo on 2026-11-24; the rest play through the YouTube player and have no
  Bunny copy). The stream is HLS only (the MP4 fallbacks are
  absent, the original is refused) in 240p–480p renditions, the top one the
  same file as Drive's. A spike on 2026-11-24 (17 videos) measured the same
  duration as Drive within 0.05 s and a constant 21 ms offset — one AAC
  priming frame, far below anything a subtitle can show — and runners
  downloaded 5 of 5 at 6–10 Mbit/s.
- **Google Drive** — amruta's MP4 of the video. It served the runners in
  seconds at first (2026-11-23), then answered 429 to 4 of 4 runner requests
  a day later. It stays as the second mirror.

So:

- CI (whisper, burn) downloads a YouTube video **only** from its `media_refs`
  mirrors — Bunny first, then Drive in stored order, whatever order the refs
  are stored in — and never attempts YouTube itself. Whisper takes the
  smallest Bunny rendition (it needs only the audio, the same AAC track in
  every rendition), a render the best one up to 480p. A YouTube video with
  no mirror is skipped by whisper with a warning rather than queued to fail,
  and refused by burn before the run invests in anything.
  A YouTube link added by hand is such a video — the mirrors come only from
  amruta's page at ingest — so its whisper timings have to come from
  `local_whisper`, and it cannot be burned in CI.
- A home connection (`tools/local_whisper.py`) tries the mirrors in the
  same order and then YouTube itself, which does answer a residential IP. A committed
  `whisper.json` makes the pipeline skip whisper for that video.
- Vimeo videos download from Vimeo as before, including its occasional refusal
  of data-centre IPs — `local_whisper` exists for that case too.

The whisper and burn workflows and `local_whisper` take their download
candidates from one resolver, `tools/video_media.py`, rather than building a
URL themselves. Two things stand outside it, both local and by hand:
`local_whisper` lets its operator name a source URL in place of a video's
link, and `tools/download.py` still fetches a Vimeo video itself when asked
for one — a legacy path that knows Vimeo only and does nothing for a YouTube
video.

**Where EN subtitles come from.** A Vimeo video's come from Vimeo's own text
tracks. A YouTube video's come from amruta's public captions repository
(`tools/amruta_captions.py`): amruta's curated tracks, on the same timeline as
the video. They are taken as published — no machine-caption heuristic —
because `source/en.srt` is already an input a person may correct through
`final/en.srt`. The repository is filled daily, so "no captions yet" is an
ordinary answer and never an error: they are fetched when the talk is added
(`new-talk.yml`) and asked for again by the pipeline before it resolves the
timing source. A video that never gets captions is timed from whisper, as any
video without an EN SRT is.

**The player.** The SPA drives either provider's SDK through one adapter
(`site/js/video_player.js`) with the interface the Vimeo SDK already had, so
the preview, the sync player and fullscreen call one API. Each SDK is loaded
only when a video of its provider is opened: it is third-party script running
where the signed-in user's token is readable, and a page view without that
video has no reason to run it. The chrome around
the player is still per provider — the control-bar heights fullscreen
reserves, how close to the end playback is frozen to keep the provider's end
screen away, how a failed load is handled — and the YouTube values there were
measured in the browser, not guessed. A Drive or Bunny mirror is a
download, never something the page plays.

**Decided against.**

- *Bunny Stream as a player.* The Bunny player refuses any foreign
  referrer: amruta restricts embedding to its own domain, and it would play
  on our origin only by suppressing or forging the referrer, i.e. by
  sidestepping that restriction. We do not build on that. A download is a
  different request, and Bunny serves it without amruta's referrer: the
  resolver passes none, and yt-dlp's Bunny extractor names only Bunny's own
  player page.
- *Bunny's captions.* Its EN track is cue-for-cue the one in amruta's
  captions repository, which stays the one source of EN subtitles.
- *A "refresh the videos of an existing talk" flow.* There is none. A dead
  mirror is replaced by hand in `meta.yaml` with the codec's CLI. Three
  mirrors per video make that rare; a flow can be its own project if it turns
  out not to be.
- *Storing the full-quality files.* Only the streaming-quality MP4 mirrors are
  stored when a video has them: a render's target is what the viewer watches
  on YouTube. The MPGs are stored only for a video that has nothing else.

## Workflows

### subtitle-pipeline.yml (main)
Triggered manually via `workflow_dispatch`. Full pipeline:
1. **Discover** — finds videos and determines what needs processing
2. **Whisper** — calls `whisper.yml` for word-level speech timestamps
   (only for videos a runner can fetch — see "Video providers")
3. **Translate + Review** — a Claude agent translates EN→UK, then 2+1 review
4. **Build** — `build_map.py prepare` → single-pass LLM timecodes (`build-timecodes` job) → `build_map.py assemble` → `build_srt.py`
5. **Validate** — text preservation, CPS, timing checks
6. **Commit** — pushes the talk's results as a bot PR + creates a review
   tracking Issue. It does not touch `site/dict/words_uk.txt`: see
   wordlist-refresh.yml

#### What the LLM agent can reach

The agents read text from outside (transcripts, glossary) and run shell
commands, so the jobs they run in are built on the assumption that an agent
may do anything its shell allows. The boundary is what it can reach, not a
list of commands: a command allowlist that lets python run allows everything.

- **Nothing worth stealing.** The LLM jobs hold only a read-only job token,
  handed to claude-code-action so it mints no write-scoped App token.
  `sandbox.credentials` in the agent's settings removes the OAuth and job
  tokens from its environment. (`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` does that
  too, but with it the CLI drops the sandbox's read-only file system and
  hidden paths, so it stays off.) The OAuth token is set only on the steps
  that use it — the action, the check that it resolved, the journal's
  redaction — never in a workflow- or job-level `env`, where every other
  step (installs, the commit job) would hold it too.
- **No way out.** Every Bash command runs in Claude Code's sandbox
  (`.github/claude/agent-settings.json`): no network, no writes outside the
  checkout or into `.git`, and the runner's IPC that leads out of it hidden —
  all of `/run` (Docker, systemd, D-Bus, root daemons) and the runner
  process's own .NET diagnostic sockets and debugger pipes. Docker is stopped
  as well. Inside it any command may run, and the agents' tools (python with
  spylls) are installed beforehand. The rule that allows Bash sits in the
  same file as the sandbox, because `-p` skips a settings file it cannot
  validate without a word: the agent then has no shell rather than an
  unsandboxed one.
- **Nothing left behind.** The checkout is writable, and the steps after an
  agent run its code and read its data outside the sandbox. So `.git` and
  the talk's directory are copied aside before each agent and put back after
  it, everything else outside the talk goes back to `HEAD`, and only the
  files that step produces are kept — as regular files, since the artifact
  upload would follow a symlink out of the checkout. The agent can make
  that restore fail, so the steps that run even after a failure wait for
  it, and the journal is written by a copy of its tool taken before any
  agent ran.

The sandbox is Claude Code's, so a new release can change what it holds, and
the pipeline would stay green: with the scrub on, one release could not start
a single command, and a later one let the agent write outside the checkout. ci.yml's
`test-agent-sandbox` lane therefore runs the pipeline's own fence step and
agent flags with the CLI version the pinned action installs, on every change
of the pin, the pipeline or the settings
(`.github/scripts/agent_sandbox_check.py`).

On the runner's Ubuntu the sandbox's seccomp socket filter cannot start
(anthropics/sandbox-runtime#428, #429), hence `allowAllUnixSockets` and IPC
hidden by path instead. Without the filter a command can still open
`AF_VSOCK` sockets to the VM host, the one channel the sandbox leaves open.

### sync-subtitles.yml
Triggered on PRs that modify `transcript_uk.txt` **or** `*/final/uk.srt`,
except `bot/*` branches: a pipeline build regenerates both sides together, so
there is no reviewer edit to reconcile, and a sync pass would rewrite the
transcript the build was made from.
Its bot commit also carries a rebuilt `site/dict/words_uk.txt`: a reviewer's
edit changes the corpus the wordlist is generated from, so the PR would
otherwise ship text the typo hints underline.
Runs the sync driver (`tools/sync_pr.py`): SRT edits are first synced
back into the transcript (reverse), a block boundary moved on a derived
video is carried straight to the primary (re-cuts cannot travel through a
transcript), then the transcript is synced out to every video's SRT
(forward) — text-only swaps, no re-timing — and validates.
A block removed from a derived video's SRT is not a deletion: that SRT is a
projection of the primary, so the block is text this cut does not hold (a clip
that ends before its caption track does), and the transcript and the primary
keep it. The run annotates it; text leaves the talk only through the primary
or the transcript. Its word edits still travel.

The driver resolves its own baseline: the last `github-actions[bot]` commit
carrying the `Sync-Bot: v1` trailer on this branch, else the merge-base with
`origin/main`. Never the PR base — that would replay edits the bot has already
applied. It also discovers the changed files itself, scoped to
`transcript_uk.txt` and `final/uk.srt`.

The bot commit is pushed with `GITHUB_TOKEN` and `[skip ci]` (so the sync does
not re-trigger itself), which means no CI run starts on it — yet it is now the
PR head, where the required `gate` must report. So the same step dispatches
`ci.yml` onto the branch right after the push (#1132): `workflow_dispatch` is
the one event that token is allowed to fire.

### sync-review-status.yml
Triggered on Issue label/assign changes. Syncs GitHub Issues → `review-status.json`,
published on the `state` branch by a direct push, not on `main` — why, and
how the push survives a race: "Review Tracking" below.
Auto-updates labels: assign → `review:in-progress`, close → `review:approved`.

### source-check.yml
The EN source check (`tools/source_check.py`, design in
`docs/en-source-check-design.md`). It runs on every push to `main` that
touches one of its inputs — a talk's `transcript_en.txt`, `meta.yaml`, an EN
SRT (`source/` or `final/`) or a `whisper.json` — and on dispatch, for one
talk or, with no `talk_id`, for all. A push names the talks its diff touched;
a push with no commit to compare against (a new branch, an old head a force
push took away) names every talk rather than guess.

**Where the verdict goes.** Reports and the index land on the `state` branch
through `push-state.sh`, as review statuses do ("Where the statuses live"
below), never on `main`: the verdict is derived, nobody reviews it, and a PR
per talk would cost a `gate` run for a file that is not code. The check reads
`main` and writes nothing else, so its own result cannot start it again.

**Every publish checks every talk.** A run's talks decide only who goes to
whisper; the publish itself checks every talk on the live `main` tip plus
every talk the index names, so a talk that is gone, or has no counted video
left, loses its record. GitHub keeps one pending job per concurrency group and
cancels the one it replaces — a burst of whisper merges does exactly that — so
a publish that checked only its own run's talks would leave a cancelled run's
talks stale until their inputs changed again. Checked whole, any later
publish makes up for it. The corpus takes seconds, and reports that did not
change make no commit.

**The whisper hand-off.** `--plan` sends a talk to the reusable `whisper.yml`
first when it is in English, a video the check counts lacks `whisper.json`,
and a runner can fetch that video — the same question `whisper.yml`'s own
discovery asks, so a talk is sent there exactly when it would be given work.
A run whose talks need nothing publishes at once; one that sent talks to
whisper publishes again after it, however it ended: where it landed (with the bot App, `whisper.yml` waits for
its PR to merge) they get their verdict, where it did not they record
`failed: no whisper`, which names `tools.local_whisper` as the way out. The
merge of whisper's bot PR is itself a push of a `whisper.json`, so it starts
another run, which finds the file and only checks. That cannot go round: a
talk returns to whisper only while a video still lacks the file, and
`whisper.yml` opens a PR only when it has a new file to add.

**Accepting a finding.** A legitimate difference is declared in the talk's
`meta.yaml` (`source_check: accept:`), and a writer does that from the
findings pane rather than by hand (design: `docs/source-check-accept-design.md`).
Picked findings, each with its reason, go as one package: the SPA rewrites only
the `source_check:` block and opens an auto-merged PR from a
`source-accept/{talk}--` branch with the writer's own token — so `gate` and this
workflow start by themselves, and the commit author is the proof of who
accepted (`by`/`by_id` in the declaration are for display). The talk is locked
while a package is on its way: its PR is open, or it merged and the published
report was not computed from that `meta.yaml` yet. The lock is read back from
GitHub, never kept only in the page, and a fallen check run releases it.

**Following a check from the findings pane.** The pane opens on what the page
has at hand: a tree listing as old as its last refresh, and the raw CDN's copy
of the report, up to five minutes behind a push. While it is open and its tab
is looked at, a signed-in page asks the API every half minute what the talk's
folder on the branch holds and, when the report at hand is not of those files,
for the report on `state` (`site/js/source_check_follow.js`): a check being
computed again is shown as that, and its findings arrive without a reload.
The talk as the branch has it now is the pane's alone — the blob shas of the
page's own talk are the ones its text was read at, and an edit is based on
them. A report of the files the talk has now is never given up for one that
is not, because the CDN's copy can arrive after the API's. Signed out, the
API is asked nothing (an address gets 60 answers an hour for the whole page):
the pane only reads the CDN's copy again while the report does not stand.
A refusal says nothing of what the branch holds, so a signed-in page refused
is left with no less than a signed-out one: it reads the CDN's copy too.

**Serializing.** Only the two publishing jobs share the concurrency group,
without cancelling the running one: on the workflow it would hold a run for
as long as whisper takes. The group keeps an older reading of `main` from
landing after a newer one; a refused push — another writer of `state` moved
it — is regenerated by `push-state.sh`.

### whisper.yml
Reusable workflow. Downloads video, runs Whisper for word-level timestamps.
Also `workflow_dispatch` callable with a `force` flag.
The download goes through `tools/video_media.py`, and only the talk id and
video slug travel in the job matrix — never the ref — so the link is decoded
and masked inside the step that uses it. A YouTube video with no mirror
(Bunny or Drive) is not queued: a runner cannot fetch it, so discovery warns and names
`tools/local_whisper.py` instead of scheduling a job that can only fail (see
"Video providers").

**One run per talk.** The subtitle pipeline and `source-check.yml` both call
it, and two runs for one talk would each open a bot PR adding the same file —
the second conflicts and never merges. So runs for a talk queue in one
concurrency group, and discovery pulls the branch tip first: a run that waited
finds the file its predecessor landed and has nothing to do. The group keeps
every waiting run (`queue: max`), not GitHub's default of the newest one: a
third caller in that window would otherwise cancel the one already waiting,
and a pipeline whose whisper call was cancelled builds nothing.
`tests/test_concurrency_queue.py` lists, for every group that lets runs wait,
which of the two it wants and why.

### ci.yml
Runs on every push to `main` and on every pull request: ruff lint, Python
tests, JS tests, Playwright E2E. Default golden-talks scope is the curated
fixture; full-corpus run lives in `golden-talks.yml`.

The trigger is deliberately unfiltered. Which lanes are needed is decided by
the `changes` job, which owns the watched-path list, and the lanes skip when
nothing they cover moved. It sorts a change into two classes: **code** (tools,
tests, the SPA, dependencies, workflows and their scripts) runs every lane; **data** (the talk
tree) runs the unit lane alone, because that is where every reader of talk
data lives — text hygiene, the schemas, the plaintext-link scan, the golden
corpus — while lint, the JS suite and the browser shards open no talk file. A
change with both runs everything. The typo-hint wordlist counts as data too,
although it lives in the SPA: it is generated from the talks, its checks are in
the unit lane, and the browser shards serve a small list of their own — so
wordlist-refresh.yml's PR, which carries that file alone, costs one job. Pipeline, whisper and translation PRs are
pure data, and so are their merge commits on `main`: a talk costs one test job
per run, not seven, and a browser flake cannot fail a pipeline that is waiting
to merge its own output. The point of that shape is `gate`: it depends on
every lane, runs with `if: always()`, and passes only when each lane succeeded
or was skipped — so it is always reported and can be the single **required
status check** on `main`. Requiring a lane directly would wedge any PR whose
paths skip it, and requiring nothing at all is how a PR whose run never
arrived merged untested (#1069).
It also takes `workflow_dispatch`, solely so the bots (sync-subtitles.yml,
new-talk.yml) can give their own commit a `gate`. Such a run is that PR's
head, so `changes` measures it from main like the PR's own run; on main
itself, or a branch with no fork point, it runs every lane.
The typo-hint wordlist check (`tools.build_wordlist --check`) runs only on a
pull request that touches `site/dict/`, `glossary/` or the generator: talks
land without the list, so on a talk-only PR it would only measure how far the
base is behind wordlist-refresh.yml.
The WebKit lanes hand Mesa's shader cache (`~/.cache/mesa_shader_cache`) from
one run to the next. WebKit on Linux draws through Mesa's software GL, which
compiles a shader the first time a machine needs it; on a runner that takes
seconds, and the page draws no frame meanwhile. A fresh runner has compiled
none, so in every run the first tests to draw something new paid for the
compiler out of their own deadlines — a failure that moved from test to test
with the shard layout. The compiled code is for one CPU model and one Mesa
version, so the key names both, and a job that failed still saves what it
compiled. `tests/test_ci_shader_cache.py` holds the shape.

### Bot PRs (`.github/scripts/bot-pr.sh`)
Pipeline and whisper results reach `main` as a PR with
auto-merge, never a direct push, so they pass `gate` like any other change.
Review statuses are the exception — derived data that nobody reviews, pushed
to a data branch instead ("Review Tracking").
They are opened with a token minted for the bot GitHub App
(`vars.BOT_APP_ID` + `BOT_APP_PRIVATE_KEY`), not with `GITHUB_TOKEN`:
GitHub holds every run on a PR that `github-actions[bot]` opened until a person
approves it, no repository setting lifts that, and a held run never reports
`gate` — the PR then waits forever. When there is no App token (App not
configured, or minting failed) the jobs fall back to `GITHUB_TOKEN` and warn
that the PR needs that approval, rather than losing what the run produced.

A job whose success is read as "the result is on `main`" holds until its PR
has merged (`BOT_PR_WAIT_MERGE_SECONDS`), and fails when the PR is closed or
not merged in time. The pipeline is the one that matters most: the add-talk
page reports its run as done, and a run that ended at enabling auto-merge was
green while a red `gate` kept the subtitles off `main`. The wait needs the App
token; a `GITHUB_TOKEN` PR waits for a person, so the job does not hold for it.

The key is a secret of the `main` environment, never a repository secret. That
environment admits only the `main` branch, so a workflow pushed on another
branch cannot read it; reaching it takes a commit merged into `main`. That
keeps it from a fork and from an unmerged branch, not from a collaborator with
write access: `main` asks for no approving review (one maintainer cannot
approve their own PR), and the required `gate` is a commit status that any
workflow in the repository holding `statuses: write` can post. Anyone who can
write can therefore merge, and so reach every secret of `main`: this key, the
Claude tokens and the Worker's credentials. Trust in the collaborators
is the barrier; required reviewers on the environment are no option either, as
every LLM, commit and operator job runs in it and would wait for a person. The
minting jobs run in that environment, so running them from a branch needs the
branch admitted to `main` for the run, exactly as the pipeline's LLM jobs
already do. The one step that sees the key runs an action pinned to a commit.

### wordlist-refresh.yml
`site/dict/words_uk.txt` is one sorted file generated from every talk and the
glossary. When each pipeline PR rebuilt it, parallel runs rebuilt it from the
same old `main`, their new words landed on neighbouring lines, and every PR
after the first merged went `dirty` on that file alone — auto-merge never
fires on a conflict. So talk PRs leave it alone, and this workflow rebuilds it
from the live `main` tip on every push that changes a `transcript_uk.txt`, a
`final/uk.srt` or the glossary (or on dispatch), as one bot PR that waits for
its merge. Runs are serialized without cancelling the running one: a burst of
merges ends in one running refresh plus one pending, which picks up everything
that landed meanwhile. A leftover refresh PR (red, or not merged in time) is
closed before the next one opens. An unchanged list opens nothing.

### deploy-pages.yml
Deploys `site/` to GitHub Pages on changes under `site/`, and on the talk
files a share link's page is written from (see "Share links"). The talk list a
first visit opens on and the names the search knows a talk by
(`tools/visitor_list.py`) are written at each deploy too, but a change of a
transcript alone starts none: both are as old as the last deploy. GitHub's
answer brings the list up to date behind the screen. The names have no such
second source, but a new translation brings its subtitles along, which do start
a deploy, and its title and place hardly ever change after that.
What changes per deploy (date, commit, shell version, gate hash) is written
into `index.html`'s `<meta name="sy-*">` tags, never into a script: the page is
fetched afresh at every visit, while a script, a stylesheet or a font is named
by its own bytes (`?shell=<fingerprint>`, `tools/stamp_shell_assets.py`) and
downloaded again only when a deploy changes it, usually two or three files out
of about a hundred. The deploy names them last of all: a file changed after that
would not be the one its name says. Pages ignores that query and answers with
whatever its latest deploy has, so the service worker keeps such a file only
when its bytes are the ones its name says: an answer from the middle of a deploy
would otherwise stay until the file's next change. What it keeps outlives the
worker: the next one takes it over, under another `CACHE_VERSION` too. The shell
version and the deploy's time are also published beside the page as
`version.json`, and an open tab's refresh reloads toward a newer deploy than its
own stamps name. It is compared with what the site serves, not with the repo
tree: the tree moves at the merge, minutes before Pages serves it. Pages' CDN
keeps every file ten minutes per cache node and ignores the query string, so for
ten minutes after a deploy the page and `version.json` can each come back old or
new: the time keeps a tab from reloading back to an older deploy, and a reload
that lands on an old page is not repeated until those ten minutes are over. The
same tool narrows the page's `script-src 'self'` to the site's own path: every
Pages site of the owner shares the `<owner>.github.io` origin.

Before that the deploy shrinks the site's own code (`tools/shrink_site`, esbuild
at the one version its lock names): comments, spacing and long local names were
half of what a first visit downloaded of it. Only those go: expressions written
anew in fewer characters would save less than one percent more, some of them in
words an older browser does not know. The YouTube bookmark, the one place where
the site publishes a function's own text, carries the shrunk one. Each file
stays a file of its own under its own name: glued together, a change of one line
would have every visitor download all of it. The page stays as written: its
comments come with the first packets. A file the minifier so much as warns of
stops the deploy. The copy is made after the steps that read the code as text or
run it, and kept nowhere: the page names the commit it was made from. The
browser tests of `ci.yml` and `webkit-macos.yml` are served such a copy, so what
they pass is what a visitor gets.

### glossary-release.yml
Tags and packages glossary releases.

### golden-talks.yml
Manual `workflow_dispatch` — runs `tests/test_golden_talks.py` with
`GOLDEN_TALKS_SCOPE=all` against every shipped `uk.srt`.

### webkit-macos.yml
The browser tests in WebKit on a pinned macOS image, in two lanes: the
`mobile` set as an iPhone, as ci.yml's `webkit-mobile` lane runs it, and the
desktop `e2e` set in four shards, as ci.yml's webkit shards run it. The
desktop lane is the closer of the two to a real Apple browser: it is the
macOS port of WebKit, the one Safari on a Mac is, while the iPhone lane stays
an emulation on either OS. Nightly, and on demand with a lane, a `-k`
selection and up to five rounds, to measure a flake; a round that would not
finish before the job's timeout is not started, so the count of failed rounds
is always printed. It is **advisory**. The Linux WebKit lanes stay the ones that gate: they are what found the Safari
defects so far, and they run on every PR at no queue. This one never runs on
a pull request and `gate` never waits on it, because a free plan runs at most
five macOS jobs at once (the four shards and the phone lane are those five)
and a PR would queue behind them for a lane that is not meant to block it. A WebKit flake that only shows on Linux is not proof
of a Linux-only cause: the frame stall #2144 works around was also caught
once on macOS. `tests/test_webkit_macos_workflow.py` holds the shape.

### look-compare.yml
What a pull request does to the look of the SPA: `tools/look_compare.py` shoots
every screen (`tools/look_screens.py`: the views, their modes, the dialogs, each
section of the style catalog) as the base has it and as the merge has it, in
both themes and at every size named there, once per engine. What differs goes
on a page, one per engine: before, after, and where. Beside the runs of its own
jobs the pull request's list of checks gets a line, `look`, with the counts and
a link.

**No picture is stored.** A stored one differs by the machine that took it and
by every talk added since, and somebody has to bless each new one. Both sides
are shot by one browser in one run, with GitHub's answers made from the
checkout, so what is left is the change's own. Two shots of one and the same
screen can still differ: a page not yet at rest, most often in WebKit on a busy
machine. So two that differ are each taken again until they come out the same
twice running, and only then compared for good.

It is **advisory**: a difference is what most changes under `site/` are for, so
nothing fails for one and `gate` does not wait. What it is for is the change
that was to leave a screen alone. A screen that could not be compared, nor at a
second try, is named and does turn its job red: the change has left no way to
it, or a side of it did not answer in time or never came out the same twice.
The job that runs the pull request's code holds a read-only token; the line is
posted by a second one, which runs none of it.

### new-talk.yml
Triggered when a PR adds a new talk directory; bootstraps metadata.
It does **not** run whisper: once the talk lands on `main`, `source-check.yml`
asks for it, and the subtitle pipeline runs it for any video that still lacks
a `whisper.json`.
EN subtitles come from the video's provider: a Vimeo video's from Vimeo, a
YouTube video's from amruta's captions repository (`tools/amruta_captions.py`).
That repository is filled daily, so a talk added before its captions landed
gets none here; `subtitle-pipeline.yml` asks again at the start of
`prepare-build`, before the timing source is resolved, and commits what it
finds with its results.

**Only a session with write access adds a talk.** The setup commit is pushed
back to the PR's branch, which a PR from a fork does not allow: its workflow
token is read-only, and `pull_request_target`, the event that would lend it
the base repository's token, is refused by GitHub. Such a talk would keep its
`new_talk_setup` mark and its gate red forever. So the SPA offers no route
from a fork: without write access it shows neither the add link nor the form.

### pipeline-matrix-dryrun.yml
Replays the subtitle pipeline using `tools.fake_llm` snapshots — exercises
the build/sync stack without burning Claude calls.

### burn-subtitles.yml
`workflow_dispatch` from the preview SPA: downloads the video (through
`tools/video_media.py` — a YouTube video from its Bunny or Drive mirror, checked before
the run invests in anything; see "Video providers"), burns
`final/uk.srt` into the picture — the whole video or a clip of it — with
ffmpeg+libass reproducing the fullscreen subtitle look, and uploads the MP4 as a
7-day artifact. Sizing arrives as ratios measured in the browser (see
`tools/burn_subtitles.py`).

**The run name is the record of a render.** The REST API does not return a
run's `workflow_dispatch` inputs, and the SPA lists a talk's rendered, unexpired
videos with a single request for this workflow's recent successful runs. So
whatever that list shows is written into `run-name`: the human label first, so
a run is found by eye in the Actions list; then talk/video, the actor who
rendered it, the subtitle scale and the clip; and the caller's `request_id`
last, because `workflow_dispatch` returns no run id and matching that token is
how the SPA finds the run it just started. The segments are read from the
right, since the label is free text and may contain the separator itself.
`subs_scale` changes nothing in the picture; it is recorded only to be listed.

**Two layouts, as fullscreen has two.** `layout=over` (the default) draws the
text on the picture, on a gradient band. `layout=below` keeps the picture
clear: the output frame is extended to the `frame` aspect that was asked for
and the text sits in a flat band under the picture, painted in the `theme`
the render was ordered in. That band is fullscreen's "subtitles below" layout,
which is laid out from the *frame*, not the video — so the decision is one
function with a twin (`belowLayout` in `site/js/fs_below_layout.js`,
`below_layout` in `tools/burn_below.py`), held together by
`tests/fixtures/below_layout_cases.json`, and its numbers live with the rest of
the burn's in `site/js/burn_geometry.js`. The frame is then sized around the
picture so the picture is drawn 1:1 — never upscaled — and the whole frame is
scaled down only past `MAX_FRAME_SIDE` on its long side. The band is sized over the
whole talk's cues even for a clip, so a fragment looks like the same moment of
the full video. A below render adds one field to its run name,
`below-{W:H}-{theme}`, just before the request id; an overlay render does not,
so a page still running an older shell keeps listing those.

**One module says where a cue's lines break.** Both sides wrap a cue the same
way first: the browser fills each line, and `wrap_text` does the same with the
same font file. Filling leaves the last word of many cues alone on a line, so
the breaks are then moved: as many lines as the wrap made, set even, with a
break drawn to a comma or a sentence's end and kept off a preposition, a
conjunction or a dash. That choice is `site/js/balance_lines.js`, and the burn
runs that very file under node (`tools/balance_lines.py`) rather than a Python
copy of it. Elsewhere in this repo logic shared by the page and a tool is a
pair of twins held together by a fixture, which holds exactly the cases the
fixture has; here every cue of every talk is a case, and the rules are ones
that get tuned. So node is a dependency of the burn, the workflow sets it up,
and without it the burn stops: it has no other way to break a line, on
purpose. No width is measured to choose them. The module is handed the lines a
wrap made and how wide a line may be, and takes widths from a table of the
face's own advances (`site/js/subtitle_advances.js`, written by
`tools/derive_subtitle_font.py`), so the choice is whole-number arithmetic and
comes out the same in every engine. It keeps the number of lines, so whatever
is counted from the wrap alone — the band's height, the talk's tallest block —
stays true. A cue it cannot vouch for keeps the wrap's breaks: one with a
character the face lacks, or one no other layout of which fits by the table.
So does one whose set lines find no room on the page. The table is the
subtitle face's, and before the face lands, or for good where its fetch fails,
the letters are a fallback's: Android's serif runs 8% wider. So the page looks
at what it drew, and where a set line wrapped again it takes the breaks back.
It does not forbid that wrap, as the burn does (`\N` under `WrapStyle: 2`): a
phone turned upright, or a browser's translation of the words, would push the
lines out of the block, and the page wider with them, until the cue is drawn
anew. The two still part in a few dozen of the corpus's 98,000 cues at a screen
size. A line may end within half a pixel of the limit, which can change the
number of lines or leave the page with the wrap's breaks where the burn's are
set. A word may be wider than the text box: the page's line then grows to the
word and the cue's other lines fill that width, where the burn wraps them at
the text box. And the page reads its limit off the box and the font it draws
with, which a browser snaps to its sub-pixel grid: Chromium and WebKit land
within a thousandth of an em of the burn's limit, Firefox, which rounds the
font size too, within a thousandth of the limit itself on a phone's small font.
The page sets a cue this way wherever it draws one: the block under the video,
fullscreen over the video, the band below it, and that band boxed to a render's
frame. A break set for one width is wrong for another, so the cue is drawn anew
whenever its box changes — and the render loop reads that box off the block
itself (its width, its letters, its padding) at each look, where it used to
gather what moves the box: the window, the video's shape, the size handle.
Every layout has causes of its own, and the list had missed the band below the
video, whose size and frame are none of the overlay's; a cue there kept breaks
set for the letters it had before. Reading the box takes no such list, and
costs about a microsecond a look. Only a cue is drawn anew for it: between
cues the block keeps what stands in it, a height the size handle has let go of
or the note of a failed fetch, and the note of a failed switch stands over its
cue until the next one. Entering or leaving fullscreen between cues changes
only the height, which is the mode's own.

**A render has 480 rows at the least.** The text is drawn into the frame's own
pixels, so on a 320x240 source a letter came out some 17px tall and a player
enlarging the file to a screen blurred it — the encoder had nothing to do with
it. A smaller picture is therefore enlarged to 480 rows before anything is
drawn (`render_size` in `tools/burn_subtitles.py`), and both layouts are laid
out for that size; the below layout's "never upscaled" is about filling the
frame and holds from there. Nearly every source is 480 rows already, and
those are left alone: enlarging them as well would double the file for text
that reads well as it is.

**A clip is cut by the render, not by the download.** The whole video is still
downloaded. ffmpeg seeks on the input side, so the output clock starts at zero,
and the cues are re-based onto that clock before the ASS document is built and
before the font probe, so both see only what the fragment draws. The gates
measure the span actually rendered — END clamped to the downloaded file — not
the source, or a clip would never near 100% and `Finish render` would fail it
as truncated; for the same reason the final verdict pairs its proportional
floor with a small absolute slack, since one frame of a short clip outweighs
the floor. Audio is re-encoded only for a clip: a copied stream can start only
at one of the source's packets, not at the seek point. Output and artifact
names do not depend on the clip. `tools/burn_clip.py` is the one parser of the
`clip` input, shared by the input guard, the burner and the span computation.

**Two refs, on purpose.** The workflow file and `tools/` come from the ref the
dispatch names — always the deployed SPA's own version. The subtitles come from
the `source_ref` input, checked out separately into `content/`, because a
reviewer's edit-sync branch is cut from `main` once and never fast-forwarded:
dispatching against it would run whatever renderer `main` happened to carry on
the day they first edited.

The job runs ffmpeg **once**, detached, writing an `-progress` file, and then
declares twenty cheap named steps (`Render 5%` … `Render 95%`, `Finish render`)
that each block in `tools/render_gate.py` until the encode passes that
threshold. That shape exists because a *step completing* is the only live,
CORS-clean progress channel a browser has into a running job — the log blob
404s mid-run and annotations appear only at finalisation — and the SPA already
polls the job's step list. So the bar is made of facts: each completed step
name credits a fixed slice of it (`BURN_STEP_WEIGHTS` in
`site/js/burn_video.js`, pinned against these step names by
`tests/test_burn_workflow_steps.py`). The grid is 5% because the corpus's
longest talk encodes in about 50 minutes, where 10% gates would leave the bar
motionless for over five minutes at a time.

## Subtitle Builder (V2)

Three-phase architecture:
1. **Prepare** (Python, deterministic) — splits Ukrainian text into subtitle-sized blocks and prepares timing data (`build_map.py prepare` / `prepare-timing`)
2. **Build timecodes** (LLM, single pass) — one Claude builder agent (model selectable via the `model` input) receives the UK blocks + EN transcript + timing source (whisper words or en.srt) and writes `timecodes.txt` (`#N | start | end` per block). The LLM returns ONLY timecodes, never modifies text
3. **Assemble** (Python, deterministic) — merges `timecodes.txt` with `uk_blocks.json` in memory and generates SRT via `build_srt.py`

Key principle: **LLM determines timing, Python guarantees text integrity.**

## SPA (GitHub Pages)

App shell at `site/index.html` plus plain-JS modules under `site/js/`
(shared single-source with the Node test suite), the token/component CSS
under `site/css/` (`tokens.css` + `components.css`, catalogued live in
`site/styleguide.html`), and a service worker (`site/sw.js` +
`site/js/sw_routing.js`) that precaches the shell for offline use:
- **Index** — talk list with filters and a search by title, place and date in
  either language (`site/js/talk_search.js`), review status badges (from `review-status.json` on the `state` branch)
- **Preview** — video player (Vimeo or YouTube, behind one adapter:
  `site/js/video_player.js`) + subtitle overlay + markers
- **Review** — side-by-side EN/UK transcript editor

Data sources (zero backend):
- GitHub Trees API → talk discovery (1 API call, cached with ETag)
- `raw.githubusercontent.com` → meta.yaml (GraphQL for a signed-in session),
  SRT, transcripts
- `repo/` beside the page, written by the deploy (`tools/visitor_list.py`).
  `list.json` is the talk list of the deploy's commit, built by the page's own
  code under node (`tools/talk_list.js`), so there is no second builder to keep
  in step. It is for a visit that keeps no list, and for one the API does not
  serve (it answers an address 60 times an hour without a sign-in) whose kept
  list is older than the deploy. In GitHub's own list a talk is taken over from
  it only while its `meta.yaml` has the same blob sha, so an old copy can lack a
  talk but not give a wrong one. The page marks it as it marks a kept one but
  never keeps it: where the API is never reached, it would stay the list of the
  first visit's deploy. `talks.json` is read by every visit, once its list
  is on screen: what the search finds a talk by besides its card, the Ukrainian
  title and place that only the transcript's header has and the English place.
- `review-status.json` on the `state` branch → review badges (a raw read, no
  API cost; see "Review Tracking" for what that costs in freshness)
- GitHub Issues API → the same badges, live, for a signed-in session
  (`site/js/review_status_live.js`). The file trails a label change by the
  minutes its workflow and the raw CDN take; the issues do not. The file stays
  the base: it is all an anonymous visitor reads, and what is shown when the API
  fails. The issue → status mapping exists twice (that module and
  `.github/scripts/sync-review-status.py`), held together by
  `tests/fixtures/review_status_mapping.json`, which both test suites run.
- `localStorage` → markers, edits, preferences, cache

**A preview that stands still rests.** The subtitle is drawn by asking the
player where it stands. While the video plays that is done at every frame, as
the gaps between subtitles are 80 ms long and a player tells of its position
four times a second. A preview nobody has started yet, or one paused while its
words are being edited, used to be asked as often, which kept a phone's
processor awake for nothing. It is now asked four times a second
(`site/js/overlay_pace.js`), and at every frame again for a moment after
anything that may have changed the picture: a position found to have moved, a
start or a seek the player tells of, a press, a key, typing, a drag, the
window's size, subtitles or a font that land. That list need not be complete: a
change it misses is drawn a quarter of a second late, not never.

### What a first visit opens on

The deploy's list, with GitHub asked behind it as behind a kept one (below).
Two answers have to come before there is a list to draw, `list.json` and the
statuses, and `app.js`, which draws it, is the last script of the page. So
`site/js/early_reads.js`, one of the first, asks for both while the rest are
still on their way, and `app.js` takes the answers over. The statuses come from
another host, and the page opens that connection before anything else. The
loading mark waits a moment longer than the two usually take
(`site/js/boot_loader.js`): once up it has to stay for a while, or it would only
flash, so a mark shown for a wait that is nearly over makes it several times as
long.

### What a later visit opens on

The list and the preview open at once on what the browser kept from the visit
before (the talk list, the statuses, and the source check and roles that expert
and operator mode show), and GitHub is asked behind the screen. `_unconfirmed`
marks a kept file in `site/js/app.js` until it has answered. The answer is drawn
only where it says something else (`sameData`, `site/js/manifest_fetch.js`),
because by then someone may be reading the list or watching the talk. The
subtitles of a preview are read by blob sha, so they are the kept list's own; a
talk changed since is opened again around the same player.

**Nothing is done with an edit before GitHub has answered**, or is known to give
no answer (offline, over the rate limit), when the kept list stands in for its
own and the "Cached" mark says so. An edit is kept by the number of its block
or paragraph, and goes once the file reads the same: made on an old file, it could
stand at another place of the new one, or be taken for one that has landed. So the
review waits for the list, and a preview opened on the kept one starts no edit,
retires none and attaches no sync until then. Every list GitHub gives comes in
through `useManifest`, which moves the preview on screen to it at once: under a
confirmed list, a preview is always of that list. An answer nobody can read
leaves the kept list up and says so: the next edit asks GitHub again, and a
review opens off the branch, without a list.

The edit sync commits the whole file, made anew at every push out of what the
page has read and the edits: the very ones the state file of that push names, so
that it tells what the file was made of. What others have changed in it is put
in then (`besidesOurs` in `site/js/edit_sync.js`, `site/js/file_merge.js`):

- the version the branch has from `main`, that of their merge base. A page left
  open over a merge has read an older one, and one opened beside an open PR may
  have read a newer one, whose changes are not that PR's;
- what is committed to the sync branch itself, by a person, by the sync workflow
  or by a merge of `main`. The page knows its own commits by their message; the
  others that `main` does not have are the ones to keep.

Where these two have changed one sentence, or one block's time or text, the
branch's stays: whoever took `main` in left it so. Where the page has corrected
it too, the page's stays. All of this is known as of one commit of the branch
(`readOnBranch`), and asked for again once a commit that is not the page's own
comes after it. A PR whose corrections have all been taken back is closed only if
nothing else has been changed in that file.

Once the PR has merged, the edits it decided on leave the browser
(`filesOfMerged`). The merged file tells of those that went in as they were
made. One that somebody changed on the branch, or that stands there under
another number, is looked for in the last file the page had sent (`sentTo`): the
state file beside it names the edits, and that file has their words, or has them
once what others had changed before, on the branch or on `main`, is taken out
again. Kept, one would go out again with the next edit, over what it was changed
to. The files sent before that one say nothing: an edit can be reworded, then
typed again as it was, and miss the PR. Nor is one typed since the last sync
looked for there.

The last state file of the PR is read too. An older page put what was typed
while a state file was on its way into the corrected file at once, and only the
next one names it. It can also be there with no corrected file behind it, so
such an edit has to stand in the file under its own number, or this very browser
has made the file of that state file: then all of them are in it. And one that
another device has reworded or taken back since this one was last looked at goes
as well: that device has it as it is now.

What is left waits in the browser until the next edit is made. One typed over a
wording that has merged goes into the file as a change of that wording
(`typedOver`), for it is what `main` has by now, whatever the page has read.

A view that was open over the merge then shows the merged text by itself
(`showMerged` in `site/js/app.js`): it asks for the list and for the file, and
puts them in with the row in the middle of the screen kept where it is. While
somebody types, or while no rows are there for it, the merge waits
(`mergesToShow`), until the field is left or the view gets its rows. The old text
stays where an edit made since would come to stand at another place of the new
one, and where the new one cannot be read. A second tab of the talk keeps the old
text too: the first has let go of the edits for both.

### Burned videos in the preview

The download menu's video item renders; it never downloads. A click opens two
choices — the whole video, or a fragment chosen in a floating panel — and while a
run is followed the item is its progress readout. A finished render is not one
of its faces: that face used to hide the offer to build for as long as the
subtitles stayed the same, which is exactly when a reviewer wants a fragment of
them. The finished video joins the **list of created videos** under the item
instead, and every download starts from a row of it.

That list is one request for `burn-subtitles.yml`'s successful runs within the
artifact retention, parsed back out of each run's name
(`parseBurnRunTitle` in `site/js/burn_video.js`): the run name is the only place
a render's talk, author, subtitle scale and span survive, because the API does
not return dispatch inputs. It shows every author's renders of the video on
screen and names the author only when it is someone else. The SPA and the
workflow pin the shared shape against each other from both languages
(`tests/test_burn_video.js` parses the YAML's run-name back;
`tests/test_burn_workflow.py` pins the separator, the shortest clip and the
retention).

**Where the subtitles go is a setting of the render, not a third errand.** A
tick box under the item orders the next render — whole or fragment — with the
subtitles below the picture (`layout=below`). What is ordered is decided in
`site/js/burn_below.js`: the theme on screen, the device's own below size
(`sy.fs_below_scale`, the handle's key), and the frame. The frame is "this
screen", which is **not** `screen.width × screen.height` everywhere: a notched
laptop reports the whole panel while fullscreen fills the area under the notch,
and a phone without the Fullscreen API fills the viewport. So the page records
the player container's size each time fullscreen-below settles
(`sy.fs_below_box`) and orders that. Before the first record the answer is
the screen's own size where the browser can hand the screen over, and the
window's where it cannot. The band on screen pads its sides down to the burner's
wrap limit, as the overlay layout does, so the render breaks every line where
the screen broke it — `tests/test_burn_below_fidelity.py` compares the two in
pixels, libass against Chromium.

**Another screen's frame is tried on, not described.** The line under the tick
box opens the **frame preview**: `#view-preview` wears the fullscreen class and
the below layout inside a box of the chosen shape (`[data-fs-frame]`), over a
scrim that carries the toolbar — this screen, then a short list of common
ones. Nothing is rebuilt for it: fullscreen-below is laid out from the player
container, so a box is all it takes, and the player, the band and the size
line in it are the real ones. Two things differ, both on purpose. The size
dragged there is the **render's**, kept with the chosen frame and never
written to the device's own (`js/preview_resizers.js` hands it over instead
of storing it); resetting the line goes back to following the device. And it
is a **modal that borrows a layout**, not a fullscreen: everything that reads
the fullscreen class to mean "someone is watching" — the cursor's idle shield,
the touch exit, marks made in the background, F and a double click, the box
recorded for "this screen" — asks `fsFramed()` first and stays out.

The fragment panel is deliberately **not modal**: the reviewer finds the
boundaries by playing and seeking the player underneath it, and its buttons read
the player's position at millisecond precision. It refuses what the workflow
would refuse — a render already in flight, edits still syncing, the wrong
language, an impossible span — before anything is dispatched.

### Typo hints

Words that neither a general Ukrainian dictionary nor this project's own
vocabulary knows are underlined, live in the subtitle editor: for everyone, with
a switch in the gear menu.
Neither source alone is usable here: the dictionary flags every transliterated
term (`Ґрантхі`, `абхішека`), and a bare corpus without morphology flags every
inflected form. Their intersection is what makes the hints quiet enough to leave
on. Measured on a real reviewer PR, 11 flags across 403 edited blocks, all 11
genuine, where the dictionary alone gave 55. Across the whole approved corpus —
2.4M words in 521 files — it flags 20 occurrences, and every one is a real
defect: a Latin letter alone in the place of a Ukrainian word (below).

That last figure says little about a new talk, since the list is built from the
corpus itself. Judged without the words that only it has, a talk gets 12 marks
(the median of 182): names, places, mantras and the odd real slip. One in
fifteen gets over 50, and three with long mantras 300 to 430. They last until
`wordlist-refresh.yml` takes the talk's words in, right after it lands, and the
page is loaded again.

Both sides ask their own question of the same word. The dictionary is asked
about it AS WRITTEN (it holds `Лакшмі`, not `лакшмі`, and keys its apostrophes
with `'`); the wordlist is asked about the folded form. `tools/build_wordlist.py`
judges the corpus by exactly that rule, so a word is never in neither place:
lowercasing before asking once underlined 610 forms of this material's own
vocabulary — `Ісус`, `Христос`, `Крішна`, `Лакшмі`.

What this cannot do is judge a name by its case. The list is keyed by the folded
form, so a name the corpus writes lowercase somewhere legitimate — `лакшмі` in a
mantra, `деві` in `Сарва деві дева` — is thereafter accepted in lowercase
everywhere. Capitalisation of the sacred vocabulary stays a matter for the
language review (`glossary/AGENTS.md`), not for these hints.

A word mixing Cyrillic and Latin is flagged without asking either source: it is
wrong however its pieces are judged, and the corpus holds no legitimate word of
that shape. Read as Cyrillic only, `Mати` left the fragment `ати`, which the
builder then shipped as vocabulary — so the most invisible typo in the language
was also the one the hints could never see.

A Latin letter standing alone where a Ukrainian one-letter word belongs —
`дочки, a також`, `. A чистота`, `«O, ця людина»` — is the same typo with no
word around it to be mixed with, and is flagged the same way, asking neither
source. Here the letter alone decides nothing, because the talks also write
lone Latin letters on purpose: of the 95 in the corpus (2.1M tokens, 462 files)
75 are meant — formula letters (`діаметр D`), axes (`вісь y`), grades (`«B+»`),
initials (`M.A.D.`), a house number (`4A`), a numeral (`Генріх V`). What decides
is the position such a word takes:

- the letter is the twin of `а`, `і`, `о` or, as a capital only, of `У`, `В`;
- it stands free, and the next word follows directly (a comma may come between)
  and is Ukrainian — which leaves alone an initial before its full stop, a list
  marker before its bracket and the article of an English phrase;
- a capital counts only where a sentence opens: the start of the text, after
  `.` `!` `?` `…` `:`, or right after an opening quote or bracket. Anywhere else
  a lone capital is a label — `вітамін A`, `Карл I`.

On the corpus that flags 20 occurrences, all in one talk and all real, and none
of the 75. The real one-letter words stand in that position 99% of the time in
lowercase and 98% as capitals, so little is lost to it. What it gives up on
purpose: lowercase `y` for `у` (`вздовж осі y всередину` is an axis in exactly
a word's place), a capital in mid-sentence, a letter followed by anything but a
space or a comma (`О!`), and one that ends its block.

It stays a hint and is not a `tools.text_normalize` fix. A rewrite of a
lookalike is as invisible as the slip itself, so a wrong one would never be
noticed, and this material does put single Latin letters between Ukrainian
words. The wordlist needs nothing for it: the builder reads Ukrainian words
only, so a Latin letter can never become vocabulary.

- `site/dict/uk_UA.{aff,dic}` — vendored hunspell dictionary (MPL 1.1, `dict_uk`)
- `site/dict/uk_UA.dawg` — the 3.5 million word forms that dictionary accepts, as
  one graph of letters the page walks where it lies (`site/js/typo_dictionary.js`
  has the format). The page used to expand the hunspell files itself, with the
  vendored typo.js, for 2.5–4.5 s and 0.4–1.1 GB on every start.
  `tools/build_typo_dictionary.js` does it once, ahead of time and with the same
  typo.js, so which forms are words is still decided in one place;
  `tests/test_typo_dictionary.js` rebuilds the file and compares the bytes
- `site/dict/words_uk.txt` — only what that dictionary MISSES, built from the
  talks and the glossary by `tools/build_wordlist.py`. It stays a file of its own:
  it grows with every talk, and inside the graph each growth would send every
  translator the whole dictionary again
- `site/js/typo_worker.js` — holds both, off the main thread. The first Ukrainian
  text there is to edit starts it, so a viewer fetches none of this. A dictionary
  that could not be fetched turns the hints off until the next screen, never in
  storage: one failed request would then end them for good. It keeps the
  dictionary itself, in a cache of its own that outlives the service worker's
  versions, and the service worker lets that one request through: Firefox stops a
  service worker 30 s into an answer, and a download it hands over dies with it —
  on a slow link, every one of them
- `site/js/typo_hints.js` — which words to flag (pure; twin of the tokenizer in
  `tools/build_wordlist.py`, pinned by `tests/fixtures/wordlist_normalization_cases.json`)

Painting goes through the CSS Custom Highlight API, so the text is decorated
where it stands — no wrapper element, and therefore no disturbance to the caret,
the undo stack, or the text the edit store saves.

### The words being said

With a video open over the transcript review, the subtitle block being said is
marked where it stands in both columns. The `current` edge names the paragraph
only, and a quarter of them run for over a minute.

The subtitles are cut out of the transcript, so a block's text is a verbatim run
of it, and `placeSubtitles` (`site/js/paragraph_timing.js`) finds it by the same
matching that gives the paragraphs their times. Each column is marked by the
subtitles in its own language — `final/uk.srt` on the right, the file
`resolveReviewSourceSrt` names on the left — so nothing is aligned across the
languages, and the two marks need not hold the same clause. In the corpus 99.8%
of the Ukrainian blocks and 98.3% of the English ones have a place; the others
mark nothing.

The place is looked up in the text the cells hold at that moment, not in the
files, so edits, reverts and a redrawn grid need no bookkeeping. The mark is
painted the way the typo hints are, and under them.

In a paragraph taller than the room under the video, Follow keeps the words the
voice is at in sight, in a silence the last ones it said, not the middle of the
paragraph. That makes it scroll far more often than once a paragraph, so it has
to let go for good when the viewer scrolls, during a scroll of its own as well.
The wheel and a finger say so themselves, but not over the player, whose frame
keeps them, and a key and the scroll bar say nothing. There the page's place
tells: one that gets further from where it was sent, or stops short of it, is in
the viewer's hands, and one still moving a second later is not scrolled again
until it stops.

Play, a seek, Enter after a correction and the splitter let go take Follow up
again, often with the page still gliding from the scroll before. That glide says
nothing against Follow, and Follow waits for the page to come to rest, by a timer
of its own, because a paused video tells of a new place only once. What does is a
move begun after the viewer asked, or one that goes on for longer than a glide.
YouTube tells of a play only once the video has buffered, up to a second and a
half after the press, and the viewer may have scrolled on by then: its adapter
says how long ago the press was, and the ask counts from there.

A click on a word of the original plays from it. When the word is said is read
off `source/whisper.json`: what whisper heard is paired with the transcript on
the click, for ten seconds around the word's own subtitle (`wordStartMs`). The
subtitle alone is too short to pair well, and some videos' subtitles run seconds
off the voice for minutes on end; further off, the same words are said again. A
word whisper heard otherwise plays from the nearest one before it in its
subtitle. The page stays where the reader is as long as a line of the subtitle
being said is in sight, and then Follow takes over again.

### Experimental features and the speech map

A checkbox under expert mode, off by default, holds what is still being tried
out: seen only in expert mode, and nothing under it loads or draws while it is
off. The one feature there is the speech map (`site/js/speech_map.js`): the
whole recording as a strip under its player, in the preview and in the review,
with where whisper heard speech, where a subtitle is on screen and where the
transcript's paragraphs begin.

It draws what is there and marks nothing as missing. Of the 286 hours of speech
in the corpus 18% has no subtitle, and 86% of that is a puja's singing and
ceremony around the talk that was subtitled, so a warning would be false nearly
wherever it stood. Speech is drawn only together with the subtitles, and a map
that cannot have one of the two goes away: half of it would read as a finding.

Nothing is prepared for it. The page reads the same `whisper.json` the words
above are timed by, in one request for both, 77 KB for the middling recording;
a file of its own would have to be built and kept in step for 354 of them. A
video without a `whisper.json` has no map.

The strip holds no clock. The page calls its `refresh()` whenever something may
have changed, up to every frame, and it draws what is new. After a seek the
player goes on telling the old time for a while, so the playhead stays where it
was sent until the player gets there, two seconds at most. Tabbed to, it takes
the keys a slider does and leaves the page its Space; a press leaves the page all
of them, since Page Down is how one reads on in the review.

### Video tutorials

The tutorials are not this repository's: `sy-tools/sy-help` holds their
catalog, files, subtitles and the workflows that publish them (its README says
how). The portal only renders that repository's `catalog.json` from its Pages
site, in a sheet over the current view (`site/js/help_sheet.js`): a portal
installed on an iPhone's home screen opens a link in Safari, which shares none
of its storage, so a separate page would find the gate locked and the session
gone. The sheet opens behind the same passphrase gate as the translation pages.

Whoever can push to the help repository also gets an Edit mode
(`site/js/help_admin.js` + `help_admin_view.js`) that commits `catalog.json`
and uploads new recordings with their own sign-in. A browser cannot upload a
release asset (no CORS on `uploads.github.com`, nor on Git LFS), so a recording
goes up as 30 MiB git blobs to an `inbox/<file>` branch that the help
repository's ingest workflow publishes.

The service worker leaves `<video>`/`<audio>` and any `Range` request to the
network (`bypassesWorker` in `site/js/sw_routing.js`): answering them through
the worker broke seeking after a pause.
It leaves every `network-only` request (`pickStrategy`) there as well: Firefox
stops an idle worker after 30 seconds, and a longer download relayed through it
is cut at that moment.

### Share links

The preview's share button copies a link to the video on screen, for anyone
to watch without the passphrase — the way an unlisted video is shared:
knowing the link is the whole permission. It opens one thing, the player in
the fullscreen layout the sender picked, and offers no way into the rest of
the app (`#/s/<token>`, `showShare` in `site/index.html`).

- **What the link holds** (`site/js/share_link.js`): a token for the talk and
  video — the first 10 hex digits of SHA-256 of `<talk>/<video>`, so no id is
  in it and it stays short — and, each only when it is not the default, the
  branch (masked like a `video_ref`: obfuscation, not secrecy), the subtitle
  language, size and start, the layout, and the theme the sender chose on the
  portal (auto, the default, follows the viewer's device; the viewer's own
  stored theme is left alone and comes back when they leave the link). The size is where it starts: the
  viewer can still drag it, and it is never stored as theirs.
- **Which text it shows.** The files of the branch the sender had on screen,
  or of the sender's edit-sync branch once their edits are on it; the button
  waits while edits are on screen that are still on their way to it. A sender
  who cannot sync (signed out, no write access) has edits that reach no
  branch: the link shows the text without them, and the copy says so. A branch is shared
  to show work not merged yet; once it is merged and deleted, the link falls
  back to `main`, where that work now is. A share never shows anyone's local
  edits: it takes the watch page's path through `showPreview`.
- **Finding the video.** The deploy leaves a copy of what the link shows,
  `shared/<token>.<language>.json`: the title, the masked `video_ref` and the
  subtitles. A link to `main` opens from it with no call to GitHub's API,
  which answers an address 60 times an hour without a sign-in, and a phone
  carrier puts many viewers behind one address. So the text is as new as the
  last deploy, and every change of a `final/*.srt` on `main` starts one. For a
  branch, or where there is no copy, the app reads the branch's tree (one API
  call), hashes each video that has subtitles until one matches, and reads that
  talk's `meta.yaml` and SRT at the tree's commit. Nothing else loads.
- **Messenger previews.** A crawler reads Open Graph tags from the page a URL
  names and runs no JavaScript, and a fragment never reaches a server. So the
  link names a static page, `s/<token>/`, which `tools/share_pages.py` writes
  at deploy for every video with subtitles on `main`, with the talk's title
  and the YouTube frame (the app's icon where there is none). The page shows
  the app inside itself (an iframe filling it) rather than forwarding to it:
  the address in the browser stays the one with the card, so a viewer who
  passes it on from the browser passes the card on too — the app's own
  address hands on `#/s/...`, of which a crawler sees nothing. The page is
  laid out under the notch too (`viewport-fit=cover`): without it, a Home
  Screen app launched upright and then turned shows black bands beside the
  page. The frame passes the safe areas on to the app, whose own padding
  keeps the picture clear of the notch; the page's background is the player
  surface in the link's theme, the colour that padding has. Never a meta
  refresh either: Telegram follows it to a page without the tags. A video
  with subtitles only on a branch has no page; `site/404.html` shows its link
  the same way, without a card.
- **On an iPhone's Home Screen.** Safari there has no Fullscreen API, but a
  page added to the Home Screen opens with no browser bars, so the share page
  (and `404.html` for a branch link) declares itself an app: Apple's tags,
  the app's icon, and as the label the talk's name before its subtitle and its
  date — never a video's own title, often an archive label. It names
  **no manifest**: with one, Safari saves its `start_url` for the icon instead
  of the address on screen, and a static file per video cannot carry the
  link's query (layout, size, language, theme). The link's moment holds for
  the icon's first launch only; after that the app resumes where the viewer
  left off.
- **No fullscreen of the player's own** — here as in every player of the app
  (preview, watch page, review): the iframe gets no fullscreen permission
  (`PLAYER_ALLOW`) and YouTube `fs=0`, so neither YouTube nor Vimeo offers its
  button. It would show the video alone, without the subtitles. The page's own
  fullscreen keeps them.
  WhatsApp reads `robots.txt` at the origin root only, the one in
  `sy-tools/sy-tools.github.io`, which has to allow `/sy-subtitles/s/`.

## Review Tracking

```
Pipeline completes → creates Issue (review:pending)
                          │
Reviewer assigns self ────► Action: label → review:in-progress
                          │         JSON updated
Reviewer closes Issue ────► Action: label → review:approved
                                    JSON updated
SPA reads review-status.json → shows badges
```

### Where the statuses live: the `state` branch

`review-status.json` is published on `state`, an orphan branch that holds the
file and no code. `sync-review-status.yml` pushes to it directly with
`GITHUB_TOKEN` (`.github/scripts/push-state.sh`): no pull request, no `gate`
run, no commit on `main`.

**Why not `main`.** The statuses are derived from issue labels and nobody
reviews them. On `main` every label change cost a bot PR and a full `gate`
run, and moved the head of the code history for a file that is not code.
Git stays the only backend: a branch needs no service to run and none to
trust.

**Races.** Nothing serializes a direct push but the remote, which refuses one
whose base has moved. `push-state.sh` answers a refusal by starting over —
the issues are read again — and never by forcing or rebasing. Every run reads
every issue and takes only the entries no issue covers from the file as the
branch holds it, so the reading taken last is the right one, and a file
computed before the commit it would land on is stale by construction. The
job's concurrency group only spares attempts; correctness does not rest on
it. Statuses that did not change produce no commit.

**Every waiting sync runs.** The group keeps every waiting run
(`queue: max`), and not for the statuses: a sync that replaced a waiting one
would publish the same file. It is for the run the sync closes.
`subtitle-pipeline.yml` and `talk-operator.yml` call this workflow as their
last job, a replaced job ends `cancelled`, and the whole run with it — a
pipeline that has translated, built and committed its talk would be shown in
the SPA as cancelled, to be started again. A sync whose turn comes after another
has published finds nothing changed and pushes nothing, so a burst costs one
short job per arrival and no extra commits. A queue holds 100 runs and
cancels an arrival past that, which is one reason the label edits are a job
outside the group.

**Reading.** The SPA reads the file from `raw.githubusercontent.com` by
branch name (`site/js/review_status_source.js`) and spends no API request on
it. An anonymous visitor has 60 an hour, the tree listing takes one per load,
and GitHub counts a conditional request answered 304 against an anonymous
client just like a 200 — only an authorized 304 is free (measured
2026-11-28). The price is the raw CDN, which may answer up to five minutes
behind a push and cannot be told to look again. So freshness is kept by never
going backwards: the writer stamps each file later than the one it replaces,
and a browser replaces the copy it holds only with a later one. A signed-in
session does not wait for any of this — it overlays the issues themselves
(`site/js/review_status_live.js`).

**Only there.** No other ref carries the file — `main` included — and the
script that writes it takes the path it rewrites as a required argument, so
no run can drop a copy into a checkout of `main`. A read of `state` that
fails leaves the SPA with the statuses it already holds, or with none on a
first visit; it shows no error. Should the branch ever be lost, the next run
rebuilds it from the issues alone: an entry that no issue covers is not
recovered.

### Finalization (operator)

The operator holds a talk before and after the translator: runs the subtitle
pipeline, then reviews the translator's edits, runs QA and delivers the files
to Amruta. Each talk gets a second issue, `Operator: {talk_id}` (label
`talk-operator`, assignee from `roles.yaml`), driven by `talk-operator.yml`
and `subtitle-pipeline.yml` through `tools/talk_operator.py`:

| `op:*` label | Set when |
|---|---|
| `op:pipeline` | a new `talks/*/meta.yaml` lands on `main` (a push, so hand-pushed talks count) |
| `op:translator` | `subtitle-pipeline.yml` opened `Review:` — all subtitles built; talks added before this stage get their issue here |
| `op:review` | a translator `sync/{login}/{talk_id}--*` PR leaves draft. A PR whose target is English (`transcript-en`, `{video_slug}-en`) is the operator correcting the sources, not translation: it changes no label, and an open one never counts as "another ready PR" |
| `op:qa` | that PR merged and no other ready (non-English) sync PR is open, or the operator added `op:take` at `op:translator` (the edits landed without a translator PR); either way the bot also closes `Review:` with `review:approved` |
| `op:take` | a trigger, not a stage: the operator's "Take to QA" in the SPA; the bot removes it, and from anyone not in `roles.yaml` or at any other stage it changes nothing else |
| `op:qa-passed` | the operator: QA done |
| `op:ready` | `tools/amruta_package.py` committed `talks/{id}/_for_Amruta/` and posted the Gmail compose link |
| `op:delivered` | the operator closed the issue from `op:ready`; `amruta_delivery` (date + package commit) appended to `meta.yaml` |
| `op:back-to-qa` | a trigger, not a stage: the operator's "Back to QA" on a sent (or packaged) talk; the bot reopens the issue at `op:qa`, so the ordinary cycle rebuilds `_for_Amruta/` from `main` and the next close appends a second `amruta_delivery` entry. Same trust rule as `op:take` |

Labels are the state. The workflow edits issues with GITHUB_TOKEN, which
fires no other workflow — so the bot sets `review:approved` itself and its
`status` job calls `sync-review-status.yml` explicitly. `review-status.json`
keeps `status` as the translator's state (the SPA reads it) and adds
`operator_stage`, `operator`, `operator_issue` when an `Operator:` issue exists.

How far the pipeline got is not a label: the SPA reads it from the artifacts
(`whisper.json`, `transcript_uk.txt`, `review_report.md`, `final/uk.srt`), so a
partial or failed run cannot leave a stage that lies. The SPA's operator mode
splits `op:pipeline` into "New" (no artifact) and "Pipeline" (some), and places
talks without an `Operator:` issue the same way (`site/js/operator.js`).

Only an operator acts: anyone with triage access (translators push their sync
branches here, so they have it) can add `op:qa-passed` or close the issue, so
the workflow checks the event's sender id against `roles.yaml`. A non-operator's
`op:qa-passed` is removed, and a non-operator's close at `op:ready` is reopened;
neither packages nor records anything.

Spending Claude tokens is a role too: `subtitle-pipeline.yml` lets a run that
translates, reviews or builds start only for an operator flagged `llm: true`,
matched by the numeric id of whoever triggered it. It reads `roles.yaml` from
`main`, never from the dispatched ref, where any writer could grant themselves
the flag. The two jobs that hold the Claude token ask again, because "Re-run
job" keeps the first job's answer. Whisper-only and dry runs stay open to every writer.
