# EN source check: 1988-06-18_Seminar-Day-1-Introspection-and-Meditation

**attention** — 3 findings need a person: 2 not in video, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Meditation`: `source/en.srt` and whisper
- `Talk`: `source/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 71** · looked for in `Meditation` at 11:35 · witness: srt+whisper

> Kaliutra, Kaliutra…get down. Get down. Sit down with them.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Kaliutra, Kaliutra…get down. Get down. Sit down with them.
    reason: ''
```

</details>

**Line 72** · looked for in `Meditation` at 14:07 · witness: srt

> hand [straight]All right? Good.The steps [unsure] done it.Beautiful.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: hand [straight]All right? Good.The steps [unsure] done it.Beautiful.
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

**Line 73** · `Meditation` at 14:56 · witness: whisper

> Now could you show that photograph round to see for people how they are saints. Where’s the photograph, who has got the photographs? Yes, show it round, let people see, how you are all certified…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Now could you show that photograph round to see for people how they are saints. Where’s the photograph, who has got the photographs? Yes, show it round, let people see, how you are all certified…
    video: Meditation
    reason: ''
```

</details>

<details>
<summary>Wording (15) — listed only, does not decide the verdict</summary>

- line 51 · `Meditation` at 0:25 · programmes. -> programs.
- line 53 · `Meditation` at 0:41 · He’s -> is
- line 57 · `Meditation` at 2:47 · centre -> center
- line 58 · `Meditation` at 3:57 · Realisation -> realization
- line 61 · `Meditation` at 6:28 · Now take -> Take
- line 61 · `Meditation` at 6:40 · your right -> your now right
- line 68 · `Meditation` at 10:56 · Realisation. -> realization.
- line 21 · `Talk` at 12:00 · Realisation -> Realization
- line 34 · `Talk` at 21:49 · saints, we -> saints, that we
- line 39 · `Talk` at 26:20 · Realisation -> Realization
- line 39 · `Talk` at 26:30 · behaviour. -> behavior?
- line 45 · `Talk` at 30:32 · realise. -> realize.
- line 45 · `Talk` at 30:41 · Realisation, -> Realization,
- line 47 · `Talk` at 32:02 · Realisation, -> Realization,
- line 47 · `Talk` at 32:06 · Realisation. -> Realization.

</details>
