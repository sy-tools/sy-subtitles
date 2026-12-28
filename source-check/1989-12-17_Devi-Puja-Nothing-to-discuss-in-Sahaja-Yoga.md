# EN source check: 1989-12-17_Devi-Puja-Nothing-to-discuss-in-Sahaja-Yoga

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Puja-Alibag`: `source/en.srt` and whisper
- `Puja-Talk`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 6** · looked for in `Puja-Alibag` at 2:23 · witness: srt+whisper

> First puja of India tour ’89, Alibag (India), 17 December 1989.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: First puja of India tour ’89, Alibag (India), 17 December 1989.
    reason: ''
```

</details>

<details>
<summary>Wording (3) — listed only, does not decide the verdict</summary>

- line 12 · `Puja-Alibag` at 9:14 · stupid, it doesn’t -> stupid – doesn’t
- line 9 · `Puja-Talk` at 1:39 · It’s -> Is
- line 12 · `Puja-Talk` at 6:00 · stupid, it doesn’t -> stupid – doesn’t

</details>
