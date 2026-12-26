"""A job that can reach a secret or write to the repo installs Python packages
only from a hash lock.

Every secret lives in an environment, and requirements.txt holds floors only,
so a malicious release of anything it pulls in would run beside the Claude
token or the bot App key. The media jobs and CI lanes keep the floors: they
hold no secret, their token only reads, and yt-dlp has to be fresh the day a
provider breaks it. new-talk.yml has a lock of its own, yt-dlp included.
"""

import ast
import re
import sys
from importlib.metadata import packages_distributions
from pathlib import Path

import pytest
import yaml
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"
LOCK_IN = ROOT / "requirements-secret-jobs.in"
LOCK = ROOT / "requirements-secret-jobs.txt"
# --only-binary: a source build fetches its build backend without any hash check.
LOCK_INSTALL = "pip install --require-hashes --no-deps --only-binary=:all: -r requirements-secret-jobs.txt"

# new-talk.yml holds no secret but a token that writes to the repo, and imports
# the downloader on top of what the lock above has.
NEW_TALK_IN = ROOT / "requirements-new-talk.in"
NEW_TALK_LOCK = ROOT / "requirements-new-talk.txt"
NEW_TALK_INSTALL = LOCK_INSTALL.replace(LOCK.name, NEW_TALK_LOCK.name)
LOCKS = [
    pytest.param(LOCK_IN, LOCK, id="secret-jobs"),
    pytest.param(NEW_TALK_IN, NEW_TALK_LOCK, id="new-talk"),
]

PIP_INSTALL = re.compile(r"\bpip3?\s+install\b")


# sync-subtitles.yml works on the PR's branch, and one opened before the lock
# existed does not hold it.
SYNC_INSTALL = LOCK_INSTALL.replace(LOCK.name, f'"$RUNNER_TEMP/{LOCK.name}"')
FETCH_LOCK = f'git show origin/main:{LOCK.name} > "$RUNNER_TEMP/{LOCK.name}"'


def _jobs():
    for path in sorted(WORKFLOWS.glob("*.yml")):
        workflow = yaml.safe_load(path.read_text(encoding="utf-8"))
        for job_id, job in (workflow.get("jobs") or {}).items():
            yield path.name, job_id, {"permissions": workflow.get("permissions"), **job}


def _can_write(job: dict) -> bool:
    # A mapping leaves what it does not name at none; without one, the
    # repository's default decides, which nobody sees here.
    permissions = job["permissions"]
    return not isinstance(permissions, dict) or "write" in permissions.values()


def _reaches_secrets(job: dict) -> bool:
    # The secrets are environment secrets, so the environment is the gate;
    # GITHUB_TOKEN is not one of them and every job has it.
    if "environment" in job:
        return True
    text = yaml.safe_dump(job)
    return "create-github-app-token" in text or bool(re.search(r"secrets(?!\.GITHUB_TOKEN\b)[.\[]", text))


def _runs(job: dict) -> list[str]:
    return [step["run"] for step in job.get("steps") or [] if "run" in step]


def _secret_jobs():
    return [(wf, job_id, job) for wf, job_id, job in _jobs() if _reaches_secrets(job)]


def _install_lines(job: dict) -> list[str]:
    lines = []
    for run in _runs(job):
        for line in run.replace("\\\n", " ").splitlines():
            if PIP_INSTALL.search(line) and not line.strip().startswith("#"):
                lines.append(" ".join(line.split()))
    return lines


def test_the_secret_jobs_that_install_are_the_known_ones():
    installing = {(wf, job_id) for wf, job_id, job in _secret_jobs() if _install_lines(job)}
    assert installing == {
        ("deploy-pages.yml", "deploy"),
        ("subtitle-pipeline.yml", "build-timecodes"),
        ("subtitle-pipeline.yml", "commit"),
        ("subtitle-pipeline.yml", "translate-and-review"),
        ("talk-operator.yml", "back_to_qa"),
        ("talk-operator.yml", "deliver"),
        ("talk-operator.yml", "qa"),
        ("talk-operator.yml", "take"),
        ("wordlist-refresh.yml", "refresh"),
    }


@pytest.mark.parametrize(
    ("wf", "job_id", "job"), _secret_jobs(), ids=[f"{wf}:{job_id}" for wf, job_id, _ in _secret_jobs()]
)
def test_a_secret_job_installs_only_from_the_hash_lock(wf, job_id, job):
    assert [line for line in _install_lines(job) if line != LOCK_INSTALL] == []


def _job(wf: str, job_id: str) -> dict:
    [job] = [job for w, j, job in _jobs() if (w, j) == (wf, job_id)]
    return job


_WRITING_JOBS = [(wf, job_id, job) for wf, job_id, job in _jobs() if _can_write(job) and _install_lines(job)]


@pytest.mark.parametrize(("wf", "job_id", "job"), _WRITING_JOBS, ids=[f"{wf}:{job}" for wf, job, _ in _WRITING_JOBS])
def test_a_job_that_can_write_installs_only_from_a_hash_lock(wf, job_id, job):
    lock = {"new-talk.yml": NEW_TALK_INSTALL, "sync-subtitles.yml": SYNC_INSTALL}.get(wf, LOCK_INSTALL)
    assert set(_install_lines(job)) == {lock}


def test_sync_takes_the_lock_from_main():
    [step] = [s for s in _job("sync-subtitles.yml", "sync")["steps"] if SYNC_INSTALL in s.get("run", "")]
    assert step["run"].splitlines() == [FETCH_LOCK, SYNC_INSTALL]


