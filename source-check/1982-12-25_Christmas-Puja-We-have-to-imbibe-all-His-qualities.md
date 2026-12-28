# EN source check: 1982-12-25_Christmas-Puja-We-have-to-imbibe-all-His-qualities

**attention** — 5 findings need a person: 5 not in video.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Pune-NITL-RAW`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Christmas-Puja-Talk`: `source/en.srt` and whisper
- `Christmas-Puja`: `source/en.srt` and whisper

## Not in video (5)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 41–44** · looked for in `Christmas-Puja-Pune-NITL-RAW` at 25:50 · witness: whisper

> You see, shivayoge Mokshada ekadashi, what else do you want. Did you understand? Today’s day is such a great day very auspicious. 26:58 Puja continues 30:12 We have done Europe, alright.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: You see, shivayoge Mokshada ekadashi, what else do you want. Did you understand? Today’s day is such a great day very auspicious. 26:58 Puja continues 30:12 We have done Europe, alright.
    reason: ''
```

</details>

**Lines 45–49** · looked for in `Christmas-Puja-Pune-NITL-RAW` at 30:24 · witness: whisper

> 30:46 Puja continues. 32:50 in Marathi Distribute the water everywhere around all the corners. 33:40 in Marathi Give him the translation to read (the Australian) where is he. Woran or anyone.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 30:46 Puja continues. 32:50 in Marathi Distribute the water everywhere around all the corners. 33:40 in Marathi Give him the translation to read (the Australian) where is he. Woran or anyone.
    reason: ''
```

</details>

**Lines 50–54** · looked for in `Christmas-Puja-Pune-NITL-RAW` at 33:40 · witness: whisper

> 35:00 in Marathi Now he will say, now give him, 2-3 persons can read. You can also read with them. 58:14 After this now, gregoir has got some names, could you please, no you haven’t got. A yogi: 108

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '35:00 in Marathi Now he will say, now give him, 2-3 persons can read. You can also read with them. 58:14 After this now, gregoir has got some names, could you please, no you haven’t got. A yogi: 108'
    reason: ''
```

</details>

**Lines 55–59** · looked for in `Christmas-Puja-Pune-NITL-RAW` at 58:18 · witness: whisper

> them A yogi: 108 In Marathi: Shri Mataji: You say the names. You hold this; you hold this, see to it that your hand doesn’t go inside. Now take the yoghurt. In the last sugar. Give everyone, the…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'them A yogi: 108 In Marathi: Shri Mataji: You say the names. You hold this; you hold this, see to it that your hand doesn’t go inside. Now take the yoghurt. In the last sugar. Give everyone, the…'
    reason: ''
```

</details>

**Lines 86–91** · looked for in `Christmas-Puja-Pune-NITL-RAW` at 1:44:39 · witness: whisper

> the puja of Mother will not be complete. 2:02:58 in Marathi Is the Mr. Jadhav here who wanted to play the music? He was going to play shehnai what happened. Mr. Mane what happened, we had asked for…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: the puja of Mother will not be complete. 2:02:58 in Marathi Is the Mr. Jadhav here who wanted to play the music? He was going to play shehnai what happened. Mr. Mane what happened, we had asked for…
    reason: ''
```

</details>

<details>
<summary>Wording (37) — listed only, does not decide the verdict</summary>

- line 8 · `Christmas-Puja-Talk` at 7:12 · he’s -> He is
- line 11 · `Christmas-Puja-Talk` at 8:38 · in the Christian -> in Christian
- line 13 · `Christmas-Puja-Talk` at 10:02 · and holy -> and a holy
- line 16 · `Christmas-Puja-Talk` at 11:27 · it is -> it's
- line 17 · `Christmas-Puja-Talk` at 11:33 · it is -> it's
- line 18 · `Christmas-Puja-Talk` at 12:47 · a -> the
- line 19 · `Christmas-Puja-Talk` at 13:13 · alright. -> all right.
- line 19 · `Christmas-Puja-Talk` at 13:35 · we -> you
- line 19 · `Christmas-Puja-Talk` at 13:35 · we -> you
- line 20 · `Christmas-Puja-Talk` at 13:42 · Christ -> Christ's
- line 20 · `Christmas-Puja-Talk` at 14:07 · the -> a
- line 20 · `Christmas-Puja-Talk` at 14:09 · that -> and
- line 22 · `Christmas-Puja-Talk` at 15:15 · Poona -> Pune,
- line 22 · `Christmas-Puja-Talk` at 15:42 · cast, -> caste,
- line 23 · `Christmas-Puja-Talk` at 16:22 · materialist -> materialists
- line 23 · `Christmas-Puja-Talk` at 16:29 · see -> sees,
- line 26 · `Christmas-Puja-Talk` at 18:39 · nothing that -> nothing that, that
- line 26 · `Christmas-Puja-Talk` at 18:49 · anyone. -> anything?
- line 28 · `Christmas-Puja-Talk` at 19:12 · it is -> it's
- line 8 · `Christmas-Puja` at 7:12 · he’s -> He is
- line 11 · `Christmas-Puja` at 8:38 · in the Christian -> in Christian
- line 13 · `Christmas-Puja` at 10:02 · and holy -> and a holy
- line 16 · `Christmas-Puja` at 11:27 · it is -> it's
- line 18 · `Christmas-Puja` at 12:47 · a -> the
- line 19 · `Christmas-Puja` at 13:13 · alright. -> all right.
- line 19 · `Christmas-Puja` at 13:16 · It is -> It's
- line 19 · `Christmas-Puja` at 13:35 · we -> you
- line 19 · `Christmas-Puja` at 13:35 · we -> you
- line 19 · `Christmas-Puja` at 13:35 · ego-less! -> egoless.
- line 20 · `Christmas-Puja` at 14:07 · the -> a
- line 20 · `Christmas-Puja` at 14:09 · that -> and
- line 22 · `Christmas-Puja` at 15:42 · cast, -> caste,
- line 23 · `Christmas-Puja` at 16:22 · materialist -> materialists
- line 23 · `Christmas-Puja` at 16:29 · see -> sees,
- line 26 · `Christmas-Puja` at 18:39 · nothing that -> nothing that, that
- line 26 · `Christmas-Puja` at 18:49 · anyone. -> anything?
- line 28 · `Christmas-Puja` at 19:12 · it is -> it's

</details>
