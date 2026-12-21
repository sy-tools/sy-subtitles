# EN source check: 1988-12-25_Christmas-Puja-Transformation

**attention** — 2 findings need a person: 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Talk-English-Marathi`: `source/en.srt` and whisper
- `Christmas-Puja`: `source/en.srt` and whisper

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 44–45** · `Christmas-Puja-Talk-English-Marathi` at 31:17 · witness: whisper

> I’m getting vibrations from you, that means you all have agreed to what I’m saying. May God bless you all.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: I’m getting vibrations from you, that means you all have agreed to what I’m saying. May God bless you all.
    video: Christmas-Puja-Talk-English-Marathi
    reason: ''
```

</details>

**Lines 44–45** · `Christmas-Puja` at 34:18 · witness: whisper

> I’m getting vibrations from you, that means you all have agreed to what I’m saying. May God bless you all.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: I’m getting vibrations from you, that means you all have agreed to what I’m saying. May God bless you all.
    video: Christmas-Puja
    reason: ''
```

</details>
