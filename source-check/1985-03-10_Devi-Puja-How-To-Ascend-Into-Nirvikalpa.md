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
<summary>Wording (100) — listed only, does not decide the verdict</summary>

- line 8 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 0:27 · Sahaj -> Sahaja
- line 8 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 0:45 · I am -> I'm
- line 12 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 3:07 · Sahaj -> Sahaja
- line 13 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 3:22 · benefit [from] it, -> be benefited,
- line 13 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:16 · Sahaj -> Sahaja
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:29 · Sahaj Yog,” -> Sahaja Yoga"
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:46 · Sahaj -> Sahaja
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:46 · Sahaj -> Sahaja
- line 14 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 4:55 · Sahaj -> Sahaja
- line 17 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 6:36 · Sahaj -> Sahaja
- line 17 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 6:36 · Yoga a great -> Yoga great
- line 19 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 7:48 · and -> or
- line 21 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 8:18 · Sahaj -> Sahaja
- line 22 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 8:50 · Sahaj -> Sahaja
- line 22 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 8:56 · not a fixed -> not fixed
- line 23 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:17 · three hundred and sixty -> 360
- line 23 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:33 · centred -> centered
- line 23 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:38 · centred -> centered
- line 24 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 9:57 · seekers -> seeker
- line 30 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 12:15 · is a good -> Is good
- line 33 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 13:58 · which -> who
- line 33 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 14:19 · by a great -> by great
- line 36 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 17:25 · root, it doesn’t -> root, doesn't
- line 37 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 17:56 · relationships; we -> relationships. We, we
- line 37 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 18:21 · point, you’ve lost -> point, lost
- line 39 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 18:55 · Sahaj -> Sahaja
- line 41 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 20:21 · everywhere. The -> everywhere. See, the
- line 41 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 20:38 · realise -> realize
- line 41 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 20:41 · Sahaj -> Sahaja
- line 43 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 21:29 · realised -> realized
- line 44 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 21:42 · realise -> realize
- line 49 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 24:37 · Sahaj -> Sahaja
- line 50 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 24:40 · Sahaj -> Sahaja
- line 50 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 24:48 · Sahaj -> Sahaja
- line 51 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 25:10 · with the God -> with God
- line 51 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 25:26 · upset? A peaceful -> upset? Peaceful
- line 52 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 25:51 · you get -> you will get
- line 53 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 26:20 · then a -> then, you see, a
- line 53 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 26:41 · or the other, -> or other,
- line 54 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 26:51 · any -> anything
- line 54 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 27:05 · neutralise -> neutralize
- line 55 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 28:07 · programme, -> program
- line 56 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 28:49 · punish him, let -> punish. Let
- line 57 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 29:40 · Any time, -> Anytime,
- line 58 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 30:08 · Sahaj -> Sahaja
- line 59 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 30:44 · you’d -> you
- line 60 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 31:13 · Sahaj -> Sahaja
- line 61 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 32:10 · realise -> realize
- line 61 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 32:24 · experience, -> experiencer,
- line 64 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 34:28 · Sahaj Yog. -> Sahaja Yoga.
- line 65 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 34:41 · dignity. You see, -> dignity. See
- line 66 · `Devi-Puja-Talk-How-To-Ascend-Into-Nirvikalpa` at 35:05 · I’m -> I am
- line 12 · `Devi-Puja` at 4:12 · Sahaj -> Sahaja
- line 13 · `Devi-Puja` at 4:27 · benefit [from] it, -> be benefited,
- line 13 · `Devi-Puja` at 4:56 · Realisation, -> Realization,
- line 13 · `Devi-Puja` at 5:21 · Sahaj -> Sahaja
- line 14 · `Devi-Puja` at 5:47 · Sahaj Yog,” -> Sahaja Yoga",
- line 14 · `Devi-Puja` at 5:51 · Sahaj -> Sahaja
- line 14 · `Devi-Puja` at 5:51 · Sahaj -> Sahaja
- line 14 · `Devi-Puja` at 6:00 · Sahaj -> Sahaja
- line 15 · `Devi-Puja` at 6:26 · be a basic -> be basic
- line 17 · `Devi-Puja` at 7:41 · Sahaj -> Sahaja
- line 17 · `Devi-Puja` at 7:41 · Yoga a great -> Yoga great
- line 19 · `Devi-Puja` at 8:53 · and -> or
- line 21 · `Devi-Puja` at 9:23 · Sahaj -> Sahaja
- line 22 · `Devi-Puja` at 9:37 · Sahaj -> Sahaja
- line 22 · `Devi-Puja` at 10:01 · not a fixed -> not fixed
- line 23 · `Devi-Puja` at 10:22 · three hundred and sixty -> 360
- line 23 · `Devi-Puja` at 10:38 · centred -> centered
- line 25 · `Devi-Puja` at 11:33 · it’s -> that's
- line 30 · `Devi-Puja` at 13:20 · is a good -> Is good
- line 33 · `Devi-Puja` at 15:03 · which -> who
- line 33 · `Devi-Puja` at 15:24 · by a great -> by great
- line 36 · `Devi-Puja` at 18:30 · root, it doesn’t -> root, doesn't
- line 39 · `Devi-Puja` at 20:00 · Sahaj -> Sahaja
- line 39 · `Devi-Puja` at 20:34 · colour: -> color.
- line 41 · `Devi-Puja` at 21:26 · everywhere. The -> everywhere. See, the
- line 41 · `Devi-Puja` at 21:46 · Sahaj -> Sahaja
- line 43 · `Devi-Puja` at 22:34 · realised -> realized
- line 44 · `Devi-Puja` at 23:28 · you -> he
- line 49 · `Devi-Puja` at 25:42 · Sahaj -> Sahaja
- line 50 · `Devi-Puja` at 25:45 · Sahaj -> Sahaja
- line 50 · `Devi-Puja` at 25:53 · Sahaj -> Sahaja
- line 50 · `Devi-Puja` at 25:55 · behaviour, -> behavior,
- line 51 · `Devi-Puja` at 26:15 · with the God -> with God
- line 51 · `Devi-Puja` at 26:31 · upset? A peaceful -> upset? Peaceful
- line 53 · `Devi-Puja` at 27:46 · or the other, -> or other,
- line 54 · `Devi-Puja` at 27:56 · any -> anything
- line 54 · `Devi-Puja` at 28:10 · neutralise -> neutralize
- line 54 · `Devi-Puja` at 28:22 · Sahaj -> Sahaja
- line 55 · `Devi-Puja` at 29:12 · programme, -> program
- line 56 · `Devi-Puja` at 29:54 · punish him, let -> punish. Let
- line 57 · `Devi-Puja` at 30:45 · Any time, -> Anytime,
- line 58 · `Devi-Puja` at 31:13 · Sahaj -> Sahaja
- line 58 · `Devi-Puja` at 31:25 · Again -> and
- line 60 · `Devi-Puja` at 32:26 · times. If it’s -> times. It's
- line 64 · `Devi-Puja` at 35:33 · Sahaj Yog. -> Sahaja Yoga.
- line 65 · `Devi-Puja` at 35:46 · dignity. You see, -> dignity. See
- line 68 · `Devi-Puja` at 37:02 · it, you must -> it, must
- line 71 · `Devi-Puja` at 38:49 · Realised -> realized

</details>
