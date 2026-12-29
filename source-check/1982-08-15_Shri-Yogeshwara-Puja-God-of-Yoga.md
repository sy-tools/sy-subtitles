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
<summary>Wording (185) — listed only, does not decide the verdict</summary>

- line 8 · `Krishna-Puja-as-Yogeshwara` at 7:04 · realise -> realize
- line 11 · `Krishna-Puja-as-Yogeshwara` at 9:45 · and the -> and for the
- line 11 · `Krishna-Puja-as-Yogeshwara` at 10:21 · “truth”. -> truths you see.
- line 12 · `Krishna-Puja-as-Yogeshwara` at 10:32 · happens, when this -> happens, this
- line 12 · `Krishna-Puja-as-Yogeshwara` at 11:17 · on. -> off.
- line 12 · `Krishna-Puja-as-Yogeshwara` at 11:27 · realisation, -> realization,
- line 13 · `Krishna-Puja-as-Yogeshwara` at 13:35 · said, -> says,
- line 14 · `Krishna-Puja-as-Yogeshwara` at 14:16 · know. So -> know this so
- line 15 · `Krishna-Puja-as-Yogeshwara` at 15:02 · sublimations -> sublimation
- line 15 · `Krishna-Puja-as-Yogeshwara` at 15:34 · For the -> To a
- line 17 · `Krishna-Puja-as-Yogeshwara` at 16:33 · one day -> once
- line 17 · `Krishna-Puja-as-Yogeshwara` at 17:06 · channelise -> channelize
- line 19 · `Krishna-Puja-as-Yogeshwara` at 18:49 · they were crossing -> Tapi river..
- line 19 · `Krishna-Puja-as-Yogeshwara` at 19:11 · who never -> who has never
- line 19 · `Krishna-Puja-as-Yogeshwara` at 19:11 · indulges -> indulged
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:14 · who never -> who has never
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:14 · indulges -> indulged
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:26 · indulges, -> indulged,
- line 20 · `Krishna-Puja-as-Yogeshwara` at 19:58 · I’m -> "I am
- line 21 · `Krishna-Puja-as-Yogeshwara` at 20:52 · said: “See, -> said that "See,
- line 21 · `Krishna-Puja-as-Yogeshwara` at 21:01 · spate.” So then he said: “Really, -> So they said:
- line 21 · `Krishna-Puja-as-Yogeshwara` at 21:45 · subside.” Then they -> subside." They
- line 22 · `Krishna-Puja-as-Yogeshwara` at 22:45 · they think they have -> they have
- line 22 · `Krishna-Puja-as-Yogeshwara` at 23:00 · It is -> It's
- line 23 · `Krishna-Puja-as-Yogeshwara` at 23:00 · That is one -> that one
- line 23 · `Krishna-Puja-as-Yogeshwara` at 23:05 · that is -> that that is
- line 23 · `Krishna-Puja-as-Yogeshwara` at 23:13 · movements -> movement
- line 24 · `Krishna-Puja-as-Yogeshwara` at 23:53 · is the Ishwara -> is Ishwara
- line 24 · `Krishna-Puja-as-Yogeshwara` at 24:28 · Absolute -> Absolutely
- line 26 · `Krishna-Puja-as-Yogeshwara` at 25:44 · word morality should -> word should
- line 26 · `Krishna-Puja-as-Yogeshwara` at 25:47 · there -> it
- line 26 · `Krishna-Puja-as-Yogeshwara` at 25:47 · exist anything like -> exist like
- line 26 · `Krishna-Puja-as-Yogeshwara` at 25:49 · everything -> anything
- line 26 · `Krishna-Puja-as-Yogeshwara` at 26:09 · here. -> we have.
- line 27 · `Krishna-Puja-as-Yogeshwara` at 26:28 · has an effect -> has effect
- line 27 · `Krishna-Puja-as-Yogeshwara` at 27:23 · vasthu -> Vastu
- line 28 · `Krishna-Puja-as-Yogeshwara` at 27:51 · eyes -> eye
- line 28 · `Krishna-Puja-as-Yogeshwara` at 28:22 · others. -> others. So
- line 29 · `Krishna-Puja-as-Yogeshwara` at 29:07 · nonsense. What’s -> nonsense" you see, "What's
- line 30 · `Krishna-Puja-as-Yogeshwara` at 30:23 · wears the yellow. -> wears yellow.
- line 31 · `Krishna-Puja-as-Yogeshwara` at 30:26 · Radha. -> Radhaji.
- line 32 · `Krishna-Puja-as-Yogeshwara` at 31:40 · Sahaj -> Sahaja
- line 32 · `Krishna-Puja-as-Yogeshwara` at 31:46 · with a little -> with little
- line 32 · `Krishna-Puja-as-Yogeshwara` at 31:56 · realisation -> realization
- line 32 · `Krishna-Puja-as-Yogeshwara` at 32:04 · realisation -> realization
- line 32 · `Krishna-Puja-as-Yogeshwara` at 32:10 · recognise. -> recognize.
- line 33 · `Krishna-Puja-as-Yogeshwara` at 32:24 · hands -> hand
- line 33 · `Krishna-Puja-as-Yogeshwara` at 32:32 · to a serene -> to serene
- line 33 · `Krishna-Puja-as-Yogeshwara` at 32:35 · just -> now
- line 34 · `Krishna-Puja-as-Yogeshwara` at 33:06 · realisation, -> realization
- line 34 · `Krishna-Puja-as-Yogeshwara` at 33:32 · You have -> you. You have
- line 34 · `Krishna-Puja-as-Yogeshwara` at 33:32 · dharma and become -> dharma become
- line 34 · `Krishna-Puja-as-Yogeshwara` at 34:11 · turn another page and I -> turn I
- line 34 · `Krishna-Puja-as-Yogeshwara` at 34:17 · it. All -> it. And all
- line 34 · `Krishna-Puja-as-Yogeshwara` at 34:17 · all, -> on,
- line 35 · `Krishna-Puja-as-Yogeshwara` at 34:52 · could not -> couldn't
- line 35 · `Krishna-Puja-as-Yogeshwara` at 35:04 · man which shows, -> man. Shows
- line 35 · `Krishna-Puja-as-Yogeshwara` at 35:21 · have been -> be
- line 36 · `Krishna-Puja-as-Yogeshwara` at 37:03 · be any compromise -> be compromise
- line 37 · `Krishna-Puja-as-Yogeshwara` at 38:32 · house, they -> house you see. They
- line 37 · `Krishna-Puja-as-Yogeshwara` at 38:34 · understand, how -> understand that - how
- line 37 · `Krishna-Puja-as-Yogeshwara` at 38:48 · explain it ten -> explain ten
- line 38 · `Krishna-Puja-as-Yogeshwara` at 39:02 · off -> of
- line 39 · `Krishna-Puja-as-Yogeshwara` at 39:33 · donkeys and do all -> donkeys all
- line 42 · `Krishna-Puja-as-Yogeshwara` at 42:11 · state. Again, He -> state. He
- line 42 · `Krishna-Puja-as-Yogeshwara` at 43:09 · pentacostal -> Pentecostal
- line 43 · `Krishna-Puja-as-Yogeshwara` at 44:35 · now it must -> now must
- line 44 · `Krishna-Puja-as-Yogeshwara` at 45:42 · I`m -> I'm
- line 45 · `Krishna-Puja-as-Yogeshwara` at 46:57 · because this is Vishuddhi -> because Vishuddhi
- line 45 · `Krishna-Puja-as-Yogeshwara` at 47:04 · powers -> power
- line 45 · `Krishna-Puja-as-Yogeshwara` at 47:08 · can -> can't
- line 46 · `Krishna-Puja-as-Yogeshwara` at 47:55 · maybe you don’t -> may not
- line 46 · `Krishna-Puja-as-Yogeshwara` at 47:55 · also. Here -> also, these days! Here
- line 46 · `Krishna-Puja-as-Yogeshwara` at 48:20 · There -> They
- line 46 · `Krishna-Puja-as-Yogeshwara` at 48:52 · doesn’t care. He doesn’t give -> doesn't give
- line 49 · `Krishna-Puja-as-Yogeshwara` at 50:18 · And -> Then
- line 53 · `Krishna-Puja-as-Yogeshwara` at 52:43 · I have -> I've
- line 53 · `Krishna-Puja-as-Yogeshwara` at 53:35 · Yogis. And that’s -> Yogis. That's
- line 55 · `Krishna-Puja-as-Yogeshwara` at 55:14 · courting is needed. -> courting needed.
- line 55 · `Krishna-Puja-as-Yogeshwara` at 55:14 · needed. You see, -> needed. See,
- line 55 · `Krishna-Puja-as-Yogeshwara` at 55:35 · spontaneous and instantaneous. -> spontaneous,instantaneous.
- line 56 · `Krishna-Puja-as-Yogeshwara` at 56:09 · everyone, it should -> everyone. Should
- line 56 · `Krishna-Puja-as-Yogeshwara` at 56:21 · everyone. -> everyone. So,
- line 57 · `Krishna-Puja-as-Yogeshwara` at 57:14 · nothing is important. -> nothing important.
- line 59 · `Krishna-Puja-as-Yogeshwara` at 59:24 · funny the -> funny that, the
- line 59 · `Krishna-Puja-as-Yogeshwara` at 59:34 · Because when -> Because, you see, when
- line 63 · `Krishna-Puja-as-Yogeshwara` at 1:04:23 · support. If -> support, innocence. If
- line 63 · `Krishna-Puja-as-Yogeshwara` at 1:04:29 · helpless then. Because -> helpless. Because
- line 63 · `Krishna-Puja-as-Yogeshwara` at 1:04:44 · say, Mother -> say that, "Mother
- line 63 · `Krishna-Puja-as-Yogeshwara` at 1:05:06 · here -> there
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:05:45 · light -> liked
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:06:05 · what is -> what it is,
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:06:30 · this -> is
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:06:37 · vomit it. Even -> vomit. Even
- line 64 · `Krishna-Puja-as-Yogeshwara` at 1:06:47 · this, -> these things.
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:21 · pure. -> clean.
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:33 · reside -> resides
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:56 · wobbly -> wobbling
- line 65 · `Krishna-Puja-as-Yogeshwara` at 1:07:59 · see, like -> see, like this, like
- line 66 · `Krishna-Puja-as-Yogeshwara` at 1:08:59 · specially -> especially
- line 66 · `Krishna-Puja-as-Yogeshwara` at 1:09:37 · Yogeshwara today with -> Yogeshwara with
- line 8 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 2:09 · have happened -> happen
- line 12 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 6:03 · understanding. If you -> understanding. You
- line 12 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 6:12 · you have -> You should have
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
- line 21 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 16:01 · spate.” So then he said: “Really, -> So they said:
- line 21 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 16:45 · subside.” Then they -> subside." They
- line 22 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 17:44 · they think they have -> they have
- line 22 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 17:59 · It is -> It's
- line 24 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 19:28 · Absolute -> Absolutely
- line 25 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:26 · really -> very
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:44 · word morality should -> word should
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:47 · there -> it
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:47 · exist anything like -> exist like
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 20:49 · everything -> anything
- line 26 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 21:06 · beings -> being
- line 27 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 21:28 · has an effect -> has effect
- line 27 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 22:06 · when -> but if
- line 27 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 22:23 · vasthu -> Vastu
- line 28 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 22:51 · eyes -> eye
- line 28 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 23:13 · the -> their
- line 28 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 23:22 · others. -> others. So
- line 29 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 24:07 · nonsense. What’s -> nonsense" you see, "What's
- line 29 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 24:35 · relationships -> relationship
- line 31 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 25:26 · Radha. -> Radhaji.
- line 31 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 25:50 · not. I -> not. While I
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 26:40 · Sahaj -> Sahaja
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 26:46 · with a little -> with little
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 26:56 · realisation -> realization
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 27:04 · realisation -> realization
- line 32 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 27:10 · recognise. -> recognize.
- line 33 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 27:24 · hands -> hand
- line 34 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 28:06 · realisation, -> realization
- line 34 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 28:32 · dharma and become -> dharma become
- line 34 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 29:11 · advertising, -> next page
- line 35 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 29:52 · could not -> couldn't
- line 35 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 30:04 · man which shows, -> man. Shows
- line 36 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 31:14 · He is -> He's
- line 36 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 32:03 · be any compromise -> be compromise
- line 37 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 33:34 · understand, how -> understand that - how
- line 37 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 33:48 · explain it ten -> explain ten
- line 38 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 34:05 · thing which will -> thing, will
- line 41 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 36:17 · side is that He -> side He
- line 42 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 37:11 · state. Again, He -> state. He
- line 42 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 38:09 · pentacostal -> Pentecostal
- line 43 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 39:35 · now it must -> now must
- line 45 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 41:18 · Of course, -> Because
- line 45 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 41:54 · And -> When
- line 45 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 41:57 · because this is Vishuddhi -> because Vishuddhi
- line 45 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 42:04 · powers -> power
- line 46 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 43:52 · doesn’t care. He doesn’t give -> doesn't give
- line 49 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 45:18 · And -> Then
- line 50 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 46:31 · say, why -> say that, "Why
- line 50 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 46:45 · opening -> opened
- line 53 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 47:42 · I have -> I've
- line 53 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 48:35 · Yogis. And that’s -> Yogis. That's
- line 55 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 50:00 · find that I -> find, I
- line 55 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 50:14 · needed. You see, -> needed. See,
- line 55 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 50:35 · spontaneous and instantaneous. -> spontaneous,instantaneous.
- line 55 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 50:50 · worry. You -> worry and you
- line 56 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 51:09 · and if it -> and it
- line 56 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 51:09 · everyone, it should -> everyone. Should
- line 57 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 52:14 · nothing is important. -> nothing important.
- line 59 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 54:24 · funny the -> funny that, the
- line 59 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 55:27 · specially. -> especially.
- line 63 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 59:09 · said to -> said, that "You will be the to
- line 63 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 59:29 · helpless then. Because -> helpless. Because
- line 63 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 59:44 · say, Mother -> say that, "Mother
- line 63 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:00:05 · here -> there
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:00:45 · light -> liked
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:01:30 · this -> is
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:01:37 · repell -> repel
- line 64 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:01:37 · vomit it. Even -> vomit. Even
- line 65 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:02:21 · pure. -> clean.
- line 66 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:03:39 · all -> on
- line 66 · `Krishna-Puja-Talk-Krishna-as-Yogeshwara` at 1:03:58 · specially -> especially

</details>
