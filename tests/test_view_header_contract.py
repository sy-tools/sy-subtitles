"""Every view opens with the one header component, `.view-header`.

The header's phone layout is written once, against the component's slots. A
view that brings its own header markup gets none of it — and nothing fails:
the page still renders, only taller on a phone, where nobody looks while
changing a desktop screen. So the markup is held to the contract here, in the
lane that needs no browser, and tests/test_spa_phone_headers.py measures the
result in one.

Both read ROUTES. It is keyed by the router's own branches rather than by
view, because a route may borrow another route's view and hide half its header.
"""

import re
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import NamedTuple

SITE = Path(__file__).parent.parent / "site"
TALK = "2001-01-01_Test-Talk"


class Rows(NamedTuple):
    signed_out: int
    signed_in: int


@dataclass(frozen=True)
class Route:
    hash: str
    view: str
    drawn_js: str
    phone_rows: Rows | None


INDEX_ROUTE = "/"

ROUTES = {
    INDEX_ROUTE: Route(
        "", "view-index", "document.querySelectorAll('#index-content .talk-item').length > 0", Rows(1, 1)
    ),
    "/add": Route("#/add", "view-add", "document.getElementById('view-add').classList.contains('active')", Rows(1, 1)),
    "/review/": Route(
        f"#/review/{TALK}", "view-review", "document.querySelectorAll('#review-grid .cell.uk').length > 0", Rows(3, 2)
    ),
    "/preview/": Route(
        f"#/preview/{TALK}/Test-Video", "view-preview", "!!document.getElementById('mock-player')", None
    ),
    "/watch": Route(
        "#/watch", "view-preview", "document.getElementById('view-preview').dataset.watch === 'empty'", None
    ),
}

# Headers that are not the component yet.
LEGACY = {"view-preview"}

SLOTS = {"view-header__title", "view-header__aside", "view-header__mode", "header-actions"}

_VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}


class Node:
    def __init__(self, tag, attrs, parent=None):
        self.tag = tag
        self.attrs = attrs
        self.parent = parent
        self.children = []

    @property
    def classes(self):
        return set((self.attrs.get("class") or "").split())

    def descendants(self):
        for child in self.children:
            yield child
            yield from child.descendants()

    def __repr__(self):
        return f"<{self.tag} {self.attrs}>"


class _Tree(HTMLParser):
    def __init__(self):
        super().__init__()
        self.root = Node("#root", {})
        self._open = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, dict(attrs), self._open[-1])
        self._open[-1].children.append(node)
        if tag not in _VOID:
            self._open.append(node)

    def handle_startendtag(self, tag, attrs):
        self._open[-1].children.append(Node(tag, dict(attrs), self._open[-1]))

    def handle_endtag(self, tag):
        for depth in range(len(self._open) - 1, 0, -1):
            if self._open[depth].tag == tag:
                del self._open[depth:]
                return


def _parse(name):
    tree = _Tree()
    tree.feed((SITE / name).read_text(encoding="utf-8"))
    return tree.root


def _views():
    return {n.attrs["id"]: n for n in _parse("index.html").descendants() if "view" in n.classes and n.tag == "div"}


def _headers():
    return {view_id: view.children[0] for view_id, view in _views().items()}


def _components():
    return {view_id: header for view_id, header in _headers().items() if view_id not in LEGACY}


def test_every_view_opens_with_a_header():
    views = _views()
    assert views, "no .view found in index.html — the parser lost the page"
    for view_id, header in _headers().items():
        assert "header" in header.classes, f"#{view_id} opens with {header}, not its .header"


def test_a_view_header_is_the_component_unless_it_is_legacy():
    for view_id, header in _components().items():
        assert "view-header" in header.classes, (
            f"#{view_id} > .header is not a .view-header: on a phone it gets no compact layout. "
            "Build it from the component's slots (site/styleguide.html, 'View header')."
        )


def test_legacy_never_takes_a_header_in():
    taken_in = sorted(LEGACY - {"view-preview"})
    assert not taken_in, (
        f"{taken_in} cannot be legacy: the list exists for the one header that was not migrated with the "
        "others, and a header leaves it by becoming a .view-header. Build the view's header from the "
        "component's slots (site/styleguide.html, 'View header') instead of listing it here."
    )


