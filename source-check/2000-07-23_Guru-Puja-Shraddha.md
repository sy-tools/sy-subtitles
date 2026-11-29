# EN source check: 2000-07-23_Guru-Puja-Shraddha

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Guru-Puja`: `source/en.srt` and whisper
- `Guru-Puja-Talk-Shraddha`: `source/en.srt` and whisper
- `Guru-Puja-1st-Talk-after-Puja`: `source/en.srt` and whisper
- `Guru-Puja-2nd-Talk-after-Puja`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 33–39** · `Guru-Puja` at 2:09:44 · witness: whisper

> Yesterday we saw the beautiful drama of Shri Rama. It was done so beautifully that my heart was filled with admiration and I couldn’t say anything. It’s a very good work. And that’s what happens to…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Yesterday we saw the beautiful drama of Shri Rama. It was done so beautifully that my heart was filled with admiration and I couldn’t say anything. It’s a very good work. And that’s what happens to…
    video: Guru-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 33 · `Guru-Puja-1st-Talk-after-Puja` at 0:35 · Sahaj -> Sahaja
- line 33 · `Guru-Puja-1st-Talk-after-Puja` at 0:47 · I am -> I'm
- line 34 · `Guru-Puja-1st-Talk-after-Puja` at 1:21 · Sahaj -> Sahaja
- line 37 · `Guru-Puja-2nd-Talk-after-Puja` at 0:56 · Sahaj -> sahaja

</details>
