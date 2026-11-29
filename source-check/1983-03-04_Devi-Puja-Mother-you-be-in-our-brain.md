# EN source check: 1983-03-04_Devi-Puja-Mother-you-be-in-our-brain

**attention** — 3 findings need a person: 2 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Puja`: `source/en.srt` and whisper
- `Devi-Puja-Talk-Mother-you-be-in-our-brain`: `source/en.srt` and whisper

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 31** · `Puja` at 15:46 · witness: srt+whisper

> She’s not well, give her some soothing things.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: She’s not well, give her some soothing things.
    video: Puja
    reason: ''
```

</details>

**Near line 31** · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 15:46 · witness: srt+whisper

> She’s not well, give her some soothing things.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: She’s not well, give her some soothing things.
    video: Devi-Puja-Talk-Mother-you-be-in-our-brain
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

**Lines 57–73** · `Puja` at 33:17 · witness: whisper

> So now what should we do? Now what is the theme as you asked me? Now, I don’t know what is this. (laughter and Mother smiles) You see, by washing my feet, what you are doing is that you are…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So now what should we do? Now what is the theme as you asked me? Now, I don’t know what is this. (laughter and Mother smiles) You see, by washing my feet, what you are doing is that you are…
    video: Puja
    reason: ''
```

</details>

<details>
<summary>Wording (34) — listed only, does not decide the verdict</summary>

- line 8 · `Puja` at 1:00 · realised-soul -> realized
- line 9 · `Puja` at 1:37 · Sahaj -> Sahaja
- line 16 · `Puja` at 6:26 · Sahaj -> Sahaja
- line 16 · `Puja` at 6:36 · becomes -> become
- line 16 · `Puja` at 7:36 · Sahaj -> Sahaja
- line 18 · `Puja` at 8:37 · it -> you see,
- line 19 · `Puja` at 9:14 · I am -> I’m
- line 22 · `Puja` at 10:21 · centres -> centers
- line 27 · `Puja` at 12:51 · Sahaj -> Sahaja
- line 36 · `Puja` at 18:32 · programme -> program
- line 37 · `Puja` at 20:52 · the -> a
- line 37 · `Puja` at 21:31 · colour -> color
- line 37 · `Puja` at 21:36 · I have -> I’ve
- line 39 · `Puja` at 23:42 · They are -> they’re
- line 39 · `Puja` at 23:53 · Realisation -> realization
- line 43 · `Puja` at 25:57 · Creation. -> creatures.
- line 49 · `Puja` at 29:04 · and you will -> you’ll
- line 51 · `Puja` at 29:57 · supposing say, -> suppose, “It’s
- line 55 · `Puja` at 32:23 · try -> tried
- line 9 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 1:37 · Sahaj -> Sahaja
- line 11 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 3:00 · Sahaj -> Sahaja
- line 16 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 6:26 · Sahaj -> Sahaja
- line 16 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 7:31 · the -> a
- line 16 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 7:36 · Sahaj -> Sahaja
- line 19 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 9:06 · He -> it
- line 21 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 9:35 · your Self -> yourself
- line 23 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 10:39 · this thing.” -> wisdom."
- line 25 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 11:35 · you will -> you’re
- line 27 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 12:51 · Sahaj -> Sahaja
- line 36 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 18:32 · programme -> program
- line 39 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 23:42 · They are -> they’re
- line 39 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 23:53 · Realisation -> realization
- line 49 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 29:04 · and you will -> you’ll
- line 55 · `Devi-Puja-Talk-Mother-you-be-in-our-brain` at 32:23 · try -> tried

</details>
