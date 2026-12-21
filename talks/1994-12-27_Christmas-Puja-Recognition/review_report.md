# Language Review – 1994-12-27_Christmas-Puja-Recognition, 2026-12-21

## Process

Reviewed `transcript_uk.txt` (full paragraphed Ukrainian text) against `transcript_en.txt`, using 2 parallel reviewers (L, S) + 1 Critic filter, per `templates/language_review_template.md`. Terminology and capitalization were checked against `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

"Paragraph" below means the line number in `transcript_uk.txt`.

**Tooling note:** the shell was unavailable in this run (the sandbox failed at startup with `bwrap: Can't create file at .git/config.lock: Read-only file system`). Because of that, the automated `spylls` spelling pass and the scripted Latin/Cyrillic mixed-character scan **were not run**. Spelling, grammar and punctuation were checked by manual reading. Uncertain word forms were checked by hand against the vendored hunspell files (`site/dict/uk_UA.dic` / `uk_UA.aff`). Apostrophes, dashes, guillemets and ellipses were checked visually.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 9 | Non-standard imperative of «відтяти». The standard form is «відітніть» (future «відітну, відітнеш»). The vendored hunspell `uk_UA.aff` derives only `ітніть` for `[бдз]тяти` (`SFX Y тяти ітніть`), and `uk_UA.dic` has no «відтнути» entry. Cf. Matt. 5:30, Огієнко: «відітни її» | «Відтніть свою руку, якщо вчините нею будь-який злочин.» | «Відітніть свою руку…» |
| 2 | 22 | Parenthetical «з іншого боку» (= on the other hand) needs a comma. After «а», the comma goes after the parenthetical. The same phrase is set off at ¶54 («З іншого боку, у нас є люди…») and ¶61 | «…виявляти любов, а з іншого боку намагатися завдавати Мені клопоту.» | «…а з іншого боку, намагатися завдавати Мені клопоту.» |
| 3 | 68 | Wrong government. «покінчити» takes only «з + орудн.» («з цим покінчено»), so it can't share the accusative «усе це» with «викрито» | «Усе це буде викрито й покінчено, і все буде гаразд.» | «Усе це буде викрито, і з цим буде покінчено, і все буде гаразд.» |
| 4 | 53 | Predicate agreement with a quantitative subject: «стільки людей» → singular «стало»? | «У Сахаджа Йозі стільки людей стали дуже багатими…» | «…стільки людей стало дуже багатими…» |
| 5 | 70 | Missing comma before «і» joining two clauses with different subjects? | «Я знаю, сахаджа йоґи творили чудеса і вони дуже добре справляються…» | «…творили чудеса, і вони…» |
| 6 | 54 | Reduplication should be hyphenated, as in ¶9 «дуже-дуже» | «…люди, які дуже – дуже жадібні…» | «дуже-дуже жадібні» |
| 7 | 51 | «чіплятися до» means «to pester». Should it be «чіплятися за»? | «Вона не чіпляється до жодного, жодного одного дерева чи будь-де.» | «не чіпляється за жодне…» |
| 8 | 39 | Should be written as one word: «неважливий» | «…і комфорт тіла не важливий – комфорт Духу.» | «неважливий» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 19 | EN capitalizes «They» (Christ and Ganesha); UK has lowercase | «Але це вони намагаються знищити всіх тих, хто стає на шляху Сахаджа Йоґи…» | «Але це Вони…» |
| 2 | 10 | First-person «Я прийшов» (Christ) stands outside the quotation marks. A reader may take «Я» to be Shri Mataji | «Він сказав: «Моє ім’я – Ісса Масіх», і Я прийшов у цю країну…» | Move the clause inside the quotation |
| 3 | 40 | «Дух» is uppercase although EN has lowercase «spirit» | «…то Дух, світло Духу згасає.» | «дух, світло духу» |
| 4 | 28 | «Істина» is uppercase although EN has lowercase «truth» | «Якщо ви знаєте Істину, не повинно бути розбіжностей.» | «істину» |
| 5 | 54 | «Серцева чакра» is not in the glossary (chakra entry: Анахат) | «…тут Серцева чакра, і [коли] ця Серцева чакра відкривається…» | «Анахат чакра» |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Real morphological error. Standard paradigm is «відітну / відітни / відітніть»; confirmed against the project's own hunspell rules |
| L | 2 | Keep | Real punctuation error. «З іншого боку» here is the parenthetical «on the other hand» and must be set off. Also makes it consistent with ¶54 and ¶61 |
| L | 3 | Keep | Real grammatical error (verb government). The fix keeps the translator's word «покінчено» and the meaning of «exposed and finished» |
| L | 4 | Remove | With «стільки / багато + людей», a plural predicate is allowed when the people act as separate agents. It is a style choice, not an error |
| L | 5 | Remove | False positive. Both clauses are subordinate to «Я знаю» (implied «що… і що…»). Homogeneous subordinate clauses joined by «і» take no comma |
| L | 6 | Remove | The dash reproduces the pause in the EN («very – very greedy»). It is a spoken hesitation, not a reduplicated word, so it stays faithful to the original |
| L | 7 | Remove | False positive. «Чіплятися до чогось» = «to stick / adhere to» is a standard sense (cf. «реп’яхи чіпляються до одягу»), and the meaning is clear |
| L | 8 | Remove | Separate spelling is correct: the negation stands in contrast («не важливий – комфорт Духу» = not this, but that) |
| S | 1 | Remove | False positive. `glossary/AGENTS.md`: plural Incarnations / Deities mid-sentence are lowercase (вони / їм / їх), whatever the EN case |
| S | 2 | Remove | The quotation boundary follows the EN transcript exactly. «Я» is correctly capitalized for Christ. Moving words across the quote would silently repair the spoken original (AGENTS.md, «Fidelity to the Spoken Original») |
| S | 3 | Remove | False positive. Case follows meaning, not EN case (AGENTS.md). The Spirit / Atma whose light fades is the sacred sense, so it is uppercase |
| S | 4 | Remove | Absolute Truth (knowing the Truth removes all differences) is the higher sense, so uppercase is correct. EN case is not copied |
| S | 5 | Remove | The EN says «Heart Chakra», not «Anahat». The glossary has no «Heart Chakra» entry, and the descriptive name is a faithful rendering. Replacing it would change what was said |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 9 | «Відтніть» – non-standard imperative of «відтяти» | «Відітніть» |
| 2 | 22 | «а з іншого боку намагатися» – parenthetical not set off | «а з іншого боку, намагатися» |
| 3 | 68 | «буде викрито й покінчено» – «покінчити» requires «з + орудн.» | «буде викрито, і з цим буде покінчено» |

