"""Planning half of the sync driver.

The work happens against a *shadow* copy of the talk. The sync steps write
into the shadow as freely as they like; the working tree is written only
after every target of every talk has succeeded, so a failed run can never
leave (and the workflow can never commit) a half-synced talk.
"""

import shutil
from dataclasses import dataclass, field
from pathlib import Path

# The shadow is a whitelist, not a copytree: `final/` also holds the
# burned-in mp4 (up to a gigabyte), and nothing in the sync reads it.
SHADOW_TALK_FILES = ("meta.yaml", "transcript_uk.txt")
# The EN SRTs are read, never written: validate_subtitles resolves one next
# to the UK SRT (final/en.srt before source/en.srt), and without it silently
# skips compare_block_count or checks against the uncorrected file.
SHADOW_VIDEO_FILES = ("final/uk.srt", "final/build_manifest.yaml", "source/en.srt", "final/en.srt")


@dataclass
class SyncPlan:
    """Every file the sync wants to write, plus every reason it cannot."""

    writes: dict[str, str] = field(default_factory=dict)
    failures: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.failures

    def merge(self, other: "SyncPlan") -> None:
        self.writes.update(other.writes)
        self.failures.extend(other.failures)


def _video_slugs(talk: Path) -> list[str]:
    """Directory names, not meta.yaml: a video whose slug is missing from
    meta must still be shadowed if its SRT is what the PR edited."""
    return sorted(d.name for d in talk.iterdir() if d.is_dir())


def shadow_talk(talk_dir: str, dest: Path) -> Path:
    """Copy a talk's sync-relevant files into `dest`.

    Returns the shadow talk directory, laid out exactly like the real one so
    the sync steps can be pointed at it unchanged.
    """
    talk = Path(talk_dir)
    shadow = dest / talk.name
    if shadow.exists():
        shutil.rmtree(shadow)
    shadow.mkdir(parents=True)

    for name in SHADOW_TALK_FILES:
        src = talk / name
        if src.is_file():
            shutil.copy2(src, shadow / name)

    for slug in _video_slugs(talk):
        for rel in SHADOW_VIDEO_FILES:
            src = talk / slug / rel
            if not src.is_file():
                continue
            dst = shadow / slug / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)

    return shadow


def collect_writes(shadow: Path, talk_dir: str) -> dict[str, str]:
    """Repo-relative path -> new content, for every file the shadow changed."""
    writes: dict[str, str] = {}
    for path in sorted(shadow.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(shadow)
        real = Path(talk_dir) / rel
        new = path.read_text(encoding="utf-8")
        if not real.is_file() or real.read_text(encoding="utf-8") != new:
            writes[str(real)] = new
    return writes


def apply_plan(plan: SyncPlan) -> list[str]:
    """Write the plan. Refuses a plan that did not pass the gate."""
    if not plan.ok:
        raise RuntimeError(f"refusing to apply a plan with {len(plan.failures)} failure(s): {plan.failures}")
    for path, content in sorted(plan.writes.items()):
        Path(path).write_text(content, encoding="utf-8")
    return sorted(plan.writes)
