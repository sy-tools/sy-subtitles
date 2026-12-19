# EN source check: 1982-07-11_From-Heart-to-Sahasrara

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `From-Heart-to-Sahasrara`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 91** · looked for in `From-Heart-to-Sahasrara` at 1:32:48 · witness: srt+whisper

> In Hind, hat to do.Where to go and cry.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: In Hind, hat to do.Where to go and cry.
    reason: ''
```

</details>

<details>
<summary>Wording (5) — listed only, does not decide the verdict</summary>

- line 24 · `From-Heart-to-Sahasrara` at 20:01 · colour -> color
- line 37 · `From-Heart-to-Sahasrara` at 35:03 · centers -> centres
- line 60 · `From-Heart-to-Sahasrara` at 1:00:25 · center -> centre
- line 60 · `From-Heart-to-Sahasrara` at 1:00:29 · center -> centre
- line 83 · `From-Heart-to-Sahasrara` at 1:26:28 · center -> centre

</details>
