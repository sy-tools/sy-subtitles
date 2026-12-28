# EN source check: 1983-11-05_Eve-of-Diwali-Puja-Talk-to-Sahaja-Yogis-Money-Sleep-Bhoots-Lethargy

**attention** — 4 findings need a person: 2 not in video, 2 not in transcript.

## Sources read

- `transcript_en.txt`
- `Talk-To-Sahaja-Yogis`: `source/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 6** · looked for in `Talk-To-Sahaja-Yogis` at 0:25 · witness: srt+whisper

> Talk in ashram, Bonfire Night with Mother at Diwali. Surbiton (UK), 5 November 1983.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Talk in ashram, Bonfire Night with Mother at Diwali. Surbiton (UK), 5 November 1983.
    reason: ''
```

</details>

**Lines 76–86** · looked for in `Talk-To-Sahaja-Yogis` at 1:09:43 · witness: srt+whisper

> So, I am told you are going to give Me some music program today. So why not go downstairs, it’s a bigger room. Have you cleared it out that bigger room? Downstairs. People also can sit on the…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: So, I am told you are going to give Me some music program today. So why not go downstairs, it’s a bigger room. Have you cleared it out that bigger room? Downstairs. People also can sit on the…
    reason: ''
```

</details>

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 15** · `Talk-To-Sahaja-Yogis` at 9:11 · witness: srt+whisper

> I hope you have not talked about, have you? All right.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: I hope you have not talked about, have you? All right.
    video: Talk-To-Sahaja-Yogis
    reason: ''
```

</details>

**Near line 37** · `Talk-To-Sahaja-Yogis` at 32:19 · witness: srt+whisper

> What is our job? Is to give realizations to others, spread Sahaja Yoga, keep ourselves pure,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: What is our job? Is to give realizations to others, spread Sahaja Yoga, keep ourselves pure,
    video: Talk-To-Sahaja-Yogis
    reason: ''
```

</details>

<details>
<summary>Wording (9) — listed only, does not decide the verdict</summary>

- line 7 · `Talk-To-Sahaja-Yogis` at 1:20 · was bit -> was a bit
- line 14 · `Talk-To-Sahaja-Yogis` at 7:59 · all right, -> alright,
- line 15 · `Talk-To-Sahaja-Yogis` at 8:54 · thing I -> thing that I
- line 19 · `Talk-To-Sahaja-Yogis` at 11:54 · he a got -> he got
- line 20 · `Talk-To-Sahaja-Yogis` at 12:59 · were -> are
- line 21 · `Talk-To-Sahaja-Yogis` at 13:45 · O’ -> said,"Oh
- line 23 · `Talk-To-Sahaja-Yogis` at 16:27 · letter that my -> letter, "my
- line 27 · `Talk-To-Sahaja-Yogis` at 21:18 · am marathon -> am a marathon
- line 58 · `Talk-To-Sahaja-Yogis` at 51:04 · there -> down,

</details>
