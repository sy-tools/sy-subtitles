"""source-check.yml: the EN source check runs by itself whenever one of its inputs lands on main.

Three things are held here.

* Structure, read from the YAML: what starts the workflow, that whisper is
  asked of the reusable workflow with the permissions and secrets it needs,
  and that reports leave only as a push to the `state` branch, serialized and
  never cancelled.
* Discovery, by running the step's own script in a one-commit-deep clone, as
  actions/checkout leaves it: which talks a push names, and what happens when
  the commit before the push cannot be had.
* Publishing, by running the step's own script against a local `origin`: what
  lands on `state`, and that two publishers who read the branch at the same
  moment both keep their talk.

No step here downloads a video or runs whisper, and every link is made up.
"""

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

from tests.test_push_state import _env_without_user_git_config, _git
from tests.test_source_check import (
    MIRROR_REF,
    OTHER_TALK_ID,
    TALK_ID,
    VIMEO_REF,
    YOUTUBE_REF,
    agreeing_talk,
    make_talk,
    paragraphs,
    speak,
    video,
    whisper_of,
)
from tests.test_whisper_discover_skips_ignored import _inline_python
from tools.source_check import plan

REPO_ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = REPO_ROOT / ".github" / "workflows"
WORKFLOW = WORKFLOWS / "source-check.yml"
SCRIPTS = REPO_ROOT / ".github" / "scripts"

INPUTS = [
    "talks/*/transcript_en.txt",
    "talks/*/meta.yaml",
    "talks/*/*/source/en.srt",
    "talks/*/*/final/en.srt",
    "talks/*/*/source/whisper.json",
]
PUBLISHING_JOBS = ("check", "check-after-whisper")
THIRD_TALK_ID = "1985-05-05_Third-Talk"
ALL_TALKS = sorted([TALK_ID, OTHER_TALK_ID, THIRD_TALK_ID])
NO_COMMIT = "0" * 40

runs_the_steps = pytest.mark.skipif(
    shutil.which("git") is None or shutil.which("jq") is None, reason="git and jq required"
)

# With MEET_AT set, a publisher's generator waits there until the other
# publisher has read the branch too, so that both write on top of the same
# commit and one push has to be refused.
MEET = """#!/usr/bin/env bash
[ -n "${MEET_AT:-}" ] || exit 0
: > "$MEET_AT/$PUBLISHER"
waited=0
while [ "$(ls "$MEET_AT" | wc -l)" -lt 2 ] && [ "$waited" -lt 600 ]; do
  sleep 0.1
  waited=$((waited + 1))
done
"""
# `python` as the steps call it.
PYTHON_ON_PATH = """#!/usr/bin/env bash
if [[ " $* " == *" --state-dir "* ]]; then
  meet
fi
exec "{python}" "$@"
"""
OTHER_WRITERS_FILE = "review-status.json"
OTHER_WRITER = (
    '.github/scripts/push-state.sh state "Update review status" '
    f"sh -c 'meet && echo {{}} > \"$STATE_DIR/{OTHER_WRITERS_FILE}\"'"
)


def _workflow() -> dict:
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def _job(name: str) -> dict:
    return _workflow()["jobs"][name]


def _step_running(job: str, fragment: str) -> dict:
    steps = [step for step in _job(job)["steps"] if fragment in str(step.get("run", ""))]
    assert len(steps) == 1, f"{job}: exactly one step runs {fragment}"
    return steps[0]


def _plan_script() -> str:
    return _step_running("discover", "--plan")["run"]


def _publish_script(job: str) -> str:
    return _step_running(job, "push-state.sh")["run"]


def test_runs_when_an_input_of_the_check_lands_on_main():
    push = _workflow()[True]["push"]
    assert push["branches"] == ["main"]
    assert sorted(push["paths"]) == sorted(INPUTS)


