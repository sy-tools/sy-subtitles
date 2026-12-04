"""The translator and the language reviewer get only what their prompt names.

Everything they need is in the prompt and the glossary files it names. The
project CLAUDE.md is about the repository – the SPA, CI, tooling – so a
session that auto-loads it pays for it on every turn and uses none of it.
"""

import shlex
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
LANGUAGE_STEPS = ("Translate to Ukrainian", "Review translation (2+1)")


def _steps() -> dict[str, dict]:
    wf = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    found = {
        step["name"]: step
        for job in wf["jobs"].values()
        for step in job.get("steps", [])
        if step.get("name") in LANGUAGE_STEPS
    }
    assert sorted(found) == sorted(LANGUAGE_STEPS)
    return found


def test_language_agents_load_no_project_settings():
    for name, step in _steps().items():
        args = shlex.split(step["with"]["claude_args"])
        assert "--setting-sources" in args, name
        assert "project" not in args[args.index("--setting-sources") + 1].split(","), name


def test_language_prompts_do_not_send_the_agent_to_claude_md():
    prompts = {name: step["with"]["prompt"] for name, step in _steps().items()}
    prompts["translate template"] = (ROOT / "templates" / "translate_prompt.md").read_text(encoding="utf-8")
    assert [name for name, text in prompts.items() if "CLAUDE.md" in text] == []
