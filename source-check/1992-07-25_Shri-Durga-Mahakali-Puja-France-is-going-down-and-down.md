# EN source check: 1992-07-25_Shri-Durga-Mahakali-Puja-France-is-going-down-and-down

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Durga-Mahakali-Puja-Paris-France-DP`: `source/en.srt` and whisper
- `Durga-Mahakali-Puja-Talk-Paris-France-DP`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 53** · `Durga-Mahakali-Puja-Paris-France-DP` at 31:33 · witness: whisper

> They’ll repeat it twice, so you can also. I don’t think all of you have heard it, because those who came to Guru puja must have.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: They’ll repeat it twice, so you can also. I don’t think all of you have heard it, because those who came to Guru puja must have.
    video: Durga-Mahakali-Puja-Paris-France-DP
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 10 · `Durga-Mahakali-Puja-Paris-France-DP` at 1:37 · that it is -> that is
- line 16 · `Durga-Mahakali-Puja-Paris-France-DP` at 6:20 · I mean, what -> What
- line 10 · `Durga-Mahakali-Puja-Talk-Paris-France-DP` at 1:37 · that it is -> that is
- line 16 · `Durga-Mahakali-Puja-Talk-Paris-France-DP` at 6:20 · I mean, what -> What

</details>
