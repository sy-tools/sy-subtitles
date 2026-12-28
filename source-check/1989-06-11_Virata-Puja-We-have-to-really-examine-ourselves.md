# EN source check: 1989-06-11_Virata-Puja-We-have-to-really-examine-ourselves

**attention** — 2 findings need a person: 1 not in video, 1 order.

## Sources read

- `transcript_en.txt`
- `Virata-Puja-CAM-2-New-York-USA-DP-RAW`: `source/en.srt` and whisper
- `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW`: `source/en.srt` and whisper
- `Virata-Puja-Talk`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 97–316** · looked for in `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 1:02:15 · witness: srt

> Those who are leaders of the centers can come up from different countries – different places. Who has taught you to make the sari…? Leslie? There’s a Maharashtrian lady here, call her. It’s such a…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Those who are leaders of the centers can come up from different countries – different places. Who has taught you to make the sari…? Leslie? There’s a Maharashtrian lady here, call her. It’s such a…
    reason: ''
```

</details>

## Order (1)

The transcript's order differs from the order spoken.

Ways out:

- The transcript is wrong: correct the order in `transcript_en.txt`. Where a finding says the passage is written again, one of the two copies goes.

**Line 51** · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 39:00 · witness: srt

> spoken away from its place: like this how to avoid work, you see, labor saving.

<details>
<summary>Wording (50) — listed only, does not decide the verdict</summary>

- line 9 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 8:38 · Virata -> Virat
- line 10 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 8:46 · Virata -> Virat
- line 10 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 9:02 · Virata, -> Virat,
- line 26 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 19:32 · following in a -> following a
- line 29 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 22:54 · I’m -> I am
- line 30 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 23:10 · I’m -> I am
- line 34 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 26:10 · I’m -> I am
- line 34 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 27:23 · important. But the -> important. The
- line 48 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 36:27 · things, you see -> things, see,
- line 52 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 39:08 · there.” “But baba, -> there." "Baba,
- line 52 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 39:37 · that. So. From -> that. From
- line 53 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 40:15 · in? -> it?
- line 63 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 48:43 · thing, eh? Because -> thing because
- line 73 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 53:03 · I’m -> I am
- line 91 · `Virata-Puja-CAM-2-New-York-USA-DP-RAW` at 59:50 · In normal -> Normal
- line 9 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 1:38 · Virata -> Virat
- line 10 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 1:46 · Virata -> Virat
- line 10 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 2:02 · Virata, -> Virat,
- line 26 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 12:32 · following in a -> following a
- line 29 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 15:54 · I’m -> I am
- line 33 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 18:33 · We -> you
- line 34 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 19:10 · I’m -> I am
- line 34 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 19:28 · every one -> everyone
- line 34 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 20:10 · I’m -> I am
- line 50 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 31:23 · think, think too -> think too
- line 50 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 31:35 · this, this – filed -> this - filed
- line 52 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 32:08 · there.” “But baba, -> there." "Baba,
- line 53 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 33:15 · much? You can’t -> much? Can't
- line 53 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 33:15 · in? -> it?
- line 55 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 34:31 · I’m -> I am
- line 63 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 41:43 · thing, eh? Because -> thing because
- line 73 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 46:01 · with paper -> with your paper
- line 73 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 46:03 · I’m -> I am
- line 91 · `Virata-Puja-Talk-CAM-2-New-York-USA-DP-RAW` at 52:50 · In normal -> Normal
- line 9 · `Virata-Puja-Talk` at 1:44 · Virata -> Virat
- line 10 · `Virata-Puja-Talk` at 1:53 · Virata -> Virat
- line 10 · `Virata-Puja-Talk` at 1:59 · is -> It's
- line 10 · `Virata-Puja-Talk` at 2:08 · Virata, -> Virat,
- line 29 · `Virata-Puja-Talk` at 16:00 · I’m -> I am
- line 30 · `Virata-Puja-Talk` at 16:16 · I’m -> I am
- line 34 · `Virata-Puja-Talk` at 19:34 · every one -> everyone
- line 34 · `Virata-Puja-Talk` at 20:17 · I’m -> I am
- line 43 · `Virata-Puja-Talk` at 26:14 · Colombia, -> Columbia,
- line 48 · `Virata-Puja-Talk` at 29:34 · things, you see -> things, see,
- line 50 · `Virata-Puja-Talk` at 31:29 · think, think too -> think too
- line 52 · `Virata-Puja-Talk` at 32:44 · that. So. From -> that. From
- line 53 · `Virata-Puja-Talk` at 33:22 · much? You can’t -> much? Can't
- line 55 · `Virata-Puja-Talk` at 34:48 · I’m -> I am
- line 63 · `Virata-Puja-Talk` at 41:49 · thing, eh? Because -> thing because
- line 83 · `Virata-Puja-Talk` at 49:28 · there’s -> it's

</details>
