# EN source check — design

Status: design, awaiting the owner's approval. Nothing is built yet.

Each statement below is marked where it matters as **owner** (decided by the
project owner in the design conversation of 2026-11-28) or **call** (a decision
made while writing this up, open to correction).

## Intent

A talk is translated from `transcript_en.txt` and timed from the EN SRT (or
from whisper). Nothing checks that those sources say the same thing as each
other or as the recording. When they do not, the defect is translated, timed
and reviewed before anyone notices — if anyone does.

A real case, found by a rough measurement and then confirmed by reading the
files: in `1982-07-11_From-Heart-to-Sahasrara` a sentence stops at the end of
transcript line 38 ("If you read in the newspaper") and resumes at the start of
line 49 ("morning till evening one good news will come…"). The ten paragraphs
between them (lines 39–48) are a copy of lines 52–61, where they are spoken
(at 38:53; the resumed sentence at 36:37). The Ukrainian translation was made
from that text.

The EN source check is a stage that runs before a talk is ready for the
translator and tells the operator whether the English sources agree, so the
translator's input can be trusted. (**owner**)

## Goals

1. When a talk appears on `main`, a run starts by itself: whisper for the
   talk's videos, then a comparison of the EN transcript, the EN SRT and
   whisper. The operator sees its state in the SPA, as they see the pipeline's
   today. (**owner**)
2. The run ends in one of three outcomes (**owner** for the outcomes, **call**
   for the names):
   - `clean` — the operator may start the translation pipeline, as today;
   - `attention` — something was found that needs a person; the operator can
     read what;
   - `failed` — the check could not be made (a source is missing or unusable);
     the operator can read why.
3. An `attention` is resolved through git, never by a separate "looked at it"
   state: the operator corrects the EN transcript (or the EN SRT), or declares
   the difference as known in the talk's `meta.yaml`. The check is then
   recomputed and its verdict is whatever it computes. (**owner**)
4. A pool of verified talks can be prepared from the existing corpus by running
   the same check over it. (**owner**)

## Non-goals (this version)

- **No change to what a translator can see or take.** Restricting visibility to
  verified talks comes only after the function has been built, worked with, and
  a pool prepared. (**owner**)
