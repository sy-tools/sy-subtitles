"""Guard: a route handler must not answer from a response it fetched.

``route.fulfill(response=route.fetch(...))`` answers in two steps, and between
them the fetched body lives in the browser context's own request store.
``context.close()`` empties that store first and closes the context after, so
a request still in flight when a test ends — a service worker precaching, a
font the page asked for late — fails: its fulfill with "Fetch response has
been disposed", or its fetch with "Request context disposed".

Playwright keeps a route handler's error for the next call on the connection,
and the browser is one per xdist worker for the whole run. The error is
therefore raised in whichever test that worker runs next — a different test
each time, none of them the one that caused it.

A handler answers in one step from what the test itself holds: a body, or a
file (``route.fulfill(path=...)``).

Runs under the normal ``python -m pytest tests/`` step in ci.yml.
"""

from __future__ import annotations

import ast
from pathlib import Path

TESTS = Path(__file__).parent


def _lines_answering_from_a_fetch(source: str) -> list[int]:
    lines = []
    for node in ast.walk(ast.parse(source)):
        if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)):
            continue
        # A bare name is a handler's route, whatever it is called there; a fetch
        # on a request context (`page.request.fetch(...)`) answers no route.
        fetches = node.func.attr == "fetch" and isinstance(node.func.value, ast.Name)
        from_response = node.func.attr == "fulfill" and any(k.arg == "response" for k in node.keywords)
        if fetches or from_response:
            lines.append(node.lineno)
    return sorted(set(lines))


def test_the_detector_knows_a_fetched_answer() -> None:
    assert _lines_answering_from_a_fetch("lambda route: route.fulfill(response=route.fetch(url=u))") == [1]
    assert _lines_answering_from_a_fetch("def h(r):\n    got = r.fetch()\n    r.fulfill(body=got.body())") == [2]
    assert _lines_answering_from_a_fetch("def h(r):\n    r.fulfill(response=kept)") == [2]
    assert _lines_answering_from_a_fetch("lambda route: route.fulfill(status=200, body=html)") == []
    assert _lines_answering_from_a_fetch("lambda route: route.fulfill(path=file)") == []
    assert _lines_answering_from_a_fetch("page.request.fetch(url)") == []


def test_no_route_is_answered_from_a_fetched_response() -> None:
    offenders = [
        f"{path.name}:{line}"
        for path in sorted(TESTS.glob("*.py"))
        for line in _lines_answering_from_a_fetch(path.read_text(encoding="utf-8"))
    ]
    assert offenders == [], (
        "a response fetched through the context is dropped as soon as the context "
        "starts closing, and the handler's error is then raised in another test. "
        f"Answer the route in one step, from a body or a file: {offenders}"
    )
