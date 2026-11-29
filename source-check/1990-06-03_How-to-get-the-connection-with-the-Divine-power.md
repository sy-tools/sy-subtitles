# EN source check: 1990-06-03_How-to-get-the-connection-with-the-Divine-power

**attention** — 5 findings need a person: 4 not in video, 1 order.

## Sources read

- `transcript_en.txt`
- `How-to-get-the-connection-with-the-Divine-power`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (4)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 44–45** · looked for in `How-to-get-the-connection-with-the-Divine-power` at 25:41 · witness: whisper

> …God and Spirit.. Is God reflected within us? How can man be one with God? Shri Mataji: Just a minute, just a minute, just a minute. Ah Gregoire! Somebody has to come here. [SHRI MATAJI DRINKS SOME…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '…God and Spirit.. Is God reflected within us? How can man be one with God? Shri Mataji: Just a minute, just a minute, just a minute. Ah Gregoire! Somebody has to come here. [SHRI MATAJI DRINKS SOME…'
    reason: ''
```

</details>

**Lines 61–63** · looked for in `How-to-get-the-connection-with-the-Divine-power` at 38:33 · witness: whisper

> Am I correct that what you’re saying is that God and man are one and you are just trying to reconnect us with God, and for that one cannot pay, or be nonsensical, they just have to have a clear and…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Am I correct that what you’re saying is that God and man are one and you are just trying to reconnect us with God, and for that one cannot pay, or be nonsensical, they just have to have a clear and…
    reason: ''
```

</details>

**Lines 68–72** · looked for in `How-to-get-the-connection-with-the-Divine-power` at 43:42 · witness: whisper

> for that? Man: When the Kundalini rises we are born again, so should one say Halleluiah again it or be quiet? Shri Mataji: What happens? With the Christians? [AUDIENCE LAUGHS]. Man: She is asking…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'for that? Man: When the Kundalini rises we are born again, so should one say Halleluiah again it or be quiet? Shri Mataji: What happens? With the Christians? [AUDIENCE LAUGHS]. Man: She is asking…'
    reason: ''
```

</details>

**Lines 99–101** · looked for in `How-to-get-the-connection-with-the-Divine-power` at 1:01:10 · witness: whisper

> Something very strange.. want an answer. Shri Mataji: What is? Lady: What about vegetarianism? And, if you believe that by eating meat, war can ever be at peace, how can we achieve our spiritual…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Something very strange.. want an answer. Shri Mataji: What is? Lady: What about vegetarianism? And, if you believe that by eating meat, war can ever be at peace, how can we achieve our spiritual…'
    reason: ''
```

</details>

## Order (1)

The transcript's order differs from the order spoken.

Ways out:

- The transcript is wrong: correct the order in `transcript_en.txt`. Where a finding says the passage is written again, one of the two copies goes.

**Line 79** · `How-to-get-the-connection-with-the-Divine-power` at 47:01 · witness: whisper

> spoken before lines 77-78: Man: What is the qualification of a guru? What should a guru be?

Whisper is the only witness here, and it does not hear everything that is spoken.
