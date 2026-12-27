"""Render the EN source check's report, and publish reports as records for the state branch.

One Report, two renderings: JSON for the SPA, Markdown for the person who has
to act on it and reads it on GitHub. A video is named by its slug and by
nothing else — the records are public.

The published records carry no clock of their own. The only timestamps live in
the index, and move only when a talk's record changes, so a run over unchanged
inputs leaves every file as it was and there is nothing to commit.
"""

import dataclasses
import json
from datetime import datetime, timedelta
from pathlib import Path

import yaml

from .source_check import DECIDING, WORDING, Finding, Report

KINDS = ("not_in_video", "not_in_transcript", "order", "not_in_subtitles", WORDING)
STAMP = "%Y-%m-%dT%H:%M:%SZ"

_TITLES = {
    "not_in_video": "Not in video",
    "not_in_transcript": "Not in transcript",
    "order": "Order",
    "not_in_subtitles": "Not in subtitles",
}
_MEANINGS = {
    "not_in_video": "A passage of the transcript that no video of the talk carries.",
    "not_in_transcript": "Speech that the subtitles and whisper both carry and the transcript lacks.",
    "order": "The transcript's order differs from the order spoken.",
    "not_in_subtitles": (
        "A passage that the transcript and whisper both carry and the video's EN subtitles lack: "
        "the build would time it from subtitles that do not contain it."
    ),
}
_DECLARE = "declare it in `meta.yaml` with the fragment under the finding, and give the reason."
_WAYS_OUT = {
    "not_in_video": (
        "The transcript is wrong: correct `transcript_en.txt` in place.",
        "Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).",
        f"The difference is legitimate, such as an editorial line: {_DECLARE}",
    ),
    "not_in_transcript": (
        "The transcript is wrong: add the passage to `transcript_en.txt`.",
        f"The speech is legitimately not transcribed, such as a recitation after the talk: {_DECLARE}",
    ),
    "order": (
        "The transcript is wrong: correct the order in `transcript_en.txt`. "
        "Where a finding says the passage is written again, one of the two copies goes.",
    ),
    "not_in_subtitles": (
        "The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. "
        "Small corrections can be made in the subtitle editor.",
        "A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript "
        "and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).",
        f"The gap is legitimate, the subtitles deliberately cover only the talk: {_DECLARE}",
        "Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).",
    ),
}


def _counts(report: Report) -> dict[str, int]:
    open_kinds = [finding.kind for finding in report.findings if finding.accepted is None]
    return {kind: open_kinds.count(kind) for kind in KINDS}


def report_json(report: Report) -> dict:
    return dataclasses.asdict(report) | {"counts": _counts(report)}


def _clock(ms: int) -> str:
    seconds = ms // 1000
    hours, minutes, seconds = seconds // 3600, seconds // 60 % 60, seconds % 60
    return f"{hours}:{minutes:02d}:{seconds:02d}" if hours else f"{minutes}:{seconds:02d}"


