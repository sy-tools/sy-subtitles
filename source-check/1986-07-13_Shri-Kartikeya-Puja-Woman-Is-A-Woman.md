# EN source check: 1986-07-13_Shri-Kartikeya-Puja-Woman-Is-A-Woman

**attention** — 10 findings need a person: 6 not in video, 1 order, 3 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Kartikeya-Puja-Grosshartpenning`: `source/en.srt` and whisper
- `Kartikeya-Puja-Talk-Woman-Is-A-Woman`: `source/en.srt` and whisper

## Not in video (6)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 32** · looked for in `Kartikeya-Puja-Grosshartpenning` at 47:34 · witness: srt

> Shri Ganesha mantras & Shri Ganesha Atharva Sheersha. Shri Mataji aside: Let us have other ladies.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Shri Ganesha mantras & Shri Ganesha Atharva Sheersha. Shri Mataji aside: Let us have other ladies.'
    reason: ''
```

</details>

**Line 32** · looked for in `Kartikeya-Puja-Grosshartpenning` at 52:32 · witness: srt+whisper

> May God bless you! [Editor’s note: several times ‘May God bless you!’ during washing of the Feet have not been documented] Shri Mataji (aside, naming a baby): She is (to be?) given a name? That?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'May God bless you! [Editor’s note: several times ‘May God bless you!’ during washing of the Feet have not been documented] Shri Mataji (aside, naming a baby): She is (to be?) given a name? That?'
    reason: ''
```

</details>

**Line 32** · looked for in `Kartikeya-Puja-Grosshartpenning` at 1:08:43 · witness: srt+whisper

> Rub it hard. Rub it hard, hard, hard, hard, hard, hard.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Rub it hard. Rub it hard, hard, hard, hard, hard, hard.
    reason: ''
```

</details>

**Line 32** · looked for in `Kartikeya-Puja-Grosshartpenning` at 1:10:43 · witness: srt+whisper

> Rub it hard. Rub it hard. Rub hard. Rub it hard. May God bless you. Now you both can come here. Thank you.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Rub it hard. Rub it hard. Rub hard. Rub it hard. May God bless you. Now you both can come here. Thank you.
    reason: ''
```

</details>

**Line 33** · looked for in `Kartikeya-Puja-Grosshartpenning` at 1:11:47 · witness: srt+whisper

> 1:04:38 Shri Mataji [to the Yogis who are drying Her feet]: Hard, hard. See, the Vishuddhi is to be wiped off more a little bit.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '1:04:38 Shri Mataji [to the Yogis who are drying Her feet]: Hard, hard. See, the Vishuddhi is to be wiped off more a little bit.'
    reason: ''
```

</details>

**Line 39** · looked for in `Kartikeya-Puja-Grosshartpenning` at 1:46:37 · witness: srt+whisper

> 1:32:23 Gregoire: Bolo Shri Kartikeya Nirmala Sakshat Shri Adi Shakti Mataji Shri Nirmala Devi Ki – Jai! Shri Nirmala Devi Ki – Jai! Shri Nirmala Devi Ki – Jai!

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '1:32:23 Gregoire: Bolo Shri Kartikeya Nirmala Sakshat Shri Adi Shakti Mataji Shri Nirmala Devi Ki – Jai! Shri Nirmala Devi Ki – Jai! Shri Nirmala Devi Ki – Jai!'
    reason: ''
```

</details>

## Order (1)

The transcript's order differs from the order spoken.

Ways out:

- The transcript is wrong: correct the order in `transcript_en.txt`. Where a finding says the passage is written again, one of the two copies goes.

**Line 32** · `Kartikeya-Puja-Grosshartpenning` at 1:07:26 · witness: whisper

> spoken away from its place: has to do it, I mean Hugo. Hugo

Whisper is the only witness here, and it does not hear everything that is spoken.

## Not in subtitles (3)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 34–36** · `Kartikeya-Puja-Grosshartpenning` at 1:17:10 · witness: whisper

> So, Warren will first read the meaning in English, then I’ll say the mantra in Sanskrit, and altogether, we’ll say: “Om twameva sakshat, Shri” for instance, “Skandaye, namaha”. Shri Mataji: No, it…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'So, Warren will first read the meaning in English, then I’ll say the mantra in Sanskrit, and altogether, we’ll say: “Om twameva sakshat, Shri” for instance, “Skandaye, namaha”. Shri Mataji: No, it…'
    video: Kartikeya-Puja-Grosshartpenning
    reason: ''
```

