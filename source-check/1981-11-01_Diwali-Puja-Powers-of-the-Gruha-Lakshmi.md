# EN source check: 1981-11-01_Diwali-Puja-Powers-of-the-Gruha-Lakshmi

**attention** — 2 findings need a person: 1 not in transcript, 1 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Diwali-Puja-Talk`: `source/en.srt` and whisper
- `Gruha-Lakshmi-Puja`: `source/en.srt` and whisper

## Not in transcript (1)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 32** · `Diwali-Puja-Talk` at 25:39 · witness: srt+whisper

> I beg your pardon? The pleasure it gives you.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: I beg your pardon? The pleasure it gives you.
    video: Diwali-Puja-Talk
    reason: ''
```

</details>

## Not in subtitles (1)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Lines 48–165** · `Gruha-Lakshmi-Puja` at 49:06 · witness: whisper

> Mother, may I ask you a question? Shri Mataji: Yes, yes, please, please. Yogi: We are often told not to resist violence, and that’s all right when someone’s being violent to you. What happens when…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: 'Mother, may I ask you a question? Shri Mataji: Yes, yes, please, please. Yogi: We are often told not to resist violence, and that’s all right when someone’s being violent to you. What happens when…'
    video: Gruha-Lakshmi-Puja
    reason: ''
```

</details>

<details>
<summary>Wording (42) — listed only, does not decide the verdict</summary>

- line 17 · `Diwali-Puja-Talk` at 11:42 · things. This -> things, you see. This
- line 32 · `Diwali-Puja-Talk` at 25:39 · Sahaja Yogi: Yes, -> it gives you.
- line 32 · `Diwali-Puja-Talk` at 25:41 · Shri Mataji: -> Yes.
- line 32 · `Diwali-Puja-Talk` at 25:43 · pleasure -> power
- line 32 · `Diwali-Puja-Talk` at 26:05 · power. I mean, power -> power. Power
- line 32 · `Diwali-Puja-Talk` at 29:03 · gives balance -> gives a balance
- line 32 · `Diwali-Puja-Talk` at 29:17 · guru. See -> guru. You see,
- line 32 · `Diwali-Puja-Talk` at 29:22 · cleanse Shri Mataji: That’s -> cleanse. That’s
- line 39 · `Diwali-Puja-Talk` at 35:45 · was -> has
- line 40 · `Diwali-Puja-Talk` at 37:00 · the -> of
- line 42 · `Diwali-Puja-Talk` at 40:17 · growing -> grown
- line 43 · `Diwali-Puja-Talk` at 42:25 · “oh I will live on Spirit” you see. “We -> oh we
- line 43 · `Diwali-Puja-Talk` at 42:38 · concord, complete, -> concord, a complete,
- line 43 · `Diwali-Puja-Talk` at 42:44 · man? You cannot, -> man? Cannot,
- line 43 · `Diwali-Puja-Talk` at 42:58 · particular -> meticulous
- line 45 · `Diwali-Puja-Talk` at 45:57 · king he lives. That -> king That
- line 45 · `Diwali-Puja-Talk` at 46:03 · every thing -> everything
- line 45 · `Diwali-Puja-Talk` at 46:32 · see, they -> see, here they
- line 47 · `Diwali-Puja-Talk` at 47:59 · it -> he
- line 47 · `Diwali-Puja-Talk` at 48:42 · years. Then -> years and then
- line 47 · `Diwali-Puja-Talk` at 48:57 · new -> you
- line 32 · `Gruha-Lakshmi-Puja` at 25:34 · pleasure -> power
- line 32 · `Gruha-Lakshmi-Puja` at 28:54 · gives balance -> gives a balance
- line 32 · `Gruha-Lakshmi-Puja` at 29:13 · cleanse Shri Mataji: That’s -> cleanse. That’s
- line 39 · `Gruha-Lakshmi-Puja` at 35:36 · was -> has
- line 40 · `Gruha-Lakshmi-Puja` at 36:51 · the -> of
- line 42 · `Gruha-Lakshmi-Puja` at 39:29 · have the -> have got the
- line 42 · `Gruha-Lakshmi-Puja` at 40:03 · results, -> result,
- line 42 · `Gruha-Lakshmi-Puja` at 40:37 · that -> then
- line 43 · `Gruha-Lakshmi-Puja` at 42:16 · “oh I will live on Spirit” you see. “We -> oh we
- line 43 · `Gruha-Lakshmi-Puja` at 42:30 · concord, complete, -> concord, a complete,
- line 43 · `Gruha-Lakshmi-Puja` at 42:32 · created. How -> created out of that. How
- line 43 · `Gruha-Lakshmi-Puja` at 42:35 · man? You cannot, -> man? Cannot,
- line 43 · `Gruha-Lakshmi-Puja` at 42:38 · things chaotic, -> things are chaotic,
- line 43 · `Gruha-Lakshmi-Puja` at 42:49 · particular -> meticulous
- line 44 · `Gruha-Lakshmi-Puja` at 45:25 · that all nonsense -> that nonsense
- line 45 · `Gruha-Lakshmi-Puja` at 45:48 · king he lives. That -> king That
- line 45 · `Gruha-Lakshmi-Puja` at 45:54 · every thing -> everything
- line 45 · `Gruha-Lakshmi-Puja` at 46:23 · see, they -> see, here they
- line 47 · `Gruha-Lakshmi-Puja` at 48:07 · has -> we have a
- line 47 · `Gruha-Lakshmi-Puja` at 48:33 · years. Then -> years and then
- line 47 · `Gruha-Lakshmi-Puja` at 48:48 · new -> you

</details>
