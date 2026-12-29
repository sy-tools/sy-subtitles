# EN source check: 1977-03-22_Advice-at-Bharatiya-Vidya-Bhavan

**attention** — 3 findings need a person: 1 not in video, 1 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Advice`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 12** · looked for in `Advice` at 2:19 · witness: srt+whisper

> You all achieve depth in Sahaj Yoga & not to be just on shallowness – Mother speaks in Hindi

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: You all achieve depth in Sahaj Yoga & not to be just on shallowness – Mother speaks in Hindi
    reason: ''
```

</details>

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 9** · `Advice` at 0:02 · witness: srt+whisper

> This is a recording of the advice given by her Holiness Mataji Nirmala Devi, on 22nd March 1977, at Bhakti Vidya Bhavana, in the form of questions and answers.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: This is a recording of the advice given by her Holiness Mataji Nirmala Devi, on 22nd March 1977, at Bhakti Vidya Bhavana, in the form of questions and answers.
    video: Advice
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

**Line 86** · `Advice` at 1:09:04 · witness: whisper

> And you see with your vibrations if you have to take a decision,

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: And you see with your vibrations if you have to take a decision,
    video: Advice
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 16 · `Advice` at 6:53 · ego & superego -> ego and superego
- line 23 · `Advice` at 14:42 · itsel,f -> itself,
- line 37 · `Advice` at 31:02 · and this time I have learnt English language & all -> and all
- line 74 · `Advice` at 1:02:04 · alcoholic, -> alcoholics,

</details>
