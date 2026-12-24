"""Structural guards for the OAuth-exchange Worker deploy workflow.

The Worker (workers/oauth-exchange/) must be deployed through CI, not from a
laptop: the workflow deploys on merge to main (paths-filtered) and on manual
dispatch, and injects the GitHub App credentials as Worker secrets from the
`main` environment's secrets — never inline, never repo secrets (those would be
readable from any branch).
"""

import json
import re
from pathlib import Path

import yaml

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"
WF = WORKFLOWS / "deploy-worker.yml"
WORKER = WORKFLOWS.parents[1] / "workers" / "oauth-exchange"


def _load():
    return yaml.safe_load(WF.read_text(encoding="utf-8"))


def test_deploys_on_main_push_touching_worker_and_on_dispatch() -> None:
    data = _load()
    on = data[True] if True in data else data["on"]  # yaml parses bare `on:` as True
    assert "workflow_dispatch" in on
    push = on["push"]
    assert push["branches"] == ["main"]
    assert any(p.startswith("workers/oauth-exchange") for p in push["paths"])
    # The workflow file itself must retrigger a deploy when it changes.
    assert ".github/workflows/deploy-worker.yml" in push["paths"]


def test_uses_wrangler_action_from_worker_directory() -> None:
    text = WF.read_text(encoding="utf-8")
    assert "cloudflare/wrangler-action@" in text
    assert "workingDirectory: workers/oauth-exchange" in text


def test_wrangler_action_is_sha_pinned() -> None:
    """Third-party action handling all four secrets must be pinned to an
    immutable commit SHA (a movable tag could be repointed at hostile code)."""
    import re

    text = WF.read_text(encoding="utf-8")
    ref = re.search(r"cloudflare/wrangler-action@(\S+)", text).group(1)
    assert re.fullmatch(r"[0-9a-f]{40}", ref), f"not SHA-pinned: {ref}"


def test_job_reads_secrets_of_main_environment() -> None:
    """The secrets live only in the `main` environment, which admits only
    branch main. A job without `environment: main` sees none of them, and
    wrangler fails on "Value for secret GH_CLIENT_ID not found"."""
    data = _load()
    assert data["jobs"]["deploy"].get("environment") == "main"


def test_worker_secrets_come_from_secrets_not_inline() -> None:
    """GH_CLIENT_ID / GH_CLIENT_SECRET must flow secret -> env -> wrangler
    `secrets:` input; a literal value in the workflow would leak the secret."""
    text = WF.read_text(encoding="utf-8")
    assert "${{ secrets.CLOUDFLARE_API_TOKEN }}" in text
    assert "${{ secrets.GH_OAUTH_CLIENT_ID }}" in text
    assert "${{ secrets.GH_OAUTH_CLIENT_SECRET }}" in text
    data = _load()
    deploy = data["jobs"]["deploy"]
    step = next(s for s in deploy["steps"] if "wrangler-action" in str(s.get("uses", "")))
    wrangler_secrets = step["with"]["secrets"].split()
    assert wrangler_secrets == ["GH_CLIENT_ID", "GH_CLIENT_SECRET"]
    assert step["env"]["GH_CLIENT_ID"] == "${{ secrets.GH_OAUTH_CLIENT_ID }}"
    assert step["env"]["GH_CLIENT_SECRET"] == "${{ secrets.GH_OAUTH_CLIENT_SECRET }}"


def test_minimal_permissions() -> None:
    data = _load()
    assert data["permissions"] == {"contents": "read"}


def test_wrangler_comes_from_the_lock_and_never_beside_the_secrets() -> None:
    """Left to itself the action runs `npm i wrangler@4` in the step that holds
    all four secrets. It uses an installed wrangler when no version is asked for."""
    steps = _load()["jobs"]["deploy"]["steps"]
    deploy = next(i for i, s in enumerate(steps) if "wrangler-action" in str(s.get("uses", "")))
    assert "wranglerVersion" not in steps[deploy]["with"]
    install = next(s for s in steps[:deploy] if "npm" in s.get("run", ""))
    # --ignore-scripts: a dependency's install script is code nobody pinned a use for
    assert install["run"].split("&&")[0].strip() == "npm ci --ignore-scripts"
    assert install["working-directory"] == steps[deploy]["with"]["workingDirectory"]
    assert "env" not in install and "secrets" not in str(install)


def test_the_worker_lock_pins_wrangler_with_hashes() -> None:
    package = json.loads((WORKER / "package.json").read_text(encoding="utf-8"))
    lock = json.loads((WORKER / "package-lock.json").read_text(encoding="utf-8"))["packages"]
    assert list(package["devDependencies"]) == ["wrangler"] and package["private"] is True
    assert re.fullmatch(r"4\.\d+\.\d+", package["devDependencies"]["wrangler"])
    assert lock["node_modules/wrangler"]["version"] == package["devDependencies"]["wrangler"]
    for name, entry in lock.items():
        if name:
            assert entry["resolved"].startswith("https://registry.npmjs.org/"), name
            assert entry["integrity"].startswith("sha512-"), name


def test_dependabot_bumps_the_worker_lock() -> None:
    updates = yaml.safe_load((WORKFLOWS.parent / "dependabot.yml").read_text(encoding="utf-8"))["updates"]
    assert "/workers/oauth-exchange" in [u["directory"] for u in updates if u["package-ecosystem"] == "npm"]
