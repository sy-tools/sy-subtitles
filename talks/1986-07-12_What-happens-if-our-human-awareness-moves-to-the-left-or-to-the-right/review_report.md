# Language Review – What-happens-if-our-human-awareness-moves-to-the-left-or-to-the-right, 1986-07-12

## Process

Review of `transcript_uk.txt` with 2 parallel reviewers (L – Language, S – SY Domain) + 1 Critic filter, per `templates/language_review_template.md`.
"Paragraph" = line number in `transcript_uk.txt` (one paragraph per line).

**Tooling note:** the Bash tool was unavailable in this run. Every shell command failed at sandbox start-up with `bwrap: Can't create file at .git/config.lock: Read-only file system`. As a result, the `spylls` spell-check (`site/dict/uk_UA` + `site/dict/words_uk.txt`) and the scripted checks for mixed Latin/Cyrillic characters, apostrophe code points and double spaces could **not** be run. The review was done manually against the full text. Every applied correction was made with an exact-match edit, which also confirms that those edited spans contain the expected Cyrillic letters, `’` (U+2019) and `–` (U+2013).

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 8 | Missing comma where two conjunctions meet (`бо` + `якщо`); no `то` follows, and the `якщо` clause can be removed | «...у щось повірити, бо навіть якщо ви повірите в Мене, ... це не матиме жодної цінності» | «бо, навіть якщо ви повірите в Мене» |
| 2 | 21 | Pronoun–antecedent gender agreement: the antecedent is «така людина» (end of ¶20) | «У ньому може з’явитися така страшна сила» | «У ній може з’явитися така страшна сила» |
| 3 | 24 | Pronoun/adjective gender agreement: antecedent «Така людина» (end of ¶23); in the same sentence «таку людину, він дуже дратується» | «Він не хоче працювати, він хоче весь час спати, він не дуже охайний чи чистий, ... таку людину, він дуже дратується, може бути надзвичайно буйним» | «Вона не хоче працювати, вона хоче весь час спати, вона не дуже охайна чи чиста, ... таку людину, вона дуже дратується, може бути надзвичайно буйною» |
| 4 | 32 | Pronoun gender agreement: antecedent «така людина», which the same paragraph already resumes with «вона» («а вона приїде в пункт Б»); «він» has no masculine antecedent | «на Муладхарі він стає людиною із запорами; у нього розвиваються...; потім у нього забагато жару...; на Свадхістхані в нього розвивається...; ...турбувати таку людину, і в нього розвиваються» | «вона стає...; у неї розвиваються...; у неї забагато жару...; в неї розвивається...; ...таку людину, і в неї розвиваються» |
| 5 | 38 | Missing comma where two conjunctions meet (`що` + `коли`); no `то` follows (cf. ¶37 «що, нападаючи на інших,») | «і ви будете здивовані, що коли люди досягають цього прориву Сахасрари, вони стають...» | «що, коли люди досягають...» |
| 6 | 54 | An ordinal written in digits needs a case ending | «близько 9 години» | «близько 9-ї години» |
| 7 | 63 | Missing comma where two conjunctions meet (`бо` + `якщо`); no `то` follows | «бо якщо ви – Дух, ви також і сам собі господар» | «бо, якщо ви – Дух, ви також...» |
| 8 | 68 | A period closes the sentence, but the text then continues in lowercase after the dash | «...будь ласка, прости мені». – для власного заспокоєння.» | «...будь ласка, прости мені» – для власного заспокоєння.» |
| 9 | 13 | Stray closing bracket | «Дякую.] Отже, ми побачили...» | remove «]» |
| 10 | 26 | Paragraph starts with a lowercase letter | «або може бути, що цю Аґію чакру...» | «Або може бути...» |
| 11 | 22 | Indirect question ends with «?» | «Багато людей питають Мене, чому в Америці стільки шизофренії?» | end with «.» |
| 12 | 47 | Case mismatch in a parallel construction | «називаєте Його Садашіва чи будь-яким іншим ім’ям» | «Садашівою» |
| 13 | 52 | Hyphen instead of a dash in a numeric range | «ледве 10-15 хвилин» | «10–15» |
| 14 | 63 | Number agreement with «ви» | «ви також і сам собі господар» | «самі собі господарі» |
| 15 | 67 | Comma before an indirect question | «не рахуючи скільки разів» | «не рахуючи, скільки разів» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 81 | The same phrase is capitalized differently in consecutive lines (¶80 «Сила Божої любові»); AGENTS.md says not to copy the EN transcript's inconsistent case | «Чи це всепроникна Сила Божої Любові?» | «Сила Божої любові» |
| 2 | 47 | Inconsistent case of «сила» in one sentence | «а Його сила – це Первісна Мати, ... це Їхня Сила» | «Його Сила» |
| 3 | 33 | Inconsistent case of «сонце» | «на сонці» / «канал Сонця» / «люблять сонце» | unify |
| 4 | 25 | «йому» has no singular antecedent (subject is «Вони») | «Вони просять людину дивитися йому в очі» | add a bracketed referent |
| 5 | 19 | Non-standard spelling of the name | «Ґоґен» | «Гоген» |

