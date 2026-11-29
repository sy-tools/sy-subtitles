# EN source check: 1982-08-15_Shri-Yogeshwara-Puja-God-of-Yoga

**attention** — 6 findings need a person: 2 not in transcript, 4 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Krishna-Puja-as-Yogeshwara`: `source/en.srt` and whisper
- `Krishna-Puja-Talk-Krishna-as-Yogeshwara`: `source/en.srt` and whisper

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 63** · `Krishna-Puja-as-Yogeshwara` at 1:04:47 · witness: srt+whisper

> Alright, but Agnya chakra when you cross, here he is.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Alright, but Agnya chakra when you cross, here he is.
    video: Krishna-Puja-as-Yogeshwara
    reason: ''
```

</details>

**Near line 63** · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 59:47 · witness: srt+whisper

> Alright, but Agnya chakra when you cross, here he is.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Alright, but Agnya chakra when you cross, here he is.
    video: Krishna-Puja-Talk-Krishna-as-Yogeshwara
    reason: ''
```

</details>

## Not in subtitles (4)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 12** · `Krishna-Puja-as-Yogeshwara` at 11:01 · witness: whisper

> You get the powers, all right, to begin with.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: You get the powers, all right, to begin with.
    video: Krishna-Puja-as-Yogeshwara
    reason: ''
```

</details>

**Line 57** · `Krishna-Puja-as-Yogeshwara` at 57:32 · witness: whisper

> But you don’t eat on the roads, do you?

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: But you don’t eat on the roads, do you?
    video: Krishna-Puja-as-Yogeshwara
    reason: ''
```

</details>

**Line 12** · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 6:03 · witness: whisper

> You get the powers, all right, to begin with.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: You get the powers, all right, to begin with.
    video: Krishna-Puja-Talk-Krishna-as-Yogeshwara
    reason: ''
```

</details>

**Line 57** · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 52:33 · witness: whisper

> But you don’t eat on the roads, do you?

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: But you don’t eat on the roads, do you?
    video: Krishna-Puja-Talk-Krishna-as-Yogeshwara
    reason: ''
