"""Structural guard: the pipeline's OAuth token is selectable per run.

Convention: the ``oauth_token`` input names the account. ``default`` (or an
empty value on push-triggered runs) uses ``secrets.CLAUDE_CODE_OAUTH_TOKEN``;
any other value ``X`` uses ``secrets.CLAUDE_CODE_OAUTH_TOKEN_X`` (option
values are literal uppercase suffixes — GH expressions have no upper()).

Fail-fast: when a named account is selected and its secret is missing or
empty, the run must FAIL before any LLM step — silently falling back to the
default account would burn the primary account's weekly limits unnoticed.
The expression resolves to '' in that case and explicit guard steps abort; it
must also never leak a boolean (a bare ``a && b`` expression that evaluates
false would stringify to ``'false'`` and be sent as the token).

Reach: the token is set only on the steps that use it. A workflow-level env
hands it to every step of every job — package installs, the commit job — and
a step that never needed it is one more place it can leak from. Expressions
cannot be named, so each of those steps repeats the same one; the copies are
held identical here.
"""

from pathlib import Path

import pytest
import yaml

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"
ACTION = "anthropics/claude-code-action@"
SECRET = "CLAUDE_CODE_OAUTH_TOKEN"


def _load(name: str = "subtitle-pipeline.yml") -> dict:
    return yaml.safe_load((WORKFLOWS / name).read_text(encoding="utf-8"))


def _on(wf: dict) -> dict:
    # PyYAML parses the bare `on:` key as boolean True.
    return wf.get("on", wf.get(True))


def _steps() -> list[tuple[str, dict]]:
    return [(job_name, step) for job_name, job in _load()["jobs"].items() for step in job.get("steps", [])]


def _token_values() -> list[tuple[str, dict, str]]:
    found = []
    for job_name, step in _steps():
        for section in ("env", "with"):
            for value in (step.get(section) or {}).values():
                if SECRET in str(value):
                    found.append((job_name, step, str(value)))
    return found


def _label(job_name: str, step: dict) -> tuple[str, str]:
    return job_name, step.get("name") or step.get("uses", "")


def _uses_the_token(step: dict) -> bool:
    run = str(step.get("run", ""))
    return (
        str(step.get("uses", "")).startswith(ACTION)
        or '"$OAUTH_TOKEN"' in run
        # the journal tool redacts the value it reads from this variable
        or "--secret-env OAUTH_TOKEN" in run
    )


def _expression() -> str:
    values = {value for _, _, value in _token_values()}
    assert len(values) == 1, f"every step must compute the token with the same expression, found: {sorted(values)}"
    return values.pop()


def test_oauth_token_input_on_dispatch_and_call() -> None:
    on = _on(_load())

    dispatch = on["workflow_dispatch"]["inputs"]
    assert "oauth_token" in dispatch, "workflow_dispatch is missing the `oauth_token` input"
    assert dispatch["oauth_token"].get("type") == "choice"
    assert dispatch["oauth_token"].get("default") == "default"
    options = dispatch["oauth_token"].get("options", [])
    assert "default" in options
    assert "EXTRA" in options
    # non-default options are literal secret-name suffixes; expressions have
    # no upper(), so lowercase options would silently miss the secret
    for opt in options:
        if opt != "default":
            assert opt == opt.upper(), f"non-default option must be an uppercase suffix: {opt!r}"

    call = on["workflow_call"]["inputs"]
    assert "oauth_token" in call, "workflow_call is missing the `oauth_token` input"
    assert call["oauth_token"].get("type") == "string"
    assert call["oauth_token"].get("default") == "default"


def test_oauth_token_expression_no_silent_fallback() -> None:
    expr = _expression()
    assert "CLAUDE_CODE_OAUTH_TOKEN_{0}" in expr, (
        f"the token must resolve the named secret via format('CLAUDE_CODE_OAUTH_TOKEN_{{0}}', …), got: {expr!r}"
    )
    assert "inputs.oauth_token" in expr, f"the token must be driven by inputs.oauth_token, got: {expr!r}"
    # the default secret may be used ONLY behind the explicit == 'default' /
    # empty-input condition — a bare `|| secrets.CLAUDE_CODE_OAUTH_TOKEN`
    # tail after the named lookup is the silent-fallback bug shape
    assert "inputs.oauth_token == 'default'" in expr, (
        f"default secret must be gated by an explicit == 'default' condition, got: {expr!r}"
    )
    tail = expr[expr.index("CLAUDE_CODE_OAUTH_TOKEN_{0}") :]
    assert not tail.rstrip("}' ").rstrip().endswith("secrets.CLAUDE_CODE_OAUTH_TOKEN"), (
        f"named-secret miss must NOT fall back to the default secret: {expr!r}"
    )
    # boolean-false must never stringify into the token value
    assert "|| ''" in expr, f"expression must end with || '' so a false branch yields empty, got: {expr!r}"


def test_token_guard_steps_fail_on_empty() -> None:
    text = (WORKFLOWS / "subtitle-pipeline.yml").read_text(encoding="utf-8")
    guards = [line for line in text.splitlines() if '-z "$OAUTH_TOKEN"' in line]
    assert len(guards) >= 2, (
        "expected explicit empty-token guard steps in both LLM jobs "
        f"(translate-and-review, build-timecodes), found {len(guards)}"
    )


def test_all_claude_steps_use_selected_token() -> None:
    expr = _expression()
    actions = [step for _, step in _steps() if str(step.get("uses", "")).startswith(ACTION)]
    assert len(actions) >= 3, f"expected 3+ claude-code-action steps, found {len(actions)}"
    for step in actions:
        assert step["with"]["claude_code_oauth_token"] == expr, f"{step['name']!r} must use the selected token"


@pytest.mark.parametrize("name", sorted(p.name for p in WORKFLOWS.glob("*.yml")))
def test_no_workflow_level_env_holds_a_secret(name: str) -> None:
    env = _load(name).get("env") or {}
    held = [key for key, value in env.items() if "secrets." in str(value) or "secrets[" in str(value)]
    assert not held, f"{name}: workflow-level env reaches every step of every job: {held}"


def test_no_job_level_env_holds_the_token() -> None:
    for job_name, job in _load()["jobs"].items():
        held = [key for key, value in (job.get("env") or {}).items() if SECRET in str(value)]
        assert not held, f"{job_name}: job-level env reaches every step of the job: {held}"


def test_token_reaches_only_the_steps_that_use_it() -> None:
    holding = {_label(job, step) for job, step, _ in _token_values()}
    using = {_label(job, step) for job, step in _steps() if _uses_the_token(step)}
    assert holding == using


def test_every_step_reading_the_token_variable_sets_it() -> None:
    # without it, `-z "$OAUTH_TOKEN"` fails every run and the journal tool
    # redacts nothing — both without a word
    expr = _expression()
    for job_name, step in _steps():
        run = str(step.get("run", ""))
        if "OAUTH_TOKEN" in run:
            assert (step.get("env") or {}).get("OAUTH_TOKEN") == expr, f"{job_name}: {step['name']!r}"


def test_commit_job_never_sees_the_token() -> None:
    job = _load()["jobs"]["commit"]
    assert SECRET not in yaml.safe_dump(job)
