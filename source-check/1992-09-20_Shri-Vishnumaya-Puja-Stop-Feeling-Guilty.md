# EN source check: 1992-09-20_Shri-Vishnumaya-Puja-Stop-Feeling-Guilty

**attention** — 2 findings need a person: 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW`: `source/en.srt` and whisper
- `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW`: `source/en.srt` and whisper

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 9** · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 14:12 · witness: whisper

> So, this is exactly what happened in America, that

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So, this is exactly what happened in America, that
    video: Vishnumaya-Puja-Pennsylvania-USA-DP-RAW
    reason: ''
```

</details>

**Line 9** · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 3:01 · witness: whisper

> So, this is exactly what happened in America, that

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So, this is exactly what happened in America, that
    video: Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (31) — listed only, does not decide the verdict</summary>

- line 20 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 34:22 · behaviour. -> behavior.
- line 21 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 34:56 · U.N. -> UN
- line 27 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 41:10 · I mean, of -> Of
- line 27 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 41:22 · things -> thing
- line 30 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 45:02 · to -> so
- line 30 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 45:02 · mistakes they -> mistakes that they
- line 31 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 45:55 · They -> They’d
- line 31 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 46:27 · What’s -> What
- line 32 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 47:50 · It’s -> Is
- line 32 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 48:40 · it is -> it’s
- line 32 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 48:51 · beautiful.” Another -> beautiful. The another
- line 37 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 55:19 · of a image -> of image
- line 43 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 1:01:22 · we -> you
- line 44 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 1:02:49 · spirit, “Oh, I -> spirit, I
- line 44 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 1:02:49 · see, I watch.” Like -> see. Like
- line 45 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 1:03:27 · Say it like -> Say like
- line 45 · `Vishnumaya-Puja-Pennsylvania-USA-DP-RAW` at 1:04:30 · Yogis. -> Yogis. May God bless you!
- line 21 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 23:30 · U.N. -> UN
- line 27 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 29:45 · I mean, of -> Of
- line 27 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 29:57 · things -> thing
- line 30 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 33:37 · mistakes they -> mistakes that they
- line 31 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 35:02 · What’s -> What
- line 31 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 35:24 · finished. It’s stored -> Finished. Stored
- line 32 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 36:25 · It’s -> Is
- line 32 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 37:25 · beautiful.” Another -> beautiful. The another
- line 34 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 40:44 · cinema’s -> cinema
- line 37 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 43:54 · of a image -> of image
- line 38 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 45:05 · “bhumdan” -> bhudan
- line 44 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 51:24 · spirit, “Oh, I -> spirit, I
- line 44 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 51:24 · see, I watch.” Like -> see. Like
- line 45 · `Vishnumaya-Puja-Talk-Pennsylvania-USA-DP-RAW` at 53:05 · Yogis. -> Yogis. May God bless you!

</details>
