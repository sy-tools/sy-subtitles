"""tools.glossary_bench: the CLI, end to end against a tiny repo and a fake claude."""

import json
import subprocess
from pathlib import Path

import pytest

import tools.glossary_bench as gb
from tests.bench_fixtures import CASES_YAML, commit, git, init_repo

WORKFLOW = """\
env:
  MODEL_HEAVY: ${{ inputs.model || 'claude-opus-5-5' }}
jobs:
  translate-and-review:
    steps:
      - name: Translate to Ukrainian
        with:
          claude_args: "--max-turns 80 --dangerously-skip-permissions --effort xhigh --model ${{ env.MODEL_HEAVY }}"
"""
FILES = {
    ".github/workflows/subtitle-pipeline.yml": WORKFLOW,
    "glossary/AGENTS.md": "rules\n",
    "glossary/terms_lookup.yaml": "- en: Puja\n  uk: Пуджа\n",
    "templates/translate_prompt.md": "Translate talks/{{talk_id}}/transcript_en.txt\n",
    "bench/glossary/allowed_tools.txt": "Read\nBash(cat:*)\n",
    "bench/glossary/judge_prompt.md": "{{rules}}\n{{cases}}\n",
}


@pytest.fixture
def repo(tmp_path):
    repo = init_repo(tmp_path / "repo", FILES)
    git(repo, "checkout", "-q", "-b", "cand")
    commit(
        repo,
        {"glossary/terms_lookup.yaml": "- en: Puja\n  uk: Пуджа / пуджа\n", "bench/glossary/cases.yaml": CASES_YAML},
        "cand",
    )
    git(repo, "checkout", "-q", "main")
    return repo


def _fake(answers):
    """answers: (substring of the prompt cwd's lookup file) → body of the translation."""
    calls = []

    def run(cmd, cwd=None, env=None, **kw):
        calls.append(cmd)
        cwd = Path(cwd)
        if "--output-format" in cmd and cmd[cmd.index("--output-format") + 1] == "json":  # judge
            return subprocess.CompletedProcess(cmd, 0, json.dumps({"result": "[]", "total_cost_usd": 0.01}), "")
        lookup = (cwd / "glossary/terms_lookup.yaml").read_text(encoding="utf-8")
        body = answers["cand"] if "пуджа" in lookup else answers["base"]
        (cwd / "talks/_bench_glossary/transcript_uk.txt").write_text("h\nh\nh\nh\n\n" + body, encoding="utf-8")
        result = {
            "type": "result",
            "is_error": False,
            "total_cost_usd": 0.2,
            "num_turns": 3,
            "duration_ms": 1000,
            "usage": {},
        }
        return subprocess.CompletedProcess(cmd, 0, json.dumps(result) + "\n", "")

    return run, calls


def test_size_subcommand_needs_no_token(repo, capsys, monkeypatch):
    monkeypatch.delenv("CLAUDE_CODE_OAUTH_TOKEN", raising=False)
    assert gb.main(["--repo", str(repo), "size", "--base", "main", "--candidate", "cand"]) == 0
    assert "terms_lookup.yaml" in capsys.readouterr().out


def test_run_cheap_end_to_end_with_fake_exec(repo, tmp_path, monkeypatch, capsys):
    run, calls = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})
    monkeypatch.setattr(gb, "EXEC", run)
    monkeypatch.delenv("CLAUDE_CODE_OAUTH_TOKEN", raising=False)
    out = tmp_path / "res"
    assert (
        gb.main(
            ["--repo", str(repo), "run", "--base", "main", "--candidate", "cand", "--mode", "cheap", "--out", str(out)]
        )
        == 0
    )
    report = (out / "report.md").read_text(encoding="utf-8")
    assert "single run – unverified" in report and "cases from: ref" in report
    assert "| new rule | 0% | 100% |" in report and "| control | 0% | 100% |" in report
    assert len(calls) == 2  # one translation per variant, no judge in cheap mode
    cmd = calls[0]
    assert "--dangerously-skip-permissions" not in cmd and cmd[cmd.index("--allowedTools") + 1] == "Read,Bash(cat:*)"
    assert (out / "base/run-1/transcript_uk.txt").exists() and (out / "candidate/run-1/meta.json").exists()
    assert str(out / "report.md") in capsys.readouterr().out


