# EN source check: 2001-04-22_Easter-Puja-You-Cannot-Resurrect-Yourself-Without-Controlling-Agnya

**attention** — 2 findings need a person: 2 not in transcript.

## Sources read

- `transcript_en.txt`
- `Easter-Puja-Istanbul-Turkey-DP-RAW`: `source/en.srt` and whisper
- `Easter-Puja-Talk-Istanbul-Turkey-DP-RAW`: `source/en.srt` and whisper

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 38** · `Easter-Puja-Istanbul-Turkey-DP-RAW` at 35:40 · witness: srt+whisper

> Who is the child crying so much? Why is he crying? Must be something wrong. Normally children keep very quiet in my lecture.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Who is the child crying so much? Why is he crying? Must be something wrong. Normally children keep very quiet in my lecture.
    video: Easter-Puja-Istanbul-Turkey-DP-RAW
    reason: ''
```

</details>

**Near line 38** · `Easter-Puja-Talk-Istanbul-Turkey-DP-RAW` at 30:28 · witness: srt+whisper

> Who is the child crying so much? Why is he crying? Must be something wrong. Normally children keep very quiet in my lecture.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Who is the child crying so much? Why is he crying? Must be something wrong. Normally children keep very quiet in my lecture.
    video: Easter-Puja-Talk-Istanbul-Turkey-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (2) — listed only, does not decide the verdict</summary>

- line 49 · `Easter-Puja-Istanbul-Turkey-DP-RAW` at 46:37 · is a -> the
- line 49 · `Easter-Puja-Talk-Istanbul-Turkey-DP-RAW` at 41:25 · is a -> the

</details>
