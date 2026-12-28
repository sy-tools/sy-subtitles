# EN source check: 1991-12-29_Shri-Lakshmi-Puja-Sea-is-your-grandfather

**attention** — 3 findings need a person: 1 not in video, 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Lakshmi-Puja-Marathi-English-Alibag-India-DP`: `source/en.srt` and whisper
- `Lakshmi-Puja-Talk-Marathi-English-Alibag-India-DP`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 6–21** · looked for in `Lakshmi-Puja-Marathi-English-Alibag-India-DP` at 14:47 · witness: srt

> To this Chalmaal village we have come many times, Mumbaikar also came many times, and many people from all over the world have come here many times. I’m glad to hear that the people stopped drinking…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: To this Chalmaal village we have come many times, Mumbaikar also came many times, and many people from all over the world have come here many times. I’m glad to hear that the people stopped drinking…
    reason: ''
```

</details>

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 48** · `Lakshmi-Puja-Marathi-English-Alibag-India-DP` at 32:58 · witness: whisper

> So today we’ll have a Lakshmi pujan, because of the Sea, and I think that will help everyone.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So today we’ll have a Lakshmi pujan, because of the Sea, and I think that will help everyone.
    video: Lakshmi-Puja-Marathi-English-Alibag-India-DP
    reason: ''
```

</details>

**Line 48** · `Lakshmi-Puja-Talk-Marathi-English-Alibag-India-DP` at 30:53 · witness: whisper

> So today we’ll have a Lakshmi pujan, because of the Sea, and I think that will help everyone.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: So today we’ll have a Lakshmi pujan, because of the Sea, and I think that will help everyone.
    video: Lakshmi-Puja-Talk-Marathi-English-Alibag-India-DP
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 34 · `Lakshmi-Puja-Marathi-English-Alibag-India-DP` at 23:18 · wind from, from -> wind from
- line 45 · `Lakshmi-Puja-Marathi-English-Alibag-India-DP` at 31:43 · matter! (Laughter & applause) You -> matter! But you
- line 34 · `Lakshmi-Puja-Talk-Marathi-English-Alibag-India-DP` at 21:12 · wind from, from -> wind from
- line 45 · `Lakshmi-Puja-Talk-Marathi-English-Alibag-India-DP` at 29:38 · matter! (Laughter & applause) You -> matter! But you

</details>