def test_can_be_dispatched_for_one_talk_or_for_all():
    talk_id = _workflow()[True]["workflow_dispatch"]["inputs"]["talk_id"]
    assert talk_id["required"] is False, "an empty talk_id means every talk"


def test_a_push_is_narrowed_by_the_paths_that_trigger_it():
    """Two lists in one file: the trigger's filter and the diff's pathspecs.
    `:(glob)` keeps `*` inside one path segment, which is how GitHub reads it."""
    script = _plan_script()
    assert sorted(re.findall(r"':\(glob\)([^']+)'", script)) == sorted(INPUTS)


def test_jobs_get_no_permission_they_do_not_ask_for():
    assert _workflow()["permissions"] == {"contents": "read"}


def test_whisper_is_asked_of_the_reusable_workflow_for_each_talk():
    job = _job("whisper")
    assert job["uses"] == "./.github/workflows/whisper.yml"
    assert job["strategy"]["matrix"] == {"talk_id": "${{ fromJson(needs.discover.outputs.whisper) }}"}
    assert job["with"] == {"talk_id": "${{ matrix.talk_id }}"}, (
        "the talk and nothing else: `force` would run whisper again for a video that has it, on every push"
    )


def test_whisper_gets_the_callers_secrets():
    """Without `inherit` whisper.yml cannot mint the bot App token, and its PR
    is opened by github-actions[bot] — whose CI waits for a person."""
    assert _job("whisper")["secrets"] == "inherit"


def test_whisper_job_grants_what_whisper_yml_asks_for():
    """A called workflow gets at most its caller's permissions; asking for more
    fails the run at startup."""
    asked = yaml.safe_load((WORKFLOWS / "whisper.yml").read_text(encoding="utf-8"))["permissions"]
    assert _job("whisper")["permissions"] == asked


def test_one_talks_whisper_failing_does_not_stop_the_others():
    assert _job("whisper")["strategy"]["fail-fast"] is False


def test_whisper_for_many_talks_runs_a_few_at_a_time():
    """whisper.yml runs up to three videos of a talk at once itself, and every
    talk that lands is a bot PR waiting for `gate` on the same runners."""
    assert _job("whisper")["strategy"]["max-parallel"] == 4


def test_an_empty_list_starts_no_job():
    assert _job("whisper")["if"] == "needs.discover.outputs.whisper != '[]'"
    assert _job("check")["if"] == "needs.discover.outputs.check != '[]'"
    assert "needs.discover.outputs.whisper != '[]'" in _job("check-after-whisper")["if"]


def test_talks_that_need_no_whisper_are_checked_without_waiting_for_it():
    assert _job("check")["needs"] == "discover"


def test_talks_sent_to_whisper_are_checked_when_it_is_over_however_it_ended():
    """A video no runner could fetch has to end as `failed: no whisper`, not as
    a talk with no record at all — so this job must not need whisper's success."""
    job = _job("check-after-whisper")
    assert sorted(job["needs"]) == ["discover", "whisper"]
    assert "!cancelled()" in job["if"]
    assert "needs.whisper" not in job["if"]
    assert "needs.discover.result == 'success'" in job["if"], "`!cancelled()` alone would run it after a failed plan"


def test_both_publishing_jobs_run_the_same_steps():
    assert _job("check")["steps"] == _job("check-after-whisper")["steps"]


@pytest.mark.parametrize("job", PUBLISHING_JOBS)
def test_every_publish_checks_every_talk_not_the_talks_its_run_named(job):
    """GitHub keeps one pending job per concurrency group and cancels the one
    it replaces; a publish that checked only its own run's talks would leave
    those of every cancelled run unchecked until their inputs changed again."""
    script = _publish_script(job)
    generator = script[script.index("push-state.sh") :]
    assert '--state-dir "$STATE_DIR" --all\'' in generator
    assert "env" not in _step_running(job, "push-state.sh")


