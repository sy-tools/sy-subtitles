# EN source check: 1984-07-14_Guru-Puja-The-State-of-Guru

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Guru-Puja-Talk`: `source/en.srt` and whisper
- `Guru-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 44** · looked for in `Guru-Puja-Talk` at 52:21 · witness: srt+whisper

> that is flowing through you. So, you become the instrument of that Parabrahma. But how?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: that is flowing through you. So, you become the instrument of that Parabrahma. But how?
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 8 · `Guru-Puja-Talk` at 0:42 · person regarded -> person is regarded
- line 47 · `Guru-Puja-Talk` at 54:18 · Ganesha. -> Ganesh.
- line 8 · `Guru-Puja` at 7:37 · person regarded -> person is regarded
- line 47 · `Guru-Puja` at 1:01:12 · Ganesha. -> Ganesh.

</details>
