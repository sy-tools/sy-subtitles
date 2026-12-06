"""The SPA is served from `tools.serve_auth_local.SpaHTTPServer`, stand and tests alike.

A bare `http.server.HTTPServer` or `socketserver.TCPServer` is single-threaded
with a listen backlog of 5, and the page fetches its ~40 scripts at once: the
excess connections are reset (macOS) or dropped into SYN retransmits (Linux),
so a module silently fails to load or the load outlasts `Page.goto`'s timeout —
a red shard that passes on a rerun and looks like a flake.

A bare handler also speaks HTTP/1.0 and closes after every response, so one
load of the page opens some 70 connections, and each closed one holds its local
port for 30 s (TIME_WAIT). macOS has 16 384 such ports: a parallel browser run
uses them up, `connect()` fails with EADDRNOTAVAIL, and a page loses its
navigation (`net::ERR_ADDRESS_INVALID`) or, silently, one of its scripts — in
whichever tests are loading at that moment. `SpaHTTPServer` keeps connections.
"""

import ast
import functools
import http.client
import http.server
import re
import socket
import threading
import time
from contextlib import closing
from pathlib import Path

import pytest

from tests.test_preview_spa import SpaServer
from tools import serve_auth_local
from tools.serve_auth_local import SpaHTTPServer

TESTS = Path(__file__).parent
STAND = TESTS.parent / "tools" / "serve_auth_local.py"
# A server constructed from the standard library directly, however imported —
# but not a subclass's `class X(http.server.ThreadingHTTPServer):` line.
BARE_SERVER = re.compile(r"(?<![\w])(?:(?:http\.server|socketserver)\.)?(?:Threading)?(?:HTTPServer|TCPServer)\(")


def test_no_browser_test_serves_from_a_bare_server():
    offenders = [
        path.name
        for path in sorted(TESTS.glob("*.py"))
        if path.name != Path(__file__).name and BARE_SERVER.search(path.read_text(encoding="utf-8"))
    ]
    assert offenders == [], f"serve the SPA from tools.serve_auth_local.SpaHTTPServer instead: {offenders}"


def test_the_server_threads_and_queues_a_page_worth_of_requests():
    assert hasattr(SpaHTTPServer, "process_request_thread")
    assert SpaHTTPServer.daemon_threads
    assert SpaHTTPServer.request_queue_size >= 64
    assert SpaHTTPServer.allow_reuse_address


def test_the_local_stand_serves_from_it(monkeypatch):
    served = []

    class Recorder:
        def __init__(self, address, handler):
            served.append(address)

        def __enter__(self):
            return self

        def __exit__(self, *exc):
            return False

        def serve_forever(self):
            raise KeyboardInterrupt

    monkeypatch.setattr(serve_auth_local, "SpaHTTPServer", Recorder)
    serve_auth_local.main(["--port", "8123"])
    assert served == [("127.0.0.1", 8123)]


def test_the_stand_holds_no_bare_server_either():
    assert not BARE_SERVER.search(STAND.read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    "line",
    [
        "httpd = http.server.HTTPServer(addr, Handler)",
        "httpd = HTTPServer(addr, Handler)",
        "with socketserver.TCPServer(addr, handler) as httpd:",
        "httpd = ThreadingHTTPServer(addr, Handler)",
    ],
)
def test_the_guard_sees_a_bare_server_however_it_is_imported(line):
    assert BARE_SERVER.search(line)


def test_the_guard_lets_the_shared_server_through():
    assert not BARE_SERVER.search("httpd = SpaHTTPServer(addr, Handler)")
    assert not BARE_SERVER.search("class SpaHTTPServer(http.server.ThreadingHTTPServer):")


class CountsConnections:
    connections = 0

    def get_request(self):
        self.connections += 1
        return super().get_request()


class CountingSpaServer(CountsConnections, SpaHTTPServer):
    pass


class CountingBareServer(CountsConnections, http.server.ThreadingHTTPServer):
    pass


def _connections_opened_by_two_requests(server_class, handler):
    with server_class(("127.0.0.1", 0), handler) as httpd:
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            with closing(http.client.HTTPConnection("127.0.0.1", httpd.server_address[1], timeout=5)) as conn:
                for _ in range(2):
                    conn.request("GET", "/a.js")
                    assert conn.getresponse().read() == b"a"
        finally:
            httpd.shutdown()
        return httpd.connections


def _class_serving(directory):
    class Handler(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=directory, **kwargs)

    return Handler


HANDLER_SHAPES = {
    "a fixture's class": _class_serving,
    "a partial": lambda directory: functools.partial(http.server.SimpleHTTPRequestHandler, directory=directory),
    "the stand's": lambda directory: functools.partial(serve_auth_local.Handler, directory=directory),
}


