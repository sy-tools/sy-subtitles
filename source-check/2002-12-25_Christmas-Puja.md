# EN source check: 2002-12-25_Christmas-Puja

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Ganapatipule-NITL-RAW`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Christmas-Puja-Talk`: `source/en.srt` and whisper
- `Vaitarna-and-Ganapatipule-impressions`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 22–31** · looked for in `Christmas-Puja-Talk` at 39:02 · witness: whisper

> First I thought I would speak in Marathi because yesterday I said a lot to the Marathis so I thought I will make them understand today. Marathis have so much ego, I don’t know where this came from.…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: First I thought I would speak in Marathi because yesterday I said a lot to the Marathis so I thought I will make them understand today. Marathis have so much ego, I don’t know where this came from.…
    reason: ''
```

</details>

<details>
<summary>Wording (95) — listed only, does not decide the verdict</summary>

- line 6 · `Christmas-Puja-Talk` at 1:08 · realised -> realized
- line 6 · `Christmas-Puja-Talk` at 1:13 · soul. What -> soul and what
- line 7 · `Christmas-Puja-Talk` at 4:26 · what’s -> was
- line 10 · `Christmas-Puja-Talk` at 9:10 · and He was -> and was
- line 10 · `Christmas-Puja-Talk` at 10:38 · they’re -> they are
- line 10 · `Christmas-Puja-Talk` at 11:54 · realised, -> realized.
- line 10 · `Christmas-Puja-Talk` at 12:22 · we -> you
- line 10 · `Christmas-Puja-Talk` at 12:37 · realised -> realized
- line 11 · `Christmas-Puja-Talk` at 16:26 · Sahaj -> Sahaja
- line 11 · `Christmas-Puja-Talk` at 16:37 · They’re -> They are
- line 12 · `Christmas-Puja-Talk` at 17:29 · bad. And for -> bad. For
- line 12 · `Christmas-Puja-Talk` at 17:42 · realised -> realized
- line 12 · `Christmas-Puja-Talk` at 18:18 · and orphans -> and the orphans
- line 12 · `Christmas-Puja-Talk` at 18:54 · organisation. -> organization.
- line 13 · `Christmas-Puja-Talk` at 19:26 · their -> the
- line 14 · `Christmas-Puja-Talk` at 20:00 · Sahaj -> Sahaja
- line 14 · `Christmas-Puja-Talk` at 20:05 · and to see -> and see
- line 15 · `Christmas-Puja-Talk` at 21:01 · rich and another -> rich, another
- line 15 · `Christmas-Puja-Talk` at 22:22 · people -> there
- line 15 · `Christmas-Puja-Talk` at 22:22 · were there who -> were who
- line 15 · `Christmas-Puja-Talk` at 22:27 · Sahaj -> Sahaja
- line 16 · `Christmas-Puja-Talk` at 26:09 · Sahaj -> Sahaja
- line 16 · `Christmas-Puja-Talk` at 26:39 · that -> but
- line 16 · `Christmas-Puja-Talk` at 27:19 · people have? Isn’t -> people? Isn't
- line 17 · `Christmas-Puja-Talk` at 28:47 · act, -> are
- line 17 · `Christmas-Puja-Talk` at 31:29 · Sahaj -> Sahaja
- line 17 · `Christmas-Puja-Talk` at 31:56 · Sahaj -> Sahaja
- line 17 · `Christmas-Puja-Talk` at 32:25 · Sahaj -> Sahaja
- line 17 · `Christmas-Puja-Talk` at 32:43 · advantage of Him. I -> advantage. I
- line 17 · `Christmas-Puja-Talk` at 32:47 · Sahaj -> Sahaja
- line 18 · `Christmas-Puja-Talk` at 36:01 · wrong, but if -> wrong. If
- line 18 · `Christmas-Puja-Talk` at 36:13 · realise -> realize
- line 6 · `Vaitarna-and-Ganapatipule-impressions` at 10:00 · realised -> realized
- line 6 · `Vaitarna-and-Ganapatipule-impressions` at 10:05 · soul. What -> soul and what
- line 7 · `Vaitarna-and-Ganapatipule-impressions` at 13:07 · anything, even -> anything. He even
- line 7 · `Vaitarna-and-Ganapatipule-impressions` at 13:07 · sacrifice -> sacrificed
- line 7 · `Vaitarna-and-Ganapatipule-impressions` at 13:18 · what’s -> was
- line 9 · `Vaitarna-and-Ganapatipule-impressions` at 16:22 · that it’s impossible -> that impossible
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 17:15 · why? -> by,
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 18:02 · and He was -> and was
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 19:30 · they’re -> they are
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 20:35 · principles -> principle
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 20:47 · realised, -> realized.
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 20:50 · realisation. -> Realization.
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 21:00 · ruined -> ruining
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 21:30 · realised -> realized
- line 10 · `Vaitarna-and-Ganapatipule-impressions` at 22:42 · maybe -> may be,
- line 11 · `Vaitarna-and-Ganapatipule-impressions` at 24:46 · Sahaj -> Sahaja
- line 11 · `Vaitarna-and-Ganapatipule-impressions` at 24:57 · Sahaj -> Sahaja
- line 11 · `Vaitarna-and-Ganapatipule-impressions` at 25:19 · Sahaj -> Sahaja
- line 11 · `Vaitarna-and-Ganapatipule-impressions` at 25:29 · They’re -> They are
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 26:21 · bad. And for -> bad. For
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 26:29 · He is -> He's
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 26:34 · realised -> realized
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 27:10 · and orphans -> and the orphans
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 27:23 · Sahaj -> Sahaja
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 27:38 · Sahaj -> Sahaja
- line 12 · `Vaitarna-and-Ganapatipule-impressions` at 27:47 · organisation. -> organization.
- line 13 · `Vaitarna-and-Ganapatipule-impressions` at 28:19 · their -> the
- line 13 · `Vaitarna-and-Ganapatipule-impressions` at 28:23 · Muslim states worst. -> Muslims it's worse.
- line 14 · `Vaitarna-and-Ganapatipule-impressions` at 28:53 · Sahaj -> Sahaja
- line 14 · `Vaitarna-and-Ganapatipule-impressions` at 28:57 · and to see -> and see
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 29:54 · rich and another -> rich, another
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 30:56 · Then -> And
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 31:07 · Sahaj -> Sahaja
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 31:09 · Sahaj -> Sahaja
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 31:14 · people -> there
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 31:14 · were there who -> were who
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 31:19 · Sahaj -> Sahaja
- line 15 · `Vaitarna-and-Ganapatipule-impressions` at 32:58 · Sahaj -> Sahaja
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 34:07 · there -> they
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 35:01 · Sahaj -> Sahaja
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 35:27 · organisation, -> organization,
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 35:31 · that -> but
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 35:44 · their -> these
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 36:11 · people have? Isn’t -> people? Isn't
- line 16 · `Vaitarna-and-Ganapatipule-impressions` at 36:36 · America, it’s such -> America, such
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 37:30 · ‘I’ve -> "I have
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 37:35 · I’ve -> I have
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 37:39 · act, -> are
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 40:21 · Sahaj -> Sahaja
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 40:26 · realisation! -> Realization.
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 40:48 · Sahaj -> Sahaja
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 41:17 · Sahaj -> Sahaja
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 41:39 · Sahaj -> Sahaja
- line 17 · `Vaitarna-and-Ganapatipule-impressions` at 42:01 · realised -> realized
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 42:29 · about -> among
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 42:38 · are -> were
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 43:45 · Sahaj -> Sahaja
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 43:49 · I’ve -> I have
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 44:00 · I’m -> I am
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 44:53 · wrong, but if -> wrong. If
- line 18 · `Vaitarna-and-Ganapatipule-impressions` at 45:05 · realise -> realize
- line 19 · `Vaitarna-and-Ganapatipule-impressions` at 45:35 · money. Above -> money, to above
- line 20 · `Vaitarna-and-Ganapatipule-impressions` at 47:26 · self-realisation. -> Self-realization.

</details>
