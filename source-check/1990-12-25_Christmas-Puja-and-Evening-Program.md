# EN source check: 1990-12-25_Christmas-Puja-and-Evening-Program

**attention** — 8 findings need a person: 8 not in video.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Talk`: `source/en.srt` and whisper
- `Christmas-Puja`: `source/en.srt` and whisper

## Not in video (8)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 41** · looked for in `Christmas-Puja-Talk` at 42:23 · witness: srt+whisper

> These kind of feelings are myth, it has

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: These kind of feelings are myth, it has
    reason: ''
```

</details>

**Line 42** · looked for in `Christmas-Puja-Talk` at 42:56 · witness: srt+whisper

> also was very essential for you all. And

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: also was very essential for you all. And
    reason: ''
```

</details>

**Line 43** · looked for in `Christmas-Puja-Talk` at 43:36 · witness: srt+whisper

> flourished finally I came on Sahasrara, and this work (Sahaja Yoga) happened in

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: flourished finally I came on Sahasrara, and this work (Sahaja Yoga) happened in
    reason: ''
```

</details>

**Line 43** · looked for in `Christmas-Puja-Talk` at 44:07 · witness: srt+whisper

> today is in a very special sense, is of importance, that

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: today is in a very special sense, is of importance, that
    reason: ''
```

</details>

**Line 45** · looked for in `Christmas-Puja-Talk` at 46:13 · witness: srt+whisper

> be saved, it is okay, let me save it”.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: be saved, it is okay, let me save it”.
    reason: ''
```

</details>

**Line 47** · looked for in `Christmas-Puja-Talk` at 48:20 · witness: srt+whisper

> like Jesus Christ, right? But, that sacrifice should be gladly accepted. It can be

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: like Jesus Christ, right? But, that sacrifice should be gladly accepted. It can be
    reason: ''
```

</details>

**Line 52** · looked for in `Christmas-Puja-Talk` at 54:02 · witness: srt+whisper

> also, great powers as He has, can manifest.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: also, great powers as He has, can manifest.
    reason: ''
```

</details>

**Line 52** · looked for in `Christmas-Puja-Talk` at 54:16 · witness: srt+whisper

> should be in such a way that, there

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: should be in such a way that, there
    reason: ''
