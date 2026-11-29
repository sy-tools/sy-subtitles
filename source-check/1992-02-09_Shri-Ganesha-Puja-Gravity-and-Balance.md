# EN source check: 1992-02-09_Shri-Ganesha-Puja-Gravity-and-Balance

**attention** — 1 finding needs a person: 1 not in transcript.

## Sources read

- `transcript_en.txt`
- `Ganesha-Puja-Talk`: `source/en.srt` and whisper

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 25** · `Ganesha-Puja-Talk` at 13:23 · witness: srt+whisper

> that in the Old Testament it is written that...

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: that in the Old Testament it is written that...
    video: Ganesha-Puja-Talk
    reason: ''
```

</details>

<details>
<summary>Wording (1) — listed only, does not decide the verdict</summary>

- line 51 · `Ganesha-Puja-Talk` at 31:20 · [to] -> on

</details>
