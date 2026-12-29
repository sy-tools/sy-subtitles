# EN source check: 1982-08-22_Shri-Ganesha-Puja-Innocence-Joy

**attention** — 23 findings need a person: 8 not in video, 14 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Ganesha-Puja-Troinex-Switzerland-DP`: `source/en.srt` and whisper
- `Ganesha-Puja-Talk-Innocence-Joy`: `source/en.srt` and whisper

## Not in video (8)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 7–8** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 0:56 · witness: srt

> Call them, call the people. You can move in front and can sit at the back. Gregoire asks if there should be an explanation of Puja as there are some newcomers.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Call them, call the people. You can move in front and can sit at the back. Gregoire asks if there should be an explanation of Puja as there are some newcomers.
    reason: ''
```

</details>

**Lines 45–46** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 1:22:47 · witness: srt

> Amusement, but it is not as strong as ‘fun’. Shri Mataji: Fun is so strong!

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Amusement, but it is not as strong as ‘fun’. Shri Mataji: Fun is so strong!'
    reason: ''
```

</details>

**Lines 66–69** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 1:59:30 · witness: srt+whisper

> the…Ankura is the ‘tingling’s, tingling’s of that. Discussion among yogis about traditions in usage of grass (A yogi says that in his country this grass is used to package Easter eggs for children).…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: the…Ankura is the ‘tingling’s, tingling’s of that. Discussion among yogis about traditions in usage of grass (A yogi says that in his country this grass is used to package Easter eggs for children).…
    reason: ''
```

</details>

**Line 78** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 2:05:17 · witness: srt+whisper

> Hello, this is for you! For doing the puja, alright? (…) shouldbe

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Hello, this is for you! For doing the puja, alright? (…) shouldbe
    reason: ''
```

</details>

**Line 83** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 2:15:44 · witness: srt+whisper

> Has he been to Hari Rama? But he has done some mantras? (unclear) Right Vishuddhi. (Unclear) Better now?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Has he been to Hari Rama? But he has done some mantras? (unclear) Right Vishuddhi. (Unclear) Better now?
    reason: ''
```

</details>

**Line 85** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 2:22:34 · witness: srt+whisper

> Shri Mataji gives instructions throughout and Gavin recites mantras.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Shri Mataji gives instructions throughout and Gavin recites mantras.
    reason: ''
```

</details>

**Line 88** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 2:38:18 · witness: srt+whisper

> We have, somewhere, great. We have seven I think

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: We have, somewhere, great. We have seven I think
    reason: ''
```

</details>

**Line 94** · looked for in `Ganesha-Puja-Troinex-Switzerland-DP` at 2:59:57 · witness: srt+whisper

> people. How many are there? Alright, we can manage. Who else is there? All the married ladies come forward.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: people. How many are there? Alright, we can manage. Who else is there? All the married ladies come forward.
    reason: ''
