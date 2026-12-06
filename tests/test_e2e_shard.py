"""A lane's tests are dealt across its CI shards in turn, not by a hash.

pytest-shard put each test in the shard its id hashed to. Over 1550 browser
tests that came out as 363 to 424 tests a shard, and in Firefox as 821 s to
1205 s of test time: the pull request waits for the longest shard, a quarter
above the mean. Tests collected side by side live in one class and cost about
the same, so dealing them out in turn gives every shard an equal count and
nearly equal time, with no record of durations to keep.
"""

import subprocess
import sys
from pathlib import Path

import pytest

from tests.conftest import shard_of

ROOT = Path(__file__).parent.parent
ITEMS = [f"t{n}" for n in range(1550)]


@pytest.mark.parametrize("count", [1, 2, 3, 4, 5, 6])
def test_every_test_runs_in_exactly_one_shard(count):
    dealt = [shard_of(ITEMS, f"{index}/{count}") for index in range(count)]
    assert sorted(item for shard in dealt for item in shard) == sorted(ITEMS)


@pytest.mark.parametrize("count", [2, 3, 4, 5, 6])
def test_the_shards_are_the_same_size(count):
    sizes = [len(shard_of(ITEMS, f"{index}/{count}")) for index in range(count)]
    assert max(sizes) - min(sizes) <= 1


def test_neighbours_go_to_different_shards():
    """What balances the time: a class's tests cost alike, and they are spread."""
    assert shard_of(["a1", "a2", "a3", "a4", "b1", "b2", "b3", "b4"], "1/4") == ["a2", "b2"]


@pytest.mark.parametrize("value", ["4/4", "5/4", "-1/4", "1", "1/0", "a/b", "1/2/3", ""])
def test_a_shard_that_does_not_exist_is_refused(value):
    """A typo must not pass as a shard that happens to run nothing."""
    with pytest.raises(pytest.UsageError):
        shard_of(ITEMS, value)


def _collected(*args):
    out = subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q", "-p", "no:cacheprovider", *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    return [line for line in out.splitlines() if "::" in line]


@pytest.mark.integration
def test_the_shards_of_a_marked_lane_are_dealt_from_the_tests_the_marker_keeps():
    """The marker selects first: dealing the whole collection and then
    selecting would leave the shards of a lane as uneven as its files lie."""
    files = [f"tests/test_{name}.py" for name in ("e2e_deadline", "spa_theme_tokens", "e2e_caret", "e2e_offline")]
    whole = _collected(*files, "-m", "e2e")
    assert len(whole) >= 6 and len(whole) < len(_collected(*files)), "these files no longer mix both kinds of test"
    shards = [_collected(*files, "-m", "e2e", f"--shard={index}/2") for index in range(2)]
    assert shards == [whole[0::2], whole[1::2]]


@pytest.mark.integration
def test_a_shard_that_does_not_exist_ends_the_run_as_a_usage_error():
    """Under xdist too, where the workers collect: refused later, it surfaced
    there as an internal error about workers disagreeing."""
    run = subprocess.run(
        [
            sys.executable,
            "-m",
            "pytest",
            "tests/test_e2e_deadline.py",
            "-n",
            "2",
            "--shard=2/2",
            "-p",
            "no:cacheprovider",
        ],
        cwd=ROOT,
        capture_output=True,
        text=True,
    )
    assert run.returncode == pytest.ExitCode.USAGE_ERROR, run.stdout + run.stderr
    assert "the shards of 2 are 0..1" in run.stderr
