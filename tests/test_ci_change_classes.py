"""Guards for what a change is made of, and which CI lanes that earns it.

The `changes` job in ci.yml sorts a change into two classes, and each lane
says which it serves:

* `data` — `talks/`, and the typo-hint wordlist generated from it. Runs the
  unit lane, which holds every guard over shipped talk data (text hygiene, the
  meta.yaml / whisper.json schemas, the plaintext-link scan, the golden corpus)
  and the wordlist's own (`tools.build_wordlist --check`, and the oracle table
  the JS suite shares with test_build_wordlist.py). A talk-only PR that skipped
  it put a hygiene violation on main (#1686).
* `code` — everything else on the watched list. Runs every lane.

A change carrying both runs everything, as does one whose range is unknown.

Lint, the JS suite and the browser shards open no file under `talks/`, so a
data-only change does not start them: a pipeline or whisper PR is pure data,
and a browser shard that times out loading its own local page must not be able
to fail the pipeline run waiting to merge it (#1713).
"""

import re
import subprocess
from pathlib import Path

import pytest
import yaml

from tests.test_pipeline_wordlist_refresh import _detect, two_commits  # noqa: F401 — fixture re-export

REPO_ROOT = Path(__file__).resolve().parents[1]
TESTS = REPO_ROOT / "tests"
WORKFLOW = REPO_ROOT / ".github" / "workflows" / "ci.yml"

NEEDS_CODE = "needs.changes.outputs.code == 'true'"
NEEDS_DATA = "needs.changes.outputs.data == 'true'"

LANES_THAT_READ_NO_TALK_DATA = ("lint", "test-e2e", "test-e2e-mobile", "test-js")

DATA_ONLY_CHANGES = [
    pytest.param(("talks/2000-01-01_x/main/source/whisper.json",), id="whisper"),
    pytest.param(
        (
            "talks/2000-01-01_x/main/final/uk.srt",
            "talks/2000-01-01_x/main/work/timecodes.txt",
            "talks/2000-01-01_x/main/final/report.md",
        ),
        id="pipeline-build",
    ),
    pytest.param(
        (
            "talks/2000-01-01_x/transcript_uk.txt",
            "talks/2000-01-01_x/review_report.md",
            "talks/2000-01-01_x/glossary.json",
        ),
        id="translation",
    ),
    pytest.param(
        (
            "talks/2000-01-01_x/meta.yaml",
            "talks/2000-01-01_x/transcript_en.txt",
            "talks/2000-01-01_x/main/source/en.srt",
        ),
        id="add-talk",
    ),
    pytest.param(("talks/2000-01-01_x/_for_Amruta/main_uk.srt",), id="amruta-package"),
    pytest.param(("site/dict/words_uk.txt",), id="wordlist-refresh"),
]

CODE_CHANGES = [
    "tools/optimize_srt.py",
    "tests/test_optimize.py",
    "site/js/preview_state.js",
    "site/dict/uk_UA.dic",
    "requirements.txt",
    "requirements-secret-jobs.in",
    "ruff.toml",
    ".pre-commit-config.yaml",
    ".github/workflows/ci.yml",
    ".github/claude/agent-settings.json",
    ".github/scripts/bot-pr.sh",
    "workers/oauth-exchange/package-lock.json",
    ".github/scripts/sync-review-status.py",
]


def _jobs() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"]


def _detect_script() -> str:
    return next(s for s in _jobs()["changes"]["steps"] if s.get("id") == "detect")["run"]


def _path_list(name: str) -> list[str]:
    body = re.search(rf"^{name}=\(\n(.*?)^\)", _detect_script(), re.S | re.M)
    assert body, f"the detector no longer declares {name}"
    return re.findall(r"^\s*'([^']+)'\s*$", body.group(1), re.M)


@pytest.mark.parametrize("paths", DATA_ONLY_CHANGES)
def test_a_talk_data_pr_is_data_and_not_code(two_commits, tmp_path, paths):  # noqa: F811
    repo, base, head = two_commits(*paths)
    outputs = _detect(repo, tmp_path, "pull_request", base, head)
    assert outputs["data"] == "true", "the unit lane holds the shipped-data guards; it must run"
    assert outputs["code"] == "false", "no code moved: lint, JS and the browser shards have nothing to check"


