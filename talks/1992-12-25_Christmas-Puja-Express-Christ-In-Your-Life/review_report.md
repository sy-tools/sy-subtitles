# Language Review – 1992-12-25_Christmas-Puja-Express-Christ-In-Your-Life, 2026-12-21

## Process

`transcript_uk.txt` was reviewed by 2 reviewers (L and S) and 1 critic filter, following `templates/language_review_template.md`. The English original (`transcript_en.txt`), `glossary/AGENTS.md` and `glossary/terms_lookup.yaml` were used for reference.

"Paragraph" below means the line number in `transcript_uk.txt`. Lines 1–4 are the header, line 6 is the title line, and lines 7–43 are the body.

**Tooling note:** the Bash tool did not work in this run. Every command failed with `bwrap: Can't create file at .../.git/config.lock: Read-only file system`. Because of that, the automated `spylls` spelling check against `site/dict/uk_UA` and `site/dict/words_uk.txt` was **not run**, and neither was the scan for mixed Latin and Cyrillic characters. Spelling, homoglyphs, apostrophes (’), dashes ( – ) and quotation marks («») were checked by reading the text only.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 17 | Wrong case. The predicate after «був» is in the instrumental («Ґанешею», «Логосом», «першим звуком»), but the term between them is in the nominative | «і Він був, як ми це називаємо, Брахманад, першим звуком» | «Брахманадом» |
| 2 | 19 | Missing comma before the dash. The homogeneous subordinate clauses that come before the main clause (with its summarizing «усе це») need «, –». The rest of the text uses this pattern consistently (¶10, ¶30, ¶38) | «Як Христос зціляв людей, що Він робив – усе це відчутне» | «що Він робив, – усе це відчутне» |
| 3 | 28 | Missing comma with the repeated conjunction «чи … чи». The text itself writes «, чи ні» in ¶37 and puts a comma before the second «чи» in ¶39 | «чи слід висвячувати жінок у священики чи ні» | «у священики, чи ні» |
| 4 | 13 | «Церква» capitalized in the names of churches | «ця Католицька Церква», «ця Протестантська Церква» | «Католицька церква», «Протестантська церква» |
| 5 | 14 | Question mark at the end of an indirect question | «Я досі не розумію, що ви робите в мозковому тресті?» | end with «.» |
| 6 | 35 | Questionable verb government: «зупиняти від чогось» | «яка автоматично зупиняє вас від хибних вчинків» | «утримує вас від хибних вчинків» |
| 7 | 42 | Active participle «розуміючий» (borderline in normative Ukrainian) | «будьте розуміючими» | «будьте чуйними» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| – | – | No issues found | All checked items are listed below | – |

Items reviewer S checked that turned out correct:
- **Shri Mataji pronouns** are uppercase throughout (Я, Мені, Мене, Мої, Моїх, Себе). In the quoted lady's speech in ¶35 her own «я» is lowercase and Shri Mataji's «Нею», «Її» are uppercase.
- **Pronouns for Christ, Shri Ganesha and God** are uppercase, including the reflexives Свій, Своєю, Своїми. This matches ¶12 «Який».
- **Mary** is uppercase as the Incarnation of Mahalakshmi (¶12, ¶28). Mary Magdalene is lowercase as a regular person (¶30).
- **Plural Incarnations** mid-sentence are lowercase: вони, їх, їм (¶10, ¶16).
- **Regular people** (King Shalivahana, Paul, Sahaja Yogis) are lowercase.
- **Glossary terms** match: Аґія чакра, Аґію чакру, в Аґії; Муладхару; Омкару; Кундаліні; Махалакшмі; Аді Шакті; Шрі Ґанеша with the right declension (Ґанеші, Ґанешу, Ґанешею); Сахаджа Йоґа, у Сахаджа Йозі, Сахаджа Йозі (dative); сахаджа йоґ, йоґи, йоґів, йоґами, доброго сахаджа йоґа; стан усвідомлення без думок; обумовленість, обумовленості; віддатися на милість; сприятливість; Тукарам, Тукарама; Ґанапатіпуле; Веди; Царство Боже; Різдвяна Пуджа; «Нехай Бог благословить усіх вас.»
- **Spiritual terms**:
  - Інкарнація is uppercase every time.
  - «дхарми» in ¶8 is lowercase, as the EN is.
  - Стопи and Стіп are uppercase for Shri Mataji's Feet (¶35).
  - Земля is uppercase in ¶30 and ¶32, following the EN's consistent «Earth».
  - «істина» in ¶30 and ¶31 means truthfulness, so lowercase is correct.
- **Language names** are lowercase: англійською, індійською мовою, у санскриті.
- **Typography** is consistent: «» quotation marks at all levels, ` – ` for dashes, ’ for apostrophes, and translator's additions in [square brackets].

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | A real case-agreement error. «Брахманад» sits between instrumental predicate nouns after «був» and must be instrumental too. The term itself stays as spoken (Bramhanad), so this is not a content repair |
| L | 2 | Keep | A real punctuation error. The subordinate clause «що Він робив» has to be closed before the main clause. When clauses that come first are followed by a summarizing word, the standard is «, –», and the translation follows it everywhere else |
| L | 3 | Keep | A real punctuation error. «чи … чи ні» is a repeated conjunction and takes a comma. Fixing it also makes the text match ¶37 and ¶39 |
| L | 4 | Remove | Capitalizing «Церква» for the Church as an institution is an established convention in religious texts. It is consistent within this transcript, where the building is lowercase: «ідуть до церкви», ¶26. Style preference, not an error |
| L | 5 | Remove | The sentence is a rhetorical question, and the EN keeps the question mark. It reflects the spoken intonation, so this is not an error |
| L | 6 | Remove | «зупиняти» in the sense «стримувати від чогось» is attested in Ukrainian. The suggested change is stylistic |
| L | 7 | Remove | «розуміючий» is listed in СУМ («розуміючий погляд»). Replacing it would be a style change, not a correction |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 17 | «як ми це називаємо, Брахманад, першим звуком» – nominative instead of the instrumental predicate | «як ми це називаємо, Брахманадом, першим звуком» |
| 2 | 19 | «що Він робив – усе це відчутне» – missing comma before the dash | «що Він робив, – усе це відчутне» |
| 3 | 28 | «у священики чи ні» – missing comma with the repeated «чи … чи» | «у священики, чи ні» |

## Summary

- Language (L): 7 issues found, 3 approved by Critic
- SY Domain (S): 0 issues found, 0 approved by Critic
- Total corrections applied: 3 (all three are in `transcript_uk.txt`)
- Not done: the automated spelling check (spylls) and the Latin/Cyrillic scan, because the Bash tool did not work in this run (sandbox error on `.git/config.lock`)