```

</details>

## Not in transcript (14)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 66** · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:58:04 · witness: srt+whisper

> the round blades. This is the round one,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: the round blades. This is the round one,
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 66** · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:59:38 · witness: srt+whisper

> Mother, this is used for Easter What Easter [UNCLEAR] challenger put the eggs in this kind of grass for the children Is it? Yogi: Not in England

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: 'Mother, this is used for Easter What Easter [UNCLEAR] challenger put the eggs in this kind of grass for the children Is it? Yogi: Not in England'
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 78** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:07:44 · witness: srt+whisper

> Tell them not to drop. Just to put it there. So they

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Tell them not to drop. Just to put it there. So they
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 80** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:10:36 · witness: srt+whisper

> cold water for them to wash My Feet. You have to wash My Feet. You have to rub. You have to rub My Feet hard, hard. Rub it. Rub it. You rub My right, and

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: cold water for them to wash My Feet. You have to wash My Feet. You have to rub. You have to rub My Feet hard, hard. Rub it. Rub it. You rub My right, and
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 84** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:21:01 · witness: srt+whisper

> that will absorb easily. Finished with towels. One on top. Now, what is it, Gavin?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: that will absorb easily. Finished with towels. One on top. Now, what is it, Gavin?
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 84** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:21:51 · witness: srt+whisper

> They've asked to ask for Your Feet. All right. You come here. Let

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: They've asked to ask for Your Feet. All right. You come here. Let
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 84** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:24:47 · witness: srt+whisper

> Pour Me some water in the hand. See, there's a spoon here somewhere, a spoon. So do that. You have to pour it there, then pour more

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Pour Me some water in the hand. See, there's a spoon here somewhere, a spoon. So do that. You have to pour it there, then pour more
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 85** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:25:14 · witness: srt+whisper

> all right? Now, what is it? Same thing is about Amrut. Yogi: Now we make the bath of five nectars. It's called the Panchamrut, the five nectars.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: 'all right? Now, what is it? Same thing is about Amrut. Yogi: Now we make the bath of five nectars. It''s called the Panchamrut, the five nectars.'
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 85** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:27:48 · witness: srt+whisper

> it's better. See, because they are now heating up. What

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: it's better. See, because they are now heating up. What
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 85** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:33:57 · witness: srt+whisper

> Thank you. Vibrations are very nice. Now, bring the towels. Give her one, give her one towel. Done. Such vibrations there, and the

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Thank you. Vibrations are very nice. Now, bring the towels. Give her one, give her one towel. Done. Such vibrations there, and the
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 88** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:38:32 · witness: srt+whisper

> You see now, what you have to put is all this First

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: You see now, what you have to put is all this First
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 94** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:59:31 · witness: srt+whisper

> Now let's have two sets of people. All of you can be seated. How many there are? All right. We can manage everybody. Who else is there? Good.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Now let's have two sets of people. All of you can be seated. How many there are? All right. We can manage everybody. Who else is there? Good.
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 94** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:59:57 · witness: srt+whisper

> all use these bangles. There's some bangles. All right. Bangles. You see, pass it round to all the ladies one by one, and then these bangles are there. There's another one green also.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: all use these bangles. There's some bangles. All right. Bangles. You see, pass it round to all the ladies one by one, and then these bangles are there. There's another one green also.
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

**Near line 94** · `Ganesha-Puja-Troinex-Switzerland-DP` at 3:04:03 · witness: srt+whisper

> All the rest, we can fill it up now.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: All the rest, we can fill it up now.
    video: Ganesha-Puja-Troinex-Switzerland-DP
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

**Lines 79–80** · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:09:28 · witness: whisper

> It’s just started, a few minutes! Shri Mataji: It’s a

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'It’s just started, a few minutes! Shri Mataji: It’s a'
    video: Ganesha-Puja-Troinex-Switzerland-DP
    reason: ''
```

</details>

<details>
<summary>Wording (90) — listed only, does not decide the verdict</summary>

