"""The browser lanes install Playwright's system packages under a deadline, and retry.

`playwright install --with-deps` downloads its .debs from the runner's Ubuntu
mirror, and now and then that mirror serves them at a crawl to one runner while
another runner gets them at full speed. Waiting it out could take the whole job
timeout; a fresh attempt on the other mirror does not.
"""

import contextlib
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
# Not deadlines but measured times. `dpkg --configure -a` has no deadline (a
# killed dpkg is what leaves the system broken); configuring the ~190 packages
# of a WebKit install took 16 s on a runner, so 60 s is generous.
REPAIR_S = 60
# An attempt is not abandoned while dpkg installs, so it can run past its
# deadline by that long: 15-20 s on runners, up to 45 s allowed for.
DPKG_OVERRUN_S = 45
# Playwright's browser download from its CDN, once apt is done: 3-10 s.
CDN_DOWNLOAD_MAX_S = 10
# Over twice the slowest normal install (70 s): room for a slow mirror's last
# try, which resumes what the earlier attempts downloaded.
LAST_ATTEMPT_AT_LEAST_S = 3 * 60
LOCKS = (
    "var/lib/dpkg/lock-frontend",
    "var/lib/dpkg/lock",
    "var/cache/apt/archives/lock",
    "var/lib/apt/lists/lock",
)
MIRRORS = (
    "http://azure.archive.ubuntu.com/ubuntu/\tpriority:1\n"
    "https://archive.ubuntu.com/ubuntu/\tpriority:2\n"
    "https://security.ubuntu.com/ubuntu/\tpriority:3\n"
)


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


def test_the_retries_leave_the_last_attempt_most_of_the_job():
    """Only the attempts before the last have a deadline; the last is bounded
    by the job's timeout alone, as the install was before the retries."""
    attempts = _default("APT_RETRY_ATTEMPTS")
    deadline = _default("APT_RETRY_DEADLINE")
    assert attempts == 3
    # Twice the slowest normal install (70 s), so a healthy mirror is never cut.
    assert deadline >= 2 * 70
    after_install = _default("APT_RETRY_AFTER_INSTALL")
    # The window after an install that ran past the deadline is for the CDN
    # download alone: a fraction of a deadline, yet a few times what it takes.
    assert 3 * CDN_DOWNLOAD_MAX_S <= after_install < deadline
    # The longest a non-final attempt runs, and its repair after.
    spent_on_retries = (attempts - 1) * (deadline + DPKG_OVERRUN_S + after_install + REPAIR_S)
    for lane in LANES:
        budget = _job(lane)["timeout-minutes"] * 60
        last = budget - REST_OF_JOB_S - spent_on_retries
        assert last >= LAST_ATTEMPT_AT_LEAST_S, f"{lane}: the last attempt keeps only {last} s of {budget} s"


def test_the_script_is_executable_and_lints_clean():
    assert SCRIPT.stat().st_mode & stat.S_IXUSR
    if shutil.which("shellcheck"):
        subprocess.run(["shellcheck", str(SCRIPT)], check=True)