def _plural(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def _what_agrees(report: Report) -> str:
    """What a clean verdict stands on, so a check made on fewer sources never reads as a full one."""
    without_srt = [video.slug for video in report.videos if video.srt is None]
    if without_srt:
        names = ", ".join(f"`{slug}`" for slug in without_srt)
        verb = "has" if len(without_srt) == 1 else "have"
        return f"the transcript and whisper agree; not a full check, {names} {verb} no EN subtitles"
    if not any(video.whisper for video in report.videos):
        return "the transcript and the subtitles agree; whisper was not read"
    return "the transcript, the subtitles and whisper agree"


def _verdict_lines(report: Report) -> list[str]:
    if report.verdict == "failed":
        return ["**failed** — the check could not be made:", "", *(f"- {reason}" for reason in report.reasons)]
    counts = _counts(report)
    if report.verdict == "attention":
        open_count = sum(counts[kind] for kind in KINDS if kind in DECIDING)
        by_kind = ", ".join(f"{counts[kind]} {_TITLES[kind].lower()}" for kind in _TITLES if counts[kind])
        verb = "needs" if open_count == 1 else "need"
        return [f"**attention** — {_plural(open_count, 'finding')} {verb} a person: {by_kind}."]
    declared = sum(1 for finding in report.findings if finding.accepted is not None)
    known = f", with {_plural(declared, 'declared difference')}" if declared else ""
    return [f"**clean** — {_what_agrees(report)}{known}."]


def _source_lines(report: Report) -> list[str]:
    lines = ["## Sources read", "", "- `transcript_en.txt`"]
    for video in report.videos:
        if video.srt and video.whisper:
            read = f"`{video.srt}` and whisper"
        elif video.srt:
            read = f"`{video.srt}`, without whisper"
        elif video.whisper:
            read = (
                "no EN subtitles — checked against whisper alone, so speech missing from the transcript "
                "and passages missing from the subtitles cannot be judged"
            )
        else:
            read = "neither EN subtitles nor whisper"
        lines.append(f"- `{video.slug}`: {read}")
    return lines


def _where(finding: Finding) -> str:
    if finding.line is None:
        lines = "Line unknown"
    elif finding.line_end is None:
        lines = f"Near line {finding.line}" if finding.kind == "not_in_transcript" else f"Line {finding.line}"
    else:
        lines = f"Lines {finding.line}–{finding.line_end}"
    parts = [f"**{lines}**"]
    if finding.video is not None and finding.at_ms is not None:
        looked = "looked for in " if finding.kind == "not_in_video" else ""
        parts.append(f"{looked}`{finding.video}` at {_clock(finding.at_ms)}")
    return " · ".join([*parts, f"witness: {finding.witness}"])


def _declaration(finding: Finding) -> str:
    entry = {"kind": finding.kind, "text": finding.text}
    # A passage no video carries belongs to the talk; the video named beside it
    # is only where it was looked for.
    if finding.video is not None and finding.kind != "not_in_video":
        entry["video"] = finding.video
    entry["reason"] = ""
    return yaml.safe_dump({"source_check": {"accept": [entry]}}, allow_unicode=True, sort_keys=False, width=1000)


def _finding_lines(finding: Finding, report: Report) -> list[str]:
    lines = [_where(finding), "", f"> {finding.text}", ""]
    if finding.kind == "not_in_subtitles":
        read = next((video.srt for video in report.videos if video.slug == finding.video), None)
        lines += [f"The check read `{read}`; a correction is a `final/en.srt` for that video.", ""]
    if finding.kind == "not_in_video" and finding.witness == "srt":
        lines += ["Whisper hears part of this passage: it may be spoken and only missing from the subtitles.", ""]
    if finding.witness == "whisper" and finding.kind != "not_in_subtitles":
        lines += ["Whisper is the only witness here, and it does not hear everything that is spoken.", ""]
    # An order finding is a transcript to put right, not a difference to accept.
    if finding.kind != "order":
        lines += ["<details>", "<summary>Declare as known</summary>", "", "```yaml", _declaration(finding) + "```", ""]
        lines += ["</details>", ""]
    return lines


def _kind_lines(kind: str, findings: list[Finding], report: Report) -> list[str]:
    lines = [f"## {_TITLES[kind]} ({len(findings)})", "", _MEANINGS[kind], "", "Ways out:", ""]
    lines += [f"- {way}" for way in _WAYS_OUT[kind]]
    lines.append("")
    for finding in findings:
        lines += _finding_lines(finding, report)
    return lines


def _wording_lines(findings: list[Finding]) -> list[str]:
    lines = [
        "<details>",
        f"<summary>Wording ({len(findings)}) — listed only, does not decide the verdict</summary>",
        "",
    ]
    for finding in findings:
        at = f" · `{finding.video}` at {_clock(finding.at_ms)}" if finding.at_ms is not None else ""
        lines.append(f"- line {finding.line}{at} · {finding.text}")
    return [*lines, "", "</details>", ""]


def _declared_lines(findings: list[Finding]) -> list[str]:
    lines = [f"## Declared ({len(findings)})", ""]
    for finding in findings:
        by = (finding.accepted_by or {}).get("login")
        author = f" (by {by})" if by else ""
        lines += [f"{_where(finding)} · {_TITLES[finding.kind].lower()} · declared: {finding.accepted}{author}", ""]
        lines += [f"> {finding.text}", ""]
    return lines


def report_markdown(report: Report) -> str:
    lines = [f"# EN source check: {report.talk_id}", "", *_verdict_lines(report), "", *_source_lines(report), ""]
    if report.verdict != "failed" and report.reasons:
        lines += ["## Notes", "", *(f"- {reason}" for reason in report.reasons), ""]
    undeclared = [finding for finding in report.findings if finding.accepted is None]
    for kind in _TITLES:
        of_kind = [finding for finding in undeclared if finding.kind == kind]
        if of_kind:
            lines += _kind_lines(kind, of_kind, report)
    declared = [finding for finding in report.findings if finding.accepted is not None]
    if declared:
        lines += _declared_lines(declared)
    wording = [finding for finding in undeclared if finding.kind == WORDING]
    if wording:
        lines += _wording_lines(wording)
    return "\n".join(lines).rstrip("\n") + "\n"


def _later_stamp(previous: str | None, now: datetime) -> str:
    """A stamp for `now` that is still after `previous` when the clock is not.

    The SPA tells a fresh index from a cached one by this stamp, so it must
    never stand still or go back across two publishes.
    """
    now = now.replace(microsecond=0)
    if previous:
        now = max(now, datetime.strptime(previous, STAMP).replace(tzinfo=now.tzinfo) + timedelta(seconds=1))
    return now.strftime(STAMP)


def _write_if_changed(path: Path, content: str) -> None:
    if not path.is_file() or path.read_text(encoding="utf-8") != content:
        path.write_text(content, encoding="utf-8")


def _as_json(data: dict, **options) -> str:
    return json.dumps(data, ensure_ascii=False, indent=1, **options) + "\n"


def published_talk_ids(state_dir: Path) -> list[str]:
    """The talks the index under `state_dir` holds a record for."""
    index_path = Path(state_dir) / "source-check" / "index.json"
    if not index_path.is_file():
        return []
    return sorted(json.loads(index_path.read_text(encoding="utf-8")).get("talks") or {})


def publish(state_dir: Path, reports: dict[str, Report | None], now: datetime) -> None:
    """Write each talk's report under `state_dir` and merge its record into the index.

    A talk whose report is None has no video to check and leaves the state.
    Other talks' records are kept as they are.
    """
    folder = Path(state_dir) / "source-check"
    folder.mkdir(parents=True, exist_ok=True)
    index_path = folder / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.is_file() else {"talks": {}}
    stamp = _later_stamp(index.get("updated_at"), now)
    changed = False
    for talk_id, report in reports.items():
        if report is None:
            for suffix in (".json", ".md"):
                (folder / f"{talk_id}{suffix}").unlink(missing_ok=True)
            changed = index["talks"].pop(talk_id, None) is not None or changed
            continue
        _write_if_changed(folder / f"{talk_id}.json", _as_json(report_json(report)))
        _write_if_changed(folder / f"{talk_id}.md", report_markdown(report))
        record = {
            "verdict": report.verdict,
            "counts": _counts(report),
            "no_srt": [video.slug for video in report.videos if video.srt is None],
            "inputs": report.inputs,
        }
        published = index["talks"].get(talk_id) or {}
        if {key: published.get(key) for key in record} != record:
            index["talks"][talk_id] = record | {"computed_at": stamp}
            changed = True
    if changed:
        index["updated_at"] = stamp
        index_path.write_text(_as_json(index, sort_keys=True), encoding="utf-8")