</details>

**Lines 36–37** · `Kartikeya-Puja-Grosshartpenning` at 1:18:02 · witness: whisper

> Praise be to the mighty Lord. He abides in the hearts of devotees true. Gregoire: Guhaye “Om Shri Guhaye namaha” [Cut in the audio] Warren: Praise be to the Lord Victorious over the asuric force…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'Praise be to the mighty Lord. He abides in the hearts of devotees true. Gregoire: Guhaye “Om Shri Guhaye namaha” [Cut in the audio] Warren: Praise be to the Lord Victorious over the asuric force…'
    video: Kartikeya-Puja-Grosshartpenning
    reason: ''
```

</details>

**Line 41** · `Kartikeya-Puja-Grosshartpenning` at 1:48:41 · witness: whisper

> Remove these towels also. Now, where is that Sharminda gone? Or Evelyne, anyone. Maggie? [Shri Mataji speaks in Hindi about kumkum] Gregoire: So we take the booklet, this blue one, page 8. [Shri…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'Remove these towels also. Now, where is that Sharminda gone? Or Evelyne, anyone. Maggie? [Shri Mataji speaks in Hindi about kumkum] Gregoire: So we take the booklet, this blue one, page 8. [Shri…'
    video: Kartikeya-Puja-Grosshartpenning
    reason: ''
```

</details>

<details>
<summary>Wording (25) — listed only, does not decide the verdict</summary>

- line 11 · `Kartikeya-Puja-Grosshartpenning` at 14:02 · crumble -> crumple
- line 13 · `Kartikeya-Puja-Grosshartpenning` at 15:58 · they had, -> there,
- line 13 · `Kartikeya-Puja-Grosshartpenning` at 16:19 · labor. -> labour.
- line 18 · `Kartikeya-Puja-Grosshartpenning` at 24:20 · traveling, -> travelling,
- line 18 · `Kartikeya-Puja-Grosshartpenning` at 24:55 · And what do we gain? What -> And what
- line 24 · `Kartikeya-Puja-Grosshartpenning` at 33:58 · kept them all -> kept all
- line 27 · `Kartikeya-Puja-Grosshartpenning` at 39:02 · if you, supposing, -> if, supposing,
- line 31 · `Kartikeya-Puja-Grosshartpenning` at 43:36 · or the leader -> or leader
- line 32 · `Kartikeya-Puja-Grosshartpenning` at 1:08:20 · other side. This side. -> other side.
- line 33 · `Kartikeya-Puja-Grosshartpenning` at 1:16:25 · Kartikeya. Sahaja Yogi: One thousand? Shri Mataji: No, -> Kartikeya. No,
- line 40 · `Kartikeya-Puja-Grosshartpenning` at 1:47:16 · up. Shri Mataji to a young boy: Little -> up. Little
- line 8 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 6:30 · cannot -> can not
- line 11 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 13:54 · down below. Sometimes -> down. Sometimes
- line 11 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 14:02 · crumble -> crumple
- line 12 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 14:41 · “All right, -> “Alright,
- line 13 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 15:31 · “All right. -> “Alright.
- line 16 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 20:59 · her – these special -> her special
- line 18 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 24:20 · traveling, -> travelling,
- line 24 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 31:25 · special -> specially
- line 24 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 33:58 · kept them all -> kept all
- line 27 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 39:02 · if you, supposing, -> if, supposing,
- line 28 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 40:39 · a “ghar- bhagna” [Hindi word, who takes a running jump] -> gharbhagna
- line 31 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 43:36 · or the leader -> or leader
- line 31 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 45:11 · all right? -> alright?
- line 31 · `Kartikeya-Puja-Talk-Woman-Is-A-Woman` at 46:03 · behavior, -> behaviour,

</details>
