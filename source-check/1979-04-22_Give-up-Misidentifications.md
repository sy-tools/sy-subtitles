# EN source check: 1979-04-22_Give-up-Misidentifications

**attention** — 11 findings need a person: 5 not in video, 3 not in transcript, 1 order, 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Talk-London-UK-DP-Opt-HD`: `source/en.srt` and whisper

## Not in video (5)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 73** · looked for in `Talk-London-UK-DP-Opt-HD` at 19:19 · witness: srt+whisper

> not the literal thing of what Mataji is saying.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: not the literal thing of what Mataji is saying.
    reason: ''
```

</details>

**Line 253** · looked for in `Talk-London-UK-DP-Opt-HD` at 1:17:14 · witness: srt+whisper

> Yogi. Yes, because when we are sitting on the floor, this is much better than to be on the chair.Shri Mataji:

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Yogi. Yes, because when we are sitting on the floor, this is much better than to be on the chair.Shri Mataji:'
    reason: ''
```

</details>

**Line 253** · looked for in `Talk-London-UK-DP-Opt-HD` at 1:17:50 · witness: srt

> as you can. Here’s you?Yogi: No charge.Shri Mataji: Better is

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'as you can. Here’s you?Yogi: No charge.Shri Mataji: Better is'
    reason: ''
```

</details>

**Line 253** · looked for in `Talk-London-UK-DP-Opt-HD` at 1:18:00 · witness: srt

> then that one will work out. Just try. See!

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: then that one will work out. Just try. See!
    reason: ''
```

</details>

**Line 255** · looked for in `Talk-London-UK-DP-Opt-HD` at 1:18:46 · witness: srt

> I’ll tell you what is to be done.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: I’ll tell you what is to be done.
    reason: ''
```

</details>

## Not in transcript (3)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 125** · `Talk-London-UK-DP-Opt-HD` at 38:46 · witness: srt+whisper

> I could feel... Ahh? When I was in the plane

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: I could feel... Ahh? When I was in the plane
    video: Talk-London-UK-DP-Opt-HD
    reason: ''
```

</details>

**Near line 148** · `Talk-London-UK-DP-Opt-HD` at 44:48 · witness: srt+whisper

> I don't know what they need to find out. Ha?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: I don't know what they need to find out. Ha?
    video: Talk-London-UK-DP-Opt-HD
    reason: ''
```

</details>

**Near line 257** · `Talk-London-UK-DP-Opt-HD` at 1:19:06 · witness: srt+whisper

> problems. But the pressure should be quite a lot on that.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: problems. But the pressure should be quite a lot on that.
    video: Talk-London-UK-DP-Opt-HD
    reason: ''
```

</details>

## Order (1)

The transcript's order differs from the order spoken.

Ways out:

- The transcript is wrong: correct the order in `transcript_en.txt`. Where a finding says the passage is written again, one of the two copies goes.

**Line 130** · `Talk-London-UK-DP-Opt-HD` at 39:39 · witness: srt+whisper

> spoken away from its place: No. It doesn’t mean that they are bad. No! It doesn’t mean that they are bad.

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 163–164** · `Talk-London-UK-DP-Opt-HD` at 48:44 · witness: whisper

> It is only through Sahaja Yoga that I start feeling a lot of extra powers, a detachment from these things. But I still have a long way to go. Shri Mataji: No, no, not difficult.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'It is only through Sahaja Yoga that I start feeling a lot of extra powers, a detachment from these things. But I still have a long way to go. Shri Mataji: No, no, not difficult.'
    video: Talk-London-UK-DP-Opt-HD
    reason: ''
```

</details>

**Lines 258–289** · `Talk-London-UK-DP-Opt-HD` at 1:20:48 · witness: whisper

> Now meditate. Say the mantra of the Hamsa here. With your Vishuddhi here, would be a good idea, to the Mother Earth. It is Omkara and it becomes Christ here. So, take Omkara here. That’s why there…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Now meditate. Say the mantra of the Hamsa here. With your Vishuddhi here, would be a good idea, to the Mother Earth. It is Omkara and it becomes Christ here. So, take Omkara here. That’s why there…
    video: Talk-London-UK-DP-Opt-HD
    reason: ''
