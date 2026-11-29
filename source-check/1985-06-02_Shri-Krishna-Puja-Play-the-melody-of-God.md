# EN source check: 1985-06-02_Shri-Krishna-Puja-Play-the-melody-of-God

**attention** — 1 finding needs a person: 1 not in transcript.

## Sources read

- `transcript_en.txt`
- `Krishna-Puja-Talk-Play-The-Melody-Of-God`: `source/en.srt` and whisper
- `Krishna-Puja`: `source/en.srt` and whisper

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 56** · `Krishna-Puja` at 35:34 · witness: srt+whisper

> I'll have some water to drink. Can we not open the sight a little bit of this? It's too much! Also something from this side to pass a little bit here. YOGI: This now is the english version, I read…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: 'I''ll have some water to drink. Can we not open the sight a little bit of this? It''s too much! Also something from this side to pass a little bit here. YOGI: This now is the english version, I read…'
    video: Krishna-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (13) — listed only, does not decide the verdict</summary>

- line 13 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 4:01 · Lila. -> Leela.
- line 13 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 4:07 · Lila. -> Leela.
- line 20 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 10:42 · you are -> you're
- line 23 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 12:56 · give -> gives
- line 24 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 14:26 · spoiled -> spoilt
- line 34 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 23:14 · it’s -> is
- line 51 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 32:27 · You’d -> you
- line 54 · `Krishna-Puja-Talk-Play-The-Melody-Of-God` at 34:13 · Lila, -> Leela,
- line 13 · `Krishna-Puja` at 4:06 · Lila. -> Leela.
- line 23 · `Krishna-Puja` at 12:55 · give -> gives
- line 24 · `Krishna-Puja` at 14:22 · spoiled. -> spoilt.
- line 34 · `Krishna-Puja` at 23:13 · it’s -> is
- line 54 · `Krishna-Puja` at 34:12 · Lila, -> Leela,

</details>
