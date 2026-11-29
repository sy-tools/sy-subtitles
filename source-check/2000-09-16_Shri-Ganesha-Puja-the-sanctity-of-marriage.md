# EN source check: 2000-09-16_Shri-Ganesha-Puja-the-sanctity-of-marriage

**attention** — 1 finding needs a person: 1 not in video.

## Sources read

- `transcript_en.txt`
- `Shri-Ganesha-Puja-Talk`: `source/en.srt` and whisper
- `Shri-Ganesha-Puja`: `source/en.srt` and whisper

## Not in video (1)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Line 6** · looked for in `Shri-Ganesha-Puja-Talk` at 0:04 · witness: srt+whisper

> Shri Ganesha Puja, “Your Innocence Will Save This World,” Cabella Ligure (Italy), 16 September 2000

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Shri Ganesha Puja, “Your Innocence Will Save This World,” Cabella Ligure (Italy), 16 September 2000
    reason: ''
```

</details>

<details>
<summary>Wording (17) — listed only, does not decide the verdict</summary>

- line 16 · `Shri-Ganesha-Puja-Talk` at 7:17 · [grape] taste. -> tasting.
- line 16 · `Shri-Ganesha-Puja-Talk` at 7:45 · tested -> tasted
- line 25 · `Shri-Ganesha-Puja-Talk` at 14:38 · [it] -> which
- line 27 · `Shri-Ganesha-Puja-Talk` at 16:37 · I am -> I’m
- line 40 · `Shri-Ganesha-Puja-Talk` at 26:20 · You will -> You’ll
- line 45 · `Shri-Ganesha-Puja-Talk` at 29:16 · I have -> I’ve
- line 47 · `Shri-Ganesha-Puja-Talk` at 30:32 · paralyzed. -> paralysed.
- line 51 · `Shri-Ganesha-Puja-Talk` at 33:52 · amok, -> amuck,
- line 58 · `Shri-Ganesha-Puja-Talk` at 38:17 · I am -> I’m
- line 12 · `Shri-Ganesha-Puja` at 22:05 · understands -> understand
- line 16 · `Shri-Ganesha-Puja` at 25:50 · [grape] taste. -> tasting.
- line 27 · `Shri-Ganesha-Puja` at 35:05 · “I am -> “I’m
- line 41 · `Shri-Ganesha-Puja` at 45:19 · It’s -> Is
- line 45 · `Shri-Ganesha-Puja` at 47:49 · I have -> I’ve
- line 47 · `Shri-Ganesha-Puja` at 49:06 · paralyzed. -> paralysed.
- line 51 · `Shri-Ganesha-Puja` at 52:26 · amok, -> amuck,
- line 58 · `Shri-Ganesha-Puja` at 56:50 · I am -> I’m

</details>