def test_legacy_lists_only_headers_still_to_migrate():
    headers = _headers()
    assert set(headers) >= LEGACY, f"LEGACY names views that do not exist: {LEGACY - set(headers)}"
    migrated = sorted(view_id for view_id in LEGACY if "view-header" in headers[view_id].classes)
    assert not migrated, f"already a .view-header, so no longer legacy — drop from LEGACY: {migrated}"


def test_a_view_header_holds_only_its_slots():
    for view_id, header in _components().items():
        for child in header.children:
            assert child.classes & SLOTS, (
                f"#{view_id} header child {child} is in no slot ({sorted(SLOTS)}): the phone layout cannot place it"
            )
        titles = [c for c in header.children if "view-header__title" in c.classes]
        assert [t.tag for t in titles] == ["h1"], f"#{view_id} header needs exactly one h1.view-header__title"
        for select in (n for n in titles[0].descendants() if n.tag == "select"):
            assert "view-header__pick" in select.classes, f"#{view_id}: a select in the title is its .view-header__pick"


def test_a_back_link_is_an_arrow_and_a_named_label():
    # translatePage() writes textContent into every [data-i18n] node, so the
    # arrow lives outside the labelled one: a phone hides the word, never the arrow.
    for view_id, header in _components().items():
        for link in (n for n in header.descendants() if n.tag == "a" and n.attrs.get("href") == "#/"):
            assert "nav-back" in link.classes, f"#{view_id}: the way home {link} is not a.nav-back"
            assert "data-i18n" not in link.attrs, f"#{view_id}: a translated .nav-back would lose its arrow"
            arrow, label = link.children
            assert arrow.attrs.get("aria-hidden") == "true", f"#{view_id}: the arrow is not the link's name"
            assert "nav-back__label" in label.classes and label.attrs.get("data-i18n") == "nav.home"


def test_a_view_header_carries_no_inline_layout():
    # An inline style outranks the phone rules. Only a starting display:none,
    # which JS lifts, is not layout.
    for view_id, header in _components().items():
        styled = {
            repr(n): n.attrs["style"]
            for n in header.descendants()
            if "style" in n.attrs and re.sub(r"[\s;]", "", n.attrs["style"]) != "display:none"
        }
        assert not styled, f"#{view_id} header styles its slots inline — move it to components.css: {styled}"


def test_every_view_has_a_phone_route():
    measured = {route.view for route in ROUTES.values()}
    assert measured == set(_views()), (
        f"views and ROUTES disagree: {measured ^ set(_views())} — a view nobody opens on a phone is not checked on one"
    )
    for prefix, route in ROUTES.items():
        assert (route.phone_rows is None) == (route.view in LEGACY), (
            f"{prefix}: a .view-header declares its phone rows, a legacy header has none to hold"
        )


# `hash.startsWith('/x/')` or `hash === '/x'`, in either quote. The leading slash
# keeps the empty-hash checks out.
_ROUTER_BRANCH = re.compile(r"""\bhash\s*(?:\.startsWith\(\s*|={2,3}\s*)(['"])(/[^'"]*)\1""")


def _router_branches(route_body):
    return {match.group(2) for match in _ROUTER_BRANCH.finditer(route_body)}


def test_the_router_guard_reads_a_branch_by_prefix_or_by_exact_match():
    body = """
      if (hash.startsWith('/preview/') || hash.startsWith("/review/")) {}
      else if (hash === '/watch') {}
      else if (hash == "/about") {}
      if (location.hash && location.hash !== '') {}
    """
    assert _router_branches(body) == {"/preview/", "/review/", "/watch", "/about"}


def test_every_router_branch_has_a_phone_route():
    html = (SITE / "index.html").read_text(encoding="utf-8")
    body = html[html.index("\nfunction route() {") :]
    body = body[: body.index("\n}\n")]
    branches = _router_branches(body)
    assert branches, "route() no longer branches on its hash — teach this guard the new router"
    assert branches | {INDEX_ROUTE} == set(ROUTES), (
        f"router branches and ROUTES disagree: {(branches | {INDEX_ROUTE}) ^ set(ROUTES)} — "
        "a new route needs its phone header measured, even when it borrows another route's view"
    )


def test_the_catalog_shows_the_view_header_on_a_desktop_and_on_a_phone():
    examples = [n for n in _parse("styleguide.html").descendants() if "view-header" in n.classes]
    assert examples, "site/styleguide.html has no .view-header example"
    assert all("data-sg-phone" in n.attrs for n in examples), (
        "every .view-header example is drawn again in a phone frame (data-sg-phone): "
        "the component is mostly its phone layout"
    )
