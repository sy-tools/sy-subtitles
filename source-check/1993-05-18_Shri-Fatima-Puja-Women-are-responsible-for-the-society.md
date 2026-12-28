# EN source check: 1993-05-18_Shri-Fatima-Puja-Women-are-responsible-for-the-society

**attention** — 2 findings need a person: 2 not in video.

## Sources read

- `transcript_en.txt`
- `Fatima-Puja`: `source/en.srt` and whisper
- `Fatima-Puja-Talk`: `source/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 7–8** · looked for in `Fatima-Puja` at 4:09 · witness: srt

> Sorry, [unclear] it spoils the carpets, be careful. Please be seated. Sorry. I hope you can hear Me all the way, can you? Come forward a little bit. [Starts at 4:08] It is

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Sorry, [unclear] it spoils the carpets, be careful. Please be seated. Sorry. I hope you can hear Me all the way, can you? Come forward a little bit. [Starts at 4:08] It is
    reason: ''
```

</details>

**Lines 46–54** · looked for in `Fatima-Puja` at 44:02 · witness: srt

> Right. So, now we have very few children. How many children we have? Sahaja Yogi: Four, Shri Mataji, for the puja. Shri Mataji: Come along, come along, come along. Let’s sing the Ganesha Stuthi.…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Right. So, now we have very few children. How many children we have? Sahaja Yogi: Four, Shri Mataji, for the puja. Shri Mataji: Come along, come along, come along. Let’s sing the Ganesha Stuthi.…'
    reason: ''
```

</details>

<details>
<summary>Wording (19) — listed only, does not decide the verdict</summary>

- line 15 · `Fatima-Puja` at 13:26 · I’m -> I am
- line 17 · `Fatima-Puja` at 15:58 · this -> his
- line 19 · `Fatima-Puja` at 19:14 · would do. She would wear, -> would wear,
- line 24 · `Fatima-Puja` at 24:07 · else, yes. But -> else. But
- line 27 · `Fatima-Puja` at 27:03 · woman, it shows -> woman shows
- line 35 · `Fatima-Puja` at 35:42 · them, to put -> them, put
- line 35 · `Fatima-Puja` at 35:44 · householders, the women -> householders, women
- line 40 · `Fatima-Puja` at 39:57 · quite -> fighting
- line 41 · `Fatima-Puja` at 42:29 · not doing. -> not.
- line 15 · `Fatima-Puja-Talk` at 9:19 · I’m -> I am
- line 17 · `Fatima-Puja-Talk` at 11:51 · this -> his
- line 19 · `Fatima-Puja-Talk` at 15:07 · would do. She would wear, -> would wear,
- line 24 · `Fatima-Puja-Talk` at 20:00 · else, yes. But -> else. But
- line 27 · `Fatima-Puja-Talk` at 22:56 · woman, it shows -> woman shows
- line 34 · `Fatima-Puja-Talk` at 30:11 · extra”. -> let's go.”
- line 35 · `Fatima-Puja-Talk` at 31:35 · them, to put -> them, put
- line 35 · `Fatima-Puja-Talk` at 31:37 · householders, the women -> householders, women
- line 37 · `Fatima-Puja-Talk` at 33:30 · some time, -> sometime,
- line 40 · `Fatima-Puja-Talk` at 35:51 · quite -> fighting

</details>