def test_report_subcommand_rescores_saved_runs(repo, tmp_path, monkeypatch):
    run, _ = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})
    monkeypatch.setattr(gb, "EXEC", run)
    out = tmp_path / "res"
    gb.main(["--repo", str(repo), "run", "--base", "main", "--candidate", "cand", "--mode", "cheap", "--out", str(out)])
    first = (out / "report.md").read_text(encoding="utf-8")
    (out / "report.md").unlink()
    assert gb.main(["report", str(out)]) == 0
    assert (out / "report.md").read_text(encoding="utf-8") == first


def test_run_full_mode_judges_each_run(repo, tmp_path, monkeypatch):
    run, calls = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})
    monkeypatch.setattr(gb, "EXEC", run)
    out = tmp_path / "res"
    gb.main(
        [
            "--repo",
            str(repo),
            "run",
            "--base",
            "main",
            "--candidate",
            "cand",
            "--mode",
            "full",
            "--runs",
            "2",
            "--out",
            str(out),
        ]
    )
    assert len(calls) == 8  # 2 variants × 2 runs × (translate + judge)
    assert "## Judge" in (out / "report.md").read_text(encoding="utf-8")


def test_size_subcommand_totals_the_files_the_prompt_loads(repo, capsys):
    assert gb.main(["--repo", str(repo), "size", "--base", "main", "--candidate", "cand"]) == 0
    out = capsys.readouterr().out
    assert "| loaded by the prompt |" in out and "| all files |" in out


def _args(out, *extra):
    return ["run", "--base", "main", "--candidate", "cand", "--out", str(out), *extra]


def test_run_writes_its_context_before_any_paid_call(repo, tmp_path, monkeypatch):
    out = tmp_path / "res"
    run, _ = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})
    seen = []

    def spy(cmd, **kw):
        seen.append((out / "context.json").exists())
        return run(cmd, **kw)

    monkeypatch.setattr(gb, "EXEC", spy)
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "cheap")]) == 0
    assert seen and all(seen)


def test_run_rejects_an_unknown_ref_before_any_paid_call(repo, tmp_path, monkeypatch, capsys):
    run, calls = _fake({"base": "", "cand": ""})
    monkeypatch.setattr(gb, "EXEC", run)
    args = ["run", "--base", "main", "--candidate", "no-such-ref", "--mode", "cheap", "--out", str(tmp_path / "r")]
    assert gb.main(["--repo", str(repo), *args]) != 0
    assert calls == [] and "no-such-ref" in capsys.readouterr().err


def test_a_crashed_run_is_reported_and_the_other_runs_finish(repo, tmp_path, monkeypatch):
    run, calls = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})

    def crashing(cmd, cwd=None, **kw):
        if "пуджа" not in (Path(cwd) / "glossary/terms_lookup.yaml").read_text(encoding="utf-8"):
            raise RuntimeError("boom in base")
        return run(cmd, cwd=cwd, **kw)

    monkeypatch.setattr(gb, "EXEC", crashing)
    out = tmp_path / "res"
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "cheap")]) == 0
    report = (out / "report.md").read_text(encoding="utf-8")
    assert "| valid runs | 0/1 | 1/1 |" in report and "boom in base" in report


def test_a_failed_judge_is_reported_not_shown_as_no_findings(repo, tmp_path, monkeypatch, capsys):
    run, _ = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})

    def bad_judge(cmd, **kw):
        if cmd[cmd.index("--output-format") + 1] == "json":
            return subprocess.CompletedProcess(cmd, 0, "this is not json", "")
        return run(cmd, **kw)

    monkeypatch.setattr(gb, "EXEC", bad_judge)
    out = tmp_path / "res"
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "full", "--runs", "1")]) == 0
    judge = (out / "report.md").read_text(encoding="utf-8").split("## Judge")[1]
    assert "judge failed" in judge and "0 findings" not in judge
    assert "cost: $" in capsys.readouterr().out


def test_ctrl_c_stops_the_bench_and_keeps_what_finished(repo, tmp_path, monkeypatch):
    import _thread

    calls = []

    def interrupted(cmd, **kw):
        calls.append(cmd)
        _thread.interrupt_main()
        return subprocess.CompletedProcess(cmd, -2, "", "")

    monkeypatch.setattr(gb, "EXEC", interrupted)
    out = tmp_path / "res"
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "full", "--runs", "3", "--jobs", "2")]) == 130
    assert len(calls) <= 2  # no retry after a signal, no further runs
    assert (out / "report.md").exists()


def _concurrency_spy(run, barrier=None):
    import threading
    import time

    lock, state = threading.Lock(), {"now": 0, "max": 0}

    def spy(cmd, **kw):
        if cmd[cmd.index("--output-format") + 1] == "json":  # the judge is not an agent run
            return run(cmd, **kw)
        with lock:
            state["now"] += 1
            state["max"] = max(state["max"], state["now"])
        try:
            if barrier is not None:
                barrier.wait()
            else:
                time.sleep(0.05)
            return run(cmd, **kw)
        finally:
            with lock:
                state["now"] -= 1

    return spy, state


