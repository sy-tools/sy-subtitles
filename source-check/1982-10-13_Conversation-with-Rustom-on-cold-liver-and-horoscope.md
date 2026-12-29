# EN source check: 1982-10-13_Conversation-with-Rustom-on-cold-liver-and-horoscope

**attention** — 21 findings need a person: 11 not in video, 10 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Physical-Problems-Left-Side-Source-NITL`: `source/en.srt` and whisper

## Not in video (11)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 7** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 46:48 · witness: srt

> saw that humour about You. Shri Mataji: He has proved little be of a [inaudible], it’s all right,

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'saw that humour about You. Shri Mataji: He has proved little be of a [inaudible], it’s all right,'
    reason: ''
```

</details>

**Line 7** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 47:34 · witness: srt+whisper

> quite as ascendant. Dr. Rustom Ah. ‘lagna’ up to the

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: quite as ascendant. Dr. Rustom Ah. ‘lagna’ up to the
    reason: ''
```

</details>

**Line 9** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 53:03 · witness: srt

> You see, the thing is Sadashiva [Hindi] the spirit here, Agnya. Dr. Rustom: Because they said that

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'You see, the thing is Sadashiva [Hindi] the spirit here, Agnya. Dr. Rustom: Because they said that'
    reason: ''
```

</details>

**Line 9** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 53:37 · witness: srt

> It’s the whole ‘rashi’ [the Moon Sign], but you go through this. [Unsure] Dr. Rustom: One thing

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'It’s the whole ‘rashi’ [the Moon Sign], but you go through this. [Unsure] Dr. Rustom: One thing'
    reason: ''
```

</details>

**Line 11** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:00:37 · witness: srt

> just close bumbing [unsure]. Dr. Rustom: Ah, I know it. Shri Mataji: Just

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'just close bumbing [unsure]. Dr. Rustom: Ah, I know it. Shri Mataji: Just'
    reason: ''
```

</details>

**Line 17** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:10:26 · witness: srt

> Shri Mataji: They are left-sided. Dr. Rustom: Yes, they are all on left side.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Shri Mataji: They are left-sided. Dr. Rustom: Yes, they are all on left side.'
    reason: ''
```

</details>

**Line 24** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:16:07 · witness: srt+whisper

> To drink, heat one copper and drink it.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: To drink, heat one copper and drink it.
    reason: ''
```

</details>

**Line 25** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:17:54 · witness: srt

> Then I said, ” Leave it to Ganapati”. I say, this one, they put a ‘tawa’.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Then I said, ” Leave it to Ganapati”. I say, this one, they put a ‘tawa’.
    reason: ''
```

</details>

**Line 26** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:19:57 · witness: srt+whisper

> ‘maha-pa’ [biggest sin]. Shri Mataji: ‘Maha-pa’ Dr. Rustom: ‘Param-pa’. Shri Mataji: ‘Param-pa’.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '‘maha-pa’ [biggest sin]. Shri Mataji: ‘Maha-pa’ Dr. Rustom: ‘Param-pa’. Shri Mataji: ‘Param-pa’.'
    reason: ''
```

</details>

**Line 29** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:22:52 · witness: srt+whisper

> can be weakened if you put too much

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: can be weakened if you put too much
    reason: ''
```

</details>

**Line 30** · looked for in `Physical-Problems-Left-Side-Source-NITL` at 1:24:54 · witness: srt+whisper

> after names. Dr. Rustom: There are lot of them, Shri Mataji. Sahaja Yogi: Lots of them. Shri Mataji: Lots

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'after names. Dr. Rustom: There are lot of them, Shri Mataji. Sahaja Yogi: Lots of them. Shri Mataji: Lots'
    reason: ''
```

</details>

## Not in subtitles (10)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 7** · `Physical-Problems-Left-Side-Source-NITL` at 50:03 · witness: whisper