@pytest.mark.parametrize("path", CODE_CHANGES)
def test_a_code_pr_is_code_and_not_data(two_commits, tmp_path, path):  # noqa: F811
    repo, base, head = two_commits(path)
    outputs = _detect(repo, tmp_path, "pull_request", base, head)
    assert outputs["code"] == "true"
    assert outputs["data"] == "false"


def test_a_pr_carrying_both_is_both(two_commits, tmp_path):  # noqa: F811
    """One code file is enough to earn every lane, whatever else rides along."""
    repo, base, head = two_commits("talks/2000-01-01_x/main/final/uk.srt", "tools/optimize_srt.py")
    outputs = _detect(repo, tmp_path, "pull_request", base, head)
    assert (outputs["code"], outputs["data"]) == ("true", "true")


def test_a_pr_outside_the_watched_paths_is_neither(two_commits, tmp_path):  # noqa: F811
    repo, base, head = two_commits("LICENSE", "README.md")
    outputs = _detect(repo, tmp_path, "pull_request", base, head)
    assert (outputs["code"], outputs["data"]) == ("false", "false")


def test_a_data_merge_onto_main_is_classified_like_its_pr(two_commits, tmp_path):  # noqa: F811
    """The merge commit of a bot PR starts a second run, on main. Without the
    same split there, every merged talk would still pay for the full matrix —
    and take its runners from the PRs queued behind it."""
    repo, base, head = two_commits("talks/2000-01-01_x/main/source/whisper.json")
    outputs = _detect(repo, tmp_path, "push", base, head)
    assert (outputs["code"], outputs["data"]) == ("false", "true")


def test_a_run_without_a_range_is_treated_as_both(two_commits, tmp_path):  # noqa: F811
    """A dispatch with no main to measure from, a first push, a force-push:
    test it rather than guess."""
    repo, _, _ = two_commits("talks/2000-01-01_x/transcript_uk.txt")
    outputs = _detect(repo, tmp_path, "workflow_dispatch")
    assert (outputs["code"], outputs["data"]) == ("true", "true")


def _on_a_branch_of_main(repo: Path) -> None:
    """The dispatched checkout: the PR branch at HEAD, main fetched beside it."""
    subprocess.run(["git", "update-ref", "refs/remotes/origin/main", "HEAD~1"], cwd=repo, check=True)


def test_a_dispatch_onto_a_talk_branch_is_classified_by_its_range_from_main(two_commits, tmp_path):  # noqa: F811
    """new-talk.yml dispatches CI onto its bot commit. Treated as unknown, that
    run paid for every browser shard on a talk-only PR: 6-8 min against ~2."""
    repo, _, _ = two_commits("talks/2000-01-01_x/meta.yaml", "talks/2000-01-01_x/transcript_en.txt")
    _on_a_branch_of_main(repo)
    outputs = _detect(repo, tmp_path, "workflow_dispatch")
    assert (outputs["code"], outputs["data"]) == ("false", "true")


def test_a_dispatch_onto_a_code_branch_is_code(two_commits, tmp_path):  # noqa: F811
    repo, _, _ = two_commits("tools/optimize_srt.py")
    _on_a_branch_of_main(repo)
    outputs = _detect(repo, tmp_path, "workflow_dispatch")
    assert (outputs["code"], outputs["data"]) == ("true", "false")


def test_a_dispatch_onto_a_branch_checks_the_wordlist_like_its_pr(two_commits, tmp_path):  # noqa: F811
    """The dispatched run is the one that reports `gate` on the PR head."""
    repo, _, _ = two_commits("glossary/terms_lookup.yaml")
    _on_a_branch_of_main(repo)
    assert _detect(repo, tmp_path, "workflow_dispatch")["wordlist"] == "true"