@pytest.fixture
def served(tmp_path):
    (tmp_path / "a.js").write_bytes(b"a")
    return str(tmp_path)


@pytest.mark.parametrize("shape", HANDLER_SHAPES)
def test_a_connection_is_kept_for_the_next_request(shape, served):
    handler = HANDLER_SHAPES[shape](served)
    assert _connections_opened_by_two_requests(CountingSpaServer, handler) == 1


class KeepsItsSockets:
    def get_request(self):
        request = super().get_request()
        self.sockets = [*getattr(self, "sockets", []), request[0]]
        return request


class SocketKeepingSpaServer(KeepsItsSockets, SpaHTTPServer):
    pass


@pytest.mark.parametrize("shape", HANDLER_SHAPES)
def test_a_response_is_sent_whole_without_waiting_for_the_browser(shape, served):
    """http.server sends a response as two writes, headers and then body. On a
    kept connection Nagle's algorithm holds the second until the first is
    acknowledged, and a browser with nothing to say delays that by 40 ms on
    Linux: half a second for the page's 70 files, on every load in CI."""
    with SocketKeepingSpaServer(("127.0.0.1", 0), HANDLER_SHAPES[shape](served)) as httpd:
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        try:
            with closing(http.client.HTTPConnection("127.0.0.1", httpd.server_address[1], timeout=5)) as conn:
                conn.request("GET", "/a.js")
                assert conn.getresponse().read() == b"a"
                (kept,) = httpd.sockets
                assert kept.getsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY)
        finally:
            httpd.shutdown()


def test_a_server_that_just_answered_stops_at_once(served):
    """socketserver's loop looks for a shutdown every 0.5 s, so stopping a
    server waits a quarter of a second on average — once per test for every
    fixture that serves the page to one test, in every engine's lane."""
    with SpaHTTPServer(("127.0.0.1", 0), _class_serving(served)) as httpd:
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
        # An answered request proves the loop is running, and leaves it at the
        # start of a fresh wait: the longest a shutdown can take.
        with closing(http.client.HTTPConnection("127.0.0.1", httpd.server_address[1], timeout=5)) as conn:
            conn.request("GET", "/a.js")
            assert conn.getresponse().read() == b"a"
        asked = time.monotonic()
        httpd.shutdown()
        assert time.monotonic() - asked < 0.25


def test_a_bare_server_opens_a_connection_for_every_request(served):
    handler = HANDLER_SHAPES["a partial"](served)
    assert _connections_opened_by_two_requests(CountingBareServer, handler) == 2


def test_the_handler_the_server_is_given_is_left_as_it_was(served):
    handler = _class_serving(served)
    with SpaHTTPServer(("127.0.0.1", 0), handler):
        pass
    assert handler.protocol_version == http.server.SimpleHTTPRequestHandler.protocol_version == "HTTP/1.0"


def _units(tree):
    """The module's own code, then each outermost function with its closures."""
    module, functions = [], []

    def split(node):
        for child in ast.iter_child_nodes(node):
            if isinstance(child, (ast.FunctionDef, ast.AsyncFunctionDef)):
                functions.append(list(ast.walk(child)))
            else:
                module.append(child)
                split(child)

    split(tree)
    return [module, *functions]


def _bound_names(target):
    if isinstance(target, (ast.Tuple, ast.List)):
        for element in target.elts:
            yield from _bound_names(element)
    elif target is not None:
        yield ast.unparse(target)


def _unclosed_shutdowns(source):
    """Lines where a server is shut down and never closed.

    `shutdown()` only stops the serve loop; the listening socket stays open
    until `server_close()`, or until garbage collection gets to it. A server
    bound by `with ... as` is closed on the way out, so it needs no call.

    The unit is an outermost function or method with its closures, since a
    fixture may stop its server from a nested helper or hand `httpd.shutdown`
    to a finalizer; code outside every function is a unit of its own. A
    `shutdown(...)` with arguments — a socket's half-close, an executor's
    `wait=` — is not a server's.
    """
    unclosed = set()
    for nodes in _units(ast.parse(source)):
        managed = {
            name
            for node in nodes
            if isinstance(node, (ast.With, ast.AsyncWith))
            for item in node.items
            for name in _bound_names(item.optional_vars)
        }
        with_args = {id(node.func) for node in nodes if isinstance(node, ast.Call) and (node.args or node.keywords)}
        seen = {"shutdown": {}, "server_close": {}}
        for node in nodes:
            if isinstance(node, ast.Attribute) and node.attr in seen and id(node) not in with_args:
                receiver = ast.unparse(node.value)
                seen[node.attr][receiver] = min(node.lineno, seen[node.attr].get(receiver, node.lineno))
        for receiver, line in seen["shutdown"].items():
            if receiver not in managed and receiver not in seen["server_close"]:
                unclosed.add(line)
    return sorted(unclosed)