# Attempt N runs the behaviour named on line N of $PLAN (last line repeats).
# Every process a behaviour starts records its pid, so a test can see it killed.
FAKE_INSTALLER = """#!/bin/sh
n=$(($(wc -l < "$CALLS") + 1))
echo "$*" >> "$CALLS"
what=$(sed -n "${n}p" "$PLAN")
[ -n "$what" ] || what=$(tail -n 1 "$PLAN")
echo $$ >> "$PIDS"
case "$what" in
  ok) exit 0 ;;
  fail) exit 100 ;;
  slow) sleep 3; exit 0 ;;
  hang)
    # a child and a grandchild, as playwright -> sudo -> apt-get
    sh -c 'sleep 300 & echo $! >> "$PIDS"; echo $$ >> "$PIDS"; wait' &
    wait
    ;;
  spawn)
    # keeps forking, so some children appear after any one look at the tree
    while :; do sleep 300 & echo $! >> "$PIDS"; sleep 0.01; done
    ;;
  # exec: once apt is done the deadline applies again, so no step of the
  # fake's own may follow it
  unpack)
    exec "$NAMED/dpkg" -c 'sleep 4; :'
    ;;
  install)
    # apt-get runs dpkg more than once, and between the runs runs none; the
    # gap outlasts the fresh deadline a finished install would get
    exec "$NAMED/apt-get" -c '"$NAMED/dpkg" -c "sleep 4; :"; sleep 5; "$NAMED/dpkg" -c "sleep 0.5; :"; echo installed >> "$UNPACKED"'
    ;;
  install-then-download)
    # playwright downloads its browser once apt is done
    "$NAMED/apt-get" -c '"$NAMED/dpkg" -c "sleep 4; :"; :'
    sleep 3
    echo downloaded >> "$UNPACKED"
    exit 0
    ;;
  crawl)
    # apt-get downloading at a crawl: no dpkg yet
    "$NAMED/apt-get" -c 'echo $$ >> "$PIDS"; sleep 300 & echo $! >> "$PIDS"; wait'
    ;;
  dpkg-hang)
    "$NAMED/dpkg" -c 'sleep 300 & echo $! >> "$PIDS"; wait'
    ;;
  unpack-then-hang)
    "$NAMED/dpkg" -c 'sleep 4; :'
    echo unpacked >> "$UNPACKED"
    sleep 300 &
    echo $! >> "$PIDS"
    wait
    ;;
esac
"""

# The real ps, except:
# - while dpkg is in its output and $PS_UNREADABLE counts down, every name
#   comes out as macOS's ps prints one it could not read;
# - while $PS_BRIEF_DPKG counts down, a dpkg (under a pid no system hands
#   out) shows up in the attempt's tree, as apt-get's moment of querying dpkg
#   before it downloads would on one look. Under the attempt's first process,
#   not apt-get, whose own name ps may not read on that look.
FAKE_PS = """#!/bin/sh
out=$("$REAL_PS" "$@")
left=$(cat "$PS_UNREADABLE" 2>/dev/null || echo 0)
brief=$(cat "$PS_BRIEF_DPKG" 2>/dev/null || echo 0)
if [ "$left" -gt 0 ] && printf '%s\\n' "$out" | grep -Eq '(^|[ /])dpkg$'; then
  echo $((left - 1)) > "$PS_UNREADABLE"
  printf '%s\\n' "$out" | awk '{ $NF = "(bash)"; print }'
elif [ "$brief" -gt 0 ]; then
  echo $((brief - 1)) > "$PS_BRIEF_DPKG"
  printf '%s\\n' "$out"
  echo "9999999 $(head -n 1 "$PIDS") S dpkg"
else
  printf '%s\\n' "$out"
fi
"""
FAKE_SUDO = '#!/bin/sh\necho "$*" >> "$SUDO_LOG"\nexec "$@"\n'
FAKE_DPKG = '#!/bin/sh\necho "dpkg $* frontend=${DEBIAN_FRONTEND:-}" >> "$REPAIRS"\n'
# Reports one lock ($HELD_LOCK) as held by pid 4242; the others are free.
FAKE_FUSER = """#!/bin/sh
case " $* " in
  *" -k "*) exit 0 ;;
esac
for f in "$@"; do
  if [ "$f" = "${HELD_LOCK:-}" ]; then echo " 4242"; exit 0; fi
done
exit 1
"""


def _write_exe(path: Path, body: str) -> Path:
    path.write_text(body)
    path.chmod(0o755)
    return path


def _live(pids) -> set[int]:
    """The pids among `pids` still running; a zombie holds nothing."""
    table = subprocess.run(["ps", "-A", "-o", "pid=", "-o", "stat="], capture_output=True, text=True).stdout
    rows = (line.split()[:2] for line in table.splitlines())
    return {int(pid) for pid, state in rows if not state.startswith("Z")} & set(pids)


def _all_gone(pids, wait_s=3.0) -> bool:
    end = time.monotonic() + wait_s
    while _live(pids):
        if time.monotonic() > end:
            return False
        time.sleep(0.1)
    return True


