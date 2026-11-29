# EN source check: 1981-03-21_Birthday-Puja-1981-Sydney

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Birthday-Puja`: `source/en.srt` and whisper
- `Birthday-Puja-Talk`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 33** · `Birthday-Puja` at 21:18 · witness: whisper

> How the news has been organised, in the nature you see when the flowers bloom, how these bees come all the way; how the birds fly all the way from Siberia to Australia.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: How the news has been organised, in the nature you see when the flowers bloom, how these bees come all the way; how the birds fly all the way from Siberia to Australia.
    video: Birthday-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (22) — listed only, does not decide the verdict</summary>

- line 8 · `Birthday-Puja` at 5:07 · Sahaj -> Sahaja
- line 12 · `Birthday-Puja` at 7:14 · meet -> reach
- line 20 · `Birthday-Puja` at 12:52 · would -> will
- line 34 · `Birthday-Puja` at 22:03 · put up, -> could have,
- line 37 · `Birthday-Puja` at 23:19 · you -> we
- line 42 · `Birthday-Puja` at 26:33 · a -> the
- line 44 · `Birthday-Puja` at 28:10 · is -> It’s
- line 55 · `Birthday-Puja` at 35:31 · Sahaj -> Sahaja
- line 55 · `Birthday-Puja` at 35:35 · Sahaj -> Sahaja
- line 56 · `Birthday-Puja` at 35:49 · Sahaj -> Sahaja
- line 61 · `Birthday-Puja` at 39:05 · supreme’, ‘Parra’. -> should be Para
- line 61 · `Birthday-Puja` at 39:30 · Shri -> the
- line 8 · `Birthday-Puja-Talk` at 0:50 · Sahaj -> Sahaja
- line 8 · `Birthday-Puja-Talk` at 0:58 · Mooladhar -> Mooladhara
- line 20 · `Birthday-Puja-Talk` at 8:34 · would -> will
- line 34 · `Birthday-Puja-Talk` at 17:45 · put up, -> could have,
- line 42 · `Birthday-Puja-Talk` at 22:15 · a -> the
- line 44 · `Birthday-Puja-Talk` at 23:52 · is -> It’s
- line 55 · `Birthday-Puja-Talk` at 31:13 · Sahaj -> Sahaja
- line 55 · `Birthday-Puja-Talk` at 31:17 · Sahaj -> Sahaja
- line 56 · `Birthday-Puja-Talk` at 31:31 · Sahaj -> Sahaja
- line 61 · `Birthday-Puja-Talk` at 34:47 · supreme’, ‘Parra’. -> should be Para

</details>
