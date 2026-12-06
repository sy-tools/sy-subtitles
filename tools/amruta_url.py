"""One talk per amruta.org page.

``talk_key`` is the identity of the page a talk was added from; its twin is
``amrutaTalkKey`` in site/js/add_talk_data.js (the add form's check), and both
are held to tests/fixtures/amruta_url_keys.json. new-talk.yml runs this module
on an add-talk PR and fails it when the page already has a talk.
"""

import argparse
import re
import subprocess
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

import yaml

_DATE_PATH = (re.compile(r"[0-9]{4}"), re.compile(r"[0-9]{2}"), re.compile(r"[0-9]{2}"))
# amruta serves a translation under a language segment: /uk/..., /pt-br/...
_LANG_SEGMENT = re.compile(r"[a-z]{2}(-[a-z]{2,4})?")


def talk_key(url):
    """``YYYY/MM/DD/slug`` of an amruta.org page, or None for any other URL.

    Whatever names the same page in another dress is dropped, so two links to
    one talk always meet. A page with no date path keys on its whole path.
    """
    text = (url or "").strip()
    if not text:
        return None
    if "://" not in text:
        text = "https://" + text
    try:
        host = (urlsplit(text).hostname or "").lower()
    except ValueError:
        return None
    if host != "amruta.org" and not host.endswith(".amruta.org"):
        return None
    # Decoded: a browser hands over /шрі as /%D1%88%D1%80%D1%96, a person pastes it as typed.
    segments = [unquote(s).lower() for s in urlsplit(text).path.split("/") if s]
    if segments and _LANG_SEGMENT.fullmatch(segments[0]):
        segments = segments[1:]
    if len(segments) >= 4 and all(p.fullmatch(s) for p, s in zip(_DATE_PATH, segments[:3], strict=True)):
        segments = segments[:4]
    return "/".join(segments) or None


def find_duplicates(added, known):
    """``(added_id, other_id, key)`` for every added talk whose page another talk has.

    ``added`` and ``known`` map talk id to amruta_url. The added talks count as
    known too, so two added together from one page are caught; a talk is never
    its own duplicate.
    """
    everyone = {**known, **added}
    found = []
    for talk_id, url in sorted(added.items()):
        key = talk_key(url)
        if key is None:
            continue
        found += [
            (talk_id, other, key)
            for other, other_url in sorted(everyone.items())
            if other != talk_id and talk_key(other_url) == key
        ]
    return found


def _amruta_url(meta_text):
    return str((yaml.safe_load(meta_text) or {}).get("amruta_url") or "")


class UnreadableRef(Exception):
    pass


def _git(*args):
    try:
        return subprocess.run(["git", *args], capture_output=True, text=True, check=True).stdout
    except subprocess.CalledProcessError as e:
        raise UnreadableRef(e.stderr.strip()) from e


def urls_at_ref(ref):
    """A ref that cannot be read raises: a check that quietly compared against
    nothing would pass every duplicate."""
    urls = {}
    for name in _git("ls-tree", "-r", "-z", "--name-only", ref, "--", "talks/").split("\0"):
        parts = name.split("/")
        if len(parts) == 3 and parts[2] == "meta.yaml":
            urls[parts[1]] = _amruta_url(_git("show", f"{ref}:{name}"))
    return urls


def main(argv=None):
    parser = argparse.ArgumentParser(description="Refuse a talk whose amruta.org page already has one.")
    # Only refs, never the checkout: a branch keeps a talk main has removed since.
    parser.add_argument(
        "--against",
        action="append",
        required=True,
        metavar="REF",
        help="compare with the talks at this git ref (repeatable), e.g. origin/main",
    )
    parser.add_argument("metas", nargs="+", help="meta.yaml of each talk being added")
    args = parser.parse_args(argv)

    added = {Path(m).parent.name: _amruta_url(Path(m).read_text(encoding="utf-8")) for m in args.metas}
    known = {}
    for ref in args.against:
        try:
            known.update(urls_at_ref(ref))
        except UnreadableRef as e:
            print(f"::error::cannot read the talks at {ref}: {e}", file=sys.stderr)
            return 1

    duplicates = find_duplicates(added, known)
    for talk_id, other, key in duplicates:
        print(
            f"::error file=talks/{talk_id}/meta.yaml::{talk_id} is a duplicate: the amruta.org page "
            f"{key} already has the talk {other}. Close this PR and work on talks/{other}/ instead.",
            file=sys.stderr,
        )
    return 1 if duplicates else 0


if __name__ == "__main__":
    sys.exit(main())
