# EN source check: 1986-12-25_Christmas-Puja

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-English-Marathi-Pune-India-DP`: `source/en.srt` and whisper
- `Christmas-Puja-Talk-English-Marathi-Pune-India-DP`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 34** · looked for in `Christmas-Puja-English-Marathi-Pune-India-DP` at 18:10 · witness: srt

> Today intentionally I have spoken in the English language. Since all Pune Sahaja Yogis know English, I do not have to explain further. On the Christmas day something has to be told to them about…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Today intentionally I have spoken in the English language. Since all Pune Sahaja Yogis know English, I do not have to explain further. On the Christmas day something has to be told to them about…
    reason: ''
```

</details>
