# EN source check: 1983-09-17_Shri-Ekadasha-Rudra-Puja-We-have-to-drop-out-many-things

**attention** — 3 findings need a person: 1 not in video, 2 not in transcript.

## Sources read

- `transcript_en.txt`
- `Ekadasha-Rudra-Puja`: `source/en.srt` and whisper
- `Ekadasha-Rudra-Puja-Talk`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 43–98** · looked for in `Ekadasha-Rudra-Puja` at 26:14 · witness: srt

> May God bless you. [Hindi about starting the puja] And this sets in when Shiva is angry because Shiva is the real Rudra. And His powers are given to Ekadasha. Shiva is the real ultimate dissolution.…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: May God bless you. [Hindi about starting the puja] And this sets in when Shiva is angry because Shiva is the real Rudra. And His powers are given to Ekadasha. Shiva is the real ultimate dissolution.…
    reason: ''
```

</details>

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 42** · `Ekadasha-Rudra-Puja` at 26:17 · witness: srt+whisper

> May God bless you. May God bless you.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: May God bless you. May God bless you.
    video: Ekadasha-Rudra-Puja
    reason: ''
```

</details>

**Near line 42** · `Ekadasha-Rudra-Puja-Talk` at 26:19 · witness: srt+whisper

> May God bless you. May God bless you.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: May God bless you. May God bless you.
    video: Ekadasha-Rudra-Puja-Talk
    reason: ''
