# EN source check: 1991-09-15_Shri-Ganesha-Puja-Shri-Ganesha-and-His-Qualities

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Ganesha-Puja-Cabella-Italy-DP-RAW`: `source/en.srt` and whisper
- `Ganesha-Puja-Talk`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 28** · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 44:47 · witness: whisper

> Today’s Puja is going to be quite short and the children have to come up today, first of all – all the children.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Today’s Puja is going to be quite short and the children have to come up today, first of all – all the children.
    video: Ganesha-Puja-Cabella-Italy-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (19) — listed only, does not decide the verdict</summary>

- line 6 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 0:56 · Brahma Deva -> Brahmadeva
- line 6 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 3:02 · within -> in
- line 7 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 5:04 · He is -> He’s
- line 9 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 6:15 · suggest -> suggests
- line 13 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 14:29 · you will -> you’ll
- line 17 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 21:10 · ‘Kaliyuga’ -> Kali Yuga
- line 21 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 29:59 · He is -> He’s
- line 23 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 33:53 · they will -> they’ll
- line 27 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 41:52 · channelised -> channelized
- line 27 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 42:18 · your -> a
- line 27 · `Ganesha-Puja-Cabella-Italy-DP-RAW` at 42:24 · is -> in
- line 6 · `Ganesha-Puja-Talk` at 0:40 · Brahma Deva -> Brahmadeva
- line 7 · `Ganesha-Puja-Talk` at 3:54 · is -> It’s
- line 7 · `Ganesha-Puja-Talk` at 4:48 · He is -> He’s
- line 16 · `Ganesha-Puja-Talk` at 17:58 · wisdom -> business
- line 23 · `Ganesha-Puja-Talk` at 33:37 · they will -> they’ll
- line 27 · `Ganesha-Puja-Talk` at 41:36 · channelised -> channelized
- line 27 · `Ganesha-Puja-Talk` at 42:03 · your -> a
- line 27 · `Ganesha-Puja-Talk` at 42:08 · is -> in

</details>
