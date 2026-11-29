# EN source check: 1981-05-24_Subconscious-Supraconscious-and-Our-Correct-Ideals

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `You-Are-Your-Own-Ideals-London-NITL-HD`: `final/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 7–8** · looked for in `You-Are-Your-Own-Ideals-London-NITL-HD` at 0:01 · witness: srt+whisper

> …these people saw it and thought [they are] kind of mad people. All kinds of things that are possible. And the new theory is that mind can’t do anything. People say you better do something which is…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: …these people saw it and thought [they are] kind of mad people. All kinds of things that are possible. And the new theory is that mind can’t do anything. People say you better do something which is…
    reason: ''
```

</details>
