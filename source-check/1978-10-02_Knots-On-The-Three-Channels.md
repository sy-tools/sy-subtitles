# EN source check: 1978-10-02_Knots-On-The-Three-Channels

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Knots-In-The-3-Channels-London-NITL-HD`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 134** · looked for in `Knots-In-The-3-Channels-London-NITL-HD` at 1:31:06 · witness: srt+whisper

> I know what is happening to them. They tell lies. Who are you telling lies?

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: I know what is happening to them. They tell lies. Who are you telling lies?
    reason: ''
```

</details>

<details>
<summary>Wording (17) — listed only, does not decide the verdict</summary>

- line 6 · `Knots-In-The-3-Channels-London-NITL-HD` at 0:01 · [The Principle] of Brahma is there, is -> is
- line 17 · `Knots-In-The-3-Channels-London-NITL-HD` at 7:05 · that this -> that this is... this
- line 21 · `Knots-In-The-3-Channels-London-NITL-HD` at 9:28 · comes because -> comes in, because
- line 21 · `Knots-In-The-3-Channels-London-NITL-HD` at 9:39 · outward, -> matter,
- line 28 · `Knots-In-The-3-Channels-London-NITL-HD` at 13:38 · crying, weeping. -> crying and weeping.
- line 31 · `Knots-In-The-3-Channels-London-NITL-HD` at 15:12 · face when -> face you see, when
- line 45 · `Knots-In-The-3-Channels-London-NITL-HD` at 21:21 · can show -> can say show
- line 53 · `Knots-In-The-3-Channels-London-NITL-HD` at 27:23 · knot, first -> knot, you see, first
- line 56 · `Knots-In-The-3-Channels-London-NITL-HD` at 30:31 · not. Here -> not. You see, here
- line 68 · `Knots-In-The-3-Channels-London-NITL-HD` at 37:52 · talk, which -> talk, talk, talk, which
- line 68 · `Knots-In-The-3-Channels-London-NITL-HD` at 37:52 · mind [and[ nothing -> mind nothing
- line 72 · `Knots-In-The-3-Channels-London-NITL-HD` at 40:50 · Now, I -> Now, you see, I
- line 81 · `Knots-In-The-3-Channels-London-NITL-HD` at 46:39 · me, that I -> me, I
- line 82 · `Knots-In-The-3-Channels-London-NITL-HD` at 47:38 · like radiograms -> like the radiograms
- line 109 · `Knots-In-The-3-Channels-London-NITL-HD` at 1:08:11 · another. Accept -> another way. Accept
- line 129 · `Knots-In-The-3-Channels-London-NITL-HD` at 1:25:05 · true in this, but -> true, but
- line 134 · `Knots-In-The-3-Channels-London-NITL-HD` at 1:30:27 · am still waiting -> am waiting

</details>
