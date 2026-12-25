"""The Claude Code an LLM step runs is the one claude-code-action pins.

The action installs a fixed Claude Code (and Bun) at its pinned SHA, and
Dependabot bumps that SHA with both versions in it; a workflow installing its
own `@latest` would run an unreviewed release with the OAuth token in reach.
"""

from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = sorted((ROOT / ".github" / "workflows").glob("*.yml"))
ACTION = "anthropics/claude-code-action@"


def _steps() -> list[tuple[str, str, dict]]:
    found = []
    for path in WORKFLOWS:
        wf = yaml.safe_load(path.read_text(encoding="utf-8"))
        for job_name, job in (wf.get("jobs") or {}).items():
            for step in job.get("steps") or []:
                found.append((path.name, job_name, step))
    return found


STEPS = _steps()
LLM_STEPS = [s for s in STEPS if str(s[2].get("uses", "")).startswith(ACTION)]


def test_there_are_llm_steps():
    assert LLM_STEPS


@pytest.mark.parametrize("workflow,job,step", STEPS, ids=lambda v: v if isinstance(v, str) else "")
def test_no_workflow_installs_claude_code_itself(workflow, job, step):
    assert "@anthropic-ai/claude-code" not in str(step.get("run", "")), f"{workflow}:{job}: {step.get('name')!r}"
    assert not str(step.get("uses", "")).startswith("oven-sh/setup-bun@"), f"{workflow}:{job}"


@pytest.mark.parametrize("workflow,job,step", LLM_STEPS, ids=lambda v: v if isinstance(v, str) else "")
def test_llm_step_runs_the_action_pinned_claude_code(workflow, job, step):
    given = set(step.get("with") or {}) & {"path_to_claude_code_executable", "path_to_bun_executable"}
    assert not given, f"{workflow}:{job}: {step['name']!r} overrides the action's pinned install with {given}"


@pytest.mark.parametrize("workflow,job,step", LLM_STEPS, ids=lambda v: v if isinstance(v, str) else "")
def test_llm_step_keeps_claude_code_from_updating_itself(workflow, job, step):
    # the action does not set it, and a mid-job update would leave the pin
    assert (step.get("env") or {}).get("DISABLE_AUTOUPDATER") == "1", f"{workflow}:{job}: {step['name']!r}"


@pytest.mark.parametrize(("workflow", "job", "step"), LLM_STEPS)
def test_a_model_newer_than_the_pinned_cli_keeps_its_full_output(workflow, job, step):
    # A CLI that does not know the model caps a response, thinking included,
    # at 32000 tokens: a long lecture's translation is one Write and would be cut.
    env = step.get("env") or {}
    assert env.get("CLAUDE_CODE_MAX_OUTPUT_TOKENS") == "128000", f"{workflow}:{job}: {step['name']!r}"