@pytest.fixture
def run(tmp_path):
    fakebin = tmp_path / "bin"
    fakebin.mkdir()
    _write_exe(fakebin / "sudo", FAKE_SUDO)
    _write_exe(fakebin / "dpkg", FAKE_DPKG)
    _write_exe(fakebin / "fuser", FAKE_FUSER)
    _write_exe(fakebin / "ps", FAKE_PS)
    real_ps = shutil.which("ps")
    # The script tells dpkg and apt-get by their process names: these are bash
    # under those names. A symlink names the process on Linux and macOS alike,
    # where a script is named after its interpreter on macOS and a symlink to a
    # multi-call coreutils runs whatever tool it is named after.
    named = tmp_path / "named"
    named.mkdir()
    for name in ("dpkg", "apt-get"):
        (named / name).symlink_to(shutil.which("bash"))
    installer = _write_exe(tmp_path / "installer", FAKE_INSTALLER)
    apt_root = tmp_path / "root"
    (apt_root / "etc" / "apt").mkdir(parents=True)
    for name in ("calls", "unpacked", "pids", "repairs", "sudo.log"):
        (tmp_path / name).write_text("")
    groups = []

    def go(
        *plan,
        attempts=None,
        mirrors=None,
        locks=False,
        held_lock=None,
        deadline=None,
        after_install="1",
        unreadable_looks=0,
        brief_dpkg_looks=0,
    ):
        if deadline is None:
            deadline = 30 if set(plan) <= {"ok", "fail"} else 1
        (tmp_path / "plan").write_text("\n".join(plan) + "\n")
        (tmp_path / "unreadable").write_text(f"{unreadable_looks}\n")
        (tmp_path / "brief-dpkg").write_text(f"{brief_dpkg_looks}\n")
        if mirrors is not None:
            (apt_root / "etc" / "apt" / "apt-mirrors.txt").write_text(mirrors)
        if locks:
            for lock in LOCKS:
                (apt_root / lock).parent.mkdir(parents=True, exist_ok=True)
                (apt_root / lock).write_text("")
        env = {
            **os.environ,
            "PATH": f"{fakebin}{os.pathsep}{os.environ['PATH']}",
            "CALLS": str(tmp_path / "calls"),
            "UNPACKED": str(tmp_path / "unpacked"),
            "PIDS": str(tmp_path / "pids"),
            "PLAN": str(tmp_path / "plan"),
            "REPAIRS": str(tmp_path / "repairs"),
            "SUDO_LOG": str(tmp_path / "sudo.log"),
            "NAMED": str(named),
            "HELD_LOCK": str(apt_root / held_lock) if held_lock else "",
            "APT_ROOT": str(apt_root),
            "REAL_PS": real_ps,
            "PS_UNREADABLE": str(tmp_path / "unreadable"),
            "PS_BRIEF_DPKG": str(tmp_path / "brief-dpkg"),
            "APT_RETRY_DEADLINE": str(deadline),
            "APT_RETRY_AFTER_INSTALL": after_install,
        }
        if attempts is not None:
            env["APT_RETRY_ATTEMPTS"] = attempts
        # Files, not pipes, and a session of its own: a process the script
        # failed to kill would hold a pipe open and hang the test, not fail it.
        out, err = tmp_path / "stdout", tmp_path / "stderr"
        with out.open("w") as stdout, err.open("w") as stderr:
            proc = subprocess.Popen(
                ["bash", str(SCRIPT), str(installer), "install", "webkit", "--with-deps"],
                env=env,
                stdout=stdout,
                stderr=stderr,
                start_new_session=True,
            )
            groups.append(proc.pid)
            try:
                proc.wait(timeout=30)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
                pytest.fail(f"the script did not finish:\n{out.read_text()}{err.read_text()}")
        proc.out, proc.err = out.read_text(), err.read_text()
        proc.calls = (tmp_path / "calls").read_text().splitlines()
        proc.unpacked = (tmp_path / "unpacked").read_text().splitlines()
        proc.repairs = (tmp_path / "repairs").read_text().splitlines()
        proc.sudo = (tmp_path / "sudo.log").read_text().splitlines()
        proc.pids = [int(p) for p in (tmp_path / "pids").read_text().split()]
        proc.mirrors = (apt_root / "etc" / "apt" / "apt-mirrors.txt").read_text() if mirrors is not None else None
        return proc

    go.apt_root = apt_root
    yield go
    # A killed tree's strays keep the script's process group, whoever adopted them.
    for group in groups:
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(group, signal.SIGKILL)


