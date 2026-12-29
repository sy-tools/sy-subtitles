# EN source check: 2000-12-25_Christmas-Puja-Sacrifice-all-your-six-enemies

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Christmas-Puja-Ganapatipule-India-NITL-RAW`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Christmas-Puja-Talk-Ganapatipule-India-DP-RAW`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Christmas-Puja-Talk`: `source/en.srt` and whisper
- `Christmas-Puja`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Christmas-Puja-2`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 37–46** · looked for in `Christmas-Puja-Talk` at 37:59 · witness: whisper

> “He Prema Murta Jagi Ale” (short Marathi conversation). Shri Mataji: “He Prema Murta Jagi Ale. Prema Murti” Sahaja Yogis: “Bolo Shri Bhagavati Mataji Shri Nirmala Devi Ki! Jai!” Shri Mataji: “May…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: '“He Prema Murta Jagi Ale” (short Marathi conversation). Shri Mataji: “He Prema Murta Jagi Ale. Prema Murti” Sahaja Yogis: “Bolo Shri Bhagavati Mataji Shri Nirmala Devi Ki! Jai!” Shri Mataji: “May…'
    reason: ''
```

</details>

<details>
<summary>Wording (12) — listed only, does not decide the verdict</summary>

- line 7 · `Christmas-Puja-Talk` at 1:45 · know’. These -> Know’ And, these
- line 17 · `Christmas-Puja-Talk` at 18:43 · reaction, as a reaction to -> reaction to
- line 20 · `Christmas-Puja-Talk` at 21:52 · is the, one -> is one
- line 21 · `Christmas-Puja-Talk` at 22:18 · which you will not react, you -> which you
- line 21 · `Christmas-Puja-Talk` at 22:51 · are just watching, just -> are just
- line 27 · `Christmas-Puja-Talk` at 30:24 · Realisation, -> realization,
- line 27 · `Christmas-Puja-Talk` at 30:24 · Realisation. -> realization.
- line 31 · `Christmas-Puja-Talk` at 35:23 · we proud, -> we be proud,
- line 32 · `Christmas-Puja-Talk` at 35:45 · But the, for -> But for
- line 24 · `Christmas-Puja-2` at 35:17 · colour -> color
- line 27 · `Christmas-Puja-2` at 38:44 · Realisation, -> realization,
- line 27 · `Christmas-Puja-2` at 38:49 · Realisation. -> realization.

</details>
