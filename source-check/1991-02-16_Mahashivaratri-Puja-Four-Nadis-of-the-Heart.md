# EN source check: 1991-02-16_Mahashivaratri-Puja-Four-Nadis-of-the-Heart

**attention** — 2 findings need a person: 2 not in subtitles.

## Sources read

- `transcript_en.txt`
- `Mahashivaratri-Puja`: `source/en.srt` and whisper
- `Mahashivaratri-Puja-CAM-2`: `source/en.srt` and whisper

## Not in subtitles (2)

A passage that the transcript and whisper both carry and the video's EN subtitles lack: the build would time it from subtitles that do not contain it.

Ways out:

- The subtitles are wrong: correct `final/en.srt` for that video — `source/en.srt` is never edited. Small corrections can be made in the subtitle editor.
- A large passage cannot be fixed by hand: build the missing part of `final/en.srt` from the transcript and whisper by alignment, reviewed in a PR, or time that video from whisper (`timing_source=whisper`).
- The gap is legitimate, the subtitles deliberately cover only the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.
- Whisper is wrong: re-run whisper for the video (`whisper.yml` has `force`).

**Line 100** · `Mahashivaratri-Puja` at 1:04:54 · witness: whisper

> The Puja is quite short, it’s not so big, and this thing, you see, first we’ll do the Puja of Ganesha, has to be worshipped in any case. Then the Devi, little bit. And then only the 108 names of…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: The Puja is quite short, it’s not so big, and this thing, you see, first we’ll do the Puja of Ganesha, has to be worshipped in any case. Then the Devi, little bit. And then only the 108 names of…
    video: Mahashivaratri-Puja
    reason: ''
```

</details>

**Line 100** · `Mahashivaratri-Puja-CAM-2` at 1:02:12 · witness: whisper

> The Puja is quite short, it’s not so big, and this thing, you see, first we’ll do the Puja of Ganesha, has to be worshipped in any case. Then the Devi, little bit. And then only the 108 names of…

The check read `source/en.srt`; a correction is a `final/en.srt` for that video.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_subtitles
    text: The Puja is quite short, it’s not so big, and this thing, you see, first we’ll do the Puja of Ganesha, has to be worshipped in any case. Then the Devi, little bit. And then only the 108 names of…
    video: Mahashivaratri-Puja-CAM-2
    reason: ''
```

</details>

<details>
<summary>Wording (7) — listed only, does not decide the verdict</summary>

- line 26 · `Mahashivaratri-Puja` at 20:06 · beyond a certain -> beyond certain
- line 39 · `Mahashivaratri-Puja` at 27:32 · Alright -> "All right,
- line 46 · `Mahashivaratri-Puja` at 32:25 · time -> times
- line 70 · `Mahashivaratri-Puja` at 46:13 · alright -> all right
- line 9 · `Mahashivaratri-Puja-CAM-2` at 4:42 · it’s -> is
- line 26 · `Mahashivaratri-Puja-CAM-2` at 17:25 · beyond a certain -> beyond certain
- line 46 · `Mahashivaratri-Puja-CAM-2` at 29:44 · time -> times

</details>