- **Starting the translation is never blocked.** The verdict informs the
  operator; it gates nothing. (**call**, following from the owner's flow)
- **No dedicated findings screen in the SPA.** The owner's choice for reading
  findings next to the text and the video is a third mode of the review screen;
  it is deferred until the modularization of `site/index.html` is complete.
  (**owner**)
- **No automatic re-translation** when the EN transcript of an already
  translated talk is corrected. For a talk no reviewer has touched, the operator
  re-runs the pipeline; for a talk with reviewer edits, the Ukrainian is fixed
  by hand. (**call**)
- No cross-language comparison of any kind. The check is English against
  English.

## Anti-goals

These would make the feature a failure even if it works as specified.

- **An unearned `clean`.** A talk must never read as clean because a source was
  missing, empty, in another language, or belonged to a different recording.
  Those are `failed` — except a missing EN SRT, which is checked against
  whisper alone and always says so (see "No EN captions").
- **Attention fatigue.** If nearly every talk is `attention`, the verdict
  carries no information. See "Evidence" — the naive rule does exactly that.
- **The tool editing sources.** It reports. It never changes a transcript, an
  SRT or `meta.yaml`.
- **A blanket switch.** No per-talk "skip the check" or "accept everything"
  flag. A declared difference names the content it accepts.
- **Verdicts as pull requests into `main`.** The verdict is derived from the
  sources; it does not belong in `main`'s history.
- **A stale verdict that looks current.**

## Evidence

A throwaway measurement (plain word-level `difflib`, nothing verified by ear)
over the corpus on 2026-11-28: 160 talks, 207 videos with all three sources,
109 talks in which every counted video has both an EN SRT and whisper.

| Class | How often | What it turned out to be |
|---|---|---|
| Transcript passage (≥ 8 words) carried by no video | 74 of 109 talks | A mix: large real passages (one talk: 1,610 words in 3 passages) and editorial lines ("end of side one of tape", a translator's interjection, a title line) |
| Speech both the SRT and whisper carry, absent from the transcript | 40 of 207 videos | Rare and the most valuable — but the confirmed example above was *mislabelled* into this class: the text is in the transcript, in another place |
| Small wording differences, SRT and whisper against the transcript | median 4 per video | Mostly trivia (`there is`/`there's`, `a`/`the`, spelling), occasionally substantive |
| Passages only whisper hears | 185 of 207 videos | Noise. Whisper reproduces only about 78% of the SRT's words (median) |
| Sources that do not describe the same recording | 4 videos | Whisper nearly empty, or 1–2% overlap with the SRT |

Under "any finding means attention", 22 of 109 talks would be clean.

What this fixes for the design:

- A monotonic global diff cannot see a passage that moved; it reports it twice,
  as missing and as extra. Order needs its own class.
- Whisper is a witness, not the truth. Whisper alone raises nothing.
- Word-level differences must not decide the verdict.

## Constraints

- **Git is the only backend.** Derived state goes to the `state` data branch by
  a direct push through `.github/scripts/push-state.sh`, whose rule is: a
  refused push starts over, generator included; never a force push. See
  `ARCHITECTURE.md`, "Where the statuses live".
- **The SPA reads `state` from raw by branch name** — free, and up to about
  five minutes behind. (**owner**) Nothing may depend on that read being fresh.
- **No real video or file id in anything pushed** — not in a report, a log, a
  fixture or a commit message. A report names a video by its slug.
- **The same view of the text as the builder.** The transcript is loaded
  through `tools.text_segmentation.load_transcript`, and the EN SRT is the one
  `tools.srt_utils.timing_en_srt` returns (`final/en.srt` when present, else
  `source/en.srt`).
- **`tools.video_roles` is the one interpreter of `meta.yaml` `sync:`.** A video
  declared `ignored` is not checked. A talk's transcript may be shared between
  several videos (`independent` slices), so "carried by no video" is judged
  across all the talk's counted videos, not per video.
- **Sources arrive at different times.** A YouTube talk's EN captions may appear
  days after the talk; some videos cannot be downloaded by GitHub's runners at
  all, and their `whisper.json` is produced by `tools.local_whisper` and
  committed by hand.
- **Monolingual alignment by script is allowed; proportional timing is not.**
- **Measure before fixing a threshold.** A threshold that applies to every talk
  is set from the real tool's numbers over the corpus, shown to the owner, not
  from the spike above.
- Repository rules apply: test-first, English everywhere outside translated
  content, SPA logic in `site/js/` modules, a styleguide entry for any new
  component or colour token, and the workflow index in `CLAUDE.md` kept in
  lockstep.

## Approaches

**1. A mode of `subtitle-pipeline.yml`, the report in the talk folder.** A
check job after whisper; a new talk starts the pipeline in a "whisper and
check" mode; the report is committed to `talks/{id}/` by the bot PR that
already carries `whisper.json`. Fewest new parts. But the 1,700-line workflow
grows further, every recheck after a correction is a bot PR and a `gate` run,
and the SPA must read each talk's report separately to show verdicts on cards.

**2. Its own workflow, the verdict on the `state` branch.** A separate
workflow starts whenever one of the check's inputs changes on `main`, calls the
reusable `whisper.yml` when whisper is missing, and pushes verdicts and reports
to `state` without a PR. Each record carries the blob shas of the inputs it was
computed from. One more workflow, and it depends on the `state` branch.

**3. Computing in the browser.** Rejected: one more Python/JS twin, whisper
files of up to a megabyte per video, and no verdict on the index without a
precomputation.

**Chosen: 2.** (**owner**) The verdict is purely derived from the inputs —
exactly what was just moved off `main` for review statuses — and rechecks will
be frequent while the pool is prepared.

## Design

### The check (`tools/`, deterministic)

A CLI, `python -m tools.<name>`, given a talk directory. No LLM.

- **Method (call).** Each transcript paragraph is located on a video's timeline
  by anchoring it in that video's EN SRT, rather than by one global diff; the
  word-level comparison then happens inside the located span. Whisper is aligned
  to the same timeline as a second witness. Order, absence and extra speech then
  fall out of where paragraphs land.
- **Finding classes.**

  | Class | Meaning | Decides the verdict |
  |---|---|---|
  | not in video | a transcript passage no counted video carries | yes |
  | not in transcript | speech both the SRT and whisper carry that the transcript lacks | yes |
  | order | the transcript's order differs from the order spoken | yes |
  | not in subtitles | a passage the transcript and whisper both carry that the video's EN SRT lacks — the build would time it from an SRT that does not contain it (**owner**) | yes; resolved by correcting `final/en.srt` |
  | wording | SRT and whisper agree against the transcript on fewer words than make a passage: reworded, added or left out | no — listed only |
  | whisper only | a passage only whisper hears | no — not reported as a finding |

- **`failed` rather than a finding** when the check cannot stand on its inputs:
  no EN SRT and no whisper for a counted video, whisper in another language or
  nearly empty against the SRT, or an SRT and whisper that do not overlap.
  Which missing input is tolerable (for example an SRT that has not been
  published yet, with whisper present) is the builder's to settle from the
  corpus, under the anti-goal "an unearned `clean`".
- **Talks the check does not apply to.** (**owner**)
  - A talk with no counted video (text-only — a letter) has no whisper and no
    check: no record, no node. The rule is the existing `text_only`
    (`tools/video_roles.py`, `site/js/pipeline_stages.js`).
  - A talk whose `meta.yaml` declares a `language:` other than `en` (two today,
    both `hi`) is spoken in another language: its EN transcript and EN SRT are
    translations, and whisper cannot witness them. The owner's rule: use an
    existing signal if there is one, else a new state. `language:` is that
    signal. For such a talk the check compares the EN transcript with the EN
    SRT only, without whisper (**owner**): "not in video", "order" and "not in
    subtitles" are judged between the two translations, and nothing is judged
    against the sound. No new state is needed.
- **Whisper as a witness (owner).** Whisper alone never raises a finding where
  an SRT exists; anchoring is on the SRT, whisper confirms. What it does wrong
  and what follows:
  - invented text in silence or music — raises nothing (whisper alone);
  - a loop repeating a real phrase — must not move an anchor; anchors come
    from the SRT, and a repeated whisper phrase counts once;
  - speech it does not hear (VAD, quiet audio) — the real risk, on a video
    without an SRT, where a transcript passage would read "not in video".
    Such a finding is marked "witness: whisper only" in the report and has its
    own thresholds, set from the corpus;
  - another language than the talk's — `failed` with that reason. (No whisper
    in the corpus is in another language today; the rule is pinned by a
    synthetic test.)
- **Text that is not expected in the recording (owner, after the corpus
  run).** Transcript text marked as not speech — in brackets or parentheses,
  or a speaker's name before a colon — and a first body line that repeats the
  talk's header (title, place, date) are not looked for in the video. Both
  were the most frequent false `attention` on the corpus.
- **Thresholds (owner, after the corpus run).** A passage is at least 8 words;
  a finding witnessed by whisper alone is at least 30 words.
- **No difference is left out for its length (owner, once the lists were in
  use).** Every listed difference is listened to, so the list is read as
  complete. Wording therefore ends where a passage begins: a difference is
  wording while neither side of it — the words written, the words spoken — is
  long enough to be a passage, and the two share the one threshold (**call**).
  The written side is counted as a passage is, in words meant as speech: a
  note in brackets inside a difference adds nothing to its length (**call**).
  A difference that lies inside a passage already reported for the same video
  belongs to that finding and is not listed a second time (**call**). Words
  left out at a paragraph's edge beside a longer run the subtitles add are
  one rewording only if whisper carries them as one; when it does not, the
  run is as likely a note or another speaker's remark, and what was left out
  is asked for on its own, as it was before the run could be wording at all
  (**call**). Length is all this settles: a difference is still listed only
  when whisper carries the subtitles' words exactly, and most of the longer
  ones stop there.
- **Every finding is located twice**: by transcript line (the file's own line
  numbers) with a short quote, and by video slug and time.
- **Output.** A machine-readable report and a Markdown rendering of it, plus
  the verdict and the blob shas of every input read (`transcript_en.txt`, each
  video's SRT and `whisper.json`, `meta.yaml`).

### Getting out of `attention` (owner)

Every way out is a change on `main`; the report names the ones that apply to
each finding.

- **The transcript is wrong** — correct `transcript_en.txt` in place.
- **The subtitles are wrong** — the check reads the SRT the build is timed
  from (`timing_en_srt`: `final/en.srt` when present, else `source/en.srt`)
  and the report says which file it read. `source/en.srt` is never edited; a
  correction is a `final/en.srt` for that video (every video, derived ones
  included, has its own). Small corrections are made in the SPA's subtitle
  editor, which already writes `final/en.srt` through a PR. Nothing syncs the
  EN transcript with the EN SRT (`sync-subtitles.yml` handles Ukrainian only);
  keeping them consistent is this check's job.
- **A large passage is missing from the subtitles** (one talk's SRT ends at 48
  minutes of a longer recording) — not fixable by hand. Its exits: build the
  missing part of `final/en.srt` from the transcript and whisper by a
  monolingual alignment script, reviewed in a PR; or time that video from
  whisper (`timing_source=whisper`); or declare the gap when it is legitimate
  (the subtitles deliberately cover only the talk). The alignment tool is a
  separate piece of work, decided after the corpus run shows how many videos
  need it.
- **Whisper is wrong** — re-run whisper for the video (`whisper.yml` has
  `force`), or declare the difference.
- **The difference is legitimate** — declare it (below). The report gives, for
  each finding, a ready-to-paste `meta.yaml` fragment that names the content;
  the operator adds the reason.

### Declaring a known difference

- Lives in the talk's `meta.yaml`, is reviewed in a PR like any other change,
  and is read only by this check. (**owner** for "through git, in `meta.yaml`")
- Names what it accepts — the passage, or the time span on a named video —
  with a short reason. Editorial lines in the transcript ("end of side one of
  tape") and speech that is legitimately not transcribed (a recitation after
  the talk) are the two cases seen so far.
- An English translation, in the transcript, of a part spoken in another
  language is declared too; the check does not try to recognise it.
  (**owner**, after the corpus run)
- An order finding is not something to declare away by default; whether a talk
  whose tapes are legitimately out of order needs a declaration is the
  builder's to raise with the owner if the corpus shows such a talk.
- The key name and shape are the builder's. The existing `subtitle_omit:` list
  holds Ukrainian remarks and changes the block cut when edited, so it must not
  be reused or touched as a side effect.

### The workflow

- Starts on a push to `main` that changes any input of the check
  (`transcript_en.txt`, an EN SRT under `source/` or `final/`, `whisper.json`,
  `meta.yaml`), and by manual dispatch for one talk or for all. (**call**)
- For a counted video without `whisper.json` it calls the reusable `whisper.yml`
  — whisper becomes required for every counted video; today talks timed from an
  EN SRT skip it. (**call**; the owner's flow names "whisper + the comparison
  script") `whisper.json` keeps reaching `main` the way it does now, and its
  arrival is itself an input change that reruns the check.
- A video whisper cannot be produced for on a runner ends as `failed` with that
  reason, until a hand-committed `whisper.json` reruns the check.
- **No EN captions (owner).** The check never fetches captions and never
  writes to `main`; it works with what `main` holds. Since the move to YouTube
  (2026-11-20) every `source/en.srt` arrived with the talk itself, and the
  pipeline's second request ("Fetch late EN captions") has not brought one: 15
  counted videos have no EN SRT, 12 of them already through the pipeline. A
  video without an EN SRT is checked against whisper alone: "not in video" and
  "order" are judged, "not in transcript" and "not in subtitles" cannot be (they
  need the SRT), and the report and the SPA node say "no EN subtitles", so
  the result never reads as a full check. Captions that arrive later are an
  input change on `main` and rerun the check.
- A run whose inputs are unchanged produces identical records and therefore no
  commit.
- Publishes to `state`: one index file with a record per talk (verdict, counts
  per class, input shas, when computed) and one report per talk in both forms.
  Concurrent runs for different talks must not lose each other's records.

### The SPA (this version)

1. **A node in the card's pipeline row** for the check, between "added" and the
   translation, with four states: `clean`, `attention`, `failed`, and "being
   computed". The row is drawn by `site/js/pipeline_view.js`.
2. **"Being computed" is decided in the browser**: the record's input shas are
   compared with the blob shas the SPA already has from the tree listing. A
   record computed from other inputs is shown as pending, never as current.
3. **Reading the findings (owner, after the modularization).** The review
   screen has a third mode, the findings: each finding with its transcript
   line, its video and time, and a click that moves the docked player there.
   Both the card's verdict mark and the pipeline node open that mode; the
   Markdown report on `state`, rendered by GitHub, is linked from the mode's
   header. The screen never opens on the findings by itself, however it was
   left: only the mode list, a mark or an address that names them does.
   (**owner**)
4. **The review screen opens for a talk that has anything to review (owner):**
   the Review action is offered when the talk has an EN or a UK transcript, or
   subtitles — today it needs both transcripts (`site/js/talk_actions.js`).
   Choosing and editing English there already works; where the screen assumes a
   Ukrainian side that is not there yet, it is polished until it does not.
   "Take for review" is keyed to the same flag today (`talk_actions.js`); it
   stays on the old rule (both transcripts), so the non-goal "no change to what
   a translator can take" holds. (**call**)

5. **Operator mode shows the verdict on the card face**, and offers a filter for
   talks that need attention, alongside the existing stage chips. A new
   component, so it gets its styleguide entry. (**owner**)
6. **"New" keeps meaning "nothing done yet".** Operator mode calls a talk "New"
   while it has no artifact (`site/js/operator.js`, `anyArtifact`), and
   `whisper.json` counts as one. Once whisper starts by itself on every added
   talk, that would empty "New". Whisper and the check stop counting as
   artifacts for that chip. (**owner**)

### The operator lifecycle

An English correction made in the SPA goes out as a
`sync/{login}/{talk_id}--transcript-en` branch, and `tools/talk_operator.py`
reads every ready `sync/` PR as the translator's: it moves the Operator issue
to `op:review`, and on merge to `op:qa`, after which the pipeline's
`review-created` event can no longer move the talk to `op:translator`.
`talk_operator` learns that a PR touching only English sources is not the
translator's and leaves the stage where it is. (**owner**) Which files count as
"English sources" is the builder's, from the sync branch naming and the PR's
changed files.

### Later, not in this version

- Restricting what translators can take to verified talks.

## Order of work

1. The tool and its tests, then the real numbers over the corpus, shown to the
   owner before any threshold is fixed.
2. The workflow, the records on `state`, and the run over the existing corpus.
3. The SPA: the Review action rule, the pipeline node, the link to the report.

Step 3's Review action rule does not depend on steps 1–2 and may land first.
`site/js/pipeline_view.js`, which draws the pipeline row, reached `main` with
#1910.

## Left to the builder

- The anchoring algorithm and every threshold, within "measure before fixing".
- The report's schema and file names; the declaration's key and shape.
- The workflow's job layout, its name, and how it limits itself to the talks a
  push touched.
- How the pipeline node looks in each state, built from existing tokens.
- What "polish" the review screen needs once it opens without a Ukrainian side.
