# EN source check: 1981-07-03_The-Search-for-Truth

**attention** — 10 findings need a person: 10 not in video.

## Sources read

- `transcript_en.txt`
- `The-Search-For-Truth-Cambridge-NITL-HD`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (10)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 48–49** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 40:16 · witness: whisper

> all. Thank you. Seeker: What is the meaning of nirvana, which is the essential point of Buddhist thought. Is it a kind of more a Buddhist mortal- I mean Indian [MORTALITY/MODALITY], as a Mohammed…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'all. Thank you. Seeker: What is the meaning of nirvana, which is the essential point of Buddhist thought. Is it a kind of more a Buddhist mortal- I mean Indian [MORTALITY/MODALITY], as a Mohammed…'
    reason: ''
```

</details>

**Lines 59–65** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 43:15 · witness: whisper

> (Can you come forward please, Shri Mataji: Yes please. Man: You mentioned the path Mohammed and Christ and Buddha and so forth, is the lineage of prophets [UNCLEAR: write in stone], but most of…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '(Can you come forward please, Shri Mataji: Yes please. Man: You mentioned the path Mohammed and Christ and Buddha and so forth, is the lineage of prophets [UNCLEAR: write in stone], but most of…'
    reason: ''
```

</details>

**Lines 66–70** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 44:15 · witness: whisper

> absolute. Man: I mean what contribution have You got to make- Shri Mataji: -For that… Man: …to that when it comes along. How does what You teach fit in? Shri Mataji: I will tell you, please be seated.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'absolute. Man: I mean what contribution have You got to make- Shri Mataji: -For that… Man: …to that when it comes along. How does what You teach fit in? Shri Mataji: I will tell you, please be seated.'
    reason: ''
```

</details>

**Line 73** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 46:25 · witness: whisper

> Am I right in thinking, if I may just finalize what I have in mind, that Mohammed of course, looked upon Christ as the major Prophet and Islamic religion looks

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Am I right in thinking, if I may just finalize what I have in mind, that Mohammed of course, looked upon Christ as the major Prophet and Islamic religion looks
    reason: ''
```

</details>

**Lines 73–77** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 47:03 · witness: whisper

> as being the major prophet of the lineage, indeed the final prophet. Shri Mataji: No it is not so. Man: He’s not a final prophet? Shri Mataji: If it was, why is He, why is the second coming needed?…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'as being the major prophet of the lineage, indeed the final prophet. Shri Mataji: No it is not so. Man: He’s not a final prophet? Shri Mataji: If it was, why is He, why is the second coming needed?…'
    reason: ''
```

</details>

**Lines 96–99** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 55:38 · witness: whisper

> Mother, we read about [UNCLEAR: You with an ???] Have You made [INDISTINGUISHABLE.] Is there any relationship between the ability to transform the easy yoga with which You are [fittex?] and our…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Mother, we read about [UNCLEAR: You with an ???] Have You made [INDISTINGUISHABLE.] Is there any relationship between the ability to transform the easy yoga with which You are [fittex?] and our…'
    reason: ''
```

</details>

**Lines 100–104** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 57:05 · witness: whisper

> But isn’t human being an animal too. Shri Mataji: Ah? Man: Is an human being an animal, as well though? Shri Mataji: What is it he said? Man2: Is not a human being also an animal?

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'But isn’t human being an animal too. Shri Mataji: Ah? Man: Is an human being an animal, as well though? Shri Mataji: What is it he said? Man2: Is not a human being also an animal?'
    reason: ''
```

</details>

**Lines 114–116** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 1:02:50 · witness: whisper

> Mother, would You please, would… that is, this yoga is an actual revolution and it typically says, I think, that’s that one has to, to actually jump. I think You said something like that Shri…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Mother, would You please, would… that is, this yoga is an actual revolution and it typically says, I think, that’s that one has to, to actually jump. I think You said something like that Shri…
    reason: ''
```

</details>

**Lines 117–128** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 1:03:39 · witness: whisper

> you. It just happens to you, you just get it. All right? You don’t have to do anything. Lady: I’m probably going to [UNCLEAR] Shri Mataji: What is it, in particular? Lady: …try the meditation. Other…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'you. It just happens to you, you just get it. All right? You don’t have to do anything. Lady: I’m probably going to [UNCLEAR] Shri Mataji: What is it, in particular? Lady: …try the meditation. Other…'
    reason: ''
```

</details>

**Lines 158–161** · looked for in `The-Search-For-Truth-Cambridge-NITL-HD` at 1:13:23 · witness: whisper

> Man at first inaudibly, then: How does Sahaj Yoga influence a man’s, or a woman’s, personal destiny, how would man or a woman who’s got a question in his mind, sort-of, as he goes through life, you…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Man at first inaudibly, then: How does Sahaj Yoga influence a man’s, or a woman’s, personal destiny, how would man or a woman who’s got a question in his mind, sort-of, as he goes through life, you…'
    reason: ''
```

</details>
