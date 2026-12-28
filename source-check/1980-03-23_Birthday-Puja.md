# EN source check: 1980-03-23_Birthday-Puja

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Birthday-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 29** · looked for in `Birthday-Puja` at 31:19 · witness: srt

> more letters than anybody, anyone of you can write, and despite the fact that I’m so busy. You know how busy I keep. Despite that, I write letters. But I have seen that English Sahaja Yogis have no…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: more letters than anybody, anyone of you can write, and despite the fact that I’m so busy. You know how busy I keep. Despite that, I write letters. But I have seen that English Sahaja Yogis have no…
    reason: ''
```

</details>

<details>
<summary>Wording (6) — listed only, does not decide the verdict</summary>

- line 7 · `Birthday-Puja` at 1:05 · gratitude. Expression -> gratitude. The expression
- line 11 · `Birthday-Puja` at 7:40 · super-ego -> superego
- line 12 · `Birthday-Puja` at 9:10 · You will -> You'll
- line 14 · `Birthday-Puja` at 9:56 · 99.9% of people, -> 99.9% people,
- line 20 · `Birthday-Puja` at 18:21 · non-sensical -> nonsensical
- line 39 · `Birthday-Puja` at 42:36 · do. But -> do it. But

</details>
