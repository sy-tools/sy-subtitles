# EN source check: 1987-11-05_Feel-the-cool-breeze-of-the-Holy-Ghost-coming-out-of-your-head

**attention** — 5 findings need a person: 5 not in video.

## Sources read

- `transcript_en.txt`
- `Feel-The-Cool-Breeze-Of-The-Holy-Ghost-Coming-Out-Of-Your-Head`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (5)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 62–65** · looked for in `Feel-The-Cool-Breeze-Of-The-Holy-Ghost-Coming-Out-Of-Your-Head` at 2:01:00 · witness: whisper

> very good tennis player. Sahaja Yogi: As John McEnroe. Shri Mataji: McEnroe was a realized soul. All right. He’s all right now? What is she saying? Sahaja Yogi: She… They have discovered a tumor in…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'very good tennis player. Sahaja Yogi: As John McEnroe. Shri Mataji: McEnroe was a realized soul. All right. He’s all right now? What is she saying? Sahaja Yogi: She… They have discovered a tumor in…'
    reason: ''
```

</details>

**Lines 72–74** · looked for in `Feel-The-Cool-Breeze-Of-The-Holy-Ghost-Coming-Out-Of-Your-Head` at 2:03:52 · witness: whisper

> Come along. You have been to some guru or someone who had a guru? Now just see how tremendous it is. He’s good. You are cool now. Are you feeling the cool? Shri Mataji: In the hands? No? Now,…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Come along. You have been to some guru or someone who had a guru? Now just see how tremendous it is. He’s good. You are cool now. Are you feeling the cool? Shri Mataji: In the hands? No? Now,…'
    reason: ''
```

</details>

**Lines 75–76** · looked for in `Feel-The-Cool-Breeze-Of-The-Holy-Ghost-Coming-Out-Of-Your-Head` at 2:07:40 · witness: whisper

> Shri Mataji:Now, what is it? Did you feel the cool breeze? Sahaja Yogi:No, Mother, she has not. She hasn’t felt at all. Are you all right? How is

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Shri Mataji:Now, what is it? Did you feel the cool breeze? Sahaja Yogi:No, Mother, she has not. She hasn’t felt at all. Are you all right? How is
    reason: ''
```

</details>

**Lines 85–87** · looked for in `Feel-The-Cool-Breeze-Of-The-Holy-Ghost-Coming-Out-Of-Your-Head` at 2:13:25 · witness: whisper

> Better now? Cooler? Good. All right. Ah, you don’t try. Just keep it like that. Shri Mataji: This time Spanish have got it. Because I have said. That’s the reason. Spanish have got it now. Shri…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Better now? Cooler? Good. All right. Ah, you don’t try. Just keep it like that. Shri Mataji: This time Spanish have got it. Because I have said. That’s the reason. Spanish have got it now. Shri…'
    reason: ''
```

</details>

**Lines 90–94** · looked for in `Feel-The-Cool-Breeze-Of-The-Holy-Ghost-Coming-Out-Of-Your-Head` at 2:49:18 · witness: whisper

> Keep your eyes open. You feel hot? Once say, “Mother, I am the Spirit”. Just once say it. Shri Mataji: Not all right yet? What’s the matter with you? What is she saying? Shri Mataji: She’s not…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Keep your eyes open. You feel hot? Once say, “Mother, I am the Spirit”. Just once say it. Shri Mataji: Not all right yet? What’s the matter with you? What is she saying? Shri Mataji: She’s not…'
    reason: ''
```

</details>
