"""Every talk on this tree has been through new-talk.yml's setup.

The SPA turns auto-merge on as it opens an add-talk PR, and its first commit is
the raw meta.yaml: marked `new_talk_setup: pending`, with the transcript still
inlined as base64. This lane goes red on that commit, so the PR's `gate` is red
and auto-merge waits for the commit the setup job pushes. Without it the gate
could go green on the raw commit first and merge a talk nobody set up — on one
measured PR that window was 5m26s.

The same red holds a talk new-talk.yml refused (a second talk for one
amruta.org page): its setup never runs, so it never merges.
"""

from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]

# What only an unprocessed add-talk meta.yaml carries; the setup job drops both.
UNPROCESSED_KEYS = ("new_talk_setup", "transcript_en_base64")


def unprocessed(talks_root: Path) -> list[str]:
    found = []
    for meta in sorted(talks_root.glob("*/meta.yaml")):
        data = yaml.safe_load(meta.read_text(encoding="utf-8")) or {}
        found += [f"{meta.parent.name}: {key}" for key in UNPROCESSED_KEYS if key in data]
    return found


def test_every_talk_is_set_up():
    assert unprocessed(REPO_ROOT / "talks") == [], (
        "new-talk.yml has not set these talks up yet; the PR merges once it has"
    )


@pytest.mark.parametrize("key", UNPROCESSED_KEYS)
def test_a_raw_add_talk_meta_is_caught(tmp_path, key):
    meta = tmp_path / "2001-01-01_x" / "meta.yaml"
    meta.parent.mkdir()
    meta.write_text(yaml.safe_dump({"title": "T", key: "pending"}), encoding="utf-8")
    assert unprocessed(tmp_path) == [f"2001-01-01_x: {key}"]
