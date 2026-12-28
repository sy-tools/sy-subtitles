# EN source check: 1982-09-26_Shri-Durga-Puja-Mind-is-just-like-a-donkey

**attention** — 12 findings need a person: 11 not in video, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Durga-Puja-P1`: `source/en.srt` and whisper
- `Durga-Puja-P2`: `source/en.srt` and whisper
- `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey`: `source/en.srt` and whisper

## Not in video (11)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 74–120** · looked for in `Durga-Puja-P1` at 1:10:46 · witness: srt

> A lady translates into Italian what Shri Mataji said. First like that. When they start puja then you can remove it (the weapons). Now, today I think, first of all, those who want to do My puja and…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: A lady translates into Italian what Shri Mataji said. First like that. When they start puja then you can remove it (the weapons). Now, today I think, first of all, those who want to do My puja and…
    reason: ''
```

</details>

**Lines 126–135** · looked for in `Durga-Puja-P1` at 1:33:19 · witness: srt

> Om bhuh, Om bhuvah, Om swah, Om mahah, Om janah, Om tapah, Om satyam Om tat-Savitur-varenyam, bhargo devasya dhi-mahi Dhiyo-yo’nah prachodayat, Om apo jyotiras’omṛutam Brahma bhur-bhuvah swar’om.…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Om bhuh, Om bhuvah, Om swah, Om mahah, Om janah, Om tapah, Om satyam Om tat-Savitur-varenyam, bhargo devasya dhi-mahi Dhiyo-yo’nah prachodayat, Om apo jyotiras’omṛutam Brahma bhur-bhuvah swar’om.…
    reason: ''
```

</details>

**Lines 139–146** · looked for in `Durga-Puja-P1` at 1:39:19 · witness: srt

> Come here, you sit down. You have to do the puja. Come along, come here. Come this side. You have to do the puja. All right? Recitation of Sanskrit mantras… Mother, Shri Mataji puts [the] child down…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Come here, you sit down. You have to do the puja. Come along, come here. Come this side. You have to do the puja. All right? Recitation of Sanskrit mantras… Mother, Shri Mataji puts [the] child down…
    reason: ''
```

</details>

**Lines 150–154** · looked for in `Durga-Puja-P1` at 1:52:25 · witness: srt

> Now,, the translation, somebody should read. Gregoire can read the translation. So, when it starts, that the Brahma Twam, what is it? (sy: Twam Brahma, twam Vishnus, twam Rudras…) Shri Mataji: So He…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Now,, the translation, somebody should read. Gregoire can read the translation. So, when it starts, that the Brahma Twam, what is it? (sy: Twam Brahma, twam Vishnus, twam Rudras…) Shri Mataji: So He…'
    reason: ''
```

</details>

**Lines 156–162** · looked for in `Durga-Puja-P1` at 2:03:06 · witness: srt

> The second part of the puja. Shri Mataji: (What Shri Mataji sad it sound like this) – ‘Sab.ko dua denam’ is for Aarti. After they are (…) to say the mantras, mostly they (?) should give Me, I mean…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'The second part of the puja. Shri Mataji: (What Shri Mataji sad it sound like this) – ‘Sab.ko dua denam’ is for Aarti. After they are (…) to say the mantras, mostly they (?) should give Me, I mean…'
    reason: ''
```

</details>

**Lines 170–171** · looked for in `Durga-Puja-P2` at 10:18 · witness: srt

> Guido, you take it round. And give it in the hands of everyone, so that they rub little-little… (about the vibrated water) It’s still too much water in it…. Water is the only thing that can work it…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Guido, you take it round. And give it in the hands of everyone, so that they rub little-little… (about the vibrated water) It’s still too much water in it…. Water is the only thing that can work it…
    reason: ''
```

</details>

**Lines 177–181** · looked for in `Durga-Puja-P2` at 15:25 · witness: srt+whisper

> …that you are made, and translate them. Gragoire: Yes Mather. Om twameva sakshat, Shri Shiva sakshat, Shri Adi Shakti Bhagawati Mataji, Shri Nirmala Devi Namo NamahY Gregoire: Om Twameva Sakshat…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '…that you are made, and translate them. Gragoire: Yes Mather. Om twameva sakshat, Shri Shiva sakshat, Shri Adi Shakti Bhagawati Mataji, Shri Nirmala Devi Namo NamahY Gregoire: Om Twameva Sakshat…'
    reason: ''
```

</details>

**Lines 187–189** · looked for in `Durga-Puja-P2` at 16:42 · witness: srt

> Sahaja Yogi Vatsala, Shri Mataji: Sahaja Yogi Vatsala. i Gregoire: Priya Bhakta, He is the favourite of the devotees.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Sahaja Yogi Vatsala, Shri Mataji: Sahaja Yogi Vatsala. i Gregoire: Priya Bhakta, He is the favourite of the devotees.'
    reason: ''
```

</details>

**Lines 193–195** · looked for in `Durga-Puja-P2` at 19:04 · witness: srt

> All right. (more names, all beginning with Nirmala) min 19:05 Shri Mataji: Beautiful. …. We can have…. The kumkum have you done? Kajal?

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'All right. (more names, all beginning with Nirmala) min 19:05 Shri Mataji: Beautiful. …. We can have…. The kumkum have you done? Kajal?'
    reason: ''
```

</details>

**Lines 196–197** · looked for in `Durga-Puja-P2` at 28:25 · witness: srt

> comb. Have you seen that photograph? In your, yes, in your album. Oil, Amla, Amla oil?

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: comb. Have you seen that photograph? In your, yes, in your album. Oil, Amla, Amla oil?
    reason: ''
```

</details>

**Line 213** · looked for in `Durga-Puja-P2` at 53:26 · witness: srt

> Now. Hold it on that side….That side may be longer … You have to bring it round, that’s the problem.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Now. Hold it on that side….That side may be longer … You have to bring it round, that’s the problem.
    reason: ''
```

</details>

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 7** · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 0:04 · witness: whisper

> All of you should take bandhan. It’s better before puja.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: All of you should take bandhan. It’s better before puja.
    video: Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey
    reason: ''
```

</details>

<details>
<summary>Wording (12) — listed only, does not decide the verdict</summary>

- line 39 · `Durga-Puja-P1` at 43:46 · for it. Only -> for. Only
- line 70 · `Durga-Puja-P1` at 1:09:35 · subtler, -> subtle,
- line 136 · `Durga-Puja-P1` at 1:38:51 · Kruta -> Krita
- line 148 · `Durga-Puja-P1` at 1:52:25 · you -> it
- line 154 · `Durga-Puja-P1` at 2:02:54 · Shri Mataji: It should -> should
- line 167 · `Durga-Puja-P2` at 6:25 · Saubhagnya -> saubhagya
- line 24 · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 16:10 · disorganised -> disorganized
- line 27 · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 19:12 · colour -> color
- line 27 · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 19:20 · colour -> color
- line 27 · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 19:40 · worth [of] -> worthy
- line 39 · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 27:06 · for it. Only -> for. Only
- line 70 · `Durga-Puja-Talk-Mind-Is-Just-Like-A-Donkey` at 52:55 · subtler, -> subtle,

</details>
