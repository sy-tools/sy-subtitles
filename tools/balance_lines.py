"""A subtitle's lines set even, as the page sets them.

Where a cue's lines break is chosen by one module, site/js/balance_lines.js.
The page runs it in the browser and this runs it under node, so the burned
video breaks a cue where the preview does because the same code says where.
There is no second implementation to keep in step, and none must be added
here: without node the burn stops.
"""

import json
import shutil
import subprocess
from pathlib import Path

MODULE = Path(__file__).resolve().parents[1] / "site" / "js" / "balance_lines.js"
TIMEOUT_S = 120


def balance_cues(cues, text_width, font_px):
    """Each cue's lines with the breaks moved: as many lines, the same words.

    `cues` are lists of lines as a greedy wrap made them (words joined by
    single spaces). `text_width` is what a line may fill and `font_px` the
    font's em size, in the same pixels.
    """
    cues = [list(lines) for lines in cues]
    if all(len(lines) < 2 for lines in cues):
        return cues
    node = shutil.which("node")
    if node is None:
        raise RuntimeError(f"node is not installed: it runs {MODULE.name}, which says where a subtitle's lines break")
    job = {"textWidth": text_width, "fontPx": font_px, "cues": cues}
    done = subprocess.run(
        [node, str(MODULE)],
        input=json.dumps(job, ensure_ascii=False),
        capture_output=True,
        encoding="utf-8",
        timeout=TIMEOUT_S,
        check=False,
    )
    if done.returncode != 0:
        raise RuntimeError(f"{MODULE.name} failed under node ({done.returncode}): {done.stderr.strip()[-2000:]}")
    return _the_cues_set_anew(done.stdout, cues)


def _the_cues_set_anew(answer, cues):
    """The module's answer, taken only if it is these cues with their breaks moved."""
    try:
        even = json.loads(answer)
    except ValueError:
        even = None
    same_text = isinstance(even, list) and [_shape(lines) for lines in even] == [_shape(lines) for lines in cues]
    if not same_text:
        raise RuntimeError(f"{MODULE.name} gave an answer that is not the cues it was sent: {answer[:300]!r}")
    return even


def _shape(lines):
    return (len(lines), " ".join(lines)) if isinstance(lines, list) else None
