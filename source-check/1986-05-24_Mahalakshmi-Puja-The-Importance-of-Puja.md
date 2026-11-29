# EN source check: 1986-05-24_Mahalakshmi-Puja-The-Importance-of-Puja

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Mahalakshmi-Puja-Talk`: `source/en.srt` and whisper
- `Mahalakshmi-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 72–302** · looked for in `Mahalakshmi-Puja` at 39:20 · witness: srt

> Yes. In Spanish, Mother? Shri Mataji: In Spanish. Yogi Yes. Yogi 2: OK. Pujari? Shri Mataji: Now see the description of Shri Ganesha which was written thousands of years back. It’s translated and…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Yes. In Spanish, Mother? Shri Mataji: In Spanish. Yogi Yes. Yogi 2: OK. Pujari? Shri Mataji: Now see the description of Shri Ganesha which was written thousands of years back. It’s translated and…'
    reason: ''
```

</details>
