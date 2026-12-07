"""The browser lanes install Playwright's system packages under a deadline, and retry.

`playwright install --with-deps` downloads its .debs from the runner's Ubuntu
mirror, and now and then that mirror serves them at a crawl to one runner while
another runner gets them at full speed. Waiting it out could take the whole job
timeout; a fresh attempt on the other mirror does not.
"""

import os
import re
import shutil
import signal
import stat
import subprocess
import time
from pathlib import Path

import pytest
import yaml

pytestmark = pytest.mark.skipif(shutil.which("bash") is None, reason="bash required")

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / ".github" / "workflows" / "ci.yml"
SCRIPT = ROOT / ".github" / "scripts" / "apt-retry.sh"
LANES = ("test-e2e", "test-e2e-mobile")
# What a browser job spends outside the install: checkout, the venv cache and
# the tests themselves. The slowest passing WebKit job took 1106 s of which the
# install was 943 s, the median job 210 s.
REST_OF_JOB_S = 6 * 60


def _job(name):
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"][name]


def _default(name):
    found = re.search(rf"\${{{name}:-(\d+)}}", SCRIPT.read_text(encoding="utf-8"))
    assert found, f"the script no longer has a default for {name}"
    return int(found.group(1))


def test_both_browser_lanes_install_through_the_retry_script():
    for lane in LANES:
        runs = [step.get("run", "") for step in _job(lane)["steps"]]
        installs = [run for run in runs if "playwright install" in run]
        assert len(installs) == 1, lane
        assert installs[0].startswith(".github/scripts/apt-retry.sh playwright install "), lane
        assert "--with-deps" in installs[0], lane


def test_a_job_that_needed_every_retry_still_has_time_for_its_tests():
    """The worst job that still passes: two attempts run out their deadline and
    their repair, the third takes its whole deadline and succeeds."""
    attempts = _default("APT_RETRY_ATTEMPTS")
    deadline = _default("APT_RETRY_DEADLINE")
    repair = _default("APT_RETRY_REPAIR_DEADLINE")
    assert attempts == 3
    # Twice the slowest normal install (70 s), so a healthy mirror is never cut.
    assert deadline >= 2 * 70
    worst = (attempts - 1) * (deadline + repair) + deadline
    for lane in LANES:
        budget = _job(lane)["timeout-minutes"] * 60
        assert worst + REST_OF_JOB_S <= budget, f"{lane}: {worst} s of installing leaves too little of {budget} s"


def test_the_script_is_executable_and_lints_clean():
    assert SCRIPT.stat().st_mode & stat.S_IXUSR
    if shutil.which("shellcheck"):
        subprocess.run(["shellcheck", str(SCRIPT)], check=True)


# Attempt N runs the behaviour named on line N of $PLAN (last line repeats).
# "hang" leaves a child and a grandchild behind it, as playwright -> sudo ->
# apt-get does, and records every pid so the test can see they were killed.
FAKE_INSTALLER = """#!/bin/sh
n=$(($(wc -l < "$CALLS") + 1))
echo "$*" >> "$CALLS"
what=$(sed -n "${n}p" "$PLAN")
[ -n "$what" ] || what=$(tail -n 1 "$PLAN")
case "$what" in
  ok) exit 0 ;;
  fail) exit 100 ;;
  hang)
    echo $$ >> "$PIDS"
    sh -c 'sleep 300 & echo $! >> "$PIDS"; echo $$ >> "$PIDS"; wait' &
    wait
    ;;
esac
"""


def _write_exe(path: Path, body: str) -> Path:
    path.write_text(body)
    path.chmod(0o755)
    return path


@pytest.fixture
def run(tmp_path):
    fakebin = tmp_path / "bin"
    fakebin.mkdir()
    # Root on a runner needs no password: sudo is only the way to it.
    _write_exe(fakebin / "sudo", '#!/bin/sh\nexec "$@"\n')
    _write_exe(fakebin / "dpkg", '#!/bin/sh\necho "dpkg $*" >> "$REPAIRS"\n')
    _write_exe(fakebin / "fuser", '#!/bin/sh\necho "fuser $*" >> "$REPAIRS"\nexit 1\n')
    installer = _write_exe(tmp_path / "installer", FAKE_INSTALLER)
    apt_root = tmp_path / "root"
    (apt_root / "etc" / "apt").mkdir(parents=True)
    for files in ("calls", "pids", "repairs"):
        (tmp_path / files).write_text("")

    def go(*plan, attempts=None, mirrors=None):
        deadline = 1 if "hang" in plan else 30
        (tmp_path / "plan").write_text("\n".join(plan) + "\n")
        if mirrors is not None:
            (apt_root / "etc" / "apt" / "apt-mirrors.txt").write_text(mirrors)
        env = {
            **os.environ,
            "PATH": f"{fakebin}{os.pathsep}{os.environ['PATH']}",
            "CALLS": str(tmp_path / "calls"),
            "PIDS": str(tmp_path / "pids"),
            "PLAN": str(tmp_path / "plan"),
            "REPAIRS": str(tmp_path / "repairs"),
            "APT_ROOT": str(apt_root),
            "APT_RETRY_DEADLINE": str(deadline),
            "APT_RETRY_REPAIR_DEADLINE": "5",
        }
        if attempts is not None:
            env["APT_RETRY_ATTEMPTS"] = str(attempts)
        result = subprocess.run(
            ["bash", str(SCRIPT), str(installer), "install", "webkit", "--with-deps"],
            env=env,
            capture_output=True,
            text=True,
            timeout=60,
        )
        result.calls = (tmp_path / "calls").read_text().splitlines()
        result.repairs = (tmp_path / "repairs").read_text().splitlines()
        result.pids = [int(p) for p in (tmp_path / "pids").read_text().split()]
        result.mirrors = (apt_root / "etc" / "apt" / "apt-mirrors.txt").read_text() if mirrors is not None else None
        return result

    go.apt_root = apt_root
    yield go
    # Never leave a fake's sleep behind, even when an assertion failed first;
    # but a dead fake's pid may belong to someone else by now.
    for pid in (tmp_path / "pids").read_text().split():
        command = subprocess.run(["ps", "-o", "command=", "-p", pid], capture_output=True, text=True).stdout
        if "sleep 300" in command or str(tmp_path) in command:
            os.kill(int(pid), signal.SIGKILL)


