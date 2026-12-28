# EN source check: 1979-12-02_Guru-Puja-The-Declaration-of-Shri-Mataji

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Guru-Puja`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Shri-Guru-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 17–73** · looked for in `Shri-Guru-Puja` at 16:42 · witness: whisper

> Now I would like to give the books first of all. And then I’ll- about what you have got already within you. All weeping and crying should be over now. You have to wipe out the tears of others. Get…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Now I would like to give the books first of all. And then I’ll- about what you have got already within you. All weeping and crying should be over now. You have to wipe out the tears of others. Get…
    reason: ''
```

</details>

<details>
<summary>Wording (2) — listed only, does not decide the verdict</summary>

- line 6 · `Shri-Guru-Puja` at 0:21 · call it? Is -> call, is
- line 7 · `Shri-Guru-Puja` at 2:21 · live for -> live very... for

</details>
