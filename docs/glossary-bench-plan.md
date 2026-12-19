# Glossary Bench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A local stand, `python -m tools.glossary_bench`, that runs the real translator agent on a curated set of paragraphs under two glossary variants (git refs), then reports term accuracy, context size and cost. Two modes: cheap and full.

**Architecture:** Two PRs.
- **PR 1** moves the translator prompt out of `subtitle-pipeline.yml` into `templates/translate_prompt.md`. A small renderer fills in the talk id; the workflow and the bench read that same file.
- **PR 2** is the bench itself, five focused modules:
  - cases and the synthetic talk;
  - scoring and comparison;
  - variant materialisation and context size;
  - the isolated `claude -p` runner and the judge;
  - the report, plus a thin CLI.

All LLM calls go through one injectable runner function, so every deterministic part is unit-tested without a model.

**Tech Stack:** Python 3.12, PyYAML, pytest, git worktrees, the Claude Code CLI (`claude -p --output-format stream-json`).

**Spec:** `docs/glossary-bench-design.md`

## Global Constraints

- **Same model and flags as the CI translate step.** They are read at run time from step `Translate to Ukrainian` in the bench checkout's `subtitle-pipeline.yml`: `claude_args` plus the default of `MODEL_HEAVY` (today `claude-opus-5-5`, `--effort xhigh`, `--max-turns 80`).
- **What a variant is:** the ref's `glossary/` plus the ref's `templates/translate_prompt.md`. If the ref has no template, the bench uses its own template and the report says so. Everything else comes from the bench checkout.
- **Isolated runs:**
  - a fresh temporary `CLAUDE_CONFIG_DIR` (no user CLAUDE.md, plugins, hooks, MCP, auto-memory);
  - `--strict-mcp-config` and `--no-session-persistence`;
  - auth via `CLAUDE_CODE_OAUTH_TOKEN` (the owner creates it with `claude setup-token`);
  - if the token is missing, fail before any work starts.
- **Cases:** they live in `bench/glossary/cases.yaml` and are read from the **candidate** ref.
  - A case whose id is absent from the base ref's file is "new rule".
  - A case present in the base ref, or tagged `control`, is "control".
- **Cheap mode makes no verdict** on the delta: the label is `single run – unverified`. The judge is informational only.
- **Results** go to `bench/results/` (gitignored). Code, comments and output are in English; TDD throughout; no video ids anywhere.
- **CLAUDE.md:** the tool index gets the new CLIs `render_prompt` and `glossary_bench` (`tests/test_claude_md_lockstep.py`).
- **Run tests with** `../sy-subtitles/.venv/bin/python -m pytest` (a worktree has no venv).

## Review Focus

