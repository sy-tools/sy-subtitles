# EN source check: 1990-03-20_Eve-of-Birthday-Puja-Talk-to-Sahaja-Yogis-Dont-create-groups

**attention** — 11 findings need a person: 8 not in video, 3 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW`: `source/en.srt` and whisper

## Not in video (8)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 98–99** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 48:45 · witness: srt+whisper

> I thought they would be sent on to your house. Shri Mataji: Yes,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'I thought they would be sent on to your house. Shri Mataji: Yes,'
    reason: ''
```

</details>

**Lines 101–109** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 49:31 · witness: srt+whisper

> She’s still on the road Shri Mataji. Shri Mataji: Alright. Lynn, is she here? Stephen Taylor: Lynn. From Brisbane? Shri Mataji: Lynn from Brisbane. Stephen Taylor: She’s still coming. Cheryl? Yogi:…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'She’s still on the road Shri Mataji. Shri Mataji: Alright. Lynn, is she here? Stephen Taylor: Lynn. From Brisbane? Shri Mataji: Lynn from Brisbane. Stephen Taylor: She’s still coming. Cheryl? Yogi:…'
    reason: ''
```

</details>

**Lines 114–119** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 51:37 · witness: srt

> All the same size. Shri Mataji: Alright, may God bless you. Yogi: Brisbane? Shri Mataji: On behalf, alright? Stephen Taylor: Wollongong. Is Brian here? Newcastle? Sydney? Ah. Sydney. Eight…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'All the same size. Shri Mataji: Alright, may God bless you. Yogi: Brisbane? Shri Mataji: On behalf, alright? Stephen Taylor: Wollongong. Is Brian here? Newcastle? Sydney? Ah. Sydney. Eight…'
    reason: ''
```

</details>

**Lines 122–129** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 55:36 · witness: srt

> Then Canberra? Stephen Taylor: Have I forgotten anybody? Canberra. He’s not here. Shri Mataji: Alright, take it off. Stephen Taylor: There’s no one here from Canberra? Amazing! Yogi: Auckland?…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Then Canberra? Stephen Taylor: Have I forgotten anybody? Canberra. He’s not here. Shri Mataji: Alright, take it off. Stephen Taylor: There’s no one here from Canberra? Amazing! Yogi: Auckland?…'
    reason: ''
```

</details>

**Lines 139–144** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 59:06 · witness: srt+whisper

> My father is here. Which one? Shridhara: I can’t find him. Shri Mataji: Yes, just find him! Shridhara: He’s in deep, deep, deep, deep sleep. Shri Mataji: He’s in deep, deep,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'My father is here. Which one? Shridhara: I can’t find him. Shri Mataji: Yes, just find him! Shridhara: He’s in deep, deep, deep, deep sleep. Shri Mataji: He’s in deep, deep,'
    reason: ''
```

</details>

**Lines 147–148** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 1:00:19 · witness: srt+whisper

> I think I can ride horses because I have these thick shoes on. Hats, hats. Yogini: Hats for riding horses.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'I think I can ride horses because I have these thick shoes on. Hats, hats. Yogini: Hats for riding horses.'
    reason: ''
```

</details>

**Line 150** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 1:00:26 · witness: srt+whisper

> Where do you get a hat for my head? That hat doesn’t fit me now!

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Where do you get a hat for my head? That hat doesn’t fit me now!
    reason: ''
```

</details>

**Lines 153–155** · looked for in `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 1:00:59 · witness: srt+whisper

> How about Mataji? Yogis: Bolo Jaganmata shri Nirmala Devi ki jay! Shridhara: Bye bye.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'How about Mataji? Yogis: Bolo Jaganmata shri Nirmala Devi ki jay! Shridhara: Bye bye.'
    reason: ''
```

</details>

## Not in subtitles (3)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 89** · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 47:50 · witness: whisper

> And I don’t think Canberra is here either.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: And I don’t think Canberra is here either.
    video: Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW
    reason: ''
```

</details>

**Lines 90–92** · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 47:59 · witness: whisper

> Who have we left out? Adelaide. Shri Mataji: Adelaide. Stephen Taylor: Where is he? Max?

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'Who have we left out? Adelaide. Shri Mataji: Adelaide. Stephen Taylor: Where is he? Max?'
    video: Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW
    reason: ''
```

</details>

**Line 94** · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 48:27 · witness: whisper

> We have given you four macadamia nut trees, they are outside in a box

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: We have given you four macadamia nut trees, they are outside in a box
    video: Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (29) — listed only, does not decide the verdict</summary>

- line 11 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 6:28 · alright, -> all right,
- line 12 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 7:06 · You -> We
- line 16 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 9:50 · here. And I -> here. I
- line 17 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 11:11 · alright. -> all right;
- line 19 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 12:46 · centres -> centers
- line 19 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 12:54 · something, a big -> something, big
- line 24 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 16:00 · your -> a
- line 25 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 18:08 · to go. -> it,
- line 26 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 18:49 · accident. He met -> accident. Met
- line 28 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 19:24 · I have -> I’ve
- line 28 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 19:35 · all – epilepsy, -> all – say epilepsy,
- line 31 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 21:18 · off, and they -> off, they
- line 31 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 21:18 · much. The first -> much. First
- line 31 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 21:47 · nobody’s -> nobody
- line 35 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 23:41 · pins, like -> pins, you see, like
- line 35 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 23:44 · “Alright, -> “All right,
- line 37 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 25:14 · that, after -> that is. After
- line 39 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 26:42 · Self-realised, -> self-realized,
- line 43 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 27:48 · realised -> realized
- line 46 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 30:29 · then the ocean -> then ocean
- line 56 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 35:44 · plants, animals, -> plants, of animals,
- line 61 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 38:55 · just now, up -> just up
- line 71 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 42:51 · alright. -> all right.
- line 75 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 43:53 · Alright? -> All right?
- line 77 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 44:29 · Sahaj Yog, -> Sahaja Yoga,
- line 77 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 44:36 · pub! -> pub! All right.
- line 80 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 45:33 · buy you something -> buy something
- line 111 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 51:25 · alright. -> all right.
- line 132 · `Talk-to-Sahaja-Yogis-Sydney-Australia-DP-RAW` at 58:33 · Alright? -> All right?

</details>