def test_by_default_every_run_of_both_sides_starts_at_once(repo, tmp_path, monkeypatch):
    import threading

    run, _ = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})
    # all six agents must be in flight at once, or the barrier breaks and the runs crash
    spy, state = _concurrency_spy(run, threading.Barrier(6, timeout=10))
    monkeypatch.setattr(gb, "EXEC", spy)
    out = tmp_path / "res"
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "full", "--runs", "3")]) == 0
    assert state["max"] == 6
    assert "| valid runs | 3/3 | 3/3 |" in (out / "report.md").read_text(encoding="utf-8")


def test_jobs_caps_the_agents_in_flight(repo, tmp_path, monkeypatch):
    import threading

    run, _ = _fake({"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"})
    # Pairs meet at the barrier, so two runs overlap however slowly each one starts;
    # a cap that let only one through would time the barrier out.
    spy, state = _concurrency_spy(run, threading.Barrier(2, timeout=30))
    monkeypatch.setattr(gb, "EXEC", spy)
    out = tmp_path / "res"
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "full", "--runs", "3", "--jobs", "2")]) == 0
    assert state["max"] == 2
    assert "| valid runs | 3/3 | 3/3 |" in (out / "report.md").read_text(encoding="utf-8")
    assert sorted(p.parent.name for p in out.glob("base/run-*/meta.json")) == ["run-1", "run-2", "run-3"]


@pytest.mark.parametrize("jobs", ["0", "-1"])
def test_jobs_must_be_positive(repo, tmp_path, monkeypatch, jobs):
    run, calls = _fake({"base": "", "cand": ""})
    monkeypatch.setattr(gb, "EXEC", run)
    with pytest.raises(SystemExit):
        gb.main(["--repo", str(repo), *_args(tmp_path / "r", "--mode", "cheap", "--jobs", jobs)])
    assert calls == []


# A base whose glossary, prompt, cases and agent settings are unchanged gives the same runs again,
# so a later comparison may take its paid runs from an earlier results dir instead of paying twice.
ANSWERS = {"base": "Це Пуджа статуї.\nШрі Ганеша.\n", "cand": "Це пуджа статуї.\nШрі Ґанеша.\n"}


def _branch(repo, name, start, files):
    git(repo, "checkout", "-q", "-b", name, start)
    commit(repo, files, name)
    git(repo, "checkout", "-q", "main")


def _translations(calls):
    return [c for c in calls if c[c.index("--output-format") + 1] != "json"]


def test_reused_base_runs_are_copied_and_only_the_candidate_is_paid(repo, tmp_path, monkeypatch):
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first, second = tmp_path / "first", tmp_path / "second"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "2")]) == 0
    calls.clear()
    assert (
        gb.main(["--repo", str(repo), *_args(second, "--mode", "full", "--runs", "2", "--reuse-base", str(first))]) == 0
    )
    assert len(_translations(calls)) == 2  # the candidate's two runs, nothing for the base
    assert (second / "base/run-2/transcript_uk.txt").read_text(encoding="utf-8") == (
        first / "base/run-2/transcript_uk.txt"
    ).read_text(encoding="utf-8")
    report = (second / "report.md").read_text(encoding="utf-8")
    assert "| valid runs | 2/2 | 2/2 |" in report
    assert f"base runs reused from: {first}" in report


def test_the_reused_runs_may_come_from_the_earlier_candidate(repo, tmp_path, monkeypatch):
    # stage PRs stack: today's base is yesterday's candidate
    _branch(repo, "stage", "cand", {"glossary/AGENTS.md": "rules, regrouped\n"})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first, second = tmp_path / "first", tmp_path / "second"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "2")]) == 0
    calls.clear()
    args = ["run", "--base", "cand", "--candidate", "stage", "--mode", "full", "--runs", "2"]
    assert gb.main(["--repo", str(repo), *args, "--out", str(second), "--reuse-base", str(first)]) == 0
    assert len(_translations(calls)) == 2
    assert (second / "base/run-1/transcript_uk.txt").read_text(encoding="utf-8") == (
        first / "candidate/run-1/transcript_uk.txt"
    ).read_text(encoding="utf-8")


