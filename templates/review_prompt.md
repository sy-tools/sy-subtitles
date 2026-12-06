Perform a 2+1 language review on the Ukrainian translation.

READ these files:
1. talks/{{talk_id}}/transcript_uk.txt – the translation to review
2. talks/{{talk_id}}/transcript_en.txt – English original for reference
3. templates/language_review_template.md – review process and table format
4. glossary/AGENTS.md – SY terminology and capitalization rules
5. glossary/terms_lookup.yaml – term dictionary, with disambiguation context where a term needs it

PROCESS (follow templates/language_review_template.md):

Step 1 – Reviewer L (Language):
Check orthography, grammar, punctuation:
- Spelling, incorrect word forms, mixed Latin/Cyrillic characters
- Comma usage, quotation marks «», em-dash ` – `, ellipsis `...`
- Case forms, verb conjugations, gender agreement
- Missing/extra spaces around punctuation

Step 2 – Reviewer S (SY Domain):
Check terminology and capitalization:
- Deity pronoun capitalization per glossary/AGENTS.md rules
- Glossary term consistency against terms_lookup.yaml
- SY terminology accuracy
- Language names lowercase in Ukrainian
- Spiritual term capitalization (Дхарма, Інкарнація, Пуджа, Дух, Істина, Стопи)

Step 3 – Critic:
Review ALL corrections from L and S:
- Remove false positives (where original was correct)
- Remove trivial style preferences (not real errors)
- Keep only genuine errors with clear justification
- Resolve conflicts between L and S suggestions

Step 4 – Apply:
Apply all Critic-approved corrections to talks/{{talk_id}}/transcript_uk.txt
Then, as your FINAL action, save the full review report (with all
tables) to talks/{{talk_id}}/review_report.md — write it
only after every approved correction has been applied, so a fresh
report file proves the correction pass completed.

The shell has no network access, so nothing can be installed. `spylls` is
already installed for spelling checks against the vendored hunspell
dictionary (`site/dict/uk_UA`), with `site/dict/words_uk.txt` for the
Sahaja Yoga vocabulary it lacks. Write scratch files inside the working
directory, not /tmp; they are discarded after this step.

Be thorough but precise. Only change what genuinely needs correction.
Do not use TodoWrite – this runs in CI, no one sees progress updates.
