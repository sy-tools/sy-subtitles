"""Copy an LLM step's execution journal out of RUNNER_TEMP, secrets redacted.

GitHub masks secret values in logs but not in artifacts, and this repo is
public, so every value the step could have seen is replaced before upload.
"""

from __future__ import annotations

import argparse
import os
import sys
from collections.abc import Iterable
from pathlib import Path

MASK = "***"
_MIN_SECRET = 8


def redact(text: str, secrets: Iterable[str]) -> str:
    # longest first: a secret that contains another must go before its part
    for value in sorted({s for s in secrets if len(s) >= _MIN_SECRET}, key=len, reverse=True):
        text = text.replace(value, MASK)
    return text


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("src", type=Path, help="the action's execution_file")
    parser.add_argument("dest", type=Path, help="where the redacted copy goes")
    parser.add_argument(
        "--secret-env",
        action="append",
        default=[],
        metavar="NAME",
        help="environment variable holding a value to redact (repeatable)",
    )
    args = parser.parse_args(argv)
    if not args.src.is_file():
        print(f"no execution journal at {args.src}", file=sys.stderr)
        return 1
    secrets = [os.environ.get(name, "") for name in args.secret_env]
    args.dest.parent.mkdir(parents=True, exist_ok=True)
    args.dest.write_text(redact(args.src.read_text(encoding="utf-8"), secrets), encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
