"""A browser test waiting for the page to get somewhere sets no short deadline.

A wait for a dialog, a drawn subtitle or a finished fade is a wait for the
page's next frames. On a fresh CI runner WebKit draws none for seconds while
Mesa compiles its shaders, and a short deadline then fails a page that is
right, only late. Such a wait takes Playwright's default (30 s); the per-test
deadline (tests/test_e2e_deadline.py) still ends a page that never gets there.

A deadline that is itself the behaviour under test is a named constant that
says so (BOOT_BUDGET_MS), and a best-effort wait whose timeout is an expected
outcome sits in `contextlib.suppress(...TimeoutError)`: neither is refused.
"""

import ast
from pathlib import Path

TESTS = Path(__file__).parent
SHORTEST_MS = 5000
PLAYWRIGHT_CALLS = ("wait_for", "goto", "reload", "click", "tap", "fill", "press", "set_content")


def _suppresses_timeout(node):
    return isinstance(node, ast.With) and any(
        isinstance(item.context_expr, ast.Call)
        and getattr(item.context_expr.func, "attr", "") == "suppress"
        and any("TimeoutError" in ast.unparse(arg) for arg in item.context_expr.args)
        for item in node.items
    )


def _short(value):
    return isinstance(value, ast.Constant) and type(value.value) is int and value.value < SHORTEST_MS


def _short_deadlines(tree, name):
    found = []

    def visit(node, best_effort):
        best_effort = best_effort or _suppresses_timeout(node)
        if isinstance(node, ast.Call) and not best_effort:
            method = getattr(node.func, "attr", "")
            if method.startswith(PLAYWRIGHT_CALLS):
                found.extend(
                    f"{name}:{node.lineno} {method}(timeout={kw.value.value})"
                    for kw in node.keywords
                    if kw.arg == "timeout" and _short(kw.value)
                )
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            positional = node.args.args[len(node.args.args) - len(node.args.defaults) :]
            pairs = [
                *zip(positional, node.args.defaults, strict=True),
                *zip(node.args.kwonlyargs, node.args.kw_defaults, strict=True),
            ]
            found.extend(
                f"{name}:{node.lineno} def {node.name}({arg.arg}={default.value})"
                for arg, default in pairs
                if arg.arg == "timeout" and _short(default)
            )
        for child in ast.iter_child_nodes(node):
            visit(child, best_effort)

    visit(tree, False)
    return found


def test_no_browser_wait_carries_a_short_deadline_of_its_own():
    found = []
    for path in sorted(TESTS.glob("test_*.py")):
        found += _short_deadlines(ast.parse(path.read_text(encoding="utf-8")), path.name)
    assert not found, (
        f"a wait with a deadline under {SHORTEST_MS} ms fails a right page that is only late "
        "(see this module's docstring): drop the timeout, or name a deadline that is the behaviour\n" + "\n".join(found)
    )


def test_the_guard_sees_a_short_wait_and_spares_a_best_effort_one():
    tree = ast.parse(
        "import contextlib\n"
        "def helper(page, timeout=2000):\n"
        "    page.wait_for_selector('.x', timeout=2000)\n"
        "    page.wait_for_function('1', timeout=10000)\n"
        "    page.wait_for_function('1', timeout=BUDGET_MS)\n"
        "    with contextlib.suppress(PlaywrightTimeoutError):\n"
        "        page.wait_for_function('1', timeout=2000)\n"
        "    conn = HTTPConnection('h', 1, timeout=5)\n"
    )
    assert _short_deadlines(tree, "t.py") == [
        "t.py:2 def helper(timeout=2000)",
        "t.py:3 wait_for_selector(timeout=2000)",
    ]