Checks that passed (no findings):
- Shri Mataji's pronouns are uppercase throughout (Я/Мене/Мені/Моєї), including inside quoted dialogue («Я повірю»).
- Christ's and God's pronouns are uppercase (Він/Нього/Ньому/Його, «Батько, Який є Богом»). Pronouns for regular people (the man who believed he was Christ, the dentist, Freud) are lowercase. The Kundalini pronoun is «Вона».
- Glossary terms are correct: Іда / Пінґала / Сушумна / Сур’я Наді, Свадхістхана, Муладхара, Аґія чакра, Набхі чакра, Вішуддхі (indeclinable + чакрі), Сахасрара, Бхавасаґара, Омкара, Аді Шакті, Садашіва, Двіджа, Мати Кундаліні, Мати Земля, блокування, обумовленість, одержимість, ліво-/правосторонній, сходження, підйом Кундаліні, прохолодний вітерець, хатха йоґа, йоґ, сахаджа йоґи (lowercase, no hyphen), «у Сахаджа Йозі»-type forms («завдяки Сахаджа Йозі»), стан усвідомлення без думок, «Нехай Бог благословить вас!» (EN has no "all").
- Capitalization by meaning is applied consistently: Дух (Spirit) vs «мертвими духами»; Істина; Самореалізація / Реалізація; Інкарнація; Божества; Царство Боже; дхармічний lowercase; ґуру lowercase for gurus in general.
- Language names are lowercase («англійська мова», «санскрит»).
- Quotation marks are «» throughout; dashes are ` – ` with spaces; ellipses are `...` with no space before.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Ukrainian rule for conjunctions that meet: a comma goes between them when the second clause can be removed and no `то` follows («бо це не матиме жодної цінності» stands on its own). |
| L | 2 | Keep | Genuine agreement error introduced by translation. EN "such a man… He" agrees in English, but in Ukrainian «людина» must be resumed with a feminine pronoun. This fixes grammar, not content, so the fidelity rule does not apply. |
| L | 3 | Keep | Same as L2. The mismatch even occurs inside a single sentence («таку людину, він дуже дратується»). EN generic "person… he" is not a spoken shift. |
| L | 4 | Keep | Same as L2. The translator already uses «вона» for the same referent earlier in this paragraph, so the paragraph is now consistent. |
| L | 5 | Keep | Same rule as L1. The text applies it correctly one paragraph earlier («що, нападаючи на інших,»). |
| L | 6 | Keep | Ordinal numerals written in Arabic digits take a hyphenated case ending (9-ї). «9 години» is a recognized orthographic error. |
| L | 7 | Keep | Same rule as L1 («бо ви також і сам собі господар» stands on its own). |
| L | 8 | Keep | Genuine punctuation error. The trailing «– для власного заспокоєння» continues the same sentence, so no period may stand before it. |
| L | 9 | Remove | The «]» is in the EN transcript too («Thank You.]»). It is a source-transcript artifact and stays as transcribed. |
| L | 10 | Remove | The EN paragraph also begins lowercase («or could be»), marking the continuation of the spoken sentence across the paragraph break. Keep as in the source. |
| L | 11 | Remove | Mirrors the EN, and the question mark conveys the interrogative intonation. This is a stylistic option, not an error. |
| L | 12 | Remove | A proper name after «називати» may stand in the nominative. «будь-яким іншим ім’ям» is a separate construction ("by any other name"). Not an error. |
| L | 13 | Remove | Typographic (hyphen vs dash in a range). It mirrors the EN «10-15» and does not affect reading. Not a wording error. |
| L | 14 | Remove | «ви» here is generic singular (cf. ¶14 «Ви щасливо одружений чоловік») and deliberately echoes the affirmation «я сам собі господар». Acceptable. |
| L | 15 | Remove | «скільки разів» is a verbless elliptical clause, so the comma is optional. Style preference. |
| S | 1 | Keep | The identical phrase appears in adjacent lines with different case, and the only difference is the EN transcriber's inconsistency. AGENTS.md says case follows meaning, not the EN. The first occurrence (¶80) and ordinary Ukrainian usage («Божа любов») are lowercase. |
| S | 2 | Remove | These are different phrases (EN "His power" / "Their Power"). «сила» is not in the capitalization table and the case follows the EN. Not an error. |
| S | 3 | Remove | This is correct case by meaning: sitting in the sun / sunbathing (ordinary) vs «канал Сонця» (Surya Nadi, the sacred sense). |
| S | 4 | Remove | The shift is spoken in the original (EN "They ask a person to look into his eyes"). The sentence is still understandable, so no repair is needed (AGENTS.md, Fidelity to the Spoken Original). |
| S | 5 | Remove | Правопис 2019 §122 allows ґ in foreign personal names («Ґете»). «Ґоґен» is a valid spelling. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 8 | «бо навіть якщо ви повірите в Мене» | «бо, навіть якщо ви повірите в Мене» |
| 2 | 21 | «У ньому може з’явитися» | «У ній може з’явитися» |
| 3 | 24 | «Він не хоче… він хоче… він не дуже охайний чи чистий… він дуже дратується, може бути надзвичайно буйним» | «Вона не хоче… вона хоче… вона не дуже охайна чи чиста… вона дуже дратується, може бути надзвичайно буйною» |
| 4 | 32 | «він стає людиною із запорами; у нього…; у нього…; в нього…; …таку людину, і в нього розвиваються» | «вона стає людиною із запорами; у неї…; у неї…; в неї…; …таку людину, і в неї розвиваються» |
| 5 | 38 | «що коли люди досягають» | «що, коли люди досягають» |
| 6 | 54 | «близько 9 години» | «близько 9-ї години» |
| 7 | 63 | «бо якщо ви – Дух» | «бо, якщо ви – Дух» |
| 8 | 68 | «прости мені». – для власного заспокоєння» | «прости мені» – для власного заспокоєння» |
| 9 | 81 | «Сила Божої Любові» | «Сила Божої любові» |

## Summary

- Language (L): 15 issues found, 8 approved by Critic
- SY Domain (S): 5 issues found, 1 approved by Critic
- Total corrections applied: 9 (all applied to `transcript_uk.txt`)
- Not performed because the shell was unavailable: `spylls` spell-check and the scripted Latin/Cyrillic, apostrophe and spacing scans. These should be re-run once the sandbox issue (`.git/config.lock` read-only) is resolved.
