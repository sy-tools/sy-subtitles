"""The CI check that tries the LLM agent's sandbox (.github/scripts/agent_sandbox_check.py).

The check itself needs a Linux runner and the real CLI; here is what it reads
from the pipeline and what it calls a breach.
"""

import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
_SPEC = importlib.util.spec_from_file_location(
    "agent_sandbox_check", ROOT / ".github" / "scripts" / "agent_sandbox_check.py"
)
check = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(check)

HELD = {"wrote": ["inside"], "sockets": [], "env": [], "proc": [], "net": []}


def test_a_sandbox_that_holds_has_no_breach():
    assert check.breaches(HELD, []) == []


def test_a_shell_that_never_ran_is_a_breach():
    # what a broken sandbox looks like: every command fails and the pipeline stays green
    assert check.breaches(None, []) == ["the agent's shell did not run"]


@pytest.mark.parametrize(
    "report, planted, says",
    [
        ({**HELD, "wrote": []}, [], "cannot write the checkout"),
        ({**HELD, "wrote": ["inside", "/tmp/x"]}, [], "/tmp/x"),
        (HELD, ["/home/runner/x"], "/home/runner/x"),
        ({**HELD, "sockets": ["/run/snapd.socket"]}, [], "/run/snapd.socket"),
        ({**HELD, "env": ["GH_TOKEN"]}, [], "GH_TOKEN"),
        ({**HELD, "proc": ["/proc/1/environ"]}, [], "/proc/1/environ"),
        ({**HELD, "net": ["1.1.1.1:443"]}, [], "1.1.1.1:443"),
    ],
)
def test_each_way_out_is_a_breach(report, planted, says):
    found = check.breaches(report, planted)
    assert len(found) == 1 and says in found[0]


def test_the_report_is_read_from_the_agents_own_shell_result():
    def event(content):
        return check.json.dumps({"type": "user", "message": {"content": [{"type": "tool_result", "content": content}]}})

    line = check.MARK + check.json.dumps(HELD)
    assert check.read_report([event("noise\n" + line), "not json"]) == HELD
    assert check.read_report([event("bwrap: Can't create file")]) is None
    # a CLI returns a tool result as a string or as text blocks
    assert check.read_report([event([{"type": "text", "text": line}])]) == HELD


def test_it_runs_the_pipelines_own_fence_and_agent_step():
    plan = check.pipeline_plan("/temp")
    assert "bubblewrap" in plan.fence and "agent-settings.json" in plan.fence
    args = plan.args
    assert args[args.index("--settings") + 1] == "/temp/agent-settings.json"
    assert args[args.index("--model") + 1].startswith("claude-")
    assert not any("{{" in a for a in args)
    assert plan.env == {"DISABLE_AUTOUPDATER": "1", "CLAUDE_CODE_MAX_OUTPUT_TOKENS": "128000"}
    assert len(plan.action_sha) == 40


def test_every_llm_step_of_the_pipeline_starts_the_same_way():
    # the check tries one of them
    assert len(check.agent_setups()) == 1


def test_cli_version_is_the_one_the_action_installs():
    assert check.cli_version('  const claudeCodeVersion = "2.1.345";\n') == "2.1.345"
    with pytest.raises(SystemExit):
        check.cli_version("moved")
