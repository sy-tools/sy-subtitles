# EN source check: 1993-03-21_Birthday-Puja-Satya-Yuga

**attention** — 10 findings need a person: 1 not in video, 8 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Birthday-Puja-CAM1-Delhi-NITL`: `source/en.srt` and whisper
- `Birthday-Puja-CAM2-Delhi-NITL`: `source/en.srt` and whisper
- `Birthday-Puja-Delhi-India-DP`: `source/en.srt` and whisper
- `Birthday-Puja-Talk-Delhi-India-DP`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 56** · looked for in `Birthday-Puja-CAM1-Delhi-NITL` at 1:00:02 · witness: srt+whisper

> 1, 2, 3, 4, 5, 6, 7, 8

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 1, 2, 3, 4, 5, 6, 7, 8
    reason: ''
```

</details>

## Not in transcript (8)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 53** · `Birthday-Puja-CAM1-Delhi-NITL` at 57:41 · witness: srt+whisper

> Should just say, "I don't want to do it."

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Should just say, "I don't want to do it."
    video: Birthday-Puja-CAM1-Delhi-NITL
    reason: ''
```

</details>

**Near line 56** · `Birthday-Puja-CAM1-Delhi-NITL` at 1:00:05 · witness: srt+whisper

> one, two, three, four, five, six, seven, eight

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: one, two, three, four, five, six, seven, eight
    video: Birthday-Puja-CAM1-Delhi-NITL
    reason: ''
```

</details>

**Near line 53** · `Birthday-Puja-CAM2-Delhi-NITL` at 1:02:33 · witness: srt+whisper

> Should just say, "I don't want to do it."

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Should just say, "I don't want to do it."
    video: Birthday-Puja-CAM2-Delhi-NITL
    reason: ''
```

</details>

**Near line 56** · `Birthday-Puja-CAM2-Delhi-NITL` at 1:04:57 · witness: srt+whisper

> one, two, three, four, five, six, seven, eight

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: one, two, three, four, five, six, seven, eight
    video: Birthday-Puja-CAM2-Delhi-NITL
    reason: ''
```

</details>

**Near line 53** · `Birthday-Puja-Delhi-India-DP` at 1:08:57 · witness: srt+whisper

> Should just say, "I don't want to do it."

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Should just say, "I don't want to do it."
    video: Birthday-Puja-Delhi-India-DP
    reason: ''
```

</details>

**Near line 56** · `Birthday-Puja-Delhi-India-DP` at 1:11:21 · witness: srt+whisper

> one, two, three, four, five, six, seven, eight

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: one, two, three, four, five, six, seven, eight
    video: Birthday-Puja-Delhi-India-DP
    reason: ''
```

</details>

**Near line 53** · `Birthday-Puja-Talk-Delhi-India-DP` at 35:24 · witness: srt+whisper

> Should just say, "I don't want to do it."

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Should just say, "I don't want to do it."
    video: Birthday-Puja-Talk-Delhi-India-DP
    reason: ''
```

</details>

**Near line 56** · `Birthday-Puja-Talk-Delhi-India-DP` at 37:48 · witness: srt+whisper

> one, two, three, four, five, six, seven, eight

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: one, two, three, four, five, six, seven, eight
    video: Birthday-Puja-Talk-Delhi-India-DP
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

**Line 53** · `Birthday-Puja-Talk-Delhi-India-DP` at 35:25 · witness: whisper

> you should just say: “I do not want to do it”.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'you should just say: “I do not want to do it”.'
    video: Birthday-Puja-Talk-Delhi-India-DP
    reason: ''
```

</details>

<details>
<summary>Wording (175) — listed only, does not decide the verdict</summary>

