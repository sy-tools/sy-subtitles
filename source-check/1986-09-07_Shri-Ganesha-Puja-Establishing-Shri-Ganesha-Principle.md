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
<summary>Wording (91) — listed only, does not decide the verdict</summary>

- line 11 · `Ganesha-Puja-Talk` at 5:13 · Omkar. -> Omkara.
- line 13 · `Ganesha-Puja-Talk` at 6:44 · or they trespass -> or trespass
- line 15 · `Ganesha-Puja-Talk` at 10:12 · raised their -> raised [his head] their
- line 17 · `Ganesha-Puja-Talk` at 11:46 · nature, and extracting -> nature, extracting
- line 17 · `Ganesha-Puja-Talk` at 12:37 · cut yourself -> cut off yourself
- line 17 · `Ganesha-Puja-Talk` at 12:37 · yourself off from -> yourself from
- line 22 · `Ganesha-Puja-Talk` at 19:05 · Ganesh. -> Ganesha.
- line 24 · `Ganesha-Puja-Talk` at 21:05 · themselves anymore. They -> themselves. They
- line 24 · `Ganesha-Puja-Talk` at 21:31 · Ganesh -> Ganesha
- line 25 · `Ganesha-Puja-Talk` at 22:36 · meaning? -> meanings?
- line 26 · `Ganesha-Puja-Talk` at 24:28 · But it is so -> But so
- line 26 · `Ganesha-Puja-Talk` at 24:44 · is -> are
- line 28 · `Ganesha-Puja-Talk` at 26:51 · money, position, -> money and position,
- line 28 · `Ganesha-Puja-Talk` at 26:51 · position, and power. -> position, power.
- line 28 · `Ganesha-Puja-Talk` at 27:06 · Ganesha within you: “Oh, -> Ganesha. “Oh,
- line 29 · `Ganesha-Puja-Talk` at 27:47 · behaviour, -> behavior,
- line 29 · `Ganesha-Puja-Talk` at 28:01 · said that anything -> said anything
- line 31 · `Ganesha-Puja-Talk` at 31:40 · schizophrenia and everything—come -> schizophrenia, everything
- line 31 · `Ganesha-Puja-Talk` at 32:01 · centre, -> center,
- line 33 · `Ganesha-Puja-Talk` at 34:05 · Ganesh. -> Ganesha.
- line 33 · `Ganesha-Puja-Talk` at 34:35 · got an actual -> got actual
- line 35 · `Ganesha-Puja-Talk` at 37:04 · magnet? It is -> magnet? Is
- line 36 · `Ganesha-Puja-Talk` at 37:30 · nature: it doesn’t -> nature, doesn’t
- line 36 · `Ganesha-Puja-Talk` at 37:36 · anything. It just -> anything. Just
- line 37 · `Ganesha-Puja-Talk` at 38:18 · You a very -> You very
- line 38 · `Ganesha-Puja-Talk` at 39:22 · What it -> What is it,
- line 40 · `Ganesha-Puja-Talk` at 41:36 · what that -> what is that
- line 43 · `Ganesha-Puja-Talk` at 44:40 · is -> are
- line 43 · `Ganesha-Puja-Talk` at 44:45 · find the whole -> find whole
- line 44 · `Ganesha-Puja-Talk` at 45:41 · Kundalini is -> Kundalini sucks, is
- line 45 · `Ganesha-Puja-Talk` at 45:54 · destructible. The only -> destructible. Only
- line 45 · `Ganesha-Puja-Talk` at 45:59 · thing is, what -> thing what
- line 45 · `Ganesha-Puja-Talk` at 46:47 · universe. Another -> universe. The another
- line 46 · `Ganesha-Puja-Talk` at 47:47 · all the spontaneity -> all spontaneity
- line 47 · `Ganesha-Puja-Talk` at 48:42 · clever. He knows: to please -> knows, please
- line 50 · `Ganesha-Puja-Talk` at 51:46 · hide and how -> hide, how
- line 50 · `Ganesha-Puja-Talk` at 51:51 · the -> a
- line 50 · `Ganesha-Puja-Talk` at 52:26 · essence – it is -> essence, is
- line 51 · `Ganesha-Puja-Talk` at 52:45 · sometimes -> sometime
- line 51 · `Ganesha-Puja-Talk` at 53:37 · feel that when -> feel when
- line 54 · `Ganesha-Puja-Talk` at 55:11 · Ganesha, and go -> Ganesha, go
- line 55 · `Ganesha-Puja-Talk` at 55:46 · Ganesh, -> Ganesha,
- line 11 · `Ganesha-Puja` at 24:15 · Ganesh. -> Ganesha.
- line 13 · `Ganesha-Puja` at 26:00 · or they trespass -> or trespass
- line 17 · `Ganesha-Puja` at 31:01 · nature, and extracting -> nature, extracting
- line 17 · `Ganesha-Puja` at 31:53 · cut yourself -> cut off yourself
- line 17 · `Ganesha-Puja` at 31:53 · yourself off from -> yourself from
- line 18 · `Ganesha-Puja` at 33:05 · up. The marriage -> up. Marriage
- line 18 · `Ganesha-Puja` at 33:44 · has been -> was
- line 22 · `Ganesha-Puja` at 38:20 · Ganesh. -> Ganesha.
- line 24 · `Ganesha-Puja` at 40:12 · of the Sahaja -> of Sahaja
- line 24 · `Ganesha-Puja` at 40:20 · themselves anymore. They -> themselves. They
- line 24 · `Ganesha-Puja` at 40:46 · Ganesh -> Ganesha
- line 25 · `Ganesha-Puja` at 41:52 · meaning? -> meanings?
- line 26 · `Ganesha-Puja` at 43:27 · Especially -> specially
- line 26 · `Ganesha-Puja` at 43:43 · But it is so -> But so
- line 26 · `Ganesha-Puja` at 43:59 · is -> are
- line 28 · `Ganesha-Puja` at 46:06 · money, position, -> money and position,
- line 28 · `Ganesha-Puja` at 46:06 · position, and power. -> position, power.
- line 28 · `Ganesha-Puja` at 46:22 · Ganesha within you: “Oh, -> Ganesha. “Oh,
- line 29 · `Ganesha-Puja` at 47:17 · said that anything -> said anything
- line 31 · `Ganesha-Puja` at 50:56 · schizophrenia and everything—come -> schizophrenia, everything
- line 33 · `Ganesha-Puja` at 53:21 · Ganesh. -> Ganesha.
- line 33 · `Ganesha-Puja` at 53:51 · got an actual -> got actual
- line 35 · `Ganesha-Puja` at 55:14 · one bad -> one badness, bad
- line 36 · `Ganesha-Puja` at 56:25 · It is -> Is
- line 36 · `Ganesha-Puja` at 56:46 · nature: it doesn’t -> nature, doesn’t
- line 36 · `Ganesha-Puja` at 56:51 · anything. It just -> anything. Just
- line 37 · `Ganesha-Puja` at 57:34 · You a very -> You very
- line 38 · `Ganesha-Puja` at 58:37 · What it -> What is it,
- line 38 · `Ganesha-Puja` at 58:37 · it is that -> it, that
- line 38 · `Ganesha-Puja` at 58:37 · works -> working,
- line 40 · `Ganesha-Puja` at 1:00:52 · what that -> what is that
- line 40 · `Ganesha-Puja` at 1:01:26 · every day. -> everyday.
- line 43 · `Ganesha-Puja` at 1:03:55 · is -> are
- line 43 · `Ganesha-Puja` at 1:04:01 · find the whole -> find whole
- line 45 · `Ganesha-Puja` at 1:05:10 · destructible. The only -> destructible. Only
- line 45 · `Ganesha-Puja` at 1:05:15 · thing is, what -> thing what
- line 45 · `Ganesha-Puja` at 1:06:03 · universe. Another -> universe. The another
- line 46 · `Ganesha-Puja` at 1:07:02 · all the spontaneity -> all spontaneity
- line 47 · `Ganesha-Puja` at 1:07:58 · clever. He knows: to please -> knows, please
- line 48 · `Ganesha-Puja` at 1:08:46 · was -> is
- line 50 · `Ganesha-Puja` at 1:10:29 · bird that is -> bird is
- line 50 · `Ganesha-Puja` at 1:11:02 · hide and how -> hide, how
- line 50 · `Ganesha-Puja` at 1:11:42 · essence – it is -> essence, is
- line 51 · `Ganesha-Puja` at 1:12:52 · And you -> And that you
- line 51 · `Ganesha-Puja` at 1:12:52 · feel that when -> feel when
- line 54 · `Ganesha-Puja` at 1:14:27 · Ganesha, and go -> Ganesha, go
- line 55 · `Ganesha-Puja` at 1:15:01 · Ganesh, -> Ganesha,
- line 62 · `Ganesha-Puja` at 1:19:57 · Ganesh -> Ganesha
- line 63 · `Ganesha-Puja` at 1:21:41 · She is always -> She always

</details>
