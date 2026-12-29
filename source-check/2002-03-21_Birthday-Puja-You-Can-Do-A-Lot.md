# EN source check: 2002-03-21_Birthday-Puja-You-Can-Do-A-Lot

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `79th-Birthday-Puja-Delhi-India-DP-RAW`: `source/en.srt` and whisper
- `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 6–8** · looked for in `79th-Birthday-Puja-Delhi-India-DP-RAW` at 9:54 · witness: srt

> I have been watching the magnitude of love. How it has spread into all corners. From where to where it has reached. Upto how many people? No one knows. But I have understood its Principle. Can there…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: I have been watching the magnitude of love. How it has spread into all corners. From where to where it has reached. Upto how many people? No one knows. But I have understood its Principle. Can there…
    reason: ''
```

</details>

<details>
<summary>Wording (46) — listed only, does not decide the verdict</summary>

- line 18 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 12:04 · Realisation, -> Realization.
- line 25 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 15:09 · specially -> especially
- line 29 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 17:05 · Babur. -> Babar.
- line 31 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 18:01 · comfort to people. But -> comfort. But
- line 34 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 19:29 · gives vibrations(9.37), gives you -> gives you
- line 41 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 21:32 · Realised -> Realized
- line 41 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 21:32 · Realised -> Realized
- line 41 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 21:39 · realised -> Realized
- line 43 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 22:08 · Realisation. -> Realization.
- line 44 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 22:26 · Realised -> Realized
- line 45 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 22:29 · Realisation -> Realization
- line 45 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 22:39 · Realisation, -> Realization,
- line 48 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 23:25 · Realised -> Realized
- line 52 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 24:33 · Realisation -> Realization
- line 53 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 24:53 · it. In love -> it. Love
- line 56 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 26:05 · of pot -> of a pot
- line 59 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 27:44 · money. -> it.
- line 62 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 28:58 · you that if -> you if
- line 72 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 33:25 · Realisation -> Realization
- line 73 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 34:04 · Realisation -> Realization
- line 82 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 36:33 · Yogi[s]? -> Yogis?
- line 83 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 36:58 · attitude, you should -> attitude, should
- line 84 · `79th-Birthday-Puja-Delhi-India-DP-RAW` at 37:13 · Realised -> Realized
- line 18 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 7:10 · Realisation, -> Realization.
- line 24 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 10:06 · you -> we
- line 29 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 11:51 · Babur [Mughal emperor]. -> Babar.
- line 29 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 12:11 · Babur. -> Babar.
- line 34 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 14:35 · gives vibrations(9.37), gives you -> gives you
- line 41 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 16:38 · Realised -> Realized
- line 41 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 16:38 · Realised -> Realized
- line 41 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 16:46 · realised -> Realized
- line 43 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 17:14 · Realisation. -> Realization.
- line 44 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 17:32 · Realised -> Realized
- line 45 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 17:35 · Realisation -> Realization
- line 45 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 17:45 · Realisation, -> Realization,
- line 48 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 18:32 · Realised -> Realized
- line 52 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 19:39 · Realisation -> Realization
- line 53 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 19:59 · it. In love -> it. Love
- line 62 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 24:04 · you that if -> you if
- line 72 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 28:31 · Realisation -> Realization
- line 73 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 29:10 · Realisation -> Realization
- line 79 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 30:57 · we -> you
- line 79 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 31:00 · we -> you
- line 82 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 31:39 · Yogi[s]? -> Yogis?
- line 83 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 32:04 · attitude, you should -> attitude, should
- line 84 · `79th-Birthday-Puja-Talk-Delhi-India-DP-RAW` at 32:19 · Realised -> Realized

</details>
