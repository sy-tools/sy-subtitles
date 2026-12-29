# EN source check: 1983-09-18_Shri-Krishna-Puja-He-has-to-be-prasanna

**attention** — 1 finding needs a person: 1 not in transcript.

## Sources read

- `transcript_en.txt`
- `Krishna-Puja-Talk`: `source/en.srt` and whisper
- `Krishna-Puja`: `source/en.srt` and whisper

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 8** · `Krishna-Puja` at 0:09 · witness: srt+whisper

> Beautiful! So beautiful it is! Wow, it’s so nice. How are you? May God bless you all. May God bless you. So… Hello! Actually it was to start at eleven because my watch was one hour before. Poor…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Beautiful! So beautiful it is! Wow, it’s so nice. How are you? May God bless you all. May God bless you. So… Hello! Actually it was to start at eleven because my watch was one hour before. Poor…
    video: Krishna-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (1) — listed only, does not decide the verdict</summary>

- line 26 · `Krishna-Puja` at 15:13 · our head (Shri Mataji tilts back Her head), and -> our head,

</details>
