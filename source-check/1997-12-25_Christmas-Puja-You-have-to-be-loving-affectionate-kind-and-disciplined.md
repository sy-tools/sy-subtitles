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
<summary>Wording (59) — listed only, does not decide the verdict</summary>

- line 24 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 32:27 · centre -> center
- line 29 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 37:01 · have -> are
- line 29 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 37:09 · as -> a
- line 30 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 37:52 · egoists -> egoist.
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:28 · Poona -> Pune
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:31 · Poona -> Pune
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:35 · Poona -> Pune
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:35 · Maharastrians -> Maharashtrians
- line 32 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 40:52 · You -> nicely.
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 42:20 · It’s -> It is
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 42:25 · I’m -> I am
- line 35 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 42:29 · I’m -> I am
- line 36 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 43:45 · it’s -> is
- line 41 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 49:49 · you’ll -> you will
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 49:58 · it’s -> is
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 49:58 · his -> these
- line 42 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 51:00 · “I’ve -> i have
- line 43 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 52:07 · and I’m -> I am
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 55:03 · we -> you
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 55:21 · you’ll -> you will
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 56:17 · learned -> learnt
- line 46 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 56:27 · practise for -> practice
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:09 · maybe -> may
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:23 · other countries. -> another country.
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:50 · and -> of
- line 50 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 58:56 · Sanskritised (sic), -> Sanskritized.
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 59:50 · to -> for
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:38 · that -> what
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:52 · It’s -> It is
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:00:55 · it’s -> is
- line 51 · `Christmas-Puja-Ganapatipule-India-DP-RAW` at 1:01:02 · egotistical -> egoistical,
- line 24 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 28:13 · centre -> center
- line 29 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 32:46 · have -> are
- line 29 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 32:54 · as -> a
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 35:50 · I’ve -> I have
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:03 · ashrams, -> Ashram
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:13 · Poona -> Pune
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:16 · Poona -> Pune
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:21 · Poona -> Pune
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:21 · Maharastrians -> Maharashtrians
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:37 · then -> they
- line 32 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 36:37 · You -> nicely.
- line 35 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 38:15 · I’m -> I am
- line 36 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 39:30 · it’s -> is
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 45:43 · it’s -> is
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 45:43 · his -> these
- line 42 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 46:45 · “I’ve -> i have
- line 43 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 47:53 · and I’m -> I am
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 50:48 · we -> you
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 51:06 · you’ll -> you will
- line 46 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 52:13 · practise for -> practice
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 53:54 · maybe -> may
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:08 · other countries. -> another country.
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:35 · and -> of
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:41 · Sanskritised (sic), -> Sanskritized.
- line 50 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 54:55 · I’m -> I am
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 55:35 · to -> for
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 56:24 · that -> what
- line 51 · `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW` at 56:40 · it’s -> is

</details>
