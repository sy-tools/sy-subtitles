# EN source check: 1982-07-12_Shri-Bhoomi-Devi-Puja

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Bhoomi-Devi-Puja-Talk`: `source/en.srt` and whisper
- `Bhoomi-Devi-Puja`: `final/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 7** · looked for in `Bhoomi-Devi-Puja-Talk` at 0:04 · witness: srt+whisper

> The Puja is celebrated outside, on a very windy and cool day. When Shri Mataji arrives, She looks upward towards the sky. Then Shri Mataji sits down on Her chair and takes a small girl in Her arms.…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: The Puja is celebrated outside, on a very windy and cool day. When Shri Mataji arrives, She looks upward towards the sky. Then Shri Mataji sits down on Her chair and takes a small girl in Her arms.…
    reason: ''
```

</details>