def test_a_healthy_install_runs_once_and_repairs_nothing(run):
    result = run("ok")
    assert result.returncode == 0, result.out + result.err
    assert result.calls == ["install webkit --with-deps"]
    assert "::warning::" not in result.out
    assert result.repairs == []


def test_a_hung_attempt_is_killed_whole_and_retried(run):
    result = run("hang", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
    assert len(result.pids) == 4, "the hung fake, its child and grandchild, then the second attempt"
    assert _all_gone(result.pids), "an abandoned attempt left processes behind, and with them apt's locks"
    assert re.search(r"::warning::attempt 1 of 3 .*after \d+ s", result.out), result.out
    # The shell's own job report would say "Killed" without saying why.
    assert "Killed" not in result.err


def test_the_repair_runs_dpkg_as_root_and_never_asks_a_question(run):
    result = run("fail", "ok")
    assert result.returncode == 0, result.out + result.err
    assert "env DEBIAN_FRONTEND=noninteractive dpkg --configure -a" in result.sudo
    assert result.repairs == ["dpkg --configure -a frontend=noninteractive"]


def test_children_forked_while_the_tree_is_being_killed_die_with_it(run):
    result = run("spawn", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.pids) > 3
    assert _all_gone(result.pids), f"{len(_live(result.pids))} children forked late outlived the kill"


def test_a_lock_still_held_after_the_kill_is_taken_from_its_holder(run):
    held = "var/lib/apt/lists/lock"
    result = run("fail", "ok", locks=True, held_lock=held)
    assert result.returncode == 0, result.out + result.err
    killed = [line for line in result.sudo if line.startswith("fuser -k")]
    assert killed == [f"fuser -k -KILL {run.apt_root / held}"]
    assert f"::warning::{run.apt_root / held} is still held" in result.out


def test_free_locks_are_left_alone(run):
    result = run("fail", "ok", locks=True)
    assert result.returncode == 0, result.out + result.err
    asked = [line for line in result.sudo if line.startswith("fuser ")]
    assert asked == [f"fuser {run.apt_root / lock}" for lock in LOCKS]
    for lock in LOCKS:
        assert (run.apt_root / lock).exists(), "a lock file is apt's, not the script's, to remove"


def test_an_attempt_is_not_abandoned_while_dpkg_unpacks(run):
    """By the time dpkg runs the downloads are done, and a dpkg killed
    mid-unpack is the worst state to leave the system in."""
    result = run("unpack", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 1, result.out
    assert "::warning::" not in result.out
    assert "dpkg is running" in result.out


def test_an_attempt_is_not_abandoned_between_two_dpkg_runs_of_one_install(run):
    result = run("install", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 1, result.out
    assert result.unpacked == ["installed"]


def test_a_look_on_which_ps_cannot_read_the_names_decides_nothing(run):
    """macOS's ps now and then prints a process it could not read as its
    executable's name in parentheses; that is not a look without dpkg."""
    result = run("unpack", "ok", unreadable_looks=2)
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 1, result.out
    assert "::warning::" not in result.out


def test_names_ps_can_never_read_do_not_hold_an_attempt_forever(run):
    result = run("dpkg-hang", "ok", unreadable_looks=1000)
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
    assert _all_gone(result.pids)


def test_what_follows_the_install_gets_a_window_of_its_own(run):
    """Playwright downloads its browser from its own CDN once apt is done; an
    install that ran past the deadline must not cost that download its time."""
    result = run("install-then-download", "ok", deadline=1, after_install="6")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 1, result.out
    assert result.unpacked == ["downloaded"]
    assert "::warning::" not in result.out


def test_apt_get_crawling_through_its_downloads_is_abandoned(run):
    result = run("crawl", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
    assert len(result.pids) == 4, "the fake, apt-get, its download, then the second attempt"
    assert _all_gone(result.pids)
    assert re.search(r"::warning::attempt 1 of 3 .*after \d+ s", result.out), result.out


def test_apt_get_querying_dpkg_for_a_moment_is_not_an_install(run):
    """apt-get runs dpkg for a moment before it downloads: dpkg on one look
    must not let a crawling attempt wait as if it were installing."""
    result = run("crawl", "ok", brief_dpkg_looks=1)
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
    assert _all_gone(result.pids)
    assert "dpkg is running" not in result.out


def test_the_deadline_applies_again_once_dpkg_is_done(run):
    result = run("unpack-then-hang", "ok")
    assert result.returncode == 0, result.out + result.err
    assert result.unpacked == ["unpacked"], "dpkg was killed before it finished"
    assert len(result.calls) == 2
    assert _all_gone(result.pids)
    # What the attempt took, not what its deadline was: dpkg alone ran 4 s.
    took = re.search(r"::warning::attempt 1 of 3 abandoned: still running after (\d+) s", result.out)
    assert took and int(took.group(1)) >= 4, result.out


def test_the_last_attempt_has_no_deadline_of_its_own(run):
    """A crawling mirror used to finish inside the job's timeout; the last
    attempt must not turn that into a failure."""
    result = run("fail", "slow", attempts="2")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
    assert "::error::" not in result.out


def test_a_failed_attempt_is_retried(run):
    result = run("fail", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
    assert re.search(r"::warning::attempt 1 of 3 .*exit status 100", result.out), result.out


def test_an_install_that_never_succeeds_fails_the_step(run):
    result = run("fail")
    assert result.returncode != 0
    assert len(result.calls) == 3
    assert "::error::" in result.out


@pytest.mark.parametrize("deadline", ["0", "-1", "x"])
def test_a_bad_deadline_is_an_error(run, deadline):
    result = run("ok", deadline=deadline)
    assert result.returncode != 0
    assert result.calls == []
    assert "::error::" in result.out


@pytest.mark.parametrize("after_install", ["0", "-1", "x"])
def test_a_bad_window_after_the_install_is_an_error(run, after_install):
    result = run("ok", after_install=after_install)
    assert result.returncode != 0
    assert result.calls == []
    assert "::error::" in result.out


@pytest.mark.parametrize("attempts", ["0", "-1", "x"])
def test_a_bad_attempt_count_is_an_error(run, attempts):
    result = run("ok", attempts=attempts)
    assert result.returncode != 0
    assert result.calls == []
    assert "::error::" in result.out


def test_a_retry_keeps_what_the_abandoned_attempt_downloaded(run):
    partial = run.apt_root / "var" / "cache" / "apt" / "archives" / "partial"
    partial.mkdir(parents=True)
    (partial / "fonts-noto_1.0_all.deb").write_bytes(b"half")
    done = partial.parent / "libwebkit_1.0_amd64.deb"
    done.write_bytes(b"whole")
    result = run("fail", "ok")
    assert result.returncode == 0, result.out + result.err
    assert (partial / "fonts-noto_1.0_all.deb").read_bytes() == b"half"
    assert done.read_bytes() == b"whole"


def test_each_retry_asks_the_other_mirror_first(run):
    result = run("fail", "fail", "ok", mirrors=MIRRORS)
    assert result.returncode == 0, result.out + result.err
    # Attempt 2 asked the second mirror first, attempt 3 the first one again.
    assert result.mirrors == MIRRORS
    assert "archive.ubuntu.com/ubuntu/ first" in result.out


def test_the_second_attempt_goes_to_the_second_mirror(run):
    result = run("fail", "ok", mirrors=MIRRORS)
    assert result.returncode == 0, result.out + result.err
    assert result.mirrors == (
        "http://azure.archive.ubuntu.com/ubuntu/\tpriority:2\n"
        "https://archive.ubuntu.com/ubuntu/\tpriority:1\n"
        "https://security.ubuntu.com/ubuntu/\tpriority:3\n"
    )


def test_a_runner_without_a_mirror_list_still_retries(run):
    result = run("fail", "ok")
    assert result.returncode == 0, result.out + result.err
    assert len(result.calls) == 2
