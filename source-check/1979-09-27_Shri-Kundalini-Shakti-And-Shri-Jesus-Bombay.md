# EN source check: 1979-09-27_Shri-Kundalini-Shakti-And-Shri-Jesus-Bombay

**attention** — 5 findings need a person: 5 not in video.

## Sources read

- `transcript_en.txt`
- `Kundalini-Aur-Yeshu-Krist-Mumbai-NITL-HD`: `final/en.srt`, without whisper

## Not in video (5)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 74** · looked for in `Kundalini-Aur-Yeshu-Krist-Mumbai-NITL-HD` at 35:01 · witness: srt

> the case that just because someone says 'I am Jesus Christ' he will become

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: the case that just because someone says 'I am Jesus Christ' he will become
    reason: ''
```

</details>

**Line 80** · looked for in `Kundalini-Aur-Yeshu-Krist-Mumbai-NITL-HD` at 38:55 · witness: srt

> If a person does not become steady upon it, then

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: If a person does not become steady upon it, then
    reason: ''
```

</details>

**Line 81** · looked for in `Kundalini-Aur-Yeshu-Krist-Mumbai-NITL-HD` at 39:03 · witness: srt

> become steady? When should we take it that we have

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: become steady? When should we take it that we have
    reason: ''
```

</details>

**Line 81** · looked for in `Kundalini-Aur-Yeshu-Krist-Mumbai-NITL-HD` at 39:27 · witness: srt

> then the state of Nirvikalpa, the thoughtless state,

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: then the state of Nirvikalpa, the thoughtless state,
    reason: ''
```

</details>

**Line 132** · looked for in `Kundalini-Aur-Yeshu-Krist-Mumbai-NITL-HD` at 1:05:04 · witness: srt

> people, because the energy that was flowing from within Him cured the

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: people, because the energy that was flowing from within Him cured the
    reason: ''
```

</details>
