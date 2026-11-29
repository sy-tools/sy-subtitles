# EN source check: 1993-10-24_10th-Day-of-Navaratri-Reintrospect-Yourself

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Navaratri-Puja-Cabella-Italy-DP-RAW`: `source/en.srt` and whisper
- `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 21** · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 43:39 · witness: whisper

> All this you know now, many things you know!

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: All this you know now, many things you know!
    video: Navaratri-Puja-Cabella-Italy-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (90) — listed only, does not decide the verdict</summary>

- line 7 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 5:33 · destruction’s -> destruction
- line 8 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 6:59 · judgement -> judgment
- line 10 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 8:55 · is -> it's
- line 10 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 9:23 · alright, -> right,
- line 10 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 9:45 · your self. -> yourself.
- line 11 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 11:24 · Spirit, -> spirits,
- line 11 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 11:49 · alright. -> all right.
- line 12 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 14:48 · Guru’s -> gurus
- line 12 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 15:25 · these -> this
- line 12 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 15:43 · Realisation, -> Realization.
- line 12 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 17:02 · alright, -> all right
- line 12 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 18:15 · realised -> realized
- line 13 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 23:25 · realisation -> Realization
- line 14 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 25:14 · burned. -> burnt.
- line 14 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 25:34 · realisation -> Realization,
- line 15 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 27:34 · Realisation -> Realization
- line 15 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 28:18 · women -> woman
- line 16 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 28:57 · them. -> this.
- line 16 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 29:11 · straightforward -> straight forward
- line 17 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 30:08 · Self-realisation. -> Self-Realization.
- line 17 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 31:36 · organisers, -> organizers,
- line 17 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 33:36 · what -> as
- line 18 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 35:59 · LA -> L.A.,
- line 18 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 37:32 · of -> a
- line 19 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 39:00 · your Self, -> yourself,
- line 20 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 39:39 · you -> we
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 41:13 · “Alright, -> All right,
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 42:32 · there’s -> There is
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 42:32 · an -> a
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 42:32 · anything. “Alright, -> it. All right,
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 43:07 · I’m -> I am
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 43:18 · I’m -> I am
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 43:18 · Realisation, -> Realization.
- line 21 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 45:01 · realise -> realize
- line 22 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 47:12 · an -> a
- line 22 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 50:30 · He’s -> He is
- line 23 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 51:14 · the -> a
- line 23 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 51:26 · is -> it's
- line 24 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 53:30 · look -> looks
- line 24 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 54:34 · me. -> that.
- line 24 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 54:38 · “Alright, -> "All right,
- line 24 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 58:43 · judgement (laughing) -> judgment
- line 25 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 59:32 · he’ll -> He will
- line 25 · `Navaratri-Puja-Cabella-Italy-DP-RAW` at 1:00:42 · It is -> It's
- line 7 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 2:36 · destruction’s -> destruction
- line 7 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 3:14 · it’s -> Is
- line 8 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 4:02 · judgement -> judgment
- line 10 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 6:27 · alright, -> right,
- line 10 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 6:48 · your self. -> yourself.
- line 11 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 8:28 · Spirit, -> spirits,
- line 11 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 11:00 · realisation, -> Realization
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 12:14 · Realisation. -> Realization.
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 12:29 · these -> this
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 12:29 · times. -> time.
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 12:46 · Realisation, -> Realization.
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 14:11 · you -> we
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 14:21 · “Alright, -> "All right,
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 15:06 · I’ve -> I have
- line 12 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 15:19 · realised -> realized
- line 13 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 20:08 · centres. -> centers."
- line 13 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 20:29 · realisation -> Realization
- line 14 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 22:38 · realisation -> Realization,
- line 15 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 24:37 · Realisation -> Realization
- line 15 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 25:22 · women -> woman
- line 16 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 26:15 · straightforward -> straight forward
- line 17 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 27:12 · Self-realisation. -> Self-Realization.
- line 17 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 28:40 · organisers, -> organizers,
- line 17 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 31:19 · I’m -> I am
- line 18 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 32:50 · a -> the
- line 18 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 32:50 · for -> of
- line 18 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 32:53 · alright -> all right
- line 19 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 36:04 · your Self, -> yourself,
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 38:17 · “Alright, -> All right,
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 39:36 · an -> a
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 39:36 · anything. “Alright, -> it. All right,
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 40:11 · I’m -> I am
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 40:22 · Realisation, -> Realization.
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 40:45 · it is -> it's
- line 21 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 42:05 · realise -> realize
- line 22 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 45:05 · judgement -> judgment
- line 22 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 45:08 · judgement -> judgment
- line 22 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 46:07 · I am -> I'm
- line 23 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 47:57 · alright. -> all right.
- line 23 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 48:18 · the -> a
- line 24 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 50:34 · look -> looks
- line 24 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 51:42 · “Alright, -> "All right,
- line 24 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 54:08 · he’s -> he is
- line 24 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 55:47 · judgement (laughing) -> judgment
- line 25 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 56:36 · he’ll -> He will
- line 25 · `Navaratri-Puja-Talk-Cabella-Italy-DP-RAW` at 57:46 · It is -> It's

</details>
