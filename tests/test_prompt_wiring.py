"""Every LLM step in the pipeline reads its prompt from templates/.

A prompt lives in a file so a bench (tools.glossary_bench) can run the exact
prompt CI runs, without copying it out of the workflow.
"""

from pathlib import Path
from typing import NamedTuple

import pytest
import yaml

from tools.render_prompt import render

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"


class Wiring(NamedTuple):
    job: str
    llm_step: str
    render_step: str
    step_id: str
    template: str
    values: dict[str, str]


WIRING = [
    Wiring(
        "translate-and-review",
        "Translate to Ukrainian",
        "Render translate prompt",
        "translate_prompt",
        "templates/translate_prompt.md",
        {},
    ),
    Wiring(
        "translate-and-review",
        "Review translation (2+1)",
        "Render review prompt",
        "review_prompt",
        "templates/review_prompt.md",
        {},
    ),
    Wiring(
        "build-timecodes",
        "Build timecodes (Claude)",
        "Render build prompt",
        "build_prompt",
        "templates/build_prompt.md",
        {"video_slug": "Puja", "timing_source": "whisper", "slice": "false"},
    ),
]


def _steps(job: str) -> list[dict]:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"][job]["steps"]


def _index(job: str, name: str) -> int:
    for i, step in enumerate(_steps(job)):
        if step.get("name") == name:
            return i
    raise AssertionError(f"{job}: step {name!r} not found")


def test_every_llm_step_is_wired():
    wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    llm_steps = {
        (job_name, step["name"])
        for job_name, job in wf["jobs"].items()
        for step in job.get("steps", [])
        if "claude-code-action" in step.get("uses", "")
    }
    assert llm_steps == {(w.job, w.llm_step) for w in WIRING}


@pytest.mark.parametrize("w", WIRING, ids=lambda w: w.step_id)
def test_llm_step_reads_rendered_prompt(w):
    step = _steps(w.job)[_index(w.job, w.llm_step)]
    assert step["with"]["prompt"] == f"${{{{ steps.{w.step_id}.outputs.prompt }}}}"


@pytest.mark.parametrize("w", WIRING, ids=lambda w: w.step_id)
def test_render_step_precedes_llm_step_with_same_condition(w):
    render_i, llm_i = _index(w.job, w.render_step), _index(w.job, w.llm_step)
    steps = _steps(w.job)
    assert render_i < llm_i
    assert steps[render_i]["id"] == w.step_id
    assert steps[render_i]["if"] == steps[llm_i]["if"]
    assert w.template in steps[render_i]["run"]
    for name in w.values:
        assert f"--var {name}=" in steps[render_i]["run"]


@pytest.mark.parametrize("w", WIRING, ids=lambda w: w.step_id)
def test_template_renders_for_a_real_talk_id(w):
    prompt = render((ROOT / w.template).read_text(encoding="utf-8"), "1992-07-19_Guru-Puja", **w.values)
    assert "talks/1992-07-19_Guru-Puja/" in prompt
    assert "{{" not in prompt
