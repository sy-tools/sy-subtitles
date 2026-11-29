# EN source check: 1998-12-14_The-Revival-of-Indian-Spirituality

**attention** — 4 findings need a person: 2 not in video, 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `The-Revival-of-Indian-Spirituality`: `source/en.srt` and whisper
- `The-Revival-Of-Indian-Spirituality-Delhi-NITL-RAW`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 54** · looked for in `The-Revival-of-Indian-Spirituality` at 52:54 · witness: whisper

> You are not getting. Keep your feet on the ground. Your feet should be on the ground. Yes, now? It’s done, you have got it. No? Yes, just find out. Ok, they will

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: You are not getting. Keep your feet on the ground. Your feet should be on the ground. Yes, now? It’s done, you have got it. No? Yes, just find out. Ok, they will
    reason: ''
```

</details>

**Lines 57–59** · looked for in `The-Revival-of-Indian-Spirituality` at 54:19 · witness: whisper

> Why he is not getting himself? Indians get it very fast. But they don’t get established. Others get established. The reason is that they have great importance for it. It will happen son, will happen.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Why he is not getting himself? Indians get it very fast. But they don’t get established. Others get established. The reason is that they have great importance for it. It will happen son, will happen.
    reason: ''
```

</details>

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 22** · `The-Revival-of-Indian-Spirituality` at 30:39 · witness: whisper

> Why should we worry that what’s happening in Russia.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Why should we worry that what’s happening in Russia.
    video: The-Revival-of-Indian-Spirituality
    reason: ''
```

</details>

**Line 42** · `The-Revival-of-Indian-Spirituality` at 42:44 · witness: whisper

> And for five miles, before five miles I felt the vibrations.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: And for five miles, before five miles I felt the vibrations.
    video: The-Revival-of-Indian-Spirituality
    reason: ''
```

</details>

<details>
<summary>Wording (38) — listed only, does not decide the verdict</summary>

- line 10 · `The-Revival-of-Indian-Spirituality` at 10:35 · comes -> come
- line 10 · `The-Revival-of-Indian-Spirituality` at 10:52 · bodies, the -> body,
- line 10 · `The-Revival-of-Indian-Spirituality` at 12:08 · I am -> I'm
- line 10 · `The-Revival-of-Indian-Spirituality` at 12:49 · there is -> there's
- line 10 · `The-Revival-of-Indian-Spirituality` at 13:23 · being -> beings
- line 10 · `The-Revival-of-Indian-Spirituality` at 13:46 · the -> a
- line 10 · `The-Revival-of-Indian-Spirituality` at 14:20 · to -> through
- line 11 · `The-Revival-of-Indian-Spirituality` at 15:18 · Your -> the
- line 11 · `The-Revival-of-Indian-Spirituality` at 15:18 · centre -> center
- line 11 · `The-Revival-of-Indian-Spirituality` at 16:28 · ones -> once
- line 11 · `The-Revival-of-Indian-Spirituality` at 16:38 · centre -> center
- line 11 · `The-Revival-of-Indian-Spirituality` at 16:53 · judgement -> judgment,
- line 11 · `The-Revival-of-Indian-Spirituality` at 17:07 · centers -> center
- line 11 · `The-Revival-of-Indian-Spirituality` at 17:26 · centre -> center
- line 11 · `The-Revival-of-Indian-Spirituality` at 17:35 · This is -> it's
- line 11 · `The-Revival-of-Indian-Spirituality` at 18:58 · Ones this -> Once it
- line 11 · `The-Revival-of-Indian-Spirituality` at 19:21 · may be -> maybe
- line 11 · `The-Revival-of-Indian-Spirituality` at 19:40 · sutler -> subtler
- line 11 · `The-Revival-of-Indian-Spirituality` at 19:54 · sutler -> subtler
- line 11 · `The-Revival-of-Indian-Spirituality` at 20:22 · of. -> about
- line 11 · `The-Revival-of-Indian-Spirituality` at 20:24 · ones -> once
- line 17 · `The-Revival-of-Indian-Spirituality` at 22:00 · sutler -> subtler
- line 19 · `The-Revival-of-Indian-Spirituality` at 22:54 · that’s -> does
- line 19 · `The-Revival-of-Indian-Spirituality` at 23:24 · was -> has
- line 19 · `The-Revival-of-Indian-Spirituality` at 24:16 · you will -> you'll
- line 19 · `The-Revival-of-Indian-Spirituality` at 24:24 · being -> beings
- line 19 · `The-Revival-of-Indian-Spirituality` at 24:30 · a -> the
- line 20 · `The-Revival-of-Indian-Spirituality` at 25:26 · sutler -> subtler
- line 20 · `The-Revival-of-Indian-Spirituality` at 25:41 · about -> of
- line 20 · `The-Revival-of-Indian-Spirituality` at 26:21 · transformations -> transformation
- line 20 · `The-Revival-of-Indian-Spirituality` at 26:24 · subtle. -> such.
- line 20 · `The-Revival-of-Indian-Spirituality` at 27:33 · cause -> because
- line 21 · `The-Revival-of-Indian-Spirituality` at 28:12 · filled…they had -> have
- line 21 · `The-Revival-of-Indian-Spirituality` at 28:26 · alright -> all right
- line 21 · `The-Revival-of-Indian-Spirituality` at 28:34 · you will -> you'll
- line 22 · `The-Revival-of-Indian-Spirituality` at 29:49 · While -> but
- line 24 · `The-Revival-of-Indian-Spirituality` at 34:17 · big one overall. -> rigmarole.
- line 30 · `The-Revival-of-Indian-Spirituality` at 36:40 · But -> So

</details>