```

</details>

<details>
<summary>Wording (62) — listed only, does not decide the verdict</summary>

- line 7 · `Christmas-Puja-Talk` at 1:25 · conception-conception is -> Conception is
- line 7 · `Christmas-Puja-Talk` at 2:30 · all He is -> all is
- line 9 · `Christmas-Puja-Talk` at 3:58 · “How he -> "How is he
- line 9 · `Christmas-Puja-Talk` at 3:58 · he is going -> he going
- line 9 · `Christmas-Puja-Talk` at 4:18 · roadside. So: “Oh, -> So he said: "Oh,
- line 10 · `Christmas-Puja-Talk` at 5:13 · everything. He asked him: “Please -> everything. And he
- line 11 · `Christmas-Puja-Talk` at 5:54 · asanas, all -> asanas, and all
- line 11 · `Christmas-Puja-Talk` at 6:08 · do a little -> do little
- line 14 · `Christmas-Puja-Talk` at 7:53 · you’ll -> you
- line 14 · `Christmas-Puja-Talk` at 7:53 · around -> round
- line 14 · `Christmas-Puja-Talk` at 8:44 · see, just -> see, you are just
- line 15 · `Christmas-Puja-Talk` at 8:59 · that aaaaa! God -> that God
- line 15 · `Christmas-Puja-Talk` at 9:12 · amazing? He -> amazing thing? He
- line 16 · `Christmas-Puja-Talk` at 11:25 · That’s -> But it’s
- line 17 · `Christmas-Puja-Talk` at 12:24 · beautiful, Aaaa, flowers -> beautiful flowers
- line 18 · `Christmas-Puja-Talk` at 13:56 · it is -> it’s
- line 19 · `Christmas-Puja-Talk` at 16:02 · Who, who was -> Who was
- line 21 · `Christmas-Puja-Talk` at 19:21 · They’re -> They are
- line 24 · `Christmas-Puja-Talk` at 23:14 · He’s -> He is
- line 24 · `Christmas-Puja-Talk` at 23:19 · He’s -> He is
- line 25 · `Christmas-Puja-Talk` at 24:34 · give Him! So -> give! So
- line 25 · `Christmas-Puja-Talk` at 25:05 · every thing -> everything
- line 27 · `Christmas-Puja-Talk` at 27:53 · He’s -> He is
- line 27 · `Christmas-Puja-Talk` at 27:53 · I’m -> I am
- line 27 · `Christmas-Puja-Talk` at 27:53 · He’s -> He is
- line 27 · `Christmas-Puja-Talk` at 28:00 · there’s -> there is
- line 31 · `Christmas-Puja-Talk` at 31:46 · there has been very less knowledge. -> in India,
- line 32 · `Christmas-Puja-Talk` at 32:42 · You can see -> you see
- line 36 · `Christmas-Puja-Talk` at 37:07 · told Me -> said,
- line 36 · `Christmas-Puja-Talk` at 37:19 · said good, -> said, "It's good
- line 7 · `Christmas-Puja` at 6:33 · conception-conception is -> Conception is
- line 7 · `Christmas-Puja` at 7:39 · all He is -> all is
- line 9 · `Christmas-Puja` at 9:06 · “How he -> "How is he
- line 9 · `Christmas-Puja` at 9:06 · he is going -> he going
- line 10 · `Christmas-Puja` at 10:21 · everything. He asked him: “Please -> everything. And he
- line 11 · `Christmas-Puja` at 11:02 · asanas, all -> asanas, and all
- line 11 · `Christmas-Puja` at 11:16 · do a little -> do little
- line 14 · `Christmas-Puja` at 13:01 · you’ll -> you
- line 14 · `Christmas-Puja` at 13:01 · around -> round
- line 14 · `Christmas-Puja` at 13:36 · gets passed -> can pass
- line 14 · `Christmas-Puja` at 13:52 · see, just -> see, you are just
- line 15 · `Christmas-Puja` at 14:08 · that aaaaa! God -> that God
- line 15 · `Christmas-Puja` at 14:20 · amazing? He -> amazing thing? He
- line 16 · `Christmas-Puja` at 16:33 · That’s -> But it’s
- line 17 · `Christmas-Puja` at 17:32 · beautiful, Aaaa, flowers -> beautiful flowers
- line 18 · `Christmas-Puja` at 19:04 · it is -> it’s
- line 19 · `Christmas-Puja` at 21:10 · Who, who was -> Who was
- line 21 · `Christmas-Puja` at 24:30 · They’re -> They are
- line 24 · `Christmas-Puja` at 28:22 · He’s -> He is
- line 24 · `Christmas-Puja` at 28:27 · He’s -> He is
- line 25 · `Christmas-Puja` at 29:42 · give Him! So -> give! So
- line 25 · `Christmas-Puja` at 30:14 · every thing -> everything
- line 27 · `Christmas-Puja` at 33:01 · He’s -> He is
- line 27 · `Christmas-Puja` at 33:01 · I’m -> I am
- line 27 · `Christmas-Puja` at 33:01 · He’s -> He is
- line 27 · `Christmas-Puja` at 33:08 · there’s -> there is
- line 32 · `Christmas-Puja` at 37:50 · You can see -> you see
- line 40 · `Christmas-Puja` at 45:37 · Yoga, “Oh! it -> Yoga, It
- line 45 · `Christmas-Puja` at 52:18 · problem, I -> problem, then I
- line 46 · `Christmas-Puja` at 53:00 · very -> so
- line 50 · `Christmas-Puja` at 57:47 · ever hard -> much
- line 50 · `Christmas-Puja` at 57:47 · I may forgive, -> I forgive,

</details>
