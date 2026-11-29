# EN source check: 1999-05-09_Sahasrara-Puja-Our-Awareness-has-to-become-Paramchaitanya

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Sahasrara-Puja-Cabella-Italy-DP-RAW`: `source/en.srt` and whisper
- `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 54–63** · looked for in `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 47:52 · witness: srt

> All the children from five to ten years. Tutti i bambini da cinque a dieci anni. Ganesh Sthuti, Sanskrit page 11. Yogi: Hindi 63. Seven ladies from the hosting countries to come to the puja, please.…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'All the children from five to ten years. Tutti i bambini da cinque a dieci anni. Ganesh Sthuti, Sanskrit page 11. Yogi: Hindi 63. Seven ladies from the hosting countries to come to the puja, please.…'
    reason: ''
```

</details>

<details>
<summary>Wording (14) — listed only, does not decide the verdict</summary>

- line 32 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 31:06 · It’s -> Is
- line 37 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 35:29 · Sahaj -> Sahaja
- line 37 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 35:35 · Sahaj -> Sahaja
- line 37 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 35:44 · Sahaj -> Sahaja
- line 38 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 36:10 · ourselves -> yourself
- line 40 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 38:41 · it’s -> is
- line 43 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 41:32 · you will -> you’ll
- line 44 · `Sahasrara-Puja-Cabella-Italy-DP-RAW` at 43:14 · Sahaj -> Sahaja
- line 37 · `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW` at 27:12 · Sahaj -> Sahaja
- line 37 · `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW` at 27:18 · Sahaj -> Sahaja
- line 37 · `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW` at 27:27 · Sahaj -> Sahaja
- line 38 · `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW` at 27:53 · ourselves -> yourself
- line 43 · `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW` at 33:26 · you will -> you’ll
- line 44 · `Sahasrara-Puja-Talk-Cabella-Italy-DP-RAW` at 34:57 · Sahaj -> Sahaja

</details>