> a wave starting and the wave You are seen from the centre. Shri Mataji: Because I’m the source.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'a wave starting and the wave You are seen from the centre. Shri Mataji: Because I’m the source.'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 9** · `Physical-Problems-Left-Side-Source-NITL` at 55:16 · witness: whisper

> he has not spoken. Shri Mataji: Ketu must be somewhere, let’s see Ketu.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'he has not spoken. Shri Mataji: Ketu must be somewhere, let’s see Ketu.'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 11** · `Physical-Problems-Left-Side-Source-NITL` at 1:00:31 · witness: whisper

> livers are due to that. Psychologist are more exposed. Now, you shouldn’t smell

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: livers are due to that. Psychologist are more exposed. Now, you shouldn’t smell
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 15** · `Physical-Problems-Left-Side-Source-NITL` at 1:03:04 · witness: whisper

> I’m not dealing with astrology as such. Dr. Rustom: Acha [well], You are

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'I’m not dealing with astrology as such. Dr. Rustom: Acha [well], You are'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 17** · `Physical-Problems-Left-Side-Source-NITL` at 1:09:16 · witness: whisper

> many theories, but probably the Indians are more

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: many theories, but probably the Indians are more
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 23** · `Physical-Problems-Left-Side-Source-NITL` at 1:15:28 · witness: whisper

> And the liver burns out and becomes cold [inaudible]. Shri Mataji: Yes,

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'And the liver burns out and becomes cold [inaudible]. Shri Mataji: Yes,'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 25** · `Physical-Problems-Left-Side-Source-NITL` at 1:16:53 · witness: whisper

> to use in Derby was, when I use to burn the Agarbattis

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: to use in Derby was, when I use to burn the Agarbattis
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 25** · `Physical-Problems-Left-Side-Source-NITL` at 1:17:10 · witness: whisper

> is type of earth which you get. Shri Mataji: Its one of the mud’s

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'is type of earth which you get. Shri Mataji: Its one of the mud’s'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Lines 27–28** · `Physical-Problems-Left-Side-Source-NITL` at 1:21:01 · witness: whisper

> good, it is very sensitive. Then it could come if you are with a woman who is possessed. Dr. Rustom: Or mad. Shri Mataji: Or mad, or a woman who is over-aggressive.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'good, it is very sensitive. Then it could come if you are with a woman who is possessed. Dr. Rustom: Or mad. Shri Mataji: Or mad, or a woman who is over-aggressive.'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

**Line 30** · `Physical-Problems-Left-Side-Source-NITL` at 1:24:42 · witness: whisper

> in your language. Dr. Rustom: There so many myositis, [inaudible] What are the other muscle diseases? There is polymyositis. Sahaja Yogi: They are even changing the

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'in your language. Dr. Rustom: There so many myositis, [inaudible] What are the other muscle diseases? There is polymyositis. Sahaja Yogi: They are even changing the'
    video: Physical-Problems-Left-Side-Source-NITL
    reason: ''