def test_every_server_a_test_shuts_down_is_also_closed():
    offenders = [
        f"{path.name}:{line}"
        for path in sorted(TESTS.glob("*.py"))
        for line in _unclosed_shutdowns(path.read_text(encoding="utf-8"))
    ]
    assert offenders == [], f"follow httpd.shutdown() with httpd.server_close(): {offenders}"


@pytest.mark.parametrize(
    "source",
    [
        "def f():\n    httpd.shutdown()\n",
        "def f():\n    self.httpd.shutdown()\n",
        "def f():\n    httpd.shutdown()  # stop\n\n    other.server_close()\n",
        "def f(request):\n    request.addfinalizer(httpd.shutdown)\n",
        "class T:\n    def stop(self):\n        self.httpd.shutdown()\n",
        "class TestA:\n    class TestB:\n        def stop(self):\n            self.httpd.shutdown()\n",
        "if True:\n    def f():\n        httpd.shutdown()\n",
        "try:\n    import x\nexcept ImportError:\n    pass\nelse:\n    def f():\n        httpd.shutdown()\n",
        "httpd.shutdown()\n",
        "atexit.register(lambda: httpd.shutdown())\n",
        "def f():\n    httpd.server_close()\n\n\nhttpd.shutdown()\n",
        "async def f():\n    httpd.server_close()\n\n\nhttpd.shutdown()\n",
    ],
)
def test_the_close_guard_sees_a_server_left_open(source):
    assert _unclosed_shutdowns(source)


@pytest.mark.parametrize(
    ("source", "lines"),
    [
        ("def f():\n    a.shutdown()\n    b.shutdown()\n", [2, 3]),
        ("def f():\n    a.shutdown()\n\n\ndef g():\n    b.shutdown()\n", [2, 6]),
        ("a.shutdown()\n\n\ndef g():\n    b.shutdown()\n", [1, 5]),
    ],
)
def test_the_close_guard_names_every_server_left_open(source, lines):
    assert _unclosed_shutdowns(source) == lines


@pytest.mark.parametrize(
    "source",
    [
        "def f(r):\n    r.addfinalizer(httpd.shutdown)\n    httpd.shutdown()\n",
        "def f():\n    if x:\n        httpd.shutdown()\n    httpd.shutdown()\n",
    ],
)
def test_the_close_guard_names_the_first_line_that_stops_the_server(source):
    first = next(i for i, line in enumerate(source.splitlines(), 1) if "shutdown" in line)
    assert _unclosed_shutdowns(source) == [first]


@pytest.mark.parametrize(
    "source",
    [
        "def f():\n    httpd.shutdown()\n    httpd.server_close()\n",
        "def f():\n    self.httpd.shutdown()\n\n    self.httpd.server_close()  # free the port\n",
        "def f():\n    with Server() as httpd:\n        httpd.shutdown()\n",
        "async def f():\n    async with Server() as (httpd, port):\n        httpd.shutdown()\n",
        "def f():\n    with Server() as [httpd, port]:\n        httpd.shutdown()\n",
        "def f():\n    with Server() as ((httpd, port), *rest):\n        httpd.shutdown()\n",
        "def f():\n    def stop():\n        httpd.shutdown()\n    stop()\n    httpd.server_close()\n",
        "def f(request):\n    request.addfinalizer(httpd.shutdown)\n    request.addfinalizer(httpd.server_close)\n",
        "def f():\n    sock.shutdown(socket.SHUT_WR)\n",
        "def f():\n    pool.shutdown(wait=True)\n",
        "httpd.shutdown()\nhttpd.server_close()\n",
        "with Server() as httpd:\n    httpd.shutdown()\n",
    ],
)
def test_the_close_guard_accepts_a_closed_server(source):
    assert not _unclosed_shutdowns(source)


def test_the_offline_tests_outage_closes_the_connections_the_browser_keeps():
    """Why it must: `SpaServer.down`. Chromium and Firefox fail a request dropped
    on such a connection at once, so only macOS WebKit's offline tests show it."""
    served = SpaServer(TESTS.parent / "site" / "index.html")
    host, port = served.url.removeprefix("http://").split(":")
    with closing(http.client.HTTPConnection(host, int(port), timeout=5)) as conn:
        try:
            conn.request("GET", "/icon.png")
            conn.getresponse().read()
        finally:
            served.down()
        conn.sock.settimeout(2)
        try:
            closed = conn.sock.recv(1) == b""
        except TimeoutError:
            closed = False
    assert closed, "the outage left a kept-alive connection open"
