# EN source check: 1979-12-30_Advice-about-Chakras

**attention** — 5 findings need a person: 5 not in video.

## Sources read

- `transcript_en.txt`
- `The-Meaning-of-love`: `source/en.srt` and whisper

## Not in video (5)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 24** · looked for in `The-Meaning-of-love` at 23:19 · witness: srt+whisper

> talk]“Jaise rakha ho taise hi raho” (as Kabir said, “Whatever way you keep me I’ll enjoy”) This is the theme of Sahaj Yoga. “Jaise rakha ho taise hi raho” For God the human race really… has remained…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: talk]“Jaise rakha ho taise hi raho” (as Kabir said, “Whatever way you keep me I’ll enjoy”) This is the theme of Sahaj Yoga. “Jaise rakha ho taise hi raho” For God the human race really… has remained…
    reason: ''
```

</details>

**Line 53** · looked for in `The-Meaning-of-love` at 54:31 · witness: srt+whisper

> “Aata tsa bunda Parameshwar uba kelata samor tumhi. anhi ti kai paijay?”

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: “Aata tsa bunda Parameshwar uba kelata samor tumhi. anhi ti kai paijay?”
    reason: ''
```

</details>

**Line 55** · looked for in `The-Meaning-of-love` at 56:54 · witness: srt

> Gujarati’s are sweet to talk. “Pan tenza Nabhi gelele”

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Gujarati’s are sweet to talk. “Pan tenza Nabhi gelele”
    reason: ''
```

</details>

**Line 59** · looked for in `The-Meaning-of-love` at 1:00:48 · witness: srt

> He Deva, amala tsa waita!“ (meaning: “this is a sahaja yogi? oh God, I am going!”]

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'He Deva, amala tsa waita!“ (meaning: “this is a sahaja yogi? oh God, I am going!”]'
    reason: ''
```

</details>

**Line 64** · looked for in `The-Meaning-of-love` at 1:05:03 · witness: srt

> “Kiti paishe dile undhar, azun paishe parat gele nai“

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: “Kiti paishe dile undhar, azun paishe parat gele nai“
    reason: ''
```

</details>

<details>
<summary>Wording (5) — listed only, does not decide the verdict</summary>

- line 24 · `The-Meaning-of-love` at 23:13 · about – [the microphone is being moved]Shri Mataji: I -> about I
- line 33 · `The-Meaning-of-love` at 33:59 · only be -> only felt, will be
- line 43 · `The-Meaning-of-love` at 45:57 · children.” Why? Then? -> children. Then?
- line 54 · `The-Meaning-of-love` at 55:48 · madhurya. “English madey kai shubda mana?” (meaning: “what do you say in English?”) Is -> madhurya. Is
- line 63 · `The-Meaning-of-love` at 1:04:51 · see? [Marathi sounds like: “Jivashchya khanthashya mitra.”] Marathi language -> Marathi language

</details>
