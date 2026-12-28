# EN source check: 1994-03-14_Mahashivaratri-Puja-Surrender

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Sadashiva-Puja`: `source/en.srt` and whisper
- `Sadashiva-Puja-Talk`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 43–186** · looked for in `Sadashiva-Puja` at 39:03 · witness: srt

> Forgive Me. I had to speak in English. Many people have come from outside for the puja to Shivaji. This has never happened before. You people know a lot about Shiva, and you also know lots of…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Forgive Me. I had to speak in English. Many people have come from outside for the puja to Shivaji. This has never happened before. You people know a lot about Shiva, and you also know lots of…
    reason: ''
```

</details>

<details>
<summary>Wording (11) — listed only, does not decide the verdict</summary>

- line 9 · `Sadashiva-Puja` at 10:19 · there is -> there’s
- line 17 · `Sadashiva-Puja` at 18:00 · seeing the reality -> seeing reality
- line 27 · `Sadashiva-Puja` at 24:52 · it’s -> is
- line 29 · `Sadashiva-Puja` at 26:04 · see, er, something -> see, something
- line 29 · `Sadashiva-Puja` at 26:17 · of, er, avoiding -> of, avoiding
- line 9 · `Sadashiva-Puja-Talk` at 5:27 · there is -> there’s
- line 17 · `Sadashiva-Puja-Talk` at 13:09 · seeing the reality -> seeing reality
- line 27 · `Sadashiva-Puja-Talk` at 20:01 · it’s -> is
- line 29 · `Sadashiva-Puja-Talk` at 21:12 · see, er, something -> see, something
- line 29 · `Sadashiva-Puja-Talk` at 21:25 · of, er, avoiding -> of, avoiding
- line 33 · `Sadashiva-Puja-Talk` at 26:52 · spot. -> sport.

</details>