```

</details>

<details>
<summary>Wording (59) — listed only, does not decide the verdict</summary>

- line 9 · `Ekadasha-Rudra-Puja` at 2:23 · set in, -> setting
- line 9 · `Ekadasha-Rudra-Puja` at 2:37 · mean -> means
- line 10 · `Ekadasha-Rudra-Puja` at 2:58 · centre -> center
- line 10 · `Ekadasha-Rudra-Puja` at 2:58 · Virata, -> Virat
- line 10 · `Ekadasha-Rudra-Puja` at 3:05 · Virata, -> Virat
- line 10 · `Ekadasha-Rudra-Puja` at 3:17 · the -> a
- line 14 · `Ekadasha-Rudra-Puja` at 5:25 · transformation, to change -> transformation, change
- line 14 · `Ekadasha-Rudra-Puja` at 5:35 · I have -> I’ve
- line 16 · `Ekadasha-Rudra-Puja` at 8:28 · overactive in you. -> overactive.
- line 17 · `Ekadasha-Rudra-Puja` at 8:41 · centre -> center
- line 17 · `Ekadasha-Rudra-Puja` at 9:13 · Unconscious — the Frankenstein -> unconscious, Frankenstein
- line 19 · `Ekadasha-Rudra-Puja` at 10:38 · developed -> develop
- line 20 · `Ekadasha-Rudra-Puja` at 11:03 · practising -> practicing
- line 20 · `Ekadasha-Rudra-Puja` at 11:22 · get from these -> get these
- line 21 · `Ekadasha-Rudra-Puja` at 12:16 · easier to do it. -> easier.
- line 24 · `Ekadasha-Rudra-Puja` at 14:45 · I have -> I’ve
- line 24 · `Ekadasha-Rudra-Puja` at 14:48 · I am -> I’m
- line 24 · `Ekadasha-Rudra-Puja` at 15:05 · way [and] the vibrations -> way, vibrations
- line 24 · `Ekadasha-Rudra-Puja` at 15:20 · you are -> you’re
- line 24 · `Ekadasha-Rudra-Puja` at 15:42 · you -> we
- line 26 · `Ekadasha-Rudra-Puja` at 16:51 · and give -> and then give
- line 27 · `Ekadasha-Rudra-Puja` at 17:53 · marriage -> marriages
- line 27 · `Ekadasha-Rudra-Puja` at 17:57 · 60 -> sixty
- line 30 · `Ekadasha-Rudra-Puja` at 18:47 · that is concerned. We -> that, we
- line 33 · `Ekadasha-Rudra-Puja` at 20:25 · marriage -> married
- line 35 · `Ekadasha-Rudra-Puja` at 21:11 · Realised -> realized
- line 37 · `Ekadasha-Rudra-Puja` at 22:37 · wood [Mother touches her forehead]. “Touch -> wood you see touch
- line 37 · `Ekadasha-Rudra-Puja` at 22:46 · you can say, -> you say,
- line 37 · `Ekadasha-Rudra-Puja` at 22:46 · wood”. And I -> wood.” I
- line 37 · `Ekadasha-Rudra-Puja` at 22:55 · say it – but -> say but
- line 40 · `Ekadasha-Rudra-Puja` at 24:45 · is -> it’s
- line 9 · `Ekadasha-Rudra-Puja-Talk` at 1:59 · of the destructive -> of destructive
- line 9 · `Ekadasha-Rudra-Puja-Talk` at 1:59 · Void. The Void -> Void. Void
- line 9 · `Ekadasha-Rudra-Puja-Talk` at 2:26 · set in, -> setting
- line 9 · `Ekadasha-Rudra-Puja-Talk` at 2:39 · mean -> means
- line 10 · `Ekadasha-Rudra-Puja-Talk` at 3:00 · centre -> center
- line 10 · `Ekadasha-Rudra-Puja-Talk` at 3:08 · Virata, -> Virat
- line 15 · `Ekadasha-Rudra-Puja-Talk` at 7:31 · Sahaja -> Sahaj
- line 16 · `Ekadasha-Rudra-Puja-Talk` at 8:31 · overactive in you. -> overactive.
- line 17 · `Ekadasha-Rudra-Puja-Talk` at 8:44 · centre -> center
- line 19 · `Ekadasha-Rudra-Puja-Talk` at 10:41 · developed -> develop
- line 20 · `Ekadasha-Rudra-Puja-Talk` at 11:06 · practising -> practicing
- line 20 · `Ekadasha-Rudra-Puja-Talk` at 11:24 · get from these -> get these
- line 21 · `Ekadasha-Rudra-Puja-Talk` at 11:36 · behaviour, -> behavior
- line 22 · `Ekadasha-Rudra-Puja-Talk` at 12:47 · “I’m -> “I am
- line 24 · `Ekadasha-Rudra-Puja-Talk` at 14:47 · I have -> I’ve
- line 24 · `Ekadasha-Rudra-Puja-Talk` at 14:50 · I am -> I’m
- line 24 · `Ekadasha-Rudra-Puja-Talk` at 15:08 · way [and] the vibrations -> way, vibrations
- line 24 · `Ekadasha-Rudra-Puja-Talk` at 15:18 · you are -> you’re
- line 24 · `Ekadasha-Rudra-Puja-Talk` at 15:22 · you are -> you’re
- line 25 · `Ekadasha-Rudra-Puja-Talk` at 15:49 · feet, it doesn’t -> feet, doesn’t
- line 25 · `Ekadasha-Rudra-Puja-Talk` at 16:09 · the Sahaja -> Sahaj
- line 27 · `Ekadasha-Rudra-Puja-Talk` at 17:55 · marriage -> marriages
- line 27 · `Ekadasha-Rudra-Puja-Talk` at 17:59 · 60 -> sixty
- line 29 · `Ekadasha-Rudra-Puja-Talk` at 18:29 · you, that’s good. -> you.
- line 30 · `Ekadasha-Rudra-Puja-Talk` at 18:50 · that is concerned. We -> that, we
- line 33 · `Ekadasha-Rudra-Puja-Talk` at 20:28 · marriage -> married
- line 35 · `Ekadasha-Rudra-Puja-Talk` at 21:14 · Realised -> realized
- line 37 · `Ekadasha-Rudra-Puja-Talk` at 22:40 · wood [Mother touches her forehead]. “Touch -> wood you see touch

</details>
