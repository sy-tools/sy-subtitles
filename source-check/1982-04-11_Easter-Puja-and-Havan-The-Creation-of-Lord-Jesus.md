# EN source check: 1982-04-11_Easter-Puja-and-Havan-The-Creation-of-Lord-Jesus

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Easter-Puja-London-DP-RAW`: `final/en.srt` and whisper
- `Easter-Puja-Talk-London-DP-RAW`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 814** · looked for in `Easter-Puja-London-DP-RAW` at 3:03:49 · witness: srt+whisper

> Ask the Agni itself, one hand towards that, one hand towards me.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Ask the Agni itself, one hand towards that, one hand towards me.
    reason: ''
```

</details>

<details>
<summary>Wording (13) — listed only, does not decide the verdict</summary>

- line 9 · `Easter-Puja-London-DP-RAW` at 2:06 · it’s -> is
- line 9 · `Easter-Puja-London-DP-RAW` at 2:35 · offerings. So, -> a friend. The
- line 18 · `Easter-Puja-London-DP-RAW` at 10:13 · It was -> Was
- line 41 · `Easter-Puja-London-DP-RAW` at 31:11 · circumscribe -> circumcise
- line 43 · `Easter-Puja-London-DP-RAW` at 32:23 · moulded. -> molded.
- line 570 · `Easter-Puja-London-DP-RAW` at 2:40:46 · alright. -> also.
- line 9 · `Easter-Puja-Talk-London-DP-RAW` at 2:06 · it’s -> is
- line 9 · `Easter-Puja-Talk-London-DP-RAW` at 2:35 · offerings. So, -> a friend. The
- line 18 · `Easter-Puja-Talk-London-DP-RAW` at 10:13 · It was -> Was
- line 39 · `Easter-Puja-Talk-London-DP-RAW` at 29:03 · their -> the
- line 41 · `Easter-Puja-Talk-London-DP-RAW` at 31:11 · circumscribe -> circumcise
- line 43 · `Easter-Puja-Talk-London-DP-RAW` at 32:23 · moulded. -> molded.
- line 291 · `Easter-Puja-Talk-London-DP-RAW` at 1:21:27 · the difference difference, -> the difference,

</details>
