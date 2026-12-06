# EN source check: 1983-07-24_Guru-Puja-Awakening-The-Principle-Of-Guru

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Guru-Puja`: `source/en.srt` and whisper
- `Talk`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 71** · looked for in `Guru-Puja` at 1:06:07 · witness: srt

> You are the future and beyond the future. You are in all forms.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: You are the future and beyond the future. You are in all forms.
    reason: ''
```

</details>

<details>
<summary>Wording (1) — listed only, does not decide the verdict</summary>

- line 69 · `Guru-Puja` at 1:03:42 · Ganesha, -> Ganesh,

</details>
