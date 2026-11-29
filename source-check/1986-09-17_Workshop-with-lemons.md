# EN source check: 1986-09-17_Workshop-with-lemons

**attention** — 8 findings need a person: 8 not in video.

## Sources read

- `transcript_en.txt`
- `Workshop-with-the-seekers-Haag-Holland-DP-Opt`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (8)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 6–8** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 1:29 · witness: whisper

> Yes, I am. Shri Mataji: [Unclear] Seeker: Thank you. Shri Mataji: [Unclear] All right. Shri Mataji: Now, is she a Catholic? Seeker: Yes. Shri Mataji: Put your hand out there. Let her out. You get up…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Yes, I am. Shri Mataji: [Unclear] Seeker: Thank you. Shri Mataji: [Unclear] All right. Shri Mataji: Now, is she a Catholic? Seeker: Yes. Shri Mataji: Put your hand out there. Let her out. You get up…'
    reason: ''
```

</details>

**Line 28** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 20:26 · witness: whisper

> Mother, I am My own Seeker lady: “Mother, I am my own master”. Shri Mataji: Just say that with confidence. Seeker lady: “Mother, I am my own master”. Shri Mataji: Again. Seeker lady: “Mother, I am…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Mother, I am My own Seeker lady: “Mother, I am my own master”. Shri Mataji: Just say that with confidence. Seeker lady: “Mother, I am my own master”. Shri Mataji: Again. Seeker lady: “Mother, I am…'
    reason: ''
```

</details>

**Line 31** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 21:26 · witness: whisper

> Well I don’t know if it is this. I’m just feeling guilty. This I feel so easily. I feel so easily stuck in the fog and [unclear] Shri Mataji: What is it? Sahaja Yogini: What? What? Sahaja Yogi: She is

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Well I don’t know if it is this. I’m just feeling guilty. This I feel so easily. I feel so easily stuck in the fog and [unclear] Shri Mataji: What is it? Sahaja Yogini: What? What? Sahaja Yogi: She is'
    reason: ''
```

</details>

**Line 31** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 21:37 · witness: whisper

> Shri Mataji. Seeker lady: I don’t know if it is right to feel guilty or… Shri Mataji: Insecure. Seeker lady: In the fog, very insecure and in tune, like if with two forces, like they’re very heavy…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Shri Mataji. Seeker lady: I don’t know if it is right to feel guilty or… Shri Mataji: Insecure. Seeker lady: In the fog, very insecure and in tune, like if with two forces, like they’re very heavy…'
    reason: ''
```

</details>

**Lines 31–33** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 24:26 · witness: whisper

> “Mother, I am my own master”. Shri Mataji: Again. Seeker lady: “Mother, I am my own master”. Shri Mataji: Come along. Seeker lady: “Mother, I am my own master”. Shri Mataji: Vishuddhi, Nabhi is too…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '“Mother, I am my own master”. Shri Mataji: Again. Seeker lady: “Mother, I am my own master”. Shri Mataji: Come along. Seeker lady: “Mother, I am my own master”. Shri Mataji: Vishuddhi, Nabhi is too…'
    reason: ''
```

</details>

**Lines 35–36** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 27:40 · witness: whisper

> you. [New Sahaja Yogi says it again.] May God bless you. Sahaja Yogi: Can he come to puja Shri Mataji? Shri Mataji: It’s all right. New Sahaja Yogi: Yes? Do you allow me to come to the next puja?…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'you. [New Sahaja Yogi says it again.] May God bless you. Sahaja Yogi: Can he come to puja Shri Mataji? Shri Mataji: It’s all right. New Sahaja Yogi: Yes? Do you allow me to come to the next puja?…'
    reason: ''
```

</details>

**Line 43** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 38:21 · witness: whisper

> She’s now feeling in the left hand. Shri Mataji: It’s all right. Put your hand, up there. She’ll say, “I’m my own master”. Seeker lady: “Ik ben mijn eigen meester”. [“I am my own master”.] [Seeker…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'She’s now feeling in the left hand. Shri Mataji: It’s all right. Put your hand, up there. She’ll say, “I’m my own master”. Seeker lady: “Ik ben mijn eigen meester”. [“I am my own master”.] [Seeker…'
    reason: ''
```

</details>

**Lines 69–70** · looked for in `Workshop-with-the-seekers-Haag-Holland-DP-Opt` at 1:17:53 · witness: whisper

> Bole Shri Mataji, Shri Nirmala Devi ki? Sahaja Yogis: Jai Shri Mataji: Then a good job today. Sahaja Yogi: Thank you, Shri Mataji. Shri Mataji: All right. Now, what about a lady’s somewhere, here…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Bole Shri Mataji, Shri Nirmala Devi ki? Sahaja Yogis: Jai Shri Mataji: Then a good job today. Sahaja Yogi: Thank you, Shri Mataji. Shri Mataji: All right. Now, what about a lady’s somewhere, here…'
    reason: ''
```

</details>