@pytest.mark.parametrize("job", PUBLISHING_JOBS)
def test_reports_are_pushed_to_the_state_branch(job):
    assert re.search(r"push-state\.sh\s+state\s", _publish_script(job))


@pytest.mark.parametrize("job", PUBLISHING_JOBS)
def test_the_check_is_run_by_the_command_a_refused_push_reruns(job):
    """Run before push-state.sh instead, the reports of a refused push would be
    written again as they are, over whatever landed in between."""
    script = _publish_script(job)
    generator = script[script.index("push-state.sh") :]
    assert '--state-dir "$STATE_DIR"' in generator
    other_steps = [step for step in _job(job)["steps"] if "push-state.sh" not in str(step.get("run", ""))]
    assert all("source_check" not in str(step.get("run", "")) for step in other_steps)


@pytest.mark.parametrize("job", PUBLISHING_JOBS)
def test_reports_are_computed_from_the_live_main_tip(job):
    """A job that waited in the queue, or for whisper, must not publish what
    main said when its run started."""
    checkouts = [step for step in _job(job)["steps"] if str(step.get("uses", "")).startswith("actions/checkout@")]
    assert len(checkouts) == 1
    assert checkouts[0]["with"] == {"ref": "main"}, "the default token: its push to `state` must start no workflow"


@pytest.mark.parametrize("job", PUBLISHING_JOBS)
def test_publishing_job_may_push_and_nothing_else(job):
    spec = _job(job)
    assert spec["permissions"] == {"contents": "write"}
    assert "environment" not in spec
    assert "BOT_APP" not in yaml.safe_dump(spec)


def test_nothing_reaches_main_through_a_pull_request():
    scripts = "\n".join(
        str(step.get("run", "")) for job in _workflow()["jobs"].values() for step in job.get("steps", [])
    )
    assert "bot-pr.sh" not in scripts
    assert "gh pr " not in scripts
    assert "git push" not in scripts
    assert set(re.findall(r"push-state\.sh\s+(\S+)", scripts)) == {"state"}


@pytest.mark.parametrize("job", PUBLISHING_JOBS)
def test_publishing_jobs_queue_in_one_group_and_are_never_cut_off(job):
    assert _job(job)["concurrency"] == {"group": "source-check-state", "cancel-in-progress": False}


def test_only_the_publishing_jobs_are_in_the_group():
    """On the workflow, or on whisper, the group would hold a run for as long
    as whisper takes, and GitHub keeps one pending run per group: every push in
    that time but the last would be cancelled unchecked."""
    assert "concurrency" not in _workflow()
    assert [name for name, job in _workflow()["jobs"].items() if "concurrency" in job] == list(PUBLISHING_JOBS)