### Verified as correct (no change)
- Shri Mataji pronouns are uppercase throughout (Я / Мені / Мене / Мій / Моя / Свій / Своє / Ви in address).
- Christ's pronouns are uppercase throughout, including «Той, Хто», «Який» and reflexive «Свого / Своєї». Pronouns for Shalivahana («він зустрів Його», «він ужив ці слова») are correctly lowercase.
- Glossary terms all match: Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґ / йоґи / йоґів / йоґами / йоґа (знах.), Аґія чакра with both parts declined (Аґію чакру, Аґії чакри, в Аґії чакрі), Сахасрара, стан усвідомлення без думок, масова Реалізація, Інкарнацій, обумовленостей, віддаватися на милість, колективність, вібрації, одержимі / одержимості, біджакшари, Пурани, Ґіта, Ґанеші (род.), Ґанапатіпуле, Господь Ісус Христос, Святий Дух, Аді Шакті, реалізовані душі, ґуру (false gurus, lowercase), Різдвяна Пуджа, «Нехай Бог благословить вас.»
- Spiritual-term case is right: Пуджа, Дух (¶32, ¶39, ¶40), Істина (¶28) vs. істина (¶43, «the truth He was supposed to say»), Землю (¶12, ¶15, following the EN capitalization), Божественне, Божественних Законів.
- Language names are lowercase (санскритом, англійською, англійську, гінді).
- Typography is consistent: «» at all levels, including the nested quote in ¶10; spaced en-dash ` – `; apostrophe ’. No `„"`, `""` or hyphen-as-dash was found.
- Translator's additions in square brackets were left untouched, as was spoken roughness carried over from the EN (e.g., ¶8 «Це суддя, який…», ¶10 «Шаліванха, Мої предки, він зустрів Його», ¶43 «хоча… але»).

## Summary

- Language (L): 8 issues found, 3 approved by Critic
- SY Domain (S): 5 issues found, 0 approved by Critic
- Total corrections applied: 3
