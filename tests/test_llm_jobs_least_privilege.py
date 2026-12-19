"""The jobs that run an LLM agent hold no credential worth stealing.

The agent runs shell commands, and whatever its environment or working tree
holds, those commands can read. Three credentials would be within reach:

- the Claude GitHub App token: without `github_token`, claude-code-action
  trades the job's OIDC token for an App token with contents, issues and
  pull-requests write, and exports it as GITHUB_TOKEN/GH_TOKEN to the agent;
- the job token's write scopes, inherited from the workflow-level permissions;
- the job token itself, which actions/checkout leaves in .git/config.

An LLM job only reads the repository and hands its results on as artifacts;
the commit job does the writing, with its own token.
"""

from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "subtitle-pipeline.yml"
ACTION = "anthropics/claude-code-action@"


def _jobs() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]


def _llm_jobs() -> list[str]:
    return [
        name
        for name, job in _jobs().items()
        if any(str(s.get("uses", "")).startswith(ACTION) for s in job.get("steps", []))
    ]


def test_the_pipeline_has_llm_jobs():
    assert _llm_jobs() == ["translate-and-review", "build-timecodes"]


@pytest.mark.parametrize("job_name", _llm_jobs())
def test_llm_job_token_can_only_read(job_name):
    # no id-token either: that is what the App token exchange starts from
    assert _jobs()[job_name].get("permissions") == {"contents": "read"}


@pytest.mark.parametrize("job_name", _llm_jobs())
def test_llm_job_checkout_keeps_no_credentials(job_name):
    checkouts = [s for s in _jobs()[job_name]["steps"] if str(s.get("uses", "")).startswith("actions/checkout@")]
    assert checkouts
    for step in checkouts:
        assert step.get("with", {}).get("persist-credentials") is False


@pytest.mark.parametrize("job_name", _llm_jobs())
def test_llm_steps_use_the_job_token_not_an_app_token(job_name):
    steps = [s for s in _jobs()[job_name]["steps"] if str(s.get("uses", "")).startswith(ACTION)]
    for step in steps:
        assert step["with"].get("github_token") == "${{ github.token }}", step["name"]