- line 11 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:58 · is, who -> is a... who
- line 11 · `Ganesha-Puja-Troinex-Switzerland-DP` at 4:18 · Great!… Exactly, -> Great! May God bless you. Exactly,
- line 15 · `Ganesha-Puja-Troinex-Switzerland-DP` at 16:48 · colour -> color
- line 15 · `Ganesha-Puja-Troinex-Switzerland-DP` at 18:37 · you, how -> you see, how
- line 28 · `Ganesha-Puja-Troinex-Switzerland-DP` at 41:28 · yogi, they -> yogi, you see they
- line 28 · `Ganesha-Puja-Troinex-Switzerland-DP` at 44:43 · analysing, -> analyzing,
- line 30 · `Ganesha-Puja-Troinex-Switzerland-DP` at 49:06 · feet, and -> feet is, and
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 54:28 · colour -> color
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 54:33 · foetus, -> fetus,
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 54:36 · colour -> color
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 55:36 · colour -> color
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 56:56 · colour -> color
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 56:56 · foetus, -> fetus,
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 57:03 · coloured -> colored
- line 34 · `Ganesha-Puja-Troinex-Switzerland-DP` at 57:24 · chaste, -> changed
- line 37 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:03:00 · understand. She -> understand, you see. She
- line 47 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:23:49 · now, even -> now, you see, even
- line 47 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:24:27 · thud. And -> thud, you see. And
- line 47 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:27:58 · everything. We -> everything. You see, we
- line 58 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:35:43 · fun. So, -> fun, you see? So
- line 58 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:37:26 · thing – and -> thing, you see and
- line 58 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:39:20 · mountain. Because -> mountain, you see. Because
- line 65 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:56:16 · I’ve -> I have
- line 65 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:56:20 · Mine. -> Mine about Him.
- line 66 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:57:40 · You -> He
- line 66 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:57:54 · They are -> which has
- line 66 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:58:00 · take out -> take it out,
- line 66 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:58:18 · the -> they're
- line 66 · `Ganesha-Puja-Troinex-Switzerland-DP` at 1:58:48 · Now -> No,
- line 72 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:00:14 · you. Just tie -> you. Tie
- line 73 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:01:21 · Alright. -> All right.
- line 73 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:01:36 · Me, -> him.
- line 73 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:01:44 · alright? -> all right?
- line 73 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:02:23 · Alright, -> All right,
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:06:12 · I’ve -> I have
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:06:32 · Now -> just
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:06:41 · They have -> how
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:06:43 · Ask (unclear) to -> Ask Lawrence to
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:07:05 · The other one, -> the one
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:07:05 · camera. Come along. Come -> camera? Come
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:08:38 · Chaturdashi, could -> Chaturdashi, it could
- line 78 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:09:02 · it is. -> But
- line 80 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:10:51 · part, yes -> part, the lower part. Rub it, yes,
- line 80 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:13:07 · realise -> realize
- line 83 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:16:51 · are to -> should
- line 83 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:16:57 · Me. Alright. You -> Me. You
- line 83 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:17:32 · he says, alright? -> he's saying, all right?
- line 83 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:17:45 · reading, listen -> reading. Now listen
- line 83 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:19:23 · meansawakening -> means awakening
- line 84 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:21:45 · do of -> wash
- line 84 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:21:57 · free. You -> free sometimes. You
- line 84 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:22:06 · hard, -> out,
- line 84 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:22:15 · Alright? -> all right?
- line 84 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:22:24 · her -> them
- line 85 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:25:09 · mantras. (Two ladies come to wash Her Feet. One small spoonful of water is put on Shri Mataji’s hands. She puts the drops into Her mouth and on Her Sahasrara) So -> water. This is
- line 85 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:25:14 · So your -> so that your
- line 85 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:26:48 · milk. Milk -> milk, but little hot milk.
- line 85 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:31:54 · sugar in -> sugar I think, in
- line 88 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:38:30 · married? (laughter). You -> married? It's just you
- line 88 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:38:30 · You just have -> you have
- line 88 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:39:10 · Kum Kum -> kumkum
- line 89 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:43:53 · I’ll -> I
- line 91 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:53:40 · beginning. Who? Barbara -> beginning: Barbara
- line 93 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:56:54 · For -> small
- line 93 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:56:54 · boys, alright? -> boy, all right?
- line 93 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:56:57 · this can -> this we can
- line 94 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:58:36 · have some something to eat. Get him something -> have something
- line 94 · `Ganesha-Puja-Troinex-Switzerland-DP` at 2:59:53 · Alright. -> All right.
- line 94 · `Ganesha-Puja-Troinex-Switzerland-DP` at 3:00:34 · Alright, -> All right,
- line 94 · `Ganesha-Puja-Troinex-Switzerland-DP` at 3:00:51 · you have to put -> you put
- line 15 · `Ganesha-Puja-Talk-Innocence-Joy` at 12:16 · colour -> color
- line 28 · `Ganesha-Puja-Talk-Innocence-Joy` at 36:55 · yogi, they -> yogi, you see they
- line 30 · `Ganesha-Puja-Talk-Innocence-Joy` at 44:33 · feet, and -> feet is, and
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 49:55 · colour -> color
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 50:00 · foetus, -> fetus,
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 50:04 · colour -> color
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 51:03 · colour -> color
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 52:23 · colour -> color
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 52:23 · foetus, -> fetus,
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 52:28 · colour, -> color,
- line 34 · `Ganesha-Puja-Talk-Innocence-Joy` at 52:30 · coloured -> colored
- line 37 · `Ganesha-Puja-Talk-Innocence-Joy` at 58:27 · understand. She -> understand, you see. She
- line 47 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:19:16 · now, even -> now, you see, even
- line 47 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:19:54 · thud. And -> thud, you see. And
- line 47 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:23:25 · everything. We -> everything. You see, we
- line 58 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:31:10 · fun. So, -> fun, you see? So
- line 58 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:31:12 · it, that -> it, you see, that
- line 58 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:32:53 · thing – and -> thing, you see and
- line 58 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:34:48 · mountain. Because -> mountain, you see. Because
- line 65 · `Ganesha-Puja-Talk-Innocence-Joy` at 1:50:50 · all that, -> all right.

</details>