```

</details>

<details>
<summary>Wording (93) — listed only, does not decide the verdict</summary>

- line 8 · `Krishna-Puja-as-Yogeshwara` at 7:04 · realise -> realize
- line 11 · `Krishna-Puja-as-Yogeshwara` at 10:21 · “truth”. -> truths you see.
- line 12 · `Krishna-Puja-as-Yogeshwara` at 11:17 · on. -> off.
- line 12 · `Krishna-Puja-as-Yogeshwara` at 11:27 · realisation, -> realization,
- line 13 · `Krishna-Puja-as-Yogeshwara` at 13:35 · said, -> says,
- line 15 · `Krishna-Puja-as-Yogeshwara` at 15:02 · sublimations -> sublimation
- line 15 · `Krishna-Puja-as-Yogeshwara` at 15:34 · For the -> To a
- line 17 · `Krishna-Puja-as-Yogeshwara` at 16:33 · one day -> once
- line 17 · `Krishna-Puja-as-Yogeshwara` at 17:06 · channelise -> channelize
- line 19 · `Krishna-Puja-as-Yogeshwara` at 18:49 · they were crossing -> Tapi river..
- line 19 · `Krishna-Puja-as-Yogeshwara` at 19:11 · indulges -> indulged
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:14 · indulges -> indulged
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:26 · indulges, -> indulged,
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:58 · I’m -> "I am
- line 21 · `Krishna-Puja-as-Yogeshwara` at 21:01 · then he -> they
- line 22 · `Krishna-Puja-as-Yogeshwara` at 23:00 · It is -> It's
- line 23 · `Krishna-Puja-as-Yogeshwara` at 23:13 · movements -> movement
- line 24 · `Krishna-Puja-as-Yogeshwara` at 24:28 · Absolute -> Absolutely
- line 26 · `Krishna-Puja-as-Yogeshwara` at 25:47 · there -> it
- line 26 · `Krishna-Puja-as-Yogeshwara` at 25:49 · everything -> anything
- line 26 · `Krishna-Puja-as-Yogeshwara` at 26:09 · here. -> we have.
- line 27 · `Krishna-Puja-as-Yogeshwara` at 27:23 · vasthu -> Vastu
- line 28 · `Krishna-Puja-as-Yogeshwara` at 27:51 · eyes -> eye
- line 31 · `Krishna-Puja-as-Yogeshwara` at 30:26 · Radha. -> Radhaji.
- line 32 · `Krishna-Puja-as-Yogeshwara` at 31:40 · Sahaj -> Sahaja
- line 32 · `Krishna-Puja-as-Yogeshwara` at 31:56 · realisation -> realization
- line 32 · `Krishna-Puja-as-Yogeshwara` at 32:04 · realisation -> realization
- line 33 · `Krishna-Puja-as-Yogeshwara` at 32:24 · hands -> hand
- line 33 · `Krishna-Puja-as-Yogeshwara` at 32:35 · just -> now
- line 34 · `Krishna-Puja-as-Yogeshwara` at 33:06 · realisation, -> realization
- line 34 · `Krishna-Puja-as-Yogeshwara` at 34:17 · all, -> on,
- line 35 · `Krishna-Puja-as-Yogeshwara` at 34:52 · could not -> couldn't
- line 35 · `Krishna-Puja-as-Yogeshwara` at 35:21 · have been -> be
- line 38 · `Krishna-Puja-as-Yogeshwara` at 39:02 · off -> of
- line 42 · `Krishna-Puja-as-Yogeshwara` at 43:09 · pentacostal -> Pentecostal
- line 44 · `Krishna-Puja-as-Yogeshwara` at 45:42 · I`m -> I'm
- line 45 · `Krishna-Puja-as-Yogeshwara` at 47:04 · powers -> power
- line 45 · `Krishna-Puja-as-Yogeshwara` at 47:08 · can -> can't
- line 46 · `Krishna-Puja-as-Yogeshwara` at 47:55 · maybe you don’t -> may not
- line 46 · `Krishna-Puja-as-Yogeshwara` at 48:20 · There -> They
- line 49 · `Krishna-Puja-as-Yogeshwara` at 50:18 · And -> Then
- line 63 · `Krishna-Puja-as-Yogeshwara` at 1:05:06 · here -> there
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:05:45 · light -> liked
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:06:30 · this -> is
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:06:47 · this, -> these things.
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:21 · pure. -> clean.
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:33 · reside -> resides
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:56 · wobbly -> wobbling
- line 66 · `Krishna-Puja-as-Yogeshwara` at 1:08:59 · specially -> especially
- line 8 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 2:09 · have happened -> happen
- line 12 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 6:17 · on. -> off.
- line 12 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 6:27 · realisation, -> realization,
- line 13 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 8:19 · wife’s -> wives'
- line 13 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 8:34 · said, -> says,
- line 15 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 10:13 · mire -> maya
- line 15 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 10:17 · Specially -> Especially
- line 15 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 10:34 · For the -> To a
- line 17 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 11:32 · one day -> once
- line 20 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 14:26 · indulges, -> indulged,
- line 20 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 14:58 · I’m -> "I am
- line 21 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 16:01 · then he -> they
- line 22 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 17:59 · It is -> It's
- line 24 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 19:28 · Absolute -> Absolutely
- line 25 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:26 · really -> very
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:47 · there -> it
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:49 · everything -> anything
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 21:06 · beings -> being
- line 27 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 22:06 · when -> but if
- line 27 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 22:23 · vasthu -> Vastu
- line 28 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 22:51 · eyes -> eye
- line 28 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 23:13 · the -> their
- line 29 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 24:35 · relationships -> relationship
- line 31 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 25:26 · Radha. -> Radhaji.
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 26:40 · Sahaj -> Sahaja
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 26:56 · realisation -> realization
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 27:04 · realisation -> realization
- line 33 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 27:24 · hands -> hand
- line 34 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 28:06 · realisation, -> realization
- line 34 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 29:11 · advertising, -> next page
- line 35 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 29:52 · could not -> couldn't
- line 36 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 31:14 · He is -> He's
- line 42 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 38:09 · pentacostal -> Pentecostal
- line 45 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 41:54 · And -> When
- line 45 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 42:04 · powers -> power
- line 49 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 45:18 · And -> Then
- line 50 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 46:45 · opening -> opened
- line 63 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:00:05 · here -> there
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:00:45 · light -> liked
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:01:30 · this -> is
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:01:37 · repell -> repel
- line 65 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:02:21 · pure. -> clean.
- line 66 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:03:39 · all -> on
- line 66 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:03:58 · specially -> especially

</details>
