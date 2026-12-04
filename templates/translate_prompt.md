You are translating a Sahaja Yoga lecture from English to Ukrainian.

REQUIRED READING – read these files before translating:
1. glossary/AGENTS.md – transliteration conventions, capitalization rules
2. glossary/terms_lookup.yaml – EN→UK term dictionary (374 terms)
3. glossary/terms_context.yaml – disambiguation context for ambiguous terms
4. glossary/chakra_map.yaml – chakra/deity/channel mapping
5. talks/{{talk_id}}/transcript_en.txt – English source transcript
(CLAUDE.md is auto-loaded – no need to read it)

TASK:
Translate the full English transcript into Ukrainian and write it to:
  talks/{{talk_id}}/transcript_uk.txt

RULES:
- Translate the header lines too (date, title, location, language line)
- Header format: translate date to Ukrainian, translate title and location, last header line must start with "Мова промови:"
  Example: "Talk Language: English | Transcript (English) – VERIFIED"
         → "Мова промови: англійська | Транскрипт (українська)"
- Separate header from body with one blank line
- Preserve paragraph structure: one EN paragraph = one UK paragraph
- One paragraph per line (single \n between paragraphs)
- Follow ALL language rules from CLAUDE.md
- Use glossary terms consistently (terms_lookup.yaml + terms_context.yaml)
- Follow transliteration conventions from glossary/AGENTS.md (ґ not г for Sanskrit g, дх for dh, і for short i)
- Translate with devotion, precision, and respect for the sacred meaning

READING STRATEGY:
Read the entire transcript_en.txt in ONE Read call (do not use sed/head/tail to read in pieces).
Read all glossary files in parallel in one turn.

WRITING STRATEGY (important – the transcript is too large for a single Write):
Write the translation in LARGE chunks of ~15-20 KB each using bash:
```bash
# First chunk – create file (aim for ~20-30 paragraphs per chunk)
cat > talks/{{talk_id}}/transcript_uk.txt << 'UKEOF'
Перший абзац...
...багато абзаців...
UKEOF

# Next chunks – APPEND
cat >> talks/{{talk_id}}/transcript_uk.txt << 'UKEOF'
Наступний абзац...
...багато абзаців...
UKEOF
```
Use 3-5 chunks TOTAL for the whole file. Do NOT write small chunks of 5-10 lines.
Do not summarize, abbreviate, or skip any paragraphs.
After writing, verify paragraph count matches EN (grep -c '^.' on both files).
If counts differ – you MUST fix the translation before finishing.
Every EN paragraph must correspond to exactly one UK paragraph, in the same order.
Do not merge multiple EN paragraphs into one UK paragraph.
Do not split one EN paragraph into multiple UK paragraphs.
Do not use TodoWrite – this runs in CI, no one sees progress updates.
