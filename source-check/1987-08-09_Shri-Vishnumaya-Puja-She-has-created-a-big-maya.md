# EN source check: 1987-08-09_Shri-Vishnumaya-Puja-She-has-created-a-big-maya

**attention** — 2 findings need a person: 2 not in video.

## Sources read

- `transcript_en.txt`
- `Vishnumaya-Puja`: `final/en.srt` and whisper
- `Vishnumaya-Puja-Talk`: `final/en.srt` and whisper

## Not in video (2)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 92–97** · looked for in `Vishnumaya-Puja` at 45:53 · witness: srt+whisper

> Should we do Shri Vishnu’s names first and then the Devi’s … mantras? Shri Mataji: Ah, all right, can do that way. So fifty-one and Yogi: There are twenty-four names for Sushumna, for Shri Vishnu.…

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Should we do Shri Vishnu’s names first and then the Devi’s … mantras? Shri Mataji: Ah, all right, can do that way. So fifty-one and Yogi: There are twenty-four names for Sushumna, for Shri Vishnu.…'
    reason: ''
```

</details>

**Lines 99–100** · looked for in `Vishnumaya-Puja` at 46:54 · witness: srt

> Those who have to read the names, you see, should not tell what is to be done; should sit down with this immediately. Let the little girls come in first. Not very small little girls you see. Say,…

Whisper hears part of this passage: it may be spoken and only missing from the subtitles.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Those who have to read the names, you see, should not tell what is to be done; should sit down with this immediately. Let the little girls come in first. Not very small little girls you see. Say,…
    reason: ''
```

</details>

<details>
<summary>Wording (35) — listed only, does not decide the verdict</summary>

- line 8 · `Vishnumaya-Puja` at 2:48 · organised, -> organized,
- line 9 · `Vishnumaya-Puja` at 4:38 · utilised. -> utilized.
- line 12 · `Vishnumaya-Puja` at 8:16 · coloured -> colored
- line 12 · `Vishnumaya-Puja` at 8:56 · specially -> especially
- line 14 · `Vishnumaya-Puja` at 11:14 · sister’s -> sister
- line 22 · `Vishnumaya-Puja` at 15:27 · apologise. -> apologize.
- line 27 · `Vishnumaya-Puja` at 18:59 · brother,” Whether good, -> brother." Good,
- line 28 · `Vishnumaya-Puja` at 19:36 · collective living. -> collectively.
- line 29 · `Vishnumaya-Puja` at 20:39 · realised -> realized
- line 33 · `Vishnumaya-Puja` at 22:03 · room here, in -> room in
- line 45 · `Vishnumaya-Puja` at 27:44 · fort.” -> fort." "Today?" "Yes."
- line 59 · `Vishnumaya-Puja` at 31:51 · Immediately he becomes -> Immediately becomes
- line 60 · `Vishnumaya-Puja` at 32:41 · honour, -> honor,
- line 83 · `Vishnumaya-Puja` at 41:29 · organisation, -> organization,
- line 84 · `Vishnumaya-Puja` at 42:07 · Self-realisation. -> Self-Realization.
- line 90 · `Vishnumaya-Puja` at 45:09 · Yoga. -> Yoga. May God bless you.
- line 91 · `Vishnumaya-Puja` at 45:57 · done. -> done. May God bless you.
- line 9 · `Vishnumaya-Puja-Talk` at 3:34 · utilised. -> utilized.
- line 12 · `Vishnumaya-Puja-Talk` at 7:12 · coloured -> colored
- line 14 · `Vishnumaya-Puja-Talk` at 9:52 · by a sister, -> by sister.
- line 16 · `Vishnumaya-Puja-Talk` at 12:15 · To -> So
- line 18 · `Vishnumaya-Puja-Talk` at 13:34 · sister’s -> sister
- line 22 · `Vishnumaya-Puja-Talk` at 14:24 · apologise. -> apologize.
- line 27 · `Vishnumaya-Puja-Talk` at 17:56 · brother,” Whether good, -> brother." Good,
- line 28 · `Vishnumaya-Puja-Talk` at 18:32 · collective living. -> collectively.
- line 29 · `Vishnumaya-Puja-Talk` at 19:14 · realisation, -> Realization,
- line 29 · `Vishnumaya-Puja-Talk` at 19:36 · realised -> realized
- line 33 · `Vishnumaya-Puja-Talk` at 21:00 · room here, in -> room in
- line 39 · `Vishnumaya-Puja-Talk` at 24:39 · Poona -> Pune
- line 45 · `Vishnumaya-Puja-Talk` at 26:41 · fort.” -> fort." "Today?" "Yes."
- line 59 · `Vishnumaya-Puja-Talk` at 30:47 · Immediately he becomes -> Immediately becomes
- line 60 · `Vishnumaya-Puja-Talk` at 31:37 · honour, -> honor,
- line 72 · `Vishnumaya-Puja-Talk` at 35:05 · families? -> family?
- line 77 · `Vishnumaya-Puja-Talk` at 37:13 · Centre -> Center
- line 83 · `Vishnumaya-Puja-Talk` at 40:26 · organisation, -> organization,

</details>
