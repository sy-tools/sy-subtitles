"""Render a prompt template for an LLM workflow step.

A template is plain text with ``{{talk_id}}`` and, where a step needs them,
further ``{{name}}`` placeholders. Every LLM step's prompt lives in
``templates/`` rather than inline in ``subtitle-pipeline.yml`` so that a bench
(``tools.glossary_bench``) runs the very prompt CI runs, without a copy that
could drift.

Usage:
    python -m tools.render_prompt TEMPLATE --talk-id ID [--var NAME=VALUE ...] [--github-output NAME]
"""

from __future__ import annotations

import argparse
import os
import re
import secrets
import sys
from pathlib import Path

PLACEHOLDER = "{{talk_id}}"
_BAD_VALUE = re.compile(r"\s|/")


def render(template: str, talk_id: str, **values: str) -> str:
    """Fill every placeholder; refuse a value the template does not use and anything left unrendered."""
    if not talk_id or _BAD_VALUE.search(talk_id):
        raise ValueError(f"bad talk id: {talk_id!r}")
    if PLACEHOLDER not in template:
        raise ValueError(f"template has no {PLACEHOLDER} placeholder")
    text = template.replace(PLACEHOLDER, talk_id)
    for name, value in values.items():
        if not value or _BAD_VALUE.search(value):
            raise ValueError(f"bad value for {name}: {value!r}")
        placeholder = "{{" + name + "}}"
        if placeholder not in text:
            raise ValueError(f"template has no {placeholder} placeholder")
        text = text.replace(placeholder, value)
    if "{{" in text:
        raise ValueError(
            "template has unrendered expressions: " + ", ".join(sorted(set(re.findall(r"\$?\{\{[^}]*\}\}", text))))
        )
    return text


def _github_output_block(name: str, text: str) -> str:
    delim = f"EOF_{secrets.token_hex(8)}"
    while delim in text:  # pragma: no cover - 64 random bits
        delim = f"EOF_{secrets.token_hex(8)}"
    return f"{name}<<{delim}\n{text.rstrip(chr(10))}\n{delim}\n"


def _var(arg: str) -> tuple[str, str]:
    name, sep, value = arg.partition("=")
    if not sep or not name.isidentifier():
        raise argparse.ArgumentTypeError(f"expected NAME=VALUE, got {arg!r}")
    return name, value


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Render a prompt template for an LLM workflow step.")
    parser.add_argument("template", type=Path)
    parser.add_argument("--talk-id", required=True)
    parser.add_argument(
        "--var", type=_var, action="append", default=[], metavar="NAME=VALUE", help="fill {{NAME}} with VALUE"
    )
    parser.add_argument("--github-output", metavar="NAME", help="append the prompt to $GITHUB_OUTPUT as NAME")
    args = parser.parse_args(argv)
    text = render(args.template.read_text(encoding="utf-8"), args.talk_id, **dict(args.var))
    if args.github_output:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as fh:
            fh.write(_github_output_block(args.github_output, text))
    else:
        sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
