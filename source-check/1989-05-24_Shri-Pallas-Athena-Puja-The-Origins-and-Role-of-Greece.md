# EN source check: 1989-05-24_Shri-Pallas-Athena-Puja-The-Origins-and-Role-of-Greece

**attention** — 3 findings need a person: 3 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece`: `source/en.srt` and whisper
- `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece`: `source/en.srt` and whisper

## Not in subtitles (3)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 65** · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 47:44 · witness: whisper

> So, I said, “Why do you call it Mumbai?” They said,

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So, I said, “Why do you call it Mumbai?” They said,
    video: Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece
    reason: ''
```

</details>

**Line 65** · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 50:37 · witness: whisper

> So, I said, “Why do you call it Mumbai?” They said,

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So, I said, “Why do you call it Mumbai?” They said,
    video: Pallas-Athena-Puja-The-Origins-and-Role-of-Greece
    reason: ''
```

</details>

**Lines 81–85** · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 57:33 · witness: whisper

> End of Video Now, what we can do is to have some… we have musicians luckily. You helped me so much in… I must say I’m very thankful to you for helping me in Spain. They all got Realisation because…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: End of Video Now, what we can do is to have some… we have musicians luckily. You helped me so much in… I must say I’m very thankful to you for helping me in Spain. They all got Realisation because…
    video: Pallas-Athena-Puja-The-Origins-and-Role-of-Greece
    reason: ''
```

</details>

<details>
<summary>Wording (15) — listed only, does not decide the verdict</summary>

- line 23 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 14:48 · an -> a
- line 33 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 22:21 · Sahasrara, -> Sahastrara,
- line 39 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 28:11 · when… and you -> when… you
- line 42 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 31:17 · around -> round
- line 47 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 34:59 · Christ -> Socrates
- line 63 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 44:57 · not. First. I -> not. I
- line 65 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 47:23 · Mumbai. Mumbai -> Mumbai. many words Mumbai
- line 65 · `Pallas-Athena-Puja-Talk-The-Origins-and-Role-of-Greece` at 47:32 · is Mother, -> is the Mother,
- line 14 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 10:36 · from the philosophy -> from philosophy
- line 23 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 17:41 · an -> a
- line 33 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 25:14 · Sahasrara, -> Sahastrara,
- line 39 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 31:04 · when… and you -> when… you
- line 42 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 34:09 · around -> round
- line 47 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 37:52 · Christ -> Socrates
- line 65 · `Pallas-Athena-Puja-The-Origins-and-Role-of-Greece` at 50:25 · is Mother, -> is the Mother,

</details>
