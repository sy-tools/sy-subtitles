"""Guard: ``page.wait_for_function`` must not be handed an async predicate.

Playwright's ``wait_for_function`` does not await what the predicate returns;
it only checks it for truthiness. An ``async`` function returns a Promise, and
a Promise is truthy, so such a wait succeeds on its first poll whatever the
condition is. It looks like a wait and waits for nothing: the assertion after
it then reads state that may not have settled, and the test is racy, or green
while the behaviour it covers is broken.

A condition that can only be read asynchronously (Cache Storage, for one) is
polled from Python with ``page.evaluate`` instead.

Runs under the normal ``python -m pytest tests/`` step in ci.yml.
"""

from __future__ import annotations

import ast
import re
from pathlib import Path

TESTS = Path(__file__).parent

ASYNC_PREDICATE = re.compile(r"^\s*async\b|\bawait\b|\.then\(|\bPromise\b")


def _string_value(node: ast.AST) -> str | None:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(v.value for v in node.values if isinstance(v, ast.Constant) and isinstance(v.value, str))
    return None


def _offenders() -> list[str]:
    found = []
    for path in sorted(TESTS.glob("test_*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if not (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr == "wait_for_function"
                and node.args
            ):
                continue
            predicate = _string_value(node.args[0])
            if predicate is not None and ASYNC_PREDICATE.search(predicate):
                found.append(f"{path.name}:{node.lineno}")
    return found


def test_the_pattern_matches_an_async_predicate() -> None:
    assert ASYNC_PREDICATE.search("async () => !!(await caches.keys()).length")
    assert ASYNC_PREDICATE.search("() => caches.keys().then(k => k.length > 0)")
    assert not ASYNC_PREDICATE.search("() => !!navigator.serviceWorker.controller")


def test_no_wait_for_function_gets_an_async_predicate() -> None:
    offenders = _offenders()
    assert offenders == [], (
        "page.wait_for_function does not await its predicate, so an async one "
        "(a truthy Promise) passes on the first poll and waits for nothing. "
        f"Poll the async condition with page.evaluate instead: {offenders}"
    )
