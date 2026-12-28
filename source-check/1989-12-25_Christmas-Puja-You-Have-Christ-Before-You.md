# EN source check: 1989-12-25_Christmas-Puja-You-Have-Christ-Before-You

**attention** — 2 findings need a person: 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Talk-English-Marathi`: `source/en.srt` and whisper
- `Christmas-Puja`: `source/en.srt` and whisper

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 29–37** · `Christmas-Puja-Talk-English-Marathi` at 31:29 · witness: whisper

> Today it’s Christ’s birthday With all my heart today on this big day I have a request that you all have to promise Christ that the way you (Jesus Christ) didn’t believe in any cast, the same way we…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Today it’s Christ’s birthday With all my heart today on this big day I have a request that you all have to promise Christ that the way you (Jesus Christ) didn’t believe in any cast, the same way we…
    video: Christmas-Puja-Talk-English-Marathi
    reason: ''
```

</details>

**Lines 29–37** · `Christmas-Puja` at 34:59 · witness: whisper

> Today it’s Christ’s birthday With all my heart today on this big day I have a request that you all have to promise Christ that the way you (Jesus Christ) didn’t believe in any cast, the same way we…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Today it’s Christ’s birthday With all my heart today on this big day I have a request that you all have to promise Christ that the way you (Jesus Christ) didn’t believe in any cast, the same way we…
    video: Christmas-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (57) — listed only, does not decide the verdict</summary>

- line 8 · `Christmas-Puja-Talk-English-Marathi` at 0:58 · is -> it’s
- line 9 · `Christmas-Puja-Talk-English-Marathi` at 1:38 · its -> it's
- line 9 · `Christmas-Puja-Talk-English-Marathi` at 1:45 · is -> it's
- line 11 · `Christmas-Puja-Talk-English-Marathi` at 3:13 · people, to plunder -> people, plunder
- line 12 · `Christmas-Puja-Talk-English-Marathi` at 3:53 · Christ.4:00 -> Christ.
- line 15 · `Christmas-Puja-Talk-English-Marathi` at 6:05 · you have are -> "You are
- line 17 · `Christmas-Puja-Talk-English-Marathi` at 7:51 · nishanga. -> nisanga.
- line 17 · `Christmas-Puja-Talk-English-Marathi` at 7:59 · from a Christian -> from Christian
- line 17 · `Christmas-Puja-Talk-English-Marathi` at 8:28 · parts, is -> part, it's
- line 18 · `Christmas-Puja-Talk-English-Marathi` at 8:59 · I am -> I'm
- line 18 · `Christmas-Puja-Talk-English-Marathi` at 9:04 · Marriages -> The marriage is
- line 18 · `Christmas-Puja-Talk-English-Marathi` at 9:11 · has -> is
- line 18 · `Christmas-Puja-Talk-English-Marathi` at 9:23 · tapasya -> tapasvita
- line 20 · `Christmas-Puja-Talk-English-Marathi` at 10:57 · not important -> not even important
- line 20 · `Christmas-Puja-Talk-English-Marathi` at 11:12 · is -> it's
- line 21 · `Christmas-Puja-Talk-English-Marathi` at 11:20 · ado -> I know
- line 21 · `Christmas-Puja-Talk-English-Marathi` at 11:29 · as the -> as I, the
- line 21 · `Christmas-Puja-Talk-English-Marathi` at 11:37 · this -> these
- line 21 · `Christmas-Puja-Talk-English-Marathi` at 12:02 · she is -> she's
- line 23 · `Christmas-Puja-Talk-English-Marathi` at 13:14 · Yoga then -> Yoga and then
- line 23 · `Christmas-Puja-Talk-English-Marathi` at 13:27 · is -> it's
- line 23 · `Christmas-Puja-Talk-English-Marathi` at 13:39 · who -> whom
- line 23 · `Christmas-Puja-Talk-English-Marathi` at 13:39 · are married, -> marry,
- line 24 · `Christmas-Puja-Talk-English-Marathi` at 13:49 · I’m -> I am
- line 24 · `Christmas-Puja-Talk-English-Marathi` at 14:43 · the -> to this
- line 25 · `Christmas-Puja-Talk-English-Marathi` at 14:52 · you -> your
- line 25 · `Christmas-Puja-Talk-English-Marathi` at 14:57 · it’s very -> it's [a] very
- line 26 · `Christmas-Puja-Talk-English-Marathi` at 15:38 · on to -> onto
- line 27 · `Christmas-Puja-Talk-English-Marathi` at 16:21 · know you -> know that you
- line 8 · `Christmas-Puja` at 4:01 · is -> it’s
- line 9 · `Christmas-Puja` at 4:41 · its -> it's
- line 9 · `Christmas-Puja` at 4:48 · is -> it's
- line 11 · `Christmas-Puja` at 6:16 · people, to plunder -> people, plunder
- line 12 · `Christmas-Puja` at 6:56 · Christ.4:00 -> Christ.
- line 15 · `Christmas-Puja` at 9:08 · you have are -> "You are
- line 17 · `Christmas-Puja` at 10:54 · nishanga. -> nisanga.
- line 17 · `Christmas-Puja` at 11:02 · from a Christian -> from Christian
- line 18 · `Christmas-Puja` at 11:44 · I have -> I've
- line 18 · `Christmas-Puja` at 11:44 · but -> I mean,
- line 18 · `Christmas-Puja` at 12:02 · I am -> I'm
- line 18 · `Christmas-Puja` at 12:08 · Marriages -> The marriage is
- line 18 · `Christmas-Puja` at 12:14 · has -> is
- line 18 · `Christmas-Puja` at 12:26 · tapasya -> tapasvita
- line 19 · `Christmas-Puja` at 12:45 · to. It’s -> to you. It's
- line 20 · `Christmas-Puja` at 14:00 · not important -> not even important
- line 20 · `Christmas-Puja` at 14:15 · is -> it's
- line 21 · `Christmas-Puja` at 14:32 · as the -> as I, the
- line 21 · `Christmas-Puja` at 14:40 · this -> these
- line 21 · `Christmas-Puja` at 15:05 · she is -> she's
- line 23 · `Christmas-Puja` at 16:17 · Yoga then -> Yoga and then
- line 23 · `Christmas-Puja` at 16:30 · is -> it's
- line 23 · `Christmas-Puja` at 16:43 · who -> whom
- line 24 · `Christmas-Puja` at 17:46 · the -> to this
- line 25 · `Christmas-Puja` at 17:55 · you -> your
- line 25 · `Christmas-Puja` at 18:00 · it’s very -> it's [a] very
- line 26 · `Christmas-Puja` at 18:41 · on to -> onto
- line 27 · `Christmas-Puja` at 19:24 · know you -> know that you

</details>
