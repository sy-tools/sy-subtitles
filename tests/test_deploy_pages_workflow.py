from pathlib import Path

import yaml

WF = Path(__file__).resolve().parents[1] / ".github" / "workflows" / "deploy-pages.yml"
PUBLISH = "actions/deploy-pages@"
UPLOAD = "actions/upload-pages-artifact@"


def _steps():
    return yaml.safe_load(WF.read_text(encoding="utf-8"))["jobs"]["deploy"]["steps"]


def _publishes():
    return [s for s in _steps() if s.get("uses", "").startswith(PUBLISH)]


def test_the_site_is_uploaded_once_before_any_publish():
    steps = _steps()
    uploads = [i for i, s in enumerate(steps) if s.get("uses", "").startswith(UPLOAD)]
    publishes = [i for i, s in enumerate(steps) if s.get("uses", "").startswith(PUBLISH)]
    assert len(uploads) == 1, f"a second upload makes every publish fail on 'Multiple artifacts': {uploads}"
    assert uploads[0] < publishes[0]


def test_a_failed_publish_is_tried_again_with_the_same_action():
    publishes = _publishes()
    assert len(publishes) >= 2, "a publish that cannot see the artifact yet is not tried again"
    assert len({s["uses"] for s in publishes}) == 1, f"the attempts run different actions: {publishes}"


def test_every_attempt_but_the_last_lets_the_job_go_on():
    *early, last = _publishes()
    assert all(s.get("continue-on-error") is True for s in early), early
    assert not last.get("continue-on-error"), "a publish that never succeeds must still fail the job"


def test_a_retry_runs_only_when_every_attempt_before_it_failed():
    publishes = _publishes()
    for n, attempt in enumerate(publishes[1:], start=1):
        condition = attempt.get("if", "")
        for earlier in publishes[:n]:
            assert f"steps.{earlier['id']}.outcome == 'failure'" in condition, (attempt, earlier)


def test_each_retry_waits_for_the_artifact_to_be_listed_first():
    steps = _steps()
    for attempt in _publishes()[1:]:
        before = steps[steps.index(attempt) - 1]
        assert "sleep" in before.get("run", ""), f"no wait before {attempt['id']}: {before}"
        assert before.get("if") == attempt.get("if"), f"the wait and its retry run on different conditions: {before}"


def test_the_environment_links_the_page_of_whichever_attempt_published():
    url = yaml.safe_load(WF.read_text(encoding="utf-8"))["jobs"]["deploy"]["environment"]["url"]
    for attempt in _publishes():
        assert f"steps.{attempt['id']}.outputs.page_url" in url, url


def test_what_the_tools_write_into_the_site_is_uploaded_with_it():
    workflow = yaml.safe_load(WF.read_text(encoding="utf-8"))
    steps = _steps()
    upload = next(i for i, s in enumerate(steps) if s.get("uses", "").startswith(UPLOAD))
    before = "\n".join(s.get("run", "") for s in steps[:upload])
    # YAML reads the key `on` as true.
    paths = workflow[True]["push"]["paths"]
    for tool in ("share_pages", "visitor_list"):
        assert f"python -m tools.{tool} " in before, f"{tool} is not run before the upload"
        assert f"tools/{tool}.py" in paths, f"a change of {tool} starts no deploy"
    assert "tools/talk_list.js" in paths, "what visitor_list runs under node"
