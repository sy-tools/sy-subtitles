# EN source check: 1987-10-16_Shri-Mahakali-Puja-The-Culture-Of-The-Spirit

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Mahakali-Puja`: `source/en.srt` and whisper
- `Mahakali-Puja-Talk-The-Culture-Of-The-Spirit`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 35–38** · `Mahakali-Puja` at 36:15 · witness: whisper

> Now for puja, today should be actually because this is a time when we are having a- what to say to them? We call it Krishnapaksha, in Sanskrit language meaning – Shukla paksha [bright 14 days] is…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Now for puja, today should be actually because this is a time when we are having a- what to say to them? We call it Krishnapaksha, in Sanskrit language meaning – Shukla paksha [bright 14 days] is…
    video: Mahakali-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (6) — listed only, does not decide the verdict</summary>

- line 17 · `Mahakali-Puja` at 21:23 · see” I was -> see” … was
- line 22 · `Mahakali-Puja` at 25:28 · you. -> him.
- line 26 · `Mahakali-Puja` at 28:24 · nirguna, -> nirgun,
- line 17 · `Mahakali-Puja-Talk-The-Culture-Of-The-Spirit` at 13:56 · see” I was -> see” … was
- line 26 · `Mahakali-Puja-Talk-The-Culture-Of-The-Spirit` at 20:57 · nirguna, -> nirgun,
- line 26 · `Mahakali-Puja-Talk-The-Culture-Of-The-Spirit` at 21:13 · It’s -> is

</details>
