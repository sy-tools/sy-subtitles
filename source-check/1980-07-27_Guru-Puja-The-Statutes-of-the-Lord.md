# EN source check: 1980-07-27_Guru-Puja-The-Statutes-of-the-Lord

**attention** — 2 findings need a person: 1 not in video, 1 not in transcript.

## Sources read

- `transcript_en.txt`
- `Shri-Guru-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 69** · looked for in `Shri-Guru-Puja` at 1:06:55 · witness: srt+whisper

> Now for people who have come for the first time, they should know that puja is a thing not meant for everyone. Actually we do not get people here really…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Now for people who have come for the first time, they should know that puja is a thing not meant for everyone. Actually we do not get people here really…
    reason: ''
```

</details>

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 46** · `Shri-Guru-Puja` at 40:31 · witness: srt+whisper

> Who is there? Let them come. Alright, let them go, let them go. Let them go. Put your attention here and we will work out.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Who is there? Let them come. Alright, let them go, let them go. Let them go. Put your attention here and we will work out.
    video: Shri-Guru-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 16 · `Shri-Guru-Puja` at 10:38 · relations and everywhere; -> relations, everywhere;
- line 37 · `Shri-Guru-Puja` at 30:13 · think; Even -> think, I mean, even
- line 55 · `Shri-Guru-Puja` at 51:55 · hearts and emancipate -> hearts, emancipate
- line 68 · `Shri-Guru-Puja` at 1:07:04 · Mother. -> Mother. May God bless you.

</details>
