# EN source check: 1986-09-07_Shri-Ganesha-Puja-Establishing-Shri-Ganesha-Principle

**attention** — 2 findings need a person: 1 not in video, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Ganesha-Puja-Talk`: `source/en.srt` and whisper
- `Ganesha-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 58–60** · looked for in `Ganesha-Puja-Talk` at 56:42 · witness: srt

> Shri Mataji calls for children to be named in Hindi: Sahaja Yogi called parents with children to be named. So

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Shri Mataji calls for children to be named in Hindi: Sahaja Yogi called parents with children to be named. So'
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

**Lines 77–145** · `Ganesha-Puja` at 1:30:49 · witness: whisper

> And send the children Now come along, wash My Feet. Come along, both of you, come along. Now put up your sleeves first of all, put up your sleeves properly. Good. Both the hands… Recitation of the…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: And send the children Now come along, wash My Feet. Come along, both of you, come along. Now put up your sleeves first of all, put up your sleeves properly. Good. Both the hands… Recitation of the…
    video: Ganesha-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (22) — listed only, does not decide the verdict</summary>

- line 22 · `Ganesha-Puja-Talk` at 19:05 · Ganesh. -> Ganesha.
- line 24 · `Ganesha-Puja-Talk` at 21:31 · Ganesh -> Ganesha
- line 25 · `Ganesha-Puja-Talk` at 22:36 · meaning? -> meanings?
- line 26 · `Ganesha-Puja-Talk` at 24:44 · is -> are
- line 31 · `Ganesha-Puja-Talk` at 32:01 · centre, -> center,
- line 33 · `Ganesha-Puja-Talk` at 34:05 · Ganesh. -> Ganesha.
- line 43 · `Ganesha-Puja-Talk` at 44:40 · is -> are
- line 50 · `Ganesha-Puja-Talk` at 51:51 · the -> a
- line 51 · `Ganesha-Puja-Talk` at 52:45 · sometimes -> sometime
- line 55 · `Ganesha-Puja-Talk` at 55:46 · Ganesh, -> Ganesha,
- line 11 · `Ganesha-Puja` at 24:15 · Ganesh. -> Ganesha.
- line 22 · `Ganesha-Puja` at 38:20 · Ganesh. -> Ganesha.
- line 24 · `Ganesha-Puja` at 40:46 · Ganesh -> Ganesha
- line 25 · `Ganesha-Puja` at 41:52 · meaning? -> meanings?
- line 26 · `Ganesha-Puja` at 43:59 · is -> are
- line 33 · `Ganesha-Puja` at 53:21 · Ganesh. -> Ganesha.
- line 38 · `Ganesha-Puja` at 58:37 · works -> working,
- line 40 · `Ganesha-Puja` at 1:01:26 · every day. -> everyday.
- line 43 · `Ganesha-Puja` at 1:03:55 · is -> are
- line 48 · `Ganesha-Puja` at 1:08:46 · was -> is
- line 55 · `Ganesha-Puja` at 1:15:01 · Ganesh, -> Ganesha,
- line 62 · `Ganesha-Puja` at 1:19:57 · Ganesh -> Ganesha

</details>
