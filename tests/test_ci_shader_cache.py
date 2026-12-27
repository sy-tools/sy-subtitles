"""The WebKit lanes start with the shaders an earlier run compiled.

WebKit on Linux draws through Mesa's software GL, and Mesa compiles a shader
the first time a machine needs it. On a CI runner that takes seconds, and the
page gets no animation frame until it is done: the preview's overlay stays
blank, and a page that has just added a layer of its own (the confirm dialog)
answers nothing. A fresh runner has compiled no shader, so in every run the
first test to draw something new waited for the compiler out of its own
deadline — whichever test the shards happened to put first.

Mesa keeps what it compiled in ~/.cache/mesa_shader_cache. ci.yml hands that
directory from one run to the next.
"""

from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "ci.yml"
SHADERS = "~/.cache/mesa_shader_cache"
LANES = ("test-e2e", "test-e2e-mobile")


def _job(name):
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))["jobs"][name]


def _step(job, action):
    found = [step for step in job["steps"] if str(step.get("uses", "")).startswith(f"actions/cache/{action}@")]
    assert len(found) == 1, f"expected one actions/cache/{action} step, found {len(found)}"
    return found[0]


def _index(job, step):
    return job["steps"].index(step)


def _pytest_index(job):
    return next(n for n, step in enumerate(job["steps"]) if step.get("run", "").startswith("pytest"))


def _webkit_rows(job):
    return [row for row in job["strategy"]["matrix"]["include"] if row["browser"] == "webkit"]


def test_a_webkit_lane_restores_the_shaders_before_its_tests_and_keeps_them_after():
    for lane in LANES:
        job = _job(lane)
        restore, save = _step(job, "restore"), _step(job, "save")
        assert restore["with"]["path"] == SHADERS and save["with"]["path"] == SHADERS
        assert _index(job, restore) < _pytest_index(job) < _index(job, save), lane


def test_only_webkit_draws_through_mesa():
    """Chromium and Firefox rasterize in their own code and write no such cache:
    a step for them would save an empty directory, or fail on a missing one."""
    for lane in LANES:
        job = _job(lane)
        assert "matrix.browser == 'webkit'" in _step(job, "restore")["if"], lane
        # No key means the restore was skipped, so there is nothing to keep either.
        assert "steps.mesa.outputs.cache-primary-key" in _step(job, "save")["if"], lane


def test_a_failed_run_keeps_its_shaders_too():
    """The run that needs the cache most is the one that just failed without
    it: what it compiled is as good as a passed run's, and skipping the save
    would leave the next run as cold."""
    for lane in LANES:
        save = _step(_job(lane), "save")
        assert "always()" in save["if"], lane
        assert save["with"]["key"] == "${{ steps.mesa.outputs.cache-primary-key }}"
        assert "cache-hit != 'true'" in save["if"], "a cache restored whole is already saved under that key"


def test_the_key_names_the_machine_the_shaders_were_compiled_for():
    """Mesa compiles to the runner's own CPU and checks its own version: a
    cache from another model or another Mesa is read and thrown away."""
    for lane in LANES:
        job = _job(lane)
        key = _step(job, "restore")["with"]["key"]
        assert "${{ steps.mesa-key.outputs.cpu }}" in key and "${{ steps.mesa-key.outputs.mesa }}" in key, lane
        parts = next(step for step in job["steps"] if step.get("id") == "mesa-key")
        assert "/proc/cpuinfo" in parts["run"] and "dpkg-query" in parts["run"]
        assert _index(job, parts) > next(
            n for n, step in enumerate(job["steps"]) if "playwright install" in step.get("run", "")
        ), "playwright install --with-deps is what puts this runner's Mesa in place"


def test_each_webkit_job_keeps_a_cache_of_its_own():
    """Shards draw different pages, so they compile different shaders, and the
    job that saves first would otherwise decide what every other job gets."""
    for lane in LANES:
        job = _job(lane)
        key = _step(job, "restore")["with"]["key"]
        rows = _webkit_rows(job)
        apart = {name for name in rows[0] if len({str(row[name]) for row in rows}) > 1} or {"profile"}
        for name in apart:
            assert f"${{{{ matrix.{name} }}}}" in key, f"{lane}: the key does not tell its jobs apart by {name}"


def test_a_new_week_starts_from_last_weeks_shaders():
    """The key turns over weekly so that shaders compiled since get saved; the
    first run of a week must not be a cold one for that."""
    for lane in LANES:
        with_ = _step(_job(lane), "restore")["with"]
        assert with_["key"].endswith("-${{ steps.venv-key.outputs.week }}"), lane
        assert with_["restore-keys"].strip() == with_["key"].removesuffix("${{ steps.venv-key.outputs.week }}"), lane
