# EN source check: 1979-12-10_Christmas-And-Its-Relationship-To-Lord-Jesus-1979-2

**attention** — 2 findings need a person: 1 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `The-Incarnation-Of-Christ`: `source/en.srt` and whisper

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 24** · `The-Incarnation-Of-Christ` at 44:57 · witness: srt+whisper

> and they may see Me as something else.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: and they may see Me as something else.
    video: The-Incarnation-Of-Christ
    reason: ''
```

</details>

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 36–176** · `The-Incarnation-Of-Christ` at 57:02 · witness: whisper

> Is there any question? Kuli, can I have… Are you realized? Not yet. No, those who are not realized should not ask questions, because, as I said, today is a day of realized people. Those who are not…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Is there any question? Kuli, can I have… Are you realized? Not yet. No, those who are not realized should not ask questions, because, as I said, today is a day of realized people. Those who are not…
    video: The-Incarnation-Of-Christ
    reason: ''
```

</details>

<details>
<summary>Wording (6) — listed only, does not decide the verdict</summary>

- line 6 · `The-Incarnation-Of-Christ` at 0:49 · an’ -> and
- line 10 · `The-Incarnation-Of-Christ` at 10:27 · pick -> make
- line 11 · `The-Incarnation-Of-Christ` at 14:47 · some time -> sometime
- line 11 · `The-Incarnation-Of-Christ` at 16:18 · thus, -> the…
- line 24 · `The-Incarnation-Of-Christ` at 44:42 · LCD -> LSD
- line 33 · `The-Incarnation-Of-Christ` at 55:17 · miraculously there. And -> miraculously. And

</details>
