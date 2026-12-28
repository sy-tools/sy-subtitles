# EN source check: 1997-05-25_Adi-Shakti-Puja-Respect-the-Mother-Earth-Why-are-we-in-Sahaja-Yoga

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Adi-Shakti-Puja-Talk-Respect-the-Mother-Earth`: `source/en.srt` and whisper
- `Adi-Shakti-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 61–66** · looked for in `Adi-Shakti-Puja-Talk-Respect-the-Mother-Earth` at 44:46 · witness: srt

> Hindi 63. Yogi: Hindi song number 67. “Vishwa Vandita”. (Then Aarti is performed. Then Mahamantras follow.) (After collective Namaskar) Shri Mataji: May God bless you all. May God bless you all.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Hindi 63. Yogi: Hindi song number 67. “Vishwa Vandita”. (Then Aarti is performed. Then Mahamantras follow.) (After collective Namaskar) Shri Mataji: May God bless you all. May God bless you all.'
    reason: ''
```

</details>

<details>
<summary>Wording (7) — listed only, does not decide the verdict</summary>

- line 9 · `Adi-Shakti-Puja-Talk-Respect-the-Mother-Earth` at 3:34 · is, we -> is a, we
- line 47 · `Adi-Shakti-Puja-Talk-Respect-the-Mother-Earth` at 35:07 · but a love -> but love
- line 7 · `Adi-Shakti-Puja` at 5:58 · when -> where
- line 9 · `Adi-Shakti-Puja` at 7:41 · is, we -> is a, we
- line 47 · `Adi-Shakti-Puja` at 39:04 · Y,ogi, -> Yogi,
- line 47 · `Adi-Shakti-Puja` at 39:14 · but a love -> but love
- line 47 · `Adi-Shakti-Puja` at 39:30 · But it doesn’t -> But doesn’t

</details>
