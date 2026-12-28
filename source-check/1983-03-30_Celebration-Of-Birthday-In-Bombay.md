# EN source check: 1983-03-30_Celebration-Of-Birthday-In-Bombay

**attention** — 6 findings need a person: 6 not in video.

## Sources read

- `transcript_en.txt`
- `Birthday-Puja-and-Havan`: `source/en.srt` and whisper
- `Birthday-Puja-English-Talk`: `source/en.srt` and whisper

## Not in video (6)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 8** · looked for in `Birthday-Puja-and-Havan` at 6:14 · witness: srt+whisper

> First Bhajan, “Bbhay kaya taya Prabhu Jyachare,” was sung. Shri Mataji remarked, “That was My father’s favorite song”.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: First Bhajan, “Bbhay kaya taya Prabhu Jyachare,” was sung. Shri Mataji remarked, “That was My father’s favorite song”.
    reason: ''
```

</details>

**Lines 33–40** · looked for in `Birthday-Puja-and-Havan` at 23:45 · witness: srt+whisper

> You will not find this union of so many things anywhere and after this specialty of

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: You will not find this union of so many things anywhere and after this specialty of
    reason: ''
```

</details>

**Lines 33–40** · looked for in `Birthday-Puja-and-Havan` at 25:39 · witness: srt+whisper

> such places, (laughs) (sound of fireworks) they are burning crackers one after another (laughs). There are people here who have come from such

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: such places, (laughs) (sound of fireworks) they are burning crackers one after another (laughs). There are people here who have come from such
    reason: ''
```

</details>

**Lines 33–40** · looked for in `Birthday-Puja-and-Havan` at 25:44 · witness: srt+whisper

> and inform people do not fall in to

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: and inform people do not fall in to
    reason: ''
```

</details>

**Lines 33–40** · looked for in `Birthday-Puja-and-Havan` at 29:13 · witness: srt+whisper

> which is required to be honoured or treated with deep respect.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: which is required to be honoured or treated with deep respect.
    reason: ''
```

</details>

**Lines 33–40** · looked for in `Birthday-Puja-and-Havan` at 30:43 · witness: srt+whisper

> them in Maharashtra; with a big heart and

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: them in Maharashtra; with a big heart and
    reason: ''
```

</details>

<details>
<summary>Wording (2) — listed only, does not decide the verdict</summary>

- line 11 · `Birthday-Puja-and-Havan` at 11:51 · such esteem -> suggestive
- line 11 · `Birthday-Puja-and-Havan` at 17:07 · of such tremendous -> of tremendous

</details>
