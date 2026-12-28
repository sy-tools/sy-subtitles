# EN source check: 1984-05-05_Maha-Sahasrara-Puja-The-Start-of-a-New-Era

**attention** — 3 findings need a person: 2 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Mahasahasrara-Puja`: `source/en.srt` and whisper
- `Mahasahastrara-Puja`: `source/en.srt` and whisper

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 19** · `Mahasahasrara-Puja` at 23:35 · witness: srt+whisper

> fulfill the desires of His bhaktas. The job of an Avatara is such that He has to fulfill

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: fulfill the desires of His bhaktas. The job of an Avatara is such that He has to fulfill
    video: Mahasahasrara-Puja
    reason: ''
```

</details>

**Near line 19** · `Mahasahastrara-Puja` at 19:35 · witness: srt+whisper

> fulfill the desires of His bhaktas. The job of an Avatara is such that He has to fulfill

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: fulfill the desires of His bhaktas. The job of an Avatara is such that He has to fulfill
    video: Mahasahastrara-Puja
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

**Lines 45–47** · `Mahasahasrara-Puja` at 55:40 · witness: whisper

> Today what are you going to do Gavin? Sahasrara puja. It’s complete silence. Make the hole so big that there cannot be any ego left there! Now let’s start the puja. Who will do the puja here?

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Today what are you going to do Gavin? Sahasrara puja. It’s complete silence. Make the hole so big that there cannot be any ego left there! Now let’s start the puja. Who will do the puja here?
    video: Mahasahasrara-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (42) — listed only, does not decide the verdict</summary>

- line 8 · `Mahasahasrara-Puja` at 6:28 · fontanelle -> fontanel
- line 8 · `Mahasahasrara-Puja` at 7:15 · centres, -> centers,
- line 9 · `Mahasahasrara-Puja` at 8:11 · colours -> colors
- line 9 · `Mahasahasrara-Puja` at 9:23 · placement, -> replacement,
- line 9 · `Mahasahasrara-Puja` at 9:27 · centre -> center
- line 13 · `Mahasahasrara-Puja` at 13:04 · is -> it’s
- line 15 · `Mahasahasrara-Puja` at 17:30 · fontanelle -> fontanel
- line 16 · `Mahasahasrara-Puja` at 18:24 · Realisation -> realization
- line 18 · `Mahasahasrara-Puja` at 21:22 · Realisation, -> realization,
- line 18 · `Mahasahasrara-Puja` at 22:30 · favours -> favors
- line 22 · `Mahasahasrara-Puja` at 26:59 · colours -> colors
- line 24 · `Mahasahasrara-Puja` at 30:10 · “Oh, -> "O
- line 24 · `Mahasahasrara-Puja` at 30:36 · unauthorised -> unauthorized
- line 25 · `Mahasahasrara-Puja` at 32:38 · unauthorised -> unauthorized
- line 26 · `Mahasahasrara-Puja` at 34:01 · centres, -> centers,
- line 26 · `Mahasahasrara-Puja` at 34:58 · behaviour -> behavior
- line 36 · `Mahasahasrara-Puja` at 45:29 · know, the only -> know; only
- line 40 · `Mahasahasrara-Puja` at 48:43 · say, -> see,
- line 42 · `Mahasahasrara-Puja` at 51:43 · labour -> labor
- line 43 · `Mahasahasrara-Puja` at 53:28 · is, is -> is what is
- line 8 · `Mahasahastrara-Puja` at 2:28 · fontanelle -> fontanel
- line 8 · `Mahasahastrara-Puja` at 3:16 · centres, -> centers,
- line 9 · `Mahasahastrara-Puja` at 5:24 · placement, -> replacement,
- line 9 · `Mahasahastrara-Puja` at 5:28 · centre -> center
- line 9 · `Mahasahastrara-Puja` at 5:35 · fontanelle -> fontanel
- line 13 · `Mahasahastrara-Puja` at 9:05 · is -> it’s
- line 15 · `Mahasahastrara-Puja` at 13:11 · fontanelle -> fontanel
- line 15 · `Mahasahastrara-Puja` at 13:31 · fontanelle -> fontanel
- line 16 · `Mahasahastrara-Puja` at 14:25 · Realisation -> realization
- line 18 · `Mahasahastrara-Puja` at 17:23 · Realisation, -> realization,
- line 18 · `Mahasahastrara-Puja` at 18:31 · favours -> favors
- line 20 · `Mahasahastrara-Puja` at 21:14 · for, the ashrams -> for, ashrams
- line 22 · `Mahasahastrara-Puja` at 22:59 · colours -> colors
- line 24 · `Mahasahastrara-Puja` at 26:11 · “Oh, -> "O
- line 24 · `Mahasahastrara-Puja` at 26:37 · unauthorised -> unauthorized
- line 25 · `Mahasahastrara-Puja` at 28:39 · unauthorised -> unauthorized
- line 26 · `Mahasahastrara-Puja` at 30:59 · behaviour -> behavior
- line 27 · `Mahasahastrara-Puja` at 31:15 · is -> he’s
- line 31 · `Mahasahastrara-Puja` at 35:36 · in English -> in the English
- line 36 · `Mahasahastrara-Puja` at 41:30 · know, the only -> know; only
- line 40 · `Mahasahastrara-Puja` at 44:44 · say, -> see,
- line 42 · `Mahasahastrara-Puja` at 47:59 · yogi. Whatever -> yogi. Any – whatever

</details>
