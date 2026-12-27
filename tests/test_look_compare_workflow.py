"""look-compare.yml shows what a pull request does to the look of the SPA, and decides nothing."""

import subprocess
from pathlib import Path

import pytest
import yaml

from tools import look_compare

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "look-compare.yml"


def _workflow():
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def _job(name):
    return _workflow()["jobs"][name]


def test_every_engine_is_compared_and_answered_for():
    (said,) = [step["env"]["SAID"] for step in _job("say")["steps"]]
    assert _job("compare")["strategy"]["matrix"]["engine"] == list(look_compare.ENGINES)
    for engine in look_compare.ENGINES:
        assert _job("compare")["outputs"][engine] == f"${{{{ steps.say.outputs.{engine} }}}}"
        assert f"${{{{ needs.compare.outputs.{engine} }}}}" in said


@pytest.fixture
def said(tmp_path):
    """What the pull request's list of checks says once every engine has been compared."""
    (step,) = [step for step in _job("compare")["steps"] if step.get("id") == "say"]
    given = tmp_path / "output"
    where = {"GITHUB_OUTPUT": str(given), "GITHUB_STEP_SUMMARY": str(tmp_path / "summary")}

    def run(look_md):
        answers = []
        for engine in look_compare.ENGINES:
            given.write_text("", encoding="utf-8")
            (tmp_path / "look.md").unlink(missing_ok=True)
            if look_md is not None:
                (tmp_path / "look.md").write_text(look_md(engine), encoding="utf-8")
            # As GitHub runs a step: the first command that fails ends it.
            subprocess.run(["bash", "-e", "-c", step["run"]], cwd=tmp_path, env={"ENGINE": engine, **where}, check=True)
            answers.append(given.read_text(encoding="utf-8").strip().removeprefix(f"{engine}="))
        return "; ".join(answers)

    return run


def test_the_answer_names_every_engine(said):
    assert (
        said(lambda engine: look_compare.summary(look_compare.Look(engine, 456)))
        == "chromium: 0 of 456 differ; firefox: 0 of 456 differ; webkit: 0 of 456 differ"
    )


def test_the_worst_one_still_fits_the_list(said):
    change = look_compare.Change("list", "phone", "dark", None, b"")
    worst = {"pictures": 999, "changes": [change] * 999, "failures": ["a screen"] * 136}
    # GitHub refuses a longer one.
    assert len(said(lambda engine: look_compare.summary(look_compare.Look(engine, **worst)))) <= 140


@pytest.mark.parametrize("look_md", [None, lambda _engine: ""], ids=["never begun", "broken off"])
def test_a_comparison_that_broke_off_says_so(said, look_md):
    assert said(look_md).startswith("chromium: the comparison broke off; firefox: ")


def test_one_that_takes_too_long_is_ended_before_its_job_is():
    """Which would end the steps that say so as well."""
    (shoots,) = [step for step in _job("compare")["steps"] if "tools.look_compare" in step.get("run", "")]
    assert shoots["timeout-minutes"] < _job("compare")["timeout-minutes"]


def test_the_job_that_runs_the_pull_request_s_code_cannot_write():
    assert _workflow()["permissions"] == {"contents": "read"}
    assert "permissions" not in _job("compare")


def test_the_job_that_can_write_runs_none_of_it():
    assert _job("say")["permissions"] == {"statuses": "write"}
    assert [step.keys() & {"uses"} for step in _job("say")["steps"]] == [set()]


def test_a_difference_holds_up_no_merge():
    (step,) = _job("say")["steps"]
    assert "-f state=success" in step["run"]
