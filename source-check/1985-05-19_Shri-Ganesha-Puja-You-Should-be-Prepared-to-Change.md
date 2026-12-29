# EN source check: 1985-05-19_Shri-Ganesha-Puja-You-Should-be-Prepared-to-Change

**attention** — 7 findings need a person: 6 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Shri-Ganesha-Puja-Talk`: `source/en.srt` and whisper
- `Shri-Ganesha-Puja`: `source/en.srt` and whisper

## Not in transcript (6)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 14** · `Shri-Ganesha-Puja-Talk` at 11:25 · witness: srt+whisper

> These as our conditioning and our upbringing and also as

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: These as our conditioning and our upbringing and also as
    video: Shri-Ganesha-Puja-Talk
    reason: ''
```

</details>

**Near line 25** · `Shri-Ganesha-Puja-Talk` at 21:22 · witness: srt+whisper

> What is it there? What's it? It's a beetle, Ah can't be afraid of beetles. Alright,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: What is it there? What's it? It's a beetle, Ah can't be afraid of beetles. Alright,
    video: Shri-Ganesha-Puja-Talk
    reason: ''
```

</details>

**Near line 43** · `Shri-Ganesha-Puja-Talk` at 31:45 · witness: srt+whisper

> So that thing is there in the room, I think I have got that thing decoration.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: So that thing is there in the room, I think I have got that thing decoration.
    video: Shri-Ganesha-Puja-Talk
    reason: ''
```

</details>

**Near line 14** · `Shri-Ganesha-Puja` at 13:57 · witness: srt+whisper

> These as our conditioning and our upbringing and also as

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: These as our conditioning and our upbringing and also as
    video: Shri-Ganesha-Puja
    reason: ''
```

</details>

**Near line 25** · `Shri-Ganesha-Puja` at 23:54 · witness: srt+whisper

> What is it there? What's it? It's a beetle, Ah can't be afraid of beetles. Alright,

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: What is it there? What's it? It's a beetle, Ah can't be afraid of beetles. Alright,
    video: Shri-Ganesha-Puja
    reason: ''
```

</details>

**Near line 43** · `Shri-Ganesha-Puja` at 34:17 · witness: srt+whisper

> So that thing is there in the room, I think I have got that thing decoration.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: So that thing is there in the room, I think I have got that thing decoration.
    video: Shri-Ganesha-Puja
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

**Lines 53–191** · `Shri-Ganesha-Puja` at 48:11 · witness: whisper

> Today’s morning puja will be short but afterwards we’ll have lunch, nobody is going to miss Me. All right, so let us have some water to be washed, First, the children should come and wash my feet.…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Today’s morning puja will be short but afterwards we’ll have lunch, nobody is going to miss Me. All right, so let us have some water to be washed, First, the children should come and wash my feet.…
    video: Shri-Ganesha-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (41) — listed only, does not decide the verdict</summary>

- line 8 · `Shri-Ganesha-Puja-Talk` at 3:57 · He’s -> He is
- line 8 · `Shri-Ganesha-Puja-Talk` at 4:18 · mind. He is the Lord He -> mind. He
- line 12 · `Shri-Ganesha-Puja-Talk` at 7:11 · into -> in
- line 15 · `Shri-Ganesha-Puja-Talk` at 14:10 · He’s -> He is
- line 22 · `Shri-Ganesha-Puja-Talk` at 16:50 · sex is all -> sex all
- line 27 · `Shri-Ganesha-Puja-Talk` at 23:15 · sublimate. You -> sublimate it. You
- line 27 · `Shri-Ganesha-Puja-Talk` at 24:16 · of an eternal -> of eternal
- line 29 · `Shri-Ganesha-Puja-Talk` at 25:26 · won’t -> wouldn't
- line 29 · `Shri-Ganesha-Puja-Talk` at 25:26 · like it and -> like and
- line 29 · `Shri-Ganesha-Puja-Talk` at 26:05 · heads that I -> heads, I
- line 29 · `Shri-Ganesha-Puja-Talk` at 26:24 · why then they -> why they
- line 29 · `Shri-Ganesha-Puja-Talk` at 27:30 · hero in -> hero or in
- line 30 · `Shri-Ganesha-Puja-Talk` at 27:48 · above eighty – actors -> above, actors
- line 30 · `Shri-Ganesha-Puja-Talk` at 29:33 · It is [that] -> He thinks
- line 30 · `Shri-Ganesha-Puja-Talk` at 29:33 · mature -> matured
- line 43 · `Shri-Ganesha-Puja-Talk` at 30:57 · why -> what,
- line 44 · `Shri-Ganesha-Puja-Talk` at 33:01 · a burnt wood. Burnt -> a burnt
- line 45 · `Shri-Ganesha-Puja-Talk` at 35:18 · opened -> open
- line 46 · `Shri-Ganesha-Puja-Talk` at 38:10 · brother’s, -> brothers,
- line 46 · `Shri-Ganesha-Puja-Talk` at 39:33 · it’s -> is
- line 48 · `Shri-Ganesha-Puja-Talk` at 42:21 · of the Kundalini -> of Kundalini
- line 11 · `Shri-Ganesha-Puja` at 8:44 · out, -> up
- line 12 · `Shri-Ganesha-Puja` at 9:44 · into -> in
- line 13 · `Shri-Ganesha-Puja` at 11:12 · lunchtime, -> lunch time,
- line 15 · `Shri-Ganesha-Puja` at 16:42 · He’s -> He is
- line 22 · `Shri-Ganesha-Puja` at 19:22 · sex is all -> sex all
- line 22 · `Shri-Ganesha-Puja` at 19:22 · on -> hover
- line 24 · `Shri-Ganesha-Puja` at 20:43 · give a place -> give place
- line 27 · `Shri-Ganesha-Puja` at 25:47 · sublimate. You -> sublimate it. You
- line 27 · `Shri-Ganesha-Puja` at 26:48 · of an eternal -> of eternal
- line 28 · `Shri-Ganesha-Puja` at 27:21 · this -> they
- line 29 · `Shri-Ganesha-Puja` at 27:59 · won’t -> wouldn't
- line 29 · `Shri-Ganesha-Puja` at 27:59 · like it and -> like and
- line 29 · `Shri-Ganesha-Puja` at 30:03 · hero in -> hero or in
- line 30 · `Shri-Ganesha-Puja` at 30:20 · above eighty – actors -> above, actors
- line 44 · `Shri-Ganesha-Puja` at 35:33 · a burnt wood. Burnt -> a burnt
- line 45 · `Shri-Ganesha-Puja` at 37:50 · opened -> open
- line 46 · `Shri-Ganesha-Puja` at 40:43 · brother’s, -> brothers,
- line 46 · `Shri-Ganesha-Puja` at 42:06 · it’s -> is
- line 48 · `Shri-Ganesha-Puja` at 44:39 · and the gold -> and gold
- line 49 · `Shri-Ganesha-Puja` at 45:44 · an -> a

</details>
