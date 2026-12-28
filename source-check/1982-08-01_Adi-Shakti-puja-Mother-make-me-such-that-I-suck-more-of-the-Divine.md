# EN source check: 1982-08-01_Adi-Shakti-puja-Mother-make-me-such-that-I-suck-more-of-the-Divine

**attention** — 5 findings need a person: 4 not in video, 1 not in transcript.

## Sources read

- `transcript_en.txt`
- `Adi-Shakti-Puja-Cheltenham-UK-DP`: `source/en.srt` and whisper
- `Mantras-used-before-Puja-Cheltenham-UK-DP`: `source/en.srt` and whisper
- `Adi-Shakti-Puja-Talk-Cheltenham-UK-DP`: `source/en.srt` and whisper

## Not in video (4)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 32–34** · looked for in `Adi-Shakti-Puja-Cheltenham-UK-DP` at 13:26 · witness: srt+whisper

> Where is didi? Didi kaha hai? Younger granddaughter: Upar. Shri Mataji: Upar! Abhi aya nahi?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Where is didi? Didi kaha hai? Younger granddaughter: Upar. Shri Mataji: Upar! Abhi aya nahi?'
    reason: ''
```

</details>

**Line 221** · looked for in `Adi-Shakti-Puja-Cheltenham-UK-DP` at 49:16 · witness: srt+whisper

> Shaanta-Aakaaram Bhujaga-Shayanam Padma-Naabham Sura-Iisham Vishva-Aadhaaram Gagana-Sadrsham Megha-Varnna Shubha-Anggam Lakssmii-Kaantam Kamala-Nayanam Yogibhir-Dhyaana-Gamyam Vande Vissnnum…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Shaanta-Aakaaram Bhujaga-Shayanam Padma-Naabham Sura-Iisham Vishva-Aadhaaram Gagana-Sadrsham Megha-Varnna Shubha-Anggam Lakssmii-Kaantam Kamala-Nayanam Yogibhir-Dhyaana-Gamyam Vande Vissnnum…
    reason: ''
```

</details>

**Line 304** · looked for in `Adi-Shakti-Puja-Cheltenham-UK-DP` at 1:06:55 · witness: srt+whisper

> Sakshat Shri Adishakti Bhagavati Mataji Shri Nirmala Devi Namoh Namah.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Sakshat Shri Adishakti Bhagavati Mataji Shri Nirmala Devi Namoh Namah.
    reason: ''
```

</details>

**Line 390** · looked for in `Adi-Shakti-Puja-Cheltenham-UK-DP` at 1:27:59 · witness: srt+whisper

> They are metal, they are metal, they are not brass.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: They are metal, they are metal, they are not brass.
    reason: ''
```

</details>

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 6** · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 0:23 · witness: srt+whisper

> Just help him, one person can’t do it, somebody else. Marcus, Nick, anyone, just help him out, it’s too much for one person, just help him, please. What’s there? Alan, go and tell Bai to bring My…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Just help him, one person can’t do it, somebody else. Marcus, Nick, anyone, just help him out, it’s too much for one person, just help him, please. What’s there? Alan, go and tell Bai to bring My…
    video: Adi-Shakti-Puja-Cheltenham-UK-DP
    reason: ''
```

</details>

<details>
<summary>Wording (13) — listed only, does not decide the verdict</summary>

- line 9 · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 2:11 · centres, -> centers,
- line 25 · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 11:23 · back. If you -> back. You
- line 73 · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 21:23 · the -> this
- line 73 · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 21:26 · nadis. -> Nadi.
- line 96 · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 26:41 · centres -> centers
- line 409 · `Adi-Shakti-Puja-Cheltenham-UK-DP` at 1:36:23 · Adishakti -> Adi Shakti
- line 73 · `Mantras-used-before-Puja-Cheltenham-UK-DP` at 3:48 · the -> this
- line 73 · `Mantras-used-before-Puja-Cheltenham-UK-DP` at 3:51 · nadis. -> Nadi.
- line 96 · `Mantras-used-before-Puja-Cheltenham-UK-DP` at 9:06 · centres -> centers
- line 98 · `Mantras-used-before-Puja-Cheltenham-UK-DP` at 9:38 · centres -> centers
- line 9 · `Adi-Shakti-Puja-Talk-Cheltenham-UK-DP` at 0:15 · centres, -> centers,
- line 13 · `Adi-Shakti-Puja-Talk-Cheltenham-UK-DP` at 0:29 · Allan? -> Alan?
- line 14 · `Adi-Shakti-Puja-Talk-Cheltenham-UK-DP` at 0:32 · centres -> centers

</details>
