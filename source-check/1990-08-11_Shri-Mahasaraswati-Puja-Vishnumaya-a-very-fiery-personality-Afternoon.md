# EN source check: 1990-08-11_Shri-Mahasaraswati-Puja-Vishnumaya-a-very-fiery-personality-Afternoon

**attention** — 2 findings need a person: 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Saraswati-Puja-P1`: `source/en.srt` and whisper
- `Saraswati-Puja-Talk`: `source/en.srt` and whisper

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 50** · `Saraswati-Puja-P1` at 45:16 · witness: whisper

> and that of course for the pujas to wear nice saris and nice dresses,

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: and that of course for the pujas to wear nice saris and nice dresses,
    video: Saraswati-Puja-P1
    reason: ''
```

</details>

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
<summary>Wording (3) — listed only, does not decide the verdict</summary>

- line 27 · `Saraswati-Puja-P1` at 28:37 · learnt. I mean, I -> learnt. I
- line 47 · `Saraswati-Puja-P1` at 40:14 · here -> hear
- line 56 · `Saraswati-Puja-P1` at 49:15 · you all. -> you.

</details>
