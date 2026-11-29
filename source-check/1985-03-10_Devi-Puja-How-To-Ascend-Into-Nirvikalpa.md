# EN source check: 1985-03-10_Devi-Puja-How-To-Ascend-Into-Nirvikalpa

**attention** — 2 findings need a person: 2 not in video.

## Sources read

- `transcript_en.txt`
- `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa`: `source/en.srt` and whisper
- `Devi-Puja`: `source/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 7** · looked for in `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 0:27 · witness: srt+whisper

> Breeze will blow, now you won’t have problems.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Breeze will blow, now you won’t have problems.
    reason: ''
```

</details>

**Lines 73–76** · looked for in `Devi-Puja` at 39:18 · witness: srt+whisper

> Just I’ll have some more water. (Puja begins) Small children can come up. Yogi: Small

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Just I’ll have some more water. (Puja begins) Small children can come up. Yogi: Small'
    reason: ''
```

</details>

<details>
<summary>Wording (66) — listed only, does not decide the verdict</summary>

- line 8 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 0:27 · Sahaj -> Sahaja
- line 12 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 3:07 · Sahaj -> Sahaja
- line 13 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 3:22 · benefit [from] it, -> be benefited,
- line 13 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:16 · Sahaj -> Sahaja
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:29 · Sahaj Yog,” -> Sahaja Yoga"
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:46 · Sahaj -> Sahaja
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:46 · Sahaj -> Sahaja
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:55 · Sahaj -> Sahaja
- line 17 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 6:36 · Sahaj -> Sahaja
- line 19 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 7:48 · and -> or
- line 21 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 8:18 · Sahaj -> Sahaja
- line 22 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 8:50 · Sahaj -> Sahaja
- line 23 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:33 · centred -> centered
- line 23 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:38 · centred -> centered
- line 24 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:57 · seekers -> seeker
- line 33 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 13:58 · which -> who
- line 39 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 18:55 · Sahaj -> Sahaja
- line 41 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 20:38 · realise -> realize
- line 41 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 20:41 · Sahaj -> Sahaja
- line 43 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 21:29 · realised -> realized
- line 44 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 21:42 · realise -> realize
- line 49 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 24:37 · Sahaj -> Sahaja
- line 50 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 24:40 · Sahaj -> Sahaja
- line 50 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 24:48 · Sahaj -> Sahaja
- line 54 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 26:51 · any -> anything
- line 54 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 27:05 · neutralise -> neutralize
- line 55 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 28:07 · programme, -> program
- line 57 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 29:40 · Any time, -> Anytime,
- line 58 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 30:08 · Sahaj -> Sahaja
- line 59 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 30:44 · you’d -> you
- line 60 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 31:13 · Sahaj -> Sahaja
- line 61 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 32:10 · realise -> realize
- line 61 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 32:24 · experience, -> experiencer,
- line 66 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 35:05 · I’m -> I am
- line 12 · `Devi-Puja` at 4:12 · Sahaj -> Sahaja
- line 13 · `Devi-Puja` at 4:27 · benefit [from] it, -> be benefited,
- line 13 · `Devi-Puja` at 4:56 · Realisation, -> Realization,
- line 13 · `Devi-Puja` at 5:21 · Sahaj -> Sahaja
- line 14 · `Devi-Puja` at 5:47 · Sahaj Yog,” -> Sahaja Yoga",
- line 14 · `Devi-Puja` at 5:51 · Sahaj -> Sahaja
- line 14 · `Devi-Puja` at 5:51 · Sahaj -> Sahaja
- line 14 · `Devi-Puja` at 6:00 · Sahaj -> Sahaja
- line 17 · `Devi-Puja` at 7:41 · Sahaj -> Sahaja
- line 19 · `Devi-Puja` at 8:53 · and -> or
- line 21 · `Devi-Puja` at 9:23 · Sahaj -> Sahaja
- line 22 · `Devi-Puja` at 9:37 · Sahaj -> Sahaja
- line 23 · `Devi-Puja` at 10:38 · centred -> centered
- line 25 · `Devi-Puja` at 11:33 · it’s -> that's
- line 33 · `Devi-Puja` at 15:03 · which -> who
- line 39 · `Devi-Puja` at 20:00 · Sahaj -> Sahaja
- line 39 · `Devi-Puja` at 20:34 · colour: -> color.
- line 41 · `Devi-Puja` at 21:46 · Sahaj -> Sahaja
- line 43 · `Devi-Puja` at 22:34 · realised -> realized
- line 44 · `Devi-Puja` at 23:28 · you -> he
- line 49 · `Devi-Puja` at 25:42 · Sahaj -> Sahaja
- line 50 · `Devi-Puja` at 25:45 · Sahaj -> Sahaja
- line 50 · `Devi-Puja` at 25:53 · Sahaj -> Sahaja
- line 50 · `Devi-Puja` at 25:55 · behaviour, -> behavior,
- line 54 · `Devi-Puja` at 27:56 · any -> anything
- line 54 · `Devi-Puja` at 28:10 · neutralise -> neutralize
- line 54 · `Devi-Puja` at 28:22 · Sahaj -> Sahaja
- line 55 · `Devi-Puja` at 29:12 · programme, -> program
- line 57 · `Devi-Puja` at 30:45 · Any time, -> Anytime,
- line 58 · `Devi-Puja` at 31:13 · Sahaj -> Sahaja
- line 58 · `Devi-Puja` at 31:25 · Again -> and
- line 71 · `Devi-Puja` at 38:49 · Realised -> realized

</details>
