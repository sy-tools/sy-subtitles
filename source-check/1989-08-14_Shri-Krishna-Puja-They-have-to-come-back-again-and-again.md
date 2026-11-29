# EN source check: 1989-08-14_Shri-Krishna-Puja-They-have-to-come-back-again-and-again

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Krishna-Puja-Talk`: `source/en.srt` and whisper
- `Krishna-Puja`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 78** · `Krishna-Puja` at 1:03:43 · witness: whisper

> All right. In today’s puja we’ll have first a Shri Ganesha’s three mantras and then we’ll have hundred and eight names of Shri Krishna – if they have. Have you got hundred and eight names of Shri…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: All right. In today’s puja we’ll have first a Shri Ganesha’s three mantras and then we’ll have hundred and eight names of Shri Krishna – if they have. Have you got hundred and eight names of Shri…
    video: Krishna-Puja
    reason: ''
```

</details>
