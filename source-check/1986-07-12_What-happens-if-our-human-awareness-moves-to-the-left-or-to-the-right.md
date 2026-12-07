# EN source check: 1986-07-12_What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right-Munich`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 6** · looked for in `What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right-Munich` at 22:05 · witness: srt+whisper

> Public Porgram, day 2, Munich, Germany, 12-07-1986

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Public Porgram, day 2, Munich, Germany, 12-07-1986
    reason: ''
```

</details>

<details>
<summary>Wording (2) — listed only, does not decide the verdict</summary>

- line 25 · `What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right-Munich` at 51:13 · Swadishthana -> Swadhisthana
- line 38 · `What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right-Munich` at 1:14:32 · Sahasrara, -> Sahastrara,

</details>
