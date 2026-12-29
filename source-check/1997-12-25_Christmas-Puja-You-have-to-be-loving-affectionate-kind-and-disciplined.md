# EN source check: 1997-12-25_Christmas-Puja-You-have-to-be-loving-affectionate-kind-and-disciplined

**attention** — 4 findings need a person: 2 order, 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Ganapatipule-India-DP-RAW`: `source/en.srt` and whisper
- `Christmas-Puja-Ganapatipule-NITL-RAW`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW`: `source/en.srt` and whisper

## Order (2)

The transcript's order differs from the order spoken.

Ways out:

- The transcript is wrong: correct the order in `transcript_en.txt`. Where a finding says the passage is written again, one of the two copies goes.

**Line 22** · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 32:58 · witness: srt+whisper

> spoken after lines 23-24: that they don’t realise what they have done is the crime which is punishable by all Divine laws. If you want to do anything you must tell me beforehand. You must consult Me…

**Line 22** · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 28:43 · witness: srt+whisper

> spoken after lines 23-24: that they don’t realise what they have done is the crime which is punishable by all Divine laws. If you want to do anything you must tell me beforehand. You must consult Me…

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 57–58** · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:04:27 · witness: whisper

> all. Normally after my lecture I give realisation to people – but you all have got it already. You can just put your hands and see for yourself if you have the cool breeze or not. And face yourself.…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: all. Normally after my lecture I give realisation to people – but you all have got it already. You can just put your hands and see for yourself if you have the cool breeze or not. And face yourself.…
    video: Christmas-Puja-Ganapatipule-India-DP-RAW
    reason: ''
```

</details>

**Lines 57–58** · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 1:00:13 · witness: whisper

> all. Normally after my lecture I give realisation to people – but you all have got it already. You can just put your hands and see for yourself if you have the cool breeze or not. And face yourself.…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: all. Normally after my lecture I give realisation to people – but you all have got it already. You can just put your hands and see for yourself if you have the cool breeze or not. And face yourself.…
    video: Christmas-Puja-Talk-Ganapatipule-India-DP-RAW
    reason: ''
```

</details>

<details>
<summary>Wording (106) — listed only, does not decide the verdict</summary>

- line 21 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 31:56 · here are Indians -> here Indians
- line 23 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 32:01 · north of India. -> North India.
- line 24 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 32:27 · centre -> center
- line 29 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 37:01 · have -> are
- line 29 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 37:09 · as -> a
- line 30 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 37:52 · egoists -> egoist.
- line 30 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 38:41 · Romeo and Juliet, -> Romeo, Juliet,doesn't
- line 30 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 38:41 · Juliet, it doesn’t -> Juliet,doesn't
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:18 · ashrams, -> Ashram
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:28 · Poona -> Pune
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:31 · Poona -> Pune
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:35 · Poona -> Pune
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:35 · Maharastrians -> Maharashtrians
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:52 · You -> nicely.
- line 33 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 41:11 · Egotistical -> Egoistical
- line 33 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 41:24 · Unless and until -> Unless until
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 42:20 · It’s -> It is
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 42:25 · I’m -> I am
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 42:29 · I’m -> I am
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 43:11 · kind and you -> kind, you
- line 36 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 43:45 · it’s -> is
- line 37 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 43:54 · countries with -> countries,you see I had to with
- line 40 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 48:36 · nice. It’s the -> nice. The
- line 41 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 49:49 · you’ll -> you will
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 49:58 · it’s -> is
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 49:58 · his -> these
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 51:00 · “I’ve -> i have
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 51:06 · yourself, are -> yourself you are
- line 43 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 52:07 · and I’m -> I am
- line 43 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 52:30 · have a child, -> have child,
- line 45 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 53:25 · say now, “Mother -> say ''Mother,
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 55:03 · we -> you
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 55:08 · powerful, and, no -> powerful. No
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 55:21 · you’ll -> you will
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 56:17 · learned -> learnt
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 56:27 · practise for -> practice
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:09 · maybe -> may
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:09 · not so -> not be so
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:23 · other countries. -> another country.
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:32 · two or three -> two, three
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:41 · side and then -> side, then
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:50 · and -> of
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:56 · Sanskritised (sic), -> Sanskritized.
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 59:50 · to -> for
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:38 · that -> what
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:47 · Marathi. But Marathi -> Marathi. Marathi
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:52 · It’s -> It is
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:55 · it’s -> is
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:01:02 · egotistical -> egoistical,
- line 52 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:01:20 · or the -> or what we call the
- line 52 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:01:58 · and… -> and respect
- line 54 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:02:04 · saying things. Not -> saying. Not
- line 54 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:02:19 · others. All -> others, to address others. All
- line 54 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:02:48 · say because to -> say. To
- line 56 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:03:44 · is a short -> is short
- line 21 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 27:41 · here are Indians -> here Indians
- line 23 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 27:47 · north of India. -> North India.
- line 24 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 28:13 · centre -> center
- line 29 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 32:46 · have -> are
- line 29 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 32:54 · as -> a
- line 30 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 34:26 · Romeo and Juliet, -> Romeo, Juliet,doesn't
- line 30 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 34:26 · Juliet, it doesn’t -> Juliet,doesn't
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 35:50 · I’ve -> I have
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:03 · ashrams, -> Ashram
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:13 · Poona -> Pune
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:16 · Poona -> Pune
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:21 · Poona -> Pune
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:21 · Maharastrians -> Maharashtrians
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:37 · then -> they
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:37 · You -> nicely.
- line 33 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:56 · Egotistical -> Egoistical
- line 33 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 37:09 · Unless and until -> Unless until
- line 35 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 38:15 · I’m -> I am
- line 35 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 38:56 · kind and you -> kind, you
- line 36 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 39:30 · it’s -> is
- line 37 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 39:39 · countries with -> countries,you see I had to with
- line 40 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 44:21 · nice. It’s the -> nice. The
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 45:43 · it’s -> is
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 45:43 · his -> these
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 46:45 · “I’ve -> i have
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 46:51 · yourself, are -> yourself you are
- line 43 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 47:53 · and I’m -> I am
- line 43 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 48:15 · have a child, -> have child,
- line 45 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 49:10 · say now, “Mother -> say ''Mother,
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 50:48 · we -> you
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 50:53 · powerful, and, no -> powerful. No
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 51:06 · you’ll -> you will
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 52:13 · practise for -> practice
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 53:54 · maybe -> may
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 53:54 · not so -> not be so
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:08 · other countries. -> another country.
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:17 · two or three -> two, three
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:26 · side and then -> side, then
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:35 · and -> of
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:41 · Sanskritised (sic), -> Sanskritized.
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:55 · I’m -> I am
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 55:35 · to -> for
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 56:24 · that -> what
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 56:32 · Marathi. But Marathi -> Marathi. Marathi
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 56:40 · it’s -> is
- line 52 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 57:06 · or the -> or what we call the
- line 52 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 57:43 · and… -> and respect
- line 54 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 57:49 · saying things. Not -> saying. Not
- line 54 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 58:04 · others. All -> others, to address others. All
- line 54 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 58:33 · say because to -> say. To
- line 56 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 59:30 · is a short -> is short

</details>