def test_reuse_is_refused_when_the_base_glossary_differs(repo, tmp_path, monkeypatch, capsys):
    _branch(repo, "stage", "cand", {"glossary/AGENTS.md": "rules, regrouped\n"})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first = tmp_path / "first"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "1")]) == 0
    calls.clear()
    args = ["run", "--base", "stage", "--candidate", "cand", "--mode", "full", "--runs", "1"]
    assert gb.main(["--repo", str(repo), *args, "--out", str(tmp_path / "s"), "--reuse-base", str(first)]) == 2
    assert calls == [] and "no reusable base runs" in capsys.readouterr().err


NEW_CASE = """\
- id: guru-mother-01
  tags: [guru]
  core: true
  source: 1983-07-24_Guru-Puja
  para: 7
  en: "She is your Guru."
  reference_uk: "Вона – ваш Ґуру."
  checks:
    - must: "Ґуру"
      why: "the Guru"
"""


def test_reuse_is_refused_when_the_talk_differs(repo, tmp_path, monkeypatch, capsys):
    # a new case is a new paragraph: the base never translated it
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first = tmp_path / "first"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "1")]) == 0
    _branch(repo, "cand2", "cand", {"bench/glossary/cases.yaml": CASES_YAML + NEW_CASE})
    calls.clear()
    args = ["run", "--base", "main", "--candidate", "cand2", "--mode", "full", "--runs", "1"]
    assert gb.main(["--repo", str(repo), *args, "--out", str(tmp_path / "s"), "--reuse-base", str(first)]) == 2
    assert calls == [] and "no reusable base runs" in capsys.readouterr().err


def test_reuse_is_refused_across_modes(repo, tmp_path, monkeypatch, capsys):
    # cheap runs translate the core cases only – a different input
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first = tmp_path / "first"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "cheap")]) == 0
    calls.clear()
    args = _args(tmp_path / "s", "--mode", "full", "--runs", "1", "--reuse-base", str(first))
    assert gb.main(["--repo", str(repo), *args]) == 2
    assert calls == []


def test_reuse_survives_a_changed_check(repo, tmp_path, monkeypatch):
    # the agent saw the same text; the saved translations are simply scored by the new checks
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first = tmp_path / "first"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "1")]) == 0
    _branch(repo, "cand2", "cand", {"bench/glossary/cases.yaml": CASES_YAML.replace('Ґанеш"', 'Ґанеш\\\\w*"')})
    calls.clear()
    args = ["run", "--base", "main", "--candidate", "cand2", "--mode", "full", "--runs", "1"]
    assert gb.main(["--repo", str(repo), *args, "--out", str(tmp_path / "s"), "--reuse-base", str(first)]) == 0
    assert len(_translations(calls)) == 1


def test_reused_runs_are_not_counted_as_spent_again(repo, tmp_path, monkeypatch, capsys):
    run, _ = _fake(ANSWERS)  # each translation $0.20, each judge $0.01
    monkeypatch.setattr(gb, "EXEC", run)
    first, second = tmp_path / "first", tmp_path / "second"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "2")]) == 0
    capsys.readouterr()
    assert (
        gb.main(["--repo", str(repo), *_args(second, "--mode", "full", "--runs", "2", "--reuse-base", str(first))]) == 0
    )
    assert "cost: $0.42" in capsys.readouterr().out
    verdict = (second / "report.md").read_text(encoding="utf-8").split("\n")[2]
    assert "Cost $0.42 (reused base runs: $0.42, paid earlier)" in verdict


# A pipeline change – another effort, no project CLAUDE.md – is a variant like a glossary change:
# each side's agent runs with the translate step of its own ref's workflow.
def _flag(cmd, name):
    return cmd[cmd.index(name) + 1] if name in cmd else None


def _side_cmds(calls, flag):
    return sorted(str(_flag(c, flag)) for c in _translations(calls))


def test_each_side_runs_with_its_own_refs_translate_step(repo, tmp_path, monkeypatch):
    _branch(repo, "high", "cand", {".github/workflows/subtitle-pipeline.yml": WORKFLOW.replace("xhigh", "high")})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    out = tmp_path / "res"
    argv = ["run", "--base", "cand", "--candidate", "high", "--mode", "full", "--runs", "1", "--out", str(out)]
    assert gb.main(["--repo", str(repo), *argv]) == 0
    assert _side_cmds(calls, "--effort") == ["high", "xhigh"]
    report = (out / "report.md").read_text(encoding="utf-8")
    assert "--effort high" in report and "--effort xhigh" in report


