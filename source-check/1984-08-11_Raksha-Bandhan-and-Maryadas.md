# EN source check: 1984-08-11_Raksha-Bandhan-and-Maryadas

**attention** — 3 findings need a person: 3 not in video.

## Sources read

- `transcript_en.txt`
- `Raksha-Bandhan-Hounslow-NITL-HD`: `final/en.srt` and whisper

## Not in video (3)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 79–80** · looked for in `Raksha-Bandhan-Hounslow-NITL-HD` at 39:36 · witness: srt+whisper

> That is very important. You must ascend. Otherwise, whatever problems I solve, you get into another problem, then you get into another problem. Now the relationship – say you have an ashram;…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: That is very important. You must ascend. Otherwise, whatever problems I solve, you get into another problem, then you get into another problem. Now the relationship – say you have an ashram;…
    reason: ''
```

</details>

**Line 82** · looked for in `Raksha-Bandhan-Hounslow-NITL-HD` at 41:32 · witness: srt+whisper

> And the kind of a house I have to carry!

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: And the kind of a house I have to carry!
    reason: ''
```

</details>

**Lines 91–107** · looked for in `Raksha-Bandhan-Hounslow-NITL-HD` at 48:50 · witness: srt+whisper

> May God bless you. TIE THE RAKHI AND HAVAN: (Informal conversation with yogis about who will live in which ashrams) This house has too much right-side. [Inaudible] It’s a very right-sided house,…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'May God bless you. TIE THE RAKHI AND HAVAN: (Informal conversation with yogis about who will live in which ashrams) This house has too much right-side. [Inaudible] It’s a very right-sided house,…'
    reason: ''
```

</details>

<details>
<summary>Wording (3) — listed only, does not decide the verdict</summary>

- line 70 · `Raksha-Bandhan-Hounslow-NITL-HD` at 31:23 · do? Just wait. At -> do? At
- line 79 · `Raksha-Bandhan-Hounslow-NITL-HD` at 38:44 · Bible, just as a Bible. They -> Bible, They
- line 90 · `Raksha-Bandhan-Hounslow-NITL-HD` at 48:15 · happy, you should tie the rakhi. And -> happy, And

</details>
