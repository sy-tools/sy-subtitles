# EN source check: 2003-12-25_Christmas-Puja

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Ganapatipule-India-DP-RAW`: `source/en.srt` and whisper
- `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 11** · looked for in `Christmas-Puja-Ganapatipule-India-DP-RAW` at 16:15 · witness: srt+whisper

> in the whole world people are knowing because of Sahaja Yoga.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: in the whole world people are knowing because of Sahaja Yoga.
    reason: ''
```

</details>
