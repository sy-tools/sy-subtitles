# EN source check: 2000-07-02_Adi-Shakti-Puja-Women-Emotional-Intelligence

**attention** — 3 findings need a person: 3 not in transcript.

## Sources read

- `transcript_en.txt`
- `Adi-Shakti-Puja`: `source/en.srt` and whisper
- `Adi-Shakti-Puja-Talk-Emotional-Intelligence`: `source/en.srt` and whisper

## Not in transcript (3)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 22** · `Adi-Shakti-Puja` at 34:07 · witness: srt+whisper

> Cash has been given so cash they will...

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Cash has been given so cash they will...
    video: Adi-Shakti-Puja
    reason: ''
```

</details>

**Near line 22** · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 29:20 · witness: srt+whisper

> Cash has been given so cash they will...

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Cash has been given so cash they will...
    video: Adi-Shakti-Puja-Talk-Emotional-Intelligence
    reason: ''
```

</details>

**Near line 27** · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 37:32 · witness: srt+whisper

> Thank you very much. May God bless you!

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Thank you very much. May God bless you!
    video: Adi-Shakti-Puja-Talk-Emotional-Intelligence
    reason: ''
```

</details>

<details>
<summary>Wording (12) — listed only, does not decide the verdict</summary>

- line 8 · `Adi-Shakti-Puja` at 10:17 · earnest truth, the -> earnest, the
- line 15 · `Adi-Shakti-Puja` at 21:11 · You see, the -> This is a
- line 15 · `Adi-Shakti-Puja` at 21:11 · point on -> point, I think on
- line 18 · `Adi-Shakti-Puja` at 26:20 · now, -> how,
- line 20 · `Adi-Shakti-Puja` at 30:34 · source -> force
- line 22 · `Adi-Shakti-Puja` at 34:32 · are not attached, -> are attached,
- line 8 · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 5:30 · earnest truth, the -> earnest, the
- line 15 · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 16:23 · You see, the -> This is a
- line 15 · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 16:23 · point on -> point, I think on
- line 18 · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 21:33 · now, -> how,
- line 20 · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 25:23 · It is -> It's
- line 22 · `Adi-Shakti-Puja-Talk-Emotional-Intelligence` at 29:44 · are not attached, -> are attached,

</details>
