# EN source check: 1984-07-10_The-Experience-of-Truth-Part-IV

**attention** — 2 findings need a person: 2 not in video.

## Sources read

- `transcript_en.txt`
- `The-Experience-of-Truth-Part-4`: `source/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 7–10** · looked for in `The-Experience-of-Truth-Part-4` at 0:08 · witness: srt+whisper

> Chiswick Town Hall, London (UK), 10 July 1984. I bow to all the seekers of truth. We have had three lectures before this, about the experience of truth and today is the fourth one and the last on…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Chiswick Town Hall, London (UK), 10 July 1984. I bow to all the seekers of truth. We have had three lectures before this, about the experience of truth and today is the fourth one and the last on…
    reason: ''
```

</details>

**Lines 45–48** · looked for in `The-Experience-of-Truth-Part-4` at 51:42 · witness: srt+whisper

> So again we’ll have some questions but open the windows today its like India I tell you, it’s so hot. Again some questions please, the windows are made for England not India, can you open the thing…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: So again we’ll have some questions but open the windows today its like India I tell you, it’s so hot. Again some questions please, the windows are made for England not India, can you open the thing…
    reason: ''
```

</details>