def test_a_dispatch_onto_a_stale_branch_measures_only_its_own_commits(two_commits, tmp_path):  # noqa: F811
    """main gained code after the branch was cut; the talk branch changed none."""
    repo, _, _ = two_commits("talks/2000-01-01_x/meta.yaml")
    branch = subprocess.run(["git", "rev-parse", "HEAD"], cwd=repo, check=True, capture_output=True, text=True)
    subprocess.run(["git", "checkout", "-q", "HEAD~1"], cwd=repo, check=True)
    (repo / "tools").mkdir()
    (repo / "tools" / "x.py").write_text("x\n", encoding="utf-8")
    subprocess.run(["git", "add", "."], cwd=repo, check=True)
    subprocess.run(["git", "commit", "-q", "-m", "main moves on"], cwd=repo, check=True)
    subprocess.run(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], cwd=repo, check=True)
    subprocess.run(["git", "checkout", "-q", branch.stdout.strip()], cwd=repo, check=True)
    outputs = _detect(repo, tmp_path, "workflow_dispatch")
    assert (outputs["code"], outputs["data"]) == ("false", "true")


def test_a_dispatch_onto_a_branch_unrelated_to_main_runs_every_lane(two_commits, tmp_path):  # noqa: F811
    repo, _, main = two_commits("talks/2000-01-01_x/meta.yaml")
    subprocess.run(["git", "update-ref", "refs/remotes/origin/main", main], cwd=repo, check=True)
    subprocess.run(["git", "checkout", "-q", "--orphan", "other"], cwd=repo, check=True)
    subprocess.run(["git", "commit", "-q", "-m", "unrelated"], cwd=repo, check=True)
    outputs = _detect(repo, tmp_path, "workflow_dispatch")
    assert (outputs["code"], outputs["data"]) == ("true", "true")


def test_a_dispatch_on_main_itself_runs_every_lane(two_commits, tmp_path):  # noqa: F811
    """On main the range from main is empty, which says nothing about the commit."""
    repo, _, _ = two_commits("talks/2000-01-01_x/transcript_uk.txt")
    subprocess.run(["git", "update-ref", "refs/remotes/origin/main", "HEAD"], cwd=repo, check=True)
    outputs = _detect(repo, tmp_path, "workflow_dispatch")
    assert (outputs["code"], outputs["data"]) == ("true", "true")


def test_every_watched_path_belongs_to_exactly_one_class() -> None:
    """A path in both lists would make every talk PR a code PR again. The
    wordlist sits under the SPA's `site/`, so the code list must exclude it."""
    code, data = _path_list("PATHS"), _path_list("DATA_PATHS")
    assert data == ["talks/", "site/dict/words_uk.txt"], f"the data class is the talk tree and its wordlist: {data}"
    assert not set(code) & set(data), f"listed under both classes: {set(code) & set(data)}"
    excluded = {c.removeprefix(":(exclude)") for c in code if c.startswith(":(exclude)")}
    for path in data:
        covering = [c for c in code if not c.startswith(":(") and (path.startswith(c) or c.startswith(path))]
        assert not covering or path in excluded, f"{path} overlaps the code path(s) {covering} and is not excluded"


def test_the_detector_publishes_both_classes() -> None:
    outputs = _jobs()["changes"]["outputs"]
    assert outputs["code"] == "${{ steps.detect.outputs.code }}"
    assert outputs["data"] == "${{ steps.detect.outputs.data }}"


@pytest.mark.parametrize("lane", LANES_THAT_READ_NO_TALK_DATA)
def test_a_lane_that_reads_no_talk_data_runs_for_code_only(lane: str) -> None:
    assert _jobs()[lane]["if"] == NEEDS_CODE, f"{lane} must not start for a data-only change"


def test_the_unit_lane_runs_for_either_class() -> None:
    """#1686: a talk-only PR skipped the unit lane and a hygiene violation
    reached main. The lane holds every guard over shipped talk data."""
    condition = _jobs()["test-unit"]["if"]
    assert NEEDS_CODE in condition and NEEDS_DATA in condition and "||" in condition, condition


def test_every_lane_is_gated_on_a_class_the_detector_publishes() -> None:
    """A lane keyed on an output nobody sets reads '' and is skipped forever —
    and `gate` counts a skipped lane as a pass."""
    jobs = _jobs()
    published = set(jobs["changes"]["outputs"])
    for name, job in jobs.items():
        if name in ("changes", "gate"):
            continue
        used = set(re.findall(r"needs\.changes\.outputs\.(\w+)", job.get("if", "")))
        assert used, f"{name} runs regardless of what changed"
        assert used <= published, f"{name} is gated on unpublished output(s) {used - published}"


