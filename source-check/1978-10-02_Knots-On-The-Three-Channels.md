# EN source check: 1978-10-02_Knots-On-The-Three-Channels

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Knots-In-The-3-Channels-London-NITL-HD`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 134** · looked for in `Knots-In-The-3-Channels-London-NITL-HD` at 1:31:06 · witness: srt+whisper

> I know what is happening to them. They tell lies. Who are you telling lies?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: I know what is happening to them. They tell lies. Who are you telling lies?
    reason: ''
```

</details>

<details>
<summary>Wording (1) — listed only, does not decide the verdict</summary>

- line 21 · `Knots-In-The-3-Channels-London-NITL-HD` at 9:39 · outward, -> matter,

</details>
