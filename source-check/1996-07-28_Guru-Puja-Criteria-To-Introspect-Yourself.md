# EN source check: 1996-07-28_Guru-Puja-Criteria-To-Introspect-Yourself

**attention** — 2 findings need a person: 2 not in transcript.

## Sources read

- `transcript_en.txt`
- `Guru-Puja-Talk-Criteria-To-Introspect-Yourself`: `source/en.srt` and whisper
- `Guru-Puja`: `source/en.srt` and whisper
- `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere`: `source/en.srt` and whisper

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 53** · `Guru-Puja` at 56:42 · witness: srt+whisper

> Is there warm water for...? Guido: All the children from five to twelve years old. I bambini dai cinque ai dodici anni. Les enfants entre cinq and douze ans. Yogini (in Russian): All the children…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: 'Is there warm water for...? Guido: All the children from five to twelve years old. I bambini dai cinque ai dodici anni. Les enfants entre cinq and douze ans. Yogini (in Russian): All the children…'
    video: Guru-Puja
    reason: ''
```

</details>

**Near line 62** · `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere` at 3:50 · witness: srt+whisper

> Bolo Shri Adi Guru Mata Shri Nirmala Devi ki! Yogis: Jai!

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: 'Bolo Shri Adi Guru Mata Shri Nirmala Devi ki! Yogis: Jai!'
    video: Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere
    reason: ''
```

</details>

<details>
<summary>Wording (55) — listed only, does not decide the verdict</summary>

- line 7 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 2:59 · the -> these
- line 15 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 12:09 · to something, -> to do something,
- line 15 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 12:18 · around you, you -> around, you
- line 21 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 16:52 · say that they -> say they
- line 22 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 17:45 · bear the people -> bear people
- line 22 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 19:23 · love. -> love. The
- line 27 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 22:57 · still very -> still some very
- line 32 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 28:32 · what your -> what are your
- line 33 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 29:36 · Ganesha and not -> Ganesha, not
- line 34 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 30:25 · all imaginary. -> all, all imaginary.
- line 34 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 30:29 · make -> makes
- line 34 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 30:35 · some -> somebody
- line 34 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 30:41 · he will -> he'll
- line 35 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 31:50 · reason, the reason -> reason? Reason
- line 35 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 32:03 · the -> you see,
- line 38 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 35:24 · introspecting. -> introspective.
- line 39 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 36:26 · 2,000 -> 2000
- line 39 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 36:26 · 2,000 -> 2000
- line 39 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 36:42 · 2,000 -> 2000
- line 44 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 40:28 · in -> into
- line 47 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 43:00 · something and they’ll -> something, they’ll
- line 50 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 47:08 · it is -> it's
- line 51 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 48:43 · desire. -> desires.
- line 51 · `Guru-Puja-Talk-Criteria-To-Introspect-Yourself` at 48:56 · others -> other's
- line 7 · `Guru-Puja` at 9:20 · the -> these
- line 15 · `Guru-Puja` at 18:29 · to something, -> to do something,
- line 15 · `Guru-Puja` at 18:39 · around you, you -> around, you
- line 21 · `Guru-Puja` at 23:13 · say that they -> say they
- line 22 · `Guru-Puja` at 24:06 · bear the people -> bear people
- line 22 · `Guru-Puja` at 25:44 · love. -> love. The
- line 27 · `Guru-Puja` at 29:17 · still very -> still some very
- line 28 · `Guru-Puja` at 31:10 · you will -> you'll
- line 31 · `Guru-Puja` at 33:40 · your Self. -> yourself.
- line 31 · `Guru-Puja` at 33:53 · “I’ve -> “I have
- line 32 · `Guru-Puja` at 34:34 · mis-identifications -> misidentifications
- line 35 · `Guru-Puja` at 38:11 · reason, the reason -> reason? Reason
- line 35 · `Guru-Puja` at 38:23 · it is -> it's
- line 35 · `Guru-Puja` at 38:23 · the -> you see,
- line 38 · `Guru-Puja` at 41:44 · introspecting. -> introspective.
- line 39 · `Guru-Puja` at 43:02 · 2,000 -> 2000
- line 39 · `Guru-Puja` at 43:08 · all sitting -> all were sitting
- line 39 · `Guru-Puja` at 43:20 · “Mother, it’s so -> “Mother, so
- line 44 · `Guru-Puja` at 46:49 · in -> into
- line 47 · `Guru-Puja` at 49:20 · something and they’ll -> something, they’ll
- line 50 · `Guru-Puja` at 53:28 · it is -> it's
- line 51 · `Guru-Puja` at 55:03 · desire. -> desires.
- line 51 · `Guru-Puja` at 55:16 · others -> other's
- line 59 · `Guru-Puja` at 3:08:06 · Sahaj -> Sahaja
- line 60 · `Guru-Puja` at 3:08:44 · Sahaj -> Sahaja
- line 61 · `Guru-Puja` at 3:08:57 · Sahaj -> Sahaja
- line 56 · `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere` at 0:48 · all only to -> all to
- line 57 · `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere` at 1:41 · Sahaj -> Sahaja
- line 59 · `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere` at 2:25 · Sahaj -> Sahaja
- line 60 · `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere` at 3:03 · Sahaj -> Sahaja
- line 61 · `Talk-after-Guru-Puja-Spread-Sahaja-Yoga-Everywhere` at 3:15 · Sahaj -> Sahaja

</details>
