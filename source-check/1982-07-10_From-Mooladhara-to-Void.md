# EN source check: 1982-07-10_From-Mooladhara-to-Void

**attention** — 2 findings need a person: 2 not in video.

## Sources read

- `transcript_en.txt`
- `From-Mooladhara-to-Void`: `source/en.srt` and whisper
- `QA-after-the-Talk`: `source/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 81–83** · looked for in `From-Mooladhara-to-Void` at 1:15:50 · witness: srt+whisper

> Yogi explains the question of a seeker: Can you explain the difference between Sahaja Yoga and Kriya Yoga? Shri Mataji: Oh! In a way it is just the same or in a way it is juxtaposition. Like I would…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Yogi explains the question of a seeker: Can you explain the difference between Sahaja Yoga and Kriya Yoga? Shri Mataji: Oh! In a way it is just the same or in a way it is juxtaposition. Like I would…'
    reason: ''
```

</details>

**Lines 89–98** · looked for in `QA-after-the-Talk` at 5:41 · witness: srt+whisper

> Both the hands and close your eyes. Please don’t keep your eyes open. That’s important. Again, the same Kriya Yoga as you were saying, when the Kundalini rises, first time when She touches this…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Both the hands and close your eyes. Please don’t keep your eyes open. That’s important. Again, the same Kriya Yoga as you were saying, when the Kundalini rises, first time when She touches this…
    reason: ''
```

</details>
