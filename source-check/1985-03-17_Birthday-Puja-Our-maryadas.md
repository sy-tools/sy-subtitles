# EN source check: 1985-03-17_Birthday-Puja-Our-maryadas

**attention** — 3 findings need a person: 3 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Birthday-Puja-P1`: `source/en.srt` and whisper
- `Birthday-Puja-Talk`: `source/en.srt` and whisper

## Not in subtitles (3)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 29** · `Birthday-Puja-P1` at 18:51 · witness: whisper

> they say “Maaf karo, maaf karo, I am

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: they say “Maaf karo, maaf karo, I am
    video: Birthday-Puja-P1
    reason: ''
```

</details>

**Lines 76–77** · `Birthday-Puja-P1` at 42:21 · witness: whisper

> Let it be, let it be. It’s alright. Sit down! He understands Sahaja Yog! Alright!

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: Let it be, let it be. It’s alright. Sit down! He understands Sahaja Yog! Alright!
    video: Birthday-Puja-P1
    reason: ''
```

</details>

**Line 29** · `Birthday-Puja-Talk` at 17:23 · witness: whisper

> they say “Maaf karo, maaf karo, I am

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: they say “Maaf karo, maaf karo, I am
    video: Birthday-Puja-Talk
    reason: ''
```

</details>

<details>
<summary>Wording (212) — listed only, does not decide the verdict</summary>

