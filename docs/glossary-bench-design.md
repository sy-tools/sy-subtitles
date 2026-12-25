# Glossary bench – design

## Intent

The glossary (`glossary/AGENTS.md`, `terms_lookup.yaml`, `terms_context.yaml`,
`chakra_map.yaml`) is read in full by the translator agent of
`subtitle-pipeline.yml` on every talk, and the first three by the reviewer.
A glossary change therefore changes two things for every future translation:
**how correctly the agent renders terms**, and **how much context it pays for**.
Today neither is measured: a glossary PR is judged by reading its diff (PR #2074
first went out bloated with three copies of the same rules, and nothing caught it).

The bench answers, for any glossary change, before it merges:
*did term accuracy go up, down, or stay within noise — and what did it cost in context?*

It is a **local stand that imitates CI**. CI does not run LLM steps from non-main
branches, so for now the owner runs the bench locally on a glossary PR branch.

First use: PR #2074 (case of spiritual terms by meaning) vs `main`.
Next uses: merging `terms_context.yaml` into `terms_lookup.yaml`, removing
encyclopedic context entries, and any later glossary edit.

## Goals

- Compare two glossary variants, each given as a git ref (`--base main --candidate <ref>`).
  A variant is its ref's `glossary/` **plus its ref's translate prompt** (the prompt
  names the glossary files, so a change such as merging two files must change both).
  Everything else (CLAUDE.md, bench code, cases) comes from the bench's own checkout.
- Two modes, each reporting its own cost, so the owner can later settle on a balance:
  - **cheap** – the core case set, one run per variant, deterministic checks only.
  - **full** – the full case set, several runs per variant, deterministic checks
    plus an LLM judge against the human-reviewed reference translation.
- Report per variant: term accuracy (overall and per term tag), the cases that flipped
  between variants with the actual sentences, context size, run cost and duration.
- Make noise visible: in full mode, show run-to-run spread so a difference smaller
  than the spread is reported as "within noise", not as a win.

## Non-goals (v1)

- Running in CI (later, once LLM steps on PR branches are allowed).
- The reviewer (2+1) stage. v1 measures the translator only; the reviewer is an
  extension point (see "Left to the builder").
- Subtitle building/timing, whole-talk quality, style.
- Changing existing transcripts (glossary edits are not retroactive).

## Anti-goals – it fails even if it "works" when

- A single-run difference is presented as an improvement.
- An expected answer was derived by a script pairing EN and UK text. Cases are chosen
  and their expected forms set **by meaning**, by reading; scripts may only search one
  language at a time to find candidates.
- The bench's prompt silently drifts from the real translator prompt.
- The expected answers copy old corpus mistakes (e.g. «Хатха Йоґу», «Шиваджі»): the
  expected answer follows the glossary rules as decided by the owner, the reference
  translation is only material.

## Constraints

- Same agent harness as CI: the local `claude` CLI, headless (`claude -p`), with the
  translate step's model, effort and flags read from `subtitle-pipeline.yml`
  (today `claude-opus-5-6`, `--effort xhigh`, `--max-turns 80`). The CLI's reported
  `total_cost_usd` is recorded as the API-equivalent cost.