```

</details>

<details>
<summary>Wording (47) — listed only, does not decide the verdict</summary>

- line 6 · `Talk-London-UK-DP-Opt-HD` at 0:17 · Christ, you see, they -> Christ they
- line 6 · `Talk-London-UK-DP-Opt-HD` at 0:36 · way, just -> way. You just
- line 7 · `Talk-London-UK-DP-Opt-HD` at 0:52 · take, you see, the -> take the
- line 11 · `Talk-London-UK-DP-Opt-HD` at 2:16 · all right. -> alright,
- line 11 · `Talk-London-UK-DP-Opt-HD` at 2:51 · parasites on the society. If -> parasites. If
- line 12 · `Talk-London-UK-DP-Opt-HD` at 2:59 · classes -> class
- line 17 · `Talk-London-UK-DP-Opt-HD` at 4:55 · understand, you know, that -> understand that
- line 26 · `Talk-London-UK-DP-Opt-HD` at 6:07 · Here it is -> Here is,
- line 38 · `Talk-London-UK-DP-Opt-HD` at 12:03 · come, you see, then -> come, then
- line 39 · `Talk-London-UK-DP-Opt-HD` at 12:25 · They are -> They're
- line 40 · `Talk-London-UK-DP-Opt-HD` at 12:34 · are -> were
- line 46 · `Talk-London-UK-DP-Opt-HD` at 13:51 · about Mataji. -> about
- line 61 · `Talk-London-UK-DP-Opt-HD` at 15:52 · I -> I'll
- line 63 · `Talk-London-UK-DP-Opt-HD` at 17:03 · stomachs and this and that. That’s -> stomachs. That's
- line 64 · `Talk-London-UK-DP-Opt-HD` at 17:32 · I am -> I'm
- line 66 · `Talk-London-UK-DP-Opt-HD` at 17:56 · I am -> I'm
- line 66 · `Talk-London-UK-DP-Opt-HD` at 17:57 · I am -> I'm
- line 66 · `Talk-London-UK-DP-Opt-HD` at 18:16 · comes -> goes
- line 90 · `Talk-London-UK-DP-Opt-HD` at 25:33 · that… -> that... Nirguna!
- line 91 · `Talk-London-UK-DP-Opt-HD` at 25:58 · All right. -> come.Alright!
- line 97 · `Talk-London-UK-DP-Opt-HD` at 28:31 · all right, -> alright,
- line 100 · `Talk-London-UK-DP-Opt-HD` at 29:28 · tribe, the one -> tribe, one
- line 101 · `Talk-London-UK-DP-Opt-HD` at 30:11 · Indian, behaving like an Indian, all -> Indian: all
- line 112 · `Talk-London-UK-DP-Opt-HD` at 33:37 · All right? -> Alright?
- line 113 · `Talk-London-UK-DP-Opt-HD` at 33:55 · idiocy! -> idiocity!
- line 114 · `Talk-London-UK-DP-Opt-HD` at 34:01 · me Mother. That’s -> me. That's
- line 116 · `Talk-London-UK-DP-Opt-HD` at 34:38 · U.P., -> UP.,
- line 117 · `Talk-London-UK-DP-Opt-HD` at 35:17 · to take -> to sort of take
- line 123 · `Talk-London-UK-DP-Opt-HD` at 38:01 · indulging more into -> indulging into
- line 125 · `Talk-London-UK-DP-Opt-HD` at 38:36 · moment that you -> moment you
- line 126 · `Talk-London-UK-DP-Opt-HD` at 39:01 · all right. -> alright.
- line 147 · `Talk-London-UK-DP-Opt-HD` at 44:11 · would -> will
- line 147 · `Talk-London-UK-DP-Opt-HD` at 44:11 · aunts you know. -> aunts.
- line 148 · `Talk-London-UK-DP-Opt-HD` at 44:11 · Shri Mataji: (laughing) About your -> Your
- line 170 · `Talk-London-UK-DP-Opt-HD` at 50:16 · all right. -> alright.You
- line 170 · `Talk-London-UK-DP-Opt-HD` at 50:16 · all right, -> alright,
- line 171 · `Talk-London-UK-DP-Opt-HD` at 51:02 · all right. -> alright.
- line 212 · `Talk-London-UK-DP-Opt-HD` at 1:04:21 · habit, you see, or -> habit, or
- line 219 · `Talk-London-UK-DP-Opt-HD` at 1:08:55 · So, you tell -> So tell
- line 221 · `Talk-London-UK-DP-Opt-HD` at 1:10:05 · putting a heavy -> putting heavy
- line 221 · `Talk-London-UK-DP-Opt-HD` at 1:10:18 · yourself! Steady, all of you steady it. -> yourself!
- line 235 · `Talk-London-UK-DP-Opt-HD` at 1:14:19 · floor?Shri Mataji: On -> floor? On
- line 243 · `Talk-London-UK-DP-Opt-HD` at 1:15:34 · right. So, -> why.
- line 243 · `Talk-London-UK-DP-Opt-HD` at 1:15:40 · we -> you
- line 245 · `Talk-London-UK-DP-Opt-HD` at 1:15:50 · good this way. You see? All -> good! All
- line 247 · `Talk-London-UK-DP-Opt-HD` at 1:16:01 · Swadhishthana -> Swadishthana
- line 253 · `Talk-London-UK-DP-Opt-HD` at 1:17:33 · down. -> that,

</details>
