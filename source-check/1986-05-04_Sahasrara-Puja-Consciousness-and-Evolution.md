# EN source check: 1986-05-04_Sahasrara-Puja-Consciousness-and-Evolution

**attention** — 7 findings need a person: 3 not in video, 4 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Sahasrara-Puja`: `source/en.srt` and whisper
- `Sahasrara-Puja-Talk-Consciousness-And-Evolution`: `source/en.srt` and whisper

## Not in video (3)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 14** · looked for in `Sahasrara-Puja` at 20:08 · witness: srt

> there is a conceptual, artificial understanding. For example you see the sex, which is such a natural, normal thing. There is nothing so great about it.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: there is a conceptual, artificial understanding. For example you see the sex, which is such a natural, normal thing. There is nothing so great about it.
    reason: ''
```

</details>

**Line 32** · looked for in `Sahasrara-Puja` at 57:41 · witness: srt

> granted.Gregoire: How do you say ‘take it for granted’ in French? [Gregoire goes on translating]Shri Mataji:

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'granted.Gregoire: How do you say ‘take it for granted’ in French? [Gregoire goes on translating]Shri Mataji:'
    reason: ''
```

</details>

**Line 55** · looked for in `Sahasrara-Puja` at 1:26:50 · witness: srt+whisper

> According to certain calendars, I should have come two thousand years later

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: According to certain calendars, I should have come two thousand years later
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

**Line 15** · `Sahasrara-Puja` at 21:17 · witness: whisper

> down.Gregoire: This, I have not understood, Shri Mataji.Shri Mataji: No, no, no.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'down.Gregoire: This, I have not understood, Shri Mataji.Shri Mataji: No, no, no.'
    video: Sahasrara-Puja
    reason: ''
```

</details>

**Line 35** · `Sahasrara-Puja` at 1:01:05 · witness: whisper

> right.Gregoire: But only when we are there.Shri Mataji:

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'right.Gregoire: But only when we are there.Shri Mataji:'
    video: Sahasrara-Puja
    reason: ''
```

</details>

**Line 15** · `Sahasrara-Puja-Talk-Consciousness-And-Evolution` at 15:54 · witness: whisper

> down.Gregoire: This, I have not understood, Shri Mataji.Shri Mataji: No, no, no.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'down.Gregoire: This, I have not understood, Shri Mataji.Shri Mataji: No, no, no.'
    video: Sahasrara-Puja-Talk-Consciousness-And-Evolution
    reason: ''
```

</details>

**Line 35** · `Sahasrara-Puja-Talk-Consciousness-And-Evolution` at 55:42 · witness: whisper

> right.Gregoire: But only when we are there.Shri Mataji:

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'right.Gregoire: But only when we are there.Shri Mataji:'
    video: Sahasrara-Puja-Talk-Consciousness-And-Evolution
    reason: ''
```

</details>

<details>
<summary>Wording (8) — listed only, does not decide the verdict</summary>

- line 32 · `Sahasrara-Puja` at 56:40 · somebody`s -> somebody's
- line 34 · `Sahasrara-Puja` at 59:44 · with it or -> with or
- line 35 · `Sahasrara-Puja` at 1:01:16 · them. No, no. -> them.
- line 36 · `Sahasrara-Puja` at 1:01:59 · Because the watch -> Because watch
- line 36 · `Sahasrara-Puja` at 1:02:14 · I’ve -> I
- line 32 · `Sahasrara-Puja-Talk-Consciousness-And-Evolution` at 51:17 · somebody`s -> somebody's
- line 34 · `Sahasrara-Puja-Talk-Consciousness-And-Evolution` at 54:21 · with it or -> with or
- line 35 · `Sahasrara-Puja-Talk-Consciousness-And-Evolution` at 55:53 · them. No, no. -> them.

</details>