```

</details>

<details>
<summary>Wording (88) — listed only, does not decide the verdict</summary>

- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 46:26 · and -> with
- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 47:13 · house you see. -> house - see
- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 47:51 · by certain -> by a certain
- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 48:23 · in -> and
- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 48:27 · near -> mere
- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 49:31 · I -> you
- line 7 · `Physical-Problems-Left-Side-Source-NITL` at 49:53 · colour, -> color,
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 50:07 · things are like -> things like
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 50:37 · Actually, Shri Mataji- Shri -> Actually Shri
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 50:58 · own -> owned
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 51:03 · Shri Mataji: Now, it -> No, I
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 51:13 · from -> for
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 51:13 · when -> even
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 51:33 · have made, Shri -> have Shri
- line 8 · `Physical-Problems-Left-Side-Source-NITL` at 51:33 · is the English -> is, English
- line 9 · `Physical-Problems-Left-Side-Source-NITL` at 52:28 · Ketu [south lunar node]? Shri Mataji: Ketu. -> Ketu? - And Ketu...
- line 9 · `Physical-Problems-Left-Side-Source-NITL` at 53:54 · No, the Lord -> No, Lord
- line 10 · `Physical-Problems-Left-Side-Source-NITL` at 55:59 · cases “. It means -> cases; Means,
- line 10 · `Physical-Problems-Left-Side-Source-NITL` at 55:59 · its -> it's
- line 11 · `Physical-Problems-Left-Side-Source-NITL` at 56:15 · sicknesses has come -> sicknesses come
- line 11 · `Physical-Problems-Left-Side-Source-NITL` at 56:26 · problem, -> problems,
- line 11 · `Physical-Problems-Left-Side-Source-NITL` at 56:31 · centre. -> center.
- line 11 · `Physical-Problems-Left-Side-Source-NITL` at 57:15 · Shri Mataji: They are -> They're
- line 11 · `Physical-Problems-Left-Side-Source-NITL` at 59:30 · liver, even -> liver, if, even
- line 11 · `Physical-Problems-Left-Side-Source-NITL` at 1:00:47 · meat, -> Me today
- line 13 · `Physical-Problems-Left-Side-Source-NITL` at 1:01:44 · and -> or
- line 13 · `Physical-Problems-Left-Side-Source-NITL` at 1:02:08 · state. See, a -> stage. Say
- line 13 · `Physical-Problems-Left-Side-Source-NITL` at 1:02:27 · become an active -> become active
- line 13 · `Physical-Problems-Left-Side-Source-NITL` at 1:02:35 · cannot be simultaneous. -> cannot
- line 14 · `Physical-Problems-Left-Side-Source-NITL` at 1:02:41 · will -> would
- line 15 · `Physical-Problems-Left-Side-Source-NITL` at 1:03:12 · who is -> who's
- line 15 · `Physical-Problems-Left-Side-Source-NITL` at 1:03:19 · that, is -> that, definitely is
- line 15 · `Physical-Problems-Left-Side-Source-NITL` at 1:04:03 · certainly becomes -> suddenly become
- line 15 · `Physical-Problems-Left-Side-Source-NITL` at 1:04:10 · see. The same -> see. Same
- line 16 · `Physical-Problems-Left-Side-Source-NITL` at 1:04:31 · vibrately -> vibratory
- line 16 · `Physical-Problems-Left-Side-Source-NITL` at 1:04:42 · all right? -> alright?
- line 16 · `Physical-Problems-Left-Side-Source-NITL` at 1:05:37 · them. -> that
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:07:00 · side -> left-sided
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:08:12 · theses -> these
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:08:33 · their -> that
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:08:53 · cirrhosis, cancer? -> cirrhosis and cancer
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:09:23 · nature. You see, -> nature. See,
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:09:35 · onto -> to
- line 17 · `Physical-Problems-Left-Side-Source-NITL` at 1:09:51 · centre, -> center
- line 18 · `Physical-Problems-Left-Side-Source-NITL` at 1:11:19 · starts up in -> starts in
- line 18 · `Physical-Problems-Left-Side-Source-NITL` at 1:11:30 · in the protein -> in protein
- line 18 · `Physical-Problems-Left-Side-Source-NITL` at 1:11:39 · see, though -> see so, though
- line 18 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:00 · Shri Mataji: It -> That
- line 18 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:08 · produces. Dr. Rustom: It produces -> produces? - Produces,
- line 19 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:20 · Also, it removes -> also removes
- line 19 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:33 · the vegetarians are frail -> a vegetarian suffering
- line 19 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:46 · than -> but
- line 19 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:46 · things- Dr. Rustom: Potatoes. -> things Potatoes
- line 19 · `Physical-Problems-Left-Side-Source-NITL` at 1:12:52 · these things, -> this thing,
- line 20 · `Physical-Problems-Left-Side-Source-NITL` at 1:13:39 · of liver -> of the liver
- line 20 · `Physical-Problems-Left-Side-Source-NITL` at 1:13:55 · ‘rooties’, -> rotis
- line 20 · `Physical-Problems-Left-Side-Source-NITL` at 1:14:11 · diet, so -> diet and so
- line 20 · `Physical-Problems-Left-Side-Source-NITL` at 1:14:11 · they may become -> they're becoming
- line 21 · `Physical-Problems-Left-Side-Source-NITL` at 1:14:27 · this -> these
- line 21 · `Physical-Problems-Left-Side-Source-NITL` at 1:14:27 · this -> is
- line 24 · `Physical-Problems-Left-Side-Source-NITL` at 1:16:03 · left-sided -> side
- line 24 · `Physical-Problems-Left-Side-Source-NITL` at 1:16:33 · for the children -> for children,
- line 25 · `Physical-Problems-Left-Side-Source-NITL` at 1:17:39 · adjwain -> ajwain
- line 25 · `Physical-Problems-Left-Side-Source-NITL` at 1:17:39 · have -> has
- line 25 · `Physical-Problems-Left-Side-Source-NITL` at 1:18:01 · adjwain -> ajwain
- line 27 · `Physical-Problems-Left-Side-Source-NITL` at 1:20:55 · the -> a
- line 29 · `Physical-Problems-Left-Side-Source-NITL` at 1:21:51 · overactivity -> over-activity
- line 29 · `Physical-Problems-Left-Side-Source-NITL` at 1:22:02 · this. You see, -> this. See,
- line 29 · `Physical-Problems-Left-Side-Source-NITL` at 1:22:20 · I have -> I've
- line 29 · `Physical-Problems-Left-Side-Source-NITL` at 1:22:42 · from the Right -> from right
- line 29 · `Physical-Problems-Left-Side-Source-NITL` at 1:22:42 · into the Left -> into Left
- line 29 · `Physical-Problems-Left-Side-Source-NITL` at 1:22:58 · kind -> kinds
- line 30 · `Physical-Problems-Left-Side-Source-NITL` at 1:23:45 · up, you see, -> up see,
- line 30 · `Physical-Problems-Left-Side-Source-NITL` at 1:24:02 · that -> what
- line 31 · `Physical-Problems-Left-Side-Source-NITL` at 1:25:31 · candle? That Ganesha- Shri Mataji: That’s second -> That second
- line 31 · `Physical-Problems-Left-Side-Source-NITL` at 1:27:01 · you. All right, -> view. Alright,
- line 32 · `Physical-Problems-Left-Side-Source-NITL` at 1:27:38 · father, he goes -> father goes
- line 32 · `Physical-Problems-Left-Side-Source-NITL` at 1:28:12 · The -> a
- line 32 · `Physical-Problems-Left-Side-Source-NITL` at 1:28:12 · will- Dr. Rustom: Smoke? -> will Smoke
- line 32 · `Physical-Problems-Left-Side-Source-NITL` at 1:28:19 · man, -> men,
- line 32 · `Physical-Problems-Left-Side-Source-NITL` at 1:28:19 · thing -> things
- line 33 · `Physical-Problems-Left-Side-Source-NITL` at 1:28:32 · live -> deal
- line 34 · `Physical-Problems-Left-Side-Source-NITL` at 1:29:02 · adult’s -> adult
- line 34 · `Physical-Problems-Left-Side-Source-NITL` at 1:29:13 · find it. Shri Mataji: Well, in -> find. In
- line 34 · `Physical-Problems-Left-Side-Source-NITL` at 1:29:22 · auspiciousness, this is -> auspiciousness, is
- line 34 · `Physical-Problems-Left-Side-Source-NITL` at 1:29:58 · first. You -> first class. You
- line 34 · `Physical-Problems-Left-Side-Source-NITL` at 1:30:38 · Indians, you -> Indians smell. You
- line 34 · `Physical-Problems-Left-Side-Source-NITL` at 1:30:43 · use -> used

</details>