# A real read of the talk tree, as opposed to a `talks/...` URL in a mocked
# GitHub response or a "talks" key in a fixture manifest.
_PY_TALK_READ = re.compile(
    r"""/\s*["']talks["']"""  # pathlib: ROOT / "talks"
    r"""|["']talks["']\s*[,)]"""  # os.path.join(root, "talks") / Path("talks")
    r"""|(?:open|glob|iglob|rglob|listdir|scandir|Path)\(\s*f?["']talks/"""
    r"""|\bTALKS(?:_DIR|_ROOT)?\b"""
)
_JS_TALK_READ = re.compile(
    r"""["']talks["']\s*[,)]"""  # path.join(ROOT, 'talks')
    r"""|(?:readFileSync|readdirSync|existsSync|statSync)\(\s*[`"']talks/"""
)
_BROWSER_MARK = re.compile(r"pytest\.mark\.(?:e2e|smoke)\b")


def _browser_modules() -> list[Path]:
    modules = [p for p in sorted(TESTS.glob("test_*.py")) if _BROWSER_MARK.search(p.read_text(encoding="utf-8"))]
    assert len(modules) >= 10, "the browser-test scan found almost nothing — its marker pattern has gone stale"
    return [*modules, TESTS / "conftest.py"]


def _talk_reads(path: Path, pattern: re.Pattern) -> list[str]:
    lines = path.read_text(encoding="utf-8").splitlines()
    return [f"{path.name}:{n}: {line.strip()}" for n, line in enumerate(lines, 1) if pattern.search(line)]


def test_no_browser_test_reads_the_talk_tree() -> None:
    """The premise of skipping test-e2e for talk data: the browser suite runs
    the SPA against mocked GitHub responses and never opens a real talk. A
    browser test that starts reading `talks/` breaks that premise — move the
    read into the unit lane, or make the e2e lane run for `data` too."""
    found = [hit for module in _browser_modules() for hit in _talk_reads(module, _PY_TALK_READ)]
    assert not found, "browser tests read real talk data, but test-e2e is skipped for it:\n" + "\n".join(found)


def test_no_js_test_reads_the_talk_tree() -> None:
    """Same premise for test-js: the Node suite exercises site/js modules."""
    suites = sorted(TESTS.glob("test_*.js"))
    assert suites, "no JS suites found"
    found = [hit for suite in suites for hit in _talk_reads(suite, _JS_TALK_READ)]
    assert not found, "JS tests read real talk data, but test-js is skipped for it:\n" + "\n".join(found)


def test_the_talk_read_patterns_recognise_a_real_read() -> None:
    """A scan that matches nothing proves nothing."""
    for line in ('TALKS = REPO_ROOT / "talks"', 'os.path.join(root, "talks")', "for p in glob('talks/*/meta.yaml'):"):
        assert _PY_TALK_READ.search(line), line
    for line in ("path.join(ROOT, 'talks')", "fs.readdirSync('talks/')"):
        assert _JS_TALK_READ.search(line), line
    for line in ('"talks": {', '{"path": "talks/2001-01-01_Test-Talk/meta.yaml", "type": "blob"},'):
        assert not _PY_TALK_READ.search(line), line


@pytest.mark.parametrize(
    "path, runs",
    [
        (".github/claude/agent-settings.json", "true"),
        (".github/workflows/subtitle-pipeline.yml", "true"),
        (".github/scripts/agent_sandbox_check.py", "true"),
        ("tools/optimize_srt.py", "false"),
    ],
)
def test_the_agent_sandbox_is_tried_when_what_builds_it_changes(two_commits, tmp_path, path, runs):  # noqa: F811
    """A CLI bump arrives as a new action pin in subtitle-pipeline.yml, and two of
    them changed what the sandbox holds without a word."""
    repo, base, head = two_commits(path)
    assert _detect(repo, tmp_path, "pull_request", base, head)["sandbox"] == runs
    assert _jobs()["test-agent-sandbox"]["if"] == "needs.changes.outputs.sandbox == 'true'"