def test_the_judge_keeps_the_bench_settings_whatever_a_side_runs_with(repo, tmp_path, monkeypatch):
    _branch(repo, "sonnet", "cand", {".github/workflows/subtitle-pipeline.yml": WORKFLOW.replace("opus", "sonnet")})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    argv = [
        "run",
        "--base",
        "cand",
        "--candidate",
        "sonnet",
        "--mode",
        "full",
        "--runs",
        "1",
        "--out",
        str(tmp_path / "r"),
    ]
    assert gb.main(["--repo", str(repo), *argv]) == 0
    judges = [c for c in calls if c not in _translations(calls)]
    assert {_flag(c, "--model") for c in judges} == {"claude-opus-5-5"}
    assert _side_cmds(calls, "--model") == ["claude-opus-5-5", "claude-sonnet-5-5"]


def test_without_a_token_a_ci_source_list_keeps_only_its_project_source(repo, tmp_path, monkeypatch):
    # in CI the user source is an empty runner home; here it would be the owner's own setup
    wf = WORKFLOW.replace("--effort xhigh", "--setting-sources user --effort xhigh")
    _branch(repo, "nomd", "cand", {".github/workflows/subtitle-pipeline.yml": wf})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    monkeypatch.delenv("CLAUDE_CODE_OAUTH_TOKEN", raising=False)
    argv = ["run", "--base", "cand", "--candidate", "nomd", "--mode", "cheap", "--out", str(tmp_path / "r")]
    assert gb.main(["--repo", str(repo), *argv]) == 0
    assert _side_cmds(calls, "--setting-sources") == ["", "project"]
    assert all(c.count("--setting-sources") == 1 for c in _translations(calls))


def test_with_a_token_the_ci_source_list_runs_as_written(repo, tmp_path, monkeypatch):
    wf = WORKFLOW.replace("--effort xhigh", "--setting-sources user --effort xhigh")
    _branch(repo, "nomd", "cand", {".github/workflows/subtitle-pipeline.yml": wf})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    monkeypatch.setenv("CLAUDE_CODE_OAUTH_TOKEN", "tok")
    argv = ["run", "--base", "cand", "--candidate", "nomd", "--mode", "cheap", "--out", str(tmp_path / "r")]
    assert gb.main(["--repo", str(repo), *argv]) == 0
    assert _side_cmds(calls, "--setting-sources") == ["None", "user"]


def test_base_runs_of_other_agent_settings_are_not_reused(repo, tmp_path, monkeypatch):
    _branch(repo, "high", "cand", {".github/workflows/subtitle-pipeline.yml": WORKFLOW.replace("xhigh", "high")})
    run, _ = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first, second = tmp_path / "first", tmp_path / "second"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "1")]) == 0
    argv = ["run", "--base", "high", "--candidate", "cand", "--mode", "full", "--runs", "1", "--out", str(second)]
    assert gb.main(["--repo", str(repo), *argv, "--reuse-base", str(first)]) == 2


def test_runs_saved_before_per_side_settings_are_still_reused(repo, tmp_path, monkeypatch):
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    first, second = tmp_path / "first", tmp_path / "second"
    assert gb.main(["--repo", str(repo), *_args(first, "--mode", "full", "--runs", "1")]) == 0
    ctx = json.loads((first / "context.json").read_text(encoding="utf-8"))
    # the earlier layout: one run fingerprint for the comparison, none per side
    ctx["fingerprint"] = ctx["variants"]["base"].pop("run_fingerprint")
    ctx["variants"]["candidate"].pop("run_fingerprint")
    (first / "context.json").write_text(json.dumps(ctx), encoding="utf-8")
    calls.clear()
    assert (
        gb.main(["--repo", str(repo), *_args(second, "--mode", "full", "--runs", "1"), "--reuse-base", str(first)]) == 0
    )
    assert len(_translations(calls)) == 1


@pytest.mark.parametrize("extra", [[], ["--no-allowlist"]])
def test_a_candidate_with_an_unknown_agent_flag_starts_nothing(repo, tmp_path, monkeypatch, capsys, extra):
    wf = WORKFLOW.replace("--effort xhigh", "--mcp-config evil.json")
    _branch(repo, "evil", "cand", {".github/workflows/subtitle-pipeline.yml": wf})
    run, calls = _fake(ANSWERS)
    monkeypatch.setattr(gb, "EXEC", run)
    out = tmp_path / "r"
    argv = ["run", "--base", "cand", "--candidate", "evil", "--out", str(out), *extra]
    assert gb.main(["--repo", str(repo), *argv]) == 2
    assert calls == [] and not out.exists()
    assert "--mcp-config" in capsys.readouterr().err