def _alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    # A killed child of init can linger as a zombie for a moment.
    status = subprocess.run(["ps", "-o", "stat=", "-p", str(pid)], capture_output=True, text=True).stdout
    return bool(status.strip()) and not status.strip().startswith("Z")


def _all_gone(pids, wait_s=3.0) -> bool:
    end = time.monotonic() + wait_s
    while time.monotonic() < end:
        if not any(_alive(p) for p in pids):
            return True
        time.sleep(0.1)
    return False


def test_a_healthy_install_runs_once_and_repairs_nothing(run):
    result = run("ok")
    assert result.returncode == 0, result.stdout + result.stderr
    assert result.calls == ["install webkit --with-deps"]
    assert "::warning::" not in result.stdout
    assert result.repairs == []


def test_a_hung_attempt_is_killed_whole_repaired_and_retried(run):
    result = run("hang", "ok")
    assert result.returncode == 0, result.stdout + result.stderr
    assert len(result.calls) == 2
    assert len(result.pids) == 3, "the fake records itself, its child and its grandchild"
    assert _all_gone(result.pids), "an abandoned attempt left processes behind, and with them apt's locks"
    assert re.search(r"::warning::attempt 1 of 3 .*after 1 s", result.stdout), result.stdout
    assert "dpkg --configure -a" in result.repairs, "an interrupted dpkg refuses every later install"


def test_a_failed_attempt_is_retried(run):
    result = run("fail", "ok")
    assert result.returncode == 0, result.stdout + result.stderr
    assert len(result.calls) == 2
    assert re.search(r"::warning::attempt 1 of 3 .*exit status 100", result.stdout), result.stdout


def test_an_install_that_never_succeeds_fails_the_step(run):
    result = run("fail")
    assert result.returncode != 0
    assert len(result.calls) == 3
    assert "::error::" in result.stdout


def test_an_install_that_always_hangs_fails_the_step(run):
    result = run("hang", attempts=2)
    assert result.returncode != 0
    assert len(result.calls) == 2
    assert _all_gone(result.pids)
    assert "::error::" in result.stdout


def test_a_retry_keeps_what_the_abandoned_attempt_downloaded(run):
    partial = run.apt_root / "var" / "cache" / "apt" / "archives" / "partial"
    partial.mkdir(parents=True)
    (partial / "fonts-noto_1.0_all.deb").write_bytes(b"half")
    done = partial.parent / "libwebkit_1.0_amd64.deb"
    done.write_bytes(b"whole")
    result = run("hang", "ok")
    assert result.returncode == 0, result.stdout + result.stderr
    assert (partial / "fonts-noto_1.0_all.deb").read_bytes() == b"half"
    assert done.read_bytes() == b"whole"


MIRRORS = (
    "http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\n"
    "https://archive.ubuntu.com/ubuntu/\tpriority:2\n"
    "https://security.ubuntu.com/ubuntu/\tpriority:3\n"
)


def test_each_retry_asks_the_other_mirror_first(run):
    result = run("hang", "hang", "ok", mirrors=MIRRORS)
    assert result.returncode == 0, result.stdout + result.stderr
    # Attempt 2 asked the second mirror first, attempt 3 the first one again.
    assert result.mirrors == MIRRORS
    assert "archive.ubuntu.com/ubuntu/ first" in result.stdout


def test_the_second_attempt_goes_to_the_second_mirror(run):
    result = run("fail", "ok", mirrors=MIRRORS)
    assert result.returncode == 0, result.stdout + result.stderr
    assert result.mirrors == (
        "http://azure.archive.ubuntu.com/ubuntu/\tpriority:2\n"
        "https://archive.ubuntu.com/ubuntu/\tpriority:1\n"
        "https://security.ubuntu.com/ubuntu/\tpriority:3\n"
    )


def test_a_runner_without_a_mirror_list_still_retries(run):
    result = run("fail", "ok")
    assert result.returncode == 0, result.stdout + result.stderr
    assert len(result.calls) == 2
