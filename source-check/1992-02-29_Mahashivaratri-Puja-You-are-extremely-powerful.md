# EN source check: 1992-02-29_Mahashivaratri-Puja-You-are-extremely-powerful

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Maha-Shiva-Puja`: `source/en.srt` and whisper
- `Maha-Shiva-Puja-Talk-Newcastle-Australia-DP-RAW`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 26** · `Maha-Shiva-Puja` at 1:01:58 · witness: whisper

> and no use talking to them of these great things, it’s all a waste.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: and no use talking to them of these great things, it’s all a waste.
    video: Maha-Shiva-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (8) — listed only, does not decide the verdict</summary>

- line 11 · `Maha-Shiva-Puja` at 19:10 · that’s it. Nobody -> that's... Nobody
- line 20 · `Maha-Shiva-Puja` at 48:11 · showing it. But -> showing, but
- line 20 · `Maha-Shiva-Puja` at 48:40 · close -> closed
- line 26 · `Maha-Shiva-Puja` at 1:02:36 · anything, who is Nishkriya, a -> anything, a
- line 14 · `Maha-Shiva-Puja-Talk-Newcastle-Australia-DP-RAW` at 30:01 · fulfilment -> fulfillment
- line 16 · `Maha-Shiva-Puja-Talk-Newcastle-Australia-DP-RAW` at 34:47 · now? It’s better -> now? Better
- line 20 · `Maha-Shiva-Puja-Talk-Newcastle-Australia-DP-RAW` at 45:01 · showing it. But -> showing, but
- line 20 · `Maha-Shiva-Puja-Talk-Newcastle-Australia-DP-RAW` at 45:29 · close -> closed

</details>
