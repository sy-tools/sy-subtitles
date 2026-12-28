# EN source check: 1990-08-11_Shri-Mahasaraswati-Puja-Vishnumaya-a-very-fiery-personality-Afternoon

**attention** — 2 findings need a person: 1 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Saraswati-Puja-P1`: `source/en.srt` and whisper
- `Saraswati-Puja-P3`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Saraswati-Puja-Talk`: `source/en.srt` and whisper

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 50** · `Saraswati-Puja-Talk` at 37:14 · witness: srt+whisper

> and that of course for the pujas to wear nice saris and nice dresses,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: and that of course for the pujas to wear nice saris and nice dresses,
    video: Saraswati-Puja-Talk
    reason: ''
```

</details>

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 57–63** · `Saraswati-Puja-P1` at 1:42:15 · witness: whisper

> which is pure knowledge. Now the Goddess of learning, Saraswati, has got four arms. She wears white, white cloths because is a sign of purity. She’s a virgin. Then She has in Her hand the vina, that…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: which is pure knowledge. Now the Goddess of learning, Saraswati, has got four arms. She wears white, white cloths because is a sign of purity. She’s a virgin. Then She has in Her hand the vina, that…
    video: Saraswati-Puja-P1
    reason: ''
```

</details>

<details>
<summary>Wording (26) — listed only, does not decide the verdict</summary>

- line 47 · `Saraswati-Puja-P1` at 40:14 · here -> hear
- line 12 · `Saraswati-Puja-Talk` at 6:54 · this -> these
- line 12 · `Saraswati-Puja-Talk` at 7:37 · this -> these
- line 13 · `Saraswati-Puja-Talk` at 7:48 · lighting -> lightning
- line 16 · `Saraswati-Puja-Talk` at 12:12 · Newspaper -> Newspapers
- line 18 · `Saraswati-Puja-Talk` at 14:37 · mature -> matured
- line 19 · `Saraswati-Puja-Talk` at 15:50 · this -> these
- line 20 · `Saraswati-Puja-Talk` at 16:23 · that. -> them.
- line 21 · `Saraswati-Puja-Talk` at 16:56 · settle -> settled
- line 21 · `Saraswati-Puja-Talk` at 17:25 · settle -> settled
- line 21 · `Saraswati-Puja-Talk` at 17:36 · this -> these
- line 30 · `Saraswati-Puja-Talk` at 21:46 · is -> has
- line 38 · `Saraswati-Puja-Talk` at 23:31 · call -> so-called
- line 41 · `Saraswati-Puja-Talk` at 25:46 · who -> whom
- line 41 · `Saraswati-Puja-Talk` at 25:52 · it is -> it's
- line 44 · `Saraswati-Puja-Talk` at 26:58 · become -> became
- line 44 · `Saraswati-Puja-Talk` at 27:28 · are -> have
- line 47 · `Saraswati-Puja-Talk` at 30:40 · lightening. -> lightning.
- line 47 · `Saraswati-Puja-Talk` at 30:50 · especially -> specially
- line 50 · `Saraswati-Puja-Talk` at 36:14 · their -> they have
- line 52 · `Saraswati-Puja-Talk` at 37:39 · around -> round
- line 52 · `Saraswati-Puja-Talk` at 38:17 · discover -> discovered
- line 52 · `Saraswati-Puja-Talk` at 38:21 · settle -> settled
- line 54 · `Saraswati-Puja-Talk` at 39:21 · women, -> woman,
- line 55 · `Saraswati-Puja-Talk` at 40:35 · know -> knew
- line 55 · `Saraswati-Puja-Talk` at 40:56 · happen, -> act,

</details>
