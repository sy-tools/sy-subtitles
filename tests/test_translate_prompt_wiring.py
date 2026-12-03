"""The translate step reads its prompt from templates/translate_prompt.md.

The prompt lives in a file so the glossary bench (tools.glossary_bench) can run
the exact prompt CI runs, per glossary variant, without copying it.
"""

from pathlib import Path

import yaml

from tools.render_prompt import render

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
TEMPLATE = ROOT / "templates" / "translate_prompt.md"
JOB = "translate-and-review"


def _steps() -> list[dict]:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"][JOB]["steps"]


def _index(name: str) -> int:
    for i, step in enumerate(_steps()):
        if step.get("name") == name:
            return i
    raise AssertionError(f"{JOB}: step {name!r} not found")


def test_translate_step_reads_rendered_prompt():
    step = _steps()[_index("Translate to Ukrainian")]
    assert step["with"]["prompt"] == "${{ steps.translate_prompt.outputs.prompt }}"


def test_render_step_precedes_translate_with_same_condition():
    render_i, translate_i = _index("Render translate prompt"), _index("Translate to Ukrainian")
    steps = _steps()
    assert render_i < translate_i
    assert steps[render_i]["id"] == "translate_prompt"
    assert steps[render_i]["if"] == steps[translate_i]["if"]
    assert "templates/translate_prompt.md" in steps[render_i]["run"]


def test_template_renders_for_a_real_talk_id():
    prompt = render(TEMPLATE.read_text(encoding="utf-8"), "1992-07-19_Guru-Puja")
    assert "talks/1992-07-19_Guru-Puja/transcript_uk.txt" in prompt
    assert "{{" not in prompt
