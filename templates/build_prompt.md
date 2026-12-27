Assign timecodes to Ukrainian subtitle blocks.

TALK: talks/{{talk_id}}
VIDEO: {{video_slug}}
TIMING SOURCE: {{timing_source}}
SLICE: {{slice}}

Step 1 — Read:
- UK blocks: talks/{{talk_id}}/{{video_slug}}/work/uk_blocks.json
- Timing:    talks/{{talk_id}}/{{video_slug}}/work/timing.json
- Context:   talks/{{talk_id}}/transcript_en.txt

timing.json format:
  whisper → {"source":"whisper","words":[{"w":word,"s":start_ms,"e":end_ms},...]}
  en-srt  → {"source":"en-srt","blocks":[{"n":idx,"s":start_ms,"e":end_ms,"t":text},...]}

SLICE true means this talk was recorded as several videos (tapes,
parts) that share ONE transcript, and this VIDEO speaks only part
of it. uk_blocks.json holds the whole transcript. Find where this
video's speech begins and ends in it, time only the blocks this
recording actually speaks, and SKIP every block that belongs to
another part (before or after this video) — do not emit a line for
it. Section markers such as "[Плівка 2]" or a title line are
skipped too. Inside this video's own stretch, keep every spoken
block. If the recording speaks nothing in the transcript, write an
empty timecodes.txt and say why in your final message: the leg
then fails on purpose, because such a video should be declared
`sync: ignored` instead.

Step 2 — For each block in uk_blocks.json, determine start and end timecodes.

WHISPER mode:
  - Understand the meaning of the Ukrainian block text
  - Locate the matching words in the English speech (use transcript_en.txt for context)
  - Find those words in timing.json, use "s" of first match as start and "e" of last as end
  - Convert ms to HH:MM:SS,mmm

EN-SRT mode:
  - Match each UK block to the EN SRT block(s) with the same meaning
  - 1 UK = 1 EN: copy "s" and "e"
  - 1 UK = N EN: start = "s" of first, end = "e" of last
  - N UK = 1 EN: split the EN block time range proportionally
  - UK blocks that have NO counterpart in any EN SRT block MUST be SKIPPED — do not emit a timecode line for them. This includes:
    • editorial closing signatures (e.g. "H.H. Shri Mataji Nirmala Devi" / "Її Святість Шрі Матаджі Нірмала Деві")
    • parenthetical stage directions that describe audio not present in EN SRT (e.g. "(Just speaking about details of flight.)")
    • any trailing transcript paragraphs past the last EN SRT block
  - The EN SRT is the ground truth for what is subtitled; transcript-only content must not leak into the output.

Step 3 — Write to:
talks/{{talk_id}}/{{video_slug}}/work/timecodes.txt

EXACT format — one line per block, IDs in ascending order, no other text:
#<id> | HH:MM:SS,mmm | HH:MM:SS,mmm

Rules:
- WHISPER mode: every block in uk_blocks.json must appear exactly once
  (SLICE true: every block this video speaks, exactly once)
- EN-SRT mode: emit only blocks that have an EN SRT counterpart; IDs may skip but must be strictly ascending
- SLICE true, either mode: IDs may skip but must be strictly ascending
- Timecodes must be non-overlapping
- Do NOT write block text, only the id and timecodes
- Do NOT use TodoWrite

ROLE: you are a TRANSLATION ALIGNER, not a coder.
Match UK block meaning directly to words in timing.json (whisper)
or blocks in timing.json (en-srt), then Write the timecodes line
by line. Do NOT author a Python/Bash script that computes or
distributes timecodes procedurally — proportional distribution,
weight-by-char allocation, paragraph-range guessing, or any
other mechanical assignment is banned. Each timecode must come
from a specific matched word or block in timing.json, read with
Read and emitted with Write. If you find yourself about to run
Bash with multi-line Python that computes start/end times, stop
and match each UK block by meaning instead.
