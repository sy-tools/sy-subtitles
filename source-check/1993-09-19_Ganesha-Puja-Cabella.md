# EN source check: 1993-09-19_Ganesha-Puja-Cabella

**attention** — 2 findings need a person: 2 not in transcript.

## Sources read

- `transcript_en.txt`
- `Ganesha-Puja`: `source/en.srt` and whisper
- `Ganesha-Puja-Talk`: `source/en.srt` and whisper

## Not in transcript (2)

Speech that the subtitles and whisper both carry and the transcript lacks.

Ways out:

- The transcript is wrong: add the passage to `transcript_en.txt`.
- The speech is legitimately not transcribed, such as a recitation after the talk: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Near line 29** · `Ganesha-Puja` at 29:46 · witness: srt+whisper

> don't know what you call them ... I miss in English. I don't know if they have - leopards, leopards.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: don't know what you call them ... I miss in English. I don't know if they have - leopards, leopards.
    video: Ganesha-Puja
    reason: ''
```

</details>

**Near line 29** · `Ganesha-Puja-Talk` at 28:30 · witness: srt+whisper

> don't know what you call them ... I miss in English. I don't know if they have - leopards, leopards.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_transcript
    text: don't know what you call them ... I miss in English. I don't know if they have - leopards, leopards.
    video: Ganesha-Puja-Talk
    reason: ''
```

</details>

<details>
<summary>Wording (41) — listed only, does not decide the verdict</summary>

- line 7 · `Ganesha-Puja` at 1:54 · principles -> principle
- line 12 · `Ganesha-Puja` at 7:46 · matured -> mature,
- line 14 · `Ganesha-Puja` at 10:36 · It’s -> Is
- line 14 · `Ganesha-Puja` at 10:36 · the -> is
- line 16 · `Ganesha-Puja` at 13:02 · are -> is
- line 16 · `Ganesha-Puja` at 13:02 · and they -> there
- line 17 · `Ganesha-Puja` at 14:44 · I am -> I'm
- line 23 · `Ganesha-Puja` at 20:54 · on -> from
- line 23 · `Ganesha-Puja` at 21:27 · it’s -> is
- line 24 · `Ganesha-Puja` at 21:54 · acts, -> act
- line 24 · `Ganesha-Puja` at 22:17 · behaviour -> behavior
- line 29 · `Ganesha-Puja` at 30:09 · crows, -> crow,
- line 30 · `Ganesha-Puja` at 31:36 · I have -> I've
- line 30 · `Ganesha-Puja` at 31:43 · I have -> I've
- line 31 · `Ganesha-Puja` at 33:24 · he will -> he'll
- line 34 · `Ganesha-Puja` at 35:27 · you will -> you'll
- line 39 · `Ganesha-Puja` at 39:27 · enamoured -> enamored
- line 40 · `Ganesha-Puja` at 40:31 · I am -> I'm
- line 40 · `Ganesha-Puja` at 40:39 · I am -> I'm
- line 40 · `Ganesha-Puja` at 40:39 · say. -> see;
- line 7 · `Ganesha-Puja-Talk` at 0:37 · principles -> principle
- line 12 · `Ganesha-Puja-Talk` at 6:30 · matured -> mature,
- line 14 · `Ganesha-Puja-Talk` at 9:19 · It’s -> Is
- line 14 · `Ganesha-Puja-Talk` at 9:19 · the -> is
- line 16 · `Ganesha-Puja-Talk` at 11:45 · are -> is
- line 16 · `Ganesha-Puja-Talk` at 11:45 · and they -> there
- line 17 · `Ganesha-Puja-Talk` at 13:27 · I am -> I'm
- line 23 · `Ganesha-Puja-Talk` at 19:37 · on -> from
- line 23 · `Ganesha-Puja-Talk` at 20:11 · it’s -> is
- line 24 · `Ganesha-Puja-Talk` at 20:37 · acts, -> act
- line 24 · `Ganesha-Puja-Talk` at 21:01 · behaviour -> behavior
- line 29 · `Ganesha-Puja-Talk` at 28:52 · crows, -> crow,
- line 30 · `Ganesha-Puja-Talk` at 30:19 · I have -> I've
- line 30 · `Ganesha-Puja-Talk` at 30:27 · I have -> I've
- line 31 · `Ganesha-Puja-Talk` at 32:07 · he will -> he'll
- line 34 · `Ganesha-Puja-Talk` at 34:10 · you will -> you'll
- line 35 · `Ganesha-Puja-Talk` at 35:27 · they will -> there'll
- line 39 · `Ganesha-Puja-Talk` at 38:11 · enamoured -> enamored
- line 40 · `Ganesha-Puja-Talk` at 39:15 · I am -> I'm
- line 40 · `Ganesha-Puja-Talk` at 39:22 · I am -> I'm
- line 40 · `Ganesha-Puja-Talk` at 39:22 · say. -> see;

</details>