- line 6 · `Birthday-Puja-CAM1-Delhi-NITL` at 23:22 · saviours -> saviors
- line 7 · `Birthday-Puja-CAM1-Delhi-NITL` at 24:01 · colours, -> colors,
- line 12 · `Birthday-Puja-CAM1-Delhi-NITL` at 27:19 · blessing -> blessings
- line 14 · `Birthday-Puja-CAM1-Delhi-NITL` at 28:34 · it is -> it's
- line 16 · `Birthday-Puja-CAM1-Delhi-NITL` at 30:10 · it’ is -> it's
- line 16 · `Birthday-Puja-CAM1-Delhi-NITL` at 30:14 · these -> the
- line 16 · `Birthday-Puja-CAM1-Delhi-NITL` at 30:33 · to -> on
- line 16 · `Birthday-Puja-CAM1-Delhi-NITL` at 30:37 · and other -> another
- line 20 · `Birthday-Puja-CAM1-Delhi-NITL` at 32:56 · jeweller. -> jeweler.
- line 21 · `Birthday-Puja-CAM1-Delhi-NITL` at 33:54 · it is -> it's
- line 21 · `Birthday-Puja-CAM1-Delhi-NITL` at 34:42 · programmes, -> programs,
- line 22 · `Birthday-Puja-CAM1-Delhi-NITL` at 36:34 · Sahaja-dharma -> Sahaj
- line 24 · `Birthday-Puja-CAM1-Delhi-NITL` at 37:22 · Realization -> realizations
- line 24 · `Birthday-Puja-CAM1-Delhi-NITL` at 37:44 · push -> pushed
- line 26 · `Birthday-Puja-CAM1-Delhi-NITL` at 38:46 · cheque!” -> check."
- line 27 · `Birthday-Puja-CAM1-Delhi-NITL` at 39:34 · did not -> didn't
- line 28 · `Birthday-Puja-CAM1-Delhi-NITL` at 40:55 · allowed -> along
- line 33 · `Birthday-Puja-CAM1-Delhi-NITL` at 42:37 · may be -> maybe
- line 34 · `Birthday-Puja-CAM1-Delhi-NITL` at 43:54 · is -> you are
- line 34 · `Birthday-Puja-CAM1-Delhi-NITL` at 44:02 · I am -> I'm
- line 35 · `Birthday-Puja-CAM1-Delhi-NITL` at 44:37 · there is -> there's
- line 35 · `Birthday-Puja-CAM1-Delhi-NITL` at 44:47 · behaviour -> behavior
- line 35 · `Birthday-Puja-CAM1-Delhi-NITL` at 44:54 · I am -> I'm
- line 35 · `Birthday-Puja-CAM1-Delhi-NITL` at 45:00 · behaviour -> behavior
- line 38 · `Birthday-Puja-CAM1-Delhi-NITL` at 46:44 · you will -> you'll
- line 38 · `Birthday-Puja-CAM1-Delhi-NITL` at 46:52 · I am -> I'm
- line 38 · `Birthday-Puja-CAM1-Delhi-NITL` at 47:47 · will -> We'll
- line 40 · `Birthday-Puja-CAM1-Delhi-NITL` at 48:44 · every one -> everyone
- line 44 · `Birthday-Puja-CAM1-Delhi-NITL` at 51:06 · yogis, -> yogi,
- line 46 · `Birthday-Puja-CAM1-Delhi-NITL` at 52:33 · three-pieces -> three-piece
- line 47 · `Birthday-Puja-CAM1-Delhi-NITL` at 53:23 · it is -> it's
- line 48 · `Birthday-Puja-CAM1-Delhi-NITL` at 54:24 · I have -> I've
- line 48 · `Birthday-Puja-CAM1-Delhi-NITL` at 55:00 · data -> datas
- line 49 · `Birthday-Puja-CAM1-Delhi-NITL` at 55:17 · I have -> I've
- line 49 · `Birthday-Puja-CAM1-Delhi-NITL` at 55:25 · it is -> it's
- line 51 · `Birthday-Puja-CAM1-Delhi-NITL` at 56:53 · discussions, -> discussion,
- line 52 · `Birthday-Puja-CAM1-Delhi-NITL` at 57:08 · there is -> there's
- line 54 · `Birthday-Puja-CAM1-Delhi-NITL` at 59:23 · it. -> Me.
- line 57 · `Birthday-Puja-CAM1-Delhi-NITL` at 1:00:41 · there is -> there's
- line 58 · `Birthday-Puja-CAM1-Delhi-NITL` at 1:01:57 · I am -> I'm
- line 59 · `Birthday-Puja-CAM1-Delhi-NITL` at 1:02:22 · I am -> I'm
- line 59 · `Birthday-Puja-CAM1-Delhi-NITL` at 1:02:53 · I am -> I'm
- line 59 · `Birthday-Puja-CAM1-Delhi-NITL` at 1:03:27 · I am -> I'm
- line 6 · `Birthday-Puja-CAM2-Delhi-NITL` at 28:07 · saviours -> saviors
- line 7 · `Birthday-Puja-CAM2-Delhi-NITL` at 28:46 · colours, -> colors,
- line 12 · `Birthday-Puja-CAM2-Delhi-NITL` at 32:05 · blessing -> blessings
- line 16 · `Birthday-Puja-CAM2-Delhi-NITL` at 34:55 · it’ is -> it's
- line 16 · `Birthday-Puja-CAM2-Delhi-NITL` at 34:59 · these -> the
- line 16 · `Birthday-Puja-CAM2-Delhi-NITL` at 35:19 · to -> on
- line 16 · `Birthday-Puja-CAM2-Delhi-NITL` at 35:23 · and other -> another
- line 20 · `Birthday-Puja-CAM2-Delhi-NITL` at 37:42 · jeweller. -> jeweler.
- line 20 · `Birthday-Puja-CAM2-Delhi-NITL` at 37:56 · he is -> he's
- line 20 · `Birthday-Puja-CAM2-Delhi-NITL` at 37:56 · jeweller. -> jeweler,
- line 21 · `Birthday-Puja-CAM2-Delhi-NITL` at 38:39 · it is -> it's
- line 21 · `Birthday-Puja-CAM2-Delhi-NITL` at 39:28 · programmes, -> programs,
- line 22 · `Birthday-Puja-CAM2-Delhi-NITL` at 40:39 · brahmin -> Brahmins
- line 22 · `Birthday-Puja-CAM2-Delhi-NITL` at 41:20 · Sahaja-dharma -> Sahaj
- line 24 · `Birthday-Puja-CAM2-Delhi-NITL` at 42:07 · Realization -> realizations
- line 24 · `Birthday-Puja-CAM2-Delhi-NITL` at 42:29 · push -> pushed
- line 26 · `Birthday-Puja-CAM2-Delhi-NITL` at 42:59 · have -> are
- line 26 · `Birthday-Puja-CAM2-Delhi-NITL` at 43:30 · do not -> don't
- line 26 · `Birthday-Puja-CAM2-Delhi-NITL` at 43:32 · do not -> don't
- line 26 · `Birthday-Puja-CAM2-Delhi-NITL` at 43:32 · cheque!” -> check."
- line 27 · `Birthday-Puja-CAM2-Delhi-NITL` at 44:20 · did not -> didn't
- line 34 · `Birthday-Puja-CAM2-Delhi-NITL` at 48:47 · I am -> I'm
- line 35 · `Birthday-Puja-CAM2-Delhi-NITL` at 49:23 · there is -> there's
- line 35 · `Birthday-Puja-CAM2-Delhi-NITL` at 49:33 · behaviour -> behavior
- line 35 · `Birthday-Puja-CAM2-Delhi-NITL` at 49:39 · I am -> I'm
- line 35 · `Birthday-Puja-CAM2-Delhi-NITL` at 49:45 · behaviour -> behavior
- line 35 · `Birthday-Puja-CAM2-Delhi-NITL` at 49:49 · I am -> I'm
- line 38 · `Birthday-Puja-CAM2-Delhi-NITL` at 51:44 · I am -> I'm
- line 38 · `Birthday-Puja-CAM2-Delhi-NITL` at 52:01 · didn’t -> don't
- line 38 · `Birthday-Puja-CAM2-Delhi-NITL` at 52:39 · will -> We'll
- line 40 · `Birthday-Puja-CAM2-Delhi-NITL` at 53:36 · every one -> everyone
- line 42 · `Birthday-Puja-CAM2-Delhi-NITL` at 54:29 · That is -> That's
- line 46 · `Birthday-Puja-CAM2-Delhi-NITL` at 57:25 · three-pieces -> three-piece
- line 47 · `Birthday-Puja-CAM2-Delhi-NITL` at 58:15 · it is -> it's
- line 48 · `Birthday-Puja-CAM2-Delhi-NITL` at 59:16 · I have -> I've
- line 49 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:00:09 · I have -> I've
- line 49 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:00:17 · it is -> it's
- line 50 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:00:37 · footsoaking, -> foot soaking
- line 51 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:01:45 · discussions, -> discussion,
- line 52 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:02:00 · there is -> there's
- line 57 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:05:33 · there is -> there's
- line 58 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:06:49 · I am -> I'm
- line 59 · `Birthday-Puja-CAM2-Delhi-NITL` at 1:08:01 · creations. It -> creation.
- line 12 · `Birthday-Puja-Delhi-India-DP` at 38:29 · blessing -> blessings
- line 14 · `Birthday-Puja-Delhi-India-DP` at 39:52 · I am -> I'm
- line 16 · `Birthday-Puja-Delhi-India-DP` at 41:19 · it’ is -> it's
- line 16 · `Birthday-Puja-Delhi-India-DP` at 41:23 · these -> the
- line 16 · `Birthday-Puja-Delhi-India-DP` at 41:42 · to -> on
- line 16 · `Birthday-Puja-Delhi-India-DP` at 41:47 · and other -> another
- line 20 · `Birthday-Puja-Delhi-India-DP` at 44:06 · jeweller. -> jeweler.
- line 20 · `Birthday-Puja-Delhi-India-DP` at 44:20 · he is -> he's
- line 20 · `Birthday-Puja-Delhi-India-DP` at 44:20 · jeweller. -> jeweler,
- line 21 · `Birthday-Puja-Delhi-India-DP` at 45:03 · it is -> it's
- line 21 · `Birthday-Puja-Delhi-India-DP` at 45:52 · programmes, -> programs,
- line 21 · `Birthday-Puja-Delhi-India-DP` at 46:25 · maid servant -> maidservant.
- line 22 · `Birthday-Puja-Delhi-India-DP` at 47:03 · brahmin -> Brahmins
- line 22 · `Birthday-Puja-Delhi-India-DP` at 47:44 · Sahaja-dharma -> Sahaj
- line 23 · `Birthday-Puja-Delhi-India-DP` at 48:17 · they were -> they're
- line 23 · `Birthday-Puja-Delhi-India-DP` at 48:27 · they were -> they're
- line 24 · `Birthday-Puja-Delhi-India-DP` at 48:31 · Realization -> realizations
- line 28 · `Birthday-Puja-Delhi-India-DP` at 52:04 · allowed -> along
- line 33 · `Birthday-Puja-Delhi-India-DP` at 53:46 · pandal -> pendal
- line 33 · `Birthday-Puja-Delhi-India-DP` at 53:46 · may be -> maybe
- line 33 · `Birthday-Puja-Delhi-India-DP` at 54:04 · we will -> we'll
- line 35 · `Birthday-Puja-Delhi-India-DP` at 55:43 · are -> is
- line 35 · `Birthday-Puja-Delhi-India-DP` at 55:46 · there is -> there's
- line 35 · `Birthday-Puja-Delhi-India-DP` at 55:57 · behaviour -> behavior
- line 35 · `Birthday-Puja-Delhi-India-DP` at 56:03 · I am -> I'm
- line 38 · `Birthday-Puja-Delhi-India-DP` at 58:38 · I will -> I'll
- line 40 · `Birthday-Puja-Delhi-India-DP` at 1:00:00 · every one -> everyone
- line 42 · `Birthday-Puja-Delhi-India-DP` at 1:00:53 · That is -> That's
- line 44 · `Birthday-Puja-Delhi-India-DP` at 1:02:22 · yogis, -> yogi,
- line 46 · `Birthday-Puja-Delhi-India-DP` at 1:03:49 · three-pieces -> three-piece
- line 47 · `Birthday-Puja-Delhi-India-DP` at 1:04:39 · it is -> it's
- line 48 · `Birthday-Puja-Delhi-India-DP` at 1:05:40 · I have -> I've
- line 49 · `Birthday-Puja-Delhi-India-DP` at 1:06:33 · I have -> I've
- line 51 · `Birthday-Puja-Delhi-India-DP` at 1:08:09 · discussions, -> discussion,
- line 52 · `Birthday-Puja-Delhi-India-DP` at 1:08:24 · there is -> there's
- line 54 · `Birthday-Puja-Delhi-India-DP` at 1:10:39 · it. -> Me.
- line 57 · `Birthday-Puja-Delhi-India-DP` at 1:11:56 · there is -> there's
- line 57 · `Birthday-Puja-Delhi-India-DP` at 1:12:00 · we will -> we'll
- line 57 · `Birthday-Puja-Delhi-India-DP` at 1:12:34 · It does not -> Doesn't
- line 58 · `Birthday-Puja-Delhi-India-DP` at 1:13:13 · I am -> I'm
- line 59 · `Birthday-Puja-Delhi-India-DP` at 1:14:09 · I am -> I'm
- line 59 · `Birthday-Puja-Delhi-India-DP` at 1:14:43 · I am -> I'm
- line 7 · `Birthday-Puja-Talk-Delhi-India-DP` at 1:37 · colours, -> colors,
- line 12 · `Birthday-Puja-Talk-Delhi-India-DP` at 4:56 · blessing -> blessings
- line 14 · `Birthday-Puja-Talk-Delhi-India-DP` at 6:10 · it is -> it's
- line 16 · `Birthday-Puja-Talk-Delhi-India-DP` at 7:46 · it’ is -> it's
- line 16 · `Birthday-Puja-Talk-Delhi-India-DP` at 7:50 · these -> the
- line 16 · `Birthday-Puja-Talk-Delhi-India-DP` at 8:09 · to -> on
- line 20 · `Birthday-Puja-Talk-Delhi-India-DP` at 10:33 · jeweller. -> jeweler.
- line 20 · `Birthday-Puja-Talk-Delhi-India-DP` at 10:47 · he is -> he's
- line 20 · `Birthday-Puja-Talk-Delhi-India-DP` at 10:47 · jeweller. -> jeweler,
- line 21 · `Birthday-Puja-Talk-Delhi-India-DP` at 11:30 · it is -> it's
- line 21 · `Birthday-Puja-Talk-Delhi-India-DP` at 12:19 · programmes, -> programs,
- line 21 · `Birthday-Puja-Talk-Delhi-India-DP` at 12:52 · maid servant -> maidservant.
- line 22 · `Birthday-Puja-Talk-Delhi-India-DP` at 13:30 · brahmin -> Brahmins
- line 23 · `Birthday-Puja-Talk-Delhi-India-DP` at 14:44 · they were -> they're
- line 24 · `Birthday-Puja-Talk-Delhi-India-DP` at 14:58 · Realization -> realizations
- line 26 · `Birthday-Puja-Talk-Delhi-India-DP` at 15:50 · have -> are
- line 26 · `Birthday-Puja-Talk-Delhi-India-DP` at 16:21 · do not -> don't
- line 26 · `Birthday-Puja-Talk-Delhi-India-DP` at 16:23 · do not -> don't
- line 26 · `Birthday-Puja-Talk-Delhi-India-DP` at 16:23 · cheque!” -> check."
- line 33 · `Birthday-Puja-Talk-Delhi-India-DP` at 20:14 · pandal -> pendal
- line 33 · `Birthday-Puja-Talk-Delhi-India-DP` at 20:14 · may be -> maybe
- line 34 · `Birthday-Puja-Talk-Delhi-India-DP` at 21:38 · I am -> I'm
- line 35 · `Birthday-Puja-Talk-Delhi-India-DP` at 22:24 · behaviour -> behavior
- line 35 · `Birthday-Puja-Talk-Delhi-India-DP` at 22:30 · I am -> I'm
- line 35 · `Birthday-Puja-Talk-Delhi-India-DP` at 22:36 · behaviour -> behavior
- line 35 · `Birthday-Puja-Talk-Delhi-India-DP` at 22:40 · I am -> I'm
- line 38 · `Birthday-Puja-Talk-Delhi-India-DP` at 24:35 · I am -> I'm
- line 38 · `Birthday-Puja-Talk-Delhi-India-DP` at 24:52 · didn’t -> don't
- line 40 · `Birthday-Puja-Talk-Delhi-India-DP` at 26:27 · every one -> everyone
- line 42 · `Birthday-Puja-Talk-Delhi-India-DP` at 27:20 · That is -> That's
- line 42 · `Birthday-Puja-Talk-Delhi-India-DP` at 27:20 · you will -> you'll
- line 44 · `Birthday-Puja-Talk-Delhi-India-DP` at 28:49 · yogis, -> yogi,
- line 46 · `Birthday-Puja-Talk-Delhi-India-DP` at 30:16 · three-pieces -> three-piece
- line 47 · `Birthday-Puja-Talk-Delhi-India-DP` at 31:06 · it is -> it's
- line 47 · `Birthday-Puja-Talk-Delhi-India-DP` at 31:20 · it is -> it's
- line 48 · `Birthday-Puja-Talk-Delhi-India-DP` at 32:43 · data -> datas
- line 49 · `Birthday-Puja-Talk-Delhi-India-DP` at 33:00 · I have -> I've
- line 51 · `Birthday-Puja-Talk-Delhi-India-DP` at 34:36 · discussions, -> discussion,
- line 52 · `Birthday-Puja-Talk-Delhi-India-DP` at 34:51 · there is -> there's
- line 54 · `Birthday-Puja-Talk-Delhi-India-DP` at 36:26 · I am -> I'm
- line 57 · `Birthday-Puja-Talk-Delhi-India-DP` at 38:24 · there is -> there's
- line 57 · `Birthday-Puja-Talk-Delhi-India-DP` at 38:27 · we will -> we'll
- line 57 · `Birthday-Puja-Talk-Delhi-India-DP` at 39:01 · It does not -> Doesn't
- line 58 · `Birthday-Puja-Talk-Delhi-India-DP` at 39:58 · you will -> we'll
- line 59 · `Birthday-Puja-Talk-Delhi-India-DP` at 40:36 · I am -> I'm
- line 59 · `Birthday-Puja-Talk-Delhi-India-DP` at 40:39 · we’d -> we would
- line 59 · `Birthday-Puja-Talk-Delhi-India-DP` at 41:10 · I am -> I'm

</details>