def _jobs_installing(line: str):
    return [(wf, job_id, job) for wf, job_id, job in _jobs() if line in _install_lines(job)]


def _lock_entries(lock: Path) -> dict[str, tuple[str, list[str]]]:
    entries: dict[str, tuple[str, list[str]]] = {}
    current = None
    for raw in lock.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("--hash="):
            assert current, f"hash before any requirement: {raw}"
            entries[current][1].append(line.removeprefix("--hash=").rstrip(" \\"))
            continue
        name, sep, version = line.rstrip(" \\").partition("==")
        assert sep, f"not pinned with ==: {raw}"
        current = canonicalize_name(name)
        entries[current] = (version, [])
    return entries


def _lock_inputs(lock_in: Path) -> list[Requirement]:
    lines = [line.split("#")[0].strip() for line in lock_in.read_text(encoding="utf-8").splitlines()]
    return [Requirement(line) for line in lines if line]


@pytest.mark.parametrize(("lock_in", "lock"), LOCKS)
def test_the_lock_is_compiled_by_pip_compile_with_hashes(lock_in, lock):
    # Dependabot recompiles a .txt only when its header names pip-compile,
    # and keeps the hashes only when the command it records asked for them.
    header = lock.read_text(encoding="utf-8")
    assert "pip-compile" in header
    assert "--generate-hashes" in header
    assert lock_in.name in header


@pytest.mark.parametrize(("lock_in", "lock"), LOCKS)
def test_every_locked_package_is_pinned_with_hashes(lock_in, lock):
    entries = _lock_entries(lock)
    assert entries
    for name, (_version, hashes) in entries.items():
        assert hashes and all(h.startswith("sha256:") for h in hashes), name


@pytest.mark.parametrize(("lock_in", "lock"), LOCKS)
def test_the_lock_satisfies_its_input(lock_in, lock):
    entries = _lock_entries(lock)
    for req in _lock_inputs(lock_in):
        name = canonicalize_name(req.name)
        assert name in entries, f"{req.name} is in {lock_in.name} but not in {lock.name}: re-run pip-compile"
        assert req.specifier.contains(entries[name][0], prereleases=True), f"{req} vs locked {entries[name][0]}"


@pytest.mark.parametrize(("lock_in", "lock"), LOCKS)
def test_the_lock_input_is_tested_by_ci(lock_in, lock):
    # The CI lanes install requirements.txt, so a package only the lock knows
    # would reach production untested.
    floors = {
        canonicalize_name(Requirement(line).name)
        for line in (ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.lstrip().startswith("#")
    }
    assert {canonicalize_name(r.name) for r in _lock_inputs(lock_in)} <= floors


def _tools_closure(start: set[str]) -> set[str]:
    seen: set[str] = set()
    todo = list(start)
    while todo:
        mod = todo.pop()
        path = ROOT / "tools" / f"{mod}.py"
        if mod in seen or not path.exists():
            continue
        seen.add(mod)
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if isinstance(node, ast.ImportFrom) and node.level == 1:
                todo.extend([node.module.split(".")[0]] if node.module else [a.name for a in node.names])
            elif isinstance(node, ast.ImportFrom) and node.module == "tools":
                todo.extend(a.name for a in node.names)
            elif isinstance(node, ast.ImportFrom) and (node.module or "").startswith("tools."):
                todo.append(node.module.split(".")[1])
            elif isinstance(node, ast.Import):
                todo.extend(a.name.split(".")[1] for a in node.names if a.name.startswith("tools."))
    return seen


def _top_level_imports(source: str) -> set[str]:
    return {
        (node.module if isinstance(node, ast.ImportFrom) else alias.name).split(".")[0]
        for node in ast.walk(ast.parse(source))
        if isinstance(node, ast.Import | ast.ImportFrom) and getattr(node, "level", 0) == 0
        for alias in node.names
        if isinstance(node, ast.Import) or node.module
    }


@pytest.mark.parametrize(
    ("lock", "jobs"),
    [
        pytest.param(LOCK, _jobs_installing(LOCK_INSTALL) + _jobs_installing(SYNC_INSTALL), id="secret-jobs"),
        pytest.param(NEW_TALK_LOCK, _jobs_installing(NEW_TALK_INSTALL), id="new-talk"),
    ],
)
def test_the_lock_holds_every_package_its_jobs_import(lock, jobs):
    run_text = "\n".join(run for _, _, job in jobs for run in _runs(job))
    modules = set(re.findall(r"-m tools\.(\w+)", run_text)) | set(re.findall(r"from tools\.(\w+) import", run_text))
    modules |= set(re.findall(r"from tools import (\w+)", run_text))
    # build-timecodes only prints this command for a person to run at home.
    modules -= {"local_whisper"}
    imported = set().union(
        *(_top_level_imports((ROOT / "tools" / f"{m}.py").read_text(encoding="utf-8")) for m in _tools_closure(modules))
    )
    # Inline `python -c` and heredocs import too; English in echo strings
    # matches as well, and is dropped below as no installed distribution.
    imported |= set(re.findall(r"(?:^|[;\"'])\s*(?:import|from)\s+(\w+)", run_text, re.M))
    third_party = imported - set(sys.stdlib_module_names) - {"tools", "__future__"}
    dists = packages_distributions()
    needed = {canonicalize_name(d) for name in third_party for d in dists.get(name, [])}
    assert needed, "the trace found nothing: the secret jobs import yaml at least"
    assert needed <= set(_lock_entries(lock)), f"imported by its jobs but not in {lock.name}"
