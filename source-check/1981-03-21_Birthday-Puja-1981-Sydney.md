# EN source check: 1981-03-21_Birthday-Puja-1981-Sydney

**attention** — 1 finding needs a person: 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Birthday-Puja`: `source/en.srt` and whisper
- `Birthday-Puja-Talk`: `source/en.srt` and whisper

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 33** · `Birthday-Puja` at 21:18 · witness: whisper

> How the news has been organised, in the nature you see when the flowers bloom, how these bees come all the way; how the birds fly all the way from Siberia to Australia.

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: How the news has been organised, in the nature you see when the flowers bloom, how these bees come all the way; how the birds fly all the way from Siberia to Australia.
    video: Birthday-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (58) — listed only, does not decide the verdict</summary>

- line 8 · `Birthday-Puja` at 5:07 · Sahaj -> Sahaja
- line 12 · `Birthday-Puja` at 7:14 · meet -> reach
- line 20 · `Birthday-Puja` at 12:52 · would -> will
- line 21 · `Birthday-Puja` at 14:46 · suggest, “This is the -> suggest the
- line 25 · `Birthday-Puja` at 17:42 · back and you -> back, you
- line 30 · `Birthday-Puja` at 20:20 · we our -> we worry about our
- line 34 · `Birthday-Puja` at 22:03 · put up, -> could have,
- line 37 · `Birthday-Puja` at 23:19 · you -> we
- line 38 · `Birthday-Puja` at 24:53 · saying that He -> saying he
- line 42 · `Birthday-Puja` at 26:33 · a -> the
- line 43 · `Birthday-Puja` at 27:42 · There’s -> There is
- line 44 · `Birthday-Puja` at 28:10 · is -> It’s
- line 45 · `Birthday-Puja` at 28:58 · in the understanding -> in understanding
- line 46 · `Birthday-Puja` at 29:35 · thinking they -> thinking - oh, they
- line 47 · `Birthday-Puja` at 30:25 · market and you -> market, you
- line 50 · `Birthday-Puja` at 32:14 · It’s category -> It’s a category,
- line 54 · `Birthday-Puja` at 34:50 · it! (laughter) Take care of your -> a
- line 55 · `Birthday-Puja` at 35:31 · Sahaj -> Sahaja
- line 55 · `Birthday-Puja` at 35:35 · Sahaj -> Sahaja
- line 56 · `Birthday-Puja` at 35:49 · Sahaj -> Sahaja
- line 56 · `Birthday-Puja` at 36:04 · way!” Not that. -> way!”
- line 57 · `Birthday-Puja` at 36:35 · example, this finger means something, this -> example, this
- line 61 · `Birthday-Puja` at 39:05 · supreme’, ‘Parra’. -> should be Para
- line 61 · `Birthday-Puja` at 39:30 · Shri -> the
- line 65 · `Birthday-Puja` at 41:02 · told I -> told that I
- line 65 · `Birthday-Puja` at 41:15 · settle, they -> settle down, they
- line 8 · `Birthday-Puja-Talk` at 0:50 · Sahaj -> Sahaja
- line 8 · `Birthday-Puja-Talk` at 0:58 · Mooladhar -> Mooladhara
- line 15 · `Birthday-Puja-Talk` at 3:59 · Mooladhara. Definitely this -> Mooladhara. This
- line 20 · `Birthday-Puja-Talk` at 8:34 · would -> will
- line 21 · `Birthday-Puja-Talk` at 10:28 · suggest, “This is the -> suggest the
- line 25 · `Birthday-Puja-Talk` at 12:41 · outside, is also -> outside, also
- line 25 · `Birthday-Puja-Talk` at 12:49 · you gentleman -> you a gentleman
- line 25 · `Birthday-Puja-Talk` at 13:24 · back and you -> back, you
- line 30 · `Birthday-Puja-Talk` at 16:02 · we our -> we worry about our
- line 34 · `Birthday-Puja-Talk` at 17:45 · put up, -> could have,
- line 37 · `Birthday-Puja-Talk` at 19:07 · frightened of there is no vengence, then -> frightened then
- line 38 · `Birthday-Puja-Talk` at 19:38 · the joke -> the joke joke
- line 38 · `Birthday-Puja-Talk` at 20:35 · saying that He -> saying he
- line 42 · `Birthday-Puja-Talk` at 22:15 · a -> the
- line 43 · `Birthday-Puja-Talk` at 23:24 · There’s -> There is
- line 44 · `Birthday-Puja-Talk` at 23:52 · is -> It’s
- line 45 · `Birthday-Puja-Talk` at 24:40 · in the understanding -> in understanding
- line 46 · `Birthday-Puja-Talk` at 25:17 · thinking they -> thinking - oh, they
- line 46 · `Birthday-Puja-Talk` at 25:23 · things, communists, -> things, you see. Communists!
- line 47 · `Birthday-Puja-Talk` at 26:07 · market and you -> market, you
- line 50 · `Birthday-Puja-Talk` at 27:57 · It’s category -> It’s a category,
- line 54 · `Birthday-Puja-Talk` at 30:32 · it! (laughter) Take care of your -> a
- line 54 · `Birthday-Puja-Talk` at 30:42 · everything. It’s only -> everything. Only
- line 55 · `Birthday-Puja-Talk` at 31:13 · Sahaj -> Sahaja
- line 55 · `Birthday-Puja-Talk` at 31:17 · Sahaj -> Sahaja
- line 56 · `Birthday-Puja-Talk` at 31:31 · Sahaj -> Sahaja
- line 56 · `Birthday-Puja-Talk` at 31:46 · way!” Not that. -> way!”
- line 57 · `Birthday-Puja-Talk` at 32:17 · example, this finger means something, this -> example, this
- line 57 · `Birthday-Puja-Talk` at 32:49 · how much to -> how to
- line 61 · `Birthday-Puja-Talk` at 34:47 · supreme’, ‘Parra’. -> should be Para
- line 65 · `Birthday-Puja-Talk` at 36:45 · told I -> told that I
- line 66 · `Birthday-Puja-Talk` at 37:13 · all the -> all over the

</details>
