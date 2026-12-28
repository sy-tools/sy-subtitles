# EN source check: 1996-12-25_Christmas-Puja-The-Mothers-Culture

**attention** — 2 findings need a person: 1 not in video, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Talk-The-Mothers-Culture`: `source/en.srt` and whisper
- `Christmas-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 6–8** · looked for in `Christmas-Puja-Talk-The-Mothers-Culture` at 0:04 · witness: srt+whisper

> S H R I M A T A J I N I R M A L A D E V I Christmas Puja Ganapatipule (India), 25 December 1996

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: S H R I M A T A J I N I R M A L A D E V I Christmas Puja Ganapatipule (India), 25 December 1996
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

**Line 10** · `Christmas-Puja` at 1:06:45 · witness: whisper

> They believe in buying the most expensive sari: You see My conditions.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'They believe in buying the most expensive sari: You see My conditions.'
    video: Christmas-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (7) — listed only, does not decide the verdict</summary>

- line 9 · `Christmas-Puja-Talk-The-Mothers-Culture` at 16:44 · whole world, not -> whole, not
- line 9 · `Christmas-Puja-Talk-The-Mothers-Culture` at 41:22 · idea. It doesn’t -> idea. Doesn’t
- line 9 · `Christmas-Puja-Talk-The-Mothers-Culture` at 43:22 · house. You must -> house..must
- line 9 · `Christmas-Puja-Talk-The-Mothers-Culture` at 43:46 · that now, if -> that, if
- line 9 · `Christmas-Puja-Talk-The-Mothers-Culture` at 46:06 · you a choice, -> you choice,
- line 9 · `Christmas-Puja-Talk-The-Mothers-Culture` at 47:55 · then, -> them,
- line 9 · `Christmas-Puja` at 51:25 · you a choice, -> you choice,

</details>