1. **Agent output deviates in shape** (translated header, extra blank lines, trailing spaces, a lost paragraph). Expected: the header is split off at the first blank line and trailing empty lines are ignored. A paragraph-count mismatch marks the run invalid and never crashes the bench. Tests in Task 2.
2. **The base ref predates PR 1** (no `templates/translate_prompt.md`, e.g. `main` when evaluating #2074). Expected: fall back to the bench's template and note it in the report. Test in Task 4.
3. **`CLAUDE_CODE_OAUTH_TOKEN` missing or empty.** Expected: an immediate clear error, before any worktree is created. Test in Task 5.
4. **The CLI fails** (non-zero exit, no `result` event, max turns hit). Expected:
   - one retry, then the run is invalid;
   - the other runs continue;
   - the temp worktree is removed in every case.

   Tests in Tasks 4 and 5.
5. **Typography in the output differs from the regexes** (straight `'` vs `’`, invisible characters). Expected: the output goes through `tools.text_normalize.sanitize_file_text` and `normalize_uk_typography` before scoring, the same as text that lands in the repo. Test in Task 3.

---

## PR 1 — translator prompt as a file (branch `pipeline/translate-prompt-file`, from origin/main)

### Task 1: Extract the translator prompt

**Files:**
- Create: `templates/translate_prompt.md`. It holds the current `prompt:` text of step `Translate to Ukrainian`, verbatim, with each `${{ matrix.talk_id }}` replaced by `{{talk_id}}`.
- Create: `tools/render_prompt.py`
- Modify: `.github/workflows/subtitle-pipeline.yml`:
  - add a new step `Render translate prompt` (id `translate_prompt`) right before `Translate to Ukrainian`, with the same `if:`;
  - the action's `prompt:` becomes `${{ steps.translate_prompt.outputs.prompt }}`.
- Modify: `CLAUDE.md` (tool index, under "Building and timing subtitles" or "Run by workflows": `render_prompt` — renders a prompt template for an LLM step).
- Test: `tests/test_render_prompt.py`, `tests/test_translate_prompt_wiring.py`

**Interfaces:**
- Produces: `render(template: str, talk_id: str) -> str`. It replaces every `{{talk_id}}` and raises `ValueError` if the template has no placeholder, if any `{{` or `${{` remains, or if `talk_id` is empty or contains whitespace or `/`.
- Produces: the CLI `python -m tools.render_prompt TEMPLATE --talk-id ID [--github-output NAME]`. It prints the prompt. With `--github-output`, it appends `NAME<<DELIM … DELIM` to `$GITHUB_OUTPUT`, where DELIM is random and checked not to occur in the text.

- [ ] **Step 1: Write the failing tests.**
  - `test_render_replaces_every_placeholder`: `render("a {{talk_id}} b {{talk_id}}", "X")` returns `"a X b X"`.
  - `test_render_rejects_template_without_placeholder`
  - `test_render_rejects_leftover_expression`: a template with `${{ matrix.x }}` raises.
  - `test_render_rejects_bad_talk_id`: values `""`, `"a b"`, `"a/b"`.
  - `test_github_output_block_round_trips`: write to a tmp file, parse the `NAME<<D` block back, and the text is equal.
  - `test_translate_step_reads_rendered_prompt`: `_step("translate", "Translate to Ukrainian")["with"]["prompt"] == "${{ steps.translate_prompt.outputs.prompt }}"`.
  - `test_render_step_precedes_translate_with_same_condition`
  - `test_template_renders_for_a_real_talk_id`: rendering `templates/translate_prompt.md` with `1992-07-19_Guru-Puja` contains `talks/1992-07-19_Guru-Puja/transcript_uk.txt` and no `{{`.
- [ ] **Step 2: Run them, and see them fail.**
  `../sy-subtitles/.venv/bin/python -m pytest tests/test_render_prompt.py tests/test_translate_prompt_wiring.py -v` → FAIL (module or step missing).
- [ ] **Step 3: Implement `render_prompt.py`, the template and the workflow step.**
  The step runs `python -m tools.render_prompt templates/translate_prompt.md --talk-id "$TALK_ID" --github-output prompt` with `env: TALK_ID: ${{ matrix.talk_id }}`.
- [ ] **Step 4: Prove the prompt did not change.** Using the old workflow (`git show origin/main:.github/workflows/subtitle-pipeline.yml`), take the inline prompt and replace the expression with the id by hand. Render the template with the same id. `diff` of the two must be empty.
- [ ] **Step 5: Run the fast lane.**
  `../sy-subtitles/.venv/bin/python -m pytest tests/ -m "not e2e" -q -n auto` → all pass, `test_claude_md_lockstep.py` included.
- [ ] **Step 6: Commit, push, open PR 1.** Before push: `gh auth switch -u SlavaSubotskiy`, and check `gh api user --jq .login`. Do not merge without the owner.

---

## PR 2 — the bench (branch `bench/glossary-eval`, rebased on PR 1's branch until PR 1 merges)

### Task 2: Cases and the synthetic talk

**Files:**
- Create: `tools/bench_cases.py`, `bench/glossary/cases.yaml` (2–3 seed cases; the real list comes in Task 8)
- Test: `tests/test_bench_cases.py`

**Interfaces:**
- Produces: a frozen dataclass `Check(kind: Literal["must","must_not"], pattern: str, why: str)`.
- Produces: a frozen dataclass `Case(id: str, tags: tuple[str,...], core: bool, source: str, para: int, en: str, reference_uk: str, checks: tuple[Check,...])`.
- Produces: `load_cases(path: Path) -> list[Case]`. It raises `ValueError` naming the case on:
  - a duplicate id;
  - an empty `en`;
  - no checks;
  - a check that is not exactly one of `must` / `must_not`;
  - a regex that does not compile;
  - a newline inside `en`.
- Produces: `load_case_ids_at(repo: Path, ref: str, rel: str = "bench/glossary/cases.yaml") -> set[str]`. Uses `git show ref:rel`; a missing file returns an empty set.
- Produces: `load_cases_at(repo: Path, ref: str, fallback: Path) -> tuple[list[Case], Literal["ref","bench"]]`. Reads the candidate's cases via `git show`; when the ref has no file, returns `load_cases(fallback)` and `"bench"`.
- Produces: `compose_talk(cases: list[Case]) -> str`. Four header lines (`1 January 2000`, `Glossary bench`, `Bench`, `Talk Language: English | Transcript (English) – VERIFIED`), a blank line, then one `en` per line, ending with a newline.
- Produces: `split_output(text: str, n: int) -> list[str] | None`. The body is everything after the first blank line; blank lines and trailing whitespace are dropped. Returns `None` when the count is not `n`.

- [ ] **Step 1: Write the failing tests.**
  - `test_load_cases_reads_seed_file`
  - `test_load_cases_rejects_duplicate_id`
  - `test_load_cases_rejects_bad_regex`
  - `test_load_cases_rejects_check_without_kind`
  - `test_compose_talk_has_header_blank_and_one_line_per_case`
  - `test_split_output_skips_translated_header`: a Ukrainian header of 4 lines, then a blank line, then 3 paragraphs → returns 3.
  - `test_split_output_tolerates_trailing_blank_lines`
  - `test_split_output_returns_none_on_count_mismatch`
  - `test_case_ids_at_ref_without_file_is_empty` (tmp git repo fixture)
  - `test_cases_at_ref_fall_back_to_bench_file`
- [ ] **Step 2: Run and see them fail.** `…pytest tests/test_bench_cases.py -v` → FAIL.
- [ ] **Step 3: Implement `tools/bench_cases.py` and the seed `cases.yaml`.** One `puja` case, one `control` ґ case.
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit.** `Bench: cases and synthetic talk`

### Task 3: Scoring and comparison

**Files:**
- Create: `tools/bench_score.py`
- Test: `tests/test_bench_score.py`

**Interfaces:**
- Consumes: `Case`, `Check` (Task 2).
- Produces: `normalize_output(text: str) -> str`, which calls `sanitize_file_text`, then `normalize_uk_typography`.
- Produces: `CaseResult(case_id: str, passed: bool, failures: tuple[Check,...], output: str)`.
- Produces: `score_run(cases: list[Case], paragraphs: list[str] | None) -> RunScore`.
  - `RunScore(valid: bool, results: dict[str, CaseResult], pass_rate: float | None, per_tag: dict[str, float])`.
  - An invalid run has `valid=False`, an empty `results` and `pass_rate=None`.
- Produces: `classify(cases: list[Case], base_ids: set[str]) -> dict[str, Literal["new","control"]]`.
- Produces: `Spread(mean: float, lo: float, hi: float, n: int)` and `spread(values: list[float]) -> Spread`.
- Produces: `label(base: Spread, cand: Spread) -> str`. It returns:
  - `"single run – unverified"` if either `n < 2`;
  - `"within noise"` if the ranges overlap;
  - otherwise `"better"` or `"worse"`.
- Produces: `flips(cases, base_runs: list[RunScore], cand_runs: list[RunScore]) -> list[Flip]`.
  - `Flip(case_id: str, base_pass: float, cand_pass: float, base_output: str, cand_output: str, failing_whys: tuple[str,...])`.
  - The pass values are fractions of valid runs; a flip is a case whose majority result differs.

- [ ] **Step 1: Write the failing tests.**
  - `test_must_and_must_not_checks`
  - `test_output_is_normalized_before_scoring`: a straight `'` in `інкарнація'` matches a `’` regex.
  - `test_invalid_run_has_no_pass_rate`
  - `test_per_tag_rates`
  - `test_classify_new_vs_control`: an id in base → control; a `control` tag → control; otherwise new.
  - `test_label_single_run_is_unverified`
  - `test_label_overlap_is_within_noise`
  - `test_label_disjoint_ranges`
  - `test_flips_use_majority_over_valid_runs_only`
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit.** `Bench: scoring, noise label, flips`

### Task 4: Variants and context size

**Files:**
- Create: `tools/bench_variant.py`
- Test: `tests/test_bench_variant.py` (uses a tmp git repo fixture holding a `glossary/` and a template)

**Interfaces:**
- Produces: `Variant(ref: str, path: Path, prompt_from: Literal["ref","bench"])`.
- Produces: a context manager `materialize(repo: Path, ref: str) -> Iterator[Variant]`. It:
  - runs `git worktree add --detach <tmp> HEAD`, then `git checkout <ref> -- glossary/`;
  - runs `git checkout <ref> -- templates/translate_prompt.md` if the ref has the file, otherwise keeps the bench's and sets `prompt_from="bench"`;
  - on exit, always runs `git worktree remove --force` and deletes the tmp dir.
- Produces: `glossary_size(glossary_dir: Path) -> dict[str, FileSize]`. `FileSize(bytes: int, chars: int, lines: int, entries: int | None)`; `entries` is the length of a YAML top-level list and `None` for `.md`.
- Produces: `size_delta(base: dict, cand: dict) -> dict[str, FileSize]`, per file and a `"total"` key.

- [ ] **Step 1: Write the failing tests.**
  - `test_variant_takes_glossary_from_ref`
  - `test_variant_keeps_rest_of_bench_checkout`
  - `test_ref_without_template_falls_back_to_bench`
  - `test_worktree_removed_even_when_body_raises`
  - `test_glossary_size_counts_yaml_entries`
  - `test_size_delta_has_total`
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit.** `Bench: glossary variants and context size`

### Task 5: Isolated agent runner and judge

**Files:**
- Create: `tools/bench_run.py`, `bench/glossary/judge_prompt.md`
- Test: `tests/test_bench_run.py`

**Interfaces:**
- Consumes: `Variant` (Task 4), `compose_talk`, `split_output` (Task 2), `render` (Task 1).
- Produces: `CiSettings(model: str, args: list[str])` and `read_ci_settings(workflow: Path) -> CiSettings`.
  - It parses step `Translate to Ukrainian`: `claude_args` is split with `shlex`, and `--model <expr>` is replaced by the default literal from `env.MODEL_HEAVY`'s `|| 'claude-…'`.
  - It raises when the step or the default is not found.
- Produces: `isolated_env(env: Mapping[str,str], config_dir: Path) -> dict[str,str]`. It raises `RuntimeError("CLAUDE_CODE_OAUTH_TOKEN is not set – run `claude setup-token` …")` if the token is missing or empty. It sets `CLAUDE_CONFIG_DIR` and drops `ANTHROPIC_API_KEY`.
- Produces: `claude_cmd(settings: CiSettings, prompt: str) -> list[str]`. The result is `["claude","-p",prompt,*settings args,"--model",model,"--output-format","stream-json","--verbose","--strict-mcp-config","--no-session-persistence"]`.
- Produces: `RunMeta(ok: bool, cost_usd: float | None, usage: dict, num_turns: int | None, duration_ms: int | None, files_read: tuple[str,...], error: str | None)` and `parse_stream(lines: Iterable[str]) -> RunMeta`.
  - `files_read` lists the `Read` tool calls' `file_path` values, relative to the worktree.
  - `ok` is false when no `result` event appears or its `is_error` is true.
- Produces: `TranslateRun(meta: RunMeta, paragraphs: list[str] | None, raw_output: str)` and `translate(variant: Variant, cases: list[Case], out_dir: Path, *, exec_fn=subprocess.run, retries: int = 1) -> TranslateRun`. It:
  - writes the synthetic talk to `talks/_bench_glossary/transcript_en.txt`;
  - renders the template with id `_bench_glossary`;
  - runs the command with cwd = the variant path;
  - saves `stream.jsonl`, `transcript_uk.txt` and `meta.json` into `out_dir`;
  - retries once on `ok=False`.
- Produces: `judge(cases, paragraphs, glossary_dir: Path, out_dir: Path, *, exec_fn=subprocess.run) -> list[Finding]`. `Finding(case_id: str, term: str, written: str, required: str, severity: Literal["minor","major"])`. The judge prompt is `judge_prompt.md`, filled with the EN, reference and output paragraphs and the variant's `glossary/AGENTS.md` capitalisation section; the reply must be a JSON array.

- [ ] **Step 1: Write the failing tests.** `exec_fn` is a fake that writes canned stream-json and a `transcript_uk.txt` into cwd.
  - `test_read_ci_settings_from_repo_workflow`: model `claude-opus-5-5`, args include `--effort xhigh` and `--max-turns 80`.
  - `test_missing_token_fails_before_anything`
  - `test_isolated_env_sets_config_dir_and_drops_api_key`
  - `test_claude_cmd_is_isolated`
  - `test_parse_stream_cost_usage_turns`
  - `test_parse_stream_collects_files_read`
  - `test_parse_stream_without_result_is_not_ok`
  - `test_translate_retries_once_then_reports_failure`
  - `test_translate_saves_artifacts`
  - `test_judge_parses_json_findings`
  - `test_judge_tolerates_prose_around_json`
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** `tools/bench_run.py` and `bench/glossary/judge_prompt.md`. The judge prompt is told the reference may contain errors and that only term usage against the given rules is judged.
- [ ] **Step 4: Run and see them pass.**
- [ ] **Step 5: Commit.** `Bench: isolated claude runner and judge`

### Task 6: Report and CLI

**Files:**
- Create: `tools/bench_report.py`, `tools/glossary_bench.py`
- Modify:
  - `.gitignore` (`bench/results/`);
  - `CLAUDE.md` (tool index, "Glossary and corpus": `glossary_bench` — local stand comparing two glossary refs on term accuracy, context size and cost; LLM runs locally only);
  - `TESTING.md` (a short "Glossary bench" section: purpose, the token, both modes, where results land).
- Test: `tests/test_bench_report.py`, `tests/test_glossary_bench_cli.py`

**Interfaces:**
- Consumes: everything above.
- Produces: `render_report(ctx: ReportContext) -> str`. The markdown has these sections, in order:
  - the verdict line;
  - the per-variant table (pass rate overall, `new rule`, `control`, per tag, invalid runs, tokens, cost, duration, files read, `prompt_from`);
  - the size table;
  - **Flips**, each with the EN text, both outputs and the whys;
  - **Judge** (full mode only);
  - **Isolation** (config dir, MCP strict, token source).
- Produces the CLI:
  - `run --base REF --candidate REF --mode cheap|full [--runs N] [--out DIR]`. Cheap = `core` cases, 1 run, no judge. Full = all cases, `--runs` (default 3), judge on. Cases come from `load_cases_at(repo, candidate, bench file)`, base ids from `load_case_ids_at(repo, base)`; the report states where the cases came from. The two variants run in parallel threads; the runs of one variant run in sequence.
  - `report DIR` rescores the saved runs.
  - `size --base REF --candidate REF` needs no LLM.
  - Each run writes `DIR/<variant>/<run-n>/…` and `DIR/report.md`, and prints the report path and the total cost.

- [ ] **Step 1: Write the failing tests.**
  - `test_verdict_line_cheap_says_single_run_unverified`
  - `test_report_splits_new_rule_and_control`
  - `test_report_lists_flips_with_sentences_and_whys`
  - `test_report_warns_when_terms_context_never_read`
  - `test_report_notes_prompt_fallback`
  - `test_size_subcommand_needs_no_token` (tmp repo)
  - `test_run_cheap_end_to_end_with_fake_exec` (tmp repo, fake `exec_fn` injected via a module-level hook)
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the fast lane.** `…pytest tests/ -m "not e2e" -q -n auto` → all pass (lockstep included).
- [ ] **Step 5: Commit.** `Bench: report and CLI`

### Task 7: First real smoke run

- [ ] **Step 1:** The owner runs `claude setup-token` and exports `CLAUDE_CODE_OAUTH_TOKEN`. The bench never reads the token from a file.
- [ ] **Step 2:** `python -m tools.glossary_bench size --base origin/main --candidate origin/glossary/review-nuances-1863` → a table with a non-zero `AGENTS.md` delta.
- [ ] **Step 3:** `python -m tools.glossary_bench run --base origin/main --candidate origin/main --mode cheap` on the seed cases.
  - Expected: both runs valid, cost reported, the report renders.
  - If the run is not isolated, the stream shows MCP or plugin tools; fix before going on.

### Task 8: Case set v1 (the owner approves)

- [ ] **Step 1: Curate the cases.** Use monolingual scans of `talks/*/transcript_uk.txt` and `transcript_en.txt` to find candidate paragraphs for each PR #2074 term and for the owner nuances (see the spec, "Initial coverage"). Read each one; choose the paragraph and set `must` / `must_not` from the **rules**, not from the reference. Target: 30–40 `core` cases and 60–100 in total, with ≥2 cases per term per direction (upper and lower) where the corpus allows. Controls: ґ, дх, і, Сахаджа Йоґа.
- [ ] **Step 2: Validate.** `load_cases` loads the file; every case's `en` is found verbatim in its `source` talk (a one-off check, not a test).
- [ ] **Step 3: Owner approval.** Show the list to the owner: a table of id, term, direction, EN snippet and expected form. Apply the corrections. No verdict is computed before approval.
- [ ] **Step 4: Commit.** `Bench: case set v1 (PR #2074 terms + controls)`

### Task 9: Evaluate PR #2074

- [ ] **Step 1:** Cheap run, `--base origin/main --candidate origin/glossary/review-nuances-1863`. Record the cost and duration.
- [ ] **Step 2:** Full run with the same refs (`--runs 3`). Record the cost and duration.
- [ ] **Step 3: Report to the owner.**
  - The verdict, the flips and the size delta.
  - The cost of each mode: the input to choosing a balanced mode later.
  - Publish the report as an artifact when the owner wants to share it.
- [ ] **Step 4: Open PR 2** after PR 1 is merged and PR 2 is rebased on `main`. The PR description includes the #2074 results.
