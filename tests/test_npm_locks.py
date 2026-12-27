"""What npm installs in the deploys is what a lock names, byte for byte.

Each package.json here is installed beside a deploy's secrets or writes what it
publishes: nothing comes in that a pull request did not show.
"""

import json
import re
import subprocess
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]


def _npm_folders() -> list[str]:
    listed = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "*package.json"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    return sorted(str(Path(name).parent) for name in listed)


def _read(folder: str, name: str) -> dict:
    return json.loads((ROOT / folder / name).read_text(encoding="utf-8"))


def test_the_folders_are_found() -> None:
    assert _npm_folders() == ["tools/shrink_site", "workers/oauth-exchange"]


@pytest.mark.parametrize("folder", _npm_folders())
def test_the_lock_pins_every_package_with_its_hash(folder: str) -> None:
    package, lock = _read(folder, "package.json"), _read(folder, "package-lock.json")["packages"]
    assert package["private"] is True
    assert "dependencies" not in package
    for name, version in package["devDependencies"].items():
        assert re.fullmatch(r"\d+\.\d+\.\d+", version), f"{name} is not pinned to one version"
        assert lock[f"node_modules/{name}"]["version"] == version
    for name, entry in lock.items():
        if name:
            assert entry["resolved"].startswith("https://registry.npmjs.org/"), name
            assert entry["integrity"].startswith("sha512-"), name


def test_ci_installs_what_the_locks_name_and_runs_no_script_of_a_package() -> None:
    github = ROOT / ".github"
    lines = [
        f"{path.name}: {line.strip()}"
        for path in [*github.glob("workflows/*.yml"), *github.glob("scripts/*.sh")]
        for line in path.read_text(encoding="utf-8").splitlines()
        if re.search(r"\bnpm (?:ci|i|install|add)\b", line)
    ]
    assert lines
    assert [line for line in lines if "npm ci --ignore-scripts" not in line] == []


@pytest.mark.parametrize("folder", _npm_folders())
def test_dependabot_bumps_the_lock(folder: str) -> None:
    updates = yaml.safe_load((ROOT / ".github" / "dependabot.yml").read_text(encoding="utf-8"))["updates"]
    assert f"/{folder}" in [u["directory"] for u in updates if u["package-ecosystem"] == "npm"]