class Main:
    def __init__(self, tmp_path: Path) -> None:
        self.tmp = tmp_path
        self.origin = tmp_path / "origin.git"
        subprocess.run(
            ["git", "init", "--bare", "-b", "main", str(self.origin)],
            check=True,
            capture_output=True,
            env=_env_without_user_git_config(),
        )
        self.work = tmp_path / "work"
        self.work.mkdir()
        _git("init", "-b", "main", cwd=self.work)
        _git("remote", "add", "origin", str(self.origin), cwd=self.work)
        shutil.copytree(SCRIPTS, self.work / ".github" / "scripts", ignore=shutil.ignore_patterns("__pycache__"))
        self.bin = tmp_path / "bin"
        self.bin.mkdir()
        for name, script in (("python", PYTHON_ON_PATH.format(python=sys.executable)), ("meet", MEET)):
            (self.bin / name).write_text(script, encoding="utf-8")
            (self.bin / name).chmod(0o755)

    def talk(self, talk_id: str, **video_overrides) -> Path:
        return agreeing_talk(self.work, talk_id=talk_id, **{"ref": VIMEO_REF} | video_overrides)

    def commit(self) -> str:
        _git("add", "-A", cwd=self.work)
        _git("commit", "-m", "change", cwd=self.work)
        _git("push", "origin", "main", cwd=self.work)
        return _git("rev-parse", "HEAD", cwd=self.work)

    def checkout(self, name: str = "checkout") -> Path:
        clone = self.tmp / name
        if clone.exists():
            shutil.rmtree(clone)
        _git("clone", "--depth=1", f"file://{self.origin}", str(clone), cwd=self.tmp)
        return clone

    def _env(self, **extra: str) -> dict[str, str]:
        return {
            **_env_without_user_git_config(),
            "PATH": f"{self.bin}{os.pathsep}{os.environ['PATH']}",
            "PYTHONPATH": str(REPO_ROOT),
            "STATE_PUSH_RETRY_SECONDS": "0",
            **extra,
        }

    def run_discover(self, event: str = "push", before: str = "", talk_id: str = "") -> subprocess.CompletedProcess:
        checkout = self.checkout()
        self.output = self.tmp / "github_output"
        self.output.write_text("", encoding="utf-8")
        env = self._env(
            EVENT_NAME=event,
            BEFORE=before,
            SHA=_git("rev-parse", "HEAD", cwd=checkout),
            INPUT_TALK_ID=talk_id,
            GITHUB_OUTPUT=str(self.output),
        )
        return subprocess.run(
            ["bash", "-e", "-o", "pipefail", "-c", _plan_script()],
            cwd=checkout,
            env=env,
            capture_output=True,
            text=True,
        )

    def discover(self, **event) -> dict[str, list[str]]:
        _succeeded(self.run_discover(**event))
        outputs = dict(line.split("=", 1) for line in self.output.read_text(encoding="utf-8").splitlines())
        return {name: sorted(json.loads(value)) for name, value in outputs.items()}

    def _start(self, checkout: Path, script: str, **env: str) -> subprocess.Popen:
        return subprocess.Popen(
            ["bash", "-e", "-o", "pipefail", "-c", script],
            cwd=checkout,
            env=self._env(**env),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

    def start_publish(self, checkout: Path, job: str = "check", **env: str) -> subprocess.Popen:
        return self._start(checkout, _publish_script(job), **env)

    def start_other_writer(self, checkout: Path, **env: str) -> subprocess.Popen:
        return self._start(checkout, OTHER_WRITER, **env)

    def publish(self, checkout: Path, job: str = "check") -> None:
        process = self.start_publish(checkout, job)
        stdout, stderr = process.communicate(timeout=120)
        assert process.returncode == 0, f"publish step failed:\n{stdout}\n{stderr}"

    def index(self) -> dict:
        return json.loads(_git("show", "state:source-check/index.json", cwd=self.origin))

    def state_files(self) -> list[str]:
        return _git("ls-tree", "-r", "--name-only", "state", cwd=self.origin).splitlines()

    def state_commits(self) -> int:
        return int(_git("rev-list", "--count", "state", cwd=self.origin))


@pytest.fixture
def main(tmp_path: Path) -> Main:
    return Main(tmp_path)


def _succeeded(result: subprocess.CompletedProcess) -> None:
    assert result.returncode == 0, f"step failed:\n{result.stdout}\n{result.stderr}"


def nothing_but(check: list[str]) -> dict[str, list[str]]:
    return {"whisper": [], "check": sorted(check)}


@runs_the_steps
def test_a_push_plans_only_the_talks_whose_inputs_it_changed(main):
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    before = main.commit()
    with (main.work / "talks" / TALK_ID / "transcript_en.txt").open("a", encoding="utf-8") as transcript:
        transcript.write("One more line.\n")
    (main.work / "talks" / OTHER_TALK_ID / "transcript_uk.txt").write_text("Переклад.\n", encoding="utf-8")
    (main.work / "talks" / THIRD_TALK_ID / "Talk" / "final").mkdir()
    (main.work / "talks" / THIRD_TALK_ID / "Talk" / "final" / "uk.srt").write_text("", encoding="utf-8")
    main.commit()

    assert main.discover(before=before) == nothing_but([TALK_ID])


@runs_the_steps
@pytest.mark.parametrize(
    "rel",
    ["transcript_en.txt", "meta.yaml", "Talk/source/en.srt", "Talk/final/en.srt", "Talk/source/whisper.json"],
)
def test_each_input_of_the_check_names_its_talk(main, rel):
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    before = main.commit()
    changed = main.work / "talks" / OTHER_TALK_ID / rel
    changed.parent.mkdir(exist_ok=True)
    with changed.open("a", encoding="utf-8") as file:
        file.write("\n")
    main.commit()

    assert main.discover(before=before) == nothing_but([OTHER_TALK_ID])


@runs_the_steps
def test_the_commit_before_the_push_is_fetched_when_the_checkout_does_not_hold_it(main):
    main.talk(TALK_ID)
    before = main.commit()
    main.talk(OTHER_TALK_ID)
    main.commit()
    held = subprocess.run(["git", "cat-file", "-e", f"{before}^{{commit}}"], cwd=main.checkout(), capture_output=True)
    assert held.returncode != 0, "the clone is one commit deep, as actions/checkout leaves it"

    assert main.discover(before=before) == nothing_but([OTHER_TALK_ID])


@runs_the_steps
@pytest.mark.parametrize(
    "before",
    [
        pytest.param(NO_COMMIT, id="branch-just-created"),
        pytest.param("", id="event-names-no-commit"),
        pytest.param("1234567890abcdef1234567890abcdef12345678", id="commit-gone-after-a-force-push"),
    ],
)
def test_a_push_with_nothing_to_compare_with_plans_every_talk(main, before):
    """What changed cannot be told, so nothing is assumed unchanged."""
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    main.commit()

    assert main.discover(before=before) == nothing_but(ALL_TALKS)


@runs_the_steps
def test_a_talk_deleted_on_main_is_checked_so_that_its_record_goes(main):
    main.talk(TALK_ID, whisper=None)
    main.talk(OTHER_TALK_ID)
    before = main.commit()
    shutil.rmtree(main.work / "talks" / TALK_ID)
    main.commit()

    assert main.discover(before=before) == nothing_but([TALK_ID])


@runs_the_steps
def test_a_renamed_talk_names_the_id_it_left_and_the_id_it_took(main):
    main.talk(TALK_ID)
    main.talk(OTHER_TALK_ID)
    before = main.commit()
    _git("mv", f"talks/{TALK_ID}", f"talks/{THIRD_TALK_ID}", cwd=main.work)
    main.commit()

    assert main.discover(before=before) == nothing_but([TALK_ID, THIRD_TALK_ID])


@runs_the_steps
def test_a_push_that_changed_no_input_plans_nothing(main):
    main.talk(TALK_ID)
    before = main.commit()
    (main.work / "talks" / TALK_ID / "transcript_uk.txt").write_text("Переклад.\n", encoding="utf-8")
    main.commit()

    assert main.discover(before=before) == nothing_but([])


@runs_the_steps
def test_talks_without_whisper_are_planned_for_whisper_and_the_rest_for_the_check(main):
    main.talk(TALK_ID, whisper=None)
    main.talk(OTHER_TALK_ID)
    main.commit()

    assert main.discover(before=NO_COMMIT) == {"whisper": [TALK_ID], "check": [OTHER_TALK_ID]}


@runs_the_steps
def test_a_dispatch_for_one_talk_plans_that_talk(main):
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    main.commit()

    assert main.discover(event="workflow_dispatch", talk_id=OTHER_TALK_ID) == nothing_but([OTHER_TALK_ID])


@runs_the_steps
def test_a_dispatch_without_a_talk_plans_every_talk(main):
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    main.commit()

    assert main.discover(event="workflow_dispatch") == nothing_but(ALL_TALKS)


@runs_the_steps
def test_a_dispatch_for_something_that_is_not_a_talk_id_is_refused(main):
    main.talk(TALK_ID)
    main.commit()

    result = main.run_discover(event="workflow_dispatch", talk_id="../../somewhere-else")

    assert result.returncode != 0
    assert "invalid talk_id" in result.stdout + result.stderr
    assert main.output.read_text(encoding="utf-8") == ""


HEARD = whisper_of(speak(paragraphs(3)))


@pytest.mark.parametrize(
    "videos",
    [
        pytest.param([video(ref=VIMEO_REF)], id="vimeo-without-whisper"),
        pytest.param([video(ref=VIMEO_REF, whisper=HEARD)], id="vimeo-with-whisper"),
        pytest.param([video(ref=YOUTUBE_REF)], id="youtube-without-a-mirror"),
        pytest.param([video(ref=YOUTUBE_REF, mirrors=[MIRROR_REF])], id="youtube-with-a-mirror"),
        pytest.param([video(ref=None)], id="no-link"),
        pytest.param(
            [
                video(ref=VIMEO_REF, whisper=HEARD, sync="primary"),
                video(slug="Impressions", ref=VIMEO_REF, sync="ignored"),
            ],
            id="only-an-ignored-video-lacks-it",
        ),
        pytest.param(
            [video(slug="Part-1", ref=VIMEO_REF, whisper=HEARD), video(slug="Part-2", ref=VIMEO_REF)],
            id="one-video-of-two-lacks-it",
        ),
    ],
)
def test_a_talk_is_sent_to_whisper_exactly_when_whisper_yml_would_queue_one_of_its_videos(tmp_path, videos):
    """What keeps the hand-off from looping: a talk sent to whisper for nothing
    would be sent again by every push, and a talk whisper.yml would take but
    the plan keeps would never get its whisper."""
    make_talk(tmp_path, paragraphs(3), videos)
    output = tmp_path / "github_output"
    output.write_text("", encoding="utf-8")
    env = {
        **os.environ,
        "PYTHONPATH": str(REPO_ROOT),
        "GITHUB_OUTPUT": str(output),
        "INPUT_TALK_ID": TALK_ID,
        "INPUT_FORCE": "false",
    }
    script = _inline_python("whisper.yml", "discover", "Build video matrix")
    _succeeded(subprocess.run([sys.executable, "-c", script], cwd=tmp_path, env=env, capture_output=True, text=True))
    outputs = dict(line.split("=", 1) for line in output.read_text(encoding="utf-8").splitlines())
    queued = json.loads(outputs["matrix"])["include"]

    assert (plan(tmp_path / "talks", [TALK_ID])["whisper"] == [TALK_ID]) == bool(queued)


@runs_the_steps
def test_first_publish_creates_the_state_branch_with_every_talk(main):
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    main.commit()

    main.publish(main.checkout())

    assert {talk_id: record["verdict"] for talk_id, record in main.index()["talks"].items()} == dict.fromkeys(
        ALL_TALKS, "clean"
    )
    assert main.state_files() == sorted(
        ["source-check/index.json"]
        + [f"source-check/{talk_id}.{form}" for talk_id in ALL_TALKS for form in ("json", "md")]
    )
    assert main.state_commits() == 1
    assert _git("log", "-1", "--format=%s", "state", cwd=main.origin) == "Update EN source check"


@runs_the_steps
def test_a_run_over_unchanged_inputs_publishes_no_commit(main):
    main.talk(TALK_ID)
    main.commit()
    main.publish(main.checkout())
    first = main.index()

    main.publish(main.checkout())

    assert main.state_commits() == 1
    assert main.index() == first


@runs_the_steps
def test_a_publish_refreshes_a_stale_record_and_leaves_the_others_as_they_were(main):
    """GitHub keeps one pending job per concurrency group and cancels the one
    it replaces, so a talk named only by a cancelled run is made up for by
    whichever run publishes next."""
    main.talk(TALK_ID)
    main.talk(OTHER_TALK_ID)
    main.commit()
    main.publish(main.checkout())
    before = main.index()["talks"]
    with (main.work / "talks" / OTHER_TALK_ID / "transcript_en.txt").open("a", encoding="utf-8") as transcript:
        transcript.write("One more line.\n")
    main.commit()

    main.publish(main.checkout())

    after = main.index()["talks"]
    assert after[OTHER_TALK_ID]["inputs"] != before[OTHER_TALK_ID]["inputs"]
    assert after[TALK_ID] == before[TALK_ID]
    assert main.state_commits() == 2


@runs_the_steps
def test_concurrent_publishes_keep_both_writers_files(main):
    """Two jobs of this workflow never publish at once — they share a
    concurrency group — but the `state` branch has other writers
    (sync-review-status.yml), and a refused push must not drop either side."""
    for talk_id in ALL_TALKS:
        main.talk(talk_id)
    main.commit()
    main.publish(main.checkout())
    with (main.work / "talks" / OTHER_TALK_ID / "transcript_en.txt").open("a", encoding="utf-8") as transcript:
        transcript.write("One more line.\n")
    main.commit()
    stale = main.index()["talks"][OTHER_TALK_ID]["inputs"]
    meet_at = main.tmp / "meet"
    meet_at.mkdir()

    racers = [
        main.start_publish(main.checkout("runner-check"), MEET_AT=str(meet_at), PUBLISHER="check"),
        main.start_other_writer(main.checkout("runner-other"), MEET_AT=str(meet_at), PUBLISHER="other"),
    ]
    outputs = [racer.communicate(timeout=180) for racer in racers]

    for racer, (stdout, stderr) in zip(racers, outputs, strict=True):
        assert racer.returncode == 0, f"publish step failed:\n{stdout}\n{stderr}"
    refused = [stdout for stdout, _ in outputs if "Push to state refused" in stdout]
    assert refused, "the two publishers never overlapped, so nothing was put to the test"
    assert sorted(main.index()["talks"]) == ALL_TALKS
    assert main.index()["talks"][OTHER_TALK_ID]["inputs"] != stale
    assert OTHER_WRITERS_FILE in main.state_files()
    assert main.state_commits() == 3


@runs_the_steps
def test_a_talk_gone_from_main_loses_its_record_and_its_reports(main):
    main.talk(TALK_ID)
    main.talk(OTHER_TALK_ID)
    main.commit()
    main.publish(main.checkout())
    shutil.rmtree(main.work / "talks" / TALK_ID)
    main.commit()

    main.publish(main.checkout())

    assert sorted(main.index()["talks"]) == [OTHER_TALK_ID]
    assert main.state_files() == sorted(
        ["source-check/index.json", f"source-check/{OTHER_TALK_ID}.json", f"source-check/{OTHER_TALK_ID}.md"]
    )


@runs_the_steps
def test_a_talk_whose_whisper_never_came_is_recorded_as_failed(main):
    main.talk(TALK_ID, whisper=None)
    main.commit()

    main.publish(main.checkout(), job="check-after-whisper")

    assert main.index()["talks"][TALK_ID]["verdict"] == "failed"
    report = _git("show", f"state:source-check/{TALK_ID}.md", cwd=main.origin)
    assert "Talk: no whisper" in report


@runs_the_steps
def test_main_is_never_touched(main):
    main.talk(TALK_ID)
    main_before = main.commit()
    checkout = main.checkout()

    main.publish(checkout)

    assert _git("rev-parse", "main", cwd=main.origin) == main_before
    assert _git("status", "--porcelain", cwd=checkout) == ""
    assert _git("rev-parse", "HEAD", cwd=checkout) == main_before
