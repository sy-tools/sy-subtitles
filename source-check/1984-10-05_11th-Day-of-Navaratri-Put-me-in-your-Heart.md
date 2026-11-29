# EN source check: 1984-10-05_11th-Day-of-Navaratri-Put-me-in-your-Heart

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Put-Me-In-Your-Heart-Talk`: `source/en.srt` and whisper
- `Put-Me-In-Your-Heart`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 6–24** · `Put-Me-In-Your-Heart` at 2:31 · witness: whisper

> Please sit down. All right. Sahaja Yogi: Because today we are saying farewell to our Mother for some time and also to our respected brother from Australia, Dr Waren, who has worked tirelessly while…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'Please sit down. All right. Sahaja Yogi: Because today we are saying farewell to our Mother for some time and also to our respected brother from Australia, Dr Waren, who has worked tirelessly while…'
    video: Put-Me-In-Your-Heart
    reason: ''
```

</details>

<details>
<summary>Wording (4) — listed only, does not decide the verdict</summary>

- line 32 · `Put-Me-In-Your-Heart-Talk` at 5:08 · today: -> to him:
- line 32 · `Put-Me-In-Your-Heart-Talk` at 5:13 · play, -> plays,
- line 93 · `Put-Me-In-Your-Heart-Talk` at 38:54 · your -> you
- line 32 · `Put-Me-In-Your-Heart` at 26:48 · today: -> to him:

</details>
