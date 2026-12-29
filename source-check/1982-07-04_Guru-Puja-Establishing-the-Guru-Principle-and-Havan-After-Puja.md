# EN source check: 1982-07-04_Guru-Puja-Establishing-the-Guru-Principle-and-Havan-After-Puja

**attention** — 10 findings need a person: 7 not in video, 3 not in transcript.

## Sources read

- `transcript_en.txt`
- `Guru-Puja`: `source/en.srt` and whisper
- `Guru-Puja-Talk-Establishing-The-Guru-Principle`: `source/en.srt` and whisper

## Not in video (7)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 10–13** · looked for in `Guru-Puja` at 9:08 · witness: srt

> him? Will it…? Warren: Mother has to have this one… Gregoire: Should I hold it and sit here, Mother, in front? Shri Mataji: Yes,

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'him? Will it…? Warren: Mother has to have this one… Gregoire: Should I hold it and sit here, Mother, in front? Shri Mataji: Yes,'
    reason: ''
```

</details>

**Lines 17–19** · looked for in `Guru-Puja` at 9:32 · witness: srt

> that. There’s a flame there. Yogi: Just excuse me, Mother. Shri Mataji: I’ve got a problem (unclear. Maybe with the microphone). (To a little girl:) May God bless you.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'that. There’s a flame there. Yogi: Just excuse me, Mother. Shri Mataji: I’ve got a problem (unclear. Maybe with the microphone). (To a little girl:) May God bless you.'
    reason: ''
```

</details>

**Lines 81–86** · looked for in `Guru-Puja` at 1:32:10 · witness: srt+whisper

> Hot water can be brought, hot water. Shri Mataji: (Hindi) What time is it? Yogi: (Hindi) It’s ten minutes to nine. Shri Mataji: (Hindi) Ten minutes to nine. Yogi: Puja to Shri Ganesha? Shri Mataji:…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Hot water can be brought, hot water. Shri Mataji: (Hindi) What time is it? Yogi: (Hindi) It’s ten minutes to nine. Shri Mataji: (Hindi) Ten minutes to nine. Yogi: Puja to Shri Ganesha? Shri Mataji:…'
    reason: ''
```

</details>

**Lines 91–95** · looked for in `Guru-Puja` at 1:35:22 · witness: srt

> Everyone should tell the name to Mother, where they are from. (A yogi reads the 21 names of Shri Vishnu) Yogi: 1. Om Shri Keshavaya namah. Salutations to Him whose hair is long like the mane of a…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Everyone should tell the name to Mother, where they are from. (A yogi reads the 21 names of Shri Vishnu) Yogi: 1. Om Shri Keshavaya namah. Salutations to Him whose hair is long like the mane of a…'
    reason: ''
```

</details>

**Lines 97–98** · looked for in `Guru-Puja` at 1:39:40 · witness: srt

> 4. Om Shri Vishnave namah. Salutations to Him who permeats the entire universe. 5. Om Madhusudanaya namah. Salutations to Him who is the killer of Madhu.

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 4. Om Shri Vishnave namah. Salutations to Him who permeats the entire universe. 5. Om Madhusudanaya namah. Salutations to Him who is the killer of Madhu.
    reason: ''
```

</details>

**Line 118** · looked for in `Guru-Puja` at 2:30:56 · witness: srt+whisper

> it hard. Rub it hard. Both the hands. Rub

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: it hard. Rub it hard. Both the hands. Rub
    reason: ''
```

</details>

**Line 120** · looked for in `Guru-Puja` at 2:32:52 · witness: srt+whisper

> very hard. Very hard. Harder. Hard, hard, hard. Very hard, very hard. Harder, harder.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: very hard. Very hard. Harder. Hard, hard, hard. Very hard, very hard. Harder, harder.
    reason: ''
```

</details>

## Not in transcript (3)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 105** · `Guru-Puja` at 2:13:55 · witness: srt+whisper

> Rub My feet. All these names have to do with various qualities with which He rules the ganas. The ganas are the soldiers of the left side, who are the protectors of Lord Shiva and of the blessed…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Rub My feet. All these names have to do with various qualities with which He rules the ganas. The ganas are the soldiers of the left side, who are the protectors of Lord Shiva and of the blessed…
    video: Guru-Puja
    reason: ''
```

</details>

**Near line 107** · `Guru-Puja` at 2:14:20 · witness: srt+whisper

> Who get after the bhoot! People should take special interest.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Who get after the bhoot! People should take special interest.
    video: Guru-Puja
    reason: ''
```

</details>

**Near line 122** · `Guru-Puja` at 2:38:43 · witness: srt+whisper

> Tell your name and where you are coming from. Loudly. Rub it hard, very hard. Let him play. It is good. May God bless you. Now you have become gurus, all right? You have become gurus, remember that!…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: Tell your name and where you are coming from. Loudly. Rub it hard, very hard. Let him play. It is good. May God bless you. Now you have become gurus, all right? You have become gurus, remember that!…
    video: Guru-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (13) — listed only, does not decide the verdict</summary>

- line 17 · `Guru-Puja` at 9:27 · idea. -> way.
- line 29 · `Guru-Puja` at 25:03 · realised -> realized
- line 35 · `Guru-Puja` at 34:53 · light-coloured -> light-colored
- line 48 · `Guru-Puja` at 54:03 · criticises -> criticizes
- line 52 · `Guru-Puja` at 59:40 · realisation, -> realization,
- line 55 · `Guru-Puja` at 1:02:45 · realise -> realize
- line 29 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 14:42 · realised -> realized
- line 35 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 24:32 · light-coloured -> light-colored
- line 35 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 26:09 · colours,” -> colors,”
- line 48 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 43:42 · criticises -> criticizes
- line 52 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 49:19 · realisation, -> realization,
- line 55 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 52:24 · realise -> realize
- line 71 · `Guru-Puja-Talk-Establishing-The-Guru-Principle` at 1:15:54 · yourself. -> yourself. May God bless you.

</details>
