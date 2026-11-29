"""A whisper run called for one talk commits only that talk's whisper.json.

Inside a caller's matrix every leg shares the caller's run, so the commit job
downloads the artifacts of every talk in it. Placing them all made each bot PR
carry its neighbours' files as well.
"""

import os
import re
import subprocess
from pathlib import Path

import yaml

REPO = Path(__file__).resolve().parents[1]
STEP = "Place artifacts into talk directories"


def _place_script() -> str:
    wf = yaml.safe_load((REPO / ".github" / "workflows" / "whisper.yml").read_text(encoding="utf-8"))
    step = next(s for s in wf["jobs"]["commit"]["steps"] if s.get("name") == STEP)
    return step["run"], step.get("env", {})


def _artifact(root: Path, talk: str, slug: str) -> None:
    d = root / "whisper-downloads" / f"whisper__{talk}__{slug}"
    d.mkdir(parents=True)
    (d / "whisper.json").write_text('{"segments": []}', encoding="utf-8")


def _run(root: Path, talk_input: str) -> subprocess.CompletedProcess:
    script, env_block = _place_script()
    assert "TALK_ID_INPUT" in env_block, "the step must receive the talk it was called for"
    assert re.search(r"inputs\.talk_id", str(env_block["TALK_ID_INPUT"]))
    env = {**os.environ, "TALK_ID_INPUT": talk_input, "GH_TOKEN": "unused"}
    return subprocess.run(["bash", "-c", script], cwd=root, env=env, capture_output=True, text=True)


def _placed(root: Path) -> list[str]:
    return (
        sorted(str(p.relative_to(root)) for p in (root / "talks").rglob("whisper.json"))
        if (root / "talks").exists()
        else []
    )


def test_a_run_for_one_talk_places_only_that_talks_files(tmp_path):
    _artifact(tmp_path, "2000-01-01_Own-Talk", "Video-A")
    _artifact(tmp_path, "2000-01-01_Own-Talk", "Video-B")
    _artifact(tmp_path, "2000-02-02_Other-Talk", "Video-C")

    proc = _run(tmp_path, "2000-01-01_Own-Talk")

    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert _placed(tmp_path) == [
        "talks/2000-01-01_Own-Talk/Video-A/source/whisper.json",
        "talks/2000-01-01_Own-Talk/Video-B/source/whisper.json",
    ]


def test_a_talk_whose_id_prefixes_another_does_not_take_its_files(tmp_path):
    _artifact(tmp_path, "2000-01-01_Talk", "Video-A")
    _artifact(tmp_path, "2000-01-01_Talk-Part-2", "Video-B")

    proc = _run(tmp_path, "2000-01-01_Talk")

    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert _placed(tmp_path) == ["talks/2000-01-01_Talk/Video-A/source/whisper.json"]


def test_a_dispatch_for_every_talk_places_them_all(tmp_path):
    _artifact(tmp_path, "2000-01-01_Own-Talk", "Video-A")
    _artifact(tmp_path, "2000-02-02_Other-Talk", "Video-C")

    proc = _run(tmp_path, "")

    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert _placed(tmp_path) == [
        "talks/2000-01-01_Own-Talk/Video-A/source/whisper.json",
        "talks/2000-02-02_Other-Talk/Video-C/source/whisper.json",
    ]
