# EN source check: 1987-10-25_Diwali-Puja-Power-of-Innocence-Meaning-of-Nine-of-The-Lakshmis

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Diwali-Puja-Talk`: `final/en.srt` and whisper
- `Diwali-Puja`: `final/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 82–174** · `Diwali-Puja` at 1:03:16 · witness: whisper

> Have you got the Ashta Lakshmi Stotra? You got Ashta Lakshmi Stotra, no? You have. Now, first we’ll do the Ganesha Puja. All right? First we’ll do the Ganesha Puja. You know Atharva Sheersha? You…

The check read `final/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Have you got the Ashta Lakshmi Stotra? You got Ashta Lakshmi Stotra, no? You have. Now, first we’ll do the Ganesha Puja. All right? First we’ll do the Ganesha Puja. You know Atharva Sheersha? You…
    video: Diwali-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (3) — listed only, does not decide the verdict</summary>

- line 13 · `Diwali-Puja-Talk` at 6:09 · side, a foolish -> side – foolish
- line 10 · `Diwali-Puja` at 17:03 · down, nicely. -> down, you know, nicely.
- line 13 · `Diwali-Puja` at 19:00 · side, a foolish -> side – foolish

</details>
