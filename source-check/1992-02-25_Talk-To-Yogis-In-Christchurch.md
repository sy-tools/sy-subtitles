# EN source check: 1992-02-25_Talk-To-Yogis-In-Christchurch

**attention** — 7 findings need a person: 7 not in video.

## Sources read

- `transcript_en.txt`
- `Talk-to-Sahaja-Yogis-Religion-is-Within`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (7)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 30** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 20:40 · witness: whisper

> Mother the people are doing funny things like coming to the Ashram and putting flowers on the front step and doing some funny things, they’ve been to TM. Should we still try and do the same thing…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Mother the people are doing funny things like coming to the Ashram and putting flowers on the front step and doing some funny things, they’ve been to TM. Should we still try and do the same thing…
    reason: ''
```

</details>

**Lines 34–38** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 21:32 · witness: whisper

> At Burwood. Shri Mataji: Really. Yogi: We had one gentleman’s been to TM and I spent two hours with him. At the end of the talk: ‘There’s a problem with the world with plastic bags’ was his comment.…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'At Burwood. Shri Mataji: Really. Yogi: We had one gentleman’s been to TM and I spent two hours with him. At the end of the talk: ‘There’s a problem with the world with plastic bags’ was his comment.…'
    reason: ''
```

</details>

**Line 48** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 28:15 · witness: whisper

> I’d like to ask you Mother about the apostle Paul. Brian and I were talking one day at his place and, I was saying to him that I’d never trusted Paul, he seemed to be anti-women and Brian told me…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: I’d like to ask you Mother about the apostle Paul. Brian and I were talking one day at his place and, I was saying to him that I’d never trusted Paul, he seemed to be anti-women and Brian told me…
    reason: ''
```

</details>

**Lines 58–60** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 35:15 · witness: whisper

> to be made. English made that. Yogini: Mother, Brian and I were also talking, it was the same day, about Mary and I was saying to Brian about the Goddess type of thing and I said to Brian that I…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'to be made. English made that. Yogini: Mother, Brian and I were also talking, it was the same day, about Mary and I was saying to Brian about the Goddess type of thing and I said to Brian that I…'
    reason: ''
```

</details>

**Lines 68–72** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 44:46 · witness: whisper

> The children should hang from the tree, that’s much better. What’s that? Yogi: Mother please will You accept a little gift from us here in Christchurch. Shri Mataji: No but you see there’s no puja…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'The children should hang from the tree, that’s much better. What’s that? Yogi: Mother please will You accept a little gift from us here in Christchurch. Shri Mataji: No but you see there’s no puja…'
    reason: ''
```

</details>

**Lines 81–84** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 47:23 · witness: whisper

> It’s a very… the man who makes these is a very sweet man, quite humble. Shri Mataji: Very beautiful. Yogi: He enjoys very much doing this sort of work. Shri Mataji: Very creative it is. Very…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'It’s a very… the man who makes these is a very sweet man, quite humble. Shri Mataji: Very beautiful. Yogi: He enjoys very much doing this sort of work. Shri Mataji: Very creative it is. Very…'
    reason: ''
```

</details>

**Lines 84–86** · looked for in `Talk-to-Sahaja-Yogis-Religion-is-Within` at 48:04 · witness: whisper

> Thank you it’s really beautiful. Have you seen it, please have a look. We should see this pottery man tomorrow how he does it. [HINDI] Very difficult. It’s done with hand I mean the, every piece it…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Thank you it’s really beautiful. Have you seen it, please have a look. We should see this pottery man tomorrow how he does it. [HINDI] Very difficult. It’s done with hand I mean the, every piece it…
    reason: ''
```

</details>