- line 6 · `Birthday-Puja-P1` at 1:42 · programme -> program
- line 6 · `Birthday-Puja-P1` at 1:51 · It’s -> Is
- line 6 · `Birthday-Puja-P1` at 2:15 · centre -> center
- line 7 · `Birthday-Puja-P1` at 2:25 · centres -> centers
- line 7 · `Birthday-Puja-P1` at 2:51 · centre. So, -> center.
- line 8 · `Birthday-Puja-P1` at 3:08 · centre, -> center,
- line 8 · `Birthday-Puja-P1` at 3:11 · centre, -> center.
- line 8 · `Birthday-Puja-P1` at 3:14 · centre, -> center
- line 10 · `Birthday-Puja-P1` at 5:48 · it? It’s such -> it? Such
- line 10 · `Birthday-Puja-P1` at 5:51 · camouflage. You must -> camouflage, must
- line 10 · `Birthday-Puja-P1` at 5:51 · understand! You see, -> understand. See
- line 13 · `Birthday-Puja-P1` at 7:04 · understand it. You -> understand. You
- line 16 · `Birthday-Puja-P1` at 9:57 · ego otherwise -> ego, all right. Otherwise
- line 17 · `Birthday-Puja-P1` at 10:14 · to find -> to, say, find
- line 18 · `Birthday-Puja-P1` at 11:36 · I have -> I’ve
- line 18 · `Birthday-Puja-P1` at 11:43 · But it’s very -> But very
- line 18 · `Birthday-Puja-P1` at 11:43 · easy to avoid -> easy, avoid
- line 18 · `Birthday-Puja-P1` at 11:49 · It’s -> Is
- line 19 · `Birthday-Puja-P1` at 12:01 · I have -> I’ve
- line 19 · `Birthday-Puja-P1` at 12:50 · old.” Let -> old, this thing let
- line 23 · `Birthday-Puja-P1` at 14:54 · So, actually -> So you see actually
- line 23 · `Birthday-Puja-P1` at 15:26 · Alright, -> All right,
- line 24 · `Birthday-Puja-P1` at 15:42 · organisers. -> organizers,
- line 24 · `Birthday-Puja-P1` at 16:15 · better. If anybody -> better, anybody
- line 25 · `Birthday-Puja-P1` at 16:38 · I am -> I’m
- line 26 · `Birthday-Puja-P1` at 17:16 · I have -> I’ve
- line 26 · `Birthday-Puja-P1` at 17:19 · alright. -> all right.
- line 27 · `Birthday-Puja-P1` at 17:45 · I just -> Just
- line 28 · `Birthday-Puja-P1` at 18:03 · time to say, -> time say,
- line 28 · `Birthday-Puja-P1` at 18:03 · I am -> I’m
- line 28 · `Birthday-Puja-P1` at 18:18 · “I am -> “I’m
- line 28 · `Birthday-Puja-P1` at 18:18 · I am -> I’m
- line 28 · `Birthday-Puja-P1` at 18:34 · door and somebody -> door somebody
- line 28 · `Birthday-Puja-P1` at 18:34 · somebody is standing -> somebody standing,
- line 29 · `Birthday-Puja-P1` at 18:49 · you. And here -> you, here
- line 29 · `Birthday-Puja-P1` at 19:01 · morning. The reason is this: if -> this: you see, if
- line 29 · `Birthday-Puja-P1` at 19:11 · egoistical. -> egotistical.
- line 30 · `Birthday-Puja-P1` at 19:37 · alright!” -> all right.”
- line 30 · `Birthday-Puja-P1` at 20:05 · stupidly. -> stupidly, they behave stupidly.
- line 40 · `Birthday-Puja-P1` at 25:26 · egoistical and you -> egoistical, you
- line 41 · `Birthday-Puja-P1` at 25:41 · I have -> I’ve
- line 41 · `Birthday-Puja-P1` at 25:46 · “I am -> “I’m
- line 41 · `Birthday-Puja-P1` at 26:02 · criticise, -> criticize,
- line 41 · `Birthday-Puja-P1` at 26:02 · criticise, -> criticize,
- line 46 · `Birthday-Puja-P1` at 27:59 · neutralise it. -> neutralize.
- line 50 · `Birthday-Puja-P1` at 29:23 · behaviour -> behavior
- line 50 · `Birthday-Puja-P1` at 29:25 · sticks and -> sticks you see, and
- line 55 · `Birthday-Puja-P1` at 30:56 · that! This!” Even -> that.” Even
- line 55 · `Birthday-Puja-P1` at 31:10 · England and I -> England, I
- line 60 · `Birthday-Puja-P1` at 34:22 · realise -> realize
- line 62 · `Birthday-Puja-P1` at 36:02 · work out: upside -> work. Upside
- line 64 · `Birthday-Puja-P1` at 37:01 · alright -> all right
- line 65 · `Birthday-Puja-P1` at 37:14 · God! I’ll open it!” (laughter) I -> God.” I
- line 66 · `Birthday-Puja-P1` at 38:41 · there! You must -> there, must
- line 67 · `Birthday-Puja-P1` at 39:05 · I have -> I’ve
- line 69 · `Birthday-Puja-P1` at 39:33 · alright, -> all right,
- line 70 · `Birthday-Puja-P1` at 39:56 · them, take -> them, all that, take
- line 70 · `Birthday-Puja-P1` at 40:03 · you will -> you’ll
- line 70 · `Birthday-Puja-P1` at 40:51 · everyone ‘thou’. -> everyone ‘thou,’ you see. “Thou,”
- line 72 · `Birthday-Puja-P1` at 41:14 · neutralising -> neutralizing
- line 72 · `Birthday-Puja-P1` at 41:23 · neutralise -> neutralize
- line 72 · `Birthday-Puja-P1` at 41:34 · I have -> I’ve
- line 73 · `Birthday-Puja-P1` at 41:48 · points -> point
- line 73 · `Birthday-Puja-P1` at 41:48 · gets -> get
- line 80 · `Birthday-Puja-P1` at 42:49 · husband, if -> husband, you see, if
- line 81 · `Birthday-Puja-P1` at 43:23 · things, how -> things you see how
- line 82 · `Birthday-Puja-P1` at 43:36 · humour -> humor
- line 83 · `Birthday-Puja-P1` at 43:54 · alright. -> all right
- line 84 · `Birthday-Puja-P1` at 44:22 · this we -> this is - we
- line 85 · `Birthday-Puja-P1` at 44:54 · Huxher, -> Haksar,
- line 86 · `Birthday-Puja-P1` at 46:00 · [strength], you -> to
- line 86 · `Birthday-Puja-P1` at 46:22 · She has -> she’s
- line 87 · `Birthday-Puja-P1` at 46:34 · thing. -> thing. About,
- line 89 · `Birthday-Puja-P1` at 47:24 · “What?” I said, -> “What?” Said,
- line 93 · `Birthday-Puja-P1` at 50:04 · I am -> I’m
- line 94 · `Birthday-Puja-P1` at 51:03 · But it depends -> but depends
- line 95 · `Birthday-Puja-P1` at 52:24 · You have -> you’ve
- line 96 · `Birthday-Puja-P1` at 52:44 · they are -> they’re
- line 96 · `Birthday-Puja-P1` at 53:31 · I have -> I’ve
- line 97 · `Birthday-Puja-P1` at 53:58 · gainer. -> gain,
- line 97 · `Birthday-Puja-P1` at 54:05 · gains; the whole -> gains, whole
- line 98 · `Birthday-Puja-P1` at 54:34 · household. You’re not -> household. Not
- line 107 · `Birthday-Puja-P1` at 57:38 · that -> what
- line 107 · `Birthday-Puja-P1` at 57:43 · comes in. See -> comes. See
- line 109 · `Birthday-Puja-P1` at 58:07 · works? -> was,
- line 113 · `Birthday-Puja-P1` at 1:00:00 · in it. -> here.
- line 116 · `Birthday-Puja-P1` at 1:00:40 · Realisation -> Realization
- line 117 · `Birthday-Puja-P1` at 1:00:53 · may be, -> maybe,
- line 118 · `Birthday-Puja-P1` at 1:01:06 · Yoga – you must -> Yoga - must
- line 118 · `Birthday-Puja-P1` at 1:01:29 · I have -> I’ve
- line 119 · `Birthday-Puja-P1` at 1:01:36 · they are -> they’re
- line 119 · `Birthday-Puja-P1` at 1:02:12 · (sic). Alright? -> All right?
- line 121 · `Birthday-Puja-P1` at 1:03:02 · ashram -> ashrams
- line 122 · `Birthday-Puja-P1` at 1:04:26 · Chapel, standing -> Chapel, you see, standing
- line 122 · `Birthday-Puja-P1` at 1:04:38 · alright. -> all right.
- line 123 · `Birthday-Puja-P1` at 1:05:30 · they -> there
- line 125 · `Birthday-Puja-P1` at 1:06:56 · me, you can’t -> Me, can’t
- line 126 · `Birthday-Puja-P1` at 1:08:02 · Honolulu and all, they -> Honolulu, they
- line 126 · `Birthday-Puja-P1` at 1:08:05 · because when he -> because he
- line 126 · `Birthday-Puja-P1` at 1:08:07 · they have -> they’ve
- line 131 · `Birthday-Puja-P1` at 1:10:00 · have a big -> have big
- line 131 · `Birthday-Puja-P1` at 1:10:04 · I have -> I’ve
- line 135 · `Birthday-Puja-P1` at 1:11:10 · here, that one, just. Alright. Now remove this. -> here.
- line 6 · `Birthday-Puja-Talk` at 0:01 · I am very -> very
- line 6 · `Birthday-Puja-Talk` at 0:15 · programme -> program
- line 6 · `Birthday-Puja-Talk` at 0:23 · It’s -> Is
- line 6 · `Birthday-Puja-Talk` at 0:47 · centre -> center
- line 7 · `Birthday-Puja-Talk` at 0:57 · centres -> centers
- line 7 · `Birthday-Puja-Talk` at 1:23 · centre. So, -> center.
- line 10 · `Birthday-Puja-Talk` at 3:12 · it’s -> is
- line 10 · `Birthday-Puja-Talk` at 4:23 · camouflage. You must -> camouflage, must
- line 10 · `Birthday-Puja-Talk` at 4:23 · understand! You see, -> understand. See
- line 14 · `Birthday-Puja-Talk` at 6:04 · this theory -> this thing, theory
- line 15 · `Birthday-Puja-Talk` at 7:02 · much so children -> much, children
- line 16 · `Birthday-Puja-Talk` at 8:30 · ego otherwise -> ego, all right. Otherwise
- line 17 · `Birthday-Puja-Talk` at 8:46 · to find -> to, say, find
- line 17 · `Birthday-Puja-Talk` at 8:50 · like that, -> like, take it like that.
- line 18 · `Birthday-Puja-Talk` at 10:10 · Alright, -> All right,
- line 18 · `Birthday-Puja-Talk` at 10:15 · But it’s very -> But very
- line 18 · `Birthday-Puja-Talk` at 10:15 · easy to avoid -> easy, avoid
- line 18 · `Birthday-Puja-Talk` at 10:22 · It’s -> Is
- line 19 · `Birthday-Puja-Talk` at 10:34 · I have -> I’ve
- line 19 · `Birthday-Puja-Talk` at 11:19 · I have -> I’ve
- line 19 · `Birthday-Puja-Talk` at 11:22 · old.” Let -> old, this thing let
- line 23 · `Birthday-Puja-Talk` at 13:26 · So, actually -> So you see actually
- line 23 · `Birthday-Puja-Talk` at 13:58 · Alright, -> All right,
- line 24 · `Birthday-Puja-Talk` at 14:14 · organisers. -> organizers,
- line 24 · `Birthday-Puja-Talk` at 14:28 · top; like -> top, you see, like
- line 26 · `Birthday-Puja-Talk` at 15:36 · way, that -> way is that
- line 26 · `Birthday-Puja-Talk` at 15:48 · I have -> I’ve
- line 27 · `Birthday-Puja-Talk` at 16:18 · I just -> Just
- line 28 · `Birthday-Puja-Talk` at 16:35 · time to say, -> time say,
- line 28 · `Birthday-Puja-Talk` at 16:35 · I am -> I’m
- line 28 · `Birthday-Puja-Talk` at 17:06 · door and somebody -> door somebody
- line 28 · `Birthday-Puja-Talk` at 17:06 · somebody is standing -> somebody standing,
- line 29 · `Birthday-Puja-Talk` at 17:33 · morning. The reason is this: if -> this: you see, if
- line 29 · `Birthday-Puja-Talk` at 17:39 · egoistical -> egotistical
- line 30 · `Birthday-Puja-Talk` at 18:09 · alright!” -> all right.”
- line 32 · `Birthday-Puja-Talk` at 19:28 · it. That’s -> it. You see that’s
- line 33 · `Birthday-Puja-Talk` at 19:49 · egoistical -> egotistical.
- line 34 · `Birthday-Puja-Talk` at 20:39 · they are -> they’re
- line 34 · `Birthday-Puja-Talk` at 21:03 · egoistical -> egotistical
- line 41 · `Birthday-Puja-Talk` at 24:07 · centre -> center
- line 41 · `Birthday-Puja-Talk` at 24:29 · alright,”. -> all right,”
- line 41 · `Birthday-Puja-Talk` at 24:34 · criticise, -> criticize,
- line 42 · `Birthday-Puja-Talk` at 25:17 · a -> an
- line 46 · `Birthday-Puja-Talk` at 26:22 · alright, -> all right,
- line 46 · `Birthday-Puja-Talk` at 26:31 · neutralise it. -> neutralize.
- line 50 · `Birthday-Puja-Talk` at 27:55 · behaviour -> behavior
- line 51 · `Birthday-Puja-Talk` at 28:00 · And they -> They
- line 55 · `Birthday-Puja-Talk` at 29:28 · that! This!” Even -> that.” Even
- line 57 · `Birthday-Puja-Talk` at 30:42 · alright. -> all right.
- line 62 · `Birthday-Puja-Talk` at 34:34 · work out: upside -> work. Upside
- line 62 · `Birthday-Puja-Talk` at 34:40 · realise -> realize
- line 65 · `Birthday-Puja-Talk` at 35:46 · God! I’ll open it!” (laughter) I -> God.” I
- line 66 · `Birthday-Puja-Talk` at 37:13 · there! You must -> there, must
- line 67 · `Birthday-Puja-Talk` at 37:32 · have read -> have seen, I’ve read
- line 69 · `Birthday-Puja-Talk` at 38:05 · alright, -> all right,
- line 70 · `Birthday-Puja-Talk` at 38:29 · them, take -> them, all that, take
- line 70 · `Birthday-Puja-Talk` at 38:35 · you will -> you’ll
- line 72 · `Birthday-Puja-Talk` at 39:46 · neutralising -> neutralizing
- line 72 · `Birthday-Puja-Talk` at 39:55 · neutralise -> neutralize
- line 72 · `Birthday-Puja-Talk` at 40:07 · I have -> I’ve
- line 73 · `Birthday-Puja-Talk` at 40:20 · points -> point
- line 73 · `Birthday-Puja-Talk` at 40:20 · gets -> get
- line 74 · `Birthday-Puja-Talk` at 40:33 · simple. And laugh -> simple, laugh
- line 80 · `Birthday-Puja-Talk` at 41:21 · husband, if -> husband, you see, if
- line 81 · `Birthday-Puja-Talk` at 41:55 · things, how -> things you see how
- line 82 · `Birthday-Puja-Talk` at 42:08 · humour -> humor
- line 83 · `Birthday-Puja-Talk` at 42:27 · alright, -> all right,
- line 84 · `Birthday-Puja-Talk` at 42:54 · this we -> this is - we
- line 85 · `Birthday-Puja-Talk` at 43:01 · you will -> you’ll
- line 85 · `Birthday-Puja-Talk` at 43:01 · surprised, in the -> surprised, the
- line 85 · `Birthday-Puja-Talk` at 43:26 · Huxher, -> Haksar,
- line 86 · `Birthday-Puja-Talk` at 44:13 · capable! He just -> capable. Just
- line 86 · `Birthday-Puja-Talk` at 44:32 · [strength], you -> to
- line 89 · `Birthday-Puja-Talk` at 45:56 · “What?” I said, -> “What?” Said,
- line 91 · `Birthday-Puja-Talk` at 47:13 · You show -> You see, you show
- line 92 · `Birthday-Puja-Talk` at 47:44 · I am -> I’m
- line 93 · `Birthday-Puja-Talk` at 48:36 · I am -> I’m
- line 94 · `Birthday-Puja-Talk` at 49:35 · But it depends -> but depends
- line 95 · `Birthday-Puja-Talk` at 50:56 · You have -> you’ve
- line 96 · `Birthday-Puja-Talk` at 51:16 · they are -> they’re
- line 96 · `Birthday-Puja-Talk` at 51:33 · idiots! All -> idiots you know, all
- line 96 · `Birthday-Puja-Talk` at 51:53 · donkeys behaving -> donkeys, you see, behaving
- line 97 · `Birthday-Puja-Talk` at 52:37 · gains; the whole -> gains, whole
- line 98 · `Birthday-Puja-Talk` at 53:06 · household. You’re not -> household. Not
- line 101 · `Birthday-Puja-Talk` at 54:43 · alright. -> all right.
- line 107 · `Birthday-Puja-Talk` at 56:10 · Vishnumaya is -> Vishnumaya, you see, is
- line 109 · `Birthday-Puja-Talk` at 56:40 · works? -> was,
- line 117 · `Birthday-Puja-Talk` at 59:31 · Yog, -> Yoga,
- line 118 · `Birthday-Puja-Talk` at 59:38 · Yoga – you must -> Yoga - must
- line 118 · `Birthday-Puja-Talk` at 1:00:01 · I have -> I’ve
- line 119 · `Birthday-Puja-Talk` at 1:00:08 · they are -> they’re
- line 119 · `Birthday-Puja-Talk` at 1:00:16 · you will -> you’ll
- line 119 · `Birthday-Puja-Talk` at 1:00:44 · (sic). Alright? -> All right?
- line 121 · `Birthday-Puja-Talk` at 1:01:34 · alright, -> all right,
- line 121 · `Birthday-Puja-Talk` at 1:01:34 · ashram -> ashrams
- line 123 · `Birthday-Puja-Talk` at 1:03:43 · is Commissioner -> is …that commissioner’s name is what? Commissioner
- line 123 · `Birthday-Puja-Talk` at 1:04:02 · they -> there
- line 123 · `Birthday-Puja-Talk` at 1:04:16 · committee. He must -> committee, must
- line 124 · `Birthday-Puja-Talk` at 1:04:42 · I have -> I’ve
- line 124 · `Birthday-Puja-Talk` at 1:04:46 · But -> That’s
- line 124 · `Birthday-Puja-Talk` at 1:05:05 · after them; must -> after, must
- line 126 · `Birthday-Puja-Talk` at 1:06:23 · Anywhere! I -> Anywhere, you see I
- line 126 · `Birthday-Puja-Talk` at 1:06:37 · because when he -> because he
- line 129 · `Birthday-Puja-Talk` at 1:07:59 · alright? -> all right?
- line 130 · `Birthday-Puja-Talk` at 1:08:13 · they are -> they’re
- line 131 · `Birthday-Puja-Talk` at 1:08:31 · they are -> they’re
- line 131 · `Birthday-Puja-Talk` at 1:08:33 · have a big -> have big
- line 131 · `Birthday-Puja-Talk` at 1:08:36 · I have -> I’ve
- line 135 · `Birthday-Puja-Talk` at 1:09:42 · here, that one, just. Alright. Now remove this. -> here.

</details>
