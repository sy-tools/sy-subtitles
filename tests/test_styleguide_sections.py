"""The catalog's sections have one shape, and the page's navigation is built from it.

site/styleguide.html lists its own sections: the contents column, the filter and
the deep links are all read off the `<details class="sg-section">` elements at
load. Nothing else names a section, so a section that is not one of those is on
the page and nowhere in its contents — which is how a catalog that must grow
with every component stops being findable.

So the shape is held here: every example lives in a folding section, every
section in a named group, and each has an address of its own.
"""

import re
from html.parser import HTMLParser
from pathlib import Path

SITE = Path(__file__).parent.parent / "site"

HOW = (
    'Add it as <details class="sg-section" id="…" open><summary><h2>Title</h2></summary> … </details> '
    'inside the <section class="sg-group" aria-label="…"> it belongs to.'
)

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


def _page():
    tree = _Tree()
    tree.feed((SITE / "styleguide.html").read_text(encoding="utf-8"))
    return tree.root


def _one(nodes, what):
    nodes = list(nodes)
    assert len(nodes) == 1, f"styleguide.html should have exactly one {what}, found {len(nodes)}"
    return nodes[0]


def _main():
    return _one((n for n in _page().descendants() if n.tag == "main"), "<main>")


def _groups():
    return [n for n in _main().children if n.tag == "section" and "sg-group" in n.classes]


def _sections():
    return [n for n in _page().descendants() if n.tag == "details" and "sg-section" in n.classes]


def test_the_parser_sees_the_catalog():
    assert len(_sections()) >= 30, "the parser lost the page: the catalog has far more sections than it found"


def test_the_page_body_is_the_toolbar_the_contents_and_the_sections():
    main = _main()
    stray = [n for n in main.children if not (n.tag == "h1" or "lede" in n.classes or "sg-group" in n.classes)]
    assert not stray, f"content outside every group, so outside the contents: {stray}. {HOW}"
    layout = main.parent
    body = layout.parent
    assert body.tag == "body" and "sg-layout" in layout.classes, "<main> sits in .sg-layout, beside the contents column"
    beside = [n for n in body.children if n.tag != "script" and n is not layout and "sg-toolbar" not in n.classes]
    assert not beside, f"content outside <main>, so outside the contents: {beside}. {HOW}"


def test_every_group_is_named_and_holds_only_sections():
    groups = _groups()
    assert groups, "no .sg-group found"
    names = [g.attrs.get("aria-label") for g in groups]
    assert all(names), "a group without aria-label has no name in the contents column"
    assert len(names) == len(set(names)), f"two groups share a name: {names}"
    for group in groups:
        stray = [n for n in group.children if not (n.tag == "details" and "sg-section" in n.classes)]
        assert not stray, f"in group {group.attrs['aria-label']!r}, not inside any section: {stray}. {HOW}"
        assert group.children, f"group {group.attrs['aria-label']!r} is empty"


def test_every_section_sits_in_a_group_under_one_heading():
    for section in _sections():
        assert "sg-group" in section.parent.classes, f"{section} is not a direct child of a group. {HOW}"
        summary = section.children[0] if section.children else None
        assert summary is not None and summary.tag == "summary", f"{section} does not open with its <summary>"
        assert [n.tag for n in summary.children] == ["h2"], (
            f"{section}: the summary holds the one <h2> and nothing else"
        )


def test_every_section_has_an_address_of_its_own():
    ids = [n.attrs["id"] for n in _page().descendants() if "id" in n.attrs]
    for section in _sections():
        sid = section.attrs.get("id", "")
        assert re.fullmatch(r"[a-z][a-z0-9]*(-[a-z0-9]+)*", sid), f"{section}: a section id is a lowercase slug"
        assert ids.count(sid) == 1, f"#{sid} is used {ids.count(sid)} times: a link to it lands on the first"
    app_css = (SITE / "css" / "components.css").read_text(encoding="utf-8")
    styled = {s for s in (n.attrs["id"] for n in _sections()) if re.search(rf"#{re.escape(s)}(?![\w-])", app_css)}
    assert not styled, f"components.css styles {styled} by id: the section would wear a view's rules"


def test_every_section_ships_open():
    # Folding is the reader's choice, kept in their browser. A section folded in
    # the source would hide its examples from the first visit, and from the
    # browser guards that measure them (the phone frames have no layout while
    # their section is folded).
    closed = [s.attrs.get("id") for s in _sections() if "open" not in s.attrs]
    assert not closed, f"sections folded in the source: {closed}"


def test_the_fullscreen_tallest_block_line_has_its_catalog_entry():
    section = _one(
        (s for s in _sections() if s.attrs.get("id") == "fullscreen-tallest-block"), "#fullscreen-tallest-block"
    )
    assert any("fs-subs-max" in n.classes for n in section.descendants()), (
        "the tallest-block line's section shows no .fs-subs-max rendered by the real CSS"
    )