- **Isolated like a CI runner** (builder's call; CI wins over "the owner's
  setup"): the run loads the project `CLAUDE.md` but none of the owner's user-level
  setup – no `~/.claude/CLAUDE.md`, plugins, MCP servers (e.g. write-capable Slack
  tools), hooks or auto-memory. This matters for safety too: the ref under test may
  be anyone's branch. Auth: the owner's local login if it survives the isolation,
  otherwise a `CLAUDE_CODE_OAUTH_TOKEN` in the environment. The runner prints the
  isolation it used into the report so runs from different setups are comparable.
- The translator prompt is **extracted from the variant ref's `subtitle-pipeline.yml`
  at run time**, not copied, with `${{ matrix.talk_id }}` replaced by the bench's
  synthetic talk id.
- Repo rules apply: TDD for all deterministic code, English for code/comments/output,
  a new `tools/` CLI must be added to the CLAUDE.md tool index
  (`tests/test_claude_md_lockstep.py`).
- No video ids or personal data in cases or results.

## Approaches

- **A. Real agent per variant (chosen).** A temporary worktree per variant, the real
  translator prompt, `claude -p`, translating a synthetic talk made of selected
  paragraphs. Faithful to CI (the agent reads the glossary files with its own tools,
  at CI effort); higher variance and cost than B.
- **B. Direct API with the glossary inlined into the prompt.** Cheaper, exact token
  counts, less noise — but not what CI does (CI's agent decides what to read, at xhigh,
  with CLAUDE.md auto-loaded), and it needs an API key while the project runs on an
  OAuth subscription. Results might not transfer.
- **C. Full pipeline on a few whole talks.** Most faithful, but hours and whole-talk
  cost per run; not viable per glossary PR.

The owner picked A.

## Design

### Cases – `bench/glossary/cases.yaml` (committed)

**A glossary PR that changes a rule carries its cases**, the way code carries its
tests (decided by the owner). The bench reads the cases from the **candidate** ref
and splits them in the report:

- **new rule** – cases absent from the base ref's `cases.yaml`: the base is expected
  to fail them, the candidate must pass them;
- **control** – cases already present in the base ref: must not regress.

A change that does not touch the rules (merging files, removing context entries)
adds no cases: everything is a control, and the question is "nothing regressed, and
the context shrank". The cases file lives outside `glossary/`, so the translator agent
never reads the expected answers. For PR #2074 the cases file does not exist on
`main` yet: cases tagged `control` (stable transliteration – ґ, дх, і, Сахаджа Йоґа)
are treated as controls, the rest as the new rule.

One entry per test paragraph:

```yaml
- id: puja-temple-01
  tags: [puja, case]            # term tags for per-term aggregates
  core: true                    # part of the cheap set
  source: 2000-05-07_Sahasrara-puja   # talk id the paragraph comes from (provenance)
  para: 41                      # paragraph index in that talk (provenance)
  en: "…frozen English paragraph…"
  reference_uk: "…frozen reviewed Ukrainian paragraph…"   # for the judge; may itself be wrong
  checks:
    - must: "пуджа мурті"       # regex the output must match (case-sensitive)
      why: "a temple puja of statues – lowercase"
    - must_not: "Пуджа мурті"
```

- Text is **frozen** in the file, so later edits to the talk do not move the bench.
- Each check carries a `why`, so a failure explains itself in the report.
- A check targets the term, not the surrounding wording: the agent is free to phrase
  the sentence differently; checks use stems/inflection-tolerant regexes
  (`[Пп]удж\w*` style) and test only what the glossary decides.
- Candidate paragraphs are found by monolingual scans of the corpus (the scan behind
  PR #2074); each candidate is read, its expected forms are set by the rules, and the
  **owner approves the case list** before it is used for any verdict.
- Initial coverage (v1): the PR #2074 terms – Пуджа/пуджа/пуджарі, Дхарма/дхарма/
  дхармічний, Дух/духи, Істина/істина, Стопи/стопи, Ґуру/ґуру, Йоґа (Сахаджа Йоґа vs
  хатха йоґа), Реалізація, Майя, Шакті, Земля, Боги/Божества, Царство; plus the owner
  nuances (гінді, Шіваджі, сахаджа йоґ without hyphen, «Мати» in address) and stable
  transliteration controls (ґ, дх, і) that must not regress. About 30–40 `core` cases,
  60–100 in total.

### Synthetic talk

For each run the bench writes `talks/_bench_glossary/transcript_en.txt` inside the
variant's worktree: the standard 4-line header, a blank line, then the selected EN
paragraphs in a fixed order, one per line. The agent translates it with the real
prompt into `transcript_uk.txt`. Paragraph *i* of the output is case *i*; if the
paragraph count differs from the input, the run is marked **invalid** (reported, not
scored) – the prompt already obliges the agent to keep counts equal.

### Runner – `python -m tools.glossary_bench`

```
python -m tools.glossary_bench run --base main --candidate glossary/review-nuances-1863 \
    --mode cheap|full [--runs N] [--cases bench/glossary/cases.yaml] [--out DIR]
python -m tools.glossary_bench report DIR        # re-score / re-render saved runs
python -m tools.glossary_bench size --base main --candidate <ref>   # context size only, no LLM
```

Per variant and run:
1. `git worktree add --detach` at the bench's own HEAD into a temp dir, then
   `git checkout <ref> -- glossary/`; the prompt is taken from `<ref>`'s workflow.
2. Write the synthetic talk.
3. Run `claude -p "<extracted prompt>" --output-format stream-json --verbose`
   with the model, effort, max-turns and setting sources from the workflow, cwd = worktree;
   the bench sets every other flag and refuses a ref that brings an unknown one.
4. Save: the output transcript, the stream (tool calls), the final result record
   (`total_cost_usd`, `usage`, `num_turns`, `duration_ms`).
5. Remove the worktree.

Variants run in parallel (base and candidate at the same time); runs of one variant
run sequentially. Results go to `bench/results/<timestamp>-<base>-vs-<candidate>/`
(gitignored).

### Scoring

- **Deterministic (both modes):** each check passes/fails; a case passes if all its
  checks pass. Aggregates: overall pass rate, per tag, per run.
- **Judge (full mode only):** one `claude -p` call per variant-run, given the EN
  paragraphs, the reference UK paragraphs, the variant's own glossary rules and the
  output; it returns JSON per case: term errors found (term, what was written, what
  the rules require, severity). The judge sees the rules of the variant under test,
  so it judges compliance with that variant, and it is told the reference may itself
  contain errors.
- **Noise:** with N runs per variant (full default N=3), report mean and min–max per
  metric; a base–candidate difference inside the overlap of the two ranges is
  labelled "within noise".
- **Cheap mode makes no verdict on the delta** (builder's call): one run has
  no noise estimate, so the cheap report shows raw numbers and per-case flips, labelled
  "single run – unverified". A cheap run is a smoke test; a claim of improvement needs
  full mode.
- **Judge findings are informational** (builder's call): the judge checks each
  variant against its own rules, so its numbers are not comparable across a rule
  change; they are listed by term, they do not enter the verdict.
- **Which files the agent read:** from the stream's tool calls – if a variant's run
  never read `terms_context.yaml`, the report says so (relevant to the planned file
  merge).

### Context size

- **Static (no LLM, `size` subcommand and in every report):** bytes, characters,
  entries and lines per glossary file per variant, and the delta.
- **Observed:** input + cache-creation + cache-read tokens from each run's `usage`,
  which include the glossary reads. Reported per variant; the delta between variants
  is the real context cost of the change.

### Report

`report.md` in the results dir:
1. Verdict line: accuracy delta (with noise label), context delta, cost per mode.
2. Table per variant: pass rate overall and per tag, invalid runs, tokens, cost,
   duration, files read.
3. **Flips:** every case whose result differs between variants, with the EN sentence,
   both outputs, and the failing check's `why`.
4. Full mode: judge findings grouped by term.

## Decided by the owner

- Approach A, local stand imitating CI.
- Both modes, with cost per mode measured, to settle on a balance later.
- Runs on every glossary PR (locally for now).
- First task: evaluate PR #2074; later: the file merge and context cleanup.
- The case list is shown to the owner for approval before it is used.
- Rule-changing glossary PRs carry their bench cases; cases come from the candidate ref; new cases = "new rule", existing = "control".

## Left to the builder

- Exact regexes per check; the judge prompt wording and output schema.
- The report's layout beyond the sections above.
- How the prompt is extracted from the workflow YAML (parse the step by name; fail
  loudly if the step or the `talk_id` placeholder is not found).
- Default N for full mode beyond 3, timeouts, retry on a transient CLI failure
  (retry once; a second failure marks the run invalid).
- Extension point for the reviewer stage: same runner, the review step's prompt,
  scoring the reviewed output with the same checks.
