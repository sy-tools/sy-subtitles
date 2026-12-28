# EN source check: 1993-10-10_Shri-Virata-and-Viratangana-Puja-I-have-to-have-16000-children

**attention** — 3 findings need a person: 3 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Viratagana-Puja-Los-Angeles-USA-DP-RAW`: `source/en.srt` and whisper
- `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW`: `source/en.srt` and whisper

## Not in subtitles (3)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 16** · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 23:53 · witness: whisper

> Otherwise it stops when I look at it, but again it comes. That I think, the air also has got ego now. (Shri Mataji blowing into microphone) Alright, thank you very much.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Otherwise it stops when I look at it, but again it comes. That I think, the air also has got ego now. (Shri Mataji blowing into microphone) Alright, thank you very much.
    video: Viratagana-Puja-Los-Angeles-USA-DP-RAW
    reason: ''
```

</details>

**Line 17** · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 25:03 · witness: whisper

> For example, Abraham Lincoln gave a very great idealistic idea

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: For example, Abraham Lincoln gave a very great idealistic idea
    video: Viratagana-Puja-Los-Angeles-USA-DP-RAW
    reason: ''
```

</details>

**Line 16** · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 23:06 · witness: whisper

> Otherwise it stops when I look at it, but again it comes. That I think, the air also has got ego now. (Shri Mataji blowing into microphone) Alright, thank you very much.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Otherwise it stops when I look at it, but again it comes. That I think, the air also has got ego now. (Shri Mataji blowing into microphone) Alright, thank you very much.
    video: Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (17) — listed only, does not decide the verdict</summary>

- line 8 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 1:13 · is Shri -> is the Shri
- line 8 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 1:13 · centre -> center
- line 8 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 1:43 · centre -> center
- line 8 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 1:48 · centre -> center
- line 19 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 29:41 · She -> “You
- line 20 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 30:35 · alright, -> all right,
- line 21 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 31:25 · doing puja, puja. -> doing puja.
- line 25 · `Viratagana-Puja-Los-Angeles-USA-DP-RAW` at 39:33 · arms, you see”. (Laughter) Then -> arms”. Then
- line 8 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 0:26 · is Shri -> is the Shri
- line 8 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 0:26 · centre -> center
- line 8 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 0:56 · centre -> center
- line 8 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 1:02 · centre -> center
- line 13 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 14:15 · blessings -> blessing
- line 19 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 28:54 · She -> “You
- line 21 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 30:39 · doing puja, puja. -> doing puja.
- line 25 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 38:46 · arms, you see”. (Laughter) Then -> arms”. Then
- line 34 · `Viratagana-Puja-Talk-Los-Angeles-USA-DP-RAW` at 48:22 · have -> are

</details>
