"""No workflow splices a value into the source of an inline Python program.

`python -c "...$VAR..."` makes the value part of the program: a value holding
a quote runs as code, in a job that may hold secrets. Values reach the program
through the environment (`os.environ`) or argv (`sys.argv`) instead. In a
single-quoted program the shell expands nothing, but Actions still splices
`${{ }}` into it, so that is refused in either quoting.
"""

import json
import os
import re
import subprocess
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = sorted((ROOT / ".github" / "workflows").glob("*.yml"))

DOUBLE = re.compile(r'python3?\s+-c\s+"((?:[^"\\]|\\.)*)"', re.S)
SINGLE = re.compile(r"python3?\s+-c\s+'([^']*)'", re.S)


def _run_scripts():
    for wf in WORKFLOWS:
        data = yaml.safe_load(wf.read_text(encoding="utf-8"))
        for job_id, job in (data.get("jobs") or {}).items():
            for step in job.get("steps") or []:
                if "run" in step:
                    yield f"{wf.name}:{job_id}:{step.get('name') or step.get('id') or '?'}", step["run"]


def _splices(script: str) -> list[str]:
    found = [p for p in DOUBLE.findall(script) if "$" in p]
    found += [p for p in SINGLE.findall(script) if "${{" in p]
    return found


def test_no_inline_python_program_takes_a_spliced_value() -> None:
    offenders = [f"{where}: {prog.strip()[:80]!r}" for where, script in _run_scripts() for prog in _splices(script)]
    assert offenders == [], "pass values via env or argv:\n" + "\n".join(offenders)


def test_the_guard_sees_a_splice_in_either_quoting() -> None:
    assert _splices("python3 -c \"\nx = '$GTAG'\n\"")
    assert _splices("python -c 'print(\"${{ inputs.x }}\")'")
    assert not _splices("python -c 'import os; print(os.environ[\"X\"])'")
    assert not _splices('python3 -c "import sys; print(sys.argv[1])" "$X"')


def _step(workflow: str, name: str) -> dict:
    data = yaml.safe_load((ROOT / ".github" / "workflows" / workflow).read_text(encoding="utf-8"))
    for job in data["jobs"].values():
        for step in job.get("steps") or []:
            if step.get("name") == name:
                return step
    raise AssertionError(f"no step {name!r} in {workflow}")


def test_a_release_tag_holding_a_quote_is_recorded_not_run(tmp_path: Path) -> None:
    step = _step("subtitle-pipeline.yml", "Record glossary version")
    (tmp_path / "talks" / "T").mkdir(parents=True)
    pwned = tmp_path / "pwned"
    tag = f"v1'+__import__('os').system('touch {pwned}')+'"
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    (bin_dir / "tag.txt").write_text(tag)
    (bin_dir / "gh").write_text(f'#!/bin/bash\ncat "{bin_dir}/tag.txt"\n')
    (bin_dir / "gh").chmod(0o755)

    env = dict(os.environ)
    for k, v in (step.get("env") or {}).items():
        env[k] = str(v).replace("${{ matrix.talk_id }}", "T")
    env["PATH"] = f"{bin_dir}:{os.environ['PATH']}"
    script = step["run"].replace("${{ matrix.talk_id }}", "T")
    subprocess.run(["bash", "-e", "-c", script], cwd=tmp_path, env=env, check=False, capture_output=True)

    assert not pwned.exists(), "the tag ran as code"
    data = json.loads((tmp_path / "talks" / "T" / "glossary.json").read_text())
    assert data["translated_with"] == tag
    assert data["reviewed_with"] == tag
