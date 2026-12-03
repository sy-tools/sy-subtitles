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
    assert gb.main(["--repo", str(repo), *_args(out, "--mode", "full", "--runs", "3")]) == 130
    assert len(calls) <= 2  # no retry after a signal, no further runs
    assert (out / "report.md").exists()
